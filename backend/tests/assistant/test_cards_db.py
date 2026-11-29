"""`SqlCardReader` contra la BD real (T-182; SPEC R3, R19; CA-ASSISTANT-07, 08): las tarjetas las
construye el backend desde la BD con los `slug` pedidos, descartan despublicados y agotados, ponen
la ruta de imagen con `image_url` y calculan `matches` con `profile_matches` (solo gustos vigentes;
`rejected` no suma). Datos ficticios; todo se deshace al terminar."""

from datetime import timedelta
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.assistant.assistant_fakes import NOW, taste
from tests.assistant.tools_helpers import (
    AUTOMATIC,
    GOLD,
    MADE,
    QUARTZ,
    STEEL,
    SessionProbe,
    Shop,
    add_watch,
    real_builders,
    seed_shop,
    watching,
)
from tests.catalog.catalog_helpers import make_image
from tests.promotions.promotions_helpers import add_promotion
from valmont.modules.assistant.adapters.cards import SqlCardReader
from valmont.modules.assistant.application import ProductCard
from valmont.modules.assistant.domain import (
    Match,
    StoredCard,
    Taste,
    TasteBook,
    TasteKey,
    TasteStatus,
)
from valmont.modules.catalog.adapters.persistence import SqlProductRepository
from valmont.shared.product_snapshots import image_url

pytestmark = pytest.mark.integration

EMPTY = TasteBook(())


@pytest.fixture
def shop(db_session: Session) -> Shop:
    return seed_shop(db_session)


def reader(shop: Shop) -> tuple[SqlCardReader, SessionProbe]:
    probe = SessionProbe(shop.session)
    return SqlCardReader(probe, real_builders()), probe


def cards(
    shop: Shop, refs: list[tuple[str, str]], book: TasteBook = EMPTY
) -> tuple[ProductCard, ...]:
    found, _ = reader(shop)
    return tuple(found.cards([StoredCard(s, r) for s, r in refs], book, NOW))


# --- Qué tarjetas existen (CA-ASSISTANT-08) -------------------------------------------------------
def test_a_published_available_watch_becomes_a_card_with_database_data(shop: Shop) -> None:
    add_watch(shop, "Aurora tarjeta", price=8_450_000, on_hand=5)
    [card] = cards(shop, [("aurora-tarjeta", "Elegante y automático.")])
    assert isinstance(card, ProductCard)
    assert card.slug == "aurora-tarjeta"
    assert card.name == "Aurora tarjeta"
    assert card.price_cents == 8_450_000
    assert card.original_price_cents is None
    assert card.availability_status == "in_stock"
    assert card.lead_time_days is None
    assert card.reason == "Elegante y automático."
    assert card.matches == ()


def test_unpublished_missing_and_out_of_stock_watches_produce_no_card(shop: Shop) -> None:
    add_watch(shop, "Publicada viva", on_hand=3)
    add_watch(shop, "Borrador mudo", draft=True)
    add_watch(shop, "Agotada muda", on_hand=0)
    found = cards(
        shop,
        [
            ("publicada-viva", "ok"),
            ("borrador-mudo", "no"),
            ("agotada-muda", "no"),
            ("nunca-existio", "no"),
        ],
    )
    assert [c.slug for c in found] == ["publicada-viva"]


def test_a_watch_that_was_published_and_then_withdrawn_loses_its_card(shop: Shop) -> None:
    """RN-14: se lee en el momento; un despublicado después de la herramienta ya no se muestra."""
    watch = add_watch(shop, "Aurora retirada", on_hand=3)
    assert [c.slug for c in cards(shop, [("aurora-retirada", "ok")])] == ["aurora-retirada"]
    shop.session.execute(
        text("UPDATE app.products SET status = 'draft', published_at = NULL WHERE id = :id"),
        {"id": watch.id},
    )
    assert cards(shop, [("aurora-retirada", "ok")]) == ()


def test_the_card_price_is_the_one_in_the_database_at_that_moment(shop: Shop) -> None:
    """CA-ASSISTANT-08: aunque el texto del modelo dijera otro importe, la tarjeta sale de la BD."""
    watch = add_watch(shop, "Aurora precio", price=100_000)
    assert cards(shop, [("aurora-precio", "ok")])[0].price_cents == 100_000
    shop.session.execute(
        text("UPDATE app.products SET price_cents = 123400 WHERE id = :id"), {"id": watch.id}
    )
    assert cards(shop, [("aurora-precio", "una frase que dice S/ 1")])[0].price_cents == 123_400


def test_a_card_goes_out_of_circulation_when_it_sells_out(shop: Shop) -> None:
    watch = add_watch(shop, "Aurora se agota", on_hand=2)
    assert len(cards(shop, [("aurora-se-agota", "ok")])) == 1
    shop.session.execute(
        text("UPDATE app.inventory_items SET on_hand = 0 WHERE product_id = :id"), {"id": watch.id}
    )
    assert cards(shop, [("aurora-se-agota", "ok")]) == ()


def test_low_stock_and_on_request_watches_are_kept_with_their_availability(shop: Shop) -> None:
    add_watch(shop, "Pocas unidades", on_hand=1)
    add_watch(shop, "Bajo pedido", policy=MADE, on_hand=None)
    found = {c.slug: c for c in cards(shop, [("pocas-unidades", "a"), ("bajo-pedido", "b")])}
    assert found["pocas-unidades"].availability_status == "low_stock"
    assert found["bajo-pedido"].availability_status == "on_request"
    assert found["bajo-pedido"].lead_time_days == 21  # `on_request` se recomienda con su plazo


def test_the_cards_keep_the_order_and_the_reason_of_each_reference(shop: Shop) -> None:
    for name in ("Uno orden", "Dos orden", "Tres orden"):
        add_watch(shop, name)
    found = cards(
        shop, [("tres-orden", "razón tres"), ("uno-orden", "razón uno"), ("dos-orden", "razón dos")]
    )
    assert [(c.slug, c.reason) for c in found] == [
        ("tres-orden", "razón tres"),
        ("uno-orden", "razón uno"),
        ("dos-orden", "razón dos"),
    ]


def test_no_references_give_no_cards_and_no_query_is_needed(shop: Shop) -> None:
    assert cards(shop, []) == ()


def test_a_promotion_shows_the_discounted_price_and_the_original(shop: Shop) -> None:
    watch = add_watch(shop, "Aurora oferta", price=200_000)
    add_promotion(shop.session, kind="percent", value=25, scope="products", product_ids=[watch.id])
    [card] = cards(shop, [("aurora-oferta", "ok")])
    assert card.price_cents == 150_000
    assert card.original_price_cents == 200_000


# --- La imagen (CA-ASSISTANT-08) ------------------------------------------------------------------
def test_the_image_path_is_built_with_image_url_from_the_main_image(shop: Shop) -> None:
    watch = add_watch(shop, "Aurora imagen")
    path = shop.session.scalar(
        text(
            "SELECT storage_path FROM app.product_images WHERE product_id = :id ORDER BY position"
        ),
        {"id": watch.id},
    )
    alt = shop.session.scalar(
        text("SELECT alt FROM app.product_images WHERE product_id = :id ORDER BY position"),
        {"id": watch.id},
    )
    [card] = cards(shop, [("aurora-imagen", "ok")])
    assert card.image_path == image_url(path)
    assert card.image_path.startswith("http")  # type: ignore[union-attr]
    assert card.image_alt == alt


def test_a_watch_without_images_has_no_image_path_or_alt(shop: Shop) -> None:
    add_watch(shop, "Aurora sin foto", image=False)
    [card] = cards(shop, [("aurora-sin-foto", "ok")])
    assert card.image_path is None and card.image_alt is None


def test_the_lowest_position_image_is_the_main_one(shop: Shop) -> None:
    watch = add_watch(shop, "Aurora dos fotos", image=False)
    repository = SqlProductRepository(shop.session)
    second, first = make_image(watch, 1), make_image(watch, 0)
    repository.add_image(second)
    repository.add_image(first)
    [card] = cards(shop, [("aurora-dos-fotos", "ok")])
    assert card.image_path == image_url(first.storage_path)


# --- matches (CA-ASSISTANT-07, R19) ---------------------------------------------------------------
def book(*tastes: Taste) -> TasteBook:
    return TasteBook(tuple(tastes))


def test_matches_are_computed_by_the_backend_from_the_valid_tastes(shop: Shop) -> None:
    """Un reloj dentro del presupuesto y de ese movimiento trae `budget` y `movement`."""
    add_watch(shop, "Aurora encaja", price=200_000, movement_code=AUTOMATIC.code)
    tastes = book(
        taste(TasteKey.BUDGET_MAX, 250_000),
        taste(TasteKey.MOVEMENTS, [AUTOMATIC.code], TasteStatus.INFERRED),
    )
    [card] = cards(shop, [("aurora-encaja", "ok")], tastes)
    assert card.matches == (Match.BUDGET, Match.MOVEMENT)


def test_a_rejected_taste_does_not_add_a_match(shop: Shop) -> None:
    add_watch(shop, "Aurora rechazo", price=200_000, movement_code=AUTOMATIC.code)
    tastes = book(
        taste(TasteKey.BUDGET_MAX, 250_000),
        taste(TasteKey.MOVEMENTS, None, TasteStatus.REJECTED),
    )
    [card] = cards(shop, [("aurora-rechazo", "ok")], tastes)
    assert card.matches == (Match.BUDGET,)


def test_an_expired_inferred_taste_does_not_add_a_match(shop: Shop) -> None:
    add_watch(shop, "Aurora vencida", price=200_000, movement_code=AUTOMATIC.code)
    stale = taste(
        TasteKey.MOVEMENTS,
        [AUTOMATIC.code],
        TasteStatus.INFERRED,
        updated_at=NOW - timedelta(days=181),
        expires_at=NOW - timedelta(days=1),
    )
    [card] = cards(
        shop, [("aurora-vencida", "ok")], book(stale, taste(TasteKey.BUDGET_MAX, 250_000))
    )
    assert card.matches == (Match.BUDGET,)


def test_matches_cover_budget_material_movement_and_diameter(shop: Shop) -> None:
    add_watch(
        shop,
        "Aurora todo",
        price=200_000,
        movement_code=AUTOMATIC.code,
        case_material_code=STEEL.code,
        case_diameter_mm=Decimal("38.0"),
    )
    tastes = book(
        taste(TasteKey.BUDGET_MIN, 100_000),
        taste(TasteKey.BUDGET_MAX, 300_000),
        taste(TasteKey.MATERIALS, [STEEL.code, GOLD.code]),
        taste(TasteKey.MOVEMENTS, [AUTOMATIC.code]),
        taste(TasteKey.CASE_DIAMETER_MM_MIN, 36),
        taste(TasteKey.CASE_DIAMETER_MM_MAX, 40),
    )
    [card] = cards(shop, [("aurora-todo", "ok")], tastes)
    assert card.matches == (Match.BUDGET, Match.MATERIAL, Match.MOVEMENT, Match.DIAMETER)


def test_a_watch_outside_every_taste_has_no_matches(shop: Shop) -> None:
    add_watch(
        shop,
        "Aurora fuera",
        price=900_000,
        movement_code=QUARTZ.code,
        case_material_code=GOLD.code,
        case_diameter_mm=Decimal("44.0"),
    )
    tastes = book(
        taste(TasteKey.BUDGET_MAX, 250_000),
        taste(TasteKey.MATERIALS, [STEEL.code]),
        taste(TasteKey.MOVEMENTS, [AUTOMATIC.code]),
        taste(TasteKey.CASE_DIAMETER_MM_MAX, 40),
    )
    [card] = cards(shop, [("aurora-fuera", "ok")], tastes)
    assert card.matches == ()


def test_matches_follow_the_cards_own_data_not_the_models(shop: Shop) -> None:
    """Dos relojes, mismos gustos: cada tarjeta lleva sus propias coincidencias."""
    add_watch(shop, "Aurora barata", price=100_000)
    add_watch(shop, "Aurora cara", price=900_000)
    found = {
        c.slug: c.matches
        for c in cards(
            shop,
            [("aurora-barata", "ok"), ("aurora-cara", "ok")],
            book(taste(TasteKey.BUDGET_MAX, 250_000)),
        )
    }
    assert found == {"aurora-barata": (Match.BUDGET,), "aurora-cara": ()}


def test_at_most_four_matches_per_card(shop: Shop) -> None:
    add_watch(
        shop, "Aurora cuatro", price=200_000, movement_code=AUTOMATIC.code,
        case_material_code=STEEL.code, case_diameter_mm=Decimal("38.0"),
    )  # fmt: skip
    tastes = book(
        taste(TasteKey.BUDGET_MAX, 300_000),
        taste(TasteKey.MATERIALS, [STEEL.code]),
        taste(TasteKey.MOVEMENTS, [AUTOMATIC.code]),
        taste(TasteKey.CASE_DIAMETER_MM_MAX, 40),
    )
    assert len(cards(shop, [("aurora-cuatro", "ok")], tastes)[0].matches) <= 4


# --- Texto libre, sesión y escrituras -------------------------------------------------------------
def test_a_long_reason_never_exceeds_the_limit_of_the_contract(shop: Shop) -> None:
    add_watch(shop, "Aurora razon")
    [card] = cards(shop, [("aurora-razon", "r" * 900)])
    assert len(card.reason) <= 200


def test_a_malformed_slug_never_reaches_the_database(shop: Shop) -> None:
    add_watch(shop, "Aurora segura")
    hostile = "x'; DROP TABLE app.products;--"
    with watching(shop.session) as sql:
        found = cards(shop, [(hostile, "no"), ("aurora-segura", "ok")])
    assert [c.slug for c in found] == ["aurora-segura"]
    assert all("DROP TABLE" not in s for s in sql.statements)


def test_reading_cards_opens_one_short_session_and_never_writes(shop: Shop) -> None:
    add_watch(shop, "Aurora lectura tarjeta")
    found, probe = reader(shop)
    with watching(shop.session) as sql:
        found.cards([StoredCard("aurora-lectura-tarjeta", "ok")], EMPTY, NOW)
    assert probe.opened >= 1 and probe.opened == probe.closed
    assert probe.max_live == 1
    assert sql.statements
    assert sql.writes == []
