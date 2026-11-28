from datetime import UTC, date, datetime, timedelta, timezone

# Lima no tiene horario de verano desde 1994: un desfase fijo evita depender de tzdata.
_LIMA = timezone(timedelta(hours=-5), "America/Lima")


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(UTC)

    def lima_today(self) -> date:
        return self.now().astimezone(_LIMA).date()
