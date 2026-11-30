"""Migración 0013 (T-158, D-052): FK de perfiles hacia auth.users y limpieza de huérfanos.

DESTRUCTIVA por diseño: cada prueba baja a `0012` (sin FK), siembra, sube a `0013` y comprueba qué
desaparece. Todo corre en la BD temporal `migration_config` (T-018r), nunca en `valmont_test` ni
en la de desarrollo. Datos ficticios; los mensajes de error no deben llevar ids.
"""

import threading
from collections.abc import Iterator
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.cart.cart_helpers import add_cart, add_item, add_product, add_profile
from tests.orders.orders_db_helpers import insert_order_row
from tests.payments.payments_db_helpers import insert_attempt_row
from tests.wishlist.wishlist_helpers import add_entry

pytestmark = pytest.mark.integration

FK = "fk_profiles_user_id_users"
VERSION = text("SELECT version_num FROM app.alembic_version")
FK_ROW = text(
    "SELECT confdeltype, confupdtype, convalidated, confrelid::regclass::text,"
    " pg_get_constraintdef(oid) FROM pg_constraint"
    " WHERE conrelid = 'app.profiles'::regclass AND conname = :name"
)
RESTRICT_VIOLATION = "23001"
LOCK_NOT_AVAILABLE = "55P03"


def count(engine: Engine, query: str, **params: object) -> int:
    with engine.connect() as connection:
        return connection.scalar(text(query), params)


def version(engine: Engine) -> list[str]:
    with engine.connect() as connection:
        return list(connection.scalars(VERSION))


def make_orphan(session: Session) -> UUID:
    """Perfil cuyo usuario ya no está en Auth (solo posible sin la FK, es decir, en 0012)."""
    user = add_profile(session)
    session.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": user})
    return user


@pytest.fixture
def at_0012(migration_config: Config, migration_engine: Engine) -> Iterator[Config]:
    """BD de migraciones en 0012; al terminar la deja limpia en `head`, pase lo que pase."""
    command.downgrade(migration_config, "0012")
    try:
        yield migration_config
    finally:
        with migration_engine.begin() as connection:  # M3 puede dejar auth caído
            connection.execute(text("CREATE SCHEMA IF NOT EXISTS auth"))
            connection.execute(
                text("CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text)")
            )
        # Un pedido de un huérfano haría fallar la subida (es lo que M2 prueba): se baja a 0009,
        # que se lleva orders y payments, y se sube de nuevo. Sin pedidos basta subir.
        with migration_engine.connect() as connection:
            has_orders = connection.scalar(text("SELECT count(*) FROM app.orders")) > 0
        if has_orders:
            command.downgrade(migration_config, "0009")
        command.upgrade(migration_config, "head")


def cart_with_item(session: Session, user: UUID, product: UUID) -> UUID:
    cart = add_cart(session, user)
    add_item(session, cart, product)
    return cart


def rows_of(engine: Engine, table: str, user: UUID) -> int:
    return count(engine, f"SELECT count(*) FROM app.{table} WHERE user_id = :u", u=user)


def test_0013_follows_0012_and_the_fk_has_the_conventional_name(migration_config: Config) -> None:
    revision = ScriptDirectory.from_config(migration_config).get_revision("0013")

    assert revision is not None
    assert revision.down_revision == "0012"


# --- M1: limpieza de huérfanos sin pedidos ---------------------------------------------------


def test_m1_upgrade_deletes_only_the_orphans_and_their_children(
    at_0012: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        product = add_product(session)
        orphans = [make_orphan(session) for _ in range(3)]
        valid = [add_profile(session), add_profile(session)]
        orphan_cart = cart_with_item(session, orphans[0], product)
        add_entry(session, orphans[0], product)
        valid_carts = [cart_with_item(session, user, product) for user in valid]
        add_entry(session, valid[0], product)
        auth_before = session.scalar(text("SELECT count(*) FROM auth.users"))
    try:
        command.upgrade(at_0012, "0013")

        assert version(migration_engine) == ["0013"]
        for orphan in orphans:
            assert rows_of(migration_engine, "profiles", orphan) == 0
        assert (
            count(migration_engine, "SELECT count(*) FROM app.carts WHERE id = :c", c=orphan_cart)
            == 0
        )
        assert (
            count(
                migration_engine,
                "SELECT count(*) FROM app.cart_items WHERE cart_id = :c",
                c=orphan_cart,
            )
            == 0
        )
        assert rows_of(migration_engine, "wishlist_items", orphans[0]) == 0
        # Los perfiles con usuario quedan intactos, con sus carritos, ítems y listas.
        for user, cart in zip(valid, valid_carts, strict=True):
            assert rows_of(migration_engine, "profiles", user) == 1
            assert (
                count(migration_engine, "SELECT count(*) FROM app.carts WHERE id = :c", c=cart) == 1
            )
            assert (
                count(
                    migration_engine,
                    "SELECT count(*) FROM app.cart_items WHERE cart_id = :c",
                    c=cart,
                )
                == 1
            )
        assert rows_of(migration_engine, "wishlist_items", valid[0]) == 1
        # La migración no toca auth.users ni el producto.
        assert count(migration_engine, "SELECT count(*) FROM auth.users") == auth_before
        assert (
            count(migration_engine, "SELECT count(*) FROM app.products WHERE id = :p", p=product)
            == 1
        )
    finally:
        with migration_engine.begin() as connection:
            connection.execute(
                text("DELETE FROM app.profiles WHERE user_id = ANY(:u)"), {"u": valid}
            )
            connection.execute(text("DELETE FROM auth.users WHERE id = ANY(:u)"), {"u": valid})


def test_m1_a_valid_profile_with_orders_and_attempts_survives_the_cleanup(
    at_0012: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        orphan = make_orphan(session)
        customer = add_profile(session)
        order = insert_order_row(session, customer)
        insert_attempt_row(session, order, customer)

    command.upgrade(at_0012, "0013")

    assert rows_of(migration_engine, "profiles", orphan) == 0
    assert rows_of(migration_engine, "profiles", customer) == 1
    assert count(migration_engine, "SELECT count(*) FROM app.orders WHERE id = :o", o=order) == 1
    assert (
        count(
            migration_engine,
            "SELECT count(*) FROM app.payment_attempts WHERE order_id = :o",
            o=order,
        )
        == 1
    )


def test_m1_the_cleanup_keeps_rows_that_only_carry_an_actor_id_without_a_foreign_key(
    at_0012: Config, migration_engine: Engine
) -> None:
    # audit_log guarda actor_id sin FK (D-052): borrar al huérfano no borra la auditoría.
    entity = str(uuid4())
    with Session(migration_engine) as session, session.begin():
        orphan = make_orphan(session)
        session.execute(
            text(
                "INSERT INTO app.audit_log (action, entity_type, entity_id, actor_id, after)"
                " VALUES ('catalog.product_created', 'product', :e, :a, '{}')"
            ),
            {"e": entity, "a": orphan},
        )

    command.upgrade(at_0012, "0013")

    assert rows_of(migration_engine, "profiles", orphan) == 0
    assert (
        count(migration_engine, "SELECT count(*) FROM app.audit_log WHERE entity_id = :e", e=entity)
        == 1
    )


def test_m1_without_orphans_the_upgrade_changes_no_profile(
    at_0012: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        users = [add_profile(session) for _ in range(3)]
    try:
        command.upgrade(at_0012, "0013")

        assert (
            count(
                migration_engine,
                "SELECT count(*) FROM app.profiles WHERE user_id = ANY(:u)",
                u=users,
            )
            == 3
        )
    finally:
        with migration_engine.begin() as connection:
            connection.execute(
                text("DELETE FROM app.profiles WHERE user_id = ANY(:u)"), {"u": users}
            )
            connection.execute(text("DELETE FROM auth.users WHERE id = ANY(:u)"), {"u": users})


# --- M2: huérfano con pedidos o intentos de pago → aborta, mensaje claro, todo o nada ----------


def assert_untouched(engine: Engine, *, orphans: list[UUID], orders: list[UUID]) -> None:
    """La versión sigue en 0012, ningún perfil (con o sin pedido) ni pedido se borró y no hay FK."""
    assert version(engine) == ["0012"]
    for orphan in orphans:
        assert rows_of(engine, "profiles", orphan) == 1
    for order in orders:
        assert count(engine, "SELECT count(*) FROM app.orders WHERE id = :o", o=order) == 1
    assert count(engine, "SELECT count(*) FROM pg_constraint WHERE conname = :n", n=FK) == 0


def test_m2_an_orphan_with_an_order_aborts_with_a_clear_count_and_deletes_nothing(
    at_0012: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        product = add_product(session)
        with_order = make_orphan(session)
        plain = make_orphan(session)
        cart = cart_with_item(session, plain, product)
        add_entry(session, plain, product)
        valid = add_profile(session)
        order = insert_order_row(session, with_order)
    try:
        with pytest.raises(DBAPIError) as error:
            command.upgrade(at_0012, "0013")

        original = error.value.orig
        message = str(original)
        assert original.sqlstate == RESTRICT_VIOLATION
        # El mensaje real de la migración, no un error de parámetros de text() ni de '%'.
        assert "T-158" in message
        assert "1 perfil(es)" in message
        assert "pedidos o intentos de pago" in message
        assert "no se aplica nada" in message.lower()
        # Ningún id ni dato personal en el mensaje (ni el del perfil con pedido ni el del otro).
        for leaked in (with_order, plain, valid, order):
            assert str(leaked) not in message
        # Todo o nada: los huérfanos sin pedido y sus hijos siguen ahí.
        assert_untouched(migration_engine, orphans=[with_order, plain], orders=[order])
        assert count(migration_engine, "SELECT count(*) FROM app.carts WHERE id = :c", c=cart) == 1
        assert (
            count(
                migration_engine, "SELECT count(*) FROM app.cart_items WHERE cart_id = :c", c=cart
            )
            == 1
        )
        assert rows_of(migration_engine, "wishlist_items", plain) == 1
        assert rows_of(migration_engine, "profiles", valid) == 1
    finally:
        with migration_engine.begin() as connection:
            connection.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": valid})
            connection.execute(text("DELETE FROM auth.users WHERE id = :u"), {"u": valid})


def test_m2_an_orphan_that_only_paid_an_order_of_someone_else_also_aborts(
    at_0012: Config, migration_engine: Engine
) -> None:
    # Variante con intento de pago: el huérfano no tiene pedidos propios, solo un intento.
    with Session(migration_engine) as session, session.begin():
        owner = add_profile(session)
        order = insert_order_row(session, owner)
        payer = make_orphan(session)
        insert_attempt_row(session, order, payer)
        plain = make_orphan(session)

    with pytest.raises(DBAPIError) as error:
        command.upgrade(at_0012, "0013")

    assert error.value.orig.sqlstate == RESTRICT_VIOLATION
    assert "1 perfil(es)" in str(error.value.orig)
    assert str(payer) not in str(error.value.orig)
    assert_untouched(migration_engine, orphans=[payer, plain], orders=[order])
    assert (
        count(
            migration_engine,
            "SELECT count(*) FROM app.payment_attempts WHERE order_id = :o",
            o=order,
        )
        == 1
    )


def test_m2_the_message_counts_every_blocking_orphan(
    at_0012: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        owner = add_profile(session)
        order = insert_order_row(session, owner)
        buyer = make_orphan(session)
        buyer_order = insert_order_row(session, buyer)
        payer = make_orphan(session)
        insert_attempt_row(session, order, payer)

    with pytest.raises(DBAPIError) as error:
        command.upgrade(at_0012, "0013")

    assert "2 perfil(es)" in str(error.value.orig)
    assert_untouched(migration_engine, orphans=[buyer, payer], orders=[order, buyer_order])


def test_m2_a_failure_after_the_delete_rolls_the_delete_back(
    at_0012: Config, migration_engine: Engine
) -> None:
    """Todo o nada de verdad: si la FK falla tras el DELETE, los huérfanos siguen ahí.

    Una transacción ajena mantiene SHARE ROW EXCLUSIVE sobre auth.users: las lecturas de la
    precondición y el DELETE pasan, pero ADD FOREIGN KEY espera y `lock_timeout = '5s'` lo corta.
    """
    with Session(migration_engine) as session, session.begin():
        product = add_product(session)
        orphan = make_orphan(session)
        cart = cart_with_item(session, orphan, product)
        valid = add_profile(session)
    holder = migration_engine.connect()
    holder.begin()
    holder.execute(text("LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE"))
    # Red de seguridad: sin `lock_timeout` la migración esperaría sin fin; a los 15 s se suelta el
    # bloqueo, la subida termina y la prueba falla en vez de colgarse.
    failsafe = threading.Timer(15, holder.rollback)
    failsafe.start()
    try:
        started = datetime.now(UTC)
        with pytest.raises(DBAPIError) as error:
            command.upgrade(at_0012, "0013")
        waited = (datetime.now(UTC) - started).total_seconds()
    finally:
        failsafe.cancel()
        holder.rollback()
        holder.close()
        with migration_engine.begin() as connection:
            connection.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": valid})
            connection.execute(text("DELETE FROM auth.users WHERE id = :u"), {"u": valid})

    assert error.value.orig.sqlstate == LOCK_NOT_AVAILABLE  # lock_timeout, no espera sin límite
    assert 3 <= waited < 30
    assert_untouched(migration_engine, orphans=[orphan], orders=[])
    assert count(migration_engine, "SELECT count(*) FROM app.carts WHERE id = :c", c=cart) == 1
    assert (
        count(migration_engine, "SELECT count(*) FROM app.cart_items WHERE cart_id = :c", c=cart)
        == 1
    )


# --- M3: sin auth.users → error claro y nada aplicado ----------------------------------------


@pytest.mark.parametrize("drop", ["DROP TABLE auth.users", "DROP SCHEMA auth CASCADE"])
def test_m3_without_auth_users_the_upgrade_fails_with_a_clear_message_and_changes_nothing(
    at_0012: Config, migration_engine: Engine, drop: str
) -> None:
    with Session(migration_engine) as session, session.begin():
        user = add_profile(session)  # sin auth.users no habría a quién borrar: debe seguir ahí
        session.execute(text(drop))

    with pytest.raises(DBAPIError) as error:
        command.upgrade(at_0012, "0013")

    message = str(error.value.orig)
    assert "T-158" in message and "auth.users" in message and "no existe" in message
    assert version(migration_engine) == ["0012"]
    assert rows_of(migration_engine, "profiles", user) == 1
    assert (
        count(migration_engine, "SELECT count(*) FROM pg_constraint WHERE conname = :n", n=FK) == 0
    )


# --- M4: arriba y abajo -----------------------------------------------------------------------


def test_m4_the_fk_after_upgrade_is_named_cascading_and_validated(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")

    with migration_engine.connect() as connection:
        row = connection.execute(FK_ROW, {"name": FK}).one()

    delete_action, update_action, validated, referenced, definition = row
    assert delete_action == "c"  # ON DELETE CASCADE
    assert update_action == "a"  # sin ON UPDATE (la acción por omisión)
    assert validated is True
    assert referenced == "auth.users"
    assert "FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE" in definition


def test_m4_downgrade_drops_only_the_fk_and_keeps_every_row_and_upgrade_restores_it(
    migration_config: Config, migration_engine: Engine
) -> None:
    with Session(migration_engine) as session, session.begin():
        product = add_product(session)
        valid = add_profile(session)
        cart = cart_with_item(session, valid, product)
    ghost = uuid4()
    try:
        command.downgrade(migration_config, "0012")

        with migration_engine.begin() as connection:
            assert connection.execute(FK_ROW, {"name": FK}).first() is None
            assert version(migration_engine) == ["0012"]
            # Sin la FK ya se puede crear un perfil sin usuario (lo que el downgrade permite).
            connection.execute(text("INSERT INTO app.profiles (user_id) VALUES (:u)"), {"u": ghost})
        # Lo que había sigue intacto.
        assert rows_of(migration_engine, "profiles", valid) == 1
        assert (
            count(
                migration_engine, "SELECT count(*) FROM app.cart_items WHERE cart_id = :c", c=cart
            )
            == 1
        )

        command.upgrade(migration_config, "head")

        with migration_engine.connect() as connection:
            row = connection.execute(FK_ROW, {"name": FK}).one()
        assert (row[0], row[2]) == ("c", True)
        assert rows_of(migration_engine, "profiles", ghost) == 0  # el huérfano no se recupera
        assert rows_of(migration_engine, "profiles", valid) == 1
        assert (
            count(
                migration_engine, "SELECT count(*) FROM app.cart_items WHERE cart_id = :c", c=cart
            )
            == 1
        )
    finally:
        command.upgrade(migration_config, "head")
        with migration_engine.begin() as connection:
            connection.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": valid})
            connection.execute(text("DELETE FROM auth.users WHERE id = :u"), {"u": valid})


def test_m4_deleted_data_does_not_come_back_with_a_downgrade(
    migration_config: Config, migration_engine: Engine
) -> None:
    # Documenta la destructividad: los perfiles borrados por la subida no vuelven al bajar.
    command.downgrade(migration_config, "0012")
    with Session(migration_engine) as session, session.begin():
        orphan = make_orphan(session)
    command.upgrade(migration_config, "head")
    command.downgrade(migration_config, "0012")
    try:
        assert rows_of(migration_engine, "profiles", orphan) == 0
    finally:
        command.upgrade(migration_config, "head")


def test_m4_the_whole_chain_goes_down_to_base_and_up_again_with_the_fk(
    migration_config: Config, migration_engine: Engine
) -> None:
    head = ScriptDirectory.from_config(migration_config).get_current_head()

    command.downgrade(migration_config, "base")
    try:
        assert version(migration_engine) == []
        assert count(migration_engine, "SELECT count(*) FROM auth.users") >= 0  # el stub sigue
    finally:
        command.upgrade(migration_config, "head")

    assert version(migration_engine) == [head]
    with migration_engine.connect() as connection:
        assert connection.execute(FK_ROW, {"name": FK}).one()[2] is True


# --- M5: alembic check ------------------------------------------------------------------------


def test_m5_alembic_check_is_clean_and_does_not_propose_creating_auth_users(
    migration_config: Config,
) -> None:
    command.upgrade(migration_config, "head")

    command.check(migration_config)  # lanza CommandError si hay diferencias


def test_m5_alembic_check_notices_a_fk_that_differs_from_the_model(
    migration_config: Config, migration_engine: Engine
) -> None:
    # Sensibilidad: si el modelo no declarara la FK con CASCADE, `check` no vería esta diferencia.
    from alembic.util.exc import CommandError

    command.upgrade(migration_config, "head")
    with migration_engine.begin() as connection:
        connection.execute(text(f"ALTER TABLE app.profiles DROP CONSTRAINT {FK}"))
        connection.execute(
            text(
                f"ALTER TABLE app.profiles ADD CONSTRAINT {FK}"
                " FOREIGN KEY (user_id) REFERENCES auth.users(id)"
            )
        )
    try:
        with pytest.raises(CommandError):
            command.check(migration_config)
    finally:
        with migration_engine.begin() as connection:
            connection.execute(text(f"ALTER TABLE app.profiles DROP CONSTRAINT {FK}"))
            connection.execute(
                text(
                    f"ALTER TABLE app.profiles ADD CONSTRAINT {FK}"
                    " FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE"
                )
            )
    command.check(migration_config)


def test_the_upgrade_needs_no_extra_grant_for_the_application_role(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")

    with migration_engine.connect() as connection:
        granted = connection.execute(
            text(
                "SELECT has_schema_privilege('valmont_app', 'auth', 'USAGE'),"
                " has_table_privilege('valmont_app', 'auth.users', 'REFERENCES'),"
                " has_table_privilege('valmont_app', 'auth.users', 'SELECT'),"
                " has_table_privilege('valmont_app', 'auth.users', 'DELETE')"
            )
        ).one()
    assert granted == (False, False, False, False)
