"""Rutas de Clientes del backoffice (T-225b; UC-IDENTITY-09 y 10, IDENTITY-R15 a R20,
CA-IDENTITY-24 a 30) con la app real contra PostgreSQL: cada solicitud corre en un SAVEPOINT de la
transacción de la prueba (fixture `cshop`). Cubre autorización (401 y 403), contenido exacto de las
respuestas, filtros, auditoría de la apertura (misma transacción) y que ningún dato personal llegue
a los logs, la auditoría ni los errores. Datos ficticios; cada prueba aísla sus filas con una
etiqueta de letras en el nombre o el correo."""

import json
import logging
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import pytest

from tests.identity import customers_helpers as helpers
from tests.identity.customers_helpers import (
    CUSTOMERS,
    DETAIL_KEYS,
    LIST_KEYS,
    PAGE_KEYS,
    CustomerShop,
    auth,
    error_422,
    ids_of,
    letters,
    server_log,
)
from tests.orders.orders_read_helpers import make_order
from valmont.main import create_app
from valmont.modules.audit.adapters.http import get_audit_recorder
from valmont.modules.audit.adapters.persistence import SqlAuditRecorder

pytestmark = pytest.mark.integration

cshop = helpers.cshop


def at(day: int, hour: int = 12) -> datetime:
    return datetime(2026, 3, day, hour, tzinfo=UTC)


def parse_utc(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    assert parsed.utcoffset() == timedelta(0), value
    return parsed


# ============================================================================================
# CA-IDENTITY-24 / R15 / R16: listado
def test_the_admin_lists_every_profile_admins_included_newest_first(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    old = cshop.person(full_name=f"Ana {label}", email=f"old.{label}@example.com", created_at=at(1))
    boss = cshop.admin(
        full_name=f"Jefa {label} Ana", email=f"boss.{label}@example.com", created_at=at(5)
    )
    new = cshop.person(
        full_name=f"Luis {label} Ana", email=f"new.{label}@example.com", created_at=at(9)
    )

    page = cshop.page(admin, ("q", label))

    assert set(page) == PAGE_KEYS
    assert ids_of(page) == [str(new), str(boss), str(old)]
    assert (page["total"], page["page"], page["page_size"]) == (3, 1, 20)
    by_id = {item["user_id"]: item for item in page["items"]}
    assert all(set(item) == LIST_KEYS for item in page["items"])
    assert by_id[str(boss)]["role"] == "admin" and by_id[str(old)]["role"] == "customer"
    assert by_id[str(old)]["full_name"] == f"Ana {label}"
    assert by_id[str(old)]["email"] == f"old.{label}@example.com"
    assert parse_utc(by_id[str(old)]["created_at"]) == at(1)


def test_profiles_created_at_the_same_instant_are_ordered_by_user_id_descending(
    cshop: CustomerShop,
) -> None:
    admin, label = cshop.admin(), letters()
    users = [cshop.person(full_name=f"Ana {label}", created_at=at(3)) for _ in range(5)]

    page = cshop.page(admin, ("q", label))

    assert ids_of(page) == sorted((str(u) for u in users), reverse=True)


def test_the_list_responds_with_no_store(cshop: CustomerShop) -> None:
    response = cshop.listing(cshop.admin())

    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]


def test_order_count_counts_the_orders_of_the_customer_in_any_status(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    buyer = cshop.person(full_name=f"Ana {label}", created_at=at(2))
    other = cshop.person(full_name=f"Luis {label}", created_at=at(1))
    for status in ("pagado", "cancelado", "pendiente_pago"):
        make_order(cshop.session, buyer, status=status, minutes_ago=10)
    make_order(cshop.session, other, status="entregado")

    items = {i["user_id"]: i for i in cshop.page(admin, ("q", label))["items"]}

    assert items[str(buyer)]["order_count"] == 3
    assert items[str(other)]["order_count"] == 1


def test_a_customer_without_orders_has_order_count_zero(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    cshop.person(full_name=f"Ana {label}")

    assert cshop.page(admin, ("q", label))["items"][0]["order_count"] == 0


def test_without_a_token_both_routes_are_401(cshop: CustomerShop) -> None:
    target = cshop.person()

    for response in (cshop.listing(None), cshop.detail(None, target)):
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "unauthenticated"


@pytest.mark.parametrize("header", ["Bearer", "Bearer not.a.token", "Basic abc", "token"])
def test_a_malformed_authorization_is_401(cshop: CustomerShop, header: str) -> None:
    target = cshop.person()

    for path in (CUSTOMERS, f"{CUSTOMERS}/{target}"):
        assert cshop.client.get(path, headers={"Authorization": header}).status_code == 401


def test_a_customer_gets_403_on_both_routes_and_sees_nobody(cshop: CustomerShop) -> None:
    buyer, other = cshop.person(full_name="Ana"), cshop.person(full_name="Luis")

    for response in (
        cshop.listing(buyer),
        cshop.detail(buyer, other),
        cshop.detail(buyer, buyer),  # ni siquiera su propio detalle: no es una ruta de cliente
    ):
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "forbidden"
        assert "Luis" not in response.text and "Ana" not in response.text


@pytest.mark.parametrize(
    "claims",
    [
        {"role": "service_role"},
        {"role": "admin"},
        {"app_metadata": {"role": "admin"}},
        {"user_metadata": {"role": "admin"}},
    ],
)
def test_role_claims_in_the_token_never_make_a_customer_an_admin(
    cshop: CustomerShop, claims: dict[str, object]
) -> None:
    buyer = cshop.person()
    target = cshop.person()

    for path in (CUSTOMERS, f"{CUSTOMERS}/{target}"):
        response = cshop.client.get(path, headers=auth(buyer, **claims))
        assert response.status_code == 403, claims


def test_a_403_on_the_detail_leaves_no_audit_entry(
    cshop: CustomerShop,
) -> None:
    buyer, target = cshop.person(), cshop.person()
    before = len(cshop.audit_rows())

    cshop.detail(buyer, target)

    assert len(cshop.audit_rows()) == before  # un 403 no deja fila


# --------------------------------------------------------------------------------------------
# CA-IDENTITY-25 / R16: paginación y rol
@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("page_size", 51),
        ("page_size", 0),
        ("page_size", -1),
        ("page_size", "abc"),
        ("page", 0),
        ("page", 1001),
        ("page", -3),
        ("page", "x"),
        ("role", "otro"),
        ("role", "ADMIN"),
        ("role", "customer; DROP TABLE app.profiles"),
    ],
)
def test_out_of_range_pagination_and_unknown_roles_are_422(
    cshop: CustomerShop, name: str, value: object
) -> None:
    error_422(cshop.listing(cshop.admin(), (name, value)), name)


@pytest.mark.parametrize(("name", "value"), [("page_size", 50), ("page_size", 1), ("page", 1000)])
def test_the_edges_of_the_pagination_are_accepted(
    cshop: CustomerShop, name: str, value: int
) -> None:
    response = cshop.listing(cshop.admin(), (name, value))

    assert response.status_code == 200, response.text


def test_a_page_beyond_the_last_is_empty_with_the_real_total(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    for n in range(3):
        cshop.person(full_name=f"Ana {label}", created_at=at(n + 1))

    page = cshop.page(admin, ("q", label), ("page", 2), ("page_size", 3))
    far = cshop.page(admin, ("q", label), ("page", 1000))

    assert page == {"items": [], "total": 3, "page": 2, "page_size": 3}
    assert far["items"] == [] and far["total"] == 3


def test_pages_partition_the_result_without_repeats_or_gaps(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    users = [cshop.person(full_name=f"Ana {label}", created_at=at(n + 1)) for n in range(5)]
    expected = [str(u) for u in reversed(users)]

    first = cshop.page(admin, ("q", label), ("page", 1), ("page_size", 2))
    second = cshop.page(admin, ("q", label), ("page", 2), ("page_size", 2))
    third = cshop.page(admin, ("q", label), ("page", 3), ("page_size", 2))

    assert ids_of(first) + ids_of(second) + ids_of(third) == expected
    assert first["total"] == second["total"] == third["total"] == 5


def test_the_filter_role_admin_returns_only_administrators(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    boss = cshop.admin(full_name=f"Jefa {label}")
    cshop.person(full_name=f"Ana {label}")

    page = cshop.page(admin, ("q", label), ("role", "admin"))
    customers = cshop.page(admin, ("q", label), ("role", "customer"))

    assert ids_of(page) == [str(boss)] and page["total"] == 1
    assert customers["total"] == 1 and customers["items"][0]["role"] == "customer"


# --------------------------------------------------------------------------------------------
# CA-IDENTITY-26 / R17: búsqueda q
def test_q_finds_by_name_without_accents_or_case_and_by_any_substring(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    jose = cshop.person(full_name=f"{label} José Pérez")
    cshop.person(full_name=f"{label} Marta Gómez")

    for q in (
        f"{label} jose",
        f"{label} JOSÉ PÉREZ",
        f"{label} jose perez",
        f"{label.upper()} josé",
        "sé pé",
        "jose",
    ):
        page = cshop.page(admin, ("q", q), ("page_size", 50))
        assert str(jose) in ids_of(page), q
    exact = cshop.page(admin, ("q", f"{label} jose"))
    assert ids_of(exact) == [str(jose)] and exact["total"] == 1


def test_q_is_one_substring_not_tokens_and_not_fuzzy(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    cshop.person(full_name=f"{label} José Pérez")

    for q in (f"perez {label}", f"{label} perez jose", f"{label} jose  perez", f"{label} jsoe"):
        assert cshop.page(admin, ("q", q))["total"] == 0, q


def test_q_finds_by_a_fragment_of_the_email_in_any_case(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = cshop.person(full_name="Zoe Lopez", email=f"Ventas.{label}@Example.COM")
    cshop.person(full_name="Zoe Lopez", email=f"otro.{letters()}@example.com")

    for q in (
        label,
        label.upper(),
        f"ventas.{label}",
        f"{label}@example",
        f"VENTAS.{label}@EXAMPLE.com",
    ):
        page = cshop.page(admin, ("q", q))
        assert ids_of(page) == [str(target)] and page["total"] == 1, q


def test_q_does_not_search_phone_role_or_id(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = cshop.person(full_name=f"Ana {label}", phone="+51955443322")

    assert cshop.page(admin, ("q", "955443322"))["total"] == 0
    assert cshop.page(admin, ("q", str(target)))["total"] == 0


@pytest.mark.parametrize(
    ("name_a", "name_b", "q_suffix"),
    [("{t}_x", "{t}Zx", "_"), ("{t}%x", "{t}Zx", "%"), ("{t}\\x", "{t}x", "\\")],
)
def test_wildcards_in_q_are_literals_in_names(
    cshop: CustomerShop, name_a: str, name_b: str, q_suffix: str
) -> None:
    admin, label = cshop.admin(), letters()
    literal = cshop.person(full_name=name_a.format(t=label))
    other = cshop.person(full_name=name_b.format(t=label))

    page = cshop.page(admin, ("q", f"{label}{q_suffix}"))

    assert ids_of(page) == [str(literal)] and str(other) not in ids_of(page)


@pytest.mark.parametrize("char", ["_", "%", "\\"])
def test_wildcards_in_q_are_literals_in_emails(cshop: CustomerShop, char: str) -> None:
    admin, label = cshop.admin(), letters()
    literal = cshop.person(email=f"{label}{char}a@example.com")
    cshop.person(email=f"{label}Za@example.com")

    page = cshop.page(admin, ("q", f"{label}{char}"))

    assert ids_of(page) == [str(literal)]


@pytest.mark.parametrize("q", ["%", "_", "\\", "%%", "\\%", "_%_"])
def test_a_bare_wildcard_does_not_match_everything(cshop: CustomerShop, q: str) -> None:
    admin, label = cshop.admin(), letters()
    cshop.person(full_name=f"Ana {label}", email=f"{label}@example.com")
    everything = cshop.page(admin)["total"]

    response = cshop.listing(admin, ("q", q))

    assert response.status_code == 200, response.text
    assert response.json()["total"] < everything


@pytest.mark.parametrize(
    "q",
    [
        "' OR '1'='1",
        "'; DROP TABLE app.profiles; --",
        '" OR ""="',
        "x') UNION SELECT user_id::text, user_id::text FROM app.profiles --",
    ],
)
def test_sql_in_q_is_just_text(cshop: CustomerShop, q: str) -> None:
    admin = cshop.admin()
    cshop.person(full_name="Ana")
    before = cshop.page(admin)["total"]

    page = cshop.page(admin, ("q", q))

    assert page["total"] == 0 and page["items"] == []
    assert cshop.page(admin)["total"] == before  # la tabla sigue entera


@pytest.mark.parametrize("char", ["\x00", "\x01", "\x1f", "\x7f", "‮", "​", "⁦"])
def test_q_with_control_or_format_characters_is_422_on_the_query_q(
    cshop: CustomerShop, char: str
) -> None:
    error_422(cshop.listing(cshop.admin(), ("q", f"ana{char}")), "q")
    response = cshop.listing(cshop.admin(), ("q", f"a{char}b"))
    assert response.json()["error"]["details"][0]["loc"] == ["query", "q"]


def test_q_of_100_characters_is_accepted_and_of_101_is_422(cshop: CustomerShop) -> None:
    admin = cshop.admin()

    assert cshop.listing(admin, ("q", "a" * 100)).status_code == 200
    error_422(cshop.listing(admin, ("q", "a" * 101)), "q")


def test_q_is_trimmed_and_a_blank_q_means_no_filter(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = cshop.person(full_name=f"Ana {label}")
    unfiltered = cshop.page(admin, ("page_size", 50))

    assert ids_of(cshop.page(admin, ("q", f"   {label}   "))) == [str(target)]
    for blank in ("", " ", "      "):
        assert cshop.page(admin, ("q", blank), ("page_size", 50)) == unfiltered, repr(blank)


def test_q_and_role_combine_with_and_total_counts_the_filtered_set(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    cshop.person(full_name=f"{label} Ana")
    cshop.person(full_name=f"{label} Luis")
    boss = cshop.admin(full_name=f"{label} Jefa")

    both = cshop.page(admin, ("q", label), ("role", "admin"))
    none = cshop.page(admin, ("q", f"{label} Ana"), ("role", "admin"))

    assert ids_of(both) == [str(boss)] and both["total"] == 1
    assert none == {"items": [], "total": 0, "page": 1, "page_size": 20}
    assert cshop.page(admin, ("q", label))["total"] == 3


# ============================================================================================
# CA-IDENTITY-27 / R20: el correo
def test_the_email_is_the_one_in_auth_users_and_null_without_one(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    with_mail = cshop.person(full_name=f"Ana {label}", email=f"Ana.{label}@Example.com")
    anonymous = cshop.person(full_name=f"Luis {label}", email=None)

    items = {i["user_id"]: i for i in cshop.page(admin, ("q", label))["items"]}

    assert items[str(with_mail)]["email"] == f"Ana.{label}@Example.com"  # tal cual, sin cambiar
    assert items[str(anonymous)]["email"] is None
    assert cshop.detail(admin, anonymous).json()["email"] is None
    assert cshop.detail(admin, with_mail).json()["email"] == f"Ana.{label}@Example.com"


# ============================================================================================
# CA-IDENTITY-28 / R19: detalle
def full_profile(cshop: CustomerShop, label: str) -> UUID:
    return cshop.person(
        full_name=f"Ana {label}",
        email=f"ana.{label}@example.com",
        phone="+51987654321",
        birth_date=date(1990, 5, 17),
        privacy_version="2026-11",
        privacy_accepted_at=at(2),
        marketing_opt_in=True,
        created_at=at(1),
        preferences={"style": f"ESTILO-{label}", "budget_min": 123456, "materials": ["oro"]},
    )


def test_the_detail_has_exactly_the_fields_of_customer_detail_out(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)

    response = cshop.detail(admin, target)

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == DETAIL_KEYS
    assert body["user_id"] == str(target) and body["role"] == "customer"
    assert body["full_name"] == f"Ana {label}" and body["email"] == f"ana.{label}@example.com"
    assert body["phone"] == "+51987654321"
    assert "birth_date" not in body  # D-072: el perfil la tiene guardada y no sale
    assert body["privacy_version"] == "2026-11" and body["marketing_opt_in"] is True
    assert parse_utc(body["privacy_accepted_at"]) == at(2)
    assert parse_utc(body["created_at"]) == at(1)
    assert "no-store" in response.headers["cache-control"]


def test_the_detail_never_returns_the_stored_birth_date_in_any_form(cshop: CustomerShop) -> None:
    """D-072, CA-IDENTITY-28: la fecha guardada no sale ni como clave ni como valor."""
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)

    response = cshop.detail(admin, target)

    assert response.status_code == 200, response.text
    assert "birth_date" not in response.json()
    for leaked in ("birth", "1990-05-17", "17/05/1990", "17 de mayo"):
        assert leaked not in response.text, leaked
    assert "no-store" in response.headers["cache-control"]  # el resto de R19 se mantiene


def test_me_still_returns_the_birth_date_to_its_own_customer(cshop: CustomerShop) -> None:
    """D-072: GET /me no cambia; solo el propio cliente ve su fecha."""
    user = cshop.person(birth_date=date(1990, 5, 17))
    cshop.profiles.rows[user] = replace(cshop.profiles.rows[user], birth_date=date(1990, 5, 17))

    response = cshop.get(user, "/api/v1/identity/me")

    assert response.status_code == 200, response.text
    assert response.json()["birth_date"] == "1990-05-17"


def test_the_detail_never_includes_preferences_or_anything_outside_d069(
    cshop: CustomerShop,
) -> None:
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)

    texts = [cshop.detail(admin, target).text, cshop.listing(admin, ("q", label)).text]

    for text in texts:
        assert f"ESTILO-{label}" not in text and "123456" not in text
        lowered = text.lower()
        for forbidden in ("preferences", "style", "budget", "materials", "password", "hash"):
            assert forbidden not in lowered, forbidden
        for forbidden in ("token", "cart", "wishlist", "taste", "updated_at", "raw_user"):
            assert forbidden not in lowered, forbidden


def test_a_bare_profile_has_null_in_every_optional_field(cshop: CustomerShop) -> None:
    admin = cshop.admin()
    target = cshop.person()

    body = cshop.detail(admin, target).json()

    assert set(body) == DETAIL_KEYS
    for name in ("full_name", "email", "phone", "privacy_version"):
        assert body[name] is None, name
    assert body["privacy_accepted_at"] is None and body["marketing_opt_in"] is False


def test_an_unknown_user_id_is_404_not_found(cshop: CustomerShop) -> None:
    response = cshop.detail(cshop.admin(), uuid4())

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


@pytest.mark.parametrize("bad", ["abc", "123", "not-a-uuid", "1" * 40, "%27%20OR%201=1", "null"])
def test_a_user_id_that_is_not_a_uuid_is_422(cshop: CustomerShop, bad: str) -> None:
    response = cshop.detail(cshop.admin(), bad)

    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "validation_error"


def test_the_detail_of_an_administrator_is_visible_too(cshop: CustomerShop) -> None:
    admin = cshop.admin()
    other = cshop.admin(full_name="Jefa", email="jefa@example.com")

    body = cshop.detail(admin, other).json()

    assert body["role"] == "admin" and body["full_name"] == "Jefa"


def test_the_target_comes_from_the_path_and_the_requester_from_the_token(
    cshop: CustomerShop,
) -> None:
    admin, target = cshop.admin(full_name="Quien pide"), cshop.person(full_name="Ana Objetivo")

    body = cshop.detail(admin, target).json()

    assert body["user_id"] == str(target) and body["full_name"] == "Ana Objetivo"


# ============================================================================================
# CA-IDENTITY-29 / R18: auditar la apertura
def test_each_detail_inserts_one_view_entry_with_the_exact_fields(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)
    request_id = str(uuid4())

    response = cshop.client.get(
        f"{CUSTOMERS}/{target}", headers=auth(admin) | {"X-Request-ID": request_id}
    )

    assert response.status_code == 200
    (row,) = cshop.audit_rows(entity_id=str(target))
    assert row["action"] == "identity.customer_viewed" and row["entity_type"] == "profile"
    assert row["actor_id"] == admin and row["actor_role"] == "admin"
    assert row["before"] is None
    assert row["after"] == {"scope": "profile"}
    assert row["request_id"] == request_id


def test_opening_twice_leaves_two_entries(cshop: CustomerShop) -> None:
    admin, target = cshop.admin(), cshop.person()

    cshop.detail(admin, target)
    cshop.detail(admin, target)

    assert len(cshop.audit_rows(entity_id=str(target))) == 2


def test_the_entry_uses_the_canonical_uuid_whatever_the_spelling_of_the_path(
    cshop: CustomerShop,
) -> None:
    admin, target = cshop.admin(), cshop.person()

    for spelling in (str(target).upper(), target.hex):
        assert cshop.detail(admin, spelling).status_code == 200

    assert {r["entity_id"] for r in cshop.audit_rows()} >= {str(target)}
    assert {r["entity_id"] for r in cshop.audit_rows(actor_id=admin)} == {str(target)}


def test_an_admin_opening_their_own_detail_is_recorded(cshop: CustomerShop) -> None:
    admin = cshop.admin(full_name="Jefa")

    assert cshop.detail(admin, admin).status_code == 200

    (row,) = cshop.audit_rows(entity_id=str(admin))
    assert row["actor_id"] == admin and row["actor_role"] == "admin"


def test_the_list_a_404_a_403_a_401_and_a_422_leave_no_entry(cshop: CustomerShop) -> None:
    admin, buyer, target = cshop.admin(), cshop.person(), cshop.person()
    before = len(cshop.audit_rows())

    cshop.listing(admin)
    cshop.listing(admin, ("q", "ana"), ("page", 1))
    cshop.listing(admin, ("page_size", 99))  # 422
    cshop.detail(admin, uuid4())  # 404
    cshop.detail(admin, "no-uuid")  # 422
    cshop.detail(buyer, target)  # 403
    cshop.listing(buyer)  # 403
    cshop.detail(None, target)  # 401
    cshop.listing(None)  # 401

    assert len(cshop.audit_rows()) == before


def test_a_sweep_of_openings_is_visible_one_entry_each(cshop: CustomerShop) -> None:
    admin = cshop.admin()
    targets = [cshop.person() for _ in range(6)]

    for target in targets:
        cshop.detail(admin, target)

    rows = cshop.audit_rows(actor_id=admin)
    assert [r["entity_id"] for r in rows] == [str(t) for t in targets]


def test_if_the_recorder_fails_the_response_is_500_without_profile_data_and_no_row_remains(
    cshop: CustomerShop,
) -> None:
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)
    session = cshop.session

    class FailsAfterWriting:
        """Escribe la fila y luego lanza: la transacción entera debe deshacerse."""

        def record(self, entry: Any) -> None:
            SqlAuditRecorder(session).record(entry)
            raise RuntimeError("falla el registro")

    cshop.app.dependency_overrides[get_audit_recorder] = FailsAfterWriting

    response = cshop.detail(admin, target)

    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    for secret in (f"Ana {label}", f"ana.{label}@example.com", "+51987654321", "1990-05-17"):
        assert secret not in response.text
    assert cshop.audit_rows(entity_id=str(target)) == []


def test_the_view_is_audited_with_the_real_recorder_in_the_same_transaction(
    cshop: CustomerShop,
) -> None:
    # Si la solicitud revierte (500 por el registrador), el SAVEPOINT del fixture deshace también la
    # fila; con éxito la fila está en la sesión de la prueba antes de cualquier commit propio.
    admin, target = cshop.admin(), cshop.person()

    cshop.detail(admin, target)

    assert len(cshop.audit_rows(entity_id=str(target))) == 1


# ============================================================================================
# CA-IDENTITY-30 / R19: ni logs, ni auditoría, ni errores con datos personales
def test_no_log_audit_row_or_error_carries_the_personal_data_of_a_customer(
    cshop: CustomerShop, caplog: pytest.LogCaptureFixture
) -> None:
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)
    secrets = (f"Ana {label}", f"ana.{label}@example.com", "987654321", "1990-05-17", label)
    caplog.set_level(logging.DEBUG)

    cshop.listing(admin, ("q", f"Ana {label}"))  # el q va a la consulta, no al log
    cshop.detail(admin, target)
    errors = [
        cshop.detail(admin, uuid4()),
        cshop.detail(admin, "no-uuid"),
        cshop.listing(admin, ("q", f"Ana {label}\x00")),
        cshop.listing(admin, ("page", 0), ("q", f"ana.{label}@example.com")),
        cshop.listing(admin, ("role", f"Ana {label}")),
    ]

    log = server_log(caplog)
    audit = json.dumps(
        [{k: str(v) for k, v in row.items()} for row in cshop.audit_rows(actor_id=admin)]
    )
    for secret in secrets:
        assert secret not in log, secret
        assert secret not in audit, secret
    for response in errors:
        for secret in secrets:
            assert secret not in response.text, secret
        assert "Traceback" not in response.text


def test_an_unexpected_error_is_a_generic_500_and_logs_no_personal_data(
    cshop: CustomerShop, caplog: pytest.LogCaptureFixture
) -> None:
    admin, label = cshop.admin(), letters()
    target = full_profile(cshop, label)

    class Broken:
        def record(self, entry: Any) -> None:
            raise RuntimeError("fallo inesperado")

    cshop.app.dependency_overrides[get_audit_recorder] = Broken
    caplog.set_level(logging.DEBUG)

    response = cshop.detail(admin, target)

    assert response.status_code == 500
    assert response.json() == {
        "error": {
            "code": "internal_error",
            "message": "Error interno del servidor.",
            "details": None,
        }
    }
    for secret in (f"Ana {label}", f"ana.{label}@example.com", "987654321", "1990-05-17"):
        assert secret not in server_log(caplog) and secret not in response.text


# --------------------------------------------------------------------------------------------
# R15, R19: solo lectura, sin cuerpo
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_there_is_no_write_route_on_customers(cshop: CustomerShop, method: str) -> None:
    admin, target = cshop.admin(), cshop.person(full_name="Ana", phone="+51911111111")
    body = {"role": "admin", "full_name": "Cambiado", "phone": "+51900000000"}

    for path in (CUSTOMERS, f"{CUSTOMERS}/{target}"):
        response = cshop.client.request(method, path, headers=auth(admin), json=body)
        assert response.status_code == 405, (method, path)

    detail = cshop.detail(admin, target).json()
    assert (detail["role"], detail["full_name"], detail["phone"]) == (
        "customer",
        "Ana",
        "+51911111111",
    )


def test_a_body_sent_to_a_get_is_ignored(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = cshop.person(full_name=f"Ana {label}")
    body = {"role": "admin", "user_id": str(uuid4()), "q": "otro", "page_size": 1}

    listed = cshop.client.request(
        "GET", CUSTOMERS, headers=auth(admin), params={"q": label}, json=body
    )
    opened = cshop.client.request("GET", f"{CUSTOMERS}/{target}", headers=auth(admin), json=body)

    assert listed.status_code == 200 and ids_of(listed.json()) == [str(target)]
    assert opened.status_code == 200 and opened.json()["user_id"] == str(target)
    assert opened.json()["role"] == "customer"


def test_unknown_query_parameters_do_not_widen_the_result(cshop: CustomerShop) -> None:
    admin, label = cshop.admin(), letters()
    target = cshop.person(full_name=f"Ana {label}")
    cshop.person(full_name=f"Luis {label}")

    page = cshop.page(
        admin, ("q", f"Ana {label}"), ("user_id", str(uuid4())), ("role_override", "admin")
    )

    assert ids_of(page) == [str(target)]


# --------------------------------------------------------------------------------------------
# CA-IDENTITY-30: contrato OpenAPI
@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    return create_app().openapi()


def op(spec: dict[str, Any], path: str) -> dict[str, Any]:
    item = spec["paths"][path]
    assert set(item) == {"get"}, "solo lectura"
    return item["get"]


def query_params(operation: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {p["name"]: p for p in operation["parameters"] if p["in"] == "query"}


def test_openapi_declares_both_routes_with_their_errors(spec: dict[str, Any]) -> None:
    listing, detail = op(spec, CUSTOMERS), op(spec, CUSTOMERS + "/{user_id}")

    assert set(listing["responses"]) >= {"200", "401", "403", "422"}
    assert set(detail["responses"]) >= {"200", "401", "403", "404", "422"}
    assert "404" not in listing["responses"]
    for operation in (listing, detail):
        assert "requestBody" not in operation
        for status in ("401", "403", "422"):
            assert "ErrorOut" in json.dumps(operation["responses"][status])
    assert "not_found" in json.dumps(detail["responses"]["404"])
    assert "forbidden" in json.dumps(listing["responses"]["403"])


def test_openapi_parameters_match_the_contract(spec: dict[str, Any]) -> None:
    listing = query_params(op(spec, CUSTOMERS))

    assert set(listing) == {"q", "role", "page", "page_size"}
    assert all(not p.get("required", False) for p in listing.values())
    dump = {name: json.dumps(p["schema"]) for name, p in listing.items()}
    assert '"maxLength": 100' in dump["q"]
    assert "schemas/Role" in dump["role"]
    assert set(spec["components"]["schemas"]["Role"]["enum"]) == {"customer", "admin"}
    assert '"minimum": 1' in dump["page"] and '"maximum": 1000' in dump["page"]
    assert '"minimum": 1' in dump["page_size"] and '"maximum": 50' in dump["page_size"]
    assert '"default": 20' in dump["page_size"]
    path_param = op(spec, CUSTOMERS + "/{user_id}")["parameters"]
    assert [(p["name"], p["in"], p["schema"].get("format")) for p in path_param] == [
        ("user_id", "path", "uuid")
    ]


def test_openapi_schemas_have_exactly_the_contract_fields(spec: dict[str, Any]) -> None:
    schemas = spec["components"]["schemas"]

    assert set(schemas["CustomerPageOut"]["properties"]) == PAGE_KEYS
    assert set(schemas["CustomerSummaryOut"]["properties"]) == LIST_KEYS
    assert set(schemas["CustomerDetailOut"]["properties"]) == DETAIL_KEYS
    assert "preferences" not in schemas["CustomerDetailOut"]["properties"]
    # el detalle lleva phone; el resumen del listado, no; ninguno lleva birth_date (D-072)
    assert "phone" not in schemas["CustomerSummaryOut"]["properties"]
    assert "birth_date" not in schemas["CustomerSummaryOut"]["properties"]
    assert "birth_date" not in schemas["CustomerDetailOut"]["properties"]


def test_me_keeps_its_shape(spec: dict[str, Any]) -> None:
    profile = spec["components"]["schemas"]["ProfileOut"]["properties"]

    assert set(profile) == {
        "user_id",
        "role",
        "full_name",
        "phone",
        "preferences",
        "privacy_version",
        "privacy_accepted_at",
        "marketing_opt_in",
        "birth_date",
        "created_at",
        "updated_at",
    }
