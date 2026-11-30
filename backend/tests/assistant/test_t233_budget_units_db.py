"""T-233 con la BD real: el presupuesto que infiere el modelo (soles enteros) llega a «mis gustos»
en céntimos, y el `PUT` de confirmación del cliente sigue interpretándose en céntimos."""

from collections.abc import Callable

import pytest
from sqlalchemy import Engine

from tests.assistant.assistant_fakes import submit_response
from tests.assistant.http_helpers import Live, ModelProbe, msg
from tests.assistant.test_http_tastes_db import key_path, tastes_of
from tests.assistant.test_http_turns_db import new_member, script

pytestmark = pytest.mark.integration

MakeLive = Callable[..., Live]
EVIDENCE = "Dijo: por debajo de S/ 50 000"


def test_an_inferred_budget_in_soles_is_listed_in_cents(
    make_live: MakeLive, fake_model: ModelProbe, env: Engine
) -> None:
    live = make_live()
    user = new_member(live)
    script(
        fake_model,
        submit_response(
            message="Anotado.",
            inferred=[{"key": "budget_max", "value": 50_000, "evidence": EVIDENCE}],
        ),
    )

    reply = live.say(user, msg("busco algo por debajo de S/ 50 000")).json()

    budget = tastes_of(live, user)["budget_max"]
    assert budget["status"] == "inferred" and budget["value"] == 5_000_000
    assert [t["value"] for t in reply["tastes"] if t["key"] == "budget_max"] == [5_000_000]


def test_an_inferred_budget_over_the_ceiling_after_multiplying_is_not_persisted(
    make_live: MakeLive, fake_model: ModelProbe, env: Engine
) -> None:
    live = make_live()
    user = new_member(live)
    script(
        fake_model,
        submit_response(
            message="Anotado.",
            inferred=[{"key": "budget_max", "value": 21_474_837, "evidence": EVIDENCE}],
        ),
    )

    live.say(user, msg("tengo todo el dinero del mundo"))

    assert "budget_max" not in tastes_of(live, user)


def test_a_float_inferred_budget_is_not_persisted(
    make_live: MakeLive, fake_model: ModelProbe, env: Engine
) -> None:
    live = make_live()
    user = new_member(live)
    script(
        fake_model,
        submit_response(
            message="Anotado.",
            inferred=[{"key": "budget_max", "value": 50_000.5, "evidence": EVIDENCE}],
        ),
    )

    live.say(user, msg("unos cincuenta mil"))

    assert "budget_max" not in tastes_of(live, user)


@pytest.mark.parametrize("sent", [50_000, 5_000_000])
def test_the_customers_put_stays_in_cents_and_is_not_scaled(
    make_live: MakeLive, env: Engine, sent: int
) -> None:
    live = make_live()
    user = new_member(live)

    response = live.send("PUT", key_path("budget_max"), user, json={"value": sent})

    assert response.status_code == 200
    assert response.json()["value"] == sent
    stored = tastes_of(live, user)["budget_max"]
    assert stored["status"] == "confirmed" and stored["value"] == sent


def test_the_put_confirms_the_inferred_budget_with_the_cents_value_unchanged(
    make_live: MakeLive, fake_model: ModelProbe, env: Engine
) -> None:
    live = make_live()
    user = new_member(live)
    script(
        fake_model,
        submit_response(
            message="Anotado.",
            inferred=[{"key": "budget_max", "value": 50_000, "evidence": EVIDENCE}],
        ),
    )
    live.say(user, msg("busco algo por debajo de S/ 50 000"))
    assert tastes_of(live, user)["budget_max"]["value"] == 5_000_000

    live.send("PUT", key_path("budget_max"), user, json={"value": 5_000_000})

    confirmed = tastes_of(live, user)["budget_max"]
    assert confirmed["status"] == "confirmed" and confirmed["value"] == 5_000_000
