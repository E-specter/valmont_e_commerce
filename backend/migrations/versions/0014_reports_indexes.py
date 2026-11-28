"""Índices de lectura para reports (T-162, SPEC reports §6): solo índices, sin datos ni tablas.

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014"
down_revision: str | Sequence[str] | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_orders_paid_at",
        "orders",
        ["paid_at"],
        schema="app",
        postgresql_where=sa.text("paid_at IS NOT NULL"),
    )
    op.create_index("ix_orders_created_at", "orders", ["created_at"], schema="app")


def downgrade() -> None:
    op.drop_index("ix_orders_created_at", table_name="orders", schema="app")
    op.drop_index("ix_orders_paid_at", table_name="orders", schema="app")
