"""Lectura del registro de auditoría en el backoffice (audit SPEC §13, T-225e).

Solo GET y solo administrador (AUDIT-R7). Leer no inserta nada y `before`/`after` nunca van a logs.
"""

from datetime import UTC, date, datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Path, Query, Response
from pydantic import AfterValidator, BaseModel

from valmont.modules.audit.adapters.persistence import SqlAuditReader
from valmont.modules.audit.application import (
    ActorDirectory,
    AuditFilters,
    AuditListRequest,
    AuditReader,
    GetAuditEntry,
    ListAuditFilters,
    ListAuditLog,
)
from valmont.modules.audit.domain import (
    AuditEntryNotFound,
    AuditItem,
    AuditRecord,
    TooManyActorMatches,
)

# Excepción 7 de modules.md §3: el proveedor de ActorDirectory de identity y su require_admin.
from valmont.modules.identity.adapters.http import require_admin
from valmont.modules.identity.adapters.wiring import get_actor_directory
from valmont.shared.db import SessionDep
from valmont.shared.errors import ERROR_RESPONSES, AppError
from valmont.shared.text import has_unsafe_chars

router = APIRouter(
    prefix="/api/v1/audit",
    tags=["audit"],
    dependencies=[Depends(require_admin)],  # AUDIT-R7 / RF13.02
)

_MIN_DAY = date(2000, 1, 1)
_MAX_DAY = date(2100, 12, 31)
_MAX_ID = 2**63 - 1
_ACTION = r"^[a-z]+\.[a-z_]+$"  # AUDIT-R3

UtcDatetime = Annotated[datetime, AfterValidator(lambda value: value.astimezone(UTC))]


class AuditActorOut(BaseModel):
    id: UUID
    name: str | None
    email: str | None


class AuditItemOut(BaseModel):
    id: int
    occurred_at: UtcDatetime
    action: str
    entity_type: str
    entity_id: str
    actor: AuditActorOut | None  # null = Sistema (AUDIT-R10)
    actor_role: str | None

    @classmethod
    def from_domain(cls, item: AuditItem) -> AuditItemOut:
        e = item.entry
        return cls(
            id=e.id,
            occurred_at=e.occurred_at,
            action=e.action,
            entity_type=e.entity_type,
            entity_id=e.entity_id,
            actor=(
                None
                if item.actor is None
                else AuditActorOut(
                    id=item.actor.user_id, name=item.actor.name, email=item.actor.email
                )
            ),
            actor_role=e.actor_role,
        )


class AuditDetailOut(AuditItemOut):
    request_id: str | None
    before: dict[str, Any] | None
    after: dict[str, Any] | None

    @classmethod
    def from_domain(cls, item: AuditItem) -> AuditDetailOut:
        record = item.entry
        assert isinstance(record, AuditRecord)  # GetAuditEntry siempre trae el detalle
        return cls(
            **AuditItemOut.from_domain(item).model_dump(),
            request_id=record.request_id,
            before=record.before,
            after=record.after,
        )


class AuditPageOut(BaseModel):
    items: list[AuditItemOut]
    total: int
    page: int
    page_size: int


class AuditFiltersOut(BaseModel):
    actions: list[str]
    entity_types: list[str]

    @classmethod
    def from_domain(cls, f: AuditFilters) -> AuditFiltersOut:
        return cls(actions=list(f.actions), entity_types=list(f.entity_types))


# --- Proveedores ---


def get_audit_reader(session: SessionDep) -> AuditReader:
    return SqlAuditReader(session)


ReaderDep = Annotated[AuditReader, Depends(get_audit_reader)]
ActorsDep = Annotated[ActorDirectory, Depends(get_actor_directory)]


def get_list_audit_log(reader: ReaderDep, actors: ActorsDep) -> ListAuditLog:
    return ListAuditLog(reader, actors)


def get_get_audit_entry(reader: ReaderDep, actors: ActorsDep) -> GetAuditEntry:
    return GetAuditEntry(reader, actors)


def get_list_audit_filters(reader: ReaderDep) -> ListAuditFilters:
    return ListAuditFilters(reader)


def _invalid(field: str, msg: str, type_: str = "value_error") -> AppError:
    detail = [{"loc": ["query", field], "type": type_, "msg": msg}]
    return AppError("validation_error", "Datos de entrada no válidos.", 422, detail)


_LIST_ERRORS = {s: ERROR_RESPONSES[s] for s in (401, 403, 422, 503)}
_DETAIL_ERRORS = {s: ERROR_RESPONSES[s] for s in (401, 403, 404, 422, 503)}
_FILTERS_ERRORS = {s: ERROR_RESPONSES[s] for s in (401, 403, 503)}


# `/filters` va antes de `/log/{entry_id}`.
@router.get("/filters", response_model=AuditFiltersOut, responses=_FILTERS_ERRORS)
def get_filters(
    use_case: Annotated[ListAuditFilters, Depends(get_list_audit_filters)], response: Response
) -> AuditFiltersOut:
    response.headers["Cache-Control"] = "no-store"
    return AuditFiltersOut.from_domain(use_case())


@router.get("/log", response_model=AuditPageOut, responses=_LIST_ERRORS)
def list_log(
    use_case: Annotated[ListAuditLog, Depends(get_list_audit_log)],
    response: Response,
    occurred_from: Annotated[date | None, Query(ge=_MIN_DAY, le=_MAX_DAY)] = None,
    occurred_to: Annotated[date | None, Query(ge=_MIN_DAY, le=_MAX_DAY)] = None,
    action: Annotated[str | None, Query(max_length=80, pattern=_ACTION)] = None,
    entity_type: Annotated[str | None, Query(min_length=1, max_length=60)] = None,
    entity_id: Annotated[str | None, Query(min_length=1, max_length=120)] = None,
    actor_id: Annotated[UUID | None, Query()] = None,
    actor_q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 20,
) -> AuditPageOut:
    response.headers["Cache-Control"] = "no-store"
    for name, value in (
        ("entity_type", entity_type),
        ("entity_id", entity_id),
        ("actor_q", actor_q),
    ):
        if value and has_unsafe_chars(value):
            raise _invalid(name, "Caracteres no permitidos.")
    if entity_id is not None and entity_type is None:  # para usar ix_audit_log_entity
        raise _invalid("entity_id", "entity_id exige entity_type.", "missing_dependency")
    try:
        result = use_case(
            AuditListRequest(
                occurred_from,
                occurred_to,
                action,
                entity_type,
                entity_id,
                actor_id,
                (actor_q or "").strip() or None,
                page,
                page_size,
            )
        )
    except TooManyActorMatches:
        raise _invalid("actor_q", "Afina la búsqueda del actor.", "too_many_matches") from None
    return AuditPageOut(
        items=[AuditItemOut.from_domain(i) for i in result.items],
        total=result.total,
        page=result.page,
        page_size=result.page_size,
    )


@router.get("/log/{entry_id}", response_model=AuditDetailOut, responses=_DETAIL_ERRORS)
def get_log_entry(
    entry_id: Annotated[int, Path(ge=1, le=_MAX_ID)],
    use_case: Annotated[GetAuditEntry, Depends(get_get_audit_entry)],
    response: Response,
) -> AuditDetailOut:
    response.headers["Cache-Control"] = "no-store"
    try:
        return AuditDetailOut.from_domain(use_case(entry_id))
    except AuditEntryNotFound:
        raise AppError("not_found", "Entrada de auditoría no encontrada.", 404) from None
