import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { api as adminApi } from './helpers/t147';
import { placeOrder, PickupUnavailable } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import {
  BAD_REQUEST, BASE, CONFLICT, DELIVERY, FIELD_ORDER, HOOK_TIMEOUT, NARROW, NONE, ONE, OK, SERVER_ERROR, TEST_TIMEOUT, TWO, WIDE, addToCart, amountIn, asUser, attemptsInDb, card, cardValues,
  cartApi, cents, confirmButton, createWorld, disposeWorld, expectClean, fichaPath, field, fillDelivery, goToPay, idFromUrl, line, lineOf, main, newCustomer, newKey, open, overflow, payButton,
  qtyGroup, rawApi, shownTotal, stockNow, tabTo, typeCard, wishAdd, wishApi, type World,
} from './helpers/purchase';
import { ordersOf, seedCart } from './helpers/t082';
import { CARDS, CVC, EXPIRY_DIGITS, FAILURE_TEXT, cancelPending, orderOf, paymentsOf } from './helpers/t098';
import { sequence } from './helpers/ui-a';

// T-153 · escenarios 1, 2, 3, 7 y 8: la compra del cliente de punta a punta como una persona (ficha → carrito → checkout → pago → confirmación → mis
// pedidos → detalle), el rechazo y la cancelación, el reintento de pago, la lista de deseos, y la accesibilidad con teclado. Contra el stack real
// (`scripts/review-up.sh`): backend :8000, Supabase local y Docker. Los relojes son propios de la suite (`QA-T147-*`, con stock); los DEMO no se tocan.
// Límite local conocido: el recojo en tienda responde 409 `pickup_unavailable` (`PICKUP_STORE_*` sin configurar), así que el escenario 2 se hace
// por envío y la prueba lo anota. Solo escritorio (escribe datos); 375 px se mide en la misma sesión con `setViewportSize`.
const MAX_REJECTED = 5;
const FIVE_REJECTIONS = Array.from({ length: MAX_REJECTED }, (_, i) => i);

let world: World;
const P = (tag: string) => world.products[tag];

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe pedidos reales: se ejecuta una vez (escritorio)'));

test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  world = await createWorld(['a', 'b', 'c', 'd', 'e', 'f']);
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop' || !world) return;
  info.setTimeout(HOOK_TIMEOUT);
  expectClean(await disposeWorld(world));
});

// Acepta "VAL-20261128-0001"; rechaza "PED-1". https://regex101.com/?regex=%5EVAL-&testString=VAL-20261128-0001
const ORDER_NUMBER = /^VAL-/;
// Acepta "Total pagado S/ 1,250.00" y devuelve "1,250.00"; rechaza "Total S/ 1,250". https://regex101.com/?regex=Total%20pagado%5Cs*S%5C%2F%5Cs*(%5B%5Cd%2C.%5D%2B)&testString=Total%20pagado%20S%2F%201%2C250.00
const PAID_TOTAL = /Total pagado\s*S\/\s*([\d,.]+)/;
const filterLink = (page: Page, name: string) => page.getByRole('navigation', { name: 'Filtrar pedidos por estado' }).getByRole('link', { name });

// --- 1 · compra aprobada --------------------------------------------------------------------------------------------------
test.describe('1 · compra aprobada', () => {
  test('ficha → carrito (+1, −1, desmarcar, marcar, quitar y volver a añadir) → checkout con 4242 → confirmación → mis pedidos → detalle', async ({ page }) => {
    const buyer = await newCustomer(world, 'buyer');
    const [a, b] = [P('a'), P('b')];
    const stockA = await stockNow(world, a.id);
    const stockB = await stockNow(world, b.id);
    const errors = collectConsoleErrors(page);
    await asUser(page, buyer);

    // ficha → «Añadir al carrito» → /carrito con el aviso de añadido
    await open(page, fichaPath(a));
    await addToCart(page).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${a.id}`);
    await expect(line(page, a)).toContainText(a.name);
    await open(page, fichaPath(b));
    await addToCart(page).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${b.id}`);
    await expect(line(page, b)).toContainText(b.name);

    // cantidad +1 y −1: el número en pantalla y el total son los del servidor
    await qtyGroup(page, a).getByRole('button', { name: 'Aumentar cantidad' }).click();
    await expect(qtyGroup(page, a).locator('output')).toHaveText(String(TWO));
    let server = await cartApi(buyer);
    expect(lineOf(server, a.id)?.quantity).toBe(TWO);
    await expect.poll(() => shownTotal(page)).toBeCloseTo(cents(server.total.amount), TWO);
    await qtyGroup(page, a).getByRole('button', { name: 'Disminuir cantidad' }).click();
    await expect(qtyGroup(page, a).locator('output')).toHaveText(String(ONE));
    server = await cartApi(buyer);
    expect(lineOf(server, a.id)?.quantity).toBe(ONE);
    const both = server.total.amount;

    // desmarcar y marcar viendo el total del servidor
    const box = line(page, b).getByRole('checkbox', { name: `Incluir ${b.name} en el pedido` });
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'false');
    server = await cartApi(buyer);
    expect(lineOf(server, b.id)?.selected).toBe(false);
    expect(server.total.amount).toBeLessThan(both);
    await expect.poll(() => shownTotal(page)).toBeCloseTo(cents(server.total.amount), TWO);
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'true');
    server = await cartApi(buyer);
    expect(server.total.amount).toBe(both);
    await expect.poll(() => shownTotal(page)).toBeCloseTo(cents(both), TWO);

    // quitar y volver a añadir
    await line(page, b).getByRole('button', { name: 'Quitar' }).click();
    await expect(line(page, b)).toHaveCount(NONE);
    expect(lineOf(await cartApi(buyer), b.id)).toBeUndefined();
    await open(page, fichaPath(b));
    await addToCart(page).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${b.id}`);
    expect(lineOf(await cartApi(buyer), b.id)?.quantity).toBe(ONE);

    // se compra solo A: B queda en el carrito sin marcar
    await line(page, b).getByRole('checkbox').click();
    await expect(line(page, b).getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    server = await cartApi(buyer);
    expect(server.can_checkout).toBe(true);
    await goToPay(page).click();
    await page.waitForURL(`${BASE}/checkout`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrega y pago');
    await fillDelivery(page);
    await typeCard(page, CARDS.approved);
    await confirmButton(page).click();
    await page.waitForURL(`${BASE}/checkout/confirmacion/**`);

    // confirmación
    const rows = await ordersOf(buyer);
    expect(rows).toHaveLength(ONE);
    const order = rows[NONE];
    expect(order.number).toMatch(ORDER_NUMBER);
    expect(idFromUrl(page.url())).toBe(order.id);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido confirmado');
    await expect(main(page)).toContainText(order.number);
    await expect(main(page)).toContainText('Tarjeta terminada en 4242');
    const view = await orderOf(buyer, { id: order.id, number: order.number, total: { amount: NONE, currency: 'PEN' }, method: 'shipping' });
    expect(view.status).toBe('pagado');
    expect(amountIn(await main(page).innerText().then((t) => PAID_TOTAL.exec(t)?.[ONE] ?? ''))).toBeCloseTo(cents(view.total.amount), TWO);

    // por API: stock −1 y reservas intactas; el carrito sin esa línea y con la otra sin marcar
    const afterA = await stockNow(world, a.id);
    expect(stockA.on_hand - afterA.on_hand).toBe(ONE);
    expect(afterA.reserved).toBe(stockA.reserved);
    expect(await stockNow(world, b.id)).toEqual(stockB);
    server = await cartApi(buyer);
    expect(lineOf(server, a.id)).toBeUndefined();
    expect(lineOf(server, b.id)?.selected).toBe(false);
    expect((await paymentsOf(buyer, { id: order.id, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' })).attempts).toHaveLength(ONE);

    // mis pedidos (filtro «En proceso») → detalle sin «Cancelar» y con progreso
    await open(page, '/cuenta/pedidos');
    await filterLink(page, 'En proceso').click();
    await expect(page).toHaveURL(`${BASE}/cuenta/pedidos?estado=en-proceso`);
    await expect(main(page)).toContainText(order.number);
    await page.getByRole('link', { name: 'Ver detalle' }).click();
    await expect(page).toHaveURL(`${BASE}/cuenta/pedidos/${order.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Pedido ${order.number}`);
    await expect(main(page)).toContainText('Pagado');
    await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(NONE);
    await expect(page.locator('[aria-current="step"]')).toContainText('Pagado');
    expect(errors).toEqual([]);
  });
});

// --- 2 · rechazo y cancelación --------------------------------------------------------------------------------------------
test.describe('2 · rechazo y cancelación', () => {
  test('0002 → pago con el mensaje y «Te quedan 4 intentos» → «Por pagar» con cuenta atrás → cancelar → reserva liberada → «Volver a comprar»', async ({ page }, info) => {
    const user = await newCustomer(world, 'reject');
    const c = P('c');
    // Límite local: el recojo no está configurado; se comprueba y se anota (el pedido de prueba se cancela si lo aceptara).
    try {
      const probe = await placeOrder(user, c.id, { method: 'pickup', pay: false });
      await cancelPending(user, probe);
      info.annotations.push({ type: 'recojo', description: 'La boutique de recojo está configurada; el escenario se hace igualmente por envío.' });
    } catch (err) {
      if (!(err instanceof PickupUnavailable)) throw err;
      info.annotations.push({ type: 'recojo', description: 'PICKUP_STORE_* sin configurar: 409 pickup_unavailable; el escenario 2 se hizo por envío a domicilio.' });
    }
    const before = await stockNow(world, c.id);
    await seedCart(user, c.id);
    await asUser(page, user);
    await open(page, '/carrito');
    await goToPay(page).click();
    await page.waitForURL(`${BASE}/checkout`);
    await fillDelivery(page);
    await typeCard(page, CARDS.declined);
    await confirmButton(page).click();
    await page.waitForURL(`${BASE}/checkout/pago/**motivo=card_declined`);
    const orderId = idFromUrl(page.url());
    await expect(main(page)).toContainText(FAILURE_TEXT.card_declined);
    await expect(main(page)).toContainText('Te quedan 4 intentos');
    expect(await cardValues(page)).toEqual(['', '', '']);
    const rows = await ordersOf(user);
    expect(rows).toHaveLength(ONE);
    expect(rows[NONE]).toMatchObject({ id: orderId, status: 'pendiente_pago' });
    expect((await stockNow(world, c.id)).reserved).toBe(before.reserved + ONE);

    // «Por pagar» lo muestra con cuenta atrás
    await open(page, '/cuenta/pedidos?estado=por-pagar');
    await expect(main(page)).toContainText(rows[NONE].number);
    await expect(page.locator('main time[data-countdown]')).toHaveCount(ONE);
    await expect(main(page).getByRole('link', { name: 'Pagar', exact: true })).toHaveAttribute('href', `/checkout/pago/${orderId}`);

    // detalle → «Cancelar pedido» → diálogo → Cancelado
    await page.getByRole('link', { name: 'Ver detalle' }).click();
    await expect(page).toHaveURL(`${BASE}/cuenta/pedidos/${orderId}`);
    await page.getByRole('button', { name: 'Cancelar pedido' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancelar pedido' }).click();
    await expect(page).toHaveURL(`${BASE}/cuenta/pedidos/${orderId}?cancelado=1`);
    await expect(main(page)).toContainText('Cancelado');
    expect((await orderOf(user, { id: orderId, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' })).status).toBe('cancelado');
    expect(await stockNow(world, c.id)).toEqual(before);

    // «Volver a comprar» deja el reloj en el carrito
    await page.getByRole('button', { name: 'Volver a comprar' }).click();
    await page.waitForURL(`${BASE}/carrito?recompra=**`);
    await expect(line(page, c)).toBeVisible();
    expect(lineOf(await cartApi(user), c.id)?.quantity).toBe(ONE);
  });
});

// --- 3 · reintento de pago ---------------------------------------------------------------------------------------------
test.describe('3 · reintento de pago', () => {
  test('9995, 0069 y 0119 muestran su texto y el pedido sigue pendiente; 4242 lo aprueba; con 5 rechazos desaparece el formulario (too_many_attempts)', async ({ page }) => {
    const user = await newCustomer(world, 'retry');
    const d = P('d');
    const pending = await placeOrder(user, d.id, { pay: false });
    const status = async (id: string): Promise<string> => (await orderOf(user, { id, number: '', total: { amount: NONE, currency: 'PEN' }, method: 'shipping' })).status;
    await asUser(page, user);
    await open(page, '/cuenta/pedidos?estado=por-pagar');
    await main(page).getByRole('link', { name: 'Pagar', exact: true }).click();
    await expect(page).toHaveURL(`${BASE}/checkout/pago/${pending.id}`);

    await sequence(
      [[CARDS.funds, 'insufficient_funds'], [CARDS.expired, 'expired_card'], [CARDS.gateway, 'gateway_unavailable']] as const,
      async ([pan, motivo]) => {
        await typeCard(page, pan);
        await Promise.all([page.waitForURL(`**/checkout/pago/**motivo=${motivo}`), payButton(page).click()]);
        await expect(main(page)).toContainText(FAILURE_TEXT[motivo]);
        expect(await status(pending.id)).toBe('pendiente_pago');
        expect(await cardValues(page)).toEqual(['', '', '']);
      },
    );
    // 0119 (pasarela caída) no cuenta como intento: 2 rechazos guardados
    expect((await paymentsOf(user, pending)).attempts).toHaveLength(TWO);

    await typeCard(page, CARDS.approved);
    await Promise.all([page.waitForURL(`${BASE}/checkout/confirmacion/${pending.id}`), payButton(page).click()]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido confirmado');
    expect(await status(pending.id)).toBe('pagado');
    expect(attemptsInDb(pending.id).map((a) => a.status).sort()).toEqual(['approved', 'rejected', 'rejected']);

    // cinco rechazos: sin formulario y el API responde too_many_attempts
    const capped = await placeOrder(user, d.id, { pay: false });
    await open(page, `/checkout/pago/${capped.id}`);
    await sequence(FIVE_REJECTIONS, async () => {
      await typeCard(page, CARDS.declined);
      // T-207: desde el segundo rechazo la URL ya coincide con `motivo=card_declined` y `waitForURL` resolvía al instante: la siguiente tarjeta se tecleaba en la página vieja
      // (se perdía al recargar) y solo se contaban 2 rechazos («Te quedan 3 intentos»). Se espera además a la carga del documento NUEVO.
      await Promise.all([page.waitForEvent('load'), page.waitForURL('**/checkout/pago/**motivo=card_declined'), payButton(page).click()]);
    });
    await expect(main(page)).toContainText('Alcanzaste el máximo de');
    await expect(card(page, 'number')).toHaveCount(NONE);
    await expect(payButton(page)).toHaveCount(NONE);
    await expect(page.getByRole('link', { name: 'Ver mi pedido' })).toHaveAttribute('href', `/cuenta/pedidos/${capped.id}`);
    const retry = await rawApi(user, 'POST', `/payments/orders/${capped.id}/attempts`, { card_last4: '4242' }, { 'idempotency-key': newKey() });
    expect(retry.status).toBe(CONFLICT);
    expect(retry.body.error?.code).toBe('too_many_attempts');
    expect((await paymentsOf(user, capped)).attempts).toHaveLength(MAX_REJECTED);
    expect(await status(capped.id)).toBe('pendiente_pago');
    // el pedido pendiente que queda se cancela para liberar su reserva
    await cancelPending(user, capped);
  });
});

// --- 7 · deseos ---------------------------------------------------------------------------------------------------------
test.describe('7 · lista de deseos', () => {
  test('sin sesión, el corazón de la ficha lleva a /ingresar?next=<ficha>', async ({ page }) => {
    const e = P('e');
    await open(page, fichaPath(e));
    await page.getByRole('button', { name: 'Guardar en lista de deseos', exact: true }).click();
    await expect(page).toHaveURL(`${BASE}/ingresar?next=${encodeURIComponent(fichaPath(e))}`);
  });

  test('guardar desde la ficha → lista → «Mover al carrito» → carrito y lista vacía; un reloj despublicado queda no disponible y no se puede comprar', async ({ page, request }) => {
    const user = await newCustomer(world, 'wish');
    const [e, f] = [P('e'), P('f')];
    await asUser(page, user);
    await open(page, fichaPath(e));
    const heart = page.getByRole('button', { name: 'Guardar en lista de deseos', exact: true });
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await heart.click();
    await page.waitForURL(`${BASE}${fichaPath(e)}?deseos=guardado`);
    await expect(page.getByRole('button', { name: 'Quitar de la lista de deseos', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect((await wishApi(user)).items.map((i) => i.product_id)).toEqual([e.id]);

    await open(page, '/cuenta/lista-de-deseos');
    const cardOf = (p: { name: string }) => page.locator('main ul > li').filter({ hasText: p.name });
    await expect(cardOf(e)).toBeVisible();
    await cardOf(e).getByRole('button', { name: 'Mover al carrito' }).click();
    await page.waitForURL(`${BASE}/carrito?agregado=${e.id}`);
    await expect(line(page, e)).toBeVisible();
    expect(lineOf(await cartApi(user), e.id)?.quantity).toBe(ONE);
    expect((await wishApi(user)).items).toEqual([]);
    await open(page, '/cuenta/lista-de-deseos');
    await expect(page.getByText('Aún no guardas relojes')).toBeVisible();

    // un administrador despublica un reloj guardado → unavailable, sin precio ni «Mover al carrito»
    await wishAdd(user, f.id);
    expect((await adminApi(world.admin, 'POST', `/catalog/admin/products/${f.id}/unpublish`)).status).toBe(OK);
    const list = await wishApi(user);
    expect(list.items.find((i) => i.product_id === f.id)?.status).toBe('unavailable');
    await open(page, '/cuenta/lista-de-deseos');
    await expect(cardOf(f)).toContainText('Ya no está disponible');
    await expect(cardOf(f)).not.toContainText('S/');
    await expect(cardOf(f).getByRole('button', { name: 'Mover al carrito' })).toHaveCount(NONE);
    // forzar la acción de mover al carrito o añadirlo por el API no lo deja en el carrito
    const moved = await request.post(`${BASE}/cuenta/lista-de-deseos`, { headers: { cookie: user.cookie, origin: BASE }, form: { _action: 'to-cart', product_id: f.id }, maxRedirects: 0, failOnStatusCode: false });
    expect(moved.status()).toBeLessThan(SERVER_ERROR);
    const direct = await rawApi(user, 'POST', '/cart/items', { product_id: f.id, quantity: ONE });
    expect(direct.status).toBeGreaterThanOrEqual(BAD_REQUEST);
    expect(lineOf(await cartApi(user), f.id)).toBeUndefined();
    // se vuelve a publicar: la lista lo muestra de nuevo disponible
    expect((await adminApi(world.admin, 'POST', `/catalog/admin/products/${f.id}/publish`)).status).toBe(OK);
    expect((await wishApi(user)).items.find((i) => i.product_id === f.id)?.status).toBe('available');
  });
});

// --- 8 · accesibilidad y responsive ---------------------------------------------------------------------------------------
test.describe('8 · accesibilidad y responsive', () => {
  test('axe sin infracciones y sin desplazamiento horizontal a 1280 y 375 en carrito, checkout, pago, confirmación, mis pedidos, detalle y lista de deseos', async ({ page }) => {
    const user = await newCustomer(world, 'a11y');
    const [a, b, c, d] = [P('a'), P('b'), P('c'), P('d')];
    const paid = await placeOrder(user, a.id);
    const pending = await placeOrder(user, b.id, { pay: false });
    await seedCart(user, c.id);
    await wishAdd(user, d.id);
    const errors = collectConsoleErrors(page);
    await asUser(page, user);
    const routes = ['/carrito', '/checkout', `/checkout/pago/${pending.id}`, `/checkout/confirmacion/${paid.id}`, '/cuenta/pedidos', `/cuenta/pedidos/${paid.id}`, '/cuenta/lista-de-deseos'];
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await sequence(routes, async (path) => {
        await open(page, path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        expect(await overflow(page), `desborda ${path} a ${size.width}`).toBeLessThanOrEqual(NONE);
        await expectNoA11yViolations(page);
      });
    });
    expect(errors).toEqual([]);
    await cancelPending(user, pending);
  });

  test('con solo el teclado se completa la compra: ficha → carrito → checkout → pago → confirmación', async ({ page }) => {
    const user = await newCustomer(world, 'keys');
    const f = P('f');
    expect((await adminApi(world.admin, 'POST', `/catalog/admin/products/${f.id}/publish`)).status).toBe(OK);
    await asUser(page, user);
    await open(page, fichaPath(f));
    await tabTo(page, addToCart(page));
    await page.keyboard.press('Enter');
    await page.waitForURL(`${BASE}/carrito?agregado=${f.id}`);
    await tabTo(page, goToPay(page));
    await page.keyboard.press('Enter');
    await page.waitForURL(`${BASE}/checkout`);
    // cada campo se alcanza con Tab y se escribe con el teclado (Ctrl+A por si el campo viene con un valor)
    await sequence(FIELD_ORDER, async (name) => {
      await tabTo(page, field(page, name));
      await page.keyboard.press('Control+A');
      await page.keyboard.type(DELIVERY[name]);
    });
    await sequence([['number', CARDS.approved.split(' ').join('')], ['expiry', EXPIRY_DIGITS()], ['cvc', CVC]] as const, async ([kind, text]) => {
      await tabTo(page, card(page, kind));
      await page.keyboard.type(text);
    });
    await tabTo(page, confirmButton(page));
    await page.keyboard.press('Enter');
    await page.waitForURL(`${BASE}/checkout/confirmacion/**`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido confirmado');
    const rows = await ordersOf(user);
    expect(rows).toHaveLength(ONE);
    expect(rows[NONE].status).toBe('pagado');
  });
});
