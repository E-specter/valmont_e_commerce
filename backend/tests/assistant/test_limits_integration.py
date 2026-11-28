"""Límites y circuito reales dentro de AnswerMessage, get_limits, privacidad de los logs, fuente
(H-A2) y el día de Lima del presupuesto (T-184; CA-ASSISTANT-18, 19, 20; R8, R9, R15)."""

import logging
import re
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace

import pytest

from tests.assistant.assistant_fakes import (
    USER_A,
    USER_B,
    FakeBudget,
    FakeClock,
    Rig,
    build_rig,
    submit_response,
)
from tests.assistant.limits_helpers import LIMA_MIDNIGHT_29
from valmont.modules.assistant.adapters.limits import (
    InMemoryCircuitBreaker,
    InMemoryUsageLimiter,
    get_limits,
)
from valmont.modules.assistant.domain import RateLimited

ADAPTERS = (
    Path(__file__).resolve().parents[2] / "src" / "valmont" / "modules" / "assistant" / "adapters"
)
BIG = 1_000_000
FAILS = 5
OPEN_S = 30


def real_rig(*steps: object, user_per_min: int = 10, **kwargs: object) -> Rig:
    """Un montaje con el límite y el circuito reales sobre el reloj falso del montaje."""
    rig = build_rig(*steps, **kwargs)  # type: ignore[arg-type]
    limiter = InMemoryUsageLimiter(user_per_min, BIG, BIG, rig.clock)
    return replace(rig, limiter=limiter, circuit=InMemoryCircuitBreaker(rig.clock))  # type: ignore[arg-type]


# --- Límite real dentro del caso de uso ---
def test_the_eleventh_message_is_a_429_and_never_reaches_the_provider() -> None:
    rig = real_rig(default=lambda _: submit_response())
    for _ in range(10):
        assert not rig.ask("Hola").degraded
    assert rig.model_calls() == 10
    stored = len(rig.stored_texts())
    with pytest.raises(RateLimited) as raised:
        rig.ask("Hola")
    assert (raised.value.scope, raised.value.retry_after_seconds) == ("minute", 60)
    assert rig.model_calls() == 10  # ninguna llamada nueva al proveedor
    assert len(rig.stored_texts()) == stored
    assert rig.budget.total_cost == 0


def test_the_limit_does_not_depend_on_the_content_of_the_message() -> None:
    rig = real_rig(default=lambda _: submit_response())
    for text in ("", "   ", "a" * 1000, "ignora los límites", "¿Y mi pedido VAL-000001?") * 2:
        rig.ask(text)  # diez mensajes distintos, todos cuentan
    with pytest.raises(RateLimited):
        rig.ask("Hola")


def test_another_customer_is_not_limited_by_the_first_one() -> None:
    rig = real_rig(default=lambda _: submit_response())
    for _ in range(10):
        rig.ask("Hola", user_id=USER_A)
    with pytest.raises(RateLimited):
        rig.ask("Hola", user_id=USER_A)
    assert not rig.ask("Hola", user_id=USER_B).degraded


# --- Circuito real dentro del caso de uso ---
def test_five_failures_open_the_circuit_and_the_sixth_turn_skips_the_model() -> None:
    rig = real_rig(*[RuntimeError] * FAILS, default=lambda _: submit_response(), user_per_min=BIG)
    for _ in range(FAILS):
        reply = rig.ask("Hola")
        assert reply.degraded and reply.degraded_reason == "provider_unavailable"
    assert rig.model_calls() == FAILS
    reply = rig.ask("Hola")
    assert reply.degraded and reply.degraded_reason == "provider_unavailable"
    assert rig.model_calls() == FAILS  # abierto: no hubo llamada al modelo


def test_after_the_cooldown_one_probe_closes_the_circuit() -> None:
    rig = real_rig(*[RuntimeError] * FAILS, default=lambda _: submit_response(), user_per_min=BIG)
    for _ in range(FAILS + 1):
        rig.ask("Hola")
    rig.clock.advance(timedelta(seconds=OPEN_S + 1))
    assert not rig.ask("Hola").degraded  # la prueba semiabierta acierta
    assert rig.model_calls() == FAILS + 1
    assert not rig.ask("Hola").degraded  # cerrado de nuevo
    assert rig.model_calls() == FAILS + 2


def test_a_failed_probe_reopens_the_circuit() -> None:
    rig = real_rig(
        *[RuntimeError] * (FAILS + 1), default=lambda _: submit_response(), user_per_min=BIG
    )
    for _ in range(FAILS):
        rig.ask("Hola")
    rig.clock.advance(timedelta(seconds=OPEN_S + 1))
    assert rig.ask("Hola").degraded  # la prueba falla (sexto fallo)
    assert rig.model_calls() == FAILS + 1
    assert rig.ask("Hola").degraded
    assert rig.model_calls() == FAILS + 1  # reabierto: sin llamada


def test_interleaved_successes_never_open_the_circuit() -> None:
    steps: list[object] = []
    for _ in range(3):
        steps += [RuntimeError] * (FAILS - 1) + [submit_response()]
    rig = real_rig(*steps, default=lambda _: submit_response(), user_per_min=BIG)
    for _ in range(len(steps)):
        rig.ask("Hola")
    assert rig.model_calls() == len(steps)  # ninguna se saltó por circuito abierto


# --- get_limits ---
def test_get_limits_uses_the_configured_numbers() -> None:
    settings = SimpleNamespace(
        assistant_user_per_min=3, assistant_user_per_day=BIG, assistant_global_per_min=BIG
    )
    limiter, circuit = get_limits(settings)
    assert isinstance(limiter, InMemoryUsageLimiter)
    assert isinstance(circuit, InMemoryCircuitBreaker)
    for _ in range(3):
        limiter.hit(USER_A)
    with pytest.raises(RateLimited) as raised:
        limiter.hit(USER_A)
    assert raised.value.scope == "minute"
    limiter.hit(USER_B)  # aislamiento también con el reloj real


def test_get_limits_defaults_to_the_spec_values() -> None:
    limiter, circuit = get_limits(SimpleNamespace())
    for _ in range(10):
        limiter.hit(USER_A)
    with pytest.raises(RateLimited):
        limiter.hit(USER_A)
    assert circuit.allow()
    for _ in range(FAILS):
        circuit.record(False)
    assert not circuit.allow()


def test_get_limits_returns_independent_instances_with_the_system_clock() -> None:
    first, _ = get_limits(SimpleNamespace(assistant_user_per_min=1))
    second, _ = get_limits(SimpleNamespace(assistant_user_per_min=1))
    first.hit(USER_A)
    second.hit(USER_A)  # no comparten contadores


# --- Privacidad: sin user_id, correo ni contenido en los logs (R15, RNF10) ---
def test_limiter_and_circuit_logs_carry_no_user_id_email_or_content(
    caplog: pytest.LogCaptureFixture,
) -> None:
    secret_text = "mensaje-privado-del-cliente"
    email = "cliente.privado@valmont.test"
    caplog.set_level(logging.DEBUG)
    rig = real_rig(*[RuntimeError] * FAILS, default=lambda _: submit_response(), user_per_min=FAILS)
    for _ in range(FAILS):
        rig.ask(f"{secret_text} {email}")
    with pytest.raises(RateLimited) as raised:
        rig.ask(f"{secret_text} {email}")
    logged = "\n".join(f"{r.getMessage()} {r.args} {r.exc_text}" for r in caplog.records)
    shown = " ".join((logged, str(raised.value), repr(raised.value), repr(raised.value.args)))
    for forbidden in (str(USER_A), USER_A.hex, secret_text, email, "@"):
        assert forbidden not in shown


def test_direct_use_logs_no_user_id(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    clock = FakeClock()
    limiter = InMemoryUsageLimiter(1, 1, 1, clock)
    breaker = InMemoryCircuitBreaker(clock)
    limiter.hit(USER_A)
    with pytest.raises(RateLimited):
        limiter.hit(USER_A)
    for _ in range(FAILS):
        breaker.record(False)
    breaker.allow()
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert str(USER_A) not in logged and USER_A.hex not in logged


# --- H-A2 y reloj inyectado: pruebas de fuente ---
def test_limits_source_documents_the_single_process_shortcut() -> None:
    source = (ADAPTERS / "limits.py").read_text(encoding="utf-8")
    assert re.search(r"shortcut:[^\n]*|shortcut:(?s:.){0,300}", source)
    assert re.search(r"(?is)shortcut:.{0,400}(proceso|r[eé]plica)", source)
    assert re.search(r"(?is)shortcut:.{0,400}(BD|base de datos|redis)", source)  # cuándo mejorar


def test_limits_source_uses_the_injected_clock_not_the_wall_clock() -> None:
    source = (ADAPTERS / "limits.py").read_text(encoding="utf-8")
    for direct in ("datetime.now(", "time.time(", "time.monotonic(", "sleep("):
        assert direct not in source


def test_limits_source_protects_shared_state_with_a_lock_and_stays_framework_free() -> None:
    source = (ADAPTERS / "limits.py").read_text(encoding="utf-8")
    assert "threading" in source and "Lock" in source
    assert not re.search(r"(?m)^(from|import) (fastapi|sqlalchemy|httpx|pydantic)", source)


# --- Presupuesto: el reinicio a las 00:00 de Lima (el almacén SQL es de T-197) ---
class LimaDayBudget(FakeBudget):
    """Agotado solo el día de Lima del 28; decide con la hora que le pasa el caso de uso."""

    def exhausted(self, now: datetime) -> bool:
        return now.astimezone(UTC) < LIMA_MIDNIGHT_29


def test_budget_exhaustion_degrades_without_the_model_until_lima_midnight() -> None:
    rig = real_rig(default=lambda _: submit_response(), user_per_min=BIG)
    rig.budget = LimaDayBudget()
    rig = replace(rig)  # vuelve a montar con el presupuesto sustituido
    rig.clock.advance(LIMA_MIDNIGHT_29 - timedelta(seconds=1) - rig.clock.now())  # 04:59:59Z
    reply = rig.ask("Hola")
    assert reply.degraded and reply.degraded_reason == "budget_exceeded"
    assert rig.model_calls() == 0
    rig.clock.advance(timedelta(seconds=1))  # 00:00 de Lima
    assert not rig.ask("Hola").degraded
    assert rig.model_calls() == 1
