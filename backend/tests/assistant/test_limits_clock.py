"""SystemClock (T-184): UTC con zona y día de Lima (UTC-5 fijo) igual que America/Lima."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from valmont.modules.assistant.adapters.clock import SystemClock
from valmont.modules.identity.domain import lima_today as identity_lima_today

LIMA = ZoneInfo("America/Lima")
SAMPLE_DAYS = (
    date(2000, 1, 1),
    date(2000, 2, 29),
    date(2000, 6, 30),
    date(2026, 11, 28),
    date(2026, 12, 31),
    date(2099, 12, 31),
)
HOURS = (0, 4, 5, 6, 12, 18, 19, 23)


def test_now_is_aware_utc_and_current() -> None:
    before = datetime.now(UTC)
    got = SystemClock().now()
    after = datetime.now(UTC)
    assert got.tzinfo is not None and got.utcoffset() == timedelta(0)
    assert before <= got <= after


def test_lima_today_is_the_current_lima_date() -> None:
    before = datetime.now(LIMA).date()
    got = SystemClock().lima_today()
    after = datetime.now(LIMA).date()
    assert before <= got <= after


@pytest.mark.parametrize("day", SAMPLE_DAYS)
def test_lima_today_matches_zoneinfo_and_the_identity_helper(
    day: date, monkeypatch: pytest.MonkeyPatch
) -> None:
    for hour in HOURS:
        for minute, second in ((0, 0), (59, 59)):  # incluye 04:59:59Z y 05:00:00Z
            fixed = datetime(day.year, day.month, day.day, hour, minute, second, tzinfo=UTC)
            monkeypatch.setattr(SystemClock, "now", lambda self, fixed=fixed: fixed)
            expected = fixed.astimezone(LIMA).date()
            assert SystemClock().lima_today() == expected
            assert identity_lima_today(fixed) == expected
