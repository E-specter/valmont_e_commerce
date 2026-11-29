// Utilidades puras del inventario del backoffice (VIEWS §12.9). Ayuda de formato: el servidor decide
// (RN-09, RF13.02); aquí no se calculan cifras ni permisos.
import type { ApiError } from '../api/http';
import type {
  MovementInput,
  MovementInputKind,
  StockMovementKind,
  StockStatus,
} from '../api/admin-inventory';
import { fieldErrors } from './errors';
import { MSG_FORBIDDEN, MSG_UNAVAILABLE } from './messages';
import type { PillTone } from './status';

export const MSG_INV_FORBIDDEN = MSG_FORBIDDEN;
export const MSG_INV_UNAVAILABLE = MSG_UNAVAILABLE;
export const MSG_INV_NOTE_REQUIRED = 'Escribe el motivo del movimiento.';
export const MSG_INV_QUANTITY_INVALID = 'Escribe un número entero válido de unidades.';
export const MSG_INV_NO_CHANGE = 'La cantidad contada coincide con el stock actual; no hay nada que registrar.';
export const MSG_INV_THRESHOLD_INVALID = 'Escribe un entero de 1 o más.';
export const MSG_INV_STOCK_RESERVED = 'El stock no puede quedar por debajo de lo reservado por pedidos.';
export const MSG_INV_INSUFFICIENT = 'No hay unidades suficientes para este movimiento.';

const MAX_INT = 2_147_483_647;
const MAX_Q = 100;
const MAX_NOTE = 500;
const MAX_PAGE = 1000;
const SHORT_ID_LEN = 8;
const HTTP_CONFLICT = 409;

// Entero de 1 a 4 dígitos: acepta "12"; rechaza "-1", "1e3" y "١٢".
// https://regex101.com/?regex=%5E%5Cd%7B1%2C4%7D%24&testString=12
const PAGE = /^\d{1,4}$/;
// Entero sin signo ni decimales: acepta "0" y "25"; rechaza "-1", "1.5", "1e3" y "".
// https://regex101.com/?regex=%5E%5Cd%2B%24&testString=25
const UINT = /^\d+$/;
// Entero positivo de hasta 10 dígitos sin ceros a la izquierda: acepta "5"; rechaza "0", "05" y "1.5".
// https://regex101.com/?regex=%5E%5B1-9%5D%5Cd%7B0%2C9%7D%24&testString=5
const THRESHOLD = /^[1-9]\d{0,9}$/;

export const STOCK_STATUSES: readonly StockStatus[] = ['in_stock', 'low_stock', 'out_of_stock', 'on_request'];

export const STOCK_STATUS_LABEL: Record<StockStatus, string> = {
  in_stock: 'Disponible',
  low_stock: 'Stock bajo',
  out_of_stock: 'Agotado',
  on_request: 'Bajo pedido',
};

const STOCK_TONE: Record<StockStatus, PillTone> = {
  in_stock: 'paid',
  low_stock: 'active',
  out_of_stock: 'cancelled',
  on_request: 'transit',
};

export function stockPill(s: StockStatus): { label: string; tone: PillTone } {
  return { label: STOCK_STATUS_LABEL[s], tone: STOCK_TONE[s] };
}

export const MOVEMENT_KIND_LABEL: Record<StockMovementKind, string> = {
  entrada: 'Entrada',
  ajuste_inventario: 'Ajuste de inventario',
  merma: 'Merma',
  devolucion: 'Devolución',
  venta: 'Venta',
};

export const MOVEMENT_INPUT_OPTIONS: readonly { value: MovementInputKind; label: string; hint: string }[] = [
  { value: 'entrada', label: MOVEMENT_KIND_LABEL.entrada, hint: 'Suma unidades al stock en almacén.' },
  {
    value: 'ajuste_inventario',
    label: MOVEMENT_KIND_LABEL.ajuste_inventario,
    hint: 'Escribe la cantidad contada; el servidor calcula la diferencia. Requiere una nota.',
  },
  {
    value: 'merma',
    label: MOVEMENT_KIND_LABEL.merma,
    hint: 'Descuenta unidades perdidas o dañadas. No se puede deshacer y requiere una nota.',
  },
  { value: 'devolucion', label: MOVEMENT_KIND_LABEL.devolucion, hint: 'Suma unidades devueltas por un cliente.' },
];

type InventoryQuery = { q?: string; status?: StockStatus; page?: number };

/** Lista cerrada de claves (q, status, page); todo lo demás se descarta. */
export function parseInventoryQuery(sp: URLSearchParams): InventoryQuery {
  const status = sp.get('status');
  const q = sp.get('q')?.trim().slice(0, MAX_Q);
  const raw = sp.get('page');
  const page = raw !== null && PAGE.test(raw) ? parseInt(raw, 10) : 0;
  return {
    ...(q ? { q } : {}),
    ...(status !== null && (STOCK_STATUSES as readonly string[]).includes(status)
      ? { status: status as StockStatus }
      : {}),
    ...(page >= 1 && page <= MAX_PAGE ? { page } : {}),
  };
}

/** Claves en orden alfabético; sin `page=1`. */
export function inventoryQueryString(q: InventoryQuery): string {
  const entries: [string, string | undefined][] = [
    ['page', q.page && q.page > 1 ? String(q.page) : undefined],
    ['q', q.q],
    ['status', q.status],
  ];
  return new URLSearchParams(entries.filter((e): e is [string, string] => Boolean(e[1]))).toString();
}

type MovementField = 'kind' | 'quantity' | 'note';
export type MovementFormResult =
  | { ok: true; input: MovementInput }
  | { ok: false; errors: Partial<Record<MovementField, string>> };

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};

/** Ayuda de formato (R5): el servidor decide. Una nota de más de 500 caracteres se rechaza, no se corta. */
export function parseMovementForm(fd: FormData): MovementFormResult {
  const kindRaw = text(fd, 'kind');
  const kind = MOVEMENT_INPUT_OPTIONS.find((o) => o.value === kindRaw)?.value;
  const qtyRaw = text(fd, 'quantity');
  const qty = UINT.test(qtyRaw) ? Number(qtyRaw) : NaN;
  const minQty = kind === 'ajuste_inventario' ? 0 : 1;
  const note = text(fd, 'note').trim();
  const needsNote = kind === 'ajuste_inventario' || kind === 'merma';

  const errors: Partial<Record<MovementField, string>> = {
    ...(kind ? {} : { kind: 'Elige el tipo de movimiento.' }),
    ...(qty >= minQty && qty <= MAX_INT ? {} : { quantity: MSG_INV_QUANTITY_INVALID }),
    ...(note.length > MAX_NOTE ? { note: 'La nota admite hasta 500 caracteres.' } : {}),
    ...(needsNote && !note ? { note: MSG_INV_NOTE_REQUIRED } : {}),
  };
  if (!kind || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { kind, quantity: qty, ...(note ? { note } : {}) } };
}

/** Entero de 1 a 2 147 483 647. */
export function parseThreshold(value: string): { ok: true; value: number } | { ok: false; error: string } {
  const s = value.trim();
  const n = THRESHOLD.test(s) ? Number(s) : NaN;
  return n >= 1 && n <= MAX_INT ? { ok: true, value: n } : { ok: false, error: MSG_INV_THRESHOLD_INVALID };
}

/** `+4` / `−2` (signo menos tipográfico, U+2212). */
export function signedDelta(n: number): string {
  if (n > 0) return `+${n}`;
  return n < 0 ? `−${Math.abs(n)}` : '0';
}

/** Los 8 primeros caracteres del id, o «—» si no hay. */
export function shortId(id: string | null): string {
  return id ? id.slice(0, SHORT_ID_LEN) : '—';
}

/** 422 por `loc` (kind, quantity, note) y `no_change` (se pinta en la cantidad). Nunca expone `msg`. */
export function inventoryFieldErrors(e: ApiError): Partial<Record<MovementField, string>> {
  if (e.code === 'no_change') return { quantity: MSG_INV_NO_CHANGE };
  return fieldErrors(e, ['kind', 'quantity', 'note']);
}

const CONFLICT: Record<string, string> = {
  stock_reserved: MSG_INV_STOCK_RESERVED,
  insufficient_stock: MSG_INV_INSUFFICIENT,
};

/** 409 `stock_reserved` / `insufficient_stock` con las cifras del servidor; `null` para cualquier otro error. */
export function conflictMessage(e: ApiError): string | null {
  const base = CONFLICT[e.code];
  if (e.status !== HTTP_CONFLICT || !base) return null;
  const d = (e.details ?? {}) as { on_hand?: unknown; reserved?: unknown };
  return typeof d.on_hand === 'number' && typeof d.reserved === 'number'
    ? `${base} En almacén: ${d.on_hand}; reservado: ${d.reserved}.`
    : base;
}
