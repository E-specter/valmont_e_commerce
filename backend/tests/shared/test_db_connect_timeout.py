"""T-224: con la BD inalcanzable la conexión falla en ~10 s, no en el tiempo límite de TCP."""

import socket
import threading
import time
from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, text

from valmont.shared import db
from valmont.shared.config import Settings

DEADLINE = 15  # el tope es 10 s; 5 s de margen para el arranque y el reloj


def point_engine_at(monkeypatch: pytest.MonkeyPatch, url: str) -> None:
    monkeypatch.setattr(db, "get_settings", lambda: Settings(_env_file=None, database_url=url))
    db.get_engine.cache_clear()


@pytest.fixture(autouse=True)
def fresh_engine_cache() -> Iterator[None]:
    db.get_engine.cache_clear()
    yield
    db.get_engine.cache_clear()  # ninguna conexión llegó a abrirse: no hay nada que liberar


def test_get_engine_passes_connect_timeout_10_to_the_driver(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: dict[str, object] = {}

    def fake_create_engine(url: str, **kwargs: object) -> object:
        seen.update(kwargs, url=url)
        return object()

    monkeypatch.setattr(db, "create_engine", fake_create_engine)
    point_engine_at(monkeypatch, "postgresql+psycopg://u:p@localhost/x")

    db.get_engine()

    assert seen["connect_args"] == {"connect_timeout": 10}
    # lo anterior no se pierde
    assert seen["pool_pre_ping"] is True
    assert seen["hide_parameters"] is True


def test_the_real_engine_hands_connect_timeout_to_psycopg(monkeypatch: pytest.MonkeyPatch) -> None:
    point_engine_at(monkeypatch, "postgresql+psycopg://u:p@localhost/x")
    engine: Engine = db.get_engine()
    captured: dict[str, object] = {}

    def fake_connect(*args: object, **kwargs: object) -> None:
        captured.update(kwargs)
        raise RuntimeError("no conecta: solo se inspeccionan los argumentos")

    monkeypatch.setattr(engine.dialect.loaded_dbapi, "connect", fake_connect)

    with pytest.raises(Exception, match="solo se inspeccionan"), engine.connect():
        pass

    assert captured["connect_timeout"] == 10


def test_a_database_that_accepts_the_socket_but_never_answers_fails_in_about_10_seconds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Un puerto que acepta TCP (la cola del sistema) y nunca habla PostgreSQL: sin tiempo límite,
    # la conexión esperaría para siempre. Determinista y sin red externa.
    server = socket.socket()
    server.bind(("127.0.0.1", 0))
    server.listen(5)
    port = server.getsockname()[1]
    point_engine_at(monkeypatch, f"postgresql+psycopg://u:p@127.0.0.1:{port}/x")
    outcome: dict[str, object] = {}

    def connect() -> None:
        started = time.monotonic()
        try:
            with db.get_engine().connect() as connection:
                connection.execute(text("SELECT 1"))
        except Exception as exc:
            outcome["error"] = exc
        outcome["seconds"] = time.monotonic() - started

    worker = threading.Thread(target=connect, daemon=True)
    try:
        worker.start()
        worker.join(DEADLINE)

        assert not worker.is_alive(), "la conexión sigue colgada: falta connect_timeout"
        assert "error" in outcome
        assert 5 <= float(str(outcome["seconds"])) < DEADLINE  # no es un rechazo inmediato
    finally:
        server.close()


def test_an_unreachable_host_fails_within_the_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    # 10.255.255.1 no responde (o la red lo rechaza al instante): en ambos casos < DEADLINE.
    point_engine_at(monkeypatch, "postgresql+psycopg://u:p@10.255.255.1:5432/x")
    outcome: dict[str, object] = {}

    def connect() -> None:
        started = time.monotonic()
        try:
            with db.get_engine().connect():
                pass
        except Exception as exc:
            outcome["error"] = exc
        outcome["seconds"] = time.monotonic() - started

    worker = threading.Thread(target=connect, daemon=True)
    worker.start()
    worker.join(DEADLINE)

    assert not worker.is_alive(), "la conexión sigue colgada: falta connect_timeout"
    assert "error" in outcome
