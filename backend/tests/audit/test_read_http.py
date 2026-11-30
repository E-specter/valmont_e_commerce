"""Rutas de lectura del registro (T-225e; UC-AUDIT-03 a 05, AUDIT-R7 a R11, CA-AUDIT-06 a 14) con la
app real contra PostgreSQL: cada solicitud corre en un SAVEPOINT de la transacción de la prueba
(fixture `cshop`, el mismo de Clientes). Autorización (401, 403), contenido exacto, filtros por
fecha de Lima, acción, entidad y actor (`actor_id`, `actor_q` con su tope de 50), orden y
paginación, el actor «Sistema» y el perfil borrado, solo lectura (405) y que `before`, `after`,
nombres y correos no lleguen a los logs. Cada prueba aísla sus filas con un `entity_type` propio.
Datos ficticios."""

import json
import logging
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
from sqlalchemy import text

from tests.audit.audit_read_helpers import (
    ACTOR_KEYS,
    DETAIL_KEYS,
    FILTERS,
    LOG,
    PAGE_KEYS,
    SUMMARY_KEYS,
    add_audit,
    count_all,
    utc,
    word,
)
from tests.identity import customers_helpers as helpers
from tests.identity.customers_helpers import CustomerShop, auth, captured, server_log
from valmont.main import create_app

pytestmark = pytest.mark.integration

cshop = helpers.cshop
MAX_ID = 2**63 - 1


def etype() -> str:
    return f"t{word()}"


def listing(cshop: CustomerShop, user: Any, *params: tuple[str, Any]) -> Any:
    return cshop.client.get(LOG, headers=auth(user), params=list(params))


def page_of(cshop: CustomerShop, admin: Any, *params: tuple[str, Any]) -> dict[str, Any]:
    response = listing(cshop, admin, *params)
    assert response.status_code == 200, response.text
    return response.json()


def ids_of(page: dict[str, Any]) -> list[int]:
    return [item["id"] for item in page["items"]]


def error(response: Any, field: str, status: int = 422) -> dict[str, Any]:
    assert response.status_code == status, response.text
    body = response.json()["error"]
    assert body["code"] == "validation_error"
    details = [d for d in body["details"] if d["loc"][0] == "query" and d["loc"][-1] == field]
    assert details, body
    assert "Traceback" not in response.text
    return details[0]


def parse_utc(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    assert parsed.utcoffset() == timedelta(0), value
    return parsed


# ============================================================================================
# CA-AUDIT-06: listado, contenido, orden, paginación, autorización
def test_the_list_has_the_exact_fields_newest_first_without_bodies(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    old = add_audit(cshop.session, entity_type=kind, occurred_at=utc(1), actor_role="admin")
    new = add_audit(cshop.session, entity_type=kind, occurred_at=utc(9), actor_role="customer")
    mid = add_audit(
        cshop.session,
        entity_type=kind,
        occurred_at=utc(5),
        before={"secreto": "ANTES"},
        after={"secreto": "DESPUES"},
        request_id="req-1",
    )

    page = page_of(cshop, admin, ("entity_type", kind))

    assert set(page) == PAGE_KEYS and (page["total"], page["page"], page["page_size"]) == (3, 1, 20)
    assert ids_of(page) == [new, mid, old]
    assert all(set(item) == SUMMARY_KEYS for item in page["items"])
    first = page["items"][0]
    assert first["action"] == "orders.status_changed" and first["entity_type"] == kind
    assert first["actor_role"] == "customer" and parse_utc(first["occurred_at"]) == utc(9)
    blob = json.dumps(page)
    assert "ANTES" not in blob and "DESPUES" not in blob and "req-1" not in blob


def test_equal_instants_are_ordered_by_id_descending(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    rows = [add_audit(cshop.session, entity_type=kind, occurred_at=utc(3)) for _ in range(5)]

    assert ids_of(page_of(cshop, admin, ("entity_type", kind))) == sorted(rows, reverse=True)


def test_the_list_without_filters_answers_and_carries_no_store(cshop: CustomerShop) -> None:
    response = listing(cshop, cshop.admin())

    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("page_size", 51),
        ("page_size", 0),
        ("page_size", "x"),
        ("page", 0),
        ("page", 1001),
        ("page", -1),
        ("page", "x"),
    ],
)
def test_out_of_range_pagination_is_422(cshop: CustomerShop, name: str, value: object) -> None:
    error(listing(cshop, cshop.admin(), (name, value)), name)


@pytest.mark.parametrize(("name", "value"), [("page_size", 50), ("page_size", 1), ("page", 1000)])
def test_the_edges_of_the_pagination_are_accepted(
    cshop: CustomerShop, name: str, value: int
) -> None:
    assert listing(cshop, cshop.admin(), (name, value)).status_code == 200


def test_a_page_beyond_the_last_is_empty_with_the_real_total(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    for n in range(3):
        add_audit(cshop.session, entity_type=kind, occurred_at=utc(n + 1))

    page = page_of(cshop, admin, ("entity_type", kind), ("page", 2), ("page_size", 3))

    assert page == {"items": [], "total": 3, "page": 2, "page_size": 3}


def test_pages_partition_the_result_without_repeats_or_gaps(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    rows = [add_audit(cshop.session, entity_type=kind, occurred_at=utc(n + 1)) for n in range(5)]

    pages = [
        page_of(cshop, admin, ("entity_type", kind), ("page", n), ("page_size", 2))
        for n in (1, 2, 3)
    ]

    assert [i for p in pages for i in ids_of(p)] == list(reversed(rows))
    assert {p["total"] for p in pages} == {5}


# --------------------------------------------------------------------------------------------
# Autorización en las tres rutas
def routes(entry_id: int) -> list[str]:
    return [LOG, f"{LOG}/{entry_id}", FILTERS]


def test_without_a_token_the_three_routes_are_401(cshop: CustomerShop) -> None:
    entry = add_audit(cshop.session, entity_type=etype())

    for path in routes(entry):
        response = cshop.client.get(path)
        assert response.status_code == 401, path
        assert response.json()["error"]["code"] == "unauthenticated"


@pytest.mark.parametrize("header", ["Bearer", "Bearer not.a.token", "Basic abc"])
def test_a_malformed_authorization_is_401(cshop: CustomerShop, header: str) -> None:
    entry = add_audit(cshop.session, entity_type=etype())

    for path in routes(entry):
        assert cshop.client.get(path, headers={"Authorization": header}).status_code == 401


def test_a_customer_gets_403_on_the_three_routes_and_no_data(cshop: CustomerShop) -> None:
    kind, secret = etype(), word()
    entry = add_audit(cshop.session, entity_type=kind, after={"secreto": secret})
    buyer = cshop.person()

    for path in routes(entry):
        response = cshop.client.get(path, headers=auth(buyer))
        assert response.status_code == 403, path
        assert response.json()["error"]["code"] == "forbidden"
        assert secret not in response.text and kind not in response.text


@pytest.mark.parametrize(
    "claims",
    [{"role": "service_role"}, {"role": "admin"}, {"app_metadata": {"role": "admin"}}],
)
def test_role_claims_in_the_token_never_make_a_customer_an_admin(
    cshop: CustomerShop, claims: dict[str, object]
) -> None:
    entry = add_audit(cshop.session, entity_type=etype())
    buyer = cshop.person()

    for path in routes(entry):
        assert cshop.client.get(path, headers=auth(buyer, **claims)).status_code == 403


def test_a_customer_gets_403_even_with_invalid_filters_and_never_a_validation_message(
    cshop: CustomerShop,
) -> None:
    buyer = cshop.person()

    for params in ([("page_size", 999)], [("actor_q", "ana")], [("occurred_from", "no-es-fecha")]):
        response = listing(cshop, buyer, *params)
        assert response.status_code == 403, params
        assert response.json()["error"]["code"] == "forbidden"


# ============================================================================================
# CA-AUDIT-07: fechas de Lima
def test_the_date_filters_include_the_whole_lima_day_on_both_ends(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    # Lima = UTC-5: el 27 de Lima va de 05:00Z del 27 a 04:59:59.999999Z del 28.
    before_27 = add_audit(
        cshop.session,
        entity_type=kind,
        occurred_at=datetime(2026, 3, 27, 4, 59, 59, 999999, tzinfo=UTC),
    )
    start_27 = add_audit(
        cshop.session, entity_type=kind, occurred_at=datetime(2026, 3, 27, 5, 0, 0, tzinfo=UTC)
    )
    end_27 = add_audit(
        cshop.session, entity_type=kind, occurred_at=datetime(2026, 3, 28, 4, 59, 0, tzinfo=UTC)
    )
    last_27 = add_audit(
        cshop.session,
        entity_type=kind,
        occurred_at=datetime(2026, 3, 28, 4, 59, 59, 999999, tzinfo=UTC),
    )
    start_28 = add_audit(
        cshop.session, entity_type=kind, occurred_at=datetime(2026, 3, 28, 5, 0, 0, tzinfo=UTC)
    )

    day_27 = page_of(
        cshop,
        admin,
        ("entity_type", kind),
        ("occurred_from", "2026-03-27"),
        ("occurred_to", "2026-03-27"),
    )
    day_28 = page_of(
        cshop,
        admin,
        ("entity_type", kind),
        ("occurred_from", "2026-03-28"),
        ("occurred_to", "2026-03-28"),
    )
    only_from = page_of(cshop, admin, ("entity_type", kind), ("occurred_from", "2026-03-28"))
    only_to = page_of(cshop, admin, ("entity_type", kind), ("occurred_to", "2026-03-26"))

    assert set(ids_of(day_27)) == {start_27, end_27, last_27} and day_27["total"] == 3
    assert ids_of(day_28) == [start_28] and day_28["total"] == 1
    assert ids_of(only_from) == [start_28]
    assert ids_of(only_to) == [before_27]


def test_a_range_of_several_days_is_inclusive_and_from_after_to_is_empty(
    cshop: CustomerShop,
) -> None:
    admin, kind = cshop.admin(), etype()
    rows = {
        d: add_audit(cshop.session, entity_type=kind, occurred_at=utc(d)) for d in (10, 11, 12, 13)
    }

    inside = page_of(
        cshop,
        admin,
        ("entity_type", kind),
        ("occurred_from", "2026-03-11"),
        ("occurred_to", "2026-03-12"),
    )
    reversed_range = listing(
        cshop,
        admin,
        ("entity_type", kind),
        ("occurred_from", "2026-03-13"),
        ("occurred_to", "2026-03-10"),
    )

    assert set(ids_of(inside)) == {rows[11], rows[12]}
    assert reversed_range.status_code == 200
    assert reversed_range.json() == {"items": [], "total": 0, "page": 1, "page_size": 20}


@pytest.mark.parametrize("name", ["occurred_from", "occurred_to"])
@pytest.mark.parametrize(
    "value",
    [
        "1999-12-31",
        "2101-01-01",
        "0001-01-01",
        "9999-12-31",
        "2026-13-01",
        "2026-02-30",
        "abc",
        "27/03/2026",
        "2026-3-7",
    ],
)
def test_dates_out_of_range_or_malformed_are_422(
    cshop: CustomerShop, name: str, value: str
) -> None:
    error(listing(cshop, cshop.admin(), (name, value)), name)


@pytest.mark.parametrize("name", ["occurred_from", "occurred_to"])
@pytest.mark.parametrize("value", ["2000-01-01", "2100-12-31"])
def test_the_limits_of_the_date_range_are_accepted(
    cshop: CustomerShop, name: str, value: str
) -> None:
    assert listing(cshop, cshop.admin(), (name, value)).status_code == 200


# ============================================================================================
# CA-AUDIT-08: igualdades
def test_action_and_entity_type_filter_by_exact_value_and_combine_with_and(
    cshop: CustomerShop,
) -> None:
    admin, kind, other = cshop.admin(), etype(), etype()
    paid = add_audit(cshop.session, entity_type=kind, action="orders.status_changed")
    created = add_audit(cshop.session, entity_type=kind, action="orders.created_ok")
    add_audit(cshop.session, entity_type=other, action="orders.status_changed")

    by_action = page_of(cshop, admin, ("entity_type", kind), ("action", "orders.status_changed"))
    by_type = page_of(cshop, admin, ("entity_type", kind))
    prefix = page_of(cshop, admin, ("entity_type", kind), ("action", "orders.status"))
    wrong_case = page_of(cshop, admin, ("entity_type", kind.upper()))

    assert ids_of(by_action) == [paid] and by_action["total"] == 1
    assert set(ids_of(by_type)) == {paid, created} and by_type["total"] == 2
    assert prefix["total"] == 0  # igualdad, no prefijo
    assert wrong_case["total"] == 0  # igualdad, sin distinguir nada más


def test_entity_id_with_entity_type_filters_one_entity(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    target = add_audit(cshop.session, entity_type=kind, entity_id="ent-1")
    again = add_audit(cshop.session, entity_type=kind, entity_id="ent-1", occurred_at=utc(2))
    add_audit(cshop.session, entity_type=kind, entity_id="ent-2")

    page = page_of(cshop, admin, ("entity_type", kind), ("entity_id", "ent-1"))
    partial = page_of(cshop, admin, ("entity_type", kind), ("entity_id", "ent"))

    assert set(ids_of(page)) == {target, again} and page["total"] == 2
    assert partial["total"] == 0


def test_entity_id_without_entity_type_is_422_on_the_query_entity_id(cshop: CustomerShop) -> None:
    detail = error(listing(cshop, cshop.admin(), ("entity_id", "ent-1")), "entity_id")

    assert detail["loc"] == ["query", "entity_id"]


@pytest.mark.parametrize(
    "action",
    [
        "Orders.status_changed",
        "orders",
        "orders.",
        ".status",
        "orders.status-changed",
        "orders.status_changed\n",
        "orders.status changed",
        "or ders.x",
        "orders.status_changed2",
        "'; DROP TABLE app.audit_log; --",
        "a" * 7 + "." + "b" * 75,
    ],
)
def test_an_action_with_the_wrong_form_is_422(cshop: CustomerShop, action: str) -> None:
    error(listing(cshop, cshop.admin(), ("action", action)), "action")


def test_an_action_of_80_characters_is_accepted_and_of_81_is_422(cshop: CustomerShop) -> None:
    admin = cshop.admin()
    ok, long = "a" * 4 + "." + "b" * 75, "a" * 4 + "." + "b" * 76

    assert len(ok) == 80 and listing(cshop, admin, ("action", ok)).status_code == 200
    error(listing(cshop, admin, ("action", long)), "action")


@pytest.mark.parametrize("name", ["entity_type", "entity_id"])
@pytest.mark.parametrize("char", ["\x00", "\x1f", "\x7f", "‮", "​", "⁦"])
def test_control_or_format_characters_in_entity_filters_are_422(
    cshop: CustomerShop, name: str, char: str
) -> None:
    params = [("entity_type", f"order{char}"), ("entity_id", f"x{char}")]
    selected = [p for p in params if p[0] == name]
    if name == "entity_id":
        selected = [("entity_type", "order"), *selected]

    error(listing(cshop, cshop.admin(), *selected), name)


@pytest.mark.parametrize("char", ["\x00", "‮", "​"])
def test_control_or_format_characters_in_action_are_422(cshop: CustomerShop, char: str) -> None:
    error(listing(cshop, cshop.admin(), ("action", f"orders.status{char}")), "action")


def test_entity_filters_have_length_limits_60_and_120(cshop: CustomerShop) -> None:
    admin = cshop.admin()

    assert listing(cshop, admin, ("entity_type", "e" * 60)).status_code == 200
    error(listing(cshop, admin, ("entity_type", "e" * 61)), "entity_type")
    assert listing(cshop, admin, ("entity_type", "e"), ("entity_id", "i" * 120)).status_code == 200
    error(listing(cshop, admin, ("entity_type", "e"), ("entity_id", "i" * 121)), "entity_id")


def test_every_filter_combines_with_and_and_total_counts_the_filtered_set(
    cshop: CustomerShop,
) -> None:
    admin, kind = cshop.admin(), etype()
    actor = cshop.person(full_name="Ana")
    hit = add_audit(
        cshop.session,
        entity_type=kind,
        entity_id="e1",
        action="orders.status_changed",
        actor_id=actor,
        occurred_at=utc(10),
    )
    add_audit(
        cshop.session,
        entity_type=kind,
        entity_id="e1",
        action="orders.status_changed",
        actor_id=cshop.person(),
        occurred_at=utc(10),
    )
    add_audit(
        cshop.session,
        entity_type=kind,
        entity_id="e2",
        action="orders.status_changed",
        actor_id=actor,
        occurred_at=utc(10),
    )
    add_audit(
        cshop.session,
        entity_type=kind,
        entity_id="e1",
        action="orders.created_ok",
        actor_id=actor,
        occurred_at=utc(10),
    )
    add_audit(
        cshop.session,
        entity_type=kind,
        entity_id="e1",
        action="orders.status_changed",
        actor_id=actor,
        occurred_at=utc(20),
    )

    page = page_of(
        cshop,
        admin,
        ("entity_type", kind),
        ("entity_id", "e1"),
        ("action", "orders.status_changed"),
        ("actor_id", str(actor)),
        ("occurred_from", "2026-03-10"),
        ("occurred_to", "2026-03-10"),
    )

    assert ids_of(page) == [hit] and page["total"] == 1


@pytest.mark.parametrize(
    "value",
    ["' OR '1'='1", "x'; DELETE FROM app.audit_log; --", "%", "_", "\\", "orders%"],
)
def test_text_filters_are_compared_by_equality_not_as_patterns(
    cshop: CustomerShop, value: str
) -> None:
    admin, kind = cshop.admin(), etype()
    add_audit(cshop.session, entity_type=kind, entity_id="ent-1")
    before = count_all(cshop.session)

    page = page_of(cshop, admin, ("entity_type", value))
    by_id = page_of(cshop, admin, ("entity_type", kind), ("entity_id", value))

    assert page["total"] == 0 and by_id["total"] == 0
    assert count_all(cshop.session) == before


# ============================================================================================
# CA-AUDIT-09: actor
def test_actor_id_returns_only_the_entries_of_that_actor(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    ana, luis = cshop.person(full_name="Ana"), cshop.person(full_name="Luis")
    mine = add_audit(cshop.session, entity_type=kind, actor_id=ana)
    add_audit(cshop.session, entity_type=kind, actor_id=luis)
    add_audit(cshop.session, entity_type=kind, actor_id=None)

    page = page_of(cshop, admin, ("actor_id", str(ana)), ("entity_type", kind))
    unknown = page_of(cshop, admin, ("actor_id", str(uuid4())))

    assert ids_of(page) == [mine] and page["total"] == 1
    assert unknown["total"] == 0 and unknown["items"] == []


def test_actor_id_that_is_not_a_uuid_is_422(cshop: CustomerShop) -> None:
    for bad in ("abc", "123", "' OR 1=1"):
        error(listing(cshop, cshop.admin(), ("actor_id", bad)), "actor_id")


def test_actor_q_finds_actors_by_name_without_accents_or_case_and_by_email_fragment(
    cshop: CustomerShop,
) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    jose = cshop.person(full_name=f"{label} José Pérez")
    by_mail = cshop.person(full_name="Zoe", email=f"Ventas.{label}@Example.COM")
    other = cshop.person(full_name=f"{word()} Marta")
    rows = {
        user: add_audit(cshop.session, entity_type=kind, actor_id=user, occurred_at=utc(n + 1))
        for n, user in enumerate((jose, by_mail, other))
    }

    by_name = page_of(
        cshop, admin, ("actor_q", f"{label.upper()} JOSE PEREZ"), ("entity_type", kind)
    )
    by_fragment = page_of(cshop, admin, ("actor_q", f"VENTAS.{label}"), ("entity_type", kind))
    both = page_of(cshop, admin, ("actor_q", label), ("entity_type", kind))

    assert ids_of(by_name) == [rows[jose]] and by_name["total"] == 1
    assert ids_of(by_fragment) == [rows[by_mail]]
    assert set(ids_of(both)) == {rows[jose], rows[by_mail]} and both["total"] == 2
    assert rows[other] not in ids_of(both)


def test_actor_q_matches_admins_and_customers_alike(cshop: CustomerShop) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    boss, buyer = cshop.admin(full_name=f"{label} Jefa"), cshop.person(full_name=f"{label} Ana")
    for user in (boss, buyer):
        add_audit(cshop.session, entity_type=kind, actor_id=user)

    assert page_of(cshop, admin, ("actor_q", label), ("entity_type", kind))["total"] == 2


def test_actor_q_without_matches_gives_total_zero_and_never_the_unfiltered_log(
    cshop: CustomerShop,
) -> None:
    admin, kind = cshop.admin(), etype()
    add_audit(cshop.session, entity_type=kind, actor_id=cshop.person(full_name="Ana"))
    add_audit(cshop.session, entity_type=kind, actor_id=None)

    page = page_of(cshop, admin, ("actor_q", word()), ("entity_type", kind))

    assert page == {"items": [], "total": 0, "page": 1, "page_size": 20}


def test_actor_q_does_not_match_system_entries(cshop: CustomerShop) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    cshop.person(full_name=f"{label} Ana")
    system = add_audit(cshop.session, entity_type=kind, actor_id=None)

    assert system not in ids_of(page_of(cshop, admin, ("actor_q", label), ("entity_type", kind)))


def test_more_than_50_matching_profiles_is_422_too_many_matches_and_exactly_50_is_fine(
    cshop: CustomerShop,
) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    people = [cshop.person(full_name=f"{label} {n}") for n in range(50)]
    add_audit(cshop.session, entity_type=kind, actor_id=people[0])

    fifty = listing(cshop, admin, ("actor_q", label), ("entity_type", kind))
    cshop.person(full_name=f"{label} extra")
    fifty_one = listing(cshop, admin, ("actor_q", label), ("entity_type", kind))

    assert fifty.status_code == 200 and fifty.json()["total"] == 1
    detail = error(fifty_one, "actor_q")
    assert detail["type"] == "too_many_matches" and detail["loc"] == ["query", "actor_q"]
    assert "Afina la búsqueda del actor" in detail["msg"]


def test_actor_id_and_actor_q_are_intersected(cshop: CustomerShop) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    ana, luis = cshop.person(full_name=f"{label} Ana"), cshop.person(full_name=f"{label} Luis")
    outsider = cshop.person(full_name="Otra persona")
    rows = {
        u: add_audit(cshop.session, entity_type=kind, actor_id=u) for u in (ana, luis, outsider)
    }

    both = page_of(cshop, admin, ("actor_id", str(ana)), ("actor_q", label), ("entity_type", kind))
    disjoint = page_of(
        cshop, admin, ("actor_id", str(outsider)), ("actor_q", label), ("entity_type", kind)
    )

    assert ids_of(both) == [rows[ana]] and both["total"] == 1
    assert disjoint["total"] == 0 and disjoint["items"] == []


def test_actor_q_with_unsafe_characters_or_over_100_characters_is_422(cshop: CustomerShop) -> None:
    admin = cshop.admin()

    for char in ("\x00", "‮", "​", "\x1f"):
        error(listing(cshop, admin, ("actor_q", f"ana{char}")), "actor_q")
    assert listing(cshop, admin, ("actor_q", "a" * 100)).status_code == 200
    error(listing(cshop, admin, ("actor_q", "a" * 101)), "actor_q")


def test_a_blank_actor_q_is_never_a_server_error(cshop: CustomerShop) -> None:
    for blank in ("", " ", "    "):
        assert listing(cshop, cshop.admin(), ("actor_q", blank)).status_code in (200, 422)


@pytest.mark.parametrize("q", ["%", "_", "\\", "' OR '1'='1"])
def test_actor_q_wildcards_and_sql_are_literal(cshop: CustomerShop, q: str) -> None:
    admin, kind = cshop.admin(), etype()
    cshop.person(full_name="Ana", email=f"{word()}@example.com")
    add_audit(cshop.session, entity_type=kind, actor_id=cshop.person(full_name="Luis"))

    response = listing(cshop, admin, ("actor_q", q), ("entity_type", kind))

    assert response.status_code == 200 and response.json()["total"] == 0


# ============================================================================================
# CA-AUDIT-10: el actor de cada fila
def test_the_actor_is_null_for_the_system_and_resolved_for_existing_profiles(
    cshop: CustomerShop,
) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    laura = cshop.admin(full_name=f"Laura {label}", email=f"laura.{label}@valmont.pe")
    anonymous = cshop.person(full_name=None, email=None)
    system = add_audit(cshop.session, entity_type=kind, occurred_at=utc(1))
    named = add_audit(
        cshop.session, entity_type=kind, actor_id=laura, actor_role="admin", occurred_at=utc(2)
    )
    bare = add_audit(
        cshop.session,
        entity_type=kind,
        actor_id=anonymous,
        actor_role="customer",
        occurred_at=utc(3),
    )

    items = {i["id"]: i for i in page_of(cshop, admin, ("entity_type", kind))["items"]}

    assert items[system]["actor"] is None and items[system]["actor_role"] is None
    assert set(items[named]["actor"]) == ACTOR_KEYS
    assert items[named]["actor"] == {
        "id": str(laura),
        "name": f"Laura {label}",
        "email": f"laura.{label}@valmont.pe",
    }
    assert items[bare]["actor"] == {"id": str(anonymous), "name": None, "email": None}


def test_a_deleted_profile_keeps_the_row_with_the_id_and_the_stored_role(
    cshop: CustomerShop,
) -> None:
    admin, kind = cshop.admin(), etype()
    gone = cshop.person(full_name="Se fue", email=f"{word()}@example.com")
    entry = add_audit(cshop.session, entity_type=kind, actor_id=gone, actor_role="customer")
    never_existed = uuid4()
    orphan = add_audit(cshop.session, entity_type=kind, actor_id=never_existed, actor_role="admin")
    cshop.session.execute(text("DELETE FROM auth.users WHERE id = :u"), {"u": gone})  # cascada

    items = {i["id"]: i for i in page_of(cshop, admin, ("entity_type", kind))["items"]}

    assert items[entry]["actor"] == {"id": str(gone), "name": None, "email": None}
    assert items[entry]["actor_role"] == "customer"
    assert items[orphan]["actor"] == {"id": str(never_existed), "name": None, "email": None}
    assert cshop.get(admin, f"{LOG}/{entry}").json()["actor"]["name"] is None


def test_actor_role_is_the_stored_one_not_the_current_one(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    promoted = cshop.admin(full_name="Ahora admin")
    entry = add_audit(cshop.session, entity_type=kind, actor_id=promoted, actor_role="customer")

    item = page_of(cshop, admin, ("entity_type", kind))["items"][0]

    assert item["id"] == entry and item["actor_role"] == "customer"


def test_the_whole_page_resolves_its_actors_with_one_query_to_the_directory(
    cshop: CustomerShop,
) -> None:
    admin, kind = cshop.admin(), etype()
    people = [
        cshop.person(full_name=f"Ana {n}", email=f"a{n}.{word()}@example.com") for n in range(5)
    ]
    for n in range(12):
        add_audit(cshop.session, entity_type=kind, actor_id=people[n % 5], occurred_at=utc(1 + n))

    with captured(cshop.session) as statements:
        page = page_of(cshop, admin, ("entity_type", kind), ("page_size", 50))

    assert len(page["items"]) == 12 and all(i["actor"]["name"] for i in page["items"])
    selects = [s for s in statements if s.lstrip().upper().startswith("SELECT")]
    directory = [s for s in selects if "app.profiles" in s or "auth_emails" in s]
    assert len(directory) == 1
    assert len(selects) == 3  # recuento, página y actores (los SAVEPOINT del fixture no cuentan)


# ============================================================================================
# CA-AUDIT-11: detalle
def test_the_detail_returns_request_id_before_and_after_exactly_as_inserted(
    cshop: CustomerShop,
) -> None:
    admin, kind = cshop.admin(), etype()
    actor = cshop.admin(full_name="Laura", email="laura@valmont.pe")
    before = {"a": {"b": [1, {"c": None}], "d": None}, "e": "texto ñ", "f": False}
    after = {"x": True, "y": 1.5, "z": [], "w": {}, "n": None}
    entry = add_audit(
        cshop.session,
        entity_type=kind,
        actor_id=actor,
        actor_role="admin",
        request_id="b1f0-req",
        before=before,
        after=after,
        occurred_at=utc(4),
    )

    response = cshop.get(admin, f"{LOG}/{entry}")

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == DETAIL_KEYS
    assert body["id"] == entry and body["request_id"] == "b1f0-req"
    assert body["before"] == before and body["after"] == after
    assert body["actor"] == {"id": str(actor), "name": "Laura", "email": "laura@valmont.pe"}
    assert body["actor_role"] == "admin" and parse_utc(body["occurred_at"]) == utc(4)
    assert "no-store" in response.headers["cache-control"]


def test_missing_before_or_after_and_request_id_are_null(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    created = add_audit(cshop.session, entity_type=kind, after={"price": 1})
    removed = add_audit(cshop.session, entity_type=kind, before={"price": 1}, after=None)

    only_after = cshop.get(admin, f"{LOG}/{created}").json()
    only_before = cshop.get(admin, f"{LOG}/{removed}").json()

    assert (only_after["before"], only_after["after"], only_after["request_id"]) == (
        None,
        {"price": 1},
        None,
    )
    assert (only_before["before"], only_before["after"]) == ({"price": 1}, None)
    assert only_after["actor"] is None  # Sistema


def test_an_unknown_entry_is_404_not_found(cshop: CustomerShop) -> None:
    response = cshop.get(cshop.admin(), f"{LOG}/{MAX_ID}")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize(
    "bad", ["0", "-1", "abc", "1.5", "9223372036854775808", str(2**64), "1e3", "%20"]
)
def test_an_entry_id_that_is_not_an_integer_from_1_to_2_pow_63_minus_1_is_422(
    cshop: CustomerShop, bad: str
) -> None:
    response = cshop.get(cshop.admin(), f"{LOG}/{bad}")

    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "validation_error"


def test_the_highest_valid_entry_id_is_a_404_not_an_error(cshop: CustomerShop) -> None:
    assert cshop.get(cshop.admin(), f"{LOG}/1").status_code in (200, 404)
    assert cshop.get(cshop.admin(), f"{LOG}/{MAX_ID}").status_code == 404


# ============================================================================================
# CA-AUDIT-12: filtros
def test_filters_lists_the_distinct_actions_and_entity_types_sorted(cshop: CustomerShop) -> None:
    admin = cshop.admin()
    action_a, action_b = f"zz.{word()}", f"zz.{word()}"
    type_a, type_b = f"zz{word()}", f"zz{word()}"
    add_audit(cshop.session, entity_type=type_b, action=action_b)
    add_audit(cshop.session, entity_type=type_a, action=action_a)
    add_audit(cshop.session, entity_type=type_a, action=action_a)  # repetido: una sola vez

    response = cshop.get(admin, FILTERS)

    assert response.status_code == 200 and "no-store" in response.headers["cache-control"]
    body = response.json()
    assert set(body) == {"actions", "entity_types"}
    assert {action_a, action_b} <= set(body["actions"]) and {type_a, type_b} <= set(
        body["entity_types"]
    )
    for values in body.values():
        assert values == sorted(values) and len(values) == len(set(values))


def test_filters_returns_at_most_200_of_each(cshop: CustomerShop) -> None:
    admin = cshop.admin()
    for n in range(205):
        add_audit(cshop.session, entity_type=f"lim{word()}{n}", action=f"lim.{word()}")

    body = cshop.get(admin, FILTERS).json()

    assert len(body["actions"]) == 200 and len(body["entity_types"]) == 200


def test_filters_is_not_captured_by_the_entry_id_route(cshop: CustomerShop) -> None:
    response = cshop.get(cshop.admin(), FILTERS)

    assert response.status_code == 200 and "items" not in response.json()


# ============================================================================================
# CA-AUDIT-13: solo lectura
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_there_is_no_write_route_under_audit(cshop: CustomerShop, method: str) -> None:
    admin, kind = cshop.admin(), etype()
    entry = add_audit(cshop.session, entity_type=kind)
    before = count_all(cshop.session)

    for path in (LOG, f"{LOG}/{entry}", FILTERS):
        response = cshop.client.request(method, path, headers=auth(admin), json={"action": "x.y"})
        assert response.status_code == 405, (method, path)
        assert response.json()["error"]["code"] == "method_not_allowed"
    for path in ("/api/v1/audit", f"{LOG}/{entry}/x"):  # rutas que no existen
        response = cshop.client.request(method, path, headers=auth(admin), json={})
        assert response.status_code in (404, 405), (method, path)
    assert count_all(cshop.session) == before


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_the_write_verbs_never_succeed_without_a_token_either(
    cshop: CustomerShop, method: str
) -> None:
    entry = add_audit(cshop.session, entity_type=etype())

    for path in (LOG, f"{LOG}/{entry}", FILTERS):
        assert cshop.client.request(method, path).status_code in (401, 403, 405)


def test_reading_the_log_creates_no_entries(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    entry = add_audit(cshop.session, entity_type=kind, actor_id=cshop.person(full_name="Ana"))
    before = count_all(cshop.session)

    listing(cshop, admin, ("entity_type", kind), ("actor_q", "ana"))
    cshop.get(admin, f"{LOG}/{entry}")
    cshop.get(admin, FILTERS)
    cshop.get(admin, f"{LOG}/{MAX_ID}")  # 404
    listing(cshop, admin, ("page", 0))  # 422
    listing(cshop, cshop.person())  # 403
    cshop.client.get(LOG)  # 401

    assert count_all(cshop.session) == before


def test_the_stored_entry_is_unchanged_after_being_read(cshop: CustomerShop) -> None:
    admin, kind = cshop.admin(), etype()
    entry = add_audit(
        cshop.session, entity_type=kind, before={"a": 1}, after={"a": 2}, request_id="r1"
    )
    snapshot = text("SELECT * FROM app.audit_log WHERE id = :id")
    before = tuple(cshop.session.execute(snapshot, {"id": entry}).one())

    cshop.get(admin, f"{LOG}/{entry}")
    page_of(cshop, admin, ("entity_type", kind))

    assert tuple(cshop.session.execute(snapshot, {"id": entry}).one()) == before


# ============================================================================================
# CA-AUDIT-14: privacidad y OpenAPI
def test_no_log_carries_before_after_names_or_emails_of_a_read(
    cshop: CustomerShop, caplog: pytest.LogCaptureFixture
) -> None:
    admin, kind, label = cshop.admin(), etype(), word()
    actor = cshop.person(full_name=f"Laura {label}", email=f"laura.{label}@valmont.pe")
    secret_before, secret_after = f"ANTES-{label}", f"DESPUES-{label}"
    entry = add_audit(
        cshop.session,
        entity_type=kind,
        actor_id=actor,
        before={"k": secret_before},
        after={"k": secret_after},
    )
    caplog.set_level(logging.DEBUG)

    responses = [
        listing(cshop, admin, ("entity_type", kind)),
        listing(cshop, admin, ("actor_q", f"laura {label}")),
        cshop.get(admin, f"{LOG}/{entry}"),
        cshop.get(admin, FILTERS),
        cshop.get(admin, f"{LOG}/{MAX_ID}"),
        listing(cshop, admin, ("actor_q", f"laura {label}\x00")),
        listing(cshop, admin, ("occurred_from", "2026-13-45")),
    ]

    assert [r.status_code for r in responses] == [200, 200, 200, 200, 404, 422, 422]
    log = server_log(caplog)
    for secret in (
        secret_before,
        secret_after,
        f"Laura {label}",
        f"laura.{label}@valmont.pe",
        label,
    ):
        assert secret not in log, secret
    for response in responses[4:]:
        assert secret_after not in response.text and f"Laura {label}" not in response.text


def test_an_unexpected_error_is_a_generic_500_without_bodies_in_the_log(
    cshop: CustomerShop, caplog: pytest.LogCaptureFixture
) -> None:
    from valmont.modules.audit.adapters import admin_http

    admin, kind, label = cshop.admin(), etype(), word()
    add_audit(cshop.session, entity_type=kind, after={"k": f"DESPUES-{label}"})

    class Broken:
        def __call__(self, *args: object) -> None:
            raise RuntimeError("fallo inesperado")

    cshop.app.dependency_overrides[admin_http.get_list_audit_log] = Broken
    caplog.set_level(logging.DEBUG)

    response = listing(cshop, admin, ("entity_type", kind))

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert f"DESPUES-{label}" not in response.text and f"DESPUES-{label}" not in server_log(caplog)


@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    return create_app().openapi()


def test_openapi_declares_the_three_routes_as_get_with_their_errors(spec: dict[str, Any]) -> None:
    paths = spec["paths"]
    listing_op, detail_op, filters_op = (
        paths[LOG]["get"],
        paths[f"{LOG}/{{entry_id}}"]["get"],
        paths[FILTERS]["get"],
    )

    for path in (LOG, f"{LOG}/{{entry_id}}", FILTERS):
        assert set(paths[path]) == {"get"}
    assert set(listing_op["responses"]) >= {"200", "401", "403", "422"}
    assert set(detail_op["responses"]) >= {"200", "401", "403", "404", "422"}
    assert set(filters_op["responses"]) >= {"200", "401", "403"}
    assert "404" not in listing_op["responses"] and "404" not in filters_op["responses"]
    for operation in (listing_op, detail_op, filters_op):
        assert "requestBody" not in operation
        for status in ("401", "403"):
            assert "ErrorOut" in json.dumps(operation["responses"][status])
    assert "ErrorOut" in json.dumps(listing_op["responses"]["422"])
    assert "not_found" in json.dumps(detail_op["responses"]["404"])


def test_openapi_parameters_and_schemas_match_the_contract(spec: dict[str, Any]) -> None:
    operation = spec["paths"][LOG]["get"]
    params = {p["name"]: p for p in operation["parameters"] if p["in"] == "query"}
    schemas = spec["components"]["schemas"]

    assert set(params) == {
        "occurred_from",
        "occurred_to",
        "action",
        "entity_type",
        "entity_id",
        "actor_id",
        "actor_q",
        "page",
        "page_size",
    }
    assert all(not p.get("required", False) for p in params.values())
    dump = {name: json.dumps(p["schema"]) for name, p in params.items()}
    assert '"maxLength": 80' in dump["action"] and '"maxLength": 60' in dump["entity_type"]
    assert '"maxLength": 120' in dump["entity_id"] and '"maxLength": 100' in dump["actor_q"]
    assert '"format": "uuid"' in dump["actor_id"] and '"format": "date"' in dump["occurred_from"]
    assert '"maximum": 1000' in dump["page"] and '"maximum": 50' in dump["page_size"]
    assert '"default": 20' in dump["page_size"]
    assert set(schemas["AuditPageOut"]["properties"]) == PAGE_KEYS
    assert set(schemas["AuditItemOut"]["properties"]) == SUMMARY_KEYS
    assert set(schemas["AuditDetailOut"]["properties"]) == DETAIL_KEYS
    assert set(schemas["AuditFiltersOut"]["properties"]) == {"actions", "entity_types"}
    entry_param = spec["paths"][f"{LOG}/{{entry_id}}"]["get"]["parameters"][0]
    assert (entry_param["name"], entry_param["in"], entry_param["schema"]["type"]) == (
        "entry_id",
        "path",
        "integer",
    )
