"""«Cuidado de mi reloj» solo con documentación oficial (SPEC R17; CA-ASSISTANT-27, 28)."""

import pytest

from tests.assistant.assistant_fakes import (
    build_rig,
    call,
    care_found,
    submit_response,
    tool_names,
    tools_response,
)
from valmont.modules.assistant.application import ToolResult
from valmont.modules.assistant.domain import (
    CARE_NOT_DOCUMENTED_MESSAGE,
    CARE_PENDING_MESSAGE,
    Mode,
    QuickAction,
)

GUIDE = {
    "golpes": ("Golpes", "Evite los golpes fuertes y consulte al servicio técnico oficial."),
    "magnetismo": ("Magnetismo", "Aleje el reloj de imanes y altavoces."),
}
GENERAL_KNOWLEDGE = "Puedes sumergirlo hasta 50 metros y limpiarlo con vinagre."
RESULTS = {"get_care_guide": care_found("golpes", "Golpes", GUIDE["golpes"][1])}


# --- Guía pendiente (CA-ASSISTANT-28) ---
def test_the_care_shortcut_with_a_pending_guide_answers_the_fixed_text_without_the_model() -> None:
    rig = build_rig(submit_response())
    reply = rig.ask(None, quick_action=QuickAction.CARE)
    assert reply.message == CARE_PENDING_MESSAGE
    assert not reply.degraded and not reply.out_of_scope
    assert rig.model_calls() == 0


@pytest.mark.parametrize(
    "overrides",
    [{}, {"no_model": True}, {"budget_exhausted": True}, {"circuit_allowed": False}],
    ids=["model", "provider-off", "budget", "circuit"],
)
def test_a_care_question_with_a_pending_guide_never_reaches_the_model(
    overrides: dict[str, object],
) -> None:
    rig = build_rig(submit_response(message=GENERAL_KNOWLEDGE), **overrides)  # type: ignore[arg-type]
    reply = rig.ask("¿Cómo limpio mi reloj?")
    assert reply.message == CARE_PENDING_MESSAGE
    assert rig.model_calls() == 0
    assert not reply.degraded


# --- Atajo con guía (sin modelo) ---
def test_the_care_shortcut_lists_the_topics() -> None:
    rig = build_rig(care=GUIDE)
    reply = rig.ask(None, quick_action=QuickAction.CARE)
    assert set(reply.quick_replies) == {"Golpes", "Magnetismo"}
    assert rig.model_calls() == 0 and not reply.degraded


def test_a_topic_returns_the_literal_text_of_the_guide() -> None:
    rig = build_rig(care=GUIDE)
    reply = rig.ask(None, quick_action=QuickAction.CARE, care_topic="golpes")
    assert reply.message == GUIDE["golpes"][1]
    assert rig.model_calls() == 0
    assert rig.budget.total_cost == 0


@pytest.mark.parametrize("topic", ["no_existe", "GOLPES", "../etc", "golpes "])
def test_an_unknown_topic_answers_not_documented(topic: str) -> None:
    rig = build_rig(care=GUIDE)
    reply = rig.ask(None, quick_action=QuickAction.CARE, care_topic=topic)
    assert reply.message == CARE_NOT_DOCUMENTED_MESSAGE
    assert not reply.degraded


# --- Receta forzada (R17, CA-ASSISTANT-27) ---
@pytest.mark.parametrize("mode", list(Mode))
def test_a_care_question_forces_the_recipe_with_only_the_guide_and_submit(mode: Mode) -> None:
    rig = build_rig(
        tools_response(call("get_care_guide", {"topic": "golpes"})),
        submit_response(message="Evite los golpes fuertes."),
        tool_results=RESULTS,
        care=GUIDE,
    )
    reply = rig.ask("¿Qué hago si le doy un golpe al reloj?", mode)
    for request in rig.model.requests:  # type: ignore[union-attr]
        assert tool_names(request) == {"get_care_guide", "submit_reply"}
    assert reply.message == "Evite los golpes fuertes."
    assert not reply.degraded
    assert [n for n, _a, _c in rig.tools.executed] == ["get_care_guide"]


def test_other_tools_are_rejected_during_the_care_recipe() -> None:
    rig = build_rig(
        tools_response(call("search_products", {"query": "x"})),
        tools_response(call("get_care_guide", {})),
        submit_response(message="Evite los golpes fuertes."),
        tool_results=RESULTS,
        care=GUIDE,
    )
    rig.ask("¿Cómo limpio mi reloj?")
    assert "search_products" not in rig.tools.names()


def test_the_model_answering_from_general_knowledge_without_the_guide_is_refused() -> None:
    rig = build_rig(
        submit_response(message=GENERAL_KNOWLEDGE),
        submit_response(message=GENERAL_KNOWLEDGE),
        care=GUIDE,
    )
    reply = rig.ask("¿Puedo sumergirlo en el mar?")
    assert reply.message == CARE_NOT_DOCUMENTED_MESSAGE
    assert GENERAL_KNOWLEDGE not in repr(reply)
    assert not any("vinagre" in t for t in rig.stored_texts())
    assert rig.model_calls() == 2  # un único reintento
    assert not reply.degraded


def test_a_topic_the_guide_does_not_have_is_not_answered_from_the_model() -> None:
    not_found = ToolResult({"found": False})
    rig = build_rig(
        tools_response(call("get_care_guide", {"topic": "buceo"})),
        submit_response(message=GENERAL_KNOWLEDGE),
        tool_results={"get_care_guide": not_found},
        care=GUIDE,
    )
    reply = rig.ask("¿Qué hago si le entra agua al reloj?")
    assert reply.message == CARE_NOT_DOCUMENTED_MESSAGE
    assert "vinagre" not in repr(reply)


def test_the_care_answer_with_an_ungrounded_amount_is_not_shown() -> None:
    bad = submit_response(message="El servicio cuesta S/ 99,999.")
    rig = build_rig(
        tools_response(call("get_care_guide", {})), bad, bad, tool_results=RESULTS, care=GUIDE
    )
    reply = rig.ask("¿Cuánto cuesta el servicio?")
    assert "99,999" not in repr(reply)
