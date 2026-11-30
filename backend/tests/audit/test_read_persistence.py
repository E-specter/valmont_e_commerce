"""`SqlAuditReader` contra PostgreSQL (T-225d; AUDIT-R8 a R11, CA-AUDIT-06 a 12): orden y desempate,
fechas de Lima en sus bordes, igualdades, `actor_ids` (`None` sin filtro, `()` ninguno), el listado
sin `before` ni `after`, el detalle con ellos tal como se guardaron, `filters` ordenado y acotado, y
que todo funcione con los privilegios de `valmont_app`. Cada prueba aísla sus filas con un
`entity_type` propio; ninguna confirma filas (la tabla no admite DELETE). Datos ficticios."""

from datetime import UTC, date, datetime
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.audit.audit_read_helpers import add_audit, query, utc, word
from tests.identity.customers_helpers import captured
from valmont.modules.audit.adapters.persistence import SqlAuditReader
from valmont.modules.audit.domain import AuditRecord, AuditSummary

pytestmark = pytest.mark.integration


def kind() -> str:
    return f"t{word()}"


def ids(rows: tuple[AuditSummary, ...]) -> list[int]:
    return [r.id for r in rows]


def test_list_orders_by_occurred_at_desc_then_id_desc_with_the_real_total(
    db_session: Session,
) -> None:
    k = kind()
    old = add_audit(db_session, entity_type=k, occurred_at=utc(1))
    tied = [add_audit(db_session, entity_type=k, occurred_at=utc(5)) for _ in range(4)]
    new = add_audit(db_session, entity_type=k, occurred_at=utc(9))

    rows, total = SqlAuditReader(db_session).list(query(entity_type=k))

    assert ids(rows) == [new, *sorted(tied, reverse=True), old] and total == 6


def test_list_rows_are_summaries_with_typed_fields_and_no_bodies(db_session: Session) -> None:
    k, actor = kind(), uuid4()
    entry = add_audit(
        db_session,
        entity_type=k,
        entity_id="e-1",
        actor_id=actor,
        actor_role="admin",
        occurred_at=utc(4),
        before={"secreto": "ANTES"},
        after={"secreto": "DESPUES"},
    )

    (row,), _ = SqlAuditReader(db_session).list(query(entity_type=k))

    assert type(row) is AuditSummary
    assert (row.id, row.action, row.entity_type, row.entity_id) == (
        entry,
        "orders.status_changed",
        k,
        "e-1",
    )
    assert (row.actor_id, row.actor_role, row.occurred_at) == (actor, "admin", utc(4))
    assert row.occurred_at.utcoffset() is not None
    assert not hasattr(row, "before") and "ANTES" not in repr(row)


def test_list_does_not_select_the_bodies_from_the_database(db_session: Session) -> None:
    k = kind()
    add_audit(db_session, entity_type=k, before={"a": 1}, after={"a": 2})

    with captured(db_session) as statements:
        SqlAuditReader(db_session).list(query(entity_type=k))

    page_sql = [s for s in statements if "audit_log" in s and "count(" not in s.lower()]
    assert page_sql
    for sql in page_sql:
        selected = sql.lower().split(" from ")[0]
        assert "before" not in selected and "after" not in selected


def test_list_paginates_and_a_page_beyond_the_last_is_empty_with_the_total(
    db_session: Session,
) -> None:
    k = kind()
    rows = [add_audit(db_session, entity_type=k, occurred_at=utc(n)) for n in range(1, 8)]
    expected = list(reversed(rows))
    reader = SqlAuditReader(db_session)

    first, total = reader.list(query(entity_type=k, page=1, page_size=3))
    last, _ = reader.list(query(entity_type=k, page=3, page_size=3))
    beyond, beyond_total = reader.list(query(entity_type=k, page=4, page_size=3))

    assert ids(first) == expected[:3] and total == 7
    assert ids(last) == expected[6:]
    assert beyond == () and beyond_total == 7


# --- fechas de Lima -----------------------------------------------------------------------------
def test_dates_use_the_lima_day_inclusive_on_both_ends(db_session: Session) -> None:
    k = kind()
    at = {
        "26_end": datetime(2026, 3, 27, 4, 59, 59, 999999, tzinfo=UTC),
        "27_start": datetime(2026, 3, 27, 5, 0, 0, tzinfo=UTC),
        "27_end": datetime(2026, 3, 28, 4, 59, 59, 999999, tzinfo=UTC),
        "28_start": datetime(2026, 3, 28, 5, 0, 0, tzinfo=UTC),
    }
    row = {
        name: add_audit(db_session, entity_type=k, occurred_at=when) for name, when in at.items()
    }
    reader = SqlAuditReader(db_session)

    day_27, _ = reader.list(
        query(entity_type=k, occurred_from=date(2026, 3, 27), occurred_to=date(2026, 3, 27))
    )
    day_28, _ = reader.list(
        query(entity_type=k, occurred_from=date(2026, 3, 28), occurred_to=date(2026, 3, 28))
    )
    until_26, _ = reader.list(query(entity_type=k, occurred_to=date(2026, 3, 26)))
    from_28, _ = reader.list(query(entity_type=k, occurred_from=date(2026, 3, 28)))
    span, total = reader.list(
        query(entity_type=k, occurred_from=date(2026, 3, 26), occurred_to=date(2026, 3, 28))
    )

    assert set(ids(day_27)) == {row["27_start"], row["27_end"]}
    assert ids(day_28) == [row["28_start"]]
    assert ids(until_26) == [row["26_end"]]
    assert ids(from_28) == [row["28_start"]]
    assert total == 4 and len(span) == 4


def test_from_after_to_is_an_empty_page(db_session: Session) -> None:
    k = kind()
    add_audit(db_session, entity_type=k, occurred_at=utc(10))

    rows, total = SqlAuditReader(db_session).list(
        query(entity_type=k, occurred_from=date(2026, 3, 20), occurred_to=date(2026, 3, 1))
    )

    assert (rows, total) == ((), 0)


# --- igualdades ---------------------------------------------------------------------------------
def test_action_entity_type_and_entity_id_are_compared_by_equality(db_session: Session) -> None:
    k, other = kind(), kind()
    target = add_audit(db_session, entity_type=k, action="orders.status_changed", entity_id="e-1")
    add_audit(db_session, entity_type=k, action="orders.created_ok", entity_id="e-1")
    add_audit(db_session, entity_type=k, action="orders.status_changed", entity_id="e-2")
    add_audit(db_session, entity_type=other, action="orders.status_changed", entity_id="e-1")
    reader = SqlAuditReader(db_session)

    exact, total = reader.list(
        query(entity_type=k, entity_id="e-1", action="orders.status_changed")
    )
    prefix, _ = reader.list(query(entity_type=k, action="orders.status"))
    pattern, _ = reader.list(query(entity_type="%"))
    inj, _ = reader.list(query(entity_type=k, entity_id="e-1' OR '1'='1"))

    assert ids(exact) == [target] and total == 1
    assert prefix == () and pattern == () and inj == ()


def test_actor_ids_none_is_no_filter_and_empty_tuple_matches_nothing(db_session: Session) -> None:
    k, actor = kind(), uuid4()
    mine = add_audit(db_session, entity_type=k, actor_id=actor)
    system = add_audit(db_session, entity_type=k, actor_id=None)
    reader = SqlAuditReader(db_session)

    everyone, total = reader.list(query(entity_type=k, actor_ids=None))
    nobody, nobody_total = reader.list(query(entity_type=k, actor_ids=()))
    one, _ = reader.list(query(entity_type=k, actor_ids=(actor,)))

    assert set(ids(everyone)) == {mine, system} and total == 2
    assert (nobody, nobody_total) == ((), 0)
    assert ids(one) == [mine]


def test_several_actor_ids_are_or_and_system_rows_are_never_matched(db_session: Session) -> None:
    k, a, b, c = kind(), uuid4(), uuid4(), uuid4()
    rows = {u: add_audit(db_session, entity_type=k, actor_id=u) for u in (a, b, c)}
    add_audit(db_session, entity_type=k, actor_id=None)

    found, total = SqlAuditReader(db_session).list(query(entity_type=k, actor_ids=(a, c)))

    assert set(ids(found)) == {rows[a], rows[c]} and total == 2


def test_all_filters_combine_with_and(db_session: Session) -> None:
    k, actor = kind(), uuid4()
    hit = add_audit(db_session, entity_type=k, entity_id="e1", actor_id=actor, occurred_at=utc(10))
    add_audit(db_session, entity_type=k, entity_id="e1", actor_id=uuid4(), occurred_at=utc(10))
    add_audit(db_session, entity_type=k, entity_id="e1", actor_id=actor, occurred_at=utc(20))
    add_audit(
        db_session, entity_type=k, entity_id="e1", actor_id=actor, action="x.y", occurred_at=utc(10)
    )

    rows, total = SqlAuditReader(db_session).list(
        query(
            entity_type=k,
            entity_id="e1",
            action="orders.status_changed",
            actor_ids=(actor,),
            occurred_from=date(2026, 3, 10),
            occurred_to=date(2026, 3, 10),
        )
    )

    assert ids(rows) == [hit] and total == 1


# --- get ----------------------------------------------------------------------------------------
def test_get_returns_the_record_with_the_bodies_exactly_as_stored(db_session: Session) -> None:
    k, actor = kind(), uuid4()
    before = {"a": {"b": [1, {"c": None}], "d": None}, "e": "texto ñ", "f": False}
    after = {"x": True, "y": 1.5, "z": [], "w": {}, "n": None}
    entry = add_audit(
        db_session,
        entity_type=k,
        actor_id=actor,
        actor_role="admin",
        request_id="req-9",
        before=before,
        after=after,
        occurred_at=utc(4),
    )

    found = SqlAuditReader(db_session).get(entry)

    assert isinstance(found, AuditRecord)
    assert (found.id, found.actor_id, found.actor_role, found.request_id) == (
        entry,
        actor,
        "admin",
        "req-9",
    )
    assert found.before == before and found.after == after and found.occurred_at == utc(4)


def test_get_keeps_sql_null_bodies_as_none(db_session: Session) -> None:
    k = kind()
    created = add_audit(db_session, entity_type=k, after={"p": 1})
    removed = add_audit(db_session, entity_type=k, before={"p": 1}, after=None)
    reader = SqlAuditReader(db_session)

    only_after, only_before = reader.get(created), reader.get(removed)

    assert (only_after.before, only_after.after, only_after.request_id) == (None, {"p": 1}, None)
    assert (only_before.before, only_before.after) == ({"p": 1}, None)


def test_get_of_an_id_that_does_not_exist_is_none(db_session: Session) -> None:
    beyond = db_session.scalar(text("SELECT coalesce(max(id), 0) + 1000000 FROM app.audit_log"))
    reader = SqlAuditReader(db_session)

    assert reader.get(beyond) is None
    assert reader.get(2**63 - 1) is None


# --- filters ------------------------------------------------------------------------------------
def test_filters_are_distinct_sorted_and_include_what_is_present(db_session: Session) -> None:
    action_a, action_b = f"zz.{word()}", f"zz.{word()}"
    type_a, type_b = f"zz{word()}", f"zz{word()}"
    add_audit(db_session, entity_type=type_b, action=action_b)
    add_audit(db_session, entity_type=type_a, action=action_a)
    add_audit(db_session, entity_type=type_a, action=action_a)

    filters = SqlAuditReader(db_session).filters()

    assert {action_a, action_b} <= set(filters.actions) and {type_a, type_b} <= set(
        filters.entity_types
    )
    assert filters.actions == tuple(sorted(filters.actions))
    assert filters.entity_types == tuple(sorted(filters.entity_types))
    assert len(filters.actions) == len(set(filters.actions))


def test_filters_return_at_most_200_of_each(db_session: Session) -> None:
    for n in range(205):
        add_audit(db_session, entity_type=f"lim{word()}{n}", action=f"lim.{word()}")

    filters = SqlAuditReader(db_session).filters()

    assert len(filters.actions) == 200 and len(filters.entity_types) == 200


# --- con los privilegios de valmont_app ----------------------------------------------------------
def test_everything_works_with_the_privileges_of_the_app_role(db_session: Session) -> None:
    k, actor = kind(), uuid4()
    entry = add_audit(db_session, entity_type=k, actor_id=actor, before={"a": 1}, after={"a": 2})
    if not db_session.scalar(text("SELECT pg_has_role('valmont_app', 'SET')")):
        db_session.execute(text("GRANT valmont_app TO CURRENT_USER WITH SET TRUE"))
    db_session.execute(text("SET LOCAL ROLE valmont_app"))
    reader = SqlAuditReader(db_session)

    rows, total = reader.list(query(entity_type=k, actor_ids=(actor,)))
    found = reader.get(entry)
    filters = reader.filters()

    assert ids(rows) == [entry] and total == 1
    assert found is not None and found.after == {"a": 2}
    assert k in filters.entity_types or len(filters.entity_types) == 200
    db_session.execute(text("RESET ROLE"))


def test_the_reader_never_writes(db_session: Session) -> None:
    k = kind()
    entry = add_audit(db_session, entity_type=k, before={"a": 1}, after={"a": 2})
    snapshot = text("SELECT count(*), max(id) FROM app.audit_log")
    row = text("SELECT * FROM app.audit_log WHERE id = :i")
    before = (db_session.execute(snapshot).one(), db_session.execute(row, {"i": entry}).one())
    reader = SqlAuditReader(db_session)

    reader.list(query(entity_type=k))
    reader.get(entry)
    reader.filters()

    assert (
        db_session.execute(snapshot).one(),
        db_session.execute(row, {"i": entry}).one(),
    ) == before
