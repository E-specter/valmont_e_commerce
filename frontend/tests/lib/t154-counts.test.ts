import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { headerCounts, wishlistOnce } from '../../src/lib/server/counts';
import { cartBody, cartItem, wishlistBody, wishlistItem } from '../helpers/purchase-api';
import { BEARER, SESSION, json } from '../helpers/t129';
import { API_BASE } from '../helpers/t144';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-154 · lib/server/counts.ts (STATUS ui «T-154 > Resultado esperado / Pruebas obligatorias»): `wishlistOnce` y `headerCounts`.
// Sin red: `fetch` simulado por ruta. Sin sesión no hay llamadas; cualquier fallo → null; una lectura por recurso y por petición (`locals`).
const NONE = 0;
const ONE = 1;
const TWO = 2;
const SERVER_ERROR = 500;
const NOT_FOUND = 404;
const OK = 200;
const LINES = 7;
const WISHED = 9;
const FIVE = 5;
const FOUR = 4;
const HALF_SECOND = 500;
const UNAUTHORIZED = 401;
const TIMEOUT_MS = 2000;
const CART_COUNT = 3;
const WISH_COUNT = 5;
const MSG_LEAK = 'DETALLE-INTERNO-QX';

type Locals = { session: typeof SESSION | null; supabase?: unknown };
type Astro = { locals: Locals };
const withSession = (): Astro => ({ locals: { session: SESSION } });
const anonymous = (): Astro => ({ locals: { session: null } });
const call = <T>(fn: (a: never) => T, a: { locals: unknown }): T => fn(a as never);

const cart = (count = CART_COUNT) => cartBody({ item_count: count });
const wishlist = (count = WISH_COUNT) => wishlistBody({ item_count: count });

type Routes = { cart?: () => Response | Promise<Response>; wishlist?: () => Response | Promise<Response> };
let fetchMock: ReturnType<typeof vi.fn>;
let sent: { url: string; auth: string | null; method: string }[];

function stub(routes: Routes = {}): void {
  sent = [];
  fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    sent.push({ url, auth: new Headers(init?.headers).get('authorization'), method: init?.method ?? 'GET' });
    if (url.endsWith('/cart')) return (routes.cart ?? (() => json(cart())))();
    if (url.endsWith('/wishlist')) return (routes.wishlist ?? (() => json(wishlist())))();
    return json({ error: { code: 'not_found', message: MSG_LEAK, details: null } }, NOT_FOUND);
  });
  vi.stubGlobal('fetch', fetchMock);
}
const hits = (suffix: string): number => sent.filter((c) => c.url.endsWith(suffix)).length;

beforeEach(() => stub());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('wishlistOnce', () => {
  test('sin sesión → null y NO llama a la API', async () => {
    expect(await call(wishlistOnce, anonymous())).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('con sesión → la lista del servidor, con GET /wishlist y el Bearer de la sesión', async () => {
    const list = await call(wishlistOnce, withSession());
    expect(list?.item_count).toBe(WISH_COUNT);
    expect(sent).toEqual([{ url: `${API_BASE}/wishlist`, auth: `Bearer ${BEARER}`, method: 'GET' }]);
  });

  test('varias llamadas con el mismo `locals` → UNA sola lectura y el mismo resultado', async () => {
    const astro = withSession();
    const [a, b, c] = await Promise.all([call(wishlistOnce, astro), call(wishlistOnce, astro), call(wishlistOnce, astro)]);
    const later = await call(wishlistOnce, astro);
    expect(hits('/wishlist')).toBe(ONE);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(later).toEqual(a);
  });

  test('otro `locals` (otra petición) → otra lectura: la memoria no se comparte entre peticiones ni usuarios', async () => {
    await call(wishlistOnce, withSession());
    await call(wishlistOnce, withSession());
    expect(hits('/wishlist')).toBe(TWO);
  });

  test('un `locals` sin sesión no contamina a otro con sesión', async () => {
    expect(await call(wishlistOnce, anonymous())).toBeNull();
    expect((await call(wishlistOnce, withSession()))?.item_count).toBe(WISH_COUNT);
    expect(hits('/wishlist')).toBe(ONE);
  });

  test.each([
    ['500 del servidor', () => json({ error: { code: 'internal', message: MSG_LEAK, details: null } }, SERVER_ERROR)],
    ['401 (sesión caducada en el servidor)', () => json({ error: { code: 'unauthorized', message: MSG_LEAK, details: null } }, UNAUTHORIZED)],
    ['cuerpo con otra forma', () => json({ hola: 'mundo' })],
    ['item_count que no es número', () => json({ ...wishlist(), item_count: '3' })],
    ['items que no es lista', () => json({ ...wishlist(), items: null })],
    ['un reloj con estado desconocido', () => json({ ...wishlist(), items: [wishlistItem({ status: 'raro' })] })],
    ['cuerpo que no es JSON', () => new Response('<html>caído</html>', { status: OK, headers: { 'content-type': 'text/html' } })],
  ])('%s → null (nunca lanza)', async (_n, wishlistRoute) => {
    stub({ wishlist: wishlistRoute });
    await expect(call(wishlistOnce, withSession())).resolves.toBeNull();
  });

  test('red caída (fetch lanza) → null', async () => {
    stub({
      wishlist: () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(call(wishlistOnce, withSession())).resolves.toBeNull();
  });

  test('el fallo también se recuerda: una petición no reintenta (una lectura por petición)', async () => {
    stub({ wishlist: () => json({}, SERVER_ERROR) });
    const astro = withSession();
    expect(await call(wishlistOnce, astro)).toBeNull();
    expect(await call(wishlistOnce, astro)).toBeNull();
    expect(hits('/wishlist')).toBe(ONE);
  });

  test('un 401 NO cierra la sesión: no llama a signOut ni toca cookies', async () => {
    stub({ wishlist: () => json({ error: { code: 'unauthorized', message: 'x', details: null } }, UNAUTHORIZED) });
    const signOut = vi.fn();
    const astro = { locals: { session: SESSION, supabase: { auth: { signOut } } } };
    expect(await call(wishlistOnce, astro)).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('headerCounts', () => {
  test('sin sesión → null y NO llama a la API (ni /cart ni /wishlist)', async () => {
    expect(await call(headerCounts, anonymous())).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('con sesión → los `item_count` del servidor, con Bearer, una llamada a cada recurso', async () => {
    expect(await call(headerCounts, withSession())).toEqual({ cart: CART_COUNT, wishlist: WISH_COUNT });
    expect(hits('/cart')).toBe(ONE);
    expect(hits('/wishlist')).toBe(ONE);
    expect(sent).toHaveLength(TWO);
    expect(sent.every((c) => c.method === 'GET' && c.auth === `Bearer ${BEARER}`)).toBe(true);
  });

  test('usa `item_count` tal cual (líneas del carrito), no las unidades ni la longitud de `items`', async () => {
    stub({ cart: () => json(cartBody({ items: [cartItem({ quantity: FIVE }), cartItem({ quantity: FOUR })], item_count: LINES })), wishlist: () => json(wishlistBody({ item_count: WISHED })) });
    expect(await call(headerCounts, withSession())).toEqual({ cart: LINES, wishlist: WISHED });
  });

  test('los contadores en cero son 0 (no null): la cabecera decide no pintarlos', async () => {
    stub({ cart: () => json(cartBody({ items: [], item_count: 0 })), wishlist: () => json(wishlistBody({ items: [], item_count: 0 })) });
    expect(await call(headerCounts, withSession())).toEqual({ cart: NONE, wishlist: NONE });
  });

  test('las dos lecturas salen en paralelo (ninguna espera a la otra)', async () => {
    let release: (r: Response) => void = () => undefined;
    stub({ cart: () => new Promise<Response>((resolve) => (release = resolve)) });
    const pending = call(headerCounts, withSession());
    await vi.waitFor(() => expect(hits('/wishlist')).toBe(ONE));
    expect(hits('/cart')).toBe(ONE);
    release(json(cart()));
    expect(await pending).toEqual({ cart: CART_COUNT, wishlist: WISH_COUNT });
  });

  test('llamarla dos veces con el mismo `locals` → una lectura de cada recurso', async () => {
    const astro = withSession();
    await call(headerCounts, astro);
    await call(headerCounts, astro);
    expect(hits('/cart')).toBe(ONE);
    expect(hits('/wishlist')).toBe(ONE);
  });

  test('otro `locals` → otra lectura de cada uno', async () => {
    await call(headerCounts, withSession());
    await call(headerCounts, withSession());
    expect(hits('/cart')).toBe(TWO);
    expect(hits('/wishlist')).toBe(TWO);
  });

  test('comparte la lista con `wishlistOnce`, en cualquier orden: una sola lectura de /wishlist', async () => {
    const first = withSession();
    await call(wishlistOnce, first);
    await call(headerCounts, first);
    expect(hits('/wishlist')).toBe(ONE);

    sent.length = NONE;
    const second = withSession();
    await call(headerCounts, second);
    const list = await call(wishlistOnce, second);
    expect(list?.item_count).toBe(WISH_COUNT);
    expect(hits('/wishlist')).toBe(ONE);
    expect(hits('/cart')).toBe(ONE);
  });

  const BAD: [string, () => Response][] = [
    ['500', () => json({ error: { code: 'internal', message: MSG_LEAK, details: null } }, SERVER_ERROR)],
    ['401', () => json({ error: { code: 'unauthorized', message: MSG_LEAK, details: null } }, UNAUTHORIZED)],
    ['otra forma', () => json({ hola: 'mundo' })],
    ['item_count NaN como texto', () => json({ item_count: 'NaN' })],
  ];

  test.each(BAD)('si /cart responde %s → null (sin contador de ninguno de los dos)', async (_n, bad) => {
    stub({ cart: bad });
    await expect(call(headerCounts, withSession())).resolves.toBeNull();
  });

  test.each(BAD)('si /wishlist responde %s → null (sin contador de ninguno de los dos)', async (_n, bad) => {
    stub({ wishlist: bad });
    await expect(call(headerCounts, withSession())).resolves.toBeNull();
  });

  test('si fetch lanza para uno de los dos → null', async () => {
    stub({
      cart: () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(call(headerCounts, withSession())).resolves.toBeNull();
  });

  test('un 401 no cierra la sesión desde la cabecera', async () => {
    stub({ cart: () => json({ error: { code: 'unauthorized', message: 'x', details: null } }, UNAUTHORIZED) });
    const signOut = vi.fn();
    expect(await call(headerCounts, { locals: { session: SESSION, supabase: { auth: { signOut } } } })).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  test('no registra nada del usuario: ni consola con el Bearer, el correo o el detalle del servidor, también al fallar', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    stub({ cart: () => json({ error: { code: 'internal', message: MSG_LEAK, details: null } }, SERVER_ERROR) });
    await call(headerCounts, withSession());
    await call(headerCounts, withSession());
    const written = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    [BEARER, SESSION.email, SESSION.userId, MSG_LEAK].forEach((v) => expect(written).not.toContain(v));
  });
});

describe('tiempo máximo de 2 s (temporizadores falsos)', () => {
  // `AbortSignal.timeout` usa un temporizador interno que los falsos no controlan: se sustituye por uno equivalente que sí controlan.
  function fakeSignalTimeout() {
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms);
      return c.signal;
    });
    return spy;
  }
  /** Una API que no responde: solo termina cuando la señal de la petición se aborta. */
  const hang = (init?: RequestInit): Promise<Response> =>
    new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));

  function stubHanging(which: 'cart' | 'wishlist' | 'both') {
    sent = [];
    fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      sent.push({ url, auth: null, method: 'GET' });
      const slow = (which === 'both' || which === 'cart') && url.endsWith('/cart') ? true : (which === 'both' || which === 'wishlist') && url.endsWith('/wishlist');
      if (slow) return hang(init);
      return url.endsWith('/cart') ? json(cart()) : json(wishlist());
    });
    vi.stubGlobal('fetch', fetchMock);
  }

  beforeEach(() => vi.useFakeTimers());

  test('el transporte se crea con un máximo de 2000 ms', async () => {
    const spy = fakeSignalTimeout();
    stub();
    await call(headerCounts, withSession());
    expect(spy).toHaveBeenCalledWith(TIMEOUT_MS);
  });

  test.each(['cart', 'wishlist', 'both'] as const)('%s tarda más de 2 s → null a los 2000 ms, no antes', async (which) => {
    fakeSignalTimeout();
    stubHanging(which);
    let settled = false;
    const pending = (async () => {
      const value = await call(headerCounts, withSession());
      settled = true;
      return value;
    })();
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - ONE);
    expect(settled, 'no debe rendirse antes de los 2 s').toBe(false);
    await vi.advanceTimersByTimeAsync(TWO);
    expect(await pending).toBeNull();
  });

  test('wishlistOnce con la API colgada → null a los 2000 ms', async () => {
    fakeSignalTimeout();
    stubHanging('wishlist');
    const pending = call(wishlistOnce, withSession());
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS + ONE);
    expect(await pending).toBeNull();
  });

  test('una respuesta que llega antes de los 2 s sí cuenta', async () => {
    fakeSignalTimeout();
    sent = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        await new Promise((resolve) => setTimeout(resolve, TIMEOUT_MS - HALF_SECOND));
        return String(input).endsWith('/cart') ? json(cart()) : json(wishlist());
      }),
    );
    const pending = call(headerCounts, withSession());
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - HALF_SECOND / FIVE);
    expect(await pending).toEqual({ cart: CART_COUNT, wishlist: WISH_COUNT });
  });
});
