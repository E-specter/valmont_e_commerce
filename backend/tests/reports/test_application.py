"""Casos de uso de reports (T-161) con un `ReportsReadModel` y un `Clock` falsos. Sin BD ni red.

Cubre `GetSalesReport`, `GetTopProducts` y `GetOrdersByStatus`: valores por defecto con el reloj
inyectado (día de Lima), serie densa, totales, orden y `rank` del top, los 8 estados y el rechazo
de periodos inválidos antes de tocar el puerto.
"""

from datetime import UTC, date, datetime, timedelta

import pytest

from tests.reports.reports_fakes import (
    NOW,
    FakeReadModel,
    FixedClock,
    pid,
    r8_order,
    sales_row,
    top_row,
)
from valmont.modules.reports.application import (
    GetOrdersByStatus,
    GetSalesReport,
    GetTopProducts,
)
from valmont.modules.reports.domain import (
    ORDER_STATUSES,
    InvalidReportPeriod,
    ReportGroup,
    ReportPeriod,
    TopSort,
)

D = date  # abreviatura de las fechas literales


def sales(read_model: FakeReadModel, now: datetime = NOW) -> GetSalesReport:
    return GetSalesReport(read_model, FixedClock(now))


def top(read_model: FakeReadModel, now: datetime = NOW) -> GetTopProducts:
    return GetTopProducts(read_model, FixedClock(now))


def statuses(read_model: FakeReadModel, now: datetime = NOW) -> GetOrdersByStatus:
    return GetOrdersByStatus(read_model, FixedClock(now))


# ================================ GetSalesReport ================================================


def test_sales_without_dates_uses_the_last_30_days_of_lima_with_the_injected_clock() -> None:
    report = sales(FakeReadModel())(None, None)
    assert report.period == ReportPeriod(D(2026, 10, 30), D(2026, 11, 28))
    assert report.group is ReportGroup.DAY
    assert len(report.series) == 30
    assert report.series[0].period == D(2026, 10, 30)
    assert report.series[-1].period == D(2026, 11, 28)


@pytest.mark.parametrize(
    ("instant", "last_day"),
    [
        (datetime(2026, 11, 28, 4, 59, 59, tzinfo=UTC), D(2026, 11, 27)),
        (datetime(2026, 11, 28, 5, 0, 0, tzinfo=UTC), D(2026, 11, 28)),
        (datetime(2027, 1, 1, 4, 59, 59, tzinfo=UTC), D(2026, 12, 31)),
        (datetime(2027, 1, 1, 5, 0, 0, tzinfo=UTC), D(2027, 1, 1)),
        (datetime(2028, 3, 1, 4, 59, 59, tzinfo=UTC), D(2028, 2, 29)),
    ],
)
def test_sales_today_is_the_lima_day_at_the_midnight_boundary(
    instant: datetime, last_day: date
) -> None:
    report = sales(FakeReadModel(), instant)(None, None)
    assert report.period.date_to == last_day
    assert report.period.date_from == last_day - timedelta(days=29)
    assert report.period.days == 30


def test_sales_with_only_from_ends_today_in_lima() -> None:
    late_utc = datetime(2026, 11, 28, 4, 59, 59, tzinfo=UTC)  # aún 27/11 en Lima
    report = sales(FakeReadModel(), late_utc)(D(2026, 11, 20), None)
    assert report.period == ReportPeriod(D(2026, 11, 20), D(2026, 11, 27))


def test_sales_with_only_to_starts_29_days_earlier() -> None:
    report = sales(FakeReadModel())(None, D(2026, 3, 10))
    assert report.period == ReportPeriod(D(2026, 2, 9), D(2026, 3, 10))


def test_sales_asks_the_read_model_once_with_the_resolved_period_and_group() -> None:
    read_model = FakeReadModel()
    report = sales(read_model)(D(2026, 11, 1), D(2026, 11, 10), ReportGroup.WEEK)
    assert read_model.sales_calls == [
        (ReportPeriod(D(2026, 11, 1), D(2026, 11, 10)), ReportGroup.WEEK)
    ]
    assert read_model.top_calls == [] and read_model.status_calls == []
    assert report.group is ReportGroup.WEEK


def test_sales_completes_the_days_without_sales_with_zeros_in_ascending_order() -> None:
    rows = [
        sales_row(D(2026, 11, 3), orders=2, gross=300_00),
        sales_row(D(2026, 11, 5), gross=50_00),
    ]
    report = sales(FakeReadModel(sales_rows=rows))(D(2026, 11, 1), D(2026, 11, 6))
    assert [p.period for p in report.series] == [D(2026, 11, n) for n in range(1, 7)]
    assert [(p.orders, p.gross, p.refunded, p.net) for p in report.series] == [
        (0, 0, 0, 0),
        (0, 0, 0, 0),
        (2, 300_00, 0, 300_00),
        (0, 0, 0, 0),
        (1, 50_00, 0, 50_00),
        (0, 0, 0, 0),
    ]


def test_sales_orders_the_series_even_if_the_read_model_does_not() -> None:
    rows = [sales_row(D(2026, 11, 5)), sales_row(D(2026, 11, 2)), sales_row(D(2026, 11, 4))]
    report = sales(FakeReadModel(sales_rows=rows))(D(2026, 11, 1), D(2026, 11, 5))
    assert [p.period for p in report.series] == [D(2026, 11, n) for n in range(1, 6)]


def test_sales_without_any_sale_is_all_zeros_but_not_empty() -> None:
    report = sales(FakeReadModel())(D(2026, 11, 1), D(2026, 11, 7))
    assert len(report.series) == 7
    assert all((p.orders, p.gross, p.refunded, p.net) == (0, 0, 0, 0) for p in report.series)
    totals = report.totals
    assert (totals.orders, totals.refunded_orders, totals.gross, totals.refunded) == (0, 0, 0, 0)
    assert totals.net == 0


def test_sales_a_single_day_gives_a_single_point() -> None:
    for group, start in (
        (ReportGroup.DAY, D(2026, 11, 10)),
        (ReportGroup.WEEK, D(2026, 11, 9)),
        (ReportGroup.MONTH, D(2026, 11, 1)),
    ):
        row = sales_row(start, orders=3, gross=900_00)
        report = sales(FakeReadModel(sales_rows=[row]))(D(2026, 11, 10), D(2026, 11, 10), group)
        assert [(p.period, p.orders, p.gross) for p in report.series] == [(start, 3, 900_00)]


def test_sales_totals_are_the_sum_of_the_series_and_net_is_gross_minus_refunded() -> None:
    rows = [
        sales_row(D(2026, 11, 1), orders=2, gross=300_00),
        sales_row(D(2026, 11, 2), orders=3, gross=450_00, refunded=100_00, refunded_orders=1),
        sales_row(D(2026, 11, 4), orders=1, gross=70_00, refunded=70_00, refunded_orders=1),
    ]
    report = sales(FakeReadModel(sales_rows=rows))(D(2026, 11, 1), D(2026, 11, 5))
    totals = report.totals
    assert totals.orders == 6 == sum(p.orders for p in report.series)
    assert totals.refunded_orders == 2
    assert totals.gross == 820_00 == sum(p.gross for p in report.series)
    assert totals.refunded == 170_00 == sum(p.refunded for p in report.series)
    assert totals.net == 650_00 == sum(p.net for p in report.series)
    assert [p.net for p in report.series] == [300_00, 350_00, 0, 0, 0]


def test_sales_a_fully_refunded_sale_counts_as_gross_and_refunded_and_nets_zero() -> None:
    row = sales_row(D(2026, 11, 3), orders=1, gross=8_450_00, refunded=8_450_00, refunded_orders=1)
    report = sales(FakeReadModel(sales_rows=[row]))(D(2026, 11, 3), D(2026, 11, 3))
    point = report.series[0]
    assert (point.orders, point.gross, point.refunded, point.net) == (1, 8_450_00, 8_450_00, 0)
    assert report.totals.net == 0
    assert report.totals.refunded_orders == 1


def test_sales_net_is_never_negative_when_refunds_do_not_exceed_gross() -> None:
    rows = [
        sales_row(D(2026, 11, d), orders=2, gross=100_00 * d, refunded=100_00 * (d // 2))
        for d in range(1, 8)
    ]
    report = sales(FakeReadModel(sales_rows=rows))(D(2026, 11, 1), D(2026, 11, 7))
    assert all(p.net >= 0 for p in report.series)
    assert report.totals.net >= 0


def test_sales_amounts_are_exact_integers_even_above_a_billion_cents() -> None:
    big = 4_000_000_000_01  # más de 2**32 céntimos: un float de 32 bits o un redondeo lo rompería
    rows = [sales_row(D(2026, 11, 1), gross=big, refunded=1), sales_row(D(2026, 11, 2), gross=big)]
    report = sales(FakeReadModel(sales_rows=rows))(D(2026, 11, 1), D(2026, 11, 2))
    assert report.totals.gross == 2 * big
    assert report.totals.refunded == 1
    assert report.totals.net == 2 * big - 1
    for value in (
        report.totals.orders,
        report.totals.refunded_orders,
        report.totals.gross,
        report.totals.refunded,
        report.totals.net,
        *(v for p in report.series for v in (p.orders, p.gross, p.refunded, p.net)),
    ):
        assert type(value) is int


def test_sales_groups_by_week_with_partial_edges_and_zero_weeks() -> None:
    # 4/11 (miércoles) a 30/11 (lunes): 5 semanas; la primera empieza el lunes 2/11 (antes de from).
    rows = [
        sales_row(D(2026, 11, 2), orders=1, gross=100_00),  # semana parcial inicial
        sales_row(D(2026, 11, 23), orders=2, gross=200_00),
        sales_row(D(2026, 11, 30), orders=1, gross=50_00),  # lunes: semana de un solo día
    ]
    report = sales(FakeReadModel(sales_rows=rows))(
        D(2026, 11, 4), D(2026, 11, 30), ReportGroup.WEEK
    )
    assert [p.period for p in report.series] == [
        D(2026, 11, 2),
        D(2026, 11, 9),
        D(2026, 11, 16),
        D(2026, 11, 23),
        D(2026, 11, 30),
    ]
    assert [p.orders for p in report.series] == [1, 0, 0, 2, 1]
    assert report.totals.gross == 350_00


def test_sales_groups_by_week_across_iso_week_53() -> None:
    rows = [sales_row(D(2020, 12, 28), orders=4, gross=400_00)]
    report = sales(FakeReadModel(sales_rows=rows))(D(2020, 12, 31), D(2021, 1, 5), ReportGroup.WEEK)
    assert [p.period for p in report.series] == [D(2020, 12, 28), D(2021, 1, 4)]
    assert [p.orders for p in report.series] == [4, 0]


def test_sales_groups_by_month_across_the_year_and_a_leap_february() -> None:
    rows = [
        sales_row(D(2025, 12, 1), orders=2, gross=200_00),
        sales_row(D(2026, 2, 1), gross=10_00),
    ]
    report = sales(FakeReadModel(sales_rows=rows))(
        D(2025, 11, 15), D(2026, 2, 10), ReportGroup.MONTH
    )
    assert [p.period for p in report.series] == [
        D(2025, 11, 1),
        D(2025, 12, 1),
        D(2026, 1, 1),
        D(2026, 2, 1),
    ]
    assert [p.orders for p in report.series] == [0, 2, 0, 1]
    leap = sales(FakeReadModel())(D(2028, 1, 31), D(2028, 3, 1), ReportGroup.MONTH)
    assert [p.period for p in leap.series] == [D(2028, 1, 1), D(2028, 2, 1), D(2028, 3, 1)]


def test_sales_accepts_exactly_366_days_and_rejects_367() -> None:
    report = sales(FakeReadModel())(D(2028, 1, 1), D(2028, 12, 31))
    assert report.period.days == 366
    assert len(report.series) == 366
    read_model = FakeReadModel()
    with pytest.raises(InvalidReportPeriod):
        sales(read_model)(D(2027, 12, 31), D(2028, 12, 31))
    assert read_model.calls == 0


@pytest.mark.parametrize(
    ("date_from", "date_to"),
    [
        (D(2026, 11, 20), D(2026, 11, 19)),  # invertido
        (D(1999, 12, 31), D(2000, 1, 2)),  # antes de 2000
        (D(2100, 12, 31), D(2101, 1, 1)),  # después de 2100
        (D(2026, 1, 1), D(2027, 1, 2)),  # 367 días
    ],
)
def test_sales_invalid_period_is_rejected_before_touching_the_read_model(
    date_from: date, date_to: date
) -> None:
    read_model = FakeReadModel()
    with pytest.raises(InvalidReportPeriod):
        sales(read_model)(date_from, date_to)
    assert read_model.calls == 0


def test_sales_a_row_outside_every_bucket_is_not_silently_dropped() -> None:
    """IMPORTANTE (hallazgo para el dev): una fila del puerto cuyo `period` no es ningún inicio de
    bloque significa que el adaptador SQL se equivocó (zona, semana, mes). Ignorarla hace
    desaparecer ventas sin error y los totales siguen cuadrando entre sí. Debe ser un error
    explícito (`ValueError`), que T-162 saca a la luz con la BD real."""
    # Día fuera del rango.
    outside = sales_row(D(2026, 11, 20), gross=999_00)
    with pytest.raises(ValueError):
        sales(FakeReadModel(sales_rows=[outside]))(D(2026, 11, 1), D(2026, 11, 10))
    # Semana: un martes no es inicio de bloque.
    tuesday = sales_row(D(2026, 11, 24), gross=999_00)
    with pytest.raises(ValueError):
        sales(FakeReadModel(sales_rows=[tuesday]))(
            D(2026, 11, 1), D(2026, 11, 30), ReportGroup.WEEK
        )
    # Mes: un día distinto del 1.
    mid_month = sales_row(D(2026, 11, 15), gross=999_00)
    with pytest.raises(ValueError):
        sales(FakeReadModel(sales_rows=[mid_month]))(
            D(2026, 11, 1), D(2026, 11, 30), ReportGroup.MONTH
        )


# ================================ GetTopProducts ================================================


def test_top_numbers_rank_from_one_and_keeps_the_order_of_the_read_model() -> None:
    # El orden que entrega el puerto manda: aquí el primero tiene MENOS unidades.
    rows = [top_row(3, units=1, revenue=900_00), top_row(1, units=9, revenue=10_00), top_row(2)]
    report = top(FakeReadModel(top_rows=rows))(D(2026, 11, 1), D(2026, 11, 30))
    assert [item.rank for item in report.items] == [1, 2, 3]
    assert [item.product_id for item in report.items] == [pid(3), pid(1), pid(2)]


def test_top_copies_every_field_of_the_row() -> None:
    row = top_row(7, sku="VAL-AUR-001", units=7, revenue=59_150_000, status="published")
    (item,) = top(FakeReadModel(top_rows=[row]))(D(2026, 11, 1), D(2026, 11, 30)).items
    assert (item.rank, item.product_id, item.sku, item.name) == (
        1,
        pid(7),
        "VAL-AUR-001",
        "Reloj 7",
    )
    assert (item.status, item.units, item.revenue) == ("published", 7, 59_150_000)


def test_top_keeps_unpublished_products_with_their_status() -> None:
    rows = [top_row(1, status="draft"), top_row(2, status="published")]
    report = top(FakeReadModel(top_rows=rows))(D(2026, 11, 1), D(2026, 11, 30))
    assert [item.status for item in report.items] == ["draft", "published"]


def test_top_without_sales_is_an_empty_list() -> None:
    report = top(FakeReadModel())(D(2026, 11, 1), D(2026, 11, 30))
    assert report.items == []
    assert report.sort is TopSort.UNITS


def test_top_defaults_are_limit_10_and_sort_by_units() -> None:
    read_model = FakeReadModel()
    report = top(read_model)(None, None)
    assert read_model.top_calls == [
        (ReportPeriod(D(2026, 10, 30), D(2026, 11, 28)), 10, TopSort.UNITS)
    ]
    assert report.period == ReportPeriod(D(2026, 10, 30), D(2026, 11, 28))


def test_top_passes_limit_and_sort_to_the_read_model_and_reports_the_sort() -> None:
    read_model = FakeReadModel()
    report = top(read_model)(D(2026, 11, 1), D(2026, 11, 30), limit=3, sort=TopSort.REVENUE)
    assert read_model.top_calls == [
        (ReportPeriod(D(2026, 11, 1), D(2026, 11, 30)), 3, TopSort.REVENUE)
    ]
    assert report.sort is TopSort.REVENUE
    assert read_model.sales_calls == [] and read_model.status_calls == []


@pytest.mark.parametrize("limit", [1, 10, 50])
def test_top_accepts_the_limits_of_the_range(limit: int) -> None:
    read_model = FakeReadModel(top_rows=[top_row(n) for n in range(1, 61)][:limit])
    report = top(read_model)(D(2026, 11, 1), D(2026, 11, 30), limit=limit)
    assert len(report.items) == limit
    assert read_model.top_calls[0][1] == limit


def test_top_never_returns_more_items_than_the_limit() -> None:
    # Defensa en profundidad: aunque el puerto devuelva de más, el resultado respeta `limit`.
    rows = [top_row(n) for n in range(1, 8)]
    report = top(FakeReadModel(top_rows=rows))(D(2026, 11, 1), D(2026, 11, 30), limit=3)
    assert [item.rank for item in report.items] == [1, 2, 3]
    assert [item.product_id for item in report.items] == [pid(1), pid(2), pid(3)]


def test_top_with_fewer_products_than_the_limit_returns_them_all() -> None:
    rows = [top_row(1), top_row(2)]
    report = top(FakeReadModel(top_rows=rows))(D(2026, 11, 1), D(2026, 11, 30), limit=50)
    assert [item.rank for item in report.items] == [1, 2]


TIE_ROWS = [
    # Empate de unidades: decide el ingreso.
    top_row(1, sku="VAL-B", units=5, revenue=500_00),
    top_row(2, sku="VAL-A", units=5, revenue=900_00),
    # Empate de unidades e ingresos: decide el sku.
    top_row(3, sku="VAL-D", units=4, revenue=300_00),
    top_row(4, sku="VAL-C", units=4, revenue=300_00),
    # Empate total salvo el product_id.
    top_row(6, sku="VAL-E", units=2, revenue=100_00),
    top_row(5, sku="VAL-E", units=2, revenue=100_00),
    # Más ingresos con pocas unidades: sube solo con sort=revenue.
    top_row(9, sku="VAL-Z", units=1, revenue=2_000_00),
]


@pytest.mark.parametrize(
    ("sort", "expected"),
    [
        # units desc, revenue desc, sku, product_id
        (TopSort.UNITS, [2, 1, 4, 3, 5, 6, 9]),
        # revenue desc, units desc, sku, product_id
        (TopSort.REVENUE, [9, 2, 1, 4, 3, 5, 6]),
    ],
)
def test_top_keeps_the_tie_breaking_order_units_revenue_sku_product_id(
    sort: TopSort, expected: list[int]
) -> None:
    # El puerto real (T-162) entrega el orden de SPEC R8; el caso de uso lo conserva tal cual.
    ordered = r8_order(TIE_ROWS, sort)
    assert [r.product_id for r in ordered] == [pid(n) for n in expected]  # referencia correcta
    for shuffled in (TIE_ROWS, list(reversed(TIE_ROWS))):
        read_model = FakeReadModel(top_rows=r8_order(shuffled, sort))
        report = top(read_model)(D(2026, 11, 1), D(2026, 11, 30), limit=50, sort=sort)
        assert [i.product_id for i in report.items] == [pid(n) for n in expected]
        assert [i.rank for i in report.items] == list(range(1, 8))  # sin puestos compartidos


def test_top_is_identical_across_calls() -> None:
    read_model = FakeReadModel(top_rows=r8_order(TIE_ROWS, TopSort.UNITS))
    first = top(read_model)(D(2026, 11, 1), D(2026, 11, 30))
    second = top(read_model)(D(2026, 11, 1), D(2026, 11, 30))
    assert first == second


def test_top_amounts_are_exact_integers() -> None:
    row = top_row(1, units=3, revenue=9_999_999_999_99)
    (item,) = top(FakeReadModel(top_rows=[row]))(D(2026, 11, 1), D(2026, 11, 30)).items
    assert item.revenue == 9_999_999_999_99
    assert type(item.revenue) is int and type(item.units) is int and type(item.rank) is int


@pytest.mark.parametrize("limit", [0, 51, -1, -50, 1000])
def test_top_rejects_a_limit_outside_1_to_50_before_touching_the_read_model(limit: int) -> None:
    read_model = FakeReadModel(top_rows=[top_row(n) for n in range(1, 6)])
    with pytest.raises(ValueError):
        top(read_model)(D(2026, 11, 1), D(2026, 11, 30), limit=limit)
    assert read_model.calls == 0


def test_top_invalid_period_is_rejected_before_touching_the_read_model() -> None:
    read_model = FakeReadModel()
    with pytest.raises(InvalidReportPeriod):
        top(read_model)(D(2026, 11, 20), D(2026, 11, 19))
    with pytest.raises(InvalidReportPeriod):
        top(read_model)(D(2026, 1, 1), D(2027, 1, 2))
    assert read_model.calls == 0


def test_top_defaults_use_the_lima_day() -> None:
    at_04_59 = datetime(2026, 11, 28, 4, 59, 59, tzinfo=UTC)
    assert top(FakeReadModel(), at_04_59)(None, None).period.date_to == D(2026, 11, 27)
    at_05_00 = datetime(2026, 11, 28, 5, 0, 0, tzinfo=UTC)
    assert top(FakeReadModel(), at_05_00)(None, None).period.date_to == D(2026, 11, 28)


# ============================== GetOrdersByStatus ===============================================


def test_orders_by_status_always_returns_the_eight_states_in_lifecycle_order() -> None:
    report = statuses(FakeReadModel(status_counts={"pagado": 5, "enviado": 2}))(
        D(2026, 11, 1), D(2026, 11, 30)
    )
    assert [i.status for i in report.items] == list(ORDER_STATUSES)
    assert len(report.items) == 8
    assert {i.status: i.count for i in report.items} == {
        "pendiente_pago": 0,
        "pagado": 5,
        "en_preparacion": 0,
        "enviado": 2,
        "listo_para_recojo": 0,
        "entregado": 0,
        "cancelado": 0,
        "expirado": 0,
    }
    assert report.total == 7


def test_orders_by_status_without_orders_has_the_eight_states_with_zero() -> None:
    report = statuses(FakeReadModel())(D(2026, 11, 1), D(2026, 11, 30))
    assert [(i.status, i.count) for i in report.items] == [(s, 0) for s in ORDER_STATUSES]
    assert report.total == 0


def test_orders_by_status_total_is_the_sum_of_the_eight_states() -> None:
    counts = {status: index + 1 for index, status in enumerate(ORDER_STATUSES)}
    report = statuses(FakeReadModel(status_counts=counts))(D(2026, 11, 1), D(2026, 11, 30))
    assert [i.count for i in report.items] == [1, 2, 3, 4, 5, 6, 7, 8]
    assert report.total == 36 == sum(i.count for i in report.items)


def test_orders_by_status_keeps_the_expired_count_the_read_model_computed() -> None:
    # H-3: el puerto (SQL) ya cuenta el `pendiente_pago` vencido como `expirado`; el dominio
    # solo lo entrega, sin recontar ni reclasificar.
    report = statuses(FakeReadModel(status_counts={"pendiente_pago": 1, "expirado": 4}))(
        D(2026, 11, 1), D(2026, 11, 30)
    )
    counts = {i.status: i.count for i in report.items}
    assert counts["expirado"] == 4
    assert counts["pendiente_pago"] == 1
    assert report.total == 5


def test_orders_by_status_asks_once_with_the_resolved_period() -> None:
    read_model = FakeReadModel()
    report = statuses(read_model)(None, None)
    assert read_model.status_calls == [ReportPeriod(D(2026, 10, 30), D(2026, 11, 28))]
    assert report.period == ReportPeriod(D(2026, 10, 30), D(2026, 11, 28))
    assert read_model.sales_calls == [] and read_model.top_calls == []


def test_orders_by_status_defaults_use_the_lima_day() -> None:
    at_04_59 = datetime(2026, 11, 28, 4, 59, 59, tzinfo=UTC)
    assert statuses(FakeReadModel(), at_04_59)(None, None).period.date_to == D(2026, 11, 27)
    at_05_00 = datetime(2026, 11, 28, 5, 0, 0, tzinfo=UTC)
    assert statuses(FakeReadModel(), at_05_00)(None, None).period.date_to == D(2026, 11, 28)


def test_orders_by_status_invalid_period_is_rejected_before_touching_the_read_model() -> None:
    read_model = FakeReadModel()
    with pytest.raises(InvalidReportPeriod):
        statuses(read_model)(D(2026, 11, 20), D(2026, 11, 19))
    assert read_model.calls == 0


def test_orders_by_status_counts_are_integers() -> None:
    report = statuses(FakeReadModel(status_counts={"pagado": 3}))(D(2026, 11, 1), D(2026, 11, 30))
    assert type(report.total) is int
    assert all(type(i.count) is int for i in report.items)
