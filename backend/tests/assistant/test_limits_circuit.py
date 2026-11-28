"""InMemoryCircuitBreaker (T-184; SPEC R8 y R9, CA-ASSISTANT-19): 5 fallos en 60 s abren 30 s, un
intento semiabierto, acierto cierra, fallo reabre. Reloj inyectado: sin sleep."""

from datetime import timedelta

from tests.assistant.assistant_fakes import FakeClock
from tests.assistant.limits_helpers import deep_size, run_together
from valmont.modules.assistant.adapters.limits import InMemoryCircuitBreaker

FAILS = 5
OPEN_S = 30


def make() -> tuple[InMemoryCircuitBreaker, FakeClock]:
    clock = FakeClock()
    return InMemoryCircuitBreaker(clock, failures=FAILS, window_s=60, open_s=OPEN_S), clock


def fail(breaker: InMemoryCircuitBreaker, count: int) -> None:
    for _ in range(count):
        breaker.record(False)


def trip(breaker: InMemoryCircuitBreaker) -> None:
    fail(breaker, FAILS)
    assert not breaker.allow()


def half_open(breaker: InMemoryCircuitBreaker, clock: FakeClock) -> None:
    trip(breaker)
    clock.advance(timedelta(seconds=OPEN_S + 1))


# --- Cerrado -> abierto ---
def test_a_new_circuit_lets_requests_through() -> None:
    breaker, _ = make()
    assert breaker.allow() and breaker.allow()


def test_four_failures_keep_it_closed_and_the_fifth_opens_it() -> None:
    breaker, _ = make()
    fail(breaker, FAILS - 1)
    assert breaker.allow()
    breaker.record(False)
    assert not breaker.allow()


def test_failures_older_than_the_window_do_not_count() -> None:
    breaker, clock = make()
    fail(breaker, FAILS - 1)
    clock.advance(timedelta(seconds=61))
    breaker.record(False)  # la única dentro de los 60 s
    assert breaker.allow()
    fail(breaker, FAILS - 2)
    assert breaker.allow()  # cuatro en la ventana: aún cerrado
    breaker.record(False)
    assert not breaker.allow()


def test_failures_spread_over_the_window_still_open_it() -> None:
    breaker, clock = make()
    for _ in range(FAILS):
        breaker.record(False)
        clock.advance(timedelta(seconds=10))  # 40 s entre la primera y la quinta
    assert not breaker.allow()


def test_a_success_in_between_resets_the_failure_count() -> None:
    breaker, _ = make()
    fail(breaker, FAILS - 1)
    breaker.record(True)
    fail(breaker, FAILS - 1)
    assert breaker.allow()  # 4 + éxito + 4: ninguna racha llega a 5
    breaker.record(False)
    assert not breaker.allow()  # ahora sí, 5 seguidos


# --- Abierto ---
def test_it_stays_open_for_30_seconds() -> None:
    breaker, clock = make()
    trip(breaker)
    clock.advance(timedelta(seconds=OPEN_S - 1))
    assert not breaker.allow()
    assert not breaker.allow()


def test_after_the_cooldown_it_is_half_open() -> None:
    breaker, clock = make()
    half_open(breaker, clock)
    assert breaker.allow()


# --- Semiabierto ---
def test_half_open_lets_exactly_one_probe_through() -> None:
    breaker, clock = make()
    half_open(breaker, clock)
    assert breaker.allow()
    assert not breaker.allow()  # la prueba aún no informó
    assert not breaker.allow()


def test_a_success_closes_the_circuit_and_resets_the_count() -> None:
    breaker, clock = make()
    half_open(breaker, clock)
    assert breaker.allow()
    breaker.record(True)
    assert breaker.allow() and breaker.allow()
    fail(breaker, FAILS - 1)
    assert breaker.allow()  # el contador empezó de cero


def test_a_failed_probe_reopens_it_for_another_cooldown() -> None:
    breaker, clock = make()
    half_open(breaker, clock)
    assert breaker.allow()
    breaker.record(False)
    assert not breaker.allow()
    clock.advance(timedelta(seconds=OPEN_S - 1))
    assert not breaker.allow()  # el enfriamiento cuenta desde el fallo de la prueba
    clock.advance(timedelta(seconds=2))
    assert breaker.allow()  # otra prueba


def test_a_probe_that_never_reports_does_not_lock_the_circuit_forever() -> None:
    breaker, clock = make()
    half_open(breaker, clock)
    assert breaker.allow()
    clock.advance(timedelta(seconds=OPEN_S + 1))
    assert breaker.allow()  # se permite otra prueba pasado el plazo


# --- Hilos ---
def test_concurrent_failures_open_the_circuit_without_errors() -> None:
    breaker, _ = make()
    run_together(50, lambda _: breaker.record(False))
    assert not breaker.allow()


def test_half_open_admits_a_single_thread_among_many() -> None:
    breaker, clock = make()
    half_open(breaker, clock)
    outcome = run_together(40, lambda _: breaker.allow())
    assert outcome.count(True) == 1


def test_concurrent_records_leave_a_consistent_circuit() -> None:
    breaker, _ = make()
    run_together(60, lambda i: breaker.record(i % 2 == 0))
    breaker.record(True)
    assert breaker.allow()  # un acierto final siempre deja cerrado


# --- Memoria ---
def test_the_failure_history_is_bounded() -> None:
    breaker, clock = make()

    def run(count: int) -> int:
        for _ in range(count):
            breaker.record(False)
            breaker.allow()
            clock.advance(timedelta(seconds=1))
        return deep_size(breaker)

    small = run(500)
    large = run(5000)
    assert large < small * 2 + 4096
