// Utilidades de Clientes del backoffice (T-226a): consulta, textos y errores. Neutro: sin astro:env ni lib/server.
import type { ApiError } from '../api/http';
import type { CustomerQuery, CustomerRole } from '../api/admin-customers';
import { formatDateTimeNumeric } from '../format';
import type { PillTone } from './status';

const PAGE_SIZE = 20;
const MAX_Q = 100;
const MAX_PAGE = 1000;
// Entero de 1 a 4 dígitos: acepta "12"; rechaza "-1", "1e3" y "١٢".
// https://regex101.com/?regex=%5E%5Cd%7B1%2C4%7D%24&testString=12
const PAGE = /^\d{1,4}$/;

export const MSG_CUS_TITLE = 'Clientes';
export const MSG_CUS_DESCRIPTION = 'Consulta los perfiles de la tienda. Solo lectura.';
export const MSG_CUS_LOAD_FAILED = 'No se pudieron cargar los clientes';
export const MSG_CUS_LOAD_HINT = 'Revisa tu conexión e inténtalo de nuevo. Si el problema continúa, avisa a soporte.';
export const MSG_CUS_EMPTY = 'Aún no hay clientes';
export const MSG_CUS_EMPTY_HINT = 'Cuando alguien cree una cuenta, aparecerá aquí.';
export const MSG_CUS_EMPTY_FILTERED = 'No hay clientes con estos filtros';
export const MSG_CUS_EMPTY_FILTERED_HINT = 'Prueba con otro nombre o correo, o quita el filtro de rol.';
export const MSG_CUS_NO_PAGE = 'Esta página no existe';
export const MSG_CUS_NO_PAGE_HINT = 'Hay clientes, pero no en esta página. Vuelve a la primera.';
export const MSG_CUS_Q_INVALID = 'Revisa el texto de búsqueda.';
export const MSG_CUS_DETAIL_TITLE = 'Cliente';
export const MSG_CUS_AUDIT_NOTICE = 'Abrir este perfil queda registrado en la auditoría.';
export const MSG_CUS_DETAIL_FAILED = 'No pudimos cargar el cliente';
export const MSG_CUS_ORDERS_EMPTY = 'Este cliente aún no tiene pedidos';
export const MSG_CUS_ORDERS_FAILED = 'No se pudieron cargar los pedidos';
export const MSG_CUS_NO_NAME = 'Sin nombre';
export const MSG_CUS_NO_EMAIL = 'Sin correo';
export const MSG_CUS_NOT_REGISTERED = 'No registrado';
export const MSG_CUS_NOT_REGISTERED_F = 'No registrada';

export const CUSTOMER_ROLES: readonly CustomerRole[] = ['customer', 'admin'];
export const CUSTOMER_ROLE_LABEL: Record<CustomerRole, string> = { customer: 'Cliente', admin: 'Administrador' };
export const CUSTOMER_ROLE_FILTER_LABEL: Record<CustomerRole, string> = { customer: 'Clientes', admin: 'Administradores' };
const ROLE_TONE: Record<CustomerRole, PillTone> = { customer: 'neutral', admin: 'transit' };

export function rolePill(r: CustomerRole): { label: string; tone: PillTone } {
  return { label: CUSTOMER_ROLE_LABEL[r], tone: ROLE_TONE[r] };
}

type Nullable = { full_name: string | null; email: string | null };
export const customerName = (c: Pick<Nullable, 'full_name'>): string => c.full_name || MSG_CUS_NO_NAME;
export const customerEmail = (c: Pick<Nullable, 'email'>): string => c.email || MSG_CUS_NO_EMAIL;

/** «Versión 2026-11, aceptada el 26/10/2026 15:00» (hora de Lima). */
export function privacyLabel(version: string | null, acceptedAt: string | null): string {
  if (!version || !acceptedAt) return MSG_CUS_NOT_REGISTERED_F;
  return `Versión ${version}, aceptada el ${formatDateTimeNumeric(acceptedAt)}`;
}

export const marketingLabel = (optIn: boolean): string => (optIn ? 'Acepta comunicaciones' : 'No acepta comunicaciones');

/** Lista cerrada de claves; `invalid` nombra lo recibido y descartado. `page_size` es fijo. */
export function parseCustomerQuery(sp: URLSearchParams): { query: CustomerQuery; invalid: string[] } {
  const role = sp.get('role');
  const roleOk = role !== null && (CUSTOMER_ROLES as readonly string[]).includes(role);
  const q = sp.get('q')?.trim().slice(0, MAX_Q);
  const page = sp.get('page');
  const pageN = page !== null && PAGE.test(page) ? parseInt(page, 10) : 0;
  const pageOk = pageN >= 1 && pageN <= MAX_PAGE;
  const query: CustomerQuery = {
    page_size: PAGE_SIZE,
    ...(roleOk ? { role: role as CustomerRole } : {}),
    ...(q ? { q } : {}),
    ...(pageOk ? { page: pageN } : {}),
  };
  const invalid = [...(role !== null && !roleOk ? ['role'] : []), ...(page !== null && !pageOk ? ['page'] : [])];
  return { query, invalid };
}

function build(entries: [string, string | undefined][]): string {
  return new URLSearchParams(entries.filter((e): e is [string, string] => Boolean(e[1]))).toString();
}

/** Orden `page`, `q`, `role`; sin `page=1`. */
export function customerQueryString(q: CustomerQuery): string {
  return build([
    ['page', q.page && q.page > 1 ? String(q.page) : undefined],
    ['q', q.q],
    ['role', q.role],
  ]);
}

/** Para `?volver=`: nunca lleva `q` (PV-3). */
export function customerBackQuery(q: CustomerQuery): string {
  return customerQueryString({ ...q, q: undefined });
}

/** 422 por `loc`; nunca expone `msg`. */
export function customerFieldErrors(e: ApiError): { q?: string } {
  const details = Array.isArray(e.details) ? (e.details as { loc?: unknown }[]) : [];
  const hit = details.some((d) => Array.isArray(d?.loc) && d.loc[d.loc.length - 1] === 'q');
  return hit ? { q: MSG_CUS_Q_INVALID } : {};
}
