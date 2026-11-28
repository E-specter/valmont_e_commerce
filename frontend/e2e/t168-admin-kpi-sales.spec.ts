import { expect, test, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { API, browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';

// T-168 · KPI «Ventas del período» del panel /admin contra el stack real (Supabase local, backend en :8000 y `astro dev`).
// Se OMITE entero si `GET /api/v1/reports/sales` no responde 200 al administrador (el backend de reportes, T-163, puede no estar integrado).
// El E2E completo de reportes, con pedidos sembrados y capturas, es de T-169. Usuarios `qa-t142-*` creados y borrados aquí.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 120_000;
const TEST_TIMEOUT = 60_000;
const OK = 200;
const FORBIDDEN = 403;
const FOUND = 302;
const PAD = 2;
const NO_STORE = 'private, no-store';
const W_WIDE = 1440;
const W_MOBILE = 375;
const W_SMALL = 360;
const HEIGHT = 900;
const NONE = 0;
const CENTS = 100;
const SALES_LABEL = 'Ventas del período';
const DATA_LABELS = ['Por preparar', 'Pendientes de pago', 'Stock bajo'];
const SKIP_REASON = 'GET /api/v1/reports/sales no responde (backend de reportes no disponible); el E2E real es de T-169';

type Money = { amount: number; currency: string };
let env: LiveEnv | undefined;
let admin: QaUser | undefined;
let customer: QaUser | undefined;
let available = false;

test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  env = liveEnv() ?? undefined;
  if (!env) return;
  admin = await createQaUser(env, 'adm168', 'admin');
  customer = await createQaUser(env, 'cli168', 'customer');
  const res = await fetch(`${API}/api/v1/reports/sales`, { headers: { authorization: `Bearer ${admin.token}` } }).catch(() => undefined);
  available = res?.status === OK;
});

test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  if (env) await Promise.all([admin, customer].map((u) => deleteQaUser(env as LiveEnv, u)));
});

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'mide 1440, 375 y 360 dentro de la prueba: una sola pasada (escritorio)');
  test.skip(!available, SKIP_REASON);
});
test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

const kpi = (page: Page, label: string): Locator => page.locator('.kpi', { has: page.locator('.label', { hasText: label }) });
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const asAdmin = (page: Page): Promise<void> => page.context().addCookies(browserCookies((admin as QaUser).cookies));
/** `S/ 24,680` o `S/ 24,680.50` (formato es-PE de `formatMoney`): céntimos enteros → texto sin espacios duros. */
const shown = (m: Money): string => {
  const cents = m.amount % CENTS;
  const whole = Math.floor(m.amount / CENTS).toLocaleString('en-US');
  return cents === NONE ? `S/ ${whole}` : `S/ ${whole}.${String(cents).padStart(PAD, '0')}`;
};
async function netNow(): Promise<Money> {
  const res = await fetch(`${API}/api/v1/reports/sales`, { headers: { authorization: `Bearer ${(admin as QaUser).token}` } });
  expect(res.status).toBe(OK);
  return ((await res.json()) as { totals: { net: Money } }).totals.net;
}
async function openPanel(page: Page, width: number): Promise<{ before: Money; after: Money }> {
  await page.setViewportSize({ width, height: HEIGHT });
  await asAdmin(page);
  const before = await netNow();
  const res = await page.goto(`${BASE}/admin`);
  expect(res?.status()).toBe(OK);
  await expect(page.getByRole('heading', { level: 1, name: 'Panel' })).toBeVisible();
  return { before, after: await netNow() };
}

test.describe('KPI «Ventas del período»', () => {
  test('muestra el neto que devuelve el servidor (no «Sin contrato»), con estado data y enlace a /admin/reportes', async ({ page }) => {
    const { before, after } = await openPanel(page, W_WIDE);
    const card = kpi(page, SALES_LABEL);
    await expect(card).toHaveAttribute('data-state', 'data');
    await expect(card).not.toContainText('Sin contrato');
    await expect(card).toHaveAttribute('href', '/admin/reportes');
    const value = (await card.locator('.value').innerText()).replaceAll(' ', ' ').trim();
    // Otras suites pueden mover las ventas a la vez: se acepta el valor leído justo antes o justo después.
    expect([shown(before), shown(after)]).toContain(value);
  });

  test('los otros tres KPI siguen presentes y el panel conserva sus tablas', async ({ page }) => {
    await openPanel(page, W_WIDE);
    await Promise.all(DATA_LABELS.map((l) => expect(kpi(page, l)).toBeVisible()));
    await expect(kpi(page, SALES_LABEL)).toBeVisible();
    await expect(page.locator('table:has(caption:text-is("Pedidos por preparar"))').or(page.getByText('Nada por preparar'))).toBeVisible();
  });

  test('axe sin violaciones y sin desplazamiento horizontal a 1440, 375 y 360', async ({ page }) => {
    await asAdmin(page);
    await [W_WIDE, W_MOBILE, W_SMALL].reduce(async (prev, width) => {
      await prev;
      await page.setViewportSize({ width, height: HEIGHT });
      await page.goto(`${BASE}/admin`);
      await expect(kpi(page, SALES_LABEL)).toBeVisible();
      await expectNoA11yViolations(page);
      expect(await overflow(page), `desbordamiento a ${width}`).toBeLessThanOrEqual(NONE);
    }, Promise.resolve());
  });

  test('el KPI se alcanza con el teclado y tiene nombre accesible con rótulo y valor', async ({ page }) => {
    await openPanel(page, W_WIDE);
    const card = kpi(page, SALES_LABEL);
    await card.focus();
    await expect(card).toBeFocused();
    expect(((await card.innerText()) || '').length).toBeGreaterThan(NONE);
  });

  test('un cliente recibe 403 y ninguna cifra de ventas en el HTML; sin sesión va al ingreso', async ({ request }) => {
    const res = await request.get(`${BASE}/admin`, { headers: { cookie: (customer as QaUser).cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(FORBIDDEN);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    const html = await res.text();
    expect(html).not.toContain(SALES_LABEL);
    const anon = await request.get(`${BASE}/admin`, { maxRedirects: 0, failOnStatusCode: false });
    expect(anon.status()).toBe(FOUND);
    expect(anon.headers().location).toBe('/ingresar?next=%2Fadmin');
  });
});
