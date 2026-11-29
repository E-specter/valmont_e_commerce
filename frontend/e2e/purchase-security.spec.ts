import { expect, test, type Page, type Response } from '@playwright/test';
import { placeOrder } from './helpers/orders-live';
import {
  BAD_REQUEST, BASE, CONFLICT, CREATED, FORBIDDEN, FOREIGN_ORIGINS, FOUND, HOOK_TIMEOUT, NONE, NOT_FOUND, OK, ONE, SEE_OTHER, SERVER_ERROR, STOCK_UNITS, TEST_TIMEOUT, THREE, TWO, UNPROCESSABLE, UNSUPPORTED,
  asUser, attemptsInDb, card, cardValues, cartApi, checkoutForm, confirmButton, createWorld, disposeWorld, expectClean, fichaPath, fillDelivery, getRaw, goToPay, idFromUrl, lineOf, main,
  newCustomer, newKey, open, payButton, postForm, rawApi, setStock, shippingDelivery, stockNow, suiteRowCounts, tablesHoldingCardNumber, typeCard, wishAdd, wishApi, type World,
} from './helpers/purchase';
import { cancelAllPending, emptyCart, ordersOf, orderFull, seedCart } from './helpers/t082';
import { CARDS, CVC, EXPIRY_DIGITS, PAN_DIGITS, cancelPending, expiryText, formKeys, hasPan, orderOf, paymentsOf, recordRequests, wireOf, type Seen } from './helpers/t098';
import { sequence } from './helpers/ui-a';
import { browserCookies, type QaUser } from './helpers/admin';

// T-153 · escenarios 4, 5 y 6 (seguridad de la compra): (4) ningún dato de tarjeta sale del navegador (RT-C11) con interceptación de TODO el tráfico,
// con y sin JavaScript, doble clic y atrás; (5) errores de compra y protocolo (`Origin`, 415) en las 6 rutas con POST; (6) aislamiento entre clientes,
// sesión inválida y claves de idempotencia que no cruzan clientes. Contra el stack real; relojes propios de la suite (`QA-T147-*`); los DEMO no se tocan.
// Límites locales conocidos: el recojo en tienda responde 409 `pickup_unavailable` y `underage` no se alcanza (el perfil rechaza fechas de menor).
// Solo escritorio (escribe datos). Todo lo creado se borra en `afterAll`.
const ALL_CHECKOUT_KEYS = ['_action', 'address_line', 'card_last4', 'delivery_method', 'department', 'district', 'order_key', 'pay_key', 'phone', 'province', 'recipient_name', 'reference'];
const PAY_KEYS = ['_action', 'card_last4', 'pay_key'];
const MSG_CARD_REQUIRED = 'Escribe los datos de la tarjeta y activa JavaScript para pagar.';
const MSG_BIRTH = 'Necesitamos tu fecha de nacimiento para completar la compra';
const MSG_PENDING = 'Tienes 3 pedidos pendientes de pago';
const MISSING_ID = '00000000-0000-4000-8000-00000000dead';
const SOLE_RECIPIENT = 'Destinataria Solo-A QA';
const LOGIN_PREFIX = '/ingresar?next=';

let world: World;
const P = (tag: string) => world.products[tag];

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe pedidos reales: se ejecuta una vez (escritorio)'));

test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  world = await createWorld(['a', 'b', 'c', 'd']);
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !world) return;
  info.setTimeout(HOOK_TIMEOUT);
  const everyone = world.users.filter((u) => u !== world.admin);
  // el tope de pedidos sin pagar y los carritos no deben arrastrarse a otra prueba
  await Promise.all(everyone.map(async (u) => {
    await cancelAllPending(u);
    await emptyCart(u);
  }));
  const left = await disposeWorld(world);
  expectClean(left);
  expect(tablesHoldingCardNumber(), 'una tabla guarda un número de tarjeta completo').toEqual([]);
  expect(suiteRowCounts(world.users), 'pedidos de los usuarios de esta suite').toMatchObject({ orders: NONE });
});

const bodyOf = async (r: Response): Promise<string> => {
  try {
    return await r.text();
  } catch {
    return ''; // redirecciones y respuestas sin cuerpo
  }
};
const refOf = (id: string, number = '') => ({ id, number, total: { amount: NONE, currency: 'PEN' }, method: 'shipping' as const });
const storageDump = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie, u: location.href }));
const noPanIn = (text: string, where: string): void => {
  [PAN_DIGITS, CVC, EXPIRY_DIGITS(), '4242 4242'].forEach((v) => expect(text, `${v} en ${where}`).not.toContain(v));
};
const noCardIn = (traffic: Seen[]): void =>
  traffic.forEach((r) => {
    const wire = wireOf(r);
    expect(hasPan(wire), `PAN en ${r.method} ${r.url}`).toBe(false);
    expect(wire.includes(`cvc=${CVC}`) || wire.includes(`cvv=${CVC}`), `CVC en ${r.url}`).toBe(false);
    expect(new URL(r.url).search.includes(EXPIRY_DIGITS()), `vencimiento en la URL ${r.url}`).toBe(false);
    [...new URLSearchParams(r.post ?? '').values(), ...new URL(r.url).searchParams.values()].forEach((v) => {
      expect([CVC, expiryText(), EXPIRY_DIGITS(), CARDS.approved, PAN_DIGITS]).not.toContain(v);
    });
  });

// --- 4 · tarjeta (RT-C11) ----------------------------------------------------------------------------------------------------
test.describe('4 · ningún dato de tarjeta sale del navegador (RT-C11)', () => {
  test('con JavaScript: rechazo, atrás y pago con doble clic; el POST lleva solo lo permitido y ni red, URL, cabeceras, cuerpos, respuestas, almacenamiento, cookies ni BD ven la tarjeta', async ({ page }) => {
    const user = await newCustomer(world, 'card');
    const a = P('a');
    await seedCart(user, a.id);
    await asUser(page, user);
    const traffic = recordRequests(page);
    const consoleAll: string[] = [];
    page.on('console', (m) => consoleAll.push(m.text()));
    const replies: Promise<string>[] = [];
    // Solo documentos y llamadas de datos: en los scripts el CVC o el vencimiento de prueba son cifras cualquiera.
    page.on('response', (r: Response) => {
      if (['document', 'fetch', 'xhr'].includes(r.request().resourceType())) replies.push(bodyOf(r));
    });

    // /checkout: campos sin `name`, tarjeta rechazada → /checkout/pago/{id}
    await open(page, '/checkout');
    expect(await page.locator('input[data-card]').evaluateAll((els) => els.map((e) => e.hasAttribute('name') || e.hasAttribute('form')))).toEqual([false, false, false]);
    await fillDelivery(page);
    await typeCard(page, CARDS.declined);
    noPanIn(await storageDump(page), 'almacenamiento antes de enviar');
    await confirmButton(page).click();
    await page.waitForURL(`${BASE}/checkout/pago/**motivo=card_declined`);
    const orderId = idFromUrl(page.url());
    noPanIn(await storageDump(page), 'almacenamiento tras el rechazo');
    expect(await cardValues(page)).toEqual(['', '', '']);

    // atrás del navegador: nunca reaparecen datos de tarjeta
    await page.goBack();
    if (await card(page, 'number').count()) expect(await cardValues(page)).toEqual(['', '', '']);
    noPanIn(await page.content(), 'el HTML tras «atrás»');
    await page.goForward();
    expect(await cardValues(page)).toEqual(['', '', '']);

    // /checkout/pago/{id}: doble clic con la tarjeta buena → un solo POST, un solo intento aprobado
    await typeCard(page, CARDS.approved);
    await Promise.all([page.waitForURL(`${BASE}/checkout/confirmacion/${orderId}`), payButton(page).dblclick()]);
    noPanIn(await storageDump(page), 'almacenamiento en la confirmación');
    noPanIn(await page.content(), 'el HTML de la confirmación');
    await page.goBack();
    noPanIn(await page.content(), 'el HTML tras «atrás» desde la confirmación');
    if (await card(page, 'number').count()) expect(await cardValues(page)).toEqual(['', '', '']);

    await traffic.flush();
    const posts = traffic.all.filter((r) => r.method === 'POST');
    expect(posts.map((p) => p.url)).toEqual([`${BASE}/checkout`, `${BASE}/checkout/pago/${orderId}`]);
    expect(formKeys(posts[NONE].post).sort()).toEqual(ALL_CHECKOUT_KEYS);
    expect(formKeys(posts[ONE].post).sort()).toEqual(PAY_KEYS);
    expect(new URLSearchParams(posts[NONE].post ?? '').get('card_last4')).toBe('0002');
    expect(new URLSearchParams(posts[ONE].post ?? '').get('card_last4')).toBe('4242');
    noCardIn(traffic.all);
    (await Promise.all(replies)).forEach((body, i) => noPanIn(body, `la respuesta ${i}`));
    noPanIn(consoleAll.join('\n'), 'la consola');
    noPanIn(JSON.stringify(await page.context().cookies()), 'las cookies del contexto');

    // servidor: un intento rechazado y uno aprobado, solo con los 4 últimos dígitos; ninguna tabla guarda el número
    const attempts = attemptsInDb(orderId);
    expect(attempts.map((x) => [x.status, x.card_last4]).sort()).toEqual([['approved', '4242'], ['rejected', '0002']]);
    expect((await orderOf(user, refOf(orderId))).status).toBe('pagado');
    expect(tablesHoldingCardNumber()).toEqual([]);
  });

  test('sin JavaScript no se crea ningún pedido ni cobro: el POST va sin tarjeta, responde 422 y explica por qué (checkout y pago)', async ({ browser }) => {
    const user = await newCustomer(world, 'nojs');
    const b = P('b');
    const pending = await placeOrder(user, P('c').id, { pay: false });
    await seedCart(user, b.id);
    const before = await stockNow(world, b.id);
    const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE });
    await ctx.addCookies(browserCookies(user.cookies));
    const page = await ctx.newPage();
    const traffic = recordRequests(page);

    // checkout
    expect((await page.goto(`${BASE}/checkout`))?.status()).toBe(OK);
    await expect(page.locator('noscript p')).toHaveText(MSG_CARD_REQUIRED);
    await fillDelivery(page);
    await card(page, 'number').fill(PAN_DIGITS);
    await card(page, 'expiry').fill(expiryText());
    await card(page, 'cvc').fill(CVC);
    const [reply] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), confirmButton(page).click()]);
    expect(reply.status()).toBe(UNPROCESSABLE);
    expect(await cardValues(page)).toEqual(['', '', '']);
    noPanIn(await page.content(), 'el HTML repintado');
    expect((await ordersOf(user)).filter((o) => o.id !== pending.id)).toHaveLength(NONE);

    // pago del pedido pendiente
    expect((await page.goto(`${BASE}/checkout/pago/${pending.id}`))?.status()).toBe(OK);
    await card(page, 'number').fill(PAN_DIGITS);
    await card(page, 'expiry').fill(expiryText());
    await card(page, 'cvc').fill(CVC);
    const [payReply] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), payButton(page).click()]);
    expect(payReply.status()).toBe(UNPROCESSABLE);
    await traffic.flush();
    const posts = traffic.all.filter((r) => r.method === 'POST');
    expect(posts).toHaveLength(TWO);
    expect(formKeys(posts[NONE].post).sort()).toEqual(ALL_CHECKOUT_KEYS);
    expect(formKeys(posts[ONE].post).sort()).toEqual(PAY_KEYS);
    posts.forEach((p) => expect(new URLSearchParams(p.post ?? '').get('card_last4')).toBe(''));
    noCardIn(traffic.all);
    expect((await paymentsOf(user, pending)).attempts).toHaveLength(NONE);
    expect((await orderOf(user, pending)).status).toBe('pendiente_pago');
    expect(lineOf(await cartApi(user), b.id)?.quantity).toBe(ONE);
    expect((await stockNow(world, b.id)).on_hand).toBe(before.on_hand);
    await ctx.close();
    await cancelPending(user, pending);
  });

  test('el servidor de Astro y el backend rechazan lo que no esperan: claves de tarjeta, archivo, last4 de 16 dígitos y Origin ajeno (checkout y pago)', async ({ request }) => {
    const user = await newCustomer(world, 'hostile');
    const [a, c] = [P('a'), P('c')];
    const pending = await placeOrder(user, c.id, { pay: false });
    await seedCart(user, a.id);
    const payPath = `/checkout/pago/${pending.id}`;
    const hostile: [string, Record<string, string>][] = [
      ['/checkout', checkoutForm({ card_number: PAN_DIGITS })],
      ['/checkout', checkoutForm({ cvv: CVC, card_exp: expiryText() })],
      ['/checkout', checkoutForm({ cvc: CVC, user_id: 'x', amount: '1' })],
      [payPath, { _action: 'pay', pay_key: newKey(), card_last4: '4242', card_number: PAN_DIGITS }],
      [payPath, { _action: 'pay', pay_key: newKey(), card_last4: '4242', cvv: CVC, card_exp: expiryText() }],
      [payPath, { _action: 'pay', pay_key: newKey(), card_last4: '4242', amount: '1', status: 'pagado' }],
    ];
    await sequence(hostile, async ([path, form]) => {
      const res = await postForm(request, path, { user, form });
      expect(res.status(), `${path} ${JSON.stringify(Object.keys(form))}`).toBe(BAD_REQUEST);
      noPanIn(await res.text(), `la respuesta de ${path}`);
      expect(res.headers().location).toBeUndefined();
    });
    const file = await request.post(`${BASE}${payPath}`, {
      headers: { cookie: user.cookie, origin: BASE },
      multipart: { _action: 'pay', card_number: { name: 'tarjeta.txt', mimeType: 'text/plain', buffer: Buffer.from(PAN_DIGITS) } },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    expect(file.status()).toBe(BAD_REQUEST);
    await sequence([PAN_DIGITS, '424', 'abcd', ''], async (last4) => {
      const pay = await postForm(request, payPath, { user, form: { _action: 'pay', pay_key: newKey(), card_last4: last4 } });
      expect(pay.status(), `pago con last4 «${last4}»`).toBe(UNPROCESSABLE);
      expect((await pay.text()).includes(PAN_DIGITS)).toBe(false);
      const buy = await postForm(request, '/checkout', { user, form: checkoutForm({ card_last4: last4 }) });
      expect(buy.status(), `checkout con last4 «${last4}»`).toBe(UNPROCESSABLE);
    });
    // Origin ajeno, null o ausente → 403 y JSON → 415 (checkout y pago)
    await sequence(FOREIGN_ORIGINS, async (origin) => {
      expect((await postForm(request, '/checkout', { user, form: checkoutForm(), origin })).status(), `checkout ${origin}`).toBe(FORBIDDEN);
      expect((await postForm(request, payPath, { user, form: { _action: 'pay', pay_key: newKey(), card_last4: '4242' }, origin })).status(), `pago ${origin}`).toBe(FORBIDDEN);
    });
    const json = await request.post(`${BASE}${payPath}`, { headers: { cookie: user.cookie, origin: BASE }, data: { _action: 'pay', card_last4: '4242' }, maxRedirects: 0, failOnStatusCode: false });
    expect(json.status()).toBe(UNSUPPORTED);
    // defensa en profundidad: el backend tampoco acepta un número ni un last4 distinto de 4 dígitos
    const withNumber = await rawApi(user, 'POST', `/payments/orders/${pending.id}/attempts`, { card_last4: '4242', card_number: PAN_DIGITS }, { 'idempotency-key': newKey() });
    expect(withNumber.status, 'el backend aceptó un cuerpo con card_number').toBeGreaterThanOrEqual(BAD_REQUEST);
    const longLast4 = await rawApi(user, 'POST', `/payments/orders/${pending.id}/attempts`, { card_last4: PAN_DIGITS }, { 'idempotency-key': newKey() });
    expect(longLast4.status).toBe(UNPROCESSABLE);
    // nada cambió: ni intentos, ni pedidos nuevos, ni estado, y el carrito sigue intacto
    expect((await paymentsOf(user, pending)).attempts).toHaveLength(NONE);
    expect((await orderOf(user, pending)).status).toBe('pendiente_pago');
    expect((await ordersOf(user)).map((o) => o.id)).toEqual([pending.id]);
    expect(lineOf(await cartApi(user), a.id)?.quantity).toBe(ONE);
    expect(tablesHoldingCardNumber()).toEqual([]);
    await cancelPending(user, pending);
  });
});

// --- 5 · errores de compra y protocolo ----------------------------------------------------------------------------------------
test.describe('5 · errores de compra y protocolo del POST', () => {
  test('sin fecha de nacimiento: aviso con enlace a /cuenta, botón deshabilitado y, si se fuerza el POST, 409 birth_date_required sin pedido (underage no se alcanza en E2E)', async ({ page, request }) => {
    const user = await newCustomer(world, 'nodob', false);
    const a = P('a');
    await seedCart(user, a.id);
    await asUser(page, user);
    await open(page, '/checkout');
    await expect(main(page)).toContainText(MSG_BIRTH);
    await expect(main(page).getByRole('link', { name: 'Ir a Mi cuenta' }).first()).toHaveAttribute('href', '/cuenta');
    await expect(confirmButton(page)).toBeDisabled();
    const forced = await postForm(request, '/checkout', { user, form: checkoutForm() });
    expect(forced.status()).toBe(CONFLICT);
    expect(await forced.text()).toContain('Agrégala en Mi cuenta');
    // el backend lo dice con su código
    const direct = await rawApi(user, 'POST', '/orders', { delivery: shippingDelivery('Cliente QA T-153') }, { 'idempotency-key': newKey() });
    expect(direct.status).toBe(CONFLICT);
    expect(direct.body.error?.code).toBe('birth_date_required');
    expect(await ordersOf(user)).toHaveLength(NONE);
    expect(lineOf(await cartApi(user), a.id)?.quantity).toBe(ONE);
  });

  test('línea agotada por el administrador: «Ir al pago» deshabilitado, /checkout redirige y un POST forzado no crea pedido; el stock se restaura', async ({ page, request }) => {
    const user = await newCustomer(world, 'soldout');
    const b = P('b');
    await seedCart(user, b.id);
    await setStock(world.admin, b.id, NONE);
    try {
      const cart = await cartApi(user);
      expect(cart.can_checkout).toBe(false);
      expect(lineOf(cart, b.id)?.status).toBe('out_of_stock');
      await asUser(page, user);
      await open(page, '/carrito');
      await expect(goToPay(page)).toHaveAttribute('aria-disabled', 'true');
      expect(await goToPay(page).getAttribute('href')).toBeNull();
      const redirected = await getRaw(request, '/checkout', user);
      expect(redirected.status()).toBe(SEE_OTHER);
      expect(redirected.headers().location).toBe('/carrito');
      const forced = await postForm(request, '/checkout', { user, form: checkoutForm() });
      expect(forced.headers().location ?? '').not.toContain('/checkout/confirmacion');
      expect(await ordersOf(user)).toHaveLength(NONE);
    } finally {
      await setStock(world.admin, b.id, STOCK_UNITS);
    }
    expect((await stockNow(world, b.id)).on_hand).toBe(STOCK_UNITS);
  });

  test('tres pedidos pendientes: el cuarto da too_many_pending_orders (UI y API), conserva lo escrito y no crea nada', async ({ page }) => {
    const user = await newCustomer(world, 'cap');
    const d = P('d');
    const pendings = await sequence([ONE, TWO, THREE], () => placeOrder(user, d.id, { pay: false }));
    await seedCart(user, d.id);
    await asUser(page, user);
    await open(page, '/checkout');
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    await confirmButton(page).click();
    await expect(page.getByRole('alert').filter({ hasText: MSG_PENDING })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver mis pedidos' })).toHaveAttribute('href', '/cuenta/pedidos?estado=por-pagar');
    expect(await cardValues(page)).toEqual(['', '', '']);
    const direct = await rawApi(user, 'POST', '/orders', { delivery: shippingDelivery('Cliente QA T-153') }, { 'idempotency-key': newKey() });
    expect(direct.status).toBe(CONFLICT);
    expect(direct.body.error?.code).toBe('too_many_pending_orders');
    expect(await ordersOf(user)).toHaveLength(THREE);
    expect(lineOf(await cartApi(user), d.id)?.quantity).toBe(ONE);
    await sequence(pendings, (o) => cancelPending(user, o));
  });

  test('los importes salen del servidor: un total o un precio en el pedido o en el pago se rechaza o se ignora, y el cobro es el del pedido', async ({}, info) => {
    const user = await newCustomer(world, 'price');
    const a = P('a');
    await seedCart(user, a.id);
    const expected = (await cartApi(user)).total.amount;
    const tampered = { delivery: shippingDelivery('Cliente QA T-153'), total: { amount: ONE, currency: 'PEN' }, price: ONE, items: [{ product_id: a.id, quantity: ONE, unit_price: ONE }], status: 'pagado', user_id: world.admin.id };
    const refused = await rawApi(user, 'POST', '/orders', tampered, { 'idempotency-key': newKey() });
    info.annotations.push({ type: 'importes', description: `POST /orders con total, precio, estado y user_id del cliente → ${refused.status}` });
    if (refused.status === CREATED) {
      // si el backend los ignora, el pedido debe nacer con el total del servidor, pendiente y del propio cliente
      const made = await orderFull(user, String(refused.body.id));
      expect((made as unknown as { total: { amount: number } }).total.amount, 'el pedido tomó el total del cliente').toBe(expected);
      expect(made.status).toBe('pendiente_pago');
      await cancelPending(user, refOf(made.id));
      await seedCart(user, a.id);
    } else {
      expect(refused.status).toBeGreaterThanOrEqual(BAD_REQUEST);
      expect(await ordersOf(user)).toHaveLength(NONE);
    }
    const order = await rawApi(user, 'POST', '/orders', { delivery: shippingDelivery('Cliente QA T-153') }, { 'idempotency-key': newKey() });
    expect(order.status).toBe(CREATED);
    expect((order.body.total as { amount: number }).amount).toBe(expected);
    const orderId = String(order.body.id);
    const paid = await rawApi(user, 'POST', `/payments/orders/${orderId}/attempts`, { card_last4: '4242', amount: { amount: ONE, currency: 'PEN' } }, { 'idempotency-key': newKey() });
    info.annotations.push({ type: 'importes', description: `POST pago con amount del cliente → ${paid.status}` });
    if (paid.status === CREATED) {
      const [attempt] = (await paymentsOf(user, refOf(orderId))).attempts;
      expect(attempt.amount.amount, 'el cobro no es el del pedido').toBe(expected);
    } else {
      expect(paid.status).toBeGreaterThanOrEqual(BAD_REQUEST);
      expect((await paymentsOf(user, refOf(orderId))).attempts).toHaveLength(NONE);
      await cancelPending(user, refOf(orderId));
    }
  });

  test('stock: dos clientes compran la última unidad a la vez; uno la consigue y el otro recibe el conflicto, sin sobreventa ni reservas de más', async () => {
    const [x, y] = [await newCustomer(world, 'race-x'), await newCustomer(world, 'race-y')];
    const d = P('d');
    await setStock(world.admin, d.id, ONE);
    try {
      await Promise.all([seedCart(x, d.id), seedCart(y, d.id)]);
      const results = await Promise.all([x, y].map((u) => rawApi(u, 'POST', '/orders', { delivery: shippingDelivery('Cliente QA T-153') }, { 'idempotency-key': newKey() })));
      const statuses = results.map((r) => r.status).sort();
      expect(statuses, 'una compra y un conflicto').toEqual([CREATED, CONFLICT]);
      const now = await stockNow(world, d.id);
      expect(now.reserved, 'se reservó más de lo que hay').toBeLessThanOrEqual(now.on_hand);
      expect(now.on_hand).toBe(ONE);
      await Promise.all([x, y].map((u) => cancelAllPending(u)));
      expect((await stockNow(world, d.id)).reserved).toBe(NONE);
    } finally {
      await setStock(world.admin, d.id, STOCK_UNITS);
    }
  });

  test('Origin ajeno, null o ausente → 403 y cuerpo JSON → 415 en las 6 rutas con POST, sin cambiar el carrito, el pedido, el stock ni la lista', async ({ request }) => {
    const user = await newCustomer(world, 'proto');
    const [a, b, c] = [P('a'), P('b'), P('c')];
    const pending = await placeOrder(user, c.id, { pay: false });
    await seedCart(user, a.id);
    await wishAdd(user, b.id);
    const routes: [string, Record<string, string>][] = [
      ['/carrito', { _action: 'qty', product_id: a.id, quantity: '3' }],
      ['/checkout', checkoutForm()],
      [`/checkout/pago/${pending.id}`, { _action: 'pay', pay_key: newKey(), card_last4: '4242' }],
      [`/cuenta/pedidos/${pending.id}`, { _action: 'cancel' }],
      ['/cuenta/lista-de-deseos', { _action: 'remove', product_id: b.id }],
      [fichaPath(a), { _action: 'cart-add', product_id: a.id }],
    ];
    const snapshot = async () => ({
      cart: (await cartApi(user)).items,
      wish: (await wishApi(user)).items.map((i) => i.product_id),
      orders: (await ordersOf(user)).map((o) => [o.id, o.status]),
      stock: await stockNow(world, c.id),
      attempts: (await paymentsOf(user, pending)).attempts.length,
    });
    const before = await snapshot();
    await sequence(routes, ([path, form]) =>
      sequence(FOREIGN_ORIGINS, async (origin) => {
        const res = await postForm(request, path, { user, form, origin });
        expect(res.status(), `${path} con Origin ${origin ?? '(ausente)'}`).toBe(FORBIDDEN);
        expect(await res.text()).not.toContain(a.name);
      }),
    );
    await sequence(routes, async ([path, form]) => {
      const json = await request.post(`${BASE}${path}`, { headers: { cookie: user.cookie, origin: BASE }, data: form, maxRedirects: 0, failOnStatusCode: false });
      expect(json.status(), `${path} JSON`).toBe(UNSUPPORTED);
      const text = await request.post(`${BASE}${path}`, { headers: { cookie: user.cookie, origin: BASE, 'content-type': 'text/plain' }, data: 'x=1', maxRedirects: 0, failOnStatusCode: false });
      expect(text.status(), `${path} texto`).toBe(UNSUPPORTED);
    });
    expect(await snapshot()).toEqual(before);
    await cancelPending(user, pending);
  });
});

// --- 6 · aislamiento entre clientes ------------------------------------------------------------------------------------------
async function twoCustomers(): Promise<{ alice: QaUser; bruno: QaUser; paidId: string; pendingId: string; paidNumber: string; payKey: string }> {
  const alice = await newCustomer(world, 'alice');
  const bruno = await newCustomer(world, 'bruno');
  const [a, c] = [P('a'), P('c')];
  // pedido pagado de Alicia con claves conocidas (para comprobar que no cruzan clientes)
  await seedCart(alice, a.id);
  const created = await rawApi(alice, 'POST', '/orders', { delivery: shippingDelivery(SOLE_RECIPIENT) }, { 'idempotency-key': newKey() });
  expect(created.status).toBe(CREATED);
  const paidId = String(created.body.id);
  const payKey = newKey();
  const paid = await rawApi(alice, 'POST', `/payments/orders/${paidId}/attempts`, { card_last4: '4242' }, { 'idempotency-key': payKey });
  expect(paid.status).toBe(CREATED);
  const pending = await placeOrder(alice, c.id, { pay: false, recipient: SOLE_RECIPIENT });
  await wishAdd(alice, P('b').id);
  await seedCart(alice, P('d').id);
  return { alice, bruno, paidId, pendingId: pending.id, paidNumber: String(created.body.number), payKey };
}

test.describe('6 · aislamiento entre clientes y sesión', () => {
  let w: Awaited<ReturnType<typeof twoCustomers>>;
  test.beforeAll(async ({}, info) => {
    if (info.project.name !== 'desktop') return;
    info.setTimeout(HOOK_TIMEOUT);
    w = await twoCustomers();
  });

  test('Bruno recibe el mismo 404 que un id inexistente en detalle, pago y confirmación de un pedido de Alicia, sin ningún dato suyo', async ({ request }) => {
    const paths = (id: string): string[] => [`/cuenta/pedidos/${id}`, `/checkout/pago/${id}`, `/checkout/confirmacion/${id}`];
    await sequence([w.paidId, w.pendingId], async (id) => {
      await sequence(paths(id), async (path) => {
        const foreign = await getRaw(request, path, w.bruno);
        const missing = await getRaw(request, path.replace(id, MISSING_ID), w.bruno);
        expect(foreign.status(), path).toBe(NOT_FOUND);
        expect(missing.status(), path).toBe(NOT_FOUND);
        const body = await foreign.text();
        [SOLE_RECIPIENT, w.paidNumber, 'Larco', '+51987654321', 'Tarjeta terminada', 'Pago verificado'].forEach((pii) => expect(body, `${pii} en ${path}`).not.toContain(pii));
        expect(body.replaceAll(id, 'ID')).toBe((await missing.text()).replaceAll(MISSING_ID, 'ID'));
        expect(foreign.headers()['cache-control']).toContain('no-store');
      });
    });
  });

  test('Bruno no puede pagar, cancelar ni recomprar el pedido de Alicia: 404 y nada cambia; su propio listado, carrito y lista no traen nada de ella', async ({ request }) => {
    const before = {
      alicePending: (await orderOf(w.alice, refOf(w.pendingId))).status,
      attempts: (await paymentsOf(w.alice, refOf(w.pendingId))).attempts.length,
      cart: (await cartApi(w.alice)).items.length,
    };
    const pay = await postForm(request, `/checkout/pago/${w.pendingId}`, { user: w.bruno, form: { _action: 'pay', pay_key: newKey(), card_last4: '4242' } });
    const cancel = await postForm(request, `/cuenta/pedidos/${w.pendingId}`, { user: w.bruno, form: { _action: 'cancel' } });
    const rebuy = await postForm(request, `/cuenta/pedidos/${w.paidId}`, { user: w.bruno, form: { _action: 'rebuy' } });
    expect([pay.status(), cancel.status(), rebuy.status()]).toEqual([NOT_FOUND, NOT_FOUND, NOT_FOUND]);
    expect((await orderOf(w.alice, refOf(w.pendingId))).status).toBe(before.alicePending);
    expect((await paymentsOf(w.alice, refOf(w.pendingId))).attempts).toHaveLength(before.attempts);
    expect((await cartApi(w.bruno)).items).toEqual([]);
    expect((await cartApi(w.alice)).items).toHaveLength(before.cart);
    // listado, carrito y lista de Bruno: vacíos de Alicia, aunque pida su id por la consulta
    const list = await (await getRaw(request, `/cuenta/pedidos?user_id=${w.alice.id}&customer_id=${w.alice.id}`, w.bruno)).text();
    [w.paidNumber, SOLE_RECIPIENT, w.alice.id].forEach((v) => expect(list, v).not.toContain(v));
    const cartHtml = await (await getRaw(request, `/carrito?user_id=${w.alice.id}`, w.bruno)).text();
    expect(cartHtml).toContain('Tu carrito está vacío');
    expect(cartHtml).not.toContain(P('d').name);
    const wishHtml = await (await getRaw(request, `/cuenta/lista-de-deseos?user_id=${w.alice.id}`, w.bruno)).text();
    expect(wishHtml).toContain('Aún no guardas relojes');
    expect(wishHtml).not.toContain(P('b').name);
    // quitar de SU lista el reloj que Alicia guardó no toca la de ella
    await postForm(request, '/cuenta/lista-de-deseos', { user: w.bruno, form: { _action: 'remove', product_id: P('b').id } });
    expect((await wishApi(w.alice)).items.map((i) => i.product_id)).toEqual([P('b').id]);
  });

  test('por el API del backend: Bruno recibe 404 en pedido, pagos y cancelación ajenos y 403 en las rutas de administración', async () => {
    const reads = [`/orders/${w.paidId}`, `/payments/orders/${w.paidId}/attempts`];
    await sequence(reads, async (path) => expect((await rawApi(w.bruno, 'GET', path)).status, path).toBe(NOT_FOUND));
    const attempt = await rawApi(w.bruno, 'POST', `/payments/orders/${w.pendingId}/attempts`, { card_last4: '4242' }, { 'idempotency-key': newKey() });
    expect(attempt.status).toBe(NOT_FOUND);
    expect((await rawApi(w.bruno, 'POST', `/orders/${w.pendingId}/cancel`, {})).status).toBe(NOT_FOUND);
    expect((await rawApi(w.bruno, 'GET', '/orders')).body.items).toEqual([]);
    await sequence([`/orders/admin/${w.paidId}`, '/orders/admin', '/inventory/admin/stock', '/catalog/admin/products'], async (path) => {
      const res = await rawApi(w.bruno, 'GET', path);
      expect(res.status, `cliente en ${path}`).toBe(FORBIDDEN);
      expect(JSON.stringify(res.body)).not.toContain(SOLE_RECIPIENT);
    });
    expect((await paymentsOf(w.alice, refOf(w.pendingId))).attempts).toHaveLength(NONE);
    expect((await orderOf(w.alice, refOf(w.pendingId))).status).toBe('pendiente_pago');
  });

  test('las claves de idempotencia no cruzan clientes: Bruno reutiliza la de pago y la de pedido de Alicia y obtiene lo suyo, no lo de ella', async ({}, info) => {
    const c = P('c');
    // pago: la clave con la que Alicia cobró su pedido, usada por Bruno en su propio pedido pendiente
    const own = await placeOrder(w.bruno, c.id, { pay: false });
    const reuse = await rawApi(w.bruno, 'POST', `/payments/orders/${own.id}/attempts`, { card_last4: '0002' }, { 'idempotency-key': w.payKey });
    info.annotations.push({ type: 'idempotencia', description: `pago de Bruno con la clave de Alicia → ${reuse.status}` });
    expect(reuse.status).toBeLessThan(SERVER_ERROR);
    expect(JSON.stringify(reuse.body)).not.toContain(w.paidId);
    const bobAttempts = (await paymentsOf(w.bruno, own)).attempts;
    // o es un intento nuevo de Bruno (rechazado con la tarjeta 0002) o el backend rechaza la clave; nunca el cobro aprobado de Alicia
    if (reuse.status === CREATED || reuse.status === OK) expect(bobAttempts.map((x) => x.status)).toEqual(['rejected']);
    else expect(bobAttempts).toHaveLength(NONE);
    expect((await orderOf(w.bruno, own)).status).toBe('pendiente_pago');
    expect((await paymentsOf(w.alice, refOf(w.paidId))).attempts).toHaveLength(ONE);
    await cancelPending(w.bruno, own);
    // pedido: misma `Idempotency-Key` que Alicia usó (otra que nadie conoce no cuenta): se crea el de Bruno
    await seedCart(w.bruno, P('d').id);
    const key = newKey();
    const first = await rawApi(w.bruno, 'POST', '/orders', { delivery: shippingDelivery('Cliente QA T-153') }, { 'idempotency-key': key });
    expect(first.status).toBe(CREATED);
    const second = await rawApi(w.alice, 'POST', '/orders', { delivery: shippingDelivery(SOLE_RECIPIENT) }, { 'idempotency-key': key });
    expect(String((second.body as { id?: string }).id ?? '')).not.toBe(String(first.body.id));
    expect((await orderFull(w.bruno, String(first.body.id))).id).toBe(String(first.body.id));
    expect((await rawApi(w.alice, 'GET', `/orders/${String(first.body.id)}`)).status).toBe(NOT_FOUND);
    // el pedido extra de Alicia (otra compra, no el de Bruno) y el de Bruno se cancelan; el pendiente de Alicia de la serie se conserva
    if (second.status === CREATED) await cancelPending(w.alice, refOf(String(second.body.id)));
    await cancelAllPending(w.bruno);
  });

  test('sin sesión: las 7 rutas protegidas dan 302 a /ingresar?next=… sin cuerpo y las 6 con POST redirigen; la ficha es pública (solo su acción pide ingresar)', async ({ request }) => {
    const gets = ['/carrito', '/checkout', `/checkout/pago/${w.pendingId}`, `/checkout/confirmacion/${w.paidId}`, '/cuenta/pedidos', `/cuenta/pedidos/${w.paidId}`, '/cuenta/lista-de-deseos'];
    await sequence(gets, async (path) => {
      const res = await getRaw(request, path);
      expect(res.status(), path).toBe(FOUND);
      expect(res.headers().location).toBe(`${LOGIN_PREFIX}${encodeURIComponent(path)}`);
      expect(res.headers()['cache-control']).toContain('no-store');
      expect(await res.text()).toBe('');
    });
    const posts: [string, Record<string, string>][] = [
      ['/carrito', { _action: 'remove', product_id: P('a').id }],
      ['/checkout', checkoutForm()],
      [`/checkout/pago/${w.pendingId}`, { _action: 'pay', pay_key: newKey(), card_last4: '4242' }],
      [`/cuenta/pedidos/${w.pendingId}`, { _action: 'cancel' }],
      ['/cuenta/lista-de-deseos', { _action: 'remove', product_id: P('b').id }],
      [fichaPath(P('a')), { _action: 'cart-add', product_id: P('a').id }],
    ];
    await sequence(posts, async ([path, form]) => {
      const res = await postForm(request, path, { form });
      expect([FOUND, SEE_OTHER], `POST ${path}`).toContain(res.status());
      expect(res.headers().location ?? '').toContain(LOGIN_PREFIX);
    });
    const ficha = await getRaw(request, fichaPath(P('a')));
    expect(ficha.status()).toBe(OK);
    expect(await ficha.text()).not.toContain(w.alice.id);
    expect((await orderOf(w.alice, refOf(w.pendingId))).status).toBe('pendiente_pago');
  });

  test('una cookie de sesión alterada o inventada no da acceso: 302 al ingreso y ningún dato', async ({ request }) => {
    const forged = `${w.alice.cookie.slice(NONE, -ONE)}${w.alice.cookie.endsWith('A') ? 'B' : 'A'}`;
    const junk = 'sb-127-auth-token=base64-eyJhbGciOiJIUzI1NiJ9.e30.x';
    await sequence([forged, junk], async (cookie) => {
      await sequence(['/carrito', '/cuenta/pedidos', `/cuenta/pedidos/${w.paidId}`, `/checkout/confirmacion/${w.paidId}`], async (path) => {
        const res = await request.get(`${BASE}${path}`, { headers: { cookie }, maxRedirects: 0, failOnStatusCode: false });
        expect(res.status(), `${path} con cookie alterada`).toBe(FOUND);
        expect(res.headers().location).toContain(LOGIN_PREFIX);
        expect(await res.text()).not.toContain(SOLE_RECIPIENT);
      });
    });
  });

  test('el navegador de Bruno no hereda nada de Alicia en la misma máquina: tras cambiar de cookies, su carrito y sus pedidos son los suyos', async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE });
    const page = await ctx.newPage();
    await asUser(page, w.alice);
    await open(page, '/cuenta/pedidos');
    await expect(main(page)).toContainText(w.paidNumber);
    await ctx.clearCookies();
    await asUser(page, w.bruno);
    await open(page, '/cuenta/pedidos');
    await expect(main(page)).not.toContainText(w.paidNumber);
    await open(page, '/carrito');
    await expect(page.getByText('Tu carrito está vacío')).toBeVisible();
    await ctx.close();
  });
});
