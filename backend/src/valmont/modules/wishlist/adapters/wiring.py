"""Fábrica del caso de uso de lectura de wishlist para otros módulos (modules.md §3, excepción 9).
Sin lógica: recibe una `Session` ya abierta; quien la llama decide la transacción.
"""

from sqlalchemy.orm import Session

from valmont.modules.wishlist.adapters.persistence import SqlWishlistRepository
from valmont.modules.wishlist.application import GetWishlist
from valmont.shared.product_snapshots import SqlProductSnapshots


def build_get_wishlist(session: Session) -> GetWishlist:
    return GetWishlist(SqlWishlistRepository(session), SqlProductSnapshots(session))
