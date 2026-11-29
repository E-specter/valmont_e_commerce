from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from tests.assistant.assistant_fakes import USER_A, USER_B, build_memory_service, build_rig
from tests.assistant.http_helpers import Api, InertSession, Live, ModelProbe, wiring
from tests.assistant.persistence_helpers import wipe
from tests.assistant.tools_helpers import add_watch, seed_shop
from tests.conftest import _temporary_database
from tests.identity.identity_helpers import InMemoryProfiles, use_test_auth
from valmont.main import create_app
from valmont.modules.assistant.adapters.fake_model import DeterministicFakeModel
from valmont.modules.assistant.application import ModelRequest, ModelResponse
from valmont.modules.catalog.domain import OrderPolicy
from valmont.modules.identity.adapters.http import get_profile_repository
from valmont.shared.config import get_settings
from valmont.shared.db import get_engine, get_session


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


# --- HTTP del asistente (T-185) -------------------------------------------------------------------
@dataclass(frozen=True)
class Catalog:
    """Relojes de la BD temporal (confirmados): nombre → (slug, precio en céntimos)."""

    watches: dict[str, tuple[str, int]]

    def slug(self, name: str) -> str:
        return self.watches[name][0]

    def price(self, name: str) -> int:
        return self.watches[name][1]


MERIDIANOS = tuple(f"Meridiano {n}" for n in ("Uno", "Dos", "Tres", "Cuatro", "Cinco"))
AURORA = "Aurora Dorada"
LUNA = "Luna Encargo"
AGOTADO = "Zenit Agotado"
BORRADOR = "Borrador Secreto"


@pytest.fixture(scope="session")
def catalog(assistant_engine: Engine) -> Catalog:
    """Una vez por sesión de pruebas: `wipe` solo borra cuentas y tablas del asistente."""
    with Session(assistant_engine) as session:
        shop = seed_shop(session)
        add_watch(shop, AURORA, price=1_850_000)
        for n, name in enumerate(MERIDIANOS):
            add_watch(shop, name, price=900_000 + 50_000 * n)
        add_watch(shop, LUNA, price=2_500_000, on_hand=None, policy=OrderPolicy.MADE_TO_ORDER)
        add_watch(shop, AGOTADO, price=700_000, on_hand=0)
        add_watch(shop, BORRADOR, price=800_000, draft=True)
        session.commit()
        return Catalog({p.name: (p.slug, p.price) for p in shop.watches})


def reset_runtime(*, dispose: bool) -> None:
    """Olvida lo que el proceso guarda entre pruebas: ajustes, motor e instancia del asistente."""
    module = wiring()
    close = getattr(module, "close_runtime", None)
    if callable(close):
        close()
    elif hasattr(module, "_runtime"):
        module._runtime = None
    for obj in vars(module).values():
        clear = getattr(obj, "cache_clear", None)
        if callable(clear):
            clear()
    if dispose and get_engine.cache_info().currsize:
        get_engine().dispose()
    get_settings.cache_clear()
    get_engine.cache_clear()


@pytest.fixture
def make_api(monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[..., Api]]:
    """Montaje sin BD: la API real con el caso de uso y la memoria de `assistant_fakes`."""

    def build(*steps: Any, enabled: bool = True, **rig_kwargs: Any) -> Api:
        use_test_auth(monkeypatch)
        rig = build_rig(*steps, enabled=enabled, **rig_kwargs)
        memory = build_memory_service(rig, enabled=enabled)
        profiles = InMemoryProfiles()
        for user in (USER_A, USER_B):
            profiles.add_if_absent(user)
        app = create_app()
        module = wiring()
        app.dependency_overrides[get_profile_repository] = lambda: profiles
        app.dependency_overrides[get_session] = InertSession  # sin BD: cualquier SQL falla
        app.dependency_overrides[module.get_answer_message] = lambda: rig.answer
        app.dependency_overrides[module.get_memory_service] = lambda: memory
        return Api(TestClient(app, raise_server_exceptions=False), rig, profiles, app)

    yield build


@pytest.fixture
def make_live(
    env: Engine, catalog: Catalog, monkeypatch: pytest.MonkeyPatch
) -> Iterator[Callable[..., Live]]:
    """Montaje con BD real: cableado real, BD temporal y modelo según `ASSISTANT_PROVIDER`.

    Los límites por defecto son holgados para que una prueba pueda enviar muchos mensajes; las
    pruebas de 429 los bajan. `context=True` abre la app como contexto (ejecuta el `lifespan`)."""
    opened: list[TestClient] = []
    contexts: list[TestClient] = []

    def build(*, provider: str = "fake", context: bool = False, **settings: str) -> Live:
        reset_runtime(dispose=True)
        values = {
            "DATABASE_URL": env.url.render_as_string(hide_password=False),
            "ASSISTANT_PROVIDER": provider,
            "OPENROUTER_API_KEY": "",
            "ASSISTANT_USER_PER_MIN": "1000",
            "ASSISTANT_USER_PER_DAY": "100000",
            "ASSISTANT_GLOBAL_PER_MIN": "100000",
            "ENVIRONMENT": "test",
        } | settings
        for name, value in values.items():
            monkeypatch.setenv(name, value)
        get_settings.cache_clear()
        use_test_auth(monkeypatch)
        profiles = InMemoryProfiles()
        app = create_app()
        app.dependency_overrides[get_profile_repository] = lambda: profiles
        client = TestClient(app, raise_server_exceptions=False)
        if context:
            client.__enter__()
            contexts.append(client)
        opened.append(client)
        return Live(client, env, profiles, app)

    yield build
    for client in reversed(contexts):
        client.__exit__(None, None, None)
    for client in opened:
        client.close()
    with (
        env.begin() as connection
    ):  # los pedidos de prueba dependen de los perfiles que borra `env`
        connection.execute(text("DELETE FROM app.orders"))
    reset_runtime(dispose=True)


@pytest.fixture
def fake_model(monkeypatch: pytest.MonkeyPatch) -> ModelProbe:
    """Envuelve el modelo simulado real: anota cada solicitud y deja que la prueba la intercepte.

    Con `probe.script` la prueba sustituye la respuesta; si lanza, el modelo falla."""
    probe = ModelProbe()
    original = DeterministicFakeModel.complete

    def complete(self: DeterministicFakeModel, request: ModelRequest) -> ModelResponse:
        probe.requests.append(request)
        if probe.before is not None:
            probe.before(request)
        if probe.script is not None:
            return probe.script(request)
        return original(self, request)

    monkeypatch.setattr(DeterministicFakeModel, "complete", complete)
    return probe
