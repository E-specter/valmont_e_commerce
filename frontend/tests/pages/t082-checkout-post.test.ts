import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CheckoutPage from '../../src/pages/checkout/index.astro';
import { MSG_FIELD_REQUIRED } from '../../src/lib/admin/messages';
import {
  DELIVERY_FIELD_MESSAGE, MSG_ACTION_INVALID, MSG_CARD_REQUIRED, MSG_FORM_INVALID, MSG_UNAVAILABLE, checkoutConflictMessage,
} from '../../src/lib/purchase/messages';
import { inSequence } from '../helpers/t129';
import { cacheIsNoStore, leaks, locationOf } from '../helpers/t060';
import {
  BEARER, CVC_VALUE, EXPIRY_VALUE, LEAK, cartItem, checkoutCart, LONG_DIGITS, NAME, ORDER_ID, PAN_DIGITS, PAN_SPACED, PHONE, ST, UUID_SHAPE, control, errorResponse, flat, installCheckoutBackend,
  isOrderPost, isPayPost, json, money, otherProductId, pickupBody, pickupForm, productId, renderStore, shippingBody, shippingForm, submission, supabaseMock, text,
  uuidA, uuidB, uuidC, withoutIds, type Call, type Init, type Rendered, type SupabaseMock,
} from '../helpers/t082';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-082 · POST /checkout (`_action=confirm`) con la Container API y un backend de cart, identity, orders y payments simulado. Cubre RT-C1…C6, C10 y C11:
// validación local (422), `createOrder` (cada 409, 422, 5xx, forma inválida y 401) y `payOrder` (aprobado, rechazado, pasarela, 409, 5xx y 401), la misma
// `order_key` y la misma `pay_key` en cada reenvío, y que la tarjeta nunca se vuelva a pintar ni salga del navegador. El orden del POST es: Origin (403),
// formulario (415), sesión (302/303), lista cerrada (400, sin ninguna llamada a fetch), formato (422), `createOrder`, `payOrder`.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const LOGIN_NEXT = '/ingresar?next=%2Fcheckout';
const SERVER_ERRORS = [ST.SERVER, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const NAME_B = 'Boreal';
const PAY_URL = `/payments/orders/${ORDER_ID}/attempts`;
const CONFIRM = `/checkout/confirmacion/${ORDER_ID}`;
const PAY_PAGE = `/checkout/pago/${ORDER_ID}`;
const DETAIL = `/cuenta/pedidos/${ORDER_ID}`;
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const TOO_LONG_NAME = 81;
const blocked409 = (): Response => errorResponse(ST.CONFLICT, 'checkout_blocked', { issues: [{ product_id: otherProductId, status: 'out_of_stock' }] });

let sb: SupabaseMock;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  sb = supabaseMock();
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  // RT-C10/C11: ni el POST ni el repintado escriben nada en la consola.
  consoleSpies.forEach((s) => expect(s.mock.calls, 'console').toEqual([]));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const go = (init: Init = {}): Promise<Rendered> => renderStore(CheckoutPage, '/checkout', sb, init);
const post = (fields: Record<string, string>, init: Init = {}): Promise<Rendered> => go({ method: 'POST', fields, ...init });
const mainText = (doc: Document): string => flat(text(doc.querySelector('main')));
const hidden = (doc: Document, name: string): string => doc.querySelector(`input[type="hidden"][name="${name}"]`)?.getAttribute('value') ?? '';
const field = (doc: Document, name: string): Element | null => doc.querySelector(`input[name="${name}"]`);
const where = (res: Response): string => locationOf(res).pathname + locationOf(res).search;
const alertOf = (doc: Document, part: string): Element | undefined =>
  [...doc.querySelectorAll('main [role="alert"]')].find((e) => flat(text(e)).includes(part) && !e.hasAttribute('data-card-summary'));
const linksIn = (el: Element | undefined): { href: string; label: string }[] =>
  [...(el?.querySelectorAll('a[href]') ?? [])].map((a) => ({ href: a.getAttribute('href') ?? '', label: flat(text(a)) }));
const failPay = (response: () => Response) => (c: Call): Response | undefined => (isPayPost(c) ? response() : undefined);
const failOrder = (response: () => Response) => (c: Call): Response | undefined => (isOrderPost(c) ? response() : undefined);
const down = (): Response => {
  throw new TypeError('fetch failed');
};
const rejectedAttempt = (code: string): Response =>
  json({ id: uuidC, order_id: ORDER_ID, status: 'rejected', failure_code: code, amount: money(THREE), card_last4: '0002', created_at: '2026-11-28T10:05:00Z' }, ST.CREATED);

/** La tarjeta nunca vuelve a pintarse (RT-C11): sin número, CVC, vencimiento ni los 4 dígitos como valor. */
function expectNoCard(res: Rendered): void {
  const { html, doc } = res;
  expect(withoutIds(html).replaceAll('1234 5678 9012 3456', '').match(LONG_DIGITS)?.[NONE] ?? 'ok').toBe('ok');
  [PAN_DIGITS, PAN_SPACED, CVC_VALUE, EXPIRY_VALUE].forEach((v) => expect(html, v).not.toContain(v));
  expect(doc.querySelector('input[name="card_last4"]')?.getAttribute('value') ?? '').toBe('');
  expect(html).not.toContain('value="4242"');
  doc.querySelectorAll('input[data-card]').forEach((i) => expect(i.getAttribute('value') ?? '').toBe(''));
  expect(leaks(html)).toEqual([]);
}

describe('compra aprobada', () => {
  test('envío + 4242: crea el pedido (clave A) y lo paga (clave B) y responde 303 a la confirmación, no-store y sin cuerpo', async () => {
    const be = installCheckoutBackend();
    const { res, html } = await post(shippingForm());
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(where(res)).toBe(CONFIRM);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(html).toBe('');
    // createOrder primero y sin cargar antes ni el carrito ni el perfil; después, solo el pago
    expect(be.seen()).toEqual(['POST /orders', `POST ${PAY_URL}`]);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
  });

  test('POST /orders: Idempotency-Key = order_key del formulario y cuerpo exactamente {delivery} con los 8 campos', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm());
    const [order] = be.orderPosts();
    expect(order.headers.get('idempotency-key')).toBe(uuidA);
    expect(order.body()).toEqual(shippingBody());
    expect(Object.keys(order.body() as object)).toEqual(['delivery']);
    expect(order.raw).not.toContain('4242');
  });

  test('POST /payments/orders/{id}/attempts: Idempotency-Key = pay_key y cuerpo exactamente {card_last4}', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm({ card_last4: '4242' }));
    const [pay] = be.payPosts();
    expect(pay.path).toBe(PAY_URL);
    expect(pay.headers.get('idempotency-key')).toBe(uuidB);
    expect(pay.body()).toEqual({ card_last4: '4242' });
  });

  test('los campos se recortan antes de enviarse al backend', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm({ recipient_name: `  ${NAME}  `, phone: ` ${PHONE} `, district: ' Miraflores ', reference: '  Frente al parque ' }));
    expect(be.orderPosts()[NONE].body()).toEqual(shippingBody());
  });

  test('referencia en blanco: no viaja como texto vacío', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm({ reference: '   ' }));
    const sent = (be.orderPosts()[NONE].body() as { delivery: { reference?: string | null } }).delivery;
    expect(sent.reference || null).toBeNull();
  });

  test('recojo: solo nombre y teléfono; el pedido se crea con delivery_method pickup y sin campos de dirección', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(pickupForm());
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(where(res)).toBe(CONFIRM);
    expect(be.orderPosts()[NONE].body()).toEqual(pickupBody());
  });

  test('recojo con la dirección escrita antes de cambiar: nada de eso llega al backend (se descarta)', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(pickupForm({ department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 123', reference: 'Frente al parque' }));
    expect(res.status).toBe(ST.SEE_OTHER);
    const raw = be.orderPosts()[NONE].raw ?? '';
    ['Lima', 'Miraflores', 'Larco', 'parque', 'department', 'address_line'].forEach((w) => expect(raw, w).not.toContain(w));
  });

  test('la tarjeta (4 dígitos) solo va al backend de pagos, nunca al de pedidos, y la URL de destino no lleva datos personales', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(shippingForm());
    expect(be.orderPosts()[NONE].raw ?? '').not.toContain('card');
    const target = locationOf(res).href;
    [NAME, PHONE, 'Larco', 'Miraflores', '4242', uuidA, uuidB].forEach((v) => expect(target, v).not.toContain(v));
    expect(res.headers.get('location') ?? '').not.toMatch(/[\r\n]/);
  });

  test('doble envío del mismo formulario (mismas claves): un solo pedido, un solo pago y la misma redirección', async () => {
    const be = installCheckoutBackend();
    const first = await post(shippingForm());
    const second = await post(shippingForm());
    expect(where(first.res)).toBe(CONFIRM);
    expect(where(second.res)).toBe(where(first.res));
    expect(be.orders.size).toBe(ONE);
    expect(be.attempts.size).toBe(ONE);
    expect(be.orderPosts().map((c) => c.headers.get('idempotency-key'))).toEqual([uuidA, uuidA]);
    expect(be.payPosts().map((c) => c.headers.get('idempotency-key'))).toEqual([uuidB, uuidB]);
  });

  test('doble clic simultáneo: dos solicitudes a la vez dejan un solo pedido y un solo pago', async () => {
    const be = installCheckoutBackend();
    const [a, b] = await Promise.all([post(shippingForm()), post(shippingForm())]);
    expect([where(a.res), where(b.res)]).toEqual([CONFIRM, CONFIRM]);
    expect(be.orders.size).toBe(ONE);
    expect(be.attempts.size).toBe(ONE);
  });

  test('otra compra (claves nuevas) crea otro pedido', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm());
    const { res } = await post(shippingForm({ order_key: uuidB, pay_key: uuidC }));
    expect(where(res)).not.toBe(CONFIRM);
    expect(be.orders.size).toBe(TWO);
  });

  test('claves que no son UUID: se generan nuevas y válidas, y nunca se reenvía el valor recibido', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(shippingForm({ order_key: 'abc', pay_key: `${uuidB}x` }));
    expect(res.status).toBe(ST.SEE_OTHER);
    const keys = [be.orderPosts()[NONE].headers.get('idempotency-key') ?? '', be.payPosts()[NONE].headers.get('idempotency-key') ?? ''];
    keys.forEach((k) => expect(k).toMatch(UUID_SHAPE));
    expect(keys).not.toContain('abc');
    expect(keys[NONE]).not.toBe(keys[ONE]);
  });

  test('ningún importe viaja en lo que se envía (RN-09): ni totales, ni precios, ni user_id', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm());
    const wire = be.orderPosts().concat(be.payPosts()).map((c) => c.raw ?? '').join(' ');
    ['amount', 'total', 'price', 'user_id', 'status', 'lines'].forEach((k) => expect(wire, k).not.toContain(k));
  });
});

describe('pago rechazado o fallido: el pedido ya existe y se retoma en su pantalla de pago', () => {
  test.each([
    ['0002', 'card_declined'],
    ['9995', 'insufficient_funds'],
    ['0069', 'expired_card'],
  ])('tarjeta …%s → 303 a pago/{id}?motivo=%s', async (last4, code) => {
    const be = installCheckoutBackend();
    const { res, html } = await post(shippingForm({ card_last4: last4 }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(where(res)).toBe(`${PAY_PAGE}?motivo=${code}`);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(html).toBe('');
    expect(be.orders.size).toBe(ONE);
  });

  test('rechazo con order_expired → motivo=order_expired', async () => {
    installCheckoutBackend({ override: failPay(() => rejectedAttempt('order_expired')) });
    expect(where((await post(shippingForm())).res)).toBe(`${PAY_PAGE}?motivo=order_expired`);
  });

  test('pasarela caída (0119, 503 payment_gateway_unavailable) → motivo=gateway_unavailable y un solo pedido', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(shippingForm({ card_last4: '0119' }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(where(res)).toBe(`${PAY_PAGE}?motivo=gateway_unavailable`);
    expect(be.orders.size).toBe(ONE);
    expect(be.attempts.size).toBe(NONE);
  });

  test('reintentar el mismo formulario tras un rechazo (misma order_key) no crea un segundo pedido', async () => {
    const be = installCheckoutBackend();
    const first = await post(shippingForm({ card_last4: '0002' }));
    const again = await post(shippingForm({ card_last4: '0002' }));
    expect(where(again.res)).toBe(where(first.res));
    expect(be.orders.size).toBe(ONE);
    expect(be.orderPosts().map((c) => c.headers.get('idempotency-key'))).toEqual([uuidA, uuidA]);
    expect(be.attempts.size).toBe(ONE);
  });

  test('el rechazo no escribe nada en la URL de destino más allá del código del motivo', async () => {
    installCheckoutBackend();
    const { res } = await post(shippingForm({ card_last4: '0002' }));
    expect(locationOf(res).search).toBe('?motivo=card_declined');
    expect(locationOf(res).hash).toBe('');
  });

  test.each([
    ['order_already_paid', ST.CONFLICT, null, CONFIRM],
    ['order_not_payable', ST.CONFLICT, { status: 'cancelado' }, DETAIL],
    ['too_many_attempts', ST.CONFLICT, { max: FIVE }, PAY_PAGE],
    ['idempotency_key_reused', ST.CONFLICT, null, PAY_PAGE],
    ['validation_error', ST.UNPROCESSABLE, [{ loc: ['body', 'card_last4'], type: 'value_error', msg: LEAK }], PAY_PAGE],
    ['not_found', ST.NOT_FOUND, null, PAY_PAGE],
    ['internal_error', ST.SERVER, null, PAY_PAGE],
    ['bad_gateway', ST.BAD_GATEWAY, null, PAY_PAGE],
    ['unavailable', ST.UNAVAILABLE, null, PAY_PAGE],
    ['gateway_timeout', ST.GATEWAY_TIMEOUT, null, PAY_PAGE],
  ])('error de pago «%s» (%i) → 303 a %s... sin duplicar nada', async (code, status, details, expected) => {
    const be = installCheckoutBackend({ override: failPay(() => errorResponse(status, code, details)) });
    const { res, html } = await post(shippingForm());
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(where(res)).toBe(expected);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(html).toBe('');
    expect(be.orderPosts()).toHaveLength(ONE);
    expect(be.payPosts()).toHaveLength(ONE);
  });

  test('corte de red al pagar → 303 a pago/{id} (el pedido existe), sin segundo pedido', async () => {
    const be = installCheckoutBackend({ override: failPay(down) });
    const { res } = await post(shippingForm());
    expect(where(res)).toBe(PAY_PAGE);
    expect(be.orderPosts()).toHaveLength(ONE);
  });

  test('respuesta de pago con forma inválida (invalid_response) → 303 a pago/{id}', async () => {
    await inSequence([() => json({}), () => json({ status: 'approved' }), () => json([]), () => json(null), () => json({ status: 'maybe', failure_code: null })], async (reply) => {
      const be = installCheckoutBackend({ override: failPay(reply) });
      const { res } = await post(shippingForm());
      expect(where(res)).toBe(PAY_PAGE);
      expect(be.orderPosts()).toHaveLength(ONE);
      vi.unstubAllGlobals();
    });
  });

  test('401 al pagar: cierra la sesión y redirige al ingreso', async () => {
    installCheckoutBackend({ override: failPay(() => errorResponse(ST.UNAUTHORIZED, 'unauthenticated')) });
    const { res } = await post(shippingForm());
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });
});

describe('createOrder: 409 por código (misma página, estado real, claves y datos conservados)', () => {
  const blocked = (): Response => errorResponse(ST.CONFLICT, 'checkout_blocked', { issues: [{ product_id: otherProductId, status: 'out_of_stock' }] });
  const CASES: [string, () => Response, string, string | null, string | null][] = [
    ['checkout_blocked', blocked, checkoutConflictMessage({ code: 'checkout_blocked' }), 'Revisar mi carrito', '/carrito'],
    ['insufficient_stock', () => errorResponse(ST.CONFLICT, 'insufficient_stock', { product_ids: [productId] }), checkoutConflictMessage({ code: 'insufficient_stock' }), 'Revisar mi carrito', '/carrito'],
    ['empty_selection', () => errorResponse(ST.CONFLICT, 'empty_selection'), checkoutConflictMessage({ code: 'empty_selection' }), 'Revisar mi carrito', '/carrito'],
    ['too_many_pending_orders', () => errorResponse(ST.CONFLICT, 'too_many_pending_orders', { max: THREE }), checkoutConflictMessage({ code: 'too_many_pending_orders', max: THREE }), 'Ver mis pedidos', '/cuenta/pedidos?estado=por-pagar'],
    ['birth_date_required', () => errorResponse(ST.CONFLICT, 'birth_date_required'), checkoutConflictMessage({ code: 'birth_date_required' }), 'Ir a Mi cuenta', '/cuenta'],
    ['underage', () => errorResponse(ST.CONFLICT, 'underage'), checkoutConflictMessage({ code: 'underage' }), null, null],
    ['idempotency_conflict', () => errorResponse(ST.CONFLICT, 'idempotency_conflict'), checkoutConflictMessage({ code: 'idempotency_conflict' }), null, null],
  ];

  test.each(CASES)('«%s»: 409 con el texto traducido y el enlace correcto', async (_code, reply, message, label, href) => {
    const be = installCheckoutBackend({ override: failOrder(reply) });
    const { res, doc, html } = await post(shippingForm());
    expect(res.status).toBe(ST.CONFLICT);
    expect(cacheIsNoStore(res)).toBe(true);
    const alert = alertOf(doc, message);
    expect(alert, 'alerta con el mensaje').toBeDefined();
    if (label && href) expect(linksIn(alert)).toContainEqual({ href, label });
    else expect(linksIn(alert)).toEqual([]);
    expect(html).not.toContain(LEAK);
    expect(be.payPosts()).toHaveLength(NONE);
    expect(be.orders.size).toBe(NONE);
    expectNoCard({ res, doc, html });
  });

  test.each(CASES)('«%s»: conserva la misma order_key y pay_key y lo escrito (menos la tarjeta)', async (_code, reply) => {
    installCheckoutBackend({ override: failOrder(reply) });
    const { doc } = await post(shippingForm());
    expect(hidden(doc, 'order_key')).toBe(uuidA);
    expect(hidden(doc, 'pay_key')).toBe(uuidB);
    expect(hidden(doc, '_action')).toBe('confirm');
    expect(field(doc, 'recipient_name')?.getAttribute('value')).toBe(NAME);
    expect(field(doc, 'phone')?.getAttribute('value')).toBe(PHONE);
    expect(field(doc, 'department')?.getAttribute('value')).toBe('Lima');
    expect(field(doc, 'district')?.getAttribute('value')).toBe('Miraflores');
    expect(field(doc, 'address_line')?.getAttribute('value')).toBe('Av. Larco 123');
    expect(field(doc, 'reference')?.getAttribute('value')).toBe('Frente al parque');
    expect(doc.querySelector('input[name="delivery_method"][value="shipping"]')?.hasAttribute('checked')).toBe(true);
  });

  test('checkout_blocked: nombra los relojes afectados tomados del carrito (y solo esos)', async () => {
    installCheckoutBackend({ override: failOrder(blocked) });
    const { doc } = await post(shippingForm());
    const t = flat(text(alertOf(doc, checkoutConflictMessage({ code: 'checkout_blocked' }))));
    expect(t).toContain(NAME_B);
    expect(t).not.toContain('Aurelia');
  });

  test('insufficient_stock: nombra los relojes de product_ids; un id desconocido no rompe ni imprime «undefined»', async () => {
    installCheckoutBackend({ override: failOrder(() => errorResponse(ST.CONFLICT, 'insufficient_stock', { product_ids: [productId, uuidC] })) });
    const { doc, html } = await post(shippingForm());
    const t = flat(text(alertOf(doc, checkoutConflictMessage({ code: 'insufficient_stock' }))));
    expect(t).toContain('Aurelia');
    expect(t).not.toContain(NAME_B);
    ['undefined', 'null', 'NaN'].forEach((bad) => expect(html, bad).not.toContain(bad));
  });

  test('un 409 con código desconocido o sin el detalle que pide el texto → MSG_ACTION_INVALID (nunca el message del servidor)', async () => {
    await inSequence(
      [errorResponse(ST.CONFLICT, 'weird_code'), errorResponse(ST.CONFLICT, 'too_many_pending_orders'), errorResponse(ST.CONFLICT, 'too_many_pending_orders', { max: 'x' })],
      async (reply) => {
        installCheckoutBackend({ override: failOrder(() => reply.clone()) });
        const { res, doc, html } = await post(shippingForm());
        expect(res.status).toBe(ST.CONFLICT);
        expect(alertOf(doc, MSG_ACTION_INVALID)).toBeDefined();
        expect(html).not.toContain(LEAK);
        vi.unstubAllGlobals();
      },
    );
  });

  test('pickup_unavailable (recojo): 409 con el aviso, envío preseleccionado, nombre y teléfono conservados y la dirección vacía', async () => {
    const be = installCheckoutBackend({ override: failOrder(() => errorResponse(ST.CONFLICT, 'pickup_unavailable')) });
    const { res, doc } = await post(pickupForm());
    expect(res.status).toBe(ST.CONFLICT);
    expect(alertOf(doc, checkoutConflictMessage({ code: 'pickup_unavailable' }))).toBeDefined();
    expect(doc.querySelector('input[name="delivery_method"][value="shipping"]')?.hasAttribute('checked')).toBe(true);
    expect(doc.querySelector('input[name="delivery_method"][value="pickup"]')?.hasAttribute('checked')).toBe(false);
    expect(field(doc, 'recipient_name')?.getAttribute('value')).toBe(NAME);
    expect(field(doc, 'phone')?.getAttribute('value')).toBe(PHONE);
    ['department', 'province', 'district', 'address_line', 'reference'].forEach((n) => expect(field(doc, n)?.getAttribute('value') ?? '', n).toBe(''));
    const fs = doc.querySelector('fieldset[data-address-fields]')!;
    expect(fs.hasAttribute('hidden') || fs.hasAttribute('disabled')).toBe(false);
    expect(hidden(doc, 'order_key')).toBe(uuidA);
    expect(be.payPosts()).toHaveLength(NONE);
  });

  test('reenviar el formulario repintado tras un 409 (mismas claves) vuelve a usar la misma Idempotency-Key y no crea un segundo pedido', async () => {
    let first = true;
    const be = installCheckoutBackend({
      override: (c) => {
        if (!isOrderPost(c) || !first) return undefined;
        first = false;
        return errorResponse(ST.CONFLICT, 'idempotency_conflict');
      },
    });
    const painted = await post(shippingForm());
    const submitter = control(painted.doc.querySelector('main')!, 'Confirmar pedido')!;
    const { data } = submission(painted.doc, submitter);
    const again = await post({ ...Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)])), card_last4: '4242' });
    expect(again.res.status).toBe(ST.SEE_OTHER);
    expect(where(again.res)).toBe(CONFIRM);
    expect(be.orderPosts().map((c) => c.headers.get('idempotency-key'))).toEqual([uuidA, uuidA]);
    expect(be.orders.size).toBe(ONE);
    expect(be.attempts.size).toBe(ONE);
  });
});

describe('createOrder: 422, 5xx, forma inválida y 401', () => {
  const loc = (field2: string, method = 'shipping'): unknown[] => ['body', 'delivery', method, field2];

  test('422 de un campo: error junto a ese campo traducido por loc (nunca el message), MSG_FORM_INVALID y estado 422', async () => {
    const be = installCheckoutBackend({ override: failOrder(() => errorResponse(ST.UNPROCESSABLE, 'validation_error', [{ loc: loc('phone'), type: 'value_error', msg: LEAK }])) });
    const { res, doc, html } = await post(shippingForm());
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(mainText(doc)).toContain(DELIVERY_FIELD_MESSAGE.phone);
    expect(mainText(doc)).toContain(MSG_FORM_INVALID);
    expect(field(doc, 'phone')?.getAttribute('aria-invalid')).toBe('true');
    expect(field(doc, 'recipient_name')?.hasAttribute('aria-invalid')).toBe(false);
    expect(html).not.toContain(LEAK);
    expect(be.payPosts()).toHaveLength(NONE);
    expect(hidden(doc, 'order_key')).toBe(uuidA);
    expect(hidden(doc, 'pay_key')).toBe(uuidB);
    expect(field(doc, 'phone')?.getAttribute('value')).toBe(PHONE);
    expectNoCard({ res, doc, html });
  });

  test('422 «missing» o «string_too_short» → «Completa este campo.»; varios campos a la vez', async () => {
    installCheckoutBackend({
      override: failOrder(() =>
        errorResponse(ST.UNPROCESSABLE, 'validation_error', [
          { loc: loc('district'), type: 'missing', msg: LEAK },
          { loc: loc('address_line'), type: 'string_too_short', msg: LEAK },
          { loc: loc('province'), type: 'value_error', msg: LEAK },
        ]),
      ),
    });
    const { doc } = await post(shippingForm());
    const t = mainText(doc);
    expect(t.split(MSG_FIELD_REQUIRED).length - ONE).toBe(TWO);
    expect(t).toContain(DELIVERY_FIELD_MESSAGE.province);
    ['district', 'address_line', 'province'].forEach((n) => expect(field(doc, n)?.getAttribute('aria-invalid'), n).toBe('true'));
  });

  test('422 con un campo ajeno (total, header) o sin detalles: 422 y MSG_FORM_INVALID, ningún campo marcado y nada filtrado', async () => {
    await inSequence(
      [
        [{ loc: ['body', 'delivery', 'total'], type: 'value_error', msg: LEAK }],
        [{ loc: ['header', 'idempotency-key'], type: 'value_error', msg: LEAK }],
        null,
        'texto',
        [null, 'siete', { loc: 'x' }],
      ],
      async (details) => {
        installCheckoutBackend({ override: failOrder(() => errorResponse(ST.UNPROCESSABLE, 'validation_error', details)) });
        const { res, doc, html } = await post(shippingForm());
        expect(res.status).toBe(ST.UNPROCESSABLE);
        expect(mainText(doc)).toContain(MSG_FORM_INVALID);
        expect(doc.querySelector('main input[aria-invalid="true"]')).toBeNull();
        expect(html).not.toContain(LEAK);
        vi.unstubAllGlobals();
      },
    );
  });

  test.each(SERVER_ERRORS)('createOrder responde %i → 503 con MSG_UNAVAILABLE, claves y datos conservados y sin intentar el pago', async (status) => {
    const be = installCheckoutBackend({ override: failOrder(() => errorResponse(status, 'boom')) });
    const { res, doc, html } = await post(shippingForm());
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(hidden(doc, 'order_key')).toBe(uuidA);
    expect(hidden(doc, 'pay_key')).toBe(uuidB);
    expect(field(doc, 'recipient_name')?.getAttribute('value')).toBe(NAME);
    expect(be.payPosts()).toHaveLength(NONE);
    expectNoCard({ res, doc, html });
  });

  test('corte de red o respuesta con forma inválida al crear → 503 con MSG_UNAVAILABLE (nunca 500) y sin pago', async () => {
    await inSequence(
      [down, () => json({}), () => json({ id: 'no-es-uuid' }), () => json({ id: '../../admin', status: 'pendiente_pago' }, ST.CREATED), () => json(null, ST.CREATED), () => json('texto', ST.CREATED)],
      async (reply) => {
        const be = installCheckoutBackend({ override: failOrder(reply as () => Response) });
        const { res, doc, html } = await post(shippingForm());
        expect(res.status).toBe(ST.UNAVAILABLE);
        expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
        expect(res.headers.get('location')).toBeNull();
        expect(be.payPosts()).toHaveLength(NONE);
        expect(leaks(html)).toEqual([]);
        vi.unstubAllGlobals();
      },
    );
  });

  test('tras un 503 al crear, reenviar el formulario repintado usa la misma Idempotency-Key (no hay segundo pedido)', async () => {
    let first = true;
    const be = installCheckoutBackend({
      override: (c) => {
        if (!isOrderPost(c) || !first) return undefined;
        first = false;
        return errorResponse(ST.UNAVAILABLE, 'boom');
      },
    });
    const painted = await post(shippingForm());
    expect(painted.res.status).toBe(ST.UNAVAILABLE);
    const { data } = submission(painted.doc, control(painted.doc.querySelector('main')!, 'Confirmar pedido')!);
    const again = await post({ ...Object.fromEntries([...data.entries()].map(([k, v]) => [k, String(v)])), card_last4: '4242' });
    expect(where(again.res)).toBe(CONFIRM);
    expect(be.orderPosts().map((c) => c.headers.get('idempotency-key'))).toEqual([uuidA, uuidA]);
    expect(be.orders.size).toBe(ONE);
    expect(be.attempts.size).toBe(ONE);
  });

  test('401 al crear: cierra la sesión y redirige al ingreso; no se paga', async () => {
    const be = installCheckoutBackend({ override: failOrder(() => errorResponse(ST.UNAUTHORIZED, 'unauthenticated')) });
    const { res } = await post(shippingForm());
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
    expect(be.payPosts()).toHaveLength(NONE);
  });

  test('un 404 al crear se trata como la página 404 (sin filtrar nada)', async () => {
    installCheckoutBackend({ override: failOrder(() => errorResponse(ST.NOT_FOUND, 'not_found')) });
    const { res, html } = await post(shippingForm());
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(leaks(html)).toEqual([]);
  });
});

describe('validación local (422): no se crea ni se paga nada', () => {
  const noWrites = (be: ReturnType<typeof installCheckoutBackend>): void => {
    expect(be.nonReads()).toHaveLength(NONE);
    expect(be.orders.size).toBe(NONE);
  };

  test.each([[''], ['424'], ['42424'], ['abcd'], [PAN_DIGITS], [PAN_SPACED], ['4 242']])('card_last4 «%s»: 422, MSG_CARD_REQUIRED en el campo de tarjeta y ninguna escritura', async (last4) => {
    const be = installCheckoutBackend();
    const rendered = await post(shippingForm({ card_last4: last4 }));
    expect(rendered.res.status).toBe(ST.UNPROCESSABLE);
    const summary = rendered.doc.querySelector('[data-card-summary]')!;
    expect(summary.hasAttribute('hidden')).toBe(false);
    expect(flat(text(summary))).toBe(MSG_CARD_REQUIRED);
    expect(mainText(rendered.doc)).toContain(MSG_FORM_INVALID);
    noWrites(be);
    expectNoCard(rendered);
  });

  test('sin card_last4 (campo ausente): igual', async () => {
    const be = installCheckoutBackend();
    const { card_last4: _omitted, ...rest } = shippingForm();
    const rendered = await post(rest);
    expect(rendered.res.status).toBe(ST.UNPROCESSABLE);
    expect(flat(text(rendered.doc.querySelector('[data-card-summary]')))).toBe(MSG_CARD_REQUIRED);
    noWrites(be);
  });

  test.each(['recipient_name', 'phone', 'department', 'province', 'district', 'address_line'])('envío: «%s» vacío → 422, aviso junto al campo (aria-invalid) y ninguna escritura', async (name) => {
    const be = installCheckoutBackend();
    const rendered = await post(shippingForm({ [name]: '   ' }));
    expect(rendered.res.status).toBe(ST.UNPROCESSABLE);
    expect(field(rendered.doc, name)?.getAttribute('aria-invalid')).toBe('true');
    expect(mainText(rendered.doc)).toContain(MSG_FORM_INVALID);
    expect(cacheIsNoStore(rendered.res)).toBe(true);
    noWrites(be);
    expectNoCard(rendered);
  });

  test('un nombre demasiado largo → 422 en ese campo y se conserva lo escrito', async () => {
    const be = installCheckoutBackend();
    const long = 'a'.repeat(TOO_LONG_NAME);
    const rendered = await post(shippingForm({ recipient_name: long }));
    expect(rendered.res.status).toBe(ST.UNPROCESSABLE);
    expect(field(rendered.doc, 'recipient_name')?.getAttribute('aria-invalid')).toBe('true');
    noWrites(be);
  });

  test('delivery_method inválido o ausente → 422 sin escrituras (nunca un pedido con un método inventado)', async () => {
    await inSequence(['drone', '', 'SHIPPING'], async (method) => {
      const be = installCheckoutBackend();
      const rendered = await post(shippingForm({ delivery_method: method }));
      expect(rendered.res.status, method).toBe(ST.UNPROCESSABLE);
      noWrites(be);
      vi.unstubAllGlobals();
    });
  });

  test('recojo con nombre vacío → 422; la dirección vacía no es un error', async () => {
    const be = installCheckoutBackend();
    expect((await post(pickupForm({ recipient_name: '' }))).res.status).toBe(ST.UNPROCESSABLE);
    noWrites(be);
    expect((await post(pickupForm({ department: '', address_line: '' }))).res.status).toBe(ST.SEE_OTHER);
  });

  test('el repintado conserva lo escrito y las claves, y nunca la tarjeta; en recojo conserva el método elegido', async () => {
    installCheckoutBackend();
    const rendered = await post(shippingForm({ district: '', order_key: uuidB, pay_key: uuidC }));
    expect(hidden(rendered.doc, 'order_key')).toBe(uuidB);
    expect(hidden(rendered.doc, 'pay_key')).toBe(uuidC);
    expect(field(rendered.doc, 'recipient_name')?.getAttribute('value')).toBe(NAME);
    expect(field(rendered.doc, 'address_line')?.getAttribute('value')).toBe('Av. Larco 123');
    expectNoCard(rendered);
    const pickup = await post(pickupForm({ recipient_name: '' }));
    expect(pickup.doc.querySelector('input[name="delivery_method"][value="pickup"]')?.hasAttribute('checked')).toBe(true);
    expect(field(pickup.doc, 'phone')?.getAttribute('value')).toBe(PHONE);
  });

  test('claves no UUID en un repintado: se generan nuevas y válidas (nunca se refleja lo recibido)', async () => {
    installCheckoutBackend();
    const { doc, html } = await post(shippingForm({ recipient_name: '', order_key: HOSTILE, pay_key: 'abc' }));
    expect(hidden(doc, 'order_key')).toMatch(UUID_SHAPE);
    expect(hidden(doc, 'pay_key')).toMatch(UUID_SHAPE);
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(html).not.toContain('abc"');
  });

  test('texto hostil en los campos se repinta como valor, no como marcado', async () => {
    installCheckoutBackend();
    const { doc } = await post(shippingForm({ recipient_name: HOSTILE, district: '', reference: HOSTILE }));
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(field(doc, 'recipient_name')?.getAttribute('value')).toBe(HOSTILE);
  });

  test('un número de tarjeta pegado en un campo de entrega no se envía a pedidos como tarjeta y el repintado no lo conserva en card_last4', async () => {
    installCheckoutBackend();
    const rendered = await post(shippingForm({ card_last4: PAN_DIGITS, reference: PAN_DIGITS }));
    expect(rendered.res.status).toBe(ST.UNPROCESSABLE);
    expect(rendered.doc.querySelector('input[name="card_last4"]')?.getAttribute('value') ?? '').toBe('');
  });
});

describe('entradas hostiles que llegan hasta el repintado', () => {
  const HUGE = 20_000;

  test('un nombre de reloj hostil del carrito, citado como «afectado» en un 409, sale como texto', async () => {
    installCheckoutBackend({
      cart: checkoutCart({ items: [cartItem({ product_id: otherProductId, name: HOSTILE })], selected_count: ONE }),
      override: failOrder(blocked409),
    });
    const { doc, html } = await post(shippingForm());
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(html).toContain('Relojes afectados');
    expect(flat(text(doc.querySelector('main')))).toContain(HOSTILE);
  });

  test('un campo de 20 000 caracteres da 422 (nunca un 500) y no llega al API', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(shippingForm({ address_line: 'x'.repeat(HUGE), recipient_name: 'y'.repeat(HUGE) }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(be.nonReads()).toHaveLength(NONE);
  });

  test('caracteres de control en los campos viajan tal cual al backend, que es quien decide (422 por loc) y la página lo traduce', async () => {
    installCheckoutBackend({ override: failOrder(() => errorResponse(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['body', 'delivery', 'shipping', 'address_line'], type: 'value_error', msg: LEAK }])) });
    const { res, doc, html } = await post(shippingForm({ address_line: 'Av. Larco\u0000 123' }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(field(doc, 'address_line')?.getAttribute('aria-invalid')).toBe('true');
    expect(html).not.toContain(LEAK);
  });
});
