import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import NoDisponible from '../../src/pages/admin/no-disponible.astro';
import Asistente from '../../src/pages/admin/asistente.astro';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { parseHtml } from '../helpers/render';
import { ST } from '../helpers/t142';
import { BEARER, NO_STORE, ORIGIN, SESSION, SESSION_EMAIL, USER_ID, json } from '../helpers/t129';
import { BACKEND_MSG, GUIDE_PATH, HOSTILE, ME_PATH, SECTIONS, apiError, guide, installAssistantBackend, pending } from '../helpers/t202';
import { text } from '../helpers/ui';

// T-202 · ruta GET /admin/asistente con la Container API y un `fetch` falso como backend de identity y assistant (E-A10, D-058).
// Como en T-167, `rewrite` se sustituye por una respuesta con el estado de la página destino; requireAdmin y adminErrorResponse son los reales.
// El E2E contra el backend real queda para cuando T-201 esté integrado; el del navegador es `e2e/t202-asistente.spec.ts` (con stub).
const hoisted = vi.hoisted(() => {
  const FORBIDDEN_CODE = 403;
  const UNAVAILABLE_CODE = 503;
  const NOT_FOUND_CODE = 404;
  const OK_CODE = 200;
  const status: Record<string, number> = { '/admin/sin-permiso': FORBIDDEN_CODE, '/admin/no-disponible': UNAVAILABLE_CODE, '/404': NOT_FOUND_CODE };
  return { rewrites: [] as string[], status, ok: OK_CODE };
});

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));
vi.mock('../../src/lib/server/admin', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/lib/server/admin')>();
  const wrap = (a: Parameters<typeof real.requireAdmin>[0]) => ({
    locals: a.locals,
    url: a.url,
    request: a.request,
    cookies: a.cookies,
    rewrite: async (path: string) => {
      hoisted.rewrites.push(path);
      return new Response(`rewrite:${path}`, { status: hoisted.status[path] ?? hoisted.ok });
    },
  });
  return {
    ...real,
    requireAdmin: (a: Parameters<typeof real.requireAdmin>[0]) => real.requireAdmin(wrap(a) as never),
    adminErrorResponse: (a: Parameters<typeof real.adminErrorResponse>[0], e: unknown) => real.adminErrorResponse(wrap(a) as never, e),
  };
});

const NONE = 0;
const ONE = 1;
const FOUND = ST.FOUND;
const OK = ST.OK;
const PATH = '/admin/asistente';
const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER, 'invalid_response'];
const NOTE = 'Esta guía se actualiza con una nueva versión revisada; el asistente responde solo con este texto.';
const LONG_DATE = '28 de noviembre de 2026';
const PAGE_SRC = resolve(import.meta.dirname, '../../src/pages/admin/asistente.astro');
// Acepta "La guía está vacía"; rechaza "no es válido".
// https://regex101.com/?regex=vac%C3%ADa&flags=i&testString=La%20gu%C3%ADa%20est%C3%A1%20vac%C3%ADa
const EMPTY_WORD = /vac[ií]a/i;
// Acepta "no es válido"; rechaza "está vacía".
// https://regex101.com/?regex=no%20es%20v%C3%A1lid&flags=i&testString=El%20archivo%20de%20la%20gu%C3%ADa%20no%20es%20v%C3%A1lido
const INVALID_WORD = /no es v[aá]lid/i;

let signOut: ReturnType<typeof vi.fn>;
type Init = { session?: unknown; cookie?: string };

async function get(query = '', init: Init = {}) {
  const request = new Request(`${ORIGIN}${PATH}${query}`, { headers: { cookie: init.cookie ?? COOKIE_HEADER } });
  const session = 'session' in init ? init.session : SESSION;
  const supabase = { auth: { signOut } };
  const container = await AstroContainer.create();
  container.insertPageRoute('/admin/no-disponible', NoDisponible);
  const res = await container.renderToResponse(Asistente, { request, locals: { session, supabase } as never, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

const main = (d: Document): string => text(d.querySelector('main'));
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const dd = (d: Document, term: string): string | undefined => {
  const dt = [...d.querySelectorAll('dt')].find((e) => text(e) === term);
  return dt ? text(dt.parentElement?.querySelector('dd')) : undefined;
};
const states = (d: Document): string[] => [...d.querySelectorAll('main .pill')].map((e) => text(e));

beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
  hoisted.rewrites.length = NONE;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin/asistente · guía vigente', () => {
  test('200: único h1 con «Asistente», noindex y respuesta privada sin caché', async () => {
    installAssistantBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toContain('Asistente');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('pide /identity/me y luego UNA GET a la guía con el Bearer de la sesión; nada más, nada que no sea GET', async () => {
    const be = installAssistantBackend();
    await get();
    expect(be.calls[NONE].url.pathname).toBe(ME_PATH);
    expect(be.guideCalls()).toHaveLength(ONE);
    expect(be.guideCalls()[NONE].url.pathname).toBe(GUIDE_PATH);
    expect(be.guideCalls()[NONE].url.search).toBe('');
    expect(be.calls.every((c) => c.method === 'GET')).toBe(true);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(be.others()).toHaveLength(NONE);
  });

  test('estado «Vigente» (y no «Pendiente») con la versión, «Aprobada por» y la fecha larga en español', async () => {
    installAssistantBackend();
    const { doc } = await get();
    expect(states(doc)).toEqual(['Vigente']);
    expect(dd(doc, 'Versión')).toBe('v1-demo');
    expect(dd(doc, 'Aprobada por')).toBe('Gerente de Prueba');
    expect(dd(doc, 'Fecha de aprobación')).toBe(LONG_DATE);
    expect(main(doc)).not.toContain('2026-11-28');
  });

  test('la fecha no se corre un día por la zona horaria (primer y último día del año)', async () => {
    installAssistantBackend({ guide: () => json(guide({ reviewed_on: '2026-01-01' })) });
    expect(dd((await get()).doc, 'Fecha de aprobación')).toBe('1 de enero de 2026');
    installAssistantBackend({ guide: () => json(guide({ reviewed_on: '2026-12-31' })) });
    expect(dd((await get()).doc, 'Fecha de aprobación')).toBe('31 de diciembre de 2026');
  });

  test('las secciones salen en el orden recibido, cada una con su título (h3) y su cuerpo con los saltos de línea', async () => {
    installAssistantBackend();
    const { doc, html } = await get();
    const titles = [...doc.querySelectorAll('main h3')].map((h) => text(h));
    expect(titles).toEqual(SECTIONS.map((s) => s.title));
    const first = doc.querySelectorAll('main li')[NONE];
    expect(text(first)).toContain('Primera línea del cuidado.');
    expect(text(first)).toContain('Segunda línea, tras un salto de línea.');
    // El salto de línea llega intacto al HTML (se pinta con white-space), no se convierte en <br> ni se pierde.
    expect(html).toContain('Primera línea del cuidado.\nSegunda línea, tras un salto de línea.');
    expect(doc.querySelectorAll('main li br')).toHaveLength(NONE);
    expect(main(doc)).not.toContain('No hay secciones');
  });

  test('«Vigente» sin secciones: se dice que no hay secciones y no hay lista vacía', async () => {
    installAssistantBackend({ guide: () => json(guide({ sections: [] })) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(main(doc)).toContain('No hay secciones para mostrar');
    expect(doc.querySelectorAll('main li')).toHaveLength(NONE);
  });

  test.each([
    ['vigente', guide()],
    ['pendiente por empty', pending('empty')],
    ['pendiente por invalid', pending('invalid')],
  ])('la nota fija aparece siempre (%s)', async (_n, body) => {
    installAssistantBackend({ guide: () => json(body) });
    expect(main((await get()).doc)).toContain(NOTE);
  });

  test('encabezados en orden: h1 → h2 (Estado, Secciones) → h3 (una por sección); sin saltos de nivel', async () => {
    installAssistantBackend();
    const { doc } = await get();
    const levels = [...doc.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName[ONE]));
    expect(levels[NONE]).toBe(ONE);
    levels.forEach((l, i) => i > NONE && expect(l - levels[i - ONE], `salto en ${i}`).toBeLessThanOrEqual(ONE));
    const h2 = [...doc.querySelectorAll('main h2')].map((h) => text(h));
    expect(h2).toEqual(['Estado', 'Secciones']);
    expect(doc.querySelectorAll('main h3')).toHaveLength(SECTIONS.length);
  });

  test('semántica: las secciones van en una lista ordenada y los datos de aprobación en una lista de definiciones', async () => {
    installAssistantBackend();
    const { doc } = await get();
    expect(doc.querySelectorAll('main ol > li')).toHaveLength(SECTIONS.length);
    expect(doc.querySelectorAll('main dl')).toHaveLength(ONE);
    expect([...doc.querySelectorAll('main dt')].map((e) => text(e))).toEqual(['Versión', 'Aprobada por', 'Fecha de aprobación']);
  });

  test('es de solo lectura: ni formularios, ni campos, ni botones de edición', async () => {
    installAssistantBackend();
    const { doc } = await get();
    expect(doc.querySelectorAll('main form, main input, main textarea, main select, main button')).toHaveLength(NONE);
  });
});

describe('GET /admin/asistente · guía pendiente', () => {
  test('problem=empty: «Pendiente» (no «Vigente») con su motivo (la guía está vacía) y sin datos de aprobación inventados', async () => {
    installAssistantBackend({ guide: () => json(pending('empty')) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(states(doc)).toEqual(['Pendiente']);
    expect(main(doc)).toMatch(EMPTY_WORD);
    expect(main(doc)).not.toMatch(INVALID_WORD);
    expect(dd(doc, 'Versión')).toBe('—');
    expect(dd(doc, 'Aprobada por')).toBe('—');
    expect(dd(doc, 'Fecha de aprobación')).toBe('—');
    expect(main(doc)).toContain('No hay secciones para mostrar');
  });

  test('problem=invalid: «Pendiente» con un motivo distinto (el archivo no es válido)', async () => {
    installAssistantBackend({ guide: () => json(pending('invalid')) });
    const { res, doc } = await get();
    expect(res.status).toBe(OK);
    expect(states(doc)).toEqual(['Pendiente']);
    expect(main(doc)).toMatch(INVALID_WORD);
    expect(main(doc)).not.toMatch(EMPTY_WORD);
  });

  test('los dos motivos producen textos distintos', async () => {
    installAssistantBackend({ guide: () => json(pending('empty')) });
    const a = main((await get()).doc);
    installAssistantBackend({ guide: () => json(pending('invalid')) });
    const b = main((await get()).doc);
    expect(a).not.toBe(b);
  });

  test('pendiente: también lleva la respuesta privada sin caché y la nota fija', async () => {
    installAssistantBackend({ guide: () => json(pending('empty')) });
    const { res, doc } = await get();
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(main(doc)).toContain(NOTE);
  });

  test('pendiente con campos a medias (versión sin firma ni fecha): lo que hay se muestra y lo que falta, «—»', async () => {
    installAssistantBackend({ guide: () => json(guide({ available: false, problem: 'invalid', reviewed_by: null, reviewed_on: null, sections: [] })) });
    const { doc } = await get();
    expect(states(doc)).toEqual(['Pendiente']);
    expect(dd(doc, 'Versión')).toBe('v1-demo');
    expect(dd(doc, 'Aprobada por')).toBe('—');
    expect(dd(doc, 'Fecha de aprobación')).toBe('—');
  });
});

describe('GET /admin/asistente · respuesta incoherente (available y problem se contradicen)', () => {
  test.each([
    ['available=true con problem=empty', guide({ available: true, problem: 'empty' })],
    ['available=true con problem=invalid', guide({ available: true, problem: 'invalid' })],
    ['available=false sin problem', guide({ available: false, problem: null })],
  ])('%s → «No disponible» (503): ni «Vigente» ni «Pendiente», sin datos ni trazas, sesión abierta', async (_n, body) => {
    installAssistantBackend({ guide: () => json(body) });
    const { res, html, doc } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(text(doc.querySelector('h1'))).toContain('no disponible');
    expect(states(doc)).toHaveLength(NONE);
    expect(html).not.toContain(SECTIONS[NONE].title);
    expect(signOut).not.toHaveBeenCalled();
    noLeaks(html);
  });
});

describe('GET /admin/asistente · el texto de la API es texto, nunca HTML', () => {
  const hostile = guide({
    version: HOSTILE,
    reviewed_by: HOSTILE,
    sections: [{ key: HOSTILE, title: HOSTILE, body: `${HOSTILE}\n${HOSTILE}` }],
  });

  test('versión, firmante, título y cuerpo con <script> o <img onerror> salen escapados', async () => {
    installAssistantBackend({ guide: () => json(hostile) });
    const { res, html, doc } = await get();
    expect(res.status).toBe(OK);
    expect(html).not.toContain('<script>window.__pwn');
    expect(html).not.toContain('<img src=x');
    expect(doc.querySelector('main script')).toBeNull();
    expect(doc.querySelector('main img')).toBeNull();
    expect(doc.querySelector('[onerror]')).toBeNull();
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(main(doc)).toContain(HOSTILE);
  });

  test('el texto hostil no crea elementos extra dentro de <main>', async () => {
    installAssistantBackend();
    const base = (await get()).doc.querySelectorAll('main *').length;
    installAssistantBackend({ guide: () => json(guide({ sections: SECTIONS.map((s) => ({ ...s, title: HOSTILE, body: HOSTILE })) })) });
    expect((await get()).doc.querySelectorAll('main *').length).toBe(base);
  });

  test('la fuente de la página no usa set:html ni fragmentos HTML en crudo', () => {
    const src = readFileSync(PAGE_SRC, 'utf8');
    expect(src).not.toContain('set:html');
    expect(src).not.toContain('innerHTML');
    expect(src).not.toContain('<Fragment');
  });
});

describe('GET /admin/asistente · autorización y errores', () => {
  test('sin sesión → 302 al ingreso con next, sin tocar la API y sin datos', async () => {
    const be = installAssistantBackend();
    const { res, html } = await get('?x=1', { session: null });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?x=1`)}`);
    expect(be.calls).toHaveLength(NONE);
    expect(html).toBe('');
  });

  test('un cliente (rol ≠ admin) recibe «Sin permiso» (403) y NINGUNA llamada a la guía; sin datos en la respuesta', async () => {
    const be = installAssistantBackend({ role: 'customer' });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
    expect(be.guideCalls()).toHaveLength(NONE);
    expect(html).not.toContain(SECTIONS[NONE].title);
    expect(html).not.toContain('Gerente de Prueba');
    expect(signOut).not.toHaveBeenCalled();
  });

  test.each(['', 'ADMIN', 'superadmin', 'admin '])('rol %j no es admin: 403 y sin llamada a la guía', async (role) => {
    const be = installAssistantBackend({ role });
    const { res } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.guideCalls()).toHaveLength(NONE);
  });

  test('/identity/me responde 401 → signOut y 302 al ingreso con next', async () => {
    const be = installAssistantBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res } = await get();
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(PATH)}`);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(be.guideCalls()).toHaveLength(NONE);
  });

  test('/identity/me responde 5xx → «No disponible» (503) sin pedir la guía', async () => {
    const be = installAssistantBackend({ me: () => apiError(ST.UNAVAILABLE, 'auth_unavailable') });
    const { res } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(be.guideCalls()).toHaveLength(NONE);
  });

  test('un 401 de la guía → signOut y 302 al ingreso con next; sin datos', async () => {
    installAssistantBackend({ guide: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const { res, html } = await get();
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(PATH)}`);
    expect(signOut).toHaveBeenCalledTimes(ONE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(html).not.toContain(SECTIONS[NONE].title);
  });

  test('un 403 de la guía → «Sin permiso» (403), sin datos y sin cerrar la sesión', async () => {
    installAssistantBackend({ guide: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(hoisted.rewrites).toEqual(['/admin/sin-permiso']);
    expect(signOut).not.toHaveBeenCalled();
    expect(html).not.toContain(SECTIONS[NONE].title);
  });

  test.each([
    ['503', () => apiError(ST.UNAVAILABLE, 'unavailable')],
    ['500', () => apiError(ST.SERVER_ERROR, 'internal_error')],
    ['502', () => apiError(ST.BAD_GATEWAY, 'bad_gateway')],
    ['error de red', (): Response => { throw new TypeError('fetch failed'); }],
    ['forma inválida (200 con otro cuerpo)', () => json({ unexpected: true })],
    ['fecha mala', () => json(guide({ reviewed_on: '28/11/2026' }))],
    ['problem desconocido', () => json(guide({ problem: 'raro' as never }))],
  ])('guía con %s → «No disponible» (503) real, sin trazas ni datos y la sesión sigue abierta', async (_n, handler) => {
    installAssistantBackend({ guide: handler });
    const { res, html, doc } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(text(doc.querySelector('h1'))).toContain('no disponible');
    expect(signOut).not.toHaveBeenCalled();
    expect(html).not.toContain(SECTIONS[NONE].title);
    noLeaks(html);
  });

  test('un 404 de la guía (T-201 sin desplegar) se reescribe a /404 y no filtra el mensaje del backend', async () => {
    installAssistantBackend({ guide: () => apiError(ST.NOT_FOUND, 'not_found') });
    const { res, html } = await get();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(hoisted.rewrites).toEqual(['/404']);
    noLeaks(html);
  });
});

describe('GET /admin/asistente · menú', () => {
  test('«Asistente» es un enlace a /admin/asistente con aria-current="page" y sin «Pronto»; las deshabilitadas conservan «Pronto»', async () => {
    installAssistantBackend();
    const { doc } = await get();
    const nav = doc.querySelector('nav[aria-label="Administración"]')!;
    const current = nav.querySelector('a[href="/admin/asistente"]');
    expect(current?.getAttribute('aria-current')).toBe('page');
    expect(text(current)).toContain('Asistente');
    expect(text(current)).not.toContain('Pronto');
    expect(nav.querySelectorAll('[aria-current]')).toHaveLength(ONE);
    const disabled = [...nav.querySelectorAll('[aria-disabled="true"]')];
    expect(disabled).toHaveLength(ADMIN_NAV.filter((e) => !e.enabled).length);
    expect(disabled.map((e) => text(e)).join(' ')).not.toContain('Asistente');
    disabled.forEach((e) => expect(text(e)).toContain('Pronto'));
  });

  test('la entrada está en ADMIN_NAV entre «Reportes» y «Clientes», habilitada, con su ruta', () => {
    const sections = ADMIN_NAV.map((e) => e.section);
    expect(ADMIN_NAV.find((e) => e.section === 'asistente')).toMatchObject({ label: 'Asistente', href: '/admin/asistente', enabled: true });
    expect(sections.indexOf('asistente')).toBe(sections.indexOf('reportes') + ONE);
    expect(sections.indexOf('clientes')).toBe(sections.indexOf('asistente') + ONE);
    expect(ADMIN_NAV.filter((e) => e.href === '/admin/asistente')).toHaveLength(ONE);
    expect(new Set(ADMIN_NAV.map((e) => e.icon)).size).toBe(ADMIN_NAV.length);
  });

  test('el menú de otra pantalla (reportes) ya no marca «Asistente» como actual y sí lo enlaza', async () => {
    const { default: Reportes } = await import('../../src/pages/admin/reportes.astro');
    installAssistantBackend();
    const container = await AstroContainer.create();
    const request = new Request(`${ORIGIN}/admin/reportes`, { headers: { cookie: COOKIE_HEADER } });
    const res = await container.renderToResponse(Reportes, { request, locals: { session: SESSION, supabase: { auth: { signOut } } } as never, routeType: 'page' });
    const doc = parseHtml(await res.text());
    const link = doc.querySelector('nav[aria-label="Administración"] a[href="/admin/asistente"]');
    expect(link).not.toBeNull();
    expect(link?.hasAttribute('aria-current')).toBe(false);
  });
});

describe('GET /admin/asistente · privacidad y minimización', () => {
  test('la página no pinta el correo, el id del usuario ni el token de la sesión', async () => {
    installAssistantBackend();
    const { html } = await get();
    [SESSION_EMAIL, USER_ID, BEARER].forEach((v) => expect(html, v).not.toContain(v));
  });

  test('la petición no lleva parámetros de la URL de la página hacia el API (la guía es única)', async () => {
    const be = installAssistantBackend();
    await get('?version=otra&id=1');
    expect(be.guideCalls()).toHaveLength(ONE);
    expect(be.guideCalls()[NONE].url.search).toBe('');
  });
});
