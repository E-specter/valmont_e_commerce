"""T-170 (hallazgos menores de T-164): las consultas de reports corren en una transacción de solo
lectura (defensa en profundidad) y los importes de 10^12 céntimos o más pasan sin pérdida.
La escritura de la prueba es un INSERT real (`add_product`) dentro de un SAVEPOINT."""

from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.identity.identity_helpers import T0, InMemoryProfiles, use_test_auth
from tests.inventory.inventory_helpers import add_product
from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_db_helpers import seed_order, seed_product, utc
from tests.reports.test_http_db import RANGE, DbRig, money, seed_scenario
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.modules.reports.adapters import http as reports_http
from valmont.modules.reports.adapters.persistence import SqlReportsReadModel
from valmont.shared import db as shared_db
from valmont.shared.db import SessionDep

pytestmark = pytest.mark.integration

READ_ONLY_VIOLATION = "25006"  # read_only_sql_transaction


@dataclass
class Observation:
    method: str
    read_only: str
    write_sqlstate: str | None


@dataclass
class Spy:
    seen: list[Observation] = field(default_factory=list)


def _observe(session: Session, method: str) -> Observation:
    read_only = session.scalar(text("SHOW transaction_read_only"))
    sqlstate = None
    try:
        with session.begin_nested():  # el SAVEPOINT se revierte si la escritura falla
            add_product(session)
    except DBAPIError as error:
        sqlstate = error.orig.sqlstate  # type: ignore[union-attr]
    return Observation(method, read_only, sqlstate)


@pytest.fixture
def spy(monkeypatch: pytest.MonkeyPatch) -> Spy:
    """Tras cada consulta del modelo de lectura real, mira la misma sesión de la solicitud."""
    result = Spy()

    class SpiedReadModel(SqlReportsReadModel):
        def sales(self, *args: Any, **kwargs: Any) -> Any:
            out = super().sales(*args, **kwargs)
            result.seen.append(_observe(self._session, "sales"))
            return out

        def top_products(self, *args: Any, **kwargs: Any) -> Any:
            out = super().top_products(*args, **kwargs)
            result.seen.append(_observe(self._session, "top_products"))
            return out

        def orders_by_status(self, *args: Any, **kwargs: Any) -> Any:
            out = super().orders_by_status(*args, **kwargs)
            result.seen.append(_observe(self._session, "orders_by_status"))
            return out

    monkeypatch.setattr(reports_http, "SqlReportsReadModel", SpiedReadModel)
    return result


METHOD = dict(zip(helpers.ROUTES, ("sales", "top_products", "orders_by_status"), strict=True))


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_the_request_transaction_is_read_only_and_a_write_in_it_is_25006(
    db_rig: DbRig, spy: Spy, path: str
) -> None:
    seed_scenario(db_rig.session)
    add_product(db_rig.session)  # control: antes de la solicitud, escribir funciona

    response = db_rig.get(path, db_rig.admin, RANGE)

    assert response.status_code == 200, response.text
    assert spy.seen == [Observation(METHOD[path], "on", READ_ONLY_VIOLATION)]


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_the_clock_before_the_read_model_does_not_break_the_report(
    db_rig: DbRig, path: str
) -> None:
    """Sin `from`/`to` la ruta consulta el reloj (SELECT now()) antes del modelo de lectura."""
    seed_scenario(db_rig.session)

    response = db_rig.get(path, db_rig.admin)

    assert response.status_code == 200, response.text


@dataclass
class RealRig:
    client: TestClient
    admin: UUID
    spy: Spy

    def report(self, path: str) -> Any:
        return self.client.get(path, params=RANGE, headers=helpers.bearer(self.admin))


@pytest.fixture
def real_rig(
    reports_engine: Engine, monkeypatch: pytest.MonkeyPatch, spy: Spy
) -> Iterator[RealRig]:
    """get_session real (una transacción confirmada por solicitud) sobre una conexión única, para
    que una solicitud de reports y la siguiente reutilicen la misma conexión física."""
    engine = create_engine(reports_engine.url, pool_size=1, max_overflow=0)
    monkeypatch.setattr(shared_db, "get_engine", lambda: engine)
    use_test_auth(monkeypatch)
    profiles = InMemoryProfiles()
    admin = uuid4()
    profiles.rows[admin] = Profile(admin, Role.ADMIN, T0, T0)
    app: FastAPI = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles

    @app.get("/_probe/write")
    def write(session: SessionDep) -> dict[str, Any]:
        # Escritura real (DDL e INSERT en una tabla temporal que se borra al confirmar).
        read_only = session.scalar(text("SHOW transaction_read_only"))
        session.execute(text("CREATE TEMP TABLE t170_probe (x int) ON COMMIT DROP"))
        session.execute(text("INSERT INTO t170_probe VALUES (1)"))
        rows = session.scalar(text("SELECT count(*) FROM t170_probe"))
        return {"read_only": read_only, "rows": rows}

    yield RealRig(TestClient(app, raise_server_exceptions=False), admin, spy)
    engine.dispose()


def test_other_requests_can_still_write_after_reports_on_the_same_connection(
    real_rig: RealRig,
) -> None:
    before = real_rig.client.get("/_probe/write")
    assert before.json() == {"read_only": "off", "rows": 1}

    for round_ in range(2):
        for path in helpers.ROUTES:
            response = real_rig.report(path)
            assert response.status_code == 200, (round_, path, response.text)
        after = real_rig.client.get("/_probe/write")
        assert after.status_code == 200, after.text
        assert after.json() == {"read_only": "off", "rows": 1}

    assert [o.read_only for o in real_rig.spy.seen] == ["on"] * 6
    assert {o.write_sqlstate for o in real_rig.spy.seen} == {READ_ONLY_VIOLATION}


def test_a_failing_report_request_does_not_leave_the_connection_read_only(
    real_rig: RealRig, monkeypatch: pytest.MonkeyPatch
) -> None:
    original = SqlReportsReadModel.sales

    def boom(self: SqlReportsReadModel, *args: Any, **kwargs: Any) -> Any:
        original(self, *args, **kwargs)  # ya en solo lectura cuando falla
        raise RuntimeError("fallo inesperado")

    monkeypatch.setattr(reports_http.SqlReportsReadModel, "sales", boom)

    failed = real_rig.report(helpers.SALES)
    after = real_rig.client.get("/_probe/write")

    assert failed.status_code == 500
    assert after.status_code == 200 and after.json()["read_only"] == "off"


def test_amounts_of_a_trillion_cents_or_more_pass_without_loss(db_rig: DbRig) -> None:
    big = 10**12
    watch = seed_product(db_rig.session, sku="VAL-BIG-001", name="Valmont Big")
    seed_order(db_rig.session, paid_at=utc(2026, 3, 10, 15), lines=[(watch, 1, big)])
    seed_order(db_rig.session, paid_at=utc(2026, 3, 10, 16), lines=[(watch, 2, 3 * big + 7)])
    seed_order(db_rig.session, paid_at=utc(2026, 3, 11, 15), lines=[(watch, 1, 5 * 10**9)])
    seed_order(
        db_rig.session, "cancelado", paid_at=utc(2026, 3, 11, 16), lines=[(watch, 1, big)],
        refunded=True,
    )  # fmt: skip
    day10 = big + 2 * (3 * big + 7)
    day11 = 5 * 10**9 + big  # el pedido reembolsado cuenta en bruto y en reembolsado

    sales = db_rig.get(helpers.SALES, db_rig.admin, RANGE).json()
    top = db_rig.get(helpers.TOP, db_rig.admin, RANGE | {"sort": "revenue"}).json()

    assert sales["totals"]["gross"] == money(day10 + day11)
    assert sales["totals"]["refunded"] == money(big)
    assert sales["totals"]["net"] == money(day10 + day11 - big)
    assert [p["gross"]["amount"] for p in sales["series"] if p["orders"]] == [day10, day11]
    assert top["items"][0]["units"] == 4  # el reembolsado no entra en el top
    assert top["items"][0]["revenue"] == money(day10 + 5 * 10**9)
