// Promociones del backoffice (promotions SPEC §7). Tipos 1:1 con el OpenAPI; el descuento y el
// estado los calcula el servidor (RN-09). 401/403/404/422 llegan como ApiError.
import { ApiError, type Money, type Page, type Transport } from './http';

export type PromotionKind = 'percent' | 'fixed_amount';
export type PromotionScope = 'products' | 'category' | 'catalog';
export type PromotionStatus = 'inactive' | 'scheduled' | 'active' | 'expired';
export type PromotionCategoryRef = { id: string; slug: string; name: string };
export type PromotionSummary = {
  id: string;
  name: string;
  kind: PromotionKind;
  percent_off: number | null;
  amount_off: Money | null;
  scope: PromotionScope;
  category: PromotionCategoryRef | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  status: PromotionStatus;
  product_count: number;
  created_at: string;
  updated_at: string;
};
export type PromotionProduct = { id: string; sku: string; name: string; list_price: Money; price: Money };
export type PromotionDetail = PromotionSummary & { products: PromotionProduct[] };
/** `starts_at` y `ends_at` en UTC ISO 8601. */
export type PromotionInput = {
  name: string;
  kind: PromotionKind;
  percent_off?: number | null;
  amount_off?: Money | null;
  scope: PromotionScope;
  product_ids?: string[] | null;
  category_id?: string | null;
  starts_at: string;
  ends_at: string;
};
/** PATCH valida el resultado completo (R14): el `null` explícito borra el campo que sobra. */
export type PromotionPatch = Partial<PromotionInput>;

const bad = () => new ApiError(0, 'invalid_response', 'Respuesta no válida del servidor.');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): boolean => typeof v === 'string';
const isCount = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isMoney = (v: unknown): boolean => isObj(v) && isCount(v.amount) && v.currency === 'PEN';
const oneOf = (v: unknown, list: readonly string[]): boolean => typeof v === 'string' && list.includes(v);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean => v === null || ok(v);

const isCategory = (c: unknown): boolean => isObj(c) && isStr(c.id) && isStr(c.slug) && isStr(c.name);
const isSummary = (p: unknown): boolean =>
  isObj(p) &&
  [p.id, p.name, p.starts_at, p.ends_at, p.created_at, p.updated_at].every(isStr) &&
  oneOf(p.kind, ['percent', 'fixed_amount']) &&
  oneOf(p.scope, ['products', 'category', 'catalog']) &&
  oneOf(p.status, ['inactive', 'scheduled', 'active', 'expired']) &&
  orNull(p.percent_off, isCount) &&
  orNull(p.amount_off, isMoney) &&
  orNull(p.category, isCategory) &&
  typeof p.is_active === 'boolean' &&
  isCount(p.product_count);
const isProduct = (p: unknown): boolean =>
  isObj(p) && isStr(p.id) && isStr(p.sku) && isStr(p.name) && isMoney(p.list_price) && isMoney(p.price);
const isDetail = (p: unknown): boolean => isSummary(p) && Array.isArray((p as PromotionDetail).products) && (p as PromotionDetail).products.every(isProduct);

/** Una forma inesperada del servidor llega como ApiError 'invalid_response'. */
async function detail(r: Promise<unknown>): Promise<PromotionDetail> {
  const v = await r;
  if (!isDetail(v)) throw bad();
  return v as PromotionDetail;
}

const base = '/promotions/admin/promotions';
const seg = encodeURIComponent;

/** GET /promotions/admin/promotions; page ≤ 1000, page_size ≤ 48. */
export async function listPromotions(
  t: Transport,
  q: { status?: PromotionStatus; scope?: PromotionScope; page?: number; page_size?: number } = {},
): Promise<Page<PromotionSummary>> {
  const { status, scope, page, page_size } = q;
  const r = await t<unknown>({ method: 'GET', path: base, query: { status, scope, page, page_size } });
  if (!(isObj(r) && Array.isArray(r.items) && r.items.every(isSummary) && isCount(r.total) && isCount(r.page) && isCount(r.page_size))) throw bad();
  return r as Page<PromotionSummary>;
}

export function getPromotion(t: Transport, id: string): Promise<PromotionDetail> {
  return detail(t<unknown>({ method: 'GET', path: `${base}/${seg(id)}` }));
}

export function createPromotion(t: Transport, input: PromotionInput): Promise<PromotionDetail> {
  return detail(t<unknown>({ method: 'POST', path: base, body: input }));
}

export function updatePromotion(t: Transport, id: string, patch: PromotionPatch): Promise<PromotionDetail> {
  return detail(t<unknown>({ method: 'PATCH', path: `${base}/${seg(id)}`, body: patch }));
}

export function activatePromotion(t: Transport, id: string): Promise<PromotionDetail> {
  return detail(t<unknown>({ method: 'POST', path: `${base}/${seg(id)}/activate` }));
}

export function deactivatePromotion(t: Transport, id: string): Promise<PromotionDetail> {
  return detail(t<unknown>({ method: 'POST', path: `${base}/${seg(id)}/deactivate` }));
}
