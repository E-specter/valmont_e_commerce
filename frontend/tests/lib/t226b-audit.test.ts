import { afterEach, describe, expect, test, vi } from 'vitest';
import { getAuditEntry, getAuditFilters, listAuditLog } from '../../src/lib/api/admin-audit';
import { ApiError, type Transport } from '../../src/lib/api/http';
import { serverTransport } from '../../src/lib/api/server';
import * as util from '../../src/lib/admin/audit';
import {
  actionLabel, actionOption, actorView, auditBackQuery, auditFieldErrors, auditQueryString, cellText, changeRows, entityHref, entityLabel,
  parseAuditQuery, parseEntryId, roleLabel,
} from '../../src/lib/admin/audit';
import { API_BASE, CRED, cleanQuery, errRes, jsonRes, recorder, ST, stubFetch } from '../helpers/t144';
import { auditDetail, auditRow, pageOf } from '../helpers/t226';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226b · lib/api/admin-audit.ts y lib/admin/audit.ts (audit SPEC §13.3 y §13.6, VIEWS §12.10, RF14.01, D-069, P-AUDIT-3 y P-AUDIT-5):
// rutas y consultas exactas, lista cerrada, id codificado, errores; utilidades puras con tablas de bordes.
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const PAGE_SIZE = 20;
const MAX_PAGE = 1000;
const OVER_PAGE = 1001;
const MAX_ACTION = 80;
const MAX_ENTITY_TYPE = 60;
const MAX_ENTITY_ID = 120;
const MAX_ACTOR_Q = 100;
const SHORT = 8;
const MAX_PAGE_SIZE = 50;
const EXTRA = 10;
const ACTION_COUNT = 15;
const ENTITY_COUNT = 6;
const MAX_BIGINT = '9223372036854775807';
const OVER_BIGINT = '9223372036854775808';
const LOG = '/audit/log';
const FILTERS = '/audit/filters';
const ENTRY = '9041';
const MARK = 'MSG-DEL-BACKEND-QX';
const UUID = '3f1c9a2e-5b7d-4c1e-9a10-0123456789ab';
const UUID_UPPER = '3F1C9A2E-5B7D-4C1E-9A10-0123456789AB';
const HOSTILE_ID = 'a/../b?x=1#y';
const sp = (s: string): URLSearchParams => new URLSearchParams(s);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('listAuditLog · GET /audit/log', () => {
  test('un GET sin cuerpo con los nueve parámetros del contrato y nada más', async () => {
    const { transport, seen } = recorder(() => pageOf([auditRow()]));
    const all = {
      occurred_from: '2026-11-01', occurred_to: '2026-11-27', action: 'orders.status_changed', entity_type: 'order', entity_id: UUID, actor_id: UUID,
      actor_q: 'laura', page: TWO, page_size: PAGE_SIZE,
    };
    await listAuditLog(transport, all);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: LOG });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual(all);
  });

  test('sin consulta no viaja ningún parámetro', async () => {
    const { transport, last } = recorder(() => pageOf([]));
    await listAuditLog(transport);
    expect(cleanQuery(last().query)).toEqual({});
  });

  test('lista cerrada: user_id, email, before, after, sort y claves ajenas no viajan', async () => {
    const { transport, last } = recorder(() => pageOf([]));
    await listAuditLog(transport, { action: 'a.b', user_id: UUID, email: 'x@y.test', before: '1', after: '2', sort: 'id', evil: true } as never);
    expect(Object.keys(cleanQuery(last().query))).toEqual(['action']);
  });

  test('devuelve la página del servidor tal cual, sin before ni after', async () => {
    const body = pageOf([auditRow({ actor: null })]);
    const got = await listAuditLog(recorder(() => body).transport);
    expect(got).toEqual(body);
    expect(JSON.stringify(got)).not.toContain('before');
  });
});

describe('getAuditEntry · GET /audit/log/{entry_id}', () => {
  test('un GET sin cuerpo ni consulta, con el id en la ruta', async () => {
    const { transport, seen } = recorder(() => auditDetail());
    await expect(getAuditEntry(transport, ENTRY)).resolves.toEqual(auditDetail());
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: `${LOG}/${ENTRY}` });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
  });

  test('el id es texto y se reenvía tal cual: 2^63−1 no pasa por Number', async () => {
    const { transport, last } = recorder(() => auditDetail());
    await getAuditEntry(transport, MAX_BIGINT);
    expect(last().path).toBe(`${LOG}/${MAX_BIGINT}`);
  });

  test('el id va codificado: ni ?, ni #, ni / sin codificar', async () => {
    const { transport, last } = recorder(() => auditDetail());
    await getAuditEntry(transport, HOSTILE_ID);
    expect(last().path).toBe(`${LOG}/${encodeURIComponent(HOSTILE_ID)}`);
    expect(last().path.slice(`${LOG}/`.length)).not.toContain('/');
    expect(['?', '#'].filter((w) => last().path.includes(w))).toEqual([]);
  });

  test('before y after se devuelven sin tocar (anidados, null y vacíos)', async () => {
    const body = auditDetail({ before: null, after: { a: { b: [ONE, null, ''] }, c: null } });
    await expect(getAuditEntry(recorder(() => body).transport, ENTRY)).resolves.toEqual(body);
  });
});

describe('getAuditFilters · GET /audit/filters', () => {
  test('un GET sin consulta ni cuerpo', async () => {
    const body = { actions: ['catalog.price_changed'], entity_types: ['order'] };
    const { transport, seen } = recorder(() => body);
    await expect(getAuditFilters(transport)).resolves.toEqual(body);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'GET', path: FILTERS });
    expect(seen[0].body).toBeUndefined();
    expect(cleanQuery(seen[0].query)).toEqual({});
  });
});

describe('transporte real del servidor (D-050): URL final, Bearer y errores', () => {
  const t = (): Transport => serverTransport({ accessToken: CRED });
  const route = (c: { url: string }) => {
    if (c.url.includes('/audit/filters')) return jsonRes({ actions: [], entity_types: [] });
    if (c.url.includes(`/audit/log/${ENTRY}`)) return jsonRes(auditDetail());
    return jsonRes(pageOf([]));
  };

  test('método y URL exactos de las tres llamadas (consulta alfabética y codificada)', async () => {
    const calls = stubFetch(route);
    await listAuditLog(t(), { actor_q: 'josé', action: 'orders.created', page: TWO, page_size: PAGE_SIZE });
    await getAuditEntry(t(), ENTRY);
    await getAuditFilters(t());
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', `${API_BASE}${LOG}?action=orders.created&actor_q=jos%C3%A9&page=2&page_size=20`],
      ['GET', `${API_BASE}${LOG}/${ENTRY}`],
      ['GET', `${API_BASE}${FILTERS}`],
    ]);
  });

  test('Bearer solo con sesión; ninguna petición lleva cuerpo ni usa otro método que GET', async () => {
    const calls = stubFetch(route);
    await listAuditLog(t());
    await getAuditFilters(serverTransport({ accessToken: null }));
    expect(calls.map((c) => c.headers.get('authorization'))).toEqual([`Bearer ${CRED}`, null]);
    calls.forEach((c) => {
      expect(c.method).toBe('GET');
      expect(c.body ?? undefined).toBeUndefined();
      expect(c.url).not.toContain(CRED);
    });
  });

  const ops: [string, () => Promise<unknown>][] = [
    ['listAuditLog', () => listAuditLog(t())],
    ['getAuditEntry', () => getAuditEntry(t(), ENTRY)],
    ['getAuditFilters', () => getAuditFilters(t())],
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

  test('422 conserva details (loc, type), incluido too_many_matches', async () => {
    const details = [{ loc: ['query', 'actor_q'], type: 'too_many_matches', msg: MARK }];
    stubFetch(() => errRes(ST.INVALID, 'validation_error', details));
    await expect(listAuditLog(t(), { actor_q: 'a' })).rejects.toMatchObject({ status: ST.INVALID, details });
  });
});

describe('parseEntryId · entero positivo hasta 2^63−1, sin ceros a la izquierda', () => {
  test.each([['1', '1'], ['9041', '9041'], [MAX_BIGINT, MAX_BIGINT], ['9007199254740993', '9007199254740993']])('%s → %s', (input, out) => {
    expect(parseEntryId(input)).toBe(out);
  });

  test.each([OVER_BIGINT, '0', '-1', '01', '1.5', 'abc', '', '１２', ' 1', '1 ', '+1', '1e3', '0x10', '१२', '99999999999999999999', '1\n', '../1', '1/2'])(
    '%j → null',
    (input) => {
      expect(parseEntryId(input)).toBeNull();
    },
  );
});

describe('parseAuditQuery · lista blanca', () => {
  test('sin parámetros: solo page_size (≤ 50) y nada descartado', () => {
    const { query, invalid } = parseAuditQuery(sp(''));
    expect(Object.keys(query)).toEqual(['page_size']);
    expect(query.page_size).toBeGreaterThanOrEqual(ONE);
    expect(query.page_size).toBeLessThanOrEqual(MAX_PAGE_SIZE);
    expect(invalid).toEqual([]);
  });

  test('todos los filtros válidos viajan con su nombre exacto', () => {
    const { query, invalid } = parseAuditQuery(
      sp(`occurred_from=2026-11-01&occurred_to=2026-11-27&action=orders.status_changed&entity_type=order&entity_id=${UUID}&actor_id=${UUID}&actor_q=laura&page=3`),
    );
    expect(query).toMatchObject({
      occurred_from: '2026-11-01', occurred_to: '2026-11-27', action: 'orders.status_changed', entity_type: 'order', entity_id: UUID, actor_id: UUID,
      actor_q: 'laura', page: THREE,
    });
    expect(invalid).toEqual([]);
  });

  test.each([
    ['2026-02-30', true], // la forma pasa; el calendario lo juzga el servidor (y se muestra su 422)
    ['2026-11-27', true],
    ['27/11/2026', false],
    ['2026-1-5', false],
    ['20261127', false],
    ['2026-11-27T00:00:00Z', false],
    ['', false],
    ['x', false],
    ['٢٠٢٦-١١-٢٧', false],
    [' 2026-11-27', false],
  ])('occurred_from=%j · pasa la forma: %s', (value, ok) => {
    const { query, invalid } = parseAuditQuery(new URLSearchParams({ occurred_from: value }));
    expect(query.occurred_from).toBe(ok ? value : undefined);
    expect(invalid.includes('occurred_from')).toBe(!ok);
  });

  test('occurred_to usa la misma regla', () => {
    expect(parseAuditQuery(sp('occurred_to=2026-02-30')).query.occurred_to).toBe('2026-02-30');
    const bad = parseAuditQuery(sp('occurred_to=27/11/2026'));
    expect(bad.query.occurred_to).toBeUndefined();
    expect(bad.invalid).toContain('occurred_to');
  });

  test('actor_id: UUID válido (en mayúsculas se normaliza a minúsculas); lo demás se descarta y se nombra', () => {
    expect(parseAuditQuery(sp(`actor_id=${UUID_UPPER}`)).query.actor_id).toBe(UUID);
    ['no-es-uuid', '', `${UUID}x`, `x${UUID}`, UUID.replaceAll('-', ''), '<script>', `${UUID}/../x`].forEach((v) => {
      const { query, invalid } = parseAuditQuery(new URLSearchParams({ actor_id: v }));
      expect(query.actor_id, v).toBeUndefined();
      expect(invalid, v).toContain('actor_id');
    });
  });

  test.each(['0', '-1', '1.5', '1e3', String(OVER_PAGE), 'abc', '', '١٢', '+3'])('page=%j se descarta y se nombra', (page) => {
    const { query, invalid } = parseAuditQuery(new URLSearchParams({ page }));
    expect(query.page).toBeUndefined();
    expect(invalid).toContain('page');
  });

  test('page=1000 es válida', () => {
    expect(parseAuditQuery(sp(`page=${MAX_PAGE}`)).query.page).toBe(MAX_PAGE);
  });

  test('recorta action a 80, entity_type a 60, entity_id a 120 y actor_q a 100', () => {
    const long = (n: number): string => 'a'.repeat(n + EXTRA);
    const { query } = parseAuditQuery(
      new URLSearchParams({ action: long(MAX_ACTION), entity_type: long(MAX_ENTITY_TYPE), entity_id: long(MAX_ENTITY_ID), actor_q: long(MAX_ACTOR_Q) }),
    );
    expect(query.action).toHaveLength(MAX_ACTION);
    expect(query.entity_type).toHaveLength(MAX_ENTITY_TYPE);
    expect(query.entity_id).toHaveLength(MAX_ENTITY_ID);
    expect(query.actor_q).toHaveLength(MAX_ACTOR_Q);
  });

  test('entity_id SE CONSERVA sin entity_type (lo juzga el servidor y se muestra su 422)', () => {
    const { query } = parseAuditQuery(sp(`entity_id=${UUID}`));
    expect(query.entity_id).toBe(UUID);
    expect(query.entity_type).toBeUndefined();
  });

  test('textos en blanco equivalen a ausentes', () => {
    const { query } = parseAuditQuery(sp('action=%20&entity_type=%20&entity_id=%20&actor_q=%20%20'));
    expect(Object.keys(query)).toEqual(['page_size']);
  });

  test.each(['user_id', 'email', 'before', 'after', 'sort', 'order', '__proto__', 'constructor', 'page_size'])('la clave ajena %s nunca llega a la consulta', (key) => {
    const { query } = parseAuditQuery(sp(`${key}=x&action=a.b`));
    expect(Object.keys(query).sort()).toEqual(['action', 'page_size']);
  });
});

describe('auditQueryString y auditBackQuery', () => {
  const full = {
    page: TWO, occurred_to: '2026-11-27', occurred_from: '2026-11-01', entity_type: 'order', entity_id: UUID, actor_q: 'laura', actor_id: UUID, action: 'orders.created',
    page_size: PAGE_SIZE,
  };

  test('orden alfabético: action, actor_id, actor_q, entity_id, entity_type, occurred_from, occurred_to, page', () => {
    const keys = [...new URLSearchParams(auditQueryString(full)).keys()];
    expect(keys).toEqual(['action', 'actor_id', 'actor_q', 'entity_id', 'entity_type', 'occurred_from', 'occurred_to', 'page']);
  });

  test('omite page=1, vacíos y page_size', () => {
    expect(auditQueryString({ page: ONE, action: 'a.b' })).toBe('action=a.b');
    expect(auditQueryString({ page_size: PAGE_SIZE })).toBe('');
    expect(auditQueryString({})).toBe('');
  });

  test('ida y vuelta: parse(queryString(q)) reconstruye lo que viajó', () => {
    const { query } = parseAuditQuery(new URLSearchParams(auditQueryString({ ...full, actor_q: 'José & Ana' })));
    expect(query).toMatchObject({ actor_q: 'José & Ana', action: 'orders.created', page: TWO, actor_id: UUID });
  });

  test('auditBackQuery NUNCA incluye actor_q (PV-3) y conserva el resto', () => {
    const back = new URLSearchParams(auditBackQuery(full));
    expect(back.has('actor_q')).toBe(false);
    expect([...back.keys()]).toEqual(['action', 'actor_id', 'entity_id', 'entity_type', 'occurred_from', 'occurred_to', 'page']);
    expect(auditBackQuery({ actor_q: 'laura@valmont.test' })).toBe('');
  });
});

describe('textos: actionLabel, actionOption, entityLabel, roleLabel', () => {
  const ACTIONS: [string, string][] = [
    ['orders.created', 'Pedido creado'],
    ['orders.status_changed', 'Cambio de estado del pedido'],
    ['payments.attempt_recorded', 'Intento de pago registrado'],
    ['catalog.product_created', 'Producto creado'],
    ['catalog.product_published', 'Producto publicado'],
    ['catalog.product_unpublished', 'Producto despublicado'],
    ['catalog.price_changed', 'Precio cambiado'],
    ['catalog.order_policy_changed', 'Política de pedido cambiada'],
    ['inventory.stock_adjusted', 'Stock ajustado'],
    ['inventory.threshold_changed', 'Umbral de stock bajo cambiado'],
    ['promotions.promotion_created', 'Promoción creada'],
    ['promotions.promotion_updated', 'Promoción modificada'],
    ['promotions.promotion_activated', 'Promoción activada'],
    ['promotions.promotion_deactivated', 'Promoción desactivada'],
    ['identity.customer_viewed', 'Perfil de cliente consultado'],
  ];
  test.each(ACTIONS)('actionLabel(%s) → «%s»', (code, label) => {
    expect(actionLabel(code)).toBe(label);
    expect(util.AUDIT_ACTION_LABEL[code]).toBe(label);
  });

  test.each(ACTIONS)('actionOption(%s) lleva etiqueta y código: «Etiqueta (código)»', (code, label) => {
    expect(actionOption(code)).toBe(`${label} (${code})`);
  });

  test.each(['orders.something_new', 'x', '<b>x</b>', '__proto__', 'constructor', 'toString'])('una acción desconocida (%s) devuelve su propio código, nunca se oculta', (code) => {
    expect(actionLabel(code)).toBe(code);
    expect(actionOption(code)).toContain(code);
  });

  test.each([
    ['order', 'Pedido'],
    ['profile', 'Perfil'],
    ['product', 'Producto'],
    ['promotion', 'Promoción'],
    ['payment_attempt', 'Intento de pago'],
    ['inventory_settings', 'Ajustes de inventario'],
  ])('entityLabel(%s) → «%s»', (type, label) => {
    expect(entityLabel(type)).toBe(label);
  });

  test.each(['widget', '<b>', '__proto__', 'constructor', ''])('un tipo de entidad desconocido (%j) se devuelve tal cual', (type) => {
    expect(entityLabel(type)).toBe(type);
  });

  test.each([
    ['admin', 'Administrador'],
    ['customer', 'Cliente'],
    ['system', 'Sistema'],
    ['otro', 'otro'],
    [null, null],
  ])('roleLabel(%j) → %j', (role, label) => {
    expect(roleLabel(role)).toBe(label);
  });
});

describe('entityHref · solo order, profile, product y promotion con UUID', () => {
  test.each([
    ['order', `/admin/pedidos/${UUID}`],
    ['profile', `/admin/clientes/${UUID}`],
    ['product', `/admin/productos/${UUID}`],
    ['promotion', `/admin/promociones/${UUID}`],
  ])('%s con UUID → %s', (type, href) => {
    expect(entityHref(type, UUID)).toBe(href);
  });

  test.each(['payment_attempt', 'inventory_settings', 'widget', '', '__proto__'])('%j nunca da enlace, ni con UUID', (type) => {
    expect(entityHref(type, UUID)).toBeNull();
  });

  test.each(['abc', '123', '', `${UUID}x`, `${UUID}/../x`, '../x', 'javascript:alert(1)', 'https://evil.example', UUID.replaceAll('-', ''), `${UUID}?x=1`])(
    'un entity_id que no es UUID (%j) no da enlace',
    (id) => {
      ['order', 'profile', 'product', 'promotion'].forEach((type) => expect(entityHref(type, id), `${type} ${id}`).toBeNull());
    },
  );
});

describe('actorView', () => {
  test('null → «Sistema», marcado como sistema', () => {
    expect(actorView(null)).toMatchObject({ primary: 'Sistema', system: true });
  });

  test('con nombre y correo: el nombre arriba y el correo debajo', () => {
    expect(actorView({ id: UUID, name: 'Laura Quispe', email: 'laura@valmont.test' })).toMatchObject({
      primary: 'Laura Quispe', secondary: 'laura@valmont.test', system: false,
    });
  });

  test('solo correo → el correo, sin segunda línea', () => {
    const v = actorView({ id: UUID, name: null, email: 'laura@valmont.test' });
    expect(v.primary).toBe('laura@valmont.test');
    expect(v.secondary ?? null).toBeNull();
    expect(v.system).toBe(false);
  });

  test('solo nombre → el nombre', () => {
    expect(actorView({ id: UUID, name: 'Laura Quispe', email: null }).primary).toBe('Laura Quispe');
  });

  test('sin nombre ni correo → «Cuenta no disponible» con el id abreviado (8 caracteres), no «Sistema»', () => {
    const v = actorView({ id: UUID, name: null, email: null });
    expect(v).toMatchObject({ primary: 'Cuenta no disponible', secondary: UUID.slice(0, SHORT), system: false });
  });

  test('cadenas vacías cuentan como ausentes', () => {
    expect(actorView({ id: UUID, name: '', email: '' }).primary).toBe('Cuenta no disponible');
  });
});

describe('changeRows · unión de claves, orden alfabético y siete tipos de celda', () => {
  const rowOf = (before: Record<string, unknown> | null, after: Record<string, unknown> | null, field: string) => {
    const row = changeRows(before, after).find((r) => r.field === field);
    if (!row) throw new Error(`falta la fila ${field}`);
    return row;
  };

  test('con before y after en null devuelve []', () => {
    expect(changeRows(null, null)).toEqual([]);
    expect(changeRows({}, {})).toEqual([]);
  });

  test('una fila por clave de la unión, en orden alfabético', () => {
    const rows = changeRows({ zeta: ONE, alfa: ONE }, { medio: TWO, alfa: TWO });
    expect(rows.map((r) => r.field)).toEqual(['alfa', 'medio', 'zeta']);
  });

  test('creación (before null): «Antes» ausente en todas las filas', () => {
    const rows = changeRows(null, { status: 'creado', total: THREE });
    rows.forEach((r) => expect(r.before).toMatchObject({ kind: 'absent' }));
    expect(rows.map((r) => cellText(r.after))).toEqual(['creado', '3']);
  });

  test('borrado (after null): «Después» ausente', () => {
    const rows = changeRows({ status: 'x' }, null);
    expect(rows[0].after).toMatchObject({ kind: 'absent' });
    expect(cellText(rows[0].before)).toBe('x');
  });

  test('clave solo de un lado → «—» en el otro; null del servidor → «Vacío»: se distinguen', () => {
    const row = rowOf({ a: null }, { b: null }, 'a');
    expect(cellText(row.before)).toBe('Vacío');
    expect(cellText(row.after)).toBe('—');
    expect(cellText(rowOf({ a: null }, { b: null }, 'b').before)).toBe('—');
  });

  test('cada tipo de celda se pinta con su texto', () => {
    const before = { absent_here: ONE, nul: null, vacia: '', texto: 'pagado', numero: FIVE, cero: 0, negativo: -ONE - ONE / TWO, si: true, no: false };
    const after = { ...before, objeto: { a: ONE }, lista: [ONE, TWO] };
    const text = (f: string) => cellText(rowOf(before, after, f).before);
    expect(text('nul')).toBe('Vacío');
    expect(text('vacia')).toBe('Texto vacío');
    expect(text('texto')).toBe('pagado');
    expect(text('numero')).toBe('5');
    expect(text('cero')).toBe('0');
    expect(text('negativo')).toBe('-1.5');
    expect(text('si')).toBe('Sí');
    expect(text('no')).toBe('No');
    expect(cellText(rowOf(before, after, 'objeto').before)).toBe('—');
    expect(cellText(rowOf(before, after, 'objeto').after)).toBe(JSON.stringify({ a: ONE }, null, TWO));
    expect(cellText(rowOf(before, after, 'lista').after)).toBe(JSON.stringify([ONE, TWO], null, TWO));
  });

  test('etiquetas de tipo: absent, empty, text y json', () => {
    const row = (f: string) => rowOf({ vacia: '', texto: 'x', numero: ONE }, { objeto: { a: ONE }, lista: [ONE] }, f);
    expect(row('vacia').before).toMatchObject({ kind: 'empty' });
    expect(row('texto').before).toMatchObject({ kind: 'text' });
    expect(row('numero').before).toMatchObject({ kind: 'text' });
    expect(row('objeto').after).toMatchObject({ kind: 'json' });
    expect(row('lista').after).toMatchObject({ kind: 'json' });
    expect(row('objeto').before).toMatchObject({ kind: 'absent' });
  });

  test('valores anidados: JSON con sangría de 2 espacios', () => {
    const nested = { a: { b: [ONE, { c: null }] } };
    expect(cellText(rowOf({ k: nested }, null, 'k').before)).toBe(JSON.stringify(nested, null, TWO));
  });

  test('valores hostiles quedan como texto plano (el escape lo hace la plantilla)', () => {
    const hostile = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    expect(cellText(rowOf({ nota: hostile }, { nota: hostile }, 'nota').before)).toBe(hostile);
  });

  test('claves hostiles (__proto__, constructor, toString) no rompen ni contaminan', () => {
    const before = JSON.parse('{"__proto__": 1, "constructor": 2}') as Record<string, unknown>;
    const after = JSON.parse('{"__proto__": 3, "toString": 4}') as Record<string, unknown>;
    const rows = changeRows(before, after);
    expect(rows.map((r) => r.field)).toEqual(['__proto__', 'constructor', 'toString']);
    expect(rows.map((r) => [cellText(r.before), cellText(r.after)])).toEqual([['1', '3'], ['2', '—'], ['—', '4']]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  test('una clave heredada no cuenta como presente (Object.hasOwn): toString ausente en before', () => {
    const rows = changeRows({}, { toString: ONE, constructor: TWO });
    rows.forEach((r) => expect(r.before).toMatchObject({ kind: 'absent' }));
  });
});

describe('auditFieldErrors · 422 por loc y type, nunca msg', () => {
  const err = (details: unknown): ApiError => new ApiError(ST.INVALID, 'validation_error', MARK, details);
  const one = (field: string, type = 'value_error') => auditFieldErrors(err([{ loc: ['query', field], type, msg: MARK }])) as Record<string, string>;

  test.each(['occurred_from', 'occurred_to'])('%s → «Usa una fecha entre 2000 y 2100.»', (field) => {
    expect(one(field, 'date_from_datetime_parsing')[field]).toBe('Usa una fecha entre 2000 y 2100.');
    expect(one(field, 'value_error')[field]).toBe('Usa una fecha entre 2000 y 2100.');
  });

  test('entity_id → «Indica el tipo de entidad y un identificador válido.»', () => {
    expect(one('entity_id').entity_id).toBe('Indica el tipo de entidad y un identificador válido.');
  });

  test('actor_q too_many_matches → «Hay demasiadas coincidencias. Escribe más del nombre o el correo.»', () => {
    expect(one('actor_q', 'too_many_matches').actor_q).toBe('Hay demasiadas coincidencias. Escribe más del nombre o el correo.');
  });

  test('actor_q con otro type da un mensaje distinto del de coincidencias', () => {
    const out = one('actor_q', 'value_error').actor_q;
    expect(out).toBeTruthy();
    expect(out).not.toContain('coincidencias');
  });

  test.each(['action', 'entity_type', 'actor_id'])('%s da un texto propio en español', (field) => {
    const out = one(field)[field];
    expect(typeof out).toBe('string');
    expect(out.length).toBeGreaterThan(0);
    expect(out).not.toContain(MARK);
  });

  test('varios errores a la vez se devuelven cada uno en su campo', () => {
    const out = auditFieldErrors(
      err([
        { loc: ['query', 'occurred_from'], type: 'value_error', msg: MARK },
        { loc: ['query', 'entity_id'], type: 'value_error', msg: MARK },
      ]),
    ) as Record<string, string>;
    expect(Object.keys(out).sort()).toEqual(['entity_id', 'occurred_from']);
  });

  test.each([
    ['campo desconocido', [{ loc: ['query', 'page'], type: 'x', msg: MARK }]],
    ['sin loc', [{ type: 'x', msg: MARK }]],
    ['details nulo', null],
    ['details no es lista', { loc: ['query', 'action'] }],
    ['elemento nulo', [null]],
  ])('%s → {} sin lanzar', (_name, details) => {
    expect(auditFieldErrors(err(details))).toEqual({});
  });

  test('nunca expone el msg del servidor', () => {
    const all = ['occurred_from', 'occurred_to', 'action', 'entity_type', 'entity_id', 'actor_id', 'actor_q'].map((f) => JSON.stringify(one(f)));
    expect(all.filter((s) => s.includes(MARK))).toEqual([]);
  });
});

describe('constantes MSG_AUD_* y mapas', () => {
  test('los MSG_AUD_* viven en lib/admin/audit.ts y son textos', () => {
    const own = Object.entries(util).filter(([k]) => k.startsWith('MSG_AUD_'));
    expect(own.length).toBeGreaterThanOrEqual(1);
    own.forEach(([k, v]) => expect(typeof v, k).toBe('string'));
  });

  test('los mapas exportados contienen las 15 acciones y 6 entidades de VIEWS §12.10', () => {
    expect(Object.keys(util.AUDIT_ACTION_LABEL)).toHaveLength(ACTION_COUNT);
    expect(Object.keys(util.AUDIT_ENTITY_LABEL)).toHaveLength(ENTITY_COUNT);
  });
});
