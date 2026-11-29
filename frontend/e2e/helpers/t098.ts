// Ayudantes E2E de T-098 (pago) y T-086 (confirmación): pedidos reales sembrados por el API como cliente adulto (`placeOrder`), lecturas de
// pagos por el API y un vencimiento forzado por SQL SOLO sobre pedidos de usuarios `qa-t142-*`. Todo lo que se crea se borra al terminar
// con `purgeSuiteOrders` (pedidos, pagos, reservas, movimientos) y el stock vuelve a su valor inicial. Sin datos reales de tarjeta.
import { execFileSync } from 'node:child_process';
import type { Page, Request } from '@playwright/test';
import { SEED_SKU, api, type OrderRef, type Stock } from './orders-live';
import type { QaUser } from './admin';

const DB_CONTAINER = 'supabase_db_valmont';
const EMAIL_PREFIX = 'qa-t142-';
const PSQL_TIMEOUT_MS = 30_000;
const HTTP_OK = 200;
const FUTURE_YEARS = 3;
const CENTURY = 100;
const PAD = 2;
// Acepta "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Tarjetas de prueba (payments R12), con Luhn válido: el simulador decide solo por los 4 últimos dígitos. */
export const CARDS = {
  approved: '4242 4242 4242 4242',
  declined: '4000 0000 0000 0002',
  funds: '4000 0000 0000 9995',
  expired: '4000 0000 0000 0069',
  gateway: '4000 0000 0000 0119',
} as const;
export const CVC = '7381';
export const PAN_DIGITS = '4242424242424242';
export const expiryText = (): string => `12/${String((new Date().getFullYear() + FUTURE_YEARS) % CENTURY).padStart(PAD, '0')}`;
export const EXPIRY_DIGITS = (): string => expiryText().replace('/', '');
/** Mensajes de payments en español (STATUS ui §11, `lib/purchase/messages.ts`). */
export const FAILURE_TEXT: Record<string, string> = {
  card_declined: 'Tu tarjeta fue rechazada',
  insufficient_funds: 'La tarjeta no tiene fondos suficientes',
  expired_card: 'La tarjeta está vencida',
  gateway_unavailable: 'El servicio de pagos no responde',
};

export type Attempt = { id: string; status: 'approved' | 'rejected'; failure_code: string | null; card_last4: string; amount: { amount: number } };
export type OrderPayments = { can_pay: boolean; attempts_left: number; attempts: Attempt[] };
export type OrderView = { id: string; number: string; status: string; total: { amount: number }; expires_in_seconds: number | null; estimated_delivery_on: string | null; can_cancel: boolean };

const asUuid = (id: string): string => {
  if (!UUID.test(id)) throw new Error('id no válido');
  return `'${id}'`;
};
function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], { encoding: 'utf8', timeout: PSQL_TIMEOUT_MS }).trim();
}
const mine = (): string => `user_id IN (SELECT id FROM auth.users WHERE email LIKE '${EMAIL_PREFIX}%')`;

export async function paymentsOf(user: QaUser, order: OrderRef): Promise<OrderPayments> {
  const r = await api<OrderPayments>(user, 'GET', `/payments/orders/${order.id}/attempts`);
  if (r.status !== HTTP_OK) throw new Error(`GET payments → ${r.status}`);
  return r.body;
}
export async function orderOf(user: QaUser, order: OrderRef): Promise<OrderView> {
  const r = await api<OrderView>(user, 'GET', `/orders/${order.id}`);
  if (r.status !== HTTP_OK) throw new Error(`GET orders/{id} → ${r.status}`);
  return r.body;
}
/** Cancela un pendiente por el API del cliente (libera su cupo de «pedidos sin pagar» y su stock). Silencioso si ya no se puede. */
export async function cancelPending(user: QaUser, order: OrderRef): Promise<void> {
  await api(user, 'POST', `/orders/${order.id}/cancel`, { body: {} }).catch(() => undefined);
}
/** Vence el pedido de la suite (30 min atrás) y lo materializa con una lectura; falla si no es de un usuario `qa-t142-*`. */
export async function expireNow(user: QaUser, order: OrderRef): Promise<void> {
  const out = psql(`UPDATE app.orders SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = ${asUuid(order.id)} AND ${mine()} RETURNING id`);
  if (!out.includes(order.id)) throw new Error('no se pudo vencer el pedido (no es de la suite)');
  const view = await orderOf(user, order);
  if (view.status !== 'expirado') throw new Error(`el pedido no pasó a expirado (${view.status})`);
}
/** Fila(s) de payment_attempts del pedido como JSON de texto: para comprobar que no hay datos de tarjeta en la BD. */
export function attemptRowsJson(order: OrderRef): string {
  return psql(`SELECT coalesce(json_agg(to_json(a)), '[]'::json) FROM app.payment_attempts a WHERE order_id = ${asUuid(order.id)} AND ${mine()}`);
}

/** Todo el tráfico del navegador: método, URL, cabeceras (completas) y cuerpo enviado. */
export type Seen = { method: string; url: string; headers: Record<string, string>; post: string | null };
export function recordRequests(page: Page): { all: Seen[]; flush: () => Promise<void> } {
  const pending: Promise<Seen>[] = [];
  const all: Seen[] = [];
  const capture = async (r: Request): Promise<Seen> => {
    try {
      return { method: r.method(), url: r.url(), headers: await r.allHeaders(), post: r.postData() };
    } catch {
      return { method: r.method(), url: r.url(), headers: {}, post: r.postData() };
    }
  };
  page.on('request', (r: Request) => void pending.push(capture(r)));
  return { all, flush: async () => void all.splice(0, all.length, ...(await Promise.all(pending))) };
}

/** Texto plano de una petición para buscar datos de tarjeta: URL, cabeceras y cuerpo. */
export const wireOf = (s: Seen): string => `${s.method} ${s.url}\n${JSON.stringify(s.headers)}\n${s.post ?? ''}`;

/** Claves de un cuerpo `application/x-www-form-urlencoded`. */
export const formKeys = (post: string | null): string[] => [...new URLSearchParams(post ?? '').keys()];

/** El número completo (con o sin separadores) aparece en el texto. */
export const hasPan = (s: string): boolean => [PAN_DIGITS, CARDS.approved, '4242-4242-4242-4242', '4242 4242', '42424242'].some((p) => s.includes(p));

/**
 * Producto de stock con unidades suficientes, el de MENOS disponibilidad que alcance: otras suites en paralelo (`pickStockProduct`) eligen
 * el de más, así se evita pisar su `on_hand`. La suite restaura `on_hand` al terminar (`purgeSuiteOrders`).
 */
export async function pickQuietProduct(admin: QaUser, needed: number): Promise<Stock> {
  const r = await api<{ items: (Stock & { product_status: string })[] }>(admin, 'GET', '/inventory/admin/stock?status=in_stock&page_size=48');
  if (r.status !== HTTP_OK) throw new Error(`GET stock → ${r.status}`);
  const fit = r.body.items.filter((i) => i.product_status === 'published' && SEED_SKU.test(i.sku) && i.available >= needed).sort((a, b) => a.available - b.available)[0];
  if (!fit) throw new Error(`Se necesita un producto publicado con ${needed} unidades disponibles`);
  return fit;
}
