import { afterEach, describe, expect, test, vi } from 'vitest';
import { getOrdersByStatus, getSalesReport, getTopProducts } from '../../src/lib/api/admin-reports';
import { ApiError, type Transport } from '../../src/lib/api/http';
import { serverTransport } from '../../src/lib/api/server';
import { API_BASE, CRED, cleanQuery, errRes, jsonRes, recorder, ST, stubFetch } from '../helpers/t144';
import { salesReport, statusReport, topReport } from '../helpers/t166';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-166 · lib/api/admin-reports.ts (reports SPEC §7, D-053). Un GET por función, consulta de lista cerrada,
// errores del transporte sin envolver. La forma de la respuesta se prueba en t166-reports-shape.test.ts.
const ONE = 1;
const MAX_LIMIT = 50;
const FIVE = 5;
const PAGE_TWO = 2;
const THREE = 3;
const AUTH_CALLS = 3;
const SALES = '/reports/sales';
const TOP = '/reports/top-products';
const STATUS = '/reports/orders-by-status';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Call = (t: Transport, q?: never) => Promise<unknown>;
const ALL: [string, string, Call, unknown][] = [
  ['getSalesReport', SALES, getSalesReport as Call, salesReport()],
  ['getTopProducts', TOP, getTopProducts as Call, topReport()],
  ['getOrdersByStatus', STATUS, getOrdersByStatus as Call, statusReport()],
];
const BODIES: [string, unknown][] = [
  ['/sales', salesReport()],
  ['/top-', topReport()],
];
const route = (c: { url: string }) => jsonRes(BODIES.find(([part]) => c.url.includes(part))?.[1] ?? statusReport());

describe.each(ALL)('%s · una petición GET exacta', (_name, path, call, body) => {
  test('sin filtros: un GET a la ruta, sin cuerpo y sin consulta', async () => {
    const { transport, seen } = recorder(() => body);
    await call(transport);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
  });

  test('devuelve el JSON del servidor sin transformarlo ni recalcularlo', async () => {
    const { transport } = recorder(() => body);
    await expect(call(transport)).resolves.toEqual(body);
  });

  test('un ApiError del transporte (401, 403, 422, 500, 503) se propaga sin envolver', async () => {
    const statuses = [ST.UNAUTHORIZED, ST.FORBIDDEN, ST.INVALID, ST.SERVER, ST.UNAVAILABLE];
    await Promise.all(
      statuses.map((status) => {
        const boom = new ApiError(status, 'x', 'm', { d: 1 });
        const { transport } = recorder(() => {
          throw boom;
        });
        return expect(call(transport)).rejects.toBe(boom);
      }),
    );
  });

  test('un fallo que no es ApiError también se propaga tal cual', async () => {
    const boom = new Error('boom');
    const { transport } = recorder(() => {
      throw boom;
    });
    await expect(call(transport)).rejects.toBe(boom);
  });

  test('la ruta no lleva consulta incrustada ni identificadores', async () => {
    const { transport, last } = recorder(() => body);
    await call(transport);
    expect(['?', '#', '..', '//'].filter((w) => last().path.includes(w))).toEqual([]);
  });
});

describe('getSalesReport · consulta (from, to, group)', () => {
  test('envía solo las claves recibidas: ningún valor por defecto inventado', async () => {
    const { transport, last } = recorder(() => salesReport());
    await getSalesReport(transport, { from: '2026-11-01' });
    expect(cleanQuery(last().query)).toEqual({ from: '2026-11-01' });
    await getSalesReport(transport, { group: 'month' });
    expect(cleanQuery(last().query)).toEqual({ group: 'month' });
    await getSalesReport(transport, { to: '2026-11-28' });
    expect(cleanQuery(last().query)).toEqual({ to: '2026-11-28' });
  });

  test('envía from, to y group tal cual', async () => {
    const { transport, last } = recorder(() => salesReport());
    await getSalesReport(transport, { from: '2026-11-01', to: '2026-11-28', group: 'week' });
    expect(cleanQuery(last().query)).toEqual({ from: '2026-11-01', to: '2026-11-28', group: 'week' });
  });

  test('lista cerrada: limit, sort, user_id, page y claves ajenas no viajan', async () => {
    const { transport, last } = recorder(() => salesReport());
    const hostile = { group: 'day', limit: MAX_LIMIT, sort: 'revenue', user_id: 'u', page: PAGE_TWO, evil: '1' } as never;
    await getSalesReport(transport, hostile);
    expect(Object.keys(cleanQuery(last().query))).toEqual(['group']);
  });

  test('q undefined equivale a sin filtros', async () => {
    const { transport, last } = recorder(() => salesReport());
    await getSalesReport(transport, undefined);
    expect(cleanQuery(last().query)).toEqual({});
  });
});

describe('getTopProducts · consulta (from, to, limit, sort)', () => {
  test('envía solo las claves recibidas', async () => {
    const { transport, last } = recorder(() => topReport());
    await getTopProducts(transport, { sort: 'revenue' });
    expect(cleanQuery(last().query)).toEqual({ sort: 'revenue' });
    await getTopProducts(transport, { limit: FIVE });
    expect(cleanQuery(last().query)).toEqual({ limit: FIVE });
  });

  test('from, to, limit y sort tal cual (el límite lo valida el servidor)', async () => {
    const { transport, last } = recorder(() => topReport());
    await getTopProducts(transport, { from: '2026-11-01', to: '2026-11-28', limit: MAX_LIMIT, sort: 'units' });
    expect(cleanQuery(last().query)).toEqual({ from: '2026-11-01', to: '2026-11-28', limit: MAX_LIMIT, sort: 'units' });
    await getTopProducts(transport, { limit: 1 });
    expect(cleanQuery(last().query)).toEqual({ limit: 1 });
  });

  test('lista cerrada: group, user_id y claves ajenas no viajan', async () => {
    const { transport, last } = recorder(() => topReport());
    await getTopProducts(transport, { sort: 'units', group: 'week', user_id: 'u', evil: 1 } as never);
    expect(Object.keys(cleanQuery(last().query))).toEqual(['sort']);
  });
});

describe('getOrdersByStatus · consulta (from, to)', () => {
  test('solo from y to', async () => {
    const { transport, last } = recorder(() => statusReport());
    await getOrdersByStatus(transport, { from: '2026-11-01', to: '2026-11-28' });
    expect(cleanQuery(last().query)).toEqual({ from: '2026-11-01', to: '2026-11-28' });
  });

  test('lista cerrada: group, sort, limit, status y claves ajenas no viajan', async () => {
    const { transport, last } = recorder(() => statusReport());
    await getOrdersByStatus(transport, { from: '2026-11-01', group: 'week', sort: 'units', limit: THREE, status: 'pagado', user_id: 'u' } as never);
    expect(Object.keys(cleanQuery(last().query))).toEqual(['from']);
  });
});

describe('transporte real del servidor (D-050): URL final, Bearer y errores', () => {
  const t = (): Transport => serverTransport({ accessToken: CRED });

  test('rutas exactas /api/v1/reports/… y consulta en orden alfabético, solo las claves recibidas', async () => {
    const calls = stubFetch(route);
    await getSalesReport(t(), { to: '2026-11-28', from: '2026-11-01', group: 'week' });
    await getTopProducts(t(), { sort: 'revenue', limit: FIVE, from: '2026-11-01' });
    await getOrdersByStatus(t());
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', `${API_BASE}/reports/sales?from=2026-11-01&group=week&to=2026-11-28`],
      ['GET', `${API_BASE}/reports/top-products?from=2026-11-01&limit=5&sort=revenue`],
      ['GET', `${API_BASE}/reports/orders-by-status`],
    ]);
    expect(calls.every((c) => c.body === undefined)).toBe(true);
  });

  test('Bearer de la sesión en las tres; sin sesión no hay cabecera; el token nunca va en la URL', async () => {
    const calls = stubFetch(route);
    await getSalesReport(t());
    await getTopProducts(t());
    await getOrdersByStatus(t());
    await getOrdersByStatus(serverTransport());
    expect(calls.slice(0, AUTH_CALLS).map((c) => c.headers.get('authorization'))).toEqual([`Bearer ${CRED}`, `Bearer ${CRED}`, `Bearer ${CRED}`]);
    expect(calls[AUTH_CALLS].headers.get('authorization')).toBeNull();
    expect(calls.some((c) => c.url.includes(CRED))).toBe(false);
  });

  test('valores hostiles en from, to y limit quedan codificados: no crean parámetros ni alteran la ruta', async () => {
    const calls = stubFetch(route);
    const evil = '2026-11-01&group=month#x\r\nX-Evil: 1';
    await getSalesReport(t(), { from: evil, to: '../../identity/me?x=1' });
    await getTopProducts(t(), { limit: '5&sort=revenue#' as never, from: evil });
    const u = new URL(calls[0].url);
    expect(u.pathname).toBe('/api/v1/reports/sales');
    expect([...u.searchParams.keys()]).toEqual(['from', 'to']);
    expect(u.searchParams.get('from')).toBe(evil);
    expect(u.searchParams.get('to')).toBe('../../identity/me?x=1');
    expect(u.hash).toBe('');
    const v = new URL(calls[1].url);
    expect(v.pathname).toBe('/api/v1/reports/top-products');
    expect([...v.searchParams.keys()]).toEqual(['from', 'limit']);
    expect(v.searchParams.get('limit')).toBe('5&sort=revenue#');
    expect(calls.every((c) => !/[\r\n]/.test(c.url))).toBe(true);
  });

  test.each([
    [ST.UNAUTHORIZED, 'unauthenticated'],
    [ST.FORBIDDEN, 'forbidden'],
    [ST.INVALID, 'validation_error'],
    [ST.UNAVAILABLE, 'auth_unavailable'],
    [ST.SERVER, 'internal_error'],
  ])('HTTP %i llega como ApiError con su status y su code (las tres funciones)', async (status, code) => {
    stubFetch(() => errRes(status, code));
    for (const call of [getSalesReport, getTopProducts, getOrdersByStatus] as Call[]) {
      const e = await call(t()).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ApiError);
      expect(e).toMatchObject({ status, code });
    }
  });

  test('422 conserva details (loc ["query","to"]) para pintarlo junto a «Hasta»', async () => {
    const details = [{ loc: ['query', 'to'], message: 'El rango máximo es de 366 días.' }];
    stubFetch(() => errRes(ST.INVALID, 'validation_error', details));
    const e = (await getSalesReport(t(), { from: '2025-01-01', to: '2026-11-28' }).catch((x: unknown) => x)) as ApiError;
    expect(e.details).toEqual(details);
  });

  test('respuesta no JSON y fallo de red: ApiError controlado, sin filtrar el cuerpo ni el error original', async () => {
    stubFetch(() => new Response('<html>boom</html>', { status: ST.SERVER }));
    const e = (await getSalesReport(t()).catch((x: unknown) => x)) as ApiError;
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe('invalid_response');
    expect(e.message).not.toContain('<html>');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed http://db:5432 pw'))));
    const n = (await getTopProducts(t()).catch((x: unknown) => x)) as ApiError;
    expect(n).toMatchObject({ status: 0, code: 'network' });
    expect(n.message).not.toContain('5432');
  });

  test('ninguna función escribe en la consola, ni con éxito, ni con error, ni con forma inválida', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    stubFetch(() => jsonRes(salesReport()));
    await getSalesReport(t());
    stubFetch(() => errRes(ST.SERVER, 'internal_error'));
    await getTopProducts(t()).catch(() => undefined);
    await getOrdersByStatus(t()).catch(() => undefined);
    stubFetch(() => jsonRes({ nope: true }));
    await getSalesReport(t()).catch(() => undefined);
    expect(spies.flatMap((s) => s.mock.calls)).toEqual([]);
  });
});
