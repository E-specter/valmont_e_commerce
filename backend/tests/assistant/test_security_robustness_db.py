"""T-186: valores extremos que entran por el cliente o por el modelo y no deben romper nada
(SPEC R6, R9, §7.5; CA-ASSISTANT-11, 18, 49). BD real. Datos ficticios."""

import json
from collections.abc import Callable

import pytest
from sqlalchemy import Engine

from tests.assistant.assistant_fakes import call, submit_response, tools_response
from tests.assistant.conftest import MERIDIANOS, Catalog
from tests.assistant.http_helpers import TASTE, Live, ModelProbe, assert_clean_reply, error_of, msg
from tests.assistant.persistence_helpers import count, rows, seed_taste
from tests.assistant.test_http_tastes_db import key_path
from tests.assistant.test_http_turns_db import new_member, script
from valmont.modules.assistant.domain import MEMORY_UNAVAILABLE_NOTE

pytestmark = pytest.mark.integration

MakeLive = Callable[..., Live]
JSON = {"content-type": "application/json"}
BIGINT_OVERFLOW = 2**63  # el primer entero que no cabe en un bigint


def digits(n: int) -> int:
    return 10 ** (n - 1)


# --- Presupuestos enormes por la API ------------------------------------------------------------
@pytest.mark.parametrize("n_digits", [20, 100, 395, 450, 1200])
@pytest.mark.parametrize("key", ["budget_min", "budget_max"])
def test_a_huge_budget_sent_by_the_customer_is_never_a_server_error(
    make_live: MakeLive, env: Engine, key: str, n_digits: int
) -> None:
    live = make_live()
    user = new_member(live)

    response = live.send(
        "PUT", key_path(key), user, content=f'{{"value": {digits(n_digits)}}}', headers=JSON
    )

    assert response.status_code < 500, (n_digits, response.text)
    assert "Traceback" not in response.text
    if response.status_code == 422:
        error_of(response, 422, "validation_error")
        assert count(env, "assistant_tastes", user) == 0


def test_the_budget_a_customer_can_save_never_breaks_the_degraded_recommendations(
    make_live: MakeLive, env: Engine
) -> None:
    """Un `budget_max` mayor que un bigint hacía fallar en silencio la consulta del degradado."""
    live = make_live(provider="off")
    user = new_member(live)
    seed_taste(env, user, "budget_max", "confirmed", value=digits(30))

    saved = live.send("PUT", key_path("budget_max"), user, json={"value": BIGINT_OVERFLOW})
    reply = live.say(user, msg("busco algo", "recommendations")).json()

    assert saved.status_code in (200, 422)
    assert_clean_reply(reply)
    assert reply["degraded_reason"] == "disabled"
    assert reply["cards"], "el degradado sigue mostrando relojes leídos de la BD"


def test_a_model_that_infers_an_absurd_budget_is_discarded_without_breaking_the_memory(
    make_live: MakeLive, fake_model: ModelProbe, env: Engine
) -> None:
    live = make_live()
    user = new_member(live)
    attempts = [
        {"key": "budget_max", "value": digits(450), "evidence": "dijo que le sobra el dinero"},
        {"key": "budget_min", "value": BIGINT_OVERFLOW, "evidence": "x"},
        {"key": "style", "value": "classic", "evidence": "pidió algo clásico"},
    ]
    script(fake_model, submit_response(message="Anotado.", inferred=attempts))

    reply = live.say(user, msg("quiero algo clásico", "recommendations")).json()

    assert reply["degraded"] is False
    assert MEMORY_UNAVAILABLE_NOTE not in reply["message"], (
        "una inferencia absurda no rompe la memoria"
    )
    stored = {
        k for (k,) in rows(env, "SELECT key FROM app.assistant_tastes WHERE user_id = :u", u=user)
    }
    assert "style" in stored and "budget_max" not in stored


def test_a_huge_number_in_a_tool_argument_is_a_tool_error_not_a_crash(
    make_live: MakeLive, fake_model: ModelProbe
) -> None:
    live = make_live()
    user = new_member(live)
    huge = [
        call("search_products", {"price_max_pen": digits(30)}),
        call("search_products", {"price_min_pen": BIGINT_OVERFLOW // 50}),
        call("search_products", {"price_max_pen": True}),
        call("search_products", {"limit": 10**9}),
        call("search_products", {"query": "x" * 5000}),
    ]
    script(fake_model, tools_response(*huge), submit_response(message="No encontré nada."))

    response = live.say(user, msg("busca", "product"))

    assert response.status_code == 200, response.text
    assert_clean_reply(response.json())
    results = fake_model.requests[1].messages[-len(huge) :]
    clamped, rejected = results[:2], results[2:]  # los precios enormes se acotan; lo demás es error
    assert all('"error": false' in (m.content or "") for m in clamped)
    assert all('"error": true' in (m.content or "") for m in rejected)


# --- R20: nunca más de 3 tarjetas, aunque se repitan o se recomienden de más ---------------------
def test_the_same_watch_recommended_three_times_is_one_card(
    make_live: MakeLive, fake_model: ModelProbe, catalog: Catalog
) -> None:
    live = make_live()
    user = new_member(live)
    slug = catalog.slug(MERIDIANOS[0])
    pick = {"slug": slug, "reason": "Me gusta."}
    script(
        fake_model,
        tools_response(call("search_products", {"query": "meridiano", "limit": 5})),
        submit_response(message="Mira.", recommendations=[pick, pick, pick]),
    )

    reply = live.say(user, msg("meridiano", "recommendations")).json()

    assert [c["slug"] for c in reply["cards"]] == [slug]


def test_four_different_recommendations_never_show_a_fourth_card(
    make_live: MakeLive, fake_model: ModelProbe, catalog: Catalog
) -> None:
    live = make_live()
    user = new_member(live)
    picks = [{"slug": catalog.slug(n), "reason": "Opción."} for n in MERIDIANOS[:4]]
    script(
        fake_model,
        tools_response(call("search_products", {"query": "meridiano", "limit": 5})),
        submit_response(message="Estos cuatro.", recommendations=picks),
        submit_response(message="Estos tres.", recommendations=picks[:3]),
    )

    reply = live.say(user, msg("meridiano", "recommendations")).json()

    assert len(reply["cards"]) == 3
    assert json.dumps(reply).count('"slug"') == 3


def test_the_taste_list_never_exceeds_the_eight_closed_keys(
    make_live: MakeLive, env: Engine
) -> None:
    live = make_live()
    user = new_member(live)
    for key in ("budget_min", "budget_max", "case_diameter_mm_min", "case_diameter_mm_max"):
        live.send("PUT", key_path(key), user, json={"value": 30 if "diam" in key else 1_000_000})
    live.send("PUT", key_path("style"), user, json={"value": "classic"})
    live.send("PUT", key_path("usage"), user, json={"value": "daily"})
    live.send("PUT", key_path("materials"), user, json={"value": ["ast-acero"]})
    live.send("PUT", key_path("movements"), user, json={"value": ["ast-automatico"]})

    listed = live.ok("GET", TASTE, user)["tastes"]

    assert len(listed) == 8 and {t["status"] for t in listed} == {"confirmed"}


# --- Tope exacto de los presupuestos por la API (E-A9) -------------------------------------------
@pytest.mark.parametrize("key", ["budget_min", "budget_max"])
def test_the_budget_ceiling_is_accepted_and_one_cent_more_is_422(
    make_live: MakeLive, env: Engine, key: str
) -> None:
    live = make_live()
    user = new_member(live)
    top = 2_147_483_647

    over = live.send("PUT", key_path(key), user, json={"value": top + 1})
    assert count(env, "assistant_tastes", user) == 0
    ok = live.send("PUT", key_path(key), user, json={"value": top})

    error_of(over, 422, "validation_error")
    assert ok.status_code == 200 and ok.json()["value"] == top


def test_a_saved_ceiling_budget_still_returns_degraded_cards(make_live: MakeLive) -> None:
    live = make_live(provider="off")
    user = new_member(live)
    live.send("PUT", key_path("budget_max"), user, json={"value": 2_147_483_647})

    reply = live.say(user, msg("busco algo", "recommendations")).json()

    assert reply["degraded_reason"] == "disabled" and reply["cards"]


@pytest.mark.parametrize("field", ["price_max_pen", "price_min_pen"])
@pytest.mark.parametrize("pesos", [21_474_837, 30_000_000, 10**12, 2**62])
def test_a_price_filter_above_the_int32_cents_range_still_searches(
    make_live: MakeLive, fake_model: ModelProbe, field: str, pesos: int
) -> None:
    """El argumento del modelo se limita al máximo de `price_cents`: no hay `tool_error`."""
    live = make_live()
    user = new_member(live)
    script(
        fake_model,
        tools_response(call("search_products", {field: pesos, "available_only": False})),
        submit_response(message="Listo."),
    )

    live.say(user, msg("busca", "product"))

    result = fake_model.requests[1].messages[-1].content or ""
    assert '"error": false' in result, result


def test_a_legacy_budget_row_above_the_ceiling_does_not_break_the_degraded_cards(
    make_live: MakeLive, env: Engine
) -> None:
    live = make_live(provider="off")
    user = new_member(live)
    seed_taste(env, user, "budget_max", "confirmed", value=2**40)

    reply = live.say(user, msg("busco algo", "recommendations")).json()

    assert reply["degraded_reason"] == "disabled" and reply["cards"]
