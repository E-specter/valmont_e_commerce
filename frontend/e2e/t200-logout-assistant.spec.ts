import { expect, test, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';

// T-200 (b) · cerrar sesión borra el historial local del asistente (SPEC §11.6, D-057), con clientes y administrador reales (D-050): los usuarios
// `qa-t142-t200-*` los crea y borra esta suite. Se siembra en localStorage una clave de la familia `valmont.assistant.*` (dos cuentas) y otra
// ajena; al ENVIAR el formulario de /salir (en /cuenta, en el menú de administración y en el 403 del backoffice) las de la familia
// desaparecen y la ajena se conserva. Ninguna otra navegación ni envío de formulario las borra. Requiere `npm run db:start` y el backend en :8000.
// Solo escritorio (escribe datos); no se sirve en un navegador sin JavaScript: ahí no hay historial local que borrar.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const LANDING_TIMEOUT = 15_000;
const OK = 200;
const SEE_OTHER = 303;
const CONFLICT = 409;
const UNPROCESSABLE = 422;
const FORBIDDEN = 403;
const OWN = 'valmont.assistant.v1.t200own0000000a';
const OTHER_ACCOUNT = 'valmont.assistant.v1.t200oth0000000b';
const FOREIGN = 'valmont-t200.preferencia-ajena';
const SEED = '[]';
const FAMILY = [OWN, OTHER_ACCOUNT];
const PATHS = ['/relojes', '/carrito', '/cuenta/lista-de-deseos', '/cuenta/pedidos', '/nosotros', '/cuenta'];

let env: LiveEnv;
let customer: QaUser;
let admin: QaUser;

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  customer = await createQaUser(env, 't200-customer', 'customer');
  admin = await createQaUser(env, 't200-admin', 'admin');
});
test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  await deleteQaUser(env, customer);
  await deleteQaUser(env, admin);
});

// --- ayudantes -----------------------------------------------------------------------------------------------------
async function open(page: Page, user: QaUser, path: string): Promise<void> {
  await page.context().clearCookies();
  await page.context().addCookies(browserCookies(user.cookies));
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBeLessThan(FORBIDDEN + 1);
}
/** Siembra las tres claves en el origen del sitio (la página ya está abierta). */
const seed = (page: Page): Promise<void> =>
  page.evaluate(([own, other, foreign, value]) => {
    [own, other, foreign].forEach((k) => localStorage.setItem(k, value));
  }, [OWN, OTHER_ACCOUNT, FOREIGN, SEED]);
const keysOf = (page: Page): Promise<string[]> =>
  page.evaluate(() => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').sort());
/** Solo las claves sembradas por esta suite (el widget del asistente puede escribir otras propias, que aquí no importan). */
const mine = async (page: Page): Promise<string[]> => (await keysOf(page)).filter((k) => [...FAMILY, FOREIGN].includes(k));
const landedOn = (page: Page, path: string) =>
  expect.poll(() => {
    const u = new URL(page.url());
    return `${u.origin}${u.pathname}`;
  }, { timeout: LANDING_TIMEOUT }).toBe(`${BASE}${path}`);
const isLogout = (r: { request: () => { method: () => string }; url: () => string }): boolean => r.request().method() === 'POST' && new URL(r.url()).pathname === '/salir';

// --- cierre de sesión ----------------------------------------------------------------------------------------------
test.describe('«Cerrar sesión» borra el historial local del asistente', () => {
  test('desde /cuenta: desaparecen las claves valmont.assistant.* (de cualquier cuenta), la ajena se conserva y la sesión se cierra', async ({ page, context }) => {
    await open(page, customer, '/cuenta');
    await seed(page);
    expect(await mine(page)).toEqual([...FAMILY, FOREIGN].sort());
    const [res] = await Promise.all([page.waitForResponse(isLogout), page.getByRole('button', { name: 'Cerrar sesión' }).click()]);
    expect(res.status()).toBe(SEE_OTHER);
    await landedOn(page, '/');
    expect(await mine(page)).toEqual([FOREIGN]);
    expect((await context.cookies(BASE)).filter((c) => c.name.startsWith('sb-'))).toEqual([]);
  });

  test('desde el menú de usuario de administración', async ({ page }) => {
    await open(page, admin, '/admin');
    await seed(page);
    await page.locator('header button[popovertarget="menu-usuario"]').click();
    const [res] = await Promise.all([page.waitForResponse(isLogout), page.locator('#menu-usuario').getByRole('button', { name: 'Cerrar sesión' }).click()]);
    expect(res.status()).toBe(SEE_OTHER);
    await landedOn(page, '/');
    expect(await mine(page)).toEqual([FOREIGN]);
  });

  test('desde el 403 del backoffice (un cliente en /admin)', async ({ page }) => {
    await open(page, customer, '/admin');
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await seed(page);
    await Promise.all([page.waitForResponse(isLogout), page.getByRole('button', { name: 'Cerrar sesión' }).click()]);
    await landedOn(page, '/');
    expect(await mine(page)).toEqual([FOREIGN]);
  });
});

// --- lo demás no lo borra -----------------------------------------------------------------------------------------
test.describe('ninguna otra navegación ni envío de formulario borra el historial', () => {
  test('navegar por la tienda y la cuenta, recargar y volver atrás conserva las tres claves', async ({ page }) => {
    await open(page, customer, '/cuenta');
    await seed(page);
    const all = [...FAMILY, FOREIGN].sort();
    await PATHS.reduce<Promise<void>>(async (prev, path) => {
      await prev;
      await page.goto(`${BASE}${path}`);
      expect(await mine(page), path).toEqual(all);
    }, Promise.resolve());
    await page.reload();
    await page.goBack();
    expect(await mine(page)).toEqual(all);
  });

  test('enviar otro formulario (guardar el perfil en /cuenta, un POST) no las borra', async ({ page }) => {
    await open(page, customer, '/cuenta');
    await seed(page);
    const nameBox = page.locator('input[name="full_name"]');
    await nameBox.fill('Cliente QA Dos Mil');
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/cuenta'),
      page.getByRole('button', { name: 'Guardar' }).click(),
    ]);
    expect([SEE_OTHER, OK, CONFLICT, UNPROCESSABLE]).toContain(res.status());
    await page.waitForLoadState('load');
    expect(await mine(page)).toEqual([...FAMILY, FOREIGN].sort());
  });

  test('abrir y cerrar el menú de usuario sin enviar el cierre de sesión no las borra', async ({ page }) => {
    await open(page, admin, '/admin');
    await seed(page);
    await page.locator('header button[popovertarget="menu-usuario"]').click();
    await page.keyboard.press('Escape'); // se abre y se cierra el menú, sin enviar nada
    expect(await mine(page)).toEqual([...FAMILY, FOREIGN].sort());
  });
});
