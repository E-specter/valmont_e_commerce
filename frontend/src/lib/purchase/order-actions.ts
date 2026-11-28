// Acciones del detalle de pedido del cliente (T-087). Puro.
const ACTIONS = ['cancel', 'rebuy'] as const;
const MAX_UNITS = 5; // tope por línea del carrito (T-061)

/** Solo `_action` ∈ cancel|rebuy y ninguna otra clave. */
export function parseOrderAction(data: FormData): { kind: 'cancel' | 'rebuy' } | { error: 'invalid' } {
  const keys = [...data.keys()];
  const action = data.get('_action');
  const known = ACTIONS.find((a) => a === action);
  return known && keys.length === 1 && data.getAll('_action').length === 1 ? { kind: known } : { error: 'invalid' };
}

export function rebuyQuantity(q: number): number {
  return Math.min(q, MAX_UNITS);
}
