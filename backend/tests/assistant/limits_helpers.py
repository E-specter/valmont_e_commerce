"""Ayudas de las pruebas de límites y circuito (T-184): hilos simultáneos y tamaño en memoria."""

import sys
import threading
from collections import deque
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime

# 2026-11-29 05:00:00Z = 00:00 de Lima del 29 (America/Lima es UTC-5 todo el año).
LIMA_MIDNIGHT_29 = datetime(2026, 11, 29, 5, 0, tzinfo=UTC)


def run_together[T](count: int, work: Callable[[int], T]) -> list[T]:
    """Lanza `count` hilos que arrancan a la vez (barrera) y devuelve el resultado de cada uno."""
    barrier = threading.Barrier(count)

    def job(index: int) -> T:
        barrier.wait()
        return work(index)

    previous = sys.getswitchinterval()
    sys.setswitchinterval(1e-6)  # más cambios de hilo: si hay carrera, aflora
    try:
        with ThreadPoolExecutor(max_workers=count) as pool:
            return list(pool.map(job, range(count)))
    finally:
        sys.setswitchinterval(previous)


def deep_size(root: object) -> int:
    """Bytes alcanzables desde `root` (contenedores y atributos), sin nombres internos."""
    seen: set[int] = set()
    pending: list[object] = [root]
    total = 0
    while pending:
        obj = pending.pop()
        if id(obj) in seen:
            continue
        seen.add(id(obj))
        total += sys.getsizeof(obj)
        if isinstance(obj, dict):
            pending += list(obj.keys()) + list(obj.values())
        elif isinstance(obj, list | tuple | set | frozenset | deque):
            pending += list(obj)
        elif hasattr(obj, "__dict__") and not isinstance(obj, type):
            pending.append(vars(obj))
        slots = getattr(type(obj), "__slots__", ())
        pending += [getattr(obj, s) for s in slots if isinstance(s, str) and hasattr(obj, s)]
    return total
