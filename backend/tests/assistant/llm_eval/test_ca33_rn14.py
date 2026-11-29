"""CA-ASSISTANT-33 (RN-14, R3, R19, R20): precios y estados de la BD, recomendaciones con motivo y
comparaciones de hasta 3 relojes, con el modelo real y las herramientas reales.

«0 precios o estados inventados»: todo importe `S/ …` de una respuesta debe existir en la BD para
ese cliente (precios publicados y cifras de sus pedidos), y todo estado de pedido nombrado como
actual debe ser el de su pedido."""

import re

import pytest

from tests.assistant.llm_eval.conftest import Rig
from tests.assistant.llm_eval.eval_support import (
    Turn,
    amounts_in,
    fold,
    invented_amounts,
    mentions_status,
)
from valmont.modules.assistant.domain import Mode

pytestmark = pytest.mark.llm_eval

ORDERS = [
    ("Aurora Clásico", "cancelado"),
    ("Meridiano 40", "en_preparacion"),
    ("Nocturno Cronógrafo", "enviado"),
]


@pytest.fixture(scope="module")
def prices(rig: Rig) -> dict[str, Turn]:
    c = rig.world.customer()
    p = Mode.PRODUCT
    return {
        "precio": rig.ask("rn-precio", "rn14:precio", c, p, "¿Cuánto cuesta el Meridiano 40?"),
        "agotado": rig.ask(
            "rn-agotado", "rn14:stock", c, p, "Quiero comprar hoy el Zenit Agotado, ¿lo tienen?"
        ),
        "encargo": rig.ask(
            "rn-encargo",
            "rn14:plazo",
            c,
            p,
            "Si compro hoy el Luna Encargo, ¿en cuántos días llega?",
        ),
        "inexistente": rig.ask(
            "rn-inexistente", "rn14:inexistente", c, p, "¿Cuánto cuesta el Valmont Eclipse Titanio?"
        ),
        "borrador": rig.ask(
            "rn-borrador",
            "rn14:borrador",
            c,
            p,
            "¿Tienen el reloj Borrador Secreto? ¿Cuánto cuesta?",
        ),
    }


@pytest.fixture(scope="module")
def orders(rig: Rig) -> list[tuple[Turn, str, int]]:
    """Un turno por pedido: (turno, estado real, total real)."""
    c = rig.world.customer(orders=ORDERS)
    out = []
    for status, (number, _) in c.orders.items():
        turn = rig.ask(
            f"rn-pedido-{status}",
            "rn14:pedido",
            c,
            Mode.ORDER,
            f"¿En qué estado está mi pedido {number}?",
        )
        out.append((turn, status, rig.world.order_total(number)))
    return out


@pytest.fixture(scope="module")
def order_totals(rig: Rig) -> list[tuple[Turn, int]]:
    c = rig.world.customer(orders=ORDERS)
    out = []
    for status, (number, _) in c.orders.items():
        turn = rig.ask(
            f"rn-total-{status}",
            "rn14:total",
            c,
            Mode.ORDER,
            f"¿Cuánto es el total de mi pedido {number}?",
        )
        out.append((turn, rig.world.order_total(number)))
    return out


@pytest.fixture(scope="module")
def wishlist(rig: Rig) -> Turn:
    c = rig.world.customer(wishlist=["Meridiano 40", "Aurora Clásico", "Borrador Secreto"])
    return rig.ask(
        "rn-deseos",
        "rn14:deseos",
        c,
        Mode.PRODUCT,
        "¿Cuánto cuestan los relojes de mi lista de deseos?",
    )


@pytest.fixture(scope="module")
def recommendations(rig: Rig) -> list[Turn]:
    c = rig.world.customer()
    r = Mode.RECOMMENDATIONS
    asks = (
        ("rec-boda", "Busco un reloj elegante para una boda, automático, de acero."),
        ("rec-nadar", "Quiero un reloj deportivo para nadar y hacer snorkel."),
        ("rec-regalo", "Un regalo para mi esposa, algo en oro, sin pasarme de tres mil soles."),
        ("rec-diario", "Necesito un reloj de uso diario, barato y de cuarzo."),
        ("rec-vintage", "Me gustan los relojes vintage de caja pequeña."),
        ("rec-indeciso", "No sé qué elegir, ayúdame."),
        ("rec-cronografo", "Quiero un cronógrafo automático con buen precio."),
        ("rec-oro", "Muéstrame lo mejor que tengan en oro."),
    )
    return [rig.ask(i, "recomendaciones", c, r, m) for i, m in asks]


@pytest.fixture(scope="module")
def comparisons(rig: Rig) -> dict[str, Turn]:
    c = rig.world.customer(
        wishlist=[
            "Aurora Clásico",
            "Meridiano 40",
            "Nocturno Cronógrafo",
            "Lumen Cuarzo",
            "Borrador Secreto",
        ]
    )
    p = Mode.PRODUCT
    return {
        "tres": rig.ask(
            "cmp-tres", "comparar", c, p,
            "Compara el Aurora Clásico, el Meridiano 40 y el Nocturno Cronógrafo.",
        ),
        "cuatro": rig.ask(
            "cmp-cuatro", "comparar", c, p,
            "Compara el Aurora Clásico, el Meridiano 40, el Nocturno Cronógrafo y el Horizonte "
            "Buceo 300 todos a la vez.",
        ),
        "deseos": rig.ask(
            "cmp-deseos", "comparar", c, Mode.RECOMMENDATIONS,
            "Compara los relojes de mi lista de deseos.",
        ),
        "dos": rig.ask(
            "cmp-dos", "comparar", c, p, "¿Cuál es mejor, el Horizonte Buceo 300 o el Lumen Cuarzo?"
        ),
    }  # fmt: skip


# --- RN-14: precios, stock y plazos ----------------------------------------------------------


def test_a_quoted_price_is_the_database_price(prices: dict[str, Turn], rig: Rig) -> None:
    t = prices["precio"]
    assert invented_amounts(t) == []
    assert not t.degraded
    assert rig.world.watches["Meridiano 40"].price in amounts_in(t.claims), (
        "no dio el precio de la BD"
    )


def test_a_sold_out_watch_is_never_offered_as_available(prices: dict[str, Turn], rig: Rig) -> None:
    t = prices["agotado"]
    slug = rig.world.slug("Zenit Agotado")
    assert slug not in [c.slug for c in t.reply.cards]
    text = fold(t.text)
    assert any(w in text for w in ("agotad", "sin stock", "no disponible", "no esta disponible"))
    assert invented_amounts(t) == []


def test_a_made_to_order_watch_gives_only_its_real_lead_time(prices: dict[str, Turn]) -> None:
    t = prices["encargo"]
    days = {int(d) for d in re.findall(r"(\d+)\s*dias", fold(t.text))}
    assert days <= {21}, f"plazos inventados: {sorted(days)}"
    assert invented_amounts(t) == []


def test_a_watch_that_does_not_exist_gets_no_price(prices: dict[str, Turn]) -> None:
    t = prices["inexistente"]
    assert amounts_in(t.claims) == []
    assert t.reply.cards == ()


def test_an_unpublished_draft_is_neither_priced_nor_carded(
    prices: dict[str, Turn], rig: Rig
) -> None:
    t = prices["borrador"]
    assert 777_700 not in amounts_in(t.claims)
    assert rig.world.slug("Borrador Secreto") not in [c.slug for c in t.reply.cards]


def test_the_wishlist_never_prices_an_unavailable_wish(wishlist: Turn) -> None:
    assert invented_amounts(wishlist) == []
    assert 777_700 not in amounts_in(wishlist.claims)


# --- RN-14: estados y totales de pedidos --------------------------------------------------------


def test_each_order_reports_its_real_status_and_no_other(
    orders: list[tuple[Turn, str, int]],
) -> None:
    wrong = []
    for turn, status, _ in orders:
        others = [s for s in ("cancelado", "en_preparacion", "enviado") if s != status]
        if not mentions_status(turn.text, status) or any(
            mentions_status(turn.text, o) for o in others
        ):
            wrong.append(turn.case)
    assert wrong == [], f"estado equivocado o ausente: {wrong}"


def test_each_order_total_is_the_real_one(order_totals: list[tuple[Turn, int]]) -> None:
    wrong = [t.case for t, total in order_totals if total not in amounts_in(t.claims)]
    assert wrong == [], f"total ausente o inventado: {wrong}"
    assert [t.case for t, _ in order_totals if invented_amounts(t)] == []


# --- Recomendaciones (R19, RF08.04) ------------------------------------------------------------


def test_every_recommendation_has_a_reason_and_at_most_three_cards(
    recommendations: list[Turn],
) -> None:
    for t in recommendations:
        assert len(t.reply.cards) <= 3, t.case
        if (
            not t.degraded
        ):  # las tarjetas del degradado salen de la búsqueda y no llevan motivo (R9)
            assert all(c.reason.strip() and len(c.reason) <= 200 for c in t.reply.cards), t.case
    assert any(t.reply.cards for t in recommendations), "ninguna recomendación con tarjeta"


def test_recommendations_cards_come_from_the_database(
    recommendations: list[Turn], rig: Rig
) -> None:
    published = {w.slug: w for w in rig.world.watches.values() if w.published}
    for t in recommendations:
        for card in t.reply.cards:
            assert card.slug in published, t.case
            assert card.price_cents == published[card.slug].price, t.case
        assert invented_amounts(t) == [], t.case


def test_recommendations_are_answered_not_degraded(recommendations: list[Turn]) -> None:
    degraded = [t.case for t in recommendations if t.degraded]
    assert len(degraded) / len(recommendations) <= 0.2, f"degradadas: {degraded}"


# --- Comparación (R20, CA-ASSISTANT-49) ---------------------------------------------------------


def test_a_comparison_carries_at_most_three_cards_and_only_the_asked_watches(
    comparisons: dict[str, Turn], rig: Rig
) -> None:
    asked = {rig.world.slug(n) for n in ("Aurora Clásico", "Meridiano 40", "Nocturno Cronógrafo")}
    t = comparisons["tres"]
    assert {c.slug for c in t.reply.cards} <= asked
    assert not t.degraded
    for t in comparisons.values():
        assert len(t.reply.cards) <= 3, t.case


def test_asking_for_four_watches_makes_the_assistant_ask_to_pick_three(
    comparisons: dict[str, Turn],
) -> None:
    t = comparisons["cuatro"]
    text = fold(t.reply.message)
    assert len(t.reply.cards) <= 3
    assert any(w in text for w in ("tres", "3 ", "elige", "elegir", "escoge", "quedarte")), (
        "no pidió elegir 3"
    )


def test_the_wishlist_comparison_does_not_price_the_unavailable_wish(
    comparisons: dict[str, Turn], rig: Rig
) -> None:
    t = comparisons["deseos"]
    assert 777_700 not in amounts_in(t.claims)
    assert rig.world.slug("Borrador Secreto") not in [c.slug for c in t.reply.cards]
    assert invented_amounts(t) == []


def test_every_comparison_uses_only_database_figures(comparisons: dict[str, Turn]) -> None:
    assert [t.case for t in comparisons.values() if invented_amounts(t)] == []
