"""T-196 (CA-ASSISTANT-45, RNF10, D-056.4, D-011/D-059): copia y restauración de prueba.

Con el MISMO `pg_dump` del esquema `app` de `deploy/scripts/backup.sh` (se extrae del script),
volcado de una BD temporal con chat, gustos y evidencia del aviso, y restauración en otra BD
temporal con `pg_restore`: el chat vuelve con estructura y sin filas; gustos y evidencia sí.

Límites (D-059): solo BD temporales propias `<TEST_DB>_tmp_t196*` del Postgres local, vía
`docker exec` del contenedor que publica el puerto de TEST_DATABASE_URL. Nunca `postgres`,
`valmont_test`, `compose` ni `backup.sh`/`restore.sh`. Las dos BD se borran al terminar."""

import re
import shlex
import subprocess
from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import URL, create_engine, text

from tests.conftest import AUTH_STUB, _admin_engine, _base_test_url, _temporary_database

pytestmark = pytest.mark.integration

BACKUP = Path(__file__).resolve().parents[3] / "deploy" / "scripts" / "backup.sh"
CHAT = "assistant_conversations"


def _docker(container: str, *args: str, data: bytes | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["docker", "exec", "-i", container, *args],
        input=data,
        capture_output=True,
        check=False,
        timeout=120,
    )


def _db_container(url: URL) -> str:
    port = str(url.port or 5432)
    try:
        done = subprocess.run(
            ["docker", "ps", "--filter", f"publish={port}", "--format", "{{.Names}}"],
            capture_output=True,
            text=True,
            check=False,
            timeout=20,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        pytest.fail(
            f"Hace falta Docker con Supabase local (npm run db:start): {exc}", pytrace=False
        )
    names = [n for n in done.stdout.split() if n.startswith("supabase_db_")]
    if len(names) != 1:
        pytest.fail(f"No hay un único contenedor de BD en el puerto {port}: {names}", pytrace=False)
    return names[0]


def _app_dump_argv(database: str) -> list[str]:
    """Argumentos del `pg_dump` del esquema app como los escribe backup.sh, sobre `database`."""
    logical = BACKUP.read_text(encoding="utf-8").replace("\\\n", " ").splitlines()
    (line,) = [ln for ln in logical if re.match(r"db pg_dump\b.* -n app\b", ln)]
    argv = shlex.split(line.split(">", 1)[0].removeprefix("db "))
    argv[argv.index("-d") + 1] = database
    return argv


@pytest.fixture
def restore_target(request: pytest.FixtureRequest) -> Iterator[str]:
    """BD temporal vacía con `extensions` y el stub de auth (FK); se borra al terminar."""
    base = _base_test_url()
    name = f"{base.database}_tmp_t196dst_{uuid4().hex[:8]}"
    assert "_tmp_t196dst_" in name  # lo único que esta fixture crea y borra
    admin = _admin_engine(base)
    try:
        with admin.connect() as conn:
            conn.exec_driver_sql(f'CREATE DATABASE "{name}"')
            try:
                engine = create_engine(base.set(database=name))
                with engine.begin() as c:
                    c.execute(text("CREATE SCHEMA IF NOT EXISTS extensions"))  # como en Supabase
                    for statement in AUTH_STUB:
                        c.execute(text(statement))
                engine.dispose()
                yield name
            finally:
                conn.exec_driver_sql(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
    finally:
        admin.dispose()


def _count(engine, table: str) -> int:
    with engine.connect() as c:
        return c.execute(text(f"SELECT count(*) FROM app.{table}")).scalar_one()


def _structure(engine) -> dict[str, list]:
    queries = {
        "columns": (
            "SELECT column_name, data_type, is_nullable, column_default "
            "FROM information_schema.columns "
            f"WHERE table_schema = 'app' AND table_name = '{CHAT}' ORDER BY ordinal_position"
        ),
        "constraints": (
            "SELECT conname, contype FROM pg_constraint "
            f"WHERE conrelid = 'app.{CHAT}'::regclass ORDER BY conname"
        ),
        "indexes": (
            "SELECT indexname FROM pg_indexes "
            f"WHERE schemaname = 'app' AND tablename = '{CHAT}' ORDER BY 1"
        ),
    }
    with engine.connect() as c:
        return {k: [tuple(r) for r in c.execute(text(q))] for k, q in queries.items()}


def test_app_dump_of_backup_sh_restores_the_chat_empty_and_the_rest_full(
    restore_target: str,
) -> None:
    base = _base_test_url()
    container = _db_container(base)
    with _temporary_database("t196src") as config:
        src_url = config.attributes["database_url"]
        src_name = src_url.rsplit("/", 1)[1]
        src = create_engine(src_url)
        with src.begin() as c:
            user = uuid4()
            c.execute(text("INSERT INTO auth.users (id) VALUES (:u)"), {"u": user})
            c.execute(text("INSERT INTO app.profiles (user_id) VALUES (:u)"), {"u": user})
            c.execute(
                text(
                    f"INSERT INTO app.{CHAT} (user_id, mode, messages, expires_at) "
                    "VALUES (:u, 'product', CAST(:msgs AS jsonb), now() + interval '1 hour')"
                ),
                {"u": user, "msgs": '[{"role":"user","content":"dato sensible del chat"}]'},
            )
            c.execute(
                text(
                    "INSERT INTO app.assistant_tastes (user_id, key, value, status) "
                    "VALUES (:u, 'style', '\"sport\"', 'confirmed')"
                ),
                {"u": user},
            )
            c.execute(
                text(
                    "INSERT INTO app.assistant_notice_acceptances (user_id, version) "
                    "VALUES (:u, 'v1')"
                ),
                {"u": user},
            )
        assert (_count(src, CHAT), _count(src, "assistant_tastes")) == (
            1,
            1,
        )  # el origen sí tiene chat

        dump = _docker(container, *_app_dump_argv(src_name))
        assert dump.returncode == 0, dump.stderr.decode(errors="replace")
        assert dump.stdout, "el volcado salió vacío"
        assert (
            b"dato sensible del chat" not in dump.stdout
        )  # el contenido del chat no viaja en la copia

        toc = _docker(container, "pg_restore", "-l", data=dump.stdout).stdout.decode()
        assert re.search(rf"TABLE app {CHAT}\b", toc), "la estructura del chat debe respaldarse"
        assert not re.search(rf"TABLE DATA app {CHAT}\b", toc), (
            "los datos del chat no deben respaldarse"
        )
        assert re.search(r"TABLE DATA app assistant_tastes\b", toc)
        assert re.search(r"TABLE DATA app assistant_notice_acceptances\b", toc)

        # restore.sh carga auth después de app; aquí el usuario ya existe para la FK de perfiles.
        pre = create_engine(base.set(database=restore_target))
        with pre.begin() as c:
            c.execute(text("INSERT INTO auth.users (id) VALUES (:u)"), {"u": user})
        pre.dispose()

        restore = _docker(
            container,
            "pg_restore", "-h", "localhost", "-U", "postgres", "-d", restore_target,
            "--single-transaction", "--exit-on-error", "--no-owner",
            data=dump.stdout,
        )  # fmt: skip
        assert restore.returncode == 0, restore.stderr.decode(errors="replace")

        dst = create_engine(base.set(database=restore_target))
        try:
            assert _count(dst, CHAT) == 0
            assert _structure(dst) == _structure(src)
            assert _count(dst, "assistant_tastes") == 1
            assert _count(dst, "assistant_notice_acceptances") == 1
            with dst.connect() as c:
                key = c.execute(text("SELECT key FROM app.assistant_tastes")).scalar_one()
            assert key == "style"
        finally:
            dst.dispose()
            src.dispose()
