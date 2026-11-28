import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CartPage from '../../src/pages/carrito/index.astro';
import WishlistPage from '../../src/pages/cuenta/lista-de-deseos.astro';
import {
  ID_A, ID_B, ST, cartItem, cartOf, control, expectInternalLocation, flat, installStoreBackend, line, mainText, money, renderRoute, soles, supabaseMock, text, wishlistItem, wishlistOf,
  type Json, type Rendered, type Sb,
} from '../helpers/t060';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-060 + T-069 · el recorrido «lista de deseos → carrito» con un único backend con estado: lo que una pantalla escribe lo ve la otra.
// Sigue las redirecciones como un navegador (misma ruta y consulta de `Location`).
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const UNIT = 125_000;
const OTHER = 80_000;
const CART = '/carrito';
const LIST = '/cuenta/lista-de-deseos';

let sb: Sb;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const PAGES: Record<string, Parameters<typeof renderRoute>[0]> = { [CART]: CartPage, [LIST]: WishlistPage };
const open = (path: string, query = '', init: Record<string, unknown> = {}) => renderRoute(PAGES[path], path, sb, { query, ...init });
const post = (path: string, fields: Record<string, string>) => renderRoute(PAGES[path], path, sb, { method: 'POST', fields });
/** Sigue la redirección de una respuesta como un navegador. */
async function follow(res: Response): Promise<Rendered> {
  const to = expectInternalLocation(res);
  return open(to.pathname, to.search);
}
const w = (id: string, name: string, over: Json = {}): Json =>
  wishlistItem({ product_id: id, name, slug: name.toLowerCase(), sku: `VAL-${name}`, unit_price: money(UNIT), availability: { status: 'in_stock', lead_time_days: null }, ...over });
const cardOf = (doc: Document, name: string): Element | undefined => [...doc.querySelectorAll('main ul > li')].find((li) => flat(text(li)).includes(name));

describe('«Mover al carrito» de punta a punta (D-CP2 = A)', () => {
  test('el reloj sale de la lista y entra en el carrito, con el aviso «Añadimos … a tu carrito.»', async () => {
    installStoreBackend({ wishlist: wishlistOf([w(ID_A, 'Aurelia'), w(ID_B, 'Boreal', { unit_price: money(OTHER) })]) });
    const before = await open(LIST);
    expect(cardOf(before.doc, 'Aurelia')).toBeDefined();
    const moved = await post(LIST, { _action: 'to-cart', product_id: ID_A });
    expect(moved.res.status).toBe(ST.SEE_OTHER);
    const cart = await follow(moved.res);
    expect(cart.res.status).toBe(ST.OK);
    expect(line(cart.doc, ID_A)).not.toBeNull();
    expect(mainText(cart.doc)).toContain('Añadimos Aurelia a tu carrito.');
    expect(mainText(cart.doc)).toContain(soles(UNIT));
    const list = await open(LIST);
    expect(cardOf(list.doc, 'Aurelia')).toBeUndefined();
    expect(cardOf(list.doc, 'Boreal')).toBeDefined();
  });

  test('si el reloj ya estaba en el carrito, queda con una unidad más y sale de la lista', async () => {
    installStoreBackend({
      wishlist: wishlistOf([w(ID_A, 'Aurelia')]),
      cart: cartOf(cartItem({ product_id: ID_A, quantity: TWO, max_quantity: FIVE })),
    });
    const cart = await follow((await post(LIST, { _action: 'to-cart', product_id: ID_A })).res);
    expect(flat(text(line(cart.doc, ID_A)?.querySelector('output')))).toBe(String(THREE));
    expect(mainText((await open(LIST)).doc)).toContain('Aún no guardas relojes');
  });

  test('quitar el último reloj deja la lista vacía y avisa', async () => {
    installStoreBackend({ wishlist: wishlistOf([w(ID_A, 'Aurelia')]) });
    const list = await follow((await post(LIST, { _action: 'remove', product_id: ID_A })).res);
    expect(mainText(list.doc)).toContain('Quitamos el reloj de tu lista.');
    expect(mainText(list.doc)).toContain('Aún no guardas relojes');
  });

  test('un tope de cantidad en el carrito deja el reloj en la lista y explica por qué', async () => {
    installStoreBackend({
      wishlist: wishlistOf([w(ID_A, 'Aurelia')]),
      cart: cartOf(cartItem({ product_id: ID_A, quantity: FIVE, max_quantity: FIVE })),
    });
    const refused = await post(LIST, { _action: 'to-cart', product_id: ID_A });
    expect(refused.res.status).toBe(ST.CONFLICT);
    expect(mainText(refused.doc)).toContain('Puedes llevar como máximo 5 unidades de cada reloj.');
    expect(cardOf((await open(LIST)).doc, 'Aurelia')).toBeDefined();
  });
});

describe('el carrito tras mover varios relojes', () => {
  test('el total es el del servidor, se puede desmarcar uno y «Ir al pago» sigue disponible', async () => {
    installStoreBackend({ wishlist: wishlistOf([w(ID_A, 'Aurelia'), w(ID_B, 'Boreal', { unit_price: money(OTHER) })]) });
    await post(LIST, { _action: 'to-cart', product_id: ID_A });
    await post(LIST, { _action: 'to-cart', product_id: ID_B });
    const both = (await open(CART)).doc;
    expect(mainText(both)).toContain(soles(UNIT + OTHER));
    await post(CART, { _action: 'select', product_id: ID_B, selected: 'false' });
    const one = (await open(CART)).doc;
    expect(mainText(one)).toContain(soles(UNIT));
    expect(mainText(one)).not.toContain(soles(UNIT + OTHER));
    expect(control(one, 'Ir al pago')?.getAttribute('href')).toBe('/checkout');
  });
});
