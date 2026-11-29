// Ayudantes de T-082 (`/checkout`): un backend simulado de cart, identity, orders y payments con las reglas de orders SPEC §4 (R8, R13) y §7 y de
// payments SPEC §4 y §7, formularios de ejemplo y utilidades para leer el HTML renderizado. Sin red. El backend falso decide; la página solo pinta.
// Los valores falsos no usan nombres que active el hook de secretos (RT-C7, N-5): los UUID vienen de `purchase-api` (`uuidA`…).
import { API_BASE } from './t144';
import { BEARER, ORIGIN, SESSION, errorResponse, installStoreBackend, json, ST as ST_BASE, type Call, type Handler } from './t083';
import { cartItem, money, orderDetailBody, otherProductId, pickupDeliveryOut, productId, shippingDeliveryOut, uuidA, uuidB, uuidC, type Json } from './purchase-api';
import { idC } from './t060';

export { API_BASE, BEARER, ORIGIN, SESSION, cartItem, errorResponse, json, money, orderDetailBody, otherProductId, productId, uuidA, uuidB, uuidC };
export type { Call, Json };

const NONE = 0;
const ONE = 1;
const TWO = 2;
const HEX = 16;
const CREATED = 201;
const UNAUTHORIZED = 401;
const SERVER_ERROR = 500;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;
/** Estados HTTP de t083 y los que esas pruebas no necesitaban. */
export const ST = { ...ST_BASE, CREATED, UNAUTHORIZED, SERVER: SERVER_ERROR, BAD_GATEWAY, GATEWAY_TIMEOUT } as const;
const ITEM_COUNT = 4;
const MAX_REJECTED = 5;
const ID_PREFIX = '6f1c2a9e-5b7d-4c1e-9a10-01234567890';
export const ORDER_ID = `${ID_PREFIX}a`;
export const LEAK = 'MSG-DEL-BACKEND-QX';
export const NO_STORE = 'private, no-store';
export const ME = '/identity/me';
export const PHONE = '+51987654321';
export const NAME = 'Ana Díaz';
export const UNIT_A = 125_000;
export const UNIT_B = 80_000;
export const SUBTOTAL_A = 250_000;
export const SUBTOTAL_B = 80_000;
export const SERVER_TOTAL = 330_000;
export const SENTINEL = 'VALOR-CENTINELA-QX';
export const NAME_B = 'Boreal';
export const NAME_C = 'Cronos';

/** Número completo de tarjeta de prueba y datos que NUNCA deben llegar al servidor de Astro. */
export const PAN_DIGITS = '4242424242424242';
export const PAN_SPACED = '4242 4242 4242 4242';
export const CVC_VALUE = '7381';
export const EXPIRY_VALUE = '12/30';
export const FAILURES: Record<string, string> = { '0002': 'card_declined', '9995': 'insufficient_funds', '0069': 'expired_card' };

// Cualquier racha de 13 o más dígitos (con o sin espacios o guiones entre ellos): un número de tarjeta.
// Acepta "4242 4242 4242 4242" y "4242424242424242"; rechaza "VAL-000123" y un UUID.
// https://regex101.com/?regex=(%3F%3C!%5B%5Cd-%5D)(%3F%3A%5Cd%5B%20-%5D%3F)%7B12%2C18%7D%5Cd(%3F!%5B%5Cd-%5D)
export const LONG_DIGITS = /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/;
// Acepta "3b1f6c2e-8a4d-4e5b-9c7a-1d2e3f4a5b6c"; rechaza "abc".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24
export const UUID_SHAPE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// T-207: los ids al azar de los formularios (`order_key`, `pay_key`) pueden empezar por 12 dígitos y parecer una tarjeta a `LONG_DIGITS` (~0,4 % de las veces).
// Quita los UUID del HTML antes de buscar rachas de dígitos. Acepta "3b1f6c2e-8a4d-4e5b-9c7a-1d2e3f4a5b6c"; no toca "4242 4242 4242 4242".
// https://regex101.com/?regex=%5B0-9a-f%5D%7B8%7D(%3F%3A-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D&flags=gi
export const withoutIds = (html: string): string => html.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '');
// Acepta "4242"; rechaza "42424242" y "abcd".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B4%7D%24
const LAST4_SHAPE = /^[0-9]{4}$/;
// Acepta "/payments/orders/<uuid>/attempts"; rechaza "/payments/orders//attempts".
// https://regex101.com/?regex=%5E%2Fpayments%2Forders%2F(%5B%5E%2F%5D%2B)%2Fattempts%24
const PAY_PATH = /^\/payments\/orders\/([^/]+)\/attempts$/;

/** Carrito de ejemplo: dos relojes seleccionados (Aurelia ×2, Boreal ×1) y uno sin seleccionar (Cronos). Los totales los pone «el servidor». */
export const checkoutCart = (over: Json = {}): Json => ({
  items: [
    cartItem({ product_id: productId, name: 'Aurelia', quantity: TWO, unit_price: money(UNIT_A), subtotal: money(SUBTOTAL_A) }),
    cartItem({
      product_id: otherProductId, sku: 'VAL-0002', slug: 'boreal', name: NAME_B, quantity: ONE, unit_price: money(UNIT_B), original_price: null,
      discount_amount: null, subtotal: money(SUBTOTAL_B), image: { url: 'https://img.test/boreal.jpg', alt: NAME_B },
    }),
    cartItem({ product_id: idC, sku: 'VAL-0003', slug: 'cronos', name: NAME_C, quantity: ONE, selected: false, subtotal: money(UNIT_A) }),
  ],
  item_count: ITEM_COUNT,
  selected_count: TWO,
  total: money(SERVER_TOTAL),
  can_checkout: true,
  ...over,
});
export const emptyCheckoutCart = (): Json => checkoutCart({ items: [], item_count: NONE, selected_count: NONE, total: money(NONE), can_checkout: false });

export const profileBody = (over: Json = {}): Json => ({
  user_id: SESSION.userId, role: 'customer', full_name: 'Ana Díaz', phone: '+51 987 654 321', birth_date: '1990-05-17', preferences: {}, privacy_version: null,
  privacy_accepted_at: null, marketing_opt_in: false, created_at: '2026-10-26T19:58:00Z', updated_at: '2026-10-26T19:58:00Z', ...over,
});

/** Formularios de ejemplo. Los UUID van como constantes (`uuidA`, `uuidB`) para no activar el hook de secretos. */
export const shippingForm = (over: Record<string, string> = {}): Record<string, string> => ({
  _action: 'confirm', delivery_method: 'shipping', recipient_name: NAME, phone: PHONE, department: 'Lima', province: 'Lima', district: 'Miraflores',
  address_line: 'Av. Larco 123', reference: 'Frente al parque', order_key: uuidA, pay_key: uuidB, card_last4: '4242', ...over,
});
export const pickupForm = (over: Record<string, string> = {}): Record<string, string> => ({
  _action: 'confirm', delivery_method: 'pickup', recipient_name: NAME, phone: PHONE, order_key: uuidA, pay_key: uuidB, card_last4: '4242', ...over,
});
/** Cuerpo de `POST /orders` que debe enviarse para `shippingForm()`. */
export const shippingBody = (over: Json = {}): Json => ({
  delivery: {
    delivery_method: 'shipping', recipient_name: NAME, phone: PHONE, department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 123',
    reference: 'Frente al parque', ...over,
  },
});
export const pickupBody = (): Json => ({ delivery: { delivery_method: 'pickup', recipient_name: NAME, phone: PHONE } });

const SHIPPING_KEYS = ['delivery_method', 'recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference'];
const PICKUP_KEYS = ['delivery_method', 'recipient_name', 'phone'];
const REQUIRED_SHIPPING = ['recipient_name', 'phone', 'department', 'province', 'district', 'address_line'];

const orderIdFor = (n: number): string => (n === ONE ? ORDER_ID : `${ID_PREFIX}${(n % HEX).toString(HEX)}`);
const invalidField = (loc: (string | number)[], type = 'value_error'): Response =>
  errorResponse(ST.UNPROCESSABLE, 'validation_error', [{ loc, type, msg: LEAK }]);

export type CheckoutOpts = {
  cart?: Json;
  /** Cuerpo de `GET /identity/me`; `null` = el endpoint falla (500). */
  profile?: Json | null;
  /** Fuerza la respuesta de una llamada (409, 5xx, 401…); `undefined` usa la regla por defecto. */
  override?: (c: Call) => Response | undefined | Promise<Response | undefined>;
};
export type CheckoutBackend = ReturnType<typeof installCheckoutBackend>;

/**
 * `fetch` falso de cart, identity, orders y payments.
 *  - `GET /cart` y `GET /identity/me`: cuerpos de `opts`.
 *  - `POST /orders`: `Idempotency-Key` UUID y cuerpo exactamente `{delivery}`; en `shipping` los 7 campos (`reference` opcional) y en `pickup` solo
 *    nombre y teléfono (un campo de la otra modalidad → 422 con `loc`). Repetir la clave devuelve el mismo pedido con 200; una clave nueva crea uno más.
 *  - `POST /payments/orders/{id}/attempts`: cabecera UUID y cuerpo exactamente `{card_last4}`; repetir la clave devuelve el mismo intento (200);
 *    `0002`, `9995`, `0069` rechazan (201), `0119` es 503 `payment_gateway_unavailable` y el resto aprueba (201).
 * Cualquier otra ruta → 404. Los mensajes de error llevan `LEAK` para comprobar que la página nunca los muestra.
 */
export function installCheckoutBackend(opts: CheckoutOpts = {}) {
  const orders = new Map<string, Json>();
  const orderByKey = new Map<string, string>();
  const attempts = new Map<string, Json>();
  const state = { cart: opts.cart ?? checkoutCart(), orderPosts: NONE, payPosts: NONE, rejected: NONE };

  const create = (c: Call): Response => {
    const key = c.headers.get('idempotency-key') ?? '';
    if (!UUID_SHAPE.test(key)) return invalidField(['header', 'idempotency-key']);
    let body: unknown;
    try {
      body = c.body();
    } catch {
      return invalidField(['body']);
    }
    const root = (body ?? {}) as Json;
    if (Object.keys(root).join() !== 'delivery') return invalidField(['body', Object.keys(root).find((k) => k !== 'delivery') ?? 'delivery'], 'extra_forbidden');
    const d = root.delivery as Json;
    const method = String(d.delivery_method);
    if (method !== 'shipping' && method !== 'pickup') return invalidField(['body', 'delivery', 'delivery_method']);
    const allowed = method === 'shipping' ? SHIPPING_KEYS : PICKUP_KEYS;
    const forbidden = Object.keys(d).find((k) => !allowed.includes(k));
    if (forbidden) return invalidField(['body', 'delivery', method, forbidden], 'extra_forbidden');
    const missing = (method === 'shipping' ? REQUIRED_SHIPPING : PICKUP_KEYS.slice(ONE)).find((k) => typeof d[k] !== 'string' || (d[k] as string).trim() === '');
    if (missing) return invalidField(['body', 'delivery', method, missing], 'missing');
    state.orderPosts += ONE;
    const known = orderByKey.get(key.toLowerCase());
    if (known) return json(orders.get(known), ST.OK);
    const id = orderIdFor(orders.size + ONE);
    const out = orderDetailBody({ id, delivery: { ...(method === 'pickup' ? pickupDeliveryOut() : shippingDeliveryOut()), ...d } });
    orders.set(id, out);
    orderByKey.set(key.toLowerCase(), id);
    return json(out, CREATED);
  };

  const pay = (c: Call, id: string): Response => {
    const key = c.headers.get('idempotency-key') ?? '';
    if (!UUID_SHAPE.test(key)) return invalidField(['header', 'idempotency-key']);
    let body: unknown;
    try {
      body = c.body();
    } catch {
      return invalidField(['body']);
    }
    const root = (body ?? {}) as Json;
    if (Object.keys(root).join() !== 'card_last4' || !LAST4_SHAPE.test(String(root.card_last4))) return invalidField(['body', 'card_last4']);
    state.payPosts += ONE;
    const replay = attempts.get(key.toLowerCase());
    if (replay) return json(replay, ST.OK);
    const order = orders.get(id);
    if (!order) return errorResponse(ST.NOT_FOUND, 'not_found');
    if (order.status === 'pagado') return errorResponse(ST.CONFLICT, 'order_already_paid');
    if (state.rejected >= MAX_REJECTED) return errorResponse(ST.CONFLICT, 'too_many_attempts', { max: MAX_REJECTED });
    const last4 = String(root.card_last4);
    if (last4 === '0119') return errorResponse(ST.UNAVAILABLE, 'payment_gateway_unavailable');
    const failure = FAILURES[last4];
    const attempt: Json = {
      id: uuidC, order_id: id, status: failure ? 'rejected' : 'approved', failure_code: failure ?? null, amount: order.total, card_last4: last4,
      created_at: '2026-11-28T10:05:00Z',
    };
    attempts.set(key.toLowerCase(), attempt);
    if (failure) state.rejected += ONE;
    else Object.assign(order, { status: 'pagado' });
    return json(attempt, CREATED);
  };

  const handler: Handler = async (c) => {
    const forced = await opts.override?.(c);
    if (forced) return forced;
    if (c.method === 'GET' && c.path === '/cart') return json(state.cart);
    if (c.method === 'GET' && c.path === ME) return opts.profile === null ? errorResponse(ST.SERVER, 'internal_error') : json(opts.profile ?? profileBody());
    if (c.method === 'POST' && c.path === '/orders') return create(c);
    const hit = PAY_PATH.exec(c.path);
    if (c.method === 'POST' && hit) return pay(c, decodeURIComponent(hit[ONE]));
    return errorResponse(ST.NOT_FOUND, 'not_found');
  };

  const be = installStoreBackend(handler);
  const posts = (prefix: string): Call[] => be.calls.filter((c) => c.method === 'POST' && c.path.startsWith(prefix));
  return {
    ...be,
    state,
    orders,
    attempts,
    /** `POST /orders` recibidos (también los rechazados por la regla de formato). */
    orderPosts: (): Call[] => posts('/orders'),
    payPosts: (): Call[] => posts('/payments/'),
    /** Peticiones que no son lecturas. */
    nonReads: (): Call[] => be.calls.filter((c) => c.method !== 'GET'),
    /** Cada llamada como «MÉTODO ruta». */
    seen: (): string[] => be.calls.map((c) => `${c.method} ${c.path}`),
    /** Ninguna llamada al API. */
    untouched: (): boolean => be.calls.length === NONE && be.fetchMock.mock.calls.length === NONE,
  };
}

/** Sustituye `fetch` por uno que rechaza como un corte de red (para los cuerpos que quieren probar `TypeError`). */
export const networkDown = (): Response => {
  throw new TypeError('fetch failed');
};
export const failAfter = (pred: (c: Call) => boolean, make: () => Response = networkDown) => (c: Call): Response | undefined => (pred(c) ? make() : undefined);

export const isOrderPost = (c: Call): boolean => c.method === 'POST' && c.path === '/orders';
export const isPayPost = (c: Call): boolean => c.method === 'POST' && PAY_PATH.test(c.path);
export const isCartGet = (c: Call): boolean => c.method === 'GET' && c.path === '/cart';

/** El cuerpo JSON enviado, o `null`. */
export const sentBody = (c: Call | undefined): unknown => (c ? c.body() : null);
/** Texto plano de todas las peticiones del API (ruta, cabeceras y cuerpo): para buscar datos que no deben salir. */
export const wireText = (calls: Call[]): string => calls.map((c) => `${c.method} ${c.path}${c.query.toString()}\n${[...c.headers.entries()].join(';')}\n${c.raw ?? ''}`).join('\n');

// ---- páginas -------------------------------------------------------------------------------------------------
import { soles } from './t146';
export { flat, soles } from './t146';
export { supabaseMock, renderStore, type Init, type Rendered, type SupabaseMock } from './t083';
export { text } from './ui';
export { control, controls, submission, startsWith } from './t060';

const sentOf = (c: Call | undefined): Json => (c?.body() ?? {}) as Json;
/** Cuerpo `delivery` del primer `POST /orders`. */
export const deliverySent = (c: Call | undefined): Json => (sentOf(c).delivery ?? {}) as Json;

const MONEY_TAIL = '0123456789.,';
/** Cuántas veces aparece exactamente el importe en el texto («S/ 3,300» no cuenta dentro de «S/ 3,300.01»). */
export const countMoney = (shown: string, amount: number): number =>
  shown.split(soles(amount)).slice(ONE).filter((rest) => rest === '' || !MONEY_TAIL.includes(rest[NONE])).length;
