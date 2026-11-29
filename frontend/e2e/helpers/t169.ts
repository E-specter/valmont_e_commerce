// Ayudante E2E de T-169 (reportes de punta a punta): siembra, por la API real, pedidos con cifras conocidas y los lleva a una ventana histórica
// aislada (enero-febrero de 2025) con SQL SOLO sobre pedidos de usuarios `qa-t142-%`, para que las cifras de la pantalla puedan compararse con las
// del servidor sin depender de otras ventas. Relojes propios `QA-T147-*` (los DEMO no se tocan). Todo se borra en `disposeReports`.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { liveEnv, type LiveEnv } from '../../tests/helpers/supabase-live';
import { API, createQaUser, deleteQaUser, type QaUser } from './admin';
import { adminOrder, api, makeAdult, purgeSuiteOrders, type Money } from './orders-live';
import { setStock } from './purchase';
import { activeCategories, addImage, api as adminApi, cleanup, createProductViaApi, unique } from './t147';

const DB_CONTAINER = 'supabase_db_valmont';
const PSQL_TIMEOUT_MS = 30_000;
const OK = 200;
const CREATED = 201;
const STOCK_UNITS = 8;
const TAGS = ['a', 'b', 'c'] as const;
const BUYER_TAGS = ['b1', 'b2', 'b3'];
const FIRST = 1;
const NONE = 0;
export const USER_PREFIX = 'qa-t142-t169-';
// Acepta "2025-01-07T04:59:59Z"; rechaza "2025-01-07'; --".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7DT%5Cd%7B2%7D%3A%5Cd%7B2%7D%3A%5Cd%7B2%7DZ%24&testString=2025-01-07T04%3A59%3A59Z
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
// Acepta "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24&testString=3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Ventana histórica aislada: nadie más vende en enero-febrero de 2025 (59 días). */
export const WINDOW = { from: '2025-01-01', to: '2025-02-28' };
const PRICE_A = 125_000;
const PRICE_B = 200_050;
const PRICE_C = 500_000;
export const PRICES = { a: PRICE_A, b: PRICE_B, c: PRICE_C } as const; // precio de lista: las promociones pueden bajarlo al comprar
export const CARD_REJECTED = '0002';
export const CARD_APPROVED = '4242';
export const RECIPIENT = 'Destinataria Reservada T169';
export const PHONE = '+51987001122';
export const STREET = 'Calle Secreta 987 T169';

export type Tag = 'a' | 'b' | 'c';
export type Seed = { id: string; name: string; slug: string; sku: string };
export type Reports = { env: LiveEnv; admin: QaUser; buyers: QaUser[]; customer: QaUser; products: Record<Tag, Seed>; orders: Record<string, string>; totals: Record<string, number> };

export type SalesApi = {
  from: string; to: string; group: string; timezone: string;
  totals: { orders: number; refunded_orders: number; gross: Money; refunded: Money; net: Money };
  series: { period: string; orders: number; gross: Money; refunded: Money; net: Money }[];
};
export type TopApi = { from: string; to: string; sort: string; items: { rank: number; product_id: string; sku: string; name: string; status: string; units: number; revenue: Money }[] };
export type StatusApi = { from: string; to: string; total: number; items: { status: string; count: number }[] };

function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], { encoding: 'utf8', timeout: PSQL_TIMEOUT_MS }).trim();
}
const uuid = (id: string): string => {
  if (!UUID.test(id)) throw new Error('id no válido');
  return id;
};
const instant = (iso: string): string => {
  if (!INSTANT.test(iso)) throw new Error('fecha no válida');
  return iso;
};

/** Llamada a un endpoint de reportes con el token de un usuario (sin lanzar por 4xx): estado, cabeceras y cuerpo de texto. */
export async function reportsRaw(token: string | null, path: string): Promise<{ status: number; headers: Headers; text: string }> {
  // T-207: GET idempotente; con toda la suite en paralelo el backend de :8000 cierra a veces un socket reutilizado (`TypeError: fetch failed` en el `beforeAll`): un reintento.
  const send = (): Promise<Response> => fetch(`${API}/api/v1/reports/${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  const res = await send().catch(() => send());
  return { status: res.status, headers: res.headers, text: await res.text() };
}
export async function reportsJson<T>(admin: QaUser, path: string): Promise<T> {
  const res = await reportsRaw(admin.token, path);
  if (res.status !== OK) throw new Error(`GET /reports/${path} → ${res.status}`);
  return JSON.parse(res.text) as T;
}

/** Mueve un pedido PROPIO de la suite a instantes dados (ventana histórica). `expired` deja el pedido vencido; sin él, conserva su vencimiento futuro. */
export function shiftOrder(orderId: string, at: { created: string; paid?: string; refunded?: string; expired?: boolean }): void {
  const sets = [`created_at = '${instant(at.created)}'`];
  if (at.paid) sets.push(`paid_at = '${instant(at.paid)}'`);
  if (at.refunded) sets.push(`refunded_at = '${instant(at.refunded)}'`);
  if (at.expired) sets.push(`expires_at = '${instant(at.created)}'::timestamptz + interval '1 hour'`);
  const out = psql(`UPDATE app.orders SET ${sets.join(', ')} WHERE id = '${uuid(orderId)}' AND user_id IN (SELECT id FROM auth.users WHERE email LIKE '${USER_PREFIX}%') RETURNING id`);
  if (!out.includes(orderId)) throw new Error('no se movió el pedido: no es de la suite');
}

type OrderOut = { id: string; status: string };
/** Carrito → pedido → pago con la tarjeta dada. Devuelve el id y el estado final del pedido. */
export async function buy(customer: QaUser, productId: string, quantity: number, last4: string): Promise<{ id: string; paid: boolean }> {
  const add = await api(customer, 'POST', '/cart/items', { body: { product_id: productId, quantity } });
  if (![OK, CREATED].includes(add.status)) throw new Error(`POST cart/items → ${add.status}`);
  const created = await api<OrderOut>(customer, 'POST', '/orders', {
    body: { delivery: { delivery_method: 'shipping', recipient_name: RECIPIENT, phone: PHONE, department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: STREET, reference: null } },
    headers: { 'idempotency-key': randomUUID() },
  });
  if (![OK, CREATED].includes(created.status)) throw new Error(`POST orders → ${created.status}`);
  const pay = await api<{ status: string }>(customer, 'POST', `/payments/orders/${created.body.id}/attempts`, { body: { card_last4: last4 }, headers: { 'idempotency-key': randomUUID() } });
  return { id: created.body.id, paid: pay.body?.status === 'approved' };
}

/** Transición del administrador (`en_preparacion`, `enviado`, `entregado`, `cancelado`). */
export async function transition(admin: QaUser, orderId: string, to: string): Promise<void> {
  const extra: Record<string, object> = { enviado: { carrier: 'Olva', tracking_code: 'QA0169' }, cancelado: { note: 'Prueba QA T-169' } };
  const body = { to, ...extra[to] };
  const res = await api(admin, 'POST', `/orders/admin/${orderId}/transitions`, { body });
  if (![OK, CREATED].includes(res.status)) throw new Error(`transición a ${to} → ${res.status}`);
}

/** Tres clientes adultos, el administrador y tres relojes propios con precio conocido, publicados y con stock. */
export async function createReports(): Promise<Reports> {
  const env = liveEnv();
  if (!env) throw new Error('Supabase local no disponible (npm run db:start)');
  const admin = await createQaUser(env, 't169-admin', 'admin');
  const buyers = await Promise.all(BUYER_TAGS.map((t) => createQaUser(env, `t169-${t}`, 'customer')));
  const customer = await createQaUser(env, 't169-cliente', 'customer');
  const world: Reports = { env, admin, buyers, customer, products: {} as Record<Tag, Seed>, orders: {}, totals: {} };
  await Promise.all(buyers.map(makeAdult));
  const category = (await activeCategories(admin))[NONE];
  if (!category) throw new Error('no hay una categoría activa');
  const mark = unique();
  await TAGS.reduce<Promise<void>>(async (prev, tag) => {
    await prev;
    const name = `Reloj QA T169 ${tag.toUpperCase()} ${mark}`;
    const made = await createProductViaApi(admin, category.id, { name, slug: `qa-t169-${tag}-${mark.toLowerCase()}`, price: { amount: PRICES[tag], currency: 'PEN' } });
    await addImage(admin, made.id, `Imagen de ${name}`);
    const published = await adminApi(admin, 'POST', `/catalog/admin/products/${made.id}/publish`);
    if (published.status !== OK) throw new Error(`publicar ${tag} → ${published.status}`);
    await setStock(admin, made.id, STOCK_UNITS);
    world.products[tag] = { id: made.id, name, slug: made.slug, sku: made.sku };
  }, Promise.resolve());
  return world;
}

/**
 * Siembra los seis pedidos de la ventana y uno reciente:
 *  O1 a×1 pagado (06/01/2025 23:59:59 Lima) · O2 a×2 en preparación (08/01) · O3 b×1 pagado y cancelado con reembolso (14/01) ·
 *  O4 c×1 entregado (03/02; después c se despublica) · O5 rechazada 0002, pendiente y vencida (20/01) · O6 pendiente vigente (21/01) ·
 *  O7 a×1 pagado AHORA (entra en el rango por defecto de 30 días).
 */
export async function seedReports(w: Reports): Promise<void> {
  const [b1, b2, b3] = w.buyers;
  const { a, b, c } = w.products;
  const o1 = await buy(b1, a.id, 1, CARD_APPROVED);
  const o2 = await buy(b1, a.id, 2, CARD_APPROVED);
  const o3 = await buy(b2, b.id, 1, CARD_APPROVED);
  const o4 = await buy(b2, c.id, 1, CARD_APPROVED);
  const o5 = await buy(b3, a.id, 1, CARD_REJECTED);
  const o6 = await buy(b3, b.id, 1, CARD_REJECTED);
  const o7 = await buy(b1, a.id, 1, CARD_APPROVED);
  [o1, o2, o3, o4, o7].forEach((o, i) => {
    if (!o.paid) throw new Error(`el pedido ${i + FIRST} no quedó pagado`);
  });
  if (o5.paid || o6.paid) throw new Error('la tarjeta 0002 debía rechazarse');
  await transition(w.admin, o2.id, 'en_preparacion');
  await transition(w.admin, o3.id, 'cancelado');
  await transition(w.admin, o4.id, 'en_preparacion');
  await transition(w.admin, o4.id, 'enviado');
  await transition(w.admin, o4.id, 'entregado');
  const un = await adminApi(w.admin, 'POST', `/catalog/admin/products/${c.id}/unpublish`);
  if (un.status !== OK) throw new Error(`despublicar c → ${un.status}`);
  Object.assign(w.orders, { o1: o1.id, o2: o2.id, o3: o3.id, o4: o4.id, o5: o5.id, o6: o6.id, o7: o7.id });
  // Importe REAL de cada pedido según orders (con las promociones vigentes): el oráculo no depende de reports. Se lee ANTES de mover los pedidos
  // para que ninguna lectura de orders marque el vencido (el vencimiento es perezoso, D-017).
  await Promise.all(Object.entries(w.orders).map(async ([key, id]) => {
    w.totals[key] = (await adminOrder(w.admin, id)).total.amount;
  }));
  shiftOrder(o1.id, { created: '2025-01-06T20:00:00Z', paid: '2025-01-07T04:59:59Z' });
  shiftOrder(o2.id, { created: '2025-01-08T14:50:00Z', paid: '2025-01-08T15:00:00Z' });
  shiftOrder(o3.id, { created: '2025-01-14T14:50:00Z', paid: '2025-01-14T15:00:00Z', refunded: '2025-01-15T15:00:00Z' });
  shiftOrder(o4.id, { created: '2025-02-03T14:50:00Z', paid: '2025-02-03T15:00:00Z' });
  shiftOrder(o5.id, { created: '2025-01-20T15:00:00Z', expired: true });
  shiftOrder(o6.id, { created: '2025-01-21T15:00:00Z' });
}

export type Leftovers = { users: number; orders: number; products: number; stock: { sku: string; on_hand: number; reserved: number }[] };

/** Borra pedidos, usuarios y relojes de la suite y devuelve lo que sobra (todo debe ser 0 y el stock inicial). */
export async function disposeReports(w: Reports): Promise<Leftovers> {
  const users = [w.admin, ...w.buyers, w.customer];
  const ids = Object.values(w.products).map((p) => p.id);
  ids.forEach((id) => purgeSuiteOrders(users, id, STOCK_UNITS));
  const stock = await Promise.all(
    ids.map(async (id) => {
      const s = (await adminApi<{ sku: string; on_hand: number; reserved: number }>(w.admin, 'GET', `/inventory/admin/stock/${id}`)).body;
      return { sku: s.sku, on_hand: s.on_hand, reserved: s.reserved };
    }),
  );
  await Promise.all([...w.buyers, w.customer].map((u) => deleteQaUser(w.env, u)));
  const products = await cleanup(w.admin);
  await deleteQaUser(w.env, w.admin);
  return { ...counts(), products, stock };
}

/** Usuarios `qa-t142-t169-%` y sus pedidos que existen ahora (solo lectura). */
export function counts(): { users: number; orders: number } {
  const [users, orders] = psql(
    `SELECT (SELECT count(*) FROM auth.users WHERE email LIKE '${USER_PREFIX}%'), (SELECT count(*) FROM app.orders WHERE user_id IN (SELECT id FROM auth.users WHERE email LIKE '${USER_PREFIX}%'))`,
  )
    .split('|')
    .map(Number);
  return { users, orders };
}

// Separa por cualquier espacio en blanco (también el duro de Intl): "S/\u00a01,250" → "S/ 1,250".
// Acepta "S/\u00a01,250" y "Pagado\n3"; rechaza nada (siempre parte).
// https://regex101.com/?regex=%5Cs%2B&testString=S%2F%C2%A01%2C250
const BLANKS = /\s+/;
/** Texto normalizado: espacios duros y saltos pasan a un espacio simple. */
export const squash = (text: string | null | undefined): string => (text ?? '').split(BLANKS).filter(Boolean).join(' ');

/** Estado GUARDADO de un pedido (solo lectura): `status|updated_at|reservas`. Sirve para probar que consultar reportes no escribe. */
export const rowState = (orderId: string): string =>
  psql(`SELECT status || '|' || updated_at || '|' || (SELECT count(*) FROM app.stock_reservations r WHERE r.order_id = o.id) FROM app.orders o WHERE o.id = '${uuid(orderId)}'`);
