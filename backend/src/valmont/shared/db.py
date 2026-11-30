from collections.abc import Iterator
from functools import cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy import Engine, MetaData, create_engine
from sqlalchemy.exc import DBAPIError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from sqlalchemy.orm import DeclarativeBase, Session

from valmont.shared.config import get_settings

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(schema="app", naming_convention=NAMING_CONVENTION)


@cache
def get_engine() -> Engine:
    url = get_settings().database_url
    if not url:
        raise RuntimeError("Falta DATABASE_URL en el entorno (backend/.env).")
    # hide_parameters: los errores de BD (y por tanto los logs) no llevan los valores enviados.
    # connect_timeout: con la BD caída falla en 10 s, no en el tiempo límite de TCP (T-224).
    return create_engine(
        url, pool_pre_ping=True, hide_parameters=True, connect_args={"connect_timeout": 10}
    )


# SQLSTATE de conexión perdida (clase 08) o del servidor apagándose o arrancando (57P01-57P03).
_UNAVAILABLE_SQLSTATES = ("08", "57P01", "57P02", "57P03")


def is_db_unavailable(exc: BaseException) -> bool:
    """La BD no responde o cortó la conexión (503), no un fallo de la consulta (500) (T-229)."""
    if isinstance(exc, PoolTimeoutError):  # pool agotado: ninguna conexión libre a tiempo
        return True
    if not isinstance(exc, DBAPIError):
        return False
    sqlstate = getattr(exc.orig, "sqlstate", None)
    if sqlstate is None:  # error del cliente psycopg: sin respuesta del servidor
        return exc.connection_invalidated or isinstance(exc, OperationalError)
    return exc.connection_invalidated or sqlstate.startswith(_UNAVAILABLE_SQLSTATES)


def get_session() -> Iterator[Session]:
    """Una transacción por solicitud: commit si todo va bien, rollback y re-raise si no."""
    with Session(get_engine()) as session, session.begin():
        yield session


# scope="function": el commit ocurre antes de enviar la respuesta, así que si falla el
# cliente recibe 500 y nunca un 200 de algo no guardado. Úsese siempre este alias.
SessionDep = Annotated[Session, Depends(get_session, scope="function")]
