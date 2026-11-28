"""Lectura agregada de reports (SPEC §6, modules.md §3 excepción 8): solo SELECT."""

from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from sqlalchemy import (
    BigInteger,
    Date,
    DateTime,
    Integer,
    Text,
    Uuid,
    case,
    cast,
    column,
    func,
    literal,
    literal_column,
    select,
    table,
    text,
)
from sqlalchemy.orm import Session

from valmont.modules.reports.domain import (
    LIMA,
    ReportGroup,
    ReportPeriod,
    SalesRow,
    TopProductRow,
    TopSort,
)

# Solo las columnas del SPEC §6; sin datos personales (no user_id, deliveries ni notas).
_ORDERS = table(
    "orders",
    column("id", Uuid),
    column("status", Text),
    column("total_amount", BigInteger),
    column("paid_at", DateTime(timezone=True)),
    column("refunded_amount", BigInteger),
    column("created_at", DateTime(timezone=True)),
    column("expires_at", DateTime(timezone=True)),
    schema="app",
)
_LINES = table(
    "order_lines",
    column("order_id", Uuid),
    column("product_id", Uuid),
    column("quantity", Integer),
    column("line_total_amount", BigInteger),
    schema="app",
)
_PRODUCTS = table(
    "products",
    column("id", Uuid),
    column("sku", Text),
    column("name", Text),
    column("status", Text),
    schema="app",
)


def _lima_midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=LIMA).astimezone(UTC)


def _bounds(period: ReportPeriod) -> tuple[datetime, datetime]:
    """[inicio de from en Lima, inicio del día siguiente a to en Lima) en UTC."""
    return _lima_midnight(period.date_from), _lima_midnight(period.date_to + timedelta(days=1))


class SqlClock:
    def __init__(self, session: Session) -> None:
        self._session = session

    def now(self) -> datetime:
        return self._session.execute(select(func.now())).scalar_one()


class SqlReportsReadModel:
    def __init__(self, session: Session) -> None:
        self._session = session

    def _read_only(self) -> None:
        # LOCAL admite ir tras otras sentencias (SqlClock ya pudo abrir la transacción).
        self._session.execute(text("SET LOCAL transaction_read_only = on"))

    def sales(self, period: ReportPeriod, group: ReportGroup) -> list[SalesRow]:
        self._read_only()
        lo, hi = _bounds(period)
        o = _ORDERS.c
        # El grupo es un valor del enumerado, enlazado como parámetro; se agrupa por posición.
        bucket = cast(
            func.date_trunc(literal(group.value), func.timezone("America/Lima", o.paid_at)), Date
        )
        stmt = (
            select(
                bucket.label("period"),
                func.count().label("orders"),
                func.count().filter(o.refunded_amount.is_not(None)).label("refunded_orders"),
                func.sum(o.total_amount).label("gross"),
                func.sum(func.coalesce(o.refunded_amount, 0)).label("refunded"),
            )
            .where(o.paid_at >= lo, o.paid_at < hi)
            .group_by(literal_column("1"))
            .order_by(literal_column("1"))
        )
        return [
            SalesRow(r.period, r.orders, r.refunded_orders, int(r.gross), int(r.refunded))
            for r in self._session.execute(stmt)
        ]

    def top_products(self, period: ReportPeriod, limit: int, sort: TopSort) -> list[TopProductRow]:
        self._read_only()
        lo, hi = _bounds(period)
        o, ln, p = _ORDERS.c, _LINES.c, _PRODUCTS.c
        units = func.sum(ln.quantity)
        revenue = func.sum(ln.line_total_amount)
        by = (
            [units.desc(), revenue.desc()]
            if sort is TopSort.UNITS
            else [revenue.desc(), units.desc()]
        )
        stmt = (
            select(ln.product_id, p.sku, p.name, p.status, units.label("u"), revenue.label("r"))
            .select_from(
                _LINES.join(_ORDERS, o.id == ln.order_id).join(_PRODUCTS, p.id == ln.product_id)
            )
            .where(o.paid_at >= lo, o.paid_at < hi, o.refunded_amount.is_(None))
            .group_by(ln.product_id, p.sku, p.name, p.status)
            .order_by(*by, p.sku.asc(), ln.product_id.asc())
            .limit(limit)
        )
        return [
            TopProductRow(r.product_id, r.sku, r.name, r.status, int(r.u), int(r.r))
            for r in self._session.execute(stmt)
        ]

    def orders_by_status(self, period: ReportPeriod) -> dict[str, int]:
        self._read_only()
        lo, hi = _bounds(period)
        o = _ORDERS.c
        # H-3: vencimiento perezoso (D-017); solo se cuenta, no se escribe.
        effective: Any = case(
            (
                (o.status == "pendiente_pago") & (o.expires_at <= func.now()),
                literal("expirado"),
            ),
            else_=o.status,
        )
        stmt = (
            select(effective.label("status"), func.count())
            .where(o.created_at >= lo, o.created_at < hi)
            .group_by(literal_column("1"))
        )
        return {status: count for status, count in self._session.execute(stmt)}
