import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Panel from '../../src/pages/admin/index.astro';
import NotFound from '../../src/pages/404.astro';
import Unavailable from '../../src/pages/admin/no-disponible.astro';
import { formatMoney } from '../../src/lib/format';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION } from '../helpers/t129';
import {
  BACKEND_MSG, DASHBOARD_PATH, KPI_LABELS, LOW_ROWS, PREPARE_ROWS, SALES, TOTALS, apiError, dashboardBody, errorKpis, installPanelBackend, kpi, kpiHint, kpiState, kpiValue,
  money, ordersToPrepare,
} from '../helpers/t145';
import { text } from '../helpers/ui';

// T-168 · GET /admin con la quinta llamada (reportes) y un `fetch` falso. Mismo montaje que t145-admin-panel-page.test.ts:
// la guardia del middleware no corre aquí (rewrite simulado); la lógica de requireAdmin y adminErrorResponse es la real.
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
const UNPROCESSABLE = 422;
const ONE = 1;
const OK = ST.OK;
const FOUND = ST.FOUND;
const FORBIDDEN = ST.FORBIDDEN;
const UNAVAILABLE = ST.UNAVAILABLE;
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER, 'invalid_response'];
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const DATA_LABELS = [KPI_LABELS.toPrepare, KPI_LABELS.pendingPayment, KPI_LABELS.lowStock];
const PLAIN_NET = 'S/ 24,680';
const NET_CENTS = 2_468_050;
const SCRIPT_HOSTILE = '<script>window.__pwn168=1</script>';
const REAL_PERIOD = { from: '2026-01-02', to: '2026-01-31' };

let signOut: ReturnType<typeof vi.fn>;
type Init = { session?: unknown; cookie?: string; query?: string };

async function get(init: Init = {}) {
  const request = new Request(`${ORIGIN}/admin${init.query ?? ''}`, { headers: { cookie: init.cookie ?? COOKIE_HEADER } });
  const session = 'session' in init ? init.session : SESSION;
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  container.insertPageRoute('/admin/no-disponible', Unavailable);
  const res = await container.renderToResponse(Panel, { request, locals: { session, supabase: { auth: { signOut } } } as never, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

const plain = (s: string): string => s.replaceAll(' ', ' ');
const fail = (status: number) => () => apiError(status, 'internal_error');
const throwNetwork = (): never => {
  throw new TypeError('fetch failed');
};
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const tables = (d: Document, caption: string): Element[] => {
  const t = [...d.querySelectorAll('table')].find((x) => text(x.querySelector('caption')).toLowerCase().includes(caption));
  return t ? [...t.querySelectorAll('tbody tr')] : [];
};
/** El resto del panel sigue pintado: los tres KPI de listados, las dos tablas y el h1. */
function expectRestOfPanel(doc: Document): void {
  expect(text(doc.querySelector('h1'))).toBe('Panel');
  DATA_LABELS.forEach((l) => expect(kpiState(doc, l), l).toBe('data'));
  expect(kpiValue(doc, KPI_LABELS.toPrepare)).toBe(String(TOTALS.toPrepare));
  expect(tables(doc, 'por preparar')).toHaveLength(PREPARE_ROWS);
  expect(tables(doc, 'stock')).toHaveLength(LOW_ROWS);
}

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
  hoisted.rewrites.length = NONE;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin · KPI «Ventas del período» con datos (T-168, D-R5)', () => {
  test('200: el KPI está en data y muestra formatMoney(totals.net) del servidor', async () => {
    installPanelBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(kpiState(doc, KPI_LABELS.sales)).toBe('data');
    expect(kpiValue(doc, KPI_LABELS.sales)).toBe(plain(formatMoney(SALES.net)));
    expect(kpiValue(doc, KPI_LABELS.sales)).toBe(PLAIN_NET);
    expectRestOfPanel(doc);
  });

  test('gross y refunded incoherentes: la página muestra el net TAL CUAL (sin gross − refunded) y no pinta ni bruto ni reembolsado', async () => {
    installPanelBackend();
    const { html, doc } = await get();
    const wrong = money(SALES.gross.amount - SALES.refunded.amount);
    expect(wrong.amount).not.toBe(SALES.net.amount);
    const body = plain(text(doc.body));
    expect(body).toContain(PLAIN_NET);
    [SALES.gross, SALES.refunded, wrong].forEach((m) => expect(body, formatMoney(m)).not.toContain(plain(formatMoney(m))));
    [String(SALES.gross.amount), String(SALES.refunded.amount)].forEach((n) => expect(html, n).not.toContain(n));
  });

  test('un neto con céntimos se muestra con formatMoney', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ sales: { net: money(NET_CENTS) } }) });
    const { doc } = await get();
    expect(kpiValue(doc, KPI_LABELS.sales)).toBe('S/ 24,680.50');
  });

  test('neto 0 es un dato, no «No disponible»', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ sales: { orders: NONE, net: money(NONE) } }) });
    const { doc } = await get();
    expect(kpiState(doc, KPI_LABELS.sales)).toBe('data');
    expect(kpiValue(doc, KPI_LABELS.sales)).toBe('S/ 0');
  });

  test('H-B1: ya no hay «Sin contrato» ni KPI pending en el HTML', async () => {
    installPanelBackend();
    const { html, doc } = await get();
    expect(html).not.toContain('Sin contrato');
    expect(doc.querySelectorAll('.kpi[data-state="pending"]')).toHaveLength(NONE);
  });

  test('el KPI enlaza a /admin/reportes y la pista indica los 30 días', async () => {
    installPanelBackend();
    const { doc } = await get();
    const card = kpi(doc, KPI_LABELS.sales);
    expect(card?.tagName.toLowerCase()).toBe('a');
    expect(card?.getAttribute('href')).toBe('/admin/reportes');
    expect(kpiHint(doc, KPI_LABELS.sales).toLowerCase()).toContain('30 días');
  });

  test('from/to del servidor con marcado hostil no inyectan nada', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ sales: { from: SCRIPT_HOSTILE, to: SCRIPT_HOSTILE } }) });
    const { res, html } = await get();
    expect(res.status).toBe(OK);
    expect(html).not.toContain(SCRIPT_HOSTILE);
    expect(html).not.toContain('window.__pwn168');
  });

  test('el período lo fija el servidor: un from/to distinto no cambia la cifra ni se calcula nada', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ sales: REAL_PERIOD }) });
    const { doc } = await get();
    expect(kpiValue(doc, KPI_LABELS.sales)).toBe(PLAIN_NET);
  });
});

describe('GET /admin · el KPI de ventas viaja en la misma y única petición (T-141)', () => {
  test('el resumen trae las ventas: UNA petición de datos a /reports/dashboard, sin from ni to, con el Bearer de la sesión', async () => {
    const be = installPanelBackend();
    await get();
    const [call, ...extra] = be.data();
    expect(extra).toHaveLength(NONE);
    expect(call.url.pathname).toBe(DASHBOARD_PATH);
    expect(call.method).toBe('GET');
    expect(call.body).toBeNull();
    expect(call.auth).toBe(`Bearer ${BEARER}`);
    expect(call.params).toEqual({});
  });

  test('ya no hay petición a /reports/sales ni a los listados', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.calls.filter((c) => c.url.pathname.endsWith('/reports/sales'))).toEqual([]);
    expect(be.others()).toHaveLength(NONE);
  });

  test('los parámetros de la URL del panel (?from, ?to, ?group) no viajan al backend', async () => {
    const be = installPanelBackend();
    await get({ query: '?from=2020-01-01&to=2020-12-31&group=day&limit=999&user_id=x' });
    expect(be.data()).toHaveLength(ONE);
    expect(be.data()[NONE].params).toEqual({});
  });

  test('total de llamadas: /identity/me y 1 de datos; nada más; todas GET con Bearer', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.calls).toHaveLength(ONE + ONE);
    expect(be.calls.every((c) => c.method === 'GET' && c.auth === `Bearer ${BEARER}`)).toBe(true);
  });

  test('«identity/me» va antes que los datos (no se piden datos sin un administrador verificado)', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.calls[NONE].url.pathname).toBe('/api/v1/identity/me');
  });

  test.each([
    ['cliente', 'customer'],
    ['rol desconocido', 'superadmin'],
  ])('%s: ni se piden datos ni se pinta ninguna cifra de ventas', async (_n, role) => {
    const be = installPanelBackend({ role });
    const { html } = await get();
    expect(be.data()).toHaveLength(NONE);
    expect(html).not.toContain(PLAIN_NET);
  });

  test('sin sesión: 302 al ingreso y ninguna llamada', async () => {
    const be = installPanelBackend();
    const { res } = await get({ session: null });
    expect(res.status).toBe(FOUND);
    expect(be.calls).toHaveLength(NONE);
  });
});

describe('GET /admin · todo o nada: las ventas no degradan aparte, el panel entero pasa a «No disponible»', () => {
  const failures = [
    ...SERVER_ERRORS.map((s) => [`HTTP ${s}`, fail(s)] as const),
    ['HTTP 422', fail(UNPROCESSABLE)] as const,
    ['red caída', throwNetwork] as const,
  ];

  test.each(failures)('%s: 503 «No disponible» sin ninguna cifra (ni KPI de ventas a medias ni «Sin contrato»)', async (_k, reply) => {
    installPanelBackend({ dashboard: reply });
    const { res, html, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(html).toContain('No pudimos conectar con el servidor.');
    expect(doc.querySelectorAll('.kpi')).toHaveLength(NONE);
    expect(errorKpis(doc)).toHaveLength(NONE);
    expect(html).not.toContain(PLAIN_NET);
    expect(html).not.toContain('Sin contrato');
    noLeaks(html);
  });

  const withSales = (over: Record<string, unknown>) => () => ({ ...dashboardBody(), sales: { ...(dashboardBody().sales as object), ...over } });
  const shapes: [string, () => unknown][] = [
    ['null', () => null],
    ['un objeto vacío', () => ({})],
    ['sin sales', () => ({ ...dashboardBody(), sales: undefined })],
    ['net negativo', withSales({ net: money(-ONE) })],
    ['net como texto', withSales({ net: '24680' })],
    ['net en otra moneda', withSales({ net: { amount: SALES.net.amount, currency: 'USD' } })],
    ['orders negativo', withSales({ orders: -ONE })],
  ];
  test.each(shapes)('200 con forma inesperada (%s): invalid_response → «No disponible», sin 500 ni filtraciones', async (_k, body) => {
    installPanelBackend({ dashboard: body });
    const { res, html, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(doc.querySelectorAll('.kpi')).toHaveLength(NONE);
    ['NaN', 'undefined', '[object'].forEach((g) => expect(html, g).not.toContain(g));
    noLeaks(html);
  });

  test('un 200 con HTML (no JSON) → «No disponible»', async () => {
    installPanelBackend({ dashboard: () => new Response('<html>oops</html>', { status: OK, headers: { 'content-type': 'text/html' } }) });
    const { res, html } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(html).not.toContain('oops');
  });

  test('el mensaje del backend nunca se muestra y la consola queda limpia', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installPanelBackend({ dashboard: fail(ST.SERVER_ERROR) });
    const { html } = await get();
    expect(html).not.toContain(BACKEND_MSG);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET /admin · 401 y 403 del resumen se tratan como en el resto del panel', () => {
  test('401: signOut y 302 a /ingresar?next=%2Fadmin, no-store, sin cifras', async () => {
    installPanelBackend({ dashboard: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, html } = await get();
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe('/ingresar?next=%2Fadmin');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(html).not.toContain(PLAIN_NET);
    expect(html).not.toContain(String(TOTALS.toPrepare));
  });

  test('403: «Sin permiso» (no se degrada a «No disponible»), sin cifras de ventas ni pedidos', async () => {
    installPanelBackend({ dashboard: () => apiError(FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(hoisted.rewrites).toContain('/admin/sin-permiso');
    expect(html).not.toContain(PLAIN_NET);
    ordersToPrepare().forEach((o) => expect(html).not.toContain(o.number));
  });
});

describe('GET /admin · privacidad', () => {
  test('el HTML no contiene el Bearer, la cookie ni la zona horaria del reporte', async () => {
    installPanelBackend();
    const { html } = await get();
    expect(html).not.toContain(BEARER);
    expect(html).not.toContain('base64-QUJD');
    expect(html).not.toContain('America/Lima');
  });
});
