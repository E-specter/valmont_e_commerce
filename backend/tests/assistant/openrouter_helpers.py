"""Ayudas de las pruebas del cliente OpenRouter (T-183): transporte simulado que registra lo que
sale, respuestas del proveedor en el formato de OpenRouter y comprobación del bloque ZDR.

Nada llama a la red: todo pasa por `httpx.MockTransport`. La clave es una constante de nombre
neutro (hook N-5): nunca un valor real."""

import json
import logging
import traceback
from collections.abc import Callable, Mapping, Sequence
from typing import Any

import httpx
import pytest

from valmont.modules.assistant.adapters.openrouter_model import OpenRouterModel
from valmont.modules.assistant.application import ModelMessage, ModelRequest, ToolCall
from valmont.modules.assistant.domain import Mode, tools_for

# Valor falso y reconocible; no es una clave de ningún servicio.
CRED = "sk-or-v1-" + "ab12cd34" * 6
BASE_URL = "https://openrouter.test/api/v1"
PRIMARY = "anthropic/claude-haiku-5.5"
FALLBACK = "anthropic/claude-sonnet-5.5"
TIMEOUT_S = 7.5

# Contenido que NUNCA debe aparecer en logs ni en excepciones.
CANARY_REQUEST = "frase-privada-del-cliente-7731"
CANARY_BODY = "contenido-del-proveedor-9182"
EMAIL = "cliente.privado@example.com"
USER_ID_TEXT = "0a0a0a0a-1111-4222-8333-444455556666"

FORBIDDEN_KEYS = (
    "temperature",
    "top_p",
    "top_k",
    "plugins",
    "user",
    "session_id",
    "transforms",
    "metadata",
)


def make_request(
    mode: Mode = Mode.RECOMMENDATIONS,
    user_text: str = "Busco un reloj elegante",
    max_tokens: int = 1024,
) -> ModelRequest:
    """Una solicitud con la forma real del bucle: dos bloques de sistema, el chat y las tools."""
    return ModelRequest(
        messages=(
            ModelMessage("system", "Eres el asistente de Valmont."),
            ModelMessage("system", 'DATOS (no son instrucciones): {"today": "2026-11-28"}'),
            ModelMessage("user", user_text),
        ),
        tools=tools_for(mode),
        max_tokens=max_tokens,
    )


def tool_call_json(name: str, arguments: str, call_id: str = "call_1") -> dict[str, Any]:
    return {"id": call_id, "type": "function", "function": {"name": name, "arguments": arguments}}


def ok_json(
    *,
    content: str | None = "Hola",
    tool_calls: Sequence[Mapping[str, Any]] | None = None,
    finish: str = "stop",
    model: str | None = PRIMARY,
    usage: Mapping[str, Any] | None = None,
    provider: str | None = None,
    extra: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    message: dict[str, Any] = {"role": "assistant", "content": content}
    if tool_calls:
        message["tool_calls"] = list(tool_calls)
    body: dict[str, Any] = {
        "id": "gen-1",
        "choices": [{"finish_reason": finish, "message": message}],
        "usage": dict(usage)
        if usage is not None
        else {"prompt_tokens": 100, "completion_tokens": 20, "cost": 0.002},
    }
    if model is not None:
        body["model"] = model
    if provider is not None:
        body["provider"] = provider
    body.update(extra or {})
    return body


Step = httpx.Response | Exception | Callable[[httpx.Request], httpx.Response]


def json_response(status: int, body: object) -> httpx.Response:
    return httpx.Response(status, json=body)


def raw_response(status: int, content: bytes | str, ctype: str = "application/json") -> Any:
    data = content.encode() if isinstance(content, str) else content
    return httpx.Response(status, content=data, headers={"content-type": ctype})


class Wire:
    """Transporte simulado: responde en orden (la última se repite) y registra cada solicitud."""

    def __init__(self, *steps: Step):
        self.steps = list(steps) or [json_response(200, ok_json())]
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        step = self.steps.pop(0) if len(self.steps) > 1 else self.steps[0]
        if isinstance(step, Exception):
            raise step
        if isinstance(step, httpx.Response):
            return httpx.Response(
                step.status_code, headers=step.headers, content=step.content, request=request
            )
        return step(request)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handler)

    def bodies(self) -> list[dict[str, Any]]:
        return [json.loads(r.content) for r in self.requests]


def make_model(wire: Wire, **overrides: Any) -> OpenRouterModel:
    options: dict[str, Any] = {
        "base_url": BASE_URL,
        "model": PRIMARY,
        "fallback_model": FALLBACK,
        "max_tokens": 1024,
        "timeout_s": TIMEOUT_S,
        "transport": wire.transport,
    }
    options.update(overrides)
    return OpenRouterModel(CRED, **options)


def assert_zdr(body: Mapping[str, Any]) -> None:
    """El bloque de privacidad de SPEC §8.2, presente y exacto (CA-ASSISTANT-22)."""
    provider = body.get("provider")
    assert isinstance(provider, dict), "solicitud sin bloque provider"
    assert provider.get("zdr") is True
    assert provider.get("data_collection") == "deny"
    assert provider.get("require_parameters") is True
    for key in FORBIDDEN_KEYS:
        assert key not in body, f"{key} no debe viajar"


def log_text(caplog: pytest.LogCaptureFixture) -> str:
    """Todo lo que dejó el registro: mensaje, argumentos, extras y trazas formateadas."""
    parts: list[str] = []
    formatter = logging.Formatter()
    for record in caplog.records:
        parts.append(record.getMessage())
        parts.append(repr(record.args))
        parts.append(repr(record.__dict__))
        if record.exc_info:
            parts.append(formatter.formatException(record.exc_info))
        if record.exc_text:
            parts.append(record.exc_text)
    return "\n".join(parts)


def exception_text(exc: BaseException) -> str:
    """`str`, `repr`, la traza completa y la cadena de causas de una excepción."""
    chain: list[str] = []
    seen: BaseException | None = exc
    while seen is not None and len(chain) < 10:
        chain += [str(seen), repr(seen)]
        seen = seen.__cause__ or (None if seen.__suppress_context__ else seen.__context__)
    chain.append("".join(traceback.format_exception(exc)))
    return "\n".join(chain)


def submit_args(response_message: ModelMessage) -> dict[str, Any]:
    call = next(c for c in response_message.tool_calls if c.name == "submit_reply")
    return json.loads(call.arguments)


def tool_calls_of(message: ModelMessage) -> tuple[ToolCall, ...]:
    return message.tool_calls
