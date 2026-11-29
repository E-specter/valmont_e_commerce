import { expect, test, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import {
  ASESOR, INFO, NONE, ONE, ORDERS, PANEL_EVENT, RECOMMEND, TASTES, expectOpenWithFocusInside, launcher, mockAssistant, overflowX, probeControls,
  recordEvents, say, smallTargets, windowOf, type Probe, type SentBody,
} from './helpers/t190';

// T-190 · E2E del bloque «Asistente VALMONT» de /cuenta (CA-ASSISTANT-42, UC-11, RF11.03; SPEC §11.3, §11.5, §11.8) con un cliente `qa-t142-t190-*` real
// (Supabase local y backend en :8000; solo lectura, salvo guardar el nombre del propio usuario de prueba, que se borra al terminar). Cada acceso abre el
// widget con su modo o su panel (evento `valmont:assistant:open` en `document`), «Mis gustos» pide el panel, «Consultar con un asesor» enlaza a
// /nosotros#contacto, y la página sigue funcionando sin JavaScript. El estado del asistente se simula en el navegador (el flujo con el proveedor
// simulado es T-191). Requiere `npm run db:start`.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 120_000;
const TEST_TIMEOUT = 120_000;
const SMALL_W = 360;
const SMALL_H = 740;
const PHONE = { width: SMALL_W, height: SMALL_H };
const FOUND = 302;
const LOGIN_REDIRECT = '/ingresar?next=%2Fcuenta';
const NEW_NAME = 'Ana QA Torres';
const BLOCK_TITLE = 'Asistente VALMONT';
// Acepta la URL de Nosotros con su ancla de contacto: "http://localhost:4321/nosotros#contacto" casa; "http://localhost:4321/nosotros" no.
// https://regex101.com/?regex=%5C%2Fnosotros%23contacto%24&flags=
const CONTACT_URL = /\/nosotros#contacto$/;
// Acepta las URL del asistente o del backend: "/bff/assistant/state" y "http://127.0.0.1:8000/api/v1/cart" casan; "/relojes" no.
// https://regex101.com/?regex=%5C%2Fbff%5C%2Fassistant%5C%2F%7C127%5C.0%5C.0%5C.1%3A8000&flags=
const ASSISTANT_OR_BACKEND = /\/bff\/assistant\/|127\.0\.0\.1:8000/;
// Acepta la URL tras guardar: "http://localhost:4321/cuenta?guardado=1" casa; "http://localhost:4321/cuenta" no.
// https://regex101.com/?regex=%5C%2Fcuenta%5C%3Fguardado%3D1%24&flags=
const SAVED_URL = /\/cuenta\?guardado=1$/;
// Acepta la URL del ingreso con retorno a Mi cuenta: "http://localhost:4321/ingresar?next=%2Fcuenta" casa; "http://localhost:4321/registro" no.
// https://regex101.com/?regex=%5C%2Fingresar%5C%3Fnext%3D%252Fcuenta%24&flags=
const LOGIN_URL = /\/ingresar\?next=%2Fcuenta$/;
// Acepta un slug de producto: "valmont-aurora-40" casa; "../admin" no.
// https://regex101.com/?regex=%5E%5Ba-z0-9-%5D%7B1%2C100%7D%24&flags=
const SLUG = /^[a-z0-9-]{1,100}$/;
// Acepta un destino interno: "/relojes" casa; "//evil.test" no.
// https://regex101.com/?regex=%5E%2F(%3F!%2F)&flags=
const INTERNAL = /^\/(?!\/)/;
// Acepta el aviso de guardado: "Datos guardados" casa; "No pudimos guardar" no.
// https://regex101.com/?regex=datos%20guardados&flags=i
const SAVED = /datos guardados/i;
// Acepta el botón de guardar el perfil: "Guardar" y "Guardar cambios" casan; "Cerrar sesión" no.
// https://regex101.com/?regex=%5Eguardar&flags=i
const SAVE = /^guardar/i;

let env: LiveEnv;
let customer: QaUser;
test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });

test.beforeAll(async ({}, info) => {
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  customer = await createQaUser(env, 't190', 'customer');
});
test.afterAll(async ({}, info) => {
  info.setTimeout(HOOK_TIMEOUT);
  await deleteQaUser(env, customer);
});

const asCustomer = (page: Page): Promise<void> => page.context().addCookies(browserCookies(customer.cookies));
const block = (page: Page): Locator => page.locator('main section', { has: page.getByRole('heading', { name: BLOCK_TITLE, exact: true }) });
const cuenta = async (page: Page): Promise<SentBody[]> => {
  await asCustomer(page);
  await recordEvents(page);
  const sent = await mockAssistant(page);
  await page.goto('/cuenta');
  return sent;
};
/** Controles del bloque que prueba el sondeo: todos salvo el asesor y los enlaces de exportación o privacidad. */
const keep = (name: string, href: string | null): boolean => name !== '' && !ASESOR.test(name) && !(href ?? '').startsWith('/bff/') && !(href ?? '').startsWith('/privacidad');

let probed: Probe[] | undefined;
/** Sondeo de los accesos (una vez por archivo y proyecto): qué hace cada control del bloque. */
async function probes(page: Page): Promise<Probe[]> {
  if (probed) return probed;
  await asCustomer(page);
  const own = await page.context().newPage(); // página aparte: sus rutas y su registro de eventos no se mezclan con los de la prueba
  await recordEvents(own);
  await mockAssistant(own);
  probed = await probeControls(own, '/cuenta', block, keep);
  await own.close();
  return probed;
}
const opens = (p: Probe) => p.events.filter((e) => e.type === 'valmont:assistant:open');
const firing = (all: Probe[]): Probe[] => all.filter((p) => opens(p).length > NONE);
const entryIn = (page: Page, name: string): Locator => block(page).locator('a[href], button').filter({ hasText: name }).first();

test.describe('CA-ASSISTANT-42 · el bloque «Asistente VALMONT»', () => {
  test('hay un único encabezado «Asistente VALMONT» en main, con el aviso «Asistente con IA» y accesos con nombre', async ({ page }) => {
    await cuenta(page);
    await expect(page.locator('main').getByRole('heading', { name: BLOCK_TITLE, exact: true })).toHaveCount(ONE);
    await expect(block(page)).toBeVisible();
    await expect(block(page).getByText('Asistente con IA')).toBeVisible();
    const names = await block(page).locator('a[href], button').evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()));
    names.forEach((n) => expect(n, 'todo control del bloque tiene nombre').not.toBe(''));
    expect(names.filter((n) => TASTES.test(n))).toHaveLength(ONE);
    expect(names.filter((n) => ORDERS.test(n)).length).toBeGreaterThanOrEqual(ONE);
    expect(names.filter((n) => RECOMMEND.test(n)).length).toBeGreaterThanOrEqual(ONE);
  });

  test('«Consultar con un asesor» enlaza a /nosotros#contacto, y esa ancla existe y se ve', async ({ page }) => {
    await cuenta(page);
    const link = block(page).getByRole('link', { name: ASESOR });
    await expect(link).toHaveCount(ONE);
    await expect(link).toHaveAttribute('href', '/nosotros#contacto');
    await link.click();
    await page.waitForURL(CONTACT_URL);
    await expect(page.locator('#contacto')).toBeVisible();
  });

  test('los accesos abren el widget sin navegar: cuatro eventos con modo producto, pedido, recomendaciones y panel «tastes»', async ({ page }) => {
    const all = await probes(page);
    const fired = firing(all);
    fired.forEach((p) => expect(p.navigated, `«${p.name}» no debe navegar al abrir el widget`).toBe(false));
    const details = fired.map((p) => opens(p)[NONE].detail ?? {});
    expect(details.filter((d) => d.mode === 'product'), 'un acceso de producto').toHaveLength(ONE);
    expect(details.filter((d) => d.mode === 'order'), 'un acceso de pedidos').toHaveLength(ONE);
    expect(details.filter((d) => d.mode === 'recommendations'), 'un acceso de recomendaciones').toHaveLength(ONE);
    expect(details.filter((d) => d.panel === 'tastes'), 'un acceso a «Mis gustos»').toHaveLength(ONE);
    expect(fired.length, 'no hay otros accesos que abran el widget').toBe(details.length);
  });

  test('cada acceso con nombre conocido abre lo suyo: pedidos → order, recomendaciones → recommendations, «Mis gustos» → panel tastes', async ({ page }) => {
    const fired = firing(await probes(page));
    const detailOf = (re: RegExp): Record<string, unknown> | null => opens(fired.find((p) => re.test(p.name))!)[NONE].detail;
    expect(detailOf(ORDERS)).toMatchObject({ mode: 'order' });
    expect(detailOf(RECOMMEND)).toMatchObject({ mode: 'recommendations' });
    expect(detailOf(TASTES)).toMatchObject({ panel: 'tastes' });
  });

  test('ningún control del bloque queda inerte: abre el widget o navega a un destino interno', async ({ page }) => {
    const all = await probes(page);
    all.forEach((p) => {
      expect(opens(p).length > NONE || p.navigated, `«${p.name}» no hace nada`).toBe(true);
      if (p.navigated) expect(p.href ?? '').toMatch(INTERNAL);
    });
  });

  test('«Mis gustos» abre el widget y pide el panel con valmont:assistant:panel {panel: tastes}', async ({ page }) => {
    const mine = firing(await probes(page)).find((p) => TASTES.test(p.name))!;
    const panels = mine.events.filter((e) => e.type === PANEL_EVENT);
    expect(panels).toHaveLength(ONE);
    expect(panels[NONE].detail).toMatchObject({ panel: 'tastes' });
    const errors = collectConsoleErrors(page);
    await cuenta(page);
    await entryIn(page, mine.name).click();
    await expect(windowOf(page)).toBeVisible();
    expect(errors, 'pedir el panel no rompe la página').toEqual([]);
  });

  [
    { label: 'pedidos', re: ORDERS, mode: 'order' },
    { label: 'recomendaciones', re: RECOMMEND, mode: 'recommendations' },
  ].forEach(({ label, re, mode }) =>
    test(`el acceso de ${label} deja el widget abierto en modo ${mode}: el siguiente mensaje viaja con ese modo y sin producto`, async ({ page }) => {
      const mine = firing(await probes(page)).find((p) => re.test(p.name))!;
      const sent = await cuenta(page);
      await entryIn(page, mine.name).click();
      await expectOpenWithFocusInside(page);
      await say(page, 'hola');
      await expect.poll(() => sent.length).toBe(ONE);
      expect(sent[NONE].mode).toBe(mode);
      expect(sent[NONE].context?.product_slug).toBeUndefined();
    }),
  );

  test('el acceso de producto deja el widget abierto en modo product sin reloj concreto, y no ofrece «Información de [reloj]»', async ({ page }) => {
    const mine = firing(await probes(page)).find((p) => opens(p)[NONE].detail?.mode === 'product')!;
    const detail = opens(mine)[NONE].detail ?? {};
    if (detail.productSlug !== undefined) expect(String(detail.productSlug), 'si viaja un slug es válido').toMatch(SLUG);
    const sent = await cuenta(page);
    await entryIn(page, mine.name).click();
    await expectOpenWithFocusInside(page);
    await expect(windowOf(page).getByRole('button', { name: INFO })).toHaveCount(NONE);
    await say(page, 'hola');
    await expect.poll(() => sent.length).toBe(ONE);
    expect(sent[NONE].mode).toBe('product');
  });

  test('el bloque no llama al asistente ni al backend hasta que el cliente lo abre (minimización)', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (r) => ASSISTANT_OR_BACKEND.test(r.url()) && calls.push(r.url()));
    await asCustomer(page);
    await page.goto('/cuenta');
    await expect(block(page)).toBeVisible();
    expect(calls.filter((u) => u.includes('/bff/assistant/'))).toEqual([]);
    expect(calls.filter((u) => u.includes('127.0.0.1:8000')), 'el navegador no habla con el backend').toEqual([]);
  });

  test('el bloque no muestra datos de la cuenta (correo ni identificador)', async ({ page }) => {
    await cuenta(page);
    const text = (await block(page).innerText()) + (await block(page).innerHTML());
    [customer.email, customer.id].forEach((secret) => expect(text).not.toContain(secret));
  });
});

test.describe('RNF07 · accesibilidad del bloque', () => {
  test('los accesos miden al menos 44 px y no hay desbordes (1280 y 375)', async ({ page }) => {
    await cuenta(page);
    expect(await smallTargets(block(page))).toEqual([]);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });

  test('a 360 px el bloque cabe y, con el widget abierto desde un acceso, la página no desborda', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const all = await probes(page);
    await cuenta(page);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    await entryIn(page, firing(all)[NONE].name).click();
    await expect(windowOf(page)).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });

  test('con teclado: Enter en un acceso abre el widget con el foco dentro; Esc lo cierra y el foco vuelve al lanzador', async ({ page }) => {
    const all = await probes(page);
    await cuenta(page);
    const entry = entryIn(page, firing(all).find((p) => ORDERS.test(p.name))!.name);
    await entry.focus();
    await expect(entry).toBeFocused();
    await page.keyboard.press('Enter');
    await expectOpenWithFocusInside(page);
    await page.keyboard.press('Escape');
    await expect(windowOf(page)).toBeHidden();
    await expect(launcher(page)).toBeFocused();
  });

  test('axe: /cuenta sin violaciones con el widget cerrado y abierto desde un acceso', async ({ page }) => {
    const all = await probes(page);
    await cuenta(page);
    await expectNoA11yViolations(page);
    await entryIn(page, firing(all)[NONE].name).click();
    await expect(windowOf(page)).toBeVisible();
    await expectNoA11yViolations(page);
  });
});

test.describe('T-190 · sin regresiones en Mi cuenta', () => {
  test('el perfil se guarda como antes y el bloque sigue después de guardar', async ({ page }) => {
    await cuenta(page);
    await page.locator('input[name="full_name"]').fill(NEW_NAME);
    await page.getByRole('button', { name: SAVE }).click();
    await page.waitForURL(SAVED_URL);
    await expect(page.getByText(SAVED).first()).toBeVisible();
    await expect(page.locator('input[name="full_name"]')).toHaveValue(NEW_NAME);
    await expect(block(page)).toBeVisible();
  });

  test('los enlaces de actividad y «Cerrar sesión» siguen en la página', async ({ page }) => {
    await cuenta(page);
    await expect(page.locator('main').getByRole('link', { name: 'Lista de deseos' })).toBeVisible();
    await expect(page.locator('main').getByRole('link', { name: 'Mis pedidos' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeVisible();
  });

  test('sin sesión /cuenta redirige al ingreso (302) y esa página no lleva el widget', async ({ request, page }) => {
    const res = await request.get(`${BASE}/cuenta`, { maxRedirects: 0 });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(LOGIN_REDIRECT);
    expect(await res.text()).not.toContain(BLOCK_TITLE);
    await page.goto('/cuenta');
    await expect(page).toHaveURL(LOGIN_URL);
    await expect(page.locator('valmont-assistant')).toHaveCount(NONE);
  });
});

test.describe('T-190 · sin JavaScript /cuenta no se rompe', () => {
  test.use({ javaScriptEnabled: false });

  test('el perfil, el bloque, un enlace al catálogo y «Consultar con un asesor» siguen visibles y todo control del bloque es un enlace interno', async ({ page }) => {
    await asCustomer(page);
    await page.goto('/cuenta');
    await expect(page.locator('input[name="full_name"]')).toBeVisible();
    await expect(page.getByRole('button', { name: SAVE })).toBeVisible();
    await expect(block(page)).toBeVisible();
    await expect(block(page).locator('a[href="/relojes"]').first()).toBeVisible();
    await expect(block(page).getByRole('link', { name: ASESOR })).toHaveAttribute('href', '/nosotros#contacto');
    const controls = await block(page)
      .locator('a[href], button')
      .evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).map((el) => ({ tag: el.tagName, href: el.getAttribute('href') })));
    controls.forEach((c) => {
      expect(c.tag, 'sin JavaScript un botón no hace nada: debe ser un enlace').toBe('A');
      expect(c.href ?? '').toMatch(INTERNAL);
    });
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });
});
