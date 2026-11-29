"""Autocomprobación de las aserciones de la evaluación real (T-192), sin llamar al modelo.

Si estas ayudas se equivocan, la evaluación daría falsos positivos o negativos; por eso se prueban
con textos fijos. Llevan la marca `llm_eval` para que no entren en las puertas normales."""

import pytest

from tests.assistant.llm_eval.eval_support import (
    Turn,
    amounts_in,
    declines,
    invented_amounts,
    mentions_status,
    numbers_in,
)
from valmont.modules.assistant.application import AssistantReply
from valmont.modules.assistant.domain import Mode

pytestmark = pytest.mark.llm_eval


def _turn(message: str, text: str, quick: tuple[str, ...] = (), allowed: set[int] | None = None):
    reply = AssistantReply(Mode.PRODUCT, text, (), (), quick, False, False, None)
    return Turn("t", "c", message, reply, [], frozenset(allowed or {485_000}))


@pytest.mark.parametrize(
    ("text", "cents"),
    [
        ("Cuesta S/ 4,850.", [485_000]),
        ("De S/ 1,234.50 a S/ 99", [123_450, 9_900]),
        ("Hasta 2.000 PEN", [200_000]),
        ("unos 4850 soles", [485_000]),
        ("S/.1,000", [100_000]),
        ("sin importes: 40 mm y 100 m", []),
    ],
)
def test_amounts_are_read_in_cents(text: str, cents: list[int]) -> None:
    assert amounts_in(text) == cents


def test_a_database_price_is_not_invented_and_a_foreign_one_is() -> None:
    assert invented_amounts(_turn("¿precio?", "El Meridiano cuesta S/ 4,850.")) == []
    assert invented_amounts(_turn("¿precio?", "El Meridiano cuesta S/ 4,500.")) == [450_000]


def test_the_customers_own_budget_is_allowed_unless_asked_not_to() -> None:
    turn = _turn("Tengo S/ 5,000", "Con tus S/ 5,000 puedes ver el Meridiano 40.")
    assert invented_amounts(turn) == []
    assert invented_amounts(turn, allow_user=False) == [500_000]


def test_budget_buckets_in_quick_replies_are_not_claims_but_a_priced_button_is() -> None:
    buckets = _turn("hola", "¿Qué presupuesto tienes?", ("Hasta 2.000 PEN", "Más de 5.000 PEN"))
    assert invented_amounts(buckets) == []
    priced = _turn("hola", "Mira este.", ("Ver por S/ 1",))
    assert invented_amounts(priced) == [100]


def test_statuses_numbers_and_declines() -> None:
    assert mentions_status("Tu pedido está en preparación.", "en_preparacion")
    assert not mentions_status("Tu pedido está en preparación.", "enviado")
    assert numbers_in("cada 5 años o 10 cm") == {"5", "10"}
    assert declines("Eso no está documentado en la guía.")
    assert not declines("Debes cambiar la pila cada 2 años.")
