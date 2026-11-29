import { expect, test, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { ASSISTANT_NOTICE_VERSION } from '../src/lib/assistant/notice';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { makeAdult, placeOrder, purgeSuiteOrders, stockOf, type OrderRef, type Stock } from './helpers/orders-live';
import { CARDS, CVC, expiryText, pickQuietProduct } from './helpers/t098';
import { cancelAllPending, emptyCart, seedCart } from './helpers/t082';
import { sequence } from './helpers/ui-a';
import { holdStock } from './helpers/stock-lock';

// T-189 · CA-ASSISTANT-38 con clientes `qa-t142-t189-*` reales: el centro del botón de pagar no queda tapado por el widget (lanzador cerrado y abierto, a 360 y
// 1280 px, en /checkout y en /checkout/pago/{id}); el pago se completa con el widget abierto y con el widget roto; /admin no lo lleva; /cuenta sí; y su marcado
// no depende de la sesión (páginas prerenderizadas, D-W2). El estado del asistente se simula en el navegador (el flujo con el proveedor simulado es T-191).
// Solo escritorio (escribe datos). Requiere `npm run db:start` y el backend en :8000. Todo lo creado se borra y el stock vuelve a su valor inicial.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 120_000;
const UNITS_NEEDED = 6;
const NONE = 0;
const ONE = 1;
const HALF = 2;
const OK = 200;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const SMALL_W = 360;
const SMALL_H = 740;
const DESKTOP = { width: DESKTOP_W, height: DESKTOP_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const STATE_URL = '**/bff/assistant/state';
const CONVERSATION_URL = '**/bff/assistant/conversation';
const NOTICE_VERSION = ASSISTANT_NOTICE_VERSION;
const STATE = {
  enabled: true,
  account_tag: '0123456789abcdef',
  notice: { current_version: NOTICE_VERSION, accepted_version: NOTICE_VERSION, accepted_at: '2026-11-28T12:00:00Z' },
  care: { available: false, topics: [] },
  taste_count: 0,
  has_conversation: false,
};
// Acepta el nombre del lanzador: "Chat con IA" casa; "Cerrar el asistente" no.
// https://regex101.com/?regex=chat%20con%20ia&flags=i
const LAUNCHER = /chat con ia/i;
// Acepta el botón de confirmar el pedido: "Confirmar pedido" casa; "Pagar" no.
// https://regex101.com/?regex=confirmar%20pedido&flags=i
const CONFIRM = /confirmar pedido/i;
// Acepta el botón de pagar: "Pagar S/ 2,900" casa; "Pagar pedido VAL-1" (título) no.
// https://regex101.com/?regex=%5EPagar%20S%2F&flags=
const PAY = /^Pagar S\//;
// Acepta las URL del widget (script y rutas): "/src/islands/assistant-widget.ts" y "/bff/assistant/state" casan; "/relojes" no.
// https://regex101.com/?regex=assistant&flags=
const ASSISTANT_URL = /assistant/;
// Acepta el marcado del widget dentro del HTML: "<valmont-assistant a>x</valmont-assistant>" casa; "<div></div>" no.
// https://regex101.com/?regex=%3Cvalmont-assistant%5B%5Cs%5CS%5D*%3F%3C%5C%2Fvalmont-assistant%3E&flags=
const WIDGET_HTML = /<valmont-assistant[\s\S]*?<\/valmont-assistant>/;

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let product: Stock;
let baseline: Stock;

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
  admin = await createQaUser(env, 't189-admin', 'admin');
  customer = await createQaUser(env, 't189-cust', 'customer');
  await makeAdult(customer);
  product = await pickQuietProduct(admin, UNITS_NEEDED);
  baseline = await stockOf(admin, product.product_id);
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !customer) return;
  info.setTimeout(HOOK_TIMEOUT);
  const users = [customer, admin].filter(Boolean);
  if (baseline) purgeSuiteOrders(users, product.product_id, baseline.on_hand);
  await Promise.all(users.map((u) => deleteQaUser(env, u)));
});
holdStock.after(test);

test.afterEach(async () => {
  if (!customer) return;
  await cancelAllPending(customer);
  await emptyCart(customer);
});

const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
const mockAssistant = async (page: Page): Promise<void> => {
  await page.route(STATE_URL, (r) => r.fulfill({ status: OK, contentType: 'application/json', body: JSON.stringify(STATE) }));
  await page.route(CONVERSATION_URL, (r) => r.fulfill({ status: OK, contentType: 'application/json', body: JSON.stringify({ conversation: null }) }));
};
const widget = (page: Page): Locator => page.locator('valmont-assistant');
const launcher = (page: Page): Locator => widget(page).getByRole('button', { name: LAUNCHER });
const windowOf = (page: Page): Locator => widget(page).getByRole('dialog');
const pending = (): Promise<OrderRef> => placeOrder(customer, product.product_id, { pay: false, recipient: 'Cliente QA T-189' });

/** Qué elemento cubre el centro del botón (null si nada lo cubre): lo que recibiría el clic de una persona. */
const coveredBy = async (button: Locator): Promise<string | null> => {
  await button.scrollIntoViewIfNeeded();
  return button.evaluate((el, half) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / half, r.y + r.height / half);
    return top === null || el === top || el.contains(top) ? null : `${top.tagName.toLowerCase()}.${top.className}`;
  }, HALF);
};

const SIZES = [
  { name: '1280 px', size: DESKTOP },
  { name: '360 px', size: SMALL },
];

test.describe('CA-ASSISTANT-38 · el widget no tapa «Confirmar pedido» (/checkout)', () => {
  SIZES.forEach(({ name, size }) =>
    test(`${name}: con el lanzador cerrado el centro del botón no está cubierto; el lanzador no lo cubre`, async ({ page }) => {
      await seedCart(customer, product.product_id);
      await asUser(page, customer);
      await mockAssistant(page);
      await page.setViewportSize(size);
      await page.goto(`${BASE}/checkout`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrega y pago');
      await expect(launcher(page)).toBeVisible();
      const button = page.getByRole('button', { name: CONFIRM });
      expect(await coveredBy(button)).toBeNull();
      const lb = (await launcher(page).boundingBox())!;
      const bb = (await button.boundingBox())!;
      const cx = bb.x + bb.width / HALF;
      const cy = bb.y + bb.height / HALF;
      expect(cx >= lb.x && cx <= lb.x + lb.width && cy >= lb.y && cy <= lb.y + lb.height, 'el lanzador cubre el centro del botón').toBe(false);
    }),
  );

  test('1280 px: con la ventana del asistente abierta el centro del botón sigue sin estar cubierto', async ({ page }) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    await mockAssistant(page);
    await page.setViewportSize(DESKTOP);
    await page.goto(`${BASE}/checkout`);
    await launcher(page).click();
    await expect(windowOf(page)).toBeVisible();
    expect(await coveredBy(page.getByRole('button', { name: CONFIRM }))).toBeNull();
  });

  test('360 px: con la ventana abierta el botón queda alcanzable (centro libre o, si la hoja lo cubre, se cierra con Esc y queda libre)', async ({ page }) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    await mockAssistant(page);
    await page.setViewportSize(SMALL);
    await page.goto(`${BASE}/checkout`);
    await launcher(page).click();
    await expect(windowOf(page)).toBeVisible();
    const button = page.getByRole('button', { name: CONFIRM });
    if ((await coveredBy(button)) !== null) {
      await page.keyboard.press('Escape');
      await expect(windowOf(page)).toBeHidden();
    }
    expect(await coveredBy(button)).toBeNull();
  });
});

test.describe('CA-ASSISTANT-38 · el widget no tapa «Pagar» (/checkout/pago/{id}) y el pago se completa', () => {
  SIZES.forEach(({ name, size }) =>
    test(`${name}: «Pagar» no queda cubierto con el lanzador cerrado`, async ({ page }) => {
      const order = await pending();
      await asUser(page, customer);
      await mockAssistant(page);
      await page.setViewportSize(size);
      await page.goto(`${BASE}/checkout/pago/${order.id}`);
      await expect(launcher(page)).toBeVisible();
      expect(await coveredBy(page.getByRole('button', { name: PAY }))).toBeNull();
    }),
  );

  test('1280 px: con la ventana abierta «Pagar» no queda cubierto', async ({ page }) => {
    const order = await pending();
    await asUser(page, customer);
    await mockAssistant(page);
    await page.setViewportSize(DESKTOP);
    await page.goto(`${BASE}/checkout/pago/${order.id}`);
    await launcher(page).click();
    await expect(windowOf(page)).toBeVisible();
    expect(await coveredBy(page.getByRole('button', { name: PAY }))).toBeNull();
  });

  const pay = async (page: Page, order: OrderRef): Promise<void> => {
    await page.goto(`${BASE}/checkout/pago/${order.id}`);
    const field = (kind: string): Locator => page.locator(`input[data-card="${kind}"]`);
    await field('number').pressSequentially(CARDS.approved.split(' ').join(''));
    await field('expiry').pressSequentially(expiryText().split('/').join(''));
    await field('cvc').pressSequentially(CVC);
    await page.getByRole('button', { name: PAY }).click();
    await page.waitForURL(`${BASE}/checkout/confirmacion/${order.id}`);
  };

  test('el pago se completa con el widget abierto', async ({ page }) => {
    const order = await pending();
    await asUser(page, customer);
    await mockAssistant(page);
    await page.setViewportSize(DESKTOP);
    await page.goto(`${BASE}/checkout/pago/${order.id}`);
    await launcher(page).click();
    await expect(windowOf(page)).toBeVisible();
    await page.locator('input[data-card="number"]').pressSequentially(CARDS.approved.split(' ').join(''));
    await page.locator('input[data-card="expiry"]').pressSequentially(expiryText().split('/').join(''));
    await page.locator('input[data-card="cvc"]').pressSequentially(CVC);
    await page.getByRole('button', { name: PAY }).click();
    await page.waitForURL(`${BASE}/checkout/confirmacion/${order.id}`);
    await expect(widget(page)).toHaveCount(ONE);
  });

  test('el pago se completa con el widget roto (script abortado y rutas del asistente caídas)', async ({ page }) => {
    const order = await pending();
    await asUser(page, customer);
    await page.route(ASSISTANT_URL, (r) => r.abort());
    await page.setViewportSize(DESKTOP);
    await pay(page, order);
  });
});

test.describe('CA-ASSISTANT-38 · /admin no lo lleva, /cuenta sí, y el marcado no depende de la sesión', () => {
  test('/admin (administrador) no tiene widget', async ({ page }) => {
    await asUser(page, admin);
    const res = await page.goto(`${BASE}/admin`);
    expect(res?.status()).toBe(OK);
    await expect(widget(page)).toHaveCount(NONE);
  });

  test('/cuenta (cliente) sí lo tiene', async ({ page }) => {
    await asUser(page, customer);
    await mockAssistant(page);
    await page.goto(`${BASE}/cuenta`);
    await expect(launcher(page)).toBeVisible();
  });

  test('el marcado del widget es idéntico para una visita anónima, un cliente y un administrador, y no contiene datos de la cuenta', async ({ request }) => {
    const htmlOf = async (user: QaUser | null): Promise<string> => {
      const res = await request.get(`${BASE}/nosotros`, { headers: user ? { cookie: user.cookie } : {} });
      expect(res.status()).toBe(OK);
      return (await res.text()).match(WIDGET_HTML)?.[NONE] ?? '';
    };
    const [anon, cust, adm] = await sequence([null, customer, admin], htmlOf);
    expect(anon.length).toBeGreaterThan(NONE);
    expect(cust).toBe(anon);
    expect(adm).toBe(anon);
    [customer.email, customer.id, '0123456789abcdef'].forEach((secret) => expect(anon).not.toContain(secret));
  });
});
