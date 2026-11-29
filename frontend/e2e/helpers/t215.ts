// Ayudantes E2E de T-215: relojes propios `QA-T215-*` creados por la API de un BACKEND PROPIO (el de la suite, no el :8000) y su limpieza.
// Nunca toca otros productos: el borrado exige el prefijo `QA-T215-` en el SKU (los DEMO-* y VMT-* de la semilla no se tocan jamás).
// Sin API de borrado en catalog (CATALOG-R4): las filas se borran con `docker exec … psql` (mismo contenedor que `helpers/admin.ts`).
import { execFileSync } from 'node:child_process';
import { apiCall, type Backend, type Customer } from './assistant';
import { unique } from './t147';

export const SKU_PREFIX = 'QA-T215-';
const DB_CONTAINER = 'supabase_db_valmont';
const PSQL_TIMEOUT_MS = 30_000;
const PRICE_CENTS = 125_000;
const CREATED = 201;
const OK = 200;
const NONE = 0;
// Acepta "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24&testString=3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export type QaProduct = { id: string; sku: string; name: string };
export type ApiMovement = { id: number; kind: string; quantity_delta: number; on_hand_after: number; note: string | null; actor_id: string | null };
export type ApiDetail = { product_id: string; sku: string; name: string; on_hand: number; reserved: number; available: number; status: string; movements: ApiMovement[] };

function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], {
    encoding: 'utf8',
    timeout: PSQL_TIMEOUT_MS,
  }).trim();
}

/** Crea un reloj borrador `QA-T215-*` y, si `units > 0`, le da stock con una entrada (nota inicial opcional). */
export async function createQaProduct(backend: Backend, admin: Customer, tag: string, units: number, firstNote?: string): Promise<QaProduct> {
  const categories = await apiCall<{ id: string; is_active: boolean }[]>(backend.apiBase, admin, 'GET', '/catalog/admin/categories');
  const category = categories.body.find((c) => c.is_active);
  if (!category) throw new Error('no hay una categoría activa para el reloj de la suite');
  const mark = unique();
  const sku = `${SKU_PREFIX}${tag}-${mark}`;
  const name = `Reloj QA T215 ${tag} ${mark}`;
  const made = await apiCall<{ id: string }>(backend.apiBase, admin, 'POST', '/catalog/admin/products', {
    body: { sku, name, description: 'Producto de prueba del E2E de T-215.', category_id: category.id, price: { amount: PRICE_CENTS, currency: 'PEN' }, order_policy: 'stock', specs: [] },
  });
  if (made.status !== CREATED) throw new Error(`no se pudo crear el reloj de prueba: ${made.status}`);
  if (units > NONE) {
    const moved = await apiCall(backend.apiBase, admin, 'POST', `/inventory/admin/stock/${made.body.id}/movements`, {
      body: { kind: 'entrada', quantity: units, note: firstNote ?? 'Stock inicial QA T-215' },
    });
    if (![OK, CREATED].includes(moved.status)) throw new Error(`no se pudo dar stock inicial: ${moved.status}`);
  }
  return { id: made.body.id, sku, name };
}

/** Registra un movimiento por la API (preparación de datos, nunca la prueba en sí). */
export async function moveViaApi(backend: Backend, admin: Customer, id: string, body: Record<string, unknown>): Promise<void> {
  const res = await apiCall(backend.apiBase, admin, 'POST', `/inventory/admin/stock/${id}/movements`, { body });
  if (![OK, CREATED].includes(res.status)) throw new Error(`movimiento de preparación → ${res.status}`);
}

export const readStock = async (backend: Backend, admin: Customer, id: string): Promise<ApiDetail> =>
  (await apiCall<ApiDetail>(backend.apiBase, admin, 'GET', `/inventory/admin/stock/${id}`)).body;

/** Borra las filas de los relojes de la suite (y solo ellos: SKU `QA-T215-*` y UUID válido). Devuelve cuántos quedan. */
export function dropQaProducts(products: readonly (QaProduct | undefined)[]): number {
  const ids = products.filter((p): p is QaProduct => !!p && p.sku.startsWith(SKU_PREFIX) && UUID.test(p.id)).map((p) => `'${p.id}'`);
  if (ids.length === NONE) return NONE;
  const list = ids.join(',');
  // `promotion_products`: otra suite que cree una promoción sobre «los primeros 48 relojes» puede enlazar uno de estos; solo se quitan los enlaces a ellos.
  ['app.promotion_products', 'app.product_images', 'app.stock_movements', 'app.inventory_items'].forEach((t) => psql(`DELETE FROM ${t} WHERE product_id IN (${list})`));
  psql(`DELETE FROM app.products WHERE id IN (${list}) AND sku LIKE '${SKU_PREFIX}%'`);
  return Number(psql(`SELECT count(*) FROM app.products WHERE id IN (${list})`));
}
