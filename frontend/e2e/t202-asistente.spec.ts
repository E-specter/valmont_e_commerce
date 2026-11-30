import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { startSite, startStub, type Mode, type Site, type Stub } from './helpers/t202';

// T-202 · /admin/asistente en el navegador. La SESIÓN es real (Supabase local) y el endpoint de la guía (T-201, aún sin integrar en `main`)
// es un stub propio (`helpers/t202.ts`) detrás del servidor de producción de Astro. El E2E contra el backend real queda pendiente de T-201.
// Usuarios `qa-t142-t202-*`, borrados en afterAll. Una sola pasada (escritorio): el ancho se cambia dentro de las pruebas.
const PATH = '/admin/asistente';
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const FOUND = 302;
const OK = 200;
const FORBIDDEN = 403;
const UNAVAILABLE = 503;
const NO_STORE = 'private, no-store';
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 900;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const NINE = 9;
const WIDTHS = [DESKTOP, MOBILE, SMALL];
const H3 = 3;
const SOON_MODULES = 0; // T-226 habilitó «Clientes» y «Auditoría»: ya no queda ninguna entrada en «Pronto»
// Acepta "No tienes permiso"; rechaza "Sin acceso".
// https://regex101.com/?regex=no%20tienes%20permiso&flags=i&testString=No%20tienes%20permiso
const NO_PERMISSION = /no tienes permiso/i;
// Acepta "Administración no disponible"; rechaza "Asistente".
// https://regex101.com/?regex=no%20disponible&flags=i&testString=Administraci%C3%B3n%20no%20disponible
const UNAVAILABLE_TITLE = /no disponible/i;
// Acepta "Asistente"; rechaza "Reportes".
// https://regex101.com/?regex=Asistente&testString=Asistente
const ASSISTANT_LINK = /Asistente/;
// Acepta "La guía está vacía"; rechaza "no es válido".
// https://regex101.com/?regex=vac%5Bi%C3%AD%5Da&flags=i&testString=La%20gu%C3%ADa%20est%C3%A1%20vac%C3%ADa
const REASON_EMPTY = /vac[ií]a/i;
// Acepta "no es válido"; rechaza "está vacía".
// https://regex101.com/?regex=no%20es%20v%5Ba%C3%A1%5Dlid&flags=i&testString=no%20es%20v%C3%A1lido
const REASON_INVALID = /no es v[aá]lid/i;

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
  admin = await createQaUser(env, 't202-a', 'admin');
  customer = await createQaUser(env, 't202-c', 'customer');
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
const open = async (page: Page, mode: Mode = 'ok') => {
  stub.setMode(mode);
  return page.goto(`${site.origin}${PATH}`);
};
const noHorizontalScroll = (page: Page): Promise<{ scroll: number; client: number }> =>
  page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));

test.describe('sin sesión y con un cliente', () => {
  test('sin sesión → 302 al ingreso con next, privado, sin datos', async ({ request }) => {
    const res = await request.get(`${site.origin}${PATH}`, { maxRedirects: 0 });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(PATH)}`);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    expect(await res.text()).not.toContain('Resistencia al agua');
  });

  test('un cliente ve «Sin permiso» (403), la guía NO se pide y su menú no ofrece «Asistente»', async ({ page, context }) => {
    await as(context, customer);
    const before = stub.guideHits().length;
    stub.setMode('ok');
    const res = await page.goto(`${site.origin}${PATH}`);
    expect(res?.status()).toBe(FORBIDDEN);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { name: NO_PERMISSION }).first()).toBeVisible();
    expect(stub.guideHits().length).toBe(before);
    await expect(page.getByText('Resistencia al agua')).toHaveCount(NONE);
    await expect(page.getByText('Gerente de Prueba')).toHaveCount(NONE);
    await expect(page.getByRole('link', { name: ASSISTANT_LINK })).toHaveCount(NONE);
  });

  test('un 401 de la guía cierra la sesión y lleva al ingreso con next', async ({ page, context }) => {
    await as(context, admin);
    await open(page, 'unauth');
    await expect(page).toHaveURL((u) => u.pathname === '/ingresar' && u.searchParams.get('next') === PATH);
  });

  test('un 403 de la guía muestra «Sin permiso» sin datos', async ({ page, context }) => {
    await as(context, admin);
    await open(page, 'forbidden');
    await expect(page.getByRole('heading', { name: NO_PERMISSION }).first()).toBeVisible();
    await expect(page.getByText('Resistencia al agua')).toHaveCount(NONE);
  });

  test.describe('fallos del servicio', () => {
    (['unavailable', 'network', 'bad-shape'] as const).forEach((mode) => {
      test(`${mode}: «No disponible» (503) y nada de la guía ni de la traza`, async ({ page, context }) => {
        await as(context, admin);
        const res = await open(page, mode);
        expect(res?.status()).toBe(UNAVAILABLE);
        await expect(page.getByRole('heading', { name: UNAVAILABLE_TITLE }).first()).toBeVisible();
        const body = await page.content();
        ['Resistencia al agua', 'MSG-DEL-BACKEND-QX', 'invalid_response', 'ECONNRESET', 'stack'].forEach((w) => expect(body).not.toContain(w));
      });
    });
  });
});

test.describe('administrador: la guía', () => {
  test.beforeEach(async ({ context }) => as(context, admin));

  test('1440: 200 privado, h1, «Asistente» activo sin «Pronto», estado «Vigente», datos de aprobación, secciones y nota', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    const res = await open(page);
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Asistente');
    const nav = page.getByRole('navigation', { name: 'Administración' });
    await expect(nav.getByRole('listitem')).toHaveCount(NINE);
    const link = nav.getByRole('link', { name: ASSISTANT_LINK });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link).toHaveAttribute('href', PATH);
    await expect(link).not.toContainText('Pronto');
    // T-212 y T-214 habilitaron «Inventario» y «Promociones»: T-226 habilitó «Clientes» y «Auditoría»: ninguna sigue «Pronto».
    await expect(nav.locator('[aria-disabled="true"]')).toHaveCount(SOON_MODULES);
    await expect(nav.getByRole('link', { name: 'Promociones' })).toHaveAttribute('href', '/admin/promociones');
    await Promise.all(['Clientes', 'Auditoría'].map((l) => expect(nav.getByRole('link', { name: l })).toBeVisible())); // T-226: habilitadas
    const main = page.locator('main');
    await expect(main).toContainText('Vigente');
    await expect(main).not.toContainText('Pendiente');
    await expect(main).toContainText('v1-e2e');
    await expect(main).toContainText('Gerente de Prueba');
    await expect(main).toContainText('28 de noviembre de 2026');
    await expect(main.getByRole('heading', { level: H3 })).toHaveText(['Resistencia al agua', 'Servicio periódico']);
    await expect(main).toContainText('Esta guía se actualiza con una nueva versión revisada; el asistente responde solo con este texto.');
    expect(errors).toEqual([]);
  });

  test('los saltos de línea del cuerpo se ven como dos líneas distintas', async ({ page }) => {
    await open(page);
    const lines = await page.locator('main li').first().locator('.body').evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
    });
    expect(lines).toBeGreaterThanOrEqual(TWO);
  });

  ([
    ['empty', REASON_EMPTY],
    ['invalid', REASON_INVALID],
  ] as const).forEach(([mode, reason]) => {
    test(`pendiente (${mode}): «Pendiente» con su motivo, datos en «—» y sin secciones`, async ({ page }) => {
      const res = await open(page, mode);
      expect(res?.status()).toBe(OK);
      const main = page.locator('main');
      await expect(main).toContainText('Pendiente');
      await expect(main).not.toContainText('Vigente');
      await expect(main).toContainText(reason);
      await expect(main.locator('dd')).toHaveText(['—', '—', '—']);
      await expect(main.getByRole('heading', { level: H3 })).toHaveCount(NONE);
    });
  });

  test('el texto hostil de la API sale como texto: no hay script ni imagen inyectados y no se ejecuta nada', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await open(page, 'hostile');
    await expect(page.locator('main')).toContainText('window.__pwn=1');
    await expect(page.locator('main script, main img, [onerror]')).toHaveCount(NONE);
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('solo lectura: no hay formularios, campos ni botones en el contenido', async ({ page }) => {
    await open(page);
    await expect(page.locator('main').locator('form, input, textarea, select, button')).toHaveCount(NONE);
  });

  test('cada visita pide la guía de nuevo (no se sirve de caché) con el Bearer de la sesión', async ({ page }) => {
    await open(page);
    const before = stub.guideHits().length;
    await open(page);
    const hits = stub.guideHits();
    expect(hits.length).toBe(before + ONE);
    expect(hits[hits.length - ONE].auth).toBe(`Bearer ${admin.token}`);
  });
});

test.describe('administrador: maquetación y accesibilidad', () => {
  test.beforeEach(async ({ context }) => as(context, admin));

  [DESKTOP, MOBILE].forEach((width) => {
    (['ok', 'empty', 'invalid', 'hostile'] as const).forEach((mode) => {
      test(`axe (WCAG 2.2 AA) a ${width} px en el estado ${mode}`, async ({ page }) => {
        await page.setViewportSize({ width, height: HEIGHT });
        await open(page, mode);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoA11yViolations(page);
      });
    });
  });

  test('orden de encabezados en el navegador: un h1, luego h2 (Estado, Secciones) y h3 por sección', async ({ page }) => {
    await open(page);
    const levels = await page.locator('main h1, main h2, main h3').evaluateAll((els) => els.map((e) => e.tagName));
    expect(levels.filter((l) => l === 'H1')).toHaveLength(ONE);
    const h2 = await page.locator('main h2').allTextContents();
    expect(h2.map((t) => t.trim())).toEqual(['Estado', 'Secciones']);
  });

  WIDTHS.forEach((width) => {
    test(`a ${width} px la PÁGINA no se desplaza en horizontal, ni con una palabra larguísima de la API`, async ({ page }) => {
      await page.setViewportSize({ width, height: HEIGHT });
      await open(page, 'long');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const m = await noHorizontalScroll(page);
      const wide = await page.locator('main *').evaluateAll((els, limit) =>
        els.filter((e) => e.getBoundingClientRect().right > limit).map((e) => `${e.tagName.toLowerCase()}.${e.className}`), m.client);
      expect(wide, 'elementos que se salen del ancho').toEqual([]);
      expect(m.scroll).toBeLessThanOrEqual(m.client);
    });
  });
});
