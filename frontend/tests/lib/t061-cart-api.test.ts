import { describe, expect, test } from 'vitest';
import { addToCart, cartConflict, getCart, removeFromCart, updateCartItem } from '../../src/lib/api/cart';
import { ApiError } from '../../src/lib/api/http';
import {
  CART_LINE_STATUSES,
  HOSTILE_ID,
  HTTP,
  REMOVE,
  cartBody,
  cartItem,
  cleanQuery,
  expectInvalidResponse,
  expectRejectedBeforeCall,
  expectSafeId,
  apiError,
  headerOf,
  keysOf,
  money,
  mutate,
  otherProductId,
  productId,
  recorder,
  settle,
  unavailableCartItem,
  wire,
} from '../helpers/purchase-api';

// T-061 · lib/api/cart.ts (STATUS ui §11.5.3; cart SPEC §7). Transporte simulado: método, ruta, consulta y cuerpo exactos.
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const MAX_LINES = 20;
const BIG_TOTAL = 999999;
const PATH = '/cart';
const ITEMS = '/cart/items';

describe('getCart', () => {
  test('GET /cart sin cuerpo, sin consulta y sin cabeceras propias', async () => {
    const { transport, seen } = recorder(() => cartBody());
    await getCart(transport);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: PATH });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
    expect(headerOf(seen[0], 'idempotency-key')).toBeUndefined();
  });

  test('devuelve el carrito del servidor tal cual, con los importes del servidor', async () => {
    const body = cartBody();
    const { transport } = recorder(() => body);
    await expect(getCart(transport)).resolves.toEqual(body);
  });

  test('un carrito vacío es válido', async () => {
    const empty = cartBody({ items: [], item_count: 0, selected_count: 0, total: money(0), can_checkout: false });
    const { transport } = recorder(() => empty);
    await expect(getCart(transport)).resolves.toEqual(empty);
  });

  test('un artículo retirado, con casi todo anulable en nulo, se acepta (no se estrecha el contrato)', async () => {
    const body = cartBody({ items: [unavailableCartItem()] });
    const { transport } = recorder(() => body);
    await expect(getCart(transport)).resolves.toEqual(body);
  });

  test.each(CART_LINE_STATUSES)('el estado de línea %s es válido', async (status) => {
    const body = cartBody({ items: [cartItem({ status })] });
    const { transport } = recorder(() => body);
    await expect(getCart(transport)).resolves.toEqual(body);
  });

  test('un error del transporte se propaga sin envolver (misma instancia)', async () => {
    const boom = apiError(HTTP.unauthorized, 'unauthorized');
    const { transport } = recorder(() => {
      throw boom;
    });
    await expect(getCart(transport)).rejects.toBe(boom);
  });
});

describe('addToCart', () => {
  test('POST /cart/items con {product_id, quantity: 1} por defecto y nada más', async () => {
    const { transport, last } = recorder(() => cartBody());
    await addToCart(transport, productId);
    expect(last()).toMatchObject({ method: 'POST', path: ITEMS });
    expect(wire(last().body)).toEqual({ product_id: productId, quantity: ONE });
    expect(cleanQuery(last().query)).toEqual({});
  });

  test.each([ONE, THREE, FIVE])('la cantidad %i viaja tal cual, sin recortarla ni sumarla', async (quantity) => {
    const { transport, last } = recorder(() => cartBody());
    await addToCart(transport, productId, quantity);
    expect(wire(last().body)).toEqual({ product_id: productId, quantity });
  });

  test('el cuerpo solo tiene claves de la lista cerrada: un parámetro de más (precio, usuario) no viaja', async () => {
    const { transport, last } = recorder(() => cartBody());
    const hostile = addToCart as unknown as (...a: unknown[]) => Promise<unknown>;
    await hostile(transport, productId, TWO, { user_id: otherProductId, unit_price: money(ONE), selected: false, total: money(ONE) });
    expect(keysOf(wire(last().body))).toEqual(['product_id', 'quantity']);
  });

  test('no envía Idempotency-Key ni credenciales: el contrato no las declara', async () => {
    const { transport, last } = recorder(() => cartBody());
    await addToCart(transport, productId);
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
    expect(headerOf(last(), 'authorization')).toBeUndefined();
    expect(headerOf(last(), 'cookie')).toBeUndefined();
  });

  test('devuelve el carrito resultante', async () => {
    const body = cartBody();
    const { transport } = recorder(() => body);
    await expect(addToCart(transport, productId)).resolves.toEqual(body);
  });

  test('el id de producto hostil nunca cambia la ruta (se rechaza o se codifica)', async () => {
    const { transport, seen } = recorder(() => cartBody());
    const out = await settle(() => addToCart(transport, HOSTILE_ID));
    // En el cuerpo no hay ruta que alterar: o viaja como valor o se rechaza antes de llamar.
    if (out.ok) expect(seen[0].path).toBe(ITEMS);
    else expect((out.error as ApiError).code).toBe('invalid_request');
  });
});

describe('updateCartItem', () => {
  test('PATCH /cart/items/{id} con solo `quantity` cuando solo cambia la cantidad', async () => {
    const { transport, last } = recorder(() => cartBody());
    await updateCartItem(transport, productId, { quantity: THREE });
    expect(last()).toMatchObject({ method: 'PATCH', path: `${ITEMS}/${productId}` });
    expect(wire(last().body)).toEqual({ quantity: THREE });
  });

  test('`selected: false` viaja: un valor falso no se descarta como "vacío"', async () => {
    const { transport, last } = recorder(() => cartBody());
    await updateCartItem(transport, productId, { selected: false });
    expect(wire(last().body)).toEqual({ selected: false });
  });

  test('`selected: true` viaja solo', async () => {
    const { transport, last } = recorder(() => cartBody());
    await updateCartItem(transport, productId, { selected: true });
    expect(wire(last().body)).toEqual({ selected: true });
  });

  test('con las dos claves viajan las dos', async () => {
    const { transport, last } = recorder(() => cartBody());
    await updateCartItem(transport, productId, { quantity: TWO, selected: false });
    expect(wire(last().body)).toEqual({ quantity: TWO, selected: false });
  });

  test.each([
    ['objeto vacío', {}],
    ['claves en undefined', { quantity: undefined, selected: undefined }],
    ['solo claves ajenas', { user_id: otherProductId, unit_price: money(ONE) }],
  ])('sin ningún campo (%s) lanza invalid_request y no llama', async (_n, changes) => {
    await expectRejectedBeforeCall((t) => updateCartItem(t, productId, changes as never));
  });

  test('lista cerrada: user_id, precios, product_id y sku no viajan aunque el llamador los pase', async () => {
    const { transport, last } = recorder(() => cartBody());
    const hostile = { quantity: TWO, selected: true, user_id: otherProductId, unit_price: money(ONE), subtotal: money(ONE), product_id: otherProductId, sku: 'X' } as never;
    await updateCartItem(transport, productId, hostile);
    expect(keysOf(wire(last().body))).toEqual(['quantity', 'selected']);
  });

  test('no envía Idempotency-Key', async () => {
    const { transport, last } = recorder(() => cartBody());
    await updateCartItem(transport, productId, { quantity: ONE });
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('el id va codificado en la ruta (o se rechaza): no puede escapar de /cart/items ni añadir consulta', async () => {
    await expectSafeId((t, id) => updateCartItem(t, id, { quantity: ONE }), `${ITEMS}/`, '', HOSTILE_ID);
  });
});

describe('removeFromCart', () => {
  test('DELETE /cart/items/{id} sin cuerpo ni consulta', async () => {
    const { transport, last } = recorder(() => cartBody());
    await removeFromCart(transport, productId);
    expect(last()).toMatchObject({ method: 'DELETE', path: `${ITEMS}/${productId}` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('el id va codificado en la ruta (o se rechaza)', async () => {
    await expectSafeId((t, id) => removeFromCart(t, id), `${ITEMS}/`, '', HOSTILE_ID);
  });

  test('devuelve el carrito resultante', async () => {
    const body = cartBody({ items: [], item_count: 0, selected_count: 0, total: money(0), can_checkout: false });
    const { transport } = recorder(() => body);
    await expect(removeFromCart(transport, productId)).resolves.toEqual(body);
  });
});

// ---- RT-C5: forma de la respuesta ---------------------------------------------------------------------
const base = cartBody();
const BAD_SHAPES: [string, unknown][] = [
  ['items ausente', mutate(base, ['items'], REMOVE)],
  ['items nulo', mutate(base, ['items'], null)],
  ['items es un objeto', mutate(base, ['items'], {})],
  ['items es texto', mutate(base, ['items'], 'x')],
  ['item_count es texto', mutate(base, ['item_count'], '2')],
  ['selected_count ausente', mutate(base, ['selected_count'], REMOVE)],
  ['total ausente', mutate(base, ['total'], REMOVE)],
  ['total nulo', mutate(base, ['total'], null)],
  ['total.amount no numérico', mutate(base, ['total', 'amount'], '250000')],
  ['total.currency distinta de PEN', mutate(base, ['total', 'currency'], 'USD')],
  ['status desconocido', mutate(base, ['items', 0, 'status'], 'bogus')],
  ['status ausente', mutate(base, ['items', 0, 'status'], REMOVE)],
  ['status en otra grafía', mutate(base, ['items', 0, 'status'], 'OK')],
  ['quantity es texto', mutate(base, ['items', 0, 'quantity'], '2')],
  ['max_quantity es texto', mutate(base, ['items', 0, 'max_quantity'], '5')],
  ['unit_price.amount no numérico', mutate(base, ['items', 0, 'unit_price', 'amount'], 'abc')],
  ['subtotal.amount no numérico', mutate(base, ['items', 0, 'subtotal', 'amount'], null)],
  ['un artículo nulo', mutate(base, ['items', 0], null)],
  ['respuesta nula', null],
  ['respuesta sin cuerpo', undefined],
  ['respuesta de texto', 'ok'],
  ['respuesta es un arreglo', []],
  ['respuesta es un número', BIG_TOTAL],
];
const CALLS: [string, (t: Parameters<typeof getCart>[0]) => Promise<unknown>][] = [
  ['getCart', (t) => getCart(t)],
  ['addToCart', (t) => addToCart(t, productId)],
  ['updateCartItem', (t) => updateCartItem(t, productId, { quantity: TWO })],
  ['removeFromCart', (t) => removeFromCart(t, productId)],
];

describe.each(CALLS)('%s valida la forma de la respuesta', (_name, run) => {
  test.each(BAD_SHAPES)('%s → ApiError(0, invalid_response)', async (_label, reply) => {
    await expectInvalidResponse(run, reply);
  });
});

// ---- 409 tipado ----------------------------------------------------------------------------------------
describe('cartConflict', () => {
  test('quantity_limit y out_of_stock se distinguen por `code`', () => {
    expect(cartConflict(apiError(HTTP.conflict, 'quantity_limit', { max_quantity: FIVE }))).toMatchObject({ code: 'quantity_limit' });
    expect(cartConflict(apiError(HTTP.conflict, 'out_of_stock', { max_quantity: 0 }))).toMatchObject({ code: 'out_of_stock' });
  });

  test('insufficient_stock trae max_quantity', () => {
    expect(cartConflict(apiError(HTTP.conflict, 'insufficient_stock', { max_quantity: TWO }))).toEqual({ code: 'insufficient_stock', max_quantity: TWO });
  });

  test('cart_full trae max_lines', () => {
    expect(cartConflict(apiError(HTTP.conflict, 'cart_full', { max_lines: MAX_LINES }))).toEqual({ code: 'cart_full', max_lines: MAX_LINES });
  });

  test.each([
    ['401 no autenticado', apiError(HTTP.unauthorized, 'unauthorized')],
    ['401 con un código de 409', apiError(HTTP.unauthorized, 'insufficient_stock', { max_quantity: ONE })],
    ['404 sin artículo', apiError(HTTP.notFound, 'not_found')],
    ['404 con un código de 409', apiError(HTTP.notFound, 'quantity_limit', { max_quantity: FIVE })],
    ['422 de validación', apiError(HTTP.invalid, 'validation_error', [{ loc: ['body', 'quantity'], msg: 'x', type: 'less_than_equal' }])],
    ['422 con un código de 409', apiError(HTTP.invalid, 'cart_full', { max_lines: MAX_LINES })],
    ['500', apiError(HTTP.server, 'internal_error')],
    ['500 con un código de 409', apiError(HTTP.server, 'out_of_stock', { max_quantity: 0 })],
    ['503', apiError(HTTP.unavailable, 'auth_unavailable')],
    ['409 con un código ajeno', apiError(HTTP.conflict, 'something_else')],
    ['409 de otro módulo (wishlist_full)', apiError(HTTP.conflict, 'wishlist_full', { max_items: FIVE })],
    ['red', new ApiError(0, 'network', 'sin conexión')],
    ['respuesta no válida', new ApiError(0, 'invalid_response', 'x')],
  ])('devuelve null con %s', (_n, e) => {
    expect(cartConflict(e)).toBeNull();
  });

  test.each([
    ['sin details', null],
    ['details de texto', 'x'],
    ['max_quantity no numérico', { max_quantity: '2' }],
  ])('insufficient_stock con %s no inventa un número: es null o max_quantity es un número válido o no está', (_n, details) => {
    const r = cartConflict(apiError(HTTP.conflict, 'insufficient_stock', details));
    if (r === null) return;
    expect(r.code).toBe('insufficient_stock');
    if (r.max_quantity !== undefined) {
      expect(Number.isInteger(r.max_quantity)).toBe(true);
    }
  });

  test('el mensaje en inglés del servidor no se copia al resultado', () => {
    const e = new ApiError(HTTP.conflict, 'insufficient_stock', 'Not enough stock for product', { max_quantity: ONE });
    expect(JSON.stringify(cartConflict(e))).not.toContain('Not enough');
  });
});
