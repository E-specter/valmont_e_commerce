import { describe, expect, test } from 'vitest';
import * as inv from '../../src/lib/admin/inventory';
import {
  conflictMessage,
  inventoryFieldErrors,
  inventoryQueryString,
  MOVEMENT_INPUT_OPTIONS,
  MOVEMENT_KIND_LABEL,
  parseInventoryQuery,
  parseMovementForm,
  parseThreshold,
  shortId,
  signedDelta,
  STOCK_STATUS_LABEL,
  STOCK_STATUSES,
  stockPill,
} from '../../src/lib/admin/inventory';
import { ST } from '../helpers/t144';
import { apiError, detail, EM_DASH, MAX_INT, U_MINUS } from '../helpers/t211';

// T-211 · lib/admin/inventory.ts (inventory SPEC §4 R5, R6, R9; VIEWS §12.9). Funciones puras: son ayuda de formato,
// el servidor decide. Las formas de retorno de parse* siguen las de sus hermanas (order-query.ts, money.ts).
const MAX_Q = 100;
const OVER_Q = 101;
const PAGE_MAX = 1000;
const PAGE_TWO = 2;
const PAGE_FIVE = 5;
const MAX_NOTE = 500;
const OVER_NOTE = 501;
const FIVE = 5;
const THREE = 3;
const ID_LEN = 8;
const ID = '0c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5';
const STATUSES = ['in_stock', 'low_stock', 'out_of_stock', 'on_request'] as const;
const INPUT_KINDS = ['entrada', 'ajuste_inventario', 'merma', 'devolucion'] as const;
const MAX_PAGE_SIZE = 48; // máximo de page_size del OpenAPI
const FIXED_SIZE = 24;
const TYPICAL = 25; // un umbral típico
const MIN_MESSAGES = 7; // los textos que enumera el paquete T-211
const KINDS_WITH_NOTE = ['merma', 'ajuste_inventario'] as const;

type Loose = Record<string, unknown>;
const asObj = (x: unknown): Loose => (typeof x === 'object' && x !== null ? (x as Loose) : {});

// ---- parseInventoryQuery / inventoryQueryString -------------------------------------------------------------------
const sp = (init: string | Record<string, string>) => new URLSearchParams(init);
/** `{ query, invalid }` como parseOrderQuery; si devolviera la consulta plana también sirve. */
const parsed = (init: string | Record<string, string>): Loose => {
  const r = asObj(parseInventoryQuery(sp(init)));
  return asObj(r.query ?? r);
};
const ALLOWED_KEYS = ['page', 'page_size', 'q', 'status'];

describe('parseInventoryQuery · consulta válida', () => {
  test('sin parámetros: ni filtros ni página', () => {
    const q = parsed('');
    expect(Object.keys(q).filter((k) => !['page', 'page_size'].includes(k))).toEqual([]);
    expect(q.page ?? 1).toBe(1);
  });

  test.each(STATUSES)('status %s está en la lista blanca', (status) => {
    expect(parsed({ status }).status).toBe(status);
  });

  test('conserva estado, texto y página válidos', () => {
    expect(parsed({ status: 'low_stock', q: 'VAL-001', page: String(PAGE_TWO) })).toMatchObject({ status: 'low_stock', q: 'VAL-001', page: PAGE_TWO });
  });

  test('page 1 y page 1000 son los límites válidos', () => {
    expect(parsed({ page: '1' }).page ?? 1).toBe(1);
    expect(parsed({ page: String(PAGE_MAX) }).page).toBe(PAGE_MAX);
  });

  test('q de exactamente 100 caracteres se conserva entera', () => {
    expect(String(parsed({ q: 'a'.repeat(MAX_Q) }).q)).toHaveLength(MAX_Q);
  });
});

describe('parseInventoryQuery · descarta lo inválido sin lanzar', () => {
  test.each(['otro', 'LOW_STOCK', 'low_stock ', 'low_stock;drop', '', 'in_stock,low_stock', '__proto__', 'published'])('status %j se descarta', (status) => {
    expect(parsed({ status }).status).toBeUndefined();
  });

  test.each(['0', '-1', '1001', '99999', 'x', '1.5', '1e3', '', ' 2', '２', '+2'])('page %j queda fuera de 1…1000 y se descarta', (page) => {
    expect(parsed({ page }).page ?? 1).toBe(1);
  });

  test('q de más de 100 caracteres se recorta a 100', () => {
    const q = parsed({ q: 'b'.repeat(OVER_Q) }).q;
    expect(q).toBe('b'.repeat(MAX_Q));
  });

  test('claves ajenas no pasan: ni user_id, ni sort, ni on_hand, ni __proto__', () => {
    const q = parsed('user_id=u&sort=name&on_hand=0&evil=1&__proto__=x&status=in_stock&actor_id=a');
    expect(Object.keys(q).filter((k) => !ALLOWED_KEYS.includes(k))).toEqual([]);
    expect(q.status).toBe('in_stock');
  });

  test('page_size recibido no pasa de 48 (el máximo del servidor)', () => {
    const size = parsed({ page_size: '500' }).page_size;
    expect(size === undefined || Number(size) <= MAX_PAGE_SIZE).toBe(true);
  });

  test('una consulta enorme y hostil no lanza', () => {
    expect(() => parseInventoryQuery(sp(`q=${'%00'.repeat(MAX_Q)}&status=%3Cscript%3E&page=%00`))).not.toThrow();
  });
});

describe('inventoryQueryString', () => {
  const fn = (q: Loose) => inventoryQueryString(q as never);

  test('vacío → cadena vacía; page=1 se omite', () => {
    expect(fn({})).toBe('');
    expect(fn({ page: 1 })).toBe('');
    expect(fn({ status: 'low_stock', page: 1 })).toBe('status=low_stock');
  });

  test('incluye page solo desde la 2', () => {
    expect(new URLSearchParams(fn({ page: PAGE_TWO })).get('page')).toBe(String(PAGE_TWO));
  });

  test('es estable: el orden de las claves de entrada no cambia la salida', () => {
    const a = fn({ status: 'out_of_stock', q: 'au', page: PAGE_FIVE });
    const b = fn({ page: PAGE_FIVE, q: 'au', status: 'out_of_stock' });
    expect(a).toBe(b);
    expect(a).toBe(fn({ q: 'au', page: PAGE_FIVE, status: 'out_of_stock' }));
  });

  test('codifica el texto: & = # y espacios no crean parámetros', () => {
    const out = fn({ q: 'a&b=c#d e' });
    expect([...new URLSearchParams(out).keys()]).toEqual(['q']);
    expect(new URLSearchParams(out).get('q')).toBe('a&b=c#d e');
    expect(out).not.toContain('#');
  });

  test('omite valores vacíos y no emite page_size (es fijo, no es un filtro)', () => {
    expect(fn({ q: '', status: undefined, page_size: FIXED_SIZE })).toBe('');
  });

  test('la salida de parseInventoryQuery se puede reenviar: solo q, status y page', () => {
    const q = parsed({ status: 'on_request', q: 'x', page: String(PAGE_TWO), page_size: '12', user_id: 'u' });
    expect([...new URLSearchParams(fn(q)).keys()].sort()).toEqual(['page', 'q', 'status']);
  });

  test('ida y vuelta: parse(queryString(q)) devuelve el mismo filtro', () => {
    const out = fn({ status: 'low_stock', q: 'aurora', page: PAGE_FIVE });
    expect(parsed(out)).toMatchObject({ status: 'low_stock', q: 'aurora', page: PAGE_FIVE });
  });
});

// ---- parseMovementForm --------------------------------------------------------------------------------------------
const form = (fields: Record<string, string>): FormData => {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
  return fd;
};
const move = (fields: Record<string, string>): Loose => asObj(parseMovementForm(form(fields)));
const accepted = (r: Loose): boolean => r.ok === true;
const inputOf = (r: Loose): Loose => asObj(r.input ?? r.value ?? r.data);
const errorsOf = (r: Loose): Record<string, string> => asObj(r.errors) as Record<string, string>;
const NOTE = 'Recuento físico';

describe('parseMovementForm · cantidad (entero estricto /^\\d+$/, hasta 2 147 483 647)', () => {
  test.each(['entrada', 'merma', 'devolucion'] as const)('%s: 1 es el mínimo; 0 se rechaza', (kind) => {
    const note = kind === 'merma' ? NOTE : '';
    expect(accepted(move({ kind, quantity: '1', note }))).toBe(true);
    const zero = move({ kind, quantity: '0', note });
    expect(accepted(zero)).toBe(false);
    expect(errorsOf(zero).quantity).toEqual(expect.any(String));
  });

  test('ajuste_inventario: 0 es válido (cantidad contada)', () => {
    const r = move({ kind: 'ajuste_inventario', quantity: '0', note: NOTE });
    expect(accepted(r)).toBe(true);
    expect(inputOf(r)).toMatchObject({ kind: 'ajuste_inventario', quantity: 0 });
  });

  test.each(['', ' ', ' 5', '5 ', '1.5', '1,5', '-1', '+5', '1e3', '0x10', 'abc', '５', '٣', '5\n', '2147483648', '99999999999'])(
    'cantidad %j se rechaza con error en quantity',
    (quantity) => {
      const r = move({ kind: 'ajuste_inventario', quantity, note: NOTE });
      expect(accepted(r)).toBe(false);
      expect(errorsOf(r).quantity).toEqual(expect.any(String));
    },
  );

  test('2147483647 es el máximo válido y se entrega como número', () => {
    const r = move({ kind: 'entrada', quantity: String(MAX_INT) });
    expect(accepted(r)).toBe(true);
    expect(inputOf(r).quantity).toBe(MAX_INT);
  });

  test('sin el campo quantity se rechaza', () => {
    expect(accepted(move({ kind: 'entrada' }))).toBe(false);
  });
});

describe('parseMovementForm · tipo (kind)', () => {
  test.each(INPUT_KINDS)('%s es válido', (kind) => {
    const r = move({ kind, quantity: '2', note: NOTE });
    expect(accepted(r)).toBe(true);
    expect(inputOf(r).kind).toBe(kind);
  });

  test.each(['venta', 'Entrada', '', ' entrada', 'otro', '__proto__', 'merma,entrada'])('kind %j se rechaza con error en kind (nunca venta)', (kind) => {
    const r = move({ kind, quantity: '2', note: NOTE });
    expect(accepted(r)).toBe(false);
    expect(errorsOf(r).kind).toEqual(expect.any(String));
  });

  test('sin el campo kind se rechaza', () => {
    expect(accepted(move({ quantity: '2', note: NOTE }))).toBe(false);
  });
});

describe('parseMovementForm · nota', () => {
  test.each(KINDS_WITH_NOTE)('%s: la nota es obligatoria (ausente, vacía o solo espacios)', (kind) => {
    const absent = move({ kind, quantity: '2' });
    expect(accepted(absent)).toBe(false);
    expect(errorsOf(absent).note).toEqual(expect.any(String));
    ['', '   ', '\n\t '].forEach((note) => {
      const r = move({ kind, quantity: '2', note });
      expect(accepted(r), JSON.stringify(note)).toBe(false);
      expect(errorsOf(r).note).toEqual(expect.any(String));
    });
  });

  test.each(['entrada', 'devolucion'] as const)('%s: la nota es opcional; vacía o de espacios cuenta como ausente', (kind) => {
    ['', '   '].forEach((note) => {
      const r = move({ kind, quantity: '2', note });
      expect(accepted(r), JSON.stringify(note)).toBe(true);
      expect(inputOf(r).note ?? undefined).toBeUndefined();
    });
    expect(accepted(move({ kind, quantity: '2' }))).toBe(true);
  });

  test('la nota se recorta; 500 caracteres es el máximo válido', () => {
    expect(inputOf(move({ kind: 'merma', quantity: '1', note: `  ${NOTE}  \n` })).note).toBe(NOTE);
    const r = move({ kind: 'merma', quantity: '1', note: 'x'.repeat(MAX_NOTE) });
    expect(accepted(r)).toBe(true);
    expect(String(inputOf(r).note)).toHaveLength(MAX_NOTE);
  });

  test('501 caracteres: se rechaza con error en note o se recorta a 500, nunca pasa de 500', () => {
    const r = move({ kind: 'merma', quantity: '1', note: 'x'.repeat(OVER_NOTE) });
    if (accepted(r)) expect(String(inputOf(r).note).length).toBeLessThanOrEqual(MAX_NOTE);
    else expect(errorsOf(r).note).toEqual(expect.any(String));
  });

  test('una nota con relleno de espacios hasta pasar de 500 pero ≤ 500 recortada es válida', () => {
    const r = move({ kind: 'merma', quantity: '1', note: `${' '.repeat(THREE)}${'x'.repeat(MAX_NOTE)}${' '.repeat(THREE)}` });
    expect(accepted(r)).toBe(true);
    expect(String(inputOf(r).note)).toHaveLength(MAX_NOTE);
  });

  test('la nota se conserva como texto (sin interpretar HTML ni saltos de línea internos)', () => {
    const note = '<b>x</b>\nlínea 2';
    expect(inputOf(move({ kind: 'merma', quantity: '1', note })).note).toBe(note);
  });
});

describe('parseMovementForm · entrega solo lo permitido', () => {
  test('el resultado válido solo lleva kind, quantity y note: no hay user_id, actor_id ni campos ajenos', () => {
    const r = move({ kind: 'merma', quantity: '2', note: NOTE, user_id: 'u', actor_id: 'a', on_hand: '9', order_id: 'o', intent: 'x' });
    expect(accepted(r)).toBe(true);
    expect(Object.keys(inputOf(r)).sort()).toEqual(['kind', 'note', 'quantity']);
  });

  test('un resultado válido no lleva errores y uno inválido no lleva input', () => {
    const good = move({ kind: 'entrada', quantity: '1' });
    expect(accepted(good)).toBe(true);
    expect(good.errors).toBeUndefined();
    const bad = move({ kind: 'venta', quantity: '1' });
    expect(bad.input).toBeUndefined();
  });

  test('los errores son textos en español no vacíos, sin el texto del servidor', () => {
    const bad = errorsOf(move({ kind: 'merma', quantity: '0' }));
    Object.values(bad).forEach((m) => {
      expect(m.length).toBeGreaterThan(0);
      // Acepta «Escribe un entero…»; rechaza «Input should be…» y «must be».
      // https://regex101.com/?regex=should%7Cinvalid%7Cmust&testString=Input%20should%20be
      expect(m).not.toMatch(/should|invalid|must/i); // Acepta «Escribe un entero…»; rechaza «Input should be…»
    });
    expect(Object.keys(bad).sort()).toEqual(['note', 'quantity']);
  });

  test('un FormData vacío no lanza y se rechaza', () => {
    expect(accepted(move({}))).toBe(false);
  });
});

// ---- parseThreshold -----------------------------------------------------------------------------------------------
/** Acepta `{ ok: true, … }` o un número; rechaza `{ ok: false }`, null y undefined. */
const thresholdOk = (x: unknown): boolean => (typeof x === 'number' ? true : asObj(x).ok === true);
const thresholdValue = (x: unknown): unknown => (typeof x === 'number' ? x : Object.values(asObj(x)).find((v) => typeof v === 'number'));

describe('parseThreshold · enteros de 1 a 2 147 483 647', () => {
  test.each([
    ['1', 1],
    ['2', PAGE_TWO],
    ['25', TYPICAL],
    [String(MAX_INT), MAX_INT],
  ])('%j se acepta como %i', (text, value) => {
    const res = parseThreshold(text);
    expect(thresholdOk(res)).toBe(true);
    expect(thresholdValue(res)).toBe(value);
  });

  test.each([
    '',
    ' ',
    '0',
    '00',
    '-1',
    '+1',
    '1.5',
    '1,5',
    '1e3',
    '0x1',
    'abc',
    '5a',
    '５',
    '2147483648',
    '9999999999',
    '12345678901',
    '00000000001',
    '1'.repeat(MAX_Q),
    '1\n2',
  ])('%j se rechaza', (text) => {
    expect(thresholdOk(parseThreshold(text))).toBe(false);
  });
});

// ---- estados, etiquetas y formato ---------------------------------------------------------------------------------
describe('stockPill y etiquetas (VIEWS §12.9)', () => {
  test.each([
    ['in_stock', 'Disponible', 'paid'],
    ['low_stock', 'Stock bajo', 'active'],
    ['out_of_stock', 'Agotado', 'cancelled'],
    ['on_request', 'Bajo pedido', 'transit'],
  ] as const)('%s → %s (%s)', (status, label, tone) => {
    expect(stockPill(status)).toEqual({ label, tone });
    expect(STOCK_STATUS_LABEL[status]).toBe(label);
  });

  test('STOCK_STATUSES lista exactamente los 4 estados', () => {
    expect([...STOCK_STATUSES].sort()).toEqual([...STATUSES].sort());
  });

  test('los cuatro estados tienen texto y tono distintos entre sí (color + texto, no solo color)', () => {
    const pills = STATUSES.map((s) => stockPill(s));
    expect(new Set(pills.map((p) => p.label)).size).toBe(STATUSES.length);
    expect(new Set(pills.map((p) => p.tone)).size).toBe(STATUSES.length);
  });

  test('MOVEMENT_KIND_LABEL cubre los 5 tipos, `venta` incluido (solo lectura)', () => {
    expect(MOVEMENT_KIND_LABEL).toMatchObject({
      entrada: 'Entrada',
      ajuste_inventario: 'Ajuste de inventario',
      merma: 'Merma',
      devolucion: 'Devolución',
      venta: 'Venta',
    });
  });

  test('MOVEMENT_INPUT_OPTIONS: las 4 opciones del formulario, sin `venta`, cada una con etiqueta y ayuda', () => {
    expect(MOVEMENT_INPUT_OPTIONS.map((o) => o.value).sort()).toEqual([...INPUT_KINDS].sort());
    MOVEMENT_INPUT_OPTIONS.forEach((o) => {
      expect(o.label).toBe((MOVEMENT_KIND_LABEL as Record<string, string>)[o.value]);
      expect(o.hint.trim().length).toBeGreaterThan(0);
    });
    expect(MOVEMENT_INPUT_OPTIONS.map((o) => o.value as string)).not.toContain('venta');
  });
});

describe('signedDelta y shortId', () => {
  test('positivo lleva +; negativo, el signo menos tipográfico (U+2212), nunca el guion', () => {
    expect(signedDelta(FIVE - 1)).toBe('+4');
    expect(signedDelta(-PAGE_TWO)).toBe(`${U_MINUS}2`);
    expect(signedDelta(-PAGE_TWO)).not.toContain('-');
    expect(signedDelta(-1)).toBe(`${U_MINUS}1`);
    expect(signedDelta(1)).toBe('+1');
  });

  test('cero no lleva signo menos tipográfico ni guion', () => {
    const zero = signedDelta(0);
    expect(zero).toContain('0');
    expect([U_MINUS, '-'].filter((c) => zero.includes(c))).toEqual([]);
  });

  test('shortId: los 8 primeros caracteres; — si es null', () => {
    expect(shortId(ID)).toBe(ID.slice(0, ID_LEN));
    expect(shortId(ID)).toHaveLength(ID_LEN);
    expect(shortId(null)).toBe(EM_DASH);
  });

  test('shortId de un texto corto no inventa caracteres', () => {
    expect(shortId('abc')).toBe('abc');
  });
});

// ---- errores del servidor → textos ---------------------------------------------------------------------------------
const msgs = (): string[] =>
  Object.entries(inv)
    .filter(([k, v]) => k.startsWith('MSG_INV_') && typeof v === 'string')
    .map(([, v]) => v as string);
const valuesOf = (o: unknown): string[] => Object.values(asObj(o)).map(String);

describe('constantes MSG_INV_*', () => {
  test('hay al menos 7 (permiso, no disponible, nota, cantidad, sin cambio, reservado, insuficiente), todas distintas y no vacías', () => {
    const all = msgs();
    expect(all.length).toBeGreaterThanOrEqual(MIN_MESSAGES);
    all.forEach((m) => expect(m.trim().length).toBeGreaterThan(0));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('inventoryFieldErrors · 422 por loc', () => {
  test.each(['kind', 'quantity', 'note'])('validation_error con loc ["body", %s] → error en ese campo', (field) => {
    const out = inventoryFieldErrors(apiError(ST.INVALID, 'validation_error', [detail(field)]));
    expect(Object.keys(out)).toEqual([field]);
    expect(out[field as keyof typeof out]).toEqual(expect.any(String));
  });

  test('varios campos a la vez', () => {
    const out = inventoryFieldErrors(apiError(ST.INVALID, 'validation_error', [detail('quantity'), detail('note', 'string_too_short')]));
    expect(Object.keys(out).sort()).toEqual(['note', 'quantity']);
  });

  test('nunca expone el msg del servidor ni su message', () => {
    const out = inventoryFieldErrors(apiError(ST.INVALID, 'validation_error', [detail('quantity'), detail('note'), detail('kind')], 'Datos de entrada no válidos.'));
    const shown = valuesOf(out).join(' ');
    expect(shown).not.toContain('Input should');
    expect(shown).not.toContain('Datos de entrada no válidos');
  });

  test('un campo desconocido en loc (user_id, actor_id, ruta) no genera error', () => {
    const out = inventoryFieldErrors(apiError(ST.INVALID, 'validation_error', [detail('user_id'), detail('actor_id'), { loc: ['query', 'q'], type: 'x', msg: 'm' }]));
    expect(Object.keys(out).filter((k) => !['kind', 'quantity', 'note'].includes(k))).toEqual([]);
  });

  test('details nulo, vacío o con basura no lanza y no inventa errores', () => {
    [null, [], {}, 'x', [null], [{}], [{ loc: 'note' }], [{ loc: [] }]].forEach((details) => {
      expect(() => inventoryFieldErrors(apiError(ST.INVALID, 'validation_error', details))).not.toThrow();
      expect(Object.keys(inventoryFieldErrors(apiError(ST.INVALID, 'validation_error', details)))).toEqual([]);
    });
  });

  test('no_change (422) → texto propio «no hay nada que registrar», no el del servidor', () => {
    const out = inventoryFieldErrors(apiError(ST.INVALID, 'no_change', null, 'MENSAJE-CRUDO-DEL-SERVIDOR'));
    const shown = valuesOf(out).join(' ');
    expect(shown).toContain('no hay nada que registrar');
    expect(shown).not.toContain('MENSAJE-CRUDO');
    expect(msgs().some((m) => shown.includes(m))).toBe(true);
  });
});

describe('conflictMessage · 409', () => {
  const conflict = (code: string, details: unknown) => conflictMessage(apiError(ST.CONFLICT, code, details));

  test.each(['stock_reserved', 'insufficient_stock'])('%s → texto con details.on_hand y details.reserved', (code) => {
    const text = conflict(code, { on_hand: FIVE, reserved: THREE });
    expect(text).toEqual(expect.any(String));
    expect(String(text)).toContain(String(FIVE));
    expect(String(text)).toContain(String(THREE));
    expect(msgs().some((m) => String(text).includes(m.slice(0, ID_LEN)))).toBe(true);
  });

  test('los dos códigos dan textos distintos', () => {
    const a = conflict('stock_reserved', { on_hand: FIVE, reserved: THREE });
    const b = conflict('insufficient_stock', { on_hand: FIVE, reserved: THREE });
    expect(a).not.toBe(b);
  });

  test('cifra 0 se muestra (no se confunde con ausente)', () => {
    const text = String(conflict('insufficient_stock', { on_hand: 0, reserved: 0 }));
    expect(text).toContain('0');
    // Acepta «0 en almacén»; rechaza «undefined en almacén».
    // https://regex101.com/?regex=undefined%7Cnull%7CNaN&testString=0%20en%20almac%C3%A9n
    expect(text).not.toMatch(/undefined|null|NaN/);
  });

  test('details ausente o incompleto: devuelve texto sin undefined, null ni NaN', () => {
    [null, undefined, {}, { on_hand: FIVE }, { reserved: THREE }, 'x', []].forEach((details) => {
      const text = conflict('stock_reserved', details);
      expect(text).toEqual(expect.any(String));
      // Acepta «Hay 5 en almacén»; rechaza «undefined en almacén» y «[object Object]».
      // https://regex101.com/?regex=undefined%7Cnull%7CNaN%7C%5C%5Bobject&testString=Hay%205%20en%20almac%C3%A9n
      expect(String(text)).not.toMatch(/undefined|null|NaN|\[object/);
    });
  });

  test('cifras que no son números no se insertan como HTML ni como texto del servidor', () => {
    const text = String(conflict('stock_reserved', { on_hand: '<script>alert(1)</script>', reserved: 'MENSAJE-DEL-SERVIDOR' }));
    expect(text).not.toContain('<script>');
    expect(text).not.toContain('MENSAJE-DEL-SERVIDOR');
  });

  test('no usa el message del servidor', () => {
    const text = String(conflictMessage(apiError(ST.CONFLICT, 'stock_reserved', { on_hand: FIVE, reserved: THREE }, 'MENSAJE-CRUDO-DEL-SERVIDOR')));
    expect(text).not.toContain('MENSAJE-CRUDO');
  });

  test.each([
    [ST.CONFLICT, 'invalid_transition'],
    [ST.CONFLICT, 'otro'],
    [ST.INVALID, 'stock_reserved'],
    [ST.INVALID, 'no_change'],
    [ST.NOT_FOUND, 'not_found'],
    [ST.FORBIDDEN, 'forbidden'],
    [ST.UNAUTHORIZED, 'unauthenticated'],
    [ST.UNAVAILABLE, 'service_unavailable'],
    [ST.SERVER, 'internal_error'],
  ])('HTTP %i %s → null', (status, code) => {
    expect(conflictMessage(apiError(status, code, { on_hand: FIVE, reserved: THREE }))).toBeNull();
  });
});
