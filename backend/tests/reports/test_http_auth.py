"""Autorización de `GET /api/v1/reports/*` con la app real (T-163; CA-REPORTS-12 y 14, SPEC §2, §7,
§9, D-053): solo `admin` entra; sin token, token inválido o caducado y usuario borrado de Auth →
401; cliente → 403; Auth caído → 503. El rol sale del perfil, nunca de un claim ni de un
parámetro. La autorización va antes que la validación y que cualquier lectura (el read model no se
toca). Sin BD ni red; datos ficticios."""

from collections.abc import Callable
from typing import Annotated, Any
from uuid import uuid4

import jwt
import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from tests.identity.identity_helpers import (
    KID,
    OTHER_KEY,
    T0,
    InMemoryProfiles,
    claims_for,
    hs256_signed_with_public_key,
    make_token,
)
from tests.reports import reports_http_helpers as helpers
from tests.reports.reports_fakes import top_row
from tests.reports.reports_http_helpers import (
    NO_STORE,
    PERSONAL_KEYS,
    REQUEST_ID,
    ROUTE_IDS,
    ROUTES,
    SALES,
    UNAUTHENTICATED,
    Rig,
    bearer,
    expired_claim,
    make_rig,
    walk_keys,
)
from valmont.modules.identity.adapters.http import require_admin
from valmont.modules.identity.domain import CurrentUser, Profile, Role, UnknownUser

rig = helpers.rig
routes = pytest.mark.parametrize("path", ROUTES, ids=ROUTE_IDS)
FORBIDDEN_CODE = "forbidden"


class VanishedUser(InMemoryProfiles):
    """Token válido de un usuario que ya no existe en Auth (T-158): la FK rechaza el alta."""

    def add_if_absent(self, user_id: object) -> None:
        raise UnknownUser


def assert_no_report_data(response: Any) -> None:
    body = response.json()
    assert set(body) == {"error"}
    assert not {"series", "items", "totals", "total", "from", "to"} & set(walk_keys(body))


# --------------------------------------------------------------------------------------------
# 401: sin sesión
@routes
def test_without_a_token_it_is_401_with_the_common_body_and_the_bearer_challenge(
    rig: Rig, path: str
) -> None:
    response = rig.get(path)

    assert response.status_code == 401
    assert response.json() == UNAUTHENTICATED
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert response.headers["Cache-Control"] == NO_STORE
    assert rig.read_model.calls == 0


@routes
@pytest.mark.parametrize(
    "header", ["Bearer", "Bearer basura.sin.firma", "Basic YWRtaW46YWRtaW4=", ""]
)
def test_a_malformed_authorization_header_is_401(rig: Rig, path: str, header: str) -> None:
    response = rig.get(path, headers={"Authorization": header})

    assert response.status_code == 401
    assert response.json() == UNAUTHENTICATED
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert rig.read_model.calls == 0


def _forged(rig: Rig) -> str:
    own = make_token(str(rig.customer)).split(".")
    admin = make_token(str(rig.admin)).split(".")
    return ".".join([own[0], admin[1], own[2]])  # firma del cliente con el payload del admin


BAD_TOKENS: dict[str, Callable[[Rig], str]] = {
    "expired": lambda rig: make_token(str(rig.admin), exp=expired_claim()),
    "without-exp": lambda rig: make_token(str(rig.admin), exp=None),
    "without-sub": lambda rig: make_token(None),
    "sub-not-a-uuid": lambda rig: make_token("no-es-un-uuid"),
    "wrong-signing-key": lambda rig: make_token(str(rig.admin), key=OTHER_KEY),
    "wrong-audience": lambda rig: make_token(str(rig.admin), aud="otra-audiencia"),
    "wrong-issuer": lambda rig: make_token(str(rig.admin), iss="http://evil.test/auth/v1"),
    "alg-confusion-hs256": lambda rig: hs256_signed_with_public_key(str(rig.admin)),
    "alg-none": lambda rig: jwt.encode(
        claims_for(str(rig.admin)), None, algorithm="none", headers={"kid": KID}
    ),
    "payload-swapped": _forged,
}


@routes
@pytest.mark.parametrize("kind", list(BAD_TOKENS))
def test_an_invalid_or_expired_token_of_an_admin_is_401_not_data(
    rig: Rig, path: str, kind: str
) -> None:
    token = BAD_TOKENS[kind](rig)

    response = rig.get(path, headers={"Authorization": f"Bearer {token}"})

    assert response.status_code == 401, kind
    assert response.json() == UNAUTHENTICATED
    assert response.headers["WWW-Authenticate"] == "Bearer"
    assert rig.read_model.calls == 0


@routes
def test_a_valid_token_of_a_user_deleted_from_auth_is_401_and_indistinguishable(
    monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    rig = make_rig(monkeypatch, profiles=VanishedUser())

    vanished = rig.get(path, rig.admin)
    anonymous = rig.get(path)

    assert vanished.status_code == anonymous.status_code == 401
    assert vanished.json() == anonymous.json() == UNAUTHENTICATED
    assert vanished.headers["WWW-Authenticate"] == "Bearer"
    assert vanished.headers["Cache-Control"] == NO_STORE
    assert rig.read_model.calls == 0
    assert str(rig.admin) not in vanished.text


@routes
def test_auth_down_is_503_and_not_a_401_or_data(monkeypatch: pytest.MonkeyPatch, path: str) -> None:
    rig = make_rig(monkeypatch, jwks_down=True)

    response = rig.get(path, rig.admin)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "auth_unavailable"
    assert "Traceback" not in response.text
    assert rig.read_model.calls == 0


# --------------------------------------------------------------------------------------------
# 403: cliente
@routes
def test_a_customer_is_403_forbidden_without_data(rig: Rig, path: str) -> None:
    rig.read_model.top_rows = [top_row(1)]

    response = rig.get(path, rig.customer)

    assert response.status_code == 403
    body = response.json()
    assert body["error"]["code"] == FORBIDDEN_CODE
    assert body["error"]["details"] is None
    assert response.headers["Cache-Control"] == NO_STORE
    assert "WWW-Authenticate" not in response.headers
    assert_no_report_data(response)
    assert rig.read_model.calls == 0


@routes
def test_a_customer_with_valid_parameters_is_still_403_and_nothing_is_read(
    rig: Rig, path: str
) -> None:
    params = {"from": "2026-11-01", "to": "2026-11-28", "limit": 5, "sort": "revenue"}

    response = rig.get(path, rig.customer, params=params)

    assert response.status_code == 403
    assert rig.read_model.calls == 0


@routes
def test_a_new_user_without_a_profile_row_is_created_as_customer_and_gets_403(
    monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    rig = make_rig(monkeypatch)
    stranger = uuid4()

    response = rig.get(path, stranger)

    assert response.status_code == 403
    assert rig.profiles.rows[stranger].role.value == "customer"
    assert rig.read_model.calls == 0


ESCALATION_CLAIMS: dict[str, dict[str, object]] = {
    "role-claim": {"role": "admin"},
    "app-metadata": {"app_metadata": {"role": "admin"}},
    "user-metadata": {"user_metadata": {"role": "admin"}},
    "roles-list": {"roles": ["admin"], "is_admin": True},
}


@routes
@pytest.mark.parametrize("kind", list(ESCALATION_CLAIMS))
def test_a_role_claim_in_the_token_does_not_make_a_customer_an_admin(
    rig: Rig, path: str, kind: str
) -> None:
    response = rig.get(path, headers=bearer(rig.customer, **ESCALATION_CLAIMS[kind]))

    assert response.status_code == 403, kind
    assert rig.read_model.calls == 0


@routes
def test_role_or_user_parameters_and_headers_do_not_escalate_a_customer(
    rig: Rig, path: str
) -> None:
    response = rig.get(
        path,
        rig.customer,
        params={"role": "admin", "user_id": str(rig.admin), "as_user": str(rig.admin)},
        headers={"X-Role": "admin", "X-User-Id": str(rig.admin), "X-Forwarded-User": "admin"},
    )

    assert response.status_code == 403
    assert rig.read_model.calls == 0


@routes
def test_extra_user_parameters_do_not_change_what_an_admin_gets(rig: Rig, path: str) -> None:
    plain = rig.ok(path)
    other = rig.ok(path, {"user_id": str(rig.customer), "role": "customer", "customer_id": "1"})

    assert plain == other


# --------------------------------------------------------------------------------------------
# 200: administrador
@routes
def test_an_admin_gets_200_and_the_read_model_is_used_once(rig: Rig, path: str) -> None:
    response = rig.as_admin(path)

    assert response.status_code == 200
    assert rig.read_model.calls == 1
    assert not set(PERSONAL_KEYS) & set(walk_keys(response.json()))


@routes
def test_the_role_is_read_from_the_profile_on_every_request(rig: Rig, path: str) -> None:
    assert rig.as_admin(path).status_code == 200
    rig.profiles.rows[rig.admin] = Profile(rig.admin, Role.CUSTOMER, T0, T0)  # lo degradan

    response = rig.as_admin(path)

    assert response.status_code == 403
    assert rig.read_model.calls == 1


# --------------------------------------------------------------------------------------------
# La autorización va antes que la validación
@routes
def test_without_a_session_an_invalid_query_is_401_not_422(rig: Rig, path: str) -> None:
    response = rig.get(path, params={"from": "basura", "to": "2026-99-99", "limit": 0})

    assert response.status_code == 401
    assert response.json() == UNAUTHENTICATED
    assert rig.read_model.calls == 0


@routes
def test_a_customer_with_an_invalid_query_is_403_not_422(rig: Rig, path: str) -> None:
    response = rig.get(
        path,
        rig.customer,
        params={"from": "basura", "to": "2026-02-30", "group": "year", "limit": 999},
    )

    assert response.status_code == 403
    assert response.json()["error"]["details"] is None
    assert rig.read_model.calls == 0


# --------------------------------------------------------------------------------------------
# Los errores son idénticos a los del resto de la API (la ruta los fabrica a mano)
def with_reference_route(rig: Rig) -> TestClient:
    @rig.app.get("/test/reference-admin")
    def reference(user: Annotated[CurrentUser, Depends(require_admin)]) -> dict[str, str]:
        return {}

    return rig.client


def test_the_401_and_403_match_a_plain_require_admin_route_body_and_headers(rig: Rig) -> None:
    client = with_reference_route(rig)
    reference_anon = client.get("/test/reference-admin")
    reference_customer = client.get("/test/reference-admin", headers=bearer(rig.customer))

    anon = rig.get(SALES)
    customer = rig.get(SALES, rig.customer)

    assert (anon.status_code, anon.json()) == (reference_anon.status_code, reference_anon.json())
    assert anon.headers["WWW-Authenticate"] == reference_anon.headers["WWW-Authenticate"]
    assert (customer.status_code, customer.json()) == (
        reference_customer.status_code,
        reference_customer.json(),
    )


@routes
@pytest.mark.parametrize("who", ["anonymous", "customer"])
def test_the_request_id_is_kept_on_the_authorization_errors(rig: Rig, path: str, who: str) -> None:
    user = rig.customer if who == "customer" else None

    echoed = rig.get(path, user, headers={"X-Request-ID": REQUEST_ID})
    generated = rig.get(path, user)

    assert echoed.headers["X-Request-ID"] == REQUEST_ID
    assert generated.headers["X-Request-ID"] and generated.headers["X-Request-ID"] != REQUEST_ID
    assert echoed.headers["X-Content-Type-Options"] == "nosniff"


# --------------------------------------------------------------------------------------------
# Solo lectura y rutas inexistentes
@routes
@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
def test_nothing_but_get_exists(rig: Rig, path: str, method: str) -> None:
    response = rig.client.request(method.upper(), path, headers=bearer(rig.admin), json={})

    assert response.status_code == 405
    assert response.json()["error"]["code"] == "method_not_allowed"
    assert rig.read_model.calls == 0


@pytest.mark.parametrize(
    "path", ["/api/v1/reports", "/api/v1/reports/export", "/api/v1/reports/csv"]
)
def test_there_is_no_other_report_route_not_even_an_export(rig: Rig, path: str) -> None:
    response = rig.as_admin(path)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert rig.read_model.calls == 0
