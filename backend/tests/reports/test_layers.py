"""Capas del módulo reports (T-161; modules.md §3, excepción (8)). Análisis estático con `ast`:
dominio y aplicación sin frameworks, sin otros módulos y sin flotantes (importes en céntimos)."""

import ast
from pathlib import Path

import pytest

REPORTS = Path(__file__).resolve().parents[2] / "src" / "valmont" / "modules" / "reports"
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
    source = "import sqlalchemy.orm\nfrom valmont.modules.orders import domain\nx = 1 / 2\n"
    names = imported_names(source)
    assert [n for n in names if starts_with_any(n, FRAMEWORKS)] == ["sqlalchemy.orm"]
    assert "valmont.modules.orders.domain" in names


def test_the_package_exists() -> None:
    assert (REPORTS / "__init__.py").is_file()
    for layer in LAYERS:
        assert (REPORTS / layer).is_file(), layer


@pytest.mark.parametrize("layer", LAYERS)
def test_domain_and_application_do_not_import_frameworks(layer: str) -> None:
    names = imported_names((REPORTS / layer).read_text(encoding="utf-8"))
    assert [n for n in names if starts_with_any(n, FRAMEWORKS)] == []


@pytest.mark.parametrize("layer", LAYERS)
def test_domain_and_application_only_import_their_own_module(layer: str) -> None:
    names = imported_names((REPORTS / layer).read_text(encoding="utf-8"))
    others = [
        n
        for n in names
        if starts_with_any(n, ("valmont",)) and not starts_with_any(n, ("valmont.modules.reports",))
    ]
    assert others == []


def test_the_domain_does_not_import_the_application_or_adapters() -> None:
    names = imported_names((REPORTS / "domain.py").read_text(encoding="utf-8"))
    assert [n for n in names if "application" in n.split(".") or "adapters" in n.split(".")] == []


@pytest.mark.parametrize("layer", LAYERS)
def test_money_never_goes_through_floats(layer: str) -> None:
    # Los importes son enteros en céntimos (RN-15): ni `float`, ni `/`, ni `round`, ni `Decimal`.
    tree = ast.parse((REPORTS / layer).read_text(encoding="utf-8"))
    offenders: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in {"float", "round", "Decimal"}:
            offenders.append(f"{node.id}@{node.lineno}")
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
            offenders.append(f"/@{node.lineno}")
        if isinstance(node, ast.Constant) and isinstance(node.value, float):
            offenders.append(f"{node.value}@{node.lineno}")
    assert offenders == []
