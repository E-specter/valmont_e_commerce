// Ayudantes de T-215 (detalle /admin/inventario/[product_id]): detalle de existencias y un backend simulado con las reglas de inventory
// (SPEC §4 R5, R6, R9 y §7: movimientos, 409 `insufficient_stock` y `stock_reserved`, 422 `no_change`). Sin red. Reutiliza los de T-212.
// El backend falso DECIDE (disponibilidad, estado, diferencia de un ajuste): la página solo pinta lo que recibe.
import { vi } from 'vitest';
import type { StockItemDetail, StockMovement, StockMovementKind } from '../../src/lib/api/admin-inventory';
import { ST } from './t142';
import { USER_ID, json, profile, type ProfileJson } from './t129';
import { ME_PATH, SETTINGS_PATH, STOCK_PATH, THRESHOLD, apiError, bodyInvalid, type Seen } from './t212';

export { THRESHOLD } from './t212';
export const PRODUCT_ID = '7a2d3b0f-6c8e-4d2f-8b21-1234567890bc';
export const OTHER_PRODUCT_ID = '5e5e5e5e-1111-4222-8333-444455556666';
export const ORDER_ID = '8b8b8b8b-aaaa-4bbb-8ccc-ddddeeeeffff';
export const ACTOR_ID = '3f1c2a9e-5b7d-4c1e-9a10-0123456789ab';
export const DETAIL_PATH = `/admin/inventario/${PRODUCT_ID}`;
export const MOVEMENTS_PATH = `${STOCK_PATH}/${PRODUCT_ID}/movements`;
export const ITEM_PATH = `${STOCK_PATH}/${PRODUCT_ID}`;
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const NAME = 'Reloj Aurora 40';
export const SKU = 'QA-T215-0001';
const FIRST = 1;
const NONE = 0;
const MAX_NOTE = 500;
const MAX_INT = 2_147_483_647;
const CREATED = 201;
const DELTA_ENTRY = 4;
/** Cifras de partida: `available` NO es `on_hand - reserved` a propósito en `detailOf`; la del backend falso sí lo es. */
export const ON_HAND = 17;
export const RESERVED = 3;
export const AVAILABLE = 11;

let sequence = FIRST;
/** Un movimiento del historial (la misma forma que StockMovementOut). */
export const movement = (over: Partial<StockMovement> = {}): StockMovement => ({
  id: sequence++,
  product_id: PRODUCT_ID,
  kind: 'entrada',
  quantity_delta: DELTA_ENTRY,
  on_hand_after: ON_HAND,
  note: null,
  actor_id: ACTOR_ID,
  order_id: null,
  created_at: '2026-11-27T20:00:00Z',
  ...over,
});

/** Detalle con cifras fijas (a propósito inconsistentes: el cliente no recalcula). */
export const detailOf = (over: Partial<StockItemDetail> = {}): StockItemDetail => ({
  product_id: PRODUCT_ID,
  sku: SKU,
  name: NAME,
  product_status: 'published',
  on_hand: ON_HAND,
  reserved: RESERVED,
  available: AVAILABLE,
  status: 'in_stock',
  movements: [],
  ...over,
});

export type Reply = Response | Promise<Response>;
type Options = {
  role?: unknown;
  me?: () => Reply;
  /** Lectura del detalle: por defecto el estado vivo del backend falso. */
  detail?: (seen: Seen) => Reply;
  /** Escritura de un movimiento: por defecto aplica las reglas del servidor. */
  post?: (seen: Seen) => Reply;
  settings?: (seen: Seen) => Reply;
  /** Estado inicial del reloj. */
  start?: Partial<Pick<StockItemDetail, 'on_hand' | 'reserved' | 'name' | 'sku' | 'product_status' | 'movements'>>;
  threshold?: number;
};

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const statusOf = (available: number, threshold: number): StockItemDetail['status'] => {
  if (available <= NONE) return 'out_of_stock';
  return available <= threshold ? 'low_stock' : 'in_stock';
};
/** Diferencia que el servidor calcula: un ajuste lleva la cantidad contada; la merma resta; entrada y devolución suman. */
const deltaOf = (kind: string, q: number, onHand: number): number => {
  if (kind === 'ajuste_inventario') return q - onHand;
  return kind === 'merma' ? -q : q;
};

/**
 * `fetch` falso de identity + inventory (detalle, movimientos y ajustes). Registra cada llamada. El detalle sale del estado vivo:
 * cada movimiento aceptado cambia `on_hand`, antepone la fila y recalcula `available` y `status` (como el servidor).
 */
export function installDetailBackend(opts: Options = {}) {
  const calls: Seen[] = [];
  const threshold = opts.threshold ?? THRESHOLD;
  const state = {
    on_hand: opts.start?.on_hand ?? ON_HAND,
    reserved: opts.start?.reserved ?? RESERVED,
    name: opts.start?.name ?? NAME,
    sku: opts.start?.sku ?? SKU,
    product_status: opts.start?.product_status ?? ('published' as const),
    movements: [...(opts.start?.movements ?? [])],
  };
  const live = (): StockItemDetail => {
    const available = Math.max(state.on_hand - state.reserved, NONE);
    const status = statusOf(available, threshold);
    return { product_id: PRODUCT_ID, sku: state.sku, name: state.name, product_status: state.product_status, on_hand: state.on_hand, reserved: state.reserved, available, status, movements: state.movements };
  };
  const conflict = (code: 'insufficient_stock' | 'stock_reserved'): Response => apiError(ST.CONFLICT, code, { on_hand: state.on_hand, reserved: state.reserved });
  /** Las reglas del servidor para un movimiento (R5, R6, R9). */
  const apply = (body: Record<string, unknown> | null): Response => {
    const kind = body?.kind;
    const q = body?.quantity;
    const note = typeof body?.note === 'string' ? body.note.trim() : '';
    if (kind !== 'entrada' && kind !== 'ajuste_inventario' && kind !== 'merma' && kind !== 'devolucion') return bodyInvalid('kind', 'literal_error');
    if (!isInt(q) || q > MAX_INT) return bodyInvalid('quantity', 'int_type');
    if (q < (kind === 'ajuste_inventario' ? NONE : FIRST)) return bodyInvalid('quantity', 'greater_than_equal');
    if (note.length > MAX_NOTE) return bodyInvalid('note', 'string_too_long');
    if ((kind === 'merma' || kind === 'ajuste_inventario') && !note) return bodyInvalid('note', 'value_error');
    const delta = deltaOf(kind, q, state.on_hand);
    if (kind === 'ajuste_inventario' && delta === NONE) return apiError(ST.UNPROCESSABLE, 'no_change');
    if (state.on_hand + delta < NONE) return conflict('insufficient_stock');
    if (delta < NONE && state.on_hand + delta < state.reserved) return conflict('stock_reserved');
    state.on_hand += delta;
    const made = movement({ kind: kind as StockMovementKind, quantity_delta: delta, on_hand_after: state.on_hand, note: note || null, created_at: '2026-11-29T15:30:00Z' });
    state.movements = [made, ...state.movements];
    return json(made, CREATED);
  };
  const meBody: Omit<ProfileJson, 'role'> & { role: unknown } = { ...profile({ user_id: USER_ID }), role: 'role' in opts ? opts.role : 'admin' };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    let body: Record<string, unknown> | null = null;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body) as Record<string, unknown>;
      } catch {
        body = null;
      }
    }
    const seen: Seen = { method: init?.method ?? 'GET', url, auth: new Headers(init?.headers).get('authorization'), params: Object.fromEntries(url.searchParams.entries()), body };
    calls.push(seen);
    if (url.pathname === ME_PATH) return opts.me ? opts.me() : json(meBody);
    if (url.pathname === SETTINGS_PATH && seen.method === 'GET') return opts.settings ? opts.settings(seen) : json({ low_stock_threshold: threshold });
    if (url.pathname === ITEM_PATH && seen.method === 'GET') return opts.detail ? opts.detail(seen) : json(live());
    if (url.pathname === MOVEMENTS_PATH && seen.method === 'POST') return opts.post ? opts.post(seen) : apply(seen.body);
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  const on = (path: string, method: string): Seen[] => calls.filter((c) => c.url.pathname === path && c.method === method);
  return {
    calls,
    state,
    fetchMock,
    live,
    reads: (): Seen[] => on(ITEM_PATH, 'GET'),
    settingsReads: (): Seen[] => on(SETTINGS_PATH, 'GET'),
    posts: (): Seen[] => calls.filter((c) => c.method === 'POST'),
    movementPosts: (): Seen[] => on(MOVEMENTS_PATH, 'POST'),
    /** Cualquier llamada que no sea identidad, detalle, ajustes ni movimientos. */
    others: (): Seen[] => calls.filter((c) => ![ME_PATH, ITEM_PATH, SETTINGS_PATH, MOVEMENTS_PATH].includes(c.url.pathname)),
    nonGets: (): Seen[] => calls.filter((c) => c.method !== 'GET'),
  };
}
export type DetailBackend = ReturnType<typeof installDetailBackend>;
