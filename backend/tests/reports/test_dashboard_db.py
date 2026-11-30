"""`GET /api/v1/reports/dashboard` con la BD real (T-141; CA-REPORTS-D1 y D4, REPORTS-D1, D2).

La app real con sus proveedores reales y datos sembrados en la BD temporal de reports: cada cifra y
cada fila del resumen es la del listado equivalente (`GET /orders/admin?status=...`,
`GET /inventory/admin/stock?status=...`, `GET /reports/sales`) en la misma base de datos; un
pendiente ya vencido no cuenta; nada personal sale en la respuesta. Datos ficticios. Cada prueba
corre en una transacción que se revierte."""

from datetime import timedelta
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import insert, text
from sqlalchemy.orm import Session

from tests.orders.orders_db_helpers import insert_delivery_row
from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_db_helpers import db_now, seed_order, seed_product, snapshot
from tests.reports.test_http_db import DbRig
from valmont.modules.inventory.adapters.persistence import InventoryItemRow

pytestmark = pytest.mark.integration

DASHBOARD = "/api/v1/reports/dashboard"
ORDERS = "/api/v1/orders/admin"
STOCK = "/api/v1/inventory/admin/stock"
PHONE = "+51987654321"
ADDRESS = "Av. Larco 1234, piso 5"
DISTRICT = "Miraflores"
FORBIDDEN_KEYS = {
    "user_id", "district", "sku", "on_hand", "reserved", "product_status", "item_count",
    "expires_at", "estimated_delivery_on", "phone", "address_line", "department", "province",
    *helpers.PERSONAL_KEYS,
}  # fmt: skip
ORDER_KEYS = {"id", "number", "status", "total", "recipient_name", "created_at"}
STOCK_KEYS = {"product_id", "name", "available"}


def stocked(
    session: Session, sku: str, name: str, on_hand: int | None, status: str = "published"
) -> UUID:
    """Producto con su fila de stock (None: sin fila, es decir, 0 disponibles)."""
    product_id = seed_product(session, sku=sku, name=name, status=status)
    if on_hand is not None:
        session.execute(insert(InventoryItemRow).values(product_id=product_id, on_hand=on_hand))
    return product_id


def with_delivery(session: Session, order_id: UUID, recipient: str) -> UUID:
    insert_delivery_row(
        session, order_id, recipient_name=recipient, district=DISTRICT, phone=PHONE,
        address_line=ADDRESS,
    )  # fmt: skip
    return order_id


def seed_panel(session: Session) -> None:
    """8 pagados (uno de hace 45 días), 2 pendientes vigentes y 1 vencido, 6 productos con stock
    bajo (+ 1 borrador), 3 agotados y 1 con stock suficiente; ventas de los últimos 30 días."""
    now = db_now(session)
    watch = stocked(session, "VAL-OK-001", "Valmont Suficiente", 10)
    for n in range(1, 7):
        stocked(session, f"VAL-LOW-00{n}", f"Valmont Bajo {n}", 1 + n % 2)
    stocked(session, "VAL-LOW-099", "Valmont Borrador Bajo", 1, status="draft")
    stocked(session, "VAL-OUT-001", "Valmont Agotado 1", 0)
    stocked(session, "VAL-OUT-002", "Valmont Agotado 2", None)
    stocked(session, "VAL-OUT-003", "Valmont Agotado 3", 0, status="draft")
    for n in range(1, 8):  # pagados recientes: el más nuevo es el 1
        paid = now - timedelta(days=2, hours=n)
        order = seed_order(
            session, "pagado", paid_at=paid, created_at=paid - timedelta(minutes=5 * n),
            lines=[(watch, n, 10_000 * n)],
        )  # fmt: skip
        with_delivery(session, order, f"Cliente Pagado {n}")
    old = now - timedelta(days=45)
    with_delivery(
        session, seed_order(session, "pagado", paid_at=old, lines=[(watch, 1, 50_000)]), "Antiguo"
    )
    for n in (1, 2):
        pending = seed_order(
            session, "pendiente_pago", created_at=now - timedelta(minutes=n),
            expires_at=now + timedelta(days=1), lines=[(watch, 1, 10_000)],
        )  # fmt: skip
        with_delivery(session, pending, f"Cliente Pendiente {n}")
    overdue = seed_order(
        session, "pendiente_pago", created_at=now - timedelta(days=3),
        expires_at=now - timedelta(days=2), lines=[(watch, 1, 10_000)],
    )  # fmt: skip
    with_delivery(session, overdue, "Cliente Vencido")
    delivered = seed_order(
        session, "entregado", paid_at=now - timedelta(days=5), lines=[(watch, 2, 30_000)]
    )
    with_delivery(session, delivered, "Cliente Entregado")
    refunded = seed_order(
        session, "cancelado", paid_at=now - timedelta(days=6), lines=[(watch, 1, 40_000)],
        refunded=True,
    )  # fmt: skip
    with_delivery(session, refunded, "Cliente Reembolsado")


def page_of(rig: DbRig, path: str, params: dict[str, Any]) -> dict[str, Any]:
    response = rig.get(path, rig.admin, params)
    assert response.status_code == 200, response.text
    return response.json()


def order_row(o: dict[str, Any]) -> dict[str, Any]:
    return {k: o[k] for k in ORDER_KEYS}


def stock_row(i: dict[str, Any]) -> dict[str, Any]:
    return {k: i[k] for k in STOCK_KEYS}


# --------------------------------------------------------------------------------------------
# CA-REPORTS-D1
def test_every_figure_and_row_equals_the_one_of_the_equivalent_listing(db_rig: DbRig) -> None:
    seed_panel(db_rig.session)
    paid = page_of(db_rig, ORDERS, {"status": "pagado", "page_size": 5})
    pending = page_of(db_rig, ORDERS, {"status": "pendiente_pago", "page_size": 1})
    low = page_of(db_rig, STOCK, {"status": "low_stock", "page_size": 4})
    out = page_of(db_rig, STOCK, {"status": "out_of_stock", "page_size": 1})
    sales = page_of(db_rig, helpers.SALES, {"group": "month"})

    response = db_rig.get(DASHBOARD, db_rig.admin)

    assert response.status_code == 200, response.text
    assert response.headers["Cache-Control"] == helpers.NO_STORE
    body = response.json()
    assert body["to_prepare"] == paid["total"] == 8
    assert body["pending_payment"] == pending["total"] == 2
    assert body["low_stock"] == low["total"] == 7
    assert body["out_of_stock"] == out["total"] == 3
    assert body["orders_to_prepare"] == [order_row(o) for o in paid["items"]]
    assert [o["recipient_name"] for o in body["orders_to_prepare"]] == [
        f"Cliente Pagado {n}" for n in range(1, 6)
    ]  # el más reciente primero, como el listado
    assert body["low_stock_items"] == [stock_row(i) for i in low["items"]]
    assert len(body["low_stock_items"]) == 4
    assert body["sales"] == {
        "from": sales["from"],
        "to": sales["to"],
        "net": sales["totals"]["net"],
        "orders": sales["totals"]["orders"],
    }


def test_the_sales_are_the_net_of_the_last_30_days_and_leave_out_older_payments(
    db_rig: DbRig,
) -> None:
    seed_panel(db_rig.session)

    body = db_rig.get(DASHBOARD, db_rig.admin).json()

    # 7 pagados (n unidades a 10k·n: 10k·n²) y el entregado (60k); el reembolsado resta lo suyo y
    # el de hace 45 días queda fuera.
    expected = sum(10_000 * n * n for n in range(1, 8)) + 2 * 30_000
    assert body["sales"]["net"] == {"amount": expected, "currency": "PEN"}
    assert body["sales"]["to"] >= body["sales"]["from"]


def test_the_rows_are_the_first_of_the_full_listing_in_its_order(db_rig: DbRig) -> None:
    seed_panel(db_rig.session)
    full = page_of(db_rig, ORDERS, {"status": "pagado", "page_size": 50})

    body = db_rig.get(DASHBOARD, db_rig.admin).json()

    assert [o["id"] for o in body["orders_to_prepare"]] == [o["id"] for o in full["items"][:5]]
    assert body["to_prepare"] == full["total"] == len(full["items"])


# --------------------------------------------------------------------------------------------
# CA-REPORTS-D4
def test_an_overdue_pending_order_is_not_counted_and_the_summary_expires_it(
    db_rig: DbRig,
) -> None:
    seed_panel(db_rig.session)
    states = "SELECT status FROM app.orders WHERE id = :id"
    overdue = db_rig.session.scalar(
        text(
            "SELECT o.id FROM app.orders o JOIN app.deliveries d ON d.order_id = o.id"
            " WHERE d.recipient_name = 'Cliente Vencido'"
        )
    )
    assert db_rig.session.scalar(text(states), {"id": overdue}) == "pendiente_pago"

    body = db_rig.get(DASHBOARD, db_rig.admin).json()

    assert body["pending_payment"] == 2  # los dos vigentes; el vencido no cuenta
    assert db_rig.session.scalar(text(states), {"id": overdue}) == "expirado"  # como el listado


def test_with_only_overdue_pending_orders_the_count_is_zero(db_rig: DbRig) -> None:
    now = db_now(db_rig.session)
    for n in (1, 2, 3):
        order = seed_order(
            db_rig.session, "pendiente_pago", created_at=now - timedelta(days=n),
            expires_at=now - timedelta(days=n - 1, hours=12),
        )  # fmt: skip
        with_delivery(db_rig.session, order, f"Vencido {n}")

    body = db_rig.get(DASHBOARD, db_rig.admin).json()

    assert body["pending_payment"] == 0 and body["to_prepare"] == 0


# --------------------------------------------------------------------------------------------
# REPORTS-D2: minimización
def test_the_response_carries_no_user_id_district_sku_or_physical_stock(db_rig: DbRig) -> None:
    seed_panel(db_rig.session)
    users = db_rig.session.scalars(text("SELECT user_id::text FROM app.orders")).all()
    skus = db_rig.session.scalars(text("SELECT sku FROM app.products")).all()
    assert users and skus

    response = db_rig.get(DASHBOARD, db_rig.admin)

    body = response.json()
    assert not FORBIDDEN_KEYS & set(helpers.walk_keys(body))
    assert all(set(o) == ORDER_KEYS for o in body["orders_to_prepare"])
    assert all(set(i) == STOCK_KEYS for i in body["low_stock_items"])
    for leaked in (*users, *skus, PHONE, ADDRESS, DISTRICT):
        assert leaked not in response.text, leaked


# --------------------------------------------------------------------------------------------
# Vacío, lectura y autorización contra la BD real
def test_an_empty_database_is_zeros_and_empty_lists(db_rig: DbRig) -> None:
    body = db_rig.get(DASHBOARD, db_rig.admin).json()

    assert (body["to_prepare"], body["pending_payment"]) == (0, 0)
    assert (body["low_stock"], body["out_of_stock"]) == (0, 0)
    assert body["orders_to_prepare"] == [] and body["low_stock_items"] == []
    assert body["sales"]["orders"] == 0
    assert body["sales"]["net"] == {"amount": 0, "currency": "PEN"}


def test_the_summary_writes_nothing_when_no_order_is_overdue(db_rig: DbRig) -> None:
    seed_panel(db_rig.session)
    db_rig.session.execute(
        text(
            "UPDATE app.orders SET status = 'expirado'"
            " WHERE status = 'pendiente_pago' AND expires_at < now()"
        )
    )
    before = snapshot(db_rig.session)

    response = db_rig.get(DASHBOARD, db_rig.admin)

    assert response.status_code == 200
    assert snapshot(db_rig.session) == before


def test_a_customer_or_anonymous_gets_nothing_and_changes_nothing(db_rig: DbRig) -> None:
    seed_panel(db_rig.session)
    before = snapshot(db_rig.session)

    customer = db_rig.get(DASHBOARD, db_rig.customer)
    anonymous = db_rig.get(DASHBOARD, None)

    assert (customer.status_code, anonymous.status_code) == (403, 401)
    for response in (customer, anonymous):
        assert response.headers["Cache-Control"] == helpers.NO_STORE
        assert set(response.json()) == {"error"}
    # Ni expira pedidos vencidos: la autorización va antes de cualquier lectura o escritura.
    assert snapshot(db_rig.session) == before


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_a_write_method_is_405_and_changes_nothing(db_rig: DbRig, method: str) -> None:
    seed_panel(db_rig.session)
    before = snapshot(db_rig.session)

    response = db_rig.client.request(
        method, DASHBOARD, headers=helpers.bearer(db_rig.admin), json={"to_prepare": 0}
    )

    assert response.status_code == 405
    assert snapshot(db_rig.session) == before
