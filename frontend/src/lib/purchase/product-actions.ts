// Acciones de compra desde la ficha del reloj (RT-C3). Puro: lista cerrada de claves.
import { safeNext } from '../safe-next';
import { isId } from './cart-form';
import { pickFields } from './form';

export type ProductAction = {
  kind: 'cart-add' | 'wishlist-add' | 'wishlist-remove';
  productId: string;
  back: string;
};

const KINDS: readonly string[] = ['cart-add', 'wishlist-add', 'wishlist-remove'];

/** `fallback` es la propia ficha: se usa si `volver` falta o no es una ruta interna. */
export function parseProductAction(data: FormData, fallback = '/relojes'): ProductAction | { error: 'invalid' } {
  const { values, extra } = pickFields(data, ['_action', 'product_id', 'volver']);
  const kind = values._action;
  if (extra.length > 0 || !KINDS.includes(kind) || !isId(values.product_id)) return { error: 'invalid' };
  return {
    kind: kind as ProductAction['kind'],
    productId: values.product_id,
    back: safeNext(values.volver || null, fallback),
  };
}
