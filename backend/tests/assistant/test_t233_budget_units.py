"""T-233 · unidad del presupuesto inferido (SPEC R6; RF08.08): el modelo da `budget_min` y
`budget_max` en SOLES ENTEROS (como `price_max_pen`) y el dominio los guarda en céntimos.
El `PUT` de confirmación del cliente sigue en céntimos (ver `test_t233_budget_units_db.py`)."""

import pytest

from tests.assistant.assistant_fakes import (
    CATALOG_CODES,
    NOW,
    USER_A,
    build_rig,
    submit_response,
    taste,
)
from valmont.modules.assistant.domain import (
    MAX_BUDGET_CENTS,
    SYSTEM_PROMPT,
    SYSTEM_PROMPT_VERSION,
    Mode,
    TasteBook,
    TasteKey,
    TasteStatus,
    accept_inferences,
)

EVIDENCE = "Dijo que gasta hasta S/ 50 000"
BUDGETS = [("budget_min", TasteKey.BUDGET_MIN), ("budget_max", TasteKey.BUDGET_MAX)]
# Mayor número entero de soles cuyo valor en céntimos aún cabe en `products.price_cents`.
TOP_SOLES = MAX_BUDGET_CENTS // 100


def item(key: object, value: object) -> dict[str, object]:
    return {"key": key, "value": value, "evidence": EVIDENCE}


@pytest.mark.parametrize(("name", "key"), BUDGETS)
def test_50000_soles_are_stored_as_5_000_000_cents(name: str, key: TasteKey) -> None:
    accepted, discarded = accept_inferences(TasteBook(), [item(name, 50_000)], NOW, CATALOG_CODES)
    assert [(i.key, i.value) for i in accepted] == [(key, 5_000_000)]
    assert discarded == 0


def test_the_bug_s_50_000_was_stored_as_s_500() -> None:
    """Antes del arreglo el valor crudo se guardaba como céntimos: 50000 = S/ 500."""
    accepted, _ = accept_inferences(TasteBook(), [item("budget_max", 50_000)], NOW)
    assert accepted[0].value != 50_000
    assert accepted[0].value == 50_000 * 100


@pytest.mark.parametrize(("name", "key"), BUDGETS)
def test_zero_and_one_sol_scale_too(name: str, key: TasteKey) -> None:
    accepted, _ = accept_inferences(TasteBook(), [item(name, 0)], NOW)
    assert [(i.key, i.value) for i in accepted] == [(key, 0)]
    accepted, _ = accept_inferences(TasteBook(), [item(name, 1)], NOW)
    assert [(i.key, i.value) for i in accepted] == [(key, 100)]


@pytest.mark.parametrize("name", ["budget_min", "budget_max"])
def test_the_ceiling_is_applied_after_multiplying(name: str) -> None:
    accepted, discarded = accept_inferences(TasteBook(), [item(name, TOP_SOLES)], NOW)
    assert [i.value for i in accepted] == [TOP_SOLES * 100]
    assert TOP_SOLES * 100 <= MAX_BUDGET_CENTS
    assert discarded == 0

    accepted, discarded = accept_inferences(TasteBook(), [item(name, TOP_SOLES + 1)], NOW)
    assert (accepted, discarded) == ((), 1)
    assert (TOP_SOLES + 1) * 100 > MAX_BUDGET_CENTS


@pytest.mark.parametrize("name", ["budget_min", "budget_max"])
@pytest.mark.parametrize(
    "bad",
    [
        50_000.5,
        50_000.0,
        "50000",
        "S/ 50 000",
        True,
        False,
        None,
        [50_000],
        {"v": 1},
        -1,
        -50_000,
        2**63,
        10**450,
    ],
    ids=repr,
)
def test_a_non_integer_negative_or_huge_value_is_discarded(name: str, bad: object) -> None:
    accepted, discarded = accept_inferences(TasteBook(), [item(name, bad)], NOW)
    assert (accepted, discarded) == ((), 1)


def test_the_range_check_uses_cents_on_both_sides() -> None:
    """Máximo confirmado S/ 40 000 (4 000 000 céntimos): un mínimo inferido de 50 000 soles
    (5 000 000 céntimos) es mayor y se descarta; uno de 30 000 soles cabe."""
    book = TasteBook((taste(TasteKey.BUDGET_MAX, 4_000_000, TasteStatus.CONFIRMED),))
    accepted, discarded = accept_inferences(book, [item("budget_min", 50_000)], NOW)
    assert (accepted, discarded) == ((), 1)
    accepted, discarded = accept_inferences(book, [item("budget_min", 30_000)], NOW)
    assert [(i.key, i.value) for i in accepted] == [(TasteKey.BUDGET_MIN, 3_000_000)]
    assert discarded == 0


def test_a_confirmed_budget_is_never_overwritten_by_an_inference() -> None:
    book = TasteBook((taste(TasteKey.BUDGET_MAX, 1_000_000, TasteStatus.CONFIRMED),))
    accepted, discarded = accept_inferences(book, [item("budget_max", 50_000)], NOW)
    assert (accepted, discarded) == ((), 1)


def test_other_numeric_keys_are_not_scaled() -> None:
    """Solo el presupuesto se multiplica: el diámetro sigue en milímetros."""
    accepted, _ = accept_inferences(TasteBook(), [item("case_diameter_mm_max", 40)], NOW)
    assert [(i.key, i.value) for i in accepted] == [(TasteKey.CASE_DIAMETER_MM_MAX, 40)]


def test_the_prompt_declares_the_unit_and_the_version_moved_to_4() -> None:
    assert SYSTEM_PROMPT_VERSION == "4"
    assert "budget_min" in SYSTEM_PROMPT and "budget_max" in SYSTEM_PROMPT
    assert "soles enteros" in SYSTEM_PROMPT
    assert "price_max_pen" in SYSTEM_PROMPT


def test_through_the_answer_loop_the_persisted_inference_is_in_cents() -> None:
    rig = build_rig(
        submit_response(
            message="Anotado.",
            inferred=[{"key": "budget_max", "value": 50_000, "evidence": EVIDENCE}],
        )
    )
    rig.ask("Busco algo por debajo de S/ 50 000", Mode.PRODUCT)
    row = rig.tastes.rows[USER_A]["budget_max"]
    assert row.status is TasteStatus.INFERRED
    assert row.value == 5_000_000
