"""Rendimiento y rol de reports por HTTP con la BD real (T-164; CA-REPORTS-15 y 16, SPEC §6 y §9).
Con 40 000 pedidos de tres años: la sentencia que cada ruta envía de verdad (capturada en la
petición HTTP) usa los índices de la 0014, y las tres responden bajo 300 ms. Con el rol
`valmont_app` (el de la aplicación en producción) las tres rutas leen y no cambian nada."""

import json
from collections.abc import Iterator
from time import perf_counter
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_db_helpers import captured_with_params, snapshot
from tests.reports.test_cross_consistency import seed_march
from tests.reports.test_http_db import DbRig
from tests.reports.test_persistence_safety import plan_of
from valmont.shared.db import get_session

pytestmark = pytest.mark.integration

WEEK = {"from": "2025-06-01", "to": "2025-06-07"}
MONTH = {"from": "2025-06-01", "to": "2025-06-30"}
YEAR = {"from": "2025-01-01", "to": "2025-12-31"}
EXPECTED_INDEX = {
    helpers.SALES: "ix_orders_paid_at",
    helpers.TOP: "ix_orders_paid_at",
    helpers.STATUS: "ix_orders_created_at",
}
INDEXED = {"Index Scan", "Bitmap Heap Scan", "Index Only Scan"}


def plan_nodes(plan: str) -> Iterator[dict[str, Any]]:
    stack: list[Any] = list(json.loads(plan))
    while stack:
        node = stack.pop()
        if isinstance(node, dict):
            if "Node Type" in node:
                yield node
            stack.extend(node.values())
        elif isinstance(node, list):
            stack.extend(node)


# --- EXPLAIN de lo que la ruta envía de verdad ---------------------------------------------------


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_the_statement_each_route_really_sends_uses_the_0014_index_on_orders(
    db_rig: DbRig, volume: Session, path: str
) -> None:
    with captured_with_params(volume) as seen:
        response = db_rig.get(path, db_rig.admin, WEEK)

    assert response.status_code == 200, response.text
    sent = [(sql, params) for sql, params in seen if "app.orders" in sql]
    assert len(sent) == 1  # una sola sentencia sobre orders por petición (la otra es now())
    plan = plan_of(volume, *sent[0])
    on_orders = [n for n in plan_nodes(plan) if n.get("Relation Name") == "orders"]
    assert on_orders, plan
    assert {n["Node Type"] for n in on_orders} <= INDEXED, plan
    assert f'"Index Name": "{EXPECTED_INDEX[path]}"' in plan, plan


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_the_http_answer_with_volume_is_not_empty_and_matches_a_direct_count(
    db_rig: DbRig, volume: Session, path: str
) -> None:
    body = db_rig.get(path, db_rig.admin, WEEK | {"limit": 50}).json()
    window = {"lo": "2025-06-01T05:00:00Z", "hi": "2025-06-08T05:00:00Z"}

    if path == helpers.SALES:
        direct = volume.scalar(
            text("SELECT count(*) FROM app.orders WHERE paid_at >= :lo AND paid_at < :hi"), window
        )
        assert body["totals"]["orders"] == direct > 0
        assert sum(p["orders"] for p in body["series"]) == direct
    elif path == helpers.TOP:
        direct = volume.scalar(
            text(
                "SELECT sum(l.quantity) FROM app.order_lines l JOIN app.orders o"
                " ON o.id = l.order_id WHERE o.paid_at >= :lo AND o.paid_at < :hi"
            ),
            window,
        )
        assert sum(i["units"] for i in body["items"]) == direct > 0
    else:
        direct = volume.scalar(
            text("SELECT count(*) FROM app.orders WHERE created_at >= :lo AND created_at < :hi"),
            window,
        )
        assert body["total"] == direct > 0
        assert body["items"][-1]["status"] == "expirado" and body["items"][-1]["count"] > 0


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
@pytest.mark.parametrize("params", [MONTH, YEAR], ids=["month", "year"])
def test_each_route_answers_a_month_and_a_year_under_300_ms_over_http(
    db_rig: DbRig, volume: Session, path: str, params: dict[str, str]
) -> None:
    db_rig.get(path, db_rig.admin, params)  # calienta
    durations = []
    for _ in range(8):
        started = perf_counter()
        response = db_rig.get(path, db_rig.admin, params)
        durations.append(perf_counter() - started)
        assert response.status_code == 200
    assert sorted(durations)[-2] < 0.3, sorted(durations)  # p~90 de 8 ejecuciones


# --- el rol de la aplicación ---------------------------------------------------------------------


def allow_set_role(session: Session) -> None:
    """PostgreSQL 16+: quien crea el rol no puede `SET ROLE` sin concederse el permiso; el
    rollback de la transacción de la prueba lo deshace."""
    if not session.scalar(text("SELECT pg_has_role('valmont_app', 'SET')")):
        session.execute(text("GRANT valmont_app TO CURRENT_USER WITH SET TRUE"))


@pytest.fixture
def app_role_rig(db_rig: DbRig) -> DbRig:
    """La misma app, pero cada petición corre como `valmont_app` (SET LOCAL ROLE) y vuelve al
    propietario al terminar; la prueba siembra y mide con el propietario."""
    session = db_rig.session
    allow_set_role(session)

    def as_app_role() -> Iterator[Session]:
        with session.begin_nested():
            session.execute(text("SET LOCAL ROLE valmont_app"))
            try:
                yield session
            finally:
                session.execute(text("RESET ROLE"))

    db_rig.client.app.dependency_overrides[get_session] = as_app_role
    return db_rig


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_as_valmont_app_each_route_reads_the_data_and_changes_nothing(
    app_role_rig: DbRig, path: str
) -> None:
    seed_march(app_role_rig.session)
    before = snapshot(app_role_rig.session)

    response = app_role_rig.get(
        path, app_role_rig.admin, {"from": "2026-03-01", "to": "2026-03-31"}
    )

    assert response.status_code == 200, response.text
    body = response.json()
    summary = {
        helpers.SALES: lambda: body["totals"]["orders"],
        helpers.TOP: lambda: len(body["items"]),
        helpers.STATUS: lambda: body["total"],
    }[path]()
    assert summary == {helpers.SALES: 8, helpers.TOP: 5, helpers.STATUS: 12}[path]
    assert snapshot(app_role_rig.session) == before
    assert app_role_rig.session.scalar(text("SELECT current_user")) != "valmont_app"


def test_valmont_app_cannot_destroy_what_reports_reads(db_rig: DbRig) -> None:
    """Qué NO puede hacer el rol de la app sobre las tablas que lee reports. No se le puede quitar
    UPDATE de `orders` ni INSERT de `order_lines` (los usa orders); lo que protege a reports es que
    su SQL solo tiene SELECT (T-162). Aquí se fija lo destructivo, que nadie necesita."""
    session = db_rig.session
    allow_set_role(session)
    seed_march(session)
    total = session.scalar(text("SELECT count(*) FROM app.orders"))
    session.execute(text("SET LOCAL ROLE valmont_app"))
    try:
        for statement in (
            "DELETE FROM app.orders",
            "TRUNCATE app.orders, app.order_lines",
            "DELETE FROM app.order_lines",
            "UPDATE app.order_lines SET quantity = 99",
            "UPDATE app.order_lines SET line_total_amount = 1",
        ):
            with pytest.raises(DBAPIError, match="permission denied"), session.begin_nested():
                session.execute(text(statement))
    finally:
        session.execute(text("RESET ROLE"))
    assert total == 14 == session.scalar(text("SELECT count(*) FROM app.orders"))
