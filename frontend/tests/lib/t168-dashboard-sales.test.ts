import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadDashboard } from '../../src/lib/admin/dashboard';
import { ApiError } from '../../src/lib/api/http';
import { cleanQuery, recorder, ST, type Req } from '../helpers/t144';
import { LOW_ROWS, OUT_ROWS, PENDING_ROWS, PREPARE_ROWS, REPORTS_ROUTE, SALES, TOTALS, lowStockItems, money, ordersToPrepare, outItems, pageOf, salesBody, summary } from '../helpers/t145';

// T-168 · loadDashboard: la quinta llamada (GET /reports/sales sin from ni to; D-R5) y el KPI `sales`. Transporte simulado, sin red.
const ONE = 1;
const NONE = 0;
const FIVE = 5;
const TIMEOUT_MS = 3000;
const NET_CENTS = 2_468_050;
const BIG_ORDERS = 41;
const BIG_REFUNDED = 9;
const HALF = 1.5;

const listing = (req: Req): unknown => {
  const status = (req.query as { status: string }).status;
  const all: Record<string, unknown> = {
    pagado: pageOf(ordersToPrepare(), { total: TOTALS.toPrepare, page_size: PREPARE_ROWS }),
    pendiente_pago: pageOf([summary({ status: 'pendiente_pago' })], { total: TOTALS.pendingPayment, page_size: PENDING_ROWS }),
    low_stock: pageOf(lowStockItems() as never, { total: TOTALS.lowStock, page_size: LOW_ROWS }),
    out_of_stock: pageOf(outItems() as never, { total: TOTALS.outOfStock, page_size: OUT_ROWS }),
  };
  return all[status];
};
/** `sales` responde lo que se indique (un valor o una excepción); `over` pisa los listados por `status`. */
const backend = (sales: () => unknown = () => salesBody(), over: Record<string, () => unknown> = {}) =>
  recorder((req) => {
    if (req.path === REPORTS_ROUTE) return sales();
    const k = (req.query as { status: string }).status;
    return over[k] ? over[k]() : listing(req);
  });
const failing = (e: unknown) => () => {
  throw e;
};
const api = (status: number, code = 'internal_error') => new ApiError(status, code, 'MSG-DEL-BACKEND-QX');
const BAD = { ok: false } as const;
const reject = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
};

afterEach(() => vi.restoreAllMocks());

describe('T-168 · la llamada de reportes', () => {
  test('es UN solo GET a /reports/sales, sin cuerpo, entre las 5 llamadas', async () => {
    const { transport, seen } = backend();
    await loadDashboard(transport);
    const reports = seen.filter((r) => r.path === REPORTS_ROUTE);
    expect(seen).toHaveLength(FIVE);
    expect(reports).toHaveLength(ONE);
    expect(reports[NONE].method).toBe('GET');
    expect(reports[NONE].body).toBeUndefined();
  });

  test('NO envía from ni to (el servidor resuelve los últimos 30 días); como mucho `group=month`', async () => {
    const { transport, seen } = backend();
    await loadDashboard(transport);
    const q = cleanQuery(seen.find((r) => r.path === REPORTS_ROUTE)?.query);
    expect(q).not.toHaveProperty('from');
    expect(q).not.toHaveProperty('to');
    expect(Object.keys(q).filter((k) => k !== 'group')).toEqual([]);
    if ('group' in q) expect(q.group).toBe('month');
  });

  test('sale a la vez que los listados (ninguna de las 5 espera a otra)', async () => {
    let inFlight = NONE;
    let release!: () => void;
    const allIn = new Promise<void>((r) => (release = r));
    const t = backend().transport;
    const barrier = (async <T>(req: Req): Promise<T> => {
      if (++inFlight === FIVE) release();
      await allIn; // si fueran en serie, la primera nunca volvería: la prueba caduca
      return t<T>(req);
    }) as typeof t;
    await expect(loadDashboard(barrier)).resolves.toBeDefined();
    expect(inFlight).toBe(FIVE);
  }, TIMEOUT_MS);
});

describe('T-168 · el KPI `sales` es lo que dice el servidor, sin cálculos', () => {
  test('con la API sana: { ok: true, net, orders, from, to } con los valores de `totals` y del reporte', async () => {
    const data = await loadDashboard(backend().transport);
    expect(data.sales).toEqual({ ok: true, net: SALES.net, orders: SALES.orders, from: SALES.from, to: SALES.to });
  });

  test('gross y refunded incoherentes: `net` llega tal cual (no es gross − refunded) y no se cuela ninguna otra cifra', async () => {
    const data = await loadDashboard(backend().transport);
    expect(data.sales.ok && data.sales.net.amount).toBe(SALES.net.amount);
    expect(SALES.net.amount).not.toBe(SALES.gross.amount - SALES.refunded.amount);
    const json = JSON.stringify(data.sales);
    expect(json).not.toContain(String(SALES.gross.amount));
    expect(json).not.toContain(String(SALES.refunded.amount));
  });

  test('`orders` es totals.orders, no refunded_orders ni la suma de la serie', async () => {
    const body = salesBody({ totals: { orders: BIG_ORDERS, refunded_orders: BIG_REFUNDED }, series: [] });
    const data = await loadDashboard(backend(() => body).transport);
    expect(data.sales.ok && data.sales.orders).toBe(BIG_ORDERS);
  });

  test('un neto de céntimos se conserva exacto', async () => {
    const data = await loadDashboard(backend(() => salesBody({ totals: { net: money(NET_CENTS) } })).transport);
    expect(data.sales.ok && data.sales.net).toEqual(money(NET_CENTS));
  });

  test('neto 0 y 0 pedidos es un dato válido, no un fallo', async () => {
    const zero = salesBody({ totals: { orders: NONE, refunded_orders: NONE, gross: money(NONE), refunded: money(NONE), net: money(NONE) } });
    const data = await loadDashboard(backend(() => zero).transport);
    expect(data.sales).toEqual({ ok: true, net: money(NONE), orders: NONE, from: SALES.from, to: SALES.to });
  });

  test('el período es el efectivo del servidor, no uno calculado en el cliente', async () => {
    const data = await loadDashboard(backend(() => salesBody({ from: '2026-01-02', to: '2026-01-31' })).transport);
    expect(data.sales.ok && [data.sales.from, data.sales.to]).toEqual(['2026-01-02', '2026-01-31']);
  });
});

describe('T-168 · fallos aislados: solo el KPI se degrada', () => {
  const failures: [string, unknown][] = [
    ['500', api(ST.SERVER)],
    ['503', api(ST.UNAVAILABLE, 'service_unavailable')],
    ['404', api(ST.NOT_FOUND, 'not_found')],
    ['422', api(ST.INVALID, 'validation_error')],
    ['red caída', new ApiError(NONE, 'network', 'sin conexión')],
    ['tiempo agotado', new ApiError(NONE, 'timeout', 'lento')],
    ['invalid_response', new ApiError(NONE, 'invalid_response', 'forma')],
    ['error no tipado', new TypeError('fetch failed')],
    ['403 (decisión del Leader: degrada solo el KPI)', api(ST.FORBIDDEN, 'forbidden')],
  ];

  test.each(failures)('reportes falla con %s: sales { ok: false } y los listados, intactos', async (_k, error) => {
    const data = await loadDashboard(backend(failing(error)).transport);
    expect(data.sales).toEqual(BAD);
    expect(data.toPrepare).toEqual({ ok: true, total: TOTALS.toPrepare });
    expect(data.pendingPayment).toEqual({ ok: true, total: TOTALS.pendingPayment });
    expect(data.lowStock).toEqual({ ok: true, total: TOTALS.lowStock });
    expect(data.outOfStock).toEqual({ ok: true, total: TOTALS.outOfStock });
    expect(data.ordersToPrepare).toEqual(ordersToPrepare());
    expect(data.lowStockItems).toEqual(lowStockItems());
  });

  const shapes: [string, unknown][] = [
    ['null', null],
    ['undefined', undefined],
    ['un objeto vacío', {}],
    ['un arreglo', []],
    ['un texto', 'texto'],
    ['sin totals', { ...salesBody(), totals: undefined }],
    ['net como texto', salesBody({ totals: { net: '24680' } })],
    ['net negativo', salesBody({ totals: { net: money(-ONE) } })],
    ['net decimal', salesBody({ totals: { net: money(HALF) } })],
    ['net en otra moneda', salesBody({ totals: { net: { amount: SALES.net.amount, currency: 'USD' } } })],
    ['totals.orders negativo', salesBody({ totals: { orders: -ONE } })],
    ['zona horaria ajena', salesBody({ timezone: 'UTC' })],
  ];
  test.each(shapes)('200 con forma inesperada (%s): sales { ok: false } y los listados, intactos', async (_k, body) => {
    const data = await loadDashboard(backend(() => body).transport);
    expect(data.sales).toEqual(BAD);
    expect(data.toPrepare).toEqual({ ok: true, total: TOTALS.toPrepare });
    expect(data.lowStockItems).toEqual(lowStockItems());
  });

  test('un fallo de CADA listado no afecta al KPI de ventas', async () => {
    const keys = ['pagado', 'pendiente_pago', 'low_stock', 'out_of_stock'];
    const all = await Promise.all(keys.map((k) => loadDashboard(backend(() => salesBody(), { [k]: failing(api(ST.SERVER)) }).transport)));
    all.forEach((data, i) => expect(data.sales, keys[i]).toEqual({ ok: true, net: SALES.net, orders: SALES.orders, from: SALES.from, to: SALES.to }));
  });

  test('si fallan los 5, no lanza: cinco degradados', async () => {
    const boom = failing(api(ST.UNAVAILABLE));
    const data = await loadDashboard(backend(boom, { pagado: boom, pendiente_pago: boom, low_stock: boom, out_of_stock: boom }).transport);
    expect(data.sales).toEqual(BAD);
    expect(data.toPrepare).toEqual(BAD);
    expect(data.ordersToPrepare).toBeNull();
  });

  test('no escribe en la consola ni deja pasar el mensaje del backend a la salida', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const data = await loadDashboard(backend(failing(api(ST.SERVER))).transport);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
    expect(JSON.stringify(data)).not.toContain('MSG-DEL-BACKEND-QX');
  });
});

describe('T-168 · 401 se relanza (como en el resto del panel)', () => {
  test('reportes responde 401: loadDashboard rechaza con la MISMA ApiError aunque los listados vayan bien', async () => {
    const e = api(ST.UNAUTHORIZED, 'unauthenticated');
    expect(await reject(loadDashboard(backend(failing(e)).transport))).toBe(e);
  });

  test('un 401 de reportes manda sobre un 5xx de un listado', async () => {
    const e = api(ST.UNAUTHORIZED, 'unauthenticated');
    expect(await reject(loadDashboard(backend(failing(e), { pagado: failing(api(ST.SERVER)) }).transport))).toBe(e);
  });

  test('un 401 de un listado manda sobre un 5xx de reportes', async () => {
    const e = api(ST.UNAUTHORIZED, 'unauthenticated');
    expect(await reject(loadDashboard(backend(failing(api(ST.SERVER)), { low_stock: failing(e) }).transport))).toBe(e);
  });

  test('un 403 de un listado sigue relanzándose aunque reportes vaya bien (regresión T-145)', async () => {
    const e = api(ST.FORBIDDEN, 'forbidden');
    expect(await reject(loadDashboard(backend(() => salesBody(), { out_of_stock: failing(e) }).transport))).toBe(e);
  });
});
