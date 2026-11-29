import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Cuenta from '../../src/pages/cuenta/index.astro';
import { parseHtml } from '../helpers/render';
import { HTTP } from '../helpers/t127';
import { NO_STORE, ORIGIN, SESSION, SESSION_EMAIL, USER_ID, installBackend, serverError } from '../helpers/t129';
import { pageCalls } from '../helpers/t154';
import { ASESOR, INTERNAL, NONE, ONE, ORDERS, RECOMMEND, TASTES, assistantBlock, controlsIn, headingsOf, named, nameOf, rawBlock, widgetOf } from '../helpers/t190';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-190 · CA-ASSISTANT-42 (SPEC §11.3, UC-11, RF11.03): /cuenta tiene el bloque «Asistente VALMONT» con accesos a producto, pedidos,
// recomendaciones y «Mis gustos», y el enlace «Consultar con un asesor» → /nosotros#contacto; sin JavaScript hay un enlace al catálogo.
// Container API (entorno node), backend de identity simulado y sesión en `locals` (el middleware no corre aquí).
// El clic y el evento `valmont:assistant:open` se prueban en el E2E (e2e/t190-cuenta-asistente.spec.ts): aquí, el marcado que entrega el servidor.
const FULL_NAME = 'Ana Torres';
const MIN_ENTRIES = 4;
const LOGIN_REDIRECT = '/ingresar?next=%2Fcuenta';

function supabaseMock() {
  const signOut = vi.fn(async () => ({ error: null }));
  return { auth: { signOut }, signOut };
}
let sb: ReturnType<typeof supabaseMock>;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function cuenta(session: unknown = SESSION) {
  const request = new Request(`${ORIGIN}/cuenta`);
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(Cuenta, {
    request,
    locals: { session: session as App.Locals['session'], supabase: sb as unknown as App.Locals['supabase'] },
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
/** Accesos del bloque: todos los controles salvo el enlace al asesor. */
const entries = (block: Element): Element[] => controlsIn(block).filter((c) => !ASESOR.test(nameOf(c)));

describe('CA-ASSISTANT-42 · el bloque «Asistente VALMONT» de /cuenta', () => {
  test('hay exactamente un encabezado «Asistente VALMONT» dentro de main, con su sección', async () => {
    installBackend({ full_name: FULL_NAME });
    const { res, doc } = await cuenta();
    expect(res.status).toBe(HTTP.OK);
    expect(headingsOf(doc)).toHaveLength(ONE);
    expect(assistantBlock(doc), 'el encabezado va dentro de una sección o región').not.toBeNull();
  });

  test('ofrece al menos cuatro accesos con nombre accesible: pedidos, recomendaciones, «Mis gustos» y producto', async () => {
    installBackend();
    const { doc } = await cuenta();
    const block = assistantBlock(doc)!;
    const found = entries(block);
    expect(found.length, 'accesos del bloque').toBeGreaterThanOrEqual(MIN_ENTRIES);
    found.forEach((c) => expect(nameOf(c), 'cada acceso tiene nombre').not.toBe(''));
    expect(named(block, TASTES)).toHaveLength(ONE);
    expect(named(block, ORDERS).length).toBeGreaterThanOrEqual(ONE);
    expect(named(block, RECOMMEND).length).toBeGreaterThanOrEqual(ONE);
    const rest = found.filter((c) => ![TASTES, ORDERS, RECOMMEND].some((re) => re.test(nameOf(c))));
    expect(rest.length, 'queda al menos un acceso de producto').toBeGreaterThanOrEqual(ONE);
  });

  test('los nombres de los accesos no se repiten (un lector de pantalla los distingue)', async () => {
    installBackend();
    const { doc } = await cuenta();
    const names = entries(assistantBlock(doc)!).map((c) => nameOf(c).toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  test('«Consultar con un asesor» es un único enlace a /nosotros#contacto', async () => {
    installBackend();
    const { doc } = await cuenta();
    const asesor = named(doc.querySelector('main')!, ASESOR);
    expect(asesor).toHaveLength(ONE);
    expect(asesor[NONE].tagName).toBe('A');
    expect(asesor[NONE].getAttribute('href')).toBe('/nosotros#contacto');
    expect(assistantBlock(doc)!.contains(asesor[NONE]), 'el enlace pertenece al bloque').toBe(true);
  });

  test('sin JavaScript hay un enlace al catálogo dentro del bloque', async () => {
    installBackend();
    const { html } = await cuenta();
    expect(rawBlock(html)).toContain('href="/relojes"');
  });

  test('todo enlace del bloque es interno, sin javascript: ni controladores en línea', async () => {
    installBackend();
    const { doc } = await cuenta();
    const block = assistantBlock(doc)!;
    block.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href') ?? '';
      expect(INTERNAL.test(href), `href ${href}`).toBe(true);
    });
    expect(block.querySelectorAll('[onclick], [onmouseover], [onfocus], script[src^="http"]')).toHaveLength(NONE);
  });

  test('el bloque se muestra igual para un cliente y para un administrador', async () => {
    installBackend({ role: 'customer' });
    const customer = assistantBlock((await cuenta()).doc)!;
    vi.unstubAllGlobals();
    installBackend({ role: 'admin' });
    const admin = assistantBlock((await cuenta()).doc)!;
    expect(entries(admin).map(nameOf)).toEqual(entries(customer).map(nameOf));
  });

  test('el bloque no incluye datos de la cuenta (correo, identificador, nombre)', async () => {
    installBackend({ full_name: FULL_NAME });
    const { html } = await cuenta();
    const raw = rawBlock(html);
    expect(raw.length).toBeGreaterThan(NONE);
    [SESSION_EMAIL, USER_ID, FULL_NAME].forEach((secret) => expect(raw).not.toContain(secret));
  });

  test('la página sigue haciendo UNA sola lectura propia (GET /identity/me): el bloque no llama a la API del asistente', async () => {
    const backend = installBackend();
    await cuenta();
    const own = pageCalls(backend.calls);
    expect(own).toHaveLength(ONE);
    expect(own[NONE].url).toBe('http://api.test:8000/api/v1/identity/me');
    expect(backend.calls.filter((c) => c.url.includes('assistant'))).toEqual([]);
  });

  test('el widget de StoreLayout sigue presente y sin producto (en Mi cuenta no hay «Información de [reloj]»)', async () => {
    installBackend();
    const { doc } = await cuenta();
    const widget = widgetOf(doc);
    expect(widget).not.toBeNull();
    expect(widget!.getAttribute('data-product-slug')).toBeNull();
    expect(widget!.getAttribute('data-product-name')).toBeNull();
    expect(doc.querySelector('main valmont-assistant')).toBeNull();
  });
});

describe('T-190 · sin regresiones en Mi cuenta', () => {
  test('el formulario de perfil, los enlaces de actividad y «Cerrar sesión» siguen donde estaban', async () => {
    installBackend({ full_name: FULL_NAME, role: 'admin' });
    const { res, doc } = await cuenta();
    expect(res.status).toBe(HTTP.OK);
    expect(doc.querySelector('input[name="full_name"]')?.getAttribute('value')).toBe(FULL_NAME);
    ['phone', 'birth_date'].forEach((n) => expect(doc.querySelector(`input[name="${n}"]`), n).not.toBeNull());
    const hrefs = [...doc.querySelectorAll('main a[href]')].map((a) => a.getAttribute('href'));
    ['/cuenta/pedidos', '/cuenta/lista-de-deseos', '/admin'].forEach((h) => expect(hrefs, h).toContain(h));
    expect(doc.querySelector('form[action="/salir"] button[type="submit"]')).not.toBeNull();
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
  });

  test('la respuesta sigue siendo privada y no se cachea', async () => {
    installBackend();
    const { res } = await cuenta();
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('sin sesión redirige al ingreso (302), sin llamar a la API y sin pintar el bloque', async () => {
    const backend = installBackend();
    const { res, html } = await cuenta(null);
    expect(res.status).toBe(HTTP.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_REDIRECT);
    expect(backend.calls).toEqual([]);
    expect(html).not.toContain('Asistente VALMONT');
  });

  test('si el perfil no carga (503) la página responde con su aviso, sin trazas, y no se rompe', async () => {
    installBackend({}, () => serverError());
    const { res, html } = await cuenta();
    expect(res.status).toBe(HTTP.UNAVAILABLE);
    expect(html).toContain('No pudimos cargar tu perfil');
    ['TypeError', 'fetch failed', 'api.test', '.ts:'].forEach((w) => expect(html).not.toContain(w));
  });
});
