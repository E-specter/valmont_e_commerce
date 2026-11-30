// Utilidades de Auditoría del backoffice (T-226b): consulta, etiquetas, actor, filas de cambios y errores.
// Neutro: sin astro:env ni lib/server. Lo desconocido se muestra tal cual, nunca se oculta.
import type { ApiError } from '../api/http';
import type { AuditActor, AuditQuery } from '../api/admin-audit';
import { shortId } from './inventory';

const PAGE_SIZE = 20;
const MAX_PAGE = 1000;
const MAX_ACTION = 80;
const MAX_ENTITY_TYPE = 60;
const MAX_ENTITY_ID = 120;
const MAX_ACTOR_Q = 100;
const MAX_ENTRY_ID = 9223372036854775807n;

// Día ISO: acepta "2026-11-27"; rechaza "27/11/2026". El calendario lo valida el backend.
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-11-27
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Entero de 1 a 4 dígitos: acepta "12"; rechaza "-1" y "1e3".
// https://regex101.com/?regex=%5E%5Cd%7B1%2C4%7D%24&testString=12
const PAGE = /^\d{1,4}$/;
// UUID 8-4-4-4-12 hexadecimal: acepta "3f1c9a2e-0000-4000-8000-000000000001"; rechaza "no-es-uuid".
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&flags=i&testString=3f1c9a2e-0000-4000-8000-000000000001
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Entero positivo sin ceros a la izquierda y solo cifras ASCII: acepta "42"; rechaza "01" y "1.5".
// https://regex101.com/?regex=%5E%5B1-9%5D%5Cd%7B0%2C18%7D%24&testString=42
const ENTRY_ID = /^[1-9]\d{0,18}$/;
const JSON_INDENT = 2;

export const MSG_AUD_TITLE = 'Auditoría';
export const MSG_AUD_DESCRIPTION = 'Registro de solo lectura de las operaciones críticas.';
export const MSG_AUD_LOAD_FAILED = 'No se pudo cargar el registro de auditoría';
export const MSG_AUD_LOAD_HINT = 'Revisa tu conexión e inténtalo de nuevo. Si el problema continúa, avisa a soporte.';
export const MSG_AUD_EMPTY = 'El registro está vacío';
export const MSG_AUD_EMPTY_HINT = 'Las operaciones críticas aparecerán aquí cuando ocurran.';
export const MSG_AUD_EMPTY_FILTERED = 'No hay entradas con estos filtros';
export const MSG_AUD_EMPTY_FILTERED_HINT = 'Prueba con otro rango de fechas, acción o actor.';
export const MSG_AUD_NO_PAGE = 'Esta página no existe';
export const MSG_AUD_NO_PAGE_HINT = 'Hay entradas, pero no en esta página. Vuelve a la primera.';
export const MSG_AUD_DETAIL_TITLE = 'Entrada de auditoría';
export const MSG_AUD_DETAIL_FAILED = 'No pudimos cargar la entrada';
export const MSG_AUD_NO_VALUES = 'Esta entrada no guarda valores';
export const MSG_AUD_SYSTEM = 'Sistema';
export const MSG_AUD_NO_ACCOUNT = 'Cuenta no disponible';
export const MSG_AUD_NO_REQUEST = 'No registrado';
export const MSG_AUD_DATE_INVALID = 'Usa una fecha entre 2000 y 2100.';
export const MSG_AUD_ACTION_INVALID = 'Revisa el código de la acción.';
export const MSG_AUD_ENTITY_TYPE_INVALID = 'Revisa el tipo de entidad.';
export const MSG_AUD_ENTITY_ID_INVALID = 'Indica el tipo de entidad y un identificador válido.';
export const MSG_AUD_ACTOR_ID_INVALID = 'El identificador del actor no es válido.';
export const MSG_AUD_ACTOR_Q_INVALID = 'Revisa el texto de búsqueda del actor.';
export const MSG_AUD_ACTOR_Q_MANY = 'Hay demasiadas coincidencias. Escribe más del nombre o el correo.';

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'orders.created': 'Pedido creado',
  'orders.status_changed': 'Cambio de estado del pedido',
  'payments.attempt_recorded': 'Intento de pago registrado',
  'catalog.product_created': 'Producto creado',
  'catalog.product_published': 'Producto publicado',
  'catalog.product_unpublished': 'Producto despublicado',
  'catalog.price_changed': 'Precio cambiado',
  'catalog.order_policy_changed': 'Política de pedido cambiada',
  'inventory.stock_adjusted': 'Stock ajustado',
  'inventory.threshold_changed': 'Umbral de stock bajo cambiado',
  'promotions.promotion_created': 'Promoción creada',
  'promotions.promotion_updated': 'Promoción modificada',
  'promotions.promotion_activated': 'Promoción activada',
  'promotions.promotion_deactivated': 'Promoción desactivada',
  'identity.customer_viewed': 'Perfil de cliente consultado',
};

export const AUDIT_ENTITY_LABEL: Record<string, string> = {
  order: 'Pedido',
  profile: 'Perfil',
  product: 'Producto',
  promotion: 'Promoción',
  payment_attempt: 'Intento de pago',
  inventory_settings: 'Ajustes de inventario',
};

const ENTITY_PATH: Record<string, string> = {
  order: '/admin/pedidos/',
  profile: '/admin/clientes/',
  product: '/admin/productos/',
  promotion: '/admin/promociones/',
};

const ROLE_LABEL: Record<string, string> = { admin: 'Administrador', customer: 'Cliente', system: 'Sistema' };

// `Object.hasOwn`: una clave como `constructor` o `__proto__` no debe resolver al prototipo.
const lookup = (map: Record<string, string>, key: string): string | undefined =>
  Object.hasOwn(map, key) ? map[key] : undefined;

export const actionLabel = (code: string): string => lookup(AUDIT_ACTION_LABEL, code) ?? code;
/** Opción del desplegable: «Etiqueta (código)»; solo el código si no se conoce. */
export function actionOption(code: string): string {
  const l = lookup(AUDIT_ACTION_LABEL, code);
  return l ? `${l} (${code})` : code;
}
export const entityLabel = (type: string): string => lookup(AUDIT_ENTITY_LABEL, type) ?? type;

/** Enlace a la entidad: solo tipos conocidos con un `entity_id` UUID. */
export function entityHref(type: string, id: string): string | null {
  const base = lookup(ENTITY_PATH, type);
  return base && UUID.test(id) ? `${base}${encodeURIComponent(id)}` : null;
}

export const roleLabel = (role: string | null): string | null =>
  role === null ? null : (lookup(ROLE_LABEL, role) ?? role);

export type ActorView = { primary: string; secondary: string | null; system: boolean };

export function actorView(actor: AuditActor | null): ActorView {
  if (!actor) return { primary: MSG_AUD_SYSTEM, secondary: null, system: true };
  const name = actor.name || null;
  const email = actor.email || null;
  if (name) return { primary: name, secondary: email, system: false };
  if (email) return { primary: email, secondary: null, system: false };
  return { primary: MSG_AUD_NO_ACCOUNT, secondary: shortId(actor.id), system: false };
}

/** Lista cerrada de claves; `invalid` nombra lo recibido y descartado. `entity_id` se conserva sin `entity_type`. */
export function parseAuditQuery(sp: URLSearchParams): { query: AuditQuery; invalid: string[] } {
  const text = (k: string, max: number) => sp.get(k)?.trim().slice(0, max) || undefined;
  const dates = (['occurred_from', 'occurred_to'] as const).map((k) => {
    const v = sp.get(k);
    return { k, v, ok: v !== null && DATE.test(v) };
  });
  const actorId = sp.get('actor_id');
  const actorOk = actorId !== null && UUID.test(actorId);
  const page = sp.get('page');
  const pageN = page !== null && PAGE.test(page) ? parseInt(page, 10) : 0;
  const pageOk = pageN >= 1 && pageN <= MAX_PAGE;
  const action = text('action', MAX_ACTION);
  const entityType = text('entity_type', MAX_ENTITY_TYPE);
  const entityId = text('entity_id', MAX_ENTITY_ID);
  const actorQ = text('actor_q', MAX_ACTOR_Q);

  const query: AuditQuery = {
    page_size: PAGE_SIZE,
    ...Object.fromEntries(dates.filter((d) => d.ok).map((d) => [d.k, d.v])),
    ...(action ? { action } : {}),
    ...(entityType ? { entity_type: entityType } : {}),
    ...(entityId ? { entity_id: entityId } : {}),
    ...(actorOk ? { actor_id: actorId.toLowerCase() } : {}),
    ...(actorQ ? { actor_q: actorQ } : {}),
    ...(pageOk ? { page: pageN } : {}),
  };
  const invalid = [
    ...dates.filter((d) => d.v !== null && !d.ok).map((d) => d.k),
    ...(actorId !== null && !actorOk ? ['actor_id'] : []),
    ...(page !== null && !pageOk ? ['page'] : []),
  ];
  return { query, invalid };
}

/** Orden alfabético; sin `page=1` ni `page_size`. */
export function auditQueryString(q: AuditQuery): string {
  const entries: [string, string | undefined][] = [
    ['action', q.action],
    ['actor_id', q.actor_id],
    ['actor_q', q.actor_q],
    ['entity_id', q.entity_id],
    ['entity_type', q.entity_type],
    ['occurred_from', q.occurred_from],
    ['occurred_to', q.occurred_to],
    ['page', q.page && q.page > 1 ? String(q.page) : undefined],
  ];
  return new URLSearchParams(entries.filter((e): e is [string, string] => Boolean(e[1]))).toString();
}

/** Para `?volver=`: nunca lleva `actor_q` (PV-3). */
export const auditBackQuery = (q: AuditQuery): string => auditQueryString({ ...q, actor_q: undefined });

/** Entero positivo hasta 2^63-1, como texto; si no, `null` (no llega a la API). */
export function parseEntryId(s: string): string | null {
  return ENTRY_ID.test(s) && BigInt(s) <= MAX_ENTRY_ID ? s : null;
}

export type ChangeCell =
  | { kind: 'absent' }
  | { kind: 'null' }
  | { kind: 'empty' }
  | { kind: 'text'; value: string }
  | { kind: 'json'; value: string };
export type ChangeRow = { field: string; before: ChangeCell; after: ChangeCell };

function toCell(obj: Record<string, unknown> | null, key: string): ChangeCell {
  if (!obj || !Object.hasOwn(obj, key)) return { kind: 'absent' };
  const v = obj[key];
  if (v === null || v === undefined) return { kind: 'null' };
  if (v === '') return { kind: 'empty' };
  if (typeof v === 'boolean') return { kind: 'text', value: v ? 'Sí' : 'No' };
  if (typeof v === 'object') return { kind: 'json', value: JSON.stringify(v, null, JSON_INDENT) };
  return { kind: 'text', value: String(v) };
}

/** Una fila por clave de la unión de `before` y `after`, en orden alfabético. */
export function changeRows(before: Record<string, unknown> | null, after: Record<string, unknown> | null): ChangeRow[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].sort();
  return keys.map((field) => ({ field, before: toCell(before, field), after: toCell(after, field) }));
}

const CELL_TEXT: Record<'absent' | 'null' | 'empty', string> = { absent: '—', null: 'Vacío', empty: 'Texto vacío' };
export const cellText = (c: ChangeCell): string => (c.kind === 'text' || c.kind === 'json' ? c.value : CELL_TEXT[c.kind]);

export type AuditField = 'occurred_from' | 'occurred_to' | 'action' | 'entity_type' | 'entity_id' | 'actor_id' | 'actor_q';
const FIELD_MSG: Record<AuditField, string> = {
  occurred_from: MSG_AUD_DATE_INVALID,
  occurred_to: MSG_AUD_DATE_INVALID,
  action: MSG_AUD_ACTION_INVALID,
  entity_type: MSG_AUD_ENTITY_TYPE_INVALID,
  entity_id: MSG_AUD_ENTITY_ID_INVALID,
  actor_id: MSG_AUD_ACTOR_ID_INVALID,
  actor_q: MSG_AUD_ACTOR_Q_INVALID,
};

/** 422 por `loc` y `type`; el primero de cada campo gana. Nunca expone `msg`. */
export function auditFieldErrors(e: ApiError): Partial<Record<AuditField, string>> {
  const details = Array.isArray(e.details) ? (e.details as { loc?: unknown; type?: unknown }[]) : [];
  return details.reduce<Partial<Record<AuditField, string>>>((acc, d) => {
    const loc = Array.isArray(d?.loc) ? d.loc : [];
    const field = String(loc[loc.length - 1]);
    if (!Object.hasOwn(FIELD_MSG, field) || field in acc) return acc;
    const msg = field === 'actor_q' && d.type === 'too_many_matches' ? MSG_AUD_ACTOR_Q_MANY : FIELD_MSG[field as AuditField];
    return { ...acc, [field]: msg };
  }, {});
}
