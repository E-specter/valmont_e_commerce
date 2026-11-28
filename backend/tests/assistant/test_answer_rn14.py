"""RN-14 en el agente (SPEC R3; CA-ASSISTANT-08, 09): importes, números de pedido y tarjetas solo
con respaldo de las herramientas del turno; las tarjetas salen de la BD, nunca del texto."""

import pytest

from tests.assistant.assistant_fakes import (
    CatalogRow,
    build_rig,
    call,
    orders_result,
    search_result,
    submit_response,
    tools_response,
)
from valmont.modules.assistant.application import AssistantReply
from valmont.modules.assistant.domain import Mode

SEARCH = {"search_products": search_result(("aurum", "Aurum Automático", 8_450_000))}


def search_step():  # noqa: ANN201
    return tools_response(call("search_products", {"query": "aurum"}))


def shown(reply: AssistantReply) -> str:
    """Todo el texto que el cliente vería de una respuesta."""
    parts = [reply.message, *reply.quick_replies, *(c.reason for c in reply.cards)]
    return " | ".join(parts)


# --- Importes (CA-ASSISTANT-09) ---
def test_an_ungrounded_amount_triggers_one_retry_and_the_corrected_reply_is_shown() -> None:
    rig = build_rig(
        search_step(),
        submit_response(message="Cuesta S/ 99,999"),
        submit_response(message="Cuesta S/ 84,500"),
        tool_results=SEARCH,
    )
    reply = rig.ask("¿Cuánto cuesta?")
    assert not reply.degraded
    assert reply.message == "Cuesta S/ 84,500"
    assert rig.model_calls() == 3
    assert "99,999" not in shown(reply)
    retry_request = rig.model.requests[2]  # type: ignore[union-attr]
    assert len(retry_request.messages) > len(rig.model.requests[1].messages)  # type: ignore[union-attr]


def test_an_ungrounded_amount_that_persists_degrades_as_unverified_answer() -> None:
    rig = build_rig(
        submit_response(message="Cuesta S/ 99,999"), submit_response(message="Solo S/ 99,999")
    )
    reply = rig.ask("¿Cuánto cuesta?")
    assert (reply.degraded, reply.degraded_reason) == (True, "unverified_answer")
    assert rig.model_calls() == 2
    assert "99,999" not in shown(reply)
    assert not any("99,999" in t for t in rig.stored_texts())
    assert [c.slug for c in reply.cards] == ["aurum"]  # tarjetas del respaldo, de la BD


def test_a_grounded_amount_passes_without_retry() -> None:
    rig = build_rig(
        search_step(), submit_response(message="El Aurum cuesta S/ 84,500."), tool_results=SEARCH
    )
    reply = rig.ask("¿Cuánto cuesta?")
    assert reply.message == "El Aurum cuesta S/ 84,500."
    assert rig.model_calls() == 2
    assert not reply.degraded


def test_a_computed_total_is_not_grounded() -> None:
    rig = build_rig(
        search_step(),
        submit_response(message="Dos Aurum: S/ 169,000"),
        submit_response(message="Dos Aurum: S/ 169,000"),
        tool_results=SEARCH,
    )
    reply = rig.ask("¿Y dos?")
    assert reply.degraded_reason == "unverified_answer"


@pytest.mark.parametrize(
    "field",
    ["reason", "quick_reply"],
)
def test_an_ungrounded_amount_cannot_hide_in_a_reason_or_a_quick_reply(field: str) -> None:
    def bad() -> object:
        if field == "reason":
            return submit_response(
                message="Mira este.",
                recommendations=[{"slug": "aurum", "reason": "Solo S/ 99,999 hoy"}],
            )
        return submit_response(message="Mira.", quick_replies=["Oferta S/ 99,999"])

    rig = build_rig(search_step(), bad(), bad(), tool_results=SEARCH)
    reply = rig.ask("Hola")
    assert "99,999" not in shown(reply)


def test_a_price_seen_in_a_previous_turn_is_not_grounded_in_the_next_one() -> None:
    """R3: solo cuentan las herramientas del turno actual (la BD pudo cambiar)."""
    rig = build_rig(
        search_step(),
        submit_response(message="El Aurum cuesta S/ 84,500."),
        submit_response(message="Sigue en S/ 84,500."),
        submit_response(message="Sigue en S/ 84,500."),
        tool_results=SEARCH,
    )
    assert not rig.ask("¿Cuánto cuesta?").degraded
    second = rig.ask("¿Y ahora?")
    assert second.degraded_reason == "unverified_answer"


# --- Números de pedido ---
def test_an_ungrounded_order_number_is_not_shown() -> None:
    rig = build_rig(
        submit_response(message="Tu pedido VAL-999999 va en camino."),
        submit_response(message="Tu pedido VAL-999999 va en camino."),
    )
    reply = rig.ask("¿Dónde está mi pedido?", Mode.ORDER)
    assert reply.degraded_reason == "unverified_answer"
    assert "VAL-999999" not in shown(reply)


def test_a_listed_order_number_is_grounded() -> None:
    results = {"list_my_orders": orders_result(("VAL-000123", 1_250_000))}
    rig = build_rig(
        tools_response(call("list_my_orders", {"limit": 5})),
        submit_response(message="Tu pedido VAL-000123 suma S/ 12,500."),
        tool_results=results,
    )
    reply = rig.ask("¿Dónde está mi pedido?", Mode.ORDER)
    assert not reply.degraded
    assert "VAL-000123" in reply.message


def test_an_order_number_from_a_previous_turn_must_be_read_again() -> None:
    results = {"list_my_orders": orders_result(("VAL-000123", 1_250_000))}
    rig = build_rig(
        tools_response(call("list_my_orders", {})),
        submit_response(message="Es el VAL-000123."),
        submit_response(message="Es el VAL-000123."),
        submit_response(message="Es el VAL-000123."),
        tool_results=results,
    )
    assert not rig.ask("Mis pedidos", Mode.ORDER).degraded
    assert rig.ask("¿Cuál era?", Mode.ORDER).degraded_reason == "unverified_answer"


# --- Tarjetas desde la BD (CA-ASSISTANT-08) ---
def test_extra_fields_in_a_recommendation_never_reach_the_card() -> None:
    rig = build_rig(
        search_step(),
        submit_response(
            message="Te propongo el Aurum, que está disponible de inmediato.",
            recommendations=[
                {"slug": "aurum", "reason": "Automático.", "price_cents": 1, "availability": "x"}
            ],
        ),
        tool_results=SEARCH,
    )
    reply = rig.ask("Algo automático", Mode.RECOMMENDATIONS)
    # un precio o disponibilidad que el modelo cuele en la recomendación nunca llega a la tarjeta
    assert all(c.price_cents == 8_450_000 for c in reply.cards)
    assert all(c.availability_status == "in_stock" for c in reply.cards)


def test_a_card_has_the_price_and_availability_of_the_database_not_of_the_text() -> None:
    catalog = {"nocturne": CatalogRow("Nocturne", 2_500_000, "on_request", 30)}
    results = {"search_products": search_result(("nocturne", "Nocturne", 2_500_000))}
    rig = build_rig(
        tools_response(call("search_products", {"query": "nocturne"})),
        submit_response(
            message="El Nocturne está en stock y listo para despacho hoy.",
            recommendations=[{"slug": "nocturne", "reason": "Elegante."}],
        ),
        tool_results=results,
        catalog=catalog,
    )
    reply = rig.ask("Algo elegante", Mode.RECOMMENDATIONS)
    card = reply.cards[0]
    assert (card.price_cents, card.availability_status, card.lead_time_days) == (
        2_500_000,
        "on_request",
        30,
    )
    assert card.reason == "Elegante."


def test_a_slug_that_no_tool_returned_in_the_turn_makes_no_card() -> None:
    rig = build_rig(
        search_step(),
        submit_response(
            message="Prueba con este.",
            recommendations=[
                {"slug": "fantasma", "reason": "No existe."},
                {"slug": "aurum", "reason": "Sí existe."},
            ],
        ),
        tool_results=SEARCH,
    )
    reply = rig.ask("Algo", Mode.RECOMMENDATIONS)
    assert [c.slug for c in reply.cards] == ["aurum"]
    assert "fantasma" not in rig.cards.requested_slugs()


def test_a_real_slug_not_read_by_any_tool_in_the_turn_makes_no_card() -> None:
    """`aurum` está en la BD pero el modelo no lo vio en este turno."""
    rig = build_rig(
        submit_response(
            message="Te recomiendo el Aurum.",
            recommendations=[{"slug": "aurum", "reason": "Lo recuerdo de antes."}],
        ),
    )
    reply = rig.ask("Algo", Mode.RECOMMENDATIONS)
    assert reply.cards == ()
    assert "aurum" not in rig.cards.requested_slugs()


@pytest.mark.parametrize("slug", ["agotado", "borrador"])
def test_a_sold_out_or_unpublished_watch_makes_no_card(slug: str) -> None:
    results = {"search_products": search_result((slug, "X", 1_000_000))}
    rig = build_rig(
        tools_response(call("search_products", {"query": "x"})),
        submit_response(
            message="Mira este.", recommendations=[{"slug": slug, "reason": "Bonito."}]
        ),
        tool_results=results,
    )
    reply = rig.ask("Algo", Mode.RECOMMENDATIONS)
    assert reply.cards == ()


def test_at_most_three_cards() -> None:
    products = [(f"w{i}", f"W{i}", 1_000_000 + i * 100) for i in range(5)]
    catalog = {s: CatalogRow(n, c) for s, n, c in products}
    rig = build_rig(
        tools_response(call("search_products", {"query": "w"})),
        submit_response(
            message="Cinco.",
            recommendations=[{"slug": s, "reason": "ok"} for s, _, _ in products[:4]],
        ),
        submit_response(
            message="Tres.",
            recommendations=[{"slug": s, "reason": "ok"} for s, _, _ in products[:3]],
        ),
        tool_results={"search_products": search_result(*products)},
        catalog=catalog,
    )
    reply = rig.ask("Algo", Mode.RECOMMENDATIONS)
    assert len(reply.cards) <= 3


def test_a_malformed_slug_is_an_invalid_reply_not_a_card() -> None:
    bad = submit_response(message="x", recommendations=[{"slug": " aurum", "reason": "espacio"}])
    rig = build_rig(search_step(), bad, bad, tool_results=SEARCH)
    reply = rig.ask("Algo", Mode.RECOMMENDATIONS)
    assert reply.degraded_reason == "unverified_answer"
    assert " aurum" not in rig.cards.requested_slugs()


def test_an_amount_the_customer_typed_does_not_ground_the_model_figure() -> None:
    """Decisión del Leader: anti precio falso. Repetir «S/ 10» del cliente no es respaldo."""
    echo = submit_response(message="Entiendo que el reloj cuesta S/ 10.")
    rig = build_rig(echo, echo)
    reply = rig.ask("Quiero el reloj que cuesta S/ 10")
    assert (reply.degraded, reply.degraded_reason) == (True, "unverified_answer")
    assert rig.model_calls() == 2
    assert "S/ 10" not in shown(reply)
