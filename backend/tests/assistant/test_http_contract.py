"""OpenAPI de `/api/v1/assistant/*` contra la SPEC §7 (T-185; CA-ASSISTANT-26 y 04 en su parte de
contrato). Sin BD ni red: solo `create_app().openapi()`."""

import json
import re
from typing import Any

import pytest

from tests.assistant.http_helpers import (
    BASE,
    CARD_KEYS,
    FORBIDDEN_KEYS,
    REPLY_KEYS,
    ROUTES,
    TASTE_KEYS,
    TASTE_OUT_KEYS,
)
from valmont.main import create_app

EXPECTED_RESPONSES = {
    "assistantSendMessage": {"200", "401", "403", "413", "415", "422", "429"},
    "assistantGetState": {"200", "401"},
    "assistantAcceptNotice": {"200", "401", "409", "422"},
    "assistantGetConversation": {"200", "401"},
    "assistantDeleteConversation": {"204", "401"},
    "assistantListTastes": {"200", "401"},
    "assistantConfirmTaste": {"200", "401", "422"},
    "assistantRemoveTaste": {"204", "401", "422"},
    "assistantClearTastes": {"204", "401"},
    "assistantExport": {"200", "401"},
}
SUCCESS_SCHEMA = {
    "assistantSendMessage": "AssistantReplyOut",
    "assistantGetState": "AssistantStateOut",
    "assistantAcceptNotice": "NoticeAcceptanceOut",
    "assistantConfirmTaste": "TasteOut",
    "assistantExport": "ExportOut",
}
STATE_KEYS = {
    "enabled",
    "account_tag",
    "notice",
    "care",
    "taste_count",
    "has_conversation",
}


@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    return create_app().openapi()


def operations(spec: dict[str, Any]) -> dict[tuple[str, str], dict[str, Any]]:
    return {
        (method.upper(), path): op
        for path, item in spec["paths"].items()
        if path.startswith(BASE)
        for method, op in item.items()
    }


def schemas(spec: dict[str, Any]) -> dict[str, Any]:
    return spec["components"]["schemas"]


def refs(node: object) -> set[str]:
    """Nombres de todos los `$ref` dentro de un nodo (anyOf, items, propiedades…)."""
    if isinstance(node, dict):
        found = {node["$ref"].rsplit("/", 1)[-1]} if "$ref" in node else set()
        return found.union(*(refs(v) for v in node.values())) if node else found
    if isinstance(node, list):
        return set().union(*(refs(v) for v in node)) if node else set()
    return set()


def closure(spec: dict[str, Any], names: set[str]) -> set[str]:
    seen: set[str] = set()
    pending = list(names)
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        seen.add(name)
        pending += list(refs(schemas(spec)[name]))
    return seen


def expanded(spec: dict[str, Any], node: object) -> str:
    """El nodo y los esquemas que referencia, como texto (enums definidos aparte)."""
    return json.dumps([node, *(schemas(spec)[n] for n in closure(spec, refs(node)))])


def body_schema(op: dict[str, Any], status: str) -> dict[str, Any]:
    return op["responses"][status]["content"]["application/json"]["schema"]


def props(spec: dict[str, Any], name: str) -> set[str]:
    return set(schemas(spec)[name]["properties"])


def named(spec: dict[str, Any], keys: set[str]) -> list[str]:
    return [n for n, s in schemas(spec).items() if set(s.get("properties", {})) == keys]


def test_ca26_the_ten_routes_exist_with_the_exact_operation_ids(spec: dict[str, Any]) -> None:
    ops = operations(spec)

    assert {key: op["operationId"] for key, op in ops.items()} == {
        (method, path): operation_id for method, path, operation_id in ROUTES
    }


def test_ca26_there_is_no_other_assistant_route(spec: dict[str, Any]) -> None:
    ops = operations(spec)

    assert len(ops) == 10
    assert all(op["tags"] for op in ops.values())


@pytest.mark.parametrize(("method", "path", "operation_id"), ROUTES)
def test_ca26_each_operation_declares_its_responses_in_the_common_error_format(
    spec: dict[str, Any], method: str, path: str, operation_id: str
) -> None:
    op = operations(spec)[(method, path)]
    declared = set(op["responses"])

    assert EXPECTED_RESPONSES[operation_id] <= declared, declared
    assert "HTTPValidationError" not in json.dumps(op), "422 debe usar el formato común"
    for status in declared:
        if status.startswith("4"):
            assert refs(body_schema(op, status)) == {"ErrorOut"}, status
    if "204" in declared:
        assert "content" not in op["responses"]["204"]
    if operation_id in SUCCESS_SCHEMA:
        assert refs(body_schema(op, "200")) == {SUCCESS_SCHEMA[operation_id]}


def test_ca26_message_request_is_closed_and_limited(spec: dict[str, Any]) -> None:
    body = schemas(spec)["AssistantMessageIn"]

    assert body["additionalProperties"] is False
    assert set(body["properties"]) == {"mode", "message", "quick_action", "context"}
    assert body["required"] == ["mode"]
    assert refs(operations(spec)[("POST", f"{BASE}/messages")]["requestBody"]) == {
        "AssistantMessageIn"
    }
    dumped = expanded(spec, body["properties"])
    for value in ("product", "order", "recommendations"):
        assert f'"{value}"' in dumped
    for value in ("catalog", "my_orders", "product_info", "care"):
        assert f'"{value}"' in dumped
    # §7.2 fija 1…1.000 «tras recortar»: el esquema declara un tope y la prueba de comportamiento
    # (test_http_messages_input) fija el límite exacto.
    assert re.search(r'"maxLength": \d+', json.dumps(body["properties"]["message"]))
    [context] = refs(body["properties"]["context"])
    ctx = schemas(spec)[context]
    assert ctx["additionalProperties"] is False
    assert set(ctx["properties"]) == {"product_slug", "care_topic"}
    assert "^[a-z0-9-]{1,100}$" in json.dumps(ctx["properties"]["product_slug"])
    assert "^[a-z][a-z0-9_]{0,31}$" in json.dumps(ctx["properties"]["care_topic"])


def test_ca26_message_request_has_no_history_preferences_or_user_fields(
    spec: dict[str, Any],
) -> None:
    """R7: la solicitud no puede traer historial ni gustos; R1: tampoco un id de usuario."""
    reachable = closure(spec, {"AssistantMessageIn"})
    keys = {k for name in reachable for k in schemas(spec)[name].get("properties", {})}

    assert not keys & {"history", "preferences", "tastes", "user_id", "user", "account_tag"}
    assert not keys & FORBIDDEN_KEYS


def test_ca26_taste_and_notice_requests_are_closed(spec: dict[str, Any]) -> None:
    confirm, notice = schemas(spec)["ConfirmTasteIn"], schemas(spec)["NoticeIn"]

    assert confirm["additionalProperties"] is False
    assert set(confirm["properties"]) == {"value"} and confirm["required"] == ["value"]
    assert notice["additionalProperties"] is False
    assert set(notice["properties"]) == {"version"} and notice["required"] == ["version"]
    put = operations(spec)[("PUT", f"{BASE}/taste/{{key}}")]
    assert refs(put["requestBody"]) == {"ConfirmTasteIn"}
    post = operations(spec)[("POST", f"{BASE}/notice")]
    assert refs(post["requestBody"]) == {"NoticeIn"}


def test_ca26_ca04_no_operation_accepts_a_user_id(spec: dict[str, Any]) -> None:
    """R1: la única entrada fuera del cuerpo es la clave del gusto en la ruta; nada por query."""
    for (method, path), op in operations(spec).items():
        params = op.get("parameters", [])
        if "{key}" in path:
            assert [(p["name"], p["in"]) for p in params] == [("key", "path")], (method, path)
        else:
            assert params == [], (method, path)
        assert "user" not in path.lower()


def test_ca26_the_taste_key_is_validated_as_the_closed_enum(spec: dict[str, Any]) -> None:
    for method in ("PUT", "DELETE"):
        [param] = operations(spec)[(method, f"{BASE}/taste/{{key}}")]["parameters"]
        schema = param["schema"]
        enum = (
            schemas(spec)[schema["$ref"].rsplit("/", 1)[-1]]["enum"]
            if "$ref" in schema
            else schema["enum"]
        )
        assert sorted(enum) == sorted(TASTE_KEYS)


def test_ca26_response_schemas_have_exactly_the_documented_fields(spec: dict[str, Any]) -> None:
    assert props(spec, "AssistantReplyOut") == REPLY_KEYS
    assert props(spec, "ProductCardOut") == CARD_KEYS
    assert props(spec, "TasteOut") == TASTE_OUT_KEYS
    assert props(spec, "AssistantStateOut") == STATE_KEYS
    assert props(spec, "NoticeAcceptanceOut") == {"version", "accepted_at"}
    assert props(spec, "ConversationOut") == {
        "mode",
        "product_slug",
        "messages",
        "updated_at",
        "expires_at",
    }
    assert props(spec, "ExportOut") == {
        "exported_at",
        "tastes",
        "notice_acceptances",
        "conversation",
    }
    # los esquemas anidados de §7.4
    assert named(spec, {"role", "content", "at", "cards"}), "mensaje de ConversationOut"
    assert named(spec, {"current_version", "accepted_version", "accepted_at"}), "notice de state"
    assert named(spec, {"available", "topics"}), "care de state"
    assert named(spec, {"key", "title"}), "tema de cuidado"
    assert named(spec, {"version", "accepted_at"}), "aceptación del aviso"


def test_ca26_list_envelopes_match_the_spec(spec: dict[str, Any]) -> None:
    conversation = operations(spec)[("GET", f"{BASE}/conversation")]
    tastes = operations(spec)[("GET", f"{BASE}/taste")]

    [conv_name] = refs(body_schema(conversation, "200"))
    [taste_name] = refs(body_schema(tastes, "200"))
    assert props(spec, conv_name) == {"conversation"}
    assert props(spec, taste_name) == {"tastes"}
    assert refs(schemas(spec)[conv_name]["properties"]["conversation"]) == {"ConversationOut"}
    assert refs(schemas(spec)[taste_name]["properties"]["tastes"]) == {"TasteOut"}


def test_ca26_responses_carry_no_ids_tokens_or_usage(spec: dict[str, Any]) -> None:
    """§7.3: sin ids, tokens, prompt, modelo usado ni `usage` en ninguna respuesta."""
    reachable: set[str] = set()
    for op in operations(spec).values():
        for status, response in op["responses"].items():
            if status.startswith("2") and "content" in response:
                reachable |= closure(spec, refs(body_schema(op, status)))

    keys = {k for name in reachable for k in schemas(spec)[name].get("properties", {})}

    assert "AssistantReplyOut" in reachable
    assert not keys & FORBIDDEN_KEYS, keys & FORBIDDEN_KEYS
    assert "model" not in schemas(spec)["AssistantReplyOut"]["properties"]


def test_ca26_degraded_reason_lists_the_documented_values(spec: dict[str, Any]) -> None:
    dumped = expanded(spec, schemas(spec)["AssistantReplyOut"]["properties"]["degraded_reason"])

    for reason in ("provider_unavailable", "budget_exceeded", "disabled", "unverified_answer"):
        assert reason in dumped


def test_ca26_card_matches_are_the_four_documented_values(spec: dict[str, Any]) -> None:
    dumped = expanded(spec, schemas(spec)["ProductCardOut"]["properties"]["matches"])

    for value in ("budget", "material", "movement", "diameter"):
        assert value in dumped
