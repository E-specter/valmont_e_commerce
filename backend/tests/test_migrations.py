import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

pytestmark = pytest.mark.integration

VERSION = text("SELECT version_num FROM app.alembic_version")


def test_upgrade_creates_app_schema_with_version_table(
    alembic_config: Config, db_session: Session
) -> None:
    head = ScriptDirectory.from_config(alembic_config).get_current_head()

    assert db_session.scalars(VERSION).all() == [head]


def test_app_schema_is_closed_to_supabase_api_roles(db_session: Session) -> None:
    # NULL si la BD no tiene esos roles; False si existen y no tienen USAGE.
    query = text(
        "SELECT bool_or(has_schema_privilege(rolname, 'app', 'USAGE')) FROM pg_roles"
        " WHERE rolname IN ('anon', 'authenticated')"
    )

    assert db_session.scalar(query) is not True


def test_migrations_go_down_to_base_and_up_again(
    migration_config: Config, migration_engine: Engine
) -> None:
    head = ScriptDirectory.from_config(migration_config).get_current_head()

    command.downgrade(migration_config, "base")
    with migration_engine.connect() as connection:
        assert connection.scalars(VERSION).all() == []

    command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        assert connection.scalars(VERSION).all() == [head]


def test_orders_has_the_reports_indexes_at_head(db_session: Session) -> None:
    """T-162 (0014): `ix_orders_paid_at` es parcial (solo pedidos pagados) y `ix_orders_created_at`
    es completo; las consultas de reports dependen de ellos."""
    rows = db_session.execute(
        text(
            "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'app'"
            " AND tablename = 'orders'"
            " AND indexname IN ('ix_orders_paid_at', 'ix_orders_created_at')"
        )
    ).all()

    definitions = dict(rows)
    assert "(paid_at) WHERE (paid_at IS NOT NULL)" in definitions["ix_orders_paid_at"]
    assert definitions["ix_orders_created_at"].endswith("USING btree (created_at)")


def test_the_reports_indexes_go_away_when_going_down_to_0013_and_return(
    migration_config: Config, migration_engine: Engine
) -> None:
    query = text(
        "SELECT count(*) FROM pg_indexes WHERE schemaname = 'app'"
        " AND indexname IN ('ix_orders_paid_at', 'ix_orders_created_at')"
    )
    command.downgrade(migration_config, "0013")
    try:
        with migration_engine.connect() as connection:
            assert connection.scalar(query) == 0
    finally:
        command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        assert connection.scalar(query) == 2
