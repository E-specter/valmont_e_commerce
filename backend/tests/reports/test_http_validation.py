"""Validación de entrada de `GET /api/v1/reports/*` (T-163; CA-REPORTS-05, SPEC §3, §4 R7, §7, §9,
D-053). Fechas imposibles o de otro formato, años fuera de 2000-2100, rango invertido, 367 días,
`group`/`sort` desconocidos, `limit` 0, 51 o no numérico, inyección y parámetros repetidos → 422
`validation_error` con el formato común, `loc` y `msg` correctos, sin `input` ni eco del valor y
sin tocar el read model; nunca 500. El error es idéntico al de una ruta ordinaria con la misma
definición de parámetros. Datos ficticios."""

import json
from datetime import date
from typing import Annotated, Any

import pytest
from fastapi import Query

from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_http_helpers import (
    NO_STORE,
    REQUEST_ID,
    ROUTE_IDS,
    ROUTES,
    SALES,
    STATUS,
    TOP,
    Rig,
    bearer,
)
from valmont.modules.reports.domain import MAX_DAY, MIN_DAY, ReportGroup, TopSort

rig = helpers.rig
routes = pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
MSG_INVERTED = "La fecha final debe ser igual o posterior a la inicial."
MSG_MAX_RANGE = "El rango máximo es de 366 días."
MSG_YEARS = "Las fechas deben estar entre 2000 y 2100."
GENERIC = "Datos de entrada no válidos."
DETAIL_KEYS = {"loc", "type", "msg"}


def unprocessable(rig: Rig, path: str, params: Any) -> list[dict[str, Any]]:
    """GET como administrador que debe dar 422 en el formato común, sin eco ni lecturas."""
    response = rig.as_admin(path, params)

    assert response.status_code == 422, response.text
    body = response.json()
    assert set(body) == {"error"} and set(body["error"]) == {"code", "message", "details"}
    assert body["error"]["code"] == "validation_error"
    assert body["error"]["message"] == GENERIC
    assert response.headers["Cache-Control"] == NO_STORE
    details = body["error"]["details"]
    assert isinstance(details, list) and details
    for detail in details:
        assert set(detail) <= DETAIL_KEYS and {"loc", "msg"} <= set(detail), detail
    assert '"input"' not in response.text and "Traceback" not in response.text
    assert rig.read_model.calls == 0
    return details


def assert_no_echo(details: list[dict[str, Any]], value: str) -> None:
    """El valor enviado no vuelve en el error (las palabras cortas del mensaje se excluyen)."""
    if len(value) >= 5:
        assert value not in json.dumps(details, ensure_ascii=False)


# --------------------------------------------------------------------------------------------
# Fechas mal formadas o imposibles
BAD_DATES = [
    "2026-02-30",
    "2025-02-29",
    "2026-11-31",
    "2026-13-01",
    "2026-00-10",
    "28/11/2026",
    "2026/11/28",
    "2026-1-5",
    "abc",
    "hoy",
    "２０２６-11-28",
    "0000-00-00",
    "2026-11-28'--",
    "'; DROP TABLE app.orders;--",
    "2026-11-28\x00",
    "9" * 3000,
]


@routes
@pytest.mark.parametrize("name", ["from", "to"])
@pytest.mark.parametrize("value", BAD_DATES)
def test_a_malformed_or_impossible_date_is_422_on_that_parameter(
    rig: Rig, path: str, name: str, value: str
) -> None:
    other = "to" if name == "from" else "from"
    details = unprocessable(rig, path, {name: value, other: "2026-11-10"})

    assert details[0]["loc"] == ["query", name]
    assert_no_echo(details, value)


@routes
@pytest.mark.parametrize(
    "value", ["20261128", "2026-11-28T00:00:00", "2026-11-28T10:30:00", "", "1700000000"]
)
def test_lax_pydantic_date_formats_never_500_and_never_escape_the_range(
    rig: Rig, path: str, value: str
) -> None:
    """Riesgo aceptado (MENOR, Leader): Pydantic admite otros formatos de fecha. Se exige solo que
    sea 422 o un 200 con un período dentro de 2000-2100 y de 366 días como máximo."""
    for params in (
        {"from": value, "to": "2026-11-28"},
        {"from": "2026-11-01", "to": value},
        {"from": value},
        {"to": value},
    ):
        rig.read_model.sales_calls.clear()
        rig.read_model.top_calls.clear()
        rig.read_model.status_calls.clear()
        response = rig.as_admin(path, params)

        assert response.status_code in (200, 422), (params, response.text)
        if response.status_code == 422:
            assert '"input"' not in response.text and rig.read_model.calls == 0
            continue
        body = response.json()
        start, end = date.fromisoformat(body["from"]), date.fromisoformat(body["to"])
        assert date(2000, 1, 1) <= start <= end <= date(2100, 12, 31)
        assert (end - start).days + 1 <= 366
        assert rig.read_model.calls == 1


# --------------------------------------------------------------------------------------------
# Años fuera de 2000-2100
@routes
@pytest.mark.parametrize(
    ("params", "name"),
    [
        ({"from": "1999-12-31", "to": "2000-01-05"}, "from"),
        ({"from": "1999-12-31"}, "from"),
        ({"from": "0001-01-01", "to": "2026-11-28"}, "from"),
        ({"from": "2101-01-01", "to": "2101-01-05"}, "from"),
        ({"from": "2100-12-30", "to": "2101-01-01"}, "to"),
        ({"to": "2101-01-01"}, "to"),
        ({"from": "2026-11-01", "to": "9999-12-31"}, "to"),
        ({"from": "1999-01-01", "to": "2101-01-01"}, "from"),
    ],
)
def test_years_outside_2000_2100_are_422_on_the_offending_parameter(
    rig: Rig, path: str, params: dict[str, str], name: str
) -> None:
    details = unprocessable(rig, path, params)

    assert details[0]["loc"] == ["query", name]


@routes
@pytest.mark.parametrize(
    ("params", "msg"),
    [
        ({"to": "2000-01-10"}, MSG_YEARS),  # `from` por defecto cae en 1999
        ({"from": "2100-12-31"}, MSG_INVERTED),  # `to` por defecto (hoy) es anterior
        ({"from": "2027-01-01"}, MSG_INVERTED),  # un `from` futuro con `to` = hoy
        ({"from": "2025-01-01"}, MSG_MAX_RANGE),  # 697 días hasta hoy
    ],
)
def test_a_default_that_makes_the_range_invalid_is_a_422_not_a_500(
    rig: Rig, path: str, params: dict[str, str], msg: str
) -> None:
    details = unprocessable(rig, path, params)

    assert details[0]["loc"] == ["query", "to"]
    assert details[0]["msg"] == msg


# --------------------------------------------------------------------------------------------
# Rango invertido y máximo de 366 días
@routes
def test_an_inverted_range_is_422_on_to_with_the_spec_message(rig: Rig, path: str) -> None:
    details = unprocessable(rig, path, {"from": "2026-11-28", "to": "2026-11-27"})

    assert details[0] == {"loc": ["query", "to"], "type": "value_error", "msg": MSG_INVERTED}
    assert len(details) == 1


@routes
@pytest.mark.parametrize(
    ("start", "end"),
    [
        ("2026-01-01", "2027-01-02"),  # 367 días
        ("2023-12-31", "2024-12-31"),  # 367 con año bisiesto
        ("2000-01-01", "2001-01-01"),  # 367 (2000 es bisiesto)
        ("2020-01-01", "2021-12-31"),
        ("2000-01-01", "2100-12-31"),
    ],
)
def test_a_range_over_366_days_is_422_on_to_with_the_spec_message(
    rig: Rig, path: str, start: str, end: str
) -> None:
    details = unprocessable(rig, path, {"from": start, "to": end})

    assert details[0] == {"loc": ["query", "to"], "type": "value_error", "msg": MSG_MAX_RANGE}


@routes
@pytest.mark.parametrize(
    ("start", "end"),
    [("2026-01-01", "2027-01-01"), ("2024-01-01", "2024-12-31"), ("2000-01-01", "2000-12-31")],
)
def test_exactly_366_days_is_accepted_and_the_boundary_is_the_only_difference(
    rig: Rig, path: str, start: str, end: str
) -> None:
    assert rig.as_admin(path, {"from": start, "to": end}).status_code == 200
    last = date.fromisoformat(end).toordinal() + 1
    over = date.fromordinal(last).isoformat()

    assert rig.as_admin(path, {"from": start, "to": over}).status_code == 422


# --------------------------------------------------------------------------------------------
# group, sort y limit
INJECTIONS = ["'; DROP TABLE app.orders;--", "day; SELECT pg_sleep(5)", "day' OR '1'='1", "day\x00"]


@pytest.mark.parametrize(
    "value", ["year", "DAY", "Day", "days", "", " day", "week ", "hour", "1", "null", *INJECTIONS]
)
def test_an_unknown_group_is_422_on_group(rig: Rig, value: str) -> None:
    details = unprocessable(rig, SALES, {"group": value})

    assert details[0]["loc"] == ["query", "group"]
    assert_no_echo(details, value)


@pytest.mark.parametrize(
    "value", ["name", "UNITS", "Revenue", "unit", "", "units ", "price", "0", *INJECTIONS]
)
def test_an_unknown_sort_is_422_on_sort(rig: Rig, value: str) -> None:
    details = unprocessable(rig, TOP, {"sort": value})

    assert details[0]["loc"] == ["query", "sort"]
    assert_no_echo(details, value)


@pytest.mark.parametrize(
    "value",
    ["0", "51", "-1", "100", "1.5", "abc", "", "10abc", "99999999999999999999", "NaN", "inf", "1,5"]
    + INJECTIONS,
)
def test_a_limit_outside_1_50_or_not_an_integer_is_422_on_limit(rig: Rig, value: str) -> None:
    details = unprocessable(rig, TOP, {"limit": value})

    assert details[0]["loc"] == ["query", "limit"]
    assert_no_echo(details, value)


@pytest.mark.parametrize("limit", ["1", "50"])
def test_the_limit_extremes_are_accepted(rig: Rig, limit: str) -> None:
    assert rig.as_admin(TOP, {"limit": limit}).status_code == 200


def test_group_sort_and_limit_are_validated_only_on_their_own_route(rig: Rig) -> None:
    assert rig.as_admin(STATUS, {"group": "year", "sort": "x", "limit": "0"}).status_code == 200
    assert rig.as_admin(SALES, {"sort": "x", "limit": "0"}).status_code == 200
    assert rig.as_admin(TOP, {"group": "year"}).status_code == 200


def test_several_invalid_parameters_are_all_reported_each_with_its_loc(rig: Rig) -> None:
    details = unprocessable(
        rig, TOP, {"from": "no-es-fecha", "to": "2026-99-99", "limit": "0", "sort": "zzz"}
    )

    assert {tuple(d["loc"]) for d in details} == {
        ("query", "from"),
        ("query", "to"),
        ("query", "limit"),
        ("query", "sort"),
    }


# --------------------------------------------------------------------------------------------
# El error es idéntico al de cualquier ruta de la API con las mismas definiciones
def add_reference_route(rig: Rig) -> None:
    @rig.app.get("/test/reference")
    def reference(
        date_from: Annotated[date | None, Query(alias="from", ge=MIN_DAY, le=MAX_DAY)] = None,
        date_to: Annotated[date | None, Query(alias="to", ge=MIN_DAY, le=MAX_DAY)] = None,
        group: Annotated[ReportGroup, Query()] = ReportGroup.DAY,
        limit: Annotated[int, Query(ge=1, le=50)] = 10,
        sort: Annotated[TopSort, Query()] = TopSort.UNITS,
    ) -> dict[str, str]:
        return {}


@pytest.mark.parametrize(
    "params",
    [
        {"from": "2026-02-30"},
        {"to": "1999-01-01"},
        {"from": "2101-01-01"},
        {"limit": "0", "sort": "zzz"},
        {"limit": "abc"},
        {"from": "x", "to": "y", "limit": "51"},
    ],
)
def test_the_422_body_is_identical_to_the_one_of_a_plain_route(
    rig: Rig, params: dict[str, str]
) -> None:
    add_reference_route(rig)
    reference = rig.client.get("/test/reference", params=params)

    mine = rig.as_admin(TOP, params)

    assert reference.status_code == mine.status_code == 422
    assert mine.json() == reference.json()


@routes
def test_the_422_keeps_the_request_id_and_nosniff(rig: Rig, path: str) -> None:
    response = rig.as_admin(path, {"from": "basura"}, headers={"X-Request-ID": REQUEST_ID})

    assert response.status_code == 422
    assert response.headers["X-Request-ID"] == REQUEST_ID
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Cache-Control"] == NO_STORE


# --------------------------------------------------------------------------------------------
# Parámetros repetidos: nunca 500, y si responde 200 lo que devuelve es lo que se consultó
REPEATED = [
    [("group", "day"), ("group", "week")],
    [("group", "week"), ("group", "zzz")],
    [("group", "zzz"), ("group", "week")],
    [("from", "2026-11-01"), ("from", "2025-01-01"), ("to", "2026-11-28")],
    [("from", "2025-01-01"), ("from", "2026-11-01"), ("to", "2026-11-28")],
    [("from", "2026-11-01"), ("to", "2026-11-10"), ("to", "2030-01-01")],
    [("from", "2026-11-01"), ("to", "x"), ("to", "2026-11-10")],
]


@pytest.mark.parametrize("query", REPEATED)
def test_repeated_parameters_on_sales_never_500_and_are_never_mixed(
    rig: Rig, query: list[tuple[str, str]]
) -> None:
    response = rig.as_admin(SALES, query)

    assert response.status_code in (200, 422), response.text
    if response.status_code == 200:
        body = response.json()
        [(period, group)] = rig.read_model.sales_calls
        assert (body["from"], body["to"]) == (str(period.date_from), str(period.date_to))
        assert body["group"] == group.value
        assert period.days <= 366
    else:
        assert rig.read_model.calls == 0 and '"input"' not in response.text


REPEATED_TOP = [
    [("limit", "5"), ("limit", "500")],
    [("limit", "500"), ("limit", "5")],
    [("limit", "0"), ("limit", "10")],
    [("sort", "units"), ("sort", "revenue")],
    [("sort", "revenue"), ("sort", "zzz")],
]


@pytest.mark.parametrize("query", REPEATED_TOP)
def test_repeated_limit_and_sort_never_500_and_never_exceed_the_bounds(
    rig: Rig, query: list[tuple[str, str]]
) -> None:
    response = rig.as_admin(TOP, query)

    assert response.status_code in (200, 422), response.text
    if response.status_code == 200:
        [(_, limit, sort)] = rig.read_model.top_calls
        sent = {v for k, v in query if k == "limit"}
        assert 1 <= limit <= 50
        assert not sent or str(limit) in sent
        assert response.json()["sort"] == sort.value
    else:
        assert rig.read_model.calls == 0


# --------------------------------------------------------------------------------------------
# Entradas raras que no son parámetros de la consulta
@routes
def test_a_very_long_unknown_parameter_and_a_non_ascii_name_do_not_break_the_route(
    rig: Rig, path: str
) -> None:
    response = rig.as_admin(path, {"x" * 2000: "y" * 2000, "año": "ñ", "from[]": "2026-11-01"})

    assert response.status_code == 200
    assert rig.read_model.calls == 1


@routes
def test_a_body_sent_with_the_get_is_ignored(rig: Rig, path: str) -> None:
    response = rig.client.request(
        "GET",
        path,
        headers=bearer(rig.admin),
        json={"from": "1900-01-01", "user_id": str(rig.customer)},
    )

    assert response.status_code == 200
    assert response.json()["from"] != "1900-01-01"
