import { describe, expect, test } from 'vitest';
import {
  discountLabel,
  parsePromotionQuery,
  PROMOTION_SCOPE_LABEL,
  PROMOTION_SCOPES,
  PROMOTION_STATUS_LABEL,
  PROMOTION_STATUSES,
  promotionPill,
  promotionQueryString,
  scopeLabel,
} from '../../src/lib/admin/promotions';
import { formatMoney } from '../../src/lib/format';
import { fixedPromo, promoSummary } from '../helpers/t213';

// T-213 · estado, textos y consulta del listado (STATUS ui «T-213»; VIEWS §12.9 «Mapa de estados»; PROMOTIONS-R9).
// El estado de una promoción (`status`) lo calcula el SERVIDOR: el cliente nunca lo deduce de las fechas ni de `now`.
// Por eso aquí no hay una función «estado a partir de fechas»: se comprueba que el módulo no las usa (t213-source.test.ts).
const PERCENT_1 = 1;
const PERCENT_15 = 15;
const PERCENT_90 = 90;
const CENTS_200 = 20000;
const CENTS_1250_50 = 125050;
const THREE = 3;
const FORTY_EIGHT = 48;
const PAGE_TWO = 2;
const PAGE_MAX = 1000;
const OVER_MAX = 1001;
const STATUSES = ['active', 'expired', 'inactive', 'scheduled'];
const SCOPES = ['catalog', 'category', 'products'];

const sp = (init: string | Record<string, string>) => new URLSearchParams(init);
// El paquete no fija si devuelve la consulta sola o `{ query, invalid }` (como parseOrderQuery): se aceptan ambas.
const queryOf = (init: string | Record<string, string>): Record<string, unknown> => {
  const r = parsePromotionQuery(sp(init)) as unknown as Record<string, unknown>;
  const inner = r.query;
  return (inner && typeof inner === 'object' ? inner : r) as Record<string, unknown>;
};

describe('promotionPill · mapa de estados de VIEWS §12.9', () => {
  test.each([
    ['active', 'Activa', 'paid'],
    ['scheduled', 'Programada', 'pending'],
    ['expired', 'Vencida', 'neutral'],
    ['inactive', 'Desactivada', 'cancelled'],
  ] as const)('%s → «%s» con el tono %s', (status, label, tone) => {
    expect(promotionPill(status)).toEqual({ label, tone });
  });

  test('cubre exactamente los cuatro estados y todos tienen texto', () => {
    expect([...PROMOTION_STATUSES].sort()).toEqual(STATUSES);
    PROMOTION_STATUSES.forEach((s) => {
      expect(promotionPill(s).label.length).toBeGreaterThan(0);
      expect(PROMOTION_STATUS_LABEL[s].length).toBeGreaterThan(0);
    });
  });

  test('cada estado tiene un texto distinto y un tono entre los siete que ya existen', () => {
    const tones = ['pending', 'paid', 'active', 'transit', 'done', 'cancelled', 'neutral'];
    const pills = PROMOTION_STATUSES.map((s) => promotionPill(s));
    expect(new Set(pills.map((p) => p.label)).size).toBe(pills.length);
    expect(new Set(pills.map((p) => p.tone)).size).toBe(pills.length);
    pills.forEach((p) => expect(tones).toContain(p.tone));
  });

  test('el texto de la lista de estados coincide con el de la píldora', () => {
    PROMOTION_STATUSES.forEach((s) => expect(PROMOTION_STATUS_LABEL[s]).toBe(promotionPill(s).label));
  });

  test('es una función pura del valor del servidor: el mismo estado da el mismo resultado', () => {
    expect(promotionPill('active')).toEqual(promotionPill('active'));
  });
});

describe('PROMOTION_SCOPES y PROMOTION_SCOPE_LABEL', () => {
  test('son los tres alcances, cada uno con texto', () => {
    expect([...PROMOTION_SCOPES].sort()).toEqual(SCOPES);
    PROMOTION_SCOPES.forEach((s) => expect(PROMOTION_SCOPE_LABEL[s].length).toBeGreaterThan(0));
    expect(new Set(PROMOTION_SCOPES.map((s) => PROMOTION_SCOPE_LABEL[s])).size).toBe(PROMOTION_SCOPES.length);
  });
});

describe('discountLabel · formatea lo que manda el servidor, sin calcular', () => {
  test.each([
    [PERCENT_1, '1 %'],
    [PERCENT_15, '15 %'],
    [PERCENT_90, '90 %'],
  ])('percent_off %j → «%s»', (n, text) => {
    // El espacio puede ser normal, duro o fino; se normaliza antes de comparar.
    expect(discountLabel(promoSummary({ percent_off: n }) as never).replaceAll('\u00a0', ' ').replaceAll('\u202f', ' ')).toBe(text);
  });

  test.each([CENTS_200, CENTS_1250_50, 1])('monto fijo de %j céntimos → exactamente formatMoney(amount_off)', (amount) => {
    const money = { amount, currency: 'PEN' as const };
    expect(discountLabel(fixedPromo({ amount_off: money }) as never)).toBe(formatMoney(money));
  });

  test('un monto fijo no lleva «%» y un porcentaje no lleva «S/»', () => {
    expect(discountLabel(fixedPromo() as never)).not.toContain('%');
    expect(discountLabel(promoSummary() as never)).not.toContain('S/');
  });
});

describe('scopeLabel', () => {
  test('products → «N productos»', () => {
    expect(scopeLabel(promoSummary({ scope: 'products', product_count: THREE }) as never)).toBe('3 productos');
    expect(scopeLabel(promoSummary({ scope: 'products', product_count: PAGE_TWO }) as never)).toBe('2 productos');
  });

  test('products con un solo reloj: «1 producto» (o «1 productos»), nunca otra cosa', () => {
    expect(['1 producto', '1 productos']).toContain(scopeLabel(promoSummary({ scope: 'products', product_count: 1 }) as never));
  });

  test('category → «Categoría: <nombre>» con el nombre que manda el servidor', () => {
    expect(scopeLabel(fixedPromo() as never)).toBe('Categoría: Clásicos');
    const other = fixedPromo({ category: { id: 'x', slug: 'deportivos', name: 'Deportivos' } });
    expect(scopeLabel(other as never)).toBe('Categoría: Deportivos');
  });

  test('catalog → «Todo el catálogo» aunque product_count sea 0 (H-P2)', () => {
    expect(scopeLabel(promoSummary({ scope: 'catalog', product_count: 0, category: null }) as never)).toBe('Todo el catálogo');
  });

  test('category y catalog no inventan un recuento: no llevan dígitos ni «productos»', () => {
    const texts = [scopeLabel(fixedPromo() as never), scopeLabel(promoSummary({ scope: 'catalog', product_count: 0 }) as never)];
    texts.forEach((t) => {
      expect([...t].some((c) => c >= '0' && c <= '9')).toBe(false);
      expect(t).not.toContain('productos');
    });
  });

  test('el nombre de la categoría es texto: se devuelve tal cual (el escape lo hace la plantilla)', () => {
    const hostile = '<img src=x onerror=alert(1)>';
    expect(scopeLabel(fixedPromo({ category: { id: 'x', slug: 's', name: hostile } }) as never)).toBe(`Categoría: ${hostile}`);
  });
});

describe('parsePromotionQuery · lista cerrada de claves', () => {
  test('sin parámetros: ningún filtro', () => {
    const q = queryOf('');
    expect(q.status).toBeUndefined();
    expect(q.scope).toBeUndefined();
    expect(q.page ?? 1).toBe(1);
  });

  test.each(STATUSES)('status %s está en la lista blanca', (status) => {
    expect(queryOf({ status }).status).toBe(status);
  });

  test.each(SCOPES)('scope %s está en la lista blanca', (scope) => {
    expect(queryOf({ scope }).scope).toBe(scope);
  });

  test('conserva estado, alcance y página válidos juntos', () => {
    expect(queryOf({ status: 'expired', scope: 'category', page: String(PAGE_TWO) })).toMatchObject({ status: 'expired', scope: 'category', page: PAGE_TWO });
  });

  test.each(['otro', 'ACTIVE', 'active ', ' active', 'active,expired', 'active;drop', '', 'null', '__proto__', 'constructor', "' OR 1=1 --"])(
    'status %j se descarta',
    (status) => {
      expect(queryOf({ status }).status).toBeUndefined();
    },
  );

  test.each(['otro', 'CATALOG', 'catalog ', 'products,catalog', '', 'all', '__proto__'])('scope %j se descarta', (scope) => {
    expect(queryOf({ scope }).scope).toBeUndefined();
  });

  test('page 1 y page 1000 son los límites válidos', () => {
    expect(queryOf({ page: '1' }).page ?? 1).toBe(1);
    expect(queryOf({ page: String(PAGE_MAX) }).page).toBe(PAGE_MAX);
  });

  test.each(['0', String(OVER_MAX), '-1', '1.5', '1e2', 'abc', '', ' 2', '2 ', '٣', '99999999999999999999', 'NaN', '0x10'])('page %j se descarta', (page) => {
    const got = queryOf({ page }).page;
    expect(got === undefined || got === 1).toBe(true);
  });

  test('descarta claves ajenas: solo status, scope, page y page_size pueden salir', () => {
    const q = queryOf({ status: 'active', user_id: 'otro', q: 'x', sort: 'name', kind: 'percent', name: 'x', is_active: 'true', limit: '999', '__proto__': 'x' });
    expect(Object.keys(q).filter((k) => !['status', 'scope', 'page', 'page_size'].includes(k))).toEqual([]);
    expect(q.status).toBe('active');
  });

  test('page_size nunca excede 48 (límite del servidor), venga lo que venga en la URL', () => {
    const q = queryOf({ page_size: '5000' });
    expect(q.page_size === undefined || (q.page_size as number) <= FORTY_EIGHT).toBe(true);
    expect(q.page_size === undefined || (q.page_size as number) >= 1).toBe(true);
  });

  test('no lanza con valores repetidos: gana un valor válido o ninguno', () => {
    const repeated = new URLSearchParams('status=active&status=expired&scope=x&scope=catalog');
    expect(() => parsePromotionQuery(repeated)).not.toThrow();
  });
});

describe('promotionQueryString · estable y sin page=1', () => {
  test('vacía para un filtro vacío', () => {
    expect(promotionQueryString({})).toBe('');
  });

  test('omite page=1 y conserva page ≥ 2', () => {
    expect(promotionQueryString({ status: 'active', page: 1 })).toBe('status=active');
    expect(promotionQueryString({ page: PAGE_TWO })).toBe(`page=${PAGE_TWO}`);
    expect(promotionQueryString({ page: 1 })).toBe('');
  });

  test('cada clave aparece una sola vez y con su valor', () => {
    const out = new URLSearchParams(promotionQueryString({ status: 'expired', scope: 'category', page: PAGE_TWO }));
    expect(Object.fromEntries(out)).toEqual({ status: 'expired', scope: 'category', page: String(PAGE_TWO) });
    expect([...out.keys()]).toHaveLength(THREE);
  });

  test('estable: el orden en que se dan las claves no cambia el resultado', () => {
    const a = promotionQueryString({ status: 'active', scope: 'products', page: PAGE_TWO });
    const b = promotionQueryString({ page: PAGE_TWO, scope: 'products', status: 'active' });
    const c = promotionQueryString({ scope: 'products', page: PAGE_TWO, status: 'active' });
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  test('omite los valores indefinidos', () => {
    expect(promotionQueryString({ status: undefined, scope: 'catalog' })).toBe('scope=catalog');
  });

  test('ida y vuelta: parsePromotionQuery(promotionQueryString(q)) recupera q', () => {
    const q = { status: 'scheduled', scope: 'products', page: PAGE_TWO } as const;
    expect(queryOf(promotionQueryString(q))).toMatchObject(q);
    expect(queryOf(promotionQueryString({ status: 'active' }))).toMatchObject({ status: 'active' });
  });

  test('nunca emite claves ajenas aunque el objeto las traiga', () => {
    const out = promotionQueryString({ status: 'active', user_id: 'otro', q: 'x' } as never);
    expect([...new URLSearchParams(out).keys()]).toEqual(['status']);
  });
});
