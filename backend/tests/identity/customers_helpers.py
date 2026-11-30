"""Ayudas de T-225 (Clientes del backoffice): usuarios de Auth con correo y perfiles completos en la
BD, el cliente HTTP real con PostgreSQL y capturas de SQL y de la auditoría. Datos ficticios.

El rol que ve `require_admin` sale del `InMemoryProfiles` de la prueba (como en orders); el rol que
ve el directorio sale de `app.profiles`. `CustomerShop.person` guarda el mismo rol en los dos."""

import json
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from tests.identity.identity_helpers import T0, InMemoryProfiles, make_token, use_test_auth
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.shared.config import get_settings
from valmont.shared.db import get_session

CUSTOMERS = "/api/v1/identity/admin/customers"
LIST_KEYS = {"user_id", "full_name", "email", "role", "created_at", "order_count"}
DETAIL_KEYS = {
    "user_id",
    "full_name",
    "email",
    "phone",
    "role",
    "birth_date",
    "privacy_version",
    "privacy_accepted_at",
    "marketing_opt_in",
    "created_at",
}
PAGE_KEYS = {"items", "total", "page", "page_size"}


def letters() -> str:
    """Etiqueta única de solo letras minúsculas: sirve en un nombre y en un correo."""
    return "".join(chr(ord("a") + int(c, 16)) for c in uuid4().hex[:12])


def seed_person(
    session: Session,
    *,
    role: str = "customer",
    full_name: str | None = None,
    email: str | None = None,
    phone: str | None = None,
    birth_date: date | None = None,
    created_at: datetime | None = None,
    preferences: dict[str, Any] | None = None,
    privacy_version: str | None = None,
    privacy_accepted_at: datetime | None = None,
    marketing_opt_in: bool = False,
    user_id: UUID | None = None,
) -> UUID:
    """Usuario de Auth (con correo o sin él) y su perfil completo en `app.profiles`."""
    user = user_id or uuid4()
    session.execute(
        text("INSERT INTO auth.users (id, email) VALUES (:id, :email)"),
        {"id": user, "email": email},
    )
    session.execute(
        text(
            "INSERT INTO app.profiles (user_id, role, full_name, phone, birth_date,"
            " preferences, privacy_version, privacy_accepted_at, marketing_opt_in, created_at)"
            " VALUES (:id, :role, :name, :phone, :birth, CAST(:prefs AS jsonb), :pv, :pa, :mk,"
            " COALESCE(:created, now()))"
        ),
        {
            "id": user,
            "role": role,
            "name": full_name,
            "phone": phone,
            "birth": birth_date,
            "prefs": json.dumps(preferences or {}),
            "pv": privacy_version,
            "pa": privacy_accepted_at,
            "mk": marketing_opt_in,
            "created": created_at,
        },
    )
    return user


def bulk_people(session: Session, count: int, *, name_prefix: str, email_domain: str) -> None:
    """`count` usuarios y perfiles de una sola sentencia (generate_series), para volumen."""
    session.execute(
        text(
            "WITH ids AS (SELECT gen_random_uuid() AS id, g FROM generate_series(1, :n) AS g),"
            " u AS (INSERT INTO auth.users (id, email)"
            "       SELECT id, 'u' || g || '@' || :domain FROM ids RETURNING id)"
            " INSERT INTO app.profiles (user_id, full_name, created_at)"
            " SELECT id, :prefix || ' ' || g, now() - make_interval(secs => g) FROM ids"
        ),
        {"n": count, "domain": email_domain, "prefix": name_prefix},
    )


def auth(user: UUID | None, **claims: object) -> dict[str, str]:
    return {} if user is None else {"Authorization": f"Bearer {make_token(str(user), **claims)}"}


@dataclass
class CustomerShop:
    session: Session
    client: TestClient
    profiles: InMemoryProfiles
    app: FastAPI

    def person(self, role: Role = Role.CUSTOMER, **fields: Any) -> UUID:
        """Persona en Auth, en `app.profiles` y en la memoria de `require_admin` (mismo rol)."""
        user = seed_person(self.session, role=role.value, **fields)
        self.profiles.rows[user] = Profile(user, role, T0, T0)
        return user

    def admin(self, **fields: Any) -> UUID:
        return self.person(Role.ADMIN, **fields)

    def get(self, user: UUID | None, path: str, **params: Any) -> Any:
        return self.client.get(path, headers=auth(user), params=params)

    def listing(self, user: UUID | None, *params: tuple[str, Any]) -> Any:
        """GET del listado; `params` admite repetir un nombre."""
        return self.client.get(CUSTOMERS, headers=auth(user), params=list(params))

    def page(self, admin: UUID, *params: tuple[str, Any]) -> dict[str, Any]:
        response = self.listing(admin, *params)
        assert response.status_code == 200, response.text
        return response.json()

    def detail(self, user: UUID | None, target: object, **kwargs: Any) -> Any:
        return self.client.get(f"{CUSTOMERS}/{target}", headers=auth(user), **kwargs)

    def audit_rows(self, action: str = "identity.customer_viewed", **where: Any) -> list[Any]:
        clauses = "".join(f" AND {name} = :{name}" for name in where)
        rows = self.session.execute(
            text(
                "SELECT action, entity_type, entity_id, actor_id, actor_role, before, after,"
                " request_id FROM app.audit_log WHERE action = :action" + clauses + " ORDER BY id"
            ),
            {"action": action, **where},
        )
        return [dict(r) for r in rows.mappings()]


@pytest.fixture
def cshop(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> Iterator[CustomerShop]:
    use_test_auth(monkeypatch)
    get_settings.cache_clear()
    profiles = InMemoryProfiles()
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles

    def request_session() -> Iterator[Session]:
        with db_session.begin_nested():
            yield db_session

    app.dependency_overrides[get_session] = request_session
    client = TestClient(app, raise_server_exceptions=False)
    yield CustomerShop(db_session, client, profiles, app)
    get_settings.cache_clear()


@contextmanager
def captured(session: Session) -> Iterator[list[str]]:
    """Las sentencias SQL que la sesión envía dentro del bloque."""
    connection = session.connection()
    statements: list[str] = []

    def capture(*args: Any) -> None:
        statements.append(args[2])

    event.listen(connection, "before_cursor_execute", capture)
    try:
        yield statements
    finally:
        event.remove(connection, "before_cursor_execute", capture)


def ids_of(page: dict[str, Any]) -> list[str]:
    return [item["user_id"] for item in page["items"]]


def error_422(response: Any, field: str) -> None:
    assert response.status_code == 422, response.text
    body = response.json()["error"]
    assert body["code"] == "validation_error"
    assert any(d["loc"][0] == "query" and d["loc"][-1] == field for d in body["details"]), body
    assert "Traceback" not in response.text


def server_log(caplog: pytest.LogCaptureFixture) -> str:
    """Lo que registra el servidor (mensajes y trazas). Se excluye el cliente de pruebas
    (`httpx*`), que escribe la URL con su query y no existe en producción."""
    lines = [
        f"{r.name} {r.getMessage()} {r.exc_text or ''} {r.exc_info[1] if r.exc_info else ''}"
        for r in caplog.records
        if not r.name.startswith(("httpx", "httpcore"))
    ]
    return chr(10).join(lines)
