"""Migración 0017 (T-225d, audit SPEC §13.5; CA-AUDIT-15): índices `ix_audit_log_action_occurred_at`
e `ix_audit_log_actor_id_occurred_at` (parcial). Sube, baja a 0016, deja `alembic check` limpio y no
toca los triggers de inmutabilidad ni los privilegios. Corre en la BD temporal `migration_config`
(nunca en `valmont_test`) y la deja en `head`."""

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, text

pytestmark = pytest.mark.integration

VERSION = text("SELECT version_num FROM app.alembic_version")
INDEXES = text(
    "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'app'"
    " AND tablename = 'audit_log' ORDER BY indexname"
)
NEW = ("ix_audit_log_action_occurred_at", "ix_audit_log_actor_id_occurred_at")
TRIGGERS = text(
    "SELECT tgname, tgenabled FROM pg_trigger WHERE tgrelid = 'app.audit_log'::regclass"
    " AND NOT tgisinternal ORDER BY tgname"
)
ACL = text("SELECT relacl::text FROM pg_class WHERE oid = 'app.audit_log'::regclass")


def defs(engine: Engine) -> dict[str, str]:
    with engine.connect() as connection:
        return dict(connection.execute(INDEXES).all())


def test_0017_follows_0016_and_there_is_a_single_head(migration_config: Config) -> None:
    scripts = ScriptDirectory.from_config(migration_config)

    revision = scripts.get_revision("0017")

    assert revision is not None and revision.down_revision == "0016"
    assert len(scripts.get_heads()) == 1


def test_upgrade_creates_the_action_index_and_the_partial_actor_index(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")

    found = defs(migration_engine)

    assert "(action, occurred_at DESC)" in found[NEW[0]] and "WHERE" not in found[NEW[0]]
    assert "(actor_id, occurred_at DESC)" in found[NEW[1]]
    assert "WHERE (actor_id IS NOT NULL)" in found[NEW[1]]
    assert not any("UNIQUE" in found[name] for name in NEW)
    assert {"ix_audit_log_occurred_at", "ix_audit_log_entity"} <= set(found)  # los existentes


def test_downgrade_to_0016_removes_only_the_two_indexes_and_upgrade_restores_them(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    at_head = defs(migration_engine)
    try:
        command.downgrade(migration_config, "0016")
        with migration_engine.connect() as connection:
            assert connection.scalars(VERSION).all() == ["0016"]
        assert defs(migration_engine) == {k: v for k, v in at_head.items() if k not in NEW}
    finally:
        command.upgrade(migration_config, "head")
    assert defs(migration_engine) == at_head


def test_the_immutability_triggers_and_privileges_do_not_change(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        triggers, acl = connection.execute(TRIGGERS).all(), connection.scalar(ACL)
    try:
        command.downgrade(migration_config, "0016")
        with migration_engine.connect() as connection:
            assert connection.execute(TRIGGERS).all() == triggers
            assert connection.scalar(ACL) == acl
    finally:
        command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        assert connection.execute(TRIGGERS).all() == triggers
        assert connection.scalar(ACL) == acl
    assert triggers  # hay triggers que proteger


def test_alembic_check_is_clean_at_head(migration_config: Config) -> None:
    command.upgrade(migration_config, "head")

    command.check(migration_config)  # lanza CommandError si el modelo declara otros índices


def test_the_partial_index_is_what_the_actor_filter_uses(
    migration_config: Config, migration_engine: Engine
) -> None:
    command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        connection.execute(text("SET enable_seqscan = off"))
        plan = "\n".join(
            row[0]
            for row in connection.execute(
                text(
                    "EXPLAIN SELECT id FROM app.audit_log"
                    " WHERE actor_id = '3f1c0000-0000-4000-8000-000000000001'"
                    " ORDER BY occurred_at DESC LIMIT 20"
                )
            )
        )

    assert "ix_audit_log_actor_id_occurred_at" in plan
