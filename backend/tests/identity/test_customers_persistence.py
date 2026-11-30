"""`SqlCustomerDirectory` y `SqlActorDirectory` contra PostgreSQL (T-225a; CA-IDENTITY-24 a 27,
IDENTITY-R16, R17, R20): orden y desempate, paginación, búsqueda sin tildes ni mayúsculas con
comodines literales, correo desde `app.auth_emails` (nulo si no hay), número de pedidos en una sola
consulta agrupada, `describe` y `find_ids` con límite, solo lectura, y que todo funcione con los
privilegios reales de `valmont_app`. Cada prueba aísla sus filas con una etiqueta en el nombre o el
correo. Datos ficticios."""

from datetime import UTC, date, datetime
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.identity.customers_helpers import captured, letters, seed_person
from tests.orders.orders_read_helpers import make_order
from valmont.modules.identity.adapters.persistence import SqlActorDirectory, SqlCustomerDirectory
from valmont.modules.identity.application import CustomerQuery
from valmont.modules.identity.domain import ActorInfo, Role

pytestmark = pytest.mark.integration


def at(day: int) -> datetime:
    return datetime(2026, 3, day, 12, tzinfo=UTC)


def search(
    session: Session, q: str | None = None, role: Role | None = None, page: int = 1, size: int = 20
):
    return SqlCustomerDirectory(session).search(CustomerQuery(q, role, page, size))


@pytest.fixture
def app_role(db_session: Session) -> Session:
    """La sesión con los privilegios de la aplicación; se siembra antes de usarla."""
    if not db_session.scalar(text("SELECT pg_has_role('valmont_app', 'SET')")):
        db_session.execute(text("GRANT valmont_app TO CURRENT_USER WITH SET TRUE"))
    return db_session


# --- search: orden, paginación, total --------------------------------------------------------
def test_search_orders_by_created_at_desc_then_user_id_desc(db_session: Session) -> None:
    label = letters()
    old = seed_person(db_session, full_name=f"Ana {label}", created_at=at(1))
    tied = [seed_person(db_session, full_name=f"Ana {label}", created_at=at(5)) for _ in range(4)]
    new = seed_person(db_session, full_name=f"Ana {label}", created_at=at(9))

    page = search(db_session, label)

    assert [i.user_id for i in page.items] == [new, *sorted(tied, reverse=True), old]
    assert (page.total, page.page, page.page_size) == (6, 1, 20)


def test_search_paginates_with_a_real_total_and_empty_pages_after_the_last(
    db_session: Session,
) -> None:
    label = letters()
    users = [
        seed_person(db_session, full_name=f"Ana {label}", created_at=at(n)) for n in range(1, 8)
    ]
    expected = list(reversed(users))

    first = search(db_session, label, page=1, size=3)
    third = search(db_session, label, page=3, size=3)
    beyond = search(db_session, label, page=4, size=3)

    assert [i.user_id for i in first.items] == expected[:3] and first.total == 7
    assert [i.user_id for i in third.items] == expected[6:] and third.total == 7
    assert beyond.items == () and beyond.total == 7 and beyond.page == 4


def test_search_includes_administrators_and_the_role_filter_separates_them(
    db_session: Session,
) -> None:
    label = letters()
    customer = seed_person(db_session, full_name=f"Ana {label}")
    boss = seed_person(db_session, role="admin", full_name=f"Jefa {label}")

    everyone = search(db_session, label)
    only_admin = search(db_session, label, Role.ADMIN)
    only_customer = search(db_session, label, Role.CUSTOMER)

    assert {i.user_id for i in everyone.items} == {customer, boss} and everyone.total == 2
    assert [(i.user_id, i.role) for i in only_admin.items] == [(boss, Role.ADMIN)]
    assert [(i.user_id, i.role) for i in only_customer.items] == [(customer, Role.CUSTOMER)]
    assert only_admin.total == only_customer.total == 1


def test_search_returns_the_summary_fields_with_email_or_none(db_session: Session) -> None:
    label = letters()
    with_mail = seed_person(
        db_session, full_name=f"Ana {label}", email=f"Ana.{label}@Example.com", created_at=at(2)
    )
    without = seed_person(db_session, full_name=f"Luis {label}", email=None, created_at=at(1))

    items = {i.user_id: i for i in search(db_session, label).items}

    assert items[with_mail].email == f"Ana.{label}@Example.com"
    assert items[with_mail].full_name == f"Ana {label}" and items[with_mail].created_at == at(2)
    assert items[without].email is None and items[without].order_count == 0


def test_a_profile_without_name_or_email_still_appears_without_a_query(db_session: Session) -> None:
    bare = seed_person(db_session, created_at=datetime(2099, 1, 1, tzinfo=UTC))

    first = search(db_session, size=1).items[0]

    assert first.user_id == bare and first.full_name is None and first.email is None


# --- search: q (IDENTITY-R17) -----------------------------------------------------------------
@pytest.mark.parametrize("q", ["{t} jose", "{t} JOSÉ PÉREZ", "{t} josé pérez", "{T} jose perez"])
def test_q_matches_names_without_accents_or_case(db_session: Session, q: str) -> None:
    label = letters()
    jose = seed_person(db_session, full_name=f"{label} José Pérez")
    seed_person(db_session, full_name=f"{label} Marta Gómez")

    page = search(db_session, q.format(t=label, T=label.upper()))

    assert [i.user_id for i in page.items] == [jose] and page.total == 1


@pytest.mark.parametrize("q", ["sé pé", "pérez", "JOSE", "osé p"])
def test_q_matches_any_substring_of_the_name(db_session: Session, q: str) -> None:
    jose = seed_person(db_session, full_name=f"{letters()} José Pérez")

    page = search(db_session, q, size=50)

    assert jose in {i.user_id for i in page.items}


def test_q_matches_a_fragment_of_the_email_in_any_case_but_not_the_other_columns(
    db_session: Session,
) -> None:
    label = letters()
    target = seed_person(db_session, email=f"Ventas.{label}@Example.COM", phone="+51933445566")

    for q in (label, label.upper(), f"ventas.{label}@example"):
        assert [i.user_id for i in search(db_session, q).items] == [target], q
    assert target not in {i.user_id for i in search(db_session, "933445566", size=50).items}


def test_q_is_not_tokenized(db_session: Session) -> None:
    label = letters()
    seed_person(db_session, full_name=f"{label} José Pérez")

    assert search(db_session, f"perez {label}").total == 0
    assert search(db_session, f"{label} perez jose").total == 0


@pytest.mark.parametrize(
    ("literal", "decoy", "suffix"),
    [("{t}_x", "{t}Zx", "_"), ("{t}%x", "{t}Zx", "%"), ("{t}\\x", "{t}x", "\\")],
)
def test_wildcards_in_q_are_literal(
    db_session: Session, literal: str, decoy: str, suffix: str
) -> None:
    label = letters()
    wanted = seed_person(db_session, full_name=literal.format(t=label))
    seed_person(db_session, full_name=decoy.format(t=label))

    page = search(db_session, f"{label}{suffix}")

    assert [i.user_id for i in page.items] == [wanted] and page.total == 1


def test_q_and_role_combine_with_and(db_session: Session) -> None:
    label = letters()
    seed_person(db_session, full_name=f"{label} Ana")
    boss = seed_person(db_session, role="admin", full_name=f"{label} Jefa")

    page = search(db_session, label, Role.ADMIN)

    assert [i.user_id for i in page.items] == [boss] and page.total == 1


def test_a_blank_q_is_no_filter_and_surrounding_spaces_are_trimmed(db_session: Session) -> None:
    label = letters()
    target = seed_person(db_session, full_name=f"Ana {label}")

    assert [i.user_id for i in search(db_session, f"  {label}  ").items] == [target]
    assert search(db_session, "   ").total == search(db_session, None).total


# --- order_count (P-IDENTITY-10 = D) ----------------------------------------------------------
def test_order_count_is_one_grouped_query_over_the_page_ids(db_session: Session) -> None:
    label = letters()
    users = [
        seed_person(db_session, full_name=f"Ana {label}", created_at=at(n + 1)) for n in range(4)
    ]
    for status in ("pagado", "cancelado", "pendiente_pago"):
        make_order(db_session, users[0], status=status, minutes_ago=10)
    make_order(db_session, users[2], status="entregado")

    with captured(db_session) as statements:
        page = search(db_session, label)

    counts = {i.user_id: i.order_count for i in page.items}
    assert counts == {users[0]: 3, users[1]: 0, users[2]: 1, users[3]: 0}
    touching_orders = [s for s in statements if "app.orders" in s]
    assert len(touching_orders) == 1
    assert "group by" in touching_orders[0].lower()


def test_an_empty_page_does_not_query_orders(db_session: Session) -> None:
    with captured(db_session) as statements:
        page = search(db_session, letters())

    assert page.items == () and not [s for s in statements if "app.orders" in s]


# --- get ------------------------------------------------------------------------------------
def test_get_returns_the_whole_profile_and_the_email(db_session: Session) -> None:
    label = letters()
    user = seed_person(
        db_session,
        full_name=f"Ana {label}",
        email=f"ana.{label}@example.com",
        phone="+51987654321",
        birth_date=date(1990, 5, 17),
        privacy_version="2026-11",
        privacy_accepted_at=at(2),
        marketing_opt_in=True,
        created_at=at(1),
    )

    found = SqlCustomerDirectory(db_session).get(user)

    assert found is not None and found.email == f"ana.{label}@example.com"
    profile = found.profile
    assert (profile.user_id, profile.role) == (user, Role.CUSTOMER)
    assert (profile.full_name, profile.phone) == (f"Ana {label}", "+51987654321")
    assert profile.birth_date == date(1990, 5, 17)
    assert (profile.privacy_version, profile.privacy_accepted_at) == ("2026-11", at(2))
    assert profile.marketing_opt_in is True and profile.created_at == at(1)


def test_get_without_email_gives_none_and_an_unknown_id_gives_none(db_session: Session) -> None:
    user = seed_person(db_session)

    found = SqlCustomerDirectory(db_session).get(user)

    assert found is not None and found.email is None
    assert SqlCustomerDirectory(db_session).get(uuid4()) is None


def test_reading_never_writes_to_profiles(db_session: Session) -> None:
    label = letters()
    user = seed_person(db_session, full_name=f"Ana {label}")
    snapshot = text("SELECT count(*), max(updated_at) FROM app.profiles")
    row = text("SELECT * FROM app.profiles WHERE user_id = :u")
    before = (db_session.execute(snapshot).one(), db_session.execute(row, {"u": user}).one())

    search(db_session, label)
    SqlCustomerDirectory(db_session).get(user)
    SqlActorDirectory(db_session).describe([user])
    SqlActorDirectory(db_session).find_ids(label, 10)

    after = (db_session.execute(snapshot).one(), db_session.execute(row, {"u": user}).one())
    assert after == before


# --- ActorDirectory ---------------------------------------------------------------------------
def test_describe_returns_only_the_existing_users_with_role_name_and_email(
    db_session: Session,
) -> None:
    label = letters()
    boss = seed_person(db_session, role="admin", full_name=f"Jefa {label}", email=f"j.{label}@x.pe")
    buyer = seed_person(db_session, full_name=None, email=None)
    gone = uuid4()

    found = SqlActorDirectory(db_session).describe({boss, buyer, gone})

    assert set(found) == {boss, buyer}
    assert found[boss] == ActorInfo(boss, "admin", f"Jefa {label}", f"j.{label}@x.pe")
    assert found[buyer] == ActorInfo(buyer, "customer", None, None)


def test_describe_is_one_query_for_many_ids_and_none_for_no_ids(db_session: Session) -> None:
    users = [seed_person(db_session, full_name=f"Ana {n}") for n in range(25)]

    with captured(db_session) as statements:
        found = SqlActorDirectory(db_session).describe(users)
        nothing = SqlActorDirectory(db_session).describe([])

    assert len(found) == 25 and nothing == {}
    assert len(statements) == 1


def test_describe_accepts_any_collection_and_repeated_ids(db_session: Session) -> None:
    user = seed_person(db_session, full_name="Ana")

    assert set(SqlActorDirectory(db_session).describe([user, user])) == {user}
    assert set(SqlActorDirectory(db_session).describe(frozenset({user}))) == {user}
    assert set(SqlActorDirectory(db_session).describe((user,))) == {user}


def test_find_ids_uses_the_same_match_as_the_listing_and_honors_the_limit(
    db_session: Session,
) -> None:
    label = letters()
    by_name = [seed_person(db_session, full_name=f"{label} José {n}") for n in range(6)]
    by_mail = seed_person(db_session, full_name="Otra", email=f"X.{label}@example.com")
    seed_person(db_session, full_name=f"{letters()} José")

    everything = SqlActorDirectory(db_session).find_ids(label, 100)
    capped = SqlActorDirectory(db_session).find_ids(label, 3)
    accents = SqlActorDirectory(db_session).find_ids(f"{label.upper()} JOSE", 100)

    assert set(everything) == {*by_name, by_mail} and len(everything) == 7
    assert len(capped) == 3 and set(capped) <= set(everything)
    assert set(accents) == set(by_name)
    listed = {i.user_id for i in search(db_session, label, size=50).items}
    assert listed == set(everything)  # R17: la misma coincidencia


@pytest.mark.parametrize("term", ["", "   "])
def test_find_ids_of_a_blank_term_is_empty(db_session: Session, term: str) -> None:
    seed_person(db_session, full_name="Ana")

    assert list(SqlActorDirectory(db_session).find_ids(term, 10)) == []


@pytest.mark.parametrize("suffix", ["_", "%", "\\"])
def test_find_ids_wildcards_are_literal(db_session: Session, suffix: str) -> None:
    label = letters()
    wanted = seed_person(db_session, full_name=f"{label}{suffix}x")
    seed_person(db_session, full_name=f"{label}Zx")

    assert list(SqlActorDirectory(db_session).find_ids(f"{label}{suffix}", 10)) == [wanted]


# --- con los privilegios de valmont_app (el rol real de la API) ---------------------------------
def test_everything_works_with_the_privileges_of_the_app_role(app_role: Session) -> None:
    label = letters()
    user = seed_person(
        app_role,
        full_name=f"José {label}",
        email=f"jose.{label}@example.com",
        birth_date=date(1990, 5, 17),
    )
    make_order(app_role, user, status="pagado")
    app_role.execute(text("SET LOCAL ROLE valmont_app"))

    page = search(app_role, "jose " + label)
    found = SqlCustomerDirectory(app_role).get(user)
    described = SqlActorDirectory(app_role).describe([user])
    ids = SqlActorDirectory(app_role).find_ids(label, 10)

    assert [(i.user_id, i.email, i.order_count) for i in page.items] == [
        (user, f"jose.{label}@example.com", 1)
    ]
    assert found is not None and found.email == f"jose.{label}@example.com"
    assert described[user].email == f"jose.{label}@example.com" and list(ids) == [user]
    app_role.execute(text("RESET ROLE"))
