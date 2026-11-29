"""Capas de los adaptadores de lectura del asistente (T-182; modules.md §3 excepción 9, SPEC
§5, §10):
nada de SQL del módulo `assistant`, ninguna lectura de las tablas de otro módulo (solo sus casos de
uso por las fábricas `build_*`) y las fábricas nuevas sin FastAPI. Análisis con `ast`."""

import ast
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[2] / "src" / "valmont" / "modules"
ADAPTERS = SRC / "assistant" / "adapters"
READERS = ("tools.py", "cards.py", "fallback.py", "care_guide.py")
NEW_WIRING = (
    SRC / "catalog" / "adapters" / "wiring.py",
    SRC / "wishlist" / "adapters" / "wiring.py",
)
SQL_NAMES = {"text", "select", "insert", "update", "delete", "exists", "func", "literal_column"}
SQL_METHODS = {"execute", "exec_driver_sql", "scalar", "scalars", "query", "connection"}


def imports_of(path: Path) -> list[str]:
    names: list[str] = []
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            names += [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            names.append(node.module)
            names += [f"{node.module}.{alias.name}" for alias in node.names]
    return names


def under(name: str, prefix: str) -> bool:
    return name == prefix or name.startswith(prefix + ".")


def test_the_scanner_detects_a_violation(tmp_path: Path) -> None:
    sample = tmp_path / "bad.py"
    sample.write_text(
        "from sqlalchemy import text\nfrom valmont.modules.orders.adapters.persistence import X\n"
        "def f(s):\n    return s.execute(text('select 1'))\n",
        encoding="utf-8",
    )
    names = imports_of(sample)
    assert "sqlalchemy" in names
    assert "valmont.modules.orders.adapters.persistence" in names


@pytest.mark.parametrize("name", READERS)
def test_the_reader_adapters_exist(name: str) -> None:
    assert (ADAPTERS / name).is_file()


@pytest.mark.parametrize("name", READERS)
def test_the_assistant_adapters_write_no_sql(name: str) -> None:
    """«Nada de SQL del módulo `assistant`»: ni constructores de consulta ni `execute`."""
    tree = ast.parse((ADAPTERS / name).read_text(encoding="utf-8"))
    imported_from_sqlalchemy = [n for n in imports_of(ADAPTERS / name) if under(n, "sqlalchemy")]
    assert set(imported_from_sqlalchemy) <= {"sqlalchemy.orm", "sqlalchemy.orm.Session"}
    called = {
        node.func.id
        for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
    }
    methods = {
        node.func.attr
        for node in ast.walk(tree)
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
    }
    assert not called & SQL_NAMES
    assert not methods & SQL_METHODS


@pytest.mark.parametrize("name", READERS)
def test_the_assistant_adapters_do_not_read_the_tables_of_other_modules(name: str) -> None:
    """E-A1: otros módulos entran solo por su `application`, su `domain` y sus fábricas."""
    imported = imports_of(ADAPTERS / name)
    others = [
        n
        for n in imported
        if under(n, "valmont.modules") and not under(n, "valmont.modules.assistant")
    ]
    for module in others:
        assert ".adapters.persistence" not in module, module
        assert ".adapters.http" not in module, module
        assert ".adapters.admin_http" not in module, module
    assert not [n for n in imported if under(n, "valmont.shared.db")]
    assert not [n for n in imported if under(n, "fastapi")]


@pytest.mark.parametrize("name", ["tools.py", "cards.py", "fallback.py"])
def test_the_assistant_adapters_never_import_the_models_of_another_module(name: str) -> None:
    imported = imports_of(ADAPTERS / name)
    assert not [n for n in imported if n.endswith(".models") or ".models." in n]


def test_the_card_reader_builds_the_image_path_with_the_shared_image_url() -> None:
    source = (ADAPTERS / "cards.py").read_text(encoding="utf-8")
    assert "image_url" in source
    assert any(
        under(n, "valmont.shared.product_snapshots") for n in imports_of(ADAPTERS / "cards.py")
    )


@pytest.mark.parametrize("path", NEW_WIRING, ids=lambda p: p.parent.parent.name)
def test_the_new_factories_take_an_open_session_and_do_not_use_fastapi(path: Path) -> None:
    """Reciben una `Session` ya abierta; quien las llama decide la transacción."""
    assert path.is_file()
    imported = imports_of(path)
    assert not [n for n in imported if under(n, "fastapi")]
    tree = ast.parse(path.read_text(encoding="utf-8"))
    factories = [
        node
        for node in tree.body
        if isinstance(node, ast.FunctionDef) and node.name.startswith("build_")
    ]
    assert factories
    for factory in factories:
        assert [a.arg for a in factory.args.args] == ["session"], factory.name
        sources = ast.unparse(factory)
        assert "commit" not in sources and "begin" not in sources


def test_the_factories_exist_with_the_agreed_names() -> None:
    defined = {
        path: {
            n.name
            for n in ast.parse(path.read_text(encoding="utf-8")).body
            if isinstance(n, ast.FunctionDef)
        }
        for path in (
            SRC / "catalog" / "adapters" / "wiring.py",
            SRC / "orders" / "adapters" / "wiring.py",
            SRC / "wishlist" / "adapters" / "wiring.py",
        )
    }
    assert {
        "build_product_repository",
        "build_category_repository",
        "build_attribute_repository",
    } <= (defined[SRC / "catalog" / "adapters" / "wiring.py"])
    assert {"build_list_my_orders", "build_get_my_order"} <= defined[
        SRC / "orders" / "adapters" / "wiring.py"
    ]
    assert "build_get_wishlist" in defined[SRC / "wishlist" / "adapters" / "wiring.py"]
