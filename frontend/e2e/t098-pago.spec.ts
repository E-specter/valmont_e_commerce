import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { makeAdult, placeOrder, purgeSuiteOrders, stockOf, suiteOrderCount, type OrderRef, type Stock } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';
import { sequence } from './helpers/ui-a';
import { CARDS, CVC, pickQuietProduct, EXPIRY_DIGITS, FAILURE_TEXT, PAN_DIGITS, attemptRowsJson, cancelPending, expireNow, expiryText, formKeys, hasPan, orderOf, paymentsOf, recordRequests, wireOf } from './helpers/t098';
import { holdStock } from './helpers/stock-lock';

// T-098 · pantalla de pago `/checkout/pago/[order_id]` de punta a punta con la pasarela simulada y pedidos reales sembrados por el API
// (cliente adulto, `placeOrder(…, {pay:false})`). Lo crítico (RT-C11, CA-PAYMENTS-17): el navegador solo envía `_action`, `pay_key` y
// `card_last4`; ni el número, ni el vencimiento, ni el CVC salen del navegador (se intercepta TODO el tráfico), ni llegan a consola,
// almacenamiento, URL o BD. Todo se borra al terminar y el stock vuelve a su valor inicial. Requiere `npm run db:start` y el backend en :8000.
// Solo escritorio (escribe datos); el ancho de 375 y 360 se mide en la misma sesión con `setViewportSize`.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const UNITS_NEEDED = 4; // 3 pagados + 1 pendiente a la vez
const OK = 200;
const FOUND = 302;
const SEE_OTHER = 303;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const UNSUPPORTED = 415;
const UNPROCESSABLE = 422;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const MAX_REJECTED = 5;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const MOBILE_W = 375;
const MOBILE_H = 812;
const SMALL_W = 360;
const SMALL_H = 740;
const WIDE = { width: DESKTOP_W, height: DESKTOP_H };
const NARROW = { width: MOBILE_W, height: MOBILE_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const TEN_DAYS = 10;
const HOURS = 24;
const SECONDS_PER_HOUR = 3600;
const MS = 1000;
const MINUTES_FAST = 5;
const MINUTE_S = 60;
const CLOCK_SKEW_MS = TEN_DAYS * HOURS * SECONDS_PER_HOUR * MS;
const FIVE_MINUTES_MS = MINUTES_FAST * MINUTE_S * MS;
const TO_PASS_MS = 5000;
const SERVER_TOLERANCE_S = 20;
const RANDOM_ID = '0a1b2c3d-0000-4000-8000-0000000000aa';
const MINUTE = MINUTE_S;
const FOREIGN_ORIGINS: (string | undefined)[] = ['https://evil.example', 'null', undefined];
const SEARCHABLE = 'Pagar S/';

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let other: QaUser;
let product: Stock;
let baseline: Stock;
const created: OrderRef[] = [];
let paidRef: OrderRef | undefined;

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
  admin = await createQaUser(env, 't098-admin', 'admin');
  customer = await createQaUser(env, 't098-cust', 'customer');
  other = await createQaUser(env, 't098-other', 'customer');
  await makeAdult(customer);
  await makeAdult(other);
  product = await pickQuietProduct(admin, UNITS_NEEDED);
  baseline = await stockOf(admin, product.product_id);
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

// El tope de 3 pedidos sin pagar por cliente (orders R9): cada prueba libera los suyos.
test.afterEach(async () => {
  await Promise.all(created.splice(NONE).map((o) => cancelPending(customer, o)));
});

// --- ayudantes --------------------------------------------------------------------------------------------------
const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
const pending = async (user: QaUser = customer): Promise<OrderRef> => {
  const o = await placeOrder(user, product.product_id, { pay: false });
  if (user === customer) created.push(o);
  return o;
};
const payUrl = (o: OrderRef): string => `${BASE}/checkout/pago/${o.id}`;
const confirmUrl = (o: OrderRef): string => `${BASE}/checkout/confirmacion/${o.id}`;
const card = (page: Page, kind: 'number' | 'expiry' | 'cvc') => page.locator(`input[data-card="${kind}"]`);
const payButton = (page: Page) => page.getByRole('button', { name: SEARCHABLE });
const payKey = (page: Page): Promise<string> => page.locator('input[name="pay_key"]').inputValue();
const main = (page: Page) => page.locator('main');
const open = async (page: Page, o: OrderRef, query = ''): Promise<void> => {
  const res = await page.goto(`${payUrl(o)}${query}`);
  expect(res?.status()).toBe(OK);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(o.number);
};
const typeCard = async (page: Page, pan: string, expiry = expiryText(), cvc = CVC): Promise<void> => {
  await card(page, 'number').pressSequentially(pan.split(' ').join(''));
  await card(page, 'expiry').pressSequentially(expiry.split('/').join(''));
  await card(page, 'cvc').pressSequentially(cvc);
};
const cardValues = (page: Page): Promise<string[]> => page.locator('input[data-card]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
const postsToPay = (page: Page, o: OrderRef): string[] => {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes(`/checkout/pago/${o.id}`)) seen.push(r.url());
  });
  return seen;
};
const sameStock = async (): Promise<{ on_hand: number; reserved: number }> => {
  const s = await stockOf(admin, product.product_id);
  return { on_hand: s.on_hand, reserved: s.reserved };
};
const noOverflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const post = (request: Page['request'], user: QaUser, o: OrderRef, form: Record<string, string>, opts: { origin?: string | null } = {}) =>
  request.post(payUrl(o), { headers: { cookie: user.cookie, ...(opts.origin === null ? {} : { origin: opts.origin ?? BASE }) }, form, maxRedirects: 0, failOnStatusCode: false });

// --- RT-C11: ningún dato de tarjeta sale del navegador ----------------------------------------------------------
test.describe('RT-C11 · pago aprobado con interceptación de todo el tráfico', () => {
  test('4242: el POST lleva solo _action, pay_key y card_last4; ni número, ni CVC, ni vencimiento en red, URL, cabeceras, consola ni almacenamiento', async ({ page }) => {
    const o = await pending();
    await asUser(page, customer);
    const traffic = recordRequests(page);
    const consoleAll: string[] = [];
    page.on('console', (m) => consoleAll.push(m.text()));
    const errors = collectConsoleErrors(page);
    await open(page, o);

    // los tres campos sin `name` y el JS los formatea
    await expect(page.locator('input[data-card]')).toHaveCount(THREE);
    expect(await page.locator('input[data-card]').evaluateAll((els) => els.map((e) => e.hasAttribute('name') || e.hasAttribute('form')))).toEqual([false, false, false]);
    await typeCard(page, CARDS.approved);
    await expect(card(page, 'number')).toHaveValue(CARDS.approved);
    await expect(card(page, 'expiry')).toHaveValue(expiryText());

    // antes de enviar: nada en almacenamiento, cookies legibles ni URL
    const before = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie, u: location.href }));
    [PAN_DIGITS, CVC, EXPIRY_DIGITS()].forEach((v) => expect(before, v).not.toContain(v));

    // en el instante del envío (un escuchador en `document`, que corre DESPUÉS del script de la tarjeta) los tres campos ya están vacíos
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
    await payButton(page).click();
    await page.waitForURL(confirmUrl(o));
    paidRef = o;
    expect(atSend?.values).toEqual(['', '', '']);
    expect(atSend?.last4).toBe('4242');

    await traffic.flush();
    const posts = traffic.all.filter((r) => r.method === 'POST');
    expect(posts.map((p) => p.url)).toEqual([payUrl(o)]);
    expect(formKeys(posts[NONE].post).sort()).toEqual(['_action', 'card_last4', 'pay_key']);
    expect(new URLSearchParams(posts[NONE].post ?? '').get('card_last4')).toBe('4242');
    expect(new URLSearchParams(posts[NONE].post ?? '').get('_action')).toBe('pay');
    traffic.all.forEach((r) => {
      const wire = wireOf(r);
      expect(hasPan(wire), `PAN en ${r.method} ${r.url}`).toBe(false);
      expect(wire.includes(`cvc=${CVC}`) || wire.includes(`cvv=${CVC}`), `CVC en ${r.url}`).toBe(false);
      expect(new URL(r.url).search.includes(EXPIRY_DIGITS()), `vencimiento en la URL ${r.url}`).toBe(false);
      [...new URLSearchParams(r.post ?? '').values(), ...new URL(r.url).searchParams.values()].forEach((v) => {
        expect([CVC, expiryText(), EXPIRY_DIGITS(), CARDS.approved, PAN_DIGITS]).not.toContain(v);
      });
    });

    // consola, almacenamiento y URL ya en la confirmación
    expect(consoleAll.join('\n')).not.toContain(PAN_DIGITS);
    [CVC, expiryText()].forEach((v) => expect(consoleAll.join('\n')).not.toContain(v));
    expect(errors).toEqual([]);
    const after = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie, u: location.href }));
    [PAN_DIGITS, CVC, EXPIRY_DIGITS(), '4242 4242'].forEach((v) => expect(after, v).not.toContain(v));
    expect(page.url()).toBe(confirmUrl(o));

    // el servidor: un intento aprobado con solo los 4 últimos dígitos, y nada más en la BD
    const pays = await paymentsOf(customer, o);
    expect(pays.attempts).toHaveLength(ONE);
    expect(pays.attempts[NONE]).toMatchObject({ status: 'approved', card_last4: '4242' });
    expect((await orderOf(customer, o)).status).toBe('pagado');
    const row = attemptRowsJson(o);
    [PAN_DIGITS, CVC, expiryText(), '4242 4242'].forEach((v) => expect(row, v).not.toContain(v));
  });
});

test.describe('RT-C11 · sin JavaScript no se paga y la página lo explica', () => {
  test('con JS desactivado: aviso visible, el POST no lleva los campos y responde 422 sin crear el cobro', async ({ browser }) => {
    const o = await pending();
    const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE });
    await ctx.addCookies(browserCookies(customer.cookies));
    const page = await ctx.newPage();
    const traffic = recordRequests(page);
    const res = await page.goto(payUrl(o));
    expect(res?.status()).toBe(OK);
    // Playwright ignora el texto dentro de <noscript> en `toContainText` del contenedor: se comprueba el propio aviso.
    await expect(page.locator('noscript p')).toBeVisible();
    await expect(page.locator('noscript p')).toHaveText('Escribe los datos de la tarjeta y activa JavaScript para pagar.');
    await card(page, 'number').fill(PAN_DIGITS);
    await card(page, 'expiry').fill(expiryText());
    await card(page, 'cvc').fill(CVC);
    const [reply] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), payButton(page).click()]);
    expect(reply.status()).toBe(UNPROCESSABLE);
    await traffic.flush();
    const sent = traffic.all.filter((r) => r.method === 'POST');
    expect(sent).toHaveLength(ONE);
    expect(formKeys(sent[NONE].post).sort()).toEqual(['_action', 'card_last4', 'pay_key']);
    expect(new URLSearchParams(sent[NONE].post ?? '').get('card_last4')).toBe('');
    expect(hasPan(wireOf(sent[NONE]))).toBe(false);
    expect(wireOf(sent[NONE]).includes(CVC)).toBe(false);
    await expect(page.locator('noscript p')).toBeVisible();
    await expect(page.locator('[role="alert"]:not([hidden])').filter({ hasText: 'activa JavaScript para pagar' }).first()).toBeVisible();
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
    expect((await orderOf(customer, o)).status).toBe('pendiente_pago');
    await ctx.close();
  });
});

test.describe('RT-C11 · el servidor de Astro rechaza lo que no espera', () => {
  test('POST hostil con card_number, cvv, vencimiento o archivo → 400 sin intento, sin reflejar el valor', async ({ request }) => {
    const o = await pending();
    const hostile: Record<string, string>[] = [
      { _action: 'pay', pay_key: randomUUID(), card_last4: '4242', card_number: PAN_DIGITS },
      { _action: 'pay', pay_key: randomUUID(), card_last4: '4242', cvv: CVC, card_exp: expiryText() },
      { _action: 'pay', card_number: PAN_DIGITS, cvc: CVC },
      { _action: 'pay', pay_key: randomUUID(), card_last4: '4242', user_id: other.id, amount: '1' },
    ];
    await Promise.all(hostile.map(async (form) => {
      const res = await post(request, customer, o, form);
      expect(res.status(), JSON.stringify(Object.keys(form))).toBe(BAD_REQUEST);
      const body = await res.text();
      [PAN_DIGITS, CVC, expiryText(), other.id].forEach((v) => expect(body.includes(v)).toBe(false));
    }));
    const file = await request.post(payUrl(o), { headers: { cookie: customer.cookie, origin: BASE }, multipart: { _action: 'pay', card_number: { name: 'tarjeta.txt', mimeType: 'text/plain', buffer: Buffer.from(PAN_DIGITS) } }, maxRedirects: 0, failOnStatusCode: false });
    expect(file.status()).toBe(BAD_REQUEST);
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
    expect((await orderOf(customer, o)).status).toBe('pendiente_pago');
  });

  test('card_last4 con 16 dígitos o texto → 422 y sin intento; nunca se reenvía al backend', async ({ request }) => {
    const o = await pending();
    await Promise.all([PAN_DIGITS, '424', 'abcd', ''].map(async (last4) => {
      const res = await post(request, customer, o, { _action: 'pay', pay_key: randomUUID(), card_last4: last4 });
      expect(res.status(), last4).toBe(UNPROCESSABLE);
      expect((await res.text()).includes(PAN_DIGITS)).toBe(false);
    }));
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
  });

  test('Origin ajeno, null o ausente → 403; cuerpo JSON → 415; sin cambios en el pedido', async ({ request }) => {
    const o = await pending();
    const form = { _action: 'pay', pay_key: randomUUID(), card_last4: '4242' };
    await Promise.all(FOREIGN_ORIGINS.map(async (origin) => {
      const res = await post(request, customer, o, form, { origin: origin ?? null });
      expect(res.status(), String(origin)).toBe(FORBIDDEN);
    }));
    const json = await request.post(payUrl(o), { headers: { cookie: customer.cookie, origin: BASE }, data: form, maxRedirects: 0, failOnStatusCode: false });
    expect(json.status()).toBe(UNSUPPORTED);
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
    expect((await orderOf(customer, o)).status).toBe('pendiente_pago');
  });

  test('sin sesión: GET 302 al ingreso con next y POST redirigido al ingreso, sin cobro', async ({ request }) => {
    const o = await pending();
    const get = await request.get(payUrl(o), { maxRedirects: 0, failOnStatusCode: false });
    expect(get.status()).toBe(FOUND);
    expect(get.headers().location).toBe(`/ingresar?next=${encodeURIComponent(`/checkout/pago/${o.id}`)}`);
    expect(get.headers()['cache-control']).toContain('no-store');
    expect(await get.text()).toBe('');
    const res = await request.post(payUrl(o), { headers: { origin: BASE }, form: { _action: 'pay', pay_key: randomUUID(), card_last4: '4242' }, maxRedirects: 0, failOnStatusCode: false });
    expect([FOUND, SEE_OTHER]).toContain(res.status());
    expect(res.headers().location).toContain('/ingresar');
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
  });

  test('un id que no es UUID → 404 sin llamar al backend; el POST directo igual', async ({ request }) => {
    const get = await request.get(`${BASE}/checkout/pago/no-es-un-uuid`, { headers: { cookie: customer.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(get.status()).toBe(NOT_FOUND);
    const res = await request.post(`${BASE}/checkout/pago/no-es-un-uuid`, { headers: { cookie: customer.cookie, origin: BASE }, form: { _action: 'pay', card_last4: '4242' }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(NOT_FOUND);
  });

  test('un POST válido responde 303 con no-store y Location solo con ?motivo', async ({ request }) => {
    const o = await pending();
    const res = await post(request, customer, o, { _action: 'pay', pay_key: randomUUID(), card_last4: '0002' });
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers()['cache-control']).toContain('no-store');
    expect(res.headers().location).toBe(`/checkout/pago/${o.id}?motivo=card_declined`);
    expect(await res.text()).toBe('');
  });
});

// --- resultados con la pasarela simulada --------------------------------------------------------------------------
test.describe('resultados de la pasarela simulada (0002, 9995, 0069, 0119, tope de 5)', () => {
  test('rechazos con mensaje traducido, intentos que bajan, clave NUEVA en cada reintento, 0119 reintentable y tope sin formulario', async ({ page, request }) => {
    const o = await pending();
    await asUser(page, customer);
    const traffic = recordRequests(page);
    await open(page, o);
    await expect(main(page)).toContainText('Te quedan 5 intentos');
    const keys: string[] = [await payKey(page)];
    const submitCard = async (pan: string): Promise<void> => {
      await typeCard(page, pan);
      // T-207: tras el primer rechazo la URL ya casa con `motivo=**`; sin esperar la carga del documento nuevo se leía la `pay_key` de la página anterior.
      await Promise.all([page.waitForEvent('load'), page.waitForURL('**/checkout/pago/**motivo=**'), payButton(page).click()]);
      if ((await page.locator('input[name="pay_key"]').count()) > NONE) keys.push(await payKey(page));
    };

    await submitCard(CARDS.declined);
    await expect(main(page)).toContainText(FAILURE_TEXT.card_declined);
    await expect(main(page)).toContainText('Te quedan 4 intentos');
    expect(await cardValues(page)).toEqual(['', '', '']);

    // atrás del navegador: los campos siguen vacíos, nunca reaparecen datos de tarjeta
    await page.goBack();
    expect(await cardValues(page)).toEqual(['', '', '']);
    await page.goForward();
    expect(await cardValues(page)).toEqual(['', '', '']);

    await submitCard(CARDS.funds);
    await expect(main(page)).toContainText(FAILURE_TEXT.insufficient_funds);
    await expect(main(page)).toContainText('Te quedan 3 intentos');
    await submitCard(CARDS.expired);
    await expect(main(page)).toContainText(FAILURE_TEXT.expired_card);
    await expect(main(page)).toContainText('Te quedan 2 intentos');

    // 0119: pasarela caída → aviso, sin intento registrado, y se puede reintentar
    await submitCard(CARDS.gateway);
    await expect(main(page)).toContainText(FAILURE_TEXT.gateway_unavailable);
    await expect(main(page)).toContainText('Te quedan 2 intentos');
    await expect(card(page, 'number')).toBeVisible();
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(THREE);

    // cada pantalla trajo una clave distinta
    expect(new Set(keys).size).toBe(keys.length);

    // los dos últimos rechazos: desaparece el formulario
    await submitCard(CARDS.declined);
    await expect(main(page)).toContainText('Te queda 1 intento');
    await submitCard(CARDS.declined);
    await expect(main(page)).toContainText('Alcanzaste el máximo de');
    await expect(card(page, 'number')).toHaveCount(NONE);
    await expect(payButton(page)).toHaveCount(NONE);
    await expect(page.getByRole('link', { name: 'Ver mi pedido' })).toHaveAttribute('href', `/cuenta/pedidos/${o.id}`);
    const pays = await paymentsOf(customer, o);
    expect(pays).toMatchObject({ can_pay: false, attempts_left: NONE });
    expect(pays.attempts.filter((a) => a.status === 'rejected')).toHaveLength(MAX_REJECTED);

    // con el tope alcanzado, un POST directo con la tarjeta buena no cobra ni crea intentos
    const res = await post(request, customer, o, { _action: 'pay', pay_key: randomUUID(), card_last4: '4242' });
    // 303 a la propia pantalla (409 too_many_attempts del backend) o la misma pantalla con el aviso (200): nunca un cobro
    expect([OK, SEE_OTHER]).toContain(res.status());
    if (res.status() === SEE_OTHER) expect(res.headers().location).toBe(`/checkout/pago/${o.id}`);
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(MAX_REJECTED);
    expect((await orderOf(customer, o)).status).toBe('pendiente_pago');

    // el tráfico completo de la sesión sigue limpio de tarjeta
    await traffic.flush();
    traffic.all.forEach((r) => expect(hasPan(wireOf(r)), `${r.method} ${r.url}`).toBe(false));
    traffic.all.filter((r) => r.method === 'POST').forEach((r) => expect(formKeys(r.post).sort()).toEqual(['_action', 'card_last4', 'pay_key']));
  });

  test('tras un rechazo se puede pagar con 4242 y se llega a la confirmación; el stock baja una vez', async ({ page }) => {
    const o = await pending();
    const stock0 = await sameStock();
    await asUser(page, customer);
    await open(page, o);
    await typeCard(page, CARDS.declined);
    await Promise.all([page.waitForURL('**/checkout/pago/**motivo=**'), payButton(page).click()]);
    await typeCard(page, CARDS.approved);
    await Promise.all([page.waitForURL(confirmUrl(o)), payButton(page).click()]);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido confirmado');
    const pays = await paymentsOf(customer, o);
    expect(pays.attempts.map((a) => a.status).sort()).toEqual(['approved', 'rejected']);
    const stock1 = await sameStock();
    expect(stock0.on_hand - stock1.on_hand).toBeLessThanOrEqual(ONE);
  });
});

test.describe('doble envío: un solo intento (idempotencia y guardia de envío)', () => {
  test('doble clic en «Pagar» envía un único POST y registra un único intento', async ({ page, context }) => {
    const o = await pending();
    await asUser(page, customer);
    const posts = postsToPay(page, o);
    await open(page, o);
    await typeCard(page, CARDS.declined);
    await Promise.all([page.waitForURL('**/checkout/pago/**motivo=**'), payButton(page).dblclick()]);
    expect(posts).toHaveLength(ONE);
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(ONE);

    // reintento con la MISMA clave (p. ej. tras un corte): el backend devuelve el mismo intento, no cobra de nuevo
    const form = { _action: 'pay', pay_key: randomUUID(), card_last4: '0002' };
    const first = await context.request.post(payUrl(o), { headers: { origin: BASE }, form, maxRedirects: 0, failOnStatusCode: false });
    const second = await context.request.post(payUrl(o), { headers: { origin: BASE }, form, maxRedirects: 0, failOnStatusCode: false });
    expect(first.status()).toBe(SEE_OTHER);
    expect(second.status()).toBe(SEE_OTHER);
    expect(second.headers().location).toBe(first.headers().location);
    const pays = await paymentsOf(customer, o);
    expect(pays.attempts).toHaveLength(TWO);
    expect(pays.attempts_left).toBe(THREE);
  });

  test('doble clic con la tarjeta aprobada: un POST, un intento aprobado y un solo descuento de stock', async ({ page }) => {
    const o = await pending();
    const before = await sameStock();
    await asUser(page, customer);
    const posts = postsToPay(page, o);
    await open(page, o);
    await typeCard(page, CARDS.approved);
    await Promise.all([page.waitForURL(confirmUrl(o)), payButton(page).dblclick()]);
    expect(posts).toHaveLength(ONE);
    const pays = await paymentsOf(customer, o);
    expect(pays.attempts).toHaveLength(ONE);
    const after = await sameStock();
    expect(before.on_hand - after.on_hand).toBeLessThanOrEqual(ONE);
  });
});

// --- estados del pedido -------------------------------------------------------------------------------------------
test.describe('pedido vencido, cancelado o ya pagado: estado correcto y sin cobro doble', () => {
  test('ya pagado: GET redirige a la confirmación y un POST no cobra dos veces ni toca el stock', async ({ page, request }) => {
    const o = paidRef ?? (await placeOrder(customer, product.product_id));
    const before = await sameStock();
    await asUser(page, customer);
    await page.goto(payUrl(o));
    expect(page.url()).toBe(confirmUrl(o));
    const res = await post(request, customer, o, { _action: 'pay', pay_key: randomUUID(), card_last4: '0002' });
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers().location).toBe(`/checkout/confirmacion/${o.id}`);
    const pays = await paymentsOf(customer, o);
    expect(pays.attempts).toHaveLength(ONE);
    expect(pays.attempts[NONE].status).toBe('approved');
    expect(await sameStock()).toEqual(before);
  });

  test('cancelado: aviso con enlaces, sin formulario; un POST no cobra', async ({ page, request }) => {
    const o = await pending();
    await cancelPending(customer, o);
    expect((await orderOf(customer, o)).status).toBe('cancelado');
    await asUser(page, customer);
    const res = await page.goto(payUrl(o));
    expect(res?.status()).toBe(OK);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido cancelado');
    await expect(card(page, 'number')).toHaveCount(NONE);
    await expect(page.getByRole('link', { name: 'Ver mi pedido' })).toHaveAttribute('href', `/cuenta/pedidos/${o.id}`);
    await expect(page.getByRole('link', { name: 'Seguir comprando' })).toHaveAttribute('href', '/relojes');
    const post1 = await post(request, customer, o, { _action: 'pay', pay_key: randomUUID(), card_last4: '4242' });
    expect([OK, SEE_OTHER]).toContain(post1.status());
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
    expect((await orderOf(customer, o)).status).toBe('cancelado');
  });

  test('vencido: título «Pedido vencido», sin formulario, sin cobro; la confirmación tampoco dice «confirmado»', async ({ page, request }) => {
    const o = await pending();
    await expireNow(customer, o);
    await asUser(page, customer);
    const res = await page.goto(payUrl(o));
    expect(res?.status()).toBe(OK);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido vencido');
    await expect(card(page, 'number')).toHaveCount(NONE);
    const post1 = await post(request, customer, o, { _action: 'pay', pay_key: randomUUID(), card_last4: '4242' });
    expect([OK, SEE_OTHER]).toContain(post1.status());
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
    expect((await orderOf(customer, o)).status).toBe('expirado');
    await page.goto(confirmUrl(o));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido vencido');
    expect(await page.content()).not.toContain('Pedido confirmado');
  });

  test('pendiente: la confirmación no dice «confirmado» y ofrece «Pagar»', async ({ page }) => {
    const o = await pending();
    await asUser(page, customer);
    await page.goto(confirmUrl(o));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedido pendiente de pago');
    expect(await page.content()).not.toContain('Pedido confirmado');
    await page.getByRole('link', { name: 'Pagar' }).click();
    await expect(page).toHaveURL(payUrl(o));
  });
});

// --- aislamiento entre clientes -----------------------------------------------------------------------------------
test.describe('un cliente solo accede a sus propios pedidos', () => {
  test('el pedido de otro cliente da el mismo 404 que uno inexistente (pago y confirmación), y no se puede pagar', async ({ page, request }) => {
    const o = await pending(customer);
    const strangerPay = await request.get(payUrl(o), { headers: { cookie: other.cookie }, maxRedirects: 0, failOnStatusCode: false });
    const unknownPay = await request.get(`${BASE}/checkout/pago/${RANDOM_ID}`, { headers: { cookie: other.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect([strangerPay.status(), unknownPay.status()]).toEqual([NOT_FOUND, NOT_FOUND]);
    const strangerBody = await strangerPay.text();
    expect(strangerBody).toBe(await unknownPay.text());
    expect(strangerBody).not.toContain(o.number);
    const strangerConf = await request.get(confirmUrl(o), { headers: { cookie: other.cookie }, maxRedirects: 0, failOnStatusCode: false });
    const unknownConf = await request.get(`${BASE}/checkout/confirmacion/${RANDOM_ID}`, { headers: { cookie: other.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect([strangerConf.status(), unknownConf.status()]).toEqual([NOT_FOUND, NOT_FOUND]);
    expect(await strangerConf.text()).toBe(await unknownConf.text());
    const attack = await post(request, other, o, { _action: 'pay', pay_key: randomUUID(), card_last4: '4242' });
    expect(attack.status()).toBe(NOT_FOUND);
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
    expect((await orderOf(customer, o)).status).toBe('pendiente_pago');
    await asUser(page, other);
    const res = await page.goto(payUrl(o));
    expect(res?.status()).toBe(NOT_FOUND);
    expect(await page.content()).not.toContain(o.number);
  });
});

// --- cuenta atrás con los segundos del servidor -------------------------------------------------------------------
test.describe('cuenta atrás', () => {
  test('parte de los segundos del servidor aunque el reloj del navegador esté 10 días adelantado, y avanza con el tiempo', async ({ page }) => {
    const o = await pending();
    const server = (await orderOf(customer, o)).expires_in_seconds ?? NONE;
    await asUser(page, customer);
    await page.addInitScript((skew) => {
      const real = Date.now.bind(Date);
      Date.now = () => real() + skew;
    }, CLOCK_SKEW_MS);
    await open(page, o);
    const time = page.locator('time[data-countdown]');
    const seconds = Number(await time.getAttribute('data-seconds'));
    expect(Math.abs(seconds - server)).toBeLessThanOrEqual(SERVER_TOLERANCE_S);
    await expect(time).toContainText('Vence en');
    const minutes = Math.ceil(seconds / MINUTE);
    await expect(time).toContainText(`${minutes} min`);
  });

  test('con el reloj rápido (5 minutos) el texto baja', async ({ page }) => {
    const o = await pending();
    await asUser(page, customer);
    await page.clock.install();
    await open(page, o);
    const time = page.locator('time[data-countdown]');
    const first = Number(((await time.textContent()) ?? '').split(' ').find((p) => Number(p) > NONE) ?? NONE);
    await page.clock.fastForward(FIVE_MINUTES_MS);
    await expect(async () => {
      const now = Number(((await time.textContent()) ?? '').split(' ').find((p) => Number(p) > NONE) ?? NONE);
      expect(now).toBeLessThan(first);
    }).toPass({ timeout: TO_PASS_MS });
  });
});

// --- maquetación y accesibilidad ----------------------------------------------------------------------------------
test.describe('maquetación y accesibilidad', () => {
  test('sin desplazamiento horizontal a 1280, 375 y 360 px; axe (WCAG 2.2 AA) sin violaciones a 1280 y 375, también con error en cada campo', async ({ page }) => {
    const o = await pending();
    await asUser(page, customer);
    await open(page, o);
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      await page.reload();
      expect(await noOverflow(page), `desborda a ${size.width}`).toBeLessThanOrEqual(NONE);
    });
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await page.reload();
      await expectNoA11yViolations(page);
      // con un error en cada campo (uno por envío, porque el script informa del primero)
      await card(page, 'number').fill('1');
      await payButton(page).click();
      await expect(page.getByRole('alert').filter({ hasText: 'número de tarjeta' })).toBeVisible();
      await expectNoA11yViolations(page);
      await card(page, 'number').fill(CARDS.approved);
      await card(page, 'expiry').fill('01/20');
      await payButton(page).click();
      await expectNoA11yViolations(page);
      await card(page, 'expiry').fill(expiryText());
      await card(page, 'cvc').fill('1');
      await payButton(page).click();
      await expectNoA11yViolations(page);
    });
  });

  test('axe y desborde con el aviso de rechazo, el tope de intentos y el pedido cancelado', async ({ page }) => {
    const o = await pending();
    await asUser(page, customer);
    await open(page, o, '?motivo=card_declined');
    await expect(page.getByRole('alert').filter({ hasText: FAILURE_TEXT.card_declined })).toBeVisible();
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      await page.reload();
      expect(await noOverflow(page)).toBeLessThanOrEqual(NONE);
      if (size !== SMALL) await expectNoA11yViolations(page);
    });
    await cancelPending(customer, o);
    await sequence([WIDE, NARROW], async (size) => {
      await page.setViewportSize(size);
      await page.goto(payUrl(o));
      await expectNoA11yViolations(page);
    });
  });

  test('la pantalla de tope de intentos cumple axe a 1280 y 375', async ({ page }) => {
    const o = await pending();
    await Promise.all([ONE, TWO, THREE, FOUR, FIVE].map(async (n) => {
      const res = await page.context().request.post(payUrl(o), { headers: { origin: BASE, cookie: customer.cookie }, form: { _action: 'pay', pay_key: randomUUID(), card_last4: '0002' }, maxRedirects: 0, failOnStatusCode: false });
      expect(res.status()).toBe(SEE_OTHER);
    }));
    await asUser(page, customer);
    await sequence([WIDE, NARROW, SMALL], async (size) => {
      await page.setViewportSize(size);
      await page.goto(payUrl(o));
      await expect(main(page)).toContainText('Alcanzaste el máximo de');
      expect(await noOverflow(page)).toBeLessThanOrEqual(NONE);
      if (size !== SMALL) await expectNoA11yViolations(page);
    });
  });
});

// Al final: si el script marca mal `aria-invalid` (hallazgo), el resto de la serie ya se ejecutó.
test.describe('validación en el navegador (nada se envía)', () => {
  test('Luhn inválido, vencimiento pasado y CVC de 2 dígitos: no hay POST, el campo se enfoca y el error es accesible', async ({ page }) => {
    const o = await pending();
    await asUser(page, customer);
    const posts = postsToPay(page, o);
    await open(page, o);

    await typeCard(page, '4242 4242 4242 4241');
    await payButton(page).click();
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-card'))).toBe('number');
    await expect(page.getByRole('alert').filter({ hasText: 'número de tarjeta' })).toBeVisible();
    expect(await card(page, 'number').getAttribute('aria-invalid')).toBe('true');
    await card(page, 'number').fill(CARDS.approved);

    await card(page, 'expiry').fill('01/20');
    await payButton(page).click();
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-card'))).toBe('expiry');
    expect(await card(page, 'expiry').getAttribute('aria-invalid')).toBe('true');
    await card(page, 'expiry').fill(expiryText());

    await card(page, 'cvc').fill('73');
    await payButton(page).click();
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-card'))).toBe('cvc');
    expect(await card(page, 'cvc').getAttribute('aria-invalid')).toBe('true');
    expect(posts).toHaveLength(NONE);
    expect((await paymentsOf(customer, o)).attempts).toHaveLength(NONE);
  });
});
