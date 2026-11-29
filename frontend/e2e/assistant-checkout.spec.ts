import { randomUUID } from 'node:crypto';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { ASSISTANT_NOTICE_VERSION } from '../src/lib/assistant/notice';
import {
  apiCall, bubbles, cardsOf, createCustomer, dropCustomer, launcher, loginAs, purgeOrders, say, startBackend, startStore, textbox, widget, windowOf,
  type Backend, type Customer, type Store,
} from './helpers/assistant';
import { SEED_SKU } from './helpers/orders-live';
import { holdStock } from './helpers/stock-lock';

// T-191 · CA-ASSISTANT-38 con el BACKEND REAL y el modelo simulado: en el checkout, a 360 y a 1280 px, el centro de «Confirmar pedido» y de «Pagar» no queda
// tapado ni por el lanzador cerrado ni por la ventana abierta con una conversación real, y el pago se completa con el widget abierto y con el widget roto.
// Clientes `qa-t126-t191*` reales y un reloj de la semilla con stock: los pedidos, pagos, reservas y carritos de la suite se borran al terminar y `on_hand`
// vuelve a su valor inicial. Solo escritorio (escribe datos). Requiere `npm run db:start`, `npm run build` y Docker. Nada usa :4321 ni :8000.
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 120_000;
const NONE = 0;
const ONE = 1;
const HALF = 2;
const OK = 200;
const CREATED = 201;
const NO_CONTENT = 204;
const UNITS_NEEDED = 6;
const FUTURE_YEARS = 3;
const CENTURY = 100;
const PAD = 2;
const PAGE_SIZE = 48;
const PAY_TIMEOUT = 30_000;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const SMALL_W = 360;
const SMALL_H = 740;
const DESKTOP = { width: DESKTOP_W, height: DESKTOP_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const SIZES = [
  { name: '1280 px', size: DESKTOP },
  { name: '360 px', size: SMALL },
];
const APPROVED_PAN = '4242424242424242';
const CVC = '7381';
const ADULT_BIRTH_DATE = '1990-05-17';
const ASSISTANT_PATH = '**/bff/assistant/**';
const ASSISTANT_SCRIPT = '**/*assistant*';
// Acepta el botón de confirmar el pedido: "Confirmar pedido" casa; "Pagar" no.
// https://regex101.com/?regex=confirmar%20pedido&flags=i
const CONFIRM = /confirmar pedido/i;
// Acepta el botón de pagar: "Pagar S/ 2,900" casa; "Pagar pedido VAL-1" no.
// https://regex101.com/?regex=%5EPagar%20S%5C%2F&flags=
const PAY = /^Pagar S\//;
// Acepta un número de pedido: "VAL-000123" casa; "valmont" no.
// https://regex101.com/?regex=VAL-%5BA-Z0-9-%5D%2B&flags=g&testString=VAL-000123
const ORDER_NUMBER = /VAL-[A-Z0-9-]+/g;

type Stock = { product_id: string; sku: string; on_hand: number; available: number; product_status: string };

let env: LiveEnv;
let be: Backend;
let store: Store;
let admin: Customer;
let customer: Customer;
let product: Stock;
let baseline: number;

const test = base.extend({
  page: async ({ page }, use) => {
    const direct: string[] = [];
    page.on('request', (r) => r.url().startsWith(be.origin) && direct.push(r.url()));
    await use(page);
    expect(direct, 'el navegador no debe pedir nada directamente al backend').toEqual([]);
  },
});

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
  be = await startBackend({ ASSISTANT_PROVIDER: 'fake', ASSISTANT_USER_PER_MIN: '600', ASSISTANT_USER_PER_DAY: '5000', ASSISTANT_GLOBAL_PER_MIN: '6000' });
  store = await startStore(be.apiBase, env);
  admin = await createCustomer(env, be.apiBase, 'chkadmin', 'admin');
  customer = await createCustomer(env, be.apiBase, 'chkcust');
  const adult = await apiCall(be.apiBase, customer, 'PATCH', '/identity/me', { body: { birth_date: ADULT_BIRTH_DATE } });
  expect(adult.status, 'comprar exige fecha de nacimiento (+18)').toBe(OK);
  // El de menos disponibilidad que alcance: otras suites eligen el de más y no se pisan.
  const list = await apiCall<{ items: Stock[] }>(be.apiBase, admin, 'GET', `/inventory/admin/stock?status=in_stock&page_size=${PAGE_SIZE}`);
  expect(list.status).toBe(OK);
  const fit = list.body.items.filter((i) => i.product_status === 'published' && SEED_SKU.test(i.sku) && i.available >= UNITS_NEEDED).sort((a, b) => a.available - b.available)[NONE];
  if (!fit) throw new Error(`Se necesita un producto publicado con ${UNITS_NEEDED} unidades disponibles`);
  product = fit;
  baseline = product.on_hand;
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  store?.stop();
  be?.stop();
  if (customer && product) purgeOrders([customer, admin], product.product_id, baseline);
  await Promise.all([dropCustomer(env, customer), dropCustomer(env, admin)]);
});
holdStock.after(test);

test.afterEach(async () => {
  if (!customer) return;
  const orders = await apiCall<{ items: { id: string; status: string }[] }>(be.apiBase, customer, 'GET', '/orders?page_size=50');
  await Promise.all(orders.body.items.filter((o) => o.status === 'pendiente_pago').map((o) => apiCall(be.apiBase, customer, 'POST', `/orders/${o.id}/cancel`, { body: {} })));
  const cart = await apiCall<{ items: { product_id: string }[] }>(be.apiBase, customer, 'GET', '/cart');
  await Promise.all(cart.body.items.map((l) => apiCall(be.apiBase, customer, 'DELETE', `/cart/items/${l.product_id}`)));
});

// --- ayudantes -------------------------------------------------------------------------------------------------------------------------------------------
const url = (path: string): string => `${store.origin}${path}`;
const seedCart = async (): Promise<void> => {
  const res = await apiCall(be.apiBase, customer, 'POST', '/cart/items', { body: { product_id: product.product_id, quantity: ONE } });
  expect([OK, CREATED]).toContain(res.status);
};
const delivery = {
  delivery_method: 'shipping', recipient_name: 'Cliente QA T-191', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores',
  address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque',
};
/** Pedido pendiente de pago creado por el API (carrito → pedido con `Idempotency-Key`). */
async function pendingOrder(): Promise<string> {
  await seedCart();
  const res = await apiCall<{ id: string }>(be.apiBase, customer, 'POST', '/orders', { body: { delivery }, headers: { 'idempotency-key': randomUUID() } });
  expect([OK, CREATED], 'POST /orders').toContain(res.status);
  return res.body.id;
}
const expiry = (): string => `12${String((new Date().getFullYear() + FUTURE_YEARS) % CENTURY).padStart(PAD, '0')}`;
/** Qué elemento cubre el centro del botón (null si nada lo cubre): lo que recibiría el clic de una persona. */
const coveredBy = async (button: Locator): Promise<string | null> => {
  await button.scrollIntoViewIfNeeded();
  return button.evaluate((el, half) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / half, r.y + r.height / half);
    return top === null || el === top || el.contains(top) ? null : `${top.tagName.toLowerCase()}.${top.className}`;
  }, HALF);
};
/** Abre el widget y mantiene una conversación real (modelo simulado) para que haya tarjetas en pantalla. */
async function chatWithCards(page: Page): Promise<void> {
  await launcher(page).click();
  await expect(windowOf(page)).toBeVisible();
  await expect(textbox(page)).toBeVisible();
  await say(page, 'Demo');
  await expect(cardsOf(page).first()).toBeVisible();
  await expect(bubbles(page)).toHaveCount(ONE);
}
async function ready(page: Page): Promise<void> {
  await loginAs(page.context(), customer, store.origin);
  const headers = { origin: store.origin };
  await page.context().request.post(url('/bff/assistant/notice'), { data: { version: ASSISTANT_NOTICE_VERSION }, headers });
  expect((await page.context().request.delete(url('/bff/assistant/conversation'), { headers })).status()).toBe(NO_CONTENT);
}
const fillCard = async (page: Page): Promise<void> => {
  await page.locator('input[data-card="number"]').pressSequentially(APPROVED_PAN);
  await page.locator('input[data-card="expiry"]').pressSequentially(expiry());
  await page.locator('input[data-card="cvc"]').pressSequentially(CVC);
};

// --- /checkout -------------------------------------------------------------------------------------------------------------------------------------------
test.describe('CA-ASSISTANT-38 · el widget real no tapa «Confirmar pedido» (/checkout)', () => {
  SIZES.forEach(({ name, size }) =>
    test(`${name}: con el lanzador cerrado y con la ventana abierta (conversación real con tarjetas) el centro del botón queda libre`, async ({ page }) => {
      await seedCart();
      await ready(page);
      await page.setViewportSize(size);
      await page.goto(url('/checkout'));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrega y pago');
      await expect(launcher(page)).toBeVisible();
      const button = page.getByRole('button', { name: CONFIRM });
      expect(await coveredBy(button), 'lanzador cerrado').toBeNull();
      await chatWithCards(page);
      if ((await coveredBy(button)) !== null) {
        // A 360 px la hoja puede ocupar la pantalla: Esc la cierra y el botón queda alcanzable (el pago no depende del widget).
        expect(size.width).toBe(SMALL.width);
        await page.keyboard.press('Escape');
        await expect(windowOf(page)).toBeHidden();
      }
      expect(await coveredBy(button), 'alcanzable con la ventana abierta o tras cerrarla').toBeNull();
      expect(await widget(page).count()).toBe(ONE);
    }),
  );
});

// --- /checkout/pago/{id} ------------------------------------------------------------------------------------------------------------------------------------
test.describe('CA-ASSISTANT-38 · el widget real no tapa «Pagar» y el pago se completa', () => {
  SIZES.forEach(({ name, size }) =>
    test(`${name}: «Pagar» queda libre con el lanzador cerrado y con la ventana abierta`, async ({ page }) => {
      const order = await pendingOrder();
      await ready(page);
      await page.setViewportSize(size);
      await page.goto(url(`/checkout/pago/${order}`));
      await expect(launcher(page)).toBeVisible();
      const button = page.getByRole('button', { name: PAY });
      expect(await coveredBy(button), 'lanzador cerrado').toBeNull();
      await chatWithCards(page);
      if ((await coveredBy(button)) !== null) {
        expect(size.width).toBe(SMALL.width);
        await page.keyboard.press('Escape');
        await expect(windowOf(page)).toBeHidden();
      }
      expect(await coveredBy(button), 'alcanzable con la ventana abierta o tras cerrarla').toBeNull();
    }),
  );

  test('1280 px: el pago se completa con el widget abierto y con una conversación en curso', async ({ page }) => {
    const order = await pendingOrder();
    await ready(page);
    await page.setViewportSize(DESKTOP);
    await page.goto(url(`/checkout/pago/${order}`));
    await chatWithCards(page);
    await fillCard(page);
    await page.getByRole('button', { name: PAY }).click();
    await page.waitForURL(url(`/checkout/confirmacion/${order}`), { timeout: PAY_TIMEOUT });
    await expect(widget(page)).toHaveCount(ONE);
    const paid = await apiCall<{ status: string }>(be.apiBase, customer, 'GET', `/orders/${order}`);
    expect(paid.body.status).toBe('pagado');
  });

  test('360 px: el pago se completa con el widget roto (script abortado y rutas del asistente caídas)', async ({ page }) => {
    const order = await pendingOrder();
    await ready(page);
    await page.route(ASSISTANT_SCRIPT, (r) => r.abort());
    await page.route(ASSISTANT_PATH, (r) => r.abort());
    await page.setViewportSize(SMALL);
    await page.goto(url(`/checkout/pago/${order}`));
    await fillCard(page);
    await page.getByRole('button', { name: PAY }).click();
    await page.waitForURL(url(`/checkout/confirmacion/${order}`), { timeout: PAY_TIMEOUT });
    expect((await apiCall<{ status: string }>(be.apiBase, customer, 'GET', `/orders/${order}`)).body.status).toBe('pagado');
  });

  test('«Mis pedidos» del asistente ve el pedido pagado de la propia cuenta y solo con cifras del servidor', async ({ page }) => {
    await ready(page);
    const orders = await apiCall<{ items: { number: string; status: string }[] }>(be.apiBase, customer, 'GET', '/orders?page_size=50');
    const paid = orders.body.items.filter((o) => o.status === 'pagado');
    expect(paid.length, 'los pagos de las pruebas anteriores').toBeGreaterThan(NONE);
    await page.goto(url('/cuenta'));
    await launcher(page).click();
    await expect(textbox(page)).toBeVisible();
    await windowOf(page).getByRole('button', { name: 'Mis pedidos', exact: true }).click();
    const text = await bubbles(page).last().innerText();
    paid.forEach((o) => expect(text, 'número de pedido real').toContain(o.number));
    // Cada número que aparece en la interfaz pertenece al cliente (ninguno inventado).
    const shown = text.match(ORDER_NUMBER) ?? [];
    shown.forEach((n) => expect(orders.body.items.map((o) => o.number)).toContain(n));
    expect(be.turns().at(-1)).toMatchObject({ mode: 'order', quickAction: 'my_orders', rounds: NONE, tools: '-' });
  });
});
