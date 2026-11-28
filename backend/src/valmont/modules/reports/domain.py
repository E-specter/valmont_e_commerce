"""Dominio de reports: períodos, bloques y resultados de solo lectura (SPEC §5)."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum
from uuid import UUID
from zoneinfo import ZoneInfo

LIMA = ZoneInfo("America/Lima")
MIN_DAY = date(2000, 1, 1)
MAX_DAY = date(2100, 12, 31)
MAX_DAYS = 366
DEFAULT_DAYS = 30

# Copia deliberada (modules.md §3): una prueba de contrato la compara con el CHECK de orders.
ORDER_STATUSES: tuple[str, ...] = (
    "pendiente_pago",
    "pagado",
    "en_preparacion",
    "enviado",
    "listo_para_recojo",
    "entregado",
    "cancelado",
    "expirado",
)


class ReportGroup(StrEnum):
    DAY = "day"
    WEEK = "week"
    MONTH = "month"


class TopSort(StrEnum):
    UNITS = "units"
    REVENUE = "revenue"


class InvalidReportPeriod(ValueError):
    """Rango invertido, de más de 366 días o fuera de 2000-2100 (REPORTS-R7)."""


@dataclass(frozen=True)
class ReportPeriod:
    date_from: date
    date_to: date

    def __post_init__(self) -> None:
        if self.date_from < MIN_DAY or self.date_to > MAX_DAY:
            raise InvalidReportPeriod("Las fechas deben estar entre 2000 y 2100.")
        if self.date_from > self.date_to:
            raise InvalidReportPeriod("La fecha final debe ser igual o posterior a la inicial.")
        if self.days > MAX_DAYS:
            raise InvalidReportPeriod("El rango máximo es de 366 días.")

    @property
    def days(self) -> int:
        return (self.date_to - self.date_from).days + 1

    @classmethod
    def resolve(cls, date_from: date | None, date_to: date | None, today: date) -> ReportPeriod:
        end = date_to or today
        start = date_from or end - timedelta(days=DEFAULT_DAYS - 1)
        return cls(start, end)


def today_in_lima(now: datetime) -> date:
    return now.astimezone(LIMA).date()


def bucket_start(day: date, group: ReportGroup) -> date:
    if group is ReportGroup.WEEK:
        return day - timedelta(days=day.weekday())
    if group is ReportGroup.MONTH:
        return day.replace(day=1)
    return day


def bucket_starts(period: ReportPeriod, group: ReportGroup) -> list[date]:
    """Todos los inicios de bloque entre el de `from` y el de `to`, ascendentes."""
    last = bucket_start(period.date_to, group)
    result = [bucket_start(period.date_from, group)]
    while result[-1] < last:
        cur = result[-1]
        if group is ReportGroup.DAY:
            nxt = cur + timedelta(days=1)
        elif group is ReportGroup.WEEK:
            nxt = cur + timedelta(days=7)
        else:
            nxt = date(cur.year + cur.month // 12, cur.month % 12 + 1, 1)
        result.append(nxt)
    return result


@dataclass(frozen=True)
class SalesRow:
    period: date
    orders: int
    refunded_orders: int
    gross: int
    refunded: int


@dataclass(frozen=True)
class SalesPoint:
    period: date
    orders: int
    gross: int
    refunded: int

    @property
    def net(self) -> int:
        return self.gross - self.refunded


@dataclass(frozen=True)
class SalesTotals:
    orders: int
    refunded_orders: int
    gross: int
    refunded: int

    @property
    def net(self) -> int:
        return self.gross - self.refunded


@dataclass(frozen=True)
class SalesReport:
    period: ReportPeriod
    group: ReportGroup
    totals: SalesTotals
    series: list[SalesPoint]


@dataclass(frozen=True)
class TopProductRow:
    product_id: UUID
    sku: str
    name: str
    status: str
    units: int
    revenue: int


@dataclass(frozen=True)
class TopProduct:
    rank: int
    product_id: UUID
    sku: str
    name: str
    status: str
    units: int
    revenue: int


@dataclass(frozen=True)
class TopProductsReport:
    period: ReportPeriod
    sort: TopSort
    items: list[TopProduct]


@dataclass(frozen=True)
class StatusCount:
    status: str
    count: int


@dataclass(frozen=True)
class OrdersByStatusReport:
    period: ReportPeriod
    total: int
    items: list[StatusCount]
