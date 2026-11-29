"""Herramientas de lectura del asistente (SPEC assistant R2, R5, §5.5): componen los casos de uso
de catalog, orders y wishlist sin SQL propio. El `user_id` sale solo de `ctx` (R1)."""

import json
import logging
from collections.abc import Callable, Mapping
from contextlib import AbstractContextManager
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from sqlalchemy.orm import Session

from valmont.modules.assistant.adapters.clock import _LIMA
from valmont.modules.assistant.application import CareGuide
from valmont.modules.assistant.domain import (
    MAX_BUDGET_CENTS,
    TOOLS,
    AssistantContext,
    ToolResult,
    clean_untrusted_text,
    format_pen,
    valid_order_number,
    valid_slug,
    validate_tool_args,
)
from valmont.modules.catalog.application import (
    AttributeRepository,
    CategoryRepository,
    ProductRepository,
)
from valmont.modules.catalog.domain import (
    AttributeKind,
    AvailabilityStatus,
    ProductQuery,
    ProductSort,
    ProductSummary,
)
from valmont.modules.orders.application import GetMyOrder, ListMyOrders
from valmont.modules.orders.domain import OrderNotFound, OrderStatus, format_order_number
from valmont.modules.wishlist.application import GetWishlist
from valmont.modules.wishlist.domain import WishlistItemStatus

logger = logging.getLogger("valmont.assistant")

MAX_RESULT_BYTES = 6000  # R8: resultado de herramienta ≤ 6 KB
RECENT_ORDERS = 50  # E-A3: `get_my_order` busca entre los 50 más recientes del usuario
_NOT_FOUND = "not_found"
_BAD_ARGS = "invalid_arguments"
_FAILED = "tool_error"
_UNAVAILABLE = "tool_not_available"
_NEEDS_USER = frozenset({"list_my_orders", "get_my_order", "list_my_wishlist"})


@dataclass(frozen=True)
class Builders:
    product_repository: Callable[[Session], ProductRepository]
    category_repository: Callable[[Session], CategoryRepository]
    attribute_repository: Callable[[Session], AttributeRepository]
    list_my_orders: Callable[[Session], ListMyOrders]
    get_my_order: Callable[[Session], GetMyOrder]
    get_wishlist: Callable[[Session], GetWishlist]


def _error(code: str) -> ToolResult:
    return ToolResult({"error": code}, is_error=True)


def _t(value: str, max_len: int) -> str:
    return clean_untrusted_text(value, max_len)


def _lima_day(moment: Any) -> str:
    return moment.astimezone(_LIMA).date().isoformat()


def _availability(status: str, lead_time_days: int | None) -> dict[str, object]:
    out: dict[str, object] = {"status": status}
    if lead_time_days is not None:
        out["lead_time_days"] = lead_time_days
    return out


def _number(d: Decimal) -> int | float:
    return int(d) if d == d.to_integral_value() else float(d)


def _product(item: ProductSummary) -> tuple[dict[str, object], set[str]]:
    """Campos de `search_products` (§5.5) y los importes que expone."""
    p, pricing = item.product, item.pricing
    price = format_pen(pricing.price)
    amounts = {price}
    out: dict[str, object] = {
        "slug": p.slug,
        "name": _t(p.name, 120),
        "category": _t(item.category.name, 60),
        "price_text": price,
    }
    if pricing.discount_amount > 0:
        original = format_pen(pricing.list_price)
        out["original_price_text"] = original
        amounts.add(original)
    if item.movement:
        out["movement"] = _t(item.movement.label, 60)
    if item.case_material:
        out["case_material"] = _t(item.case_material.label, 60)
    if p.case_diameter_mm is not None:
        out["case_diameter_mm"] = _number(p.case_diameter_mm)
    if p.water_resistance_m is not None:
        out["water_resistance_m"] = p.water_resistance_m
    out["availability"] = _availability(
        item.availability.status.value, item.availability.lead_time_days
    )
    return out, amounts


def _fit(content: dict[str, object]) -> dict[str, object]:
    """≤ 6 KB: quita elementos del final de la lista más larga y marca `truncated`."""

    def size() -> int:
        return len(json.dumps(content, ensure_ascii=False).encode())

    while size() > MAX_RESULT_BYTES:
        lists = [v for v in content.values() if isinstance(v, list) and v]
        if not lists:
            break
        max(lists, key=len).pop()
        content["truncated"] = True
    return content


class ReadToolExecutor:
    """`ToolExecutor`: valida (R2), autoriza por modo y por `ctx`, y abre una sesión por llamada."""

    def __init__(
        self,
        session_factory: Callable[[], AbstractContextManager[Session]],
        builders: Builders,
        care: CareGuide,
    ) -> None:
        self._session_factory = session_factory
        self._builders = builders
        self._care = care

    def run(self, name: str, args: Mapping[str, object], ctx: AssistantContext) -> ToolResult:
        spec = TOOLS.get(name)
        if spec is None or ctx.mode not in spec.modes:
            return _error(_UNAVAILABLE)
        if name in _NEEDS_USER and ctx.user_id is None:  # R1/R18: sin sesión no hay datos propios
            return _error(_UNAVAILABLE)
        if not validate_tool_args(spec, dict(args)):
            return _error(_BAD_ARGS)
        handler: Callable[[Mapping[str, Any], AssistantContext], ToolResult] = getattr(
            self, f"_{name}"
        )
        try:
            result = handler(args, ctx)
        except Exception as exc:  # el detalle no sale: puede reflejar datos (R15)
            logger.warning("assistant tool failed: %s %s", name, type(exc).__name__)
            return _error(_FAILED)
        if result.is_error:
            return result
        return ToolResult(
            _fit(dict(result.content)),
            slugs=result.slugs,
            order_numbers=result.order_numbers,
            amounts=result.amounts,
        )

    # -- catálogo (público) ----------------------------------------------------

    def _search_products(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        query = _t(args["query"], 100) if "query" in args else ""
        sort = ProductSort(args["sort"]) if "sort" in args else None
        if sort is ProductSort.RELEVANCE and not query:
            sort = None
        limit = args.get("limit", 5)
        q = ProductQuery(
            q=query or None,
            category=args.get("category"),
            movement=args.get("movement"),
            case_material=args.get("case_material"),
            diameter_min=Decimal(args["diameter_min_mm"]) if "diameter_min_mm" in args else None,
            diameter_max=Decimal(args["diameter_max_mm"]) if "diameter_max_mm" in args else None,
            price_min=min(args["price_min_pen"] * 100, MAX_BUDGET_CENTS)
            if "price_min_pen" in args
            else None,
            price_max=min(args["price_max_pen"] * 100, MAX_BUDGET_CENTS)
            if "price_max_pen" in args
            else None,
            available=args.get("available_only", True),
            sort=sort,
            page=1,
            page_size=limit,
        )
        with self._session_factory() as session:
            page = self._builders.product_repository(session).list_published(q)
        products: list[dict[str, object]] = []
        slugs: set[str] = set()
        amounts: set[str] = set()
        for item in page.items[:limit]:
            data, amt = _product(item)
            products.append(data)
            slugs.add(item.product.slug)
            amounts |= amt
        return ToolResult(
            {"products": products}, slugs=frozenset(slugs), amounts=frozenset(amounts)
        )

    def _get_product_details(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        with self._session_factory() as session:
            item = self._builders.product_repository(session).get_published(args["slug"])
        if item is None:
            return _error(_NOT_FOUND)
        data, amounts = _product(item)
        data["description"] = clean_untrusted_text(
            item.product.description, 600, keep_newlines=True
        )
        data["specs"] = [
            {"label": _t(s.label, 80), "value": _t(s.value, 80)} for s in item.product.specs[:12]
        ]
        return ToolResult(
            {"product": data}, slugs=frozenset({item.product.slug}), amounts=frozenset(amounts)
        )

    def _get_catalog_filters(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        with self._session_factory() as session:
            categories = self._builders.category_repository(session).list_active()
            attrs = self._builders.attribute_repository(session)
            movements = attrs.list_active(AttributeKind.MOVEMENT)
            materials = attrs.list_active(AttributeKind.CASE_MATERIAL)
        return ToolResult(
            {
                "categories": [{"slug": c.slug, "name": _t(c.name, 60)} for c in categories],
                "movements": [{"code": m.code, "label": _t(m.label, 60)} for m in movements],
                "case_materials": [{"code": m.code, "label": _t(m.label, 60)} for m in materials],
            }
        )

    # -- pedidos del propio usuario (R1) ---------------------------------------

    def _list_my_orders(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        limit = args.get("limit", 5)
        statuses = frozenset(OrderStatus(s) for s in args.get("status", ())) or None
        with self._session_factory() as session:
            page = self._builders.list_my_orders(session)(
                ctx.user_id, statuses=statuses, page=1, page_size=limit
            )
        orders: list[dict[str, object]] = []
        numbers: set[str] = set()
        amounts: set[str] = set()
        for o in page.items[:limit]:
            number, total = format_order_number(o.number), format_pen(o.total_amount)
            row: dict[str, object] = {
                "number": number,
                "status": o.status.value,
                "total_text": total,
                "item_count": o.item_count,
                "created_on": _lima_day(o.created_at),
            }
            if o.estimated_delivery_on:
                row["estimated_delivery_on"] = o.estimated_delivery_on.isoformat()
            orders.append(row)
            numbers.add(number)
            amounts.add(total)
        return ToolResult(
            {"orders": orders}, order_numbers=frozenset(numbers), amounts=frozenset(amounts)
        )

    def _get_my_order(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        number = args["number"]
        if not valid_order_number(number):
            return _error(_BAD_ARGS)
        wanted = int(number[4:])
        with self._session_factory() as session:
            recent = self._builders.list_my_orders(session)(
                ctx.user_id, statuses=None, page=1, page_size=RECENT_ORDERS
            )
            summary = next((o for o in recent.items if o.number == wanted), None)
            if summary is None:
                return _error(_NOT_FOUND)
            try:
                order = self._builders.get_my_order(session)(ctx.user_id, summary.id)
            except OrderNotFound:
                return _error(_NOT_FOUND)
        amounts: set[str] = set()

        def money(cents: int) -> str:
            text = format_pen(cents)
            amounts.add(text)
            return text

        delivery = order.delivery
        d: dict[str, object] = {"method": delivery.delivery_method.value}
        for field in ("department", "province", "district"):
            if value := getattr(delivery, field):
                d[field] = _t(value, 80)
        if carrier := getattr(delivery, "carrier", None):
            d["carrier"] = _t(carrier, 60)
        if tracking := getattr(delivery, "tracking_code", None):
            d["tracking_code"] = _t(tracking, 60)
        if shipped := getattr(delivery, "shipped_at", None):
            d["shipped_on"] = _lima_day(shipped)
        lines = [
            {
                "name": _t(line.name, 120),
                "quantity": line.quantity,
                "unit_price_text": money(line.unit_price),
                "line_total_text": money(line.line_total),
                "fulfillment": line.fulfillment.value,
                **({"lead_time_days": line.lead_time_days} if line.lead_time_days else {}),
            }
            for line in order.lines
        ]
        content: dict[str, object] = {
            "number": number,
            "status": order.status.value,
            "status_changes": [
                {"status": c.to_status.value, "on": _lima_day(c.at)}
                for c in list(order.history)[-10:]
            ],
            "lines": lines,
            "subtotal_text": money(order.subtotal_amount),
            "shipping_text": money(order.shipping_amount),
            "total_text": money(order.total_amount),
            "delivery": d,
        }
        if order.paid_at:
            content["paid_on"] = _lima_day(order.paid_at)
        if order.refunded_amount is not None:
            content["refunded_text"] = money(order.refunded_amount)
        return ToolResult(content, order_numbers=frozenset({number}), amounts=frozenset(amounts))

    # -- lista de deseos del propio usuario (E-A6) -----------------------------

    def _list_my_wishlist(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        limit = args.get("limit", 10)
        with self._session_factory() as session:
            view = self._builders.get_wishlist(session)(ctx.user_id)
        items: list[dict[str, object]] = []
        slugs: set[str] = set()
        amounts: set[str] = set()
        for it in view.items:
            if len(items) >= limit:
                break
            if not valid_slug(it.slug):
                continue
            row: dict[str, object] = {"slug": it.slug, "name": _t(it.name, 120)}
            available = it.status is WishlistItemStatus.AVAILABLE and it.unit_price is not None
            row["available"] = available
            if available:
                price = format_pen(it.unit_price or 0)
                row["price_text"] = price
                row["availability"] = _availability(
                    it.availability_status or AvailabilityStatus.OUT_OF_STOCK.value,
                    it.lead_time_days,
                )
                amounts.add(price)
            items.append(row)
            slugs.add(it.slug)
        return ToolResult({"items": items}, slugs=frozenset(slugs), amounts=frozenset(amounts))

    # -- guía de cuidado (R17) -------------------------------------------------

    def _get_care_guide(self, args: Mapping[str, Any], ctx: AssistantContext) -> ToolResult:
        topic = args.get("topic")
        if topic is None:
            return ToolResult(
                {
                    "available": self._care.available,
                    "topics": [
                        {"key": t.key, "title": _t(t.title, 60)} for t in self._care.topics()
                    ],
                }
            )
        section = self._care.section(topic)
        source = self._care.source()
        if section is None or source is None:
            return ToolResult({"found": False})
        return ToolResult(
            {
                "found": True,
                "topic": {
                    "key": section.key,
                    "title": _t(section.title, 60),
                    "body": clean_untrusted_text(section.body, 1500, keep_newlines=True),
                },
                "source": {"version": _t(source[0], 32), "reviewed_on": source[1]},
            }
        )
