"""T-222 (D-068): el servicio `auth` del stack de lanzamiento usa las plantillas y los asuntos en
español de `supabase/config.toml`, servidos por Caddy en un puerto interno. Solo lee archivos."""

import re
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
KINDS = ("confirmation", "recovery", "magic_link", "email_change", "invite")
INTERNAL_PORT = "8090"


def _service_block(name: str) -> list[str]:
    lines = (ROOT / "deploy" / "compose.yml").read_text(encoding="utf-8").splitlines()
    start = lines.index(f"  {name}:")
    block: list[str] = []
    for line in lines[start + 1 :]:
        if line and not line.startswith("   "):  # siguiente servicio o sección
            break
        block.append(line)
    return block


def _auth_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in _service_block("auth"):
        if line.startswith("      ") and not line.strip().startswith("#"):
            key, _, value = line.strip().partition(": ")
            env[key] = value
    return env


def _config_templates() -> dict[str, dict[str, str]]:
    config = tomllib.loads((ROOT / "supabase" / "config.toml").read_text(encoding="utf-8"))
    return config["auth"]["email"]["template"]


@pytest.mark.parametrize("kind", KINDS)
def test_subject_matches_supabase_config(kind: str) -> None:
    expected = _config_templates()[kind]["subject"]
    assert _auth_env().get(f"GOTRUE_MAILER_SUBJECTS_{kind.upper()}") == expected


@pytest.mark.parametrize("kind", KINDS)
def test_template_url_points_to_internal_caddy_and_an_existing_file(kind: str) -> None:
    url = _auth_env().get(f"GOTRUE_MAILER_TEMPLATES_{kind.upper()}", "")
    match = re.fullmatch(rf"http://caddy:{INTERNAL_PORT}/([a-z_]+\.html)", url)
    assert match, url
    assert (ROOT / "supabase" / "templates" / match.group(1)).is_file()
    # misma plantilla que en desarrollo (config.toml)
    assert _config_templates()[kind]["content_path"].endswith(f"/templates/{match.group(1)}")


def test_no_template_or_subject_is_left_to_the_english_default() -> None:
    env = _auth_env()
    for kind in KINDS:
        assert f"GOTRUE_MAILER_TEMPLATES_{kind.upper()}" in env
        assert f"GOTRUE_MAILER_SUBJECTS_{kind.upper()}" in env


def test_caddy_never_publishes_the_internal_templates_port() -> None:
    block = "\n".join(_service_block("caddy"))
    ports = block.split("    ports:")[1].split("    environment:")[0]
    assert INTERNAL_PORT not in ports
    assert "../supabase/templates:/srv/email-templates:ro" in block


def test_caddyfile_serves_templates_read_only_without_listing() -> None:
    text = (ROOT / "deploy" / "Caddyfile").read_text(encoding="utf-8")
    site = text.split(f"http://:{INTERNAL_PORT} {{")[1].split("\n}")[0]
    assert "root * /srv/email-templates" in site
    assert "file_server" in site
    assert "browse" not in site.replace("sin browse", "")
