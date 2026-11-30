import { expect, test, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { API, browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { api } from './helpers/t147';

// T-141 · resumen del panel (GET /api/v1/reports/dashboard, D-073) de punta a punta con un administrador REAL: Supabase local, backend y `astro dev`.
// Requiere `npm run db:start`. Usuarios `qa-t142-*` que se borran al terminar; no se escribe ningún dato. Las cifras se comparan con los listados de
// administración (la verdad, CA-REPORTS-D1) y se acepta el valor leído justo antes o justo después (otras suites pueden mover datos a la vez).
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 120_000;
const TEST_TIMEOUT = 60_000;
const OK = 200;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_ALLOWED = 405;
const FOUND = 302;
const NO_STORE = 'private, no-store';
const ORDER_ROWS = 5;
const STOCK_ROWS = 4;
const NONE = 0;
const DASH = '/reports/dashboard';
const KPI = { toPrepare: 'Por preparar', pendingPayment: 'Pendientes de pago', lowStock: 'Stock bajo', sales: 'Ventas del período' } as const;
const TOP_KEYS = ['low_stock', 'low_stock_items', 'orders_to_prepare', 'out_of_stock', 'pending_payment', 'sales', 'to_prepare'];
const ORDER_KEYS = ['created_at', 'id', 'number', 'recipient_name', 'status', 'total'];
const STOCK_KEYS = ['available', 'name', 'product_id'];
const SALES_KEYS = ['from', 'net', 'orders', 'to'];
const FORBIDDEN_KEYS = ['user_id', 'district', 'sku', 'on_hand', 'reserved', 'phone', 'address_line', 'email', 'product_status'];

type Dash = {
  to_prepare: number;
  pending_payment: number;
  low_stock: number;
  out_of_stock: number;
  orders_to_prepare: Record<string, unknown>[];
  low_stock_items: Record<string, unknown>[];
  sales: Record<string, unknown>;
};
type Page_ = { total: number; items: Record<string, unknown>[] };

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'solo lectura y comparación de cifras: una sola pasada (escritorio)');
});
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 'adm141', 'admin');
  customer = await createQaUser(env, 'cli141', 'customer');
});
test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  await Promise.all([admin, customer].map((u) => deleteQaUser(env, u)));
});

const keys = (o: Record<string, unknown>): string[] => Object.keys(o).sort();
const kpi = (page: Page, label: string): Locator => page.locator('.kpi', { has: page.locator('.label', { hasText: label }) });
const value = async (page: Page, label: string): Promise<string> => (await kpi(page, label).locator('.value').innerText()).trim();
const between = (shown: number, a: number, b: number): void => {
  expect(shown).toBeGreaterThanOrEqual(Math.min(a, b));
  expect(shown).toBeLessThanOrEqual(Math.max(a, b));
};
const raw = (path: string, token?: string, method = 'GET'): Promise<Response> =>
  fetch(`${API}/api/v1${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: method === 'GET' ? undefined : '{}' });

test.describe('GET /reports/dashboard · contrato real', () => {
  test('administrador: 200 private no-store con las claves exactas (REPORTS-D2) y sin datos personales', async () => {
    const res = await raw(DASH, admin.token);
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    const text = await res.text();
    const body = JSON.parse(text) as Dash;
    expect(keys(body)).toEqual(TOP_KEYS);
    expect(keys(body.sales)).toEqual(SALES_KEYS);
    body.orders_to_prepare.forEach((o) => expect(keys(o)).toEqual(ORDER_KEYS));
    body.low_stock_items.forEach((i) => expect(keys(i)).toEqual(STOCK_KEYS));
    expect(body.orders_to_prepare.length).toBeLessThanOrEqual(ORDER_ROWS);
    expect(body.low_stock_items.length).toBeLessThanOrEqual(STOCK_ROWS);
    FORBIDDEN_KEYS.forEach((k) => expect(text, k).not.toContain(`"${k}"`));
    expect(text).not.toContain(admin.id);
    expect(text).not.toContain(customer.id);
  });

  test('cada cifra y cada fila coincide con la de los listados equivalentes (CA-REPORTS-D1)', async () => {
    const read = async () => {
      const [paid, pending, low, out] = await Promise.all([
        api<Page_>(admin, 'GET', `/orders/admin?status=pagado&page_size=${ORDER_ROWS}`),
        api<Page_>(admin, 'GET', '/orders/admin?status=pendiente_pago&page_size=1'),
        api<Page_>(admin, 'GET', `/inventory/admin/stock?status=low_stock&page_size=${STOCK_ROWS}`),
        api<Page_>(admin, 'GET', '/inventory/admin/stock?status=out_of_stock&page_size=1'),
      ]);
      return { paid: paid.body, pending: pending.body, low: low.body, out: out.body };
    };
    const before = await read();
    const dash = (await api<Dash>(admin, 'GET', DASH)).body;
    const after = await read();
    between(dash.to_prepare, before.paid.total, after.paid.total);
    between(dash.pending_payment, before.pending.total, after.pending.total);
    between(dash.low_stock, before.low.total, after.low.total);
    between(dash.out_of_stock, before.out.total, after.out.total);
    // Mismas filas, en el mismo orden, cuando no se movió nada entre las dos lecturas.
    if (JSON.stringify(before.paid.items) === JSON.stringify(after.paid.items)) expect(dash.orders_to_prepare.map((o) => o.id)).toEqual(before.paid.items.map((o) => o.id));
    if (JSON.stringify(before.low.items) === JSON.stringify(after.low.items)) expect(dash.low_stock_items.map((i) => i.product_id)).toEqual(before.low.items.map((i) => i.product_id));
    const sales = (await api<{ from: string; to: string; totals: { net: unknown; orders: number } }>(admin, 'GET', '/reports/sales?group=month')).body;
    expect(dash.sales.from).toBe(sales.from);
    expect(dash.sales.to).toBe(sales.to);
  });

  test('cliente: 403 con no-store y sin cifras; sin token: 401 con no-store', async () => {
    const forbidden = await raw(DASH, customer.token);
    const anonymous = await raw(DASH);
    expect(forbidden.status).toBe(FORBIDDEN);
    expect(anonymous.status).toBe(UNAUTHORIZED);
    await Promise.all(
      [forbidden, anonymous].map(async (res) => {
        expect(res.headers.get('cache-control')).toBe(NO_STORE);
        const text = await res.text();
        expect(Object.keys(JSON.parse(text))).toEqual(['error']);
        expect(text).not.toContain('to_prepare');
      }),
    );
  });

  test('solo GET: POST, PUT, PATCH y DELETE responden 405', async () => {
    const results = await Promise.all(['POST', 'PUT', 'PATCH', 'DELETE'].map((m) => raw(DASH, admin.token, m)));
    expect(results.map((r) => r.status)).toEqual([NOT_ALLOWED, NOT_ALLOWED, NOT_ALLOWED, NOT_ALLOWED]);
  });
});

test.describe('/admin · una sola petición de datos', () => {
  test('el panel muestra las cifras del resumen y «Ventas del período» es un dato (no «No disponible»)', async ({ page }) => {
    await page.context().addCookies(browserCookies(admin.cookies));
    const before = (await api<Dash>(admin, 'GET', DASH)).body;
    const res = await page.goto(`${BASE}/admin`);
    expect(res?.status()).toBe(OK);
    await expect(page.getByRole('heading', { level: 1, name: 'Panel' })).toBeVisible();
    const after = (await api<Dash>(admin, 'GET', DASH)).body;
    between(Number(await value(page, KPI.toPrepare)), before.to_prepare, after.to_prepare);
    between(Number(await value(page, KPI.pendingPayment)), before.pending_payment, after.pending_payment);
    between(Number(await value(page, KPI.lowStock)), before.low_stock, after.low_stock);
    await expect(kpi(page, KPI.sales)).toHaveAttribute('data-state', 'data');
    await expect(page.locator('.kpi[data-state="error"]')).toHaveCount(NONE);
    await expect(page.getByText('No pudimos conectar con el servidor.')).toHaveCount(NONE);
  });

  test('el HTML recibido no trae identificadores de usuario ni la zona horaria del reporte', async ({ request }) => {
    const res = await request.get(`${BASE}/admin`, { headers: { cookie: admin.cookie }, maxRedirects: 0 });
    expect(res.status()).toBe(OK);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    const html = await res.text();
    expect(html).not.toContain(admin.id);
    expect(html).not.toContain(customer.id);
    expect(html).not.toContain('America/Lima');
    expect(html).not.toContain(admin.token);
  });

  test('cliente: 403 y ninguna cifra; sin sesión: 302 al ingreso', async ({ request }) => {
    const forbidden = await request.get(`${BASE}/admin`, { headers: { cookie: customer.cookie }, maxRedirects: 0 });
    expect(forbidden.status()).toBe(FORBIDDEN);
    expect(forbidden.headers()['cache-control']).toBe(NO_STORE);
    expect(await forbidden.text()).not.toContain('Por preparar');
    const anonymous = await request.get(`${BASE}/admin`, { maxRedirects: 0 });
    expect(anonymous.status()).toBe(FOUND);
    expect(anonymous.headers().location).toBe('/ingresar?next=%2Fadmin');
  });
});
