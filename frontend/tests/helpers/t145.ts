// Ayudantes del panel /admin (T-145; T-141 lo reduce a una sola llamada): pedidos y stock del resumen, y un backend simulado
// de `/identity/me` y `/reports/dashboard`. Sin red.
import { vi } from 'vitest';
import type { StockItem, StockStatus } from '../../src/lib/api/admin-inventory';
import type { DashboardOrder, DashboardStockItem } from '../../src/lib/api/admin-reports';
import { ST } from './t142';
import { USER_ID, json, profile, type ProfileJson } from './t129';
import { BACKEND_MSG, apiError, manyOrders, money, pageOf, summary } from './t084';
import { text } from './ui';

export { BACKEND_MSG, apiError, money, pageOf, summary };

export const ME_PATH = '/api/v1/identity/me';
/** T-141 (D-073): la única llamada de datos del panel. Ruta relativa al transporte y ruta absoluta del `fetch`. */
export const DASHBOARD_PATH = '/api/v1/reports/dashboard';
export const DASHBOARD_ROUTE = '/reports/dashboard';
/** Las rutas que el panel ya NO debe pedir (las cinco llamadas de T-145 y T-168). */
export const OLD_ROUTES = ['/api/v1/orders/admin', '/api/v1/inventory/admin/stock', '/api/v1/reports/sales'] as const;

const T_PREPARE = 137;
const T_PENDING = 41;
const T_LOW = 23;
const T_OUT = 8;
/** Totales reales distintos entre sí y de la longitud de las listas, para que ninguno se confunda con un conteo de filas. */
export const TOTALS = { toPrepare: T_PREPARE, pendingPayment: T_PENDING, lowStock: T_LOW, outOfStock: T_OUT } as const;
export const KPI_LABELS = { toPrepare: 'Por preparar', pendingPayment: 'Pendientes de pago', lowStock: 'Stock bajo', sales: 'Ventas del período' } as const;

const N_ORDERS = 17;
const N_REFUNDED = 3;
const C_GROSS = 9_999_900;
const C_REFUNDED = 1_111_100;
const C_NET = 2_468_000;
/**
 * Reporte de ventas del servidor. `gross`, `refunded` y `net` son DELIBERADAMENTE incoherentes (net ≠ gross − refunded):
 * si la página calculara algo, se notaría. Lo que debe verse es `net` tal cual (D-R5).
 */
export const SALES = { orders: N_ORDERS, refunded_orders: N_REFUNDED, gross: money(C_GROSS), refunded: money(C_REFUNDED), net: money(C_NET), from: '2026-10-30', to: '2026-11-28' } as const;
export const salesBody = (over: { totals?: Record<string, unknown>; [k: string]: unknown } = {}): Record<string, unknown> => {
  const { totals, ...rest } = over;
  return {
    from: SALES.from,
    to: SALES.to,
    group: 'month',
    timezone: 'America/Lima',
    totals: { orders: SALES.orders, refunded_orders: SALES.refunded_orders, gross: SALES.gross, refunded: SALES.refunded, net: SALES.net, ...totals },
    series: [{ period: '2026-10-01', orders: SALES.orders, gross: SALES.gross, refunded: SALES.refunded, net: SALES.net }],
    ...rest,
  };
};

export const PREPARE_ROWS = 5;
export const LOW_ROWS = 4;
const HEX_WIDTH = 12;
const FIRST = 1;
const SAMPLE_TOTAL = 12_345_000;
const STEP = 100_000;
/** Orden recibido, deliberadamente no ascendente (la página pinta el orden recibido). */
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const RECEIVED_ORDER = [TWO, 0, FOUR, 1, THREE];
const RECEIVED_STOCK = [THREE, 1, 0, TWO];
const OUT_INDEX = 9;
const RADIX = 16;

/** Fila del resumen (REPORTS-D2): solo lo que pinta el panel, sin user_id, distrito ni SKU. */
const dashOrder = (o: ReturnType<typeof summary>): DashboardOrder => ({
  id: o.id,
  number: o.number,
  status: o.status,
  total: o.total,
  recipient_name: o.recipient_name,
  created_at: o.created_at,
});
export const ordersToPrepare = (): DashboardOrder[] => {
  const all = manyOrders(PREPARE_ROWS, { status: 'pagado' });
  return RECEIVED_ORDER.map((i) => dashOrder({ ...all[i], total: money(SAMPLE_TOTAL + i * STEP) }));
};

const hex = (n: number): string => n.toString(RADIX).padStart(HEX_WIDTH, '0');
export const stockItem = (i: number, over: Partial<StockItem> = {}): StockItem => ({
  product_id: `22222222-0000-4000-8000-${hex(i + FIRST)}`,
  sku: `DEMO-S${i + FIRST}`,
  name: `Reloj Bajo ${i + FIRST}`,
  product_status: 'published',
  on_hand: LOW_ROWS,
  reserved: 0,
  available: LOW_ROWS,
  status: 'low_stock' as StockStatus,
  ...over,
});
const dashStock = (i: StockItem): DashboardStockItem => ({ product_id: i.product_id, name: i.name, available: i.available });
export const lowStockItems = (): DashboardStockItem[] => RECEIVED_STOCK.map((i) => dashStock(stockItem(i, { available: i + FIRST })));
export const outItems = (): StockItem[] => [stockItem(OUT_INDEX, { on_hand: 0, available: 0, status: 'out_of_stock', name: 'Reloj Agotado' })];

/** Cuerpo sano de `GET /reports/dashboard` (reports SPEC §13). `over` pisa claves de primer nivel; `sales` pisa solo las suyas. */
export const dashboardBody = (over: Record<string, unknown> = {}): Record<string, unknown> => {
  const { sales, ...rest } = over;
  return {
    to_prepare: TOTALS.toPrepare,
    pending_payment: TOTALS.pendingPayment,
    low_stock: TOTALS.lowStock,
    out_of_stock: TOTALS.outOfStock,
    orders_to_prepare: ordersToPrepare(),
    low_stock_items: lowStockItems(),
    // `gross` y `refunded` ya no viajan: el resumen solo entrega el neto (D-073).
    sales: { from: SALES.from, to: SALES.to, net: SALES.net, orders: SALES.orders, ...(sales as object) },
    ...rest,
  };
};
/** Todo vacío pero válido. */
export const emptyDashboard = (): Record<string, unknown> =>
  dashboardBody({
    to_prepare: 0,
    pending_payment: 0,
    low_stock: 0,
    out_of_stock: 0,
    orders_to_prepare: [],
    low_stock_items: [],
    sales: { net: money(0), orders: 0 },
  });

export type Seen = { method: string; url: URL; auth: string | null; params: Record<string, string>; body: unknown };
type Reply = Response | Promise<Response>;
type Options = {
  role?: unknown;
  me?: () => Reply;
  /** Qué responde `GET /reports/dashboard` (un valor se serializa como JSON 200; una `Response` se usa tal cual; una excepción simula la red caída). */
  dashboard?: () => unknown;
};

/** `fetch` falso del panel. Registra método, URL, Bearer, parámetros y cuerpo de cada llamada. */
export function installPanelBackend(opts: Options = {}) {
  const calls: Seen[] = [];
  const meBody: Omit<ProfileJson, 'role'> & { role: unknown } = { ...profile({ user_id: USER_ID }), role: 'role' in opts ? opts.role : 'admin' };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const seen: Seen = {
      method: init?.method ?? 'GET',
      url,
      auth: new Headers(init?.headers).get('authorization'),
      params: Object.fromEntries(url.searchParams.entries()),
      body: init?.body ?? null,
    };
    calls.push(seen);
    if (url.pathname === ME_PATH) return opts.me ? opts.me() : json(meBody);
    if (url.pathname === DASHBOARD_PATH) {
      const out = opts.dashboard ? opts.dashboard() : dashboardBody();
      return out instanceof Response ? out : json(out);
    }
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    fetchMock,
    /** Las llamadas a `GET /reports/dashboard`. */
    data: (): Seen[] => calls.filter((c) => c.url.pathname === DASHBOARD_PATH),
    me: (): Seen[] => calls.filter((c) => c.url.pathname === ME_PATH),
    /** Cualquier llamada que no sea `/identity/me` ni el resumen (incluidas las cinco rutas antiguas). */
    others: (): Seen[] => calls.filter((c) => ![ME_PATH, DASHBOARD_PATH].includes(c.url.pathname)),
  };
}

/** Tarjeta KPI por su rótulo (`KpiCard`: `.kpi` con `.label` y `.value`). */
export const kpi = (scope: ParentNode, label: string): Element | undefined =>
  [...scope.querySelectorAll('.kpi')].find((k) => text(k.querySelector('.label')) === label);
export const kpiValue = (scope: ParentNode, label: string): string => text(kpi(scope, label)?.querySelector('.value'));
export const kpiState = (scope: ParentNode, label: string): string | null | undefined => kpi(scope, label)?.getAttribute('data-state');
export const kpiHint = (scope: ParentNode, label: string): string => text(kpi(scope, label)?.querySelector('.hint'));
export const errorKpis = (scope: ParentNode): Element[] => [...scope.querySelectorAll('.kpi[data-state="error"]')];
