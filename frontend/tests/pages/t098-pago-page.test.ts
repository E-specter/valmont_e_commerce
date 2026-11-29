import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { countdownText } from '../../src/islands/countdown';
import { DEMO_CARDS, MSG_ACTION_INVALID, MSG_CARD_REQUIRED, MSG_REQUEST_REUSED, MSG_UNAVAILABLE, paymentFailureMessage } from '../../src/lib/purchase/messages';
import { attemptBody, orderPaymentsBody } from '../helpers/purchase-api';
import { inSequence } from '../helpers/t129';
import {
  API_BASE, BEARER, CVC_VALUE, KEY_A, KEY_B, LEAK, LONG_DIGITS, MAX_REJECTED, ORDER_ID, OTHER_ORDER_ID, PAN_DIGITS, ST, TOTAL,
  PAID_STATUSES, installPayBackend, json, money, orderLine, withoutPlaceholder, type Call, type Json,
} from '../helpers/t098';
import { cacheOk, confirmPath, detailPath, follow, hiddenValue, location, mainText, payPath, renderRoute, soles, supabaseMock, type Init } from '../helpers/t098-page';
import { flat } from '../helpers/t146';
import { text } from '../helpers/ui';
import { pageCalls } from '../helpers/t154';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-098 · ruta GET|POST /checkout/pago/[order_id] con la Container API y un backend de orders y payments simulado (payments SPEC §4 y §7).
// Cubre RT-C1…C6, C10 y C11: Origin, formulario, lista cerrada, PRG, errores traducidos, sin registro y sin datos de tarjeta en el servidor.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const LONG = 5000;
const SERVER_SECONDS = 1500;
const WEIRD_TOTAL = 123_456;
const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://localhost:4321.evil.example', 'http://127.0.0.1:4321', 'https://localhost:4321'];
const BAD_IDS = ['abc', '123', '..', '../../catalogo', `${ORDER_ID}x`, `x${ORDER_ID}`, `${ORDER_ID}/x`, ORDER_ID.slice(NONE, -ONE), ORDER_ID.replaceAll('-', ''), '%00', '<script>', 'null', 'undefined'];
const MOTIVOS = ['card_declined', 'insufficient_funds', 'expired_card', 'order_expired', 'gateway_unavailable'];
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const LEAK_WORDS = [LEAK, 'fetch failed', 'TypeError', 'ECONNREFUSED', 'api.test', '.ts:', BEARER];
// Claves que un cliente hostil podría añadir al formulario: ninguna debe llegar a la API ni reflejarse (RT-C3, RT-C11).
const EXTRA_KEYS = ['card_number', 'cvv', 'cvc', 'card_exp', 'expiry', 'holder', 'user_id', 'customer_id', 'amount', 'total', 'order_id', 'status', 'card_token'];
const GOOD = { _action: 'pay', pay_key: KEY_A, card_last4: '4242' };
const NOTHING = 0;
const SHIPPING_FEE = 2000;

let sb: ReturnType<typeof supabaseMock>;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  sb = supabaseMock();
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  // RT-C10/C11: ni el render ni el POST escriben nada en la consola.
  consoleSpies.forEach((s) => expect(s.mock.calls, 'console').toEqual([]));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const get = (init: Init = {}, id = ORDER_ID) => renderRoute('pago', sb, id, init);
const post = (fields: Record<string, string> = GOOD, init: Init = {}, id = ORDER_ID) => renderRoute('pago', sb, id, { method: 'POST', fields, ...init });
const rejection = (last4: string, code: string, n: number): Json =>
  attemptBody({ id: `b0000000-0000-4000-8000-00000000000${n}`, status: 'rejected', failure_code: code, card_last4: last4, order_id: ORDER_ID });
const rejected = (n: number): Json[] => Array.from({ length: n }, (_v, i) => rejection('0002', 'card_declined', i + ONE));
const noLeak = (html: string): string[] => LEAK_WORDS.filter((w) => html.includes(w));
const form = (doc: Document): Element | null => doc.querySelector('form[data-card-form]');
const payButton = (doc: Document): Element | null => form(doc)?.querySelector('button[type="submit"]') ?? null;
const isUuid = (v: string): boolean => v.length === TWO * TWO * TWO * TWO * TWO + FOUR && v.split('-').length === FOUR + ONE;
const beyondMeUrls = (calls: Call[]): string[] => pageCalls(calls).filter((c) => !c.url.endsWith('/identity/me')).map((c) => `${c.method} ${c.url}`);

describe('GET · pedido pendiente de pago', () => {
  test('200: h1 con el número, paso 2 del Stepper, un solo h1, noindex y no-store', async () => {
    installPayBackend({ attempts: rejected(ONE) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Pagar pedido VAL-000123');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(cacheOk(res)).toBe(true);
    const step = doc.querySelector('nav[aria-label="Progreso de la compra"] [aria-current="step"]');
    expect(flat(text(step))).toContain('Entrega y pago');
  });

  test('formulario POST con los tres campos de tarjeta sin `name`, `card_last4` vacío, _action=pay y pay_key UUID', async () => {
    installPayBackend();
    const { doc } = await get();
    const f = form(doc)!;
    expect(f.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(f.querySelectorAll('input[data-card]')).toHaveLength(THREE);
    f.querySelectorAll('input[data-card]').forEach((i) => expect(i.hasAttribute('name') || i.hasAttribute('form')).toBe(false));
    expect(hiddenValue(doc, 'card_last4')).toBe('');
    expect(hiddenValue(doc, '_action')).toBe('pay');
    expect(isUuid(hiddenValue(doc, 'pay_key'))).toBe(true);
    // lo único con `name` dentro del formulario son los tres ocultos
    expect([...f.querySelectorAll('[name]')].map((e) => e.getAttribute('name')).sort()).toEqual(['_action', 'card_last4', 'pay_key']);
  });

  test('cada render genera una pay_key nueva (nunca la de otra visita)', async () => {
    installPayBackend();
    const first = hiddenValue((await get()).doc, 'pay_key');
    const second = hiddenValue((await get()).doc, 'pay_key');
    expect(first).not.toBe(second);
  });

  test('«Pagar S/ …» con el total del servidor tal cual (ningún cálculo) y un formulario con form-busy', async () => {
    installPayBackend({ order: { total: money(WEIRD_TOTAL), subtotal: money(TOTAL), shipping: money(NONE) } });
    const { doc } = await get();
    expect(flat(text(payButton(doc)))).toContain(`Pagar ${soles(WEIRD_TOTAL)}`);
    expect(mainText(doc)).toContain(soles(WEIRD_TOTAL));
    expect(mainText(doc)).toContain(soles(TOTAL));
    expect(mainText(doc)).toContain('IGV incluido');
    expect(form(doc)?.hasAttribute('data-busy-on-submit')).toBe(true);
  });

  test('líneas del pedido: nombre, cantidad y total de línea del servidor', async () => {
    installPayBackend({ order: { lines: [orderLine({ name: 'Aurelia Perpetual', quantity: THREE, line_total: money(TWO * TOTAL) }), orderLine({ name: 'Boreal', sku: 'VAL-2' })] } });
    const t = mainText((await get()).doc);
    ['Aurelia Perpetual', 'Boreal', soles(TWO * TOTAL)].forEach((part) => expect(t, part).toContain(part));
  });

  test('«Te quedan N intentos» sale de attempts_left del servidor', async () => {
    await inSequence([[NONE, FIVE], [ONE, FOUR], [TWO, THREE], [THREE, TWO]], async ([n, left]) => {
      installPayBackend({ attempts: rejected(n) });
      expect(mainText((await get()).doc), `${n} rechazos`).toContain(`Te quedan ${left} intentos`);
      vi.unstubAllGlobals();
    });
  });

  test('cuenta atrás: data-seconds son los segundos del servidor, no la hora del cliente (aunque expires_at diga otra cosa)', async () => {
    installPayBackend({ order: { expires_in_seconds: SERVER_SECONDS, expires_at: '2020-01-01T00:00:00Z' } });
    const time = (await get()).doc.querySelector('time[data-countdown]')!;
    expect(time.getAttribute('data-seconds')).toBe(String(SERVER_SECONDS));
    expect(flat(text(time)).length).toBeGreaterThan(NONE);
    expect(['Venció', countdownText(NONE)].includes(flat(text(time)))).toBe(false);
  });

  test('sin expires_in_seconds (null) no hay NaN, undefined ni null en la pantalla', async () => {
    installPayBackend({ order: { expires_in_seconds: null } });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    ['NaN', 'undefined', 'null'].forEach((bad) => expect(mainText(doc)).not.toContain(bad));
  });

  test('aviso de demostración con las tarjetas de prueba', async () => {
    installPayBackend();
    const t = mainText((await get()).doc);
    expect(t).toContain('Pago de demostración');
    DEMO_CARDS.forEach((c) => expect(t).toContain(c.last4));
  });

  test('solo llama a GET pedido y GET intentos, con el Bearer de la sesión; el id sale de la ruta y nunca hay user_id', async () => {
    const be = installPayBackend();
    await get({ query: `?user_id=${OTHER_ORDER_ID}&customer_id=${OTHER_ORDER_ID}&order_id=${OTHER_ORDER_ID}&card_number=${PAN_DIGITS}&cvv=${CVC_VALUE}` });
    expect(beyondMeUrls(be.calls).sort()).toEqual([`GET ${API_BASE}/orders/${ORDER_ID}`, `GET ${API_BASE}/payments/orders/${ORDER_ID}/attempts`].sort());
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.calls.map((c) => c.url).join(' ')).not.toContain(OTHER_ORDER_ID);
    expect(be.calls.map((c) => c.url).join(' ')).not.toContain(PAN_DIGITS);
  });

  test('ningún número de tarjeta (13 o más dígitos) en el HTML, ni siquiera con datos en la URL', async () => {
    installPayBackend();
    const { html } = await get({ query: `?card_number=${PAN_DIGITS}&cvv=${CVC_VALUE}&card_last4=4242&expiry=12/30` });
    expect(withoutPlaceholder(html).match(LONG_DIGITS)?.[0] ?? 'ok').toBe('ok');
    expect(html).not.toContain(CVC_VALUE);
    expect(html).not.toContain('12/30');
  });

  // T-207: `pay_key` sale de crypto.randomUUID(); un UUID que empieza por 12 dígitos y un `4` parecía una tarjeta (flakiness ~0,4 %). Aquí se fuerza ese caso.
  test('un id al azar formado solo por dígitos al comienzo no se confunde con un número de tarjeta', async () => {
    const digitsUuid = '12345678-1234-4123-8123-123456789012';
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(digitsUuid as `${string}-${string}-${string}-${string}-${string}`);
    installPayBackend();
    const { html } = await get();
    expect(html).toContain(digitsUuid);
    expect(html.match(LONG_DIGITS)?.[0]).toBeDefined(); // sin quitar ids, el detector se equivoca: es la causa de la intermitencia
    expect(withoutPlaceholder(html).match(LONG_DIGITS)?.[0] ?? 'ok').toBe('ok');
  });

  test('datos hostiles del pedido (nombre de línea) salen como texto', async () => {
    installPayBackend({ order: { lines: [orderLine({ name: HOSTILE })] } });
    const { doc } = await get();
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(mainText(doc)).toContain(HOSTILE);
  });
});

describe('GET · ?motivo= (lista blanca)', () => {
  test.each(MOTIVOS)('«%s» abre una alerta con el texto traducido y sin el mensaje del servidor', async (motivo) => {
    installPayBackend({ attempts: rejected(ONE) });
    const { doc, html } = await get({ query: `?motivo=${motivo}` });
    expect(flat(text(doc.querySelector('main [role="alert"]')))).toContain(paymentFailureMessage(motivo));
    expect(noLeak(html)).toEqual([]);
    expect(form(doc)).not.toBeNull();
  });

  test('un motivo desconocido, hostil, vacío, repetido o larguísimo no se refleja y no abre ninguna alerta de pago', async () => {
    await inSequence(['hack', HOSTILE, '', 'card_declined%20', 'CARD_DECLINED', 'x'.repeat(LONG), '__proto__', 'constructor', 'toString'], async (motivo) => {
      installPayBackend({ attempts: rejected(ONE) });
      const { res, doc, html } = await get({ query: `?motivo=${encodeURIComponent(motivo)}` });
      expect(res.status, motivo.slice(NONE, FOUR * FOUR)).toBe(ST.OK);
      if (motivo.length > NONE) expect(html.includes(motivo), `reflejado: ${motivo.slice(NONE, FOUR * FOUR)}`).toBe(false);
      expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
      MOTIVOS.forEach((m) => expect(mainText(doc)).not.toContain(paymentFailureMessage(m)));
      vi.unstubAllGlobals();
    });
  });

  test('motivo repetido: se usa uno solo y nunca ambos', async () => {
    installPayBackend({ attempts: rejected(ONE) });
    const t = mainText((await get({ query: '?motivo=card_declined&motivo=expired_card' })).doc);
    const shown = MOTIVOS.filter((m) => t.includes(paymentFailureMessage(m)));
    expect(shown.length).toBeLessThanOrEqual(ONE);
  });
});

describe('GET · otros estados del pedido', () => {
  test.each(PAID_STATUSES)('«%s» → 303 a la confirmación, no-store y sin formulario', async (status) => {
    installPayBackend({ order: { status, expires_in_seconds: null } });
    const { res, html } = await get();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).pathname).toBe(confirmPath());
    expect(cacheOk(res)).toBe(true);
    expect(html).not.toContain('data-card');
  });

  test.each([['cancelado', 'Pedido cancelado'], ['expirado', 'Pedido vencido']])('«%s» → aviso con enlaces al detalle y a /relojes, sin formulario de tarjeta', async (status) => {
    installPayBackend({ order: { status, expires_in_seconds: null } });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(form(doc)).toBeNull();
    expect(doc.querySelector('input[data-card]')).toBeNull();
    expect([...doc.querySelectorAll('main a')].map((a) => a.getAttribute('href'))).toEqual(expect.arrayContaining([detailPath(), '/relojes']));
    expect(mainText(doc)).not.toContain('Pagar S/');
  });

  test('5 rechazos (can_pay false, attempts_left 0): aviso de tope, sin formulario ni «Pagar», con enlace al detalle', async () => {
    installPayBackend({ attempts: rejected(MAX_REJECTED) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelector('input[data-card]')).toBeNull();
    expect(doc.querySelector('main button[type="submit"]')).toBeNull();
    expect(mainText(doc)).toContain('Alcanzaste el máximo de');
    ['undefined', 'NaN'].forEach((bad) => expect(mainText(doc)).not.toContain(bad));
    expect([...doc.querySelectorAll('main a')].map((a) => a.getAttribute('href'))).toContain(detailPath());
  });

  test('can_pay false con intentos restantes (vencimiento justo ahora): tampoco hay formulario', async () => {
    installPayBackend({ order: { expires_in_seconds: NONE } });
    const be = installPayBackend({ order: { expires_in_seconds: NONE } });
    be.fetchMock.mockImplementationOnce(async () => json(be.state.order));
    be.fetchMock.mockImplementationOnce(async () => json(orderPaymentsBody({ can_pay: false, attempts_left: THREE, attempts: [] })));
    const { doc } = await get();
    expect(doc.querySelector('input[data-card]')).toBeNull();
  });
});

describe('GET · no encontrado y entradas hostiles', () => {
  test('404 del backend (ajeno o inexistente) → /404 idéntico al de un id inventado, sin filtrar nada', async () => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') || c.url.includes('/payments/') ? json({ error: { code: 'not_found', message: LEAK, details: null } }, ST.NOT_FOUND) : undefined) });
    const gone = await get();
    vi.unstubAllGlobals();
    const be2 = installPayBackend();
    const unknown = await get({}, OTHER_ORDER_ID);
    expect(gone.res.status).toBe(ST.NOT_FOUND);
    expect(unknown.res.status).toBe(ST.NOT_FOUND);
    expect(be2.calls.length).toBeGreaterThan(NONE);
    expect(flat(text(gone.doc.querySelector('h1')))).toBe(flat(text(unknown.doc.querySelector('h1'))));
    expect(gone.html).not.toContain('VAL-000123');
    expect(noLeak(gone.html)).toEqual([]);
  });

  test.each(BAD_IDS)('id no UUID «%s» → 404 sin llamar a la API', async (id) => {
    const be = installPayBackend();
    const { res } = await get({}, id);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.beyondMe()).toHaveLength(NOTHING);
    const be2 = installPayBackend();
    expect((await post(GOOD, {}, id)).res.status).toBe(ST.NOT_FOUND);
    expect(be2.beyondMe()).toHaveLength(NOTHING);
  });

  test('sin sesión: GET 302 al ingreso con next, POST 303 al ingreso, no-store y sin llamar a la API', async () => {
    const be = installPayBackend();
    const g = await get({ session: null });
    expect(g.res.status).toBe(ST.FOUND);
    expect(location(g.res).pathname).toBe('/ingresar');
    expect(location(g.res).searchParams.get('next')).toBe(payPath());
    expect(cacheOk(g.res)).toBe(true);
    const p = await post(GOOD, { session: null });
    expect([ST.FOUND, ST.SEE_OTHER]).toContain(p.res.status);
    expect(location(p.res).pathname).toBe('/ingresar');
    expect(be.beyondMe()).toHaveLength(NOTHING);
    expect(be.payPosts()).toHaveLength(NOTHING);
  });
});

describe('GET · errores del backend', () => {
  test.each([['401 en el pedido', '/orders/'], ['401 en los intentos', '/payments/']])('%s → cierra la sesión local y 302 al ingreso', async (_n, part) => {
    installPayBackend({ override: (c) => (c.url.includes(part) ? json({ error: { code: 'unauthenticated', message: LEAK, details: null } }, ST.UNAUTHORIZED) : undefined) });
    const { res } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(location(res).pathname).toBe('/ingresar');
    expect(cacheOk(res)).toBe(true);
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([[ST.SERVER], [ST.BAD_GATEWAY], [ST.UNAVAILABLE], [ST.GATEWAY_TIMEOUT]])('%i del pedido → 503 con aviso y «Reintentar», sin formulario ni detalles internos', async (status) => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') ? json({ error: { code: 'internal_error', message: LEAK, details: null } }, status) : undefined) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(mainText(doc)).toContain('Reintentar');
    expect(doc.querySelector('input[data-card]')).toBeNull();
    expect(noLeak(html)).toEqual([]);
    expect(cacheOk(res)).toBe(true);
  });

  test('fallo de GET intentos con el pedido bien → 503 (la pantalla no inventa attempts_left)', async () => {
    installPayBackend({ override: (c) => (c.url.includes('/payments/') ? json({ error: { code: 'internal_error', message: LEAK, details: null } }, ST.UNAVAILABLE) : undefined) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(doc.querySelector('input[data-card]')).toBeNull();
  });

  test('red caída (fetch lanza) → 503, sin trazas', async () => {
    installPayBackend({ override: () => { throw new TypeError('fetch failed'); } });
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(noLeak(html)).toEqual([]);
  });

  test('forma inesperada (invalid_response) del pedido o de los intentos → 503, nunca 500', async () => {
    await inSequence([['/orders/', {}], ['/orders/', { status: 'raro' }], ['/payments/', { attempts: 'x' }], ['/payments/', null], ['/orders/', []]] as [string, unknown][], async ([part, body]) => {
      installPayBackend({ override: (c) => (c.url.includes(part) && c.method === 'GET' ? json(body) : undefined) });
      const { res, html } = await get();
      expect(res.status, `${part} ${JSON.stringify(body)}`).toBe(ST.UNAVAILABLE);
      expect(noLeak(html)).toEqual([]);
      vi.unstubAllGlobals();
    });
  });
});

describe('POST · protocolo (RT-C1…C4)', () => {
  test.each(FOREIGN_ORIGINS)('Origin «%s» → 403 sin llamar a la API', async (origin) => {
    const be = installPayBackend();
    const { res, html } = await post(GOOD, { origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.beyondMe()).toHaveLength(NOTHING);
    expect(html.includes(KEY_A)).toBe(false);
  });

  test('Origin ausente → 403 sin llamar a la API', async () => {
    const be = installPayBackend();
    expect((await post(GOOD, { origin: null })).res.status).toBe(ST.FORBIDDEN);
    expect(be.beyondMe()).toHaveLength(NOTHING);
  });

  test('Origin ajeno con cuerpo JSON → 403 (el Origin se comprueba antes que el tipo)', async () => {
    installPayBackend();
    expect((await post(GOOD, { origin: 'https://evil.example', body: JSON.stringify(GOOD), contentType: 'application/json' })).res.status).toBe(ST.FORBIDDEN);
  });

  test.each([['application/json', JSON.stringify(GOOD)], ['text/plain', 'card_last4=4242'], ['application/octet-stream', 'x'], ['multipart/form-data; boundary=zz', 'roto']])('cuerpo «%s» que no es un formulario → 415 sin llamar a pagar', async (contentType, body) => {
    const be = installPayBackend();
    const { res } = await post(GOOD, { body, contentType });
    expect(res.status).toBe(ST.UNSUPPORTED);
    expect(be.payPosts()).toHaveLength(NOTHING);
  });

  test.each(EXTRA_KEYS)('clave extra «%s» → 400, la API no se llama y el valor no se refleja', async (key) => {
    const be = installPayBackend();
    const known: Record<string, string> = { card_number: PAN_DIGITS, cvv: CVC_VALUE, cvc: CVC_VALUE };
    const value = known[key] ?? `valor-${key}-zz9`;
    const { res, html } = await post({ ...GOOD, [key]: value });
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.beyondMe(), 'llamó a la API').toHaveLength(NOTHING);
    expect(html.includes(value)).toBe(false);
    expect(JSON.stringify(be.calls)).not.toContain(value);
  });

  test('con extras y SIN card_last4 también es 400; con solo extras de tarjeta, igual', async () => {
    const be = installPayBackend();
    expect((await post({ _action: 'pay', pay_key: KEY_A, card_number: PAN_DIGITS, cvv: CVC_VALUE, card_exp: '12/30' })).res.status).toBe(ST.BAD_REQUEST);
    expect((await post({ card_number: PAN_DIGITS })).res.status).toBe(ST.BAD_REQUEST);
    expect(be.beyondMe()).toHaveLength(NOTHING);
  });

  test('claves repetidas (card_last4 o pay_key dos veces) → 400', async () => {
    const be = installPayBackend();
    const twice = (k: string) => {
      const fd = new FormData();
      Object.entries(GOOD).forEach(([a, b]) => fd.append(a, b));
      fd.append(k, k === 'pay_key' ? KEY_B : '0002');
      return fd;
    };
    expect((await renderRoute('pago', sb, ORDER_ID, { method: 'POST', formData: twice('card_last4') })).res.status).toBe(ST.BAD_REQUEST);
    expect((await renderRoute('pago', sb, ORDER_ID, { method: 'POST', formData: twice('pay_key') })).res.status).toBe(ST.BAD_REQUEST);
    expect(be.beyondMe()).toHaveLength(NOTHING);
  });

  test('un archivo subido con cualquier nombre (card_number o card_last4) → 400 sin llamar a la API', async () => {
    const be = installPayBackend();
    await inSequence(['card_number', 'card_last4', 'cvv'], async (name) => {
      const fd = new FormData();
      Object.entries(GOOD).filter(([k]) => k !== name).forEach(([k, v]) => fd.append(k, v));
      fd.append(name, new File([PAN_DIGITS], 'tarjeta.txt', { type: 'text/plain' }));
      const { res, html } = await renderRoute('pago', sb, ORDER_ID, { method: 'POST', formData: fd });
      expect(res.status, name).toBe(ST.BAD_REQUEST);
      expect(html.includes(PAN_DIGITS)).toBe(false);
    });
    expect(be.beyondMe()).toHaveLength(NOTHING);
  });

  test.each([[''], ['refund'], ['PAY'], ['cancel'], ['pay;drop']])('_action «%s» desconocida o ausente → 4xx sin llamar a pagar', async (action) => {
    const be = installPayBackend();
    const { res } = await post({ ...GOOD, _action: action });
    expect([ST.BAD_REQUEST, ST.UNPROCESSABLE]).toContain(res.status);
    expect(be.payPosts()).toHaveLength(NOTHING);
  });

  test('un GET con la acción en la URL no paga nada', async () => {
    const be = installPayBackend();
    await get({ query: '?_action=pay&card_last4=4242' });
    expect(be.posts()).toHaveLength(NOTHING);
  });
});

describe('POST · card_last4 y pay_key', () => {
  test.each([[''], ['   '], ['424'], ['42424'], [PAN_DIGITS], ['abcd'], ['42a2'], ['４２４２'], ['٤٢٤٢'], ['42\n42'], ['+123'], ['-123'], ['0x12'], ['4 242']])('card_last4 «%s» no válido → 422 con MSG_CARD_REQUIRED, sin llamar a pagar y sin reflejarlo', async (last4) => {
    const be = installPayBackend();
    const { res, doc, html } = await post({ ...GOOD, card_last4: last4 });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(mainText(doc)).toContain(MSG_CARD_REQUIRED);
    expect(be.payPosts()).toHaveLength(NOTHING);
    expect(cacheOk(res)).toBe(true);
    if (last4.trim().length > FOUR) expect(html.includes(last4.trim())).toBe(false);
    expect(withoutPlaceholder(html).match(LONG_DIGITS)?.[0] ?? 'ok').toBe('ok');
  });

  test('422 conserva la misma pay_key recibida y vuelve a pintar el formulario con los campos de tarjeta vacíos', async () => {
    installPayBackend();
    const { doc } = await post({ ...GOOD, card_last4: '' });
    expect(hiddenValue(doc, 'pay_key')).toBe(KEY_A);
    expect(form(doc)).not.toBeNull();
    expect(hiddenValue(doc, 'card_last4')).toBe('');
    doc.querySelectorAll('input[data-card]').forEach((i) => expect(i.getAttribute('value') ?? '').toBe(''));
  });

  test.each([[''], ['abc'], [`${KEY_A}x`], [KEY_A.replaceAll('-', '')], [HOSTILE]])('pay_key «%s» no válida: nunca viaja como Idempotency-Key', async (key) => {
    const be = installPayBackend();
    const { res, html } = await post({ ...GOOD, pay_key: key });
    be.payPosts().forEach((c) => expect(c.idem === null || isUuid(c.idem)).toBe(true));
    expect(res.status).toBeLessThan(ST.SERVER);
    expect(html.includes(HOSTILE)).toBe(false);
  });
});

describe('POST · resultados del pago', () => {
  test('aprobado: 303 a la confirmación con no-store y cuerpo vacío; la API recibe exactamente {card_last4}, la Idempotency-Key del formulario y el Bearer', async () => {
    const be = installPayBackend();
    const { res, html } = await post();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).pathname).toBe(confirmPath());
    expect(cacheOk(res)).toBe(true);
    expect(html).toBe('');
    expect(be.payPosts()).toHaveLength(ONE);
    const call = be.payPosts()[NONE];
    expect(call.body).toEqual({ card_last4: '4242' });
    expect(call.idem).toBe(KEY_A);
    expect(call.auth).toBe(`Bearer ${BEARER}`);
    expect(call.url).toBe(`${API_BASE}/payments/orders/${ORDER_ID}/attempts`);
    expect(res.headers.get('location')).not.toContain('4242');
  });

  test.each([['0002', 'card_declined'], ['9995', 'insufficient_funds'], ['0069', 'expired_card']])('rechazo con «%s» → 303 a ?motivo=%s (única consulta)', async (last4, code) => {
    installPayBackend();
    const { res } = await post({ ...GOOD, card_last4: last4 });
    expect(res.status).toBe(ST.SEE_OTHER);
    const loc = location(res);
    expect(loc.pathname).toBe(payPath());
    expect([...loc.searchParams.keys()]).toEqual(['motivo']);
    expect(loc.searchParams.get('motivo')).toBe(code);
    expect(cacheOk(res)).toBe(true);
  });

  test('tras un rechazo la pantalla traducida pide un reintento con clave NUEVA y baja los intentos', async () => {
    installPayBackend();
    const first = await post({ ...GOOD, card_last4: '0002' });
    const next = await follow('pago', sb, first.res);
    expect(next.res.status).toBe(ST.OK);
    expect(flat(text(next.doc.querySelector('main [role="alert"]')))).toContain('Tu tarjeta fue rechazada');
    expect(mainText(next.doc)).toContain('Te quedan 4 intentos');
    expect(isUuid(hiddenValue(next.doc, 'pay_key'))).toBe(true);
    expect(hiddenValue(next.doc, 'pay_key')).not.toBe(KEY_A);
    expect(noLeak(next.html)).toEqual([]);
  });

  test('9995 y 0069 muestran su texto; el reintento con 4242 y la clave nueva aprueba', async () => {
    const be = installPayBackend();
    const r1 = await follow('pago', sb, (await post({ ...GOOD, card_last4: '9995' })).res);
    expect(mainText(r1.doc)).toContain(paymentFailureMessage('insufficient_funds'));
    const r2 = await follow('pago', sb, (await post({ ...GOOD, pay_key: hiddenValue(r1.doc, 'pay_key'), card_last4: '0069' })).res);
    expect(mainText(r2.doc)).toContain(paymentFailureMessage('expired_card'));
    expect(mainText(r2.doc)).toContain('Te quedan 3 intentos');
    const ok = await post({ ...GOOD, pay_key: hiddenValue(r2.doc, 'pay_key') });
    expect(location(ok.res).pathname).toBe(confirmPath());
    expect(new Set(be.payPosts().map((c) => c.idem)).size).toBe(THREE);
  });

  test('0119 → 503 de la pasarela → 303 a ?motivo=gateway_unavailable, y se puede reintentar con otra tarjeta', async () => {
    const be = installPayBackend();
    const { res } = await post({ ...GOOD, card_last4: '0119' });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).searchParams.get('motivo')).toBe('gateway_unavailable');
    const next = await follow('pago', sb, res);
    expect(mainText(next.doc)).toContain(paymentFailureMessage('gateway_unavailable'));
    expect(mainText(next.doc)).toContain('Te quedan 5 intentos');
    expect(form(next.doc)).not.toBeNull();
    const retry = await post({ ...GOOD, pay_key: hiddenValue(next.doc, 'pay_key') });
    expect(location(retry.res).pathname).toBe(confirmPath());
    expect(be.state.order.status).toBe('pagado');
  });

  test('quinto rechazo: la pantalla ya no ofrece formulario y avisa del tope', async () => {
    installPayBackend({ attempts: rejected(FOUR) });
    const last = await post({ ...GOOD, card_last4: '0002' });
    expect(location(last.res).searchParams.get('motivo')).toBe('card_declined');
    const next = await follow('pago', sb, last.res);
    expect(next.doc.querySelector('input[data-card]')).toBeNull();
    expect(mainText(next.doc)).toContain('Alcanzaste el máximo de');
  });

  test('con el tope ya alcanzado, otro POST (4242) no cobra ni crea intento: se queda en la pantalla sin formulario', async () => {
    const be = installPayBackend({ attempts: rejected(MAX_REJECTED) });
    const { res } = await post();
    expect([ST.SEE_OTHER, ST.OK, ST.UNPROCESSABLE, ST.CONFLICT]).toContain(res.status);
    if (res.status === ST.SEE_OTHER) expect(location(res).pathname).toBe(payPath());
    expect(be.state.attempts).toHaveLength(MAX_REJECTED);
    expect(be.state.order.status).toBe('pendiente_pago');
  });

  test('409 order_already_paid devuelto por el pago → 303 a la confirmación', async () => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'order_already_paid', message: LEAK, details: null } }, ST.CONFLICT) : undefined) });
    const { res } = await post();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).pathname).toBe(confirmPath());
  });

  test.each(['cancelado', 'expirado'])('409 order_not_payable (%s) devuelto por el pago → 303 al detalle del pedido', async (status) => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'order_not_payable', message: LEAK, details: { status } } }, ST.CONFLICT) : undefined) });
    const { res } = await post();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).pathname).toBe(detailPath());
  });

  test('409 too_many_attempts devuelto por el pago → 303 a la propia pantalla (sin pasar el motivo ni nada de la tarjeta)', async () => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'too_many_attempts', message: LEAK, details: { max: MAX_REJECTED } } }, ST.CONFLICT) : undefined) });
    const { res } = await post();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).pathname).toBe(payPath());
    expect(location(res).search).not.toContain('4242');
  });

  test('409 idempotency_key_reused → 409 con MSG_REQUEST_REUSED, una clave nueva y sin el mensaje del servidor', async () => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'idempotency_key_reused', message: LEAK, details: null } }, ST.CONFLICT) : undefined) });
    const { res, doc, html } = await post();
    expect(res.status).toBe(ST.CONFLICT);
    expect(mainText(doc)).toContain(MSG_REQUEST_REUSED);
    expect(hiddenValue(doc, 'pay_key')).not.toBe(KEY_A);
    expect(isUuid(hiddenValue(doc, 'pay_key'))).toBe(true);
    expect(noLeak(html)).toEqual([]);
    expect(cacheOk(res)).toBe(true);
  });

  test.each([[ST.SERVER], [ST.BAD_GATEWAY], [ST.UNAVAILABLE], [ST.GATEWAY_TIMEOUT]])('%i del pago → 503 en la misma página, MISMA pay_key (el reintento es idempotente) y formulario usable', async (status) => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'internal_error', message: LEAK, details: null } }, status) : undefined) });
    const { res, doc, html } = await post();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(hiddenValue(doc, 'pay_key')).toBe(KEY_A);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(form(doc)).not.toBeNull();
    expect(noLeak(html)).toEqual([]);
    expect(cacheOk(res)).toBe(true);
  });

  test('fallo de red en el pago → 503 con la misma pay_key y sin trazas', async () => {
    installPayBackend({ override: (c) => { if (c.method === 'POST') throw new TypeError('fetch failed'); return undefined; } });
    const { res, doc, html } = await post();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(hiddenValue(doc, 'pay_key')).toBe(KEY_A);
    expect(noLeak(html)).toEqual([]);
  });

  test('respuesta de pago con forma inesperada → 503 (nunca 500 ni un cobro supuesto)', async () => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ status: 'approved' }, ST.CREATED) : undefined) });
    const { res, html } = await post();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(html).not.toContain('Pedido confirmado');
  });

  test('422 del backend → 422 con el texto propio, sin el msg del servidor', async () => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'validation_error', message: LEAK, details: [{ loc: ['body', 'card_last4'], type: 'string_pattern_mismatch', msg: LEAK }] } }, ST.UNPROCESSABLE) : undefined) });
    const { res, doc, html } = await post();
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(mainText(doc)).toContain(MSG_ACTION_INVALID);
    expect(noLeak(html)).toEqual([]);
  });

  test('401 del pago → cierra la sesión local y 302 al ingreso', async () => {
    installPayBackend({ override: (c) => (c.method === 'POST' ? json({ error: { code: 'unauthenticated', message: LEAK, details: null } }, ST.UNAUTHORIZED) : undefined) });
    const { res } = await post();
    expect(res.status).toBe(ST.FOUND);
    expect(location(res).pathname).toBe('/ingresar');
    expect(sb.signOut).toHaveBeenCalled();
  });

  test('404 del pago (pedido ajeno) → /404', async () => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') || c.url.includes('/payments/') ? json({ error: { code: 'not_found', message: LEAK, details: null } }, ST.NOT_FOUND) : undefined) });
    const { res, html } = await post();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(noLeak(html)).toEqual([]);
  });

  test('POST sobre un pedido ya pagado: 303 a la confirmación y sin segundo cobro', async () => {
    const be = installPayBackend({ order: { status: 'pagado', expires_in_seconds: null }, attempts: [attemptBody({ order_id: ORDER_ID })] });
    const { res } = await post({ ...GOOD, card_last4: '0002' });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(location(res).pathname).toBe(confirmPath());
    expect(be.state.attempts).toHaveLength(ONE);
  });

  test.each(['cancelado', 'expirado'])('POST sobre un pedido «%s»: no hay cobro (200 con aviso o 303 al detalle)', async (status) => {
    const be = installPayBackend({ order: { status, expires_in_seconds: null } });
    const { res, doc } = await post();
    expect([ST.OK, ST.SEE_OTHER, ST.CONFLICT]).toContain(res.status);
    if (res.status === ST.SEE_OTHER) expect(location(res).pathname).toBe(detailPath());
    else expect(doc.querySelector('input[data-card]')).toBeNull();
    expect(be.state.attempts).toHaveLength(NONE);
  });

  test('doble envío con la misma pay_key: la API recibe la misma Idempotency-Key y queda un solo intento', async () => {
    const be = installPayBackend();
    const a = await post({ ...GOOD, card_last4: '0002' });
    const b = await post({ ...GOOD, card_last4: '0002' });
    expect(location(a.res).search).toBe(location(b.res).search);
    expect(be.payPosts().map((c) => c.idem)).toEqual([KEY_A, KEY_A]);
    expect(be.state.attempts).toHaveLength(ONE);
  });
});

describe('RT-C11 · nada de la tarjeta llega al servidor ni sale de él', () => {
  test('ninguna llamada a la API (URL, cabeceras, cuerpo) contiene número, CVC ni vencimiento, ni con un POST hostil', async () => {
    const be = installPayBackend();
    await post({ ...GOOD, card_number: PAN_DIGITS, cvv: CVC_VALUE, card_exp: '12/30' });
    await post({ ...GOOD });
    const wire = JSON.stringify(be.calls);
    [PAN_DIGITS, '4242 4242', CVC_VALUE, '12/30'].forEach((secret) => expect(wire, secret).not.toContain(secret));
    be.payPosts().forEach((c) => expect(Object.keys(c.body ?? {})).toEqual(['card_last4']));
  });

  test('ninguna respuesta (cabeceras ni cuerpo) de ninguna rama devuelve el número, el CVC ni el vencimiento enviados', async () => {
    await inSequence([GOOD, { ...GOOD, card_last4: '0002' }, { ...GOOD, card_last4: PAN_DIGITS }, { ...GOOD, card_number: PAN_DIGITS, cvv: CVC_VALUE }], async (fields) => {
      installPayBackend();
      const { res, html } = await post({ ...fields, cvv: CVC_VALUE, card_exp: '12/30' });
      const wire = `${html}${[...res.headers.entries()].join('|')}`;
      [PAN_DIGITS, CVC_VALUE, '12/30'].forEach((secret) => expect(wire, secret).not.toContain(secret));
      vi.unstubAllGlobals();
    });
  });

  test('las redirecciones (Location) nunca llevan datos de tarjeta salvo el motivo', async () => {
    installPayBackend();
    const { res } = await post({ ...GOOD, card_last4: '0002' });
    expect(res.headers.get('location')).toBe(`${payPath()}?motivo=card_declined`);
  });
});

describe('importes', () => {
  test('el resumen pinta lo que manda el servidor: envío «Gratis» solo si amount = 0', async () => {
    installPayBackend({ order: { shipping: money(NONE) } });
    expect(mainText((await get()).doc)).toContain('Gratis');
    vi.unstubAllGlobals();
    installPayBackend({ order: { shipping: money(SHIPPING_FEE), total: money(TOTAL + SHIPPING_FEE) } });
    const t = mainText((await get()).doc);
    expect(t).toContain(soles(SHIPPING_FEE));
    expect(t).not.toContain('Gratis');
  });
});
