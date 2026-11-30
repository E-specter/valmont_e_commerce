import { afterEach, describe, expect, test, vi } from 'vitest';
import Entry from '../../src/pages/admin/auditoria/[entry_id].astro';
import { BEARER } from '../helpers/t129';
import {
  ACTOR, BACKEND_MSG, CUSTOMER_ID, HOSTILE, NO_STORE, ORDER_ID, ST, USER_ID, apiError, attributeValues, auditDetail, installBackend, json, linkByText, renderPage, type Init,
} from '../helpers/t226';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226g · ruta GET /admin/auditoria/[entry_id] con la Container API (STATUS ui §13.5, VIEWS §12.10, AUDIT-R10 y R11). El identificador es texto y
// se valida con BigInt (≤ 2^63−1) antes de llegar a la API; before y after son datos NO confiables y se pintan como texto.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const SHORT = 8;
const BIG = 40;
const LONG_VOLVER = 300;
const ENTRY = '9041';
const MAX_ID = '9223372036854775807';
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const BAD_IDS = ['0', '-5', 'abc', '01', '9223372036854775808', '1.5', '１２', '1e3', '0x10', '..', '1/2', '%00', '<script>', 'null', '99999999999999999999'];

const get = (id = ENTRY, init: Init = {}) => renderPage(Entry, `/admin/auditoria/${encodeURIComponent(id)}`, { params: { entry_id: id }, ...init });
const okBackend = (over: Parameters<typeof installBackend>[0] = {}) => installBackend({ entry: () => json(auditDetail()), ...over });
const main = (d: Document): string => text(d.querySelector('main'));
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const backLink = (d: Document): HTMLAnchorElement | undefined => linkByText(d, 'Volver a auditoría');
const urlOf = (a: Element | null | undefined): URL => new URL(a?.getAttribute('href') ?? '', 'http://x.test');
const termOf = (d: ParentNode, term: string): Element | null => [...d.querySelectorAll('dt')].find((e) => text(e) === term)?.parentElement?.querySelector('dd') ?? null;
const changeRows = (d: Document): { key: string; cells: string[] }[] =>
  [...d.querySelectorAll('main tbody tr')].map((tr) => ({ key: text(tr.querySelector('code')), cells: [...tr.querySelectorAll('td')].map((c) => text(c)) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('acceso · requireAdmin (D-050)', () => {
  test('sin sesión: 302 al ingreso y ninguna llamada a la API', async () => {
    const be = okBackend();
    const { res } = await get(ENTRY, { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`/admin/auditoria/${ENTRY}`)}`);
    expect(be.calls).toHaveLength(NONE);
  });

  test('un cliente: «Sin permiso» (403), no-store, ninguna lectura de la entrada y nada de lo guardado en pantalla', async () => {
    const be = okBackend({ role: 'customer' });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(html).toContain('No tienes permiso');
    expect(be.entryReads()).toHaveLength(NONE);
    ['pagado', 'en_preparacion', ACTOR.email].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('/identity/me 401: sesión cerrada y 302; 503: «no disponible»', async () => {
    const be = okBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const out = await get();
    expect(out.res.status).toBe(ST.FOUND);
    expect(out.signOut).toHaveBeenCalled();
    expect(be.entryReads()).toHaveLength(NONE);
    okBackend({ me: () => apiError(ST.UNAVAILABLE, 'internal_error') });
    expect((await get()).res.status).toBe(ST.UNAVAILABLE);
  });
});

describe('GET /admin/auditoria/[entry_id] · lectura', () => {
  test('UNA sola llamada GET /audit/log/{id} con el Bearer; el resto no se pide', async () => {
    const be = okBackend();
    await get();
    expect(be.entryReads()).toHaveLength(ONE);
    expect(be.entryReads()[NONE]).toMatchObject({ method: 'GET', auth: `Bearer ${BEARER}`, params: {} });
    expect(be.entryReads()[NONE].url.pathname).toBe(`/api/v1/audit/log/${ENTRY}`);
    expect(be.data()).toHaveLength(ONE);
  });

  test('200: un h1 «Entrada de auditoría», title, noindex, respuesta privada y migas «Auditoría › Entrada {id}»', async () => {
    okBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Entrada de auditoría');
    expect(text(doc.querySelector('title'))).toBe('Entrada de auditoría · Backoffice · Valmont');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    const crumbs = text(doc.querySelector('nav[aria-label="Migas de pan"]'));
    expect(crumbs).toContain('Auditoría');
    expect(crumbs).toContain(`Entrada ${ENTRY}`);
  });

  test('«Auditoría» activa en el menú', async () => {
    okBackend();
    const { doc } = await get();
    expect(doc.querySelector('nav[aria-label="Administración"] a[href="/admin/auditoria"]')?.getAttribute('aria-current')).toBe('page');
  });

  test('tarjeta «Entrada»: fecha de Lima, acción con código, entidad con id completo y enlace, actor, rol guardado y solicitud', async () => {
    okBackend();
    const { doc } = await get();
    expect(text(termOf(doc, 'Fecha y hora'))).toBe('29/11/2026 15:02');
    expect(text(termOf(doc, 'Acción'))).toContain('Cambio de estado del pedido');
    expect(text(termOf(doc, 'Acción'))).toContain('orders.status_changed');
    expect(text(termOf(doc, 'Entidad'))).toContain(ORDER_ID);
    expect(doc.querySelector('main a[href^="/admin/pedidos/"]')?.getAttribute('href')).toBe(`/admin/pedidos/${ORDER_ID}`);
    expect(text(termOf(doc, 'Actor'))).toContain(ACTOR.name);
    expect(text(termOf(doc, 'Rol al registrar'))).toBe('Administrador');
    expect(text(termOf(doc, 'Identificador de solicitud'))).toBe(auditDetail().request_id);
  });

  test('actor Sistema (actor null), actor sin perfil y request_id nulo', async () => {
    okBackend({ entry: () => json(auditDetail({ actor: null, actor_role: 'system', request_id: null })) });
    const a = await get();
    expect(text(termOf(a.doc, 'Actor'))).toContain('Sistema');
    expect(text(termOf(a.doc, 'Identificador de solicitud'))).toBe('No registrado');
    okBackend({ entry: () => json(auditDetail({ actor: { id: USER_ID, name: null, email: null } })) });
    const b = await get();
    expect(text(termOf(b.doc, 'Actor'))).toContain('Cuenta no disponible');
    expect(text(termOf(b.doc, 'Actor'))).toContain(USER_ID.slice(NONE, SHORT));
  });

  test('acción y entidad desconocidas se ven con su código', async () => {
    okBackend({ entry: () => json(auditDetail({ action: 'orders.nueva_accion', entity_type: 'widget', entity_id: 'w-1' })) });
    const { doc } = await get();
    expect(text(termOf(doc, 'Acción'))).toContain('orders.nueva_accion');
    expect(text(termOf(doc, 'Entidad'))).toContain('widget');
    expect(doc.querySelector('main a[href^="/admin/pedidos/"], main a[href^="/admin/clientes/"], main a[href^="/admin/productos/"], main a[href^="/admin/promociones/"]')).toBeNull();
  });
});

describe('tabla de antes y después', () => {
  test('cambio de estado de pedido: «pagado» → «en_preparacion» con la clave en <code>', async () => {
    okBackend();
    const { doc } = await get();
    expect(text(doc.querySelector('main caption'))).toBe('Campos modificados');
    expect([...doc.querySelectorAll('main thead th')].map((h) => text(h))).toEqual(['Campo', 'Antes', 'Después']);
    expect(changeRows(doc)).toEqual([{ key: 'status', cells: ['status', 'pagado', 'en_preparacion'] }]);
  });

  test('apertura de perfil (identity.customer_viewed): after {scope: "profile"} y Antes en «—»', async () => {
    okBackend({ entry: () => json(auditDetail({ action: 'identity.customer_viewed', entity_type: 'profile', entity_id: CUSTOMER_ID, before: null, after: { scope: 'profile' } })) });
    const { doc } = await get();
    expect(text(termOf(doc, 'Acción'))).toContain('Perfil de cliente consultado');
    const [row] = changeRows(doc);
    expect(row.key).toBe('scope');
    expect(row.cells[ONE]).toContain('—');
    expect(row.cells[TWO]).toBe('profile');
    expect(doc.querySelector('main a[href^="/admin/clientes/"]')?.getAttribute('href')).toBe(`/admin/clientes/${CUSTOMER_ID}`);
  });

  test('unión de claves en orden alfabético, con los tipos de celda del contrato', async () => {
    okBackend({
      entry: () => json(auditDetail({
        before: { zeta: 1, nul: null, vacio: '', activo: true, apagado: false, objeto: { a: [1, { b: null }] } },
        after: { zeta: TWO, alfa: 'nuevo' },
      })),
    });
    const { doc } = await get();
    const rows = changeRows(doc);
    expect(rows.map((r) => r.key)).toEqual(['activo', 'alfa', 'apagado', 'nul', 'objeto', 'vacio', 'zeta']);
    const by = Object.fromEntries(rows.map((r) => [r.key, r.cells]));
    expect(by.activo[ONE]).toBe('Sí');
    expect(by.apagado[ONE]).toBe('No');
    expect(by.nul[ONE]).toBe('Vacío');
    expect(by.vacio[ONE]).toBe('Texto vacío');
    expect(by.alfa[ONE]).toContain('—');
    expect(by.alfa[TWO]).toBe('nuevo');
    expect(by.zeta.slice(ONE)).toEqual(['1', '2']);
    expect(by.objeto[ONE].replaceAll(' ', '')).toBe(JSON.stringify({ a: [1, { b: null }] }));
    expect(by.objeto[TWO]).toContain('—');
  });

  test('la clave ausente lleva el texto oculto «No existía»', async () => {
    okBackend({ entry: () => json(auditDetail({ before: null, after: { x: 1 } })) });
    const { doc } = await get();
    expect(text(doc.querySelector('main tbody td .sr-only'))).toBe('No existía');
  });

  test('before y after en null: EmptyState «Esta entrada no guarda valores», sin tabla de cambios', async () => {
    okBackend({ entry: () => json(auditDetail({ before: null, after: null })) });
    const { doc } = await get();
    expect(main(doc)).toContain('Esta entrada no guarda valores');
    expect(doc.querySelector('main tbody tr')).toBeNull();
  });

  test('un valor JSON largo va en una región desplazable y enfocable con nombre, no ensancha la página', async () => {
    const big = { lista: Array.from({ length: BIG }, (_, i) => `valor-${i}-${'x'.repeat(BIG)}`) };
    okBackend({ entry: () => json(auditDetail({ before: null, after: big })) });
    const { doc } = await get();
    const region = doc.querySelector('main tbody td [tabindex="0"]');
    expect(region).not.toBeNull();
    expect((region?.getAttribute('aria-label') ?? '').length).toBeGreaterThan(NONE);
  });

  test('valores y claves hostiles se pintan como texto: ni scripts ni elementos inyectados (PV-7)', async () => {
    okBackend({ entry: () => json(auditDetail({ before: { [HOSTILE]: HOSTILE, nota: '<script>window.__pwn=1</script>' }, after: { nota: '<img src=x onerror=alert(2)>' } })) });
    const { html, doc } = await get();
    expect(html).not.toContain('<script id="pwn">');
    expect(html).not.toContain('<script>window.__pwn');
    expect(doc.querySelector('main img')).toBeNull();
    expect(main(doc)).toContain(HOSTILE);
  });

  test('claves __proto__ y constructor del servidor no rompen la página', async () => {
    okBackend({ entry: () => new Response('{"id":9041,"occurred_at":"2026-11-29T20:02:11Z","action":"x.y","entity_type":"order","entity_id":"e","actor":null,"actor_role":null,"request_id":null,"before":{"__proto__":1,"constructor":2},"after":{"toString":3}}', { status: ST.OK, headers: { 'content-type': 'application/json' } }) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(changeRows(doc).map((r) => r.key)).toEqual(['__proto__', 'constructor', 'toString']);
  });

  test('ningún valor de before/after va a title, data-*, aria-label ni a la consola', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    okBackend({ entry: () => json(auditDetail({ before: { nota: 'VALOR-ANTES-UNICO' }, after: { nota: 'VALOR-DESPUES-UNICO' } })) });
    const { doc, html } = await get();
    const attrs = attributeValues(doc);
    ['VALOR-ANTES-UNICO', 'VALOR-DESPUES-UNICO'].forEach((w) => expect(attrs.filter((a) => a.includes(w)), w).toEqual([]));
    expect(text(doc.querySelector('title'))).not.toContain('VALOR');
    expect(html).not.toContain('astro-island');
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('el identificador de la ruta', () => {
  test('el máximo 2^63−1 llega a la API tal cual, como texto', async () => {
    const be = okBackend();
    const { res } = await get(MAX_ID);
    expect(res.status).toBe(ST.OK);
    expect(be.entryReads()[NONE].url.pathname).toBe(`/api/v1/audit/log/${MAX_ID}`);
  });

  test.each(BAD_IDS)('%j: 404 y NINGUNA llamada a la API de la entrada (no-store: E2E)', async (id) => {
    const be = okBackend();
    const { res } = await get(id);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.entryReads()).toHaveLength(NONE);
  });

  test('404 del servidor: /404 y sin datos (no-store: E2E)', async () => {
    okBackend({ entry: () => apiError(ST.NOT_FOUND, 'not_found') });
    const { res, html } = await get();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(html).not.toContain(ACTOR.email);
  });
});

describe('errores', () => {
  test('403: «Sin permiso» con no-store; 401: sesión cerrada y 302', async () => {
    okBackend({ entry: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const a = await get();
    expect(a.res.status).toBe(ST.FORBIDDEN);
    expect(a.res.headers.get('cache-control')).toContain('no-store');
    okBackend({ entry: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const b = await get();
    expect(b.res.status).toBe(ST.FOUND);
    expect(b.signOut).toHaveBeenCalled();
  });

  test.each(SERVER_ERRORS)('%i: 503 con «Reintentar» hacia la misma entrada, no-store, sin datos y sin trazas; una sola lectura', async (status) => {
    const be = okBackend({ entry: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(urlOf(linkByText(doc, 'Reintentar')).pathname).toBe(`/admin/auditoria/${ENTRY}`);
    expect(html).not.toContain(ACTOR.email);
    expect(be.entryReads()).toHaveLength(ONE);
    noLeaks(html);
  });

  test('sin red: 503 con «Reintentar»; un 200 con otra forma (null) también es 503', async () => {
    installBackend({ entry: () => Promise.reject(new TypeError('fetch failed')) });
    const a = await get();
    expect(a.res.status).toBe(ST.UNAVAILABLE);
    expect(linkByText(a.doc, 'Reintentar')).toBeDefined();
    noLeaks(a.html);
    okBackend({ entry: () => json(null) });
    expect((await get()).res.status).toBe(ST.UNAVAILABLE);
  });
});

describe('«Volver a auditoría» · `volver` solo es la consulta de la lista, sin actor_q', () => {
  test('sin volver: enlace limpio a /admin/auditoria', async () => {
    okBackend();
    expect(backLink((await get()).doc)?.getAttribute('href')).toBe('/admin/auditoria');
  });

  test('conserva filtros y página en orden canónico', async () => {
    okBackend();
    const { doc } = await get(ENTRY, { query: `?volver=${encodeURIComponent(`page=2&entity_type=order&action=orders.created&actor_id=${CUSTOMER_ID}`)}` });
    const u = urlOf(backLink(doc));
    expect(u.pathname).toBe('/admin/auditoria');
    expect([...u.searchParams.entries()]).toEqual([['action', 'orders.created'], ['actor_id', CUSTOMER_ID], ['entity_type', 'order'], ['page', '2']]);
  });

  test('actor_q del volver se IGNORA (PV-3)', async () => {
    okBackend();
    const { doc } = await get(ENTRY, { query: `?volver=${encodeURIComponent('actor_q=laura%40valmont.test&action=orders.created')}` });
    const href = backLink(doc)?.getAttribute('href') ?? '';
    expect(href).not.toContain('laura');
    expect(urlOf(backLink(doc)).searchParams.get('action')).toBe('orders.created');
  });

  const HOSTILE_VOLVER: Record<string, string> = {
    'URL absoluta': 'https://evil.example',
    'ruta sin esquema': '//evil.example',
    'barra invertida': '/\\evil',
    'javascript:': 'javascript:alert(1)',
    'claves ajenas': 'action=a.b&evil=1&next=//evil.example&user_id=x&__proto__=y&constructor=z',
    'saltos de línea': 'action=a.b\r\nSet-Cookie: pwn=1\r\nLocation: https://evil.example',
    NUL: 'action=a\u0000b',
    'fecha inválida': 'occurred_from=27/11/2026&actor_id=no-es-uuid&page=0',
    'valor largo': `action=${'a'.repeat(LONG_VOLVER)}`,
    'HTML': 'action=<script>alert(1)</script>"><a href=//evil.example>',
  };
  test.each(Object.entries(HOSTILE_VOLVER))('volver hostil (%s): el enlace sigue en /admin/auditoria, sin parámetros ajenos', async (_name, volver) => {
    okBackend();
    const { doc } = await get(ENTRY, { query: `?volver=${encodeURIComponent(volver)}` });
    const raw = backLink(doc)?.getAttribute('href') ?? '';
    const u = new URL(raw, 'http://internal.test');
    expect(u.origin).toBe('http://internal.test');
    expect(u.pathname).toBe('/admin/auditoria');
    expect(raw.startsWith('//')).toBe(false);
    expect(raw.includes('\n') || raw.includes('\r') || raw.includes('\\')).toBe(false);
    const allowed = ['action', 'actor_id', 'entity_id', 'entity_type', 'occurred_from', 'occurred_to', 'page'];
    expect([...u.searchParams.keys()].filter((k) => !allowed.includes(k))).toEqual([]);
    // `action` conserva el texto (la lista blanca es de claves): viaja codificado y sin caracteres que rompan el atributo.
    ['<', '>', '"', ' '].forEach((c) => expect(raw.includes(c), JSON.stringify(c)).toBe(false));
  });
});

describe('solo lectura (AC-2, RT-CA1): todo método distinto de GET da 405 antes de cualquier llamada', () => {
  test.each(['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])('%s → 405, Allow: GET, no-store y ninguna llamada a la API', async (method) => {
    const be = okBackend();
    const { res } = await get(ENTRY, { method });
    expect(res.status).toBe(ST.METHOD_NOT_ALLOWED);
    expect(res.headers.get('allow')).toBe('GET');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(be.calls).toHaveLength(NONE);
  });
});
