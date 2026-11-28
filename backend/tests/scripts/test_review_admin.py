"""Unitarias de `valmont.scripts.review_admin` (T-150 y T-159): sin red ni BD.

Dos cuentas locales de revisión: administrador y comprador. Transporte HTTP y motor de BD
simulados; `.env` en un directorio temporal. Las contraseñas nunca salen por consola ni logs.
"""

import json
import logging
import re
import urllib.error
from contextlib import contextmanager
from types import SimpleNamespace

import pytest

from valmont.scripts import review_admin as ra

EMAIL = "admin.demo@example.com"
CUSTOMER_EMAIL = "comprador.demo@example.com"
EMAILS = [EMAIL, CUSTOMER_EMAIL]
ADMIN_KEY = "REVIEW_ADMIN_PASSWORD"
CUSTOMER_KEY = "REVIEW_CUSTOMER_PASSWORD"
KEY_OF = {EMAIL: ADMIN_KEY, CUSTOMER_EMAIL: CUSTOMER_KEY}
ROLE_OF = {EMAIL: "admin", CUSTOMER_EMAIL: "customer"}
BIRTH_OF = {EMAIL: "1990-01-01", CUSTOMER_EMAIL: "1990-05-17"}
LOCAL_URL = "http://127.0.0.1:54321"
SERVICE_KEY = "svc-role-fake-0000-aaaa-bbbb"
PW_KEY = b"REVIEW_ADMIN_PASSWORD="
CUSTOMER_PW_KEY = b"REVIEW_CUSTOMER_PASSWORD="
STORED_PW = "stored-fake-pw-1234"
STORED_CUSTOMER_PW = "stored-customer-fake-pw-5678"
STORED_OF = {ADMIN_KEY: STORED_PW, CUSTOMER_KEY: STORED_CUSTOMER_PW}
UID = "11111111-1111-1111-1111-111111111111"
CUSTOMER_UID = "22222222-2222-2222-2222-222222222222"
UID_OF = {EMAIL: UID, CUSTOMER_EMAIL: CUSTOMER_UID}
EMAIL_OF_UID = {v: k for k, v in UID_OF.items()}
BOTH_STORED = [f"{ADMIN_KEY}={STORED_PW}", f"{CUSTOMER_KEY}={STORED_CUSTOMER_PW}"]
OTHER_LINES = [
    "ENVIRONMENT=dev",
    "LOG_LEVEL=INFO",
    "# comentario",
    "SUPABASE_URL=http://127.0.0.1:54321",
]


class FakeHttp:
    """Sustituye a `urllib.request.urlopen`: registra cada petición y falla donde se le pide.

    `fail` se indexa por (método, correo) para POST y (método, uid) para PUT; cada fallo se
    consume una vez.
    """

    def __init__(self, events: list) -> None:
        self.calls: list[dict] = []
        self.events = events
        self.fail: dict[tuple[str, str], int] = {}

    def __call__(self, req, timeout=None):
        body = json.loads(req.data) if req.data else None
        method = req.get_method()
        who = body["email"] if method == "POST" else req.full_url.rsplit("/", 1)[-1]
        call = {
            "method": method,
            "url": req.full_url,
            "headers": {k.lower(): v for k, v in req.header_items()},
            "body": body,
            "who": who,
        }
        self.calls.append(call)
        self.events.append(("http", method, who))
        code = self.fail.pop((method, who), None)
        if code is not None:
            raise urllib.error.HTTPError(req.full_url, code, "fake", {}, None)  # type: ignore[arg-type]
        return SimpleNamespace(close=lambda: None)

    def posts(self) -> dict[str, str]:
        return {
            c["body"]["email"]: c["body"]["password"] for c in self.calls if c["method"] == "POST"
        }


class FakeEngine:
    """Registra las sentencias; `select id from auth.users where email = :e` devuelve su UID."""

    def __init__(self, events: list) -> None:
        self.statements: list[tuple[str, dict]] = []
        self.events = events

    @contextmanager
    def _conn(self):
        outer = self

        class Conn:
            def execute(self, stmt, params=None):
                params = dict(params or {})
                outer.statements.append((str(stmt), params))
                outer.events.append(("sql", str(stmt), params))
                return SimpleNamespace(scalar_one=lambda: UID_OF[params["e"]])

        yield Conn()

    connect = _conn
    begin = _conn

    def profile_upserts(self) -> list[tuple[str, dict]]:
        return [s for s in self.statements if "app.profiles" in s[0]]


@pytest.fixture
def events():
    return []


@pytest.fixture
def env_file(tmp_path, monkeypatch):
    path = tmp_path / ".env"
    monkeypatch.setattr(ra, "ENV_FILE", path)
    return path


@pytest.fixture
def http(monkeypatch, events):
    fake = FakeHttp(events)
    monkeypatch.setattr(ra.urllib.request, "urlopen", fake)
    return fake


@pytest.fixture
def engine(monkeypatch, events):
    fake = FakeEngine(events)
    monkeypatch.setattr(ra, "get_engine", lambda: fake)
    return fake


@pytest.fixture
def configure(monkeypatch):
    def _set(environment="dev", url=LOCAL_URL):
        monkeypatch.setattr(
            ra, "get_settings", lambda: SimpleNamespace(environment=environment, supabase_url=url)
        )

    _set()
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY)
    return _set


def _write_env(path, lines):
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _env_lines(path):
    return path.read_text(encoding="utf-8").splitlines()


def _pw_from_env(path, key=ADMIN_KEY):
    values = [ln.split("=", 1)[1] for ln in _env_lines(path) if ln.startswith(f"{key}=")]
    assert len(values) == 1
    return values[0]


def _assert_untouched(http, engine, env_file):
    assert http.calls == []
    assert engine.statements == []
    assert not env_file.exists()


def _bound(sql: str, params: dict, value: str) -> bool:
    """El valor viaja como parámetro o como literal del SQL (no se impone cuál)."""
    return value in [str(v) for v in params.values()] or f"'{value}'" in sql


# --- 1. Solo local ---------------------------------------------------------------------------


def test_refuses_in_prod(configure, http, engine, env_file):
    configure(environment="prod")
    with pytest.raises(SystemExit) as exc:
        ra.main()
    assert exc.value.code not in (0, None)
    _assert_untouched(http, engine, env_file)


@pytest.mark.parametrize(
    "url",
    [
        "https://x.supabase.co",
        "http://10.0.0.5",
        "http://localhost.evil.com",
        "http://127.0.0.1.evil.com",
        "http://127.0.0.1@evil.com",
        "http://evil.com/127.0.0.1",
        "",
        None,
    ],
)
def test_refuses_non_local_host(configure, http, engine, env_file, url):
    configure(url=url)
    with pytest.raises(SystemExit) as exc:
        ra.main()
    assert exc.value.code not in (0, None)
    _assert_untouched(http, engine, env_file)


@pytest.mark.parametrize("url", ["http://127.0.0.1:54321", "http://localhost:54321"])
def test_accepts_local_hosts(configure, http, engine, env_file, url):
    configure(url=url)
    ra.main()
    assert {c["url"] for c in http.calls} == {f"{url}/auth/v1/admin/users"}


def test_refuses_without_service_key(configure, http, engine, env_file, monkeypatch):
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY")
    with pytest.raises(SystemExit) as exc:
        ra.main()
    assert exc.value.code not in (0, None)
    _assert_untouched(http, engine, env_file)


# --- 2. Contraseñas en .env (una por cuenta) -------------------------------------------------


def test_generates_both_passwords_when_env_file_missing(configure, http, engine, env_file):
    ra.main()
    admin_pw = _pw_from_env(env_file, ADMIN_KEY)
    customer_pw = _pw_from_env(env_file, CUSTOMER_KEY)
    assert len(admin_pw) >= 20 and len(customer_pw) >= 20
    assert admin_pw != customer_pw  # cada cuenta, su propia contraseña
    assert http.posts() == {EMAIL: admin_pw, CUSTOMER_EMAIL: customer_pw}


def test_generates_when_missing_and_keeps_other_lines(configure, http, engine, env_file):
    _write_env(env_file, OTHER_LINES)
    ra.main()
    lines = _env_lines(env_file)
    assert lines[: len(OTHER_LINES)] == OTHER_LINES
    assert len(lines) == len(OTHER_LINES) + 2
    assert {ln.split("=")[0] for ln in lines[len(OTHER_LINES) :]} == {ADMIN_KEY, CUSTOMER_KEY}
    assert http.posts() == {
        EMAIL: _pw_from_env(env_file, ADMIN_KEY),
        CUSTOMER_EMAIL: _pw_from_env(env_file, CUSTOMER_KEY),
    }


def test_empty_placeholders_are_replaced_not_duplicated(configure, http, engine, env_file):
    _write_env(
        env_file, [*OTHER_LINES[:2], f"{ADMIN_KEY}=", OTHER_LINES[2], f"{CUSTOMER_KEY}=", "Z=1"]
    )
    ra.main()
    lines = _env_lines(env_file)
    assert _pw_from_env(env_file, ADMIN_KEY) != ""
    assert _pw_from_env(env_file, CUSTOMER_KEY) != ""
    rest = [ln for ln in lines if not ln.startswith("REVIEW_")]
    assert rest == [*OTHER_LINES[:3], "Z=1"]


def test_only_customer_missing_keeps_admin_line_untouched(configure, http, engine, env_file):
    _write_env(env_file, [*OTHER_LINES, f"{ADMIN_KEY}={STORED_PW}"])
    ra.main()
    assert _pw_from_env(env_file, ADMIN_KEY) == STORED_PW
    assert _pw_from_env(env_file, CUSTOMER_KEY) != ""
    assert http.posts() == {EMAIL: STORED_PW, CUSTOMER_EMAIL: _pw_from_env(env_file, CUSTOMER_KEY)}


def test_existing_passwords_are_reused_and_file_not_rewritten(configure, http, engine, env_file):
    _write_env(env_file, [*OTHER_LINES, *BOTH_STORED])
    before = env_file.read_bytes()
    ra.main()
    assert env_file.read_bytes() == before
    assert http.posts() == {EMAIL: STORED_PW, CUSTOMER_EMAIL: STORED_CUSTOMER_PW}


def test_two_runs_generate_once_and_keep_env_identical(configure, http, engine, env_file):
    _write_env(env_file, OTHER_LINES)
    ra.main()
    after_first = env_file.read_bytes()
    ra.main()
    assert env_file.read_bytes() == after_first
    posts = [c for c in http.calls if c["method"] == "POST"]
    assert len(posts) == 4
    for email in EMAILS:
        assert len({c["body"]["password"] for c in posts if c["body"]["email"] == email}) == 1


def test_generated_passwords_differ_between_environments(
    configure, http, engine, env_file, tmp_path, monkeypatch
):
    ra.main()
    first = (_pw_from_env(env_file, ADMIN_KEY), _pw_from_env(env_file, CUSTOMER_KEY))
    other = tmp_path / "otro.env"
    monkeypatch.setattr(ra, "ENV_FILE", other)
    ra.main()
    second = (_pw_from_env(other, ADMIN_KEY), _pw_from_env(other, CUSTOMER_KEY))
    assert set(first).isdisjoint(second)


# --- 3. Alta, perfil y usuario existente -----------------------------------------------------


def test_new_users_are_created_confirmed_one_post_each(configure, http, engine, env_file):
    ra.main()
    assert [c["method"] for c in http.calls] == ["POST", "POST"]
    assert sorted(c["body"]["email"] for c in http.calls) == sorted(EMAILS)
    for call in http.calls:
        assert call["url"] == f"{LOCAL_URL}/auth/v1/admin/users"
        assert call["body"]["email_confirm"] is True


def test_profile_upsert_per_account_with_role_and_birth_date(configure, http, engine, env_file):
    ra.main()
    upserts = engine.profile_upserts()
    assert len(upserts) == 2
    by_uid = {}
    for sql, params in upserts:
        uids = [v for v in params.values() if v in EMAIL_OF_UID]
        assert len(uids) == 1
        by_uid[uids[0]] = (sql, params)
    assert set(by_uid) == {UID, CUSTOMER_UID}
    for uid, (sql, params) in by_uid.items():
        email = EMAIL_OF_UID[uid]
        assert _bound(sql, params, ROLE_OF[email])
        assert _bound(sql, params, BIRTH_OF[email])
        assert "insert into app.profiles" in sql.lower()
    # El comprador no recibe `admin` por ninguna vía
    csql, cparams = by_uid[CUSTOMER_UID]
    assert "admin" not in [str(v) for v in cparams.values()] and "'admin'" not in csql
    # El administrador conserva `admin`
    asql, aparams = by_uid[UID]
    assert _bound(asql, aparams, "admin")


def test_upsert_role_follows_excluded_and_birth_date_is_not_overwritten(
    configure, http, engine, env_file
):
    ra.main()
    for sql, _ in engine.profile_upserts():
        low = " ".join(sql.lower().split())
        assert "on conflict (user_id) do update" in low
        assert re.search(r"role\s*=\s*excluded\.role", low)  # el rol de la cuenta manda
        assert re.search(r"birth_date\s*=\s*coalesce\([^)]*birth_date[^)]*\)", low)
        assert not re.search(r"birth_date\s*=\s*excluded\.birth_date", low)  # nunca pisa D-045
        assert "set role = 'admin'" not in low  # ya no hay rol fijo


def test_profile_is_written_after_the_auth_user_exists(configure, http, engine, env_file, events):
    """FK de T-158: sin usuario en Auth no hay perfil."""
    ra.main()
    for email, uid in UID_OF.items():
        post = events.index(("http", "POST", email))
        upsert = next(
            i
            for i, ev in enumerate(events)
            if ev[0] == "sql" and "app.profiles" in ev[1] and uid in map(str, ev[2].values())
        )
        assert post < upsert


@pytest.mark.parametrize("email", EMAILS)
def test_existing_user_422_leads_to_put_with_password(configure, http, engine, env_file, email):
    _write_env(env_file, BOTH_STORED)
    http.fail = {("POST", email): 422}
    ra.main()
    puts = [c for c in http.calls if c["method"] == "PUT"]
    assert len(puts) == 1  # solo la cuenta que ya existía
    put = puts[0]
    assert put["url"] == f"{LOCAL_URL}/auth/v1/admin/users/{UID_OF[email]}"
    assert put["body"] == {"password": STORED_OF[KEY_OF[email]]}
    lookups = [s for s in engine.statements if "from auth.users" in s[0]]
    assert any(p == {"e": email} for _, p in lookups)
    assert len(engine.profile_upserts()) == 2  # ambas cuentas terminan con perfil


def test_both_users_existing_align_both_passwords(configure, http, engine, env_file):
    _write_env(env_file, BOTH_STORED)
    http.fail = {("POST", EMAIL): 422, ("POST", CUSTOMER_EMAIL): 422}
    ra.main()
    puts = {c["who"]: c["body"] for c in http.calls if c["method"] == "PUT"}
    assert puts == {UID: {"password": STORED_PW}, CUSTOMER_UID: {"password": STORED_CUSTOMER_PW}}


@pytest.mark.parametrize("code", [400, 401, 403, 500])
@pytest.mark.parametrize("email", EMAILS)
def test_other_auth_errors_abort_without_profile_for_that_account(
    configure, http, engine, env_file, code, email
):
    http.fail = {("POST", email): code}
    with pytest.raises(SystemExit) as exc:
        ra.main()
    assert exc.value.code not in (0, None)
    assert not [c for c in http.calls if c["method"] == "PUT"]
    written = [str(v) for _, p in engine.profile_upserts() for v in p.values()]
    assert UID_OF[email] not in written


@pytest.mark.parametrize("email", EMAILS)
def test_put_failure_aborts_without_profile_for_that_account(
    configure, http, engine, env_file, email
):
    http.fail = {("POST", email): 422, ("PUT", UID_OF[email]): 500}
    with pytest.raises(SystemExit) as exc:
        ra.main()
    assert exc.value.code not in (0, None)
    written = [str(v) for _, p in engine.profile_upserts() for v in p.values()]
    assert UID_OF[email] not in written


# --- 4. Ningún secreto sale ------------------------------------------------------------------


def _assert_no_secret(capsys, caplog, secrets, exit_text=""):
    out, err = capsys.readouterr()
    haystacks = [out, err, caplog.text, exit_text]
    for secret in secrets:
        assert all(secret not in h for h in haystacks)


def test_prints_one_ready_line_per_account_without_passwords(
    configure, http, engine, env_file, capsys
):
    _write_env(env_file, BOTH_STORED)
    ra.main()
    out, err = capsys.readouterr()
    lines = [ln.strip() for ln in out.splitlines() if ln.strip()]
    assert f"review_admin: {EMAIL} listo (role=admin)" in lines
    assert f"review_admin: {CUSTOMER_EMAIL} listo (role=customer)" in lines
    for secret in (STORED_PW, STORED_CUSTOMER_PW, SERVICE_KEY):
        assert secret not in out + err


@pytest.mark.parametrize(
    "scenario",
    ["new", "existing", "generated", "admin_500", "customer_500", "put_500"],
)
def test_no_password_nor_service_key_in_outputs(
    configure, http, engine, env_file, capsys, caplog, scenario
):
    caplog.set_level(logging.DEBUG)
    if scenario != "generated":
        _write_env(env_file, BOTH_STORED)
    http.fail = {
        "existing": {("POST", EMAIL): 422, ("POST", CUSTOMER_EMAIL): 422},
        "admin_500": {("POST", EMAIL): 500},
        "customer_500": {("POST", CUSTOMER_EMAIL): 500},
        "put_500": {("POST", CUSTOMER_EMAIL): 422, ("PUT", CUSTOMER_UID): 500},
    }.get(scenario, {})
    exit_text = ""
    try:
        ra.main()
    except SystemExit as exc:
        exit_text = str(exc.code)
    secrets = [SERVICE_KEY]
    for key in (ADMIN_KEY, CUSTOMER_KEY):
        if env_file.exists() and any(ln.startswith(f"{key}=") for ln in _env_lines(env_file)):
            secrets.append(_pw_from_env(env_file, key))
    assert len(secrets) == 3
    _assert_no_secret(capsys, caplog, secrets, exit_text)


def test_refusal_messages_do_not_leak(configure, http, engine, env_file, capsys, caplog):
    configure(environment="prod")
    with pytest.raises(SystemExit) as exc:
        ra.main()
    _assert_no_secret(capsys, caplog, [SERVICE_KEY], str(exc.value.code))


def test_service_key_only_sent_to_local_auth(configure, http, engine, env_file):
    ra.main()
    assert http.calls
    for call in http.calls:
        assert call["url"].startswith(f"{LOCAL_URL}/auth/v1/admin/users")
        assert call["headers"]["authorization"] == f"Bearer {SERVICE_KEY}"
        assert call["headers"]["apikey"] == SERVICE_KEY


def test_service_key_not_written_to_env_file(configure, http, engine, env_file):
    _write_env(env_file, OTHER_LINES)
    ra.main()
    assert SERVICE_KEY not in env_file.read_text(encoding="utf-8")


# --- 5. Solo toca las dos cuentas de demostración --------------------------------------------


def test_only_touches_the_two_demo_accounts(configure, http, engine, env_file):
    http.fail = {("POST", EMAIL): 422, ("POST", CUSTOMER_EMAIL): 422}
    ra.main()
    for call in http.calls:
        if call["method"] == "POST":
            assert call["body"]["email"] in EMAILS
        else:
            assert (
                call["url"].rsplit("/", 1)[-1] in UID_OF.values()
            )  # el id sale de buscar el correo
            assert set(call["body"]) == {"password"}
    for sql, params in engine.statements:
        low = sql.lower()
        assert "delete" not in low and "truncate" not in low and "drop" not in low
        if "from auth.users" in low:
            assert low.count("where email = :e") == 1
            assert set(params) == {"e"} and params["e"] in EMAILS
        else:
            assert "app.profiles" in low
            assert low.count("insert into") == 1 and "update app.profiles" not in low
            assert not [v for v in params.values() if v in (STORED_PW, STORED_CUSTOMER_PW)]


def test_second_run_does_not_duplicate_profile_statements(configure, http, engine, env_file):
    ra.main()
    ra.main()
    upserts = engine.profile_upserts()
    assert len(upserts) == 4  # dos por ejecución, siempre upsert (nunca inserts sueltos)
    assert all("on conflict (user_id)" in s.lower() for s, _ in upserts)


# --- 6. Finales de línea del .env (bytes) ----------------------------------------------------


def _bytes_env(env_file, eol: bytes, *, trailing=True, placeholders=()):
    lines = [ln.encode() for ln in OTHER_LINES]
    for position, key in placeholders:
        lines.insert(position, key)
    env_file.write_bytes(eol.join(lines) + (eol if trailing else b""))
    return lines


@pytest.mark.parametrize("eol", [b"\n", b"\r\n"], ids=["LF", "CRLF"])
@pytest.mark.parametrize("trailing", [True, False], ids=["eol-final", "sin-eol-final"])
def test_generation_keeps_other_bytes_and_eol_style(
    configure, http, engine, env_file, eol, trailing
):
    original = _bytes_env(env_file, eol, trailing=trailing)
    ra.main()
    data = env_file.read_bytes()
    head = eol.join(original) + eol
    assert data.startswith(head)  # las demás líneas, byte a byte
    tail = data[len(head) :]
    assert tail.endswith(eol)
    assert tail.count(b"\n") == 2  # solo se añadieron las dos líneas
    assert data.count(b"\r\n") == (data.count(b"\n") if eol == b"\r\n" else 0)  # sin mezclar
    posts = http.posts()
    assert set(tail.split(eol)[:-1]) == {
        PW_KEY + posts[EMAIL].encode(),
        CUSTOMER_PW_KEY + posts[CUSTOMER_EMAIL].encode(),
    }


@pytest.mark.parametrize("eol", [b"\n", b"\r\n"], ids=["LF", "CRLF"])
def test_empty_placeholders_only_fill_their_values(configure, http, engine, env_file, eol):
    original = _bytes_env(env_file, eol, placeholders=[(2, PW_KEY), (4, CUSTOMER_PW_KEY)])
    ra.main()
    posts = http.posts()
    fill = {
        PW_KEY: PW_KEY + posts[EMAIL].encode(),
        CUSTOMER_PW_KEY: CUSTOMER_PW_KEY + posts[CUSTOMER_EMAIL].encode(),
    }
    expected = [fill.get(ln, ln) for ln in original]
    assert env_file.read_bytes() == eol.join(expected) + eol


def test_customer_placeholder_filled_while_admin_line_is_kept_byte_for_byte(
    configure, http, engine, env_file
):
    admin_line = PW_KEY + STORED_PW.encode() + b"\r\n"
    env_file.write_bytes(b"A=1\r\n" + admin_line)
    ra.main()
    data = env_file.read_bytes()
    assert data.startswith(b"A=1\r\n" + admin_line)
    assert data.endswith(b"\r\n") and data.count(b"\n") == data.count(b"\r\n") == 3


def test_empty_placeholders_at_end_without_final_eol(configure, http, engine, env_file):
    env_file.write_bytes(b"A=1\nREVIEW_ADMIN_PASSWORD=\nREVIEW_CUSTOMER_PASSWORD=")
    ra.main()
    posts = http.posts()
    assert env_file.read_bytes() == (
        b"A=1\nREVIEW_ADMIN_PASSWORD="
        + posts[EMAIL].encode()
        + b"\nREVIEW_CUSTOMER_PASSWORD="
        + posts[CUSTOMER_EMAIL].encode()
    )
