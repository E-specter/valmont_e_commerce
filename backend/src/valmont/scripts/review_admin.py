"""Cuentas de revisión locales: administrador y comprador (T-150, D-050 D-AB3; T-159).

    SUPABASE_SERVICE_ROLE_KEY=… uv run python -m valmont.scripts.review_admin

Crea `admin.demo@example.com` (admin) y `comprador.demo@example.com` (customer, adulto) en Auth
local con su perfil. Idempotente: si el usuario ya existe alinea su contraseña con `backend/.env`
y asegura el rol; la fecha de nacimiento no se sobrescribe (D-045). Se niega a correr si la URL de
Supabase no es local o con ENVIRONMENT=prod. La clave de servicio llega por entorno desde
`review-up.sh` y no se imprime ni se guarda; las contraseñas tampoco se imprimen aquí (las muestra
la tabla de `review-up.sh`). Revertir: borrar los usuarios en Auth o `update app.profiles`.
"""

import json
import os
import re
import secrets
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy import text

from valmont.shared.config import get_settings
from valmont.shared.db import get_engine

# (correo, clave de backend/.env, rol, fecha de nacimiento): el comprador es adulto (D-045).
ACCOUNTS = [
    ("admin.demo@example.com", "REVIEW_ADMIN_PASSWORD", "admin", "1990-01-01"),
    ("comprador.demo@example.com", "REVIEW_CUSTOMER_PASSWORD", "customer", "1990-05-17"),
]
ENV_FILE = Path(__file__).resolve().parents[3] / ".env"
PRIVACY_VERSION = "2026-10"


def _password(env_key: str) -> str:
    """La lee de backend/.env; si falta, la genera y la añade ahí (no se versiona ni se imprime)."""
    text_ = ""
    if ENV_FILE.exists():
        with ENV_FILE.open(
            "r", encoding="utf-8", newline=""
        ) as f:  # newline="": conserva los finales
            text_ = f.read()
    match = re.search(rf"^{env_key}=([^\r\n]*)", text_, re.MULTILINE)
    if match and match.group(1).strip():
        return match.group(1).strip()
    value = secrets.token_urlsafe(18)
    eol = "\r\n" if "\r\n" in text_ else "\n"
    if match:  # línea vacía copiada de .env.example: solo se rellena su valor
        text_ = text_[: match.start(1)] + value + text_[match.end(1) :]
    else:
        text_ += ("" if not text_ or text_.endswith("\n") else eol) + f"{env_key}={value}{eol}"
    with ENV_FILE.open("w", encoding="utf-8", newline="") as f:
        f.write(text_)
    return value


def main() -> None:
    settings = get_settings()
    url = settings.supabase_url or ""
    if settings.environment == "prod" or urlparse(url).hostname not in {"127.0.0.1", "localhost"}:
        sys.exit(
            "review_admin: solo en local (ENVIRONMENT != prod, Supabase en 127.0.0.1); nada escrito"
        )
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not key:
        sys.exit("review_admin: falta SUPABASE_SERVICE_ROLE_KEY en el entorno.")

    base = f"{url.rstrip('/')}/auth/v1/admin/users"
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    def call(method: str, target: str, payload: dict[str, object]) -> None:
        req = urllib.request.Request(
            target, data=json.dumps(payload).encode(), method=method, headers=headers
        )
        urllib.request.urlopen(req, timeout=10).close()

    for email, env_key, role, birth in ACCOUNTS:
        password = _password(env_key)
        try:
            call("POST", base, {"email": email, "password": password, "email_confirm": True})
        except urllib.error.HTTPError as exc:
            if exc.code != 422:  # 422 = el correo ya existe: se alinea su contraseña con .env
                sys.exit(f"review_admin: Auth respondió {exc.code} para {email}.")
            with get_engine().connect() as conn:
                uid = conn.execute(
                    text("select id from auth.users where email = :e"), {"e": email}
                ).scalar_one()
            try:
                call("PUT", f"{base}/{uid}", {"password": password})
            except urllib.error.HTTPError as exc2:
                sys.exit(f"review_admin: Auth respondió {exc2.code} para {email}.")

        with get_engine().begin() as conn:
            user_id = conn.execute(
                text("select id from auth.users where email = :e"), {"e": email}
            ).scalar_one()
            conn.execute(
                text(
                    "insert into app.profiles "
                    "(user_id, role, birth_date, privacy_version, privacy_accepted_at) "
                    "values (:u, :r, cast(:b as date), :p, now()) "
                    "on conflict (user_id) do update set role = excluded.role, "
                    "birth_date = coalesce(app.profiles.birth_date, excluded.birth_date)"
                ),
                {"u": user_id, "r": role, "b": birth, "p": PRIVACY_VERSION},
            )
        print(f"review_admin: {email} listo (role={role})")


if __name__ == "__main__":
    main()
