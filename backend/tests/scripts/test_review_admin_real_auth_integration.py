"""`review_admin` contra el Auth y la BD locales reales (T-150, T-159): inicio de sesión y roles.

Requiere `npm run db:start` y SUPABASE_SERVICE_ROLE_KEY en backend/.env. Solo local (el script se
niega fuera de local) y solo sobre las dos cuentas demo; no se modifica ningún otro usuario ni
perfil (se comprueba). No toca el `.env` real: usa una copia temporal sembrada con las contraseñas
existentes para no cambiar las de unas cuentas demo previas. Las contraseñas no se imprimen.
"""

import json
import os
import urllib.request

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from valmont.main import app
from valmont.scripts import review_admin as ra
from valmont.shared.config import get_settings
from valmont.shared.db import get_engine

pytestmark = pytest.mark.integration

HINT = "Arranca Supabase: npm run db:start; y SUPABASE_SERVICE_ROLE_KEY en backend/.env"
ADMIN = "admin.demo@example.com"
CUSTOMER = "comprador.demo@example.com"
KEYS = ("REVIEW_ADMIN_PASSWORD", "REVIEW_CUSTOMER_PASSWORD")
ADMIN_ONLY_ROUTE = "/api/v1/catalog/admin/products"


def _real_passwords() -> dict[str, str]:
    if not ra.ENV_FILE.exists():
        return {}
    found = {}
    for line in ra.ENV_FILE.read_text(encoding="utf-8").splitlines():
        key, _, value = line.partition("=")
        if key in KEYS and value.strip():
            found[key] = value.strip()
    return found


def _login(base: str, apikey: str, email: str, password: str) -> str:
    req = urllib.request.Request(
        f"{base}/auth/v1/token?grant_type=password",
        data=json.dumps({"email": email, "password": password}).encode(),
        method="POST",
        headers={"apikey": apikey, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        assert resp.status == 200
        return json.loads(resp.read())["access_token"]


def test_demo_accounts_are_idempotent_and_work_with_their_roles(tmp_path, monkeypatch, capsys):
    settings = get_settings()
    key = settings.supabase_service_role_key
    if not (key and settings.supabase_url):
        pytest.fail(HINT, pytrace=False)
    service_key = key.get_secret_value()
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", service_key)

    env_copy = tmp_path / ".env"
    seeded = _real_passwords()
    env_copy.write_text(
        "ENVIRONMENT=dev\n" + "".join(f"{k}={v}\n" for k, v in seeded.items()), encoding="utf-8"
    )
    monkeypatch.setattr(ra, "ENV_FILE", env_copy)

    demo = [ADMIN, CUSTOMER]
    users_sql = text(
        "select id, email, updated_at from auth.users where email <> all(:e) order by id"
    )
    profiles_sql = text(
        "select p.* from app.profiles p join auth.users u on u.id = p.user_id "
        "where u.email <> all(:e) order by p.user_id"
    )
    with get_engine().connect() as conn:
        users_before = conn.execute(users_sql, {"e": demo}).all()
        profiles_before = conn.execute(profiles_sql, {"e": demo}).all()

    ra.main()
    after_first = env_copy.read_bytes()
    ra.main()
    assert env_copy.read_bytes() == after_first  # idempotente: el .env no cambia

    values = dict(
        ln.partition("=")[::2]
        for ln in env_copy.read_text(encoding="utf-8").splitlines()
        if "=" in ln
    )
    assert values["REVIEW_ADMIN_PASSWORD"] and values["REVIEW_CUSTOMER_PASSWORD"]

    with get_engine().connect() as conn:
        rows = conn.execute(
            text(
                "select u.email, p.role, p.birth_date from auth.users u "
                "left join app.profiles p on p.user_id = u.id where u.email = any(:e)"
            ),
            {"e": demo},
        ).all()
        users_after = conn.execute(users_sql, {"e": demo}).all()
        profiles_after = conn.execute(profiles_sql, {"e": demo}).all()
    assert sorted(r.email for r in rows) == sorted(demo)  # una sola fila por cuenta
    assert {r.email: r.role for r in rows} == {ADMIN: "admin", CUSTOMER: "customer"}
    assert users_after == users_before and profiles_after == profiles_before  # nadie más cambió

    apikey = os.environ.get("SUPABASE_ANON_KEY") or service_key
    client = TestClient(app)

    def headers(email: str, key_name: str) -> dict[str, str]:
        token = _login(settings.supabase_url, apikey, email, values[key_name])
        return {"Authorization": f"Bearer {token}"}

    admin_headers = headers(ADMIN, "REVIEW_ADMIN_PASSWORD")
    me = client.get("/api/v1/identity/me", headers=admin_headers)
    assert me.status_code == 200 and me.json()["role"] == "admin"
    assert client.get(ADMIN_ONLY_ROUTE, headers=admin_headers).status_code == 200

    customer_headers = headers(CUSTOMER, "REVIEW_CUSTOMER_PASSWORD")
    me = client.get("/api/v1/identity/me", headers=customer_headers)
    assert me.status_code == 200
    assert me.json()["role"] == "customer"
    assert me.json()["birth_date"] is not None  # adulto: puede comprar
    assert client.get(ADMIN_ONLY_ROUTE, headers=customer_headers).status_code == 403

    out, err = capsys.readouterr()
    for secret in (*(values[k] for k in KEYS), service_key):
        assert secret not in out + err
