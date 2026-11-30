from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import Protocol
from uuid import UUID

from valmont.modules.audit.domain import (
    AuditActor,
    AuditEntry,
    AuditEntryNotFound,
    AuditItem,
    AuditRecord,
    AuditSummary,
    TooManyActorMatches,
)

ACTOR_MATCH_LIMIT = 50


class AuditRecorder(Protocol):
    """Puerto que reciben los casos de uso de otros módulos (modules.md §3, excepción 2)."""

    def record(self, entry: AuditEntry) -> None:
        """Registra la entrada en la transacción en curso de quien llama (AUDIT-R1)."""
        ...


@dataclass(frozen=True)
class AuditListRequest:
    occurred_from: date | None
    occurred_to: date | None
    action: str | None
    entity_type: str | None
    entity_id: str | None
    actor_id: UUID | None
    actor_q: str | None
    page: int
    page_size: int


@dataclass(frozen=True)
class AuditQuery:
    """Lo que recibe el lector; actor_ids: None = sin filtro, () = ninguno."""

    occurred_from: date | None
    occurred_to: date | None
    action: str | None
    entity_type: str | None
    entity_id: str | None
    actor_ids: tuple[UUID, ...] | None
    page: int
    page_size: int


@dataclass(frozen=True)
class AuditPage:
    items: tuple[AuditItem, ...]
    total: int
    page: int
    page_size: int


@dataclass(frozen=True)
class AuditFilters:
    actions: tuple[str, ...]
    entity_types: tuple[str, ...]


class AuditReader(Protocol):
    def list(self, query: AuditQuery) -> tuple[tuple[AuditSummary, ...], int]:
        """Filas de la página y total con los mismos filtros."""
        ...

    def get(self, entry_id: int) -> AuditRecord | None: ...

    def filters(self) -> AuditFilters: ...


class ActorLike(Protocol):
    """Lo satisface identity.ActorInfo; audit no importa identity (ciclo de carga)."""

    @property
    def user_id(self) -> UUID: ...

    @property
    def name(self) -> str | None: ...

    @property
    def email(self) -> str | None: ...


class ActorDirectory(Protocol):
    def describe(self, user_ids: Collection[UUID]) -> Mapping[UUID, ActorLike]: ...

    def find_ids(self, term: str, limit: int) -> Sequence[UUID]: ...


def _items(entries: Sequence[AuditSummary], actors: ActorDirectory) -> tuple[AuditItem, ...]:
    ids = {e.actor_id for e in entries if e.actor_id is not None}
    known = actors.describe(ids) if ids else {}  # una sola consulta por página
    items = []
    for entry in entries:
        actor = None
        if entry.actor_id is not None:  # perfil borrado: la fila no se oculta (AUDIT-R10)
            info = known.get(entry.actor_id)
            actor = AuditActor(
                entry.actor_id, info.name if info else None, info.email if info else None
            )
        items.append(AuditItem(entry, actor))
    return tuple(items)


class ListAuditLog:
    def __init__(self, reader: AuditReader, actors: ActorDirectory) -> None:
        self._reader = reader
        self._actors = actors

    def __call__(self, request: AuditListRequest) -> AuditPage:
        actor_ids: set[UUID] | None = None
        if request.actor_q:
            # Un id de más basta para saber que se pasa del límite, sin truncar en silencio.
            found = self._actors.find_ids(request.actor_q, ACTOR_MATCH_LIMIT + 1)
            if len(found) > ACTOR_MATCH_LIMIT:
                raise TooManyActorMatches
            actor_ids = set(found)
        if request.actor_id is not None:
            actor_ids = {request.actor_id} if actor_ids is None else actor_ids & {request.actor_id}
        if actor_ids is not None and not actor_ids:
            return AuditPage((), 0, request.page, request.page_size)
        entries, total = self._reader.list(
            AuditQuery(
                request.occurred_from,
                request.occurred_to,
                request.action,
                request.entity_type,
                request.entity_id,
                None if actor_ids is None else tuple(sorted(actor_ids, key=str)),
                request.page,
                request.page_size,
            )
        )
        return AuditPage(_items(entries, self._actors), total, request.page, request.page_size)


class GetAuditEntry:
    def __init__(self, reader: AuditReader, actors: ActorDirectory) -> None:
        self._reader = reader
        self._actors = actors

    def __call__(self, entry_id: int) -> AuditItem:
        record = self._reader.get(entry_id)
        if record is None:
            raise AuditEntryNotFound
        return _items([record], self._actors)[0]


class ListAuditFilters:
    def __init__(self, reader: AuditReader) -> None:
        self._reader = reader

    def __call__(self) -> AuditFilters:
        return self._reader.filters()
