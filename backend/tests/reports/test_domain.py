"""Dominio de reports (T-161): periodos, bloques y zona de Lima. Puro, sin BD ni red.

Criterios: `ReportPeriod.resolve` (valores por defecto y rechazos), `bucket_start(s)` (día,
semana, mes, extremos parciales, cruce de año, semana ISO 53), `today_in_lima`, constantes y
`ORDER_STATUSES`.
"""

import dataclasses
from datetime import UTC, date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from valmont.modules.orders.domain import OrderStatus
from valmont.modules.reports import domain
from valmont.modules.reports.domain import (
    LIMA,
    MAX_DAY,
    MAX_DAYS,
    MIN_DAY,
    ORDER_STATUSES,
    InvalidReportPeriod,
    ReportGroup,
    ReportPeriod,
    TopSort,
    bucket_start,
    bucket_starts,
    today_in_lima,
)

TODAY = date(2026, 11, 28)  # sábado; su semana empieza el lunes 23/11


def d(text: str) -> date:
    return date.fromisoformat(text)


def resolve(date_from: str | None, date_to: str | None, today: date = TODAY) -> ReportPeriod:
    return ReportPeriod.resolve(
        d(date_from) if date_from else None, d(date_to) if date_to else None, today
    )


# --- constantes y enumerados -------------------------------------------------------------------


def test_constants_match_the_spec() -> None:
    assert MIN_DAY == date(2000, 1, 1)
    assert MAX_DAY == date(2100, 12, 31)
    assert MAX_DAYS == 366
    assert isinstance(LIMA, ZoneInfo)
    assert LIMA.key == "America/Lima"


def test_enumerations_have_the_wire_values() -> None:
    assert [(g.name, g.value) for g in ReportGroup] == [
        ("DAY", "day"),
        ("WEEK", "week"),
        ("MONTH", "month"),
    ]
    assert [(s.name, s.value) for s in TopSort] == [("UNITS", "units"), ("REVENUE", "revenue")]
    assert ReportGroup("week") is ReportGroup.WEEK
    with pytest.raises(ValueError):
        ReportGroup("year")
    with pytest.raises(ValueError):
        TopSort("name")


def test_order_statuses_are_the_eight_in_lifecycle_order() -> None:
    assert ORDER_STATUSES == (
        "pendiente_pago",
        "pagado",
        "en_preparacion",
        "enviado",
        "listo_para_recojo",
        "entregado",
        "cancelado",
        "expirado",
    )


def test_order_statuses_are_a_copy_that_matches_the_orders_module() -> None:
    # Contrato (modules.md §3: reports copia la lista, no importa el dominio de orders).
    assert set(ORDER_STATUSES) == {status.value for status in OrderStatus}
    assert len(ORDER_STATUSES) == len(set(ORDER_STATUSES)) == 8


def field_names(cls: type) -> list[str]:
    return [f.name for f in dataclasses.fields(cls)]


def test_result_types_have_the_agreed_fields() -> None:
    assert field_names(ReportPeriod) == ["date_from", "date_to"]
    assert field_names(domain.SalesRow) == [
        "period",
        "orders",
        "refunded_orders",
        "gross",
        "refunded",
    ]
    assert field_names(domain.SalesPoint) == ["period", "orders", "gross", "refunded"]
    assert field_names(domain.SalesTotals) == ["orders", "refunded_orders", "gross", "refunded"]
    assert field_names(domain.SalesReport) == ["period", "group", "totals", "series"]
    assert field_names(domain.TopProductRow) == [
        "product_id",
        "sku",
        "name",
        "status",
        "units",
        "revenue",
    ]
    assert field_names(domain.TopProduct) == [
        "rank",
        "product_id",
        "sku",
        "name",
        "status",
        "units",
        "revenue",
    ]
    assert field_names(domain.TopProductsReport) == ["period", "sort", "items"]
    assert field_names(domain.StatusCount) == ["status", "count"]
    assert field_names(domain.OrdersByStatusReport) == ["period", "total", "items"]


@pytest.mark.parametrize(
    "cls",
    [
        domain.SalesRow,
        domain.SalesPoint,
        domain.SalesTotals,
        domain.SalesReport,
        domain.TopProductRow,
        domain.TopProduct,
        domain.TopProductsReport,
        domain.StatusCount,
        domain.OrdersByStatusReport,
    ],
    ids=lambda c: c.__name__,
)
def test_result_types_carry_no_personal_data(cls: type) -> None:
    personal = {"user_id", "email", "phone", "address", "recipient", "customer", "name_of_buyer"}
    assert personal.isdisjoint(field_names(cls))


@pytest.mark.parametrize(
    "instance",
    [
        ReportPeriod(date(2026, 11, 1), date(2026, 11, 2)),
        domain.SalesRow(date(2026, 11, 1), 1, 0, 100, 0),
        domain.SalesPoint(date(2026, 11, 1), 1, 100, 0),
        domain.SalesTotals(1, 0, 100, 0),
        domain.StatusCount("pagado", 1),
    ],
    ids=lambda x: type(x).__name__,
)
def test_results_are_frozen(instance: object) -> None:
    first = dataclasses.fields(instance)[0].name  # type: ignore[arg-type]
    with pytest.raises(dataclasses.FrozenInstanceError):
        setattr(instance, first, None)


def test_net_is_gross_minus_refunded_in_points_and_totals() -> None:
    assert domain.SalesPoint(date(2026, 11, 1), 2, 250_00, 100_00).net == 150_00
    assert domain.SalesPoint(date(2026, 11, 1), 1, 100_00, 100_00).net == 0
    assert domain.SalesTotals(2, 1, 250_00, 100_00).net == 150_00
    assert domain.SalesTotals(0, 0, 0, 0).net == 0


# --- ReportPeriod.resolve ----------------------------------------------------------------------


def test_resolve_without_arguments_gives_the_last_30_days_including_today() -> None:
    period = resolve(None, None)
    assert period == ReportPeriod(date(2026, 10, 30), date(2026, 11, 28))
    assert period.days == 30


def test_resolve_only_from_ends_today() -> None:
    period = resolve("2026-11-01", None)
    assert (period.date_from, period.date_to) == (date(2026, 11, 1), TODAY)
    assert period.days == 28


def test_resolve_only_from_today_is_a_single_day() -> None:
    assert resolve("2026-11-28", None).days == 1


def test_resolve_only_to_starts_29_days_earlier() -> None:
    period = resolve(None, "2026-03-10")
    assert (period.date_from, period.date_to) == (date(2026, 2, 9), date(2026, 3, 10))
    assert period.days == 30


def test_resolve_keeps_explicit_dates() -> None:
    period = resolve("2026-11-05", "2026-11-20")
    assert (period.date_from, period.date_to) == (date(2026, 11, 5), date(2026, 11, 20))
    assert period.days == 16


def test_resolve_a_single_day_has_one_day() -> None:
    assert resolve("2026-11-10", "2026-11-10").days == 1


def test_resolve_allows_a_future_end_date() -> None:
    assert resolve("2026-12-01", "2026-12-15").days == 15


def test_resolve_defaults_cross_a_leap_day() -> None:
    period = resolve(None, None, today=date(2028, 3, 5))
    assert period.date_from == date(2028, 2, 5)  # 2028-03-05 − 29 días, con 29 de febrero


def test_resolve_defaults_cross_the_year() -> None:
    assert resolve(None, None, today=date(2027, 1, 10)).date_from == date(2026, 12, 12)


def test_resolve_rejects_an_inverted_range() -> None:
    with pytest.raises(InvalidReportPeriod):
        resolve("2026-11-20", "2026-11-19")


def test_resolve_rejects_from_in_the_future_without_to() -> None:
    # `to` = hoy y `from` posterior: rango invertido.
    with pytest.raises(InvalidReportPeriod):
        resolve("2026-12-01", None)


def test_invalid_report_period_is_a_value_error() -> None:
    assert issubclass(InvalidReportPeriod, ValueError)


def test_resolve_accepts_exactly_366_days() -> None:
    assert resolve("2028-01-01", "2028-12-31").days == 366 == MAX_DAYS  # año bisiesto
    assert resolve("2026-01-01", "2027-01-01").days == 366


def test_resolve_rejects_367_days() -> None:
    with pytest.raises(InvalidReportPeriod):
        resolve("2027-12-31", "2028-12-31")
    with pytest.raises(InvalidReportPeriod):
        resolve("2026-01-01", "2027-01-02")


def test_resolve_rejects_a_range_far_above_the_limit() -> None:
    with pytest.raises(InvalidReportPeriod):
        resolve("2000-01-01", "2100-12-31")


@pytest.mark.parametrize(
    ("date_from", "date_to"),
    [("1999-12-31", "2000-01-02"), ("1999-12-31", "1999-12-31"), ("1900-01-01", "2026-01-01")],
)
def test_resolve_rejects_years_before_2000(date_from: str, date_to: str) -> None:
    with pytest.raises(InvalidReportPeriod):
        resolve(date_from, date_to)


@pytest.mark.parametrize(
    ("date_from", "date_to"),
    [("2100-12-30", "2101-01-01"), ("2101-01-01", "2101-01-01"), ("2100-12-31", "2200-01-01")],
)
def test_resolve_rejects_years_after_2100(date_from: str, date_to: str) -> None:
    with pytest.raises(InvalidReportPeriod):
        resolve(date_from, date_to)


def test_resolve_accepts_the_extreme_days() -> None:
    assert resolve("2000-01-01", "2000-01-01").days == 1
    assert resolve("2100-12-31", "2100-12-31").days == 1
    assert resolve("2000-01-01", "2000-01-31").days == 31


def test_resolve_rejects_defaults_that_fall_before_2000() -> None:
    # Solo `to`: `from` = to − 29 cae en 1999.
    with pytest.raises(InvalidReportPeriod):
        resolve(None, "2000-01-05")


def test_resolve_is_deterministic() -> None:
    assert resolve(None, None) == resolve(None, None)
    assert hash(resolve("2026-11-05", "2026-11-20")) == hash(resolve("2026-11-05", "2026-11-20"))


# --- today_in_lima: el día cambia a las 05:00 UTC ---------------------------------------------


@pytest.mark.parametrize(
    ("instant", "expected"),
    [
        (datetime(2026, 11, 28, 4, 59, 59, tzinfo=UTC), date(2026, 11, 27)),
        (datetime(2026, 11, 28, 5, 0, 0, tzinfo=UTC), date(2026, 11, 28)),
        (datetime(2026, 11, 28, 4, 59, 59, 999999, tzinfo=UTC), date(2026, 11, 27)),
        (datetime(2026, 11, 29, 4, 59, 59, tzinfo=UTC), date(2026, 11, 28)),
        (datetime(2026, 11, 28, 0, 0, 0, tzinfo=UTC), date(2026, 11, 27)),
        (datetime(2026, 11, 28, 23, 59, 59, tzinfo=UTC), date(2026, 11, 28)),
        # cruce de año y de mes
        (datetime(2027, 1, 1, 4, 59, 59, tzinfo=UTC), date(2026, 12, 31)),
        (datetime(2027, 1, 1, 5, 0, 0, tzinfo=UTC), date(2027, 1, 1)),
        (datetime(2026, 12, 1, 4, 59, 59, tzinfo=UTC), date(2026, 11, 30)),
        # 29 de febrero
        (datetime(2028, 3, 1, 4, 59, 59, tzinfo=UTC), date(2028, 2, 29)),
        (datetime(2028, 3, 1, 5, 0, 0, tzinfo=UTC), date(2028, 3, 1)),
    ],
)
def test_today_in_lima_changes_at_05_utc(instant: datetime, expected: date) -> None:
    assert today_in_lima(instant) == expected


def test_today_in_lima_converts_from_any_timezone() -> None:
    # 2026-11-28 23:30 (UTC−8) = 2026-11-29 07:30 UTC = 02:30 del 29 en Lima.
    west = timezone(timedelta(hours=-8))
    assert today_in_lima(datetime(2026, 11, 28, 23, 30, tzinfo=west)) == date(2026, 11, 29)
    # 2026-11-28 23:30 en Lima (UTC−5) sigue siendo el 28.
    lima = timezone(timedelta(hours=-5))
    assert today_in_lima(datetime(2026, 11, 28, 23, 30, tzinfo=lima)) == date(2026, 11, 28)
    assert today_in_lima(datetime(2026, 11, 28, 0, 0, tzinfo=LIMA)) == date(2026, 11, 28)


# --- bucket_start ------------------------------------------------------------------------------


def test_bucket_start_day_is_the_day() -> None:
    assert bucket_start(date(2026, 11, 28), ReportGroup.DAY) == date(2026, 11, 28)


@pytest.mark.parametrize(
    ("day", "monday"),
    [
        ("2026-11-23", "2026-11-23"),  # lunes
        ("2026-11-24", "2026-11-23"),
        ("2026-11-28", "2026-11-23"),  # sábado
        ("2026-11-29", "2026-11-23"),  # domingo: sigue en la semana del lunes
        ("2026-11-30", "2026-11-30"),  # el lunes siguiente abre otra semana
        ("2025-01-01", "2024-12-30"),  # cruce de año
        ("2021-01-01", "2020-12-28"),  # semana ISO 53 de 2020
        ("2021-01-03", "2020-12-28"),
        ("2021-01-04", "2021-01-04"),
        ("2020-12-31", "2020-12-28"),
        ("2027-01-01", "2026-12-28"),  # semana ISO 53 de 2026
        ("2028-02-29", "2028-02-28"),  # 29 de febrero
    ],
)
def test_bucket_start_week_is_the_monday(day: str, monday: str) -> None:
    result = bucket_start(d(day), ReportGroup.WEEK)
    assert result == d(monday)
    assert result.weekday() == 0


@pytest.mark.parametrize(
    ("day", "first"),
    [
        ("2026-11-01", "2026-11-01"),
        ("2026-11-28", "2026-11-01"),
        ("2026-11-30", "2026-11-01"),  # mes de 30 días
        ("2026-12-31", "2026-12-01"),  # fin de año
        ("2026-01-31", "2026-01-01"),  # mes de 31 días
        ("2026-02-28", "2026-02-01"),  # febrero común
        ("2028-02-29", "2028-02-01"),  # febrero bisiesto
        ("2028-03-01", "2028-03-01"),
    ],
)
def test_bucket_start_month_is_the_first_day(day: str, first: str) -> None:
    assert bucket_start(d(day), ReportGroup.MONTH) == d(first)


# --- bucket_starts -----------------------------------------------------------------------------


def starts(date_from: str, date_to: str, group: ReportGroup) -> list[date]:
    return bucket_starts(ReportPeriod(d(date_from), d(date_to)), group)


def test_bucket_starts_day_has_one_entry_per_day() -> None:
    assert starts("2026-11-26", "2026-11-28", ReportGroup.DAY) == [
        date(2026, 11, 26),
        date(2026, 11, 27),
        date(2026, 11, 28),
    ]


def test_bucket_starts_a_single_day_gives_a_single_bucket_in_every_group() -> None:
    assert starts("2026-11-28", "2026-11-28", ReportGroup.DAY) == [date(2026, 11, 28)]
    assert starts("2026-11-28", "2026-11-28", ReportGroup.WEEK) == [date(2026, 11, 23)]
    assert starts("2026-11-28", "2026-11-28", ReportGroup.MONTH) == [date(2026, 11, 1)]


def test_bucket_starts_day_crosses_month_year_and_leap_day() -> None:
    assert starts("2028-02-28", "2028-03-01", ReportGroup.DAY) == [
        date(2028, 2, 28),
        date(2028, 2, 29),
        date(2028, 3, 1),
    ]
    assert starts("2026-12-30", "2027-01-02", ReportGroup.DAY) == [
        date(2026, 12, 30),
        date(2026, 12, 31),
        date(2027, 1, 1),
        date(2027, 1, 2),
    ]


def test_bucket_starts_week_has_partial_edges_and_starts_on_mondays() -> None:
    # Miércoles 4/11 a lunes 30/11: el primer bloque empieza antes de `from` (lunes 2/11).
    result = starts("2026-11-04", "2026-11-30", ReportGroup.WEEK)
    assert result == [
        date(2026, 11, 2),
        date(2026, 11, 9),
        date(2026, 11, 16),
        date(2026, 11, 23),
        date(2026, 11, 30),
    ]
    assert all(day.weekday() == 0 for day in result)


def test_bucket_starts_week_within_one_week() -> None:
    assert starts("2026-11-24", "2026-11-29", ReportGroup.WEEK) == [date(2026, 11, 23)]


def test_bucket_starts_week_crosses_iso_week_53() -> None:
    assert starts("2020-12-20", "2021-01-10", ReportGroup.WEEK) == [
        date(2020, 12, 14),
        date(2020, 12, 21),
        date(2020, 12, 28),  # semana ISO 53 de 2020, con 1–3 de enero de 2021
        date(2021, 1, 4),
    ]
    assert starts("2026-12-27", "2027-01-05", ReportGroup.WEEK) == [
        date(2026, 12, 21),
        date(2026, 12, 28),
        date(2027, 1, 4),
    ]


def test_bucket_starts_month_has_partial_edges() -> None:
    assert starts("2026-09-15", "2026-11-10", ReportGroup.MONTH) == [
        date(2026, 9, 1),
        date(2026, 10, 1),
        date(2026, 11, 1),
    ]


def test_bucket_starts_month_crosses_the_year() -> None:
    assert starts("2025-11-15", "2026-02-10", ReportGroup.MONTH) == [
        date(2025, 11, 1),
        date(2025, 12, 1),
        date(2026, 1, 1),
        date(2026, 2, 1),
    ]


def test_bucket_starts_month_crosses_a_leap_february_and_31_day_months() -> None:
    assert starts("2028-01-31", "2028-03-01", ReportGroup.MONTH) == [
        date(2028, 1, 1),
        date(2028, 2, 1),
        date(2028, 3, 1),
    ]
    assert starts("2026-12-31", "2027-01-01", ReportGroup.MONTH) == [
        date(2026, 12, 1),
        date(2027, 1, 1),
    ]


def test_bucket_starts_full_leap_year_has_366_days_53_weeks_12_months() -> None:
    period = ReportPeriod(date(2028, 1, 1), date(2028, 12, 31))
    days = bucket_starts(period, ReportGroup.DAY)
    assert len(days) == 366
    assert (days[0], days[-1]) == (date(2028, 1, 1), date(2028, 12, 31))
    assert all(b - a == timedelta(days=1) for a, b in zip(days, days[1:], strict=False))
    weeks = bucket_starts(period, ReportGroup.WEEK)
    assert len(weeks) == 53
    assert (weeks[0], weeks[-1]) == (date(2027, 12, 27), date(2028, 12, 25))
    assert all(b - a == timedelta(days=7) for a, b in zip(weeks, weeks[1:], strict=False))
    assert bucket_starts(period, ReportGroup.MONTH) == [date(2028, m, 1) for m in range(1, 13)]


@pytest.mark.parametrize("group", list(ReportGroup))
@pytest.mark.parametrize(
    ("date_from", "date_to"),
    [
        ("2026-11-28", "2026-11-28"),
        ("2026-11-04", "2026-11-30"),
        ("2020-12-20", "2021-01-10"),
        ("2028-01-31", "2028-03-01"),
        ("2026-01-01", "2027-01-01"),
    ],
)
def test_bucket_starts_are_ascending_unique_and_cover_the_period(
    group: ReportGroup, date_from: str, date_to: str
) -> None:
    period = ReportPeriod(d(date_from), d(date_to))
    result = bucket_starts(period, group)
    assert result == sorted(set(result))
    assert result[0] == bucket_start(period.date_from, group)
    assert result[-1] == bucket_start(period.date_to, group)
    # Cada día del período cae en un bloque de la serie (sin huecos) y no sobra ningún bloque.
    covered = {
        bucket_start(period.date_from + timedelta(days=i), group) for i in range(period.days)
    }
    assert set(result) == covered
