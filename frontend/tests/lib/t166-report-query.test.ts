import { describe, expect, test } from 'vitest';
import { parseReportQuery } from '../../src/lib/admin/report-query';

// T-166 · lib/admin/report-query.ts: lista blanca de la consulta de /admin/reportes (D-053: D-R2 sort units|revenue,
// D-R3 rango y 30 días por defecto los resuelve el servidor). Acepta: from/to YYYY-MM-DD (forma, no calendario),
// group day|week|month, sort units|revenue. Todo lo demás → valor por defecto y la clave entra en `invalid`.
// Un valor vacío (from=) cuenta como ausente y no entra en `invalid`: es lo que envía un formulario con la fecha en blanco.
const KEYS = ['group', 'invalid', 'range', 'sort'];
const LONG = 100000;
const MAX_MS = 200;
const sp = (init: string | Record<string, string>) => new URLSearchParams(init);
const parse = (init: string | Record<string, string>) => parseReportQuery(sp(init));
const DEFAULTS = { range: {}, group: 'day', sort: 'units', invalid: [] };

describe('parseReportQuery · valores válidos', () => {
  test('sin parámetros: valores por defecto day y units, rango vacío (lo resuelve el servidor) y nada inválido', () => {
    expect(parse('')).toEqual(DEFAULTS);
  });

  test('conserva from, to, group y sort válidos', () => {
    expect(parse({ from: '2026-11-01', to: '2026-11-28', group: 'week', sort: 'revenue' })).toEqual({
      range: { from: '2026-11-01', to: '2026-11-28' },
      group: 'week',
      sort: 'revenue',
      invalid: [],
    });
  });

  test.each(['day', 'week', 'month'])('group %s está en la lista blanca', (group) => {
    expect(parse({ group }).group).toBe(group);
  });

  test.each(['units', 'revenue'])('sort %s está en la lista blanca', (sort) => {
    expect(parse({ sort }).sort).toBe(sort);
  });

  test('solo from o solo to: la otra clave no aparece en el rango', () => {
    expect(parse({ from: '2026-11-01' }).range).toEqual({ from: '2026-11-01' });
    expect(Object.keys(parse({ from: '2026-11-01' }).range)).toEqual(['from']);
    expect(Object.keys(parse({ to: '2026-11-28' }).range)).toEqual(['to']);
  });

  test('from posterior a to, o un rango enorme, no se valida aquí: lo decide el servidor (422)', () => {
    const out = parse({ from: '2026-12-01', to: '2026-01-01' });
    expect(out.range).toEqual({ from: '2026-12-01', to: '2026-01-01' });
    expect(out.invalid).toEqual([]);
    expect(parse({ from: '2000-01-01', to: '2100-12-31' }).range).toEqual({ from: '2000-01-01', to: '2100-12-31' });
  });

  test('la salida solo tiene las claves range, group, sort e invalid', () => {
    expect(Object.keys(parse('from=2026-11-01&limit=5&user_id=x&evil=1')).sort()).toEqual(KEYS);
  });
});

describe('parseReportQuery · descarta lo inválido sin lanzar', () => {
  test.each([
    'x',
    '27/11/2026',
    '2026-1-1',
    '2026-11-27T00:00:00Z',
    '20261127',
    ' 2026-11-27',
    '2026-11-27 ',
    '2026-11-27\n',
    '2026-11-27\r\nX-Injected: 1',
    '2026-11-27\r\n',
    '２０２６-11-27',
    '٢٠٢٦-١١-٢٧',
    '2026-11-27;x',
    '2026-11-27&group=month',
    '-2026-11-27',
    '+2026-11-27',
    '12026-11-27',
    '2026/11/27',
    '2026-11-27-',
    '__proto__',
    'constructor',
    'null',
    'undefined',
    '<script>',
    "2026-11-27' OR '1'='1",
  ])('fecha %j se descarta y la clave queda en `invalid`', (date) => {
    const out = parse({ from: date, to: date });
    expect(out.range).toEqual({});
    expect(out.invalid.sort()).toEqual(['from', 'to']);
  });

  test('una fecha mala no arrastra a la buena', () => {
    const out = parse({ from: 'x', to: '2026-11-28' });
    expect(out.range).toEqual({ to: '2026-11-28' });
    expect(out.invalid).toEqual(['from']);
  });

  test('fechas imposibles (30 de febrero, mes 13, día 00): no lanza; si se descarta, queda en `invalid`; si pasa, el servidor responde 422', () => {
    ['2026-02-30', '2026-13-01', '2026-00-10', '2026-11-31', '2026-11-00', '9999-99-99'].forEach((date) => {
      const out = parse({ from: date });
      const kept = out.range.from === date;
      expect(kept || out.range.from === undefined, date).toBe(true);
      expect(out.invalid.includes('from'), date).toBe(!kept);
    });
  });

  test.each(['DAY', 'Week', 'MONTH', ' day', 'day ', 'year', 'days', 'day,week', 'day;drop', 'day\r\n', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '0', 'null'])(
    'group %j se descarta: vuelve a day y queda en `invalid`',
    (group) => {
      const out = parse({ group });
      expect(out.group).toBe('day');
      expect(out.invalid).toEqual(['group']);
    },
  );

  test.each(['UNITS', 'Revenue', 'units ', 'name', 'rank', 'revenue,units', 'units;drop', '__proto__', 'constructor', 'toString', 'asc', 'null'])(
    'sort %j se descarta: vuelve a units y queda en `invalid`',
    (sort) => {
      const out = parse({ sort });
      expect(out.sort).toBe('units');
      expect(out.invalid).toEqual(['sort']);
    },
  );

  test('todo inválido a la vez: valores por defecto y las cuatro claves anotadas', () => {
    const out = parse({ from: 'a', to: 'b', group: 'c', sort: 'd' });
    expect({ ...out, invalid: [...out.invalid].sort() }).toEqual({ range: {}, group: 'day', sort: 'units', invalid: ['from', 'group', 'sort', 'to'] });
  });

  test('un valor vacío cuenta como ausente: sin rango, valores por defecto y sin `invalid` (formulario con fecha en blanco)', () => {
    expect(parse('from=&to=&group=&sort=')).toEqual(DEFAULTS);
    expect(parse('from=')).toEqual(DEFAULTS);
  });

  test('una clave sin valor (?from) tampoco rompe', () => {
    expect(() => parse('from&group&sort')).not.toThrow();
    expect(parse('from&to').range).toEqual({});
  });

  test('valores larguísimos: no lanza, no se cuelga y se descartan', () => {
    const long = 'a'.repeat(LONG);
    const start = performance.now();
    const out = parse({ from: long, to: `2026-11-27${long}`, group: long, sort: long });
    expect(performance.now() - start).toBeLessThan(MAX_MS);
    expect(out).toEqual({ range: {}, group: 'day', sort: 'units', invalid: expect.arrayContaining(['from', 'to', 'group', 'sort']) });
  });
});

describe('parseReportQuery · claves ajenas y manipulación', () => {
  test('las claves desconocidas se ignoran: ni en la salida, ni en `invalid`', () => {
    const out = parse('user_id=x&limit=5&page=2&page_size=500&evil=1&status=pagado&from=2026-11-01');
    expect(out.range).toEqual({ from: '2026-11-01' });
    expect(out.invalid).toEqual([]);
    expect(Object.keys(out).sort()).toEqual(KEYS);
  });

  test('las claves en mayúsculas (FROM, Group) no cuentan: son claves ajenas', () => {
    expect(parse('FROM=2026-11-01&Group=week&SORT=revenue')).toEqual(DEFAULTS);
  });

  test('__proto__, constructor y prototype como claves no contaminan nada', () => {
    const out = parse('__proto__[polluted]=1&__proto__=x&constructor[prototype][polluted]=1&constructor=y&prototype=z&from=2026-11-01');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
    expect(out.range).toEqual({ from: '2026-11-01' });
    expect(Object.keys(out).sort()).toEqual(KEYS);
  });

  test('arrays en la URL (from[]=, from[0]=) son claves ajenas y no pasan', () => {
    expect(parse('from[]=2026-11-01&to[0]=2026-11-02&group[]=week&sort[]=revenue')).toEqual(DEFAULTS);
  });

  test('un parámetro repetido no lanza y deja un valor válido o ninguno (nunca uno hostil ni un array)', () => {
    const out = parse('from=2026-11-01&from=evil&group=week&group=bad&sort=revenue&sort=zzz');
    expect([undefined, '2026-11-01']).toContain(out.range.from);
    expect(['day', 'week']).toContain(out.group);
    expect(['units', 'revenue']).toContain(out.sort);
    expect(Array.isArray(out.range.from)).toBe(false);
  });

  test('no modifica el URLSearchParams recibido', () => {
    const input = sp('from=bad&group=week&limit=5');
    const before = input.toString();
    parseReportQuery(input);
    expect(input.toString()).toBe(before);
  });

  test('es idempotente: reconstruir la URL desde el resultado y volver a leerla da lo mismo (ida y vuelta)', () => {
    const first = parse({ from: '2026-11-01', to: '2026-11-28', group: 'month', sort: 'revenue', limit: '5', evil: 'x' });
    const url = new URLSearchParams({ ...first.range, group: first.group, sort: first.sort });
    expect(parseReportQuery(url)).toEqual(first);
    expect([...url.keys()].sort()).toEqual(['from', 'group', 'sort', 'to']);
  });

  test('un resultado con valores por defecto reconstruye una URL que vuelve al mismo estado', () => {
    const first = parse('group=zzz&from=bad');
    const url = new URLSearchParams({ ...first.range, group: first.group, sort: first.sort });
    expect(parseReportQuery(url)).toEqual({ ...first, invalid: [] });
  });
});
