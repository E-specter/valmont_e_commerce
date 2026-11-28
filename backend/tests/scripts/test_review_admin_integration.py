"""Integración de `review_admin` (T-150, T-159) contra una BD temporal (T-018r) y un Auth simulado.

Nada toca la BD de desarrollo ni el Auth local: la BD la crea y borra la suite, con un
`auth.users` mínimo (T-158) al que aquí se añade `email`; el Auth simulado inserta ahí los usuarios
que el script pide por HTTP. Datos ficticios.
"""

import json
import urllib.error
import urllib.request
from collections.abc import Iterator
from datetime import UTC, date, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.conftest import _temporary_database
from valmont.modules.identity.adapters.persistence import SqlProfileRepository
from valmont.modules.identity.application import EnsureAdult
from valmont.modules.identity.domain import Underage
from valmont.scripts import review_admin as ra

pytestmark = pytest.mark.integration

ADMIN = "admin.demo@example.com"
CUSTOMER = "comprador.demo@example.com"
SERVICE_KEY = "svc-role-fake-0000-aaaa-bbbb"
LOCAL_URL = "http://127.0.0.1:54321"
NOW = datetime(2026, 11, 28, 12, 0, tzinfo=UTC)


class FakeAuth:
    """`urllib.request.urlopen` de Auth: POST crea (422 si existe); PUT guarda la contraseña."""

    def __init__(self, engine: Engine) -> None:
        self.engine = engine
        self.passwords: dict[str, str] = {}
        self.bodies: list[str] = []

    def __call__(self, req, timeout=None):
        body = json.loads(req.data)
        self.bodies.append(req.data.decode())
        with self.engine.begin() as conn:
            if req.get_method() == "POST":
                exists = conn.execute(
                    text("select 1 from auth.users where email = :e"), {"e": body["email"]}
                ).first()
                if exists:
                    raise urllib.error.HTTPError(req.full_url, 422, "exists", {}, None)  # type: ignore[arg-type]
                conn.execute(
                    text("insert into auth.users (id, email) values (:i, :e)"),
                    {"i": uuid4(), "e": body["email"]},
                )
                self.passwords[body["email"]] = body["password"]
            else:
                uid = req.full_url.rsplit("/", 1)[-1]
                email = conn.execute(
                    text("select email from auth.users where id = cast(:i as uuid)"), {"i": uid}
                ).scalar_one()
                self.passwords[email] = body["password"]
        return SimpleNamespace(close=lambda: None)


@pytest.fixture(scope="module")
def rev_engine() -> Iterator[Engine]:
    with _temporary_database("rev") as config:
        engine = create_engine(config.attributes["database_url"])
        with engine.begin() as conn:
            conn.execute(text("alter table auth.users add column if not exists email text"))
        yield engine
        engine.dispose()


@pytest.fixture
def stack(rev_engine, tmp_path, monkeypatch):
    """Limpia las dos cuentas antes y después; `.env` temporal; script sobre la BD temporal."""
    emails = [ADMIN, CUSTOMER]

    def wipe() -> None:
        with rev_engine.begin() as conn:
            conn.execute(
                text(
                    "delete from app.profiles where user_id in "
                    "(select id from auth.users where email = any(:e))"
                ),
                {"e": emails},
            )
            conn.execute(text("delete from auth.users where email = any(:e)"), {"e": emails})

    wipe()
    auth = FakeAuth(rev_engine)
    env = tmp_path / ".env"
    monkeypatch.setattr(ra, "ENV_FILE", env)
    monkeypatch.setattr(ra, "get_engine", lambda: rev_engine)
    monkeypatch.setattr(
        ra,
        "get_settings",
        lambda: SimpleNamespace(environment="dev", supabase_url=LOCAL_URL),
    )
    monkeypatch.setattr(ra.urllib.request, "urlopen", auth)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY)
    yield SimpleNamespace(engine=rev_engine, auth=auth, env=env)
    wipe()


def _env(path) -> dict[str, str]:
    return dict(
        ln.partition("=")[::2] for ln in path.read_text(encoding="utf-8").splitlines() if "=" in ln
    )


def _profile(engine: Engine, email: str):
    with engine.connect() as conn:
        return conn.execute(
            text(
                "select u.id, p.role, p.birth_date, p.privacy_version from auth.users u "
                "left join app.profiles p on p.user_id = u.id where u.email = :e"
            ),
            {"e": email},
        ).one()


def _count(engine: Engine, sql: str, **params) -> int:
    with engine.connect() as conn:
        return conn.execute(text(sql), params).scalar_one()


def test_creates_both_accounts_with_roles_and_birth_dates(stack, capsys):
    ra.main()
    admin, customer = _profile(stack.engine, ADMIN), _profile(stack.engine, CUSTOMER)
    assert (admin.role, admin.birth_date) == ("admin", date(1990, 1, 1))
    assert (customer.role, customer.birth_date) == ("customer", date(1990, 5, 17))
    assert admin.privacy_version and customer.privacy_version
    out = capsys.readouterr().out
    assert f"review_admin: {ADMIN} listo (role=admin)" in out
    assert f"review_admin: {CUSTOMER} listo (role=customer)" in out


def test_passwords_in_env_are_the_ones_sent_to_auth_and_never_printed(stack, capsys):
    ra.main()
    values = _env(stack.env)
    assert values["REVIEW_ADMIN_PASSWORD"] and values["REVIEW_CUSTOMER_PASSWORD"]
    assert values["REVIEW_ADMIN_PASSWORD"] != values["REVIEW_CUSTOMER_PASSWORD"]
    assert stack.auth.passwords == {
        ADMIN: values["REVIEW_ADMIN_PASSWORD"],
        CUSTOMER: values["REVIEW_CUSTOMER_PASSWORD"],
    }
    out, err = capsys.readouterr()
    for secret in (*values.values(), SERVICE_KEY):
        assert secret not in out + err


def test_second_run_is_idempotent(stack):
    ra.main()
    first_env = stack.env.read_bytes()
    first = {e: _profile(stack.engine, e) for e in (ADMIN, CUSTOMER)}
    ra.main()
    assert stack.env.read_bytes() == first_env
    assert (
        _count(
            stack.engine,
            "select count(*) from auth.users where email = any(:e)",
            e=[ADMIN, CUSTOMER],
        )
        == 2
    )
    assert (
        _count(
            stack.engine,
            "select count(*) from app.profiles p join auth.users u on u.id = p.user_id "
            "where u.email = any(:e)",
            e=[ADMIN, CUSTOMER],
        )
        == 2
    )
    assert {e: _profile(stack.engine, e) for e in (ADMIN, CUSTOMER)} == first
    values = _env(stack.env)
    # El 422 de la segunda vuelta alinea Auth con el .env (PUT): misma contraseña
    assert stack.auth.passwords[ADMIN] == values["REVIEW_ADMIN_PASSWORD"]
    assert stack.auth.passwords[CUSTOMER] == values["REVIEW_CUSTOMER_PASSWORD"]


def test_existing_password_changed_in_env_is_aligned_with_auth(stack):
    ra.main()
    text_ = stack.env.read_text(encoding="utf-8")
    old = _env(stack.env)["REVIEW_CUSTOMER_PASSWORD"]
    stack.env.write_text(text_.replace(old, "nueva-clave-ficticia-99"), encoding="utf-8")
    ra.main()
    assert stack.auth.passwords[CUSTOMER] == "nueva-clave-ficticia-99"


def test_customer_profile_can_buy_adult_with_customer_role(stack):
    ra.main()
    customer = _profile(stack.engine, CUSTOMER)
    assert customer.role == "customer"
    with Session(stack.engine) as session:
        EnsureAdult(SqlProfileRepository(session))(customer.id, NOW)  # no lanza: adulto con fecha
    with Session(stack.engine) as session:
        assert SqlProfileRepository(session).get(customer.id).role.value == "customer"


def test_underage_control_proves_the_adult_check_is_real(stack):
    """Control negativo: con fecha de menor, EnsureAdult sí rechaza (valida la prueba anterior)."""
    ra.main()
    customer = _profile(stack.engine, CUSTOMER)
    with stack.engine.begin() as conn:
        conn.execute(
            text("update app.profiles set birth_date = date '2020-01-01' where user_id = :u"),
            {"u": customer.id},
        )
    with Session(stack.engine) as session, pytest.raises(Underage):
        EnsureAdult(SqlProfileRepository(session))(customer.id, NOW)


@pytest.mark.parametrize("email", [ADMIN, CUSTOMER])
def test_existing_profile_keeps_its_birth_date(stack, email):
    ra.main()
    uid = _profile(stack.engine, email).id
    with stack.engine.begin() as conn:
        conn.execute(
            text("update app.profiles set birth_date = date '1985-03-09' where user_id = :u"),
            {"u": uid},
        )
    ra.main()
    assert _profile(stack.engine, email).birth_date == date(1985, 3, 9)


def test_profile_with_null_birth_date_gets_the_account_date(stack):
    ra.main()
    uid = _profile(stack.engine, CUSTOMER).id
    with stack.engine.begin() as conn:
        conn.execute(
            text("update app.profiles set birth_date = null where user_id = :u"), {"u": uid}
        )
    ra.main()
    assert _profile(stack.engine, CUSTOMER).birth_date == date(1990, 5, 17)


def test_roles_are_realigned_to_each_account_never_swapped(stack):
    ra.main()
    with stack.engine.begin() as conn:
        conn.execute(
            text(
                "update app.profiles set role = case when user_id = :c then 'admin' "
                "else 'customer' end where user_id in (:c, :a)"
            ),
            {"c": _profile(stack.engine, CUSTOMER).id, "a": _profile(stack.engine, ADMIN).id},
        )
    ra.main()
    assert _profile(stack.engine, ADMIN).role == "admin"
    assert _profile(stack.engine, CUSTOMER).role == "customer"  # el comprador nunca es admin


def test_does_not_touch_other_users_nor_profiles(stack):
    other = uuid4()
    with stack.engine.begin() as conn:
        conn.execute(
            text("insert into auth.users (id, email) values (:i, 'otro@example.com')"), {"i": other}
        )
        conn.execute(
            text("insert into app.profiles (user_id, role) values (:i, 'customer')"), {"i": other}
        )
    try:
        with stack.engine.connect() as conn:
            before = conn.execute(
                text("select * from app.profiles where user_id = :i"), {"i": other}
            ).all()
        ra.main()
        ra.main()
        with stack.engine.connect() as conn:
            after = conn.execute(
                text("select * from app.profiles where user_id = :i"), {"i": other}
            ).all()
        assert after == before
        assert (
            _count(stack.engine, "select count(*) from auth.users where email = 'otro@example.com'")
            == 1
        )
    finally:
        with stack.engine.begin() as conn:
            conn.execute(text("delete from app.profiles where user_id = :i"), {"i": other})
            conn.execute(text("delete from auth.users where id = :i"), {"i": other})


def test_profile_needs_its_auth_user_fk_t158(stack):
    """El perfil solo existe si el usuario de Auth existe (FK de T-158): el script lo respeta."""
    with pytest.raises(IntegrityError):
        with stack.engine.begin() as conn:
            conn.execute(
                text("insert into app.profiles (user_id, role) values (:i, 'customer')"),
                {"i": uuid4()},
            )
    ra.main()  # el orden POST de Auth y luego perfil no viola la FK
    assert _profile(stack.engine, CUSTOMER).role == "customer"
