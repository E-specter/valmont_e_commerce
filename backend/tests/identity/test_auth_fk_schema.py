"""FK de perfiles hacia auth.users contra la BD (T-158, D-052; F1-F4, I1, I2 e I3 real).

Las BD de pruebas llevan un `auth.users` mínimo (solo `id`, conftest.py). Los datos son ficticios.
"""

from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.cart.cart_helpers import add_auth_user, add_cart, add_item, add_product, add_profile
from tests.identity.identity_helpers import make_token, use_test_auth
from tests.orders.orders_db_helpers import insert_order_row
from tests.payments.payments_db_helpers import insert_attempt_row
from tests.wishlist.wishlist_helpers import add_entry
from valmont.main import create_app
from valmont.modules.identity.adapters.persistence import ProfileRow, SqlProfileRepository
from valmont.modules.identity.application import EnsureProfile
from valmont.modules.identity.domain import UnknownUser
from valmont.shared import db

pytestmark = pytest.mark.integration

FK = "fk_profiles_user_id_users"
FOREIGN_KEY_VIOLATION = "23503"  # también el RESTRICT de orders y payment_attempts (no 23001)
ME = "/api/v1/identity/me"
OTHER_ROUTES = ["/api/v1/wishlist", "/api/v1/orders", "/api/v1/cart"]


def profile_count(session: Session, user_id: UUID) -> int:
    return session.scalar(select(func.count()).select_from(ProfileRow).filter_by(user_id=user_id))


def count(session: Session, table: str, column: str, value: UUID) -> int:
    return session.scalar(
        text(f"SELECT count(*) FROM app.{table} WHERE {column} = :v"), {"v": value}
    )


def auth_count(session: Session, user_id: UUID) -> int:
    return session.scalar(text("SELECT count(*) FROM auth.users WHERE id = :id"), {"id": user_id})


def violation(session: Session, statement: str, **params: object) -> IntegrityError:
    """Ejecuta `statement` esperando que la BD lo rechace; el SAVEPOINT deja usable la sesión."""
    with pytest.raises(IntegrityError) as error, session.begin_nested():
        session.execute(text(statement), params)
    return error.value


# --- La FK en el catálogo ---------------------------------------------------------------------


def test_the_fk_is_named_cascading_validated_and_points_to_auth_users(db_session: Session) -> None:
    row = db_session.execute(
        text(
            "SELECT confdeltype, convalidated, confrelid::regclass::text, pg_get_constraintdef(oid)"
            " FROM pg_constraint WHERE conrelid = 'app.profiles'::regclass AND conname = :n"
        ),
        {"n": FK},
    ).one()

    assert row[:3] == ("c", True, "auth.users")
    assert row[3] == "FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE"


def test_the_only_foreign_keys_into_profiles_keep_their_actions(db_session: Session) -> None:
    # carts, wishlist y la memoria del asistente (0015, CA-ASSISTANT-44) caen con el perfil;
    # orders y payment_attempts lo frenan (RESTRICT).
    rows = db_session.execute(
        text(
            "SELECT conrelid::regclass::text, confdeltype FROM pg_constraint"
            " WHERE contype = 'f' AND confrelid = 'app.profiles'::regclass"
        )
    ).all()

    assert {(table, action) for table, action in rows} == {
        ("app.assistant_conversations", "c"),
        ("app.assistant_notice_acceptances", "c"),
        ("app.assistant_tastes", "c"),
        ("app.carts", "c"),
        ("app.wishlist_items", "c"),
        ("app.orders", "r"),
        ("app.payment_attempts", "r"),
    }


# --- F1: no hay perfil sin usuario de Auth ----------------------------------------------------


def test_f1_a_profile_without_an_auth_user_is_rejected_with_the_named_fk(
    db_session: Session,
) -> None:
    error = violation(db_session, "INSERT INTO app.profiles (user_id) VALUES (:u)", u=uuid4())

    assert error.orig.sqlstate == FOREIGN_KEY_VIOLATION
    assert error.orig.diag.constraint_name == FK
    assert error.orig.diag.table_name == "profiles"


def test_f1_an_existing_user_gets_a_profile(db_session: Session) -> None:
    user = add_auth_user(db_session, uuid4())

    db_session.execute(text("INSERT INTO app.profiles (user_id) VALUES (:u)"), {"u": user})

    assert profile_count(db_session, user) == 1


def test_f1_changing_a_profile_to_an_unknown_user_is_rejected(db_session: Session) -> None:
    user = add_profile(db_session)

    error = violation(
        db_session, "UPDATE app.profiles SET user_id = :new WHERE user_id = :u", new=uuid4(), u=user
    )

    assert error.orig.diag.constraint_name == FK
    assert profile_count(db_session, user) == 1


# --- F2: borrar al usuario arrastra su perfil, carrito y lista; no los de otro -----------------


def test_f2_deleting_the_auth_user_cascades_to_profile_cart_items_and_wishlist(
    db_session: Session,
) -> None:
    product = add_product(db_session)
    mine, other = add_profile(db_session), add_profile(db_session)
    my_cart, other_cart = add_cart(db_session, mine), add_cart(db_session, other)
    for cart in (my_cart, other_cart):
        add_item(db_session, cart, product)
    add_entry(db_session, mine, product)
    add_entry(db_session, other, product)

    db_session.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": mine})

    assert profile_count(db_session, mine) == 0
    assert count(db_session, "carts", "id", my_cart) == 0
    assert count(db_session, "cart_items", "cart_id", my_cart) == 0
    assert count(db_session, "wishlist_items", "user_id", mine) == 0
    # El otro cliente conserva todo, incluido su usuario de Auth.
    assert profile_count(db_session, other) == 1
    assert count(db_session, "carts", "id", other_cart) == 1
    assert count(db_session, "cart_items", "cart_id", other_cart) == 1
    assert count(db_session, "wishlist_items", "user_id", other) == 1
    assert auth_count(db_session, other) == 1
    assert count(db_session, "products", "id", product) == 1  # el catálogo no se toca


def test_f2_the_cascade_keeps_the_audit_trail_that_only_carries_an_actor_id(
    db_session: Session,
) -> None:
    # audit_log, stock_movements y order_status_history guardan actor_id sin FK (D-052).
    user = add_profile(db_session)
    entity = str(uuid4())
    db_session.execute(
        text(
            "INSERT INTO app.audit_log (action, entity_type, entity_id, actor_id, after)"
            " VALUES ('catalog.product_created', 'product', :e, :a, '{}')"
        ),
        {"e": entity, "a": user},
    )

    db_session.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": user})

    assert profile_count(db_session, user) == 0
    assert (
        db_session.scalar(
            text("SELECT count(*) FROM app.audit_log WHERE entity_id = :e"), {"e": entity}
        )
        == 1
    )


def test_f2_deleting_an_auth_user_without_profile_changes_nothing_else(db_session: Session) -> None:
    kept = add_profile(db_session)
    lonely = add_auth_user(db_session, uuid4())

    db_session.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": lonely})

    assert auth_count(db_session, lonely) == 0
    assert profile_count(db_session, kept) == 1


# --- F3 y F4: pedidos e intentos de pago frenan el borrado -------------------------------------


def test_f3_a_user_with_an_order_cannot_be_deleted_and_nothing_changes(db_session: Session) -> None:
    product = add_product(db_session)
    user = add_profile(db_session)
    cart = add_cart(db_session, user)
    add_item(db_session, cart, product)
    order = insert_order_row(db_session, user)

    error = violation(db_session, "DELETE FROM auth.users WHERE id = :id", id=user)

    assert error.orig.sqlstate == FOREIGN_KEY_VIOLATION
    assert error.orig.diag.table_name == "orders"  # el freno es la FK de orders, no la de profiles
    assert auth_count(db_session, user) == 1
    assert profile_count(db_session, user) == 1
    assert count(db_session, "orders", "id", order) == 1
    assert count(db_session, "carts", "id", cart) == 1
    assert count(db_session, "cart_items", "cart_id", cart) == 1  # la cascada no queda a medias


def test_f4_a_user_with_a_payment_attempt_cannot_be_deleted(db_session: Session) -> None:
    # El pagador no tiene pedidos propios: el único freno es payment_attempts.
    owner = add_profile(db_session)
    order = insert_order_row(db_session, owner)
    payer = add_profile(db_session)
    insert_attempt_row(db_session, order, payer)
    add_entry(db_session, payer, add_product(db_session))

    error = violation(db_session, "DELETE FROM auth.users WHERE id = :id", id=payer)

    assert error.orig.sqlstate == FOREIGN_KEY_VIOLATION
    assert error.orig.diag.table_name == "payment_attempts"
    assert auth_count(db_session, payer) == 1
    assert profile_count(db_session, payer) == 1
    assert count(db_session, "payment_attempts", "user_id", payer) == 1
    assert count(db_session, "wishlist_items", "user_id", payer) == 1


def test_f3_the_failed_delete_does_not_touch_other_customers(db_session: Session) -> None:
    blocked, other = add_profile(db_session), add_profile(db_session)
    insert_order_row(db_session, blocked)
    insert_order_row(db_session, other)

    violation(db_session, "DELETE FROM auth.users WHERE id = ANY(:ids)", ids=[blocked, other])

    # Un solo DELETE sobre dos usuarios: si uno está bloqueado, ninguno se borra.
    assert auth_count(db_session, blocked) == 1
    assert auth_count(db_session, other) == 1


# --- I1 e I2: SqlProfileRepository.add_if_absent ---------------------------------------------


def test_i1_add_if_absent_for_an_unknown_user_raises_unknown_user_and_creates_nothing(
    db_session: Session,
) -> None:
    user = uuid4()  # no está en auth.users
    repo = SqlProfileRepository(db_session)

    with pytest.raises(UnknownUser) as error, db_session.begin_nested():
        repo.add_if_absent(user)

    assert profile_count(db_session, user) == 0
    # Sin datos: ni el id ni el nombre de la FK en el mensaje ni en la causa encadenada.
    assert str(error.value) == "" and error.value.args == ()
    assert error.value.__cause__ is None and error.value.__suppress_context__


def test_i1_ensure_profile_lets_unknown_user_reach_the_caller(db_session: Session) -> None:
    with pytest.raises(UnknownUser), db_session.begin_nested():
        EnsureProfile(SqlProfileRepository(db_session))(uuid4())


def test_i1_another_integrity_error_is_not_turned_into_unknown_user(db_session: Session) -> None:
    # Con el usuario existente, otro CHECK ajeno a la FK hace fallar el INSERT: debe subir tal cual.
    user = add_auth_user(db_session, uuid4())
    db_session.execute(
        text(
            "ALTER TABLE app.profiles ADD CONSTRAINT zz_t158_probe CHECK (role = 'probe') NOT VALID"
        )
    )  # DDL transaccional: el rollback de la fixture lo deshace
    repo = SqlProfileRepository(db_session)

    with pytest.raises(IntegrityError) as error, db_session.begin_nested():
        repo.add_if_absent(user)

    assert not isinstance(error.value, UnknownUser)
    assert error.value.orig.diag.constraint_name == "zz_t158_probe"


def test_i2_adding_an_existing_user_twice_is_idempotent_and_leaves_one_row(
    db_session: Session,
) -> None:
    user = add_auth_user(db_session, uuid4())
    repo = SqlProfileRepository(db_session)

    repo.add_if_absent(user)
    repo.add_if_absent(user)
    repo.add_if_absent(user)

    assert profile_count(db_session, user) == 1


def test_i2_adding_a_user_whose_profile_already_exists_does_not_check_the_fk_again(
    db_session: Session,
) -> None:
    # El ON CONFLICT DO NOTHING gana antes que la FK: nada que reportar.
    user = add_profile(db_session)

    SqlProfileRepository(db_session).add_if_absent(user)

    assert profile_count(db_session, user) == 1


def test_i2_ensure_profile_for_an_existing_user_returns_the_profile(db_session: Session) -> None:
    user = add_auth_user(db_session, uuid4())

    profile = EnsureProfile(SqlProfileRepository(db_session))(user)

    assert profile.user_id == user and profile.role.value == "customer"


# --- I3 real: token vigente de un usuario que ya no existe en Auth ------------------------------


@pytest.fixture
def api(db_engine: Engine, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    use_test_auth(monkeypatch)
    monkeypatch.setattr(db, "get_engine", lambda: db_engine)
    return TestClient(create_app(), raise_server_exceptions=False)


@pytest.fixture
def auth_user(db_engine: Engine) -> Iterator[UUID]:
    """Usuario de Auth confirmado (de verdad); se borra al terminar, con su perfil."""
    user = uuid4()
    with db_engine.begin() as connection:
        connection.execute(text("INSERT INTO auth.users (id) VALUES (:id)"), {"id": user})
    yield user
    with db_engine.begin() as connection:
        connection.execute(text("DELETE FROM app.profiles WHERE user_id = :id"), {"id": user})
        connection.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": user})


def bearer(user: UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(str(user))}"}


def stored_profiles(engine: Engine, user: UUID) -> int:
    with Session(engine) as session:
        return profile_count(session, user)


def assert_plain_401(response: object) -> None:
    assert response.status_code == 401, response.text
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert response.json() == {
        "error": {"code": "unauthenticated", "message": "Autenticación requerida.", "details": None}
    }
    for leaked in (FK, "auth.users", "profiles", "INSERT", "violates", "foreign key"):
        assert leaked not in response.text


def test_i3_a_valid_token_of_a_user_unknown_to_auth_is_401_and_creates_no_profile(
    api: TestClient, db_engine: Engine, caplog: pytest.LogCaptureFixture
) -> None:
    ghost = uuid4()

    response = api.get(ME, headers=bearer(ghost))

    assert_plain_401(response)
    assert stored_profiles(db_engine, ghost) == 0
    assert FK not in caplog.text and str(ghost) not in response.text


def test_i3_a_token_of_a_user_deleted_from_auth_stops_working_and_does_not_recreate_the_profile(
    api: TestClient, db_engine: Engine, auth_user: UUID
) -> None:
    headers = bearer(auth_user)
    assert api.get(ME, headers=headers).status_code == 200
    assert stored_profiles(db_engine, auth_user) == 1

    with db_engine.begin() as connection:  # lo que haría la Admin API de Auth
        connection.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": auth_user})

    assert stored_profiles(db_engine, auth_user) == 0  # la cascada se llevó el perfil
    assert_plain_401(api.get(ME, headers=headers))
    assert_plain_401(api.patch(ME, headers=headers, json={"full_name": "Ana Torres"}))
    assert stored_profiles(db_engine, auth_user) == 0  # ni GET ni PATCH lo recrean


@pytest.mark.parametrize("path", OTHER_ROUTES)
def test_i3_every_authenticated_route_answers_401_for_a_deleted_user(
    api: TestClient, db_engine: Engine, path: str
) -> None:
    ghost = uuid4()

    assert_plain_401(api.get(path, headers=bearer(ghost)))
    assert stored_profiles(db_engine, ghost) == 0


def test_i3_deleting_one_user_does_not_log_out_another(
    api: TestClient, db_engine: Engine, auth_user: UUID
) -> None:
    survivor = uuid4()
    with db_engine.begin() as connection:
        connection.execute(text("INSERT INTO auth.users (id) VALUES (:id)"), {"id": survivor})
    try:
        assert api.get(ME, headers=bearer(auth_user)).status_code == 200
        assert api.get(ME, headers=bearer(survivor)).status_code == 200
        with db_engine.begin() as connection:
            connection.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": auth_user})

        assert_plain_401(api.get(ME, headers=bearer(auth_user)))
        reread = api.get(ME, headers=bearer(survivor))
        assert reread.status_code == 200 and reread.json()["user_id"] == str(survivor)
    finally:
        with db_engine.begin() as connection:
            connection.execute(text("DELETE FROM auth.users WHERE id = :id"), {"id": survivor})


def test_i3_an_existing_auth_user_still_gets_the_profile_created_on_first_call(
    api: TestClient, db_engine: Engine, auth_user: UUID
) -> None:
    assert stored_profiles(db_engine, auth_user) == 0

    response = api.get(ME, headers=bearer(auth_user))

    assert response.status_code == 200
    assert response.json()["user_id"] == str(auth_user) and response.json()["role"] == "customer"
    assert stored_profiles(db_engine, auth_user) == 1
