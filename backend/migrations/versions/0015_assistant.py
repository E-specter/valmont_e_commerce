"""Asistente: gustos, último chat, evidencia del aviso y uso diario (SPEC assistant §6, T-195).

Cuatro tablas nuevas en `app`; sin extensiones (D-056.3). El downgrade borra solo esas
tablas (los datos del asistente se pierden; tablas nuevas, sin datos comerciales).

Revision ID: 0015
Revises: 0014
Create Date: 2026-11-28
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0015"
down_revision: str | Sequence[str] | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TASTE_KEYS = (
    "'budget_min','budget_max','style','usage','materials','movements',"
    "'case_diameter_mm_min','case_diameter_mm_max'"
)


def _now_col(name: str) -> sa.Column:
    return sa.Column(
        name, sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
    )


def _user_fk(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["user_id"],
        ["app.profiles.user_id"],
        name=op.f(f"fk_{table}_user_id_profiles"),
        ondelete="CASCADE",
    )


def upgrade() -> None:
    # 6.1 gustos (un gusto por fila)
    op.create_table(
        "assistant_tastes",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("value", postgresql.JSONB(), nullable=True),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("evidence", sa.Text(), nullable=True),
        _now_col("created_at"),
        _now_col("updated_at"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(f"key IN ({_TASTE_KEYS})", name=op.f("ck_assistant_tastes_key")),
        sa.CheckConstraint(
            "status IN ('confirmed','inferred','rejected')",
            name=op.f("ck_assistant_tastes_status"),
        ),
        sa.CheckConstraint(
            "(status = 'rejected') = (value IS NULL)",
            name=op.f("ck_assistant_tastes_value_null_iff_rejected"),
        ),
        sa.CheckConstraint(
            "value IS NULL OR octet_length(value::text) <= 400",
            name=op.f("ck_assistant_tastes_value_size"),
        ),
        sa.CheckConstraint(
            "evidence IS NULL OR (status = 'inferred' AND char_length(evidence) <= 120)",
            name=op.f("ck_assistant_tastes_evidence"),
        ),
        sa.CheckConstraint(
            "(status = 'inferred') = (expires_at IS NOT NULL)",
            name=op.f("ck_assistant_tastes_expires_pair"),
        ),
        sa.CheckConstraint(
            "expires_at IS NULL OR (expires_at > updated_at "
            "AND expires_at <= updated_at + interval '180 days')",
            name=op.f("ck_assistant_tastes_expires_window"),
        ),
        _user_fk("assistant_tastes"),
        sa.PrimaryKeyConstraint("user_id", "key", name=op.f("pk_assistant_tastes")),
        schema="app",
    )
    op.create_index(
        "ix_assistant_tastes_expires",
        "assistant_tastes",
        ["expires_at"],
        schema="app",
        postgresql_where=sa.text("expires_at IS NOT NULL"),
    )

    # 6.2 último chat (una fila por cliente)
    op.create_table(
        "assistant_conversations",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("product_slug", sa.Text(), nullable=True),
        sa.Column("messages", postgresql.JSONB(), nullable=False),
        _now_col("created_at"),
        _now_col("updated_at"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "mode IN ('product','order','recommendations')",
            name=op.f("ck_assistant_conversations_mode"),
        ),
        sa.CheckConstraint(
            "product_slug IS NULL OR product_slug ~ '^[a-z0-9-]{1,100}$'",
            name=op.f("ck_assistant_conversations_product_slug_format"),
        ),
        sa.CheckConstraint(
            "jsonb_typeof(messages) = 'array' AND jsonb_array_length(messages) <= 20",
            name=op.f("ck_assistant_conversations_messages_array"),
        ),
        sa.CheckConstraint(
            "octet_length(messages::text) <= 65536",
            name=op.f("ck_assistant_conversations_messages_size"),
        ),
        sa.CheckConstraint(
            "expires_at > updated_at AND expires_at <= updated_at + interval '24 hours'",
            name=op.f("ck_assistant_conversations_expires_window"),
        ),
        _user_fk("assistant_conversations"),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_assistant_conversations")),
        schema="app",
    )
    op.create_index(
        "ix_assistant_conversations_expires",
        "assistant_conversations",
        ["expires_at"],
        schema="app",
    )

    # 6.3 evidencia del aviso (solo inserción; la cascada la borra con la cuenta, D-N2)
    op.create_table(
        "assistant_notice_acceptances",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Text(), nullable=False),
        _now_col("accepted_at"),
        sa.CheckConstraint(
            "version ~ '^[A-Za-z0-9._-]{1,32}$'",
            name=op.f("ck_assistant_notice_acceptances_version_format"),
        ),
        _user_fk("assistant_notice_acceptances"),
        sa.PrimaryKeyConstraint("user_id", "version", name=op.f("pk_assistant_notice_acceptances")),
        schema="app",
    )

    # 6.4 coste y uso diario (sin datos personales)
    counters = [
        sa.Column(
            c,
            sa.BigInteger() if c == "cost_usd_micros" else sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        )
        for c in ("cost_usd_micros", "calls", "degraded_calls", "out_of_scope_calls")
    ]
    op.create_table(
        "assistant_usage_daily",
        sa.Column("day", sa.Date(), nullable=False),
        *counters,
        _now_col("updated_at"),
        *(
            sa.CheckConstraint(f"{c.name} >= 0", name=op.f(f"ck_assistant_usage_daily_{c.name}"))
            for c in counters
        ),
        sa.PrimaryKeyConstraint("day", name=op.f("pk_assistant_usage_daily")),
        schema="app",
    )

    op.execute(
        "GRANT SELECT, INSERT, UPDATE, DELETE ON app.assistant_tastes, "
        "app.assistant_conversations TO valmont_app"
    )
    op.execute("GRANT SELECT, INSERT ON app.assistant_notice_acceptances TO valmont_app")
    op.execute("GRANT SELECT, INSERT, UPDATE ON app.assistant_usage_daily TO valmont_app")


def downgrade() -> None:
    # Borra solo las cuatro tablas del asistente (con sus privilegios e índices).
    for table in (
        "assistant_usage_daily",
        "assistant_notice_acceptances",
        "assistant_conversations",
        "assistant_tastes",
    ):
        op.drop_table(table, schema="app")
