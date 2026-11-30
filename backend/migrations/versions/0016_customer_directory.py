"""Clientes en el backoffice (T-225a, identity SPEC §15.5): vista app.auth_emails e índice.

Aditiva y reversible. La vista se ejecuta con los privilegios de su dueño (el rol de migraciones,
que lee auth.users): valmont_app ve solo (user_id, email), sin GRANT sobre auth ni por columna.

Revision ID: 0016
Revises: 0015
Create Date: 2026-11-29
"""

# ruff: noqa: E501  (los mensajes de error van en una sola línea)

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016"
down_revision: str | Sequence[str] | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRECONDITIONS = """
DO $$
BEGIN
    IF to_regclass('auth.users') IS NULL THEN
        RAISE EXCEPTION 'T-225: no existe auth.users (BD sin Supabase Auth). En pruebas hay que crear un auth.users mínimo antes de migrar.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'email'
    ) THEN
        RAISE EXCEPTION 'T-225: auth.users no tiene la columna email.';
    END IF;
    IF NOT has_table_privilege(current_user, 'auth.users', 'SELECT') THEN
        RAISE EXCEPTION 'T-225: el rol de migraciones % no tiene SELECT sobre auth.users.', current_user;
    END IF;
END $$
"""


def upgrade() -> None:
    op.execute(sa.text(_PRECONDITIONS))  # text() escapa los % de los mensajes de RAISE
    op.execute(
        "CREATE VIEW app.auth_emails AS SELECT id AS user_id, email::text AS email FROM auth.users"
    )
    op.execute("GRANT SELECT ON app.auth_emails TO valmont_app")
    op.create_index(
        "ix_profiles_created_at_user_id",
        "profiles",
        [sa.text("created_at DESC"), sa.text("user_id DESC")],
        schema="app",
    )


def downgrade() -> None:
    op.drop_index("ix_profiles_created_at_user_id", table_name="profiles", schema="app")
    op.execute("DROP VIEW app.auth_emails")
