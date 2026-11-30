"""Contrato OpenAPI de `/api/v1/reports/*` (T-163; CA-REPORTS-14, SPEC §7, §9, §11, D-053;
`api-contract-review` §6). Sin BD ni red. Las tres rutas `GET`, sus parámetros y enumerados, las
respuestas 200/401/403/422/503 con `ErrorOut`, `Money-Output` con `currency` obligatoria, el
nombre `from`/`to` también en la respuesta, `require_admin` en todas, sin campos personales y la
coincidencia con lo que valida el cliente `frontend/src/lib/api/admin-reports.ts` (T-166)."""

import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.routing import APIRoute

from tests.reports.reports_http_helpers import PERSONAL_KEYS, ROUTE_IDS, ROUTES
from valmont.main import create_app
from valmont.modules.identity.adapters.http import require_admin
from valmont.modules.reports.domain import ORDER_STATUSES

ROOT = Path(__file__).resolve().parents[3]
CLIENT = ROOT / "frontend" / "src" / "lib" / "api" / "admin-reports.ts"
MIGRATION_ORDERS = ROOT / "backend" / "migrations" / "versions" / "0010_orders.py"
ERROR_STATUSES = ("401", "403", "422", "503")
QUERY = {
    ROUTES[0]: {"from", "to", "group"},
    ROUTES[1]: {"from", "to", "limit", "sort"},
    ROUTES[2]: {"from", "to"},
}
SALES_KEYS = {"from", "to", "group", "timezone", "totals", "series"}
TOTALS_KEYS = {"orders", "refunded_orders", "gross", "refunded", "net"}
POINT_KEYS = {"period", "orders", "gross", "refunded", "net"}
TOP_KEYS = {"from", "to", "sort", "items"}
TOP_ITEM_KEYS = {"rank", "product_id", "sku", "name", "status", "units", "revenue"}
STATUS_KEYS = {"from", "to", "total", "items"}
STATUS_ITEM_KEYS = {"status", "count"}
# T-141: la cuarta ruta (resumen del panel). Sus claves las fija test_dashboard_http.py.
DASHBOARD = "/api/v1/reports/dashboard"
DASHBOARD_READ_KEYS = {
    "to_prepare", "pending_payment", "low_stock", "out_of_stock", "orders_to_prepare",
    "low_stock_items", "sales", "available",
}  # fmt: skip

routes = pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)


@pytest.fixture(scope="module")
def app() -> Any:
    return create_app()


@pytest.fixture(scope="module")
def spec(app: Any) -> dict[str, Any]:
    return app.openapi()


def operation(spec: dict[str, Any], path: str) -> dict[str, Any]:
    return spec["paths"][path]["get"]


def resolve(spec: dict[str, Any], node: dict[str, Any]) -> dict[str, Any]:
    """Sigue un `$ref` (o el único `$ref` de un anyOf/allOf) hasta el esquema."""
    ref = node.get("$ref")
    if ref is None:
        parts = [p for key in ("allOf", "anyOf") for p in node.get(key, []) if "$ref" in p]
        ref = parts[0]["$ref"] if parts else None
    if ref is None:
        return node
    return spec["components"]["schemas"][ref.rsplit("/", 1)[1]]


def ok_schema(spec: dict[str, Any], path: str) -> dict[str, Any]:
    node = operation(spec, path)["responses"]["200"]["content"]["application/json"]["schema"]
    return resolve(spec, node)


def query_params(spec: dict[str, Any], path: str) -> dict[str, dict[str, Any]]:
    return {p["name"]: p for p in operation(spec, path)["parameters"] if p["in"] == "query"}


def non_null(node: dict[str, Any]) -> dict[str, Any]:
    parts = [p for p in node.get("anyOf", []) if p.get("type") != "null"]
    return parts[0] if parts else node


def money_ref(node: dict[str, Any]) -> bool:
    return node == {"$ref": "#/components/schemas/Money-Output"}


# --------------------------------------------------------------------------------------------
# Rutas y parámetros
def test_exactly_three_report_routes_all_get_without_a_trailing_slash(spec: dict[str, Any]) -> None:
    # T-141 añade el resumen del panel: tres reportes y /dashboard, todas GET y sin barra final.
    mine = {p for p in spec["paths"] if p.startswith("/api/v1/reports")}

    assert mine == {*ROUTES, DASHBOARD}
    for path in (*ROUTES, DASHBOARD):
        assert set(spec["paths"][path]) == {"get"}


@routes
def test_each_route_takes_exactly_its_query_parameters_and_nothing_else(
    spec: dict[str, Any], path: str
) -> None:
    op = operation(spec, path)

    assert set(query_params(spec, path)) == QUERY[path]
    assert not [p for p in op["parameters"] if p["in"] in ("path", "header", "cookie")]
    assert "requestBody" not in op
    assert not {"from_", "date_from", "date_to", "user_id", "customer_id"} & set(QUERY[path])


@routes
def test_every_parameter_is_optional_and_from_to_are_dates(spec: dict[str, Any], path: str) -> None:
    for name, parameter in query_params(spec, path).items():
        assert parameter.get("required", False) is False, name
    for name in ("from", "to"):
        assert non_null(query_params(spec, path)[name]["schema"])["format"] == "date"


def test_group_sort_and_limit_are_enumerated_and_bounded(spec: dict[str, Any]) -> None:
    group = query_params(spec, ROUTES[0])["group"]["schema"]
    sort = query_params(spec, ROUTES[1])["sort"]["schema"]
    limit = query_params(spec, ROUTES[1])["limit"]["schema"]

    assert resolve(spec, group)["enum"] == ["day", "week", "month"] and group["default"] == "day"
    assert resolve(spec, sort)["enum"] == ["units", "revenue"] and sort["default"] == "units"
    assert (limit["type"], limit["minimum"], limit["maximum"], limit["default"]) == (
        "integer",
        1,
        50,
        10,
    )


# --------------------------------------------------------------------------------------------
# Respuestas y errores
@routes
def test_200_and_the_four_documented_errors_with_error_out(spec: dict[str, Any], path: str) -> None:
    responses = operation(spec, path)["responses"]

    assert {"200", *ERROR_STATUSES} <= set(responses)
    for status in ERROR_STATUSES:
        schema = responses[status]["content"]["application/json"]["schema"]
        assert schema == {"$ref": "#/components/schemas/ErrorOut"}, status
    assert "HTTPValidationError" not in str(operation(spec, path))
    assert not {"404", "409", "413"} & set(responses)  # SPEC §7: no hay


@routes
def test_the_operation_declares_bearer_security(spec: dict[str, Any], path: str) -> None:
    assert operation(spec, path)["security"] == [{"HTTPBearer": []}]


@pytest.mark.parametrize(
    ("path", "keys"), [(ROUTES[0], SALES_KEYS), (ROUTES[1], TOP_KEYS), (ROUTES[2], STATUS_KEYS)]
)
def test_the_200_schemas_publish_from_and_to_and_require_every_field(
    spec: dict[str, Any], path: str, keys: set[str]
) -> None:
    schema = ok_schema(spec, path)

    assert set(schema["properties"]) == keys
    assert set(schema["required"]) == keys
    for name in ("from", "to"):
        assert schema["properties"][name]["format"] == "date"


def test_sales_nested_schemas_money_period_and_timezone(spec: dict[str, Any]) -> None:
    sales = ok_schema(spec, ROUTES[0])
    totals = resolve(spec, sales["properties"]["totals"])
    point = resolve(spec, sales["properties"]["series"]["items"])

    assert set(totals["properties"]) == set(totals["required"]) == TOTALS_KEYS
    assert set(point["properties"]) == set(point["required"]) == POINT_KEYS
    for node in (totals, point):
        for name in ("gross", "refunded", "net"):
            assert money_ref(node["properties"][name]), name
    assert point["properties"]["period"]["format"] == "date"
    timezone = sales["properties"]["timezone"]
    assert timezone.get("const", (timezone.get("enum") or [None])[0]) == "America/Lima"
    assert resolve(spec, sales["properties"]["group"])["enum"] == ["day", "week", "month"]


def test_top_products_item_schema_and_status_enum(spec: dict[str, Any]) -> None:
    top = ok_schema(spec, ROUTES[1])
    item = resolve(spec, top["properties"]["items"]["items"])
    status = item["properties"]["status"]

    assert set(item["properties"]) == set(item["required"]) == TOP_ITEM_KEYS
    assert money_ref(item["properties"]["revenue"])
    assert item["properties"]["product_id"]["format"] == "uuid"
    assert status.get("enum") == ["published", "draft"]
    assert resolve(spec, top["properties"]["sort"])["enum"] == ["units", "revenue"]


def test_orders_by_status_items_are_the_eight_states_in_lifecycle_order(
    spec: dict[str, Any],
) -> None:
    body = ok_schema(spec, ROUTES[2])
    item = resolve(spec, body["properties"]["items"]["items"])

    assert set(item["properties"]) == set(item["required"]) == STATUS_ITEM_KEYS
    assert item["properties"]["status"]["enum"] == list(ORDER_STATUSES)


def test_counters_and_rank_declare_their_lower_bound(spec: dict[str, Any]) -> None:
    """El cliente exige enteros >= 0 (`isCount`); el contrato lo publica (ge=0; rank ge=1)."""
    sales = ok_schema(spec, ROUTES[0])
    totals = resolve(spec, sales["properties"]["totals"])["properties"]
    point = resolve(spec, sales["properties"]["series"]["items"])["properties"]
    top = ok_schema(spec, ROUTES[1])
    item = resolve(spec, top["properties"]["items"]["items"])["properties"]
    status = ok_schema(spec, ROUTES[2])
    count = resolve(spec, status["properties"]["items"]["items"])["properties"]["count"]

    minimums = {
        "totals.orders": totals["orders"],
        "totals.refunded_orders": totals["refunded_orders"],
        "point.orders": point["orders"],
        "top.units": item["units"],
        "status.count": count,
        "status.total": status["properties"]["total"],
    }
    for name, node in minimums.items():
        assert node["type"] == "integer" and node["minimum"] == 0, name
    assert item["rank"]["type"] == "integer" and item["rank"]["minimum"] == 1


def test_money_in_the_output_requires_amount_and_currency(spec: dict[str, Any]) -> None:
    money = spec["components"]["schemas"]["Money-Output"]

    assert money["required"] == ["amount", "currency"]
    assert money["properties"]["amount"]["type"] == "integer"
    assert money["properties"]["amount"]["minimum"] == 0
    assert money["properties"]["currency"].get("const", "PEN") == "PEN"


def test_order_statuses_are_the_check_of_the_orders_migration() -> None:
    source = MIGRATION_ORDERS.read_text(encoding="utf-8")
    block = re.search(r"_STATUSES = \((.*?)\)\n", source, re.DOTALL)

    assert block is not None
    assert set(re.findall(r"'([a-z_]+)'", block.group(1))) == set(ORDER_STATUSES)
    assert len(ORDER_STATUSES) == 8


# --------------------------------------------------------------------------------------------
# Seguridad del contrato
def all_api_routes(app: Any) -> list[APIRoute]:
    """Aplana los routers incluidos (esta versión de FastAPI los envuelve en `_IncludedRouter`)."""
    found: list[APIRoute] = []
    for route in app.router.routes:
        inner = getattr(route, "original_router", None)
        found += [r for r in (inner.routes if inner else [route]) if isinstance(r, APIRoute)]
    return found


def test_every_report_route_of_the_app_requires_admin_at_route_level(app: Any) -> None:
    reports = [r for r in all_api_routes(app) if r.path.startswith("/api/v1/reports")]

    assert {r.path for r in reports} == {*ROUTES, DASHBOARD} and len(reports) == 4
    for route in reports:
        assert route.methods == {"GET"}
        assert any(d.dependency is require_admin for d in route.dependencies), route.path


def test_no_report_schema_declares_personal_data_or_user_identifiers(spec: dict[str, Any]) -> None:
    names: set[str] = set()
    seen: set[str] = set()

    def collect(node: Any) -> None:
        if isinstance(node, dict):
            names.update(node.get("properties", {}))
            ref = node.get("$ref")
            if isinstance(ref, str) and ref not in seen:
                seen.add(ref)
                collect(spec["components"]["schemas"][ref.rsplit("/", 1)[1]])
            for value in node.values():
                collect(value)
        elif isinstance(node, list):
            for value in node:
                collect(value)

    for path in ROUTES:
        collect(operation(spec, path)["responses"]["200"])

    assert {"totals", "series", "items", "revenue"} & names  # recorrió los esquemas
    assert not names & set(PERSONAL_KEYS)
    assert not names & {"id", "order_id", "created_at", "updated_at", "role"}


# --------------------------------------------------------------------------------------------
# Coincidencia con el cliente de T-166 (frontend/src/lib/api/admin-reports.ts)
def client_source() -> str:
    source = CLIENT.read_text(encoding="utf-8")
    source = re.sub(r"/\*.*?\*/", "", source, flags=re.DOTALL)
    return re.sub(r"//[^\n]*", "", source)


def test_the_keys_the_client_reads_are_exactly_the_ones_the_contract_publishes() -> None:
    read = set(re.findall(r"\b(?:r|p|t|i|v)\.([A-Za-z_]+)", client_source()))

    expected = (
        SALES_KEYS
        | TOTALS_KEYS
        | POINT_KEYS
        | TOP_KEYS
        | TOP_ITEM_KEYS
        | STATUS_KEYS
        | STATUS_ITEM_KEYS
        | {"amount", "currency"}
        | DASHBOARD_READ_KEYS
    )
    assert read == expected


def test_the_client_requests_the_same_paths_and_query_names_as_the_openapi(
    spec: dict[str, Any],
) -> None:
    found = re.findall(r"path: '/reports/([a-z-]+)', query: \{ ([^}]*) \}", client_source())

    sent = {f"/api/v1/reports/{p}": {n.strip() for n in q.split(",")} for p, q in found}
    assert sent == QUERY
    for path, names in sent.items():
        assert names == set(query_params(spec, path))


def test_the_client_status_list_is_the_one_of_the_domain_and_of_the_openapi(
    spec: dict[str, Any],
) -> None:
    block = re.search(r"STATUSES: readonly string\[\] = \[(.*?)\]", client_source(), re.DOTALL)

    assert block is not None
    assert tuple(re.findall(r"'([a-z_]+)'", block.group(1))) == ORDER_STATUSES
    body = ok_schema(spec, ROUTES[2])
    item = resolve(spec, body["properties"]["items"]["items"])
    assert tuple(item["properties"]["status"]["enum"]) == ORDER_STATUSES


def test_the_client_accepts_the_enums_the_server_publishes(spec: dict[str, Any]) -> None:
    source = client_source()

    group = resolve(spec, query_params(spec, ROUTES[0])["group"]["schema"])["enum"]
    sort = resolve(spec, query_params(spec, ROUTES[1])["sort"]["schema"])["enum"]
    assert all(f"'{g}'" in source for g in group)
    assert all(f"'{s}'" in source for s in sort)
    assert "'published'" in source and "'draft'" in source and "'America/Lima'" in source
