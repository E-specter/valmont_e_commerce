"""SqlReportsReadModel.orders_by_status y SqlClock contra la BD real (T-162; CA-REPORTS-10, 11 y
16; SPEC §4 R9, H-3)."""

from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.inventory.inventory_helpers import add_reservation
from tests.reports.reports_db_helpers import (
    db_now,
    lima_date,
    period,
    seed_order,
    seed_product,
    snapshot,
    utc,
)
from valmont.modules.reports.adapters.persistence import SqlClock, SqlReportsReadModel
from valmont.modules.reports.application import GetOrdersByStatus
from valmont.modules.reports.domain import LIMA, ORDER_STATUSES

pytestmark = pytest.mark.integration

PAID = utc(2026, 11, 10, 15)
NOVEMBER = period(date(2026, 11, 1), date(2026, 11, 30))


def counts(session: Session, window=NOVEMBER) -> dict[str, int]:  # noqa: ANN001
    return SqlReportsReadModel(session).orders_by_status(window)


def recent_window(session: Session):  # noqa: ANN201
    """Ventana de Lima que contiene `now()` de la BD (para los pedidos vencidos y vigentes)."""
    today = lima_date(db_now(session))
    return period(today - timedelta(days=5), today + timedelta(days=1))


def seed_pending(session: Session, *, created_ago: timedelta, expires_in: timedelta) -> None:
    now = db_now(session)
    seed_order(session, "pendiente_pago", created_at=now - created_ago, expires_at=now + expires_in)


# --- los 8 estados, por created_at (R2, R9) ---------------------------------------------------


def test_each_state_is_counted_by_its_stored_status(rsession: Session) -> None:
    created = utc(2026, 11, 10, 15)
    for status in ("pagado", "en_preparacion", "enviado", "listo_para_recojo", "entregado"):
        seed_order(rsession, status, paid_at=created + timedelta(minutes=5), created_at=created)
    seed_order(rsession, "pagado", paid_at=created + timedelta(minutes=5), created_at=created)
    seed_order(rsession, "cancelado", created_at=created)
    seed_order(rsession, "cancelado", paid_at=created, created_at=created, refunded=True)
    seed_order(rsession, "expirado", created_at=created)
    now = db_now(rsession)
    seed_order(rsession, "pendiente_pago", created_at=created, expires_at=now + timedelta(days=9))

    result = counts(rsession)

    assert result.get("pagado") == 2
    assert result.get("cancelado") == 2
    assert result.get("expirado") == 1
    assert result.get("pendiente_pago") == 1
    for status in ("en_preparacion", "enviado", "listo_para_recojo", "entregado"):
        assert result.get(status) == 1
    assert set(result) <= set(ORDER_STATUSES) and all(type(v) is int for v in result.values())


def test_the_use_case_returns_the_eight_states_in_lifecycle_order_with_zeros(
    rsession: Session,
) -> None:
    seed_order(rsession, "pagado", paid_at=PAID)
    seed_order(rsession, "entregado", paid_at=PAID)
    use_case = GetOrdersByStatus(SqlReportsReadModel(rsession), SqlClock(rsession))

    report = use_case(date(2026, 11, 1), date(2026, 11, 30))

    assert [i.status for i in report.items] == list(ORDER_STATUSES)
    assert {i.status: i.count for i in report.items if i.count} == {"pagado": 1, "entregado": 1}
    assert report.total == 2 == sum(i.count for i in report.items)


def test_a_period_without_orders_is_empty_in_the_database_and_all_zeros_in_the_use_case(
    rsession: Session,
) -> None:
    assert counts(rsession) == {}
    report = GetOrdersByStatus(SqlReportsReadModel(rsession), SqlClock(rsession))(
        date(2026, 11, 1), date(2026, 11, 30)
    )
    assert report.total == 0 and [i.count for i in report.items] == [0] * 8


def test_the_period_is_the_lima_day_of_created_at_not_of_paid_at(rsession: Session) -> None:
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 28, 4, 59, 59), paid_at=PAID)
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 28, 5, 0, 0), paid_at=PAID)
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 29, 4, 59, 59, 999999), paid_at=PAID)
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 29, 5, 0, 0), paid_at=PAID)

    assert counts(rsession, period(date(2026, 11, 28))) == {"pagado": 2}
    assert counts(rsession, period(date(2026, 11, 27))) == {"pagado": 1}
    assert counts(rsession, period(date(2026, 11, 29))) == {"pagado": 1}


def test_an_order_created_in_the_period_but_paid_later_counts_by_creation(
    rsession: Session,
) -> None:
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 30, 20), paid_at=utc(2026, 12, 2, 15))

    assert counts(rsession, period(date(2026, 11, 30))) == {"pagado": 1}
    assert counts(rsession, period(date(2026, 12, 2))) == {}


@pytest.mark.parametrize("zone", ["UTC", "Asia/Tokyo"])
def test_the_session_time_zone_does_not_change_the_period(rsession: Session, zone: str) -> None:
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 28, 4, 59, 59), paid_at=PAID)
    seed_order(rsession, "pagado", created_at=utc(2026, 11, 28, 5, 0, 0), paid_at=PAID)
    rsession.execute(text(f"SET LOCAL TIME ZONE '{zone}'"))  # constante de la prueba

    assert counts(rsession, period(date(2026, 11, 28))) == {"pagado": 1}


# --- H-3: vencimiento perezoso sin escribir (R9, D-017) --------------------------------------


def test_an_overdue_pending_order_counts_as_expired_and_a_valid_one_stays_pending(
    rsession: Session,
) -> None:
    seed_pending(rsession, created_ago=timedelta(hours=2), expires_in=-timedelta(hours=1))
    seed_pending(rsession, created_ago=timedelta(hours=3), expires_in=-timedelta(minutes=1))
    seed_pending(rsession, created_ago=timedelta(minutes=1), expires_in=timedelta(minutes=29))
    seed_order(rsession, "expirado", created_at=db_now(rsession) - timedelta(hours=5))

    result = counts(rsession, recent_window(rsession))

    assert result == {"pendiente_pago": 1, "expirado": 3}


def test_expires_at_exactly_now_counts_as_expired_like_orders_does(rsession: Session) -> None:
    """Misma regla que orders (`expires_at <= now`): `now()` es el de la transacción, así que un
    pedido con `expires_at = now()` está justo en el límite."""
    now = db_now(rsession)
    seed_order(rsession, "pendiente_pago", created_at=now - timedelta(hours=1), expires_at=now)
    seed_order(
        rsession,
        "pendiente_pago",
        created_at=now - timedelta(hours=1),
        expires_at=now + timedelta(microseconds=1),
    )

    result = counts(rsession, recent_window(rsession))

    assert result == {"expirado": 1, "pendiente_pago": 1}


def test_the_report_does_not_write_when_it_counts_an_overdue_order_as_expired(
    rsession: Session,
) -> None:
    now = db_now(rsession)
    product = seed_product(rsession)
    order_id = seed_order(
        rsession,
        "pendiente_pago",
        created_at=now - timedelta(hours=2),
        expires_at=now - timedelta(hours=1),
        lines=[(product, 2, 50_000)],
    )
    add_reservation(rsession, product, 2, minutes=-60)  # reserva activa ya vencida
    rsession.execute(
        text(
            "INSERT INTO app.stock_movements (product_id, kind, quantity_delta, on_hand_after)"
            " VALUES (:p, 'entrada', 5, 5)"
        ),
        {"p": product},
    )
    rsession.execute(
        text("UPDATE app.stock_reservations SET order_id = :o WHERE product_id = :p"),
        {"o": order_id, "p": product},
    )
    before = snapshot(rsession)
    stored_before = rsession.execute(
        text("SELECT status, updated_at FROM app.orders WHERE id = :id"), {"id": order_id}
    ).one()

    result = counts(rsession, recent_window(rsession))
    report = GetOrdersByStatus(SqlReportsReadModel(rsession), SqlClock(rsession))(None, None)

    assert result == {"expirado": 1}
    assert {i.status: i.count for i in report.items}["expirado"] == 1
    stored_after = rsession.execute(
        text("SELECT status, updated_at FROM app.orders WHERE id = :id"), {"id": order_id}
    ).one()
    assert tuple(stored_before) == tuple(stored_after) and stored_after[0] == "pendiente_pago"
    reservations = rsession.execute(
        text("SELECT status, quantity FROM app.stock_reservations WHERE order_id = :id"),
        {"id": order_id},
    ).all()
    assert [tuple(r) for r in reservations] == [("active", 2)]
    assert snapshot(rsession) == before  # ni estado, ni reservas, ni stock_movements, ni nada


# --- SqlClock ---------------------------------------------------------------------------------


def test_the_clock_returns_the_database_time_as_an_aware_datetime(rsession: Session) -> None:
    now = SqlClock(rsession).now()

    assert isinstance(now, datetime) and now.tzinfo is not None
    assert now == db_now(rsession)  # mismo `now()` de la transacción
    assert now.astimezone(LIMA).date() == lima_date(now)
