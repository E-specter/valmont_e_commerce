import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadDashboard } from '../../src/lib/admin/dashboard';
import { ApiError } from '../../src/lib/api/http';
import { cleanQuery, recorder, ST } from '../helpers/t144';
import { DASHBOARD_ROUTE, OLD_ROUTES, TOTALS, dashboardBody, emptyDashboard, lowStockItems, ordersToPrepare } from '../helpers/t145';

// T-145 · lib/admin/dashboard.ts, reescrito por T-141 (D-073): `loadDashboard(t)` hace UNA llamada a GET /reports/dashboard y relanza
// cualquier error (todo o nada). Transporte simulado, sin red. La nueva forma y sus bordes están en t141-get-dashboard.test.ts.
const ONE = 1;
const NONE = 0;
const BIG_TOTAL = 9999;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;
const api = (status: number, code = 'internal_error') => new ApiError(status, code, 'MSG-DEL-BACKEND-QX');
const failing = (e: unknown) => () => {
  throw e;
};
const reject = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
};

afterEach(() => vi.restoreAllMocks());

describe('loadDashboard · una sola petición', () => {
  test('exactamente UN GET a /reports/dashboard, sin cuerpo ni parámetros', async () => {
    const { transport, seen } = recorder(() => dashboardBody());
    await loadDashboard(transport);
    expect(seen).toHaveLength(ONE);
    expect(seen[NONE].method).toBe('GET');
    expect(seen[NONE].path).toBe(DASHBOARD_ROUTE);
    expect(seen[NONE].body).toBeUndefined();
    expect(cleanQuery(seen[NONE].query)).toEqual({});
  });

  test('no pide ninguna de las rutas de las cinco llamadas antiguas (pedidos, stock, ventas)', async () => {
    const { transport, seen } = recorder(() => dashboardBody());
    await loadDashboard(transport);
    const legacy = OLD_ROUTES.map((p) => p.replace('/api/v1', ''));
    expect(seen.filter((r) => legacy.includes(r.path))).toEqual([]);
    expect(new Set(seen.map((r) => r.path))).toEqual(new Set([DASHBOARD_ROUTE]));
  });

  test('con respuestas lentas sigue siendo una sola petición (no reintenta ni encadena)', async () => {
    const { transport, seen } = recorder(() => dashboardBody());
    await Promise.all([loadDashboard(transport), loadDashboard(transport)]);
    expect(seen).toHaveLength(ONE + ONE);
  });
});

describe('loadDashboard · con la API sana', () => {
  test('cada Count lleva el total del servidor (no la longitud de la lista) y las listas llegan en el orden recibido', async () => {
    const data = await loadDashboard(recorder(() => dashboardBody()).transport);
    expect(data.toPrepare).toEqual({ ok: true, total: TOTALS.toPrepare });
    expect(data.pendingPayment).toEqual({ ok: true, total: TOTALS.pendingPayment });
    expect(data.lowStock).toEqual({ ok: true, total: TOTALS.lowStock });
    expect(data.outOfStock).toEqual({ ok: true, total: TOTALS.outOfStock });
    expect(data.ordersToPrepare).toEqual(ordersToPrepare());
    expect(data.ordersToPrepare?.map((o) => o.number)).toEqual(ordersToPrepare().map((o) => o.number));
    expect(data.lowStockItems).toEqual(lowStockItems());
    expect(data.ordersToPrepare).toHaveLength(ordersToPrepare().length);
  });

  test('total 0 es un dato válido: { ok: true, total: 0 } con la lista vacía', async () => {
    const data = await loadDashboard(recorder(() => emptyDashboard()).transport);
    [data.toPrepare, data.pendingPayment, data.lowStock, data.outOfStock].forEach((c) => expect(c).toEqual({ ok: true, total: NONE }));
    expect(data.ordersToPrepare).toEqual([]);
    expect(data.lowStockItems).toEqual([]);
  });

  test('no calcula nada: un total mayor que las filas se devuelve tal cual', async () => {
    const data = await loadDashboard(recorder(() => dashboardBody({ to_prepare: BIG_TOTAL })).transport);
    expect(data.toPrepare).toEqual({ ok: true, total: BIG_TOTAL });
  });

  test('no escribe en la consola', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await loadDashboard(recorder(() => dashboardBody()).transport);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('loadDashboard · todo o nada: cualquier error se relanza, nunca un panel parcial', () => {
  const errors: [string, unknown][] = [
    ['401', api(ST.UNAUTHORIZED, 'unauthenticated')],
    ['403', api(ST.FORBIDDEN, 'forbidden')],
    ['404', api(ST.NOT_FOUND, 'not_found')],
    ['422', api(ST.INVALID, 'validation_error')],
    ['500', api(ST.SERVER)],
    ['502', api(BAD_GATEWAY, 'bad_gateway')],
    ['503 db_unavailable', api(ST.UNAVAILABLE, 'db_unavailable')],
    ['504', api(GATEWAY_TIMEOUT, 'gateway_timeout')],
    ['red caída', new ApiError(NONE, 'network', 'sin conexión')],
    ['tiempo agotado', new ApiError(NONE, 'timeout', 'lento')],
    ['invalid_response del cliente', new ApiError(NONE, 'invalid_response', 'forma')],
    ['error no tipado', new TypeError('fetch failed')],
  ];

  test.each(errors)('%s: loadDashboard rechaza con el MISMO error y no devuelve datos', async (_k, e) => {
    const rejected = await reject(loadDashboard(recorder(failing(e)).transport));
    expect(rejected).toBe(e);
  });

  test.each(errors)('%s: no escribe en la consola', async (_k, e) => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await reject(loadDashboard(recorder(failing(e)).transport));
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });

  test('un 5xx NO se traduce en un resultado con { ok: false } (el panel no degrada por bloques)', async () => {
    const result = await loadDashboard(recorder(failing(api(ST.SERVER))).transport).then(
      (d) => d,
      () => 'rechazado',
    );
    expect(result).toBe('rechazado');
  });
});

describe('loadDashboard · una respuesta 200 con forma inesperada es invalid_response (se relanza)', () => {
  const bad: [string, unknown][] = [
    ['null', null],
    ['un objeto vacío', {}],
    ['un arreglo', []],
    ['un texto', 'texto'],
    ['sin to_prepare', (() => { const b = dashboardBody(); delete b.to_prepare; return b; })()],
    ['to_prepare negativo', dashboardBody({ to_prepare: -1 })],
    ['out_of_stock como texto', dashboardBody({ out_of_stock: '8' })],
    ['orders_to_prepare que no es un arreglo', dashboardBody({ orders_to_prepare: { 0: 'x' } })],
    ['una fila de pedido sin número', dashboardBody({ orders_to_prepare: [{ id: 'x' }] })],
    ['low_stock_items con una fila nula', dashboardBody({ low_stock_items: [null] })],
    ['sales sin net', dashboardBody({ sales: { net: undefined } })],
  ];

  test.each(bad)('%s → ApiError 0 invalid_response', async (_k, body) => {
    const rejected = await reject(loadDashboard(recorder(() => body).transport));
    expect(rejected).toBeInstanceOf(ApiError);
    expect(rejected).toMatchObject({ status: 0, code: 'invalid_response' });
  });
});
