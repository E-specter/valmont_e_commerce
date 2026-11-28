import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { API, browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { api as userApi, makeAdult } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';

// T-154 · contadores de carrito y deseos en la cabecera, con cliente real (D-050): dos clientes `qa-t142-t154-*` (uno con 2 relojes en el
// carrito y 1 en la lista, otro sin nada) que la suite crea y borra. Los relojes son los de la semilla (`DEMO-*`), solo se LEEN: lo único
// que se escribe es el carrito y la lista de los clientes de la suite, que caen con su perfil. Requiere `npm run db:start`, el backend en :8000 y Docker.
// Solo escritorio (escribe datos); el ancho se cambia dentro de cada prueba.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const CREATED = 201;
const FOUND = 302;
const SEE_OTHER = 303;
const NOT_FOUND = 404;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const NO_STORE = 'private, no-store';
const W_DESKTOP = 1280;
const W_PHONE = 375;
const W_SMALL = 360;
const H_DESKTOP = 800;
const H_PHONE = 812;
const TOUCH = 44;
const TOLERANCE = 1; // px
const PAGE_SIZE = 48;
const GONE_PATH = '/qa-t154-no-existe';
const SHOTS = 'test-results/t154';
const SHOT_PHONE_HEIGHT = 140;
const SHOT_DESKTOP_WIDTH = 420;
const SHOT_DESKTOP_HEIGHT = 160;
const WIDE_TEXT = '99+';

// Un valor de `Vary` con Cookie: "Accept-Encoding, Cookie" casa; "Accept-Encoding" no.
// Probar: https://regex101.com/?flavor=javascript&regex=cookie&flags=i
const COOKIE_TOKEN = /cookie/i;
// Cabecera pública: "public, max-age=30" casa; "private, no-store" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Epublic&flags=
const PUBLIC_CC = /^public/;
// Directivas que permitirían una caché compartida: "public" y "s-maxage=1" casan; "private, no-store" no.
// Probar: https://regex101.com/?flavor=javascript&regex=public%7Cs-maxage&flags=
const SHARED_CC = /public|s-maxage/;
// Etiqueta con número: aria-label="Carrito, 2 relojes" casa; aria-label="Carrito" no.
// Probar: https://regex101.com/?flavor=javascript&regex=aria-label%3D%22Carrito%2C%20%5Cd%2B%20relojes%3F%22&flags=
const CART_LABEL_N = /aria-label="Carrito, \d+ relojes?"/;
// Llamada del navegador a la API de compra: ".../cart", ".../cart/items" y ".../wishlist?x=1" casan; "/carrito" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5C%2F(cart%7Cwishlist)(%5C%2F%7C%24%7C%5C%3F)&flags=
const PURCHASE_API = /\/(cart|wishlist)(\/|$|\?)/;
// Página de la lista de deseos o del carrito tras una redirección: ".../cuenta/lista-de-deseos?x" y ".../carrito" casan; "/relojes" no.
// Probar: https://regex101.com/?flavor=javascript&regex=lista-de-deseos%7Ccarrito&flags=
const LIST_OR_CART = /lista-de-deseos|carrito/;

type Cart = { items: { product_id: string }[]; item_count: number };
type Wish = { items: { product_id: string }[]; item_count: number };
type Listed = { id: string; slug: string; availability: { status: string } };
type Box = { x: number; y: number; width: number; height: number } | null;

let env: LiveEnv;
let full: QaUser; // 2 en el carrito, 1 en la lista
let empty: QaUser; // sin nada
let watches: Listed[] = [];

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

// --- ayudantes -----------------------------------------------------------------------------------------------------
/** Ejecuta una función asíncrona por elemento, de uno en uno (comparten datos reales y el mismo navegador). */
const serially = <T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>(async (prev, item) => {
    await prev;
    await fn(item);
  }, Promise.resolve());
async function signedAs(page: Page, user: QaUser): Promise<void> {
  await page.context().clearCookies();
  await page.context().addCookies(browserCookies(user.cookies));
}
async function open(page: Page, path: string): Promise<void> {
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBe(OK);
}
const headerOf = (page: Page): Locator => page.locator('header.site-header').first();
const bag = (page: Page): Locator => headerOf(page).locator('a[href="/carrito"]');
const heart = (page: Page): Locator => headerOf(page).locator('a[href="/cuenta/lista-de-deseos"]');
const account = (page: Page): Locator => headerOf(page).locator('a[href="/cuenta"]');
const burger = (page: Page): Locator => headerOf(page).locator('button[popovertarget]:visible').first();
const badgesOf = (page: Page): Locator => headerOf(page).locator('.badge[data-kind="count"]');
const badgeOf = (link: Locator): Locator => link.locator('xpath=ancestor::span[contains(@class,"site-header__access")]').locator('.badge');
const noOverflow = async (page: Page): Promise<void> => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, 'desplazamiento horizontal').toBeLessThanOrEqual(TOLERANCE);
};
const sized = (page: Page, width: number, height: number): Promise<void> => page.setViewportSize({ width, height });
const cartOf = async (user: QaUser): Promise<Cart> => (await userApi<Cart>(user, 'GET', '/cart')).body;
const wishOf = async (user: QaUser): Promise<Wish> => (await userApi<Wish>(user, 'GET', '/wishlist')).body;
const addToCart = async (user: QaUser, id: string): Promise<number> => (await userApi(user, 'POST', '/cart/items', { body: { product_id: id, quantity: ONE } })).status;
const addToWish = async (user: QaUser, id: string): Promise<number> => (await userApi(user, 'POST', '/wishlist/items', { body: { product_id: id } })).status;

async function emptyBoth(user: QaUser): Promise<void> {
  const [cart, list] = [await cartOf(user), await wishOf(user)];
  await Promise.all([
    ...cart.items.map((l) => userApi(user, 'DELETE', `/cart/items/${l.product_id}`)),
    ...list.items.map((i) => userApi(user, 'DELETE', `/wishlist/items/${i.product_id}`)),
  ]);
}

/** Si el servidor exige tener el reloj en la lista para pasarlo al carrito, se guarda primero y se quita después. */
async function intoCart(user: QaUser, w: Listed): Promise<void> {
  if ([OK, CREATED].includes(await addToCart(user, w.id))) return;
  expect([OK, CREATED], `guardar ${w.slug}`).toContain(await addToWish(user, w.id));
  expect([OK, CREATED], `añadir ${w.slug}`).toContain(await addToCart(user, w.id));
  await userApi(user, 'DELETE', `/wishlist/items/${w.id}`);
}

/** Estado de partida de la suite: los dos primeros relojes en el carrito y el tercero en la lista. */
async function seedFull(): Promise<void> {
  const [a, b, c] = watches;
  await emptyBoth(full);
  await serially([a, b], (w) => intoCart(full, w));
  expect([OK, CREATED], 'guardar el reloj de la lista').toContain(await addToWish(full, c.id));
  expect((await cartOf(full)).item_count, 'carrito de la suite').toBe(TWO);
  expect((await wishOf(full)).item_count, 'lista de la suite').toBe(ONE);
}

/** Petición HTTP cruda al sitio (sin seguir redirecciones), con o sin la sesión de un cliente. */
const raw = (request: APIRequestContext, path: string, user?: QaUser) =>
  request.get(`${BASE}${path}`, { headers: user ? { cookie: user.cookie } : {}, maxRedirects: 0, failOnStatusCode: false });
const varyCookieCount = (vary: string | undefined): number => (vary ?? '').split(',').filter((v) => COOKIE_TOKEN.test(v)).length;

// --- datos de la suite ---------------------------------------------------------------------------------------------
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  full = await createQaUser(env, 't154-full', 'customer');
  empty = await createQaUser(env, 't154-empty', 'customer');
  await makeAdult(full);
  const res = await fetch(`${API}/api/v1/catalog/products?page_size=${PAGE_SIZE}`);
  watches = ((await res.json()) as { items: Listed[] }).items.filter((i) => i.availability.status === 'in_stock');
  if (watches.length < THREE) throw new Error('Se necesitan 3 relojes con stock en la semilla');
  await seedFull();
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  // Primero vaciar por la API (por si el borrado del perfil no cae en cascada) y después borrar a los clientes de la suite.
  if (full) await emptyBoth(full);
  if (empty) await emptyBoth(empty);
  await deleteQaUser(env, full);
  await deleteQaUser(env, empty);
});

// --- cabeceras HTTP --------------------------------------------------------------------------------------------------
test.describe('Cache-Control y Vary en la tienda real', () => {
  const pages = (): string[] => ['/', '/relojes', `/relojes/${watches[NONE].slug}`];

  test('sin sesión: portada, catálogo y ficha conservan `public` y llevan Vary: Cookie una sola vez', async ({ request }) => {
    await Promise.all(
      pages().map(async (path) => {
        const res = await raw(request, path);
        expect(res.status(), path).toBe(OK);
        expect(res.headers()['cache-control'], path).toMatch(PUBLIC_CC);
        expect(varyCookieCount(res.headers().vary), `Vary de ${path}`).toBe(ONE);
        expect(res.headers()['set-cookie'], path).toBeUndefined();
      }),
    );
  });

  test('sin sesión el HTML no lleva contadores ni datos de usuario (es el mismo para todos)', async ({ request }) => {
    const html = await (await raw(request, '/')).text();
    expect(html).not.toMatch(CART_LABEL_N);
    expect(html).toContain('aria-label="Carrito"');
    expect(html).toContain('aria-label="Lista de deseos"');
    expect(html).not.toContain(full.email);
  });

  test('con sesión: portada, catálogo, ficha y /404 salen con `private, no-store`, nunca `public`', async ({ request }) => {
    await Promise.all(
      [...pages(), '/relojes?page=1', GONE_PATH].map(async (path) => {
        const res = await raw(request, path, full);
        expect(res.status(), path).toBe(path === GONE_PATH ? NOT_FOUND : OK);
        expect(res.headers()['cache-control'], path).toBe(NO_STORE);
        expect(res.headers()['cache-control'], path).not.toMatch(SHARED_CC);
      }),
    );
  });

  test('una cookie de sesión manipulada no da contadores: se trata como anónimo (público + Vary)', async ({ request }) => {
    const res = await request.get(`${BASE}/relojes`, { headers: { cookie: 'sb-127-auth-token=base64-AAAA' }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(OK);
    expect(await res.text()).not.toMatch(CART_LABEL_N);
    expect(res.headers()['cache-control']).toMatch(PUBLIC_CC);
    expect(varyCookieCount(res.headers().vary)).toBe(ONE);
  });

  test('las rutas protegidas siguen igual: sin sesión 302 a /ingresar con private, no-store', async ({ request }) => {
    const res = await raw(request, '/carrito');
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe('/ingresar?next=%2Fcarrito');
    expect(res.headers()['cache-control']).toContain(NO_STORE);
  });
});

// --- contadores en pantalla ------------------------------------------------------------------------------------------
test.describe('la cabecera con cliente real', () => {
  test('2 relojes en el carrito y 1 en la lista → «Carrito, 2 relojes» y «Lista de deseos, 1 reloj guardado», con los números sobre los iconos', async ({ page }) => {
    await signedAs(page, full);
    await serially(['/', '/relojes', `/relojes/${watches[NONE].slug}`], async (path) => {
      await open(page, path);
      await expect(bag(page), path).toHaveAttribute('aria-label', 'Carrito, 2 relojes');
      await expect(heart(page), path).toHaveAttribute('aria-label', 'Lista de deseos, 1 reloj guardado');
      await expect(badgeOf(bag(page)), path).toHaveText(String(TWO));
      await expect(badgeOf(heart(page)), path).toHaveText(String(ONE));
      await expect(account(page), path).toHaveAttribute('aria-label', 'Mi cuenta');
      await expect(badgesOf(page)).toHaveCount(TWO);
    });
  });

  test('el número es el mismo que ven /carrito y /cuenta/lista-de-deseos (y el que da la API)', async ({ page }) => {
    await signedAs(page, full);
    const [cart, list] = [await cartOf(full), await wishOf(full)];
    await open(page, '/carrito');
    await expect(page.locator('main li[id^="linea-"]')).toHaveCount(cart.item_count);
    await expect(badgeOf(bag(page))).toHaveText(String(cart.item_count));
    await open(page, '/cuenta/lista-de-deseos');
    await expect(page.locator('main ul > li')).toHaveCount(list.item_count);
    await expect(badgeOf(heart(page))).toHaveText(String(list.item_count));
  });

  test('el badge es decorativo: aria-hidden, fuera de todo enlace o botón, y la bolsa tiene un único nombre accesible con el número', async ({ page }) => {
    await signedAs(page, full);
    await open(page, '/');
    await expect(badgesOf(page).first()).toHaveAttribute('aria-hidden', 'true');
    expect(await badgesOf(page).evaluateAll((els) => els.map((e) => e.closest('a, button') === null))).toEqual([true, true]);
    await expect(page.getByRole('link', { name: 'Carrito, 2 relojes' })).toHaveCount(ONE);
    await expect(page.getByRole('link', { name: 'Carrito', exact: true })).toHaveCount(NONE);
  });

  test('cliente nuevo, sin nada → sin badges y con los nombres de siempre', async ({ page }) => {
    await signedAs(page, empty);
    await open(page, '/');
    await expect(badgesOf(page)).toHaveCount(NONE);
    await expect(bag(page)).toHaveAttribute('aria-label', 'Carrito');
    await expect(heart(page)).toHaveAttribute('aria-label', 'Lista de deseos');
  });

  test('sin sesión no hay badges ni llamadas del navegador a /cart o /wishlist', async ({ page }) => {
    await page.context().clearCookies();
    const seen: string[] = [];
    page.on('request', (r) => seen.push(r.url()));
    await open(page, '/');
    await expect(badgesOf(page)).toHaveCount(NONE);
    expect(seen.filter((u) => PURCHASE_API.test(u))).toEqual([]);
  });

  test('el siguiente GET ya trae el número nuevo: quitar desde la interfaz (PRG) y añadir por la API', async ({ page }) => {
    const [a, , c] = watches;
    await signedAs(page, full);
    await open(page, '/cuenta/lista-de-deseos');
    await page.locator('main ul > li').first().getByRole('button', { name: 'Quitar de la lista de deseos' }).click();
    await page.waitForURL(LIST_OR_CART);
    await expect(heart(page)).toHaveAttribute('aria-label', 'Lista de deseos'); // llegó a 0: no se pinta
    await expect(badgesOf(page).filter({ hasText: String(ONE) })).toHaveCount(NONE);
    await expect(bag(page)).toHaveAttribute('aria-label', 'Carrito, 2 relojes');
    await open(page, '/carrito');
    await page.locator('main li[id^="linea-"]').first().getByRole('button', { name: 'Quitar' }).click();
    await page.waitForURL(LIST_OR_CART);
    await expect(bag(page)).toHaveAttribute('aria-label', 'Carrito, 1 reloj');
    await expect(badgeOf(bag(page))).toHaveText(String(ONE));
    expect([OK, CREATED]).toContain(await addToWish(full, a.id));
    await open(page, '/relojes');
    await expect(heart(page)).toHaveAttribute('aria-label', 'Lista de deseos, 1 reloj guardado');
    await intoCart(full, c); // el tercer reloj no estaba en el carrito: pasa de 1 a 2 líneas
    await open(page, '/relojes');
    await expect(bag(page)).toHaveAttribute('aria-label', 'Carrito, 2 relojes');
    await seedFull(); // estado de partida para el resto de la suite
  });

  test('cerrar sesión → la siguiente carga sale sin badges y pública de nuevo', async ({ page, request }) => {
    await signedAs(page, full);
    await open(page, '/');
    await expect(badgesOf(page)).toHaveCount(TWO);
    const out = await page.request.post(`${BASE}/salir`, { headers: { origin: BASE }, maxRedirects: 0, failOnStatusCode: false });
    expect([FOUND, SEE_OTHER]).toContain(out.status());
    await open(page, '/');
    await expect(badgesOf(page)).toHaveCount(NONE);
    expect((await raw(request, '/')).headers()['cache-control']).toMatch(PUBLIC_CC);
  });
});

// --- accesibilidad y responsive ------------------------------------------------------------------------------------------
test.describe('accesibilidad y diseño con contadores', () => {
  const sizes: [number, number][] = [[W_DESKTOP, H_DESKTOP], [W_PHONE, H_PHONE]];

  sizes.forEach(([width, height]) => {
    test(`axe sin infracciones con sesión y contadores a ${width} px (portada y catálogo), sin errores de consola`, async ({ page }) => {
      const errors = collectConsoleErrors(page);
      await signedAs(page, full);
      await sized(page, width, height);
      await serially(['/', '/relojes'], async (path) => {
        await open(page, path);
        await expect(badgesOf(page)).toHaveCount(TWO);
        await expectNoA11yViolations(page);
        await noOverflow(page);
      });
      expect(errors).toEqual([]);
    });

    test(`axe sin infracciones sin sesión a ${width} px`, async ({ page }) => {
      await page.context().clearCookies();
      await sized(page, width, height);
      await open(page, '/');
      await expect(badgesOf(page)).toHaveCount(NONE);
      await expectNoA11yViolations(page);
    });
  });

  const boxesOf = async (page: Page): Promise<Record<string, Box>> => ({
    corazon: await heart(page).boundingBox(),
    bolsa: await bag(page).boundingBox(),
    cuenta: await account(page).boundingBox(),
    // En escritorio el botón del menú está oculto (sin caja): `count()` no espera, `boundingBox()` sí.
    menu: (await burger(page).count()) > NONE ? await burger(page).boundingBox() : null,
  });

  test('360 px: sin desplazamiento horizontal y los cuatro botones NO se mueven ni cambian de tamaño con contadores', async ({ page }) => {
    await sized(page, W_SMALL, H_PHONE);
    await signedAs(page, empty);
    await open(page, '/');
    await noOverflow(page);
    const without = await boxesOf(page);
    await signedAs(page, full);
    await open(page, '/');
    await noOverflow(page);
    const withCounts = await boxesOf(page);
    await page.screenshot({ path: `${SHOTS}-360-con-contadores.png`, clip: { x: NONE, y: NONE, width: W_SMALL, height: SHOT_PHONE_HEIGHT } });
    expect(withCounts).toEqual(without);
    Object.entries(withCounts).forEach(([name, box]) => {
      expect(box, name).not.toBeNull();
      expect(Math.round(box?.width ?? NONE), `${name} ancho`).toBeGreaterThanOrEqual(TOUCH);
      expect(Math.round(box?.height ?? NONE), `${name} alto`).toBeGreaterThanOrEqual(TOUCH);
    });
  });

  test('1280 px: los accesos no se mueven y el badge queda dentro del objetivo de 44 px, en su esquina superior derecha', async ({ page }) => {
    await sized(page, W_DESKTOP, H_DESKTOP);
    await signedAs(page, empty);
    await open(page, '/');
    const before = await boxesOf(page);
    await signedAs(page, full);
    await open(page, '/');
    const after = await boxesOf(page);
    expect(after).toEqual(before);
    await page.screenshot({ path: `${SHOTS}-1280-con-contadores.png`, clip: { x: W_DESKTOP - SHOT_DESKTOP_WIDTH, y: NONE, width: SHOT_DESKTOP_WIDTH, height: SHOT_DESKTOP_HEIGHT } });
    await serially([heart(page), bag(page)], async (link) => {
      const [box, badge] = [await link.boundingBox(), await badgeOf(link).boundingBox()];
      expect(box && badge).toBeTruthy();
      expect((badge?.x ?? NONE) + (badge?.width ?? NONE), 'borde derecho dentro del botón').toBeLessThanOrEqual((box?.x ?? NONE) + (box?.width ?? NONE) + TOLERANCE);
      expect(badge?.x ?? NONE, 'dentro por la izquierda').toBeGreaterThanOrEqual((box?.x ?? NONE) - TOLERANCE);
      expect(badge?.y ?? NONE, 'arriba, dentro del botón').toBeGreaterThanOrEqual((box?.y ?? NONE) - TOLERANCE);
      expect((badge?.y ?? NONE) + (badge?.height ?? NONE), 'no baja del botón').toBeLessThanOrEqual((box?.y ?? NONE) + (box?.height ?? NONE) + TOLERANCE);
      expect(await badgeOf(link).evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
    });
  });

  test('«99+» no desborda: con el texto largo el badge sigue dentro de la ventana a 360 px y no hay desplazamiento', async ({ page }) => {
    await sized(page, W_SMALL, H_PHONE);
    await signedAs(page, full);
    await open(page, '/');
    await badgesOf(page).evaluateAll((els, text) => els.forEach((e) => e.replaceChildren(text)), WIDE_TEXT);
    await noOverflow(page);
    await serially([heart(page), bag(page)], async (link) => {
      const [box, badge] = [await link.boundingBox(), await badgeOf(link).boundingBox()];
      expect((badge?.x ?? NONE) + (badge?.width ?? NONE)).toBeLessThanOrEqual(W_SMALL);
      expect((badge?.x ?? NONE) + (badge?.width ?? NONE)).toBeLessThanOrEqual((box?.x ?? NONE) + (box?.width ?? NONE) + TOLERANCE);
    });
  });

  test('teclado: el orden de tabulación de la cabecera es el mismo con y sin contadores (el badge no recibe foco)', async ({ page }) => {
    const tabStops = async (user: QaUser): Promise<string[]> => {
      await signedAs(page, user);
      await open(page, '/');
      return headerOf(page).evaluate((h) => [...h.querySelectorAll<HTMLElement>('a[href], button, input, [tabindex]')].filter((e) => e.tabIndex >= 0).map((e) => e.getAttribute('href') ?? e.tagName));
    };
    const withCounts = await tabStops(full);
    expect(withCounts).toEqual(await tabStops(empty));
  });
});
