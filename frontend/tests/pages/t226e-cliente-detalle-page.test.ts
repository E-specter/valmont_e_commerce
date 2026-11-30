import { afterEach, describe, expect, test, vi } from 'vitest';
import Detail from '../../src/pages/admin/clientes/[user_id].astro';
import { BEARER } from '../helpers/t129';
import {
  BACKEND_MSG, CUSTOMER_ID, HOSTILE, NO_STORE, OTHER_ID, PERSON, ST, USER_ID, apiError, attributeValues, customerDetail, installBackend, json, linkByText,
  orderRow, pageOf, renderPage, type Init,
} from '../helpers/t226';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226e · ruta GET /admin/clientes/[user_id] con la Container API (STATUS ui §13.5, VIEWS §12.10, IDENTITY-R18). Abrir el detalle es una lectura
// CON EFECTO (una fila de auditoría por GET): una sola lectura del perfil por solicitud, sin reintentos ni precarga, y 405 para todo lo que no sea GET.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const FIVE = 5;
const TWELVE = 12;
const LONG_VOLVER = 300;
const WAIT_MS = 400;
const POLL_MS = 4;
const NOTICE = 'Abrir este perfil queda registrado en la auditoría.';
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const BAD_IDS = ['abc', '123', '..', '../../clientes', `${CUSTOMER_ID}x`, `x${CUSTOMER_ID}`, `${CUSTOMER_ID}/x`, CUSTOMER_ID.slice(NONE, -ONE), CUSTOMER_ID.replaceAll('-', ''), '%00', '<script>', 'null'];

const get = (id = CUSTOMER_ID, init: Init = {}) => renderPage(Detail, `/admin/clientes/${encodeURIComponent(id)}`, { params: { user_id: id }, ...init });
const okBackend = (over: Parameters<typeof installBackend>[0] = {}) =>
  installBackend({ customer: () => json(customerDetail()), orders: (s) => json(pageOf([orderRow(ONE)], s, { total: ONE })), ...over });
const main = (d: Document): string => text(d.querySelector('main'));
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const backLink = (d: Document): HTMLAnchorElement | undefined => linkByText(d, 'Volver a clientes');
const urlOf = (a: Element | null | undefined): URL => new URL(a?.getAttribute('href') ?? '', 'http://x.test');
const termOf = (d: ParentNode, term: string): string => text([...d.querySelectorAll('dt')].find((e) => text(e) === term)?.parentElement?.querySelector('dd'));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('acceso · requireAdmin (D-050)', () => {
  test('sin sesión: 302 al ingreso y ninguna llamada a la API', async () => {
    const be = okBackend();
    const { res } = await get(CUSTOMER_ID, { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`/admin/clientes/${CUSTOMER_ID}`)}`);
    expect(be.calls).toHaveLength(NONE);
  });

  test('un cliente (no administrador): «Sin permiso» (403) y el backend NO recibe ninguna lectura del perfil ni de pedidos', async () => {
    const be = okBackend({ role: 'customer' });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(html).toContain('No tienes permiso');
    expect(be.customerReads()).toHaveLength(NONE);
    expect(be.orders()).toHaveLength(NONE);
    [PERSON.email, PERSON.phone, PERSON.name].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('/identity/me 401: cierra la sesión y 302; no lee el perfil', async () => {
    const be = okBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, signOut } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(signOut).toHaveBeenCalled();
    expect(be.customerReads()).toHaveLength(NONE);
  });

  test('/identity/me 503: «no disponible» sin leer el perfil', async () => {
    const be = okBackend({ me: () => apiError(ST.UNAVAILABLE, 'internal_error') });
    const { res } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(be.customerReads()).toHaveLength(NONE);
  });
});

describe('una lectura por solicitud (PV-5) y en paralelo (AC-3)', () => {
  test('exactamente UNA llamada GET al perfil y UNA a pedidos, con el id y user_id correctos, page_size=5 y el Bearer', async () => {
    const be = okBackend();
    await get();
    expect(be.customerReads()).toHaveLength(ONE);
    expect(be.customerReads()[NONE]).toMatchObject({ method: 'GET', auth: `Bearer ${BEARER}`, params: {} });
    expect(be.customerReads()[NONE].url.pathname).toBe(`/api/v1/identity/admin/customers/${CUSTOMER_ID}`);
    expect(be.orders()).toHaveLength(ONE);
    expect(be.orders()[NONE].params).toEqual({ user_id: CUSTOMER_ID, page_size: String(FIVE) });
    expect(be.calls.map((c) => c.method)).toEqual(['GET', 'GET', 'GET']);
    expect(be.customers()).toHaveLength(NONE); // ni lista ni segunda lectura
  });

  test('perfil y pedidos se piden a la vez: el perfil no responde hasta que la petición de pedidos ya salió', async () => {
    let ordersSeen = false;
    let profileSawOrders = false;
    okBackend({
      customer: () =>
        new Promise<Response>((done) => {
          const started = Date.now();
          const poll = (): void => {
            if (ordersSeen || Date.now() - started > WAIT_MS) {
              profileSawOrders = ordersSeen;
              done(json(customerDetail()));
              return;
            }
            setTimeout(poll, POLL_MS);
          };
          poll();
        }),
      orders: (s) => {
        ordersSeen = true;
        return json(pageOf([], s));
      },
    });
    const { res } = await get();
    expect(res.status).toBe(ST.OK);
    expect(profileSawOrders).toBe(true);
  });

  test.each(SERVER_ERRORS)('un %i del perfil NO se reintenta: sigue habiendo una sola lectura', async (status) => {
    const be = okBackend({ customer: () => apiError(status, 'internal_error') });
    await get();
    expect(be.customerReads()).toHaveLength(ONE);
  });

  test('el listado de pedidos caído tampoco reintenta el perfil', async () => {
    const be = okBackend({ orders: () => apiError(ST.UNAVAILABLE, 'internal_error') });
    await get();
    expect(be.customerReads()).toHaveLength(ONE);
    expect(be.orders()).toHaveLength(ONE);
  });
});

describe('GET /admin/clientes/[user_id] · perfil', () => {
  test('200: un h1 «Cliente», title sin datos personales, noindex y respuesta privada', async () => {
    okBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Cliente');
    expect(text(doc.querySelector('title'))).toBe('Cliente · Backoffice · Valmont');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('el aviso «Abrir este perfil queda registrado en la auditoría.» bajo el h1 (D-070, PV-6)', async () => {
    okBackend();
    const { doc } = await get();
    expect(main(doc)).toContain(NOTICE);
  });

  test('migas «Clientes › Detalle» sin nombre ni correo (PV-4)', async () => {
    okBackend();
    const { doc } = await get();
    const crumbs = text(doc.querySelector('nav[aria-label="Migas de pan"]'));
    expect(crumbs).toContain('Clientes');
    expect(crumbs).toContain('Detalle');
    expect(crumbs).not.toContain(PERSON.name);
    expect(crumbs).not.toContain(PERSON.email);
  });

  test('los campos de D-069.2 sin la fecha de nacimiento (D-072), aunque el backend la enviara', async () => {
    okBackend({ customer: () => json(customerDetail({ birth_date: PERSON.birth })) });
    const { doc, html } = await get();
    expect([...doc.querySelectorAll('dt')].map((e) => (e.textContent ?? '').trim())).not.toContain('Fecha de nacimiento');
    expect(html).not.toContain(PERSON.birth);
    expect(html).not.toContain(PERSON.birthText);
    expect(html).not.toContain('17/05/1990');
    expect(html).not.toMatch(/nacimiento/i);
    expect(termOf(doc, 'Nombre')).toBe(PERSON.name);
    expect(termOf(doc, 'Correo')).toBe(PERSON.email);
    expect(termOf(doc, 'Teléfono')).toBe(PERSON.phone);
    expect(termOf(doc, 'Rol')).toContain('Cliente');
    expect(termOf(doc, 'Alta')).toBe('26/10/2026 14:58');
    expect(termOf(doc, 'Política de privacidad')).toBe('Versión 2026-11, aceptada el 26/10/2026 15:00');
    expect(termOf(doc, 'Comunicaciones')).toBe('No acepta comunicaciones');
  });

  test('PV-2: el HTML no contiene la fecha ISO, ni el teléfono o el correo fuera de la tarjeta, ni preferences', async () => {
    okBackend({ customer: () => json(customerDetail({ birth_date: PERSON.birth })) });
    const { html } = await get();
    expect(html).not.toContain(PERSON.birth);
    expect(html.split(PERSON.phone)).toHaveLength(TWO);
    expect(html.split(PERSON.email)).toHaveLength(TWO);
    expect(html.split(PERSON.name)).toHaveLength(TWO);
    expect(html.toLowerCase()).not.toContain('preferences');
    expect(html).not.toContain('astro-island');
  });

  test('PV-2/PV-4: ningún dato personal en title, aria-label, data-*, href, hidden, meta ni scripts', async () => {
    okBackend({ customer: () => json(customerDetail({ birth_date: PERSON.birth })) });
    const { doc } = await get();
    const attrs = attributeValues(doc);
    [PERSON.name, PERSON.email, PERSON.phone, PERSON.birth].forEach((w) => expect(attrs.filter((a) => a.includes(w)), w).toEqual([]));
    expect(doc.querySelector('[hidden]')).toBeNull();
    [...doc.querySelectorAll('script')].forEach((s) => expect(s.textContent ?? '').not.toContain(PERSON.email));
    expect(doc.querySelector('a[href^="tel:"], a[href^="mailto:"]')).toBeNull();
  });

  test('nulos con texto: «No registrado/a» y «Sin correo»', async () => {
    okBackend({ customer: () => json(customerDetail({ full_name: null, email: null, phone: null, privacy_version: null, privacy_accepted_at: null })) });
    const { doc } = await get();
    expect(termOf(doc, 'Nombre')).toBe('No registrado');
    expect(termOf(doc, 'Correo')).toBe('Sin correo');
    expect(termOf(doc, 'Teléfono')).toBe('No registrado');
    expect(termOf(doc, 'Política de privacidad')).toBe('No registrada');
  });

  test('un administrador abierto como cliente se pinta con su rol', async () => {
    okBackend({ customer: () => json(customerDetail({ role: 'admin' })) });
    const { doc } = await get();
    expect(termOf(doc, 'Rol')).toContain('Administrador');
  });

  test('nombre, correo y teléfono hostiles salen escapados', async () => {
    okBackend({ customer: () => json(customerDetail({ full_name: HOSTILE, email: HOSTILE, phone: HOSTILE })) });
    const { html, doc } = await get();
    expect(html).not.toContain('<script id="pwn">');
    expect(doc.querySelector('main img')).toBeNull();
    expect(termOf(doc, 'Nombre')).toBe(HOSTILE);
  });

  test('un campo extra del servidor (preferences, notas) NO se pinta', async () => {
    okBackend({ customer: () => json({ ...customerDetail(), preferences: { estilo: 'PREF-SECRETA' }, internal_notes: 'NOTA-INTERNA' }) });
    const { html } = await get();
    expect(html).not.toContain('PREF-SECRETA');
    expect(html).not.toContain('NOTA-INTERNA');
  });

  test('los enlaces de actividad apuntan a las URL exactas y solo llevan UUID y códigos', async () => {
    okBackend();
    const { doc } = await get();
    expect(linkByText(doc, 'Ver su actividad')?.getAttribute('href')).toBe(`/admin/auditoria?actor_id=${CUSTOMER_ID}`);
    expect(linkByText(doc, 'Ver quién consultó este perfil')?.getAttribute('href')).toBe(`/admin/auditoria?entity_type=profile&entity_id=${CUSTOMER_ID}`);
  });

  test('ningún enlace de la página usa data-astro-prefetch distinto de "false" ni precarga el perfil', async () => {
    okBackend();
    const { doc } = await get();
    const bad = [...doc.querySelectorAll('[data-astro-prefetch]')].filter((e) => e.getAttribute('data-astro-prefetch') !== 'false');
    expect(bad).toEqual([]);
    expect(doc.querySelector('link[rel="prefetch"], link[rel="prerender"], link[rel="preload"][as="document"]')).toBeNull();
  });

  test('no se pinta el Bearer ni se escribe en la consola del servidor', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    okBackend();
    const { html } = await get();
    expect(html).not.toContain(BEARER);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('tarjeta «Pedidos»', () => {
  test('con pedidos: OrdersTable con las filas del servidor y «Ver todos los pedidos (N)» a /admin/pedidos?user_id= con N = total', async () => {
    const items = [ONE, TWO, TWO + ONE, TWO * TWO, FIVE].map((n) => orderRow(n));
    okBackend({ orders: (s) => json(pageOf(items, s, { total: TWELVE })) });
    const { doc } = await get();
    expect([...doc.querySelectorAll('main tbody tr')]).toHaveLength(FIVE);
    expect(text(doc.querySelector('main tbody tr'))).toContain('VAL-900001');
    const all = linkByText(doc, `Ver todos los pedidos (${TWELVE})`);
    expect(all?.getAttribute('href')).toBe(`/admin/pedidos?user_id=${CUSTOMER_ID}`);
  });

  test('cada pedido enlaza a /admin/pedidos/{order_id}', async () => {
    okBackend({ orders: (s) => json(pageOf([orderRow(ONE)], s)) });
    const { doc } = await get();
    const href = doc.querySelector('main tbody tr a')?.getAttribute('href') ?? '';
    expect(new URL(href, 'http://x.test').pathname).toBe(`/admin/pedidos/${orderRow(ONE).id}`);
  });

  test('sin pedidos: EmptyState «Este cliente aún no tiene pedidos» y sin tabla de pedidos', async () => {
    okBackend({ orders: (s) => json(pageOf([], s)) });
    const { doc } = await get();
    expect(main(doc)).toContain('Este cliente aún no tiene pedidos');
    expect(doc.querySelector('main tbody tr')).toBeNull();
  });

  test.each(SERVER_ERRORS)('el listado de pedidos falla (%i): el PERFIL se muestra, el bloque lleva Notice y «Reintentar», estado 200', async (status) => {
    okBackend({ orders: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.OK);
    expect(termOf(doc, 'Nombre')).toBe(PERSON.name);
    expect(linkByText(doc, 'Reintentar')).toBeDefined();
    expect(doc.querySelector('main tbody tr')).toBeNull();
    noLeaks(html);
  });

  test('«Reintentar» del bloque de pedidos vuelve a esta misma página (abre de nuevo y queda registrado)', async () => {
    okBackend({ orders: () => apiError(ST.UNAVAILABLE, 'internal_error') });
    const { doc } = await get();
    expect(urlOf(linkByText(doc, 'Reintentar')).pathname).toBe(`/admin/clientes/${CUSTOMER_ID}`);
  });

  test('pedidos con red caída: el perfil sobrevive', async () => {
    installBackend({ customer: () => json(customerDetail()), orders: () => Promise.reject(new TypeError('fetch failed')) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.OK);
    expect(termOf(doc, 'Correo')).toBe(PERSON.email);
    noLeaks(html);
  });

  test('pedidos devuelve 401: sesión cerrada y 302 al ingreso', async () => {
    okBackend({ orders: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, signOut } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(signOut).toHaveBeenCalled();
  });

  test('pedidos devuelve 403: «Sin permiso» (no se muestra el perfil)', async () => {
    okBackend({ orders: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(html).not.toContain(PERSON.email);
  });

  test('un 200 de pedidos con otra forma degrada el bloque, no la página', async () => {
    okBackend({ orders: () => json({ items: 'x' }) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(termOf(doc, 'Nombre')).toBe(PERSON.name);
  });

  test('un pedido hostil (destinatario) se escapa', async () => {
    okBackend({ orders: (s) => json(pageOf([orderRow(ONE, { recipient_name: HOSTILE })], s)) });
    const { html, doc } = await get();
    expect(html).not.toContain('<script id="pwn">');
    expect(doc.querySelector('main img')).toBeNull();
  });
});

describe('errores del perfil', () => {
  test('404 (UUID inexistente): /404 con estado 404 y sin datos (no-store lo pone el middleware: se comprueba en el E2E)', async () => {
    okBackend({ customer: () => apiError(ST.NOT_FOUND, 'not_found') });
    const { res, html } = await get(OTHER_ID);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(html).not.toContain(PERSON.email);
  });

  test.each(BAD_IDS)('un id que no es UUID (%j): 404 y NINGUNA lectura del perfil ni de pedidos (no-store: E2E)', async (id) => {
    const be = okBackend();
    const { res } = await get(id);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.customerReads()).toHaveLength(NONE);
    expect(be.orders()).toHaveLength(NONE);
  });

  test('403 del perfil: «Sin permiso»; 401: sesión cerrada y 302', async () => {
    okBackend({ customer: () => apiError(ST.FORBIDDEN, 'forbidden') });
    expect((await get()).res.status).toBe(ST.FORBIDDEN);
    okBackend({ customer: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const out = await get();
    expect(out.res.status).toBe(ST.FOUND);
    expect(out.signOut).toHaveBeenCalled();
  });

  test.each(SERVER_ERRORS)('perfil %i: 503 con Notice y «Reintentar», sin datos, no-store y sin trazas', async (status) => {
    okBackend({ customer: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(urlOf(linkByText(doc, 'Reintentar')).pathname).toBe(`/admin/clientes/${CUSTOMER_ID}`);
    expect(html).not.toContain(PERSON.email);
    noLeaks(html);
  });

  test('perfil sin red: 503 con «Reintentar»', async () => {
    installBackend({ customer: () => Promise.reject(new TypeError('fetch failed')), orders: (s) => json(pageOf([], s)) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(linkByText(doc, 'Reintentar')).toBeDefined();
    noLeaks(html);
  });

  test('un 200 del perfil con otra forma (null) es un 503, nunca un 500', async () => {
    okBackend({ customer: () => json(null) });
    const { res } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
  });
});

describe('«Volver a clientes» · `volver` solo es la consulta de la lista, sin q', () => {
  test('sin volver: enlace limpio a /admin/clientes', async () => {
    okBackend();
    const { doc } = await get();
    expect(backLink(doc)?.getAttribute('href')).toBe('/admin/clientes');
  });

  test('conserva página y rol, en orden canónico', async () => {
    okBackend();
    const { doc } = await get(CUSTOMER_ID, { query: `?volver=${encodeURIComponent('role=admin&page=2')}` });
    const u = urlOf(backLink(doc));
    expect(u.pathname).toBe('/admin/clientes');
    expect([...u.searchParams.entries()]).toEqual([['page', '2'], ['role', 'admin']]);
  });

  test('q del volver se IGNORA (PV-3): nunca vuelve a la URL', async () => {
    okBackend();
    const { doc } = await get(CUSTOMER_ID, { query: `?volver=${encodeURIComponent('q=ana%40cliente.test&role=customer')}` });
    const href = backLink(doc)?.getAttribute('href') ?? '';
    expect(href).not.toContain('ana');
    expect(urlOf(backLink(doc)).searchParams.get('role')).toBe('customer');
  });

  const HOSTILE_VOLVER: Record<string, string> = {
    'URL absoluta': 'https://evil.example',
    'ruta sin esquema': '//evil.example',
    'barra invertida': '/\\evil',
    'javascript:': 'javascript:alert(1)',
    '%2F%2Fevil': '%2F%2Fevil',
    'claves ajenas': 'role=admin&evil=1&next=//evil.example&user_id=x&__proto__=y&constructor=z',
    'saltos de línea': 'role=admin\r\nSet-Cookie: pwn=1\r\nLocation: https://evil.example',
    NUL: 'role=a\u0000b',
    'role inválido': 'role=otro&page=0',
    'valor largo': `role=${'a'.repeat(LONG_VOLVER)}`,
    'HTML en q': 'q=<script>alert(1)</script>"><a href=//evil.example>',
  };
  test.each(Object.entries(HOSTILE_VOLVER))('volver hostil (%s): el enlace sigue en /admin/clientes, sin parámetros ajenos', async (_name, volver) => {
    okBackend();
    const { doc } = await get(CUSTOMER_ID, { query: `?volver=${encodeURIComponent(volver)}` });
    const raw = backLink(doc)?.getAttribute('href') ?? '';
    const u = new URL(raw, 'http://internal.test');
    expect(u.origin).toBe('http://internal.test');
    expect(u.pathname).toBe('/admin/clientes');
    expect(raw.startsWith('//')).toBe(false);
    expect(raw.includes('\n') || raw.includes('\r') || raw.includes('\\')).toBe(false);
    expect([...u.searchParams.keys()].filter((k) => !['page', 'role'].includes(k))).toEqual([]);
    expect(raw.toLowerCase()).not.toContain('evil');
  });

  test('volver repetido: cuenta solo el primero y nunca da un destino ajeno', async () => {
    okBackend();
    const { doc } = await get(CUSTOMER_ID, { query: `?volver=role%3Dadmin&volver=${encodeURIComponent('https://evil.example')}` });
    expect(backLink(doc)?.getAttribute('href') ?? '').not.toContain('evil');
  });
});

describe('solo lectura (AC-2, RT-CA1): GET y nada más; HEAD y los demás métodos dan 405 sin llamar a la API', () => {
  test.each(['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])('%s → 405, Allow: GET, no-store y NINGUNA llamada (no se registra una apertura)', async (method) => {
    const be = okBackend();
    const { res } = await get(CUSTOMER_ID, { method });
    expect(res.status).toBe(ST.METHOD_NOT_ALLOWED);
    expect(res.headers.get('allow')).toBe('GET');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(be.calls).toHaveLength(NONE);
  });

  test('un HEAD con un id que no es UUID también da 405 (el método se juzga antes que el id)', async () => {
    const be = okBackend();
    const { res } = await get('abc', { method: 'HEAD' });
    expect(res.status).toBe(ST.METHOD_NOT_ALLOWED);
    expect(be.calls).toHaveLength(NONE);
  });
});

describe('el id de la ruta no es la identidad del solicitante (PV-9)', () => {
  test('abrir el propio perfil de administrador funciona igual: el id de la ruta decide, no la sesión', async () => {
    const be = okBackend();
    await get(USER_ID);
    expect(be.customerReads()[NONE].url.pathname).toBe(`/api/v1/identity/admin/customers/${USER_ID}`);
    expect(be.orders()[NONE].params.user_id).toBe(USER_ID);
  });

  test('ninguna petición lleva el id del solicitante como user_id cuando se abre otro cliente', async () => {
    const be = okBackend();
    await get(OTHER_ID);
    be.data().forEach((c) => expect(c.url.href).not.toContain(USER_ID));
  });
});
