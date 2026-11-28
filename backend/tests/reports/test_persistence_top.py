"""SqlReportsReadModel.top_products contra la BD real (T-162; CA-REPORTS-07…09; SPEC §4 R8)."""

from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.reports.reports_db_helpers import period, seed_order, seed_product, utc
from valmont.modules.reports.adapters.persistence import SqlClock, SqlReportsReadModel
from valmont.modules.reports.application import GetTopProducts
from valmont.modules.reports.domain import TopProductRow, TopSort

pytestmark = pytest.mark.integration

PAID = utc(2026, 11, 10, 15)
WINDOW = period(date(2026, 11, 1), date(2026, 11, 30))
UNITS, REVENUE = TopSort.UNITS, TopSort.REVENUE


def top(
    session: Session,
    sort: TopSort = UNITS,
    limit: int = 50,
    window=WINDOW,  # noqa: ANN001
) -> list[TopProductRow]:
    return SqlReportsReadModel(session).top_products(window, limit, sort)


def sell(session: Session, product: UUID, quantity: int, price: int, **kwargs) -> UUID:  # noqa: ANN003
    kwargs.setdefault("paid_at", PAID)
    return seed_order(session, lines=[(product, quantity, price)], **kwargs)


def skus(rows: list[TopProductRow]) -> list[str]:
    return [r.sku for r in rows]


# --- agregación -----------------------------------------------------------------------------


def test_units_and_revenue_are_summed_across_orders_and_lines(rsession: Session) -> None:
    a = seed_product(rsession, sku="TOP-A")
    b = seed_product(rsession, sku="TOP-B")
    sell(rsession, a, 2, 10_000)
    sell(rsession, a, 3, 10_000)
    seed_order(rsession, paid_at=PAID, lines=[(a, 1, 9_000), (b, 4, 500)])  # dos líneas

    rows = {r.sku: r for r in top(rsession)}

    assert (rows["TOP-A"].units, rows["TOP-A"].revenue) == (6, 59_000)
    assert (rows["TOP-B"].units, rows["TOP-B"].revenue) == (4, 2_000)


def test_each_row_carries_the_catalog_columns_and_plain_python_types(rsession: Session) -> None:
    product_id = seed_product(rsession, sku="TOP-T", name="Valmont Aurora")
    sell(rsession, product_id, 2, 4_000_000_000)  # importe de más de 32 bits

    (row,) = top(rsession)

    assert row.product_id == product_id and isinstance(row.product_id, UUID)
    assert (row.sku, row.name, row.status) == ("TOP-T", "Valmont Aurora", "published")
    assert (row.units, row.revenue) == (2, 8_000_000_000)
    assert type(row.units) is int and type(row.revenue) is int


def test_name_sku_and_status_are_the_current_catalog_ones_not_the_line_snapshot(
    rsession: Session,
) -> None:
    product_id = seed_product(rsession, sku="OLD-SKU", name="Nombre viejo")
    sell(rsession, product_id, 1, 1_000)  # la línea guarda sku y nombre del momento
    rsession.execute(
        text("UPDATE app.products SET sku = 'NEW-SKU', name = 'Nombre nuevo' WHERE id = :id"),
        {"id": product_id},
    )

    (row,) = top(rsession)

    assert (row.sku, row.name) == ("NEW-SKU", "Nombre nuevo")


def test_an_unpublished_product_stays_in_the_top_with_its_status(rsession: Session) -> None:
    published = seed_product(rsession, sku="TOP-PUB")
    hidden = seed_product(rsession, sku="TOP-DRAFT", status="published")
    sell(rsession, published, 1, 1_000)
    sell(rsession, hidden, 5, 1_000)
    rsession.execute(
        text("UPDATE app.products SET status = 'draft' WHERE id = :id"), {"id": hidden}
    )

    rows = {r.sku: r for r in top(rsession)}

    assert rows["TOP-DRAFT"].status == "draft" and rows["TOP-DRAFT"].units == 5
    assert rows["TOP-PUB"].status == "published"


# --- qué líneas cuentan (R8) -----------------------------------------------------------------


def test_refunded_orders_add_neither_units_nor_revenue(rsession: Session) -> None:
    kept = seed_product(rsession, sku="TOP-KEPT")
    mixed = seed_product(rsession, sku="TOP-MIXED")
    only_refunded = seed_product(rsession, sku="TOP-REFUNDED")
    sell(rsession, kept, 1, 1_000)
    sell(rsession, mixed, 2, 2_000)
    sell(rsession, mixed, 7, 2_000, status="cancelado", refunded=True)
    sell(rsession, only_refunded, 9, 9_000, status="cancelado", refunded=True)

    rows = {r.sku: r for r in top(rsession)}

    assert set(rows) == {"TOP-KEPT", "TOP-MIXED"}  # sin ventas válidas no aparece
    assert (rows["TOP-MIXED"].units, rows["TOP-MIXED"].revenue) == (2, 4_000)


def test_only_paid_orders_count_pending_expired_and_unpaid_cancelled_do_not(
    rsession: Session,
) -> None:
    paid = seed_product(rsession, sku="TOP-PAID")
    other = seed_product(rsession, sku="TOP-OTHER")
    sell(rsession, paid, 1, 1_000)
    for status in ("pendiente_pago", "expirado", "cancelado"):
        sell(rsession, other, 5, 1_000, status=status, paid_at=None, created_at=PAID)
    for status in ("en_preparacion", "enviado", "listo_para_recojo", "entregado"):
        sell(rsession, paid, 1, 1_000, status=status)

    rows = top(rsession)

    assert [(r.sku, r.units) for r in rows] == [("TOP-PAID", 5)]


def test_the_period_is_the_lima_day_of_paid_at_on_both_ends(rsession: Session) -> None:
    inside_first = seed_product(rsession, sku="TOP-FIRST")
    outside_before = seed_product(rsession, sku="TOP-BEFORE")
    inside_last = seed_product(rsession, sku="TOP-LAST")
    outside_after = seed_product(rsession, sku="TOP-AFTER")
    sell(rsession, inside_first, 1, 1_000, paid_at=utc(2026, 11, 28, 5, 0, 0))
    sell(rsession, outside_before, 1, 1_000, paid_at=utc(2026, 11, 28, 4, 59, 59))
    sell(rsession, inside_last, 1, 1_000, paid_at=utc(2026, 11, 29, 4, 59, 59, 999999))
    sell(rsession, outside_after, 1, 1_000, paid_at=utc(2026, 11, 29, 5, 0, 0))

    rows = top(rsession, window=period(date(2026, 11, 28)))

    assert sorted(skus(rows)) == ["TOP-FIRST", "TOP-LAST"]


def test_the_total_revenue_equals_the_subtotals_of_paid_unrefunded_orders(
    rsession: Session,
) -> None:
    a, b, c = (seed_product(rsession, sku=f"TOP-INV-{n}") for n in "ABC")
    sell(rsession, a, 2, 11_111)
    seed_order(rsession, paid_at=PAID, lines=[(a, 1, 11_111), (b, 3, 2_222), (c, 1, 333)])
    sell(rsession, b, 4, 2_222, status="cancelado", refunded=True)
    sell(rsession, c, 1, 100, status="pendiente_pago", paid_at=None, created_at=PAID)
    sell(rsession, c, 5, 100, paid_at=utc(2026, 10, 31, 4, 59, 59))  # fuera del rango

    rows = top(rsession, limit=50)
    expected = rsession.scalar(
        text(
            "SELECT sum(subtotal_amount) FROM app.orders WHERE paid_at >= :lo AND paid_at < :hi"
            " AND refunded_amount IS NULL"
        ),
        {"lo": utc(2026, 11, 1, 5), "hi": utc(2026, 12, 1, 5)},
    )

    assert sum(r.revenue for r in rows) == int(expected) == 11_111 * 3 + 6_666 + 333


def test_no_sales_returns_an_empty_list(rsession: Session) -> None:
    sell(rsession, seed_product(rsession), 1, 1_000, paid_at=utc(2026, 10, 1, 15))

    assert top(rsession) == []


# --- orden, empates y límite (R8, CA-07) ----------------------------------------------------


def test_sort_units_orders_by_units_then_revenue_desc(rsession: Session) -> None:
    most_units_cheap = seed_product(rsession, sku="TOP-3U-CHEAP")
    most_units_rich = seed_product(rsession, sku="TOP-3U-RICH")
    fewer_units_very_rich = seed_product(rsession, sku="TOP-1U-VERYRICH")
    sell(rsession, most_units_cheap, 3, 1_000)
    sell(rsession, most_units_rich, 3, 2_000)  # mismas unidades, más ingreso: primero
    sell(rsession, fewer_units_very_rich, 1, 9_000_000)

    assert skus(top(rsession, UNITS)) == ["TOP-3U-RICH", "TOP-3U-CHEAP", "TOP-1U-VERYRICH"]


def test_sort_revenue_orders_by_revenue_then_units_desc(rsession: Session) -> None:
    rich_one_unit = seed_product(rsession, sku="TOP-R-ONE")
    same_revenue_more_units = seed_product(rsession, sku="TOP-R-FOUR")
    many_units_cheap = seed_product(rsession, sku="TOP-R-CHEAP")
    sell(rsession, rich_one_unit, 1, 40_000)
    sell(rsession, same_revenue_more_units, 4, 10_000)  # mismo ingreso, más unidades: primero
    sell(rsession, many_units_cheap, 50, 100)

    assert skus(top(rsession, REVENUE)) == ["TOP-R-FOUR", "TOP-R-ONE", "TOP-R-CHEAP"]
    assert skus(top(rsession, UNITS)) == ["TOP-R-CHEAP", "TOP-R-FOUR", "TOP-R-ONE"]


@pytest.mark.parametrize("sort", [UNITS, REVENUE])
def test_a_full_tie_is_broken_by_sku_ascending_whatever_the_insertion_order(
    rsession: Session, sort: TopSort
) -> None:
    # Se crean y se venden en orden inverso al alfabético: el desempate no es el de inserción.
    ids = {sku: seed_product(rsession, sku=sku) for sku in ("TOP-TIE-C", "TOP-TIE-A", "TOP-TIE-B")}
    for sku in ("TOP-TIE-C", "TOP-TIE-A", "TOP-TIE-B"):
        sell(rsession, ids[sku], 2, 5_000)

    first = skus(top(rsession, sort))
    second = skus(top(rsession, sort))

    assert first == ["TOP-TIE-A", "TOP-TIE-B", "TOP-TIE-C"]
    assert second == first  # determinista


def test_uppercase_and_digit_skus_tie_break_like_the_database_orders_them(
    rsession: Session,
) -> None:
    """El desempate por sku es el de la BD (no el del cliente): la lista sale igual de ordenada
    que `ORDER BY sku` sobre los mismos productos."""
    names = ["TOP-Z9", "TOP-A10", "TOP-A2", "TOP-B1"]
    for sku in names:
        sell(rsession, seed_product(rsession, sku=sku), 1, 1_000)

    expected = rsession.scalars(
        text("SELECT sku FROM app.products WHERE sku = ANY(:skus) ORDER BY sku"), {"skus": names}
    ).all()

    assert skus(top(rsession)) == list(expected)


def test_limit_cuts_the_list_and_keeps_the_best_ones(rsession: Session) -> None:
    for units in range(1, 6):
        sell(rsession, seed_product(rsession, sku=f"TOP-L{units}"), units, 1_000)

    assert skus(top(rsession, limit=1)) == ["TOP-L5"]
    assert skus(top(rsession, limit=3)) == ["TOP-L5", "TOP-L4", "TOP-L3"]
    assert len(top(rsession, limit=50)) == 5  # limit=50 con menos de 50 productos


def test_the_use_case_numbers_the_ranks_of_the_database_order(rsession: Session) -> None:
    for units in (1, 3, 2):
        sell(rsession, seed_product(rsession, sku=f"TOP-K{units}"), units, 1_000)
    use_case = GetTopProducts(SqlReportsReadModel(rsession), SqlClock(rsession))

    report = use_case(date(2026, 11, 1), date(2026, 11, 30), limit=2, sort=UNITS)

    assert [(i.rank, i.sku, i.units) for i in report.items] == [(1, "TOP-K3", 3), (2, "TOP-K2", 2)]


# --- datos hostiles (consultas parametrizadas) ------------------------------------------------


HOSTILE = [
    "'; DROP TABLE app.orders; --",
    "Robert'); DELETE FROM app.products; --",
    "%s %(x)s %% {0} {name} :name $1 \\",
    '" OR 1=1 --',
]


@pytest.mark.parametrize("hostile", HOSTILE)
def test_a_hostile_name_or_sku_comes_back_verbatim_and_breaks_nothing(
    rsession: Session, hostile: str
) -> None:
    product_id = seed_product(rsession, sku=f"H-{hostile}"[:60], name=hostile)
    sell(rsession, product_id, 1, 1_000)

    (row,) = top(rsession)
    orders = rsession.scalar(text("SELECT count(*) FROM app.orders"))
    products = rsession.scalar(text("SELECT count(*) FROM app.products"))

    assert row.name == hostile and row.sku == f"H-{hostile}"[:60]
    assert (orders, products) == (1, 1)
