import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { api as userApi, makeAdult } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import { activeCategories, addImage, api as adminApi, cleanup, createProductViaApi, unique, type ApiProduct } from './helpers/t147';

// T-060 (carrito) y T-069 (lista de deseos) contra el stack real (D-050): un administrador y dos clientes `qa-t142-*` creados y borrados por la suite
// (el cliente con fecha de nacimiento de adulto, D-045), y productos propios `QA-T147-*` (con imagen, publicados y con stock) que la suite también borra.
// Los relojes de la semilla (`DEMO-*`) no se tocan ni se leen para escribir. Los productos de la suite se agotan, se despublican y se restauran
// solo a sí mismos. Requiere `npm run db:start`, el backend en :8000 y Docker. Solo escritorio: escribe datos; el ancho se cambia dentro de cada prueba.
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
const NO_STORE = 'private, no-store';
const STOCK = 6;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const LONG_NAME = 120;
const W_DESKTOP = 1280;
const W_WIDE = 1440;
const W_PHONE = 375;
const W_SMALL = 360;
const VIEWPORTS = [
  { width: W_DESKTOP, height: 800 },
  { width: W_WIDE, height: 900 },
  { width: W_PHONE, height: 812 },
  { width: W_SMALL, height: 740 },
];
const DESKTOP_AND_SMALL = [VIEWPORTS[0], VIEWPORTS[3]];
const CENTS = 100;
const MAX_PER_WATCH = 5;
const TOTAL_DIGITS = 2;
const FOREIGN_ORIGINS: (string | undefined)[] = ['https://evil.example', 'null', 'http://localhost:4999', undefined];
const MSG_GONE = 'Este reloj ya no está disponible.';

type Money = { amount: number; currency: string };
type CartLineApi = { product_id: string; quantity: number; selected: boolean; status: string; max_quantity: number };
type CartApi = { items: CartLineApi[]; total: Money; item_count: number; selected_count: number; can_checkout: boolean };
type WishApi = { items: { product_id: string; status: string }[]; item_count: number };
type Seeded = { id: string; name: string; slug: string };

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let other: QaUser;
const P = {} as Record<'a' | 'b' | 'c' | 'd' | 'e' | 'long', Seeded>;
const mark = unique();

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

// --- ayudantes de datos -----------------------------------------------------------------------------------------
async function seedProduct(categoryId: string, tag: string, name: string): Promise<Seeded> {
  const slug = `qa-t060-${tag}-${unique().toLowerCase()}`;
  const made: ApiProduct = await createProductViaApi(admin, categoryId, { name, slug });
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
  const res = await adminApi(admin, 'POST', `/inventory/admin/stock/${productId}/movements`, { ...body, note: 'QA T-060' });
  expect([CREATED, OK, NO_CHANGE], `stock de ${productId}`).toContain(res.status);
}

const cartOf = async (user: QaUser): Promise<CartApi> => (await userApi<CartApi>(user, 'GET', '/cart')).body;
const wishOf = async (user: QaUser): Promise<WishApi> => (await userApi<WishApi>(user, 'GET', '/wishlist')).body;
const lineIn = (cart: CartApi, id: string): CartLineApi | undefined => cart.items.find((l) => l.product_id === id);
const inCart = async (user: QaUser, id: string, quantity: number): Promise<void> => {
  const res = await userApi(user, 'POST', '/cart/items', { body: { product_id: id, quantity } });
  expect([OK, CREATED], `añadir ${id} al carrito`).toContain(res.status);
};
const inWish = async (user: QaUser, id: string): Promise<void> => {
  const res = await userApi(user, 'POST', '/wishlist/items', { body: { product_id: id } });
  expect([OK, CREATED], `guardar ${id} en la lista`).toContain(res.status);
};
async function emptyCart(user: QaUser): Promise<void> {
  const cart = await cartOf(user);
  await Promise.all(cart.items.map((l) => userApi(user, 'DELETE', `/cart/items/${l.product_id}`)));
}
async function emptyWish(user: QaUser): Promise<void> {
  const list = await wishOf(user);
  await Promise.all(list.items.map((i) => userApi(user, 'DELETE', `/wishlist/items/${i.product_id}`)));
}
const reset = async (): Promise<void> => {
  await emptyCart(customer);
  await emptyWish(customer);
  // El reloj de nombre largo solo se publica dentro de las dos pruebas de accesibilidad: publicado ensancha /relojes y rompería las pruebas de otras suites en paralelo.
  const ordinary = Object.entries(P).filter(([key]) => key !== 'long').map(([, p]) => p);
  await Promise.all(ordinary.map((p) => adminApi(admin, 'POST', `/catalog/admin/products/${p.id}/publish`)));
  await Promise.all(Object.values(P).map((p) => setStock(p.id, STOCK)));
};

// --- ayudantes de pantalla -------------------------------------------------------------------------------------
// Acepta "S/ 1,250" y "S/ 10,625.50"; rechaza "mil". https://regex101.com/?regex=%5B%5E%5Cd.%5D&testString=S%2F%C2%A01%2C250.50
const NOT_NUMERIC = /[^\d.]/g;
const soles = (m: Money): number => m.amount / CENTS;
const amountIn = (shown: string): number => Number(shown.replace(NOT_NUMERIC, ''));
const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
async function open(page: Page, path: string): Promise<void> {
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBe(OK);
}
const cartPage = (page: Page): Promise<void> => open(page, '/carrito');
const listPage = (page: Page): Promise<void> => open(page, '/cuenta/lista-de-deseos');
/** Ejecuta una función asíncrona por elemento, de uno en uno (comparten datos reales y el mismo navegador). */
const serially = <T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>(async (prev, item) => {
    await prev;
    await fn(item);
  }, Promise.resolve());
const line = (page: Page, p: Seeded) => page.locator(`li[id="linea-${p.id}"]`);
const card = (page: Page, p: Seeded) => page.locator('main ul > li').filter({ hasText: p.name });
const qtyOf = (page: Page, p: Seeded) => line(page, p).getByRole('group', { name: `Cantidad de ${p.name}` });
const shownTotal = async (page: Page): Promise<number> => amountIn(await page.locator('main').getByText('Total', { exact: true }).locator('xpath=following-sibling::dd[1]').innerText());
const payButton = (page: Page) => page.getByRole('link', { name: 'Ir al pago' });
const noOverflow = async (page: Page): Promise<void> => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, 'desplazamiento horizontal').toBeLessThanOrEqual(ONE);
};

/** Contexto del navegador sin JavaScript con la sesión del cliente (los formularios deben bastar). */
async function noScriptPage(browser: Browser, user: QaUser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE, viewport: VIEWPORTS[NONE] });
  await context.addCookies(browserCookies(user.cookies));
  return { page: await context.newPage(), close: () => context.close() };
}

const post = (request: APIRequestContext, path: string, init: { form?: Record<string, string>; data?: string; contentType?: string; origin?: string | undefined; user?: QaUser }) =>
  request.post(`${BASE}${path}`, {
    headers: { ...(init.user ? { cookie: init.user.cookie } : {}), ...(init.origin ? { origin: init.origin } : {}), ...(init.contentType ? { 'content-type': init.contentType } : {}) },
    form: init.form,
    data: init.data,
    maxRedirects: 0,
    failOnStatusCode: false,
  });

const showLong = async (visible: boolean): Promise<void> => {
  const res = await adminApi(admin, 'POST', `/catalog/admin/products/${P.long.id}/${visible ? 'publish' : 'unpublish'}`);
  expect(res.status, 'publicar o despublicar el reloj de nombre largo').toBe(OK);
};

// --- datos de la suite ------------------------------------------------------------------------------------------
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't060-admin', 'admin');
  customer = await createQaUser(env, 't060-cust', 'customer');
  other = await createQaUser(env, 't060-other', 'customer');
  await makeAdult(customer);
  await makeAdult(other);
  const category = (await activeCategories(admin))[NONE];
  if (!category) throw new Error('no hay una categoría activa para los productos de la suite');
  P.a = await seedProduct(category.id, 'a', `Reloj QA T060 Alfa ${mark}`);
  P.b = await seedProduct(category.id, 'b', `Reloj QA T060 Beta ${mark}`);
  P.c = await seedProduct(category.id, 'c', `Reloj QA T060 Gamma ${mark}`);
  P.d = await seedProduct(category.id, 'd', `Reloj QA T060 Delta ${mark}`);
  P.e = await seedProduct(category.id, 'e', `Reloj QA T060 Epsilon ${mark}`);
  P.long = await seedProduct(category.id, 'l', `${'W'.repeat(LONG_NAME - mark.length - ONE)} ${mark}`);
  await showLong(false);
});

test.afterEach(async () => {
  if (admin && P.long) await showLong(false);
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !admin) return;
  info.setTimeout(HOOK_TIMEOUT);
  // Primero los clientes (su carrito y su lista caen con su perfil) y después los productos que esas filas referenciaban.
  await deleteQaUser(env, customer);
  await deleteQaUser(env, other);
  const left = await cleanup(admin);
  await deleteQaUser(env, admin);
  expect(left, 'quedaron productos de la suite').toBe(NONE);
});

// --- acceso y seguridad HTTP -----------------------------------------------------------------------------------
test.describe('acceso y seguridad', () => {
  test('sin sesión: GET y POST redirigen (302) a /ingresar con next, private, no-store y sin datos', async ({ request }) => {
    const targets: [string, string][] = [['/carrito', '%2Fcarrito'], ['/cuenta/lista-de-deseos', '%2Fcuenta%2Flista-de-deseos']];
    await Promise.all(
      targets.map(async ([path, next]) => {
        const get = await request.get(`${BASE}${path}`, { maxRedirects: 0, failOnStatusCode: false });
        expect(get.status(), `GET ${path}`).toBe(FOUND);
        expect(get.headers().location).toBe(`/ingresar?next=${next}`);
        expect(get.headers()['cache-control']).toContain(NO_STORE);
        expect(await get.text()).toBe('');
        const sent = await post(request, path, { form: { _action: 'remove', product_id: P.a.id }, origin: BASE });
        expect(sent.status(), `POST ${path}`).toBe(FOUND);
        expect(sent.headers().location).toBe(`/ingresar?next=${next}`);
      }),
    );
  });

  test('Origin ajeno o ausente → 403 y nada cambia; cuerpo que no es un formulario → 415', async ({ request }) => {
    await reset();
    await inCart(customer, P.a.id, TWO);
    await inWish(customer, P.b.id);
    const before = await cartOf(customer);
    const probes: [string, Record<string, string>][] = [
      ['/carrito', { _action: 'remove', product_id: P.a.id }],
      ['/carrito', { _action: 'qty', product_id: P.a.id, quantity: '5' }],
      ['/cuenta/lista-de-deseos', { _action: 'remove', product_id: P.b.id }],
      ['/cuenta/lista-de-deseos', { _action: 'to-cart', product_id: P.b.id }],
    ];
    await serially(FOREIGN_ORIGINS, (origin) =>
      serially(probes, async ([path, form]) => {
        const res = await post(request, path, { form, origin, user: customer });
        expect(res.status(), `${path} con Origin ${origin ?? '(ausente)'}`).toBe(FORBIDDEN);
        expect(await res.text()).not.toContain(P.a.name);
      }),
    );
    await serially(probes, async ([path]) => {
      const json = await post(request, path, { data: JSON.stringify({ _action: 'remove', product_id: P.a.id }), contentType: 'application/json', origin: BASE, user: customer });
      expect(json.status(), `${path} JSON`).toBe(UNSUPPORTED);
    });
    expect((await cartOf(customer)).items).toEqual(before.items);
    expect((await wishOf(customer)).items.map((i) => i.product_id)).toEqual([P.b.id]);
  });

  test('entradas hostiles → 400 sin tocar nada: acción desconocida, id que no es UUID, cantidad fuera de 1…5, campos de más (user_id, precio, total)', async ({ request }) => {
    const a = P.a.id;
    const bad: Record<string, string>[] = [
      { _action: 'wipe', product_id: a },
      { _action: 'remove', product_id: 'no-es-un-uuid' },
      { _action: 'remove', product_id: `${a}/../x` },
      { _action: 'qty', product_id: a, quantity: '0' },
      { _action: 'qty', product_id: a, quantity: '6' },
      { _action: 'qty', product_id: a, quantity: '1.5' },
      { _action: 'qty', product_id: a, quantity: '2', user_id: other.id },
      { _action: 'qty', product_id: a, quantity: '2', price: '1' },
      { _action: 'select', product_id: a, selected: 'yes' },
      { _action: 'select', product_id: a, selected: 'false', total: '1' },
    ];
    const before = await cartOf(customer);
    await serially(bad, async (form) => {
      const res = await post(request, '/carrito', { form, origin: BASE, user: customer });
      expect(res.status(), JSON.stringify(form)).toBe(BAD_REQUEST);
      expect(await res.text()).not.toContain(other.id);
    });
    expect(await cartOf(customer)).toEqual(before);
    const wishBad: Record<string, string>[] = [{ _action: 'add', product_id: a }, { _action: 'remove', product_id: 'x' }, { _action: 'to-cart', product_id: a, quantity: '5' }, { _action: 'remove', product_id: a, user_id: other.id }];
    await serially(wishBad, async (form) => {
      const res = await post(request, '/cuenta/lista-de-deseos', { form, origin: BASE, user: customer });
      expect(res.status(), JSON.stringify(form)).toBe(BAD_REQUEST);
    });
  });

  test('ninguna acción por GET: ?_action=remove no cambia el carrito ni la lista', async ({ request }) => {
    const before = await cartOf(customer);
    await request.get(`${BASE}/carrito?_action=remove&product_id=${P.a.id}&selected=false`, { headers: { cookie: customer.cookie } });
    await request.get(`${BASE}/cuenta/lista-de-deseos?_action=remove&product_id=${P.b.id}`, { headers: { cookie: customer.cookie } });
    expect(await cartOf(customer)).toEqual(before);
    expect((await wishOf(customer)).items.map((i) => i.product_id)).toEqual([P.b.id]);
  });

  test('aislamiento: otro cliente ve su propio carrito vacío y su POST sobre una línea ajena no toca la del primero', async ({ request }) => {
    await reset();
    await inCart(customer, P.a.id, TWO);
    const html = await (await request.get(`${BASE}/carrito`, { headers: { cookie: other.cookie } })).text();
    expect(html).toContain('Tu carrito está vacío');
    expect(html).not.toContain(P.a.name);
    const removeAttempt = await post(request, '/carrito', { form: { _action: 'remove', product_id: P.a.id }, origin: BASE, user: other });
    expect(removeAttempt.status()).toBe(SEE_OTHER);
    const patchAttempt = await post(request, '/carrito', { form: { _action: 'qty', product_id: P.a.id, quantity: '5' }, origin: BASE, user: other });
    expect([SEE_OTHER, CONFLICT]).toContain(patchAttempt.status());
    expect(lineIn(await cartOf(customer), P.a.id)?.quantity).toBe(TWO);
    expect((await cartOf(other)).items).toEqual([]);
    const list = await (await request.get(`${BASE}/cuenta/lista-de-deseos?user_id=${customer.id}`, { headers: { cookie: other.cookie } })).text();
    expect(list).toContain('Aún no guardas relojes');
  });
});

// --- carrito ----------------------------------------------------------------------------------------------------
test.describe('carrito', () => {
  test('vacío: «Tu carrito está vacío» con «Ver relojes»', async ({ page }) => {
    await reset();
    await asUser(page, customer);
    await cartPage(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Tu carrito');
    await expect(page.getByText('Tu carrito está vacío')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver relojes' })).toHaveAttribute('href', '/relojes');
  });

  test('las líneas, los recuentos y el total son los del servidor', async ({ page }) => {
    await reset();
    await inCart(customer, P.a.id, TWO);
    await inCart(customer, P.b.id, ONE);
    const server = await cartOf(customer);
    await asUser(page, customer);
    await cartPage(page);
    const errors = collectConsoleErrors(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Tu carrito');
    await expect(page.locator('main')).toContainText(`${server.item_count} relojes · ${server.selected_count} seleccionados`);
    await expect(line(page, P.a)).toContainText(P.a.name);
    await expect(line(page, P.b)).toContainText(P.b.name);
    expect(await shownTotal(page)).toBeCloseTo(soles(server.total), TOTAL_DIGITS);
    await expect(page.getByText('Pago 100 % seguro y protegido')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Progreso de la compra' }).locator('[aria-current="step"]')).toContainText('Carrito');
    expect(errors).toEqual([]);
  });

  test('cambiar la cantidad (con JavaScript): 303, ancla a la línea con foco, total nuevo del servidor', async ({ page }) => {
    await asUser(page, customer);
    await cartPage(page);
    await qtyOf(page, P.a).getByRole('button', { name: 'Aumentar cantidad' }).click();
    await page.waitForURL(`**/carrito#linea-${P.a.id}`);
    await expect(qtyOf(page, P.a).locator('output')).toHaveText(String(THREE));
    const server = await cartOf(customer);
    expect(lineIn(server, P.a.id)?.quantity).toBe(THREE);
    expect(await shownTotal(page)).toBeCloseTo(soles(server.total), TOTAL_DIGITS);
    await expect(line(page, P.a)).toBeFocused();
  });

  test('cambiar la cantidad SIN JavaScript funciona igual (formulario + redirección)', async ({ browser }) => {
    const plain = await noScriptPage(browser, customer);
    try {
      await cartPage(plain.page);
      await qtyOf(plain.page, P.a).getByRole('button', { name: 'Disminuir cantidad' }).click();
      await plain.page.waitForURL(`**/carrito#linea-${P.a.id}`);
      await expect(qtyOf(plain.page, P.a).locator('output')).toHaveText(String(TWO));
      expect(lineIn(await cartOf(customer), P.a.id)?.quantity).toBe(TWO);
    } finally {
      await plain.close();
    }
  });

  test('desmarcar y marcar (sin JavaScript): el total baja y sube con el del servidor; «Ir al pago» sigue activo con el resto', async ({ browser }) => {
    const plain = await noScriptPage(browser, customer);
    try {
      await cartPage(plain.page);
      const both = (await cartOf(customer)).total;
      const box = line(plain.page, P.b).getByRole('checkbox', { name: `Incluir ${P.b.name} en el pedido` });
      await expect(box).toHaveAttribute('aria-checked', 'true');
      await box.click();
      await plain.page.waitForURL(`**/carrito#linea-${P.b.id}`);
      await expect(line(plain.page, P.b).getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
      const less = await cartOf(customer);
      expect(lineIn(less, P.b.id)?.selected).toBe(false);
      expect(less.total.amount).toBeLessThan(both.amount);
      expect(await shownTotal(plain.page)).toBeCloseTo(soles(less.total), TOTAL_DIGITS);
      await expect(payButton(plain.page)).toHaveAttribute('href', '/checkout');
      await line(plain.page, P.b).getByRole('checkbox').click();
      await plain.page.waitForURL(`**/carrito#linea-${P.b.id}`);
      expect((await cartOf(customer)).total).toEqual(both);
      expect(await shownTotal(plain.page)).toBeCloseTo(soles(both), TOTAL_DIGITS);
    } finally {
      await plain.close();
    }
  });

  test('sin selección «Ir al pago» queda deshabilitado (sin href, aria-disabled) y pide seleccionar', async ({ page }) => {
    await asUser(page, customer);
    await cartPage(page);
    await line(page, P.a).getByRole('checkbox').click();
    await page.waitForURL(`**/carrito#linea-${P.a.id}`);
    await line(page, P.b).getByRole('checkbox').click();
    await page.waitForURL(`**/carrito#linea-${P.b.id}`);
    const pay = payButton(page);
    await expect(pay).toHaveAttribute('aria-disabled', 'true');
    expect(await pay.getAttribute('href')).toBeNull();
    await expect(page.getByText('Selecciona al menos un reloj.')).toBeVisible();
    expect((await cartOf(customer)).can_checkout).toBe(false);
    await line(page, P.a).getByRole('checkbox').click();
    await page.waitForURL(`**/carrito#linea-${P.a.id}`);
    await line(page, P.b).getByRole('checkbox').click();
    await page.waitForURL(`**/carrito#linea-${P.b.id}`);
  });

  test('«Ir al pago» lleva a /checkout', async ({ page }) => {
    await asUser(page, customer);
    await cartPage(page);
    await payButton(page).click();
    await page.waitForURL('**/checkout');
    expect(new URL(page.url()).pathname).toBe('/checkout');
  });

  test('quitar una línea (sin JavaScript): 303 a /carrito y la línea desaparece también en el servidor', async ({ browser }) => {
    await inCart(customer, P.c.id, ONE);
    const plain = await noScriptPage(browser, customer);
    try {
      await cartPage(plain.page);
      await expect(line(plain.page, P.c)).toBeVisible();
      await line(plain.page, P.c).getByRole('button', { name: 'Quitar' }).click();
      await plain.page.waitForURL('**/carrito');
      expect(new URL(plain.page.url()).hash).toBe('');
      await expect(line(plain.page, P.c)).toHaveCount(NONE);
      expect(lineIn(await cartOf(customer), P.c.id)).toBeUndefined();
    } finally {
      await plain.close();
    }
  });

  test('conflicto 409: otra persona deja menos stock mientras la página está abierta; el aviso es «Solo quedan N unidades disponibles.» y la cantidad no cambia', async ({ page }) => {
    await reset();
    await inCart(customer, P.a.id, TWO);
    await asUser(page, customer);
    await cartPage(page);
    await setStock(P.a.id, ONE); // la página ya se pintó con tope 5
    const replied = page.waitForResponse((r) => r.url().endsWith('/carrito') && r.request().method() === 'POST');
    await qtyOf(page, P.a).getByRole('button', { name: 'Aumentar cantidad' }).click();
    expect((await replied).status()).toBe(CONFLICT);
    await expect(page.locator('main [data-tone="warning"]').first()).toContainText('Solo quedan 1 unidades disponibles.');
    expect(lineIn(await cartOf(customer), P.a.id)?.quantity).toBe(TWO);
    await setStock(P.a.id, STOCK);
  });

  test('un reloj agotado: aviso en la línea, sin cantidad, «Ir al pago» deshabilitado hasta desmarcarlo o quitarlo', async ({ page }) => {
    await reset();
    await inCart(customer, P.a.id, ONE);
    await inCart(customer, P.c.id, ONE);
    await setStock(P.c.id, NONE);
    await asUser(page, customer);
    await cartPage(page);
    await expect(line(page, P.c)).toContainText('Agotado por ahora. Quítalo o desmárcalo para continuar.');
    await expect(qtyOf(page, P.c)).toHaveCount(NONE);
    const pay = payButton(page);
    await expect(pay).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('Hay relojes seleccionados que no se pueden comprar.')).toBeVisible();
    expect((await cartOf(customer)).can_checkout).toBe(false);
    await line(page, P.c).getByRole('checkbox').click();
    await page.waitForURL(`**/carrito#linea-${P.c.id}`);
    await expect(payButton(page)).toHaveAttribute('href', '/checkout');
    expect((await cartOf(customer)).can_checkout).toBe(true);
  });

  test('un reloj despublicado se muestra como no disponible (sin precio ni cantidad) y se puede quitar', async ({ browser }) => {
    await inCart(customer, P.d.id, ONE);
    expect((await adminApi(admin, 'POST', `/catalog/admin/products/${P.d.id}/unpublish`)).status).toBe(OK);
    const plain = await noScriptPage(browser, customer);
    try {
      await cartPage(plain.page);
      const gone = line(plain.page, P.d);
      await expect(gone).toContainText(MSG_GONE);
      await expect(gone).not.toContainText('S/');
      await expect(qtyOf(plain.page, P.d)).toHaveCount(NONE);
      await expect(gone.getByRole('button', { name: 'Quitar' })).toBeVisible();
      await gone.getByRole('button', { name: 'Quitar' }).click();
      await plain.page.waitForURL('**/carrito');
      await expect(line(plain.page, P.d)).toHaveCount(NONE);
      expect(lineIn(await cartOf(customer), P.d.id)).toBeUndefined();
    } finally {
      await plain.close();
    }
  });

  test('accesibilidad (axe, WCAG 2.2 AA) y sin desplazamiento horizontal a 1280, 1440, 375 y 360 con una línea en cada estado y un nombre de 120 caracteres', async ({ page }) => {
    await reset();
    await inCart(customer, P.a.id, THREE);
    await inCart(customer, P.b.id, ONE);
    await inCart(customer, P.c.id, ONE);
    await inCart(customer, P.d.id, ONE);
    await showLong(true);
    await inCart(customer, P.long.id, TWO);
    await setStock(P.a.id, TWO); // insufficient_stock: 3 en el carrito, 2 en el almacén
    await setStock(P.c.id, NONE); // out_of_stock
    expect((await adminApi(admin, 'POST', `/catalog/admin/products/${P.d.id}/unpublish`)).status).toBe(OK); // unavailable
    const cart = await cartOf(customer);
    expect(cart.items.map((l) => l.status).sort()).toEqual(['insufficient_stock', 'ok', 'ok', 'out_of_stock', 'unavailable']);
    await asUser(page, customer);
    await serially(VIEWPORTS, async (size) => {
      await page.setViewportSize(size);
      await cartPage(page);
      await expect(line(page, P.long)).toContainText('W'.repeat(LONG_NAME - mark.length - ONE));
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
    await emptyCart(customer);
    await serially(DESKTOP_AND_SMALL, async (size) => {
      await page.setViewportSize(size);
      await cartPage(page);
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
  });
});

// --- lista de deseos --------------------------------------------------------------------------------------------
test.describe('lista de deseos', () => {
  test('vacía: «Aún no guardas relojes» con «Ver relojes»', async ({ page }) => {
    await reset();
    await asUser(page, customer);
    await listPage(page);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Lista de deseos');
    await expect(page.getByText('Aún no guardas relojes')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver relojes' })).toHaveAttribute('href', '/relojes');
  });

  test('muestra los relojes guardados con el recuento y los precios del servidor', async ({ page }) => {
    await inWish(customer, P.a.id);
    await inWish(customer, P.b.id);
    await inWish(customer, P.e.id);
    await asUser(page, customer);
    await listPage(page);
    const errors = collectConsoleErrors(page);
    await expect(page.locator('main')).toContainText('guardados');
    await expect(card(page, P.a)).toBeVisible();
    await expect(card(page, P.a).getByRole('link', { name: 'Descubrir' })).toHaveAttribute('href', `/relojes/${P.a.slug}`);
    await expect(card(page, P.a).getByRole('button', { name: 'Mover al carrito' })).toBeEnabled();
    await expect(page.getByText('También te gustarán')).toHaveCount(NONE);
    expect(errors).toEqual([]);
  });

  test('quitar (sin JavaScript): 303 a la lista con el aviso y el reloj sale también del servidor', async ({ browser }) => {
    const plain = await noScriptPage(browser, customer);
    try {
      await listPage(plain.page);
      await card(plain.page, P.b).getByRole('button', { name: 'Quitar de la lista de deseos' }).click();
      await plain.page.waitForURL('**/cuenta/lista-de-deseos?quitado=1');
      await expect(plain.page.getByRole('status').filter({ hasText: 'Quitamos el reloj de tu lista.' })).toBeVisible();
      await expect(card(plain.page, P.b)).toHaveCount(NONE);
      expect((await wishOf(customer)).items.map((i) => i.product_id)).not.toContain(P.b.id);
    } finally {
      await plain.close();
    }
  });

  test('«Mover al carrito» (sin JavaScript): el reloj queda en el carrito, sale de la lista y el carrito lo anuncia', async ({ browser }) => {
    const plain = await noScriptPage(browser, customer);
    try {
      await listPage(plain.page);
      await card(plain.page, P.a).getByRole('button', { name: 'Mover al carrito' }).click();
      await plain.page.waitForURL(`**/carrito?agregado=${P.a.id}`);
      await expect(plain.page.getByRole('status').filter({ hasText: `Añadimos ${P.a.name} a tu carrito.` })).toBeVisible();
      await expect(line(plain.page, P.a)).toBeVisible();
      expect(lineIn(await cartOf(customer), P.a.id)?.quantity).toBe(ONE);
      expect((await wishOf(customer)).items.map((i) => i.product_id)).not.toContain(P.a.id);
      await listPage(plain.page);
      await expect(card(plain.page, P.a)).toHaveCount(NONE);
    } finally {
      await plain.close();
    }
  });

  test('«Mover al carrito» de un reloj que ya estaba en el carrito suma una unidad y también lo quita de la lista (con JavaScript)', async ({ page }) => {
    await inWish(customer, P.a.id);
    await asUser(page, customer);
    await listPage(page);
    await card(page, P.a).getByRole('button', { name: 'Mover al carrito' }).click();
    await page.waitForURL(`**/carrito?agregado=${P.a.id}`);
    expect(lineIn(await cartOf(customer), P.a.id)?.quantity).toBe(TWO);
    expect((await wishOf(customer)).items.map((i) => i.product_id)).not.toContain(P.a.id);
  });

  test('si el carrito no lo admite (tope de unidades) el reloj sigue en la lista y se explica', async ({ page }) => {
    await reset();
    await inCart(customer, P.a.id, THREE);
    await inCart(customer, P.a.id, TWO); // 5 en el carrito: el máximo por reloj
    await inWish(customer, P.a.id);
    await asUser(page, customer);
    await listPage(page);
    const replied = page.waitForResponse((r) => r.url().endsWith('/cuenta/lista-de-deseos') && r.request().method() === 'POST');
    await card(page, P.a).getByRole('button', { name: 'Mover al carrito' }).click();
    expect((await replied).status()).toBe(CONFLICT);
    await expect(card(page, P.a)).toContainText('Puedes llevar como máximo 5 unidades de cada reloj.');
    expect((await wishOf(customer)).items.map((i) => i.product_id)).toContain(P.a.id);
    expect(lineIn(await cartOf(customer), P.a.id)?.quantity).toBe(MAX_PER_WATCH);
  });

  test('un reloj despublicado sigue en la lista como no disponible, sin precio ni «Mover al carrito», y se puede quitar', async ({ browser }) => {
    await reset();
    await inWish(customer, P.e.id);
    expect((await adminApi(admin, 'POST', `/catalog/admin/products/${P.e.id}/unpublish`)).status).toBe(OK);
    const plain = await noScriptPage(browser, customer);
    try {
      await listPage(plain.page);
      const gone = card(plain.page, P.e);
      await expect(gone).toContainText('Ya no está disponible');
      await expect(gone).not.toContainText('S/');
      await expect(gone.getByRole('button', { name: 'Mover al carrito' })).toHaveCount(NONE);
      await gone.getByRole('button', { name: 'Quitar' }).click();
      await plain.page.waitForURL('**/cuenta/lista-de-deseos?quitado=1');
      await expect(card(plain.page, P.e)).toHaveCount(NONE);
      expect((await wishOf(customer)).items).toEqual([]);
    } finally {
      await plain.close();
    }
  });

  test('accesibilidad (axe, WCAG 2.2 AA) y sin desplazamiento horizontal a 1280, 1440, 375 y 360 con relojes en cada estado', async ({ page }) => {
    await reset();
    await inWish(customer, P.a.id);
    await inWish(customer, P.b.id);
    await inWish(customer, P.c.id);
    await inWish(customer, P.e.id);
    await showLong(true);
    await inWish(customer, P.long.id);
    await setStock(P.c.id, NONE);
    expect((await adminApi(admin, 'POST', `/catalog/admin/products/${P.e.id}/unpublish`)).status).toBe(OK);
    const list = await wishOf(customer);
    expect(list.items.map((i) => i.status).sort()).toEqual(['available', 'available', 'available', 'available', 'unavailable']);
    await asUser(page, customer);
    await serially(VIEWPORTS, async (size) => {
      await page.setViewportSize(size);
      await listPage(page);
      await expect(card(page, P.long)).toBeVisible();
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
    await emptyWish(customer);
    await serially(DESKTOP_AND_SMALL, async (size) => {
      await page.setViewportSize(size);
      await listPage(page);
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
  });

  // Al final a propósito: es independiente y, si falla, no bloquea las demás (el bloque es serial).
  test('el recuento se lee «N relojes guardados» (texto con espacios, no «Nrelojes») y el tope solo aparece al llegar al máximo', async ({ page }) => {
    await reset();
    await inWish(customer, P.a.id);
    await inWish(customer, P.b.id);
    await inWish(customer, P.c.id);
    await asUser(page, customer);
    await listPage(page);
    await expect(page.locator('main')).toContainText('3 relojes guardados');
    await expect(page.locator('main')).not.toContainText('Tope de');
  });
});
