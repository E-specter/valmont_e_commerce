"""Almacenes SQL del asistente: cascada al borrar el perfil, logs sin datos del cliente y
`alembic check` (T-197; CA-ASSISTANT-43, 44; SPEC assistant R7, R15, §6)."""

import logging
from collections.abc import Callable

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from tests.assistant.assistant_fakes import FakeClock
from tests.assistant.persistence_helpers import (
    HOUR,
    MARKER_CHAT,
    MARKER_EVIDENCE,
    NOW,
    assistant_msg,
    count,
    new_user,
    pair,
    user_msg,
)
from valmont.modules.assistant.adapters.persistence import (
    SqlBudget,
    SqlConversationStore,
    SqlNoticeStore,
    SqlTasteStore,
)
from valmont.modules.assistant.domain import Inference, Mode, StoredCard, TasteKey

pytestmark = pytest.mark.integration


# --- CA-ASSISTANT-44: la cascada ------------------------------------------------------------------


def test_ca_assistant_44_deleting_the_profile_deletes_tastes_chat_and_notice_evidence(
    env: Engine, factory: Callable[[], Session]
) -> None:
    tastes, chats, notices = (
        SqlTasteStore(factory),
        SqlConversationStore(factory),
        SqlNoticeStore(factory),
    )
    gone, kept = new_user(env), new_user(env)
    for user in (gone, kept):
        tastes.upsert_confirmed(user, TasteKey.STYLE, "modern", NOW)
        tastes.upsert_inferred(user, Inference(TasteKey.USAGE, "gift", "regalo"), NOW)
        chats.append(user, Mode.PRODUCT, None, pair(1), NOW)
        notices.accept(user, "1", NOW)

    with env.begin() as connection:
        connection.execute(text("DELETE FROM app.profiles WHERE user_id = :u"), {"u": gone})

    for table in ("assistant_tastes", "assistant_conversations", "assistant_notice_acceptances"):
        assert count(env, table, gone) == 0, table  # la cascada se llevó todo
        assert count(env, table, kept) > 0, table  # y nada de la otra cuenta
    assert tastes.list(gone, NOW).tastes == ()
    assert chats.get(gone, NOW) is None
    assert notices.accepted(gone) == ()


# --- R7, R15: ni evidencia ni contenido en los logs  ----------------------------------------------


def test_ca_assistant_12_logs_never_carry_evidence_chat_content_or_the_customer_id(
    env: Engine, factory: Callable[[], Session], caplog: pytest.LogCaptureFixture
) -> None:
    tastes, chats = SqlTasteStore(factory), SqlConversationStore(factory)
    notices, budget = SqlNoticeStore(factory), SqlBudget(factory, 5.0, FakeClock(NOW))
    user = new_user(env)
    card = (StoredCard("reloj-uno", MARKER_CHAT),)
    caplog.set_level(logging.DEBUG)

    tastes.upsert_inferred(user, Inference(TasteKey.STYLE, "classic", MARKER_EVIDENCE), NOW)
    tastes.upsert_confirmed(user, TasteKey.MATERIALS, [MARKER_CHAT[:30]], NOW)
    tastes.list(user, NOW)
    tastes.remove(user, TasteKey.STYLE, NOW)
    chats.append(
        user,
        Mode.PRODUCT,
        "reloj-uno",
        [user_msg(MARKER_CHAT), assistant_msg(MARKER_CHAT, NOW, card)],
        NOW,
    )
    chats.get(user, NOW)
    notices.accept(user, "1", NOW)
    budget.record(10, degraded=False, out_of_scope=False, now=NOW)
    with pytest.raises(DBAPIError):  # los errores de la BD citan la fila: tampoco deben registrarse
        tastes.upsert_inferred(
            user, Inference(TasteKey.USAGE, "gift", MARKER_EVIDENCE + "x" * 110), NOW
        )
    with pytest.raises(DBAPIError):
        chats.append(user, Mode.PRODUCT, "Slug Inválido!", [user_msg(MARKER_CHAT)], NOW + HOUR)
    chats.delete(user)
    tastes.clear(user)

    logged = caplog.text + "\n".join(r.getMessage() for r in caplog.records)
    for forbidden in (MARKER_EVIDENCE, MARKER_CHAT, str(user)):
        assert forbidden not in logged


# --- CA-ASSISTANT-43: alembic check  --------------------------------------------------------------


def test_ca_assistant_43_alembic_check_finds_no_pending_operations_with_the_assistant_tables(
    migration_config: Config,
) -> None:
    # Si `migrations/env.py` no registra `assistant.adapters.persistence`, autogenerate ve las
    # cuatro tablas como «sobrantes» (remove_table) y esta prueba, como la de otros módulos, falla.
    command.upgrade(migration_config, "head")

    command.check(migration_config)  # lanza CommandError si los modelos y la BD difieren
