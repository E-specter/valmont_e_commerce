"""Migración 0015 (T-195, SPEC assistant §6): cuatro tablas de la memoria del asistente.

CA-ASSISTANT-43: sube y baja, tablas/CHECK/índices/FK exactos, sin extensiones, una sola cabeza.
CA-ASSISTANT-44: borrar el perfil borra por cascada gustos, chat y evidencia del aviso.
Los privilegios de `valmont_app` están en `tests/test_app_role.py` (mapa y comportamiento).

Los CHECK se prueban con `db_session` (rollback al final); la subida y bajada, con la BD
`migration_config`, que las pruebas pueden bajar y subir."""

from collections.abc import Mapping
from pathlib import Path
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.cart.cart_helpers import add_profile
from tests.test_app_role import TABLE_PRIVILEGES, privileges

pytestmark = pytest.mark.integration

MIGRATIONS = Path(__file__).resolve().parents[2] / "migrations" / "versions"
TABLES = (
    "assistant_tastes",
    "assistant_conversations",
    "assistant_notice_acceptances",
    "assistant_usage_daily",
)
CHECK_VIOLATION = "23514"
NOT_NULL_VIOLATION = "23502"
FK_VIOLATION = "23503"
UNIQUE_VIOLATION = "23505"
T0 = "TIMESTAMPTZ '2026-01-01 00:00:00+00'"  # updated_at fijo: los plazos son deterministas

# nombre de columna -> (tipo, admite NULL, tiene DEFAULT), SPEC §6.1 a §6.4
COLUMNS: dict[str, dict[str, tuple[str, bool, bool]]] = {
    "assistant_tastes": {
        "user_id": ("uuid", False, False),
        "key": ("text", False, False),
        "value": ("jsonb", True, False),
        "status": ("text", False, False),
        "evidence": ("text", True, False),
        "created_at": ("timestamptz", False, True),
        "updated_at": ("timestamptz", False, True),
        "expires_at": ("timestamptz", True, False),
    },
    "assistant_conversations": {
        "user_id": ("uuid", False, False),
        "mode": ("text", False, False),
        "product_slug": ("text", True, False),
        "messages": ("jsonb", False, False),
        "created_at": ("timestamptz", False, True),
        "updated_at": ("timestamptz", False, True),
        "expires_at": ("timestamptz", False, False),
    },
    "assistant_notice_acceptances": {
        "user_id": ("uuid", False, False),
        "version": ("text", False, False),
        "accepted_at": ("timestamptz", False, True),
    },
    "assistant_usage_daily": {
        "day": ("date", False, False),
        "cost_usd_micros": ("int8", False, True),
        "calls": ("int4", False, True),
        "degraded_calls": ("int4", False, True),
        "out_of_scope_calls": ("int4", False, True),
        "updated_at": ("timestamptz", False, True),
    },
}
PRIMARY_KEYS = {
    "assistant_tastes": ("pk_assistant_tastes", ["user_id", "key"]),
    "assistant_conversations": ("pk_assistant_conversations", ["user_id"]),
    "assistant_notice_acceptances": ("pk_assistant_notice_acceptances", ["user_id", "version"]),
    "assistant_usage_daily": ("pk_assistant_usage_daily", ["day"]),
}
INDEXES = {
    "assistant_tastes": {"pk_assistant_tastes", "ix_assistant_tastes_expires"},
    "assistant_conversations": {"pk_assistant_conversations", "ix_assistant_conversations_expires"},
    "assistant_notice_acceptances": {"pk_assistant_notice_acceptances"},
    "assistant_usage_daily": {"pk_assistant_usage_daily"},
}

COLUMNS_QUERY = text(
    "SELECT column_name, udt_name, is_nullable = 'YES', column_default IS NOT NULL"
    " FROM information_schema.columns WHERE table_schema = 'app' AND table_name = :t"
)
PK_QUERY = text(
    "SELECT c.conname, array_agg(a.attname ORDER BY k.ord)"
    " FROM pg_constraint AS c"
    " CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)"
    " JOIN pg_attribute AS a ON a.attrelid = c.conrelid AND a.attnum = k.attnum"
    " WHERE c.contype = 'p' AND c.conrelid = to_regclass(:t) GROUP BY c.conname"
)
FK_QUERY = text(
    "SELECT t.relname, c.conname, c.confdeltype, pg_get_constraintdef(c.oid)"
    " FROM pg_constraint AS c JOIN pg_class AS t ON t.oid = c.conrelid"
    " WHERE c.contype = 'f' AND t.relnamespace = 'app'::regnamespace"
    " AND t.relname LIKE 'assistant\\_%' ORDER BY 1"
)
INDEX_QUERY = text(
    "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'app' AND tablename = :t"
)
EXTENSIONS = text("SELECT array_agg(extname ORDER BY extname) FROM pg_extension")
VERSION = text("SELECT version_num FROM app.alembic_version")
# Lo que crean las migraciones posteriores (0016 y 0017, T-225) también desaparece al bajar a 0014:
# no es "lo demás" que la 0015 debe dejar intacto, así que se excluye de la comparación.
LATER_RELATIONS = (
    "auth_emails",
    "ix_profiles_created_at_user_id",
    "ix_audit_log_action_occurred_at",
    "ix_audit_log_actor_id_occurred_at",
)
OTHER_RELATIONS = text(
    "SELECT array_agg(relname || ':' || relkind::text ORDER BY relname) FROM pg_class"
    " WHERE relnamespace = 'app'::regnamespace AND relname NOT LIKE 'assistant\\_%'"
    " AND relname NOT LIKE '%\\_assistant\\_%'"
    f" AND relname NOT IN {LATER_RELATIONS!r}"
)
OTHER_CONSTRAINTS = text(
    "SELECT array_agg(conname ORDER BY conname) FROM pg_constraint"
    " WHERE connamespace = 'app'::regnamespace AND conname NOT LIKE '%assistant%'"
)
EXISTING_TABLES = text(
    "SELECT array_agg(relname ORDER BY relname) FROM pg_class WHERE relkind = 'r'"
    " AND relnamespace = 'app'::regnamespace AND relname LIKE 'assistant\\_%'"
)


# --- helpers ---------------------------------------------------------------------------------


def insert(session: Session, table: str, params: Mapping[str, object] | None = None, **cols: str):
    """INSERT con expresiones SQL fijas de la prueba (`cols`) y valores enlazados (`params`)."""
    names = ", ".join(cols)
    values = ", ".join(cols.values())
    return session.execute(
        text(f"INSERT INTO app.{table} ({names}) VALUES ({values})"), dict(params or {})
    )


def rejects(
    session: Session, table: str, sqlstate: str, params: Mapping[str, object] | None = None, **cols
) -> None:
    with pytest.raises(DBAPIError) as error, session.begin_nested():
        insert(session, table, params, **cols)
    assert error.value.orig.sqlstate == sqlstate


def accepts(session: Session, table: str, params=None, **cols) -> None:
    with session.begin_nested():
        insert(session, table, params, **cols)


def taste(user: UUID, **overrides: str) -> dict[str, str]:
    """Gusto confirmado válido; `overrides` cambia columnas (como expresiones SQL)."""
    cols = {"user_id": ":u", "key": "'style'", "value": "'\"deportivo\"'::jsonb"}
    cols |= {"status": "'confirmed'", "updated_at": T0}
    return cols | overrides


def inferred(**overrides: str) -> dict[str, str]:
    cols = taste(uuid4(), status="'inferred'", expires_at=f"{T0} + interval '30 days'")
    return cols | overrides


def conversation(**overrides: str) -> dict[str, str]:
    cols = {"user_id": ":u", "mode": "'product'", "messages": "'[]'::jsonb", "updated_at": T0}
    cols |= {"expires_at": f"{T0} + interval '1 hour'"}
    return cols | overrides


@pytest.fixture
def user(db_session: Session) -> UUID:
    return add_profile(db_session)


def count(session: Session, table: str, user: UUID) -> int:
    return session.scalar(text(f"SELECT count(*) FROM app.{table} WHERE user_id = :u"), {"u": user})


# --- CA-ASSISTANT-43: cadena, tablas, restricciones, índices -----------------------------------


def test_ca_assistant_43_0015_follows_0014_and_is_the_only_head(migration_config: Config) -> None:
    script = ScriptDirectory.from_config(migration_config)
    revision = script.get_revision("0015")

    assert revision is not None and revision.down_revision == "0014"
    heads = script.get_heads()
    assert len(heads) == 1  # una sola cabeza, sin ramas
    # El head de hoy es 0015; si llega una 0016, 0015 sigue siendo ancestro de la cabeza.
    assert "0015" in {r.revision for r in script.walk_revisions("base", heads[0])}


def test_ca_assistant_43_upgrade_to_head_creates_the_four_tables(
    alembic_config: Config, db_session: Session
) -> None:
    head = ScriptDirectory.from_config(alembic_config).get_current_head()

    assert db_session.scalars(VERSION).all() == [head]
    assert db_session.scalar(EXISTING_TABLES) == sorted(TABLES)


@pytest.mark.parametrize("table", TABLES)
def test_ca_assistant_43_each_table_has_exactly_the_columns_of_spec_6(
    db_session: Session, table: str
) -> None:
    rows = db_session.execute(COLUMNS_QUERY, {"t": table}).all()

    assert {name: (udt, nullable, default) for name, udt, nullable, default in rows} == COLUMNS[
        table
    ]


@pytest.mark.parametrize("table", TABLES)
def test_ca_assistant_43_primary_keys_have_the_conventional_name_and_columns(
    db_session: Session, table: str
) -> None:
    rows = db_session.execute(PK_QUERY, {"t": f"app.{table}"}).all()

    assert [(name, columns) for name, columns in rows] == [PRIMARY_KEYS[table]]


def test_ca_assistant_43_user_tables_cascade_from_app_profiles(db_session: Session) -> None:
    rows = db_session.execute(FK_QUERY).all()

    expected = [
        ("assistant_conversations", "fk_assistant_conversations_user_id_profiles"),
        ("assistant_notice_acceptances", "fk_assistant_notice_acceptances_user_id_profiles"),
        ("assistant_tastes", "fk_assistant_tastes_user_id_profiles"),
    ]
    assert [(table, name) for table, name, _, _ in rows] == expected  # usage_daily no tiene FK
    for _, _, delete_action, definition in rows:
        assert delete_action == "c"  # ON DELETE CASCADE
        assert "FOREIGN KEY (user_id) REFERENCES" in definition
        assert "profiles(user_id) ON DELETE CASCADE" in definition


@pytest.mark.parametrize("table", TABLES)
def test_ca_assistant_43_each_table_has_only_the_indexes_of_spec_6(
    db_session: Session, table: str
) -> None:
    rows = dict(db_session.execute(INDEX_QUERY, {"t": table}).all())

    assert set(rows) == INDEXES[table]


def test_ca_assistant_43_tastes_purge_index_is_partial_on_expires_at(db_session: Session) -> None:
    definition = dict(db_session.execute(INDEX_QUERY, {"t": "assistant_tastes"}).all())[
        "ix_assistant_tastes_expires"
    ]

    assert "ON app.assistant_tastes USING btree (expires_at)" in definition
    assert "WHERE (expires_at IS NOT NULL)" in definition
    assert "UNIQUE" not in definition


def test_ca_assistant_43_conversations_purge_index_is_plain_on_expires_at(
    db_session: Session,
) -> None:
    definition = dict(db_session.execute(INDEX_QUERY, {"t": "assistant_conversations"}).all())[
        "ix_assistant_conversations_expires"
    ]

    assert "ON app.assistant_conversations USING btree (expires_at)" in definition
    assert "WHERE" not in definition and "UNIQUE" not in definition


def test_ca_assistant_43_the_migration_creates_no_extension() -> None:
    source = (MIGRATIONS / "0015_assistant.py").read_text(encoding="utf-8").lower()

    assert "create extension" not in source
    assert "drop extension" not in source


def test_ca_assistant_43_round_trip_creates_no_extension_and_leaves_the_rest_untouched(
    migration_config: Config, migration_engine: Engine
) -> None:
    with migration_engine.connect() as connection:
        extensions = connection.scalar(EXTENSIONS)
        relations = connection.scalar(OTHER_RELATIONS)
        constraints = connection.scalar(OTHER_CONSTRAINTS)
        grants = _other_grants(connection)
        assert connection.scalar(EXISTING_TABLES) == sorted(TABLES)

    with Session(migration_engine) as session, session.begin():
        user = add_profile(session)
    try:
        command.downgrade(migration_config, "0014")
        with migration_engine.connect() as connection:
            assert connection.scalar(EXISTING_TABLES) is None  # las cuatro tablas se fueron
            assert connection.scalars(VERSION).all() == ["0014"]
            assert connection.scalar(EXTENSIONS) == extensions
            assert (
                connection.scalar(OTHER_RELATIONS) == relations
            )  # ni tablas, ni índices, ni vistas
            assert connection.scalar(OTHER_CONSTRAINTS) == constraints
            assert _other_grants(connection) == grants
            assert (
                connection.scalar(  # los perfiles no se tocan
                    text("SELECT count(*) FROM app.profiles WHERE user_id = :u"), {"u": user}
                )
                == 1
            )

        command.upgrade(migration_config, "head")  # y vuelve a subir
        with migration_engine.connect() as connection:
            assert connection.scalar(EXISTING_TABLES) == sorted(TABLES)
            assert connection.scalar(EXTENSIONS) == extensions
            assert connection.scalar(OTHER_RELATIONS) == relations
            assert connection.scalar(OTHER_CONSTRAINTS) == constraints
            assert _other_grants(connection) == grants
    finally:
        command.upgrade(migration_config, "head")
        with Session(migration_engine) as session, session.begin():
            session.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": user})


def _other_grants(connection: Connection) -> dict[str, set[str]]:
    return {
        t: g
        for t, g in privileges(connection, TABLE_PRIVILEGES).items()
        if "assistant" not in t and t not in LATER_RELATIONS
    }


def test_ca_assistant_43_going_down_to_base_leaves_no_assistant_table_and_head_brings_them_back(
    migration_config: Config, migration_engine: Engine
) -> None:
    """Bajar desde 0015 hasta base y subir a head no deja tablas del asistente colgadas."""
    try:
        command.downgrade(migration_config, "base")
        with migration_engine.connect() as connection:
            assert connection.scalar(EXISTING_TABLES) is None
    finally:
        command.upgrade(migration_config, "head")
    with migration_engine.connect() as connection:
        assert connection.scalar(EXISTING_TABLES) == sorted(TABLES)


# --- CHECK de assistant_tastes (§6.1) -----------------------------------------------------------

TASTE_KEYS = (
    "budget_min budget_max style usage materials movements case_diameter_mm_min"
    " case_diameter_mm_max"
).split()


@pytest.mark.parametrize("key", TASTE_KEYS)
def test_ca_assistant_43_tastes_accept_each_documented_key(
    db_session: Session, user: UUID, key: str
) -> None:
    accepts(db_session, "assistant_tastes", {"u": user}, **taste(user, key=f"'{key}'"))

    assert count(db_session, "assistant_tastes", user) == 1


@pytest.mark.parametrize("key", ["color", "", "Style", "budget"])
def test_ca_assistant_43_tastes_reject_an_unknown_key(
    db_session: Session, user: UUID, key: str
) -> None:
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user}, **taste(user, key=f"'{key}'")
    )


@pytest.mark.parametrize("status", ["confirmed", "inferred"])
def test_ca_assistant_43_tastes_accept_confirmed_and_inferred(
    db_session: Session, user: UUID, status: str
) -> None:
    cols = inferred() if status == "inferred" else taste(user)
    accepts(db_session, "assistant_tastes", {"u": user}, **cols)


def test_ca_assistant_43_tastes_accept_a_rejected_taste_without_value(
    db_session: Session, user: UUID
) -> None:
    accepts(
        db_session,
        "assistant_tastes",
        {"u": user},
        **taste(user, status="'rejected'", value="NULL"),
    )


@pytest.mark.parametrize("status", ["other", "", "CONFIRMED", "deleted"])
def test_ca_assistant_43_tastes_reject_an_unknown_status(
    db_session: Session, user: UUID, status: str
) -> None:
    rejects(
        db_session,
        "assistant_tastes",
        CHECK_VIOLATION,
        {"u": user},
        **taste(user, status=f"'{status}'"),
    )


def test_ca_assistant_43_tastes_reject_a_rejected_taste_that_keeps_a_value(
    db_session: Session, user: UUID
) -> None:
    rejects(
        db_session,
        "assistant_tastes",
        CHECK_VIOLATION,
        {"u": user},
        **taste(user, status="'rejected'"),
    )


@pytest.mark.parametrize("status", ["confirmed", "inferred"])
def test_ca_assistant_43_tastes_reject_a_non_rejected_taste_without_value(
    db_session: Session, user: UUID, status: str
) -> None:
    cols = inferred(value="NULL") if status == "inferred" else taste(user, value="NULL")
    rejects(db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user}, **cols)


def test_ca_assistant_43_tastes_value_is_limited_to_400_bytes_of_text(
    db_session: Session, user: UUID
) -> None:
    # value::text de un texto de n caracteres ocupa n + 2 bytes (las comillas)
    accepts(
        db_session,
        "assistant_tastes",
        {"u": user},
        **taste(user, value="to_jsonb(repeat('a', 398))"),
    )
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user},
        **taste(user, key="'usage'", value="to_jsonb(repeat('a', 399))"),
    )  # fmt: skip


def test_ca_assistant_43_tastes_value_limit_counts_bytes_not_characters(
    db_session: Session, user: UUID
) -> None:
    # 'ñ' pesa 2 bytes: 200 caracteres = 400 + 2 comillas = 402 bytes, aunque tenga 202 caracteres
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user},
        **taste(user, value="to_jsonb(repeat('ñ', 200))"),
    )  # fmt: skip


def test_ca_assistant_43_tastes_evidence_is_only_for_inferred_and_up_to_120_chars(
    db_session: Session, user: UUID
) -> None:
    accepts(db_session, "assistant_tastes", {"u": user}, **inferred(evidence="repeat('e', 120)"))
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user},
        **inferred(key="'usage'", evidence="repeat('e', 121)"),
    )  # fmt: skip
    for key, status in (("materials", "confirmed"), ("movements", "rejected")):
        cols = taste(user, key=f"'{key}'", status=f"'{status}'", evidence="'visto en el chat'")
        if status == "rejected":
            cols["value"] = "NULL"
        rejects(db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user}, **cols)


def test_ca_assistant_43_tastes_expires_at_is_set_exactly_for_inferred(
    db_session: Session, user: UUID
) -> None:
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user}, **inferred(expires_at="NULL")
    )
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user},
        **taste(user, expires_at=f"{T0} + interval '1 day'"),
    )  # fmt: skip
    rejects(
        db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user},
        **taste(user, status="'rejected'", value="NULL", expires_at=f"{T0} + interval '1 day'"),
    )  # fmt: skip


@pytest.mark.parametrize(
    ("offset", "valid"),
    [
        ("0 seconds", False),  # no posterior a updated_at
        ("-1 second", False),
        ("1 second", True),
        ("180 days", True),  # tope inclusive
        ("180 days 1 second", False),
        ("181 days", False),
    ],
)
def test_ca_assistant_43_tastes_inferred_expiry_is_within_180_days_after_updated_at(
    db_session: Session, user: UUID, offset: str, valid: bool
) -> None:
    cols = inferred(expires_at=f"{T0} + interval '{offset}'")
    if valid:
        accepts(db_session, "assistant_tastes", {"u": user}, **cols)
    else:
        rejects(db_session, "assistant_tastes", CHECK_VIOLATION, {"u": user}, **cols)


def test_ca_assistant_43_tastes_primary_key_is_user_and_key(
    db_session: Session, user: UUID
) -> None:
    accepts(db_session, "assistant_tastes", {"u": user}, **taste(user))
    accepts(db_session, "assistant_tastes", {"u": user}, **taste(user, key="'usage'"))  # otra key

    rejects(db_session, "assistant_tastes", UNIQUE_VIOLATION, {"u": user}, **taste(user))
    other = add_profile(db_session)
    accepts(db_session, "assistant_tastes", {"u": other}, **taste(other))  # otro usuario, misma key


def test_ca_assistant_43_tastes_defaults_fill_created_and_updated_at(
    db_session: Session, user: UUID
) -> None:
    insert(
        db_session,
        "assistant_tastes",
        {"u": user},
        user_id=":u",
        key="'style'",
        value="'1'::jsonb",
        status="'confirmed'",
    )

    row = db_session.execute(
        text("SELECT created_at = now(), updated_at = now() FROM app.assistant_tastes")
    ).one()
    assert row == (True, True)


def test_ca_assistant_43_tastes_reject_a_user_without_profile(db_session: Session) -> None:
    ghost = uuid4()
    rejects(db_session, "assistant_tastes", FK_VIOLATION, {"u": ghost}, **taste(ghost))


# --- CHECK de assistant_conversations (§6.2) ---------------------------------------------------


@pytest.mark.parametrize("mode", ["product", "order", "recommendations"])
def test_ca_assistant_43_conversations_accept_each_mode(
    db_session: Session, user: UUID, mode: str
) -> None:
    accepts(db_session, "assistant_conversations", {"u": user}, **conversation(mode=f"'{mode}'"))


@pytest.mark.parametrize("mode", ["chat", "", "Product", "orders"])
def test_ca_assistant_43_conversations_reject_an_unknown_mode(
    db_session: Session, user: UUID, mode: str
) -> None:
    rejects(
        db_session,
        "assistant_conversations",
        CHECK_VIOLATION,
        {"u": user},
        **conversation(mode=f"'{mode}'"),
    )


@pytest.mark.parametrize("slug", ["NULL", "'reloj-1'", "'a'", "'0-9-z'", "repeat('a', 100)"])
def test_ca_assistant_43_conversations_accept_a_valid_or_missing_product_slug(
    db_session: Session, user: UUID, slug: str
) -> None:
    accepts(db_session, "assistant_conversations", {"u": user}, **conversation(product_slug=slug))


@pytest.mark.parametrize(
    "slug",
    ["''", "'Reloj'", "'reloj uno'", "'reloj_uno'", "'reloj/uno'", "repeat('a', 101)", "'relój'"],
)
def test_ca_assistant_43_conversations_reject_a_malformed_product_slug(
    db_session: Session, user: UUID, slug: str
) -> None:
    rejects(
        db_session,
        "assistant_conversations",
        CHECK_VIOLATION,
        {"u": user},
        **conversation(product_slug=slug),
    )


@pytest.mark.parametrize(
    "messages",
    [
        "'[]'::jsonb",
        '\'[{"role":"user"}]\'::jsonb',
        "(SELECT jsonb_agg(i) FROM generate_series(1, 20) AS i)",
    ],
)
def test_ca_assistant_43_conversations_accept_an_array_of_up_to_20_messages(
    db_session: Session, user: UUID, messages: str
) -> None:
    accepts(db_session, "assistant_conversations", {"u": user}, **conversation(messages=messages))


@pytest.mark.parametrize(
    "messages",
    ["'{}'::jsonb", "'\"texto\"'::jsonb", "'null'::jsonb", "'7'::jsonb", "'{\"a\":[]}'::jsonb"],
)
def test_ca_assistant_43_conversations_reject_messages_that_are_not_an_array(
    db_session: Session, user: UUID, messages: str
) -> None:
    rejects(
        db_session,
        "assistant_conversations",
        CHECK_VIOLATION,
        {"u": user},
        **conversation(messages=messages),
    )


def test_ca_assistant_43_conversations_reject_more_than_20_messages(
    db_session: Session, user: UUID
) -> None:
    rejects(
        db_session, "assistant_conversations", CHECK_VIOLATION, {"u": user},
        **conversation(messages="(SELECT jsonb_agg(i) FROM generate_series(1, 21) AS i)"),
    )  # fmt: skip


def test_ca_assistant_43_conversations_messages_are_limited_to_65536_bytes(
    db_session: Session, user: UUID
) -> None:
    # jsonb_build_array(texto de n) en texto es ["…"]: n + 4 bytes
    accepts(
        db_session, "assistant_conversations", {"u": user},
        **conversation(messages="jsonb_build_array(repeat('a', 65532))"),
    )  # fmt: skip
    other = add_profile(db_session)
    rejects(
        db_session, "assistant_conversations", CHECK_VIOLATION, {"u": other},
        **conversation(messages="jsonb_build_array(repeat('a', 65533))"),
    )  # fmt: skip


def test_ca_assistant_43_conversations_require_messages_and_expiry(
    db_session: Session, user: UUID
) -> None:
    for column in ("messages", "expires_at", "mode"):
        cols = conversation()
        del cols[column]
        rejects(db_session, "assistant_conversations", NOT_NULL_VIOLATION, {"u": user}, **cols)


@pytest.mark.parametrize(
    ("offset", "valid"),
    [
        ("0 seconds", False),
        ("-1 hour", False),
        ("1 second", True),
        ("24 hours", True),  # tope inclusive
        ("24 hours 1 second", False),
        ("25 hours", False),
        ("7 days", False),
    ],
)
def test_ca_assistant_43_conversations_expiry_is_within_24_hours_after_updated_at(
    db_session: Session, user: UUID, offset: str, valid: bool
) -> None:
    cols = conversation(expires_at=f"{T0} + interval '{offset}'")
    if valid:
        accepts(db_session, "assistant_conversations", {"u": user}, **cols)
    else:
        rejects(db_session, "assistant_conversations", CHECK_VIOLATION, {"u": user}, **cols)


def test_ca_assistant_43_conversations_keep_one_row_per_user(
    db_session: Session, user: UUID
) -> None:
    accepts(db_session, "assistant_conversations", {"u": user}, **conversation())

    rejects(
        db_session,
        "assistant_conversations",
        UNIQUE_VIOLATION,
        {"u": user},
        **conversation(mode="'order'"),
    )


def test_ca_assistant_43_conversations_default_timestamps_and_default_updated_at_expiry(
    db_session: Session, user: UUID
) -> None:
    insert(
        db_session, "assistant_conversations", {"u": user}, user_id=":u", mode="'order'",
        messages="'[]'::jsonb", expires_at="now() + interval '24 hours'",
    )  # fmt: skip

    row = db_session.execute(
        text("SELECT created_at = now(), updated_at = now() FROM app.assistant_conversations")
    ).one()
    assert row == (True, True)


def test_ca_assistant_43_conversations_reject_a_user_without_profile(db_session: Session) -> None:
    ghost = uuid4()
    rejects(db_session, "assistant_conversations", FK_VIOLATION, {"u": ghost}, **conversation())


# --- CHECK de assistant_notice_acceptances (§6.3) ----------------------------------------------


@pytest.mark.parametrize("version", ["1", "v1.2", "2026-11_a.B", "a" * 32])
def test_ca_assistant_43_notice_accepts_a_well_formed_version(
    db_session: Session, user: UUID, version: str
) -> None:
    accepts(
        db_session,
        "assistant_notice_acceptances",
        {"u": user, "v": version},
        user_id=":u",
        version=":v",
    )


@pytest.mark.parametrize("version", ["", "a" * 33, "v 1", "v/1", "v1;", "versión", "v\n1"])
def test_ca_assistant_43_notice_rejects_a_malformed_version(
    db_session: Session, user: UUID, version: str
) -> None:
    rejects(
        db_session, "assistant_notice_acceptances", CHECK_VIOLATION, {"u": user, "v": version},
        user_id=":u", version=":v",
    )  # fmt: skip


def test_ca_assistant_43_notice_primary_key_is_user_and_version_and_accepted_at_defaults(
    db_session: Session, user: UUID
) -> None:
    params = {"u": user, "v": "v1"}
    accepts(db_session, "assistant_notice_acceptances", params, user_id=":u", version=":v")
    accepts(
        db_session,
        "assistant_notice_acceptances",
        {"u": user, "v": "v2"},
        user_id=":u",
        version=":v",
    )

    rejects(
        db_session,
        "assistant_notice_acceptances",
        UNIQUE_VIOLATION,
        params,
        user_id=":u",
        version=":v",
    )
    again = text(
        "INSERT INTO app.assistant_notice_acceptances (user_id, version) VALUES (:u, :v)"
        " ON CONFLICT DO NOTHING"
    )
    assert db_session.execute(again, params).rowcount == 0  # idempotente (§6.3)
    stamped = text(
        "SELECT accepted_at = now() FROM app.assistant_notice_acceptances WHERE version = 'v1'"
    )
    assert db_session.scalar(stamped, {"u": user}) is True


def test_ca_assistant_43_notice_rejects_a_user_without_profile(db_session: Session) -> None:
    rejects(
        db_session, "assistant_notice_acceptances", FK_VIOLATION, {"u": uuid4(), "v": "v1"},
        user_id=":u", version=":v",
    )  # fmt: skip


# --- CHECK de assistant_usage_daily (§6.4) -----------------------------------------------------

COUNTERS = ("cost_usd_micros", "calls", "degraded_calls", "out_of_scope_calls")


def test_ca_assistant_43_usage_daily_defaults_every_counter_to_zero(db_session: Session) -> None:
    insert(db_session, "assistant_usage_daily", day="DATE '2026-11-28'")

    row = db_session.execute(
        text(
            "SELECT cost_usd_micros, calls, degraded_calls, out_of_scope_calls, updated_at = now()"
            " FROM app.assistant_usage_daily WHERE day = DATE '2026-11-28'"
        )
    ).one()
    assert row == (0, 0, 0, 0, True)


@pytest.mark.parametrize("column", COUNTERS)
def test_ca_assistant_43_usage_daily_rejects_a_negative_counter_and_accepts_zero_and_more(
    db_session: Session, column: str
) -> None:
    accepts(db_session, "assistant_usage_daily", day="DATE '2026-11-01'", **{column: "0"})
    accepts(db_session, "assistant_usage_daily", day="DATE '2026-11-02'", **{column: "2000000000"})
    rejects(
        db_session,
        "assistant_usage_daily",
        CHECK_VIOLATION,
        day="DATE '2026-11-03'",
        **{column: "-1"},
    )


def test_ca_assistant_43_usage_daily_primary_key_is_the_day(db_session: Session) -> None:
    accepts(db_session, "assistant_usage_daily", day="DATE '2026-11-04'")

    rejects(db_session, "assistant_usage_daily", UNIQUE_VIOLATION, day="DATE '2026-11-04'")
    accepts(db_session, "assistant_usage_daily", day="DATE '2026-11-05'")


def test_ca_assistant_43_usage_daily_has_no_personal_columns() -> None:
    assert not {"user_id", "email", "content"} & set(COLUMNS["assistant_usage_daily"])


# --- CA-ASSISTANT-44: la cascada del perfil -----------------------------------------------------


def seed_memory(session: Session, user: UUID) -> None:
    params = {"u": user, "v": "v1"}
    insert(session, "assistant_tastes", params, **taste(user))
    insert(session, "assistant_tastes", params, **inferred(key="'usage'"))
    insert(
        session,
        "assistant_tastes",
        params,
        **taste(user, key="'materials'", status="'rejected'", value="NULL"),
    )
    insert(session, "assistant_conversations", params, **conversation())
    insert(session, "assistant_notice_acceptances", params, user_id=":u", version=":v")
    insert(
        session, "assistant_notice_acceptances", {"u": user, "v": "v2"}, user_id=":u", version=":v"
    )


def test_ca_assistant_44_deleting_the_profile_deletes_tastes_chat_and_notice_evidence(
    db_session: Session, user: UUID
) -> None:
    seed_memory(db_session, user)
    assert [count(db_session, t, user) for t in TABLES[:3]] == [3, 1, 2]

    deleted = db_session.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": user})

    assert deleted.rowcount == 1
    assert [count(db_session, t, user) for t in TABLES[:3]] == [0, 0, 0]


def test_ca_assistant_44_the_cascade_only_reaches_the_deleted_account(
    db_session: Session, user: UUID
) -> None:
    other = add_profile(db_session)
    seed_memory(db_session, user)
    seed_memory(db_session, other)
    insert(db_session, "assistant_usage_daily", day="DATE '2026-11-10'", calls="3")

    db_session.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": user})

    assert [count(db_session, t, other) for t in TABLES[:3]] == [3, 1, 2]
    usage = db_session.scalar(text("SELECT calls FROM app.assistant_usage_daily"))
    assert usage == 3  # el presupuesto diario no es de nadie: la cascada no lo toca


def test_ca_assistant_44_a_profile_with_no_assistant_data_is_still_deletable(
    db_session: Session, user: UUID
) -> None:
    deleted = db_session.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": user})

    assert deleted.rowcount == 1


def test_ca_assistant_44_a_recreated_profile_starts_without_the_old_memory(
    db_session: Session, user: UUID
) -> None:
    seed_memory(db_session, user)
    db_session.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": user})
    db_session.execute(text("INSERT INTO app.profiles (user_id) VALUES (:u)"), {"u": user})

    assert [count(db_session, t, user) for t in TABLES[:3]] == [0, 0, 0]
