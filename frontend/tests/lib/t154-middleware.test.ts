import { beforeEach, describe, expect, test, vi } from 'vitest';
import { BEARER_VALUE, fakeCookies } from '../helpers/t126';

// T-154 · TC-1: `Cache-Control` y `Vary` en el middleware (STATUS ui «T-154 > Resultado esperado / Criterios»). Complementa a
// `session-middleware.test.ts` (línea base, que se mantiene en verde): con sesión nada se cachea en común; sin sesión, `Vary: Cookie`
// una sola vez y la caché pública intacta; la respuesta reconstruida conserva cuerpo en streaming, estado, Content-Type y Location.
const h = vi.hoisted(() => ({ createServerClient: vi.fn() }));
vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000', SUPABASE_URL: 'http://sb.test:54321', SUPABASE_ANON_KEY: 'anon-value-for-tests' }));
vi.mock('@supabase/ssr', async (orig) => ({ ...(await orig<typeof import('@supabase/ssr')>()), createServerClient: h.createServerClient }));

const OK = 200;
const FOUND = 302;
const SEE_OTHER = 303;
const TEMPORARY = 307;
const NOT_FOUND = 404;
const BAD_GATEWAY = 502;
const FAR_FUTURE = 4_102_444_800;
const REPEAT = 2000;
const ONE = 1;
const NO_STORE = 'private, no-store';
const PUBLIC_PAGE = 'public, max-age=30, stale-while-revalidate=60';
const COOKIE = 'sb-127-auth-token=base64-AAAA';

// Una cabecera Vary con «Cookie» en cualquier combinación de mayúsculas: "cookie" y "Accept-Encoding, COOKIE" casan; "Accept-Encoding" no.
// Probar: https://regex101.com/?flavor=javascript&regex=cookie&flags=i
const HAS_COOKIE = /cookie/i;
// Cookie repetida en un Vary: "Cookie, cookie" casa; "Cookie" no.
// Probar: https://regex101.com/?flavor=javascript&regex=cookie.*cookie&flags=i
const TWICE = /cookie.*cookie/i;
// Directivas que harían la respuesta cacheable en común: "public, max-age=30" casa; "private, no-store" no.
// Probar: https://regex101.com/?flavor=javascript&regex=public%7Cmax-age%7Cs-maxage%7Cstale&flags=
const SHARED = /public|max-age|s-maxage|stale/;

type Claims = { data: { claims: Record<string, unknown> | null } | null; error: Error | null };
let claims: () => Promise<Claims>;
const good = async (): Promise<Claims> => ({ data: { claims: { sub: 'user-1', email: 'cliente@example.com', exp: FAR_FUTURE } }, error: null });
const invalid = async (): Promise<Claims> => ({ data: null, error: new Error('invalid JWT') });

type Init = { cookie?: string; prerendered?: boolean; method?: string; next?: () => Response; cookies?: ReturnType<typeof fakeCookies> };
async function run(path: string, init: Init = {}) {
  const { onRequest } = await import('../../src/middleware');
  const url = new URL(`http://localhost:4321${path}`);
  const request = new Request(url, { method: init.method ?? 'GET', headers: init.cookie ? { cookie: init.cookie } : {} });
  const cookies = init.cookies ?? fakeCookies();
  const locals = {} as Record<string, unknown>;
  const next = vi.fn(async () => (init.next ? init.next() : page()()));
  const res = (await (onRequest as unknown as (c: unknown, n: unknown) => Promise<Response>)({ request, cookies, url, locals, isPrerendered: init.prerendered ?? false }, next)) as Response;
  return { res, next, locals, cookies };
}

const page = (headers: Record<string, string> = {}, status = OK) => (): Response =>
  new Response('<html>ok</html>', { status, headers: { 'content-type': 'text/html', ...headers } });
const varyTokens = (res: Response): string[] => (res.headers.get('vary') ?? '').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
const cookieCount = (res: Response): number => varyTokens(res).filter((v) => v === 'cookie').length;

beforeEach(() => {
  claims = good;
  h.createServerClient.mockReset().mockImplementation(() => ({
    auth: {
      getClaims: vi.fn(() => claims()),
      getSession: vi.fn(async () => ({ data: { session: { access_token: BEARER_VALUE, expires_at: FAR_FUTURE } } })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  }));
});

describe('con sesión nada se cachea en común', () => {
  test.each(['/', '/relojes', '/relojes/aurelia', '/404', '/ingresar', '/carrito', '/cuenta'])('%s con sesión y una página `public` → private, no-store', async (path) => {
    const { res } = await run(path, { cookie: COOKIE, next: page({ 'cache-control': PUBLIC_PAGE }) });
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(res.headers.get('cache-control')).not.toMatch(SHARED);
  });

  test.each([
    ['sin Cache-Control', {}],
    ['public con s-maxage', { 'cache-control': 'public, s-maxage=600' }],
    ['max-age a secas', { 'cache-control': 'max-age=3600' }],
    ['no-store de la página', { 'cache-control': 'no-store' }],
    ['private de la página', { 'cache-control': 'private' }],
  ])('con sesión y %s → exactamente private, no-store', async (_n, headers) => {
    const { res } = await run('/', { cookie: COOKIE, next: page(headers) });
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('un 502 y un 404 con sesión salen private, no-store, con su estado', async () => {
    const bad = await run('/relojes', { cookie: COOKIE, next: page({ 'cache-control': 'no-store' }, BAD_GATEWAY) });
    expect(bad.res.status).toBe(BAD_GATEWAY);
    expect(bad.res.headers.get('cache-control')).toBe(NO_STORE);
    const missing = await run('/relojes/x', { cookie: COOKIE, next: page({ 'cache-control': PUBLIC_PAGE }, NOT_FOUND) });
    expect(missing.res.status).toBe(NOT_FOUND);
    expect(missing.res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('con sesión y un POST (PRG): sigue private, no-store con su Location', async () => {
    const { res } = await run('/relojes/aurelia', {
      cookie: COOKIE,
      method: 'POST',
      next: () => new Response(null, { status: SEE_OTHER, headers: { location: '/relojes/aurelia', 'cache-control': PUBLIC_PAGE } }),
    });
    expect(res.status).toBe(SEE_OTHER);
    expect(res.headers.get('location')).toBe('/relojes/aurelia');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('cookie con sesión inválida (caducada o manipulada): no es sesión, la página pública sigue pública y lleva Vary', async () => {
    claims = invalid;
    const { res, locals } = await run('/relojes', { cookie: COOKIE, next: page({ 'cache-control': PUBLIC_PAGE }) });
    expect(locals.session).toBeNull();
    expect(res.headers.get('cache-control')).toBe(PUBLIC_PAGE);
    expect(cookieCount(res)).toBe(ONE);
  });

  test('getClaims que lanza en una ruta pública → sin sesión: la página conserva su caché y añade Vary: Cookie', async () => {
    claims = async () => {
      throw new Error('fetch failed');
    };
    const { res } = await run('/', { cookie: COOKIE, next: page({ 'cache-control': PUBLIC_PAGE }) });
    expect(res.status).toBe(OK);
    expect(res.headers.get('cache-control')).toBe(PUBLIC_PAGE);
    expect(cookieCount(res)).toBe(ONE);
  });
});

describe('la reconstrucción de la respuesta no rompe nada', () => {
  test('el cuerpo llega completo (varios trozos), con estado y Content-Type intactos', async () => {
    const chunks = ['<html><head><title>t</title></head>', '<body><main>', 'uno '.repeat(REPEAT), '</main></body></html>'];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        chunks.forEach((c) => controller.enqueue(new TextEncoder().encode(c)));
        controller.close();
      },
    });
    const { res } = await run('/relojes', {
      cookie: COOKIE,
      next: () => new Response(stream, { status: OK, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': PUBLIC_PAGE } }),
    });
    expect(res.status).toBe(OK);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await res.text()).toBe(chunks.join(''));
  });

  test('streaming real: el primer trozo se lee antes de que el origen termine', async () => {
    let finish: () => void = () => undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('<html><body>cabecera'));
        finish = () => {
          controller.enqueue(new TextEncoder().encode('</body></html>'));
          controller.close();
        };
      },
    });
    const { res } = await run('/relojes', { cookie: COOKIE, next: () => new Response(stream, { headers: { 'content-type': 'text/html' } }) });
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe('<html><body>cabecera');
    finish();
    const rest = await reader.read();
    expect(new TextDecoder().decode(rest.value)).toBe('</body></html>');
  });

  test.each([FOUND, SEE_OTHER, TEMPORARY])('una redirección %i con sesión conserva Location y no inventa cuerpo', async (status) => {
    const { res } = await run('/relojes/aurelia', { cookie: COOKIE, next: () => new Response(null, { status, headers: { location: '/ingresar?next=%2Fcarrito' } }) });
    expect(res.status).toBe(status);
    expect(res.headers.get('location')).toBe('/ingresar?next=%2Fcarrito');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(await res.text()).toBe('');
  });

  test('varias cabeceras Set-Cookie de la página se conservan todas', async () => {
    const headers = new Headers({ 'content-type': 'text/html' });
    headers.append('set-cookie', 'a=1; Path=/; HttpOnly');
    headers.append('set-cookie', 'b=2; Path=/; HttpOnly');
    const { res } = await run('/relojes', { cookie: COOKIE, next: () => new Response('x', { headers }) });
    expect(res.headers.getSetCookie()).toEqual(['a=1; Path=/; HttpOnly', 'b=2; Path=/; HttpOnly']);
  });

  test('sin sesión, la respuesta con Vary añadido conserva cuerpo, estado, Content-Type y otras cabeceras', async () => {
    const { res } = await run('/relojes', { next: page({ 'cache-control': PUBLIC_PAGE, 'x-page': 'a' }) });
    expect(res.status).toBe(OK);
    expect(await res.text()).toBe('<html>ok</html>');
    expect(res.headers.get('content-type')).toBe('text/html');
    expect(res.headers.get('x-page')).toBe('a');
  });

  test('sin sesión, una redirección conserva su Location y su estado', async () => {
    const { res } = await run('/relojes?page=99', { next: () => new Response(null, { status: FOUND, headers: { location: '/relojes?page=3' } }) });
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe('/relojes?page=3');
  });
});

describe('sin sesión: Vary: Cookie una sola vez y la caché pública intacta', () => {
  test.each(['/', '/relojes', '/relojes/aurelia'])('%s anónima conserva su `public` y lleva Vary: Cookie', async (path) => {
    const { res } = await run(path, { next: page({ 'cache-control': PUBLIC_PAGE }) });
    expect(res.headers.get('cache-control')).toBe(PUBLIC_PAGE);
    expect(res.headers.get('vary')).toBe('Cookie');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  test('una página sin Cache-Control también recibe Vary: Cookie', async () => {
    const { res } = await run('/relojes', { next: page() });
    expect(cookieCount(res)).toBe(ONE);
  });

  test.each(['Cookie', 'cookie', 'COOKIE', 'Accept-Encoding, Cookie', 'Cookie, Accept-Encoding', 'accept-encoding,cookie'])(
    'si la página ya envía Vary «%s», Cookie sigue una sola vez',
    async (vary) => {
      const { res } = await run('/relojes/x', { next: page({ 'cache-control': PUBLIC_PAGE, vary }) });
      expect(cookieCount(res)).toBe(ONE);
      expect(res.headers.get('vary')).not.toMatch(TWICE);
    },
  );

  test('un Vary previo distinto se respeta y Cookie se añade a él', async () => {
    const { res } = await run('/relojes/x', { next: page({ 'cache-control': PUBLIC_PAGE, vary: 'Accept-Encoding' }) });
    expect(varyTokens(res).sort()).toEqual(['accept-encoding', 'cookie']);
  });

  test('un Vary: * ya cubre la caché: no se rompe ni se duplica', async () => {
    const { res } = await run('/relojes/x', { next: page({ 'cache-control': PUBLIC_PAGE, vary: '*' }) });
    expect(varyTokens(res)).toContain('*');
    expect(cookieCount(res)).toBeLessThanOrEqual(ONE);
  });

  test.each(['no-store', 'private', 'private, no-store', 'private, max-age=0', 'No-Store'])('Cache-Control «%s» ya no se comparte: no hace falta Vary', async (cc) => {
    const { res } = await run('/relojes', { next: page({ 'cache-control': cc }) });
    expect(res.headers.get('cache-control')).toBe(cc);
    expect(res.headers.get('vary')).toBeNull();
  });

  test('un 502 (no-store) anónimo queda como estaba, sin Vary', async () => {
    const { res } = await run('/relojes', { next: page({ 'cache-control': 'no-store' }, BAD_GATEWAY) });
    expect(res.status).toBe(BAD_GATEWAY);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('vary')).toBeNull();
  });

  test('cookies renovadas sin sesión: private, no-store (regla actual), nunca public', async () => {
    const cookies = fakeCookies();
    claims = async () => {
      cookies.set('sb-127-auth-token', 'renovada', { httpOnly: true });
      return invalid();
    };
    const { res } = await run('/relojes', { cookie: COOKIE, cookies, next: page({ 'cache-control': PUBLIC_PAGE }) });
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('rutas protegidas sin sesión: 302 a /ingresar con private, no-store y sin llamar a next', async () => {
    const { res, next } = await run('/carrito');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(next).not.toHaveBeenCalled();
  });

  test('ninguna respuesta lleva Vary sin Cookie cuando es pública: la regla se aplica a cada ruta de la tienda', async () => {
    const paths = ['/', '/relojes', '/relojes/a', '/relojes?q=x', '/nosotros-x', '/ingresar'];
    const out = await Promise.all(paths.map((p) => run(p, { next: page({ 'cache-control': PUBLIC_PAGE }) })));
    out.forEach(({ res }) => expect(res.headers.get('vary') ?? '').toMatch(HAS_COOKIE));
  });
});

describe('prerenderizadas intactas', () => {
  test.each([
    ['sin cookie', undefined],
    ['con cookie de sesión', COOKIE],
  ])('%s: la respuesta de next() sale tal cual, sin Vary ni cambio de Cache-Control', async (_n, cookie) => {
    const original = new Response('<html>estática</html>', { headers: { 'cache-control': PUBLIC_PAGE } });
    const { res } = await run('/nosotros', { prerendered: true, cookie, next: () => original });
    expect(res).toBe(original);
    expect(res.headers.get('cache-control')).toBe(PUBLIC_PAGE);
    expect(res.headers.get('vary')).toBeNull();
    expect(h.createServerClient).not.toHaveBeenCalled();
  });
});
