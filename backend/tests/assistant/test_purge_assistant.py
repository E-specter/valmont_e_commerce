"""Script `purge_assistant` (T-197; CA-ASSISTANT-13, 14; SPEC assistant §6.5).

Sin `--apply` solo informa; con `--apply` borra los chats con `expires_at <= now` y los gustos
`inferred` con `expires_at <= now`. Salida 0 correcta, 1 error de BD; el informe `--json` es una
línea con solo conteos. Se prueba `purge` con reloj controlado y `main` con la BD temporal propia
(en proceso y como `python -m`, para el código de salida y la salida estándar reales)."""

import json
import os
import subprocess
import sys
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import pytest
from sqlalchemy import Engine, make_url, text
from sqlalchemy.orm import Session

from tests.assistant.persistence_helpers import (
    DAY,
    HOUR,
    MARKER_CHAT,
    MARKER_EVIDENCE,
    MICRO,
    NOW,
    new_user,
    rows,
    seed_conversation,
    seed_taste,
)
from valmont.scripts.purge_assistant import PurgeReport, main, purge
from valmont.shared.config import get_settings
from valmont.shared.db import get_engine

pytestmark = pytest.mark.integration

BACKEND = Path(__file__).resolve().parents[2]
FAKE_PW = "pw-ficticia-t197"
CONVERSATIONS = "SELECT user_id FROM app.assistant_conversations ORDER BY user_id"
TASTES = "SELECT user_id, key, status FROM app.assistant_tastes ORDER BY user_id, key"
OTHER_TABLES = (
    "SELECT (SELECT count(*) FROM app.assistant_notice_acceptances),"
    " (SELECT count(*) FROM app.assistant_usage_daily)"
)


def seed(env: Engine, now: datetime, *, edge: bool) -> dict[str, UUID]:
    """Chats y gustos vigentes y caducados; devuelve las cuentas por papel.

    `edge=True` añade lo que caduca exactamente en `now` (solo con reloj controlado)."""
    users = {name: new_user(env) for name in ("old_chat", "live_chat", "tastes", "edge")}
    seed_conversation(
        env,
        users["old_chat"],
        updated_at=now - 30 * HOUR,
        expires_at=now - 6 * HOUR,
        messages=[{"role": "user", "content": MARKER_CHAT, "at": now.isoformat(), "cards": []}],
    )
    seed_conversation(env, users["live_chat"], updated_at=now - HOUR, expires_at=now + 23 * HOUR)
    seed_taste(  # inferido caducado
        env,
        users["tastes"],
        "style",
        "inferred",
        value="classic",
        evidence=MARKER_EVIDENCE,
        updated_at=now - 40 * DAY,
        expires_at=now - 10 * DAY,
    )
    seed_taste(  # inferido vigente
        env,
        users["tastes"],
        "usage",
        "inferred",
        value="gift",
        evidence=MARKER_EVIDENCE,
        updated_at=now - DAY,
        expires_at=now + 170 * DAY,
    )
    seed_taste(env, users["tastes"], "budget_min", "confirmed", value=100)
    seed_taste(env, users["tastes"], "materials", "rejected")
    if edge:
        seed_conversation(env, users["edge"], updated_at=now - 24 * HOUR, expires_at=now)
        seed_taste(
            env,
            users["edge"],
            "style",
            "inferred",
            value="modern",
            evidence="x",
            updated_at=now - 30 * DAY,
            expires_at=now,
        )
        seed_taste(  # a 1 µs de caducar: sigue vigente
            env,
            users["edge"],
            "usage",
            "inferred",
            value="gift",
            evidence="x",
            updated_at=now - 30 * DAY,
            expires_at=now + MICRO,
        )
    with env.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO app.assistant_notice_acceptances (user_id, version) VALUES (:u, '1')"
            ),
            {"u": users["tastes"]},
        )
        connection.execute(
            text("INSERT INTO app.assistant_usage_daily (day) VALUES (:d)"), {"d": now.date()}
        )
    return users


def survivors(env: Engine) -> tuple[list, list, tuple]:
    return rows(env, CONVERSATIONS), rows(env, TASTES), rows(env, OTHER_TABLES)[0]


# --- purge con reloj controlado  ------------------------------------------------------------------


def test_ca_assistant_13_purge_without_apply_reports_what_it_would_delete_and_deletes_nothing(
    env: Engine,
) -> None:
    seed(env, NOW, edge=True)
    before = survivors(env)

    with Session(env) as session:
        report = purge(session, NOW, apply=False)
        session.commit()

    assert report == PurgeReport(
        conversations=2, inferred_tastes=2
    )  # el caducado y el del borde exacto
    assert survivors(env) == before


def test_ca_assistant_13_purge_apply_deletes_the_expired_chats_including_the_exact_edge(
    env: Engine,
) -> None:
    users = seed(env, NOW, edge=True)

    with Session(env) as session:
        report = purge(session, NOW, apply=True)
        session.commit()

    assert report.conversations == 2
    assert rows(env, CONVERSATIONS) == [(users["live_chat"],)]  # `expires_at <= now` se borra


def test_ca_assistant_14_purge_apply_deletes_only_expired_inferred_tastes(
    env: Engine,
) -> None:
    users = seed(env, NOW, edge=True)

    with Session(env) as session:
        report = purge(session, NOW, apply=True)
        session.commit()

    assert report.inferred_tastes == 2  # el caducado y el que caduca exactamente en `now`
    assert sorted((k, s) for _u, k, s in rows(env, TASTES)) == [
        ("budget_min", "confirmed"),  # confirmed no caduca
        ("materials", "rejected"),  # rejected tampoco
        ("usage", "inferred"),  # vigente
        ("usage", "inferred"),  # el que caduca 1 µs después también sigue
    ]
    assert users["tastes"] in {u for u, *_ in rows(env, TASTES)}


def test_ca_assistant_13_purge_never_touches_the_notice_evidence_or_the_usage_counters(
    env: Engine,
) -> None:
    seed(env, NOW, edge=False)
    other_before = rows(env, OTHER_TABLES)

    with Session(env) as session:
        purge(session, NOW, apply=True)
        session.commit()

    assert rows(env, OTHER_TABLES) == other_before == [(1, 1)]


def test_ca_assistant_13_purge_apply_is_idempotent(env: Engine) -> None:
    seed(env, NOW, edge=True)
    with Session(env) as session:
        first = purge(session, NOW, apply=True)
        session.commit()
    after_first = survivors(env)

    with Session(env) as session:
        second = purge(session, NOW, apply=True)
        session.commit()

    assert first.conversations > 0 and first.inferred_tastes > 0
    assert second == PurgeReport(conversations=0, inferred_tastes=0)
    assert survivors(env) == after_first


def test_ca_assistant_13_purge_of_an_empty_database_reports_zeros(env: Engine) -> None:
    with Session(env) as session:
        assert purge(session, NOW, apply=True) == PurgeReport(0, 0)
        assert purge(session, NOW, apply=False) == PurgeReport(0, 0)


def test_ca_assistant_13_the_decision_uses_the_given_now_not_the_database_clock(
    env: Engine,
) -> None:
    past, future = datetime(2020, 1, 1, tzinfo=UTC), datetime(2040, 1, 1, tzinfo=UTC)
    for start in (past, future):  # una caduca en 2020 y otra en 2040: el reloj de la BD no decide
        seed_conversation(env, new_user(env), updated_at=start, expires_at=start + 24 * HOUR)

    with Session(env) as session:
        assert purge(session, past - DAY, apply=False).conversations == 0
        assert purge(session, past + 24 * HOUR - MICRO, apply=False).conversations == 0
        assert purge(session, past + 24 * HOUR, apply=False).conversations == 1
        assert purge(session, future + 24 * HOUR, apply=False).conversations == 2


# --- main: en proceso  ----------------------------------------------------------------------------


@pytest.fixture
def script_db(env: Engine, monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    """`main` lee `DATABASE_URL` por `shared.db.get_engine`: se le apunta a la BD propia."""
    monkeypatch.setenv("DATABASE_URL", env.url.render_as_string(hide_password=False))
    get_settings.cache_clear()
    get_engine.cache_clear()
    yield env
    get_engine.cache_clear()
    get_settings.cache_clear()


def test_ca_assistant_13_main_without_apply_exits_0_and_changes_nothing(
    script_db: Engine, capsys: pytest.CaptureFixture[str]
) -> None:
    now = datetime.now(UTC)
    users = seed(script_db, now, edge=False)
    before = survivors(script_db)

    code = main([])

    out = capsys.readouterr().out
    assert code == 0
    assert survivors(script_db) == before
    for forbidden in (MARKER_CHAT, MARKER_EVIDENCE, *map(str, users.values())):
        assert forbidden not in out  # ni siquiera en la salida legible


def test_ca_assistant_13_main_apply_json_prints_one_line_with_only_counts(
    script_db: Engine, capsys: pytest.CaptureFixture[str]
) -> None:
    now = datetime.now(UTC)
    users = seed(script_db, now, edge=False)

    code = main(["--apply", "--json"])

    out = capsys.readouterr().out
    assert code == 0
    assert len(out.strip().splitlines()) == 1  # una sola línea
    report = json.loads(out)
    assert report["conversations"] == 1 and report["inferred_tastes"] == 1
    assert all(isinstance(v, int) for k, v in report.items() if k != "mode")  # solo conteos
    for forbidden in (MARKER_CHAT, MARKER_EVIDENCE, *map(str, users.values())):
        assert forbidden not in out  # sin datos personales
    assert rows(script_db, CONVERSATIONS) == [(users["live_chat"],)]
    assert len(rows(script_db, TASTES)) == 3


def test_ca_assistant_14_main_json_without_apply_counts_without_deleting(
    script_db: Engine, capsys: pytest.CaptureFixture[str]
) -> None:
    seed(script_db, datetime.now(UTC), edge=False)
    before = survivors(script_db)

    code = main(["--json"])

    report = json.loads(capsys.readouterr().out)
    assert code == 0
    assert (report["conversations"], report["inferred_tastes"]) == (1, 1)
    assert survivors(script_db) == before


def test_ca_assistant_13_main_connects_with_a_timeout_and_hides_query_parameters(
    script_db: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    from sqlalchemy import create_engine as real_create_engine

    captured: dict[str, object] = {}

    def spy(*args: object, **kwargs: object) -> Engine:
        captured.update(kwargs)
        return real_create_engine(*args, **kwargs)  # type: ignore[arg-type]

    monkeypatch.setattr("valmont.scripts.purge_assistant.create_engine", spy)

    assert main([]) == 0

    timeout = captured["connect_args"]["connect_timeout"]  # type: ignore[index]
    assert 0 < timeout <= 10  # una BD que no contesta no cuelga el temporizador
    assert captured["hide_parameters"] is True  # los errores no llevan valores


# --- main: como proceso (`python -m`)  ------------------------------------------------------------


def run_cli(url: str, *args: str) -> subprocess.CompletedProcess[str]:
    env = {**os.environ, "DATABASE_URL": url, "ENVIRONMENT": "dev"}
    return subprocess.run(
        [sys.executable, "-m", "valmont.scripts.purge_assistant", *args],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        timeout=90,
        check=False,
    )


def test_ca_assistant_13_the_cli_applies_the_purge_and_a_second_run_is_idempotent(
    env: Engine,
) -> None:
    url = env.url.render_as_string(hide_password=False)
    users = seed(env, datetime.now(UTC), edge=False)

    first = run_cli(url, "--apply", "--json")
    second = run_cli(url, "--apply", "--json")

    assert (first.returncode, second.returncode) == (0, 0)
    one, two = json.loads(first.stdout), json.loads(second.stdout)
    assert (one["conversations"], one["inferred_tastes"]) == (1, 1)
    assert (two["conversations"], two["inferred_tastes"]) == (0, 0)
    assert rows(env, CONVERSATIONS) == [(users["live_chat"],)]
    for output in (first.stdout, second.stdout, first.stderr, second.stderr):
        assert MARKER_CHAT not in output and MARKER_EVIDENCE not in output
        assert not any(str(u) in output for u in users.values())


def test_ca_assistant_13_the_cli_without_apply_only_reports(env: Engine) -> None:
    url = env.url.render_as_string(hide_password=False)
    seed(env, datetime.now(UTC), edge=False)
    before = survivors(env)

    result = run_cli(url, "--json")

    assert result.returncode == 0
    assert json.loads(result.stdout)["conversations"] == 1
    assert survivors(env) == before


@pytest.mark.parametrize("failure", ["bad-credentials", "database-missing"])
def test_ca_assistant_13_the_cli_exits_1_on_a_database_error_without_trace_or_credentials(
    env: Engine, failure: str
) -> None:
    url = make_url(env.url.render_as_string(hide_password=False))
    url = (
        url.set(username="no_existe_t197", password=FAKE_PW)
        if failure == "bad-credentials"
        else url.set(database="no_existe_t197")
    )

    result = run_cli(url.render_as_string(hide_password=False), "--apply", "--json")

    assert result.returncode == 1
    assert "Traceback" not in result.stderr  # error legible, no una traza
    assert result.stderr.strip() != ""  # y dice algo
    assert FAKE_PW not in result.stdout + result.stderr  # ni la contraseña de la URL
