"""`SqlTasteStore` contra la BD real y con reloj controlado (T-197; CA-ASSISTANT-14, 15, 16;
SPEC assistant R6, §6.1 y §6.5).

Cada operación del almacén abre su sesión corta y hace commit: lo escrito se lee aquí por otra
conexión. Los plazos salen del `now` que recibe el almacén, nunca del reloj de la BD."""

from collections.abc import Callable
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import Engine
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.assistant.persistence_helpers import (
    CHECK_VIOLATION,
    DAY,
    FK_VIOLATION,
    INFERRED_TTL,
    MARKER_EVIDENCE,
    MICRO,
    NOW,
    count,
    new_user,
    rows,
    seed_taste,
)
from valmont.modules.assistant.adapters.persistence import SqlTasteStore
from valmont.modules.assistant.domain import Inference, Taste, TasteKey, TasteStatus

pytestmark = pytest.mark.integration

STYLE, BUDGET_MIN, MATERIALS = TasteKey.STYLE, TasteKey.BUDGET_MIN, TasteKey.MATERIALS
FETCH = (
    "SELECT status, value, evidence, updated_at, expires_at FROM app.assistant_tastes"
    " WHERE user_id = :u AND key = :k"
)


@pytest.fixture
def store(factory: Callable[[], Session]) -> SqlTasteStore:
    return SqlTasteStore(factory)


def infer(
    key: TasteKey = STYLE, value: object = "classic", evidence: str = "te gustan"
) -> Inference:
    return Inference(key, value, evidence)


def row(env: Engine, user: object, key: TasteKey) -> tuple | None:
    found = rows(env, FETCH, u=user, k=key.value)
    return found[0] if found else None


# --- inferred: caducidad a 180 días (CA-ASSISTANT-14) ---------------------------------------------


def test_ca_assistant_14_upsert_inferred_sets_expiry_to_now_plus_180_days(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)

    assert store.upsert_inferred(user, infer(evidence="clásico"), NOW) is True

    assert store.list(user, NOW).get(STYLE) == Taste(
        STYLE, "classic", TasteStatus.INFERRED, "clásico", NOW, NOW + INFERRED_TTL
    )
    status, value, evidence, updated_at, expires_at = row(env, user, STYLE)
    assert (status, value, evidence) == ("inferred", "classic", "clásico")
    assert (updated_at, expires_at) == (NOW, NOW + INFERRED_TTL)


def test_ca_assistant_14_an_inferred_taste_expires_exactly_at_180_days(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(), NOW)
    expiry = NOW + INFERRED_TTL

    assert store.list(user, expiry - MICRO).get(STYLE) is not None  # un instante antes: vigente
    assert store.list(user, expiry).get(STYLE) is None  # a `expires_at` ya no existe
    assert store.list(user, expiry + timedelta(minutes=1)).get(STYLE) is None  # 180 días + 1 min
    assert row(env, user, STYLE) is not None  # expiración lógica: la fila sigue en disco


def test_ca_assistant_14_confirmed_and_rejected_never_expire(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, BUDGET_MIN, 500_000, NOW)
    store.upsert_inferred(user, infer(), NOW)
    store.remove(user, STYLE, NOW)  # inferred -> rejected
    later = NOW + 20 * 365 * DAY

    book = store.list(user, later)

    assert book.get(BUDGET_MIN).status is TasteStatus.CONFIRMED  # type: ignore[union-attr]
    assert book.get(STYLE).status is TasteStatus.REJECTED  # type: ignore[union-attr]


def test_ca_assistant_14_an_inferred_taste_is_renewed_by_a_new_inference(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(value="classic", evidence="uno"), NOW)
    later = NOW + 100 * DAY

    assert store.upsert_inferred(user, infer(value="sporty", evidence="dos"), later) is True

    assert store.list(user, later).get(STYLE) == Taste(
        STYLE, "sporty", TasteStatus.INFERRED, "dos", later, later + INFERRED_TTL
    )
    assert count(env, "assistant_tastes", user) == 1  # una fila por (cuenta, clave)


def test_ca_assistant_14_an_expired_inferred_taste_can_be_inferred_again(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(value="classic"), NOW)
    later = NOW + INFERRED_TTL + DAY

    assert store.upsert_inferred(user, infer(value="modern"), later) is True

    revived = store.list(user, later).get(STYLE)
    assert revived is not None and revived.value == "modern"
    assert revived.expires_at == later + INFERRED_TTL


# --- inferred no pisa confirmed ni rejected (R6)  -------------------------------------------------


def test_ca_assistant_14_upsert_inferred_does_not_overwrite_a_confirmed_taste(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, STYLE, "sporty", NOW)

    assert store.upsert_inferred(user, infer(value="classic"), NOW + DAY) is False

    assert row(env, user, STYLE) == ("confirmed", "sporty", None, NOW, None)


def test_ca_assistant_14_upsert_inferred_does_not_overwrite_a_rejected_taste_even_much_later(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(), NOW)
    store.remove(user, STYLE, NOW + DAY)

    assert store.upsert_inferred(user, infer(value="modern"), NOW + 400 * DAY) is False

    assert row(env, user, STYLE) == ("rejected", None, None, NOW + DAY, None)


# --- confirmed ------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("key", "value"),
    [
        (BUDGET_MIN, 500_000),
        (STYLE, "elegant"),
        (MATERIALS, ["oro", "acero"]),
        (TasteKey.CASE_DIAMETER_MM_MAX, 42),
    ],
    ids=["entero", "texto", "lista", "diametro"],
)
def test_ca_assistant_15_upsert_confirmed_stores_the_value_without_evidence_or_expiry(
    env: Engine, store: SqlTasteStore, key: TasteKey, value: object
) -> None:
    user = new_user(env)

    saved = store.upsert_confirmed(user, key, value, NOW)

    assert saved == Taste(key, value, TasteStatus.CONFIRMED, None, NOW, None)
    assert row(env, user, key) == ("confirmed", value, None, NOW, None)
    assert store.list(user, NOW).get(key) == saved


def test_ca_assistant_15_confirming_an_inferred_taste_clears_its_evidence_and_expiry(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(value="classic", evidence=MARKER_EVIDENCE), NOW)
    later = NOW + 2 * DAY

    saved = store.upsert_confirmed(user, STYLE, "vintage", later)

    assert saved == Taste(STYLE, "vintage", TasteStatus.CONFIRMED, None, later, None)
    assert row(env, user, STYLE) == ("confirmed", "vintage", None, later, None)


def test_ca_assistant_15_confirming_a_rejected_taste_restores_it_as_confirmed(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(), NOW)
    store.remove(user, STYLE, NOW)

    store.upsert_confirmed(user, STYLE, "modern", NOW + DAY)

    assert row(env, user, STYLE) == ("confirmed", "modern", None, NOW + DAY, None)
    assert count(env, "assistant_tastes", user) == 1


def test_ca_assistant_15_changing_a_confirmed_taste_keeps_one_row(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, BUDGET_MIN, 100, NOW)

    store.upsert_confirmed(user, BUDGET_MIN, 200, NOW + DAY)

    assert row(env, user, BUDGET_MIN) == ("confirmed", 200, None, NOW + DAY, None)
    assert count(env, "assistant_tastes", user) == 1


# --- list -----------------------------------------------------------------------------------------


def test_ca_assistant_14_list_returns_every_state_but_hides_expired_inferred(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, BUDGET_MIN, 100, NOW)
    store.upsert_inferred(user, infer(STYLE, "classic"), NOW)
    store.upsert_inferred(user, infer(TasteKey.USAGE, "gift"), NOW)
    store.remove(user, TasteKey.USAGE, NOW)  # rejected
    seed_taste(  # inferido y caducado hace un minuto
        env,
        user,
        "materials",
        "inferred",
        value=["oro"],
        evidence="x",
        updated_at=NOW - 10 * DAY,
        expires_at=NOW - timedelta(minutes=1),
    )

    book = store.list(user, NOW)

    assert {t.key: t.status for t in book.tastes} == {
        BUDGET_MIN: TasteStatus.CONFIRMED,
        STYLE: TasteStatus.INFERRED,
        TasteKey.USAGE: TasteStatus.REJECTED,
    }
    assert book.get(TasteKey.USAGE).value is None  # type: ignore[union-attr]


def test_ca_assistant_15_list_of_a_customer_without_tastes_is_empty(
    env: Engine, store: SqlTasteStore
) -> None:
    assert store.list(new_user(env), NOW).tastes == ()


# --- remove y clear -------------------------------------------------------------------------------


def test_ca_assistant_15_removing_an_inferred_taste_leaves_it_rejected_without_value(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_inferred(user, infer(evidence=MARKER_EVIDENCE), NOW)
    later = NOW + DAY

    store.remove(user, STYLE, later)

    assert row(env, user, STYLE) == ("rejected", None, None, later, None)
    assert store.list(user, later).get(STYLE) == Taste(
        STYLE, None, TasteStatus.REJECTED, None, later, None
    )


@pytest.mark.parametrize("status", ["confirmed", "rejected"])
def test_ca_assistant_15_removing_a_confirmed_or_rejected_taste_deletes_the_row(
    env: Engine, store: SqlTasteStore, status: str
) -> None:
    user = new_user(env)
    if status == "confirmed":
        store.upsert_confirmed(user, STYLE, "modern", NOW)
    else:
        store.upsert_inferred(user, infer(), NOW)
        store.remove(user, STYLE, NOW)
        assert row(env, user, STYLE)[0] == "rejected"  # type: ignore[index]

    store.remove(user, STYLE, NOW + DAY)

    assert row(env, user, STYLE) is None


def test_ca_assistant_15_removing_one_key_leaves_the_others_and_a_missing_key_is_a_no_op(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, BUDGET_MIN, 100, NOW)
    store.upsert_confirmed(user, STYLE, "modern", NOW)

    store.remove(user, STYLE, NOW)
    store.remove(user, STYLE, NOW)  # ya no existe: sin error
    store.remove(user, TasteKey.USAGE, NOW)  # nunca existió

    assert {t.key for t in store.list(user, NOW).tastes} == {BUDGET_MIN}


def test_ca_assistant_15_clear_deletes_confirmed_inferred_and_rejected(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, BUDGET_MIN, 100, NOW)
    store.upsert_inferred(user, infer(STYLE), NOW)
    store.upsert_inferred(user, infer(TasteKey.USAGE, "gift"), NOW)
    store.remove(user, TasteKey.USAGE, NOW)  # rejected
    seed_taste(  # inferido caducado: también se borra
        env,
        user,
        "materials",
        "inferred",
        value=["oro"],
        evidence="x",
        updated_at=NOW - 10 * DAY,
        expires_at=NOW - DAY,
    )

    deleted = store.clear(user)

    assert deleted == 4
    assert count(env, "assistant_tastes", user) == 0
    assert store.clear(user) == 0  # idempotente


# --- escrituras: lo caducado del propio cliente (SPEC §6.5) ---------------------------------------


@pytest.mark.parametrize("write", ["inferred", "confirmed"])
def test_ca_assistant_14_a_write_deletes_the_own_expired_inferred_but_not_other_customers(
    env: Engine, store: SqlTasteStore, write: str
) -> None:
    mine, other = new_user(env), new_user(env)
    for owner in (mine, other):
        seed_taste(
            env,
            owner,
            "materials",
            "inferred",
            value=["oro"],
            evidence="x",
            updated_at=NOW - 10 * DAY,
            expires_at=NOW - DAY,
        )

    if write == "inferred":
        store.upsert_inferred(mine, infer(STYLE), NOW)
    else:
        store.upsert_confirmed(mine, STYLE, "modern", NOW)

    assert row(env, mine, MATERIALS) is None  # lo suyo caducado se borró de paso
    assert row(env, other, MATERIALS) is not None  # lo ajeno no se toca
    assert row(env, mine, STYLE) is not None


# --- IDOR (CA-ASSISTANT-16)  ----------------------------------------------------------------------


def test_ca_assistant_16_a_customer_never_reads_or_changes_the_tastes_of_another(
    env: Engine, store: SqlTasteStore
) -> None:
    a, b = new_user(env), new_user(env)
    store.upsert_confirmed(b, STYLE, "sporty", NOW)
    store.upsert_confirmed(b, BUDGET_MIN, 900, NOW)
    store.upsert_inferred(b, infer(TasteKey.USAGE, "gift"), NOW)
    before = rows(env, "SELECT * FROM app.assistant_tastes WHERE user_id = :u ORDER BY key", u=b)

    assert store.list(a, NOW).tastes == ()  # A no ve lo de B
    store.remove(a, STYLE, NOW)  # A quita «su» style: no existe
    store.remove(a, TasteKey.USAGE, NOW)
    assert store.clear(a) == 0  # A borra «todos los suyos»: ninguno
    assert store.upsert_inferred(a, infer(STYLE, "classic"), NOW) is True  # no lo bloquea B
    store.upsert_confirmed(a, BUDGET_MIN, 1, NOW)

    after = rows(env, "SELECT * FROM app.assistant_tastes WHERE user_id = :u ORDER BY key", u=b)
    assert after == before  # B intacto, byte a byte
    assert store.list(b, NOW).get(STYLE).value == "sporty"  # type: ignore[union-attr]
    assert store.list(b, NOW).get(BUDGET_MIN).value == 900  # type: ignore[union-attr]
    assert {t.key for t in store.list(a, NOW).tastes} == {STYLE, BUDGET_MIN}


def test_ca_assistant_16_clearing_one_customer_leaves_the_other_untouched(
    env: Engine, store: SqlTasteStore
) -> None:
    a, b = new_user(env), new_user(env)
    for user in (a, b):
        store.upsert_confirmed(user, STYLE, "modern", NOW)
        store.upsert_inferred(user, infer(TasteKey.USAGE, "gift"), NOW)

    assert store.clear(a) == 2

    assert count(env, "assistant_tastes", a) == 0
    assert count(env, "assistant_tastes", b) == 2


# --- CHECK sin enmascarar  ------------------------------------------------------------------------


def sqlstate(error: pytest.ExceptionInfo[DBAPIError]) -> str | None:
    return getattr(error.value.orig, "sqlstate", None)


def test_ca_assistant_14_a_check_violation_is_not_masked_evidence_over_120_chars(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)

    with pytest.raises(DBAPIError) as error:
        store.upsert_inferred(user, infer(evidence="e" * 121), NOW)

    assert sqlstate(error) == CHECK_VIOLATION
    assert count(env, "assistant_tastes", user) == 0
    assert env.pool.checkedout() == 0  # type: ignore[attr-defined]  # la sesión se cerró


def test_ca_assistant_14_a_check_violation_is_not_masked_value_over_400_bytes(
    env: Engine, store: SqlTasteStore
) -> None:
    user = new_user(env)
    store.upsert_confirmed(user, MATERIALS, ["oro"], NOW)

    with pytest.raises(DBAPIError) as error:
        store.upsert_confirmed(user, MATERIALS, ["x" * 500], NOW + DAY)

    assert sqlstate(error) == CHECK_VIOLATION
    assert row(env, user, MATERIALS) == ("confirmed", ["oro"], None, NOW, None)  # sin cambios


def test_ca_assistant_16_a_customer_without_profile_is_a_foreign_key_error_not_a_silent_skip(
    env: Engine, store: SqlTasteStore
) -> None:
    with pytest.raises(DBAPIError) as error:
        store.upsert_confirmed(uuid4(), STYLE, "modern", NOW)

    assert sqlstate(error) == FK_VIOLATION


# --- sesiones cortas ------------------------------------------------------------------------------


def test_ca_assistant_14_every_operation_opens_and_closes_its_own_short_session(
    env: Engine, factory: Callable[[], Session]
) -> None:
    opened: list[Session] = []

    def recording() -> Session:
        session = factory()
        opened.append(session)
        return session

    store, user = SqlTasteStore(recording), new_user(env)
    operations = [
        lambda: store.upsert_inferred(user, infer(STYLE), NOW),
        lambda: store.upsert_confirmed(user, BUDGET_MIN, 10, NOW),
        lambda: store.list(user, NOW),
        lambda: store.remove(user, STYLE, NOW),
        lambda: store.clear(user),
    ]
    for operation in operations:
        before = len(opened)
        operation()
        assert len(opened) > before  # cada operación abrió su propia sesión
        assert all(not s.in_transaction() for s in opened)  # y la cerró
        assert env.pool.checkedout() == 0  # type: ignore[attr-defined]
