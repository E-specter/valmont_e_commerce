import { describe, expect, test } from 'vitest';
import { parseWishlistAction } from '../../src/lib/purchase/wishlist-form';
import { uuidA } from '../helpers/purchase-api';

// T-069 · lib/purchase/wishlist-form.ts (STATUS ui §11.7). `parseWishlistAction(data)` → `{ kind: 'remove' | 'to-cart'; productId }` o `{ error: 'invalid' }`.
// Claves permitidas: `_action` y `product_id`. Todo lo demás (otra clave, repetida, archivo, UUID mal formado, acción desconocida) → invalid.
const INVALID = { error: 'invalid' };
type Pair = [string, string | Blob];
const form = (pairs: Pair[]): FormData => {
  const data = new FormData();
  pairs.forEach(([k, v]) => data.append(k, v));
  return data;
};
const act = (action: string, id = uuidA, extra: Pair[] = []): FormData => form([['_action', action], ['product_id', id], ...extra]);
const dump = (data: FormData): string[] => [...data.entries()].map(([k, v]) => `${k}=${String(v)}`);

describe('acciones válidas', () => {
  test.each(['remove', 'to-cart'] as const)('%s', (kind) => {
    expect(parseWishlistAction(act(kind))).toEqual({ kind, productId: uuidA });
  });

  test('el orden de los campos no importa y se recortan los espacios', () => {
    const data = form([['product_id', ` ${uuidA} `], ['_action', ' to-cart ']]);
    expect(parseWishlistAction(data)).toEqual({ kind: 'to-cart', productId: uuidA });
  });

  test('un UUID en mayúsculas es un UUID', () => {
    expect(parseWishlistAction(act('remove', uuidA.toUpperCase()))).toMatchObject({ kind: 'remove' });
  });

  test('el resultado solo trae kind y productId', () => {
    expect(Object.keys(parseWishlistAction(act('remove'))).sort()).toEqual(['kind', 'productId']);
  });
});

describe('_action', () => {
  test.each(['', 'REMOVE', 'To-Cart', 'to_cart', 'tocart', 'add', 'move', 'delete', 'cart-add', 'wishlist-remove', 'qty', 'select', 'remove;', '../x', 'constructor', '__proto__'])('_action=%j → invalid', (a) => {
    expect(parseWishlistAction(act(a))).toEqual(INVALID);
  });

  test('sin _action y formulario vacío', () => {
    expect(parseWishlistAction(form([['product_id', uuidA]]))).toEqual(INVALID);
    expect(parseWishlistAction(new FormData())).toEqual(INVALID);
  });

  test('_action repetida', () => {
    expect(parseWishlistAction(form([['_action', 'remove'], ['_action', 'to-cart'], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('product_id', () => {
  const HOSTILE = [
    '', ' ', 'abc', '123', 'null', 'undefined', '../x', `${uuidA}x`, `x${uuidA}`, `${uuidA}/x`, `${uuidA}?a=1`, `${uuidA}%0A`,
    uuidA.slice(0, -1), uuidA.replaceAll('-', ''), '<script>', "' OR 1=1 --", '%00', `${uuidA} ${uuidA}`,
  ];
  test.each(HOSTILE)('product_id=%j → invalid (remove y to-cart)', (id) => {
    expect(parseWishlistAction(act('remove', id))).toEqual(INVALID);
    expect(parseWishlistAction(act('to-cart', id))).toEqual(INVALID);
  });

  test('falta product_id', () => {
    expect(parseWishlistAction(form([['_action', 'remove']]))).toEqual(INVALID);
  });

  test('product_id repetido', () => {
    expect(parseWishlistAction(act('remove', uuidA, [['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('lista cerrada: toda otra clave invalida la acción (RN-09, RN-10)', () => {
  const EXTRAS: [string, string][] = [
    ['user_id', uuidA], ['customer_id', uuidA], ['quantity', '1'], ['price', '1'], ['unit_price', '1'], ['total', '1'], ['role', 'admin'],
    ['_csrf', 'x'], ['next', '/x'], ['quitado', '1'], ['extra', 'x'], ['__proto__', 'x'], ['constructor', 'x'], ['', 'x'],
  ];
  test.each(EXTRAS)('clave extra %j en remove y to-cart', (k, v) => {
    expect(parseWishlistAction(act('remove', uuidA, [[k, v]]))).toEqual(INVALID);
    expect(parseWishlistAction(act('to-cart', uuidA, [[k, v]]))).toEqual(INVALID);
  });

  test('un archivo en un campo permitido → invalid', () => {
    const file = new File(['x'], 'x.txt', { type: 'text/plain' });
    expect(parseWishlistAction(form([['_action', 'remove'], ['product_id', file]]))).toEqual(INVALID);
    expect(parseWishlistAction(form([['_action', file], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('pureza', () => {
  test('no modifica el formulario recibido', () => {
    const data = act('to-cart');
    const before = dump(data);
    parseWishlistAction(data);
    expect(dump(data)).toEqual(before);
  });
});
