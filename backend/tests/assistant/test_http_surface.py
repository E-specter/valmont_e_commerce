"""Superficie de `/api/v1/assistant/*` (T-185; SPEC R1, §7.1): ninguna ruta toma un id de usuario y
los métodos no documentados no existen. Sin BD."""

from collections.abc import Callable
from uuid import uuid4

import pytest

from tests.assistant.assistant_fakes import USER_A, submit_response
from tests.assistant.http_helpers import (
    BASE,
    CONVERSATION,
    EXPORT,
    MESSAGES,
    NOTICE,
    STATE,
    TASTE,
    Api,
)


@pytest.fixture
def api(make_api: Callable[..., Api]) -> Api:
    return make_api(default=lambda _request: submit_response())


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", MESSAGES),
        ("PUT", MESSAGES),
        ("DELETE", MESSAGES),
        ("POST", STATE),
        ("DELETE", STATE),
        ("GET", NOTICE),
        ("PUT", NOTICE),
        ("PUT", CONVERSATION),
        ("POST", CONVERSATION),
        ("POST", TASTE),
        ("PUT", TASTE),
        ("POST", EXPORT),
        ("GET", f"{TASTE}/budget_max"),
        ("POST", f"{TASTE}/budget_max"),
    ],
)
def test_a_method_the_contract_does_not_define_is_405_and_changes_nothing(
    api: Api, method: str, path: str
) -> None:
    response = api.send(method, path, USER_A)

    assert response.status_code == 405, response.text
    assert response.json()["error"]["code"] == "method_not_allowed"
    assert api.rig.tastes.users == [] and api.rig.conversations.users == []


@pytest.mark.parametrize("method", ["GET", "PUT", "POST", "DELETE"])
@pytest.mark.parametrize(
    "path",
    [
        f"{BASE}/users/{uuid4()}/taste",
        f"{BASE}/users/{uuid4()}",
        f"{BASE}/{uuid4()}/conversation",
        f"{BASE}/conversation/{uuid4()}",
        f"{BASE}/state/{uuid4()}",
        f"{BASE}/admin/state",
        f"{BASE}/tools",
        f"{BASE}/prompt",
        f"{BASE}/memory",
    ],
    ids=lambda p: p.rsplit("/", 2)[-2] if p[-36:].count("-") == 4 else p.rsplit("/", 1)[-1],
)
def test_there_is_no_route_with_a_user_id_or_extra_resources(
    api: Api, method: str, path: str
) -> None:
    response = api.send(method, path, USER_A, json={"value": 1})

    assert response.status_code in (404, 405), response.text
    assert api.rig.tastes.users == [] and api.rig.conversations.users == []


@pytest.mark.parametrize("method", ["PUT", "DELETE"])
def test_a_uuid_in_place_of_a_taste_key_is_422_and_changes_nothing(api: Api, method: str) -> None:
    other = uuid4()

    response = api.send(method, f"{TASTE}/{other}", USER_A, json={"value": 1})

    assert response.status_code == 422, response.text
    assert api.rig.tastes.users == []
