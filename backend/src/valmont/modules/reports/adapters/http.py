"""Rutas de reportes de administración (SPEC §7): solo lectura, solo admin, sin caché."""

from collections.abc import Callable, Coroutine
from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field

from valmont.modules.identity.adapters.http import require_admin  # excepción (1) de modules.md §3

# Resumen del panel (T-141): compone casos de uso de orders e inventory, excepción (7).
from valmont.modules.inventory.adapters.wiring import get_stock_reader
from valmont.modules.inventory.application import StockReader
from valmont.modules.inventory.domain import AvailabilityStatus, StockQuery
from valmont.modules.orders.adapters.wiring import get_list_admin_orders
from valmont.modules.orders.application import AdminOrderQuery, ListAdminOrders
from valmont.modules.orders.domain import OrderStatus, format_order_number
from valmont.modules.reports.adapters.persistence import SqlClock, SqlReportsReadModel
from valmont.modules.reports.application import (
    GetOrdersByStatus,
    GetSalesReport,
    GetTopProducts,
)
from valmont.modules.reports.domain import (
    MAX_DAY,
    MIN_DAY,
    InvalidReportPeriod,
    ReportGroup,
    TopSort,
)
from valmont.shared.db import SessionDep
from valmont.shared.errors import ERROR_RESPONSES, AppError
from valmont.shared.money import Money

_NO_STORE = "private, no-store"


class _NoStoreRoute(APIRoute):
    """`Cache-Control: private, no-store` en todo: 200 y errores (los de dependencias y de
    validación incluidos). Un fallo inesperado sube al 500 común."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            try:
                response = await original(request)
            except Exception as exc:
                response = await _error_response(request, exc)
            response.headers["Cache-Control"] = _NO_STORE
            return response

        return handler


async def _error_response(request: Request, exc: Exception) -> Response:
    if isinstance(exc, InvalidReportPeriod):
        exc = AppError(
            "validation_error",
            "Datos de entrada no válidos.",
            422,
            [{"loc": ["query", "to"], "type": "value_error", "msg": str(exc)}],
        )
    for cls in type(exc).__mro__:  # los manejadores de shared/errors.py (AppError, HTTP, 422)
        if handler := request.app.exception_handlers.get(cls):
            return await handler(request, exc)
    raise exc  # 500 común de shared/logs.py (mismo cuerpo que el resto de la API)


router = APIRouter(prefix="/api/v1/reports", tags=["reports"], route_class=_NoStoreRoute)
_ERRORS = {s: ERROR_RESPONSES[s] for s in (401, 403, 422, 503)}

OrderStatusName = Literal[
    "pendiente_pago",
    "pagado",
    "en_preparacion",
    "enviado",
    "listo_para_recojo",
    "entregado",
    "cancelado",
    "expirado",
]


class _Out(BaseModel):
    model_config = ConfigDict(
        populate_by_name=True, json_schema_serialization_defaults_required=True
    )


# --- Salida (SPEC §7) ---


class SalesPointOut(BaseModel):
    period: date
    orders: int = Field(ge=0)
    gross: Money
    refunded: Money
    net: Money


class SalesTotalsOut(BaseModel):
    orders: int = Field(ge=0)
    refunded_orders: int = Field(ge=0)
    gross: Money
    refunded: Money
    net: Money


class SalesReportOut(_Out):
    date_from: date = Field(alias="from")
    date_to: date = Field(alias="to")
    group: ReportGroup
    timezone: Literal["America/Lima"] = "America/Lima"
    totals: SalesTotalsOut
    series: list[SalesPointOut]


class TopProductOut(BaseModel):
    rank: int = Field(ge=1)
    product_id: UUID
    sku: str
    name: str
    status: Literal["published", "draft"]
    units: int = Field(ge=0)
    revenue: Money


class TopProductsOut(_Out):
    date_from: date = Field(alias="from")
    date_to: date = Field(alias="to")
    sort: TopSort
    items: list[TopProductOut]


class StatusCountOut(BaseModel):
    status: OrderStatusName
    count: int = Field(ge=0)


class OrdersByStatusOut(_Out):
    date_from: date = Field(alias="from")
    date_to: date = Field(alias="to")
    total: int = Field(ge=0)
    items: list[StatusCountOut]


class DashboardOrderOut(BaseModel):
    """Solo lo que pinta el panel (minimización, SPEC §13): sin cliente ni dirección."""

    id: UUID
    number: str
    status: OrderStatusName
    total: Money
    recipient_name: str
    created_at: datetime


class DashboardStockOut(BaseModel):
    product_id: UUID
    name: str
    available: int


class DashboardSalesOut(_Out):
    date_from: date = Field(alias="from")
    date_to: date = Field(alias="to")
    net: Money
    orders: int = Field(ge=0)


class DashboardOut(BaseModel):
    to_prepare: int = Field(ge=0)
    pending_payment: int = Field(ge=0)
    low_stock: int = Field(ge=0)
    out_of_stock: int = Field(ge=0)
    orders_to_prepare: list[DashboardOrderOut]
    low_stock_items: list[DashboardStockOut]
    sales: DashboardSalesOut


# --- Proveedores ---


def get_get_sales_report(session: SessionDep) -> GetSalesReport:
    return GetSalesReport(SqlReportsReadModel(session), SqlClock(session))


def get_get_top_products(session: SessionDep) -> GetTopProducts:
    return GetTopProducts(SqlReportsReadModel(session), SqlClock(session))


def get_get_orders_by_status(session: SessionDep) -> GetOrdersByStatus:
    return GetOrdersByStatus(SqlReportsReadModel(session), SqlClock(session))


DateFrom = Annotated[date | None, Query(alias="from", ge=MIN_DAY, le=MAX_DAY)]
DateTo = Annotated[date | None, Query(alias="to", ge=MIN_DAY, le=MAX_DAY)]


def _money(amount: int) -> Money:
    return Money(amount=amount)


# --- Rutas ---


@router.get(
    "/sales",
    response_model=SalesReportOut,
    responses=_ERRORS,
    dependencies=[Depends(require_admin)],
)
def sales(
    use_case: Annotated[GetSalesReport, Depends(get_get_sales_report)],
    date_from: DateFrom = None,
    date_to: DateTo = None,
    group: Annotated[ReportGroup, Query()] = ReportGroup.DAY,
) -> SalesReportOut:
    r = use_case(date_from, date_to, group)
    t = r.totals
    return SalesReportOut(
        date_from=r.period.date_from,
        date_to=r.period.date_to,
        group=r.group,
        totals=SalesTotalsOut(
            orders=t.orders,
            refunded_orders=t.refunded_orders,
            gross=_money(t.gross),
            refunded=_money(t.refunded),
            net=_money(t.net),
        ),
        series=[
            SalesPointOut(
                period=p.period,
                orders=p.orders,
                gross=_money(p.gross),
                refunded=_money(p.refunded),
                net=_money(p.net),
            )
            for p in r.series
        ],
    )


@router.get(
    "/top-products",
    response_model=TopProductsOut,
    responses=_ERRORS,
    dependencies=[Depends(require_admin)],
)
def top_products(
    use_case: Annotated[GetTopProducts, Depends(get_get_top_products)],
    date_from: DateFrom = None,
    date_to: DateTo = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
    sort: Annotated[TopSort, Query()] = TopSort.UNITS,
) -> TopProductsOut:
    r = use_case(date_from, date_to, limit, sort)
    return TopProductsOut(
        date_from=r.period.date_from,
        date_to=r.period.date_to,
        sort=r.sort,
        items=[
            TopProductOut(
                rank=i.rank,
                product_id=i.product_id,
                sku=i.sku,
                name=i.name,
                status=i.status,  # type: ignore[arg-type]  # 'published' | 'draft' (read model)
                units=i.units,
                revenue=_money(i.revenue),
            )
            for i in r.items
        ],
    )


@router.get(
    "/orders-by-status",
    response_model=OrdersByStatusOut,
    responses=_ERRORS,
    dependencies=[Depends(require_admin)],
)
def orders_by_status(
    use_case: Annotated[GetOrdersByStatus, Depends(get_get_orders_by_status)],
    date_from: DateFrom = None,
    date_to: DateTo = None,
) -> OrdersByStatusOut:
    r = use_case(date_from, date_to)
    return OrdersByStatusOut(
        date_from=r.period.date_from,
        date_to=r.period.date_to,
        total=r.total,
        items=[StatusCountOut(status=i.status, count=i.count) for i in r.items],  # type: ignore[arg-type]
    )


# Filas de las tablas del panel (VIEWS §12, `bo/02-panel`).
DASHBOARD_ORDER_ROWS = 5
DASHBOARD_STOCK_ROWS = 4


@router.get(
    "/dashboard",
    response_model=DashboardOut,
    responses={s: ERROR_RESPONSES[s] for s in (401, 403, 503)},
    dependencies=[Depends(require_admin)],
)
def dashboard(
    orders: Annotated[ListAdminOrders, Depends(get_list_admin_orders)],
    stock: Annotated[StockReader, Depends(get_stock_reader)],
    sales_report: Annotated[GetSalesReport, Depends(get_get_sales_report)],
) -> DashboardOut:
    """Resumen del panel en una llamada y una transacción (T-141, D-073): las mismas cifras que
    los listados de pedidos, stock y ventas. Si algo falla, falla todo (error común)."""

    paid = orders(AdminOrderQuery(OrderStatus.PAID, None, None, None, 1, DASHBOARD_ORDER_ROWS))
    pending = orders(AdminOrderQuery(OrderStatus.PENDING_PAYMENT, None, None, None, 1, 1))
    low = stock.list_all(StockQuery(None, AvailabilityStatus.LOW_STOCK, 1, DASHBOARD_STOCK_ROWS))
    out = stock.list_all(StockQuery(None, AvailabilityStatus.OUT_OF_STOCK, 1, 1))
    report = sales_report(None, None, ReportGroup.MONTH)  # sin fechas: últimos 30 días (D-R5)
    return DashboardOut(
        to_prepare=paid.total,
        pending_payment=pending.total,
        low_stock=low.total,
        out_of_stock=out.total,
        orders_to_prepare=[
            DashboardOrderOut(
                id=o.id,
                number=format_order_number(o.number),
                status=o.status,
                total=_money(o.total_amount),
                recipient_name=o.recipient_name,
                created_at=o.created_at,
            )
            for o in paid.items
        ],
        low_stock_items=[
            DashboardStockOut(product_id=i.product_id, name=i.name, available=i.available)
            for i in low.items
        ],
        sales=DashboardSalesOut(
            date_from=report.period.date_from,
            date_to=report.period.date_to,
            net=_money(report.totals.net),
            orders=report.totals.orders,
        ),
    )
