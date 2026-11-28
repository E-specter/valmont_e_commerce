import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import AdminLayout from '../../src/layouts/AdminLayout.astro';
import StoreLayout from '../../src/layouts/StoreLayout.astro';
import Home from '../../src/pages/index.astro';
import NotFound from '../../src/pages/404.astro';
import Nosotros from '../../src/pages/nosotros.astro';
import Catalog from '../../src/pages/relojes/index.astro';
import Product from '../../src/pages/relojes/[slug].astro';
import { FRONTEND } from '../helpers/css';
import { detail } from '../helpers/product-detail';
import { cartBody, wishlistBody } from '../helpers/purchase-api';
import { parseHtml } from '../helpers/render';
import { BEARER, SESSION, json } from '../helpers/t129';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-154 · páginas con `fetch` simulado (portada, catálogo, ficha, /404): la cabecera con contadores, una llamada por recurso y la
// privacidad (sin sesión nada de /cart ni /wishlist; el catálogo público nunca lleva el Bearer). Sin middleware: aquí se prueba el layout.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const OK = 200;
const SERVER_ERROR = 500;
const UNAUTHORIZED = 401;
const CART_N = 3;
const WISH_N = 2;
const MSG_LEAK = 'DETALLE-INTERNO-QX';
const NOT_FOUND = 404;
const PRICE = 8_450_000;
const PAGE_SIZE = 12;
const NINE = 9;

// Caché pública: "public, max-age=30" casa; "private, no-store" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Epublic&flags=
const PUBLIC_START = /^public/;
// Archivo de código de una página: "index.astro" y "salir.ts" casan; "logo.svg" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5C.(astro%7Cts)%24&flags=
const CODE_FILE = /\.(astro|ts)$/;
// Llamada del layout solo con la variante full: "headerVariant === 'full' ? await headerCounts(Astro) : null" casa; "await headerCounts(Astro)" no.
// Probar: https://regex101.com/?flavor=javascript&regex=headerVariant%5Cs*%3D%3D%3D%5Cs*'full'%5Cs*%5C%3F%5Cs*await%20headerCounts%5C(Astro%5C)%5Cs*%3A%5Cs*null&flags=
const FULL_ONLY = /headerVariant\s*===\s*'full'\s*\?\s*await headerCounts\(Astro\)\s*:\s*null/;
// Rastro de contadores en un archivo: "headerCounts" y "wishlistOnce" casan; "SiteHeader" no.
// Probar: https://regex101.com/?flavor=javascript&regex=counts%7CheaderCounts%7CwishlistOnce&flags=
const COUNTS_USE = /counts|headerCounts|wishlistOnce/;
// Salida a consola: "console.log(" casa; "consola" no.
// Probar: https://regex101.com/?flavor=javascript&regex=console%5C.&flags=
const CONSOLE = /console\./;
// API de navegador: "document.body" y "window" casan; "documento" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cbdocument%5Cb%7C%5Cbwindow%5Cb&flags=
const BROWSER_API = /\bdocument\b|\bwindow\b/;

type Call = { url: string; auth: string | null };
let calls: Call[];
type Overrides = { cart?: () => Response | Promise<Response>; wishlist?: () => Response | Promise<Response> };

const summary = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'tourbillon-aurora',
  sku: 'TA-0001',
  name: 'Tourbillon Aurora',
  category: { slug: 'clasica', name: 'Clásica' },
  price: { amount: PRICE, currency: 'PEN' },
  original_price: null,
  discount_amount: null,
  movement: null,
  case_material: null,
  case_diameter_mm: null,
  water_resistance_m: null,
  main_image: { id: 'i1', url: 'https://img.example.test/a.jpg', alt: 'Reloj' },
  availability: { status: 'in_stock', lead_time_days: null },
};

function stub(over: Overrides = {}): void {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
      if (url.endsWith('/cart')) return (over.cart ?? (() => json(cartBody({ item_count: CART_N }))))();
      if (url.endsWith('/wishlist')) return (over.wishlist ?? (() => json(wishlistBody({ item_count: WISH_N }))))();
      if (url.endsWith('/catalog/categories')) return json([]);
      if (url.endsWith('/catalog/attributes')) return json({ movements: [], case_materials: [] });
      if (url.includes('/catalog/products/')) return json(detail());
      if (url.includes('/catalog/products')) return json({ items: [summary], total: ONE, page: ONE, page_size: PAGE_SIZE });
      return json({ error: { code: 'not_found', message: MSG_LEAK, details: null } }, NOT_FOUND);
    }),
  );
}
const hits = (suffix: string): number => calls.filter((c) => c.url.endsWith(suffix)).length;
const privateCalls = (): Call[] => calls.filter((c) => c.url.endsWith('/cart') || c.url.endsWith('/wishlist'));
const catalogCalls = (): Call[] => calls.filter((c) => c.url.includes('/catalog/'));

type Component = Parameters<AstroContainer['renderToResponse']>[0];
type Page = { name: string; component: Component; path: string; params?: Record<string, string> };
const PAGES: Page[] = [
  { name: 'portada', component: Home, path: '/' },
  { name: 'catálogo', component: Catalog, path: '/relojes' },
  { name: 'catálogo con consulta', component: Catalog, path: '/relojes?category=clasica&page=1' },
  { name: 'ficha', component: Product, path: '/relojes/tourbillon-aurora', params: { slug: 'tourbillon-aurora' } },
  { name: '/404', component: NotFound, path: '/404' },
];

type Locals = { session?: typeof SESSION | null; supabase?: unknown };
async function render(p: Page, locals: Locals = {}): Promise<{ res: Response; doc: Document; html: string }> {
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  const res = await container.renderToResponse(p.component, { request: new Request(`http://localhost:4321${p.path}`), params: p.params, locals: locals as App.Locals, routeType: 'page' });
  const html = await res.text();
  return { res, doc: parseHtml(html), html };
}
const header = (doc: Document): Element => doc.querySelector('header.site-header') as Element;
const label = (doc: Document, href: string): string | null => header(doc).querySelector(`a[href="${href}"]`)?.getAttribute('aria-label') ?? null;
const badges = (doc: Document): string[] => [...header(doc).querySelectorAll('.badge')].map((b) => (b.textContent ?? '').trim());
const WISH = '/cuenta/lista-de-deseos';
const CART = '/carrito';

beforeEach(() => stub());
afterEach(() => vi.unstubAllGlobals());

describe.each(PAGES)('$name · con sesión', (p) => {
  test('la cabecera muestra los números del servidor (carrito y lista) y el nombre accesible los lleva', async () => {
    const { res, doc } = await render(p, { session: SESSION });
    expect(res.status === OK || p.path === '/404').toBe(true);
    expect(label(doc, CART)).toBe(`Carrito, ${CART_N} relojes`);
    expect(label(doc, WISH)).toBe(`Lista de deseos, ${WISH_N} relojes guardados`);
    expect(badges(doc).sort()).toEqual([String(WISH_N), String(CART_N)].sort());
  });

  test('UNA llamada a GET /cart y UNA a GET /wishlist por página renderizada, con el Bearer de la sesión', async () => {
    await render(p, { session: SESSION });
    expect(hits('/cart')).toBe(ONE);
    // La ficha (T-062) lee la lista por su cuenta además de la cabecera: duplicado aceptado en el paquete (TC-3).
    expect(hits('/wishlist')).toBeGreaterThanOrEqual(ONE);
    expect(hits('/wishlist')).toBeLessThanOrEqual(p.path.startsWith('/relojes/') ? TWO : ONE);
    expect(privateCalls().every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
  });

  test('el catálogo público sigue sin enviar el Bearer (el token solo viaja a /cart y /wishlist)', async () => {
    await render(p, { session: SESSION });
    expect(catalogCalls().every((c) => c.auth === null)).toBe(true);
  });

  test('carrito 0 y lista 0 → sin badges y con los nombres de siempre', async () => {
    stub({ cart: () => json(cartBody({ items: [], item_count: NONE })), wishlist: () => json(wishlistBody({ items: [], item_count: NONE })) });
    const { doc } = await render(p, { session: SESSION });
    expect(badges(doc)).toEqual([]);
    expect(label(doc, CART)).toBe('Carrito');
    expect(label(doc, WISH)).toBe('Lista de deseos');
  });

  test.each([
    ['/cart 500', { cart: () => json({ error: { code: 'internal', message: MSG_LEAK, details: null } }, SERVER_ERROR) }],
    ['/wishlist 500', { wishlist: () => json({ error: { code: 'internal', message: MSG_LEAK, details: null } }, SERVER_ERROR) }],
    ['/cart con otra forma', { cart: () => json({ hola: 'mundo' }) }],
    ['/wishlist con otra forma', { wishlist: () => json({ item_count: 'tres' }) }],
    [
      '/cart sin red',
      {
        cart: () => {
          throw new TypeError('fetch failed');
        },
      },
    ],
  ] as [string, Overrides][])('si %s: la página se sirve igual (mismo estado), sin contadores y sin filtrar detalles', async (_n, over) => {
    const baseline = await render(p, { session: SESSION });
    stub(over);
    const { res, doc, html } = await render(p, { session: SESSION });
    expect(res.status).toBe(baseline.res.status);
    expect(badges(doc)).toEqual([]);
    expect(label(doc, CART)).toBe('Carrito');
    expect(label(doc, WISH)).toBe('Lista de deseos');
    expect(html).not.toContain(MSG_LEAK);
    expect(html).not.toContain('fetch failed');
    expect(html).not.toContain(BEARER);
  });

  test('un 401 de /cart no cierra la sesión ni redirige: página normal sin contadores', async () => {
    const signOut = vi.fn();
    stub({ cart: () => json({ error: { code: 'unauthorized', message: MSG_LEAK, details: null } }, UNAUTHORIZED) });
    const baseline = p.path === '/404' ? NOT_FOUND : OK;
    const { res, doc } = await render(p, { session: SESSION, supabase: { auth: { signOut } } });
    expect(res.status).toBe(baseline);
    expect(res.headers.get('location')).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
    expect(badges(doc)).toEqual([]);
  });

  test('no se filtra el correo ni el id del usuario al HTML', async () => {
    const { html } = await render(p, { session: SESSION });
    expect(html).not.toContain(SESSION.email);
    expect(html).not.toContain(SESSION.userId);
  });
});

describe.each(PAGES)('$name · sin sesión', (p) => {
  test.each([
    ['locals sin sesión (null)', { session: null }],
    ['locals vacío', {}],
  ] as [string, Locals][])('%s: CERO llamadas a /cart y /wishlist y los nombres de siempre', async (_n, locals) => {
    const { doc } = await render(p, locals);
    expect(privateCalls()).toEqual([]);
    expect(badges(doc)).toEqual([]);
    expect(label(doc, CART)).toBe('Carrito');
    expect(label(doc, WISH)).toBe('Lista de deseos');
    expect(label(doc, '/cuenta')).toBe('Mi cuenta');
  });

  test('la cabecera es idéntica con `session: null` y con `locals` vacío; y no cambia por el estado de la API', async () => {
    const a = header((await render(p, { session: null })).doc).outerHTML;
    const b = header((await render(p, {})).doc).outerHTML;
    stub({ cart: () => json({}, SERVER_ERROR), wishlist: () => json({}, SERVER_ERROR) });
    const c = header((await render(p, {})).doc).outerHTML;
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  test('la página anónima no contiene datos de ningún usuario (misma respuesta para todos: cacheable)', async () => {
    const anonymous = await render(p, {});
    stub({ cart: () => json(cartBody({ item_count: NINE })), wishlist: () => json(wishlistBody({ item_count: NINE })) });
    const again = await render(p, {});
    expect(again.html).toBe(anonymous.html);
  });
});

describe('cabecera de la portada y el catálogo conservan su Cache-Control de página (el middleware lo pisa solo con sesión)', () => {
  test('sin sesión: portada, catálogo y ficha salen con `public`', async () => {
    const [home, catalog, product] = await Promise.all([render(PAGES[0]), render(PAGES[1]), render(PAGES[3])]);
    [home, catalog, product].forEach(({ res }) => expect(res.headers.get('cache-control')).toMatch(PUBLIC_START));
  });
});

describe('StoreLayout · variantes y límites', () => {
  async function layout(headerVariant: 'full' | 'compact', locals: Locals): Promise<Document> {
    const container = await AstroContainer.create();
    const html = await container.renderToString(StoreLayout, { props: { title: 'Prueba', headerVariant }, locals: locals as App.Locals, slots: { default: '<p>contenido</p>' } });
    return parseHtml(html);
  }

  test('full con sesión → contadores y una lectura de cada recurso', async () => {
    const doc = await layout('full', { session: SESSION });
    expect(badges(doc).sort()).toEqual([String(WISH_N), String(CART_N)].sort());
    expect(hits('/cart')).toBe(ONE);
    expect(hits('/wishlist')).toBe(ONE);
  });

  test('compact con sesión → NO llama a la API y no pinta contadores ni accesos', async () => {
    const doc = await layout('compact', { session: SESSION });
    expect(privateCalls()).toEqual([]);
    expect(doc.querySelectorAll('.badge')).toHaveLength(NONE);
    expect(doc.querySelector(`a[href="${CART}"]`)).toBeNull();
    expect(doc.querySelector('main')?.textContent).toContain('contenido');
  });

  test('full sin sesión → ninguna llamada', async () => {
    await layout('full', {});
    expect(privateCalls()).toEqual([]);
  });

  test('el backoffice (AdminLayout) con sesión no llama a /cart ni /wishlist y no tiene contadores', async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(AdminLayout, {
      props: { title: 'Panel', section: 'panel', userName: 'Ana' },
      locals: { session: SESSION } as App.Locals,
      slots: { default: '<p>panel</p>' },
    });
    expect(privateCalls()).toEqual([]);
    expect(parseHtml(html).querySelectorAll('.badge[data-kind="count"]')).toHaveLength(NONE);
  });

  test('una página prerenderizada (/nosotros) no pasa por el middleware: sin `locals.session` no llama a la API ni muestra contadores', async () => {
    const { doc } = await render({ name: 'nosotros', component: Nosotros, path: '/nosotros' }, {});
    expect(privateCalls()).toEqual([]);
    expect(label(doc, CART)).toBe('Carrito');
    expect(badges(doc)).toEqual([]);
  });
});

describe('arquitectura: solo el layout llama a `headerCounts`', () => {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
  const src = (rel: string): string => readFileSync(join(FRONTEND, rel), 'utf8');

  test('ninguna página importa ni llama a `headerCounts`', () => {
    const pages = walk(join(FRONTEND, 'src/pages')).filter((f) => CODE_FILE.test(f));
    expect(pages.length).toBeGreaterThan(NONE);
    pages.forEach((f) => expect(readFileSync(f, 'utf8'), f).not.toContain('headerCounts'));
  });

  test('StoreLayout lo llama solo con la variante full', () => {
    const layoutSrc = src('src/layouts/StoreLayout.astro');
    expect(layoutSrc).toMatch(FULL_ONLY);
  });

  test('AdminLayout no importa los contadores', () => {
    expect(src('src/layouts/AdminLayout.astro')).not.toMatch(COUNTS_USE);
  });

  test('counts.ts no registra nada (sin console) y es solo de servidor (sin `client:` ni `document`)', () => {
    const s = src('src/lib/server/counts.ts');
    expect(s).not.toMatch(CONSOLE);
    expect(s).not.toMatch(BROWSER_API);
  });
});
