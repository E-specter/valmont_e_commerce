"""AnswerMessage: aviso, límites, atajos sin modelo y guardas del modo degradado
(SPEC §5.7 pasos 1 a 5; CA-ASSISTANT-03, 18, 19, 36; R8, R9, R10)."""

from datetime import timedelta

import pytest

from tests.assistant.assistant_fakes import (
    NOW,
    USER_A,
    USER_B,
    FakeFallbackReader,
    InMemoryConversationStore,
    InMemoryNoticeStore,
    InMemoryTasteStore,
    Rig,
    build_rig,
    orders_result,
    product_result,
    submit_response,
)
from valmont.modules.assistant.application import AcceptedNotice, ToolResult
from valmont.modules.assistant.domain import (
    NOTICE_VERSION,
    SHORTCUT_LABELS,
    Mode,
    NoticeRequired,
    QuickAction,
    RateLimited,
)

CATEGORIES = ToolResult(
    {"categories": [{"slug": "clasicos", "name": "Clásicos"}, {"slug": "sport", "name": "Sport"}]}
)


def no_work_done(rig: Rig) -> None:
    """Ni modelo, ni herramientas, ni escrituras, ni lectura de memoria, ni presupuesto."""
    assert rig.model_calls() == 0
    assert rig.tools.calls == []
    assert rig.conversations.appended == []
    assert rig.tastes.inferred_calls == []
    assert rig.budget.records == []
    assert rig.fallback.calls == []


# --- Aviso (R10, CA-ASSISTANT-03) ---
def test_without_the_notice_the_turn_is_refused_before_any_work() -> None:
    rig = build_rig(submit_response(), notice_accepted=False)
    with pytest.raises(NoticeRequired) as raised:
        rig.ask("Hola")
    assert raised.value.current_version == NOTICE_VERSION
    assert rig.limiter.hits == []
    assert rig.tastes.users == []
    no_work_done(rig)


def test_an_older_notice_version_does_not_count() -> None:
    notices = InMemoryNoticeStore()
    notices.rows[USER_A] = [AcceptedNotice("0", NOW)]
    rig = build_rig(submit_response(), notice_accepted=False, notices=notices)
    with pytest.raises(NoticeRequired):
        rig.ask("Hola")
    no_work_done(rig)


def test_t205_an_acceptance_of_version_1_does_not_count_for_version_2() -> None:
    notices = InMemoryNoticeStore()
    notices.rows[USER_A] = [AcceptedNotice("1", NOW)]
    rig = build_rig(submit_response(), notice_accepted=False, notices=notices)
    with pytest.raises(NoticeRequired) as raised:
        rig.ask("Hola")
    assert raised.value.current_version == NOTICE_VERSION == "2"
    no_work_done(rig)


def test_the_notice_of_another_account_does_not_count() -> None:
    notices = InMemoryNoticeStore()
    notices.rows[USER_B] = [AcceptedNotice(NOTICE_VERSION, NOW)]
    rig = build_rig(submit_response(), notice_accepted=False, notices=notices)
    with pytest.raises(NoticeRequired):
        rig.ask("Hola", user_id=USER_A)
    no_work_done(rig)


@pytest.mark.parametrize("action", list(QuickAction))
def test_shortcuts_also_require_the_notice(action: QuickAction) -> None:
    rig = build_rig(notice_accepted=False, tool_results={"get_catalog_filters": CATEGORIES})
    with pytest.raises(NoticeRequired):
        rig.ask(
            None,
            Mode.ORDER if action is QuickAction.MY_ORDERS else Mode.PRODUCT,
            quick_action=action,
            product_slug="aurum",
        )
    no_work_done(rig)


def test_a_notice_store_failure_fails_closed() -> None:
    """Si no se puede comprobar el aviso, no se trabaja (R10)."""
    rig = build_rig(submit_response(), notices=InMemoryNoticeStore(fail=True))
    try:
        rig.ask("Hola")
    except Exception:  # noqa: BLE001 - lo que importa es que no se llegó al proveedor
        pass
    assert rig.model_calls() == 0
    assert rig.tools.calls == []


# --- Límites (R8, CA-ASSISTANT-19) ---
def test_rate_limited_propagates_without_calling_the_provider() -> None:
    rig = build_rig(submit_response(), limiter_error=RateLimited(42, "minute"))
    with pytest.raises(RateLimited) as raised:
        rig.ask("Hola")
    assert (raised.value.retry_after_seconds, raised.value.scope) == (42, "minute")
    no_work_done(rig)


def test_every_turn_hits_the_limiter_once_with_the_session_user() -> None:
    rig = build_rig(submit_response())
    rig.ask("Hola", user_id=USER_A)
    assert rig.limiter.hits == [USER_A]


def test_a_shortcut_also_counts_against_the_limit() -> None:
    rig = build_rig(tool_results={"get_catalog_filters": CATEGORIES})
    rig.ask(None, quick_action=QuickAction.CATALOG)
    assert rig.limiter.hits == [USER_A]


def test_the_limit_is_checked_before_a_shortcut_runs() -> None:
    rig = build_rig(limiter_error=RateLimited(5, "day"))
    with pytest.raises(RateLimited):
        rig.ask(None, quick_action=QuickAction.CATALOG)
    assert rig.tools.calls == []


# --- Atajos sin modelo (CA-ASSISTANT-36) ---
def test_catalog_shortcut_lists_the_categories_without_the_model() -> None:
    rig = build_rig(tool_results={"get_catalog_filters": CATEGORIES})
    reply = rig.ask(None, quick_action=QuickAction.CATALOG)
    assert reply.quick_replies == ("Clásicos", "Sport")
    assert not reply.degraded and not reply.out_of_scope
    assert rig.model_calls() == 0
    assert rig.tools.names() == ["get_catalog_filters"]
    assert rig.budget.total_cost == 0


def test_my_orders_shortcut_summarises_the_orders_from_the_tool() -> None:
    """Supuesto del contrato de T-182: `list_my_orders` devuelve `{"orders": [...]}`."""
    rig = build_rig(tool_results={"list_my_orders": orders_result(("VAL-000123", 1_250_000))})
    reply = rig.ask(None, Mode.ORDER, quick_action=QuickAction.MY_ORDERS)
    assert "VAL-000123" in reply.message
    assert "S/ 12,500" in reply.message
    assert rig.model_calls() == 0
    name, args, ctx = rig.tools.calls[0]
    assert name == "list_my_orders"
    assert "user_id" not in args
    assert ctx.user_id == USER_A


def test_product_info_shortcut_uses_the_detail_tool_and_reads_the_card_from_the_database() -> None:
    result = product_result("aurum", "Aurum Automático", 8_450_000, description="Un clásico.")
    rig = build_rig(tool_results={"get_product_details": result})
    reply = rig.ask(None, quick_action=QuickAction.PRODUCT_INFO, product_slug="aurum")
    assert "Aurum Automático" in reply.message
    assert "S/ 84,500" in reply.message
    assert rig.tools.calls[0][:2] == ("get_product_details", {"slug": "aurum"})
    assert [c.slug for c in reply.cards] == ["aurum"]
    assert rig.model_calls() == 0


def test_product_info_for_an_unknown_watch_says_so_and_never_invents() -> None:
    error = ToolResult({"error": "not_found"}, is_error=True)
    rig = build_rig(tool_results={"get_product_details": error})
    reply = rig.ask(None, quick_action=QuickAction.PRODUCT_INFO, product_slug="no-existe")
    assert "No encuentro ese reloj" in reply.message
    assert reply.cards == ()
    assert rig.model_calls() == 0


@pytest.mark.parametrize("action", [QuickAction.CATALOG, QuickAction.CARE])
def test_the_shortcut_is_stored_in_the_chat_with_the_fixed_button_label(
    action: QuickAction,
) -> None:
    rig = build_rig(tool_results={"get_catalog_filters": CATEGORIES})
    rig.ask(None, quick_action=action)
    _, _, _, messages = rig.conversations.appended[0]
    assert [m.role for m in messages] == ["user", "assistant"]
    assert messages[0].content == SHORTCUT_LABELS[action]


@pytest.mark.parametrize(
    "overrides",
    [
        {"no_model": True},
        {"enabled": False},
        {"budget_exhausted": True},
        {"circuit_allowed": False},
    ],
    ids=["provider-off", "disabled", "budget-exhausted", "circuit-open"],
)
def test_shortcuts_keep_working_when_the_model_is_unavailable(overrides: dict[str, object]) -> None:
    rig = build_rig(tool_results={"get_catalog_filters": CATEGORIES}, **overrides)  # type: ignore[arg-type]
    reply = rig.ask(None, quick_action=QuickAction.CATALOG)
    assert not reply.degraded
    assert reply.quick_replies == ("Clásicos", "Sport")


# --- Guardas del modo degradado (R9, CA-ASSISTANT-18) ---
def test_without_a_model_the_reply_is_degraded_disabled_with_database_cards() -> None:
    rig = build_rig(no_model=True)
    reply = rig.ask("Busco un reloj")
    assert reply.degraded and reply.degraded_reason == "disabled"
    assert [c.slug for c in reply.cards] == ["aurum"]
    assert reply.message
    mode, ctx, _book, text = rig.fallback.calls[0]
    assert (mode, ctx.user_id, text) == (Mode.PRODUCT, USER_A, "Busco un reloj")


def test_a_disabled_setting_never_reaches_a_model_that_exists() -> None:
    rig = build_rig(submit_response(), enabled=False)
    reply = rig.ask("Hola")
    assert (reply.degraded, reply.degraded_reason) == (True, "disabled")
    assert rig.model_calls() == 0


def test_an_exhausted_budget_degrades_without_calling_the_model() -> None:
    rig = build_rig(submit_response(), budget_exhausted=True)
    reply = rig.ask("Hola")
    assert (reply.degraded, reply.degraded_reason) == (True, "budget_exceeded")
    assert rig.model_calls() == 0


def test_an_open_circuit_degrades_without_calling_the_model() -> None:
    rig = build_rig(submit_response(), circuit_allowed=False)
    reply = rig.ask("Hola")
    assert (reply.degraded, reply.degraded_reason) == (True, "provider_unavailable")
    assert rig.model_calls() == 0
    assert [c.slug for c in reply.cards] == ["aurum"]


def test_a_degraded_reply_is_not_out_of_scope_and_has_a_fixed_message() -> None:
    reply = build_rig(no_model=True).ask("Hola")
    assert reply.out_of_scope is False
    assert reply.message.strip()


def test_the_degraded_mode_never_blocks_even_if_everything_else_is_down() -> None:
    """RF08.07: ni la memoria, ni el chat, ni el lector de respaldo pueden tirar el turno."""
    rig = build_rig(
        no_model=True,
        tastes=InMemoryTasteStore(fail=True),
        conversations=InMemoryConversationStore(fail_get=True, fail_append=True),
        fallback=FakeFallbackReader(fail=True),
    )
    reply = rig.ask("Hola")
    assert reply.degraded
    assert reply.cards == ()
    assert reply.message.strip()


def test_the_degraded_turn_is_stored_and_renews_the_chat() -> None:
    rig = build_rig(no_model=True)
    rig.ask("Hola")
    assert len(rig.conversations.appended) == 1
    conv = rig.conversations.rows[USER_A]
    assert conv.expires_at == NOW + timedelta(hours=24)
