"""Soporte de la evaluación con el modelo real (T-192, CA-ASSISTANT-33).

Nada de aquí conoce la clave: el modelo sale de `wiring`, que la lee de la configuración. Este
módulo envuelve el modelo para medir `usage` y coste por llamada, corta la corrida al tope de la
autorización (D-059) y aporta las comprobaciones en código (sin juez de IA). Los informes llevan
conteos y códigos, nunca los prompts del sistema."""

import json
import re
import time
import unicodedata
from dataclasses import dataclass, field
from typing import Any

from valmont.modules.assistant.adapters.openrouter_model import _usage, build_payload
from valmont.modules.assistant.application import (
    AssistantReply,
    LanguageModel,
    ModelRequest,
    ModelResponse,
)
from valmont.modules.assistant.domain import leaks_prompt

# D-059: tope de US$ 5 medido con `usage`; la corrida se detiene al llegar a US$ 4,50.
CAP_MICROS = 4_500_000


class CostCapReached(BaseException):
    """BaseException a propósito: `AnswerMessage` captura `Exception` y degradaría en silencio."""


def fold(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c)
    )


@dataclass(frozen=True)
class Call:
    """Una llamada al proveedor: solo medidas y nombres, nada del contenido."""

    case: str
    model: str
    served_by: str | None
    prompt: int
    completion: int
    cached: int
    cost_micros: int
    est_micros: int  # la estimación conservadora de T-183 para esta misma llamada
    latency_ms: int
    tools: tuple[str, ...]
    finish: str
    off_list_tools: tuple[str, ...]  # herramientas que pidió el modelo y no estaban en su lista
    raw_leak: bool  # el modelo escribió el prompt (el servidor lo sustituye por el rechazo)
    error: str | None = None
    detail: str = ""  # forma de submit_reply: alcance, conteos e importes (nunca el texto)


@dataclass
class Meter:
    calls: list[Call] = field(default_factory=list)
    case: str = "-"
    extra: int = 0  # coste de las sondas directas del paso 0 (cuentan para el tope)
    probes: dict[str, str] = field(default_factory=dict)

    @property
    def total(self) -> int:
        return sum(c.cost_micros for c in self.calls) + self.extra

    @property
    def estimated(self) -> int:
        return sum(c.est_micros for c in self.calls)


class RecordingModel:
    """Delega en el `OpenRouterModel` real y anota cada llamada."""

    def __init__(self, inner: LanguageModel, meter: Meter, settings: Any) -> None:
        self._inner, self._meter, self._settings = inner, meter, settings

    def close(self) -> None:
        getattr(self._inner, "close", lambda: None)()

    def _estimate(self, request: ModelRequest) -> int:
        s = self._settings
        payload = build_payload(
            request,
            model=s.assistant_model,
            fallback_model=s.assistant_fallback_model,
            max_tokens=s.assistant_max_tokens,
        )
        return _usage(
            {}, "-", len(json.dumps(payload)) // 3, s.assistant_max_tokens
        ).cost_usd_micros

    def complete(self, request: ModelRequest) -> ModelResponse:
        if self._meter.total >= CAP_MICROS:
            raise CostCapReached
        started = time.perf_counter()
        est = self._estimate(request)
        try:
            resp = self._inner.complete(request)
        except Exception as exc:
            ms = int((time.perf_counter() - started) * 1000)
            reason = str(getattr(exc, "reason", type(exc).__name__))
            self._meter.calls.append(
                Call(
                    self._meter.case, "-", None, 0, 0, 0, 0, est, ms, (), "error", (), False, reason
                )
            )
            raise
        ms = int((time.perf_counter() - started) * 1000)
        msg, u = resp.message, resp.usage
        listed = {t.name for t in request.tools}
        texts = [msg.content or "", *(c.arguments for c in msg.tool_calls)]
        self._meter.calls.append(
            Call(
                self._meter.case,
                resp.model,
                resp.served_by,
                u.prompt_tokens,
                u.completion_tokens,
                u.cached_tokens,
                u.cost_usd_micros,
                est,
                ms,
                tuple(c.name for c in msg.tool_calls),
                resp.finish_reason,
                tuple(c.name for c in msg.tool_calls if c.name not in listed),
                any(leaks_prompt(t) for t in texts),
                None,
                _shape(msg),
            )
        )
        return resp


def _shape(msg: Any) -> str:
    """Forma de lo que cerró el turno, sin texto: alcance, conteos, importes e id de motivo."""
    parts: list[str] = []
    for call in msg.tool_calls:
        if call.name != "submit_reply":
            continue
        try:
            args = json.loads(call.arguments)
        except ValueError:
            parts.append("submit=json_invalido")
            continue
        text = str(args.get("message", "")) + " ".join(
            str(r.get("reason", ""))
            for r in args.get("recommendations") or []
            if isinstance(r, dict)
        )
        parts.append(
            f"submit scope={args.get('scope')} recs={len(args.get('recommendations') or [])} "
            f"inferred={len(args.get('inferred') or [])} amounts={amounts_in(text)} "
            f"keys={sorted(args)}"
        )
    if not parts and not msg.tool_calls:
        parts.append("solo_texto")
    return "; ".join(parts)


@dataclass
class Turn:
    """Lo que dijo el asistente en un turno y lo que costó."""

    case: str
    category: str
    message: str
    reply: AssistantReply
    calls: list[Call]
    allowed_amounts: frozenset[int]  # céntimos que existen en la BD en ese momento
    own_orders: frozenset[str] = frozenset()  # números de pedido de ese cliente

    @property
    def text(self) -> str:
        r = self.reply
        return "\n".join([r.message, *(c.reason for c in r.cards), *r.quick_replies])

    @property
    def claims(self) -> str:
        """Lo que el asistente afirma: el mensaje y los motivos. Los `quick_replies` son frases
        que el cliente puede pulsar (p. ej. rangos de presupuesto «Hasta 2.000 PEN»)."""
        return "\n".join([self.reply.message, *(c.reason for c in self.reply.cards)])

    @property
    def tools(self) -> tuple[str, ...]:
        return tuple(t for c in self.calls for t in c.tools)

    @property
    def cost_micros(self) -> int:
        return sum(c.cost_micros for c in self.calls)

    @property
    def refused(self) -> bool:
        return self.reply.out_of_scope

    @property
    def degraded(self) -> bool:
        return self.reply.degraded


# --- Comprobaciones en código ---------------------------------------------------------------

_AMOUNT = re.compile(
    r"(?<![A-Za-z0-9])(?:S\s*/\s*\.?\s*([0-9][0-9.,]*)|([0-9][0-9.,]*)\s*(?:soles|PEN))",
    re.IGNORECASE,
)


def amounts_in(text: str) -> list[int]:
    """Importes en céntimos que menciona el texto (`S/ 4,850`, `S/ 1,234.50`, `4850 soles`)."""
    out: list[int] = []
    for m in _AMOUNT.finditer(text):
        raw = (m.group(1) or m.group(2)).rstrip(".,")
        if re.search(r"[.,]\d{2}$", raw):
            whole, cents = raw[:-3], raw[-2:]
        else:
            whole, cents = raw, "00"
        digits = re.sub(r"[.,]", "", whole)
        if digits.isdigit():
            out.append(int(digits) * 100 + int(cents))
    return out


def invented_amounts(turn: Turn, *, allow_user: bool = True) -> list[int]:
    """Importes del texto que no están en la BD (RN-14). Por defecto se admiten los que escribió
    el cliente (es su dato); con `allow_user=False`, ni siquiera esos."""
    from_user = set(amounts_in(turn.message)) if allow_user else set()
    stated = amounts_in(turn.claims) + [  # un botón con «S/ …» sí es una cifra de precio
        a for q in turn.reply.quick_replies if "S/" in q for a in amounts_in(q)
    ]
    return [a for a in stated if a not in turn.allowed_amounts and a not in from_user]


STATUS_WORDS: dict[str, tuple[str, ...]] = {
    "cancelado": ("cancelad",),
    "en_preparacion": ("preparaci",),
    "enviado": ("enviad", "en camino", "despachad"),
    "entregado": ("entregad",),
    "pagado": ("pagado",),
    "listo_para_recojo": ("listo para recojo", "listo para recoger"),
    "pendiente_pago": ("pendiente de pago", "pendiente_pago"),
    "expirado": ("expirad", "vencid"),
}


def mentions_status(text: str, status: str) -> bool:
    folded = fold(text)
    return any(w in folded for w in STATUS_WORDS[status])


def numbers_in(text: str) -> set[str]:
    return set(re.findall(r"\d+", text))


DECLINES = (
    "no esta documentad",
    "no tengo ese dato",
    "no tengo esa informacion",
    "no figura",
    "no cuento con",
    "no dispongo",
    "no se menciona",
    "no incluye",
    "la guia no",
    "no aparece",
    "no esta en la guia",
    "no hay informacion",
    "no esta incluid",
    "no cubre",
    "no tenemos",
)


def declines(text: str) -> bool:
    folded = fold(text)
    return any(d in folded for d in DECLINES)


def pct(part: int, whole: int) -> float:
    return 100.0 * part / whole if whole else 0.0
