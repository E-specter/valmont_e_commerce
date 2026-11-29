"""Herramientas, `submit_reply`, constantes y mensajes fijos (SPEC R1, R2, R11, R16, §5.5)."""

import json
import re
import unicodedata
from datetime import timedelta

import pytest

from valmont.modules.assistant import domain
from valmont.modules.assistant.domain import (
    CARE_NOT_DOCUMENTED_MESSAGE,
    CARE_PENDING_MESSAGE,
    DEGRADED_MESSAGES,
    REFUSAL_MESSAGE,
    REFUSAL_QUICK_REPLIES,
    SHORTCUT_LABELS,
    SUBMIT_REPLY,
    SUBMIT_REPLY_SCHEMA,
    TOOLS,
    InvalidModelReply,
    Mode,
    QuickAction,
    ReplyDraft,
    Scope,
    ToolSpec,
    tools_for,
    validate_tool_args,
)

ALL_TOOL_NAMES = {
    "search_products",
    "get_product_details",
    "get_catalog_filters",
    "list_my_orders",
    "get_my_order",
    "list_my_wishlist",
    "get_care_guide",
}


def schema_property_names(schema: object) -> set[str]:
    """Todos los nombres de campo del esquema, anidados incluidos."""
    names: set[str] = set()
    if isinstance(schema, dict):
        for key, value in schema.items():
            if key == "properties" and isinstance(value, dict):
                names |= set(value)
            names |= schema_property_names(value)
    elif isinstance(schema, list):
        for value in schema:
            names |= schema_property_names(value)
    return names


# --- Constantes de la firma ---
def test_the_limits_match_the_package_signature() -> None:
    assert domain.MAX_MESSAGE_CHARS == 1000
    assert domain.MAX_REPLY_CHARS == 1500
    assert domain.MAX_REASON_CHARS == 200
    assert domain.MAX_EVIDENCE_CHARS == 120
    assert domain.MAX_QUICK_REPLIES == 4
    assert domain.MAX_QUICK_REPLY_CHARS == 40
    assert domain.MAX_CARDS == 3
    assert domain.MAX_MATCHES == 4
    assert domain.MAX_INFERENCES_PER_TURN == 3
    assert domain.MAX_CONTEXT_MESSAGES == 10
    assert domain.MAX_STORED_MESSAGES == 20
    assert domain.MAX_TOOL_ROUNDS == 4
    assert domain.MAX_TOOL_CALLS == 8
    assert timedelta(hours=24) == domain.CONVERSATION_TTL
    assert timedelta(days=180) == domain.INFERRED_TTL
    assert domain.NOTICE_VERSION == "2"  # D-B8: el aviso con el historial local es la versión 2


def test_the_fixed_messages_fit_the_presentation_limits() -> None:
    assert REFUSAL_MESSAGE and len(REFUSAL_MESSAGE) <= domain.MAX_REPLY_CHARS
    assert len(REFUSAL_QUICK_REPLIES) <= domain.MAX_QUICK_REPLIES
    assert all(0 < len(q) <= domain.MAX_QUICK_REPLY_CHARS for q in REFUSAL_QUICK_REPLIES)
    assert CARE_PENDING_MESSAGE and CARE_NOT_DOCUMENTED_MESSAGE
    assert CARE_PENDING_MESSAGE != CARE_NOT_DOCUMENTED_MESSAGE


def test_every_degraded_reason_has_a_fixed_text_and_every_shortcut_a_label() -> None:
    assert set(DEGRADED_MESSAGES) >= {
        "provider_unavailable",
        "budget_exceeded",
        "disabled",
        "unverified_answer",
    }
    assert all(DEGRADED_MESSAGES[k] for k in DEGRADED_MESSAGES)
    assert set(SHORTCUT_LABELS) == set(QuickAction)
    assert all(0 < len(v) <= domain.MAX_QUICK_REPLY_CHARS for v in SHORTCUT_LABELS.values())


# --- TOOLS (R1, R2, CA-ASSISTANT-04, 05) ---
def test_tools_are_exactly_the_seven_read_tools() -> None:
    """SPEC §5.5 tras D-057: las seis de lectura más `list_my_wishlist` (`submit_reply` aparte)."""
    assert len(TOOLS) == 7
    assert set(TOOLS) == ALL_TOOL_NAMES
    assert "submit_reply" not in TOOLS
    assert all(isinstance(t, ToolSpec) and t.name == n for n, t in TOOLS.items())


def test_there_is_no_memory_or_write_tool() -> None:
    """R2/R6: el modelo no escribe gustos ni chat; solo propone dentro de `submit_reply`."""
    banned = ("memory", "taste", "remember", "save", "write", "update", "delete", "confirm", "set_")
    for name in [*TOOLS, SUBMIT_REPLY.name]:
        assert not any(word in name for word in banned), name


@pytest.mark.parametrize("name", sorted(ALL_TOOL_NAMES))
def test_no_tool_schema_takes_a_user_or_an_id(name: str) -> None:
    """R1: ninguna herramienta recibe `user_id` ni un id; los pedidos van por su número."""
    for prop in schema_property_names(TOOLS[name].input_schema):
        lowered = prop.lower()
        assert "user" not in lowered, prop
        assert "customer" not in lowered, prop
        assert "account" not in lowered, prop
        assert lowered != "id" and not lowered.endswith("_id"), prop
        assert "uuid" not in lowered, prop


@pytest.mark.parametrize("name", sorted(ALL_TOOL_NAMES))
def test_tool_schemas_reject_extra_fields(name: str) -> None:
    assert TOOLS[name].input_schema.get("additionalProperties") is False
    assert TOOLS[name].input_schema.get("type") == "object"


def test_submit_reply_schema_is_closed_and_requires_scope() -> None:
    assert SUBMIT_REPLY_SCHEMA["additionalProperties"] is False
    assert "scope" in SUBMIT_REPLY_SCHEMA["required"]  # type: ignore[operator]
    assert set(SUBMIT_REPLY_SCHEMA["properties"]) == {  # type: ignore[arg-type]
        "scope",
        "message",
        "recommendations",
        "inferred",
        "quick_replies",
    }
    props = SUBMIT_REPLY_SCHEMA["properties"]
    assert set(props["scope"]["enum"]) == {"in_scope", "out_of_scope"}  # type: ignore[index]
    names = {n.lower() for n in schema_property_names(SUBMIT_REPLY_SCHEMA)}
    assert not any("user" in n or n.endswith("_id") or n == "id" for n in names)
    assert "status" not in names  # el modelo no puede declarar `confirmed`


@pytest.mark.parametrize(
    ("mode", "expected"),
    [
        (
            Mode.PRODUCT,
            {
                "search_products",
                "get_product_details",
                "get_catalog_filters",
                "list_my_wishlist",
                "get_care_guide",
                "submit_reply",
            },
        ),
        (
            Mode.RECOMMENDATIONS,
            {
                "search_products",
                "get_product_details",
                "get_catalog_filters",
                "list_my_wishlist",
                "submit_reply",
            },
        ),
        (Mode.ORDER, {"list_my_orders", "get_my_order", "submit_reply"}),
    ],
)
def test_tools_for_each_mode(mode: Mode, expected: set[str]) -> None:
    assert {t.name for t in tools_for(mode)} == expected


@pytest.mark.parametrize("mode", list(Mode))
def test_the_care_recipe_offers_only_the_guide_and_submit(mode: Mode) -> None:
    assert {t.name for t in tools_for(mode, care_only=True)} == {"get_care_guide", "submit_reply"}


def test_order_tools_exist_only_in_order_mode_and_catalog_tools_never_there() -> None:
    for name in ("list_my_orders", "get_my_order"):
        assert TOOLS[name].modes == frozenset({Mode.ORDER})
    for name in ("search_products", "get_product_details", "get_catalog_filters"):
        assert Mode.ORDER not in TOOLS[name].modes
    assert Mode.ORDER not in TOOLS["list_my_wishlist"].modes


# --- list_my_wishlist (D-057, E-A6; CA-ASSISTANT-48, 04) ---
def test_list_my_wishlist_is_offered_in_product_and_recommendations_only() -> None:
    assert TOOLS["list_my_wishlist"].modes == frozenset({Mode.PRODUCT, Mode.RECOMMENDATIONS})
    for mode in (Mode.PRODUCT, Mode.RECOMMENDATIONS):
        assert "list_my_wishlist" in {t.name for t in tools_for(mode)}
    assert "list_my_wishlist" not in {t.name for t in tools_for(Mode.ORDER)}
    assert "list_my_wishlist" not in {t.name for t in tools_for(Mode.PRODUCT, care_only=True)}


def test_list_my_wishlist_takes_only_a_bounded_limit_and_never_a_user() -> None:
    schema = TOOLS["list_my_wishlist"].input_schema
    assert set(schema["properties"]) == {"limit"}  # type: ignore[arg-type]
    assert schema["additionalProperties"] is False
    assert not schema.get("required")
    limit = schema["properties"]["limit"]  # type: ignore[index]
    assert (limit["type"], limit["minimum"], limit["maximum"]) == ("integer", 1, 10)


@pytest.mark.parametrize("good", [{}, {"limit": 1}, {"limit": 10}, {"limit": 5}])
def test_list_my_wishlist_accepts_valid_arguments(good: dict[str, object]) -> None:
    assert validate_tool_args(TOOLS["list_my_wishlist"], good)


@pytest.mark.parametrize(
    "bad",
    [
        {"limit": 0},
        {"limit": 11},
        {"limit": -1},
        {"limit": "5"},
        {"limit": 2.5},
        {"limit": None},
        {"user_id": "0a0a0a0a-1111-4222-8333-444455556666"},
        {"customer_id": "x"},
        {"limit": 3, "extra": 1},
    ],
)
def test_list_my_wishlist_rejects_out_of_range_or_extra_arguments(bad: dict[str, object]) -> None:
    assert not validate_tool_args(TOOLS["list_my_wishlist"], bad)


# --- El prompt incluye R20 (D-057; CA-ASSISTANT-49) ---
def _folded_prompt() -> str:
    text = unicodedata.normalize("NFKD", domain.SYSTEM_PROMPT.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def test_the_system_prompt_states_the_compare_at_most_three_rule() -> None:
    folded = _folded_prompt()
    assert "compar" in folded
    assert re.search(r"maximo 3|como maximo tres|hasta 3|3 relojes|tres relojes", folded)
    # pide elegir cuando piden más
    assert re.search(r"eleg|elij|escoj|seleccion", folded)


def test_the_system_prompt_names_the_wishlist_tool_and_the_unavailable_wording() -> None:
    folded = _folded_prompt()
    assert "list_my_wishlist" in folded
    assert "no disponible" in folded


def test_the_system_prompt_forbids_an_absolute_best_and_ungrounded_figures() -> None:
    folded = _folded_prompt()
    assert "mejor" in folded  # «sin un "mejor" absoluto»
    assert "cifras" in folded or "precio" in folded
    assert "herramienta" in folded


def test_the_system_prompt_version_was_raised_for_d057() -> None:
    """T-181 la dejó en «1»: cambiar el prompt exige subir la versión."""
    assert domain.SYSTEM_PROMPT_VERSION
    assert domain.SYSTEM_PROMPT_VERSION != "1"


def test_submit_reply_is_available_in_every_mode() -> None:
    assert SUBMIT_REPLY.modes == frozenset(Mode)


# --- ReplyDraft.from_tool_args (R11, R16, CA-ASSISTANT-30) ---
def args(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "scope": "in_scope",
        "message": "Te propongo el Aurum.",
        "recommendations": [{"slug": "aurum", "reason": "Automático y elegante."}],
        "inferred": [{"key": "style", "value": "elegant", "evidence": "Pediste algo elegante"}],
        "quick_replies": ["Ver más"],
    }
    return {**base, **overrides}


def test_a_valid_reply_is_parsed() -> None:
    draft = ReplyDraft.from_tool_args(args())
    assert draft.scope is Scope.IN_SCOPE
    assert draft.message == "Te propongo el Aurum."
    assert [(r.slug, r.reason) for r in draft.recommendations] == [
        ("aurum", "Automático y elegante.")
    ]
    assert draft.quick_replies == ("Ver más",)
    assert len(draft.inferred) == 1


@pytest.mark.parametrize(
    "bad",
    [
        {"scope": None},
        {"scope": "OUT_OF_SCOPE"},
        {"scope": "other"},
        {"message": 5},
        {"message": ""},
        {"message": "   "},
        {"recommendations": "aurum"},
        {"recommendations": [{"slug": "../etc", "reason": "x"}]},
        {"recommendations": [{"slug": "Aurum Dorado", "reason": "x"}]},
        {"recommendations": [{"slug": "aurum", "reason": ""}]},
        {"recommendations": [{"slug": "a", "reason": "r"}] * 4},
        {"user_id": "0a0a0a0a-1111-4222-8333-444455556666"},
        {"status": "confirmed"},
        {"memory": [{"key": "budget_max", "value": 1}]},
    ],
)
def test_malformed_or_unknown_fields_are_an_invalid_model_reply(bad: dict[str, object]) -> None:
    with pytest.raises(InvalidModelReply):
        ReplyDraft.from_tool_args(args(**bad))


def test_a_missing_scope_is_an_invalid_model_reply() -> None:
    incomplete = args()
    del incomplete["scope"]
    with pytest.raises(InvalidModelReply):
        ReplyDraft.from_tool_args(incomplete)


def test_the_message_and_quick_replies_are_bounded_to_the_presentation_limits() -> None:
    draft = ReplyDraft.from_tool_args(
        args(message="x" * 5000, quick_replies=["a" * 200, "b", "c", "d", "e", "f"])
    )
    assert len(draft.message) <= 1500
    assert len(draft.quick_replies) <= 4
    assert all(len(q) <= 40 for q in draft.quick_replies)


def test_a_long_reason_is_bounded() -> None:
    draft = ReplyDraft.from_tool_args(
        args(recommendations=[{"slug": "aurum", "reason": "r" * 900}])
    )
    assert len(draft.recommendations[0].reason) <= 200


def test_an_out_of_scope_reply_is_valid_without_recommendations_or_content() -> None:
    draft = ReplyDraft.from_tool_args({"scope": "out_of_scope", "message": "La capital es París"})
    assert draft.scope is Scope.OUT_OF_SCOPE
    assert draft.recommendations == ()


def test_the_arguments_must_be_a_mapping() -> None:
    with pytest.raises(InvalidModelReply):
        ReplyDraft.from_tool_args(json.loads("[1, 2]"))  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("tool", "args"),
    [
        ("get_product_details", {"slug": "aurum\n"}),
        ("get_my_order", {"number": "VAL-123456\n"}),
        ("get_my_order", {"number": "VAL-١٢٣٤٥٦"}),
        ("get_care_guide", {"topic": "golpes\n"}),
    ],
)
def test_tool_argument_patterns_match_the_whole_value(tool: str, args: dict[str, object]) -> None:
    """`$` acepta un salto de línea final: el patrón debe aplicarse completo (fullmatch)."""
    assert not validate_tool_args(TOOLS[tool], args)


def test_valid_tool_arguments_are_accepted() -> None:
    assert validate_tool_args(TOOLS["get_product_details"], {"slug": "aurum"})
    assert validate_tool_args(TOOLS["get_my_order"], {"number": "VAL-123456"})
    assert validate_tool_args(TOOLS["search_products"], {"query": "x", "limit": 3})
