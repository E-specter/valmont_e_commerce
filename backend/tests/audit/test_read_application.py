"""Casos de uso de lectura del registro (T-225d; UC-AUDIT-03 a 05, AUDIT-R8 a R11,
CA-AUDIT-09 y 10) con lector y directorio falsos, sin BD: resolución de `actor_q` y `actor_id` a
`actor_ids`, página vacía sin consultar el lector, el límite de 50 coincidencias, una sola llamada
a `describe`, el actor «Sistema» (None) y el perfil borrado. Firmas de audit SPEC §13.4."""

from dataclasses import FrozenInstanceError
from datetime import date
from uuid import UUID, uuid4

import pytest

from tests.audit.audit_read_helpers import FakeActors, FakeReader, Person, record, summary
from valmont.modules.audit.application import (
    ACTOR_MATCH_LIMIT,
    AuditFilters,
    AuditListRequest,
    GetAuditEntry,
    ListAuditFilters,
    ListAuditLog,
)
from valmont.modules.audit.domain import (
    AuditActor,
    AuditEntryNotFound,
    AuditRecord,
    TooManyActorMatches,
)


def request(**changes: object) -> AuditListRequest:
    fields = {
        "occurred_from": None,
        "occurred_to": None,
        "action": None,
        "entity_type": None,
        "entity_id": None,
        "actor_id": None,
        "actor_q": None,
        "page": 1,
        "page_size": 20,
    }
    return AuditListRequest(**{**fields, **changes})


def ids(n: int) -> list[UUID]:
    return [uuid4() for _ in range(n)]


def test_the_actor_match_limit_is_50() -> None:
    assert ACTOR_MATCH_LIMIT == 50


# --- ListAuditLog: filtros hacia el lector --------------------------------------------------------
def test_without_actor_filters_the_reader_gets_none_and_the_other_filters_as_given() -> None:
    reader = FakeReader()

    ListAuditLog(reader, FakeActors())(
        request(
            occurred_from=date(2026, 3, 1),
            occurred_to=date(2026, 3, 31),
            action="orders.status_changed",
            entity_type="order",
            entity_id="o-1",
            page=3,
            page_size=7,
        )
    )

    (query,) = reader.queries
    assert query.actor_ids is None
    assert (query.occurred_from, query.occurred_to) == (date(2026, 3, 1), date(2026, 3, 31))
    assert (query.action, query.entity_type, query.entity_id) == (
        "orders.status_changed",
        "order",
        "o-1",
    )
    assert (query.page, query.page_size) == (3, 7)


def test_actor_id_alone_is_passed_as_a_single_id_without_asking_the_directory() -> None:
    actor, reader, actors = uuid4(), FakeReader(), FakeActors()

    ListAuditLog(reader, actors)(request(actor_id=actor))

    assert reader.queries[0].actor_ids == (actor,)
    assert actors.finds == []


def test_actor_q_is_resolved_by_the_directory_into_actor_ids() -> None:
    found = ids(3)
    reader, actors = FakeReader(), FakeActors(matches=found)

    ListAuditLog(reader, actors)(request(actor_q="ana"))

    assert set(reader.queries[0].actor_ids or ()) == set(found)
    assert [term for term, _ in actors.finds] == ["ana"]


def test_actor_id_and_actor_q_are_intersected() -> None:
    a, b, c = ids(3)
    reader = FakeReader()

    ListAuditLog(reader, FakeActors(matches=[a, b]))(request(actor_id=a, actor_q="ana"))
    assert [q.actor_ids for q in reader.queries] == [(a,)]

    ListAuditLog(reader, FakeActors(matches=[b, c]))(request(actor_id=a, actor_q="ana"))
    assert len(reader.queries) == 1  # la segunda no llegó al lector: intersección vacía


def test_no_matches_for_actor_q_is_an_empty_page_without_calling_the_reader() -> None:
    reader, actors = FakeReader(rows=[summary(1)]), FakeActors(matches=[])

    page = ListAuditLog(reader, actors)(request(actor_q="nadie", page=2, page_size=5))

    assert reader.queries == []
    assert (page.items, page.total, page.page, page.page_size) == ((), 0, 2, 5)
    assert actors.describes == []


def test_an_empty_intersection_does_not_call_the_reader_either() -> None:
    reader = FakeReader(rows=[summary(1)])

    page = ListAuditLog(reader, FakeActors(matches=ids(2)))(request(actor_id=uuid4(), actor_q="x"))

    assert reader.queries == [] and page.total == 0 and page.items == ()


# --- el límite de 50 -----------------------------------------------------------------------------
def test_51_matches_raise_too_many_actor_matches_and_the_reader_is_not_called() -> None:
    reader = FakeReader()

    with pytest.raises(TooManyActorMatches):
        ListAuditLog(reader, FakeActors(matches=ids(51)))(request(actor_q="ana"))

    assert reader.queries == []


def test_exactly_50_matches_are_accepted() -> None:
    found = ids(50)
    reader = FakeReader()

    ListAuditLog(reader, FakeActors(matches=found))(request(actor_q="ana"))

    assert set(reader.queries[0].actor_ids or ()) == set(found)


def test_the_directory_is_asked_for_more_than_50_so_the_excess_is_detected_not_truncated() -> None:
    actors = FakeActors(matches=ids(500))

    with pytest.raises(TooManyActorMatches):
        ListAuditLog(FakeReader(), actors)(request(actor_q="ana"))

    assert actors.finds[0][1] > ACTOR_MATCH_LIMIT


# --- el actor de cada fila -----------------------------------------------------------------------
def test_one_describe_call_with_the_distinct_actor_ids_of_the_page() -> None:
    a, b = ids(2)
    rows = [summary(n, actor_id=actor) for n, actor in enumerate([a, b, a, None, b, a], start=1)]
    actors = FakeActors({a: Person(a, "Ana", "a@x.pe"), b: Person(b, None, "b@x.pe")})

    page = ListAuditLog(FakeReader(rows), actors)(request())

    assert actors.describes == [frozenset({a, b})]  # una sola, sin repetidos ni None
    assert len(page.items) == 6


def test_system_rows_have_no_actor_and_a_missing_profile_keeps_the_row_with_empty_fields() -> None:
    known, gone = ids(2)
    rows = [
        summary(1, actor_id=None),
        summary(2, actor_id=known, actor_role="admin"),
        summary(3, actor_id=gone, actor_role="customer"),
    ]
    actors = FakeActors({known: Person(known, "Ana", "ana@x.pe")})

    page = ListAuditLog(FakeReader(rows), actors)(request())

    system, existing, deleted = page.items
    assert system.actor is None
    assert existing.actor == AuditActor(known, "Ana", "ana@x.pe")
    assert deleted.actor == AuditActor(gone, None, None)
    assert deleted.entry.actor_role == "customer"  # el rol guardado, no el actual


def test_a_page_of_only_system_rows_needs_no_actor_lookup() -> None:
    actors = FakeActors()

    page = ListAuditLog(FakeReader([summary(1), summary(2)]), actors)(request())

    assert all(item.actor is None for item in page.items)
    assert len(actors.describes) <= 1 and all(not found for found in actors.describes)


def test_the_page_keeps_the_reader_order_total_and_request_paging() -> None:
    rows = [summary(9), summary(5), summary(7)]

    page = ListAuditLog(FakeReader(rows, total=123), FakeActors())(request(page=4, page_size=3))

    assert [i.entry.id for i in page.items] == [9, 5, 7]
    assert (page.total, page.page, page.page_size) == (123, 4, 3)


def test_list_items_carry_summaries_not_bodies() -> None:
    page = ListAuditLog(FakeReader([summary(1)]), FakeActors())(request())

    entry = page.items[0].entry
    assert not hasattr(entry, "before") and not hasattr(entry, "after")


# --- GetAuditEntry ----------------------------------------------------------------------------
def test_get_returns_the_record_with_the_resolved_actor() -> None:
    actor = uuid4()
    detail = record(
        7,
        actor_id=actor,
        actor_role="admin",
        before={"status": "pagado"},
        after={"status": "enviado"},
    )
    actors = FakeActors({actor: Person(actor, "Laura", "laura@valmont.pe")})

    item = GetAuditEntry(FakeReader(detail=detail), actors)(7)

    assert item.entry is detail and isinstance(item.entry, AuditRecord)
    assert item.actor == AuditActor(actor, "Laura", "laura@valmont.pe")
    assert actors.describes == [frozenset({actor})]


def test_get_of_a_system_entry_has_no_actor_and_a_deleted_actor_keeps_its_id() -> None:
    gone = uuid4()

    system = GetAuditEntry(FakeReader(detail=record(1)), FakeActors())(1)
    deleted = GetAuditEntry(FakeReader(detail=record(2, actor_id=gone)), FakeActors())(2)

    assert system.actor is None
    assert deleted.actor == AuditActor(gone, None, None)


def test_get_of_an_unknown_entry_raises_not_found_and_asks_for_no_actor() -> None:
    reader, actors = FakeReader(detail=None), FakeActors()

    with pytest.raises(AuditEntryNotFound):
        GetAuditEntry(reader, actors)(41)

    assert reader.gets == [41] and actors.describes == []


# --- ListAuditFilters ---------------------------------------------------------------------------
def test_list_filters_returns_what_the_reader_has() -> None:
    filters = AuditFilters(("a.b", "c.d"), ("order", "product"))

    assert ListAuditFilters(FakeReader(filters=filters))() == filters


def test_read_models_are_immutable() -> None:
    with pytest.raises(FrozenInstanceError):
        summary(1).action = "otra.cosa"  # type: ignore[misc]
    with pytest.raises(FrozenInstanceError):
        request().page = 2  # type: ignore[misc]
