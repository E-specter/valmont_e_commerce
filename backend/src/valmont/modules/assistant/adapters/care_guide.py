"""Guía oficial de cuidado (SPEC assistant §5.6, R17): archivo JSON versionado, sin modelo."""

import json
import logging
import re
import threading
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from valmont.modules.assistant.application import CareSection, CareTopic

logger = logging.getLogger("valmont.assistant")

CARE_GUIDE_PATH = Path(__file__).resolve().parents[1] / "content" / "care_guide.es.json"

_KEY_RE = re.compile(r"[a-z][a-z0-9_]{0,31}", re.ASCII)
_DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)
MAX_SECTIONS = 12


class InvalidCareGuide(Exception):
    """El archivo no cumple SPEC §5.6; el mensaje es un código fijo, nunca el contenido."""


@dataclass(frozen=True)
class CareGuideData:
    version: str
    reviewed_by: str
    reviewed_on: str
    sections: tuple[CareSection, ...]


def _text(obj: object, field: str, max_len: int, *, required: bool = True) -> str:
    if not isinstance(obj, str) or len(obj) > max_len or (required and not obj.strip()):
        raise InvalidCareGuide(f"invalid_{field}")
    return obj


def load_care_guide(path: Path) -> CareGuideData:
    """Lee y valida el archivo. Sin secciones es la plantilla vacía: guía pendiente, no error."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise InvalidCareGuide(f"unreadable_{type(exc).__name__}") from None
    if not isinstance(raw, dict) or not isinstance(raw.get("sections"), list):
        raise InvalidCareGuide("invalid_shape")
    sections = raw["sections"]
    if not sections:
        return CareGuideData("", "", "", ())
    if len(sections) > MAX_SECTIONS:
        raise InvalidCareGuide("too_many_sections")
    version = _text(raw.get("version"), "version", 32)
    reviewed_by = _text(raw.get("reviewed_by"), "reviewed_by", 80)
    reviewed_on = _text(raw.get("reviewed_on"), "reviewed_on", 10)
    if not _DATE_RE.fullmatch(reviewed_on):
        raise InvalidCareGuide("invalid_reviewed_on")
    try:
        date.fromisoformat(reviewed_on)
    except ValueError:
        raise InvalidCareGuide("invalid_reviewed_on") from None
    out: list[CareSection] = []
    for item in sections:
        if not isinstance(item, dict):
            raise InvalidCareGuide("invalid_section")
        key = item.get("key")
        if not isinstance(key, str) or not _KEY_RE.fullmatch(key):
            raise InvalidCareGuide("invalid_key")
        if any(s.key == key for s in out):
            raise InvalidCareGuide("duplicate_key")
        title = _text(item.get("title"), "title", 60)
        body = _text(item.get("body"), "body", 1500)
        if "<" in body or ">" in body:
            raise InvalidCareGuide("invalid_body")
        out.append(CareSection(key, title, body))
    return CareGuideData(version, reviewed_by, reviewed_on, tuple(out))


class FileCareGuide:
    """`CareGuide` sobre el archivo; lo relee si cambia su fecha de modificación. Un archivo
    inválido deja la guía pendiente y registra la causa, sin detener el arranque."""

    def __init__(self, path: Path = CARE_GUIDE_PATH) -> None:
        self._path = path
        self._lock = threading.Lock()
        self._stamp: int | None = -1  # centinela: la primera lectura siempre carga
        self._data = CareGuideData("", "", "", ())
        self._refresh()

    def _refresh(self) -> CareGuideData:
        with self._lock:
            try:
                stamp = self._path.stat().st_mtime_ns
            except OSError:
                stamp = None
            if stamp == self._stamp:
                return self._data
            try:
                self._data = load_care_guide(self._path)
            except InvalidCareGuide as exc:
                logger.warning("care guide pending: %s", exc)
                self._data = CareGuideData("", "", "", ())
            self._stamp = stamp
            return self._data

    @property
    def available(self) -> bool:
        return bool(self._refresh().sections)

    def topics(self) -> tuple[CareTopic, ...]:
        return tuple(CareTopic(s.key, s.title) for s in self._refresh().sections)

    def section(self, key: str) -> CareSection | None:
        return next((s for s in self._refresh().sections if s.key == key), None)

    def source(self) -> tuple[str, str] | None:
        data = self._refresh()
        return (data.version, data.reviewed_on) if data.sections else None
