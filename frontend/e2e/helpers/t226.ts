// Ayudantes de T-226 (E2E de Clientes y Auditoría): usuarios propios `qa-t226-*@example.test` con sesión REAL (Supabase local), pedidos por el API del
// backend de la suite y consultas SQL de solo lectura sobre `app.audit_log` (el oráculo de «abrir un perfil deja una fila; listar no»).
// Todo se acota a usuarios `qa-t226-%`: nunca se toca nada de otros usuarios. Límite conocido: `app.audit_log` es inmutable (trigger) y conserva sus
// filas; los usuarios y los pedidos de la suite sí se borran. Las claves viven solo en memoria.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cookieHeader, deleteUser, sessionCookies, signIn, type LiveEnv } from '../../tests/helpers/supabase-live';
import { apiCall, type Customer } from './assistant';

const DB_CONTAINER = 'supabase_db_valmont';
const EMAIL_PREFIX = 'qa-t226-';
const EMAIL_DOMAIN = 'example.test';
const QA_PHRASE = 'Qa-T226-Valmont-2026!';
const PSQL_TIMEOUT_MS = 30_000;
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const RADIX = 36;
const SKIP = 2;
const LEN = 7;
const PAGE = 48;
const MIN_STOCK = 2;
const SNIPPET = 300;
const APPROVED_LAST4 = '4242';
const PRIVACY_VERSION = '2026-11';
// Acepta "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24&testString=3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// Acepta un código de acción "orders.status_changed"; rechaza "x'; DROP".
// https://regex101.com/?regex=%5E%5Ba-z_%5D%2B(%5C.%5Ba-z_%5D%2B)%2B%24&testString=orders.status_changed
const ACTION = /^[a-z_]+(\.[a-z_]+)+$/;

export const SUITE_NAME_TAG = 'QA226';
export type Qa = Customer & { name: string | null };
export type Profile = { name?: string; phone?: string; birth?: string; marketing?: boolean; privacy?: boolean };

function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], {
    encoding: 'utf8',
    timeout: PSQL_TIMEOUT_MS,
  }).trim();
}
const uuid = (id: string): string => {
  if (!UUID.test(id)) throw new Error('id no válido');
  return id;
};
const suiteUser = (id: string): string => `user_id = '${uuid(id)}' AND user_id IN (SELECT id FROM auth.users WHERE email LIKE '${EMAIL_PREFIX}%')`;

async function adminApi<T>(env: LiveEnv, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${env.url}${path}`, {
    ...init,
    headers: { apikey: env.service, authorization: `Bearer ${env.service}`, 'content-type': 'application/json', ...init.headers },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`Supabase ${path} → ${res.status}`);
  return (body ? JSON.parse(body) : undefined) as T;
}

/**
 * Crea un usuario `qa-t226-<tag>-…@example.test` confirmado, con sesión real y perfil (lo crea el backend de la suite al primer `/identity/me`).
 * Con `role: 'admin'` lo promueve en la BD local. `profile` rellena nombre, teléfono y fecha por el API real (PATCH /identity/me).
 */
export async function createQa(env: LiveEnv, apiBase: string, tag: string, role: 'admin' | 'customer', profile: Profile = {}): Promise<Qa> {
  const email = `${EMAIL_PREFIX}${tag}-${Date.now()}-${Math.random().toString(RADIX).slice(SKIP, LEN)}@${EMAIL_DOMAIN}`;
  const created = await adminApi<{ id: string }>(env, '/auth/v1/admin/users', { method: 'POST', body: JSON.stringify({ email, password: QA_PHRASE, email_confirm: true }) });
  const user = { id: created.id, email, secret: QA_PHRASE };
  const session = await signIn(env, user);
  const cookies = await sessionCookies(env, session);
  const qa: Qa = { id: user.id, email, token: session.access_token, cookies, name: profile.name ?? null };
  const me = await apiCall<{ role: string }>(apiBase, qa, 'GET', '/identity/me');
  if (me.status !== HTTP_OK) throw new Error(`GET /identity/me → ${me.status}`);
  if (role === 'admin') {
    const out = psql(`UPDATE app.profiles SET role = 'admin' WHERE ${suiteUser(qa.id)} RETURNING user_id`);
    if (!out.includes(qa.id)) throw new Error('no se cambió el rol: el usuario no es de la suite');
  }
  const body = {
    ...(profile.name ? { full_name: profile.name } : {}),
    ...(profile.phone ? { phone: profile.phone } : {}),
    ...(profile.birth ? { birth_date: profile.birth } : {}),
    ...(profile.marketing !== undefined ? { marketing_opt_in: profile.marketing } : {}),
    ...(profile.privacy ? { accept_privacy_version: PRIVACY_VERSION } : {}),
  };
  if (Object.keys(body).length > 0) {
    const patched = await apiCall(apiBase, qa, 'PATCH', '/identity/me', { body });
    if (patched.status !== HTTP_OK) throw new Error(`PATCH /identity/me → ${patched.status} ${JSON.stringify(patched.body).slice(0, SNIPPET)}`);
  }
  return qa;
}

/** Borra el perfil y el usuario de Auth de un `qa-t226-*`. Silencioso si ya no existe. */
export async function dropQa(env: LiveEnv, qa: Qa | undefined): Promise<void> {
  if (qa) await deleteUser(env, { id: qa.id, email: qa.email, secret: '' });
}

export const cookieOf = (qa: Customer): string => cookieHeader(qa.cookies);

// --- auditoría: el oráculo -----------------------------------------------------------------------------------------------------------------------------
export type AuditRow = { id: number; action: string; entity_type: string; entity_id: string; actor_id: string | null; actor_role: string | null; request_id: string | null; before: unknown; after: unknown };

/** Cuántas filas de `app.audit_log` hay con esa acción y, opcionalmente, ese actor y esa entidad. */
export function auditCount(filter: { action: string; actorId?: string; entityId?: string }): number {
  if (!ACTION.test(filter.action)) throw new Error('acción no válida');
  const where = [
    `action = '${filter.action}'`,
    ...(filter.actorId ? [`actor_id = '${uuid(filter.actorId)}'`] : []),
    ...(filter.entityId ? [`entity_id = '${uuid(filter.entityId)}'`] : []),
  ].join(' AND ');
  return Number(psql(`SELECT count(*) FROM app.audit_log WHERE ${where}`));
}

/** Todas las filas de `app.audit_log` cuyo actor es ese usuario (para comprobar que LEER el registro o listar clientes no deja rastro). */
export function auditTotalBy(actorId: string): number {
  return Number(psql(`SELECT count(*) FROM app.audit_log WHERE actor_id = '${uuid(actorId)}'`));
}

/** Las filas completas (más reciente primero) de una acción sobre una entidad, como las guardó el servidor. */
export function auditRows(filter: { action: string; entityId: string }): AuditRow[] {
  if (!ACTION.test(filter.action)) throw new Error('acción no válida');
  const out = psql(
    `SELECT coalesce(json_agg(t ORDER BY t.id DESC), '[]'::json) FROM (SELECT id, action, entity_type, entity_id, actor_id, actor_role, request_id, before, after FROM app.audit_log WHERE action = '${filter.action}' AND entity_id = '${uuid(filter.entityId)}') t`,
  );
  return JSON.parse(out) as AuditRow[];
}

// --- pedidos por el API ---------------------------------------------------------------------------------------------------------------------------------
export type Stock = { product_id: string; sku: string; on_hand: number; available: number };
export type Placed = { id: string; number: string };
// Acepta "VMT-NAZ-43" y "DEMO-001"; rechaza "QA-T149-MX1".
// https://regex101.com/?regex=%5E(DEMO%7CVMT)-&testString=VMT-NAZ-43
const SEED_SKU = /^(DEMO|VMT)-/;

const must = <T>(res: { status: number; body: T }, expected: number[], what: string): T => {
  if (!expected.includes(res.status)) throw new Error(`${what} → ${res.status} ${JSON.stringify(res.body).slice(0, SNIPPET)}`);
  return res.body;
};

/** El reloj de la semilla con más disponibilidad (la suite compra 1 unidad). */
export async function pickProduct(apiBase: string, admin: Customer): Promise<Stock> {
  const page = must(await apiCall<{ items: (Stock & { product_status: string })[] }>(apiBase, admin, 'GET', `/inventory/admin/stock?status=in_stock&page_size=${PAGE}`), [HTTP_OK], 'GET stock');
  const best = page.items.filter((i) => i.product_status === 'published' && SEED_SKU.test(i.sku)).sort((a, b) => b.available - a.available)[0];
  if (!best || best.available < MIN_STOCK) throw new Error('Se necesita un reloj publicado con 2 unidades disponibles');
  return best;
}

/** Carrito → pedido → pago simulado (tarjeta 4242). El cliente debe ser mayor de edad (fecha de nacimiento en su perfil). */
export async function placePaidOrder(apiBase: string, customer: Customer, productId: string): Promise<Placed> {
  must(await apiCall(apiBase, customer, 'POST', '/cart/items', { body: { product_id: productId, quantity: 1 } }), [HTTP_OK, HTTP_CREATED], 'POST cart/items');
  const delivery = {
    delivery_method: 'shipping', recipient_name: `Destinataria ${SUITE_NAME_TAG}`, phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores',
    address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque',
  };
  const order = must(
    await apiCall<{ id: string; number: string }>(apiBase, customer, 'POST', '/orders', { body: { delivery }, headers: { 'idempotency-key': randomUUID() } }),
    [HTTP_OK, HTTP_CREATED],
    'POST orders',
  );
  const paid = must(
    await apiCall<{ status: string }>(apiBase, customer, 'POST', `/payments/orders/${order.id}/attempts`, { body: { card_last4: APPROVED_LAST4 }, headers: { 'idempotency-key': randomUUID() } }),
    [HTTP_OK, HTTP_CREATED],
    'POST payments',
  );
  if (paid.status !== 'approved') throw new Error(`el simulador no aprobó el pago (${paid.status})`);
  return { id: order.id, number: order.number };
}

/** El administrador lleva el pedido a otro estado por el API real (deja una entrada `orders.status_changed` con before/after). */
export async function transition(apiBase: string, admin: Customer, orderId: string, to: string): Promise<void> {
  must(await apiCall(apiBase, admin, 'POST', `/orders/admin/${uuid(orderId)}/transitions`, { body: { to } }), [HTTP_OK], 'POST transitions');
}

/**
 * Borra los pedidos (con pagos, reservas, movimientos, líneas, entrega e historial) y los carritos de los usuarios de la suite y devuelve `on_hand` del
 * producto a su valor inicial. Una sola transacción; la subconsulta exige el correo `qa-t226-%`.
 */
export function purgeOrders(users: Customer[], productId: string, onHand: number): void {
  const owners = users.map((u) => `'${uuid(u.id)}'`).join(', ');
  if (!owners) return;
  const mine = `(SELECT o.id FROM app.orders o WHERE o.user_id IN (${owners}) AND o.user_id IN (SELECT id FROM auth.users WHERE email LIKE '${EMAIL_PREFIX}%'))`;
  psql(
    [
      `DELETE FROM app.payment_attempts WHERE order_id IN ${mine}`,
      `DELETE FROM app.stock_reservations WHERE order_id IN ${mine}`,
      `DELETE FROM app.stock_movements WHERE order_id IN ${mine}`,
      `DELETE FROM app.order_status_history WHERE order_id IN ${mine}`,
      `DELETE FROM app.order_lines WHERE order_id IN ${mine}`,
      `DELETE FROM app.deliveries WHERE order_id IN ${mine}`,
      `DELETE FROM app.orders WHERE id IN ${mine}`,
      `DELETE FROM app.carts WHERE user_id IN (${owners}) AND user_id IN (SELECT id FROM auth.users WHERE email LIKE '${EMAIL_PREFIX}%')`,
      `UPDATE app.inventory_items SET on_hand = ${Math.trunc(onHand)} WHERE product_id = '${uuid(productId)}'`,
    ].join('; '),
  );
}

/** Fecha de hoy en Lima (YYYY-MM-DD), con un desplazamiento en días. */
export function limaDay(offsetDays = 0): string {
  const DAY_MS = 86_400_000;
  return new Date(Date.now() + offsetDays * DAY_MS).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}
