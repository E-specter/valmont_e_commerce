"""Verificación transversal de reports (T-164): R11 (las tres consultas cuadran entre sí) y un
escenario completo por HTTP con la BD real, la app real y sus proveedores reales. Lo que ya cubren
T-161…T-163 no se repite: aquí solo lo que cruza las tres rutas (CA-REPORTS-01…04, 07…13, 16 y
SPEC §9). Pedidos con `created_at` y `paid_at` en el mismo rango, así que R2 (dos relojes
distintos) no desfasa las cuentas y toda diferencia sería un fallo. Datos ficticios."""

import logging
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.orders.orders_db_helpers import insert_delivery_row
from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_db_helpers import seed_order, seed_product, snapshot, utc
from tests.reports.test_http_db import DbRig, money

pytestmark = pytest.mark.integration

MARCH = {"from": "2026-03-01", "to": "2026-03-31"}
WIDE = {"from": "2026-02-28", "to": "2026-04-01"}  # incluye los dos pedidos de los bordes de Lima
SECRETS = ("Zulema Quispe UNICO", "+51999000111", "Calle Secreta 4321", "Barranco Secreto")
PAID_STATUSES = ("pagado", "en_preparacion", "enviado", "listo_para_recojo", "entregado")
DESTRUCTIVE = "'; DROP TABLE app.orders; --"


def seed_march(session: Session) -> dict[str, UUID]:
    """Pedidos de marzo de 2026 en Lima: los 8 estados, un reembolso, un vencido, un producto
    despublicado con ventas, un empate en el top y los 4 bordes de Lima (2 dentro, 2 fuera)."""
    sku = {"A": "VAL-AUR-001", "B": "VAL-BOR-002", "C": "VAL-CIM-003", "D": "VAL-DAL-004"}
    ids = {
        key: seed_product(
            session,
            sku=value,
            name=f"Valmont {value}",
            status="draft" if key == "B" else "published",
        )
        for key, value in sku.items()
    }
    ids["E"] = seed_product(session, sku="VAL-EST-005", name="Valmont Estela")
    a, b, c, d, e = (ids[k] for k in "ABCDE")
    both = utc(2026, 3, 1, 5, 0, 0)  # 00:00:00 de Lima del 1/3: primer instante de marzo
    last = utc(2026, 4, 1, 4, 59, 59)  # 23:59:59 de Lima del 31/3: último instante de marzo
    # --- ventas dentro de marzo ---
    seed_order(session, "pagado", paid_at=both, created_at=both, lines=[(a, 2, 100_000)])
    seed_order(
        session,
        "en_preparacion",
        paid_at=utc(2026, 3, 10, 15),
        lines=[(a, 1, 100_000), (c, 1, 40_000)],
    )
    seed_order(session, "enviado", paid_at=utc(2026, 3, 15, 15), lines=[(b, 3, 20_000)])
    seed_order(session, "listo_para_recojo", paid_at=utc(2026, 3, 20, 15), lines=[(c, 2, 40_000)])
    seed_order(session, "pagado", paid_at=utc(2026, 3, 21, 15), lines=[(d, 3, 40_000)])
    seed_order(
        session, "entregado", paid_at=last, created_at=utc(2026, 4, 1, 4), lines=[(a, 1, 100_000)]
    )
    seed_order(session, "pagado", paid_at=utc(2026, 3, 25, 15), lines=[(e, 1, 500_000)])
    seed_order(
        session, "cancelado", paid_at=utc(2026, 3, 10, 16), lines=[(b, 5, 50_000)], refunded=True
    )
    # --- sin pago ---
    created = utc(2026, 3, 12, 15)
    seed_order(session, "cancelado", created_at=created)
    seed_order(session, "pendiente_pago", created_at=created, expires_at=utc(2099, 1, 1))
    seed_order(session, "pendiente_pago", created_at=created)  # vencido: cuenta como expirado
    seed_order(session, "expirado", created_at=created)
    # --- fuera de marzo por un segundo (creados y pagados fuera) ---
    before = utc(2026, 3, 1, 4, 59, 59)  # 23:59:59 de Lima del 28/2
    after = utc(2026, 4, 1, 5, 0, 0)  # 00:00:00 de Lima del 1/4
    seed_order(session, "pagado", paid_at=before, created_at=before, lines=[(a, 1, 100_000)])
    seed_order(session, "pagado", paid_at=after, created_at=after, lines=[(a, 1, 100_000)])
    return ids


def call(rig: DbRig, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    response = rig.get(path, rig.admin, params or MARCH)
    assert response.status_code == 200, response.text
    return response.json()


def three(rig: DbRig, params: dict[str, Any] | None = None) -> tuple[dict, dict, dict]:
    """Ventas, top (sin recorte) y estados del mismo rango, como tres llamadas independientes."""
    return (
        call(rig, helpers.SALES, params),
        call(rig, helpers.TOP, (params or MARCH) | {"limit": 50}),
        call(rig, helpers.STATUS, params),
    )


def counts(status: dict[str, Any]) -> dict[str, int]:
    return {item["status"]: item["count"] for item in status["items"]}


# --- R11: las tres consultas cuadran en un mismo rango sembrado --------------------------------


def test_sales_orders_equal_the_paid_orders_that_the_status_report_lists(db_rig: DbRig) -> None:
    seed_march(db_rig.session)

    sales, _, status = three(db_rig)

    by_status = counts(status)
    paid_states = sum(by_status[s] for s in PAID_STATUSES)
    refunded = sales["totals"]["refunded_orders"]
    # pedidos de ventas = pagados que siguen en su ciclo + cancelados que se pagaron antes
    assert sales["totals"]["orders"] == paid_states + refunded == 8
    # cancelado = el pagado con reembolso + el cancelado sin pago (que no es una venta)
    assert by_status["cancelado"] == refunded + 1 == 2
    assert status["total"] == sum(by_status.values()) == 12


def test_top_revenue_equals_gross_of_unrefunded_orders_which_is_the_net(db_rig: DbRig) -> None:
    seed_march(db_rig.session)

    sales, top, _ = three(db_rig)

    totals = sales["totals"]
    unrefunded_gross = totals["gross"]["amount"] - totals["refunded"]["amount"]
    assert sum(i["revenue"]["amount"] for i in top["items"]) == unrefunded_gross
    assert unrefunded_gross == totals["net"]["amount"] == 1_200_000
    assert totals["gross"] == money(1_450_000) and totals["refunded"] == money(250_000)
    assert totals["refunded_orders"] == 1


def test_the_totals_match_an_independent_sql_count_of_the_same_rows(db_rig: DbRig) -> None:
    seed_march(db_rig.session)
    sales, top, status = three(db_rig)
    direct = db_rig.session.execute(
        text(
            "SELECT count(*), coalesce(sum(total_amount), 0), coalesce(sum(refunded_amount), 0)"
            " FROM app.orders WHERE paid_at >= '2026-03-01T05:00:00Z'"
            " AND paid_at < '2026-04-01T05:00:00Z'"
        )
    ).one()
    direct_units = db_rig.session.scalar(
        text(
            "SELECT sum(l.quantity) FROM app.order_lines l JOIN app.orders o ON o.id = l.order_id"
            " WHERE o.paid_at >= '2026-03-01T05:00:00Z' AND o.paid_at < '2026-04-01T05:00:00Z'"
            " AND o.refunded_amount IS NULL"
        )
    )
    direct_created = db_rig.session.scalar(
        text(
            "SELECT count(*) FROM app.orders WHERE created_at >= '2026-03-01T05:00:00Z'"
            " AND created_at < '2026-04-01T05:00:00Z'"
        )
    )

    totals = sales["totals"]
    assert (totals["orders"], totals["gross"]["amount"], totals["refunded"]["amount"]) == tuple(
        direct
    )
    assert sum(i["units"] for i in top["items"]) == direct_units == 14
    assert status["total"] == direct_created


@pytest.mark.parametrize("group", ["day", "week", "month"])
def test_every_grouping_gives_the_same_totals_and_the_series_adds_up(
    db_rig: DbRig, group: str
) -> None:
    seed_march(db_rig.session)

    body = call(db_rig, helpers.SALES, MARCH | {"group": group})

    series, totals = body["series"], body["totals"]
    for key in ("orders",):
        assert sum(p[key] for p in series) == totals[key] == 8
    for key in ("gross", "refunded", "net"):
        assert sum(p[key]["amount"] for p in series) == totals[key]["amount"]
    assert all(p["net"]["amount"] == p["gross"]["amount"] - p["refunded"]["amount"] for p in series)
    assert totals["net"]["amount"] == 1_200_000
    expected = {"day": 31, "week": 6, "month": 1}[group]
    assert len(series) == expected
    if group == "week":  # 1/3/2026 es domingo: la primera semana empieza el lunes 23/2 (parcial)
        assert [p["period"] for p in series] == [
            "2026-02-23", "2026-03-02", "2026-03-09", "2026-03-16", "2026-03-23", "2026-03-30",
        ]  # fmt: skip
    if group == "month":
        assert series[0]["period"] == "2026-03-01"


def test_the_four_lima_edges_split_the_sales_one_second_apart(db_rig: DbRig) -> None:
    seed_march(db_rig.session)

    inside = call(db_rig, helpers.SALES, MARCH)
    wide = call(db_rig, helpers.SALES, WIDE)

    days = {p["period"]: p["orders"] for p in wide["series"]}
    assert days["2026-02-28"] == 1 and days["2026-04-01"] == 1  # 04:59:59Z y 05:00:00Z de fuera
    assert days["2026-03-01"] == 1 and days["2026-03-31"] == 1  # 05:00:00Z y 04:59:59Z de dentro
    assert wide["totals"]["orders"] == inside["totals"]["orders"] + 2 == 10
    # y el top y los estados del rango amplio ven los mismos dos pedidos de más
    wide_top = call(db_rig, helpers.TOP, WIDE | {"limit": 50})
    wide_status = call(db_rig, helpers.STATUS, WIDE)
    assert sum(i["units"] for i in wide_top["items"]) == 14 + 2
    assert wide_status["total"] == 12 + 2


def test_the_top_has_the_tie_the_draft_product_and_no_refunded_lines(db_rig: DbRig) -> None:
    ids = seed_march(db_rig.session)

    by_units = call(db_rig, helpers.TOP, MARCH | {"limit": 50})
    by_revenue = call(db_rig, helpers.TOP, MARCH | {"limit": 50, "sort": "revenue"})
    again = call(db_rig, helpers.TOP, MARCH | {"limit": 50})

    # unidades: A 4; C y D empatan en 3 unidades y 120000 (gana el SKU menor); B 3 unidades y 60000
    assert [i["sku"] for i in by_units["items"]] == [
        "VAL-AUR-001", "VAL-CIM-003", "VAL-DAL-004", "VAL-BOR-002", "VAL-EST-005",
    ]  # fmt: skip
    assert [i["rank"] for i in by_units["items"]] == [1, 2, 3, 4, 5]
    # ingresos: E (1 unidad de 500000) pasa a primer puesto
    assert [i["sku"] for i in by_revenue["items"]] == [
        "VAL-EST-005", "VAL-AUR-001", "VAL-CIM-003", "VAL-DAL-004", "VAL-BOR-002",
    ]  # fmt: skip
    assert by_units == again  # determinista
    boreal = next(i for i in by_units["items"] if i["product_id"] == str(ids["B"]))
    # el pedido reembolsado (5 unidades de B) no suma: 3 unidades, no 8; y sigue como draft
    assert (boreal["status"], boreal["units"], boreal["revenue"]) == ("draft", 3, money(60_000))
    assert call(db_rig, helpers.TOP, MARCH | {"limit": 2})["items"] == by_units["items"][:2]


def test_the_status_report_counts_the_overdue_one_as_expired_and_writes_nothing(
    db_rig: DbRig,
) -> None:
    seed_march(db_rig.session)
    before = snapshot(db_rig.session)

    sales, top, status = three(db_rig)

    assert counts(status) == {
        "pendiente_pago": 1, "pagado": 3, "en_preparacion": 1, "enviado": 1,
        "listo_para_recojo": 1, "entregado": 1, "cancelado": 2, "expirado": 2,
    }  # fmt: skip
    assert [i["status"] for i in status["items"]] == [
        "pendiente_pago", "pagado", "en_preparacion", "enviado", "listo_para_recojo",
        "entregado", "cancelado", "expirado",
    ]  # fmt: skip
    # la fila vencida sigue guardada como pendiente_pago (vencimiento perezoso, sin escribir)
    stored = db_rig.session.scalar(
        text("SELECT count(*) FROM app.orders WHERE status = 'pendiente_pago'")
    )
    assert stored == 2
    assert snapshot(db_rig.session) == before  # CA-REPORTS-16: ninguna tabla de `app` cambió
    assert sales and top


# --- seguridad de punta a punta (SPEC §9) -------------------------------------------------------


def seed_with_personal_data(session: Session) -> list[str]:
    """El escenario de marzo con una entrega (nombre, teléfono, dirección) por cada pedido."""
    seed_march(session)
    for order_id in session.scalars(text("SELECT id FROM app.orders")).all():
        insert_delivery_row(
            session,
            order_id,
            recipient_name=SECRETS[0],
            phone=SECRETS[1],
            address_line=SECRETS[2],
            district=SECRETS[3],
        )
    return list(session.scalars(text("SELECT DISTINCT user_id::text FROM app.orders")).all())


def test_no_report_body_header_or_log_carries_personal_data(
    db_rig: DbRig, caplog: pytest.LogCaptureFixture
) -> None:
    users = seed_with_personal_data(db_rig.session)
    caplog.set_level(logging.INFO, logger="valmont")
    responses = [
        db_rig.get(path, db_rig.admin, MARCH | {"limit": 50}) for path in helpers.ROUTES
    ] + [
        db_rig.get(helpers.SALES, db_rig.customer, MARCH),
        db_rig.get(helpers.TOP, None, MARCH),
        db_rig.get(helpers.STATUS, db_rig.admin, {"from": "2026-03-31", "to": "2026-03-01"}),
    ]

    assert [r.status_code for r in responses] == [200, 200, 200, 403, 401, 422]
    haystack = "\n".join(
        [r.text + str(dict(r.headers)) for r in responses]
        + [f"{rec.getMessage()} {rec.__dict__}" for rec in caplog.records]
    ).lower()
    assert users
    for secret in (*SECRETS, *users, str(db_rig.admin), str(db_rig.customer)):
        assert secret.lower() not in haystack, secret
    for response in responses[:3]:
        assert not set(helpers.PERSONAL_KEYS) & set(helpers.walk_keys(response.json()))


def test_every_status_of_every_route_is_private_no_store_without_validators(
    db_rig: DbRig,
) -> None:
    seed_march(db_rig.session)
    for path in helpers.ROUTES:
        responses = {
            200: db_rig.get(path, db_rig.admin, MARCH),
            401: db_rig.get(path, None, MARCH),
            403: db_rig.get(path, db_rig.customer, MARCH),
            422: db_rig.get(path, db_rig.admin, {"from": "2026-03-31", "to": "2026-03-01"}),
        }
        for status, response in responses.items():
            assert response.status_code == status, (path, response.text)
            assert response.headers["Cache-Control"] == helpers.NO_STORE, (path, status)
            for header in ("etag", "last-modified", "expires", "set-cookie", "pragma"):
                assert header not in response.headers, (path, status, header)


@pytest.mark.parametrize("path", helpers.ROUTES, ids=helpers.ROUTE_IDS)
def test_user_identifiers_are_ignored_there_is_no_idor_to_exploit(db_rig: DbRig, path: str) -> None:
    seed_march(db_rig.session)
    owner = db_rig.session.scalar(text("SELECT user_id::text FROM app.orders LIMIT 1"))
    base = db_rig.get(path, db_rig.admin, MARCH)

    for parameter in ("user_id", "customer_id", "user", "owner", "id"):
        # el administrador ve lo mismo: el parámetro no filtra ni cambia la consulta
        assert db_rig.get(path, db_rig.admin, MARCH | {parameter: owner}).json() == base.json()
        # y un cliente sigue en 403 aunque se ponga como dueño de los pedidos o del administrador
        for target in (owner, str(db_rig.admin), str(db_rig.customer)):
            denied = db_rig.get(path, db_rig.customer, MARCH | {parameter: target})
            assert denied.status_code == 403
            assert not {"series", "items", "totals"} & set(helpers.walk_keys(denied.json()))


@pytest.mark.parametrize(
    "extra",
    [
        {"group": f"day{DESTRUCTIVE}"},
        {"group": "day' OR '1'='1"},
        {"group": "month); DELETE FROM app.orders; --"},
        {"from": f"2026-03-01{DESTRUCTIVE}"},
        {"to": "2026-03-31' OR '1'='1"},
    ],
)
def test_hostile_sales_parameters_are_422_without_echo_and_the_tables_survive(
    db_rig: DbRig, extra: dict[str, str]
) -> None:
    seed_march(db_rig.session)
    before = snapshot(db_rig.session)

    response = db_rig.get(helpers.SALES, db_rig.admin, MARCH | extra)

    assert response.status_code == 422 and response.json()["error"]["code"] == "validation_error"
    for fragment in ("DROP", "DELETE", "OR '1'", "app.orders", "Traceback", "psycopg", "SELECT"):
        assert fragment not in response.text, fragment
    assert snapshot(db_rig.session) == before
    assert call(db_rig, helpers.SALES)["totals"]["orders"] == 8  # la tabla sigue y responde


@pytest.mark.parametrize(
    "extra",
    [
        {"sort": "units; DROP TABLE app.orders"},
        {"sort": "revenue DESC, (SELECT pg_sleep(5))"},
        {"limit": "1; DROP TABLE app.orders"},
        {"limit": "0"},
        {"limit": "51"},
        {"limit": "-1"},
    ],
)
def test_hostile_top_parameters_are_422_without_echo_and_the_tables_survive(
    db_rig: DbRig, extra: dict[str, str]
) -> None:
    seed_march(db_rig.session)
    before = snapshot(db_rig.session)

    response = db_rig.get(helpers.TOP, db_rig.admin, MARCH | extra)

    assert response.status_code == 422
    for fragment in ("DROP", "pg_sleep", "app.orders", "Traceback", "psycopg"):
        assert fragment not in response.text, fragment
    assert snapshot(db_rig.session) == before
    assert call(db_rig, helpers.TOP)["items"]
