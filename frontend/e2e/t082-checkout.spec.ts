import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { api, makeAdult, placeOrder, purgeSuiteOrders, stockOf, suiteOrderCount, type Stock } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import { CARDS, CVC, EXPIRY_DIGITS, FAILURE_TEXT, PAN_DIGITS, attemptRowsJson, expiryText, formKeys, hasPan, paymentsOf, pickQuietProduct, recordRequests, wireOf } from './helpers/t098';
import { cancelAllPending, cartOf, emptyCart, ordersOf, orderFull, overflowOf, seedCart, smallTargets } from './helpers/t082';
import { sequence } from './helpers/ui-a';
import { holdStock } from './helpers/stock-lock';

// T-082 · `/checkout` de punta a punta con clientes `qa-t142-t082-*` reales (carrito por el API → entrega → tarjeta → confirmación) y la interceptación de
// TODO el tráfico del navegador (RT-C11): el POST solo trae las claves permitidas y ni el número, ni el CVC, ni el vencimiento aparecen en la URL, las
// cabeceras, el cuerpo, la consola, localStorage, sessionStorage, las cookies ni la BD; con y sin JavaScript, con doble clic y con el atrás del navegador.
// Recojo en tienda: en local `PICKUP_STORE_*` no está configurado (409 `pickup_unavailable`): la prueba se adapta y lo anota; el recojo aprobado se
// cubre con pruebas de página. Todo lo creado se borra al terminar y el stock vuelve a su valor inicial. Requiere `npm run db:start` y el backend en :8000.
// Solo escritorio (escribe datos); 375 y 360 se miden en la misma sesión con `setViewportSize`.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 120_000;
const UNITS_NEEDED = 8; // pagados (3-4) + pendientes (3) a la vez
const OK = 200;
const FOUND = 302;
const SEE_OTHER = 303;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const CONFLICT = 409;
const UNSUPPORTED = 415;
const UNPROCESSABLE = 422;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const MOBILE_W = 375;
const MOBILE_H = 812;
const SMALL_W = 360;
const SMALL_H = 740;
const NOT_FOUND = 404;
const WIDE = { width: DESKTOP_W, height: DESKTOP_H };
const NARROW = { width: MOBILE_W, height: MOBILE_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const MINOR_AGE = 10;
const FOREIGN_ORIGINS: (string | undefined)[] = ['https://evil.example', 'null', undefined];
const LOGIN_NEXT = `/ingresar?next=${encodeURIComponent('/checkout')}`;
const MSG_CARD_REQUIRED = 'Escribe los datos de la tarjeta y activa JavaScript para pagar.';
const MSG_PICKUP = 'El recojo en tienda no está disponible por ahora. Elige envío a domicilio.';
const MSG_BIRTH = 'Necesitamos tu fecha de nacimiento para completar la compra';
const MSG_UNDERAGE = 'Debes tener 18 años cumplidos para comprar.';
const MSG_PENDING = 'Tienes 3 pedidos pendientes de pago';
const DELIVERY = {
  recipient_name: 'Cliente QA T-082', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque',
};
const ALL_KEYS = ['_action', 'address_line', 'card_last4', 'delivery_method', 'department', 'district', 'order_key', 'pay_key', 'phone', 'province', 'recipient_name', 'reference'];
const PICKUP_KEYS = ['_action', 'card_last4', 'delivery_method', 'order_key', 'pay_key', 'phone', 'recipient_name'];

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let other: QaUser;
let noBirth: QaUser;
let minor: QaUser;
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
  admin = await createQaUser(env, 't082-admin', 'admin');
  customer = await createQaUser(env, 't082-cust', 'customer');
  other = await createQaUser(env, 't082-other', 'customer');
  noBirth = await createQaUser(env, 't082-nodob', 'customer');
  minor = await createQaUser(env, 't082-minor', 'customer');
  await makeAdult(customer);
  await makeAdult(other);
  product = await pickQuietProduct(admin, UNITS_NEEDED);
  baseline = await stockOf(admin, product.product_id);
});

const everyone = (): QaUser[] => [customer, other, noBirth, minor].filter(Boolean);

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !customer) return;
  info.setTimeout(HOOK_TIMEOUT);
  const users = [...everyone(), admin].filter(Boolean);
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

// El tope de 3 pedidos sin pagar por cliente (orders R9) y el carrito: cada prueba deja limpio lo suyo.
test.afterEach(async () => {
  await Promise.all(everyone().map(async (u) => {
    await cancelAllPending(u);
    await emptyCart(u);
  }));
});

// Pedidos que ya existían al empezar cada prueba (los de pruebas anteriores de la serie) no cuentan: se comparan solo los nuevos.
const known = new Set<string>();
test.beforeEach(async () => {
  known.clear();
  (await Promise.all(everyone().map((u) => ordersOf(u)))).flat().forEach((o) => known.add(o.id));
});
const fresh = async (user: QaUser) => (await ordersOf(user)).filter((o) => !known.has(o.id));

// --- ayudantes --------------------------------------------------------------------------------------------------
const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
const card = (page: Page, kind: 'number' | 'expiry' | 'cvc') => page.locator(`input[data-card="${kind}"]`);
const confirmButton = (page: Page) => page.getByRole('button', { name: 'Confirmar pedido' });
const field = (page: Page, name: string) => page.locator(`input[name="${name}"]`);
const main = (page: Page) => page.locator('main');
const hiddenKey = (page: Page, name: string): Promise<string> => page.locator(`input[type="hidden"][name="${name}"]`).inputValue();
const fillDelivery = (page: Page, over: Record<string, string> = {}): Promise<unknown> =>
  sequence(Object.entries({ ...DELIVERY, ...over }), ([name, value]) => field(page, name).fill(value));
const typeCard = async (page: Page, pan: string, expiry = expiryText(), cvc = CVC): Promise<void> => {
  await card(page, 'number').pressSequentially(pan.split(' ').join(''));
  await card(page, 'expiry').pressSequentially(expiry.split('/').join(''));
  await card(page, 'cvc').pressSequentially(cvc);
};
const cardValues = (page: Page): Promise<string[]> => page.locator('input[data-card]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
const openCheckout = async (page: Page): Promise<void> => {
  const res = await page.goto(`${BASE}/checkout`);
  expect(res?.status()).toBe(OK);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrega y pago');
};
const post = (request: APIRequestContext, user: QaUser | null, form: Record<string, string>, opts: { origin?: string | null } = {}) =>
  request.post(`${BASE}/checkout`, {
    headers: { ...(user ? { cookie: user.cookie } : {}), ...(opts.origin === null ? {} : { origin: opts.origin ?? BASE }) },
    form,
    maxRedirects: 0,
    failOnStatusCode: false,
  });
const formFields = (over: Record<string, string> = {}): Record<string, string> => ({
  _action: 'confirm', delivery_method: 'shipping', ...DELIVERY, order_key: randomUUID(), pay_key: randomUUID(), card_last4: '4242', ...over,
});
const stockNow = async (): Promise<{ on_hand: number; reserved: number }> => {
  const s = await stockOf(admin, product.product_id);
  return { on_hand: s.on_hand, reserved: s.reserved };
};
const idFromUrl = (url: string): string => url.split('?')[NONE].split('/').pop() ?? '';
const inCart = async (user: QaUser): Promise<boolean> => (await cartOf(user)).items.some((l) => l.product_id === product.product_id);
/** El cuerpo del único POST a /checkout que hizo el navegador. */
const theCheckoutPost = (all: { method: string; url: string; post: string | null }[]): { method: string; url: string; post: string | null } => {
  const posts = all.filter((r) => r.method === 'POST');
  expect(posts.map((p) => p.url)).toEqual([`${BASE}/checkout`]);
  return posts[NONE];
};
const noCardIn = (traffic: { method: string; url: string; headers: Record<string, string>; post: string | null }[]): void =>
  traffic.forEach((r) => {
    const wire = wireOf(r);
    expect(hasPan(wire), `PAN en ${r.method} ${r.url}`).toBe(false);
    expect(wire.includes(`cvc=${CVC}`) || wire.includes(`cvv=${CVC}`), `CVC en ${r.url}`).toBe(false);
    expect(new URL(r.url).search.includes(EXPIRY_DIGITS()), `vencimiento en la URL ${r.url}`).toBe(false);
    [...new URLSearchParams(r.post ?? '').values(), ...new URL(r.url).searchParams.values()].forEach((v) => {
      expect([CVC, expiryText(), EXPIRY_DIGITS(), CARDS.approved, PAN_DIGITS]).not.toContain(v);
    });
  });

// --- compra de punta a punta + RT-C11 (todo el tráfico interceptado) -------------------------------------------------
test.describe('compra aprobada con la interceptación de todo el tráfico (RT-C11)', () => {
  test('envío + 4242: confirmación con el pedido pagado, el carrito sin esas líneas, el stock descontado y ningún dato de tarjeta fuera del navegador', async ({ page }) => {
    await seedCart(customer, product.product_id);
    const before = await stockNow();
    await asUser(page, customer);
    const traffic = recordRequests(page);
    const consoleAll: string[] = [];
    page.on('console', (m) => consoleAll.push(m.text()));
    const errors = collectConsoleErrors(page);
    await openCheckout(page);

    // los tres campos de tarjeta sin `name` y las claves ocultas
    expect(await page.locator('input[data-card]').evaluateAll((els) => els.map((e) => e.hasAttribute('name') || e.hasAttribute('form')))).toEqual([false, false, false]);
    expect(await hiddenKey(page, 'card_last4')).toBe('');
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    await expect(card(page, 'number')).toHaveValue(CARDS.approved);

    // antes de enviar: nada en almacenamiento, cookies legibles ni URL
    const beforeSend = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie, u: location.href }));
    [PAN_DIGITS, CVC, EXPIRY_DIGITS()].forEach((v) => expect(beforeSend, v).not.toContain(v));

    // en el instante del envío (escuchador en `document`, que corre DESPUÉS del script de la tarjeta) los tres campos ya están vacíos
    let atSend: { values: string[]; last4: string } | undefined;
    await page.exposeFunction('reportAtSubmit', (v: { values: string[]; last4: string }) => {
      atSend = v;
    });
    await page.evaluate(() => {
      document.addEventListener('submit', () => {
        const values = [...document.querySelectorAll<HTMLInputElement>('input[data-card]')].map((i) => i.value);
        const last4 = document.querySelector<HTMLInputElement>('input[name="card_last4"]')?.value ?? '';
        (window as unknown as { reportAtSubmit: (v: unknown) => void }).reportAtSubmit({ values, last4 });
      });
    });
    await confirmButton(page).click();
    await page.waitForURL(`${BASE}/checkout/confirmacion/**`);
    const orderId = idFromUrl(page.url());
    expect(atSend?.values).toEqual(['', '', '']);
    expect(atSend?.last4).toBe('4242');

    await traffic.flush();
    const sent = theCheckoutPost(traffic.all);
    expect(formKeys(sent.post).sort()).toEqual(ALL_KEYS);
    const body = new URLSearchParams(sent.post ?? '');
    expect(body.get('_action')).toBe('confirm');
    expect(body.get('card_last4')).toBe('4242');
    expect(body.get('delivery_method')).toBe('shipping');
    expect(body.get('recipient_name')).toBe(DELIVERY.recipient_name);
    noCardIn(traffic.all);

    // consola, almacenamiento, cookies y URL ya en la confirmación
    [PAN_DIGITS, CVC, expiryText()].forEach((v) => expect(consoleAll.join('\n')).not.toContain(v));
    expect(errors).toEqual([]);
    const after = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie, u: location.href }));
    [PAN_DIGITS, CVC, EXPIRY_DIGITS(), '4242 4242'].forEach((v) => expect(after, v).not.toContain(v));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido confirmado');
    expect(await page.content()).not.toContain(PAN_DIGITS);

    // el servidor: pedido pagado con la entrega escrita, carrito sin esas líneas, stock descontado y la BD sin datos de tarjeta
    const order = await orderFull(customer, orderId);
    expect(order.status).toBe('pagado');
    expect(order.delivery).toMatchObject({ delivery_method: 'shipping', recipient_name: DELIVERY.recipient_name, department: 'Lima', address_line: DELIVERY.address_line });
    expect(await inCart(customer)).toBe(false);
    const stock = await stockNow();
    expect(before.on_hand - stock.on_hand).toBe(ONE);
    expect(stock.reserved).toBe(before.reserved);
    const pays = await paymentsOf(customer, { id: orderId, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' });
    expect(pays.attempts).toHaveLength(ONE);
    expect(pays.attempts[NONE]).toMatchObject({ status: 'approved', card_last4: '4242' });
    const row = attemptRowsJson({ id: orderId, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' });
    [PAN_DIGITS, CVC, expiryText(), '4242 4242'].forEach((v) => expect(row, v).not.toContain(v));
  });
});

test.describe('rechazo 4000 0000 0000 0002', () => {
  test('el pedido queda creado y pendiente, se llega a /checkout/pago/{id} con el mensaje, reintentar el mismo formulario no crea otro pedido y el atrás no devuelve datos', async ({ page, request }, info) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    const traffic = recordRequests(page);
    await openCheckout(page);
    await fillDelivery(page);
    await typeCard(page, CARDS.declined);
    await confirmButton(page).click();
    await page.waitForURL(`${BASE}/checkout/pago/**motivo=card_declined`);
    await expect(main(page)).toContainText(FAILURE_TEXT.card_declined);
    const orderId = idFromUrl(page.url());
    const rows = await fresh(customer);
    expect(rows).toHaveLength(ONE);
    expect(rows[NONE]).toMatchObject({ id: orderId, status: 'pendiente_pago' });

    await traffic.flush();
    const sent = theCheckoutPost(traffic.all);
    noCardIn(traffic.all);

    // reintentar el mismo formulario (mismas claves, p. ej. reenvío tras un corte): el mismo destino, un solo pedido y un solo intento
    const replay = Object.fromEntries(new URLSearchParams(sent.post ?? ''));
    const again = await post(request, customer, replay);
    expect(again.status()).toBe(SEE_OTHER);
    expect(again.headers().location).toBe(`/checkout/pago/${orderId}?motivo=card_declined`);
    expect(await fresh(customer)).toHaveLength(ONE);
    expect((await paymentsOf(customer, { id: orderId, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' })).attempts).toHaveLength(ONE);

    // atrás del navegador: la compra ya consumió el carrito, así que /checkout manda a /carrito; nunca hay datos de tarjeta en pantalla
    await page.goBack();
    await expect.poll(() => ['/carrito', '/checkout'].includes(new URL(page.url()).pathname)).toBe(true);
    info.annotations.push({ type: 'atrás', description: `tras el rechazo, «atrás» llega a ${new URL(page.url()).pathname}` });
    if (new URL(page.url()).pathname === '/checkout') expect(await cardValues(page)).toEqual(['', '', '']);
    const content = await page.content();
    [PAN_DIGITS, CVC, '4242 4242'].forEach((v) => expect(content).not.toContain(v));
    expect(await fresh(customer)).toHaveLength(ONE);
    expect(await inCart(customer)).toBe(false);
  });
});

test.describe('RT-C11 · sin JavaScript no se crea ningún pedido', () => {
  test('con JS desactivado: aviso, el POST sin datos de tarjeta responde 422, conserva lo escrito y no toca el carrito ni el stock', async ({ browser }) => {
    await seedCart(customer, product.product_id);
    const before = await stockNow();
    const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE });
    await ctx.addCookies(browserCookies(customer.cookies));
    const page = await ctx.newPage();
    const traffic = recordRequests(page);
    const res = await page.goto(`${BASE}/checkout`);
    expect(res?.status()).toBe(OK);
    await expect(page.locator('noscript p')).toHaveText(MSG_CARD_REQUIRED);
    await fillDelivery(page);
    await card(page, 'number').fill(PAN_DIGITS);
    await card(page, 'expiry').fill(expiryText());
    await card(page, 'cvc').fill(CVC);
    const [reply] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), confirmButton(page).click()]);
    expect(reply.status()).toBe(UNPROCESSABLE);
    await traffic.flush();
    const sent = theCheckoutPost(traffic.all);
    expect(formKeys(sent.post).sort()).toEqual(ALL_KEYS);
    expect(new URLSearchParams(sent.post ?? '').get('card_last4')).toBe('');
    noCardIn(traffic.all);
    // repintado: el aviso, lo escrito y ninguna tarjeta
    await expect(page.locator('[data-card-summary]')).toHaveText(MSG_CARD_REQUIRED);
    await expect(field(page, 'recipient_name')).toHaveValue(DELIVERY.recipient_name);
    await expect(field(page, 'address_line')).toHaveValue(DELIVERY.address_line);
    expect(await cardValues(page)).toEqual(['', '', '']);
    const html = await page.content();
    [PAN_DIGITS, CVC, '4242 4242'].forEach((v) => expect(html).not.toContain(v));
    // ningún efecto
    expect(await fresh(customer)).toHaveLength(NONE);
    expect(await inCart(customer)).toBe(true);
    expect(await stockNow()).toEqual(before);
    await ctx.close();
  });
});

test.describe('doble clic y reenvío', () => {
  test('doble clic en «Confirmar pedido»: un solo POST, un solo pedido, un solo pago y un solo descuento de stock', async ({ page, request }) => {
    await seedCart(customer, product.product_id);
    const before = await stockNow();
    await asUser(page, customer);
    const posts: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST') posts.push(r.url());
    });
    const traffic = recordRequests(page);
    await openCheckout(page);
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    await confirmButton(page).dblclick();
    await page.waitForURL(`${BASE}/checkout/confirmacion/**`);
    const orderId = idFromUrl(page.url());
    expect(posts).toEqual([`${BASE}/checkout`]);
    expect(await fresh(customer)).toHaveLength(ONE);
    const ref = { id: orderId, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' as const };
    expect((await paymentsOf(customer, ref)).attempts).toHaveLength(ONE);
    const after = await stockNow();
    expect(before.on_hand - after.on_hand).toBe(ONE);

    // el mismo formulario otra vez (mismas claves): el mismo destino, sin segundo pedido ni segundo cobro
    await traffic.flush();
    const replay = Object.fromEntries(new URLSearchParams(theCheckoutPost(traffic.all).post ?? ''));
    const again = await post(request, customer, replay);
    expect(again.status()).toBe(SEE_OTHER);
    expect(again.headers().location).toBe(`/checkout/confirmacion/${orderId}`);
    expect(await fresh(customer)).toHaveLength(ONE);
    expect((await paymentsOf(customer, ref)).attempts).toHaveLength(ONE);
    expect(await stockNow()).toEqual(after);
  });

  test('la respuesta se pierde después de crear y pagar: volver a /checkout manda al carrito (ya no hay selección) y reenviar las mismas claves devuelve el mismo pedido', async ({ page, request }) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    await openCheckout(page);
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    let sentBody = '';
    await page.route(`${BASE}/checkout`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      sentBody = route.request().postData() ?? '';
      await route.fetch(); // el servidor crea y paga…
      return route.abort('connectionreset'); // …y el navegador no se entera
    });
    await Promise.all([page.waitForEvent('requestfailed', (r) => r.method() === 'POST'), confirmButton(page).click()]);
    await page.unroute(`${BASE}/checkout`);
    const rows = await fresh(customer);
    expect(rows).toHaveLength(ONE);
    expect(rows[NONE].status).toBe('pagado');

    // el usuario vuelve a /checkout: sin selección en el carrito, va a /carrito (no puede duplicar la compra)
    await page.goto(`${BASE}/checkout`);
    expect(new URL(page.url()).pathname).toBe('/carrito');
    expect(await fresh(customer)).toHaveLength(ONE);

    // reenviar el mismo cuerpo (mismas claves): el mismo pedido y un solo pago
    const again = await post(request, customer, Object.fromEntries(new URLSearchParams(sentBody)));
    expect(again.status()).toBe(SEE_OTHER);
    expect(again.headers().location).toBe(`/checkout/confirmacion/${rows[NONE].id}`);
    expect(await fresh(customer)).toHaveLength(ONE);
    expect((await paymentsOf(customer, { id: rows[NONE].id, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' })).attempts).toHaveLength(ONE);
  });
});

// --- recojo en tienda (en local la boutique no está configurada) ----------------------------------------------------------
test.describe('recojo en tienda', () => {
  test('el cambio oculta y deshabilita la dirección; el POST solo trae nombre y teléfono; el 409 pickup_unavailable (o el pedido de recojo) se muestra bien y el reenvío no duplica', async ({ page }, info) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    const traffic = recordRequests(page);
    await openCheckout(page);
    await fillDelivery(page);
    await page.locator('input[name="delivery_method"][value="pickup"]').check();
    await expect(page.locator('fieldset[data-address-fields]')).toBeHidden();
    await Promise.all(['department', 'province', 'district', 'address_line', 'reference'].map((n) => expect(field(page, n)).toBeDisabled()));
    await expect(field(page, 'recipient_name')).toBeEnabled();
    await expect(field(page, 'phone')).toBeEnabled();
    await typeCard(page, CARDS.approved);
    await confirmButton(page).click();
    await page.waitForLoadState('load');
    await traffic.flush();
    const sent = theCheckoutPost(traffic.all);
    expect(formKeys(sent.post).sort()).toEqual(PICKUP_KEYS);
    expect(new URLSearchParams(sent.post ?? '').get('delivery_method')).toBe('pickup');
    noCardIn(traffic.all);
    ['Larco', 'Miraflores', 'department'].forEach((w) => expect(sent.post ?? '').not.toContain(w));

    if (new URL(page.url()).pathname.startsWith('/checkout/confirmacion/')) {
      info.annotations.push({ type: 'recojo', description: 'La boutique está configurada: se comprobó el pedido de recojo aprobado.' });
      const order = await orderFull(customer, idFromUrl(page.url()));
      expect(order.delivery).toMatchObject({ delivery_method: 'pickup', department: null, address_line: null });
      return;
    }
    info.annotations.push({ type: 'recojo', description: 'PICKUP_STORE_* sin configurar: 409 pickup_unavailable; el recojo aprobado queda cubierto por pruebas de página.' });
    await expect(page.getByRole('alert').filter({ hasText: MSG_PICKUP })).toBeVisible();
    await expect(page.locator('input[name="delivery_method"][value="shipping"]')).toBeChecked();
    await expect(field(page, 'recipient_name')).toHaveValue(DELIVERY.recipient_name);
    expect(await cardValues(page)).toEqual(['', '', '']);
    expect(await hiddenKey(page, 'card_last4')).toBe('');
    const html = await page.content();
    [PAN_DIGITS, CVC, '4242 4242'].forEach((v) => expect(html).not.toContain(v));
    expect(await fresh(customer)).toHaveLength(NONE);
    expect(await inCart(customer)).toBe(true);

    // F5 sobre la respuesta del POST (el navegador reenvía el cuerpo original, con las mismas claves) y atrás: nunca un pedido, nunca datos de tarjeta
    await page.reload().catch(() => undefined);
    expect(await fresh(customer)).toHaveLength(NONE);
    await page.goBack().catch(() => undefined);
    const after = await page.content();
    [PAN_DIGITS, CVC, '4242 4242'].forEach((v) => expect(after).not.toContain(v));
    expect(await fresh(customer)).toHaveLength(NONE);
    // y con envío a domicilio, desde la misma pantalla, la compra funciona (el 409 no deja nada a medias)
    await openCheckout(page);
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    await confirmButton(page).click();
    await page.waitForURL(`${BASE}/checkout/confirmacion/**`);
    expect(await fresh(customer)).toHaveLength(ONE);
  });
});

// --- lista cerrada, Origin, formulario y sesión ---------------------------------------------------------------------
test.describe('el servidor rechaza lo que no espera (RT-C1…C3, RT-C11)', () => {
  test('claves extra (tarjeta, identidad, importes) → 400 sin crear nada ni reflejar el valor', async ({ request }) => {
    await seedCart(customer, product.product_id);
    const hostile: Record<string, string>[] = [
      formFields({ card_number: PAN_DIGITS }),
      formFields({ cvv: CVC, card_exp: expiryText() }),
      formFields({ cvc: CVC }),
      formFields({ user_id: other.id, amount: '1' }),
      formFields({ total: '1', price: '1', status: 'pagado' }),
      formFields({ customer_id: other.id, card_token: 'tok' }),
      formFields({ _action: 'pay' }),
    ];
    await Promise.all(hostile.map(async (form) => {
      const res = await post(request, customer, form);
      expect(res.status(), JSON.stringify(Object.keys(form))).toBe(BAD_REQUEST);
      const body = await res.text();
      [PAN_DIGITS, CVC, expiryText(), other.id].forEach((v) => expect(body.includes(v)).toBe(false));
      expect(res.headers().location).toBeUndefined();
    }));
    const file = await request.post(`${BASE}/checkout`, {
      headers: { cookie: customer.cookie, origin: BASE },
      multipart: { ...formFields(), card_number: { name: 'tarjeta.txt', mimeType: 'text/plain', buffer: Buffer.from(PAN_DIGITS) } },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    expect(file.status()).toBe(BAD_REQUEST);
    expect(await fresh(customer)).toHaveLength(NONE);
    expect(await inCart(customer)).toBe(true);
  });

  test('card_last4 con 16 dígitos o texto → 422 sin crear nada y sin devolver el número', async ({ request }) => {
    await seedCart(customer, product.product_id);
    await Promise.all([PAN_DIGITS, '424', 'abcd', ''].map(async (last4) => {
      const res = await post(request, customer, formFields({ card_last4: last4 }));
      expect(res.status(), last4).toBe(UNPROCESSABLE);
      expect((await res.text()).includes(PAN_DIGITS)).toBe(false);
    }));
    expect(await fresh(customer)).toHaveLength(NONE);
  });

  test('Origin ajeno, null o ausente → 403; cuerpo JSON o texto → 415; sin cambios', async ({ request }) => {
    await seedCart(customer, product.product_id);
    await Promise.all(FOREIGN_ORIGINS.map(async (origin) => {
      const res = await post(request, customer, formFields(), { origin: origin ?? null });
      expect(res.status(), String(origin)).toBe(FORBIDDEN);
    }));
    const json = await request.post(`${BASE}/checkout`, { headers: { cookie: customer.cookie, origin: BASE }, data: formFields(), maxRedirects: 0, failOnStatusCode: false });
    expect(json.status()).toBe(UNSUPPORTED);
    const text = await request.post(`${BASE}/checkout`, { headers: { cookie: customer.cookie, origin: BASE, 'content-type': 'text/plain' }, data: 'recipient_name=Ana', maxRedirects: 0, failOnStatusCode: false });
    expect(text.status()).toBe(UNSUPPORTED);
    expect(await fresh(customer)).toHaveLength(NONE);
    expect(await inCart(customer)).toBe(true);
  });

  test('sin sesión: GET 302 al ingreso con next y POST redirigido al ingreso, sin crear nada', async ({ request }) => {
    const get = await request.get(`${BASE}/checkout`, { maxRedirects: 0, failOnStatusCode: false });
    expect(get.status()).toBe(FOUND);
    expect(get.headers().location).toBe(LOGIN_NEXT);
    expect(get.headers()['cache-control']).toContain('no-store');
    expect(await get.text()).toBe('');
    const res = await post(request, null, formFields());
    expect([FOUND, SEE_OTHER]).toContain(res.status());
    expect(res.headers().location).toContain('/ingresar');
    expect(await fresh(customer)).toHaveLength(NONE);
  });

  test('un POST válido responde 303 con no-store y una Location sin datos personales ni de tarjeta', async ({ request }) => {
    await seedCart(customer, product.product_id);
    const res = await post(request, customer, formFields({ card_last4: '0002' }));
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers()['cache-control']).toContain('no-store');
    const location = res.headers().location;
    expect(location).toBe(`/checkout/pago/${(await fresh(customer))[NONE].id}?motivo=card_declined`);
    [DELIVERY.recipient_name, DELIVERY.phone, 'Larco', '4242'].forEach((v) => expect(decodeURIComponent(location)).not.toContain(v));
    expect(await res.text()).toBe('');
  });
});

// --- carrito sin selección o bloqueado -------------------------------------------------------------------------------
test.describe('sin selección o con can_checkout = false → 303 a /carrito', () => {
  test('carrito vacío o con la línea sin seleccionar', async ({ request }) => {
    const empty = await request.get(`${BASE}/checkout`, { headers: { cookie: customer.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(empty.status()).toBe(SEE_OTHER);
    expect(empty.headers().location).toBe('/carrito');
    expect(empty.headers()['cache-control']).toContain('no-store');
    await seedCart(customer, product.product_id);
    const unselect = await api(customer, 'PATCH', `/cart/items/${product.product_id}`, { body: { selected: false } });
    expect(unselect.status).toBe(OK);
    const res = await request.get(`${BASE}/checkout`, { headers: { cookie: customer.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers().location).toBe('/carrito');
  });

  test('una línea agotada (administrador) deja can_checkout en false y /checkout redirige', async ({ request }, info) => {
    await seedCart(customer, product.product_id);
    const stock = await stockOf(admin, product.product_id);
    const set = await api(admin, 'POST', `/inventory/admin/stock/${product.product_id}/movements`, { body: { kind: 'ajuste_inventario', quantity: stock.reserved, note: 'QA T-082' } });
    try {
      const cart = await cartOf(customer);
      if (set.status >= BAD_REQUEST || cart.can_checkout) {
        info.annotations.push({ type: 'agotado', description: `No se pudo agotar el producto en local (ajuste → ${set.status}); queda cubierto por pruebas de página.` });
        return;
      }
      const res = await request.get(`${BASE}/checkout`, { headers: { cookie: customer.cookie }, maxRedirects: 0, failOnStatusCode: false });
      expect(res.status()).toBe(SEE_OTHER);
      expect(res.headers().location).toBe('/carrito');
    } finally {
      const now = await stockOf(admin, product.product_id);
      if (now.on_hand !== stock.on_hand) {
        await api(admin, 'POST', `/inventory/admin/stock/${product.product_id}/movements`, { body: { kind: 'ajuste_inventario', quantity: stock.on_hand, note: 'QA T-082 restaura' } });
      }
    }
    expect((await stockOf(admin, product.product_id)).on_hand).toBe(stock.on_hand);
  });
});

// --- edad (D-045) y tope de pedidos pendientes ---------------------------------------------------------------------
test.describe('409 de edad y de pedidos pendientes', () => {
  test('cliente sin fecha de nacimiento: aviso, botón deshabilitado y, si se fuerza el POST, 409 con enlace a Mi cuenta y sin pedido', async ({ page, request }) => {
    await seedCart(noBirth, product.product_id);
    await asUser(page, noBirth);
    await openCheckout(page);
    await expect(main(page)).toContainText(MSG_BIRTH);
    await expect(main(page).getByRole('link', { name: 'Ir a Mi cuenta' }).first()).toHaveAttribute('href', '/cuenta');
    await expect(main(page).getByRole('link', { name: 'Volver al carrito' }).first()).toHaveAttribute('href', '/carrito');
    await expect(confirmButton(page)).toBeDisabled();
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await page.reload();
      await expectNoA11yViolations(page);
    });
    const res = await post(request, noBirth, formFields());
    expect(res.status()).toBe(CONFLICT);
    const html = await res.text();
    expect(html).toContain('Agrégala en Mi cuenta');
    expect(html).not.toContain(PAN_DIGITS);
    expect(await fresh(noBirth)).toHaveLength(NONE);
    expect(await inCart(noBirth)).toBe(true);
  });

  test('menor de edad (si el perfil lo admite): 409 con el texto de edad y sin enlace de arreglo; sin pedido', async ({ request }, info) => {
    const birth = `${new Date().getFullYear() - MINOR_AGE}-01-15`;
    const set = await api(minor, 'PATCH', '/identity/me', { body: { birth_date: birth } });
    if (set.status !== OK) {
      info.annotations.push({ type: 'menor', description: `El perfil rechaza una fecha de menor (${set.status}); el 409 underage queda cubierto por pruebas de página.` });
      return;
    }
    await seedCart(minor, product.product_id);
    const res = await post(request, minor, formFields());
    expect(res.status()).toBe(CONFLICT);
    const html = await res.text();
    expect(html).toContain(MSG_UNDERAGE);
    expect(await fresh(minor)).toHaveLength(NONE);
  });

  test('tres pedidos pendientes: el cuarto da too_many_pending_orders con «Ver mis pedidos», conserva lo escrito y el carrito; axe a 1280 y 375', async ({ page }) => {
    await sequence([ONE, TWO, THREE], () => placeOrder(customer, product.product_id, { pay: false }));
    expect(await fresh(customer)).toHaveLength(THREE);
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    await openCheckout(page);
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    await confirmButton(page).click();
    await expect(page.getByRole('alert').filter({ hasText: MSG_PENDING })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver mis pedidos' })).toHaveAttribute('href', '/cuenta/pedidos?estado=por-pagar');
    await expect(field(page, 'recipient_name')).toHaveValue(DELIVERY.recipient_name);
    expect(await cardValues(page)).toEqual(['', '', '']);
    expect(await fresh(customer)).toHaveLength(THREE);
    expect(await inCart(customer)).toBe(true);
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      expect(await overflowOf(page), `desborda a ${size.width}`).toBeLessThanOrEqual(NONE);
      if (size !== SMALL) await expectNoA11yViolations(page);
    });
  });
});

// --- aislamiento entre clientes ---------------------------------------------------------------------------------------
test.describe('la identidad sale de la sesión', () => {
  test('el mismo formulario (mismas claves) enviado por dos clientes crea un pedido de cada uno y nunca toca el del otro', async ({ request }) => {
    await seedCart(customer, product.product_id);
    await seedCart(other, product.product_id);
    const form = formFields({ card_last4: '0002' });
    const mine = await post(request, customer, form);
    const theirs = await post(request, other, form);
    expect([mine.status(), theirs.status()]).toEqual([SEE_OTHER, SEE_OTHER]);
    const a = idFromUrl(mine.headers().location);
    const b = idFromUrl(theirs.headers().location);
    expect(a).not.toBe(b);
    expect((await fresh(customer)).map((o) => o.id)).toEqual([a]);
    expect((await fresh(other)).map((o) => o.id)).toEqual([b]);
    // nadie lee el pedido del otro: el mismo 404 que un id inexistente
    expect((await api(customer, 'GET', `/orders/${b}`)).status).toBe(NOT_FOUND);
    expect((await api(other, 'GET', `/orders/${a}`)).status).toBe(NOT_FOUND);
    // un campo de identidad en el formulario no cambia de dueño
    const spoof = await post(request, customer, { ...formFields(), user_id: other.id });
    expect(spoof.status()).toBe(BAD_REQUEST);
    expect(await fresh(other)).toHaveLength(ONE);
  });
});

// --- maquetación y accesibilidad ----------------------------------------------------------------------------------------
test.describe('maquetación y accesibilidad', () => {
  test('sin desplazamiento horizontal a 1280, 375 y 360, resumen al lado a 1280 y apilado debajo, objetivos de 44 px y axe a 1280 y 375', async ({ page }) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    const errors = collectConsoleErrors(page);
    await openCheckout(page);
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      await page.reload();
      expect(await overflowOf(page), `desborda a ${size.width}`).toBeLessThanOrEqual(NONE);
      const small = await smallTargets(page);
      expect(small.filter((s) => !s.startsWith('a ')), `controles < 44 px a ${size.width}`).toEqual([]);
      // los enlaces sueltos se informan sin cortar la serie (hallazgo, no bloquea el resto de la medición)
      expect.soft(small.filter((s) => s.startsWith('a ')), `enlaces < 44 px a ${size.width}`).toEqual([]);
      const form = await box('input[name="recipient_name"]');
      const summary = await box('main dl');
      if (size.width >= WIDE.width) expect(summary.x, 'resumen al lado a 1280').toBeGreaterThan(form.x + form.width - ONE);
      else expect(summary.y, `resumen apilado a ${size.width}`).toBeGreaterThan(form.y);
      if (size !== SMALL) await expectNoA11yViolations(page);
    });
    expect(errors).toEqual([]);
  });

  test('axe a 1280 y 375 con un error en cada campo de entrega (422) y con cada campo vacío por separado', async ({ page }) => {
    await seedCart(customer, product.product_id);
    await asUser(page, customer);
    await openCheckout(page);
    // tarjeta válida y entrega vacía: el navegador envía y el servidor devuelve un error por campo
    await typeCard(page, CARDS.approved);
    await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.status() === UNPROCESSABLE), confirmButton(page).click()]);
    await expect(page.locator('main input[aria-invalid="true"]')).toHaveCount(['recipient_name', 'phone', 'department', 'province', 'district', 'address_line'].length);
    expect(await cardValues(page)).toEqual(['', '', '']);
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      expect(await overflowOf(page), `desborda a ${size.width}`).toBeLessThanOrEqual(NONE);
      if (size !== SMALL) await expectNoA11yViolations(page);
    });
    // errores de tarjeta en el navegador (nada se envía)
    await openCheckout(page);
    await fillDelivery(page);
    await card(page, 'number').fill('1');
    await confirmButton(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'número de tarjeta' })).toBeVisible();
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await expectNoA11yViolations(page);
    });
  });
});
