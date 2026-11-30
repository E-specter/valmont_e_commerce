"""Rendimiento de la lectura del registro (CA-AUDIT-16, audit SPEC §13.5): con 100 000 filas, el
listado solo con fechas, con `action`, con `actor_id` y con `entity_type` + `entity_id` responde en
menos de 300 ms (mediana de 5 ejecuciones tras una de calentamiento) y todas las sentencias que
leen `app.audit_log` usan un índice (EXPLAIN sin `Seq Scan` sobre la tabla). Las sentencias se
capturan de las que el lector envía de verdad y se explican con sus propios parámetros. Todo en la
transacción de la prueba: nada queda en la BD."""

import statistics
import time
from collections.abc import Callable
from contextlib import contextmanager
from datetime import date
from functools import partial
from typing import Any
from uuid import uuid4

import pytest
from sqlalchemy import event, text
from sqlalchemy.orm import Session

from tests.audit.audit_read_helpers import LOG, query, word
from tests.identity import customers_helpers as helpers
from tests.identity.customers_helpers import CustomerShop, auth
from valmont.modules.audit.adapters.persistence import SqlAuditReader

pytestmark = pytest.mark.integration

cshop = helpers.cshop
ROWS = 100_000
LIMIT_SECONDS = 0.3

SEED = text(
    "INSERT INTO app.audit_log (occurred_at, action, entity_type, entity_id, actor_id,"
    " actor_role, after)"
    " SELECT timestamptz '2026-01-01 00:00:00+00' + g * interval '86.4 seconds',"
    "        CASE WHEN g % 100 = 0 THEN :rare ELSE 'orders.status_changed' END,"
    "        :etype, g::text, (CAST(:actors AS uuid[]))[g % 100 + 1], 'admin', '{\"n\": 1}'"
    " FROM generate_series(1, :rows) AS g"
)


class Log:
    def __init__(self, rare: str, etype: str, actors: list[Any]) -> None:
        self.rare, self.etype, self.actors = rare, etype, actors


@pytest.fixture
def big_log(db_session: Session) -> Log:
    log = Log(f"perf.{word()}", f"perf{word()}", [uuid4() for _ in range(100)])
    db_session.execute(
        SEED, {"rare": log.rare, "etype": log.etype, "actors": log.actors, "rows": ROWS}
    )
    db_session.execute(text("ANALYZE app.audit_log"))
    return log


@contextmanager
def statements_of(session: Session) -> Any:
    """(sentencia, parámetros) que la sesión envía dentro del bloque."""
    connection = session.connection()
    seen: list[tuple[str, Any]] = []

    def capture(conn: Any, cursor: Any, statement: str, parameters: Any, *rest: Any) -> None:
        seen.append((statement, parameters))

    event.listen(connection, "before_cursor_execute", capture)
    try:
        yield seen
    finally:
        event.remove(connection, "before_cursor_execute", capture)


def plan_of(session: Session, statement: str, parameters: Any) -> str:
    rows = session.connection().exec_driver_sql(f"EXPLAIN (FORMAT TEXT) {statement}", parameters)
    return "\n".join(row[0] for row in rows)


def median_seconds(call: Callable[[], Any], runs: int = 5) -> float:
    call()  # calentamiento
    samples = []
    for _ in range(runs):
        started = time.perf_counter()
        call()
        samples.append(time.perf_counter() - started)
    return statistics.median(samples)


def shapes(log: Log) -> dict[str, dict[str, Any]]:
    day = date(2026, 2, 15)  # un día de Lima: ~1 000 de las 100 000 filas
    return {
        "solo fechas": {"occurred_from": day, "occurred_to": day},
        "action": {"action": log.rare},
        "actor_id": {"actor_ids": (log.actors[7],)},
        "entity_type + entity_id": {"entity_type": log.etype, "entity_id": "50000"},
    }


def test_each_filter_shape_answers_under_300_ms_and_uses_an_index(
    db_session: Session, big_log: Log
) -> None:
    reader = SqlAuditReader(db_session)

    for name, filters in shapes(big_log).items():
        wanted = query(**filters)
        rows, total = reader.list(wanted)
        assert total >= 1 and rows, name  # el filtro encuentra algo: no mide una página vacía
        with statements_of(db_session) as seen:
            reader.list(wanted)
        reads = [
            (s, p) for s, p in seen if "audit_log" in s and s.lstrip().upper().startswith("SELECT")
        ]
        assert reads, name
        for statement, parameters in reads:
            plan = plan_of(db_session, statement, parameters)
            assert "Seq Scan on audit_log" not in plan, f"{name}\n{plan}"
            assert "Index" in plan or "Bitmap" in plan, f"{name}\n{plan}"
        elapsed = median_seconds(partial(reader.list, wanted))
        assert elapsed < LIMIT_SECONDS, f"{name}: {elapsed * 1000:.0f} ms"


def test_the_listing_by_http_with_the_four_filter_shapes_answers_under_300_ms(
    cshop: CustomerShop, big_log: Log
) -> None:
    admin = cshop.admin()
    requests = {
        "solo fechas": [("occurred_from", "2026-02-15"), ("occurred_to", "2026-02-15")],
        "action": [("action", big_log.rare)],
        "actor_id": [("actor_id", str(big_log.actors[7]))],
        "entity": [("entity_type", big_log.etype), ("entity_id", "50000")],
    }

    for name, params in requests.items():
        call = partial(cshop.client.get, LOG, headers=auth(admin), params=params)
        assert call().json()["total"] >= 1, name

        elapsed = median_seconds(call)

        assert elapsed < LIMIT_SECONDS, f"{name}: {elapsed * 1000:.0f} ms"


def test_pages_are_bounded_even_with_100000_rows(cshop: CustomerShop, big_log: Log) -> None:
    admin = cshop.admin()

    page = cshop.client.get(
        LOG, headers=auth(admin), params={"entity_type": big_log.etype, "page_size": 50}
    ).json()

    assert page["total"] == ROWS and len(page["items"]) == 50
    assert [i["id"] for i in page["items"]] == sorted(
        (i["id"] for i in page["items"]), reverse=True
    )
