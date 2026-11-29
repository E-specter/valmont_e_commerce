"""La guía oficial de cuidado (T-182; SPEC R17, §5.6; CA-ASSISTANT-27, 28, 29).

Archivos de prueba en `tmp_path`; la guía real (`content/care_guide.es.json`) la llena T-199, así
que
aquí solo se comprueba que existe y que su estructura es válida, no su contenido.
"""

import json
import logging
import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import pytest

from tests.assistant.assistant_fakes import USER_A
from tests.assistant.tools_helpers import context, dump
from valmont.modules.assistant.adapters.care_guide import (
    CARE_GUIDE_PATH,
    FileCareGuide,
    InvalidCareGuide,
    load_care_guide,
)
from valmont.modules.assistant.adapters.tools import Builders, ReadToolExecutor
from valmont.modules.assistant.application import CareGuide
from valmont.modules.assistant.domain import Mode

BODY = "Evita los golpes fuertes y los campos magnéticos intensos."
SECRET_BODY = "CONTENIDO-OFICIAL-PRIVADO-8841"


def section(key: str = "golpes", **changes: object) -> dict[str, object]:
    return {"key": key, "title": "Golpes", "body": BODY, **changes}


def guide_json(*sections: dict[str, object], **header: object) -> dict[str, object]:
    base: dict[str, object] = {
        "version": "2026.1",
        "reviewed_by": "Equipo técnico Valmont",
        "reviewed_on": "2026-11-20",
        "sections": list(sections) if sections else [section()],
    }
    return {**base, **header}


@pytest.fixture
def write(tmp_path: Path) -> Callable[..., Path]:
    counter = {"n": 0}

    def _write(content: object, name: str = "care.json") -> Path:
        path = tmp_path / name
        raw = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)
        path.write_text(raw, encoding="utf-8")
        counter["n"] += 1
        stamp = 1_700_000_000 + counter["n"] * 10  # cada escritura cambia la fecha de modificación
        os.utime(path, (stamp, stamp))
        return path

    return _write


def pending(guide: CareGuide) -> bool:
    return not guide.available and guide.topics() == () and guide.section("golpes") is None


# --- El archivo del repositorio ----------------------------------------------------------------
def test_the_shipped_guide_file_exists_is_valid_json_and_has_the_template_keys() -> None:
    assert CARE_GUIDE_PATH.name == "care_guide.es.json"
    assert CARE_GUIDE_PATH.parent.name == "content"
    data = json.loads(CARE_GUIDE_PATH.read_text(encoding="utf-8"))
    assert {"version", "reviewed_by", "reviewed_on", "sections"} <= set(data)
    assert isinstance(data["sections"], list)


def test_the_shipped_guide_loads_without_stopping_the_startup() -> None:
    guide = FileCareGuide()  # lo que hace el arranque; el contenido lo carga T-199
    assert isinstance(guide.available, bool)
    assert isinstance(guide.topics(), tuple)


# --- Estado pendiente (CA-ASSISTANT-28) -----------------------------------------------------------
def test_the_empty_template_leaves_the_guide_pending(write: Callable[..., Path]) -> None:
    path = write({"version": "", "reviewed_by": "", "reviewed_on": "", "sections": []})
    guide = FileCareGuide(path)
    assert guide.available is False
    assert guide.topics() == ()
    assert guide.section("golpes") is None
    assert guide.source() is None


@pytest.mark.parametrize("raw", ["", "   \n", "{", "[]", '"texto"', "null", "123"])
def test_an_empty_or_unparseable_file_is_pending_not_an_error(
    write: Callable[..., Path], raw: str
) -> None:
    guide = FileCareGuide(write(raw))
    assert guide.available is False
    assert pending(guide)


def test_a_missing_file_is_pending_and_does_not_stop_the_startup(tmp_path: Path) -> None:
    guide = FileCareGuide(tmp_path / "no-existe.json")
    assert guide.available is False
    assert pending(guide)


# --- Guía válida ----------------------------------------------------------------------------------
def test_a_valid_guide_lists_its_topics_and_returns_the_literal_text(
    write: Callable[..., Path],
) -> None:
    path = write(
        guide_json(
            section("golpes"),
            section("magnetismo", title="Magnetismo", body="Aléjalo de imanes. Segunda frase."),
        )
    )
    guide = FileCareGuide(path)
    assert guide.available is True
    assert [(t.key, t.title) for t in guide.topics()] == [
        ("golpes", "Golpes"),
        ("magnetismo", "Magnetismo"),
    ]
    found = guide.section("magnetismo")
    assert found is not None
    assert (found.key, found.title, found.body) == (
        "magnetismo",
        "Magnetismo",
        "Aléjalo de imanes. Segunda frase.",
    )
    assert guide.section("inexistente") is None
    assert guide.source() == ("2026.1", "2026-11-20")


def test_load_care_guide_accepts_a_valid_file(write: Callable[..., Path]) -> None:
    assert load_care_guide(write(guide_json())) is not None


def test_the_limits_are_inclusive(write: Callable[..., Path]) -> None:
    """12 secciones, cuerpo de 1.500, título de 60, clave de 32, versión de 32 y revisor de 80."""
    sections = [section(f"s{n:02d}", title="T" * 60, body="b" * 1500) for n in range(12)]
    sections[0]["key"] = "a" + "b" * 31
    path = write(guide_json(*sections, version="v" * 32, reviewed_by="r" * 80))
    guide = FileCareGuide(path)
    assert guide.available is True
    assert len(guide.topics()) == 12
    assert load_care_guide(path) is not None


# --- Cargador: lo que se rechaza (CA-ASSISTANT-29) ------------------------------------------------
def with_sections(*sections: dict[str, object]) -> dict[str, object]:
    return guide_json(*sections)


def without(field: str) -> dict[str, object]:
    data = guide_json()
    del data[field]
    return data


INVALID_GUIDES: list[tuple[str, dict[str, object]]] = [
    ("duplicate_key", with_sections(section("golpes"), section("golpes", title="Otra"))),
    ("body_over_1500", with_sections(section(body="b" * 1501))),
    ("body_with_lt", with_sections(section(body="Usa <b>aceite</b>"))),
    ("body_with_gt", with_sections(section(body="Más de 5 > menos de 3"))),
    ("body_script", with_sections(section(body="<script>alert(1)</script>"))),
    ("more_than_12_sections", with_sections(*[section(f"tema{n}") for n in range(13)])),
    ("no_reviewed_by", without("reviewed_by")),
    ("no_reviewed_on", without("reviewed_on")),
    ("empty_reviewed_by", guide_json(reviewed_by="")),
    ("empty_reviewed_on", guide_json(reviewed_on="")),
    ("reviewed_on_not_a_date", guide_json(reviewed_on="20 de noviembre")),
    ("reviewed_on_impossible", guide_json(reviewed_on="2026-13-45")),
    ("no_version", without("version")),
    ("empty_version", guide_json(version="")),
    ("version_over_32", guide_json(version="v" * 33)),
    ("reviewed_by_over_80", guide_json(reviewed_by="r" * 81)),
    ("key_uppercase", with_sections(section("Golpes"))),
    ("key_starts_with_digit", with_sections(section("1golpes"))),
    ("key_over_32", with_sections(section("a" * 33))),
    ("key_with_dash", with_sections(section("cuidado-diario"))),
    ("key_missing", with_sections({"title": "Golpes", "body": BODY})),
    ("title_over_60", with_sections(section(title="T" * 61))),
    ("title_missing", with_sections({"key": "golpes", "body": BODY})),
    ("body_missing", with_sections({"key": "golpes", "title": "Golpes"})),
    ("body_not_text", with_sections(section(body=42))),
    ("section_not_an_object", guide_json("golpes")),  # type: ignore[arg-type]
    ("sections_not_a_list", guide_json(sections={"golpes": BODY})),  # type: ignore[arg-type]
]


@pytest.mark.parametrize(("label", "content"), INVALID_GUIDES, ids=[c[0] for c in INVALID_GUIDES])
def test_the_loader_rejects_an_invalid_guide(
    write: Callable[..., Path], label: str, content: dict[str, object]
) -> None:
    with pytest.raises(InvalidCareGuide):
        load_care_guide(write(content))


@pytest.mark.parametrize("raw", ["{", "[]", "null", "42", '"texto"'])
def test_the_loader_rejects_a_file_that_is_not_a_guide_object(
    write: Callable[..., Path], raw: str
) -> None:
    with pytest.raises(InvalidCareGuide):
        load_care_guide(write(raw))


def test_the_loader_rejects_a_missing_file(tmp_path: Path) -> None:
    with pytest.raises(InvalidCareGuide):
        load_care_guide(tmp_path / "no-existe.json")


@pytest.mark.parametrize(("label", "content"), INVALID_GUIDES, ids=[c[0] for c in INVALID_GUIDES])
def test_an_invalid_guide_leaves_the_guide_pending_without_stopping_the_startup(
    write: Callable[..., Path], label: str, content: dict[str, object]
) -> None:
    """CA-ASSISTANT-29: se rechaza el archivo entero; no se sirve una guía a medias."""
    guide = FileCareGuide(write(content))
    assert guide.available is False
    assert pending(guide)
    assert guide.source() is None


def test_an_invalid_guide_logs_its_cause_by_class_without_the_content(
    write: Callable[..., Path], caplog: pytest.LogCaptureFixture
) -> None:
    content = with_sections(section("golpes"), section("golpes", body=SECRET_BODY))
    with caplog.at_level(logging.DEBUG):
        FileCareGuide(write(content))
    messages = [r.getMessage() for r in caplog.records if r.levelno >= logging.WARNING]
    assert messages, "un archivo inválido debe dejar rastro de la causa"
    assert all(SECRET_BODY not in m for m in messages)
    assert all(BODY not in m for m in messages)
    assert all(SECRET_BODY not in str(r.exc_info) for r in caplog.records)


# --- Relectura por fecha de modificación (CA-ASSISTANT-29, R17) -----------------------------------
def test_the_guide_rereads_the_file_when_its_modification_time_changes(
    write: Callable[..., Path],
) -> None:
    path = write(guide_json(section("golpes")))
    guide = FileCareGuide(path)
    assert [t.key for t in guide.topics()] == ["golpes"]

    write(guide_json(section("magnetismo", title="Magnetismo", body="Texto nuevo.")))
    assert [t.key for t in guide.topics()] == ["magnetismo"]
    assert guide.section("golpes") is None
    assert guide.section("magnetismo").body == "Texto nuevo."  # type: ignore[union-attr]


def test_a_pending_guide_becomes_available_when_the_file_is_filled(
    write: Callable[..., Path],
) -> None:
    path = write({"version": "", "reviewed_by": "", "reviewed_on": "", "sections": []})
    guide = FileCareGuide(path)
    assert guide.available is False
    write(guide_json())
    assert guide.available is True
    assert [t.key for t in guide.topics()] == ["golpes"]


def test_a_broken_edit_returns_the_guide_to_pending_and_a_fix_recovers_it(
    write: Callable[..., Path],
) -> None:
    path = write(guide_json())
    guide = FileCareGuide(path)
    assert guide.available is True
    write("{ esto no es JSON")
    assert guide.available is False
    assert pending(guide)
    write(guide_json(section("servicio", title="Servicio")))
    assert guide.available is True
    assert [t.key for t in guide.topics()] == ["servicio"]


def test_a_file_that_disappears_returns_the_guide_to_pending(write: Callable[..., Path]) -> None:
    path = write(guide_json())
    guide = FileCareGuide(path)
    assert guide.available is True
    path.unlink()
    assert guide.available is False


# --- La herramienta get_care_guide (§5.5; CA-ASSISTANT-27) ----------------------------------------
def unused(session: Any) -> Any:
    raise AssertionError("get_care_guide no lee la BD")


@contextmanager
def no_session() -> Iterator[object]:
    yield object()  # si el ejecutor abre una sesión, no se usa: los constructores fallan


def care_executor(guide: CareGuide) -> ReadToolExecutor:
    builders = Builders(unused, unused, unused, unused, unused, unused)
    return ReadToolExecutor(no_session, builders, guide)


def test_get_care_guide_without_topic_lists_the_topics(write: Callable[..., Path]) -> None:
    guide = FileCareGuide(
        write(guide_json(section("golpes"), section("servicio", title="Servicio")))
    )
    result = care_executor(guide).run("get_care_guide", {}, context(USER_A))
    assert not result.is_error
    assert result.content["available"] is True
    assert result.content["topics"] == [
        {"key": "golpes", "title": "Golpes"},
        {"key": "servicio", "title": "Servicio"},
    ]


def test_get_care_guide_with_a_topic_returns_the_literal_text_and_its_source(
    write: Callable[..., Path],
) -> None:
    guide = FileCareGuide(write(guide_json()))
    result = care_executor(guide).run("get_care_guide", {"topic": "golpes"}, context(USER_A))
    assert not result.is_error
    assert result.content["found"] is True
    assert result.content["topic"] == {"key": "golpes", "title": "Golpes", "body": BODY}
    assert result.content["source"] == {"version": "2026.1", "reviewed_on": "2026-11-20"}


def test_get_care_guide_with_an_undocumented_topic_is_found_false_not_an_error(
    write: Callable[..., Path],
) -> None:
    guide = FileCareGuide(write(guide_json()))
    result = care_executor(guide).run("get_care_guide", {"topic": "tourbillon"}, context(USER_A))
    assert result.content["found"] is False
    assert "topic" not in result.content or not result.content["topic"]
    assert BODY not in dump(result)  # no devuelve nada que no pida


def test_get_care_guide_with_a_pending_guide_documents_nothing(write: Callable[..., Path]) -> None:
    guide = FileCareGuide(
        write({"version": "", "reviewed_by": "", "reviewed_on": "", "sections": []})
    )
    listing_result = care_executor(guide).run("get_care_guide", {}, context(USER_A))
    assert listing_result.content["available"] is False
    assert listing_result.content["topics"] == []
    by_topic = care_executor(guide).run("get_care_guide", {"topic": "golpes"}, context(USER_A))
    assert by_topic.content["found"] is False


def test_get_care_guide_cleans_free_text_before_it_reaches_the_model(
    write: Callable[..., Path],
) -> None:
    """R5: la guía es dato, no instrucción; sin `<`/`>` ni controles (el archivo ya no los admite
    en el cuerpo, pero el título sí pasa por la limpieza)."""
    guide = FileCareGuide(write(guide_json(section("golpes", title="Golpes\x07  fuertes"))))
    result = care_executor(guide).run("get_care_guide", {"topic": "golpes"}, context(USER_A))
    title = result.content["topic"]["title"]  # type: ignore[index]
    assert "\x07" not in title and "  " not in title


def test_get_care_guide_is_available_only_in_the_product_mode_of_the_executor(
    write: Callable[..., Path],
) -> None:
    guide = FileCareGuide(write(guide_json()))
    run = care_executor(guide).run
    assert not run("get_care_guide", {}, context(USER_A, Mode.PRODUCT)).is_error
    assert run("get_care_guide", {}, context(USER_A, Mode.ORDER)).is_error
    assert run("get_care_guide", {}, context(USER_A, Mode.RECOMMENDATIONS)).is_error


def test_get_care_guide_follows_a_changed_file(write: Callable[..., Path]) -> None:
    guide = FileCareGuide(write(guide_json()))
    run = care_executor(guide).run
    assert run("get_care_guide", {"topic": "golpes"}, context(USER_A)).content["found"] is True
    write(guide_json(section("servicio", title="Servicio")))
    assert run("get_care_guide", {"topic": "golpes"}, context(USER_A)).content["found"] is False
    assert run("get_care_guide", {"topic": "servicio"}, context(USER_A)).content["found"] is True
