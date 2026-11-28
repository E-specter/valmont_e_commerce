"""Cliente de OpenRouter (API compatible con OpenAI): ZDR estricto que falla cerrado (R12, §8)."""

import json
import logging
import math
from collections.abc import Mapping
from typing import Any

import httpx

from valmont.modules.assistant.application import (
    ModelMessage,
    ModelRequest,
    ModelResponse,
    ModelUsage,
    ToolCall,
)
from valmont.modules.assistant.domain import ProviderRefused, ProviderUnavailable

logger = logging.getLogger("valmont.assistant")

# USD por millón de tokens: (entrada, salida, caché leída). Fuente: GET /api/v1/models, 2026-11-28.
# Modelo desconocido = el más caro (nunca se subestima el gasto).
PRICES_USD_PER_MTOK: Mapping[str, tuple[float, float, float]] = {
    "anthropic/claude-haiku-5.5": (0.1, 0.5, 0.01),
    "anthropic/claude-sonnet-5.5": (2.0, 10.0, 0.1),
}
_MOST_EXPENSIVE = max(PRICES_USD_PER_MTOK.values(), key=lambda p: p[1])


def _wire_message(m: ModelMessage, *, cache: bool) -> dict[str, object]:
    if m.role == "tool":
        return {"role": "tool", "tool_call_id": m.tool_call_id, "content": m.content or ""}
    if m.role == "assistant" and m.tool_calls:
        return {
            "role": "assistant",
            "content": m.content,
            "tool_calls": [
                {
                    "id": c.id,
                    "type": "function",
                    "function": {"name": c.name, "arguments": c.arguments},
                }
                for c in m.tool_calls
            ],
        }
    if cache:
        block = {"type": "text", "text": m.content or "", "cache_control": {"type": "ephemeral"}}
        return {"role": m.role, "content": [block]}
    return {"role": m.role, "content": m.content or ""}


def build_payload(
    request: ModelRequest,
    *,
    model: str,
    fallback_model: str | None,
    max_tokens: int,
    max_price_prompt: float | None = None,
    max_price_completion: float | None = None,
) -> dict[str, object]:
    """Carga de SPEC §8.2. El bloque `provider` es fijo: ninguna entrada puede quitar el ZDR."""
    messages = [
        _wire_message(m, cache=(i == 0 and m.role == "system"))
        for i, m in enumerate(request.messages)
    ]
    provider: dict[str, object] = {
        "zdr": True,
        "data_collection": "deny",
        "require_parameters": True,
        "allow_fallbacks": True,
    }
    max_price = {
        k: v
        for k, v in (("prompt", max_price_prompt), ("completion", max_price_completion))
        if v is not None
    }
    if max_price:
        provider["max_price"] = max_price
    payload: dict[str, object] = {
        "model": model,
        "messages": messages,
        "tools": [
            {
                "type": "function",
                "function": {
                    "name": t.name,
                    "description": t.description,
                    "parameters": dict(t.input_schema),
                },
            }
            for t in request.tools
        ],
        "tool_choice": "auto",
        "parallel_tool_calls": False,
        "max_tokens": max_tokens,  # el tope del cliente manda sobre el del dominio
        "provider": provider,
    }
    if fallback_model:
        payload["models"] = [model, fallback_model]
    return payload


def _num(value: object, cap: float) -> float | None:
    """Número finito en [0, cap]; cualquier otra cosa (NaN, Infinity, negativo, bool) es ausente."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    try:
        x = float(value)
    except OverflowError:
        return None
    return x if math.isfinite(x) and 0 <= x <= cap else None


def _usage(body: Mapping[str, Any], model: str, est_prompt: int, max_tokens: int) -> ModelUsage:
    """Sin `usage` válido NO se suma 0 (eso esquivaría el freno de coste): se estima de forma
    conservadora, con los tokens de entrada estimados más `max_tokens` de salida, al precio del
    modelo más caro de la tabla."""
    raw = body.get("usage")
    u: Mapping[str, Any] = raw if isinstance(raw, Mapping) else {}
    prompt, completion = _num(u.get("prompt_tokens"), 1e7), _num(u.get("completion_tokens"), 1e7)
    details = u.get("prompt_tokens_details")
    cached = _num(details.get("cached_tokens"), 1e7) if isinstance(details, Mapping) else 0
    cost = _num(u.get("cost"), 100)  # USD por llamada: más de 100 no es creíble
    if prompt is not None and completion is not None:
        cached = min(cached or 0, prompt)
        if cost is not None:
            micros = round(cost * 1_000_000)
        else:
            p_in, p_out, p_cache = PRICES_USD_PER_MTOK.get(model, _MOST_EXPENSIVE)
            micros = round((prompt - cached) * p_in + cached * p_cache + completion * p_out)
        return ModelUsage(int(prompt), int(completion), int(cached), micros)
    p_in, p_out, _ = _MOST_EXPENSIVE
    return ModelUsage(est_prompt, max_tokens, 0, round(est_prompt * p_in + max_tokens * p_out))


def _fail(status: int) -> ProviderUnavailable:
    """Traduce por clase de error; nunca incluye el cuerpo del proveedor."""
    if status in (401, 403):
        logger.error("openrouter_auth_error status=%s", status)  # clave inválida o sin permiso
        return ProviderUnavailable("auth")
    reason = {402: "no_credit", 404: "no_zdr_endpoint", 429: "rate_limited"}.get(status)
    if reason is None:
        reason = "provider_error" if status >= 500 else "bad_request"
    return ProviderUnavailable(reason)


class OpenRouterModel:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str,
        model: str,
        fallback_model: str | None,
        max_tokens: int,
        timeout_s: float,
        max_price_prompt: float | None = None,
        max_price_completion: float | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._model = model
        self._fallback = fallback_model
        self._max_tokens = max_tokens
        self._max_price = (max_price_prompt, max_price_completion)
        self._client = httpx.Client(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=timeout_s,
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def __repr__(self) -> str:
        return f"OpenRouterModel(model={self._model!r})"

    def complete(self, request: ModelRequest) -> ModelResponse:
        payload = build_payload(
            request,
            model=self._model,
            fallback_model=self._fallback,
            max_tokens=self._max_tokens,
            max_price_prompt=self._max_price[0],
            max_price_completion=self._max_price[1],
        )
        for attempt in (1, 2):  # ≤ 1 reintento, solo ante 5xx o tiempo; siempre con el mismo ZDR
            try:
                resp = self._client.post("/chat/completions", json=payload)
            except httpx.TimeoutException:
                reason = "timeout"
            except httpx.HTTPError:
                raise ProviderUnavailable("connection") from None
            else:
                if resp.status_code < 500:
                    return self._parse(resp, payload)
                reason = "provider_error"
            if attempt == 2:
                raise ProviderUnavailable(reason)
        raise AssertionError("unreachable")  # pragma: no cover

    def _parse(self, resp: httpx.Response, payload: Mapping[str, object]) -> ModelResponse:
        if resp.status_code != 200:
            raise _fail(resp.status_code)
        try:
            body = resp.json()
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            raise ProviderUnavailable("invalid_response") from None
        err = body.get("error")  # OpenRouter puede devolver 200 con {"error": {...}}
        if err:
            code = err.get("code") if isinstance(err, Mapping) else None
            raise _fail(code if isinstance(code, int) else 500)
        try:
            choice = body["choices"][0]
            raw = choice["message"]
            finish = str(choice.get("finish_reason") or "")
            calls = tuple(
                ToolCall(str(c["id"]), str(c["function"]["name"]), str(c["function"]["arguments"]))
                for c in raw.get("tool_calls") or ()
            )
            content = raw.get("content")
            content = content if isinstance(content, str) else None
        except KeyError, IndexError, TypeError, AttributeError:
            raise ProviderUnavailable("invalid_response") from None
        if finish == "content_filter":
            raise ProviderRefused("content_filter")
        model = str(body.get("model") or self._model)
        served = body.get("provider")
        return ModelResponse(
            ModelMessage("assistant", content, calls),
            finish,
            _usage(body, model, len(json.dumps(payload)) // 3, self._max_tokens),
            model,
            served if isinstance(served, str) else None,
        )
