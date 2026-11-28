"""InMemoryUsageLimiter (T-184; SPEC R8, CA-ASSISTANT-19): minuto y día por usuario, global,
aislamiento, día de Lima, rechazadas sin cupo, hilos y memoria acotada. Reloj inyectado."""

from datetime import UTC, datetime, timedelta
from math import ceil
from uuid import UUID, uuid4

import pytest

from tests.assistant.assistant_fakes import USER_A, USER_B, FakeClock
from tests.assistant.limits_helpers import LIMA_MIDNIGHT_29, deep_size, run_together
from valmont.modules.assistant.adapters.limits import InMemoryUsageLimiter
from valmont.modules.assistant.domain import RateLimited

PER_MIN, PER_DAY, GLOBAL = 10, 100, 60  # SPEC R8, valores por defecto
BIG = 1_000_000


def make(
    clock: FakeClock | None = None,
    user_per_min: int = PER_MIN,
    user_per_day: int = PER_DAY,
    global_per_min: int = GLOBAL,
) -> tuple[InMemoryUsageLimiter, FakeClock]:
    clock = clock or FakeClock()
    return InMemoryUsageLimiter(user_per_min, user_per_day, global_per_min, clock), clock


def rejection(limiter: InMemoryUsageLimiter, user: UUID = USER_A) -> RateLimited:
    with pytest.raises(RateLimited) as raised:
        limiter.hit(user)
    return raised.value


def hits(limiter: InMemoryUsageLimiter, count: int, user: UUID = USER_A) -> None:
    for _ in range(count):
        limiter.hit(user)


def seconds_until(now: datetime, target: datetime) -> int:
    return ceil((target - now).total_seconds())


def outcome_of(limiter: InMemoryUsageLimiter, user: UUID) -> str:
    try:
        limiter.hit(user)
        return "ok"
    except RateLimited as error:
        return error.scope


# --- Minuto por usuario ---
def test_the_eleventh_message_in_a_minute_is_rate_limited_with_the_exact_wait() -> None:
    limiter, _ = make()
    hits(limiter, PER_MIN)  # los diez primeros pasan
    error = rejection(limiter)
    assert error.scope == "minute"
    assert error.retry_after_seconds == 60


def test_retry_after_shrinks_with_the_time_that_has_passed() -> None:
    limiter, clock = make()
    hits(limiter, PER_MIN)
    clock.advance(timedelta(seconds=20))
    assert rejection(limiter).retry_after_seconds == 40


def test_retry_after_rounds_up_and_waiting_that_long_really_frees_the_quota() -> None:
    limiter, clock = make()
    hits(limiter, PER_MIN)
    clock.advance(timedelta(seconds=20.8))
    error = rejection(limiter)
    assert error.retry_after_seconds == 40  # 39,2 s reales: nunca se anuncia un valor corto
    clock.advance(timedelta(seconds=error.retry_after_seconds - 1))
    assert rejection(limiter).scope == "minute"  # un segundo antes sigue limitado
    clock.advance(timedelta(seconds=1))
    limiter.hit(USER_A)  # esperado el tiempo anunciado, pasa


def test_the_minute_window_reopens_with_a_full_quota() -> None:
    limiter, clock = make()
    hits(limiter, PER_MIN)
    clock.advance(timedelta(seconds=61))
    hits(limiter, PER_MIN)
    assert rejection(limiter).scope == "minute"


def test_a_rejected_request_does_not_push_the_wait_forward() -> None:
    limiter, clock = make()
    hits(limiter, PER_MIN)
    assert rejection(limiter).retry_after_seconds == 60
    clock.advance(timedelta(seconds=10))
    assert rejection(limiter).retry_after_seconds == 50


def test_rejected_requests_do_not_consume_the_daily_quota() -> None:
    limiter, clock = make(user_per_min=2, user_per_day=3)
    hits(limiter, 2)
    for _ in range(5):
        assert rejection(limiter).scope == "minute"
    clock.advance(timedelta(seconds=61))
    limiter.hit(
        USER_A
    )  # la tercera de verdad: si las rechazadas contaran, ya habría llegado al día
    assert rejection(limiter).scope == "day"


# --- Día por usuario y día de Lima ---
def test_the_101st_message_of_the_day_is_limited_until_midnight_in_lima() -> None:
    limiter, clock = make()
    for _ in range(PER_DAY // PER_MIN):
        hits(limiter, PER_MIN)
        clock.advance(timedelta(seconds=61))
    error = rejection(limiter)
    assert error.scope == "day"
    assert error.retry_after_seconds == seconds_until(clock.now(), LIMA_MIDNIGHT_29)
    clock.advance(timedelta(seconds=error.retry_after_seconds))
    limiter.hit(USER_A)  # a las 00:00 de Lima vuelve a pasar


def test_the_day_does_not_reset_at_utc_midnight() -> None:
    start = datetime(2026, 11, 28, 23, 59, 58, tzinfo=UTC)  # 18:59:58 en Lima
    limiter, clock = make(FakeClock(start), user_per_min=BIG, user_per_day=3, global_per_min=BIG)
    hits(limiter, 3)
    error = rejection(limiter)
    assert error.scope == "day"
    assert error.retry_after_seconds == seconds_until(start, LIMA_MIDNIGHT_29)
    clock.advance(timedelta(seconds=3))  # 00:00:01Z del 29: medianoche UTC, no la de Lima
    assert rejection(limiter).scope == "day"


def test_the_day_resets_exactly_at_05_00_utc() -> None:
    before = LIMA_MIDNIGHT_29 - timedelta(seconds=1)  # 04:59:59Z = 23:59:59 del 28 en Lima
    limiter, clock = make(FakeClock(before), user_per_min=BIG, user_per_day=3, global_per_min=BIG)
    hits(limiter, 3)
    error = rejection(limiter)
    assert (error.scope, error.retry_after_seconds) == ("day", 1)
    clock.advance(timedelta(seconds=1))  # 05:00:00Z = 00:00 del 29 en Lima
    hits(limiter, 3)  # cupo completo del día nuevo
    error = rejection(limiter)
    assert (error.scope, error.retry_after_seconds) == ("day", 86400)


def test_hits_just_before_and_after_the_lima_midnight_belong_to_different_days() -> None:
    before = LIMA_MIDNIGHT_29 - timedelta(seconds=30)
    limiter, clock = make(FakeClock(before), user_per_min=BIG, user_per_day=2, global_per_min=BIG)
    hits(limiter, 2)  # 04:59:30Z, día del 28
    clock.advance(timedelta(seconds=31))
    hits(limiter, 2)  # 05:00:01Z, día del 29: no arrastra los dos de antes
    assert rejection(limiter).scope == "day"


# --- Global ---
def test_the_global_limit_of_60_per_minute_counts_all_users() -> None:
    limiter, _ = make()
    for _ in range(GLOBAL // PER_MIN):
        hits(limiter, PER_MIN, uuid4())  # seis usuarios al límite propio
    error = rejection(limiter, uuid4())  # un séptimo, con cupo propio intacto
    assert (error.scope, error.retry_after_seconds) == ("global", 60)


def test_the_global_wait_is_the_real_time_until_the_oldest_hit_leaves() -> None:
    limiter, clock = make(global_per_min=3)
    hits(limiter, 1, uuid4())
    clock.advance(timedelta(seconds=30))
    hits(limiter, 2, uuid4())
    error = rejection(limiter, uuid4())
    assert (error.scope, error.retry_after_seconds) == ("global", 30)
    clock.advance(timedelta(seconds=30))
    limiter.hit(uuid4())  # salió el más antiguo: queda un hueco


def test_a_user_rejection_does_not_consume_the_global_quota() -> None:
    limiter, _ = make(global_per_min=15)
    hits(limiter, PER_MIN)
    for _ in range(5):
        assert rejection(limiter).scope == "minute"
    hits(limiter, 5, USER_B)  # 10 + 5 = 15 aceptadas; las 5 rechazadas no cuentan
    assert rejection(limiter, USER_B).scope == "global"


def test_a_global_rejection_does_not_consume_the_users_daily_quota() -> None:
    limiter, clock = make(user_per_day=3, global_per_min=1)
    limiter.hit(USER_A)
    for _ in range(3):
        assert rejection(limiter, USER_B).scope == "global"
    clock.advance(timedelta(seconds=61))
    limiter.hit(USER_B)  # su primera de verdad: con rechazadas contadas ya estaría en el día


# --- Aislamiento ---
def test_one_user_never_consumes_the_quota_of_another() -> None:
    limiter, _ = make(global_per_min=BIG)
    hits(limiter, PER_MIN)
    assert rejection(limiter, USER_A).scope == "minute"
    hits(limiter, PER_MIN, USER_B)  # B conserva sus diez completos
    assert rejection(limiter, USER_B).scope == "minute"


def test_an_exhausted_daily_quota_of_one_user_leaves_the_other_untouched() -> None:
    limiter, clock = make(user_per_min=BIG, user_per_day=PER_DAY, global_per_min=BIG)
    hits(limiter, PER_DAY)
    assert rejection(limiter, USER_A).scope == "day"
    hits(limiter, PER_DAY, USER_B)
    clock.advance(timedelta(seconds=1))
    assert rejection(limiter, USER_B).scope == "day"


# --- Hilos: sin carreras dentro del proceso ---
def test_threads_cannot_exceed_the_per_minute_limit() -> None:
    limiter, _ = make(global_per_min=BIG)
    outcome = run_together(60, lambda _: outcome_of(limiter, USER_A))
    assert outcome.count("ok") == PER_MIN
    assert outcome.count("minute") == 60 - PER_MIN


def test_threads_cannot_exceed_the_per_day_limit() -> None:
    limiter, _ = make(user_per_min=BIG, user_per_day=5, global_per_min=BIG)
    outcome = run_together(40, lambda _: outcome_of(limiter, USER_A))
    assert outcome.count("ok") == 5
    assert outcome.count("day") == 35


def test_threads_of_different_users_cannot_exceed_the_global_limit() -> None:
    limiter, _ = make(global_per_min=15)
    outcome = run_together(50, lambda _: outcome_of(limiter, uuid4()))
    assert outcome.count("ok") == 15
    assert outcome.count("global") == 35


# --- Memoria acotada ---
def test_old_keys_are_purged_so_memory_does_not_grow_with_past_users() -> None:
    limiter, clock = make(global_per_min=BIG)
    limiter.hit(uuid4())
    baseline = deep_size(limiter)
    for _ in range(2000):
        limiter.hit(uuid4())
    full = deep_size(limiter)
    assert full > baseline * 5  # la medición ve el crecimiento
    clock.advance(timedelta(days=2))
    limiter.hit(uuid4())
    assert deep_size(limiter) < full / 10


def test_memory_stays_bounded_for_a_long_running_user() -> None:
    limiter, clock = make()

    def run(count: int) -> int:
        for _ in range(count):
            limiter.hit(USER_A)
            clock.advance(timedelta(minutes=20))  # 72 por día: siempre bajo el límite
        return deep_size(limiter)

    small = run(300)
    large = run(3000)
    assert large < small * 2 + 4096


def test_minute_windows_keep_only_the_last_minute() -> None:
    limiter, clock = make(user_per_min=BIG, user_per_day=BIG, global_per_min=BIG)
    for _ in range(200):
        hits(limiter, 50)
        clock.advance(timedelta(seconds=61))
    assert deep_size(limiter) < 100_000  # unas 50 marcas vivas, no las 10.000 acumuladas
