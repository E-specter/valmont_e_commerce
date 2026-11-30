import { afterEach, describe, expect, test, vi } from 'vitest';
import { getCustomer, listCustomers } from '../../src/lib/api/admin-customers';
import { ApiError, type Transport } from '../../src/lib/api/http';
import { serverTransport } from '../../src/lib/api/server';
import * as util from '../../src/lib/admin/customers';
import {
  CUSTOMER_ROLES, CUSTOMER_ROLE_FILTER_LABEL, CUSTOMER_ROLE_LABEL, MSG_CUS_Q_INVALID, customerBackQuery, customerEmail, customerFieldErrors,
  customerName, customerQueryString, marketingLabel, parseCustomerQuery, privacyLabel, rolePill,
} from '../../src/lib/admin/customers';
import { API_BASE, CRED, cleanQuery, errRes, jsonRes, recorder, ST, stubFetch, wire } from '../helpers/t144';
import { customerDetail, customerRow, pageOf } from '../helpers/t226';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226a · lib/api/admin-customers.ts y lib/admin/customers.ts (identity SPEC §15.6, RF13.04, D-069): método, ruta y consulta exactos;
// lista cerrada de claves; id codificado; errores del transporte sin envolver; utilidades puras con tablas de bordes.
const ONE = 1;
const TWO = 2;
const FIVE = 5;
const THREE = 3;
const TWELVE = 12;
const TOTAL = 99;
const PAGE_SIZE = 20;
const MAX_Q = 100;
const OVER_Q = 101;
const MAX_PAGE = 1000;
const OVER_PAGE = 1001;
const BASE = '/identity/admin/customers';
const USER = '3f1c9a2e-5b7d-4c1e-9a10-0123456789ab';
const HOSTILE_ID = 'a/../b?x=1#y';
const MARK = 'MSG-DEL-BACKEND-QX';
const q = (s: string): URLSearchParams => new URLSearchParams(s);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('listCustomers · GET /identity/admin/customers', () => {
  test('un GET sin cuerpo, con q, role, page y page_size', async () => {
    const { transport, seen } = recorder(() => pageOf([customerRow()]));
    await listCustomers(transport, { q: 'ana', role: 'admin', page: TWO, page_size: PAGE_SIZE });
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: BASE });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({ q: 'ana', role: 'admin', page: TWO, page_size: PAGE_SIZE });
  });

  test('sin consulta no viaja ningún parámetro', async () => {
    const { transport, last } = recorder(() => pageOf([]));
    await listCustomers(transport);
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('lista cerrada: user_id, email, birth_date, actor_id, sort y claves ajenas no viajan', async () => {
    const { transport, last } = recorder(() => pageOf([]));
    const hostile = { q: 'a', role: 'customer', page: ONE, page_size: PAGE_SIZE, user_id: USER, email: 'x@y.test', birth_date: '1990-05-17', actor_id: USER, sort: 'name', evil: true };
    await listCustomers(transport, hostile as never);
    expect(Object.keys(cleanQuery(last().query)).sort()).toEqual(['page', 'page_size', 'q', 'role']);
  });

  test('devuelve la página del servidor tal cual (order_count incluido), sin recalcular', async () => {
    const body = pageOf([customerRow({ order_count: 0 }), customerRow({ order_count: TWELVE })], undefined, { total: TOTAL });
    await expect(listCustomers(recorder(() => body).transport)).resolves.toEqual(body);
  });
});

describe('getCustomer · GET /identity/admin/customers/{user_id}', () => {
  test('un GET sin cuerpo ni consulta, con el id en la ruta', async () => {
    const { transport, seen } = recorder(() => customerDetail());
    await expect(getCustomer(transport, USER)).resolves.toEqual(customerDetail());
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: `${BASE}/${USER}` });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
  });

  test('el id va codificado: ni ?, ni #, ni / sin codificar', async () => {
    const { transport, last } = recorder(() => customerDetail());
    await getCustomer(transport, HOSTILE_ID);
    expect(last().path).toBe(`${BASE}/${encodeURIComponent(HOSTILE_ID)}`);
    expect(last().path.slice(`${BASE}/`.length)).not.toContain('/');
    expect(['?', '#'].filter((w) => last().path.includes(w))).toEqual([]);
  });

  test('no pide ni devuelve preferences: el detalle es el del contrato', async () => {
    const { transport } = recorder(() => customerDetail());
    const got = (await getCustomer(transport, USER)) as unknown as Record<string, unknown>;
    expect('preferences' in got).toBe(false);
  });
});

describe('transporte real del servidor (D-050): URL final, Bearer y errores', () => {
  const t = (): Transport => serverTransport({ accessToken: CRED });

  test('método y URL exactos de las dos llamadas (consulta ordenada y codificada)', async () => {
    const calls = stubFetch((c) => jsonRes(c.url.includes(`/customers/${USER}`) ? customerDetail() : pageOf([])));
    await listCustomers(t(), { q: 'josé & ana', role: 'customer', page: TWO, page_size: PAGE_SIZE });
    await getCustomer(t(), USER);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', `${API_BASE}${BASE}?page=2&page_size=20&q=jos%C3%A9%20%26%20ana&role=customer`],
      ['GET', `${API_BASE}${BASE}/${USER}`],
    ]);
  });

  test('Bearer solo con sesión; el token nunca va en la URL ni en el cuerpo; ninguna petición lleva cuerpo', async () => {
    const calls = stubFetch(() => jsonRes(pageOf([])));
    await listCustomers(t());
    await listCustomers(serverTransport({ accessToken: null }));
    expect(calls.map((c) => c.headers.get('authorization'))).toEqual([`Bearer ${CRED}`, null]);
    calls.forEach((c) => {
      expect(c.url).not.toContain(CRED);
      expect(c.body ?? undefined).toBeUndefined();
    });
  });

  test('id hostil: la URL final conserva la ruta y no crea consulta ni fragmento', async () => {
    const calls = stubFetch(() => jsonRes(customerDetail()));
    await getCustomer(t(), HOSTILE_ID);
    const u = new URL(calls[0].url);
    expect(u.pathname).toBe(`/api/v1${BASE}/${encodeURIComponent(HOSTILE_ID)}`);
    expect([u.search, u.hash]).toEqual(['', '']);
  });

  const ops: [string, () => Promise<unknown>][] = [
    ['listCustomers', () => listCustomers(t())],
    ['getCustomer', () => getCustomer(t(), USER)],
  ];
  const statuses: [number, string][] = [
    [ST.UNAUTHORIZED, 'unauthenticated'],
    [ST.FORBIDDEN, 'forbidden'],
    [ST.NOT_FOUND, 'not_found'],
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

  test('422 conserva details (loc, type); un 500 con traza en texto → invalid_response sin la traza', async () => {
    const details = [{ loc: ['query', 'q'], type: 'value_error', msg: MARK }];
    stubFetch(() => errRes(ST.INVALID, 'validation_error', details));
    await expect(listCustomers(t(), { q: 'x' })).rejects.toMatchObject({ status: ST.INVALID, details });
    const trace = 'Traceback (most recent call last):\n  File "/app/valmont/main.py", line 9\nSECRET=hunter2';
    stubFetch(() => new Response(trace, { status: ST.SERVER, headers: { 'content-type': 'text/plain' } }));
    const err = (await getCustomer(t(), USER).catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('invalid_response');
    expect(['Traceback', 'hunter2', 'main.py'].filter((w) => `${err.message} ${JSON.stringify(err.details)}`.includes(w))).toEqual([]);
  });

  test('sin red → ApiError network, sin lanzar otra cosa', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    await expect(listCustomers(t())).rejects.toMatchObject({ status: 0, code: 'network' });
  });
});

describe('parseCustomerQuery · lista blanca', () => {
  test('sin parámetros: solo page_size fijo en 20 y nada descartado', () => {
    expect(parseCustomerQuery(q(''))).toEqual({ query: { page_size: PAGE_SIZE }, invalid: [] });
  });

  test('valores válidos viajan; q se recorta', () => {
    const { query, invalid } = parseCustomerQuery(q('q=%20Ana%20&role=admin&page=3'));
    expect(query).toEqual({ q: 'Ana', role: 'admin', page: THREE, page_size: PAGE_SIZE });
    expect(invalid).toEqual([]);
  });

  test.each(['customer', 'admin'])('role=%s es válido', (role) => {
    expect(parseCustomerQuery(q(`role=${role}`)).query.role).toBe(role);
  });

  test.each(['otro', 'ADMIN', 'Customer', '', ' admin', 'admin,customer', '<script>', 'null'])('role=%j se descarta y se nombra en invalid', (role) => {
    const { query, invalid } = parseCustomerQuery(new URLSearchParams({ role }));
    expect(query.role).toBeUndefined();
    expect(invalid).toContain('role');
  });

  test.each(['0', '-1', '1.5', '1e3', '1001', '99999', 'abc', '', '١٢', '+3', '0x10'])('page=%j se descarta y se nombra en invalid', (page) => {
    const { query, invalid } = parseCustomerQuery(new URLSearchParams({ page }));
    expect(query.page).toBeUndefined();
    expect(invalid).toContain('page');
  });

  test.each([[ONE], [FIVE], [MAX_PAGE]])('page=%i es válida', (n) => {
    expect(parseCustomerQuery(q(`page=${n}`)).query.page).toBe(n);
  });

  test('q de 101 caracteres se recorta a 100; en blanco equivale a ausente', () => {
    expect(parseCustomerQuery(q(`q=${'a'.repeat(OVER_Q)}`)).query.q).toBe('a'.repeat(MAX_Q));
    expect(parseCustomerQuery(q('q=%20%20%20')).query.q).toBeUndefined();
    expect(parseCustomerQuery(q('q=')).query.q).toBeUndefined();
  });

  test.each(['user_id', 'email', 'birth_date', 'actor_id', 'phone', 'sort', 'page_size', '__proto__', 'constructor'])('la clave ajena %s nunca llega a la consulta', (key) => {
    const { query } = parseCustomerQuery(q(`${key}=x&q=ana&page_size=50`));
    expect(Object.keys(query).sort()).toEqual(['page_size', 'q']);
    expect(query.page_size).toBe(PAGE_SIZE);
  });

  test('page_size de la URL (50 o 1) no cambia el 20 fijo', () => {
    expect(parseCustomerQuery(q('page_size=50')).query.page_size).toBe(PAGE_SIZE);
    expect(parseCustomerQuery(q('page_size=1')).query.page_size).toBe(PAGE_SIZE);
  });

  test('OVER_PAGE y MAX_PAGE son el borde 1000/1001', () => {
    expect(parseCustomerQuery(q(`page=${MAX_PAGE}`)).invalid).toEqual([]);
    expect(parseCustomerQuery(q(`page=${OVER_PAGE}`)).invalid).toEqual(['page']);
  });
});

describe('customerQueryString y customerBackQuery', () => {
  test('orden estable page, q, role; omite page=1 y vacíos; page_size nunca viaja', () => {
    expect(customerQueryString({ role: 'admin', q: 'ana', page: TWO, page_size: PAGE_SIZE })).toBe('page=2&q=ana&role=admin');
    expect(customerQueryString({ page: ONE, q: 'ana' })).toBe('q=ana');
    expect(customerQueryString({ page_size: PAGE_SIZE })).toBe('');
    expect(customerQueryString({})).toBe('');
  });

  test('codifica q (acentos, &, #) y se puede volver a leer', () => {
    const s = customerQueryString({ q: 'José & Ana #1' });
    expect(s).toBe(`q=${new URLSearchParams({ q: 'José & Ana #1' }).toString().slice(TWO)}`);
    expect(parseCustomerQuery(q(s)).query.q).toBe('José & Ana #1');
  });

  test('customerBackQuery NUNCA incluye q (PV-3); conserva rol y página', () => {
    expect(customerBackQuery({ q: 'ana', role: 'admin', page: TWO, page_size: PAGE_SIZE })).toBe('page=2&role=admin');
    expect(customerBackQuery({ q: 'ana' })).toBe('');
    expect(customerBackQuery({ q: 'ana@cliente.test', page: FIVE })).not.toContain('ana');
  });
});

describe('customerFieldErrors · 422 por loc, nunca msg', () => {
  const err = (details: unknown): ApiError => new ApiError(ST.INVALID, 'validation_error', MARK, details);

  test.each(['value_error', 'string_too_long', 'string_pattern_mismatch', 'anything'])('loc ["query","q"] con type %s → MSG_CUS_Q_INVALID', (type) => {
    expect(customerFieldErrors(err([{ loc: ['query', 'q'], type, msg: MARK }]))).toEqual({ q: MSG_CUS_Q_INVALID });
  });

  test('MSG_CUS_Q_INVALID es un texto en español y no es el msg del servidor', () => {
    expect(typeof MSG_CUS_Q_INVALID).toBe('string');
    expect(MSG_CUS_Q_INVALID.length).toBeGreaterThan(0);
    expect(MSG_CUS_Q_INVALID).not.toContain(MARK);
  });

  test.each([
    ['otro campo', [{ loc: ['query', 'role'], type: 'literal_error', msg: MARK }]],
    ['sin loc', [{ type: 'x', msg: MARK }]],
    ['details nulo', null],
    ['details no es lista', { loc: ['query', 'q'] }],
    ['elemento nulo', [null]],
  ])('%s → {} sin lanzar', (_name, details) => {
    expect(customerFieldErrors(err(details))).toEqual({});
  });

  test('nunca expone el msg del servidor', () => {
    const out = customerFieldErrors(err([{ loc: ['query', 'q'], type: 'value_error', msg: MARK }]));
    expect(JSON.stringify(out)).not.toContain(MARK);
  });
});

describe('textos y etiquetas', () => {
  test('roles: CUSTOMER_ROLES, etiquetas singular y de filtro', () => {
    expect([...CUSTOMER_ROLES]).toEqual(['customer', 'admin']);
    expect(CUSTOMER_ROLE_LABEL).toMatchObject({ customer: 'Cliente', admin: 'Administrador' });
    expect(CUSTOMER_ROLE_FILTER_LABEL).toMatchObject({ customer: 'Clientes', admin: 'Administradores' });
  });

  test('rolePill: Cliente neutral, Administrador transit (con texto: no solo color)', () => {
    expect(rolePill('customer')).toEqual({ label: 'Cliente', tone: 'neutral' });
    expect(rolePill('admin')).toEqual({ label: 'Administrador', tone: 'transit' });
  });

  test.each([
    [{ full_name: 'Lucía Quispe' }, 'Lucía Quispe'],
    [{ full_name: null }, 'Sin nombre'],
    [{ full_name: '' }, 'Sin nombre'],
  ])('customerName(%j) → %s', (c, expected) => {
    expect(customerName(c as never)).toBe(expected);
  });

  test.each([
    [{ email: 'a@cliente.test' }, 'a@cliente.test'],
    [{ email: null }, 'Sin correo'],
    [{ email: '' }, 'Sin correo'],
  ])('customerEmail(%j) → %s', (c, expected) => {
    expect(customerEmail(c as never)).toBe(expected);
  });

  test('privacyLabel: versión y fecha en hora de Lima; sin datos «No registrada»', () => {
    expect(privacyLabel('2026-11', '2026-10-26T20:00:00Z')).toBe('Versión 2026-11, aceptada el 26/10/2026 15:00');
    expect(privacyLabel(null, null)).toBe('No registrada');
  });

  test('privacyLabel con un solo dato: no lanza y devuelve un texto', () => {
    expect(typeof privacyLabel('2026-11', null)).toBe('string');
    expect(typeof privacyLabel(null, '2026-10-26T20:00:00Z')).toBe('string');
  });

  test('privacyLabel usa Lima (UTC-5), no UTC: 03:30Z del 10/03 es el 09/03 22:30', () => {
    expect(privacyLabel('2026-11', '2026-03-10T03:30:00Z')).toBe('Versión 2026-11, aceptada el 09/03/2026 22:30');
  });

  test('marketingLabel', () => {
    expect(marketingLabel(true)).toBe('Acepta comunicaciones');
    expect(marketingLabel(false)).toBe('No acepta comunicaciones');
  });

  test('los MSG_CUS_* viven en lib/admin/customers.ts y son textos', () => {
    const own = Object.entries(util).filter(([k]) => k.startsWith('MSG_CUS_'));
    expect(own.length).toBeGreaterThanOrEqual(1);
    own.forEach(([k, v]) => expect(typeof v, k).toBe('string'));
  });
});

describe('forma de lo que viaja', () => {
  test('wire() del cliente: ninguna función envía cuerpo', () => {
    const { transport, seen } = recorder(() => ({}));
    void listCustomers(transport, { q: 'a' });
    void getCustomer(transport, USER);
    expect(seen.map((r) => wire(r.body))).toEqual([undefined, undefined]);
  });
});
