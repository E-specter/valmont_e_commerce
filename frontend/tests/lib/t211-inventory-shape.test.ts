import { afterEach, describe, expect, test, vi } from 'vitest';
import { getInventorySettings, getStock, recordMovement, updateInventorySettings } from '../../src/lib/api/admin-inventory';
import { ApiError, type Transport } from '../../src/lib/api/http';
import { serverTransport } from '../../src/lib/api/server';
import { CRED, jsonRes, recorder, stubFetch } from '../helpers/t144';
import { movement, PRODUCT, stockDetail } from '../helpers/t211';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-211 · forma de la respuesta (OpenAPI de inventory/admin; pedido del Leader en el encargo de QA, no es un criterio
// literal de §T-211: los clientes admin-orders/admin-catalog de T-144 no la validan). Toda forma inesperada en un 2xx →
// ApiError(0, 'invalid_response'), como admin-reports, cart y orders. Si el Leader decide que estos clientes son
// transparentes, este archivo se elimina entero.
const ONE = 1;
const THRESHOLD = 4;
const FRACTION = 1.5;
const HALF = 0.5;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('forma de la respuesta: lo inesperado es ApiError(0, invalid_response)', () => {
  const expectInvalid = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (x: unknown) => x,
    );
    expect(e, 'debía rechazar').toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 0, code: 'invalid_response' });
  };
  const all = <T>(values: readonly T[], make: (v: T) => Promise<unknown>) => Promise.all(values.map((v) => expectInvalid(make(v))));

  const detail = (body: unknown) => getStock(recorder(() => body).transport, PRODUCT);
  const record = (body: unknown) => recordMovement(recorder(() => body).transport, PRODUCT, { kind: 'entrada', quantity: ONE });
  const settings = (body: unknown) => getInventorySettings(recorder(() => body).transport);
  const patch = (body: unknown) => updateInventorySettings(recorder(() => body).transport, THRESHOLD);

  const NOT_OBJECTS: unknown[] = [null, undefined, 'ok', ONE, [], true];
  const DETAIL_BAD: [string, unknown][] = [
    ['sin movements', (() => { const { movements: _m, ...rest } = stockDetail(); return rest; })()],
    ['movements no es un arreglo', stockDetail({ movements: {} })],
    ['movements es null', stockDetail({ movements: null })],
    ['un movimiento es null', stockDetail({ movements: [null] })],
    ['un movimiento sin kind', stockDetail({ movements: [{ ...movement(), kind: undefined }] })],
    ['un movimiento con kind desconocido', stockDetail({ movements: [movement({ kind: 'regalo' })] })],
    ['quantity_delta decimal', stockDetail({ movements: [movement({ quantity_delta: FRACTION })] })],
    ['quantity_delta texto', stockDetail({ movements: [movement({ quantity_delta: '4' })] })],
    ['on_hand_after texto', stockDetail({ movements: [movement({ on_hand_after: '5' })] })],
    ['note numérica', stockDetail({ movements: [movement({ note: ONE })] })],
    ['created_at ausente', stockDetail({ movements: [{ ...movement(), created_at: undefined }] })],
    ['on_hand texto', stockDetail({ on_hand: '5' })],
    ['reserved decimal', stockDetail({ reserved: HALF })],
    ['available ausente', stockDetail({ available: undefined })],
    ['status desconocido', stockDetail({ status: 'abundante' })],
    ['product_status desconocido', stockDetail({ product_status: 'archived' })],
    ['sku numérico', stockDetail({ sku: ONE })],
  ];

  test.each(NOT_OBJECTS.map((v) => [String(JSON.stringify(v)), v] as [string, unknown]))('getStock rechaza %s', (_n, v) => expectInvalid(detail(v)));
  test.each(DETAIL_BAD)('getStock rechaza: %s', (_n, v) => expectInvalid(detail(v)));

  test.each(NOT_OBJECTS.map((v) => [String(JSON.stringify(v)), v] as [string, unknown]))('recordMovement rechaza %s', (_n, v) => expectInvalid(record(v)));
  test('recordMovement rechaza un movimiento con campos de otro tipo', () =>
    all([movement({ kind: 'otro' }), movement({ quantity_delta: '1' }), movement({ on_hand_after: null }), { ...movement(), id: undefined }, movement({ actor_id: ONE })], record));

  test.each(NOT_OBJECTS.map((v) => [String(JSON.stringify(v)), v] as [string, unknown]))('getInventorySettings rechaza %s', (_n, v) => expectInvalid(settings(v)));
  test('settings: sin umbral, umbral texto o decimal se rechazan (GET y PATCH)', async () => {
    const bodies = [{}, { low_stock_threshold: '2' }, { low_stock_threshold: FRACTION }, { low_stock_threshold: null }];
    await Promise.all(bodies.flatMap((b) => [expectInvalid(settings(b)), expectInvalid(patch(b))]));
  });

  test('un detalle válido con actor y pedido nulos y con venta no se rechaza', async () => {
    await expect(detail(stockDetail())).resolves.toBeDefined();
  });
});


describe('con el transporte real', () => {
  const t = (): Transport => serverTransport({ accessToken: CRED });
  test('un 200 con forma inesperada llega como invalid_response, no como datos', async () => {
    stubFetch(() => jsonRes({ movements: 'no' }));
    await expect(getStock(t(), PRODUCT)).rejects.toMatchObject({ status: 0, code: 'invalid_response' });
  });
});
