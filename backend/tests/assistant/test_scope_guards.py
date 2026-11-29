"""T-186: el asistente no trae dependencias ni vectores (SPEC §9; CA-ASSISTANT-06 y 46).

Que `pyproject.toml`, `uv.lock` y los `package*.json` no cambien respecto a `main` lo comprueba la
puerta `git diff main -- …` de la verificación; aquí queda lo que se puede fijar en el código."""

import ast
import re
import sys
import tomllib
from pathlib import Path

import pytest
from sqlalchemy import Engine, text

BACKEND = Path(__file__).resolve().parents[2]
ASSISTANT_FILES = [
    *(BACKEND / "src/valmont/modules/assistant").rglob("*.py"),
    BACKEND / "src/valmont/scripts/purge_assistant.py",
]
# Lo que `httpx` y el resto de la pila ya declaran en `pyproject.toml`; nada más.
ALLOWED_THIRD_PARTY = {"fastapi", "httpx", "pydantic", "sqlalchemy", "valmont"}
VECTOR = re.compile(r"pgvector|create\s+extension[^;\n]*vector|\bvector\s*\(\s*\d+\s*\)", re.I)


def imported_roots(path: Path) -> set[str]:
    roots: set[str] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            roots |= {alias.name.split(".")[0] for alias in node.names}
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            roots.add(node.module.split(".")[0])
    return roots


def test_the_assistant_code_exists_to_be_checked() -> None:
    assert len(ASSISTANT_FILES) >= 10


@pytest.mark.parametrize("path", ASSISTANT_FILES, ids=lambda p: p.name)
def test_the_assistant_imports_only_the_stack_the_project_already_declares(path: Path) -> None:
    third_party = {r for r in imported_roots(path) if r not in sys.stdlib_module_names}

    assert third_party <= ALLOWED_THIRD_PARTY, third_party - ALLOWED_THIRD_PARTY


def test_no_sdk_or_vector_package_is_declared_or_locked() -> None:
    config = tomllib.loads((BACKEND / "pyproject.toml").read_text(encoding="utf-8"))
    declared = " ".join(
        [*config["project"]["dependencies"], *sum(config["dependency-groups"].values(), [])]
    ).lower()
    locked = (BACKEND / "uv.lock").read_text(encoding="utf-8").lower()

    for name in ("pgvector", "openai", "anthropic", "openrouter", "litellm", "langchain", "numpy"):
        assert name not in declared, name
        assert f'name = "{name}"' not in locked, name


def test_no_code_or_migration_uses_vectors() -> None:
    files = [*(BACKEND / "src").rglob("*.py"), *(BACKEND / "migrations").rglob("*.py")]

    offenders = [str(f.relative_to(BACKEND)) for f in files if VECTOR.search(f.read_text("utf-8"))]

    assert offenders == []


@pytest.mark.integration
def test_the_database_has_no_vector_extension_or_vector_column(assistant_engine: Engine) -> None:
    with assistant_engine.connect() as connection:
        extensions = connection.execute(text("SELECT extname FROM pg_extension")).scalars().all()
        vector_columns = connection.execute(
            text("SELECT table_name FROM information_schema.columns WHERE udt_name = 'vector'")
        ).all()

    assert "vector" not in extensions and "pgvector" not in extensions
    assert vector_columns == []
