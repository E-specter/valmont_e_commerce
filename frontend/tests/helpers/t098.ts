// Ayudantes de T-098 (pantalla de pago) y T-086 (confirmación): un backend simulado de orders y payments con las reglas de
// payments SPEC §4 (R5, R7, R9, R12) y §7, y datos de tarjeta de prueba. Sin red. El backend falso decide; la página solo pinta.
// Los valores falsos no usan nombres que active el hook de secretos (RT-C7, N-5).
import { vi } from 'vitest';
import { orderDetailBody, orderLine, pickupDeliveryOut, shippingDeliveryOut, money, type Json } from './purchase-api';
import { API_BASE, ORDER_ID } from './t144';
import { BEARER, SESSION, json } from './t129';
import { pageCalls } from './t154';
import { withoutIds } from './t082';

export { API_BASE, BEARER, ORDER_ID, SESSION, json, money, orderDetailBody, orderLine, pickupDeliveryOut, shippingDeliveryOut };
export type { Json };
export const ORIGIN = 'http://localhost:4321';
export const NO_STORE = 'private, no-store';
export const ME_URL = `${API_BASE}/identity/me`;
export const LEAK = 'MSG-DEL-BACKEND-QX';
export const OTHER_ORDER_ID = 'c0ffee00-1234-4abc-8def-0123456789ab';
export const KEY_A = '3b1f6c2e-8a4d-4e5b-9c7a-1d2e3f4a5b6c';
export const KEY_B = '9f8e7d6c-5b4a-4c3d-8e2f-0a1b2c3d4e5f';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_FOUND = 302;
const HTTP_SEE_OTHER = 303;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNSUPPORTED = 415;
const HTTP_UNPROCESSABLE = 422;
const HTTP_SERVER = 500;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;
const HTTP_UNAVAILABLE = 503;
export const ST = {
  OK: HTTP_OK, CREATED: HTTP_CREATED, SEE_OTHER: HTTP_SEE_OTHER, FOUND: HTTP_FOUND, BAD_REQUEST: HTTP_BAD_REQUEST,
  UNAUTHORIZED: HTTP_UNAUTHORIZED, FORBIDDEN: HTTP_FORBIDDEN, NOT_FOUND: HTTP_NOT_FOUND, CONFLICT: HTTP_CONFLICT,
  UNSUPPORTED: HTTP_UNSUPPORTED, UNPROCESSABLE: HTTP_UNPROCESSABLE, SERVER: HTTP_SERVER, UNAVAILABLE: HTTP_UNAVAILABLE,
  BAD_GATEWAY: HTTP_BAD_GATEWAY, GATEWAY_TIMEOUT: HTTP_GATEWAY_TIMEOUT,
} as const;

// Tarjetas de prueba (payments R12): todas con Luhn válido; el simulador decide solo por los 4 últimos dígitos.
export const PAN = {
  approved: '4242 4242 4242 4242',
  declined: '4000 0000 0000 0002',
  funds: '4000 0000 0000 9995',
  expired: '4000 0000 0000 0069',
  gateway: '4000 0000 0000 0119',
} as const;
export const CVC_VALUE = '7381';
export const PAN_DIGITS = '4242424242424242';
export const MAX_REJECTED = 5;
const ID_DIGITS = 12;
export const TOTAL = 250_000;
export const PAID_STATUSES = ['pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado'] as const;
export const ALL_STATUSES = [...PAID_STATUSES, 'pendiente_pago', 'cancelado', 'expirado'] as const;
export const FAILURES: Record<string, string> = { '0002': 'card_declined', '9995': 'insufficient_funds', '0069': 'expired_card' };

/** Cualquier racha de 13 o más dígitos seguidos (con o sin espacios o guiones entre grupos de 4): un número de tarjeta. */
// Acepta "4242 4242 4242 4242" y "4242424242424242"; rechaza "VAL-000123" y un UUID.
// https://regex101.com/?regex=(%3F%3C!%5B%5Cd-%5D)(%3F%3A%5Cd%5B%20-%5D%3F)%7B12%2C18%7D%5Cd(%3F!%5B%5Cd-%5D)
export const LONG_DIGITS = /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/;

// UUID en texto: acepta "3b1f6c2e-8a4d-4e5b-9c7a-1d2e3f4a5b6c"; rechaza "abc".
// https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24
const UUID_SHAPE = /^[0-9a-f-]{36}$/i;
// Cuatro dígitos: acepta "4242"; rechaza "42424242" o "abcd".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D%24
const LAST4_SHAPE = /^\d{4}$/;

export type Call = {
  method: string;
  url: string;
  auth: string | null;
  idem: string | null;
  raw: string | null;
  body: Record<string, unknown> | null;
};
type Attempt = Json;

export type PayBackend = ReturnType<typeof installPayBackend>;

/**
 * `fetch` falso con `/identity/me`, `GET /orders/{id}`, `GET` y `POST /payments/orders/{id}/attempts`. Aplica las reglas:
 * cuerpo exactamente `{card_last4}` (si no, 422); `Idempotency-Key` UUID; repetir una clave devuelve el mismo intento (200);
 * pedido pagado → 409 `order_already_paid`; cancelado o vencido → 409 `order_not_payable`; 5 rechazos → 409 `too_many_attempts`;
 * `0119` → 503 `payment_gateway_unavailable` sin intento; el resto aprueba y deja el pedido `pagado`.
 * `override(call)` fuerza una respuesta por llamada (401, 5xx, red…); `state` se puede mutar entre llamadas.
 */
export function installPayBackend(
  init: { order?: Json; attempts?: Attempt[]; override?: (c: Call) => Response | undefined | Promise<Response | undefined> } = {},
) {
  const state = { order: orderDetailBody({ id: ORDER_ID, ...init.order }) as Json, attempts: [...(init.attempts ?? [])] as Attempt[] };
  const calls: Call[] = [];
  const keys = new Map<string, Attempt>();
  const orderUrl = `${API_BASE}/orders/${ORDER_ID}`;
  const payUrl = `${API_BASE}/payments/orders/${ORDER_ID}/attempts`;
  const err = (status: number, code: string, details: unknown = null) => json({ error: { code, message: LEAK, details } }, status);
  const rejected = () => state.attempts.filter((a) => a.status === 'rejected' && a.failure_code !== 'order_expired').length;
  const payments = (): Json => {
    const left = Math.max(0, MAX_REJECTED - rejected());
    return { order_id: ORDER_ID, can_pay: state.order.status === 'pendiente_pago' && left > 0, attempts_left: left, attempts: state.attempts };
  };

  function pay(call: Call): Response {
    const body = call.body;
    if (!call.idem || !UUID_SHAPE.test(call.idem)) return err(ST.UNPROCESSABLE, 'validation_error');
    if (!body || Object.keys(body).join() !== 'card_last4' || !LAST4_SHAPE.test(String(body.card_last4))) return err(ST.UNPROCESSABLE, 'validation_error');
    const replay = keys.get(call.idem);
    if (replay) return json(replay, ST.OK);
    const status = String(state.order.status);
    if (['pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado'].includes(status)) return err(ST.CONFLICT, 'order_already_paid');
    if (status !== 'pendiente_pago') return err(ST.CONFLICT, 'order_not_payable', { status });
    if (rejected() >= MAX_REJECTED) return err(ST.CONFLICT, 'too_many_attempts', { max: MAX_REJECTED });
    const last4 = String(body.card_last4);
    if (last4 === '0119') return err(ST.UNAVAILABLE, 'payment_gateway_unavailable');
    const failure = FAILURES[last4];
    const attempt: Attempt = {
      id: `a0000000-0000-4000-8000-${String(state.attempts.length + 1).padStart(ID_DIGITS, '0')}`,
      order_id: ORDER_ID,
      status: failure ? 'rejected' : 'approved',
      failure_code: failure ?? null,
      amount: state.order.total,
      card_last4: last4,
      created_at: '2026-11-28T10:05:00Z',
    };
    state.attempts.push(attempt);
    keys.set(call.idem, attempt);
    if (!failure) Object.assign(state.order, { status: 'pagado', paid_at: '2026-11-28T10:05:00Z', expires_in_seconds: null, expires_at: null, can_cancel: false });
    return json(attempt, ST.CREATED);
  }

  const fetchMock = vi.fn(async (input: string | URL | Request, init2?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init2?.headers);
    const raw = typeof init2?.body === 'string' ? init2.body : null;
    let body: Record<string, unknown> | null = null;
    try {
      body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    const call: Call = { method: init2?.method ?? 'GET', url, auth: headers.get('authorization'), idem: headers.get('idempotency-key'), raw, body };
    calls.push(call);
    const forced = await init.override?.(call);
    if (forced) return forced;
    if (url === ME_URL) return json({ user_id: SESSION.userId, role: 'customer', full_name: 'Ana Díaz', phone: null, birth_date: '1990-05-17', preferences: {}, privacy_version: null, privacy_accepted_at: null, marketing_opt_in: false, created_at: '2026-10-26T19:58:00Z', updated_at: '2026-10-26T19:58:00Z' });
    if (url === orderUrl && call.method === 'GET') return json(state.order);
    if (url === payUrl && call.method === 'GET') return json(payments());
    if (url === payUrl && call.method === 'POST') return pay(call);
    return err(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    state,
    calls,
    fetchMock,
    payPosts: (): Call[] => calls.filter((c) => c.method === 'POST' && c.url.includes('/payments/')),
    posts: (): Call[] => calls.filter((c) => c.method === 'POST'),
    beyondMe: (): Call[] => pageCalls(calls).filter((c) => c.url !== ME_URL), // sin las lecturas de la cabecera (T-154)
  };
}

/** El único «número» legítimo del HTML es el texto de ejemplo del campo (no es una tarjeta válida). */
export const withoutPlaceholder = (html: string): string => withoutIds(html).replaceAll('1234 5678 9012 3456', '');
