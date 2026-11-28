import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError } from '../../src/lib/api/http';
import { serverTransport } from '../../src/lib/api/server';
import { addToCart, getCart, removeFromCart, updateCartItem } from '../../src/lib/api/cart';
import { addToWishlist, getWishlist, removeFromWishlist } from '../../src/lib/api/wishlist';
import { cancelOrder, createOrder, getOrder, listOrders } from '../../src/lib/api/orders';
import { getOrderPayments, payOrder } from '../../src/lib/api/payments';
import { errRes, jsonRes, stubFetch } from '../helpers/t144';
import {
  ERROR_STATUSES,
  HTTP,
  PICKUP,
  SHIPPING,
  attemptBody,
  cartBody,
  orderDetailBody,
  orderId,
  orderPageBody,
  orderPaymentsBody,
  productId,
  settle,
  uuidA,
  uuidB,
  wishlistBody,
} from '../helpers/purchase-api';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-061 · T-081 · T-097 · los clientes con el transporte REAL del servidor y un `fetch` falso (sin red):
// lo que sale por la red (URL, cabeceras, cuerpo), cómo se convierten los errores y que nada se reintenta.
const ONE = 1;
const TWO = 2;
const LAST4 = '4242';
const CREATED = 201;
const BASE = 'http://api.test:8000/api/v1';
const fakeBearer = 'abc.def.ghi';
const TRACE = 'Traceback (most recent call last):\n  File "/srv/valmont/modules/orders/service.py", line 88, in create\n    raise RuntimeError("boom")\nRuntimeError: boom';
const TRACE_MARKERS = ['Traceback', '/srv/valmont', 'service.py', 'RuntimeError'];
const IDEMPOTENT = new Set(['createOrder', 'payOrder']);

afterEach(() => vi.unstubAllGlobals());

type T = ReturnType<typeof serverTransport>;
const CALLS: [string, (t: T) => Promise<unknown>, unknown][] = [
  ['getCart', (t) => getCart(t), cartBody()],
  ['addToCart', (t) => addToCart(t, productId), cartBody()],
  ['updateCartItem', (t) => updateCartItem(t, productId, { quantity: TWO }), cartBody()],
  ['removeFromCart', (t) => removeFromCart(t, productId), cartBody()],
  ['getWishlist', (t) => getWishlist(t), wishlistBody()],
  ['addToWishlist', (t) => addToWishlist(t, productId), wishlistBody()],
  ['removeFromWishlist', (t) => removeFromWishlist(t, productId), wishlistBody()],
  ['createOrder', (t) => createOrder(t, uuidA, SHIPPING), orderDetailBody()],
  ['listOrders', (t) => listOrders(t, { status: ['pagado'] }), orderPageBody()],
  ['getOrder', (t) => getOrder(t, orderId), orderDetailBody()],
  ['cancelOrder', (t) => cancelOrder(t, orderId), orderDetailBody()],
  ['payOrder', (t) => payOrder(t, orderId, uuidB, LAST4), attemptBody()],
  ['getOrderPayments', (t) => getOrderPayments(t, orderId), orderPaymentsBody()],
];

describe('lo que sale por la red', () => {
  test.each(CALLS)('%s: Idempotency-Key solo en crear pedido y pagar; nunca Cookie ni identidad', async (name, run, reply) => {
    const calls = stubFetch(() => jsonRes(reply));
    await run(serverTransport({ accessToken: fakeBearer }));
    expect(calls).toHaveLength(ONE);
    const [call] = calls;
    expect(call.headers.get('idempotency-key') !== null, name).toBe(IDEMPOTENT.has(name));
    expect(call.headers.get('cookie')).toBeNull();
    expect(call.headers.get('authorization')).toBe(`Bearer ${fakeBearer}`);
    expect(call.url.startsWith(BASE), call.url).toBe(true);
    expect(`${call.url} ${String(call.body ?? '')}`.toLowerCase()).not.toContain('user_id');
  });

  test('crear pedido: la cabecera lleva la clave, el cuerpo es JSON {delivery} y la URL es /orders', async () => {
    const calls = stubFetch(() => jsonRes(orderDetailBody(), CREATED));
    await createOrder(serverTransport(), uuidA, PICKUP);
    expect(calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/orders` });
    expect(calls[0].headers.get('idempotency-key')).toBe(uuidA);
    expect(calls[0].headers.get('content-type')).toBe('application/json');
    expect(JSON.parse(String(calls[0].body))).toEqual({ delivery: PICKUP });
  });

  test('pagar: el cuerpo en la red es exactamente {"card_last4":"4242"} y la clave va en la cabecera', async () => {
    const calls = stubFetch(() => jsonRes(attemptBody(), CREATED));
    await payOrder(serverTransport(), orderId, uuidA, LAST4);
    expect(calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/payments/orders/${orderId}/attempts` });
    expect(calls[0].body).toBe(`{"card_last4":"${LAST4}"}`);
    expect(calls[0].headers.get('idempotency-key')).toBe(uuidA);
  });

  test('listar pedidos: consulta con status repetido y en orden estable', async () => {
    const calls = stubFetch(() => jsonRes(orderPageBody()));
    await listOrders(serverTransport(), { status: ['pagado', 'en_preparacion'], page: TWO });
    expect(calls[0].url).toBe(`${BASE}/orders?page=2&status=pagado&status=en_preparacion`);
    expect(calls[0].body).toBeUndefined();
  });

  test('cancelar: POST sin cuerpo y sin Content-Type', async () => {
    const calls = stubFetch(() => jsonRes(orderDetailBody({ status: 'cancelado' })));
    await cancelOrder(serverTransport(), orderId);
    expect(calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/orders/${orderId}/cancel` });
    expect(calls[0].body).toBeUndefined();
  });

  test('un id de producto hostil queda codificado en la URL real', async () => {
    const calls = stubFetch(() => jsonRes(cartBody()));
    const out = await settle(() => removeFromCart(serverTransport(), '../x?y=1#z'));
    if (out.ok) expect(calls[0].url).toBe(`${BASE}/cart/items/${encodeURIComponent('../x?y=1#z')}`);
    else expect(calls).toHaveLength(0);
  });
});

const WITH_STATUS = (statuses: readonly number[]) =>
  CALLS.flatMap(([name, run]) => statuses.map((status) => [`${name} · ${status}`, run, status] as const));
const PHONE_DETAILS = [{ loc: ['body', 'delivery', 'shipping', 'phone'], msg: 'x', type: 'value_error' }];

describe('errores del servidor: ApiError con status y code, sin trazas', () => {
  test.each(WITH_STATUS(ERROR_STATUSES))('%s → ApiError con status, code y details, sin reintentar', async (_label, run, status) => {
    const calls = stubFetch(() => errRes(status, `code_${status}`, PHONE_DETAILS));
    const out = await settle(() => run(serverTransport()));
    expect(out.ok).toBe(false);
    const e = (out as { error: ApiError }).error;
    expect(e).toBeInstanceOf(ApiError);
    expect({ status: e.status, code: e.code, details: e.details }).toEqual({ status, code: `code_${status}`, details: PHONE_DETAILS });
    expect(calls).toHaveLength(ONE);
  });

  test.each(WITH_STATUS([HTTP.server, HTTP.unavailable]))('%s con una traza en texto plano → code invalid_response, sin filtrar la traza', async (_label, run, status) => {
    stubFetch(() => new Response(TRACE, { status, headers: { 'content-type': 'text/plain' } }));
    const out = await settle(() => run(serverTransport()));
    const e = (out as { error: ApiError }).error;
    expect(e).toBeInstanceOf(ApiError);
    expect({ status: e.status, code: e.code }).toEqual({ status, code: 'invalid_response' });
    const text = `${e.message} ${JSON.stringify(e.details)} ${JSON.stringify({ ...e })}`;
    TRACE_MARKERS.forEach((m) => expect(text, m).not.toContain(m));
  });

  test('un 500 con JSON que no sigue el formato de error (trazas en `detail`) no filtra el texto', async () => {
    stubFetch(() => jsonRes({ detail: TRACE, traceback: TRACE }, HTTP.server));
    const out = await settle(() => createOrder(serverTransport(), uuidA, SHIPPING));
    const e = (out as { error: ApiError }).error;
    expect({ status: e.status, code: e.code }).toEqual({ status: HTTP.server, code: 'invalid_response' });
    TRACE_MARKERS.forEach((m) => expect(`${e.message} ${JSON.stringify({ ...e })}`).not.toContain(m));
  });

  test('una caída de red se convierte en ApiError(0, network) sin detalles del fallo', async () => {
    stubFetch(() => {
      throw new TypeError('connect ECONNREFUSED 10.0.0.5:8000 /srv/valmont');
    });
    const out = await settle(() => payOrder(serverTransport(), orderId, uuidA, LAST4));
    const e = (out as { error: ApiError }).error;
    expect({ status: e.status, code: e.code }).toEqual({ status: 0, code: 'network' });
    expect(`${e.message} ${JSON.stringify({ ...e })}`).not.toContain('ECONNREFUSED');
  });
});

describe('sin reintentos en las escrituras', () => {
  test('crear pedido con 503: un solo fetch', async () => {
    const calls = stubFetch(() => errRes(HTTP.unavailable, 'auth_unavailable'));
    await settle(() => createOrder(serverTransport(), uuidA, SHIPPING));
    expect(calls).toHaveLength(ONE);
  });

  test('pagar con la pasarela caída: un solo fetch y el error conserva el código', async () => {
    const calls = stubFetch(() => errRes(HTTP.unavailable, 'payment_gateway_unavailable'));
    const out = await settle(() => payOrder(serverTransport(), orderId, uuidA, LAST4));
    expect(calls).toHaveLength(ONE);
    expect((out as { error: ApiError }).error.code).toBe('payment_gateway_unavailable');
  });

  test('un pago rechazado llega como 201 y es un resultado: un solo fetch, sin excepción', async () => {
    const calls = stubFetch(() => jsonRes(attemptBody({ status: 'rejected', failure_code: 'insufficient_funds' }), CREATED));
    const out = await settle(() => payOrder(serverTransport(), orderId, uuidA, LAST4));
    expect(out.ok).toBe(true);
    expect(calls).toHaveLength(ONE);
  });

  test('repetir la clave (200 con el intento original) también es un resultado', async () => {
    stubFetch(() => jsonRes(attemptBody()));
    await expect(payOrder(serverTransport(), orderId, uuidA, LAST4)).resolves.toEqual(attemptBody());
  });
});
