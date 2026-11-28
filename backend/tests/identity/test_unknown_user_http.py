"""UnknownUser en la capa HTTP de identity (T-158, I3): un token válido de un usuario que ya no
existe en Auth responde 401 `unauthenticated`, sin pistas y sin 500. Repositorio falso."""

import logging
from typing import Annotated
from uuid import uuid4

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from tests.identity.identity_helpers import InMemoryProfiles, make_token, use_test_auth
from valmont.main import create_app
from valmont.modules.identity.adapters.http import get_profile_repository, require_admin
from valmont.modules.identity.application import EnsureProfile
from valmont.modules.identity.domain import CurrentUser, UnknownUser

USER = uuid4()
ME = "/api/v1/identity/me"
BODY = {
    "error": {"code": "unauthenticated", "message": "Autenticación requerida.", "details": None}
}


class VanishedUser(InMemoryProfiles):
    """El token es válido pero el id ya no existe en Auth: la FK rechaza el alta del perfil."""

    def add_if_absent(self, user_id: object) -> None:
        raise UnknownUser


class BrokenInserts(InMemoryProfiles):
    def __init__(self, error: Exception) -> None:
        super().__init__()
        self._error = error

    def add_if_absent(self, user_id: object) -> None:
        raise self._error


def client_with(profiles: InMemoryProfiles, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    use_test_auth(monkeypatch)
    app = create_app()
    app.dependency_overrides[get_profile_repository] = lambda: profiles

    @app.get("/test/admin")
    def admin_only(user: Annotated[CurrentUser, Depends(require_admin)]) -> dict[str, str]:
        return {"user_id": str(user.user_id)}

    return TestClient(app, raise_server_exceptions=False)


def headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(str(USER))}"}


def test_unknown_user_carries_no_data() -> None:
    error = UnknownUser()

    assert isinstance(error, Exception) and str(error) == "" and error.args == ()


def test_ensure_profile_lets_unknown_user_through() -> None:
    with pytest.raises(UnknownUser):
        EnsureProfile(VanishedUser())(USER)


@pytest.mark.parametrize(
    ("method", "path", "kwargs"),
    [
        ("get", ME, {}),
        ("patch", ME, {"json": {"full_name": "Ana Torres"}}),
        ("get", "/test/admin", {}),
    ],
)
def test_i3_unknown_user_is_401_unauthenticated_with_bearer_challenge(
    monkeypatch: pytest.MonkeyPatch, method: str, path: str, kwargs: dict[str, object]
) -> None:
    profiles = VanishedUser()
    client = client_with(profiles, monkeypatch)

    response = getattr(client, method)(path, headers=headers(), **kwargs)

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert response.json() == BODY
    assert profiles.rows == {}


def test_i3_the_401_and_the_logs_say_nothing_about_the_foreign_key_or_the_user(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    client = client_with(VanishedUser(), monkeypatch)
    caplog.set_level(logging.DEBUG)

    response = client.get(ME, headers=headers())

    for text in (response.text, caplog.text, str(dict(response.headers))):
        for leaked in ("fk_profiles", "auth.users", "UnknownUser", "INSERT", str(USER)):
            assert leaked not in text, leaked


def test_i3_it_is_indistinguishable_from_any_other_invalid_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client = client_with(VanishedUser(), monkeypatch)

    vanished = client.get(ME, headers=headers())
    garbage = client.get(ME, headers={"Authorization": "Bearer no-es-un-jwt"})
    anonymous = client.get(ME)

    assert vanished.status_code == garbage.status_code == anonymous.status_code == 401
    assert vanished.json() == garbage.json() == anonymous.json() == BODY
    assert vanished.headers["WWW-Authenticate"] == garbage.headers["WWW-Authenticate"] == "Bearer"


def test_i3_auth_down_is_still_503_not_401(monkeypatch: pytest.MonkeyPatch) -> None:
    client = client_with(VanishedUser(), monkeypatch)
    use_test_auth(monkeypatch, jwks=None)

    response = client.get(ME, headers=headers())

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "auth_unavailable"


@pytest.mark.parametrize("error", [RuntimeError("fallo"), ValueError("otro")])
def test_i3_only_unknown_user_becomes_401_any_other_failure_stays_a_server_error(
    monkeypatch: pytest.MonkeyPatch, error: Exception
) -> None:
    client = client_with(BrokenInserts(error), monkeypatch)

    response = client.get(ME, headers=headers())

    assert response.status_code == 500
    assert "WWW-Authenticate" not in response.headers


def test_i3_another_integrity_error_is_not_swallowed_as_401(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    other = IntegrityError("INSERT INTO app.profiles", {}, Exception("otra restricción"))
    client = client_with(BrokenInserts(other), monkeypatch)

    response = client.get(ME, headers=headers())

    assert response.status_code == 500
    assert "otra restricción" not in response.text and "INSERT" not in response.text
