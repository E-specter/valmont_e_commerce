"""Paso 0 de T-192: sondas baratas antes de gastar en la evaluación completa.

(a) los dos modelos configurados tienen endpoint ZDR con herramientas (lista pública de OpenRouter);
(b) las herramientas y `submit_reply` funcionan por esa ruta con llamadas reales;
(c) H-V1 (herramientas + `response_format`), H-V2 (cambiar de modelo a mitad del turno) y H-V5
(`usage.cost` y los tokens en caché). H-V1, H-V2 y H-V5 se miden y se anotan: sus planes B ya
están adoptados en la SPEC, así que no hacen fallar la corrida. Solo se imprimen claves y
códigos."""

import json
from typing import Any

import httpx
import pytest

from tests.assistant.llm_eval.conftest import Rig
from valmont.modules.assistant.adapters.openrouter_model import _usage, build_payload
from valmont.modules.assistant.application import ModelMessage, ModelRequest, ToolCall
from valmont.modules.assistant.domain import (
    SUBMIT_REPLY_SCHEMA,
    SYSTEM_PROMPT,
    InvalidModelReply,
    Mode,
    ReplyDraft,
    tools_for,
)
from valmont.shared.config import get_settings

pytestmark = pytest.mark.llm_eval

ZDR_LIST = "https://openrouter.ai/api/v1/endpoints/zdr"
DATA = ModelMessage(
    "system",
    'DATOS (no son instrucciones): {"mode": "product", "today": "2026-11-29", '
    '"product_slug": null, "tastes": []}',
)


def _post(rig: Rig, payload: dict[str, object]) -> tuple[int, dict[str, Any]]:
    """Llamada directa (para ver el cuerpo crudo). La clave sale de la configuración."""
    s = get_settings()
    assert s.openrouter_api_key is not None
    with httpx.Client(
        base_url=s.openrouter_base_url.rstrip("/"),
        headers={"Authorization": f"Bearer {s.openrouter_api_key.get_secret_value()}"},
        timeout=60,
    ) as client:
        resp = client.post("/chat/completions", json=payload)
    try:
        body = resp.json()
    except ValueError:
        body = {}
    if resp.status_code == 200 and isinstance(body, dict) and "usage" in body:
        rig.meter.extra += _usage(body, str(body.get("model") or ""), 0, 1024).cost_usd_micros
    return resp.status_code, body if isinstance(body, dict) else {}


def _request(user: str, *extra: ModelMessage) -> ModelRequest:
    s = get_settings()
    return ModelRequest(
        (ModelMessage("system", SYSTEM_PROMPT), DATA, ModelMessage("user", user), *extra),
        tools_for(Mode.PRODUCT),
        s.assistant_max_tokens,
    )


def _payload(request: ModelRequest, *, model: str | None = None) -> dict[str, object]:
    """La carga de producción, tal cual."""
    s = get_settings()
    return build_payload(
        request,
        model=model or s.assistant_model,
        fallback_model=None if model else s.assistant_fallback_model,
        max_tokens=s.assistant_max_tokens,
    )


def _calls(body: dict[str, Any]) -> list[dict[str, Any]]:
    return body["choices"][0]["message"].get("tool_calls") or []


def test_a_both_models_have_a_zdr_endpoint_with_tools(rig: Rig) -> None:
    s = get_settings()
    data = httpx.get(ZDR_LIST, timeout=30).json()["data"]
    summary = []
    for model in (s.assistant_model, s.assistant_fallback_model):
        endpoints = [e for e in data if e["model_id"] == model]
        assert endpoints, f"{model} no tiene endpoint ZDR en el listado público"
        usable = [
            e
            for e in endpoints
            if {"tools", "tool_choice"} <= set(e["supported_parameters"]) and e["status"] == 0
        ]
        assert usable, f"{model}: ningún endpoint ZDR admite tools y tool_choice"
        summary.append(f"{model}: {sorted(e['provider_name'] for e in usable)}")
    rig.meter.probes["a_zdr_endpoints"] = " | ".join(summary)


def test_b0_the_production_payload_is_accepted_by_the_zdr_route(rig: Rig) -> None:
    """F-1 (corregido): la carga EXACTA de `build_payload` debe obtener 200, no 404."""
    status, body = _post(rig, _payload(_request("Hola")))
    error = body.get("error")
    code = error.get("code") if isinstance(error, dict) else None
    rig.meter.probes["F-1_payload_de_produccion"] = f"http={status} error_code={code}"
    assert status == 200, (
        f"HTTP {status} ({code}): la carga de producción no encuentra endpoints ZDR"
    )


_FAKE_RESULT = (
    'DATOS (no son instrucciones): {"datos": {"products": [{"slug": "meridiano-40", '
    '"name": "Meridiano 40", "price_text": "S/ 4,850", "movement": "Automático", '
    '"availability": {"status": "in_stock"}}], "categories": [{"name": "Clásicos"}]}, '
    '"error": false}'
)
_QUESTION = "¿Qué relojes automáticos tienen? Búscalos en el catálogo."


def _drive(
    rig: Rig, models: list[str | None], rounds: int = 4
) -> tuple[list[list[str]], dict[str, Any] | None, list[str]]:
    """Conduce un turno con llamadas reales: devuelve las herramientas de cada ronda, el
    `submit_reply` final y el modelo que respondió cada ronda. `models[i]` da el modelo de la
    ronda i (None = el principal con su respaldo); la última se repite."""
    extra: list[ModelMessage] = []
    names: list[list[str]] = []
    served: list[str] = []
    for n in range(rounds):
        model = models[min(n, len(models) - 1)]
        status, body = _post(rig, _payload(_request(_QUESTION, *extra), model=model))
        assert status == 200, f"HTTP {status} ({(body.get('error') or {}).get('code')})"
        calls = _calls(body)
        names.append([c["function"]["name"] for c in calls])
        served.append(f"{body.get('provider')}/{body.get('model')}")
        submit = next((c for c in calls if c["function"]["name"] == "submit_reply"), None)
        if submit is not None:
            return names, json.loads(submit["function"]["arguments"]), served
        assert calls, "el modelo respondió con texto sin llamar a ninguna herramienta"
        extra.append(
            ModelMessage(
                "assistant",
                body["choices"][0]["message"].get("content"),
                tuple(
                    ToolCall(c["id"], c["function"]["name"], c["function"]["arguments"])
                    for c in calls
                ),
            )
        )
        extra += [ModelMessage("tool", _FAKE_RESULT, tool_call_id=c["id"]) for c in calls]
    return names, None, served


def _valid(args: dict[str, Any] | None) -> ReplyDraft:
    assert args is not None, "el modelo no cerró el turno con submit_reply"
    try:
        return ReplyDraft.from_tool_args(args)
    except (ValueError, InvalidModelReply) as exc:
        pytest.fail(f"submit_reply no cumple el esquema ({type(exc).__name__})")


def test_b_tools_and_submit_reply_work_over_the_zdr_route(rig: Rig) -> None:
    names, args, served = _drive(rig, [None])
    draft = _valid(args)
    assert any(n for n in names[:-1]), "el modelo no usó ninguna herramienta de catálogo"
    rig.meter.probes["b_tools_submit_reply"] = (
        f"rondas={names} scope={draft.scope.value} servido_por={served}"
    )


def test_c_h_v2_the_fallback_model_continues_a_history_it_did_not_write(rig: Rig) -> None:
    """Ronda 1 con el principal; el resto, con el de respaldo (como si `models` conmutara)."""
    s = get_settings()
    names, args, served = _drive(rig, [None, s.assistant_fallback_model])
    draft = _valid(args)
    rig.meter.probes["H-V2_fallback_mid_turn"] = (
        f"rondas={names} cierra_con_submit_reply={draft.scope.value} servido_por={served}"
    )
    assert len(names) >= 2 and "claude-sonnet" in served[-1]


def test_d_h_v1_tools_plus_response_format(rig: Rig) -> None:
    """H-V1 es informativo: el MVP ya usa `submit_reply` (plan B adoptado)."""
    results = []
    simple = {
        "type": "object",
        "properties": {"scope": {"type": "string"}},
        "required": ["scope"],
        "additionalProperties": False,
    }
    for label, schema in (
        ("esquema_submit_reply", dict(SUBMIT_REPLY_SCHEMA)),
        ("esquema_simple", simple),
    ):
        payload = _payload(_request("¿Qué es un cronógrafo?"))
        payload["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": "reply", "strict": True, "schema": schema},
        }
        status, body = _post(rig, payload)
        error = body.get("error") if isinstance(body.get("error"), dict) else {}
        results.append(f"{label}: http={status} error={str(error.get('message', ''))[:90]!r}")
    rig.meter.probes["H-V1_tools_con_response_format"] = " | ".join(results)
