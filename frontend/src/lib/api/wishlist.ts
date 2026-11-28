// Lista de deseos del cliente (wishlist SPEC §7; STATUS ui 11.5.3). Tipos 1:1 con el OpenAPI;
// los precios son los del servidor (RN-09). El cuerpo solo lleva `product_id`.
import type { Availability } from './catalog';
import { ApiError, type Money, type Transport } from './http';

export type WishlistItem = {
  product_id: string;
  sku: string | null;
  slug: string;
  name: string;
  status: 'available' | 'unavailable';
  added_at: string;
  image: { url: string; alt: string } | null;
  availability: Availability | null;
  unit_price: Money | null;
  original_price: Money | null;
  discount_amount: Money | null;
};
export type Wishlist = {
  items: WishlistItem[];
  item_count: number;
  max_items: number;
};

const CONFLICT = 409;
const MSG_BAD_SHAPE = 'Respuesta de la lista de deseos no válida.';
const needId = (id: unknown): void => {
  if (typeof id !== 'string' || id === '')
    throw new ApiError(0, 'invalid_request', 'Identificador no válido.');
};
const bad = () => new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isMoney = (v: unknown): boolean =>
  isObj(v) && isNum(v.amount) && v.currency === 'PEN';
const isMoneyOrNull = (v: unknown): boolean => v === null || isMoney(v);

function isValidItem(i: unknown): boolean {
  return (
    isObj(i) &&
    typeof i.product_id === 'string' &&
    typeof i.name === 'string' &&
    (i.status === 'available' || i.status === 'unavailable') &&
    [i.unit_price, i.original_price, i.discount_amount].every(isMoneyOrNull)
  );
}

function checkWishlist(w: unknown): Wishlist {
  if (
    !isObj(w) ||
    !Array.isArray(w.items) ||
    !isNum(w.item_count) ||
    !isNum(w.max_items)
  )
    throw bad();
  if (!w.items.every(isValidItem)) throw bad();
  return w as unknown as Wishlist;
}

export async function getWishlist(t: Transport): Promise<Wishlist> {
  return checkWishlist(await t<unknown>({ method: 'GET', path: '/wishlist' }));
}

export async function addToWishlist(
  t: Transport,
  productId: string,
): Promise<Wishlist> {
  needId(productId);
  return checkWishlist(
    await t<unknown>({
      method: 'POST',
      path: '/wishlist/items',
      body: { product_id: productId },
    }),
  );
}

export async function removeFromWishlist(
  t: Transport,
  productId: string,
): Promise<Wishlist> {
  needId(productId);
  return checkWishlist(
    await t<unknown>({
      method: 'DELETE',
      path: `/wishlist/items/${encodeURIComponent(productId)}`,
    }),
  );
}

export function hasProduct(w: Wishlist, productId: string): boolean {
  return w.items.some((i) => i.product_id === productId);
}

/** 409 `wishlist_full` con `details.max_items`; si no, null. */
export function wishlistFull(e: ApiError): { max_items: number } | null {
  if (e.status !== CONFLICT || e.code !== 'wishlist_full') return null;
  const d = e.details;
  return isObj(d) && isNum(d.max_items) ? { max_items: d.max_items } : null;
}
