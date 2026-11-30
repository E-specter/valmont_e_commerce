"""Índices de lectura del registro de auditoría (T-225d, audit SPEC §13.5).

Solo índices: sin datos, sin GRANT y sin tocar los triggers de inmutabilidad. CREATE INDEX
ordinario (la tabla es pequeña en el lanzamiento; con millones de filas, CONCURRENTLY).

Revision ID: 0017
Revises: 0016
Create Date: 2026-11-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017"
down_revision: str | Sequence[str] | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_audit_log_action_occurred_at",
        "audit_log",
        ["action", sa.text("occurred_at DESC")],
        schema="app",
    )
    op.create_index(
        "ix_audit_log_actor_id_occurred_at",
        "audit_log",
        ["actor_id", sa.text("occurred_at DESC")],
        schema="app",
        postgresql_where=sa.text("actor_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_audit_log_actor_id_occurred_at", table_name="audit_log", schema="app")
    op.drop_index("ix_audit_log_action_occurred_at", table_name="audit_log", schema="app")
