"""`GET /api/v1/admin/assistant/care-guide` (T-201; SPEC assistant §5.6; D-058 D-B4 y E-A10).

La guía vigente, solo lectura, para el backoffice. App real con la autenticación de pruebas y los
perfiles en memoria; la guía sale de archivos en `tmp_path` (se sustituye `CARE_GUIDE_PATH`). Sin
BD ni red: `get_session` falla si algo la pide. Datos ficticios.
"""

import json
import os
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from tests.identity.identity_helpers import T0, InMemoryProfiles, make_token, use_test_auth
from valmont.main import create_app
from valmont.modules.assistant.adapters import admin_http
from valmont.modules.audit.adapters.persistence import SqlAuditRecorder
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.modules.identity.domain import Profile, Role
from valmont.shared.db import get_session

PATH = "/api/v1/admin/assistant/care-guide"
OPERATION_ID = "adminAssistantGetCareGuide"
BODY = "Evita los golpes fuertes y los campos magnéticos intensos."
INTERNAL_MARKERS = ("care.json", "invalid_", "unreadable_", "Traceback", "JSONDecodeError", "tmp")
RESPONSE_KEYS = {"available", "version", "reviewed_by", "reviewed_on", "sections", "problem"}
EMPTY = {
    "available": False,
    "version": None,
    "reviewed_by": None,
    "reviewed_on": None,
    "sections": [],
    "problem": "empty",
}


def valid_guide() -> dict[str, Any]:
    return {
        "version": "2026.1",
        "reviewed_by": "Equipo técnico Valmont",
        "reviewed_on": "2026-11-20",
        "sections": [
            {"key": "golpes", "title": "Golpes", "body": BODY},
            {"key": "magnetismo", "title": "Magnetismo", "body": "Aléjalo de imanes."},
        ],
    }


class Rig:
    def __init__(self, client: TestClient, admin: UUID, customer: UUID) -> None:
        self.client = client
        self.admin = admin
        self.customer = customer

    def get(self, who: UUID | None = None, headers: dict[str, str] | None = None) -> Any:
        sent = {"Authorization": f"Bearer {make_token(str(who))}"} if who else {}
        return self.client.get(PATH, headers=sent | (headers or {}))

    def as_admin(self) -> Any:
        return self.get(self.admin)


def _no_db() -> None:
    raise AssertionError("el endpoint de la guía no debe abrir una sesión de BD")


@pytest.fixture
def rig(monkeypatch: pytest.MonkeyPatch) -> Iterator[Rig]:
    use_test_auth(monkeypatch)
    profiles = InMemoryProfiles()
    admin, customer = uuid4(), uuid4()
    profiles.rows[admin] = Profile(admin, Role.ADMIN, T0, T0)
    profiles.rows[customer] = Profile(customer, Role.CUSTOMER, T0, T0)
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles
    app.dependency_overrides[get_session] = _no_db

    def no_audit(*args: object, **kwargs: object) -> None:
        raise AssertionError("el endpoint de la guía no audita ni escribe")

    monkeypatch.setattr(SqlAuditRecorder, "record", no_audit)
    yield Rig(TestClient(app, raise_server_exceptions=False), admin, customer)


@pytest.fixture
def use_guide(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Callable[[object | None], Path]:
    """Apunta el endpoint a un archivo de `tmp_path`; `None` = archivo ausente."""
    path = tmp_path / "care.json"
    monkeypatch.setattr(admin_http, "CARE_GUIDE_PATH", path)

    def _use(content: object | None) -> Path:
        if content is None:
            path.unlink(missing_ok=True)
        else:
            raw = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)
            path.write_text(raw, encoding="utf-8")
        return path

    return _use


def assert_no_leak(response: Any, path: Path) -> None:
    text = response.text
    assert str(path) not in text and path.name not in text
    assert str(path.parent) not in text
    assert not [m for m in INTERNAL_MARKERS if m in text]


# --- Contrato OpenAPI --------------------------------------------------------------------------
@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    return create_app().openapi()


def resolve(spec: dict[str, Any], node: dict[str, Any]) -> dict[str, Any]:
    ref = node.get("$ref")
    if ref is None:
        refs = [p["$ref"] for k in ("allOf", "anyOf") for p in node.get(k, []) if "$ref" in p]
        ref = refs[0] if refs else None
    if ref is None:
        return node
    target: Any = spec
    for part in ref.removeprefix("#/").split("/"):
        target = target[part]
    return target


def test_openapi_has_the_route_with_only_get_and_the_operation_id(spec: dict[str, Any]) -> None:
    assert set(spec["paths"][PATH]) == {"get"}
    operation = spec["paths"][PATH]["get"]
    assert operation["operationId"] == OPERATION_ID
    assert "assistant" in operation["tags"]
    assert not operation.get("parameters")
    assert "requestBody" not in operation


def test_openapi_documents_200_401_403_with_the_error_body(spec: dict[str, Any]) -> None:
    responses = spec["paths"][PATH]["get"]["responses"]
    assert {"200", "401", "403"} <= set(responses)
    for status in ("401", "403"):
        schema = responses[status]["content"]["application/json"]["schema"]
        assert (
            resolve(spec, schema)["title"] == "ErrorOut"
            or "error" in resolve(spec, schema)["properties"]
        )


def test_openapi_response_schema_is_exactly_admin_care_guide_out(spec: dict[str, Any]) -> None:
    ok = spec["paths"][PATH]["get"]["responses"]["200"]["content"]["application/json"]["schema"]
    schema = resolve(spec, ok)
    assert schema["title"] == "AdminCareGuideOut"
    assert set(schema["properties"]) == RESPONSE_KEYS
    assert set(schema["required"]) == RESPONSE_KEYS  # todos los campos van siempre
    props = schema["properties"]
    assert props["available"]["type"] == "boolean"
    for key in ("version", "reviewed_by", "reviewed_on"):
        assert {t.get("type") for t in props[key]["anyOf"]} == {"string", "null"}
    problem = props["problem"]["anyOf"]
    assert {"type": "null"} in problem
    assert next(t for t in problem if "enum" in t)["enum"] == ["empty", "invalid"]
    sections = props["sections"]
    assert sections["type"] == "array"
    item = resolve(spec, sections["items"])
    assert set(item["properties"]) == {"key", "title", "body"}
    assert set(item["required"]) == {"key", "title", "body"}
    assert all(item["properties"][k]["type"] == "string" for k in ("key", "title", "body"))


def test_openapi_requires_the_bearer_scheme_like_the_other_admin_routes(
    spec: dict[str, Any],
) -> None:
    operation = spec["paths"][PATH]["get"]
    reports = spec["paths"]["/api/v1/reports/sales"]["get"]
    assert operation.get("security") == reports.get("security")
    assert operation.get("security")


def test_openapi_only_adds_the_new_route_to_the_other_modules(spec: dict[str, Any]) -> None:
    other = {p for p in spec["paths"] if p != PATH}
    assert "/api/v1/assistant/messages" in other
    assert "/api/v1/reports/sales" in other
    assert not [p for p in other if p.startswith("/api/v1/admin/assistant")]
    # El asistente del cliente conserva sus 10 operaciones y ninguna toma el prefijo de admin.
    assistant = {
        (p, m): op["operationId"]
        for p, item in spec["paths"].items()
        if p.startswith("/api/v1/assistant")
        for m, op in item.items()
    }
    assert len(assistant) == 10
    ids = [op["operationId"] for item in spec["paths"].values() for op in item.values()]
    assert ids.count(OPERATION_ID) == 1
    assert len(ids) == len(set(ids))


# --- Autorización ------------------------------------------------------------------------------
def test_without_a_session_it_is_401_with_no_store(rig: Rig) -> None:
    response = rig.get()
    assert response.status_code == 401
    assert response.headers["Cache-Control"] == "no-store"
    assert set(response.json()) == {"error"}
    assert response.json()["error"]["code"] == "unauthenticated"


@pytest.mark.parametrize("header", ["Bearer", "Bearer basura.sin.firma", "Basic YWRtaW46YWRtaW4="])
def test_an_invalid_authorization_header_is_401(rig: Rig, header: str) -> None:
    response = rig.get(headers={"Authorization": header})
    assert response.status_code == 401
    assert response.headers["Cache-Control"] == "no-store"


def test_a_customer_is_403_with_no_store_and_no_guide_data(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide(valid_guide())
    response = rig.get(rig.customer)
    assert response.status_code == 403
    assert response.headers["Cache-Control"] == "no-store"
    assert set(response.json()) == {"error"}
    assert response.json()["error"]["code"] == "forbidden"
    assert BODY not in response.text and "golpes" not in response.text


def test_the_role_comes_from_the_profile_not_from_a_claim(rig: Rig) -> None:
    token = make_token(str(rig.customer), role="admin", app_metadata={"role": "admin"})
    response = rig.client.get(PATH, headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 403


def test_an_admin_gets_200_with_no_store(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide(valid_guide())
    response = rig.as_admin()
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["content-type"].startswith("application/json")


def test_authorization_runs_before_reading_the_file(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[object] = []
    monkeypatch.setattr(admin_http, "load_care_guide", lambda p: calls.append(p))
    assert rig.get().status_code == 401
    assert rig.get(rig.customer).status_code == 403
    assert calls == []


# --- Los tres estados --------------------------------------------------------------------------
def test_a_valid_guide_returns_the_exact_data(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide(valid_guide())
    assert rig.as_admin().json() == {
        "available": True,
        "version": "2026.1",
        "reviewed_by": "Equipo técnico Valmont",
        "reviewed_on": "2026-11-20",
        "sections": [
            {"key": "golpes", "title": "Golpes", "body": BODY},
            {"key": "magnetismo", "title": "Magnetismo", "body": "Aléjalo de imanes."},
        ],
        "problem": None,
    }


def test_sections_keep_the_file_order(rig: Rig, use_guide: Callable[[object | None], Path]) -> None:
    guide = valid_guide()
    guide["sections"].reverse()
    use_guide(guide)
    assert [s["key"] for s in rig.as_admin().json()["sections"]] == ["magnetismo", "golpes"]


def test_the_empty_template_is_pending_with_null_metadata(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide({"version": "", "reviewed_by": "", "reviewed_on": "", "sections": []})
    response = rig.as_admin()
    assert response.status_code == 200
    assert response.json() == EMPTY


def test_a_header_with_no_sections_is_still_pending_without_leaking_the_header(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide({**valid_guide(), "sections": []})
    assert rig.as_admin().json() == EMPTY


def test_a_missing_file_is_pending_not_an_error(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    path = use_guide(None)
    response = rig.as_admin()
    assert response.status_code == 200
    assert response.json() == EMPTY
    assert_no_leak(response, path)


def test_an_empty_file_is_pending_not_an_error(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    path = use_guide("")
    response = rig.as_admin()
    assert response.status_code == 200
    assert response.json()["available"] is False
    assert response.json()["problem"] in {"empty", "invalid"}
    assert_no_leak(response, path)


INVALID_FILES = {
    "not_json": "{esto no es json",
    "not_an_object": "[1, 2, 3]",
    "no_sections": json.dumps({"version": "1"}),
    "sections_not_a_list": json.dumps({"sections": "x"}),
    "missing_version": {**valid_guide(), "version": ""},
    "bad_date": {**valid_guide(), "reviewed_on": "20-11-2026"},
    "impossible_date": {**valid_guide(), "reviewed_on": "2026-02-31"},
    "bad_key": {**valid_guide(), "sections": [{"key": "Golpes!", "title": "t", "body": "b"}]},
    "duplicate_key": {
        **valid_guide(),
        "sections": [
            {"key": "golpes", "title": "t", "body": "b"},
            {"key": "golpes", "title": "u", "body": "c"},
        ],
    },
    "html_in_body": {
        **valid_guide(),
        "sections": [{"key": "golpes", "title": "t", "body": "<script>x</script>"}],
    },
    "body_too_long": {
        **valid_guide(),
        "sections": [{"key": "golpes", "title": "t", "body": "a" * 1501}],
    },
    "too_many_sections": {
        **valid_guide(),
        "sections": [{"key": f"k{i}", "title": "t", "body": "b"} for i in range(13)],
    },
}


@pytest.mark.parametrize("name", INVALID_FILES)
def test_an_invalid_file_is_problem_invalid_without_path_or_internal_message(
    rig: Rig, use_guide: Callable[[object | None], Path], name: str
) -> None:
    path = use_guide(INVALID_FILES[name])
    response = rig.as_admin()
    assert response.status_code == 200
    assert response.json() == EMPTY | {"problem": "invalid"}
    assert response.headers["Cache-Control"] == "no-store"
    assert_no_leak(response, path)


def test_an_invalid_file_never_exposes_the_partial_content(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide({**valid_guide(), "reviewed_on": "no-es-fecha"})
    text = rig.as_admin().text
    assert BODY not in text and "Equipo técnico Valmont" not in text and "2026.1" not in text


def test_an_unreadable_file_is_invalid_not_a_500(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    path = use_guide(None)
    path.mkdir()  # existe pero no se puede leer como archivo
    response = rig.as_admin()
    assert response.status_code == 200
    assert response.json() == EMPTY | {"problem": "invalid"}
    assert_no_leak(response, path)


def test_the_shipped_template_is_pending(rig: Rig) -> None:
    # Sin sustituir la ruta: el archivo del repositorio (plantilla vacía hasta T-199).
    body = rig.as_admin().json()
    assert set(body) == RESPONSE_KEYS
    assert body["available"] is bool(body["sections"])


# --- Se relee en cada solicitud ----------------------------------------------------------------
def test_it_rereads_the_file_when_it_changes_between_requests(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    path = use_guide(valid_guide())
    first = rig.as_admin().json()
    assert first["version"] == "2026.1" and len(first["sections"]) == 2

    # misma fecha de modificación y mismo tamaño: no puede apoyarse en una caché por mtime
    stat = path.stat()
    changed = valid_guide() | {"version": "2026.2"}
    changed["sections"] = changed["sections"][:1]
    use_guide(changed)
    os.utime(path, ns=(stat.st_atime_ns, stat.st_mtime_ns))
    second = rig.as_admin().json()
    assert second["version"] == "2026.2" and len(second["sections"]) == 1

    use_guide({**changed, "reviewed_on": "mala"})
    assert rig.as_admin().json()["problem"] == "invalid"
    use_guide(None)
    assert rig.as_admin().json() == EMPTY
    use_guide(valid_guide())
    assert rig.as_admin().json()["available"] is True


# --- Solo lectura ------------------------------------------------------------------------------
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_write_methods_are_405(
    rig: Rig, use_guide: Callable[[object | None], Path], method: str
) -> None:
    use_guide(valid_guide())
    response = rig.client.request(
        method,
        PATH,
        headers={"Authorization": f"Bearer {make_token(str(rig.admin))}"},
        json={"version": "hack"},
    )
    assert response.status_code == 405
    assert "GET" in response.headers["allow"]


def test_a_get_does_not_modify_the_file_nor_touch_the_database(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    path = use_guide(valid_guide())
    before = (path.read_bytes(), path.stat().st_mtime_ns)
    for _ in range(3):
        assert rig.as_admin().status_code == 200
    assert (path.read_bytes(), path.stat().st_mtime_ns) == before
    # `get_session` y `SqlAuditRecorder.record` fallan si se usan (ver la fixture `rig`).


def test_a_request_with_body_or_query_cannot_change_the_answer(
    rig: Rig, use_guide: Callable[[object | None], Path]
) -> None:
    use_guide(valid_guide())
    baseline = rig.as_admin().json()
    response = rig.client.get(
        PATH + "?path=/etc/passwd&version=x",
        headers={"Authorization": f"Bearer {make_token(str(rig.admin))}"},
    )
    assert response.status_code == 200
    assert response.json() == baseline
