"""Límites de uso y circuito del proveedor (SPEC assistant R8).

shortcut: contadores y circuito en memoria, por proceso (H-A2). Con varios procesos o réplicas
cada uno cuenta aparte y los límites se multiplican; si se despliega con más de uno, moverlos a
Redis o a la BD.
"""

import math
import threading
from collections import deque
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID

from valmont.modules.assistant.adapters.clock import _LIMA, SystemClock
from valmont.modules.assistant.application import CircuitBreaker, Clock, UsageLimiter
from valmont.modules.assistant.domain import RateLimited

_MINUTE = timedelta(minutes=1)


def _secs(delta: timedelta) -> int:
    return max(1, math.ceil(delta.total_seconds()))


class InMemoryUsageLimiter:
    def __init__(
        self, user_per_min: int, user_per_day: int, global_per_min: int, clock: Clock
    ) -> None:
        self._user_per_min = user_per_min
        self._user_per_day = user_per_day
        self._global_per_min = global_per_min
        self._clock = clock
        self._lock = threading.Lock()
        self._user_min: dict[UUID, deque[datetime]] = {}
        self._user_day: dict[UUID, int] = {}
        self._day: date | None = None
        self._global: deque[datetime] = deque()

    @staticmethod
    def _prune(window: deque[datetime], now: datetime) -> None:
        while window and now - window[0] >= _MINUTE:
            window.popleft()

    def hit(self, user_id: UUID) -> None:
        """Cuenta una solicitud o lanza `RateLimited`; las rechazadas no cuentan."""
        with self._lock:
            now = self._clock.now()
            today = self._clock.lima_today()
            if today != self._day:  # reinicio a las 00:00 de Lima: el día viejo se descarta
                self._day = today
                self._user_day.clear()
            self._prune(self._global, now)
            for uid in [u for u, w in self._user_min.items() if self._purge(w, now)]:
                del self._user_min[uid]
            window = self._user_min.setdefault(user_id, deque())

            if len(window) >= self._user_per_min:
                raise RateLimited(_secs(window[0] + _MINUTE - now), "minute")
            if self._user_day.get(user_id, 0) >= self._user_per_day:
                midnight = datetime.combine(today + timedelta(days=1), time(), tzinfo=_LIMA)
                raise RateLimited(_secs(midnight - now), "day")
            if len(self._global) >= self._global_per_min:
                raise RateLimited(_secs(self._global[0] + _MINUTE - now), "global")

            window.append(now)
            self._global.append(now)
            self._user_day[user_id] = self._user_day.get(user_id, 0) + 1

    def _purge(self, window: deque[datetime], now: datetime) -> bool:
        self._prune(window, now)
        return not window


class InMemoryCircuitBreaker:
    """Cerrado → abierto (N fallos en `window_s`) → semiabierto (una prueba) → cerrado."""

    def __init__(
        self, clock: Clock, failures: int = 5, window_s: int = 60, open_s: int = 30
    ) -> None:
        self._clock = clock
        self._failures = failures
        self._window = timedelta(seconds=window_s)
        self._open = timedelta(seconds=open_s)
        self._lock = threading.Lock()
        self._fails: deque[datetime] = deque()
        self._opened_at: datetime | None = None
        self._probing_since: datetime | None = None

    def allow(self) -> bool:
        with self._lock:
            now = self._clock.now()
            if self._opened_at is None:
                return True
            if now - self._opened_at < self._open:
                return False
            # Semiabierto: una sola prueba; si nunca informa, otra se permite pasado `open_s`.
            if self._probing_since is not None and now - self._probing_since < self._open:
                return False
            self._probing_since = now
            return True

    def record(self, ok: bool) -> None:
        with self._lock:
            now = self._clock.now()
            if ok:
                self._fails.clear()
                self._opened_at = self._probing_since = None
                return
            if self._probing_since is not None:  # falló la prueba: vuelve a abrirse
                self._opened_at, self._probing_since = now, None
                return
            self._fails.append(now)
            while self._fails and now - self._fails[0] > self._window:
                self._fails.popleft()
            if len(self._fails) >= self._failures:
                self._opened_at = now
                self._fails.clear()


def get_limits(settings: Any) -> tuple[UsageLimiter, CircuitBreaker]:
    """Los valores salen de `Settings` (SPEC §8); sin el campo, el de la SPEC."""
    clock = SystemClock()
    limiter = InMemoryUsageLimiter(
        getattr(settings, "assistant_user_per_min", 10),
        getattr(settings, "assistant_user_per_day", 100),
        getattr(settings, "assistant_global_per_min", 60),
        clock,
    )
    return limiter, InMemoryCircuitBreaker(clock)
