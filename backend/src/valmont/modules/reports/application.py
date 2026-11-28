"""Casos de uso de reports: solo lectura (SPEC §3). Sin transacciones ni escrituras."""

from dataclasses import astuple
from datetime import date, datetime
from typing import Protocol

from valmont.modules.reports.domain import (
    ORDER_STATUSES,
    OrdersByStatusReport,
    ReportGroup,
    ReportPeriod,
    SalesPoint,
    SalesReport,
    SalesRow,
    SalesTotals,
    StatusCount,
    TopProduct,
    TopProductRow,
    TopProductsReport,
    TopSort,
    bucket_starts,
    today_in_lima,
)


class Clock(Protocol):
    def now(self) -> datetime:
        """Hora de la BD (UTC con zona)."""
        ...


class ReportsReadModel(Protocol):
    def sales(self, period: ReportPeriod, group: ReportGroup) -> list[SalesRow]:
        """Solo bloques con ventas; el dominio completa los vacíos."""
        ...

    def top_products(self, period: ReportPeriod, limit: int, sort: TopSort) -> list[TopProductRow]:
        """Ya ordenado (SPEC R8) y limitado."""
        ...

    def orders_by_status(self, period: ReportPeriod) -> dict[str, int]:
        """Los estados sin pedidos pueden faltar."""
        ...


def _period(clock: Clock, date_from: date | None, date_to: date | None) -> ReportPeriod:
    return ReportPeriod.resolve(date_from, date_to, today_in_lima(clock.now()))


class GetSalesReport:
    def __init__(self, read_model: ReportsReadModel, clock: Clock) -> None:
        self._read_model = read_model
        self._clock = clock

    def __call__(
        self,
        date_from: date | None,
        date_to: date | None,
        group: ReportGroup = ReportGroup.DAY,
    ) -> SalesReport:
        period = _period(self._clock, date_from, date_to)
        rows = {r.period: r for r in self._read_model.sales(period, group)}
        starts = bucket_starts(period, group)
        if extra := rows.keys() - set(starts):
            raise ValueError(f"El read model devolvio {len(extra)} filas fuera de bloque")
        series: list[SalesPoint] = []
        refunded_orders = 0
        for start in starts:
            row = rows.get(start)
            if row is None:
                series.append(SalesPoint(start, 0, 0, 0))
                continue
            refunded_orders += row.refunded_orders
            series.append(SalesPoint(start, row.orders, row.gross, row.refunded))
        totals = SalesTotals(
            orders=sum(p.orders for p in series),
            refunded_orders=refunded_orders,
            gross=sum(p.gross for p in series),
            refunded=sum(p.refunded for p in series),
        )
        return SalesReport(period, group, totals, series)


class GetTopProducts:
    def __init__(self, read_model: ReportsReadModel, clock: Clock) -> None:
        self._read_model = read_model
        self._clock = clock

    def __call__(
        self,
        date_from: date | None,
        date_to: date | None,
        limit: int = 10,
        sort: TopSort = TopSort.UNITS,
    ) -> TopProductsReport:
        if not 1 <= limit <= 50:
            raise ValueError("limit fuera de 1-50")
        period = _period(self._clock, date_from, date_to)
        rows = self._read_model.top_products(period, limit, sort)[:limit]
        items = [TopProduct(i, *astuple(r)) for i, r in enumerate(rows, start=1)]
        return TopProductsReport(period, sort, items)


class GetOrdersByStatus:
    def __init__(self, read_model: ReportsReadModel, clock: Clock) -> None:
        self._read_model = read_model
        self._clock = clock

    def __call__(self, date_from: date | None, date_to: date | None) -> OrdersByStatusReport:
        period = _period(self._clock, date_from, date_to)
        counts = self._read_model.orders_by_status(period)
        items = [StatusCount(s, counts.get(s, 0)) for s in ORDER_STATUSES]
        return OrdersByStatusReport(period, sum(i.count for i in items), items)
