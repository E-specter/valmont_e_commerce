"""Ayudas de las pruebas HTTP del asistente (T-185; SPEC §7). Datos ficticios.

Hay dos montajes: `Api` (sin BD: caso de uso y memoria de `assistant_fakes`, inyectados en las
dependencias de FastAPI) y `Live` (BD real, cableado real y `ASSISTANT_PROVIDER=fake`).
Toda respuesta pasa por `send`, que exige `Cache-Control: no-store` también en los errores.
"""

import importlib
import re
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass, field
from types import ModuleType
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from httpx import Response
from sqlalchemy import Engine

from tests.assistant.assistant_fakes import Rig
from tests.assistant.persistence_helpers import new_user
from tests.identity.identity_helpers import InMemoryProfiles, make_token
from valmont.modules.assistant.application import ModelRequest, ModelResponse

BASE = "/api/v1/assistant"
MESSAGES = f"{BASE}/messages"
STATE = f"{BASE}/state"
NOTICE = f"{BASE}/notice"
CONVERSATION = f"{BASE}/conversation"
TASTE = f"{BASE}/taste"
EXPORT = f"{BASE}/taste/export"
KEY_ROUTE = f"{BASE}/taste/{{key}}"

# (método, ruta de la SPEC, operation_id) de SPEC §7.1
ROUTES: tuple[tuple[str, str, str], ...] = (
    ("POST", MESSAGES, "assistantSendMessage"),
    ("GET", STATE, "assistantGetState"),
    ("POST", NOTICE, "assistantAcceptNotice"),
    ("GET", CONVERSATION, "assistantGetConversation"),
    ("DELETE", CONVERSATION, "assistantDeleteConversation"),
    ("GET", TASTE, "assistantListTastes"),
    ("PUT", KEY_ROUTE, "assistantConfirmTaste"),
    ("DELETE", KEY_ROUTE, "assistantRemoveTaste"),
    ("DELETE", TASTE, "assistantClearTastes"),
    ("GET", EXPORT, "assistantExport"),
)
TASTE_KEYS = (
    "budget_min",
    "budget_max",
    "style",
    "usage",
    "materials",
    "movements",
    "case_diameter_mm_min",
    "case_diameter_mm_max",
)
REPLY_KEYS = {
    "mode",
    "message",
    "cards",
    "tastes",
    "quick_replies",
    "out_of_scope",
    "degraded",
    "degraded_reason",
}
CARD_KEYS = {
    "slug",
    "name",
    "price",
    "original_price",
    "availability",
    "image",
    "reason",
    "matches",
}
TASTE_OUT_KEYS = {"key", "value", "status", "evidence", "expires_at", "updated_at"}
DEGRADED_REASONS = {"provider_unavailable", "budget_exceeded", "disabled", "unverified_answer"}
# Nada de esto puede salir en una respuesta (SPEC §7.3: sin ids, tokens, prompt ni `usage`).
FORBIDDEN_KEYS = {
    "id",
    "user_id",
    "product_id",
    "order_id",
    "session_id",
    "sku",
    "usage",
    "prompt_tokens",
    "completion_tokens",
    "cost",
    "cost_usd_micros",
    "token",
    "prompt",
    "provider",
    "served_by",
}
UUID_RE = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")


class Untouchable:
    """Dependencia que falla si alguien la usa: lo que no debe ocurrir antes del 401."""

    def __getattr__(self, name: str) -> object:
        raise AssertionError(f"no debía llamarse a {name}")

    def __call__(self, *args: object, **kwargs: object) -> object:
        raise AssertionError("no debía llamarse")


class InertSession:
    """Sesión de solicitud sin BD: cerrar la transacción no hace nada y cualquier SQL falla."""

    def commit(self) -> None: ...

    def rollback(self) -> None: ...

    def close(self) -> None: ...

    def __getattr__(self, name: str) -> object:
        raise AssertionError(f"las pruebas sin BD no deben usar la sesión ({name})")


def wiring() -> ModuleType:
    """Se importa tarde: sin el módulo, falla cada prueba y no la colección entera."""
    return importlib.import_module("valmont.modules.assistant.adapters.wiring")


def auth(user: UUID | None, **claims: object) -> dict[str, str]:
    return {} if user is None else {"Authorization": f"Bearer {make_token(str(user), **claims)}"}


def send(
    client: TestClient,
    method: str,
    path: str,
    user: UUID | None,
    *,
    headers: Mapping[str, str] | None = None,
    **kwargs: Any,
) -> Response:
    response = client.request(method, path, headers={**auth(user), **(headers or {})}, **kwargs)
    # SPEC §7: `Cache-Control: no-store` en todas las respuestas, también en las 4xx.
    assert response.headers.get("cache-control") == "no-store", (
        f"{method} {path} → {response.status_code} sin no-store"
    )
    return response


def error_of(response: Response, status: int, code: str) -> dict[str, Any]:
    """El cuerpo es el formato común de error (modules.md §4.4) y no lleva trazas."""
    assert response.status_code == status, response.text
    body = response.json()
    assert set(body) == {"error"}, body
    error = body["error"]
    assert error["code"] == code, error
    assert isinstance(error["message"], str) and error["message"]
    assert "Traceback" not in response.text
    return error


def msg(message: str | None = "Hola", mode: str = "product", **extra: object) -> dict[str, object]:
    body: dict[str, object] = {"mode": mode, **extra}
    if message is not None:
        body["message"] = message
    return body


def shortcut(
    action: str, mode: str = "product", slug: str | None = None, topic: str | None = None
) -> dict[str, object]:
    context = {k: v for k, v in (("product_slug", slug), ("care_topic", topic)) if v}
    return {"mode": mode, "quick_action": action, **({"context": context} if context else {})}


def walk(value: object) -> Iterator[tuple[str | None, object]]:
    """(clave, valor) de todo el JSON, a cualquier profundidad; las listas pasan con clave None."""
    if isinstance(value, Mapping):
        for k, v in value.items():
            yield k, v
            yield from walk(v)
    elif isinstance(value, list):
        for v in value:
            yield None, v
            yield from walk(v)


def all_keys(value: object) -> set[str]:
    return {k for k, _ in walk(value) if k is not None}


def all_strings(value: object) -> list[str]:
    return [v for _, v in walk(value) if isinstance(v, str)]


def assert_clean_reply(body: Mapping[str, Any]) -> None:
    """Forma de `AssistantReplyOut` (§7.3) sin ids ni `usage`."""
    assert set(body) == REPLY_KEYS, set(body) ^ REPLY_KEYS
    assert not (all_keys(body) & FORBIDDEN_KEYS), all_keys(body) & FORBIDDEN_KEYS
    # la URL pública de la imagen lleva la ruta de Storage (con el id del producto): es del catálogo
    uuids = [v for k, v in walk(body) if isinstance(v, str) and k != "url" and UUID_RE.search(v)]
    assert not uuids, uuids
    assert len(body["cards"]) <= 3
    for card in body["cards"]:
        assert set(card) == CARD_KEYS, set(card) ^ CARD_KEYS
        assert set(card["price"]) == {"amount", "currency"} and card["price"]["currency"] == "PEN"
        assert isinstance(card["price"]["amount"], int)
        assert set(card["matches"]) <= {"budget", "material", "movement", "diameter"}
    for taste in body["tastes"]:
        assert set(taste) == TASTE_OUT_KEYS
    assert len(body["quick_replies"]) <= 4
    assert all(len(q) <= 40 for q in body["quick_replies"])
    assert body["degraded"] == (body["degraded_reason"] is not None)
    if body["degraded_reason"] is not None:
        assert body["degraded_reason"] in DEGRADED_REASONS


# --- Montaje sin BD ------------------------------------------------------------------------------
@dataclass
class Api:
    client: TestClient
    rig: Rig
    profiles: InMemoryProfiles
    app: FastAPI

    def send(self, method: str, path: str, user: UUID | None = None, **kwargs: Any) -> Response:
        return send(self.client, method, path, user, **kwargs)

    def say(self, user: UUID, body: Mapping[str, object]) -> Response:
        return self.send("POST", MESSAGES, user, json=body)


# --- Montaje con BD real -------------------------------------------------------------------------
@dataclass
class ModelProbe:
    """Lo que ve el modelo simulado real: lo envuelve `patch_fake_model`."""

    requests: list[ModelRequest] = field(default_factory=list)
    before: Callable[[ModelRequest], None] | None = None  # sonda: corre mientras «espera» el modelo
    script: Callable[[ModelRequest], ModelResponse] | None = None  # sustituye la respuesta

    @property
    def calls(self) -> int:
        return len(self.requests)


@dataclass
class Live:
    client: TestClient
    engine: Engine
    profiles: InMemoryProfiles
    app: FastAPI
    users: list[UUID] = field(default_factory=list)

    def user(self) -> UUID:
        """Cuenta con perfil confirmado en la BD y reconocida por el token."""
        user_id = new_user(self.engine)
        self.profiles.add_if_absent(user_id)
        self.users.append(user_id)
        return user_id

    def send(self, method: str, path: str, user: UUID | None = None, **kwargs: Any) -> Response:
        return send(self.client, method, path, user, **kwargs)

    def say(self, user: UUID, body: Mapping[str, object]) -> Response:
        return self.send("POST", MESSAGES, user, json=body)

    def ok(self, method: str, path: str, user: UUID, **kwargs: Any) -> Any:
        response = self.send(method, path, user, **kwargs)
        assert response.status_code == 200, response.text
        return response.json()
