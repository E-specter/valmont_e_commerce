// Acciones del carrito desde el formulario (RT-C3). Puro: lista cerrada de claves por acción.
import { flashUuid, intIn, pickFields } from './form';

/** UUID sin importar nada de servidor (módulo puro). */
export const isId = (v: string): boolean => flashUuid(new URLSearchParams([['id', v]]), 'id') !== null;

export type CartAction =
  | { kind: 'qty'; productId: string; quantity: number }
  | { kind: 'select'; productId: string; selected: boolean }
  | { kind: 'remove'; productId: string };

const KEYS: Record<string, readonly string[]> = {
  qty: ['_action', 'product_id', 'quantity'],
  select: ['_action', 'product_id', 'selected'],
  remove: ['_action', 'product_id'],
};
const INVALID = { error: 'invalid' } as const;
const MAX_QTY = 5;

export function parseCartAction(data: FormData): CartAction | { error: 'invalid' } {
  const action = data.get('_action');
  if (typeof action !== 'string' || !Object.hasOwn(KEYS, action)) return INVALID;
  const { values, extra } = pickFields(data, KEYS[action]);
  if (extra.length > 0 || !isId(values.product_id)) return INVALID;
  const productId = values.product_id;
  if (action === 'remove') return { kind: 'remove', productId };
  if (action === 'select') {
    return values.selected === 'true' || values.selected === 'false'
      ? { kind: 'select', productId, selected: values.selected === 'true' }
      : INVALID;
  }
  const quantity = intIn(values.quantity, 1, MAX_QTY);
  return quantity === null ? INVALID : { kind: 'qty', productId, quantity };
}
