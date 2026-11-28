import { describe, expect, test } from 'vitest';
import { parseOrderAction, rebuyQuantity } from '../../src/lib/purchase/order-actions';

// T-087 · lib/purchase/order-actions.ts (puro): `parseOrderAction` solo admite `_action` ∈ cancel|rebuy y **ninguna otra clave** (RT-C3);
// `rebuyQuantity(q)` = min(q, 5), el tope por línea del carrito.
const INVALID = { error: 'invalid' };
const MAX_UNITS = 5;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const SIX = 6;
const HUNDRED = 100;
const HUGE = 1_000_000;

const form = (entries: [string, string | Blob][]): FormData => {
  const data = new FormData();
  entries.forEach(([k, v]) => data.append(k, v));
  return data;
};

describe('parseOrderAction · acciones válidas', () => {
  test('cancel → { kind: cancel }', () => {
    expect(parseOrderAction(form([['_action', 'cancel']]))).toEqual({ kind: 'cancel' });
  });

  test('rebuy → { kind: rebuy }', () => {
    expect(parseOrderAction(form([['_action', 'rebuy']]))).toEqual({ kind: 'rebuy' });
  });
});

describe('parseOrderAction · entradas inválidas', () => {
  const BAD_ACTIONS = ['', 'CANCEL', 'Cancel', 'transition', 'pay', 'confirm', 'delete', 'cancel;rebuy', 'cancel\n', '../cancel', '<script>', 'null', 'undefined', 'rebuy,cancel'];
  test.each(BAD_ACTIONS)('_action=%j → invalid', (v) => {
    expect(parseOrderAction(form([['_action', v]]))).toEqual(INVALID);
  });

  test('sin _action → invalid', () => {
    expect(parseOrderAction(form([]))).toEqual(INVALID);
  });

  test('_action como archivo → invalid (nunca pasa un File)', () => {
    expect(parseOrderAction(form([['_action', new File(['cancel'], 'cancel.txt')]]))).toEqual(INVALID);
  });

  const EXTRA_KEYS = ['order_id', 'user_id', 'customer_id', 'quantity', 'status', 'to', 'note', 'card_last4', 'volver', 'next', 'amount', 'total', 'id'];
  test.each(EXTRA_KEYS)('cancel con la clave extra %s → invalid, sin importar su valor', (key) => {
    expect(parseOrderAction(form([['_action', 'cancel'], [key, 'x']]))).toEqual(INVALID);
  });

  test('rebuy con una clave extra → invalid', () => {
    expect(parseOrderAction(form([['_action', 'rebuy'], ['product_id', 'x']]))).toEqual(INVALID);
  });

  test('una clave extra con archivo → invalid', () => {
    expect(parseOrderAction(form([['_action', 'cancel'], ['file', new File(['x'], 'x.txt')]]))).toEqual(INVALID);
  });

  test('_action repetido (igual o distinto) → invalid', () => {
    expect(parseOrderAction(form([['_action', 'cancel'], ['_action', 'cancel']]))).toEqual(INVALID);
    expect(parseOrderAction(form([['_action', 'cancel'], ['_action', 'rebuy']]))).toEqual(INVALID);
  });

  test('un nombre de clave que imita _action (con espacio o en mayúsculas) no cuenta', () => {
    expect(parseOrderAction(form([['_Action', 'cancel']]))).toEqual(INVALID);
    expect(parseOrderAction(form([[' _action', 'cancel']]))).toEqual(INVALID);
  });

  test('no se confunde con prototipos: __proto__ y constructor como clave', () => {
    expect(parseOrderAction(form([['_action', 'cancel'], ['__proto__', 'x']]))).toEqual(INVALID);
    expect(parseOrderAction(form([['constructor', 'cancel']]))).toEqual(INVALID);
  });
});

describe('rebuyQuantity', () => {
  test.each([[1, 1], [TWO, TWO], [THREE, THREE], [FOUR, FOUR], [MAX_UNITS, MAX_UNITS]])('%i → %i (sin tocar lo que ya cabe)', (q, expected) => {
    expect(rebuyQuantity(q)).toBe(expected);
  });

  test.each([SIX, HUNDRED, HUGE])('%i → tope de 5 unidades', (q) => {
    expect(rebuyQuantity(q)).toBe(MAX_UNITS);
  });

  test('el resultado nunca supera el tope para ninguna cantidad de 1 a 200', () => {
    Array.from({ length: HUNDRED * TWO }, (_, i) => i + 1).forEach((q) => {
      expect(rebuyQuantity(q)).toBeLessThanOrEqual(MAX_UNITS);
      expect(rebuyQuantity(q)).toBe(Math.min(q, MAX_UNITS));
    });
  });
});
