"""Memoria que falla, caducidad con reloj inyectado y chat (SPEC R6, R7, R9; CA-ASSISTANT-12, 13,
14, 18): el turno nunca depende de la memoria."""

from datetime import timedelta

import pytest

from tests.assistant.assistant_fakes import (
    USER_A,
    InMemoryConversationStore,
    InMemoryTasteStore,
    build_rig,
    messages_text,
    stored,
    submit_response,
    taste,
)
from valmont.modules.assistant.domain import (
    INFERRED_TTL,
    MEMORY_UNAVAILABLE_NOTE,
    Mode,
    TasteKey,
    TasteStatus,
)

ANSWER = "Te recomiendo el Aurum, automático."
INFER = [{"key": "style", "value": "elegant", "evidence": "Pidió algo elegante"}]


@pytest.mark.parametrize(
    "stores",
    [
        {"tastes": InMemoryTasteStore(fail=True)},
        {"tastes": InMemoryTasteStore(fail_upsert=True)},
        {"conversations": InMemoryConversationStore(fail_get=True)},
        {"conversations": InMemoryConversationStore(fail_append=True)},
    ],
    ids=["tastes-read", "tastes-write", "chat-read", "chat-append"],
)
def test_a_memory_failure_does_not_break_the_turn_and_the_reply_says_so(
    stores: dict[str, object],
) -> None:
    rig = build_rig(submit_response(message=ANSWER, inferred=INFER), **stores)  # type: ignore[arg-type]
    reply = rig.ask("Algo elegante", Mode.RECOMMENDATIONS)
    assert ANSWER in reply.message
    assert MEMORY_UNAVAILABLE_NOTE in reply.message
    assert not reply.degraded


def test_a_memory_failure_never_leaks_the_error_text() -> None:
    rig = build_rig(submit_response(message=ANSWER), tastes=InMemoryTasteStore(fail=True))
    reply = rig.ask("Hola")
    assert "tastes down" not in repr(reply)


# --- Caducidad de los inferidos a 180 días (CA-ASSISTANT-14) ---
def test_an_inferred_taste_is_used_at_179_days_and_ignored_after_180() -> None:
    rig = build_rig(submit_response(message="A"), submit_response(message="B"))
    rig.tastes.seed(USER_A, taste(TasteKey.STYLE, "vintage", TasteStatus.INFERRED, evidence="e"))
    rig.clock.advance(INFERRED_TTL - timedelta(days=1))
    rig.ask("Hola", Mode.RECOMMENDATIONS)
    assert "vintage" in messages_text(rig.model.requests[0])  # type: ignore[union-attr]
    rig.clock.advance(timedelta(days=1, minutes=1))
    reply = rig.ask("Hola otra vez", Mode.RECOMMENDATIONS)
    assert "vintage" not in messages_text(rig.model.requests[1])  # type: ignore[union-attr]
    assert reply.tastes == ()


def test_an_expired_taste_is_not_sent_even_if_the_store_returns_it() -> None:
    """Un adaptador descuidado no puede reintroducir lo caducado en el prompt."""
    lax = InMemoryTasteStore(lax=True)
    rig = build_rig(submit_response(message="A"), tastes=lax)
    old = rig.clock.now() - INFERRED_TTL - timedelta(days=3)
    lax.seed(USER_A, taste(TasteKey.STYLE, "vintage", TasteStatus.INFERRED, updated_at=old))
    rig.ask("Hola", Mode.RECOMMENDATIONS)
    assert "vintage" not in messages_text(rig.model.requests[0])  # type: ignore[union-attr]


def test_confirmed_and_rejected_tastes_do_not_expire_in_the_prompt() -> None:
    rig = build_rig(submit_response(message="A"))
    rig.tastes.seed(
        USER_A,
        taste(TasteKey.USAGE, "formal", TasteStatus.CONFIRMED),
        taste(TasteKey.MATERIALS, None, TasteStatus.REJECTED),
    )
    rig.clock.advance(timedelta(days=400))
    rig.ask("Hola", Mode.RECOMMENDATIONS)
    text = messages_text(rig.model.requests[0])  # type: ignore[union-attr]
    assert "formal" in text and "materials" in text


def test_a_fresh_inference_is_stored_with_a_180_day_expiry_from_the_turn_clock() -> None:
    rig = build_rig(submit_response(message=ANSWER, inferred=INFER))
    rig.ask("Algo elegante", Mode.RECOMMENDATIONS)
    row = rig.tastes.rows[USER_A][TasteKey.STYLE]
    assert row.status is TasteStatus.INFERRED
    assert row.expires_at == rig.clock.now() + INFERRED_TTL


# --- Chat de 24 h (CA-ASSISTANT-12, 13) ---
def test_each_new_message_renews_the_24_hour_window() -> None:
    rig = build_rig(submit_response(message="Uno."), submit_response(message="Dos."))
    rig.ask("Primero")
    rig.clock.advance(timedelta(hours=23))
    rig.ask("Segundo")  # a las 23 h aún existe y se renueva
    rig.clock.advance(timedelta(hours=23))
    conv = rig.conversations.get(USER_A, rig.clock.now())
    assert conv is not None
    assert conv.expires_at == rig.clock.now() + timedelta(hours=1)
    assert [m.content for m in conv.messages] == ["Primero", "Uno.", "Segundo", "Dos."]


def test_the_chat_of_the_same_user_is_available_from_another_request() -> None:
    """Otro dispositivo, mismos almacenes: el chat vive en el servidor."""
    rig = build_rig(submit_response(message="Uno."), submit_response(message="Dos."))
    rig.ask("Primero")
    rig.ask("Segundo")
    assert "Primero" in messages_text(rig.model.requests[1])  # type: ignore[union-attr]


def test_the_stored_chat_is_never_longer_than_the_context_that_was_sent() -> None:
    rig = build_rig(submit_response())
    rig.conversations.seed(
        USER_A, [stored("user" if i % 2 == 0 else "assistant", f"M{i:02d}") for i in range(20)]
    )
    rig.ask("Hola")
    sent = messages_text(rig.model.requests[0])  # type: ignore[union-attr]
    assert "M09" not in sent and "M10" in sent
    assert len(rig.conversations.rows[USER_A].messages) <= 20
