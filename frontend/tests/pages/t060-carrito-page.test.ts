import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CartPage from '../../src/pages/carrito/index.astro';
import { MSG_ACTION_INVALID, MSG_CART_FAILED, MSG_UNAVAILABLE } from '../../src/lib/purchase/messages';
import { inSequence } from '../helpers/t129';
import { json } from '../helpers/t146';
import {
  BEARER, FOREIGN_ORIGINS, ID_A, ID_B, NO_STORE, ST, cacheIsNoStore, cartItem, cartOf, control, emptyCart, expectInternalLocation, flat, idC, idD, idE,
  installStoreBackend, isRedirect, leaks, line, locationOf, mainText, money, renderRoute, soles, startsWith, supabaseMock, text, unavailableCartItem,
  type Backend, type Init, type Json, type Sb,
} from '../helpers/t060';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-060 · ruta GET|POST /carrito con la Container API y un backend de cart simulado (cart SPEC §4, §7). El middleware no corre aquí:
// la sesión sin iniciar se cubre por la red de seguridad de `requireSession` y, de punta a punta, en el E2E.
// El backend decide stock, topes y totales; la página solo pinta lo que recibe y no calcula ningún importe (RN-09, CP-6).
const NONE = 0;
const FIRST = 1;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const SEVEN = 7;
const LOGIN_NEXT = '/ingresar?next=%2Fcarrito';
const UNIT_A = 125_000;
const UNIT_B = 80_000;
const SERVER_TOTAL = 987_654;
const SERVER_SUBTOTAL_A = 111_100;
const SENTINEL = 'VALOR-CENTINELA-QX';
const MAX_LINES = 20;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;
const LONG_NAME = 120;
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const MSG_LOW_STOCK = (n: number): string => `Solo quedan ${n} unidades disponibles.`;

let sb: Sb;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const go = (init: Init = {}) => renderRoute(CartPage, '/carrito', sb, init);
const post = (fields: Record<string, string> | [string, string][], init: Init = {}) => go({ method: 'POST', fields, ...init });
const qty = (id: string, quantity: string): Record<string, string> => ({ _action: 'qty', product_id: id, quantity });
const select = (id: string, selected: string): Record<string, string> => ({ _action: 'select', product_id: id, selected });
const remove = (id: string): Record<string, string> => ({ _action: 'remove', product_id: id });

const lineA = (over: Json = {}): Json => cartItem({ product_id: ID_A, quantity: TWO, max_quantity: FIVE, ...over });
const lineB = (over: Json = {}): Json =>
  cartItem({
    product_id: ID_B, sku: 'VAL-0002', slug: 'boreal', name: 'Boreal', quantity: ONE, max_quantity: FIVE, unit_price: money(UNIT_B), original_price: null, discount_amount: null,
    image: { url: 'https://img.test/boreal.jpg', alt: 'Boreal' }, ...over,
  });
const twoLines = (): Json => cartOf(lineA(), lineB());

const apiErr = (status: number, code: string, details: unknown = null): Response => json({ error: { code, message: 'MSG-DEL-BACKEND-QX', details } }, status);
/** Fuerza una respuesta solo a las escrituras de un método (el resto, el backend con estado). */
const on = (method: string, make: () => Response) => ({ override: (c: { method: string }) => (c.method === method ? make() : undefined) });
const quantityOf = (doc: Document, id: string): string => flat(text(line(doc, id)?.querySelector('output')));
const warning = (doc: Document): string => flat([...doc.querySelectorAll('main [data-tone="warning"]')].map((n) => text(n)).join(' '));
const noWrites = (be: Backend): void => expect(be.writes()).toEqual([]);

describe('GET · lectura del carrito', () => {
  test('200: un único h1 «Tu carrito», noindex y private, no-store', async () => {
    installStoreBackend({ cart: twoLines() });
    const { res, doc } = await go();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(flat(text(doc.querySelector('h1')))).toContain('Tu carrito');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toContain(NO_STORE);
  });

  test('lee solo GET /cart con el Bearer de la sesión; la identidad no sale de la URL', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    await go({ query: '?user_id=c0ffee00-1234-4abc-8def-0123456789ab&customer_id=x' });
    // La página lee el carrito y la cabecera (T-154) lee `/cart` y `/wishlist`: solo lecturas, la lista una vez; nada más.
    const seen = be.seen();
    expect(seen.filter((s) => s !== 'GET /cart' && s !== 'GET /wishlist')).toEqual([]);
    expect(seen.filter((s) => s === 'GET /wishlist')).toHaveLength(ONE);
    expect(seen.filter((s) => s === 'GET /cart').length).toBeGreaterThanOrEqual(ONE);
    expect(seen.filter((s) => s === 'GET /cart').length).toBeLessThanOrEqual(TWO);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.calls.map((c) => c.url).join(' ')).not.toContain('c0ffee00');
  });

  test('«N relojes · M seleccionados» salen del servidor, no de contar las líneas', async () => {
    const cart = { ...(twoLines() as Json), item_count: SEVEN, selected_count: FOUR };
    installStoreBackend({ override: (c) => (c.method === 'GET' ? json(cart) : undefined) });
    const { doc } = await go();
    expect(mainText(doc)).toContain(`${SEVEN} relojes · ${FOUR} seleccionados`);
  });

  test('Stepper con «Carrito» como paso actual y los tres pasos', async () => {
    installStoreBackend({ cart: twoLines() });
    const { doc } = await go();
    const steps = [...doc.querySelectorAll('main nav[aria-label="Progreso de la compra"] li')];
    expect(steps).toHaveLength(THREE);
    ['Carrito', 'Entrega y pago', 'Confirmación'].forEach((label, i) => expect(flat(text(steps[i])), label).toContain(label));
    const current = steps.filter((s) => s.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(ONE);
    expect(flat(text(current[NONE]))).toContain('Carrito');
  });

  test('lista <ul> con una línea por artículo, cada una con id linea-{id} y tabindex -1', async () => {
    installStoreBackend({ cart: twoLines() });
    const { doc } = await go();
    const items = [...doc.querySelectorAll('main ul > li[id^="linea-"]')];
    expect(items.map((l) => l.id)).toEqual([`linea-${ID_A}`, `linea-${ID_B}`]);
    items.forEach((l) => expect(l.getAttribute('tabindex')).toBe('-1'));
  });

  test('«← Seguir comprando» lleva a /relojes', async () => {
    installStoreBackend({ cart: twoLines() });
    const { doc } = await go();
    const back = control(doc, (n) => n.includes('Seguir comprando'));
    expect(back?.getAttribute('href')).toBe('/relojes');
  });

  test('resumen: Subtotal, Envío «Gratuito», IGV «Incluido», Total y «Pago 100 % seguro y protegido»', async () => {
    installStoreBackend({ cart: twoLines() });
    const t = mainText((await go()).doc);
    ['Resumen del pedido', 'Subtotal', 'Envío', 'Gratuito', 'IGV', 'Incluido', 'Total', 'Pago 100 % seguro y protegido'].forEach((part) => expect(t, part).toContain(part));
  });

  test('«Ir al pago» lleva a /checkout cuando el servidor dice can_checkout', async () => {
    installStoreBackend({ cart: twoLines() });
    const { doc } = await go();
    const pay = control(doc, 'Ir al pago');
    expect(pay?.tagName).toBe('A');
    expect(pay?.getAttribute('href')).toBe('/checkout');
    expect(pay?.getAttribute('aria-disabled')).not.toBe('true');
  });

  test('sin selección: «Ir al pago» deshabilitado (sin href, aria-disabled) y «Selecciona al menos un reloj.»', async () => {
    installStoreBackend({ cart: cartOf(lineA({ selected: false }), lineB({ selected: false })) });
    const { doc } = await go();
    const pay = control(doc, 'Ir al pago');
    expect(pay).toBeDefined();
    expect(pay?.getAttribute('href')).toBeNull();
    expect(pay?.getAttribute('aria-disabled')).toBe('true');
    expect(mainText(doc)).toContain('Selecciona al menos un reloj.');
  });

  test('selección bloqueada (un reloj agotado seleccionado): deshabilitado y «Hay relojes seleccionados que no se pueden comprar.»', async () => {
    installStoreBackend({ cart: cartOf(lineA(), lineB({ status: 'out_of_stock', max_quantity: NONE })) });
    const { doc } = await go();
    const pay = control(doc, 'Ir al pago');
    expect(pay?.getAttribute('href')).toBeNull();
    expect(pay?.getAttribute('aria-disabled')).toBe('true');
    expect(mainText(doc)).toContain('Hay relojes seleccionados que no se pueden comprar.');
  });

  test('un reloj no seleccionado y agotado no bloquea el pago del resto', async () => {
    installStoreBackend({ cart: cartOf(lineA(), lineB({ status: 'out_of_stock', max_quantity: NONE, selected: false })) });
    const { doc } = await go();
    expect(control(doc, 'Ir al pago')?.getAttribute('href')).toBe('/checkout');
  });
});

describe('GET · los importes y can_checkout son del servidor (la página no suma)', () => {
  const served = (over: Json = {}): Json => ({
    items: [lineA({ subtotal: money(SERVER_SUBTOTAL_A) }), lineB({ selected: false, subtotal: money(UNIT_B) })],
    item_count: SEVEN,
    selected_count: FOUR,
    total: money(SERVER_TOTAL),
    can_checkout: false,
    ...over,
  });
  const serve = (body: Json) => installStoreBackend({ override: (c) => (c.method === 'GET' ? json(body) : undefined) });

  test('el total y el subtotal de cada línea son los del servidor aunque no cuadren con precio × cantidad', async () => {
    serve(served());
    const { doc } = await go();
    const t = mainText(doc);
    expect(t).toContain(soles(SERVER_TOTAL));
    expect(t).toContain(soles(SERVER_SUBTOTAL_A));
    // Lo que sumaría una página que calcula: no aparece en ninguna parte.
    expect(t).not.toContain(soles(UNIT_A * TWO));
    expect(t).not.toContain(soles(UNIT_A * TWO + UNIT_B));
    expect(t).not.toContain(soles(UNIT_A * TWO + UNIT_B + SERVER_SUBTOTAL_A));
  });

  test('can_checkout=false se respeta aunque haya selección y todas las líneas estén ok', async () => {
    serve(served());
    const pay = control((await go()).doc, 'Ir al pago');
    expect(pay?.getAttribute('href')).toBeNull();
    expect(pay?.getAttribute('aria-disabled')).toBe('true');
  });

  test('can_checkout=true se respeta aunque el recuento de seleccionados sea 0 (la página no deduce)', async () => {
    serve(served({ selected_count: NONE, can_checkout: true }));
    expect(control((await go()).doc, 'Ir al pago')?.getAttribute('href')).toBe('/checkout');
  });

  test('un total con céntimos se pinta con el formato del servidor', async () => {
    const odd = 1_062_550;
    serve(served({ total: money(odd) }));
    expect(mainText((await go()).doc)).toContain(soles(odd));
  });
});

describe('GET · líneas con estado y datos especiales', () => {
  const mixed = (): Json =>
    cartOf(
      lineA(),
      lineB({ product_id: idC, name: 'Cima', slug: 'cima', sku: 'VAL-0003', status: 'insufficient_stock', max_quantity: TWO, quantity: FOUR }),
      lineB({ product_id: idD, name: 'Duna', slug: 'duna', sku: 'VAL-0004', status: 'out_of_stock', max_quantity: NONE, quantity: ONE }),
      { ...unavailableCartItem(), product_id: idE, name: 'Eco', slug: 'eco' },
    );

  test('cada status pinta su aviso por línea con el texto exacto', async () => {
    installStoreBackend({ cart: mixed() });
    const { doc } = await go();
    expect(flat(text(line(doc, idC)))).toContain('Solo quedan 2 unidades. Ajusta la cantidad o quítalo.');
    expect(flat(text(line(doc, idD)))).toContain('Agotado por ahora. Quítalo o desmárcalo para continuar.');
    expect(flat(text(line(doc, idE)))).toContain('Este reloj ya no está disponible.');
    expect(flat(text(line(doc, ID_A)))).not.toContain('Solo quedan');
  });

  test('un reloj retirado o despublicado: sin precio ni cantidad, solo «Quitar»; agotado: sin cantidad', async () => {
    installStoreBackend({ cart: mixed() });
    const { doc } = await go();
    const gone = line(doc, idE) as Element;
    expect(gone.querySelector('[role="group"]')).toBeNull();
    expect(flat(text(gone))).not.toContain('S/');
    expect(control(gone, startsWith('Quitar'))).toBeDefined();
    const out = line(doc, idD) as Element;
    expect(out.querySelector('[role="group"]')).toBeNull();
    expect(control(out, startsWith('Quitar'))).toBeDefined();
    expect(line(doc, idC)?.querySelector('[role="group"]')).not.toBeNull();
  });

  test('con líneas no compradas seleccionadas, «Ir al pago» queda deshabilitado', async () => {
    installStoreBackend({ cart: cartOf(lineA(), lineB({ status: 'out_of_stock', max_quantity: NONE })) });
    expect(control((await go()).doc, 'Ir al pago')?.getAttribute('aria-disabled')).toBe('true');
  });

  test('un nombre de 120 caracteres sin espacios y datos hostiles se pintan como texto', async () => {
    const long = 'W'.repeat(LONG_NAME);
    installStoreBackend({ cart: cartOf(lineA({ name: long }), lineB({ name: HOSTILE, sku: HOSTILE })) });
    const { doc, html } = await go();
    expect(mainText(doc)).toContain(long);
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(html).not.toContain('<script id="pwn">');
  });
});

describe('GET · carrito vacío', () => {
  test('«Tu carrito está vacío» con «Ver relojes» a /relojes y ninguna línea', async () => {
    installStoreBackend({ cart: emptyCart() });
    const { res, doc } = await go();
    expect(res.status).toBe(ST.OK);
    expect(mainText(doc)).toContain('Tu carrito está vacío');
    expect(control(doc, 'Ver relojes')?.getAttribute('href')).toBe('/relojes');
    expect(doc.querySelectorAll('li[id^="linea-"]')).toHaveLength(NONE);
    const pay = control(doc, 'Ir al pago');
    if (pay) expect(pay.getAttribute('href')).toBeNull();
  });
});

describe('GET · avisos por la consulta (lista blanca, RT-C3)', () => {
  test('?agregado=<uuid> de una línea existente: aviso role="status" «Añadimos {nombre} a tu carrito.»', async () => {
    installStoreBackend({ cart: twoLines() });
    const { doc } = await go({ query: `?agregado=${ID_A}` });
    const notice = [...doc.querySelectorAll('main [role="status"]')].map((n) => flat(text(n))).join(' ');
    expect(notice).toContain('Añadimos Aurelia a tu carrito.');
  });

  test.each([
    ['uuid que no está en el carrito', `?agregado=${idE}`],
    ['no es un uuid', '?agregado=abc'],
    ['intento de HTML', `?agregado=${encodeURIComponent(HOSTILE)}`],
    ['uuid con basura al final', `?agregado=${ID_A}x`],
    ['vacío', '?agregado='],
  ])('?agregado inválido (%s) se ignora', async (_name, query) => {
    installStoreBackend({ cart: twoLines() });
    const { res, doc, html } = await go({ query });
    expect(res.status).toBe(ST.OK);
    expect(mainText(doc)).not.toContain('Añadimos');
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(html).not.toContain(encodeURIComponent(HOSTILE));
  });

  test('?recompra=2-3: aviso con las cifras y la explicación', async () => {
    installStoreBackend({ cart: twoLines() });
    const { doc } = await go({ query: '?recompra=2-3' });
    expect(mainText(doc)).toContain('Añadimos 2 de 3 relojes de tu pedido anterior; el resto ya no está disponible o supera el máximo.');
  });

  test.each(['?recompra=abc', '?recompra=2', '?recompra=2-3-4', '?recompra=-1-3', '?recompra=2-3<b>x</b>', `?recompra=${encodeURIComponent(HOSTILE)}`, '?recompra='])('?recompra inválido %j se ignora', async (query) => {
    installStoreBackend({ cart: twoLines() });
    const { res, doc } = await go({ query });
    expect(res.status).toBe(ST.OK);
    expect(mainText(doc)).not.toContain('pedido anterior');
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

  test.each([ST.SERVER, BAD_GATEWAY, GATEWAY_TIMEOUT])('error %i del servidor → 503 sin filtrar el texto', async (status) => {
    installStoreBackend({ override: () => apiErr(status, 'internal_error') });
    const { res, html } = await go();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test('la red falla (fetch lanza) → 503, sin trazas', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed ECONNREFUSED'))));
    const { res, doc, html } = await go();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test.each([
    ['items ausente', { item_count: ONE, selected_count: ONE, total: money(NONE), can_checkout: true }],
    ['status de línea desconocido', { ...(twoLines() as Json), items: [lineA({ status: 'misterio' })] }],
    ['total no numérico', { ...(twoLines() as Json), total: { amount: 'mucho', currency: 'PEN' } }],
    ['moneda ajena', { ...(twoLines() as Json), total: { amount: ONE, currency: 'USD' } }],
    ['no es un objeto', [ONE, TWO]],
  ])('forma inesperada (%s) → 503 con aviso y «Reintentar», nunca 500', async (_n, body) => {
    installStoreBackend({ override: () => json(body) });
    const { res, doc, html } = await go();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(control(doc, (n) => n.includes('Reintentar'))).toBeDefined();
    expect(leaks(html)).toEqual([]);
  });

  test('401 del backend: cierra la sesión y redirige al ingreso', async () => {
    installStoreBackend({ override: () => apiErr(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await go();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });

  test('sin sesión: 302 a /ingresar?next=%2Fcarrito, private, no-store y ninguna llamada', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res, html } = await go({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(be.calls).toHaveLength(NONE);
    expect(html).not.toContain('Aurelia');
  });
});

describe('POST · acciones que el navegador envía sin JavaScript', () => {
  test('qty: PATCH /cart/items/{id} con solo {quantity} → 303 a /carrito#linea-{id}, private, no-store', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(cacheIsNoStore(res)).toBe(true);
    const to = expectInternalLocation(res);
    expect([to.pathname, to.hash]).toEqual(['/carrito', `#linea-${ID_A}`]);
    expect(be.writes().map((c) => [c.method, c.url.endsWith(`/cart/items/${ID_A}`), c.body])).toEqual([['PATCH', true, { quantity: THREE }]]);
  });

  test.each([['true', true], ['false', false]] as const)('select %s: PATCH con solo {selected} → 303 con ancla a la línea', async (raw, flag) => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await post(select(ID_B, raw));
    expect(res.status).toBe(ST.SEE_OTHER);
    const to = expectInternalLocation(res);
    expect([to.pathname, to.hash]).toEqual(['/carrito', `#linea-${ID_B}`]);
    expect(be.writes().map((c) => [c.method, c.body])).toEqual([['PATCH', { selected: flag }]]);
  });

  test('remove: DELETE /cart/items/{id} sin cuerpo → 303 a /carrito (sin ancla: la línea ya no existe)', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await post(remove(ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    const to = expectInternalLocation(res);
    expect([to.pathname, to.hash, to.search]).toEqual(['/carrito', '', '']);
    expect(be.writes().map((c) => [c.method, c.url.endsWith(`/cart/items/${ID_A}`), c.body])).toEqual([['DELETE', true, null]]);
    expect(cacheIsNoStore(res)).toBe(true);
  });

  test('la identidad es la de la sesión: Bearer en cada llamada y ni user_id ni importes en las rutas ni en los cuerpos', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    await post(qty(ID_A, '4'));
    expect(be.calls.length).toBeGreaterThan(NONE);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    const wire = JSON.stringify(be.calls.map((c) => [c.url, c.body]));
    ['user_id', 'price', 'subtotal', 'total', 'amount'].forEach((k) => expect(wire, k).not.toContain(k));
  });

  test('«404 de la línea» (otra pestaña la quitó) se trata como éxito: 303 igual', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.NOT_FOUND, 'not_found')) });
    const { res } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(expectInternalLocation(res).pathname).toBe('/carrito');
    const sel = await post(select(ID_A, 'false'));
    expect(sel.res.status).toBe(ST.SEE_OTHER);
  });

  test('quitar una línea que ya no está también es éxito (303 a /carrito)', async () => {
    installStoreBackend({ cart: twoLines(), ...on('DELETE', () => apiErr(ST.NOT_FOUND, 'not_found')) });
    const { res } = await post(remove(ID_A));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(expectInternalLocation(res).pathname).toBe('/carrito');
  });

  test('«05» se acepta como 5 (intIn) y viaja como entero', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await post(qty(ID_A, '05'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.writes()[NONE]?.body).toEqual({ quantity: FIVE });
  });
});

describe('POST · tras la redirección la página muestra lo que dice el servidor', () => {
  test('cambiar la cantidad: la línea y el total salen del backend, no de la página', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    await post(qty(ID_A, '4'));
    const { doc } = await go();
    expect(quantityOf(doc, ID_A)).toBe('4');
    expect(mainText(doc)).toContain(soles(UNIT_A * FOUR + UNIT_B));
    expect((be.state.cart.total as { amount: number }).amount).toBe(UNIT_A * FOUR + UNIT_B);
  });

  test('desmarcar baja el total y marcar lo sube; el pago sigue habilitado con el resto', async () => {
    installStoreBackend({ cart: twoLines() });
    await post(select(ID_B, 'false'));
    const off = (await go()).doc;
    expect(mainText(off)).toContain(soles(UNIT_A * TWO));
    expect(mainText(off)).not.toContain(soles(UNIT_A * TWO + UNIT_B));
    expect(line(off, ID_B)?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('false');
    expect(control(off, 'Ir al pago')?.getAttribute('href')).toBe('/checkout');
    await post(select(ID_B, 'true'));
    const on2 = (await go()).doc;
    expect(mainText(on2)).toContain(soles(UNIT_A * TWO + UNIT_B));
    expect(line(on2, ID_B)?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked')).toBe('true');
  });

  test('desmarcar todo deshabilita «Ir al pago» y pide seleccionar', async () => {
    installStoreBackend({ cart: twoLines() });
    await post(select(ID_A, 'false'));
    await post(select(ID_B, 'false'));
    const { doc } = await go();
    expect(control(doc, 'Ir al pago')?.getAttribute('href')).toBeNull();
    expect(mainText(doc)).toContain('Selecciona al menos un reloj.');
  });

  test('quitar uno deja al otro; quitar todos deja el carrito vacío', async () => {
    installStoreBackend({ cart: twoLines() });
    await post(remove(ID_A));
    expect(line((await go()).doc, ID_A)).toBeNull();
    expect(line((await go()).doc, ID_B)).not.toBeNull();
    await post(remove(ID_B));
    expect(mainText((await go()).doc)).toContain('Tu carrito está vacío');
  });

  test('un reloj que se agota después de añadirlo se ve agotado y bloquea el pago hasta quitarlo o desmarcarlo', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    be.state.cart = { ...be.state.cart, items: (be.state.cart.items as Json[]).map((l) => (l.product_id === ID_B ? { ...l, status: 'out_of_stock', max_quantity: NONE } : l)), can_checkout: false };
    const { doc } = await go();
    expect(flat(text(line(doc, ID_B)))).toContain('Agotado por ahora. Quítalo o desmárcalo para continuar.');
    expect(control(doc, 'Ir al pago')?.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('POST · conflictos y errores del backend (RT-C4, RT-C6): la misma página, estado real y texto propio', () => {
  const lowStock = (): Json => cartOf(lineA({ quantity: TWO, max_quantity: THREE }), lineB());

  test('409 insufficient_stock: 409, «Solo quedan N unidades disponibles.» en un aviso warning y la cantidad no cambia', async () => {
    const be = installStoreBackend({ cart: lowStock() });
    const { res, doc, html } = await post(qty(ID_A, '4'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(warning(doc)).toContain(MSG_LOW_STOCK(THREE));
    expect(quantityOf(doc, ID_A)).toBe('2');
    expect(cacheIsNoStore(res)).toBe(true);
    expect(leaks(html)).toEqual([]);
    expect((be.state.cart.items as Json[]).find((l) => l.product_id === ID_A)?.quantity).toBe(TWO);
  });

  test.each([
    ['quantity_limit', { max_quantity: FIVE }, 'Puedes llevar como máximo 5 unidades de cada reloj.'],
    ['out_of_stock', { max_quantity: NONE }, 'Este reloj está agotado por ahora.'],
    ['insufficient_stock', { max_quantity: TWO }, 'Solo quedan 2 unidades disponibles.'],
    ['cart_full', { max_lines: MAX_LINES }, 'Tu carrito admite hasta 20 relojes distintos. Quita alguno para añadir otro.'],
  ])('409 %s → %s', async (code, details, message) => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.CONFLICT, code, details)) });
    const { res, doc, html } = await post(qty(ID_A, '5'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(warning(doc)).toContain(message);
    expect(leaks(html)).toEqual([]);
  });

  test('409 sin la cifra necesaria no pinta «undefined» ni «NaN»: usa el texto genérico', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.CONFLICT, 'insufficient_stock', null)) });
    const { res, doc, html } = await post(qty(ID_A, '5'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(html).not.toContain('undefined');
    expect(html).not.toContain('NaN');
    expect(mainText(doc)).toContain(MSG_CART_FAILED);
  });

  test('409 con un código desconocido no filtra el mensaje del backend', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.CONFLICT, 'codigo_nuevo', { x: ONE })) });
    const { res, html } = await post(qty(ID_A, '5'));
    expect([ST.CONFLICT, ST.UNPROCESSABLE, ST.UNAVAILABLE]).toContain(res.status);
    expect(leaks(html)).toEqual([]);
  });

  test('409 en select o remove también se traduce, sin 500', async () => {
    installStoreBackend({ cart: twoLines(), ...on('DELETE', () => apiErr(ST.CONFLICT, 'out_of_stock', { max_quantity: NONE })) });
    const { res, html } = await post(remove(ID_A));
    expect(res.status).toBeLessThan(ST.SERVER);
    expect(leaks(html)).toEqual([]);
  });

  test('422: estado 422 y «No pudimos completar la acción. Vuelve a intentarlo.»', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['body', 'quantity'], type: 'value_error', msg: 'MSG-DEL-BACKEND-QX' }])) });
    const { res, doc, html } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(mainText(doc)).toContain(MSG_ACTION_INVALID);
    expect(leaks(html)).toEqual([]);
  });

  test('5xx al escribir → 503 con el aviso de conexión', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.SERVER, 'internal_error')) });
    const { res, doc, html } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test('la red falla al escribir → 503 sin trazas', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    be.fetchMock.mockImplementation(async (_u: unknown, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return json(be.state.cart);
      throw new TypeError('fetch failed ECONNREFUSED');
    });
    const { res, html } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test('respuesta de escritura con forma inesperada → 503, nunca 500', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => json({ items: 'no' })) });
    const { res, html } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
  });

  test('401 al escribir: cierra la sesión y redirige al ingreso', async () => {
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.UNAUTHORIZED, 'unauthenticated')) });
    const { res } = await post(qty(ID_A, '3'));
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });

  test('no se escribe en la consola en ninguna ruta de error', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installStoreBackend({ cart: twoLines(), ...on('PATCH', () => apiErr(ST.CONFLICT, 'insufficient_stock', { max_quantity: TWO })) });
    await post(qty(ID_A, '5'));
    await post({ _action: 'qty', product_id: 'x' });
    expect(spies.map((s) => s.mock.calls.length)).toEqual(spies.map(() => NONE));
  });
});

describe('POST · lista cerrada de entrada (RT-C3): 400 sin llamar a la API ni devolver el valor', () => {
  const A = ID_A;
  const HOSTILE_FORMS: [string, [string, string][]][] = [
    ['sin _action', [['product_id', A], ['quantity', '2']]],
    ['_action desconocida', [['_action', 'wipe'], ['product_id', A]]],
    ['_action en mayúsculas', [['_action', 'QTY'], ['product_id', A], ['quantity', '2']]],
    ['_action vacía', [['_action', ''], ['product_id', A]]],
    ['_action de otra pantalla (to-cart)', [['_action', 'to-cart'], ['product_id', A]]],
    ['product_id no UUID', [['_action', 'remove'], ['product_id', 'abc']]],
    ['product_id con ruta', [['_action', 'remove'], ['product_id', '../../orders']]],
    ['product_id con consulta', [['_action', 'qty'], ['product_id', `${A}?x=1`], ['quantity', '2']]],
    ['product_id vacío', [['_action', 'qty'], ['product_id', ''], ['quantity', '2']]],
    ['quantity 0', [['_action', 'qty'], ['product_id', A], ['quantity', '0']]],
    ['quantity 6', [['_action', 'qty'], ['product_id', A], ['quantity', '6']]],
    ['quantity negativa', [['_action', 'qty'], ['product_id', A], ['quantity', '-1']]],
    ['quantity decimal', [['_action', 'qty'], ['product_id', A], ['quantity', '1.5']]],
    ['quantity en notación científica', [['_action', 'qty'], ['product_id', A], ['quantity', '1e1']]],
    ['quantity vacía', [['_action', 'qty'], ['product_id', A], ['quantity', '']]],
    ['quantity de texto', [['_action', 'qty'], ['product_id', A], ['quantity', 'dos']]],
    ['selected con otro valor', [['_action', 'select'], ['product_id', A], ['selected', 'yes']]],
    ['selected ausente', [['_action', 'select'], ['product_id', A]]],
    ['user_id extra', [['_action', 'remove'], ['product_id', A], ['user_id', SENTINEL]]],
    ['precio extra', [['_action', 'qty'], ['product_id', A], ['quantity', '2'], ['price', SENTINEL]]],
    ['total extra', [['_action', 'qty'], ['product_id', A], ['quantity', '2'], ['total', SENTINEL]]],
    ['unit_price extra', [['_action', 'select'], ['product_id', A], ['selected', 'true'], ['unit_price', SENTINEL]]],
    ['campo de otra acción (selected en qty)', [['_action', 'qty'], ['product_id', A], ['quantity', '2'], ['selected', 'true']]],
    ['campo de otra acción (quantity en remove)', [['_action', 'remove'], ['product_id', A], ['quantity', '2']]],
    ['quantity repetida', [['_action', 'qty'], ['product_id', A], ['quantity', '2'], ['quantity', '3']]],
    ['product_id repetido', [['_action', 'remove'], ['product_id', A], ['product_id', ID_B]]],
    ['_action repetida', [['_action', 'remove'], ['_action', 'qty'], ['product_id', A], ['quantity', '2']]],
    ['clave con prototipo', [['_action', 'remove'], ['product_id', A], ['__proto__', SENTINEL]]],
  ];

  test.each(HOSTILE_FORMS)('%s → 400, ninguna escritura y el valor no vuelve', async (_name, fields) => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res, html } = await post(fields);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.writes()).toEqual([]);
    expect(html).not.toContain(SENTINEL);
    expect(leaks(html)).toEqual([]);
  });

  // Decisión del Leader (opción B): «400 sin escrituras». Para pintar el error la página puede leer (GET), pero nunca escribir.
  test.each(HOSTILE_FORMS.slice(NONE, FIRST))('%s → 400 sin ninguna escritura (POST, PATCH ni DELETE); se permite leer para pintar', async (_name, fields) => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await post(fields);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  test('un archivo adjunto (multipart) en un campo → 400 sin llamar', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const body = new FormData();
    body.append('_action', 'remove');
    body.append('product_id', ID_A);
    body.append('adjunto', new File(['x'], 'x.txt', { type: 'text/plain' }));
    const { res } = await go({ method: 'POST', body, contentType: null });
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.writes()).toEqual([]);
  });

  test('un formulario multipart válido sí se procesa (es un formulario)', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const body = new FormData();
    body.append('_action', 'remove');
    body.append('product_id', ID_A);
    const { res } = await go({ method: 'POST', body, contentType: null });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.writes()).toHaveLength(ONE);
  });
});

describe('POST · origen, tipo de cuerpo y sesión (RT-C1, RT-C2)', () => {
  const valid = remove(ID_A);

  test.each([...FOREIGN_ORIGINS, null])('Origin %s → 403, sin cuerpo útil y sin llamar a la API', async (origin) => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res, html } = await post(valid, { origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
    expect(html).not.toContain('Aurelia');
    expect(html).not.toContain(ID_A);
  });

  test('el Origin propio pasa', async () => {
    installStoreBackend({ cart: twoLines() });
    expect((await post(valid)).res.status).toBe(ST.SEE_OTHER);
  });

  test.each([
    ['JSON', 'application/json', JSON.stringify({ _action: 'remove', product_id: ID_A })],
    ['texto plano', 'text/plain', 'remove'],
    ['JSON sin forma', 'application/json', '{'],
    ['tipo desconocido', 'application/octet-stream', 'x'],
    ['multipart sin límite', 'multipart/form-data', 'x'],
  ])('cuerpo %s → 415 y ninguna escritura', async (_n, contentType, body) => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await go({ method: 'POST', body, contentType });
    expect(res.status).toBe(ST.UNSUPPORTED);
    noWrites(be);
  });

  test('sin sesión: el POST redirige al ingreso sin tocar el backend', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    const { res } = await post(valid, { session: null });
    expect(isRedirect(res)).toBe(true);
    expect(locationOf(res).pathname + locationOf(res).search).toBe(LOGIN_NEXT);
    expect(be.calls).toHaveLength(NONE);
  });

  test('GET con una acción en la consulta no cambia nada (ninguna mutación por GET)', async () => {
    const be = installStoreBackend({ cart: twoLines() });
    await inSequence(['?_action=remove&product_id=' + ID_A, '?_action=qty&product_id=' + ID_A + '&quantity=5', '?selected=false'], (q) => go({ query: q }));
    noWrites(be);
  });
});
