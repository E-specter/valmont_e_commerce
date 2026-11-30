import { describe, expect, test } from 'vitest';
import { getDashboard } from '../../src/lib/api/admin-reports';
import { ApiError } from '../../src/lib/api/http';
import { cleanQuery, recorder, ST } from '../helpers/t144';
import { money } from '../helpers/t166';
import { DASHBOARD_ROUTE, dashboardBody, emptyDashboard, lowStockItems, ordersToPrepare } from '../helpers/t145';

// T-141 · getDashboard (reports SPEC §13): forma de la respuesta de GET /reports/dashboard. Toda forma inesperada → ApiError(0, 'invalid_response'),
// y los errores del servidor (401, 403, 5xx, red) llegan sin tocar. Transporte simulado, sin red.
const FRACTION = 1.5;
const CALLS = 1;
const BIG_TOTAL = 9999;
const BIG_LOW = 500;
const SOME = 41;
const FIVE = 5;
const SEVEN_TEXT = '7';
const CENTS = 100;
const CENTS_TEXT = '100';
const DATE_NUM = 20261101;
const STATUSES = ['pendiente_pago', 'pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'];

const call = (body: unknown) => getDashboard(recorder(() => body).transport);
const expectInvalid = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e, 'debía rechazar').toBeInstanceOf(ApiError);
  expect(e).toMatchObject({ status: 0, code: 'invalid_response' });
};
const all = <T>(values: readonly T[], make: (v: T) => Promise<unknown>) => Promise.all(values.map((v) => expectInvalid(make(v))));
/** Cuerpo sano con `key` de primer nivel pisada o, con `undefined`, ausente. */
const withTop = (key: string, value: unknown) => {
  const b = dashboardBody();
  if (value === undefined) delete b[key];
  else b[key] = value;
  return b;
};
const withSales = (key: string, value: unknown) => {
  const b = dashboardBody() as { sales: Record<string, unknown> };
  if (value === undefined) delete b.sales[key];
  else b.sales[key] = value;
  return b;
};
const withOrderRow = (key: string, value: unknown) => {
  const row: Record<string, unknown> = { ...ordersToPrepare()[0] };
  if (value === undefined) delete row[key];
  else row[key] = value;
  return dashboardBody({ orders_to_prepare: [row] });
};
const withStockRow = (key: string, value: unknown) => {
  const row: Record<string, unknown> = { ...lowStockItems()[0] };
  if (value === undefined) delete row[key];
  else row[key] = value;
  return dashboardBody({ low_stock_items: [row] });
};

describe('getDashboard · la petición', () => {
  test('un solo GET a /reports/dashboard, sin cuerpo y sin parámetros (el período lo fija el servidor)', async () => {
    const { transport, seen } = recorder(() => dashboardBody());
    await getDashboard(transport);
    expect(seen).toHaveLength(CALLS);
    expect(seen[0].method).toBe('GET');
    expect(seen[0].path).toBe(DASHBOARD_ROUTE);
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
  });
});

describe('getDashboard · formas válidas', () => {
  test('el resumen sano se acepta tal cual', async () => {
    const ok = dashboardBody();
    await expect(call(ok)).resolves.toEqual(ok);
  });

  test('todo en cero y listas vacías es válido (no es un fallo)', async () => {
    const ok = emptyDashboard();
    await expect(call(ok)).resolves.toEqual(ok);
  });

  test.each(STATUSES)('un pedido con estado «%s» es una fila válida', async (status) => {
    const ok = dashboardBody({ orders_to_prepare: [{ ...ordersToPrepare()[0], status }] });
    await expect(call(ok)).resolves.toEqual(ok);
  });

  test('un total mayor que las filas es válido (el total es el del servidor)', async () => {
    const ok = dashboardBody({ to_prepare: BIG_TOTAL, low_stock: BIG_LOW });
    await expect(call(ok)).resolves.toEqual(ok);
  });
});

describe('getDashboard · cuerpos que no son un resumen', () => {
  test.each([
    ['null', null],
    ['undefined', undefined],
    ['un texto', 'ok'],
    ['un número', 1],
    ['un arreglo', []],
    ['un arreglo con el resumen', [dashboardBody()]],
    ['true', true],
    ['un objeto vacío', {}],
  ])('%s → invalid_response', async (_n, body) => {
    await expectInvalid(call(body));
  });
});

describe.each(['to_prepare', 'pending_payment', 'low_stock', 'out_of_stock'])('getDashboard · el contador %s', (key) => {
  test('ausente, null, texto, negativo, decimal, NaN o Infinity → invalid_response', async () => {
    await all([undefined, null, SEVEN_TEXT, -1, FRACTION, NaN, Infinity, true, [], {}], (v) => call(withTop(key, v)));
  });

  test('cero y un entero positivo son válidos', async () => {
    await expect(call(withTop(key, 0))).resolves.toBeDefined();
    await expect(call(withTop(key, SOME))).resolves.toBeDefined();
  });
});

describe.each(['orders_to_prepare', 'low_stock_items'])('getDashboard · la lista %s', (key) => {
  test('ausente, null, un objeto, un texto o un número → invalid_response', async () => {
    await all([undefined, null, {}, 'x', 1, true], (v) => call(withTop(key, v)));
  });

  test('una fila que no es un objeto → invalid_response', async () => {
    await all([null, 'x', 1, [], undefined], (v) => call(withTop(key, [v])));
  });

  test('una sola fila inválida entre filas válidas rechaza todo el resumen (todo o nada)', async () => {
    const good = (dashboardBody()[key] as unknown[])[0];
    await expectInvalid(call(withTop(key, [good, {}, good])));
  });
});

describe('getDashboard · filas de pedido', () => {
  test.each(['id', 'number', 'recipient_name', 'created_at'])('«%s» ausente, null o no texto → invalid_response', async (field) => {
    await all([undefined, null, FIVE, {}, []], (v) => call(withOrderRow(field, v)));
  });

  test.each([undefined, null, 'agotado', 'PAGADO', '', FIVE, {}])('estado %j fuera de los ocho → invalid_response', async (status) => {
    await expectInvalid(call(withOrderRow('status', status)));
  });

  test('total que no es dinero entero ≥ 0 en PEN → invalid_response', async () => {
    const bad: unknown[] = [undefined, null, CENTS, CENTS_TEXT, { amount: CENTS }, { currency: 'PEN' }, money(-1), money(FRACTION), money(NaN), money(CENTS, 'USD'), money(CENTS, 'pen'), { amount: CENTS_TEXT, currency: 'PEN' }];
    await all(bad, (v) => call(withOrderRow('total', v)));
  });
});

describe('getDashboard · filas de stock', () => {
  test.each(['product_id', 'name'])('«%s» ausente, null o no texto → invalid_response', async (field) => {
    await all([undefined, null, FIVE, {}], (v) => call(withStockRow(field, v)));
  });

  test('«available» ausente, null, texto, decimal o NaN → invalid_response', async () => {
    await all([undefined, null, '3', FRACTION, NaN, Infinity], (v) => call(withStockRow('available', v)));
  });

  test('«available» 0 es válido', async () => {
    await expect(call(withStockRow('available', 0))).resolves.toBeDefined();
  });
});

describe('getDashboard · ventas', () => {
  test('sin `sales` o con algo que no es un objeto → invalid_response', async () => {
    await all([undefined, null, [], 'x', FIVE], (v) => call(withTop('sales', v)));
  });

  test.each(['from', 'to'])('«%s» ausente, null o no texto → invalid_response', async (field) => {
    await all([undefined, null, DATE_NUM, {}], (v) => call(withSales(field, v)));
  });

  test('«net» que no es dinero entero ≥ 0 en PEN → invalid_response', async () => {
    const bad: unknown[] = [undefined, null, CENTS, '24680', money(-1), money(FRACTION), money(NaN), money(CENTS, 'USD'), { amount: 1 }];
    await all(bad, (v) => call(withSales('net', v)));
  });

  test('«orders» ausente, null, texto, negativo o decimal → invalid_response', async () => {
    await all([undefined, null, '17', -1, FRACTION, NaN], (v) => call(withSales('orders', v)));
  });

  test('neto 0 y 0 pedidos es un dato válido', async () => {
    await expect(call(dashboardBody({ sales: { net: money(0), orders: 0 } }))).resolves.toBeDefined();
  });
});

describe('getDashboard · los errores del servidor llegan sin tocar', () => {
  const errors: [string, ApiError][] = [
    ['401', new ApiError(ST.UNAUTHORIZED, 'unauthenticated', 'x')],
    ['403', new ApiError(ST.FORBIDDEN, 'forbidden', 'x')],
    ['500', new ApiError(ST.SERVER, 'internal_error', 'x')],
    ['503', new ApiError(ST.UNAVAILABLE, 'db_unavailable', 'x')],
    ['red caída', new ApiError(0, 'network', 'x')],
    ['tiempo agotado', new ApiError(0, 'timeout', 'x')],
  ];

  test.each(errors)('%s: rechaza con la MISMA ApiError', async (_k, e) => {
    const t = recorder(() => {
      throw e;
    }).transport;
    const rejected = await getDashboard(t).then(
      () => null,
      (x: unknown) => x,
    );
    expect(rejected).toBe(e);
  });
});
