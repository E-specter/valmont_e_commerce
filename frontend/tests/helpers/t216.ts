// Ayudantes de T-216 (formulario de promoción): un backend simulado de identity, catalog (relojes y categorías) y promotions (alta, lectura,
// PATCH, activar y desactivar) y lectores del formulario tal como lo enviaría el navegador. Sin red. Formas según promotions SPEC §7.
import { vi } from 'vitest';
import type { AdminCategory } from '../../src/lib/api/admin-catalog';
import { json, profile } from './t129';
import { adminProduct, serialize, type Entry } from './t147';
import { CATEGORY_ID, PRODUCT_A, PRODUCT_B, PROMO_ID, promoDetail, promoProduct, uuids } from './t213';

export { CATEGORY_ID, PRODUCT_A, PRODUCT_B, PROMO_ID, promoDetail, promoProduct, uuids };
export type { Entry };
export const NEW_PROMO_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
export const OTHER_CATEGORY_ID = '6f7a8b9c-0d1e-4f2a-b3c4-d5e6f7a80920';
export const DRAFT_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const HOSTILE = '<script>window.__pwned=1</script><img src=x onerror=window.__pwned=2>';
export const NO_STORE = 'private, no-store';
export const API_V1 = 'http://api.test:8000/api/v1';
/** Horas de Lima de los formularios y su UTC (Lima = UTC-5, sin horario de verano). */
export const STARTS_LOCAL = '2026-12-01T00:00';
export const ENDS_LOCAL = '2026-12-31T23:59';
export const STARTS_UTC = '2026-12-01T05:00:00Z';
export const ENDS_UTC = '2027-01-01T04:59:00Z';
export const PERCENT = 15;
export const AMOUNT_CENTS = 20000;
export const AMOUNT_TEXT = '200';
export const NAME = 'QA-T216 Temporada de otoño';
export const SERVER_FIELDS = ['status', 'is_active', 'product_count', 'products', 'price', 'list_price', 'id', 'created_at', 'updated_at', 'category'];
export const LEAKS = [BACKEND_MSG, 'Mensaje del servidor en inglés.', 'api.test', 'ECONNREFUSED', 'fetch failed', 'bearer-value-for-tests-0129'];
const CREATED = 201;
const NOT_FOUND = 404;
const NOT_ALLOWED = 405;
const UNPROCESSABLE = 422;
const LIST_SIZE = 48;
const ONE = 1;
const TWO = 2;
const SKU_DIGITS = 4;
const PROMO_PARTS = 5; // ['', 'promotions', 'admin', 'promotions', '<id>']

export const CATEGORIES: AdminCategory[] = [
  { id: CATEGORY_ID, slug: 'clasicos', name: 'Clásicos', description: null, position: ONE, is_active: true },
  { id: OTHER_CATEGORY_ID, slug: 'deportivos', name: 'Deportivos', description: null, position: TWO, is_active: true },
];

/** Hasta `count` relojes del selector: Heritage 38 y 40 (publicados), un borrador y relojes de relleno con SKU `QA-T216-nnnn`. */
export function watches(count = LIST_SIZE) {
  const fixed = [
    adminProduct({ id: PRODUCT_A, sku: 'DEMO-H38', name: 'Heritage 38', status: 'published' }),
    adminProduct({ id: PRODUCT_B, sku: 'DEMO-H40', name: 'Heritage 40', status: 'published' }),
    adminProduct({ id: DRAFT_ID, sku: 'DEMO-DRAFT', name: 'Aurora en borrador', status: 'draft' }),
  ];
  const filler = uuids(count).map((id, i) => adminProduct({ id, sku: `QA-T216-${String(i + ONE).padStart(SKU_DIGITS, '0')}`, name: `Reloj de relleno ${i + ONE}`, status: 'published' }));
  return [...fixed, ...filler].slice(0, count);
}

export type PromoCall = { method: string; path: string; query: Record<string, string>; auth: string | null; body: Record<string, unknown> | null; raw: string | null };
type Override = (c: PromoCall) => Response | undefined | Promise<Response | undefined>;
export type PromoBackendInit = {
  role?: string;
  /** `null` = la promoción no existe (404). */
  promotion?: Record<string, unknown> | null;
  products?: unknown[];
  categories?: AdminCategory[];
  override?: Override;
};

const notFound = (): Response => json({ error: { code: 'not_found', message: 'No existe.', details: null } }, NOT_FOUND);

/**
 * `fetch` falso con las rutas que usa T-216: identity/me, relojes y categorías de catalog y las cinco de promotions. Registra cada llamada con su
 * cuerpo JSON. `override` fuerza una respuesta por llamada (422, 5xx, red…). `activate` y `deactivate` son idempotentes (200 siempre).
 */
export function promoBackend(init: PromoBackendInit = {}) {
  const state = { promotion: init.promotion === undefined ? promoDetail({ status: 'active', is_active: true }) : init.promotion };
  const calls: PromoCall[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, req?: RequestInit) => {
    const u = new URL(String(input));
    const path = u.pathname.replace('/api/v1', '');
    const raw = typeof req?.body === 'string' ? req.body : null;
    const call: PromoCall = {
      method: req?.method ?? 'GET',
      path,
      query: Object.fromEntries(u.searchParams.entries()),
      auth: new Headers(req?.headers).get('authorization'),
      body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
      raw,
    };
    calls.push(call);
    const forced = await init.override?.(call);
    if (forced) return forced;
    if (path === '/identity/me' && call.method === 'GET') return json(profile({ role: init.role ?? 'admin' }));
    if (path === '/catalog/admin/products' && call.method === 'GET') {
      const items = init.products ?? watches();
      const size = Number(call.query.page_size ?? LIST_SIZE);
      return json({ items: items.slice(0, size), total: items.length, page: ONE, page_size: size });
    }
    if (path === '/catalog/admin/categories' && call.method === 'GET') return json(init.categories ?? CATEGORIES);
    if (path === '/promotions/admin/promotions' && call.method === 'POST') {
      return json({ ...promoDetail({ ...(call.body ?? {}), id: NEW_PROMO_ID, is_active: true, status: 'scheduled', products: [] }) }, CREATED);
    }
    const parts = path.split('/');
    const sub = parts[PROMO_PARTS] ?? '';
    const isOne = path.startsWith('/promotions/admin/promotions/') && (parts.length === PROMO_PARTS || (parts.length === PROMO_PARTS + ONE && ['activate', 'deactivate'].includes(sub)));
    const p = state.promotion;
    if (!isOne) return notFound();
    if (!p || parts[PROMO_PARTS - ONE] !== p.id) return notFound();
    if (call.method === 'GET' && !sub) return json(p);
    if (call.method === 'PATCH' && !sub) return json({ ...p, ...(call.body ?? {}) });
    if (call.method === 'POST' && (sub === 'activate' || sub === 'deactivate')) {
      state.promotion = { ...p, is_active: sub === 'activate' };
      return json(state.promotion);
    }
    return json({ error: { code: 'method_not_allowed', message: 'No permitido.', details: null } }, NOT_ALLOWED);
  });
  vi.stubGlobal('fetch', fetchMock);
  const promo = (c: PromoCall) => c.path.startsWith('/promotions');
  const isAction = (c: PromoCall) => c.method === 'POST' && (c.path.endsWith('/activate') || c.path.endsWith('/deactivate'));
  return {
    state,
    calls,
    fetchMock,
    /** Escrituras (todo menos GET), de cualquier módulo. */
    writes: (): PromoCall[] => calls.filter((c) => c.method !== 'GET'),
    /** Todo lo que tocó promotions (lecturas y escrituras). */
    promotions: (): PromoCall[] => calls.filter(promo),
    posts: (): PromoCall[] => calls.filter((c) => c.method === 'POST' && c.path === '/promotions/admin/promotions'),
    patches: (): PromoCall[] => calls.filter((c) => c.method === 'PATCH'),
    actions: (): PromoCall[] => calls.filter(isAction),
    catalog: (): PromoCall[] => calls.filter((c) => c.path.startsWith('/catalog')),
  };
}

export const apiError = (status: number, code: string, details: unknown = null): Response =>
  json({ error: { code, message: 'Mensaje del servidor en inglés.', details } }, status);
export const validation = (...details: { loc: (string | number)[]; type: string }[]): Response =>
  apiError(UNPROCESSABLE, 'validation_error', details.map((d) => ({ ...d, msg: BACKEND_MSG })));

// --- lectores del formulario ------------------------------------------------------------------------------------------------------

/** El formulario de la promoción: el que contiene el campo `name`. */
export const formOf = (doc: Document): HTMLFormElement => [...doc.querySelectorAll('form')].find((f) => f.querySelector('[name="name"]')) as HTMLFormElement;
export const field = (doc: Document, name: string): Element | null => formOf(doc)?.querySelector(`[name="${name}"]`) ?? null;
/** Lo que enviaría el navegador al pulsar «Guardar» sin tocar nada (sin `intent`: lo pone el botón). */
export const entriesOf = (doc: Document): Entry[] => serialize(formOf(doc)).filter(([k]) => k !== 'intent');
export const checkedIds = (doc: Document): string[] =>
  [...formOf(doc).querySelectorAll('input[type="checkbox"][name="product_ids"]')].filter((c) => (c as HTMLInputElement).checked || c.hasAttribute('checked')).map((c) => c.getAttribute('value') as string);
export const checkboxes = (doc: Document): Element[] => [...formOf(doc).querySelectorAll('input[type="checkbox"][name="product_ids"]')];
export const radioValues = (doc: Document, name: string): string[] => [...formOf(doc).querySelectorAll(`input[type="radio"][name="${name}"]`)].map((r) => r.getAttribute('value') as string);
export const radioChecked = (doc: Document, name: string): string | undefined =>
  [...formOf(doc).querySelectorAll(`input[type="radio"][name="${name}"]`)].find((r) => (r as HTMLInputElement).checked || r.hasAttribute('checked'))?.getAttribute('value') ?? undefined;
/** El campo de valor del descuento (nombre canónico de `parsePromotionForm`: `percent_off` o `amount_off`). */
export const valueField = (doc: Document, kind: 'percent' | 'fixed_amount'): Element | null => field(doc, kind === 'percent' ? 'percent_off' : 'amount_off');
export const isInvalid = (doc: Document, name: string): boolean => field(doc, name)?.getAttribute('aria-invalid') === 'true';
/** El `fieldset` (con `legend`) que contiene un control. */
export const groupOf = (el: Element | null): Element | null => el?.closest('fieldset') ?? null;
// Acepta cualquier tramo de espacios o saltos: 'Reloj  Aurora' (con espacios de más) casa; 'Reloj' no.
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=Reloj%20%20Aurora
export const textOf = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

// --- el envío del formulario ------------------------------------------------------------------------------------------------------
export const KINDS = ['percent', 'fixed_amount'] as const;
export const SCOPES = ['products', 'category', 'catalog'] as const;
export type Kind = (typeof KINDS)[number];
export type Scope = (typeof SCOPES)[number];
/** Los 6 cruces tipo × alcance. */
export const CROSSES = KINDS.flatMap((k) => SCOPES.map((s): [Kind, Scope] => [k, s]));

/** Lo que enviaría el navegador: los campos del tipo y del alcance elegidos (los del otro llegan vacíos o no llegan) más `intent=save`. */
export function entriesFor(kind: Kind, scope: Scope, over: Record<string, string | string[] | undefined> = {}): Entry[] {
  const base: Record<string, string | string[] | undefined> = {
    intent: 'save',
    name: NAME,
    kind,
    percent_off: kind === 'percent' ? String(PERCENT) : '',
    amount_off: kind === 'fixed_amount' ? AMOUNT_TEXT : '',
    scope,
    product_ids: scope === 'products' ? [PRODUCT_A, PRODUCT_B] : [],
    category_id: scope === 'category' ? CATEGORY_ID : '',
    starts_at: STARTS_LOCAL,
    ends_at: ENDS_LOCAL,
  };
  return Object.entries({ ...base, ...over }).flatMap(([k, v]): Entry[] => [v ?? []].flat().map((x): Entry => [k, x as string]));
}

/** El cuerpo que debe llegar al backend: el conjunto coherente, con `null` explícito en lo que sobra (H-P4). */
export const expectedBody = (kind: Kind, scope: Scope, over: Record<string, unknown> = {}) => ({
  name: NAME,
  kind,
  percent_off: kind === 'percent' ? PERCENT : null,
  amount_off: kind === 'fixed_amount' ? { amount: AMOUNT_CENTS, currency: 'PEN' } : null,
  scope,
  product_ids: scope === 'products' ? [PRODUCT_A, PRODUCT_B] : null,
  category_id: scope === 'category' ? CATEGORY_ID : null,
  starts_at: STARTS_UTC,
  ends_at: ENDS_UTC,
  ...over,
});
