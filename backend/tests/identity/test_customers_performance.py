"""Rendimiento del listado de Clientes (CA-IDENTITY-32, identity SPEC §15.5): con 5 000 perfiles y
sus usuarios de Auth, el listado con y sin `q` responde en menos de 300 ms y consulta `app.orders`
una sola vez (P-IDENTITY-10 = D). Se mide la mediana de 5 ejecuciones tras una de calentamiento
(el criterio es de régimen estable; una sola muestra dependería del ruido de la máquina). Todo en
la transacción de la prueba: nada queda en la BD."""

import statistics
import time
from collections.abc import Callable
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from tests.identity import customers_helpers as helpers
from tests.identity.customers_helpers import CUSTOMERS, CustomerShop, bulk_people, captured, letters
from tests.orders.orders_read_helpers import make_order
from valmont.modules.identity.adapters.persistence import SqlCustomerDirectory
from valmont.modules.identity.application import CustomerQuery
from valmont.modules.identity.domain import Role

pytestmark = pytest.mark.integration

cshop = helpers.cshop
PROFILES = 5000
LIMIT_SECONDS = 0.3


def median_seconds(call: Callable[[], Any], runs: int = 5) -> float:
    call()  # calentamiento: plan, caché de la BD y del intérprete
    samples = []
    for _ in range(runs):
        started = time.perf_counter()
        call()
        samples.append(time.perf_counter() - started)
    return statistics.median(samples)


@pytest.fixture
def big(db_session: Session) -> str:
    label = letters()
    bulk_people(
        db_session, PROFILES, name_prefix=f"Cliente {label}", email_domain=f"{label}.example.com"
    )
    db_session.execute(text("ANALYZE app.profiles"))
    return label


def test_the_5000_profiles_are_really_there(db_session: Session, big: str) -> None:
    count = text("SELECT count(*) FROM app.profiles p JOIN app.auth_emails e USING (user_id)")

    assert db_session.scalar(count) >= PROFILES


@pytest.mark.parametrize(
    "q",
    [
        None,
        "{label}",
        "cliente {label} 4999",
        "u2500@{label}.example.com",
        "{label}.example",
        "zzzz-sin",
    ],
)
def test_the_listing_with_and_without_q_answers_under_300_ms(
    db_session: Session, big: str, q: str | None
) -> None:
    term = None if q is None else q.format(label=big)
    directory = SqlCustomerDirectory(db_session)

    elapsed = median_seconds(lambda: directory.search(CustomerQuery(term, None, 1, 20)))

    assert elapsed < LIMIT_SECONDS, f"{elapsed * 1000:.0f} ms con q={term!r}"


def test_a_deep_page_and_the_role_filter_also_answer_under_300_ms(
    db_session: Session, big: str
) -> None:
    directory = SqlCustomerDirectory(db_session)

    deep = median_seconds(lambda: directory.search(CustomerQuery(big, None, 100, 50)))
    admins = median_seconds(lambda: directory.search(CustomerQuery(big, Role.ADMIN, 1, 50)))

    assert deep < LIMIT_SECONDS and admins < LIMIT_SECONDS


def test_one_listing_queries_orders_exactly_once_whatever_the_page_size(
    db_session: Session, big: str
) -> None:
    directory = SqlCustomerDirectory(db_session)
    first = directory.search(CustomerQuery(big, None, 1, 50)).items[:3]
    for item in first:
        make_order(db_session, item.user_id, status="pagado")

    with captured(db_session) as statements:
        page = directory.search(CustomerQuery(big, None, 1, 50))

    assert len(page.items) == 50
    assert len([s for s in statements if "app.orders" in s]) == 1  # sin N+1
    assert len(statements) <= 3  # recuento, página y pedidos
    assert sorted(i.order_count for i in page.items)[-3:] == [1, 1, 1]


def test_the_http_listing_answers_under_300_ms_with_5000_profiles(
    cshop: CustomerShop, big: str
) -> None:
    admin = cshop.admin()

    def call(**params: Any) -> None:
        response = cshop.client.get(CUSTOMERS, headers=helpers.auth(admin), params=params)
        assert response.status_code == 200 and response.json()["total"] >= 1

    assert median_seconds(lambda: call()) < LIMIT_SECONDS
    assert median_seconds(lambda: call(q=big)) < LIMIT_SECONDS
    assert median_seconds(lambda: call(q=f"u77@{big}.example.com")) < LIMIT_SECONDS
