"""Ayudas de las pruebas de T-182 (herramientas de lectura, tarjetas, degradado, guía de cuidado).

Datos ficticios. Las pruebas de integración montan un «comercio» pequeño con los repositorios de
catalog (como los datos de `tests/catalog`), inventario y pedidos por SQL, y ejecutan el código del
asistente contra las fábricas `build_*` reales. La sesión del ejecutor es una `Session` nueva sobre
la conexión de la prueba (SAVEPOINT), así ve lo sembrado y todo se deshace al terminar.
"""

import json
import re
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import event, text
from sqlalchemy.orm import Session

from tests.catalog.catalog_helpers import make_category, make_image, make_product
from valmont.modules.assistant.adapters.tools import Builders, ReadToolExecutor
from valmont.modules.assistant.application import CareSection, CareTopic
from valmont.modules.assistant.domain import AssistantContext, Mode, ToolResult
from valmont.modules.catalog.adapters.persistence import (
    SqlAttributeRepository,
    SqlCategoryRepository,
    SqlProductRepository,
)
from valmont.modules.catalog.adapters.wiring import (
    build_attribute_repository,
    build_category_repository,
    build_product_repository,
)
from valmont.modules.catalog.domain import (
    AttributeKind,
    AttributeValue,
    Category,
    OrderPolicy,
    Product,
)
from valmont.modules.orders.adapters.wiring import build_get_my_order, build_list_my_orders
from valmont.modules.wishlist.adapters.wiring import build_get_wishlist

NOW = datetime(2026, 11, 28, 15, 0, tzinfo=UTC)
UUID_RE = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
STOCK, MADE = OrderPolicy.STOCK, OrderPolicy.MADE_TO_ORDER
LEAD = 21

AUTOMATIC = AttributeValue("ast-automatico", "Automático (asistente)", position=1)
QUARTZ = AttributeValue("ast-cuarzo", "Cuarzo (asistente)", position=2)
OLD_MOVEMENT = AttributeValue("ast-descontinuado", "Descontinuado (asistente)", is_active=False)
STEEL = AttributeValue("ast-acero", "Acero (asistente)", position=1)
GOLD = AttributeValue("ast-oro", "Oro (asistente)", position=2)
OLD_MATERIAL = AttributeValue("ast-bronce", "Bronce (asistente)", is_active=False)


# --- Sesiones y SQL observados ----------------------------------------------------------------
class SessionProbe:
    """`session_factory` del ejecutor: cada `with` abre una Session nueva y anota su ciclo."""

    def __init__(self, session: Session) -> None:
        self._bind = session.get_bind()
        self.opened = 0
        self.closed = 0
        self.live = 0
        self.max_live = 0
        self.sessions: list[Session] = []

    @contextmanager
    def __call__(self) -> Iterator[Session]:
        self.opened += 1
        self.live += 1
        self.max_live = max(self.max_live, self.live)
        try:
            with Session(bind=self._bind, join_transaction_mode="create_savepoint") as session:
                self.sessions.append(session)
                yield session
        finally:
            self.live -= 1
            self.closed += 1


@dataclass
class Sql:
    """Sentencias que llegaron a la BD mientras estuvo activo `watching(...)`."""

    statements: list[str] = field(default_factory=list)

    @property
    def writes(self) -> list[str]:
        return [s for s in self.statements if re.match(r"\s*(INSERT|UPDATE|DELETE)\b", s, re.I)]


@contextmanager
def watching(session: Session) -> Iterator[Sql]:
    connection = session.get_bind()
    seen = Sql()

    def capture(*args: Any) -> None:
        seen.statements.append(args[2])

    event.listen(connection, "before_cursor_execute", capture)
    try:
        yield seen
    finally:
        event.remove(connection, "before_cursor_execute", capture)


# --- Cuidado de prueba y constructores --------------------------------------------------------
class StubCare:
    """`CareGuide` en memoria para las pruebas que no son de la guía."""

    def __init__(self, sections: Mapping[str, tuple[str, str]] | None = None) -> None:
        self.sections = dict(sections or {})
        self.available = bool(self.sections)

    def topics(self) -> tuple[CareTopic, ...]:
        return tuple(CareTopic(k, t) for k, (t, _) in self.sections.items())

    def section(self, key: str) -> CareSection | None:
        found = self.sections.get(key)
        return CareSection(key, found[0], found[1]) if found else None

    def source(self) -> tuple[str, str] | None:
        return ("1", "2026-11-01") if self.available else None


def real_builders() -> Builders:
    return Builders(
        product_repository=build_product_repository,
        category_repository=build_category_repository,
        attribute_repository=build_attribute_repository,
        list_my_orders=build_list_my_orders,
        get_my_order=build_get_my_order,
        get_wishlist=build_get_wishlist,
    )


def executor_for(session: Session, care: Any = None) -> tuple[ReadToolExecutor, SessionProbe]:
    probe = SessionProbe(session)
    return ReadToolExecutor(probe, real_builders(), care or StubCare()), probe


def context(
    user_id: UUID, mode: Mode = Mode.PRODUCT, product_slug: str | None = None
) -> AssistantContext:
    return AssistantContext(user_id, mode, NOW.date(), product_slug)


# --- Lectura de resultados --------------------------------------------------------------------
def dump(result: ToolResult) -> str:
    """Todo lo que el modelo vería del resultado, como texto."""
    return json.dumps(result.content, ensure_ascii=False, default=str)


def size(result: ToolResult) -> int:
    return len(dump(result).encode("utf-8"))


def listing(result: ToolResult, *keys: str) -> list[dict[str, Any]]:
    """La lista de elementos del resultado. La SPEC no fija el nombre del contenedor: se prueba
    con `keys` y, si no, con la única lista de objetos que traiga el resultado."""
    content = result.content
    for key in keys:
        if isinstance(content.get(key), list):
            return list(content[key])
    lists = [
        v for v in content.values() if isinstance(v, list) and all(isinstance(i, dict) for i in v)
    ]
    assert len(lists) == 1, f"no hay una única lista de elementos en {sorted(content)}"
    return list(lists[0])


def product_fields(result: ToolResult) -> Mapping[str, Any]:
    """Campos de un producto: planos o bajo `product` (T-181 admite ambas formas)."""
    inner = result.content.get("product")
    return inner if isinstance(inner, Mapping) else result.content


def order_fields(result: ToolResult) -> Mapping[str, Any]:
    inner = result.content.get("order")
    return inner if isinstance(inner, Mapping) else result.content


def all_keys(value: object) -> set[str]:
    """Todas las claves de un JSON, a cualquier profundidad."""
    if isinstance(value, Mapping):
        return set(value) | {k for v in value.values() for k in all_keys(v)}
    if isinstance(value, list):
        return {k for v in value for k in all_keys(v)}
    return set()


def all_strings(value: object) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, Mapping):
        return [s for v in value.values() for s in all_strings(v)]
    if isinstance(value, (list, tuple)):
        return [s for v in value for s in all_strings(v)]
    return []


# --- El comercio de prueba (catálogo) ---------------------------------------------------------
@dataclass
class Shop:
    session: Session
    cat: Category
    retired: Category
    watches: list[Product] = field(default_factory=list)


def seed_shop(session: Session) -> Shop:
    """Una categoría activa, una inactiva y los valores de atributo activos e inactivos."""
    cat = make_category("Clásicos del asistente")
    retired = make_category("Retirada del asistente", is_active=False)
    for category in (cat, retired):
        SqlCategoryRepository(session).add(category)
    attributes = SqlAttributeRepository(session)
    for kind, value in (
        (AttributeKind.MOVEMENT, AUTOMATIC),
        (AttributeKind.MOVEMENT, QUARTZ),
        (AttributeKind.MOVEMENT, OLD_MOVEMENT),
        (AttributeKind.CASE_MATERIAL, STEEL),
        (AttributeKind.CASE_MATERIAL, GOLD),
        (AttributeKind.CASE_MATERIAL, OLD_MATERIAL),
    ):
        attributes.add(kind, value)
    session.execute(text("UPDATE app.inventory_settings SET low_stock_threshold = 2"))
    session.flush()
    return Shop(session, cat, retired)


def add_watch(
    shop: Shop,
    name: str,
    *,
    price: int = 100_000,
    on_hand: int | None = 5,
    policy: OrderPolicy = STOCK,
    draft: bool = False,
    image: bool = True,
    **changes: object,
) -> Product:
    """Publicado (o borrador) con imagen y stock. `on_hand=None`: sin fila de inventario."""
    product = make_product(
        shop.cat,
        name,
        days=None if draft else 0,
        price=price,
        order_policy=policy,
        lead_time_days=None if policy is STOCK else LEAD,
        **changes,
    )
    repository = SqlProductRepository(shop.session)
    repository.add(product)
    if image:
        repository.add_image(make_image(product, 0))
    if on_hand is not None:
        shop.session.execute(
            text("INSERT INTO app.inventory_items (product_id, on_hand) VALUES (:id, :n)"),
            {"id": product.id, "n": on_hand},
        )
    shop.session.flush()
    shop.watches.append(product)
    return product
