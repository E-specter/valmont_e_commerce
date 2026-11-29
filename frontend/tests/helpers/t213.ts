// Ayudantes de T-213 (cliente de API y utilidades de promociones). Sin red.
// Los datos siguen promotions SPEC §7 (PromotionSummaryOut, PromotionDetailOut, PromotionProductOut).
export const PROMO_ID = 'c3d5e7a1-2b4f-4a6c-8d90-abcdef012345';
export const PRODUCT_A = '7a2d3b0f-6c8e-4d2f-8b21-1234567890bc';
export const PRODUCT_B = '8b3e4c1a-7d9f-4e3a-9c32-234567890acd';
export const CATEGORY_ID = '5e6f7a8b-9c0d-4e1f-a2b3-c4d5e6f70819';
export const STARTS_UTC = '2026-12-01T05:00:00Z';
export const ENDS_UTC = '2026-12-31T04:59:00Z';

const money = (amount: number) => ({ amount, currency: 'PEN' as const });
const LIST_PRICE = 1250000;
const SALE_PRICE = 1062500;
const AMOUNT_OFF = 20000;
const PERCENT = 15;
const ID_DIGITS = 12;

export const promoSummary = (over: Record<string, unknown> = {}) => ({
  id: PROMO_ID,
  name: 'Temporada de otoño',
  kind: 'percent',
  percent_off: PERCENT,
  amount_off: null,
  scope: 'products',
  category: null,
  starts_at: STARTS_UTC,
  ends_at: ENDS_UTC,
  is_active: true,
  status: 'scheduled',
  product_count: 2,
  created_at: '2026-11-29T15:00:00Z',
  updated_at: '2026-11-29T15:00:00Z',
  ...over,
});

export const promoProduct = (over: Record<string, unknown> = {}) => ({
  id: PRODUCT_A,
  sku: 'DEMO-H38',
  name: 'Heritage 38',
  list_price: money(LIST_PRICE),
  price: money(SALE_PRICE),
  ...over,
});

export const promoDetail = (over: Record<string, unknown> = {}) => ({
  ...promoSummary(),
  products: [promoProduct(), promoProduct({ id: PRODUCT_B, sku: 'DEMO-H40', name: 'Heritage 40' })],
  ...over,
});

export const fixedPromo = (over: Record<string, unknown> = {}) =>
  promoSummary({
    kind: 'fixed_amount',
    percent_off: null,
    amount_off: money(AMOUNT_OFF),
    scope: 'category',
    category: { id: CATEGORY_ID, slug: 'clasicos', name: 'Clásicos' },
    product_count: 0,
    ...over,
  });

export const promoPage = (items: unknown[] = [promoSummary(), fixedPromo()]) => ({ items, total: items.length, page: 1, page_size: 24 });

/** Entradas de un FormData: `[nombre, valor]`, con nombres repetidos para `product_ids`. */
export type FormEntry = [string, string];

export const toForm = (entries: readonly FormEntry[]): FormData => {
  const fd = new FormData();
  entries.forEach(([k, v]) => fd.append(k, v));
  return fd;
};

/** Formulario válido para un tipo y un alcance; `over` sustituye o añade controles (un valor `undefined` quita el control). */
export function promoForm(
  kind: 'percent' | 'fixed_amount' = 'percent',
  scope: 'products' | 'category' | 'catalog' = 'catalog',
  over: Record<string, string | string[] | undefined> = {},
): FormData {
  const base: Record<string, string | string[] | undefined> = {
    name: 'Temporada de otoño',
    kind,
    percent_off: kind === 'percent' ? '15' : undefined,
    amount_off: kind === 'fixed_amount' ? '200' : undefined,
    scope,
    product_ids: scope === 'products' ? [PRODUCT_A, PRODUCT_B] : undefined,
    category_id: scope === 'category' ? CATEGORY_ID : undefined,
    starts_at: '2026-12-01T00:00',
    ends_at: '2026-12-31T23:59',
  };
  const merged = { ...base, ...over };
  const entries = Object.entries(merged).flatMap(([k, v]): FormEntry[] =>
    v === undefined ? [] : Array.isArray(v) ? v.map((x): FormEntry => [k, x]) : [[k, v]],
  );
  return toForm(entries);
}

/** `count` UUID versión 4 distintos. */
export const uuids = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(ID_DIGITS, '0')}`);
