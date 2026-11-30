"""Migración 0016 (T-225a, identity SPEC §15.5; CA-IDENTITY-31): vista `app.auth_emails` e índice
`ix_profiles_created_at_user_id`. Sube, baja a 0015 sin destruir datos, aborta con un mensaje claro
si `auth.users` no tiene `email`, y `alembic check` queda limpio. Corre en la BD temporal
`migration_config` (nunca en `valmont_test`); cada prueba la deja en `head`. Los privilegios de la
vista están en `tests/test_app_role.py`."""

from collections.abc import Iterator
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError

pytestmark = pytest.mark.integration

VERSION = text("SELECT version_num FROM app.alembic_version")
HAS_VIEW = text(
    "SELECT count(*) FROM pg_views WHERE schemaname = 'app' AND viewname = 'auth_emails'"
)
INDEX_DEF = text(
    "SELECT indexdef FROM pg_indexes WHERE schemaname = 'app' AND tablename = 'profiles'"
    " AND indexname = 'ix_profiles_created_at_user_id'"
)


def one(engine: Engine, query: object, **params: object) -> object:
    with engine.connect() as connection:
        return connection.scalar(query, params)  # type: ignore[arg-type]


def seed(engine: Engine, email: str | None) -> UUID:
    user = uuid4()
    with engine.begin() as connection:
        connection.execute(
            text("INSERT INTO auth.users (id, email) VALUES (:u, :e)"), {"u": user, "e": email}
        )
        connection.execute(text("INSERT INTO app.profiles (user_id) VALUES (:u)"), {"u": user})
    return user


def remove(engine: Engine, user: UUID) -> None:
    with engine.begin() as connection:  # la FK con CASCADE se lleva el perfil
        connection.execute(text("DELETE FROM auth.users WHERE id = :u"), {"u": user})


@pytest.fixture
def at_0015(migration_config: Config, migration_engine: Engine) -> Iterator[Config]:
    """BD de migraciones en 0015; al terminar la deja en `head` con el stub de auth intacto."""
    command.upgrade(migration_config, "head")
    command.downgrade(migration_config, "0015")
    try:
        yield migration_config
    finally:
        with migration_engine.begin() as connection:
            connection.execute(text("ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email text"))
        command.upgrade(migration_config, "head")


def test_0016_follows_0015_and_there_is_a_single_head(migration_config: Config) -> None:
    scripts = ScriptDirectory.from_config(migration_config)

    revision = scripts.get_revision("0016")

    assert revision is not None and revision.down_revision == "0015"
    assert len(scripts.get_heads()) == 1


def test_upgrade_creates_the_view_and_the_index(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")

    assert one(migration_engine, HAS_VIEW) == 1
    definition = str(one(migration_engine, INDEX_DEF))
    assert "(created_at DESC, user_id DESC)" in definition
    assert "UNIQUE" not in definition and "WHERE" not in definition


def test_the_index_serves_the_listing_order_without_sorting(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        connection.execute(text("SET enable_seqscan = off"))
        plan = "\n".join(
            row[0]
            for row in connection.execute(
                text(
                    "EXPLAIN SELECT user_id FROM app.profiles"
                    " ORDER BY created_at DESC, user_id DESC LIMIT 20"
                )
            )
        )

    assert "ix_profiles_created_at_user_id" in plan and "Sort" not in plan


def test_the_view_reads_the_email_of_auth_users_and_null_when_there_is_none(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    with_mail, without = (
        seed(migration_engine, "Ana.T225@Example.com"),
        seed(migration_engine, None),
    )
    try:
        query = text("SELECT email FROM app.auth_emails WHERE user_id = :u")
        assert one(migration_engine, query, u=with_mail) == "Ana.T225@Example.com"
        assert one(migration_engine, query, u=without) is None
    finally:
        remove(migration_engine, with_mail)
        remove(migration_engine, without)


def test_downgrade_to_0015_removes_the_view_and_the_index_but_keeps_the_data(
    at_0015: Config, migration_engine: Engine
) -> None:
    assert one(migration_engine, VERSION) == "0015"
    assert one(migration_engine, HAS_VIEW) == 0
    assert one(migration_engine, INDEX_DEF) is None
    user = seed(migration_engine, "ana@example.com")  # los datos de identity siguen ahí
    try:
        command.upgrade(at_0015, "head")  # y subir otra vez crea ambos
        assert one(migration_engine, HAS_VIEW) == 1 and one(migration_engine, INDEX_DEF)
        assert (
            one(
                migration_engine,
                text("SELECT count(*) FROM app.profiles WHERE user_id = :u"),
                u=user,
            )
            == 1
        )
    finally:
        remove(migration_engine, user)


def test_downgrade_never_touches_auth(migration_config: Config, migration_engine: Engine) -> None:
    command.upgrade(migration_config, "head")
    user = seed(migration_engine, "ana@example.com")
    try:
        command.downgrade(migration_config, "0015")
        assert one(migration_engine, text("SELECT email FROM auth.users WHERE id = :u"), u=user)
        columns = one(
            migration_engine,
            text(
                "SELECT count(*) FROM information_schema.columns"
                " WHERE table_schema = 'auth' AND table_name = 'users'"
            ),
        )
        assert columns == 2  # el stub: id y email; la migración no crea nada en auth
    finally:
        command.upgrade(migration_config, "head")
        remove(migration_engine, user)


def test_without_the_email_column_the_upgrade_aborts_with_a_clear_message_and_creates_nothing(
    at_0015: Config, migration_engine: Engine
) -> None:
    with migration_engine.begin() as connection:
        connection.execute(text("ALTER TABLE auth.users DROP COLUMN email"))

    with pytest.raises(DBAPIError) as error:
        command.upgrade(at_0015, "0016")

    message = str(error.value.orig)
    assert "email" in message and "auth.users" in message
    assert one(migration_engine, VERSION) == "0015"
    assert one(migration_engine, HAS_VIEW) == 0 and one(migration_engine, INDEX_DEF) is None


def test_alembic_check_is_clean_at_head(migration_config: Config) -> None:
    command.upgrade(migration_config, "head")

    command.check(migration_config)  # lanza CommandError si el modelo y la BD difieren
