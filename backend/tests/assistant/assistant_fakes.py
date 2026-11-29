"""Dobles de prueba del asistente (T-181): modelo programable, ejecutor de herramientas, almacenes
en memoria y reloj falso. Sin BD ni red.

El ejecutor falso valida los argumentos como lo exige SPEC R2 (campo fuera del esquema o
herramienta fuera del modo = rechazo), para comprobar que lo que dice el modelo nunca se ejecuta
con un identificador ajeno."""

import json
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from valmont.modules.assistant.application import (
    AcceptedNotice,
    AnswerMessage,
    AnswerRequest,
    AssistantReply,
    AssistantSettings,
    CareSection,
    CareTopic,
    CatalogCodeReader,
    DegradedContent,
    MemoryService,
    ModelMessage,
    ModelRequest,
    ModelResponse,
    ModelUsage,
    ProductCard,
    ToolCall,
)
from valmont.modules.assistant.domain import (
    CONVERSATION_TTL,
    INFERRED_TTL,
    NOTICE_VERSION,
    TOOLS,
    AssistantContext,
    CatalogCodes,
    Conversation,
    Inference,
    Mode,
    QuickAction,
    StoredCard,
    StoredMessage,
    Taste,
    TasteBook,
    TasteKey,
    TasteStatus,
    ToolResult,
    format_pen,
)

USER_A = UUID("0a0a0a0a-1111-4222-8333-444455556666")
USER_B = UUID("0b0b0b0b-1111-4222-8333-444455556666")
UUID_RE = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
NOW = datetime(2026, 11, 28, 15, 0, tzinfo=UTC)

_counter = {"n": 0}


# --- Mensajes del modelo ---
def call(name: str, args: Mapping[str, object] | str | None = None) -> ToolCall:
    _counter["n"] += 1
    raw = args if isinstance(args, str) else json.dumps(dict(args or {}))
    return ToolCall(id=f"call_{_counter['n']}", name=name, arguments=raw)


def usage(cost: int = 0) -> ModelUsage:
    return ModelUsage(prompt_tokens=10, completion_tokens=5, cached_tokens=0, cost_usd_micros=cost)


def response(message: ModelMessage, cost: int = 0, finish: str = "stop") -> ModelResponse:
    return ModelResponse(
        message=message, finish_reason=finish, usage=usage(cost), model="fake-model", served_by=None
    )


def tools_response(*calls: ToolCall, cost: int = 0) -> ModelResponse:
    return response(ModelMessage("assistant", None, tuple(calls)), cost, "tool_calls")


def text_response(text: str, cost: int = 0) -> ModelResponse:
    return response(ModelMessage("assistant", text), cost)


def reply_args(
    message: str = "Con gusto.",
    scope: str = "in_scope",
    recommendations: Sequence[Mapping[str, object]] = (),
    inferred: Sequence[Mapping[str, object]] = (),
    quick_replies: Sequence[str] = (),
    **extra: object,
) -> dict[str, object]:
    return {
        "scope": scope,
        "message": message,
        "recommendations": [dict(r) for r in recommendations],
        "inferred": [dict(i) for i in inferred],
        "quick_replies": list(quick_replies),
        **extra,
    }


def submit_response(cost: int = 0, **kwargs: Any) -> ModelResponse:
    return tools_response(call("submit_reply", reply_args(**kwargs)), cost=cost)


class ScriptedModel:
    """Devuelve, en orden, lo que la prueba programe: respuestas, excepciones o funciones."""

    def __init__(self, *steps: Any, default: Callable[[ModelRequest], ModelResponse] | None = None):
        self.steps = list(steps)
        self.default = default
        self.requests: list[ModelRequest] = []

    def complete(self, request: ModelRequest) -> ModelResponse:
        self.requests.append(request)
        if self.steps:
            step = self.steps.pop(0)
        elif self.default is not None:
            step = self.default
        else:
            raise AssertionError("ScriptedModel agotado: llamada inesperada al modelo")
        if isinstance(step, type) and issubclass(step, BaseException):
            raise step()
        if isinstance(step, BaseException):
            raise step
        return step(request) if callable(step) else step


def visible_text(request: ModelRequest) -> str:
    """Todo lo que el proveedor recibe en una solicitud, como un solo texto."""
    parts: list[str] = []
    for m in request.messages:
        parts.append(m.content or "")
        parts.append(m.tool_call_id or "")
        for c in m.tool_calls:
            parts += [c.id, c.name, c.arguments]
    for t in request.tools:
        parts += [t.name, t.description, json.dumps(dict(t.input_schema), default=str)]
    return "\n".join(parts)


def messages_text(request: ModelRequest) -> str:
    """Solo el contenido de los mensajes (sin las definiciones de herramientas)."""
    return "\n".join(m.content or "" for m in request.messages)


def tool_messages(request: ModelRequest) -> list[ModelMessage]:
    return [m for m in request.messages if m.role == "tool"]


def tool_names(request: ModelRequest) -> set[str]:
    return {t.name for t in request.tools}


# --- Ejecutor de herramientas ---
class FakeToolExecutor:
    def __init__(self, results: Mapping[str, Any] | None = None):
        self.results = dict(results or {})
        self.calls: list[tuple[str, dict[str, object], AssistantContext]] = []
        self.executed: list[tuple[str, dict[str, object], AssistantContext]] = []
        self.explode: set[str] = set()

    def run(self, name: str, args: Mapping[str, object], ctx: AssistantContext) -> ToolResult:
        self.calls.append((name, dict(args), ctx))
        spec = TOOLS.get(name)
        if spec is None or ctx.mode not in spec.modes:
            return ToolResult({"error": "tool_not_allowed"}, is_error=True)
        properties = spec.input_schema.get("properties", {})
        if set(args) - set(properties):  # type: ignore[arg-type]
            return ToolResult({"error": "invalid_arguments"}, is_error=True)
        if name in self.explode:
            raise RuntimeError("SECRETO-DSN postgres://user:pw@host/db")
        self.executed.append((name, dict(args), ctx))
        result = self.results.get(name, ToolResult({"ok": True}))
        return result(args, ctx) if callable(result) else result

    def names(self) -> list[str]:
        return [c[0] for c in self.calls]


def product_result(slug: str, name: str, cents: int, **extra: object) -> ToolResult:
    return ToolResult(
        content={
            "slug": slug,
            "name": name,
            "price_text": format_pen(cents),
            "availability": {"status": "in_stock", "lead_time_days": None},
            **extra,
        },
        slugs=frozenset({slug}),
        amounts=frozenset({format_pen(cents)}),
    )


def search_result(*products: tuple[str, str, int]) -> ToolResult:
    return ToolResult(
        content={
            "products": [
                {"slug": s, "name": n, "price_text": format_pen(c)} for s, n, c in products
            ]
        },
        slugs=frozenset(s for s, _, _ in products),
        amounts=frozenset(format_pen(c) for _, _, c in products),
    )


def orders_result(*orders: tuple[str, int]) -> ToolResult:
    return ToolResult(
        content={
            "orders": [
                {
                    "number": n,
                    "status": "shipped",
                    "total_text": format_pen(c),
                    "item_count": 1,
                    "created_on": "2026-11-01",
                }
                for n, c in orders
            ]
        },
        order_numbers=frozenset(n for n, _ in orders),
        amounts=frozenset(format_pen(c) for _, c in orders),
    )


def care_found(key: str, title: str, body: str) -> ToolResult:
    return ToolResult(
        {
            "found": True,
            "topic": {"key": key, "title": title, "body": body},
            "source": {"version": "1", "reviewed_on": "2026-10-01"},
        }
    )


# --- Almacenes ---
class FakeClock:
    def __init__(self, now: datetime = NOW):
        self._now = now

    def now(self) -> datetime:
        return self._now

    def lima_today(self) -> date:
        return (self._now - timedelta(hours=5)).date()

    def advance(self, delta: timedelta) -> None:
        self._now += delta


class InMemoryTasteStore:
    def __init__(self, *, fail: bool = False, fail_upsert: bool = False, lax: bool = False):
        self.rows: dict[UUID, dict[TasteKey, Taste]] = {}
        self.fail = fail
        self.fail_upsert = fail_upsert
        self.lax = lax  # `list` no filtra los caducados (un adaptador descuidado)
        self.users: list[UUID] = []
        self.inferred_calls: list[tuple[UUID, Inference]] = []
        self.confirmed_calls: list[tuple[UUID, TasteKey, object]] = []
        self.removed: list[tuple[UUID, TasteKey]] = []
        self.cleared: list[UUID] = []

    def _enter(self, user_id: UUID) -> dict[TasteKey, Taste]:
        self.users.append(user_id)
        if self.fail:
            raise RuntimeError("tastes down")
        return self.rows.setdefault(user_id, {})

    def seed(self, user_id: UUID, *tastes: Taste) -> None:
        self.rows.setdefault(user_id, {}).update({t.key: t for t in tastes})

    def list(self, user_id: UUID, now: datetime) -> TasteBook:
        book = TasteBook(tuple(self._enter(user_id).values()))
        return book if self.lax else book.active(now)

    def upsert_confirmed(self, user_id: UUID, key: TasteKey, value: object, now: datetime) -> Taste:
        rows = self._enter(user_id)
        self.confirmed_calls.append((user_id, key, value))
        rows[key] = Taste(key, value, TasteStatus.CONFIRMED, None, now, None)
        return rows[key]

    def upsert_inferred(self, user_id: UUID, inference: Inference, now: datetime) -> bool:
        rows = self._enter(user_id)
        self.inferred_calls.append((user_id, inference))
        if self.fail_upsert:
            raise RuntimeError("tastes write down")
        existing = rows.get(inference.key)
        if existing and existing.status in (TasteStatus.CONFIRMED, TasteStatus.REJECTED):
            return False
        rows[inference.key] = Taste(
            inference.key,
            inference.value,
            TasteStatus.INFERRED,
            inference.evidence,
            now,
            now + INFERRED_TTL,
        )
        return True

    def remove(self, user_id: UUID, key: TasteKey, now: datetime) -> None:
        rows = self._enter(user_id)
        self.removed.append((user_id, key))
        current = rows.get(key)
        if current and current.status is TasteStatus.INFERRED:
            rows[key] = Taste(key, None, TasteStatus.REJECTED, None, now, None)
        else:
            rows.pop(key, None)

    def clear(self, user_id: UUID) -> int:
        rows = self._enter(user_id)
        self.cleared.append(user_id)
        count = len(rows)
        rows.clear()
        return count


class InMemoryConversationStore:
    def __init__(self, *, fail_get: bool = False, fail_append: bool = False):
        self.rows: dict[UUID, Conversation] = {}
        self.fail_get = fail_get
        self.fail_append = fail_append
        self.users: list[UUID] = []
        self.appended: list[tuple[UUID, Mode, str | None, tuple[StoredMessage, ...]]] = []
        self.deleted: list[UUID] = []

    def get(self, user_id: UUID, now: datetime) -> Conversation | None:
        self.users.append(user_id)
        if self.fail_get:
            raise RuntimeError("conversations down")
        conv = self.rows.get(user_id)
        return conv if conv and now < conv.expires_at else None

    def append(
        self,
        user_id: UUID,
        mode: Mode,
        product_slug: str | None,
        messages: Sequence[StoredMessage],
        now: datetime,
    ) -> Conversation:
        self.users.append(user_id)
        if self.fail_append:
            raise RuntimeError("conversations down")
        self.appended.append((user_id, mode, product_slug, tuple(messages)))
        old = self.rows.get(user_id)
        kept = (old.messages if old and now < old.expires_at else ()) + tuple(messages)
        conv = Conversation(
            mode,
            product_slug,
            kept[-20:],
            old.created_at if old else now,
            now,
            now + CONVERSATION_TTL,
        )
        self.rows[user_id] = conv
        return conv

    def delete(self, user_id: UUID) -> bool:
        self.users.append(user_id)
        self.deleted.append(user_id)
        return self.rows.pop(user_id, None) is not None

    def seed(
        self, user_id: UUID, messages: Sequence[StoredMessage], mode: Mode = Mode.PRODUCT
    ) -> None:
        self.rows[user_id] = Conversation(
            mode, None, tuple(messages), NOW, NOW, NOW + CONVERSATION_TTL
        )


class InMemoryNoticeStore:
    def __init__(self, *, fail: bool = False):
        self.rows: dict[UUID, list[AcceptedNotice]] = {}
        self.fail = fail
        self.accepts: list[tuple[UUID, str]] = []

    def accepted(self, user_id: UUID) -> tuple[AcceptedNotice, ...]:
        if self.fail:
            raise RuntimeError("notices down")
        return tuple(self.rows.get(user_id, ()))

    def accept(self, user_id: UUID, version: str, now: datetime) -> AcceptedNotice:
        self.accepts.append((user_id, version))
        for existing in self.rows.get(user_id, ()):
            if existing.version == version:
                return existing
        notice = AcceptedNotice(version, now)
        self.rows.setdefault(user_id, []).append(notice)
        return notice


class FakeCareGuide:
    def __init__(self, sections: Mapping[str, tuple[str, str]] | None = None):
        self._sections = dict(sections or {})

    @property
    def available(self) -> bool:
        return bool(self._sections)

    def topics(self) -> tuple[CareTopic, ...]:
        return tuple(CareTopic(k, t) for k, (t, _) in self._sections.items())

    def section(self, key: str) -> CareSection | None:
        found = self._sections.get(key)
        return CareSection(key, found[0], found[1]) if found else None

    def source(self) -> tuple[str, str] | None:
        return ("1", "2026-10-01") if self._sections else None


@dataclass
class CatalogRow:
    name: str
    price_cents: int
    availability_status: str = "in_stock"
    lead_time_days: int | None = None
    published: bool = True


DEFAULT_CATALOG = {
    "aurum": CatalogRow("Aurum Automático", 8450000),
    "nocturne": CatalogRow("Nocturne", 2500000, "on_request", 30),
    "agotado": CatalogRow("Agotado", 1000000, "out_of_stock"),
    "borrador": CatalogRow("Borrador", 1000000, published=False),
}


def make_card(slug: str, row: CatalogRow, reason: str = "") -> ProductCard:
    return ProductCard(
        slug=slug,
        name=row.name,
        price_cents=row.price_cents,
        original_price_cents=None,
        availability_status=row.availability_status,
        lead_time_days=row.lead_time_days,
        image_path=None,
        image_alt=None,
        reason=reason,
        matches=(),
    )


class FakeCardReader:
    """Lee el 'catálogo' vigente: descarta despublicados y agotados, como SqlCardReader."""

    def __init__(self, catalog: Mapping[str, CatalogRow] | None = None):
        self.catalog = dict(DEFAULT_CATALOG if catalog is None else catalog)
        self.calls: list[tuple[StoredCard, ...]] = []

    def cards(
        self, refs: Sequence[StoredCard], book: TasteBook, now: datetime
    ) -> list[ProductCard]:
        self.calls.append(tuple(refs))
        out = []
        for ref in refs:
            row = self.catalog.get(ref.slug)
            if row and row.published and row.availability_status != "out_of_stock":
                out.append(make_card(ref.slug, row, ref.reason))
        return out

    def requested_slugs(self) -> set[str]:
        return {r.slug for refs in self.calls for r in refs}


class FakeFallbackReader:
    def __init__(self, *, fail: bool = False):
        self.fail = fail
        self.calls: list[tuple[Mode, AssistantContext, TasteBook, str | None]] = []

    def find(
        self, mode: Mode, ctx: AssistantContext, book: TasteBook, text: str | None
    ) -> DegradedContent:
        self.calls.append((mode, ctx, book, text))
        if self.fail:
            raise RuntimeError("fallback down")
        card = make_card("aurum", DEFAULT_CATALOG["aurum"])
        return DegradedContent("Te muestro algunas opciones.", (card,), ("Ver catálogo",))


class FakeLimiter:
    def __init__(self, error: Exception | None = None):
        self.error = error
        self.hits: list[UUID] = []

    def hit(self, user_id: UUID) -> None:
        self.hits.append(user_id)
        if self.error:
            raise self.error


class FakeBudget:
    def __init__(self, exhausted: bool = False):
        self._exhausted = exhausted
        self.records: list[dict[str, Any]] = []

    def exhausted(self, now: datetime) -> bool:
        return self._exhausted

    def record(
        self, cost_usd_micros: int, *, degraded: bool, out_of_scope: bool, now: datetime
    ) -> None:
        self.records.append(
            {"cost": cost_usd_micros, "degraded": degraded, "out_of_scope": out_of_scope}
        )

    @property
    def total_cost(self) -> int:
        return sum(r["cost"] for r in self.records)


class FakeCircuit:
    def __init__(self, allowed: bool = True):
        self.allowed = allowed
        self.outcomes: list[bool] = []

    def allow(self) -> bool:
        return self.allowed

    def record(self, ok: bool) -> None:
        self.outcomes.append(ok)


# Códigos activos del catálogo de pruebas (T-204 M1): los de las pruebas existentes con gustos.
CATALOG_CODES: CatalogCodes = {
    TasteKey.MATERIALS: frozenset({"steel", "gold", "rose-gold", "oro", "acero"}),
    TasteKey.MOVEMENTS: frozenset({"automatic", "quartz", "manual"}),
}


class FakeCatalogCodes:
    """Lector de códigos del catálogo: devuelve `codes` o lanza `error` (catálogo caído)."""

    def __init__(self, codes: CatalogCodes | None = None, error: Exception | None = None):
        self.current = (
            CATALOG_CODES if codes is None else codes
        )  # la prueba lo cambia (baja de código)
        self.error = error
        self.reads = 0

    def codes(self) -> CatalogCodes:
        self.reads += 1
        if self.error:
            raise self.error
        return self.current


# --- Montaje ---
@dataclass
class Rig:
    model: ScriptedModel | None
    tools: FakeToolExecutor
    cards: FakeCardReader
    tastes: InMemoryTasteStore
    conversations: InMemoryConversationStore
    notices: InMemoryNoticeStore
    care: FakeCareGuide
    fallback: FakeFallbackReader
    limiter: FakeLimiter
    budget: FakeBudget
    circuit: FakeCircuit
    clock: FakeClock
    settings: AssistantSettings
    catalog_codes: CatalogCodeReader | None = None
    answer: AnswerMessage = field(init=False)

    def __post_init__(self) -> None:
        self.answer = AnswerMessage(
            model=self.model,
            tools=self.tools,
            cards=self.cards,
            tastes=self.tastes,
            conversations=self.conversations,
            notices=self.notices,
            care=self.care,
            fallback=self.fallback,
            limiter=self.limiter,
            budget=self.budget,
            circuit=self.circuit,
            clock=self.clock,
            settings=self.settings,
            catalog_codes=self.catalog_codes,
        )

    def ctx(
        self, mode: Mode, user_id: UUID = USER_A, product_slug: str | None = None
    ) -> AssistantContext:
        return AssistantContext(user_id, mode, self.clock.lima_today(), product_slug)

    def ask(
        self,
        message: str | None = "Hola",
        mode: Mode = Mode.PRODUCT,
        *,
        quick_action: QuickAction | None = None,
        product_slug: str | None = None,
        care_topic: str | None = None,
        user_id: UUID = USER_A,
    ) -> AssistantReply:
        request = AnswerRequest(mode, message, quick_action, product_slug, care_topic)
        return self.answer(request, self.ctx(mode, user_id, product_slug))

    def sent(self) -> str:
        """Todo lo que el proveedor recibió (todas las solicitudes del modelo)."""
        assert self.model is not None
        return "\n".join(visible_text(r) for r in self.model.requests)

    def model_calls(self) -> int:
        return len(self.model.requests) if self.model else 0

    def stored_texts(self) -> list[str]:
        return [m.content for _, _, _, msgs in self.conversations.appended for m in msgs]


def build_rig(
    *steps: Any,
    no_model: bool = False,
    default: Callable[[ModelRequest], ModelResponse] | None = None,
    tool_results: Mapping[str, Any] | None = None,
    care: Mapping[str, tuple[str, str]] | None = None,
    catalog: Mapping[str, CatalogRow] | None = None,
    notice_accepted: bool = True,
    enabled: bool = True,
    budget_exhausted: bool = False,
    circuit_allowed: bool = True,
    limiter_error: Exception | None = None,
    tastes: InMemoryTasteStore | None = None,
    conversations: InMemoryConversationStore | None = None,
    notices: InMemoryNoticeStore | None = None,
    fallback: FakeFallbackReader | None = None,
    catalog_codes: CatalogCodeReader | None = None,
) -> Rig:
    notice_store = notices or InMemoryNoticeStore()
    if notice_accepted:
        for user in (USER_A, USER_B):
            notice_store.rows.setdefault(user, []).append(AcceptedNotice(NOTICE_VERSION, NOW))
    return Rig(
        model=None if no_model else ScriptedModel(*steps, default=default),
        tools=FakeToolExecutor(tool_results),
        cards=FakeCardReader(catalog),
        tastes=tastes or InMemoryTasteStore(),
        conversations=conversations or InMemoryConversationStore(),
        notices=notice_store,
        care=FakeCareGuide(care),
        fallback=fallback or FakeFallbackReader(),
        limiter=FakeLimiter(limiter_error),
        budget=FakeBudget(budget_exhausted),
        circuit=FakeCircuit(circuit_allowed),
        clock=FakeClock(),
        settings=AssistantSettings(max_tokens=1024, enabled=enabled),
        catalog_codes=catalog_codes or FakeCatalogCodes(),
    )


def build_memory_service(rig: Rig, *, enabled: bool = True) -> MemoryService:
    return MemoryService(
        tastes=rig.tastes,
        conversations=rig.conversations,
        notices=rig.notices,
        care=rig.care,
        cards=rig.cards,
        clock=rig.clock,
        enabled=enabled,
        catalog_codes=rig.catalog_codes,
    )


def taste(
    key: TasteKey,
    value: object | None,
    status: TasteStatus = TasteStatus.CONFIRMED,
    *,
    evidence: str | None = None,
    updated_at: datetime = NOW,
    expires_at: datetime | None = None,
) -> Taste:
    if status is TasteStatus.INFERRED and expires_at is None:
        expires_at = updated_at + INFERRED_TTL
    return Taste(key, value, status, evidence, updated_at, expires_at)


def stored(role: str, content: str, cards: Sequence[StoredCard] = ()) -> StoredMessage:
    return StoredMessage(role, content, NOW, tuple(cards))  # type: ignore[arg-type]


class PermissiveToolExecutor(FakeToolExecutor):
    """Ejecutor que NO valida nada: prueba la defensa propia del caso de uso (R1, R2)."""

    def run(self, name: str, args: Mapping[str, object], ctx: AssistantContext) -> ToolResult:
        self.calls.append((name, dict(args), ctx))
        self.executed.append((name, dict(args), ctx))
        result = self.results.get(name, ToolResult({"ok": True}))
        return result(args, ctx) if callable(result) else result
