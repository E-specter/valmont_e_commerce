"""Purga física de la memoria caducada del asistente (SPEC assistant §6.5).

    uv run python -m valmont.scripts.purge_assistant [--apply] [--json]

Sin --apply solo informa. Con --apply borra los chats con `expires_at <= ahora` y los gustos
`inferred` caducados. Salida 0 = correcto, 1 = error de BD. Imprime solo conteos.
"""

import argparse
import json
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy import create_engine, delete, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from valmont.modules.assistant.adapters.persistence import (
    AssistantConversationRow as Chat,
)
from valmont.modules.assistant.adapters.persistence import AssistantTasteRow as Taste
from valmont.shared.config import get_settings

EXIT_OK, EXIT_FAILED = 0, 1


@dataclass(frozen=True)
class PurgeReport:
    conversations: int
    inferred_tastes: int


def purge(session: Session, now: datetime, *, apply: bool) -> PurgeReport:
    """No hace commit: la transacción es de quien llama."""
    chats = Chat.expires_at <= now
    tastes = (Taste.status == "inferred") & (Taste.expires_at <= now)
    if apply:
        return PurgeReport(
            session.execute(delete(Chat).where(chats)).rowcount,
            session.execute(delete(Taste).where(tastes)).rowcount,
        )
    return PurgeReport(
        session.scalar(select(func.count()).select_from(Chat).where(chats)) or 0,
        session.scalar(select(func.count()).select_from(Taste).where(tastes)) or 0,
    )


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--apply", action="store_true", help="borra de verdad (por defecto, no)")
    parser.add_argument("--json", action="store_true", help="informe en una línea JSON")
    args = parser.parse_args(argv)

    try:
        engine = create_engine(
            get_settings().database_url, connect_args={"connect_timeout": 10}, hide_parameters=True
        )
        with Session(engine) as session, session.begin():
            report = purge(session, datetime.now(UTC), apply=args.apply)
    except SQLAlchemyError:
        print("ERROR: la base de datos no responde o rechazó la purga.", file=sys.stderr)
        return EXIT_FAILED

    mode = "apply" if args.apply else "dry-run"
    if args.json:
        print(
            json.dumps(
                {
                    "mode": mode,
                    "conversations": report.conversations,
                    "inferred_tastes": report.inferred_tastes,
                }
            )
        )
    else:
        print(
            f"[{mode}] {report.conversations} chats caducados, "
            f"{report.inferred_tastes} gustos inferidos caducados"
        )
    return EXIT_OK


if __name__ == "__main__":
    sys.exit(main())
