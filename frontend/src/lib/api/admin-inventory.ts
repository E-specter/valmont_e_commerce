// Stock del backoffice (inventory SPEC §7). Tipos 1:1 con el OpenAPI; las cifras son las del servidor.
// 401/403/404/409/422/503 llegan como ApiError (`status`, `code`, `details`).
import { ApiError, type Page, type Transport } from './http';

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'on_request';
export type StockItem = {
  product_id: string;
  sku: string;
  name: string;
  product_status: 'draft' | 'published';
  on_hand: number;
  reserved: number;
  available: number;
  status: StockStatus;
};
export type StockMovementKind = 'entrada' | 'ajuste_inventario' | 'merma' | 'devolucion' | 'venta';
/** Los que el administrador puede registrar: `venta` solo la registra el sistema. */
export type MovementInputKind = Exclude<StockMovementKind, 'venta'>;
export type StockMovement = {
  id: number;
  product_id: string;
  kind: StockMovementKind;
  quantity_delta: number;
  on_hand_after: number;
  note: string | null;
  actor_id: string | null;
  order_id: string | null;
  created_at: string;
};
export type StockItemDetail = StockItem & { movements: StockMovement[] };
/** En `ajuste_inventario`, `quantity` es la cantidad contada; el servidor calcula la diferencia. */
export type MovementInput = { kind: MovementInputKind; quantity: number; note?: string | null };
export type InventorySettings = { low_stock_threshold: number };

const BASE = '/inventory/admin';
const enc = encodeURIComponent;
const MSG_BAD_SHAPE = 'Respuesta no válida del servidor.';
const INPUT_KINDS: readonly string[] = ['entrada', 'ajuste_inventario', 'merma', 'devolucion'];
const KINDS: readonly string[] = [...INPUT_KINDS, 'venta'];
const STATUSES: readonly string[] = ['in_stock', 'low_stock', 'out_of_stock', 'on_request'];

// Guardas de forma, como admin-reports: una respuesta inesperada es ApiError 'invalid_response'.
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v);
const isStr = (v: unknown): boolean => typeof v === 'string';
const isStrOrNull = (v: unknown): boolean => v === null || isStr(v);
const isMovement = (m: unknown): boolean =>
  isObj(m) &&
  isInt(m.id) &&
  isStr(m.product_id) &&
  KINDS.includes(m.kind as string) &&
  isInt(m.quantity_delta) &&
  isInt(m.on_hand_after) &&
  isStrOrNull(m.note) &&
  isStrOrNull(m.actor_id) &&
  isStrOrNull(m.order_id) &&
  isStr(m.created_at);
const isDetail = (r: unknown): boolean =>
  isObj(r) &&
  isStr(r.product_id) &&
  isStr(r.sku) &&
  isStr(r.name) &&
  (r.product_status === 'draft' || r.product_status === 'published') &&
  isInt(r.on_hand) &&
  isInt(r.reserved) &&
  isInt(r.available) &&
  STATUSES.includes(r.status as string) &&
  Array.isArray(r.movements) &&
  r.movements.every(isMovement);
const isSettings = (r: unknown): boolean => isObj(r) && isInt(r.low_stock_threshold);

function check<T>(ok: boolean, v: unknown): T {
  if (!ok) throw new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
  return v as T;
}

/** GET /inventory/admin/stock; page_size ≤ 48. Lista cerrada de claves. */
export function listStock(
  t: Transport,
  q: { q?: string; status?: StockStatus; page?: number; page_size?: number } = {},
): Promise<Page<StockItem>> {
  const { q: text, status, page, page_size } = q;
  return t({ method: 'GET', path: `${BASE}/stock`, query: { q: text, status, page, page_size } });
}

/** GET /inventory/admin/stock/{product_id}: cifras y hasta 50 movimientos, el más reciente primero. */
export async function getStock(t: Transport, productId: string): Promise<StockItemDetail> {
  const r = await t<unknown>({ method: 'GET', path: `${BASE}/stock/${enc(productId)}` });
  return check<StockItemDetail>(isDetail(r), r);
}

/** POST …/movements; solo `kind`, `quantity` y, si hay texto, `note` recortada. */
export async function recordMovement(t: Transport, productId: string, input: MovementInput): Promise<StockMovement> {
  if (!INPUT_KINDS.includes(input.kind)) throw new TypeError('Tipo de movimiento no permitido.');
  const note = input.note?.trim();
  const r = await t<unknown>({
    method: 'POST',
    path: `${BASE}/stock/${enc(productId)}/movements`,
    body: { kind: input.kind, quantity: input.quantity, ...(note ? { note } : {}) },
  });
  return check<StockMovement>(isMovement(r), r);
}

/** GET /inventory/admin/settings. */
export async function getInventorySettings(t: Transport): Promise<InventorySettings> {
  const r = await t<unknown>({ method: 'GET', path: `${BASE}/settings` });
  return check<InventorySettings>(isSettings(r), r);
}

/** PATCH /inventory/admin/settings; entero ≥ 1 (lo valida el servidor). */
export async function updateInventorySettings(t: Transport, threshold: number): Promise<InventorySettings> {
  const r = await t<unknown>({ method: 'PATCH', path: `${BASE}/settings`, body: { low_stock_threshold: threshold } });
  return check<InventorySettings>(isSettings(r), r);
}
