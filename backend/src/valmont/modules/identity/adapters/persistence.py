from collections.abc import Collection, Mapping, Sequence
from dataclasses import asdict
from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    Column,
    ColumnElement,
    Date,
    DateTime,
    ForeignKey,
    Index,
    MetaData,
    Table,
    Text,
    Uuid,
    false,
    func,
    literal,
    or_,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, Session, mapped_column

from valmont.modules.identity.application import CustomerPage, CustomerQuery
from valmont.modules.identity.domain import (
    ActorInfo,
    CustomerDetail,
    CustomerSummary,
    Preferences,
    Profile,
    Role,
    UnknownUser,
)
from valmont.shared.db import Base

# Solo referencia para la FK: auth.users es de Supabase Auth y no se migra aquí.
# MetaData aparte: en Base.metadata, alembic check propondría crear auth.users.
_AUTH_USERS = Table("users", MetaData(), Column("id", Uuid, primary_key=True), schema="auth")

# Vista app.auth_emails (migración 0016, SPEC §15.5) y app.orders (solo user_id, excepción 10 de
# modules.md §3): MetaData aparte para que alembic check no proponga crearlas.
_AUTH_EMAILS = Table(
    "auth_emails", MetaData(), Column("user_id", Uuid), Column("email", Text), schema="app"
)
_ORDERS = Table("orders", MetaData(), Column("user_id", Uuid), schema="app")

_USER_FK = "fk_profiles_user_id_users"


class ProfileRow(Base):
    """app.profiles (SPEC identity §6). Solo la escribe identity."""

    __tablename__ = "profiles"
    __table_args__ = (
        CheckConstraint("role IN ('customer', 'admin')", name="role"),
        CheckConstraint("jsonb_typeof(preferences) = 'object'", name="preferences_object"),
        CheckConstraint("birth_date >= DATE '1900-01-01'", name="birth_date_range"),
        Index("ix_profiles_created_at_user_id", text("created_at DESC"), text("user_id DESC")),
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey(_AUTH_USERS.c.id, ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[str] = mapped_column(Text, server_default="customer")
    full_name: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(Text)
    preferences: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'"))
    privacy_version: Mapped[str | None] = mapped_column(Text)
    privacy_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    marketing_opt_in: Mapped[bool] = mapped_column(server_default=false())
    birth_date: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def _to_domain(row: ProfileRow) -> Profile:
    return Profile(
        user_id=row.user_id,
        role=Role(row.role),
        created_at=row.created_at,
        updated_at=row.updated_at,
        full_name=row.full_name,
        phone=row.phone,
        preferences=Preferences(**row.preferences),  # la lista JSON de materials pasa a tupla
        privacy_version=row.privacy_version,
        privacy_accepted_at=row.privacy_accepted_at,
        marketing_opt_in=row.marketing_opt_in,
        birth_date=row.birth_date,
    )


class SqlProfileRepository:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add_if_absent(self, user_id: UUID) -> None:
        stmt = insert(ProfileRow).values(user_id=user_id)
        try:
            self._session.execute(stmt.on_conflict_do_nothing(index_elements=["user_id"]))
        except IntegrityError as exc:
            if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == _USER_FK:
                raise UnknownUser from None
            raise

    def get(self, user_id: UUID) -> Profile:
        return _to_domain(
            self._session.scalars(select(ProfileRow).filter_by(user_id=user_id)).one()
        )

    def update(self, user_id: UUID, values: Mapping[str, object]) -> Profile:
        columns = dict(values)
        if isinstance(prefs := columns.get("preferences"), Preferences):
            columns["preferences"] = asdict(prefs)  # en céntimos, tal cual el dominio
        # Una sola sentencia con solo las columnas enviadas: dos PATCH a la vez no se pisan.
        stmt = (
            update(ProfileRow)
            .filter_by(user_id=user_id)
            .values(**columns, updated_at=func.now())
            .returning(ProfileRow)
        )
        return _to_domain(self._session.scalars(stmt).one())

    def set_birth_date_if_unset(self, user_id: UUID, birth_date: date) -> bool:
        stmt = (
            update(ProfileRow)
            .where(ProfileRow.user_id == user_id, ProfileRow.birth_date.is_(None))
            .values(birth_date=birth_date, updated_at=func.now())
        )
        return self._session.execute(stmt).rowcount == 1


_LIKE_ESCAPE = "/"


def _escape_like(column_or_value: ColumnElement[str]) -> ColumnElement[str]:
    # Se escapa en SQL y después de f_unaccent (unaccent puede crear un "/": ½ -> " 1/2").
    escaped = column_or_value
    for char in (_LIKE_ESCAPE, "%", "_"):  # el escape, el primero
        escaped = func.replace(escaped, char, _LIKE_ESCAPE + char)
    return escaped


def _matches_term(term: str) -> ColumnElement[bool]:
    """IDENTITY-R17: subcadena en el nombre (sin tildes ni mayúsculas) o en el correo."""
    name = literal("%").concat(_escape_like(func.app.f_unaccent(term))).concat("%")
    email = literal("%").concat(_escape_like(literal(term))).concat("%")
    return or_(
        func.app.f_unaccent(ProfileRow.full_name).ilike(name, escape=_LIKE_ESCAPE),
        _AUTH_EMAILS.c.email.ilike(email, escape=_LIKE_ESCAPE),
    )


def _profiles_with_email() -> Any:
    return ProfileRow.__table__.outerjoin(
        _AUTH_EMAILS, _AUTH_EMAILS.c.user_id == ProfileRow.user_id
    )


class SqlCustomerDirectory:
    """Solo lee (IDENTITY-R15): nunca escribe en app.profiles."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def search(self, query: CustomerQuery) -> CustomerPage:
        conditions: list[ColumnElement[bool]] = []
        if query.role is not None:
            conditions.append(ProfileRow.role == query.role.value)
        term = (query.q or "").strip()
        if term:
            conditions.append(_matches_term(term))
        source = _profiles_with_email()
        total = self._session.execute(
            select(func.count()).select_from(source).where(*conditions)
        ).scalar_one()
        rows = self._session.execute(
            select(
                ProfileRow.user_id,
                ProfileRow.full_name,
                ProfileRow.role,
                ProfileRow.created_at,
                _AUTH_EMAILS.c.email,
            )
            .select_from(source)
            .where(*conditions)
            .order_by(ProfileRow.created_at.desc(), ProfileRow.user_id.desc())
            .limit(query.page_size)
            .offset((query.page - 1) * query.page_size)
        ).all()
        # Una sola consulta agrupada sobre los ids de la página (usa ix_orders_user_id_created_at).
        counts: dict[UUID, int] = {}
        if rows:
            counts = {
                user_id: n
                for user_id, n in self._session.execute(
                    select(_ORDERS.c.user_id, func.count())
                    .where(_ORDERS.c.user_id.in_([r.user_id for r in rows]))
                    .group_by(_ORDERS.c.user_id)
                )
            }
        return CustomerPage(
            items=tuple(
                CustomerSummary(
                    user_id=r.user_id,
                    full_name=r.full_name,
                    email=r.email,
                    role=Role(r.role),
                    created_at=r.created_at,
                    order_count=counts.get(r.user_id, 0),
                )
                for r in rows
            ),
            total=total,
            page=query.page,
            page_size=query.page_size,
        )

    def get(self, user_id: UUID) -> CustomerDetail | None:
        row = self._session.execute(
            select(ProfileRow, _AUTH_EMAILS.c.email)
            .select_from(ProfileRow)
            .outerjoin(_AUTH_EMAILS, _AUTH_EMAILS.c.user_id == ProfileRow.user_id)
            .where(ProfileRow.user_id == user_id)
        ).one_or_none()
        return None if row is None else CustomerDetail(_to_domain(row[0]), row[1])


class SqlActorDirectory:
    def __init__(self, session: Session) -> None:
        self._session = session

    def describe(self, user_ids: Collection[UUID]) -> Mapping[UUID, ActorInfo]:
        if not user_ids:
            return {}
        rows = self._session.execute(
            select(ProfileRow.user_id, ProfileRow.role, ProfileRow.full_name, _AUTH_EMAILS.c.email)
            .select_from(_profiles_with_email())
            .where(ProfileRow.user_id.in_(list(user_ids)))
        ).all()
        return {r.user_id: ActorInfo(r.user_id, r.role, r.full_name, r.email) for r in rows}

    def find_ids(self, term: str, limit: int) -> Sequence[UUID]:
        term = term.strip()
        if not term:
            return []
        return list(
            self._session.scalars(
                select(ProfileRow.user_id)
                .select_from(_profiles_with_email())
                .where(_matches_term(term))
                .order_by(ProfileRow.created_at.desc(), ProfileRow.user_id.desc())
                .limit(limit)
            )
        )
