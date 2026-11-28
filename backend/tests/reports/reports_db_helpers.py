"""Datos de prueba de reports contra la BD (T-162). Ficticios. Pedidos y productos por SQL directo
(reports no usa el código de orders ni el de catalog): perfiles con los helpers de cart."""

from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import event, text
from sqlalchemy.orm import Session

from tests.inventory.inventory_helpers import add_product
from tests.orders.orders_db_helpers import insert_line_row, insert_order_row
from valmont.modules.reports.domain import LIMA, ReportPeriod

PAID = ("pagado", "en_preparacion", "enviado", "listo_para_recojo", "entregado")
Line = tuple[UUID, int, int]  # (producto, cantidad, precio unitario en céntimos)


def utc(year: int, month: int, day: int, hour: int = 0, minute: int = 0, second: int = 0,
        micro: int = 0) -> datetime:  # fmt: skip
    return datetime(year, month, day, hour, minute, second, micro, tzinfo=UTC)


def lima_date(instant: datetime) -> date:
    return instant.astimezone(LIMA).date()


def period(first: date, last: date | None = None) -> ReportPeriod:
    return ReportPeriod(first, last or first)


def seed_product(
    session: Session, *, sku: str | None = None, name: str = "Reloj de prueba",
    status: str = "published",
) -> UUID:  # fmt: skip
    return add_product(session, sku=sku, name=name, status=status)


def seed_order(
    session: Session,
    status: str = "pagado",
    *,
    paid_at: datetime | None = None,
    created_at: datetime | None = None,
    expires_at: datetime | None = None,
    lines: Sequence[Line] | None = None,
    refunded: bool = False,
) -> UUID:
    """Pedido con sus líneas; el total es la suma de las líneas (por defecto, 1 reloj de S/ 1000).

    `refunded` solo vale con `cancelado` (CHECK `ck_orders_refund_total`): reembolso total un día
    después del pago, como lo guarda orders."""
    chosen = list(lines) if lines else [(seed_product(session), 1, 100_000)]
    total = sum(quantity * price for _, quantity, price in chosen)
    created = created_at or (paid_at - timedelta(hours=1) if paid_at else utc(2026, 1, 15, 15))
    changes: dict[str, Any] = {
        "status": status,
        "subtotal_amount": total,
        "total_amount": total,
        "created_at": created,
        "expires_at": expires_at or created + timedelta(minutes=30),
        "paid_at": paid_at,
    }
    if refunded:
        changes |= {
            "refunded_amount": total,
            "refunded_at": (paid_at or created) + timedelta(days=1),
        }
    order_id = insert_order_row(session, None, **changes)
    for position, (product_id, quantity, price) in enumerate(chosen, start=1):
        insert_line_row(
            session, order_id, product_id, position=position, quantity=quantity,
            list_price_amount=price, unit_price_amount=price, discount_amount=0,
            line_total_amount=quantity * price,
        )  # fmt: skip
    return order_id


def db_now(session: Session) -> datetime:
    return session.scalar(text("SELECT now()"))


@contextmanager
def captured_with_params(session: Session) -> Iterator[list[tuple[str, Any]]]:
    """(sentencia, parámetros) de lo que la sesión envía a la BD dentro del bloque."""
    connection = session.connection()
    seen: list[tuple[str, Any]] = []

    def capture(_conn: Any, _cursor: Any, statement: str, parameters: Any, *_: Any) -> None:
        seen.append((statement, parameters))

    event.listen(connection, "before_cursor_execute", capture)
    try:
        yield seen
    finally:
        event.remove(connection, "before_cursor_execute", capture)


def snapshot(session: Session) -> dict[str, Any]:
    """Huella de todo el esquema app (contenido de cada tabla y operaciones de la transacción)."""
    session.flush()
    tables = session.scalars(
        text(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'app'"
            " AND tablename <> 'alembic_version' ORDER BY 1"
        )
    ).all()
    result: dict[str, Any] = {}
    for table in tables:  # el nombre sale del catálogo de la BD, no de la prueba
        result[table] = tuple(
            session.execute(
                text(
                    "SELECT count(*), md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), ''))"
                    f' FROM app."{table}" AS t'
                )
            ).one()
        )
    result["__ops__"] = [
        tuple(row)
        for row in session.execute(
            text(
                "SELECT relname, n_tup_ins, n_tup_upd, n_tup_del FROM pg_stat_xact_user_tables"
                " WHERE schemaname = 'app' ORDER BY 1"
            )
        )
    ]
    return result
