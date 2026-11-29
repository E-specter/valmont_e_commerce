"""Sesión, aviso, límites y degradado de `/api/v1/assistant/*` (T-185; SPEC §7.5, R9, R10, R15, R18;
CA-ASSISTANT-03, 16, 18, 19 y 34 en sus respuestas HTTP; CA-ASSISTANT-25). Sin BD.

El caso de uso es el real con los almacenes de `assistant_fakes`; cuando una prueba necesita que el
caso de uso lance un error de dominio, lo sustituye por uno que lo lanza."""

import logging
from collections.abc import Callable
from datetime import date
from typing import Any

import pytest

from tests.assistant.assistant_fakes import (
    USER_A,
    USER_B,
    InMemoryTasteStore,
    call,
    product_result,
    search_result,
    submit_response,
    taste,
    tools_response,
)
from tests.assistant.http_helpers import (
    CONVERSATION,
    EXPORT,
    MESSAGES,
    NOTICE,
    ROUTES,
    STATE,
    TASTE,
    Api,
    Untouchable,
    assert_clean_reply,
    auth,
    error_of,
    msg,
    send,
    wiring,
)
from tests.identity.identity_helpers import OTHER_KEY, make_token
from valmont.modules.assistant.domain import (
    MEMORY_UNAVAILABLE_NOTE,
    NOTICE_VERSION,
    REFUSAL_MESSAGE,
    InvalidModelReply,
    Mode,
    ProviderRefused,
    ProviderUnavailable,
    RateLimited,
    TasteKey,
    TasteStatus,
)

MARKER = "marcador-privado-t185"
EVIDENCE = "evidencia-privada-t185"
LEAK = "SECRETO-DSN postgres://usuario:clave@host/db"


def concrete(path: str) -> str:
    return path.replace("{key}", "budget_max")


def body_for(method: str, path: str) -> dict[str, Any] | None:
    if path == MESSAGES:
        return msg()
    if path == NOTICE:
        return {"version": NOTICE_VERSION}
    if method == "PUT":
        return {"value": 100}
    return None


# --- CA-03, R18: sin sesión no hay trabajo ------------------------------------------------------
BAD_AUTH: dict[str, dict[str, str]] = {
    "no_header": {},
    "empty": {"Authorization": ""},
    "scheme_only": {"Authorization": "Bearer"},
    "garbage": {"Authorization": "Bearer basura"},
    "basic": {"Authorization": "Basic abc"},
    "other_key": {"Authorization": f"Bearer {make_token(str(USER_A), key=OTHER_KEY)}"},
    "expired": {"Authorization": f"Bearer {make_token(str(USER_A), exp=1)}"},
}


@pytest.fixture
def locked(make_api: Callable[..., Api]) -> Api:
    """El caso de uso y la memoria fallan si algo los toca: el 401 llega antes que ellos."""
    api = make_api()
    module = wiring()
    api.app.dependency_overrides[module.get_answer_message] = Untouchable
    api.app.dependency_overrides[module.get_memory_service] = Untouchable
    return api


@pytest.mark.parametrize("headers", BAD_AUTH.values(), ids=BAD_AUTH.keys())
@pytest.mark.parametrize(("method", "path", "operation_id"), ROUTES)
def test_ca03_every_route_without_a_valid_bearer_is_401_before_any_work(
    locked: Api, method: str, path: str, operation_id: str, headers: dict[str, str]
) -> None:
    body = body_for(method, path)
    kwargs = {} if body is None else {"json": body}

    response = send(locked.client, method, concrete(path), None, headers=headers, **kwargs)

    error_of(response, 401, "unauthenticated")
    assert response.headers.get("www-authenticate") == "Bearer"


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("POST", MESSAGES, {"mode": "admin", "message": ""}),
        ("POST", MESSAGES, {"mode": "product", "quick_action": "care", "message": "x"}),
        ("POST", NOTICE, {}),
        ("PUT", f"{TASTE}/religion", {"value": "x"}),
        ("PUT", f"{TASTE}/budget_max", {}),
        ("DELETE", f"{TASTE}/religion", None),
    ],
    ids=["mode", "action_and_message", "notice", "unknown_key", "no_value", "delete_unknown_key"],
)
def test_ca03_an_invalid_request_without_token_is_401_not_422(
    locked: Api, method: str, path: str, body: Any
) -> None:
    kwargs = {} if body is None else {"json": body}

    response = send(locked.client, method, path, None, **kwargs)

    error_of(response, 401, "unauthenticated")


def test_ca03_a_token_does_not_authenticate_through_a_query_string_or_a_custom_header(
    locked: Api,
) -> None:
    token = make_token(str(USER_A))

    for response in (
        send(locked.client, "GET", f"{STATE}?access_token={token}", None),
        send(locked.client, "GET", STATE, None, headers={"X-Access-Token": token}),
        send(locked.client, "GET", STATE, None, headers={"X-User-Id": str(USER_A)}),
    ):
        error_of(response, 401, "unauthenticated")


# --- CA-34, R10: aviso por cuenta y versión -----------------------------------------------------
def test_ca03_ca34_a_message_before_the_notice_is_403_notice_required_and_costs_nothing(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(notice_accepted=False)

    response = api.say(USER_A, msg())

    error = error_of(response, 403, "notice_required")
    assert error["details"] == {"current_version": NOTICE_VERSION}
    assert api.rig.model_calls() == 0 and api.rig.tools.calls == []
    assert api.rig.limiter.hits == [], "R10: antes de los límites y del trabajo"
    assert api.rig.conversations.appended == []
    assert "retry-after" not in response.headers


def test_ca34_accepting_the_notice_is_idempotent_and_unlocks_only_that_account(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(notice_accepted=False, default=lambda _r: submit_response())

    first = api.send("POST", NOTICE, USER_A, json={"version": NOTICE_VERSION})
    second = api.send("POST", NOTICE, USER_A, json={"version": NOTICE_VERSION})

    assert first.status_code == second.status_code == 200, first.text
    assert set(first.json()) == {"version", "accepted_at"}
    assert first.json()["version"] == NOTICE_VERSION
    assert second.json() == first.json(), "idempotente: la misma evidencia"
    assert len(api.rig.notices.rows[USER_A]) == 1
    assert api.say(USER_A, msg()).status_code == 200
    error_of(api.say(USER_B, msg()), 403, "notice_required")
    assert USER_B not in api.rig.notices.rows


def test_ca34_another_notice_version_is_409_and_saves_nothing(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(notice_accepted=False)

    response = api.send("POST", NOTICE, USER_A, json={"version": "999"})

    error = error_of(response, 409, "notice_version_mismatch")
    assert error["details"] == {"current_version": NOTICE_VERSION}
    assert api.rig.notices.accepts == [] and api.rig.notices.rows == {}
    error_of(api.say(USER_A, msg()), 403, "notice_required")


def test_t205_the_previous_notice_version_1_is_409_and_saves_nothing(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(notice_accepted=False)

    response = api.send("POST", NOTICE, USER_A, json={"version": "1"})

    error = error_of(response, 409, "notice_version_mismatch")
    assert error["details"] == {"current_version": "2"}
    assert api.rig.notices.accepts == [] and api.rig.notices.rows == {}
    error_of(api.say(USER_A, msg()), 403, "notice_required")


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"version": 1},
        {"version": None},
        {"version": ["1"]},
        [],
        {"version": "1", "user_id": "x"},
    ],
    ids=["empty", "number", "null", "list", "array", "extra_field"],
)
def test_ca34_an_invalid_notice_body_is_422(make_api: Callable[..., Api], body: Any) -> None:
    api = make_api(notice_accepted=False)

    response = api.send("POST", NOTICE, USER_A, json=body)

    error_of(response, 422, "validation_error")
    assert api.rig.notices.accepts == []


def test_ca34_an_acceptance_of_an_older_version_does_not_unlock_the_current_one(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(notice_accepted=False)
    from valmont.modules.assistant.application import AcceptedNotice

    api.rig.notices.rows[USER_A] = [AcceptedNotice("0", api.rig.clock.now())]

    error_of(api.say(USER_A, msg()), 403, "notice_required")
    state = api.send("GET", STATE, USER_A).json()
    assert state["notice"]["current_version"] == NOTICE_VERSION
    assert state["notice"]["accepted_version"] is None and state["notice"]["accepted_at"] is None


# --- CA-19, R8: 429 -----------------------------------------------------------------------------
@pytest.mark.parametrize(("seconds", "scope"), [(30, "minute"), (3600, "day"), (5, "global")])
def test_ca19_a_rate_limit_is_429_with_retry_after_and_details(
    make_api: Callable[..., Api], seconds: int, scope: str
) -> None:
    api = make_api(limiter_error=RateLimited(seconds, scope))

    response = api.say(USER_A, msg())

    error = error_of(response, 429, "rate_limited")
    assert error["details"] == {"retry_after_seconds": seconds, "scope": scope}
    assert response.headers["retry-after"] == str(seconds)
    assert api.rig.model_calls() == 0 and api.rig.conversations.appended == []


def test_ca19_a_shortcut_also_counts_against_the_limit(make_api: Callable[..., Api]) -> None:
    api = make_api(limiter_error=RateLimited(10, "minute"))

    response = api.say(USER_A, {"mode": "product", "quick_action": "catalog"})

    error_of(response, 429, "rate_limited")


# --- CA-18, R9: el modelo nunca produce un 5xx --------------------------------------------------
FAILURES: dict[str, BaseException] = {
    "unavailable": ProviderUnavailable("provider_unavailable"),
    "unavailable_budget": ProviderUnavailable("budget_exceeded"),
    "invalid_reply": InvalidModelReply("submit_reply ausente"),
    "refused": ProviderRefused("política de contenido"),
    "timeout": TimeoutError("agotado"),
    "plain_error": RuntimeError(LEAK),
    "connection": ConnectionError(LEAK),
}


@pytest.mark.parametrize("failure", FAILURES.values(), ids=FAILURES.keys())
def test_ca18_a_failing_model_answers_200_degraded_never_5xx(
    make_api: Callable[..., Api], failure: BaseException
) -> None:
    api = make_api(failure)

    response = api.say(USER_A, msg("Busco un reloj elegante"))

    assert response.status_code == 200, response.text
    body = response.json()
    assert_clean_reply(body)
    assert body["degraded"] is True
    assert body["degraded_reason"] == "provider_unavailable"
    assert body["message"]
    assert LEAK not in response.text, "el error del proveedor no sale en la respuesta"
    assert body["cards"], "R9: con tarjetas del catálogo (lectura de la BD)"


def test_ca18_the_degraded_answer_for_orders_is_200_too(make_api: Callable[..., Api]) -> None:
    api = make_api(ProviderUnavailable("down"))

    response = api.say(USER_A, msg("¿Dónde está mi pedido?", "order"))

    assert response.status_code == 200, response.text
    assert response.json()["degraded"] is True and response.json()["mode"] == "order"


@pytest.mark.parametrize(
    ("kwargs", "reason"),
    [
        ({"no_model": True}, "disabled"),
        ({"enabled": False}, "disabled"),
        ({"budget_exhausted": True}, "budget_exceeded"),
        ({"circuit_allowed": False}, "provider_unavailable"),
    ],
    ids=["no_key_or_off", "disabled", "budget", "circuit_open"],
)
def test_ca18_off_no_key_budget_and_open_circuit_are_200_degraded_without_the_model(
    make_api: Callable[..., Api], kwargs: dict[str, Any], reason: str
) -> None:
    api = make_api(**kwargs)

    response = api.say(USER_A, msg("Busco un reloj"))

    assert response.status_code == 200, response.text
    body = response.json()
    assert_clean_reply(body)
    assert body["degraded"] is True and body["degraded_reason"] == reason
    assert api.rig.model_calls() == 0


@pytest.mark.parametrize(
    "failure",
    [ProviderUnavailable("provider_unavailable"), InvalidModelReply("submit_reply")],
    ids=["provider_unavailable", "invalid_model_reply"],
)
def test_ca18_a_domain_error_that_escapes_the_use_case_is_still_200_degraded(
    make_api: Callable[..., Api], failure: Exception
) -> None:
    """§7.5: «un fallo del proveedor no es 500, es 200 degradado», venga de donde venga."""
    api = make_api()

    def explode(*_args: object) -> None:
        raise failure

    api.app.dependency_overrides[wiring().get_answer_message] = lambda: explode

    response = api.say(USER_A, msg("Hola", "recommendations"))

    assert response.status_code == 200, response.text
    body = response.json()
    assert_clean_reply(body)
    assert body["degraded"] is True and body["mode"] == "recommendations"
    assert body["cards"] == [] and body["out_of_scope"] is False


def test_ca18_a_failing_memory_store_still_answers_200(make_api: Callable[..., Api]) -> None:
    api = make_api(default=lambda _r: submit_response(), tastes=InMemoryTasteStore(fail=True))

    response = api.say(USER_A, msg())

    assert response.status_code == 200, response.text
    assert MEMORY_UNAVAILABLE_NOTE in response.json()["message"]


def test_an_error_of_our_own_is_500_internal_error_without_a_trace(
    make_api: Callable[..., Api],
) -> None:
    api = make_api()

    def explode(*_args: object) -> None:
        raise ZeroDivisionError(LEAK)

    api.app.dependency_overrides[wiring().get_answer_message] = lambda: explode

    response = api.say(USER_A, msg())

    error_of(response, 500, "internal_error")
    assert LEAK not in response.text


# --- R16: el rechazo fijo -----------------------------------------------------------------------
def test_ca30_an_out_of_scope_turn_answers_the_fixed_refusal_through_http(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(submit_response(scope="out_of_scope", message="Te cuento una receta de cocina"))

    response = api.say(USER_A, msg("dame una receta"))

    body = response.json()
    assert response.status_code == 200 and body["out_of_scope"] is True
    assert body["message"] == REFUSAL_MESSAGE and body["cards"] == []
    assert "receta de cocina" not in response.text


# --- CA-16, R1: la identidad es la de la sesión -------------------------------------------------
def test_ca16_the_use_case_receives_the_session_user_and_the_mode_and_slug_of_the_body(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(
        tools_response(call("search_products", {"query": "aurum", "limit": 3})),
        submit_response(message="Ok"),
        tool_results={"search_products": search_result(("aurum", "Aurum Automático", 8450000))},
    )

    api.say(USER_B, msg("aurum", "recommendations", context={"product_slug": "aurum"}))

    [(_, _, ctx)] = api.rig.tools.calls
    assert ctx.user_id == USER_B
    assert ctx.mode is Mode.RECOMMENDATIONS and ctx.product_slug == "aurum"
    assert isinstance(ctx.today, date)
    assert api.rig.limiter.hits == [USER_B]
    assert [u for u, *_ in api.rig.conversations.appended] == [USER_B]


@pytest.mark.parametrize(
    "extras",
    [
        {"params": {"user_id": str(USER_B)}},
        {"headers": {"X-User-Id": str(USER_B)}},
        {"headers": {"X-Forwarded-User": str(USER_B)}},
        {"cookies": {"user_id": str(USER_B)}},
    ],
    ids=["query", "header", "forwarded", "cookie"],
)
def test_ca16_a_user_id_in_the_query_header_or_cookie_is_ignored(
    make_api: Callable[..., Api], extras: dict[str, Any]
) -> None:
    api = make_api(default=lambda _r: submit_response())
    api.rig.tastes.seed(USER_B, taste(TasteKey.STYLE, "elegant", evidence=EVIDENCE))
    api.rig.tastes.seed(USER_A, taste(TasteKey.USAGE, "daily"))
    cookies = extras.pop("cookies", None)
    if cookies:
        api.client.cookies.update(cookies)

    listing = api.send("GET", TASTE, USER_A, **extras).json()["tastes"]
    state = api.send("GET", STATE, USER_A, **extras).json()
    sent = api.send("POST", MESSAGES, USER_A, json=msg(), **extras)

    assert [t["key"] for t in listing] == ["usage"]
    assert state["taste_count"] == 1
    assert [t["key"] for t in sent.json()["tastes"]] == ["usage"]
    assert [u for u, *_ in api.rig.conversations.appended] == [USER_A]


def test_ca16_each_account_reads_changes_and_deletes_only_its_own_data(
    make_api: Callable[..., Api],
) -> None:
    api = make_api(default=lambda _r: submit_response())
    api.rig.tastes.seed(
        USER_B,
        taste(TasteKey.STYLE, "elegant", TasteStatus.INFERRED, evidence=EVIDENCE),
        taste(TasteKey.BUDGET_MAX, 5_000_000),
    )
    api.say(USER_B, msg(MARKER))
    reads = [
        api.send("GET", TASTE, USER_A),
        api.send("GET", STATE, USER_A),
        api.send("GET", CONVERSATION, USER_A),
        api.send("GET", EXPORT, USER_A),
    ]

    for response in reads:
        assert response.status_code == 200
        assert EVIDENCE not in response.text and MARKER not in response.text
    assert reads[2].json() == {"conversation": None}
    assert api.send("DELETE", f"{TASTE}/budget_max", USER_A).status_code == 204
    assert api.send("DELETE", TASTE, USER_A).status_code == 204
    assert api.send("DELETE", CONVERSATION, USER_A).status_code == 204
    assert api.send("PUT", f"{TASTE}/style", USER_A, json={"value": "sporty"}).status_code == 200
    assert set(api.rig.tastes.rows[USER_B]) == {TasteKey.STYLE, TasteKey.BUDGET_MAX}
    assert api.rig.tastes.rows[USER_B][TasteKey.STYLE].value == "elegant"
    assert USER_B in api.rig.conversations.rows
    assert all(user == USER_A for user in api.rig.tastes.cleared + api.rig.conversations.deleted)


# --- CA-25, R15: logs sin contenido -------------------------------------------------------------
def turn_records(caplog: pytest.LogCaptureFixture) -> list[logging.LogRecord]:
    return [
        r
        for r in caplog.records
        if r.name.startswith("valmont.assistant") and "outcome=" in r.getMessage()
    ]


def valmont_text(caplog: pytest.LogCaptureFixture) -> str:
    return "\n".join(
        f"{r.name} {r.getMessage()} {r.exc_text or ''}"
        for r in caplog.records
        if r.name.startswith("valmont")
    )


def test_ca25_each_turn_logs_one_line_with_the_outcome_and_no_content(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    api = make_api(
        tools_response(call("search_products", {"query": "aurum", "limit": 3})),
        submit_response(
            message="Te propongo el Aurum",
            recommendations=[{"slug": "aurum", "reason": "Coincide"}],
            inferred=[{"key": "style", "value": "elegant", "evidence": EVIDENCE}],
        ),
        tool_results={"search_products": search_result(("aurum", "Aurum Automático", 8450000))},
    )

    response = api.say(USER_A, msg(f"Busco un reloj {MARKER}"))

    assert response.status_code == 200, response.text
    assert EVIDENCE in response.text, "la evidencia sí es para el cliente"
    [record] = turn_records(caplog)
    line = record.getMessage()
    assert "mode=product" in line and "outcome=ok" in line
    assert "prompt_tokens=" in line and "cost_usd_micros=" in line
    logged = valmont_text(caplog) + caplog.text
    for secret in (
        MARKER,
        EVIDENCE,
        "Aurum Automático",
        "Te propongo",
        str(USER_A),
        USER_A.hex,
        "testclient",
    ):
        assert secret not in logged, secret


def test_ca25_the_turn_line_reports_latency(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    """R15 y CA-25 piden `latency_ms` en la línea del turno."""
    caplog.set_level(logging.INFO)
    api = make_api(default=lambda _r: submit_response())

    api.say(USER_A, msg())

    [record] = turn_records(caplog)
    assert "latency_ms=" in record.getMessage()


@pytest.mark.parametrize(
    ("kwargs", "outcome"),
    [
        ({"no_model": True}, "degraded:disabled"),
        ({"budget_exhausted": True}, "degraded:budget_exceeded"),
        ({"default": lambda _r: submit_response(scope="out_of_scope")}, "out_of_scope"),
        ({"default": lambda _r: submit_response()}, "ok"),
    ],
    ids=["disabled", "budget", "out_of_scope", "ok"],
)
def test_ca25_the_outcome_names_what_happened(
    make_api: Callable[..., Api],
    caplog: pytest.LogCaptureFixture,
    kwargs: dict[str, Any],
    outcome: str,
) -> None:
    caplog.set_level(logging.INFO)
    api = make_api(**kwargs)

    api.say(USER_A, msg())

    [record] = turn_records(caplog)
    assert f"outcome={outcome}" in record.getMessage()


def test_ca25_a_refused_turn_is_logged_with_its_outcome_and_without_the_user(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO)
    api = make_api(notice_accepted=False)
    limited = make_api(limiter_error=RateLimited(30, "minute"))

    api.say(USER_A, msg(MARKER))
    limited.say(USER_A, msg(MARKER))

    outcomes = [r.getMessage() for r in turn_records(caplog)]
    assert any("outcome=notice_required" in line for line in outcomes), outcomes
    assert any("outcome=rate_limited" in line for line in outcomes), outcomes
    logged = valmont_text(caplog) + caplog.text
    assert MARKER not in logged and str(USER_A) not in logged


@pytest.mark.parametrize("failure", FAILURES.values(), ids=FAILURES.keys())
def test_ca25_a_provider_failure_is_logged_without_its_message_or_the_input(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture, failure: BaseException
) -> None:
    caplog.set_level(logging.DEBUG)
    api = make_api(failure)

    api.say(USER_A, msg(f"Hola {MARKER}"))

    logged = valmont_text(caplog) + caplog.text
    assert LEAK not in logged and MARKER not in logged and "clave@host" not in logged
    assert str(USER_A) not in logged


def test_ca25_a_domain_error_with_the_input_in_its_message_is_not_logged(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    api = make_api()

    def explode(*_args: object) -> None:
        raise ProviderUnavailable(f"fallo con {MARKER}")

    api.app.dependency_overrides[wiring().get_answer_message] = lambda: explode

    response = api.say(USER_A, msg(f"Hola {MARKER}"))

    assert response.status_code == 200 and MARKER not in response.text
    assert MARKER not in valmont_text(caplog) + caplog.text


def test_ca25_a_validation_error_logs_nothing_of_what_was_sent(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    api = make_api()

    response = api.say(USER_A, msg("a" * 1001 + MARKER))

    error_of(response, 422, "validation_error")
    assert MARKER not in valmont_text(caplog) + caplog.text


def test_ca25_product_cards_and_taste_values_are_not_in_the_log(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    api = make_api(
        tools_response(call("get_product_details", {"slug": "aurum"})),
        submit_response(message="Listo"),
        tool_results={"get_product_details": product_result("aurum", "Aurum Automático", 8450000)},
    )
    api.rig.tastes.seed(USER_A, taste(TasteKey.BUDGET_MAX, 7_654_321))

    api.say(USER_A, msg("¿Qué sabes del aurum?"))

    logged = valmont_text(caplog) + caplog.text
    assert "7654321" not in logged and "7,654,321" not in logged
    assert "Aurum Automático" not in logged


def test_the_auth_header_never_reaches_the_logs(
    make_api: Callable[..., Api], caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    api = make_api(default=lambda _r: submit_response())
    token = auth(USER_A)["Authorization"].split(" ", 1)[1]

    api.say(USER_A, msg())

    assert token not in caplog.text
