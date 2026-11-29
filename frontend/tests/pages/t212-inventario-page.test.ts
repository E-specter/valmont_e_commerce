import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Inventario from '../../src/pages/admin/inventario/index.astro';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { MSG_INV_THRESHOLD_INVALID, STOCK_STATUS_LABEL, stockPill } from '../../src/lib/admin/inventory';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION, USER_ID, inSequence, json } from '../helpers/t129';
import {
  BACKEND_MSG, HOSTILE, OTHER_ID, PAGE_PATH, SETTINGS_PATH, STOCK_PATH, STATUS_OF, THRESHOLD,
  apiError, bodyInvalid, installInventoryBackend, item, manyItems, pageOf,
} from '../helpers/t212';
import { text } from '../helpers/ui';

// T-212 · ruta GET|POST /admin/inventario con la Container API y un `fetch` falso como backend de identity e inventory.
// Como en T-149, `rewrite` se sustituye por una respuesta con el estado de la página destino; la lógica de requireAdmin y
// adminErrorResponse es la real. De extremo a extremo se prueba en el E2E.
const hoisted = vi.hoisted(() => {
  const FORBIDDEN_CODE = 403;
  const UNAVAILABLE_CODE = 503;
  const NOT_FOUND_CODE = 404;
  const OK_CODE = 200;
  const status: Record<string, number> = { '/admin/sin-permiso': FORBIDDEN_CODE, '/admin/no-disponible': UNAVAILABLE_CODE, '/404': NOT_FOUND_CODE };
  return { rewrites: [] as string[], status, ok: OK_CODE };
});

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));
vi.mock('../../src/lib/server/admin', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/lib/server/admin')>();
  const wrap = (a: Parameters<typeof real.requireAdmin>[0]) => ({
    locals: a.locals,
    url: a.url,
    request: a.request,
    cookies: a.cookies,
    rewrite: async (path: string) => {
      hoisted.rewrites.push(path);
      return new Response(`rewrite:${path}`, { status: hoisted.status[path] ?? hoisted.ok });
    },
  });
  return {
    ...real,
    requireAdmin: (a: Parameters<typeof real.requireAdmin>[0]) => real.requireAdmin(wrap(a) as never),
    adminErrorResponse: (a: Parameters<typeof real.adminErrorResponse>[0], e: unknown) => real.adminErrorResponse(wrap(a) as never, e),
  };
});

const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const TOTAL_45 = 45;
const LONG_Q = 150;
const MAX_Q = 100;
const MAX_PAGE_SIZE = 48;
const OVERSIZE_PAGE = 500;
const FAR_PAGE = 999;
const THRESHOLD_NEW = 7;
const ON_HAND_ROW = 17;
const RESERVED_ROW = 3;
const AVAILABLE_ROW = 11;
const COST = 987_001_337;
const DECIMAL = 1.5;
const MAX_INT = 2_147_483_647;
const MIN_ECHO = 10;
const PAGE_LIMIT_MS = 1500;
const FOUND = ST.FOUND;
const SEE_OTHER = ST.SEE_OTHER;
const OK = ST.OK;
const FORBIDDEN = ST.FORBIDDEN;
const UNAVAILABLE = ST.UNAVAILABLE;
const UNPROCESSABLE = ST.UNPROCESSABLE;
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const ALLOWED_KEYS = ['status', 'q', 'page', 'page_size'];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://localhost:4321.evil.example', 'http://127.0.0.1:4321', 'https://localhost:4321'];
const DETAIL_ID = '0a0a0a0a-1111-4222-8333-444455556666';
const STATUSES = ['in_stock', 'low_stock', 'out_of_stock', 'on_request'] as const;
const STATUS_LABELS = ['Todos', ...STATUSES.map((s) => STOCK_STATUS_LABEL[s])];

let signOut: ReturnType<typeof vi.fn>;
type Init = { session?: unknown; cookie?: string; method?: string; fields?: Record<string, string>; origin?: string | null; body?: string; contentType?: string };

async function render(query = '', init: Init = {}) {
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET';
  const body = hasBody ? (init.body ?? new URLSearchParams(init.fields ?? {}).toString()) : undefined;
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  const headers: Record<string, string> = {
    cookie: init.cookie ?? COOKIE_HEADER,
    ...(hasBody ? { 'content-type': init.contentType ?? 'application/x-www-form-urlencoded' } : {}),
    ...(hasBody && origin !== null ? { origin } : {}),
  };
  const request = new Request(`${ORIGIN}${PAGE_PATH}${query}`, { method, headers, body });
  const session = 'session' in init ? init.session : SESSION;
  const supabase = { auth: { signOut } };
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(Inventario, { request, locals: { session, supabase } as never, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
const get = (query = '', init: Init = {}) => render(query, init);
const post = (fields: Record<string, string>, init: Init = {}, query = '') =>
  render(query, { method: 'POST', fields: { intent: 'threshold', ...fields }, ...init });

const rows = (d: Document): Element[] => [...d.querySelectorAll('tbody tr')];
const input = (d: Document, name: string): HTMLInputElement | null => d.querySelector(`input[name="${name}"]`);
const pager = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('nav[aria-label="Paginación"] a')] as HTMLAnchorElement[];
const pageLink = (d: Document, n: number): HTMLAnchorElement | undefined => pager(d).find((a) => a.getAttribute('aria-label') === `Página ${n}`);
const params = (href: string | null): URLSearchParams => new URL(href ?? '', 'http://x.test').searchParams;
const link = (d: Document, label: string): HTMLAnchorElement | undefined => [...d.querySelectorAll('a')].find((a) => text(a) === label) as HTMLAnchorElement | undefined;
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const mainText = (d: Document): string => text(d.querySelector('main'));
const listing = (items: unknown[] = [item()]) => installInventoryBackend({ stock: (seen) => json(pageOf(items, seen)) });
/** Formulario del umbral: el que envía `intent=threshold`. */
const thresholdForm = (d: Document): HTMLFormElement | null => (d.querySelector('input[name="intent"][value="threshold"]')?.closest('form') as HTMLFormElement | null) ?? null;
const thresholdInput = (d: Document): HTMLInputElement | null => input(d, 'low_stock_threshold');
const describedText = (d: Document, el: Element | null): string =>
  (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => text(d.querySelector(`[id="${id}"]`))).join(' ').trim();

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
  hoisted.rewrites.length = NONE;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin/inventario · 200 con datos', () => {
  test('200: único h1 «Inventario», noindex, respuesta privada y una tabla con caption y una fila por reloj', async () => {
    listing(manyItems(THREE));
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Inventario');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(doc.querySelectorAll('table')).toHaveLength(ONE);
    expect(text(doc.querySelector('table caption'))).not.toBe('');
    expect(rows(doc)).toHaveLength(THREE);
  });

  test('pide /identity/me y luego UNA GET de existencias y UNA GET de ajustes, con el Bearer de la sesión', async () => {
    const be = listing();
    await get();
    expect(be.calls[NONE].url.pathname).toBe('/api/v1/identity/me');
    expect(be.stocks().map((c) => c.method)).toEqual(['GET']);
    expect(be.settingsReads()).toHaveLength(ONE);
    expect(be.calls).toHaveLength(THREE);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
  });

  test('stock y umbral se piden en paralelo: ninguno espera a que termine el otro', async () => {
    let releaseSettings: () => void = () => undefined;
    const settingsArrived = new Promise<void>((ok) => (releaseSettings = ok));
    let stockSawSettings = false;
    installInventoryBackend({
      stock: async (seen) => {
        stockSawSettings = await Promise.race([settingsArrived.then(() => true), new Promise<boolean>((ok) => setTimeout(() => ok(false), PAGE_LIMIT_MS))]);
        return json(pageOf([item()], seen));
      },
      settings: () => {
        releaseSettings();
        return json({ low_stock_threshold: THRESHOLD });
      },
    });
    const { res } = await get();
    expect(res.status).toBe(OK);
    expect(stockSawSettings).toBe(true);
  });

  test('sin filtros la consulta solo lleva page_size fijo (entre 1 y 48), nunca elegido por la URL', async () => {
    const be = listing();
    await get();
    const sent = be.stocks()[NONE].params;
    expect(Object.keys(sent)).toEqual(['page_size']);
    expect(Number(sent.page_size)).toBeGreaterThanOrEqual(ONE);
    expect(Number(sent.page_size)).toBeLessThanOrEqual(MAX_PAGE_SIZE);
  });

  test('solo lectura en un GET: ninguna llamada que no sea GET ni a otra ruta', async () => {
    const be = listing();
    await get('?status=low_stock&q=Ana');
    expect(be.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(be.others()).toHaveLength(NONE);
  });

  test('cada fila: SKU, nombre, cifras tal como llegan (sin cálculos), pill de stockPill y enlace al detalle', async () => {
    // available a propósito inconsistente con on_hand − reserved: el cliente no recalcula.
    listing([item({ product_id: DETAIL_ID, sku: 'QA-T212-AAA', name: 'Reloj Uno', on_hand: ON_HAND_ROW, reserved: RESERVED_ROW, available: AVAILABLE_ROW, status: 'low_stock' })]);
    const { doc } = await get();
    const [row] = rows(doc);
    const cells = [...row.querySelectorAll('td, th')].map((c) => text(c));
    expect(text(row)).toContain('QA-T212-AAA');
    expect(text(row)).toContain('Reloj Uno');
    ['17', '3', '11'].forEach((n) => expect(cells, n).toContain(n));
    expect(cells).not.toContain('14');
    expect(text(row.querySelector('.pill'))).toBe(stockPill('low_stock').label);
    expect(row.querySelector('.pill')?.getAttribute('data-tone')).toBe(stockPill('low_stock').tone);
    expect(new URL(row.querySelector('a')?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(`${PAGE_PATH}/${DETAIL_ID}`);
  });

  test.each(STATUSES)('estado %s: texto del mapa de D-IP5 (punto + texto) y tono %s', async (status) => {
    listing([item({ status })]);
    const { doc } = await get();
    const pill = rows(doc)[NONE].querySelector('.pill');
    expect(text(pill)).toBe(STATUS_OF[status]);
    expect(pill?.getAttribute('data-tone')).toBe({ in_stock: 'paid', low_stock: 'active', out_of_stock: 'cancelled', on_request: 'transit' }[status]);
    expect(pill?.querySelector('.dot')).not.toBeNull();
  });

  test('«Borrador» solo en los relojes con product_status draft', async () => {
    listing([item({ sku: 'QA-DRAFT', name: 'Reloj Borrador', product_status: 'draft' }), item({ sku: 'QA-PUB', name: 'Reloj Publicado', product_status: 'published' })]);
    const { doc } = await get();
    const [draft, published] = rows(doc);
    expect(text(draft)).toContain('Borrador');
    expect(text(published)).not.toContain('Borrador');
  });

  test('el enlace del reloj es el único foco de la fila: un solo enlace y ningún botón por fila', async () => {
    listing(manyItems(THREE));
    const { doc } = await get();
    rows(doc).forEach((r) => {
      expect(r.querySelectorAll('a')).toHaveLength(ONE);
      expect(r.querySelectorAll('button, input, select, [tabindex]:not([tabindex="-1"])')).toHaveLength(NONE);
    });
  });

  test('cada enlace de fila apunta a /admin/inventario/{product_id}; el id sale del servidor', async () => {
    const items = manyItems(THREE);
    listing(items);
    const { doc } = await get();
    rows(doc).forEach((r, i) => expect(new URL(r.querySelector('a')?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(`${PAGE_PATH}/${items[i].product_id}`));
  });

  test('si el enlace de fila lleva `volver`, solo contiene claves de la lista cerrada del listado', async () => {
    listing(manyItems(ONE));
    const { doc } = await get('?status=low_stock&q=Ana&evil=1&user_id=x');
    const back = params(rows(doc)[NONE].querySelector('a')?.getAttribute('href') ?? null).get('volver');
    if (back !== null) {
      const keys = [...new URLSearchParams(back).keys()];
      keys.forEach((k) => expect(['q', 'status', 'page'], k).toContain(k));
      expect(back).not.toContain('evil');
      expect(back).not.toContain('user_id');
    }
  });

  test('el menú: «Inventario» es el enlace actual (aria-current="page") a /admin/inventario y es el único actual', async () => {
    listing();
    const { doc } = await get();
    const nav = doc.querySelector('nav[aria-label="Administración"]');
    const current = nav?.querySelector('a[href="/admin/inventario"]');
    expect(current?.getAttribute('aria-current')).toBe('page');
    expect(nav?.querySelectorAll('a[aria-current="page"]')).toHaveLength(ONE);
    expect(nav?.querySelectorAll('[aria-disabled="true"]')).toHaveLength(ADMIN_NAV.filter((e) => !e.enabled).length);
  });

  test('nunca se pinta el Bearer ni el id del administrador', async () => {
    listing([item()]);
    const { html } = await get();
    [BEARER, USER_ID, OTHER_ID].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('nombre y SKU hostiles se pintan como texto, sin scripts ni elementos inyectados', async () => {
    listing([item({ name: HOSTILE, sku: HOSTILE })]);
    const { doc } = await get();
    expect([...doc.querySelectorAll('script')].some((el) => (el.textContent ?? '').includes('__pwn'))).toBe(false);
    expect(doc.querySelector('img[src="x"], [onerror]')).toBeNull();
    expect(text(rows(doc)[NONE])).toContain(HOSTILE);
  });

  test('campos que el contrato no tiene (costo, nota interna) no llegan a la pantalla aunque el servidor los enviara', async () => {
    listing([{ ...item(), cost_price: COST, internal_note: 'NOTA-INTERNA-QX', actor_id: OTHER_ID }]);
    const { html } = await get();
    ['NOTA-INTERNA-QX', '987001337', OTHER_ID].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('console limpia: la página no escribe en la consola del servidor', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    listing();
    await get('?status=low_stock&q=Ana');
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET /admin/inventario · la consulta sale solo de parseInventoryQuery (lista cerrada)', () => {
  test('filtros válidos viajan al backend con exactamente las claves permitidas', async () => {
    const be = listing();
    await get('?status=low_stock&q=Ana&page=2');
    expect(be.stocks()[NONE].params).toMatchObject({ status: 'low_stock', q: 'Ana', page: '2' });
    expect(Object.keys(be.stocks()[NONE].params).sort()).toEqual([...ALLOWED_KEYS].sort());
  });

  test.each(STATUSES)('?status=%s viaja tal cual', async (status) => {
    const be = listing();
    await get(`?status=${status}`);
    expect(be.stocks()[NONE].params.status).toBe(status);
  });

  test.each(['?status=otro', '?status=Low_Stock', '?status=LOW_STOCK', '?status=agotado', '?status=', '?page=0', '?page=-1', '?page=1e3', '?page=abc', '?page=12345', '?page=1.5', `?page=${FAR_PAGE + TWO}`])(
    '%s se ignora sin error: 200 y ningún valor inválido llega al backend',
    async (query) => {
      const be = listing();
      const { res } = await get(query);
      expect(res.status).toBe(OK);
      const sent = be.stocks()[NONE].params;
      expect(Object.keys(sent)).toEqual(['page_size']);
    },
  );

  test('?q= de 101 caracteres no rompe la página: se recorta a 100', async () => {
    const be = listing();
    const { res } = await get(`?q=${'a'.repeat(MAX_Q + ONE)}`);
    expect(res.status).toBe(OK);
    expect(be.stocks()[NONE].params.q).toHaveLength(MAX_Q);
    await get(`?q=${'z'.repeat(LONG_Q)}`);
    expect(be.stocks()[ONE].params.q).toHaveLength(MAX_Q);
  });

  test('claves ajenas se descartan: product_id, user_id, role, sort, page_size=500, offset, order_by, limit, id, category', async () => {
    const be = listing();
    await get(`?product_id=${OTHER_ID}&user_id=${OTHER_ID}&role=admin&sort=asc&page_size=${OVERSIZE_PAGE}&offset=40&order_by=sku&limit=999&id=1&category=x&status=low_stock`);
    const sent = be.stocks()[NONE].params;
    expect(sent.status).toBe('low_stock');
    expect(Object.keys(sent).filter((k) => !ALLOWED_KEYS.includes(k))).toEqual([]);
    expect(Number(sent.page_size)).toBeLessThanOrEqual(MAX_PAGE_SIZE);
    expect(sent.page_size).not.toBe(String(OVERSIZE_PAGE));
  });

  test('un parámetro repetido no se convierte en lista: gana un solo valor', async () => {
    const be = listing();
    await get('?status=low_stock&status=in_stock&q=a&q=b');
    expect(be.stocks()[NONE].url.searchParams.getAll('status')).toHaveLength(ONE);
    expect(be.stocks()[NONE].url.searchParams.getAll('q')).toHaveLength(ONE);
  });

  test('q se recorta de espacios; los espacios internos se conservan', async () => {
    const be = listing();
    await get(`?q=${encodeURIComponent('  Ana   María  ')}`);
    expect(be.stocks()[NONE].params.q).toBe('Ana   María');
  });

  test('q vacío o solo espacios no es un filtro: no se envía', async () => {
    const be = listing([]);
    await get(`?q=${encodeURIComponent('   ')}`);
    expect(Object.keys(be.stocks()[NONE].params)).toEqual(['page_size']);
  });

  test('q con caracteres de SQL o HTML viaja como parámetro codificado y se pinta escapado en el campo', async () => {
    const hostile = `'; DROP TABLE products; -- <b>x</b>`;
    const be = listing([]);
    const { res, doc } = await get(`?q=${encodeURIComponent(hostile)}`);
    expect(res.status).toBe(OK);
    expect(be.stocks()[NONE].params.q).toBe(hostile);
    expect(doc.querySelector('main b')).toBeNull();
    expect(input(doc, 'q')?.getAttribute('value')).toBe(hostile);
  });

  test('q hostil en la URL se escapa en el campo (sin scripts inyectados)', async () => {
    listing([]);
    const attack = '"><script>window.__pwn=1</script>';
    const { doc } = await get(`?q=${encodeURIComponent(attack)}`);
    expect([...doc.querySelectorAll('script')].some((el) => (el.textContent ?? '').includes('__pwn'))).toBe(false);
    expect(input(doc, 'q')?.getAttribute('value')).toBe(attack);
  });

  test('q con &, #, +, %, espacios y eñe viaja intacto y vuelve intacto en los enlaces de chips y de página', async () => {
    const special = 'Ñandú & Co #1+2 100%';
    const be = installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(THREE), seen, { total: TOTAL_45 })) });
    const { doc } = await get(`?q=${encodeURIComponent(special)}&status=low_stock`);
    expect(be.stocks()[NONE].params.q).toBe(special);
    const hrefs = [...doc.querySelectorAll('main a[href*="q="], nav[aria-label="Paginación"] a')].map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(ONE);
    hrefs.filter((h) => h?.includes('q=')).forEach((h) => expect(params(h).get('q'), String(h)).toBe(special));
  });
});

describe('GET /admin/inventario · filtros (GET, sin JavaScript)', () => {
  test('el formulario de búsqueda es un GET hacia /admin/inventario con campo type=search name=q, etiqueta «Buscar», 100 de máximo y botón «Aplicar» de envío', async () => {
    listing();
    const { doc } = await get('?q=Ana');
    const q = input(doc, 'q');
    const form = q?.closest('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(new URL(form?.getAttribute('action') ?? PAGE_PATH, ORIGIN).pathname).toBe(PAGE_PATH);
    expect(q?.getAttribute('type')).toBe('search');
    expect(q?.getAttribute('maxlength')).toBe(String(MAX_Q));
    expect(text(doc.querySelector(`label[for="${q?.id}"]`))).toContain('Buscar');
    const apply = [...(form?.querySelectorAll('button') ?? [])].find((b) => text(b).includes('Aplicar'));
    expect(apply?.getAttribute('type')).not.toBe('button');
  });

  test('los filtros válidos se pintan: q en el campo y el chip del estado activo (aria-current)', async () => {
    listing();
    const { doc } = await get('?status=low_stock&q=Ana&evil=1&page=zz');
    expect(input(doc, 'q')?.getAttribute('value')).toBe('Ana');
    expect(link(doc, 'Stock bajo')?.getAttribute('aria-current')).toBeTruthy();
    ['Disponible', 'Agotado', 'Bajo pedido', 'Todos'].forEach((l) => expect(link(doc, l)?.getAttribute('aria-current') ?? null, l).toBeNull());
  });

  test('los filtros inválidos no se pintan: campo vacío y «Todos» activo', async () => {
    listing();
    const { doc } = await get('?status=otro&q=');
    expect(input(doc, 'q')?.getAttribute('value') ?? '').toBe('');
    expect(link(doc, 'Todos')?.getAttribute('aria-current')).toBeTruthy();
  });

  test('chips «Todos» y los 4 estados son enlaces (funcionan sin JavaScript), en ese orden', async () => {
    listing();
    const { doc } = await get();
    const chips = [...doc.querySelectorAll('main a')].filter((a) => STATUS_LABELS.includes(text(a)));
    expect(chips.map((a) => text(a))).toEqual(STATUS_LABELS);
    chips.forEach((a) => expect(new URL(a.getAttribute('href') ?? '', ORIGIN).pathname).toBe(PAGE_PATH));
  });

  test('exactamente un chip activo (aria-current) y es el del estado de la URL', async () => {
    listing();
    const { doc } = await get('?status=out_of_stock');
    const active = [...doc.querySelectorAll('main a[aria-current]')].filter((a) => STATUS_LABELS.includes(text(a)));
    expect(active.map((a) => text(a))).toEqual(['Agotado']);
  });

  test('cada chip lleva su estado, conserva q y vuelve a la página 1; «Todos» quita el estado', async () => {
    listing(manyItems(THREE));
    const { doc } = await get('?status=low_stock&q=Ana&page=3');
    STATUSES.forEach((s) => {
      const p = params(link(doc, STOCK_STATUS_LABEL[s])?.getAttribute('href') ?? null);
      expect(p.get('status'), s).toBe(s);
      expect(p.get('q'), s).toBe('Ana');
      expect([null, '1'], s).toContain(p.get('page'));
    });
    const all = params(link(doc, 'Todos')?.getAttribute('href') ?? null);
    expect(all.get('status')).toBeNull();
    expect(all.get('q')).toBe('Ana');
    expect([null, '1']).toContain(all.get('page'));
  });

  test('aplicar conserva el estado activo (campo oculto) y nunca arrastra page ni page_size: aplicar → página 1', async () => {
    listing(manyItems(THREE));
    const { doc } = await get('?status=out_of_stock&q=Ana&page=3');
    const form = input(doc, 'q')?.closest('form');
    expect(form?.querySelector('input[name="status"]')?.getAttribute('value')).toBe('out_of_stock');
    expect(form?.querySelector('input[name="page"]')).toBeNull();
    expect(form?.querySelector('input[name="page_size"]')).toBeNull();
  });

  test('sin estado activo el formulario no envía un status vacío', async () => {
    listing();
    const { doc } = await get('?q=Ana');
    expect(input(doc, 'q')?.closest('form')?.querySelector('input[name="status"]')).toBeNull();
  });

  test('«Limpiar» lleva a /admin/inventario sin consulta', async () => {
    listing();
    const { doc } = await get('?status=low_stock&q=Ana');
    const clear = [...doc.querySelectorAll('main a')].find((a) => text(a).startsWith('Limpiar'));
    expect(clear).toBeDefined();
    const target = new URL(clear?.getAttribute('href') ?? '', ORIGIN);
    expect(target.pathname).toBe(PAGE_PATH);
    expect(target.search).toBe('');
  });

  test('no hay filtro por categoría ni por precio (el contrato no lo ofrece)', async () => {
    listing();
    const { doc } = await get();
    expect(doc.querySelector('[name="category"], [name="category_id"], [name="min_price"], select[name]')).toBeNull();
  });
});

describe('GET /admin/inventario · paginación', () => {
  const filtered = '?status=low_stock&q=Ana';
  const many = () => installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(THREE), seen, { total: TOTAL_45 })) });

  test('45 filas con el tamaño de página que envió la página → varias páginas; la actual lleva aria-current', async () => {
    many();
    const { doc } = await get('?page=2');
    const numbered = pager(doc).filter((a) => a.getAttribute('aria-label')?.startsWith('Página '));
    expect(numbered.length).toBeGreaterThanOrEqual(TWO);
    expect(pageLink(doc, TWO)?.getAttribute('aria-current')).toBe('page');
    expect(pageLink(doc, ONE)?.getAttribute('aria-current')).toBeNull();
  });

  test('los enlaces de página conservan estado y texto, y cambian solo page; page_size nunca aparece', async () => {
    many();
    const { doc } = await get(filtered);
    const target = pageLink(doc, TWO);
    expect(new URL(target?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(PAGE_PATH);
    expect(Object.fromEntries(params(target?.getAttribute('href') ?? null).entries())).toEqual({ status: 'low_stock', q: 'Ana', page: String(TWO) });
    pager(doc).forEach((a) => expect(a.getAttribute('href') ?? '').not.toContain('page_size'));
  });

  test('Anterior y Siguiente (rel=prev/next) respetan los filtros', async () => {
    many();
    const { doc } = await get(`${filtered}&page=2`);
    const prev = doc.querySelector('a[rel="prev"]')?.getAttribute('href') ?? null;
    const next = doc.querySelector('a[rel="next"]')?.getAttribute('href') ?? null;
    expect(params(next).get('page')).toBe(String(THREE));
    expect(params(next).get('status')).toBe('low_stock');
    expect([null, '1']).toContain(params(prev).get('page'));
    expect(params(prev).get('q')).toBe('Ana');
  });

  test('con una sola página no se pinta la paginación', async () => {
    listing(manyItems(THREE));
    const { doc } = await get();
    expect(pager(doc)).toHaveLength(NONE);
  });

  test('una página fuera de rango (items vacíos y total > 0): 200, sin tabla, sin error y sin redirigir', async () => {
    installInventoryBackend({ stock: (seen) => json(pageOf([], seen, { total: TOTAL_45, page: FAR_PAGE })) });
    const { res, doc } = await get(`?status=low_stock&q=Ana&page=${FAR_PAGE}`);
    expect(res.status).toBe(OK);
    expect(res.headers.get('location')).toBeNull();
    expect(doc.querySelector('table')).toBeNull();
    expect(doc.querySelector('main [role="alert"]')).toBeNull();
  });
});

describe('GET /admin/inventario · vacío, error y umbral', () => {
  const empty = () => installInventoryBackend({ stock: (seen) => json(pageOf([], seen)) });

  test('vacío con filtros: «Sin resultados», «Limpiar filtros» sin consulta, sin tabla y sin alerta de error', async () => {
    empty();
    const { res, doc } = await get('?status=out_of_stock&q=zzzz');
    expect(res.status).toBe(OK);
    expect(mainText(doc)).toContain('Sin resultados');
    expect(doc.querySelector('table')).toBeNull();
    expect(doc.querySelector('main [role="alert"]')).toBeNull();
    const clear = [...doc.querySelectorAll('main a')].filter((a) => text(a) === 'Limpiar filtros');
    expect(clear.length).toBeGreaterThanOrEqual(ONE);
    clear.forEach((a) => expect(new URL(a.getAttribute('href') ?? '', ORIGIN).search).toBe(''));
  });

  test('vacío sin filtros: 200, sin tabla y sin alerta de error; la tarjeta del umbral sigue ahí', async () => {
    empty();
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(doc.querySelector('table')).toBeNull();
    expect(doc.querySelector('main [role="alert"]')).toBeNull();
    expect(mainText(doc)).toContain('unidades disponibles o menos');
  });

  test('parámetros inválidos no cuentan como filtros: no se dice «Sin resultados»', async () => {
    empty();
    const { doc } = await get('?status=otro&page=0');
    expect(mainText(doc)).not.toContain('Sin resultados');
  });

  test.each(SERVER_ERRORS)('error %i del listado: 503, «Reintentar», sin tabla y sin detalles técnicos', async (status) => {
    installInventoryBackend({ stock: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get('?status=low_stock');
    expect(res.status).toBe(UNAVAILABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(doc.querySelector('table')).toBeNull();
    expect(doc.querySelector('[role="alert"]')).not.toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(true);
    noLeaks(html);
  });

  test('error de los ajustes con el listado sano: también 503 con «Reintentar» y sin tabla', async () => {
    installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(THREE), seen)), settings: () => apiError(ST.UNAVAILABLE, 'internal_error') });
    const { res, doc, html } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(doc.querySelector('table')).toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(true);
    noLeaks(html);
  });

  test('«Reintentar» vuelve a la misma consulta (misma ruta y mismos filtros)', async () => {
    installInventoryBackend({ stock: () => apiError(ST.SERVER_ERROR, 'internal_error') });
    const { doc } = await get('?status=low_stock&q=Ana&page=2');
    const retry = [...doc.querySelectorAll('a')].find((a) => text(a).includes('Reintentar'));
    expect(new URL(retry?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(PAGE_PATH);
    expect(params(retry?.getAttribute('href') ?? null).get('status')).toBe('low_stock');
    expect(params(retry?.getAttribute('href') ?? null).get('q')).toBe('Ana');
  });

  test('sin respuesta (fetch lanza): 503 con «Reintentar», sin trazas ni «fetch failed»', async () => {
    installInventoryBackend({
      stock: () => {
        throw new TypeError('fetch failed ECONNREFUSED api.test');
      },
    });
    const { res, html, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    noLeaks(html);
    expect(doc.querySelector('table')).toBeNull();
  });

  test('respuesta 200 con cuerpo que no es JSON: 503 y sin tabla', async () => {
    installInventoryBackend({ stock: () => new Response('<html>boom</html>', { status: OK, headers: { 'content-type': 'text/html' } }) });
    const { res, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(doc.querySelector('table')).toBeNull();
  });

  test.each([
    ['items null', { items: null, total: ONE, page: ONE, page_size: MAX_Q }],
    ['items objeto', { items: {}, total: ONE, page: ONE, page_size: MAX_Q }],
    ['items texto', { items: 'x', total: ONE, page: ONE, page_size: MAX_Q }],
    ['sin items', { total: ONE, page: ONE, page_size: MAX_Q }],
    ['cuerpo null', null],
    ['cuerpo arreglo', []],
    ['cuerpo texto', 'ok'],
  ])('forma inesperada del listado (%s): 503 con «Reintentar», sin tabla ni 500', async (_name, body) => {
    installInventoryBackend({ stock: () => json(body) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(doc.querySelector('table')).toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(true);
    noLeaks(html);
  });

  test.each([
    ['sin campo', {}],
    ['texto', { low_stock_threshold: '2' }],
    ['decimal', { low_stock_threshold: DECIMAL }],
    ['null', null],
  ])('forma inesperada de los ajustes (%s): 503 y nunca «undefined»/«NaN» en pantalla', async (_name, body) => {
    installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(ONE), seen)), settings: () => json(body) });
    const { res, html } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    ['undefined', 'NaN', '[object'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('la tarjeta del umbral dice «N unidades disponibles o menos» con el valor del servidor y un enlace «Cambiar» a ?editar=umbral', async () => {
    const be = listing();
    be.state.threshold = THRESHOLD_NEW;
    const { doc } = await get('?status=low_stock');
    expect(mainText(doc)).toContain(`${THRESHOLD_NEW} unidades disponibles o menos`);
    const change = link(doc, 'Cambiar');
    expect(change, 'falta el enlace «Cambiar»').toBeDefined();
    const target = new URL(change?.getAttribute('href') ?? '', `${ORIGIN}${PAGE_PATH}?status=low_stock`);
    expect(target.pathname).toBe(PAGE_PATH);
    expect(target.searchParams.get('editar')).toBe('umbral');
  });

  test('sin ?editar=umbral no hay campo de umbral visible; con él, el formulario POST con el valor actual, etiqueta y «Guardar»', async () => {
    listing();
    const view = await get();
    const hiddenOnly = (el: Element | null) => el === null || el.closest('[hidden]') !== null;
    expect(hiddenOnly(thresholdInput(view.doc))).toBe(true);
    const edit = await get('?editar=umbral');
    const field = thresholdInput(edit.doc);
    expect(field).not.toBeNull();
    expect(field?.closest('[hidden]')).toBeNull();
    expect(field?.getAttribute('value')).toBe(String(THRESHOLD));
    expect(text(edit.doc.querySelector(`label[for="${field?.id}"]`))).not.toBe('');
    const form = thresholdForm(edit.doc);
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(new URL(form?.getAttribute('action') ?? PAGE_PATH, ORIGIN).pathname).toBe(PAGE_PATH);
    const save = [...(form?.querySelectorAll('button') ?? [])].find((b) => b.getAttribute('type') !== 'button');
    expect(save).toBeDefined();
  });

  test('?editar=otro no abre la edición', async () => {
    listing();
    const { doc } = await get('?editar=otro');
    const field = thresholdInput(doc);
    expect(field === null || field.closest('[hidden]') !== null).toBe(true);
  });

  test('?ok=umbral muestra un aviso de éxito (role=status); ?ok=otro y sin ok no lo muestran', async () => {
    listing();
    const ok = await get('?ok=umbral');
    expect(ok.doc.querySelector('main [role="status"]')).not.toBeNull();
    const other = await get('?ok=otro');
    expect(other.doc.querySelector('main [role="status"]')).toBeNull();
    const none = await get();
    expect(none.doc.querySelector('main [role="status"]')).toBeNull();
  });

  test('?ok=umbral con el aviso: no envía nada al backend más que lecturas', async () => {
    const be = listing();
    await get('?ok=umbral');
    expect(be.patches()).toHaveLength(NONE);
  });
});

describe('POST /admin/inventario · umbral (intent=threshold)', () => {
  test('guardar un entero válido: PATCH con solo { low_stock_threshold }, Bearer, y 303 a ?ok=umbral con respuesta privada', async () => {
    const be = listing();
    const { res } = await post({ low_stock_threshold: String(THRESHOLD_NEW) });
    expect(res.status).toBe(SEE_OTHER);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    const target = new URL(res.headers.get('location') ?? '', ORIGIN);
    expect(target.pathname).toBe(PAGE_PATH);
    expect(target.searchParams.get('ok')).toBe('umbral');
    expect(target.searchParams.get('editar')).toBeNull();
    expect(be.patches()).toHaveLength(ONE);
    expect(be.patches()[NONE].auth).toBe(`Bearer ${BEARER}`);
    expect(be.patches()[NONE].body).toEqual({ low_stock_threshold: THRESHOLD_NEW });
  });

  test('tras el 303 la lectura muestra el valor nuevo y el aviso', async () => {
    const be = listing();
    const first = await post({ low_stock_threshold: String(THRESHOLD_NEW) });
    expect(be.state.threshold).toBe(THRESHOLD_NEW);
    const next = new URL(first.res.headers.get('location') ?? '', ORIGIN);
    const { doc } = await get(next.search);
    expect(mainText(doc)).toContain(`${THRESHOLD_NEW} unidades disponibles o menos`);
    expect(doc.querySelector('main [role="status"]')).not.toBeNull();
  });

  test('el valor se recorta de espacios antes de validarse', async () => {
    const be = listing();
    const { res } = await post({ low_stock_threshold: `  ${THRESHOLD_NEW}  ` });
    expect(res.status).toBe(SEE_OTHER);
    expect(be.patches()[NONE].body).toEqual({ low_stock_threshold: THRESHOLD_NEW });
  });

  test('el cuerpo nunca arrastra campos ajenos del formulario (user_id, role, actor_id, amount, status)', async () => {
    const be = listing();
    await post({ low_stock_threshold: String(THRESHOLD_NEW), user_id: OTHER_ID, role: 'admin', actor_id: OTHER_ID, amount: '1', status: 'in_stock' });
    expect(Object.keys(be.patches()[NONE].body ?? {})).toEqual(['low_stock_threshold']);
  });

  test.each(['', ' ', '0', '-1', '-0', '1.5', '1e3', '0x10', 'abc', '١٢', '12345678901', '2147483648', '1,5', '+3', `${HOSTILE}`])(
    'valor %j: 422 con el mensaje en español junto al campo, el texto escrito conservado y SIN llamar al backend',
    async (value) => {
      const be = listing();
      const { res, doc, html } = await post({ low_stock_threshold: value });
      expect(res.status).toBe(UNPROCESSABLE);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
      expect(be.patches()).toHaveLength(NONE);
      const field = thresholdInput(doc);
      expect(field?.getAttribute('aria-invalid')).toBe('true');
      expect(describedText(doc, field)).toContain(MSG_INV_THRESHOLD_INVALID);
      // Lo escrito se conserva; un texto desmesurado puede volver recortado, nunca distinto.
      const shown = field?.getAttribute('value') ?? '';
      expect(value.startsWith(shown), shown).toBe(true);
      expect(shown.length).toBeGreaterThanOrEqual(Math.min(value.length, MIN_ECHO));
      expect([...doc.querySelectorAll('script')].some((el) => (el.textContent ?? '').includes('__pwn'))).toBe(false);
      expect(html).not.toContain(BACKEND_MSG);
    },
  );

  test('el máximo (2 147 483 647) y 1 se aceptan', async () => {
    const be = listing();
    await post({ low_stock_threshold: '2147483647' });
    await post({ low_stock_threshold: '1' });
    expect(be.patches().map((p) => p.body?.low_stock_threshold)).toEqual([MAX_INT, ONE]);
  });

  test('422 del servidor sobre low_stock_threshold: error junto al campo en español, sin el texto del backend, valor conservado, formulario abierto', async () => {
    installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(THREE), seen)), patch: () => bodyInvalid('low_stock_threshold') });
    const { res, doc, html } = await post({ low_stock_threshold: '5' });
    expect(res.status).toBe(UNPROCESSABLE);
    const field = thresholdInput(doc);
    expect(field?.closest('[hidden]')).toBeNull();
    expect(field?.getAttribute('aria-invalid')).toBe('true');
    expect(field?.getAttribute('value')).toBe('5');
    expect(describedText(doc, field)).toContain(MSG_INV_THRESHOLD_INVALID);
    expect(html).not.toContain(BACKEND_MSG);
    expect(doc.querySelectorAll('table')).toHaveLength(ONE);
  });

  test('un 422 de formulario rechazado distingue el error: no es el aviso de «error al cargar» ni de éxito', async () => {
    installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(THREE), seen)), patch: () => bodyInvalid('low_stock_threshold') });
    const { doc } = await post({ low_stock_threshold: '5' });
    expect(doc.querySelector('main [role="status"]')).toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(false);
  });

  test.each(SERVER_ERRORS)('PATCH responde %i: 503, mensaje sin trazas, sin éxito y el valor escrito se conserva', async (status) => {
    installInventoryBackend({ stock: (seen) => json(pageOf(manyItems(ONE), seen)), patch: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await post({ low_stock_threshold: '5' });
    expect(res.status).toBe(UNAVAILABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    noLeaks(html);
    expect(doc.querySelector('main [role="status"]')).toBeNull();
    expect(thresholdInput(doc)?.getAttribute('value')).toBe('5');
  });

  test('PATCH que lanza (sin red): 503 sin trazas', async () => {
    installInventoryBackend({
      patch: () => {
        throw new TypeError('fetch failed ECONNREFUSED api.test');
      },
    });
    const { res, html } = await post({ low_stock_threshold: '5' });
    expect(res.status).toBe(UNAVAILABLE);
    noLeaks(html);
  });

  test('PATCH responde 401 → cierra la sesión local (signOut) y 302 al ingreso con next', async () => {
    installInventoryBackend({ patch: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await post({ low_stock_threshold: '5' });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')?.startsWith('/ingresar?next=')).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(ONE);
  });

  test('PATCH responde 403 (rol retirado) → «Sin permiso» (403)', async () => {
    installInventoryBackend({ patch: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res } = await post({ low_stock_threshold: '5' });
    expect(res.status).toBe(FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
  });

  test('Origin ajeno, ausente o null → 403, no-store y sin escritura (RT-B1)', async () => {
    const be = listing();
    const origins: (string | null)[] = [...FOREIGN_ORIGINS, null];
    await inSequence(origins, async (origin) => {
      const { res } = await post({ low_stock_threshold: '5' }, { origin });
      expect(res.status, String(origin)).toBe(FORBIDDEN);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
    });
    expect(be.patches()).toHaveLength(NONE);
  });

  test('el Origin se comprueba antes de leer el cuerpo: un cuerpo roto con Origin ajeno es 403, no 415', async () => {
    listing();
    const { res } = await render('', { method: 'POST', origin: 'https://evil.example', contentType: 'application/json', body: '{"low_stock_threshold":5}' });
    expect(res.status).toBe(FORBIDDEN);
  });

  test('cuerpo que no es un formulario → 415 (nunca 500) y sin escritura (RT-B2)', async () => {
    const be = listing();
    const bodies: Init[] = [
      { contentType: 'application/json', body: '{"intent":"threshold","low_stock_threshold":5}' },
      { contentType: 'text/plain', body: 'intent=threshold&low_stock_threshold=5' },
      { contentType: 'multipart/form-data', body: 'sin-frontera' },
      { contentType: 'application/octet-stream', body: 'abc' },
    ];
    await inSequence(bodies, async (b) => {
      const { res } = await render('', { method: 'POST', ...b });
      expect(res.status, b.contentType).toBe(ST.UNSUPPORTED_MEDIA);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
    });
    expect(be.patches()).toHaveLength(NONE);
  });

  test('un cuerpo vacío o un intent desconocido no son un 500 ni escriben', async () => {
    const be = listing();
    const empty = await render('', { method: 'POST', body: '' });
    const other = await render('', { method: 'POST', fields: { intent: 'delete', low_stock_threshold: '5' } });
    const missing = await render('', { method: 'POST', fields: { low_stock_threshold: '5' } });
    [empty, other, missing].forEach(({ res }) => expect(res.status).toBeLessThan(ST.SERVER_ERROR));
    expect(be.patches()).toHaveLength(NONE);
  });

  test('un POST sin sesión → 302 al ingreso y ninguna llamada a la API', async () => {
    const be = installInventoryBackend();
    const { res } = await post({ low_stock_threshold: '5' }, { session: null });
    expect(res.status).toBe(FOUND);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(['customer', 'Admin', '', ' admin'])('un POST de un perfil con role %j → 403 y NUNCA se escribe', async (role) => {
    const be = installInventoryBackend({ role });
    const { res } = await post({ low_stock_threshold: '5' });
    expect(res.status).toBe(FORBIDDEN);
    expect(be.patches()).toHaveLength(NONE);
    expect(be.stocks()).toHaveLength(NONE);
  });
});

describe('GET /admin/inventario · autorización (401, 403, rol y sesión)', () => {
  test('sin sesión (locals.session = null): 302 al ingreso con next y ninguna llamada a la API', async () => {
    const be = installInventoryBackend();
    const { res } = await get('?status=low_stock', { session: null });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PAGE_PATH}?status=low_stock`)}`);
    expect(be.calls).toHaveLength(NONE);
  });

  test('perfil con role null (forma inesperada) → «No disponible» (503): nunca un acceso, y no se pide ni el listado ni los ajustes', async () => {
    const be = installInventoryBackend({ role: null });
    const { res } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(be.stocks()).toHaveLength(NONE);
    expect(be.settingsReads()).toHaveLength(NONE);
  });

  test.each(['customer', 'Admin', 'ADMIN', 'administrator', '', ' admin'])(
    'un cliente (role %j) NO ve la página: 403 «Sin permiso», sin pedir listado ni ajustes y sin pintar relojes',
    async (role) => {
      const be = installInventoryBackend({ role, stock: (seen) => json(pageOf([item({ name: 'SECRETO-QX' })], seen)) });
      const { res, html } = await get();
      expect(res.status).toBe(FORBIDDEN);
      expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
      expect(be.stocks()).toHaveLength(NONE);
      expect(be.settingsReads()).toHaveLength(NONE);
      expect(html).not.toContain('SECRETO-QX');
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  test('/identity/me responde 403 → «Sin permiso» sin pedir nada más', async () => {
    const be = installInventoryBackend({ me: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(be.stocks()).toHaveLength(NONE);
  });

  test.each(SERVER_ERRORS)('/identity/me responde %i → 503 «No disponible» sin pedir nada más', async (status) => {
    const be = installInventoryBackend({ me: () => apiError(status, 'internal_error') });
    const { res } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(hoisted.rewrites).toEqual(['/admin/no-disponible']);
    expect(be.stocks()).toHaveLength(NONE);
  });

  test('/identity/me responde 401 → cierra la sesión local (signOut) y 302 al ingreso con next', async () => {
    const be = installInventoryBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await get('?q=Ana');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PAGE_PATH}?q=Ana`)}`);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(be.stocks()).toHaveLength(NONE);
  });

  test('el listado responde 401 → endSession (signOut) y 302 al ingreso con next; sin datos', async () => {
    installInventoryBackend({ stock: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, html } = await get('?status=low_stock');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PAGE_PATH}?status=low_stock`)}`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(html).toBe('');
  });

  test('los ajustes responden 401 (el listado, sano) → 302 al ingreso con next', async () => {
    installInventoryBackend({ stock: (seen) => json(pageOf([item()], seen)), settings: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, html } = await get('?status=low_stock');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PAGE_PATH}?status=low_stock`)}`);
    expect(html).toBe('');
  });

  test('el listado responde 403 (rol retirado a media sesión) → «Sin permiso» (403), sin tabla ni datos', async () => {
    installInventoryBackend({ stock: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
    expect(html).not.toContain('<table');
    expect(signOut).not.toHaveBeenCalled();
  });

  test('los ajustes responden 403 (el listado, sano) → «Sin permiso» y nunca un listado a medias', async () => {
    installInventoryBackend({ stock: (seen) => json(pageOf([item({ name: 'SECRETO-QX' })], seen)), settings: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(html).not.toContain('SECRETO-QX');
  });

  test('el listado responde 404 → /404 (por adminErrorResponse)', async () => {
    installInventoryBackend({ stock: () => apiError(ST.NOT_FOUND, 'not_found') });
    const { res } = await get();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(hoisted.rewrites).toEqual(['/404']);
  });

  test('el rol sale del perfil del backend, no de la URL: ?role=admin no abre nada', async () => {
    const be = installInventoryBackend({ role: 'customer' });
    const { res } = await get('?role=admin&user_id=otro');
    expect(res.status).toBe(FORBIDDEN);
    expect(be.stocks()).toHaveLength(NONE);
  });
});

describe('GET /admin/inventario · respuestas sin filtraciones', () => {
  test.each([
    ['200', (s: Parameters<typeof pageOf>[1]) => json(pageOf([item()], s))],
    ['vacío', (s: Parameters<typeof pageOf>[1]) => json(pageOf([], s))],
    ['503', () => apiError(ST.UNAVAILABLE, 'internal_error')],
  ])('%s: la respuesta es privada (no-store) y sin Bearer ni mensajes técnicos', async (_name, reply) => {
    installInventoryBackend({ stock: (seen) => reply(seen) });
    const { res, html } = await get('?q=x');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(res.headers.get('cache-control')).not.toContain('public');
    noLeaks(html);
  });

  test('la página nunca expone el contenido de la cookie de sesión', async () => {
    listing();
    const { html } = await get();
    ['base64-QUJD', 'REVG'].forEach((w) => expect(html).not.toContain(w));
  });

  test('las rutas pedidas son solo las del módulo de inventario y la identidad (sin catalog ni orders)', async () => {
    const be = listing();
    await get('?status=low_stock');
    be.calls.forEach((c) => expect([ME_OR_INV(c.url.pathname)], c.url.pathname).toEqual([true]));
    expect(be.calls.map((c) => c.url.pathname)).toEqual(expect.arrayContaining([STOCK_PATH, SETTINGS_PATH]));
  });

  test('un total de 5 con 5 filas: sin paginación y cifras de la cabecera no inventadas', async () => {
    listing(manyItems(FIVE));
    const { doc } = await get();
    expect(rows(doc)).toHaveLength(FIVE);
    expect(pager(doc)).toHaveLength(NONE);
  });

  test('con 4 estados distintos a la vez: cada fila lleva su pill y el texto de «Disponibilidad» sale del servidor', async () => {
    listing(STATUSES.map((status, i) => item({ product_id: `00000000-0000-4000-8000-00000000000${i + ONE}`, sku: `QA-ST-${i}`, status })));
    const { doc } = await get();
    expect(rows(doc).map((r) => text(r.querySelector('.pill')))).toEqual(STATUSES.map((s) => STATUS_OF[s]));
    expect(rows(doc)).toHaveLength(FOUR);
  });
});

const ME_OR_INV = (p: string): boolean => p === '/api/v1/identity/me' || p.startsWith('/api/v1/inventory/admin/');
