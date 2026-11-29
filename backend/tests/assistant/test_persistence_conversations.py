"""`SqlConversationStore` contra la BD real y con reloj controlado (T-197; CA-ASSISTANT-12, 13,
16; SPEC assistant R7, §6.2 y §6.5).

Los plazos salen del `now` que recibe el almacén. La expiración es lógica: pasado `expires_at` el
chat no existe para `get` aunque la fila siga en disco."""

from collections.abc import Callable
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import Engine, event
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.assistant.limits_helpers import run_together
from tests.assistant.persistence_helpers import (
    CHECK_VIOLATION,
    CONVERSATION_TTL,
    FK_VIOLATION,
    HOUR,
    MICRO,
    NOW,
    assistant_msg,
    count,
    new_user,
    pair,
    rows,
    scalar,
    seed_conversation,
    user_msg,
)
from valmont.modules.assistant.adapters.persistence import SqlConversationStore
from valmont.modules.assistant.domain import Conversation, Mode, StoredCard

pytestmark = pytest.mark.integration

MAX_MESSAGES = 20
MAX_BYTES = 65536
SIZE_QUERY = (
    "SELECT octet_length(messages::text) FROM app.assistant_conversations WHERE user_id = :u"
)


@pytest.fixture
def store(factory: Callable[[], Session]) -> SqlConversationStore:
    return SqlConversationStore(factory)


def contents(conv: Conversation | None) -> list[str]:
    assert conv is not None
    return [m.content for m in conv.messages]


def stored_row(env: Engine, user: object) -> tuple | None:
    found = rows(
        env,
        "SELECT mode, product_slug, jsonb_array_length(messages), created_at, updated_at,"
        " expires_at FROM app.assistant_conversations WHERE user_id = :u",
        u=user,
    )
    return found[0] if found else None


# --- append y get (CA-ASSISTANT-12)  --------------------------------------------------------------


def test_ca_assistant_12_append_stores_the_turn_and_get_returns_it_with_the_24h_expiry(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    cards = (StoredCard("reloj-uno", "va con tu estilo"), StoredCard("reloj-dos", "tu presupuesto"))
    turn = [user_msg("busco un reloj", NOW), assistant_msg("mira este", NOW, cards)]

    saved = store.append(user, Mode.PRODUCT, "reloj-uno", turn, NOW)

    expected = Conversation(
        Mode.PRODUCT, "reloj-uno", tuple(turn), NOW, NOW, NOW + CONVERSATION_TTL
    )
    assert saved == expected
    assert store.get(user, NOW) == expected  # lo mismo, releído de la BD
    assert stored_row(env, user) == ("product", "reloj-uno", 2, NOW, NOW, NOW + CONVERSATION_TTL)


def test_ca_assistant_12_only_role_content_at_and_slug_reason_of_each_card_are_stored(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    turn = [user_msg("hola"), assistant_msg("mira", cards=(StoredCard("reloj-uno", "razón"),))]

    store.append(user, Mode.RECOMMENDATIONS, None, turn, NOW)

    messages = scalar(
        env, "SELECT messages FROM app.assistant_conversations WHERE user_id = :u", u=user
    )
    assert [set(m) for m in messages] == [{"role", "content", "at", "cards"}] * 2
    assert messages[1]["cards"] == [{"slug": "reloj-uno", "reason": "razón"}]
    assert messages[0]["cards"] == []


def test_ca_assistant_12_messages_keep_their_order_across_appends(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)

    store.append(user, Mode.PRODUCT, None, pair(1), NOW)
    store.append(user, Mode.PRODUCT, None, pair(2), NOW + HOUR)

    assert contents(store.get(user, NOW + HOUR)) == [
        "pregunta 1",
        "respuesta 1",
        "pregunta 2",
        "respuesta 2",
    ]


def test_ca_assistant_12_get_of_a_customer_without_chat_is_none(
    env: Engine, store: SqlConversationStore
) -> None:
    assert store.get(new_user(env), NOW) is None


def test_ca_assistant_12_append_keeps_only_the_last_20_messages_across_appends(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)

    for n in range(1, 10):  # 9 turnos = 18 mensajes
        store.append(user, Mode.PRODUCT, None, pair(n), NOW)
    kept = store.append(user, Mode.PRODUCT, None, pair(10), NOW)  # justo 20
    store.append(user, Mode.PRODUCT, None, pair(11), NOW)  # 22: se pierde el primer turno

    texts = contents(store.get(user, NOW))
    assert len(texts) == MAX_MESSAGES
    assert texts[0] == "pregunta 2" and texts[-1] == "respuesta 11"  # se pierden los más viejos
    assert len(kept.messages) == MAX_MESSAGES  # lo devuelto ya está recortado
    assert stored_row(env, user)[2] == MAX_MESSAGES  # type: ignore[index]


def test_ca_assistant_12_a_single_append_over_20_messages_is_trimmed_to_the_last_20(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    batch = [user_msg(f"m{n}") for n in range(30)]

    saved = store.append(user, Mode.PRODUCT, None, batch, NOW)

    assert contents(saved) == [f"m{n}" for n in range(10, 30)]
    assert contents(store.get(user, NOW)) == [f"m{n}" for n in range(10, 30)]


@pytest.mark.parametrize(
    ("letter", "length", "count"),
    [("a", 4000, 25), ("ñ", 1500, 20), ("世", 1500, 20)],
    ids=["ascii-25x4000", "2-bytes-20x1500", "3-bytes-20x1500"],
)
def test_ca_assistant_12_append_drops_the_oldest_messages_to_stay_under_64_kib(
    env: Engine, store: SqlConversationStore, letter: str, length: int, count: int
) -> None:
    user = new_user(env)
    batch = [user_msg(f"{n:02d}" + letter * length) for n in range(count)]

    saved = store.append(user, Mode.PRODUCT, None, batch, NOW)  # no falla: recorta por bytes

    size = scalar(
        env,
        SIZE_QUERY,
        u=user,
    )
    kept = [m.content[:2] for m in store.get(user, NOW).messages]  # type: ignore[union-attr]
    assert size <= MAX_BYTES
    assert 1 <= len(kept) < count  # se perdieron mensajes, pero queda alguno
    assert kept == [f"{n:02d}" for n in range(count - len(kept), count)]  # los más recientes
    assert len(saved.messages) == len(kept)


def test_ca_assistant_12_a_chat_near_the_byte_limit_keeps_accepting_new_turns(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    for n in range(40):  # sigue y sigue: nunca se atasca contra el CHECK
        store.append(user, Mode.PRODUCT, None, [user_msg(f"{n:02d}" + "世" * 1500)], NOW)

    kept = store.get(user, NOW).messages  # type: ignore[union-attr]
    assert kept[-1].content.startswith("39")
    assert (
        scalar(
            env,
            SIZE_QUERY,
            u=user,
        )
        <= MAX_BYTES
    )


def test_ca_assistant_12_append_sets_mode_and_slug_of_the_last_turn(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, "reloj-uno", pair(1), NOW)

    store.append(user, Mode.ORDER, None, pair(2), NOW + HOUR)

    chat = store.get(user, NOW + HOUR)
    assert chat is not None and (chat.mode, chat.product_slug) == (Mode.ORDER, None)
    assert len(chat.messages) == 4


# --- caducidad y renovación (CA-ASSISTANT-13)  ----------------------------------------------------


def test_ca_assistant_13_the_chat_is_there_at_23h59_and_gone_at_24h01_though_the_row_stays(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, None, pair(1), NOW)

    assert store.get(user, NOW + timedelta(hours=23, minutes=59)) is not None
    assert store.get(user, NOW + timedelta(hours=24, minutes=1)) is None
    assert stored_row(env, user) is not None  # sigue en disco hasta que la purga la borre


def test_ca_assistant_13_the_chat_expires_exactly_at_24_hours(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, None, pair(1), NOW)
    expiry = NOW + CONVERSATION_TTL

    assert store.get(user, expiry - MICRO) is not None
    assert store.get(user, expiry) is None  # `expires_at <= now`: ya no existe


def test_ca_assistant_13_each_new_message_renews_the_24h_window(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, None, pair(1), NOW)
    second = NOW + timedelta(hours=23, minutes=59)

    renewed = store.append(user, Mode.PRODUCT, None, pair(2), second)

    assert (renewed.updated_at, renewed.expires_at) == (second, second + CONVERSATION_TTL)
    assert renewed.created_at == NOW  # la conversación es la misma
    assert contents(renewed) == ["pregunta 1", "respuesta 1", "pregunta 2", "respuesta 2"]
    # A las 24 h 01 min del primer mensaje (sin la renovación) ya no existiría; con ella, sí.
    assert store.get(user, NOW + timedelta(hours=24, minutes=1)) is not None
    assert store.get(user, second + CONVERSATION_TTL - MICRO) is not None
    assert store.get(user, second + CONVERSATION_TTL) is None


def test_ca_assistant_13_appending_to_an_expired_chat_starts_a_new_one(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, None, pair(1), NOW)
    later = NOW + CONVERSATION_TTL + HOUR  # el anterior ya caducó, aunque siga en disco

    fresh = store.append(user, Mode.PRODUCT, None, pair(2), later)

    assert contents(fresh) == ["pregunta 2", "respuesta 2"]  # no resucita lo caducado
    assert (fresh.created_at, fresh.updated_at) == (later, later)
    assert contents(store.get(user, later)) == ["pregunta 2", "respuesta 2"]
    assert count(env, "assistant_conversations", user) == 1


def test_ca_assistant_13_an_append_deletes_nothing_of_another_customers_expired_chat(
    env: Engine, store: SqlConversationStore
) -> None:
    mine, other = new_user(env), new_user(env)
    seed_conversation(env, other, updated_at=NOW - 30 * HOUR, expires_at=NOW - 6 * HOUR)

    store.append(mine, Mode.PRODUCT, None, pair(1), NOW)

    assert count(env, "assistant_conversations", other) == 1  # solo lo propio se borra de paso


# --- delete  --------------------------------------------------------------------------------------


def test_ca_assistant_13_delete_removes_the_chat_and_is_idempotent(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, None, pair(1), NOW)

    assert store.delete(user) is True
    assert store.get(user, NOW) is None
    assert count(env, "assistant_conversations", user) == 0
    assert store.delete(user) is False  # segunda vez: nada que borrar, sin error
    assert store.delete(new_user(env)) is False  # quien nunca habló


# --- IDOR (CA-ASSISTANT-16)  ----------------------------------------------------------------------


def test_ca_assistant_16_a_customer_never_reads_changes_or_deletes_the_chat_of_another(
    env: Engine, store: SqlConversationStore
) -> None:
    a, b = new_user(env), new_user(env)
    store.append(b, Mode.ORDER, None, pair(7), NOW)
    before = rows(env, "SELECT * FROM app.assistant_conversations WHERE user_id = :u", u=b)

    assert store.get(a, NOW) is None  # A no ve el chat de B
    assert store.delete(a) is False  # A borra «el suyo»: no existe; el de B sigue
    store.append(a, Mode.PRODUCT, None, pair(1), NOW + HOUR)

    assert rows(env, "SELECT * FROM app.assistant_conversations WHERE user_id = :u", u=b) == before
    assert contents(store.get(b, NOW)) == ["pregunta 7", "respuesta 7"]
    assert contents(store.get(a, NOW + HOUR)) == ["pregunta 1", "respuesta 1"]


# --- FOR UPDATE y carrera (R7, §6.2)  -------------------------------------------------------------


def test_ca_assistant_12_append_reads_the_row_with_select_for_update(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, None, pair(1), NOW)
    statements: list[str] = []

    def spy(connection, cursor, statement, *args):  # noqa: ANN001, ANN002, ANN202
        statements.append(statement)

    event.listen(env, "before_cursor_execute", spy)
    try:
        store.append(user, Mode.PRODUCT, None, pair(2), NOW + HOUR)
    finally:
        event.remove(env, "before_cursor_execute", spy)

    assert any(
        "FOR UPDATE" in s.upper() and s.lstrip().upper().startswith("SELECT") for s in statements
    )


@pytest.mark.parametrize("existing_row", [True, False], ids=["con-fila", "primer-mensaje"])
def test_ca_assistant_12_two_concurrent_appends_of_the_same_customer_do_not_corrupt_the_chat(
    env: Engine, store: SqlConversationStore, existing_row: bool
) -> None:
    for round_ in range(8):  # varias rondas: una carrera mal resuelta aflora
        user = new_user(env)
        if existing_row:
            store.append(user, Mode.PRODUCT, None, pair(0), NOW)

        results = run_together(
            2, lambda i, u=user: store.append(u, Mode.PRODUCT, None, pair(i + 1), NOW + HOUR)
        )

        final = store.get(user, NOW + HOUR)
        assert final is not None and len(results) == 2  # ninguna de las dos falló
        roles = [m.role for m in final.messages]
        assert roles == ["user", "assistant"] * (len(roles) // 2)  # turnos íntegros
        assert (final.updated_at, final.expires_at) == (NOW + HOUR, NOW + HOUR + CONVERSATION_TTL)
        if existing_row:  # FOR UPDATE: se serializan y no se pierde ningún turno
            assert len(final.messages) == 6, f"ronda {round_}: se perdió un turno"
            assert sorted(contents(final)[2:]) == [
                "pregunta 1",
                "pregunta 2",
                "respuesta 1",
                "respuesta 2",
            ]
        else:
            assert len(final.messages) in (2, 4)
        assert count(env, "assistant_conversations", user) == 1


# --- CHECK y FK sin enmascarar  -------------------------------------------------------------------


def test_ca_assistant_12_a_check_violation_is_not_masked_and_leaves_the_chat_as_it_was(
    env: Engine, store: SqlConversationStore
) -> None:
    user = new_user(env)
    store.append(user, Mode.PRODUCT, "reloj-uno", pair(1), NOW)

    with pytest.raises(DBAPIError) as error:
        store.append(user, Mode.PRODUCT, "Slug Inválido!", pair(2), NOW + HOUR)

    assert getattr(error.value.orig, "sqlstate", None) == CHECK_VIOLATION
    assert contents(store.get(user, NOW + HOUR)) == ["pregunta 1", "respuesta 1"]
    assert env.pool.checkedout() == 0  # type: ignore[attr-defined]


def test_ca_assistant_16_a_customer_without_profile_is_a_foreign_key_error(
    env: Engine, store: SqlConversationStore
) -> None:
    with pytest.raises(DBAPIError) as error:
        store.append(uuid4(), Mode.PRODUCT, None, pair(1), NOW)

    assert getattr(error.value.orig, "sqlstate", None) == FK_VIOLATION


# --- sesiones cortas  -----------------------------------------------------------------------------


def test_ca_assistant_12_every_operation_opens_and_closes_its_own_short_session(
    env: Engine, factory: Callable[[], Session]
) -> None:
    opened: list[Session] = []

    def recording() -> Session:
        session = factory()
        opened.append(session)
        return session

    store, user = SqlConversationStore(recording), new_user(env)
    operations = [
        lambda: store.append(user, Mode.PRODUCT, None, pair(1), NOW),
        lambda: store.get(user, NOW),
        lambda: store.delete(user),
    ]
    for operation in operations:
        before = len(opened)
        operation()
        assert len(opened) > before
        assert all(not s.in_transaction() for s in opened)
        assert env.pool.checkedout() == 0  # type: ignore[attr-defined]
