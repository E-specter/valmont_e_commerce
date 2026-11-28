import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CartPage from '../../src/pages/carrito/index.astro';
import WishlistPage from '../../src/pages/cuenta/lista-de-deseos.astro';
import { cartBody } from '../helpers/purchase-api';
import {
  ID_A, ST, cartItem, cartOf, control, flat, installStoreBackend, locationOf, renderRoute, supabaseMock, text, wishlistItem, wishlistOf,
  type Init, type Json, type Sb,
} from '../helpers/t060';
import { SLUG, installFicha, json, renderFicha, supabaseMock as fichaSupabase, wishlistOf as fichaWishlist, type FichaInit } from '../helpers/t062';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-172 (N-15) · con sesión, cada página hace UNA sola lectura de /cart y de /wishlist: la página siembra el memo por petición y la
// cabecera (T-154) lo reutiliza. Si la lectura de la página falla no se siembra nada y la cabecera lee por su cuenta (o queda sin contador).
// El contador de la cabecera es exactamente lo que leyó la página. Sin sesión, cero llamadas. Tras un POST (PRG) el GET siguiente no hereda nada.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const SEVEN = 7;
const NINE = 9;
const FIVE = 5;
const CART = '/carrito';
const WISH = '/cuenta/lista-de-deseos';
const LEAK_MSG = 'MSG-DEL-BACKEND-QX';
const LOGIN_CART = '/ingresar?next=%2Fcarrito';
const LOGIN_WISH = '/ingresar?next=%2Fcuenta%2Flista-de-deseos';
const FICHA_PATH = `/relojes/${SLUG}`;
const LOGIN_FICHA = `/ingresar?next=${encodeURIComponent(FICHA_PATH)}`;
// Un número dentro del nombre accesible: "Carrito, 7 relojes" → 7; "Carrito" (sin contador) → ninguno.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cd%2B&flags=
const DIGITS = /\d+/;

type Call = { method: string; url: string };
type Override = (c: Call) => Response | undefined;

let sb: Sb;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const apiErr = (status: number, code: string): Response => json({ error: { code, message: LEAK_MSG, details: null } }, status);
const isRead = (c: Call, path: string): boolean => c.method === 'GET' && c.url.endsWith(path);
const reads = (seen: string[], path: string): number => seen.filter((s) => s === `GET ${path}`).length;
/** El número que lleva el nombre accesible del acceso de la cabecera (0 si no hay contador). */
const headerN = (doc: Document, href: string): number => Number(DIGITS.exec(doc.querySelector(`header.site-header a[href="${href}"]`)?.getAttribute('aria-label') ?? '')?.[NONE] ?? NONE);
const counters = (doc: Document): number => doc.querySelectorAll('header.site-header .badge').length;

/** Cada lectura de `path` devuelve `item_count` distinto (start, start+1, …): si la cabecera repite la lectura, el número no coincide con el de la página. */
function drifting(path: string, base: Json, start: number): Override {
  let n = start - ONE;
  return (c) => (isRead(c, path) ? json({ ...base, item_count: ++n }) : undefined);
}
/** La primera lectura de `path` falla con `first`; las siguientes devuelven `then`. */
function failFirst(path: string, first: () => Response, then: Json): Override {
  let n = NONE;
  return (c) => {
    if (!isRead(c, path)) return undefined;
    return n++ === NONE ? first() : json(then);
  };
}
const on = (method: string, part: string, make: () => Response) => ({ override: (c: Call) => (c.method === method && c.url.includes(part) ? make() : undefined) });
/** Un solo override para dos recursos (el de `installStoreBackend` es único). */
const both = (...os: Override[]): Override => (c) => os.reduce<Response | undefined>((r, o) => r ?? o(c), undefined);

const line = (): Json => cartItem({ product_id: ID_A, quantity: TWO, max_quantity: FIVE });
const wished = (): Json => wishlistItem({ product_id: ID_A });
const cartGo = (init: Init = {}) => renderRoute(CartPage, CART, sb, init);
const wishGo = (init: Init = {}) => renderRoute(WishlistPage, WISH, sb, init);
const cartText = (doc: Document): string => flat(text(doc.querySelector('main')));

describe('/carrito · una sola lectura de /cart', () => {
  test('con sesión: GET /cart una vez (la de la página) y GET /wishlist una vez (la de la cabecera); nada más', async () => {
    const be = installStoreBackend({ cart: cartOf(line()) });
    const { res } = await cartGo();
    expect(res.status).toBe(ST.OK);
    expect(be.seen().sort()).toEqual(['GET /cart', 'GET /wishlist']);
  });

  test('la cabecera muestra exactamente lo que leyó la página, aunque una segunda lectura diera otro número', async () => {
    const be = installStoreBackend({ cart: cartOf(line()), override: drifting('/cart', cartOf(line()), SEVEN) });
    const { doc } = await cartGo();
    expect(cartText(doc)).toContain(`${SEVEN} relojes`);
    expect(headerN(doc, CART)).toBe(SEVEN);
    expect(reads(be.seen(), '/cart')).toBe(ONE);
  });

  test('carrito vacío: también una sola lectura y sin contador en la cabecera', async () => {
    const be = installStoreBackend();
    const { doc } = await cartGo();
    expect(reads(be.seen(), '/cart')).toBe(ONE);
    expect(headerN(doc, CART)).toBe(NONE);
  });

  test.each([
    ['5xx', () => apiErr(ST.UNAVAILABLE, 'internal')],
    ['invalid_response', () => json({ hola: 'mundo' })],
  ])('la lectura de la página falla (%s): error de siempre (503) y la cabecera lee por su cuenta (o queda sin contador), sin filtrar nada', async (_n, first) => {
    const then = cartBody({ item_count: NINE });
    const be = installStoreBackend({ cart: cartOf(line()), override: failFirst('/cart', first, then) });
    const { res, doc, html } = await cartGo();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(cartText(doc)).toContain('No pudimos cargar tu carrito');
    expect(control(doc, (n) => n.includes('Reintentar'))).toBeDefined();
    expect([NONE, NINE]).toContain(headerN(doc, CART));
    expect(reads(be.seen(), '/cart')).toBeLessThanOrEqual(TWO);
    expect(html).not.toContain(LEAK_MSG);
    expect(html).not.toContain('invalid_response');
  });

  test('si falla toda lectura del carrito: 503 y la cabecera sin contadores (ni los de la lista: la cabecera exige ambos)', async () => {
    const be = installStoreBackend({ override: (c) => (isRead(c, '/cart') ? apiErr(ST.UNAVAILABLE, 'internal') : undefined) });
    const { res, doc } = await cartGo();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(counters(doc)).toBe(NONE);
    expect(reads(be.seen(), '/cart')).toBeLessThanOrEqual(TWO);
  });

  test('401 en la lectura de la página: se cierra la sesión y 302 a ingresar, como antes (una sola lectura)', async () => {
    const be = installStoreBackend({ override: (c) => (isRead(c, '/cart') ? apiErr(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await cartGo();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_CART);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
    expect(reads(be.seen(), '/cart')).toBe(ONE);
  });

  test('tras un POST con PRG el GET siguiente trae el carrito nuevo, en la página y en la cabecera, con una sola lectura', async () => {
    const be = installStoreBackend({ cart: cartOf(line()) });
    const first = await cartGo();
    expect(headerN(first.doc, CART)).toBe(TWO);
    const posted = await cartGo({ method: 'POST', fields: { _action: 'qty', product_id: ID_A, quantity: '4' } });
    expect(posted.res.status).toBe(ST.SEE_OTHER);
    expect(locationOf(posted.res).pathname).toBe(CART);
    be.calls.length = NONE;
    const next = await cartGo();
    expect(headerN(next.doc, CART)).toBe(FIVE - ONE);
    expect(cartText(next.doc)).toContain('4 relojes');
    expect(reads(be.seen(), '/cart')).toBe(ONE);
  });

  test('un POST que vuelve a pintar (409) muestra el estado del servidor tras la escritura: una lectura y la cabecera la comparte', async () => {
    const be = installStoreBackend({ cart: cartOf(line()), ...on('PATCH', '/cart/items/', () => json({ error: { code: 'insufficient_stock', message: LEAK_MSG, details: { max_quantity: TWO } } }, ST.CONFLICT)) });
    const { res, doc } = await cartGo({ method: 'POST', fields: { _action: 'qty', product_id: ID_A, quantity: '4' } });
    expect(res.status).toBe(ST.CONFLICT);
    expect(reads(be.seen(), '/cart')).toBe(ONE);
    expect(headerN(doc, CART)).toBe(TWO);
  });

  test('una petición no hereda lo sembrado por otra: el segundo GET con el backend cambiado pinta lo nuevo', async () => {
    const be = installStoreBackend({ cart: cartOf(line()) });
    expect(headerN((await cartGo()).doc, CART)).toBe(TWO);
    be.state.cart = cartOf(cartItem({ product_id: ID_A, quantity: FIVE, max_quantity: FIVE }));
    expect(headerN((await cartGo()).doc, CART)).toBe(FIVE);
  });

  test('sin sesión: 302 a ingresar y ninguna llamada', async () => {
    const be = installStoreBackend({ cart: cartOf(line()) });
    const { res } = await cartGo({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(be.calls).toEqual([]);
  });
});

describe('/cuenta/lista-de-deseos · una sola lectura de /wishlist', () => {
  test('con sesión: GET /wishlist una vez (la de la página) y GET /cart una vez (la de la cabecera); nada más', async () => {
    const be = installStoreBackend({ wishlist: wishlistOf([wished()]) });
    const { res } = await wishGo();
    expect(res.status).toBe(ST.OK);
    expect(be.seen().sort()).toEqual(['GET /cart', 'GET /wishlist']);
  });

  test('la cabecera muestra exactamente lo que leyó la página, aunque una segunda lectura diera otro número', async () => {
    const be = installStoreBackend({ override: drifting('/wishlist', wishlistOf([wished()]), SEVEN) });
    const { doc } = await wishGo();
    expect(cartText(doc)).toContain(`${SEVEN} relojes guardados`);
    expect(headerN(doc, WISH)).toBe(SEVEN);
    expect(reads(be.seen(), '/wishlist')).toBe(ONE);
  });

  test.each([
    ['5xx', () => apiErr(ST.UNAVAILABLE, 'internal')],
    ['invalid_response', () => json({ item_count: 'tres' })],
  ])('la lectura de la página falla (%s): error de siempre (503) y la cabecera lee por su cuenta (o queda sin contador), sin filtrar nada', async (_n, first) => {
    const then = wishlistOf([wished()]);
    const be = installStoreBackend({ override: failFirst('/wishlist', first, { ...then, item_count: NINE }) });
    const { res, doc, html } = await wishGo();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect([NONE, NINE]).toContain(headerN(doc, WISH));
    expect(reads(be.seen(), '/wishlist')).toBeLessThanOrEqual(TWO);
    expect(html).not.toContain(LEAK_MSG);
    expect(html).not.toContain('invalid_response');
  });

  test('401 en la lectura de la página: se cierra la sesión y 302 a ingresar, como antes (una sola lectura)', async () => {
    const be = installStoreBackend({ override: (c) => (isRead(c, '/wishlist') ? apiErr(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await wishGo();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_WISH);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
    expect(reads(be.seen(), '/wishlist')).toBe(ONE);
  });

  test('tras un POST con PRG el GET siguiente trae la lista nueva, en la página y en la cabecera, con una sola lectura', async () => {
    const be = installStoreBackend({ wishlist: wishlistOf([wished(), wishlistItem({ product_id: 'b4c5d6e7-2222-4333-9444-555566667777', slug: 'duna', name: 'Duna' })]) });
    expect(headerN((await wishGo()).doc, WISH)).toBe(TWO);
    const posted = await wishGo({ method: 'POST', fields: { _action: 'remove', product_id: ID_A } });
    expect(posted.res.status).toBe(ST.SEE_OTHER);
    be.calls.length = NONE;
    const next = await wishGo();
    expect(headerN(next.doc, WISH)).toBe(ONE);
    expect(reads(be.seen(), '/wishlist')).toBe(ONE);
  });

  test('una petición no hereda lo sembrado por otra', async () => {
    const be = installStoreBackend({ wishlist: wishlistOf([wished()]) });
    expect(headerN((await wishGo()).doc, WISH)).toBe(ONE);
    be.state.wishlist = wishlistOf([wished(), wishlistItem({ product_id: 'c5d6e7f8-3333-4444-a555-666677778888', slug: 'eco', name: 'Eco' })]);
    expect(headerN((await wishGo()).doc, WISH)).toBe(TWO);
  });

  test('sin sesión: 302 a ingresar y ninguna llamada', async () => {
    const be = installStoreBackend({ wishlist: wishlistOf([wished()]) });
    const { res } = await wishGo({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(be.calls).toEqual([]);
  });

  test('los dos recursos con lecturas que cambian: cada contador es lo que leyó su página (lista) o su única lectura (carrito)', async () => {
    const be = installStoreBackend({ override: both(drifting('/wishlist', wishlistOf([wished()]), SEVEN), drifting('/cart', cartBody(), NINE)) });
    const { doc } = await wishGo();
    expect(headerN(doc, WISH)).toBe(SEVEN);
    expect(headerN(doc, CART)).toBe(NINE);
    expect(be.seen().sort()).toEqual(['GET /cart', 'GET /wishlist']);
  });
});

describe('/relojes/[slug] · una sola lectura de /wishlist', () => {
  const fichaCart = (n: number): Override => (c) => (isRead(c, '/cart') ? json(cartBody({ item_count: n })) : undefined);
  const fichaGo = (init: FichaInit = {}) => renderFicha(fichaSb, init);
  let fichaSb: Sb;
  beforeEach(() => {
    fichaSb = fichaSupabase();
  });

  test('con sesión: GET /wishlist una vez (la de la página) y GET /cart una vez (la de la cabecera); nada más que el producto', async () => {
    const be = installFicha({ override: fichaCart(TWO) });
    const { res } = await fichaGo();
    expect(res.status).toBe(ST.OK);
    expect(be.seen().sort()).toEqual(['GET /cart', `GET /catalog/products/${SLUG}`, 'GET /wishlist']);
  });

  test('la cabecera muestra la lista que leyó la página, aunque una segunda lectura diera otro número; el carrito, su única lectura', async () => {
    const be = installFicha({ wishlist: fichaWishlist([wishlistItem({ product_id: ID_A })]), override: both(drifting('/wishlist', fichaWishlist([wishlistItem({ product_id: ID_A })]), SEVEN), fichaCart(NINE)) });
    const { doc } = await fichaGo();
    expect(headerN(doc, WISH)).toBe(SEVEN);
    expect(headerN(doc, CART)).toBe(NINE);
    expect(be.wishReads()).toHaveLength(ONE);
  });

  test.each([
    ['5xx', () => apiErr(ST.UNAVAILABLE, 'internal')],
    ['invalid_response', () => json({ item_count: 'tres' })],
  ])('la lectura de la lista falla (%s): la ficha se sirve igual con el corazón sin marcar y la cabecera lee por su cuenta (o queda sin contador)', async (_n, first) => {
    const be = installFicha({ override: both(failFirst('/wishlist', first, fichaWishlist([wishlistItem({ product_id: ID_A })])), fichaCart(TWO)) });
    const { res, doc, html } = await fichaGo();
    expect(res.status).toBe(ST.OK);
    expect(control(doc, 'Guardar en lista de deseos')).toBeDefined();
    expect([NONE, ONE]).toContain(headerN(doc, WISH));
    expect(be.wishReads().length).toBeLessThanOrEqual(TWO);
    expect(html).not.toContain(LEAK_MSG);
  });

  test('401 en la lectura de la lista: se cierra la sesión y 302 a ingresar con next=<ficha>, como antes', async () => {
    const be = installFicha({ override: (c) => (isRead(c, '/wishlist') ? apiErr(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await fichaGo();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_FICHA);
    expect(fichaSb.signOut).toHaveBeenCalledTimes(ONE);
    expect(be.wishReads()).toHaveLength(ONE);
  });

  test('tras un POST con PRG el GET siguiente refleja el cambio (corazón y contador), con una sola lectura de la lista', async () => {
    const be = installFicha({ override: fichaCart(TWO) });
    const before = await fichaGo();
    expect(control(before.doc, 'Guardar en lista de deseos')).toBeDefined();
    expect(headerN(before.doc, WISH)).toBe(NONE);
    const posted = await fichaGo({ method: 'POST', fields: { _action: 'wishlist-add', product_id: ID_A, volver: FICHA_PATH } });
    expect(posted.res.status).toBe(ST.SEE_OTHER);
    be.calls.length = NONE;
    const next = await fichaGo();
    expect(control(next.doc, 'Quitar de la lista de deseos')?.getAttribute('aria-pressed')).toBe('true');
    expect(headerN(next.doc, WISH)).toBe(ONE);
    expect(be.wishReads()).toHaveLength(ONE);
  });

  test('un POST que vuelve a pintar (409 del carrito) lee la lista una vez, tras la escritura, y la cabecera la comparte', async () => {
    const be = installFicha({
      wishlist: fichaWishlist([wishlistItem({ product_id: ID_A })]),
      override: both((c) => (c.method === 'POST' && c.url.includes('/cart/items') ? json({ error: { code: 'quantity_limit', message: LEAK_MSG, details: { max_quantity: FIVE } } }, ST.CONFLICT) : undefined), fichaCart(TWO)),
    });
    const { res, doc } = await fichaGo({ method: 'POST', fields: { _action: 'cart-add', product_id: ID_A, volver: FICHA_PATH } });
    expect(res.status).toBe(ST.CONFLICT);
    expect(be.wishReads()).toHaveLength(ONE);
    expect(headerN(doc, WISH)).toBe(ONE);
  });

  test('sin sesión: ninguna llamada a /cart ni /wishlist', async () => {
    const be = installFicha({ wishlist: fichaWishlist([wishlistItem({ product_id: ID_A })]) });
    await fichaGo({ session: null });
    expect(be.store()).toEqual([]);
  });
});
