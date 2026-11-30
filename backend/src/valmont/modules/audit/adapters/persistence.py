from dataclasses import asdict
from datetime import UTC, date, datetime, time, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ColumnElement,
    DateTime,
    Identity,
    Index,
    Text,
    func,
    insert,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, Session, mapped_column

from valmont.modules.audit.application import AuditFilters, AuditQuery
from valmont.modules.audit.domain import AuditEntry, AuditRecord, AuditSummary
from valmont.shared.db import Base
from valmont.shared.logs import request_id_var

# none_as_null: un None de Python es NULL de SQL, no el JSON 'null' (que burlaría el CHECK).
_Json = JSONB(none_as_null=True)

_LIMA = timezone(timedelta(hours=-5))  # D-015: UTC-5 fijo
_MAX_ID = 2**63 - 1  # bigint: un id mayor no puede existir y no se consulta
_FILTER_LIMIT = 200


class AuditLogRow(Base):
    """app.audit_log (SPEC audit §6). Solo inserción: los triggers de la migración 0003 rechazan
    UPDATE, DELETE y TRUNCATE."""

    __tablename__ = "audit_log"
    __table_args__ = (
        CheckConstraint(r"action ~ '^[a-z]+\.[a-z_]+$'", name="action"),
        CheckConstraint("before IS NOT NULL OR after IS NOT NULL", name="before_or_after"),
        Index("ix_audit_log_entity", "entity_type", "entity_id", "occurred_at"),
        Index("ix_audit_log_occurred_at", "occurred_at"),
        Index("ix_audit_log_action_occurred_at", "action", text("occurred_at DESC")),
        Index(
            "ix_audit_log_actor_id_occurred_at",
            "actor_id",
            text("occurred_at DESC"),
            postgresql_where=text("actor_id IS NOT NULL"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    action: Mapped[str] = mapped_column(Text)
    entity_type: Mapped[str] = mapped_column(Text)
    entity_id: Mapped[str] = mapped_column(Text)
    actor_id: Mapped[UUID | None]
    actor_role: Mapped[str | None] = mapped_column(Text)
    request_id: Mapped[str | None] = mapped_column(Text)
    before: Mapped[dict[str, Any] | None] = mapped_column(_Json)
    after: Mapped[dict[str, Any] | None] = mapped_column(_Json)


class SqlAuditRecorder:
    def __init__(self, session: Session) -> None:
        self._session = session

    def record(self, entry: AuditEntry) -> None:
        # AUDIT-R1: sin commit propio; la fila se confirma o se deshace con la operación auditada.
        request_id = request_id_var.get()  # AUDIT-R4; "-" es el valor fuera de una solicitud
        self._session.execute(
            insert(AuditLogRow).values(
                **asdict(entry), request_id=None if request_id == "-" else request_id
            )
        )


def _lima_midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=_LIMA).astimezone(UTC)


_SUMMARY = (
    AuditLogRow.id,
    AuditLogRow.occurred_at,
    AuditLogRow.action,
    AuditLogRow.entity_type,
    AuditLogRow.entity_id,
    AuditLogRow.actor_id,
    AuditLogRow.actor_role,
)


class SqlAuditReader:
    """Solo SELECT (AUDIT-R7). El listado nunca trae before, after ni request_id."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def list(self, query: AuditQuery) -> tuple[tuple[AuditSummary, ...], int]:
        conditions: list[ColumnElement[bool]] = []
        if query.occurred_from is not None:
            conditions.append(AuditLogRow.occurred_at >= _lima_midnight(query.occurred_from))
        if query.occurred_to is not None:
            conditions.append(
                AuditLogRow.occurred_at < _lima_midnight(query.occurred_to + timedelta(days=1))
            )
        for column, value in (
            (AuditLogRow.action, query.action),
            (AuditLogRow.entity_type, query.entity_type),
            (AuditLogRow.entity_id, query.entity_id),
        ):
            if value is not None:
                conditions.append(column == value)
        if query.actor_ids is not None:
            conditions.append(AuditLogRow.actor_id.in_(query.actor_ids))
        total = self._session.execute(
            select(func.count()).select_from(AuditLogRow).where(*conditions)
        ).scalar_one()
        rows = self._session.execute(
            select(*_SUMMARY)
            .where(*conditions)
            .order_by(AuditLogRow.occurred_at.desc(), AuditLogRow.id.desc())
            .limit(query.page_size)
            .offset((query.page - 1) * query.page_size)
        ).all()
        return tuple(AuditSummary(*row) for row in rows), total

    def get(self, entry_id: int) -> AuditRecord | None:
        if not 1 <= entry_id <= _MAX_ID:
            return None
        row = self._session.execute(
            select(*_SUMMARY, AuditLogRow.request_id, AuditLogRow.before, AuditLogRow.after).where(
                AuditLogRow.id == entry_id
            )
        ).one_or_none()
        return None if row is None else AuditRecord(*row)

    def filters(self) -> AuditFilters:
        def distinct(column: Any) -> tuple[str, ...]:
            stmt = select(column).distinct().order_by(column).limit(_FILTER_LIMIT)
            return tuple(self._session.scalars(stmt))

        return AuditFilters(distinct(AuditLogRow.action), distinct(AuditLogRow.entity_type))
