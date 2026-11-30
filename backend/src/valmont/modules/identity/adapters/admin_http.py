"""Clientes en el backoffice (identity SPEC §15, T-225b): solo lectura y solo administrador."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel

from valmont.modules.audit.adapters.http import AuditRecorderDep
from valmont.modules.identity.adapters.http import UtcDatetime, require_admin
from valmont.modules.identity.adapters.wiring import get_customer_directory
from valmont.modules.identity.application import (
    CustomerDirectory,
    CustomerQuery,
    GetCustomer,
    ListCustomers,
)
from valmont.modules.identity.domain import (
    CurrentUser,
    CustomerDetail,
    CustomerNotFound,
    CustomerSummary,
    Role,
)
from valmont.shared.errors import ERROR_RESPONSES, AppError
from valmont.shared.text import has_unsafe_chars

router = APIRouter(
    prefix="/api/v1/identity/admin",
    tags=["identity"],
    dependencies=[Depends(require_admin)],  # IDENTITY-R15
)

_LIST_ERRORS = {s: ERROR_RESPONSES[s] for s in (401, 403, 422, 503)}
_DETAIL_ERRORS = {s: ERROR_RESPONSES[s] for s in (401, 403, 404, 422, 503)}


class CustomerSummaryOut(BaseModel):
    user_id: UUID
    full_name: str | None
    email: str | None
    role: Role
    created_at: UtcDatetime
    order_count: int

    @classmethod
    def from_domain(cls, c: CustomerSummary) -> CustomerSummaryOut:
        return cls(
            user_id=c.user_id,
            full_name=c.full_name,
            email=c.email,
            role=c.role,
            created_at=c.created_at,
            order_count=c.order_count,
        )


class CustomerPageOut(BaseModel):
    items: list[CustomerSummaryOut]
    total: int
    page: int
    page_size: int


class CustomerDetailOut(BaseModel):
    """Sin `preferences` (IDENTITY-R19)."""

    user_id: UUID
    full_name: str | None
    email: str | None
    phone: str | None
    role: Role
    birth_date: date | None
    privacy_version: str | None
    privacy_accepted_at: UtcDatetime | None
    marketing_opt_in: bool
    created_at: UtcDatetime

    @classmethod
    def from_domain(cls, d: CustomerDetail) -> CustomerDetailOut:
        p = d.profile
        return cls(
            user_id=p.user_id,
            full_name=p.full_name,
            email=d.email,
            phone=p.phone,
            role=p.role,
            birth_date=p.birth_date,
            privacy_version=p.privacy_version,
            privacy_accepted_at=p.privacy_accepted_at,
            marketing_opt_in=p.marketing_opt_in,
            created_at=p.created_at,
        )


def get_list_customers(
    directory: Annotated[CustomerDirectory, Depends(get_customer_directory)],
) -> ListCustomers:
    return ListCustomers(directory)


def get_get_customer(
    directory: Annotated[CustomerDirectory, Depends(get_customer_directory)],
    audit: AuditRecorderDep,
) -> GetCustomer:
    return GetCustomer(directory, audit)


@router.get("/customers", response_model=CustomerPageOut, responses=_LIST_ERRORS)
def list_customers(
    use_case: Annotated[ListCustomers, Depends(get_list_customers)],
    response: Response,
    q: Annotated[str | None, Query(max_length=100)] = None,
    role: Annotated[Role | None, Query()] = None,
    page: Annotated[int, Query(ge=1, le=1000)] = 1,
    page_size: Annotated[int, Query(ge=1, le=50)] = 20,
) -> CustomerPageOut:
    response.headers["Cache-Control"] = "no-store"  # correos (IDENTITY-R19)
    # IDENTITY-R17: sin Cc, Cs ni Cf; se comprueba antes de recortar.
    if q and has_unsafe_chars(q):
        detail = [
            {"loc": ["query", "q"], "type": "value_error", "msg": "Caracteres no permitidos."}
        ]
        raise AppError("validation_error", "Datos de entrada no válidos.", 422, detail)
    result = use_case(CustomerQuery((q or "").strip() or None, role, page, page_size))
    return CustomerPageOut(
        items=[CustomerSummaryOut.from_domain(c) for c in result.items],
        total=result.total,
        page=result.page,
        page_size=result.page_size,
    )


@router.get("/customers/{user_id}", response_model=CustomerDetailOut, responses=_DETAIL_ERRORS)
def get_customer(
    user_id: UUID,
    admin: Annotated[CurrentUser, Depends(require_admin)],  # el actor sale del token, no de la ruta
    use_case: Annotated[GetCustomer, Depends(get_get_customer)],
    response: Response,
) -> CustomerDetailOut:
    response.headers["Cache-Control"] = "no-store"  # birth_date, correo y teléfono (R19)
    try:
        return CustomerDetailOut.from_domain(use_case(admin, user_id))
    except CustomerNotFound:
        raise AppError("not_found", "Cliente no encontrado.", 404) from None
