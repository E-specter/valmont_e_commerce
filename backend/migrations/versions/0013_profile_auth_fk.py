"""Perfiles: FK hacia auth.users y limpieza de huérfanos (T-158, D-052.1).

DESTRUCTIVA: borra los perfiles sin usuario en Auth (y sus carritos, ítems y listas de deseos).
Si alguno tiene pedidos o intentos de pago, aborta sin aplicar nada. El downgrade solo quita la
FK: los datos borrados no se recuperan. Antes de aplicarla con clientes reales, copia de
seguridad (deploy/scripts/backup.sh, docs/deploy.md) y aprobación del usuario.

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-28
"""

# ruff: noqa: E501  (los mensajes de error van en una sola línea)

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0013"
down_revision: str | Sequence[str] | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FK = "fk_profiles_user_id_users"

_PRECONDITIONS = """
DO $$
DECLARE n integer;
BEGIN
    IF to_regclass('auth.users') IS NULL THEN
        RAISE EXCEPTION 'T-158: no existe auth.users (BD sin Supabase Auth). En pruebas hay que crear un auth.users mínimo antes de migrar.';
    END IF;
    IF NOT has_table_privilege(current_user, 'auth.users', 'REFERENCES') THEN
        RAISE EXCEPTION 'T-158: el rol de migraciones % no tiene REFERENCES sobre auth.users.', current_user;
    END IF;
    SELECT count(*) INTO n FROM app.profiles p
     WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.user_id)
       AND (EXISTS (SELECT 1 FROM app.orders o WHERE o.user_id = p.user_id)
         OR EXISTS (SELECT 1 FROM app.payment_attempts a WHERE a.user_id = p.user_id));
    IF n > 0 THEN
        RAISE EXCEPTION 'T-158: % perfil(es) sin usuario en Auth tienen pedidos o intentos de pago y no se borran (los pedidos nunca se borran). No se aplica nada; decide a mano (recrear el usuario de Auth con el mismo id, o anonimizar) y repite.', n
            USING ERRCODE = 'restrict_violation';
    END IF;
END $$
"""


def upgrade() -> None:
    # No espera sin límite tras una transacción larga de Auth; SET LOCAL vale hasta el COMMIT.
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute(sa.text(_PRECONDITIONS))  # text() escapa los % de los mensajes de RAISE
    # Destructivo (aprobado en D-052.1): arrastra carts, cart_items y wishlist_items (CASCADE).
    op.execute(
        "DELETE FROM app.profiles p "
        "WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.user_id)"
    )
    op.create_foreign_key(
        op.f(FK),
        "profiles",
        "users",
        ["user_id"],
        ["id"],
        source_schema="app",
        referent_schema="auth",
        ondelete="CASCADE",
    )


def downgrade() -> None:
    # Solo quita la FK: los perfiles, carritos y listas borrados por upgrade no se recuperan.
    op.drop_constraint(op.f(FK), "profiles", schema="app", type_="foreignkey")
