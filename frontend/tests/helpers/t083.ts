// Ayudantes de T-083 y T-087 (Mis pedidos y detalle del pedido): un backend falso de orders, payments y cart por `fetch`,
// y el contexto de Astro para renderizar las páginas con la Container API. Sin red. Valores falsos sin nombres vigilados (RT-C7, N-5).
import { App } from 'astro/app';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import { parseHtml } from './render';
import { BEARER, ORIGIN, SESSION, json } from './t129';
import {
  cartBody, money, orderDetailBody, orderId, orderPageBody, orderPaymentsBody, orderSummaryBody, otherProductId, productId, uuidA, uuidB, uuidC,
  type Json,
} from './purchase-api';

export { BEARER, ORIGIN, SESSION, json };
export { cartBody, money, orderDetailBody, orderId, orderPageBody, orderPaymentsBody, orderSummaryBody, otherProductId, productId, uuidA, uuidB, uuidC };
export type { Json };

const HTTP_OK = 200;
const HTTP_FOUND = 302;
const HTTP_SEE_OTHER = 303;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNSUPPORTED = 415;
const HTTP_UNPROCESSABLE = 422;
const HTTP_SERVER = 500;
const HTTP_BAD_GATEWAY = 502;
const HTTP_UNAVAILABLE = 503;
const HTTP_TIMEOUT = 504;
const MS = 1000;
const HALF_HOUR = 1800;
const NONE = 0;
const API_PREFIX = '/api/v1';
const ID_SEGMENT = 2;
const ACTION_SEGMENT = 3;
const ATTEMPTS_SEGMENTS = 5;

export const ST = {
  OK: HTTP_OK, FOUND: HTTP_FOUND, SEE_OTHER: HTTP_SEE_OTHER, BAD_REQUEST: HTTP_BAD_REQUEST, FORBIDDEN: HTTP_FORBIDDEN, NOT_FOUND: HTTP_NOT_FOUND,
  CONFLICT: HTTP_CONFLICT, UNSUPPORTED: HTTP_UNSUPPORTED, UNPROCESSABLE: HTTP_UNPROCESSABLE, UNAVAILABLE: HTTP_UNAVAILABLE,
} as const;
export const SERVER_CODES = [HTTP_SERVER, HTTP_BAD_GATEWAY, HTTP_UNAVAILABLE, HTTP_TIMEOUT] as const;
export const NO_STORE = 'private, no-store';
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const OTHER_BEARER = 'bearer-value-for-tests-other';
export const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
export const SB_COOKIES = ['sb-127-auth-token', 'sb-127-auth-token.1'];
export const HOSTILE = '<img src=x onerror=alert(1)><script>window.__pwn=1</script>';
export const LEAK_WORDS = [BACKEND_MSG, 'fetch failed', 'TypeError', 'ECONNREFUSED', 'api.test', '.ts:', BEARER, OTHER_BEARER];
export const HOSTILE_IDS = [
  'abc', '123', '..', '.', '../../catalogo', `${orderId}x`, `x${orderId}`, `${orderId}/x`, orderId.slice(NONE, -1), orderId.replaceAll('-', ''), '%00',
  `${orderId}%0A`, '<script>', 'null', 'undefined', ` ${orderId}`,
];

/** Instante ISO a `seconds` segundos de ahora (para pedidos pendientes que deben seguir vigentes al renderizar). */
export const inSeconds = (seconds: number): string => new Date(Date.now() + seconds * MS).toISOString();
export const pendingSummary = (over: Json = {}): Json => orderSummaryBody({ expires_at: inSeconds(HALF_HOUR), ...over });

export type Call = { method: string; path: string; query: URLSearchParams; auth: string | null; headers: Headers; raw: string | null; body: () => unknown };
type Reply = Response | undefined;
export type Handler = (c: Call) => Reply | Promise<Reply>;

export const errorResponse = (status: number, code: string, details: unknown = null): Response =>
  json({ error: { code, message: BACKEND_MSG, details } }, status);

/** Segmentos de la ruta: `/orders/{id}/cancel` → ['', 'orders', id, 'cancel']. */
const parts = (c: Call): string[] => c.path.split('/');
const idOf = (c: Call): string => decodeURIComponent(parts(c)[parts(c)[1] === 'payments' ? ACTION_SEGMENT : ID_SEGMENT] ?? '');
export const isOrderRead = (c: Call): boolean => c.method === 'GET' && parts(c).length === ACTION_SEGMENT && parts(c)[1] === 'orders';
export const isCancel = (c: Call): boolean => c.method === 'POST' && parts(c).length === ACTION_SEGMENT + 1 && parts(c)[ACTION_SEGMENT] === 'cancel';
export const isAttempts = (c: Call): boolean => c.method === 'GET' && parts(c).length === ATTEMPTS_SEGMENTS && parts(c)[1] === 'payments' && parts(c)[ACTION_SEGMENT + 1] === 'attempts';
export const isList = (c: Call): boolean => c.method === 'GET' && c.path === '/orders';
export const isCartAdd = (c: Call): boolean => c.method === 'POST' && c.path === '/cart/items';

function defaultReply(c: Call): Response {
  if (isList(c)) return json(orderPageBody());
  if (isOrderRead(c)) return json(orderDetailBody({ id: idOf(c) }));
  if (isCancel(c)) return json(orderDetailBody({ id: idOf(c), status: 'cancelado', can_cancel: false }));
  if (isAttempts(c)) return json(orderPaymentsBody({ order_id: idOf(c) }));
  if (isCartAdd(c)) return json(cartBody());
  return errorResponse(ST.NOT_FOUND, 'not_found');
}

/**
 * `fetch` falso para orders, payments y cart. `handler` puede forzar la respuesta de una llamada (devolver `undefined` usa la de por defecto).
 * Registra método, ruta relativa a /api/v1, consulta, Bearer y cuerpo.
 */
export function installStoreBackend(handler?: Handler) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    const raw = typeof init?.body === 'string' ? init.body : null;
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : url.pathname,
      query: url.searchParams,
      auth: headers.get('authorization'),
      headers,
      raw,
      body: () => (raw === null ? null : JSON.parse(raw)),
    };
    calls.push(call);
    return (await handler?.(call)) ?? defaultReply(call);
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    fetchMock,
    writes: (): Call[] => calls.filter((c) => c.method !== 'GET'),
    cancels: (): Call[] => calls.filter(isCancel),
    cartAdds: (): Call[] => calls.filter(isCartAdd),
    lists: (): Call[] => calls.filter(isList),
    reads: (): Call[] => calls.filter(isOrderRead),
  };
}
export type StoreBackend = ReturnType<typeof installStoreBackend>;

export function supabaseMock() {
  const signOut = vi.fn(async () => ({ error: null }));
  return { auth: { signOut }, signOut };
}
export type SupabaseMock = ReturnType<typeof supabaseMock>;

export type Init = {
  method?: string;
  query?: string;
  fields?: Record<string, string>;
  form?: FormData;
  headers?: Record<string, string>;
  origin?: string | null;
  session?: unknown;
  body?: string;
  contentType?: string;
};

type Page = Parameters<AstroContainer['renderToResponse']>[0];

/** Renderiza una página de la tienda; `/404` se resuelve contra la página real (el estado HTTP es el que vería el cliente). */
export async function renderStore(page: Page, path: string, sb: SupabaseMock, init: Init = {}, params: Record<string, string> = {}) {
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  const body: BodyInit | undefined = !hasBody ? undefined : (init.form ?? init.body ?? new URLSearchParams(init.fields ?? {}).toString());
  const headers: Record<string, string> = {
    cookie: COOKIE_HEADER,
    ...(hasBody && !init.form ? { 'content-type': init.contentType ?? 'application/x-www-form-urlencoded' } : {}),
    ...(hasBody && origin !== null ? { origin } : {}),
    ...init.headers,
  };
  const request = new Request(`${ORIGIN}${path}${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  const session = 'session' in init ? init.session : SESSION;
  const res = await container.renderToResponse(page, {
    request,
    params,
    locals: { session: session as App.Locals['session'], supabase: sb as unknown as App.Locals['supabase'] },
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
export type Rendered = Awaited<ReturnType<typeof renderStore>>;

/** Cookies que la respuesta deja en el navegador (nombres). */
export const clearedCookies = (res: Response): string[] => [...App.getSetCookieFromResponse(res)].map((c) => c.split('=')[NONE]);
export const cacheOk = (res: Response): boolean => (res.headers.get('cache-control') ?? '').includes('no-store');
export const hasLeak = (html: string): string[] => LEAK_WORDS.filter((w) => html.includes(w));

// Colapsa cualquier racha de espacios en blanco: "a  \t b" → "a b"; "ab" queda igual.
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%20%20b
const WHITESPACE = /\s+/g;
export const norm = (s: string): string => s.replace(WHITESPACE, ' ').trim();
