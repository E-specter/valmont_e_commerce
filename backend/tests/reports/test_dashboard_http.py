"""`GET /api/v1/reports/dashboard` sin BD (T-141; SPEC reports §13, D-073; CA-REPORTS-D1 a D3).

La app real con los tres casos de uso sustituidos por falsos que anotan con qué se les llama:
qué consultas hace el resumen, la forma exacta de las filas (REPORTS-D2: sin `user_id`, distrito,
SKU ni stock físico, aunque el caso de uso los entregue), el OpenAPI, 401/403/503 con `no-store`,
todo o nada (REPORTS-D3) y solo GET (REPORTS-D4). Datos ficticios."""

from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy.exc import OperationalError

from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_fakes import NOW
from tests.reports.reports_http_helpers import (
    NO_STORE,
    PERSONAL_KEYS,
    SALES,
    UNAUTHENTICATED,
    Rig,
    bearer,
    expired_claim,
    walk_keys,
)
from valmont.modules.inventory.adapters import admin_http as inventory_admin_http
from valmont.modules.inventory.adapters import wiring as inventory_wiring
from valmont.modules.inventory.domain import AvailabilityStatus, StockPage, StockQuery, StockView
from valmont.modules.orders.adapters import wiring as orders_wiring
from valmont.modules.orders.application import AdminOrderQuery, OrderPage, OrderSummary
from valmont.modules.orders.domain import OrderStatus
from valmont.modules.reports.domain import ReportGroup

rig = helpers.rig
DASHBOARD = "/api/v1/reports/dashboard"
TOP_KEYS = {
    "to_prepare",
    "pending_payment",
    "low_stock",
    "out_of_stock",
    "orders_to_prepare",
    "low_stock_items",
    "sales",
}
ORDER_KEYS = {"id", "number", "status", "total", "recipient_name", "created_at"}
STOCK_KEYS = {"product_id", "name", "available"}
SALES_KEYS = {"from", "to", "net", "orders"}
# Lo que REPORTS-D2 prohíbe, además de los textos personales de las otras rutas de reports.
FORBIDDEN_KEYS = {
    "user_id", "district", "sku", "on_hand", "reserved", "product_status", "item_count",
    "expires_at", "estimated_delivery_on", "phone", "address_line", "email", "department",
    "province", *PERSONAL_KEYS,
}  # fmt: skip
DISTRICT = "Miraflores Ficticio"
SECRET_SKU = "VAL-SECRETO-001"
CUSTOMER_ID = uuid4()
UNAVAILABLE = OperationalError("SELECT 1", None, Exception("password=hunter2 host=db.interno"))
EXPECTED_503 = {
    "error": {
        "code": "db_unavailable",
        "message": "Servicio no disponible temporalmente.",
        "details": None,
    }
}


def summary(n: int, status: OrderStatus = OrderStatus.PAID) -> OrderSummary:
    created = NOW - timedelta(hours=n)
    return OrderSummary(
        id=UUID(int=n),
        number=n,
        user_id=CUSTOMER_ID,
        status=status,
        total_amount=100_000 + n,
        item_count=2,
        created_at=created,
        expires_at=created + timedelta(minutes=30),
        estimated_delivery_on=date(2026, 12, 1),
        recipient_name=f"Cliente {n}",
        district=DISTRICT,
    )


def stock_view(n: int, status: AvailabilityStatus, available: int) -> StockView:
    return StockView(
        product_id=UUID(int=1000 + n),
        sku=f"{SECRET_SKU}-{n}",
        name=f"Reloj {n}",
        product_status="published",
        on_hand=available + 7,
        reserved=7,
        available=available,
        status=status,
    )


@dataclass
class FakeOrders:
    """`ListAdminOrders`: filtra por estado y pagina como el listado real."""

    paid: int = 7
    pending: int = 3
    queries: list[AdminOrderQuery] = field(default_factory=list)
    error: Exception | None = None

    def __call__(self, query: AdminOrderQuery) -> OrderPage:
        self.queries.append(query)
        if self.error:
            raise self.error
        total = {OrderStatus.PAID: self.paid, OrderStatus.PENDING_PAYMENT: self.pending}[
            query.status
        ]
        first = (query.page - 1) * query.page_size
        items = tuple(
            summary(n, query.status)
            for n in range(first + 1, min(first + query.page_size, total) + 1)
        )
        return OrderPage(items, total, query.page, query.page_size)


@dataclass
class FakeStock:
    low: int = 6
    out: int = 2
    queries: list[StockQuery] = field(default_factory=list)
    error: Exception | None = None

    def list_all(self, query: StockQuery) -> StockPage:
        self.queries.append(query)
        if self.error:
            raise self.error
        views = {
            AvailabilityStatus.LOW_STOCK: [
                stock_view(n, AvailabilityStatus.LOW_STOCK, 1 + n % 2) for n in range(self.low)
            ],
            AvailabilityStatus.OUT_OF_STOCK: [
                stock_view(100 + n, AvailabilityStatus.OUT_OF_STOCK, 0) for n in range(self.out)
            ],
        }[query.status]
        first = (query.page - 1) * query.page_size
        return StockPage(views[first : first + query.page_size], len(views))

    def get(self, product_id: UUID) -> None:  # pragma: no cover - no se usa
        raise AssertionError("el resumen solo lista")


def wire(
    rig: Rig, orders: FakeOrders | None = None, stock: FakeStock | None = None
) -> tuple[FakeOrders, FakeStock]:
    orders, stock = orders or FakeOrders(), stock or FakeStock()
    rig.app.dependency_overrides[orders_wiring.get_list_admin_orders] = lambda: orders
    rig.app.dependency_overrides[inventory_wiring.get_stock_reader] = lambda: stock
    return orders, stock


def assert_error_only(response: Any, status: int, code: str) -> None:
    body = response.json()
    assert response.status_code == status
    assert set(body) == {"error"} and body["error"]["code"] == code
    # 403: el de la ruta (`private, no-store`); 500 y 503 inesperados: el del middleware común.
    assert "no-store" in response.headers["Cache-Control"]
    assert not (TOP_KEYS - {"sales"}) & set(walk_keys(body))


# --------------------------------------------------------------------------------------------
# REPORTS-D1 / D2: qué se consulta y qué se devuelve
def test_the_admin_gets_the_exact_summary(rig: Rig) -> None:
    wire(rig)

    response = rig.as_admin(DASHBOARD)

    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == NO_STORE
    body = response.json()
    assert set(body) == TOP_KEYS
    assert (body["to_prepare"], body["pending_payment"]) == (7, 3)
    assert (body["low_stock"], body["out_of_stock"]) == (6, 2)
    assert body["orders_to_prepare"] == [
        {
            "id": str(UUID(int=n)),
            "number": f"VAL-{n:06d}",
            "status": "pagado",
            "total": {"amount": 100_000 + n, "currency": "PEN"},
            "recipient_name": f"Cliente {n}",
            "created_at": (NOW - timedelta(hours=n)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for n in range(1, 6)
    ]
    assert body["low_stock_items"] == [
        {"product_id": str(UUID(int=1000 + n)), "name": f"Reloj {n}", "available": 1 + n % 2}
        for n in range(4)
    ]
    assert set(body["sales"]) == SALES_KEYS


def test_rows_have_exactly_the_documented_keys_and_nothing_personal(rig: Rig) -> None:
    wire(rig)

    response = rig.as_admin(DASHBOARD)

    body = response.json()
    assert all(set(o) == ORDER_KEYS for o in body["orders_to_prepare"])
    assert all(set(i) == STOCK_KEYS for i in body["low_stock_items"])
    assert set(body["sales"]["net"]) == {"amount", "currency"}
    assert not FORBIDDEN_KEYS & set(walk_keys(body))
    for leaked in (str(CUSTOMER_ID), DISTRICT, SECRET_SKU):
        assert leaked not in response.text


def test_the_summary_asks_for_the_same_pages_as_the_listings(rig: Rig) -> None:
    orders, stock = wire(rig)

    rig.ok(DASHBOARD)

    # Los cinco primeros pagados, un pendiente (solo el total), los cuatro primeros con stock
    # bajo y uno sin stock (solo el total): sin filtros de texto ni de fecha.
    assert sorted(orders.queries, key=lambda q: q.page_size) == [
        AdminOrderQuery(OrderStatus.PENDING_PAYMENT, None, None, None, 1, 1),
        AdminOrderQuery(OrderStatus.PAID, None, None, None, 1, 5),
    ]
    assert sorted(stock.queries, key=lambda q: q.page_size) == [
        StockQuery(None, AvailabilityStatus.OUT_OF_STOCK, 1, 1),
        StockQuery(None, AvailabilityStatus.LOW_STOCK, 1, 4),
    ]


def test_sales_are_the_last_30_days_of_the_sales_report(rig: Rig) -> None:
    wire(rig)

    body = rig.ok(DASHBOARD)["sales"]

    report = rig.ok(SALES, {"group": "month"})
    assert body == {
        "from": report["from"],
        "to": report["to"],
        "net": report["totals"]["net"],
        "orders": report["totals"]["orders"],
    }
    assert (rig.read_model.sales_calls[0][1], rig.read_model.sales_calls[0][0].date_to) == (
        ReportGroup.MONTH,
        date(2026, 11, 28),
    )
    assert body["to"] == "2026-11-28" and body["from"] == "2026-10-30"


def test_an_empty_store_gives_zeros_and_empty_lists(rig: Rig) -> None:
    wire(rig, FakeOrders(paid=0, pending=0), FakeStock(low=0, out=0))

    body = rig.ok(DASHBOARD)

    assert (body["to_prepare"], body["pending_payment"], body["low_stock"]) == (0, 0, 0)
    assert body["out_of_stock"] == 0
    assert body["orders_to_prepare"] == [] and body["low_stock_items"] == []
    assert body["sales"]["orders"] == 0 and body["sales"]["net"] == {"amount": 0, "currency": "PEN"}


def test_fewer_rows_than_the_page_keep_the_real_totals(rig: Rig) -> None:
    wire(rig, FakeOrders(paid=2, pending=0), FakeStock(low=3, out=0))

    body = rig.ok(DASHBOARD)

    assert body["to_prepare"] == 2 and len(body["orders_to_prepare"]) == 2
    assert body["low_stock"] == 3 and len(body["low_stock_items"]) == 3


def test_query_parameters_are_ignored(rig: Rig) -> None:
    wire(rig)

    plain = rig.ok(DASHBOARD)
    with_params = rig.ok(DASHBOARD, {"from": "2000-01-01", "to": "2000-01-02", "status": "x"})

    assert with_params == plain


# --------------------------------------------------------------------------------------------
# REPORTS-D3 / CA-REPORTS-D3: autorización, antes que cualquier lectura
def test_without_a_token_it_is_401_with_no_store_and_nothing_is_read(rig: Rig) -> None:
    orders, stock = wire(rig)

    response = rig.get(DASHBOARD)

    assert response.status_code == 401 and response.json() == UNAUTHENTICATED
    assert response.headers["Cache-Control"] == NO_STORE
    assert orders.queries == [] and stock.queries == [] and rig.read_model.calls == 0


@pytest.mark.parametrize(
    "headers",
    [
        {"Authorization": "Bearer no-es-un-jwt"},
        {"Authorization": "Basic abc"},
        {"Authorization": ""},
    ],
    ids=["garbage", "wrong-scheme", "empty"],
)
def test_an_invalid_token_is_401_with_no_store(rig: Rig, headers: dict[str, str]) -> None:
    orders, _ = wire(rig)

    response = rig.get(DASHBOARD, headers=headers)

    assert response.status_code == 401
    assert response.headers["Cache-Control"] == NO_STORE
    assert orders.queries == []


def test_an_expired_token_is_401(rig: Rig) -> None:
    orders, _ = wire(rig)

    response = rig.client.get(DASHBOARD, headers=bearer(rig.admin, exp=expired_claim()))

    assert response.status_code == 401 and response.headers["Cache-Control"] == NO_STORE
    assert orders.queries == []


def test_a_customer_is_403_with_no_store_and_nothing_is_read(rig: Rig) -> None:
    orders, stock = wire(rig)

    response = rig.get(DASHBOARD, rig.customer)

    assert_error_only(response, 403, "forbidden")
    assert orders.queries == [] and stock.queries == [] and rig.read_model.calls == 0


def test_a_role_claim_in_the_token_does_not_make_an_admin(rig: Rig) -> None:
    orders, _ = wire(rig)

    response = rig.client.get(
        DASHBOARD, headers=bearer(rig.customer, app_metadata={"role": "admin"}, role="admin")
    )

    assert response.status_code == 403
    assert orders.queries == []


def test_a_customer_cannot_widen_the_summary_with_parameters(rig: Rig) -> None:
    orders, _ = wire(rig)

    response = rig.get(DASHBOARD, rig.customer, params={"user_id": str(uuid4())})

    assert response.status_code == 403 and orders.queries == []


# --------------------------------------------------------------------------------------------
# REPORTS-D3: todo o nada
@pytest.mark.parametrize("part", ["orders", "stock", "sales"])
def test_a_database_that_does_not_answer_is_a_503_without_partial_data(rig: Rig, part: str) -> None:
    orders, stock = wire(rig)
    if part == "orders":
        orders.error = UNAVAILABLE
    elif part == "stock":
        stock.error = UNAVAILABLE
    else:
        rig.read_model.sales = lambda *_: (_ for _ in ()).throw(UNAVAILABLE)  # type: ignore[method-assign]

    response = rig.as_admin(DASHBOARD)

    assert response.status_code == 503 and response.json() == EXPECTED_503
    assert "no-store" in response.headers["Cache-Control"]  # 503 del middleware común
    assert response.headers["X-Request-ID"]
    for leaked in ("hunter2", "db.interno", "SELECT", "OperationalError"):
        assert leaked not in response.text


@pytest.mark.parametrize("part", ["orders", "stock"])
def test_an_unexpected_failure_is_a_generic_500_with_no_store(rig: Rig, part: str) -> None:
    orders, stock = wire(rig)
    (orders if part == "orders" else stock).error = RuntimeError("detalle interno 4111111111111111")

    response = rig.as_admin(DASHBOARD)

    assert_error_only(response, 500, "internal_error")
    for leaked in ("detalle interno", "4111", "Traceback", "RuntimeError", ".py"):
        assert leaked not in response.text


def test_a_failure_in_the_providers_is_a_503_too(rig: Rig) -> None:
    def down() -> None:
        raise UNAVAILABLE

    rig.app.dependency_overrides[orders_wiring.get_list_admin_orders] = down
    rig.app.dependency_overrides[inventory_wiring.get_stock_reader] = lambda: FakeStock()

    response = rig.as_admin(DASHBOARD)

    assert response.status_code == 503 and response.json() == EXPECTED_503
    assert "no-store" in response.headers["Cache-Control"]


# --------------------------------------------------------------------------------------------
# REPORTS-D4: solo GET
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_only_get_is_allowed(rig: Rig, method: str) -> None:
    orders, stock = wire(rig)

    response = rig.client.request(method, DASHBOARD, headers=bearer(rig.admin), json={})

    assert response.status_code == 405
    assert response.headers["Allow"] == "GET"
    assert orders.queries == [] and stock.queries == []


def test_a_head_request_does_not_expose_the_summary(rig: Rig) -> None:
    wire(rig)

    response = rig.client.head(DASHBOARD, headers=bearer(rig.admin))

    assert response.status_code == 405


# --------------------------------------------------------------------------------------------
# El proveedor de stock se movió a `inventory/adapters/wiring.py`: sigue siendo uno solo.
def test_the_stock_reader_provider_is_the_same_object_in_both_modules() -> None:
    assert inventory_admin_http.get_stock_reader is inventory_wiring.get_stock_reader


def test_one_override_of_the_wiring_provider_reaches_the_stock_list_and_the_summary(
    rig: Rig,
) -> None:
    _, stock = wire(rig)

    listed = rig.as_admin("/api/v1/inventory/admin/stock", {"status": "out_of_stock"})
    summary_ = rig.ok(DASHBOARD)

    assert listed.status_code == 200, listed.text
    assert listed.json()["total"] == summary_["out_of_stock"] == 2
    assert {q.status for q in stock.queries} == {
        AvailabilityStatus.OUT_OF_STOCK,
        AvailabilityStatus.LOW_STOCK,
    }


# --------------------------------------------------------------------------------------------
# CA-REPORTS-D2: el OpenAPI declara lo mismo
@pytest.fixture
def spec(rig: Rig) -> dict[str, Any]:
    return rig.app.openapi()


def schema(spec: dict[str, Any], name: str) -> dict[str, Any]:
    return spec["components"]["schemas"][name]


def ref_name(node: dict[str, Any]) -> str:
    return node["$ref"].rsplit("/", 1)[1]


def test_openapi_declares_a_parameterless_admin_get_with_the_common_errors(
    spec: dict[str, Any],
) -> None:
    path = spec["paths"][DASHBOARD]
    assert set(path) == {"get"}
    operation = path["get"]
    assert "parameters" not in operation and "requestBody" not in operation
    assert set(operation["responses"]) == {"200", "401", "403", "503"}
    for status in ("401", "403", "503"):
        ref = operation["responses"][status]["content"]["application/json"]["schema"]
        assert ref_name(ref) == "ErrorOut"
    ok = operation["responses"]["200"]["content"]["application/json"]["schema"]
    assert ref_name(ok) == "DashboardOut"
    assert operation["tags"] == ["reports"]


def test_openapi_schemas_have_exactly_the_documented_properties(spec: dict[str, Any]) -> None:
    dashboard = schema(spec, "DashboardOut")
    assert set(dashboard["properties"]) == TOP_KEYS
    assert set(dashboard["required"]) == TOP_KEYS
    order = schema(spec, ref_name(dashboard["properties"]["orders_to_prepare"]["items"]))
    stock = schema(spec, ref_name(dashboard["properties"]["low_stock_items"]["items"]))
    sales = schema(spec, ref_name(dashboard["properties"]["sales"]))
    assert set(order["properties"]) == ORDER_KEYS == set(order["required"])
    assert set(stock["properties"]) == STOCK_KEYS == set(stock["required"])
    assert set(sales["properties"]) == SALES_KEYS == set(sales["required"])
    for name in ("to_prepare", "pending_payment", "low_stock", "out_of_stock"):
        assert dashboard["properties"][name]["type"] == "integer"
        assert dashboard["properties"][name]["minimum"] == 0
    assert order["properties"]["total"] == {"$ref": "#/components/schemas/Money-Output"}
    assert sales["properties"]["net"] == {"$ref": "#/components/schemas/Money-Output"}
    assert not FORBIDDEN_KEYS & set(walk_keys([dashboard, order, stock, sales]))


def test_openapi_order_status_is_the_closed_list_of_the_eight_states(spec: dict[str, Any]) -> None:
    dashboard = schema(spec, "DashboardOut")
    order = schema(spec, ref_name(dashboard["properties"]["orders_to_prepare"]["items"]))
    status = order["properties"]["status"]
    assert set(status["enum"]) == {
        "pendiente_pago", "pagado", "en_preparacion", "enviado",
        "listo_para_recojo", "entregado", "cancelado", "expirado",
    }  # fmt: skip


def test_the_summary_declares_no_write_method_anywhere(spec: dict[str, Any]) -> None:
    assert [p for p in spec["paths"] if "dashboard" in p] == [DASHBOARD]
    assert set(spec["paths"][DASHBOARD]) == {"get"}


def test_a_summary_timestamp_is_utc_iso(rig: Rig) -> None:
    wire(rig)

    created = rig.ok(DASHBOARD)["orders_to_prepare"][0]["created_at"]

    assert datetime.fromisoformat(created.replace("Z", "+00:00")).tzinfo == UTC
