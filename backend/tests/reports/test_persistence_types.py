"""T-170: el `table()` ligero de reports declara los importes como la BD (BIGINT en céntimos)."""

from sqlalchemy import BigInteger

from valmont.modules.reports.adapters import persistence

_TABLES = (persistence._ORDERS, persistence._LINES, persistence._PRODUCTS)


def test_every_amount_column_is_declared_big_integer() -> None:
    amounts = {
        f"{t.name}.{c.name}": c.type for t in _TABLES for c in t.c if c.name.endswith("_amount")
    }

    assert set(amounts) == {
        "orders.total_amount",
        "orders.refunded_amount",
        "order_lines.line_total_amount",
    }
    assert all(isinstance(kind, BigInteger) for kind in amounts.values()), amounts
