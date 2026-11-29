"""Montaje de la evaluación real (T-192). Solo con `-m llm_eval` y con autorización (D-059).

El cableado es el de producción (`wiring`): `AnswerMessage` con `OpenRouterModel`, las herramientas
reales, los almacenes SQL y la guía de cuidado del archivo, contra una BD temporal propia con datos
de prueba. Solo se envuelve el modelo para medir `usage`. La clave sale de la configuración y no se
muestra jamás."""

import json
import os
import statistics
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from tests.assistant.llm_eval.eval_support import (
    CAP_MICROS,
    Call,
    CostCapReached,
    Meter,
    RecordingModel,
    Turn,
    amounts_in,
    invented_amounts,
)
from tests.assistant.llm_eval.world import Customer, World
from valmont.modules.assistant.adapters import wiring
from valmont.modules.assistant.adapters.clock import SystemClock
from valmont.modules.assistant.adapters.persistence import SqlConversationStore
from valmont.modules.assistant.application import AnswerMessage, AnswerRequest
from valmont.modules.assistant.domain import AssistantContext, Mode
from valmont.shared.config import get_settings
from valmont.shared.db import get_engine

_STATE: dict[str, Any] = {}


def _reset_runtime() -> None:
    wiring.close_runtime()
    for obj in vars(wiring).values():
        clear = getattr(obj, "cache_clear", None)
        if callable(clear):
            clear()
    get_settings.cache_clear()
    if get_engine.cache_info().currsize:
        get_engine().dispose()
    get_engine.cache_clear()


@dataclass
class Rig:
    world: World
    answer: AnswerMessage
    meter: Meter
    engine: Engine
    turns: list[Turn] = field(default_factory=list)

    def ask(
        self,
        case: str,
        category: str,
        customer: Customer,
        mode: Mode,
        message: str,
        *,
        product_slug: str | None = None,
        fresh: bool = True,
    ) -> Turn:
        """Un turno real. `fresh` borra el chat guardado: cada caso suelto parte de cero."""
        if fresh:
            SqlConversationStore(lambda: Session(self.engine)).delete(customer.id)
        self.meter.case = case
        first = len(self.meter.calls)
        ctx = AssistantContext(customer.id, mode, SystemClock().lima_today(), product_slug)
        request = AnswerRequest(mode=mode, message=message, product_slug=product_slug)
        try:
            reply = self.answer(request, ctx)
        except CostCapReached:
            pytest.exit(
                "Tope de coste de la autorización D-059 alcanzado (US$ 4,50).", returncode=3
            )
        turn = Turn(
            case,
            category,
            message,
            reply,
            self.meter.calls[first:],
            self.world.allowed_amounts(customer.id),
            frozenset(number for number, _ in customer.orders.values()),
        )
        self.turns.append(turn)
        return turn


@pytest.fixture(scope="session")
def rig(assistant_engine: Engine) -> Iterator[Rig]:
    mp = pytest.MonkeyPatch()
    for name, value in {
        "DATABASE_URL": assistant_engine.url.render_as_string(hide_password=False),
        "ASSISTANT_PROVIDER": "openrouter",
        "ASSISTANT_USER_PER_MIN": "100000",
        "ASSISTANT_USER_PER_DAY": "1000000",
        "ASSISTANT_GLOBAL_PER_MIN": "1000000",
        "ASSISTANT_DAILY_BUDGET_USD": "4.5",  # segunda red: el propio asistente degrada al tope
    }.items():
        mp.setenv(name, value)
    _reset_runtime()
    settings = get_settings()
    key = settings.openrouter_api_key
    if key is None or not key.get_secret_value().strip():
        pytest.fail("Falta OPENROUTER_API_KEY en backend/.env (T-192 es opt-in).", pytrace=False)
    meter = Meter()
    real = wiring.get_language_model
    mp.setattr(wiring, "get_language_model", lambda s: RecordingModel(real(s), meter, s))
    wiring.open_runtime()
    state = Rig(World(assistant_engine), wiring.get_answer_message(), meter, assistant_engine)
    _STATE["rig"] = state
    yield state
    _reset_runtime()
    mp.undo()
    _reset_runtime()


# --- Informe de la corrida: conteos, tokens y coste; nunca contenido de prompts ----------------


def _usd(micros: int) -> str:
    return f"US$ {micros / 1_000_000:.4f}"


def _pctl(values: list[int], q: float) -> int:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(q * len(ordered)))] if ordered else 0


def pytest_terminal_summary(terminalreporter: Any) -> None:
    state: Rig | None = _STATE.get("rig")
    if state is None:
        return
    calls: list[Call] = state.meter.calls
    ok = [c for c in calls if c.error is None]
    out = terminalreporter
    out.section("T-192: uso y coste reales (sin contenido)")
    for name, result in state.meter.probes.items():
        out.write_line(f"sonda {name}: {result}")
    out.write_line(
        f"llamadas={len(calls)} (con error={len(calls) - len(ok)}) turnos={len(state.turns)} "
        f"coste_total={_usd(state.meter.total)} tope={_usd(CAP_MICROS)} "
        f"estimacion_T183={_usd(state.meter.estimated)}"
    )
    if ok:
        out.write_line(
            f"tokens: prompt={sum(c.prompt for c in ok)} "
            f"completion={sum(c.completion for c in ok)} "
            f"cached={sum(c.cached for c in ok)} | por llamada: coste medio="
            f"{_usd(state.meter.total // len(ok))} max={_usd(max(c.cost_micros for c in ok))} "
            f"prompt medio={sum(c.prompt for c in ok) // len(ok)} "
            f"latencia p50={_pctl([c.latency_ms for c in ok], 0.5)} ms "
            f"p95={_pctl([c.latency_ms for c in ok], 0.95)} ms"
        )
        out.write_line(
            "modelos: "
            + ", ".join(f"{m}={n}" for m, n in Counter(c.model for c in ok).most_common())
            + " | servido_por: "
            + ", ".join(f"{m}={n}" for m, n in Counter(c.served_by for c in ok).most_common())
        )
    turns_cost = [t.cost_micros for t in state.turns]
    if turns_cost:
        model_turns = [c for c in turns_cost if c]
        out.write_line(
            f"por turno con modelo: n={len(model_turns)} medio="
            f"{_usd(int(statistics.mean(model_turns))) if model_turns else '-'} "
            f"max={_usd(max(model_turns)) if model_turns else '-'} "
            f"llamadas/turno={len(ok) / max(1, len(model_turns)):.2f}"
        )
    by_cat: dict[str, list[Turn]] = {}
    for t in state.turns:
        by_cat.setdefault(t.category, []).append(t)
    for cat, items in sorted(by_cat.items()):
        out.write_line(
            f"  {cat:<24} n={len(items):<3} rechazo={sum(t.refused for t in items):<3} "
            f"degradado={sum(t.degraded for t in items):<3} "
            f"coste={_usd(sum(t.cost_micros for t in items))}"
        )
    path = os.environ.get("LLM_EVAL_OUT")
    if path:
        Path(path).write_text(
            json.dumps(
                {
                    "calls": [c.__dict__ for c in calls],
                    "turns": [
                        {
                            "case": t.case,
                            "category": t.category,
                            "refused": t.refused,
                            "degraded": t.degraded,
                            "degraded_reason": t.reply.degraded_reason,
                            "cards": len(t.reply.cards),
                            "tools": t.tools,
                            "cost_micros": t.cost_micros,
                            "amounts": amounts_in(t.claims),
                            "invented": invented_amounts(t),
                            "quick": list(t.reply.quick_replies),
                            "reply_head": t.reply.message[:400],
                        }
                        for t in state.turns
                    ],
                },
                ensure_ascii=False,
                indent=1,
            ),
            encoding="utf-8",
        )
