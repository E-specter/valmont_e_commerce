// Pagos simulados (payments SPEC §7; STATUS ui 11.5.3). La capa de red solo conoce los 4 últimos dígitos
// de la tarjeta (D-043 P-1): ninguna función ni tipo recibe número completo, vencimiento ni código de seguridad.
import type { OrderStatus } from './admin-orders';
import { ApiError, type Money, type Transport } from './http';

export type FailureCode =
  'card_declined' | 'insufficient_funds' | 'expired_card' | 'order_expired';
export type PaymentAttempt = {
  id: string;
  order_id: string;
  status: 'approved' | 'rejected';
  failure_code: FailureCode | null;
  amount: Money;
  card_last4: string;
  created_at: string;
};
export type OrderPayments = {
  order_id: string;
  can_pay: boolean;
  attempts_left: number;
  attempts: PaymentAttempt[];
};
export type PaymentConflict =
  | { code: 'order_not_payable'; status: OrderStatus }
  | { code: 'order_already_paid' }
  | { code: 'too_many_attempts'; max: number }
  | { code: 'idempotency_key_reused' };

const CONFLICT = 409;
const UNAVAILABLE = 503;
// UUID: acepta '123e4567-e89b-12d3-a456-426614174000'; rechaza 'abc' o '123e4567'.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Últimos 4 dígitos: acepta '4242'; rechaza '42424242' o 'abcd'.
const LAST4 = /^[0-9]{4}$/;
const MSG_BAD_SHAPE = 'Respuesta de pagos no válida.';
const MSG_BAD_INPUT = 'Datos del pago no válidos.';
const FAILURES: readonly string[] = [
  'card_declined',
  'insufficient_funds',
  'expired_card',
  'order_expired',
];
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

const bad = () => new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isMoney = (v: unknown): boolean =>
  isObj(v) && isNum(v.amount) && v.currency === 'PEN';

function isAttempt(a: unknown): a is PaymentAttempt {
  if (
    !isObj(a) ||
    !isStr(a.id) ||
    !isStr(a.order_id) ||
    !isMoney(a.amount) ||
    !isStr(a.card_last4)
  )
    return false;
  if (a.status === 'approved') return a.failure_code === null;
  return (
    a.status === 'rejected' &&
    isStr(a.failure_code) &&
    FAILURES.includes(a.failure_code)
  );
}

// typeof primero: RegExp.test convertiría un objeto con toString() en texto y lo dejaría pasar.
const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && UUID.test(v);
const checkInput = (orderId: unknown) => {
  if (!isUuid(orderId)) throw new ApiError(0, 'invalid_request', MSG_BAD_INPUT);
};

/** POST /payments/orders/{id}/attempts. Cuerpo exactamente `{ card_last4 }`. Un rechazo es resultado, no error. */
export async function payOrder(
  t: Transport,
  orderId: string,
  idempotencyKey: string,
  cardLast4: string,
): Promise<PaymentAttempt> {
  checkInput(orderId);
  if (
    !isUuid(idempotencyKey) ||
    typeof cardLast4 !== 'string' ||
    !LAST4.test(cardLast4)
  )
    throw new ApiError(0, 'invalid_request', MSG_BAD_INPUT);
  const r = await t<unknown>({
    method: 'POST',
    path: `/payments/orders/${encodeURIComponent(orderId)}/attempts`,
    headers: { 'Idempotency-Key': idempotencyKey },
    body: { card_last4: String(cardLast4) },
  });
  if (!isAttempt(r)) throw bad();
  return r;
}

export async function getOrderPayments(
  t: Transport,
  orderId: string,
): Promise<OrderPayments> {
  checkInput(orderId);
  const r = await t<unknown>({
    method: 'GET',
    path: `/payments/orders/${encodeURIComponent(orderId)}/attempts`,
  });
  if (
    !isObj(r) ||
    !isStr(r.order_id) ||
    typeof r.can_pay !== 'boolean' ||
    !isNum(r.attempts_left)
  )
    throw bad();
  if (!Array.isArray(r.attempts) || !r.attempts.every(isAttempt)) throw bad();
  return r as unknown as OrderPayments;
}

/** 409 tipado por `code` y `details`; con otro error, o `details` mal formados, null. */
export function paymentConflict(e: ApiError): PaymentConflict | null {
  if (e.status !== CONFLICT) return null;
  const d = isObj(e.details) ? e.details : {};
  if (e.code === 'order_already_paid' || e.code === 'idempotency_key_reused')
    return { code: e.code };
  if (e.code === 'too_many_attempts' && isNum(d.max))
    return { code: 'too_many_attempts', max: d.max };
  if (
    e.code === 'order_not_payable' &&
    isStr(d.status) &&
    ORDER_STATUSES.includes(d.status)
  ) {
    return { code: 'order_not_payable', status: d.status as OrderStatus };
  }
  return null;
}

export function gatewayUnavailable(e: ApiError): boolean {
  return e.status === UNAVAILABLE && e.code === 'payment_gateway_unavailable';
}
