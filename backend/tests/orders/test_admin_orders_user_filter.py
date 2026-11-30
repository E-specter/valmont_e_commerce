"""Filtro `user_id` de `GET /api/v1/orders/admin` (T-225c; ORDERS-R22, CA-ORDERS-27 y 28) con la app
real y PostgreSQL: solo los pedidos de ese cliente, combinado con `status`, `q` y las fechas
mediante AND, sin cambiar orden, paginación ni datos; un cliente sin pedidos o desconocido da una
página vacía idéntica (no revela si la cuenta existe); `user_id` que no es UUID es 422; un cliente
sigue en 403 y sin token en 401; el filtro nunca sustituye la identidad del solicitante y no añade
consultas SQL. Cada prueba usa una etiqueta propia en el destinatario. Datos ficticios."""

from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

import pytest

from tests.cart.cart_helpers import captured
from tests.orders import orders_http_helpers as helpers
from tests.orders.orders_admin_helpers import (
    ADMIN_PATH,
    ADMIN_SUMMARY_KEYS,
    admin_list,
    admin_of,
    admin_page,
    audit_count,
    named_order,
    set_created_at,
    tag,
)
from tests.orders.orders_http_helpers import OrderShop
from tests.orders.orders_read_helpers import headers, ids_of, statuses_of
from valmont.main import create_app
from valmont.modules.orders.application import AdminOrderQuery

pytestmark = pytest.mark.integration

shop = helpers.shop


def user_page(
    shop: OrderShop, admin: UUID, user: object, *params: tuple[str, Any]
) -> dict[str, Any]:
    return admin_page(shop, admin, ("user_id", str(user)), *params)


def error_422(response: Any) -> None:
    assert response.status_code == 422, response.text
    body = response.json()["error"]
    assert body["code"] == "validation_error"
    assert any(d["loc"] == ["query", "user_id"] for d in body["details"]), body
    assert "Traceback" not in response.text


# --------------------------------------------------------------------------------------------
# CA-ORDERS-27
def test_user_id_returns_only_the_orders_of_that_customer_with_a_coherent_total(
    shop: OrderShop,
) -> None:
    admin, label = admin_of(shop), tag()
    ana, luis = shop.user(), shop.user()
    mine = [named_order(shop, ana, f"Ana {label}", minutes_ago=m) for m in (30, 20, 10)]
    named_order(shop, luis, f"Ana {label}")  # mismo destinatario, otro cliente

    page = user_page(shop, admin, ana, ("q", label))

    assert set(ids_of(page)) == {str(o.id) for o in mine} and page["total"] == 3
    assert all(item["user_id"] == str(ana) for item in page["items"])


def test_the_order_and_the_item_shape_are_those_of_the_unfiltered_list(shop: OrderShop) -> None:
    admin, label, ana = admin_of(shop), tag(), shop.user()
    for minutes in (50, 40, 30):
        named_order(shop, ana, f"Ana {label}", minutes_ago=minutes)
    named_order(shop, shop.user(), f"Ana {label}", minutes_ago=35)

    narrowed = user_page(shop, admin, ana)
    wide = admin_page(shop, admin, ("q", label))

    assert ids_of(narrowed) == [i for i in ids_of(wide) if i in set(ids_of(narrowed))]
    assert all(set(item) == ADMIN_SUMMARY_KEYS for item in narrowed["items"])
    created = [item["created_at"] for item in narrowed["items"]]
    assert created == sorted(created, reverse=True)


def test_user_id_paginates_with_its_own_total(shop: OrderShop) -> None:
    admin, label, ana = admin_of(shop), tag(), shop.user()
    orders = [named_order(shop, ana, f"Ana {label}", minutes_ago=m) for m in range(50, 0, -10)]
    named_order(shop, shop.user(), f"Ana {label}")
    expected = [str(o.id) for o in reversed(orders)]

    first = user_page(shop, admin, ana, ("page", 1), ("page_size", 2))
    last = user_page(shop, admin, ana, ("page", 3), ("page_size", 2))
    beyond = user_page(shop, admin, ana, ("page", 4), ("page_size", 2))

    assert ids_of(first) == expected[:2] and first["total"] == 5
    assert ids_of(last) == expected[4:] and last["total"] == 5
    assert beyond == {"items": [], "total": 5, "page": 4, "page_size": 2}


def test_user_id_combines_with_status_q_and_dates_using_and(shop: OrderShop) -> None:
    admin, label, ana, luis = admin_of(shop), tag(), shop.user(), shop.user()
    target = named_order(shop, ana, f"Ana {label}", status="pagado")
    wrong_status = named_order(shop, ana, f"Ana {label}", status="cancelado")
    wrong_name = named_order(shop, ana, f"Otra {label}", status="pagado")
    wrong_day = named_order(shop, ana, f"Ana {label}", status="pagado")
    other_user = named_order(shop, luis, f"Ana {label}", status="pagado")
    day = datetime(2026, 5, 10, 17, 0, tzinfo=UTC)
    for order in (target, wrong_status, wrong_name, other_user):
        set_created_at(shop.session, order.id, day)
    set_created_at(shop.session, wrong_day.id, datetime(2026, 6, 10, 17, 0, tzinfo=UTC))

    page = user_page(
        shop,
        admin,
        ana,
        ("status", "pagado"),
        ("q", f"ana {label}"),
        ("created_from", "2026-05-10"),
        ("created_to", "2026-05-10"),
    )
    only_status = user_page(shop, admin, ana, ("status", "cancelado"), ("q", label))

    assert ids_of(page) == [str(target.id)] and page["total"] == 1
    assert ids_of(only_status) == [str(wrong_status.id)] and statuses_of(only_status) == [
        "cancelado"
    ]
    assert str(wrong_name.id) not in ids_of(page) and str(other_user.id) not in ids_of(page)


@pytest.mark.parametrize("which", ["no_orders", "unknown"])
def test_a_customer_without_orders_or_an_unknown_id_gives_the_same_empty_page(
    shop: OrderShop, which: str
) -> None:
    admin = admin_of(shop)
    other = shop.user() if which == "no_orders" else uuid4()
    named_order(shop, shop.user(), f"Ana {tag()}")  # hay pedidos de otros: no se cuelan

    response = admin_list(shop, admin, ("user_id", str(other)))

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "page": 1, "page_size": 20}


def test_an_existing_customer_without_orders_is_indistinguishable_from_an_unknown_one(
    shop: OrderShop,
) -> None:
    admin = admin_of(shop)
    existing, unknown = shop.user(), uuid4()

    with_account = admin_list(shop, admin, ("user_id", str(existing)))
    without_account = admin_list(shop, admin, ("user_id", str(unknown)))

    assert (with_account.status_code, with_account.json()) == (
        without_account.status_code,
        without_account.json(),
    )


@pytest.mark.parametrize(
    "bad",
    ["abc", "123", "not-a-uuid", "1" * 40, "' OR 1=1 --", "null", "0000", str(uuid4()) + "x"],
)
def test_a_user_id_that_is_not_a_uuid_is_422_on_the_query_user_id(
    shop: OrderShop, bad: str
) -> None:
    error_422(admin_list(shop, admin_of(shop), ("user_id", bad)))


@pytest.mark.parametrize("spelling", ["upper", "hex"])
def test_other_spellings_of_the_same_uuid_filter_the_same_customer(
    shop: OrderShop, spelling: str
) -> None:
    admin, label, ana = admin_of(shop), tag(), shop.user()
    order = named_order(shop, ana, f"Ana {label}")
    written = str(ana).upper() if spelling == "upper" else ana.hex

    page = admin_page(shop, admin, ("user_id", written), ("q", label))

    assert ids_of(page) == [str(order.id)]


def test_a_repeated_user_id_is_never_a_server_error(shop: OrderShop) -> None:
    response = admin_list(
        shop, admin_of(shop), ("user_id", str(uuid4())), ("user_id", str(uuid4()))
    )

    assert response.status_code in (200, 422)


def test_a_customer_is_403_and_without_token_is_401_even_with_user_id(shop: OrderShop) -> None:
    ana, luis = shop.user(), shop.user()
    named_order(shop, luis, f"Luis {tag()}")

    forbidden = admin_list(shop, ana, ("user_id", str(luis)))
    own = admin_list(shop, ana, ("user_id", str(ana)))
    anonymous = admin_list(shop, None, ("user_id", str(luis)))

    assert forbidden.status_code == own.status_code == 403
    assert forbidden.json()["error"]["code"] == "forbidden" and "Luis" not in forbidden.text
    assert anonymous.status_code == 401


def test_the_filter_never_replaces_the_identity_of_the_requester(shop: OrderShop) -> None:
    admin, label, ana = admin_of(shop), tag(), shop.user()
    mine = named_order(shop, admin, f"Jefa {label}")  # el propio administrador también compra
    hers = named_order(shop, ana, f"Ana {label}")

    as_ana = user_page(shop, admin, ana, ("q", label))
    as_admin = user_page(shop, admin, admin, ("q", label))

    assert ids_of(as_ana) == [str(hers.id)] and ids_of(as_admin) == [str(mine.id)]
    # sigue siendo una consulta de administrador: el detalle de ambos pedidos se ve igual
    assert shop.client.get(f"{ADMIN_PATH}/{hers.id}", headers=headers(admin)).status_code == 200


def test_user_id_does_not_change_the_customer_endpoints(shop: OrderShop) -> None:
    ana, luis = shop.user(), shop.user()
    hers = named_order(shop, ana, f"Ana {tag()}")
    named_order(shop, luis, f"Luis {tag()}")

    own = shop.client.get(helpers.PATH, headers=headers(ana), params={"user_id": str(luis)})

    assert own.status_code == 200
    assert ids_of(own.json()) == [str(hers.id)]  # el parámetro no existe aquí: se ignora


# --------------------------------------------------------------------------------------------
# CA-ORDERS-28: contrato
def test_the_openapi_declares_user_id_as_an_optional_uuid_query_parameter() -> None:
    spec = create_app().openapi()
    operation = spec["paths"][ADMIN_PATH]["get"]

    declared = {p["name"]: p for p in operation["parameters"] if p["in"] == "query"}

    assert set(declared) == {
        "status",
        "q",
        "created_from",
        "created_to",
        "page",
        "page_size",
        "user_id",
    }
    parameter = declared["user_id"]
    assert parameter.get("required", False) is False
    schema = parameter["schema"]
    options = [schema, *schema.get("anyOf", [])]
    assert any(o.get("format") == "uuid" for o in options), schema
    assert "requestBody" not in operation


def test_user_id_is_only_a_parameter_of_the_admin_list_not_of_other_order_routes() -> None:
    spec = create_app().openapi()

    for path, item in spec["paths"].items():
        if path.startswith("/api/v1/orders") and path != ADMIN_PATH:
            for operation in item.values():
                assert "user_id" not in {p["name"] for p in operation.get("parameters", [])}, path


def test_without_user_id_the_list_behaves_as_before(shop: OrderShop) -> None:
    admin, label = admin_of(shop), tag()
    first = named_order(shop, shop.user(), f"Ana {label}", minutes_ago=20)
    second = named_order(shop, shop.user(), f"Ana {label}", minutes_ago=10)

    page = admin_page(shop, admin, ("q", label))

    assert ids_of(page) == [str(second.id), str(first.id)] and page["total"] == 2


def test_admin_order_query_still_builds_without_user_id() -> None:
    query = AdminOrderQuery(None, None, None, None, 1, 20)

    assert query.user_id is None
    assert AdminOrderQuery(None, "x", None, None, 2, 5).user_id is None


def test_admin_order_query_carries_user_id_when_given() -> None:
    user = uuid4()

    assert AdminOrderQuery(None, None, None, None, 1, 20, user_id=user).user_id == user


def test_the_query_with_user_id_does_not_add_sql_statements(shop: OrderShop) -> None:
    admin, label, ana = admin_of(shop), tag(), shop.user()
    named_order(shop, ana, f"Ana {label}")
    named_order(shop, shop.user(), f"Ana {label}")

    with captured(shop.session) as plain:
        admin_page(shop, admin, ("q", label))
    with captured(shop.session) as narrowed:
        admin_page(shop, admin, ("q", label), ("user_id", str(ana)))

    def selects(statements: list[str]) -> int:
        return len([s for s in statements if s.lstrip().upper().startswith("SELECT")])

    assert selects(narrowed) == selects(plain)


def test_user_id_in_the_list_leaves_no_trace_in_the_database(shop: OrderShop) -> None:
    admin, ana = admin_of(shop), shop.user()
    order = named_order(shop, ana, f"Ana {tag()}")
    before = audit_count(shop.session, order.id)

    user_page(shop, admin, ana)

    assert audit_count(shop.session, order.id) == before
