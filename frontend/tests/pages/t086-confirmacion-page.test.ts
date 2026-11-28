import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { formatDateOnly } from '../../src/lib/format';
import { MSG_UNAVAILABLE } from '../../src/lib/purchase/messages';
import { attemptBody } from '../helpers/purchase-api';
import { inSequence } from '../helpers/t129';
import {
  API_BASE, BEARER, LEAK, ORDER_ID, OTHER_ORDER_ID, ST, TOTAL, PAID_STATUSES, ALL_STATUSES, installPayBackend, json, money, orderLine, pickupDeliveryOut, shippingDeliveryOut, type Json,
} from '../helpers/t098';
import { cacheOk, detailPath, location, mainText, payPath, renderRoute, soles, supabaseMock, type Init } from '../helpers/t098-page';
import { flat } from '../helpers/t146';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-086 · ruta GET /checkout/confirmacion/[order_id] con la Container API y un backend simulado. «Pedido confirmado» solo con el pedido
// pagado o posterior; los importes y las fechas son los del servidor; pedido ajeno = pedido inexistente; sin sesión → ingreso.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const DELIVERY_ON = '2026-12-05';
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const LEAK_WORDS = [LEAK, 'fetch failed', 'TypeError', 'ECONNREFUSED', 'api.test', '.ts:', BEARER];
const BAD_IDS = ['abc', '..', '../../catalogo', `${ORDER_ID}x`, ORDER_ID.slice(NONE, -ONE), '%00', '<script>', 'null'];
const WEIRD_LINE_TOTAL = 987_654;
const WEIRD_TOTAL = 123_456;
const NOTHING = 0;
const SERVER_SECONDS = 1500;

let sb: ReturnType<typeof supabaseMock>;
let consoleSpies: ReturnType<typeof vi.spyOn>[];
beforeEach(() => {
  sb = supabaseMock();
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  consoleSpies.forEach((s) => expect(s.mock.calls, 'console').toEqual([]));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const get = (init: Init = {}, id = ORDER_ID) => renderRoute('confirmacion', sb, id, init);
const approved = (last4 = '4242'): Json => attemptBody({ order_id: ORDER_ID, card_last4: last4 });
const declined = (): Json => attemptBody({ id: 'b0000000-0000-4000-8000-000000000001', status: 'rejected', failure_code: 'card_declined', card_last4: '0002' });
const paidOrder = (over: Json = {}): Json => ({ status: 'pagado', paid_at: '2026-11-28T10:05:00Z', expires_in_seconds: null, expires_at: null, can_cancel: false, ...over });
const links = (doc: Document): (string | null)[] => [...doc.querySelectorAll('main a')].map((a) => a.getAttribute('href'));
const noLeak = (html: string): string[] => LEAK_WORDS.filter((w) => html.includes(w));
const titleOf = (doc: Document): string => flat(text(doc.querySelector('h1')));

describe('pedido pagado o posterior', () => {
  test.each(PAID_STATUSES)('«%s»: h1 «Pedido confirmado», número, paso 3, noindex y no-store', async (status) => {
    installPayBackend({ order: paidOrder({ status }), attempts: [approved()] });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(titleOf(doc)).toBe('Pedido confirmado');
    expect(mainText(doc)).toContain('Número de pedido: VAL-000123');
    expect(flat(text(doc.querySelector('nav[aria-label="Progreso de la compra"] [aria-current="step"]')))).toContain('Confirmación');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(cacheOk(res)).toBe(true);
  });

  test('envío: destinatario, teléfono y dirección del pedido; botones «Ver mi pedido» y «Seguir comprando»', async () => {
    installPayBackend({ order: paidOrder(), attempts: [approved()] });
    const { doc } = await get();
    const t = mainText(doc);
    ['Envío a domicilio', 'Ana Díaz', '+51 987 654 321', 'Av. Larco 123', 'Miraflores'].forEach((part) => expect(t, part).toContain(part));
    const view = [...doc.querySelectorAll('main a')].find((a) => flat(text(a)).includes('Ver mi pedido'));
    const more = [...doc.querySelectorAll('main a')].find((a) => flat(text(a)).includes('Seguir comprando'));
    expect(view?.getAttribute('href')).toBe(detailPath());
    expect(more?.getAttribute('href')).toBe('/relojes');
  });

  test('recojo: tienda con nombre, dirección y horario; sin dirección de envío', async () => {
    installPayBackend({ order: paidOrder({ delivery: pickupDeliveryOut() }), attempts: [approved()] });
    const t = mainText((await get()).doc);
    ['Recojo en tienda', 'Boutique Valmont', 'Av. Conquistadores 100', 'Lun-Sáb 10:00-19:00'].forEach((part) => expect(t, part).toContain(part));
    expect(t).not.toContain('Av. Larco 123');
  });

  test('entrega estimada con la fecha del servidor; si es null, «Te avisaremos cuando esté listo»', async () => {
    installPayBackend({ order: paidOrder({ estimated_delivery_on: DELIVERY_ON }), attempts: [approved()] });
    expect(mainText((await get()).doc)).toContain(formatDateOnly(DELIVERY_ON));
    vi.unstubAllGlobals();
    installPayBackend({ order: paidOrder({ estimated_delivery_on: null }), attempts: [approved()] });
    const t = mainText((await get()).doc);
    expect(t).toContain('Te avisaremos cuando esté listo');
    ['null', 'undefined', 'NaN', 'Invalid'].forEach((bad) => expect(t).not.toContain(bad));
  });

  test('método de pago «Tarjeta terminada en {card_last4}» del intento aprobado (no el de un rechazo anterior)', async () => {
    installPayBackend({ order: paidOrder(), attempts: [declined(), approved('4242')] });
    const t = mainText((await get()).doc);
    expect(t).toContain('Tarjeta terminada en 4242');
    expect(t).not.toContain('terminada en 0002');
    expect(t).not.toContain('0002');
  });

  test('total pagado y total de línea tal cual del servidor, sin cálculo', async () => {
    installPayBackend({ order: paidOrder({ total: money(WEIRD_TOTAL), lines: [orderLine({ quantity: THREE, line_total: money(WEIRD_LINE_TOTAL) })] }), attempts: [approved()] });
    const t = mainText((await get()).doc);
    expect(t).toContain('Total pagado');
    expect(t).toContain(soles(WEIRD_TOTAL));
    expect(t).toContain(soles(WEIRD_LINE_TOTAL));
  });

  test('una línea por artículo con su nombre y cantidad', async () => {
    installPayBackend({ order: paidOrder({ lines: [orderLine({ name: 'Aurelia Perpetual', quantity: TWO }), orderLine({ name: 'Boreal', sku: 'VAL-2', quantity: ONE })] }), attempts: [approved()] });
    const t = mainText((await get()).doc);
    ['Aurelia Perpetual', 'Boreal'].forEach((n) => expect(t).toContain(n));
  });

  test('sin intento aprobado o con GET intentos caído: sin línea de tarjeta y la página sigue (200)', async () => {
    installPayBackend({ order: paidOrder(), attempts: [declined()] });
    const none = await get();
    expect(none.res.status).toBe(ST.OK);
    expect(mainText(none.doc)).not.toContain('Tarjeta terminada en');
    expect(titleOf(none.doc)).toBe('Pedido confirmado');
    await inSequence([ST.SERVER, ST.UNAVAILABLE, ST.NOT_FOUND, ST.FORBIDDEN], async (status) => {
      vi.unstubAllGlobals();
      installPayBackend({ order: paidOrder(), override: (c) => (c.url.includes('/payments/') ? json({ error: { code: 'x', message: LEAK, details: null } }, status) : undefined) });
      const { res, doc, html } = await get();
      expect(res.status, String(status)).toBe(ST.OK);
      expect(mainText(doc)).not.toContain('Tarjeta terminada en');
      expect(titleOf(doc)).toBe('Pedido confirmado');
      expect(noLeak(html)).toEqual([]);
    });
  });

  test('GET intentos con forma inesperada, o con la red caída: se omite la línea de tarjeta, no se rompe', async () => {
    installPayBackend({ order: paidOrder(), override: (c) => (c.url.includes('/payments/') ? json({ attempts: 'x' }) : undefined) });
    expect((await get()).res.status).toBe(ST.OK);
    vi.unstubAllGlobals();
    installPayBackend({ order: paidOrder(), override: (c) => { if (c.url.includes('/payments/')) throw new TypeError('fetch failed'); return undefined; } });
    const { res, html } = await get();
    expect(res.status).toBe(ST.OK);
    expect(noLeak(html)).toEqual([]);
  });

  test('datos hostiles (nombre de línea, destinatario, dirección) salen como texto', async () => {
    installPayBackend({ order: paidOrder({ lines: [orderLine({ name: HOSTILE })], delivery: { ...shippingDeliveryOut(), recipient_name: HOSTILE, address_line: HOSTILE } }), attempts: [approved()] });
    const { doc } = await get();
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(mainText(doc)).toContain(HOSTILE);
  });

  test('solo lee: GET pedido y GET intentos con el Bearer; ningún POST, ni user_id en la URL', async () => {
    const be = installPayBackend({ order: paidOrder(), attempts: [approved()] });
    await get({ query: `?user_id=${OTHER_ORDER_ID}&order_id=${OTHER_ORDER_ID}` });
    expect(be.posts()).toHaveLength(NOTHING);
    expect(be.beyondMe().map((c) => c.url).sort()).toEqual([`${API_BASE}/orders/${ORDER_ID}`, `${API_BASE}/payments/orders/${ORDER_ID}/attempts`].sort());
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.calls.map((c) => c.url).join(' ')).not.toContain(OTHER_ORDER_ID);
  });

  test('un POST a la confirmación no paga ni cambia nada', async () => {
    const be = installPayBackend({ order: paidOrder(), attempts: [approved()] });
    await get({ method: 'POST', fields: { card_last4: '0002', _action: 'pay' } });
    expect(be.posts()).toHaveLength(NOTHING);
  });
});

describe('«Pedido confirmado» solo si el servidor lo da por pagado', () => {
  test('para los 8 estados el texto «confirmado» aparece si y solo si el estado es pagado o posterior', async () => {
    await inSequence(ALL_STATUSES, async (status) => {
      installPayBackend({ order: status === 'pendiente_pago' ? { status } : paidOrder({ status, expires_in_seconds: null }), attempts: [approved()] });
      const { res, html, doc } = await get();
      const confirmed = html.includes('Pedido confirmado') || mainText(doc).toLowerCase().includes('confirmado');
      expect(res.status, status).toBe(ST.OK);
      expect(confirmed, status).toBe((PAID_STATUSES as readonly string[]).includes(status));
      vi.unstubAllGlobals();
    });
  });

  test('pendiente_pago: título «Pedido pendiente de pago», cuenta atrás con los segundos del servidor y «Pagar» a /checkout/pago/{id}', async () => {
    installPayBackend({ order: { status: 'pendiente_pago', expires_in_seconds: SERVER_SECONDS } });
    const { doc, html } = await get();
    expect(titleOf(doc)).toBe('Pedido pendiente de pago');
    expect(doc.querySelector('time[data-countdown]')?.getAttribute('data-seconds')).toBe(String(SERVER_SECONDS));
    const pay = [...doc.querySelectorAll('main a, main button')].find((e) => flat(text(e)) === 'Pagar');
    expect(pay?.getAttribute('href')).toBe(payPath());
    ['Total pagado', 'Tarjeta terminada en', 'Número de pedido:'].forEach((bad) => expect(html).not.toContain(bad));
  });

  test('pendiente_pago sin tiempo (null) no pinta NaN ni undefined', async () => {
    installPayBackend({ order: { status: 'pendiente_pago', expires_in_seconds: null } });
    const t = mainText((await get()).doc);
    ['NaN', 'undefined', 'null'].forEach((bad) => expect(t).not.toContain(bad));
  });

  test.each([['cancelado', 'Pedido cancelado'], ['expirado', 'Pedido vencido']])('«%s»: h1 «%s», enlaces al detalle y a /relojes, sin «Total pagado»', async (status, title) => {
    installPayBackend({ order: { status, expires_in_seconds: null, can_cancel: false } });
    const { doc } = await get();
    expect(titleOf(doc)).toBe(title);
    expect(links(doc)).toEqual(expect.arrayContaining([detailPath(), '/relojes']));
    expect(mainText(doc)).not.toContain('Total pagado');
    expect(mainText(doc)).not.toContain('Tarjeta terminada en');
  });

  test('un estado desconocido del servidor (invalid_response) nunca se muestra como confirmado: 503', async () => {
    installPayBackend({ order: { status: 'pagado_raro' } });
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(html).not.toContain('Pedido confirmado');
  });
});

describe('acceso y errores', () => {
  test('pedido ajeno o inexistente → mismo 404 que un id inventado; sin datos del pedido', async () => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') || c.url.includes('/payments/') ? json({ error: { code: 'not_found', message: LEAK, details: null } }, ST.NOT_FOUND) : undefined) });
    const other = await get();
    vi.unstubAllGlobals();
    installPayBackend();
    const unknown = await get({}, OTHER_ORDER_ID);
    expect([other.res.status, unknown.res.status]).toEqual([ST.NOT_FOUND, ST.NOT_FOUND]);
    expect(titleOf(other.doc)).toBe(titleOf(unknown.doc));
    expect(other.html).not.toContain('VAL-000123');
    expect(noLeak(other.html)).toEqual([]);
  });

  test.each(BAD_IDS)('id no UUID «%s» → 404 sin llamar a la API', async (id) => {
    const be = installPayBackend();
    expect((await get({}, id)).res.status).toBe(ST.NOT_FOUND);
    expect(be.beyondMe()).toHaveLength(NOTHING);
  });

  test('sin sesión → 302 al ingreso con next, no-store y sin llamar a la API', async () => {
    const be = installPayBackend();
    const { res } = await get({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(location(res).pathname).toBe('/ingresar');
    expect(location(res).searchParams.get('next')).toBe(`/checkout/confirmacion/${ORDER_ID}`);
    expect(cacheOk(res)).toBe(true);
    expect(be.beyondMe()).toHaveLength(NOTHING);
  });

  test('401 del backend → cierra la sesión local y 302 al ingreso', async () => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') ? json({ error: { code: 'unauthenticated', message: LEAK, details: null } }, ST.UNAUTHORIZED) : undefined) });
    const { res } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(location(res).pathname).toBe('/ingresar');
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([[ST.SERVER], [ST.BAD_GATEWAY], [ST.UNAVAILABLE]])('%i del pedido → 503 con aviso y «Reintentar», sin «confirmado» ni trazas', async (status) => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') ? json({ error: { code: 'internal_error', message: LEAK, details: null } }, status) : undefined) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(mainText(doc)).toContain('Reintentar');
    expect(html).not.toContain('Pedido confirmado');
    expect(noLeak(html)).toEqual([]);
    expect(cacheOk(res)).toBe(true);
  });

  test('forma inesperada o red caída → 503, nunca 500', async () => {
    installPayBackend({ override: (c) => (c.url.includes('/orders/') ? json([]) : undefined) });
    expect((await get()).res.status).toBe(ST.UNAVAILABLE);
    vi.unstubAllGlobals();
    installPayBackend({ override: () => { throw new TypeError('fetch failed'); } });
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(noLeak(html)).toEqual([]);
  });

  test('ningún número de tarjeta ni dato sensible en el HTML', async () => {
    installPayBackend({ order: paidOrder({ total: money(TOTAL) }), attempts: [approved()] });
    const { html } = await get({ query: '?card_number=4242424242424242&cvv=7381' });
    expect(html).not.toContain('4242424242424242');
    expect(html).not.toContain('7381');
  });
});
