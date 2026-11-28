import { describe, expect, test } from 'vitest';
import { ApiError, toQueryString } from '../../src/lib/api/http';
import { cancelOrder, checkoutConflict, createOrder, getOrder, listOrders, notCancellable } from '../../src/lib/api/orders';
import {
  HOSTILE_ID,
  HTTP,
  ORDER_STATUSES,
  PICKUP,
  REMOVE,
  SHIPPING,
  apiError,
  cleanQuery,
  expectInvalidResponse,
  expectRejectedBeforeCall,
  expectSafeId,
  headerOf,
  keysOf,
  money,
  mutate,
  orderDetailBody,
  orderId,
  orderPageBody,
  orderSummaryBody,
  pickupDeliveryOut,
  productId,
  recorder,
  settle,
  uuidA,
  uuidB,
  wire,
} from '../helpers/purchase-api';

// T-081 · lib/api/orders.ts (STATUS ui §11.5.3; orders SPEC §7). Transporte simulado.
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FIFTY = 50;
const MAX_PENDING = 3;
const DELIVERY_ARG = 2;
const NUMERIC_KEY = 123456789;
const PATH = '/orders';
const SHIPPING_KEYS = ['address_line', 'delivery_method', 'department', 'district', 'phone', 'province', 'recipient_name', 'reference'];
const SHIPPING_REQUIRED = ['address_line', 'delivery_method', 'department', 'district', 'phone', 'province', 'recipient_name'];
const PICKUP_KEYS = ['delivery_method', 'phone', 'recipient_name'];
const HOSTILE_EXTRAS = { user_id: productId, total: money(ONE), subtotal: money(ONE), shipping: money(0), status: 'pagado', carrier: 'Olva', tracking_code: 'X1', pickup_store: { name: 'x' }, id: orderId };

type Delivery = Parameters<typeof createOrder>[typeof DELIVERY_ARG];
const create = (key: string, delivery: unknown) => (t: Parameters<typeof getOrder>[0]) => createOrder(t, key, delivery as Delivery);
const sentDelivery = (body: unknown) => (wire(body) as { delivery: Record<string, unknown> }).delivery;

describe('createOrder: petición', () => {
  test('POST /orders con Idempotency-Key y cuerpo {delivery} de envío; sin consulta', async () => {
    const { transport, last } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, SHIPPING);
    expect(last()).toMatchObject({ method: 'POST', path: PATH });
    expect(headerOf(last(), 'idempotency-key')).toBe(uuidA);
    expect(wire(last().body)).toEqual({ delivery: SHIPPING });
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('la clave se envía tal cual: dos operaciones con claves distintas llevan cabeceras distintas', async () => {
    const { transport, seen } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, SHIPPING);
    await createOrder(transport, uuidB, SHIPPING);
    expect(headerOf(seen[0], 'idempotency-key')).toBe(uuidA);
    expect(headerOf(seen[ONE], 'idempotency-key')).toBe(uuidB);
  });

  test('la misma clave se reenvía igual: el cliente no la renueva en un reintento', async () => {
    const { transport, seen } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, SHIPPING);
    await createOrder(transport, uuidA, SHIPPING);
    expect(headerOf(seen[0], 'idempotency-key')).toBe(headerOf(seen[ONE], 'idempotency-key'));
  });

  test('una clave UUID en mayúsculas se acepta y no se cambia', async () => {
    const upper = uuidA.toUpperCase();
    const { transport, last } = recorder(() => orderDetailBody());
    await createOrder(transport, upper, SHIPPING);
    expect(headerOf(last(), 'idempotency-key')).toBe(upper);
  });

  test('envío: el cuerpo trae solo las 8 claves de la lista cerrada', async () => {
    const { transport, last } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, SHIPPING);
    expect(keysOf(wire(last().body))).toEqual(['delivery']);
    expect(keysOf(sentDelivery(last().body))).toEqual(SHIPPING_KEYS);
  });

  test('envío sin referencia: viajan las 7 obligatorias y, si acaso, `reference` nulo', async () => {
    const { reference: _omit, ...withoutReference } = SHIPPING;
    const { transport, last } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, withoutReference as never);
    const d = sentDelivery(last().body);
    SHIPPING_REQUIRED.forEach((k) => expect(d, k).toHaveProperty(k));
    expect(Object.keys(d).filter((k) => !SHIPPING_KEYS.includes(k))).toEqual([]);
    if ('reference' in d) expect(d.reference === null || d.reference === undefined).toBe(true);
  });

  test('envío con `reference: null` es válido y no se convierte en texto', async () => {
    const { transport, last } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, { ...SHIPPING, reference: null });
    const d = sentDelivery(last().body);
    expect(d.reference ?? null).toBeNull();
  });

  test('recojo: solo delivery_method, recipient_name y phone', async () => {
    const { transport, last } = recorder(() => orderDetailBody({ delivery: pickupDeliveryOut() }));
    await createOrder(transport, uuidA, PICKUP);
    expect(sentDelivery(last().body)).toEqual(PICKUP);
    expect(keysOf(sentDelivery(last().body))).toEqual(PICKUP_KEYS);
  });

  test('recojo con campos de dirección en la entrada: ninguno viaja (lista cerrada por modalidad)', async () => {
    const dirty = { ...PICKUP, department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 123', reference: 'x' };
    const { transport, last } = recorder(() => orderDetailBody({ delivery: pickupDeliveryOut() }));
    await createOrder(transport, uuidA, dirty as never);
    expect(keysOf(sentDelivery(last().body))).toEqual(PICKUP_KEYS);
  });

  test.each([
    ['envío', SHIPPING, SHIPPING_KEYS],
    ['recojo', PICKUP, PICKUP_KEYS],
  ])('%s: ni importes, ni usuario, ni estado, ni transportista viajan aunque el llamador los pase', async (_m, input, allowed) => {
    const { transport, last } = recorder(() => orderDetailBody());
    await createOrder(transport, uuidA, { ...input, ...HOSTILE_EXTRAS } as never);
    expect(keysOf(wire(last().body))).toEqual(['delivery']);
    expect(keysOf(sentDelivery(last().body))).toEqual([...allowed].sort());
  });

  test('un campo hostil junto a `delivery` (en el nivel superior) tampoco viaja: no hay forma de pasarlo', async () => {
    const { transport, last } = recorder(() => orderDetailBody());
    const hostile = createOrder as unknown as (...a: unknown[]) => Promise<unknown>;
    await hostile(transport, uuidA, SHIPPING, { user_id: productId, total: money(ONE) });
    expect(keysOf(wire(last().body))).toEqual(['delivery']);
  });

  test('no modifica el objeto del llamador (aunque esté congelado)', async () => {
    const frozen = Object.freeze({ ...SHIPPING });
    const { transport } = recorder(() => orderDetailBody());
    await expect(createOrder(transport, uuidA, frozen)).resolves.toBeDefined();
    expect(frozen).toEqual(SHIPPING);
  });

  test('una modalidad desconocida no llega al servidor como tal (se rechaza o se normaliza)', async () => {
    const { transport, seen } = recorder(() => orderDetailBody());
    const out = await settle(() => createOrder(transport, uuidA, { ...SHIPPING, delivery_method: 'drone' } as never));
    if (!out.ok) return;
    expect(['shipping', 'pickup']).toContain(sentDelivery(seen[0].body).delivery_method);
  });

  test('devuelve el pedido del servidor (201) sin transformarlo', async () => {
    const body = orderDetailBody();
    const { transport } = recorder(() => body);
    await expect(createOrder(transport, uuidA, SHIPPING)).resolves.toEqual(body);
  });
});

const BAD_KEYS: [string, unknown][] = [
  ['vacía', ''],
  ['texto libre', 'not-a-uuid'],
  ['36 caracteres no hexadecimales', 'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz'],
  ['UUID sin guiones', '3b1f6c2e8a4d4e5b9c7a1d2e3f4a5b6c'],
  ['UUID con salto de línea final', `${uuidA}\n`],
  ['UUID con espacio inicial', ` ${uuidA}`],
  ['UUID con un carácter de más', `${uuidA}0`],
  ['UUID más inyección de cabecera', `${uuidA}\r\nX-Evil: 1`],
  ['UUID con 7 caracteres en el primer grupo', uuidA.slice(ONE)],
  ['undefined', undefined],
  ['nulo', null],
  ['número', NUMERIC_KEY],
  ['objeto', { id: uuidA }],
];

describe('createOrder: clave de idempotencia (D-047)', () => {
  test.each(BAD_KEYS)('clave %s → ApiError invalid_request y no llama', async (_n, key) => {
    await expectRejectedBeforeCall((t) => createOrder(t, key as never, SHIPPING));
  });

  test('con la clave inválida el error no repite la clave en el mensaje (no hay eco)', async () => {
    const e = await expectRejectedBeforeCall((t) => createOrder(t, `${uuidA}\r\nX-Evil: 1`, SHIPPING));
    expect(e.message).not.toContain('X-Evil');
  });
});

describe('listOrders', () => {
  test('sin filtros: GET /orders sin consulta ni cuerpo', async () => {
    const { transport, last } = recorder(() => orderPageBody());
    await listOrders(transport);
    expect(last()).toMatchObject({ method: 'GET', path: PATH });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('status repetido y página: ?page=2&status=pagado&status=en_preparacion (orden estable)', async () => {
    const { transport, last } = recorder(() => orderPageBody());
    await listOrders(transport, { status: ['pagado', 'en_preparacion'], page: TWO });
    expect(toQueryString(last().query ?? {})).toBe('page=2&status=pagado&status=en_preparacion');
  });

  test('page_size viaja y los 8 estados caben', async () => {
    const { transport, last } = recorder(() => orderPageBody());
    await listOrders(transport, { status: ORDER_STATUSES, page_size: FIFTY });
    const qs = new URLSearchParams(toQueryString(last().query ?? {}));
    expect(qs.getAll('status')).toEqual([...ORDER_STATUSES]);
    expect(qs.get('page_size')).toBe(String(FIFTY));
  });

  test('un arreglo `status` vacío no añade parámetro', async () => {
    const { transport, last } = recorder(() => orderPageBody());
    await listOrders(transport, { status: [] });
    expect(toQueryString(last().query ?? {})).toBe('');
  });

  test('lista cerrada: user_id, sort y q no viajan', async () => {
    const { transport, last } = recorder(() => orderPageBody());
    await listOrders(transport, { page: THREE, user_id: productId, sort: 'asc', q: 'x' } as never);
    expect(keysOf(cleanQuery(last().query))).toEqual(['page']);
  });

  test('devuelve la página del servidor sin transformarla', async () => {
    const body = orderPageBody();
    const { transport } = recorder(() => body);
    await expect(listOrders(transport)).resolves.toEqual(body);
  });

  test('una página vacía es válida', async () => {
    const empty = orderPageBody({ items: [], total: 0 });
    const { transport } = recorder(() => empty);
    await expect(listOrders(transport)).resolves.toEqual(empty);
  });
});

describe('getOrder y cancelOrder', () => {
  test('GET /orders/{id}: sin cuerpo, sin consulta, sin clave', async () => {
    const { transport, last } = recorder(() => orderDetailBody());
    await getOrder(transport, orderId);
    expect(last()).toMatchObject({ method: 'GET', path: `${PATH}/${orderId}` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('POST /orders/{id}/cancel sin cuerpo y sin Idempotency-Key', async () => {
    const { transport, last } = recorder(() => orderDetailBody({ status: 'cancelado', can_cancel: false }));
    await cancelOrder(transport, orderId);
    expect(last()).toMatchObject({ method: 'POST', path: `${PATH}/${orderId}/cancel` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('el id de pedido hostil no escapa de /orders (se rechaza o va codificado)', async () => {
    await expectSafeId((t, id) => getOrder(t, id), `${PATH}/`, '', HOSTILE_ID);
    await expectSafeId((t, id) => cancelOrder(t, id), `${PATH}/`, '/cancel', HOSTILE_ID);
  });

  test('devuelven el pedido del servidor', async () => {
    const body = orderDetailBody();
    const { transport } = recorder(() => body);
    await expect(getOrder(transport, orderId)).resolves.toEqual(body);
    await expect(cancelOrder(transport, orderId)).resolves.toEqual(body);
  });
});

test('ninguna petición de orders lleva identidad de usuario ni importes en ruta, consulta, cabeceras o cuerpo (RN-09, RN-10)', async () => {
  const { transport, seen } = recorder((req) => (req.method === 'GET' && req.path === PATH ? orderPageBody() : orderDetailBody()));
  await createOrder(transport, uuidA, PICKUP);
  await listOrders(transport, { status: ['pagado'] });
  await getOrder(transport, orderId);
  await cancelOrder(transport, orderId);
  const text = JSON.stringify(seen).toLowerCase();
  ['user_id', 'userid', 'customer', 'price', 'total', 'amount', 'authorization', 'cookie'].forEach((w) => expect(text, w).not.toContain(w));
});

// ---- RT-C5: forma de la respuesta ---------------------------------------------------------------------
const base = orderDetailBody();
const BAD_DETAIL: [string, unknown][] = [
  ['lines ausente', mutate(base, ['lines'], REMOVE)],
  ['lines nulo', mutate(base, ['lines'], null)],
  ['lines es un objeto', mutate(base, ['lines'], {})],
  ['delivery nulo', mutate(base, ['delivery'], null)],
  ['delivery ausente', mutate(base, ['delivery'], REMOVE)],
  ['status fuera de los 8', mutate(base, ['status'], 'bogus')],
  ['status en otra grafía', mutate(base, ['status'], 'PAGADO')],
  ['status ausente', mutate(base, ['status'], REMOVE)],
  ['total ausente', mutate(base, ['total'], REMOVE)],
  ['total.amount no numérico', mutate(base, ['total', 'amount'], '250000')],
  ['total.currency distinta de PEN', mutate(base, ['total', 'currency'], 'USD')],
  ['item_count es texto', mutate(base, ['item_count'], '2')],
  ['subtotal.amount no numérico', mutate(base, ['subtotal', 'amount'], 'x')],
  ['shipping ausente', mutate(base, ['shipping'], REMOVE)],
  ['línea con quantity de texto', mutate(base, ['lines', 0, 'quantity'], '2')],
  ['línea con unit_price no numérico', mutate(base, ['lines', 0, 'unit_price', 'amount'], 'x')],
  ['una línea nula', mutate(base, ['lines', 0], null)],
  ['history ausente', mutate(base, ['history'], REMOVE)],
  ['respuesta nula', null],
  ['respuesta sin cuerpo', undefined],
  ['respuesta de texto', 'ok'],
  ['respuesta es un arreglo', []],
];
const DETAIL_CALLS: [string, (t: Parameters<typeof getOrder>[0]) => Promise<unknown>][] = [
  ['createOrder', (t) => createOrder(t, uuidA, SHIPPING)],
  ['getOrder', (t) => getOrder(t, orderId)],
  ['cancelOrder', (t) => cancelOrder(t, orderId)],
];

describe.each(DETAIL_CALLS)('%s valida la forma del pedido', (_name, run) => {
  test.each(BAD_DETAIL)('%s → ApiError(0, invalid_response)', async (_label, reply) => {
    await expectInvalidResponse(run, reply);
  });

  test.each(ORDER_STATUSES)('el estado %s es válido', async (status) => {
    const body = orderDetailBody({ status });
    const { transport } = recorder(() => body);
    await expect(run(transport)).resolves.toEqual(body);
  });

  test('un pedido de recojo con boutique, reembolso y campos nulos es válido', async () => {
    const body = orderDetailBody({
      status: 'cancelado',
      delivery: pickupDeliveryOut(),
      refund: { amount: money(ONE), at: '2026-11-28T12:00:00Z' },
      expires_at: null,
      expires_in_seconds: null,
      can_cancel: false,
    });
    const { transport } = recorder(() => body);
    await expect(run(transport)).resolves.toEqual(body);
  });
});

const page = orderPageBody();
const BAD_PAGE: [string, unknown][] = [
  ['items ausente', mutate(page, ['items'], REMOVE)],
  ['items nulo', mutate(page, ['items'], null)],
  ['total es texto', mutate(page, ['total'], '1')],
  ['page es texto', mutate(page, ['page'], '1')],
  ['page_size ausente', mutate(page, ['page_size'], REMOVE)],
  ['status de un resumen desconocido', mutate(page, ['items', 0, 'status'], 'bogus')],
  ['total.amount de un resumen no numérico', mutate(page, ['items', 0, 'total', 'amount'], 'x')],
  ['un resumen nulo', mutate(page, ['items', 0], null)],
  ['respuesta nula', null],
  ['respuesta de texto', 'ok'],
];

describe('listOrders valida la forma de la página', () => {
  test.each(BAD_PAGE)('%s → ApiError(0, invalid_response)', async (_label, reply) => {
    await expectInvalidResponse((t) => listOrders(t), reply);
  });

  test.each(ORDER_STATUSES)('un resumen con estado %s es válido', async (status) => {
    const body = orderPageBody({ items: [orderSummaryBody({ status })] });
    const { transport } = recorder(() => body);
    await expect(listOrders(transport)).resolves.toEqual(body);
  });
});

// ---- 409 tipados --------------------------------------------------------------------------------------
describe('checkoutConflict', () => {
  const issues = [
    { product_id: productId, status: 'out_of_stock' },
    { product_id: orderId, status: 'unavailable' },
  ];

  test.each(['empty_selection', 'pickup_unavailable', 'idempotency_conflict', 'birth_date_required', 'underage'])('%s se reconoce sin details', (code) => {
    expect(checkoutConflict(apiError(HTTP.conflict, code))).toEqual({ code });
  });

  test('checkout_blocked trae los issues con product_id y status', () => {
    expect(checkoutConflict(apiError(HTTP.conflict, 'checkout_blocked', { issues }))).toEqual({ code: 'checkout_blocked', issues });
  });

  test('insufficient_stock trae los product_ids', () => {
    expect(checkoutConflict(apiError(HTTP.conflict, 'insufficient_stock', { product_ids: [productId, orderId] }))).toEqual({
      code: 'insufficient_stock',
      product_ids: [productId, orderId],
    });
  });

  test('too_many_pending_orders trae max', () => {
    expect(checkoutConflict(apiError(HTTP.conflict, 'too_many_pending_orders', { max: MAX_PENDING }))).toEqual({ code: 'too_many_pending_orders', max: MAX_PENDING });
  });

  test.each([
    ['401', apiError(HTTP.unauthorized, 'unauthorized')],
    ['401 con un código de 409', apiError(HTTP.unauthorized, 'underage')],
    ['403', apiError(HTTP.forbidden, 'forbidden')],
    ['404', apiError(HTTP.notFound, 'not_found')],
    ['422 de la entrega', apiError(HTTP.invalid, 'validation_error', [{ loc: ['body', 'delivery', 'shipping', 'phone'], msg: 'x', type: 'value_error' }])],
    ['422 con un código de 409', apiError(HTTP.invalid, 'empty_selection')],
    ['500', apiError(HTTP.server, 'internal_error')],
    ['503', apiError(HTTP.unavailable, 'auth_unavailable')],
    ['409 con código ajeno', apiError(HTTP.conflict, 'something_else')],
    ['409 de otra operación (not_cancellable)', apiError(HTTP.conflict, 'not_cancellable', { status: 'pagado' })],
    ['409 de pagos', apiError(HTTP.conflict, 'order_already_paid')],
    ['red', new ApiError(0, 'network', 'sin conexión')],
  ])('devuelve null con %s', (_n, e) => {
    expect(checkoutConflict(e)).toBeNull();
  });

  test.each([
    ['too_many_pending_orders', null],
    ['too_many_pending_orders', { max: '3' }],
    ['insufficient_stock', null],
    ['insufficient_stock', { product_ids: 'x' }],
    ['checkout_blocked', null],
    ['checkout_blocked', { issues: 'x' }],
  ])('%s con details mal formados (%j) no inventa datos: es null o el campo es del tipo correcto', (code, details) => {
    const r = checkoutConflict(apiError(HTTP.conflict, code, details)) as Record<string, unknown> | null;
    if (r === null) return;
    expect(r.code).toBe(code);
    if ('max' in r && r.max !== undefined) expect(typeof r.max).toBe('number');
    if ('product_ids' in r && r.product_ids !== undefined) expect(Array.isArray(r.product_ids)).toBe(true);
    if ('issues' in r && r.issues !== undefined) expect(Array.isArray(r.issues)).toBe(true);
  });
});

describe('notCancellable', () => {
  test.each(ORDER_STATUSES)('409 not_cancellable con status %s devuelve {status}', (status) => {
    expect(notCancellable(apiError(HTTP.conflict, 'not_cancellable', { status }))).toEqual({ status });
  });

  test.each([
    ['409 con otro código', apiError(HTTP.conflict, 'insufficient_stock', { status: 'pagado' })],
    ['401', apiError(HTTP.unauthorized, 'unauthorized')],
    ['404', apiError(HTTP.notFound, 'not_found')],
    ['422', apiError(HTTP.invalid, 'validation_error')],
    ['422 con el código de 409', apiError(HTTP.invalid, 'not_cancellable', { status: 'pagado' })],
    ['500', apiError(HTTP.server, 'internal_error')],
    ['500 con el código de 409', apiError(HTTP.server, 'not_cancellable', { status: 'pagado' })],
    ['red', new ApiError(0, 'network', 'sin conexión')],
  ])('devuelve null con %s', (_n, e) => {
    expect(notCancellable(e)).toBeNull();
  });

  test.each([
    ['sin details', null],
    ['status desconocido', { status: 'bogus' }],
    ['status de texto libre', { status: '<script>' }],
    ['details de texto', 'pagado'],
  ])('con %s no inventa un estado: es null o el status es uno de los 8', (_n, details) => {
    const r = notCancellable(apiError(HTTP.conflict, 'not_cancellable', details));
    if (r !== null) expect(ORDER_STATUSES).toContain(r.status);
  });

  test('createOrder propaga un 409 sin envolverlo para que la página lo tipifique', async () => {
    const boom = apiError(HTTP.conflict, 'too_many_pending_orders', { max: MAX_PENDING });
    const { transport } = recorder(() => {
      throw boom;
    });
    const out = await settle(() => create(uuidA, SHIPPING)(transport));
    expect(out).toEqual({ ok: false, error: boom });
    expect(checkoutConflict((out as { error: ApiError }).error)).toEqual({ code: 'too_many_pending_orders', max: MAX_PENDING });
  });
});
