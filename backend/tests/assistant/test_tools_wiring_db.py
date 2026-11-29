"""Fábricas `build_*` de catalog, orders y wishlist contra la BD real (T-182; modules.md §3
excepción 9, E-A1, E-A6): construyen el caso de uso con la `Session` recibida y la lógica sigue
entrando solo por los puertos de `application`. Datos ficticios; todo se deshace al terminar."""

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.assistant.tools_helpers import AUTOMATIC, GOLD, Shop, add_watch, seed_shop
from tests.cart.cart_helpers import add_profile
from tests.orders.orders_read_helpers import make_order, make_overdue
from tests.wishlist.wishlist_helpers import add_entry
from valmont.modules.catalog.adapters.wiring import (
    build_attribute_repository,
    build_category_repository,
    build_product_repository,
)
from valmont.modules.catalog.domain import AttributeKind
from valmont.modules.orders.adapters.wiring import build_get_my_order, build_list_my_orders
from valmont.modules.orders.application import GetMyOrder, ListMyOrders
from valmont.modules.orders.domain import OrderNotFound, OrderStatus
from valmont.modules.wishlist.adapters.wiring import build_get_wishlist
from valmont.modules.wishlist.application import GetWishlist

pytestmark = pytest.mark.integration


@pytest.fixture
def shop(db_session: Session) -> Shop:
    return seed_shop(db_session)


def test_the_product_repository_factory_reads_published_watches_only(shop: Shop) -> None:
    add_watch(shop, "Fabrica publicada")
    add_watch(shop, "Fabrica borrador", draft=True)
    repository = build_product_repository(shop.session)
    assert repository.get_published("fabrica-publicada") is not None
    assert repository.get_published("fabrica-borrador") is None
    assert repository.get_published("no-existe") is None


def test_the_category_and_attribute_factories_list_only_active_values(shop: Shop) -> None:
    categories = {c.slug for c in build_category_repository(shop.session).list_active()}
    assert shop.cat.slug in categories and shop.retired.slug not in categories
    codes = {
        v.code for v in build_attribute_repository(shop.session).list_active(AttributeKind.MOVEMENT)
    }
    assert AUTOMATIC.code in codes and "ast-descontinuado" not in codes
    materials = {
        v.code
        for v in build_attribute_repository(shop.session).list_active(AttributeKind.CASE_MATERIAL)
    }
    assert GOLD.code in materials and "ast-bronce" not in materials


def test_each_factory_uses_the_session_it_receives(shop: Shop, db_session: Session) -> None:
    """Sin conexión propia: lo sembrado en la transacción de la prueba es visible."""
    add_watch(shop, "Fabrica misma sesion")
    assert build_product_repository(db_session).get_published("fabrica-misma-sesion") is not None


def test_the_orders_factories_build_the_real_use_cases(db_session: Session) -> None:
    assert isinstance(build_list_my_orders(db_session), ListMyOrders)
    assert isinstance(build_get_my_order(db_session), GetMyOrder)


def test_list_my_orders_factory_returns_only_the_orders_of_the_given_user(
    db_session: Session,
) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    mine = make_order(db_session, ana)
    theirs = make_order(db_session, luis)
    page = build_list_my_orders(db_session)(ana, statuses=None, page=1, page_size=50)
    assert [s.id for s in page.items] == [mine.id]
    assert theirs.id not in {s.id for s in page.items}


def test_list_my_orders_factory_expires_the_overdue_orders_of_that_user_only(
    db_session: Session,
) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    mine = make_order(db_session, ana, status="pendiente_pago", minutes_ago=5)
    theirs = make_order(db_session, luis, status="pendiente_pago", minutes_ago=5)
    make_overdue(db_session, mine.id)
    make_overdue(db_session, theirs.id)

    page = build_list_my_orders(db_session)(ana, statuses=None, page=1, page_size=50)

    assert [s.status for s in page.items] == [OrderStatus.EXPIRED]
    stored = db_session.execute(
        text("SELECT status FROM app.orders WHERE id = :id"),
        {"id": theirs.id},
    ).scalar_one()
    assert stored == "pendiente_pago"  # el pedido ajeno no se tocó


def test_get_my_order_factory_hides_another_users_order(db_session: Session) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    mine = make_order(db_session, ana)
    theirs = make_order(db_session, luis)
    use_case = build_get_my_order(db_session)
    assert use_case(ana, mine.id).id == mine.id
    with pytest.raises(OrderNotFound):
        use_case(ana, theirs.id)


def test_the_wishlist_factory_builds_get_wishlist_over_the_given_session(
    db_session: Session,
) -> None:
    use_case = build_get_wishlist(db_session)
    assert isinstance(use_case, GetWishlist)


def test_the_wishlist_factory_returns_only_the_wishes_of_the_given_user(
    shop: Shop, db_session: Session
) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    mine = add_watch(shop, "Fabrica deseo mio")
    theirs = add_watch(shop, "Fabrica deseo ajeno")
    add_entry(db_session, ana, mine.id)
    add_entry(db_session, luis, theirs.id)

    view = build_get_wishlist(db_session)(ana)

    assert [item.slug for item in view.items] == ["fabrica-deseo-mio"]
    assert view.items[0].status.value == "available"


def test_the_wishlist_factory_marks_an_unpublished_wish_as_unavailable(
    shop: Shop, db_session: Session
) -> None:
    ana = add_profile(db_session)
    gone = add_watch(shop, "Fabrica deseo retirado", draft=True)
    add_entry(db_session, ana, gone.id)
    [item] = build_get_wishlist(db_session)(ana).items
    assert item.status.value == "unavailable"
    assert (item.slug, item.name) == ("fabrica-deseo-retirado", "Fabrica deseo retirado")
    assert item.unit_price is None and item.availability_status is None
