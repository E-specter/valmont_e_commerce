import { describe, expect, test } from 'vitest';
import { ApiError } from '../../src/lib/api/http';
import { addToWishlist, getWishlist, hasProduct, removeFromWishlist, wishlistFull } from '../../src/lib/api/wishlist';
import {
  HOSTILE_ID,
  HTTP,
  MAX_WISHLIST,
  REMOVE,
  apiError,
  cleanQuery,
  expectInvalidResponse,
  expectSafeId,
  headerOf,
  keysOf,
  money,
  mutate,
  otherProductId,
  productId,
  recorder,
  settle,
  wire,
  wishlistBody,
  wishlistItem,
} from '../helpers/purchase-api';

// T-061 · lib/api/wishlist.ts (STATUS ui §11.5.3; wishlist SPEC §7).
const ONE = 1;
const TWO = 2;
const PATH = '/wishlist';
const ITEMS = '/wishlist/items';

describe('getWishlist', () => {
  test('GET /wishlist sin cuerpo, sin consulta y sin Idempotency-Key', async () => {
    const { transport, seen } = recorder(() => wishlistBody());
    await getWishlist(transport);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: PATH });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
    expect(headerOf(seen[0], 'idempotency-key')).toBeUndefined();
  });

  test('devuelve la lista del servidor tal cual, incluido un artículo retirado con campos nulos', async () => {
    const body = wishlistBody();
    const { transport } = recorder(() => body);
    await expect(getWishlist(transport)).resolves.toEqual(body);
  });

  test('una lista vacía es válida', async () => {
    const empty = wishlistBody({ items: [], item_count: 0 });
    const { transport } = recorder(() => empty);
    await expect(getWishlist(transport)).resolves.toEqual(empty);
  });

  test.each(['available', 'unavailable'])('el estado %s es válido', async (status) => {
    const body = wishlistBody({ items: [wishlistItem({ status })] });
    const { transport } = recorder(() => body);
    await expect(getWishlist(transport)).resolves.toEqual(body);
  });

  test('un error del transporte se propaga sin envolver', async () => {
    const boom = apiError(HTTP.unauthorized, 'unauthorized');
    const { transport } = recorder(() => {
      throw boom;
    });
    await expect(getWishlist(transport)).rejects.toBe(boom);
  });
});

describe('addToWishlist', () => {
  test('POST /wishlist/items con solo {product_id}', async () => {
    const { transport, last } = recorder(() => wishlistBody());
    await addToWishlist(transport, productId);
    expect(last()).toMatchObject({ method: 'POST', path: ITEMS });
    expect(wire(last().body)).toEqual({ product_id: productId });
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('un parámetro de más (usuario, precio) no viaja', async () => {
    const { transport, last } = recorder(() => wishlistBody());
    const hostile = addToWishlist as unknown as (...a: unknown[]) => Promise<unknown>;
    await hostile(transport, productId, { user_id: otherProductId, unit_price: money(ONE) });
    expect(keysOf(wire(last().body))).toEqual(['product_id']);
  });

  test('no envía Idempotency-Key ni credenciales', async () => {
    const { transport, last } = recorder(() => wishlistBody());
    await addToWishlist(transport, productId);
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
    expect(headerOf(last(), 'authorization')).toBeUndefined();
    expect(headerOf(last(), 'cookie')).toBeUndefined();
  });

  test('el id hostil nunca cambia la ruta (se rechaza o viaja como valor del cuerpo)', async () => {
    const { transport, seen } = recorder(() => wishlistBody());
    const out = await settle(() => addToWishlist(transport, HOSTILE_ID));
    if (out.ok) expect(seen[0].path).toBe(ITEMS);
    else expect((out.error as ApiError).code).toBe('invalid_request');
  });
});

describe('removeFromWishlist', () => {
  test('DELETE /wishlist/items/{id} sin cuerpo ni consulta', async () => {
    const { transport, last } = recorder(() => wishlistBody());
    await removeFromWishlist(transport, productId);
    expect(last()).toMatchObject({ method: 'DELETE', path: `${ITEMS}/${productId}` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('el id va codificado en la ruta (o se rechaza)', async () => {
    await expectSafeId((t, id) => removeFromWishlist(t, id), `${ITEMS}/`, '', HOSTILE_ID);
  });
});

// ---- RT-C5 --------------------------------------------------------------------------------------------
const base = wishlistBody();
const BAD_SHAPES: [string, unknown][] = [
  ['items ausente', mutate(base, ['items'], REMOVE)],
  ['items nulo', mutate(base, ['items'], null)],
  ['items es un objeto', mutate(base, ['items'], {})],
  ['item_count es texto', mutate(base, ['item_count'], '2')],
  ['max_items es texto', mutate(base, ['max_items'], '50')],
  ['max_items ausente', mutate(base, ['max_items'], REMOVE)],
  ['status desconocido', mutate(base, ['items', 0, 'status'], 'bogus')],
  ['status ausente', mutate(base, ['items', 0, 'status'], REMOVE)],
  ['unit_price.amount no numérico', mutate(base, ['items', 0, 'unit_price', 'amount'], 'abc')],
  ['un artículo nulo', mutate(base, ['items', 0], null)],
  ['respuesta nula', null],
  ['respuesta sin cuerpo', undefined],
  ['respuesta de texto', 'ok'],
  ['respuesta es un arreglo', []],
];
const CALLS: [string, (t: Parameters<typeof getWishlist>[0]) => Promise<unknown>][] = [
  ['getWishlist', (t) => getWishlist(t)],
  ['addToWishlist', (t) => addToWishlist(t, productId)],
  ['removeFromWishlist', (t) => removeFromWishlist(t, productId)],
];

describe.each(CALLS)('%s valida la forma de la respuesta', (_name, run) => {
  test.each(BAD_SHAPES)('%s → ApiError(0, invalid_response)', async (_label, reply) => {
    await expectInvalidResponse(run, reply);
  });
});

describe('hasProduct (puro)', () => {
  test('verdadero solo si el producto está en la lista', async () => {
    const { transport } = recorder(() => wishlistBody());
    const w = await getWishlist(transport);
    expect(hasProduct(w, productId)).toBe(true);
    expect(hasProduct(w, otherProductId)).toBe(true);
    expect(hasProduct(w, '00000000-0000-4000-8000-000000000000')).toBe(false);
    expect(hasProduct(w, '')).toBe(false);
  });

  test('una lista vacía no contiene nada', async () => {
    const { transport } = recorder(() => wishlistBody({ items: [], item_count: 0 }));
    expect(hasProduct(await getWishlist(transport), productId)).toBe(false);
  });
});

describe('wishlistFull', () => {
  test('409 wishlist_full devuelve {max_items}', () => {
    expect(wishlistFull(apiError(HTTP.conflict, 'wishlist_full', { max_items: MAX_WISHLIST }))).toEqual({ max_items: MAX_WISHLIST });
  });

  test.each([
    ['409 con otro código', apiError(HTTP.conflict, 'cart_full', { max_lines: MAX_WISHLIST })],
    ['409 con código ajeno', apiError(HTTP.conflict, 'something_else')],
    ['401', apiError(HTTP.unauthorized, 'unauthorized')],
    ['401 con el código de 409', apiError(HTTP.unauthorized, 'wishlist_full', { max_items: MAX_WISHLIST })],
    ['404', apiError(HTTP.notFound, 'not_found')],
    ['422', apiError(HTTP.invalid, 'validation_error', [{ loc: ['body', 'product_id'], msg: 'x', type: 'uuid_parsing' }])],
    ['422 con el código de 409', apiError(HTTP.invalid, 'wishlist_full', { max_items: MAX_WISHLIST })],
    ['500', apiError(HTTP.server, 'internal_error')],
    ['503', apiError(HTTP.unavailable, 'auth_unavailable')],
    ['red', new ApiError(0, 'network', 'sin conexión')],
  ])('devuelve null con %s', (_n, e) => {
    expect(wishlistFull(e)).toBeNull();
  });

  test.each([
    ['sin details', null],
    ['max_items no numérico', { max_items: '50' }],
    ['details de texto', 'x'],
  ])('con %s no inventa un número: es null o max_items es un entero', (_n, details) => {
    const r = wishlistFull(apiError(HTTP.conflict, 'wishlist_full', details));
    if (r !== null) expect(Number.isInteger(r.max_items)).toBe(true);
  });
});

test('ninguna llamada lleva identidad de usuario ni importes en la ruta, la consulta, el cuerpo o las cabeceras', async () => {
  const { transport, seen } = recorder(() => wishlistBody());
  await getWishlist(transport);
  await addToWishlist(transport, productId);
  await removeFromWishlist(transport, productId);
  expect(seen).toHaveLength(ONE + TWO);
  const wireText = JSON.stringify(seen).toLowerCase();
  ['user_id', 'userid', 'customer', 'price', 'total', 'amount'].forEach((word) => expect(wireText, word).not.toContain(word));
});
