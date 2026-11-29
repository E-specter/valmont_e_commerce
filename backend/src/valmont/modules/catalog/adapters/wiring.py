"""Fábricas de los repositorios de lectura de catalog para otros módulos (modules.md §3,
excepción 9). Sin lógica: reciben una `Session` ya abierta; quien las llama decide la transacción.
"""

from sqlalchemy.orm import Session

from valmont.modules.catalog.adapters.persistence import (
    SqlAttributeRepository,
    SqlCategoryRepository,
    SqlProductRepository,
)
from valmont.modules.catalog.application import (
    AttributeRepository,
    CategoryRepository,
    ProductRepository,
)


def build_product_repository(session: Session) -> ProductRepository:
    return SqlProductRepository(session)


def build_category_repository(session: Session) -> CategoryRepository:
    return SqlCategoryRepository(session)


def build_attribute_repository(session: Session) -> AttributeRepository:
    return SqlAttributeRepository(session)
