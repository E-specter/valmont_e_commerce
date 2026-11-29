"""Contenido del modo degradado sin modelo (SPEC assistant R9): sin SQL propio."""

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import replace
from decimal import Decimal

from sqlalchemy.orm import Session

from valmont.modules.assistant.adapters.cards import card_from_summary
from valmont.modules.assistant.adapters.clock import SystemClock
from valmont.modules.assistant.adapters.tools import Builders
from valmont.modules.assistant.application import DegradedContent
from valmont.modules.assistant.domain import (
    MAX_BUDGET_CENTS,
    ORDER_STATUS_LABELS,
    AssistantContext,
    Mode,
    TasteBook,
    TasteKey,
    clean_untrusted_text,
    format_pen,
)
from valmont.modules.catalog.domain import ProductQuery
from valmont.modules.orders.domain import format_order_number

_CARDS = 3
_POOL = 20  # candidatos que se ordenan por coincidencias con los gustos
_FOUND = "Estos relojes del catálogo pueden interesarte."
_REASON = "Coincide con tus gustos."
_NO_ORDERS = "Aún no tienes pedidos."


def _int(value: object) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _cap(value: object) -> int | None:
    n = _int(value)
    return None if n is None else min(n, MAX_BUDGET_CENTS)


class SqlFallbackReader:
    """`FallbackReader`: una sesión corta por lectura, solo casos de uso de otros módulos."""

    def __init__(
        self,
        session_factory: Callable[[], AbstractContextManager[Session]],
        builders: Builders,
    ) -> None:
        self._session_factory = session_factory
        self._builders = builders

    def find(
        self, mode: Mode, ctx: AssistantContext, book: TasteBook, text: str | None
    ) -> DegradedContent:
        if mode is Mode.ORDER:
            return self._orders(ctx)
        return self._products(mode, book, text)

    def _products(self, mode: Mode, book: TasteBook, text: str | None) -> DegradedContent:
        now = SystemClock().now()
        if mode is Mode.PRODUCT:
            q = ProductQuery(
                q=clean_untrusted_text(text or "", 100) or None, available=True, page_size=_CARDS
            )
        else:  # recommendations: filtros SQL con los gustos vigentes (R19)
            vals = {t.key: t.value for t in book.active(now).tastes if t.value is not None}
            bmin, bmax = _cap(vals.get(TasteKey.BUDGET_MIN)), _cap(vals.get(TasteKey.BUDGET_MAX))
            dmin = _int(vals.get(TasteKey.CASE_DIAMETER_MM_MIN))
            dmax = _int(vals.get(TasteKey.CASE_DIAMETER_MM_MAX))
            q = ProductQuery(
                price_min=bmin,
                price_max=bmax,
                diameter_min=Decimal(dmin) if dmin is not None else None,
                diameter_max=Decimal(dmax) if dmax is not None else None,
                available=True,
                page_size=_POOL,
            )
        with self._session_factory() as session:
            items = self._builders.product_repository(session).list_published(q).items
        cards = [card_from_summary(i, "", book, now) for i in items]
        if mode is Mode.RECOMMENDATIONS:
            cards.sort(
                key=lambda c: len(c.matches), reverse=True
            )  # estable: los más recientes primero
            cards = [replace(c, reason=_REASON) if c.matches else c for c in cards]
        top = tuple(cards[:_CARDS])
        return DegradedContent(_FOUND if top else "", top, ())

    def _orders(self, ctx: AssistantContext) -> DegradedContent:
        with self._session_factory() as session:
            page = self._builders.list_my_orders(session)(
                ctx.user_id, statuses=None, page=1, page_size=_CARDS
            )
        lines = [
            f"{format_order_number(o.number)} · "
            f"{ORDER_STATUS_LABELS.get(o.status.value, o.status.value)} · "
            f"{format_pen(o.total_amount)}"
            for o in page.items[:_CARDS]
        ]
        return DegradedContent("\n".join(lines) if lines else _NO_ORDERS, (), ())
