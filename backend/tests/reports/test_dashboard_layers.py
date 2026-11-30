"""Capas del resumen del panel (T-141; modules.md §3 excepción (7), SPEC reports §13). Análisis
estático con `ast`: el adaptador HTTP de reports compone orders e inventory solo por su `wiring`,
su `application` y su `domain`; nunca por sus rutas ni su persistencia. Dominio y aplicación de
reports siguen sin importar otros módulos (la regla general está en `test_layers.py`)."""

from pathlib import Path

import pytest

from tests.reports.test_layers import REPORTS, imported_names, starts_with_any

MODULES = REPORTS.parent
ALLOWED = {
    "orders": ("wiring", "application", "domain"),
    "inventory": ("wiring", "application", "domain"),
}
REPORTS_ADAPTERS = sorted((REPORTS / "adapters").glob("*.py"))


def module_imports(path: Path) -> list[str]:
    return [n for n in imported_names(path.read_text(encoding="utf-8")) if n.startswith("valmont.")]


def test_the_scanner_sees_the_composition_imports() -> None:
    names = module_imports(REPORTS / "adapters" / "http.py")
    assert "valmont.modules.orders.adapters.wiring.get_list_admin_orders" in names
    assert "valmont.modules.inventory.adapters.wiring.get_stock_reader" in names


@pytest.mark.parametrize("other", sorted(ALLOWED))
def test_the_http_adapter_imports_other_modules_only_through_wiring_application_and_domain(
    other: str,
) -> None:
    prefix = f"valmont.modules.{other}"
    imports = [n for n in module_imports(REPORTS / "adapters" / "http.py") if n.startswith(prefix)]
    assert imports, other  # la composición existe
    allowed = (f"{prefix}.adapters.wiring", f"{prefix}.application", f"{prefix}.domain")
    assert [n for n in imports if not starts_with_any(n, allowed)] == []


@pytest.mark.parametrize("other", ["orders", "inventory"])
@pytest.mark.parametrize("forbidden", ["http", "admin_http", "persistence"])
def test_the_http_adapter_never_imports_routes_or_persistence_of_other_modules(
    other: str, forbidden: str
) -> None:
    banned = f"valmont.modules.{other}.adapters.{forbidden}"
    names = module_imports(REPORTS / "adapters" / "http.py")
    assert [n for n in names if starts_with_any(n, (banned,))] == []


def test_the_http_adapter_composes_no_other_module_than_orders_inventory_and_identity() -> None:
    names = module_imports(REPORTS / "adapters" / "http.py")
    others = {
        n.split(".")[2]
        for n in names
        if n.startswith("valmont.modules.") and not n.startswith("valmont.modules.reports")
    }
    assert others == {"identity", "orders", "inventory"}
    identity = [n for n in names if n.startswith("valmont.modules.identity")]
    assert all(starts_with_any(n, ("valmont.modules.identity.adapters.http",)) for n in identity)


def test_the_persistence_adapter_of_reports_imports_no_other_module() -> None:
    names = module_imports(REPORTS / "adapters" / "persistence.py")
    others = [n for n in names if not starts_with_any(n, ("valmont.modules.reports",))]
    assert [n for n in others if n.startswith("valmont.modules.")] == []


@pytest.mark.parametrize("layer", ["domain.py", "application.py"])
def test_domain_and_application_of_reports_import_no_other_module_after_the_dashboard(
    layer: str,
) -> None:
    names = module_imports(REPORTS / layer)
    assert [n for n in names if not starts_with_any(n, ("valmont.modules.reports",))] == []


@pytest.mark.parametrize("module", ["orders", "inventory"])
def test_the_composed_modules_do_not_depend_on_reports(module: str) -> None:
    offenders = [
        f"{path.relative_to(MODULES)}: {name}"
        for path in (MODULES / module).rglob("*.py")
        for name in module_imports(path)
        if starts_with_any(name, ("valmont.modules.reports",))
    ]
    assert offenders == []


def test_the_wiring_modules_expose_the_providers_the_dashboard_composes() -> None:
    from valmont.modules.inventory.adapters import wiring as inventory_wiring
    from valmont.modules.orders.adapters import wiring as orders_wiring

    assert callable(inventory_wiring.get_stock_reader)
    assert callable(orders_wiring.get_list_admin_orders)
