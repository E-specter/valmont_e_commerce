"""Almacenes SQL de la memoria del asistente (SPEC assistant §6, R6, R7, R8, R10).

Cada operación abre y cierra su propia sesión corta. Todas las consultas filtran por el
`user_id` recibido. Nunca se registra `evidence` ni el contenido del chat. Las violaciones de
`CHECK` de la BD se propagan tal cual (no se enmascaran).
"""

import json
from collections.abc import Callable, Sequence
from datetime import date, datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    delete,
    func,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from valmont.modules.assistant.application import AcceptedNotice, Clock
from valmont.modules.assistant.domain import (
    Conversation,
    Inference,
    Mode,
    StoredCard,
    StoredMessage,
    Taste,
    TasteBook,
    TasteKey,
    TasteStatus,
)
from valmont.shared.db import Base

SessionFactory = Callable[[], Session]

INFERRED_TTL = timedelta(days=180)
CONVERSATION_TTL = timedelta(hours=24)
MAX_STORED_MESSAGES = 20
MAX_MESSAGES_BYTES = 65536  # CHECK ck_assistant_conversations_messages_size
_PROFILE_FK = "app.profiles.user_id"


class AssistantTasteRow(Base):
    __tablename__ = "assistant_tastes"
    __table_args__ = (
        Index(
            "ix_assistant_tastes_expires",
            "expires_at",
            postgresql_where=text("expires_at IS NOT NULL"),
        ),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey(_PROFILE_FK, ondelete="CASCADE"), primary_key=True
    )
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value: Mapped[Any | None] = mapped_column(JSONB(none_as_null=True))
    status: Mapped[str] = mapped_column(Text)
    evidence: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AssistantConversationRow(Base):
    __tablename__ = "assistant_conversations"
    __table_args__ = (Index("ix_assistant_conversations_expires", "expires_at"),)

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey(_PROFILE_FK, ondelete="CASCADE"), primary_key=True
    )
    mode: Mapped[str] = mapped_column(Text)
    product_slug: Mapped[str | None] = mapped_column(Text)
    messages: Mapped[Any] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class AssistantNoticeAcceptanceRow(Base):
    __tablename__ = "assistant_notice_acceptances"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey(_PROFILE_FK, ondelete="CASCADE"), primary_key=True
    )
    version: Mapped[str] = mapped_column(Text, primary_key=True)
    accepted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class AssistantUsageDailyRow(Base):
    __tablename__ = "assistant_usage_daily"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    cost_usd_micros: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    calls: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    degraded_calls: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    out_of_scope_calls: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def _taste(row: AssistantTasteRow) -> Taste:
    return Taste(
        TasteKey(row.key),
        row.value,
        TasteStatus(row.status),
        row.evidence,
        row.updated_at,
        row.expires_at,
    )


class SqlTasteStore:
    def __init__(self, session_factory: SessionFactory) -> None:
        self._sf = session_factory

    def list(self, user_id: UUID, now: datetime) -> TasteBook:
        stmt = (
            select(AssistantTasteRow)
            .where(
                AssistantTasteRow.user_id == user_id,
                (AssistantTasteRow.expires_at.is_(None)) | (AssistantTasteRow.expires_at > now),
            )
            .order_by(AssistantTasteRow.key)
        )
        with self._sf() as session:
            return TasteBook(tuple(_taste(r) for r in session.scalars(stmt)))

    @staticmethod
    def _drop_expired(session: Session, user_id: UUID, now: datetime) -> None:
        session.execute(
            delete(AssistantTasteRow).where(
                AssistantTasteRow.user_id == user_id,
                AssistantTasteRow.status == "inferred",
                AssistantTasteRow.expires_at <= now,
            )
        )

    def upsert_confirmed(self, user_id: UUID, key: TasteKey, value: object, now: datetime) -> Taste:
        fields = {
            "value": value,
            "status": "confirmed",
            "evidence": None,
            "updated_at": now,
            "expires_at": None,
        }
        stmt = (
            pg_insert(AssistantTasteRow)
            .values(user_id=user_id, key=key.value, created_at=now, **fields)
            .on_conflict_do_update(index_elements=["user_id", "key"], set_=fields)
            .returning(AssistantTasteRow)
        )
        with self._sf() as session, session.begin():
            self._drop_expired(session, user_id, now)
            return _taste(session.execute(stmt).scalar_one())

    def upsert_inferred(self, user_id: UUID, inference: Inference, now: datetime) -> bool:
        fields = {
            "value": inference.value,
            "status": "inferred",
            "evidence": inference.evidence,
            "updated_at": now,
            "expires_at": now + INFERRED_TTL,
        }
        stmt = (
            pg_insert(AssistantTasteRow)
            .values(user_id=user_id, key=inference.key.value, created_at=now, **fields)
            .on_conflict_do_update(
                index_elements=["user_id", "key"],
                set_=fields,
                where=AssistantTasteRow.status == "inferred",  # no pisa confirmed ni rejected
            )
            .returning(AssistantTasteRow.key)
        )
        with self._sf() as session, session.begin():
            self._drop_expired(session, user_id, now)
            return session.execute(stmt).first() is not None

    def remove(self, user_id: UUID, key: TasteKey, now: datetime) -> None:
        mine = (AssistantTasteRow.user_id == user_id, AssistantTasteRow.key == key.value)
        with self._sf() as session, session.begin():
            self._drop_expired(session, user_id, now)
            rejected = session.execute(
                update(AssistantTasteRow)
                .where(*mine, AssistantTasteRow.status == "inferred")
                .values(
                    status="rejected", value=None, evidence=None, expires_at=None, updated_at=now
                )
            )
            if rejected.rowcount == 0:
                session.execute(delete(AssistantTasteRow).where(*mine))

    def clear(self, user_id: UUID) -> int:
        with self._sf() as session, session.begin():
            result = session.execute(
                delete(AssistantTasteRow).where(AssistantTasteRow.user_id == user_id)
            )
            return result.rowcount


def _dump(message: StoredMessage) -> dict[str, object]:
    return {
        "role": message.role,
        "content": message.content,
        "at": message.at.isoformat(),
        "cards": [{"slug": c.slug, "reason": c.reason} for c in message.cards],
    }


def _load(raw: dict[str, Any]) -> StoredMessage:
    return StoredMessage(
        raw["role"],
        raw["content"],
        datetime.fromisoformat(raw["at"]),
        tuple(StoredCard(c["slug"], c["reason"]) for c in raw["cards"]),
    )


def _conversation(row: AssistantConversationRow) -> Conversation:
    return Conversation(
        Mode(row.mode),
        row.product_slug,
        tuple(_load(m) for m in row.messages),
        row.created_at,
        row.updated_at,
        row.expires_at,
    )


class SqlConversationStore:
    def __init__(self, session_factory: SessionFactory) -> None:
        self._sf = session_factory

    def get(self, user_id: UUID, now: datetime) -> Conversation | None:
        stmt = select(AssistantConversationRow).where(
            AssistantConversationRow.user_id == user_id, AssistantConversationRow.expires_at > now
        )
        with self._sf() as session:
            row = session.scalars(stmt).first()
            return None if row is None else _conversation(row)

    def append(
        self,
        user_id: UUID,
        mode: Mode,
        product_slug: str | None,
        messages: Sequence[StoredMessage],
        now: datetime,
    ) -> Conversation:
        mine = AssistantConversationRow.user_id == user_id
        with self._sf() as session, session.begin():
            session.execute(
                delete(AssistantConversationRow).where(
                    mine, AssistantConversationRow.expires_at <= now
                )
            )
            # La fila vacía hace que FOR UPDATE serialice también el primer mensaje.
            session.execute(
                pg_insert(AssistantConversationRow)
                .values(
                    user_id=user_id,
                    mode=mode.value,
                    product_slug=product_slug,
                    messages=[],
                    created_at=now,
                    updated_at=now,
                    expires_at=now + CONVERSATION_TTL,
                )
                .on_conflict_do_nothing(index_elements=["user_id"])
            )
            row = session.execute(
                select(AssistantConversationRow).where(mine).with_for_update()
            ).scalar_one()
            kept = [*row.messages, *(_dump(m) for m in messages)][-MAX_STORED_MESSAGES:]
            # El CHECK mide `messages::text` de Postgres (con espacios tras `:` y `,`).
            while len(kept) > 1 and len(json.dumps(kept, ensure_ascii=False).encode()) * 1.1 > (
                MAX_MESSAGES_BYTES
            ):
                kept.pop(0)
            row.mode = mode.value
            row.product_slug = product_slug
            row.messages = kept
            row.updated_at = now
            row.expires_at = now + CONVERSATION_TTL
            session.flush()
            return _conversation(row)

    def delete(self, user_id: UUID) -> bool:
        with self._sf() as session, session.begin():
            result = session.execute(
                delete(AssistantConversationRow).where(AssistantConversationRow.user_id == user_id)
            )
            return result.rowcount > 0


class SqlNoticeStore:
    def __init__(self, session_factory: SessionFactory) -> None:
        self._sf = session_factory

    def accepted(self, user_id: UUID) -> tuple[AcceptedNotice, ...]:
        row = AssistantNoticeAcceptanceRow
        stmt = (
            select(row.version, row.accepted_at)
            .where(row.user_id == user_id)
            .order_by(row.accepted_at, row.version)
        )
        with self._sf() as session:
            return tuple(AcceptedNotice(v, at) for v, at in session.execute(stmt))

    def accept(self, user_id: UUID, version: str, now: datetime) -> AcceptedNotice:
        row = AssistantNoticeAcceptanceRow
        with self._sf() as session, session.begin():
            session.execute(
                pg_insert(row)
                .values(user_id=user_id, version=version, accepted_at=now)
                .on_conflict_do_nothing(index_elements=["user_id", "version"])
            )
            at = session.scalar(
                select(row.accepted_at).where(row.user_id == user_id, row.version == version)
            )
            assert at is not None
            return AcceptedNotice(version, at)


class SqlBudget:
    def __init__(self, session_factory: SessionFactory, limit_usd: float, clock: Clock) -> None:
        self._sf = session_factory
        self._limit_micros = round(limit_usd * 1_000_000)
        self._clock = clock

    def exhausted(self, now: datetime) -> bool:
        stmt = select(AssistantUsageDailyRow.cost_usd_micros).where(
            AssistantUsageDailyRow.day == self._clock.lima_today()
        )
        with self._sf() as session:
            return (session.scalar(stmt) or 0) >= self._limit_micros

    def record(
        self, cost_usd_micros: int, *, degraded: bool, out_of_scope: bool, now: datetime
    ) -> None:
        row = AssistantUsageDailyRow
        stmt = pg_insert(row).values(
            day=self._clock.lima_today(),
            cost_usd_micros=cost_usd_micros,
            calls=1,
            degraded_calls=int(degraded),
            out_of_scope_calls=int(out_of_scope),
            updated_at=now,
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=["day"],
            set_={
                "cost_usd_micros": row.cost_usd_micros + stmt.excluded.cost_usd_micros,
                "calls": row.calls + 1,
                "degraded_calls": row.degraded_calls + stmt.excluded.degraded_calls,
                "out_of_scope_calls": row.out_of_scope_calls + stmt.excluded.out_of_scope_calls,
                "updated_at": now,
            },
        )
        with self._sf() as session, session.begin():
            session.execute(stmt)
