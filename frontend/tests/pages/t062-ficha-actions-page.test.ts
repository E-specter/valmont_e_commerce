import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MSG_ACTION_INVALID, MSG_CART_FAILED, MSG_UNAVAILABLE, cartConflictMessage } from '../../src/lib/purchase/messages';
import { control, controls } from '../helpers/t060';
import {
  API_BASE, BEARER, CACHE_PUBLIC, FOREIGN_ORIGINS, ID_B, LEAKS, LOGIN, NO_STORE, PATH, PRODUCT_ID, SESSION, SLUG, ST, errorBody, expectInternalLocation, flat, installFicha, json, locationOf,
  product, renderFicha, serially, soles, supabaseMock, text, wishlistItem, wishlistOf, type FichaInit, type Json, type Sb,
} from '../helpers/t062';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-062 · ruta GET|POST /relojes/[slug] con la Container API y un backend de catálogo, carrito y lista de deseos simulado.
// El middleware no corre aquí: la sesión va en `locals` (`session: null` = anónimo). Orden del POST: 403 (Origin) → 415 → 400 (acción inválida o
// `product_id` ajeno, también anónimo) → sin sesión 303 a ingresar → la acción. «Sin llamar a la API» = ninguna llamada a /cart ni /wishlist.
const NONE = 0;
const ONE = 1;
const FIFTY = 50;
const SEVEN = 7;
const FIVE = 5;
const TWO = 2;
const MAX_LINES = 20;
const BAD_GATEWAY = 502;
const LEAD_DAYS = 14;
const SAVE = 'Guardar en lista de deseos';
const UNSAVE = 'Quitar de la lista de deseos';
const ADD = 'Añadir al carrito';
const MSG_GONE = 'Este reloj ya no está disponible.';
const SENTINEL = 'VALOR-CENTINELA-QX';
const HOSTILE_BACK = ['//evil.example', '//evil.example/x', 'https://evil.example', 'http://evil.example/x', 'javascript:alert(1)', '/\\evil.example', '/a\\b', 'data:text/html,x'];
const ANON = { session: null } as const;
type Kind = 'cart-add' | 'wishlist-add' | 'wishlist-remove';
const KINDS: Kind[] = ['cart-add', 'wishlist-add', 'wishlist-remove'];

let sb: Sb;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const go = (init: FichaInit = {}) => renderFicha(sb, init);
const act = (action: string, id: string = PRODUCT_ID, extra: Record<string, string> = {}): Record<string, string> => ({ _action: action, product_id: id, volver: PATH, ...extra });
const post = (fields: Record<string, string> | [string, string][], init: FichaInit = {}) => go({ method: 'POST', fields, ...init });
const on = (method: string, part: string, make: () => Response | never) => ({
  override: (c: { method: string; url: string }) => (c.method === method && c.url.includes(part) ? make() : undefined),
});
const alertOf = (doc: Document): string => flat(text(doc.querySelector('main [role="alert"]')));
const heart = (doc: Document) => control(doc, SAVE) ?? control(doc, UNSAVE);
const isGone = (doc: Document): boolean => doc.querySelector('h1') === null;
const leaked = (html: string): string[] => LEAKS.filter((w) => html.includes(w));
const rel = (c: { url: string }): string => c.url.replace(API_BASE, '');
const WRITE_OF: Record<Kind, [string, string]> = {
  'cart-add': ['POST', '/cart/items'],
  'wishlist-add': ['POST', '/wishlist/items'],
  'wishlist-remove': ['DELETE', `/wishlist/items/${PRODUCT_ID}`],
};

describe('POST · seguridad de entrada', () => {
  test.each(KINDS)('%s con Origin ajeno, «null» o ausente → 403, private, no-store y nada se escribe', async (kind) => {
    const be = installFicha();
    const origins: (string | null)[] = [...FOREIGN_ORIGINS, null];
    await serially(origins, async (origin) => {
      const { res, html } = await post(act(kind), { origin });
      expect(res.status, `Origin ${origin}`).toBe(ST.FORBIDDEN);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
      expect(leaked(html)).toEqual([]);
    });
    expect(be.store()).toEqual([]);
  });

  test.each(KINDS)('%s con cuerpo que no es un formulario → 415 sin tocar cart ni wishlist', async (kind) => {
    const be = installFicha();
    const body = JSON.stringify(act(kind));
    await serially(['application/json', 'text/plain', null], async (contentType) => {
      const { res } = await post([], { body, contentType });
      expect(res.status, String(contentType)).toBe(ST.UNSUPPORTED);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
    });
    expect(be.store()).toEqual([]);
  });

  const BAD: [string, Record<string, string> | [string, string][]][] = [
    ['_action desconocida', act('wipe')],
    ['_action de la lista de deseos (remove)', act('remove')],
    ['_action de la lista de deseos (to-cart)', act('to-cart')],
    ['_action en mayúsculas', act('CART-ADD')],
    ['_action vacía', act('')],
    ['sin _action', { product_id: PRODUCT_ID, volver: PATH }],
    ['sin product_id', { _action: 'cart-add', volver: PATH }],
    ['product_id que no es UUID', act('cart-add', 'tourbillon-aurora')],
    ['product_id con ruta', act('cart-add', `${PRODUCT_ID}/../x`)],
    ['product_id con SQL', act('wishlist-add', "' OR 1=1 --")],
    ['product_id vacío', act('wishlist-remove', '')],
    ['clave extra user_id', act('cart-add', PRODUCT_ID, { user_id: ID_B })],
    ['clave extra price', act('cart-add', PRODUCT_ID, { price: '1' })],
    ['clave extra quantity', act('cart-add', PRODUCT_ID, { quantity: '5' })],
    ['clave extra total', act('wishlist-add', PRODUCT_ID, { total: '1' })],
    ['clave extra next', act('wishlist-add', PRODUCT_ID, { next: '/x' })],
    ['_action repetida', [['_action', 'cart-add'], ['_action', 'wishlist-add'], ['product_id', PRODUCT_ID]]],
    ['product_id repetido', [['_action', 'cart-add'], ['product_id', PRODUCT_ID], ['product_id', PRODUCT_ID]]],
    ['volver repetido', [['_action', 'cart-add'], ['product_id', PRODUCT_ID], ['volver', PATH], ['volver', PATH]]],
  ];

  test.each(BAD)('%s → 400, private, no-store, sin escrituras ni llamadas a /cart', async (_name, fields) => {
    const be = installFicha();
    const { res, html, doc } = await post(fields);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.writes()).toEqual([]);
    expect(be.storeActions().some((c) => c.url.includes('/cart'))).toBe(false); // la cabecera (T-154) lee GET /cart: no cuenta como acción
    expect(leaked(html)).toEqual([]);
    expect(isGone(doc)).toBe(false);
    expect(alertOf(doc)).toBe(MSG_ACTION_INVALID);
  });

  test('un anónimo con una acción inválida recibe 400, no la redirección a ingresar', async () => {
    const be = installFicha();
    const { res } = await post(act('wipe'), ANON);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.store()).toEqual([]);
  });

  test.each(KINDS)('%s con el product_id de OTRO reloj → 400 y ninguna escritura (una ficha no actúa sobre otro reloj)', async (kind) => {
    const be = installFicha();
    const { res } = await post(act(kind, ID_B));
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.writes()).toEqual([]);
    expect(JSON.stringify(be.calls.map((c) => c.body))).not.toContain(ID_B);
  });

  test('el product_id ajeno también se rechaza sin sesión (sin redirección ni llamadas a /cart y /wishlist)', async () => {
    const be = installFicha();
    const { res } = await post(act('wishlist-add', ID_B), ANON);
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.store()).toEqual([]);
  });

  test('la identidad sale de la sesión: ninguna escritura lleva user_id ni precio; el Bearer es el de la sesión; ?user_id= se ignora', async () => {
    const be = installFicha();
    await serially(KINDS, async (kind) => {
      await post(act(kind), { query: '?user_id=c0ffee00-1234-4abc-8def-0123456789ab&price=1' });
    });
    expect(be.writes()).toHaveLength(KINDS.length);
    const keysOf: Record<string, string[]> = { '/cart/items': ['product_id', 'quantity'], '/wishlist/items': ['product_id'] };
    be.writes().forEach((c) => {
      expect(c.auth).toBe(`Bearer ${BEARER}`);
      expect(Object.keys(c.body ?? {}).sort()).toEqual(keysOf[rel(c)] ?? []);
      ['user_id', 'price', 'total'].forEach((w) => expect(JSON.stringify(c.body ?? {})).not.toContain(w));
    });
    expect(be.calls.map((c) => c.url).join(' ')).not.toContain('c0ffee00');
  });

  test('ninguna acción por GET: ?_action=cart-add&product_id=… no escribe nada', async () => {
    const be = installFicha();
    const { res } = await go({ query: `?_action=cart-add&product_id=${PRODUCT_ID}` });
    expect(res.status).toBe(ST.OK);
    expect(be.writes()).toEqual([]);
  });
});

describe('POST · volver hostil', () => {
  test.each(HOSTILE_BACK)('volver=%j se ignora: la redirección sigue en la ficha', async (volver) => {
    installFicha();
    await serially(['wishlist-add', 'wishlist-remove'], async (kind) => {
      const { res } = await post(act(kind, PRODUCT_ID, { volver }));
      expect(res.status).toBe(ST.SEE_OTHER);
      expect(expectInternalLocation(res).pathname).toBe(PATH);
    });
  });

  test.each(HOSTILE_BACK)('volver=%j con cart-add: el destino sigue siendo /carrito', async (volver) => {
    installFicha();
    const { res } = await post(act('cart-add', PRODUCT_ID, { volver }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`/carrito?agregado=${PRODUCT_ID}`);
  });

  test.each(HOSTILE_BACK)('volver=%j sin sesión: el next de ingresar sigue siendo la ficha', async (volver) => {
    installFicha();
    const { res } = await post(act('cart-add', PRODUCT_ID, { volver }), ANON);
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(LOGIN);
  });

  test.each(['wishlist-add', 'wishlist-remove'] as const)('%s con volver = la propia ficha → 303 a la ficha con ?deseos=', async (kind) => {
    installFicha();
    const { res } = await post(act(kind));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`${PATH}?deseos=${kind === 'wishlist-add' ? 'guardado' : 'quitado'}`);
  });

  const OTHER_ROUTES = [`/relojes?marca=x#reloj-${SLUG}`, '/relojes', '/relojes?category=clasica&page=2', '/relojes?q=aurora#reloj-x'];
  test.each(OTHER_ROUTES)('volver = otra ruta interna %j → 303 a esa ruta tal cual, sin ?deseos= (T-155)', async (volver) => {
    const be = installFicha({ wishlist: wishlistOf([wishlistItem({ product_id: PRODUCT_ID })]) });
    await serially(['wishlist-add', 'wishlist-remove'] as const, async (kind) => {
      const { res } = await post(act(kind, PRODUCT_ID, { volver }));
      expect(res.status, kind).toBe(ST.SEE_OTHER);
      expect(res.headers.get('location'), kind).toBe(volver);
      expect(res.headers.get('location') ?? '').not.toContain('deseos=');
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
    });
    expect(be.writes().map((c) => c.method)).toEqual(['POST', 'DELETE']);
  });

  test('volver = otra ruta interna no cambia lo que se escribe: sigue siendo este reloj', async () => {
    const be = installFicha();
    await post(act('wishlist-add', PRODUCT_ID, { volver: '/relojes?marca=x' }));
    expect(be.writes()[NONE].body).toEqual({ product_id: PRODUCT_ID });
    expect(be.state.wishlist.items as Json[]).toHaveLength(ONE);
  });

  test('un fallo con volver = otra ruta interna no redirige: la ficha responde con su error', async () => {
    installFicha({ ...on('POST', '/wishlist/items', () => errorBody(ST.CONFLICT, 'wishlist_full', { max_items: SEVEN })) });
    const { res, doc } = await post(act('wishlist-add', PRODUCT_ID, { volver: '/relojes?marca=x' }));
    expect(res.status).toBe(ST.CONFLICT);
    expect(res.headers.get('location')).toBeNull();
    expect(alertOf(doc)).toContain(`máximo ${SEVEN}`);
  });
});

describe('POST · sin sesión', () => {
  test.each(KINDS)('%s → 303 a /ingresar?next=<ficha>, private, no-store y ninguna llamada a /cart ni /wishlist', async (kind) => {
    const be = installFicha();
    const { res, html } = await post(act(kind), ANON);
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(LOGIN);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.store()).toEqual([]);
    expect(html).toBe('');
  });

  test('con sesión ausente de locals (undefined) el comportamiento es el mismo', async () => {
    const be = installFicha();
    const { res } = await post(act('cart-add'), { session: undefined });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(LOGIN);
    expect(be.store()).toEqual([]);
  });

  test('Origin ajeno sin sesión también es 403 (antes de ingresar)', async () => {
    const be = installFicha();
    const { res } = await post(act('cart-add'), { ...ANON, origin: 'https://evil.example' });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.store()).toEqual([]);
  });
});

describe('POST · ramas con sesión', () => {
  test('cart-add → addToCart(id, 1) con cuerpo exacto y 303 a /carrito?agregado=<id>', async () => {
    const be = installFicha();
    const { res } = await post(act('cart-add'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`/carrito?agregado=${PRODUCT_ID}`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.writes()).toHaveLength(ONE);
    expect(be.writes()[NONE]).toMatchObject({ method: 'POST', body: { product_id: PRODUCT_ID, quantity: ONE } });
    expect(be.writes()[NONE].url.endsWith('/cart/items')).toBe(true);
  });

  test('añadir dos veces suma la cantidad en el servidor (la página no calcula nada)', async () => {
    const be = installFicha();
    await post(act('cart-add'));
    await post(act('cart-add'));
    expect(be.writes()).toHaveLength(TWO);
    expect((be.state.cart.items as Json[]).map((l) => l.quantity)).toEqual([TWO]);
  });

  test('wishlist-add → POST /wishlist/items {product_id} y 303 a la ficha con ?deseos=guardado', async () => {
    const be = installFicha();
    const { res } = await post(act('wishlist-add'));
    expect(res.status).toBe(ST.SEE_OTHER);
    const to = locationOf(res);
    expect(to.pathname).toBe(PATH);
    expect(to.searchParams.get('deseos')).toBe('guardado');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.writes().map((c) => [c.method, rel(c), c.body])).toEqual([['POST', '/wishlist/items', { product_id: PRODUCT_ID }]]);
  });

  test('guardar dos veces no duplica (idempotente)', async () => {
    const be = installFicha();
    expect((await post(act('wishlist-add'))).res.status).toBe(ST.SEE_OTHER);
    expect((await post(act('wishlist-add'))).res.status).toBe(ST.SEE_OTHER);
    expect(be.state.wishlist.items as Json[]).toHaveLength(ONE);
  });

  test('wishlist-remove → DELETE /wishlist/items/<id> y 303 con ?deseos=quitado', async () => {
    const be = installFicha({ wishlist: wishlistOf([wishlistItem({ product_id: PRODUCT_ID })]) });
    const { res } = await post(act('wishlist-remove'));
    expect(res.status).toBe(ST.SEE_OTHER);
    const to = locationOf(res);
    expect(to.pathname).toBe(PATH);
    expect(to.searchParams.get('deseos')).toBe('quitado');
    expect(be.writes().map((c) => `${c.method} ${rel(c)}`)).toEqual([`DELETE /wishlist/items/${PRODUCT_ID}`]);
    expect(be.state.wishlist.items as Json[]).toHaveLength(NONE);
  });

  test.each([ST.NOT_FOUND, ST.UNPROCESSABLE])('quitar un reloj que ya no está (%i) cuenta como éxito', async (status) => {
    installFicha({ ...on('DELETE', '/wishlist/items/', () => errorBody(status, 'not_found')) });
    const { res } = await post(act('wishlist-remove'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(locationOf(res).searchParams.get('deseos')).toBe('quitado');
  });

  test.each([
    ['quantity_limit', { max_quantity: FIVE }],
    ['insufficient_stock', { max_quantity: TWO }],
    ['out_of_stock', { max_quantity: NONE }],
    ['cart_full', { max_lines: MAX_LINES }],
  ])('cart-add con 409 %s → la ficha con status 409 y el texto de cartConflictMessage', async (code, details) => {
    installFicha({ ...on('POST', '/cart/items', () => errorBody(ST.CONFLICT, code, details)) });
    const { res, doc, html } = await post(act('cart-add'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(alertOf(doc)).toBe(cartConflictMessage({ code, ...details }));
    expect(isGone(doc)).toBe(false);
    expect(leaked(html)).toEqual([]);
  });

  test('cart-add con otro 409 → MSG_CART_FAILED', async () => {
    installFicha({ ...on('POST', '/cart/items', () => errorBody(ST.CONFLICT, 'algo_raro')) });
    const { res, doc } = await post(act('cart-add'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(alertOf(doc)).toBe(MSG_CART_FAILED);
  });

  test('wishlist-add con 409 wishlist_full → «Tu lista de deseos está llena (máximo N). …» con N del servidor', async () => {
    installFicha({ ...on('POST', '/wishlist/items', () => errorBody(ST.CONFLICT, 'wishlist_full', { max_items: SEVEN })) });
    const { res, doc } = await post(act('wishlist-add'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(alertOf(doc)).toBe(`Tu lista de deseos está llena (máximo ${SEVEN}). Quita alguno para guardar otro.`);
  });

  test('wishlist-add con otro 409 → MSG_ACTION_INVALID', async () => {
    installFicha({ ...on('POST', '/wishlist/items', () => errorBody(ST.CONFLICT, 'algo_raro')) });
    const { res, doc } = await post(act('wishlist-add'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(alertOf(doc)).toBe(MSG_ACTION_INVALID);
  });

  test('con la lista llena de verdad, el servidor simulado devuelve wishlist_full y la ficha lo traduce', async () => {
    const items = Array.from({ length: FIVE }, (_, i) => wishlistItem({ product_id: `0000000${i}-0000-4000-8000-000000000000` }));
    installFicha({ wishlist: wishlistOf(items, FIVE) });
    const { res, doc } = await post(act('wishlist-add'));
    expect(res.status).toBe(ST.CONFLICT);
    expect(alertOf(doc)).toContain(`máximo ${FIVE}`);
  });

  test.each(['cart-add', 'wishlist-add'] as const)('%s con 422 → «Este reloj ya no está disponible.»', async (kind) => {
    installFicha({ ...on('POST', kind === 'cart-add' ? '/cart/items' : '/wishlist/items', () => errorBody(ST.UNPROCESSABLE, 'validation_error')) });
    const { res, doc, html } = await post(act(kind));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(alertOf(doc)).toBe(MSG_GONE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(leaked(html)).toEqual([]);
  });

  test.each(KINDS)('%s con 401 → sesión cerrada y 302 a ingresar con next=<ficha>', async (kind) => {
    installFicha({ ...on(WRITE_OF[kind][NONE], WRITE_OF[kind][ONE], () => errorBody(ST.UNAUTHORIZED, 'unauthorized')) });
    const { res } = await post(act(kind));
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each(KINDS)('%s con 500 → 503 con MSG_UNAVAILABLE, sin trazas ni textos del backend', async (kind) => {
    installFicha({ ...on(WRITE_OF[kind][NONE], WRITE_OF[kind][ONE], () => errorBody(ST.SERVER, 'internal_error')) });
    const { res, doc, html } = await post(act(kind));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(alertOf(doc)).toBe(MSG_UNAVAILABLE);
    expect(leaked(html)).toEqual([]);
    expect(isGone(doc)).toBe(false);
  });

  test.each(KINDS)('%s con la red caída → 503 sin filtrar el motivo', async (kind) => {
    installFicha({
      ...on(WRITE_OF[kind][NONE], WRITE_OF[kind][ONE], () => {
        throw new TypeError('fetch failed');
      }),
    });
    const { res, doc, html } = await post(act(kind));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(alertOf(doc)).toBe(MSG_UNAVAILABLE);
    expect(leaked(html)).toEqual([]);
  });

  test.each(KINDS)('%s con una respuesta que no cumple el contrato (invalid_response) → 503', async (kind) => {
    installFicha({ ...on(WRITE_OF[kind][NONE], WRITE_OF[kind][ONE], () => json({ unexpected: SENTINEL })) });
    const { res, doc, html } = await post(act(kind));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(alertOf(doc)).toBe(MSG_UNAVAILABLE);
    expect(html).not.toContain(SENTINEL);
  });

  test('tras un 409 o un 503 la ficha vuelve a leer la lista (una llamada) y pinta el corazón del servidor', async () => {
    const be = installFicha({
      wishlist: wishlistOf([wishlistItem({ product_id: PRODUCT_ID })]),
      ...on('POST', '/cart/items', () => errorBody(ST.CONFLICT, 'quantity_limit', { max_quantity: FIVE })),
    });
    const { doc } = await post(act('cart-add'));
    // La página lee la lista una vez; con sesión, la cabecera (T-154) lee la suya: como máximo dos, nunca más.
    expect(be.wishReads().length).toBeGreaterThanOrEqual(ONE);
    expect(be.wishReads().length).toBeLessThanOrEqual(TWO);
    expect(control(doc, UNSAVE)?.getAttribute('aria-pressed')).toBe('true');
  });

  test('el aviso ?deseos= no se lee en un POST', async () => {
    installFicha();
    const { doc } = await post(act('wipe'), { query: '?deseos=guardado' });
    expect(doc.querySelectorAll('main [role="status"]')).toHaveLength(NONE);
  });
});

describe('POST · fallos del catálogo', () => {
  test('getProduct falla (500) → página de error 502 sin ejecutar ninguna acción', async () => {
    const be = installFicha({ ...on('GET', '/catalog/products/', () => errorBody(ST.SERVER, 'internal_error')) });
    await serially(KINDS, async (kind) => {
      const { res, html } = await post(act(kind));
      expect(res.status, kind).toBe(BAD_GATEWAY);
      expect(html).toContain('No pudimos cargar este reloj');
      expect(leaked(html)).toEqual([]);
    });
    expect(be.storeActions()).toEqual([]);
  });

  test('un reloj que no existe → 404 y ninguna acción', async () => {
    const be = installFicha();
    const { res } = await post(act('cart-add'), { slug: 'no-existe' });
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.storeActions()).toEqual([]);
  });
});

describe('GET · caché y corazón', () => {
  test('anónima: sigue siendo pública, con Vary: Cookie, sin llamar a /wishlist ni /cart y sin datos del usuario', async () => {
    const be = installFicha();
    const { res, html, doc } = await go({ ...ANON });
    expect(res.status).toBe(ST.OK);
    expect(res.headers.get('cache-control')).toBe(CACHE_PUBLIC);
    expect((res.headers.get('vary') ?? '').toLowerCase()).toContain('cookie');
    expect(be.store()).toEqual([]);
    expect(be.seen()).toEqual([expect.stringContaining('GET /catalog/products/')]);
    [SESSION.email as string, BEARER, SESSION.userId as string].forEach((secret) => expect(html).not.toContain(secret));
    expect(control(doc, SAVE)?.getAttribute('aria-pressed')).toBe('false');
    expect(control(doc, ADD)).toBeDefined();
  });

  test('anónima: dos lecturas dan el mismo HTML de ficha (no hay nada por usuario)', async () => {
    installFicha({ wishlist: wishlistOf([wishlistItem({ product_id: PRODUCT_ID })]) });
    const a = await go({ ...ANON });
    const b = await go({ ...ANON });
    expect(a.html).toBe(b.html);
    expect(a.doc.querySelector('[aria-pressed="true"]')).toBeNull();
  });

  test('con sesión: private, no-store (nunca public), una sola lectura de /wishlist con el Bearer de la sesión', async () => {
    const be = installFicha();
    const { res } = await go();
    expect(res.status).toBe(ST.OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(res.headers.get('cache-control')).not.toContain('public');
    expect(be.wishReads().length).toBeGreaterThanOrEqual(ONE); // la de la página (+ la de la cabecera de T-154, aceptada: TC-3)
    expect(be.wishReads().length).toBeLessThanOrEqual(TWO);
    be.wishReads().forEach((c) => expect(c.auth).toBe(`Bearer ${BEARER}`));
    expect(be.writes()).toEqual([]);
  });

  test('con sesión y el reloj guardado: corazón aria-pressed=true con «Quitar de la lista de deseos»', async () => {
    installFicha({ wishlist: wishlistOf([wishlistItem({ product_id: PRODUCT_ID })]) });
    const { doc } = await go();
    expect(control(doc, UNSAVE)?.getAttribute('aria-pressed')).toBe('true');
    expect(control(doc, SAVE)).toBeUndefined();
  });

  test('con sesión y otro reloj guardado: el corazón de este sigue sin marcar', async () => {
    installFicha({ wishlist: wishlistOf([wishlistItem({ product_id: ID_B })]) });
    const { doc } = await go();
    expect(control(doc, SAVE)?.getAttribute('aria-pressed')).toBe('false');
  });

  test('la lista del servidor decide: el cliente no puede forzar el corazón por la URL', async () => {
    installFicha();
    const { doc } = await go({ query: `?inWishlist=true&deseos=guardado&product_id=${PRODUCT_ID}` });
    expect(control(doc, SAVE)?.getAttribute('aria-pressed')).toBe('false');
  });

  test.each([
    ['500', () => errorBody(ST.SERVER, 'internal_error')],
    ['503', () => errorBody(ST.UNAVAILABLE, 'unavailable')],
    ['respuesta inválida', () => json({ items: 'no' })],
  ])('getWishlist falla (%s): la ficha se pinta (200) con el corazón sin marcar y sin alertas', async (_n, make) => {
    installFicha({ wishlist: wishlistOf([wishlistItem({ product_id: PRODUCT_ID })]), ...on('GET', '/wishlist', make) });
    const { res, doc, html } = await go();
    expect(res.status).toBe(ST.OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(isGone(doc)).toBe(false);
    expect(control(doc, SAVE)?.getAttribute('aria-pressed')).toBe('false');
    expect(control(doc, ADD)).toBeDefined();
    expect(doc.querySelectorAll('main [role="alert"]')).toHaveLength(NONE);
    expect(leaked(html)).toEqual([]);
  });

  test('getWishlist con 401: la sesión ya no es válida → se cierra y 302 a ingresar con next=<ficha>', async () => {
    installFicha({ ...on('GET', '/wishlist', () => errorBody(ST.UNAUTHORIZED, 'unauthorized')) });
    const { res } = await go();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.signOut).toHaveBeenCalled();
  });

  test('getWishlist con la red caída: la ficha se pinta con el corazón sin marcar', async () => {
    installFicha({
      ...on('GET', '/wishlist', () => {
        throw new TypeError('fetch failed');
      }),
    });
    const { res, doc, html } = await go();
    expect(res.status).toBe(ST.OK);
    expect(heart(doc)?.getAttribute('aria-pressed')).toBe('false');
    expect(leaked(html)).toEqual([]);
  });

  test.each(['guardado', 'quitado'])('?deseos=%s en un GET con sesión → aviso role=status', async (value) => {
    installFicha();
    const { doc } = await go({ query: `?deseos=${value}` });
    expect(doc.querySelectorAll('main [role="status"]').length).toBeGreaterThanOrEqual(ONE);
  });

  test.each(['', SENTINEL, 'GUARDADO', '<script id="pwn">1</script>', 'guardado,quitado', '../x'])('?deseos=%j no pinta ningún aviso ni refleja el valor', async (value) => {
    installFicha();
    const { doc, html } = await go({ query: `?deseos=${encodeURIComponent(value)}` });
    expect(doc.querySelectorAll('main [role="status"]')).toHaveLength(NONE);
    expect(doc.querySelector('#pwn')).toBeNull();
    if (value.length > NONE) expect(html).not.toContain(value);
  });
});

describe('GET · disponibilidad y precio', () => {
  const PRICE = 8_450_000;

  test.each([
    ['con sesión', {}],
    ['anónimo', ANON],
  ])('%s · agotado: botón «Agotado» deshabilitado, corazón activo y precio visible', async (_n, init) => {
    installFicha({ product: product({ availability: { status: 'out_of_stock', lead_time_days: null } }) });
    const { doc } = await go(init);
    expect(control(doc, ADD)).toBeUndefined();
    const soldOut = [...doc.querySelectorAll('main button')].find((b) => flat(text(b)) === 'Agotado');
    expect(soldOut?.hasAttribute('disabled')).toBe(true);
    expect(heart(doc)?.hasAttribute('disabled')).toBe(false);
    expect(flat(text(doc.querySelector('main')))).toContain(soles(PRICE));
  });

  test('bajo pedido: se puede añadir y la disponibilidad dice el plazo', async () => {
    installFicha({ product: product({ availability: { status: 'on_request', lead_time_days: LEAD_DAYS } }) });
    const { doc } = await go();
    const add = control(doc, ADD) as HTMLElement;
    expect(add).toBeDefined();
    expect(add.hasAttribute('disabled')).toBe(false);
    expect(flat(text(doc.querySelector('main')))).toContain(`Bajo pedido, entrega estimada en ${LEAD_DAYS} días`);
  });

  test('en stock: un solo «Añadir al carrito» y un solo corazón', async () => {
    installFicha();
    const { doc } = await go();
    expect(controls(doc, ADD)).toHaveLength(ONE);
    expect(doc.querySelectorAll('main [aria-pressed]')).toHaveLength(ONE);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
  });

  test('la ficha por GET con sesión llama a lo mínimo: producto y lista, nada más', async () => {
    const be = installFicha();
    await go();
    const seen = be.seen();
    expect(seen.filter((s) => s !== 'GET /cart' && s !== 'GET /wishlist')).toEqual([`GET /catalog/products/${SLUG}`]);
    expect(seen.filter((s) => s === 'GET /cart')).toHaveLength(ONE); // cabecera (T-154)
    expect(seen.filter((s) => s === 'GET /wishlist').length).toBeLessThanOrEqual(TWO); // página + cabecera
  });
});
