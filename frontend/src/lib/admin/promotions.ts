// Utilidades de promociones del backoffice (T-213). Módulo neutro: sin astro:env ni lib/server.
// Solo formato y textos; el descuento, el estado y las reglas R1, R2 y R4 son del servidor (RN-09).
import type { PromotionInput, PromotionKind, PromotionScope, PromotionStatus, PromotionSummary } from '../api/admin-promotions';
import type { ApiError } from '../api/http';
import { formatMoney } from '../format';
import { fieldErrors } from './errors';
import { MSG_FIELD_REQUIRED, MSG_FIELD_TOO_LONG } from './messages';
import { parseSoles } from './money';
import type { PillTone } from './status';

export const MSG_PROMO_PRODUCTS_REQUIRED = 'Elige al menos un reloj.';
export const MSG_PROMO_PRODUCTS_MAX = 'Elige hasta 100 relojes distintos.';
export const MSG_PROMO_PERCENT_RANGE = 'Escribe un porcentaje entero de 1 a 90.';
export const MSG_PROMO_AMOUNT = 'Escribe un monto en soles, p. ej. 1250 o 1250.50.';
export const MSG_PROMO_DATE = 'Elige una fecha y hora válidas.';
export const MSG_PROMO_CATEGORY_REQUIRED = 'Elige una categoría.';
export const MSG_PROMO_ALL_CATALOG = 'Todo el catálogo';

const MAX_NAME = 120;
const MAX_PRODUCTS = 100;
const MIN_PERCENT = 1;
const MAX_PERCENT = 90;
const PAGE_SIZE = 24;
const MAX_PAGE = 1000;
// Lima no tiene horario de verano: UTC-5 todo el año.
const LIMA_OFFSET_HOURS = 5;
const MS_PER_HOUR = 3_600_000;
const LOCAL_LENGTH = 'YYYY-MM-DDTHH:mm'.length;

export const PROMOTION_STATUSES: readonly PromotionStatus[] = ['active', 'scheduled', 'expired', 'inactive'];
export const PROMOTION_STATUS_LABEL: Record<PromotionStatus, string> = {
  active: 'Activa',
  scheduled: 'Programada',
  expired: 'Vencida',
  inactive: 'Desactivada',
};
const STATUS_TONE: Record<PromotionStatus, PillTone> = {
  active: 'paid',
  scheduled: 'pending',
  expired: 'neutral',
  inactive: 'cancelled',
};

export function promotionPill(s: PromotionStatus): { label: string; tone: PillTone } {
  return { label: PROMOTION_STATUS_LABEL[s], tone: STATUS_TONE[s] };
}

export const PROMOTION_SCOPES: readonly PromotionScope[] = ['products', 'category', 'catalog'];
export const PROMOTION_SCOPE_LABEL: Record<PromotionScope, string> = {
  products: 'Productos',
  category: 'Categoría',
  catalog: MSG_PROMO_ALL_CATALOG,
};

/** «15 %» o «S/ 500»: el valor tal como lo da el servidor, sin calcular nada. */
export function discountLabel(p: Pick<PromotionSummary, 'percent_off' | 'amount_off'>): string {
  if (p.percent_off !== null) return `${p.percent_off} %`;
  return p.amount_off ? formatMoney(p.amount_off) : '';
}

export function scopeLabel(p: Pick<PromotionSummary, 'scope' | 'category' | 'product_count'>): string {
  if (p.scope === 'products') return `${p.product_count} ${p.product_count === 1 ? 'producto' : 'productos'}`;
  if (p.scope === 'category') return `Categoría: ${p.category?.name ?? ''}`;
  return MSG_PROMO_ALL_CATALOG;
}

// --- Consulta del listado -------------------------------------------------------------------

export type PromotionQuery = { status?: PromotionStatus; scope?: PromotionScope; page?: number; page_size?: number };

// Entero de 1 a 4 dígitos: acepta "12"; rechaza "-1", "1e3" y "١٢".
// https://regex101.com/?regex=%5E%5Cd%7B1%2C4%7D%24&testString=12
const PAGE = /^\d{1,4}$/;

/** Lista cerrada de claves: todo lo demás se descarta; `page_size` es fijo. */
export function parsePromotionQuery(sp: URLSearchParams): PromotionQuery {
  const status = sp.get('status');
  const scope = sp.get('scope');
  const page = sp.get('page');
  const pageN = page !== null && PAGE.test(page) ? parseInt(page, 10) : 0;
  return {
    page_size: PAGE_SIZE,
    ...(status !== null && (PROMOTION_STATUSES as readonly string[]).includes(status) ? { status: status as PromotionStatus } : {}),
    ...(scope !== null && (PROMOTION_SCOPES as readonly string[]).includes(scope) ? { scope: scope as PromotionScope } : {}),
    ...(pageN >= 1 && pageN <= MAX_PAGE ? { page: pageN } : {}),
  };
}

/** Claves en orden alfabético; sin `page=1` ni `page_size`. */
export function promotionQueryString(q: PromotionQuery): string {
  const entries: [string, string | undefined][] = [
    ['page', q.page && q.page > 1 ? String(q.page) : undefined],
    ['scope', q.scope],
    ['status', q.status],
  ];
  return new URLSearchParams(entries.filter((e): e is [string, string] => Boolean(e[1]))).toString();
}

// --- Fechas en hora de Lima (D-IP6) -----------------------------------------------------------

// Valor de <input type="datetime-local">: acepta "2026-12-01T00:00"; rechaza "2026-12-01", "" y "2026-12-01T00:00:00".
// https://regex101.com/?regex=%5E(%5Cd%7B4%7D)-(%5Cd%7B2%7D)-(%5Cd%7B2%7D)T(%5Cd%7B2%7D):(%5Cd%7B2%7D)%24&testString=2026-12-01T00:00
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** '2026-12-01T00:00' (Lima) → '2026-12-01T05:00:00Z'. `null` si el formato o el calendario no valen. */
export function limaLocalToUtcIso(local: string): string | null {
  const m = LOCAL.exec(local);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, d, h + LIMA_OFFSET_HOURS, mi));
  // Date.UTC desborda (30 de febrero → marzo): se comprueba que Lima vuelve al mismo texto.
  return utcIsoToLimaLocal(utc.toISOString()) === local ? utc.toISOString().replace('.000Z', 'Z') : null;
}

// ISO 8601 con zona explícita: acepta "2026-12-01T05:00:00Z" y "2026-12-01T00:00:00-05:00"; rechaza "2026-12-01T05:00:00" (sin zona).
// https://regex101.com/?regex=%5E(%5Cd%7B4%7D)-(%5Cd%7B2%7D)-(%5Cd%7B2%7D)T(%5Cd%7B2%7D):(%5Cd%7B2%7D)(%3F::(%5Cd%7B2%7D)(%3F:%5C.%5Cd%2B)%3F)%3F(Z%7C%5B%2B-%5D%5Cd%7B2%7D:%5Cd%7B2%7D)%24&testString=2026-12-01T05:00:00Z
const ISO_ZONED = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;

/** Inversa de `limaLocalToUtcIso`: '2026-12-01T05:00:00Z' → '2026-12-01T00:00'. `''` si el ISO no vale. */
export function utcIsoToLimaLocal(iso: string): string {
  const m = typeof iso === 'string' ? ISO_ZONED.exec(iso) : null;
  if (!m) return '';
  const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  const zone = m[7];
  const offsetMin = zone === 'Z' ? 0 : (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * MINUTES_PER_HOUR + Number(zone.slice(4, 6)));
  const wall = new Date(Date.UTC(y, mo - 1, d, h, mi, sec));
  // Date.UTC desborda (30 de febrero, hora 25): el calendario y la hora deben volver iguales.
  const same = wall.getUTCFullYear() === y && wall.getUTCMonth() === mo - 1 && wall.getUTCDate() === d && wall.getUTCHours() === h && wall.getUTCMinutes() === mi;
  if (!same) return '';
  return new Date(wall.getTime() - offsetMin * MS_PER_MINUTE - LIMA_OFFSET_HOURS * MS_PER_HOUR).toISOString().slice(0, LOCAL_LENGTH);
}

// --- Formulario -------------------------------------------------------------------------------

export type PromotionFormField = 'name' | 'percent_off' | 'amount_off' | 'product_ids' | 'category_id' | 'starts_at' | 'ends_at';
export type PromotionFormErrors = Partial<Record<PromotionFormField, string>>;
const FIELDS: readonly PromotionFormField[] = ['name', 'percent_off', 'amount_off', 'product_ids', 'category_id', 'starts_at', 'ends_at'];

// Entero sin signo de hasta 3 dígitos: acepta "15"; rechaza "1.5", "-1" y "1e1".
// https://regex101.com/?regex=%5E%5B0-9%5D%7B1%2C3%7D%24&testString=15
const INT = /^[0-9]{1,3}$/;

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.trim() : '');

type Piece<T> = { value: T; errors?: undefined } | { value?: undefined; errors: PromotionFormErrors };

// Tipo → los dos campos de descuento, con `null` explícito en el que sobra (H-P4).
function parseDiscount(kind: PromotionKind, fd: FormData): Piece<Pick<PromotionInput, 'percent_off' | 'amount_off'>> {
  if (kind === 'percent') {
    const raw = text(fd.get('percent_off'));
    const n = INT.test(raw) ? parseInt(raw, 10) : 0;
    return n >= MIN_PERCENT && n <= MAX_PERCENT
      ? { value: { percent_off: n, amount_off: null } }
      : { errors: { percent_off: MSG_PROMO_PERCENT_RANGE } };
  }
  const soles = parseSoles(text(fd.get('amount_off')));
  return soles.ok
    ? { value: { percent_off: null, amount_off: { amount: soles.cents, currency: 'PEN' } } }
    : { errors: { amount_off: MSG_PROMO_AMOUNT } };
}

// Alcance → los dos campos de destino, con `null` explícito en el que sobra (H-P4).
function parseTarget(scope: PromotionScope, fd: FormData): Piece<Pick<PromotionInput, 'product_ids' | 'category_id'>> {
  if (scope === 'products') {
    const ids = fd.getAll('product_ids').map(text).filter(Boolean);
    if (ids.length === 0) return { errors: { product_ids: MSG_PROMO_PRODUCTS_REQUIRED } };
    if (ids.length > MAX_PRODUCTS || new Set(ids).size !== ids.length) return { errors: { product_ids: MSG_PROMO_PRODUCTS_MAX } };
    return { value: { product_ids: ids, category_id: null } };
  }
  if (scope === 'category') {
    const id = text(fd.get('category_id'));
    return id ? { value: { product_ids: null, category_id: id } } : { errors: { category_id: MSG_PROMO_CATEGORY_REQUIRED } };
  }
  return { value: { product_ids: null, category_id: null } };
}

function parseDate(fd: FormData, key: 'starts_at' | 'ends_at'): Piece<string> {
  const raw = text(fd.get(key));
  if (!raw) return { errors: { [key]: MSG_FIELD_REQUIRED } };
  const iso = limaLocalToUtcIso(raw);
  return iso ? { value: iso } : { errors: { [key]: MSG_PROMO_DATE } };
}

function nameError(name: string): PromotionFormErrors {
  if (!name) return { name: MSG_FIELD_REQUIRED };
  return name.length > MAX_NAME ? { name: MSG_FIELD_TOO_LONG } : {};
}

/**
 * Lee solo los campos conocidos y arma el conjunto coherente (tipo y alcance con el `null` explícito
 * en lo que sobra, H-P4). Es ayuda de formato: el servidor valida (R1, R2, R4). Las fechas del
 * formulario están en hora de Lima.
 */
export function parsePromotionForm(fd: FormData): { ok: true; input: PromotionInput } | { ok: false; errors: PromotionFormErrors } {
  const name = text(fd.get('name'));
  const kind = (['percent', 'fixed_amount'] as const).find((k) => k === text(fd.get('kind')));
  const scope = PROMOTION_SCOPES.find((s) => s === text(fd.get('scope')));
  // Sin tipo o alcance válidos el formulario no es de este cliente: se marca como valor inválido.
  const discount = parseDiscount(kind ?? 'percent', fd);
  const target = parseTarget(scope ?? 'catalog', fd);
  const starts = parseDate(fd, 'starts_at');
  const ends = parseDate(fd, 'ends_at');

  const errors: PromotionFormErrors = {
    ...nameError(name),
    ...(kind ? discount.errors : { percent_off: MSG_PROMO_PERCENT_RANGE }),
    ...(scope ? target.errors : { product_ids: MSG_PROMO_PRODUCTS_REQUIRED }),
    ...starts.errors,
    ...ends.errors,
  };
  if (Object.keys(errors).length > 0 || !kind || !scope || !discount.value || !target.value || !starts.value || !ends.value) {
    return { ok: false, errors };
  }
  return { ok: true, input: { name, kind, scope, ...discount.value, ...target.value, starts_at: starts.value, ends_at: ends.value } };
}

/** 422 por `loc` → mensaje por campo; el `msg` del servidor nunca se muestra. */
export function promotionFieldErrors(e: ApiError): PromotionFormErrors {
  return fieldErrors(e, FIELDS);
}
