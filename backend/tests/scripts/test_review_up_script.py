"""`scripts/review-up.sh` (T-150, T-159): el paso del admin no aborta y no filtra la service_role.

Se extrae el bloque real (de `sr="$(` a `unset sr`) y se ejecuta con `npx` y `uv` falsos. La tabla
de credenciales (bloque final, desde `# T-159`) se ejecuta sobre un `backend/.env` de prueba:
muestra las dos contraseñas de revisión y nada más del `.env`.
"""

import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "review-up.sh"
FAKE_KEY = "svc-fake-key-0000"
# Salida de `supabase status -o env` en Windows: valor entre comillas y CRLF
STATUS_CRLF = "printf 'SERVICE_ROLE_KEY=\"" + FAKE_KEY + "\"\\r\\n'"
UV_RECORDS_KEY = 'printf "%s" "${SUPABASE_SERVICE_ROLE_KEY:-}" > "$UV_SEEN"'
TAIL = 'echo CONTINUA\necho "global=[${SUPABASE_SERVICE_ROLE_KEY:-}]"'


def _block() -> str:
    src = SCRIPT.read_text(encoding="utf-8")
    match = re.search(r'^sr="\$\(.*?^unset sr$', src, re.MULTILINE | re.DOTALL)
    assert match, "no se encontró el bloque del admin de revisión en review-up.sh"
    return match.group(0)


def _fake_bin(directory: Path, name: str, body: str) -> None:
    path = directory / name
    path.write_text(f"#!/bin/sh\n{body}\n", encoding="utf-8", newline="\n")
    path.chmod(0o755)


def _run(tmp_path, npx_body: str, uv_body: str = UV_RECORDS_KEY):
    bash = shutil.which("bash")
    if not bash:
        pytest.fail("Hace falta bash (Git Bash) para probar review-up.sh", pytrace=False)
    fake = tmp_path / "bin"
    fake.mkdir()
    _fake_bin(fake, "npx", npx_body)
    _fake_bin(fake, "uv", uv_body)
    work = tmp_path / "work"
    (work / "backend").mkdir(parents=True)
    seen = tmp_path / "uv_seen"
    script = f"set -euo pipefail\n{_block()}\n{TAIL}\n"
    env = {**os.environ, "PATH": f"{fake}{os.pathsep}{os.environ['PATH']}", "UV_SEEN": str(seen)}
    env.pop("SUPABASE_SERVICE_ROLE_KEY", None)
    proc = subprocess.run(
        [bash, "-c", script], cwd=work, env=env, capture_output=True, text=True, timeout=60
    )
    return proc, seen


def test_failed_supabase_status_warns_and_script_continues(tmp_path):
    proc, seen = _run(tmp_path, "exit 1")
    assert proc.returncode == 0
    assert "CONTINUA" in proc.stdout
    assert "sin SERVICE_ROLE_KEY" in proc.stderr
    assert not seen.exists()  # review_admin no se lanzó


def test_status_without_key_warns_and_continues(tmp_path):
    proc, _ = _run(tmp_path, 'echo "API_URL=http://127.0.0.1:54321"')
    assert proc.returncode == 0 and "CONTINUA" in proc.stdout
    assert "sin SERVICE_ROLE_KEY" in proc.stderr


def test_key_reaches_child_only_and_never_the_output(tmp_path):
    proc, seen = _run(tmp_path, STATUS_CRLF)
    assert proc.returncode == 0 and "CONTINUA" in proc.stdout
    assert seen.read_text() == FAKE_KEY  # el hijo la recibió, sin comillas ni \r
    assert "global=[]" in proc.stdout  # no queda exportada ni definida
    assert FAKE_KEY not in proc.stdout + proc.stderr


def test_review_admin_failure_warns_and_continues(tmp_path):
    proc, _ = _run(tmp_path, STATUS_CRLF, uv_body="exit 1")
    assert proc.returncode == 0 and "CONTINUA" in proc.stdout
    assert "no se pudo crear" in proc.stderr
    assert FAKE_KEY not in proc.stdout + proc.stderr


def test_script_has_no_trace_export_or_key_echo():
    src = SCRIPT.read_text(encoding="utf-8")
    assert not re.search(r"set\s+-\w*x|xtrace|^\s*export\s", src, re.MULTILINE)
    assert not re.search(r"echo[^\n]*\$\{?sr\b|\$\{?sr\}?\s*>", src)


# --- T-159: tabla de credenciales ------------------------------------------------------------

ADMIN_EMAIL = "admin.demo@example.com"
CUSTOMER_EMAIL = "comprador.demo@example.com"
ADMIN_PW = "Adm-fake_9$x&y/Zz"  # caracteres que un shell mal escrito se comería
CUSTOMER_PW = "Cli-fake_7`id`;q*"
SERVICE_ROLE = "eyJ-service-role-fake-0000"
OTHER_VALUE = "sk-fake-otra-clave"
OTHER_SECRETS = {
    "DATABASE_URL": "postgresql+psycopg://postgres:db-fake-pw@127.0.0.1:54322/postgres",
    "SUPABASE_SERVICE_ROLE_KEY": SERVICE_ROLE,
    "OPENAI_API_KEY": OTHER_VALUE,
}


def _table_block() -> str:
    src = SCRIPT.read_text(encoding="utf-8")
    match = re.search(r"^# T-159.*\Z", src, re.MULTILINE | re.DOTALL)
    assert match, "no se encontró el bloque de la tabla de credenciales (# T-159) en review-up.sh"
    return match.group(0)


def _run_table(tmp_path, env_bytes: bytes | None):
    bash = shutil.which("bash")
    if not bash:
        pytest.fail("Hace falta bash (Git Bash) para probar review-up.sh", pytrace=False)
    work = tmp_path / "work"
    (work / "backend").mkdir(parents=True)
    if env_bytes is not None:
        (work / "backend" / ".env").write_bytes(env_bytes)
    script = f"set -euo pipefail\n{_table_block()}\n"
    proc = subprocess.run(
        [bash, "-c", script],
        cwd=work,
        env=dict(os.environ),
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=60,
    )
    return proc, work


def _env(*, admin: str | None = ADMIN_PW, customer: str | None = CUSTOMER_PW, eol=b"\n") -> bytes:
    lines = [f"{k}={v}" for k, v in OTHER_SECRETS.items()]
    lines.append("# REVIEW_ADMIN_PASSWORD=comentada-no-vale")
    lines.append("REVIEW_ADMIN_PASSWORD_EXTRA=no-es-la-clave")
    if admin is not None:
        lines.append(f"REVIEW_ADMIN_PASSWORD={admin}")
    if customer is not None:
        lines.append(f"REVIEW_CUSTOMER_PASSWORD={customer}")
    return eol.join(line.encode() for line in lines) + eol


def _rows(stdout: str) -> dict[str, list[str]]:
    """Fila por correo: [rol, correo, contraseña o aviso...]."""
    rows = [ln.split() for ln in stdout.splitlines() if "@example.com" in ln]
    return {r[1]: r for r in rows if len(r) > 1}


def test_table_shows_role_email_and_both_passwords(tmp_path):
    proc, _ = _run_table(tmp_path, _env())
    assert proc.returncode == 0, proc.stderr
    rows = _rows(proc.stdout)
    assert rows[ADMIN_EMAIL] == ["Administrador", ADMIN_EMAIL, ADMIN_PW]
    assert rows[CUSTOMER_EMAIL] == ["Comprador", CUSTOMER_EMAIL, CUSTOMER_PW]
    assert "Contraseña" in proc.stdout  # encabezado de la tabla


def test_table_never_prints_service_role_nor_other_env_values(tmp_path):
    proc, _ = _run_table(tmp_path, _env())
    shown = proc.stdout + proc.stderr
    for name, value in OTHER_SECRETS.items():
        assert value not in shown, name
        assert name not in shown
    assert "db-fake-pw" not in shown
    assert "comentada-no-vale" not in shown and "no-es-la-clave" not in shown


def test_table_strips_crlf_from_env_values(tmp_path):
    proc, _ = _run_table(tmp_path, _env(eol=b"\r\n"))
    assert proc.returncode == 0, proc.stderr
    assert "\r" not in proc.stdout
    rows = _rows(proc.stdout)
    assert rows[ADMIN_EMAIL][2] == ADMIN_PW and rows[CUSTOMER_EMAIL][2] == CUSTOMER_PW


@pytest.mark.parametrize("missing", ["admin", "customer", "both"])
@pytest.mark.parametrize("form", ["absent", "empty"])
def test_table_warns_instead_of_password_when_a_value_is_missing(tmp_path, missing, form):
    blank = None if form == "absent" else ""
    admin = blank if missing in ("admin", "both") else ADMIN_PW
    customer = blank if missing in ("customer", "both") else CUSTOMER_PW
    proc, _ = _run_table(tmp_path, _env(admin=admin, customer=customer))
    assert proc.returncode == 0, proc.stderr
    rows = _rows(proc.stdout)
    for email, pw, gone in (
        (ADMIN_EMAIL, ADMIN_PW, missing in ("admin", "both")),
        (CUSTOMER_EMAIL, CUSTOMER_PW, missing in ("customer", "both")),
    ):
        assert email in rows  # la fila sigue
        if gone:
            assert "no generada" in " ".join(rows[email][2:])  # aviso en lugar de la contraseña
            assert pw not in proc.stdout
        else:
            assert rows[email][2] == pw
    assert SERVICE_ROLE not in proc.stdout + proc.stderr


def test_table_does_not_source_the_env_file(tmp_path):
    marker = tmp_path / "work" / "PWNED"
    env = _env() + b"touch PWNED\nX=$(touch PWNED)\nY=`touch PWNED`\n"
    proc, work = _run_table(tmp_path, env)
    assert proc.returncode == 0, proc.stderr
    assert not marker.exists() and not (work / "PWNED").exists()
    assert _rows(proc.stdout)[ADMIN_EMAIL][2] == ADMIN_PW


def test_table_does_not_modify_the_env_file(tmp_path):
    original = _env()
    proc, work = _run_table(tmp_path, original)
    assert proc.returncode == 0
    assert (work / "backend" / ".env").read_bytes() == original


def test_script_does_not_source_env_nor_print_service_role_in_the_table():
    src = SCRIPT.read_text(encoding="utf-8")
    block = _table_block()
    assert not re.search(r"^\s*(source|\.)\s+\S*\.env", src, re.MULTILINE)
    assert not re.search(r"set\s+-a|\beval\b", src)
    assert "SERVICE_ROLE" not in block and "service_role" not in block.lower()
    assert "REVIEW_ADMIN_PASSWORD" in block and "REVIEW_CUSTOMER_PASSWORD" in block
    assert "cat backend/.env" not in src and not re.search(r"cat\s+\S*\.env", src)
