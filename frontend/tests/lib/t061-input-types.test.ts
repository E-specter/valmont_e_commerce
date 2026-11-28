import { describe, expect, test } from 'vitest';
import { addToCart, removeFromCart, updateCartItem } from '../../src/lib/api/cart';
import { cancelOrder, createOrder, getOrder } from '../../src/lib/api/orders';
import { getOrderPayments, payOrder } from '../../src/lib/api/payments';
import { addToWishlist, removeFromWishlist } from '../../src/lib/api/wishlist';
import { PICKUP, SHIPPING, expectRejectedBeforeCall, orderId, productId, uuidA } from '../helpers/purchase-api';

// T-061 · T-081 · T-097 · tipos de entrada en la frontera de confianza (ampliación pedida por el Leader).
// Un RegExp.test convierte cualquier valor en texto: un objeto con toString() de UUID pasaría la validación y se
// serializaría entero. Cada entrada debe ser del tipo exacto (texto, entero, booleano) ANTES de mirar su contenido.
const ONE = 1;
const TWO = 2;
const FRACTION = 1.5;
const NUMERIC = 4242;

/** Valores que no son texto pero que, convertidos, parecen `text`. */
const notText = (text: string): [string, unknown][] => [
  ['objeto con toString() y datos ajenos', { toString: () => text, card_number: 'x', cvc: 'y' }],
  ['objeto String', new String(text)],
  ['arreglo de un texto', [text]],
  ['número', NUMERIC],
  ['booleano', true],
  ['nulo', null],
  ['indefinido', undefined],
];

const asFn = <A extends unknown[]>(f: (...a: A) => unknown) => f as unknown as (...a: unknown[]) => Promise<unknown>;

describe('ids de producto (cart y wishlist) deben ser texto', () => {
  const cases: [string, (t: Parameters<typeof getOrder>[0], id: unknown) => unknown][] = [
    ['addToCart', (t, id) => asFn(addToCart)(t, id, ONE)],
    ['updateCartItem', (t, id) => asFn(updateCartItem)(t, id, { quantity: ONE })],
    ['removeFromCart', (t, id) => asFn(removeFromCart)(t, id)],
    ['addToWishlist', (t, id) => asFn(addToWishlist)(t, id)],
    ['removeFromWishlist', (t, id) => asFn(removeFromWishlist)(t, id)],
  ];
  const table = cases.flatMap(([name, run]) => notText(productId).map(([label, value]) => [`${name} · ${label}`, run, value] as const));

  test.each(table)('%s → invalid_request y no llama', async (_n, run, value) => {
    await expectRejectedBeforeCall((t) => run(t, value));
  });
});

describe('ids de pedido (orders y payments) deben ser texto', () => {
  const cases: [string, (t: Parameters<typeof getOrder>[0], id: unknown) => unknown][] = [
    ['getOrder', (t, id) => asFn(getOrder)(t, id)],
    ['cancelOrder', (t, id) => asFn(cancelOrder)(t, id)],
    ['getOrderPayments', (t, id) => asFn(getOrderPayments)(t, id)],
    ['payOrder', (t, id) => asFn(payOrder)(t, id, uuidA, '4242')],
  ];
  const table = cases.flatMap(([name, run]) => notText(orderId).map(([label, value]) => [`${name} · ${label}`, run, value] as const));

  test.each(table)('%s → invalid_request y no llama', async (_n, run, value) => {
    await expectRejectedBeforeCall((t) => run(t, value));
  });
});

describe('claves de idempotencia deben ser texto', () => {
  test.each(notText(uuidA))('createOrder con clave: %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(createOrder)(t, value, SHIPPING));
  });

  test.each(notText(uuidA))('payOrder con clave: %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(payOrder)(t, orderId, value, '4242'));
  });
});

describe('payOrder: los 4 dígitos deben ser texto', () => {
  test.each(notText('4242'))('card_last4: %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(payOrder)(t, orderId, uuidA, value));
  });
});

describe('cantidades enteras (Number.isInteger)', () => {
  const BAD_NUMBERS: [string, unknown][] = [
    ['decimal', FRACTION],
    ['texto numérico', '2'],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['objeto con valueOf()', { valueOf: (): number => TWO }],
    ['objeto Number', new Number(TWO)],
    ['arreglo', [TWO]],
    ['booleano', true],
    ['nulo', null],
  ];

  test.each(BAD_NUMBERS)('addToCart con cantidad %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(addToCart)(t, productId, value));
  });

  test.each(BAD_NUMBERS)('updateCartItem con cantidad %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(updateCartItem)(t, productId, { quantity: value }));
  });

  test.each([
    ['texto "true"', 'true'],
    ['número 1', ONE],
    ['número 0', 0],
    ['objeto', { valueOf: (): boolean => true }],
    ['arreglo', [true]],
  ])('updateCartItem con selected %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(updateCartItem)(t, productId, { selected: value }));
  });
});

describe('createOrder: cada campo de la entrega debe ser texto', () => {
  const smuggler = { toString: () => 'Lima', user_id: productId, total: ONE };
  const shippingFields = ['recipient_name', 'phone', 'department', 'province', 'district', 'address_line'] as const;
  const table = shippingFields.flatMap((field) =>
    [
      ['objeto con toString()', smuggler],
      ['número', NUMERIC],
      ['arreglo', ['Lima']],
      ['nulo', null],
    ].map(([label, value]) => [`${field} · ${label as string}`, field, value] as const),
  );

  test.each(table)('envío, %s → invalid_request y no llama', async (_n, field, value) => {
    await expectRejectedBeforeCall((t) => asFn(createOrder)(t, uuidA, { ...SHIPPING, [field]: value }));
  });

  test.each([
    ['recipient_name', smuggler],
    ['phone', smuggler],
    ['recipient_name', NUMERIC],
    ['phone', NUMERIC],
  ])('recojo, %s como %j → invalid_request y no llama', async (field, value) => {
    await expectRejectedBeforeCall((t) => asFn(createOrder)(t, uuidA, { ...PICKUP, [field]: value }));
  });

  test.each([
    ['objeto con toString()', smuggler],
    ['número', NUMERIC],
    ['arreglo', ['x']],
  ])('envío con reference %s (ni texto ni nulo) → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(createOrder)(t, uuidA, { ...SHIPPING, reference: value }));
  });

  test.each([
    ['nulo', null],
    ['texto', 'shipping'],
    ['arreglo', [SHIPPING]],
    ['número', NUMERIC],
    ['indefinido', undefined],
  ])('delivery %s → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => asFn(createOrder)(t, uuidA, value));
  });

  test('un objeto con toString() de método de entrega no cambia de modalidad', async () => {
    await expectRejectedBeforeCall((t) => asFn(createOrder)(t, uuidA, { ...PICKUP, delivery_method: { toString: () => 'pickup', department: 'x' } }));
    expect(TWO).toBe(ONE + ONE);
  });
});
