"""Seguridad, solo lectura y rendimiento de las consultas de reports (T-162; CA-REPORTS-13, 15 y
16; SPEC §6 y §9)."""

import json
import re
from collections.abc import Callable
from dataclasses import asdict
from datetime import date, timedelta
from time import perf_counter
from typing import Any

import pytest
from psycopg import ClientCursor
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.cart.cart_helpers import add_profile
from tests.orders.orders_db_helpers import insert_delivery_row
from tests.reports.reports_db_helpers import (
    captured_with_params,
    db_now,
    period,
    seed_order,
    seed_product,
    snapshot,
    utc,
)
from valmont.modules.reports.adapters.persistence import SqlClock, SqlReportsReadModel
from valmont.modules.reports.application import GetOrdersByStatus, GetSalesReport, GetTopProducts
from valmont.modules.reports.domain import ReportGroup, TopSort

pytestmark = pytest.mark.integration

PAID = utc(2026, 11, 10, 15)
WINDOW = period(date(2026, 11, 1), date(2026, 11, 30))
SECRETS = ("Zulema Quispe UNICO", "+51999000111", "Calle Secreta 4321")
READ_ONLY_SQL = "SET LOCAL transaction_read_only = on"  # T-170: abre cada consulta de reports


def reads(seen: list[tuple[str, Any]], calls: int = 1) -> list[tuple[str, Any]]:
    """Las consultas sin el SET de solo lectura, que debe preceder a cada una (T-170)."""
    assert [s for s, _ in seen[::2]] == [READ_ONLY_SQL] * calls, seen
    assert len(seen) == 2 * calls
    return seen[1::2]


FORBIDDEN_COLUMNS = (
    "user_id", "recipient", "phone", "address", "deliveries", "email", "note", "idempotency",
    "reference", "tracking", "carrier",
)  # fmt: skip

Runner = Callable[[SqlReportsReadModel], object]
RUNNERS: dict[str, Runner] = {
    "sales": lambda rm: rm.sales(WINDOW, ReportGroup.WEEK),
    "top_products": lambda rm: rm.top_products(WINDOW, 10, TopSort.REVENUE),
    "orders_by_status": lambda rm: rm.orders_by_status(WINDOW),
}


def seed_business(session: Session) -> list[str]:
    """Pedidos en todos los estados, con destinatario y teléfono; devuelve los user_id."""
    users: list[str] = []
    for status, kwargs in (
        ("pagado", {"paid_at": PAID}),
        ("entregado", {"paid_at": PAID}),
        ("cancelado", {"paid_at": PAID, "refunded": True}),
        ("pendiente_pago", {"created_at": PAID}),
        ("expirado", {"created_at": PAID}),
    ):
        order_id = seed_order(session, status, **kwargs)  # type: ignore[arg-type]
        insert_delivery_row(
            session, order_id, recipient_name=SECRETS[0], phone=SECRETS[1], address_line=SECRETS[2]
        )
        users.append(
            str(
                session.scalar(
                    text("SELECT user_id FROM app.orders WHERE id = :i"), {"i": order_id}
                )
            )
        )
    return users


# --- solo lectura (CA-REPORTS-16) -------------------------------------------------------------


def test_running_the_three_reports_changes_no_table(rsession: Session) -> None:
    seed_business(rsession)
    before = snapshot(rsession)
    read_model, clock = SqlReportsReadModel(rsession), SqlClock(rsession)

    GetSalesReport(read_model, clock)(None, None, ReportGroup.MONTH)
    GetTopProducts(read_model, clock)(date(2026, 11, 1), date(2026, 11, 30), 50, TopSort.REVENUE)
    GetOrdersByStatus(read_model, clock)(date(2026, 11, 1), date(2026, 11, 30))

    assert snapshot(rsession) == before


@pytest.mark.parametrize("name", list(RUNNERS))
def test_each_method_runs_in_a_read_only_transaction(rsession: Session, name: str) -> None:
    seed_business(rsession)
    rsession.execute(text("SET LOCAL transaction_read_only = on"))  # un INSERT/UPDATE fallaría

    RUNNERS[name](SqlReportsReadModel(rsession))
    SqlClock(rsession).now()


def test_the_valmont_app_role_already_has_select_on_every_table_the_queries_read(
    rsession: Session,
) -> None:
    """No se puede `SET ROLE valmont_app` con el usuario de las pruebas: se comprueban los
    permisos de las tablas que las consultas capturadas nombran (sin GRANT nuevo, D-029)."""
    seed_business(rsession)
    with captured_with_params(rsession) as seen:
        for run in RUNNERS.values():
            run(SqlReportsReadModel(rsession))
    tables = {t for statement, _ in seen for t in re.findall(r"app\.(\w+)", statement)}

    assert tables == {"orders", "order_lines", "products"}
    for table in tables:
        granted = rsession.scalar(
            text("SELECT has_table_privilege('valmont_app', :t, 'SELECT')"), {"t": f"app.{table}"}
        )
        assert granted, table


# --- una sentencia y SQL parametrizado --------------------------------------------------------


@pytest.mark.parametrize("name", list(RUNNERS))
def test_each_method_sends_exactly_one_statement(rsession: Session, name: str) -> None:
    seed_business(rsession)
    rsession.flush()

    with captured_with_params(rsession) as seen:
        RUNNERS[name](SqlReportsReadModel(rsession))

    ((statement, _),) = reads(seen)  # el SET de solo lectura y una sola consulta
    assert re.match(r"\s*(SELECT|WITH)\b", statement, re.IGNORECASE)


def test_the_clock_sends_one_select(rsession: Session) -> None:
    with captured_with_params(rsession) as seen:
        SqlClock(rsession).now()

    assert len(seen) == 1 and seen[0][0].lstrip().upper().startswith("SELECT")


@pytest.mark.parametrize("group", list(ReportGroup))
def test_group_and_sort_values_are_bound_not_interpolated(
    rsession: Session, group: ReportGroup
) -> None:
    read_model = SqlReportsReadModel(rsession)

    with captured_with_params(rsession) as seen:
        read_model.sales(WINDOW, group)
        read_model.top_products(WINDOW, 7, TopSort.REVENUE)
        read_model.top_products(WINDOW, 7, TopSort.UNITS)

    (sales_sql, sales_params), *tops = reads(seen, calls=3)
    assert group.value in sales_params.values()  # el grupo viaja como parámetro
    assert f"'{group.value}'" not in sales_sql.lower()
    for statement, params in tops:
        assert 7 in params.values()  # el LIMIT también
        assert "'revenue'" not in statement.lower() and "'units'" not in statement.lower()


def test_the_sql_reads_only_the_columns_of_spec_section_6(rsession: Session) -> None:
    with captured_with_params(rsession) as seen:
        for run in RUNNERS.values():
            run(SqlReportsReadModel(rsession))

    for statement, _ in seen:
        lowered = statement.lower()
        assert not [c for c in FORBIDDEN_COLUMNS if c in lowered], statement
        assert not re.search(r"\b(insert|update|delete|truncate|drop|alter|create)\b", lowered)


# --- sin datos personales (CA-REPORTS-13, RNF10) ----------------------------------------------


def test_results_carry_no_personal_data_neither_in_values_nor_in_field_names(
    rsession: Session,
) -> None:
    users = seed_business(rsession)
    read_model, clock = SqlReportsReadModel(rsession), SqlClock(rsession)

    reports = [
        GetSalesReport(read_model, clock)(date(2026, 11, 1), date(2026, 11, 30)),
        GetTopProducts(read_model, clock)(date(2026, 11, 1), date(2026, 11, 30), 50),
        GetOrdersByStatus(read_model, clock)(date(2026, 11, 1), date(2026, 11, 30)),
    ]
    dump = json.dumps([asdict(r) for r in reports], default=str).lower()

    for secret in (*SECRETS, *users):
        assert secret.lower() not in dump
    assert not [c for c in ("user", "recipient", "phone", "address", "email") if f'"{c}' in dump]


# --- rendimiento y planes (CA-REPORTS-15) -----------------------------------------------------

ORDERS = 40_000
BULK_ORDERS = """
INSERT INTO app.orders (id, user_id, status, idempotency_key, subtotal_amount, shipping_amount,
                        total_amount, created_at, expires_at, paid_at)
SELECT gen_random_uuid(), :user, CASE WHEN i % 5 = 0 THEN 'pendiente_pago' ELSE 'pagado' END,
       'bulk-key-' || md5(i::text), 100000, 0, 100000, ts, ts + interval '30 minutes',
       CASE WHEN i % 5 = 0 THEN NULL ELSE ts + interval '5 minutes' END
FROM (SELECT i, timestamptz '2024-01-01 00:00:00+00' + i * interval '40 minutes' AS ts
      FROM generate_series(1, :n) AS i) AS s
"""
BULK_LINES = """
INSERT INTO app.order_lines (id, order_id, position, product_id, sku, name, quantity,
                             list_price_amount, unit_price_amount, discount_amount,
                             line_total_amount, fulfillment)
SELECT gen_random_uuid(), o.id, 1, p.id, p.sku, p.name, 1 + o.rn % 3, 100000, 100000, 0,
       100000 * (1 + o.rn % 3), 'stock'
FROM (SELECT id, row_number() OVER (ORDER BY created_at) AS rn FROM app.orders
      WHERE paid_at IS NOT NULL) AS o
JOIN (SELECT id, sku, name, row_number() OVER (ORDER BY sku) - 1 AS k FROM app.products) AS p
  ON p.k = o.rn % (SELECT count(*) FROM app.products)
"""


@pytest.fixture
def volume(rsession: Session) -> Session:
    """40 000 pedidos en tres años (un 80 % pagados), con una línea cada uno y 30 productos."""
    for n in range(30):
        seed_product(rsession, sku=f"VOL-{n:02d}")
    owner = add_profile(rsession)
    rsession.execute(text(BULK_ORDERS), {"user": owner, "n": ORDERS})
    rsession.execute(text(BULK_LINES))
    rsession.execute(text("ANALYZE app.orders"))
    rsession.execute(text("ANALYZE app.order_lines"))
    rsession.execute(text("ANALYZE app.products"))
    return rsession


def plan_of(session: Session, statement: str, parameters: Any) -> str:
    raw = session.connection().connection.driver_connection
    with ClientCursor(raw) as cursor:  # EXPLAIN no admite parámetros enlazados en el servidor
        cursor.execute("EXPLAIN (FORMAT JSON) " + statement, parameters)
        return json.dumps(cursor.fetchone()[0])


JUNE = period(date(2025, 6, 1), date(2025, 6, 7))
EXPECTED_INDEX = {
    "sales": "ix_orders_paid_at",
    "top_products": "ix_orders_paid_at",
    "orders_by_status": "ix_orders_created_at",
}
CALLS: dict[str, Runner] = {
    "sales": lambda rm: rm.sales(JUNE, ReportGroup.DAY),
    "top_products": lambda rm: rm.top_products(JUNE, 10, TopSort.UNITS),
    "orders_by_status": lambda rm: rm.orders_by_status(JUNE),
}


@pytest.mark.parametrize("name", list(CALLS))
def test_explain_uses_the_new_index_for_a_week_in_a_three_year_table(
    volume: Session, name: str
) -> None:
    with captured_with_params(volume) as seen:
        result = CALLS[name](SqlReportsReadModel(volume))

    assert result  # la semana de junio de 2025 tiene datos
    plan = plan_of(volume, *reads(seen)[0])
    assert f'"Index Name": "{EXPECTED_INDEX[name]}"' in plan, plan


def test_each_report_over_a_month_answers_well_under_300_ms_with_40k_orders(
    volume: Session,
) -> None:
    month = period(date(2025, 6, 1), date(2025, 6, 30))
    read_model = SqlReportsReadModel(volume)
    calls = (
        lambda: read_model.sales(month, ReportGroup.DAY),
        lambda: read_model.top_products(month, 10, TopSort.UNITS),
        lambda: read_model.orders_by_status(month),
    )
    for call in calls:
        call()  # calienta
        durations = []
        for _ in range(8):
            started = perf_counter()
            call()
            durations.append(perf_counter() - started)

        assert sorted(durations)[-2] < 0.3  # p~90 de 8 ejecuciones


def test_the_volume_answers_match_a_direct_count(volume: Session) -> None:
    read_model = SqlReportsReadModel(volume)
    window = period(date(2025, 6, 1), date(2025, 6, 7))
    lo, hi = utc(2025, 6, 1, 5), utc(2025, 6, 8, 5) + timedelta(0)

    sales = read_model.sales(window, ReportGroup.DAY)
    by_status = read_model.orders_by_status(window)
    direct = volume.scalar(
        text("SELECT count(*) FROM app.orders WHERE paid_at >= :lo AND paid_at < :hi"),
        {"lo": lo, "hi": hi},
    )
    created = volume.scalar(
        text("SELECT count(*) FROM app.orders WHERE created_at >= :lo AND created_at < :hi"),
        {"lo": lo, "hi": hi},
    )
    now_utc = db_now(volume)

    assert sum(r.orders for r in sales) == direct > 0
    assert sum(by_status.values()) == created
    assert now_utc > hi  # los pendientes de 2025 ya vencieron: ninguno queda como pendiente
    assert "pendiente_pago" not in by_status and by_status.get("expirado", 0) > 0
