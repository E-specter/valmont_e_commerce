"""Tarjetas de producto desde la BD (SPEC assistant R3, R19): sin SQL propio."""

from collections.abc import Callable, Sequence
from contextlib import AbstractContextManager
from datetime import datetime

from sqlalchemy.orm import Session

from valmont.modules.assistant.adapters.tools import Builders
from valmont.modules.assistant.application import ProductCard
from valmont.modules.assistant.domain import (
    MAX_REASON_CHARS,
    ProductProfile,
    StoredCard,
    TasteBook,
    clean_untrusted_text,
    profile_matches,
    valid_slug,
)
from valmont.modules.catalog.domain import AvailabilityStatus, ProductSummary
from valmont.shared.product_snapshots import image_url


def card_from_summary(
    item: ProductSummary, reason: str, book: TasteBook, now: datetime
) -> ProductCard:
    p, pricing = item.product, item.pricing
    diameter = p.case_diameter_mm
    profile = ProductProfile(
        slug=p.slug,
        category=item.category.slug,
        movement=item.movement.code if item.movement else None,
        case_material=item.case_material.code if item.case_material else None,
        case_diameter_mm=round(diameter) if diameter is not None else None,
        water_resistance_m=p.water_resistance_m,
        price_cents=pricing.price,
        available=item.availability.status is not AvailabilityStatus.OUT_OF_STOCK,
    )
    image = item.main_image
    return ProductCard(
        slug=p.slug,
        name=clean_untrusted_text(p.name, 120),
        price_cents=pricing.price,
        original_price_cents=pricing.list_price if pricing.discount_amount > 0 else None,
        availability_status=item.availability.status.value,
        lead_time_days=item.availability.lead_time_days,
        image_path=image_url(image.storage_path) if image else None,
        image_alt=clean_untrusted_text(image.alt, 150) if image else None,
        reason=clean_untrusted_text(reason, MAX_REASON_CHARS),
        matches=profile_matches(profile, book, now),
    )


class SqlCardReader:
    """`CardReader`: descarta despublicados y agotados; una sesión corta por lectura."""

    def __init__(
        self,
        session_factory: Callable[[], AbstractContextManager[Session]],
        builders: Builders,
    ) -> None:
        self._session_factory = session_factory
        self._builders = builders

    def cards(
        self, refs: Sequence[StoredCard], book: TasteBook, now: datetime
    ) -> list[ProductCard]:
        out: list[ProductCard] = []
        with self._session_factory() as session:
            products = self._builders.product_repository(session)
            for ref in refs:
                if not valid_slug(ref.slug):
                    continue
                item = products.get_published(ref.slug)
                if item is None or item.availability.status is AvailabilityStatus.OUT_OF_STOCK:
                    continue
                out.append(card_from_summary(item, ref.reason, book, now))
        return out
