"""Migración 0014 (T-162, E-2): encadenada a la 0013, crea dos índices en app.orders, es reversible
(también con pedidos dentro, sin tocar datos) y `alembic check` no ve diferencias con los modelos.

Usa la BD de migraciones (`migration_config`), la que las pruebas pueden bajar y subir."""

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from alembic.util.exc import CommandError
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from tests.cart.cart_helpers import add_profile
from tests.orders.orders_db_helpers import insert_line_row, insert_order_row
from tests.reports.reports_db_helpers import seed_product, utc
from valmont.modules.orders.adapters.persistence import OrderRow

pytestmark = pytest.mark.integration

INDEXES = text(
    "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'app' AND tablename = 'orders'"
    " AND indexname IN ('ix_orders_paid_at', 'ix_orders_created_at') ORDER BY indexname"
)
OTHER_INDEXES = text(
    "SELECT array_agg(indexname ORDER BY indexname) FROM pg_indexes WHERE schemaname = 'app'"
    " AND tablename = 'orders' AND indexname NOT IN ('ix_orders_paid_at', 'ix_orders_created_at')"
)
ORDERS_HASH = text(
    "SELECT count(*), md5(coalesce(string_agg(o::text, '|' ORDER BY o::text), ''))"
    " FROM app.orders AS o"
)


def test_0014_follows_0013_and_nothing_branches_off_it(migration_config: Config) -> None:
    script = ScriptDirectory.from_config(migration_config)
    revision = script.get_revision("0014")

    assert revision is not None and revision.down_revision == "0013"
    assert len(script.get_heads()) == 1  # una sola cabeza, sin ramas


def test_upgrade_creates_the_partial_paid_at_index_and_the_plain_created_at_index(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")

    with migration_engine.connect() as connection:
        definitions = {name: definition for name, definition in connection.execute(INDEXES)}

    assert set(definitions) == {"ix_orders_paid_at", "ix_orders_created_at"}
    paid = definitions["ix_orders_paid_at"]
    assert "ON app.orders USING btree (paid_at)" in paid
    assert "WHERE (paid_at IS NOT NULL)" in paid  # parcial: solo los pedidos pagados
    created = definitions["ix_orders_created_at"]
    assert "ON app.orders USING btree (created_at)" in created
    assert "WHERE" not in created and "UNIQUE" not in created and "UNIQUE" not in paid


def test_downgrade_to_0013_drops_only_the_two_indexes_and_upgrade_brings_them_back(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        others = connection.scalar(OTHER_INDEXES)
    try:
        command.downgrade(migration_config, "0013")
        with migration_engine.connect() as connection:
            assert connection.execute(INDEXES).all() == []
            assert connection.scalar(OTHER_INDEXES) == others  # no toca los demás índices
            version = connection.scalar(text("SELECT version_num FROM app.alembic_version"))
        assert version == "0013"
    finally:
        command.upgrade(migration_config, "head")

    with migration_engine.connect() as connection:
        assert [name for name, _ in connection.execute(INDEXES)] == [
            "ix_orders_created_at",
            "ix_orders_paid_at",
        ]
        assert connection.scalar(OTHER_INDEXES) == others


def test_the_round_trip_does_not_touch_the_orders_data(
    migration_config: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        product = seed_product(session)
        user = add_profile(session)
        order_id = insert_order_row(
            session, user, status="pagado", paid_at=utc(2026, 11, 10, 15),
            created_at=utc(2026, 11, 10, 14),
        )  # fmt: skip
        insert_line_row(session, order_id, product)
    try:
        with migration_engine.connect() as connection:
            before = tuple(connection.execute(ORDERS_HASH).one())
        command.downgrade(migration_config, "0013")
        command.upgrade(migration_config, "head")
        with migration_engine.connect() as connection:
            after = tuple(connection.execute(ORDERS_HASH).one())

        assert before == after and before[0] >= 1
    finally:
        with Session(migration_engine) as session, session.begin():
            session.execute(text("DELETE FROM app.orders WHERE id = :id"), {"id": order_id})
            session.execute(text("DELETE FROM app.profiles WHERE user_id = :id"), {"id": user})


def test_the_database_has_no_other_partial_or_extra_index_on_these_columns(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        count = connection.scalar(
            text(
                "SELECT count(*) FROM pg_indexes WHERE schemaname = 'app' AND tablename = 'orders'"
                " AND indexdef ~ '\\(paid_at\\)|\\(created_at\\)'"
            )
        )

    assert count == 2


# --- alembic check: sin diferencias y capaz de ver una deriva en estos índices ----------------


def test_alembic_check_reports_no_pending_changes(migration_config: Config) -> None:
    command.upgrade(migration_config, "head")

    command.check(migration_config)  # lanza CommandError si los modelos y la BD difieren


def test_alembic_check_sees_a_stray_index_on_orders(
    migration_config: Config, migration_engine: Engine
) -> None:
    with migration_engine.begin() as connection:
        connection.execute(text("CREATE INDEX ix_orders_stray ON app.orders (total_amount)"))
    try:
        with pytest.raises(CommandError):
            command.check(migration_config)
    finally:
        with migration_engine.begin() as connection:
            connection.execute(text("DROP INDEX app.ix_orders_stray"))

    command.check(migration_config)


def test_the_orders_model_declares_both_indexes_with_the_partial_condition() -> None:
    """Alembic no compara la condición de un índice parcial: lo que la protege es esta prueba (y
    la de `pg_indexes` de arriba). El modelo declara los índices; no los oculta `env.py`."""
    indexes = {i.name: i for i in OrderRow.__table__.indexes}

    paid = indexes["ix_orders_paid_at"]
    assert [c.name for c in paid.columns] == ["paid_at"]
    assert str(paid.dialect_options["postgresql"]["where"]) == "paid_at IS NOT NULL"
    created = indexes["ix_orders_created_at"]
    assert [c.name for c in created.columns] == ["created_at"]
    assert created.dialect_options["postgresql"]["where"] is None


def test_alembic_check_sees_a_reports_index_that_the_model_does_not_declare(
    migration_config: Config, migration_engine: Engine
) -> None:
    """Un índice con otro nombre sobre las mismas columnas es una deriva (nada se oculta)."""
    with migration_engine.begin() as connection:
        connection.execute(text("CREATE INDEX ix_orders_paid_at_copy ON app.orders (paid_at)"))
    try:
        with pytest.raises(CommandError):
            command.check(migration_config)
    finally:
        with migration_engine.begin() as connection:
            connection.execute(text("DROP INDEX app.ix_orders_paid_at_copy"))

    command.check(migration_config)


def test_alembic_check_sees_a_missing_index_of_the_model(
    migration_config: Config, migration_engine: Engine
) -> None:
    with migration_engine.begin() as connection:
        connection.execute(text("DROP INDEX app.ix_orders_created_at"))
    try:
        with pytest.raises(CommandError):
            command.check(migration_config)
    finally:
        with migration_engine.begin() as connection:
            connection.execute(text("CREATE INDEX ix_orders_created_at ON app.orders (created_at)"))

    command.check(migration_config)
