"""Capas del módulo assistant (T-181; modules.md §3, SPEC §5): dominio y aplicación sin
frameworks, sin otros módulos y sin flotantes (importes en céntimos, RNF11). Análisis con `ast`."""

import ast
from pathlib import Path

import pytest

ASSISTANT = Path(__file__).resolve().parents[2] / "src" / "valmont" / "modules" / "assistant"
FRAMEWORKS = ("fastapi", "pydantic", "sqlalchemy", "httpx", "supabase", "starlette", "psycopg")
LAYERS = ("domain.py", "application.py")


def imported_names(source: str) -> list[str]:
    names: list[str] = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            names += [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.append(node.module)
            names += [f"{node.module}.{alias.name}" for alias in node.names]
    return names


def starts_with_any(name: str, prefixes: tuple[str, ...]) -> bool:
    return any(name == p or name.startswith(p + ".") for p in prefixes)


def test_the_scanner_detects_violations() -> None:
    source = "import sqlalchemy.orm\nfrom valmont.modules.orders import domain\nx = 1.5\n"
    names = imported_names(source)
    assert [n for n in names if starts_with_any(n, FRAMEWORKS)] == ["sqlalchemy.orm"]
    assert "valmont.modules.orders.domain" in names


def test_the_package_exists() -> None:
    assert (ASSISTANT / "__init__.py").is_file()
    for layer in LAYERS:
        assert (ASSISTANT / layer).is_file(), layer


@pytest.mark.parametrize("layer", LAYERS)
def test_domain_and_application_do_not_import_frameworks(layer: str) -> None:
    names = imported_names((ASSISTANT / layer).read_text(encoding="utf-8"))
    assert [n for n in names if starts_with_any(n, FRAMEWORKS)] == []


@pytest.mark.parametrize("layer", LAYERS)
def test_domain_and_application_do_not_import_other_modules(layer: str) -> None:
    """E-A6: ni las preferencias de identity ni el SQL de otros módulos entran en el agente."""
    names = imported_names((ASSISTANT / layer).read_text(encoding="utf-8"))
    others = [
        n
        for n in names
        if starts_with_any(n, ("valmont.modules",))
        and not starts_with_any(n, ("valmont.modules.assistant",))
    ]
    assert others == []


def test_the_domain_does_not_import_the_application_or_adapters() -> None:
    names = imported_names((ASSISTANT / "domain.py").read_text(encoding="utf-8"))
    forbidden = ("valmont.modules.assistant.application", "valmont.modules.assistant.adapters")
    assert [n for n in names if starts_with_any(n, forbidden)] == []


@pytest.mark.parametrize("layer", LAYERS)
def test_no_floats_anywhere_in_domain_or_application(layer: str) -> None:
    """Importes en céntimos enteros (D-015): sin `float` en anotaciones, llamadas ni literales."""
    tree = ast.parse((ASSISTANT / layer).read_text(encoding="utf-8"))
    floats = [
        node
        for node in ast.walk(tree)
        if (isinstance(node, ast.Name) and node.id == "float")
        or (isinstance(node, ast.Constant) and isinstance(node.value, float))
    ]
    assert floats == []


@pytest.mark.parametrize("layer", LAYERS)
def test_no_secret_or_connection_literals_in_domain_or_application(layer: str) -> None:
    source = (ASSISTANT / layer).read_text(encoding="utf-8").lower()
    for needle in ("sk-or-", "postgresql://", "postgres://", "api_key=", "bearer "):
        assert needle not in source, needle
