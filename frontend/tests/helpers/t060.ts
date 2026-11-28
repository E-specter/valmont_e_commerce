// Ayudantes de T-060 (carrito) y T-069 (lista de deseos): un backend simulado de cart y wishlist con estado, un
// montaje de rutas con la Container API y una emulación del envío de un formulario del HTML renderizado.
// Sin red. El backend falso decide (stock, topes, totales); las páginas solo pintan lo que reciben (RN-09).
// Los valores falsos no usan nombres que active el hook de secretos (RT-C7, N-5).
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import { parseHtml } from './render';
import { API_BASE, BEARER, ORIGIN, SESSION, ST as ST_BASE, flat, json, soles } from './t146';
import { cartItem, money, otherProductId, productId, unavailableCartItem, wishlistItem, type Json } from './purchase-api';
import { text } from './ui';

export { API_BASE, BEARER, ORIGIN, SESSION, flat, soles, text };
/** Estados HTTP de t146 y los dos que esas pruebas no necesitaban. */
export const ST = { ...ST_BASE, UNAUTHORIZED: 401, BAD_REQUEST: 400 } as const;
export { cartItem, money, otherProductId, productId, unavailableCartItem, wishlistItem };
export type { Json };

export const NO_STORE = 'private, no-store';
const NONE = 0;
const ONE = 1;
const FIVE = 5;
const MAX_LINES = 20;
const MAX_WISHLIST = 50;
const PREVIEW = 80;
const SECRET_TEXT = 'MSG-DEL-BACKEND-QX';
export const LEAK_WORDS = [SECRET_TEXT, 'fetch failed', 'TypeError', 'ECONNREFUSED', 'api.test', '.ts:', BEARER];

// UUID de ejemplo (versión 4, variante 8-b): tres relojes más para los carritos de prueba.
export const idC = 'a3b4c5d6-1111-4222-8333-444455556666';
export const idD = 'b4c5d6e7-2222-4333-9444-555566667777';
export const idE = 'c5d6e7f8-3333-4444-a555-666677778888';
export const ID_A = productId;
export const ID_B = otherProductId;

export const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://localhost:4321.evil.example', 'http://127.0.0.1:4321', 'https://localhost:4321'];

// ---- estado del backend simulado -------------------------------------------------------------------------
export type Call = { method: string; url: string; auth: string | null; body: Record<string, unknown> | null };
export type Backend = ReturnType<typeof installStoreBackend>;

const num = (v: unknown): number => (typeof v === 'number' ? v : NONE);
const lineAmount = (l: Json): number => ((l.unit_price as { amount: number } | null)?.amount ?? NONE) * num(l.quantity);

/** Lo que haría el servidor: subtotales por línea, recuentos, total (solo seleccionados `ok`) y `can_checkout`. Devuelve un carrito nuevo. */
export function recompute(cart: Json): Json {
  const items = (cart.items as Json[]).map((l): Json => ({ ...l, subtotal: l.unit_price ? money(lineAmount(l)) : null }));
  const picked = items.filter((l) => l.selected === true);
  return {
    ...cart,
    items,
    item_count: items.reduce((n, l) => n + num(l.quantity), NONE),
    selected_count: picked.length,
    total: money(picked.filter((l) => l.status === 'ok').reduce((n, l) => n + lineAmount(l), NONE)),
    can_checkout: picked.length > NONE && picked.every((l) => l.status === 'ok'),
  };
}

export const emptyCart = (): Json => recompute({ items: [] });
export const cartOf = (...items: Json[]): Json => recompute({ items: structuredClone(items) });
export const wishlistOf = (items: Json[], max = MAX_WISHLIST): Json => ({ items: structuredClone(items), item_count: items.length, max_items: max });

const errorBody = (status: number, code: string, details: unknown = null): Response => json({ error: { code, message: SECRET_TEXT, details } }, status);
const invalid = (field: string): Response => errorBody(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['body', field], type: 'value_error', msg: SECRET_TEXT }]);

/** Código del 409 según el tope de la línea: 0 → agotado; < 5 → faltan unidades; 5 → tope por reloj. */
function limitCode(max: number): string {
  if (max === NONE) return 'out_of_stock';
  return max < FIVE ? 'insufficient_stock' : 'quantity_limit';
}

type Override = (c: Call) => Response | undefined | Promise<Response | undefined>;
export type BackendOpts = { cart?: Json; wishlist?: Json; override?: Override };

/**
 * `fetch` falso de `/cart` y `/wishlist` con las reglas de cart y wishlist (SPEC §4, §7):
 *  - PATCH: solo `quantity` y `selected`; 404 si no está; cantidad fuera de 1…5 → 422; > `max_quantity` → 409 (out_of_stock / insufficient_stock / quantity_limit).
 *  - DELETE (cart y wishlist): 200 también si no estaba.
 *  - POST /cart/items {product_id, quantity}: suma si existe; el producto debe estar en la lista de deseos (`available`) o ya en el carrito, si no 422; 409 por tope.
 * `override(call)` fuerza una respuesta por llamada (401, 5xx, 422…). `state` se puede leer y mutar entre llamadas.
 */
export function installStoreBackend(opts: BackendOpts = {}) {
  const state: { cart: Json; wishlist: Json } = { cart: recompute(structuredClone(opts.cart ?? emptyCart())), wishlist: structuredClone(opts.wishlist ?? wishlistOf([])) };
  const calls: Call[] = [];
  const lines = (): Json[] => state.cart.items as Json[];
  const wished = (): Json[] => state.wishlist.items as Json[];
  const setLines = (items: Json[]): Response => {
    state.cart = recompute({ ...state.cart, items });
    return json(state.cart);
  };
  const setWished = (items: Json[]): Response => {
    state.wishlist = { ...state.wishlist, items, item_count: items.length };
    return json(state.wishlist);
  };

  const patch = (id: string, body: Record<string, unknown> | null): Response => {
    const line = lines().find((l) => l.product_id === id);
    if (!line) return errorBody(ST.NOT_FOUND, 'not_found');
    const keys = Object.keys(body ?? {});
    if (!body || keys.length === NONE || keys.some((k) => !['quantity', 'selected'].includes(k))) return invalid('extra');
    const { quantity, selected } = body;
    if (quantity !== undefined && (!Number.isInteger(quantity) || (quantity as number) < ONE || (quantity as number) > FIVE)) return invalid('quantity');
    if (selected !== undefined && typeof selected !== 'boolean') return invalid('selected');
    const max = num(line.max_quantity);
    if (quantity !== undefined && (quantity as number) > num(line.quantity) && (quantity as number) > max) {
      return errorBody(ST.CONFLICT, limitCode(max), { max_quantity: max });
    }
    return setLines(lines().map((l) => (l === line ? { ...l, ...(quantity === undefined ? {} : { quantity }), ...(selected === undefined ? {} : { selected }) } : l)));
  };

  const add = (body: Record<string, unknown> | null): Response => {
    if (!body || Object.keys(body).some((k) => !['product_id', 'quantity'].includes(k))) return invalid('extra');
    const id = body.product_id;
    const qty = body.quantity === undefined ? ONE : body.quantity;
    if (typeof id !== 'string') return invalid('product_id');
    if (!Number.isInteger(qty) || (qty as number) < ONE || (qty as number) > FIVE) return invalid('quantity');
    const present = lines().find((l) => l.product_id === id);
    const known = wished().find((w) => w.product_id === id);
    if (!present && (!known || known.status !== 'available')) return invalid('product_id');
    if (present) {
      const sum = num(present.quantity) + (qty as number);
      const max = num(present.max_quantity);
      if (sum > max) return errorBody(ST.CONFLICT, limitCode(max), { max_quantity: max });
      return setLines(lines().map((l) => (l === present ? { ...l, quantity: sum } : l)));
    }
    if (lines().length >= MAX_LINES) return errorBody(ST.CONFLICT, 'cart_full', { max_lines: MAX_LINES });
    if ((known?.availability as { status?: string } | null)?.status === 'out_of_stock') return errorBody(ST.CONFLICT, 'out_of_stock', { max_quantity: NONE });
    const fresh = cartItem({
      product_id: id,
      sku: known?.sku ?? null,
      slug: known?.slug,
      name: known?.name,
      image: known?.image ?? null,
      quantity: qty,
      selected: true,
      status: 'ok',
      availability: known?.availability ?? null,
      max_quantity: FIVE,
      unit_price: known?.unit_price ?? null,
      original_price: known?.original_price ?? null,
      discount_amount: known?.discount_amount ?? null,
    });
    return setLines([...lines(), fresh]);
  };

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    const call: Call = { method: init?.method ?? 'GET', url, auth: headers.get('authorization'), body };
    calls.push(call);
    const forced = await opts.override?.(call);
    if (forced) return forced;
    const rel = url.startsWith(API_BASE) ? url.slice(API_BASE.length) : url;
    const itemId = decodeURIComponent(rel.split('/')[3] ?? '');
    const isCartItem = rel.startsWith('/cart/items/');
    if (rel === '/cart' && call.method === 'GET') return json(state.cart);
    if (rel === '/cart/items' && call.method === 'POST') return add(body);
    if (isCartItem && call.method === 'PATCH') return patch(itemId, body);
    if (isCartItem && call.method === 'DELETE') return setLines(lines().filter((l) => l.product_id !== itemId));
    if (rel === '/wishlist' && call.method === 'GET') return json(state.wishlist);
    if (rel.startsWith('/wishlist/items/') && call.method === 'DELETE') return setWished(wished().filter((w) => w.product_id !== itemId));
    return errorBody(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    state,
    calls,
    fetchMock,
    /** Peticiones que no son lecturas. */
    writes: (): Call[] => calls.filter((c) => c.method !== 'GET'),
    /** Cada llamada como «MÉTODO ruta» (sin la base de la API). */
    seen: (): string[] => calls.map((c) => `${c.method} ${c.url.replace(API_BASE, '')}`),
  };
}

// ---- páginas ---------------------------------------------------------------------------------------------
export type Init = {
  method?: string;
  query?: string;
  fields?: Record<string, string> | [string, string][];
  headers?: Record<string, string>;
  origin?: string | null;
  session?: unknown;
  body?: BodyInit;
  contentType?: string | null;
};
type Page = Parameters<AstroContainer['renderToResponse']>[0];

export function supabaseMock() {
  const signOut = vi.fn(async () => ({ error: null }));
  return { auth: { signOut }, signOut };
}
export type Sb = ReturnType<typeof supabaseMock>;

/** Monta la ruta con la Container API como lo haría el servidor (sin middleware: la sesión va en `locals`). */
export async function renderRoute(page: Page, pathname: string, sb: Sb, init: Init = {}) {
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const form = init.fields === undefined ? '' : new URLSearchParams(init.fields as Record<string, string>).toString();
  const body = hasBody ? (init.body ?? form) : undefined;
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  const type = init.contentType === undefined ? 'application/x-www-form-urlencoded' : init.contentType;
  const headers: Record<string, string> = {
    ...(hasBody && type !== null && !(body instanceof FormData) ? { 'content-type': type } : {}),
    ...(hasBody && origin !== null ? { origin } : {}),
    ...init.headers,
  };
  const request = new Request(`${ORIGIN}${pathname}${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  const session = 'session' in init ? init.session : SESSION;
  const res = await container.renderToResponse(page, {
    request,
    locals: { session: session as App.Locals['session'], supabase: sb as unknown as App.Locals['supabase'] },
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
export type Rendered = Awaited<ReturnType<typeof renderRoute>>;

export const isRedirect = (res: Response): boolean => res.status === ST.FOUND || res.status === ST.SEE_OTHER;
export const cacheIsNoStore = (res: Response): boolean => (res.headers.get('cache-control') ?? '').includes('no-store');
export const leaks = (html: string): string[] => LEAK_WORDS.filter((w) => html.includes(w));
export const mainText = (doc: Document): string => flat(text(doc.querySelector('main')));
export const line = (doc: Document, id: string): Element | null => doc.querySelector(`li[id="linea-${id}"]`);

const nameOf = (el: Element): string => flat(el.getAttribute('aria-label') ?? text(el));
export type Matcher = string | ((name: string) => boolean);
const matches = (name: Matcher, n: string): boolean => (typeof name === 'string' ? n === name : name(n));
const INTERACTIVE = 'button, a[href], a[aria-disabled], [role="checkbox"]';

/** Elementos interactivos (botón, enlace o casilla) de `scope` cuyo nombre accesible coincide. */
export const controls = (scope: ParentNode, name: Matcher): HTMLElement[] =>
  [...scope.querySelectorAll(INTERACTIVE)].filter((el) => matches(name, nameOf(el))) as HTMLElement[];
/** Nombre que empieza por `prefix` (p. ej. «Quitar» o «Quitar Aurelia»). */
export const startsWith = (prefix: string): Matcher => (n) => n.startsWith(prefix);
/** El primero, o `undefined`. */
export const control = (scope: ParentNode, name: Matcher): HTMLElement | undefined => controls(scope, name)[NONE];

/**
 * Lo que enviaría el navegador al pulsar `submitter` (sin JavaScript): campos con `name` del formulario (incluidos los asociados con
 * `form="id"`), sin los deshabilitados, y el `name`/`value` del propio botón. Devuelve también método y destino.
 */
export function submission(doc: Document, submitter: Element): { data: FormData; method: string; action: string } {
  const formId = submitter.getAttribute('form');
  const form = formId ? doc.getElementById(formId) : submitter.closest('form');
  if (!form) throw new Error('el botón no está en un formulario');
  const inside = [...form.querySelectorAll('input, select, textarea')];
  const linked = form.id ? [...doc.querySelectorAll(`input[form="${form.id}"], select[form="${form.id}"], textarea[form="${form.id}"]`)] : [];
  const data = new FormData();
  [...new Set([...inside, ...linked])].forEach((el) => {
    const name = el.getAttribute('name');
    if (!name || el.hasAttribute('disabled')) return;
    const kind = (el.getAttribute('type') ?? '').toLowerCase();
    if ((kind === 'checkbox' || kind === 'radio') && !el.hasAttribute('checked')) return;
    data.append(name, el.tagName === 'TEXTAREA' ? (el.textContent ?? '') : (el.getAttribute('value') ?? ''));
  });
  const own = submitter.getAttribute('name');
  if (own && !submitter.hasAttribute('disabled')) data.append(own, submitter.getAttribute('value') ?? '');
  return { data, method: (form.getAttribute('method') ?? 'get').toLowerCase(), action: submitter.getAttribute('formaction') ?? form.getAttribute('action') ?? '' };
}

/** `Location` de una respuesta como URL absoluta del sitio. */
export const locationOf = (res: Response): URL => new URL(res.headers.get('location') ?? '/', ORIGIN);

// Acepta "/carrito#linea-1"; rechaza "//evil.example", "/a\b" y una ruta con salto de línea.
// https://regex101.com/?regex=%5B%5Cr%5Cn%5C%5C%5D&testString=%2Fa%5Cb
const UNSAFE_LOCATION = /[\r\n\\]/;

/** Destino interno: sin saltos de línea ni barra invertida, ni `//`, y con el origen del sitio. */
export function expectInternalLocation(res: Response): URL {
  const raw = res.headers.get('location') ?? '';
  if (UNSAFE_LOCATION.test(raw) || raw.startsWith('//')) throw new Error(`Location no es interna: ${raw.slice(NONE, PREVIEW)}`);
  const url = locationOf(res);
  if (url.origin !== ORIGIN) throw new Error(`Location con origen ajeno: ${raw.slice(NONE, PREVIEW)}`);
  return url;
}
