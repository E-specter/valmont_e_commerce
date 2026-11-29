"""`SqlNoticeStore` y `SqlBudget` contra la BD real y con reloj controlado (T-197; CA-ASSISTANT-16,
20, 34; SPEC assistant R8, R10, §6.3 y §6.4)."""

from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import Engine, event
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.assistant.assistant_fakes import FakeClock
from tests.assistant.limits_helpers import run_together
from tests.assistant.persistence_helpers import (
    CHECK_VIOLATION,
    DAY,
    FK_VIOLATION,
    HOUR,
    NOW,
    count,
    new_user,
    rows,
)
from valmont.modules.assistant.adapters.persistence import SqlBudget, SqlNoticeStore
from valmont.modules.assistant.application import AcceptedNotice

pytestmark = pytest.mark.integration

USAGE = (
    "SELECT day, cost_usd_micros, calls, degraded_calls, out_of_scope_calls"
    " FROM app.assistant_usage_daily ORDER BY day"
)
LIMA_MIDNIGHT_29 = datetime(2026, 11, 29, 5, 0, tzinfo=UTC)  # 00:00 del 29 en Lima
LIMIT_USD = 5.0
LIMIT_MICROS = 5_000_000


@pytest.fixture
def notices(factory: Callable[[], Session]) -> SqlNoticeStore:
    return SqlNoticeStore(factory)


def budget_for(
    factory: Callable[[], Session], clock: FakeClock, limit_usd: float = LIMIT_USD
) -> SqlBudget:
    return SqlBudget(factory, limit_usd, clock)


def spend(budget: SqlBudget, clock: FakeClock, micros: int, **flags: bool) -> None:
    budget.record(
        micros,
        degraded=flags.get("degraded", False),
        out_of_scope=flags.get("out_of_scope", False),
        now=clock.now(),
    )


# --- avisos: evidencia (CA-ASSISTANT-34)  ---------------------------------------------------------


def test_ca_assistant_34_accept_saves_the_evidence_with_the_given_time(
    env: Engine, notices: SqlNoticeStore
) -> None:
    user = new_user(env)

    saved = notices.accept(user, "1", NOW)

    assert saved == AcceptedNotice("1", NOW)
    assert notices.accepted(user) == (AcceptedNotice("1", NOW),)
    assert rows(
        env,
        "SELECT version, accepted_at FROM app.assistant_notice_acceptances WHERE user_id = :u",
        u=user,
    ) == [("1", NOW)]


def test_ca_assistant_34_accepting_the_same_version_twice_is_idempotent_and_never_updates(
    env: Engine, notices: SqlNoticeStore
) -> None:
    user = new_user(env)
    notices.accept(user, "1", NOW)
    statements: list[str] = []

    def spy(connection, cursor, statement, *args):  # noqa: ANN001, ANN002, ANN202
        statements.append(statement.lstrip().upper())

    event.listen(env, "before_cursor_execute", spy)
    try:
        again = notices.accept(user, "1", NOW + DAY)
    finally:
        event.remove(env, "before_cursor_execute", spy)

    assert again == AcceptedNotice("1", NOW)  # devuelve la evidencia original, no la nueva hora
    assert count(env, "assistant_notice_acceptances", user) == 1
    assert notices.accepted(user) == (AcceptedNotice("1", NOW),)
    assert not any(s.startswith(("UPDATE", "DELETE")) for s in statements)  # solo inserción


def test_ca_assistant_34_each_version_is_its_own_evidence_and_both_are_listed(
    env: Engine, notices: SqlNoticeStore
) -> None:
    user = new_user(env)

    notices.accept(user, "1", NOW)
    notices.accept(user, "2", NOW + DAY)

    assert set(notices.accepted(user)) == {AcceptedNotice("1", NOW), AcceptedNotice("2", NOW + DAY)}
    assert len(notices.accepted(user)) == 2


def test_ca_assistant_34_a_customer_who_never_accepted_has_no_evidence(
    env: Engine, notices: SqlNoticeStore
) -> None:
    assert notices.accepted(new_user(env)) == ()


def test_ca_assistant_34_concurrent_accepts_of_the_same_version_leave_one_row_and_one_time(
    env: Engine, notices: SqlNoticeStore
) -> None:
    user = new_user(env)

    results = run_together(4, lambda i: notices.accept(user, "1", NOW + timedelta(seconds=i)))

    assert len({r.accepted_at for r in results}) == 1  # todas devuelven la evidencia que ganó
    assert count(env, "assistant_notice_acceptances", user) == 1
    assert notices.accepted(user) == (results[0],)


def test_ca_assistant_34_a_check_violation_is_not_masked_version_with_spaces(
    env: Engine, notices: SqlNoticeStore
) -> None:
    user = new_user(env)

    with pytest.raises(DBAPIError) as error:
        notices.accept(user, "versión 1!", NOW)

    assert getattr(error.value.orig, "sqlstate", None) == CHECK_VIOLATION
    assert count(env, "assistant_notice_acceptances", user) == 0
    assert env.pool.checkedout() == 0  # type: ignore[attr-defined]


def test_ca_assistant_16_a_customer_without_profile_is_a_foreign_key_error(
    env: Engine, notices: SqlNoticeStore
) -> None:
    with pytest.raises(DBAPIError) as error:
        notices.accept(uuid4(), "1", NOW)

    assert getattr(error.value.orig, "sqlstate", None) == FK_VIOLATION


def test_ca_assistant_16_a_customer_never_sees_or_alters_the_evidence_of_another(
    env: Engine, notices: SqlNoticeStore
) -> None:
    a, b = new_user(env), new_user(env)
    notices.accept(b, "1", NOW)

    assert notices.accepted(a) == ()  # A no ve la evidencia de B
    assert notices.accept(a, "1", NOW + DAY) == AcceptedNotice("1", NOW + DAY)  # B no la «ocupa»

    assert notices.accepted(b) == (AcceptedNotice("1", NOW),)  # B intacto
    assert notices.accepted(a) == (AcceptedNotice("1", NOW + DAY),)


def test_ca_assistant_34_every_operation_opens_and_closes_its_own_short_session(
    env: Engine, factory: Callable[[], Session]
) -> None:
    opened: list[Session] = []

    def recording() -> Session:
        session = factory()
        opened.append(session)
        return session

    store, user = SqlNoticeStore(recording), new_user(env)
    for operation in (lambda: store.accept(user, "1", NOW), lambda: store.accepted(user)):
        before = len(opened)
        operation()
        assert len(opened) > before
        assert all(not s.in_transaction() for s in opened)
        assert env.pool.checkedout() == 0  # type: ignore[attr-defined]


# --- presupuesto diario (CA-ASSISTANT-20)  --------------------------------------------------------


def test_ca_assistant_20_record_accumulates_cost_and_counters_in_the_day_row(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)
    budget = budget_for(factory, clock)

    spend(budget, clock, 1_250_000)
    spend(budget, clock, 750_000, degraded=True)
    spend(budget, clock, 10, out_of_scope=True)
    spend(budget, clock, 0, degraded=True, out_of_scope=True)

    assert rows(env, USAGE) == [(date(2026, 11, 28), 2_000_010, 4, 2, 2)]


def test_ca_assistant_20_the_day_is_the_day_in_lima_not_in_utc(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(
        LIMA_MIDNIGHT_29 - timedelta(seconds=1)
    )  # 04:59:59Z = 23:59:59 del 28 en Lima
    budget = budget_for(factory, clock)

    spend(budget, clock, 100)  # ya es 29 en UTC, pero 28 en Lima
    clock.advance(timedelta(seconds=1))  # 00:00:00 del 29 en Lima
    spend(budget, clock, 7)

    assert rows(env, USAGE) == [
        (date(2026, 11, 28), 100, 1, 0, 0),
        (date(2026, 11, 29), 7, 1, 0, 0),
    ]


def test_ca_assistant_20_exhausted_is_false_without_spend_and_true_when_the_limit_is_reached(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)
    budget = budget_for(factory, clock)
    assert budget.exhausted(clock.now()) is False  # sin fila del día

    spend(budget, clock, LIMIT_MICROS - 1)
    assert budget.exhausted(clock.now()) is False  # un micro por debajo

    spend(budget, clock, 1)
    assert budget.exhausted(clock.now()) is True  # justo en el tope

    spend(budget, clock, 500_000)
    assert budget.exhausted(clock.now()) is True  # y pasado


def test_ca_assistant_20_the_limit_in_dollars_is_converted_to_micros_without_float_truncation(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)
    budget = budget_for(factory, clock, limit_usd=4.35)  # 4.35 * 1e6 = 4349999.999999999 en float

    spend(budget, clock, 4_349_999)
    assert budget.exhausted(clock.now()) is False

    spend(budget, clock, 1)
    assert budget.exhausted(clock.now()) is True


def test_ca_assistant_20_a_zero_budget_is_exhausted_from_the_start(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)

    assert budget_for(factory, clock, limit_usd=0.0).exhausted(clock.now()) is True


def test_ca_assistant_20_the_budget_resets_at_midnight_in_lima(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(LIMA_MIDNIGHT_29 - timedelta(hours=3))
    budget = budget_for(factory, clock)
    spend(budget, clock, LIMIT_MICROS)

    clock.advance(timedelta(hours=3) - timedelta(seconds=1))  # 23:59:59 en Lima
    assert budget.exhausted(clock.now()) is True
    clock.advance(timedelta(seconds=1))  # 00:00:00 del día siguiente
    assert budget.exhausted(clock.now()) is False

    spend(budget, clock, 1)
    assert budget.exhausted(clock.now()) is False  # la cuenta del nuevo día empieza de cero


def test_ca_assistant_20_the_accumulated_spend_survives_a_new_instance(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)
    first = budget_for(factory, clock)
    spend(first, clock, 3_000_000)
    spend(first, clock, 2_000_000)

    restarted = budget_for(factory, clock)  # reinicio simulado: instancia nueva, misma BD

    assert restarted.exhausted(clock.now()) is True
    assert rows(env, USAGE) == [(date(2026, 11, 28), 5_000_000, 2, 0, 0)]
    spend(restarted, clock, 1)  # y sigue sumando sobre lo anterior
    assert rows(env, USAGE)[0][1:3] == (5_000_001, 3)


def test_ca_assistant_20_concurrent_records_add_up_atomically(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)
    budget = budget_for(factory, clock)

    run_together(8, lambda i: spend(budget, clock, 1000, degraded=i % 2 == 0))

    assert rows(env, USAGE) == [(date(2026, 11, 28), 8000, 8, 4, 0)]  # ni una suma perdida


def test_ca_assistant_20_a_check_violation_is_not_masked_negative_cost(
    env: Engine, factory: Callable[[], Session]
) -> None:
    clock = FakeClock(NOW)
    budget = budget_for(factory, clock)

    with pytest.raises(DBAPIError) as error:
        spend(budget, clock, -1)

    assert getattr(error.value.orig, "sqlstate", None) == CHECK_VIOLATION
    assert rows(env, USAGE) == []
    assert env.pool.checkedout() == 0  # type: ignore[attr-defined]


def test_ca_assistant_20_every_operation_opens_and_closes_its_own_short_session(
    env: Engine, factory: Callable[[], Session]
) -> None:
    opened: list[Session] = []

    def recording() -> Session:
        session = factory()
        opened.append(session)
        return session

    clock = FakeClock(NOW + HOUR)
    budget = SqlBudget(recording, LIMIT_USD, clock)
    for operation in (lambda: spend(budget, clock, 5), lambda: budget.exhausted(clock.now())):
        before = len(opened)
        operation()
        assert len(opened) > before
        assert all(not s.in_transaction() for s in opened)
        assert env.pool.checkedout() == 0  # type: ignore[attr-defined]
