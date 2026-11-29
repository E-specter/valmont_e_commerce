"""Carga útil hacia OpenRouter (SPEC §8.2, R12; CA-ASSISTANT-22). Sin red: `build_payload` y
`httpx.MockTransport`. El bloque `provider` con ZDR es obligatorio en toda solicitud."""

import inspect
import json
from typing import Any

import pytest

from tests.assistant.openrouter_helpers import (
    BASE_URL,
    CRED,
    EMAIL,
    FALLBACK,
    FORBIDDEN_KEYS,
    PRIMARY,
    TIMEOUT_S,
    USER_ID_TEXT,
    Wire,
    assert_zdr,
    json_response,
    make_model,
    make_request,
    ok_json,
)
from valmont.modules.assistant.adapters.openrouter_model import OpenRouterModel, build_payload
from valmont.modules.assistant.application import ModelMessage, ModelRequest, ToolCall
from valmont.modules.assistant.domain import SUBMIT_REPLY, TOOLS, Mode, tools_for


def payload(request: ModelRequest | None = None, **overrides: Any) -> dict[str, Any]:
    options: dict[str, Any] = {"model": PRIMARY, "fallback_model": FALLBACK, "max_tokens": 1024}
    options.update(overrides)
    return build_payload(request or make_request(), **options)  # type: ignore[return-value]


# --- Bloque provider: siempre, exacto, sin forma de quitarlo ---
@pytest.mark.parametrize("fallback", [FALLBACK, None])
@pytest.mark.parametrize("prices", [(None, None), (1.0, 5.0), (1.0, None), (None, 5.0)])
@pytest.mark.parametrize("mode", list(Mode))
def test_every_payload_has_the_strict_zdr_block(
    mode: Mode, prices: tuple[float | None, float | None], fallback: str | None
) -> None:
    body = payload(
        make_request(mode),
        fallback_model=fallback,
        max_price_prompt=prices[0],
        max_price_completion=prices[1],
    )
    assert_zdr(body)


def test_there_is_no_parameter_to_turn_zdr_off() -> None:
    names = set(inspect.signature(build_payload).parameters) | set(
        inspect.signature(OpenRouterModel.__init__).parameters
    )
    assert not {n for n in names if n in {"provider", "zdr", "data_collection", "extra", "kwargs"}}
    with pytest.raises(TypeError):
        build_payload(  # type: ignore[call-arg]
            make_request(), model=PRIMARY, fallback_model=None, max_tokens=10, zdr=False
        )
    with pytest.raises(TypeError):
        OpenRouterModel(  # type: ignore[call-arg]
            CRED,
            base_url=BASE_URL,
            model=PRIMARY,
            fallback_model=None,
            max_tokens=10,
            timeout_s=1,
            provider={"zdr": False},
        )


def test_the_provider_block_is_not_shared_between_payloads() -> None:
    first = payload()
    first["provider"]["zdr"] = False
    first["provider"].clear()
    assert_zdr(payload())


def test_allow_fallbacks_never_replaces_the_privacy_guards() -> None:
    provider = payload()["provider"]
    assert provider["allow_fallbacks"] is True  # SPEC §8.2: respaldo entre endpoints...
    assert (provider["zdr"], provider["data_collection"]) == (True, "deny")  # ...siempre con ZDR


def test_the_exact_provider_block_without_prices() -> None:
    assert payload()["provider"] == {
        "zdr": True,
        "data_collection": "deny",
        "require_parameters": True,
        "allow_fallbacks": True,
    }


# --- Claves de la solicitud ---
def test_exact_top_level_keys_with_fallback() -> None:
    body = payload()
    assert set(body) == {
        "model",
        "models",
        "messages",
        "tools",
        "tool_choice",
        "max_tokens",
        "provider",
    }
    assert body["model"] == PRIMARY
    assert body["models"] == [PRIMARY, FALLBACK]
    assert body["tool_choice"] == "auto"
    # T-192 (F-1): con `require_parameters` ese campo deja sin endpoints ZDR (404).
    assert "parallel_tool_calls" not in body
    assert not set(body) & set(FORBIDDEN_KEYS)


def test_models_only_with_a_configured_fallback() -> None:
    body = payload(fallback_model=None)
    assert "models" not in body
    assert body["model"] == PRIMARY


def test_max_price_only_when_configured_and_only_the_configured_part() -> None:
    assert "max_price" not in payload()["provider"]
    assert payload(max_price_prompt=1.5, max_price_completion=7.0)["provider"]["max_price"] == {
        "prompt": 1.5,
        "completion": 7.0,
    }
    assert payload(max_price_prompt=1.5)["provider"]["max_price"] == {"prompt": 1.5}


def test_max_tokens_comes_from_the_configuration_and_never_exceeds_it() -> None:
    assert payload(max_tokens=512)["max_tokens"] <= 512
    assert payload(make_request(max_tokens=4000), max_tokens=1024)["max_tokens"] <= 1024
    assert payload(make_request(max_tokens=100), max_tokens=1024)["max_tokens"] <= 1024


# --- Herramientas con su esquema exacto ---
@pytest.mark.parametrize("mode", list(Mode))
def test_tools_carry_the_exact_domain_schema_in_order(mode: Mode) -> None:
    specs = tools_for(mode)
    sent = payload(make_request(mode))["tools"]
    assert len(sent) == len(specs)
    for wire, spec in zip(sent, specs, strict=True):
        assert wire["type"] == "function"
        function = wire["function"]
        assert function["name"] == spec.name
        assert function["description"] == spec.description
        assert function["parameters"] == dict(spec.input_schema)
        assert function.get("strict") is not True  # STATUS: `strict` no se asume


def test_every_tool_of_the_domain_survives_the_translation() -> None:
    request = ModelRequest(
        (ModelMessage("user", "x"),), (*TOOLS.values(), SUBMIT_REPLY), max_tokens=1024
    )
    names = [t["function"]["name"] for t in payload(request)["tools"]]
    assert names == [*TOOLS, "submit_reply"]


def test_tool_schemas_are_json_serializable_and_untouched() -> None:
    before = json.dumps(dict(TOOLS["search_products"].input_schema), sort_keys=True)
    json.dumps(payload(make_request(Mode.RECOMMENDATIONS)))
    assert json.dumps(dict(TOOLS["search_products"].input_schema), sort_keys=True) == before


# --- Mensajes ---
def test_system_block_has_ephemeral_cache_control_and_keeps_its_text() -> None:
    request = make_request()
    messages = payload(request)["messages"]
    system = [m for m in messages if m["role"] == "system"]
    texts: list[str] = []
    cached = 0
    for message in system:
        content = message["content"]
        blocks = [{"type": "text", "text": content}] if isinstance(content, str) else content
        for block in blocks:
            texts.append(block["text"])
            if block.get("cache_control") == {"type": "ephemeral"}:
                cached += 1
    assert cached >= 1
    joined = "\n".join(texts)
    for original in (m.content for m in request.messages if m.role == "system"):
        assert original in joined
    others = [m for m in messages if m["role"] != "system"]
    assert "cache_control" not in json.dumps(others)


def test_tool_loop_messages_use_the_openai_format() -> None:
    args = '{"query": "aurum", "limit": 3}'
    request = ModelRequest(
        messages=(
            ModelMessage("system", "sistema"),
            ModelMessage("user", "hola"),
            ModelMessage("assistant", None, (ToolCall("call_9", "search_products", args),)),
            ModelMessage("tool", '{"products": []}', tool_call_id="call_9"),
            ModelMessage("user", "gracias"),
        ),
        tools=tools_for(Mode.RECOMMENDATIONS),
        max_tokens=1024,
    )
    sent = payload(request)["messages"]
    assistant = sent[2]
    assert assistant["role"] == "assistant" and not assistant.get("content")
    assert assistant["tool_calls"] == [
        {
            "id": "call_9",
            "type": "function",
            "function": {"name": "search_products", "arguments": args},
        }
    ]
    assert sent[3] == {"role": "tool", "tool_call_id": "call_9", "content": '{"products": []}'}
    assert (sent[4]["role"], sent[4]["content"]) == ("user", "gracias")


def test_personal_data_only_travels_inside_message_contents() -> None:
    request = make_request(user_text=f"Soy {EMAIL}, id {USER_ID_TEXT}")
    body = payload(request)
    rest = {k: v for k, v in body.items() if k != "messages"}
    assert EMAIL not in json.dumps(rest) and USER_ID_TEXT not in json.dumps(rest)
    for message in body["messages"]:
        assert set(message) <= {"role", "content", "tool_calls", "tool_call_id"}  # sin `name`


# --- En el cable: URL, cabeceras, cuerpo ---
def test_post_goes_to_chat_completions_with_the_key_only_in_authorization() -> None:
    wire = Wire()
    make_model(wire).complete(make_request(user_text=f"correo {EMAIL}"))
    (request,) = wire.requests
    assert request.method == "POST"
    assert str(request.url) == f"{BASE_URL}/chat/completions"
    assert request.headers["authorization"] == f"Bearer {CRED}"
    assert request.url.query == b""
    assert CRED not in str(request.url)
    assert CRED not in request.content.decode()
    others = {k: v for k, v in request.headers.items() if k != "authorization"}
    assert CRED not in json.dumps(others)
    assert EMAIL not in json.dumps(others) and USER_ID_TEXT not in json.dumps(others)
    assert not {"cookie", "x-forwarded-for", "x-user-id"} & set(others)


def test_the_body_on_the_wire_is_exactly_build_payload() -> None:
    wire = Wire()
    request = make_request()
    make_model(wire, max_price_prompt=2.0, max_price_completion=9.0).complete(request)
    expected = build_payload(
        request,
        model=PRIMARY,
        fallback_model=FALLBACK,
        max_tokens=1024,
        max_price_prompt=2.0,
        max_price_completion=9.0,
    )
    (body,) = wire.bodies()
    assert body == json.loads(json.dumps(expected))
    assert_zdr(body)
    assert not body.get("stream")


def test_the_configured_timeout_reaches_the_request() -> None:
    wire = Wire()
    make_model(wire).complete(make_request())
    timeout = wire.requests[0].extensions["timeout"]
    assert timeout["read"] == TIMEOUT_S and timeout["connect"] == TIMEOUT_S


def test_no_fallback_configured_sends_no_models_key() -> None:
    wire = Wire(json_response(200, ok_json()))
    make_model(wire, fallback_model=None).complete(make_request())
    assert "models" not in wire.bodies()[0]
    assert_zdr(wire.bodies()[0])
