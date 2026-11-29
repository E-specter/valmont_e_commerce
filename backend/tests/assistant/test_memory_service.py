"""MemoryService: estado, aviso, gustos, chat y exportación (SPEC §5.3, R6, R7, R10; CA-ASSISTANT-
10, 11, 15, 16, 34): solo con la identidad recibida y sin tocar lo de otros usuarios."""

import hashlib
from datetime import timedelta

import pytest

from tests.assistant.assistant_fakes import (
    NOW,
    USER_A,
    USER_B,
    build_memory_service,
    build_rig,
    stored,
    submit_response,
    taste,
)
from valmont.modules.assistant.application import AcceptedNotice
from valmont.modules.assistant.domain import (
    INFERRED_TTL,
    NOTICE_VERSION,
    InvalidTaste,
    Mode,
    NoticeVersionMismatch,
    StoredCard,
    TasteKey,
    TasteStatus,
)

GUIDE = {"golpes": ("Golpes", "Evite los golpes.")}


def service(**rig_kwargs: object):  # noqa: ANN201
    rig = build_rig(**rig_kwargs)  # type: ignore[arg-type]
    return rig, build_memory_service(rig)


# --- state ---
def test_the_account_tag_is_the_documented_hash_and_not_the_user_id() -> None:
    _rig, memory = service()
    tag = memory.state(USER_A).account_tag
    assert tag == hashlib.sha256(f"valmont-assistant:{USER_A}".encode()).hexdigest()[:16]
    assert len(tag) == 16 and str(USER_A) not in tag
    assert memory.state(USER_B).account_tag != tag


def test_state_reports_flags_notice_care_tastes_and_chat() -> None:
    rig, memory = service(care=GUIDE)
    rig.tastes.seed(
        USER_A,
        taste(TasteKey.STYLE, "classic"),
        taste(TasteKey.USAGE, None, TasteStatus.REJECTED),
        taste(
            TasteKey.MATERIALS,
            ["steel"],
            TasteStatus.INFERRED,
            updated_at=NOW - INFERRED_TTL - timedelta(days=1),
        ),
    )
    rig.conversations.seed(USER_A, [stored("user", "hola")])
    state = memory.state(USER_A)
    assert state.enabled is True
    assert state.notice_current == NOTICE_VERSION
    assert state.notice_accepted is not None and state.notice_accepted.version == NOTICE_VERSION
    assert state.care_available is True
    assert [t.key for t in state.care_topics] == ["golpes"]
    assert state.taste_count == 1  # ni el rechazado ni el caducado cuentan
    assert state.has_conversation is True


def test_state_without_notice_guide_or_chat() -> None:
    rig = build_rig(notice_accepted=False)
    state = build_memory_service(rig, enabled=False).state(USER_A)
    assert state.enabled is False
    assert state.notice_accepted is None
    assert state.care_available is False and state.care_topics == ()
    assert (state.taste_count, state.has_conversation) == (0, False)


def test_an_old_notice_version_is_not_reported_as_accepted() -> None:
    rig = build_rig(notice_accepted=False)
    rig.notices.rows[USER_A] = [AcceptedNotice("0", NOW)]
    assert build_memory_service(rig).state(USER_A).notice_accepted is None


def test_state_of_one_user_never_reflects_another() -> None:
    rig, memory = service()
    rig.tastes.seed(USER_B, taste(TasteKey.STYLE, "classic"))
    rig.conversations.seed(USER_B, [stored("user", "hola")])
    state = memory.state(USER_A)
    assert (state.taste_count, state.has_conversation) == (0, False)


# --- Aviso (R10, CA-ASSISTANT-34) ---
def test_accepting_the_current_notice_stores_the_evidence_for_that_user_only() -> None:
    rig = build_rig(notice_accepted=False)
    memory = build_memory_service(rig)
    accepted = memory.accept_notice(USER_A, NOTICE_VERSION)
    assert (accepted.version, accepted.accepted_at) == (NOTICE_VERSION, NOW)
    assert rig.notices.accepts == [(USER_A, NOTICE_VERSION)]
    assert rig.notices.accepted(USER_B) == ()


def test_accepting_the_notice_twice_is_idempotent() -> None:
    rig = build_rig(notice_accepted=False)
    memory = build_memory_service(rig)
    first = memory.accept_notice(USER_A, NOTICE_VERSION)
    rig.clock.advance(timedelta(hours=1))
    assert memory.accept_notice(USER_A, NOTICE_VERSION) == first
    assert len(rig.notices.accepted(USER_A)) == 1


@pytest.mark.parametrize("version", ["0", "1", "3", "", "2 ", "02"])
def test_another_version_is_a_mismatch_and_nothing_is_stored(version: str) -> None:
    rig = build_rig(notice_accepted=False)
    with pytest.raises(NoticeVersionMismatch) as raised:
        build_memory_service(rig).accept_notice(USER_A, version)
    assert raised.value.current_version == NOTICE_VERSION
    assert rig.notices.accepts == []


# --- Gustos: confirmar (R6, CA-ASSISTANT-10, 11) ---
def test_confirming_validates_and_stores_a_confirmed_taste_for_the_user() -> None:
    rig, memory = service()
    result = memory.confirm_taste(USER_A, TasteKey.BUDGET_MAX, 3_000_000)
    assert (result.key, result.value, result.status) == (
        TasteKey.BUDGET_MAX,
        3_000_000,
        TasteStatus.CONFIRMED,
    )
    assert result.evidence is None and result.expires_at is None
    assert rig.tastes.confirmed_calls == [(USER_A, TasteKey.BUDGET_MAX, 3_000_000)]


def test_confirming_over_an_inferred_or_rejected_taste_makes_it_confirmed() -> None:
    rig, memory = service()
    rig.tastes.seed(USER_A, taste(TasteKey.STYLE, "classic", TasteStatus.INFERRED))
    rig.tastes.seed(USER_A, taste(TasteKey.USAGE, None, TasteStatus.REJECTED))
    memory.confirm_taste(USER_A, TasteKey.STYLE, "sporty")
    memory.confirm_taste(USER_A, TasteKey.USAGE, "daily")
    rows = rig.tastes.rows[USER_A]
    assert rows[TasteKey.STYLE].status is TasteStatus.CONFIRMED
    assert rows[TasteKey.USAGE].status is TasteStatus.CONFIRMED


@pytest.mark.parametrize(
    ("key", "value"),
    [
        (TasteKey.BUDGET_MAX, -1),
        (TasteKey.BUDGET_MAX, True),
        (TasteKey.STYLE, "gothic"),
        (TasteKey.USAGE, "religion"),
        (TasteKey.MATERIALS, ["Steel Case"]),
        (TasteKey.CASE_DIAMETER_MM_MAX, 99),
    ],
)
def test_confirming_an_invalid_value_is_rejected_and_nothing_is_written(
    key: TasteKey, value: object
) -> None:
    rig, memory = service()
    with pytest.raises(InvalidTaste):
        memory.confirm_taste(USER_A, key, value)
    assert rig.tastes.confirmed_calls == []


@pytest.mark.parametrize("key", ["religion", "age", "gender", "health"])
def test_confirming_a_key_outside_the_closed_list_is_rejected(key: str) -> None:
    rig, memory = service()
    with pytest.raises(InvalidTaste):
        memory.confirm_taste(USER_A, key, "x")  # type: ignore[arg-type]
    assert rig.tastes.confirmed_calls == []


def test_confirming_a_minimum_above_the_current_maximum_is_rejected() -> None:
    rig, memory = service()
    rig.tastes.seed(USER_A, taste(TasteKey.BUDGET_MAX, 1_000_000))
    with pytest.raises(InvalidTaste):
        memory.confirm_taste(USER_A, TasteKey.BUDGET_MIN, 2_000_000)
    assert rig.tastes.confirmed_calls == []


# --- Gustos: quitar, borrar, listar ---
def test_removing_an_inferred_taste_leaves_it_rejected_and_the_model_cannot_bring_it_back() -> None:
    rig = build_rig(
        submit_response(
            message="Entendido.",
            inferred=[{"key": "style", "value": "elegant", "evidence": "Otra vez elegante"}],
        )
    )
    rig.tastes.seed(USER_A, taste(TasteKey.STYLE, "classic", TasteStatus.INFERRED, evidence="e"))
    memory = build_memory_service(rig)
    memory.remove_taste(USER_A, TasteKey.STYLE)
    listed = memory.list_tastes(USER_A)
    assert [(t.key, t.status, t.value) for t in listed] == [
        (TasteKey.STYLE, TasteStatus.REJECTED, None)
    ]
    rig.ask("Algo elegante", mode=Mode.RECOMMENDATIONS)
    assert rig.tastes.inferred_calls == []


def test_removing_a_confirmed_taste_deletes_it() -> None:
    rig, memory = service()
    rig.tastes.seed(USER_A, taste(TasteKey.STYLE, "classic"))
    memory.remove_taste(USER_A, TasteKey.STYLE)
    assert memory.list_tastes(USER_A) == ()
    assert rig.tastes.removed == [(USER_A, TasteKey.STYLE)]


def test_removing_is_idempotent_and_only_touches_the_user() -> None:
    rig, memory = service()
    rig.tastes.seed(USER_B, taste(TasteKey.STYLE, "classic"))
    memory.remove_taste(USER_A, TasteKey.STYLE)
    memory.remove_taste(USER_A, TasteKey.STYLE)
    assert rig.tastes.rows[USER_B][TasteKey.STYLE].value == "classic"


def test_clearing_deletes_the_three_kinds_for_that_user_only() -> None:
    rig, memory = service()
    rig.tastes.seed(
        USER_A,
        taste(TasteKey.STYLE, "classic"),
        taste(TasteKey.USAGE, "daily", TasteStatus.INFERRED),
        taste(TasteKey.MATERIALS, None, TasteStatus.REJECTED),
    )
    rig.tastes.seed(USER_B, taste(TasteKey.STYLE, "sporty"))
    memory.clear_tastes(USER_A)
    memory.clear_tastes(USER_A)  # idempotente
    assert memory.list_tastes(USER_A) == ()
    assert [t.value for t in memory.list_tastes(USER_B)] == ["sporty"]


def test_listing_hides_expired_inferred_tastes() -> None:
    rig, memory = service()
    old = NOW - INFERRED_TTL - timedelta(minutes=1)
    rig.tastes.lax = True
    rig.tastes.seed(
        USER_A,
        taste(TasteKey.STYLE, "vintage", TasteStatus.INFERRED, updated_at=old),
        taste(TasteKey.USAGE, "daily"),
    )
    assert [t.key for t in memory.list_tastes(USER_A)] == [TasteKey.USAGE]


# --- Chat (R7) ---
def test_there_is_no_conversation_view_without_a_chat_and_deleting_is_idempotent() -> None:
    rig, memory = service()
    assert memory.conversation(USER_A) is None
    memory.delete_conversation(USER_A)
    memory.delete_conversation(USER_A)
    assert rig.conversations.deleted == [USER_A, USER_A]


def test_the_view_rereads_the_cards_from_the_database_and_drops_missing_ones() -> None:
    rig, memory = service()
    rig.conversations.seed(
        USER_A,
        [
            stored("user", "hola"),
            stored(
                "assistant",
                "mira",
                [
                    StoredCard("aurum", "Elegante."),
                    StoredCard("borrador", "x"),
                    StoredCard("agotado", "y"),
                ],
            ),
        ],
    )
    view = memory.conversation(USER_A)
    assert view is not None
    (user_msg, user_cards), (assistant_msg, cards) = view.messages
    assert user_cards == ()
    assert assistant_msg.content == "mira"
    assert [c.slug for c in cards] == ["aurum"]  # despublicado y agotado se omiten
    assert cards[0].price_cents == 8_450_000 and cards[0].reason == "Elegante."


def test_the_view_is_gone_after_24_hours_even_though_the_row_remains() -> None:
    rig, memory = service()
    rig.conversations.seed(USER_A, [stored("user", "hola")])
    rig.clock.advance(timedelta(hours=23, minutes=59))
    assert memory.conversation(USER_A) is not None
    rig.clock.advance(timedelta(minutes=2))
    assert memory.conversation(USER_A) is None
    assert USER_A in rig.conversations.rows  # sigue en disco hasta la purga
    assert memory.state(USER_A).has_conversation is False


# --- Exportación (RF08.12, CA-ASSISTANT-15, 16) ---
def test_the_export_has_only_the_data_of_the_requesting_user() -> None:
    rig, memory = service()
    rig.tastes.seed(USER_A, taste(TasteKey.STYLE, "classic"))
    rig.tastes.seed(USER_B, taste(TasteKey.USAGE, "SECRETO-DE-B", TasteStatus.CONFIRMED))
    rig.conversations.seed(USER_A, [stored("user", "mensaje de A")])
    rig.conversations.seed(USER_B, [stored("user", "MENSAJE-DE-B")])
    bundle = memory.export(USER_A)
    assert bundle.exported_at == NOW
    assert [t.key for t in bundle.tastes] == [TasteKey.STYLE]
    assert [n.version for n in bundle.notice_acceptances] == [NOTICE_VERSION]
    assert bundle.conversation is not None
    assert [m.content for m, _ in bundle.conversation.messages] == ["mensaje de A"]
    dump = repr(bundle)
    assert "SECRETO-DE-B" not in dump and "MENSAJE-DE-B" not in dump
    assert str(USER_B) not in dump


def test_the_export_includes_the_evidence_of_the_users_own_inferences() -> None:
    rig, memory = service()
    rig.tastes.seed(
        USER_A, taste(TasteKey.STYLE, "classic", TasteStatus.INFERRED, evidence="mi evidencia")
    )
    assert memory.export(USER_A).tastes[0].evidence == "mi evidencia"


def test_the_export_of_an_empty_account_is_empty() -> None:
    rig = build_rig(notice_accepted=False)
    bundle = build_memory_service(rig).export(USER_A)
    assert (bundle.tastes, bundle.notice_acceptances, bundle.conversation) == ((), (), None)
