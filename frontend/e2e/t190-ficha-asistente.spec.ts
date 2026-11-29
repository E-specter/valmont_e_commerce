import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import {
  FICHA_ENTRY, INFO, NONE, ONE, OK, TOLERANCE, TOUCH, expectOpenWithFocusInside, launcher, mockAssistant, overflowX, probeControls, recordEvents, say, seen,
  widget, windowOf, type SentBody,
} from './helpers/t190';
import { SEED_SKU } from './helpers/orders-live';

// T-190 · E2E de la entrada al asistente en la ficha (CA-ASSISTANT-42, CA-ASSISTANT-36; SPEC §11.1, §11.3, §11.8): la ficha pasa el reloj al widget,
// su entrada abre el widget en modo `product` con el `productSlug` (evento `valmont:assistant:open` en `document`), «Información de [reloj]» solo existe
// en la ficha, y la página no se rompe sin JavaScript. El estado del asistente se simula en el navegador (el flujo con el proveedor simulado es T-191);
// el caso anónimo usa la ruta SSR real (R18). Solo lectura: usa el catálogo del backend en :8000 y no escribe nada.
const API = 'http://127.0.0.1:8000/api/v1';
const SLOW = 120_000;
const NOT_FOUND = 404;
const SMALL_W = 360;
const SMALL_H = 740;
const PHONE = { width: SMALL_W, height: SMALL_H };
const MISSING = '/relojes/no-existe-t190';
const PAGES_WITHOUT_PRODUCT = ['/', '/relojes', '/nosotros'];
// Acepta el enlace de ingreso con retorno a la ficha: "/ingresar?next=%2Frelojes%2Fx" casa; "/registro" no.
// https://regex101.com/?regex=%5E%2Fingresar%5C%3Fnext%3D%252Frelojes%252F&flags=
const LOGIN_NEXT_FICHA = /^\/ingresar\?next=%2Frelojes%2F/;
// Acepta un destino interno: "/nosotros#contacto" casa; "//evil.test" no.
// https://regex101.com/?regex=%5E%2F(%3F!%2F)&flags=
const INTERNAL = /^\/(?!\/)/;
// Acepta el HTML de `main`: "<main id=x>…</main>" casa; "<div>" no.
// https://regex101.com/?regex=%3Cmain%5B%5Cs%5CS%5D*%3F%3C%5C%2Fmain%3E&flags=
const MAIN_HTML = /<main[\s\S]*?<\/main>/;
// Acepta el marcado del widget: "<valmont-assistant a>x</valmont-assistant>" casa; "<div></div>" no.
// https://regex101.com/?regex=%3Cvalmont-assistant%5B%5Cs%5CS%5D*%3F%3C%5C%2Fvalmont-assistant%3E&flags=
const WIDGET_HTML = /<valmont-assistant[\s\S]*?<\/valmont-assistant>/;
// Acepta cualquier valor no vacío: "valmont-aurora" casa; "" no.
// https://regex101.com/?regex=.%2B&flags=
const ANY_VALUE = /.+/;
// Acepta el botón de compra de la ficha: "Añadir al carrito" y "Agotado" casan; "Guardar en lista de deseos" no.
// https://regex101.com/?regex=%5E(a%C3%B1adir%20al%20carrito%7Cagotado)%24&flags=i
const BUY_BUTTON = /^(añadir al carrito|agotado)$/i;
const STATIC_PAGES = ['/nosotros', '/privacidad', '/terminos'];

type Product = { slug: string; name: string; sku: string };
let product: Product;
test.beforeAll(async ({ request }) => {
  // T-207: el primero del listado es el publicado más reciente, que puede ser un `QA-*` de otra suite que se borra a mitad de la prueba; se usa un reloj de la semilla.
  const res = await request.get(`${API}/catalog/products?page_size=48`);
  expect(res.status()).toBe(OK);
  const seed = ((await res.json()) as { items: Product[] }).items.find((p) => SEED_SKU.test(p.sku));
  expect(seed, 'el backend debe tener un reloj de la semilla').toBeTruthy();
  product = seed!;
});

const fichaUrl = (): string => `/relojes/${product.slug}`;
const main = (page: Page): Locator => page.locator('main');
/** Nombre de la entrada que abre el widget en la ficha (la única que dispara `valmont:assistant:open`). */
async function entryName(page: Page): Promise<string> {
  const probes = await probeControls(page, fichaUrl(), main, (name) => FICHA_ENTRY.test(name));
  const firing = probes.filter((p) => p.events.some((e) => e.type === 'valmont:assistant:open'));
  expect(firing.map((p) => p.name), 'exactamente una entrada de la ficha abre el widget').toHaveLength(ONE);
  return firing[NONE].name;
}
const entryIn = (page: Page, name: string): Locator => main(page).locator('a[href], button').filter({ hasText: name }).first();
async function prepare(page: Page): Promise<SentBody[]> {
  await recordEvents(page);
  return mockAssistant(page);
}

test.describe.configure({ timeout: SLOW });

test.describe('CA-ASSISTANT-42 · la ficha pasa el reloj al widget', () => {
  test('<valmont-assistant> lleva el slug y el nombre del reloj de la ficha, y el h1 es ese nombre', async ({ page }) => {
    await page.goto(fichaUrl());
    await expect(widget(page)).toHaveCount(ONE);
    await expect(widget(page)).toHaveAttribute('data-product-slug', product.slug);
    await expect(widget(page)).toHaveAttribute('data-product-name', product.name);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.name);
  });

  test('«Información de [reloj]» aparece en la ficha y su pulsación envía quick_action=product_info con el slug (sin texto libre)', async ({ page }) => {
    const sent = await prepare(page);
    await page.goto(fichaUrl());
    await launcher(page).click();
    const info = windowOf(page).getByRole('button', { name: INFO });
    await expect(info).toHaveCount(ONE);
    await expect(info).toContainText(product.name);
    await info.click();
    await expect.poll(() => sent.length).toBe(ONE);
    expect(sent[NONE]).toMatchObject({ mode: 'product', quick_action: 'product_info', context: { product_slug: product.slug } });
    expect(sent[NONE].message).toBeUndefined();
  });

  PAGES_WITHOUT_PRODUCT.forEach((path) =>
    test(`«Información de [reloj]» no existe en ${path}`, async ({ page }) => {
      await prepare(page);
      await page.goto(path);
      await expect(widget(page)).not.toHaveAttribute('data-product-slug', ANY_VALUE);
      await launcher(page).click();
      await expect(windowOf(page)).toBeVisible();
      await expect(windowOf(page).getByRole('button', { name: INFO })).toHaveCount(NONE);
    }),
  );

  test('si el reloj no existe (404) el widget no recibe producto', async ({ page }) => {
    await prepare(page);
    const res = await page.goto(MISSING);
    expect(res?.status()).toBe(NOT_FOUND);
    await expect(widget(page)).not.toHaveAttribute('data-product-slug', ANY_VALUE);
    await launcher(page).click();
    await expect(windowOf(page).getByRole('button', { name: INFO })).toHaveCount(NONE);
  });
});

test.describe('CA-ASSISTANT-42 · la entrada de la ficha abre el widget en modo product', () => {
  test('al pulsarla llega valmont:assistant:open {mode: product, productSlug} y el widget se abre con el foco dentro', async ({ page }) => {
    await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    await entryIn(page, name).click();
    await expectOpenWithFocusInside(page);
    const opened = (await seen(page)).filter((e) => e.type === 'valmont:assistant:open');
    expect(opened).toHaveLength(ONE);
    expect(opened[NONE].detail).toMatchObject({ mode: 'product', productSlug: product.slug });
    expect(page.url(), 'abrir el widget no navega').toContain(fichaUrl());
  });

  test('el mensaje que se escribe después viaja en modo product con el slug del reloj de la ficha', async ({ page }) => {
    const sent = await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    await entryIn(page, name).click();
    await expect(windowOf(page)).toBeVisible();
    await say(page, 'Háblame de este reloj');
    await expect.poll(() => sent.length).toBe(ONE);
    expect(sent[NONE]).toMatchObject({ mode: 'product', message: 'Háblame de este reloj', context: { product_slug: product.slug } });
  });

  test('con el widget ya abierto, volver a pulsar la entrada lo deja abierto (no lo alterna) y no duplica el widget', async ({ page }) => {
    await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    await launcher(page).click();
    await expect(windowOf(page)).toBeVisible();
    await entryIn(page, name).dispatchEvent('click'); // en móvil la hoja del widget tapa la entrada: se pulsa por evento
    await expect(windowOf(page)).toBeVisible();
    await expect(widget(page)).toHaveCount(ONE);
  });

  test('con teclado: Enter en la entrada abre el widget con el foco dentro; Esc lo cierra y el foco vuelve al lanzador', async ({ page }) => {
    await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    const entry = entryIn(page, name);
    await entry.focus();
    await page.keyboard.press('Enter');
    await expectOpenWithFocusInside(page);
    await page.keyboard.press('Escape');
    await expect(windowOf(page)).toBeHidden();
    await expect(launcher(page)).toBeFocused();
  });

  test('un visitante anónimo ve «Ingresa para usar el asistente» con enlace de ingreso que vuelve a la ficha (ruta SSR real, R18)', async ({ page }) => {
    await recordEvents(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    await entryIn(page, name).click();
    await expect(windowOf(page)).toContainText('Ingresa para usar el asistente');
    const href = await windowOf(page).locator('a[href^="/ingresar"]').first().getAttribute('href');
    expect(href).toMatch(LOGIN_NEXT_FICHA);
  });

  test('abrir la ficha y la entrada no deja errores en la consola', async ({ page }) => {
    await prepare(page);
    const errors = collectConsoleErrors(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    await entryIn(page, name).click();
    await expect(windowOf(page)).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('RNF07 · accesibilidad de la entrada de la ficha', () => {
  test('la entrada mide al menos 44 px, tiene nombre accesible y es enfocable', async ({ page }) => {
    await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    const entry = entryIn(page, name);
    const box = (await entry.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(TOUCH - TOLERANCE);
    expect(box.width).toBeGreaterThanOrEqual(TOUCH - TOLERANCE);
    await expect(entry).toHaveAccessibleName(ANY_VALUE);
    await entry.focus();
    await expect(entry).toBeFocused();
  });

  test('axe: la ficha sin violaciones con el widget cerrado y con el widget abierto desde la entrada', async ({ page }) => {
    await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    await expectNoA11yViolations(page);
    await entryIn(page, name).click();
    await expect(windowOf(page)).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('a 360 px la ficha no desborda, ni cerrada ni con el widget abierto desde la entrada', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await prepare(page);
    const name = await entryName(page);
    await page.goto(fichaUrl());
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    await entryIn(page, name).click();
    await expect(windowOf(page)).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });
});

test.describe('T-190 · sin JavaScript la ficha no se rompe', () => {
  test.use({ javaScriptEnabled: false });

  test('el reloj, el precio y la compra siguen ahí; todo control visible de la entrada es un enlace interno; sin desbordes', async ({ page }) => {
    const res = await page.goto(fichaUrl());
    expect(res?.status()).toBe(OK);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.name);
    await expect(main(page).getByRole('button', { name: BUY_BUTTON })).toBeVisible();
    const entries = main(page).locator('a[href], button').filter({ hasText: FICHA_ENTRY });
    const visible = await entries.evaluateAll((els) =>
      els.filter((el) => el.getClientRects().length > 0).map((el) => ({ tag: el.tagName, href: el.getAttribute('href') })),
    );
    visible.forEach((c) => {
      expect(c.tag, 'sin JavaScript un botón de la entrada no hace nada: debe ser un enlace').toBe('A');
      expect(c.href ?? '').toMatch(INTERNAL);
    });
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });
});

test.describe('T-190 · las páginas prerenderizadas no cambian (D-W2)', () => {
  test('/nosotros, /privacidad y /terminos: mismo widget, sin producto y sin el bloque «Asistente VALMONT» en main', async ({ request }) => {
    const pages = await Promise.all(STATIC_PAGES.map(async (path) => (await request.get(path)).text()));
    const widgets = pages.map((html) => html.match(WIDGET_HTML)?.[NONE] ?? '');
    widgets.forEach((w) => {
      expect(w.length).toBeGreaterThan(NONE);
      expect(w).not.toContain('data-product-slug');
      expect(w).not.toContain('data-product-name');
      expect(w).toBe(widgets[NONE]);
    });
    pages.forEach((html) => expect(html.match(MAIN_HTML)?.[NONE] ?? '').not.toContain('Asistente VALMONT'));
  });
});
