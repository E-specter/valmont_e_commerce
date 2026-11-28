import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { BEARER_VALUE, FakeServer, ORIGIN, SESSION, fakeCookies, type Reply, type Seen } from '../helpers/t126';
import { reply } from '../helpers/t188';

// T-188 · ruta SSR `bff/assistant/[...path]` (assistant SPEC §11.7, R18, E-A5). Lista cerrada, Origin, sesión sin backend,
// cuerpo, plazos, cabeceras de salida, token y 401 del backend. Se llama al manejador público `ALL` con el contexto de Astro.
const h = vi.hoisted(() => ({ api: 'http://127.0.0.1:1' }));
vi.mock('astro:env/server', () => ({
  get API_BASE_URL() {
    return h.api;
  },
  SUPABASE_URL: 'http://sb.test',
  SUPABASE_ANON_KEY: 'anon-value-for-tests',
}));

const backend = new FakeServer();
const evil = new FakeServer();
const JSON_HEADERS = { 'content-type': 'application/json' };
const JSON_CT = { 'content-type': 'application/json' };
const MAX = 8 * 1024;
const TOKEN_A = 'token-a-0001';
const TOKEN_B = 'token-b-0002';
const MSG = JSON.stringify({ mode: 'recommendations', message: 'Busco algo elegante' });

beforeAll(async () => {
  await backend.start();
  await evil.start();
  h.api = backend.base;
});
afterAll(async () => {
  await backend.stop();
  await evil.stop();
});
beforeEach(() => {
  backend.reset();
  evil.reset();
  backend.reply = { status: 200, headers: JSON_HEADERS, body: '{"ok":true}' };
});
afterEach(() => vi.restoreAllMocks());

type Init = { method?: string; headers?: Record<string, string>; body?: string; session?: typeof SESSION | null; search?: string; origin?: string | null };

async function call(path: string | undefined, init: Init = {}) {
  const { ALL } = await import('../../src/pages/bff/assistant/[...path]');
  const method = init.method ?? 'GET';
  const url = new URL(`${ORIGIN}/bff/assistant/${path ?? ''}${init.search ?? ''}`);
  const origin = init.origin === undefined ? (method === 'GET' ? null : ORIGIN) : init.origin;
  const headers = { ...(origin ? { origin } : {}), ...init.headers };
  const request = new Request(url, { method, headers, body: init.body });
  const cookies = fakeCookies();
  const signOut = vi.fn(async () => ({ error: null }));
  const session = init.session === undefined ? SESSION : init.session;
  const res = (await ALL({ request, url, params: { path }, locals: { session, supabase: { auth: { signOut } } }, cookies } as never)) as Response;
  return { res, cookies, signOut, text: await res.text() };
}
const code = (text: string) => (JSON.parse(text) as { error: { code: string } }).error.code;
const last = (): Seen => backend.seen.at(-1)!;

// (método, ruta, cuerpo) de la lista cerrada de SPEC §11.7
const ROUTES: [string, string, string | undefined][] = [
  ['GET', 'state', undefined],
  ['POST', 'messages', MSG],
  ['POST', 'notice', '{"version":"v1"}'],
  ['GET', 'conversation', undefined],
  ['DELETE', 'conversation', undefined],
  ['GET', 'taste', undefined],
  ['DELETE', 'taste', undefined],
  ['PUT', 'taste/style', '{"value":"elegant"}'],
  ['DELETE', 'taste/style', undefined],
  ['GET', 'taste/export', undefined],
];
const WRITES = ROUTES.filter(([m]) => m !== 'GET');
const run = ([method, path, body]: [string, string, string | undefined], extra: Init = {}) =>
  call(path, { method, body, headers: body ? JSON_CT : {}, ...extra });

describe('lista cerrada de (método, ruta)', () => {
  test.each(ROUTES)('%s %s llega a /api/v1/assistant/%s con su método', async (method, path, body) => {
    const { res } = await run([method, path, body]);
    expect(res.status).toBe(200);
    expect(backend.seen).toHaveLength(1);
    expect(last().method).toBe(method);
    expect(last().url).toBe(`/api/v1/assistant/${path}`);
  });

  test.each([
    ['GET', 'messages'], ['PUT', 'messages'], ['DELETE', 'messages'], ['PATCH', 'messages'],
    ['POST', 'state'], ['DELETE', 'state'], ['PUT', 'state'],
    ['POST', 'conversation'], ['PUT', 'conversation'],
    ['GET', 'notice'], ['PUT', 'notice'], ['DELETE', 'notice'],
    ['POST', 'taste'], ['PUT', 'taste'],
    ['POST', 'taste/style'], ['PATCH', 'taste/style'],
    ['POST', 'taste/export'], ['PUT', 'taste/export'], ['DELETE', 'taste/export'],
    ['HEAD', 'state'], ['OPTIONS', 'messages'], ['PROPFIND', 'conversation'], ['HEAD', 'taste/export'],
  ])('método no permitido %s %s → 405 method_not_allowed sin llegar al backend', async (method, path) => {
    const { res, text } = await call(path, { method, origin: ORIGIN, headers: JSON_CT });
    expect(res.status).toBe(405);
    expect(code(text)).toBe('method_not_allowed');
    expect(backend.seen).toHaveLength(0);
  });

  test.each([
    'foo', 'State', 'MESSAGES', 'state/x', 'messages/x', 'conversation/x', 'notice/x', 'taste/a/b', 'taste/', 'taste/export/x',
    'cart', 'orders', 'identity/me', 'admin', 'catalog/products', '../cart', '/messages', '//messages', 'a/messages', 'messages/', 'state/',
    'messages?x=1', 'messages#x', 'taste/Style', 'taste/a-b', 'taste/a b', 'taste/1x',
    'taste/..', 'taste/.', 'taste/a\\b', 'taste/a?b', 'taste/a#b', 'taste/a\nb', 'taste/a\u0000b', 'taste/a\tb', 'taste/a\u007fb',
    'constructor', '__proto__', 'toString', 'hasOwnProperty', 'taste/__proto__', 'taste/constructor/x',
  ])('ruta fuera de la lista %j → 404 not_found sin llegar al backend', async (path) => {
    const { res, text } = await call(path, { method: 'GET' });
    expect(res.status).toBe(404);
    expect(code(text)).toBe('not_found');
    expect(backend.seen).toHaveLength(0);
  });

  test('sin ruta (params.path indefinido) → 404', async () => {
    const { res } = await call(undefined);
    expect(res.status).toBe(404);
    expect(backend.seen).toHaveLength(0);
  });

  test('una ruta desconocida con método de escritura y Origin ajeno es 404 (no filtra existencia por 403)', async () => {
    const { res } = await call('foo', { method: 'POST', origin: 'https://evil.test', body: '{}', headers: JSON_CT });
    expect(res.status).toBe(404);
  });

  test('un segmento %2e literal no recorre: o se rechaza o viaja codificado dentro de /taste/', async () => {
    await call('taste/%2e%2e', { method: 'DELETE' });
    for (const s of backend.seen) {
      const [pathname] = s.url.split('?');
      expect(new URL(s.url, 'http://x').pathname).toBe(pathname); // la URL no cambia al normalizarse
      expect(pathname.startsWith('/api/v1/assistant/taste/')).toBe(true);
      expect(pathname).not.toMatch(/\/\.\.?(\/|$)/);
    }
    expect(evil.seen).toHaveLength(0);
  });

  test('una clave de gusto desconocida pero bien formada se reenvía y el 422 del backend se conserva', async () => {
    backend.reply = { status: 422, headers: JSON_HEADERS, body: '{"error":{"code":"validation_error","message":"m","details":null}}' };
    const { res } = await call('taste/foo', { method: 'DELETE' });
    expect(res.status).toBe(422);
  });

  test('la query del navegador no cambia el destino ni el host', async () => {
    await call('state', { search: `?next=http://127.0.0.1:${evil.port}/x&user_id=otro` });
    expect(evil.seen).toHaveLength(0);
    expect(new URL(last().url, 'http://x').pathname).toBe('/api/v1/assistant/state');
  });

  test('un API_BASE_URL con barra final no duplica "/"', async () => {
    h.api = `${backend.base}/`;
    try {
      await call('state');
      expect(last().url).toBe('/api/v1/assistant/state');
    } finally {
      h.api = backend.base;
    }
  });
});

describe('CSRF: Origin en POST, PUT y DELETE', () => {
  const BAD = [
    ['ajeno', 'https://evil.test'],
    ['mismo host, otro puerto', 'http://localhost:4322'],
    ['mismo host, otro esquema', 'https://localhost:4321'],
    ['subdominio', 'http://x.localhost:4321'],
    ['sufijo', 'http://localhost:4321.evil.test'],
    ['"null"', 'null'],
    ['con ruta', 'http://localhost:4321/'],
    ['mayúsculas', 'HTTP://LOCALHOST:4321'],
  ] as const;

  describe.each(WRITES)('%s %s', (...route) => {
    test.each(BAD)('Origin %s → 403 forbidden sin llegar al backend', async (_n, origin) => {
      const { res, text } = await run(route, { origin });
      expect(res.status).toBe(403);
      expect(code(text)).toBe('forbidden');
      expect(backend.seen).toHaveLength(0);
    });

    test('sin cabecera Origin → 403', async () => {
      const { res } = await run(route, { origin: null });
      expect(res.status).toBe(403);
      expect(backend.seen).toHaveLength(0);
    });
  });

  test('Origin ajeno + sin sesión → 403 (el origen se comprueba antes, como en /bff)', async () => {
    const { res } = await call('messages', { method: 'POST', body: MSG, headers: JSON_CT, origin: 'https://evil.test', session: null });
    expect(res.status).toBe(403);
    expect(backend.seen).toHaveLength(0);
  });

  test('Origin ajeno + cuerpo enorme → 403 antes de leer el cuerpo', async () => {
    const { res } = await call('messages', { method: 'POST', body: 'x'.repeat(100_000), headers: JSON_CT, origin: 'https://evil.test' });
    expect(res.status).toBe(403);
  });

  test('Origin propio → pasa', async () => {
    expect((await call('messages', { method: 'POST', body: MSG, headers: JSON_CT, origin: ORIGIN })).res.status).toBe(200);
  });

  test('las lecturas (GET) no exigen Origin', async () => {
    expect((await call('state', { origin: null })).res.status).toBe(200);
  });

  test('ninguna respuesta lleva cabeceras CORS (no se abre a otros orígenes)', async () => {
    backend.reply = { status: 200, headers: { ...JSON_HEADERS, 'access-control-allow-origin': '*', 'access-control-allow-credentials': 'true' }, body: '{}' };
    const { res } = await call('state', { headers: { origin: 'https://evil.test' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });
});

describe('sin sesión: 401 por sí misma y sin llamar al backend (R18)', () => {
  test.each(ROUTES)('%s %s → 401 unauthenticated, no-store y sin tocar el backend', async (method, path, body) => {
    const { res, text } = await run([method, path, body], { session: null });
    expect(res.status).toBe(401);
    expect(JSON.parse(text)).toEqual({ error: { code: 'unauthenticated', message: expect.any(String), details: null } });
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
    expect(backend.seen).toHaveLength(0);
    expect(evil.seen).toHaveLength(0);
  });

  test('locals sin la clave session (undefined) → 401, no 500', async () => {
    const { ALL } = await import('../../src/pages/bff/assistant/[...path]');
    const url = new URL(`${ORIGIN}/bff/assistant/state`);
    const res = (await ALL({ request: new Request(url), url, params: { path: 'state' }, locals: { supabase: {} }, cookies: fakeCookies() } as never)) as Response;
    expect(res.status).toBe(401);
    expect(backend.seen).toHaveLength(0);
  });

  test('sin sesión y con cuerpo mal formado tampoco llama al backend', async () => {
    for (const body of ['{no json', '[]', 'x'.repeat(MAX + 1)]) {
      await call('messages', { method: 'POST', body, headers: JSON_CT, session: null });
    }
    expect(backend.seen).toHaveLength(0);
  });

  test('el 401 propio no revela el token y no cierra la sesión (no hay sesión que cerrar)', async () => {
    const { text, signOut } = await call('state', { session: null, headers: { authorization: `Bearer ${BEARER_VALUE}` } });
    expect(text).not.toContain(BEARER_VALUE);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('Bearer y cabeceras que entran al backend', () => {
  test('con sesión añade el Bearer del servidor; el del cliente se descarta', async () => {
    await call('state', { headers: { authorization: 'Bearer forged-by-client' } });
    expect(last().headers.authorization).toBe(`Bearer ${BEARER_VALUE}`);
  });

  test('solo salen authorization, accept y content-type; nada de identidad, cookies ni reenvíos', async () => {
    await call('messages', {
      method: 'POST',
      body: MSG,
      headers: {
        ...JSON_CT,
        cookie: 'sb-x-auth-token=SECRET-COOKIE',
        authorization: 'Bearer forged-by-client',
        'x-forwarded-for': '6.6.6.6',
        'x-forwarded-host': 'evil.test',
        'x-user-id': 'otro-usuario',
        'x-customer-id': 'otro-usuario',
        'x-http-method-override': 'DELETE',
        referer: 'https://evil.test/',
        'proxy-authorization': 'Basic x',
      },
    });
    const transport = new Set(['host', 'connection', 'content-length', 'accept-encoding', 'user-agent', 'accept-language', 'sec-fetch-mode', 'transfer-encoding']);
    const app = Object.keys(last().headers).filter((k) => !transport.has(k)).sort();
    expect(app).toEqual(['accept', 'authorization', 'content-type']);
    expect(JSON.stringify(last().headers)).not.toMatch(/SECRET-COOKIE|forged-by-client|6\.6\.6\.6|evil\.test|otro-usuario/);
    expect(last().method).toBe('POST');
  });

  test('dos sesiones usan cada una su propio token (sin caché entre peticiones)', async () => {
    await call('state', { session: { ...SESSION, accessToken: TOKEN_A } });
    await call('state', { session: { ...SESSION, accessToken: TOKEN_B } });
    expect(backend.seen.map((s) => s.headers.authorization)).toEqual([`Bearer ${TOKEN_A}`, `Bearer ${TOKEN_B}`]);
  });

  test('un user_id o customer_id en la query o en el cuerpo no cambia la identidad: el Bearer es el de la sesión', async () => {
    await call('messages', { method: 'POST', body: JSON.stringify({ mode: 'order', message: 'x', user_id: 'otro-usuario' }), headers: JSON_CT, search: '?customer_id=otro-usuario' });
    expect(last().headers.authorization).toBe(`Bearer ${BEARER_VALUE}`);
    expect(last().url).not.toContain('otro-usuario');
  });
});

describe('cuerpo: tipo, tamaño y forma', () => {
  test('el cuerpo JSON se reenvía íntegro y con Content-Type application/json', async () => {
    const body = '{"mode":"product","message":"¿Tiene ñandú ✓?"}';
    await call('messages', { method: 'POST', body, headers: JSON_CT });
    expect(last().body).toBe(body);
    expect(last().headers['content-type']).toBe('application/json');
  });

  test.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/html', 'application/xml', 'application/jsonx', 'application/json-patch+json', 'text/application/json', ''])(
    'Content-Type %j con cuerpo → 415 unsupported_media_type',
    async (ct) => {
      for (const [method, path] of [['POST', 'messages'], ['POST', 'notice'], ['PUT', 'taste/style']]) {
        const { res, text } = await call(path, { method, body: '{"a":1}', headers: ct ? { 'content-type': ct } : {} });
        expect(res.status, `${method} ${path}`).toBe(415);
        expect(code(text)).toBe('unsupported_media_type');
      }
      expect(backend.seen).toHaveLength(0);
    },
  );

  test('application/json con charset y mayúsculas se admite', async () => {
    expect((await call('messages', { method: 'POST', body: MSG, headers: { 'content-type': 'Application/JSON; charset=utf-8' } })).res.status).toBe(200);
  });

  const pad = (n: number) => JSON.stringify({ x: 'a'.repeat(n - '{"x":""}'.length) });

  test.each([['POST', 'messages'], ['POST', 'notice'], ['PUT', 'taste/style']])('%s %s: 8 KiB exactos pasan; 8 KiB + 1 → 413 payload_too_large', async (method, path) => {
    const ok = pad(MAX);
    expect(ok.length).toBe(MAX);
    expect((await call(path, { method, body: ok, headers: JSON_CT })).res.status).toBe(200);
    backend.reset();
    const { res, text } = await call(path, { method, body: pad(MAX + 1), headers: JSON_CT });
    expect(res.status).toBe(413);
    expect(code(text)).toBe('payload_too_large');
    expect(backend.seen).toHaveLength(0);
  });

  test('un cuerpo de 2 MiB → 413 sin llegar al backend', async () => {
    const { res } = await call('messages', { method: 'POST', body: pad(2 * 1024 * 1024), headers: JSON_CT });
    expect(res.status).toBe(413);
    expect(backend.seen).toHaveLength(0);
  });

  test('Content-Length declarado mayor que el tope → 413 aunque el cuerpo real sea pequeño', async () => {
    const { res } = await call('messages', { method: 'POST', body: MSG, headers: { ...JSON_CT, 'content-length': String(MAX + 1) } });
    expect(res.status).toBe(413);
    expect(backend.seen).toHaveLength(0);
  });

  test('Content-Length mentiroso a la baja no esquiva el tope (se cuenta lo leído)', async () => {
    const { res } = await call('messages', { method: 'POST', body: pad(64 * 1024), headers: { ...JSON_CT, 'content-length': '2' } });
    expect(res.status).toBe(413);
    expect(backend.seen).toHaveLength(0);
  });

  test('el tope cuenta bytes, no caracteres: 4.200 "ñ" (8.400 bytes) → 413', async () => {
    const body = JSON.stringify({ mode: 'product', message: 'ñ'.repeat(4200) });
    expect(body.length).toBeLessThan(MAX);
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(MAX);
    expect((await call('messages', { method: 'POST', body, headers: JSON_CT })).res.status).toBe(413);
    expect(backend.seen).toHaveLength(0);
  });

  test.each(['{not json', '{"a":', '[1,', 'undefined', "{'a':1}", '{"a":1}}', '', '[]', 'null', '"texto"', '42', 'true'])(
    'cuerpo que no es un objeto JSON %j → 422 validation_error sin llegar al backend',
    async (body) => {
      const { res, text } = await call('messages', { method: 'POST', body, headers: JSON_CT });
      expect(res.status).toBe(422);
      expect(code(text)).toBe('validation_error');
      expect(backend.seen).toHaveLength(0);
    },
  );

  test('DELETE y GET no envían cuerpo ni Content-Type aunque el navegador los mande', async () => {
    await call('conversation', { method: 'DELETE' });
    expect(last().body).toBe('');
    expect(last().headers['content-type']).toBeUndefined();
    await call('state', { headers: JSON_CT });
    expect(last().body).toBe('');
  });
});

describe('respuesta: solo estado, tipo, Content-Disposition y cuerpo, con no-store', () => {
  const ALLOWED = new Set(['cache-control', 'content-type', 'content-disposition']);

  test('el estado y el cuerpo exacto del backend se conservan', async () => {
    const body = JSON.stringify(reply());
    backend.reply = { status: 200, headers: JSON_HEADERS, body };
    const { res, text } = await call('messages', { method: 'POST', body: MSG, headers: JSON_CT });
    expect(res.status).toBe(200);
    expect(text).toBe(body);
    expect(res.headers.get('content-type')).toBe('application/json');
  });

  test.each([200, 400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 503])('Cache-Control es private, no-store con el estado %i', async (status) => {
    backend.reply = { status, headers: JSON_HEADERS, body: '{"error":{"code":"x","message":"m","details":null}}' };
    const { res } = await call('state');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  test('204 → 204 sin cuerpo y con no-store', async () => {
    backend.reply = { status: 204 };
    const { res, text } = await call('conversation', { method: 'DELETE' });
    expect(res.status).toBe(204);
    expect(text).toBe('');
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
  });

  test('la exportación conserva Content-Disposition (descarga) y nada más del backend', async () => {
    const cd = 'attachment; filename="valmont-mis-datos-asistente.json"';
    backend.reply = { status: 200, headers: { ...JSON_HEADERS, 'content-disposition': cd, 'set-cookie': 'sid=1', 'x-internal': 'trace' }, body: '{"exported_at":"x"}' };
    const { res } = await call('taste/export');
    expect(res.headers.get('content-disposition')).toBe(cd);
    expect([...res.headers.keys()].every((k) => ALLOWED.has(k))).toBe(true);
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
  });

  test('nunca devuelve Set-Cookie, Location, Server, X-* ni CORS del backend', async () => {
    backend.reply = {
      status: 200,
      headers: {
        ...JSON_HEADERS,
        'set-cookie': ['sid=backend; Path=/', 'sb-x-auth-token=evil'],
        'x-internal-debug': 'trace-1',
        server: 'uvicorn-internal',
        'www-authenticate': 'Bearer',
        'access-control-allow-origin': '*',
        'content-security-policy': 'default-src *',
        location: 'http://evil.test/',
      },
      body: '{"ok":true}',
    };
    const { res, cookies } = await call('state');
    expect(res.headers.get('set-cookie')).toBeNull();
    expect([...res.headers.keys()].every((k) => ALLOWED.has(k))).toBe(true);
    expect(cookies.ops).toEqual([]);
  });

  test('el token no aparece en ninguna respuesta ni cabecera, aunque el backend lo refleje en una cabecera', async () => {
    for (const status of [200, 401, 403, 429, 500]) {
      backend.reply = (req: Seen): Reply => ({
        status,
        headers: { ...JSON_HEADERS, 'x-echo-authorization': String(req.headers.authorization), 'set-cookie': `t=${BEARER_VALUE}`, 'www-authenticate': `Bearer ${BEARER_VALUE}` },
        body: '{"ok":true}',
      });
      const { res, text } = await call('state');
      expect(`${[...res.headers.entries()].join('|')}${text}`, `estado ${status}`).not.toContain(BEARER_VALUE);
    }
  });

  test('respuesta no JSON (HTML con traza) → 502 invalid_response sin filtrar el contenido', async () => {
    backend.reply = { status: 500, headers: { 'content-type': 'text/html' }, body: '<pre>Traceback (most recent call last): File "/app/secret.py"</pre>' };
    const { res, text } = await call('state');
    expect(res.status).toBe(502);
    expect(code(text)).toBe('invalid_response');
    expect(text).not.toMatch(/Traceback|secret\.py/);
  });

  test.each(['application/jsonx', 'application/json-patch+json', 'text/json', ''])('respuesta del backend con Content-Type %j → 502 invalid_response', async (ct) => {
    backend.reply = { status: 200, headers: ct ? { 'content-type': ct } : {}, body: '{"a":1}' };
    const { res, text } = await call('state');
    expect(res.status).toBe(502);
    expect(code(text)).toBe('invalid_response');
  });

  test('403 notice_required se propaga tal cual (estado y cuerpo) y NO cierra la sesión', async () => {
    const body = '{"error":{"code":"notice_required","message":"Acepta el aviso.","details":{"current_version":"v1"}}}';
    backend.reply = { status: 403, headers: JSON_HEADERS, body };
    const { res, text, signOut, cookies } = await call('messages', { method: 'POST', body: MSG, headers: { ...JSON_CT, cookie: 'sb-x-auth-token=a' } });
    expect(res.status).toBe(403);
    expect(text).toBe(body);
    expect(signOut).not.toHaveBeenCalled();
    expect(cookies.deleted()).toEqual([]);
  });

  test('429 conserva estado y cuerpo con details.retry_after_seconds', async () => {
    const body = '{"error":{"code":"rate_limited","message":"m","details":{"retry_after_seconds":12,"scope":"minute"}}}';
    backend.reply = { status: 429, headers: { ...JSON_HEADERS, 'retry-after': '12' }, body };
    const { res, text } = await call('messages', { method: 'POST', body: MSG, headers: JSON_CT });
    expect(res.status).toBe(429);
    expect(text).toBe(body);
  });

  test.each([400, 409, 413, 415, 422, 500, 503])('el estado %i y su cuerpo de error se conservan', async (status) => {
    const body = `{"error":{"code":"c_${status}","message":"m","details":null}}`;
    backend.reply = { status, headers: JSON_HEADERS, body };
    const { res, text } = await call('notice', { method: 'POST', body: '{"version":"v1"}', headers: JSON_CT });
    expect(res.status).toBe(status);
    expect(text).toBe(body);
  });

  test('una respuesta de otra forma (JSON válido pero no del contrato) pasa sin tocar: la forma la valida el cliente', async () => {
    backend.reply = { status: 200, headers: JSON_HEADERS, body: '{"raro":[1,2,3]}' };
    const { res, text } = await call('messages', { method: 'POST', body: MSG, headers: JSON_CT });
    expect(res.status).toBe(200);
    expect(text).toBe('{"raro":[1,2,3]}');
  });
});

describe('401 del backend: cierra la sesión (endSession)', () => {
  const body = '{"error":{"code":"unauthenticated","message":"Autenticación requerida.","details":null}}';

  test.each([['GET', 'state', undefined], ['POST', 'messages', MSG]] as const)('%s %s: conserva el 401, signOut local y borra las cookies sb-*', async (method, path, b) => {
    backend.reply = { status: 401, headers: { ...JSON_HEADERS, 'www-authenticate': 'Bearer', 'set-cookie': 'evil=1' }, body };
    const { res, text, cookies, signOut } = await call(path, {
      method,
      body: b,
      headers: { ...(b ? JSON_CT : {}), cookie: 'sb-x-auth-token.0=a; sb-x-auth-token.1=b; theme=dark' },
    });
    expect(res.status).toBe(401);
    expect(text).toBe(body);
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(cookies.deleted()).toEqual(['sb-x-auth-token.0', 'sb-x-auth-token.1']);
    expect(res.headers.get('www-authenticate')).toBeNull();
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  test.each([200, 403, 404, 409, 422, 429, 500])('un %i del backend NO borra la sesión', async (status) => {
    backend.reply = { status, headers: JSON_HEADERS, body: '{}' };
    const { cookies, signOut } = await call('state', { headers: { cookie: 'sb-x-auth-token=a' } });
    expect(cookies.deleted()).toEqual([]);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('redirecciones, plazos y red', () => {
  test.each([301, 302, 307, 308])('el backend responde %i hacia un servidor ajeno: no se sigue y no se reenvía el Bearer', async (status) => {
    backend.reply = { status, headers: { location: `http://127.0.0.1:${evil.port}/steal` }, body: '' };
    const { res } = await call('state');
    expect(evil.seen).toHaveLength(0);
    expect(res.headers.get('location')).toBeNull();
    expect(res.status).not.toBe(200);
  });

  test('fetch se invoca con redirect "manual"', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    await call('state');
    expect((spy.mock.calls[0][1] as RequestInit).redirect).toBe('manual');
  });

  test.each([['messages', 'POST', 30_000], ['state', 'GET', 10_000], ['notice', 'POST', 10_000], ['conversation', 'DELETE', 10_000], ['taste/export', 'GET', 10_000]] as const)(
    '%s: el plazo es de %i ms y al agotarse → 504 timeout (formato común, no-store)',
    async (path, method, ms) => {
      const real = AbortSignal.timeout.bind(AbortSignal);
      const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => real(150));
      backend.reply = { status: 200, headers: JSON_HEADERS, body: '{}', delayMs: 1500 };
      const body = method === 'POST' ? (path === 'messages' ? MSG : '{"version":"v1"}') : undefined;
      const { res, text } = await call(path, { method, body, headers: body ? JSON_CT : {} });
      expect(spy).toHaveBeenCalledWith(ms);
      expect(res.status).toBe(504);
      expect(JSON.parse(text)).toEqual({ error: { code: 'timeout', message: expect.any(String), details: null } });
      expect(res.headers.get('cache-control')).toMatch(/no-store/);
    },
  );

  test('backend caído → 502 network sin detalles internos', async () => {
    const dead = await new FakeServer().start();
    const base = dead.base;
    await dead.stop();
    h.api = base;
    try {
      const { res, text } = await call('state');
      expect(res.status).toBe(502);
      expect(code(text)).toBe('network');
      expect(text).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|stack/);
    } finally {
      h.api = backend.base;
    }
  });

  test('fetch que lanza un error cualquiera → 502 network', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('fetch failed'));
    const { res, text } = await call('state');
    expect(res.status).toBe(502);
    expect(code(text)).toBe('network');
  });
});
