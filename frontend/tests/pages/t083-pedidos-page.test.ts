import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Pedidos from '../../src/pages/cuenta/pedidos/index.astro';
import { formatDate, formatMoney } from '../../src/lib/format';
import { ORDER_GROUPS, ORDER_STATUSES } from '../../src/lib/purchase/order-status';
import { parseHtml } from '../helpers/render';
import { inSequence } from '../helpers/t129';
import {
  BACKEND_MSG, BEARER, HOSTILE, NO_STORE, OTHER_BEARER, SB_COOKIES, SERVER_CODES, ST, cacheOk, clearedCookies, errorResponse, hasLeak, installStoreBackend, isList,
  json, money, norm, orderPageBody, orderSummaryBody, pendingSummary, renderStore, supabaseMock, uuidA, uuidB,
  type Init, type Json, type SupabaseMock,
} from '../helpers/t083';
import { text } from '../helpers/ui';
import { pageCalls } from '../helpers/t154';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-083 · GET /cuenta/pedidos con la Container API y un `fetch` falso como backend de orders (STATUS ui §11.7, RT-C1…C6).
// La guardia del middleware (T-126) no corre aquí: se prueba la red de seguridad de la página y, de punta a punta, el E2E.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const PAGE_SIZE = 10;
const ALLOWED_PARAMS = ['page', 'page_size', 'status'];
const PATH = '/cuenta/pedidos';
const PRICE_250000 = 250000;
const TOTAL_45 = 45;
const TOTAL_25 = 25;
const FAR_PAGE = 9;
const MAX_PAGE_PARAM = 1000;
const LONG_NUMBER = 120;
const E401 = 401;
const ID_WIDTH = 12;
const NUMBER_WIDTH = 6;
const MIN_LEFT = 1700;
const MAX_LEFT = 1800;
const FAR_FUTURE = 4_102_444_800;
const GROUP_STATUSES: Record<string, string[]> = {
  'por-pagar': ['pendiente_pago'],
  'en-proceso': ['pagado', 'en_preparacion'],
  enviado: ['enviado', 'listo_para_recojo'],
  entregado: ['entregado'],
  cancelado: ['cancelado', 'expirado'],
};
const HOSTILE_QUERIES = [
  '?estado=x', '?estado=PAGADO', '?estado=pagado', '?estado=pendiente_pago', '?estado=%00', '?estado=todos;DROP', '?estado[]=cancelado', '?status=pagado',
  '?page=0', '?page=-1', '?page=abc', '?page=1.5', '?page=1e1', '?page=1001', '?page=99999999999', '?page=', '?user_id=zzz&customer_id=yyy&page_size=500',
];

let sb: SupabaseMock;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const get = (query = '', init: Init = {}) => renderStore(Pedidos, PATH, sb, { ...init, query });
const card = (o: Json): Json => orderSummaryBody({ expires_at: null, ...o });
const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i + ONE).padStart(ID_WIDTH, '0')}`);
const manyCards = (n: number, over: Json = {}): Json[] => ids(n).map((id, i) => card({ id, number: `VAL-${String(i + ONE).padStart(NUMBER_WIDTH, '0')}`, status: 'pagado', ...over }));
const page = (items: Json[], extra: Partial<{ total: number; page: number; page_size: number }> = {}): Response =>
  json(orderPageBody({ items, total: extra.total ?? items.length, page: extra.page ?? ONE, page_size: extra.page_size ?? PAGE_SIZE }));
const items = (d: Document): Element[] => [...d.querySelectorAll('main ul > li')].filter((li) => li.textContent?.includes('Pedido VAL') || li.querySelector('article'));
const articles = (d: Document): Element[] => [...d.querySelectorAll('main article')];
const linkTo = (d: Document, label: string): HTMLAnchorElement[] => [...d.querySelectorAll('main a')].filter((a) => norm(text(a)).includes(label)) as HTMLAnchorElement[];
const filterLinks = (d: Document): HTMLAnchorElement[] => [...(d.querySelector('nav[aria-label="Filtrar pedidos por estado"]')?.querySelectorAll('a') ?? [])] as HTMLAnchorElement[];
const pager = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('nav[aria-label="Paginación"] a')] as HTMLAnchorElement[];
const params = (href: string | null): URLSearchParams => new URL(href ?? '', 'http://x.test').searchParams;

describe('GET /cuenta/pedidos · con datos', () => {
  test('200: único h1 «Mis pedidos», descripción, noindex y respuesta privada', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(THREE)) : undefined));
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(norm(text(doc.querySelector('h1')))).toBe('Mis pedidos');
    expect(norm(text(doc.querySelector('main')))).toContain('Historial completo de tus compras en Valmont.');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('Breadcrumb: Inicio › Mi cuenta › Mis pedidos', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    const { doc } = await get();
    const crumbs = [...doc.querySelectorAll('nav[aria-label="Migas de pan"] li')];
    expect(crumbs.map((li) => norm(text(li)))).toEqual(['Inicio', 'Mi cuenta', 'Mis pedidos']);
    expect(crumbs[NONE].querySelector('a')?.getAttribute('href')).toBe('/');
    expect(crumbs[ONE].querySelector('a')?.getAttribute('href')).toBe('/cuenta');
    expect(crumbs[TWO].querySelector('a')).toBeNull();
  });

  test('UNA sola GET /orders con el Bearer de la sesión, page_size=10 y solo claves de la lista blanca; ninguna escritura ni otra llamada', async () => {
    const be = installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    await get();
    expect(pageCalls(be.calls)).toHaveLength(ONE);
    expect(be.calls[NONE].method).toBe('GET');
    expect(be.calls[NONE].auth).toBe(`Bearer ${BEARER}`);
    expect(be.calls[NONE].query.get('page_size')).toBe(String(PAGE_SIZE));
    expect(be.calls[NONE].query.getAll('status')).toEqual([]);
    expect([null, '1']).toContain(be.calls[NONE].query.get('page'));
    expect([...be.calls[NONE].query.keys()].filter((k) => !ALLOWED_PARAMS.includes(k))).toEqual([]);
  });

  test('una tarjeta por pedido (sin miniaturas) con «Ver detalle» al detalle de cada uno', async () => {
    const list = manyCards(THREE);
    installStoreBackend((c) => (isList(c) ? page(list) : undefined));
    const { doc } = await get();
    expect(articles(doc)).toHaveLength(THREE);
    expect(doc.querySelectorAll('main img, main picture')).toHaveLength(NONE);
    const hrefs = linkTo(doc, 'Ver detalle').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(list.map((o) => `/cuenta/pedidos/${String(o.id)}`));
  });

  test('importes con formatMoney y fechas de Lima: 03:30 UTC del 10/03 se ve como 9 de marzo', async () => {
    installStoreBackend((c) => (isList(c) ? page([card({ total: money(PRICE_250000), created_at: '2026-03-10T03:30:00Z', status: 'entregado' })]) : undefined));
    const { doc } = await get();
    const content = norm(text(doc.querySelector('main')));
    expect(content).toContain(norm(formatMoney(money(PRICE_250000))));
    expect(content).toContain('S/ 2,500');
    expect(content).toContain('9 de marzo de 2026');
    expect(content).not.toContain('10 de marzo de 2026');
    expect(content).toContain(formatDate('2026-03-10T03:30:00Z'));
  });

  test('«Pagar» y cuenta atrás solo en el pedido pendiente; los otros siete estados no los llevan', async () => {
    const all = ORDER_STATUSES.map((status, i) => card({ id: ids(ORDER_STATUSES.length)[i], number: `VAL-90000${i}`, status, expires_at: status === 'pendiente_pago' ? pendingSummary().expires_at : null }));
    installStoreBackend((c) => (isList(c) ? page(all) : undefined));
    const { doc } = await get();
    expect(articles(doc)).toHaveLength(ORDER_STATUSES.length);
    const pay = linkTo(doc, 'Pagar');
    expect(pay).toHaveLength(ONE);
    expect(pay[NONE].getAttribute('href')).toBe(`/checkout/pago/${ids(ORDER_STATUSES.length)[ORDER_STATUSES.indexOf('pendiente_pago')]}`);
    const timers = [...doc.querySelectorAll('main time[data-countdown]')];
    expect(timers).toHaveLength(ONE);
    const left = Number(timers[NONE].getAttribute('data-seconds'));
    expect(left).toBeGreaterThan(MIN_LEFT);
    expect(left).toBeLessThanOrEqual(MAX_LEFT);
    expect(norm(text(doc.querySelector('main')))).toContain('Venció');
  });

  test('el cliente es el de la sesión: ni user_id ni customer_id viajan en la consulta, y el Bearer es el suyo', async () => {
    const be = installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    await get('?user_id=otro&customer_id=otro&email=otro@example.com');
    const q = be.calls[NONE].query;
    ['user_id', 'customer_id', 'email', 'owner'].forEach((k) => expect(q.has(k), k).toBe(false));
    expect(be.calls[NONE].auth).toBe(`Bearer ${BEARER}`);
  });

  test('con otra sesión el backend devuelve otros pedidos y la página muestra solo esos (listado de la sesión)', async () => {
    const mine = manyCards(TWO);
    const theirs = [card({ id: uuidA, number: 'VAL-AJENO-1' }), card({ id: uuidB, number: 'VAL-AJENO-2' })];
    installStoreBackend((c) => (isList(c) ? page(c.auth === `Bearer ${BEARER}` ? mine : theirs) : undefined));
    const own = await get();
    expect(own.html).not.toContain('VAL-AJENO');
    const other = await renderStore(Pedidos, PATH, sb, { session: { userId: 'u2', email: null, accessToken: OTHER_BEARER, expiresAt: FAR_FUTURE } });
    expect(other.html).toContain('VAL-AJENO-1');
    expect(other.html).not.toContain('VAL-000001');
  });

  test('un número hostil se pinta como texto: sin imagen ni manejadores en línea; uno de 120 caracteres sale completo', async () => {
    installStoreBackend((c) => (isList(c) ? page([card({ number: HOSTILE }), card({ id: uuidB, number: 'V'.repeat(LONG_NUMBER) })]) : undefined));
    const { doc } = await get();
    expect(doc.querySelector('main img')).toBeNull();
    expect(doc.querySelector('#__pwn, [onerror]')).toBeNull();
    expect(norm(text(doc.querySelector('main')))).toContain('V'.repeat(LONG_NUMBER));
  });

  test('sin console, sin Bearer, sin api.test ni mensajes del backend en el HTML', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installStoreBackend((c) => (isList(c) ? page(manyCards(TWO)) : undefined));
    const { html } = await get();
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
    expect(hasLeak(html)).toEqual([]);
  });
});

describe('GET /cuenta/pedidos · filtros por estado (grupos, lista blanca)', () => {
  test('los seis filtros son enlaces GET: «Todos» a la ruta limpia y el resto a ?estado=<grupo>; el activo lleva aria-current', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    const { doc } = await get('?estado=en-proceso');
    const links = filterLinks(doc);
    expect(links.map((a) => norm(text(a)))).toEqual(ORDER_GROUPS.map((g) => g.label));
    links.forEach((a, i) => {
      const key = ORDER_GROUPS[i].key;
      expect(a.getAttribute('href')).toBe(key === 'todos' ? PATH : `${PATH}?estado=${key}`);
    });
    const current = links.filter((a) => a.hasAttribute('aria-current'));
    expect(current.map((a) => norm(text(a)))).toEqual(['En proceso']);
  });

  test.each(Object.entries(GROUP_STATUSES))('estado=%s consulta exactamente status=%j (repetido), con page_size=10', async (group, statuses) => {
    const be = installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    const { res } = await get(`?estado=${group}`);
    expect(res.status).toBe(ST.OK);
    expect(be.lists()).toHaveLength(ONE);
    expect(be.lists()[NONE].query.getAll('status')).toEqual(statuses);
    expect(be.lists()[NONE].query.get('page_size')).toBe(String(PAGE_SIZE));
  });

  test('estado=todos y sin estado no envían `status`', async () => {
    const be = installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    await get('?estado=todos');
    await get();
    be.lists().forEach((c) => expect(c.query.has('status')).toBe(false));
  });

  test.each(HOSTILE_QUERIES)('consulta hostil %s: se ignora, 200 y el backend no recibe valores fuera de la lista (sin 422)', async (query) => {
    const be = installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    const { res } = await get(query);
    expect(res.status).toBe(ST.OK);
    expect(be.lists()).toHaveLength(ONE);
    const q = be.lists()[NONE].query;
    expect([...q.keys()].filter((k) => !ALLOWED_PARAMS.includes(k))).toEqual([]);
    expect(q.getAll('status')).toEqual([]);
    const sent = Number(q.get('page') ?? ONE);
    expect(sent).toBeGreaterThanOrEqual(ONE);
    expect(sent).toBeLessThanOrEqual(MAX_PAGE_PARAM);
    expect(q.get('page_size')).toBe(String(PAGE_SIZE));
  });

  test('page válido (3) llega al backend como page=3', async () => {
    const be = installStoreBackend((c) => (isList(c) ? page(manyCards(PAGE_SIZE), { total: TOTAL_45, page: THREE }) : undefined));
    await get('?estado=cancelado&page=3');
    expect(be.lists()[NONE].query.get('page')).toBe('3');
    expect(be.lists()[NONE].query.getAll('status')).toEqual(['cancelado', 'expirado']);
  });
});

describe('GET /cuenta/pedidos · paginación', () => {
  test('45 pedidos, página 2: Pagination con enlaces que conservan el estado (estado antes que page) y sin page=1', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(PAGE_SIZE), { total: TOTAL_45, page: TWO }) : undefined));
    const { doc } = await get('?estado=en-proceso&page=2');
    const links = pager(doc);
    const byLabel = (n: number): HTMLAnchorElement | undefined => links.find((a) => a.getAttribute('aria-label') === `Página ${n}`);
    expect(byLabel(TWO)?.getAttribute('aria-current')).toBe('page');
    expect(byLabel(ONE)?.getAttribute('href')).toBe(`${PATH}?estado=en-proceso`);
    expect(byLabel(THREE)?.getAttribute('href')).toBe(`${PATH}?estado=en-proceso&page=3`);
    links.forEach((a) => expect(a.getAttribute('href')?.startsWith(PATH)).toBe(true));
  });

  test('sin filtro, la página 1 es la ruta limpia', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(PAGE_SIZE), { total: TOTAL_25, page: ONE }) : undefined));
    const { doc } = await get();
    expect(pager(doc).find((a) => a.getAttribute('aria-label') === `Página ${ONE}`)?.getAttribute('href')).toBe(PATH);
    expect(pager(doc).find((a) => a.getAttribute('aria-label') === `Página ${TWO}`)?.getAttribute('href')).toBe(`${PATH}?page=2`);
  });

  test('con 10 pedidos o menos no hay paginación', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(PAGE_SIZE), { total: PAGE_SIZE }) : undefined));
    const { doc } = await get();
    expect(doc.querySelector('nav[aria-label="Paginación"]')).toBeNull();
  });

  test('página fuera de rango (items vacíos y total > 0): «Esta página no existe» con «Ir a la página 1» que conserva el estado; sin redirigir ni decir «Aún no tienes pedidos»', async () => {
    installStoreBackend((c) => (isList(c) ? page([], { total: TOTAL_25, page: FAR_PAGE }) : undefined));
    const { res, doc } = await get(`?estado=cancelado&page=${FAR_PAGE}`);
    expect(res.status).toBe(ST.OK);
    expect(res.headers.has('location')).toBe(false);
    const main = norm(text(doc.querySelector('main')));
    expect(main).toContain('Esta página no existe');
    expect(main).not.toContain('Aún no tienes pedidos');
    expect(articles(doc)).toHaveLength(NONE);
    const back = linkTo(doc, 'Ir a la página 1');
    expect(back).toHaveLength(ONE);
    const href = back[NONE].getAttribute('href') ?? '';
    expect(href.startsWith(PATH)).toBe(true);
    expect(params(href).get('estado')).toBe('cancelado');
    expect([null, '1']).toContain(params(href).get('page'));
  });
});

describe('GET /cuenta/pedidos · estados vacíos y de error', () => {
  test('vacío sin filtro: «Aún no tienes pedidos» y «Ver relojes» a /relojes', async () => {
    installStoreBackend((c) => (isList(c) ? page([]) : undefined));
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(norm(text(doc.querySelector('main')))).toContain('Aún no tienes pedidos');
    expect(linkTo(doc, 'Ver relojes')[NONE]?.getAttribute('href')).toBe('/relojes');
    expect(articles(doc)).toHaveLength(NONE);
  });

  test.each(Object.keys(GROUP_STATUSES))('vacío con el filtro %s: «Ningún pedido en este estado» y «Ver todos» a la ruta limpia; los filtros siguen visibles', async (group) => {
    installStoreBackend((c) => (isList(c) ? page([]) : undefined));
    const { doc } = await get(`?estado=${group}`);
    const main = norm(text(doc.querySelector('main')));
    expect(main).toContain('Ningún pedido en este estado');
    expect(main).not.toContain('Aún no tienes pedidos');
    expect(linkTo(doc, 'Ver todos')[NONE]?.getAttribute('href')).toBe(PATH);
    expect(filterLinks(doc)).toHaveLength(ORDER_GROUPS.length);
  });

  test('5xx del backend → 503 con «Reintentar», sin tarjetas y sin filtrar detalles del servidor', async () => {
    await inSequence(SERVER_CODES, async (code) => {
      installStoreBackend((c) => (isList(c) ? errorResponse(code, 'internal_error') : undefined));
      const { res, html, doc } = await get('?estado=cancelado');
      expect(res.status, String(code)).toBe(ST.UNAVAILABLE);
      expect(norm(text(doc.querySelector('main')))).toContain('Reintentar');
      expect(articles(doc)).toHaveLength(NONE);
      expect(hasLeak(html)).toEqual([]);
      expect(cacheOk(res)).toBe(true);
      vi.unstubAllGlobals();
    });
  });

  test('«Reintentar» vuelve a la misma consulta (mismo estado y página)', async () => {
    installStoreBackend((c) => (isList(c) ? errorResponse(ST.UNAVAILABLE, 'internal_error') : undefined));
    const { doc } = await get('?estado=cancelado&page=2');
    const retry = linkTo(doc, 'Reintentar')[NONE];
    expect(retry).toBeDefined();
    const q = params(retry.getAttribute('href'));
    expect(q.get('estado')).toBe('cancelado');
    expect(q.get('page')).toBe('2');
  });

  test('corte de red → 503 sin trazas', async () => {
    const be = installStoreBackend();
    be.fetchMock.mockImplementation(async () => Promise.reject(new TypeError('fetch failed')));
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(hasLeak(html)).toEqual([]);
  });

  const BAD_SHAPES: Record<string, unknown> = {
    null: null,
    'objeto vacío': {},
    'items no es lista': { items: 'x', total: ONE, page: ONE, page_size: PAGE_SIZE },
    'sin total': { items: [], page: ONE, page_size: PAGE_SIZE },
    'estado desconocido': orderPageBody({ items: [orderSummaryBody({ status: 'hackeado' })] }),
    'pedido sin número': orderPageBody({ items: [{ id: uuidA, status: 'pagado' }] }),
    texto: 'hola',
    arreglo: [],
  };
  test.each(Object.entries(BAD_SHAPES))('invalid_response (%s) → 503, nunca un 500 ni una pantalla vacía', async (_name, shape) => {
    installStoreBackend((c) => (isList(c) ? json(shape) : undefined));
    const { res, html, doc } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(norm(text(doc.querySelector('main')))).toContain('Reintentar');
    expect(hasLeak(html)).toEqual([]);
  });

  test('un 422 del backend (no debería ocurrir) no filtra el mensaje del servidor', async () => {
    installStoreBackend((c) => (isList(c) ? errorResponse(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['query', 'status'], type: 'enum', msg: BACKEND_MSG }]) : undefined));
    const { res, html } = await get();
    expect(res.status).not.toBe(SERVER_CODES[NONE]);
    expect(html).not.toContain(BACKEND_MSG);
  });
});

describe('GET /cuenta/pedidos · sesión', () => {
  test('sin sesión: 302 al ingreso con next, no-store y sin llamar al backend', async () => {
    const be = installStoreBackend();
    const { res } = await get('?estado=cancelado', { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?estado=cancelado`)}`);
    expect(cacheOk(res)).toBe(true);
    expect(be.calls).toHaveLength(NONE);
  });

  test('401 del backend: endSession (signOut local y cookies de Supabase borradas) y 302 al ingreso', async () => {
    installStoreBackend((c) => (isList(c) ? errorResponse(E401, 'unauthenticated') : undefined));
    const { res, html } = await get('?estado=cancelado');
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location') ?? '').toContain('/ingresar');
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
    expect(sb.signOut).toHaveBeenCalledWith({ scope: 'local' });
    SB_COOKIES.forEach((name) => expect(clearedCookies(res)).toContain(name));
    expect(hasLeak(html)).toEqual([]);
  });

  test('una respuesta válida nunca cierra la sesión', async () => {
    installStoreBackend((c) => (isList(c) ? page(manyCards(ONE)) : undefined));
    await get();
    expect(sb.signOut).not.toHaveBeenCalled();
  });
});

describe('GET /cuenta/pedidos · el HTML es el de un documento privado', () => {
  test('la respuesta se puede analizar y no contiene identificadores de otros usuarios', async () => {
    installStoreBackend((c) => (isList(c) ? page([card({ user_id: 'u-ajeno-9999', number: 'VAL-000001' })]) : undefined));
    const { html } = await get();
    expect(html).not.toContain('u-ajeno-9999');
    expect(parseHtml(html).querySelector('main')).not.toBeNull();
  });
});
