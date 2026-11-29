import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, describe, expect, test, vi } from 'vitest';
import Cuenta from '../../src/pages/cuenta/index.astro';
import Ingresar from '../../src/pages/ingresar.astro';
import { parseHtml } from '../helpers/render';
import { HTTP } from '../helpers/t127';
import { NO_STORE, ORIGIN, SESSION, installBackend } from '../helpers/t129';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-221 · /cuenta?contrasena=actualizada muestra el aviso; /ingresar enlaza «¿Olvidaste tu contraseña?» con /recuperar (identity SPEC §14, CA-IDENTITY-19).
const UPDATED = 'Tu contraseña se actualizó. Cerramos tus otras sesiones abiertas.';
const NONE = 0;
const ONE = 1;
const TWO = 2;

async function render(page: Parameters<AstroContainer['renderToResponse']>[0], path: string, session: unknown = SESSION) {
  const request = new Request(`${ORIGIN}${path}`);
  const container = await AstroContainer.create();
  const sb = { auth: { signOut: vi.fn(async () => ({ error: null })) } };
  const res = await container.renderToResponse(page, { request, locals: { session: session as App.Locals['session'], supabase: sb as unknown as App.Locals['supabase'] }, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /cuenta?contrasena=actualizada', () => {
  test('muestra el aviso exacto en una región de estado (role=status) y la página sigue siendo privada', async () => {
    installBackend();
    const { res, doc } = await render(Cuenta, '/cuenta?contrasena=actualizada');
    expect(res.status).toBe(HTTP.OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    const statuses = [...doc.querySelectorAll('[role="status"]')].map((el) => text(el));
    expect(statuses.some((t) => t.includes(UPDATED))).toBe(true);
  });

  test('sin el parámetro no hay aviso', async () => {
    installBackend();
    const { html } = await render(Cuenta, '/cuenta');
    expect(html).not.toContain(UPDATED);
  });

  test.each(['?contrasena=otra', '?contrasena=', '?contrasena=ACTUALIZADA', '?contrasena=<b>x</b>'])('un valor distinto (%s) no muestra el aviso ni se refleja', async (query) => {
    installBackend();
    const { html } = await render(Cuenta, `/cuenta${query}`);
    expect(html).not.toContain(UPDATED);
    expect(html).not.toContain('<b>x</b>');
  });

  test('el aviso convive con el de "Datos guardados" sin duplicarse', async () => {
    installBackend();
    const { doc } = await render(Cuenta, '/cuenta?contrasena=actualizada&guardado=1');
    const hits = [...doc.querySelectorAll('[role="status"]')].filter((el) => text(el).includes(UPDATED));
    expect(hits).toHaveLength(ONE);
  });
});

describe('GET /ingresar · enlace de recuperación', () => {
  test('«¿Olvidaste tu contraseña?» es un enlace a /recuperar, visible y único', async () => {
    const { doc } = await render(Ingresar, '/ingresar', null);
    const links = [...doc.querySelectorAll('a')].filter((a) => text(a) === '¿Olvidaste tu contraseña?');
    expect(links).toHaveLength(ONE);
    expect(links[NONE].getAttribute('href')).toBe('/recuperar');
  });

  test('el formulario de ingreso conserva sus dos campos y sin casillas "Recuérdame"', async () => {
    const { doc } = await render(Ingresar, '/ingresar', null);
    expect(doc.querySelectorAll('input:not([type="hidden"])')).toHaveLength(TWO);
    expect(doc.querySelectorAll('input[type="checkbox"]')).toHaveLength(NONE);
    expect(text(doc.body).toLowerCase()).not.toContain('recuérdame');
  });
});
