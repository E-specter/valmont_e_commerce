"""T-229 (D-072): la BD que no responde da 503 `db_unavailable`; el resto de fallos, 500.

Unitarias de `is_db_unavailable` con excepciones construidas por `DBAPIError.instance` y, de punta
a punta, la app real con un engine hacia un puerto cerrado (sin BD ni red externa)."""

import logging
from collections.abc import Iterator
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import (
    DBAPIError,
    IntegrityError,
    InterfaceError,
    OperationalError,
    ProgrammingError,
)
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.orm import Session

from valmont.main import create_app
from valmont.shared import db
from valmont.shared.db import SessionDep, is_db_unavailable

EXPECTED_503 = {
    "error": {
        "code": "db_unavailable",
        "message": "Servicio no disponible temporalmente.",
        "details": None,
    }
}
PASSWORD = f"pw{uuid4().hex}"  # generada aquí: un literal saldría en el traceback del log
UNREACHABLE = f"postgresql+psycopg://appuser:{PASSWORD}@127.0.0.1:1/valmontdb"
REQUEST_ID = "9c1f0b7e-5d2a-4e86-8a3b-7f4e2d1c0b99"


class FakeOrig(Exception):
    """El `orig` del driver: psycopg expone el SQLSTATE en `.sqlstate`."""

    def __init__(self, sqlstate: str | None = None) -> None:
        super().__init__("fallo del driver")
        self.sqlstate = sqlstate


def dbapi_error(
    cls: type[DBAPIError] = OperationalError,
    sqlstate: str | None = None,
    *,
    invalidated: bool = False,
) -> DBAPIError:
    return cls("SELECT 1", None, FakeOrig(sqlstate), connection_invalidated=invalidated)


# --- is_db_unavailable: sí -------------------------------------------------------------------
def test_pool_timeout_is_unavailable() -> None:
    assert is_db_unavailable(PoolTimeoutError("QueuePool limit reached")) is True


def test_operational_error_without_sqlstate_is_unavailable() -> None:
    assert is_db_unavailable(dbapi_error(OperationalError, None)) is True


@pytest.mark.parametrize("sqlstate", ["08006", "08001", "57P01", "57P03"])
def test_connection_and_shutdown_sqlstates_are_unavailable(sqlstate: str) -> None:
    assert is_db_unavailable(dbapi_error(OperationalError, sqlstate)) is True


@pytest.mark.parametrize("sqlstate", ["08000", "08003", "08004", "08007", "57P02"])
def test_the_rest_of_class_08_and_crash_shutdown_are_unavailable(sqlstate: str) -> None:
    assert is_db_unavailable(dbapi_error(OperationalError, sqlstate)) is True


@pytest.mark.parametrize("cls", [OperationalError, InterfaceError, ProgrammingError])
def test_an_invalidated_connection_is_unavailable_whatever_the_error_class(
    cls: type[DBAPIError],
) -> None:
    assert is_db_unavailable(dbapi_error(cls, "XX000", invalidated=True)) is True
    assert is_db_unavailable(dbapi_error(cls, None, invalidated=True)) is True


def test_a_dbapi_error_built_by_instance_and_invalidated_is_unavailable() -> None:
    exc = DBAPIError.instance(
        "SELECT 1", None, FakeOrig("XX000"), FakeOrig, connection_invalidated=True
    )

    assert exc.connection_invalidated is True
    assert is_db_unavailable(exc) is True


# --- is_db_unavailable: no -------------------------------------------------------------------
@pytest.mark.parametrize(
    ("cls", "sqlstate"),
    [
        (OperationalError, "57014"),  # statement timeout: la consulta, no la conexión
        (IntegrityError, "23505"),
        (OperationalError, "40001"),  # serialization failure
        (OperationalError, "40P01"),  # deadlock
        (ProgrammingError, "42P01"),
        (OperationalError, "53300"),  # too many connections: no es clase 08
    ],
)
def test_query_failures_are_not_unavailable(cls: type[DBAPIError], sqlstate: str) -> None:
    assert is_db_unavailable(dbapi_error(cls, sqlstate)) is False


@pytest.mark.parametrize("cls", [ProgrammingError, InterfaceError])
def test_programming_and_interface_errors_without_sqlstate_or_invalidation_are_not(
    cls: type[DBAPIError],
) -> None:
    assert is_db_unavailable(dbapi_error(cls, None)) is False


@pytest.mark.parametrize(
    "exc", [ValueError("x"), RuntimeError("x"), KeyError("x"), Exception("x"), OSError("x")]
)
def test_non_database_exceptions_are_not_unavailable(exc: BaseException) -> None:
    assert is_db_unavailable(exc) is False


def test_an_orig_without_the_sqlstate_attribute_does_not_crash() -> None:
    exc = OperationalError("SELECT 1", None, Exception("sin atributo sqlstate"))

    assert is_db_unavailable(exc) is True  # OperationalError sin SQLSTATE: sin respuesta


# --- de punta a punta -------------------------------------------------------------------------
@pytest.fixture
def unreachable_app(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> Iterator[FastAPI]:
    """La app real con `get_engine` hacia un puerto cerrado y un `connect_timeout` corto."""
    engine = create_engine(
        UNREACHABLE, connect_args={"connect_timeout": 2}, pool_pre_ping=True, hide_parameters=True
    )
    monkeypatch.setattr(db, "get_engine", lambda: engine)
    caplog.set_level(logging.INFO)
    app = create_app()

    @app.get("/test/db")
    def needs_db(session: SessionDep) -> dict[str, int]:
        return {"one": session.execute(text("SELECT 1")).scalar_one()}

    @app.get("/test/db-lazy")
    def needs_db_lazily() -> None:
        with Session(engine) as session:
            session.execute(text("SELECT 1"))

    @app.get("/test/crash")
    def crash() -> None:
        raise RuntimeError("detalle interno")

    @app.get("/test/value-error")
    def value_error() -> None:
        raise ValueError("no es de BD")

    yield app
    engine.dispose()


def test_an_unreachable_database_answers_503_db_unavailable(unreachable_app: FastAPI) -> None:
    client = TestClient(unreachable_app, raise_server_exceptions=False)

    response = client.get("/test/db", headers={"X-Request-ID": REQUEST_ID})

    assert response.status_code == 503
    assert response.json() == EXPECTED_503
    assert response.headers["X-Request-ID"] == REQUEST_ID
    assert response.headers["content-type"].startswith("application/json")


def test_the_503_body_has_no_trace_dsn_host_port_or_sql(unreachable_app: FastAPI) -> None:
    client = TestClient(unreachable_app, raise_server_exceptions=False)

    response = client.get("/test/db")

    text_ = response.text.lower()
    assert response.json() == EXPECTED_503
    for leaked in (
        PASSWORD.lower(),
        "appuser",
        "valmontdb",
        "127.0.0.1",
        "localhost",
        ":1",
        "postgresql",
        "psycopg",
        "sqlalchemy",
        "select",
        "traceback",
        "connection",
        "refused",
        "operationalerror",
    ):
        assert leaked not in text_, leaked


def test_a_503_without_request_id_header_still_gets_one(unreachable_app: FastAPI) -> None:
    response = TestClient(unreachable_app, raise_server_exceptions=False).get("/test/db-lazy")

    assert response.status_code == 503 and response.json() == EXPECTED_503
    assert response.headers["X-Request-ID"]


def test_the_trace_is_logged_with_the_request_id_and_without_the_password(
    unreachable_app: FastAPI, caplog: pytest.LogCaptureFixture
) -> None:
    client = TestClient(unreachable_app, raise_server_exceptions=False)

    response = client.get("/test/db", headers={"X-Request-ID": REQUEST_ID})

    assert response.status_code == 503
    [logged] = [r for r in caplog.records if r.exc_info]
    assert logged.request_id == REQUEST_ID
    assert isinstance(logged.exc_info[1], DBAPIError)
    assert PASSWORD not in caplog.text
    assert PASSWORD not in "".join(r.getMessage() for r in caplog.records)
    assert any("GET /test/db 503" in r.getMessage() for r in caplog.records)


def test_a_non_database_error_still_answers_500_internal_error(unreachable_app: FastAPI) -> None:
    client = TestClient(unreachable_app, raise_server_exceptions=False)

    for path in ("/test/crash", "/test/value-error"):
        response = client.get(path)

        assert response.status_code == 500, path
        assert response.json() == {
            "error": {
                "code": "internal_error",
                "message": "Error interno del servidor.",
                "details": None,
            }
        }
        assert "X-Request-ID" in response.headers


def test_health_is_unchanged_when_it_does_not_touch_the_database(
    unreachable_app: FastAPI,
) -> None:
    response = TestClient(unreachable_app, raise_server_exceptions=False).get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
