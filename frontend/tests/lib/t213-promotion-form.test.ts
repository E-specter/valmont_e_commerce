import { describe, expect, test } from 'vitest';
import * as promotions from '../../src/lib/admin/promotions';
import { parsePromotionForm, promotionFieldErrors } from '../../src/lib/admin/promotions';
import { ApiError } from '../../src/lib/api/http';
import { CATEGORY_ID, PRODUCT_A, PRODUCT_B, promoForm, toForm, uuids } from '../helpers/t213';

// T-213 · parsePromotionForm y promotionFieldErrors (STATUS ui «T-213»; promotions SPEC §4 R1, R2, R4, R14; VIEWS H-P4).
// parsePromotionForm es AYUDA DE FORMATO: arma el conjunto coherente; el servidor valida el resto (R1, R2, R4).
// SUPUESTO (el paquete no nombra los controles): los nombres del formulario son los de `PromotionInput`:
//   name, kind, percent_off, amount_off (soles en texto), scope, product_ids (repetido), category_id, starts_at, ends_at (datetime-local).
const MIN_PERCENT = 1;
const MAX_PERCENT = 90;
const PERCENT_15 = 15;
const CENTS_200 = 20000;
const CENTS_1250_50 = 125050;
const CENTS_10 = 10;
const CENTS_7 = 7;
const CENTS_1999 = 1999;
const CENTS_99900 = 99900;
const PERCENT_50 = 50;
const TWO_IDS = 2;
const MAX_IDS = 100;
const OVER_IDS = 101;
const INPUT_KEYS = ['amount_off', 'category_id', 'ends_at', 'kind', 'name', 'percent_off', 'product_ids', 'scope', 'starts_at'];
const FIELDS = ['name', 'percent_off', 'amount_off', 'product_ids', 'category_id', 'starts_at', 'ends_at'] as const;
const STARTS = '2026-12-01T05:00:00Z';
const ENDS = '2027-01-01T04:59:00Z';
const ENGLISH = 'Input should be a valid integer, unable to parse string as an integer';
const HTTP_INVALID = 422;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;

type Parsed = ReturnType<typeof parsePromotionForm>;
const ok = (r: Parsed) => {
  if (!r.ok) throw new Error(`parsePromotionForm rechazó un formulario válido: ${JSON.stringify(r.errors)}`);
  return r.input;
};
const fail = (r: Parsed) => {
  if (r.ok) throw new Error(`parsePromotionForm aceptó un formulario no válido: ${JSON.stringify(r.input)}`);
  return r.errors;
};

describe('parsePromotionForm · los seis cruces tipo × alcance construyen el conjunto coherente', () => {
  const expectedBase = { name: 'Temporada de otoño', starts_at: STARTS, ends_at: ENDS };

  test('percent × products', () => {
    expect(ok(parsePromotionForm(promoForm('percent', 'products')))).toEqual({
      ...expectedBase,
      kind: 'percent',
      percent_off: PERCENT_15,
      amount_off: null,
      scope: 'products',
      product_ids: [PRODUCT_A, PRODUCT_B],
      category_id: null,
    });
  });

  test('percent × category', () => {
    expect(ok(parsePromotionForm(promoForm('percent', 'category')))).toEqual({
      ...expectedBase,
      kind: 'percent',
      percent_off: PERCENT_15,
      amount_off: null,
      scope: 'category',
      product_ids: null,
      category_id: CATEGORY_ID,
    });
  });

  test('percent × catalog', () => {
    expect(ok(parsePromotionForm(promoForm('percent', 'catalog')))).toEqual({
      ...expectedBase,
      kind: 'percent',
      percent_off: PERCENT_15,
      amount_off: null,
      scope: 'catalog',
      product_ids: null,
      category_id: null,
    });
  });

  test('fixed_amount × products', () => {
    expect(ok(parsePromotionForm(promoForm('fixed_amount', 'products')))).toEqual({
      ...expectedBase,
      kind: 'fixed_amount',
      percent_off: null,
      amount_off: { amount: CENTS_200, currency: 'PEN' },
      scope: 'products',
      product_ids: [PRODUCT_A, PRODUCT_B],
      category_id: null,
    });
  });

  test('fixed_amount × category', () => {
    expect(ok(parsePromotionForm(promoForm('fixed_amount', 'category')))).toEqual({
      ...expectedBase,
      kind: 'fixed_amount',
      percent_off: null,
      amount_off: { amount: CENTS_200, currency: 'PEN' },
      scope: 'category',
      product_ids: null,
      category_id: CATEGORY_ID,
    });
  });

  test('fixed_amount × catalog', () => {
    expect(ok(parsePromotionForm(promoForm('fixed_amount', 'catalog')))).toEqual({
      ...expectedBase,
      kind: 'fixed_amount',
      percent_off: null,
      amount_off: { amount: CENTS_200, currency: 'PEN' },
      scope: 'catalog',
      product_ids: null,
      category_id: null,
    });
  });

  test.each([
    ['percent', 'products'],
    ['percent', 'category'],
    ['percent', 'catalog'],
    ['fixed_amount', 'products'],
    ['fixed_amount', 'category'],
    ['fixed_amount', 'catalog'],
  ] as const)('%s × %s: siempre las nueve claves, con `null` explícito en lo que sobra (H-P4), nunca `undefined`', (kind, scope) => {
    const input = ok(parsePromotionForm(promoForm(kind, scope)));
    expect(Object.keys(input).sort()).toEqual(INPUT_KEYS);
    Object.values(input).forEach((v) => expect(v).not.toBeUndefined());
    expect(JSON.parse(JSON.stringify(input))).toEqual(input);
  });

  test('lo que sobra se ignora aunque el formulario lo traiga escrito (controles ocultos del otro tipo o alcance)', () => {
    const noisy = {
      percent_off: String(PERCENT_50),
      amount_off: '999',
      product_ids: [PRODUCT_A],
      category_id: CATEGORY_ID,
    };
    const asPercentCatalog = ok(parsePromotionForm(promoForm('percent', 'catalog', noisy)));
    expect(asPercentCatalog).toMatchObject({ percent_off: PERCENT_50, amount_off: null, product_ids: null, category_id: null });
    const asFixedProducts = ok(parsePromotionForm(promoForm('fixed_amount', 'products', noisy)));
    expect(asFixedProducts).toMatchObject({ percent_off: null, amount_off: { amount: CENTS_99900, currency: 'PEN' }, product_ids: [PRODUCT_A], category_id: null });
    const asPercentCategory = ok(parsePromotionForm(promoForm('percent', 'category', noisy)));
    expect(asPercentCategory).toMatchObject({ product_ids: null, category_id: CATEGORY_ID });
  });

  test('un valor basura en el control que sobra no produce error (el del otro tipo no se valida)', () => {
    expect(parsePromotionForm(promoForm('percent', 'catalog', { amount_off: 'abc', category_id: '', product_ids: [''] })).ok).toBe(true);
    expect(parsePromotionForm(promoForm('fixed_amount', 'catalog', { percent_off: '999' })).ok).toBe(true);
  });

  test('no copia campos ajenos al formulario (RN-10, RN-09)', () => {
    const extra = promoForm('percent', 'catalog', { status: 'active', is_active: 'true', id: 'x', user_id: 'otro', price: '1', discount_amount: '1', role: 'admin' });
    const input = ok(parsePromotionForm(extra));
    expect(Object.keys(input).sort()).toEqual(INPUT_KEYS);
  });

  test('el nombre es texto: no se escapa ni se interpreta', () => {
    const hostile = '<script>window.__pwned=1</script>';
    expect(ok(parsePromotionForm(promoForm('percent', 'catalog', { name: hostile }))).name).toBe(hostile);
  });

  test('es pura: no modifica el FormData y repetirla da lo mismo', () => {
    const fd = promoForm('fixed_amount', 'products');
    const before = [...fd.entries()];
    const a = parsePromotionForm(fd);
    const b = parsePromotionForm(fd);
    expect(a).toEqual(b);
    expect([...fd.entries()]).toEqual(before);
  });
});

describe('parsePromotionForm · porcentaje (1 a 90, entero)', () => {
  test.each([
    ['1', MIN_PERCENT],
    ['15', PERCENT_15],
    ['90', MAX_PERCENT],
  ])('percent_off %j es válido y viaja como número entero %j', (text, value) => {
    const input = ok(parsePromotionForm(promoForm('percent', 'catalog', { percent_off: text })));
    expect(input.percent_off).toBe(value);
    expect(typeof input.percent_off).toBe('number');
  });

  test.each(['0', '91', '100', '-1', '', ' ', '15.5', '1e1', 'abc', '15%', '١٥', '0x10', 'NaN', 'Infinity', '9007199254740993'])(
    'percent_off %j → error en percent_off',
    (text) => {
      const errors = fail(parsePromotionForm(promoForm('percent', 'catalog', { percent_off: text })));
      expect(Object.keys(errors)).toEqual(['percent_off']);
      expect(errors.percent_off).toBeTruthy();
    },
  );

  test('sin el control de porcentaje → error en percent_off', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'catalog', { percent_off: undefined }))))).toEqual(['percent_off']);
  });
});

describe('parsePromotionForm · monto fijo (soles → céntimos con parseSoles)', () => {
  test.each([
    ['200', CENTS_200],
    ['1250.50', CENTS_1250_50],
    ['1250.5', CENTS_1250_50],
    ['0.01', 1],
    ['0.10', CENTS_10],
  ])('amount_off %j → %j céntimos, entero y en PEN', (text, cents) => {
    const input = ok(parsePromotionForm(promoForm('fixed_amount', 'catalog', { amount_off: text })));
    expect(input.amount_off).toEqual({ amount: cents, currency: 'PEN' });
    expect(Number.isInteger(input.amount_off?.amount)).toBe(true);
  });

  test.each(['', '0', '0.00', '-5', '1,250', '1250,50', '12.505', 'abc', '1e3', ' ', '$20', 'S/ 200', '１２'])('amount_off %j → error en amount_off', (text) => {
    const errors = fail(parsePromotionForm(promoForm('fixed_amount', 'catalog', { amount_off: text })));
    expect(Object.keys(errors)).toEqual(['amount_off']);
  });

  test('sin el control del monto → error en amount_off', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('fixed_amount', 'catalog', { amount_off: undefined }))))).toEqual(['amount_off']);
  });

  test('1250.50 nunca pasa por coma flotante: 19.99 y 0.07 dan céntimos exactos', () => {
    expect(ok(parsePromotionForm(promoForm('fixed_amount', 'catalog', { amount_off: '19.99' }))).amount_off?.amount).toBe(CENTS_1999);
    expect(ok(parsePromotionForm(promoForm('fixed_amount', 'catalog', { amount_off: '0.07' }))).amount_off?.amount).toBe(CENTS_7);
  });
});

describe('parsePromotionForm · alcance', () => {
  test('products: de 1 a 100 relojes distintos', () => {
    [1, TWO_IDS, MAX_IDS].forEach((n) => {
      const ids = uuids(n);
      expect(ok(parsePromotionForm(promoForm('percent', 'products', { product_ids: ids }))).product_ids).toEqual(ids);
    });
  });

  test('products: el orden elegido se conserva', () => {
    const ids = [PRODUCT_B, PRODUCT_A];
    expect(ok(parsePromotionForm(promoForm('percent', 'products', { product_ids: ids }))).product_ids).toEqual(ids);
  });

  test('products: ningún reloj (0) → error en product_ids', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'products', { product_ids: undefined }))))).toEqual(['product_ids']);
  });

  test('products: 101 relojes → error en product_ids', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'products', { product_ids: uuids(OVER_IDS) }))))).toEqual(['product_ids']);
  });

  test('products: un id repetido → error en product_ids (R4: distintos)', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'products', { product_ids: [PRODUCT_A, PRODUCT_B, PRODUCT_A] }))))).toEqual(['product_ids']);
  });

  test('products: ids vacíos no cuentan como relojes', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'products', { product_ids: [''] }))))).toEqual(['product_ids']);
  });

  test('category: sin categoría → error en category_id', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'category', { category_id: '' }))))).toEqual(['category_id']);
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'category', { category_id: undefined }))))).toEqual(['category_id']);
  });

  test('catalog: no necesita ni relojes ni categoría', () => {
    const input = ok(parsePromotionForm(promoForm('percent', 'catalog', { product_ids: undefined, category_id: undefined })));
    expect(input).toMatchObject({ scope: 'catalog', product_ids: null, category_id: null });
  });
});

describe('parsePromotionForm · nombre, fechas y valores que no existen', () => {
  test('nombre vacío → error en name', () => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'catalog', { name: '' }))))).toEqual(['name']);
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'catalog', { name: undefined }))))).toEqual(['name']);
  });

  test('las fechas se convierten de hora de Lima a UTC', () => {
    const input = ok(parsePromotionForm(promoForm('percent', 'catalog', { starts_at: '2026-12-01T00:00', ends_at: '2026-12-31T23:59' })));
    expect(input.starts_at).toBe(STARTS);
    expect(input.ends_at).toBe(ENDS);
  });

  test.each(['', '2026-02-30T10:00', '2026-12-01', 'mañana', '2026-12-01T25:00'])('starts_at %j → error en starts_at', (text) => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'catalog', { starts_at: text }))))).toEqual(['starts_at']);
  });

  test.each(['', '2026-02-30T10:00', '2026-12-31', 'luego', '2026-12-31T23:60'])('ends_at %j → error en ends_at', (text) => {
    expect(Object.keys(fail(parsePromotionForm(promoForm('percent', 'catalog', { ends_at: text }))))).toEqual(['ends_at']);
  });

  test('sin los controles de fecha → errores en ambos', () => {
    const errors = fail(parsePromotionForm(promoForm('percent', 'catalog', { starts_at: undefined, ends_at: undefined })));
    expect(Object.keys(errors).sort()).toEqual(['ends_at', 'starts_at']);
  });

  test('un tipo o un alcance desconocido, o ausente, no produce un conjunto', () => {
    expect(parsePromotionForm(promoForm('percent', 'catalog', { kind: 'bogo' })).ok).toBe(false);
    expect(parsePromotionForm(promoForm('percent', 'catalog', { kind: undefined })).ok).toBe(false);
    expect(parsePromotionForm(promoForm('percent', 'catalog', { scope: 'tienda' })).ok).toBe(false);
    expect(parsePromotionForm(promoForm('percent', 'catalog', { scope: undefined })).ok).toBe(false);
    expect(parsePromotionForm(new FormData()).ok).toBe(false);
  });

  test('un FormData vacío no lanza y marca los campos obligatorios', () => {
    const r = parsePromotionForm(toForm([]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors)).toEqual(expect.arrayContaining(['name', 'starts_at', 'ends_at']));
  });

  test('varios errores a la vez: uno por campo, como el 422 del diseño (bo/10c)', () => {
    const errors = fail(
      parsePromotionForm(promoForm('percent', 'products', { name: '', percent_off: '95', ends_at: 'x', product_ids: undefined })),
    );
    expect(Object.keys(errors).sort()).toEqual(['ends_at', 'name', 'percent_off', 'product_ids']);
    Object.values(errors).forEach((m) => {
      expect(typeof m).toBe('string');
      expect(m.length).toBeGreaterThan(0);
    });
  });

  test('los errores solo usan las siete claves del paquete', () => {
    const errors = fail(parsePromotionForm(promoForm('fixed_amount', 'category', { name: '', amount_off: '', category_id: '', starts_at: '', ends_at: '' })));
    expect(Object.keys(errors).filter((k) => !(FIELDS as readonly string[]).includes(k))).toEqual([]);
  });
});

describe('promotionFieldErrors · 422 por `loc`, nunca `msg`', () => {
  const e422 = (details: unknown, status = HTTP_INVALID) => new ApiError(status, 'validation_error', 'Error de validación.', details);
  const detail = (field: string, type = 'value_error') => ({ loc: ['body', field], type, msg: ENGLISH });

  test.each(FIELDS)('traduce el campo %s a un texto propio', (field) => {
    const out = promotionFieldErrors(e422([detail(field)]));
    expect(Object.keys(out)).toEqual([field]);
    expect(out[field]).toBeTruthy();
  });

  test('nunca expone `msg` del servidor ni el mensaje del error', () => {
    const e = e422(FIELDS.map((f) => detail(f)));
    const texts = Object.values(promotionFieldErrors(e)).join(' | ');
    expect(texts).not.toContain('Input should be');
    expect(texts).not.toContain('integer');
    expect(texts).not.toContain('Error de validación.');
  });

  test.each(['missing', 'string_too_short', 'string_too_long', 'int_parsing', 'greater_than_equal', 'less_than_equal', 'value_error', 'literal_error', 'otro_tipo'])(
    'el tipo %s da un texto, nunca el `msg`',
    (type) => {
      const out = promotionFieldErrors(e422([detail('percent_off', type)]));
      expect(out.percent_off).toBeTruthy();
      expect(out.percent_off).not.toContain(ENGLISH);
    },
  );

  test('varios campos a la vez, uno por campo', () => {
    const out = promotionFieldErrors(e422([detail('name', 'missing'), detail('percent_off'), detail('ends_at'), detail('product_ids')]));
    expect(Object.keys(out).sort()).toEqual(['ends_at', 'name', 'percent_off', 'product_ids']);
  });

  test('dos errores en el mismo campo dan una sola entrada', () => {
    const out = promotionFieldErrors(e422([detail('ends_at', 'missing'), detail('ends_at', 'value_error')]));
    expect(Object.keys(out)).toEqual(['ends_at']);
  });

  test('los campos que el formulario no pinta se descartan (no inventa claves)', () => {
    const out = promotionFieldErrors(e422([detail('user_id'), detail('status'), detail('__proto__'), detail('constructor'), detail('name')]));
    expect(Object.keys(out)).toEqual(['name']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });

  test.each([
    ['null', null],
    ['undefined', undefined],
    ['un objeto', { error: 'x' }],
    ['un texto', 'mal'],
    ['un número', 1],
    ['un arreglo vacío', []],
    ['elementos null', [null, undefined, 1, 'x']],
    ['sin loc', [{ type: 'missing', msg: ENGLISH }]],
    ['loc vacío', [{ loc: [], type: 'missing', msg: ENGLISH }]],
    ['loc que no es un arreglo', [{ loc: 'name', type: 'missing', msg: ENGLISH }]],
  ])('detalles %s → objeto vacío, sin lanzar', (_n, details) => {
    expect(promotionFieldErrors(e422(details))).toEqual({});
  });

  test.each([
    [HTTP_NOT_FOUND, 'not_found', null],
    [HTTP_CONFLICT, 'conflict', { reason: 'x' }],
    [0, 'network', null],
    [0, 'invalid_response', null],
  ])('un error %j (%s) sin campos no produce errores de campo', (status, code, details) => {
    expect(promotionFieldErrors(new ApiError(status, code, 'Mensaje.', details))).toEqual({});
  });
});

describe('textos MSG_PROMO_* de lib/admin/promotions.ts', () => {
  const messages = Object.entries(promotions).filter(([k]) => k.startsWith('MSG_PROMO_'));

  test('existen y son textos en español no vacíos', () => {
    expect(messages.length).toBeGreaterThan(0);
    messages.forEach(([k, v]) => {
      expect(typeof v, k).toBe('string');
      expect((v as string).trim().length, k).toBeGreaterThan(0);
      expect(v as string, k).not.toContain('Input should');
    });
  });
});
