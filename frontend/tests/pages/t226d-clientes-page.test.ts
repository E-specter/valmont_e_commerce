import { afterEach, describe, expect, test, vi } from 'vitest';
import Clientes from '../../src/pages/admin/clientes/index.astro';
import { BEARER } from '../helpers/t129';
import {
  BACKEND_MSG, CUSTOMER_ID, HOSTILE, NO_STORE, OTHER_ID, PAGE_SIZE, PERSON, ST, apiError, attributeValues, customerRow, installBackend, json, linkByText,
  manyCustomers, pageOf, queryError, renderPage, type Init,
} from '../helpers/t226';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226d · ruta GET /admin/clientes con la Container API y un backend simulado de identity (SPEC §15.6). Las páginas de destino (/404, sin permiso,
// no disponible) son las reales. Solo lectura (AC-2): todo método distinto de GET da 405 antes de cualquier llamada. De extremo a extremo, en el E2E.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const TOTAL = 45;
const MAX_Q = 100;
const OVER_Q = 150;
const PATH = '/admin/clientes';
const UNPROCESSABLE = ST.UNPROCESSABLE;
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];

const get = (query = '', init: Init = {}) => renderPage(Clientes, PATH, { ...init, query });
const rows = (d: Document): Element[] => [...d.querySelectorAll('main tbody tr')];
const main = (d: Document): string => text(d.querySelector('main'));
const pager = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('nav[aria-label="Paginación"] a')] as HTMLAnchorElement[];
const searchBox = (d: Document): Element | null => d.querySelector('main input[name="q"]');
const describedText = (d: Document, el: Element | null): string =>
  (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => text(d.querySelector(`[id="${id}"]`))).join(' ');
const urlOf = (a: Element | null | undefined): URL => new URL(a?.getAttribute('href') ?? '', 'http://x.test');
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const chip = (d: Document, label: string): HTMLAnchorElement | undefined =>
  [...d.querySelectorAll('main nav a')].find((a) => text(a).replace('✓', '').trim() === label) as HTMLAnchorElement | undefined;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('acceso · requireAdmin (D-050)', () => {
  test('sin sesión: 302 al ingreso con next, no-store y ninguna llamada a la API', async () => {
    const be = installBackend();
    const { res } = await get('?q=ana', { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?q=ana`)}`);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(be.calls).toHaveLength(NONE);
  });

  test('un cliente (role customer): 403 «No tienes permiso», no-store, ninguna lectura de clientes y ningún dato en la página', async () => {
    const be = installBackend({ role: 'customer', customers: () => json(pageOf([customerRow()])) });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(html).toContain('No tienes permiso');
    expect(be.customers()).toHaveLength(NONE);
    [PERSON.email, PERSON.name, '<table'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test.each([undefined, null, '', 'ADMIN', 'superadmin'])('un rol %j no es administrador: 403 y ninguna lectura', async (role) => {
    const be = installBackend({ role });
    const { res } = await get();
    expect(res.status).not.toBe(ST.OK);
    expect(be.customers()).toHaveLength(NONE);
  });

  test('/identity/me 401: cierra la sesión local y redirige al ingreso', async () => {
    const be = installBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, signOut } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toContain('/ingresar?next=');
    expect(signOut).toHaveBeenCalled();
    expect(be.customers()).toHaveLength(NONE);
  });

  test.each(SERVER_ERRORS)('/identity/me %i: 503 «no disponible» sin leer clientes', async (status) => {
    const be = installBackend({ me: () => apiError(status, 'internal_error') });
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(be.customers()).toHaveLength(NONE);
    noLeaks(html);
  });

  test('el backend responde 401 al listado: sesión cerrada y 302 al ingreso', async () => {
    installBackend({ customers: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, signOut } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(signOut).toHaveBeenCalled();
  });

  test('el backend responde 403 al listado: «Sin permiso» (403) y no-store', async () => {
    installBackend({ customers: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(html).toContain('No tienes permiso');
  });
});

describe('GET /admin/clientes · lectura', () => {
  test('200: un h1 «Clientes», la descripción, title, noindex y respuesta privada', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Clientes');
    expect(main(doc)).toContain('Consulta los perfiles de la tienda. Solo lectura.');
    expect(text(doc.querySelector('title'))).toBe('Clientes · Backoffice · Valmont');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('pide /identity/me y UNA lectura del listado, todo GET con el Bearer de la sesión', async () => {
    const be = installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    await get();
    expect(be.calls[NONE].url.pathname).toBe('/api/v1/identity/me');
    expect(be.customers()).toHaveLength(ONE);
    expect(be.calls.map((c) => c.method)).toEqual(['GET', 'GET']);
    be.calls.forEach((c) => expect(c.auth).toBe(`Bearer ${BEARER}`));
    expect(be.data()).toHaveLength(ONE);
  });

  test('la tabla muestra las filas del backend con nombre, correo, rol, pedidos y alta; «Clientes» activo en el menú y sin «Pronto»', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow(), customerRow({ user_id: OTHER_ID, full_name: null, email: null, role: 'admin', order_count: 0 })], s)) });
    const { doc } = await get();
    expect(rows(doc)).toHaveLength(TWO);
    expect(text(rows(doc)[NONE])).toContain(PERSON.name);
    expect(text(rows(doc)[NONE])).toContain(PERSON.email);
    expect(text(rows(doc)[ONE])).toContain('Sin nombre');
    expect(text(rows(doc)[ONE])).toContain('Sin correo');
    expect(text(rows(doc)[ONE])).toContain('Administrador');
    const nav = doc.querySelector('nav[aria-label="Administración"]');
    expect(nav?.querySelector('a[href="/admin/clientes"]')?.getAttribute('aria-current')).toBe('page');
    expect(text(nav)).not.toContain('Pronto');
  });

  test('el enlace de cada fila lleva a /admin/clientes/{uuid} con data-astro-prefetch="false"', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { doc } = await get();
    const a = rows(doc)[NONE].querySelector('a');
    expect(urlOf(a).pathname).toBe(`${PATH}/${CUSTOMER_ID}`);
    expect(a?.getAttribute('data-astro-prefetch')).toBe('false');
  });

  test('el enlace de fila lleva ?volver= con la consulta SIN q (PV-3): solo rol y página', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s, { total: TOTAL })) });
    const { doc } = await get('?q=ana%40cliente.test&role=admin&page=2');
    const a = rows(doc)[NONE].querySelector('a');
    expect(urlOf(a).searchParams.get('volver')).toBe('page=2&role=admin');
    expect(a?.getAttribute('href')).not.toContain('ana');
    expect(a?.getAttribute('href')).not.toContain('cliente.test');
  });

  test('ningún dato personal en title, aria-label, data-* ni hrefs de fila; el correo y el nombre aparecen en el cuerpo de la tabla', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { doc, html } = await get();
    const attrs = attributeValues(doc);
    [PERSON.name, PERSON.email].forEach((w) => expect(attrs.filter((a) => a.includes(w)), w).toEqual([]));
    expect(text(doc.querySelector('title'))).not.toContain(PERSON.name);
    expect(html.split(PERSON.email)).toHaveLength(TWO);
  });

  test('PV-2: sin islas, sin <script> de la página y sin datos en scripts ni meta', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { doc, html } = await get('?q=ana');
    expect(html).not.toContain('astro-island');
    [...doc.querySelectorAll('script')].forEach((s) => expect(s.textContent ?? '').not.toContain(PERSON.email));
    [...doc.querySelectorAll('meta')].forEach((m) => expect(m.getAttribute('content') ?? '').not.toContain(PERSON.email));
  });

  test('nombre y correo hostiles se pintan como texto, sin scripts ni elementos inyectados', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow({ full_name: HOSTILE, email: HOSTILE })], s)) });
    const { html, doc } = await get();
    expect(html).not.toContain('<script id="pwn">');
    expect(doc.querySelector('main img')).toBeNull();
    expect(text(rows(doc)[NONE])).toContain(HOSTILE);
  });

  test('no se pinta el Bearer ni se escribe en la consola del servidor', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { html } = await get('?q=ana&role=admin');
    expect(html).not.toContain(BEARER);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET /admin/clientes · la consulta sale solo de parseCustomerQuery (lista blanca)', () => {
  test('sin parámetros solo viaja page_size=20', async () => {
    const be = installBackend();
    await get();
    expect(be.customers()[NONE].params).toEqual({ page_size: String(PAGE_SIZE) });
  });

  test('q, role y page válidos viajan con su nombre exacto; q se recorta', async () => {
    const be = installBackend();
    await get('?q=%20Jos%C3%A9%20&role=admin&page=2');
    expect(be.customers()[NONE].params).toEqual({ q: 'José', role: 'admin', page: '2', page_size: String(PAGE_SIZE) });
  });

  test.each(['?role=otro', '?role=', '?page=0', '?page=1001', '?page=1e3', '?page=-1', '?page=abc'])('%s no rompe la página y no viaja', async (query) => {
    const be = installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { res } = await get(query);
    expect(res.status).toBe(ST.OK);
    expect(be.customers()[NONE].params).toEqual({ page_size: String(PAGE_SIZE) });
  });

  test('q de 101 o más caracteres se recorta a 100', async () => {
    const be = installBackend();
    await get(`?q=${'a'.repeat(OVER_Q)}`);
    expect(be.customers()[NONE].params.q).toBe('a'.repeat(MAX_Q));
  });

  test.each(['user_id', 'email', 'birth_date', 'actor_id', 'phone', 'sort', '__proto__', 'constructor'])('la clave ajena %s nunca llega al backend', async (key) => {
    const be = installBackend();
    await get(`?${key}=x&q=ana`);
    expect(Object.keys(be.customers()[NONE].params).sort()).toEqual(['page_size', 'q']);
  });

  test('page_size de la URL no se respeta: sigue en 20', async () => {
    const be = installBackend();
    await get('?page_size=50');
    expect(be.customers()[NONE].params.page_size).toBe(String(PAGE_SIZE));
  });
});

describe('GET /admin/clientes · búsqueda, rol y paginación (sin JavaScript)', () => {
  test('el formulario es GET hacia /admin/clientes con role=search y conserva q', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { doc } = await get('?q=ana');
    const form = doc.querySelector('main form[role="search"]');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(form?.getAttribute('action')).toBe(PATH);
    expect(searchBox(doc)?.getAttribute('value')).toBe('ana');
  });

  test('los chips de rol conservan q, vuelven a la página 1 y marcan el activo con aria-current', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s, { total: TOTAL })) });
    const { doc } = await get('?q=ana&role=admin&page=2');
    expect(chip(doc, 'Administradores')?.hasAttribute('aria-current')).toBe(true);
    expect(chip(doc, 'Todos')?.hasAttribute('aria-current')).toBe(false);
    const todos = urlOf(chip(doc, 'Todos'));
    const clientes = urlOf(chip(doc, 'Clientes'));
    expect([todos.pathname, [...todos.searchParams.entries()]]).toEqual([PATH, [['q', 'ana']]]);
    expect([clientes.pathname, [...clientes.searchParams.entries()].sort()]).toEqual([PATH, [['q', 'ana'], ['role', 'customer']]]);
  });

  test('la paginación conserva q y role en cada enlace', async () => {
    installBackend({ customers: (s) => json(pageOf(manyCustomers(PAGE_SIZE), s, { total: TOTAL })) });
    const { doc } = await get('?q=ana&role=customer&page=2');
    const links = pager(doc);
    expect(links.length).toBeGreaterThan(ONE);
    links.forEach((a) => {
      const u = urlOf(a);
      expect(u.pathname).toBe(PATH);
      expect(u.searchParams.get('q'), a.getAttribute('href') ?? '').toBe('ana');
      expect(u.searchParams.get('role')).toBe('customer');
    });
    expect(links.some((a) => a.getAttribute('rel') === 'next')).toBe(true);
    expect(links.some((a) => a.getAttribute('rel') === 'prev')).toBe(true);
  });

  test('sin más de una página no hay paginación', async () => {
    installBackend({ customers: (s) => json(pageOf([customerRow()], s)) });
    const { doc } = await get();
    expect(pager(doc)).toHaveLength(NONE);
  });
});

describe('GET /admin/clientes · estados', () => {
  test('vacío sin filtros: «Aún no hay clientes», sin tabla ni «Limpiar filtros»', async () => {
    installBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(main(doc)).toContain('Aún no hay clientes');
    expect(doc.querySelector('main table')).toBeNull();
  });

  test.each(['?q=zzz', '?role=admin', '?q=zzz&role=customer'])('vacío con filtros (%s): «No hay clientes con estos filtros» y «Limpiar filtros» hacia /admin/clientes', async (query) => {
    installBackend();
    const { doc } = await get(query);
    expect(main(doc)).toContain('No hay clientes con estos filtros');
    expect(linkByText(doc, 'Limpiar filtros')?.getAttribute('href')).toBe(PATH);
  });

  test('página fuera de rango (items vacío, total > 0): «Esta página no existe» y «Ir a la página 1» conservando los filtros', async () => {
    installBackend({ customers: (s) => json(pageOf([], s, { total: TOTAL })) });
    const { res, doc } = await get('?q=ana&role=admin&page=9');
    expect(res.status).toBe(ST.OK);
    expect(main(doc)).toContain('Esta página no existe');
    const go = linkByText(doc, 'Ir a la página 1');
    const u = urlOf(go);
    expect([u.pathname, u.searchParams.get('q'), u.searchParams.get('role'), u.searchParams.has('page')]).toEqual([PATH, 'ana', 'admin', false]);
  });

  test.each(SERVER_ERRORS)('listado %i: 503, «Reintentar» hacia la misma URL, sin tabla, no-store y sin trazas', async (status) => {
    installBackend({ customers: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get('?q=ana');
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(linkByText(doc, 'Reintentar')?.getAttribute('href')).toBe(`${PATH}?q=ana`);
    expect(doc.querySelector('main table')).toBeNull();
    noLeaks(html);
  });

  test('sin red (fetch lanza): 503 con «Reintentar», sin trazas', async () => {
    installBackend();
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => (String(input).endsWith('/identity/me') ? json({ role: 'admin', user_id: CUSTOMER_ID }) : Promise.reject(new TypeError('fetch failed')))));
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(linkByText(doc, 'Reintentar')).toBeDefined();
    noLeaks(html);
  });

  test('un 200 con otra forma (items no es lista) es un 503, nunca un 500', async () => {
    installBackend({ customers: () => json({ items: 'x', total: 'y' }) });
    const { res } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
  });

  test('422 de q: el mensaje junto al campo (aria-describedby), SIN tabla, no-store y sin el msg del servidor', async () => {
    installBackend({ customers: () => queryError('q') });
    const { res, doc, html } = await get('?q=%00x');
    expect([ST.OK, UNPROCESSABLE]).toContain(res.status);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(searchBox(doc)?.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(doc, searchBox(doc)).length).toBeGreaterThan(NONE);
    expect(doc.querySelector('main table')).toBeNull();
    expect(html).not.toContain(BACKEND_MSG);
  });

  test.each([
    [ST.OK, () => json(pageOf([customerRow()]))],
    [ST.FORBIDDEN, () => apiError(ST.FORBIDDEN, 'forbidden')],
    [UNPROCESSABLE, () => queryError('q')],
    [ST.UNAVAILABLE, () => apiError(ST.UNAVAILABLE, 'internal_error')],
  ])('una respuesta que llega a %i lleva Cache-Control no-store (PV-1)', async (_status, reply) => {
    installBackend({ customers: reply });
    const { res } = await get();
    expect(res.headers.get('cache-control')).toContain('no-store');
  });
});

describe('solo lectura (AC-2, RT-CA1): todo método distinto de GET da 405 antes de cualquier llamada', () => {
  test.each(['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])('%s → 405, Allow: GET, no-store y ninguna llamada a la API', async (method) => {
    const be = installBackend({ customers: () => json(pageOf([customerRow()])) });
    const { res } = await get('', { method });
    expect(res.status).toBe(ST.METHOD_NOT_ALLOWED);
    expect(res.headers.get('allow')).toBe('GET');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(be.calls).toHaveLength(NONE);
  });

  test('un POST de un cliente (sin permiso) también da 405, sin consultar nada', async () => {
    const be = installBackend({ role: 'customer' });
    const { res } = await get('', { method: 'POST' });
    expect(res.status).toBe(ST.METHOD_NOT_ALLOWED);
    expect(be.calls).toHaveLength(NONE);
  });
});

describe('PV-3 · datos personales en la URL', () => {
  test('q solo aparece en la propia lista (formulario y paginación); nunca en enlaces de fila', async () => {
    installBackend({ customers: (s) => json(pageOf(manyCustomers(THREE), s)) });
    const { doc } = await get('?q=xyzq');
    const rowLinks = rows(doc).flatMap((r) => [...r.querySelectorAll('a')]);
    expect(rowLinks.length).toBeGreaterThan(NONE);
    rowLinks.forEach((a) => expect(a.getAttribute('href') ?? '').not.toContain('xyzq'));
    expect(rowLinks.length).toBe(THREE);
  });
});
