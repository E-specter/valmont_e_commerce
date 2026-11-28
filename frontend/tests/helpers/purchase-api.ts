// Ayudantes de T-061, T-081 y T-097 (clientes de API de cart, wishlist, orders y payments).
// Sin red: un transporte que graba (de t144) y respuestas de ejemplo con la forma del OpenAPI (2026-11-28).
// Los valores falsos no usan nombres que active el hook de secretos (RT-C7, N-5).
import { expect } from 'vitest';
import { ApiError, type Transport } from '../../src/lib/api/http';
import { recorder, type Req } from './t144';

export { cleanQuery, recorder, wire, MONEY, UUID_V4 } from './t144';
export type { Req } from './t144';

// UUID versión 4: tercer grupo con 4 y cuarto grupo en 8, 9, a o b.
export const uuidA = '3b1f6c2e-8a4d-4e5b-9c7a-1d2e3f4a5b6c';
export const uuidB = '9f8e7d6c-5b4a-4c3d-8e2f-0a1b2c3d4e5f';
export const uuidC = 'c0ffee00-1111-4222-9333-444455556666';
export const orderId = '6f1c2a9e-5b7d-4c1e-9a10-0123456789ab';
export const productId = '7a2d3b0f-6c8e-4d2f-8b21-1234567890bc';
export const otherProductId = '8b3e4c1a-7d9f-4e3a-9c32-234567890acd';

const PRICE = 125000;
const LIST_PRICE = 150000;
const DISCOUNT = 25000;
const TWO = 2;
const MAX_QTY = 5;
export const MAX_WISHLIST = 50;
const EXPIRES_IN = 1800;
const PAGE_SIZE = 20;
const ATTEMPTS_LEFT = 4;
export const money = (amount: number) => ({ amount, currency: 'PEN' as const });

export const ORDER_STATUSES = ['pendiente_pago', 'pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'] as const;
export const FAILURE_CODES = ['card_declined', 'insufficient_funds', 'expired_card', 'order_expired'] as const;
export const CART_LINE_STATUSES = ['ok', 'insufficient_stock', 'out_of_stock', 'unavailable'] as const;
const ST = { unauthorized: 401, forbidden: 403, notFound: 404, conflict: 409, tooLarge: 413, invalid: 422, server: 500, unavailable: 503 } as const;
export const HTTP = ST;
export const ERROR_STATUSES = [ST.unauthorized, ST.forbidden, ST.notFound, ST.conflict, ST.tooLarge, ST.invalid, ST.server, ST.unavailable] as const;

export type Json = Record<string, unknown>;

// ---- respuestas de ejemplo ---------------------------------------------------------------------------
export const cartItem = (over: Json = {}): Json => ({
  product_id: productId,
  sku: 'VAL-0001',
  slug: 'aurelia',
  name: 'Aurelia',
  image: { url: 'https://img.test/aurelia.jpg', alt: 'Aurelia' },
  quantity: TWO,
  selected: true,
  status: 'ok',
  availability: { status: 'in_stock', lead_time_days: null },
  max_quantity: MAX_QTY,
  unit_price: money(PRICE),
  original_price: money(LIST_PRICE),
  discount_amount: money(DISCOUNT),
  subtotal: money(PRICE * TWO),
  ...over,
});
/** Un artículo retirado del catálogo: casi todo anulable llega nulo y debe aceptarse. */
export const unavailableCartItem = (): Json =>
  cartItem({
    product_id: otherProductId,
    sku: null,
    image: null,
    selected: false,
    status: 'unavailable',
    availability: null,
    max_quantity: 0,
    unit_price: null,
    original_price: null,
    discount_amount: null,
    subtotal: null,
  });
export const cartBody = (over: Json = {}): Json => ({
  items: [cartItem(), unavailableCartItem()],
  item_count: TWO + 0,
  selected_count: 1,
  total: money(PRICE * TWO),
  can_checkout: true,
  ...over,
});

export const wishlistItem = (over: Json = {}): Json => ({
  product_id: productId,
  sku: 'VAL-0001',
  slug: 'aurelia',
  name: 'Aurelia',
  status: 'available',
  added_at: '2026-11-27T20:00:00Z',
  image: { url: 'https://img.test/aurelia.jpg', alt: 'Aurelia' },
  availability: { status: 'low_stock', lead_time_days: null },
  unit_price: money(PRICE),
  original_price: null,
  discount_amount: null,
  ...over,
});
export const wishlistBody = (over: Json = {}): Json => ({
  items: [
    wishlistItem(),
    wishlistItem({ product_id: otherProductId, sku: null, status: 'unavailable', image: null, availability: null, unit_price: null }),
  ],
  item_count: TWO,
  max_items: MAX_WISHLIST,
  ...over,
});

export const orderLine = (over: Json = {}): Json => ({
  product_id: productId,
  sku: 'VAL-0001',
  name: 'Aurelia',
  image: { url: 'https://img.test/aurelia.jpg', alt: 'Aurelia' },
  quantity: TWO,
  list_price: money(LIST_PRICE),
  unit_price: money(PRICE),
  discount_amount: money(DISCOUNT),
  line_total: money(PRICE * TWO),
  fulfillment: 'stock',
  lead_time_days: null,
  ...over,
});
export const shippingDeliveryOut = (): Json => ({
  delivery_method: 'shipping',
  recipient_name: 'Ana Díaz',
  phone: '+51 987 654 321',
  department: 'Lima',
  province: 'Lima',
  district: 'Miraflores',
  address_line: 'Av. Larco 123',
  reference: null,
  pickup_store: null,
  carrier: null,
  tracking_code: null,
  shipped_at: null,
});
export const pickupDeliveryOut = (): Json => ({
  ...shippingDeliveryOut(),
  delivery_method: 'pickup',
  department: null,
  province: null,
  district: null,
  address_line: null,
  pickup_store: { name: 'Boutique Valmont', address: 'Av. Conquistadores 100', hours: 'Lun-Sáb 10:00-19:00' },
});
export const orderSummaryBody = (over: Json = {}): Json => ({
  id: orderId,
  number: 'VAL-000123',
  status: 'pendiente_pago',
  total: money(PRICE * TWO),
  item_count: TWO,
  created_at: '2026-11-28T10:00:00Z',
  expires_at: '2026-11-28T10:30:00Z',
  estimated_delivery_on: null,
  ...over,
});
export const orderDetailBody = (over: Json = {}): Json => ({
  ...orderSummaryBody(),
  paid_at: null,
  expires_in_seconds: EXPIRES_IN,
  subtotal: money(PRICE * TWO),
  shipping: money(0),
  lines: [orderLine()],
  delivery: shippingDeliveryOut(),
  refund: null,
  history: [{ from_status: null, status: 'pendiente_pago', at: '2026-11-28T10:00:00Z', actor: 'customer' }],
  can_cancel: true,
  ...over,
});
export const orderPageBody = (over: Json = {}): Json => ({ items: [orderSummaryBody()], total: 1, page: 1, page_size: PAGE_SIZE, ...over });

export const attemptBody = (over: Json = {}): Json => ({
  id: uuidC,
  order_id: orderId,
  status: 'approved',
  failure_code: null,
  amount: money(PRICE * TWO),
  card_last4: '4242',
  created_at: '2026-11-28T10:05:00Z',
  ...over,
});
export const orderPaymentsBody = (over: Json = {}): Json => ({
  order_id: orderId,
  can_pay: true,
  attempts_left: ATTEMPTS_LEFT,
  attempts: [attemptBody({ status: 'rejected', failure_code: 'card_declined' })],
  ...over,
});

// ---- entrada de delivery ------------------------------------------------------------------------------
export const SHIPPING = {
  delivery_method: 'shipping',
  recipient_name: 'Ana Díaz',
  phone: '+51 987 654 321',
  department: 'Lima',
  province: 'Lima',
  district: 'Miraflores',
  address_line: 'Av. Larco 123',
  reference: 'Frente al parque',
} as const;
export const PICKUP = { delivery_method: 'pickup', recipient_name: 'Ana Díaz', phone: '+51 987 654 321' } as const;

// ---- utilidades ---------------------------------------------------------------------------------------
export const apiError = (status: number, code: string, details: unknown = null) => new ApiError(status, code, 'Mensaje del servidor.', details);

/** Cabecera por nombre, sin distinguir mayúsculas. */
export const headerOf = (req: Req, name: string): string | undefined => {
  const hit = Object.entries(req.headers ?? {}).find(([k]) => k.toLowerCase() === name.toLowerCase());
  return hit?.[1];
};

/** Copia profunda con un cambio en `path`; `REMOVE` borra la clave. */
export const REMOVE = Symbol('remove');
export function mutate<T>(base: T, path: (string | number)[], value: unknown): T {
  const copy = structuredClone(base) as unknown;
  let node = copy as Record<string | number, unknown>;
  path.slice(0, -1).forEach((k) => (node = node[k] as Record<string | number, unknown>));
  const last = path[path.length - 1];
  if (value === REMOVE) delete node[last];
  else node[last] = value;
  return copy as T;
}

type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };
/** Resuelve con el resultado o con el error, sea síncrono o asíncrono. */
export async function settle<T>(fn: () => Promise<T> | T): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

/** La llamada falla con ApiError(0, code) sin tocar el transporte. Devuelve el error. */
export async function expectRejectedBeforeCall(run: (t: Transport) => unknown, code = 'invalid_request'): Promise<ApiError> {
  const { transport, seen } = recorder();
  const out = await settle(() => run(transport));
  expect(out.ok, 'debe rechazar').toBe(false);
  const e = (out as { error: unknown }).error;
  expect(e).toBeInstanceOf(ApiError);
  expect((e as ApiError).status).toBe(0);
  expect((e as ApiError).code).toBe(code);
  expect(seen, 'no debe llamar al transporte').toHaveLength(0);
  return e as ApiError;
}

/** El transporte devuelve `reply` y la función lanza ApiError(0, 'invalid_response'). */
export async function expectInvalidResponse(run: (t: Transport) => unknown, reply: unknown): Promise<void> {
  const { transport } = recorder(() => reply);
  const out = await settle(() => run(transport));
  expect(out.ok, 'debe rechazar la respuesta').toBe(false);
  const e = (out as { error: unknown }).error;
  expect(e).toBeInstanceOf(ApiError);
  expect({ status: (e as ApiError).status, code: (e as ApiError).code }).toEqual({ status: 0, code: 'invalid_response' });
}

/**
 * Un id hostil nunca cambia la ruta: o se rechaza antes de llamar (invalid_request), o va codificado.
 * Acepta `/x/..%2Fa%3Fb`; rechaza `/x/../a?b`.
 */
export async function expectSafeId(run: (t: Transport, id: string) => unknown, prefix: string, suffix: string, hostile: string): Promise<void> {
  const { transport, seen } = recorder();
  const out = await settle(() => run(transport, hostile));
  if (seen.length === 0) {
    expect(out.ok, 'sin llamada debe haber rechazo').toBe(false);
    expect((out as { error: ApiError }).error).toBeInstanceOf(ApiError);
    expect(((out as { error: ApiError }).error as ApiError).code).toBe('invalid_request');
    return;
  }
  expect(seen).toHaveLength(1);
  expect(seen[0].path).toBe(`${prefix}${encodeURIComponent(hostile)}${suffix}`);
  expect(['?', '#', '../', '\\'].filter((w) => seen[0].path.includes(w))).toEqual([]);
}

export const HOSTILE_ID = '../x/y?z=1#h';

/** Las claves del objeto JSON enviado, ordenadas. */
export const keysOf = (v: unknown): string[] => Object.keys((v ?? {}) as object).sort();
