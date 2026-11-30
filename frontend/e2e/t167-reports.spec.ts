import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { API, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { HOSTILE_NAME, STATUSES, startSite, startStub, type Mode, type Site, type Stub } from './helpers/t167';

// T-167 · /admin/reportes en el navegador. La SESIÓN es real (Supabase local) y el backend de reportes (T-162/T-163, aún sin integrar) es un
// stub propio (`helpers/t167.ts`) detrás del servidor de producción de Astro, para dibujar el gráfico de verdad, medir la maquetación y
// forzar fallos. El E2E contra el backend real es de T-169: aquí solo hay un humo que se omite si /api/v1/reports/sales no responde.
// Usuarios `qa-t142-t167-*`, borrados en afterAll. Una sola pasada (escritorio): el ancho se cambia dentro de las pruebas.
const PATH = '/admin/reportes';
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const FOUND = 302;
const OK = 200;
const FORBIDDEN = 403;
const NO_STORE = 'private, no-store';
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 360;
const HEIGHT = 900;
const TOUCH = 44;
const SIDEBAR = 260;
const SIDEBAR_TOLERANCE = 2;
const NONE = 0;
const ONE = 1;
const FOUR = 4;
const SOON_MODULES = 0; // T-226 habilitó «Clientes» y «Auditoría»: ya no queda ninguna entrada en «Pronto»
const RGBA = 4;
const EIGHT = 8;
const RATIO_LOW = 1.4;
const RATIO_HIGH = 2.4;
const SHOT_DIR = 'test-results';
const FIGMA_FRAME = '211:1107';
const WIDTHS = [DESKTOP, MOBILE, SMALL];

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let stub: Stub;
let site: Site;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas: una sola pasada (escritorio)');
});

test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't167-a', 'admin');
  customer = await createQaUser(env, 't167-c', 'customer');
  stub = await startStub();
  stub.roles.set(admin.token, 'admin');
  stub.roles.set(customer.token, 'customer');
  site = await startSite(stub.origin, env);
});

test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  site?.stop();
  await stub?.close();
  await Promise.all([deleteQaUser(env, admin), deleteQaUser(env, customer)]);
});

const as = async (context: BrowserContext, user: QaUser): Promise<void> =>
  context.addCookies(user.cookies.map((c) => ({ name: c.name, value: c.value, url: site.origin, httpOnly: true, sameSite: 'Lax' as const })));
const open = async (page: Page, query = '', mode: Mode = 'ok'): Promise<void> => {
  stub.setMode(mode);
  await page.goto(`${site.origin}${PATH}${query}`);
};
const noHorizontalScroll = (page: Page): Promise<{ scroll: number; client: number }> =>
  page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
const chartPainted = (page: Page): Promise<boolean> =>
  page.evaluate((RGBA) => {
    const c = document.querySelector('[data-sales-chart] canvas') as HTMLCanvasElement | null;
    if (!c || c.width === 0 || c.height === 0) return false;
    const data = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    return data ? data.some((v, i) => i % RGBA === RGBA - 1 && v > 0) : false;
  }, RGBA);

test.describe('sin sesión y con un cliente', () => {
  test('sin sesión → 302 al ingreso con next, privado, sin datos', async ({ request }) => {
    const res = await request.get(`${site.origin}${PATH}?group=week`, { maxRedirects: 0 });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?group=week`)}`);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    expect(await res.text()).not.toContain('Valmont Aurora');
  });

  test('un cliente ve «Sin permiso» (403) y NINGUNA llamada a reportes', async ({ page, context }) => {
    await as(context, customer);
    const before = stub.reportHits().length;
    stub.setMode('ok');
    const res = await page.goto(`${site.origin}${PATH}`);
    expect(res?.status()).toBe(FORBIDDEN);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { name: /no tienes permiso/i }).first()).toBeVisible();
    expect(stub.reportHits().length).toBe(before);
    await expect(page.getByText('Valmont Aurora')).toHaveCount(NONE);
    await expect(page.locator('canvas')).toHaveCount(NONE);
  });

  test('un 401 del API de reportes cierra la sesión y lleva al ingreso', async ({ page, context }) => {
    await as(context, admin);
    await open(page, '?sort=revenue', 'unauth');
    await expect(page).toHaveURL(new RegExp(`/ingresar\\?next=${encodeURIComponent(`${PATH}?sort=revenue`).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  });

  test('un 403 del API de reportes muestra «Sin permiso» sin datos', async ({ page, context }) => {
    await as(context, admin);
    await open(page, '', 'forbidden');
    await expect(page.getByRole('heading', { name: /no tienes permiso/i }).first()).toBeVisible();
    await expect(page.getByText('Valmont Aurora')).toHaveCount(NONE);
  });
});

test.describe('administrador: datos y gráfico', () => {
  test.beforeEach(async ({ context }) => as(context, admin));

  test('1440: 200 privado, h1, menú «Reportes» activo sin «Pronto», KPI, gráfico PINTADO y tabla equivalente visible', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    stub.setMode('ok');
    const res = await page.goto(`${site.origin}${PATH}`);
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1, name: 'Reportes' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Administración' });
    const link = nav.getByRole('link', { name: /Reportes/ });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link).toHaveAttribute('href', PATH);
    await expect(link).not.toContainText('Pronto');
    // T-212 y T-214 habilitaron «Inventario» y «Promociones»: T-226 habilitó «Clientes» y «Auditoría»: ninguna sigue «Pronto».
    await expect(nav.locator('[aria-disabled="true"]')).toHaveCount(SOON_MODULES);
    await expect(nav.getByRole('link', { name: 'Promociones' })).toHaveAttribute('href', '/admin/promociones');
    await Promise.all(['Clientes', 'Auditoría'].map((l) => expect(nav.getByRole('link', { name: l })).toBeVisible())); // T-226: habilitadas
    await expect(page.locator('.kpi')).toHaveCount(FOUR);
    const figure = page.locator('[data-sales-chart]');
    await expect(figure).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => chartPainted(page), { timeout: 15_000 }).toBe(true);
    const canvas = figure.locator('canvas');
    await expect(canvas).toHaveAttribute('role', 'img');
    expect(((await canvas.getAttribute('aria-label')) ?? '').length).toBeGreaterThan(NONE);
    const table = page.getByRole('table', { name: 'Detalle por período' });
    await expect(table).toBeVisible();
    expect(await table.locator('tbody tr').count()).toBeGreaterThan(NONE);
    expect(errors).toEqual([]);
  });

  test('el chunk de Chart.js se pide SOLO en /admin/reportes (y no en el panel ni en la tienda)', async ({ page }) => {
    const chartRequests: string[] = [];
    page.on('request', (r) => /\/_astro\/chart\.[^/]+\.js/.test(r.url()) && chartRequests.push(r.url()));
    stub.setMode('ok');
    await page.goto(`${site.origin}${PATH}`);
    await expect.poll(() => chartRequests.length, { timeout: 15_000 }).toBeGreaterThan(NONE);
    chartRequests.length = NONE;
    await page.goto(`${site.origin}/admin/pedidos`);
    await page.goto(`${site.origin}/nosotros`);
    await page.goto(`${site.origin}/`);
    expect(chartRequests).toEqual([]);
  });

  test('datos hostiles: el nombre con </script><script> es texto; no rompe ni ejecuta nada', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await open(page);
    await expect(page.getByText(HOSTILE_NAME, { exact: false }).first()).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__pwn)).toBeUndefined();
    await expect(page.locator('[data-sales-chart]')).toBeVisible({ timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test('el top: «No disponible» solo en el borrador y enlaces a /admin/productos/{id}', async ({ page }) => {
    await open(page);
    const rows = page.getByRole('table', { name: 'Relojes más vendidos' }).locator('tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(NONE)).not.toContainText('No disponible');
    await expect(rows.nth(ONE)).toContainText('No disponible');
    await expect(rows.nth(ONE).getByRole('link')).toHaveAttribute('href', '/admin/productos/0b0b0b0b-1111-4222-8333-444455556666');
  });

  test('pedidos por estado: 8 enlaces a /admin/pedidos con status y el rango de la respuesta', async ({ page }) => {
    await open(page, '?from=2026-11-01&to=2026-11-28');
    const links = page.getByRole('table', { name: 'Pedidos por estado' }).locator('tbody a');
    await expect(links).toHaveCount(EIGHT);
    const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    hrefs.forEach((h, i) => {
      const u = new URL(h, site.origin);
      expect(u.pathname).toBe('/admin/pedidos');
      expect(u.searchParams.get('status')).toBe(STATUSES[i]);
      expect(u.searchParams.get('created_from')).toBe('2026-11-01');
      expect(u.searchParams.get('created_to')).toBe('2026-11-28');
    });
  });

  test('filtros: el formulario GET pone from, to, group y sort en la URL y el backend los recibe', async ({ page }) => {
    await open(page);
    await page.getByLabel('Desde').fill('2026-10-01');
    await page.getByLabel('Hasta').fill('2026-10-31');
    await page.getByLabel('Agrupar por').selectOption('week');
    await page.getByLabel('Ordenar el top por').selectOption('revenue');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page).toHaveURL(/from=2026-10-01&to=2026-10-31&group=week&sort=revenue/);
    const hits = stub.reportHits().slice(-3);
    expect(hits.map((h) => h.path).sort()).toEqual(['/reports/orders-by-status', '/reports/sales', '/reports/top-products']);
    expect(hits.find((h) => h.path === '/reports/sales')?.query).toEqual({ from: '2026-10-01', to: '2026-10-31', group: 'week' });
    await expect(page.getByLabel('Desde')).toHaveValue('2026-10-01');
    await expect(page.getByLabel('Agrupar por')).toHaveValue('week');
    await page.getByRole('link', { name: 'Limpiar' }).click();
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));
  });

  test('422 de fechas: aviso junto a «Hasta» (aria-invalid) y los bloques sin datos', async ({ page }) => {
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await open(page, '?from=2025-01-01&to=2026-11-28');
    const to = page.getByLabel('Hasta');
    await expect(to).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('El rango máximo es de 366 días.')).toBeVisible();
    await expect(page.locator('main tbody tr')).toHaveCount(NONE);
    await expect(page.locator('canvas')).toHaveCount(NONE);
    const color = await to.evaluate((el) => getComputedStyle(el.closest('.field') ?? el).getPropertyValue('--field-border') || getComputedStyle(el).borderTopColor);
    expect(color.length).toBeGreaterThan(NONE);
    await expectNoA11yViolations(page);
    await open(page, '?from=2026-11-28&to=2026-11-01');
    await expect(page.getByText('La fecha final debe ser igual o posterior a la inicial.')).toBeVisible();
  });

  test('bloques independientes: el top falla (503) y lo demás sigue; «Reintentar» recarga con los mismos filtros', async ({ page }) => {
    await open(page, '?group=month', 'top-503');
    await expect(page.getByRole('table', { name: 'Detalle por período' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Pedidos por estado' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Relojes más vendidos' })).toHaveCount(NONE);
    const retry = page.getByRole('link', { name: 'Reintentar' });
    await expect(retry).toHaveCount(ONE);
    await expect(retry).toHaveAttribute('href', /group=month/);
    stub.setMode('ok');
    await retry.click();
    await expect(page.getByRole('table', { name: 'Relojes más vendidos' })).toBeVisible();
  });

  test('la red del backend cae solo para ventas: 200, «Reintentar» en ese bloque y sin trazas', async ({ page }) => {
    const res = await (async () => {
      stub.setMode('sales-network');
      return page.goto(`${site.origin}${PATH}`);
    })();
    expect(res?.status()).toBe(OK);
    await expect(page.getByRole('link', { name: 'Reintentar' })).toHaveCount(ONE);
    await expect(page.getByRole('table', { name: 'Relojes más vendidos' })).toBeVisible();
    const html = await page.content();
    ['ECONNRESET', 'socket hang up', 'TypeError', '127.0.0.1', 'Bearer'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('sin ventas: «Sin ventas en el período», sin gráfico, y los 8 estados en 0', async ({ page }) => {
    await open(page, '', 'empty');
    await expect(page.getByText('Sin ventas en el período').first()).toBeVisible();
    await expect(page.locator('[data-sales-chart]')).toHaveCount(NONE);
    await expect(page.getByRole('table', { name: 'Pedidos por estado' }).locator('tbody tr')).toHaveCount(EIGHT);
  });
});

test.describe('administrador: maquetación y accesibilidad', () => {
  test.beforeEach(async ({ context }) => as(context, admin));

  for (const width of [DESKTOP, MOBILE]) {
    test(`axe (WCAG 2.2 AA) a ${width} px con datos, con el gráfico dibujado`, async ({ page }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await open(page);
      await expect.poll(() => chartPainted(page), { timeout: 15_000 }).toBe(true);
      await expectNoA11yViolations(page);
    });
  }

  test('axe en los estados vacío y de error parcial, a 375', async ({ page }) => {
    await page.setViewportSize({ width: MOBILE, height: HEIGHT });
    await open(page, '', 'empty');
    await expectNoA11yViolations(page);
    await open(page, '', 'top-503');
    await expectNoA11yViolations(page);
  });

  for (const width of WIDTHS) {
    test(`a ${width} px la PÁGINA no se desplaza en horizontal (las tablas se desplazan dentro)`, async ({ page }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await open(page, '?from=2026-01-01&to=2026-11-28');
      await expect.poll(() => chartPainted(page), { timeout: 15_000 }).toBe(true);
      const m = await noHorizontalScroll(page);
      expect(m.scroll).toBeLessThanOrEqual(m.client);
      // Las regiones con tabla ancha son enfocables y desplazables por dentro.
      const regions = await page.locator('main [role="region"]').evaluateAll((els) => els.map((e) => ({ tab: e.getAttribute('tabindex'), over: getComputedStyle(e).overflowX })));
      expect(regions.length).toBeGreaterThanOrEqual(ONE);
      regions.forEach((r) => {
        expect(r.tab).toBe('0');
        expect(['auto', 'scroll']).toContain(r.over);
      });
    });
  }

  test('a 375 px los controles tienen objetivos táctiles de 44 px (también los enlaces de las tablas, como en el listado de pedidos)', async ({ page }) => {
    await page.setViewportSize({ width: MOBILE, height: HEIGHT });
    await open(page);
    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll('main button, main input:not([type="hidden"]), main select, main a')]
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .map((e) => {
          const r = e.getBoundingClientRect();
          const tag = e.tagName.toLowerCase();
          return { tag, name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), inTable: Boolean(e.closest('table')) && tag === 'a' && !e.hasAttribute('aria-label') };
        }),
    );
    const small = boxes.filter((b) => b.h < TOUCH || (!b.inTable && b.w < TOUCH)).map((b) => `${b.tag} «${b.name}» ${b.w}×${b.h}${b.inTable ? ' (en tabla)' : ''}`);
    expect(small, 'objetivos táctiles menores de 44 px').toEqual([]);
  });

  test('a 375 px «Reintentar» (bloque en error) y los controles de la página con error miden 44 px', async ({ page }) => {
    await page.setViewportSize({ width: MOBILE, height: HEIGHT });
    await open(page, '', 'top-503');
    const retry = page.getByRole('link', { name: 'Reintentar' });
    await expect(retry).toHaveCount(ONE);
    const box = (await retry.boundingBox())!;
    expect(box.height, 'alto de «Reintentar»').toBeGreaterThanOrEqual(TOUCH);
    const small = await page.evaluate((min) =>
      [...document.querySelectorAll('main button, main input:not([type="hidden"]), main select, main a')]
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .map((e) => ({ name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 40), h: Math.round(e.getBoundingClientRect().height) }))
        .filter((b) => b.h < min)
        .map((b) => `${b.name} ${b.h}`), TOUCH);
    expect(small).toEqual([]);
  });

  test('maquetación a 1440 frente al frame `bo/06-reportes` (211:1107): barra lateral, 4 KPI en fila, gráfico y detalle apilados, top 1,87:1 con estados', async ({ page }, info) => {
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await open(page);
    await expect.poll(() => chartPainted(page), { timeout: 15_000 }).toBe(true);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const sidebar = await box('#menu-admin');
    expect(Math.abs(sidebar.width - SIDEBAR)).toBeLessThanOrEqual(SIDEBAR_TOLERANCE);
    const kpis = await page.locator('.kpi').evaluateAll((els) => els.map((e) => ({ x: Math.round(e.getBoundingClientRect().x), y: Math.round(e.getBoundingClientRect().y), w: Math.round(e.getBoundingClientRect().width) })));
    expect(new Set(kpis.map((k) => k.y)).size).toBe(ONE);
    expect(new Set(kpis.map((k) => k.w)).size).toBeLessThanOrEqual(2);
    const order = await page.evaluate(() => {
      const top = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? NaN;
      const byCaption = (t: string) => ([...document.querySelectorAll('h2')].find((h) => h.textContent?.includes(t))?.getBoundingClientRect().top ?? NaN);
      return { form: top('main form'), kpi: top('.kpi'), chart: top('[data-sales-chart]'), detail: byCaption('Detalle por período'), top: byCaption('Relojes más vendidos'), status: byCaption('Pedidos por estado') };
    });
    expect(order.form).toBeLessThan(order.kpi);
    expect(order.kpi).toBeLessThan(order.chart);
    expect(order.chart).toBeLessThan(order.detail);
    expect(order.detail).toBeLessThan(order.top);
    expect(Math.abs(order.top - order.status)).toBeLessThanOrEqual(ONE + ONE); // lado a lado
    const topW = (await page.getByRole('table', { name: 'Relojes más vendidos' }).boundingBox())!.width;
    const statusW = (await page.getByRole('table', { name: 'Pedidos por estado' }).boundingBox())!.width;
    expect(topW / statusW).toBeGreaterThan(RATIO_LOW);
    expect(topW / statusW).toBeLessThan(RATIO_HIGH);
    const path = `${SHOT_DIR}/t167-reportes-${DESKTOP}.png`;
    await page.screenshot({ path, fullPage: true });
    await info.attach(`captura 1440 (frame ${FIGMA_FRAME})`, { path, contentType: 'image/png' });
  });

  test('a 375 px los KPI se apilan, el gráfico cabe y hay captura (frame móvil 213:1707)', async ({ page }, info) => {
    await page.setViewportSize({ width: MOBILE, height: HEIGHT });
    await open(page);
    await expect.poll(() => chartPainted(page), { timeout: 15_000 }).toBe(true);
    const ys = await page.locator('.kpi').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
    expect(new Set(ys).size).toBeGreaterThan(ONE);
    const chart = (await page.locator('[data-sales-chart]').boundingBox())!;
    expect(chart.x + chart.width).toBeLessThanOrEqual(MOBILE);
    const path = `${SHOT_DIR}/t167-reportes-${MOBILE}.png`;
    await page.screenshot({ path, fullPage: true });
    await info.attach('captura 375 (frame 213:1707)', { path, contentType: 'image/png' });
  });
});

test.describe('administrador: sin JavaScript y con movimiento reducido', () => {
  test('sin JavaScript la página llega completa por SSR: tablas visibles y gráfico oculto', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: DESKTOP, height: HEIGHT } });
    await as(context, admin);
    const page = await context.newPage();
    stub.setMode('ok');
    await page.goto(`${site.origin}${PATH}`);
    await expect(page.getByRole('table', { name: 'Detalle por período' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Relojes más vendidos' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Pedidos por estado' })).toBeVisible();
    await expect(page.locator('.kpi')).toHaveCount(FOUR);
    await expect(page.locator('[data-sales-chart]')).toBeHidden();
    await context.close();
  });

  test('con prefers-reduced-motion: reduce el gráfico se dibuja igual (sin animar) y la tabla sigue visible', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: DESKTOP, height: HEIGHT } });
    await as(context, admin);
    const page = await context.newPage();
    stub.setMode('ok');
    await page.goto(`${site.origin}${PATH}`);
    await expect.poll(() => chartPainted(page), { timeout: 15_000 }).toBe(true);
    await expect(page.getByRole('table', { name: 'Detalle por período' })).toBeVisible();
    await context.close();
  });

  test('si falla la carga de chart.js el gráfico no aparece y la tabla sigue siendo la lectura completa', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: DESKTOP, height: HEIGHT } });
    await as(context, admin);
    await context.route(/\/_astro\/chart\.[^/]+\.js/, (route) => route.abort());
    const page = await context.newPage();
    stub.setMode('ok');
    await page.goto(`${site.origin}${PATH}`);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-sales-chart]')).toBeHidden();
    await expect(page.getByRole('table', { name: 'Detalle por período' })).toBeVisible();
    await context.close();
  });
});

// Humo con el backend REAL: se omite mientras /api/v1/reports/sales no exista (T-162/T-163). El flujo completo es de T-169.
test.describe('humo con el backend real', () => {
  test('el administrador real ve /admin/reportes con datos del servidor', async ({ page, context }) => {
    const probe = await fetch(`${API}/api/v1/reports/sales`, { headers: { authorization: `Bearer ${admin.token}` } }).catch(() => null);
    test.skip(!probe || probe.status === 404, 'el backend no sirve /api/v1/reports/sales todavía (T-162/T-163)');
    const base = `http://localhost:${process.env.E2E_PORT ?? '4321'}`;
    await context.addCookies(admin.cookies.map((c) => ({ name: c.name, value: c.value, url: base, httpOnly: true, sameSite: 'Lax' as const })));
    const res = await page.goto(`${base}${PATH}`);
    expect(res?.status()).toBe(OK);
    await expect(page.getByRole('heading', { level: 1, name: 'Reportes' })).toBeVisible();
    await expectNoA11yViolations(page);
  });
});
