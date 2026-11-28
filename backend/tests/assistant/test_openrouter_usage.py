"""Uso y coste por llamada (SPEC §8.4, R8; CA-ASSISTANT-20 parte del cliente): `usage` rellena
`ModelUsage`; el coste real sale de la respuesta y, si falta, de `PRICES_USD_PER_MTOK`; modelo
desconocido = el más caro; lectura tolerante. Un `usage` hostil no rompe el presupuesto."""

from typing import Any

import pytest

from tests.assistant.openrouter_helpers import (
    FALLBACK,
    PRIMARY,
    Wire,
    json_response,
    make_model,
    make_request,
    ok_json,
    raw_response,
)
from valmont.modules.assistant.adapters.openrouter_model import PRICES_USD_PER_MTOK
from valmont.modules.assistant.application import ModelResponse
from valmont.modules.assistant.domain import AssistantError, ProviderUnavailable


def run(usage: dict[str, Any] | None, model: str | None = PRIMARY) -> ModelResponse:
    body = ok_json(model=model, usage=usage)
    if usage is None:
        del body["usage"]
    return make_model(Wire(json_response(200, body))).complete(make_request())


def expected_micros(model: str, prompt: int, completion: int, cached: int = 0) -> float:
    price_in, price_out, price_cache = PRICES_USD_PER_MTOK[model]
    # USD por millón de tokens = micro-USD por token
    return (prompt - cached) * price_in + cached * price_cache + completion * price_out


# --- Tabla de precios ---
def test_prices_table_covers_the_default_models_with_sane_values() -> None:
    for model in (PRIMARY, FALLBACK):
        entry = PRICES_USD_PER_MTOK[model]
        assert len(entry) == 3 and all(isinstance(p, float | int) and p > 0 for p in entry)
        assert entry[2] <= entry[0]  # leer de caché no cuesta más que la entrada


# --- Coste real de la respuesta ---
def test_usage_fields_and_provider_cost_are_read() -> None:
    result = run(
        {
            "prompt_tokens": 1200,
            "completion_tokens": 300,
            "cost": 0.25,
            "prompt_tokens_details": {"cached_tokens": 800},
        }
    )
    usage = result.usage
    assert (usage.prompt_tokens, usage.completion_tokens, usage.cached_tokens) == (1200, 300, 800)
    assert abs(usage.cost_usd_micros - 250_000) <= 1


def test_the_reported_cost_wins_over_the_price_table() -> None:
    result = run({"prompt_tokens": 1_000_000, "completion_tokens": 1_000_000, "cost": 0.002})
    assert abs(result.usage.cost_usd_micros - 2000) <= 1


@pytest.mark.parametrize(
    "usage",
    [
        {"prompt_tokens": 10, "completion_tokens": 5, "cost": 0.5, "prompt_tokens_details": None},
        {"prompt_tokens": 10, "completion_tokens": 5, "cost": 0.5, "prompt_tokens_details": {}},
        {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "cost": 0.5,
            "prompt_tokens_details": {"cached_tokens": None},
        },
        {
            "prompt_tokens": 10,
            "completion_tokens": 5,
            "cost": 0.5,
            "cost_details": {"upstream_inference_cost": 0.4},
            "is_byok": False,
            "something_new": [1, 2],
        },
    ],
)
def test_missing_or_unexpected_cache_and_cost_fields_are_tolerated(usage: dict[str, Any]) -> None:
    result = run(usage)
    assert result.usage.cached_tokens == 0
    assert abs(result.usage.cost_usd_micros - 500_000) <= 1


# --- Sin coste en la respuesta: tabla de precios ---
def test_missing_cost_uses_the_price_table_for_the_model() -> None:
    result = run({"prompt_tokens": 100_000, "completion_tokens": 20_000}, PRIMARY)
    assert abs(result.usage.cost_usd_micros - expected_micros(PRIMARY, 100_000, 20_000)) <= 2


def test_the_price_comes_from_the_model_that_answered_not_the_configured_one() -> None:
    cheap = run({"prompt_tokens": 100_000, "completion_tokens": 20_000}, PRIMARY)
    served_by_fallback = run({"prompt_tokens": 100_000, "completion_tokens": 20_000}, FALLBACK)
    assert PRICES_USD_PER_MTOK[FALLBACK] > PRICES_USD_PER_MTOK[PRIMARY]
    assert served_by_fallback.usage.cost_usd_micros > cheap.usage.cost_usd_micros
    expected = expected_micros(FALLBACK, 100_000, 20_000)
    assert abs(served_by_fallback.usage.cost_usd_micros - expected) <= 2


def test_cached_tokens_are_priced_with_the_cache_rate() -> None:
    usage = {
        "prompt_tokens": 100_000,
        "completion_tokens": 0,
        "prompt_tokens_details": {"cached_tokens": 80_000},
    }
    result = run(usage, PRIMARY)
    full = run({"prompt_tokens": 100_000, "completion_tokens": 0}, PRIMARY)
    assert result.usage.cached_tokens == 80_000
    assert result.usage.cost_usd_micros < full.usage.cost_usd_micros


def test_an_unknown_model_is_charged_as_the_most_expensive_known_one() -> None:
    tokens = {"prompt_tokens": 50_000, "completion_tokens": 50_000}
    unknown = run(tokens, "otro/modelo-que-no-conozco").usage.cost_usd_micros
    most_expensive = max(expected_micros(m, 50_000, 50_000) for m in PRICES_USD_PER_MTOK)
    assert unknown >= most_expensive - 2
    for model in PRICES_USD_PER_MTOK:
        assert unknown >= run(tokens, model).usage.cost_usd_micros


MAX_TOKENS = 1024
# USD por millón de tokens = micro-USD por token: la salida máxima al precio del modelo más caro
OUTPUT_FLOOR = MAX_TOKENS * max(p[1] for p in PRICES_USD_PER_MTOK.values())
DEAR_INPUT = max(p[0] for p in PRICES_USD_PER_MTOK.values())


def estimate_for(text: str) -> int:
    body = ok_json(model=PRIMARY)
    del body["usage"]
    request = make_request(user_text=text, max_tokens=MAX_TOKENS)
    return make_model(Wire(json_response(200, body))).complete(request).usage.cost_usd_micros


def test_without_usage_the_cost_is_a_conservative_estimate_never_zero() -> None:
    """Decisión del Leader: tokens de entrada estimados + `max_tokens` de salida, al precio del
    modelo más caro. Así un proveedor que omite `usage` no deja pasar gasto sin contar."""
    cost = estimate_for("Busco un reloj elegante")
    assert cost > 0
    assert cost >= OUTPUT_FLOOR - 1  # al menos la salida máxima al precio más caro


def test_the_estimate_grows_with_the_input_and_is_deterministic() -> None:
    short, long_ = estimate_for("hola"), estimate_for("reloj " * 2000)
    assert estimate_for("hola") == short
    assert long_ > short


def test_the_estimate_is_bounded_by_one_token_per_character() -> None:
    text = "reloj " * 2000
    request_chars = len(text) + 5000  # texto más el resto de la solicitud (sistema y herramientas)
    assert estimate_for(text) <= OUTPUT_FLOOR + request_chars * DEAR_INPUT * 4


def test_without_usage_the_tokens_are_non_negative_and_the_turn_is_not_broken() -> None:
    result = run(None)
    usage = result.usage
    assert min(usage.prompt_tokens, usage.completion_tokens, usage.cached_tokens) >= 0
    assert result.message.content == "Hola"


# --- Usage hostil: nunca un error crudo, nunca un coste negativo ---
HOSTILE = [
    '{"prompt_tokens": null, "completion_tokens": null, "cost": null}',
    '{"prompt_tokens": "mucho", "completion_tokens": [], "cost": "caro"}',
    '{"prompt_tokens": -5, "completion_tokens": -5, "cost": -1}',
    '{"prompt_tokens": 1e400, "completion_tokens": 1e400, "cost": 1e400}',
    '{"prompt_tokens": NaN, "completion_tokens": NaN, "cost": NaN}',
    '{"prompt_tokens": Infinity, "completion_tokens": -Infinity, "cost": Infinity}',
    '{"prompt_tokens": true, "completion_tokens": false, "cost": true}',
    '"texto"',
    "[1, 2]",
    "null",
]


@pytest.mark.parametrize("raw_usage", HOSTILE)
def test_hostile_usage_is_treated_as_absent_or_rejected_never_a_raw_error(raw_usage: str) -> None:
    """O bien se ignora el `usage` y se cobra la estimación conservadora, o bien se degrada con
    `ProviderUnavailable("invalid_response")`. Nunca una excepción cruda ni un coste de 0."""
    content = (
        '{"model": "' + PRIMARY + '", "choices": [{"finish_reason": "stop", '
        '"message": {"role": "assistant", "content": "hola"}}], "usage": ' + raw_usage + "}"
    )
    try:
        result = make_model(Wire(raw_response(200, content))).complete(make_request())
    except AssistantError as error:
        assert isinstance(error, ProviderUnavailable) and error.reason == "invalid_response"
        return
    usage = result.usage
    for value in (usage.prompt_tokens, usage.completion_tokens, usage.cached_tokens):
        assert isinstance(value, int) and 0 <= value < 10**9
    assert isinstance(usage.cost_usd_micros, int)
    assert OUTPUT_FLOOR - 1 <= usage.cost_usd_micros < 10**12
    assert result.message.content == "hola"
