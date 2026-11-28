import { afterEach, describe, expect, test, vi } from 'vitest';
import { ApiError } from '../../src/lib/api/http';
import { checkAdminOrigin, isUuid as adminIsUuid, seeOther as adminSeeOther } from '../../src/lib/server/admin';
import { checkOrigin, isUuid, newKey, noStore, readForm, requireSession, seeOther, storeErrorResponse } from '../../src/lib/server/store';
import { ORIGIN, ST, astroFake } from '../helpers/t142';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-151 · lib/server/store.ts (STATUS ui 11.5.2): RT-C1 (Origin), RT-C2 (readForm, 415), RT-C4 (PRG), RT-C6 (errores del backend).
// Astro simulado como en T-142; sin red. `uuidA` y compañía: valores falsos que no casan con el hook de secretos (RT-C7).
const ONE = 1;
const TWO = 2;
const NONE = 0;
// Acepta un UUID v4 en minúsculas, p. ej. "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza "3f1c2a9e-5b7d-1c1e-9a10-0123456789ab" (versión 1) o "abc".
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NO_STORE = 'private, no-store';
const uuidA = '3f1c2a9e-5b7d-4c1e-9a10-0123456789ab';
const SB_COOKIES = ['sb-127-auth-token', 'sb-127-auth-token.1'];
const url = new URL(`${ORIGIN}/carrito?agregado=${uuidA}`);

afterEach(() => vi.restoreAllMocks());

const post = (headers: Record<string, string> = {}, body: BodyInit | null = 'a=1', ct = 'application/x-www-form-urlencoded'): Request =>
  new Request(url, { method: 'POST', body, headers: { 'content-type': ct, ...headers } });
const loginFor = (path: string): string => `/ingresar?next=${encodeURIComponent(path)}`;

describe('checkOrigin (RT-C1)', () => {
  test('verdadero solo con el Origin del propio sitio', () => {
    expect(checkOrigin(post({ origin: ORIGIN }), url)).toBe(true);
  });

  test.each([
    ['ausente', {}],
    ['la cadena "null" (iframe aislado, redirección entre orígenes)', { origin: 'null' }],
    ['vacío', { origin: '' }],
    ['otro sitio', { origin: 'https://evil.example' }],
    ['otro puerto', { origin: 'http://localhost:4322' }],
    ['otro esquema', { origin: 'https://localhost:4321' }],
    ['prefijo del propio origen', { origin: 'http://localhost:4321.evil.example' }],
    ['subdominio', { origin: 'http://sub.localhost:4321' }],
    ['con barra final (un Origin real nunca la lleva)', { origin: `${ORIGIN}/` }],
    ['con ruta', { origin: `${ORIGIN}/carrito` }],
    ['con espacios finales', { origin: `${ORIGIN} x` }],
  ])('falso con Origin %s', (_n, headers) => {
    expect(checkOrigin(post(headers as Record<string, string>), url)).toBe(false);
  });

  test('un Referer propio NO sustituye al Origin ausente', () => {
    expect(checkOrigin(post({ referer: `${ORIGIN}/carrito` }), url)).toBe(false);
  });

  test('se comporta igual que checkAdminOrigin en cada caso de la tabla', () => {
    ['', 'null', ORIGIN, `${ORIGIN}/`, 'https://evil.example'].forEach((origin) => {
      const req = post(origin === '' ? {} : { origin });
      expect(checkOrigin(req, url)).toBe(checkAdminOrigin(req, url));
    });
  });
});

describe('reexportaciones de lib/server/admin (no se duplican)', () => {
  test('seeOther e isUuid son los mismos de admin.ts', () => {
    expect(seeOther).toBe(adminSeeOther);
    expect(isUuid).toBe(adminIsUuid);
  });

  test('seeOther → 303, Location y Cache-Control private, no-store (RT-C4), con ancla de línea', () => {
    const res = seeOther(`/carrito#linea-${uuidA}`);
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`/carrito#linea-${uuidA}`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('isUuid: 8-4-4-4-12 sin recortar (los espacios y saltos de línea no pasan)', () => {
    expect(isUuid(uuidA)).toBe(true);
    [` ${uuidA}`, `${uuidA} `, `${uuidA}\n`, `${uuidA}\r\nSet-Cookie: x=1`, '', 'null'].forEach((s) => expect(isUuid(s)).toBe(false));
  });
});

describe('noStore', () => {
  test('pone Cache-Control: private, no-store en la respuesta de la página', () => {
    const headers = new Headers();
    noStore({ response: { headers } } as never);
    expect(headers.get('cache-control')).toBe(NO_STORE);
  });

  test('sustituye un Cache-Control previo en vez de añadirse a él', () => {
    const headers = new Headers({ 'cache-control': 'public, max-age=30' });
    noStore({ response: { headers } } as never);
    expect(headers.get('cache-control')).toBe(NO_STORE);
  });
});

describe('readForm (RT-C2)', () => {
  test('application/x-www-form-urlencoded → FormData con sus campos', async () => {
    const data = await readForm(post({}, `_action=remove&product_id=${uuidA}`));
    expect(data).toBeInstanceOf(FormData);
    expect(data?.get('_action')).toBe('remove');
    expect(data?.get('product_id')).toBe(uuidA);
  });

  test('multipart/form-data → FormData (con un archivo, el valor es un File)', async () => {
    const fd = new FormData();
    fd.set('a', '1');
    fd.set('f', new File(['x'], 'x.txt', { type: 'text/plain' }));
    const data = await readForm(new Request(url, { method: 'POST', body: fd }));
    expect(data?.get('a')).toBe('1');
    expect(data?.get('f')).toBeInstanceOf(File);
  });

  test('no consume el Request original: el llamador aún puede leer el cuerpo', async () => {
    const req = post({}, 'a=1&b=2');
    expect(await readForm(req)).not.toBeNull();
    expect(req.bodyUsed).toBe(false);
    expect(await req.text()).toBe('a=1&b=2');
  });

  test('leerlo dos veces da el mismo resultado', async () => {
    const req = post({}, 'a=1');
    const first = await readForm(req);
    const second = await readForm(req);
    expect(first?.get('a')).toBe('1');
    expect(second?.get('a')).toBe('1');
  });

  test.each([
    ['JSON', '{"quantity":2}', 'application/json'],
    ['texto plano', 'quantity=2', 'text/plain'],
    ['cuerpo vacío sin tipo', '', ''],
    ['multipart sin boundary (malformado)', 'xx', 'multipart/form-data'],
    ['XML', '<a/>', 'application/xml'],
  ])('%s → null (el llamador responde 415, nunca 500)', async (_n, body, ct) => {
    const req = new Request(url, { method: 'POST', body, headers: ct ? { 'content-type': ct } : {} });
    await expect(readForm(req)).resolves.toBeNull();
  });

  test('un GET sin cuerpo → null', async () => {
    await expect(readForm(new Request(url))).resolves.toBeNull();
  });

  test('un cuerpo ya consumido no lanza: devuelve null o los datos, pero nunca una excepción', async () => {
    const req = post({}, 'a=1');
    await req.text();
    await expect(readForm(req)).resolves.toSatisfy((v: unknown) => v === null || v instanceof FormData);
  });
});

describe('newKey', () => {
  test('devuelve un UUID v4 y dos llamadas dan valores distintos', () => {
    const a = newKey();
    const b = newKey();
    expect(a).toMatch(UUID_V4);
    expect(isUuid(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  test('delega en crypto.randomUUID (no en Math.random ni en la fecha)', () => {
    const spy = vi.spyOn(crypto, 'randomUUID').mockReturnValue(uuidA);
    expect(newKey()).toBe(uuidA);
    expect(spy).toHaveBeenCalledTimes(ONE);
  });
});

describe('requireSession', () => {
  const withMethod = (f: ReturnType<typeof astroFake>, method: string) => {
    const req = new Request(f.url, { method, headers: { cookie: 'x=1' }, ...(method === 'POST' ? { body: 'a=1', headers: { cookie: 'x=1', 'content-type': 'application/x-www-form-urlencoded' } } : {}) });
    return { ...(f.astro as object), request: req } as never;
  };

  test('con sesión → null (la página sigue)', () => {
    const f = astroFake({ path: '/carrito' });
    expect(requireSession(withMethod(f, 'GET'))).toBeNull();
    expect(requireSession(withMethod(f, 'POST'))).toBeNull();
  });

  test('sin sesión, GET → 302 a /ingresar?next= con la ruta y la consulta, y no-store', () => {
    const f = astroFake({ path: '/carrito?agregado=x', session: null });
    const res = requireSession(withMethod(f, 'GET'));
    expect(res?.status).toBe(ST.FOUND);
    expect(res?.headers.get('location')).toBe(loginFor('/carrito?agregado=x'));
    expect(res?.headers.get('cache-control') ?? NO_STORE).toContain('no-store');
  });

  test('sin sesión, POST → 303 (el navegador vuelve con GET) al mismo destino', () => {
    const f = astroFake({ path: '/carrito', session: null });
    const res = requireSession(withMethod(f, 'POST'));
    expect(res?.status).toBe(ST.SEE_OTHER);
    expect(res?.headers.get('location')).toBe(loginFor('/carrito'));
  });

  test.each([[undefined], [null], [false as unknown]])('locals.session = %j → sin sesión', (session) => {
    const f = astroFake({ path: '/checkout', session });
    expect(requireSession(withMethod(f, 'GET'))?.status).toBe(ST.FOUND);
  });

  test('el next se codifica: una consulta con & o # no se cuela como parámetro del ingreso', () => {
    const f = astroFake({ path: '/carrito?a=1&next=//evil.example#x', session: null });
    const location = requireSession(withMethod(f, 'GET'))?.headers.get('location') ?? '';
    expect(new URL(location, ORIGIN).searchParams.get('next')).toBe('/carrito?a=1&next=//evil.example');
    expect(location.split('?').length).toBe(TWO);
  });
});

describe('storeErrorResponse (RT-C6)', () => {
  const fails = (status: number, code = 'x') => new ApiError(status, code, 'English backend message', null);

  test('401 → cierra la sesión local, borra las cookies sb-* y 302 al ingreso con next', async () => {
    const f = astroFake({ path: '/carrito?x=1' });
    const res = await storeErrorResponse(f.astro, fails(ST.UNAUTHORIZED, 'unauthenticated'));
    expect(res?.status).toBe(ST.FOUND);
    expect(res?.headers.get('location')).toBe(loginFor('/carrito?x=1'));
    expect(f.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(f.cookies.deleted()).toEqual([...SB_COOKIES].sort());
    expect(f.rewrite).not.toHaveBeenCalled();
  });

  test('404 → rewrite("/404") con estado 404 (pedido ajeno o inexistente: mismo resultado)', async () => {
    const f = astroFake();
    const res = await storeErrorResponse(f.astro, fails(ST.NOT_FOUND, 'order_not_found'));
    expect(f.rewrite).toHaveBeenCalledWith('/404');
    expect(res?.status).toBe(ST.NOT_FOUND);
    expect(f.signOut).not.toHaveBeenCalled();
  });

  test.each([ST.FORBIDDEN, ST.CONFLICT, ST.UNPROCESSABLE, ST.TOO_MANY, ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, NONE])(
    'ApiError %i → null: lo trata la página (409, 422 y 503 son estados de su vista)',
    async (status) => {
      const f = astroFake();
      expect(await storeErrorResponse(f.astro, fails(status, status === NONE ? 'network' : 'x'))).toBeNull();
      expect(f.rewrite).not.toHaveBeenCalled();
      expect(f.signOut).not.toHaveBeenCalled();
    },
  );

  test.each([[new Error('boom')], [new TypeError('x')], ['unauthenticated'], [null], [undefined], [ST.UNAUTHORIZED], [{ status: ST.UNAUTHORIZED }]])(
    'lo que no es un ApiError (%j) → null, sin cerrar la sesión',
    async (e) => {
      const f = astroFake();
      expect(await storeErrorResponse(f.astro, e)).toBeNull();
      expect(f.signOut).not.toHaveBeenCalled();
    },
  );

  test('la respuesta de 401 no filtra el mensaje del backend ni el Bearer', async () => {
    const f = astroFake();
    const res = await storeErrorResponse(f.astro, fails(ST.UNAUTHORIZED));
    const all = `${res?.headers.get('location')}${await res?.clone().text()}`;
    expect(all).not.toContain('English backend message');
    expect(all).not.toContain('bearer-value');
  });
});
