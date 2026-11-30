// Ayudantes de T-226 (Clientes y Auditoría del backoffice): datos falsos y un backend simulado de identity, orders y audit, y un
// renderizador de páginas con la Container API (con las páginas reales de /404, sin permiso y no disponible). Sin red.
// Formas según identity SPEC §15.6 y audit SPEC §13.6.
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import NoAccess from '../../src/pages/admin/sin-permiso.astro';
import Unavailable from '../../src/pages/admin/no-disponible.astro';
import { parseHtml } from './render';
import { ST } from './t142';
import { SESSION, USER_ID, json, profile, type ProfileJson } from './t129';

export { ST, SESSION, USER_ID, json };
export { NO_STORE, ORIGIN } from './t129';
import { ORIGIN } from './t129';

export const ME_PATH = '/api/v1/identity/me';
export const CUSTOMERS_PATH = '/api/v1/identity/admin/customers';
export const ORDERS_PATH = '/api/v1/orders/admin';
export const LOG_PATH = '/api/v1/audit/log';
export const FILTERS_PATH = '/api/v1/audit/filters';
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const HOSTILE = '<img src=x onerror=alert(1)><script id="pwn">window.__pwn=1</script>';
export const CUSTOMER_ID = '3f1c9a2e-5b7d-4c1e-9a10-0123456789ab';
export const OTHER_ID = '9d8c7b6a-1111-4222-8333-444455556666';
export const ORDER_ID = '7a1b2c3d-4e5f-4a6b-8c7d-0123456789ab';
export const PRODUCT_ID = '7a2d3b0f-6c8e-4d2f-8b21-1234567890bc';
export const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
export const PAGE_SIZE = 20;

const HEX_WIDTH = 12;
const RADIX = 16;
const FIRST = 1;
const ORDERS_SHOWN = 3;
const FIRST_AUDIT_ID = 9041;
const LAST_AUDIT_ID = 5000;
const ID_DIGITS = 5;
const ORDER_TOTAL = 8_450_000;
const ORDER_ITEMS = 2;

// --- datos ------------------------------------------------------------------------------------------------------------------
export const PERSON = {
  name: 'Lucía Quispe',
  email: 'lucia.quispe@cliente.test',
  phone: '+51912345678',
  birth: '1990-05-17',
  birthText: '17 de mayo de 1990',
} as const;

export type CustomerSummaryJson = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: 'customer' | 'admin';
  created_at: string;
  order_count: number;
};
export type CustomerDetailJson = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: 'customer' | 'admin';
  /** El backend ya no lo envía (D-072): solo se pasa en las pruebas que verifican que la ficha lo ignora. */
  birth_date?: string | null;
  privacy_version: string | null;
  privacy_accepted_at: string | null;
  marketing_opt_in: boolean;
  created_at: string;
};
export const customerRow = (over: Partial<CustomerSummaryJson> = {}): CustomerSummaryJson => ({
  user_id: CUSTOMER_ID,
  full_name: PERSON.name,
  email: PERSON.email,
  role: 'customer',
  created_at: '2026-10-26T19:58:00Z', // 14:58 en Lima
  order_count: ORDERS_SHOWN,
  ...over,
});
export const customerDetail = (over: Partial<CustomerDetailJson> = {}): CustomerDetailJson => ({
  user_id: CUSTOMER_ID,
  full_name: PERSON.name,
  email: PERSON.email,
  phone: PERSON.phone,
  role: 'customer',
  privacy_version: '2026-11',
  privacy_accepted_at: '2026-10-26T20:00:00Z', // 15:00 en Lima
  marketing_opt_in: false,
  created_at: '2026-10-26T19:58:00Z',
  ...over,
});
const hex = (n: number): string => n.toString(RADIX).padStart(HEX_WIDTH, '0');
export const manyCustomers = (count: number, over: Partial<CustomerSummaryJson> = {}): CustomerSummaryJson[] =>
  Array.from({ length: count }, (_, i) =>
    customerRow({ user_id: `00000000-0000-4000-8000-${hex(i + FIRST)}`, full_name: `Cliente ${i + FIRST}`, email: `cliente${i + FIRST}@cliente.test`, ...over }),
  );

export type AuditActorJson = { id: string; name: string | null; email: string | null };
export type AuditRowJson = {
  id: number;
  occurred_at: string;
  action: string;
  entity_type: string;
  entity_id: string;
  actor: AuditActorJson | null;
  actor_role: string | null;
};
export type AuditDetailJson = AuditRowJson & { request_id: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null };
export const ACTOR = { id: USER_ID, name: 'Laura Quispe', email: 'laura@valmont.test' } as const;
export const auditRow = (over: Partial<AuditRowJson> = {}): AuditRowJson => ({
  id: FIRST_AUDIT_ID,
  occurred_at: '2026-11-29T20:02:11Z', // 15:02 en Lima
  action: 'orders.status_changed',
  entity_type: 'order',
  entity_id: ORDER_ID,
  actor: { ...ACTOR },
  actor_role: 'admin',
  ...over,
});
export const auditDetail = (over: Partial<AuditDetailJson> = {}): AuditDetailJson => ({
  ...auditRow(),
  request_id: 'b1f0c2d3-4e5f-4a6b-8c7d-0123456789ab',
  before: { status: 'pagado' },
  after: { status: 'en_preparacion' },
  ...over,
});
export const manyAudit = (count: number, over: Partial<AuditRowJson> = {}): AuditRowJson[] =>
  Array.from({ length: count }, (_, i) => auditRow({ id: LAST_AUDIT_ID - i, entity_id: `00000000-0000-4000-8000-${hex(i + FIRST)}`, ...over }));

export const pageOf = <T>(items: T[], seen?: Seen, extra: { total?: number; page?: number; page_size?: number } = {}) => ({
  items,
  total: extra.total ?? items.length,
  page: extra.page ?? Number(seen?.params.page ?? FIRST),
  page_size: extra.page_size ?? Number(seen?.params.page_size ?? PAGE_SIZE),
});

/** Resumen de pedido mínimo para la tarjeta «Pedidos» del detalle (la misma forma que AdminOrderSummary). */
export const orderRow = (n: number, over: Record<string, unknown> = {}) => ({
  id: `11111111-0000-4000-8000-${hex(n)}`,
  number: `VAL-9${String(n).padStart(ID_DIGITS, '0')}`,
  status: 'pagado',
  total: { amount: ORDER_TOTAL, currency: 'PEN' },
  item_count: ORDER_ITEMS,
  created_at: '2026-11-27T20:04:00Z',
  expires_at: null,
  estimated_delivery_on: null,
  user_id: CUSTOMER_ID,
  recipient_name: 'Destinataria Prueba',
  district: 'Miraflores',
  ...over,
});

// --- errores del formato común ------------------------------------------------------------------------------------------------
export const apiError = (status: number, code: string, details: unknown = null): Response =>
  json({ error: { code, message: BACKEND_MSG, details } }, status);
/** 422 de FastAPI sobre un parámetro de la consulta. `msg` va en inglés y con una marca: nunca debe mostrarse. */
export const queryError = (field: string, type = 'value_error'): Response =>
  apiError(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['query', field], type, msg: BACKEND_MSG }]);

// --- backend simulado ---------------------------------------------------------------------------------------------------------
export type Seen = { method: string; url: URL; auth: string | null; params: Record<string, string> };
export type Reply = Response | Promise<Response>;
type Options = {
  role?: unknown;
  me?: () => Reply;
  customers?: (s: Seen) => Reply;
  customer?: (s: Seen, id: string) => Reply;
  orders?: (s: Seen) => Reply;
  log?: (s: Seen) => Reply;
  entry?: (s: Seen, id: string) => Reply;
  filters?: (s: Seen) => Reply;
};

/**
 * `fetch` falso. `/identity/me` responde con el rol dado (por defecto `admin`). Cada ruta nueva usa la función de `opts`; sin ella
 * el listado va vacío y el detalle da 404. Registra cada llamada (método, URL, Bearer y consulta).
 */
export function installBackend(opts: Options = {}) {
  const calls: Seen[] = [];
  const meBody: Omit<ProfileJson, 'role'> & { role: unknown } = { ...profile({ user_id: USER_ID }), role: 'role' in opts ? opts.role : 'admin' };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const seen: Seen = { method: init?.method ?? 'GET', url, auth: new Headers(init?.headers).get('authorization'), params: Object.fromEntries(url.searchParams.entries()) };
    calls.push(seen);
    const p = url.pathname;
    if (p === ME_PATH) return opts.me ? opts.me() : json({ ...meBody });
    if (p === CUSTOMERS_PATH) return opts.customers ? opts.customers(seen) : json(pageOf([], seen));
    if (p.startsWith(`${CUSTOMERS_PATH}/`)) {
      const id = decodeURIComponent(p.slice(CUSTOMERS_PATH.length + 1));
      return opts.customer ? opts.customer(seen, id) : apiError(ST.NOT_FOUND, 'not_found');
    }
    if (p === ORDERS_PATH) return opts.orders ? opts.orders(seen) : json(pageOf([], seen));
    if (p === FILTERS_PATH) return opts.filters ? opts.filters(seen) : json({ actions: [], entity_types: [] });
    if (p === LOG_PATH) return opts.log ? opts.log(seen) : json(pageOf([], seen));
    if (p.startsWith(`${LOG_PATH}/`)) {
      const id = decodeURIComponent(p.slice(LOG_PATH.length + 1));
      return opts.entry ? opts.entry(seen, id) : apiError(ST.NOT_FOUND, 'not_found');
    }
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  const on = (path: string): Seen[] => calls.filter((c) => c.url.pathname === path);
  const under = (path: string): Seen[] => calls.filter((c) => c.url.pathname.startsWith(`${path}/`));
  return {
    calls,
    fetchMock,
    me: (): Seen[] => on(ME_PATH),
    customers: (): Seen[] => on(CUSTOMERS_PATH),
    customerReads: (): Seen[] => under(CUSTOMERS_PATH),
    orders: (): Seen[] => on(ORDERS_PATH),
    logs: (): Seen[] => on(LOG_PATH),
    filters: (): Seen[] => on(FILTERS_PATH),
    entryReads: (): Seen[] => under(LOG_PATH),
    /** Todo lo que no es `/identity/me`. */
    data: (): Seen[] => calls.filter((c) => c.url.pathname !== ME_PATH),
  };
}
export type Backend = ReturnType<typeof installBackend>;

// --- páginas ------------------------------------------------------------------------------------------------------------------
export type Init = { query?: string; method?: string; session?: unknown; cookie?: string; params?: Record<string, string>; headers?: Record<string, string> };
type Page = Parameters<AstroContainer['renderToResponse']>[0];

/** Renderiza una página real con la Container API: `signOut` falso, rutas de destino reales (404, sin permiso, no disponible). */
export async function renderPage(page: Page, route: string, init: Init = {}) {
  const signOut = vi.fn(async () => ({ error: null }));
  const request = new Request(`${ORIGIN}${route}${init.query ?? ''}`, {
    method: init.method ?? 'GET',
    headers: { cookie: init.cookie ?? COOKIE_HEADER, ...(init.headers ?? {}) },
  });
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  container.insertPageRoute('/admin/sin-permiso', NoAccess);
  container.insertPageRoute('/admin/no-disponible', Unavailable);
  const session = 'session' in init ? init.session : SESSION;
  const res = await container.renderToResponse(page, {
    request,
    params: init.params,
    locals: { session, supabase: { auth: { signOut } } } as never,
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html), signOut };
}
export type Rendered = Awaited<ReturnType<typeof renderPage>>;

// Acepta cualquier tramo de espacios o saltos de línea ("Ver  su actividad" casa en los dos espacios); rechaza "Ver" (sin espacios).
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=Ver%20%20su%0Aactividad
const SPACES = /\s+/g;
/** Un enlace por su texto visible (sin espacios de más). */
export const linkByText = (doc: ParentNode, label: string): HTMLAnchorElement | undefined =>
  [...doc.querySelectorAll('a')].find((a) => (a.textContent ?? '').replace(SPACES, ' ').trim() === label) as HTMLAnchorElement | undefined;

/** Valores de TODOS los atributos del documento (para comprobar que ningún dato personal se esconde en ellos). */
export const attributeValues = (doc: ParentNode): string[] =>
  [...doc.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((a) => `${el.tagName.toLowerCase()}[${a.name}]=${a.value}`));
