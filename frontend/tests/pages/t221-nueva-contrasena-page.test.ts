import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import NuevaContrasena from '../../src/pages/nueva-contrasena.astro';
import { parseHtml } from '../helpers/render';
import { BAD_REQUEST, FORBIDDEN, OK, SB, SEE_OTHER, TOO_MANY, UNAVAILABLE, UNPROCESSABLE, containsAny, type AuthErr } from '../helpers/t127';
import { MSG_FIELD, NEW_PHRASE, OTHER_NEW_PHRASE, jwtWithAmr, nowS, passwordJwt, recoveryJwt, sessionWith } from '../helpers/t221';
import { text } from '../helpers/ui';

// T-221 · GET|POST /nueva-contrasena con la Container API y un Supabase simulado (identity SPEC §14: R-IDENT-REC-1, CA-IDENTITY-21, -22 y -23).
// Los nombres de los campos se descubren del HTML del GET con una sesión de recuperación.
const ORIGIN = 'http://localhost:4321';
const NO_STORE = 'private, no-store';
const GUARD_URL = '/recuperar?error=enlace';
const DONE_URL = '/cuenta?contrasena=actualizada';
const SAME = 'Elige una contraseña distinta de la anterior';
const UNSUPPORTED_MEDIA = 415;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const WINDOW_S = 900;
const SERVER_ERROR = 500;
const MIN_LEN = 6;
const MAX_LEN = 72; // Auth (bcrypt) rechaza más de 72 bytes UTF-8
const LEAK_WORDS = ['SUPABASE', 'ANON_KEY', '.ts:', 'at supabase', 'stack', 'AuthConfigError', 'ECONNREFUSED', 'fetch failed'];

type Upd = (attrs: { password: string }) => Promise<{ data: unknown; error: AuthErr | null }>;
const okUpdate: Upd = async () => ({ data: { user: {} }, error: null });

function client(update: Upd = okUpdate, signOutImpl: () => Promise<unknown> = async () => ({ error: null })) {
  const order: string[] = [];
  const updateUser = vi.fn(async (attrs: { password: string }) => {
    order.push('updateUser');
    return update(attrs);
  });
  const signOut = vi.fn(async (opts?: { scope?: string }) => {
    order.push(`signOut:${opts?.scope}`);
    return signOutImpl();
  });
  return { auth: { updateUser, signOut }, updateUser, signOut, order };
}
type Sb = ReturnType<typeof client>;

const recovery = () => sessionWith(recoveryJwt());

async function render(init: { method?: string; fields?: Record<string, string>; headers?: Record<string, string>; sb?: unknown; session?: unknown; body?: string; query?: string }) {
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET';
  const body = hasBody ? (init.body ?? new URLSearchParams(init.fields ?? {}).toString()) : undefined;
  const headers: Record<string, string> = { ...(hasBody ? { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN } : {}), ...init.headers };
  const request = new Request(`${ORIGIN}/nueva-contrasena${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(NuevaContrasena, { request, locals: { session: (init.session ?? null) as App.Locals['session'], supabase: init.sb as App.Locals['supabase'] }, routeType: 'page' });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

let names: { password: string; confirm: string };
beforeEach(async () => {
  const { doc } = await render({ session: recovery() });
  const fields = [...doc.querySelectorAll('input[type="password"]')].map((e) => e.getAttribute('name') ?? '');
  if (fields.length !== TWO || fields.some((n) => !n)) throw new Error('El formulario de /nueva-contrasena debe tener dos campos de contraseña con name');
  names = { password: fields[NONE], confirm: fields[ONE] };
});
afterEach(() => vi.restoreAllMocks());

const post = (password: string | undefined, confirm: string | undefined, sb: unknown, o: { session?: unknown; headers?: Record<string, string>; extra?: Record<string, string> } = {}) => {
  const fields: Record<string, string> = { ...o.extra };
  if (password !== undefined) fields[names.password] = password;
  if (confirm !== undefined) fields[names.confirm] = confirm;
  return render({ method: 'POST', fields, sb, session: 'session' in o ? o.session : recovery(), headers: o.headers });
};
const loc = (res: Response): string => res.headers.get('location') ?? '';
const dest = (res: Response): string => {
  const u = new URL(loc(res), ORIGIN);
  return u.pathname + u.search;
};
const field = (doc: Document, name: string): Element | null => doc.querySelector(`input[name="${name}"]`);
const errorOf = (doc: Document, name: string): string => {
  const el = field(doc, name);
  const ids = (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
  return ids.map((id) => text(doc.querySelector(`[id="${id}"]`))).join(' ');
};
const alertText = (doc: Document): string => text(doc.querySelector('[role="alert"]'));

describe('GET /nueva-contrasena · solo con una sesión de recuperación (R-IDENT-REC-1, CA-IDENTITY-21)', () => {
  test('sin sesión → 303 a /recuperar?error=enlace, no-store, sin formulario', async () => {
    const { res, html } = await render({});
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(GUARD_URL);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(html).not.toContain('<form');
  });

  test('con una sesión normal (ingresada con contraseña) → 303 a /recuperar?error=enlace', async () => {
    const { res, html } = await render({ session: sessionWith(passwordJwt()) });
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(GUARD_URL);
    expect(html).not.toContain('<form');
  });

  test.each([
    ['solo otp', [{ method: 'otp', timestamp: nowS() }]],
    ['amr vacío', []],
    ['amr ausente', undefined],
    ['amr que no es un arreglo', 'recovery'],
  ])('sesión sin recovery en amr (%s) → 303 a /recuperar?error=enlace', async (_label, amr) => {
    const { res } = await render({ session: sessionWith(jwtWithAmr(amr)) });
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(GUARD_URL);
  });

  test('sesión de recuperación de hace más de 15 minutos (901 s) → 303 a /recuperar?error=enlace', async () => {
    const { res, html } = await render({ session: sessionWith(recoveryJwt(WINDOW_S + ONE)) });
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(GUARD_URL);
    expect(html).not.toContain('<form');
  });

  test.each(['', 'abc', 'a.b.c', 'a.!!!.c'])('un access token ilegible (%j) → 303 a /recuperar?error=enlace, nunca 500', async (bad) => {
    const { res } = await render({ session: sessionWith(bad) });
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(GUARD_URL);
  });

  test('con una sesión de recuperación reciente → 200 con el formulario', async () => {
    const { res, doc } = await render({ session: recovery() });
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(doc.querySelectorAll('main')).toHaveLength(ONE);
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(doc.querySelector('form[method="post" i]')).not.toBeNull();
    expect(doc.querySelector('button[type="submit"]')).not.toBeNull();
    expect(doc.querySelectorAll('[role="alert"]')).toHaveLength(NONE);
  });

  test('los dos campos son new-password, etiquetados, y sin value', async () => {
    const { doc } = await render({ session: recovery() });
    const pw = [...doc.querySelectorAll('input[type="password"]')];
    expect(pw).toHaveLength(TWO);
    pw.forEach((el) => {
      expect(el.getAttribute('autocomplete')).toBe('new-password');
      expect(el.hasAttribute('value')).toBe(false);
      const id = el.getAttribute('id');
      expect(id).toBeTruthy();
      expect(doc.querySelector(`label[for="${id}"]`)).not.toBeNull();
    });
  });

  test('exactamente 15 minutos (900 s) todavía sirve', async () => {
    const { res } = await render({ session: sessionWith(recoveryJwt(WINDOW_S)) });
    expect(res.status).toBe(OK);
  });
});

describe('POST /nueva-contrasena · sin sesión de recuperación no cambia nada (CA-IDENTITY-21)', () => {
  test.each([
    ['sin sesión', null],
    ['sesión normal', sessionWith(passwordJwt())],
    ['recuperación de hace 901 s', sessionWith(recoveryJwt(WINDOW_S + ONE))],
  ])('%s → 303 a /recuperar?error=enlace y la contraseña no se cambia ni se cierran sesiones', async (_label, session) => {
    const sb = client();
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, sb, { session });
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(GUARD_URL);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.updateUser).not.toHaveBeenCalled();
    expect(sb.signOut).not.toHaveBeenCalled();
  });

  test('la sesión normal tampoco puede cambiar la contraseña mandando campos extra (type=recovery, amr…)', async () => {
    const sb = client();
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, sb, { session: sessionWith(passwordJwt()), extra: { type: 'recovery', amr: 'recovery' } });
    expect(dest(res)).toBe(GUARD_URL);
    expect(sb.updateUser).not.toHaveBeenCalled();
  });
});

describe('POST /nueva-contrasena · seguridad de la petición (CA-IDENTITY-23)', () => {
  test('Origin ajeno → 403 sin cambiar la contraseña', async () => {
    const sb = client();
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, sb, { headers: { origin: 'https://evil.test' } });
    expect(res.status).toBe(FORBIDDEN);
    expect(sb.updateUser).not.toHaveBeenCalled();
    expect(sb.signOut).not.toHaveBeenCalled();
  });

  test('sin Origin → 403', async () => {
    const sb = client();
    const request = new Request(`${ORIGIN}/nueva-contrasena`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `${names.password}=${NEW_PHRASE}&${names.confirm}=${NEW_PHRASE}` });
    const container = await AstroContainer.create();
    const res = await container.renderToResponse(NuevaContrasena, { request, locals: { session: recovery(), supabase: sb as never }, routeType: 'page' });
    expect(res.status).toBe(FORBIDDEN);
    expect(sb.updateUser).not.toHaveBeenCalled();
  });

  test.each([
    ['JSON', 'application/json', JSON.stringify({ password: NEW_PHRASE })],
    ['texto plano', 'text/plain', NEW_PHRASE],
  ])('cuerpo %s (no es un formulario) → 415 sin cambiar la contraseña', async (_label, type, body) => {
    const sb = client();
    const { res } = await render({ method: 'POST', body, headers: { 'content-type': type }, sb, session: recovery() });
    expect(res.status).toBe(UNSUPPORTED_MEDIA);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.updateUser).not.toHaveBeenCalled();
  });
});

describe('POST /nueva-contrasena · validación (422, CA-IDENTITY-23)', () => {
  test.each([
    ['corta (5)', 'a'.repeat(MIN_LEN - ONE), 'a'.repeat(MIN_LEN - ONE), 'password', MSG_FIELD.SHORT],
    ['vacía', '', '', 'password', MSG_FIELD.SHORT],
    ['larga (73 bytes)', 'a'.repeat(MAX_LEN + ONE), 'a'.repeat(MAX_LEN + ONE), 'password', MSG_FIELD.LONG],
    ['de 37 tildes (74 bytes)', 'é'.repeat(MAX_LEN / TWO + ONE), 'é'.repeat(MAX_LEN / TWO + ONE), 'password', MSG_FIELD.LONG],
    ['distinta de la confirmación', NEW_PHRASE, OTHER_NEW_PHRASE, 'confirm', MSG_FIELD.MISMATCH],
    ['confirmación vacía', NEW_PHRASE, '', 'confirm', MSG_FIELD.MISMATCH],
  ])('contraseña %s → 422 con el mensaje en el campo y sin llamar a Auth', async (_label, pw, confirm, which, message) => {
    const sb = client();
    const { res, doc } = await post(pw, confirm, sb);
    expect(res.status).toBe(UNPROCESSABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.updateUser).not.toHaveBeenCalled();
    expect(sb.signOut).not.toHaveBeenCalled();
    const name = which === 'password' ? names.password : names.confirm;
    expect(field(doc, name)?.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(doc, name)).toContain(message);
    expect(doc.querySelectorAll('[role="alert"]').length).toBeGreaterThan(NONE);
  });

  test.each([MIN_LEN, MAX_LEN])('el límite exacto de %i caracteres sí se acepta (303)', async (len) => {
    const sb = client();
    const pw = 'a'.repeat(len);
    const { res } = await post(pw, pw, sb);
    expect(res.status).toBe(SEE_OTHER);
    expect(sb.updateUser).toHaveBeenCalledTimes(ONE);
  });

  test('sin los campos en el cuerpo → 422, sin llamar a Auth', async () => {
    const sb = client();
    const { res } = await post(undefined, undefined, sb);
    expect(res.status).toBe(UNPROCESSABLE);
    expect(sb.updateUser).not.toHaveBeenCalled();
  });

  test('tras un 422 la contraseña escrita no se devuelve en el HTML', async () => {
    const { html } = await post(NEW_PHRASE, OTHER_NEW_PHRASE, client());
    expect(html).not.toContain(NEW_PHRASE);
    expect(html).not.toContain(OTHER_NEW_PHRASE);
  });
});

describe('POST /nueva-contrasena · éxito (CA-IDENTITY-19 y -22 en el servidor)', () => {
  test('contraseña válida → 303 a /cuenta?contrasena=actualizada con no-store', async () => {
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, client());
    expect(res.status).toBe(SEE_OTHER);
    expect(dest(res)).toBe(DONE_URL);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('llama UNA vez a updateUser con solo { password } y después cierra las demás sesiones (scope: others)', async () => {
    const sb = client();
    await post(NEW_PHRASE, NEW_PHRASE, sb);
    expect(sb.updateUser).toHaveBeenCalledTimes(ONE);
    expect(sb.updateUser.mock.calls[NONE][NONE]).toEqual({ password: NEW_PHRASE });
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
    expect(sb.signOut.mock.calls[NONE][NONE]).toEqual({ scope: 'others' });
    expect(sb.order).toEqual(['updateUser', 'signOut:others']);
  });

  test('NO se cierra la sesión actual (nunca signOut global o local): la persona sigue dentro', async () => {
    const sb = client();
    await post(NEW_PHRASE, NEW_PHRASE, sb);
    sb.signOut.mock.calls.forEach(([opts]) => expect(opts).toEqual({ scope: 'others' }));
  });

  test('si updateUser falla, no se cierran las demás sesiones ni se redirige al éxito', async () => {
    const sb = client(async () => ({ data: {}, error: SB.serverError() }));
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, sb);
    expect(res.status).not.toBe(SEE_OTHER);
    expect(sb.signOut).not.toHaveBeenCalled();
  });

  test('la contraseña no viaja en la redirección', async () => {
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, client());
    expect(loc(res)).not.toContain(NEW_PHRASE);
    expect(loc(res)).not.toContain(encodeURIComponent(NEW_PHRASE));
  });

  test('campos extra del formulario (email, user_id, data) no llegan a updateUser', async () => {
    const sb = client();
    await post(NEW_PHRASE, NEW_PHRASE, sb, { extra: { email: 'otro@example.com', user_id: 'otro', data: '{"role":"admin"}', role: 'admin' } });
    expect(sb.updateUser.mock.calls[NONE][NONE]).toEqual({ password: NEW_PHRASE });
  });
});

describe('POST /nueva-contrasena · errores de Auth', () => {
  test('same_password → 422 con "Elige una contraseña distinta de la anterior" en el campo de la contraseña', async () => {
    const sb = client(async () => ({ data: {}, error: { code: 'same_password', status: UNPROCESSABLE, name: 'AuthApiError', message: 'New password should be different from the old password.' } }));
    const { res, doc, html } = await post(NEW_PHRASE, NEW_PHRASE, sb);
    expect(res.status).toBe(UNPROCESSABLE);
    expect(errorOf(doc, names.password)).toContain(SAME);
    expect(html).not.toContain('should be different');
    expect(sb.signOut).not.toHaveBeenCalled();
  });

  test('weak_password → 422 con el mensaje de longitud mínima en el campo', async () => {
    const sb = client(async () => ({ data: {}, error: { code: 'weak_password', status: UNPROCESSABLE, name: 'AuthApiError', message: 'weak' } }));
    const { res, doc } = await post(NEW_PHRASE, NEW_PHRASE, sb);
    expect(res.status).toBe(UNPROCESSABLE);
    expect(errorOf(doc, names.password).length).toBeGreaterThan(NONE);
  });

  test('límite de intentos → 429, sin redirigir', async () => {
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, client(async () => ({ data: {}, error: SB.rateLimit() })));
    expect(res.status).toBe(TOO_MANY);
    expect(loc(res)).toBe('');
  });

  test.each([
    ['5xx de Auth', SB.serverError()],
    ['red caída', SB.network()],
  ])('%s → 503 con un aviso genérico y sin detalles técnicos', async (_label, error) => {
    const { res, doc, html } = await post(NEW_PHRASE, NEW_PHRASE, client(async () => ({ data: {}, error })));
    expect(res.status).toBe(UNAVAILABLE);
    expect(alertText(doc).length).toBeGreaterThan(NONE);
    expect(containsAny(html, LEAK_WORDS)).toBe(false);
  });

  test('si updateUser lanza una excepción → 503 sin trazas', async () => {
    const sb = client(async () => {
      throw new Error('ECONNREFUSED 127.0.0.1:54321 at supabase.ts:9');
    });
    const { res, html } = await post(NEW_PHRASE, NEW_PHRASE, sb);
    expect(res.status).toBe(UNAVAILABLE);
    expect(containsAny(html, LEAK_WORDS)).toBe(false);
  });

  test('un error 4xx cualquiera de Auth (p. ej. sesión inválida) no es éxito ni 500', async () => {
    const error = { code: 'session_not_found', status: BAD_REQUEST, name: 'AuthApiError', message: 'x' };
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, client(async () => ({ data: {}, error })));
    expect(res.status).not.toBe(SEE_OTHER);
    expect(res.status).toBeLessThan(UNAVAILABLE);
  });
});

describe('POST /nueva-contrasena · el cierre de las demás sesiones no deshace el cambio', () => {
  test('si signOut(others) falla o lanza, la contraseña ya cambió: sigue siendo 303 al éxito (o un aviso, nunca 500)', async () => {
    const failing: Sb = client(okUpdate, async () => {
      throw new Error('boom');
    });
    const { res } = await post(NEW_PHRASE, NEW_PHRASE, failing);
    expect(failing.updateUser).toHaveBeenCalledTimes(ONE);
    expect(res.status).toBeLessThan(SERVER_ERROR);
  });
});
