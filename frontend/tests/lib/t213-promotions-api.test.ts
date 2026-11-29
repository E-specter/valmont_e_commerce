import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  activatePromotion,
  createPromotion,
  deactivatePromotion,
  getPromotion,
  listPromotions,
  updatePromotion,
  type PromotionInput,
} from '../../src/lib/api/admin-promotions';
import { cleanQuery, recorder, wire } from '../helpers/t144';
import { CATEGORY_ID, ENDS_UTC, PRODUCT_A, PRODUCT_B, PROMO_ID, promoDetail, promoPage, STARTS_UTC } from '../helpers/t213';

// T-213 · lib/api/admin-promotions.ts (STATUS ui «T-213», promotions SPEC §7): método, ruta, consulta y cuerpo exactos.
// Pruebas contra un transporte que graba; ninguna función toca `fetch`.
const BASE = '/promotions/admin/promotions';
const PAGE_TWO = 2;
const SIZE = 48;
const CENTS_200 = 20000;
const PERCENT_15 = 15;
const PERCENT_10 = 10;
const PERCENT_5 = 5;
const SOLES_200 = { amount: CENTS_200, currency: 'PEN' } as const;

const BY_PRODUCTS: PromotionInput = {
  name: 'Temporada de otoño',
  kind: 'percent',
  percent_off: PERCENT_15,
  amount_off: null,
  scope: 'products',
  product_ids: [PRODUCT_A, PRODUCT_B],
  category_id: null,
  starts_at: STARTS_UTC,
  ends_at: ENDS_UTC,
};
const BY_CATEGORY: PromotionInput = {
  name: 'Clásicos',
  kind: 'fixed_amount',
  percent_off: null,
  amount_off: SOLES_200,
  scope: 'category',
  product_ids: null,
  category_id: CATEGORY_ID,
  starts_at: STARTS_UTC,
  ends_at: ENDS_UTC,
};
const BY_CATALOG: PromotionInput = {
  name: 'Todo el catálogo',
  kind: 'percent',
  percent_off: PERCENT_10,
  amount_off: null,
  scope: 'catalog',
  product_ids: null,
  category_id: null,
  starts_at: STARTS_UTC,
  ends_at: ENDS_UTC,
};

type T = ReturnType<typeof recorder>['transport'];

afterEach(() => vi.unstubAllGlobals());

describe('listPromotions', () => {
  test('GET /promotions/admin/promotions sin cuerpo ni consulta por omisión', async () => {
    const { transport, last } = recorder(() => promoPage());
    await listPromotions(transport);
    expect(last()).toMatchObject({ method: 'GET', path: BASE });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('envía status, scope, page y page_size', async () => {
    const { transport, last } = recorder(() => promoPage());
    await listPromotions(transport, { status: 'active', scope: 'products', page: PAGE_TWO, page_size: SIZE });
    expect(cleanQuery(last().query)).toEqual({ status: 'active', scope: 'products', page: PAGE_TWO, page_size: SIZE });
  });

  test.each([
    ['status', { status: 'expired' }],
    ['scope', { scope: 'catalog' }],
    ['page', { page: PAGE_TWO }],
    ['page_size', { page_size: SIZE }],
  ] as const)('un solo filtro (%s) no arrastra a los demás', async (name, q) => {
    const { transport, last } = recorder(() => promoPage());
    await listPromotions(transport, q);
    expect(Object.keys(cleanQuery(last().query))).toEqual([name]);
  });

  test('lista cerrada: nada que no sea status, scope, page y page_size', async () => {
    const { transport, last } = recorder(() => promoPage());
    const hostile = { status: 'inactive', q: 'otoño', name: 'x', kind: 'percent', user_id: 'u', sort: 'name', is_active: true };
    await listPromotions(transport, hostile as never);
    expect(Object.keys(cleanQuery(last().query))).toEqual(['status']);
  });

  test('devuelve la página tal cual y propaga los errores del transporte', async () => {
    const page = promoPage();
    await expect(listPromotions(recorder(() => page).transport)).resolves.toEqual(page);
    const boom = new Error('x');
    const failing = recorder(() => {
      throw boom;
    });
    await expect(listPromotions(failing.transport)).rejects.toBe(boom);
  });
});

describe('getPromotion', () => {
  test('GET /promotions/admin/promotions/{id} sin cuerpo ni consulta', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await getPromotion(transport, PROMO_ID);
    expect(last()).toMatchObject({ method: 'GET', path: `${BASE}/${PROMO_ID}` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('el id se codifica en la ruta: no puede cambiar de endpoint', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await getPromotion(transport, '../x/activate?a=1#');
    expect(last().path).toBe(`${BASE}/${encodeURIComponent('../x/activate?a=1#')}`);
  });
});

describe('createPromotion', () => {
  test.each([
    ['productos', BY_PRODUCTS],
    ['categoría', BY_CATEGORY],
    ['catálogo', BY_CATALOG],
  ] as const)('POST con el cuerpo recibido, sin claves de más (alcance %s)', async (_n, input) => {
    const { transport, last } = recorder(() => promoDetail());
    await createPromotion(transport, input);
    expect(last()).toMatchObject({ method: 'POST', path: BASE });
    expect(wire(last().body)).toEqual(wire(input));
    expect(Object.keys(last().body as object).sort()).toEqual(Object.keys(input).sort());
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('un monto fijo viaja como Money en céntimos con PEN, sin convertirlo', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await createPromotion(transport, BY_CATEGORY);
    expect((last().body as PromotionInput).amount_off).toEqual({ amount: CENTS_200, currency: 'PEN' });
  });

  test('si el llamador omite claves opcionales, no se inventan', async () => {
    const { transport, last } = recorder(() => promoDetail());
    const minimal: PromotionInput = { name: 'x', kind: 'percent', percent_off: PERCENT_5, scope: 'catalog', starts_at: STARTS_UTC, ends_at: ENDS_UTC };
    await createPromotion(transport, minimal);
    expect(Object.keys(wire(last().body) as object).sort()).toEqual(['ends_at', 'kind', 'name', 'percent_off', 'scope', 'starts_at']);
  });

  test('no añade identidad, estado ni importes calculados (RN-09, RN-10)', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await createPromotion(transport, BY_PRODUCTS);
    const sent = Object.keys(last().body as object);
    expect(['id', 'user_id', 'actor_id', 'status', 'is_active', 'price', 'discount_amount', 'product_count'].filter((k) => sent.includes(k))).toEqual([]);
  });

  test('devuelve el detalle del servidor y propaga el error del transporte', async () => {
    const detail = promoDetail();
    await expect(createPromotion(recorder(() => detail).transport, BY_PRODUCTS)).resolves.toEqual(detail);
    const boom = new Error('422');
    const failing = recorder(() => {
      throw boom;
    });
    await expect(createPromotion(failing.transport, BY_PRODUCTS)).rejects.toBe(boom);
  });
});

describe('updatePromotion', () => {
  test('PATCH /promotions/admin/promotions/{id} con exactamente las claves recibidas', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await updatePromotion(transport, PROMO_ID, { name: 'Otro nombre' });
    expect(last()).toMatchObject({ method: 'PATCH', path: `${BASE}/${PROMO_ID}` });
    expect(Object.keys(last().body as object)).toEqual(['name']);
    expect(last().body).toEqual({ name: 'Otro nombre' });
  });

  test('H-P4: el `null` explícito del valor que sobra llega al cuerpo (no se descarta)', async () => {
    const { transport, last } = recorder(() => promoDetail());
    // Cambio de porcentaje a monto fijo: valor nuevo + null en el que sobra.
    await updatePromotion(transport, PROMO_ID, { kind: 'fixed_amount', amount_off: SOLES_200, percent_off: null });
    expect(last().body).toStrictEqual({ kind: 'fixed_amount', amount_off: SOLES_200, percent_off: null });
    expect(wire(last().body)).toEqual({ kind: 'fixed_amount', amount_off: SOLES_200, percent_off: null });
  });

  test('H-P4: cambio de alcance de productos a catálogo envía los dos null', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await updatePromotion(transport, PROMO_ID, { scope: 'catalog', product_ids: null, category_id: null });
    expect(wire(last().body)).toEqual({ scope: 'catalog', product_ids: null, category_id: null });
  });

  test('el conjunto coherente completo viaja entero, con las nueve claves', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await updatePromotion(transport, PROMO_ID, BY_CATEGORY);
    expect(wire(last().body)).toEqual(wire(BY_CATEGORY));
    expect(Object.keys(last().body as object)).toHaveLength(Object.keys(BY_CATEGORY).length);
  });

  test('un parche sin claves no inventa ninguna', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await updatePromotion(transport, PROMO_ID, {});
    expect(Object.keys((last().body ?? {}) as object)).toEqual([]);
  });

  test('las fechas se envían tal como llegan, sin reformatearlas', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await updatePromotion(transport, PROMO_ID, { starts_at: STARTS_UTC, ends_at: ENDS_UTC });
    expect(last().body).toEqual({ starts_at: STARTS_UTC, ends_at: ENDS_UTC });
  });

  test('el id se codifica en la ruta y no va en el cuerpo', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await updatePromotion(transport, 'a/b', { name: 'x' });
    expect(last().path).toBe(`${BASE}/a%2Fb`);
    expect(Object.keys(last().body as object)).not.toContain('id');
  });
});

describe.each([
  ['activatePromotion', activatePromotion, 'activate'],
  ['deactivatePromotion', deactivatePromotion, 'deactivate'],
] as const)('%s', (_name, fn, action) => {
  test(`POST …/{id}/${action} sin cuerpo ni consulta`, async () => {
    const { transport, last } = recorder(() => promoDetail());
    await fn(transport, PROMO_ID);
    expect(last()).toMatchObject({ method: 'POST', path: `${BASE}/${PROMO_ID}/${action}` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('el id se codifica y la acción no se puede inyectar', async () => {
    const { transport, last } = recorder(() => promoDetail());
    await fn(transport, 'x/deactivate?y=1');
    expect(last().path).toBe(`${BASE}/${encodeURIComponent('x/deactivate?y=1')}/${action}`);
  });

  test('devuelve el detalle y propaga el error del transporte', async () => {
    const detail = promoDetail({ is_active: action === 'activate' });
    await expect(fn(recorder(() => detail).transport, PROMO_ID)).resolves.toEqual(detail);
    const boom = new Error('404');
    const failing = recorder(() => {
      throw boom;
    });
    await expect(fn(failing.transport, PROMO_ID)).rejects.toBe(boom);
  });
});

describe('transporte: ninguna función usa fetch directo y cada una hace una sola petición', () => {
  const calls: [string, (t: T) => Promise<unknown>][] = [
    ['listPromotions', (t) => listPromotions(t)],
    ['getPromotion', (t) => getPromotion(t, PROMO_ID)],
    ['createPromotion', (t) => createPromotion(t, BY_CATEGORY)],
    ['updatePromotion', (t) => updatePromotion(t, PROMO_ID, { name: 'x' })],
    ['activatePromotion', (t) => activatePromotion(t, PROMO_ID)],
    ['deactivatePromotion', (t) => deactivatePromotion(t, PROMO_ID)],
  ];

  test.each(calls)('%s', async (_name, run) => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    const { transport, seen } = recorder(() => (_name === 'listPromotions' ? promoPage() : promoDetail()));
    await run(transport);
    expect(seen).toHaveLength(1);
    expect(spy).not.toHaveBeenCalled();
  });
});
