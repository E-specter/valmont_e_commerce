import { describe, expect, test } from 'vitest';
import {
  activatePromotion,
  createPromotion,
  deactivatePromotion,
  getPromotion,
  listPromotions,
  updatePromotion,
  type PromotionInput,
} from '../../src/lib/api/admin-promotions';
import { ApiError } from '../../src/lib/api/http';
import { recorder } from '../helpers/t144';
import { ENDS_UTC, PROMO_ID, promoDetail, promoPage, promoProduct, promoSummary, fixedPromo, STARTS_UTC } from '../helpers/t213';

// T-213 · forma de la respuesta (promotions SPEC §7; Money entero ≥ 0, D-015; status, kind y scope cerrados).
// Toda forma inesperada → ApiError(0, 'invalid_response'), como en reports (T-166).
// NOTA PARA EL LÍDER: el paquete §T-213 no lo enumera entre los criterios, pero se pidió en el encargo de QA; si el
// desarrollador no valida la forma, este archivo es el que lo detecta (decisión del Leader: implementar o retirar).
const FRACTION = 1.5;
const HUNDRED = 100;
const CENTS = 20000;
const TOTAL = 7;
const PAGE_SIZE = 24;
const PERCENT = 5;

const INPUT: PromotionInput = { name: 'x', kind: 'percent', percent_off: PERCENT, scope: 'catalog', starts_at: STARTS_UTC, ends_at: ENDS_UTC };

const expectInvalid = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e, 'debía rechazar').toBeInstanceOf(ApiError);
  expect(e).toMatchObject({ status: 0, code: 'invalid_response' });
};

const list = (body: unknown) => listPromotions(recorder(() => body).transport);
const get = (body: unknown) => getPromotion(recorder(() => body).transport, PROMO_ID);

const NOT_OBJECTS: [string, unknown][] = [
  ['null', null],
  ['undefined', undefined],
  ['un string', 'ok'],
  ['un número', 1],
  ['un array', []],
  ['true', true],
];

const BAD_MONEY: [string, unknown][] = [
  ['un flotante', { amount: FRACTION, currency: 'PEN' }],
  ['un string', { amount: '200', currency: 'PEN' }],
  ['un negativo', { amount: -1, currency: 'PEN' }],
  ['NaN', { amount: NaN, currency: 'PEN' }],
  ['Infinity', { amount: Infinity, currency: 'PEN' }],
  ['otra moneda', { amount: CENTS, currency: 'USD' }],
  ['sin currency', { amount: CENTS }],
  ['sin amount', { currency: 'PEN' }],
  ['un número suelto', CENTS],
  ['un string suelto', '200'],
];

describe('la respuesta válida se acepta tal cual', () => {
  test('página con una promoción por porcentaje y otra por monto fijo', async () => {
    const page = promoPage([promoSummary(), fixedPromo()]);
    await expect(list(page)).resolves.toEqual(page);
  });

  test('página vacía con total 0', async () => {
    const page = { items: [], total: 0, page: 1, page_size: PAGE_SIZE };
    await expect(list(page)).resolves.toEqual(page);
  });

  test('detalle con y sin relojes', async () => {
    await expect(get(promoDetail())).resolves.toEqual(promoDetail());
    const empty = promoDetail({ scope: 'catalog', product_count: 0, products: [] });
    await expect(get(empty)).resolves.toEqual(empty);
  });

  test('un campo nuevo y aditivo del servidor no rompe al cliente', async () => {
    const extra = promoDetail({ future_field: 'ok' });
    await expect(get(extra)).resolves.toMatchObject({ id: PROMO_ID });
  });
});

describe.each([
  ['listPromotions', list],
  ['getPromotion', get],
] as const)('%s · cuerpos que no son una respuesta', (_n, call) => {
  test.each(NOT_OBJECTS)('%s → forma inválida', async (_x, body) => {
    await expectInvalid(call(body));
  });

  test('un objeto vacío → forma inválida', async () => {
    await expectInvalid(call({}));
  });
});

describe('detalle devuelto por las cuatro operaciones de escritura', () => {
  const writes: [string, (body: unknown) => Promise<unknown>][] = [
    ['createPromotion', (b) => createPromotion(recorder(() => b).transport, INPUT)],
    ['updatePromotion', (b) => updatePromotion(recorder(() => b).transport, PROMO_ID, { name: 'x' })],
    ['activatePromotion', (b) => activatePromotion(recorder(() => b).transport, PROMO_ID)],
    ['deactivatePromotion', (b) => deactivatePromotion(recorder(() => b).transport, PROMO_ID)],
  ];

  test.each(writes)('%s acepta un detalle válido', async (_n, call) => {
    await expect(call(promoDetail())).resolves.toEqual(promoDetail());
  });

  test.each(writes)('%s rechaza un cuerpo vacío o con la forma de una lista', async (_n, call) => {
    await expectInvalid(call({}));
    await expectInvalid(call(promoPage()));
    await expectInvalid(call(null));
  });
});

describe('página', () => {
  test.each([
    ['items ausente', { total: TOTAL, page: 1, page_size: PAGE_SIZE }],
    ['items null', { items: null, total: 0, page: 1, page_size: PAGE_SIZE }],
    ['items no es un array', { items: {}, total: 0, page: 1, page_size: PAGE_SIZE }],
    ['total string', { items: [], total: '0', page: 1, page_size: PAGE_SIZE }],
    ['total flotante', { items: [], total: FRACTION, page: 1, page_size: PAGE_SIZE }],
    ['total negativo', { items: [], total: -1, page: 1, page_size: PAGE_SIZE }],
    ['page flotante', { items: [], total: 0, page: FRACTION, page_size: PAGE_SIZE }],
    ['page_size ausente', { items: [], total: 0, page: 1 }],
  ])('%s → forma inválida', async (_n, body) => {
    await expectInvalid(list(body));
  });

  test('un elemento inválido invalida toda la página', async () => {
    await expectInvalid(list(promoPage([promoSummary(), { ...promoSummary(), status: 'otra' }])));
  });
});

describe('promoción (resumen y detalle)', () => {
  const BAD: [string, Record<string, unknown>][] = [
    ['id ausente', { id: undefined }],
    ['id número', { id: 1 }],
    ['name ausente', { name: undefined }],
    ['name número', { name: 1 }],
    ['kind desconocido', { kind: 'bogo' }],
    ['kind ausente', { kind: undefined }],
    ['scope desconocido', { scope: 'tienda' }],
    ['status desconocido', { status: 'otra' }],
    ['status en mayúsculas', { status: 'ACTIVE' }],
    ['status ausente', { status: undefined }],
    ['percent_off flotante', { percent_off: FRACTION }],
    ['percent_off string', { percent_off: '15' }],
    ['percent_off ausente (debe venir, aunque sea null)', { percent_off: undefined }],
    ['amount_off ausente (debe venir, aunque sea null)', { amount_off: undefined }],
    ['category ausente (debe venir, aunque sea null)', { category: undefined }],
    ['category sin slug', { category: { id: PROMO_ID, name: 'Clásicos' } }],
    ['category string', { category: 'Clásicos' }],
    ['is_active string', { is_active: 'true' }],
    ['is_active ausente', { is_active: undefined }],
    ['starts_at número', { starts_at: HUNDRED }],
    ['ends_at ausente', { ends_at: undefined }],
    ['product_count flotante', { product_count: FRACTION }],
    ['product_count negativo', { product_count: -1 }],
    ['created_at ausente', { created_at: undefined }],
  ];

  test.each(BAD)('resumen en una página: %s → forma inválida', async (_n, over) => {
    await expectInvalid(list(promoPage([promoSummary(over)])));
  });

  test.each(BAD)('detalle: %s → forma inválida', async (_n, over) => {
    await expectInvalid(get(promoDetail(over)));
  });

  test.each(BAD_MONEY)('amount_off con %s → forma inválida', async (_n, money) => {
    await expectInvalid(get(promoDetail({ amount_off: money })));
  });

  test('un monto fijo válido (0 y céntimos enteros) se acepta', async () => {
    await expect(get(fixedPromo({ products: [] }))).resolves.toMatchObject({ kind: 'fixed_amount' });
  });
});

describe('relojes del detalle', () => {
  test.each([
    ['products ausente', { products: undefined }],
    ['products null', { products: null }],
    ['products no es un array', { products: {} }],
    ['un reloj null', { products: [null] }],
    ['un reloj sin sku', { products: [promoProduct({ sku: undefined })] }],
    ['un reloj sin name', { products: [promoProduct({ name: undefined })] }],
    ['un reloj con id número', { products: [promoProduct({ id: 7 })] }],
    ['list_price ausente', { products: [promoProduct({ list_price: undefined })] }],
    ['price ausente', { products: [promoProduct({ price: undefined })] }],
    ...BAD_MONEY.map(([n, m]): [string, Record<string, unknown>] => [`price con ${n}`, { products: [promoProduct({ price: m })] }]),
    ...BAD_MONEY.map(([n, m]): [string, Record<string, unknown>] => [`list_price con ${n}`, { products: [promoProduct({ list_price: m })] }]),
  ])('%s → forma inválida', async (_n, over) => {
    await expectInvalid(get(promoDetail(over)));
  });
});
