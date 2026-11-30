"""Errores inesperados y registro de `GET /api/v1/reports/*` (T-163; SPEC §7, §9, RNF10). Un
`ValueError` de invariante del dominio (que no es `InvalidReportPeriod`), un fallo de BD o una fila
inválida del read model → 500 `internal_error` genérico, idéntico al del resto de la API, sin
detalle, traza ni texto de la excepción, con `no-store` (el del middleware común) y `X-Request-ID`;
el error queda en el log con ese id. Una BD que no responde es 503 `db_unavailable` (T-229).
`InvalidReportPeriod` sí es 422. Los logs no llevan datos del resultado. Datos ficticios."""

import logging
from datetime import date
from typing import Any

import pytest
from sqlalchemy.exc import OperationalError, ProgrammingError

from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_fakes import pid, sales_row, top_row
from tests.reports.reports_http_helpers import (
    NO_STORE,
    REQUEST_ID,
    ROUTE_IDS,
    ROUTES,
    SALES,
    STATUS,
    TOP,
    Exploding,
    Rig,
)
from valmont.modules.reports.domain import InvalidReportPeriod, TopProductRow
from valmont.shared.logs import LOG_FORMAT

rig = helpers.rig
routes = pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
LEAK_TEXT = "invariante secreta: gross=-1 usuario 4111111111111111"


def add_boom_route(rig: Rig) -> None:
    @rig.app.get("/test/boom")
    def boom() -> None:
        raise RuntimeError(LEAK_TEXT)


def valmont_log(caplog: pytest.LogCaptureFixture) -> str:
    """Las líneas de los loggers de la aplicación (no las del cliente httpx de la prueba)."""
    formatter = logging.Formatter(LOG_FORMAT)
    return "\n".join(formatter.format(r) for r in caplog.records if r.name.startswith("valmont"))


def error_records(caplog: pytest.LogCaptureFixture) -> list[logging.LogRecord]:
    return [r for r in caplog.records if r.levelno >= logging.ERROR]


# --------------------------------------------------------------------------------------------
# 500 genérico
@routes
def test_a_domain_value_error_is_a_generic_500_without_detail_trace_or_text(
    rig: Rig, path: str
) -> None:
    error = ValueError(LEAK_TEXT)
    rig.override(path, lambda: Exploding(error))

    response = rig.as_admin(path)

    assert response.status_code == 500
    body = response.json()
    assert set(body) == {"error"} and set(body["error"]) == {"code", "message", "details"}
    assert body["error"]["code"] == "internal_error" and body["error"]["details"] is None
    for leaked in (LEAK_TEXT, "invariante", "4111", "Traceback", "ValueError", ".py", "File "):
        assert leaked not in response.text, leaked
    assert "no-store" in response.headers["Cache-Control"]  # el del middleware común (Leader)
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Request-ID"]
    assert "WWW-Authenticate" not in response.headers


@routes
def test_the_500_is_identical_to_the_one_of_any_other_route_of_the_api(rig: Rig, path: str) -> None:
    add_boom_route(rig)
    reference = rig.client.get("/test/boom")
    rig.override(path, lambda: Exploding(ValueError(LEAK_TEXT)))

    mine = rig.as_admin(path)

    assert reference.status_code == mine.status_code == 500
    assert mine.json() == reference.json()
    assert mine.headers["Content-Type"] == reference.headers["Content-Type"]


@routes
def test_the_500_is_the_same_whatever_the_error_text(rig: Rig, path: str) -> None:
    rig.override(path, lambda: Exploding(ValueError("uno")))
    first = rig.as_admin(path)
    rig.override(path, lambda: Exploding(KeyError("dos")))
    second = rig.as_admin(path)

    assert first.status_code == second.status_code == 500
    assert first.json() == second.json()


@routes
def test_the_500_keeps_a_valid_incoming_request_id_and_it_is_in_the_log(
    rig: Rig, path: str, caplog: pytest.LogCaptureFixture
) -> None:
    error = ValueError(LEAK_TEXT)
    rig.override(path, lambda: Exploding(error))
    caplog.set_level(logging.INFO)

    response = rig.as_admin(path, headers={"X-Request-ID": REQUEST_ID})

    assert response.status_code == 500
    assert response.headers["X-Request-ID"] == REQUEST_ID
    logged = [r for r in error_records(caplog) if r.exc_info and r.exc_info[1] is error]
    assert len(logged) == 1
    line = logging.Formatter(LOG_FORMAT).format(logged[0])
    assert f"[{REQUEST_ID}]" in line
    assert "ValueError" in line and "Traceback" in line  # la traza va al log, no a la respuesta


@routes
def test_a_generated_request_id_of_a_500_is_the_one_in_the_log(
    rig: Rig, path: str, caplog: pytest.LogCaptureFixture
) -> None:
    rig.override(path, lambda: Exploding(ValueError(LEAK_TEXT)))
    caplog.set_level(logging.INFO)

    response = rig.as_admin(path)

    request_id = response.headers["X-Request-ID"]
    [record] = [r for r in error_records(caplog) if r.exc_info]
    assert f"[{request_id}]" in logging.Formatter(LOG_FORMAT).format(record)


def test_the_domain_period_error_is_a_422_but_any_other_value_error_is_a_500(rig: Rig) -> None:
    rig.override(SALES, lambda: Exploding(InvalidReportPeriod("El rango máximo es de 366 días.")))
    rig.override(TOP, lambda: Exploding(ValueError("limit fuera de 1-50")))

    period = rig.as_admin(SALES)
    other = rig.as_admin(TOP)

    assert period.status_code == 422
    assert period.json()["error"]["code"] == "validation_error"
    assert period.json()["error"]["details"] == [
        {"loc": ["query", "to"], "type": "value_error", "msg": "El rango máximo es de 366 días."}
    ]
    assert period.headers["Cache-Control"] == NO_STORE
    assert other.status_code == 500
    assert "limit" not in other.text


@routes
def test_an_unreachable_database_is_a_generic_503_without_the_driver_text(
    rig: Rig, path: str
) -> None:
    # T-229 (D-072): un error del driver sin SQLSTATE es una BD que no responde → 503, no 500.
    driver = OperationalError(
        "SELECT * FROM app.orders", {"p": "x"}, Exception("password=hunter2 host=db.interno")
    )
    rig.override(path, lambda: Exploding(driver))

    response = rig.as_admin(path)

    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "db_unavailable",
            "message": "Servicio no disponible temporalmente.",
            "details": None,
        }
    }
    assert "X-Request-ID" in response.headers
    for leaked in ("hunter2", "db.interno", "SELECT", "app.orders", "OperationalError"):
        assert leaked not in response.text


@routes
def test_a_failed_query_is_a_generic_500_without_the_driver_text(rig: Rig, path: str) -> None:
    class Orig(Exception):
        sqlstate = "42P01"  # undefined_table: la consulta falló, la BD respondió

    driver = ProgrammingError(
        "SELECT * FROM app.orders", {"p": "x"}, Orig("password=hunter2 host=db.interno")
    )
    rig.override(path, lambda: Exploding(driver))

    response = rig.as_admin(path)

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    for leaked in ("hunter2", "db.interno", "SELECT", "app.orders", "ProgrammingError"):
        assert leaked not in response.text


# --------------------------------------------------------------------------------------------
# Invariantes violadas por el read model real de los casos de uso
def test_rows_outside_the_series_make_the_real_use_case_fail_as_a_generic_500(rig: Rig) -> None:
    rig.read_model.sales_rows = [sales_row(date(2030, 1, 1))]  # fuera del período pedido

    response = rig.as_admin(SALES, {"from": "2026-11-01", "to": "2026-11-05"})

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "read model" not in response.text and "fuera de bloque" not in response.text


def test_a_refund_bigger_than_the_sale_never_leaks_a_negative_net_or_a_validation_trace(
    rig: Rig,
) -> None:
    rig.read_model.sales_rows = [sales_row(date(2026, 11, 2), gross=100, refunded=500)]

    response = rig.as_admin(SALES, {"from": "2026-11-02", "to": "2026-11-02"})

    assert response.status_code == 500
    for leaked in ("greater_than_equal", "amount", "-400", "pydantic", "input_value"):
        assert leaked not in response.text


def test_an_unknown_product_status_from_the_read_model_is_a_generic_500(rig: Rig) -> None:
    rig.read_model.top_rows = [top_row(1, status="archived")]

    response = rig.as_admin(TOP)

    assert response.status_code == 500
    assert "archived" not in response.text and "input" not in response.text
    assert response.json()["error"]["code"] == "internal_error"


def test_a_negative_amount_from_the_read_model_is_a_generic_500_with_the_header(rig: Rig) -> None:
    rig.read_model.top_rows = [
        TopProductRow(pid(1), "VAL-001", "Reloj", "published", units=3, revenue=-1)
    ]

    response = rig.as_admin(TOP)

    assert response.status_code == 500
    assert "no-store" in response.headers["Cache-Control"]  # el del middleware común (Leader)


def test_a_failure_does_not_poison_the_next_request(rig: Rig) -> None:
    rig.read_model.top_rows = [top_row(1, status="archived")]
    assert rig.as_admin(TOP).status_code == 500
    rig.read_model.top_rows = [top_row(1)]

    assert rig.as_admin(TOP).status_code == 200
    assert rig.as_admin(STATUS).status_code == 200


# --------------------------------------------------------------------------------------------
# Registro: sin datos del resultado
@routes
def test_the_logs_of_a_successful_request_carry_none_of_the_result(
    rig: Rig, path: str, caplog: pytest.LogCaptureFixture
) -> None:
    marker = "MARCA-NOMBRE-SECRETO"
    rig.read_model.top_rows = [
        TopProductRow(pid(9), "SKU-MARCA-9", marker, "published", 4, 98_765_43)
    ]
    rig.read_model.sales_rows = [sales_row(date(2026, 11, 2), gross=98_765_43)]
    caplog.set_level(logging.DEBUG)

    params: dict[str, Any] = {"from": "2026-11-01", "to": "2026-11-05"}
    assert rig.as_admin(path, params).status_code == 200

    logs = valmont_log(caplog)
    assert "GET" in logs  # hay registro de la solicitud, solo sin datos
    for secret in (marker, "SKU-MARCA-9", "98765", str(pid(9)), "Bearer"):
        assert secret not in logs, secret


@routes
def test_the_logs_of_a_rejected_request_carry_neither_the_query_nor_the_token(
    rig: Rig, path: str, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)

    rig.as_admin(path, {"from": "SECRETO-FECHA-MALA"})
    rig.get(path, rig.customer, params={"from": "SECRETO-OTRA-FECHA"})
    rig.get(path)

    logs = valmont_log(caplog)
    assert "SECRETO" not in logs
    assert "Authorization" not in logs and "Bearer" not in logs
