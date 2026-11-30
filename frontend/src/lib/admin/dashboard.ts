// Datos del panel: una sola llamada a GET /reports/dashboard (T-141, D-073), que sustituye a los
// cinco listados de T-145. Todo o nada: cualquier error se relanza y lo trata la página
// (401 y 403 con `adminErrorResponse`; el resto, «No disponible»). Nada se calcula aquí.
import type { Money, Transport } from '../api/http';
import { getDashboard, type DashboardOrder, type DashboardStockItem } from '../api/admin-reports';

export type Count = { ok: true; total: number } | { ok: false };
export type Sales = { ok: true; net: Money; orders: number; from: string; to: string } | { ok: false };
export type DashboardData = {
  sales: Sales;
  toPrepare: Count;
  pendingPayment: Count;
  lowStock: Count;
  outOfStock: Count;
  ordersToPrepare: DashboardOrder[] | null;
  lowStockItems: DashboardStockItem[] | null;
};

const count = (total: number): Count => ({ ok: true, total });

export async function loadDashboard(t: Transport): Promise<DashboardData> {
  const d = await getDashboard(t);
  return {
    sales: { ok: true, ...d.sales },
    toPrepare: count(d.to_prepare),
    pendingPayment: count(d.pending_payment),
    lowStock: count(d.low_stock),
    outOfStock: count(d.out_of_stock),
    ordersToPrepare: d.orders_to_prepare,
    lowStockItems: d.low_stock_items,
  };
}
