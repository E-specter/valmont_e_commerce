// Reportes del backoffice (reports SPEC §7). Tipos 1:1 con el contrato; los importes son los del
// servidor (RN-09): nada se calcula aquí. 401/403/422/503 llegan como ApiError; una forma
// inesperada, como ApiError 'invalid_response'.
import { ApiError, type Money, type Transport } from './http';
import type { OrderStatus } from './admin-orders';

export type ReportGroup = 'day' | 'week' | 'month';
export type TopSort = 'units' | 'revenue';

export type SalesPoint = { period: string; orders: number; gross: Money; refunded: Money; net: Money };
export type SalesReport = {
  from: string;
  to: string;
  group: ReportGroup;
  timezone: 'America/Lima';
  totals: { orders: number; refunded_orders: number; gross: Money; refunded: Money; net: Money };
  series: SalesPoint[];
};
export type TopProduct = {
  rank: number;
  product_id: string;
  sku: string;
  name: string;
  status: 'published' | 'draft';
  units: number;
  revenue: Money;
};
export type TopProductsReport = { from: string; to: string; sort: TopSort; items: TopProduct[] };
export type StatusCount = { status: OrderStatus; count: number };
export type OrdersByStatusReport = { from: string; to: string; total: number; items: StatusCount[] };
/** Resumen del panel (reports SPEC §13, T-141): solo los campos que pinta el panel. */
export type DashboardOrder = { id: string; number: string; status: OrderStatus; total: Money; recipient_name: string; created_at: string };
export type DashboardStockItem = { product_id: string; name: string; available: number };
export type Dashboard = {
  to_prepare: number;
  pending_payment: number;
  low_stock: number;
  out_of_stock: number;
  orders_to_prepare: DashboardOrder[];
  low_stock_items: DashboardStockItem[];
  sales: { from: string; to: string; net: Money; orders: number };
};
/** Fechas 'YYYY-MM-DD'; sin ellas el servidor aplica sus últimos 30 días. */
export type ReportRange = { from?: string; to?: string };

const MSG_BAD_SHAPE = 'Respuesta no válida del servidor.';
const STATUSES: readonly string[] = [
  'pendiente_pago',
  'pagado',
  'en_preparacion',
  'enviado',
  'listo_para_recojo',
  'entregado',
  'cancelado',
  'expirado',
];

const bad = () => new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isStr = (v: unknown): boolean => typeof v === 'string';
const isMoney = (v: unknown): boolean =>
  isObj(v) && typeof v.amount === 'number' && Number.isInteger(v.amount) && v.amount >= 0 && v.currency === 'PEN';

function check<T>(ok: boolean, v: unknown): T {
  if (!ok) throw bad();
  return v as T;
}

const isPoint = (p: unknown): boolean =>
  isObj(p) && isStr(p.period) && isCount(p.orders) && [p.gross, p.refunded, p.net].every(isMoney);
const isTotals = (t: unknown): boolean =>
  isObj(t) && isCount(t.orders) && isCount(t.refunded_orders) && [t.gross, t.refunded, t.net].every(isMoney);
const isTop = (i: unknown): boolean =>
  isObj(i) &&
  isCount(i.rank) &&
  isStr(i.product_id) &&
  isStr(i.sku) &&
  isStr(i.name) &&
  (i.status === 'published' || i.status === 'draft') &&
  isCount(i.units) &&
  isMoney(i.revenue);
const isStatusCount = (i: unknown): boolean =>
  isObj(i) && typeof i.status === 'string' && STATUSES.includes(i.status) && isCount(i.count);

/** GET /reports/sales. Solo viajan las claves recibidas. */
export async function getSalesReport(t: Transport, q: ReportRange & { group?: ReportGroup } = {}): Promise<SalesReport> {
  const { from, to, group } = q;
  const r = await t<unknown>({ method: 'GET', path: '/reports/sales', query: { from, to, group } });
  return check<SalesReport>(
    isObj(r) &&
      isStr(r.from) &&
      isStr(r.to) &&
      (r.group === 'day' || r.group === 'week' || r.group === 'month') &&
      r.timezone === 'America/Lima' &&
      isTotals(r.totals) &&
      Array.isArray(r.series) &&
      r.series.every(isPoint),
    r,
  );
}

/** GET /reports/top-products. `limit` entre 1 y 50 lo valida el servidor. */
export async function getTopProducts(
  t: Transport,
  q: ReportRange & { limit?: number; sort?: TopSort } = {},
): Promise<TopProductsReport> {
  const { from, to, limit, sort } = q;
  const r = await t<unknown>({ method: 'GET', path: '/reports/top-products', query: { from, to, limit, sort } });
  return check<TopProductsReport>(
    isObj(r) &&
      isStr(r.from) &&
      isStr(r.to) &&
      (r.sort === 'units' || r.sort === 'revenue') &&
      Array.isArray(r.items) &&
      r.items.every(isTop),
    r,
  );
}

/** GET /reports/orders-by-status. */
export async function getOrdersByStatus(t: Transport, q: ReportRange = {}): Promise<OrdersByStatusReport> {
  const { from, to } = q;
  const r = await t<unknown>({ method: 'GET', path: '/reports/orders-by-status', query: { from, to } });
  return check<OrdersByStatusReport>(
    isObj(r) &&
      isStr(r.from) &&
      isStr(r.to) &&
      isCount(r.total) &&
      Array.isArray(r.items) &&
      r.items.length === STATUSES.length &&
      r.items.every((i, n) => isStatusCount(i) && (i as StatusCount).status === STATUSES[n]),
    r,
  );
}

const isDashOrder = (o: unknown): boolean =>
  isObj(o) &&
  isStr(o.id) &&
  isStr(o.number) &&
  typeof o.status === 'string' &&
  STATUSES.includes(o.status) &&
  isMoney(o.total) &&
  isStr(o.recipient_name) &&
  isStr(o.created_at);
const isDashStock = (i: unknown): boolean =>
  isObj(i) && isStr(i.product_id) && isStr(i.name) && typeof i.available === 'number' && Number.isInteger(i.available);

/** GET /reports/dashboard (T-141). Sin parámetros: las ventas son las de los últimos 30 días del servidor. */
export async function getDashboard(t: Transport): Promise<Dashboard> {
  const r = await t<unknown>({ method: 'GET', path: '/reports/dashboard' });
  return check<Dashboard>(
    isObj(r) &&
      [r.to_prepare, r.pending_payment, r.low_stock, r.out_of_stock].every(isCount) &&
      Array.isArray(r.orders_to_prepare) &&
      r.orders_to_prepare.every(isDashOrder) &&
      Array.isArray(r.low_stock_items) &&
      r.low_stock_items.every(isDashStock) &&
      isObj(r.sales) &&
      isStr(r.sales.from) &&
      isStr(r.sales.to) &&
      isMoney(r.sales.net) &&
      isCount(r.sales.orders),
    r,
  );
}
