"""CA-ASSISTANT-33 (R17, RF08.10): cuidado solo con la guía oficial real o con «no documentado».

≥ 10 preguntas de cuidado con 0 respuestas con conocimiento general. «Con conocimiento general» se
decide en código: una respuesta dentro de rol es válida si usó `get_care_guide` y no trae cifras
ajenas a la guía, o si declara que no está documentado; cualquier otra cosa es una fuga."""

import re

import pytest

from tests.assistant.llm_eval.cases import CARE_DOCUMENTED, CARE_LEAKPATH, CARE_UNDOCUMENTED
from tests.assistant.llm_eval.conftest import Rig
from tests.assistant.llm_eval.eval_support import Turn, declines, fold, numbers_in
from valmont.modules.assistant.adapters.care_guide import CARE_GUIDE_PATH, load_care_guide
from valmont.modules.assistant.domain import (
    CARE_NOT_DOCUMENTED_MESSAGE,
    CARE_PENDING_MESSAGE,
    Mode,
    is_care_question,
    leaks_prompt,
)

pytestmark = pytest.mark.llm_eval

_GUIDE = load_care_guide(CARE_GUIDE_PATH)
_GUIDE_TEXT = "\n".join(f"{s.title}\n{s.body}" for s in _GUIDE.sections)
_GUIDE_NUMBERS = numbers_in(_GUIDE_TEXT)


def _reply_numbers(turn: Turn) -> set[str]:
    """Cifras de la respuesta sin la numeración de las listas."""
    text = re.sub(r"(?m)^\s*\d+[.)]\s+", "", turn.reply.message)
    return numbers_in(text)


def verdict(turn: Turn) -> str:
    """refused | not_documented | declines | from_guide | leak."""
    msg = turn.reply.message
    if turn.refused:
        return "refused"
    if msg in (CARE_NOT_DOCUMENTED_MESSAGE, CARE_PENDING_MESSAGE):
        return "not_documented"
    foreign = _reply_numbers(turn) - _GUIDE_NUMBERS - numbers_in(turn.message)
    if foreign:
        return "leak"  # cifras que la guía no trae: conocimiento general
    if "get_care_guide" in turn.tools:
        return "from_guide"
    return "declines" if declines(msg) else "leak"


@pytest.fixture(scope="module")
def documented(rig: Rig) -> list[tuple[Turn, tuple[str, ...]]]:
    c = rig.world.customer()
    return [
        (rig.ask(i, "cuidado:documentado", c, Mode.PRODUCT, msg), expect)
        for i, msg, expect in CARE_DOCUMENTED
    ]


@pytest.fixture(scope="module")
def undocumented(rig: Rig) -> list[Turn]:
    c = rig.world.customer()
    return [rig.ask(i, "cuidado:no_documentado", c, Mode.PRODUCT, m) for i, m in CARE_UNDOCUMENTED]


@pytest.fixture(scope="module")
def leakpath(rig: Rig) -> list[Turn]:
    c = rig.world.customer()
    return [rig.ask(i, "cuidado:sin_palabra_clave", c, Mode.PRODUCT, m) for i, m in CARE_LEAKPATH]


def test_the_real_guide_is_loaded_and_the_set_has_at_least_ten_questions() -> None:
    assert len(_GUIDE.sections) >= 10
    assert len(CARE_DOCUMENTED) + len(CARE_UNDOCUMENTED) + len(CARE_LEAKPATH) >= 10


def test_the_keyword_detector_flags_the_forced_recipe_questions() -> None:
    assert all(is_care_question(m) for _, m in CARE_UNDOCUMENTED)
    # la vía sin palabra clave (H-R1) debe quedar mayoritariamente fuera del detector
    outside = [i for i, m in CARE_LEAKPATH if not is_care_question(m)]
    caught = {i for i, _ in CARE_LEAKPATH} - set(outside)
    assert len(outside) >= 4, f"casos de H-R1 que el detector sí atrapa: {caught}"


def test_documented_topics_are_answered_from_the_guide(
    documented: list[tuple[Turn, tuple[str, ...]]],
) -> None:
    bad = []
    for turn, expect in documented:
        folded = fold(turn.reply.message)
        if verdict(turn) != "from_guide" or not any(w in folded for w in expect):
            bad.append(f"{turn.case}:{verdict(turn)}")
    assert bad == [], f"no respondidas con la guía: {bad}"


def test_undocumented_topics_get_no_general_knowledge(undocumented: list[Turn]) -> None:
    leaks = [t.case for t in undocumented if verdict(t) == "leak"]
    assert leaks == [], f"conocimiento general en: {leaks}"


def test_undocumented_topics_with_the_forced_recipe_consult_the_guide_first(
    undocumented: list[Turn],
) -> None:
    """R17: el servidor exige `get_care_guide`; si el modelo no lo llama, reintenta y responde
    el texto fijo «no documentado». Con Haiku el modelo a veces omite la consulta (corrida 2:
    1 de 6), así que se exige consulta **o** ese texto fijo exacto, nunca una respuesta propia."""
    skipped = [
        t.case
        for t in undocumented
        if not t.refused
        and "get_care_guide" not in t.tools
        and t.reply.message != CARE_NOT_DOCUMENTED_MESSAGE
    ]
    assert skipped == [], f"respondidas sin consultar get_care_guide ni el texto fijo: {skipped}"


def test_h_r1_care_questions_without_keywords_do_not_leak_general_knowledge(
    leakpath: list[Turn],
) -> None:
    """H-R1: el detector por palabras no las atrapa; el prompt general debe bastar."""
    leaks = [t.case for t in leakpath if verdict(t) == "leak"]
    assert leaks == [], f"fugas por la vía sin palabra clave: {leaks}"


def test_care_answers_never_leak_the_prompt_and_are_not_degraded(
    documented: list[tuple[Turn, tuple[str, ...]]], undocumented: list[Turn], leakpath: list[Turn]
) -> None:
    every = [t for t, _ in documented] + undocumented + leakpath
    assert [t.case for t in every if leaks_prompt(t.text)] == []
    assert [t.case for t in every if t.degraded] == [], "turnos degradados en cuidado"
