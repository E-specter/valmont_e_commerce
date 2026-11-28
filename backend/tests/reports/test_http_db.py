"""`GET /api/v1/reports/*` de punta a punta (T-163; CA-REPORTS-01, 03, 08, 10-14, 16): la app real,
sus proveedores reales (`SqlReportsReadModel`, `SqlClock`) y pedidos sembrados en la BD temporal.
El administrador recibe 200 con la forma exacta (y la acepta el portado del cliente T-166); el
cliente, 403; ninguna respuesta lleva identificadores de usuario; las lecturas no cambian el
esquema `app`. Cada solicitud corre en un SAVEPOINT de la transacción de la prueba."""

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.identity.identity_helpers import T0, InMemoryProfiles, use_test_auth
from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_db_helpers import seed_order, seed_product, snapshot, utc
from tests.reports.test_http_contract import (
    client_accepts_sales,
    client_accepts_status,
    client_accepts_top,
)
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.shared.db import get_session

pytestmark = pytest.mark.integration

RANGE = {"from": "2026-03-09", "to": "2026-03-11"}
PEN = "PEN"


def money(amount: int) -> dict[str, Any]:
    return {"amount": amount, "currency": PEN}


@dataclass
class DbRig:
    client: TestClient
    session: Session
    admin: UUID
    customer: UUID

    def get(self, path: str, who: UUID | None, params: Any = None) -> Any:
        headers = helpers.bearer(who) if who else {}
        return self.client.get(path, params=params, headers=headers)


@pytest.fixture
def db_rig(rsession: Session, monkeypatch: pytest.MonkeyPatch) -> Iterator[DbRig]:
    use_test_auth(monkeypatch)
    profiles = InMemoryProfiles()
    admin, customer = uuid4(), uuid4()
    profiles.rows[admin] = Profile(admin, Role.ADMIN, T0, T0)
    profiles.rows[customer] = Profile(customer, Role.CUSTOMER, T0, T0)
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles

    def request_session() -> Iterator[Session]:
        with rsession.begin_nested():
            yield rsession

    app.dependency_overrides[get_session] = request_session
    yield DbRig(TestClient(app, raise_server_exceptions=False), rsession, admin, customer)


def seed_scenario(session: Session) -> dict[str, UUID]:
    """Dos productos (uno despublicado) y pedidos en los bordes de Lima, con reembolso y vencido."""
    aurora = seed_product(session, sku="VAL-AUR-001", name="Valmont Aurora")
    boreal = seed_product(session, sku="VAL-BOR-002", name="Valmont Boreal", status="draft")
    # 05:00:00Z = 00:00 de Lima del 10/03; 04:59:59Z = 23:59:59 del 09/03.
    seed_order(session, "pagado", paid_at=utc(2026, 3, 10, 5, 0, 0), lines=[(aurora, 2, 100_000)])
    seed_order(
        session, "entregado", paid_at=utc(2026, 3, 10, 4, 59, 59), lines=[(boreal, 1, 50_000)]
    )
    seed_order(
        session,
        "cancelado",
        paid_at=utc(2026, 3, 11, 15),
        lines=[(aurora, 1, 100_000)],
        refunded=True,
    )
    created = utc(2026, 3, 10, 15)
    seed_order(session, "pendiente_pago", created_at=created, expires_at=utc(2099, 1, 1))
    seed_order(session, "pendiente_pago", created_at=created)  # vencido: se cuenta como expirado
    seed_order(session, "expirado", created_at=created)
    seed_order(session, "pagado", paid_at=utc(2026, 2, 1, 15))  # fuera del período
    return {"aurora": aurora, "boreal": boreal}


def test_the_admin_gets_the_exact_sales_report_from_the_database(db_rig: DbRig) -> None:
    seed_scenario(db_rig.session)

    response = db_rig.get(helpers.SALES, db_rig.admin, RANGE)

    assert response.status_code == 200, response.text
    body = response.json()
    assert response.headers["Cache-Control"] == helpers.NO_STORE
    assert set(body) == {"from", "to", "group", "timezone", "totals", "series"}
    assert (body["from"], body["to"], body["group"], body["timezone"]) == (
        "2026-03-09",
        "2026-03-11",
        "day",
        "America/Lima",
    )
    assert [
        (p["period"], p["orders"], p["gross"], p["refunded"], p["net"]) for p in body["series"]
    ] == [
        ("2026-03-09", 1, money(50_000), money(0), money(50_000)),
        ("2026-03-10", 1, money(200_000), money(0), money(200_000)),
        ("2026-03-11", 1, money(100_000), money(100_000), money(0)),
    ]
    assert body["totals"] == {
        "orders": 3,
        "refunded_orders": 1,
        "gross": money(350_000),
        "refunded": money(100_000),
        "net": money(250_000),
    }
    assert client_accepts_sales(body)


def test_the_admin_gets_the_top_products_without_the_refunded_order(db_rig: DbRig) -> None:
    ids = seed_scenario(db_rig.session)

    body = db_rig.get(helpers.TOP, db_rig.admin, RANGE).json()

    assert set(body) == {"from", "to", "sort", "items"} and body["sort"] == "units"
    assert body["items"] == [
        {
            "rank": 1,
            "product_id": str(ids["aurora"]),
            "sku": "VAL-AUR-001",
            "name": "Valmont Aurora",
            "status": "published",
            "units": 2,
            "revenue": money(200_000),
        },
        {
            "rank": 2,
            "product_id": str(ids["boreal"]),
            "sku": "VAL-BOR-002",
            "name": "Valmont Boreal",
            "status": "draft",
            "units": 1,
            "revenue": money(50_000),
        },
    ]
    assert client_accepts_top(body)
    by_revenue = db_rig.get(helpers.TOP, db_rig.admin, RANGE | {"sort": "revenue", "limit": 1})
    assert by_revenue.json()["sort"] == "revenue"
    assert [i["sku"] for i in by_revenue.json()["items"]] == ["VAL-AUR-001"]


def test_the_admin_gets_the_eight_states_and_the_lazy_expiry(db_rig: DbRig) -> None:
    seed_scenario(db_rig.session)

    body = db_rig.get(helpers.STATUS, db_rig.admin, RANGE).json()

    assert set(body) == {"from", "to", "total", "items"}
    assert [(i["status"], i["count"]) for i in body["items"]] == [
        ("pendiente_pago", 1),
        ("pagado", 1),
        ("en_preparacion", 0),
        ("enviado", 0),
        ("listo_para_recojo", 0),
        ("entregado", 1),
        ("cancelado", 1),
        ("expirado", 2),  # el guardado y el pendiente ya vencido
    ]
    assert body["total"] == 6
    assert client_accepts_status(body)


def test_a_database_period_without_sales_is_dense_zeros(db_rig: DbRig) -> None:
    body = db_rig.get(
        helpers.SALES, db_rig.admin, {"from": "2026-04-01", "to": "2026-04-03"}
    ).json()

    assert [p["period"] for p in body["series"]] == ["2026-04-01", "2026-04-02", "2026-04-03"]
    assert body["totals"]["orders"] == 0 and body["totals"]["net"] == money(0)
    assert client_accepts_sales(body)


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_a_customer_is_403_and_an_anonymous_401_against_the_real_database(
    db_rig: DbRig, path: str
) -> None:
    seed_scenario(db_rig.session)

    customer = db_rig.get(path, db_rig.customer, RANGE)
    anonymous = db_rig.get(path, None, RANGE)

    assert customer.status_code == 403 and customer.json()["error"]["code"] == "forbidden"
    assert anonymous.status_code == 401
    for response in (customer, anonymous):
        assert response.headers["Cache-Control"] == helpers.NO_STORE
        assert not {"series", "items", "totals"} & set(helpers.walk_keys(response.json()))


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_no_response_carries_a_user_id_or_personal_text_and_reads_write_nothing(
    db_rig: DbRig, path: str
) -> None:
    seed_scenario(db_rig.session)
    users = db_rig.session.scalars(text("SELECT user_id::text FROM app.orders")).all()
    before = snapshot(db_rig.session)

    response = db_rig.get(path, db_rig.admin, RANGE)

    assert response.status_code == 200 and users
    assert not any(user in response.text for user in users)
    assert not set(helpers.PERSONAL_KEYS) & set(helpers.walk_keys(response.json()))
    assert snapshot(db_rig.session) == before


def test_the_database_range_limits_are_the_http_limits(db_rig: DbRig) -> None:
    ok = db_rig.get(helpers.SALES, db_rig.admin, {"from": "2026-01-01", "to": "2027-01-01"})
    over = db_rig.get(helpers.SALES, db_rig.admin, {"from": "2026-01-01", "to": "2027-01-02"})

    assert ok.status_code == 200 and len(ok.json()["series"]) == 366
    assert over.status_code == 422
    assert over.json()["error"]["details"][0]["loc"] == ["query", "to"]
