import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { QA_PHRASE, browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { api as userApi, makeAdult } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import { activeCategories, addImage, api as adminApi, cleanup, createProductViaApi, unique, type ApiProduct } from './helpers/t147';

// T-062 · «Añadir al carrito» y corazón de deseos en la ficha /relojes/[slug] contra el stack real (D-050): un administrador y un cliente `qa-t142-t062-*`
// creados y borrados por la suite, y tres productos propios `QA-T147-*` (con imagen, publicados, nombres normales) que la suite también borra. Los relojes de la
// semilla no se tocan. El stock solo se cambia en productos de la suite y vuelve a su valor. Requiere `npm run db:start`, el backend en :8000 y Docker.
// Solo escritorio: escribe datos; el ancho se cambia dentro de cada prueba. Ejecutar solo este archivo (`--workers=1`, `E2E_PORT` propio).
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const CREATED = 201;
const FOUND = 302;
const SEE_OTHER = 303;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const CONFLICT = 409;
const UNSUPPORTED = 415;
const NO_CHANGE = 422;
const NOT_FOUND = 404;
const MAX_PER_WATCH = 5;
const H_DESKTOP = 800;
const H_PHONE = 812;
const H_SMALL = 740;
const NO_STORE = 'private, no-store';
const CACHE_PUBLIC = 'public, max-age=30, stale-while-revalidate=60';
const STOCK = 6;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const LEAD_DAYS = 14;
const W_DESKTOP = 1280;
const W_PHONE = 375;
const W_SMALL = 360;
const VIEWPORTS = [
  { width: W_DESKTOP, height: H_DESKTOP },
  { width: W_PHONE, height: H_PHONE },
];
const FOREIGN_ORIGINS: (string | undefined)[] = ['https://evil.example', 'null', 'http://localhost:4999', undefined];
const HOSTILE_BACK = ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil.example'];
const ADD = 'Añadir al carrito';
const SAVE = 'Guardar en lista de deseos';
const UNSAVE = 'Quitar de la lista de deseos';
const MSG_SOLD_OUT = 'Este reloj está agotado por ahora.';

type CartApi = { items: { product_id: string; quantity: number }[]; item_count: number };
type WishApi = { items: { product_id: string }[]; item_count: number };
type Seeded = { id: string; name: string; slug: string };

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
const P = {} as Record<'a' | 'b' | 'c', Seeded>;
const mark = unique();
const LAST = -1;
const CULPRITS_MAX = 6;
const CLASS_MAX = 40;
const TEXT_MAX = 60;

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

// --- ayudantes de datos -----------------------------------------------------------------------------------------
async function seedProduct(categoryId: string, tag: string, name: string, extra: Record<string, unknown> = {}): Promise<Seeded> {
  const slug = `qa-t062-${tag}-${unique().toLowerCase()}`;
  const made: ApiProduct = await createProductViaApi(admin, categoryId, { name, slug, ...extra });
  await addImage(admin, made.id, `Imagen de ${name}`);
  expect((await adminApi(admin, 'POST', `/catalog/admin/products/${made.id}/publish`)).status, `publicar ${tag}`).toBe(OK);
  await setStock(made.id, STOCK);
  return { id: made.id, name, slug: made.slug };
}

/** Fija las unidades físicas del producto de la suite (entrada al principio; después, ajuste al valor contado). */
async function setStock(productId: string, units: number): Promise<void> {
  const current = (await adminApi<{ on_hand: number }>(admin, 'GET', `/inventory/admin/stock/${productId}`)).body.on_hand;
  if (current === units) return;
  const body = units > current ? { kind: 'entrada', quantity: units - current } : { kind: 'ajuste_inventario', quantity: units };
  const res = await adminApi(admin, 'POST', `/inventory/admin/stock/${productId}/movements`, { ...body, note: 'QA T-062' });
  expect([CREATED, OK, NO_CHANGE], `stock de ${productId}`).toContain(res.status);
}

const cartOf = async (): Promise<CartApi> => (await userApi<CartApi>(customer, 'GET', '/cart')).body;
const wishOf = async (): Promise<WishApi> => (await userApi<WishApi>(customer, 'GET', '/wishlist')).body;
const qtyOf = async (id: string): Promise<number> => (await cartOf()).items.find((l) => l.product_id === id)?.quantity ?? NONE;
const wishIds = async (): Promise<string[]> => (await wishOf()).items.map((i) => i.product_id);
async function reset(): Promise<void> {
  await Promise.all((await cartOf()).items.map((l) => userApi(customer, 'DELETE', `/cart/items/${l.product_id}`)));
  await Promise.all((await wishOf()).items.map((i) => userApi(customer, 'DELETE', `/wishlist/items/${i.product_id}`)));
  await Promise.all(Object.values(P).map((p) => setStock(p.id, STOCK)));
}

// --- ayudantes de pantalla -------------------------------------------------------------------------------------
const pathOf = (p: Seeded): string => `/relojes/${p.slug}`;
const asUser = (page: Page): Promise<void> => page.context().addCookies(browserCookies(customer.cookies));
async function open(page: Page, path: string): Promise<void> {
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBe(OK);
}
const addButton = (page: Page) => page.getByRole('button', { name: ADD, exact: true });
const heartButton = (page: Page, label: string = SAVE) => page.getByRole('button', { name: label, exact: true });
const noOverflow = async (page: Page): Promise<void> => {
  // T-207: una pasada completa dio 346 px de desborde que no se repitió ni a solas ni en 12 ejecuciones en paralelo. Hipótesis: con `astro dev` saturado se medía
  // antes de que llegaran las hojas de estilo o las fuentes. Se espera a la red inactiva y a las fuentes, y la medida se reintenta hasta asentarse.
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  const measure = (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // Si desborda, el mensaje nombra a los elementos que se salen por la derecha (el ancho de la ventana y el texto que llevan).
  const culprits = (): Promise<string[]> =>
    page.evaluate(
      ([max, classMax, textMax]) =>
        [...document.querySelectorAll('body *')]
          .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
          .slice(0, max)
          .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, classMax)}|${Math.round(el.getBoundingClientRect().right)}px|${(el.textContent ?? '').trim().slice(0, textMax)}`),
      [CULPRITS_MAX, CLASS_MAX, TEXT_MAX] as const,
    );
  await expect.poll(measure, { message: 'desplazamiento horizontal' }).toBeLessThanOrEqual(ONE).catch(async (e: unknown) => {
    throw new Error(`${(e as Error).message}\nElementos que se salen: ${(await culprits()).join(' || ')}`);
  });
};
/** Ejecuta una función asíncrona por elemento, de uno en uno (comparten datos reales y el mismo navegador). */
const serially = <T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>(async (prev, item) => {
    await prev;
    await fn(item);
  }, Promise.resolve());

/** Contexto del navegador sin JavaScript con la sesión del cliente (los formularios deben bastar). */
async function noScriptPage(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE, viewport: VIEWPORTS[NONE] });
  await context.addCookies(browserCookies(customer.cookies));
  return { page: await context.newPage(), close: () => context.close() };
}

const post = (request: APIRequestContext, p: Seeded, init: { form?: Record<string, string>; data?: string; contentType?: string; origin?: string | undefined; user?: boolean }) =>
  request.post(`${BASE}${pathOf(p)}`, {
    headers: { ...(init.user ? { cookie: customer.cookie } : {}), ...(init.origin ? { origin: init.origin } : {}), ...(init.contentType ? { 'content-type': init.contentType } : {}) },
    form: init.form,
    data: init.data,
    maxRedirects: 0,
    failOnStatusCode: false,
  });
const act = (p: Seeded, action: string, extra: Record<string, string> = {}): Record<string, string> => ({ _action: action, product_id: p.id, volver: pathOf(p), ...extra });

// --- datos de la suite ------------------------------------------------------------------------------------------
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't062-admin', 'admin');
  customer = await createQaUser(env, 't062-cust', 'customer');
  await makeAdult(customer);
  // T-207: la última categoría activa; las demás suites publican en la primera y sus relojes (p. ej. el de nombre larguísimo de t060) salían como «relacionados» de esta ficha.
  const category = (await activeCategories(admin)).at(LAST);
  if (!category) throw new Error('no hay una categoría activa para los productos de la suite');
  P.a = await seedProduct(category.id, 'a', `Reloj QA T062 Alfa ${mark}`);
  P.b = await seedProduct(category.id, 'b', `Reloj QA T062 Beta ${mark}`);
  P.c = await seedProduct(category.id, 'c', `Reloj QA T062 Gamma ${mark}`, { order_policy: 'made_to_order', lead_time_days: LEAD_DAYS });
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !admin) return;
  info.setTimeout(HOOK_TIMEOUT);
  // Primero el cliente (su carrito y su lista caen con su perfil) y después los productos que esas filas referenciaban.
  await deleteQaUser(env, customer);
  const left = await cleanup(admin);
  await deleteQaUser(env, admin);
  expect(left, 'quedaron productos de la suite').toBe(NONE);
});

// --- seguridad HTTP y caché -------------------------------------------------------------------------------------
test.describe('seguridad y caché', () => {
  test('la ficha anónima sigue siendo pública con Vary: Cookie y sin datos del usuario; la de un cliente es private, no-store', async ({ request }) => {
    await reset();
    await userApi(customer, 'POST', '/wishlist/items', { body: { product_id: P.a.id } });
    const anon = await request.get(`${BASE}${pathOf(P.a)}`);
    expect(anon.status()).toBe(OK);
    expect(anon.headers()['cache-control']).toBe(CACHE_PUBLIC);
    expect(anon.headers().vary?.toLowerCase()).toContain('cookie');
    const html = await anon.text();
    [customer.email, customer.id, customer.token].forEach((secret) => expect(html).not.toContain(secret));
    expect(html).toContain(`aria-label="${SAVE}"`);
    const mine = await request.get(`${BASE}${pathOf(P.a)}`, { headers: { cookie: customer.cookie } });
    expect(mine.status()).toBe(OK);
    expect(mine.headers()['cache-control']).toBe(NO_STORE);
    expect(await mine.text()).toContain(`aria-label="${UNSAVE}"`);
  });

  test('sin sesión: los tres POST → 303 a /ingresar?next=<ficha>, private, no-store y no tocan carrito ni lista', async ({ request }) => {
    await reset();
    await serially(['cart-add', 'wishlist-add', 'wishlist-remove'], async (action) => {
      const res = await post(request, P.a, { form: act(P.a, action), origin: BASE });
      expect(res.status(), action).toBe(SEE_OTHER);
      expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(pathOf(P.a))}`);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
    });
    expect((await cartOf()).items).toEqual([]);
    expect(await wishIds()).toEqual([]);
  });

  test('Origin ajeno, «null» o ausente → 403; cuerpo que no es un formulario → 415; nada cambia', async ({ request }) => {
    await reset();
    await serially(['cart-add', 'wishlist-add'], (action) =>
      serially(FOREIGN_ORIGINS, async (origin) => {
        const res = await post(request, P.a, { form: act(P.a, action), origin, user: true });
        // Con Origin de otro sitio responde antes el control de Astro (sin cabecera de caché; un 403 no es cacheable); sin Origin, la página (no-store).
        expect(res.status(), `${action} con Origin ${origin ?? '(ausente)'}`).toBe(FORBIDDEN);
        expect(res.headers()['cache-control'] ?? NO_STORE).toBe(NO_STORE);
      }),
    );
    const json = await post(request, P.a, { data: JSON.stringify(act(P.a, 'cart-add')), contentType: 'application/json', origin: BASE, user: true });
    expect(json.status()).toBe(UNSUPPORTED);
    expect((await cartOf()).items).toEqual([]);
    expect(await wishIds()).toEqual([]);
  });

  test('entradas hostiles → 400 sin tocar nada, también el product_id de OTRO reloj', async ({ request }) => {
    await reset();
    const bad: Record<string, string>[] = [
      act(P.a, 'wipe'),
      act(P.a, 'remove'),
      act(P.a, 'to-cart'),
      { ...act(P.a, 'cart-add'), product_id: 'no-es-un-uuid' },
      { ...act(P.a, 'cart-add'), product_id: `${P.a.id}/../x` },
      act(P.a, 'cart-add', { user_id: customer.id }),
      act(P.a, 'cart-add', { price: '1' }),
      act(P.a, 'cart-add', { quantity: '9' }),
      act(P.a, 'wishlist-add', { total: '1' }),
      { ...act(P.a, 'cart-add'), product_id: P.b.id },
      { ...act(P.a, 'wishlist-add'), product_id: P.b.id },
      { ...act(P.a, 'wishlist-remove'), product_id: P.b.id },
    ];
    await serially(bad, async (form) => {
      const res = await post(request, P.a, { form, origin: BASE, user: true });
      expect(res.status(), JSON.stringify(form)).toBe(BAD_REQUEST);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
      expect(await res.text()).not.toContain(customer.id);
    });
    // Sin sesión también (la validación va antes que ingresar).
    expect((await post(request, P.a, { form: { ...act(P.a, 'cart-add'), product_id: P.b.id }, origin: BASE })).status()).toBe(BAD_REQUEST);
    expect((await cartOf()).items).toEqual([]);
    expect(await wishIds()).toEqual([]);
  });

  test('volver hostil se ignora: se vuelve a la ficha y el carrito sigue en /carrito', async ({ request }) => {
    await reset();
    await serially(HOSTILE_BACK, async (volver) => {
      const heart = await post(request, P.a, { form: act(P.a, 'wishlist-add', { volver }), origin: BASE, user: true });
      expect(heart.status(), volver).toBe(SEE_OTHER);
      expect(new URL(heart.headers().location ?? '', BASE).origin).toBe(BASE);
      expect(new URL(heart.headers().location ?? '', BASE).pathname).toBe(pathOf(P.a));
      const cart = await post(request, P.a, { form: act(P.a, 'cart-add', { volver }), origin: BASE, user: true });
      expect(cart.headers().location).toBe(`/carrito?agregado=${P.a.id}`);
    });
  });

  test('volver = otra ruta interna: 303 a esa ruta tal cual (con consulta y fragmento), sin ?deseos=', async ({ request }) => {
    await reset();
    const back = `/relojes?marca=x#reloj-${P.a.slug}`;
    await serially(['wishlist-add', 'wishlist-remove'], async (action) => {
      const res = await post(request, P.a, { form: act(P.a, action, { volver: back }), origin: BASE, user: true });
      expect(res.status(), action).toBe(SEE_OTHER);
      expect(res.headers().location).toBe(back);
    });
  });

  test('ninguna acción por GET: ?_action=cart-add&product_id=… no cambia el carrito', async ({ request }) => {
    await reset();
    await request.get(`${BASE}${pathOf(P.a)}?_action=cart-add&product_id=${P.a.id}`, { headers: { cookie: customer.cookie } });
    expect((await cartOf()).items).toEqual([]);
  });

  test('un reloj que no existe → 404 también por POST', async ({ request }) => {
    const res = await request.post(`${BASE}/relojes/qa-t062-no-existe`, { form: { _action: 'cart-add', product_id: P.a.id }, headers: { origin: BASE, cookie: customer.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(NOT_FOUND);
  });
});

// --- sin sesión ---------------------------------------------------------------------------------------------------
test.describe('sin sesión', () => {
  test.use({ javaScriptEnabled: true });

  test('«Añadir al carrito» lleva a /ingresar?next=<ficha> y tras ingresar se vuelve a la ficha; no se añadió nada', async ({ page }) => {
    await reset();
    await open(page, pathOf(P.a));
    await addButton(page).click();
    await expect(page).toHaveURL(`${BASE}/ingresar?next=${encodeURIComponent(pathOf(P.a))}`);
    await page.locator('input[autocomplete="email"]').fill(customer.email);
    await page.locator('input[autocomplete="current-password"]').fill(QA_PHRASE);
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await page.waitForURL(`${BASE}${pathOf(P.a)}`);
    await expect(heartButton(page)).toBeVisible();
    expect(await qtyOf(P.a.id)).toBe(NONE);
  });

  test('el corazón lleva a /ingresar?next=<ficha> y vuelve a la ficha tras ingresar; la lista sigue vacía', async ({ page }) => {
    await reset();
    await open(page, pathOf(P.a));
    await heartButton(page).click();
    await expect(page).toHaveURL(`${BASE}/ingresar?next=${encodeURIComponent(pathOf(P.a))}`);
    await page.locator('input[autocomplete="email"]').fill(customer.email);
    await page.locator('input[autocomplete="current-password"]').fill(QA_PHRASE);
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await page.waitForURL(`${BASE}${pathOf(P.a)}`);
    expect(await wishIds()).toEqual([]);
  });

  test('sin JavaScript: el mismo recorrido funciona con formularios', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE });
    try {
      const page = await context.newPage();
      await open(page, pathOf(P.a));
      await addButton(page).click();
      await expect(page).toHaveURL(`${BASE}/ingresar?next=${encodeURIComponent(pathOf(P.a))}`);
    } finally {
      await context.close();
    }
  });
});

// --- carrito -------------------------------------------------------------------------------------------------------
test.describe('añadir al carrito (con sesión)', () => {
  test('desde la ficha el reloj queda en /carrito con el aviso de añadido; añadir otra vez suma la cantidad (comprobado por API)', async ({ page }) => {
    await reset();
    await asUser(page);
    await open(page, pathOf(P.a));
    const errors = collectConsoleErrors(page);
    await addButton(page).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${P.a.id}`);
    await expect(page.locator(`li[id="linea-${P.a.id}"]`)).toContainText(P.a.name);
    await expect(page.locator('main [role="status"]').first()).toContainText(P.a.name);
    expect(await qtyOf(P.a.id)).toBe(ONE);
    await open(page, pathOf(P.a));
    await addButton(page).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${P.a.id}`);
    expect(await qtyOf(P.a.id)).toBe(TWO);
    expect(errors).toEqual([]);
  });

  test('sin JavaScript también funciona', async ({ browser }) => {
    await reset();
    const plain = await noScriptPage(browser);
    try {
      await open(plain.page, pathOf(P.b));
      await addButton(plain.page).click();
      await plain.page.waitForURL(`${BASE}/carrito?agregado=${P.b.id}`);
      await expect(plain.page.locator(`li[id="linea-${P.b.id}"]`)).toContainText(P.b.name);
      expect(await qtyOf(P.b.id)).toBe(ONE);
    } finally {
      await plain.close();
    }
  });

  test('tras la compra más allá del tope por reloj la ficha muestra el aviso 409 del servidor y la cantidad no cambia', async ({ request, page }) => {
    await reset();
    await userApi(customer, 'POST', '/cart/items', { body: { product_id: P.a.id, quantity: MAX_PER_WATCH } });
    expect(await qtyOf(P.a.id)).toBe(MAX_PER_WATCH);
    const res = await post(request, P.a, { form: act(P.a, 'cart-add'), origin: BASE, user: true });
    expect(res.status()).toBe(CONFLICT);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    expect(await res.text()).toContain(`Puedes llevar como máximo ${MAX_PER_WATCH} unidades de cada reloj.`);
    expect(await qtyOf(P.a.id)).toBe(MAX_PER_WATCH);
    await asUser(page);
    await open(page, pathOf(P.a));
    await addButton(page).click();
    await expect(page.locator('main [role="alert"]').first()).toContainText(`Puedes llevar como máximo ${MAX_PER_WATCH} unidades de cada reloj.`);
    expect(await qtyOf(P.a.id)).toBe(MAX_PER_WATCH);
  });

  test('reloj «bajo pedido»: se puede añadir y la disponibilidad dice el plazo', async ({ page }) => {
    await reset();
    await asUser(page);
    await open(page, pathOf(P.c));
    await expect(page.locator('main')).toContainText(`Bajo pedido, entrega estimada en ${LEAD_DAYS} días`);
    await expect(addButton(page)).toBeEnabled();
    await addButton(page).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${P.c.id}`);
    expect(await qtyOf(P.c.id)).toBe(ONE);
  });
});

// --- lista de deseos -------------------------------------------------------------------------------------------------
test.describe('corazón de deseos (con sesión)', () => {
  test('guardar → aviso y corazón marcado; aparece en /cuenta/lista-de-deseos; quitar → aviso y corazón sin marcar', async ({ page }) => {
    await reset();
    await asUser(page);
    await open(page, pathOf(P.a));
    await expect(heartButton(page)).toHaveAttribute('aria-pressed', 'false');
    await heartButton(page).click();
    await page.waitForURL(`${BASE}${pathOf(P.a)}?deseos=guardado`);
    await expect(page.locator('main [role="status"]').first()).toBeVisible();
    await expect(heartButton(page, UNSAVE)).toHaveAttribute('aria-pressed', 'true');
    expect(await wishIds()).toEqual([P.a.id]);
    await open(page, '/cuenta/lista-de-deseos');
    await expect(page.locator('main ul > li').filter({ hasText: P.a.name })).toBeVisible();
    await open(page, pathOf(P.a));
    await heartButton(page, UNSAVE).click();
    await page.waitForURL(`${BASE}${pathOf(P.a)}?deseos=quitado`);
    await expect(heartButton(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await wishIds()).toEqual([]);
  });

  test('guardar dos veces no duplica (idempotente), también por POST directo', async ({ request }) => {
    await reset();
    await serially([ONE, TWO], async () => {
      const res = await post(request, P.a, { form: act(P.a, 'wishlist-add'), origin: BASE, user: true });
      expect(res.status()).toBe(SEE_OTHER);
      expect(res.headers().location).toBe(`${pathOf(P.a)}?deseos=guardado`);
    });
    expect(await wishIds()).toEqual([P.a.id]);
  });

  test('quitar un reloj que no está guardado también redirige con ?deseos=quitado', async ({ request }) => {
    await reset();
    const res = await post(request, P.a, { form: act(P.a, 'wishlist-remove'), origin: BASE, user: true });
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers().location).toBe(`${pathOf(P.a)}?deseos=quitado`);
  });

  test('sin JavaScript también funciona (guardar y quitar)', async ({ browser }) => {
    await reset();
    const plain = await noScriptPage(browser);
    try {
      await open(plain.page, pathOf(P.b));
      await heartButton(plain.page).click();
      await plain.page.waitForURL(`${BASE}${pathOf(P.b)}?deseos=guardado`);
      await expect(heartButton(plain.page, UNSAVE)).toHaveAttribute('aria-pressed', 'true');
      expect(await wishIds()).toEqual([P.b.id]);
      await heartButton(plain.page, UNSAVE).click();
      await plain.page.waitForURL(`${BASE}${pathOf(P.b)}?deseos=quitado`);
      expect(await wishIds()).toEqual([]);
    } finally {
      await plain.close();
    }
  });

  test('aislamiento: el corazón refleja la lista de quien mira, no la de otro cliente', async ({ request }) => {
    await reset();
    await userApi(customer, 'POST', '/wishlist/items', { body: { product_id: P.a.id } });
    const html = await (await request.get(`${BASE}${pathOf(P.a)}?user_id=${customer.id}`)).text();
    expect(html).toContain(`aria-label="${SAVE}"`);
    expect(html).not.toContain(`aria-label="${UNSAVE}"`);
  });
});

// --- agotado --------------------------------------------------------------------------------------------------------
test.describe('reloj agotado (stock 0 por el administrador)', () => {
  test.afterEach(async () => {
    if (!P.b) return; // en el proyecto móvil (pruebas omitidas) `beforeAll` no creó los datos
    await setStock(P.b.id, STOCK);
  });

  test('botón «Agotado» deshabilitado con el precio visible y el corazón activo; con y sin sesión', async ({ page, browser }) => {
    await reset();
    await setStock(P.b.id, NONE);
    await open(page, pathOf(P.b));
    const soldOut = page.getByRole('button', { name: 'Agotado', exact: true });
    await expect(soldOut).toBeDisabled();
    await expect(addButton(page)).toHaveCount(NONE);
    await expect(page.locator('main')).toContainText('S/');
    await expect(heartButton(page)).toBeEnabled();
    const plain = await noScriptPage(browser);
    try {
      await open(plain.page, pathOf(P.b));
      await expect(plain.page.getByRole('button', { name: 'Agotado', exact: true })).toBeDisabled();
      await expect(plain.page.locator('main')).toContainText('S/');
      await heartButton(plain.page).click();
      await plain.page.waitForURL(`${BASE}${pathOf(P.b)}?deseos=guardado`);
      expect(await wishIds()).toEqual([P.b.id]);
    } finally {
      await plain.close();
    }
  });

  test('un POST directo de cart-add sobre el agotado → 409 con «Este reloj está agotado por ahora.» y el carrito sigue vacío', async ({ request }) => {
    await reset();
    await setStock(P.b.id, NONE);
    const res = await post(request, P.b, { form: act(P.b, 'cart-add'), origin: BASE, user: true });
    expect(res.status()).toBe(CONFLICT);
    expect(await res.text()).toContain(MSG_SOLD_OUT);
    expect((await cartOf()).items).toEqual([]);
  });
});

// --- accesibilidad y responsive ---------------------------------------------------------------------------------------
test.describe('accesibilidad y responsive', () => {
  test('axe (WCAG 2.2 AA) y sin desplazamiento horizontal a 1280 y 375, sin sesión', async ({ page }) => {
    await reset();
    await serially(VIEWPORTS, async (size) => {
      await page.setViewportSize(size);
      await open(page, pathOf(P.a));
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
  });

  test('axe y sin desplazamiento horizontal a 1280 y 375, con sesión: sin marcar, marcado, con aviso y con error', async ({ page }) => {
    await reset();
    await asUser(page);
    await serially(VIEWPORTS, async (size) => {
      await page.setViewportSize(size);
      await open(page, pathOf(P.a));
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
    await userApi(customer, 'POST', '/wishlist/items', { body: { product_id: P.a.id } });
    await serially(VIEWPORTS, async (size) => {
      await page.setViewportSize(size);
      await open(page, `${pathOf(P.a)}?deseos=guardado`);
      await expect(heartButton(page, UNSAVE)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('main [role="status"]').first()).toBeVisible();
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
    // Estado de error: carrito al tope y un nuevo intento desde la propia ficha.
    await userApi(customer, 'POST', '/cart/items', { body: { product_id: P.a.id, quantity: MAX_PER_WATCH } });
    await serially(VIEWPORTS, async (size) => {
      await page.setViewportSize(size);
      await open(page, pathOf(P.a));
      await addButton(page).click();
      await expect(page.locator('main [role="alert"]').first()).toBeVisible();
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
  });

  test('reloj agotado: axe y sin desplazamiento horizontal a 1280 y 375', async ({ page }) => {
    await reset();
    await setStock(P.b.id, NONE);
    try {
      await asUser(page);
      await serially(VIEWPORTS, async (size) => {
        await page.setViewportSize(size);
        await open(page, pathOf(P.b));
        await expectNoA11yViolations(page);
        await noOverflow(page);
      });
    } finally {
      await setStock(P.b.id, STOCK);
    }
  });

  test('360 px: sin desplazamiento horizontal, con y sin sesión, y los dos botones se ven y miden al menos 44 px', async ({ page }) => {
    await reset();
    await page.setViewportSize({ width: W_SMALL, height: H_SMALL });
    await open(page, pathOf(P.a));
    await noOverflow(page);
    await asUser(page);
    await open(page, pathOf(P.a));
    await noOverflow(page);
    const MIN_TOUCH = 44;
    const boxes = await Promise.all([addButton(page).boundingBox(), heartButton(page).boundingBox()]);
    boxes.forEach((box) => {
      expect(box).not.toBeNull();
      expect(box?.height ?? NONE).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(box?.width ?? NONE).toBeGreaterThanOrEqual(MIN_TOUCH);
    });
  });
});
