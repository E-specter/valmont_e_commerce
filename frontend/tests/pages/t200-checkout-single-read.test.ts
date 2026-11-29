import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CheckoutPage from '../../src/pages/checkout/index.astro';
import { wishlistOf } from '../helpers/t060';
import {
  ST, checkoutCart, emptyCheckoutCart, errorResponse, installCheckoutBackend, isCartGet, json, renderStore, shippingForm, supabaseMock,
  type Call, type SupabaseMock,
} from '../helpers/t082';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-200 (a) · con sesión, `/checkout` hace UNA sola lectura de /cart: la página siembra el memo por petición (`remember`) y la cabecera
// (T-154, `headerCounts`) la reutiliza, igual que /carrito (T-172). Mismo método que t172-single-read: cada lectura de /cart devuelve un
// `item_count` distinto; si la cabecera repitiera la lectura, su número no coincidiría con el de la primera.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const SEVEN = 7;
const NINE = 9;
const LEAK_MSG = 'MSG-DEL-BACKEND-QX';
// Un número dentro del nombre accesible: "Carrito, 7 relojes" → 7; "Carrito" (sin contador) → ninguno.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cd%2B&flags=
const DIGITS = /\d+/;

let sb: SupabaseMock;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const isWishlistGet = (c: Call): boolean => c.method === 'GET' && c.path === '/wishlist';
const wishlistOk = (c: Call): Response | undefined => (isWishlistGet(c) ? json(wishlistOf([])) : undefined);
/** Una sola función de `override`: el primero que responda gana. */
const both = (...fns: ((c: Call) => Response | undefined)[]) => (c: Call): Response | undefined => fns.reduce<Response | undefined>((r, f) => r ?? f(c), undefined);
/** Cada lectura de /cart devuelve un `item_count` distinto (start, start+1, …). */
function drifting(start: number): (c: Call) => Response | undefined {
  let n = start - ONE;
  return (c) => (isCartGet(c) ? json(checkoutCart({ item_count: ++n })) : undefined);
}
/** La primera lectura de /cart falla con `first`; las siguientes devuelven un carrito con `then` líneas. */
function failFirst(first: () => Response, then: number): (c: Call) => Response | undefined {
  let n = NONE;
  return (c) => (isCartGet(c) ? (n++ === NONE ? first() : json(checkoutCart({ item_count: then }))) : undefined);
}
const reads = (be: ReturnType<typeof installCheckoutBackend>): number => be.seen().filter((s) => s === 'GET /cart').length;
const headerN = (doc: Document): number => Number(DIGITS.exec(doc.querySelector('header.site-header a[href="/carrito"]')?.getAttribute('aria-label') ?? '')?.[NONE] ?? NONE);
const get = (init = {}) => renderStore(CheckoutPage, '/checkout', sb, init);

describe('GET /checkout · una sola lectura de /cart', () => {
  test('con sesión: GET /cart una vez; la cabecera no repite la lectura (la lista de deseos sí se lee, una vez)', async () => {
    const be = installCheckoutBackend({ override: wishlistOk });
    const { res } = await get();
    expect(res.status).toBe(ST.OK);
    expect(reads(be)).toBe(ONE);
    expect(be.seen().filter((s) => s === 'GET /wishlist')).toHaveLength(ONE);
  });

  test('la cabecera muestra exactamente lo que leyó la página, aunque una segunda lectura diera otro número', async () => {
    const be = installCheckoutBackend({ override: both(wishlistOk, drifting(SEVEN)) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(headerN(doc)).toBe(SEVEN);
    expect(reads(be)).toBe(ONE);
  });

  test('una petición no hereda lo sembrado por otra: el segundo GET con el backend cambiado pinta lo nuevo', async () => {
    const be = installCheckoutBackend({ override: both(wishlistOk, drifting(SEVEN)) });
    expect(headerN((await get()).doc)).toBe(SEVEN);
    expect(headerN((await get()).doc)).toBe(SEVEN + ONE);
    expect(reads(be)).toBe(TWO);
  });

  test.each([
    ['5xx', () => errorResponse(ST.UNAVAILABLE, 'internal_error')],
    ['invalid_response', () => json({ hola: 'mundo' })],
  ])('la lectura de la página falla (%s): no se siembra nada, 503 sin filtrar el mensaje y la cabecera lee por su cuenta (o queda sin contador)', async (_n, first) => {
    const be = installCheckoutBackend({ override: both(wishlistOk, failFirst(first, NINE)) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect([NONE, NINE]).toContain(headerN(doc));
    expect(reads(be)).toBeLessThanOrEqual(TWO);
    expect(html).not.toContain(LEAK_MSG);
    expect(html).not.toContain('invalid_response');
  });

  test('401 en la lectura de la página: se cierra la sesión y se redirige, con una sola lectura', async () => {
    const be = installCheckoutBackend({ override: (c) => (isCartGet(c) ? errorResponse(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
    expect(reads(be)).toBe(ONE);
  });

  test('carrito sin nada que pagar: 303 a /carrito tras una sola lectura (no se renderiza la cabecera)', async () => {
    const be = installCheckoutBackend({ cart: emptyCheckoutCart(), override: wishlistOk });
    const { res } = await get();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toContain('/carrito');
    expect(reads(be)).toBe(ONE);
  });

  test('sin sesión: redirige a ingresar y no hay ninguna llamada al API', async () => {
    const be = installCheckoutBackend({ override: wishlistOk });
    const { res } = await get({ session: null });
    expect([ST.FOUND, ST.SEE_OTHER]).toContain(res.status);
    expect(res.headers.get('location')).toContain('/ingresar');
    expect(be.calls).toEqual([]);
  });
});

describe('POST /checkout que vuelve a pintar · una sola lectura de /cart', () => {
  test('un POST rechazado por el backend (422) relee el carrito UNA vez, tras la escritura, y la cabecera la comparte', async () => {
    const be = installCheckoutBackend({ override: both(wishlistOk, drifting(SEVEN)) });
    const { res, doc } = await get({ method: 'POST', fields: shippingForm({ department: '' }) });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(reads(be)).toBe(ONE);
    expect(headerN(doc)).toBe(SEVEN);
  });
});
