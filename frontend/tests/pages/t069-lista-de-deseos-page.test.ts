import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WishlistPage from '../../src/pages/cuenta/lista-de-deseos.astro';
import { MSG_UNAVAILABLE } from '../../src/lib/purchase/messages';
import { inSequence } from '../helpers/t129';
import { json } from '../helpers/t146';
import {
  BEARER, FOREIGN_ORIGINS, ID_A, ID_B, NO_STORE, ST, cacheIsNoStore, cartItem, cartOf, control, controls, expectInternalLocation, flat, idC, idD, idE, installStoreBackend,
  isRedirect, leaks, locationOf, mainText, money, renderRoute, soles, startsWith, supabaseMock, text, wishlistItem, wishlistOf, type Init, type Json, type Sb,
} from '../helpers/t060';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-069 · ruta GET|POST /cuenta/lista-de-deseos con la Container API y un backend de cart y wishlist simulado (D-039, D-CP2 = A: «Mover al carrito» añade y quita).
// El middleware no corre aquí: la sesión sin iniciar se cubre por la red de seguridad de `requireSession` y, de punta a punta, en el E2E.
const NONE = 0;
const FIRST = 1;
const ONE = 1;
const TWO = 2;
const FIVE = 5;
const THREE = 3;
const FOUR = 4;
const SEVEN = 7;
const MAX_LINES = 20;
const LONG_NAME = 120;
const PRICE = 125_000;
const LIST = 150_000;
const SAVED = 25_000;
const PATH = '/cuenta/lista-de-deseos';
const LOGIN_NEXT = '/ingresar?next=%2Fcuenta%2Flista-de-deseos';
const SENTINEL = 'VALOR-CENTINELA-QX';
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const MSG_GONE = 'Este reloj ya no está disponible.';

let sb: Sb;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const go = (init: Init = {}) => renderRoute(WishlistPage, PATH, sb, init);
const post = (fields: Record<string, string> | [string, string][], init: Init = {}) => go({ method: 'POST', fields, ...init });
const act = (action: string, id: string): Record<string, string> => ({ _action: action, product_id: id });

const w = (over: Json = {}): Json => wishlistItem({ product_id: ID_A, availability: { status: 'in_stock', lead_time_days: null }, ...over });
const wOut = (over: Json = {}): Json => wishlistItem({ product_id: idD, name: 'Duna', slug: 'duna', sku: 'VAL-0004', availability: { status: 'out_of_stock', lead_time_days: null }, ...over });
const wPromo = (over: Json = {}): Json =>
  wishlistItem({ product_id: idC, name: 'Cima', slug: 'cima', sku: 'VAL-0003', original_price: money(LIST), discount_amount: money(SAVED), unit_price: money(PRICE), ...over });
const wGone = (over: Json = {}): Json =>
  wishlistItem({ product_id: idE, name: 'Eco', slug: 'eco', sku: null, status: 'unavailable', image: null, availability: null, unit_price: null, original_price: null, discount_amount: null, ...over });
const some = (): Json => wishlistOf([w(), wOut(), wPromo(), wGone()]);

const apiErr = (status: number, code: string, details: unknown = null): Response => json({ error: { code, message: 'MSG-DEL-BACKEND-QX', details } }, status);
const on = (method: string, urlPart: string, make: () => Response) => ({ override: (c: { method: string; url: string }) => (c.method === method && c.url.includes(urlPart) ? make() : undefined) });
const cardOf = (doc: Document, name: string): Element | undefined => [...doc.querySelectorAll('main ul > li')].find((li) => flat(text(li)).includes(name));
const warning = (doc: Document): string => flat([...doc.querySelectorAll('main [data-tone="warning"]')].map((n) => text(n)).join(' '));

describe('GET · lectura de la lista', () => {
  test('200: un único h1 «Lista de deseos» con «Mi cuenta», noindex y private, no-store', async () => {
    installStoreBackend({ wishlist: some() });
    const { res, doc } = await go();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(flat(text(doc.querySelector('h1')))).toContain('Lista de deseos');
    expect(mainText(doc)).toContain('Mi cuenta');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toContain(NO_STORE);
  });

  test('una sola llamada: GET /wishlist con el Bearer de la sesión; la identidad no sale de la URL', async () => {
    const be = installStoreBackend({ wishlist: some() });
    await go({ query: '?user_id=c0ffee00-1234-4abc-8def-0123456789ab' });
    // La página lee la lista y la cabecera (T-154) lee `/cart` y `/wishlist`: solo lecturas, el carrito una vez; nada más.
    const seen = be.seen();
    expect(seen.filter((s) => s !== 'GET /cart' && s !== 'GET /wishlist')).toEqual([]);
    expect(seen.filter((s) => s === 'GET /cart')).toHaveLength(ONE);
    expect(seen.filter((s) => s === 'GET /wishlist').length).toBeGreaterThanOrEqual(ONE);
    expect(seen.filter((s) => s === 'GET /wishlist').length).toBeLessThanOrEqual(TWO);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.calls.map((c) => c.url).join(' ')).not.toContain('c0ffee00');
  });

  test('«N relojes guardados» sale de item_count del servidor', async () => {
    const list = { ...(some() as Json), item_count: SEVEN };
    installStoreBackend({ override: (c) => (c.method === 'GET' ? json(list) : undefined) });
    expect(mainText((await go()).doc)).toContain(`${SEVEN} relojes guardados`);
  });

  test('«Tope de {max_items}» solo si item_count llega al máximo', async () => {
    installStoreBackend({ wishlist: wishlistOf([w(), wOut()], TWO) });
    expect(mainText((await go()).doc)).toContain(`Tope de ${TWO}`);
    vi.unstubAllGlobals();
    installStoreBackend({ wishlist: wishlistOf([w(), wOut()], FIVE) });
    expect(mainText((await go()).doc)).not.toContain('Tope de');
  });

  test('una tarjeta por reloj, en una lista <ul>', async () => {
    installStoreBackend({ wishlist: some() });
    const { doc } = await go();
    expect(doc.querySelectorAll('main ul > li')).toHaveLength(FOUR);
    ['Aurelia', 'Duna', 'Cima', 'Eco'].forEach((n) => expect(cardOf(doc, n), n).toBeDefined());
  });

  test('el precio es el del servidor con el original tachado si lo hay; la página no calcula nada', async () => {
    installStoreBackend({ wishlist: some() });
    const { doc } = await go();
    const promo = cardOf(doc, 'Cima') as Element;
    expect(flat(text(promo))).toContain(soles(PRICE));
    expect(flat(text(promo.querySelector('del')))).toContain(soles(LIST));
    expect(flat(text(promo))).toContain(`Ahorras ${soles(SAVED)}`);
    expect(flat(text(cardOf(doc, 'Aurelia')))).not.toContain('Ahorras');
    expect(mainText(doc)).not.toContain(soles(LIST - SAVED - ONE));
  });

  test('cada tarjeta con stock trae «Mover al carrito», «Descubrir» a la ficha y el corazón de quitar', async () => {
    installStoreBackend({ wishlist: some() });
    const card = cardOf((await go()).doc, 'Aurelia') as Element;
    expect(control(card, 'Mover al carrito')).toBeDefined();
    expect(control(card, startsWith('Descubrir'))?.getAttribute('href')).toBe('/relojes/aurelia');
    expect(control(card, 'Quitar de la lista de deseos')).toBeDefined();
  });

  test('un reloj agotado tiene «Mover al carrito» deshabilitado', async () => {
    installStoreBackend({ wishlist: some() });
    const move = control(cardOf((await go()).doc, 'Duna') as Element, 'Mover al carrito') as HTMLElement;
    expect(move.hasAttribute('disabled') || move.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  test('un reloj despublicado sigue en la lista como no disponible, sin precio, y se puede quitar', async () => {
    installStoreBackend({ wishlist: some() });
    const card = cardOf((await go()).doc, 'Eco') as Element;
    const t = flat(text(card));
    expect(t).toContain('Ya no está disponible');
    expect(t).not.toContain('S/');
    expect(control(card, 'Mover al carrito')).toBeUndefined();
    expect(control(card, startsWith('Quitar'))).toBeDefined();
  });

  test('no dibuja «También te gustarán» (D-041 P-2)', async () => {
    installStoreBackend({ wishlist: some() });
    expect(mainText((await go()).doc)).not.toContain('También te gustarán');
  });

  test('datos hostiles y nombre de 120 caracteres se pintan como texto', async () => {
    installStoreBackend({ wishlist: wishlistOf([w({ name: 'W'.repeat(LONG_NAME) }), wOut({ name: HOSTILE, sku: HOSTILE })]) });
    const { doc, html } = await go();
    expect(mainText(doc)).toContain('W'.repeat(LONG_NAME));
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(html).not.toContain('<script id="pwn">');
  });
});

describe('GET · lista vacía', () => {
  test('«Aún no guardas relojes» con «Ver relojes» a /relojes y ninguna tarjeta', async () => {
    installStoreBackend({ wishlist: wishlistOf([]) });
    const { res, doc } = await go();
    expect(res.status).toBe(ST.OK);
    expect(mainText(doc)).toContain('Aún no guardas relojes');
    expect(control(doc, 'Ver relojes')?.getAttribute('href')).toBe('/relojes');
    expect(doc.querySelectorAll('main ul > li')).toHaveLength(NONE);
  });
});

describe('GET · consulta ?quitado (lista blanca)', () => {
  test('?quitado=1: aviso con role="status" «Quitamos el reloj de tu lista.»', async () => {
    installStoreBackend({ wishlist: some() });
    const { doc } = await go({ query: '?quitado=1' });
    const notice = [...doc.querySelectorAll('main [role="status"]')].map((n) => flat(text(n))).join(' ');
    expect(notice).toContain('Quitamos el reloj de tu lista.');
  });

  test.each(['?quitado=2', '?quitado=', '?quitado=true', '?quitado=1x', `?quitado=${encodeURIComponent(HOSTILE)}`])('%j se ignora', async (query) => {
    installStoreBackend({ wishlist: some() });
    const { res, doc } = await go({ query });
    expect(res.status).toBe(ST.OK);
    expect(mainText(doc)).not.toContain('Quitamos el reloj');
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
  });
});

describe('GET · estados de error', () => {
  test('503 del servidor: estado 503, aviso con «Reintentar» y sin el mensaje del backend', async () => {
    installStoreBackend({ override: () => apiErr(ST.UNAVAILABLE, 'internal_error') });
    const { res, doc, html } = await go();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(control(doc, (n) => n.includes('Reintentar'))).toBeDefined();
    expect(leaks(html)).toEqual([]);
    expect(cacheIsNoStore(res)).toBe(true);
  });

  test('la red falla → 503, sin trazas', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed ECONNREFUSED'))));
    const { res, html } = await go();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test.each([
    ['items ausente', { item_count: ONE, max_items: FIVE }],
    ['status desconocido', { ...(some() as Json), items: [w({ status: 'misterio' })] }],
    ['precio no numérico', { ...(some() as Json), items: [w({ unit_price: { amount: 'caro', currency: 'PEN' } })] }],
    ['max_items no numérico', { ...(some() as Json), max_items: 'muchos' }],
  ])('forma inesperada (%s) → 503 con «Reintentar», nunca 500', async (_n, body) => {
    installStoreBackend({ override: () => json(body) });
    const { res, doc, html } = await go();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(control(doc, (n) => n.includes('Reintentar'))).toBeDefined();
    expect(leaks(html)).toEqual([]);
  });

  test('401: cierra la sesión y redirige al ingreso con next', async () => {
    installStoreBackend({ override: () => apiErr(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await go();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });

  test('sin sesión: 302 a /ingresar?next=%2Fcuenta%2Flista-de-deseos, private, no-store y ninguna llamada', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const { res, html } = await go({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(be.calls).toHaveLength(NONE);
    expect(html).not.toContain('Aurelia');
  });
});

describe('POST remove · quitar de la lista', () => {
  test('DELETE /wishlist/items/{id} sin cuerpo → 303 a la lista con ?quitado=1, private, no-store', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const { res } = await post(act('remove', ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(cacheIsNoStore(res)).toBe(true);
    const to = expectInternalLocation(res);
    expect([to.pathname, to.search]).toEqual([PATH, '?quitado=1']);
    expect(be.writes().map((c) => [c.method, c.url.endsWith(`/wishlist/items/${ID_A}`), c.body])).toEqual([['DELETE', true, null]]);
  });

  test('tras la redirección el reloj ya no está en la lista y se avisa', async () => {
    installStoreBackend({ wishlist: some() });
    await post(act('remove', ID_A));
    const { doc } = await go({ query: '?quitado=1' });
    expect(cardOf(doc, 'Aurelia')).toBeUndefined();
    expect(mainText(doc)).toContain('Quitamos el reloj de tu lista.');
  });

  test('un reloj despublicado también se quita', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const { res } = await post(act('remove', idE));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.writes()).toHaveLength(ONE);
    expect(cardOf((await go()).doc, 'Eco')).toBeUndefined();
  });

  test.each([[ST.NOT_FOUND, 'not_found'], [ST.UNPROCESSABLE, 'validation_error']])('%i al quitar se trata como éxito (303)', async (status, code) => {
    installStoreBackend({ wishlist: some(), ...on('DELETE', '/wishlist/', () => apiErr(status, code)) });
    const { res } = await post(act('remove', ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(expectInternalLocation(res).search).toBe('?quitado=1');
  });

  test('5xx → 503 con el aviso de conexión y sin el mensaje del backend', async () => {
    installStoreBackend({ wishlist: some(), ...on('DELETE', '/wishlist/', () => apiErr(ST.SERVER, 'internal_error')) });
    const { res, doc, html } = await post(act('remove', ID_A));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test('401 → cierra la sesión y redirige al ingreso', async () => {
    installStoreBackend({ wishlist: some(), ...on('DELETE', '/wishlist/', () => apiErr(ST.UNAUTHORIZED, 'unauthenticated')) });
    const { res } = await post(act('remove', ID_A));
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });
});

describe('POST to-cart · «Mover al carrito» (D-CP2 = A: añade y quita)', () => {
  test('añade 1 al carrito y después quita de la lista: dos escrituras en ese orden, cuerpo cerrado', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const { res } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(cacheIsNoStore(res)).toBe(true);
    const to = expectInternalLocation(res);
    expect([to.pathname, to.search]).toEqual(['/carrito', `?agregado=${ID_A}`]);
    expect(be.writes().map((c) => `${c.method} ${c.url.replace('http://api.test:8000/api/v1', '')}`)).toEqual(['POST /cart/items', `DELETE /wishlist/items/${ID_A}`]);
    expect(be.writes()[NONE].body).toEqual({ product_id: ID_A, quantity: ONE });
    expect(be.writes()[ONE].body).toBeNull();
  });

  test('el reloj queda en el carrito y desaparece de la lista', async () => {
    const be = installStoreBackend({ wishlist: some() });
    await post(act('to-cart', ID_A));
    expect((be.state.cart.items as Json[]).map((l) => l.product_id)).toEqual([ID_A]);
    expect((be.state.wishlist.items as Json[]).map((i) => i.product_id)).not.toContain(ID_A);
    expect(cardOf((await go()).doc, 'Aurelia')).toBeUndefined();
  });

  test('si ya estaba en el carrito: se suma una unidad, se quita de la lista y hay 303', async () => {
    const be = installStoreBackend({ wishlist: some(), cart: cartOf(cartItem({ product_id: ID_A, quantity: TWO, max_quantity: FIVE })) });
    const { res } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect((be.state.cart.items as Json[]).find((l) => l.product_id === ID_A)?.quantity).toBe(TWO + ONE);
    expect((be.state.wishlist.items as Json[]).map((i) => i.product_id)).not.toContain(ID_A);
  });

  test('si el quitar de la lista falla después de añadir, el 303 al carrito se mantiene (el reloj ya está en el carrito)', async () => {
    const be = installStoreBackend({ wishlist: some(), ...on('DELETE', '/wishlist/', () => apiErr(ST.SERVER, 'internal_error')) });
    const { res } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    const to = expectInternalLocation(res);
    expect([to.pathname, to.search]).toEqual(['/carrito', `?agregado=${ID_A}`]);
    expect((be.state.cart.items as Json[]).map((l) => l.product_id)).toEqual([ID_A]);
  });

  test('si no se pudo añadir, NO se quita de la lista (ninguna llamada DELETE)', async () => {
    const be = installStoreBackend({ wishlist: some(), cart: cartOf(cartItem({ product_id: ID_A, quantity: FIVE, max_quantity: FIVE })) });
    await post(act('to-cart', ID_A));
    expect(be.writes().filter((c) => c.method === 'DELETE')).toEqual([]);
    expect((be.state.wishlist.items as Json[]).map((i) => i.product_id)).toContain(ID_A);
  });

  test.each([
    ['quantity_limit', { max_quantity: FIVE }, 'Puedes llevar como máximo 5 unidades de cada reloj.'],
    ['out_of_stock', { max_quantity: NONE }, 'Este reloj está agotado por ahora.'],
    ['insufficient_stock', { max_quantity: TWO }, 'Solo quedan 2 unidades disponibles.'],
    ['cart_full', { max_lines: MAX_LINES }, 'Tu carrito admite hasta 20 relojes distintos. Quita alguno para añadir otro.'],
  ])('409 %s del carrito: estado 409, el aviso traducido va en la tarjeta y el reloj sigue en la lista', async (code, details, message) => {
    const be = installStoreBackend({ wishlist: some(), ...on('POST', '/cart/items', () => apiErr(ST.CONFLICT, code, details)) });
    const { res, doc, html } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.CONFLICT);
    expect(warning(doc)).toContain(message);
    expect(cardOf(doc, 'Aurelia')).toBeDefined();
    expect(leaks(html)).toEqual([]);
    expect(be.writes().filter((c) => c.method === 'DELETE')).toEqual([]);
    expect(cacheIsNoStore(res)).toBe(true);
  });

  test('el aviso del 409 va en la tarjeta del reloj, no en otra', async () => {
    installStoreBackend({ wishlist: some(), ...on('POST', '/cart/items', () => apiErr(ST.CONFLICT, 'out_of_stock', { max_quantity: NONE })) });
    const { doc } = await post(act('to-cart', ID_A));
    expect(flat(text(cardOf(doc, 'Aurelia')))).toContain('Este reloj está agotado por ahora.');
    expect(flat(text(cardOf(doc, 'Cima')))).not.toContain('agotado por ahora');
  });

  test('el reloj ya no está publicado (422 del carrito): estado 422, «Este reloj ya no está disponible.» y no se quita', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const { res, doc, html } = await post(act('to-cart', idE));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(mainText(doc)).toContain(MSG_GONE);
    expect(leaks(html)).toEqual([]);
    expect(be.writes().filter((c) => c.method === 'DELETE')).toEqual([]);
    expect(cardOf(doc, 'Eco')).toBeDefined();
  });

  test('5xx del carrito → 503 sin quitar de la lista ni filtrar el mensaje', async () => {
    const be = installStoreBackend({ wishlist: some(), ...on('POST', '/cart/items', () => apiErr(ST.SERVER, 'internal_error')) });
    const { res, doc, html } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
    expect(be.writes().filter((c) => c.method === 'DELETE')).toEqual([]);
  });

  test('respuesta del carrito con forma inesperada → 503, nunca 500', async () => {
    installStoreBackend({ wishlist: some(), ...on('POST', '/cart/items', () => json({ items: 'no' })) });
    const { res, html } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test('401 del carrito → cierra la sesión y redirige al ingreso', async () => {
    installStoreBackend({ wishlist: some(), ...on('POST', '/cart/items', () => apiErr(ST.UNAUTHORIZED, 'unauthenticated')) });
    const { res } = await post(act('to-cart', ID_A));
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });

  test('la identidad es la de la sesión: Bearer en cada llamada y ni user_id ni importes en las rutas ni los cuerpos', async () => {
    const be = installStoreBackend({ wishlist: some() });
    await post(act('to-cart', ID_A));
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    const wire = JSON.stringify(be.calls.map((c) => [c.url, c.body]));
    ['user_id', 'price', 'subtotal', 'total', 'amount'].forEach((k) => expect(wire, k).not.toContain(k));
  });

  test('no se escribe en la consola en las rutas de error', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installStoreBackend({ wishlist: some(), ...on('POST', '/cart/items', () => apiErr(ST.CONFLICT, 'out_of_stock', { max_quantity: NONE })) });
    await post(act('to-cart', ID_A));
    await post({ _action: 'to-cart', product_id: 'x' });
    expect(spies.map((s) => s.mock.calls.length)).toEqual(spies.map(() => NONE));
  });
});

describe('POST · lista cerrada de entrada (RT-C3): 400 sin llamar a la API ni devolver el valor', () => {
  const HOSTILE_FORMS: [string, [string, string][]][] = [
    ['sin _action', [['product_id', ID_A]]],
    ['_action desconocida', [['_action', 'wipe'], ['product_id', ID_A]]],
    ['_action en mayúsculas', [['_action', 'REMOVE'], ['product_id', ID_A]]],
    ['_action de otra pantalla (qty)', [['_action', 'qty'], ['product_id', ID_A]]],
    ['_action vacía', [['_action', ''], ['product_id', ID_A]]],
    ['product_id no UUID', [['_action', 'remove'], ['product_id', 'abc']]],
    ['product_id con ruta', [['_action', 'to-cart'], ['product_id', '../../cart']]],
    ['product_id con consulta', [['_action', 'remove'], ['product_id', `${ID_A}?x=1`]]],
    ['product_id vacío', [['_action', 'remove'], ['product_id', '']]],
    ['product_id ausente', [['_action', 'to-cart']]],
    ['quantity extra', [['_action', 'to-cart'], ['product_id', ID_A], ['quantity', '5']]],
    ['user_id extra', [['_action', 'remove'], ['product_id', ID_A], ['user_id', SENTINEL]]],
    ['precio extra', [['_action', 'to-cart'], ['product_id', ID_A], ['price', SENTINEL]]],
    ['total extra', [['_action', 'to-cart'], ['product_id', ID_A], ['total', SENTINEL]]],
    ['product_id repetido', [['_action', 'remove'], ['product_id', ID_A], ['product_id', ID_B]]],
    ['_action repetida', [['_action', 'remove'], ['_action', 'to-cart'], ['product_id', ID_A]]],
    ['clave con prototipo', [['_action', 'remove'], ['product_id', ID_A], ['__proto__', SENTINEL]]],
  ];

  test.each(HOSTILE_FORMS)('%s → 400, ninguna escritura y el valor no vuelve', async (_name, fields) => {
    const be = installStoreBackend({ wishlist: some() });
    const { res, html } = await post(fields);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.writes()).toEqual([]);
    expect(html).not.toContain(SENTINEL);
    expect(leaks(html)).toEqual([]);
  });

  // Decisión del Leader (opción B): «400 sin escrituras». Para pintar el error la página puede leer (GET), pero nunca escribir.
  test.each(HOSTILE_FORMS.slice(NONE, FIRST))('%s → 400 sin ninguna escritura (POST, PATCH ni DELETE); se permite leer para pintar', async (_name, fields) => {
    const be = installStoreBackend({ wishlist: some() });
    const { res } = await post(fields);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  test('un archivo adjunto (multipart) → 400 sin llamar', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const body = new FormData();
    body.append('_action', 'remove');
    body.append('product_id', ID_A);
    body.append('adjunto', new File(['x'], 'x.txt', { type: 'text/plain' }));
    const { res } = await go({ method: 'POST', body, contentType: null });
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.writes()).toEqual([]);
  });

  test('un formulario multipart válido sí se procesa', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const body = new FormData();
    body.append('_action', 'remove');
    body.append('product_id', ID_A);
    const { res } = await go({ method: 'POST', body, contentType: null });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.writes()).toHaveLength(ONE);
  });
});

describe('POST · origen, tipo de cuerpo y sesión (RT-C1, RT-C2)', () => {
  const valid = act('remove', ID_A);

  test.each([...FOREIGN_ORIGINS, null])('Origin %s → 403, sin cuerpo útil y sin llamar a la API', async (origin) => {
    const be = installStoreBackend({ wishlist: some() });
    const { res, html } = await post(valid, { origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
    expect(html).not.toContain('Aurelia');
  });

  test('el Origin propio pasa', async () => {
    installStoreBackend({ wishlist: some() });
    expect((await post(valid)).res.status).toBe(ST.SEE_OTHER);
  });

  test.each([
    ['JSON', 'application/json', JSON.stringify({ _action: 'remove', product_id: ID_A })],
    ['texto plano', 'text/plain', 'remove'],
    ['JSON sin forma', 'application/json', '{'],
    ['tipo desconocido', 'application/octet-stream', 'x'],
  ])('cuerpo %s → 415 y ninguna escritura', async (_n, contentType, body) => {
    const be = installStoreBackend({ wishlist: some() });
    const { res } = await go({ method: 'POST', body, contentType });
    expect(res.status).toBe(ST.UNSUPPORTED);
    expect(be.writes()).toEqual([]);
  });

  test('sin sesión: el POST redirige al ingreso sin tocar el backend', async () => {
    const be = installStoreBackend({ wishlist: some() });
    const { res } = await post(valid, { session: null });
    expect(isRedirect(res)).toBe(true);
    expect(locationOf(res).pathname + locationOf(res).search).toBe(LOGIN_NEXT);
    expect(be.calls).toHaveLength(NONE);
  });

  test('GET con una acción en la consulta no cambia nada (ninguna mutación por GET)', async () => {
    const be = installStoreBackend({ wishlist: some() });
    await inSequence([`?_action=remove&product_id=${ID_A}`, `?_action=to-cart&product_id=${ID_A}`, '?quitado=1'], (q) => go({ query: q }));
    expect(be.writes()).toEqual([]);
  });
});

describe('controles de la página', () => {
  test('hay un «Mover al carrito» y un corazón por cada reloj disponible', async () => {
    installStoreBackend({ wishlist: some() });
    const { doc } = await go();
    expect(controls(doc, 'Mover al carrito')).toHaveLength(THREE);
    expect(controls(doc, 'Quitar de la lista de deseos').length).toBeGreaterThanOrEqual(THREE);
  });
});
