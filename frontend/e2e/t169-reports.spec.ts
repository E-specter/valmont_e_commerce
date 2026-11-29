import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectConsoleErrors } from './helpers/page';
import { expectNoA11yViolations } from './helpers/axe';
import { BASE, HOOK_TIMEOUT, TEST_TIMEOUT, asUser, tabTo } from './helpers/purchase';
import type { Money } from './helpers/orders-live';
import {
  RECIPIENT, PHONE, STREET, WINDOW, counts, createReports, disposeReports, reportsJson, reportsRaw, rowState, seedReports, squash,
  type Reports, type SalesApi, type StatusApi, type TopApi,
} from './helpers/t169';
import type { QaUser } from './helpers/admin';

// T-169 · reportes de punta a punta contra el stack real (Supabase local, backend :8000, Astro en E2E_PORT, Docker). Pedidos REALES por la API
// (4242, una tarjeta rechazada, un reembolso y un reloj despublicado con ventas), movidos por SQL —solo los de `qa-t142-t169-*`— a una ventana
// histórica aislada (2025-01-01…2025-02-28) para comparar la pantalla con el servidor sin depender de otras ventas. Un pedido más queda «ahora» para
// el rango por defecto de 30 días (KPI del panel). Todo se borra en afterAll. Solo escritorio: el ancho se cambia dentro de las pruebas.
const PATH = '/admin/reportes';
const NO_STORE = 'private, no-store';
const OK = 200;
const FOUND = 302;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const UNPROCESSABLE = 422;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const FOUR = 4;
const SOON_MODULES = 2; // Clientes y Auditoría siguen «Pronto» (T-212 habilitó «Inventario»; T-214, «Promociones»)
const SIX = 6;
const EIGHT = 8;
const NINE = 9;
const DAYS = 59;
const RGBA = 4;
const CENTS = 100;
const PAD = 2;
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 360;
const HEIGHT = 900;
const POLL_MS = 15_000;
const POLL = { timeout: POLL_MS };
// Acepta "No tienes permiso para ver esta página"; rechaza "Reportes".
// https://regex101.com/?regex=no%20tienes%20permiso&flags=i&testString=No%20tienes%20permiso%20para%20ver%20esta%20p%C3%A1gina
const NO_PERMISSION = /no tienes permiso/i;
const QUERY = `from=${WINDOW.from}&to=${WINDOW.to}`;
const SALES = `sales?${QUERY}`;
const STATUS_LABEL: Record<string, string> = {
  pendiente_pago: 'Pendiente de pago', pagado: 'Pagado', en_preparacion: 'En preparación', enviado: 'Enviado', listo_para_recojo: 'Listo para recojo',
  entregado: 'Entregado', cancelado: 'Cancelado', expirado: 'Expirado',
};
const STATUSES = Object.keys(STATUS_LABEL);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

let w: Reports;
let admin: QaUser;
let sales: SalesApi;
let top: TopApi;
let byStatus: StatusApi;
let expiredBefore = '';
let expiredAfter = '';

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe pedidos reales: se ejecuta una vez (escritorio)'));

test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  w = await createReports();
  admin = w.admin;
  await seedReports(w);
  expiredBefore = rowState(w.orders.o5);
  sales = await reportsJson<SalesApi>(admin, SALES);
  top = await reportsJson<TopApi>(admin, `top-products?${QUERY}`);
  byStatus = await reportsJson<StatusApi>(admin, `orders-by-status?${QUERY}`);
  expiredAfter = rowState(w.orders.o5);
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !w) return;
  info.setTimeout(HOOK_TIMEOUT);
  const left = await disposeReports(w);
  expect(left.users, 'quedaron usuarios qa-t142-t169-%').toBe(NONE);
  expect(left.orders, 'quedaron pedidos de la suite').toBe(NONE);
  expect(left.products, 'quedaron relojes de la suite').toBe(NONE);
  left.stock.forEach((s) => {
    expect(s.reserved, `reservas de ${s.sku}`).toBe(NONE);
  });
  expect(counts().users).toBe(NONE);
});

// --- utilidades de lectura ----------------------------------------------------------------------------------------------------
/** Céntimos del servidor → texto de la tienda (`S/ 1,250` o `S/ 2,000.50`): solo formatea, no calcula. */
const fmt = (m: Money): string => {
  const cents = m.amount % CENTS;
  const whole = Math.trunc(m.amount / CENTS).toLocaleString('en-US');
  return cents === NONE ? `S/ ${whole}` : `S/ ${whole}.${String(cents).padStart(PAD, '0')}`;
};
const dmy = (iso: string): string => iso.split('-').reverse().join('/');
const periodText = (iso: string, group: string): string => {
  if (group === 'week') return `Semana del ${dmy(iso)}`;
  const [year, month] = iso.split('-');
  if (group === 'month') return `${MONTHS[Number(month) - ONE]} de ${year}`;
  return dmy(iso);
};
const cellsOf = async (table: Locator): Promise<string[][]> =>
  (await table.locator('tbody tr').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => (c as HTMLElement).innerText)))).map((cells) => cells.map(squash));
const salesTable = (page: Page): Locator => page.getByRole('table', { name: 'Detalle por período' });
const topTable = (page: Page): Locator => page.getByRole('table', { name: 'Relojes más vendidos' });
const statusTable = (page: Page): Locator => page.getByRole('table', { name: 'Pedidos por estado' });
const kpi = (page: Page, label: string): Locator => page.locator('.kpi', { has: page.locator('.label', { hasText: label }) });
const kpiValue = async (page: Page, label: string): Promise<string> => squash(await kpi(page, label).locator('.value').innerText());
const asAdmin = (page: Page): Promise<void> => asUser(page, admin);
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const chartPainted = (page: Page): Promise<boolean> =>
  page.evaluate((stride) => {
    const c = document.querySelector('[data-sales-chart] canvas') as HTMLCanvasElement | null;
    if (!c || c.width === 0 || c.height === 0) return false;
    const data = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    return data ? data.some((v, i) => i % stride === stride - 1 && v > 0) : false;
  }, RGBA);
async function openReports(page: Page, query = QUERY): Promise<void> {
  await asAdmin(page);
  const res = await page.goto(`${BASE}${PATH}?${query}`);
  expect(res?.status()).toBe(OK);
  expect(res?.headers()['cache-control']).toBe(NO_STORE);
  await expect(page.getByRole('heading', { level: 1, name: 'Reportes' })).toBeVisible();
}
const salesRowsOf = (s: SalesApi): string[][] =>
  s.series.map((p) => [periodText(p.period, s.group), String(p.orders), fmt(p.gross), fmt(p.refunded), fmt(p.net)]);

// --- 0 · el servidor devuelve lo sembrado --------------------------------------------------------------------------------------
test.describe('API: las cifras sembradas (la verdad contra la que se compara la pantalla)', () => {
  test('ventas: 4 pedidos pagados, 1 reembolsado; bruto, reembolsado y neto exactos; serie densa de 59 días', () => {
    expect(sales.totals.orders).toBe(FOUR);
    expect(sales.totals.refunded_orders).toBe(ONE);
    const t = w.totals;
    expect(sales.totals.gross.amount).toBe(t.o1 + t.o2 + t.o3 + t.o4);
    expect(sales.totals.refunded.amount).toBe(t.o3);
    expect(sales.totals.net.amount).toBe(sales.totals.gross.amount - sales.totals.refunded.amount);
    expect(sales.series).toHaveLength(DAYS);
    expect(sales.timezone).toBe('America/Lima');
    // 07/01 04:59:59Z es el 06/01 en Lima (borde de medianoche): el pedido cae en el 06.
    expect(sales.series.find((p) => p.period === '2025-01-06')?.orders).toBe(ONE);
    expect(sales.series.find((p) => p.period === '2025-01-07')?.orders).toBe(NONE);
  });

  test('top: el reembolsado no cuenta; el despublicado sigue con status draft; orden por unidades', () => {
    expect(top.items.map((i) => [i.rank, i.sku, i.status, i.units, i.revenue.amount])).toEqual([
      [ONE, w.products.a.sku, 'published', TWO + ONE, w.totals.o1 + w.totals.o2],
      [TWO, w.products.c.sku, 'draft', ONE, w.totals.o4],
    ]);
  });

  test('estados: los 8 siempre y en orden; 1 de cada uno de los sembrados; el pendiente vencido cuenta como expirado', () => {
    expect(byStatus.items.map((i) => i.status)).toEqual(STATUSES);
    const count = Object.fromEntries(byStatus.items.map((i) => [i.status, i.count]));
    expect(count).toEqual({ pendiente_pago: ONE, pagado: ONE, en_preparacion: ONE, enviado: NONE, listo_para_recojo: NONE, entregado: ONE, cancelado: ONE, expirado: ONE });
    expect(byStatus.total).toBe(SIX);
  });

  test('rango de 367 días → 422 en `to` sin eco; de 366 → 200', async () => {
    const bad = await reportsRaw(admin.token, 'sales?from=2025-01-01&to=2026-01-02');
    expect(bad.status).toBe(UNPROCESSABLE);
    expect(bad.headers.get('cache-control')).toBe(NO_STORE);
    const body = JSON.parse(bad.text) as { error: { code: string; details: { loc: string[]; msg: string }[] } };
    expect(body.error.code).toBe('validation_error');
    expect(body.error.details[NONE].loc).toEqual(['query', 'to']);
    expect(body.error.details[NONE].msg).toBe('El rango máximo es de 366 días.');
    expect(bad.text).not.toContain('2026-01-02');
    expect((await reportsRaw(admin.token, 'sales?from=2025-01-01&to=2026-01-01')).status).toBe(OK);
  });
});

// --- 1 · /admin/reportes como administrador ------------------------------------------------------------------------------------
test.describe('1 · /admin/reportes: la pantalla muestra lo que dice el servidor', () => {
  test('KPI, detalle, top y estados coinciden con la API (bruto, reembolsado, neto, top, estados)', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await openReports(page);
    const t = sales.totals;
    expect(await kpiValue(page, 'Pedidos pagados')).toBe(String(t.orders));
    expect(await kpiValue(page, 'Ventas brutas')).toBe(fmt(t.gross));
    expect(await kpiValue(page, 'Reembolsado')).toBe(fmt(t.refunded));
    expect(await kpiValue(page, 'Ventas netas')).toBe(fmt(t.net));
    await expect(kpi(page, 'Reembolsado')).toContainText('1 pedido');
    // Detalle por período: una fila por día + «Total del período».
    const rows = await cellsOf(salesTable(page));
    expect(rows).toHaveLength(DAYS + ONE);
    expect(rows.slice(NONE, DAYS)).toEqual(salesRowsOf(sales));
    expect(rows[DAYS]).toEqual(['Total del período', String(t.orders), fmt(t.gross), fmt(t.refunded), fmt(t.net)]);
    // Top: orden, unidades e ingresos del servidor; «No disponible» solo en el despublicado.
    const topRows = await cellsOf(topTable(page));
    expect(topRows).toHaveLength(top.items.length);
    top.items.forEach((item, i) => {
      expect(topRows[i][NONE]).toBe(String(item.rank));
      expect(topRows[i][ONE]).toContain(item.name);
      expect(topRows[i][ONE]).toContain(item.sku);
      expect(topRows[i][TWO]).toBe(String(item.units));
      expect(topRows[i][TWO + ONE]).toBe(fmt(item.revenue));
      if (item.status === 'draft') expect(topRows[i][ONE]).toContain('No disponible');
      else expect(topRows[i][ONE]).not.toContain('No disponible');
    });
    await expect(page.getByText('No disponible', { exact: true })).toHaveCount(ONE);
    // Estados: los 8, con su recuento.
    const stRows = await cellsOf(statusTable(page));
    expect(stRows.map((r) => [r[NONE], r[ONE]])).toEqual(byStatus.items.map((i) => [STATUS_LABEL[i.status], String(i.count)]));
    await expect(page.getByText(`Pedidos creados en el período: ${byStatus.total}`)).toBeVisible();
    expect(errors).toEqual([]);
  });

  ['day', 'week', 'month'].forEach((group) => {
    test(`filtro por URL group=${group}: la tabla agrupa como el servidor y el selector lo refleja`, async ({ page }) => {
      const api = await reportsJson<SalesApi>(admin, `${SALES}&group=${group}`);
      await openReports(page, `${QUERY}&group=${group}`);
      await expect(page.getByLabel('Agrupar por')).toHaveValue(group);
      const rows = await cellsOf(salesTable(page));
      expect(rows.slice(NONE, api.series.length)).toEqual(salesRowsOf(api));
      expect(rows[api.series.length]?.[NONE]).toBe('Total del período');
      expect(await kpiValue(page, 'Ventas netas')).toBe(fmt(api.totals.net));
      expect(api.totals.orders).toBe(FOUR);
      if (group === 'week') {
        expect(api.series).toHaveLength(NINE);
        expect(api.series.find((p) => p.period === '2025-01-06')?.orders).toBe(TWO); // O1 y O2 comparten la semana del lunes 06/01
      }
      if (group === 'month') {
        expect(api.series.map((p) => [p.period, p.orders])).toEqual([['2025-01-01', TWO + ONE], ['2025-02-01', ONE]]);
        expect(rows.slice(NONE, TWO).map((r) => r[NONE])).toEqual(['enero de 2025', 'febrero de 2025']);
      }
    });
  });

  test('selector unidades/ingresos: por URL y desde el formulario el top se reordena como el servidor', async ({ page }) => {
    const byRevenue = await reportsJson<TopApi>(admin, `top-products?${QUERY}&sort=revenue`);
    expect(byRevenue.items.map((i) => i.sku)).toEqual([w.products.c.sku, w.products.a.sku]);
    await openReports(page, `${QUERY}&sort=revenue`);
    await expect(page.getByLabel('Ordenar el top por')).toHaveValue('revenue');
    const rows = await cellsOf(topTable(page));
    expect(rows.map((r) => r[ONE])).toEqual(byRevenue.items.map((i) => expect.stringContaining(i.sku)));
    expect(rows.map((r) => r[TWO + ONE])).toEqual(byRevenue.items.map((i) => fmt(i.revenue)));
    await expect(topTable(page).locator('tbody tr').first()).toContainText('No disponible');
    // Desde el formulario: Unidades vuelve al orden por unidades.
    await page.getByLabel('Ordenar el top por').selectOption('units');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page).toHaveURL((u) => u.searchParams.get('sort') === 'units');
    await expect(topTable(page).locator('tbody tr').first()).toContainText(w.products.a.sku);
    // Un valor desconocido se ignora sin error.
    const res = await page.goto(`${BASE}${PATH}?${QUERY}&group=%27%3B%20DROP%20TABLE%20orders%3B--&sort=zzz`);
    expect(res?.status()).toBe(OK);
    await expect(page.getByLabel('Agrupar por')).toHaveValue('day');
    await expect(page.getByLabel('Ordenar el top por')).toHaveValue('units');
  });

  test('367 días: el 422 del servidor sale junto a «Hasta» y no hay cifras; 366 días funciona', async ({ page }) => {
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await openReports(page, 'from=2025-01-01&to=2026-01-02');
    await expect(page.getByLabel('Hasta')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('El rango máximo es de 366 días.')).toBeVisible();
    await expect(page.locator('main tbody tr')).toHaveCount(NONE);
    await expect(page.locator('canvas')).toHaveCount(NONE);
    await expect(page.locator('.kpi')).toHaveCount(NONE);
    await expectNoA11yViolations(page);
    await openReports(page, 'from=2025-01-01&to=2026-01-01');
    await expect(page.getByLabel('Hasta')).not.toHaveAttribute('aria-invalid', 'true');
    expect(await kpiValue(page, 'Ventas netas')).toBe(fmt(sales.totals.net));
    await openReports(page, 'from=2025-02-10&to=2025-01-01');
    await expect(page.getByText('La fecha final debe ser igual o posterior a la inicial.')).toBeVisible();
  });

  test('«Pedidos por estado»: 8 enlaces a /admin/pedidos y su recuento cuadra con el listado', async ({ page }) => {
    await openReports(page);
    const links = statusTable(page).locator('tbody a');
    await expect(links).toHaveCount(EIGHT);
    const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    await hrefs.reduce<Promise<void>>(async (prev, href, i) => {
      await prev;
      const u = new URL(href, BASE);
      expect(u.pathname).toBe('/admin/pedidos');
      expect(u.searchParams.get('status')).toBe(STATUSES[i]);
      expect(u.searchParams.get('created_from')).toBe(WINDOW.from);
      expect(u.searchParams.get('created_to')).toBe(WINDOW.to);
    }, Promise.resolve());
    // Se sigue cada enlace con el ratón y el listado muestra exactamente los pedidos que dice el reporte (también `expirado`: el listado marca el vencido al verlo).
    const stored = byStatus.items;
    await stored.reduce<Promise<void>>(async (prev, item) => {
      await prev;
      await openReports(page);
      await page.getByRole('link', { name: `Ver pedidos: ${STATUS_LABEL[item.status]}` }).click();
      await expect(page).toHaveURL((u) => u.pathname === '/admin/pedidos' && u.searchParams.get('status') === item.status && u.searchParams.get('created_from') === WINDOW.from && u.searchParams.get('created_to') === WINDOW.to);
      if (item.count === NONE) await expect(page.getByText('No hay pedidos con estos filtros')).toBeVisible();
      else await expect(page.getByRole('table', { name: 'Pedidos' }).locator('tbody tr')).toHaveCount(item.count);
    }, Promise.resolve());
  });

  test('R-3: el pendiente vencido, guardado aún como pendiente_pago, el reporte lo cuenta como «expirado» y el vigente como pendiente', () => {
    // `expiredBefore` se leyó por SQL justo antes de pedir los reportes: el pedido estaba guardado como pendiente_pago y vencido.
    // Que la fila no se escriba al consultar el reporte NO se afirma aquí: en un stack compartido cualquier lectura de orders de otra persona
    // marca los vencidos (barrido global, D-017); eso lo prueba T-164 con la BD de integración.
    expect(expiredBefore.startsWith('pendiente_pago|')).toBe(true);
    expect(['pendiente_pago', 'expirado']).toContain(expiredAfter.split('|')[NONE]);
    expect(byStatus.items.find((i) => i.status === 'expirado')?.count).toBe(ONE);
    expect(byStatus.items.find((i) => i.status === 'pendiente_pago')?.count).toBe(ONE);
  });
});

// --- 2 · KPI del panel ---------------------------------------------------------------------------------------------------------
test.describe('2 · KPI «Ventas del período» del panel', () => {
  test('coincide con el neto de 30 días de la API y de /admin/reportes, y enlaza a la pantalla', async ({ page }) => {
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await asAdmin(page);
    const netOf = async (): Promise<string> => fmt((await reportsJson<SalesApi>(admin, 'sales')).totals.net);
    const before = await netOf();
    expect((await page.goto(`${BASE}${PATH}`))?.status()).toBe(OK);
    const onReports = await kpiValue(page, 'Ventas netas');
    expect((await page.goto(`${BASE}/admin`))?.status()).toBe(OK);
    const card = kpi(page, 'Ventas del período');
    await expect(card).toHaveAttribute('data-state', 'data');
    await expect(card).toHaveAttribute('href', PATH);
    const onPanel = await kpiValue(page, 'Ventas del período');
    const after = await netOf();
    // Otras ventas pueden entrar entre lecturas: se acepta el valor leído justo antes o justo después.
    expect([before, after]).toContain(onReports);
    expect([before, after]).toContain(onPanel);
    if (before === after) expect(onPanel).toBe(onReports);
    expect(onPanel).not.toBe(fmt({ amount: NONE, currency: 'PEN' })); // el pedido «ahora» de la suite ya suma
    await card.click();
    await expect(page).toHaveURL(`${BASE}${PATH}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Reportes' })).toBeVisible();
  });
});

// --- 3 · gráfico ---------------------------------------------------------------------------------------------------------------
test.describe('3 · el gráfico se pinta y la tabla equivalente sigue ahí', () => {
  test('canvas con píxeles, nombre accesible y tabla «Detalle por período» visible; sin errores de consola', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await openReports(page);
    const figure = page.locator('[data-sales-chart]');
    await expect(figure).toBeVisible(POLL);
    await expect.poll(() => chartPainted(page), POLL).toBe(true);
    await expect(figure.locator('canvas')).toHaveAttribute('role', 'img');
    expect(((await figure.locator('canvas').getAttribute('aria-label')) ?? '').length).toBeGreaterThan(NONE);
    await expect(salesTable(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('sin JavaScript las tres tablas siguen en la página y el gráfico queda oculto', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: DESKTOP, height: HEIGHT } });
    const page = await context.newPage();
    await asAdmin(page);
    await page.goto(`${BASE}${PATH}?${QUERY}`);
    await expect(salesTable(page)).toBeVisible();
    await expect(topTable(page)).toBeVisible();
    await expect(statusTable(page)).toBeVisible();
    await expect(page.locator('[data-sales-chart]')).toBeHidden();
    expect(await kpiValue(page, 'Ventas netas')).toBe(fmt(sales.totals.net));
    await context.close();
  });
});

// --- 4 · seguridad -------------------------------------------------------------------------------------------------------------
test.describe('4 · seguridad', () => {
  test('sin sesión: la página redirige (302) al ingreso con next y sin datos; la API responde 401', async ({ request }) => {
    const res = await request.get(`${BASE}${PATH}?group=week`, { maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?group=week`)}`);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    expect(await res.text()).not.toContain(w.products.a.name);
    await Promise.all(
      ['sales', 'top-products', 'orders-by-status'].map(async (route) => {
        const api = await reportsRaw(null, route);
        expect(api.status, route).toBe(UNAUTHORIZED);
        expect(api.headers.get('cache-control'), route).toBe(NO_STORE);
        expect(api.headers.get('www-authenticate'), route).toBe('Bearer');
        expect(api.text).not.toContain(w.products.a.name);
      }),
    );
  });

  test('un cliente (qa-*): «Sin permiso» con 403 privado, sin cifras ni gráfico; la API responde 403 en las tres rutas', async ({ page }) => {
    await asUser(page, w.customer);
    const res = await page.goto(`${BASE}${PATH}?${QUERY}`);
    expect(res?.status()).toBe(FORBIDDEN);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { name: NO_PERMISSION }).first()).toBeVisible();
    const html = await page.content();
    [w.products.a.name, w.products.a.sku, fmt(sales.totals.net), 'Detalle por período'].forEach((s) => expect(html, s).not.toContain(s));
    await expect(page.locator('canvas')).toHaveCount(NONE);
    await Promise.all(
      ['sales', 'top-products', 'orders-by-status'].map(async (route) => {
        const api = await reportsRaw(w.customer.token, `${route}?${QUERY}`);
        expect(api.status, route).toBe(FORBIDDEN);
        expect(api.headers.get('cache-control'), route).toBe(NO_STORE);
        expect((JSON.parse(api.text) as { error: { code: string } }).error.code).toBe('forbidden');
        expect(api.text).not.toContain(w.products.a.sku);
      }),
    );
  });

  test('ningún dato personal de clientes en la página ni en la API (nombre, teléfono, dirección, correo, ids)', async ({ page }) => {
    await openReports(page);
    const html = await page.content();
    const bodies = await Promise.all(['sales', 'top-products', 'orders-by-status'].map(async (r) => (await reportsRaw(admin.token, `${r}?${QUERY}`)).text));
    const personal = [RECIPIENT, PHONE, STREET, ...w.buyers.flatMap((u) => [u.email, u.id]), w.customer.email];
    [html, ...bodies].forEach((text) => personal.forEach((p) => expect(text, p).not.toContain(p)));
    // Las claves de la API no incluyen identidades.
    bodies.forEach((b) => ['user_id', 'email', 'phone', 'recipient', 'address', 'full_name'].forEach((k) => expect(b, k).not.toContain(k)));
  });

  test('la API de reportes rechaza entradas hostiles con 422 y sin trazas (group, sort, limit, fechas)', async () => {
    const bad = [
      `sales?${QUERY}&group=%27%3B%20DROP%20TABLE%20orders%3B--`, `top-products?${QUERY}&sort=zzz`, `top-products?${QUERY}&limit=0`, `top-products?${QUERY}&limit=51`,
      'sales?from=ayer', 'sales?from=1999-12-31&to=2000-01-02', 'orders-by-status?from=2025-02-01&to=2025-01-01',
    ];
    await Promise.all(
      bad.map(async (path) => {
        const res = await reportsRaw(admin.token, path);
        expect(res.status, path).toBe(UNPROCESSABLE);
        expect(res.headers.get('cache-control'), path).toBe(NO_STORE);
        ['Traceback', 'sqlalchemy', 'DROP TABLE', 'File "'].forEach((s) => expect(res.text, `${path} ${s}`).not.toContain(s));
      }),
    );
  });
});

// --- 5 · menú ------------------------------------------------------------------------------------------------------------------
test.describe('5 · menú del backoffice', () => {
  ([[PATH, true], ['/admin', false]] as const).forEach(([path, current]) => {
    test(`en ${path}: «Reportes» enlaza a la pantalla${current ? ', está activo' : ''} y no dice «Pronto»; clientes y auditoría sí`, async ({ page }) => {
      await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
      await asAdmin(page);
      await page.goto(`${BASE}${path}`);
      const nav = page.getByRole('navigation', { name: 'Administración' });
      const link = nav.getByRole('link', { name: 'Reportes' });
      await expect(link).toHaveAttribute('href', PATH);
      await expect(link).not.toContainText('Pronto');
      if (current) await expect(link).toHaveAttribute('aria-current', 'page');
      else await expect(link).not.toHaveAttribute('aria-current', 'page');
      const dead = nav.locator('[aria-disabled="true"]');
      await expect(dead).toHaveCount(SOON_MODULES);
      await expect(nav.getByRole('link', { name: 'Promociones' })).toHaveAttribute('href', '/admin/promociones'); // T-214
      await Promise.all(['Clientes', 'Auditoría'].map((l) => expect(nav.locator('li', { hasText: l }).locator('[aria-disabled="true"]')).toHaveCount(1)));
      (await dead.allInnerTexts()).forEach((t) => expect(squash(t).toLowerCase()).toContain('pronto')); // el rótulo va en mayúsculas por CSS
    });
  });
});

// --- 6 · accesibilidad, maquetación y teclado ---------------------------------------------------------------------------------
test.describe('6 · accesibilidad y maquetación', () => {
  [DESKTOP, MOBILE].forEach((width) => {
    test(`axe (WCAG 2.2 AA) a ${width} px en /admin/reportes con datos y el gráfico dibujado, y en el panel con el KPI`, async ({ page }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await openReports(page);
      await expect.poll(() => chartPainted(page), POLL).toBe(true);
      await expectNoA11yViolations(page);
      await page.goto(`${BASE}/admin`);
      await expect(kpi(page, 'Ventas del período')).toHaveAttribute('data-state', 'data');
      await expectNoA11yViolations(page);
    });
  });

  [SMALL, MOBILE, DESKTOP].forEach((width) => {
    test(`a ${width} px la página no se desplaza en horizontal (reportes por día con 59 filas, y panel)`, async ({ page }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await openReports(page);
      await expect.poll(() => chartPainted(page), POLL).toBe(true);
      expect(await overflow(page), `reportes a ${width}`).toBeLessThanOrEqual(NONE);
      await page.goto(`${BASE}/admin`);
      await expect(kpi(page, 'Ventas del período')).toBeVisible();
      expect(await overflow(page), `panel a ${width}`).toBeLessThanOrEqual(NONE);
    });
  });

  test('teclado: Tab llega a los filtros, Flecha cambia «Agrupar por», Intro aplica y un enlace de estado se abre con Intro', async ({ page }) => {
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await openReports(page);
    const group = page.getByLabel('Agrupar por');
    await tabTo(page, page.getByLabel('Desde'));
    await tabTo(page, group);
    await expect(group).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(group).toHaveValue('week');
    const apply = page.getByRole('button', { name: 'Aplicar' });
    await tabTo(page, apply);
    // T-207: el anillo de foco tiene una transición corta; una lectura puntual a mitad de ella (bajo carga) daba «none|0px|none». Se espera a que se asiente (como N-7 en t128).
    await expect
      .poll(() => apply.evaluate((el) => `${getComputedStyle(el).outlineStyle}|${getComputedStyle(el).outlineWidth}|${getComputedStyle(el).boxShadow}`), { message: 'el foco debe verse' })
      .not.toBe('none|0px|none');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL((u) => u.searchParams.get('group') === 'week');
    await expect(page.getByLabel('Agrupar por')).toHaveValue('week');
    const paid = page.getByRole('link', { name: 'Ver pedidos: Pagado' });
    await tabTo(page, paid);
    await expect(paid).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL((u) => u.pathname === '/admin/pedidos' && u.searchParams.get('status') === 'pagado');
  });
});
