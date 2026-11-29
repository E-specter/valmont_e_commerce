"""Guía de cuidado para el backoffice (SPEC assistant §5.6, R17; D-058 E-A10): solo lectura."""

from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from valmont.modules.assistant.adapters.care_guide import (
    CARE_GUIDE_PATH,
    InvalidCareGuide,
    load_care_guide,
)
from valmont.modules.identity.adapters.http import require_admin
from valmont.shared.errors import ERROR_RESPONSES


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/api/v1/admin/assistant",
    tags=["assistant"],
    dependencies=[Depends(require_admin), Depends(_no_store)],
)


class AdminCareSectionOut(BaseModel):
    key: str
    title: str
    body: str


class AdminCareGuideOut(BaseModel):
    available: bool
    version: str | None
    reviewed_by: str | None
    reviewed_on: str | None
    sections: list[AdminCareSectionOut]
    problem: Literal["empty", "invalid"] | None


_EMPTY = AdminCareGuideOut(
    available=False, version=None, reviewed_by=None, reviewed_on=None, sections=[], problem="empty"
)


@router.get(
    "/care-guide",
    operation_id="adminAssistantGetCareGuide",
    response_model=AdminCareGuideOut,
    responses={s: ERROR_RESPONSES[s] for s in (401, 403)},
)
def get_care_guide() -> AdminCareGuideOut:
    # Relee el archivo en cada solicitud; la respuesta no incluye ruta ni causa.
    if not CARE_GUIDE_PATH.exists():
        return _EMPTY
    try:
        data = load_care_guide(CARE_GUIDE_PATH)
    except InvalidCareGuide:
        return _EMPTY.model_copy(update={"problem": "invalid"})
    if not data.sections:
        return _EMPTY
    return AdminCareGuideOut(
        available=True,
        version=data.version,
        reviewed_by=data.reviewed_by,
        reviewed_on=data.reviewed_on,
        sections=[
            AdminCareSectionOut(key=s.key, title=s.title, body=s.body) for s in data.sections
        ],
        problem=None,
    )
