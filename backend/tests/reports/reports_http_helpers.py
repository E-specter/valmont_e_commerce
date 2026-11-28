"""Ayudas HTTP de reports (T-163). La app real (`create_app`) con la autenticación de pruebas, los
perfiles en memoria y los tres proveedores de casos de uso sustituidos por los casos de uso reales
sobre un `ReportsReadModel` y un `Clock` falsos: ni BD ni red. `get_session` falla si algo lo pide.
Datos ficticios."""

from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.identity.identity_helpers import T0, InMemoryProfiles, make_token, use_test_auth
from tests.reports.reports_fakes import NOW, FakeReadModel, FixedClock
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.modules.reports.adapters import http as reports_http
from valmont.modules.reports.application import (
    GetOrdersByStatus,
    GetSalesReport,
    GetTopProducts,
)
from valmont.shared.db import get_session

SALES = "/api/v1/reports/sales"
TOP = "/api/v1/reports/top-products"
STATUS = "/api/v1/reports/orders-by-status"
ROUTES = (SALES, TOP, STATUS)
ROUTE_IDS = ("sales", "top-products", "orders-by-status")
PROVIDERS = {
    SALES: reports_http.get_get_sales_report,
    TOP: reports_http.get_get_top_products,
    STATUS: reports_http.get_get_orders_by_status,
}
NO_STORE = "private, no-store"
UNAUTHENTICATED = {
    "error": {"code": "unauthenticated", "message": "Autenticación requerida.", "details": None}
}
REQUEST_ID = "7e3a1c5d-0b2f-4c8e-9d41-5a6b7c8d9e0f"
PERSONAL_KEYS = (
    "user_id",
    "customer",
    "email",
    "phone",
    "recipient",
    "address",
    "district",
    "full_name",
    "birth",
    "note",
)


def bearer(user_id: object, **claims: object) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(str(user_id), **claims)}"}


def expired_claim() -> int:
    return int((datetime.now(UTC) - timedelta(minutes=5)).timestamp())


class Exploding:
    """Caso de uso que falla con la excepción dada (sustituye a un proveedor)."""

    def __init__(self, error: Exception) -> None:
        self.error = error
        self.calls = 0

    def __call__(self, *args: object, **kwargs: object) -> None:
        self.calls += 1
        raise self.error


def _no_db() -> None:
    raise AssertionError("las pruebas HTTP de reports no deben abrir una sesión de BD")


@dataclass
class Rig:
    app: FastAPI
    client: TestClient
    profiles: InMemoryProfiles
    read_model: FakeReadModel
    admin: UUID
    customer: UUID

    def get(
        self,
        path: str,
        who: UUID | None = None,
        *,
        params: Any = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        """GET; `who=None` sin token (usa `headers` para uno a medida)."""
        sent = bearer(who) if who is not None else {}
        sent.update(headers or {})
        return self.client.get(path, params=params, headers=sent)

    def as_admin(self, path: str, params: Any = None, **kwargs: Any) -> Any:
        return self.get(path, self.admin, params=params, **kwargs)

    def ok(self, path: str, params: Any = None) -> Any:
        response = self.as_admin(path, params)
        assert response.status_code == 200, response.text
        return response.json()

    def override(self, path: str, provider: Callable[..., Any]) -> None:
        self.app.dependency_overrides[PROVIDERS[path]] = provider


def make_rig(
    monkeypatch: pytest.MonkeyPatch,
    *,
    profiles: InMemoryProfiles | None = None,
    read_model: FakeReadModel | None = None,
    now: datetime = NOW,
    jwks_down: bool = False,
) -> Rig:
    if jwks_down:
        use_test_auth(monkeypatch, jwks=None)
    else:
        use_test_auth(monkeypatch)
    profiles = profiles if profiles is not None else InMemoryProfiles()
    read_model = read_model if read_model is not None else FakeReadModel()
    admin, customer = uuid4(), uuid4()
    profiles.rows[admin] = Profile(admin, Role.ADMIN, T0, T0)
    profiles.rows[customer] = Profile(customer, Role.CUSTOMER, T0, T0)
    clock = FixedClock(now)
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles
    app.dependency_overrides[get_session] = _no_db
    app.dependency_overrides[reports_http.get_get_sales_report] = lambda: GetSalesReport(
        read_model, clock
    )
    app.dependency_overrides[reports_http.get_get_top_products] = lambda: GetTopProducts(
        read_model, clock
    )
    app.dependency_overrides[reports_http.get_get_orders_by_status] = lambda: GetOrdersByStatus(
        read_model, clock
    )
    client = TestClient(app, raise_server_exceptions=False)
    return Rig(app, client, profiles, read_model, admin, customer)


@pytest.fixture
def rig(monkeypatch: pytest.MonkeyPatch) -> Iterator[Rig]:
    yield make_rig(monkeypatch)


def walk_keys(node: Any) -> Iterator[str]:
    """Todas las claves de un JSON, a cualquier profundidad."""
    if isinstance(node, dict):
        for key, value in node.items():
            yield key
            yield from walk_keys(value)
    elif isinstance(node, list):
        for item in node:
            yield from walk_keys(item)
