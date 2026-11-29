"""Cableado del asistente (T-185): una sola instancia por proceso del modelo, los límites, el
circuito y los casos de uso. La crea la primera solicitud o `open_runtime()` al arrancar, y la
cierra `close_runtime()` al apagar (el cliente `httpx` del proveedor)."""

import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from sqlalchemy.orm import Session

from valmont.modules.assistant.adapters.cards import SqlCardReader
from valmont.modules.assistant.adapters.care_guide import FileCareGuide
from valmont.modules.assistant.adapters.clock import SystemClock
from valmont.modules.assistant.adapters.fallback import SqlFallbackReader
from valmont.modules.assistant.adapters.limits import get_limits
from valmont.modules.assistant.adapters.model_factory import get_language_model
from valmont.modules.assistant.adapters.persistence import (
    SqlBudget,
    SqlConversationStore,
    SqlNoticeStore,
    SqlTasteStore,
)
from valmont.modules.assistant.adapters.tools import Builders, ReadToolExecutor
from valmont.modules.assistant.application import (
    AnswerMessage,
    AssistantSettings,
    LanguageModel,
    MemoryService,
)
from valmont.modules.assistant.domain import CatalogCodes, TasteKey
from valmont.modules.catalog.adapters.wiring import (
    build_attribute_repository,
    build_category_repository,
    build_product_repository,
)
from valmont.modules.catalog.domain import AttributeKind
from valmont.modules.orders.adapters.wiring import build_get_my_order, build_list_my_orders
from valmont.modules.wishlist.adapters.wiring import build_get_wishlist
from valmont.shared.config import get_settings
from valmont.shared.db import get_engine


def _plain_session() -> Session:
    """Para los almacenes: cada operación abre y cierra su propia sesión y su `begin()`."""
    return Session(get_engine())


@contextmanager
def _transaction() -> Iterator[Session]:
    """Para herramientas, tarjetas y degradado: una transacción corta por llamada, para que
    persista la expiración que hace `ListMyOrders`. Nunca está abierta mientras espera el modelo."""
    with Session(get_engine()) as session, session.begin():
        yield session


class _CatalogCodes:
    """Códigos activos de movimientos y materiales, leídos del catálogo en cada uso (M1)."""

    def codes(self) -> CatalogCodes:
        with _transaction() as session:
            attrs = build_attribute_repository(session)
            return {
                TasteKey.MOVEMENTS: frozenset(
                    a.code for a in attrs.list_active(AttributeKind.MOVEMENT)
                ),
                TasteKey.MATERIALS: frozenset(
                    a.code for a in attrs.list_active(AttributeKind.CASE_MATERIAL)
                ),
            }


@dataclass(frozen=True)
class _Runtime:
    model: LanguageModel | None
    answer: AnswerMessage
    memory: MemoryService


_lock = threading.Lock()
_runtime: _Runtime | None = None


def _build() -> _Runtime:
    settings = get_settings()
    model = get_language_model(settings)  # `fake` con ENVIRONMENT=prod lanza aquí (R13)
    clock = SystemClock()
    limiter, circuit = get_limits(settings)
    builders = Builders(
        product_repository=build_product_repository,
        category_repository=build_category_repository,
        attribute_repository=build_attribute_repository,
        list_my_orders=build_list_my_orders,
        get_my_order=build_get_my_order,
        get_wishlist=build_get_wishlist,
    )
    care = FileCareGuide()
    cards = SqlCardReader(_transaction, builders)
    tastes = SqlTasteStore(_plain_session)
    conversations = SqlConversationStore(_plain_session)
    notices = SqlNoticeStore(_plain_session)
    enabled = model is not None
    answer = AnswerMessage(
        model=model,
        tools=ReadToolExecutor(_transaction, builders, care),
        cards=cards,
        tastes=tastes,
        conversations=conversations,
        notices=notices,
        care=care,
        fallback=SqlFallbackReader(_transaction, builders),
        limiter=limiter,
        budget=SqlBudget(_plain_session, settings.assistant_daily_budget_usd, clock),
        circuit=circuit,
        clock=clock,
        settings=AssistantSettings(max_tokens=settings.assistant_max_tokens, enabled=enabled),
        catalog_codes=_CatalogCodes(),
    )
    memory = MemoryService(
        tastes=tastes,
        conversations=conversations,
        notices=notices,
        care=care,
        cards=cards,
        clock=clock,
        enabled=enabled,
        catalog_codes=_CatalogCodes(),
    )
    return _Runtime(model, answer, memory)


def open_runtime() -> None:
    """Idempotente: crea la instancia del proceso (el `lifespan` la llama al arrancar)."""
    global _runtime
    with _lock:
        if _runtime is None:
            _runtime = _build()


def close_runtime() -> None:
    """Cierra el cliente del proveedor (`OpenRouterModel.close`) y olvida la instancia."""
    global _runtime
    with _lock:
        runtime, _runtime = _runtime, None
    close = getattr(runtime.model, "close", None) if runtime else None
    if close is not None:
        close()


def _get() -> _Runtime:
    open_runtime()
    assert _runtime is not None
    return _runtime


def get_answer_message() -> AnswerMessage:
    return _get().answer


def get_memory_service() -> MemoryService:
    return _get().memory
