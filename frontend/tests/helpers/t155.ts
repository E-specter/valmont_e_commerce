// Ayudantes de T-155 (corazón de deseos en las tarjetas del catálogo): un backend simulado con catálogo y lista de deseos, y un
// montaje de `/relojes` con la Container API (sin middleware: la sesión va en `locals`). Sin red.
// Los valores falsos no usan nombres que active el hook de secretos (RT-C7, N-5).
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import Catalog from '../../src/pages/relojes/index.astro';
import type { ProductSummary } from '../../src/lib/api/catalog';
import { cartBody, wishlistBody, wishlistItem, type Json } from './purchase-api';
import { parseHtml } from './render';
import { json } from './t129';
import { BEARER, SESSION } from './t129';
import { isHeaderRead } from './t154';

export { BEARER, SESSION, cartBody, wishlistBody, wishlistItem, json };
export type { Json };

const PRICE = 8_450_000;
const PAGE_SIZE = 24;
const NOT_FOUND = 404;
const ONE = 1;
const REDIRECT_MIN = 300;
const REDIRECT_MAX = 400;
// Llamada a la API de compra: ".../cart", ".../cart/items" y ".../wishlist?x=1" casan; "/carrito" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5C%2F(cart%7Cwishlist)(%5C%2F%7C%24%7C%5C%3F)&flags=
const PURCHASE_CALL = /\/(cart|wishlist)(\/|$|\?)/;
export const ORIGIN = 'http://localhost:4321';
export const API = 'http://api.test:8000';
export const SECRET_TEXT = 'DETALLE-INTERNO-QX';
export const CACHE_PUBLIC = 'public, max-age=30, stale-while-revalidate=60';

export const IDS = [
  'a1111111-1111-4111-8111-111111111111',
  'b2222222-2222-4222-8222-222222222222',
  'c3333333-3333-4333-8333-333333333333',
  'd4444444-4444-4444-8444-444444444444',
];
export const FOREIGN_ID = 'f9999999-9999-4999-8999-999999999999';

export const watch = (n: number, over: Partial<ProductSummary> = {}): ProductSummary => ({
  id: IDS[n],
  slug: `reloj-${n}`,
  sku: `TA-000${n}`,
  name: `Reloj Número ${n}`,
  category: { slug: 'clasica', name: 'Clásica' },
  price: { amount: PRICE + n, currency: 'PEN' },
  original_price: null,
  discount_amount: null,
  movement: null,
  case_material: null,
  case_diameter_mm: null,
  water_resistance_m: null,
  main_image: { id: `i${n}`, url: `https://img.example.test/${n}.jpg`, alt: `Reloj ${n}` },
  availability: { status: 'in_stock', lead_time_days: null },
  ...over,
});
export const WATCHES = IDS.slice(0, -1).map((_id, n) => watch(n));

export type Call = { method: string; url: string; auth: string | null };
type Respond = () => Response | Promise<Response>;
export type Opts = { items?: ProductSummary[]; total?: number; wishlist?: Respond; cart?: Respond; products?: Respond };

/** `fetch` falso del catálogo, `/cart` y `/wishlist`. */
export function installCatalog(opts: Opts = {}) {
  const calls: Call[] = [];
  const items = opts.items ?? WATCHES;
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ method: init?.method ?? 'GET', url, auth: new Headers(init?.headers).get('authorization') });
    const rel = url.slice(API.length).split('?')[0].replace('/api/v1', '');
    if (rel === '/cart') return (opts.cart ?? (() => json(cartBody({ item_count: ONE }))))();
    if (rel === '/wishlist') return (opts.wishlist ?? (() => json(wishlistBody({ items: [], item_count: 0 }))))();
    if (rel === '/catalog/categories') return json([]);
    if (rel === '/catalog/attributes') return json({ movements: [], case_materials: [] });
    if (rel === '/catalog/products') return (opts.products ?? (() => json({ items, total: opts.total ?? items.length, page: ONE, page_size: PAGE_SIZE })))();
    return json({ error: { code: 'not_found', message: SECRET_TEXT, details: null } }, NOT_FOUND);
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    wishReads: (): Call[] => calls.filter((c) => c.method === 'GET' && c.url.split('?')[0].endsWith('/wishlist')),
    cartReads: (): Call[] => calls.filter((c) => c.method === 'GET' && c.url.split('?')[0].endsWith('/cart')),
    /** Llamadas a `/cart` o `/wishlist` de cualquier clase. */
    privateCalls: (): Call[] => calls.filter((c) => PURCHASE_CALL.test(c.url)),
    /** Lo que la página pide por su cuenta de `/cart` y `/wishlist` (sin las dos lecturas de la cabecera). */
    pageStoreCalls: (): Call[] => calls.filter((c) => PURCHASE_CALL.test(c.url) && !isHeaderRead(c)),
  };
}

/** Un solo valor del hidden por nombre; sin duplicados. */
export const hiddenFields = (form: Element): Record<string, string> =>
  Object.fromEntries([...form.querySelectorAll('input')].map((i) => [i.getAttribute('name') ?? '', i.getAttribute('value') ?? '']));

export async function renderCatalog(path = '/relojes', locals: { session?: typeof SESSION | null } = { session: SESSION }) {
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  const res = await container.renderToResponse(Catalog, { request: new Request(`${ORIGIN}${path}`), locals: locals as App.Locals, routeType: 'page' });
  const html = res.status >= REDIRECT_MIN && res.status < REDIRECT_MAX ? '' : await res.text();
  return { res, html, doc: parseHtml(html) };
}

/** Las tarjetas del catálogo (`li[id^="reloj-"]`). */
export const cards = (doc: Document): Element[] => [...doc.querySelectorAll('ul[aria-label="Relojes"] > li')];
