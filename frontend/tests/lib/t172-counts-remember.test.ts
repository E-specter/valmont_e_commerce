import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { headerCounts, remember, wishlistOnce } from '../../src/lib/server/counts';
import type { Cart } from '../../src/lib/api/cart';
import type { Wishlist } from '../../src/lib/api/wishlist';
import { cartBody, wishlistBody } from '../helpers/purchase-api';
import { SESSION, json } from '../helpers/t129';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-172 (N-15) · `remember(astro, { cart?, wishlist? })` siembra el memo por petición de lib/server/counts.ts: lo sembrado se reutiliza sin
// leer; lo no sembrado se lee como siempre; otra petición (otro `locals`) no ve nada. Sin red: `fetch` simulado.
const NONE = 0;
const ONE = 1;
const SERVER_ERROR = 500;
const NOT_FOUND = 404;
const SEEDED_CART = 11;
const SEEDED_WISH = 12;
const SERVER_CART = 3;
const SERVER_WISH = 5;

type Astro = { locals: { session: typeof SESSION | null } };
const withSession = (): Astro => ({ locals: { session: SESSION } });
const anonymous = (): Astro => ({ locals: { session: null } });
const asCtx = (a: Astro): Parameters<typeof remember>[0] => a as never;
const seededCart = (): Cart => cartBody({ item_count: SEEDED_CART }) as unknown as Cart;
const seededWishlist = (): Wishlist => wishlistBody({ item_count: SEEDED_WISH }) as unknown as Wishlist;

let seen: string[];
beforeEach(() => {
  seen = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      seen.push(url.replace('http://api.test:8000/api/v1', ''));
      if (url.endsWith('/cart')) return json(cartBody({ item_count: SERVER_CART }));
      if (url.endsWith('/wishlist')) return json(wishlistBody({ item_count: SERVER_WISH }));
      return json({}, NOT_FOUND);
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('remember', () => {
  test('con carrito y lista sembrados, la cabecera usa exactamente eso y NO llama a la API', async () => {
    const astro = withSession();
    remember(asCtx(astro), { cart: seededCart(), wishlist: seededWishlist() });
    expect(await headerCounts(asCtx(astro))).toEqual({ cart: SEEDED_CART, wishlist: SEEDED_WISH });
    expect(seen).toEqual([]);
  });

  test('solo el carrito sembrado → la cabecera lee únicamente la lista', async () => {
    const astro = withSession();
    remember(asCtx(astro), { cart: seededCart() });
    expect(await headerCounts(asCtx(astro))).toEqual({ cart: SEEDED_CART, wishlist: SERVER_WISH });
    expect(seen).toEqual(['/wishlist']);
  });

  test('solo la lista sembrada → la cabecera lee únicamente el carrito', async () => {
    const astro = withSession();
    remember(asCtx(astro), { wishlist: seededWishlist() });
    expect(await headerCounts(asCtx(astro))).toEqual({ cart: SERVER_CART, wishlist: SEEDED_WISH });
    expect(seen).toEqual(['/cart']);
  });

  test('sembrar nada ({}) no cambia nada: la cabecera lee las dos como siempre', async () => {
    const astro = withSession();
    remember(asCtx(astro), {});
    expect(await headerCounts(asCtx(astro))).toEqual({ cart: SERVER_CART, wishlist: SERVER_WISH });
    expect(seen.sort()).toEqual(['/cart', '/wishlist']);
  });

  test('`wishlistOnce` devuelve la lista sembrada sin leer', async () => {
    const astro = withSession();
    remember(asCtx(astro), { wishlist: seededWishlist() });
    expect((await wishlistOnce(asCtx(astro)))?.item_count).toBe(SEEDED_WISH);
    expect(seen).toEqual([]);
  });

  test('lo sembrado vive en su petición: otro `locals` lee del servidor', async () => {
    remember(asCtx(withSession()), { cart: seededCart(), wishlist: seededWishlist() });
    expect(await headerCounts(asCtx(withSession()))).toEqual({ cart: SERVER_CART, wishlist: SERVER_WISH });
    expect(seen.sort()).toEqual(['/cart', '/wishlist']);
  });

  test('dos peticiones sembradas con datos distintos no se mezclan', async () => {
    const a = withSession();
    const b = withSession();
    remember(asCtx(a), { cart: seededCart(), wishlist: seededWishlist() });
    remember(asCtx(b), { cart: { ...seededCart(), item_count: ONE }, wishlist: { ...seededWishlist(), item_count: ONE } });
    expect(await headerCounts(asCtx(a))).toEqual({ cart: SEEDED_CART, wishlist: SEEDED_WISH });
    expect(await headerCounts(asCtx(b))).toEqual({ cart: ONE, wishlist: ONE });
  });

  test('sin sesión la cabecera sigue siendo null y no llama a la API, aunque se haya sembrado', async () => {
    const astro = anonymous();
    remember(asCtx(astro), { cart: seededCart(), wishlist: seededWishlist() });
    expect(await headerCounts(asCtx(astro))).toBeNull();
    expect(seen).toHaveLength(NONE);
  });

  test('sembrar el carrito y leer una lista que falla → la cabecera da null (exige las dos), sin lanzar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: { code: 'internal', message: 'x', details: null } }, SERVER_ERROR)));
    const astro = withSession();
    remember(asCtx(astro), { cart: seededCart() });
    await expect(headerCounts(asCtx(astro))).resolves.toBeNull();
  });
});
