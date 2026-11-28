// Pedidos del cliente en la tienda (orders SPEC §7; STATUS ui 11.5.3). Tipos 1:1 con el OpenAPI; importes
// y estados son los del servidor (RN-09). La administración vive en admin-orders.ts. Nunca viajan importes
// ni user_id (RN-10), ni se registra la dirección.
import type { OrderStatus } from './admin-orders';
import type { CartLineStatus } from './cart';
import { ApiError, type Money, type Page, type Transport } from './http';

export type { OrderStatus } from './admin-orders';
export type OrderLine = {
  product_id: string;
  sku: string;
  name: string;
  image: { url: string; alt: string } | null;
  quantity: number;
  list_price: Money;
  unit_price: Money;
  discount_amount: Money;
  line_total: Money;
  fulfillment: 'stock' | 'made_to_order';
  lead_time_days: number | null;
};
export type OrderDelivery = {
  delivery_method: 'shipping' | 'pickup';
  recipient_name: string;
  phone: string;
  department: string | null;
  province: string | null;
  district: string | null;
  address_line: string | null;
  reference: string | null;
  pickup_store: { name: string; address: string; hours: string } | null;
  carrier: string | null;
  tracking_code: string | null;
  shipped_at: string | null;
};
export type OrderHistoryEntry = {
  from_status: OrderStatus | null;
  status: OrderStatus;
  at: string;
  actor: 'customer' | 'admin' | 'system';
};
export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  total: Money;
  item_count: number;
  created_at: string;
  expires_at: string | null;
  estimated_delivery_on: string | null;
};
export type OrderDetail = OrderSummary & {
  paid_at: string | null;
  expires_in_seconds: number | null;
  subtotal: Money;
  shipping: Money;
  lines: OrderLine[];
  delivery: OrderDelivery;
  refund: { amount: Money; at: string } | null;
  history: OrderHistoryEntry[];
  can_cancel: boolean;
};
export type DeliveryInput =
  | {
      delivery_method: 'shipping';
      recipient_name: string;
      phone: string;
      department: string;
      province: string;
      district: string;
      address_line: string;
      reference?: string | null;
    }
  | { delivery_method: 'pickup'; recipient_name: string; phone: string };
export type CheckoutConflict =
  | { code: 'empty_selection' }
  | { code: 'pickup_unavailable' }
  | { code: 'idempotency_conflict' }
  | { code: 'birth_date_required' }
  | { code: 'underage' }
  | {
      code: 'checkout_blocked';
      issues: { product_id: string; status: CartLineStatus }[];
    }
  | { code: 'insufficient_stock'; product_ids: string[] }
  | { code: 'too_many_pending_orders'; max: number };

const CONFLICT = 409;
// UUID: acepta '123e4567-e89b-12d3-a456-426614174000'; rechaza 'abc' o '123e4567'.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MSG_BAD_SHAPE = 'Respuesta de pedidos no válida.';
const MSG_BAD_REQUEST_ID = 'Identificador de la operación no válido.';
const ORDER_STATUSES: readonly string[] = [
  'pendiente_pago',
  'pagado',
  'en_preparacion',
  'enviado',
  'listo_para_recojo',
  'entregado',
  'cancelado',
  'expirado',
];
const CART_STATUSES: readonly string[] = [
  'ok',
  'insufficient_stock',
  'out_of_stock',
  'unavailable',
];
const SIMPLE_CONFLICTS: readonly string[] = [
  'empty_selection',
  'pickup_unavailable',
  'idempotency_conflict',
  'birth_date_required',
  'underage',
];

const badInput = () => new ApiError(0, 'invalid_request', MSG_BAD_REQUEST_ID);
const needId = (id: unknown): void => {
  if (typeof id !== 'string' || id === '') throw badInput();
};
const bad = () => new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isMoney = (v: unknown): boolean =>
  isObj(v) && isNum(v.amount) && v.currency === 'PEN';
const isStatus = (v: unknown): boolean =>
  isStr(v) && ORDER_STATUSES.includes(v);

function isSummary(o: unknown): boolean {
  return (
    isObj(o) &&
    isStr(o.id) &&
    isStr(o.number) &&
    isStatus(o.status) &&
    isMoney(o.total) &&
    isNum(o.item_count) &&
    isStr(o.created_at)
  );
}
const isLine = (l: unknown): boolean =>
  isObj(l) &&
  isStr(l.product_id) &&
  isStr(l.name) &&
  isNum(l.quantity) &&
  isMoney(l.unit_price) &&
  isMoney(l.line_total);
const isHistory = (h: unknown): boolean =>
  isObj(h) && isStatus(h.status) && isStr(h.at);

function checkDetail(o: unknown): OrderDetail {
  if (!isSummary(o)) throw bad();
  const d = o as Record<string, unknown>;
  const ok =
    isMoney(d.subtotal) &&
    isMoney(d.shipping) &&
    Array.isArray(d.lines) &&
    d.lines.every(isLine) &&
    isObj(d.delivery) &&
    (d.delivery.delivery_method === 'shipping' ||
      d.delivery.delivery_method === 'pickup') &&
    Array.isArray(d.history) &&
    d.history.every(isHistory) &&
    typeof d.can_cancel === 'boolean';
  if (!ok) throw bad();
  return o as unknown as OrderDetail;
}

/** El cuerpo se arma con lista cerrada por modalidad: en `pickup` no viaja ningún campo de dirección. */
function deliveryBody(d: DeliveryInput): Record<string, unknown> {
  if (!isObj(d)) throw badInput();
  const texts =
    d.delivery_method === 'pickup'
      ? [d.recipient_name, d.phone]
      : [
          d.recipient_name,
          d.phone,
          d.department,
          d.province,
          d.district,
          d.address_line,
        ];
  const ref = d.delivery_method === 'shipping' ? d.reference : null;
  if (!texts.every(isStr) || (ref != null && !isStr(ref))) throw badInput();
  if (d.delivery_method === 'pickup') {
    return {
      delivery_method: 'pickup',
      recipient_name: d.recipient_name,
      phone: d.phone,
    };
  }
  return {
    delivery_method: 'shipping',
    recipient_name: d.recipient_name,
    phone: d.phone,
    department: d.department,
    province: d.province,
    district: d.district,
    address_line: d.address_line,
    reference: d.reference ?? null,
  };
}

/** POST /orders. `idempotencyKey` debe ser UUID (D-047); el cuerpo es solo `{delivery}`. */
export async function createOrder(
  t: Transport,
  idempotencyKey: string,
  delivery: DeliveryInput,
): Promise<OrderDetail> {
  if (typeof idempotencyKey !== 'string' || !UUID.test(idempotencyKey))
    throw badInput();
  return checkDetail(
    await t<unknown>({
      method: 'POST',
      path: '/orders',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: { delivery: deliveryBody(delivery) },
    }),
  );
}

/** GET /orders. `status` se repite (≤ 8); `page_size` ≤ 50. */
export async function listOrders(
  t: Transport,
  q: {
    status?: readonly OrderStatus[];
    page?: number;
    page_size?: number;
  } = {},
): Promise<Page<OrderSummary>> {
  const { status, page, page_size } = q;
  if (status !== undefined && !(Array.isArray(status) && status.every(isStr)))
    throw badInput();
  if (
    (page !== undefined && !Number.isInteger(page)) ||
    (page_size !== undefined && !Number.isInteger(page_size))
  )
    throw badInput();
  const r = await t<unknown>({
    method: 'GET',
    path: '/orders',
    query: { status, page, page_size },
  });
  if (!isObj(r) || !Array.isArray(r.items) || !r.items.every(isSummary))
    throw bad();
  if (!isNum(r.total) || !isNum(r.page) || !isNum(r.page_size)) throw bad();
  return r as unknown as Page<OrderSummary>;
}

export async function getOrder(
  t: Transport,
  orderId: string,
): Promise<OrderDetail> {
  needId(orderId);
  return checkDetail(
    await t<unknown>({
      method: 'GET',
      path: `/orders/${encodeURIComponent(orderId)}`,
    }),
  );
}

/** POST /orders/{id}/cancel, sin cuerpo. */
export async function cancelOrder(
  t: Transport,
  orderId: string,
): Promise<OrderDetail> {
  needId(orderId);
  return checkDetail(
    await t<unknown>({
      method: 'POST',
      path: `/orders/${encodeURIComponent(orderId)}/cancel`,
    }),
  );
}

const isIssue = (i: unknown): boolean =>
  isObj(i) &&
  isStr(i.product_id) &&
  isStr(i.status) &&
  CART_STATUSES.includes(i.status);

/** 409 de createOrder tipado por `code` y `details`; con otro error, o `details` mal formados, null. */
export function checkoutConflict(e: ApiError): CheckoutConflict | null {
  if (e.status !== CONFLICT) return null;
  const d = isObj(e.details) ? e.details : {};
  if (SIMPLE_CONFLICTS.includes(e.code))
    return { code: e.code } as CheckoutConflict;
  if (
    e.code === 'checkout_blocked' &&
    Array.isArray(d.issues) &&
    d.issues.every(isIssue)
  ) {
    return {
      code: 'checkout_blocked',
      issues: d.issues as { product_id: string; status: CartLineStatus }[],
    };
  }
  if (
    e.code === 'insufficient_stock' &&
    Array.isArray(d.product_ids) &&
    d.product_ids.every(isStr)
  ) {
    return {
      code: 'insufficient_stock',
      product_ids: d.product_ids as string[],
    };
  }
  if (e.code === 'too_many_pending_orders' && isNum(d.max))
    return { code: 'too_many_pending_orders', max: d.max };
  return null;
}

/** 409 `not_cancellable` con el estado actual del pedido. */
export function notCancellable(e: ApiError): { status: OrderStatus } | null {
  if (e.status !== CONFLICT || e.code !== 'not_cancellable') return null;
  const s = isObj(e.details) ? e.details.status : undefined;
  return isStatus(s) ? { status: s as OrderStatus } : null;
}
