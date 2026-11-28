"""SqlReportsReadModel.sales contra la BD real (T-162; CA-REPORTS-01…04 y 16; SPEC §4 R1–R6).

Cada prueba corre en una transacción que se revierte, en una BD propia de reports."""

from collections import defaultdict
from datetime import date, timedelta
from itertools import product

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.reports.reports_db_helpers import (
    lima_date,
    period,
    seed_order,
    seed_product,
    utc,
)
from valmont.modules.reports.adapters.persistence import SqlClock, SqlReportsReadModel
from valmont.modules.reports.application import GetSalesReport
from valmont.modules.reports.domain import ReportGroup, SalesRow, bucket_start

pytestmark = pytest.mark.integration

DAY, WEEK, MONTH = ReportGroup.DAY, ReportGroup.WEEK, ReportGroup.MONTH


def by_period(rows: list[SalesRow]) -> dict[date, SalesRow]:
    return {row.period: row for row in rows}


def orders_by_period(rows: list[SalesRow]) -> dict[date, int]:
    return {row.period: row.orders for row in rows}


def sales(session: Session, first: date, last: date, group: ReportGroup = DAY) -> list[SalesRow]:
    return SqlReportsReadModel(session).sales(period(first, last), group)


def one_order(session: Session, price: int, **kwargs) -> None:  # noqa: ANN003
    seed_order(session, lines=[(seed_product(session), 1, price)], **kwargs)


# --- límites de día de Lima (R5, CA-02) ------------------------------------------------------


def test_04_59_59z_is_the_previous_lima_day_and_05_00_00z_the_next(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 28, 4, 59, 59))
    seed_order(rsession, paid_at=utc(2026, 11, 28, 5, 0, 0))

    rows = sales(rsession, date(2026, 11, 27), date(2026, 11, 28))

    assert orders_by_period(rows) == {date(2026, 11, 27): 1, date(2026, 11, 28): 1}


def test_each_boundary_order_belongs_to_one_day_only(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 28, 4, 59, 59))
    seed_order(rsession, paid_at=utc(2026, 11, 28, 5, 0, 0))

    assert orders_by_period(sales(rsession, date(2026, 11, 27), date(2026, 11, 27))) == {
        date(2026, 11, 27): 1
    }
    assert orders_by_period(sales(rsession, date(2026, 11, 28), date(2026, 11, 28))) == {
        date(2026, 11, 28): 1
    }


def test_from_starts_at_lima_midnight_and_excludes_the_microsecond_before(
    rsession: Session,
) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 28, 4, 59, 59, 999999))
    seed_order(rsession, paid_at=utc(2026, 11, 28, 5, 0, 0))

    assert orders_by_period(sales(rsession, date(2026, 11, 28), date(2026, 11, 28))) == {
        date(2026, 11, 28): 1
    }


def test_to_is_included_until_23_59_59_999999_lima_and_excludes_the_next_midnight(
    rsession: Session,
) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 29, 4, 59, 59, 999999))  # 28/11 23:59:59.999999
    seed_order(rsession, paid_at=utc(2026, 11, 29, 5, 0, 0))  # 29/11 00:00:00

    rows = sales(rsession, date(2026, 11, 28), date(2026, 11, 28))

    assert orders_by_period(rows) == {date(2026, 11, 28): 1}


def test_a_period_with_no_sales_returns_no_rows(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 10, 15))

    assert sales(rsession, date(2026, 12, 1), date(2026, 12, 31)) == []
    assert sales(rsession, date(2040, 1, 1), date(2040, 1, 1), WEEK) == []  # `to` futuro


@pytest.mark.parametrize("zone", ["UTC", "Asia/Tokyo", "America/Los_Angeles"])
def test_the_result_does_not_depend_on_the_session_time_zone(rsession: Session, zone: str) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 28, 4, 59, 59))
    seed_order(rsession, paid_at=utc(2026, 11, 28, 5, 0, 0))
    rsession.execute(text(f"SET LOCAL TIME ZONE '{zone}'"))  # constante de la prueba

    rows = sales(rsession, date(2026, 11, 27), date(2026, 11, 28))

    assert orders_by_period(rows) == {date(2026, 11, 27): 1, date(2026, 11, 28): 1}


# --- cruce de mes, año y semana ISO (R5) -----------------------------------------------------


def test_month_end_in_lima_stays_in_the_month_even_if_utc_is_already_december(
    rsession: Session,
) -> None:
    seed_order(rsession, paid_at=utc(2026, 12, 1, 3))  # 30/11 22:00 Lima
    seed_order(rsession, paid_at=utc(2026, 12, 1, 4, 59, 59))  # 30/11 23:59:59 Lima
    seed_order(rsession, paid_at=utc(2026, 12, 1, 5, 0, 0))  # 01/12 00:00:00 Lima

    rows = sales(rsession, date(2026, 11, 1), date(2026, 12, 31), MONTH)

    assert orders_by_period(rows) == {date(2026, 11, 1): 2, date(2026, 12, 1): 1}


def test_year_end_in_lima_closes_the_year_at_04_59_59z_of_january_first(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2027, 1, 1, 4, 59, 59))  # 31/12/2026 23:59:59 Lima
    seed_order(rsession, paid_at=utc(2027, 1, 1, 5, 0, 0))  # 01/01/2027 00:00:00 Lima

    days = sales(rsession, date(2026, 12, 31), date(2027, 1, 1), DAY)
    months = sales(rsession, date(2026, 12, 1), date(2027, 1, 31), MONTH)

    assert orders_by_period(days) == {date(2026, 12, 31): 1, date(2027, 1, 1): 1}
    assert orders_by_period(months) == {date(2026, 12, 1): 1, date(2027, 1, 1): 1}


def test_iso_week_53_block_is_the_monday_of_december_28_across_the_new_year(
    rsession: Session,
) -> None:
    seed_order(rsession, paid_at=utc(2026, 12, 29, 15))  # martes, semana ISO 53 de 2026
    seed_order(rsession, paid_at=utc(2027, 1, 1, 4, 59, 59))  # jueves 31/12 Lima, misma semana
    seed_order(rsession, paid_at=utc(2027, 1, 1, 5, 0, 0))  # viernes 01/01 Lima, misma semana
    seed_order(rsession, paid_at=utc(2027, 1, 4, 5, 0, 0))  # lunes 04/01 00:00 Lima: otra semana

    rows = sales(rsession, date(2026, 12, 28), date(2027, 1, 10), WEEK)

    assert orders_by_period(rows) == {date(2026, 12, 28): 3, date(2027, 1, 4): 1}


def test_week_runs_monday_to_sunday_in_lima_not_in_utc(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 30, 4, 59, 59))  # domingo 29/11 23:59:59 Lima
    seed_order(rsession, paid_at=utc(2026, 11, 30, 5, 0, 0))  # lunes 30/11 00:00:00 Lima

    rows = sales(rsession, date(2026, 11, 23), date(2026, 12, 6), WEEK)

    assert orders_by_period(rows) == {date(2026, 11, 23): 1, date(2026, 11, 30): 1}
    assert all(row.period.weekday() == 0 for row in rows)


def test_month_block_is_the_first_day_also_for_a_leap_february(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2028, 3, 1, 4, 59, 59))  # 29/02/2028 23:59:59 Lima
    seed_order(rsession, paid_at=utc(2028, 3, 1, 5, 0, 0))  # 01/03/2028

    rows = sales(rsession, date(2028, 2, 1), date(2028, 3, 31), MONTH)

    assert orders_by_period(rows) == {date(2028, 2, 1): 1, date(2028, 3, 1): 1}


def test_partial_edge_blocks_only_add_what_is_between_from_and_to(rsession: Session) -> None:
    one_order(rsession, 111, paid_at=utc(2026, 11, 8, 15))  # domingo 8: antes de `from`
    one_order(rsession, 222, paid_at=utc(2026, 11, 10, 15))
    one_order(rsession, 333, paid_at=utc(2026, 11, 20, 15))
    one_order(rsession, 444, paid_at=utc(2026, 11, 22, 15))  # domingo 22: después de `to`

    weeks = sales(rsession, date(2026, 11, 10), date(2026, 11, 20), WEEK)
    months = sales(rsession, date(2026, 11, 10), date(2026, 11, 20), MONTH)

    # `period` es el lunes aunque sea anterior a `from`
    assert {r.period: r.gross for r in weeks} == {date(2026, 11, 9): 222, date(2026, 11, 16): 333}
    assert {r.period: r.gross for r in months} == {date(2026, 11, 1): 555}


def test_the_use_case_accepts_week_and_month_blocks_from_the_database(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2026, 11, 12, 15))
    use_case = GetSalesReport(SqlReportsReadModel(rsession), SqlClock(rsession))

    week = use_case(date(2026, 11, 11), date(2026, 11, 18), WEEK)
    month = use_case(date(2026, 11, 11), date(2026, 12, 3), MONTH)

    assert [p.period for p in week.series] == [date(2026, 11, 9), date(2026, 11, 16)]
    assert week.series[0].orders == 1 and week.totals.orders == 1
    assert [p.period for p in month.series] == [date(2026, 11, 1), date(2026, 12, 1)]
    assert month.totals.orders == 1


def test_every_block_matches_a_python_oracle_with_instants_around_each_lima_midnight(
    rsession: Session,
) -> None:
    """Oráculo con `zoneinfo` frente a la BD; el bloque devuelto es el inicio que espera el
    dominio (si no, `GetSalesReport` lanzaría ValueError)."""
    days = [
        date(2026, 6, 1), date(2026, 6, 28), date(2026, 6, 29), date(2026, 6, 30),
        date(2026, 7, 1), date(2026, 12, 27), date(2026, 12, 28), date(2026, 12, 31),
        date(2027, 1, 1), date(2027, 1, 3), date(2027, 1, 4), date(2027, 2, 28),
        date(2027, 3, 1), date(2027, 5, 31),
    ]  # fmt: skip
    first, last = date(2026, 6, 1), date(2027, 5, 31)
    shared = seed_product(rsession)
    offsets = (
        timedelta(seconds=-1),
        timedelta(0),
        timedelta(hours=12),
        timedelta(hours=24, seconds=-1),
    )
    expected: dict[ReportGroup, dict[date, list[int]]] = {
        group: defaultdict(lambda: [0, 0, 0, 0]) for group in (DAY, WEEK, MONTH)
    }
    for index, (day, offset) in enumerate(product(days, offsets)):
        paid = utc(day.year, day.month, day.day, 5) + offset  # 00:00 Lima = 05:00Z
        refunded = index % 7 == 0
        quantity, price = 1 + index % 3, 1_000 + 10 * index
        seed_order(
            rsession,
            "cancelado" if refunded else "pagado",
            paid_at=paid,
            lines=[(shared, quantity, price)],
            refunded=refunded,
        )
        if not first <= lima_date(paid) <= last:
            continue
        for group in (DAY, WEEK, MONTH):
            cell = expected[group][bucket_start(lima_date(paid), group)]
            total = quantity * price
            cell[:] = [
                cell[0] + 1,
                cell[1] + int(refunded),
                cell[2] + total,
                cell[3] + (total if refunded else 0),
            ]

    report = GetSalesReport(SqlReportsReadModel(rsession), SqlClock(rsession))
    for group in (DAY, WEEK, MONTH):
        rows = sales(rsession, first, last, group)

        got = {r.period: [r.orders, r.refunded_orders, r.gross, r.refunded] for r in rows}
        assert got == dict(expected[group]), group
        assert [r.period for r in rows] == sorted(got)
        assert report(first, last, group).totals.orders == sum(v[0] for v in got.values())


# --- qué es una venta, reembolsos y neto (R1, R3, R4; CA-03) ---------------------------------


def test_only_orders_with_paid_at_count_and_every_paid_status_does(rsession: Session) -> None:
    paid = utc(2026, 11, 10, 15)
    for status in ("pagado", "en_preparacion", "enviado", "listo_para_recojo", "entregado"):
        one_order(rsession, 1_000, status=status, paid_at=paid)
    seed_order(rsession, "pendiente_pago", created_at=paid)
    seed_order(rsession, "expirado", created_at=paid)
    seed_order(rsession, "cancelado", created_at=paid)  # cancelado sin pago

    rows = sales(rsession, date(2026, 11, 1), date(2026, 11, 30))

    assert [(r.orders, r.refunded_orders, r.gross, r.refunded) for r in rows] == [(5, 0, 5_000, 0)]


def test_cancelled_with_refund_counts_in_the_payment_period_with_gross_and_refunded(
    rsession: Session,
) -> None:
    paid = utc(2026, 11, 30, 15)  # pagado en noviembre; reembolsado un día después (diciembre)
    seed_order(
        rsession,
        "cancelado",
        paid_at=paid,
        refunded=True,
        lines=[(seed_product(rsession), 2, 50_000)],
    )
    one_order(rsession, 70_000, paid_at=paid)

    november = sales(rsession, date(2026, 11, 1), date(2026, 11, 30), MONTH)
    december = sales(rsession, date(2026, 12, 1), date(2026, 12, 31), MONTH)

    assert [(r.orders, r.refunded_orders, r.gross, r.refunded) for r in november] == [
        (2, 1, 170_000, 100_000)
    ]
    assert december == []  # el reembolso no mueve la venta al período del reembolso (D-053)


def test_net_is_gross_minus_refunded_and_never_negative_through_the_use_case(
    rsession: Session,
) -> None:
    paid = utc(2026, 11, 10, 15)
    seed_order(
        rsession,
        "cancelado",
        paid_at=paid,
        refunded=True,
        lines=[(seed_product(rsession), 1, 300_000)],
    )
    one_order(rsession, 125_000, status="entregado", paid_at=paid)
    use_case = GetSalesReport(SqlReportsReadModel(rsession), SqlClock(rsession))

    report = use_case(date(2026, 11, 9), date(2026, 11, 11))

    assert (report.totals.orders, report.totals.refunded_orders) == (2, 1)
    assert (report.totals.gross, report.totals.refunded, report.totals.net) == (
        425_000,
        300_000,
        125_000,
    )
    assert [p.period for p in report.series] == [date(2026, 11, d) for d in (9, 10, 11)]
    assert [p.net for p in report.series] == [0, 125_000, 0]


def test_a_fully_refunded_order_adds_its_total_to_gross_and_refunded(rsession: Session) -> None:
    seed_order(
        rsession,
        "cancelado",
        paid_at=utc(2026, 11, 10, 15),
        refunded=True,
        lines=[(seed_product(rsession), 1, 80_000)],
    )

    (row,) = sales(rsession, date(2026, 11, 10), date(2026, 11, 10))

    assert (row.gross, row.refunded, row.refunded_orders) == (80_000, 80_000, 1)


def test_the_series_total_equals_the_sum_of_the_days(rsession: Session) -> None:
    for day, price in [(3, 10_000), (3, 20_000), (7, 5_000), (11, 1_000)]:
        one_order(rsession, price, paid_at=utc(2026, 11, day, 15))
    use_case = GetSalesReport(SqlReportsReadModel(rsession), SqlClock(rsession))

    report = use_case(date(2026, 11, 1), date(2026, 11, 14))

    assert len(report.series) == 14  # serie densa, con ceros
    assert report.totals.gross == sum(p.gross for p in report.series) == 36_000
    assert report.totals.orders == sum(p.orders for p in report.series) == 4


def test_amounts_above_32_bits_keep_precision_and_arrive_as_plain_int(rsession: Session) -> None:
    big = 4_000_000_000  # S/ 40 millones
    for _ in range(3):
        one_order(rsession, big, paid_at=utc(2026, 11, 10, 15))

    (row,) = sales(rsession, date(2026, 11, 10), date(2026, 11, 10))

    assert row.gross == 3 * big
    assert type(row.gross) is int and type(row.refunded) is int
    assert type(row.orders) is int and type(row.refunded_orders) is int
    assert type(row.period) is date


def test_a_366_day_range_with_day_grouping_returns_data_at_both_ends(rsession: Session) -> None:
    seed_order(rsession, paid_at=utc(2026, 1, 1, 5))
    seed_order(rsession, paid_at=utc(2027, 1, 2, 4, 59, 59))  # 01/01/2027 Lima: día 366

    rows = sales(rsession, date(2026, 1, 1), date(2027, 1, 1))

    assert [r.period for r in rows] == [date(2026, 1, 1), date(2027, 1, 1)]
