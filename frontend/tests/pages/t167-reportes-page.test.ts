import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Reportes from '../../src/pages/admin/reportes.astro';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { parseOrderQuery } from '../../src/lib/admin/order-query';
import { ORDER_STATUS_LABEL } from '../../src/lib/admin/status';
import { dayLabel, periodLabel } from '../../src/lib/admin/report-format';
import { formatMoney } from '../../src/lib/format';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION, SESSION_EMAIL, USER_ID, json } from '../helpers/t129';
import {
  BACKEND_MSG, HOSTILE, ORDER_STATUS_LIST, SALES_PATH, STATUS_PATH, TOP_PATH, ME_PATH, apiError, pen, installReportsBackend, money, rangeError,
  salesPoint, salesReport, statusItems, statusReport, topProduct, topReport, type Seen,
} from '../helpers/t167';
import type { Money } from '../../src/lib/api/http';
import { text } from '../helpers/ui';

// T-167 · ruta GET /admin/reportes con la Container API y un `fetch` falso como backend de identity y reports (SPEC reports §7).
// Como en T-149, `rewrite` se sustituye por una respuesta con el estado de la página destino; requireAdmin y adminErrorResponse son los reales.
// El E2E contra el backend real es de T-169; el de maquetación, `e2e/t167-reports.spec.ts`.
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
const EIGHT = 8;
const FOUND = ST.FOUND;
const OK = ST.OK;
const PATH = '/admin/reportes';
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER, 'invalid_response'];
const ALLOWED_KEYS: Record<string, string[]> = {
  [SALES_PATH]: ['from', 'to', 'group'],
  [TOP_PATH]: ['from', 'to', 'sort', 'limit'],
  [STATUS_PATH]: ['from', 'to'],
};
const GATE_MS = 1500;
const RETRY = 'Reintentar';
const SALES_CAPTION = 'Detalle por período';
const TOP_CAPTION = 'Relojes más vendidos';
const STATUS_CAPTION = 'Pedidos por estado';
const FOUR = 4;
const MAX_LIMIT = 50;
// Importes con nombre (céntimos). Las cifras NO cuadran entre sí a propósito (ver «importes del servidor»).
const GROSS = 15_800_000;
const REFUNDED = 1_200_000;
const TRUE_NET = 14_600_000;
const BAD_NET = 14_599_999;
const ORDERS_TOTAL = 11;
const REFUNDED_ORDERS = 2;
const ROW1 = { orders: 4, gross: 1_000_007, refunded: 100_001, net: 900_005 };
const ROW2 = { orders: 5, gross: 2_000_011, refunded: 0, net: 1_999_999 };
const SUM_GROSS = ROW1.gross + ROW2.gross;
const SUM_NET = ROW1.net + ROW2.net;
const DIFF_ROW1 = ROW1.gross - ROW1.refunded;
const TOP_UNITS_A = 7;
const TOP_UNITS_B = 3;
const TOP_REVENUE_A = 59_150_000;
const TOP_REVENUE_B = 31_000;
const COUNTS = [3, 5, 1, 2, 4, 6, 7, 9];
const COUNTS_TOTAL = 37;
const LONG_FROM = 5000;
const NEGATIVE = -5;
const SMALL = 5;
const SEVEN_ITEMS = 7;
// Acepta "end" y "right"; rechaza "start".
// https://regex101.com/?regex=end%7Cright&testString=end
const ALIGN_END = /end|right/;
// Acepta "Total del período"; rechaza "01/11/2026".
// https://regex101.com/?regex=total&flags=i&testString=Total%20del%20per%C3%ADodo
const TOTAL_WORD = /total/i;
// Acepta "display: none" y "display:none"; rechaza "display: block".
// https://regex101.com/?regex=display%5Cs*%3A%5Cs*none&testString=display%3A%20none
const DISPLAY_NONE = /display\s*:\s*none/;
// Acepta "2026-11-28"; rechaza "28/11/2026".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-11-28
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const BLOCKS = ['sales', 'top', 'status'] as const;
type Block = (typeof BLOCKS)[number];

let signOut: ReturnType<typeof vi.fn>;
type Init = { session?: unknown; cookie?: string };

async function get(query = '', init: Init = {}) {
  const request = new Request(`${ORIGIN}${PATH}${query}`, { headers: { cookie: init.cookie ?? COOKIE_HEADER } });
  const session = 'session' in init ? init.session : SESSION;
  const supabase = { auth: { signOut } };
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(Reportes, { request, locals: { session, supabase } as never, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

const table = (d: Document, caption: string): HTMLTableElement | undefined =>
  [...d.querySelectorAll('table')].find((t) => text(t.querySelector('caption')).includes(caption)) as HTMLTableElement | undefined;
// Intl pone un espacio duro tras «S/»; el texto de la página ya está normalizado a espacios simples.
// Acepta "S/ 158,000"; rechaza "S/ 158,000" (ya normalizado).
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=S%2F%C2%A0158%2C000
const SPACES = /\s+/g;
const fm = (m: Money): string => formatMoney(m).replace(SPACES, ' ');
const ancestors = (el: Element): Element[] => (el.parentElement ? [el, ...ancestors(el.parentElement)] : [el]);
const isTotalsRow = (r: Element): boolean => TOTAL_WORD.test(text(r));
const bodyRows = (t: Element | undefined): Element[] => [...(t?.querySelectorAll('tbody tr') ?? [])];
const allRows = (t: Element | undefined): Element[] => [...(t?.querySelectorAll('tr') ?? [])].filter((r) => r.querySelector('td'));
const link = (d: Document, label: string): HTMLAnchorElement | undefined => [...d.querySelectorAll('a')].find((a) => text(a) === label) as HTMLAnchorElement | undefined;
const mainText = (d: Document): string => text(d.querySelector('main'));
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const retries = (d: Document): Element[] => [...d.querySelectorAll('main a, main button')].filter((e) => text(e) === RETRY);
const input = (d: Document, name: string): HTMLInputElement | null => d.querySelector(`input[name="${name}"]`);
const select = (d: Document, name: string): HTMLSelectElement | null => d.querySelector(`select[name="${name}"]`);
const selected = (s: HTMLSelectElement | null): string | undefined => (s?.querySelector('option[selected]') as HTMLOptionElement | null)?.value;
const chartRoot = (d: Document): Element | null => d.querySelector('[data-sales-chart]');
const failing = (kind: 'http503' | 'http500' | 'http404' | 'network' | 'shape') => (): Response => {
  if (kind === 'network') throw new TypeError('fetch failed');
  if (kind === 'shape') return json({ unexpected: true });
  if (kind === 'http404') return apiError(ST.NOT_FOUND, 'not_found');
  return apiError(kind === 'http503' ? ST.UNAVAILABLE : ST.SERVER_ERROR, 'internal_error');
};
const handlers = (b: Block, h: (s: Seen) => Response | Promise<Response>) => ({ [b]: h });

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
  hoisted.rewrites.length = NONE;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin/reportes · 200 con datos', () => {
  test('200: único h1 «Reportes», noindex y respuesta privada sin caché', async () => {
    installReportsBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Reportes');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('pide /identity/me y luego UNA GET a cada ruta de reportes, con el Bearer de la sesión; nada que no sea GET', async () => {
    const be = installReportsBackend();
    await get();
    expect(be.calls[NONE].url.pathname).toBe(ME_PATH);
    expect(be.reports().map((c) => c.url.pathname).sort()).toEqual([SALES_PATH, STATUS_PATH, TOP_PATH].sort());
    expect(be.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.others()).toHaveLength(NONE);
  });

  test('las tres llamadas salen en paralelo (Promise.allSettled): las tres están en vuelo a la vez', async () => {
    let inFlight = NONE;
    let peak = NONE;
    let release: () => void = () => undefined;
    const barrier = new Promise<void>((r) => (release = r));
    const gate = (body: unknown) => async (): Promise<Response> => {
      inFlight += ONE;
      peak = Math.max(peak, inFlight);
      if (inFlight === THREE) release();
      await Promise.race([barrier, new Promise((r) => setTimeout(r, GATE_MS))]);
      inFlight -= ONE;
      return json(body);
    };
    installReportsBackend({ sales: gate(salesReport()), top: gate(topReport()), status: gate(statusReport()) });
    const { res } = await get();
    expect(res.status).toBe(OK);
    expect(peak).toBe(THREE);
  });

  test('sin filtros, la página no inventa fechas: los valores por defecto los resuelve el backend (sin from ni to)', async () => {
    const be = installReportsBackend();
    await get();
    be.reports().forEach((c) => {
      expect(c.params.from, c.url.pathname).toBeUndefined();
      expect(c.params.to, c.url.pathname).toBeUndefined();
    });
  });

  test('con filtros válidos cada ruta recibe solo sus claves (group a ventas; sort a top) y los mismos from y to', async () => {
    const be = installReportsBackend();
    await get('?from=2026-11-01&to=2026-11-28&group=week&sort=revenue');
    const sales = be.on(SALES_PATH)[NONE].params;
    const top = be.on(TOP_PATH)[NONE].params;
    const status = be.on(STATUS_PATH)[NONE].params;
    expect(sales).toEqual({ from: '2026-11-01', to: '2026-11-28', group: 'week' });
    expect(top).toMatchObject({ from: '2026-11-01', to: '2026-11-28', sort: 'revenue' });
    expect(top.group).toBeUndefined();
    if (top.limit !== undefined) expect(Number(top.limit)).toBeGreaterThanOrEqual(ONE);
    if (top.limit !== undefined) expect(Number(top.limit)).toBeLessThanOrEqual(MAX_LIMIT);
    expect(status).toEqual({ from: '2026-11-01', to: '2026-11-28' });
  });

  test('un rango parcial viaja tal cual: solo from, o solo to', async () => {
    const be = installReportsBackend();
    await get('?from=2026-11-01');
    expect(be.on(SALES_PATH)[NONE].params.from).toBe('2026-11-01');
    expect(be.on(SALES_PATH)[NONE].params.to).toBeUndefined();
    be.calls.length = NONE;
    await get('?to=2026-11-28');
    expect(be.on(STATUS_PATH)[NONE].params.to).toBe('2026-11-28');
    expect(be.on(STATUS_PATH)[NONE].params.from).toBeUndefined();
  });

  test('fechas vacías (?from=&to=) cuentan como ausentes: no viajan ni se anuncian como error', async () => {
    const be = installReportsBackend();
    const { res, doc } = await get('?from=&to=&group=&sort=');
    expect(res.status).toBe(OK);
    be.reports().forEach((c) => {
      expect(c.url.searchParams.has('from'), c.url.pathname).toBe(false);
      expect(c.url.searchParams.has('to'), c.url.pathname).toBe(false);
    });
    expect(doc.querySelectorAll('[aria-invalid="true"]')).toHaveLength(NONE);
  });

  test('valores no válidos (fecha dd/mm/aaaa, group o sort fuera de la lista) se ignoran: 200 sin error y sin reenviarlos', async () => {
    const be = installReportsBackend();
    const { res, doc } = await get('?from=27/11/2026&to=x&group=year&sort=price');
    expect(res.status).toBe(OK);
    expect(be.on(SALES_PATH)[NONE].params).toEqual({ group: 'day' });
    expect(doc.querySelectorAll('[aria-invalid="true"]')).toHaveLength(NONE);
    expect(retries(doc)).toHaveLength(NONE);
  });

  test('el formulario de filtros es GET (sin JavaScript), con Desde/Hasta de tipo date, Agrupar por, Ordenar, Aplicar y Limpiar', async () => {
    installReportsBackend();
    const { doc } = await get('?from=2026-11-01&to=2026-11-28&group=month&sort=revenue');
    const form = doc.querySelector('main form') as HTMLFormElement;
    expect(form.getAttribute('method')?.toLowerCase()).toBe('get');
    expect([PATH, '', null]).toContain(form.getAttribute('action'));
    expect(input(doc, 'from')?.getAttribute('type')).toBe('date');
    expect(input(doc, 'to')?.getAttribute('type')).toBe('date');
    expect(input(doc, 'from')?.getAttribute('value')).toBe('2026-11-01');
    expect(input(doc, 'to')?.getAttribute('value')).toBe('2026-11-28');
    expect(['Desde', 'Hasta'].map((l) => [...doc.querySelectorAll('label')].some((e) => text(e).startsWith(l)))).toEqual([true, true]);
    expect(select(doc, 'group')?.querySelectorAll('option')).toHaveLength(THREE);
    expect([...(select(doc, 'group')?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'))).toEqual(['day', 'week', 'month']);
    expect([...(select(doc, 'sort')?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'))).toEqual(['units', 'revenue']);
    expect(selected(select(doc, 'group'))).toBe('month');
    expect(selected(select(doc, 'sort'))).toBe('revenue');
    expect(form.querySelector('button[type="submit"]') ?? form.querySelector('input[type="submit"]')).not.toBeNull();
    expect(text(form.querySelector('button[type="submit"]'))).toBe('Aplicar');
    expect(link(doc, 'Limpiar')?.getAttribute('href')).toBe(PATH);
  });

  test('sin consulta los selectores quedan en los valores por defecto (día y unidades) y las fechas vacías', async () => {
    installReportsBackend();
    const { doc } = await get();
    expect(selected(select(doc, 'group'))).toBe('day');
    expect(selected(select(doc, 'sort'))).toBe('units');
    expect(input(doc, 'from')?.getAttribute('value') ?? '').toBe('');
    expect(input(doc, 'to')?.getAttribute('value') ?? '').toBe('');
  });

  test('solo lectura: sin datos personales (ni correo, ni id de usuario, ni token) en el HTML', async () => {
    installReportsBackend();
    const { html } = await get();
    [SESSION_EMAIL, USER_ID, BEARER, 'api.test'].forEach((w) => expect(html, w).not.toContain(w));
    noLeaks(html);
  });
});

describe('GET /admin/reportes · importes del servidor, sin cálculos (CA-REPORTS-18)', () => {
  // Las cifras NO cuadran entre sí a propósito: si la página sumara o restara, aparecería otra.
  const sales = salesReport({
    totals: { orders: ORDERS_TOTAL, refunded_orders: REFUNDED_ORDERS, gross: money(GROSS), refunded: money(REFUNDED), net: money(BAD_NET) },
    series: [
      salesPoint({ period: '2026-11-01', orders: ROW1.orders, gross: money(ROW1.gross), refunded: money(ROW1.refunded), net: money(ROW1.net) }),
      salesPoint({ period: '2026-11-02', orders: ROW2.orders, gross: money(ROW2.gross), refunded: money(ROW2.refunded), net: money(ROW2.net) }),
    ],
  });

  test('los 4 KPI y la fila de totales muestran las cifras de `totals`; el neto exacto del servidor, no bruto − reembolsado', async () => {
    installReportsBackend({ sales: () => json(sales) });
    const { doc } = await get();
    const t = mainText(doc);
    expect(t).toContain(fm(pen(GROSS)));
    expect(t).toContain(fm(pen(REFUNDED)));
    expect(t).toContain(fm(pen(BAD_NET)));
    expect(t).not.toContain(fm(pen(TRUE_NET)));
    expect(t).toContain(String(ORDERS_TOTAL));
    expect(doc.querySelectorAll('.kpi[data-state="data"]')).toHaveLength(FOUR);
    const totalsRow = allRows(table(doc, SALES_CAPTION)).find(isTotalsRow);
    expect(totalsRow, 'fila de totales').toBeDefined();
    [pen(GROSS), pen(REFUNDED), pen(BAD_NET)].forEach((m) => expect(text(totalsRow)).toContain(fm(m)));
  });

  test('la tabla de ventas lista cada período con sus importes tal cual; la página no suma las filas', async () => {
    installReportsBackend({ sales: () => json(sales) });
    const { doc } = await get();
    const rows = bodyRows(table(doc, SALES_CAPTION)).filter((r) => !isTotalsRow(r));
    expect(rows).toHaveLength(TWO);
    expect(text(rows[NONE])).toContain(dayLabel('2026-11-01'));
    [ROW1.gross, ROW1.refunded, ROW1.net].forEach((v) => expect(text(rows[NONE])).toContain(fm(pen(v))));
    [ROW2.gross, ROW2.net].forEach((v) => expect(text(rows[ONE])).toContain(fm(pen(v))));
    // Sumas y restas que la página NO debe calcular:
    const t = mainText(doc);
    [SUM_GROSS, SUM_NET, DIFF_ROW1].forEach((v) => expect(t, String(v)).not.toContain(fm(pen(v))));
  });

  test('las filas salen en el ORDEN RECIBIDO (la página no ordena): una serie descendente se pinta descendente', async () => {
    const desc = salesReport({ series: [salesPoint({ period: '2026-11-03' }), salesPoint({ period: '2026-11-02' }), salesPoint({ period: '2026-11-01' })] });
    installReportsBackend({ sales: () => json(desc) });
    const { doc } = await get();
    const labels = bodyRows(table(doc, SALES_CAPTION)).filter((r) => !isTotalsRow(r)).map((r) => text(r.querySelector('th, td')));
    expect(labels).toEqual(['03/11/2026', '02/11/2026', '01/11/2026']);
  });

  test.each([
    ['day', '2026-11-23', '23/11/2026'],
    ['week', '2026-11-23', 'Semana del 23/11/2026'],
    ['month', '2026-11-01', 'noviembre de 2026'],
  ] as const)('agrupación %s: el período se rotula con periodLabel de T-166', async (group, period, label) => {
    installReportsBackend({ sales: () => json(salesReport({ group, series: [salesPoint({ period })] })) });
    const { doc } = await get(`?group=${group}`);
    expect(label).toBe(periodLabel(period, group));
    expect(text(bodyRows(table(doc, SALES_CAPTION))[NONE])).toContain(label);
  });

  test('tablas accesibles: caption, th con scope="col" y cifras alineadas a la derecha', async () => {
    installReportsBackend();
    const { doc } = await get();
    [SALES_CAPTION, TOP_CAPTION].forEach((c) => {
      const t = table(doc, c);
      expect(t, c).toBeDefined();
      expect(t?.querySelectorAll('thead th').length, c).toBeGreaterThanOrEqual(THREE);
      [...(t?.querySelectorAll('thead th') ?? [])].forEach((th) => expect(th.getAttribute('scope'), c).toBe('col'));
    });
    const first = bodyRows(table(doc, SALES_CAPTION))[ONE];
    const money0 = [...first.querySelectorAll('td')].find((td) => text(td) === fm(pen(TRUE_NET)));
    expect(ALIGN_END.test(money0?.getAttribute('data-align') ?? money0?.getAttribute('class') ?? '')).toBe(true);
  });
});

describe('GET /admin/reportes · gráfico (isla): datos escapados y tabla equivalente', () => {
  test('el contenedor [data-sales-chart] nace `hidden`, con data-series = series recibidas 1:1 y en orden', async () => {
    const report = salesReport();
    installReportsBackend({ sales: () => json(report) });
    const { doc } = await get();
    const root = chartRoot(doc);
    expect(root).not.toBeNull();
    expect(root?.hasAttribute('hidden')).toBe(true);
    expect(JSON.parse(root?.getAttribute('data-series') ?? '[]')).toEqual(report.series);
  });

  test('el canvas tiene role="img" y un aria-label con el rango en dd/mm/aaaa que remite a la tabla «Detalle por período»', async () => {
    installReportsBackend({ sales: () => json(salesReport({ from: '2026-11-01', to: '2026-11-03' })) });
    const { doc } = await get('?from=2026-11-01&to=2026-11-03');
    const canvas = chartRoot(doc)?.querySelector('canvas');
    expect(canvas?.getAttribute('role')).toBe('img');
    const label = canvas?.getAttribute('aria-label') ?? '';
    expect(label).toContain('01/11/2026');
    expect(label).toContain('03/11/2026');
    expect(label).toContain(SALES_CAPTION);
  });

  test('la leyenda es HTML (Neto y Reembolsado como texto) y el pie «apoyo visual» es visible', async () => {
    installReportsBackend();
    const { doc } = await get();
    const t = text(chartRoot(doc));
    expect(t).toContain('Neto');
    expect(t).toContain('Reembolsado');
    expect(mainText(doc)).toContain('El gráfico es un apoyo visual');
  });

  test('la tabla equivalente SIEMPRE está en el HTML y visible: ni dentro del contenedor oculto ni con hidden', async () => {
    installReportsBackend();
    const { doc } = await get();
    const t = table(doc, SALES_CAPTION)!;
    expect(t).toBeDefined();
    expect(chartRoot(doc)?.contains(t)).toBe(false);
    ancestors(t).forEach((n) => {
      expect(n.hasAttribute('hidden'), n.tagName).toBe(false);
      expect(n.getAttribute('aria-hidden'), n.tagName).not.toBe('true');
      expect(DISPLAY_NONE.test(n.getAttribute('style') ?? ''), n.tagName).toBe(false);
    });
  });

  test('datos hostiles: un período con </script><script>… viaja ESCAPADO en el atributo; no hay etiquetas inyectadas ni se ejecuta nada', async () => {
    const report = salesReport({ series: [salesPoint({ period: HOSTILE })] });
    installReportsBackend({ sales: () => json(report) });
    const { doc } = await get();
    // El valor viaja dentro de un atributo entrecomillado (no en un <script>): se prueba con el DOM, no con el texto crudo.
    expect([...doc.querySelectorAll('script')].filter((s) => (s.textContent ?? '').includes('__pwn'))).toHaveLength(NONE);
    expect(doc.querySelectorAll('[data-sales-chart] img, [data-sales-chart] script')).toHaveLength(NONE);
    expect(doc.querySelectorAll('[onerror]')).toHaveLength(NONE);
    expect(doc.querySelectorAll('img[src="x"]')).toHaveLength(NONE);
    expect(JSON.parse(chartRoot(doc)?.getAttribute('data-series') ?? '[]')[NONE].period).toBe(HOSTILE);
  });

  test('sin JavaScript la página ya trae todo salvo el dibujo: tablas completas y estados por texto en el HTML del servidor', async () => {
    installReportsBackend();
    const { doc } = await get();
    expect(table(doc, SALES_CAPTION)).toBeDefined();
    expect(table(doc, TOP_CAPTION)).toBeDefined();
    expect(ORDER_STATUS_LIST.every((s) => mainText(doc).includes(ORDER_STATUS_LABEL[s]))).toBe(true);
  });
});

describe('GET /admin/reportes · relojes más vendidos', () => {
  const items = [
    topProduct({ rank: TWO, product_id: '0b0b0b0b-1111-4222-8333-444455556666', sku: 'VAL-B', name: 'Valmont Borrador', status: 'draft', units: TOP_UNITS_B, revenue: money(TOP_REVENUE_B) }),
    topProduct({ rank: ONE, product_id: '0a0a0a0a-1111-4222-8333-444455556666', sku: 'VAL-A', name: 'Valmont Aurora', status: 'published', units: TOP_UNITS_A, revenue: money(TOP_REVENUE_A) }),
  ];

  test('filas en el orden recibido (no se reordena por rank), con rank, nombre, SKU, unidades e ingresos formateados', async () => {
    installReportsBackend({ top: () => json(topReport({ items })) });
    const { doc } = await get();
    const rows = bodyRows(table(doc, TOP_CAPTION));
    expect(rows).toHaveLength(TWO);
    expect(text(rows[NONE])).toContain('Valmont Borrador');
    expect(text(rows[ONE])).toContain('Valmont Aurora');
    ['VAL-A', String(TOP_UNITS_A), fm(pen(TOP_REVENUE_A))].forEach((w) => expect(text(rows[ONE])).toContain(w));
    ['VAL-B', String(TOP_UNITS_B), fm(pen(TOP_REVENUE_B))].forEach((w) => expect(text(rows[NONE])).toContain(w));
  });

  test('cada reloj enlaza a /admin/productos/{product_id}; el despublicado (draft) conserva su enlace y lleva «No disponible»', async () => {
    installReportsBackend({ top: () => json(topReport({ items })) });
    const { doc } = await get();
    const rows = bodyRows(table(doc, TOP_CAPTION));
    expect(rows[NONE].querySelector('a')?.getAttribute('href')).toBe('/admin/productos/0b0b0b0b-1111-4222-8333-444455556666');
    expect(rows[ONE].querySelector('a')?.getAttribute('href')).toBe('/admin/productos/0a0a0a0a-1111-4222-8333-444455556666');
    expect(text(rows[NONE])).toContain('No disponible');
    expect(text(rows[ONE])).not.toContain('No disponible');
  });

  test('«No disponible» es un StatusPill neutro con punto y texto (nunca solo color)', async () => {
    installReportsBackend({ top: () => json(topReport({ items })) });
    const { doc } = await get();
    const pill = [...(bodyRows(table(doc, TOP_CAPTION))[NONE]?.querySelectorAll('span') ?? [])].find((s) => s.getAttribute('data-tone') === 'neutral');
    expect(pill, 'StatusPill tone=neutral').toBeDefined();
    expect(text(pill)).toBe('No disponible');
    expect(pill?.querySelector('.dot[aria-hidden="true"], [aria-hidden="true"]')).not.toBeNull();
  });

  test('nombre hostil: se muestra como TEXTO (escapado) y no crea etiquetas ni scripts', async () => {
    const hostile = [topProduct({ name: `Reloj ${HOSTILE}`, sku: `SKU ${HOSTILE}` })];
    installReportsBackend({ top: () => json(topReport({ items: hostile })) });
    const { html, doc } = await get();
    expect(html).not.toContain('</script><script>window.__pwn');
    expect([...doc.querySelectorAll('script')].some((s) => (s.textContent ?? '').includes('__pwn'))).toBe(false);
    expect(doc.querySelector('img[src="x"]')).toBeNull();
    expect(text(bodyRows(table(doc, TOP_CAPTION))[NONE])).toContain(HOSTILE);
  });

  test('un product_id con caracteres de ruta se codifica en el enlace (no escapa de /admin/productos/)', async () => {
    installReportsBackend({ top: () => json(topReport({ items: [topProduct({ product_id: 'a/b?x=1#y' })] })) });
    const { doc } = await get();
    expect(bodyRows(table(doc, TOP_CAPTION))[NONE].querySelector('a')?.getAttribute('href')).toBe(`/admin/productos/${encodeURIComponent('a/b?x=1#y')}`);
  });

  test('con sort=revenue la ruta recibe sort=revenue y el selector lo marca; el orden recibido se respeta', async () => {
    const be = installReportsBackend({ top: () => json(topReport({ sort: 'revenue', items })) });
    const { doc } = await get('?sort=revenue');
    expect(be.on(TOP_PATH)[NONE].params.sort).toBe('revenue');
    expect(selected(select(doc, 'sort'))).toBe('revenue');
  });

  test('sin ventas: el top vacío no rompe y no pinta filas', async () => {
    installReportsBackend({ top: () => json(topReport({ items: [] })) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(bodyRows(table(doc, TOP_CAPTION))).toHaveLength(NONE);
  });
});

describe('GET /admin/reportes · pedidos por estado', () => {
  test('las 8 filas en el orden recibido, con StatusPill (punto + texto), cifra y total', async () => {
    installReportsBackend({ status: () => json(statusReport({ total: COUNTS_TOTAL, items: statusItems(COUNTS) })) });
    const { doc } = await get();
    const t = mainText(doc);
    const labels = ORDER_STATUS_LIST.map((s) => ORDER_STATUS_LABEL[s]);
    labels.forEach((l) => expect(t, l).toContain(l));
    const positions = labels.map((l) => t.indexOf(l, t.indexOf(STATUS_CAPTION)));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    const pills = [...doc.querySelectorAll('span[data-tone]')].map((s) => text(s));
    labels.forEach((l) => expect(pills, l).toContain(l));
    expect(t).toContain(String(COUNTS_TOTAL));
  });

  test('cada estado enlaza a /admin/pedidos?status=…&created_from=…&created_to=… con el from y el to de la RESPUESTA, y parseOrderQuery lo acepta', async () => {
    installReportsBackend({ status: () => json(statusReport({ from: '2026-11-01', to: '2026-11-28' })) });
    // La consulta del usuario difiere de lo resuelto por el servidor: manda la respuesta.
    const { doc } = await get('?from=2026-10-05&to=2026-10-06');
    const hrefs = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '').filter((h) => h.startsWith('/admin/pedidos?'));
    expect(hrefs).toHaveLength(EIGHT);
    const seen = hrefs.map((h) => {
      const u = new URL(h, ORIGIN);
      expect(u.pathname).toBe('/admin/pedidos');
      expect(u.searchParams.get('created_from')).toBe('2026-11-01');
      expect(u.searchParams.get('created_to')).toBe('2026-11-28');
      const parsed = parseOrderQuery(u.searchParams);
      expect(parsed.invalid, h).toEqual([]);
      expect(parsed.query.created_from).toBe('2026-11-01');
      expect(parsed.query.created_to).toBe('2026-11-28');
      return parsed.query.status;
    });
    expect(seen).toEqual([...ORDER_STATUS_LIST]);
  });

  test('un estado con 0 pedidos sigue listado (siempre 8) y enlaza igual', async () => {
    installReportsBackend({ status: () => json(statusReport({ total: 0, items: statusItems([0, 0, 0, 0, 0, 0, 0, 0]) })) });
    const { doc } = await get();
    expect([...doc.querySelectorAll('a')].filter((a) => (a.getAttribute('href') ?? '').startsWith('/admin/pedidos?'))).toHaveLength(EIGHT);
  });
});

describe('GET /admin/reportes · estado vacío', () => {
  const empty = salesReport({
    totals: { orders: 0, refunded_orders: 0, gross: money(0), refunded: money(0), net: money(0) },
    series: [salesPoint({ period: '2026-11-01' }), salesPoint({ period: '2026-11-02' })],
  });

  test('sin ventas muestra «Sin ventas en el período»; el top vacío y los 8 estados en 0 siguen visibles', async () => {
    installReportsBackend({ sales: () => json(empty), top: () => json(topReport({ items: [] })), status: () => json(statusReport({ total: 0, items: statusItems([0, 0, 0, 0, 0, 0, 0, 0]) })) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(mainText(doc)).toContain('Sin ventas en el período');
    ORDER_STATUS_LIST.forEach((s) => expect(mainText(doc)).toContain(ORDER_STATUS_LABEL[s]));
  });

  test('con ventas el aviso de vacío NO aparece', async () => {
    installReportsBackend();
    const { doc } = await get();
    expect(mainText(doc)).not.toContain('Sin ventas en el período');
  });
});

describe('GET /admin/reportes · menú', () => {
  test('«Reportes» es un enlace a /admin/reportes con aria-current="page" y sin «Pronto»; las otras entradas deshabilitadas conservan «Pronto»', async () => {
    installReportsBackend();
    const { doc } = await get();
    const nav = doc.querySelector('nav[aria-label="Administración"]')!;
    const current = nav.querySelector('a[href="/admin/reportes"]');
    expect(current?.getAttribute('aria-current')).toBe('page');
    expect(text(current)).toContain('Reportes');
    expect(text(current)).not.toContain('Pronto');
    expect(nav.querySelectorAll('[aria-current]')).toHaveLength(ONE);
    const disabled = [...nav.querySelectorAll('[aria-disabled="true"]')];
    expect(disabled).toHaveLength(ADMIN_NAV.filter((e) => !e.enabled).length);
    expect(disabled.map((e) => text(e)).join(' ')).not.toContain('Reportes');
    disabled.forEach((e) => expect(text(e)).toContain('Pronto'));
  });
});

describe('GET /admin/reportes · autorización (401, 403, rol y sesión)', () => {
  test('sin sesión → 302 al ingreso con next, sin tocar la API y sin datos', async () => {
    const be = installReportsBackend();
    const { res, html } = await get('?group=week', { session: null });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?group=week`)}`);
    expect(be.calls).toHaveLength(NONE);
    expect(html).toBe('');
  });

  test('un cliente (rol ≠ admin) recibe «Sin permiso» (403) y NINGUNA llamada a reportes; sin datos en la respuesta', async () => {
    const be = installReportsBackend({ role: 'customer' });
    const { res, html } = await get('?from=2026-11-01');
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
    expect(be.reports()).toHaveLength(NONE);
    expect(html).not.toContain('Valmont Aurora');
    expect(signOut).not.toHaveBeenCalled();
  });

  test.each(['', 'ADMIN', 'superadmin', 'admin '])('rol %j no es admin: 403 y sin reportes', async (role) => {
    const be = installReportsBackend({ role });
    const { res } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.reports()).toHaveLength(NONE);
  });

  test('/identity/me responde 401 → signOut y 302 al ingreso con next', async () => {
    const be = installReportsBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await get('?sort=revenue');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?sort=revenue`)}`);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(be.reports()).toHaveLength(NONE);
  });

  test.each(BLOCKS)('un 401 de la ruta %s → endSession (signOut) y 302 al ingreso: se relanza, no se degrada ni se pinta nada', async (block) => {
    installReportsBackend(handlers(block, () => apiError(ST.UNAUTHORIZED, 'unauthenticated')));
    const { res, html } = await get('?group=month');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?group=month`)}`);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(html).not.toContain('Valmont Aurora');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test.each(BLOCKS)('un 403 de la ruta %s → «Sin permiso» (403) sin datos y sin cerrar la sesión', async (block) => {
    installReportsBackend(handlers(block, () => apiError(ST.FORBIDDEN, 'forbidden')));
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(hoisted.rewrites).toContain('/admin/sin-permiso');
    expect(signOut).not.toHaveBeenCalled();
    expect(html).not.toContain('Valmont Aurora');
  });

  test('/identity/me responde 5xx → «No disponible» (503) sin pedir reportes', async () => {
    const be = installReportsBackend({ me: () => apiError(ST.UNAVAILABLE, 'auth_unavailable') });
    const { res } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(be.reports()).toHaveLength(NONE);
  });
});

describe('GET /admin/reportes · bloques independientes: cada llamada puede fallar sola', () => {
  const KINDS = ['http503', 'http500', 'http404', 'network', 'shape'] as const;
  const MARKERS: Record<Block, (d: Document) => boolean> = {
    sales: (d) => Boolean(table(d, SALES_CAPTION)) || Boolean(chartRoot(d)),
    top: (d) => mainText(d).includes('Valmont Aurora'),
    status: (d) => mainText(d).includes(ORDER_STATUS_LABEL.entregado) && mainText(d).includes(ORDER_STATUS_LABEL.pendiente_pago),
  };

  test.each(BLOCKS.flatMap((b) => KINDS.map((k) => [b, k] as const)))(
    'falla %s (%s): 200, solo ese bloque se degrada con «Reintentar» y los otros dos siguen con datos',
    async (block, kind) => {
      installReportsBackend(handlers(block, failing(kind)));
      const { res, html, doc } = await get('?group=week&sort=revenue');
      expect(res.status).toBe(OK);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
      expect(MARKERS[block](doc), `${block} no debe pintar datos`).toBe(false);
      BLOCKS.filter((b) => b !== block).forEach((b) => expect(MARKERS[b](doc), `${b} debe seguir con datos`).toBe(true));
      expect(retries(doc)).toHaveLength(ONE);
      expect(retries(doc)[NONE].getAttribute('href')).toBe(`${PATH}?group=week&sort=revenue`);
      noLeaks(html);
      expect(signOut).not.toHaveBeenCalled();
    },
  );

  test('fallan las tres: 200, tres «Reintentar», ni una tabla de datos y sin fugas', async () => {
    installReportsBackend({ sales: failing('network'), top: failing('http503'), status: failing('shape') });
    const { res, html, doc } = await get();
    expect(res.status).toBe(OK);
    expect(retries(doc)).toHaveLength(THREE);
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(NONE);
    expect(doc.querySelector('canvas')).toBeNull();
    noLeaks(html);
  });

  test.each(BLOCKS)('un 404 de la ruta %s degrada solo ese bloque (como un 5xx): 200, no se reescribe a /404 y no hay trazas', async (block) => {
    installReportsBackend(handlers(block, () => apiError(ST.NOT_FOUND, 'not_found')));
    const { res, html, doc } = await get();
    expect(res.status).toBe(OK);
    expect(hoisted.rewrites).not.toContain('/404');
    expect(retries(doc)).toHaveLength(ONE);
    expect(MARKERS[block](doc)).toBe(false);
    BLOCKS.filter((b) => b !== block).forEach((b) => expect(MARKERS[b](doc)).toBe(true));
    noLeaks(html);
  });

});

describe('GET /admin/reportes · 422 del backend en los campos', () => {
  const all422 = (field: 'from' | 'to' = 'to') => ({ sales: () => rangeError(field), top: () => rangeError(field), status: () => rangeError(field) });
  const invalidOf = (d: Document, name: string): boolean => input(d, name)?.getAttribute('aria-invalid') === 'true';
  const errorText = (d: Document, name: string): string => {
    const ids = (input(d, name)?.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && !id.endsWith('-hint'));
    return ids.map((id) => text(d.querySelector(`[id="${id}"]`))).join(' ');
  };

  test('loc ["query","to"] → «Hasta» en error (aria-invalid y mensaje asociado en español); «Desde» sin error', async () => {
    installReportsBackend(all422('to'));
    const { res, doc } = await get('?from=2026-11-28&to=2026-11-01');
    expect([OK, ST.UNPROCESSABLE]).toContain(res.status);
    expect(invalidOf(doc, 'to')).toBe(true);
    expect(invalidOf(doc, 'from')).toBe(false);
    expect(errorText(doc, 'to').length).toBeGreaterThan(NONE);
  });

  test('loc ["query","from"]: el aviso de fechas se muestra junto a un campo de fecha y los bloques no pintan datos', async () => {
    installReportsBackend(all422('from'));
    const { res, doc } = await get('?from=2026-11-28&to=2026-11-01');
    expect([OK, ST.UNPROCESSABLE]).toContain(res.status);
    expect(invalidOf(doc, 'from') || invalidOf(doc, 'to')).toBe(true);
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(NONE);
  });

  test('el mensaje de rango del servidor llega como texto en español junto a «Hasta» (366 días e invertido)', async () => {
    await ['El rango máximo es de 366 días.', 'La fecha final debe ser igual o posterior a la inicial.'].reduce(async (prev, msg) => {
      await prev;
      const fail = () => apiError(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['query', 'to'], type: 'value_error', msg }]);
      installReportsBackend({ sales: fail, top: fail, status: fail });
      const { doc } = await get('?from=2025-01-01&to=2026-11-28');
      expect(errorText(doc, 'to')).toContain(msg);
      vi.unstubAllGlobals();
    }, Promise.resolve());
  });

  test('un mensaje desconocido del servidor NO se refleja: se muestra un texto propio genérico', async () => {
    installReportsBackend(all422('to'));
    const { html, doc } = await get('?from=2026-11-28&to=2026-11-01');
    expect(html).not.toContain(BACKEND_MSG);
    expect(errorText(doc, 'to')).not.toContain(BACKEND_MSG);
  });

  test('con el 422 los bloques no pintan datos (ni tablas, ni KPI, ni gráfico, ni reloj del top) y se conservan los valores del formulario', async () => {
    installReportsBackend(all422('to'));
    const { doc } = await get('?from=2026-11-28&to=2026-11-01&group=week&sort=revenue');
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(NONE);
    expect(doc.querySelector('canvas')).toBeNull();
    expect(chartRoot(doc)).toBeNull();
    expect(doc.querySelectorAll('.kpi[data-state="data"]')).toHaveLength(NONE);
    expect(mainText(doc)).not.toContain('Valmont Aurora');
    expect(input(doc, 'from')?.getAttribute('value')).toBe('2026-11-28');
    expect(input(doc, 'to')?.getAttribute('value')).toBe('2026-11-01');
    expect(selected(select(doc, 'group'))).toBe('week');
  });

  test('un 422 con loc ajeno (p. ej. limit) no marca ningún campo del formulario ni revienta', async () => {
    installReportsBackend({ sales: () => apiError(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['query', 'limit'], type: 'less_than_equal', msg: BACKEND_MSG }]) });
    const { res, html } = await get();
    expect(res.status).toBeLessThan(ST.SERVER_ERROR);
    expect(html).not.toContain(BACKEND_MSG);
  });
});

describe('GET /admin/reportes · consultas hostiles (lista blanca)', () => {
  // [descripción, query, texto que NO puede aparecer ni en el HTML ni en lo que se envía al backend]
  const HOSTILE_QUERIES: [string, string, string][] = [
    ['script en from', '?from=<script>alert(1)</script>', 'alert(1)'],
    ['atributo en to', '?to="><img src=x onerror=alert(1)>', 'onerror=alert'],
    ['HTML en group', '?group=<b>x</b>', '<b>x</b>'],
    ['SQL en sort', "?sort=' OR 1=1 --", 'OR 1=1'],
    ['SQL en from', "?from=2026-11-01'; DROP TABLE orders;--", 'DROP TABLE'],
    ['from como arreglo', '?from[]=2026-11-01&from[]=x', 'from[]'],
    ['byte nulo en from', '?from=2026-11-01%00', '%00'],
    ['dígitos de ancho completo', '?to=２０２６-１１-２８', '２０２６'],
    ['group en mayúsculas', '?group=DAY', 'DAY'],
    ['sort en mayúsculas', '?sort=REVENUE', 'REVENUE'],
    ['limit descomunal', '?limit=1000000', '1000000'],
    ['paginación ajena', '?page_size=9999&page=-1', '9999'],
    ['identidad en la URL', `?user_id=${USER_ID}&role=admin&customer_id=${USER_ID}`, 'customer_id'],
    ['from larguísimo', `?from=${'a'.repeat(LONG_FROM)}`, 'aaaaaaaaaaaaaaaaaaaa'],
    ['claves de prototipo', '?__proto__=x&constructor=y&toString=z', '__proto__'],
    ['inyección de cabecera en group', '?group=week%0d%0aSet-Cookie:x=1', 'Set-Cookie'],
    ['byte nulo en sort', '?sort=units%00', '%00'],
    ['esquema javascript:', '?from=javascript:alert(1)', 'javascript:alert'],
    ['plantilla', '?to=${7*7}{{7*7}}', '{{7*7}}'],
    ['status ajeno de pedidos', '?status=pagado&created_from=2026-11-01&q=ZetaQux', 'ZetaQux'],
    ['unicode de control', '?group=day%E2%80%AEweek', '%E2%80%AE'],
  ];
  const HOSTILE_COUNT = 17;

  test('hay al menos 17 consultas hostiles en la lista', () => {
    expect(HOSTILE_QUERIES.length).toBeGreaterThanOrEqual(HOSTILE_COUNT);
  });

  test.each(HOSTILE_QUERIES)('%s: 200, solo claves de la lista blanca hacia el backend y nada reflejado en el HTML', async (_name, query, needle) => {
    const be = installReportsBackend();
    const { res, html, doc } = await get(query);
    expect(res.status).toBe(OK);
    be.reports().forEach((c) => {
      const keys = Object.keys(c.params);
      expect(keys.filter((k) => !ALLOWED_KEYS[c.url.pathname].includes(k)), `${c.url.pathname} ${c.url.search}`).toEqual([]);
      expect(c.url.search, c.url.pathname).not.toContain(needle);
      if (c.params.from !== undefined) expect(c.params.from).toMatch(ISO_DAY);
      if (c.params.to !== undefined) expect(c.params.to).toMatch(ISO_DAY);
      if (c.params.group !== undefined) expect(['day', 'week', 'month']).toContain(c.params.group);
      if (c.params.sort !== undefined) expect(['units', 'revenue']).toContain(c.params.sort);
    });
    expect(html).not.toContain(needle);
    expect(doc.querySelectorAll('[aria-invalid="true"]')).toHaveLength(NONE);
    noLeaks(html);
  });

  test('un valor válido repetido con otro hostil toma solo el primero (group=day&group=<script>)', async () => {
    const be = installReportsBackend();
    const { res, html } = await get('?group=day&group=<script>x</script>');
    expect(res.status).toBe(OK);
    expect(be.on(SALES_PATH)[NONE].params.group).toBe('day');
    expect(html).not.toContain('<script>x</script>');
  });

  test('el enlace «Reintentar» solo repite claves de la lista blanca y válidas (no se refleja lo hostil)', async () => {
    installReportsBackend({ top: failing('http503') });
    const { doc } = await get('?group=week&from=2026-11-01&from=zzz&evil=<script>&sort=%00');
    const href = retries(doc)[NONE]?.getAttribute('href') ?? '';
    expect(href.startsWith(PATH)).toBe(true);
    expect(href).not.toContain('evil');
    expect(href).not.toContain('<script>');
    expect(href).not.toContain('%00');
  });
});

describe('GET /admin/reportes · respuesta del servidor con forma inesperada', () => {
  test.each([
    ['null', () => json(null)],
    ['una lista', () => json([])],
    ['importe negativo', () => json(salesReport({ totals: { orders: ONE, refunded_orders: 0, gross: money(NEGATIVE), refunded: money(0), net: money(NEGATIVE) } }))],
    ['moneda ajena', () => json(salesReport({ totals: { orders: ONE, refunded_orders: 0, gross: money(SMALL, 'USD'), refunded: money(0), net: money(SMALL) } }))],
    ['texto plano', () => new Response('<html>boom</html>', { status: 200, headers: { 'content-type': 'text/html' } })],
  ])('ventas devuelve %s: solo ese bloque degrada, 200 y sin fugas', async (_name, bad) => {
    installReportsBackend({ sales: bad });
    const { res, html, doc } = await get();
    expect(res.status).toBe(OK);
    expect(retries(doc)).toHaveLength(ONE);
    expect(mainText(doc)).toContain('Valmont Aurora');
    expect(html).not.toContain('boom');
    noLeaks(html);
  });

  test('orders-by-status con 7 estados (falta uno) degrada solo ese bloque', async () => {
    installReportsBackend({ status: () => json(statusReport({ items: statusItems().slice(NONE, SEVEN_ITEMS) })) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(retries(doc)).toHaveLength(ONE);
    expect(table(doc, SALES_CAPTION)).toBeDefined();
  });
});
