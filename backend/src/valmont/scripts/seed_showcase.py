"""Catálogo realista de pruebas (T-209, D-063): SOLO DESARROLLO Y PRUEBAS, NUNCA PRODUCCIÓN.

    uv run python -m valmont.scripts.seed_showcase

Crea 5 categorías, los movimientos y materiales de caja que falten (no depende de seed_dev) y 12
relojes Valmont (SKU VMT-…) publicados, con su foto y su stock. Las fotos (scripts/showcase/*.webp)
son imágenes generadas con IA de diseños originales: no son productos reales. Es idempotente: lo
que ya existe (por sku, slug o code) no se vuelve a crear ni a subir, y el stock solo se fija en
los productos sin fila de stock. No toca los DEMO-* de seed_dev, del que dependen las E2E. Se
niega a correr con ENVIRONMENT=prod.
"""

import argparse
import json
import sys
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from valmont.modules.audit.adapters.persistence import SqlAuditRecorder
from valmont.modules.catalog.adapters.admin_http import get_image_storage
from valmont.modules.catalog.adapters.image_optimizer import PillowImageOptimizer
from valmont.modules.catalog.adapters.persistence import (
    SqlAttributeRepository,
    SqlCategoryRepository,
    SqlProductRepository,
)
from valmont.modules.catalog.application import (
    Actor,
    AddProductImage,
    CreateCategory,
    CreateProduct,
    ImageOptimizer,
    ImageStorage,
    PublishProduct,
)
from valmont.modules.catalog.domain import (
    AttributeKind,
    AttributeValue,
    OrderPolicy,
    ProductStatus,
    SpecEntry,
)
from valmont.modules.inventory.adapters.persistence import (
    InventoryItemRow,
    SqlAvailabilityReader,
    SqlMovementRepository,
    SqlStockRepository,
)
from valmont.modules.inventory.application import Actor as InventoryActor
from valmont.modules.inventory.application import RecordMovement
from valmont.modules.inventory.domain import MovementKind
from valmont.scripts.seed_dev import ATTRIBUTES, _products_by_sku
from valmont.shared.config import get_settings
from valmont.shared.db import get_engine

DIR = Path(__file__).parent / "showcase"
SYSTEM = Actor(None, None)  # AUDIT-R5: actor nulo = sistema
INVENTORY_SYSTEM = InventoryActor(None, None)
STOCK_NOTE = "Catálogo realista de pruebas"
DESCRIPTION = (
    "Solo desarrollo y pruebas, nunca producción. Las fotos son imágenes generadas con IA de "
    "diseños originales, no productos reales."
)


def seed(
    session: Session, storage: ImageStorage, optimizer: ImageOptimizer, data: dict[str, Any]
) -> dict[str, int]:
    """Crea lo que falte y confirma por producto: si algo falla, lo ya hecho se queda."""
    categories, attributes = SqlCategoryRepository(session), SqlAttributeRepository(session)
    products, audit = SqlProductRepository(session), SqlAuditRecorder(session)
    record_movement = RecordMovement(
        SqlStockRepository(session),
        SqlAvailabilityReader(session),
        SqlMovementRepository(session),
        audit,
    )
    done = {"categorías": 0, "valores": 0, "productos": 0, "imágenes": 0, "publicados": 0}
    done |= {"ajustes de stock": 0, "ya existían": 0}

    by_slug = {category.slug: category for category in categories.list_all()}
    for fields in data["categories"]:
        if fields["slug"] not in by_slug:
            by_slug[fields["slug"]] = CreateCategory(categories)(fields)
            done["categorías"] += 1
    extra = [AttributeValue(m["code"], m["label"], m["position"]) for m in data["materials"]]
    wanted = {
        kind: [*values, *(extra if kind is AttributeKind.CASE_MATERIAL else [])]
        for kind, values in ATTRIBUTES.items()  # los de seed_dev: la semilla no depende de él
    }
    for kind, values in wanted.items():
        codes = {value.code for value in attributes.list_all(kind)}
        for value in values:
            if value.code not in codes:
                attributes.add(kind, value)
                done["valores"] += 1
    session.commit()

    by_sku = _products_by_sku(products)
    for watch in data["watches"]:
        if (view := by_sku.get(watch["sku"])) is None:
            values = {
                "sku": watch["sku"],
                "name": watch["name"],
                "description": watch["description"],
                "category_id": by_slug[watch["category"]].id,
                "price": watch["price_pen"] * 100,  # céntimos de PEN con IGV
                "order_policy": OrderPolicy(watch["order_policy"]),
                "lead_time_days": watch["lead_time_days"],
                "movement_code": watch["movement"],
                "case_material_code": watch["material"],
                "case_diameter_mm": Decimal(watch["diameter_mm"]),
                "water_resistance_m": watch["water_resistance_m"],
                "specs": tuple(SpecEntry(s["label"], s["value"]) for s in watch["specs"]),
            }
            view = CreateProduct(products, audit)(values, SYSTEM)
            done["productos"] += 1
        else:
            done["ya existían"] += 1
            print(f"ya existe {watch['sku']}")
        if not view.images:
            photo = (DIR / watch["image"]).read_bytes()
            AddProductImage(products, storage, optimizer)(view.product.id, photo, watch["alt"])
            done["imágenes"] += 1
        if view.product.status is not ProductStatus.PUBLISHED:
            PublishProduct(products, categories, audit)(view.product.id, SYSTEM)  # CATALOG-R2
            done["publicados"] += 1
        # Solo sin fila de stock: no pisa lo que haya cambiado el admin ni repite movimientos.
        if watch["units"] and session.get(InventoryItemRow, view.product.id) is None:
            adjust = MovementKind.AJUSTE_INVENTARIO
            record_movement(view.product.id, adjust, watch["units"], STOCK_NOTE, INVENTORY_SYSTEM)
            done["ajustes de stock"] += 1
        session.commit()
    return done


def main() -> None:
    argparse.ArgumentParser(description=DESCRIPTION, prog="seed_showcase").parse_args()
    if get_settings().environment == "prod":
        sys.exit("seed_showcase: se niega a correr con ENVIRONMENT=prod; no se ha escrito nada.")
    data = json.loads((DIR / "catalog.json").read_text(encoding="utf-8"))
    with Session(get_engine()) as session:
        done = seed(session, get_image_storage(), PillowImageOptimizer(), data)
    print(
        f"seed_showcase: {len(data['watches'])} relojes listos. "
        + ", ".join(f"{count} {name}" for name, count in done.items())
    )


if __name__ == "__main__":
    main()
