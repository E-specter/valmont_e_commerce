// Ayudantes de T-166 (cliente de reportes). Respuestas válidas según reports SPEC §7 (D-053) y variantes hostiles.
export const money = (amount: number, currency: string = 'PEN') => ({ amount, currency });
const ZERO = money(0);
const GROSS = 15800000;
const REFUNDED = 1200000;
const NET = 14600000;
const TWELVE = 12;
const SEVEN = 7;
const REVENUE = 59150000;

export const ORDER_STATUS_LIST = [
  'pendiente_pago',
  'pagado',
  'en_preparacion',
  'enviado',
  'listo_para_recojo',
  'entregado',
  'cancelado',
  'expirado',
] as const;

export const salesPoint = (over: Record<string, unknown> = {}) => ({
  period: '2026-11-01',
  orders: 0,
  gross: ZERO,
  refunded: ZERO,
  net: ZERO,
  ...over,
});

export const salesReport = (over: Record<string, unknown> = {}) => ({
  from: '2026-11-01',
  to: '2026-11-03',
  group: 'day',
  timezone: 'America/Lima',
  totals: { orders: TWELVE, refunded_orders: 1, gross: money(GROSS), refunded: money(REFUNDED), net: money(NET) },
  series: [salesPoint({ period: '2026-11-01' }), salesPoint({ period: '2026-11-02', orders: TWELVE, gross: money(GROSS), refunded: money(REFUNDED), net: money(NET) }), salesPoint({ period: '2026-11-03' })],
  ...over,
});

export const topProduct = (over: Record<string, unknown> = {}) => ({
  rank: 1,
  product_id: 'b1c9e4a2-5d7f-4a3b-9c10-0123456789ab',
  sku: 'VAL-AUR-001',
  name: 'Valmont Aurora',
  status: 'published',
  units: SEVEN,
  revenue: money(REVENUE),
  ...over,
});

export const topReport = (over: Record<string, unknown> = {}) => ({
  from: '2026-11-01',
  to: '2026-11-28',
  sort: 'units',
  items: [topProduct(), topProduct({ rank: 2, sku: 'VAL-DRF-002', name: 'Valmont Draft', status: 'draft', units: 3, revenue: money(0) })],
  ...over,
});

export const statusItems = (counts: number[] = [3, 5, 0, 0, 0, 0, 0, 0]) => ORDER_STATUS_LIST.map((status, i) => ({ status, count: counts[i] ?? 0 }));

export const statusReport = (over: Record<string, unknown> = {}) => ({
  from: '2026-11-01',
  to: '2026-11-28',
  total: 8,
  items: statusItems(),
  ...over,
});

