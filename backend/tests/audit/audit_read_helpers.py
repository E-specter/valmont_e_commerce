"""Ayudas de la lectura del registro (T-225d y T-225e): filas de `app.audit_log` con fecha, actor y
cuerpos a medida (la tabla no admite UPDATE ni DELETE, así que todo vive en la transacción de la
prueba y se deshace al terminar), y un lector y un directorio de actores falsos. Datos ficticios."""

import json
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import text
from sqlalchemy.orm import Session

from valmont.modules.audit.application import AuditFilters, AuditQuery
from valmont.modules.audit.domain import AuditRecord, AuditSummary

LOG = "/api/v1/audit/log"
FILTERS = "/api/v1/audit/filters"
SUMMARY_KEYS = {"id", "occurred_at", "action", "entity_type", "entity_id", "actor", "actor_role"}
DETAIL_KEYS = SUMMARY_KEYS | {"request_id", "before", "after"}
PAGE_KEYS = {"items", "total", "page", "page_size"}
ACTOR_KEYS = {"id", "name", "email"}
SUMMARY_FIELDS = {"occurred_at", "action", "entity_type", "entity_id", "actor_id", "actor_role"}


def word() -> str:
    """Etiqueta única de letras minúsculas (válida en una acción y en un nombre)."""
    return "".join(chr(ord("a") + int(c, 16)) for c in uuid4().hex[:12])


def utc(day: int, hour: int = 12, minute: int = 0, month: int = 3) -> datetime:
    return datetime(2026, month, day, hour, minute, tzinfo=UTC)


def add_audit(
    session: Session,
    *,
    entity_type: str,
    action: str = "orders.status_changed",
    entity_id: str | None = None,
    actor_id: UUID | None = None,
    actor_role: str | None = None,
    occurred_at: datetime | None = None,
    request_id: str | None = None,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> int:
    """Inserta una fila (como el rol propietario) y devuelve su `id`."""
    if before is None and after is None:
        after = {"n": 1}  # la BD exige uno de los dos (AUDIT-R6)
    return session.execute(
        text(
            "INSERT INTO app.audit_log (occurred_at, action, entity_type, entity_id, actor_id,"
            " actor_role, request_id, before, after)"
            " VALUES (COALESCE(:at, now()), :action, :etype, :eid, :actor, :role, :req,"
            " CAST(:before AS jsonb), CAST(:after AS jsonb)) RETURNING id"
        ),
        {
            "at": occurred_at,
            "action": action,
            "etype": entity_type,
            "eid": entity_id or uuid4().hex,
            "actor": actor_id,
            "role": actor_role,
            "req": request_id,
            "before": None if before is None else json.dumps(before),
            "after": None if after is None else json.dumps(after),
        },
    ).scalar_one()


def count_all(session: Session) -> int:
    return session.scalar(text("SELECT count(*) FROM app.audit_log"))


def query(**changes: Any) -> AuditQuery:
    fields: dict[str, Any] = {
        "occurred_from": None,
        "occurred_to": None,
        "action": None,
        "entity_type": None,
        "entity_id": None,
        "actor_ids": None,
        "page": 1,
        "page_size": 20,
    }
    return AuditQuery(**{**fields, **changes})


def summary(entry_id: int, **changes: Any) -> AuditSummary:
    fields: dict[str, Any] = {
        "id": entry_id,
        "occurred_at": utc(1),
        "action": "orders.status_changed",
        "entity_type": "order",
        "entity_id": "o-1",
        "actor_id": None,
        "actor_role": None,
    }
    return AuditSummary(**{**fields, **changes})


def record(entry_id: int, **changes: Any) -> AuditRecord:
    base = summary(entry_id, **{k: v for k, v in changes.items() if k in SUMMARY_FIELDS})
    extra = {"request_id": None, "before": None, "after": {"n": 1}}
    extra |= {k: v for k, v in changes.items() if k in extra}
    return AuditRecord(**base.__dict__, **extra)


@dataclass(frozen=True)
class Person:
    user_id: UUID
    name: str | None
    email: str | None


class FakeReader:
    """Lector en memoria: guarda las consultas recibidas y devuelve lo que se le dio."""

    def __init__(
        self,
        rows: Sequence[AuditSummary] = (),
        total: int | None = None,
        detail: AuditRecord | None = None,
        filters: AuditFilters | None = None,
    ) -> None:
        self.rows = tuple(rows)
        self.total = len(self.rows) if total is None else total
        self.detail = detail
        self._filters = filters or AuditFilters((), ())
        self.queries: list[AuditQuery] = []
        self.gets: list[int] = []

    def list(self, query: AuditQuery) -> tuple[tuple[AuditSummary, ...], int]:
        self.queries.append(query)
        return self.rows, self.total

    def get(self, entry_id: int) -> AuditRecord | None:
        self.gets.append(entry_id)
        return self.detail

    def filters(self) -> AuditFilters:
        return self._filters


@dataclass
class FakeActors:
    """Directorio de actores falso: `find_ids` respeta el límite que se le pide."""

    people: Mapping[UUID, Person] = field(default_factory=dict)
    matches: Sequence[UUID] = ()
    describes: list[frozenset[UUID]] = field(default_factory=list)
    finds: list[tuple[str, int]] = field(default_factory=list)

    def describe(self, user_ids: Collection[UUID]) -> Mapping[UUID, Person]:
        self.describes.append(frozenset(user_ids))
        return {u: self.people[u] for u in user_ids if u in self.people}

    def find_ids(self, term: str, limit: int) -> Sequence[UUID]:
        self.finds.append((term, limit))
        return list(self.matches)[:limit]
