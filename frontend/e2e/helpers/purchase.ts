// Ayudantes E2E de T-153 (compra integral del cliente): un "mundo" de la suite (administrador, relojes propios `QA-T147-*` con imagen y stock, usuarios
// `qa-t142-t153-*`), las acciones de pantalla comunes (ficha, carrito, checkout, pago, teclado) y la verificación de limpieza por SQL. Reutiliza los
// ayudantes de T-082/T-098/T-146/T-147. Los relojes DEMO de la semilla NO se tocan: la compra se hace sobre relojes de la suite, que se borran al terminar.
// Todo pedido y usuario creado se borra en `disposeWorld`; solo se actúa sobre usuarios `qa-t142-%` y productos `QA-T147-%`. Sin datos reales de tarjeta.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './admin';
import { api, makeAdult, purgeSuiteOrders, stockOf, suiteOrderCount } from './orders-live';
import { CVC, expiryText } from './t098';
import { activeCategories, addImage, api as adminApi, cleanup, createProductViaApi, unique } from './t147';

export const PORT = process.env.E2E_PORT ?? '4321';
export const BASE = `http://localhost:${PORT}`;
export const HOOK_TIMEOUT = 480_000;
export const TEST_TIMEOUT = 150_000;
export const OK = 200;
export const CREATED = 201;
export const FOUND = 302;
export const SEE_OTHER = 303;
export const BAD_REQUEST = 400;
export const SERVER_ERROR = 500;
export const FORBIDDEN = 403;
export const NOT_FOUND = 404;
export const CONFLICT = 409;
export const UNSUPPORTED = 415;
export const UNPROCESSABLE = 422;
export const NONE = 0;
export const ONE = 1;
export const TWO = 2;
export const THREE = 3;
export const STOCK_UNITS = 8;
const W_DESKTOP = 1280;
const H_DESKTOP = 800;
const W_PHONE = 375;
const H_PHONE = 812;
const CENTS_PER_SOL = 100;
export const WIDE = { width: W_DESKTOP, height: H_DESKTOP };
export const NARROW = { width: W_PHONE, height: H_PHONE };
export const FOREIGN_ORIGINS: (string | null)[] = ['https://evil.example', 'null', 'http://localhost:4999', null];
export const DELIVERY = {
  recipient_name: 'Cliente QA T-153', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque',
};
export const FIELD_ORDER = ['recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference'] as const;
const DB_CONTAINER = 'supabase_db_valmont';
const PSQL_TIMEOUT_MS = 30_000;
const TAB_LIMIT = 150;
const PAN_TEXT = ['4242424242424242', '4242 4242 4242 4242', '4000000000000002'];
// Acepta "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24&testString=3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export type Seeded = { id: string; name: string; slug: string };
export type World = { env: LiveEnv; admin: QaUser; products: Record<string, Seeded>; users: QaUser[] };
type CartApi = { items: { product_id: string; quantity: number; selected: boolean; status: string }[]; total: { amount: number }; item_count: number; selected_count: number; can_checkout: boolean };
type WishApi = { items: { product_id: string; status: string }[]; item_count: number };

function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], { encoding: 'utf8', timeout: PSQL_TIMEOUT_MS }).trim();
}

/** Fija las unidades físicas de un reloj de la suite (entrada al principio; después, ajuste al valor contado). */
export async function setStock(admin: QaUser, productId: string, units: number): Promise<void> {
  const current = (await adminApi<{ on_hand: number }>(admin, 'GET', `/inventory/admin/stock/${productId}`)).body.on_hand;
  if (current === units) return;
  const body = units > current ? { kind: 'entrada', quantity: units - current } : { kind: 'ajuste_inventario', quantity: units };
  const res = await adminApi(admin, 'POST', `/inventory/admin/stock/${productId}/movements`, { ...body, note: 'QA T-153' });
  expect([CREATED, OK, UNPROCESSABLE], `stock de ${productId}`).toContain(res.status);
}

/** Crea el administrador y los relojes de la suite (publicados, con imagen y `STOCK_UNITS` unidades). */
export async function createWorld(tags: string[]): Promise<World> {
  const env = liveEnv();
  if (!env) throw new Error('Supabase local no disponible (npm run db:start)');
  const admin = await createQaUser(env, 't153-admin', 'admin');
  const world: World = { env, admin, products: {}, users: [admin] };
  const category = (await activeCategories(admin))[NONE];
  if (!category) throw new Error('no hay una categoría activa para los relojes de la suite');
  const mark = unique();
  await tags.reduce<Promise<void>>(async (prev, tag) => {
    await prev;
    const name = `Reloj QA T153 ${tag} ${mark}`;
    const made = await createProductViaApi(admin, category.id, { name, slug: `qa-t153-${tag}-${mark.toLowerCase()}` });
    await addImage(admin, made.id, `Imagen de ${name}`);
    expect((await adminApi(admin, 'POST', `/catalog/admin/products/${made.id}/publish`)).status, `publicar ${tag}`).toBe(OK);
    await setStock(admin, made.id, STOCK_UNITS);
    world.products[tag] = { id: made.id, name, slug: made.slug };
  }, Promise.resolve());
  return world;
}

/** Cliente adulto de la suite (comprar exige fecha de nacimiento, D-045). */
export async function newCustomer(world: World, tag: string, adult = true): Promise<QaUser> {
  const user = await createQaUser(world.env, `t153-${tag}`, 'customer');
  world.users.push(user);
  if (adult) await makeAdult(user);
  return user;
}

export type Leftovers = { orders: number; stock: { sku: string; on_hand: number; reserved: number }[]; productsLeft: number };

/**
 * Limpieza y comprobación: pedidos (y pagos, reservas, movimientos, carritos) de los usuarios de la suite fuera, `on_hand` de cada reloj al valor
 * inicial, usuarios y relojes borrados. Devuelve lo que quedó para que la prueba lo afirme en `afterAll`.
 */
export async function disposeWorld(world: World): Promise<Leftovers> {
  const ids = Object.values(world.products).map((p) => p.id);
  ids.forEach((id) => purgeSuiteOrders(world.users, id, STOCK_UNITS));
  const stock = await Promise.all(ids.map((id) => stockOf(world.admin, id)));
  const orders = suiteOrderCount(world.users);
  await Promise.all(world.users.filter((u) => u !== world.admin).map((u) => deleteQaUser(world.env, u)));
  const productsLeft = await cleanup(world.admin);
  await deleteQaUser(world.env, world.admin);
  return { orders, stock: stock.map((s) => ({ sku: s.sku, on_hand: s.on_hand, reserved: s.reserved })), productsLeft };
}

export function expectClean(left: Leftovers): void {
  expect(left.orders, 'quedaron pedidos de la suite').toBe(NONE);
  left.stock.forEach((s) => {
    expect(s.on_hand, `on_hand de ${s.sku} no volvió a su valor inicial`).toBe(STOCK_UNITS);
    expect(s.reserved, `las reservas de ${s.sku} no volvieron a cero`).toBe(NONE);
  });
  expect(left.productsLeft, 'quedaron relojes de la suite').toBe(NONE);
}

// --- datos por el API -------------------------------------------------------------------------------------------------
export const cartApi = async (user: QaUser): Promise<CartApi> => (await api<CartApi>(user, 'GET', '/cart')).body;
export const wishApi = async (user: QaUser): Promise<WishApi> => (await api<WishApi>(user, 'GET', '/wishlist')).body;
export const lineOf = (cart: CartApi, productId: string) => cart.items.find((l) => l.product_id === productId);
export async function wishAdd(user: QaUser, productId: string): Promise<void> {
  const res = await api(user, 'POST', '/wishlist/items', { body: { product_id: productId } });
  expect([OK, CREATED], 'guardar en la lista').toContain(res.status);
}
export async function stockNow(world: World, productId: string): Promise<{ on_hand: number; reserved: number }> {
  const s = await stockOf(world.admin, productId);
  return { on_hand: s.on_hand, reserved: s.reserved };
}
/** Una petición cruda a la API del backend como un cliente (para comprobar 404/409 y códigos de error). */
export async function rawApi(user: QaUser, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: { error?: { code?: string } } & Record<string, unknown> }> {
  return api(user, method, path, { body, headers });
}
export const newKey = (): string => randomUUID();

// --- pantalla ----------------------------------------------------------------------------------------------------------
export const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
export const main = (page: Page): Locator => page.locator('main');
export const card = (page: Page, kind: 'number' | 'expiry' | 'cvc'): Locator => page.locator(`input[data-card="${kind}"]`);
export const field = (page: Page, name: string): Locator => page.locator(`input[name="${name}"]`);
export const confirmButton = (page: Page): Locator => page.getByRole('button', { name: 'Confirmar pedido' });
export const payButton = (page: Page): Locator => page.getByRole('button', { name: 'Pagar S/' });
export const addToCart = (page: Page): Locator => page.getByRole('button', { name: 'Añadir al carrito', exact: true });
export const goToPay = (page: Page): Locator => page.getByRole('link', { name: 'Ir al pago' });
export const line = (page: Page, p: Seeded): Locator => page.locator(`li[id="linea-${p.id}"]`);
export const qtyGroup = (page: Page, p: Seeded): Locator => line(page, p).getByRole('group', { name: `Cantidad de ${p.name}` });
export const cardValues = (page: Page): Promise<string[]> => page.locator('input[data-card]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
export const idFromUrl = (url: string): string => url.split('?')[NONE].split('#')[NONE].split('/').pop() ?? '';
export const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export const fichaPath = (p: Seeded): string => `/relojes/${p.slug}`;
// Acepta "S/ 1,250.00" y "S/ 10,625.50"; rechaza "mil". https://regex101.com/?regex=%5B%5E%5Cd.%5D&testString=S%2F%C2%A01%2C250.50
const NOT_NUMERIC = /[^\d.]/g;
export const amountIn = (shown: string): number => Number(shown.replace(NOT_NUMERIC, ''));
export const cents = (amount: number): number => amount / CENTS_PER_SOL;

export async function open(page: Page, path: string, expected = OK): Promise<void> {
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBe(expected);
}
/** «Total» del resumen del carrito, tal como se ve. */
export const shownTotal = async (page: Page): Promise<number> =>
  amountIn(await main(page).getByText('Total', { exact: true }).locator('xpath=following-sibling::dd[1]').innerText());

export async function fillDelivery(page: Page, over: Partial<Record<(typeof FIELD_ORDER)[number], string>> = {}): Promise<void> {
  const values: Record<string, string> = { ...DELIVERY, ...over };
  await FIELD_ORDER.reduce<Promise<void>>(async (prev, name) => {
    await prev;
    await field(page, name).fill(values[name]);
  }, Promise.resolve());
}
/** Teclea la tarjeta de prueba como una persona (el script la formatea y la vacía al enviar). */
export async function typeCard(page: Page, pan: string, expiry = expiryText(), cvc = CVC): Promise<void> {
  await card(page, 'number').pressSequentially(pan.split(' ').join(''));
  await card(page, 'expiry').pressSequentially(expiry.split('/').join(''));
  await card(page, 'cvc').pressSequentially(cvc);
}
/** Lleva el foco con la tecla Tab (sin ratón) hasta el elemento; falla si no llega. */
export async function tabTo(page: Page, target: Locator): Promise<void> {
  const handle = await target.elementHandle();
  if (!handle) throw new Error('el elemento no existe');
  const arrived = await Array.from({ length: TAB_LIMIT }).reduce<Promise<boolean>>(async (prev) => {
    if (await prev) return true;
    if (await handle.evaluate((el) => el === document.activeElement)) return true;
    await page.keyboard.press('Tab');
    return false;
  }, Promise.resolve(false));
  if (!arrived && !(await handle.evaluate((el) => el === document.activeElement))) throw new Error(`el teclado no llegó al elemento tras ${TAB_LIMIT} tabulaciones`);
}

// --- formularios crudos (sin navegador) ----------------------------------------------------------------------------------
export const checkoutForm = (over: Record<string, string> = {}): Record<string, string> => ({
  _action: 'confirm', delivery_method: 'shipping', ...DELIVERY, order_key: randomUUID(), pay_key: randomUUID(), card_last4: '4242', ...over,
});
export function postForm(request: APIRequestContext, path: string, init: { user?: QaUser; form: Record<string, string>; origin?: string | null }) {
  const origin = init.origin === undefined ? BASE : init.origin;
  return request.post(`${BASE}${path}`, {
    headers: { ...(init.user ? { cookie: init.user.cookie } : {}), ...(origin ? { origin } : {}) },
    form: init.form,
    maxRedirects: 0,
    failOnStatusCode: false,
  });
}
export const getRaw = (request: APIRequestContext, path: string, user?: QaUser) =>
  request.get(`${BASE}${path}`, { headers: user ? { cookie: user.cookie } : {}, maxRedirects: 0, failOnStatusCode: false });

// --- SQL de verificación (solo lectura) ---------------------------------------------------------------------------------
/** Tablas del esquema `app` cuya fila contiene el número de una tarjeta de prueba (debe ser []). */
export function tablesHoldingCardNumber(): string[] {
  // strpos y no LIKE: dentro de `format()` un `%` seguido de dígitos se lee como especificador.
  const likes = PAN_TEXT.map((p) => `strpos(t::text, '${p}') > 0`).join(' OR ');
  const sql = `SELECT table_name FROM information_schema.tables WHERE table_schema = 'app' AND table_type = 'BASE TABLE' AND (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM app.%I t WHERE ${likes.replaceAll("'", "''")}', table_name), false, true, '')))[1]::text::int > 0`;
  return psql(sql).split('\n').filter(Boolean);
}
export function asUuid(id: string): string {
  if (!UUID.test(id)) throw new Error('id no válido');
  return id;
}
/** Intentos de pago guardados de un pedido (solo lectura): estado y 4 últimos dígitos. */
export function attemptsInDb(orderId: string): { status: string; card_last4: string }[] {
  const out = psql(`SELECT coalesce(json_agg(json_build_object('status', status, 'card_last4', card_last4)), '[]'::json) FROM app.payment_attempts WHERE order_id = '${asUuid(orderId)}'`);
  return JSON.parse(out) as { status: string; card_last4: string }[];
}
/**
 * Estado final de la BD de la suite: usuarios `qa-t142-%`, sus pedidos y los relojes `QA-T147-%`.
 * T-207: con `owners` (los usuarios de ESTA suite) los pedidos se cuentan solo de ellos; sin él se cuentan los de todo `qa-t142-%`, que en una pasada completa
 * incluye los pedidos que otras suites (t082, t083, t098…) están creando a la vez y nunca es 0.
 */
export function suiteRowCounts(owners?: QaUser[]): { users: number; orders: number; products: number } {
  const ownOrders = owners ? `user_id IN (${owners.map((u) => `'${asUuid(u.id)}'`).join(', ')})` : `user_id IN (SELECT id FROM auth.users WHERE email LIKE 'qa-t142-%')`;
  const out = psql(
    `SELECT (SELECT count(*) FROM auth.users WHERE email LIKE 'qa-t142-%'), (SELECT count(*) FROM app.orders WHERE ${ownOrders}), (SELECT count(*) FROM app.products WHERE sku LIKE 'QA-T147-%')`,
  );
  const [users, orders, products] = out.split('|').map(Number);
  return { users, orders, products };
}

/** Cuerpo `delivery` de `POST /orders` por envío (el que arma el checkout). */
export const shippingDelivery = (recipient: string) => ({
  delivery_method: 'shipping', recipient_name: recipient, phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque',
});
