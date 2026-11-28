"""Errores del proveedor, falla cerrado, respaldo y secretos (SPEC R12, R9; CA-ASSISTANT-22 a 24).

Reglas que fijan estas pruebas:
- toda solicitud que sale (también el reintento) lleva el bloque `provider` con ZDR;
- ante la falta de un endpoint ZDR o un 401/402/403/404/429 no hay segundo intento; ante 5xx o
  plazo, a lo más uno, con el mismo ZDR;
- ni la clave, ni el cuerpo del proveedor, ni el contenido de la solicitud llegan al log ni a las
  excepciones."""

import json
import logging
import time
from typing import Any

import httpx
import pytest

from tests.assistant.openrouter_helpers import (
    CANARY_BODY,
    CANARY_REQUEST,
    CRED,
    FALLBACK,
    PRIMARY,
    Wire,
    assert_zdr,
    exception_text,
    json_response,
    log_text,
    make_model,
    make_request,
    ok_json,
    raw_response,
    tool_call_json,
)
from valmont.modules.assistant.domain import (
    AssistantError,
    InvalidModelReply,
    ProviderRefused,
    ProviderUnavailable,
)


@pytest.fixture(autouse=True)
def _no_backoff(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(time, "sleep", lambda _s: None)


def error_body(status: int) -> dict[str, Any]:
    return {"error": {"code": status, "message": f"{CANARY_BODY} {CRED}"}}


def fail(wire: Wire, **overrides: Any) -> ProviderUnavailable:
    with pytest.raises(AssistantError) as caught:
        make_model(wire, **overrides).complete(make_request(user_text=CANARY_REQUEST))
    assert isinstance(caught.value, ProviderUnavailable), caught.value
    return caught.value


# --- Éxito: lectura de la respuesta ---
def test_text_answer_is_parsed() -> None:
    wire = Wire(json_response(200, ok_json(content="Hola", provider="Google Vertex")))
    result = make_model(wire).complete(make_request())
    assert result.message.role == "assistant"
    assert (result.message.content, result.message.tool_calls) == ("Hola", ())
    assert (result.finish_reason, result.model, result.served_by) == (
        "stop",
        PRIMARY,
        "Google Vertex",
    )


def test_tool_calls_keep_id_name_and_the_raw_arguments_string() -> None:
    raw = '{"query": "aurum", "limit": 3}'
    body = ok_json(
        content=None,
        finish="tool_calls",
        tool_calls=[
            tool_call_json("search_products", raw, "call_a"),
            tool_call_json("x", "{}", "b"),
        ],
    )
    result = make_model(Wire(json_response(200, body))).complete(make_request())
    first, second = result.message.tool_calls
    assert (first.id, first.name, first.arguments) == ("call_a", "search_products", raw)
    assert (second.id, second.name, second.arguments) == ("b", "x", "{}")
    assert result.message.content is None
    assert result.finish_reason == "tool_calls"


def test_the_answering_model_is_reported_not_the_configured_one() -> None:
    """Con `models`, OpenRouter puede responder con el respaldo: se registra el real (SPEC §8.4)."""
    wire = Wire(json_response(200, ok_json(model=FALLBACK)))
    assert make_model(wire).complete(make_request()).model == FALLBACK


def test_missing_model_and_provider_fall_back_to_configuration() -> None:
    wire = Wire(json_response(200, ok_json(model=None)))
    result = make_model(wire).complete(make_request())
    assert result.model == PRIMARY and result.served_by is None


def test_length_finish_is_returned_for_the_loop_to_decide() -> None:
    wire = Wire(json_response(200, ok_json(finish="length")))
    assert make_model(wire).complete(make_request()).finish_reason == "length"


# --- Falla cerrado: ZDR ---
def test_no_zdr_endpoint_is_a_degrading_error_and_never_retried_without_zdr() -> None:
    body = {"error": {"code": 404, "message": "No endpoints found matching your data policy"}}
    wire = Wire(json_response(404, body), json_response(200, ok_json()))
    error = fail(wire)
    assert error.reason == "no_zdr_endpoint"
    assert len(wire.requests) == 1
    for sent in wire.bodies():
        assert_zdr(sent)


@pytest.mark.parametrize("status", [400, 401, 402, 403, 404, 408, 413, 422, 429])
def test_client_errors_degrade_without_a_second_attempt(status: int) -> None:
    wire = Wire(json_response(status, error_body(status)), json_response(200, ok_json()))
    fail(wire)
    assert len(wire.requests) == 1  # nada de respaldo infinito ni de reintento sin ZDR


@pytest.mark.parametrize("status", [401, 403])
def test_auth_errors_report_auth_and_log_only_the_class(
    status: int, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    wire = Wire(json_response(status, error_body(status)))
    assert fail(wire).reason == "auth"
    text = log_text(caplog)
    assert any(r.levelno >= logging.WARNING for r in caplog.records)
    assert str(status) in text or "auth" in text.lower()
    assert CANARY_BODY not in text and CRED not in text and CANARY_REQUEST not in text


@pytest.mark.parametrize("status", [500, 502, 503, 504, 529])
def test_server_errors_retry_at_most_once_and_always_with_zdr(status: int) -> None:
    wire = Wire(json_response(status, error_body(status)))
    fail(wire)
    assert 1 <= len(wire.requests) <= 2
    for sent in wire.bodies():
        assert_zdr(sent)
        assert "models" in sent  # el respaldo configurado viaja también en el reintento


def test_a_retry_after_a_5xx_may_succeed_and_keeps_zdr() -> None:
    wire = Wire(json_response(503, error_body(503)), json_response(200, ok_json(content="ok")))
    try:
        result = make_model(wire).complete(make_request())
        assert result.message.content == "ok"
    except ProviderUnavailable:
        pass  # un cliente sin reintento también cumple el contrato
    assert len(wire.requests) <= 2
    for sent in wire.bodies():
        assert_zdr(sent)


def test_the_retry_sends_the_same_body_as_the_first_attempt() -> None:
    wire = Wire(json_response(500, error_body(500)), json_response(200, ok_json()))
    try:
        make_model(wire).complete(make_request())
    except ProviderUnavailable:
        pass
    bodies = wire.bodies()
    assert all(b == bodies[0] for b in bodies)


@pytest.mark.parametrize(
    "error",
    [
        httpx.ReadTimeout("t"),
        httpx.ConnectTimeout("t"),
        httpx.WriteTimeout("t"),
        httpx.PoolTimeout("t"),
        httpx.ConnectError("c"),
        httpx.ReadError("r"),
        httpx.RemoteProtocolError("p"),
    ],
    ids=lambda e: type(e).__name__,
)
def test_timeouts_and_connection_failures_degrade_and_keep_zdr(error: Exception) -> None:
    wire = Wire(error)
    result = fail(wire)
    assert isinstance(result.reason, str) and result.reason
    assert 1 <= len(wire.requests) <= 2
    for sent in wire.bodies():
        assert_zdr(sent)
    assert CRED not in exception_text(result)


def test_a_200_carrying_an_error_object_is_treated_as_that_error() -> None:
    body = {"error": {"code": 404, "message": f"sin endpoints {CANARY_BODY}"}}
    wire = Wire(json_response(200, body), json_response(200, ok_json()))
    assert fail(wire).reason == "no_zdr_endpoint"
    assert len(wire.requests) == 1


def test_a_200_with_a_non_integer_error_code_still_degrades() -> None:
    wire = Wire(json_response(200, {"error": {"code": "boom", "message": CANARY_BODY}}))
    fail(wire)


# --- Respuestas inválidas ---
@pytest.mark.parametrize(
    "content",
    [
        "esto no es json " + CANARY_BODY,
        "",
        "[]",
        "null",
        "{}",
        '{"choices": []}',
        '{"choices": [{}]}',
        '{"choices": [{"message": null}]}',
        '{"choices": [{"message": "texto"}]}',
        '{"choices": "x"}',
        '{"choices": [null]}',
        '{"choices": [{"message": {"tool_calls": [{"id": "a"}]}}]}',
        '{"choices": [{"message": {"tool_calls": [{"id": "a", "function": null}]}}]}',
        '{"choices": [{"message": {"tool_calls": "x"}}]}',
    ],
)
def test_malformed_200_responses_raise_a_domain_error_never_a_raw_exception(content: str) -> None:
    wire = Wire(raw_response(200, content))
    with pytest.raises((ProviderUnavailable, InvalidModelReply)) as caught:
        make_model(wire).complete(make_request(user_text=CANARY_REQUEST))
    assert CANARY_BODY not in exception_text(caught.value)
    for sent in wire.bodies():
        assert_zdr(sent)


def test_non_json_content_type_with_html_body_degrades() -> None:
    wire = Wire(raw_response(200, f"<html>{CANARY_BODY}</html>", "text/html"))
    with pytest.raises((ProviderUnavailable, InvalidModelReply)) as caught:
        make_model(wire).complete(make_request())
    assert CANARY_BODY not in exception_text(caught.value)


def test_content_filter_is_a_refusal() -> None:
    wire = Wire(json_response(200, ok_json(content=CANARY_BODY, finish="content_filter")))
    with pytest.raises(ProviderRefused) as caught:
        make_model(wire).complete(make_request())
    assert CANARY_BODY not in exception_text(caught.value)
    assert len(wire.requests) == 1


# --- Respaldo ---
def test_fallback_is_the_providers_job_and_carries_the_same_policy() -> None:
    """El respaldo viaja en `models`, dentro de la misma solicitud, con el mismo `provider`."""
    wire = Wire(json_response(200, ok_json(model=FALLBACK, provider="Amazon Bedrock")))
    result = make_model(wire).complete(make_request())
    (sent,) = wire.bodies()
    assert sent["models"] == [PRIMARY, FALLBACK]
    assert_zdr(sent)
    assert (result.model, result.served_by) == (FALLBACK, "Amazon Bedrock")


def test_a_client_side_second_request_never_drops_the_policy_or_loops() -> None:
    wire = Wire(json_response(503, error_body(503)), json_response(529, error_body(529)))
    fail(wire)
    assert len(wire.requests) <= 2
    for sent in wire.bodies():
        assert_zdr(sent)


# --- Secretos y privacidad en logs y excepciones ---
SCENARIOS = {
    "auth": lambda: Wire(json_response(401, error_body(401))),
    "no_credit": lambda: Wire(json_response(402, error_body(402))),
    "no_endpoint": lambda: Wire(json_response(404, error_body(404))),
    "rate": lambda: Wire(json_response(429, error_body(429))),
    "server": lambda: Wire(json_response(500, error_body(500))),
    "overload": lambda: Wire(json_response(529, error_body(529))),
    "timeout": lambda: Wire(httpx.ReadTimeout(f"{CANARY_BODY} {CRED}")),
    "connect": lambda: Wire(httpx.ConnectError(f"{CANARY_BODY} {CRED}")),
    "bad_json": lambda: Wire(raw_response(200, f"no-json {CANARY_BODY} {CRED}")),
    "no_choices": lambda: Wire(json_response(200, {"note": CANARY_BODY, "k": CRED})),
    "200_error": lambda: Wire(json_response(200, error_body(402))),
    "filter": lambda: Wire(
        json_response(200, ok_json(content=CANARY_BODY, finish="content_filter"))
    ),
}


@pytest.mark.parametrize("scenario", sorted(SCENARIOS))
def test_neither_logs_nor_exceptions_leak_the_key_the_body_or_the_request(
    scenario: str, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    wire = SCENARIOS[scenario]()
    with pytest.raises(AssistantError) as caught:
        make_model(wire).complete(make_request(user_text=CANARY_REQUEST))
    text = log_text(caplog) + exception_text(caught.value)
    for secret in (CRED, CANARY_BODY, CANARY_REQUEST):
        assert secret not in text, f"{secret!r} filtrado en {scenario}"
    for sent in wire.bodies():
        assert_zdr(sent)


def test_a_successful_call_logs_no_content_and_no_key(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    body = ok_json(content=CANARY_BODY, usage={"prompt_tokens": 5, "completion_tokens": 5})
    make_model(Wire(json_response(200, body))).complete(make_request(user_text=CANARY_REQUEST))
    text = log_text(caplog)
    for secret in (CRED, CANARY_BODY, CANARY_REQUEST):
        assert secret not in text


def test_the_key_is_not_in_repr_str_or_attributes_dump() -> None:
    model = make_model(Wire())
    assert CRED not in repr(model) and CRED not in str(model)
    assert CRED not in json.dumps({k: str(v) for k, v in vars(model).items() if k != "_client"})


def test_hostile_error_body_echoing_the_key_does_not_reach_the_reason() -> None:
    wire = Wire(json_response(401, {"error": {"message": f"invalid key {CRED}"}}))
    error = fail(wire)
    assert CRED not in error.reason and CRED not in exception_text(error)


def test_the_second_attempt_never_removes_the_provider_block_whatever_the_failure() -> None:
    for build in SCENARIOS.values():
        wire = build()
        with pytest.raises(AssistantError):
            make_model(wire).complete(make_request())
        assert len(wire.requests) <= 2
        for sent in wire.bodies():
            assert_zdr(sent)
