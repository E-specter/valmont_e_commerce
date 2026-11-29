import { afterEach, describe, expect, test, vi } from 'vitest';
import { getInventorySettings, getStock, listStock, recordMovement, updateInventorySettings } from '../../src/lib/api/admin-inventory';
import { ApiError, type Transport } from '../../src/lib/api/http';
import { serverTransport } from '../../src/lib/api/server';
import { API_BASE, CRED, cleanQuery, errRes, jsonRes, recorder, ST, stubFetch, wire } from '../helpers/t144';
import { movement, PRODUCT, stockDetail } from '../helpers/t211';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-211 · lib/api/admin-inventory.ts (inventory SPEC §7, RF06.04, RF06.06): método, ruta, consulta y cuerpo exactos;
// el id codificado; recordMovement nunca envía `venta`; errores del transporte sin envolver.
const ONE = 1;
const SIX = 6;
const PAGE_TWO = 2;
const SIZE = 12;
const THRESHOLD = 4;
const QTY = 3;
const BASE = '/inventory/admin';
const HOSTILE = 'a/../b?x=1#y';
const AUTH_CALLS = 2;
const NINE = 9;
const MANY = 99;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('getStock · GET /inventory/admin/stock/{product_id}', () => {
  test('un GET, sin cuerpo ni consulta, con el id en la ruta', async () => {
    const { transport, seen } = recorder(() => stockDetail());
    await getStock(transport, PRODUCT);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: `${BASE}/stock/${PRODUCT}` });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
  });

  test('el id va codificado: ni ?, ni #, ni ../ ni / sin codificar', async () => {
    const { transport, last } = recorder(() => stockDetail());
    await getStock(transport, HOSTILE);
    expect(last().path).toBe(`${BASE}/stock/${encodeURIComponent(HOSTILE)}`);
    // `..` sin `/` alrededor es inofensivo: lo que cuenta es que `/`, `?` y `#` viajen codificados.
    expect(['?', '#', '/../', '//'].filter((w) => last().path.includes(w))).toEqual([]);
    expect(last().path.slice(`${BASE}/stock/`.length)).not.toContain('/');
  });

  test('devuelve el detalle del servidor sin transformarlo ni recalcularlo', async () => {
    const body = stockDetail({ on_hand: NINE, available: NINE, reserved: 0 });
    await expect(getStock(recorder(() => body).transport, PRODUCT)).resolves.toEqual(body);
  });

  test('sin movimientos (0 elementos) es una respuesta válida', async () => {
    const body = stockDetail({ movements: [] });
    await expect(getStock(recorder(() => body).transport, PRODUCT)).resolves.toEqual(body);
  });
});

describe('recordMovement · POST /inventory/admin/stock/{product_id}/movements', () => {
  test('un POST con exactamente kind, quantity y note', async () => {
    const { transport, seen } = recorder(() => movement());
    await recordMovement(transport, PRODUCT, { kind: 'merma', quantity: QTY, note: 'Humedad en la caja' });
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'POST', path: `${BASE}/stock/${PRODUCT}/movements` });
    expect(wire(seen[0].body)).toEqual({ kind: 'merma', quantity: QTY, note: 'Humedad en la caja' });
    expect(cleanQuery(seen[0].query)).toEqual({});
  });

  test('la nota se recorta (espacios y saltos de línea al borde)', async () => {
    const { transport, last } = recorder(() => movement());
    await recordMovement(transport, PRODUCT, { kind: 'ajuste_inventario', quantity: QTY, note: '  \n recuento físico \t ' });
    expect(wire(last().body)).toEqual({ kind: 'ajuste_inventario', quantity: QTY, note: 'recuento físico' });
  });

  test.each([
    ['sin nota', undefined],
    ['null', null],
    ['vacía', ''],
    ['solo espacios', '   \n\t '],
  ])('nota %s: la clave note no viaja', async (_name, note) => {
    const { transport, last } = recorder(() => movement());
    await recordMovement(transport, PRODUCT, { kind: 'entrada', quantity: QTY, note });
    expect(wire(last().body)).toEqual({ kind: 'entrada', quantity: QTY });
  });

  test.each(['entrada', 'ajuste_inventario', 'merma', 'devolucion'] as const)('kind %s se envía tal cual', async (kind) => {
    const { transport, last } = recorder(() => movement());
    await recordMovement(transport, PRODUCT, { kind, quantity: ONE });
    expect((wire(last().body) as { kind: string }).kind).toBe(kind);
  });

  test('cantidad 0 es válida para el ajuste de inventario (cantidad contada)', async () => {
    const { transport, last } = recorder(() => movement());
    await recordMovement(transport, PRODUCT, { kind: 'ajuste_inventario', quantity: 0, note: 'Sin existencias' });
    expect(wire(last().body)).toEqual({ kind: 'ajuste_inventario', quantity: 0, note: 'Sin existencias' });
  });

  test('nunca envía `venta`: ni a la red ni en el cuerpo (solo la registra el sistema)', async () => {
    const { transport, seen } = recorder(() => movement());
    await recordMovement(transport, PRODUCT, { kind: 'venta', quantity: ONE, note: 'x' } as never).catch(() => null);
    expect(seen.filter((r) => (wire(r.body) as { kind?: string } | undefined)?.kind === 'venta')).toEqual([]);
  });

  test('lista cerrada: user_id, actor_id, order_id, id y claves ajenas no viajan', async () => {
    const { transport, last } = recorder(() => movement());
    const hostile = { kind: 'entrada', quantity: ONE, note: 'ok', user_id: 'u', actor_id: 'a', order_id: 'o', id: ONE, on_hand: MANY, evil: true } as never;
    await recordMovement(transport, PRODUCT, hostile);
    expect(Object.keys(wire(last().body) as object).sort()).toEqual(['kind', 'note', 'quantity']);
  });

  test('el id va codificado en la ruta', async () => {
    const { transport, last } = recorder(() => movement());
    await recordMovement(transport, HOSTILE, { kind: 'entrada', quantity: ONE });
    expect(last().path).toBe(`${BASE}/stock/${encodeURIComponent(HOSTILE)}/movements`);
  });

  test('devuelve el movimiento del servidor tal cual', async () => {
    const body = movement({ kind: 'merma', quantity_delta: -QTY });
    await expect(recordMovement(recorder(() => body).transport, PRODUCT, { kind: 'merma', quantity: QTY, note: 'n' })).resolves.toEqual(body);
  });
});

describe('getInventorySettings y updateInventorySettings · /inventory/admin/settings', () => {
  test('GET sin cuerpo ni consulta', async () => {
    const { transport, last } = recorder(() => ({ low_stock_threshold: THRESHOLD }));
    await expect(getInventorySettings(transport)).resolves.toEqual({ low_stock_threshold: THRESHOLD });
    expect(last()).toMatchObject({ method: 'GET', path: `${BASE}/settings` });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('PATCH con exactamente {low_stock_threshold}', async () => {
    const { transport, seen } = recorder(() => ({ low_stock_threshold: THRESHOLD }));
    await expect(updateInventorySettings(transport, THRESHOLD)).resolves.toEqual({ low_stock_threshold: THRESHOLD });
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'PATCH', path: `${BASE}/settings` });
    expect(wire(seen[0].body)).toEqual({ low_stock_threshold: THRESHOLD });
    expect(cleanQuery(seen[0].query)).toEqual({});
  });
});

describe('listStock (ampliada): lista cerrada q, status, page y page_size', () => {
  test('GET con los cuatro parámetros y nada más', async () => {
    const { transport, last } = recorder(() => ({ items: [], total: 0, page: PAGE_TWO, page_size: SIZE }));
    await listStock(transport, { q: 'aurora', status: 'on_request', page: PAGE_TWO, page_size: SIZE, user_id: 'u', sort: 'x' } as never);
    expect(last()).toMatchObject({ method: 'GET', path: `${BASE}/stock` });
    expect(cleanQuery(last().query)).toEqual({ q: 'aurora', status: 'on_request', page: PAGE_TWO, page_size: SIZE });
  });
});

describe('transporte real del servidor (D-050): URL final, Bearer y errores', () => {
  const t = (): Transport => serverTransport({ accessToken: CRED });
  const settingsBody = { low_stock_threshold: THRESHOLD };
  const route = (c: { url: string; method: string }) => {
    if (c.url.includes('/settings')) return jsonRes(settingsBody);
    if (c.url.includes('/movements')) return jsonRes(movement());
    if (c.url.includes(`/stock/${PRODUCT}`)) return jsonRes(stockDetail());
    return jsonRes({ items: [], total: 0, page: 1, page_size: SIZE });
  };

  test('método y URL exactos de las seis llamadas', async () => {
    const calls = stubFetch(route);
    await listStock(t(), { status: 'low_stock', q: 'au & ro', page: PAGE_TWO, page_size: SIZE });
    await getStock(t(), PRODUCT);
    await recordMovement(t(), PRODUCT, { kind: 'entrada', quantity: QTY });
    await getInventorySettings(t());
    await updateInventorySettings(t(), THRESHOLD);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', `${API_BASE}/inventory/admin/stock?page=2&page_size=12&q=au%20%26%20ro&status=low_stock`],
      ['GET', `${API_BASE}/inventory/admin/stock/${PRODUCT}`],
      ['POST', `${API_BASE}/inventory/admin/stock/${PRODUCT}/movements`],
      ['GET', `${API_BASE}/inventory/admin/settings`],
      ['PATCH', `${API_BASE}/inventory/admin/settings`],
    ]);
  });

  test('cuerpo JSON de las mutaciones', async () => {
    const calls = stubFetch(route);
    await recordMovement(t(), PRODUCT, { kind: 'merma', quantity: QTY, note: ' daño ' });
    await updateInventorySettings(t(), THRESHOLD);
    expect(JSON.parse(String(calls[0].body))).toEqual({ kind: 'merma', quantity: QTY, note: 'daño' });
    expect(JSON.parse(String(calls[ONE].body))).toEqual({ low_stock_threshold: THRESHOLD });
    expect(calls[0].headers.get('content-type')).toContain('application/json');
  });

  test('id hostil: la URL final conserva la ruta y no crea consulta ni fragmento', async () => {
    const calls = stubFetch(route);
    await getStock(t(), HOSTILE).catch(() => null);
    const u = new URL(calls[0].url);
    expect(u.pathname).toBe(`/api/v1/inventory/admin/stock/${encodeURIComponent(HOSTILE)}`);
    expect(u.search).toBe('');
    expect(u.hash).toBe('');
  });

  test('Bearer de la sesión en todas; sin sesión no hay cabecera; el token nunca va en la URL ni en el cuerpo', async () => {
    const calls = stubFetch(route);
    await getStock(t(), PRODUCT);
    await updateInventorySettings(t(), THRESHOLD);
    await getInventorySettings(serverTransport());
    await getInventorySettings(serverTransport({ accessToken: null }));
    expect(calls.slice(0, AUTH_CALLS).map((c) => c.headers.get('authorization'))).toEqual([`Bearer ${CRED}`, `Bearer ${CRED}`]);
    expect(calls.slice(AUTH_CALLS).map((c) => c.headers.get('authorization'))).toEqual([null, null]);
    calls.forEach((c) => {
      expect(c.url).not.toContain(CRED);
      expect(String(c.body ?? '')).not.toContain(CRED);
    });
  });

  type Op = [string, () => Promise<unknown>];
  const ops: Op[] = [
    ['listStock', () => listStock(t())],
    ['getStock', () => getStock(t(), PRODUCT)],
    ['recordMovement', () => recordMovement(t(), PRODUCT, { kind: 'entrada', quantity: ONE })],
    ['getInventorySettings', () => getInventorySettings(t())],
    ['updateInventorySettings', () => updateInventorySettings(t(), THRESHOLD)],
  ];
  const statuses: [number, string][] = [
    [ST.UNAUTHORIZED, 'unauthenticated'],
    [ST.FORBIDDEN, 'forbidden'],
    [ST.NOT_FOUND, 'not_found'],
    [ST.CONFLICT, 'stock_reserved'],
    [ST.INVALID, 'validation_error'],
    [ST.UNAVAILABLE, 'service_unavailable'],
  ];

  describe.each(ops)('errores de %s', (_name, run) => {
    test.each(statuses)('HTTP %i → ApiError con status y code del cuerpo', async (status, code) => {
      stubFetch(() => errRes(status, code));
      const err = await run().catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect(err).toMatchObject({ status, code });
    });
  });

  test('409 conserva details.on_hand y details.reserved; 422 conserva details (loc, type)', async () => {
    const conflict = { on_hand: SIX, reserved: QTY };
    stubFetch(() => errRes(ST.CONFLICT, 'insufficient_stock', conflict));
    await expect(recordMovement(t(), PRODUCT, { kind: 'merma', quantity: SIX, note: 'n' })).rejects.toMatchObject({
      status: ST.CONFLICT,
      code: 'insufficient_stock',
      details: conflict,
    });
    const details = [{ loc: ['body', 'quantity'], type: 'greater_than_equal', msg: 'MSG-DEL-BACKEND-QX' }];
    stubFetch(() => errRes(ST.INVALID, 'validation_error', details));
    await expect(recordMovement(t(), PRODUCT, { kind: 'entrada', quantity: 0 })).rejects.toMatchObject({ status: ST.INVALID, details });
  });

  test('un 500 con traza en texto → ApiError invalid_response sin la traza', async () => {
    const trace = 'Traceback (most recent call last):\n  File "/app/valmont/main.py", line 9\nSECRET=hunter2';
    stubFetch(() => new Response(trace, { status: ST.SERVER, headers: { 'content-type': 'text/plain' } }));
    const err = (await getStock(t(), PRODUCT).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('invalid_response');
    expect(['Traceback', 'valmont', 'hunter2', 'main.py'].filter((w) => `${err.message} ${JSON.stringify(err.details)}`.includes(w))).toEqual([]);
  });
});
