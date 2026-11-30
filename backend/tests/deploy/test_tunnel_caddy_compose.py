"""T-236: túnel rápido de Cloudflare para la demostración. Caddy tiene un sitio interno `:8081`
que reenvía al frontend con `X-Forwarded-Proto https`; el servicio `tunnel` de compose es opcional
(perfil), fijo en versión y sin reinicio; `deploy/scripts/tunnel.sh` cambia solo PUBLIC_URL
y lo restaura.
Lee archivos y ejecuta tunnel.sh contra un `docker` simulado (sin Docker ni red)."""

import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
DEPLOY = ROOT / "deploy"
SCRIPT = DEPLOY / "scripts" / "tunnel.sh"
TUNNEL_PORT = "8081"
FORWARD_PROTO = "header_up X-Forwarded-Proto https"
HOME_URL = "https://localhost:18443"
TUNNEL_URL = "https://calm-river-sky-moon.trycloudflare.com"
OTHER_TUNNEL_URL = "https://other-new-url-here.trycloudflare.com"
CANARY = "S3cr3t-do-not-print-0123456789"


def _caddy_blocks() -> dict[str, str]:
    """Bloques de primer nivel del Caddyfile: cabecera -> cuerpo (sin parsear Caddy entero)."""
    blocks: dict[str, str] = {}
    name: str | None = None
    body: list[str] = []
    for line in (DEPLOY / "Caddyfile").read_text(encoding="utf-8").splitlines():
        if name is None:
            if line and not line.startswith(("#", "\t", " ")) and line.endswith("{"):
                name, body = line[:-1].strip(), []
        elif line == "}":
            blocks[name] = "\n".join(body)
            name = None
        else:
            body.append(line)
    return blocks


def _service_block(name: str) -> str:
    lines = (DEPLOY / "compose.yml").read_text(encoding="utf-8").splitlines()
    start = lines.index(f"  {name}:")
    block: list[str] = []
    for line in lines[start + 1 :]:
        if line and not line.startswith("   "):
            break
        block.append(line)
    return "\n".join(block)


# --- Caddyfile -------------------------------------------------------------------------------


def test_caddyfile_has_an_internal_tunnel_site_on_8081() -> None:
    site = _caddy_blocks()[f"http://:{TUNNEL_PORT}"]
    assert "import sitio" in site
    assert "reverse_proxy frontend:4321" in site
    assert FORWARD_PROTO in site


def test_forwarded_proto_is_forced_only_on_the_tunnel_site() -> None:
    code = [
        x
        for x in (DEPLOY / "Caddyfile").read_text(encoding="utf-8").splitlines()
        if not x.strip().startswith("#")
    ]
    assert sum("X-Forwarded-Proto" in x for x in code) == 1
    blocks = _caddy_blocks()
    for name, body in blocks.items():
        if name != f"http://:{TUNNEL_PORT}":
            assert "X-Forwarded-Proto" not in body, name


def test_main_site_still_proxies_the_frontend_without_forcing_the_proto() -> None:
    site = _caddy_blocks()["{$SITE_ADDRESS:localhost}"]
    assert "import sitio" in site
    assert "reverse_proxy frontend:4321" in site
    assert "X-Forwarded-Proto" not in site


def test_shared_snippet_has_all_routes_but_not_the_frontend_proxy() -> None:
    snippet = _caddy_blocks()["(sitio)"]
    assert "reverse_proxy frontend" not in snippet
    assert "X-Forwarded-Proto" not in snippet
    # cabeceras, HSTS condicional, errores de API y rutas de backend: ambos sitios las heredan
    for needle in (
        "import cabeceras",
        "Strict-Transport-Security",
        "handle_errors",
        "handle /api/*",
        "reverse_proxy backend:8000",
        "handle /auth/v1/*",
        "handle /storage/v1/*",
        "reverse_proxy kong:8000",
        "max_size 6MiB",
    ):
        assert needle in snippet, needle


def test_the_frontend_is_proxied_only_from_the_two_public_sites() -> None:
    proxied = [n for n, b in _caddy_blocks().items() if "reverse_proxy frontend:4321" in b]
    assert sorted(proxied) == sorted(["{$SITE_ADDRESS:localhost}", f"http://:{TUNNEL_PORT}"])


# --- compose.yml -----------------------------------------------------------------------------


def test_tunnel_service_is_opt_in_pinned_and_never_restarts() -> None:
    block = _service_block("tunnel")
    assert re.search(r'^    profiles: \["tunnel"\]$', block, re.M)
    assert re.search(r"^    image: cloudflare/cloudflared:\d+\.\d+\.\d+$", block, re.M)
    assert "latest" not in block
    assert re.search(r'^    restart: "no"$', block, re.M)
    assert f"http://caddy:{TUNNEL_PORT}" in block
    assert "--url" in block


def test_tunnel_service_has_no_ports_and_nothing_depends_on_it() -> None:
    assert "ports:" not in _service_block("tunnel")
    compose = (DEPLOY / "compose.yml").read_text(encoding="utf-8")
    assert len(re.findall(r"^  tunnel:$", compose, re.M)) == 1
    for other in ("db", "auth", "storage", "kong", "backend", "frontend", "caddy"):
        assert "tunnel" not in _service_block(other), other


def test_internal_tunnel_port_is_never_published() -> None:
    ports = _service_block("caddy").split("    ports:")[1].split("    environment:")[0]
    assert TUNNEL_PORT not in ports
    code = [
        x
        for x in (DEPLOY / "compose.yml").read_text(encoding="utf-8").splitlines()
        if not x.strip().startswith("#")
    ]
    mentions = [x for x in code if TUNNEL_PORT in x]
    assert (
        len(mentions) == 1 and "--url" in mentions[0]
    )  # solo el comando del túnel, ningún `ports:`


def test_other_services_are_not_in_the_tunnel_profile() -> None:
    compose = (DEPLOY / "compose.yml").read_text(encoding="utf-8")
    assert compose.count('profiles: ["tunnel"]') == 1


@pytest.mark.skipif(shutil.which("git") is None, reason="git no disponible")
def test_the_previous_public_url_backup_is_ignored_by_git() -> None:
    res = subprocess.run(
        ["git", "check-ignore", "-q", "deploy/.env.tunnel-previous"],
        cwd=ROOT,
        check=False,
    )
    assert res.returncode == 0


# --- tunnel.sh con un `docker` simulado ------------------------------------------------------

SH = shutil.which("sh")
needs_sh = pytest.mark.skipif(SH is None, reason="sh no disponible")

_DOCKER_SHIM = """#!/bin/sh
echo "$*" >> "$SHIM_LOG"
case "$*" in
  *"logs tunnel"*) [ -n "${SHIM_URL:-}" ] && echo "INF |  $SHIM_URL  |" ;;
esac
exit 0
"""


class Sandbox:
    def __init__(self, tmp_path: Path) -> None:
        self.bin = tmp_path / "bin"
        self.bin.mkdir()
        for name, body in (
            ("docker", _DOCKER_SHIM),
            ("curl", "#!/bin/sh\nexit 0\n"),
            ("sleep", "#!/bin/sh\nexit 0\n"),
        ):
            (self.bin / name).write_text(body, encoding="utf-8", newline="\n")
        self.env_file = tmp_path / "stack.env"
        self.env_file.write_text(
            f"POSTGRES_PASSWORD={CANARY}\nPUBLIC_URL={HOME_URL}\nHSTS_MAX_AGE=\n",
            encoding="utf-8",
            newline="\n",
        )
        self.previous = Path(f"{self.env_file}.tunnel-previous")
        self.log = tmp_path / "docker.log"
        self.log.write_text("", encoding="utf-8")

    def run(self, *args: str, url: str | None = TUNNEL_URL, env_file: Path | None = None):
        env = {
            **os.environ,
            "PATH": f"{self.bin}{os.pathsep}{os.environ['PATH']}",
            "ENV_FILE": (env_file or self.env_file).as_posix(),
            "SHIM_LOG": self.log.as_posix(),
            "SHIM_URL": url or "",
        }
        return subprocess.run(
            [SH or "sh", SCRIPT.as_posix(), *args],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )

    def public_url(self) -> str:
        line = next(
            x
            for x in self.env_file.read_text(encoding="utf-8").splitlines()
            if x.startswith("PUBLIC_URL=")
        )
        return line.removeprefix("PUBLIC_URL=")

    def calls(self) -> list[str]:
        return self.log.read_text(encoding="utf-8").splitlines()


@pytest.fixture
def sandbox(tmp_path: Path) -> Sandbox:
    return Sandbox(tmp_path)


@needs_sh
def test_script_requires_a_known_command(sandbox: Sandbox) -> None:
    res = sandbox.run("explotar")
    assert res.returncode == 2
    assert "up|down|status" in res.stderr
    assert sandbox.calls() == []


@needs_sh
def test_script_fails_clearly_without_an_env_file(sandbox: Sandbox, tmp_path: Path) -> None:
    res = sandbox.run("up", env_file=tmp_path / "no-existe.env")
    assert res.returncode == 1
    assert "Falta" in res.stderr
    assert sandbox.calls() == []


@needs_sh
def test_up_sets_only_public_url_and_keeps_the_previous_value(sandbox: Sandbox) -> None:
    res = sandbox.run("up")
    assert res.returncode == 0, res.stderr
    assert sandbox.public_url() == TUNNEL_URL
    assert sandbox.previous.read_text(encoding="utf-8").strip() == HOME_URL
    text = sandbox.env_file.read_text(encoding="utf-8")
    assert f"POSTGRES_PASSWORD={CANARY}" in text and "HSTS_MAX_AGE=" in text
    assert text.count("PUBLIC_URL=") == 1
    calls = sandbox.calls()
    assert any("--profile tunnel up -d tunnel" in c for c in calls)
    assert any("up -d --build --wait" in c for c in calls)


@needs_sh
def test_up_is_idempotent_and_does_not_lose_the_original_value(sandbox: Sandbox) -> None:
    assert sandbox.run("up").returncode == 0
    builds = sum("--build" in c for c in sandbox.calls())
    assert sandbox.run("up").returncode == 0
    assert sandbox.public_url() == TUNNEL_URL
    assert sandbox.previous.read_text(encoding="utf-8").strip() == HOME_URL
    assert sum("--build" in c for c in sandbox.calls()) == builds  # misma URL: no reconstruye


@needs_sh
def test_up_with_a_new_tunnel_url_keeps_the_original_home_url(sandbox: Sandbox) -> None:
    assert sandbox.run("up").returncode == 0
    assert sandbox.run("up", url=OTHER_TUNNEL_URL).returncode == 0
    assert sandbox.public_url() == OTHER_TUNNEL_URL
    assert sandbox.previous.read_text(encoding="utf-8").strip() == HOME_URL  # no el túnel anterior


@needs_sh
def test_down_restores_public_url_and_removes_the_backup(sandbox: Sandbox) -> None:
    assert sandbox.run("up").returncode == 0
    res = sandbox.run("down")
    assert res.returncode == 0, res.stderr
    assert sandbox.public_url() == HOME_URL
    assert not sandbox.previous.exists()
    calls = sandbox.calls()
    assert any("rm -sf tunnel" in c for c in calls)
    assert "trycloudflare" not in sandbox.env_file.read_text(encoding="utf-8")
    assert f"POSTGRES_PASSWORD={CANARY}" in sandbox.env_file.read_text(encoding="utf-8")


@needs_sh
def test_down_without_a_running_tunnel_changes_nothing(sandbox: Sandbox) -> None:
    before = sandbox.env_file.read_text(encoding="utf-8")
    res = sandbox.run("down")
    assert res.returncode == 0, res.stderr
    assert sandbox.env_file.read_text(encoding="utf-8") == before
    assert not any("--build" in c for c in sandbox.calls())


@needs_sh
def test_up_without_a_tunnel_url_fails_and_leaves_the_env_untouched(sandbox: Sandbox) -> None:
    before = sandbox.env_file.read_text(encoding="utf-8")
    res = sandbox.run("up", url=None)
    assert res.returncode == 1
    assert "no dio una URL" in res.stderr
    assert sandbox.env_file.read_text(encoding="utf-8") == before
    assert not sandbox.previous.exists()
    assert not any("--build" in c for c in sandbox.calls())


@needs_sh
@pytest.mark.parametrize("command", ["up", "down", "status"])
def test_script_never_prints_secrets_from_the_env_file(sandbox: Sandbox, command: str) -> None:
    sandbox.run("up")
    res = sandbox.run(command)
    assert CANARY not in res.stdout + res.stderr
    assert CANARY not in "\n".join(sandbox.calls())


@needs_sh
def test_status_reports_the_public_url(sandbox: Sandbox) -> None:
    res = sandbox.run("status")
    assert res.returncode == 0
    assert f"PUBLIC_URL={HOME_URL}" in res.stdout
