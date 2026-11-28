// Acciones de la lista de deseos desde el formulario (RT-C3). Puro.
import { pickFields } from './form';
import { isId } from './cart-form';

export function parseWishlistAction(
  data: FormData,
): { kind: 'remove' | 'to-cart'; productId: string } | { error: 'invalid' } {
  const { values, extra } = pickFields(data, ['_action', 'product_id']);
  const kind = values._action;
  if (extra.length > 0 || (kind !== 'remove' && kind !== 'to-cart') || !isId(values.product_id)) {
    return { error: 'invalid' };
  }
  return { kind, productId: values.product_id };
}
