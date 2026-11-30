"""Proveedores para otros módulos (modules.md §3, excepción 7): `EnsureAdult` (orders) y
`ActorDirectory` (audit). Sin lógica: usa la sesión
de la solicitud (misma transacción). No importa `identity.adapters.http`.
"""

from valmont.modules.identity.adapters.persistence import (
    SqlActorDirectory,
    SqlCustomerDirectory,
    SqlProfileRepository,
)
from valmont.modules.identity.application import (
    ActorDirectory,
    CustomerDirectory,
    EnsureAdult,
)
from valmont.shared.db import SessionDep


def get_ensure_adult(session: SessionDep) -> EnsureAdult:
    return EnsureAdult(SqlProfileRepository(session))


def get_customer_directory(session: SessionDep) -> CustomerDirectory:
    return SqlCustomerDirectory(session)


def get_actor_directory(session: SessionDep) -> ActorDirectory:
    return SqlActorDirectory(session)
