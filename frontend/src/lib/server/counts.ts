import type { AstroGlobal } from 'astro';
import { getCart, type Cart } from '../api/cart';
import { getWishlist, type Wishlist } from '../api/wishlist';
import { apiFor } from './session';

export type HeaderCounts = { cart: number; wishlist: number };

const TIMEOUT_MS = 2000;

type Ctx = Pick<AstroGlobal, 'locals'>;
type Memo = { cart?: Promise<Cart | null>; wishlist?: Promise<Wishlist | null> };

// Una lectura por recurso y por petición: la clave es el `locals` de la petición.
const memo = new WeakMap<object, Memo>();

function slot(astro: Ctx): Memo {
  let m = memo.get(astro.locals);
  if (!m) memo.set(astro.locals, (m = {}));
  return m;
}

/** Ejecuta la lectura solo con sesión; cualquier fallo (red, tiempo, 401, forma inválida) → null, sin registrar nada. */
async function read<T>(astro: Ctx, fn: (t: ReturnType<typeof apiFor>) => Promise<T>): Promise<T | null> {
  if (!astro.locals.session) return null;
  try {
    return await fn(apiFor(astro.locals, { timeoutMs: TIMEOUT_MS }));
  } catch {
    return null;
  }
}

/** La lista de deseos de la petición, leída una sola vez (cabecera y página la comparten). */
export function wishlistOnce(astro: Ctx): Promise<Wishlist | null> {
  const m = slot(astro);
  return (m.wishlist ??= read(astro, getWishlist));
}

function cartOnce(astro: Ctx): Promise<Cart | null> {
  const m = slot(astro);
  return (m.cart ??= read(astro, getCart));
}

/** Siembra el memo con lo que la página ya leyó con éxito, para que la cabecera no repita la lectura. */
export function remember(astro: Ctx, data: { cart?: Cart; wishlist?: Wishlist }): void {
  const m = slot(astro);
  if (data.cart) m.cart = Promise.resolve(data.cart);
  if (data.wishlist) m.wishlist = Promise.resolve(data.wishlist);
}

/** Contadores de la cabecera: null sin sesión o si cualquiera de las dos lecturas falla. */
export async function headerCounts(astro: Ctx): Promise<HeaderCounts | null> {
  if (!astro.locals.session) return null;
  const [cart, wishlist] = await Promise.all([cartOnce(astro), wishlistOnce(astro)]);
  return cart && wishlist ? { cart: cart.item_count, wishlist: wishlist.item_count } : null;
}
