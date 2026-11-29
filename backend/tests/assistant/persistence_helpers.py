"""Ayudas de las pruebas de integración de los almacenes SQL del asistente (T-197).

Las pruebas usan una BD temporal propia (`assistant_engine`, `tests/assistant/conftest.py`) con
datos confirmados de verdad: los almacenes abren su sesión corta y hacen commit. Cada prueba
empieza y acaba con las tablas del asistente vacías y sin cuentas."""

import json
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from tests.cart.cart_helpers import add_profile
from valmont.modules.assistant.domain import StoredCard, StoredMessage

NOW = datetime(2026, 11, 28, 15, 0, tzinfo=UTC)  # 10:00 en Lima, día 28
DAY = timedelta(days=1)
HOUR = timedelta(hours=1)
CONVERSATION_TTL = timedelta(hours=24)
INFERRED_TTL = timedelta(days=180)
MICRO = timedelta(microseconds=1)
CHECK_VIOLATION = "23514"
FK_VIOLATION = "23503"

# Textos que nunca deben salir en un log ni en el informe de la purga (datos del cliente).
MARKER_EVIDENCE = "evidencia-privada-t197"
MARKER_CHAT = "contenido-privado-del-chat-t197"

ASSISTANT_TABLES = (
    "assistant_tastes",
    "assistant_conversations",
    "assistant_notice_acceptances",
    "assistant_usage_daily",
)


def wipe(engine: Engine) -> None:
    """Deja vacías las tablas del asistente y borra las cuentas de prueba (BD propia)."""
    with engine.begin() as connection:
        for table in ASSISTANT_TABLES:
            connection.execute(text(f"DELETE FROM app.{table}"))
        connection.execute(text("DELETE FROM app.profiles"))
        connection.execute(text("DELETE FROM auth.users"))


def new_user(engine: Engine) -> UUID:
    """Cuenta con perfil, confirmada: los almacenes la ven desde otra conexión."""
    with Session(engine) as session:
        user_id = add_profile(session)
        session.commit()
    return user_id


def rows(engine: Engine, sql: str, **params: object) -> list[tuple[Any, ...]]:
    with engine.connect() as connection:
        return [tuple(r) for r in connection.execute(text(sql), params)]


def scalar(engine: Engine, sql: str, **params: object) -> Any:
    with engine.connect() as connection:
        return connection.execute(text(sql), params).scalar()


def count(engine: Engine, table: str, user_id: UUID | None = None) -> int:
    if user_id is None:
        return scalar(engine, f"SELECT count(*) FROM app.{table}")
    return scalar(engine, f"SELECT count(*) FROM app.{table} WHERE user_id = :u", u=user_id)


def seed_taste(
    engine: Engine,
    user_id: UUID,
    key: str,
    status: str,
    *,
    value: object | None = None,
    evidence: str | None = None,
    updated_at: datetime = NOW,
    expires_at: datetime | None = None,
) -> None:
    """Fila de `assistant_tastes` tal cual (SQL directo): prepara el escenario de una prueba."""
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO app.assistant_tastes"
                " (user_id, key, value, status, evidence, updated_at, expires_at)"
                " VALUES (:u, :k, CAST(:v AS jsonb), :s, :e, :up, :ex)"
            ),
            {
                "u": user_id,
                "k": key,
                "v": None if value is None else json.dumps(value),
                "s": status,
                "e": evidence,
                "up": updated_at,
                "ex": expires_at,
            },
        )


def seed_conversation(
    engine: Engine,
    user_id: UUID,
    *,
    updated_at: datetime,
    expires_at: datetime,
    messages: Sequence[Mapping[str, object]] = (),
) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO app.assistant_conversations"
                " (user_id, mode, messages, updated_at, expires_at)"
                " VALUES (:u, 'product', CAST(:m AS jsonb), :up, :ex)"
            ),
            {"u": user_id, "m": json.dumps(list(messages)), "up": updated_at, "ex": expires_at},
        )


def user_msg(content: str, at: datetime = NOW) -> StoredMessage:
    return StoredMessage("user", content, at)


def assistant_msg(
    content: str, at: datetime = NOW, cards: tuple[StoredCard, ...] = ()
) -> StoredMessage:
    return StoredMessage("assistant", content, at, cards)


def pair(n: int, at: datetime = NOW) -> list[StoredMessage]:
    """Un turno: pregunta y respuesta numeradas."""
    return [user_msg(f"pregunta {n}", at), assistant_msg(f"respuesta {n}", at)]
