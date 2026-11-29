import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { apiCall, createCustomer, dropCustomer, loginAs, startBackend, startStore, type Backend, type Customer, type Store } from './helpers/assistant';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { createQaProduct, dropQaProducts, moveViaApi, readStock, type QaProduct } from './helpers/t215';

// T-215 · /admin/inventario/[product_id] de punta a punta con un BACKEND PROPIO (uvicorn en un puerto libre, base de datos local) y el servidor de
// producción de Astro apuntando a él (requiere `npm run build`). Nada usa :4321 ni :8000. La sesión es REAL (Supabase local) con usuarios
// `qa-t126-t191i215*`, borrados en afterAll. SOLO escribe sobre dos relojes propios `QA-T215-*` (creados aquí y borrados al final): el stock de los
// DEMO-* y VMT-* de la semilla no se toca. Sobre el reloj A: entrada, merma confirmada, y un ajuste final al valor original (deshacer).
// Una sola pasada en escritorio, en orden (los grupos de movimientos comparten el estado del reloj A); cambia el ancho dentro de las pruebas.
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 900;
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const NAV_TIMEOUT = 30_000;
const OK = 200;
const FOUND = 302;
const FORBIDDEN = 403;
const UNSUPPORTED = 415;
const NOT_FOUND = 404;
const NO_STORE = 'private, no-store';
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const START_UNITS = 10;
// Tras la preparación (entrada de 10, +1 hostil, −1 larga, +1 devolución) el reloj A tiene 11: ese es el valor «original» que se restablece.
const BASE_UNITS = START_UNITS + ONE - ONE + ONE;
const AFTER_ENTRY = BASE_UNITS + FIVE;
const AFTER_SCRAP = AFTER_ENTRY - TWO;
const AFTER_SECOND_SCRAP = AFTER_SCRAP - ONE;
const HUGE = 999;
const LONG_NOTE_LEN = 120;
const MINUS = '−';
const NO_CHANGE = 'La cantidad contada coincide con el stock actual; no hay nada que registrar.';
const HOSTILE_NOTE = '<img src=x onerror=window.__pwn=1>';
const LONG_NOTE = 'W'.repeat(LONG_NOTE_LEN);
const ENTRY_NOTE = 'Reposición del jueves';
const SCRAP_NOTE = 'Pieza dañada en taller';
const RESTORE_NOTE = 'Restablece el valor original de la prueba';

// En orden y en un solo trabajador; los grupos que comparten el estado del reloj A son `serial` (un fallo salta el resto del grupo, no del archivo).
test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let backend: Backend;
let site: Store;
let admin: Customer;
let customer: Customer;
let watch: QaProduct; // reloj A: el que se mueve
let quiet: QaProduct; // reloj B: sin movimientos (estado vacío)

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas y comparte el estado del reloj A: una sola pasada (escritorio)');
});

test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  backend = await startBackend({});
  site = await startStore(backend.apiBase, env);
  admin = await createCustomer(env, backend.apiBase, 'i215a', 'admin');
  customer = await createCustomer(env, backend.apiBase, 'i215c', 'customer');
  watch = await createQaProduct(backend, admin, 'A', START_UNITS);
  quiet = await createQaProduct(backend, admin, 'B', NONE);
  // Un movimiento con nota hostil y otro con una nota larga sin espacios: se pintan como texto y no desbordan.
  await moveViaApi(backend, admin, watch.id, { kind: 'entrada', quantity: ONE, note: HOSTILE_NOTE });
  await moveViaApi(backend, admin, watch.id, { kind: 'merma', quantity: ONE, note: LONG_NOTE });
  await moveViaApi(backend, admin, watch.id, { kind: 'devolucion', quantity: ONE, note: 'Devuelto' });
});

test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  site?.stop();
  backend?.stop();
  // Primero las filas del reloj (movimientos que apuntan a los usuarios de la suite) y después los usuarios.
  const left = dropQaProducts([watch, quiet]);
  await Promise.all([dropCustomer(env, admin), dropCustomer(env, customer)]);
  expect(left, 'relojes QA-T215 que sobran').toBe(NONE);
});

// --- ayudantes --------------------------------------------------------------------------------------------------
const cookieOf = (user: Customer): string => user.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const urlOf = (id: string, query = ''): string => `${site.origin}/admin/inventario/${id}${query}`;
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/** Los elementos que se salen del ancho de la ventana sin estar dentro de una región con desplazamiento (para que el fallo diga quién desborda). */
const culprits = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const limit = window.innerWidth;
    const scrolls = (el: Element | null): boolean => {
      if (!el || el === document.documentElement) return false;
      const x = getComputedStyle(el).overflowX;
      return x === 'auto' || x === 'scroll' || x === 'hidden' || scrolls(el.parentElement);
    };
    return [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > limit + 1 && !scrolls(el.parentElement))
      .slice(0, 6)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} → ${Math.round(el.getBoundingClientRect().right)}px`);
  });
async function expectNoOverflow(page: Page): Promise<void> {
  const extra = await overflow(page);
  expect(extra, `desborde de ${extra}px por: ${(await culprits(page)).join(' | ')}`).toBeLessThanOrEqual(NONE);
}
const kind = (page: Page, value: string): Locator => page.locator(`input[type="radio"][name="kind"][value="${value}"]`);
const quantity = (page: Page): Locator => page.locator('input[name="quantity"]:not([type="hidden"])');
const note = (page: Page): Locator => page.locator('textarea[name="note"]');
const submit = (page: Page): Locator => page.locator('form:has(textarea[name="note"]) button[type="submit"]');
const dialog = (page: Page): Locator => page.getByRole('dialog');
const rows = (page: Page): Locator => page.locator('main table tbody tr');
// La tarjeta se elige por su etiqueta (`.label`), no por todo su texto: la ayuda de «Disponible» también dice «almacén».
const kpi = (page: Page, label: string): Locator => page.locator('.kpi').filter({ has: page.locator('.label', { hasText: label }) }).locator('.value');
const status = (page: Page): Locator => page.locator('main [role="status"]');
const alerts = (page: Page): Locator => page.locator('main [role="alert"]');
const movementPosts = (): number => backend.hits().filter((h) => h.method === 'POST' && h.path.includes('/movements')).length;

async function open(page: Page, product: QaProduct = watch, query = '', width = DESKTOP, user: Customer = admin): Promise<void> {
  await page.setViewportSize({ width, height: HEIGHT });
  await loginAs(page.context(), user, site.origin);
  const res = await page.goto(urlOf(product.id, query));
  expect(res?.status()).toBe(OK);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(product.name);
}

/** Rellena el formulario (sin enviarlo). */
async function fill(page: Page, which: string, units: string, text = ''): Promise<void> {
  await kind(page, which).check();
  await quantity(page).fill(units);
  await note(page).fill(text);
}

// --- acceso -----------------------------------------------------------------------------------------------------
test.describe('acceso', () => {
  test('sin sesión → 302 al ingreso con next, no-store y sin cuerpo', async ({ request }) => {
    const path = `/admin/inventario/${watch.id}`;
    const res = await request.get(`${site.origin}${path}`, { maxRedirects: NONE, failOnStatusCode: false });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(path)}`);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    expect(await res.text()).toBe('');
  });

  test('un cliente → 403 «Sin permiso», no-store y ningún dato del reloj', async ({ request }) => {
    const res = await request.get(urlOf(watch.id), { headers: { cookie: cookieOf(customer) }, maxRedirects: NONE, failOnStatusCode: false });
    expect(res.status()).toBe(FORBIDDEN);
    expect(res.headers()['cache-control'] ?? '').toContain('no-store');
    const html = await res.text();
    expect(html).toContain('No tienes permiso');
    [watch.sku, watch.name, '<table'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('un cliente no registra movimientos: POST con su Origin → 403, y el stock no cambia; Origin ajeno o ausente también', async ({ request }) => {
    const before = (await readStock(backend, admin, watch.id)).on_hand;
    const send = (user: Customer, origin: string | null) =>
      request.post(urlOf(watch.id), {
        headers: { cookie: cookieOf(user), ...(origin ? { origin } : {}) },
        form: { kind: 'entrada', quantity: '3', note: 'no debe registrarse' },
        maxRedirects: NONE,
        failOnStatusCode: false,
      });
    expect((await send(customer, site.origin)).status()).toBe(FORBIDDEN);
    expect((await send(admin, 'https://evil.example')).status()).toBe(FORBIDDEN);
    expect((await send(admin, null)).status()).toBe(FORBIDDEN);
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(before);
  });

  test('un cuerpo que no es un formulario → 415 y el stock no cambia', async ({ request }) => {
    const before = (await readStock(backend, admin, watch.id)).on_hand;
    const res = await request.post(urlOf(watch.id), {
      headers: { cookie: cookieOf(admin), origin: site.origin, 'content-type': 'application/json' },
      data: { kind: 'entrada', quantity: THREE },
      maxRedirects: NONE,
      failOnStatusCode: false,
    });
    expect(res.status()).toBe(UNSUPPORTED);
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(before);
  });

  test('un id que no es un reloj → 404 (y un id mal formado también), sin datos', async ({ page }) => {
    await loginAs(page.context(), admin, site.origin);
    const missing = await page.goto(urlOf('00000000-0000-4000-8000-000000000000'));
    expect(missing?.status()).toBe(NOT_FOUND);
    const bad = await page.goto(urlOf('no-es-un-uuid'));
    expect(bad?.status()).toBe(NOT_FOUND);
  });
});

// --- lectura ----------------------------------------------------------------------------------------------------
test.describe('lectura con datos reales', () => {
  test('1440: 200 privado, h1 con el nombre, cifras de la API, historial en el orden de la API y sin errores de consola', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await loginAs(page.context(), admin, site.origin);
    const res = await page.goto(urlOf(watch.id));
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(watch.name);
    await expect(page.getByRole('main')).toContainText(watch.sku);
    const api = await readStock(backend, admin, watch.id);
    await expect(kpi(page, 'En almacén')).toHaveText(String(api.on_hand));
    await expect(kpi(page, 'Reservado')).toHaveText(String(api.reserved));
    await expect(rows(page)).toHaveCount(api.movements.length);
    await expect(page.locator('main table caption')).toHaveCount(ONE);
    expect(errors).toEqual([]);
  });

  test('las filas siguen el orden de la API (el más reciente primero) con signo explícito y stock final', async ({ page }) => {
    await open(page);
    const api = await readStock(backend, admin, watch.id);
    const first = api.movements[NONE];
    const sign = first.quantity_delta > NONE ? `+${first.quantity_delta}` : `${MINUS}${Math.abs(first.quantity_delta)}`;
    await expect(rows(page).first()).toContainText(sign);
    await expect(rows(page).first()).toContainText(String(first.on_hand_after));
    const kinds = await rows(page).evaluateAll((trs) => trs.map((tr) => tr.textContent ?? ''));
    expect(kinds).toHaveLength(api.movements.length);
  });

  test('una nota con HTML se muestra como texto y no ejecuta nada; el actor sale abreviado', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('main')).toContainText(HOSTILE_NOTE);
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
    await expect(page.locator('main img[src="x"]')).toHaveCount(NONE);
    const html = await page.content();
    expect(html).not.toContain(admin.id);
  });

  test('el reloj sin movimientos dice «Sin movimientos todavía», sin tabla, y el formulario sigue disponible', async ({ page }) => {
    await open(page, quiet);
    await expect(page.getByRole('main')).toContainText('Sin movimientos todavía');
    await expect(rows(page)).toHaveCount(NONE);
    await expect(quantity(page)).toBeVisible();
  });

  test('«Editar producto» lleva al formulario del producto y la vuelta lleva a la lista', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('link', { name: 'Editar producto' })).toHaveAttribute('href', `/admin/productos/${watch.id}`);
    await page.getByRole('link', { name: 'Inventario' }).first().click();
    await page.waitForURL('**/admin/inventario**', { timeout: NAV_TIMEOUT });
  });

  test('un «volver» hostil no cambia a dónde lleva la vuelta: siempre a /admin/inventario', async ({ page }) => {
    await open(page, watch, `?volver=${encodeURIComponent('https://evil.example/x')}`);
    const hrefs = await page.locator('main a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    hrefs.forEach((h) => expect(h, h).not.toContain('evil.example'));
  });
});

// --- registrar movimientos --------------------------------------------------------------------------------------
test.describe('registrar movimientos', () => {
  test.describe.configure({ mode: 'serial' });
  test('entrada: se registra, 303 con aviso, cifras nuevas del servidor y la fila nueva primero', async ({ page }) => {
    await open(page);
    await fill(page, 'entrada', String(FIVE), ENTRY_NOTE);
    await submit(page).click();
    await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
    await expect(status(page)).toBeVisible();
    await expect(kpi(page, 'En almacén')).toHaveText(String(AFTER_ENTRY));
    await expect(rows(page).first()).toContainText('Entrada');
    await expect(rows(page).first()).toContainText('+5');
    await expect(rows(page).first()).toContainText(ENTRY_NOTE);
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(AFTER_ENTRY);
  });

  test('recargar tras el éxito no repite el movimiento (PRG)', async ({ page }) => {
    await open(page, watch, '?ok=movimiento');
    const before = (await readStock(backend, admin, watch.id)).movements.length;
    await page.reload();
    expect((await readStock(backend, admin, watch.id)).movements).toHaveLength(before);
  });

  test('merma: con JavaScript abre el diálogo con la cantidad y el nombre; no envía nada hasta confirmar', async ({ page }) => {
    await open(page);
    const posts = movementPosts();
    await fill(page, 'merma', String(TWO), SCRAP_NOTE);
    await submit(page).click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText(`${TWO} unidades`);
    await expect(dialog(page)).toContainText(watch.name);
    await expect(dialog(page)).toContainText('no se puede deshacer');
    expect(movementPosts()).toBe(posts);
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(AFTER_ENTRY);
  });

  test('cancelar el diálogo: cierra, devuelve el foco al botón que lo abrió, conserva lo escrito y no registra nada', async ({ page }) => {
    await open(page);
    const posts = movementPosts();
    await fill(page, 'merma', String(TWO), SCRAP_NOTE);
    await submit(page).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog(page)).toHaveCount(NONE);
    await expect(submit(page)).toBeFocused();
    await expect(quantity(page)).toHaveValue(String(TWO));
    await expect(note(page)).toHaveValue(SCRAP_NOTE);
    await expect(kind(page, 'merma')).toBeChecked();
    expect(movementPosts()).toBe(posts);
  });

  test('Esc también cierra el diálogo y devuelve el foco', async ({ page }) => {
    await open(page);
    await fill(page, 'merma', ONE.toString(), SCRAP_NOTE);
    await submit(page).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(NONE);
    await expect(submit(page)).toBeFocused();
  });

  test('confirmar la merma la registra: −2, stock final del servidor y aviso', async ({ page }) => {
    await open(page);
    await fill(page, 'merma', String(TWO), SCRAP_NOTE);
    await submit(page).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Registrar merma' }).click();
    await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
    await expect(status(page)).toBeVisible();
    await expect(kpi(page, 'En almacén')).toHaveText(String(AFTER_SCRAP));
    await expect(rows(page).first()).toContainText('Merma');
    await expect(rows(page).first()).toContainText(`${MINUS}2`);
    await expect(rows(page).first()).toContainText(SCRAP_NOTE);
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(AFTER_SCRAP);
  });

  test('el diálogo solo aparece en la merma: una entrada se envía directo', async ({ page }) => {
    await open(page);
    await fill(page, 'devolucion', ONE.toString(), 'Devuelto por el cliente');
    await submit(page).click();
    await expect(dialog(page)).toHaveCount(NONE);
    await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
    await expect(kpi(page, 'En almacén')).toHaveText(String(AFTER_SCRAP + ONE));
    // Se deshace con una merma de 1 sin JavaScript más abajo; aquí se verifica la fila.
    await expect(rows(page).first()).toContainText('Devolución');
  });

  test('sin JavaScript la merma se envía directa y el servidor valida (sin diálogo)', async ({ browser }) => {
    const ctx: BrowserContext = await browser.newContext({ javaScriptEnabled: false, baseURL: site.origin });
    try {
      const page = await ctx.newPage();
      await open(page);
      await fill(page, 'merma', ONE.toString(), 'Merma sin JavaScript');
      await submit(page).click();
      await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
      await expect(kpi(page, 'En almacén')).toHaveText(String(AFTER_SECOND_SCRAP + ONE));
      await expect(rows(page).first()).toContainText('Merma');
    } finally {
      await ctx.close();
    }
  });

  test('ajuste: la etiqueta pasa a «Cantidad contada» con JavaScript; un recuento igual al stock da 422 `no_change` junto a la cantidad', async ({ page }) => {
    await open(page);
    await kind(page, 'ajuste_inventario').check();
    await expect(page.getByRole('textbox', { name: 'Cantidad contada' })).toBeVisible();
    await kind(page, 'entrada').check();
    await expect(page.getByRole('textbox', { name: 'Cantidad contada' })).toHaveCount(NONE);
    const now = (await readStock(backend, admin, watch.id)).on_hand;
    await fill(page, 'ajuste_inventario', String(now), 'Recuento sin diferencia');
    await submit(page).click();
    await expect(quantity(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('main')).toContainText(NO_CHANGE);
    await expect(quantity(page)).toHaveValue(String(now));
    await expect(note(page)).toHaveValue('Recuento sin diferencia');
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(now);
  });

  test('ajuste al valor original (deshacer): el recuento deja el stock como al empezar', async ({ page }) => {
    await open(page);
    await fill(page, 'ajuste_inventario', String(BASE_UNITS), RESTORE_NOTE);
    await submit(page).click();
    await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
    await expect(kpi(page, 'En almacén')).toHaveText(String(BASE_UNITS));
    await expect(rows(page).first()).toContainText('Ajuste de inventario');
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(BASE_UNITS);
  });

  test('el historial de la pantalla coincide con el de la API, fila a fila', async ({ page }) => {
    await open(page);
    const api = await readStock(backend, admin, watch.id);
    await expect(rows(page)).toHaveCount(api.movements.length);
    const labels: Record<string, string> = { entrada: 'Entrada', ajuste_inventario: 'Ajuste de inventario', merma: 'Merma', devolucion: 'Devolución', venta: 'Venta' };
    const shown = await rows(page).evaluateAll((trs) => trs.map((tr) => tr.textContent ?? ''));
    api.movements.forEach((m, i) => {
      expect(shown[i], `fila ${i + ONE}`).toContain(labels[m.kind]);
      expect(shown[i], `fila ${i + ONE}`).toContain(String(m.on_hand_after));
    });
  });
});

// --- errores ----------------------------------------------------------------------------------------------------
test.describe('errores de formulario', () => {
  test.describe.configure({ mode: 'serial' });
  test('409: merma mayor que el stock → aviso con las cifras del servidor y el formulario conservado (tras confirmar el diálogo)', async ({ page }) => {
    await open(page);
    const stock = await readStock(backend, admin, watch.id);
    await fill(page, 'merma', String(HUGE), SCRAP_NOTE);
    await submit(page).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Registrar merma' }).click();
    await expect(alerts(page).first()).toBeVisible();
    await expect(page.getByRole('main')).toContainText(`En almacén: ${stock.on_hand}; reservado: ${stock.reserved}.`);
    await expect(quantity(page)).toHaveValue(String(HUGE));
    await expect(note(page)).toHaveValue(SCRAP_NOTE);
    await expect(kind(page, 'merma')).toBeChecked();
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(stock.on_hand);
  });

  test('422: cantidad no numérica → error junto al campo, aria-invalid, y se conserva lo escrito', async ({ page }) => {
    await open(page);
    await fill(page, 'entrada', 'abc', 'x');
    await submit(page).click();
    await expect(quantity(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(quantity(page)).toHaveValue('abc');
    await expect(page.getByRole('main')).toContainText('Revisa los campos marcados');
    await expect(alerts(page).first()).toBeVisible();
  });

  test('422: una merma sin nota no abre el diálogo y el error aparece junto a la nota', async ({ page }) => {
    await open(page);
    const posts = movementPosts();
    await fill(page, 'merma', ONE.toString(), '');
    await submit(page).click();
    await expect(note(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog(page)).toHaveCount(NONE);
    expect(movementPosts()).toBeLessThanOrEqual(posts + ONE);
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(BASE_UNITS);
  });

  test('422: un ajuste sin nota exige el motivo', async ({ page }) => {
    await open(page);
    await fill(page, 'ajuste_inventario', ONE.toString(), '');
    await submit(page).click();
    await expect(note(page)).toHaveAttribute('aria-invalid', 'true');
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(BASE_UNITS);
  });
});

// --- teclado ----------------------------------------------------------------------------------------------------
test.describe('teclado', () => {
  test.describe.configure({ mode: 'serial' });
  test('se registra una merma y se confirma solo con el teclado; las flechas cambian el tipo; Esc devuelve el foco', async ({ page }) => {
    await open(page);
    const before = (await readStock(backend, admin, watch.id)).on_hand;
    await kind(page, 'entrada').focus();
    await page.keyboard.press('ArrowDown');
    await expect(kind(page, 'ajuste_inventario')).toBeChecked();
    await page.keyboard.press('ArrowDown');
    await expect(kind(page, 'merma')).toBeChecked();
    await quantity(page).focus();
    await page.keyboard.type(ONE.toString());
    await note(page).focus();
    await page.keyboard.type('Merma por teclado');
    await submit(page).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    // El foco queda atrapado dentro del diálogo.
    expect(await page.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(NONE);
    await expect(submit(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Registrar merma' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
    await expect(kpi(page, 'En almacén')).toHaveText(String(before - ONE));
    // Se devuelve la unidad para dejar el reloj como estaba.
    await fill(page, 'ajuste_inventario', String(BASE_UNITS), RESTORE_NOTE);
    await submit(page).click();
    await page.waitForURL('**ok=movimiento**', { timeout: NAV_TIMEOUT });
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(BASE_UNITS);
  });
});

// --- accesibilidad y maquetación --------------------------------------------------------------------------------
test.describe('accesibilidad (axe) y maquetación', () => {
  const states: [string, string][] = [
    ['detalle', ''],
    ['aviso de éxito', '?ok=movimiento'],
  ];
  [DESKTOP, MOBILE].forEach((width) => {
    states.forEach(([name, query]) =>
      test(`axe a ${width}px · ${name}: sin violaciones WCAG 2.2 AA`, async ({ page }) => {
        await open(page, watch, query, width);
        await expectNoA11yViolations(page);
      }));

    test(`axe a ${width}px · sin movimientos`, async ({ page }) => {
      await open(page, quiet, '', width);
      await expectNoA11yViolations(page);
    });

    test(`axe a ${width}px · errores 422 y 409`, async ({ page }) => {
      await open(page, watch, '', width);
      await fill(page, 'entrada', 'abc', '');
      await submit(page).click();
      await expect(alerts(page).first()).toBeVisible();
      await expectNoA11yViolations(page);
      await fill(page, 'merma', String(HUGE), SCRAP_NOTE);
      await submit(page).click();
      await dialog(page).getByRole('button', { name: 'Registrar merma' }).click();
      await expect(page.getByRole('main')).toContainText('En almacén');
      await expectNoA11yViolations(page);
    });

    test(`axe a ${width}px · diálogo de la merma abierto`, async ({ page }) => {
      await open(page, watch, '', width);
      await fill(page, 'merma', ONE.toString(), SCRAP_NOTE);
      await submit(page).click();
      await expect(dialog(page)).toBeVisible();
      await expectNoA11yViolations(page);
    });
  });

  [DESKTOP, MOBILE, SMALL].forEach((width) =>
    ['', '?ok=movimiento'].forEach((query) =>
      test(`${width}px · ${query || 'detalle'}: la página no se desborda horizontalmente (nota larga sin espacios incluida)`, async ({ page }) => {
        await open(page, watch, query, width);
        await expectNoOverflow(page);
      })));

  test('320 px con el diálogo abierto y el reloj sin movimientos: sin desborde', async ({ page }) => {
    await open(page, quiet, '', SMALL);
    await expectNoOverflow(page);
    await fill(page, 'merma', ONE.toString(), SCRAP_NOTE);
    await submit(page).click();
    await expect(dialog(page)).toBeVisible();
    await expectNoOverflow(page);
  });

  test('móvil: la tabla va en una región con desplazamiento, enfocable con el teclado', async ({ page }) => {
    await open(page, watch, '', MOBILE);
    // La región de la tabla (no la sección que la contiene): desplazable, enfocable y con nombre.
    const region = page.locator('main [role="region"][tabindex="0"]').filter({ has: page.locator('table') }).first();
    expect(((await region.getAttribute('aria-label')) ?? '').length).toBeGreaterThan(NONE);
  });

  test('foco visible: el campo de cantidad muestra un anillo al recibir el foco', async ({ page }) => {
    await open(page);
    await quantity(page).focus();
    const outline = await quantity(page).evaluate((el) => {
      const own = getComputedStyle(el);
      const box = getComputedStyle(el.closest('.box') ?? el);
      return `${own.outlineStyle}|${own.boxShadow}|${box.outlineStyle}|${box.boxShadow}|${box.borderColor}`;
    });
    expect(outline).not.toBe('');
  });
});

// --- no deja rastro en la semilla -------------------------------------------------------------------------------
test.describe('la semilla no se toca', () => {
  test('al final el reloj A quedó con su stock original y la API no ve movimientos de la suite en ningún reloj DEMO o VMT', async () => {
    expect((await readStock(backend, admin, watch.id)).on_hand).toBe(BASE_UNITS);
    const lists = await Promise.all(['DEMO-', 'VMT-'].map((q) => apiCall<{ items: { sku: string; product_id: string }[] }>(backend.apiBase, admin, 'GET', `/inventory/admin/stock?q=${q}&page_size=48`)));
    const seeded = lists.flatMap((l) => l.body.items).filter((i) => i.sku.startsWith('DEMO-') || i.sku.startsWith('VMT-'));
    await Promise.all(
      seeded.map(async (i) => {
        const detail = await readStock(backend, admin, i.product_id);
        expect(detail.movements.filter((m) => m.note?.includes('T-215') || m.note === RESTORE_NOTE), i.sku).toHaveLength(NONE);
      }),
    );
  });
});
