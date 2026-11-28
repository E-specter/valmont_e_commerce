"""Forma de las respuestas de `GET /api/v1/reports/*` (T-163; CA-REPORTS-01, 06, 07, 10, 13, 14;
SPEC §3, §7, D-053). La app real con los casos de uso reales sobre un read model falso: qué llega
al puerto (fechas efectivas, grupo, límite, orden), la serie densa, los totales, el `rank`, los 8
estados en orden, `Money` en céntimos con `currency`, `timezone`, el `status` del producto, sin
datos personales, y `Cache-Control: private, no-store`. Incluye un portado en Python de lo que
valida `frontend/src/lib/api/admin-reports.ts` (T-166): la respuesta real debe pasarlo."""

from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID

import pytest

from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_fakes import TODAY, pid, sales_row, top_row
from tests.reports.reports_http_helpers import (
    NO_STORE,
    PERSONAL_KEYS,
    ROUTE_IDS,
    ROUTES,
    SALES,
    STATUS,
    TOP,
    Rig,
    make_rig,
    walk_keys,
)
from valmont.modules.reports.domain import (
    ORDER_STATUSES,
    ReportGroup,
    ReportPeriod,
    TopProductRow,
    TopSort,
)

rig = helpers.rig
SALES_KEYS = {"from", "to", "group", "timezone", "totals", "series"}
TOTALS_KEYS = {"orders", "refunded_orders", "gross", "refunded", "net"}
POINT_KEYS = {"period", "orders", "gross", "refunded", "net"}
TOP_KEYS = {"from", "to", "sort", "items"}
TOP_ITEM_KEYS = {"rank", "product_id", "sku", "name", "status", "units", "revenue"}
STATUS_KEYS = {"from", "to", "total", "items"}
STATUS_ITEM_KEYS = {"status", "count"}


# --------------------------------------------------------------------------------------------
# Portado de los validadores de admin-reports.ts (T-166): mismas comprobaciones, mismo sentido
def js_count(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def js_money(v: Any) -> bool:
    return isinstance(v, dict) and js_count(v.get("amount")) and v.get("currency") == "PEN"


def client_accepts_sales(r: Any) -> bool:
    def point(p: Any) -> bool:
        return (
            isinstance(p, dict)
            and isinstance(p.get("period"), str)
            and js_count(p.get("orders"))
            and all(js_money(p.get(k)) for k in ("gross", "refunded", "net"))
        )

    t = r.get("totals") if isinstance(r, dict) else None
    return (
        isinstance(r, dict)
        and isinstance(r.get("from"), str)
        and isinstance(r.get("to"), str)
        and r.get("group") in ("day", "week", "month")
        and r.get("timezone") == "America/Lima"
        and isinstance(t, dict)
        and js_count(t.get("orders"))
        and js_count(t.get("refunded_orders"))
        and all(js_money(t.get(k)) for k in ("gross", "refunded", "net"))
        and isinstance(r.get("series"), list)
        and all(point(p) for p in r["series"])
    )


def client_accepts_top(r: Any) -> bool:
    def item(i: Any) -> bool:
        return (
            isinstance(i, dict)
            and js_count(i.get("rank"))
            and isinstance(i.get("product_id"), str)
            and isinstance(i.get("sku"), str)
            and isinstance(i.get("name"), str)
            and i.get("status") in ("published", "draft")
            and js_count(i.get("units"))
            and js_money(i.get("revenue"))
        )

    return (
        isinstance(r, dict)
        and isinstance(r.get("from"), str)
        and isinstance(r.get("to"), str)
        and r.get("sort") in ("units", "revenue")
        and isinstance(r.get("items"), list)
        and all(item(i) for i in r["items"])
    )


def client_accepts_status(r: Any) -> bool:
    items = r.get("items") if isinstance(r, dict) else None
    return (
        isinstance(r, dict)
        and isinstance(r.get("from"), str)
        and isinstance(r.get("to"), str)
        and js_count(r.get("total"))
        and isinstance(items, list)
        and len(items) == len(ORDER_STATUSES)
        and all(
            isinstance(i, dict)
            and i.get("status") == ORDER_STATUSES[n]
            and js_count(i.get("count"))
            for n, i in enumerate(items)
        )
    )


def test_the_ported_client_validators_reject_what_the_ts_client_rejects() -> None:
    money = {"amount": 1, "currency": "PEN"}
    assert js_money(money)
    assert not js_money({"amount": 1.5, "currency": "PEN"})
    assert not js_money({"amount": -1, "currency": "PEN"})
    assert not js_money({"amount": 1, "currency": "USD"})
    assert not js_money({"amount": 1})
    assert not js_money({"amount": True, "currency": "PEN"})
    assert not client_accepts_status({"from": "a", "to": "b", "total": 0, "items": []})


# --------------------------------------------------------------------------------------------
# Ventas
def sales_scenario(rig: Rig) -> None:
    rig.read_model.sales_rows = [
        sales_row(date(2026, 11, 1), orders=2, gross=300_00, refunded=100_00),
        sales_row(date(2026, 11, 3), orders=1, gross=250_00),
    ]


def test_sales_has_the_exact_contract_of_the_spec(rig: Rig) -> None:
    sales_scenario(rig)

    body = rig.ok(SALES, {"from": "2026-11-01", "to": "2026-11-04"})

    zero = {"amount": 0, "currency": "PEN"}
    assert set(body) == SALES_KEYS
    assert (body["from"], body["to"], body["group"]) == ("2026-11-01", "2026-11-04", "day")
    assert body["timezone"] == "America/Lima"
    assert body["totals"] == {
        "orders": 3,
        "refunded_orders": 1,
        "gross": {"amount": 550_00, "currency": "PEN"},
        "refunded": {"amount": 100_00, "currency": "PEN"},
        "net": {"amount": 450_00, "currency": "PEN"},
    }
    assert body["series"] == [
        {
            "period": "2026-11-01",
            "orders": 2,
            "gross": {"amount": 300_00, "currency": "PEN"},
            "refunded": {"amount": 100_00, "currency": "PEN"},
            "net": {"amount": 200_00, "currency": "PEN"},
        },
        {"period": "2026-11-02", "orders": 0, "gross": zero, "refunded": zero, "net": zero},
        {
            "period": "2026-11-03",
            "orders": 1,
            "gross": {"amount": 250_00, "currency": "PEN"},
            "refunded": zero,
            "net": {"amount": 250_00, "currency": "PEN"},
        },
        {"period": "2026-11-04", "orders": 0, "gross": zero, "refunded": zero, "net": zero},
    ]
    assert all(set(p) == POINT_KEYS for p in body["series"])
    assert set(body["totals"]) == TOTALS_KEYS
    assert client_accepts_sales(body)


def test_sales_totals_are_the_sum_of_the_series_and_net_is_gross_minus_refunded(rig: Rig) -> None:
    sales_scenario(rig)

    body = rig.ok(SALES, {"from": "2026-11-01", "to": "2026-11-04"})

    series, totals = body["series"], body["totals"]
    for key in ("gross", "refunded", "net"):
        assert totals[key]["amount"] == sum(p[key]["amount"] for p in series)
    assert totals["orders"] == sum(p["orders"] for p in series)
    for item in (*series, totals):
        assert item["net"]["amount"] == item["gross"]["amount"] - item["refunded"]["amount"]


def test_a_period_without_sales_is_all_zeros_and_still_dense(rig: Rig) -> None:
    body = rig.ok(SALES, {"from": "2026-11-10", "to": "2026-11-12"})

    assert [p["period"] for p in body["series"]] == ["2026-11-10", "2026-11-11", "2026-11-12"]
    assert body["totals"]["orders"] == 0 and body["totals"]["net"]["amount"] == 0
    assert client_accepts_sales(body)


def test_large_amounts_travel_as_exact_integers(rig: Rig) -> None:
    big = 7_000_000_003  # ≥ 10^9 céntimos
    rig.read_model.sales_rows = [sales_row(date(2026, 11, 2), orders=1, gross=big, refunded=1)]

    body = rig.ok(SALES, {"from": "2026-11-02", "to": "2026-11-02"})

    amount = body["series"][0]["gross"]["amount"]
    assert amount == big and type(amount) is int
    assert body["totals"]["net"]["amount"] == big - 1


def assert_money_everywhere(node: Any) -> None:
    if isinstance(node, dict):
        if "currency" in node:
            assert set(node) == {"amount", "currency"}
            assert type(node["amount"]) is int and node["currency"] == "PEN"
        for value in node.values():
            assert_money_everywhere(value)
    elif isinstance(node, list):
        for value in node:
            assert_money_everywhere(value)


def test_amounts_are_never_floats_nor_strings_anywhere(rig: Rig) -> None:
    sales_scenario(rig)
    rig.read_model.top_rows = [top_row(1, revenue=12_345)]

    assert_money_everywhere(rig.ok(SALES, {"from": "2026-11-01", "to": "2026-11-04"}))
    assert_money_everywhere(rig.ok(TOP))


@pytest.mark.parametrize(
    ("group", "start", "end", "periods"),
    [
        ("day", "2026-11-26", "2026-11-28", ["2026-11-26", "2026-11-27", "2026-11-28"]),
        ("week", "2026-11-04", "2026-11-18", ["2026-11-02", "2026-11-09", "2026-11-16"]),
        ("month", "2026-10-15", "2026-12-10", ["2026-10-01", "2026-11-01", "2026-12-01"]),
    ],
)
def test_the_group_reaches_the_read_model_and_the_series_is_by_bucket(
    rig: Rig, group: str, start: str, end: str, periods: list[str]
) -> None:
    body = rig.ok(SALES, {"from": start, "to": end, "group": group})

    assert body["group"] == group
    assert [p["period"] for p in body["series"]] == periods
    [(period, sent)] = rig.read_model.sales_calls
    assert sent is ReportGroup(group)
    assert (period.date_from, period.date_to) == (
        date.fromisoformat(start),
        date.fromisoformat(end),
    )


def test_sales_defaults_are_the_last_30_days_in_lima_and_the_answer_says_so(rig: Rig) -> None:
    body = rig.ok(SALES)

    assert (body["from"], body["to"], body["group"]) == ("2026-10-30", "2026-11-28", "day")
    assert len(body["series"]) == 30
    [(period, group)] = rig.read_model.sales_calls
    assert (period, group) == (ReportPeriod(date(2026, 10, 30), TODAY), ReportGroup.DAY)


def test_only_from_ends_today_and_only_to_starts_29_days_before(rig: Rig) -> None:
    only_from = rig.ok(SALES, {"from": "2026-11-20"})
    only_to = rig.ok(SALES, {"to": "2026-11-15"})

    assert (only_from["from"], only_from["to"]) == ("2026-11-20", "2026-11-28")
    assert (only_to["from"], only_to["to"]) == ("2026-10-17", "2026-11-15")


def test_the_today_of_lima_not_of_utc_decides_the_defaults(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 04:59:59Z del 29/11 todavía es el 28/11 en Lima; un segundo después ya es el 29/11.
    before = make_rig(monkeypatch, now=datetime(2026, 11, 29, 4, 59, 59, tzinfo=UTC))
    after = make_rig(monkeypatch, now=datetime(2026, 11, 29, 5, 0, 0, tzinfo=UTC))

    assert before.ok(SALES)["to"] == "2026-11-28"
    assert after.ok(SALES)["to"] == "2026-11-29"


def test_a_future_end_date_is_allowed_and_one_day_is_a_single_point(rig: Rig) -> None:
    future = rig.ok(SALES, {"from": "2026-11-28", "to": "2026-12-05"})
    single = rig.ok(SALES, {"from": "2026-11-28", "to": "2026-11-28"})

    assert len(future["series"]) == 8
    assert [p["period"] for p in single["series"]] == ["2026-11-28"]


def test_366_days_are_accepted_with_a_series_of_366_points(rig: Rig) -> None:
    body = rig.ok(SALES, {"from": "2026-01-01", "to": "2027-01-01"})

    assert len(body["series"]) == 366
    assert (
        body["series"][0]["period"] == "2026-01-01" and body["series"][-1]["period"] == "2027-01-01"
    )


def test_the_extremes_2000_and_2100_are_accepted(rig: Rig) -> None:
    low = rig.ok(SALES, {"from": "2000-01-01", "to": "2000-01-03"})
    high = rig.ok(SALES, {"from": "2100-12-29", "to": "2100-12-31"})

    assert low["from"] == "2000-01-01" and high["to"] == "2100-12-31"


# --------------------------------------------------------------------------------------------
# Productos más vendidos
def test_top_products_has_the_exact_contract_of_the_spec(rig: Rig) -> None:
    rig.read_model.top_rows = [
        top_row(1, sku="VAL-AUR-001", units=7, revenue=59_150_00),
        top_row(2, sku="VAL-BOR-002", units=3, revenue=20_000_00, status="draft"),
    ]

    body = rig.ok(TOP, {"from": "2026-11-01", "to": "2026-11-28"})

    assert set(body) == TOP_KEYS
    assert (body["from"], body["to"], body["sort"]) == ("2026-11-01", "2026-11-28", "units")
    assert body["items"] == [
        {
            "rank": 1,
            "product_id": str(pid(1)),
            "sku": "VAL-AUR-001",
            "name": "Reloj 1",
            "status": "published",
            "units": 7,
            "revenue": {"amount": 59_150_00, "currency": "PEN"},
        },
        {
            "rank": 2,
            "product_id": str(pid(2)),
            "sku": "VAL-BOR-002",
            "name": "Reloj 2",
            "status": "draft",
            "units": 3,
            "revenue": {"amount": 20_000_00, "currency": "PEN"},
        },
    ]
    assert all(set(i) == TOP_ITEM_KEYS for i in body["items"])
    assert all(UUID(i["product_id"]) for i in body["items"])
    assert client_accepts_top(body)


def test_top_products_defaults_are_limit_10_sort_units_and_the_last_30_days(rig: Rig) -> None:
    body = rig.ok(TOP)

    assert (body["from"], body["to"], body["sort"], body["items"]) == (
        "2026-10-30",
        "2026-11-28",
        "units",
        [],
    )
    assert client_accepts_top(body)
    assert rig.read_model.top_calls == [
        (ReportPeriod(date(2026, 10, 30), TODAY), 10, TopSort.UNITS)
    ]


@pytest.mark.parametrize("limit", [1, 7, 50])
@pytest.mark.parametrize("sort", ["units", "revenue"])
def test_limit_and_sort_reach_the_read_model_and_the_answer_echoes_the_sort(
    rig: Rig, limit: int, sort: str
) -> None:
    rig.read_model.top_rows = [top_row(n, units=100 - n, revenue=n) for n in range(1, 61)]

    body = rig.ok(TOP, {"from": "2026-11-01", "to": "2026-11-28", "limit": limit, "sort": sort})

    assert body["sort"] == sort
    assert len(body["items"]) == limit
    assert [i["rank"] for i in body["items"]] == list(range(1, limit + 1))
    [(_, sent_limit, sent_sort)] = rig.read_model.top_calls
    assert (sent_limit, sent_sort) == (limit, TopSort(sort))


def test_the_status_of_a_product_is_published_or_draft_and_a_draft_still_appears(rig: Rig) -> None:
    rig.read_model.top_rows = [top_row(1, status="draft"), top_row(2, status="published")]

    body = rig.ok(TOP)

    assert [i["status"] for i in body["items"]] == ["draft", "published"]


def test_the_top_texts_are_returned_as_the_catalog_gave_them(rig: Rig) -> None:
    rig.read_model.top_rows = [
        TopProductRow(pid(3), "VAL-<b>-1", 'Reloj "Ñandú" <script>', "published", 1, 1)
    ]

    item = rig.ok(TOP)["items"][0]

    assert item["name"] == 'Reloj "Ñandú" <script>'  # el escape es del frontend
    assert item["sku"] == "VAL-<b>-1"


# --------------------------------------------------------------------------------------------
# Pedidos por estado
def test_orders_by_status_always_has_the_eight_states_in_lifecycle_order(rig: Rig) -> None:
    rig.read_model.status_counts = {"pagado": 5, "pendiente_pago": 3, "expirado": 2}

    body = rig.ok(STATUS, {"from": "2026-11-01", "to": "2026-11-28"})

    assert set(body) == STATUS_KEYS
    assert body["items"] == [
        {"status": "pendiente_pago", "count": 3},
        {"status": "pagado", "count": 5},
        {"status": "en_preparacion", "count": 0},
        {"status": "enviado", "count": 0},
        {"status": "listo_para_recojo", "count": 0},
        {"status": "entregado", "count": 0},
        {"status": "cancelado", "count": 0},
        {"status": "expirado", "count": 2},
    ]
    assert body["total"] == 10
    assert all(set(i) == STATUS_ITEM_KEYS for i in body["items"])
    assert client_accepts_status(body)


def test_orders_by_status_with_no_orders_is_eight_zeros(rig: Rig) -> None:
    body = rig.ok(STATUS)

    assert (body["from"], body["to"], body["total"]) == ("2026-10-30", "2026-11-28", 0)
    assert [(i["status"], i["count"]) for i in body["items"]] == [(s, 0) for s in ORDER_STATUSES]
    assert rig.read_model.status_calls == [ReportPeriod(date(2026, 10, 30), TODAY)]


def test_a_state_the_read_model_invents_is_ignored_not_echoed(rig: Rig) -> None:
    rig.read_model.status_counts = {"pagado": 1, "inventado": 99}

    body = rig.ok(STATUS)

    assert body["total"] == 1 and "inventado" not in str(body)


# --------------------------------------------------------------------------------------------
# Transversal: caché, tipos, sin datos personales, parámetros ajenos, determinismo
@pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
def test_every_200_is_private_no_store_json(rig: Rig, path: str) -> None:
    response = rig.as_admin(path)

    assert response.status_code == 200
    assert response.headers["Cache-Control"] == NO_STORE
    assert response.headers["Content-Type"].startswith("application/json")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert "ETag" not in response.headers and "Last-Modified" not in response.headers


@pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
def test_no_response_key_is_personal_data_or_an_internal_field(rig: Rig, path: str) -> None:
    sales_scenario(rig)
    rig.read_model.top_rows = [top_row(1)]
    rig.read_model.status_counts = {"pagado": 1}

    keys = set(walk_keys(rig.ok(path)))

    assert not keys & set(PERSONAL_KEYS)
    assert not keys & {"id", "order_id", "created_at", "updated_at", "profile_id", "role"}


@pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
def test_two_calls_give_the_same_body(rig: Rig, path: str) -> None:
    rig.read_model.top_rows = [top_row(n, units=1, revenue=1) for n in range(1, 6)]

    assert rig.as_admin(path).content == rig.as_admin(path).content


@pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
def test_the_parameter_is_published_as_from_and_from_underscore_is_just_ignored(
    rig: Rig, path: str
) -> None:
    with_alias = rig.ok(path, {"from": "2026-11-20", "to": "2026-11-28"})
    ignored = rig.ok(path, {"from_": "2026-11-20", "date_from": "2026-11-20", "to": "2026-11-28"})

    assert with_alias["from"] == "2026-11-20"
    assert ignored["from"] == "2026-10-30"  # el valor por defecto: esos nombres no existen


@pytest.mark.parametrize("path", [STATUS, SALES], ids=["orders-by-status", "sales"])
def test_parameters_of_another_report_are_ignored_not_rejected(rig: Rig, path: str) -> None:
    body = rig.ok(path, {"limit": 0, "sort": "zzz", "page": "x", "foo": "bar"})

    assert "items" in body or "series" in body


def test_the_range_reaches_the_read_model_as_a_report_period(rig: Rig) -> None:
    rig.ok(STATUS, {"from": "2026-02-01", "to": "2026-02-28"})

    assert rig.read_model.status_calls == [ReportPeriod(date(2026, 2, 1), date(2026, 2, 28))]
