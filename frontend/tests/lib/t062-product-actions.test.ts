import { describe, expect, test } from 'vitest';
import { parseProductAction } from '../../src/lib/purchase/product-actions';
import { uuidA } from '../helpers/purchase-api';

// T-062 · lib/purchase/product-actions.ts (STATUS ui «T-062»). `parseProductAction(data, fallback = '/relojes')` →
// `{ kind: 'cart-add' | 'wishlist-add' | 'wishlist-remove'; productId; back }` o `{ error: 'invalid' }`.
// Claves permitidas: `_action`, `product_id`, `volver`. `volver` pasa por safeNext: lo externo se ignora (RN-10, RT-C3).
const INVALID = { error: 'invalid' };
const KINDS = ['cart-add', 'wishlist-add', 'wishlist-remove'] as const;
const FICHA = '/relojes/tourbillon-aurora';
type Pair = [string, string | Blob];
const form = (pairs: Pair[]): FormData => {
  const data = new FormData();
  pairs.forEach(([k, v]) => data.append(k, v));
  return data;
};
const act = (action: string, id = uuidA, extra: Pair[] = []): FormData => form([['_action', action], ['product_id', id], ...extra]);
const dump = (data: FormData): string[] => [...data.entries()].map(([k, v]) => `${k}=${String(v)}`);
const backOf = (data: FormData, fallback?: string): string => {
  const out = fallback === undefined ? parseProductAction(data) : parseProductAction(data, fallback);
  if ('error' in out) throw new Error('se esperaba una acción válida');
  return out.back;
};

describe('acciones válidas', () => {
  test.each(KINDS)('%s con la firma de un solo argumento', (kind) => {
    expect(parseProductAction(act(kind, uuidA, [['volver', FICHA]]))).toEqual({ kind, productId: uuidA, back: FICHA });
  });

  test('el orden de los campos no importa', () => {
    const data = form([['volver', FICHA], ['product_id', uuidA], ['_action', 'wishlist-add']]);
    expect(parseProductAction(data)).toEqual({ kind: 'wishlist-add', productId: uuidA, back: FICHA });
  });

  test('un UUID en mayúsculas es un UUID', () => {
    expect(parseProductAction(act('cart-add', uuidA.toUpperCase()))).toMatchObject({ kind: 'cart-add' });
  });

  test('el resultado solo trae kind, productId y back', () => {
    expect(Object.keys(parseProductAction(act('cart-add'))).sort()).toEqual(['back', 'kind', 'productId']);
  });

  test('volver interno con consulta se conserva', () => {
    expect(backOf(act('wishlist-add', uuidA, [['volver', '/relojes?category=clasica&page=2']]))).toBe('/relojes?category=clasica&page=2');
  });
});

describe('volver', () => {
  const HOSTILE = [
    '//evil.example', '//evil.example/x', '///x', 'https://evil.example', 'http://evil.example/x', 'javascript:alert(1)', 'data:text/html,x',
    '/\\evil.example', '/a\\b', '/a\nb', '/a\rb', '/a\u0000b', '\\\\evil.example', 'evil.example', 'relojes', '', ' ',
  ];

  test.each(HOSTILE)('volver=%j se ignora: queda la misma ruta interna que sin volver', (hostile) => {
    const withHostile = backOf(act('wishlist-add', uuidA, [['volver', hostile]]));
    const without = backOf(act('wishlist-add'));
    expect(withHostile).toBe(without);
    expect(withHostile.startsWith('/')).toBe(true);
    expect(withHostile.startsWith('//')).toBe(false);
  });

  test('el segundo argumento es la ruta de reserva (la propia ficha) cuando volver falta o es hostil', () => {
    expect(backOf(act('cart-add'), FICHA)).toBe(FICHA);
    expect(backOf(act('cart-add', uuidA, [['volver', '//evil.example']]), FICHA)).toBe(FICHA);
    expect(backOf(act('cart-add', uuidA, [['volver', 'https://evil.example']]), FICHA)).toBe(FICHA);
  });

  test('un volver válido gana a la ruta de reserva', () => {
    expect(backOf(act('cart-add', uuidA, [['volver', '/relojes']]), FICHA)).toBe('/relojes');
  });

  test('volver repetido o con archivo invalida la acción', () => {
    expect(parseProductAction(act('cart-add', uuidA, [['volver', FICHA], ['volver', FICHA]]))).toEqual(INVALID);
    expect(parseProductAction(act('cart-add', uuidA, [['volver', new File(['x'], 'x.txt')]]))).toEqual(INVALID);
  });
});

describe('_action', () => {
  const BAD = [
    '', 'CART-ADD', 'Cart-Add', 'cart_add', 'cartadd', 'add', 'remove', 'to-cart', 'wishlist', 'wishlist_add', 'wishlist-', 'qty', 'select', 'delete',
    'cart-add;', ' ', '../x', 'constructor', '__proto__', 'toString',
  ];
  test.each(BAD)('_action=%j → invalid', (a) => {
    expect(parseProductAction(act(a))).toEqual(INVALID);
  });

  test('sin _action y formulario vacío', () => {
    expect(parseProductAction(form([['product_id', uuidA]]))).toEqual(INVALID);
    expect(parseProductAction(new FormData())).toEqual(INVALID);
  });

  test('_action repetida', () => {
    expect(parseProductAction(form([['_action', 'cart-add'], ['_action', 'wishlist-add'], ['product_id', uuidA]]))).toEqual(INVALID);
    expect(parseProductAction(form([['_action', 'cart-add'], ['_action', 'cart-add'], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('product_id', () => {
  const BAD = [
    '', ' ', 'abc', '123', 'null', 'undefined', '../x', `${uuidA}x`, `x${uuidA}`, `${uuidA}/x`, `${uuidA}?a=1`, `${uuidA}%0A`, uuidA.slice(0, -1),
    uuidA.replaceAll('-', ''), '<script>', "' OR 1=1 --", '%00', `${uuidA} ${uuidA}`, 'tourbillon-aurora',
  ];
  test.each(BAD)('product_id=%j → invalid (las tres acciones)', (id) => {
    KINDS.forEach((kind) => expect(parseProductAction(act(kind, id))).toEqual(INVALID));
  });

  test('falta product_id', () => {
    expect(parseProductAction(form([['_action', 'cart-add']]))).toEqual(INVALID);
  });

  test('product_id repetido', () => {
    expect(parseProductAction(act('cart-add', uuidA, [['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('lista cerrada: toda otra clave invalida la acción (RN-09, RN-10)', () => {
  const EXTRAS: [string, string][] = [
    ['user_id', uuidA], ['customer_id', uuidA], ['quantity', '1'], ['price', '1'], ['unit_price', '1'], ['total', '1'], ['role', 'admin'], ['_csrf', 'x'],
    ['next', '/x'], ['deseos', 'guardado'], ['agregado', uuidA], ['extra', 'x'], ['__proto__', 'x'], ['constructor', 'x'], ['', 'x'],
  ];
  test.each(EXTRAS)('clave extra %j', (k, v) => {
    KINDS.forEach((kind) => expect(parseProductAction(act(kind, uuidA, [[k, v]]))).toEqual(INVALID));
  });

  test('un archivo en un campo permitido → invalid', () => {
    const file = new File(['x'], 'x.txt', { type: 'text/plain' });
    expect(parseProductAction(form([['_action', 'cart-add'], ['product_id', file]]))).toEqual(INVALID);
    expect(parseProductAction(form([['_action', file], ['product_id', uuidA]]))).toEqual(INVALID);
  });
});

describe('pureza', () => {
  test('no modifica el formulario recibido', () => {
    const data = act('cart-add', uuidA, [['volver', '//evil.example']]);
    const before = dump(data);
    parseProductAction(data);
    expect(dump(data)).toEqual(before);
  });
});
