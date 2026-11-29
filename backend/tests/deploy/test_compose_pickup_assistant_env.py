"""T-220: el servicio `backend` de `deploy/compose.yml` pasa el recojo en tienda y el asistente
con valores por defecto seguros, y `deploy/.env.example` los declara. Solo lee archivos."""

import re
from pathlib import Path

import pytest

DEPLOY = Path(__file__).resolve().parents[3] / "deploy"
# variable -> valor por defecto de la interpolación `${VAR:-default}`
EXPECTED = {
    "PICKUP_STORE_NAME": "",
    "PICKUP_STORE_ADDRESS": "",
    "PICKUP_STORE_HOURS": "",
    "ASSISTANT_PROVIDER": "off",
    "OPENROUTER_API_KEY": "",
}


def _backend_environment() -> dict[str, str]:
    lines = (DEPLOY / "compose.yml").read_text(encoding="utf-8").splitlines()
    start = lines.index("  backend:")
    env: dict[str, str] = {}
    in_env = False
    for line in lines[start + 1 :]:
        if line and not line.startswith("   "):  # otro servicio (indentación de 2) o sección
            break
        if line == "    environment:":
            in_env = True
        elif in_env and line.startswith("      ") and not line.strip().startswith("#"):
            name, _, value = line.strip().partition(": ")
            env[name] = value
        elif in_env and line.startswith("    ") and not line.startswith("     "):
            break  # fin del bloque environment (depends_on, etc.)
    return env


@pytest.mark.parametrize(("name", "default"), EXPECTED.items())
def test_backend_receives_the_variable_with_a_safe_default(name: str, default: str) -> None:
    assert _backend_environment().get(name) == f"${{{name}:-{default}}}"


def test_backend_still_runs_in_prod_without_a_literal_assistant_secret() -> None:
    env = _backend_environment()
    assert env["ENVIRONMENT"] == "prod"
    assert "sk-" not in "".join(env.values())


@pytest.mark.parametrize(("name", "default"), EXPECTED.items())
def test_env_example_declares_the_variable_with_its_default(name: str, default: str) -> None:
    lines = (DEPLOY / ".env.example").read_text(encoding="utf-8").splitlines()
    assert f"{name}={default}" in lines


def test_env_example_never_enables_the_fake_provider() -> None:
    text = (DEPLOY / ".env.example").read_text(encoding="utf-8")
    assert not re.search(r"^ASSISTANT_PROVIDER=(fake|openrouter)", text, re.MULTILINE)
