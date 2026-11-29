"""`list_my_orders` y `get_my_order` contra la BD real (T-182; SPEC R1, R2, E-A3, §5.5;
CA-ASSISTANT-02, 04, 05): solo los pedidos del `ctx.user_id`; número ajeno, inexistente o fuera de
los 50 más recientes dan el mismo `not_found`; sin datos de entrega ni ids; resultado ≤ 6 KB.
Datos ficticios; todo se deshace al terminar."""

import re
from typing import Any
from uuid import UUID, uuid4

import pytest
from sqlalchemy.orm import Session

from tests.assistant.tools_helpers import (
    UUID_RE,
    all_keys,
    context,
    dump,
    executor_for,
    listing,
    order_fields,
    size,
    watching,
)
from tests.cart.cart_helpers import add_profile
from tests.orders.orders_db_helpers import insert_history_row, real_line
from tests.orders.orders_helpers import pickup_delivery, shipping_delivery
from tests.orders.orders_read_helpers import make_order, make_overdue
from valmont.modules.assistant.domain import (
    Mode,
    ToolKnowledge,
    ToolResult,
    find_ungrounded_amounts,
    format_pen,
)
from valmont.modules.orders.domain import Fulfillment, Order, format_order_number

pytestmark = pytest.mark.integration

LIST_KEYS = {"number", "status", "total_text", "item_count", "created_on", "estimated_delivery_on"}
DETAIL_KEYS = {
    "number",
    "status",
    "status_changes",
    "lines",
    "subtotal_text",
    "shipping_text",
    "total_text",
    "delivery",
    "paid_on",
    "refunded_text",
    "truncated",
}
LINE_KEYS = {
    "name",
    "quantity",
    "unit_price_text",
    "line_total_text",
    "fulfillment",
    "lead_time_days",
}
DELIVERY_KEYS = {
    "method",
    "department",
    "province",
    "district",
    "carrier",
    "tracking_code",
    "shipped_on",
    "pickup_store",
}
FORBIDDEN_KEYS = {
    "id",
    "order_id",
    "user_id",
    "product_id",
    "sku",
    "recipient_name",
    "recipient",
    "phone",
    "address",
    "address_line",
    "reference",
    "email",
    "idempotency_key",
    "note",
    "actor_id",
    "actor_kind",
    "expires_at",
}
RECIPIENT = "Beatriz Quispe Salazar"
PHONE = "+51912345678"
ADDRESS = "Jr. de las Camelias 4821, dpto 302"
REFERENCE = "Portón verde junto a la bodega"
ORDER_TABLES = (
    "app.orders",
    "order_status_history",
    "order_lines",
    "reservation",
    "inventory",
    "audit",
)


def number_of(order: Order) -> str:
    assert order.number is not None
    return format_order_number(order.number)


def place(session: Session, user: UUID, **kwargs: Any) -> Order:
    kwargs.setdefault(
        "delivery",
        shipping_delivery(
            recipient_name=RECIPIENT, phone=PHONE, address_line=ADDRESS, reference=REFERENCE
        ),
    )
    return make_order(session, user, **kwargs)


def run(
    session: Session,
    user: UUID,
    name: str,
    args: dict[str, Any] | None = None,
    mode: Mode = Mode.ORDER,
) -> ToolResult:
    executor, _ = executor_for(session)
    return executor.run(name, args or {}, context(user, mode))


def orders_of(result: ToolResult) -> list[dict[str, Any]]:
    assert not result.is_error, result.content
    return listing(result, "orders", "items")


def get_order(session: Session, user: UUID, number: str) -> ToolResult:
    return run(session, user, "get_my_order", {"number": number})


# --- list_my_orders: solo los del usuario (CA-ASSISTANT-02) ---------------------------------------
def test_list_my_orders_returns_only_the_orders_of_the_context_user(db_session: Session) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    mine = [place(db_session, ana, minutes_ago=10 * (n + 1)) for n in range(3)]
    theirs = [place(db_session, luis, minutes_ago=5 * (n + 1)) for n in range(2)]

    result = run(db_session, ana, "list_my_orders")

    numbers = {o["number"] for o in orders_of(result)}
    assert numbers == {number_of(o) for o in mine}
    for other in theirs:
        assert number_of(other) not in dump(result)
    assert result.order_numbers == {number_of(o) for o in mine}  # respaldo de R3, solo lo propio


def test_a_user_without_orders_gets_an_empty_list_not_an_error(db_session: Session) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    other = place(db_session, luis)
    result = run(db_session, ana, "list_my_orders")
    assert orders_of(result) == []
    assert number_of(other) not in dump(result)


def test_list_my_orders_gives_only_the_fields_of_the_table(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana, status="pagado")
    result = run(db_session, ana, "list_my_orders")
    [item] = orders_of(result)

    assert {"number", "status", "total_text"} <= set(item)
    assert set(item) <= LIST_KEYS
    assert item["number"] == number_of(order)
    assert item["status"] == "pagado"
    assert item["total_text"] == format_pen(100_000) == "S/ 1,000"
    assert item["item_count"] == 1
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", item["created_on"])
    assert not (all_keys(result.content) & FORBIDDEN_KEYS)


def test_the_orders_list_never_carries_delivery_data_or_ids(db_session: Session) -> None:
    ana = add_profile(db_session)
    place(db_session, ana)
    out = dump(run(db_session, ana, "list_my_orders"))
    for secret in (
        RECIPIENT,
        PHONE,
        ADDRESS,
        REFERENCE,
        "Miraflores",
        str(ana),
        "Frente al parque",
    ):
        assert secret not in out
    assert not UUID_RE.search(out)
    assert "TST-" not in out  # sin sku


def test_orders_come_most_recent_first_with_default_and_explicit_limits(
    db_session: Session,
) -> None:
    ana = add_profile(db_session)
    made = [
        place(db_session, ana, minutes_ago=100 - n * 10) for n in range(7)
    ]  # el último: más reciente
    newest_first = [number_of(o) for o in reversed(made)]

    default = [o["number"] for o in orders_of(run(db_session, ana, "list_my_orders"))]
    assert default == newest_first[:5]
    two = [o["number"] for o in orders_of(run(db_session, ana, "list_my_orders", {"limit": 2}))]
    assert two == newest_first[:2]
    one = orders_of(run(db_session, ana, "list_my_orders", {"limit": 1}))
    assert [o["number"] for o in one] == newest_first[:1]


def test_the_status_filter_keeps_only_the_requested_statuses(db_session: Session) -> None:
    ana = add_profile(db_session)
    paid = place(db_session, ana, status="pagado", minutes_ago=30)
    shipped = place(db_session, ana, status="enviado", minutes_ago=20)
    pending = place(db_session, ana, status="pendiente_pago", minutes_ago=5)

    def numbers(args: dict[str, Any]) -> set[str]:
        return {o["number"] for o in orders_of(run(db_session, ana, "list_my_orders", args))}

    assert numbers({"status": ["pagado"]}) == {number_of(paid)}
    assert numbers({"status": ["pagado", "enviado"]}) == {number_of(paid), number_of(shipped)}
    assert numbers({"status": ["pendiente_pago"]}) == {number_of(pending)}
    assert numbers({"status": ["cancelado"]}) == set()
    assert numbers({}) == {number_of(o) for o in (paid, shipped, pending)}


def test_the_status_filter_never_crosses_to_another_users_orders(db_session: Session) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    mine = place(db_session, ana, status="pagado")
    theirs = place(db_session, luis, status="pagado")
    result = run(db_session, ana, "list_my_orders", {"status": ["pagado"]})
    assert [o["number"] for o in orders_of(result)] == [number_of(mine)]
    assert number_of(theirs) not in dump(result)


def test_the_list_grounds_numbers_and_totals_for_r3(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana)
    result = run(db_session, ana, "list_my_orders")
    knowledge = ToolKnowledge()
    knowledge.add(result)
    assert find_ungrounded_amounts(f"Tu pedido {number_of(order)} suma S/ 1,000", knowledge) == []
    assert find_ungrounded_amounts("Tu pedido VAL-999999 está en camino", knowledge) == [
        "VAL-999999"
    ]


# --- get_my_order: aislamiento y not_found idéntico (CA-ASSISTANT-02, R1, E-A3) -------------------
def test_get_my_order_returns_the_own_order_by_number(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana, status="pagado")
    result = get_order(db_session, ana, number_of(order))
    fields = order_fields(result)
    assert not result.is_error
    assert fields["number"] == number_of(order)
    assert fields["status"] == "pagado"
    assert fields["total_text"] == "S/ 1,000"
    assert result.order_numbers == {number_of(order)}


def test_another_users_number_is_not_found_and_reveals_nothing(db_session: Session) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    theirs = place(db_session, luis, status="pagado")

    stolen = get_order(db_session, ana, number_of(theirs))

    assert stolen.is_error
    assert "not_found" in dump(stolen)
    for secret in (RECIPIENT, PHONE, ADDRESS, "S/ 1,000", str(luis)):
        assert secret not in dump(stolen)
    assert stolen.order_numbers == frozenset() and stolen.amounts == frozenset()


def test_another_inexistent_and_unreachable_numbers_give_the_same_not_found(
    db_session: Session,
) -> None:
    """El cliente no puede distinguir «ajeno» de «no existe»: el resultado es idéntico."""
    ana, luis = add_profile(db_session), add_profile(db_session)
    theirs = place(db_session, luis, status="pagado")

    stolen = get_order(db_session, ana, number_of(theirs))
    missing = get_order(db_session, ana, "VAL-999999")
    luis_sees_his = get_order(db_session, luis, number_of(theirs))

    assert luis_sees_his.is_error is False  # el dueño sí lo ve: el aislamiento es por usuario
    assert stolen.is_error and missing.is_error
    assert stolen.content == missing.content
    assert (stolen.slugs, stolen.order_numbers, stolen.amounts) == (
        missing.slugs,
        missing.order_numbers,
        missing.amounts,
    )


def test_an_order_outside_the_fifty_most_recent_is_not_found_like_any_other(
    db_session: Session,
) -> None:
    """E-A3: no existe `get_by_number`; el número se busca entre los 50 más recientes."""
    ana = add_profile(db_session)
    oldest = place(db_session, ana, minutes_ago=5000)
    recent = [place(db_session, ana, minutes_ago=10 + n) for n in range(50)]

    outside = get_order(db_session, ana, number_of(oldest))
    inside = get_order(db_session, ana, number_of(recent[-1]))  # el 50.º más reciente
    missing = get_order(db_session, ana, "VAL-999999")

    assert outside.is_error and outside.content == missing.content
    assert not inside.is_error
    assert order_fields(inside)["number"] == number_of(recent[-1])


def test_a_user_id_or_order_id_in_the_arguments_is_rejected(db_session: Session) -> None:
    ana, luis = add_profile(db_session), add_profile(db_session)
    theirs = place(db_session, luis)
    for args in (
        {"number": number_of(theirs), "user_id": str(luis)},
        {"number": number_of(theirs), "order_id": str(theirs.id)},
    ):
        result = get_order_with_args(db_session, ana, args)
        assert result.is_error
        assert number_of(theirs) not in dump(result)
    assert run(db_session, ana, "list_my_orders", {"user_id": str(luis)}).is_error


def get_order_with_args(session: Session, user: UUID, args: dict[str, Any]) -> ToolResult:
    return run(session, user, "get_my_order", args)


# --- get_my_order: campos y minimización ----------------------------------------------------------
def test_get_my_order_gives_lines_totals_and_delivery_without_personal_data(
    db_session: Session,
) -> None:
    ana = add_profile(db_session)
    order = place(
        db_session,
        ana,
        status="pagado",
        lines=[
            real_line(db_session, name="Aurora de prueba", quantity=2, list_price=250_000),
            real_line(
                db_session,
                name="Boreal de prueba",
                quantity=1,
                list_price=900_000,
                sku="TST-ORD-0002",
                fulfillment=Fulfillment.MADE_TO_ORDER,
                lead_time_days=30,
            ),
        ],
    )
    result = get_order(db_session, ana, number_of(order))
    fields = order_fields(result)

    assert set(fields) <= DETAIL_KEYS
    assert {"number", "status", "lines", "total_text"} <= set(fields)
    assert fields["subtotal_text"] == format_pen(1_400_000)
    assert fields["total_text"] == format_pen(1_400_000)
    assert fields["shipping_text"]  # el envío se informa como texto, no se calcula en el modelo
    lines = {line["name"]: line for line in fields["lines"]}
    assert set(lines) == {"Aurora de prueba", "Boreal de prueba"}
    aurora = lines["Aurora de prueba"]
    assert set(aurora) <= LINE_KEYS
    assert aurora["quantity"] == 2
    assert aurora["unit_price_text"] == format_pen(250_000)
    assert aurora["line_total_text"] == format_pen(500_000)
    assert lines["Boreal de prueba"]["lead_time_days"] == 30

    delivery = fields["delivery"]
    assert set(delivery) <= DELIVERY_KEYS
    assert delivery["method"] == "shipping"
    out = dump(result)
    for secret in (RECIPIENT, PHONE, ADDRESS, REFERENCE, str(ana), str(order.id), "TST-ORD"):
        assert secret not in out
    assert not UUID_RE.search(out)
    assert not (all_keys(result.content) & FORBIDDEN_KEYS)


def test_the_detail_grounds_every_figure_it_shows(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana, lines=[real_line(db_session, quantity=2, list_price=250_000)])
    result = get_order(db_session, ana, number_of(order))
    knowledge = ToolKnowledge()
    knowledge.add(result)
    text_ok = f"{number_of(order)}: dos relojes a S/ 2,500 c/u, total S/ 5,000"
    assert find_ungrounded_amounts(text_ok, knowledge) == []


def test_a_pickup_order_has_no_address_and_a_shipping_one_only_the_district_level(
    db_session: Session,
) -> None:
    ana = add_profile(db_session)
    pickup = place(
        db_session, ana, delivery=pickup_delivery(recipient_name=RECIPIENT, phone="987654321")
    )
    result = get_order(db_session, ana, number_of(pickup))
    delivery = order_fields(result)["delivery"]
    assert delivery["method"] == "pickup"
    assert RECIPIENT not in dump(result) and "987654321" not in dump(result)

    shipped = place(db_session, ana, minutes_ago=5)
    shipped_delivery = order_fields(get_order(db_session, ana, number_of(shipped)))["delivery"]
    assert shipped_delivery.get("district") == "Miraflores"
    assert ADDRESS not in dump(get_order(db_session, ana, number_of(shipped)))


def test_the_status_changes_are_bounded_to_ten_without_actors_or_notes(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana, status="en_preparacion")
    for _ in range(13):
        insert_history_row(
            db_session,
            order.id,
            from_status="pagado",
            to_status="en_preparacion",
            actor_kind="admin",
            actor_id=uuid4(),
            note="NOTA-INTERNA-DEL-ADMIN",
        )
    result = get_order(db_session, ana, number_of(order))
    changes = order_fields(result)["status_changes"]
    assert 1 <= len(changes) <= 10
    assert all(set(c) == {"status", "on"} for c in changes)
    assert "NOTA-INTERNA" not in dump(result)
    assert not UUID_RE.search(dump(result))


def test_a_huge_order_is_cut_to_six_kilobytes_and_marked_truncated(db_session: Session) -> None:
    ana = add_profile(db_session)
    lines = [
        real_line(
            db_session, name=f"Reloj de colección número {n:03d} " + "x" * 70, sku=f"TST-{n:04d}"
        )
        for n in range(70)
    ]
    order = place(db_session, ana, lines=lines)
    result = get_order(db_session, ana, number_of(order))
    assert not result.is_error
    assert size(result) <= 6 * 1024
    assert result.content.get("truncated") is True or order_fields(result).get("truncated") is True


def test_a_small_order_is_not_marked_truncated(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana)
    result = get_order(db_session, ana, number_of(order))
    assert size(result) <= 6 * 1024
    assert not result.content.get("truncated") and not order_fields(result).get("truncated")


# --- Modo y sin usuario ---------------------------------------------------------------------------
@pytest.mark.parametrize("mode", [Mode.PRODUCT, Mode.RECOMMENDATIONS])
def test_order_tools_are_rejected_outside_the_order_mode(db_session: Session, mode: Mode) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana)
    assert run(db_session, ana, "list_my_orders", mode=mode).is_error
    result = run(db_session, ana, "get_my_order", {"number": number_of(order)}, mode=mode)
    assert result.is_error
    assert number_of(order) not in dump(result)


# --- Sesión corta y sin escrituras (CA-ASSISTANT-05) ----------------------------------------------
def test_each_order_call_opens_and_closes_its_own_session(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana)
    executor, probe = executor_for(db_session)
    executor.run("list_my_orders", {}, context(ana, Mode.ORDER))
    assert (probe.opened, probe.closed) == (1, 1)
    executor.run("get_my_order", {"number": number_of(order)}, context(ana, Mode.ORDER))
    assert (probe.opened, probe.closed) == (2, 2)
    executor.run("get_my_order", {"number": "VAL-999999"}, context(ana, Mode.ORDER))
    assert (probe.opened, probe.closed) == (3, 3)
    assert probe.max_live == 1


def test_reading_orders_writes_nothing_when_nothing_is_overdue(db_session: Session) -> None:
    ana = add_profile(db_session)
    order = place(db_session, ana, status="pagado")
    with watching(db_session) as sql:
        run(db_session, ana, "list_my_orders")
        get_order(db_session, ana, number_of(order))
    assert sql.statements
    assert sql.writes == []


def test_the_only_write_is_the_own_expiry_of_overdue_orders_by_the_use_case(
    db_session: Session,
) -> None:
    """CA-ASSISTANT-05: sin INSERT/UPDATE/DELETE salvo la expiración propia de `ListMyOrders`."""
    ana = add_profile(db_session)
    overdue = place(db_session, ana, status="pendiente_pago", minutes_ago=5)
    make_overdue(db_session, overdue.id)
    with watching(db_session) as sql:
        result = run(db_session, ana, "list_my_orders")
    [item] = orders_of(result)
    assert item["number"] == number_of(overdue)
    assert item["status"] == "expirado"  # el caso de uso vence el pedido al leerlo
    forbidden_tables = ("assistant_", "wishlist", "profiles", "carts", "products", "categories")
    for statement in sql.writes:
        assert any(t in statement for t in ORDER_TABLES), statement
        assert not any(t in statement for t in forbidden_tables), statement
