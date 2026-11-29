import { expect, test, type Page } from '@playwright/test';
import { formatDateOnly, formatMoney } from '../src/lib/format';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { makeAdult, placeOrder, PickupUnavailable, purgeSuiteOrders, stockOf, suiteOrderCount, type OrderRef, type Stock } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import { pickQuietProduct, cancelPending, expireNow, orderOf, paymentsOf } from './helpers/t098';
import { sequence } from './helpers/ui-a';
import { holdStock } from './helpers/stock-lock';

// T-086 · confirmación `/checkout/confirmacion/[order_id]` con pedidos reales sembrados por el API (pagado por envío, pagado por recojo,
// pendiente, cancelado, vencido) y aislamiento entre dos clientes. «Pedido confirmado» solo con el pedido pagado; importes y fechas tal
// cual del servidor. Todo se borra al terminar. Solo escritorio (escribe datos); 375 y 360 con `setViewportSize`.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const UNITS_NEEDED = 3; // 2 pagados + 1 pendiente (pico: 3 con el cancelado)
const OK = 200;
const FOUND = 302;
const NOT_FOUND = 404;
const NONE = 0;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const MOBILE_W = 375;
const MOBILE_H = 812;
const SMALL_W = 360;
const SMALL_H = 740;
const WIDE = { width: DESKTOP_W, height: DESKTOP_H };
const NARROW = { width: MOBILE_W, height: MOBILE_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const RANDOM_ID = '0a1b2c3d-0000-4000-8000-0000000000aa';
const HOSTILE_NAME = 'Lucía <i>Torres</i> & "Co"';
const ARIA_STEP = 'nav[aria-label="Progreso de la compra"] [aria-current="step"]';

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let other: QaUser;
let product: Stock;
let baseline: Stock;
const orders: { ship?: OrderRef; pickup?: OrderRef; pending?: OrderRef; cancelled?: OrderRef; expired?: OrderRef } = {};
let pickupOk = true;

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe pedidos reales: se ejecuta una vez (escritorio)'));

// T-207: el stock de la semilla es pequeño y estas suites asertan deltas exactos; se turnan (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't086-admin', 'admin');
  customer = await createQaUser(env, 't086-cust', 'customer');
  other = await createQaUser(env, 't086-other', 'customer');
  await makeAdult(customer);
  await makeAdult(other);
  product = await pickQuietProduct(admin, UNITS_NEEDED);
  baseline = await stockOf(admin, product.product_id);
  orders.ship = await placeOrder(customer, product.product_id, { recipient: HOSTILE_NAME });
  orders.pending = await placeOrder(customer, product.product_id, { pay: false });
  orders.cancelled = await placeOrder(customer, product.product_id, { pay: false });
  await cancelPending(customer, orders.cancelled);
  orders.expired = await placeOrder(customer, product.product_id, { pay: false });
  await expireNow(customer, orders.expired);
  orders.pickup = await placeOrder(customer, product.product_id, { method: 'pickup' }).catch((e2: unknown) => {
    if (e2 instanceof PickupUnavailable) {
      pickupOk = false;
      return undefined;
    }
    throw e2;
  });
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !customer) return;
  info.setTimeout(HOOK_TIMEOUT);
  const users = [customer, other, admin].filter(Boolean);
  if (!baseline) {
    await Promise.all(users.map((u) => deleteQaUser(env, u)));
    return;
  }
  purgeSuiteOrders(users, product.product_id, baseline.on_hand);
  const after = await stockOf(admin, product.product_id);
  const left = suiteOrderCount(users);
  await Promise.all(users.map((u) => deleteQaUser(env, u)));
  expect(left, 'quedaron pedidos de la suite').toBe(NONE);
  expect(after.on_hand, 'on_hand no volvió a su valor inicial').toBe(baseline.on_hand);
  expect(after.reserved, 'reservas no volvieron a su valor inicial').toBe(baseline.reserved);
});
holdStock.after(test);

const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
const mustRef = (o: OrderRef | undefined): OrderRef => {
  if (!o) throw new Error('pedido de la suite no creado');
  return o;
};
const url = (o: OrderRef): string => `${BASE}/checkout/confirmacion/${o.id}`;
const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const main = (page: Page) => page.locator('main');
const noOverflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('pedido pagado por envío', () => {
  test('«Pedido confirmado» con número, entrega, tarjeta, total y artículos del servidor; botones correctos; sin errores de consola', async ({ page }) => {
    const o = mustRef(orders.ship);
    const view = await orderOf(customer, o);
    const pays = await paymentsOf(customer, o);
    const errors = collectConsoleErrors(page);
    await asUser(page, customer);
    const res = await page.goto(url(o));
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toContain('no-store');
    await expect(h1(page)).toHaveText('Pedido confirmado');
    expect(await page.locator('meta[name="robots"]').getAttribute('content')).toContain('noindex');
    await expect(page.locator(ARIA_STEP)).toContainText('Confirmación');
    await expect(main(page)).toContainText(`Número de pedido: ${o.number}`);
    await expect(main(page)).toContainText('Total pagado');
    await expect(main(page)).toContainText(formatMoney({ amount: view.total.amount, currency: 'PEN' }));
    const last4 = pays.attempts.find((a) => a.status === 'approved')?.card_last4;
    expect(last4).toBe('4242');
    await expect(main(page)).toContainText(`Tarjeta terminada en ${last4}`);
    const estimated = view.estimated_delivery_on;
    await expect(main(page)).toContainText(estimated ? formatDateOnly(estimated) : 'Te avisaremos cuando esté listo');
    await expect(main(page)).toContainText('Envío a domicilio');
    await expect(main(page)).toContainText('Av. Larco 1234');
    await expect(page.getByRole('link', { name: 'Ver mi pedido' })).toHaveAttribute('href', `/cuenta/pedidos/${o.id}`);
    await expect(page.getByRole('link', { name: 'Seguir comprando' })).toHaveAttribute('href', '/relojes');
    expect(errors).toEqual([]);
  });

  test('un nombre de destinatario con HTML se ve como texto (sin elementos inyectados)', async ({ page }) => {
    await asUser(page, customer);
    await page.goto(url(mustRef(orders.ship)));
    await expect(main(page)).toContainText(HOSTILE_NAME);
    expect(await main(page).locator('i').count()).toBe(NONE);
  });

  test('sin desplazamiento horizontal a 1280, 375 y 360; axe a 1280 y 375', async ({ page }) => {
    await asUser(page, customer);
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      await page.goto(url(mustRef(orders.ship)));
      await expect(h1(page)).toHaveText('Pedido confirmado');
      expect(await noOverflow(page), `desborda a ${size.width}`).toBeLessThanOrEqual(NONE);
      if (size !== SMALL) await expectNoA11yViolations(page);
    });
  });
});

test.describe('pedido pagado por recojo', () => {
  test('tienda de recojo en lugar de dirección; axe a 1280 y 375', async ({ page }) => {
    test.skip(!pickupOk, 'la boutique de recojo no está configurada en este entorno');
    const o = mustRef(orders.pickup);
    await asUser(page, customer);
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await page.goto(url(o));
      await expect(h1(page)).toHaveText('Pedido confirmado');
      await expect(main(page)).toContainText('Recojo en tienda');
      await expect(main(page)).not.toContainText('Av. Larco 1234');
      expect(await noOverflow(page)).toBeLessThanOrEqual(NONE);
      await expectNoA11yViolations(page);
    });
  });
});

test.describe('pedido que no está pagado: nunca dice «confirmado»', () => {
  test('pendiente_pago: título de pendiente, cuenta atrás y «Pagar» que lleva a la pantalla de pago', async ({ page }) => {
    const o = mustRef(orders.pending);
    await asUser(page, customer);
    await page.goto(url(o));
    await expect(h1(page)).toHaveText('Pedido pendiente de pago');
    expect(await page.content()).not.toContain('Pedido confirmado');
    await expect(main(page)).not.toContainText('Total pagado');
    expect(Number(await page.locator('time[data-countdown]').getAttribute('data-seconds'))).toBeGreaterThan(NONE);
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await page.goto(url(o));
      await expectNoA11yViolations(page);
    });
    await page.getByRole('link', { name: 'Pagar' }).click();
    await expect(page).toHaveURL(`${BASE}/checkout/pago/${o.id}`);
  });

  test('cancelado y vencido: su título, enlaces al detalle y a /relojes, nada de «confirmado»', async ({ page }) => {
    await asUser(page, customer);
    await sequence([[orders.cancelled, 'Pedido cancelado', 'cancelado'], [orders.expired, 'Pedido vencido', 'expirado']] as const, async ([ref, title, status]) => {
      const o = mustRef(ref);
      expect((await orderOf(customer, o)).status).toBe(status);
      await page.goto(url(o));
      await expect(h1(page)).toHaveText(title);
      expect(await page.content()).not.toContain('Pedido confirmado');
      await expect(page.getByRole('link', { name: 'Ver mi pedido' })).toHaveAttribute('href', `/cuenta/pedidos/${o.id}`);
      await expect(page.getByRole('link', { name: 'Seguir comprando' })).toHaveAttribute('href', '/relojes');
      await sequence([WIDE, NARROW], async (size) => {
        await page.setViewportSize(size);
        await page.goto(url(o));
        expect(await noOverflow(page)).toBeLessThanOrEqual(NONE);
        await expectNoA11yViolations(page);
      });
    });
  });
});

test.describe('acceso', () => {
  test('sin sesión: 302 al ingreso con next, no-store y cuerpo vacío', async ({ request }) => {
    const o = mustRef(orders.ship);
    const res = await request.get(url(o), { maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(FOUND);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(`/checkout/confirmacion/${o.id}`)}`);
    expect(res.headers()['cache-control']).toContain('no-store');
    expect(await res.text()).toBe('');
  });

  test('el pedido de otro cliente da el mismo 404 que uno inexistente y no revela ningún dato', async ({ request }) => {
    const o = mustRef(orders.ship);
    const stranger = await request.get(url(o), { headers: { cookie: other.cookie }, maxRedirects: 0, failOnStatusCode: false });
    const unknown = await request.get(`${BASE}/checkout/confirmacion/${RANDOM_ID}`, { headers: { cookie: other.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect([stranger.status(), unknown.status()]).toEqual([NOT_FOUND, NOT_FOUND]);
    const body = await stranger.text();
    expect(body).toBe(await unknown.text());
    [o.number, 'Av. Larco', '+51987654321', HOSTILE_NAME, 'Tarjeta terminada'].forEach((pii) => expect(body.includes(pii), pii).toBe(false));
  });

  test('un id que no es UUID → 404', async ({ request }) => {
    const res = await request.get(`${BASE}/checkout/confirmacion/no-es-un-uuid`, { headers: { cookie: customer.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(NOT_FOUND);
  });

  test('un POST a la confirmación no cambia nada del pedido', async ({ request }) => {
    const o = mustRef(orders.ship);
    const before = await paymentsOf(customer, o);
    await request.post(url(o), { headers: { cookie: customer.cookie, origin: BASE }, form: { _action: 'pay', card_last4: '0002' }, maxRedirects: 0, failOnStatusCode: false });
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(before.attempts.length);
    expect((await orderOf(customer, o)).status).toBe('pagado');
  });
});
