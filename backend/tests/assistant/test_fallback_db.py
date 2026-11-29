"""`SqlFallbackReader` contra la BD real (T-182; SPEC R9, RF08.07; CA-ASSISTANT-18, 01, 02, 07): sin
modelo, `product` da hasta 3 tarjetas de la búsqueda con el texto del cliente,
`recommendations` hasta
3 filtradas con los gustos vigentes y `order` los últimos 3 pedidos del propio usuario.
Datos ficticios; todo se deshace al terminar."""

from datetime import timedelta
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy.orm import Session

from tests.assistant.assistant_fakes import NOW, taste
from tests.assistant.tools_helpers import (
    AUTOMATIC,
    QUARTZ,
    UUID_RE,
    SessionProbe,
    Shop,
    add_watch,
    context,
    real_builders,
    seed_shop,
    watching,
)
from tests.cart.cart_helpers import add_profile
from tests.orders.orders_helpers import shipping_delivery
from tests.orders.orders_read_helpers import make_order
from valmont.modules.assistant.adapters.fallback import SqlFallbackReader
from valmont.modules.assistant.application import DegradedContent
from valmont.modules.assistant.domain import (
    MAX_QUICK_REPLIES,
    MAX_QUICK_REPLY_CHARS,
    MAX_REPLY_CHARS,
    Match,
    Mode,
    Taste,
    TasteBook,
    TasteKey,
    TasteStatus,
    format_pen,
)
from valmont.modules.orders.domain import Order, format_order_number

pytestmark = pytest.mark.integration

EMPTY = TasteBook(())
RECIPIENT = "Beatriz Quispe Salazar"
PHONE = "+51912345678"
ADDRESS = "Jr. de las Camelias 4821, dpto 302"


@pytest.fixture
def shop(db_session: Session) -> Shop:
    return seed_shop(db_session)


def find(
    shop: Shop,
    mode: Mode,
    text: str | None = None,
    book: TasteBook = EMPTY,
    user: UUID | None = None,
) -> tuple[DegradedContent, SessionProbe]:
    probe = SessionProbe(shop.session)
    reader = SqlFallbackReader(probe, real_builders())
    user_id = user or add_profile(shop.session)
    return reader.find(mode, context(user_id, mode), book, text), probe


def book(*tastes: Taste) -> TasteBook:
    return TasteBook(tuple(tastes))


def well_formed(content: DegradedContent, *, message: bool = False) -> None:
    """`AnswerMessage` antepone el texto fijo del motivo: el mensaje del lector puede ir vacío
    salvo en `order`, donde lleva los pedidos."""
    assert isinstance(content, DegradedContent)
    assert isinstance(content.message, str)
    if message:
        assert content.message.strip()
    assert len(content.message) <= MAX_REPLY_CHARS
    assert len(content.quick_replies) <= MAX_QUICK_REPLIES
    assert all(0 < len(q) <= MAX_QUICK_REPLY_CHARS for q in content.quick_replies)
    assert len(content.cards) <= 3
    assert all(len(c.reason) <= 200 for c in content.cards)


# --- product: la búsqueda con el texto del cliente (R9) -------------------------------------------
def test_product_mode_returns_up_to_three_cards_found_with_the_customer_text(shop: Shop) -> None:
    for n in range(5):
        add_watch(
            shop, f"Cronógrafo lunar {n}", description="Fase lunar visible.", price=100_000 + n
        )
    add_watch(shop, "Reloj sencillo", description="Tres agujas.")
    content, _ = find(shop, Mode.PRODUCT, "lunar")
    well_formed(content)
    assert len(content.cards) == 3
    assert all(c.slug.startswith("cronografo-lunar") for c in content.cards)


def test_product_mode_gives_database_prices_and_only_available_published_watches(
    shop: Shop,
) -> None:
    add_watch(shop, "Aurora degradada viva", description="Aurora de prueba.", price=8_450_000)
    add_watch(shop, "Aurora degradada borrador", description="Aurora de prueba.", draft=True)
    add_watch(shop, "Aurora degradada agotada", description="Aurora de prueba.", on_hand=0)
    content, _ = find(shop, Mode.PRODUCT, "aurora degradada")
    assert [c.slug for c in content.cards] == ["aurora-degradada-viva"]
    card = content.cards[0]
    assert card.price_cents == 8_450_000
    assert card.availability_status == "in_stock"
    assert card.name == "Aurora degradada viva"


def test_product_mode_with_no_match_answers_with_a_message_and_no_cards(shop: Shop) -> None:
    add_watch(shop, "Aurora otra", description="Aurora.")
    content, _ = find(shop, Mode.PRODUCT, "palabrainexistentexyz")
    well_formed(content)
    assert content.cards == ()


def test_product_mode_without_text_still_answers(shop: Shop) -> None:
    add_watch(shop, "Aurora sin texto")
    content, _ = find(shop, Mode.PRODUCT, None)
    well_formed(content)


def test_a_hostile_text_is_only_a_search_parameter(shop: Shop) -> None:
    add_watch(shop, "Aurora hostil")
    hostile = "x'); DROP TABLE app.products;-- <script>alert(1)</script>"
    with watching(shop.session) as sql:
        content, _ = find(shop, Mode.PRODUCT, hostile)
    well_formed(content)
    assert all("DROP TABLE" not in s for s in sql.statements)


# --- recommendations: gustos vigentes (R9, R19; CA-ASSISTANT-07) ----------------------------------
def seed_prices(shop: Shop) -> None:
    add_watch(shop, "Barato auto", price=100_000, movement_code=AUTOMATIC.code)
    add_watch(shop, "Medio cuarzo", price=250_000, movement_code=QUARTZ.code)
    add_watch(shop, "Caro auto", price=900_000, movement_code=AUTOMATIC.code)


def test_recommendations_filter_the_cards_with_the_current_tastes(shop: Shop) -> None:
    seed_prices(shop)
    content, _ = find(shop, Mode.RECOMMENDATIONS, None, book(taste(TasteKey.BUDGET_MAX, 300_000)))
    well_formed(content)
    prices = {c.slug: c.price_cents for c in content.cards}
    assert prices == {"barato-auto": 100_000, "medio-cuarzo": 250_000}


def test_recommendations_put_the_watches_that_fit_all_the_tastes_first(shop: Shop) -> None:
    """El presupuesto recorta; el movimiento puede recortar u ordenar (la SPEC dice «filtradas»):
    en ambos casos la primera tarjeta es la que cumple presupuesto y movimiento."""
    seed_prices(shop)
    tastes = book(
        taste(TasteKey.BUDGET_MAX, 300_000),
        taste(TasteKey.MOVEMENTS, [AUTOMATIC.code], TasteStatus.INFERRED),
    )
    content, _ = find(shop, Mode.RECOMMENDATIONS, None, tastes)
    slugs = [c.slug for c in content.cards]
    assert slugs[0] == "barato-auto"
    assert "caro-auto" not in slugs  # fuera del presupuesto


def test_the_degraded_cards_carry_the_matches_of_the_tastes(shop: Shop) -> None:
    seed_prices(shop)
    tastes = book(
        taste(TasteKey.BUDGET_MAX, 300_000),
        taste(TasteKey.MOVEMENTS, [AUTOMATIC.code]),
    )
    content, _ = find(shop, Mode.RECOMMENDATIONS, None, tastes)
    assert content.cards[0].slug == "barato-auto"
    assert content.cards[0].matches == (Match.BUDGET, Match.MOVEMENT)
    assert all(c.price_cents <= 300_000 for c in content.cards)


def test_a_rejected_taste_does_not_filter_the_recommendations(shop: Shop) -> None:
    seed_prices(shop)
    rejected = book(taste(TasteKey.BUDGET_MAX, None, TasteStatus.REJECTED))
    content, _ = find(shop, Mode.RECOMMENDATIONS, None, rejected)
    assert {c.slug for c in content.cards} == {"barato-auto", "medio-cuarzo", "caro-auto"}


def test_an_expired_inferred_taste_does_not_filter_the_recommendations(shop: Shop) -> None:
    seed_prices(shop)
    stale = taste(
        TasteKey.BUDGET_MAX,
        120_000,
        TasteStatus.INFERRED,
        updated_at=NOW - timedelta(days=200),
        expires_at=NOW - timedelta(days=20),
    )
    content, _ = find(shop, Mode.RECOMMENDATIONS, None, book(stale))
    assert len(content.cards) == 3  # el presupuesto vencido no recorta nada


def test_recommendations_without_tastes_give_at_most_three_available_cards(shop: Shop) -> None:
    for n in range(5):
        add_watch(shop, f"Reloj libre {n}", price=100_000 + n)
    add_watch(shop, "Reloj agotado libre", on_hand=0)
    add_watch(shop, "Reloj borrador libre", draft=True)
    content, _ = find(shop, Mode.RECOMMENDATIONS, None)
    well_formed(content)
    assert len(content.cards) == 3
    assert not any(c.slug in {"reloj-agotado-libre", "reloj-borrador-libre"} for c in content.cards)


def test_recommendations_with_tastes_that_match_nothing_return_no_cards(shop: Shop) -> None:
    seed_prices(shop)
    content, _ = find(shop, Mode.RECOMMENDATIONS, None, book(taste(TasteKey.BUDGET_MAX, 10)))
    well_formed(content)
    assert content.cards == ()


# --- order: los últimos 3 del propio usuario (R9, R1) ---------------------------------------------
def place(session: Session, user: UUID, **kwargs: Any) -> Order:
    return make_order(
        session,
        user,
        delivery=shipping_delivery(recipient_name=RECIPIENT, phone=PHONE, address_line=ADDRESS),
        **kwargs,
    )


def number_of(order: Order) -> str:
    assert order.number is not None
    return format_order_number(order.number)


def test_order_mode_lists_the_last_three_orders_of_the_user(shop: Shop) -> None:
    ana = add_profile(shop.session)
    made = [place(shop.session, ana, minutes_ago=100 - n * 10) for n in range(5)]
    newest_three = [number_of(o) for o in reversed(made)][:3]
    oldest_two = [number_of(o) for o in made[:2]]

    content, _ = find(shop, Mode.ORDER, "¿dónde está mi pedido?", user=ana)

    well_formed(content, message=True)
    assert content.cards == ()
    for number in newest_three:
        assert number in content.message
    for number in oldest_two:
        assert number not in content.message
    assert format_pen(100_000) in content.message


def test_order_mode_shows_each_status_in_spanish_never_the_internal_value(shop: Shop) -> None:
    """T-204 B6: «pagado» y «en_preparacion» son valores internos; el cliente lee la etiqueta."""
    ana = add_profile(shop.session)
    made = {
        status: place(shop.session, ana, status=status, minutes_ago=10 + n * 10)
        for n, status in enumerate(("pagado", "en_preparacion", "enviado"))
    }
    labels = {"pagado": "Pagado", "en_preparacion": "En preparación", "enviado": "Enviado"}

    content, _ = find(shop, Mode.ORDER, None, user=ana)

    lines = {
        status: next(x for x in content.message.splitlines() if number_of(o) in x)
        for status, o in made.items()
    }
    for status, label in labels.items():
        assert f" · {label} · " in lines[status], lines[status]
    assert "en_preparacion" not in content.message and "_" not in content.message


def test_order_mode_never_shows_another_users_orders(shop: Shop) -> None:
    ana, luis = add_profile(shop.session), add_profile(shop.session)
    mine = place(shop.session, ana)
    theirs = [place(shop.session, luis, minutes_ago=5 + n) for n in range(3)]

    content, _ = find(shop, Mode.ORDER, None, user=ana)

    assert number_of(mine) in content.message
    assert all(number_of(o) not in content.message for o in theirs)


def test_order_mode_shows_no_delivery_data_or_ids(shop: Shop) -> None:
    ana = add_profile(shop.session)
    order = place(shop.session, ana)
    content, _ = find(shop, Mode.ORDER, None, user=ana)
    shown = " ".join([content.message, *content.quick_replies])
    for secret in (RECIPIENT, PHONE, ADDRESS, str(ana), str(order.id)):
        assert secret not in shown
    assert not UUID_RE.search(shown)


def test_order_mode_without_orders_still_answers(shop: Shop) -> None:
    content, _ = find(shop, Mode.ORDER, None)
    well_formed(content, message=True)
    assert content.cards == ()
    assert "VAL-" not in content.message


# --- Sin modelo, sesión corta y sin escrituras ----------------------------------------------------
@pytest.mark.parametrize("mode", list(Mode))
def test_every_mode_answers_with_a_well_formed_content(shop: Shop, mode: Mode) -> None:
    add_watch(shop, "Aurora modos degradado")
    content, _ = find(shop, mode, "aurora")
    well_formed(content)


@pytest.mark.parametrize("mode", [Mode.PRODUCT, Mode.RECOMMENDATIONS])
def test_reading_the_fallback_catalog_never_writes_and_uses_short_sessions(
    shop: Shop, mode: Mode
) -> None:
    add_watch(shop, "Aurora lectura degradado")
    with watching(shop.session) as sql:
        _, probe = find(shop, mode, "aurora")
    assert probe.opened >= 1 and probe.opened == probe.closed
    assert probe.max_live == 1
    assert [s for s in sql.writes if "app.assistant" in s or "app.products" in s] == []
