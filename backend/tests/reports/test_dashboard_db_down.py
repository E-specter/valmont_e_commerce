"""CA-REPORTS-D3 con la BD caída de verdad (T-141, D-072): la app real, con sus proveedores
reales, y un engine hacia un puerto cerrado. El administrador autenticado recibe 503
`db_unavailable` sin datos parciales y con `no-store`; sin token sigue siendo 401 (la
autenticación va antes de abrir la BD). Sin BD ni red externa."""

from collections.abc import Iterator
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from tests.identity.identity_helpers import T0, InMemoryProfiles, use_test_auth
from tests.reports import reports_http_helpers as helpers
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.shared import db

DASHBOARD = "/api/v1/reports/dashboard"
PASSWORD = f"pw{uuid4().hex}"  # generada aquí: un literal saldría en el traceback del log
UNREACHABLE = f"postgresql+psycopg://appuser:{PASSWORD}@127.0.0.1:1/valmontdb"


@pytest.fixture
def down(monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[TestClient, object, object]]:
    use_test_auth(monkeypatch)
    engine = create_engine(
        UNREACHABLE, connect_args={"connect_timeout": 2}, pool_pre_ping=True, hide_parameters=True
    )
    monkeypatch.setattr(db, "get_engine", lambda: engine)
    profiles = InMemoryProfiles()
    admin, customer = uuid4(), uuid4()
    profiles.rows[admin] = Profile(admin, Role.ADMIN, T0, T0)
    profiles.rows[customer] = Profile(customer, Role.CUSTOMER, T0, T0)
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles
    yield TestClient(app, raise_server_exceptions=False), admin, customer
    engine.dispose()


def test_a_database_that_is_down_is_503_db_unavailable_without_partial_data(
    down: tuple[TestClient, object, object],
) -> None:
    client, admin, _ = down

    response = client.get(DASHBOARD, headers=helpers.bearer(admin))

    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "db_unavailable",
            "message": "Servicio no disponible temporalmente.",
            "details": None,
        }
    }
    assert "no-store" in response.headers["Cache-Control"]
    assert response.headers["X-Request-ID"]
    for leaked in (PASSWORD, "appuser", "127.0.0.1", "postgresql", "psycopg", "Traceback"):
        assert leaked not in response.text


def test_authentication_comes_before_opening_the_database(
    down: tuple[TestClient, object, object],
) -> None:
    client, _, customer = down

    anonymous = client.get(DASHBOARD)
    forbidden = client.get(DASHBOARD, headers=helpers.bearer(customer))

    assert (anonymous.status_code, forbidden.status_code) == (401, 403)
    for response in (anonymous, forbidden):
        assert response.headers["Cache-Control"] == helpers.NO_STORE
