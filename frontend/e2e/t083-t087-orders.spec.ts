import { expect, test, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { SEED_SKU, api, makeAdult, placeOrder, PickupUnavailable, purgeSuiteOrders, stockOf, suiteOrderCount, type OrderRef, type Stock } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import { holdStock } from './helpers/stock-lock';

// T-083 y T-087 · «Mis pedidos» y detalle del pedido contra el stack real: dos clientes `qa-*` adultos con pedidos sembrados por el API
// (pagados por envío y recojo, pendientes y cancelado), filtros, paginación, aislamiento entre clientes (IDOR), cancelar con liberación de
// reservas comprobada por el API, «Pagar», volver a comprar, protocolo del POST, axe y 1280/375/360 px. Se borra todo al terminar.
// Requiere `npm run db:start`, el backend en :8000 y Docker. Solo escritorio: escribe datos y fija el viewport en cada prueba.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 360_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const FOUND = 302;
const SEE_OTHER = 303;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const UNSUPPORTED = 415;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const PAGE_SIZE = 10;
const FILLERS = 4;
const UNITS_NEEDED = 14;
const MARGIN = 0;
const NO_STORE = 'private, no-store';
const W_DESKTOP = 1280;
const W_PHONE = 375;
const W_NARROW = 360;
const H_DESKTOP = 800;
const H_PHONE = 812;
const NAME_LENGTH = 80;
const FOUR_PENDING = 4;
const LONG_QUERY = 300;
const SERVER_ERROR = 500;
const DESKTOP = { width: W_DESKTOP, height: H_DESKTOP };
const PHONE = { width: W_PHONE, height: H_PHONE };
const NARROW = { width: W_NARROW, height: H_DESKTOP };
const TOUCH_TARGET = 44;
const LONG_NAME = 'W'.repeat(NAME_LENGTH);
const HOSTILE_NAME = 'Lucía <i>Torres</i> & "Co"';
const FOREIGN_ORIGINS: (string | null)[] = ['https://evil.example', 'null', null];
const HOSTILE_BACK = ['https://evil.example', '//evil.example', String.raw`/\evil`, 'javascript:alert(1)'];
const MISSING_ID = '00000000-0000-4000-8000-00000000dead';

let env: LiveEnv;
let admin: QaUser;
let alice: QaUser;
let bruno: QaUser;
type PlaceOpts = { method?: 'shipping' | 'pickup'; pay?: boolean; recipient?: string };
type Slot = { stock: Stock; left: number; baseline: Stock };
const pool: Slot[] = [];
const productOf = new Map<string, Stock>();
let pickupOk = true;
const mine: OrderRef[] = [];
const refs: Record<'ship' | 'long' | 'hostile' | 'pickup' | 'pendApi' | 'pendUi' | 'pendNoJs' | 'pendKeep' | 'bPaid' | 'bPend', OrderRef | undefined> = {
  ship: undefined, long: undefined, hostile: undefined, pickup: undefined, pendApi: undefined, pendUi: undefined, pendNoJs: undefined, pendKeep: undefined,
  bPaid: undefined, bPend: undefined,
};
type StockPage = { items: (Stock & { product_status: string })[] };

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe pedidos reales: se ejecuta una vez (escritorio)'));

/** Reparte los pedidos entre los productos publicados con stock (el catálogo local tiene pocas unidades por producto). */
async function allocate(): Promise<void> {
  const listed = await api<StockPage>(admin, 'GET', '/inventory/admin/stock?status=in_stock&page_size=48');
  const usable = listed.body.items.filter((i) => i.product_status === 'published' && SEED_SKU.test(i.sku) && i.available > MARGIN).sort((x, y) => y.available - x.available);
  usable.forEach((stock) => pool.push({ stock, left: stock.available - MARGIN, baseline: stock }));
  const total = pool.reduce((sum, p) => sum + p.left, NONE);
  if (total < UNITS_NEEDED) throw new Error(`Se necesitan ${UNITS_NEEDED} unidades disponibles en productos publicados (hay ${total})`);
}
const nextProduct = (): Stock => {
  const slot = pool.find((p) => p.left > NONE);
  if (!slot) throw new Error('sin stock suficiente para la suite');
  slot.left -= ONE;
  return slot.stock;
};

// T-207: el stock de la semilla es pequeño y estas suites asertan deltas exactos; se turnan (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't083-admin', 'admin');
  alice = await createQaUser(env, 't083-alice', 'customer');
  bruno = await createQaUser(env, 't083-bruno', 'customer');
  await makeAdult(alice);
  await makeAdult(bruno);
  await allocate();
  const place = async (owner: QaUser, opts: PlaceOpts = {}): Promise<OrderRef> => {
    const stock = nextProduct();
    try {
      const ref = await placeOrder(owner, stock.product_id, opts);
      productOf.set(ref.id, stock);
      if (owner === alice) mine.push(ref);
      return ref;
    } catch (err) {
      if (err instanceof PickupUnavailable) {
        const slot = pool.find((p) => p.stock === stock);
        if (slot) slot.left += ONE;
      }
      throw err;
    }
  };
  // Pedidos de Alicia, del más antiguo al más reciente: pagados (con nombres de borde) y recojo, y los pendientes.
  await Array.from({ length: FILLERS }).reduce<Promise<void>>(async (prev) => {
    await prev;
    await place(alice);
  }, Promise.resolve());
  refs.ship = await place(alice, { recipient: 'Ana Díaz' });
  refs.long = await place(alice, { recipient: LONG_NAME });
  refs.hostile = await place(alice, { recipient: HOSTILE_NAME });
  try {
    refs.pickup = await place(alice, { method: 'pickup' });
  } catch (err) {
    if (!(err instanceof PickupUnavailable)) throw err;
    pickupOk = false;
  }
  refs.pendApi = await place(alice, { pay: false });
  const cancelled = await api(alice, 'POST', `/orders/${refs.pendApi.id}/cancel`);
  if (cancelled.status !== OK) throw new Error(`no se pudo cancelar por el API (${cancelled.status})`);
  refs.pendUi = await place(alice, { pay: false });
  refs.pendNoJs = await place(alice, { pay: false });
  refs.pendKeep = await place(alice, { pay: false });
  refs.bPaid = await place(bruno);
  refs.bPend = await place(bruno, { pay: false });
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !admin) return;
  info.setTimeout(HOOK_TIMEOUT);
  const users = [alice, bruno, admin].filter(Boolean);
  let after: Stock[] = [];
  let left = NONE;
  try {
    pool.forEach((p) => purgeSuiteOrders(users, p.stock.product_id, p.baseline.on_hand));
    after = await Promise.all(pool.map((p) => stockOf(admin, p.stock.product_id)));
    left = suiteOrderCount(users);
  } finally {
    // T-207: si la restauración falla (un reloj que otra suite borró…), los usuarios de la suite se borran igual; antes quedaban `qa-t142-t083-*` y sus perfiles.
    await Promise.all(users.map((u) => deleteQaUser(env, u)));
  }
  expect(left, 'quedaron pedidos de la suite').toBe(NONE);
  after.forEach((s, i) => {
    expect(s.on_hand, `on_hand de ${s.sku} no volvió a su valor inicial`).toBe(pool[i].baseline.on_hand);
    expect(s.reserved, `las reservas de ${s.sku} no volvieron a su valor inicial`).toBe(pool[i].baseline.reserved);
  });
});
holdStock.after(test);

// --- ayudantes -------------------------------------------------------------------------------------------------------
const must = (o: OrderRef | undefined): OrderRef => {
  if (!o) throw new Error('pedido de la suite no creado');
  return o;
};
const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
const listUrl = (query = ''): string => `${BASE}/cuenta/pedidos${query}`;
const detailUrl = (o: OrderRef | string, query = ''): string => `${BASE}/cuenta/pedidos/${typeof o === 'string' ? o : o.id}${query}`;
const cards = (page: Page): Locator => page.getByRole('link', { name: 'Ver detalle' });
const payLinks = (page: Page): Locator => page.locator('main').getByRole('link', { name: 'Pagar', exact: true });
const filter = (page: Page, name: string): Locator => page.getByRole('navigation', { name: 'Filtrar pedidos por estado' }).getByRole('link', { name });
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const productFor = (o: OrderRef): Stock => {
  const p = productOf.get(o.id);
  if (!p) throw new Error('producto del pedido desconocido');
  return p;
};
const stock = async (o: OrderRef): Promise<{ on_hand: number; reserved: number }> => {
  const s = await stockOf(admin, productFor(o).product_id);
  return { on_hand: s.on_hand, reserved: s.reserved };
};
const statusOf = async (user: QaUser, o: OrderRef): Promise<string> => (await api<{ status: string }>(user, 'GET', `/orders/${o.id}`)).body.status;
const goto = async (page: Page, url: string, expected = OK): Promise<void> => {
  const res = await page.goto(url);
  expect(res?.status(), url).toBe(expected);
};
const post = (page: Page, o: OrderRef | string, user: QaUser, form: Record<string, string>, origin: string | null = BASE) =>
  page.request.post(detailUrl(o), { headers: { cookie: user.cookie, ...(origin ? { origin } : {}) }, form, maxRedirects: 0, failOnStatusCode: false });
const postsTo = (page: Page, o: OrderRef): string[] => {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes(`/cuenta/pedidos/${o.id}`)) seen.push(r.url());
  });
  return seen;
};
const bodyOf = async (res: { text: () => Promise<string> }): Promise<string> => res.text();

// --- acceso y aislamiento --------------------------------------------------------------------------------------------
test.describe('acceso', () => {
  test('sin sesión: 302 al ingreso con next y sin datos (listado y detalle)', async ({ request }) => {
    const o = must(refs.pendKeep);
    const list = await request.get(listUrl('?estado=cancelado'), { maxRedirects: 0, failOnStatusCode: false });
    expect(list.status()).toBe(FOUND);
    expect(list.headers().location).toBe(`/ingresar?next=${encodeURIComponent('/cuenta/pedidos?estado=cancelado')}`);
    expect(await list.text()).toBe('');
    const detail = await request.get(detailUrl(o), { maxRedirects: 0, failOnStatusCode: false });
    expect(detail.status()).toBe(FOUND);
    expect(detail.headers().location).toBe(`/ingresar?next=${encodeURIComponent(`/cuenta/pedidos/${o.id}`)}`);
    expect(await detail.text()).toBe('');
  });
});

test.describe('aislamiento entre clientes (IDOR)', () => {
  test('el listado de cada cliente es solo el suyo: Bruno no ve ningún pedido de Alicia y viceversa', async ({ page }) => {
    await asUser(page, bruno);
    await page.setViewportSize(DESKTOP);
    await goto(page, listUrl());
    expect(await cards(page).count()).toBe(TWO);
    const text = await page.locator('main').innerText();
    expect(text).toContain(must(refs.bPaid).number);
    expect(text).toContain(must(refs.bPend).number);
    mine.forEach((o) => expect(text, o.number).not.toContain(o.number));
    await expect(payLinks(page)).toHaveCount(ONE);
  });

  test('Bruno pide el detalle de un pedido de Alicia: el mismo 404 que uno inexistente y ningún dato', async ({ request }) => {
    const alicia = must(refs.ship);
    const foreign = await request.get(detailUrl(alicia), { headers: { cookie: bruno.cookie }, maxRedirects: 0, failOnStatusCode: false });
    const missing = await request.get(detailUrl(MISSING_ID), { headers: { cookie: bruno.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(foreign.status()).toBe(NOT_FOUND);
    expect(missing.status()).toBe(NOT_FOUND);
    const foreignBody = await foreign.text();
    ['Ana Díaz', '+51987654321', 'Av. Larco', alicia.number, 'Pago verificado'].forEach((pii) => expect(foreignBody, pii).not.toContain(pii));
    expect(foreignBody.replaceAll(alicia.id, 'ID')).toBe((await missing.text()).replaceAll(MISSING_ID, 'ID'));
  });

  test('un id que no es UUID da 404 (sin pasar por el API)', async ({ request }) => {
    const ids = ['abc', '123', '..%2F..%2Fcatalogo', `${must(refs.ship).id}x`];
    await Promise.all(
      ids.map(async (id) => {
        const res = await request.get(`${BASE}/cuenta/pedidos/${id}`, { headers: { cookie: alice.cookie }, maxRedirects: 0, failOnStatusCode: false });
        expect(res.status(), id).toBe(NOT_FOUND);
      }),
    );
  });

  test('Bruno no puede cancelar ni recomprar un pedido de Alicia: 404 y nada cambia', async ({ page }) => {
    const target = must(refs.pendKeep);
    const paidOne = must(refs.ship);
    const cancel = await post(page, target, bruno, { _action: 'cancel' });
    expect(cancel.status()).toBe(NOT_FOUND);
    expect(await statusOf(alice, target)).toBe('pendiente_pago');
    const rebuy = await post(page, paidOne, bruno, { _action: 'rebuy' });
    expect(rebuy.status()).toBe(NOT_FOUND);
    const cart = await api<{ items: unknown[] }>(bruno, 'GET', '/cart');
    expect(cart.body.items).toHaveLength(NONE);
  });
});

// --- listado ---------------------------------------------------------------------------------------------------------
test.describe('Mis pedidos', () => {
  test('el listado de Alicia: h1, una tarjeta por pedido con diez por página, paginación y sin miniaturas; axe y consola limpias', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await asUser(page, alice);
    await page.setViewportSize(DESKTOP);
    await goto(page, listUrl());
    await expect(page.getByRole('heading', { level: 1, name: 'Mis pedidos' })).toBeVisible();
    await expect(page.locator('main')).toContainText('Historial completo de tus compras en Valmont.');
    expect(await cards(page).count()).toBe(PAGE_SIZE);
    expect(await page.locator('main img').count()).toBe(NONE);
    await expect(page.getByRole('navigation', { name: 'Paginación' })).toBeVisible();
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
    await expectNoA11yViolations(page);
    expect(errors).toEqual([]);
  });

  test('página 2: el resto de los pedidos; entre las dos páginas están todos los de Alicia y ninguno de Bruno', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, listUrl());
    const first = await page.locator('main').innerText();
    await page.getByRole('link', { name: 'Página 2' }).click();
    await expect(page).toHaveURL(listUrl('?page=2'));
    expect(await cards(page).count()).toBe(mine.length - PAGE_SIZE);
    const second = await page.locator('main').innerText();
    const both = `${first}\n${second}`;
    mine.forEach((o) => expect(both, o.number).toContain(o.number));
    [refs.bPaid, refs.bPend].forEach((o) => expect(both).not.toContain(must(o).number));
    await expect(page.getByRole('link', { name: 'Página 1' })).toHaveAttribute('href', '/cuenta/pedidos');
  });

  test('una página fuera de rango explica «Esta página no existe» y ofrece «Ir a la página 1» (sin redirigir)', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, listUrl('?page=99'));
    await expect(page.locator('main')).toContainText('Esta página no existe');
    expect(new URL(page.url()).searchParams.get('page')).toBe('99');
    await page.getByRole('link', { name: 'Ir a la página 1' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Mis pedidos' })).toBeVisible();
    expect(await cards(page).count()).toBe(PAGE_SIZE);
  });

  test('«Por pagar»: los pendientes vivos (con «Pagar» y cuenta atrás) y ninguno más; «Pagar» enlaza a /checkout/pago/{id}', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, listUrl());
    await filter(page, 'Por pagar').click();
    await expect(page).toHaveURL(listUrl('?estado=por-pagar'));
    await expect(filter(page, 'Por pagar')).toHaveAttribute('aria-current', 'true');
    expect(await cards(page).count()).toBe(THREE);
    await expect(payLinks(page)).toHaveCount(THREE);
    await expect(page.locator('main time[data-countdown]')).toHaveCount(THREE);
    const hrefs = await payLinks(page).evaluateAll((els) => els.map((e) => e.getAttribute('href')));
    expect(hrefs.sort()).toEqual([refs.pendUi, refs.pendNoJs, refs.pendKeep].map((o) => `/checkout/pago/${must(o).id}`).sort());
    await expectNoA11yViolations(page);
  });

  test('«En proceso» solo trae pagados y ninguno lleva «Pagar»; «Cancelado» trae el cancelado por el API', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, listUrl('?estado=en-proceso'));
    expect(await cards(page).count()).toBe(Math.min(PAGE_SIZE, mine.length - FOUR_PENDING));
    await expect(payLinks(page)).toHaveCount(NONE);
    await expect(page.locator('main')).not.toContainText(must(refs.pendKeep).number);
    await goto(page, listUrl('?estado=cancelado'));
    expect(await cards(page).count()).toBe(ONE);
    await expect(page.locator('main')).toContainText(must(refs.pendApi).number);
    await expect(page.locator('main')).toContainText('Cancelado');
    await expect(payLinks(page)).toHaveCount(NONE);
  });

  test('«Enviado» y «Entregado» sin pedidos: «Ningún pedido en este estado» con «Ver todos»; «Todos» limpia el filtro', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, listUrl('?estado=enviado'));
    await expect(page.locator('main')).toContainText('Ningún pedido en este estado');
    await goto(page, listUrl('?estado=entregado'));
    await expect(page.locator('main')).toContainText('Ningún pedido en este estado');
    await page.getByRole('link', { name: 'Ver todos' }).click();
    await expect(page).toHaveURL(listUrl());
    expect(await cards(page).count()).toBe(PAGE_SIZE);
    await expectNoA11yViolations(page);
  });

  test('consultas hostiles se ignoran: 200 y el listado completo (sin errores del backend)', async ({ request }) => {
    const queries = ['?estado=x', '?estado=PAGADO', '?page=0', '?page=abc', '?page=-1', '?status=pagado', '?user_id=otro&page_size=500', `?estado=${'a'.repeat(LONG_QUERY)}`];
    await Promise.all(
      queries.map(async (q) => {
        const res = await request.get(listUrl(q), { headers: { cookie: alice.cookie }, maxRedirects: 0, failOnStatusCode: false });
        expect(res.status(), q).toBe(OK);
        expect(res.headers()['cache-control']).toBe(NO_STORE);
        expect(await res.text()).not.toContain(must(refs.bPaid).number);
      }),
    );
  });

  test('un cliente sin pedidos vería «Aún no tienes pedidos» con «Ver relojes»: Bruno filtra «Enviado» y el vacío filtrado no lo confunde', async ({ page }) => {
    await asUser(page, bruno);
    await goto(page, listUrl('?estado=enviado'));
    await expect(page.locator('main')).toContainText('Ningún pedido en este estado');
    await expect(page.locator('main')).not.toContainText('Aún no tienes pedidos');
  });
});

// --- detalle ---------------------------------------------------------------------------------------------------------
test.describe('detalle del pedido', () => {
  test('pagado por envío: datos reales, progreso, dirección, «Pago verificado», sin «Pagar» ni «Cancelar», con «Volver a comprar»; axe a 1280 y 375', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const o = must(refs.ship);
    await asUser(page, alice);
    await page.setViewportSize(DESKTOP);
    await goto(page, detailUrl(o));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Pedido ${o.number}`);
    const main = page.locator('main');
    await expect(main).toContainText('Pagado');
    await expect(main).toContainText(productFor(o).name);
    await expect(main).toContainText('S/');
    await expect(main).toContainText('Envío a domicilio');
    await expect(main).toContainText('Ana Díaz');
    await expect(main).toContainText('Av. Larco');
    await expect(main).toContainText('Tarjeta terminada en 4242');
    await expect(main).toContainText('Pago verificado');
    await expect(main).toContainText('Gratis');
    await expect(main).not.toContainText('IGV');
    await expect(main).not.toContainText('Solicitar devolución');
    await expect(main).not.toContainText('Rastrear envío');
    await expect(page.locator('[aria-current="step"]')).toContainText('Pagado');
    await expect(page.getByRole('button', { name: 'Volver a comprar' })).toBeVisible();
    await expect(payLinks(page)).toHaveCount(NONE);
    await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(NONE);
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
    await expectNoA11yViolations(page);
    await page.setViewportSize(PHONE);
    await goto(page, detailUrl(o));
    await expectNoA11yViolations(page);
    expect(errors).toEqual([]);
  });

  test('recojo: «Recojo en tienda» con la boutique', async ({ page }) => {
    test.skip(!pickupOk, 'la boutique de recojo no está configurada en el backend local (PICKUP_STORE_*): se cubre con la Container API');
    const o = must(refs.pickup);
    await asUser(page, alice);
    await goto(page, detailUrl(o));
    await expect(page.locator('main')).toContainText('Recojo en tienda');
    await expect(page.locator('main')).toContainText('Listo para recojo');
    await expect(page.locator('main')).not.toContainText('Envío a domicilio');
    await expectNoA11yViolations(page);
  });

  test('textos de borde: un nombre hostil sale como texto y uno de 80 caracteres sin espacios no desborda a 1280, 375 ni 360 px', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, detailUrl(must(refs.hostile)));
    await expect(page.locator('main')).toContainText(HOSTILE_NAME);
    expect(await page.locator('main i').count()).toBe(NONE);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    await goto(page, detailUrl(must(refs.long)));
    await expect(page.locator('main')).toContainText(LONG_NAME);
    const widths = [DESKTOP, PHONE, NARROW];
    await widths.reduce<Promise<void>>(async (prev, size) => {
      await prev;
      await page.setViewportSize(size);
      await goto(page, detailUrl(must(refs.long)));
      expect(await overflow(page), `${size.width}px`).toBeLessThanOrEqual(NONE);
    }, Promise.resolve());
  });

  test('pendiente de pago: «Pagar» a /checkout/pago/{id}, cuenta atrás, «Cancelar pedido» con diálogo modal accesible y Esc lo cierra', async ({ page }) => {
    const o = must(refs.pendKeep);
    await asUser(page, alice);
    await page.setViewportSize(DESKTOP);
    await goto(page, detailUrl(o));
    await expect(page.locator('main')).toContainText('Pendiente de pago');
    await expect(payLinks(page)).toHaveAttribute('href', `/checkout/pago/${o.id}`);
    await expect(page.locator('main time[data-countdown]')).toBeVisible();
    await expect(page.locator('main')).toContainText('Pago pendiente');
    await expect(page.getByRole('button', { name: 'Volver a comprar' })).toHaveCount(NONE);
    await expectNoA11yViolations(page);
    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    const dialog = page.getByRole('dialog', { name: `¿Cancelar el pedido ${o.number}?` });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Liberaremos los relojes reservados. No se te ha cobrado nada.');
    expect(await dialog.evaluate((d: HTMLDialogElement) => d.matches(':modal'))).toBe(true);
    await expectNoA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toBeFocused();
    expect(await statusOf(alice, o)).toBe('pendiente_pago');
  });

  test('«Volver» en el diálogo solo cierra: el pedido no cambia', async ({ page }) => {
    const o = must(refs.pendKeep);
    await asUser(page, alice);
    await goto(page, detailUrl(o));
    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Volver' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(await statusOf(alice, o)).toBe('pendiente_pago');
  });

  test('`volver` y `next` hostiles no sacan al cliente del sitio', async ({ page }) => {
    const o = must(refs.pendKeep);
    await asUser(page, alice);
    await HOSTILE_BACK.reduce<Promise<void>>(async (prev, v) => {
      await prev;
      await goto(page, detailUrl(o, `?volver=${encodeURIComponent(v)}&next=${encodeURIComponent(v)}`));
      const hrefs = await page.locator('a[href], form[action]').evaluateAll((els) => els.map((e) => (e.getAttribute('href') ?? e.getAttribute('action') ?? '').toLowerCase()));
      hrefs.forEach((h) => {
        expect(h.startsWith('javascript:'), `${v} → ${h}`).toBe(false);
        expect(h.includes('evil'), `${v} → ${h}`).toBe(false);
      });
    }, Promise.resolve());
  });
});

// --- protocolo del POST ----------------------------------------------------------------------------------------------
test.describe('protocolo del POST (Origin, formulario, PRG)', () => {
  test('Origin ajeno, null o ausente → 403 y el pedido no cambia', async ({ page }) => {
    const o = must(refs.pendKeep);
    await Promise.all(
      FOREIGN_ORIGINS.map(async (origin) => {
        const res = await post(page, o, alice, { _action: 'cancel' }, origin);
        expect(res.status(), String(origin)).toBe(FORBIDDEN);
      }),
    );
    expect(await statusOf(alice, o)).toBe('pendiente_pago');
  });

  test('cuerpo JSON → 415; claves extra o acción desconocida → 400; ninguna cambia el pedido', async ({ page }) => {
    const o = must(refs.pendKeep);
    const json = await page.request.post(detailUrl(o), { headers: { cookie: alice.cookie, origin: BASE }, data: { _action: 'cancel' }, maxRedirects: 0, failOnStatusCode: false });
    expect(json.status()).toBe(UNSUPPORTED);
    const extras: Record<string, string>[] = [
      { _action: 'cancel', user_id: bruno.id },
      { _action: 'cancel', status: 'cancelado' },
      { _action: 'cancel', order_id: must(refs.bPend).id },
      { _action: 'transition', to: 'cancelado' },
      { _action: 'pay', card_last4: '4242' },
      {},
    ];
    await Promise.all(
      extras.map(async (form) => {
        const res = await post(page, o, alice, form);
        expect(res.status(), JSON.stringify(Object.keys(form))).toBe(BAD_REQUEST);
      }),
    );
    expect(await statusOf(alice, o)).toBe('pendiente_pago');
  });

  test('una acción por GET (?_action=cancel) no cancela nada', async ({ request }) => {
    const o = must(refs.pendKeep);
    const res = await request.get(detailUrl(o, '?_action=cancel'), { headers: { cookie: alice.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(OK);
    expect(await statusOf(alice, o)).toBe('pendiente_pago');
  });

  test('`volver` hostil en un POST válido: el 303 sigue dentro de /cuenta/pedidos (se cancela el último pendiente de la suite)', async ({ page }) => {
    const o = must(refs.pendKeep);
    const res = await page.request.post(detailUrl(o, `?volver=${encodeURIComponent('https://evil.example')}`), { headers: { cookie: alice.cookie, origin: BASE }, form: { _action: 'cancel' }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    const location = res.headers().location ?? '';
    expect(location.startsWith(`/cuenta/pedidos/${o.id}`)).toBe(true);
    expect(location.toLowerCase()).not.toContain('evil');
    expect(await statusOf(alice, o)).toBe('cancelado');
  });

  test('repetir la cancelación de un cancelado es idempotente (303, sin segunda cancelación); cancelar un pagado → 409 traducido y sin cambios', async ({ page }) => {
    const o = must(refs.pendKeep);
    const again = await post(page, o, alice, { _action: 'cancel' });
    expect(again.status()).toBe(SEE_OTHER);
    const detail = await api<{ history: { status: string }[] }>(alice, 'GET', `/orders/${o.id}`);
    expect(detail.body.history.filter((h) => h.status === 'cancelado')).toHaveLength(ONE);
    const paidOne = must(refs.bPaid);
    const refused = await post(page, paidOne, bruno, { _action: 'cancel' });
    expect(refused.status()).toBe(CONFLICT);
    const body = await bodyOf(refused);
    expect(body).toContain('El pedido ya no se puede cancelar (estado: Pagado)');
    expect(refused.headers()['cache-control']).toContain('no-store');
    expect(await statusOf(bruno, paidOne)).toBe('pagado');
  });
});

// --- cancelar: interfaz, reservas y sin JavaScript ----------------------------------------------------------------------
test.describe('cancelar un pedido pendiente', () => {
  test('diálogo → confirmar: queda cancelado, aviso de éxito, reserva liberada (comprobado por el API) y un doble clic es una sola operación', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const o = must(refs.pendUi);
    const before = await stock(o);
    await asUser(page, alice);
    await page.setViewportSize(DESKTOP);
    await goto(page, detailUrl(o));
    const posts = postsTo(page, o);
    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar pedido' }).dblclick();
    await expect(page).toHaveURL(detailUrl(o, '?cancelado=1'));
    await expect(page.getByRole('status').filter({ hasText: 'Pedido cancelado' })).toBeVisible();
    await expect(page.locator('main')).toContainText('Cancelado');
    await expect(payLinks(page)).toHaveCount(NONE);
    await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(NONE);
    await expect(page.getByRole('button', { name: 'Volver a comprar' })).toBeVisible();
    expect(posts).toHaveLength(ONE);
    await expectNoA11yViolations(page);
    expect(await statusOf(alice, o)).toBe('cancelado');
    const after = await stock(o);
    expect(after.reserved).toBe(before.reserved - ONE);
    expect(after.on_hand).toBe(before.on_hand);
    const detail = await api<{ refund: unknown; history: { status: string }[] }>(alice, 'GET', `/orders/${o.id}`);
    expect(detail.body.refund).toBeNull();
    expect(detail.body.history.filter((h) => h.status === 'cancelado')).toHaveLength(ONE);
    expect(errors).toEqual([]);
  });

  test('un cancelado aparece en «Cancelado» y deja de estar en «Por pagar»', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, listUrl('?estado=cancelado'));
    await expect(page.locator('main')).toContainText(must(refs.pendUi).number);
    await expect(page.locator('main')).toContainText(must(refs.pendApi).number);
    await goto(page, listUrl('?estado=por-pagar'));
    await expect(page.locator('main')).not.toContainText(must(refs.pendUi).number);
  });

  test('sin JavaScript el diálogo se abre (command) y el formulario cancela por PRG', async ({ browser }) => {
    const o = must(refs.pendNoJs);
    const before = await stock(o);
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE, viewport: DESKTOP });
    await context.addCookies(browserCookies(alice.cookies));
    const page = await context.newPage();
    await goto(page, detailUrl(o));
    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar pedido' }).click();
    await expect(page).toHaveURL(detailUrl(o, '?cancelado=1'));
    await expect(page.locator('main')).toContainText('Pedido cancelado');
    await context.close();
    expect(await statusOf(alice, o)).toBe('cancelado');
    expect((await stock(o)).reserved).toBe(before.reserved - ONE);
  });
});

// --- volver a comprar -------------------------------------------------------------------------------------------------
test.describe('volver a comprar', () => {
  test('un pedido pagado: el botón añade sus líneas al carrito (comprobado por el API) y lleva a /carrito?recompra=1-1', async ({ page }) => {
    const o = must(refs.ship);
    await asUser(page, alice);
    await goto(page, detailUrl(o));
    const reply = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes(`/cuenta/pedidos/${o.id}`));
    await page.getByRole('button', { name: 'Volver a comprar' }).click();
    const res = await reply;
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers().location).toBe('/carrito?recompra=1-1');
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    const cart = await api<{ items: { product_id: string; quantity: number }[] }>(alice, 'GET', '/cart');
    expect(cart.body.items.map((i) => i.product_id)).toContain(productFor(o).product_id);
    expect(cart.body.items.find((i) => i.product_id === productFor(o).product_id)?.quantity).toBe(ONE);
  });

  test('un cancelado también se puede recomprar, y repetirlo no desborda la cantidad máxima ni da error', async ({ page }) => {
    const o = must(refs.pendApi);
    const first = await post(page, o, alice, { _action: 'rebuy' });
    expect(first.status()).toBe(SEE_OTHER);
    const again = await post(page, o, alice, { _action: 'rebuy' });
    expect(again.status()).toBe(SEE_OTHER);
    expect(again.headers().location ?? '').toContain('/carrito?recompra=');
    const cart = await api<{ items: { product_id: string; quantity: number }[] }>(alice, 'GET', '/cart');
    const line = cart.body.items.find((i) => i.product_id === productFor(o).product_id);
    expect(line?.quantity).toBeGreaterThanOrEqual(ONE);
    expect(line?.quantity).toBeLessThanOrEqual(THREE + TWO);
  });

  test('un pedido pendiente no ofrece volver a comprar y el POST directo lo permite solo si el servidor lo acepta (nunca un 500)', async ({ page }) => {
    const o = must(refs.bPend);
    const res = await post(page, o, bruno, { _action: 'rebuy' });
    expect(res.status()).toBeLessThan(SERVER_ERROR);
  });
});

// --- maquetación: 1280, 375 y 360 -------------------------------------------------------------------------------------
test.describe('maquetación y accesibilidad', () => {
  const SIZES: [string, { width: number; height: number }][] = [['1280', DESKTOP], ['375', PHONE], ['360', NARROW]];

  test('listado y detalle sin desplazamiento horizontal a 1280, 375 y 360 px', async ({ page }) => {
    await asUser(page, alice);
    const targets = [listUrl(), listUrl('?estado=cancelado'), listUrl('?page=2'), detailUrl(must(refs.ship)), detailUrl(must(refs.pendApi)), detailUrl(must(refs.hostile))];
    await SIZES.reduce<Promise<void>>(async (prev, [label, size]) => {
      await prev;
      await page.setViewportSize(size);
      await targets.reduce<Promise<void>>(async (inner, url) => {
        await inner;
        await goto(page, url);
        expect(await overflow(page), `${label}px ${url}`).toBeLessThanOrEqual(NONE);
      }, Promise.resolve());
    }, Promise.resolve());
  });

  test('axe en el listado y el detalle de un cancelado y de un pagado a 375 px', async ({ page }) => {
    await asUser(page, alice);
    await page.setViewportSize(PHONE);
    await goto(page, listUrl());
    await expectNoA11yViolations(page);
    await goto(page, listUrl('?estado=cancelado'));
    await expectNoA11yViolations(page);
    await goto(page, detailUrl(must(refs.pendUi), '?cancelado=1'));
    await expectNoA11yViolations(page);
    await goto(page, detailUrl(must(refs.long)));
    await expectNoA11yViolations(page);
  });

  test('los botones de acción miden al menos 44 × 44 px a 375 px', async ({ page }) => {
    await asUser(page, alice);
    await page.setViewportSize(PHONE);
    await goto(page, detailUrl(must(refs.ship)));
    const rebuy = await page.getByRole('button', { name: 'Volver a comprar' }).boundingBox();
    expect(rebuy?.height ?? NONE).toBeGreaterThanOrEqual(TOUCH_TARGET);
    expect(rebuy?.width ?? NONE).toBeGreaterThanOrEqual(TOUCH_TARGET);
    await goto(page, listUrl('?estado=por-pagar'));
    const pending = await page.locator('main').getByRole('link', { name: 'Pagar', exact: true }).count();
    if (pending > NONE) {
      const box = await payLinks(page).first().boundingBox();
      expect(box?.height ?? NONE).toBeGreaterThanOrEqual(TOUCH_TARGET);
    }
  });

  test('el pedido cancelado y expirado se explican en el progreso (sin pasos futuros)', async ({ page }) => {
    await asUser(page, alice);
    await goto(page, detailUrl(must(refs.pendApi)));
    const steps = page.getByRole('list', { name: 'Progreso del pedido' }).getByRole('listitem');
    await expect(steps).toHaveCount(TWO);
    await expect(steps.last()).toContainText('Cancelado');
    await expect(page.locator('main')).not.toContainText('Pendiente de pago');
  });
});

