from collections.abc import Callable, Iterator

import pytest
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from tests.assistant.persistence_helpers import wipe
from tests.conftest import _temporary_database


@pytest.fixture(scope="session")
def assistant_engine() -> Iterator[Engine]:
    """BD temporal propia, migrada a `head`: aquí sí se confirman datos (los almacenes hacen
    commit) y la purga cuenta lo de toda la BD, así que no se comparte con otras pruebas."""
    with _temporary_database("asst") as config:
        # hide_parameters: igual que `shared.db.get_engine`, los errores no llevan los valores.
        engine = create_engine(
            config.attributes["database_url"], pool_pre_ping=True, hide_parameters=True
        )
        yield engine
        engine.dispose()


@pytest.fixture
def env(assistant_engine: Engine) -> Iterator[Engine]:
    wipe(assistant_engine)
    yield assistant_engine
    wipe(assistant_engine)


@pytest.fixture
def factory(env: Engine) -> Callable[[], Session]:
    """La `session_factory` que reciben los almacenes: una sesión nueva por llamada."""
    return sessionmaker(bind=env)
