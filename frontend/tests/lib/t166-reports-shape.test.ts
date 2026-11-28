import { describe, expect, test } from 'vitest';
import { getOrdersByStatus, getSalesReport, getTopProducts } from '../../src/lib/api/admin-reports';
import { ApiError } from '../../src/lib/api/http';
import { recorder } from '../helpers/t144';
import { money, ORDER_STATUS_LIST, salesPoint, salesReport, statusItems, statusReport, topProduct, topReport } from '../helpers/t166';

// T-166 · forma de la respuesta (reports SPEC §7; Money entero ≥ 0, D-015; 8 estados exactos y en orden, CA-REPORTS-10;
// status del producto published|draft, D-R7). Toda forma inesperada → ApiError(0, 'invalid_response').
const FRACTION = 1.5;
const TENTH = 0.1;
const AMOUNT = 100;
const DATE_NUM = 20261101;
const BIG_ORDERS = 99;
const SEVEN = 7;
const TWO = 2;
const THREE = 3;
const TOTAL_X = 777;

const sales = (body: unknown) => getSalesReport(recorder(() => body).transport);
const top = (body: unknown) => getTopProducts(recorder(() => body).transport);
const byStatus = (body: unknown) => getOrdersByStatus(recorder(() => body).transport);

/** El cliente rechaza con el error de forma inválida (status 0, code invalid_response), no con otro. */
const expectInvalid = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e, 'debía rechazar').toBeInstanceOf(ApiError);
  expect(e).toMatchObject({ status: 0, code: 'invalid_response' });
};

/** Cada valor, a su vez, debe rechazarse con la forma inválida. */
const all = <T>(values: readonly T[], make: (v: T) => Promise<unknown>) => Promise.all(values.map((v) => expectInvalid(make(v))));

const NOT_OBJECTS: [string, unknown][] = [
  ['null', null],
  ['undefined', undefined],
  ['un string', 'ok'],
  ['un número', 1],
  ['un array', []],
  ['un array con el reporte', [salesReport()]],
  ['true', true],
];

const BAD_MONEY: [string, unknown][] = [
  ['un flotante', money(FRACTION)],
  ['un flotante pequeño', money(TENTH)],
  ['un string', money('100' as never)],
  ['un negativo', money(-1)],
  ['NaN', money(NaN)],
  ['Infinity', money(Infinity)],
  ['otra moneda', money(AMOUNT, 'USD')],
  ['moneda en minúscula', money(AMOUNT, 'pen')],
  ['sin currency', { amount: AMOUNT }],
  ['sin amount', { currency: 'PEN' }],
  ['un número suelto', AMOUNT],
  ['null', null],
  ['un string', '100'],
  ['un array', [AMOUNT, 'PEN']],
  ['amount null', { amount: null, currency: 'PEN' }],
];

describe.each([
  ['sales', sales, salesReport()],
  ['top-products', top, topReport()],
  ['orders-by-status', byStatus, statusReport()],
] as const)('%s · cuerpos que no son un reporte', (_n, call, ok) => {
  test('el reporte válido se acepta tal cual', async () => {
    await expect(call(ok)).resolves.toEqual(ok);
  });

  test.each(NOT_OBJECTS)('%s → forma inválida', async (_x, body) => {
    await expectInvalid(call(body));
  });

  test('un objeto vacío → forma inválida', async () => {
    await expectInvalid(call({}));
  });

  test.each(['from', 'to', 'items'])('sin la clave %s (si existe en el reporte) → forma inválida', async (key) => {
    if (!(key in (ok as object))) return;
    const { [key as keyof typeof ok]: _omit, ...rest } = ok as Record<string, unknown>;
    await expectInvalid(call(rest));
  });
});

describe('sales · SalesReport', () => {
  test.each(['day', 'week', 'month'])('group %s es válido', async (group) => {
    await expect(sales(salesReport({ group }))).resolves.toMatchObject({ group });
  });

  test.each(['year', 'DAY', '', null, 1, 'day ', '__proto__'])('group %j fuera de la lista → forma inválida', async (group) => {
    await expectInvalid(sales(salesReport({ group })));
  });

  test.each(['UTC', 'america/lima', 'America/Bogota', '', null, undefined])('timezone %j distinta de America/Lima → forma inválida', async (timezone) => {
    await expectInvalid(sales(salesReport({ timezone })));
  });

  test.each(['from', 'to'])('%s no string → forma inválida', async (k) => {
    await expectInvalid(sales(salesReport({ [k]: DATE_NUM })));
    await expectInvalid(sales(salesReport({ [k]: null })));
  });

  test('totals: ausente, nulo o array → forma inválida', async () => {
    await all([undefined, null, [], 'x'], (totals) => sales(salesReport({ totals })));
  });

  test.each(['gross', 'refunded', 'net'])('totals.%s con Money inválido → forma inválida', async (k) => {
    const base = salesReport().totals;
    await all(BAD_MONEY, ([, bad]) => sales(salesReport({ totals: { ...base, [k]: bad } })));
  });

  test.each(['orders', 'refunded_orders'])('totals.%s: flotante, negativo, string o ausente → forma inválida', async (k) => {
    const base = salesReport().totals;
    await all([FRACTION, -1, '3', null, NaN, undefined], (v) => sales(salesReport({ totals: { ...base, [k]: v } })));
  });

  test('series: ausente, no array u objeto → forma inválida', async () => {
    await all([undefined, null, {}, 'x', 1], (series) => sales(salesReport({ series })));
  });

  test('series vacía es una forma válida (el servidor decide si hay datos)', async () => {
    await expect(sales(salesReport({ series: [] }))).resolves.toMatchObject({ series: [] });
  });

  test('serie densa: puntos con ceros (0 pedidos, Money 0) son válidos y se devuelven todos, en el orden recibido', async () => {
    const series = [salesPoint({ period: '2026-11-01' }), salesPoint({ period: '2026-11-02' }), salesPoint({ period: '2026-11-03' })];
    const out = await sales(salesReport({ series }));
    expect(out.series.map((p) => p.period)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    expect(out.series.every((p) => p.orders === 0 && p.net.amount === 0)).toBe(true);
  });

  test.each(['gross', 'refunded', 'net'])('series[].%s con Money inválido → forma inválida', async (k) => {
    await all(BAD_MONEY, ([, bad]) => sales(salesReport({ series: [salesPoint(), salesPoint({ [k]: bad })] })));
  });

  test('series[].orders: flotante, negativo, string o ausente → forma inválida', async () => {
    await all([FRACTION, -1, '2', null, undefined], (orders) => sales(salesReport({ series: [salesPoint({ orders })] })));
  });

  test('series[].period: ausente o no string → forma inválida', async () => {
    await all([undefined, null, DATE_NUM, {}], (period) => sales(salesReport({ series: [salesPoint({ period })] })));
  });

  test('un elemento de la serie que no es objeto → forma inválida', async () => {
    await all([null, 'x', 1, [], undefined], (el) => sales(salesReport({ series: [salesPoint(), el] })));
  });

  test('no recalcula ni reordena: devuelve lo recibido aunque totals no coincida con la suma (lo decide el servidor)', async () => {
    const body = salesReport({ totals: { orders: BIG_ORDERS, refunded_orders: 0, gross: money(1), refunded: money(0), net: money(1) } });
    await expect(sales(body)).resolves.toEqual(body);
  });
});

describe('top-products · TopProductsReport', () => {
  test.each(['units', 'revenue'])('sort %s es válido', async (sort) => {
    await expect(top(topReport({ sort }))).resolves.toMatchObject({ sort });
  });

  test.each(['name', 'REVENUE', '', null, 1, 'units ', 'rank'])('sort %j fuera de la lista → forma inválida', async (sort) => {
    await expectInvalid(top(topReport({ sort })));
  });

  test('items: ausente o no array → forma inválida', async () => {
    await all([undefined, null, {}, 'x'], (items) => top(topReport({ items })));
  });

  test('items vacío es válido (sin ventas)', async () => {
    await expect(top(topReport({ items: [] }))).resolves.toMatchObject({ items: [] });
  });

  test('status published y draft válidos; un despublicado conserva su status', async () => {
    const out = await top(topReport({ items: [topProduct({ status: 'published' }), topProduct({ rank: 2, status: 'draft' })] }));
    expect(out.items.map((i) => i.status)).toEqual(['published', 'draft']);
  });

  test.each(['archived', 'Published', 'DRAFT', '', null, undefined, 1, 'deleted', 'unavailable'])('status %j de producto → forma inválida', async (status) => {
    await expectInvalid(top(topReport({ items: [topProduct({ status })] })));
  });

  test('revenue con Money inválido → forma inválida', async () => {
    await all(BAD_MONEY, ([, bad]) => top(topReport({ items: [topProduct({ revenue: bad })] })));
  });

  test.each(['rank', 'units'])('%s: flotante, negativo, string o ausente → forma inválida', async (k) => {
    await all([FRACTION, -1, '1', null, NaN, undefined], (v) => top(topReport({ items: [topProduct({ [k]: v })] })));
  });

  test.each(['product_id', 'sku', 'name'])('%s no string o ausente → forma inválida', async (k) => {
    await all([1, null, undefined, {}], (v) => top(topReport({ items: [topProduct({ [k]: v })] })));
  });

  test('un item que no es objeto → forma inválida', async () => {
    await all([null, 'x', 1, []], (it) => top(topReport({ items: [topProduct(), it] })));
  });

  test('conserva el orden recibido y un nombre hostil tal cual (se escapa al pintar, no aquí)', async () => {
    const items = [topProduct({ rank: 1, name: '<img src=x onerror=alert(1)>' }), topProduct({ rank: 2, name: 'B' })];
    const out = await top(topReport({ items }));
    expect(out.items.map((i) => i.rank)).toEqual([1, 2]);
    expect(out.items[0].name).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('orders-by-status · OrdersByStatusReport', () => {
  test('los 8 estados en el orden del ciclo de vida son válidos', async () => {
    const out = await byStatus(statusReport());
    expect(out.items.map((i) => i.status)).toEqual([...ORDER_STATUS_LIST]);
  });

  test('un estado fuera de los 8 → forma inválida', async () => {
    const withStatus = (status: unknown) => statusItems().map((it, i) => (i === 1 ? { status, count: 1 } : it));
    await all(['reembolsado', 'PAGADO', 'pagado ', '', null, 1, 'paid', 'unknown'], (status) => byStatus(statusReport({ items: withStatus(status) })));
  });

  test('count: flotante, negativo, string o ausente → forma inválida', async () => {
    const withCount = (count: unknown) => statusItems().map((it, i) => (i === 0 ? { status: 'pendiente_pago', count } : it));
    await all([FRACTION, -1, '3', null, NaN, undefined], (count) => byStatus(statusReport({ items: withCount(count) })));
  });

  test('total: flotante, negativo, string o ausente → forma inválida', async () => {
    await all([FRACTION, -1, '8', null, NaN, undefined], (total) => byStatus(statusReport({ total })));
  });

  test('items no array u objeto → forma inválida', async () => {
    await all([undefined, null, {}, 'x'], (items) => byStatus(statusReport({ items })));
  });

  test('un item que no es objeto → forma inválida', async () => {
    const withItem = (el: unknown) => statusItems().map((it, i) => (i === TWO ? el : it));
    await all([null, 'pagado', THREE, []], (el) => byStatus(statusReport({ items: withItem(el) })));
  });

  // CA-REPORTS-10: «los 8 estados exactos y en su orden». Estas tres comprueban la lista completa, no solo cada elemento.
  test('faltan estados (7 elementos) → forma inválida', async () => {
    await expectInvalid(byStatus(statusReport({ items: statusItems().slice(0, SEVEN) })));
    await expectInvalid(byStatus(statusReport({ items: [] })));
  });

  test('sobran estados o hay uno repetido (9 elementos) → forma inválida', async () => {
    await expectInvalid(byStatus(statusReport({ items: [...statusItems(), { status: 'pagado', count: 1 }] })));
  });

  test('los 8 estados en otro orden → forma inválida', async () => {
    const items = statusItems();
    [items[0], items[1]] = [items[1], items[0]];
    await expectInvalid(byStatus(statusReport({ items })));
  });

  test('8 elementos con un estado repetido y otro ausente → forma inválida', async () => {
    const items = statusItems();
    items[7] = { status: 'pagado', count: 0 };
    await expectInvalid(byStatus(statusReport({ items })));
  });

  test('los ceros son válidos y no se omiten', async () => {
    const out = await byStatus(statusReport({ total: 0, items: statusItems([0, 0, 0, 0, 0, 0, 0, 0]) }));
    expect(out.items).toHaveLength(ORDER_STATUS_LIST.length);
    expect(out.items.every((i) => i.count === 0)).toBe(true);
  });

  test('no recalcula el total: devuelve el recibido', async () => {
    const out = await byStatus(statusReport({ total: TOTAL_X }));
    expect(out.total).toBe(TOTAL_X);
  });
});
