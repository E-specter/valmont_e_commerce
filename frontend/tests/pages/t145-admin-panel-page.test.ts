import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Panel from '../../src/pages/admin/index.astro';
import NotFound from '../../src/pages/404.astro';
import Unavailable from '../../src/pages/admin/no-disponible.astro';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { formatDateTimeNumeric, formatMoney } from '../../src/lib/format';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION, USER_ID, json } from '../helpers/t129';
import { HOSTILE, OTHER_USER } from '../helpers/t084';
import {
  BACKEND_MSG, DASHBOARD_PATH, KPI_LABELS, LOW_ROWS, OLD_ROUTES, PREPARE_ROWS, TOTALS, apiError, dashboardBody, emptyDashboard, errorKpis, installPanelBackend, kpiState, kpiValue,
  lowStockItems, ordersToPrepare,
} from '../helpers/t145';
import { text } from '../helpers/ui';

// T-145 · ruta GET /admin (panel) con la Container API y un `fetch` falso como backend de identity, orders e inventory.
// La guardia del middleware (T-126) y el rewrite real no corren aquí: `rewrite` devuelve una respuesta con el estado de la página destino
// (la lógica de requireAdmin y adminErrorResponse es la real). De extremo a extremo se prueba en el E2E.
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
const OK = ST.OK;
const FOUND = ST.FOUND;
const FORBIDDEN = ST.FORBIDDEN;
const UNAVAILABLE = ST.UNAVAILABLE;
const UNPROCESSABLE = 422;
const HALF = 1.5;
const PATH = '/admin';
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const DATA_LABELS = [KPI_LABELS.toPrepare, KPI_LABELS.pendingPayment, KPI_LABELS.lowStock];
const GARBAGE = ['NaN', 'undefined', '[object'];

let signOut: ReturnType<typeof vi.fn>;
type Init = { session?: unknown; cookie?: string; query?: string };

async function get(init: Init = {}) {
  const request = new Request(`${ORIGIN}${PATH}${init.query ?? ''}`, { headers: { cookie: init.cookie ?? COOKIE_HEADER } });
  const session = 'session' in init ? init.session : SESSION;
  const supabase = { auth: { signOut } };
  const container = await AstroContainer.create();
  // El `Astro.rewrite` de la propia página (todo o nada) se resuelve contra la página real de «No disponible».
  container.insertPageRoute('/404', NotFound);
  container.insertPageRoute('/admin/no-disponible', Unavailable);
  const res = await container.renderToResponse(Panel, { request, locals: { session, supabase } as never, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

const rows = (d: Document, caption: string): Element[] => {
  const table = [...d.querySelectorAll('table')].find((t) => text(t.querySelector('caption')).toLowerCase().includes(caption.toLowerCase()));
  return table ? [...table.querySelectorAll('tbody tr')] : [];
};
const orderRows = (d: Document): Element[] => rows(d, 'por preparar');
const stockRows = (d: Document): Element[] => rows(d, 'stock');
const links = (d: ParentNode): HTMLAnchorElement[] => [...d.querySelectorAll('a')] as HTMLAnchorElement[];
const path = (a: Element | undefined | null): string => new URL(a?.getAttribute('href') ?? '', 'http://x.test').pathname;
const retries = (d: ParentNode): Element[] => [...d.querySelectorAll('a, button')].filter((el) => text(el).toLowerCase().includes('reintentar'));
const MSG_UNAVAILABLE = 'No pudimos conectar con el servidor.';
/** El panel quedó en «No disponible» (503) con «Reintentar» a /admin, y sin ningún dato del panel. */
const expectUnavailable = (r: { res: Response; html: string; doc: Document }): void => {
  expect(r.res.status).toBe(UNAVAILABLE);
  expect(r.res.headers.get('cache-control')).toBe(NO_STORE);
  expect(r.html).toContain(MSG_UNAVAILABLE);
  expect(retries(r.doc).map((a) => path(a))).toEqual(['/admin']);
  expect(r.doc.querySelectorAll('.kpi')).toHaveLength(NONE);
  expect(r.doc.querySelectorAll('table')).toHaveLength(NONE);
};
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const noGarbage = (html: string): void => GARBAGE.forEach((g) => expect(html, g).not.toContain(g));
const throwNetwork = (): never => {
  throw new TypeError('fetch failed');
};
const fail = (status: number) => () => apiError(status, 'internal_error');

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
  hoisted.rewrites.length = NONE;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin · con la API sana', () => {
  test('200: único h1 «Panel», noindex y respuesta privada (no-store)', async () => {
    installPanelBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Panel');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('los KPI muestran el `total` de cada listado y «Ventas del período» ya no está pending: es un dato (T-168)', async () => {
    installPanelBackend();
    const { doc } = await get();
    expect(kpiValue(doc, KPI_LABELS.toPrepare)).toBe(String(TOTALS.toPrepare));
    expect(kpiValue(doc, KPI_LABELS.pendingPayment)).toBe(String(TOTALS.pendingPayment));
    expect(kpiValue(doc, KPI_LABELS.lowStock)).toBe(String(TOTALS.lowStock));
    expect(kpiState(doc, KPI_LABELS.sales)).toBe('data');
    expect(text(doc.body)).not.toContain('Sin contrato');
    expect(errorKpis(doc)).toHaveLength(NONE);
  });

  test('la alerta dice «N productos agotados» con el total real', async () => {
    installPanelBackend();
    const { doc } = await get();
    expect(text(doc.body)).toContain(`${TOTALS.outOfStock} productos agotados`);
  });

  // Decisión del Leader: «N productos con stock bajo» es válido; se exige el número y «con stock bajo» en la misma alerta.
  test('la alerta de stock bajo lleva el total real y «con stock bajo»', async () => {
    installPanelBackend();
    const { doc } = await get();
    const alert = [...doc.querySelectorAll('li')].find((li) => text(li).includes('con stock bajo'));
    expect(alert, 'falta la alerta de stock bajo').toBeDefined();
    expect(text(alert).startsWith(String(TOTALS.lowStock))).toBe(true);
  });

  test('«Pedidos por preparar»: las 5 filas recibidas, en el orden recibido, con enlace al detalle del pedido', async () => {
    installPanelBackend();
    const { doc } = await get();
    const expected = ordersToPrepare();
    const r = orderRows(doc);
    expect(r).toHaveLength(PREPARE_ROWS);
    r.forEach((row, i) => {
      expect(text(row.querySelector('a'))).toBe(expected[i].number);
      expect(path(row.querySelector('a'))).toBe(`/admin/pedidos/${expected[i].id}`);
    });
  });

  test('cada fila: destinatario, total con formatMoney y fecha con formatDateTimeNumeric (nada se calcula en el cliente)', async () => {
    installPanelBackend();
    const { doc } = await get();
    const first = ordersToPrepare()[NONE];
    const row = text(orderRows(doc)[NONE]);
    const expectedTotal = formatMoney(first.total).replaceAll(' ', ' ');
    expect(row).toContain(first.recipient_name);
    expect(row).toContain(expectedTotal);
    expect(row).toContain(formatDateTimeNumeric(first.created_at));
  });

  test('«Ver todos» lleva a /admin/pedidos?status=pagado', async () => {
    installPanelBackend();
    const { doc } = await get();
    expect(links(doc).find((a) => text(a).startsWith('Ver todos'))?.getAttribute('href')).toBe('/admin/pedidos?status=pagado');
  });

  test('mini tabla «Stock bajo»: las 4 filas en el orden recibido, con nombre, disponibles y enlace al detalle de inventario (T-215)', async () => {
    installPanelBackend();
    const { doc } = await get();
    const expected = lowStockItems();
    const r = stockRows(doc);
    expect(r).toHaveLength(LOW_ROWS);
    r.forEach((row, i) => {
      expect(text(row)).toContain(expected[i].name);
      expect(text(row)).toContain(String(expected[i].available));
      expect(path(row.querySelector('a'))).toBe(`/admin/inventario/${expected[i].product_id}`);
    });
  });

  test('«Panel» del menú es un enlace a /admin con aria-current="page"; las demás entradas no lo llevan', async () => {
    installPanelBackend();
    const { doc } = await get();
    const nav = doc.querySelector('nav[aria-label="Administración"]');
    const current = [...(nav?.querySelectorAll('[aria-current]') ?? [])];
    expect(current).toHaveLength(ONE);
    expect(current[NONE].getAttribute('aria-current')).toBe('page');
    expect(current[NONE].getAttribute('href')).toBe('/admin');
    expect(text(current[NONE])).toContain('Panel');
    expect(nav?.querySelectorAll('[aria-disabled="true"]')).toHaveLength(ADMIN_NAV.filter((e) => !e.enabled).length);
  });

  test('un solo <main id="contenido"> y la navegación de administración', async () => {
    installPanelBackend();
    const { doc } = await get();
    expect(doc.querySelectorAll('main')).toHaveLength(ONE);
    expect(doc.querySelector('main#contenido')).not.toBeNull();
    expect(doc.querySelectorAll('nav[aria-label="Administración"]')).toHaveLength(ONE);
  });

  test('el total no sale de contar filas: 137 con 5 filas muestra 137', async () => {
    installPanelBackend();
    const { doc } = await get();
    expect(orderRows(doc)).toHaveLength(PREPARE_ROWS);
    expect(kpiValue(doc, KPI_LABELS.toPrepare)).not.toBe(String(PREPARE_ROWS));
  });
});

describe('GET /admin · las llamadas al backend (T-141: una sola petición de datos, CA-REPORTS-D5)', () => {
  test('pide /identity/me y UNA sola petición de datos: GET /reports/dashboard sin cuerpo ni parámetros, con el Bearer de la sesión', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.me()).toHaveLength(ONE);
    expect(be.data()).toHaveLength(ONE);
    expect(be.calls).toHaveLength(ONE + ONE);
    const [call] = be.data();
    expect(call.url.pathname).toBe(DASHBOARD_PATH);
    expect(call.params).toEqual({});
    expect(call.body).toBeNull();
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(be.others()).toHaveLength(NONE);
  });

  test('ninguna de las cinco llamadas antiguas: ni pedidos, ni stock, ni ventas', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.calls.filter((c) => OLD_ROUTES.includes(c.url.pathname as never))).toEqual([]);
    expect(be.calls.filter((c) => c.url.pathname.includes('/orders/') || c.url.pathname.includes('/inventory/') || c.url.pathname.endsWith('/reports/sales'))).toEqual([]);
  });

  test('«identity/me» se resuelve antes de pedir datos (los datos no se piden sin un administrador verificado)', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.calls[NONE].url.pathname).toBe('/api/v1/identity/me');
    expect(be.calls[ONE].url.pathname).toBe(DASHBOARD_PATH);
  });

  test('los parámetros de la URL no viajan al backend ni cambian la consulta (?status, ?page, ?user_id, ?role, ?from, ?to)', async () => {
    const be = installPanelBackend();
    await get({ query: `?status=cancelado&page=3&user_id=${OTHER_USER}&role=admin&page_size=500&q=x&from=2020-01-01&to=2020-12-31` });
    expect(be.data()).toHaveLength(ONE);
    expect(be.data()[NONE].params).toEqual({});
  });

  test('solo lectura: ninguna llamada distinta de GET y ningún cuerpo', async () => {
    const be = installPanelBackend();
    await get();
    expect(be.calls.every((c) => c.method === 'GET' && c.body === null)).toBe(true);
  });
});

describe('GET /admin · vacíos', () => {
  test('sin pedidos pagados: «Nada por preparar» y KPI 0 (un dato, no un error)', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ to_prepare: NONE, orders_to_prepare: [] }) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(text(doc.body)).toContain('Nada por preparar');
    expect(kpiValue(doc, KPI_LABELS.toPrepare)).toBe('0');
    expect(kpiState(doc, KPI_LABELS.toPrepare)).toBe('data');
    expect(orderRows(doc)).toHaveLength(NONE);
  });

  test('sin stock bajo: «Sin productos con stock bajo», KPI 0 y sin alerta «con stock bajo»', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ low_stock: NONE, low_stock_items: [] }) });
    const { doc } = await get();
    expect(text(doc.body)).toContain('Sin productos con stock bajo');
    expect(kpiValue(doc, KPI_LABELS.lowStock)).toBe('0');
    expect(text(doc.body)).not.toContain('0 con stock bajo');
    expect(text(doc.body)).not.toContain('0 productos con stock bajo');
  });

  test('sin agotados: no hay alerta de agotados', async () => {
    installPanelBackend({ dashboard: () => dashboardBody({ out_of_stock: NONE }) });
    const { doc } = await get();
    expect(text(doc.body).toLowerCase()).not.toContain('productos agotados');
  });

  test('todo vacío: 200, KPI en 0, ambos estados vacíos, ninguna alerta ni «Reintentar»', async () => {
    installPanelBackend({ dashboard: emptyDashboard });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    DATA_LABELS.forEach((l) => expect(kpiValue(doc, l), l).toBe('0'));
    expect(kpiState(doc, KPI_LABELS.sales)).toBe('data');
    expect(text(doc.body)).toContain('Nada por preparar');
    expect(text(doc.body)).toContain('Sin productos con stock bajo');
    expect(retries(doc)).toHaveLength(NONE);
    expect(hoisted.rewrites).toEqual([]);
  });
});

describe('GET /admin · todo o nada (REPORTS-D3): un fallo de la llamada única es «No disponible», nunca un panel parcial', () => {
  const failures = [
    ...SERVER_ERRORS.map((status) => [`HTTP ${status}`, fail(status)] as const),
    ['HTTP 422', fail(UNPROCESSABLE)] as const,
    ['red caída', throwNetwork] as const,
    ['503 db_unavailable', () => apiError(UNAVAILABLE, 'db_unavailable')] as const,
  ];

  test.each(failures)('%s: «No disponible» (503) con «Reintentar», sin cifras, tablas ni KPI, y sin trazas', async (_kind, reply) => {
    installPanelBackend({ dashboard: reply });
    const r = await get();
    expectUnavailable(r);
    noLeaks(r.html);
    noGarbage(r.html);
  });

  test('un fallo no pinta nada del panel: ni los KPI, ni los pedidos, ni el stock', async () => {
    installPanelBackend({ dashboard: fail(ST.SERVER_ERROR) });
    const { html } = await get();
    [String(TOTALS.toPrepare), 'Por preparar', 'Pedidos por preparar', 'Stock bajo', 'Ventas del período'].forEach((w) => expect(html, w).not.toContain(w));
    ordersToPrepare().forEach((o) => expect(html).not.toContain(o.number));
  });

  test('el mensaje del backend nunca se muestra', async () => {
    installPanelBackend({ dashboard: fail(ST.SERVER_ERROR) });
    const { html } = await get();
    expect(html).not.toContain(BACKEND_MSG);
  });

  test('un 5xx no se convierte en un 500 mudo ni en un 200 con tarjetas de error', async () => {
    installPanelBackend({ dashboard: fail(ST.SERVER_ERROR) });
    const { res, doc } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(errorKpis(doc)).toHaveLength(NONE);
    expect(hoisted.rewrites).toEqual([]); // ni 401 ni 403: no pasó por adminErrorResponse
  });

  test('un cuerpo que no es JSON (200 con HTML) cuenta como fallo: «No disponible»', async () => {
    installPanelBackend({ dashboard: () => new Response('<html>oops</html>', { status: OK, headers: { 'content-type': 'text/html' } }) });
    const r = await get();
    expectUnavailable(r);
    expect(r.html).not.toContain('oops');
  });

  test('la consola del servidor queda limpia aun con fallos', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installPanelBackend({ dashboard: fail(ST.SERVER_ERROR) });
    await get();
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET /admin · 200 con forma inesperada (invalid_response): «No disponible», nunca un 500 ni un panel a medias', () => {
  const dropped = (key: string) => () => {
    const b = dashboardBody();
    delete b[key];
    return b;
  };
  const salesWith = (over: Record<string, unknown>) => () => ({ ...dashboardBody(), sales: { ...(dashboardBody().sales as object), ...over } });
  const shapes: [string, () => unknown][] = [
    ['null', () => null],
    ['un objeto vacío', () => ({})],
    ['un arreglo', () => []],
    ['un texto', () => 'texto'],
    ['to_prepare como texto', () => dashboardBody({ to_prepare: '7' })],
    ['pending_payment negativo', () => dashboardBody({ pending_payment: -ONE })],
    ['low_stock decimal', () => dashboardBody({ low_stock: HALF })],
    ['sin out_of_stock', dropped('out_of_stock')],
    ['sin sales', dropped('sales')],
    ['orders_to_prepare que no es un arreglo', () => dashboardBody({ orders_to_prepare: { 0: 'x' } })],
    ['filas de pedido con campos faltantes o null', () => dashboardBody({ orders_to_prepare: [null, {}, { id: 'x' }] })],
    ['una fila de pedido inválida entre válidas', () => dashboardBody({ orders_to_prepare: [...ordersToPrepare(), {}] })],
    ['low_stock_items con filas inválidas', () => dashboardBody({ low_stock_items: [null, {}, { product_id: 'x' }] })],
    ['neto con otra moneda', salesWith({ net: { amount: ONE, currency: 'USD' } })],
    ['neto negativo', salesWith({ net: { amount: -ONE, currency: 'PEN' } })],
  ];

  test.each(shapes)('%s: «No disponible» (503) y nada del panel', async (_name, body) => {
    installPanelBackend({ dashboard: body });
    const r = await get();
    expectUnavailable(r);
    noGarbage(r.html);
    noLeaks(r.html);
    expect(r.html).not.toContain('invalid_response');
  });
});

describe('GET /admin · autorización (sesión, rol, 401 y 403)', () => {
  test('sin sesión (locals.session = null): 302 a /ingresar?next=%2Fadmin, no-store y ninguna llamada a la API', async () => {
    const be = installPanelBackend();
    const { res } = await get({ session: null });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe('/ingresar?next=%2Fadmin');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(['customer', '', 'ADMIN', 'superadmin', null, ONE])('perfil con role %j → «Sin permiso» (403 o 503 de seguridad), sin datos y sin pedir listados', async (role) => {
    const be = installPanelBackend({ role });
    const { res, html } = await get();
    expect([FORBIDDEN, UNAVAILABLE]).toContain(res.status);
    expect(be.data()).toHaveLength(NONE);
    expect(html).not.toContain(String(TOTALS.toPrepare));
    ordersToPrepare().forEach((o) => expect(html).not.toContain(o.number));
  });

  test('un cliente recibe exactamente 403 (rewrite a /admin/sin-permiso)', async () => {
    const be = installPanelBackend({ role: 'customer' });
    const { res } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
    expect(be.me()).toHaveLength(ONE);
    expect(be.data()).toHaveLength(NONE);
  });

  test('/identity/me responde 403 → «Sin permiso» (403) sin pedir los listados', async () => {
    const be = installPanelBackend({ me: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(be.data()).toHaveLength(NONE);
  });

  test('/identity/me responde 401 → cierra la sesión local (signOut) y 302 al ingreso con next', async () => {
    const be = installPanelBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await get();
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe('/ingresar?next=%2Fadmin');
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(be.data()).toHaveLength(NONE);
  });

  test.each([ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE])('/identity/me responde %i → 503 «No disponible» sin datos', async (status) => {
    const be = installPanelBackend({ me: () => apiError(status, 'internal_error') });
    const { res } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(be.data()).toHaveLength(NONE);
  });

  test('/identity/me con un 200 de forma inesperada (null) → 503, nunca un acceso ni un 500', async () => {
    const be = installPanelBackend({ me: () => json(null) });
    const { res } = await get();
    expect(res.status).toBe(UNAVAILABLE);
    expect(be.data()).toHaveLength(NONE);
  });

  test('el resumen responde 401 → endSession (signOut) y 302 al ingreso con next; sin datos en la respuesta', async () => {
    installPanelBackend({ dashboard: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, html } = await get();
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe('/ingresar?next=%2Fadmin');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(html).not.toContain(String(TOTALS.toPrepare));
  });

  test('el resumen responde 403 (rol retirado a media sesión) → 403 «Sin permiso», sin tablas ni cifras', async () => {
    installPanelBackend({ dashboard: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(FORBIDDEN);
    expect(hoisted.rewrites).toContain('/admin/sin-permiso');
    expect(html).not.toContain(String(TOTALS.toPrepare));
    ordersToPrepare().forEach((o) => expect(html).not.toContain(o.number));
  });

  test('el 401 del resumen no deja nada pintado ni un rewrite a «No disponible»', async () => {
    installPanelBackend({ dashboard: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    await get();
    expect(hoisted.rewrites).not.toContain('/admin/no-disponible');
  });

  test('el 403 del resumen no degrada a «No disponible»: es «Sin permiso» (rewrite a /admin/sin-permiso)', async () => {
    installPanelBackend({ dashboard: () => apiError(ST.FORBIDDEN, 'forbidden') });
    await get();
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
  });

  test('el rol sale del perfil del backend, no de la URL ni de la sesión: ?role=admin no abre nada a un cliente', async () => {
    const be = installPanelBackend({ role: 'customer' });
    const { res } = await get({ query: '?role=admin&admin=1' });
    expect(res.status).toBe(FORBIDDEN);
    expect(be.data()).toHaveLength(NONE);
  });
});

describe('GET /admin · privacidad y respuestas sin filtraciones', () => {
  test('nunca se pinta el user_id, el Bearer ni la cookie de sesión', async () => {
    installPanelBackend();
    const { html } = await get();
    expect(html).not.toContain(OTHER_USER);
    expect(html).not.toContain(USER_ID);
    expect(html).not.toContain(BEARER);
    expect(html).not.toContain('base64-QUJD');
  });

  test('destinatario y nombre de producto hostiles se pintan como texto, sin scripts ni elementos inyectados', async () => {
    const order = { ...ordersToPrepare()[NONE], recipient_name: HOSTILE };
    const low = { ...lowStockItems()[NONE], name: HOSTILE };
    installPanelBackend({ dashboard: () => dashboardBody({ orders_to_prepare: [order], low_stock_items: [low] }) });
    const { html, doc } = await get();
    expect(html).not.toContain('<script>window.__pwn');
    expect(doc.querySelector('tbody img')).toBeNull();
    expect(text(orderRows(doc)[NONE])).toContain(HOSTILE);
    expect(text(stockRows(doc)[NONE])).toContain(HOSTILE);
  });

  test('console limpia: la página no escribe en la consola del servidor (ni con fallos)', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installPanelBackend({ dashboard: fail(ST.SERVER_ERROR) });
    await get();
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });

  test('no pinta teléfono ni dirección (el listado no los trae y el panel no los necesita)', async () => {
    installPanelBackend();
    const { html } = await get();
    ['phone', 'address_line', '+51987654321', 'Av. Larco'].forEach((w) => expect(html).not.toContain(w));
  });

  test('REPORTS-D2: aunque el servidor mandara user_id, distrito, SKU o stock físico en las filas, la página no los pinta', async () => {
    const order = { ...ordersToPrepare()[NONE], user_id: OTHER_USER, district: 'Distrito-Secreto', phone: '+51987654321' };
    const low = { ...lowStockItems()[NONE], sku: 'SKU-SECRETO-1', on_hand: 987_654, reserved: 3 };
    installPanelBackend({ dashboard: () => dashboardBody({ orders_to_prepare: [order], low_stock_items: [low] }) });
    const { res, html } = await get();
    expect(res.status).toBe(OK);
    ['Distrito-Secreto', 'SKU-SECRETO-1', '987654', '987,654', OTHER_USER].forEach((w) => expect(html, w).not.toContain(w));
  });
});
