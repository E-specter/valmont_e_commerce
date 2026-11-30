import { afterEach, describe, expect, test, vi } from 'vitest';
import { loadDashboard } from '../../src/lib/admin/dashboard';
import { ApiError } from '../../src/lib/api/http';
import { recorder, ST } from '../helpers/t144';
import { SALES, dashboardBody, money } from '../helpers/t145';

// T-168 · el KPI `sales` de loadDashboard. T-141 (D-073) lo trae en la misma respuesta de GET /reports/dashboard (`sales.{from,to,net,orders}`):
// no hay quinta llamada ni degradación aparte; si falla algo, falla todo (t145-dashboard.test.ts). Transporte simulado, sin red.
const NONE = 0;
const NET_CENTS = 2_468_050;
const BIG_ORDERS = 41;
const BAD_GATEWAY = 502;

/** Resumen con `sales` pisado (solo sus claves). */
const withSales = (sales: Record<string, unknown>) => recorder(() => dashboardBody({ sales })).transport;
const reject = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
    return null;
  } catch (e) {
    return e;
  }
};

afterEach(() => vi.restoreAllMocks());

describe('T-168 · el KPI `sales` es lo que dice el servidor, sin cálculos', () => {
  test('con la API sana: { ok: true, net, orders, from, to } con los valores de `sales` del resumen', async () => {
    const data = await loadDashboard(recorder(() => dashboardBody()).transport);
    expect(data.sales).toEqual({ ok: true, net: SALES.net, orders: SALES.orders, from: SALES.from, to: SALES.to });
  });

  test('`net` llega tal cual (el resumen ya no trae bruto ni reembolsado y no se inventa ninguna otra cifra)', async () => {
    const data = await loadDashboard(recorder(() => dashboardBody()).transport);
    expect(data.sales.ok && data.sales.net.amount).toBe(SALES.net.amount);
    const json = JSON.stringify(data.sales);
    expect(json).not.toContain(String(SALES.gross.amount));
    expect(json).not.toContain(String(SALES.refunded.amount));
    expect(Object.keys(data.sales).sort()).toEqual(['from', 'net', 'ok', 'orders', 'to']);
  });

  test('`orders` es sales.orders del servidor', async () => {
    const data = await loadDashboard(withSales({ orders: BIG_ORDERS }));
    expect(data.sales.ok && data.sales.orders).toBe(BIG_ORDERS);
  });

  test('un neto de céntimos se conserva exacto', async () => {
    const data = await loadDashboard(withSales({ net: money(NET_CENTS) }));
    expect(data.sales.ok && data.sales.net).toEqual(money(NET_CENTS));
  });

  test('neto 0 y 0 pedidos es un dato válido, no un fallo', async () => {
    const data = await loadDashboard(withSales({ net: money(NONE), orders: NONE }));
    expect(data.sales).toEqual({ ok: true, net: money(NONE), orders: NONE, from: SALES.from, to: SALES.to });
  });

  test('el período es el efectivo del servidor, no uno calculado en el cliente', async () => {
    const data = await loadDashboard(withSales({ from: '2026-01-02', to: '2026-01-31' }));
    expect(data.sales.ok && [data.sales.from, data.sales.to]).toEqual(['2026-01-02', '2026-01-31']);
  });
});

describe('T-168 · todo o nada: un fallo de la llamada única no deja un KPI de ventas a medias', () => {
  const errors: [string, ApiError][] = [
    ['500', new ApiError(ST.SERVER, 'internal_error', 'x')],
    ['502', new ApiError(BAD_GATEWAY, 'bad_gateway', 'x')],
    ['503', new ApiError(ST.UNAVAILABLE, 'db_unavailable', 'x')],
    ['403', new ApiError(ST.FORBIDDEN, 'forbidden', 'x')],
    ['401', new ApiError(ST.UNAUTHORIZED, 'unauthenticated', 'x')],
    ['invalid_response', new ApiError(NONE, 'invalid_response', 'x')],
  ];

  test.each(errors)('%s: rechaza con el mismo error (ni sales { ok: false } ni datos parciales)', async (_k, e) => {
    const t = recorder(() => {
      throw e;
    }).transport;
    expect(await reject(loadDashboard(t))).toBe(e);
  });

  test('un `sales` con forma inválida hace fallar todo el resumen, no solo el KPI (invalid_response)', async () => {
    const bad: unknown[] = [null, 'x', { net: money(NONE) }, { ...(dashboardBody().sales as object), orders: -1 }, { ...dashboardBody().sales as object, net: { amount: -1, currency: 'PEN' } }, { ...dashboardBody().sales as object, net: { amount: NET_CENTS, currency: 'USD' } }];
    const results = await Promise.all(bad.map((sales) => reject(loadDashboard(recorder(() => ({ ...dashboardBody(), sales })).transport))));
    results.forEach((rejected) => {
      expect(rejected).toBeInstanceOf(ApiError);
      expect(rejected).toMatchObject({ status: NONE, code: 'invalid_response' });
    });
  });

  test('no escribe en la consola ni deja pasar el mensaje del backend', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    const e = new ApiError(ST.SERVER, 'internal_error', 'MSG-DEL-BACKEND-QX');
    const t = recorder(() => {
      throw e;
    }).transport;
    await reject(loadDashboard(t));
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});
