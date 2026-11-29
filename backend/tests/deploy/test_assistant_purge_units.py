"""T-196 (CA-ASSISTANT-45, RF08.11, RNF10, D-056.4): unidades `systemd` de la purga del asistente,
la exclusión del chat en `backup.sh` y su documentación. Lectura de archivos: no toca Docker."""

import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
SYSTEMD = ROOT / "deploy" / "systemd"
BACKUP = ROOT / "deploy" / "scripts" / "backup.sh"
RESTORE = ROOT / "deploy" / "scripts" / "restore.sh"
SETUP = ROOT / "docs" / "setup.md"
EXCLUDE = "--exclude-table-data=app.assistant_conversations"
SECRET = re.compile(r"(key|secret|password|token|service_role|database_url)", re.IGNORECASE)
SERVICE = SYSTEMD / "valmont-assistant-purge.service"
TIMER = SYSTEMD / "valmont-assistant-purge.timer"
CLEANUP = SYSTEMD / "valmont-storage-cleanup.service"


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _unit(path: Path) -> dict[str, dict[str, list[str]]]:
    """Secciones -> clave -> valores (sin comentarios ni líneas vacías)."""
    sections: dict[str, dict[str, list[str]]] = {}
    current = ""
    for raw in _read(path).splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("["):
            current = line.strip("[]")
            sections[current] = {}
            continue
        key, _, value = line.partition("=")
        sections[current].setdefault(key, []).append(value)
    return sections


def _bash() -> str:
    bash = shutil.which("bash")
    if not bash:
        pytest.fail("Hace falta bash (Git Bash) para probar backup.sh", pytrace=False)
    return bash


def test_units_exist() -> None:
    assert SERVICE.is_file() and TIMER.is_file()


def test_service_is_oneshot_and_fails_into_the_alert_unit() -> None:
    unit = _unit(SERVICE)
    assert unit["Service"]["Type"] == ["oneshot"]
    assert unit["Unit"]["OnFailure"] == ["valmont-alert@%n.service"]


def test_service_hardening_matches_storage_cleanup() -> None:
    unit, ref = _unit(SERVICE)["Service"], _unit(CLEANUP)["Service"]
    assert unit["NoNewPrivileges"] == ["yes"]
    assert unit["ProtectSystem"] == ["strict"]
    for key in ("User", "Group", "SupplementaryGroups", "WorkingDirectory", "PrivateTmp"):
        assert unit[key] == ref[key], key
    assert "ProtectHome" not in unit  # el repo desplegado puede estar bajo /home (patrón de T-018j)
    assert unit["Environment"] == [f"DOCKER_CONFIG=/run/{unit['RuntimeDirectory'][0]}"]


def test_service_runs_the_purge_script_in_the_backend_container() -> None:
    (exec_start,) = _unit(SERVICE)["Service"]["ExecStart"]
    assert exec_start == (
        "/usr/bin/docker compose -f deploy/compose.yml exec -T backend "
        "python -m valmont.scripts.purge_assistant --apply --json"
    )


def test_service_has_no_secrets_or_sensitive_variables() -> None:
    text = _read(SERVICE)
    assert "EnvironmentFile" not in text
    live = [ln for ln in text.splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
    assert not [ln for ln in live if SECRET.search(ln)], "directiva con nombre o valor sensible"
    assert _unit(SERVICE)["Service"]["Environment"] == [
        "DOCKER_CONFIG=/run/valmont-assistant-purge"
    ]


def test_timer_runs_hourly_at_minute_07_and_is_persistent() -> None:
    timer = _unit(TIMER)
    assert timer["Timer"]["OnCalendar"] == ["*-*-* *:07:00"]
    assert timer["Timer"]["Persistent"] == ["true"]
    assert timer["Timer"]["Unit"] == ["valmont-assistant-purge.service"]
    assert timer["Install"]["WantedBy"] == ["timers.target"]


def _logical_lines(text: str) -> list[str]:
    return text.replace("\\\n", " ").splitlines()


def _pg_dump_calls(text: str) -> list[str]:
    return [ln for ln in _logical_lines(text) if re.match(r"\s*db pg_dump\b", ln)]


def test_backup_excludes_the_chat_data_only_in_the_app_dump() -> None:
    calls = _pg_dump_calls(_read(BACKUP))
    app = [c for c in calls if " -n app" in c]
    other = [c for c in calls if " -n app" not in c]
    assert len(app) == 1 and other, "esperaba un volcado de app y otro de auth/storage"
    assert app[0].count(EXCLUDE) == 1
    assert not any("--exclude-table-data" in c for c in other)
    code = [ln for ln in _logical_lines(_read(BACKUP)) if not ln.lstrip().startswith("#")]
    assert sum("--exclude-table-data" in ln for ln in code) == 1  # ninguna otra tabla excluida
    # la estructura sigue respaldándose: nada de --schema-only ni exclusión de la tabla entera
    assert not re.search(r"--schema-only|\s-s\s|--exclude-table(?!-data)|\s-T\s", app[0])


def test_backup_app_dump_keeps_its_original_flags() -> None:
    (call,) = [c for c in _pg_dump_calls(_read(BACKUP)) if " -n app" in c]
    assert "-h localhost -U postgres -d postgres -Fc -n app -e unaccent" in call
    assert call.rstrip().endswith('>"$p/db-app.dump"')


def test_backup_dump_command_has_no_literal_backslash_n() -> None:
    r"""Un `\n` literal (no una continuación de línea) llega a pg_dump como el argumento `n`."""
    for call in _pg_dump_calls(_read(BACKUP)):
        assert "\\n" not in call, call


def test_backup_real_argv_of_the_app_dump(tmp_path: Path) -> None:
    """Sentencia real de backup.sh con un `db` falso que imprime los argumentos de pg_dump."""
    lines = _read(BACKUP).splitlines()
    start = next(i for i, ln in enumerate(lines) if ln.startswith("db pg_dump") and "-n app" in ln)
    end = start
    while lines[end].rstrip().endswith("\\") or ">" not in lines[end]:
        end += 1
    statement = "\n".join(lines[start : end + 1])
    script = (
        'db() { for a in "$@"; do printf "[%s]\\n" "$a"; done; }\n'
        f'p="{tmp_path.as_posix()}"\n{statement}\n'
    )
    done = subprocess.run([_bash(), "-c", script], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    argv = (tmp_path / "db-app.dump").read_text().split()
    assert argv == [
        "[pg_dump]",
        "[-h]",
        "[localhost]",
        "[-U]",
        "[postgres]",
        "[-d]",
        "[postgres]",
        "[-Fc]",
        "[-n]",
        "[app]",
        "[-e]",
        "[unaccent]",
        f"[{EXCLUDE}]",
    ]


def test_backup_header_explains_the_exclusion_and_syntax_is_valid() -> None:
    header = "\n".join(ln for ln in _read(BACKUP).splitlines() if ln.startswith("#"))
    assert "assistant_conversations" in header and "--exclude-table-data" in header
    assert "assistant_tastes" in header  # los gustos sí se respaldan
    done = subprocess.run([_bash(), "-n", str(BACKUP)], capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr


def test_restore_script_does_not_mention_the_chat_table() -> None:
    """restore.sh no cambia (T-196): la tabla vuelve vacía sin tratamiento especial."""
    text = _read(RESTORE)
    assert "assistant" not in text and "exclude-table-data" not in text


def _section(title: str) -> str:
    match = re.search(rf"^## {title}.*?(?=^## )", _read(SETUP), re.MULTILINE | re.DOTALL)
    assert match, f"falta la sección «{title}» en docs/setup.md"
    return match.group(0)


def test_setup_documents_install_check_and_revert() -> None:
    section = _section("Purga del asistente")
    for needle in (
        "**Instalar:**",
        "systemctl enable --now valmont-assistant-purge.timer",
        "**Ver el resultado:**",
        "journalctl -u valmont-assistant-purge",
        "**Revertir:**",
        "systemctl disable --now valmont-assistant-purge.timer",
        "daemon-reload",
        "--exclude-table-data",
        "assistant_conversations",
    ):
        assert needle in section, needle


def test_setup_section_uses_the_same_format_as_storage_cleanup() -> None:
    pattern = re.compile(r"^- \*\*([^*]+)\*\*", re.MULTILINE)
    cleanup = set(pattern.findall(_section("Limpieza automática de Storage")))
    purge = set(pattern.findall(_section("Purga del asistente")))
    assert {"Instalar:", "Probar sin esperar:", "Revertir:"} <= cleanup & purge
