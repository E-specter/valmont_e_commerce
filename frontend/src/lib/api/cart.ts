// Carrito del cliente (cart SPEC §7; STATUS ui 11.5.3). Tipos 1:1 con el OpenAPI; importes, estados y
// `can_checkout` son los del servidor (RN-09): nada se calcula aquí. Cuerpos con lista cerrada (RN-10).
import type { Availability } from './catalog';
import { ApiError, type Money, type Transport } from './http';

export type CartLineStatus =
  'ok' | 'insufficient_stock' | 'out_of_stock' | 'unavailable';
export type CartItem = {
  product_id: string;
  sku: string | null;
  slug: string;
  name: string;
  image: { url: string; alt: string } | null;
  quantity: number;
  selected: boolean;
  status: CartLineStatus;
  availability: Availability | null;
  max_quantity: number;
  unit_price: Money | null;
  original_price: Money | null;
  discount_amount: Money | null;
  subtotal: Money | null;
};
export type Cart = {
  items: CartItem[];
  item_count: number;
  selected_count: number;
  total: Money;
  can_checkout: boolean;
};
export type CartConflict = {
  code: 'quantity_limit' | 'out_of_stock' | 'insufficient_stock' | 'cart_full';
  max_quantity?: number;
  max_lines?: number;
};

const enc = encodeURIComponent;
const CONFLICT = 409;
const LIMIT_CODES: readonly string[] = [
  'quantity_limit',
  'out_of_stock',
  'insufficient_stock',
];
const STATUSES: readonly string[] = [
  'ok',
  'insufficient_stock',
  'out_of_stock',
  'unavailable',
];
const MSG_BAD_SHAPE = 'Respuesta del carrito no válida.';
const MSG_NO_CHANGES = 'No hay cambios que enviar.';

const MSG_BAD_INPUT = 'Datos de la solicitud no válidos.';
const badInput = () => new ApiError(0, 'invalid_request', MSG_BAD_INPUT);
const bad = () => new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isMoney = (v: unknown): boolean =>
  isObj(v) && isNum(v.amount) && v.currency === 'PEN';
const isMoneyOrNull = (v: unknown): boolean => v === null || isMoney(v);

function isValidLine(i: unknown): boolean {
  return (
    isObj(i) &&
    typeof i.product_id === 'string' &&
    typeof i.name === 'string' &&
    isNum(i.quantity) &&
    isNum(i.max_quantity) &&
    typeof i.selected === 'boolean' &&
    typeof i.status === 'string' &&
    STATUSES.includes(i.status) &&
    [i.unit_price, i.original_price, i.discount_amount, i.subtotal].every(
      isMoneyOrNull,
    )
  );
}

function checkCart(c: unknown): Cart {
  if (!isObj(c) || !Array.isArray(c.items)) throw bad();
  if (
    !isNum(c.item_count) ||
    !isNum(c.selected_count) ||
    !isMoney(c.total) ||
    typeof c.can_checkout !== 'boolean'
  ) {
    throw bad();
  }
  if (!c.items.every(isValidLine)) throw bad();
  return c as unknown as Cart;
}

/** Ids y cantidades se comprueban por tipo antes de viajar: un objeto con toString() no pasa. */
const needId = (id: unknown): void => {
  if (typeof id !== 'string' || id === '') throw badInput();
};

export async function getCart(t: Transport): Promise<Cart> {
  return checkCart(await t<unknown>({ method: 'GET', path: '/cart' }));
}

/** POST /cart/items. Solo viajan `product_id` y `quantity` (1…5, lo valida el servidor). */
export async function addToCart(
  t: Transport,
  productId: string,
  quantity: number = 1,
): Promise<Cart> {
  needId(productId);
  if (!Number.isInteger(quantity)) throw badInput();
  return checkCart(
    await t<unknown>({
      method: 'POST',
      path: '/cart/items',
      body: { product_id: productId, quantity },
    }),
  );
}

/** PATCH /cart/items/{id}. Al menos un campo; solo viajan `quantity` y `selected`. */
export async function updateCartItem(
  t: Transport,
  productId: string,
  changes: { quantity?: number; selected?: boolean },
): Promise<Cart> {
  needId(productId);
  const { quantity, selected } = changes ?? {};
  if (quantity !== undefined && !Number.isInteger(quantity)) throw badInput();
  if (selected !== undefined && typeof selected !== 'boolean') throw badInput();
  if (quantity === undefined && selected === undefined)
    throw new ApiError(0, 'invalid_request', MSG_NO_CHANGES);
  const body: { quantity?: number; selected?: boolean } = {};
  if (quantity !== undefined) body.quantity = quantity;
  if (selected !== undefined) body.selected = selected;
  return checkCart(
    await t<unknown>({
      method: 'PATCH',
      path: `/cart/items/${enc(productId)}`,
      body,
    }),
  );
}

export async function removeFromCart(
  t: Transport,
  productId: string,
): Promise<Cart> {
  needId(productId);
  return checkCart(
    await t<unknown>({
      method: 'DELETE',
      path: `/cart/items/${enc(productId)}`,
    }),
  );
}

/** 409 tipado por `code` y `details`; con cualquier otro error devuelve null. */
export function cartConflict(e: ApiError): CartConflict | null {
  if (e.status !== CONFLICT) return null;
  const d = isObj(e.details) ? e.details : {};
  if (LIMIT_CODES.includes(e.code)) {
    const code = e.code as CartConflict['code'];
    return isNum(d.max_quantity)
      ? { code, max_quantity: d.max_quantity }
      : { code };
  }
  if (e.code === 'cart_full')
    return isNum(d.max_lines)
      ? { code: 'cart_full', max_lines: d.max_lines }
      : { code: 'cart_full' };
  return null;
}
