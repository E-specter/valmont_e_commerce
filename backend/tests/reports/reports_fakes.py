"""Puertos falsos de reports (T-161): un `ReportsReadModel` que registra las llamadas y un `Clock`
fijo. Sin BD ni red."""

from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from uuid import UUID

from valmont.modules.reports.domain import (
    ReportGroup,
    ReportPeriod,
    SalesRow,
    TopProductRow,
    TopSort,
)

# Rangos y relojes usados por varias pruebas.
NOW = datetime(2026, 11, 28, 15, 0, tzinfo=UTC)  # 10:00 en Lima, 28/11/2026
TODAY = date(2026, 11, 28)


class FixedClock:
    def __init__(self, now: datetime = NOW) -> None:
        self._now = now

    def now(self) -> datetime:
        return self._now


@dataclass
class FakeReadModel:
    """Entrega lo que se le configura y anota con qué se le llamó."""

    sales_rows: list[SalesRow] = field(default_factory=list)
    top_rows: list[TopProductRow] = field(default_factory=list)
    status_counts: dict[str, int] = field(default_factory=dict)
    sales_calls: list[tuple[ReportPeriod, ReportGroup]] = field(default_factory=list)
    top_calls: list[tuple[ReportPeriod, int, TopSort]] = field(default_factory=list)
    status_calls: list[ReportPeriod] = field(default_factory=list)

    def sales(self, period: ReportPeriod, group: ReportGroup) -> list[SalesRow]:
        self.sales_calls.append((period, group))
        return list(self.sales_rows)

    def top_products(self, period: ReportPeriod, limit: int, sort: TopSort) -> list[TopProductRow]:
        self.top_calls.append((period, limit, sort))
        return list(self.top_rows)

    def orders_by_status(self, period: ReportPeriod) -> dict[str, int]:
        self.status_calls.append(period)
        return dict(self.status_counts)

    @property
    def calls(self) -> int:
        return len(self.sales_calls) + len(self.top_calls) + len(self.status_calls)


def sales_row(
    day: date,
    orders: int = 1,
    gross: int = 100_00,
    refunded: int = 0,
    refunded_orders: int | None = None,
) -> SalesRow:
    if refunded_orders is None:
        refunded_orders = 1 if refunded else 0
    return SalesRow(
        period=day,
        orders=orders,
        refunded_orders=refunded_orders,
        gross=gross,
        refunded=refunded,
    )


def pid(n: int) -> UUID:
    return UUID(int=n)


def top_row(
    n: int,
    sku: str | None = None,
    units: int = 1,
    revenue: int = 100_00,
    status: str = "published",
) -> TopProductRow:
    return TopProductRow(
        product_id=pid(n),
        sku=sku or f"VAL-{n:03d}",
        name=f"Reloj {n}",
        status=status,
        units=units,
        revenue=revenue,
    )


def r8_order(rows: list[TopProductRow], sort: TopSort) -> list[TopProductRow]:
    """El orden de SPEC R8 que el puerto real (T-162) debe entregar; sirve de referencia."""
    if sort is TopSort.UNITS:
        return sorted(rows, key=lambda r: (-r.units, -r.revenue, r.sku, r.product_id))
    return sorted(rows, key=lambda r: (-r.revenue, -r.units, r.sku, r.product_id))
