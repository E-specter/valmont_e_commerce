import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { BEARER_VALUE, FakeServer, ORIGIN, fakeCookies } from '../helpers/t126';
import { ADULT_BIRTH, FAKE_NAME } from '../helpers/t128';

// T-221 · `GET /auth/callback?type=recovery` (identity SPEC §14 paso 3, R-IDENT-REC-3): canjea el código, lleva a /nueva-contrasena y no toca el
// perfil. Sin `type=recovery` el callback de confirmación (T-126, T-131) sigue igual: lo comprueban auth-routes.test.ts y auth-callback-birthdate.test.ts.
const h = vi.hoisted(() => ({ api: 'http://127.0.0.1:1' }));
vi.mock('astro:env/server', () => ({
  get API_BASE_URL() {
    return h.api;
  },
  SUPABASE_URL: 'http://sb.test:54321',
  SUPABASE_ANON_KEY: 'anon-value-for-tests',
}));

const backend = new FakeServer();
const OK = 200;
const NONE = 0;
const ONE = 1;
const FOUND = 302;
const NOT_FOUND = 404;
const BAD_REQUEST = 400;
const NO_STORE = 'private, no-store';
const NEXT = '%2Fnueva-contrasena';
const RECOVERY = `?code=abc&type=recovery&next=${NEXT}`;
const HOSTILE_NEXT = ['//evil.com', '///evil.com', 'https://evil.com/x', '/\\evil.com', 'javascript:alert(1)', '%2F%2Fevil.com', '/cuenta', ''];
const EXPIRED = '?type=recovery&error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';

beforeAll(async () => {
  await backend.start();
  h.api = backend.base;
});
afterAll(() => backend.stop());
beforeEach(() => backend.reset());
afterEach(() => vi.restoreAllMocks());

type Meta = Record<string, unknown>;
function supabase(opts: { meta?: Meta; exchange?: () => Promise<unknown> } = {}) {
  const exchangeCodeForSession = vi.fn(opts.exchange ?? (async () => ({ data: { session: { access_token: BEARER_VALUE, user: { user_metadata: opts.meta } } }, error: null })));
  const updateUser = vi.fn(async () => ({ data: {}, error: null }));
  const signOut = vi.fn(async () => ({ error: null }));
  return { auth: { exchangeCodeForSession, updateUser, signOut }, exchangeCodeForSession, updateUser, signOut };
}
type Sb = ReturnType<typeof supabase>;

async function callback(query: string, sb: Sb = supabase()) {
  const { GET } = await import('../../src/pages/auth/callback');
  const url = new URL(`${ORIGIN}/auth/callback${query}`);
  const res = (await GET({ url, locals: { supabase: sb, session: null }, request: new Request(url), cookies: fakeCookies() } as never)) as Response;
  return { res, sb, location: res.headers.get('location') };
}

describe('callback · type=recovery', () => {
  test('canjea el código UNA vez y redirige (302) a /nueva-contrasena con no-store', async () => {
    const { res, sb, location } = await callback(RECOVERY);
    expect(res.status).toBe(FOUND);
    expect(location).toBe('/nueva-contrasena');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.exchangeCodeForSession).toHaveBeenCalledTimes(ONE);
    expect(sb.exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });

  test('no toca el perfil: ningún PATCH al backend ni updateUser, aunque user_metadata traiga nombre, versión y fecha', async () => {
    const meta = { full_name: FAKE_NAME, accept_privacy_version: '2026-11', birth_date: ADULT_BIRTH };
    const { sb } = await callback(RECOVERY, supabase({ meta }));
    expect(backend.seen).toHaveLength(NONE);
    expect(sb.updateUser).not.toHaveBeenCalled();
  });

  test('no cierra sesiones ni cambia la contraseña por su cuenta', async () => {
    const { sb } = await callback(RECOVERY);
    expect(sb.signOut).not.toHaveBeenCalled();
    expect(sb.updateUser).not.toHaveBeenCalled();
  });

  test('el orden de los parámetros no importa (type antes que code)', async () => {
    const { location } = await callback(`?type=recovery&next=${NEXT}&code=abc`);
    expect(location).toBe('/nueva-contrasena');
  });

  test.each(HOSTILE_NEXT)('un next hostil (%j) nunca saca al usuario del sitio', async (next) => {
    const { location } = await callback(`?code=abc&type=recovery&next=${next}`);
    expect(location).toBeTruthy();
    expect(location?.startsWith('/')).toBe(true);
    expect(location?.startsWith('//')).toBe(false);
    expect(location).not.toContain('evil');
    expect(location).not.toContain('javascript');
  });
});

describe('callback · type=recovery con enlace inválido → /recuperar?error=enlace (R-IDENT-REC-3, CA-IDENTITY-23)', () => {
  test('sin code', async () => {
    const { res, sb, location } = await callback(`?type=recovery&next=${NEXT}`);
    expect(res.status).toBe(FOUND);
    expect(location).toBe('/recuperar?error=enlace');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sb.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test('con ?error=… de Auth (enlace caducado o usado: error_code=otp_expired)', async () => {
    const { location, sb } = await callback(EXPIRED);
    expect(location).toBe('/recuperar?error=enlace');
    expect(sb.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test('con code pero el canje falla (otro navegador sin code_verifier, código usado o caducado)', async () => {
    const sb = supabase({ exchange: async () => ({ data: { session: null }, error: { code: 'flow_state_not_found', status: NOT_FOUND, name: 'AuthApiError', message: 'invalid flow state' } }) });
    const { location } = await callback(RECOVERY, sb);
    expect(location).toBe('/recuperar?error=enlace');
    expect(sb.updateUser).not.toHaveBeenCalled();
  });

  test('el canje responde sin sesión ni error', async () => {
    const sb = supabase({ exchange: async () => ({ data: { session: null }, error: null }) });
    const { location } = await callback(RECOVERY, sb);
    expect(location).toBe('/recuperar?error=enlace');
  });

  test('el canje lanza una excepción: mismo aviso, sin 500 ni trazas', async () => {
    const sb = supabase({
      exchange: async () => {
        throw new Error('ECONNREFUSED at supabase.ts:1');
      },
    });
    const { res, location } = await callback(RECOVERY, sb);
    expect(res.status).toBe(FOUND);
    expect(location).toBe('/recuperar?error=enlace');
  });
});

describe('callback · sin type=recovery (la confirmación del registro) no cambia', () => {
  test('canje fallido → /ingresar?error=confirmacion, no /recuperar', async () => {
    const sb = supabase({ exchange: async () => ({ data: { session: null }, error: { status: BAD_REQUEST } }) });
    const { location } = await callback('?code=abc&next=/cuenta', sb);
    expect(location).toBe('/ingresar?error=confirmacion');
  });

  test('sin code → /ingresar?error=confirmacion', async () => {
    const { location } = await callback('?next=/cuenta');
    expect(location).toBe('/ingresar?error=confirmacion');
  });

  test('canje correcto → el next original (no /nueva-contrasena) y sí guarda el perfil', async () => {
    const meta = { full_name: FAKE_NAME, accept_privacy_version: '2026-11', birth_date: ADULT_BIRTH };
    backend.reply = { status: OK, headers: { 'content-type': 'application/json' }, body: '{}' };
    const { location } = await callback('?code=abc&next=/carrito', supabase({ meta }));
    expect(location).toBe('/carrito');
    expect(backend.seen).toHaveLength(ONE);
  });

  test.each(['?code=abc&type=signup&next=/cuenta', '?code=abc&type=magiclink&next=/cuenta', '?code=abc&type=Recovery&next=/cuenta', '?code=abc&type=recovery2&next=/cuenta'])(
    'otro valor de type (%s) no activa la ruta de recuperación',
    async (query) => {
      const { location } = await callback(query);
      expect(location).toBe('/cuenta');
    },
  );
});
