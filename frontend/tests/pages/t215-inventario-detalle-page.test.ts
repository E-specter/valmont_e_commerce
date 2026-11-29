import { App } from 'astro/app';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import NoAccess from '../../src/pages/admin/sin-permiso.astro';
import Unavailable from '../../src/pages/admin/no-disponible.astro';
import Detail from '../../src/pages/admin/inventario/[product_id].astro';
import { MOVEMENT_KIND_LABEL, MSG_INV_INSUFFICIENT, MSG_INV_NO_CHANGE, MSG_INV_NOTE_REQUIRED, MSG_INV_STOCK_RESERVED, STOCK_STATUS_LABEL } from '../../src/lib/admin/inventory';
import type { MovementInputKind } from '../../src/lib/api/admin-inventory';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION, USER_ID, inSequence, json } from '../helpers/t129';
import { STOCK_PATH } from '../helpers/t212';
import {
  ACTOR_ID, AVAILABLE, BACKEND_MSG, DETAIL_PATH, NAME, ON_HAND, ORDER_ID, OTHER_PRODUCT_ID, PRODUCT_ID, RESERVED, SKU, THRESHOLD,
  detailOf, installDetailBackend, movement, type DetailBackend,
} from '../helpers/t215';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-215 · ruta GET|POST /admin/inventario/[product_id] con la Container API y un backend de identity + inventory simulado que aplica las reglas
// del servidor (R5, R6, R9). Las páginas de destino (/404, sin permiso, no disponible) son las reales: se ve el estado que vería el usuario.
// De extremo a extremo (sesión real, diálogo, foco, teclado) se prueba en el E2E.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const SIXTEEN = 16;
const NINETY_NINE = 99;
const NOTE_LIMIT = 500;
const LONG_VOLVER = 300;
const ECHO_MAX = 20;
const DECIMAL = 1.5;
const COUNTED = 12;
const SHORT_ID = 8;
const MAX_URL_LEN = 600;
const COST = 987_001_337;
const FOUND = ST.FOUND;
const SEE_OTHER = ST.SEE_OTHER;
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://localhost:4321.evil.example', 'http://127.0.0.1:4321', 'https://localhost:4321'];
const LIST_KEYS = ['page', 'q', 'status'];
const HOSTILE = '<img src=x onerror=alert(1)><script id="pwn">window.__pwn=1</script>';
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const KINDS: readonly MovementInputKind[] = ['entrada', 'ajuste_inventario', 'merma', 'devolucion'];
const MINUS = '−';
const BAD_IDS = ['abc', '123', '..', '../../catalogo', `${PRODUCT_ID}x`, `x${PRODUCT_ID}`, `${PRODUCT_ID}/x`, PRODUCT_ID.slice(NONE, -ONE), PRODUCT_ID.replaceAll('-', ''), '%00', '<script>', 'null'];
const BAD_QUANTITIES = ['', ' ', 'abc', '-1', '1.5', '1e3', '0x10', '١٢', '12345678901', '2147483648', '1,5', '+3', HOSTILE];

type Init = {
  method?: string;
  query?: string;
  fields?: Record<string, string>;
  origin?: string | null;
  session?: unknown;
  body?: string;
  contentType?: string;
  cookie?: string;
};
let signOut: ReturnType<typeof vi.fn>;

async function renderPage(id: string, init: Init = {}) {
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET';
  const body = hasBody ? (init.body ?? new URLSearchParams(init.fields ?? {}).toString()) : undefined;
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  const headers: Record<string, string> = {
    cookie: init.cookie ?? COOKIE_HEADER,
    ...(hasBody ? { 'content-type': init.contentType ?? 'application/x-www-form-urlencoded' } : {}),
    ...(hasBody && origin !== null ? { origin } : {}),
  };
  const request = new Request(`${ORIGIN}/admin/inventario/${encodeURIComponent(id)}${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  container.insertPageRoute('/admin/sin-permiso', NoAccess);
  container.insertPageRoute('/admin/no-disponible', Unavailable);
  const session = 'session' in init ? init.session : SESSION;
  const res = await container.renderToResponse(Detail, {
    request,
    params: { product_id: id },
    locals: { session, supabase: { auth: { signOut } } } as never,
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
type Rendered = Awaited<ReturnType<typeof renderPage>>;
const get = (init: Init = {}, id = PRODUCT_ID) => renderPage(id, init);
const post = (fields: Record<string, string>, init: Init = {}, id = PRODUCT_ID) => renderPage(id, { method: 'POST', fields, ...init });

/** Sigue una redirección como un navegador: misma ruta y consulta de `Location`. */
const follow = (res: Response, init: Init = {}): Promise<Rendered> => {
  const target = new URL(res.headers.get('location') ?? '/', ORIGIN);
  return renderPage(decodeURIComponent(target.pathname.split('/').pop() ?? ''), { ...init, query: target.search });
};

const main = (d: Document): string => text(d.querySelector('main'));
const input = (d: Document, name: string): HTMLInputElement | null => d.querySelector(`main input[name="${name}"]`);
const noteField = (d: Document): HTMLTextAreaElement | null => d.querySelector('main textarea[name="note"]');
const checkedKind = (d: Document): string[] => [...d.querySelectorAll('main input[type="radio"][name="kind"]')].filter((r) => r.hasAttribute('checked')).map((r) => r.getAttribute('value') ?? '');
const rows = (d: Document): Element[] => [...d.querySelectorAll('main tbody tr')];
const link = (d: Document, label: string): HTMLAnchorElement | undefined => [...d.querySelectorAll('a')].find((a) => text(a) === label) as HTMLAnchorElement | undefined;
const alerts = (d: Document): string => [...d.querySelectorAll('main [role="alert"]')].map((a) => text(a)).join(' | ');
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const describedText = (d: Document, el: Element | null): string =>
  (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => text(d.querySelector(`[id="${id}"]`))).join(' ');
const redirectsToLogin = (res: Response): boolean => res.status === FOUND && (res.headers.get('location') ?? '').startsWith('/ingresar?next=');
const writes = (be: DetailBackend) => be.nonGets();
const conflictText = (base: string, onHand: number, reserved: number): string => `${base} En almacén: ${onHand}; reservado: ${reserved}.`;

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin/inventario/[product_id] · lectura', () => {
  test('200: un h1 con el nombre del reloj, noindex, respuesta privada y una tabla con caption', async () => {
    installDetailBackend({ start: { movements: [movement()] } });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toContain(NAME);
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(text(doc.querySelector('main table caption'))).not.toBe('');
  });

  test('pide /identity/me, el detalle de ESE reloj y los ajustes (umbral), todo GET con el Bearer de la sesión', async () => {
    const be = installDetailBackend();
    await get();
    expect(be.calls[NONE].url.pathname).toBe('/api/v1/identity/me');
    expect(be.reads()).toHaveLength(ONE);
    expect(be.settingsReads()).toHaveLength(ONE);
    expect(be.calls).toHaveLength(THREE);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.nonGets()).toHaveLength(NONE);
    expect(be.others()).toHaveLength(NONE);
  });

  test('el id de la ruta se usa tal cual; la identidad sale de la sesión, nunca de la URL', async () => {
    const be = installDetailBackend();
    await get({ query: `?user_id=${OTHER_PRODUCT_ID}&product_id=${OTHER_PRODUCT_ID}&actor_id=${OTHER_PRODUCT_ID}` });
    expect(be.calls.map((c) => c.url.href).some((u) => u.includes(OTHER_PRODUCT_ID))).toBe(false);
  });

  test('cifras tal como llegan (available a propósito distinto de on_hand − reserved), disponibilidad y SKU', async () => {
    installDetailBackend({
      detail: () => json(detailOf({ status: 'low_stock' })),
    });
    const { doc } = await get();
    const t = main(doc);
    [String(ON_HAND), String(RESERVED), String(AVAILABLE), SKU, STOCK_STATUS_LABEL.low_stock, String(THRESHOLD)].forEach((part) => expect(t, part).toContain(part));
    expect(t).not.toContain(String(ON_HAND - RESERVED));
  });

  test.each(['published', 'draft'] as const)('el estado de publicación (%s) se dice con texto', async (product_status) => {
    installDetailBackend({ detail: () => json(detailOf({ product_status })) });
    const label = product_status === 'draft' ? 'Borrador' : 'Publicado';
    expect(main((await get()).doc)).toContain(label);
  });

  test('«Editar producto» lleva a /admin/productos/{id} y hay un enlace de vuelta a /admin/inventario', async () => {
    installDetailBackend();
    const { doc } = await get();
    expect(link(doc, 'Editar producto')?.getAttribute('href')).toBe(`/admin/productos/${PRODUCT_ID}`);
    const back = [...doc.querySelectorAll('main a')].find((a) => new URL(a.getAttribute('href') ?? '', ORIGIN).pathname === '/admin/inventario');
    expect(back).toBeDefined();
  });

  test('el menú marca «Inventario» como página actual', async () => {
    installDetailBackend();
    const { doc } = await get();
    const current = [...doc.querySelectorAll('nav [aria-current="page"]')].map((a) => text(a));
    expect(current.some((t) => t.includes('Inventario'))).toBe(true);
  });

  test('el historial va en el orden recibido, con motivo, signo, stock final, nota y actor abreviado', async () => {
    const movements = [
      movement({ kind: 'merma', quantity_delta: -TWO, on_hand_after: ON_HAND, note: 'Pieza dañada', actor_id: ACTOR_ID, created_at: '2026-11-28T14:05:00Z' }),
      movement({ kind: 'entrada', quantity_delta: FOUR, on_hand_after: ON_HAND + TWO, note: null, actor_id: ACTOR_ID, created_at: '2026-11-27T20:00:00Z' }),
    ];
    installDetailBackend({ start: { movements } });
    const { doc, html } = await get();
    const r = rows(doc);
    expect(r).toHaveLength(TWO);
    expect(text(r[NONE])).toContain(MOVEMENT_KIND_LABEL.merma);
    expect(text(r[NONE])).toContain(`${MINUS}2`);
    expect(text(r[NONE])).toContain('Pieza dañada');
    expect(text(r[NONE])).toContain('28/11/2026 09:05');
    expect(text(r[ONE])).toContain(MOVEMENT_KIND_LABEL.entrada);
    expect(text(r[ONE])).toContain('+4');
    expect(text(r[ONE])).toContain('27/11/2026 15:00');
    expect(text(r[NONE])).toContain(ACTOR_ID.slice(NONE, SHORT_ID));
    expect(html).not.toContain(ACTOR_ID);
  });

  test('una venta enlaza a /admin/pedidos/{order_id}', async () => {
    installDetailBackend({ start: { movements: [movement({ kind: 'venta', quantity_delta: -ONE, order_id: ORDER_ID, actor_id: null })] } });
    const { doc } = await get();
    expect(link(doc, 'Pedido · ver')?.getAttribute('href') ?? doc.querySelector(`a[href="/admin/pedidos/${ORDER_ID}"]`)?.getAttribute('href')).toBe(`/admin/pedidos/${ORDER_ID}`);
  });

  test('sin movimientos: «Sin movimientos todavía», sin filas, y el formulario sigue ahí', async () => {
    installDetailBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(main(doc)).toContain('Sin movimientos todavía');
    expect(rows(doc)).toHaveLength(NONE);
    expect(input(doc, 'quantity')).not.toBeNull();
  });

  test('el formulario es un POST con tipo, cantidad y nota, y su destino es la propia página (nunca otra ruta ni otro host)', async () => {
    installDetailBackend();
    const { doc } = await get();
    const form = input(doc, 'quantity')?.closest('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    const action = form?.getAttribute('action');
    if (action) expect(new URL(action, ORIGIN).pathname).toBe(DETAIL_PATH);
    expect(new URL(action || DETAIL_PATH, ORIGIN).origin).toBe(ORIGIN);
    expect(doc.querySelectorAll('main input[type="radio"][name="kind"]')).toHaveLength(FOUR);
    expect(noteField(doc)).not.toBeNull();
  });

  test('nombre, SKU y nota hostiles se pintan como texto: ni elementos ni scripts inyectados', async () => {
    installDetailBackend({ start: { name: HOSTILE, sku: HOSTILE, movements: [movement({ note: HOSTILE })] } });
    const { doc, html } = await get();
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(html).not.toContain('<script id="pwn">');
    expect(main(doc)).toContain('<script id="pwn">');
  });

  test('nunca se pinta el Bearer ni el id del administrador', async () => {
    installDetailBackend();
    const { html } = await get();
    expect(html).not.toContain(BEARER);
    expect(html).not.toContain(USER_ID);
  });

  test('campos que el contrato no tiene (costo, nota interna) no llegan a la pantalla aunque el servidor los enviara', async () => {
    installDetailBackend({ detail: () => json({ ...detailOf(), cost: COST, internal_note: 'SECRETO-QX' }) });
    const { html } = await get();
    [String(COST), 'SECRETO-QX'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('console limpia: la página no escribe en la consola del servidor', async () => {
    installDetailBackend();
    const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await get();
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET · aviso de éxito (?ok=) de lista cerrada', () => {
  test('?ok=movimiento muestra un aviso role="status" y no envía nada más que lecturas', async () => {
    const be = installDetailBackend();
    const { doc } = await get({ query: '?ok=movimiento' });
    expect(doc.querySelector('main [role="status"]')).not.toBeNull();
    expect(writes(be)).toHaveLength(NONE);
  });

  test.each(['', '?ok=otro', '?ok=umbral', '?ok=', `?ok=${encodeURIComponent(HOSTILE)}`, '?ok=MOVIMIENTO'])('«%s» no muestra aviso y nada de la URL se refleja', async (query) => {
    installDetailBackend();
    const { doc, html } = await get({ query });
    expect(doc.querySelector('main [role="status"]')).toBeNull();
    expect(html).not.toContain('<script id="pwn">');
  });
});

describe('GET · «volver» (lista cerrada de la lista de inventario)', () => {
  const backHref = (d: Document): URL => {
    const a = [...d.querySelectorAll('main a')].find((x) => new URL(x.getAttribute('href') ?? '', ORIGIN).pathname === '/admin/inventario');
    return new URL(a?.getAttribute('href') ?? '', ORIGIN);
  };

  test('un volver válido conserva estado y texto en el enlace de vuelta', async () => {
    installDetailBackend();
    const { doc } = await get({ query: `?volver=${encodeURIComponent('q=Ana&status=low_stock')}` });
    const url = backHref(doc);
    expect(url.searchParams.get('status')).toBe('low_stock');
    expect(url.searchParams.get('q')).toBe('Ana');
  });

  test.each([
    ['https://evil.example/admin/inventario', 'URL absoluta'],
    ['//evil.example', 'protocolo relativo'],
    ['javascript:alert(1)', 'javascript:'],
    ['status=otro&page=-1&q=' + 'a'.repeat(LONG_VOLVER), 'valores fuera de rango'],
    ['status=low_stock&role=admin&user_id=x&page_size=500&foo=bar', 'claves ajenas'],
    ['"><script id="pwn"></script>', 'HTML'],
    ['\r\nSet-Cookie: a=b', 'salto de línea'],
  ])('volver hostil (%s: %s) se sanea: ruta propia, solo claves de la lista y nada ajeno en ningún enlace', async (volver) => {
    installDetailBackend();
    const { doc, html } = await get({ query: `?volver=${encodeURIComponent(volver)}` });
    const url = backHref(doc);
    expect(url.origin).toBe(ORIGIN);
    expect(url.pathname).toBe('/admin/inventario');
    expect([...url.searchParams.keys()].filter((k) => !LIST_KEYS.includes(k))).toEqual([]);
    [...doc.querySelectorAll('a[href], form[action]')].forEach((el) => {
      const target = (el.getAttribute('href') ?? el.getAttribute('action') ?? '').toLowerCase();
      expect(target.startsWith('javascript:'), target).toBe(false);
      expect(target.includes('evil'), target).toBe(false);
      expect(target.includes('\n') || target.includes('\r'), target).toBe(false);
    });
    expect(html).not.toContain('<script id="pwn">');
  });
});

describe('GET · identificador, autorización y errores', () => {
  test.each(BAD_IDS)('un id que no es un UUID (%s) → 404 y nada llega a la API', async (id) => {
    const be = installDetailBackend();
    const { res } = await get({}, id);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.reads()).toHaveLength(NONE);
  });

  test('sin sesión → 302 al ingreso con next y ninguna llamada a la API', async () => {
    const be = installDetailBackend();
    const { res } = await get({ session: null });
    expect(redirectsToLogin(res)).toBe(true);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(['customer', 'Admin', 'ADMIN', 'administrator', '', ' admin'])('un perfil con role %j → 403 «Sin permiso», sin datos y sin pedir el detalle', async (role) => {
    const be = installDetailBackend({ role });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.reads()).toHaveLength(NONE);
    expect(html).not.toContain(SKU);
  });

  test('perfil con role null (forma inesperada) → «No disponible» (503), nunca un acceso', async () => {
    const be = installDetailBackend({ role: null });
    const { res } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(be.reads()).toHaveLength(NONE);
  });

  test('el rol sale del backend, no de la URL: ?role=admin no abre nada', async () => {
    const be = installDetailBackend({ role: 'customer' });
    const { res } = await get({ query: '?role=admin' });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.reads()).toHaveLength(NONE);
  });

  test('/identity/me responde 401 → cierra la sesión local y 302 al ingreso', async () => {
    installDetailBackend({ me: () => json({ error: { code: 'unauthenticated', message: BACKEND_MSG, details: null } }, ST.UNAUTHORIZED) });
    const { res } = await get();
    expect(redirectsToLogin(res)).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(ONE);
  });

  test('el detalle responde 401 → signOut y 302 al ingreso con next; sin datos', async () => {
    installDetailBackend({ detail: () => json({ error: { code: 'unauthenticated', message: BACKEND_MSG, details: null } }, ST.UNAUTHORIZED) });
    const { res, html } = await get();
    expect(redirectsToLogin(res)).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(html).not.toContain(SKU);
  });

  test('el detalle responde 403 (rol retirado a media sesión) → «Sin permiso» y ningún dato', async () => {
    installDetailBackend({ detail: () => json({ error: { code: 'forbidden', message: BACKEND_MSG, details: null } }, ST.FORBIDDEN) });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(html).not.toContain(SKU);
    expect(html).not.toContain(BACKEND_MSG);
  });

  test('el detalle responde 404 → /404 (el reloj no existe)', async () => {
    installDetailBackend({ detail: () => json({ error: { code: 'not_found', message: BACKEND_MSG, details: null } }, ST.NOT_FOUND) });
    const { res, html } = await get();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(html).not.toContain(BACKEND_MSG);
  });

  test('los ajustes responden 403 con el detalle sano → «Sin permiso» y nunca una pantalla a medias', async () => {
    installDetailBackend({ settings: () => json({ error: { code: 'forbidden', message: BACKEND_MSG, details: null } }, ST.FORBIDDEN) });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(html).not.toContain(SKU);
  });

  test('los ajustes responden 401 → 302 al ingreso', async () => {
    installDetailBackend({ settings: () => json({ error: { code: 'unauthenticated', message: BACKEND_MSG, details: null } }, ST.UNAUTHORIZED) });
    expect(redirectsToLogin((await get()).res)).toBe(true);
  });

  test.each(SERVER_ERRORS)('el detalle responde %i → 503 con «Reintentar», sin tabla y sin detalles técnicos', async (status) => {
    installDetailBackend({ detail: () => json({ error: { code: 'internal_error', message: BACKEND_MSG, details: null } }, status) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(link(doc, 'Reintentar')).toBeDefined();
    expect(doc.querySelectorAll('main table')).toHaveLength(NONE);
    noLeaks(html);
  });

  test('«Reintentar» vuelve a esta misma página', async () => {
    installDetailBackend({ detail: () => json({}, ST.SERVER_ERROR) });
    const retry = link((await get()).doc, 'Reintentar');
    expect(new URL(retry?.getAttribute('href') ?? '', ORIGIN).pathname).toBe(DETAIL_PATH);
  });

  test('sin respuesta (fetch lanza): 503, sin trazas ni «fetch failed»', async () => {
    installDetailBackend({
      detail: () => {
        throw new TypeError('fetch failed ECONNREFUSED api.test');
      },
    });
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    noLeaks(html);
  });

  test.each([
    ['null', 'null'],
    ['{}', '{}'],
    ['una lista', '[]'],
    ['texto', '"hola"'],
    ['sin movements', JSON.stringify({ ...detailOf(), movements: undefined })],
    ['un movimiento mal formado', JSON.stringify(detailOf({ movements: [{ id: 'x' } as never] }))],
    ['cifra no entera', JSON.stringify(detailOf({ on_hand: DECIMAL }))],
  ])('un 200 con otra forma (%s) es un fallo del servicio (503), nunca un 500 ni una tabla', async (_name, raw) => {
    installDetailBackend({ detail: () => new Response(raw, { status: ST.OK, headers: { 'content-type': 'application/json' } }) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(doc.querySelectorAll('main tbody tr')).toHaveLength(NONE);
  });

  test('un 200 que no es JSON → 503', async () => {
    installDetailBackend({ detail: () => new Response('<html>no</html>', { status: ST.OK, headers: { 'content-type': 'text/html' } }) });
    expect((await get()).res.status).toBe(ST.UNAVAILABLE);
  });
});

describe('POST · registrar un movimiento (cuerpo exacto, 201 → 303)', () => {
  test.each([
    ['entrada', { kind: 'entrada', quantity: '5' }, { kind: 'entrada', quantity: FIVE }],
    ['devolucion', { kind: 'devolucion', quantity: '1', note: 'Devuelto por el cliente' }, { kind: 'devolucion', quantity: ONE, note: 'Devuelto por el cliente' }],
    ['merma', { kind: 'merma', quantity: '2', note: 'Pieza dañada' }, { kind: 'merma', quantity: TWO, note: 'Pieza dañada' }],
    ['ajuste_inventario', { kind: 'ajuste_inventario', quantity: '12', note: 'Recuento del jueves' }, { kind: 'ajuste_inventario', quantity: COUNTED, note: 'Recuento del jueves' }],
  ])('%s: POST …/movements con exactamente kind, quantity (entero) y nota recortada; 303 a ?ok=movimiento, privado', async (_kind, fields, expected) => {
    const be = installDetailBackend();
    const { res } = await post(fields);
    expect(res.status).toBe(SEE_OTHER);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    const target = new URL(res.headers.get('location') ?? '', ORIGIN);
    expect(target.pathname).toBe(DETAIL_PATH);
    expect(target.searchParams.get('ok')).toBe('movimiento');
    expect(be.movementPosts()).toHaveLength(ONE);
    expect(be.movementPosts()[NONE].url.pathname).toBe(`${STOCK_PATH}/${PRODUCT_ID}/movements`);
    expect(be.movementPosts()[NONE].auth).toBe(`Bearer ${BEARER}`);
    expect(be.movementPosts()[NONE].body).toEqual(expected);
    expect(Number.isInteger(be.movementPosts()[NONE].body?.quantity)).toBe(true);
  });

  test('la nota se recorta de espacios y una nota vacía no se envía', async () => {
    const be = installDetailBackend();
    await post({ kind: 'entrada', quantity: '3', note: '   ' });
    await post({ kind: 'devolucion', quantity: '2', note: '  con espacios  ' });
    expect(be.movementPosts().map((c) => c.body)).toEqual([
      { kind: 'entrada', quantity: THREE },
      { kind: 'devolucion', quantity: TWO, note: 'con espacios' },
    ]);
  });

  test('un ajuste admite 0 (cantidad contada): se envía quantity 0 y se acepta', async () => {
    const be = installDetailBackend({ start: { on_hand: FIVE, reserved: NONE } });
    const { res } = await post({ kind: 'ajuste_inventario', quantity: '0', note: 'Se vendió todo en taller' });
    expect(res.status).toBe(SEE_OTHER);
    expect(be.movementPosts()[NONE].body).toEqual({ kind: 'ajuste_inventario', quantity: NONE, note: 'Se vendió todo en taller' });
    expect(be.state.on_hand).toBe(NONE);
  });

  test('el cuerpo nunca arrastra campos ajenos del formulario (actor_id, user_id, order_id, cifras derivadas, importes)', async () => {
    const be = installDetailBackend();
    await post({
      kind: 'entrada', quantity: '2', actor_id: OTHER_PRODUCT_ID, user_id: OTHER_PRODUCT_ID, order_id: ORDER_ID, product_id: OTHER_PRODUCT_ID,
      quantity_delta: '99', on_hand_after: '99', on_hand: '99', available: '99', total: '1', amount: '1', role: 'admin',
    });
    expect(Object.keys(be.movementPosts()[NONE].body ?? {}).sort()).toEqual(['kind', 'quantity']);
    expect(be.calls.map((c) => c.url.href).some((u) => u.includes(OTHER_PRODUCT_ID))).toBe(false);
  });

  test('`venta` no se puede registrar: ni se envía ni cambia nada, y se vuelve al formulario con error', async () => {
    const be = installDetailBackend();
    const { res } = await post({ kind: 'venta', quantity: '2', note: 'x' });
    expect(res.status).toBeLessThan(ST.SERVER_ERROR);
    expect(res.status).not.toBe(SEE_OTHER);
    expect(be.movementPosts().filter((c) => c.body?.kind === 'venta')).toHaveLength(NONE);
    expect(be.state.movements).toHaveLength(NONE);
  });

  test.each(['', 'otro', 'ENTRADA', 'merma;DROP'])('un tipo inválido (%j) → 4xx con error en el tipo, sin 303 y sin movimiento', async (kind) => {
    const be = installDetailBackend();
    const { res } = await post({ kind, quantity: '2', note: 'x' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(be.state.movements).toHaveLength(NONE);
  });

  test('tras el 303 la lectura muestra el movimiento nuevo el primero, las cifras nuevas del servidor y el aviso', async () => {
    const be = installDetailBackend({ start: { movements: [movement({ kind: 'entrada', quantity_delta: ONE, on_hand_after: ON_HAND })] } });
    const first = await post({ kind: 'entrada', quantity: '4', note: 'Reposición' });
    const { res, doc } = await follow(first.res);
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelector('main [role="status"]')).not.toBeNull();
    expect(rows(doc)).toHaveLength(TWO);
    expect(text(rows(doc)[NONE])).toContain('+4');
    expect(text(rows(doc)[NONE])).toContain('Reposición');
    expect(text(rows(doc)[NONE])).toContain(String(ON_HAND + FOUR));
    expect(main(doc)).toContain(String(be.live().available));
  });

  test('un volver hostil en la URL del POST no abre redirecciones ajenas: el Location es de esta ruta y su volver, de la lista cerrada', async () => {
    installDetailBackend();
    const { res } = await post({ kind: 'entrada', quantity: '2' }, { query: `?volver=${encodeURIComponent('https://evil.example&status=low_stock&role=admin')}` });
    expect(res.status).toBe(SEE_OTHER);
    const raw = res.headers.get('location') ?? '';
    expect(raw.startsWith('//')).toBe(false);
    expect(raw.length).toBeLessThan(MAX_URL_LEN);
    const url = new URL(raw, 'http://internal.test');
    expect(url.origin).toBe('http://internal.test');
    expect(url.pathname).toBe(DETAIL_PATH);
    const volver = url.searchParams.get('volver');
    if (volver !== null) expect([...new URLSearchParams(volver).keys()].filter((k) => !LIST_KEYS.includes(k))).toEqual([]);
    expect(raw.toLowerCase()).not.toContain('evil');
  });
});

describe('POST · 422: validación junto al campo, valores conservados', () => {
  test.each(BAD_QUANTITIES)('cantidad %j → 422 con error junto a «cantidad», sin 303 y sin movimiento', async (quantity) => {
    const be = installDetailBackend();
    const { res, doc } = await post({ kind: 'entrada', quantity, note: 'x' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(be.state.movements).toHaveLength(NONE);
    expect(input(doc, 'quantity')?.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(doc, input(doc, 'quantity'))).not.toBe('');
    // Un eco largo puede recortarse (T-212 repite hasta 20 caracteres): lo corto se conserva tal cual.
    if (quantity.trim() === quantity && quantity.length <= ECHO_MAX) expect(input(doc, 'quantity')?.getAttribute('value') ?? '').toBe(quantity);
    expect(checkedKind(doc)).toEqual(['entrada']);
  });

  test('cantidad 0 en una entrada → 422 en la cantidad (solo el ajuste admite 0)', async () => {
    const be = installDetailBackend();
    const { res, doc } = await post({ kind: 'entrada', quantity: '0' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(input(doc, 'quantity')?.getAttribute('aria-invalid')).toBe('true');
    expect(be.state.movements).toHaveLength(NONE);
  });

  test.each(['merma', 'ajuste_inventario'] as const)('%s sin nota → 422 con «Escribe el motivo del movimiento.» junto a la nota; nada se escribe', async (kind) => {
    const be = installDetailBackend();
    const { res, doc } = await post({ kind, quantity: '2', note: '   ' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(noteField(doc)?.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(doc, noteField(doc))).toContain(MSG_INV_NOTE_REQUIRED);
    expect(input(doc, 'quantity')?.getAttribute('value')).toBe('2');
    expect(checkedKind(doc)).toEqual([kind]);
    expect(be.movementPosts().filter((c) => c.body)).toSatisfy((calls: unknown[]) => calls.length <= ONE);
    expect(be.state.movements).toHaveLength(NONE);
  });

  test('una nota de 501 caracteres se rechaza (no se corta en silencio) y se conserva lo escrito', async () => {
    const be = installDetailBackend();
    const note = 'n'.repeat(NOTE_LIMIT + ONE);
    const { res, doc } = await post({ kind: 'devolucion', quantity: '2', note });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(noteField(doc)?.getAttribute('aria-invalid')).toBe('true');
    expect(be.state.movements).toHaveLength(NONE);
  });

  test('una nota de 500 caracteres se acepta', async () => {
    const be = installDetailBackend();
    const { res } = await post({ kind: 'devolucion', quantity: '2', note: 'n'.repeat(NOTE_LIMIT) });
    expect(res.status).toBe(SEE_OTHER);
    expect(be.movementPosts()[NONE].body?.note).toHaveLength(NOTE_LIMIT);
  });

  test('con errores se pinta el resumen «Revisa los campos marcados» en un role="alert"', async () => {
    installDetailBackend();
    const { doc } = await post({ kind: 'merma', quantity: '0', note: '' });
    expect(alerts(doc)).toContain('Revisa los campos marcados');
  });

  test('422 del servidor sobre un campo: error en español junto al campo, sin el texto del backend; se conserva todo lo escrito', async () => {
    installDetailBackend({
      post: () => json({ error: { code: 'validation_error', message: BACKEND_MSG, details: [{ loc: ['body', 'note'], type: 'string_too_long', msg: BACKEND_MSG }] } }, ST.UNPROCESSABLE),
    });
    const { res, doc, html } = await post({ kind: 'devolucion', quantity: '3', note: 'Devuelto' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(noteField(doc)?.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(doc, noteField(doc))).not.toBe('');
    expect(input(doc, 'quantity')?.getAttribute('value')).toBe('3');
    expect(noteField(doc)?.textContent).toBe('Devuelto');
    expect(checkedKind(doc)).toEqual(['devolucion']);
    noLeaks(html);
  });

  test('422 del servidor sobre la cantidad: error junto a la cantidad, y no junto a la nota', async () => {
    installDetailBackend({
      post: () => json({ error: { code: 'validation_error', message: BACKEND_MSG, details: [{ loc: ['body', 'quantity'], type: 'greater_than_equal', msg: BACKEND_MSG }] } }, ST.UNPROCESSABLE),
    });
    const { doc } = await post({ kind: 'entrada', quantity: '3', note: 'x' });
    expect(input(doc, 'quantity')?.getAttribute('aria-invalid')).toBe('true');
    expect(noteField(doc)?.getAttribute('aria-invalid')).toBeNull();
  });

  test('422 `no_change`: el ajuste igual al stock dice «La cantidad contada coincide…» junto a la cantidad y conserva lo escrito', async () => {
    const be = installDetailBackend();
    const { res, doc, html } = await post({ kind: 'ajuste_inventario', quantity: String(ON_HAND), note: 'Recuento' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(describedText(doc, input(doc, 'quantity'))).toContain(MSG_INV_NO_CHANGE);
    expect(input(doc, 'quantity')?.getAttribute('aria-invalid')).toBe('true');
    expect(input(doc, 'quantity')?.getAttribute('value')).toBe(String(ON_HAND));
    expect(noteField(doc)?.textContent).toBe('Recuento');
    expect(checkedKind(doc)).toEqual(['ajuste_inventario']);
    expect(be.state.movements).toHaveLength(NONE);
    noLeaks(html);
  });

  test('un 422 sin detalle de campo (forma inesperada) muestra el resumen, no un 500', async () => {
    installDetailBackend({ post: () => json({ error: { code: 'validation_error', message: BACKEND_MSG, details: null } }, ST.UNPROCESSABLE) });
    const { res, html } = await post({ kind: 'entrada', quantity: '3' });
    expect(res.status).toBe(ST.UNPROCESSABLE);
    noLeaks(html);
  });
});

describe('POST · 409: conflicto con las cifras del servidor', () => {
  test('merma por debajo de lo reservado → 409 `stock_reserved`: aviso role="alert" con En almacén y reservado del servidor; formulario conservado', async () => {
    const be = installDetailBackend();
    const { res, doc, html } = await post({ kind: 'merma', quantity: String(SIXTEEN), note: 'Pieza dañada' });
    expect(res.status).toBe(ST.CONFLICT);
    expect(alerts(doc)).toContain(conflictText(MSG_INV_STOCK_RESERVED, ON_HAND, RESERVED));
    expect(checkedKind(doc)).toEqual(['merma']);
    expect(input(doc, 'quantity')?.getAttribute('value')).toBe(String(SIXTEEN));
    expect(noteField(doc)?.textContent).toBe('Pieza dañada');
    expect(be.state.movements).toHaveLength(NONE);
    noLeaks(html);
  });

  test('merma mayor que el stock → 409 `insufficient_stock` con su mensaje y las cifras', async () => {
    installDetailBackend();
    const { res, doc } = await post({ kind: 'merma', quantity: String(NINETY_NINE), note: 'x' });
    expect(res.status).toBe(ST.CONFLICT);
    expect(alerts(doc)).toContain(conflictText(MSG_INV_INSUFFICIENT, ON_HAND, RESERVED));
  });

  test('las cifras son las del servidor en ese momento, no las de la página anterior', async () => {
    installDetailBackend({ start: { on_hand: FIVE, reserved: TWO } });
    const { doc } = await post({ kind: 'merma', quantity: FOUR.toString(), note: 'x' });
    expect(alerts(doc)).toContain(conflictText(MSG_INV_STOCK_RESERVED, FIVE, TWO));
  });

  test('el 409 no revela más que `on_hand` y `reserved`: campos extra de details y el mensaje del backend no salen', async () => {
    installDetailBackend({
      post: () => json({ error: { code: 'stock_reserved', message: BACKEND_MSG, details: { on_hand: FIVE, reserved: TWO, cost: COST, internal: 'SECRETO-QX' } } }, ST.CONFLICT),
    });
    const { res, html, doc } = await post({ kind: 'merma', quantity: '4', note: 'x' });
    expect(res.status).toBe(ST.CONFLICT);
    expect(alerts(doc)).toContain(conflictText(MSG_INV_STOCK_RESERVED, FIVE, TWO));
    [String(COST), 'SECRETO-QX'].forEach((w) => expect(html, w).not.toContain(w));
    noLeaks(html);
  });

  test('un 409 sin details no inventa cifras ni escribe «undefined» o «null»', async () => {
    installDetailBackend({ post: () => json({ error: { code: 'stock_reserved', message: BACKEND_MSG, details: null } }, ST.CONFLICT) });
    const { res, doc, html } = await post({ kind: 'merma', quantity: '4', note: 'x' });
    expect(res.status).toBe(ST.CONFLICT);
    expect(alerts(doc)).toContain(MSG_INV_STOCK_RESERVED);
    ['undefined', 'null', 'NaN'].forEach((w) => expect(alerts(doc), w).not.toContain(w));
    noLeaks(html);
  });

  test('un 409 de otro código no se presenta como conflicto de stock ni filtra el mensaje del backend', async () => {
    installDetailBackend({ post: () => json({ error: { code: 'otro_conflicto', message: BACKEND_MSG, details: null } }, ST.CONFLICT) });
    const { res, html } = await post({ kind: 'merma', quantity: '4', note: 'x' });
    expect(res.status).toBeGreaterThanOrEqual(ST.BAD_REQUEST);
    expect(res.status).not.toBe(SEE_OTHER);
    noLeaks(html);
  });

  test('una nota hostil se conserva como texto tras un 409', async () => {
    installDetailBackend();
    const { doc } = await post({ kind: 'merma', quantity: String(SIXTEEN), note: HOSTILE });
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(noteField(doc)?.textContent).toBe(HOSTILE);
  });
});

describe('POST · autorización y fallos del servidor', () => {
  test('el reloj no existe (404 al registrar) → /404', async () => {
    installDetailBackend({ post: () => json({ error: { code: 'not_found', message: BACKEND_MSG, details: null } }, ST.NOT_FOUND) });
    const { res, html } = await post({ kind: 'entrada', quantity: '2' });
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(html).not.toContain(BACKEND_MSG);
  });

  test('401 al registrar → signOut y 302 al ingreso con next', async () => {
    installDetailBackend({ post: () => json({ error: { code: 'unauthenticated', message: BACKEND_MSG, details: null } }, ST.UNAUTHORIZED) });
    const { res } = await post({ kind: 'entrada', quantity: '2' });
    expect(redirectsToLogin(res)).toBe(true);
    expect(signOut).toHaveBeenCalledTimes(ONE);
  });

  test('403 al registrar (rol retirado) → «Sin permiso»', async () => {
    installDetailBackend({ post: () => json({ error: { code: 'forbidden', message: BACKEND_MSG, details: null } }, ST.FORBIDDEN) });
    expect((await post({ kind: 'entrada', quantity: '2' })).res.status).toBe(ST.FORBIDDEN);
  });

  test.each(SERVER_ERRORS)('el registro responde %i → 503 sin trazas, sin éxito, y se conserva lo escrito', async (status) => {
    installDetailBackend({ post: () => json({ error: { code: 'internal_error', message: BACKEND_MSG, details: null } }, status) });
    const { res, doc, html } = await post({ kind: 'devolucion', quantity: '3', note: 'Devuelto' });
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(doc.querySelector('main [role="status"]')).toBeNull();
    expect(input(doc, 'quantity')?.getAttribute('value')).toBe('3');
    expect(noteField(doc)?.textContent).toBe('Devuelto');
    noLeaks(html);
  });

  test('el registro lanza (sin red) → 503 sin trazas', async () => {
    installDetailBackend({
      post: () => {
        throw new TypeError('fetch failed ECONNREFUSED api.test');
      },
    });
    const { res, html } = await post({ kind: 'entrada', quantity: '2' });
    expect(res.status).toBe(ST.UNAVAILABLE);
    noLeaks(html);
  });

  test('un POST sin sesión → 302 al ingreso y ninguna llamada a la API', async () => {
    const be = installDetailBackend();
    const { res } = await post({ kind: 'entrada', quantity: '2' }, { session: null });
    expect(redirectsToLogin(res)).toBe(true);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(['customer', 'Admin', '', ' admin'])('un POST de un perfil con role %j → 403 y NUNCA se escribe', async (role) => {
    const be = installDetailBackend({ role });
    const { res } = await post({ kind: 'entrada', quantity: '2' });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(writes(be)).toHaveLength(NONE);
  });

  test('un POST a un id que no es UUID → 404 y ninguna escritura', async () => {
    const be = installDetailBackend();
    await inSequence(BAD_IDS, async (id) => {
      const { res } = await post({ kind: 'entrada', quantity: '2' }, {}, id);
      expect(res.status, id).toBe(ST.NOT_FOUND);
    });
    expect(writes(be)).toHaveLength(NONE);
  });
});

describe('POST · Origin y tipo de contenido (RT-B1, RT-B2)', () => {
  test('Origin ajeno, «null» o ausente → 403, no-store y sin escritura', async () => {
    const be = installDetailBackend();
    const origins: (string | null)[] = [...FOREIGN_ORIGINS, null];
    await inSequence(origins, async (origin) => {
      const { res } = await post({ kind: 'merma', quantity: '1', note: 'x' }, { origin });
      expect(res.status, String(origin)).toBe(ST.FORBIDDEN);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
    });
    expect(writes(be)).toHaveLength(NONE);
    expect(be.state.movements).toHaveLength(NONE);
  });

  test('el Origin se comprueba antes de leer el cuerpo: un cuerpo roto con Origin ajeno es 403, no 415', async () => {
    installDetailBackend();
    const { res } = await renderPage(PRODUCT_ID, { method: 'POST', origin: 'https://evil.example', contentType: 'application/json', body: '{"kind":"merma"}' });
    expect(res.status).toBe(ST.FORBIDDEN);
  });

  test('cuerpo que no es un formulario → 415 (nunca 500), privado y sin escritura', async () => {
    const be = installDetailBackend();
    const bodies: Init[] = [
      { contentType: 'application/json', body: '{"kind":"entrada","quantity":2}' },
      { contentType: 'text/plain', body: 'kind=entrada&quantity=2' },
      { contentType: 'multipart/form-data', body: 'sin-frontera' },
      { contentType: 'application/octet-stream', body: 'abc' },
    ];
    await inSequence(bodies, async (b) => {
      const { res } = await renderPage(PRODUCT_ID, { method: 'POST', ...b });
      expect(res.status, b.contentType).toBe(ST.UNSUPPORTED_MEDIA);
      expect(res.headers.get('cache-control')).toBe(NO_STORE);
    });
    expect(writes(be)).toHaveLength(NONE);
  });

  test('un cuerpo vacío o sin campos no es un 500 ni escribe', async () => {
    const be = installDetailBackend();
    const empty = await renderPage(PRODUCT_ID, { method: 'POST', body: '' });
    const bare = await post({});
    [empty, bare].forEach(({ res }) => expect(res.status).toBeLessThan(ST.SERVER_ERROR));
    expect(writes(be)).toHaveLength(NONE);
  });

  test('las respuestas de error de formulario siguen siendo privadas (no-store)', async () => {
    installDetailBackend();
    expect((await post({ kind: 'entrada', quantity: 'abc' })).res.headers.get('cache-control')).toBe(NO_STORE);
    expect((await post({ kind: 'merma', quantity: String(NINETY_NINE), note: 'x' })).res.headers.get('cache-control')).toBe(NO_STORE);
  });
});

describe('POST · todos los tipos con el backend real simulado de punta a punta', () => {
  test.each(KINDS)('%s: el estado del servidor cambia una sola vez y la lectura siguiente lo refleja', async (kind) => {
    const be = installDetailBackend({ start: { on_hand: ON_HAND, reserved: NONE } });
    const quantity = kind === 'ajuste_inventario' ? String(ON_HAND - ONE) : '2';
    const sent = await post({ kind, quantity, note: 'Motivo' });
    expect(sent.res.status).toBe(SEE_OTHER);
    expect(be.state.movements).toHaveLength(ONE);
    const { doc } = await follow(sent.res);
    expect(text(rows(doc)[NONE])).toContain(MOVEMENT_KIND_LABEL[kind]);
    expect(rows(doc)).toHaveLength(ONE);
  });
});
