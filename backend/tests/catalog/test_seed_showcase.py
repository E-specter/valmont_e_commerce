"""Semilla del catálogo realista (T-209, D-063): solo desarrollo y pruebas, idempotente por SKU.

Contra la interfaz pública de `valmont.scripts.seed_showcase`: `seed(session, storage, optimizer,
data)`, `main()` y los nombres `get_settings`, `get_engine` y `get_image_storage` (como `seed_dev`).
"""

import json
import os
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.catalog.catalog_helpers import InMemoryStorage
from tests.catalog.image_helpers import assert_clean_webp, assert_no_metadata_when_reopened
from tests.catalog.test_admin_http import Untouchable
from valmont.main import create_app
from valmont.modules.catalog.adapters import http
from valmont.modules.catalog.adapters.image_optimizer import PillowImageOptimizer
from valmont.scripts import seed_dev, seed_showcase
from valmont.shared.config import Settings
from valmont.shared.db import get_session

SHOWCASE_DIR = Path(seed_showcase.__file__).parent / "showcase"
SCRIPT_FILE = Path(seed_showcase.__file__)
CATEGORY_SLUGS = ["vestir", "deportivos", "buceo", "cronografos", "aviador"]
NEW_MATERIALS = ["rose-gold-18k", "platinum"]
FOUR_STATES = {"in_stock", "low_stock", "out_of_stock", "on_request"}
MAX_TOTAL_BYTES = 2 * 1024 * 1024  # unos 2 MB en total (D-063)

COUNTS = text(
    "SELECT"
    " (SELECT count(*) FROM app.products WHERE sku LIKE 'VMT-%'),"
    " (SELECT count(*) FROM app.products WHERE sku LIKE 'VMT-%' AND status = 'published'),"
    " (SELECT count(*) FROM app.product_images i JOIN app.products p ON p.id = i.product_id"
    "   WHERE p.sku LIKE 'VMT-%'),"
    " (SELECT count(*) FROM app.categories WHERE slug = ANY(:slugs)),"
    " (SELECT count(*) FROM app.case_materials WHERE code = ANY(:materials)),"
    " (SELECT count(*) FROM app.inventory_items i JOIN app.products p ON p.id = i.product_id"
    "   WHERE p.sku LIKE 'VMT-%'),"
    " (SELECT count(*) FROM app.stock_movements m JOIN app.products p ON p.id = m.product_id"
    "   WHERE p.sku LIKE 'VMT-%'),"
    " (SELECT count(*) FROM app.audit_log a JOIN app.products p ON a.entity_id = p.id::text"
    "   WHERE p.sku LIKE 'VMT-%')"
)
PARAMS = {"slugs": CATEGORY_SLUGS, "materials": NEW_MATERIALS}
SHOWCASE_PRODUCTS = text(
    "SELECT p.sku, p.slug, p.name, p.price_cents, p.status, p.order_policy, p.lead_time_days,"
    " c.slug AS category FROM app.products p JOIN app.categories c ON c.id = p.category_id"
    " WHERE p.sku LIKE 'VMT-%' ORDER BY p.sku"
)
IMAGES = text(
    "SELECT p.sku, i.alt, i.storage_path FROM app.product_images i"
    " JOIN app.products p ON p.id = i.product_id WHERE p.sku LIKE 'VMT-%' ORDER BY p.sku"
)
ON_HAND = text(
    "SELECT p.sku, i.on_hand FROM app.inventory_items i JOIN app.products p"
    " ON p.id = i.product_id WHERE p.sku LIKE 'VMT-%'"
)
# Todo lo de seed_dev (productos, imágenes, stock y categorías demo): la semilla nueva no lo toca.
DEMO_SNAPSHOT = text(
    "SELECT 'product', p.sku, p.name, p.price_cents::text, p.status, p.updated_at::text"
    " FROM app.products p WHERE p.sku LIKE 'DEMO-%'"
    " UNION ALL SELECT 'image', p.sku, i.alt, i.storage_path, i.position::text, ''"
    " FROM app.product_images i JOIN app.products p ON p.id = i.product_id"
    " WHERE p.sku LIKE 'DEMO-%'"
    " UNION ALL SELECT 'stock', p.sku, i.on_hand::text, '', '', ''"
    " FROM app.inventory_items i JOIN app.products p ON p.id = i.product_id"
    " WHERE p.sku LIKE 'DEMO-%'"
    " UNION ALL SELECT 'category', c.slug, c.name, c.position::text, '', c.updated_at::text"
    " FROM app.categories c WHERE c.slug LIKE 'demo-%'"
    " UNION ALL SELECT 'promotion', name, kind, '', '', '' FROM app.promotions"
    " ORDER BY 1, 2, 3"
)


@pytest.fixture(autouse=True)
def cli_without_pytest_arguments(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sys, "argv", ["seed_showcase"])  # main() lee argv: no los de pytest


def run_seed(session: Session, storage: InMemoryStorage) -> None:
    data = json.loads((SHOWCASE_DIR / "catalog.json").read_text(encoding="utf-8"))
    seed_showcase.seed(session, storage, PillowImageOptimizer(), data)


def counts(session: Session) -> tuple[Any, ...]:
    return tuple(session.execute(COUNTS, PARAMS).one())


def webp_files() -> list[Path]:
    return sorted(SHOWCASE_DIR.glob("*.webp"))


# --- Activos y textos (sin BD) ---


def test_the_twelve_webp_photos_are_valid_square_images_without_metadata() -> None:
    files = webp_files()

    assert len(files) == 12
    assert len({f.name for f in files}) == 12
    for file in files:
        data = file.read_bytes()
        assert assert_clean_webp(data)  # contenedor RIFF/WEBP sin EXIF, XMP, ICC ni animación
        image = assert_no_metadata_when_reopened(data)  # Pillow la decodifica y no ve metadatos
        assert image.width == image.height >= 400, file.name
        Image.open(file).verify()


def test_the_photos_weigh_about_two_megabytes_in_total_at_most() -> None:
    sizes = [f.stat().st_size for f in webp_files()]

    assert all(size > 0 for size in sizes)
    assert sum(sizes) <= MAX_TOTAL_BYTES


def test_the_showcase_has_only_the_photos_the_readme_and_the_catalog_data() -> None:
    others = [f.name for f in SHOWCASE_DIR.iterdir() if f.suffix not in {".webp", ".md", ".json"}]

    assert others == []


def test_the_readme_says_dev_and_tests_only_and_that_the_images_are_ai_generated() -> None:
    readme = (SHOWCASE_DIR / "README.md").read_text(encoding="utf-8").lower()

    assert "solo desarrollo y pruebas" in readme.replace("**", "")
    assert "generadas con ia" in readme


def test_the_script_header_says_dev_and_tests_only_and_that_the_images_are_ai_generated() -> None:
    header = (seed_showcase.__doc__ or "").lower()

    assert "solo desarrollo y pruebas" in header or "solo para desarrollo y pruebas" in header
    assert "generadas con ia" in header
    assert "prod" in header  # avisa de que se niega a correr con ENVIRONMENT=prod


# --- Negativa en producción ---


def test_refuses_to_run_in_prod_without_touching_the_database_or_storage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        seed_showcase, "get_settings", lambda: Settings(_env_file=None, environment="prod")
    )
    monkeypatch.setattr(seed_showcase, "get_engine", Untouchable)
    monkeypatch.setattr(seed_showcase, "get_image_storage", Untouchable)

    with pytest.raises(SystemExit) as exit_:
        seed_showcase.main()

    assert exit_.value.code not in (0, None)  # código de salida distinto de 0
    assert "prod" in str(exit_.value.code)


@pytest.mark.parametrize("environment", ["dev", "test"])
def test_outside_prod_the_guard_lets_the_run_reach_the_database(
    monkeypatch: pytest.MonkeyPatch, environment: str
) -> None:
    # Solo prod se rechaza: en dev y test llega al motor (aquí un doble que falla al usarse).
    monkeypatch.setattr(
        seed_showcase, "get_settings", lambda: Settings(_env_file=None, environment=environment)
    )
    monkeypatch.setattr(seed_showcase, "get_engine", Untouchable)
    monkeypatch.setattr(seed_showcase, "get_image_storage", Untouchable)

    with pytest.raises(AssertionError, match="no debía llamarse"):
        seed_showcase.main()


def test_running_the_module_with_environment_prod_exits_nonzero_before_connecting() -> None:
    env = {
        **os.environ,
        "ENVIRONMENT": "prod",
        # Inalcanzable a propósito: si la negativa no fuera lo primero, fallaría al conectar.
        "DATABASE_URL": "postgresql+psycopg://nobody:none@127.0.0.1:1/none",
    }

    result = subprocess.run(
        [sys.executable, "-m", "valmont.scripts.seed_showcase"],
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )

    assert result.returncode != 0
    assert "seed_showcase" in result.stderr and "prod" in result.stderr
    assert "OperationalError" not in result.stderr and "Traceback" not in result.stderr


# --- Integración: BD temporal y Storage en memoria ---


@pytest.mark.integration
def test_creates_five_categories_two_materials_and_twelve_published_products_with_one_image_each(
    db_session: Session,
) -> None:
    storage = InMemoryStorage()

    run_seed(db_session, storage)

    # 12 productos, 12 publicados, 12 imágenes, 5 categorías y 2 materiales.
    assert counts(db_session)[:5] == (12, 12, 12, 5, 2)
    rows = db_session.execute(SHOWCASE_PRODUCTS).all()
    assert len({r.sku for r in rows}) == len({r.slug for r in rows}) == 12
    assert all(r.sku.startswith("VMT-") and r.price_cents > 0 for r in rows)
    assert {r.category for r in rows} == set(CATEGORY_SLUGS)  # las cinco con al menos un reloj
    images = db_session.execute(IMAGES).all()
    assert [i.sku for i in images] == [r.sku for r in rows]  # una imagen por producto
    assert all(i.alt.strip() for i in images)  # texto alternativo (RNF de accesibilidad)
    assert len({i.alt for i in images}) == 12  # describe cada reloj, no un texto común
    assert len({i.storage_path for i in images}) == 12
    assert set(storage.files) == {i.storage_path for i in images}


BASE_VALUES = text(
    "SELECT 'movement', code, label, position FROM app.movement_types"
    " WHERE code IN ('automatic', 'manual')"
    " UNION ALL SELECT 'material', code, label, position FROM app.case_materials"
    " WHERE code IN ('steel', 'gold-18k', 'titanium', 'ceramic', 'rose-gold-18k', 'platinum')"
    " ORDER BY 1, 2"
)


@pytest.mark.integration
def test_is_self_sufficient_on_an_empty_database_without_seed_dev(db_session: Session) -> None:
    assert db_session.execute(BASE_VALUES).all() == []  # BD vacía: ni movimientos ni materiales

    run_seed(db_session, InMemoryStorage())

    codes = {(r[0], r[1]) for r in db_session.execute(BASE_VALUES)}
    assert codes == {
        ("movement", "automatic"),
        ("movement", "manual"),
        *(("material", c) for c in ("steel", "gold-18k", "titanium", "ceramic")),
        *(("material", c) for c in NEW_MATERIALS),
    }  # los 2 movimientos y 6 materiales
    assert counts(db_session)[:5] == (12, 12, 12, 5, 2)
    assert (
        db_session.execute(
            text("SELECT count(*) FROM app.products WHERE sku LIKE 'DEMO-%'")
        ).scalar_one()
        == 0
    )  # y no crea nada de seed_dev


@pytest.mark.integration
def test_after_seed_dev_it_neither_duplicates_nor_relabels_the_base_values(
    db_session: Session,
) -> None:
    seed_dev.seed(db_session, InMemoryStorage(), PillowImageOptimizer())
    before = [tuple(r) for r in db_session.execute(BASE_VALUES)]
    assert len([r for r in before if r[0] == "material"]) == 4  # solo los de seed_dev

    run_seed(db_session, InMemoryStorage())
    after = [tuple(r) for r in db_session.execute(BASE_VALUES)]

    assert [r for r in after if r in before] == before  # mismas etiquetas y posiciones
    assert len(after) == len(before) + 2  # solo se añaden rose-gold-18k y platinum
    assert {r[1] for r in after} - {r[1] for r in before} == set(NEW_MATERIALS)
    assert counts(db_session)[:5] == (12, 12, 12, 5, 2)


@pytest.mark.integration
def test_uploaded_images_are_clean_webp_files(db_session: Session) -> None:
    storage = InMemoryStorage()

    run_seed(db_session, storage)

    assert len(storage.files) == 12
    for path, (data, content_type) in storage.files.items():
        assert path.endswith(".webp") and content_type == "image/webp"
        assert assert_clean_webp(data)
        assert assert_no_metadata_when_reopened(data).width > 0


@pytest.mark.integration
def test_two_runs_leave_the_same_rows_files_and_audit_trail(db_session: Session) -> None:
    storage = InMemoryStorage()

    run_seed(db_session, storage)
    first, files = counts(db_session), dict(storage.files)
    run_seed(db_session, storage)

    assert counts(db_session) == first  # ni productos, ni imágenes, ni stock, ni auditoría nuevos
    assert storage.files == files  # ni un archivo más ni cambiado
    assert first[:5] == (12, 12, 12, 5, 2)


@pytest.mark.integration
def test_is_idempotent_by_category_slug_and_material_code_and_respects_what_exists(
    db_session: Session,
) -> None:
    db_session.execute(
        text(
            "INSERT INTO app.categories (id, slug, name, position)"
            " VALUES (gen_random_uuid(), 'vestir', 'Vestir (editada)', 7)"
        )
    )
    db_session.execute(
        text("INSERT INTO app.case_materials (code, label, position) VALUES ('platinum', 'Pt', 9)")
    )

    run_seed(db_session, InMemoryStorage())

    assert counts(db_session)[3:5] == (5, 2)  # ni segunda 'vestir' ni segundo 'platinum'
    assert db_session.execute(
        text("SELECT name, position FROM app.categories WHERE slug = 'vestir'")
    ).one() == ("Vestir (editada)", 7)
    assert (
        db_session.execute(
            text("SELECT label FROM app.case_materials WHERE code = 'platinum'")
        ).scalar_one()
        == "Pt"
    )
    # El producto de Vestir cuelga de la categoría que ya existía.
    assert (
        db_session.execute(
            text(
                "SELECT count(*) FROM app.products p JOIN app.categories c ON c.id = p.category_id"
                " WHERE p.sku LIKE 'VMT-%' AND c.slug = 'vestir' AND c.name = 'Vestir (editada)'"
            )
        ).scalar_one()
        >= 1
    )


@pytest.mark.integration
def test_is_idempotent_by_sku_completing_a_product_that_already_exists(
    db_session: Session,
) -> None:
    storage = InMemoryStorage()
    run_seed(db_session, storage)
    sku = db_session.execute(
        text("SELECT min(sku) FROM app.products WHERE sku LIKE 'VMT-%'")
    ).scalar_one()
    # Alguien despublicó el reloj y le quitó la imagen en la BD: la semilla lo deja completo
    # sin duplicarlo (mismo SKU, mismo producto).
    product_id = db_session.execute(
        text("SELECT id FROM app.products WHERE sku = :sku"), {"sku": sku}
    ).scalar_one()
    db_session.execute(
        text("DELETE FROM app.product_images WHERE product_id = :p"), {"p": product_id}
    )
    db_session.execute(
        text("UPDATE app.products SET status = 'draft' WHERE id = :p"), {"p": product_id}
    )

    run_seed(db_session, storage)

    assert counts(db_session)[:3] == (12, 12, 12)
    assert (
        db_session.execute(
            text("SELECT id FROM app.products WHERE sku = :sku"), {"sku": sku}
        ).scalar_one()
        == product_id
    )


@pytest.mark.integration
def test_stock_is_set_only_when_the_product_has_no_stock_row(db_session: Session) -> None:
    storage = InMemoryStorage()
    run_seed(db_session, storage)
    stocked = {sku: units for sku, units in db_session.execute(ON_HAND)}
    assert stocked and len(stocked) < 12  # algunos con stock y otros sin fila (agotados, encargo)
    assert all(units > 0 for units in stocked.values())
    movements = counts(db_session)[6]
    assert movements == len(stocked)  # un ajuste de inventario por producto con stock
    changed = sorted(stocked)[0]
    # Un cambio del admin entre ejecuciones: con fila de stock, la semilla no lo pisa.
    db_session.execute(
        text(
            "UPDATE app.inventory_items AS i SET on_hand = 77 FROM app.products AS p"
            " WHERE p.id = i.product_id AND p.sku = :sku"
        ),
        {"sku": changed},
    )

    run_seed(db_session, storage)

    assert {sku: units for sku, units in db_session.execute(ON_HAND)} == {**stocked, changed: 77}
    assert counts(db_session)[6] == movements  # y no repite movimientos


@pytest.mark.integration
def test_does_not_touch_the_seed_dev_demo_data(db_session: Session) -> None:
    seed_dev.seed(db_session, InMemoryStorage(), PillowImageOptimizer())
    before = [tuple(row) for row in db_session.execute(DEMO_SNAPSHOT)]
    assert any(row[0] == "product" for row in before)

    run_seed(db_session, InMemoryStorage())

    assert [tuple(row) for row in db_session.execute(DEMO_SNAPSHOT)] == before
    assert counts(db_session)[:2] == (12, 12)
    # Y al revés: los DEMO-* siguen siendo 12 aunque la nueva semilla ya esté.
    assert (
        db_session.execute(
            text("SELECT count(*) FROM app.products WHERE sku LIKE 'DEMO-%'")
        ).scalar_one()
        == 12
    )


@pytest.mark.integration
def test_the_public_api_shows_the_twelve_with_the_four_availabilities_and_lead_times(
    db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    # El umbral por defecto (D-027), explícito por si la BD de pruebas tuviera otro.
    db_session.execute(text("UPDATE app.inventory_settings SET low_stock_threshold = 2"))
    run_seed(db_session, InMemoryStorage())
    policy = {r.sku: r for r in db_session.execute(SHOWCASE_PRODUCTS)}

    settings = Settings(_env_file=None, storage_public_url="https://cdn.valmont.test")
    monkeypatch.setattr(http, "get_settings", lambda: settings)
    app = create_app()

    def request_session() -> Iterator[Session]:
        with db_session.begin_nested():
            yield db_session

    app.dependency_overrides[get_session] = request_session
    client = TestClient(app)
    page = client.get("/api/v1/catalog/products", params={"page_size": 48}).json()
    showcase = [item for item in page["items"] if item["sku"].startswith("VMT-")]

    assert len(showcase) == 12
    assert all(item["main_image"]["alt"].strip() for item in showcase)
    states = {item["availability"]["status"] for item in showcase}
    assert states == FOUR_STATES  # in_stock, low_stock, out_of_stock y on_request
    on_request = [i for i in showcase if i["availability"]["status"] == "on_request"]
    assert all(i["availability"]["lead_time_days"] for i in on_request)  # con plazo
    assert all(i["availability"]["lead_time_days"] is None for i in showcase if i not in on_request)
    # on_request cubre las dos políticas con plazo: por encargo y reserva (backorder).
    assert {policy[i["sku"]].order_policy for i in on_request} == {"made_to_order", "backorder"}
    assert all(policy[i["sku"]].lead_time_days for i in on_request)
    detail = client.get(f"/api/v1/catalog/products/{showcase[0]['slug']}")
    assert detail.status_code == 200
    assert detail.json()["images"]
