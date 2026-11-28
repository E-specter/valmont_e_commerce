import { afterEach, describe, expect, test } from 'vitest';
import { dayLabel, periodLabel } from '../../src/lib/admin/report-format';

// T-166 · lib/admin/report-format.ts (D-B5, D-053): fechas de calendario tal cual llegan del servidor (Lima), sin zona
// horaria del navegador y sin cálculos. dayLabel 'dd/mm/aaaa'; periodLabel: día 'dd/mm/aaaa', semana 'Semana del dd/mm/aaaa',
// mes 'noviembre de 2026'. Una entrada que no sea YYYY-MM-DD se devuelve tal cual.
const YEAR = 2026;
const ORIGINAL_TZ = process.env.TZ;
afterEach(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('dayLabel', () => {
  test.each([
    ['2026-11-28', '28/11/2026'],
    ['2026-01-01', '01/01/2026'],
    ['2025-12-31', '31/12/2025'],
    ['2028-02-29', '29/02/2028'],
    ['2026-02-28', '28/02/2026'],
    ['2000-01-01', '01/01/2000'],
    ['2100-12-31', '31/12/2100'],
  ])('%s → %s', (iso, label) => {
    expect(dayLabel(iso)).toBe(label);
  });

  test.each(['', 'x', '28/11/2026', '2026-1-1', '2026-11-28T05:00:00Z', ' 2026-11-28', '__proto__', '<b>x</b>'])('entrada %j que no es YYYY-MM-DD se devuelve tal cual, sin lanzar', (raw) => {
    expect(dayLabel(raw)).toBe(raw);
  });

  test('no escapa ni interpreta HTML: devuelve texto', () => {
    expect(typeof dayLabel('2026-11-28')).toBe('string');
    // Acepta un texto sin marcado: '28/11/2026'; rechaza uno con '<', '>' o '&'.
    const MARKUP = /[<>&]/;
    expect(dayLabel('2026-11-28')).not.toMatch(MARKUP);
  });
});

describe('periodLabel · día', () => {
  test.each([
    ['2026-11-28', '28/11/2026'],
    ['2026-01-01', '01/01/2026'],
    ['2028-02-29', '29/02/2028'],
  ])('%s → %s', (iso, label) => {
    expect(periodLabel(iso, 'day')).toBe(label);
  });
});

describe('periodLabel · semana (el período es el lunes que da el servidor; no se recalcula)', () => {
  test.each([
    ['2026-11-23', 'Semana del 23/11/2026'],
    ['2026-11-30', 'Semana del 30/11/2026'],
    ['2026-10-26', 'Semana del 26/10/2026'], // empieza en un mes y termina en otro
    ['2025-12-29', 'Semana del 29/12/2025'], // cruza el año
    ['2026-12-28', 'Semana del 28/12/2026'],
    ['2028-02-28', 'Semana del 28/02/2028'], // año bisiesto: la semana contiene el 29
    ['2027-03-01', 'Semana del 01/03/2027'], // sigue a febrero de un año no bisiesto
  ])('%s → %s', (iso, label) => {
    expect(periodLabel(iso, 'week')).toBe(label);
  });

  test('no corrige la fecha recibida aunque no sea lunes (decide el servidor)', () => {
    expect(periodLabel('2026-11-28', 'week')).toBe('Semana del 28/11/2026');
  });
});

describe('periodLabel · mes', () => {
  test.each([
    ['2026-11-01', 'noviembre de 2026'],
    ['2026-01-01', 'enero de 2026'],
    ['2026-02-01', 'febrero de 2026'],
    ['2028-02-01', 'febrero de 2028'],
    ['2026-12-01', 'diciembre de 2026'],
    ['2027-01-01', 'enero de 2027'],
    ['2026-03-01', 'marzo de 2026'],
  ])('%s → %s', (iso, label) => {
    expect(periodLabel(iso, 'month')).toBe(label);
  });

  test('un día intermedio o final de mes cae en su mismo mes (sin desplazarse por zona)', () => {
    expect(periodLabel('2026-11-30', 'month')).toBe('noviembre de 2026');
    expect(periodLabel('2026-12-31', 'month')).toBe('diciembre de 2026');
    expect(periodLabel('2026-01-31', 'month')).toBe('enero de 2026');
  });

  test('el mes va en minúscula y con "de"; septiembre se escribe «setiembre» (es-PE)', () => {
    // Acepta 'noviembre de 2026'; rechaza 'Noviembre 2026'.
    const MONTH_LABEL = /^[a-zñ]+ de \d{4}$/;
    expect(periodLabel('2026-11-01', 'month')).toMatch(MONTH_LABEL);
    expect(periodLabel('2026-09-01', 'month')).toBe('setiembre de 2026');
  });
});

describe('mes o día imposible (cualquier grupo): se devuelve tal cual, sin desbordar a otra fecha', () => {
  test.each(['day', 'week', 'month'] as const)('grupo %s', (group) => {
    ['2026-13-01', '2026-00-10', '2026-11-00', '2026-11-32', '2026-99-99', '0000-00-00'].forEach((raw) => {
      expect(periodLabel(raw, group), `${group} ${raw}`).toBe(raw);
      expect(dayLabel(raw), raw).toBe(raw);
    });
  });
});

describe('entradas que no son YYYY-MM-DD (cualquier grupo)', () => {
  test.each(['day', 'week', 'month'] as const)('grupo %s: devuelve la entrada tal cual y no lanza', (group) => {
    ['', 'x', '28/11/2026', '2026-11', '2026-11-28T00:00:00Z', '<img src=x onerror=1>'].forEach((raw) => {
      expect(periodLabel(raw, group)).toBe(raw);
    });
  });
});

// Sin la zona horaria del proceso (≈ navegador): el 1 de enero y el 31 de diciembre son los días donde un desfase cambia el año.
describe('sin zona horaria del navegador (D-B5)', () => {
  const ZONES = ['America/New_York', 'Asia/Tokyo', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC', 'America/Lima'];

  test.each(ZONES)('TZ=%s: los mismos rótulos para 1 de enero, 31 de diciembre y fin de febrero', (tz) => {
    process.env.TZ = tz;
    expect(dayLabel('2026-01-01')).toBe('01/01/2026');
    expect(dayLabel('2025-12-31')).toBe('31/12/2025');
    expect(periodLabel('2026-01-01', 'day')).toBe('01/01/2026');
    expect(periodLabel('2026-01-01', 'week')).toBe('Semana del 01/01/2026');
    expect(periodLabel('2026-01-01', 'month')).toBe('enero de 2026');
    expect(periodLabel('2026-12-01', 'month')).toBe('diciembre de 2026');
    expect(periodLabel('2027-01-01', 'month')).toBe('enero de 2027');
    expect(periodLabel('2028-03-01', 'month')).toBe('marzo de 2028');
    expect(dayLabel('2028-02-29')).toBe('29/02/2028');
  });

  test('la zona del proceso sí cambia (la prueba es sensible): un Date local de medianoche se desplaza', () => {
    process.env.TZ = 'Pacific/Kiritimati';
    const local = new Date(YEAR, 0, 1).toISOString();
    process.env.TZ = 'America/Los_Angeles';
    expect(new Date(YEAR, 0, 1).toISOString()).not.toBe(local);
  });
});
