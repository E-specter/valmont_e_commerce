"""Casos de uso de Clientes (T-225a; UC-IDENTITY-09 y 10, IDENTITY-R15 a R20) con directorio y
registrador falsos, sin BD ni HTTP: `ListCustomers` delega; `GetCustomer` audita la apertura solo
si el perfil existe, con `after = {"scope": "profile"}` y sin datos personales (R18, P-IDENTITY-11).
Firmas de identity SPEC §15.4."""

from dataclasses import FrozenInstanceError
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest

from valmont.modules.audit.domain import AuditEntry
from valmont.modules.identity.application import (
    CustomerPage,
    CustomerQuery,
    GetCustomer,
    ListCustomers,
)
from valmont.modules.identity.domain import (
    ActorInfo,
    CurrentUser,
    CustomerDetail,
    CustomerNotFound,
    CustomerSummary,
    Profile,
    Role,
)

NOW = datetime(2026, 11, 29, 15, 0, tzinfo=UTC)
PERSONAL = ("Ana Torres", "ana.torres@example.com", "+51987654321", "1990-05-17")


def summary(**changes: object) -> CustomerSummary:
    fields = {
        "user_id": uuid4(),
        "full_name": "Ana Torres",
        "email": "ana.torres@example.com",
        "role": Role.CUSTOMER,
        "created_at": NOW,
        "order_count": 2,
    }
    return CustomerSummary(**{**fields, **changes})


def detail(user_id: UUID) -> CustomerDetail:
    profile = Profile(user_id, Role.CUSTOMER, NOW, NOW, full_name="Ana Torres")
    return CustomerDetail(profile=profile, email="ana.torres@example.com")


class FakeDirectory:
    def __init__(self, *, page: CustomerPage | None = None, found: CustomerDetail | None = None):
        self.page = page
        self.found = found
        self.searches: list[CustomerQuery] = []
        self.gets: list[UUID] = []

    def search(self, query: CustomerQuery) -> CustomerPage:
        self.searches.append(query)
        assert self.page is not None
        return self.page

    def get(self, user_id: UUID) -> CustomerDetail | None:
        self.gets.append(user_id)
        return self.found


class FakeRecorder:
    def __init__(self, error: Exception | None = None) -> None:
        self.entries: list[AuditEntry] = []
        self.error = error

    def record(self, entry: AuditEntry) -> None:
        if self.error is not None:
            raise self.error
        self.entries.append(entry)


# --- ListCustomers ----------------------------------------------------------------------------
def test_list_customers_returns_the_page_of_the_directory_for_the_same_query() -> None:
    page = CustomerPage(items=(summary(), summary(order_count=0)), total=2, page=1, page_size=20)
    directory = FakeDirectory(page=page)
    query = CustomerQuery(q="ana", role=Role.CUSTOMER, page=1, page_size=20)

    assert ListCustomers(directory)(query) is page
    assert directory.searches == [query]


def test_list_customers_does_not_need_a_recorder_and_never_audits() -> None:
    # D-069.3: el listado no se audita; ListCustomers ni siquiera recibe un AuditRecorder.
    with pytest.raises(TypeError):
        ListCustomers(FakeDirectory(), FakeRecorder())  # type: ignore[call-arg]


def test_domain_values_are_immutable() -> None:
    item = summary()

    with pytest.raises(FrozenInstanceError):
        item.email = "otro@example.com"  # type: ignore[misc]
    with pytest.raises(FrozenInstanceError):
        ActorInfo(uuid4(), "admin", None, None).role = "customer"  # type: ignore[misc]


# --- GetCustomer (IDENTITY-R18) ----------------------------------------------------------------
def test_get_customer_returns_the_detail_and_records_one_view_entry() -> None:
    admin, target = CurrentUser(uuid4(), Role.ADMIN), uuid4()
    found = detail(target)
    recorder = FakeRecorder()

    result = GetCustomer(FakeDirectory(found=found), recorder)(admin, target)

    assert result is found
    assert recorder.entries == [
        AuditEntry(
            "identity.customer_viewed",
            "profile",
            str(target),
            admin.user_id,
            "admin",
            after={"scope": "profile"},
        )
    ]


def test_the_view_entry_has_no_before_and_no_personal_data() -> None:
    admin, target = CurrentUser(uuid4(), Role.ADMIN), uuid4()
    recorder = FakeRecorder()

    GetCustomer(FakeDirectory(found=detail(target)), recorder)(admin, target)

    (entry,) = recorder.entries
    assert entry.before is None and entry.after == {"scope": "profile"}
    assert not any(secret in repr(entry) for secret in PERSONAL)


def test_an_unknown_customer_raises_not_found_and_records_nothing() -> None:
    recorder = FakeRecorder()

    with pytest.raises(CustomerNotFound):
        GetCustomer(FakeDirectory(found=None), recorder)(CurrentUser(uuid4(), Role.ADMIN), uuid4())

    assert recorder.entries == []


def test_opening_the_same_customer_twice_records_two_entries() -> None:
    admin, target = CurrentUser(uuid4(), Role.ADMIN), uuid4()
    recorder = FakeRecorder()
    use_case = GetCustomer(FakeDirectory(found=detail(target)), recorder)

    use_case(admin, target)
    use_case(admin, target)

    assert len(recorder.entries) == 2  # sin deduplicar


def test_an_admin_opening_their_own_profile_is_recorded_too() -> None:
    admin = CurrentUser(uuid4(), Role.ADMIN)
    recorder = FakeRecorder()

    GetCustomer(FakeDirectory(found=detail(admin.user_id)), recorder)(admin, admin.user_id)

    assert [(e.entity_id, e.actor_id) for e in recorder.entries] == [
        (str(admin.user_id), admin.user_id)
    ]


def test_if_the_recorder_fails_the_error_propagates_and_no_detail_is_returned() -> None:
    # "No hay lectura sin rastro": la excepción del registrador llega a quien llama.
    target = uuid4()
    boom = RuntimeError("fallo del registro")
    use_case = GetCustomer(FakeDirectory(found=detail(target)), FakeRecorder(error=boom))

    with pytest.raises(RuntimeError, match="fallo del registro"):
        use_case(CurrentUser(uuid4(), Role.ADMIN), target)


def test_the_requested_id_is_what_is_looked_up_and_what_is_audited_not_the_admin_id() -> None:
    admin, target = CurrentUser(uuid4(), Role.ADMIN), uuid4()
    directory, recorder = FakeDirectory(found=detail(target)), FakeRecorder()

    GetCustomer(directory, recorder)(admin, target)

    assert directory.gets == [target]
    assert recorder.entries[0].entity_id == str(target)
    assert recorder.entries[0].actor_id == admin.user_id != target
