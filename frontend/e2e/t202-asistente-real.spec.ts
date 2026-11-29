import { expect, test, type BrowserContext } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { startSite, type Site } from './helpers/t202';

// T-202 · /admin/asistente de punta a punta contra el BACKEND REAL (T-201, GET /api/v1/admin/assistant/care-guide) y la guía real (T-199).
// Se omite si no se declara E2E_REAL_API (URL del backend que ya tiene la ruta; `helpers/admin.ts` debe usar el mismo: API_BASE_URL igual).
// Sesión real de Supabase local con usuarios `qa-t142-t202r-*` (borrados en afterAll); el servidor de Astro es el de producción (`npm run build`).
const PATH = '/admin/asistente';
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const SECTIONS = 12;
const NINE = 9;
const OK = 200;
const FORBIDDEN = 403;
const FOUND = 302;
// Acepta "No tienes permiso"; rechaza "Sin acceso".
// https://regex101.com/?regex=no%20tienes%20permiso&flags=i&testString=No%20tienes%20permiso
const NO_PERMISSION = /no tienes permiso/i;
const DESKTOP = 1440;
const MOBILE = 375;
const HEIGHT = 900;
const NO_STORE = 'private, no-store';
const apiBase = process.env.E2E_REAL_API ?? '';

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let site: Site;
let admin: QaUser;
let customer: QaUser;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas: una sola pasada (escritorio)');
  test.skip(!apiBase, 'sin E2E_REAL_API no se prueba contra el backend real');
});

test.beforeAll(async () => {
  if (!apiBase) return;
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't202r-a', 'admin');
  customer = await createQaUser(env, 't202r-c', 'customer');
  site = await startSite(apiBase, env);
});

test.afterAll(async () => {
  site?.stop();
  await Promise.all([deleteQaUser(env, admin), deleteQaUser(env, customer)]);
});

const as = async (context: BrowserContext, user: QaUser): Promise<void> =>
  context.addCookies(user.cookies.map((c) => ({ name: c.name, value: c.value, url: site.origin, httpOnly: true, sameSite: 'Lax' as const })));

test.describe('administrador con la guía real', () => {
  test('1440: vigente, firmada por el gerente, con la fecha larga y las 12 secciones; menú activo; sin errores de consola', async ({ page, context }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await as(context, admin);
    const res = await page.goto(`${site.origin}${PATH}`);
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    const main = page.locator('main');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Asistente');
    await expect(main).toContainText('Vigente');
    await expect(main).not.toContainText('Pendiente');
    await expect(main).toContainText('Victor Valmont, Gerente');
    await expect(main).toContainText('28 de noviembre de 2026');
    await expect(main.locator('ol > li')).toHaveCount(SECTIONS);
    await expect(main.locator('dd').first()).not.toHaveText('—');
    const nav = page.getByRole('navigation', { name: 'Administración' });
    await expect(nav.getByRole('listitem')).toHaveCount(NINE);
    await expect(nav.getByRole('link', { name: 'Asistente' })).toHaveAttribute('aria-current', 'page');
    expect(errors).toEqual([]);
  });

  [DESKTOP, MOBILE].forEach((width) => {
    test(`axe (WCAG 2.2 AA) a ${width} px con la guía real y sin desplazamiento horizontal de la página`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await as(context, admin);
      await page.goto(`${site.origin}${PATH}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoA11yViolations(page);
      const m = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(m.scroll).toBeLessThanOrEqual(m.client);
    });
  });

  test('sin sesión no se ve nada: 302 al ingreso', async ({ request }) => {
    const res = await request.get(`${site.origin}${PATH}`, { maxRedirects: 0 });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(PATH)}`);
  });
});

test.describe('comprador', () => {
  test('recibe «Sin permiso» (403) del backend real y no ve la guía ni el menú de administración', async ({ page, context }) => {
    await as(context, customer);
    const res = await page.goto(`${site.origin}${PATH}`);
    expect(res?.status()).toBe(FORBIDDEN);
    await expect(page.getByRole('heading', { name: NO_PERMISSION }).first()).toBeVisible();
    await expect(page.getByText('Victor Valmont')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Asistente' })).toHaveCount(0);
  });
});
