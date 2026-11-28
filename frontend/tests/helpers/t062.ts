// Ayudantes de T-062 (acciones de compra en la ficha): un backend simulado con catálogo, carrito y lista de deseos, y un montaje de
// `/relojes/[slug]` con la Container API (la ruta lleva `params`, que `renderRoute` de t060 no pasa). Sin red.
// Los valores falsos no usan nombres que active el hook de secretos (RT-C7, N-5).
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import ProductPage from '../../src/pages/relojes/[slug].astro';
import type { ProductDetail } from '../../src/lib/api/catalog';
import { detail } from './product-detail';
import { parseHtml } from './render';
import { json } from './t146';
import { API_BASE, BEARER, FOREIGN_ORIGINS, ID_A, ID_B, NO_STORE, ORIGIN, SESSION, ST, cartItem, expectInternalLocation, flat, locationOf, recompute, soles, submission, supabaseMock, text, wishlistItem, wishlistOf, type Call, type Json, type Sb } from './t060';
import { pageCalls } from './t154';

export { API_BASE, BEARER, FOREIGN_ORIGINS, ID_A, ID_B, NO_STORE, ORIGIN, SESSION, ST, json, cartItem, expectInternalLocation, flat, locationOf, soles, submission, supabaseMock, text, wishlistItem, wishlistOf };
export type { Call, Json, Sb };

export const SLUG = 'tourbillon-aurora';
export const PATH = `/relojes/${SLUG}`;
export const LOGIN = `/ingresar?next=${encodeURIComponent(PATH)}`;
export const PRODUCT_ID = ID_A;
export const CACHE_PUBLIC = 'public, max-age=30, stale-while-revalidate=60';
export const SECRET_TEXT = 'MSG-DEL-BACKEND-QX';
export const LEAKS = [SECRET_TEXT, 'fetch failed', 'TypeError', 'ECONNREFUSED', 'api.test', '.ts:'];
const ONE = 1;

export const product = (over: Partial<ProductDetail> = {}): ProductDetail => detail({ id: PRODUCT_ID, slug: SLUG, ...over });

export const errorBody = (status: number, code: string, details: unknown = null): Response => json({ error: { code, message: SECRET_TEXT, details } }, status);

type Override = (c: Call) => Response | undefined | Promise<Response | undefined>;
export type FichaOpts = { product?: ProductDetail; wishlist?: Json; override?: Override };

/** `fetch` falso de `/catalog/products/{slug}`, `/wishlist` y `/cart/items`. `override(call)` fuerza una respuesta por llamada. */
export function installFicha(opts: FichaOpts = {}) {
  const item = opts.product ?? product();
  const state: { wishlist: Json; cart: Json } = { wishlist: structuredClone(opts.wishlist ?? wishlistOf([])), cart: recompute({ items: [] }) };
  const calls: Call[] = [];
  const wished = (): Json[] => state.wishlist.items as Json[];
  const setWished = (items: Json[]): Response => {
    state.wishlist = { ...state.wishlist, items, item_count: items.length };
    return json(state.wishlist);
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
    if (call.method === 'GET' && rel.startsWith('/catalog/products/')) {
      return decodeURIComponent(rel.split('/')[3] ?? '') === item.slug ? json(item) : errorBody(ST.NOT_FOUND, 'product_not_found');
    }
    if (rel === '/wishlist' && call.method === 'GET') return json(state.wishlist);
    if (rel === '/wishlist/items' && call.method === 'POST') {
      const id = body?.product_id;
      if (typeof id !== 'string') return errorBody(ST.UNPROCESSABLE, 'validation_error');
      if (wished().some((w) => w.product_id === id)) return json(state.wishlist);
      if (wished().length >= (state.wishlist.max_items as number)) return errorBody(ST.CONFLICT, 'wishlist_full', { max_items: state.wishlist.max_items });
      return setWished([...wished(), wishlistItem({ product_id: id, slug: item.slug, name: item.name })]);
    }
    if (rel.startsWith('/wishlist/items/') && call.method === 'DELETE') {
      const id = decodeURIComponent(rel.split('/')[3] ?? '');
      return setWished(wished().filter((w) => w.product_id !== id));
    }
    if (rel === '/cart/items' && call.method === 'POST') {
      const id = body?.product_id;
      if (typeof id !== 'string') return errorBody(ST.UNPROCESSABLE, 'validation_error');
      const lines = state.cart.items as Json[];
      const present = lines.find((l) => l.product_id === id);
      const next = present ? lines.map((l) => (l === present ? { ...l, quantity: (l.quantity as number) + ONE } : l)) : [...lines, cartItem({ product_id: id, quantity: ONE })];
      state.cart = recompute({ ...state.cart, items: next });
      return json(state.cart);
    }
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
    /** Llamadas a `/cart` o `/wishlist` (cualquier método). */
    store: (): Call[] =>
      calls.filter((c) => {
        const rel = c.url.replace(API_BASE, '');
        return rel.startsWith('/cart') || rel.startsWith('/wishlist');
      }),
    /** Llamadas a `/cart` o `/wishlist` que no son las dos lecturas de la cabecera (T-154): las acciones y lecturas de la página. */
    storeActions: (): Call[] => pageCalls(calls.filter((c) => { const rel = c.url.replace(API_BASE, ''); return rel.startsWith('/cart') || rel.startsWith('/wishlist'); })),
    /** Lecturas de `/wishlist` (la de la página y, con sesión, la de la cabecera de T-154). */
    wishReads: (): Call[] => calls.filter((c) => c.method === 'GET' && c.url.replace(API_BASE, '') === '/wishlist'),
  };
}
export type Ficha = ReturnType<typeof installFicha>;

export type FichaInit = {
  method?: 'GET' | 'POST';
  query?: string;
  fields?: Record<string, string> | [string, string][];
  origin?: string | null;
  session?: unknown;
  body?: BodyInit;
  contentType?: string | null;
  slug?: string;
};

/** Monta `/relojes/[slug]` como lo haría el servidor (sin middleware: la sesión va en `locals`; por defecto hay sesión). */
export async function renderFicha(sb: Sb, init: FichaInit = {}) {
  const method = init.method ?? 'GET';
  const hasBody = method === 'POST';
  const form = init.fields === undefined ? '' : new URLSearchParams(init.fields as Record<string, string>).toString();
  const body = hasBody ? (init.body ?? form) : undefined;
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  const type = init.contentType === undefined ? 'application/x-www-form-urlencoded' : init.contentType;
  const headers: Record<string, string> = { ...(hasBody && type !== null ? { 'content-type': type } : {}), ...(hasBody && origin !== null ? { origin } : {}) };
  const slug = init.slug ?? SLUG;
  const request = new Request(`${ORIGIN}/relojes/${slug}${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  const session = 'session' in init ? init.session : SESSION;
  const res = await container.renderToResponse(ProductPage, {
    request,
    params: { slug },
    locals: { session: session as App.Locals['session'], supabase: sb as unknown as App.Locals['supabase'] },
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
export type Rendered = Awaited<ReturnType<typeof renderFicha>>;

/** Ejecuta una función asíncrona por elemento, de uno en uno (comparten el mismo backend simulado). */
export const serially = <T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>(async (prev, item) => {
    await prev;
    await fn(item);
  }, Promise.resolve());
