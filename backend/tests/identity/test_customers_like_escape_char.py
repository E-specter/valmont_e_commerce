"""T-225f (verificación transversal) · la barra `/` que usa `ESCAPE` en la búsqueda de clientes
también es literal: sin escaparla, `a/x` casaría con `ax` y `a/` se leería como `a%` (IDENTITY-R17).
Una mutación que quitara la barra del escape sobrevivía a test_customers_persistence."""

import pytest
from sqlalchemy.orm import Session

from tests.identity.customers_helpers import letters, seed_person
from valmont.modules.identity.adapters.persistence import SqlCustomerDirectory
from valmont.modules.identity.application import CustomerQuery

pytestmark = pytest.mark.integration


def search(session: Session, q: str):
    return SqlCustomerDirectory(session).search(CustomerQuery(q, None, 1, 20))


@pytest.mark.parametrize(
    ("literal", "decoy", "term"),
    [("{t}/x", "{t}x", "{t}/x"), ("{t}/x", "{t}Zx", "{t}/"), ("{t}x/", "{t}x", "x/")],
)
def test_the_escape_slash_in_q_is_literal(
    db_session: Session, literal: str, decoy: str, term: str
) -> None:
    label = letters()
    wanted = seed_person(db_session, full_name=literal.format(t=label))
    seed_person(db_session, full_name=decoy.format(t=label))

    page = search(db_session, term.format(t=label))

    assert [i.user_id for i in page.items] == [wanted] and page.total == 1
