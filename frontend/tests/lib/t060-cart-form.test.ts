import { describe, expect, test } from 'vitest';
import { parseCartAction } from '../../src/lib/purchase/cart-form';
import { uuidA } from '../helpers/purchase-api';

// T-060 · lib/purchase/cart-form.ts (STATUS ui §11.7). `parseCartAction(data)` valida la lista cerrada de entrada (RT-C3):
//  qty → `_action`, `product_id`, `quantity` (entero 1…5) · select → `_action`, `product_id`, `selected` ('true' | 'false') · remove → `_action`, `product_id`.
// Cualquier otra clave, valor duplicado, archivo, UUID mal formado o acción desconocida → `{ error: 'invalid' }`.
const INVALID = { error: 'invalid' };
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const UUID_LENGTH = 36;
type Pair = [string, string | Blob];
const form = (pairs: Pair[]): FormData => {
  const data = new FormData();
  pairs.forEach(([k, v]) => data.append(k, v));
  return data;
};
const qty = (q: string, extra: Pair[] = []): FormData => form([['_action', 'qty'], ['product_id', uuidA], ['quantity', q], ...extra]);
const select = (s: string, extra: Pair[] = []): FormData => form([['_action', 'select'], ['product_id', uuidA], ['selected', s], ...extra]);
const remove = (extra: Pair[] = []): FormData => form([['_action', 'remove'], ['product_id', uuidA], ...extra]);

describe('acciones válidas', () => {
  test.each([['1', 1], ['2', TWO], ['3', THREE], ['4', FOUR], ['5', FIVE]] as const)('qty con quantity=%s', (raw, n) => {
    expect(parseCartAction(qty(raw))).toEqual({ kind: 'qty', productId: uuidA, quantity: n });
  });

  test('qty con ceros a la izquierda (05) se normaliza como intIn: 5', () => {
    expect(parseCartAction(qty('05'))).toEqual({ kind: 'qty', productId: uuidA, quantity: FIVE });
  });

  test.each([['true', true], ['false', false]] as const)('select con selected=%s', (raw, flag) => {
    expect(parseCartAction(select(raw))).toEqual({ kind: 'select', productId: uuidA, selected: flag });
  });

  test('remove', () => {
    expect(parseCartAction(remove())).toEqual({ kind: 'remove', productId: uuidA });
  });

  test('el orden de los campos no importa y los valores se recortan', () => {
    const data = form([['quantity', ' 3 '], ['product_id', ` ${uuidA} `], ['_action', 'qty']]);
    expect(parseCartAction(data)).toEqual({ kind: 'qty', productId: uuidA, quantity: THREE });
  });

  test('un UUID en mayúsculas es un UUID', () => {
    const out = parseCartAction(form([['_action', 'remove'], ['product_id', uuidA.toUpperCase()]]));
    expect(out).toMatchObject({ kind: 'remove' });
  });

  test('la acción devuelta no arrastra campos de más', () => {
    expect(Object.keys(parseCartAction(qty('2'))).sort()).toEqual(['kind', 'productId', 'quantity']);
    expect(Object.keys(parseCartAction(select('true'))).sort()).toEqual(['kind', 'productId', 'selected']);
    expect(Object.keys(parseCartAction(remove())).sort()).toEqual(['kind', 'productId']);
  });
});

describe('cantidad fuera de 1…5 o mal escrita', () => {
  test.each(['0', '6', '9', '10', '99', '-1', '+1', '1.5', '1,5', '1e1', '0x2', '', ' ', 'dos', 'NaN', 'Infinity', '٣', '２', '12345', '3 4', '3;DROP'])('quantity=%j → invalid', (raw) => {
    expect(parseCartAction(qty(raw))).toEqual(INVALID);
  });

  test('qty sin quantity', () => {
    expect(parseCartAction(form([['_action', 'qty'], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('selected solo acepta true o false', () => {
  test.each(['', 'TRUE', 'False', '1', '0', 'yes', 'on', 'sí', 'null', 'true ;', 'truee'])('selected=%j → invalid', (raw) => {
    expect(parseCartAction(select(raw))).toEqual(INVALID);
  });

  test('select sin selected', () => {
    expect(parseCartAction(form([['_action', 'select'], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('product_id', () => {
  const HOSTILE = [
    '', ' ', 'abc', '123', 'null', 'undefined', '../x', '..%2fx', `${uuidA}x`, `x${uuidA}`, `${uuidA}/x`, `${uuidA}?a=1`, `${uuidA}%0A`,
    uuidA.slice(0, -1), uuidA.replaceAll('-', ''), '<script>', "' OR 1=1 --", '%00', '0'.repeat(UUID_LENGTH), `${uuidA} ${uuidA}`,
  ];
  test.each(HOSTILE)('product_id=%j → invalid en las tres acciones', (id) => {
    expect(parseCartAction(form([['_action', 'qty'], ['product_id', id], ['quantity', '2']]))).toEqual(INVALID);
    expect(parseCartAction(form([['_action', 'select'], ['product_id', id], ['selected', 'true']]))).toEqual(INVALID);
    expect(parseCartAction(form([['_action', 'remove'], ['product_id', id]]))).toEqual(INVALID);
  });

  test('falta product_id', () => {
    expect(parseCartAction(form([['_action', 'remove']]))).toEqual(INVALID);
  });
});

describe('_action', () => {
  test.each(['', 'QTY', 'Qty', 'quantity', 'update', 'delete', 'add', 'checkout', 'to-cart', 'select ;', 'remove;', '../remove', 'constructor', '__proto__', 'toString'])('_action=%j → invalid', (action) => {
    expect(parseCartAction(form([['_action', action], ['product_id', uuidA], ['quantity', '2'], ['selected', 'true']]))).toEqual(INVALID);
  });

  test('sin _action', () => {
    expect(parseCartAction(form([['product_id', uuidA], ['quantity', '2']]))).toEqual(INVALID);
  });

  test('formulario vacío', () => {
    expect(parseCartAction(new FormData())).toEqual(INVALID);
  });

  test('_action repetida: no se elige una', () => {
    const data = form([['_action', 'remove'], ['_action', 'qty'], ['product_id', uuidA], ['quantity', '2']]);
    expect(parseCartAction(data)).toEqual(INVALID);
  });
});

describe('lista cerrada: toda otra clave invalida la acción (RN-09, RN-10)', () => {
  const EXTRAS: [string, string][] = [
    ['user_id', uuidA], ['customer_id', uuidA], ['cart_id', uuidA], ['price', '1'], ['unit_price', '1'], ['subtotal', '1'], ['total', '1'],
    ['amount', '1'], ['discount', '5'], ['role', 'admin'], ['_csrf', 'x'], ['extra', 'x'], ['next', '/x'], ['volver', '/x'], ['__proto__', 'x'], ['constructor', 'x'], ['', 'x'],
  ];
  test.each(EXTRAS)('clave extra %j en qty', (k, v) => {
    expect(parseCartAction(qty('2', [[k, v]]))).toEqual(INVALID);
  });
  test.each(EXTRAS)('clave extra %j en select', (k, v) => {
    expect(parseCartAction(select('true', [[k, v]]))).toEqual(INVALID);
  });
  test.each(EXTRAS)('clave extra %j en remove', (k, v) => {
    expect(parseCartAction(remove([[k, v]]))).toEqual(INVALID);
  });

  test('los campos de otra acción son extra: quantity en select y en remove, selected en qty y en remove', () => {
    expect(parseCartAction(select('true', [['quantity', '2']]))).toEqual(INVALID);
    expect(parseCartAction(remove([['quantity', '2']]))).toEqual(INVALID);
    expect(parseCartAction(remove([['selected', 'true']]))).toEqual(INVALID);
    expect(parseCartAction(qty('2', [['selected', 'true']]))).toEqual(INVALID);
  });

  test('clave permitida repetida (dos quantity, dos product_id) → invalid', () => {
    expect(parseCartAction(qty('2', [['quantity', '3']]))).toEqual(INVALID);
    expect(parseCartAction(remove([['product_id', uuidA]]))).toEqual(INVALID);
  });

  test('un archivo en cualquier campo permitido → invalid', () => {
    const file = new File(['x'], 'x.txt', { type: 'text/plain' });
    expect(parseCartAction(form([['_action', 'remove'], ['product_id', file]]))).toEqual(INVALID);
    expect(parseCartAction(form([['_action', 'qty'], ['product_id', uuidA], ['quantity', file]]))).toEqual(INVALID);
    expect(parseCartAction(form([['_action', file], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('pureza', () => {
  const dump = (data: FormData): string[] => [...data.entries()].map(([k, v]) => `${k}=${String(v)}`);

  test('no modifica el formulario recibido', () => {
    const data = qty('3');
    const before = dump(data);
    parseCartAction(data);
    expect(dump(data)).toEqual(before);
  });

  test('el mismo formulario da el mismo resultado dos veces', () => {
    const data = select('false');
    expect(parseCartAction(data)).toEqual(parseCartAction(data));
  });
});
