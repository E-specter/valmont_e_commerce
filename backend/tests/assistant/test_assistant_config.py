"""Configuración, fábrica del modelo y secreto (SPEC §8.1, R12, R13; CA-ASSISTANT-24).

Sin red: la fábrica real se ejercita parchando `httpx.Client.send`. Las pruebas aíslan `Settings`
del `.env` real y del entorno del proceso."""

import json
import logging
import re
import subprocess
import tomllib
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from tests.assistant.openrouter_helpers import (
    CRED,
    FALLBACK,
    PRIMARY,
    log_text,
    make_request,
    ok_json,
)
from valmont.main import create_app
from valmont.modules.assistant.adapters.fake_model import DeterministicFakeModel
from valmont.modules.assistant.adapters.model_factory import get_language_model
from valmont.modules.assistant.adapters.openrouter_model import OpenRouterModel
from valmont.shared.config import Settings

BACKEND = Path(__file__).resolve().parents[2]
REPO = BACKEND.parent
ENV_NAMES = (
    "ENVIRONMENT",
    "OPENROUTER_API_KEY",
    "OPENROUTER_BASE_URL",
    "ASSISTANT_PROVIDER",
    "ASSISTANT_MODEL",
    "ASSISTANT_FALLBACK_MODEL",
    "ASSISTANT_MAX_TOKENS",
    "ASSISTANT_REQUEST_TIMEOUT_S",
    "ASSISTANT_DAILY_BUDGET_USD",
    "ASSISTANT_USER_PER_MIN",
    "ASSISTANT_USER_PER_DAY",
    "ASSISTANT_GLOBAL_PER_MIN",
    "ASSISTANT_MAX_PRICE_PROMPT",
    "ASSISTANT_MAX_PRICE_COMPLETION",
)


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ENV_NAMES:
        monkeypatch.delenv(name, raising=False)


def settings(**values: Any) -> Settings:
    return Settings(_env_file=None, **values)


class Captured:
    """Parcha `httpx.Client.send`: ninguna prueba toca la red y se ve lo que saldría."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, status: int = 200):
        self.requests: list[httpx.Request] = []
        self.status = status

        def fake_send(client: httpx.Client, request: httpx.Request, **_kw: Any) -> httpx.Response:
            self.requests.append(request)
            return httpx.Response(self.status, json=ok_json(), request=request)

        monkeypatch.setattr(httpx.Client, "send", fake_send)

    def bodies(self) -> list[dict[str, Any]]:
        return [json.loads(r.content) for r in self.requests]


# --- Valores por defecto ---
def test_defaults_match_spec_8_1() -> None:
    s = settings()
    assert s.openrouter_api_key is None
    assert s.openrouter_base_url == "https://openrouter.ai/api/v1"
    assert s.assistant_provider == "off"
    assert (s.assistant_model, s.assistant_fallback_model) == (PRIMARY, FALLBACK)
    assert (s.assistant_max_tokens, s.assistant_request_timeout_s) == (2048, 20)
    assert s.assistant_daily_budget_usd == 5.0
    assert (s.assistant_user_per_min, s.assistant_user_per_day, s.assistant_global_per_min) == (
        10,
        100,
        60,
    )
    assert (s.assistant_max_price_prompt, s.assistant_max_price_completion) == (None, None)


def test_environment_overrides_every_assistant_field(monkeypatch: pytest.MonkeyPatch) -> None:
    for name, value in {
        "ASSISTANT_PROVIDER": "openrouter",
        "ASSISTANT_MODEL": "a/b",
        "ASSISTANT_FALLBACK_MODEL": "c/d",
        "ASSISTANT_MAX_TOKENS": "512",
        "ASSISTANT_REQUEST_TIMEOUT_S": "9.5",
        "ASSISTANT_DAILY_BUDGET_USD": "1.25",
        "ASSISTANT_USER_PER_MIN": "3",
        "ASSISTANT_USER_PER_DAY": "30",
        "ASSISTANT_GLOBAL_PER_MIN": "7",
        "ASSISTANT_MAX_PRICE_PROMPT": "1.5",
        "ASSISTANT_MAX_PRICE_COMPLETION": "6",
    }.items():
        monkeypatch.setenv(name, value)
    s = settings()
    assert (s.assistant_provider, s.assistant_model, s.assistant_fallback_model) == (
        "openrouter",
        "a/b",
        "c/d",
    )
    assert (s.assistant_max_tokens, s.assistant_request_timeout_s) == (512, 9.5)
    assert (s.assistant_daily_budget_usd, s.assistant_user_per_min) == (1.25, 3)
    assert (s.assistant_user_per_day, s.assistant_global_per_min) == (30, 7)
    assert (s.assistant_max_price_prompt, s.assistant_max_price_completion) == (1.5, 6.0)


def test_unknown_provider_is_rejected() -> None:
    with pytest.raises(ValidationError):
        settings(assistant_provider="anthropic")


@pytest.mark.parametrize(
    "field",
    [
        "assistant_request_timeout_s",
        "assistant_max_tokens",
        "assistant_user_per_min",
        "assistant_user_per_day",
        "assistant_global_per_min",
    ],
)
@pytest.mark.parametrize("bad", [0, -1])
def test_timeouts_tokens_and_limits_must_be_positive(field: str, bad: int) -> None:
    with pytest.raises(ValidationError):
        settings(**{field: bad})


@pytest.mark.parametrize(
    "field",
    ["assistant_daily_budget_usd", "assistant_max_price_prompt", "assistant_max_price_completion"],
)
def test_budget_and_prices_cannot_be_negative(field: str) -> None:
    with pytest.raises(ValidationError):
        settings(**{field: -0.01})


def test_max_tokens_has_an_upper_bound_so_a_typo_cannot_blow_up_the_cost() -> None:
    """T-192 (F-2): `max_tokens` ≤ 2.048 por llamada (antes 1.024, que truncaba el JSON)."""
    assert settings(assistant_max_tokens=2048).assistant_max_tokens == 2048
    for too_big in (2049, 1_000_000):
        with pytest.raises(ValidationError):
            settings(assistant_max_tokens=too_big)


# --- Secreto en la configuración ---
def test_key_is_a_secret_and_hidden_everywhere_in_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", CRED)
    s = settings()
    assert isinstance(s.openrouter_api_key, SecretStr)
    assert s.openrouter_api_key.get_secret_value() == CRED
    for view in (
        repr(s),
        str(s),
        s.model_dump_json(),
        json.dumps(s.model_dump(), default=str),
        repr(s.model_dump()),
        json.dumps(Settings.model_json_schema()),
    ):
        assert CRED not in view


def test_key_never_reaches_openapi_or_responses(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", CRED)
    monkeypatch.setenv("ASSISTANT_PROVIDER", "openrouter")
    app = create_app()
    assert CRED not in json.dumps(app.openapi())


def test_validation_errors_of_settings_do_not_echo_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", CRED)
    with pytest.raises(ValidationError) as caught:
        settings(assistant_max_tokens=-1)
    assert CRED not in str(caught.value) and CRED not in repr(caught.value)


# --- Fábrica ---
def test_provider_off_builds_nothing_even_with_a_key() -> None:
    assert get_language_model(settings(openrouter_api_key=CRED)) is None


@pytest.mark.parametrize("key", [None, "", "   ", "\t\n"])
def test_openrouter_without_a_usable_key_builds_nothing_and_does_not_fail(
    key: str | None, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    assert (
        get_language_model(settings(assistant_provider="openrouter", openrouter_api_key=key))
        is None
    )
    assert CRED not in log_text(caplog)


def test_an_empty_key_in_the_env_file_like_env_example_builds_nothing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.setenv("ASSISTANT_PROVIDER", "openrouter")
    assert get_language_model(settings()) is None


def test_openrouter_with_a_key_builds_the_real_client_without_touching_the_network(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent = Captured(monkeypatch)
    model = get_language_model(settings(assistant_provider="openrouter", openrouter_api_key=CRED))
    assert isinstance(model, OpenRouterModel)
    assert sent.requests == []  # construir no llama
    assert CRED not in repr(model)


def test_the_factory_unwraps_the_secret_explicitly_into_the_header_only(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent = Captured(monkeypatch)
    model = get_language_model(settings(assistant_provider="openrouter", openrouter_api_key=CRED))
    assert model is not None
    model.complete(make_request())
    (request,) = sent.requests
    assert request.headers["authorization"] == f"Bearer {CRED}"  # no «**********»
    assert request.url.host == "openrouter.ai"
    assert CRED not in request.content.decode() and CRED not in str(request.url)


def test_the_factory_wires_every_setting_into_the_request(monkeypatch: pytest.MonkeyPatch) -> None:
    sent = Captured(monkeypatch)
    model = get_language_model(
        settings(
            assistant_provider="openrouter",
            openrouter_api_key=CRED,
            assistant_model="x/principal",
            assistant_fallback_model="x/respaldo",
            assistant_max_tokens=300,
            assistant_request_timeout_s=4.5,
            assistant_max_price_prompt=1.5,
            assistant_max_price_completion=6.0,
        )
    )
    assert model is not None
    model.complete(make_request())
    (body,) = sent.bodies()
    assert body["model"] == "x/principal"
    assert body["models"] == ["x/principal", "x/respaldo"]
    assert body["max_tokens"] <= 300
    assert body["provider"]["max_price"] == {"prompt": 1.5, "completion": 6.0}
    assert body["provider"]["zdr"] is True and body["provider"]["data_collection"] == "deny"
    assert sent.requests[0].extensions["timeout"]["read"] == 4.5


def test_an_empty_fallback_model_means_no_fallback_not_an_empty_model_name(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent = Captured(monkeypatch)
    monkeypatch.setenv("ASSISTANT_FALLBACK_MODEL", "")
    model = get_language_model(settings(assistant_provider="openrouter", openrouter_api_key=CRED))
    assert model is not None
    model.complete(make_request())
    (body,) = sent.bodies()
    assert "" not in body.get("models", [])


def test_fake_is_allowed_outside_prod_and_needs_no_key() -> None:
    for env in ("dev", "test"):
        model = get_language_model(settings(assistant_provider="fake", environment=env))
        assert isinstance(model, DeterministicFakeModel)


def test_fake_in_prod_refuses_to_start_even_with_a_key() -> None:
    with pytest.raises((RuntimeError, ValidationError)):
        get_language_model(
            settings(assistant_provider="fake", environment="prod", openrouter_api_key=CRED)
        )


def test_real_provider_and_off_remain_valid_in_prod(monkeypatch: pytest.MonkeyPatch) -> None:
    Captured(monkeypatch)
    assert get_language_model(settings(environment="prod")) is None
    real = settings(environment="prod", assistant_provider="openrouter", openrouter_api_key=CRED)
    assert isinstance(get_language_model(real), OpenRouterModel)


# --- .env.example, pyproject, repositorio ---
def test_env_example_lists_the_key_without_a_value_and_stays_off() -> None:
    text = (BACKEND / ".env.example").read_text(encoding="utf-8")
    assert re.search(r"^\s*#?\s*OPENROUTER_API_KEY=\s*$", text, re.MULTILINE)
    assert not re.search(r"^[A-Z_]*(KEY|SECRET|PASSWORD|TOKEN)[A-Z_]*=.+", text, re.MULTILINE)
    assert "sk-or-" not in text


def test_copying_env_example_to_env_parses_and_leaves_the_assistant_off() -> None:
    parsed = Settings(_env_file=BACKEND / ".env.example")
    assert parsed.assistant_provider == "off"
    assert get_language_model(parsed) is None
    assert not (parsed.openrouter_api_key and parsed.openrouter_api_key.get_secret_value())


def test_pytest_config_keeps_integration_selectable_and_hides_llm_eval() -> None:
    config = tomllib.loads((BACKEND / "pyproject.toml").read_text(encoding="utf-8"))
    options = config["tool"]["pytest"]["ini_options"]
    markers = " ".join(options["markers"])
    assert "integration" in markers and "llm_eval" in markers
    assert "not llm_eval" in options["addopts"]
    assert "not integration" in options["addopts"]  # sigue fuera por defecto


def test_no_new_dependencies_were_declared() -> None:
    config = tomllib.loads((BACKEND / "pyproject.toml").read_text(encoding="utf-8"))
    declared = " ".join(config["project"]["dependencies"]).lower()
    for forbidden in ("openai", "anthropic", "openrouter", "litellm", "langchain", "tenacity"):
        assert forbidden not in declared


def test_env_file_is_ignored_by_git() -> None:
    result = subprocess.run(
        ["git", "check-ignore", "-q", "backend/.env"], cwd=REPO, capture_output=True, check=False
    )
    assert result.returncode == 0


def test_no_key_like_value_in_docs_backend_sources_or_frontend() -> None:
    pattern = re.compile(r"sk-or-v1-[A-Za-z0-9]{16,}")
    roots = [REPO / "docs", BACKEND / "src", BACKEND / ".env.example", REPO / "frontend" / "src"]
    for root in roots:
        files = [root] if root.is_file() else [f for f in root.rglob("*") if f.is_file()]
        for file in files:
            if file.suffix in {".png", ".jpg", ".webp", ".svg", ".woff2", ".ico", ".pyc"}:
                continue
            content = file.read_text(encoding="utf-8", errors="ignore")
            assert not pattern.search(content), f"clave literal en {file}"


def test_the_frontend_does_not_know_the_provider_key() -> None:
    for file in (REPO / "frontend" / "src").rglob("*"):
        if file.is_file() and file.suffix in {".ts", ".tsx", ".astro", ".js", ".mjs", ".json"}:
            assert "OPENROUTER" not in file.read_text(encoding="utf-8", errors="ignore"), file


# --- openrouter_base_url: https (decisión del Leader) ---
@pytest.mark.parametrize(
    "url",
    [
        "https://openrouter.ai/api/v1",
        "https://proxy.interno.example/api/v1",
    ],
)
@pytest.mark.parametrize("env", ["dev", "test", "prod"])
def test_https_base_url_is_accepted_everywhere(url: str, env: str) -> None:
    assert settings(openrouter_base_url=url, environment=env).openrouter_base_url == url


@pytest.mark.parametrize(
    "url",
    [
        "http://openrouter.ai/api/v1",
        "http://example.com/v1",
        "ftp://openrouter.ai/v1",
        "openrouter.ai/api/v1",
        "",
        "http://localhost.evil.example/v1",
        "http://127.0.0.1.evil.example/v1",
        "http://localhost@evil.example/v1",
        "http://evil.example/localhost",
        "http://evil.example/?h=127.0.0.1",
    ],
)
@pytest.mark.parametrize("env", ["dev", "test", "prod"])
def test_plain_http_to_a_remote_host_and_other_schemes_are_rejected(url: str, env: str) -> None:
    with pytest.raises(ValidationError):
        settings(openrouter_base_url=url, environment=env)


@pytest.mark.parametrize("url", ["http://localhost:8080/v1", "http://127.0.0.1:9000/api/v1"])
@pytest.mark.parametrize("env", ["dev", "test"])
def test_http_is_only_for_localhost_outside_prod(url: str, env: str) -> None:
    assert settings(openrouter_base_url=url, environment=env).openrouter_base_url == url


@pytest.mark.parametrize("url", ["http://localhost:8080/v1", "http://127.0.0.1:9000/api/v1"])
def test_http_localhost_is_rejected_in_prod(url: str) -> None:
    with pytest.raises(ValidationError):
        settings(openrouter_base_url=url, environment="prod")


def test_a_rejected_base_url_error_does_not_echo_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", CRED)
    with pytest.raises(ValidationError) as caught:
        settings(openrouter_base_url="http://example.com/v1")
    assert CRED not in str(caught.value)


def test_the_client_can_be_closed_twice_without_error() -> None:
    from tests.assistant.openrouter_helpers import Wire, make_model

    model = make_model(Wire())
    model.close()
    model.close()
