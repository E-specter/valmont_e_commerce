"""BD propia de las pruebas de integración de reports (T-162): los agregados cuentan todas las
filas de un rango, así que no comparten BD con las pruebas que confirman datos. Cada prueba
trabaja en una transacción que se revierte; la BD temporal la crea y la borra la suite."""

from collections.abc import Iterator

import pytest
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session

from tests.conftest import _temporary_database

# Fixtures compartidas por varios módulos de pruebas (el import las registra; no son código muerto).
from tests.reports.test_http_db import db_rig  # noqa: F401
from tests.reports.test_persistence_safety import volume  # noqa: F401


@pytest.fixture(scope="session")
def reports_engine() -> Iterator[Engine]:
    with _temporary_database("rep") as config:
        engine = create_engine(config.attributes["database_url"], pool_pre_ping=True)
        yield engine
        engine.dispose()


@pytest.fixture
def rsession(reports_engine: Engine) -> Iterator[Session]:
    with reports_engine.connect() as connection:
        connection.begin()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as session:
            yield session
        connection.rollback()
