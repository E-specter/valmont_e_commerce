import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Recuperar from '../../src/pages/recuperar.astro';
import { parseHtml } from '../helpers/render';
import { BAD_GATEWAY, BAD_REQUEST, FORBIDDEN, GATEWAY_TIMEOUT, OK, SERVER_ERROR, SB, SEE_OTHER, SESSION_FAKE, TOO_MANY, UNAVAILABLE, UNPROCESSABLE, containsAny, type AuthErr } from '../helpers/t127';
import { EMAIL, GHOST } from '../helpers/t221';
import { text } from '../helpers/ui';

// T-221 · GET|POST /recuperar con la Container API y un Supabase simulado (identity SPEC §14: R-IDENT-REC-2, CA-IDENTITY-20 y CA-IDENTITY-23).
// El nombre del campo del correo se descubre del HTML del GET.
const ORIGIN = 'http://localhost:4321';
const NO_STORE = 'private, no-store';
const UNSUPPORTED_MEDIA = 415;
const NOT_FOUND = 404;
const NONE = 0;
const ONE = 1;
const LONG = 10_000;
const MAX_EMAIL = 320;
const SENT = 'Si el correo corresponde a una cuenta Valmont, te enviamos un enlace para elegir una nueva contraseña. Revisa tu bandeja de entrada y la de spam.';
const LINK_INVALID = 'El enlace no es válido o ya caducó. Pide uno nuevo y ábrelo en el mismo navegador donde lo pediste.';
const REDIRECT_TO = `${ORIGIN}/auth/callback?type=recovery&next=%2Fnueva-contrasena`;
const SENT_URL = '/recuperar?enviado=1';
const LEAK_WORDS = ['SUPABASE', 'ANON_KEY', '.ts:', 'at supabase', 'stack', 'AuthConfigError', 'ECONNREFUSED', 'fetch failed'];

type Reset = (email: string, opts: { redirectTo: string }) => Promise<{ data: unknown; error: AuthErr | null }>;
const ok: Reset = async () => ({ data: {}, error: null });

function client(reset: Reset = ok) {
  const resetPasswordForEmail = vi.fn(reset);
  return { auth: { resetPasswordForEmail }, resetPasswordForEmail };
}
type Sb = ReturnType<typeof client>;

async function render(init: { method?: string; query?: string; fields?: Record<string, string>; headers?: Record<string, string>; sb?: unknown; session?: unknown; body?: string }) {
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET';
  const body = hasBody ? (init.body ?? new URLSearchParams(init.fields ?? {}).toString()) : undefined;
  const headers: Record<string, string> = { ...(hasBody ? { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN } : {}), ...init.headers };
  const request = new Request(`${ORIGIN}/recuperar${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(Recuperar, { request, locals: { session: (init.session ?? null) as App.Locals['session'], supabase: init.sb as App.Locals['supabase'] }, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

let emailName: string;
beforeEach(async () => {
  const { doc } = await render({});
  const n = doc.querySelector('input[autocomplete="email"]')?.getAttribute('name');
  if (!n) throw new Error('El formulario de /recuperar no expone un campo de correo (autocomplete="email")');
  emailName = n;
});
afterEach(() => vi.restoreAllMocks());

const post = (email: string | undefined, sb: unknown, o: { headers?: Record<string, string>; session?: unknown } = {}) =>
  render({ method: 'POST', fields: email === undefined ? {} : { [emailName]: email }, sb, ...o });
const loc = (res: Response): string => res.headers.get('location') ?? '';
const alertText = (doc: Document): string => text(doc.querySelector('[role="alert"]'));
const pageText = (doc: Document): string => text(doc.body);

describe('GET /recuperar', () => {
  test('200, private no-store, un h1, un main, noindex y título', async () => {
    const { res, doc } = await render({});
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(doc.querySelectorAll('main')).toHaveLength(ONE);
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(text(doc.querySelector('title')).length).toBeGreaterThan(NONE);
  });

  test('formulario POST con un único campo de correo visible, etiquetado, y un botón de envío; sin alertas ni avisos', async () => {
    const { doc } = await render({});
    expect(doc.querySelector('form[method="post" i]')).not.toBeNull();
    const inputs = doc.querySelectorAll('input:not([type="hidden"])');
    expect(inputs).toHaveLength(ONE);
    const id = inputs[NONE].getAttribute('id');
    expect(id).toBeTruthy();
    expect(doc.querySelector(`label[for="${id}"]`)).not.toBeNull();
    expect(doc.querySelector('button[type="submit"]')).not.toBeNull();
    expect(doc.querySelectorAll('[role="alert"]')).toHaveLength(NONE);
    expect(pageText(doc)).not.toContain(SENT);
    expect(pageText(doc)).not.toContain(LINK_INVALID);
  });

  test('?enviado=1 muestra el aviso neutro exacto y no la alerta de enlace', async () => {
    const { res, doc } = await render({ query: '?enviado=1' });
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(pageText(doc)).toContain(SENT);
    expect(pageText(doc)).not.toContain(LINK_INVALID);
  });

  test('?error=enlace muestra el aviso de enlace no válido (con "mismo navegador") y no el de envío', async () => {
    const { res, doc } = await render({ query: '?error=enlace' });
    expect(res.status).toBe(OK);
    expect(pageText(doc)).toContain(LINK_INVALID);
    expect(pageText(doc)).not.toContain(SENT);
    expect(pageText(doc).toLowerCase()).toContain('mismo navegador');
  });

  test.each(['?enviado=0', '?enviado=true', '?error=otro', '?error=<script>alert(1)</script>'])('otro valor de la consulta (%s) no muestra ningún aviso ni se refleja', async (query) => {
    const { doc, html } = await render({ query });
    expect(pageText(doc)).not.toContain(SENT);
    expect(pageText(doc)).not.toContain(LINK_INVALID);
    expect(html).not.toContain('<script>alert(1)</script>');
  });

  test('con sesión → 303 a /cuenta, sin formulario', async () => {
    const { res } = await render({ session: SESSION_FAKE, sb: client() });
    expect(res.status).toBe(SEE_OTHER);
    expect(loc(res)).toBe('/cuenta');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('con sesión normal y ?error=enlace (enlace viejo) → 200 con el aviso de enlace no válido, sin formulario de recuperación operativo para enviar correos', async () => {
    const sb = client();
    const { res, doc } = await render({ query: '?error=enlace', session: SESSION_FAKE, sb });
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(pageText(doc)).toContain(LINK_INVALID);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  test('con sesión normal, cualquier otra consulta (?enviado=1, ?error=otro) sigue yendo a /cuenta', async () => {
    const a = await render({ query: '?enviado=1', session: SESSION_FAKE, sb: client() });
    const b = await render({ query: '?error=otro', session: SESSION_FAKE, sb: client() });
    [a, b].forEach(({ res }) => {
      expect(res.status).toBe(SEE_OTHER);
      expect(loc(res)).toBe('/cuenta');
    });
  });

  test('no pinta el correo de la URL (?email=…) ni ningún parámetro libre', async () => {
    const { html } = await render({ query: '?email=intruso@example.com&next=//evil.com' });
    expect(html).not.toContain('intruso@example.com');
  });
});

describe('POST /recuperar · seguridad de la petición', () => {
  test('Origin ajeno → 403 sin llamar a Auth', async () => {
    const sb = client();
    const { res } = await post(EMAIL, sb, { headers: { origin: 'https://evil.test' } });
    expect(res.status).toBe(FORBIDDEN);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  test('sin Origin → 403 sin llamar a Auth', async () => {
    const sb = client();
    const request = new Request(`${ORIGIN}/recuperar`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `${emailName}=${EMAIL}` });
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(Recuperar, { request, locals: { session: null, supabase: sb as never }, routeType: 'page' });
    expect(res.status).toBe(FORBIDDEN);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  test.each([
    ['JSON', 'application/json', JSON.stringify({ email: EMAIL })],
    ['texto plano', 'text/plain', EMAIL],
  ])('cuerpo %s (no es un formulario) → 415, no 500, sin llamar a Auth', async (_label, type, body) => {
    const sb = client();
    const { res } = await render({ method: 'POST', body, headers: { 'content-type': type }, sb });
    expect(res.status).toBe(UNSUPPORTED_MEDIA);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe('POST /recuperar · validación del correo (422)', () => {
  test.each([
    ['vacío', ''],
    ['solo espacios', '   '],
    ['sin arroba', 'no-es-correo'],
    ['sin dominio', 'ana@'],
    ['sin punto en el dominio', 'ana@example'],
    ['con espacios dentro', 'ana perez@example.com'],
    ['más de 320 caracteres', `${'a'.repeat(MAX_EMAIL)}@example.com`],
  ])('correo %s → 422 con aviso accesible, el campo marcado, sin llamar a Auth', async (_label, value) => {
    const sb = client();
    const { res, doc } = await post(value, sb);
    expect(res.status).toBe(UNPROCESSABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
    expect(doc.querySelectorAll('[role="alert"]').length).toBeGreaterThan(NONE);
    expect(doc.querySelector('input[autocomplete="email"]')?.getAttribute('aria-invalid')).toBe('true');
    expect(pageText(doc)).not.toContain(SENT);
  });

  test('sin el campo en el cuerpo → 422', async () => {
    const sb = client();
    const { res } = await post(undefined, sb);
    expect(res.status).toBe(UNPROCESSABLE);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  test('un cuerpo enorme no revienta: 422 o éxito, nunca 500', async () => {
    const sb = client();
    const { res } = await post('x'.repeat(LONG), sb);
    expect(res.status).toBe(UNPROCESSABLE);
  });

  test('el correo inválido se conserva en el formulario y no rompe el atributo (sin inyección de HTML)', async () => {
    const hostile = '"><img src=x onerror=alert(1)>@';
    const { doc, html } = await post(hostile, client());
    expect(html).not.toContain('"><img');
    expect(doc.querySelector('input[autocomplete="email"]')?.getAttribute('value')).toBe(hostile);
    expect(doc.querySelector('img[src="x"]')).toBeNull();
  });
});

describe('POST /recuperar · éxito y no enumeración (CA-IDENTITY-20, R-IDENT-REC-2)', () => {
  test('correo válido → 303 a /recuperar?enviado=1 con no-store', async () => {
    const { res } = await post(EMAIL, client());
    expect(res.status).toBe(SEE_OTHER);
    expect(new URL(loc(res), ORIGIN).pathname + new URL(loc(res), ORIGIN).search).toBe(SENT_URL);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('llama UNA vez a resetPasswordForEmail con el correo recortado y el redirectTo exacto', async () => {
    const sb = client();
    await post(`  ${EMAIL}  `, sb);
    expect(sb.resetPasswordForEmail).toHaveBeenCalledTimes(ONE);
    const [email, opts] = sb.resetPasswordForEmail.mock.calls[NONE];
    expect(email).toBe(EMAIL);
    expect(opts).toEqual({ redirectTo: REDIRECT_TO });
  });

  test('el redirectTo se arma con el origen de la petición, no con un valor del formulario ni de cabeceras', async () => {
    const sb = client();
    await render({ method: 'POST', fields: { [emailName]: EMAIL, redirectTo: 'https://evil.test/x', next: '//evil.com' }, headers: { host: 'evil.test', 'x-forwarded-host': 'evil.test' }, sb });
    const opts = sb.resetPasswordForEmail.mock.calls[NONE][ONE];
    expect(opts.redirectTo).toBe(REDIRECT_TO);
  });

  test('cuenta existente y cuenta inexistente: mismo estado, misma redirección y mismas cabeceras', async () => {
    const withAccount = await post(EMAIL, client());
    const withoutAccount = await post(GHOST, client(async () => ({ data: {}, error: { code: 'user_not_found', status: BAD_REQUEST, name: 'AuthApiError', message: 'User not found' } })));
    expect(withoutAccount.res.status).toBe(withAccount.res.status);
    expect(withoutAccount.res.status).toBe(SEE_OTHER);
    expect(loc(withoutAccount.res)).toBe(loc(withAccount.res));
    expect(withoutAccount.res.headers.get('cache-control')).toBe(withAccount.res.headers.get('cache-control'));
    expect(withoutAccount.html).toBe(withAccount.html);
  });

  test.each([
    ['user_not_found 400', { code: 'user_not_found', status: BAD_REQUEST, name: 'AuthApiError', message: 'User not found' }],
    ['email_not_found 404', { code: 'email_not_found', status: NOT_FOUND, name: 'AuthApiError', message: 'Email not found' }],
    ['validation_failed 422', { code: 'validation_failed', status: UNPROCESSABLE, name: 'AuthApiError', message: 'x' }],
    ['correo sin confirmar', { code: 'email_not_confirmed', status: BAD_REQUEST, name: 'AuthApiError', message: 'Email not confirmed' }],
    ['cuenta bloqueada (banned)', { code: 'user_banned', status: FORBIDDEN, name: 'AuthApiError', message: 'User is banned' }],
  ])('si Auth contesta "%s" sigue siendo 303 al mismo aviso (no revela nada de la cuenta)', async (_label, error) => {
    const { res } = await post(GHOST, client(async () => ({ data: {}, error })));
    expect(res.status).toBe(SEE_OTHER);
    expect(loc(res)).toBe(SENT_URL);
  });

  test('seguir la redirección muestra el mismo texto para ambos casos', async () => {
    const { doc } = await render({ query: '?enviado=1' });
    expect(pageText(doc)).toContain(SENT);
    // El aviso no nombra la cuenta ni da pistas ("no existe", "no encontramos"…).
    expect(containsAny(SENT, ['no existe', 'no encontr', 'no hay ninguna', 'registrad'])).toBe(false);
  });

  test('la respuesta de éxito no incluye el correo ni lo deja en la URL de destino', async () => {
    const { res } = await post(EMAIL, client());
    expect(loc(res)).not.toContain(EMAIL);
    expect(loc(res)).not.toContain('example.com');
  });
});

describe('POST /recuperar · errores de Auth que NO se distinguen (R-IDENT-REC-2: dependen de la cuenta)', () => {
  test.each([
    ['over_email_send_rate_limit 429 (intervalo por usuario)', { code: 'over_email_send_rate_limit', status: TOO_MANY, name: 'AuthApiError', message: 'Email rate limit exceeded' }],
    ['over_request_rate_limit 429', SB.rateLimit()],
    ['429 solo por status, sin code', { status: TOO_MANY, name: 'AuthApiError', message: 'x' }],
    ['500 (fallo de SMTP: solo ocurre si hay a quién enviar)', SB.serverError()],
    ['500 con code unexpected_failure', { code: 'unexpected_failure', status: SERVER_ERROR, name: 'AuthApiError', message: 'Error sending recovery email' }],
  ])('%s → el mismo 303 /recuperar?enviado=1 que el éxito', async (_label, error) => {
    const ok = await post(EMAIL, client());
    const { res, html } = await post(EMAIL, client(async () => ({ data: {}, error })));
    expect(res.status).toBe(SEE_OTHER);
    expect(loc(res)).toBe(SENT_URL);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(html).toBe(ok.html);
  });
});

describe('POST /recuperar · lo único que se distingue: Auth inalcanzable (503)', () => {
  test.each([
    ['red caída (AuthRetryableFetchError, sin status)', SB.network()],
    ['error sin status', { name: 'AuthUnknownError', message: 'x' }],
    ['502 de la pasarela', { status: BAD_GATEWAY, name: 'AuthApiError', message: 'Bad gateway' }],
    ['503', { status: UNAVAILABLE, name: 'AuthApiError', message: 'Unavailable' }],
    ['504', { status: GATEWAY_TIMEOUT, name: 'AuthApiError', message: 'Timeout' }],
  ])('%s → 503 con un aviso genérico, sin detalles técnicos y sin el aviso de éxito', async (_label, error) => {
    const { res, doc, html } = await post(EMAIL, client(async () => ({ data: {}, error })));
    expect(res.status).toBe(UNAVAILABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(alertText(doc).length).toBeGreaterThan(NONE);
    expect(loc(res)).toBe('');
    expect(pageText(doc)).not.toContain(SENT);
    expect(containsAny(html, LEAK_WORDS)).toBe(false);
  });

  test('si resetPasswordForEmail lanza una excepción → 503 sin trazas ni mensaje interno', async () => {
    const { res, doc, html } = await post(EMAIL, client(async () => {
      throw new Error('ECONNREFUSED 127.0.0.1:54321 at supabase.ts:12');
    }));
    expect(res.status).toBe(UNAVAILABLE);
    expect(alertText(doc).length).toBeGreaterThan(NONE);
    expect(containsAny(html, LEAK_WORDS)).toBe(false);
  });
});

describe('POST /recuperar · con sesión', () => {
  test('una persona con sesión no dispara correos: 303 a /cuenta y Auth no se llama', async () => {
    const sb: Sb = client();
    const { res } = await post(EMAIL, sb, { session: SESSION_FAKE });
    expect(res.status).toBe(SEE_OTHER);
    expect(loc(res)).toBe('/cuenta');
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  test('un POST con sesión y ?error=enlace en la URL tampoco envía nada: 303 a /cuenta y Auth no se llama', async () => {
    const sb: Sb = client();
    const { res } = await render({ method: 'POST', query: '?error=enlace', fields: { [emailName]: EMAIL }, sb, session: SESSION_FAKE });
    expect(res.status).toBe(SEE_OTHER);
    expect(loc(res)).toBe('/cuenta');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});
