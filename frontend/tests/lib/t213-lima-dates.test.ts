import { afterEach, describe, expect, test } from 'vitest';
import { limaLocalToUtcIso, utcIsoToLimaLocal } from '../../src/lib/admin/promotions';

// T-213 · fechas de Lima (D-B5, VIEWS §12.9 «Fechas»): `datetime-local` en hora de Lima ⇄ UTC ISO 8601.
// Lima es UTC−5 todo el año (sin horario de verano): la conversión es +5 h al guardar y −5 h al mostrar,
// sin aritmética de coma flotante y sin `new Date(texto local)`, que dependería de la zona del equipo.
// El paquete no fija qué devuelve el rechazo (null o excepción): se aceptan ambos, nunca un valor inventado.
const ORIGINAL_TZ = process.env.TZ;

const attempt = (fn: () => unknown): { threw: boolean; value: unknown } => {
  try {
    return { threw: false, value: fn() };
  } catch {
    return { threw: true, value: undefined };
  }
};
/** Rechaza: lanza, o devuelve `null`/`undefined` (nunca una fecha). */
const rejected = (fn: () => unknown): boolean => {
  const r = attempt(fn);
  return r.threw || r.value === null || r.value === undefined;
};
/** Para la inversa, que alimenta un `<input>`: además vale `''` (campo vacío). */
const blankOrRejected = (fn: () => unknown): boolean => rejected(fn) || attempt(fn).value === '';

afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

// [hora local de Lima, UTC]
const TABLE: [string, string][] = [
  ['2026-12-01T00:00', '2026-12-01T05:00:00Z'], // inicio del ejemplo del paquete
  ['2026-12-31T23:59', '2027-01-01T04:59:00Z'], // fin de año: cambia el día y el año
  ['2026-12-31T19:00', '2027-01-01T00:00:00Z'], // justo la medianoche UTC del año nuevo
  ['2026-12-31T18:59', '2026-12-31T23:59:00Z'], // un minuto antes
  ['2028-02-29T10:00', '2028-02-29T15:00:00Z'], // 29 de febrero de un año bisiesto
  ['2028-02-29T19:00', '2028-03-01T00:00:00Z'], // el bisiesto cruza a marzo
  ['2028-02-28T23:59', '2028-02-29T04:59:00Z'], // el día anterior cruza al 29
  ['2027-02-28T23:59', '2027-03-01T04:59:00Z'], // año no bisiesto: de febrero a marzo
  ['2000-02-29T00:00', '2000-02-29T05:00:00Z'], // 2000 sí es bisiesto (divisible por 400)
  ['2026-03-01T00:00', '2026-03-01T05:00:00Z'],
  ['2026-01-01T00:00', '2026-01-01T05:00:00Z'],
  ['2026-06-15T12:30', '2026-06-15T17:30:00Z'], // mitad del año: Lima no cambia la hora
  ['2026-10-31T23:59', '2026-11-01T04:59:00Z'], // cambio de mes
  ['2026-12-01T12:00', '2026-12-01T17:00:00Z'],
  ['2026-12-01T19:00', '2026-12-02T00:00:00Z'], // las 19:00 de Lima ya son el día siguiente en UTC
];

const ZONES = ['UTC', 'America/Lima', 'America/Los_Angeles', 'Europe/Madrid', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];

describe('limaLocalToUtcIso', () => {
  test('ejemplos del paquete', () => {
    expect(limaLocalToUtcIso('2026-12-01T00:00')).toBe('2026-12-01T05:00:00Z');
    expect(limaLocalToUtcIso('2026-12-31T23:59')).toBe('2027-01-01T04:59:00Z');
  });

  test.each(TABLE)('%s (Lima) → %s', (local, utc) => {
    expect(limaLocalToUtcIso(local)).toBe(utc);
  });

  test('el resultado es UTC ISO 8601 con segundos y sufijo Z, sin milisegundos ni desfase', () => {
    TABLE.forEach(([local]) => {
      // Acepta '2026-12-01T05:00:00Z'; rechaza '2026-12-01T05:00:00.000Z' y '2026-12-01T05:00:00+00:00'.
      // https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7DT%5Cd%7B2%7D%3A%5Cd%7B2%7D%3A00Z%24&testString=2026-12-01T05%3A00%3A00Z
      expect(limaLocalToUtcIso(local)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/);
    });
  });

  test.each(ZONES)('no depende de la zona horaria del equipo (TZ=%s)', (tz) => {
    process.env.TZ = tz;
    TABLE.forEach(([local, utc]) => expect(limaLocalToUtcIso(local)).toBe(utc));
  });

  test('un hueco de horario de verano del equipo no mueve la hora (2026-03-08T02:30 en Los Ángeles no existe)', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(limaLocalToUtcIso('2026-03-08T02:30')).toBe('2026-03-08T07:30:00Z');
    process.env.TZ = 'Europe/Madrid';
    expect(limaLocalToUtcIso('2026-03-29T02:30')).toBe('2026-03-29T07:30:00Z');
  });

  test.each([
    ['vacío', ''],
    ['solo espacios', '   '],
    ['fecha inexistente: 30 de febrero', '2026-02-30T10:00'],
    ['29 de febrero de un año no bisiesto', '2027-02-29T10:00'],
    ['29 de febrero de 2100 (no bisiesto)', '2100-02-29T10:00'],
    ['31 de abril', '2026-04-31T10:00'],
    ['mes 13', '2026-13-01T00:00'],
    ['mes 00', '2026-00-10T00:00'],
    ['día 00', '2026-12-00T00:00'],
    ['día 32', '2026-12-32T00:00'],
    ['hora 24', '2026-12-01T24:00'],
    ['hora 25', '2026-12-01T25:00'],
    ['minuto 60', '2026-12-01T00:60'],
    ['con espacio en vez de T', '2026-12-01 00:00'],
    ['solo fecha', '2026-12-01'],
    ['solo hora', '10:00'],
    ['con zona Z', '2026-12-01T00:00Z'],
    ['con desfase', '2026-12-01T00:00-05:00'],
    ['formato dd/mm/aaaa', '01/12/2026 00:00'],
    ['año de dos dígitos', '26-12-01T00:00'],
    ['espacios alrededor', ' 2026-12-01T00:00 '],
    ['texto', 'mañana'],
    ['con basura al final', '2026-12-01T00:00;drop'],
    ['dígitos de otro alfabeto', '２０２６-12-01T00:00'],
    ['signo', '-2026-12-01T00:00'],
  ])('rechaza %s', (_n, text) => {
    expect(rejected(() => limaLocalToUtcIso(text))).toBe(true);
  });

  test('rechaza lo que no es texto sin exponer un valor', () => {
    [null, undefined, 0, {}, [], true].forEach((v) => expect(rejected(() => limaLocalToUtcIso(v as never))).toBe(true));
  });
});

describe('utcIsoToLimaLocal', () => {
  test('ejemplos del paquete (la inversa)', () => {
    expect(utcIsoToLimaLocal('2026-12-01T05:00:00Z')).toBe('2026-12-01T00:00');
    expect(utcIsoToLimaLocal('2027-01-01T04:59:00Z')).toBe('2026-12-31T23:59');
  });

  test.each(TABLE)('%s ← %s', (local, utc) => {
    expect(utcIsoToLimaLocal(utc)).toBe(local);
  });

  test('es la inversa de limaLocalToUtcIso para todo valor de la tabla', () => {
    TABLE.forEach(([local]) => expect(utcIsoToLimaLocal(limaLocalToUtcIso(local) as string)).toBe(local));
  });

  test('ida y vuelta minuto a minuto alrededor del cambio de año y del 29 de febrero', () => {
    const locals = ['2026-12-31T23:58', '2026-12-31T23:59', '2027-01-01T00:00', '2027-01-01T00:01', '2028-02-29T23:59', '2028-03-01T00:00'];
    locals.forEach((l) => expect(utcIsoToLimaLocal(limaLocalToUtcIso(l) as string)).toBe(l));
  });

  test.each(ZONES)('no depende de la zona horaria del equipo (TZ=%s)', (tz) => {
    process.env.TZ = tz;
    TABLE.forEach(([local, utc]) => expect(utcIsoToLimaLocal(utc)).toBe(local));
  });

  test('el valor mostrado tiene el formato de un `datetime-local` (sin segundos ni zona)', () => {
    // Acepta '2026-12-01T00:00'; rechaza '2026-12-01T00:00:00' y '2026-12-01T00:00Z'.
    // https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7DT%5Cd%7B2%7D%3A%5Cd%7B2%7D%24&testString=2026-12-01T00%3A00
    TABLE.forEach(([, utc]) => expect(utcIsoToLimaLocal(utc)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/));
  });

  test('un ISO sin zona no depende de la zona del equipo (se rechaza o se lee siempre igual)', () => {
    const results = ZONES.map((tz) => {
      process.env.TZ = tz;
      return attempt(() => utcIsoToLimaLocal('2026-12-01T05:00:00'));
    });
    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
  });

  test.each([
    ['vacío', ''],
    ['texto', 'ayer'],
    ['fecha inexistente', '2026-02-30T10:00:00Z'],
  ])('rechaza %s', (_n, text) => {
    expect(blankOrRejected(() => utcIsoToLimaLocal(text))).toBe(true);
  });
});
