"""T-217: una promoción `products` sin filas en promotion_products no tumba la lectura.

La BD admite ese estado (la FK al alcance es en cascada); el dominio no lo admite al escribir
(R4). Por HTTP contra PostgreSQL, en SAVEPOINT por solicitud; nada se confirma. Ficticios."""

from collections.abc import Iterator
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.identity.identity_helpers import T0, InMemoryProfiles, make_token, use_test_auth
from tests.promotions.promotions_helpers import add_category, add_product, add_promotion, effective
from tests.promotions.test_admin_db import (
    ABSENT,
    BASE,
    World,
    audit,
    counts,
    create,
    detail,
    error_locs,
    listed,
    patch,
    valid_body,
)
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.modules.promotions.adapters.persistence import SqlEffectivePriceReader
from valmont.modules.promotions.application import GetEffectivePrices
from valmont.shared.db import get_session

pytestmark = pytest.mark.integration

ADMIN = uuid4()
EMPTY = text("DELETE FROM app.promotion_products WHERE promotion_id = :id")
ROWS = text("SELECT count(*) FROM app.promotion_products WHERE promotion_id = :id")


@pytest.fixture
def client(db_session: Session, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    use_test_auth(monkeypatch)
    profiles = InMemoryProfiles()
    profiles.rows[ADMIN] = Profile(ADMIN, Role.ADMIN, T0, T0)
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles

    def request_session() -> Iterator[Session]:
        with db_session.begin_nested():
            yield db_session

    app.dependency_overrides[get_session] = request_session
    headers = {"Authorization": f"Bearer {make_token(str(ADMIN))}"}
    return TestClient(app, headers=headers, raise_server_exceptions=False)


@pytest.fixture
def world(db_session: Session) -> World:
    cat, other = add_category(db_session), add_category(db_session)
    return World(
        cat,
        other,
        add_product(db_session, 1_000_000, category_id=cat),
        add_product(db_session, 500_000, category_id=cat),
        add_product(db_session, 300_000, category_id=other),
    )


@pytest.fixture
def emptied(client: TestClient, db_session: Session, world: World) -> dict[str, Any]:
    """Una promoción `products` activa creada con p1 y p2 y vaciada por SQL (sus filas de
    promotion_products). Borrar un producto no la vacía: la FK al producto es RESTRICT."""
    created = create(client, valid_body(world))
    db_session.execute(EMPTY, {"id": created["id"]})
    assert db_session.scalar(ROWS, {"id": created["id"]}) == 0
    return created


def assert_empty_products(item: dict[str, Any]) -> None:
    assert item["scope"] == "products"
    assert item["product_count"] == 0
    if "products" in item:
        assert item["products"] == []


# --- Lectura de admin ---------------------------------------------------------------------------


def test_detail_of_an_emptied_products_promotion_is_200_with_no_products(
    client: TestClient, emptied: dict[str, Any]
) -> None:
    response = client.get(f"{BASE}/promotions/{emptied['id']}")

    assert response.status_code == 200, response.text
    shown = response.json()
    assert_empty_products(shown)
    assert shown["products"] == []
    assert (shown["id"], shown["name"], shown["kind"], shown["percent_off"]) == (
        emptied["id"],
        emptied["name"],
        "percent",
        15,
    )


def test_list_with_an_emptied_products_promotion_is_200_and_shows_it_with_zero_products(
    client: TestClient, world: World, emptied: dict[str, Any]
) -> None:
    other = create(client, valid_body(world, scope="catalog", product_ids=ABSENT))

    for params in ({}, {"scope": "products"}, {"status": "active"}):
        body = listed(client, **params)
        by_id = {item["id"]: item for item in body["items"]}
        assert emptied["id"] in by_id, params
        assert_empty_products(by_id[emptied["id"]])
    assert other["id"] in {item["id"] for item in listed(client)["items"]}
    assert other["id"] not in {item["id"] for item in listed(client, scope="products")["items"]}


def test_reading_an_emptied_promotion_writes_nothing(
    client: TestClient, db_session: Session, emptied: dict[str, Any]
) -> None:
    before = counts(db_session)

    detail(client, emptied["id"])
    listed(client)

    assert counts(db_session) == before
    assert len(audit(db_session, emptied["id"])) == 1  # solo la creación


# --- Precio vigente -----------------------------------------------------------------------------


def test_an_emptied_products_promotion_applies_to_no_product(
    client: TestClient, db_session: Session, world: World
) -> None:
    created = create(client, valid_body(world))
    assert effective(db_session, world.p1).price == 850_000
    db_session.execute(EMPTY, {"id": created["id"]})

    for product, list_price in ((world.p1, 1_000_000), (world.p2, 500_000), (world.p3, 300_000)):
        row = effective(db_session, product)
        assert (row.list_price, row.price, row.discount_amount, row.promotion_id) == (
            list_price,
            list_price,
            0,
            None,
        )
    prices = GetEffectivePrices(SqlEffectivePriceReader(db_session))([world.p1, world.p2, world.p3])
    assert len(prices) == 3
    assert all(price.promotion_id is None for price in prices.values())


def test_other_promotions_still_apply_while_one_is_emptied(
    client: TestClient, db_session: Session, world: World
) -> None:
    created = create(client, valid_body(world))
    db_session.execute(EMPTY, {"id": created["id"]})
    catalog = add_promotion(db_session, value=10, scope="catalog")

    row = effective(db_session, world.p1)

    assert (row.price, row.discount_amount, row.promotion_id) == (900_000, 100_000, catalog)


# --- Escritura: sigue validando el resultado (R4, R14) -------------------------------------------


def test_patch_that_keeps_the_scope_products_without_products_is_422(
    client: TestClient, db_session: Session, emptied: dict[str, Any]
) -> None:
    before = counts(db_session)

    response = patch(client, emptied["id"], {"name": "Otro nombre"})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert ["body", "product_ids"] in error_locs(response)
    assert counts(db_session) == before
    assert detail(client, emptied["id"])["name"] == emptied["name"]


def test_patch_with_products_restores_the_promotion(
    client: TestClient, db_session: Session, world: World, emptied: dict[str, Any]
) -> None:
    response = patch(client, emptied["id"], {"product_ids": [str(world.p3)]})

    assert response.status_code == 200, response.text
    assert [p["id"] for p in response.json()["products"]] == [str(world.p3)]
    assert response.json()["product_count"] == 1
    assert effective(db_session, world.p3).promotion_id == UUID(emptied["id"])


@pytest.mark.parametrize("scope", ["category", "catalog"])
def test_patch_to_another_scope_works_on_an_emptied_promotion(
    client: TestClient, db_session: Session, world: World, emptied: dict[str, Any], scope: str
) -> None:
    changes: dict[str, Any] = {"scope": scope}
    if scope == "category":
        changes["category_id"] = str(world.cat)

    response = patch(client, emptied["id"], changes)

    assert response.status_code == 200, response.text
    shown = response.json()
    assert shown["scope"] == scope
    assert (shown["products"], shown["product_count"]) == ([], 0)
    assert detail(client, emptied["id"])["scope"] == scope
    assert db_session.scalar(ROWS, {"id": emptied["id"]}) == 0
    actions = [row[0] for row in audit(db_session, emptied["id"])]
    assert actions == ["promotions.promotion_created", "promotions.promotion_updated"]
    # y ahora aplica por su nuevo alcance (p3 está en la otra categoría)
    assert effective(db_session, world.p3).promotion_id == (
        UUID(emptied["id"]) if scope == "catalog" else None
    )


def test_patch_to_the_category_scope_still_needs_the_category(
    client: TestClient, emptied: dict[str, Any]
) -> None:
    response = patch(client, emptied["id"], {"scope": "category"})

    assert response.status_code == 422
    assert ["body", "category_id"] in error_locs(response)


def test_repeating_the_current_state_of_an_emptied_promotion_is_a_200_without_changes(
    client: TestClient, db_session: Session, emptied: dict[str, Any]
) -> None:
    # Está activa: activar de nuevo no cambia nada ni audita (como con cualquier promoción).
    response = client.post(f"{BASE}/promotions/{emptied['id']}/activate")

    assert response.status_code == 200, response.text
    assert_empty_products(response.json())
    assert len(audit(db_session, emptied["id"])) == 1


@pytest.mark.parametrize(("route", "was_active"), [("deactivate", True), ("activate", False)])
def test_toggling_an_emptied_promotion_is_422_and_changes_nothing(
    client: TestClient, db_session: Session, emptied: dict[str, Any], route: str, was_active: bool
) -> None:
    # Decisión del Leader: cambiar el estado revalida el alcance (R4), así que una promoción
    # `products` sin productos no se activa ni se desactiva; edítese primero (PATCH).
    if not was_active:
        db_session.execute(
            text("UPDATE app.promotions SET is_active = false WHERE id = :id"),
            {"id": emptied["id"]},
        )
    before = counts(db_session)

    response = client.post(f"{BASE}/promotions/{emptied['id']}/{route}")

    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "validation_error"
    assert ["body", "product_ids"] in error_locs(response)
    assert counts(db_session) == before
    assert detail(client, emptied["id"])["is_active"] is was_active


# --- Regresión: las validaciones de creación no cambian ------------------------------------------


@pytest.mark.parametrize("product_ids", [[], ABSENT])
def test_create_products_scope_without_products_is_still_422(
    client: TestClient, db_session: Session, world: World, product_ids: object
) -> None:
    before = counts(db_session)

    response = client.post(f"{BASE}/promotions", json=valid_body(world, product_ids=product_ids))

    assert response.status_code == 422
    assert ["body", "product_ids"] in error_locs(response)
    assert counts(db_session) == before


def test_create_rejects_repeated_unknown_and_misplaced_targets_as_before(
    client: TestClient, db_session: Session, world: World
) -> None:
    before = counts(db_session)
    too_many = [str(uuid4()) for _ in range(101)]
    cases = [
        (valid_body(world, product_ids=[str(world.p1), str(world.p1)]), "product_ids"),
        (valid_body(world, product_ids=[str(uuid4())]), "product_ids"),
        (valid_body(world, product_ids=too_many), "product_ids"),
        (valid_body(world, scope="catalog"), "product_ids"),
        (valid_body(world, scope="category", product_ids=ABSENT), "category_id"),
        (valid_body(world, category_id=str(world.cat)), "category_id"),
    ]
    for body, field in cases:
        response = client.post(f"{BASE}/promotions", json=body)
        assert response.status_code == 422, (field, response.text)
        assert ["body", field] in error_locs(response)
    assert counts(db_session) == before
