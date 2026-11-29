"""Endpoints del asistente (SPEC assistant §7): traducen esquemas y errores, sin lógica."""

import json
import logging
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from datetime import datetime
from typing import Annotated, Any, Literal, Self

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from valmont.modules.assistant.adapters.clock import SystemClock
from valmont.modules.assistant.adapters.wiring import get_answer_message, get_memory_service
from valmont.modules.assistant.application import (
    AcceptedNotice,
    AnswerMessage,
    AnswerRequest,
    AssistantReply,
    ConversationView,
    MemoryService,
    ProductCard,
)
from valmont.modules.assistant.domain import (
    DEGRADED_MESSAGES,
    AssistantContext,
    InvalidModelReply,
    InvalidTaste,
    Match,
    Mode,
    NoticeRequired,
    NoticeVersionMismatch,
    ProviderRefused,
    ProviderUnavailable,
    QuickAction,
    RateLimited,
    StoredMessage,
    Taste,
    TasteKey,
    TasteStatus,
)
from valmont.modules.identity.adapters.http import current_user
from valmont.modules.identity.domain import CurrentUser
from valmont.shared.db import SessionDep
from valmont.shared.errors import ERROR_RESPONSES, AppError, ErrorOut, error_response
from valmont.shared.money import Money
from valmont.shared.text import has_unsafe_chars

logger = logging.getLogger("valmont.assistant")
MAX_BODY_BYTES = 8 * 1024
NO_STORE = {"Cache-Control": "no-store"}
EXPORT_NAME = "valmont-mis-datos-asistente.json"


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


class _AuthFirstRoute(APIRoute):
    """R18: sin sesión, 401 aunque el JSON venga mal formado. FastAPI analiza el cuerpo antes de
    resolver `current_user`; aquí un cuerpo que no es JSON se sustituye por `null`, así la
    identidad responde primero y, con sesión, el 422 sale igual (el cuerpo falta)."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def guarded(request: Request) -> Response:
            raw = await request.body()
            try:
                if raw:
                    json.loads(raw)
            except ValueError:  # JSONDecodeError y UnicodeDecodeError

                async def receive() -> dict[str, Any]:
                    return {"type": "http.request", "body": b"null", "more_body": False}

                request = Request(request.scope, receive)
            return await handler(request)

        return guarded


router = APIRouter(
    prefix="/api/v1/assistant", tags=["assistant"], dependencies=[Depends(_no_store)]
)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- Entrada ---------------------------------------------------------------------------------


class MessageContextIn(_Strict):
    product_slug: str | None = Field(None, pattern=r"^[a-z0-9-]{1,100}$")
    care_topic: str | None = Field(None, pattern=r"^[a-z][a-z0-9_]{0,31}$")


class AssistantMessageIn(_Strict):
    mode: Mode
    message: str | None = Field(None, max_length=2000)
    quick_action: QuickAction | None = None
    context: MessageContextIn | None = None

    @field_validator("message")
    @classmethod
    def _clean(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not 1 <= len(value) <= 1000 or has_unsafe_chars(value):
            raise ValueError("El mensaje debe tener entre 1 y 1000 caracteres, sin controles.")
        return value

    @model_validator(mode="after")
    def _combination(self) -> Self:
        qa, ctx = self.quick_action, self.context or MessageContextIn()
        if (qa is None) == (self.message is None):
            raise ValueError("Envía `message` o `quick_action`, pero no ambos ni ninguno.")
        if ctx.care_topic is not None and qa is not QuickAction.CARE:
            raise ValueError("`care_topic` solo se admite con quick_action=care.")
        if qa is QuickAction.PRODUCT_INFO and ctx.product_slug is None:
            raise ValueError("`product_info` exige `context.product_slug`.")
        if qa is QuickAction.MY_ORDERS and self.mode is not Mode.ORDER:
            raise ValueError("`my_orders` exige mode=order.")
        if qa in (QuickAction.CATALOG, QuickAction.PRODUCT_INFO, QuickAction.CARE) and (
            self.mode is not Mode.PRODUCT
        ):
            raise ValueError("Este atajo exige mode=product.")
        return self


class NoticeIn(_Strict):
    version: str = Field(min_length=1, max_length=40)


class ConfirmTasteIn(_Strict):
    value: Any


# --- Salida ----------------------------------------------------------------------------------


class AvailabilityOut(BaseModel):
    status: Literal["in_stock", "low_stock", "out_of_stock", "on_request"]
    lead_time_days: int | None


class ImageOut(BaseModel):
    url: str
    alt: str


class ProductCardOut(BaseModel):
    slug: str
    name: str
    price: Money
    original_price: Money | None
    availability: AvailabilityOut
    image: ImageOut | None
    reason: str
    matches: list[Match]

    @classmethod
    def from_card(cls, c: ProductCard) -> Self:
        original = c.original_price_cents
        return cls(
            slug=c.slug,
            name=c.name,
            price=Money(amount=c.price_cents),
            original_price=None if original is None else Money(amount=original),
            availability=AvailabilityOut(
                status=c.availability_status,  # type: ignore[arg-type]
                lead_time_days=c.lead_time_days,
            ),
            image=ImageOut(url=c.image_path, alt=c.image_alt or "") if c.image_path else None,
            reason=c.reason,
            matches=list(c.matches),
        )


class TasteOut(BaseModel):
    key: TasteKey
    value: Any | None
    status: TasteStatus
    evidence: str | None
    expires_at: datetime | None
    updated_at: datetime

    @classmethod
    def from_taste(cls, t: Taste) -> Self:
        return cls(
            key=t.key,
            value=t.value,
            status=t.status,
            evidence=t.evidence,
            expires_at=t.expires_at,
            updated_at=t.updated_at,
        )


class TastesOut(BaseModel):
    tastes: list[TasteOut]


class AssistantReplyOut(BaseModel):
    mode: Mode
    message: str
    cards: list[ProductCardOut]
    tastes: list[TasteOut]
    quick_replies: list[str]
    out_of_scope: bool
    degraded: bool
    degraded_reason: (
        Literal["provider_unavailable", "budget_exceeded", "disabled", "unverified_answer"] | None
    )

    @classmethod
    def from_reply(cls, r: AssistantReply) -> Self:
        return cls(
            mode=r.mode,
            message=r.message,
            cards=[ProductCardOut.from_card(c) for c in r.cards],
            tastes=[TasteOut.from_taste(t) for t in r.tastes],
            quick_replies=list(r.quick_replies),
            out_of_scope=r.out_of_scope,
            degraded=r.degraded,
            degraded_reason=r.degraded_reason,  # type: ignore[arg-type]
        )


class NoticeStateOut(BaseModel):
    current_version: str
    accepted_version: str | None
    accepted_at: datetime | None


class CareTopicOut(BaseModel):
    key: str
    title: str


class CareStateOut(BaseModel):
    available: bool
    topics: list[CareTopicOut]


class AssistantStateOut(BaseModel):
    enabled: bool
    account_tag: str
    notice: NoticeStateOut
    care: CareStateOut
    taste_count: int
    has_conversation: bool


class NoticeAcceptanceOut(BaseModel):
    version: str
    accepted_at: datetime

    @classmethod
    def from_notice(cls, n: AcceptedNotice) -> Self:
        return cls(version=n.version, accepted_at=n.accepted_at)


class ConversationMessageOut(BaseModel):
    role: Literal["user", "assistant"]
    content: str
    at: datetime
    cards: list[ProductCardOut]


class ConversationOut(BaseModel):
    mode: Mode
    product_slug: str | None
    messages: list[ConversationMessageOut]
    updated_at: datetime
    expires_at: datetime

    @classmethod
    def from_view(cls, v: ConversationView) -> Self:
        def message(m: StoredMessage, cards: tuple[ProductCard, ...]) -> ConversationMessageOut:
            return ConversationMessageOut(
                role=m.role,
                content=m.content,
                at=m.at,
                cards=[ProductCardOut.from_card(c) for c in cards],
            )

        return cls(
            mode=v.mode,
            product_slug=v.product_slug,
            messages=[message(m, cards) for m, cards in v.messages],
            updated_at=v.updated_at,
            expires_at=v.expires_at,
        )


class ConversationEnvelopeOut(BaseModel):
    conversation: ConversationOut | None


class ExportOut(BaseModel):
    exported_at: datetime
    tastes: list[TasteOut]
    notice_acceptances: list[NoticeAcceptanceOut]
    conversation: ConversationOut | None


# --- Dependencias y errores ------------------------------------------------------------------


async def require_json(request: Request) -> None:
    """415 y 413 propios del asistente (cuerpo ≤ 8 KiB); `current_user` ya respondió el 401."""
    kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if kind != "application/json" and not kind.endswith("+json"):
        raise AppError("unsupported_media_type", "El cuerpo debe ser application/json.", 415)
    if len(await request.body()) > MAX_BODY_BYTES:  # el cuerpo real, también si viene por trozos
        raise AppError(
            "payload_too_large",
            "El cuerpo de la solicitud supera el tamaño permitido.",
            413,
            {"max_bytes": MAX_BODY_BYTES},
        )


def authenticated_user(
    user: Annotated[CurrentUser, Depends(current_user)], session: SessionDep
) -> CurrentUser:
    """Cierra la transacción de la identidad: no queda conexión retenida mientras espera al
    modelo (la misma sesión de `current_user`; el commit solo guarda lo que ya hizo)."""
    session.commit()
    return user


UserDep = Annotated[CurrentUser, Depends(current_user)]
TurnUserDep = Annotated[CurrentUser, Depends(authenticated_user)]
MemoryDep = Annotated[MemoryService, Depends(get_memory_service)]
JsonBody = Depends(require_json)
_AUTH = {401: ERROR_RESPONSES[401]}
_VALID = {422: ERROR_RESPONSES[422]}


@contextmanager
def _domain_errors() -> Iterator[None]:
    try:
        yield
    except NoticeRequired as exc:
        raise AppError(
            "notice_required",
            "Acepta el aviso del asistente antes de usarlo.",
            403,
            {"current_version": exc.current_version},
        ) from None
    except NoticeVersionMismatch as exc:
        raise AppError(
            "notice_version_mismatch",
            "La versión del aviso no es la vigente.",
            409,
            {"current_version": exc.current_version},
        ) from None
    except InvalidTaste as exc:
        field = {"loc": ["body", "value"], "type": "value_error", "msg": str(exc)}
        raise AppError("validation_error", "Datos de entrada no válidos.", 422, [field]) from None


def _no_content() -> Response:
    return Response(status_code=204, headers=NO_STORE)


# --- Rutas -----------------------------------------------------------------------------------

_MESSAGES_ERRORS = (
    _AUTH
    | _VALID
    | {
        403: {"model": ErrorOut, "description": "`notice_required`: falta aceptar el aviso."},
        413: {"model": ErrorOut, "description": "`payload_too_large`: cuerpo mayor de 8 KiB."},
        415: {"model": ErrorOut, "description": "`unsupported_media_type`: no es JSON."},
        429: {"model": ErrorOut, "description": "`rate_limited`; cabecera `Retry-After`."},
    }
)


# Rutas con cuerpo JSON: la sesión se comprueba antes de leer el cuerpo (401 antes que 422, R18).
_auth_first = APIRouter(route_class=_AuthFirstRoute)


@_auth_first.post(
    "/messages",
    response_model=AssistantReplyOut,
    responses=_MESSAGES_ERRORS,
    operation_id="assistantSendMessage",
)
def send_message(
    user: TurnUserDep,
    body: AssistantMessageIn,
    answer: Annotated[AnswerMessage, Depends(get_answer_message)],
    _json: Annotated[None, JsonBody],
) -> AssistantReplyOut | JSONResponse:
    context = body.context or MessageContextIn()
    request = AnswerRequest(
        mode=body.mode,
        message=body.message,
        quick_action=body.quick_action,
        product_slug=context.product_slug,
        care_topic=context.care_topic,
    )
    today = SystemClock().lima_today()
    ctx = AssistantContext(user.user_id, body.mode, today, context.product_slug)
    try:
        with _domain_errors():
            return AssistantReplyOut.from_reply(answer(request, ctx))
    except (ProviderUnavailable, InvalidModelReply, ProviderRefused) as exc:
        # No debería escapar del caso de uso: 200 degradado y solo la clase en el log.
        logger.warning("assistant turn failed: %s", type(exc).__name__)
        reason = (
            "unverified_answer" if isinstance(exc, InvalidModelReply) else "provider_unavailable"
        )
        return AssistantReplyOut(
            mode=body.mode,
            message=DEGRADED_MESSAGES[reason],
            cards=[],
            tastes=[],
            quick_replies=[],
            out_of_scope=False,
            degraded=True,
            degraded_reason=reason,
        )
    except RateLimited as exc:
        response = error_response(
            429,
            "rate_limited",
            "Demasiadas solicitudes al asistente. Inténtalo más tarde.",
            {"retry_after_seconds": exc.retry_after_seconds, "scope": exc.scope},
        )
        response.headers["Retry-After"] = str(exc.retry_after_seconds)
        response.headers.update(NO_STORE)
        return response


@router.get(
    "/state", response_model=AssistantStateOut, responses=_AUTH, operation_id="assistantGetState"
)
def get_state(user: UserDep, memory: MemoryDep) -> AssistantStateOut:
    s = memory.state(user.user_id)
    accepted = s.notice_accepted
    return AssistantStateOut(
        enabled=s.enabled,
        account_tag=s.account_tag,
        notice=NoticeStateOut(
            current_version=s.notice_current,
            accepted_version=accepted.version if accepted else None,
            accepted_at=accepted.accepted_at if accepted else None,
        ),
        care=CareStateOut(
            available=s.care_available,
            topics=[CareTopicOut(key=t.key, title=t.title) for t in s.care_topics],
        ),
        taste_count=s.taste_count,
        has_conversation=s.has_conversation,
    )


@_auth_first.post(
    "/notice",
    response_model=NoticeAcceptanceOut,
    responses=_AUTH
    | _VALID
    | {409: {"model": ErrorOut, "description": "`notice_version_mismatch`."}},
    operation_id="assistantAcceptNotice",
)
def accept_notice(
    user: UserDep, body: NoticeIn, memory: MemoryDep, _json: Annotated[None, JsonBody]
) -> NoticeAcceptanceOut:
    with _domain_errors():
        return NoticeAcceptanceOut.from_notice(memory.accept_notice(user.user_id, body.version))


@router.get(
    "/conversation",
    response_model=ConversationEnvelopeOut,
    responses=_AUTH,
    operation_id="assistantGetConversation",
)
def get_conversation(user: UserDep, memory: MemoryDep) -> ConversationEnvelopeOut:
    view = memory.conversation(user.user_id)
    return ConversationEnvelopeOut(
        conversation=None if view is None else ConversationOut.from_view(view)
    )


@router.delete(
    "/conversation",
    status_code=204,
    response_class=Response,
    responses=_AUTH,
    operation_id="assistantDeleteConversation",
)
def delete_conversation(user: UserDep, memory: MemoryDep) -> Response:
    memory.delete_conversation(user.user_id)
    return _no_content()


@router.get("/taste", response_model=TastesOut, responses=_AUTH, operation_id="assistantListTastes")
def list_tastes(user: UserDep, memory: MemoryDep) -> TastesOut:
    return TastesOut(tastes=[TasteOut.from_taste(t) for t in memory.list_tastes(user.user_id)])


@router.get(
    "/taste/export", response_model=ExportOut, responses=_AUTH, operation_id="assistantExport"
)
def export_data(user: UserDep, memory: MemoryDep, response: Response) -> ExportOut:
    bundle = memory.export(user.user_id)
    response.headers["Content-Disposition"] = f'attachment; filename="{EXPORT_NAME}"'
    return ExportOut(
        exported_at=bundle.exported_at,
        tastes=[TasteOut.from_taste(t) for t in bundle.tastes],
        notice_acceptances=[NoticeAcceptanceOut.from_notice(n) for n in bundle.notice_acceptances],
        conversation=None
        if bundle.conversation is None
        else ConversationOut.from_view(bundle.conversation),
    )


@_auth_first.put(
    "/taste/{key}",
    response_model=TasteOut,
    responses=_AUTH | _VALID,
    operation_id="assistantConfirmTaste",
)
def confirm_taste(
    key: TasteKey,
    user: UserDep,
    body: ConfirmTasteIn,
    memory: MemoryDep,
    _json: Annotated[None, JsonBody],
) -> TasteOut:
    with _domain_errors():
        return TasteOut.from_taste(memory.confirm_taste(user.user_id, key, body.value))


@router.delete(
    "/taste/{key}",
    status_code=204,
    response_class=Response,
    responses=_AUTH | _VALID,
    operation_id="assistantRemoveTaste",
)
def remove_taste(key: TasteKey, user: UserDep, memory: MemoryDep) -> Response:
    memory.remove_taste(user.user_id, key)
    return _no_content()


@router.delete(
    "/taste",
    status_code=204,
    response_class=Response,
    responses=_AUTH,
    operation_id="assistantClearTastes",
)
def clear_tastes(user: UserDep, memory: MemoryDep) -> Response:
    memory.clear_tastes(user.user_id)
    return _no_content()


router.include_router(_auth_first)  # al final: include_router copia las rutas ya definidas
