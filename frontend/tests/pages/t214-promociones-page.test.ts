import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Promociones from '../../src/pages/admin/promociones/index.astro';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { promotionPill } from '../../src/lib/admin/promotions';
import { formatMoney } from '../../src/lib/format';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION, USER_ID, json } from '../helpers/t129';
import {
  BACKEND_MSG, ENDS_LIMA, HOSTILE, LIST_PATH, NIGHT_LIMA, NIGHT_UTC, OTHER_ID, STARTS_LIMA, apiError, fixedPromo, installPromoBackend, manyPromos, pageOf, promoSummary,
} from '../helpers/t214';
import { text } from '../helpers/ui';

// T-214 · ruta GET /admin/promociones con la Container API y un `fetch` falso como backend de identity y promotions.
// Como en T-149, `rewrite` se sustituye por una respuesta con el estado de la página destino; requireAdmin y adminErrorResponse son los reales.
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
const TOTAL_60 = 60;
const PAGE_SIZE = '24';
const FAR_PAGE = 999;
const OVERSIZE_PAGE = 500;
const TWO_HUNDRED_SOLES = 20_000;
const PERCENT = 15;
const FOUND = ST.FOUND;
const OK = ST.OK;
const FORBIDDEN = ST.FORBIDDEN;
const UNAVAILABLE = ST.UNAVAILABLE;
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const ALLOWED_KEYS = ['status', 'scope', 'page', 'page_size'];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const PATH = '/admin/promociones';
const NEW_PATH = '/admin/promociones/nueva';
const STATUS_CHIPS: [string, string][] = [['Activas', 'active'], ['Programadas', 'scheduled'], ['Vencidas', 'expired'], ['Desactivadas', 'inactive']];
const SCOPE_CHIPS: [string, string][] = [['Productos', 'products'], ['Categoría', 'category'], ['Catálogo', 'catalog']];
const OK_NOTICES = ['creada', 'guardada', 'activada', 'desactivada'];
const SOON = ['clientes', 'auditoria'];
const SHIPPED = ['panel', 'pedidos', 'productos', 'reportes', 'asistente'];

let signOut: ReturnType<typeof vi.fn>;
type Init = { session?: unknown; cookie?: string };

async function get(query = '', init: Init = {}) {
  const request = new Request(`${ORIGIN}${PATH}${query}`, { headers: { cookie: init.cookie ?? COOKIE_HEADER } });
  const session = 'session' in init ? init.session : SESSION;
  const supabase = { auth: { signOut } };
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(Promociones, { request, locals: { session, supabase } as never, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

// Cualquier espacio (también el de no separación U+00A0 del importe) → espacio normal. Acepta "S/ 200" y lo deja como "S/ 200"; "S/ 200" no cambia.
// https://regex101.com/?regex=%5Cs&testString=S%2F%C2%A0200
const flat = (s: string): string => s.replace(/\s/g, ' ');
const rows = (d: Document): Element[] => [...d.querySelectorAll('tbody tr')];
const rowText = (r: Element): string => flat(text(r));
const pager = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('nav[aria-label="Paginación"] a')] as HTMLAnchorElement[];
const pageLink = (d: Document, n: number): HTMLAnchorElement | undefined => pager(d).find((a) => a.getAttribute('aria-label') === `Página ${n}`);
const params = (href: string | null): URLSearchParams => new URL(href ?? '', 'http://x.test').searchParams;
const mainLinks = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('main a')] as HTMLAnchorElement[];
const chip = (d: Document, label: string): HTMLAnchorElement | undefined => mainLinks(d).find((a) => text(a) === label);
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const mainText = (d: Document): string => text(d.querySelector('main'));
const listing = (items: unknown[] = [promoSummary()]) => installPromoBackend({ list: (seen) => json(pageOf(items, seen)) });
const many = () => installPromoBackend({ list: (seen) => json(pageOf(manyPromos(THREE), seen, { total: TOTAL_60 })) });

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
  hoisted.rewrites.length = NONE;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin/promociones · 200 con datos', () => {
  test('200: único h1 «Promociones», noindex, respuesta privada (Cache-Control private, no-store) y una tabla con caption y una fila por promoción', async () => {
    listing(manyPromos(THREE));
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Promociones');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(doc.querySelectorAll('table')).toHaveLength(ONE);
    expect(text(doc.querySelector('table caption'))).not.toBe('');
    expect(rows(doc)).toHaveLength(THREE);
  });

  test('pide /identity/me y luego UNA sola GET al listado de promociones, con el Bearer de la sesión', async () => {
    const be = listing();
    await get();
    expect(be.calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(['GET /api/v1/identity/me', `GET ${LIST_PATH}`]);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
  });

  test('sin filtros la consulta solo lleva page_size fijo (24), nunca elegido por la URL', async () => {
    const be = listing();
    await get();
    expect(be.lists()[NONE].params).toEqual({ page_size: PAGE_SIZE });
  });

  test('solo lectura: ninguna llamada que no sea GET ni otra ruta de la API', async () => {
    const be = listing();
    await get('?status=active&scope=catalog');
    expect(be.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(be.others()).toHaveLength(NONE);
  });

  test('«Nueva promoción» es un enlace a /admin/promociones/nueva', async () => {
    listing();
    const { doc } = await get();
    const links = [...doc.querySelectorAll('a')].filter((a) => text(a) === 'Nueva promoción');
    expect(links.length).toBeGreaterThanOrEqual(ONE);
    links.forEach((a) => expect(new URL(a.getAttribute('href') ?? '', ORIGIN).pathname).toBe(NEW_PATH));
  });

  test('cada fila enlaza a /admin/promociones/{id} desde el nombre', async () => {
    const [a, b] = manyPromos(TWO);
    listing([a, b]);
    const { doc } = await get();
    const hrefs = rows(doc).map((r) => r.querySelector('a')?.getAttribute('href'));
    expect(hrefs).toEqual([`${PATH}/${a.id}`, `${PATH}/${b.id}`]);
  });

  test('el orden es el recibido del servidor (starts_at descendente), no se reordena en el cliente', async () => {
    const [a, b, c] = manyPromos(THREE);
    listing([c, a, b]);
    const { doc } = await get();
    expect(rows(doc).map((r) => text(r.querySelector('a')))).toEqual([c.name, a.name, b.name]);
  });

  test('nunca se pinta el Bearer, el id del administrador ni el rol', async () => {
    listing([promoSummary()]);
    const { html } = await get();
    [BEARER, USER_ID, OTHER_ID].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('nombre hostil se pinta como texto, sin scripts ni elementos inyectados', async () => {
    listing([promoSummary({ name: HOSTILE })]);
    const { doc } = await get();
    expect([...doc.querySelectorAll('script')].some((el) => (el.textContent ?? '').includes('__pwn'))).toBe(false);
    expect(doc.querySelector('img[src="x"], [onerror]')).toBeNull();
    expect(text(rows(doc)[NONE])).toContain(HOSTILE);
  });

  test('console limpia: la página no escribe en la consola del servidor', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    listing();
    await get('?status=active&scope=catalog');
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET /admin/promociones · estado, descuento, alcance y vigencia de cada fila', () => {
  test.each([
    ['active', 'paid'],
    ['scheduled', 'pending'],
    ['expired', 'neutral'],
    ['inactive', 'cancelled'],
  ] as const)('status=%s → texto y tono de promotionPill (tono %s, D-IP5)', async (status, tone) => {
    listing([promoSummary({ status })]);
    const { doc } = await get();
    const pill = rows(doc)[NONE].querySelector('.pill');
    expect(text(pill)).toBe(promotionPill(status).label);
    expect(pill?.getAttribute('data-tone')).toBe(tone);
  });

  test('el estado es el status del servidor: inactive con fechas vigentes → «Desactivada»; active con fechas pasadas → «Activa»', async () => {
    listing([
      promoSummary({ id: manyPromos(ONE)[NONE].id, status: 'inactive', is_active: false, starts_at: '2020-01-01T05:00:00Z', ends_at: '2099-01-01T05:00:00Z' }),
      promoSummary({ id: manyPromos(TWO)[ONE].id, status: 'active', starts_at: '2001-01-01T05:00:00Z', ends_at: '2001-02-01T05:00:00Z' }),
    ]);
    const { doc } = await get();
    expect(rows(doc).map((r) => text(r.querySelector('.pill')))).toEqual(['Desactivada', 'Activa']);
  });

  test('descuento y alcance: «15 %» con «3 productos»; monto fijo con «Categoría: Clásicos»; «Todo el catálogo» (D-IP4)', async () => {
    const [a, b, c] = manyPromos(THREE);
    listing([
      { ...a, kind: 'percent', percent_off: PERCENT, amount_off: null, scope: 'products', product_count: THREE, category: null },
      fixedPromo({ id: b.id, name: b.name, amount_off: { amount: TWO_HUNDRED_SOLES, currency: 'PEN' } }),
      { ...c, kind: 'percent', percent_off: PERCENT, amount_off: null, scope: 'catalog', product_count: NONE, category: null },
    ]);
    const { doc } = await get();
    const [first, second, third] = rows(doc).map(rowText);
    expect(first).toContain('15 %');
    expect(first).toContain('3 productos');
    expect(second).toContain(flat(formatMoney({ amount: TWO_HUNDRED_SOLES, currency: 'PEN' })));
    expect(second).toContain('Categoría: Clásicos');
    expect(third).toContain('Todo el catálogo');
    expect(third).not.toContain('Categoría:');
  });

  test('vigencia en hora de Lima: «Desde 01/12/2026 00:00» y «Hasta 30/12/2026 23:59» (el servidor envía UTC)', async () => {
    listing([promoSummary()]);
    const { doc } = await get();
    expect(rowText(rows(doc)[NONE])).toContain(`Desde ${STARTS_LIMA}`);
    expect(rowText(rows(doc)[NONE])).toContain(`Hasta ${ENDS_LIMA}`);
  });

  test('03:30 UTC se muestra como el día anterior a las 22:30 de Lima', async () => {
    listing([promoSummary({ starts_at: NIGHT_UTC })]);
    const { doc } = await get();
    expect(rowText(rows(doc)[NONE])).toContain(`Desde ${NIGHT_LIMA}`);
  });

  test('campos que el contrato lista pero la pantalla no pinta (created_at, updated_at) y extras desconocidos no llegan al HTML', async () => {
    listing([{ ...promoSummary({ created_at: '2001-02-03T04:05:06Z', updated_at: '2002-03-04T05:06:07Z' }), internal_note: 'NOTA-INTERNA-QX' }]);
    const { html } = await get();
    ['NOTA-INTERNA-QX', '2001-02-03', '2002-03-04'].forEach((w) => expect(html, w).not.toContain(w));
  });
});

describe('GET /admin/promociones · la consulta sale solo de parsePromotionQuery (lista cerrada)', () => {
  test('filtros válidos viajan al backend con page_size fijo', async () => {
    const be = listing();
    await get('?status=expired&scope=category&page=2');
    expect(be.lists()[NONE].params).toEqual({ status: 'expired', scope: 'category', page: '2', page_size: PAGE_SIZE });
  });

  test.each(['active', 'scheduled', 'expired', 'inactive'])('status=%s viaja tal cual', async (status) => {
    const be = listing();
    await get(`?status=${status}`);
    expect(be.lists()[NONE].params.status).toBe(status);
  });

  test.each(['products', 'category', 'catalog'])('scope=%s viaja tal cual', async (scope) => {
    const be = listing();
    await get(`?scope=${scope}`);
    expect(be.lists()[NONE].params.scope).toBe(scope);
  });

  test.each([
    '?status=otro', '?status=Active', '?status=ACTIVE', '?status=pagado', '?status=draft', '?status=', '?scope=otro', '?scope=Products', '?scope=all', '?scope=',
    '?page=0', '?page=-1', '?page=1e3', '?page=abc', '?page=12345', '?page=1001', '?page=1.5', '?page=',
  ])('%s se ignora sin error: 200 y ningún valor inválido llega al backend', async (query) => {
    const be = listing();
    const { res } = await get(query);
    expect(res.status).toBe(OK);
    expect(be.lists()[NONE].params).toEqual({ page_size: PAGE_SIZE });
  });

  test('claves ajenas se descartan: q, category, category_id, sort, page_size=500, user_id, role, offset, order_by, limit, id', async () => {
    const be = listing();
    await get(`?q=reloj&category=clasicos&category_id=${OTHER_ID}&user_id=${OTHER_ID}&sort=asc&page_size=${OVERSIZE_PAGE}&role=admin&offset=40&order_by=name&limit=999&id=1&status=active`);
    const sent = be.lists()[NONE].params;
    expect(sent.status).toBe('active');
    expect(Object.keys(sent).filter((k) => !ALLOWED_KEYS.includes(k))).toEqual([]);
    expect(sent.page_size).toBe(PAGE_SIZE);
  });

  test('un parámetro repetido no se convierte en lista: gana un solo valor', async () => {
    const be = listing();
    await get('?status=active&status=expired&scope=products&scope=catalog');
    expect(be.lists()[NONE].url.searchParams.getAll('status')).toHaveLength(ONE);
    expect(be.lists()[NONE].url.searchParams.getAll('scope')).toHaveLength(ONE);
  });

  test('valores con SQL o HTML en la URL se ignoran: no llegan al backend ni se reflejan en la página', async () => {
    const be = listing();
    const attack = `'; DROP TABLE promotions; -- <script>window.__pwn=1</script>`;
    const { res, html } = await get(`?status=${encodeURIComponent(attack)}&scope=${encodeURIComponent(attack)}&page=${encodeURIComponent(attack)}`);
    expect(res.status).toBe(OK);
    expect(be.lists()[NONE].params).toEqual({ page_size: PAGE_SIZE });
    expect(html).not.toContain('DROP TABLE');
    expect(html).not.toContain('__pwn');
  });
});

describe('GET /admin/promociones · filtros por chips (enlaces GET, sin JavaScript)', () => {
  test('cuatro chips de estado y tres de alcance, más «Todas» y «Todos», en orden', async () => {
    listing();
    const { doc } = await get();
    const labels = mainLinks(doc).map((a) => text(a));
    const status = ['Todas', 'Activas', 'Programadas', 'Vencidas', 'Desactivadas'];
    const scope = ['Todos', 'Productos', 'Categoría', 'Catálogo'];
    expect(labels.filter((l) => status.includes(l))).toEqual(status);
    expect(labels.filter((l) => scope.includes(l))).toEqual(scope);
  });

  test('sin filtros «Todas» y «Todos» son los chips activos (aria-current) y los demás no', async () => {
    listing();
    const { doc } = await get();
    const current = mainLinks(doc).filter((a) => a.hasAttribute('aria-current') && ['Todas', 'Todos', 'Activas', 'Programadas', 'Vencidas', 'Desactivadas', 'Productos', 'Categoría', 'Catálogo'].includes(text(a)));
    expect(current.map((a) => text(a)).sort()).toEqual(['Todas', 'Todos']);
  });

  test.each(STATUS_CHIPS)('?status=… marca «%s» con aria-current y quita «Todas»', async (label, status) => {
    listing();
    const { doc } = await get(`?status=${status}`);
    expect(chip(doc, label)?.getAttribute('aria-current')).toBeTruthy();
    expect(chip(doc, 'Todas')?.hasAttribute('aria-current')).toBe(false);
  });

  test.each(SCOPE_CHIPS)('?scope=… marca «%s» con aria-current y quita «Todos»', async (label, scope) => {
    listing();
    const { doc } = await get(`?scope=${scope}`);
    expect(chip(doc, label)?.getAttribute('aria-current')).toBeTruthy();
    expect(chip(doc, 'Todos')?.hasAttribute('aria-current')).toBe(false);
  });

  test('los filtros inválidos no se pintan: «Todas» y «Todos» siguen activos', async () => {
    listing();
    const { doc } = await get('?status=otro&scope=otro');
    expect(chip(doc, 'Todas')?.hasAttribute('aria-current')).toBe(true);
    expect(chip(doc, 'Todos')?.hasAttribute('aria-current')).toBe(true);
  });

  test.each(STATUS_CHIPS)('el chip de estado «%s» se combina con el alcance actual y vuelve a la página 1', async (label, status) => {
    listing();
    const { doc } = await get('?scope=category&page=3');
    const p = params(chip(doc, label)?.getAttribute('href') ?? null);
    expect(new URL(chip(doc, label)?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(PATH);
    expect(p.get('status')).toBe(status);
    expect(p.get('scope')).toBe('category');
    expect([null, '1']).toContain(p.get('page'));
  });

  test.each(SCOPE_CHIPS)('el chip de alcance «%s» se combina con el estado actual y vuelve a la página 1', async (label, scope) => {
    listing();
    const { doc } = await get('?status=expired&page=3');
    const p = params(chip(doc, label)?.getAttribute('href') ?? null);
    expect(new URL(chip(doc, label)?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(PATH);
    expect(p.get('scope')).toBe(scope);
    expect(p.get('status')).toBe('expired');
    expect([null, '1']).toContain(p.get('page'));
  });

  test('«Todas» quita solo el estado y «Todos» quita solo el alcance', async () => {
    listing();
    const { doc } = await get('?status=active&scope=products');
    const all = params(chip(doc, 'Todas')?.getAttribute('href') ?? null);
    expect(all.get('status')).toBeNull();
    expect(all.get('scope')).toBe('products');
    const every = params(chip(doc, 'Todos')?.getAttribute('href') ?? null);
    expect(every.get('scope')).toBeNull();
    expect(every.get('status')).toBe('active');
  });

  test('los chips nunca llevan page_size ni claves ajenas', async () => {
    listing();
    const { doc } = await get(`?status=active&role=admin&page_size=${OVERSIZE_PAGE}&q=x`);
    const hrefs = [...doc.querySelectorAll('main a[href^="/admin/promociones?"]')].map((a) => a.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(ONE);
    hrefs.forEach((h) => [...params(h).keys()].forEach((k) => expect(['status', 'scope', 'page'], String(h)).toContain(k)));
  });

  test('no hay campo de búsqueda ni formulario POST: el contrato solo filtra por estado y alcance', async () => {
    listing();
    const { doc } = await get();
    expect(doc.querySelector('main input[type="search"], main input[name="q"]')).toBeNull();
    expect(doc.querySelector('main form[method="post" i]')).toBeNull();
  });
});

describe('GET /admin/promociones · paginación', () => {
  const filtered = '?status=active&scope=catalog';

  test('60 promociones con page_size 24 → tres páginas; la actual lleva aria-current', async () => {
    many();
    const { doc } = await get('?page=2');
    const numbered = pager(doc).filter((a) => a.getAttribute('aria-label')?.startsWith('Página '));
    expect(numbered.length).toBeGreaterThanOrEqual(THREE);
    expect(pageLink(doc, TWO)?.getAttribute('aria-current')).toBe('page');
    expect(pageLink(doc, ONE)?.getAttribute('aria-current')).toBeNull();
  });

  test('los enlaces de página conservan estado y alcance, cambian solo page; page_size nunca aparece', async () => {
    many();
    const { doc } = await get(filtered);
    const target = pageLink(doc, TWO);
    expect(new URL(target?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(PATH);
    expect(Object.fromEntries(params(target?.getAttribute('href') ?? null).entries())).toEqual({ status: 'active', scope: 'catalog', page: String(TWO) });
    pager(doc).forEach((a) => expect(a.getAttribute('href') ?? '').not.toContain('page_size'));
  });

  test('Anterior y Siguiente (rel=prev/next) respetan los filtros', async () => {
    many();
    const { doc } = await get(`${filtered}&page=2`);
    const prev = doc.querySelector('a[rel="prev"]')?.getAttribute('href') ?? null;
    const next = doc.querySelector('a[rel="next"]')?.getAttribute('href') ?? null;
    expect(params(next).get('page')).toBe(String(THREE));
    expect(params(next).get('status')).toBe('active');
    expect(params(next).get('scope')).toBe('catalog');
    expect([null, '1']).toContain(params(prev).get('page'));
    expect(params(prev).get('status')).toBe('active');
  });

  test('con una sola página no se pinta la paginación', async () => {
    listing(manyPromos(THREE));
    const { doc } = await get();
    expect(pager(doc)).toHaveLength(NONE);
  });

  test('una página fuera de rango (items vacíos y total > 0) no es 500 ni «Aún no hay promociones»; no hay tabla', async () => {
    installPromoBackend({ list: (seen) => json(pageOf([], seen, { total: TOTAL_60, page: FAR_PAGE })) });
    const { res, doc } = await get(`?status=active&page=${FAR_PAGE}`);
    expect(res.status).toBe(OK);
    expect(mainText(doc)).not.toContain('Aún no hay promociones');
    expect(doc.querySelector('table')).toBeNull();
  });
});

describe('GET /admin/promociones · vacío', () => {
  const empty = () => installPromoBackend({ list: (seen) => json(pageOf([], seen)) });

  test('vacío con filtros: sin tabla, «Limpiar filtros» (sin consulta) y «Nueva promoción»; no dice «Aún no hay promociones»', async () => {
    empty();
    const { res, doc } = await get('?status=expired');
    expect(res.status).toBe(OK);
    expect(doc.querySelector('table')).toBeNull();
    expect(mainText(doc)).not.toContain('Aún no hay promociones');
    const clear = mainLinks(doc).filter((a) => text(a) === 'Limpiar filtros');
    expect(clear.length).toBeGreaterThanOrEqual(ONE);
    clear.forEach((a) => {
      const u = new URL(a.getAttribute('href') ?? '', ORIGIN);
      expect(u.pathname).toBe(PATH);
      expect(u.search).toBe('');
    });
    expect(mainLinks(doc).some((a) => text(a) === 'Nueva promoción' && new URL(a.getAttribute('href') ?? '', ORIGIN).pathname === NEW_PATH)).toBe(true);
  });

  test('vacío solo con alcance: también cuenta como filtro (hay «Limpiar filtros»)', async () => {
    empty();
    const { doc } = await get('?scope=products');
    expect(mainLinks(doc).some((a) => text(a) === 'Limpiar filtros')).toBe(true);
  });

  test('vacío total: «Aún no hay promociones», «Nueva promoción», sin tabla y sin «Limpiar filtros»', async () => {
    empty();
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(mainText(doc)).toContain('Aún no hay promociones');
    expect(doc.querySelector('table')).toBeNull();
    expect(mainLinks(doc).some((a) => text(a) === 'Nueva promoción' && a.getAttribute('href') === NEW_PATH)).toBe(true);
    expect(mainLinks(doc).some((a) => text(a) === 'Limpiar filtros')).toBe(false);
  });

  test('parámetros inválidos no cuentan como filtros: vacío total', async () => {
    empty();
    const { doc } = await get('?status=otro&scope=otro&page=0');
    expect(mainText(doc)).toContain('Aún no hay promociones');
  });
});

describe('GET /admin/promociones · error del servicio', () => {
  test.each(SERVER_ERRORS)('error %i del listado: 503, privado, «Reintentar», role=alert, sin tabla y sin detalles técnicos', async (status) => {
    installPromoBackend({ list: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get('?status=active');
    expect(res.status).toBe(UNAVAILABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(doc.querySelector('table')).toBeNull();
    expect(doc.querySelector('[role="alert"]')).not.toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(true);
    noLeaks(html);
    expect(mainText(doc)).not.toContain('Aún no hay promociones');
  });

  test('«Reintentar» vuelve a la misma consulta (misma ruta, mismos filtros y página)', async () => {
    installPromoBackend({ list: () => apiError(ST.SERVER_ERROR, 'internal_error') });
    const { doc } = await get('?status=expired&scope=catalog&page=2');
    const retry = [...doc.querySelectorAll('a')].find((a) => text(a).includes('Reintentar'));
    const href = retry?.getAttribute('href') ?? null;
    expect(new URL(href ?? '', ORIGIN).pathname).toBe(PATH);
    expect(params(href).get('status')).toBe('expired');
    expect(params(href).get('scope')).toBe('catalog');
    expect(params(href).get('page')).toBe(String(TWO));
  });

  test('sin respuesta (fetch lanza): 503 con «Reintentar», sin trazas ni «fetch failed»', async () => {
    installPromoBackend({
      list: () => {
        throw new TypeError('fetch failed ECONNREFUSED api.test');
      },
    });
    const { res, html, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    noLeaks(html);
    expect(doc.querySelector('table')).toBeNull();
  });

  test('respuesta 200 con cuerpo que no es JSON: 503 y sin tabla', async () => {
    installPromoBackend({ list: () => new Response('<html>boom</html>', { status: OK, headers: { 'content-type': 'text/html' } }) });
    const { res, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(doc.querySelector('table')).toBeNull();
  });

  test.each([
    ['items null', { items: null, total: ONE, page: ONE, page_size: THREE }],
    ['items objeto', { items: {}, total: ONE, page: ONE, page_size: THREE }],
    ['sin items', { total: ONE, page: ONE, page_size: THREE }],
    ['cuerpo null', null],
    ['cuerpo arreglo', []],
    ['cuerpo texto', 'ok'],
    ['una fila con status desconocido', { items: [promoSummary({ status: 'raro' })], total: ONE, page: ONE, page_size: THREE }],
    ['una fila sin id', { items: [{ ...promoSummary(), id: undefined }], total: ONE, page: ONE, page_size: THREE }],
  ])('forma inesperada (%s): 503 con «Reintentar», sin tabla ni 500', async (_name, body) => {
    installPromoBackend({ list: () => json(body) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(doc.querySelector('table')).toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(true);
    noLeaks(html);
  });

  test('error 422 del servidor en el listado: la página no revienta (no es 500) ni pinta el texto del backend', async () => {
    installPromoBackend({ list: () => apiError(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['query', 'status'], type: 'enum', msg: BACKEND_MSG }]) });
    const { res, html } = await get('?status=active');
    expect(res.status).not.toBe(ST.SERVER_ERROR);
    expect(html).not.toContain(BACKEND_MSG);
  });
});

describe('GET /admin/promociones · aviso ?ok= (de T-216)', () => {
  test.each(OK_NOTICES)('?ok=%s muestra un aviso de éxito (role=status) con texto', async (ok) => {
    listing();
    const { res, doc } = await get(`?ok=${ok}`);
    expect(res.status).toBe(OK);
    const notice = [...doc.querySelectorAll('main [role="status"]')].find((n) => text(n) !== '');
    expect(notice, ok).toBeDefined();
  });

  test('cada valor de ?ok= tiene su propio texto (creada, guardada, activada, desactivada se distinguen)', async () => {
    listing();
    const texts = await Promise.all(
      OK_NOTICES.map(async (ok) => {
        const { doc } = await get(`?ok=${ok}`);
        return [...doc.querySelectorAll('main [role="status"]')].map((n) => text(n)).join('|');
      }),
    );
    expect(new Set(texts).size).toBe(FOUR);
  });

  test.each(['otro', 'CREADA', 'borrada', '<script>window.__pwn=1</script>', ''])('?ok=%j no muestra ningún aviso ni se refleja en la página', async (ok) => {
    listing();
    const base = await get();
    const { res, html, doc } = await get(`?ok=${encodeURIComponent(ok)}`);
    expect(res.status).toBe(OK);
    expect(doc.querySelectorAll('main [role="status"]').length).toBe(base.doc.querySelectorAll('main [role="status"]').length);
    expect(html).not.toContain('__pwn');
  });

  test('?ok= no cambia la consulta al backend', async () => {
    const be = listing();
    await get('?ok=creada&status=active');
    expect(be.lists()[NONE].params).toEqual({ status: 'active', page_size: PAGE_SIZE });
  });

  test('los chips y la paginación no arrastran ?ok= (el aviso no se repite al navegar)', async () => {
    many();
    const { doc } = await get('?ok=creada&status=active');
    const hrefs = [...doc.querySelectorAll('main a[href^="/admin/promociones?"], nav[aria-label="Paginación"] a')].map((a) => a.getAttribute('href') ?? '');
    hrefs.forEach((h) => expect(params(h).get('ok'), h).toBeNull());
  });
});

describe('GET /admin/promociones · menú del backoffice', () => {
  const nav = (d: Document) => d.querySelector('nav[aria-label="Administración"]')!;
  const entry = (d: Document, section: string) => {
    const e = ADMIN_NAV.find((x) => x.section === section)!;
    return [...nav(d).querySelectorAll('li')].find((li) => text(li).startsWith(e.label))!;
  };

  test('«Promociones» es un enlace a /admin/promociones con aria-current="page", sin «Pronto», y es la única entrada actual', async () => {
    listing();
    const { doc } = await get();
    const link = nav(doc).querySelector('a[href="/admin/promociones"]');
    expect(link?.getAttribute('aria-current')).toBe('page');
    expect(text(link)).not.toContain('Pronto');
    expect(nav(doc).querySelectorAll('[aria-current="page"]')).toHaveLength(ONE);
  });

  test('«Promociones» está habilitada en ADMIN_NAV y en el orden previsto (entre Inventario y Reportes)', () => {
    expect(ADMIN_NAV.find((e) => e.section === 'promociones')).toMatchObject({ label: 'Promociones', href: '/admin/promociones', enabled: true });
    const sections = ADMIN_NAV.map((e) => e.section);
    expect(sections.indexOf('promociones')).toBe(sections.indexOf('inventario') + ONE);
    expect(sections.indexOf('reportes')).toBe(sections.indexOf('promociones') + ONE);
  });

  test.each(SHIPPED)('«%s» sigue siendo un enlace, no activo en esta pantalla, sin «Pronto»', async (section) => {
    listing();
    const { doc } = await get();
    const li = entry(doc, section);
    expect(li.querySelector('a[href]'), section).not.toBeNull();
    expect(li.querySelector('[aria-current]'), section).toBeNull();
    expect(text(li)).not.toContain('Pronto');
  });

  test.each(SOON)('«%s» sigue deshabilitada: «Pronto», sin href', async (section) => {
    listing();
    const { doc } = await get();
    const li = entry(doc, section);
    expect(li.querySelector('a[href]'), section).toBeNull();
    expect(li.querySelector('[aria-disabled="true"]'), section).not.toBeNull();
    expect(text(li)).toContain('Pronto');
  });

  test('Inventario es coherente con ADMIN_NAV (enlace si está habilitado, «Pronto» si no); no se fija aquí', async () => {
    listing();
    const { doc } = await get();
    const li = entry(doc, 'inventario');
    const enabled = ADMIN_NAV.find((e) => e.section === 'inventario')!.enabled;
    expect(li.querySelector('a[href]') !== null).toBe(enabled);
    expect(li.querySelector('[aria-disabled="true"]') !== null).toBe(!enabled);
  });

  test('las migas del marco dicen Promociones', async () => {
    listing();
    const { doc } = await get();
    expect(text(doc.querySelector('nav[aria-label="Migas de pan"]'))).toContain('Promociones');
  });
});

describe('GET /admin/promociones · autorización (401, 403, rol y sesión)', () => {
  test('sin sesión (locals.session = null): 302 al ingreso con next y ninguna llamada a la API', async () => {
    const be = installPromoBackend();
    const { res } = await get('?status=active', { session: null });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?status=active`)}`);
    expect(be.calls).toHaveLength(NONE);
  });

  test('perfil con role null (forma inesperada) → «No disponible» (503): nunca un acceso, y no se pide el listado', async () => {
    const be = installPromoBackend({ role: null });
    const { res } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(be.lists()).toHaveLength(NONE);
  });

  test.each(['customer', 'Admin', 'ADMIN', 'administrator', '', ' admin'])(
    'un cliente no administrador (role %j) → 403 «Sin permiso»; NUNCA se pide el listado ni se pintan promociones',
    async (role) => {
      const be = installPromoBackend({ role, list: (seen) => json(pageOf([promoSummary({ name: 'SECRETO-QX' })], seen)) });
      const { res, html } = await get();
      expect(res.status).toBe(FORBIDDEN);
      expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
      expect(be.lists()).toHaveLength(NONE);
      expect(html).not.toContain('SECRETO-QX');
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  test('/identity/me responde 403 → «Sin permiso» sin pedir el listado', async () => {
    const be = installPromoBackend({ me: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(be.lists()).toHaveLength(NONE);
  });

  test.each(SERVER_ERRORS)('/identity/me responde %i → 503 «No disponible» sin pedir el listado', async (status) => {
    const be = installPromoBackend({ me: () => apiError(status, 'internal_error') });
    const { res } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(hoisted.rewrites).toEqual(['/admin/no-disponible']);
    expect(be.lists()).toHaveLength(NONE);
  });

  test('/identity/me responde 401 → cierra la sesión local (signOut) y 302 al ingreso con next', async () => {
    const be = installPromoBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await get('?scope=catalog');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?scope=catalog`)}`);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(be.lists()).toHaveLength(NONE);
  });

  test('el listado responde 401 → signOut y 302 a /ingresar?next, privado y sin datos', async () => {
    installPromoBackend({ list: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, html } = await get('?status=active');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?status=active`)}`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(html).toBe('');
  });

  test('el listado responde 403 (rol retirado a media sesión) → «Sin permiso» (403), sin tabla ni datos', async () => {
    installPromoBackend({ list: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
    expect(html).not.toContain('<table');
    expect(signOut).not.toHaveBeenCalled();
  });

  test('el listado responde 503 desde adminErrorResponse→ no es 403 ni redirige: es la pantalla de error con «Reintentar»', async () => {
    installPromoBackend({ list: () => apiError(ST.SERVER_ERROR, 'internal_error') });
    const { res, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(res.headers.get('location')).toBeNull();
    expect([...doc.querySelectorAll('a, button')].some((el) => text(el).includes('Reintentar'))).toBe(true);
  });

  test('el rol sale del perfil del backend, no de la URL: ?role=admin no abre nada', async () => {
    const be = installPromoBackend({ role: 'customer' });
    const { res } = await get('?role=admin&user_id=otro');
    expect(res.status).toBe(FORBIDDEN);
    expect(be.lists()).toHaveLength(NONE);
  });
});

describe('GET /admin/promociones · respuestas sin filtraciones', () => {
  test.each([
    ['200', (s: Parameters<typeof pageOf>[1]) => json(pageOf([promoSummary()], s))],
    ['vacío', (s: Parameters<typeof pageOf>[1]) => json(pageOf([], s))],
    ['503', () => apiError(ST.UNAVAILABLE, 'internal_error')],
  ])('%s: la respuesta es privada (no-store) y sin Bearer ni mensajes técnicos', async (_name, reply) => {
    installPromoBackend({ list: (seen) => reply(seen) });
    const { res, html } = await get('?status=active');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(res.headers.get('cache-control')).not.toContain('public');
    noLeaks(html);
  });

  test('la página nunca expone el contenido de la cookie de sesión', async () => {
    listing();
    const { html } = await get();
    ['base64-QUJD', 'REVG'].forEach((w) => expect(html).not.toContain(w));
  });
});
