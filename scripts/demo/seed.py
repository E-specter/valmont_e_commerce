#!/usr/bin/env python3
# ruff: noqa: E501  (textos en español y SQL: se prefiere no partirlos)
"""Carga de demostración de Valmont (T-232b, T-237): catálogo, stock, promociones, clientes,
pedidos, invitados, carritos y conversaciones del asistente.

    uv run --project backend python scripts/demo/seed.py \
        --base-url https://localhost:18443 --credentials-out <ruta>/demo.env

Todo se crea por la API real (Auth, catalog, inventory, promotions, cart, orders, payments,
wishlist, identity), así que se cumplen las reglas de negocio. La base de datos se toca solo
para tres cosas, y todas son exclusivas de la instancia de demostración:

1. Dar el rol de administrador a Lucía (docs/deploy.md §C, fila 8).
2. Forzar el vencimiento de un pedido para que el sistema lo materialice como `expirado`
   (la caducidad es perezosa y haría falta esperar 30 minutos reales).
3. RETROFECHAR (`backdate`): la carga ocurre en minutos, pero una tienda con historia tiene
   pedidos repartidos en los últimos 60 días. Un paso SQL explícito y acotado desplaza hacia
   atrás las fechas de los pedidos ya cerrados (pedido, pago, historial de estados, intentos de
   pago, reservas y movimientos de stock de esos pedidos), de los movimientos manuales de stock,
   y la alta de productos y perfiles. No toca `app.audit_log` (solo inserción, con triggers: la
   auditoría conserva la fecha real de la carga), ni los pedidos pendientes recientes, ni las
   reservas activas. NO debe usarse en producción.

Idempotente: lo que ya existe (SKU, correo, promoción, pedidos) se omite y se informa.
No imprime secretos ni contraseñas: las contraseñas solo van a `--credentials-out`.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import re
import secrets
import string
import subprocess
import sys
import uuid
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
PASSWORD_GRANT = "/auth/v1/token?grant_type=password"

# --- Datos de la demostración -------------------------------------------------------------

ADMIN = {
    "name": "Lucía Paredes Valdivia",
    "email": "lucia.paredes@example.com",
    "phone": "+51 987 120 345",
    "birth": "1985-03-14",
}

# nombre completo, teléfono, nacimiento, marketing. El primero es el cliente de las capturas.
CUSTOMERS = [
    ("Camila Torres Huamán", "+51 912 345 678", "1990-05-22", True),
    ("Diego Quispe Salazar", "+51 923 456 789", "1987-11-03", False),
    ("Valeria Mendoza Castillo", "+51 934 567 890", "1994-08-17", True),
    ("Andrés Fernández Rivas", "+51 945 678 901", "1982-01-29", False),
    ("Sofía Vargas Delgado", "+51 956 789 012", "1998-12-05", True),
    ("Mateo Gutiérrez Pinedo", "+51 967 890 123", "1979-07-11", False),
    ("Renata Cárdenas Bravo", "+51 978 901 234", "1992-04-26", True),
    ("Javier Huertas Campos", "+51 989 012 345", "1975-09-08", False),
    ("Daniela Ochoa Zevallos", "+51 991 123 456", "2001-02-19", True),
    ("Sebastián Ramírez Lozano", "+51 902 234 567", "1988-06-30", False),
]

# Cuentas «invitado» para el público (T-237): nombre, teléfono, nacimiento. Sin pedidos.
GUESTS = [
    ("Rocío Alvarado Meza", "+51 914 220 301", "1991-03-09"),
    ("Fabrizio Salas Ugarte", "+51 925 330 412", "1986-10-21"),
    ("Milagros Paucar Rojas", "+51 936 440 523", "1995-06-14"),
    ("Renzo Calderón Vidal", "+51 947 550 634", "1983-12-02"),
    ("Karla Espinoza Neyra", "+51 958 660 745", "1999-09-27"),
]
GUEST_EMAILS = [f"invitado{i:02d}@example.com" for i in range(1, len(GUESTS) + 1)]
GUEST_CART_SKUS = ("VMT-AUR-40S", "VMT-PAC-300", "VMT-AND-40V", "VMT-HUM-40PN", "VMT-NAZ-43")
# Palabras para las contraseñas dictables de los invitados (el sufijo numérico sale de `secrets`).
WORDS = (
    "Reloj Corona Esfera Bisel Cuerda Rubi Zafiro Marea Cumbre Brujula Faro Ancla Pluma Vidrio "
    "Bronce Aurora Nazca Pacifico Condor Quena Lucero Marfil Ambar Cobre Delta Acero Perla Roble"
).split()
# Clientes (índice) con 1-2 productos en el carrito; Camila (0) queda siempre con el carrito vacío.
CART_CUSTOMERS = {1: ("VMT-AUR-40S",), 4: ("VMT-PAC-300", "VMT-HUM-40PN"), 6: ("VMT-AND-40V",)}
# Conversaciones del asistente (cliente → modo y mensajes). Máximo 15 mensajes en total.
CONVERSATIONS = {
    2: ("recommendations", (
        "Busco un regalo de aniversario para mi esposa. Mi presupuesto es de hasta 40 000 soles, ¿qué me recomiendas?",
        "De esas opciones, ¿cuál es más delicada para llevar todos los días?",
    )),
    3: ("recommendations", (
        "Quiero un reloj de buceo que pueda usar a diario en la oficina. ¿Qué modelos tienen?",
        "¿Cuál de ellos tiene la mayor resistencia al agua?",
    )),
    5: ("recommendations", (
        "Viajo seguido por trabajo a otros husos horarios. ¿Me conviene más un cronógrafo o uno con GMT?",
        "¿Qué opciones con GMT tienen disponibles ahora?",
        "¿Cuál es la más económica de esas?",
    )),
    7: ("product", (
        "Acabo de comprar un reloj automático. ¿Cómo debo cuidarlo si no lo uso varios días?",
        "¿Es recomendable llevarlo al gimnasio?",
    )),
}  # fmt: skip

MOVEMENT_LABELS = {"automatic": "Automático", "manual": "Manual"}
MATERIAL_LABELS = {
    "steel": "Acero",
    "titanium": "Titanio",
    "ceramic": "Cerámica",
    "gold-18k": "Oro de 18 k",
    "rose-gold-18k": "Oro rosa de 18 k",
    "platinum": "Platino",
}
IMAGE_ALTS = ("vista frontal de la esfera", "perfil de la caja y la corona", "detalle de la correa")

LOW_STOCK_THRESHOLD = 3
# sku → (unidades en stock antes de los pedidos, unidades que venderán los pedidos de la carga).
# Con umbral 3 quedan 3 con stock bajo (AUR-39G, NAZ-44CT, PAC-600C) y 1 agotado (AND-39C).
STOCK = {
    "VMT-NAZ-43": (8, 4),
    "VMT-NAZ-44CT": (6, 4),  # queda 2: stock bajo
    "VMT-PAC-300": (9, 4),
    "VMT-PAC-600C": (5, 4),  # queda 1: stock bajo
    "VMT-HUM-42S": (9, 3),
    "VMT-AND-41GMT": (8, 3),
    "VMT-AND-42TI": (9, 2),
    "VMT-AUR-39G": (6, 3),  # queda 3: stock bajo
    "VMT-AUR-40S": (10, 4),
    "VMT-HUM-40PN": (10, 2),
    "VMT-PAC-200V": (7, 3),
    "VMT-PAC-500B": (6, 2),
    "VMT-AND-40V": (12, 3),
    "VMT-AND-39C": (3, 3),  # queda 0: agotado
    "VMT-HUM-41G": (5, 1),  # backorder
}
MADE_TO_ORDER_UNITS = {"VMT-CUS-40PT": 1, "VMT-MER-38R": 2, "VMT-NAZ-40B": 2}
INITIAL_NOTE = "Ingreso inicial de la boutique."
# Historial de stock: el stock "antes de los pedidos" de STOCK se alcanza con estos pasos.
# sku → (entrada inicial, (tipo, cantidad, nota) o None)
STOCK_HISTORY = {
    "VMT-PAC-200V": (
        8,
        (
            "merma",
            1,
            "Micro rayón en el cristal detectado al desembalar; la pieza se aparta para la garantía.",
        ),
    ),
    "VMT-HUM-40PN": (
        11,
        ("merma", 1, "Pieza dañada durante el traslado a la vitrina; se descuenta del inventario."),
    ),
    "VMT-AUR-40S": (
        11,
        (
            "ajuste_inventario",
            10,
            "Conteo físico en la boutique: había una unidad menos que lo registrado; se corrige.",
        ),
    ),
    "VMT-NAZ-43": (
        7,
        (
            "devolucion",
            1,
            "Devolución de un cliente de la boutique dentro del plazo de cambio; vuelve sin uso.",
        ),
    ),
}

PROMOTIONS = {
    "ended": "Días del Buceo Valmont",
    "current": "Temporada Deportiva",
    "scheduled": "Aniversario Valmont",
}

ADDRESSES = [
    ("Miraflores", "Av. Larco 1301, Dpto. 502", "Frente al Parque Kennedy"),
    ("San Isidro", "Calle Los Cedros 245, Of. 301", "Cerca de la Av. Conquistadores"),
    ("Santiago de Surco", "Av. Caminos del Inca 2150, Casa 14", "Condominio Los Álamos"),
    ("La Molina", "Calle Las Tipas 118", None),
    ("Barranco", "Jr. Domeyer 340, Dpto. 201", "A una cuadra del Puente de los Suspiros"),
    ("San Borja", "Av. San Luis 1980, Dpto. 804", None),
    ("Jesús María", "Av. Arenales 1620, Dpto. 603", None),
    ("Magdalena del Mar", "Jr. Gregorio Escobedo 722", None),
    ("Pueblo Libre", "Av. Bolívar 1105, Dpto. 101", "Esquina con Jr. Sucre"),
    ("Lince", "Calle Risso 410, Dpto. 307", None),
    ("San Miguel", "Av. La Marina 2350, Dpto. 1202", "Torre B"),
    ("Chorrillos", "Av. Defensores del Morro 1485", None),
]
CARRIERS = ("Rímac Courier", "Lima Express", "Andes Cargo")
APPROVED_CARDS = ("4242", "4444", "1111", "5555")
REJECTED_CARDS = ("0002", "9995", "0069")  # PAYMENTS-R12


class SeedError(Exception):
    """Un fallo claro para quien ejecuta el script."""


class ApiError(SeedError):
    def __init__(self, method: str, path: str, status: int, code: str, message: str, details: Any):
        extra = f" {json.dumps(details, ensure_ascii=False)[:300]}" if details else ""
        super().__init__(f"{method} {path} → {status} {code}: {message}{extra}")
        self.status, self.code = status, code


@dataclass
class Order:
    final: str  # delivered|shipped|preparing|paid|ready|cancel_paid|cancel_prep|cancel_customer|
    # expired|pending
    method: str  # shipping | pickup
    customer: int
    created: datetime
    lines: dict[str, int] = field(default_factory=dict)  # sku → unidades
    rejects: list[str] = field(default_factory=list)
    id: str | None = None
    times: dict[str, datetime | None] = field(default_factory=dict)

    @property
    def consumes(self) -> bool:
        return self.final not in ("cancel_customer", "expired", "pending")

    @property
    def closed(self) -> bool:
        return self.final != "pending"


# --- Utilidades ---------------------------------------------------------------------------


def say(message: str) -> None:
    print(message, flush=True)


def iso(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_env(path: Path, keys: set[str]) -> dict[str, str]:
    """Lee solo las claves pedidas de un archivo .env (los valores no se imprimen jamás)."""
    if not path.is_file():
        raise SeedError(f"Falta {path}: es la configuración del stack de lanzamiento.")
    found: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        name, sep, value = line.partition("=")
        if sep and name.strip() in keys:
            found[name.strip()] = value.strip().strip("\"'")
    missing = sorted(keys - found.keys())
    if missing:
        raise SeedError(f"Faltan en {path}: {', '.join(missing)}.")
    return found


def make_password() -> str:
    alphabet = string.ascii_letters + string.digits + "-_"
    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(22))
        if (
            any(c.islower() for c in password)
            and any(c.isupper() for c in password)
            and any(c.isdigit() for c in password)
        ):
            return password


def make_guest_password() -> str:
    """Legible para dictarla: Palabra-palabra-NNNN (≥12 caracteres)."""
    first, second = secrets.choice(WORDS), secrets.choice(WORDS).lower()
    return f"{first}-{second}-{secrets.randbelow(9000) + 1000}"


def email_of(full_name: str) -> str:
    first, _, rest = full_name.partition(" ")
    surname = rest.split()[0]
    plain = lambda text: re.sub(  # noqa: E731
        r"[^a-z]", "", text.lower().translate(str.maketrans("áéíóúñü", "aeiounu"))
    )
    return f"{plain(first)}.{plain(surname)}@example.com"


# --- Cliente HTTP -------------------------------------------------------------------------


class Api:
    def __init__(self, base_url: str, verify: bool | str, anon: str, service: str):
        self._http = httpx.Client(base_url=base_url, verify=verify, timeout=60.0)
        self._anon, self._service = anon, service
        self._tokens: dict[str, tuple[str, datetime]] = {}
        self._passwords: dict[str, str] = {}

    def request(
        self,
        method: str,
        path: str,
        token: str | None = None,
        ok: tuple[int, ...] = (200, 201, 204),
        **kwargs: Any,
    ) -> Any:
        headers = kwargs.pop("headers", {})
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if path.startswith("/auth/"):
            headers["apikey"] = token or self._anon
        try:
            response = self._http.request(method, path, headers=headers, **kwargs)
        except httpx.HTTPError as exc:
            raise SeedError(f"{method} {path}: sin conexión ({type(exc).__name__}).") from None
        if response.status_code not in ok:
            try:
                body = response.json()
            except ValueError:
                body = {}
            err = body.get("error") if isinstance(body.get("error"), dict) else body
            code = err.get("code") or err.get("error_code") or "error"
            message = err.get("message") or err.get("msg") or response.reason_phrase
            raise ApiError(
                method, path.split("?")[0], response.status_code, str(code), str(message),
                err.get("details"),
            )  # fmt: skip
        return response.json() if response.content else None

    # Auth: administración con la service role; sesiones con el grant de contraseña.
    def service(self, method: str, path: str, **kwargs: Any) -> Any:
        return self.request(method, path, token=self._service, **kwargs)

    def login(self, email: str, password: str) -> str:
        body = {"email": email, "password": password}
        data = self.request("POST", PASSWORD_GRANT, json=body)
        self._tokens[email] = (data["access_token"], datetime.now(UTC))
        self._passwords[email] = password
        return str(data["access_token"])

    def token(self, email: str) -> str:
        token, at = self._tokens[email]
        if datetime.now(UTC) - at > timedelta(minutes=30):  # los access tokens duran 1 h
            return self.login(email, self._passwords[email])
        return token


# --- Base de datos (solo rol de administrador, vencimiento forzado y retrofecha) -----------


class Db:
    def __init__(self, deploy_dir: Path, project: str):
        self._deploy = deploy_dir
        self._env = {**os.environ, "COMPOSE_PROJECT_NAME": project}

    def run(self, sql: str) -> str:
        cmd = [
            "docker", "compose", "-f", "compose.yml", "--env-file", ".env", "exec", "-T", "db",
            "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt",
        ]  # fmt: skip
        try:
            done = subprocess.run(
                cmd, input=sql, text=True, encoding="utf-8", capture_output=True,
                cwd=self._deploy, env=self._env, check=False,
            )  # fmt: skip
        except OSError as exc:
            raise SeedError(f"No se pudo ejecutar docker compose: {exc}") from None
        if done.returncode != 0:
            raise SeedError(f"psql falló: {done.stderr.strip()[:500]}")
        return done.stdout.strip()

    def now(self) -> datetime:
        raw = self.run(
            "select to_char(clock_timestamp() at time zone 'utc','YYYY-MM-DD HH24:MI:SS');"
        )
        return datetime.strptime(raw, "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC)


# --- Pasos --------------------------------------------------------------------------------


@dataclass
class Seed:
    api: Api
    db: Db
    catalog: dict[str, Any]
    privacy_version: str
    credentials: Path
    base_url: str
    rng: random.Random = field(default_factory=lambda: random.Random(232))
    stats: Counter[str] = field(default_factory=Counter)
    emails: list[str] = field(default_factory=list)
    user_ids: dict[str, str] = field(default_factory=dict)
    passwords: dict[str, str] = field(default_factory=dict)
    category_ids: dict[str, str] = field(default_factory=dict)
    product_ids: dict[str, str] = field(default_factory=dict)
    admin_email: str = ADMIN["email"]
    now: datetime = field(default_factory=lambda: datetime.now(UTC))
    orders: list[Order] = field(default_factory=list)

    def count(self, entity: str, created: bool) -> None:
        self.stats[f"{entity} {'creados' if created else 'omitidos (ya existían)'}"] += 1

    @property
    def admin(self) -> str:
        return self.api.token(self.admin_email)

    def as_customer(self, index: int) -> str:
        return self.api.token(CUSTOMER_EMAILS[index])

    # 1. Usuarios ---------------------------------------------------------------------------
    def users(self) -> None:
        say("[1/10] Usuarios y perfiles")
        existing = {
            u["email"]: u["id"]
            for u in self.api.service("GET", "/auth/v1/admin/users?page=1&per_page=200")["users"]
        }
        saved = self.load_credentials()
        people = (
            [(self.admin_email, ADMIN["name"], ADMIN["phone"], ADMIN["birth"], False)]
            + [(CUSTOMER_EMAILS[i], n, p, b, m) for i, (n, p, b, m) in enumerate(CUSTOMERS)]
            + [(GUEST_EMAILS[i], n, p, b, False) for i, (n, p, b) in enumerate(GUESTS)]
        )
        for email, name, phone, birth, marketing in people:
            new_password = make_guest_password if email in GUEST_EMAILS else make_password
            password = saved.get(email) or new_password()
            if email in existing:
                self.user_ids[email] = existing[email]
                try:
                    self.api.login(email, password)
                    self.count("Usuarios", False)
                except ApiError:  # sin su contraseña guardada: se regenera (solo demostración)
                    password = new_password()
                    self.api.service(
                        "PUT",
                        f"/auth/v1/admin/users/{existing[email]}",
                        json={"password": password},
                    )
                    self.api.login(email, password)
                    self.stats["Contraseñas regeneradas"] += 1
            else:
                created = self.api.service(
                    "POST", "/auth/v1/admin/users",
                    json={
                        "email": email, "password": password, "email_confirm": True,
                        "user_metadata": {"full_name": name},
                    },
                )  # fmt: skip
                self.user_ids[email] = created["id"]
                self.api.login(email, password)
                self.count("Usuarios", True)
            self.passwords[email] = password
            self.ensure_profile(email, name, phone, birth, marketing)
        self.promote_admin()
        self.write_credentials()

    def ensure_profile(
        self, email: str, name: str, phone: str, birth: str, marketing: bool
    ) -> None:
        token = self.api.token(email)
        me = self.api.request("GET", "/api/v1/identity/me", token=token)  # crea el perfil
        changes: dict[str, Any] = {
            "full_name": name,
            "phone": phone,
            "marketing_opt_in": marketing,
            "accept_privacy_version": self.privacy_version,
        }
        if me.get("birth_date") is None:
            changes["birth_date"] = birth
        self.api.request("PATCH", "/api/v1/identity/me", token=token, json=changes)

    def promote_admin(self) -> None:
        user_id = str(uuid.UUID(self.user_ids[self.admin_email]))
        done = self.db.run(
            "with u as (update app.profiles set role = 'admin' "
            f"where user_id = '{user_id}' returning 1) select count(*) from u;"
        )
        if done != "1":
            raise SeedError("No se encontró el perfil de la administradora para darle el rol.")

    def load_credentials(self) -> dict[str, str]:
        if not self.credentials.is_file():
            return {}
        lines = self.credentials.read_text(encoding="utf-8").splitlines()
        values = dict(line.split("=", 1) for line in lines if "=" in line)
        return {
            email: values[key.replace("_EMAIL", "_PASSWORD")]
            for key, email in values.items()
            if key.endswith("_EMAIL") and key.replace("_EMAIL", "_PASSWORD") in values
        }

    def write_credentials(self) -> None:
        lines = [
            "# Credenciales de la instancia de demostración. Contiene contraseñas: no se versiona.",
            f"DEMO_BASE_URL={self.base_url}",
            f"DEMO_ADMIN_EMAIL={self.admin_email}",
            f"DEMO_ADMIN_PASSWORD={self.passwords[self.admin_email]}",
            f"DEMO_CUSTOMER_EMAIL={CUSTOMER_EMAILS[0]}",
            f"DEMO_CUSTOMER_PASSWORD={self.passwords[CUSTOMER_EMAILS[0]]}",
        ]
        for i, email in enumerate(CUSTOMER_EMAILS, start=1):
            lines += [f"DEMO_CUSTOMER_{i:02d}_EMAIL={email}"]
            lines += [f"DEMO_CUSTOMER_{i:02d}_PASSWORD={self.passwords[email]}"]
        for i, email in enumerate(GUEST_EMAILS, start=1):
            lines += [f"DEMO_GUEST_{i:02d}_EMAIL={email}"]
            lines += [f"DEMO_GUEST_{i:02d}_PASSWORD={self.passwords[email]}"]
        self.credentials.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(self.credentials, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write("\n".join(lines) + "\n")

    # 2. Catálogo ---------------------------------------------------------------------------
    def catalog_step(self) -> None:
        say("[2/10] Catálogo")
        token = self.admin
        base = "/api/v1/catalog/admin"
        attrs = self.api.request("GET", f"{base}/attributes", token=token)
        for kind, labels, key, route in (
            ("movement_code", MOVEMENT_LABELS, "movements", "movement-types"),
            ("case_material_code", MATERIAL_LABELS, "case_materials", "case-materials"),
        ):
            have = {v["code"] for v in attrs[key]}
            used = {p[kind] for p in self.catalog["products"] if p[kind]}
            for position, code in enumerate(sorted(used)):
                if code in have:
                    continue
                body = {"code": code, "label": labels[code], "position": position}
                self.api.request("POST", f"{base}/{route}", token=token, json=body)
                self.stats["Valores de atributo creados"] += 1
        found = {c["slug"]: c for c in self.api.request("GET", f"{base}/categories", token=token)}
        for position, cat in enumerate(self.catalog["categories"]):
            description = cat.get("description")
            if cat["slug"] in found:
                have = found[cat["slug"]]
                self.category_ids[cat["slug"]] = have["id"]
                self.count("Categorías", False)
                if description and have.get("description") != description:
                    path = f"{base}/categories/{have['id']}"
                    self.api.request("PATCH", path, token=token, json={"description": description})
                    self.stats["Categorías con descripción completada"] += 1
                continue
            body = {"slug": cat["slug"], "name": cat["name"], "position": position}
            if description:
                body["description"] = description
            made = self.api.request("POST", f"{base}/categories", token=token, json=body)
            self.category_ids[cat["slug"]] = made["id"]
            self.count("Categorías", True)
        views = self.api.request("GET", f"{base}/products?page_size=48", token=token)["items"]
        known = {v["sku"]: v for v in views}
        for product in self.catalog["products"]:
            self.ensure_product(token, product, known.get(product["sku"]))

    def ensure_product(
        self, token: str, product: dict[str, Any], view: dict[str, Any] | None
    ) -> None:
        base = "/api/v1/catalog/admin"
        created = view is None
        if view is None:
            body = {
                "sku": product["sku"], "name": product["name"], "description": product["description"],
                "category_id": self.category_ids[product["category"]],
                "price": {"amount": product["price_cents"]},
                "order_policy": product["order_policy"], "lead_time_days": product["lead_time_days"],
                "movement_code": product["movement_code"],
                "case_material_code": product["case_material_code"],
                "case_diameter_mm": product["case_diameter_mm"],
                "water_resistance_m": product["water_resistance_m"], "specs": product["specs"],
            }  # fmt: skip
            view = self.api.request("POST", f"{base}/products", token=token, json=body)
        self.product_ids[product["sku"]] = view["id"]
        have = len(view["images"])  # una carga interrumpida se completa desde donde quedó
        for number, rel in enumerate(product["images"][have:], start=have):
            data = (HERE / rel).read_bytes()
            name = f"{product['sku']}-{number + 1}.jpg"
            alt = f"{product['name']}: {IMAGE_ALTS[number % len(IMAGE_ALTS)]}"
            self.api.request(
                "POST", f"{base}/products/{view['id']}/images", token=token,
                files={"file": (name, data, "image/jpeg")}, data={"alt": alt},
            )  # fmt: skip
        if view["status"] != "published":
            self.api.request("POST", f"{base}/products/{view['id']}/publish", token=token)
        self.count("Productos", created)

    # 3. Inventario -------------------------------------------------------------------------
    def inventory(self) -> None:
        say("[3/10] Inventario")
        token = self.admin
        base = "/api/v1/inventory/admin"
        settings = self.api.request("GET", f"{base}/settings", token=token)
        if settings["low_stock_threshold"] != LOW_STOCK_THRESHOLD:
            body = {"low_stock_threshold": LOW_STOCK_THRESHOLD}
            self.api.request("PATCH", f"{base}/settings", token=token, json=body)
        for sku, (before, _sold) in STOCK.items():
            pid = self.product_ids[sku]
            detail = self.api.request("GET", f"{base}/stock/{pid}", token=token)
            if detail["movements"]:
                self.count("Productos con stock", False)
                continue
            first, step = STOCK_HISTORY.get(sku, (before, None))
            moves = [("entrada", first, INITIAL_NOTE)] + ([step] if step else [])
            for kind, quantity, note in moves:
                body = {"kind": kind, "quantity": quantity, "note": note}
                self.api.request("POST", f"{base}/stock/{pid}/movements", token=token, json=body)
                self.stats["Movimientos de stock manuales"] += 1
            self.count("Productos con stock", True)

    # 4. Promociones ------------------------------------------------------------------------
    def promotion_exists(self, name: str) -> bool:
        path = "/api/v1/promotions/admin/promotions?page_size=48"
        items = self.api.request("GET", path, token=self.admin)["items"]
        return any(p["name"] == name for p in items)

    def create_promotion(self, key: str, **fields: Any) -> str | None:
        name = PROMOTIONS[key]
        if self.promotion_exists(name):
            self.count("Promociones", False)
            return None
        body = {"name": name, **fields}
        made = self.api.request(
            "POST", "/api/v1/promotions/admin/promotions", token=self.admin, json=body
        )
        self.count("Promociones", True)
        return str(made["id"])

    # 5. Pedidos ----------------------------------------------------------------------------
    def plan_orders(self) -> list[Order]:
        rng, now = self.rng, self.now
        specs: list[tuple[str, str, int | None]] = []  # (final, método, cliente fijo)
        for final, method, n in (
            ("delivered", "shipping", 10), ("delivered", "pickup", 4), ("shipped", "shipping", 2),
            ("preparing", "pickup", 1), ("paid", "shipping", 2), ("ready", "pickup", 2),
            ("cancel_paid", "shipping", 1), ("cancel_prep", "pickup", 1),
            ("cancel_paid", "pickup", 1),
        ):  # fmt: skip
            specs += [(final, method, None)] * n
        # El cliente de las capturas (índice 0): varios estados, entre ellos entregado y enviado.
        specs += [
            ("delivered", "shipping", 0), ("delivered", "shipping", 0), ("delivered", "pickup", 0),
            ("shipped", "shipping", 0), ("preparing", "shipping", 0),
            ("cancel_customer", "shipping", 0), ("expired", "shipping", 3),
        ]  # fmt: skip
        others = [i for i in range(1, len(CUSTOMERS))]
        rng.shuffle(others)
        age = {
            "delivered": (14, 58), "shipped": (5, 6), "preparing": (2, 3), "paid": (0.6, 1.2),
            "ready": (4, 5), "cancel_paid": (5, 50), "cancel_prep": (5, 50),
            "cancel_customer": (20, 20), "expired": (3, 3),
        }  # fmt: skip
        orders: list[Order] = []
        turn = 0
        for final, method, fixed in specs:
            if fixed is None:
                fixed, turn = others[turn % len(others)], turn + 1
            low, high = age[final]
            created = now - timedelta(days=rng.uniform(low, high))
            orders.append(Order(final, method, fixed, created))
        # Unidades: las que fija STOCK más las bajo pedido, repartidas entre los pedidos que pagan.
        pool = [sku for sku, (_, sold) in STOCK.items() for _ in range(sold)]
        pool += [sku for sku, n in MADE_TO_ORDER_UNITS.items() for _ in range(n)]
        rng.shuffle(pool)
        paying = [o for o in orders if o.consumes]
        for i, sku in enumerate(pool):
            target = paying[i] if i < len(paying) else rng.choice(paying)
            target.lines[sku] = target.lines.get(sku, 0) + 1
        fixed_lines = {"cancel_customer": "VMT-AND-40V", "expired": "VMT-PAC-300"}
        for order in orders:
            if order.final in fixed_lines:
                order.lines = {fixed_lines[order.final]: 1}
        # Rechazos antes de pagar: 10 pedidos con uno (2 de ellos con dos).
        for n, order in enumerate(rng.sample(paying, 10)):
            order.rejects = [rng.choice(REJECTED_CARDS) for _ in range(2 if n < 2 else 1)]
        orders.sort(key=lambda o: o.created)
        for order in orders:
            order.times = self.schedule(order)
        # Los dos pendientes recientes van al final y no se retrofechan.
        orders.append(Order("pending", "shipping", 2, now, {"VMT-HUM-42S": 1}, ["9995"]))
        orders.append(Order("pending", "pickup", 5, now, {"VMT-AND-41GMT": 1}))
        return orders

    def schedule(self, order: Order) -> dict[str, datetime | None]:
        """Alta < pago < preparación < envío < entrega (las demás son None)."""
        rng, c = self.rng, order.created
        minutes = lambda a, b: timedelta(minutes=rng.randint(a, b))  # noqa: E731
        hours = lambda a, b: timedelta(hours=rng.randint(a, b), minutes=rng.randint(0, 59))  # noqa: E731
        t: dict[str, datetime | None] = dict.fromkeys(
            ("created", "paid", "prep", "ship", "done", "end")
        )
        t["created"] = c
        if order.final == "cancel_customer":
            t["end"] = c + minutes(3, 20)
        elif order.final == "expired":
            t["end"] = c + timedelta(minutes=30) + minutes(1, 9)
        else:
            t["paid"] = c + timedelta(minutes=3 * (len(order.rejects) + 1)) + minutes(2, 12)
            if order.final in ("cancel_paid",):
                t["end"] = t["paid"] + hours(1, 20)
            elif order.final != "paid":
                t["prep"] = t["paid"] + hours(2, 20)
            if order.final == "cancel_prep":
                t["end"] = t["prep"] + hours(1, 8)
            if order.final in ("shipped", "delivered", "ready") and t["prep"]:
                span = hours(6, 30) if order.method == "shipping" else hours(20, 46)
                t["ship"] = t["prep"] + span
            if order.final == "delivered" and t["ship"]:
                gap = hours(48, 90) if order.method == "shipping" else hours(3, 70)
                t["done"] = t["ship"] + gap
        latest = max(v for v in t.values() if v)
        if latest >= self.now - timedelta(minutes=5):
            raise SeedError(f"Calendario incoherente de un pedido {order.final}.")
        return t

    def run_orders(self) -> None:
        say("[4/10] Promociones y pedidos")
        total = self.api.request("GET", "/api/v1/orders/admin?page_size=1", token=self.admin)[
            "total"
        ]
        if total:
            self.stats["Pedidos omitidos (la instancia ya tiene)"] += total
            self.stats["Promociones omitidas (no se tocan si ya hay pedidos)"] += 3
            return
        orders = self.plan_orders()
        closed = [o for o in orders if o.closed]
        ended_id = self.create_promotion(
            "ended", kind="percent", percent_off=10, scope="category",
            category_id=self.category_ids["buceo"],
            starts_at=iso(closed[0].created - timedelta(days=2)),
            ends_at=iso(self.now + timedelta(days=1)),
        )  # fmt: skip
        self.create_promotion(
            "scheduled", kind="percent", percent_off=12, scope="products",
            product_ids=[self.product_ids[s] for s in ("VMT-HUM-42S", "VMT-HUM-40PN", "VMT-AUR-40S")],
            starts_at=iso(self.now + timedelta(days=10)), ends_at=iso(self.now + timedelta(days=25)),
        )  # fmt: skip
        for index, order in enumerate(orders):
            if index == 19 and order.closed:
                start = closed[18].created + (closed[19].created - closed[18].created) / 2
                self.create_promotion(
                    "current", kind="percent", percent_off=15, scope="category",
                    category_id=self.category_ids["deportivos"], starts_at=iso(start),
                    ends_at=iso(self.now + timedelta(days=14)),
                )  # fmt: skip
            self.run_order(order, index + 1, len(orders))
            if index == 9 and ended_id:
                end = closed[9].created + (closed[10].created - closed[9].created) / 2
                body = {
                    "starts_at": iso(closed[0].created - timedelta(days=2)),
                    "ends_at": iso(end),
                }
                path = f"/api/v1/promotions/admin/promotions/{ended_id}"
                self.api.request("PATCH", path, token=self.admin, json=body)  # terminó
        self.orders = orders

    def run_order(self, order: Order, number: int, total: int) -> None:
        token = self.as_customer(order.customer)
        name, phone = CUSTOMERS[order.customer][0], CUSTOMERS[order.customer][1]
        for sku, quantity in order.lines.items():
            body = {"product_id": self.product_ids[sku], "quantity": quantity}
            self.api.request("POST", "/api/v1/cart/items", token=token, json=body)
        delivery: dict[str, Any] = {
            "delivery_method": order.method, "recipient_name": name, "phone": phone
        }  # fmt: skip
        if order.method == "shipping":
            district, address, reference = self.rng.choice(ADDRESSES)
            delivery |= {
                "department": "Lima", "province": "Lima", "district": district,
                "address_line": address,
            }  # fmt: skip
            if reference:
                delivery["reference"] = reference
        headers = {"Idempotency-Key": str(uuid.uuid4())}
        made = self.api.request(
            "POST", "/api/v1/orders", token=token, json={"delivery": delivery}, headers=headers
        )  # fmt: skip
        order.id = made["id"]
        pay = f"/api/v1/payments/orders/{order.id}/attempts"
        cards = list(order.rejects)
        if order.consumes:
            cards.append(self.rng.choice(APPROVED_CARDS))
        for card in cards:
            headers = {"Idempotency-Key": str(uuid.uuid4())}
            attempt = self.api.request(
                "POST", pay, token=token, json={"card_last4": card}, headers=headers
            )  # fmt: skip
            wanted = "rejected" if card in REJECTED_CARDS else "approved"
            if attempt["status"] != wanted:
                raise SeedError(
                    f"El pago simulado con la tarjeta de prueba terminó {attempt['status']}."
                )
        if order.final == "cancel_customer":
            self.api.request("POST", f"/api/v1/orders/{order.id}/cancel", token=token)
        self.transitions(order)
        self.stats["Pedidos creados"] += 1
        self.stats[f"  pedidos {order.final}"] += 1
        say(f"      pedido {number}/{total}: {order.final}")

    def transitions(self, order: Order) -> None:
        chain = {
            "delivered": ["en_preparacion", "enviado" if order.method == "shipping" else "listo_para_recojo", "entregado"],
            "shipped": ["en_preparacion", "enviado"],
            "ready": ["en_preparacion", "listo_para_recojo"],
            "preparing": ["en_preparacion"],
            "cancel_paid": ["cancelado"],
            "cancel_prep": ["en_preparacion", "cancelado"],
        }.get(order.final, [])  # fmt: skip
        notes = {
            "cancel_paid": "Cancelado a pedido del cliente antes de la preparación. Reembolso simulado total.",
            "cancel_prep": "Cancelado a pedido del cliente: encontró otra pieza. Reembolso simulado total.",
        }
        for status in chain:
            body: dict[str, Any] = {"to": status}
            if status == "enviado":
                body["carrier"] = self.rng.choice(CARRIERS)
                body["tracking_code"] = f"VM{self.rng.randint(10_000_000, 99_999_999)}"
            if status == "cancelado":
                body["note"] = notes[order.final]
            path = f"/api/v1/orders/admin/{order.id}/transitions"
            self.api.request("POST", path, token=self.admin, json=body)

    # 6. Listas de deseos -------------------------------------------------------------------
    def wishlists(self) -> None:
        say("[5/10] Listas de deseos")
        skus = list(self.product_ids)
        for index in range(8):
            token = self.as_customer(index)
            if self.api.request("GET", "/api/v1/wishlist", token=token)["items"]:
                self.count("Listas de deseos", False)
                continue
            for sku in self.rng.sample(skus, self.rng.randint(2, 4)):
                body = {"product_id": self.product_ids[sku]}
                self.api.request("POST", "/api/v1/wishlist/items", token=token, json=body)
            self.count("Listas de deseos", True)

    # 6b. Invitados, carritos y asistente (T-237) --------------------------------------------
    def put_in_cart(self, token: str, skus: tuple[str, ...]) -> bool:
        if self.api.request("GET", "/api/v1/cart", token=token)["items"]:
            return False
        for sku in skus:
            body = {"product_id": self.product_ids[sku], "quantity": 1}
            self.api.request("POST", "/api/v1/cart/items", token=token, json=body)
        return True

    def guests(self) -> None:
        say("[6/10] Invitados: deseos y carrito")
        skus = [s for s in self.product_ids if s in STOCK]  # solo piezas con stock propio
        for number, email in enumerate(GUEST_EMAILS):
            token = self.api.token(email)
            if self.api.request("GET", "/api/v1/wishlist", token=token)["items"]:
                self.count("Deseos de invitados", False)
            else:
                for sku in self.rng.sample(skus, self.rng.randint(2, 3)):
                    body = {"product_id": self.product_ids[sku]}
                    self.api.request("POST", "/api/v1/wishlist/items", token=token, json=body)
                self.count("Deseos de invitados", True)
            added = self.put_in_cart(token, (GUEST_CART_SKUS[number],))
            self.count("Carritos de invitados", added)

    def carts(self) -> None:
        say("[7/10] Carritos de clientes")
        for index, skus in CART_CUSTOMERS.items():
            self.count("Carritos de clientes", self.put_in_cart(self.as_customer(index), skus))

    def assistant(self) -> None:
        say("[8/10] Conversaciones del asistente (llamadas reales al proveedor)")
        base = "/api/v1/assistant"
        for index, (mode, messages) in CONVERSATIONS.items():
            token = self.as_customer(index)
            state = self.api.request("GET", f"{base}/state", token=token)
            if state["has_conversation"] or not state["enabled"]:
                self.count("Conversaciones del asistente", False)
                continue
            version = state["notice"]["current_version"]
            self.api.request("POST", f"{base}/notice", token=token, json={"version": version})
            for text in messages:
                body = {"mode": mode, "message": text}
                try:
                    reply = self.api.request(
                        "POST", f"{base}/messages", token=token, json=body, timeout=120.0
                    )
                except SeedError as exc:  # p. ej. 429: se avisa y se sigue, sin reintentar
                    say(f"      AVISO: cliente {index + 1}: {exc}")
                    break
                self.stats["Mensajes al asistente"] += 1
                if reply["degraded"]:
                    why = reply["degraded_reason"]
                    say(f"      AVISO: cliente {index + 1}: respuesta degradada ({why})")
                    break
            self.count("Conversaciones del asistente", True)

    # 7. Historia en el tiempo --------------------------------------------------------------
    def backdate(self) -> None:
        """Solo para la instancia de demostración: ver el docstring del módulo."""
        say("[9/10] Retrofecha de la historia (solo demostración)")
        orders = self.orders
        expired = next((o for o in orders if o.final == "expired"), None)
        if not orders or expired is None:
            say("      nada que retrofechar (los pedidos ya existían)")
            return
        # El pedido que debe constar como expirado: su plazo vence ya y el sistema lo materializa.
        self.db.run(
            "begin;"
            f"update app.orders set created_at = now() - interval '2 hours', "
            f"expires_at = now() - interval '90 minutes' where id = '{uuid.UUID(expired.id or '')}';"
            f"update app.stock_reservations set expires_at = now() - interval '90 minutes' "
            f"where order_id = '{uuid.UUID(expired.id or '')}';"
            "commit;"
        )
        path = "/api/v1/orders/admin?status=expirado&page_size=5"
        self.api.request("GET", path, token=self.admin)  # la lectura materializa los vencidos
        detail = self.api.request("GET", f"/api/v1/orders/admin/{expired.id}", token=self.admin)
        if detail["status"] != "expirado":
            raise SeedError(f"El pedido vencido quedó {detail['status']} en lugar de expirado.")

        def ts(value: datetime | None) -> str:
            return "null" if value is None else f"'{iso(value)}'::timestamptz"

        rows = ",\n".join(
            "("
            + f"'{uuid.UUID(o.id or '')}'::uuid, "
            + ", ".join(ts(o.times[k]) for k in ("created", "paid", "prep", "ship", "done", "end"))
            + ")"
            for o in orders
            if o.closed
        )
        self.db.run(_BACKDATE_SQL.replace("__ROWS__", rows))
        self.stats["Pedidos retrofechados"] += sum(o.closed for o in orders)

    # Resumen -------------------------------------------------------------------------------
    def summary(self) -> None:
        say("[10/10] Resumen")
        token = self.admin
        statuses = Counter[str]()
        for status in (
            "pendiente_pago", "pagado", "en_preparacion", "enviado", "listo_para_recojo",
            "entregado", "cancelado", "expirado",
        ):  # fmt: skip
            path = f"/api/v1/orders/admin?status={status}&page_size=1"
            statuses[status] = self.api.request("GET", path, token=token)["total"]
        stock = Counter[str]()
        page = 1
        while True:
            path = f"/api/v1/inventory/admin/stock?page={page}&page_size=48"
            data = self.api.request("GET", path, token=token)
            stock.update(i["status"] for i in data["items"] if i["product_status"] == "published")
            if page * 48 >= data["total"]:
                break
            page += 1
        for line, n in sorted(self.stats.items()):
            say(f"  {line}: {n}")
        say("  Pedidos por estado: " + ", ".join(f"{k}={v}" for k, v in statuses.items() if v))
        say("  Disponibilidad: " + ", ".join(f"{k}={v}" for k, v in sorted(stock.items())))
        if stock["low_stock"] != 3 or stock["out_of_stock"] != 1:
            say("  AVISO: se esperaban 3 productos con stock bajo y 1 agotado.")
        say(f"  Credenciales: {self.credentials} (no se imprimen)")


CUSTOMER_EMAILS = [email_of(c[0]) for c in CUSTOMERS]

# Retrofecha (ver el docstring). Solo toca filas de pedidos cerrados de esta carga, los
# movimientos manuales recién creados y el alta de productos y perfiles; nunca app.audit_log.
_BACKDATE_SQL = """
begin;
create temp table shift (
  order_id uuid, t_created timestamptz, t_paid timestamptz, t_prep timestamptz,
  t_ship timestamptz, t_done timestamptz, t_end timestamptz
) on commit drop;
insert into shift values
__ROWS__;
update app.orders o set
  estimated_delivery_on = o.estimated_delivery_on
    + ((s.t_created at time zone 'America/Lima')::date - (o.created_at at time zone 'America/Lima')::date),
  created_at = s.t_created, expires_at = s.t_created + interval '30 minutes',
  paid_at = case when o.paid_at is null then null else s.t_paid end,
  refunded_at = case when o.refunded_at is null then null else s.t_end end,
  updated_at = coalesce(s.t_end, s.t_done, s.t_ship, s.t_prep, s.t_paid, s.t_created)
from shift s where o.id = s.order_id;
update app.order_status_history h set created_at = case h.to_status
  when 'pendiente_pago' then s.t_created when 'pagado' then s.t_paid
  when 'en_preparacion' then s.t_prep when 'enviado' then s.t_ship
  when 'listo_para_recojo' then s.t_ship when 'entregado' then s.t_done else s.t_end end
from shift s where h.order_id = s.order_id;
update app.deliveries d set shipped_at = s.t_ship
from shift s where d.order_id = s.order_id and d.shipped_at is not null;
update app.payment_attempts p set created_at = s.t_paid
from shift s where p.order_id = s.order_id and p.status = 'approved';
update app.payment_attempts p set created_at = s.t_created + r.n * interval '3 minutes'
from shift s, (select id, row_number() over (partition by order_id order by created_at, id) n
               from app.payment_attempts where status = 'rejected') r
where p.order_id = s.order_id and p.id = r.id;
update app.stock_reservations r set created_at = s.t_created,
  expires_at = s.t_created + interval '30 minutes'
from shift s where r.order_id = s.order_id;
update app.stock_movements m set created_at = s.t_paid
from shift s where m.order_id = s.order_id;
update app.stock_movements m set created_at = now() - interval '62 days' + q.n * interval '7 minutes'
from (select id, row_number() over (order by id) n from app.stock_movements
      where order_id is null and created_at > now() - interval '6 hours') q
where m.id = q.id;
update app.products set created_at = created_at - interval '64 days',
  updated_at = updated_at - interval '64 days', published_at = published_at - interval '64 days'
where created_at > now() - interval '6 hours';
update app.profiles set created_at = created_at - interval '64 days',
  updated_at = updated_at - interval '64 days',
  privacy_accepted_at = privacy_accepted_at - interval '64 days'
where created_at > now() - interval '6 hours';
commit;
"""


# --- Programa principal ----------------------------------------------------------------------


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Carga de demostración de Valmont (T-232b).")
    p.add_argument("--base-url", default="https://localhost:18443")
    p.add_argument("--credentials-out", type=Path, required=True)
    p.add_argument("--ca-bundle", help="CA de Caddy (obligatoria si el host no es localhost)")
    p.add_argument("--catalog", type=Path, default=HERE / "catalog.json")
    p.add_argument("--deploy-dir", type=Path, default=ROOT / "deploy")
    p.add_argument("--compose-project", default="valmont-demo")
    return p.parse_args()


def check_images(catalog: dict[str, Any], base: Path) -> None:
    missing = [
        rel for p in catalog["products"] for rel in p["images"] if not (base / rel).is_file()
    ]
    if missing:
        sample = ", ".join(missing[:5])
        raise SeedError(f"Faltan {len(missing)} imágenes en {base} (p. ej. {sample}).")


def warn_if_unignored(path: Path) -> None:
    try:
        rel = path.resolve().relative_to(ROOT)
    except ValueError:
        return
    ignored = subprocess.run(["git", "check-ignore", "-q", str(rel)], cwd=ROOT, check=False)
    if ignored.returncode == 1:
        say(
            f"AVISO: {path} está dentro del repositorio y no está ignorada por git: no la versiones."
        )


def privacy_version() -> str:
    site = ROOT / "frontend" / "src" / "lib" / "site.ts"
    match = (
        re.search(r"PRIVACY_VERSION\s*=\s*'([^']+)'", site.read_text(encoding="utf-8"))
        if site.is_file()
        else None
    )
    return match.group(1) if match else "2026-11"


def main() -> int:
    args = parse_args()
    host = urlparse(args.base_url).hostname or ""
    if urlparse(args.base_url).scheme == "https":
        if args.ca_bundle:
            verify: bool | str = args.ca_bundle
        elif host in LOCAL_HOSTS:
            verify = False  # CA interna de Caddy, solo para localhost
        else:
            raise SeedError("Para un host que no es localhost, indica --ca-bundle.")
    else:
        verify = True
    catalog = json.loads(args.catalog.read_text(encoding="utf-8"))
    check_images(catalog, args.catalog.parent)
    keys = read_env(args.deploy_dir / ".env", {"ANON_KEY", "SERVICE_ROLE_KEY"})
    warn_if_unignored(args.credentials_out)
    db = Db(args.deploy_dir, args.compose_project)
    seed = Seed(
        Api(args.base_url.rstrip("/"), verify, keys["ANON_KEY"], keys["SERVICE_ROLE_KEY"]),
        db, catalog, privacy_version(), args.credentials_out, args.base_url, now=db.now(),
    )  # fmt: skip
    seed.users()
    seed.catalog_step()
    seed.inventory()
    seed.run_orders()
    seed.wishlists()
    seed.guests()
    seed.carts()
    seed.assistant()
    seed.backdate()
    seed.summary()
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except SeedError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
