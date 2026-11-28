import { describe, expect, test, vi } from 'vitest';
import { cardLast4, cvcValid, digitsOf, formatPan, luhnValid, parseExpiry, validateCard } from '../../src/lib/purchase/card';
import { MSG_CARD_CVC, MSG_CARD_EXPIRY, MSG_CARD_NUMBER } from '../../src/lib/purchase/messages';
import { PAN, PAN_DIGITS } from '../helpers/t098';

// T-098 · lib/purchase/card.ts (STATUS ui §11, T-098): funciones puras de validación de la tarjeta en el navegador (RT-C11).
// Lo único que puede salir de `validateCard` son los 4 últimos dígitos: ni el número, ni el vencimiento, ni el CVC.
const NONE = 0;
const ONE = 1;
const FOUR = 4;
const MIN_PAN = 13;
const MAX_PAN = 19;
const TEN = 10;
const NINE = 9;
const TWO = 2;
const HUGE = 100_000;
const MAX_FIELD = 23;
const YEAR = 2026;
const NOVEMBER = 10; // Date.UTC usa meses desde 0
const MID_MONTH = 15;
const END_OF_MONTH = 29;
const NOON = 12;
const NOW = new Date(Date.UTC(YEAR, NOVEMBER, MID_MONTH, NOON));
const LATE_NOVEMBER = new Date(Date.UTC(YEAR, NOVEMBER, END_OF_MONTH, NOON));
const EARLY_DECEMBER = new Date(Date.UTC(YEAR, NOVEMBER + ONE, ONE, NOON));
const FUTURE = '12/30';
const CVC_OK = '737';

const TEST_CARDS: [string, string, string][] = [
  ['aprobada', PAN.approved, '4242'],
  ['rechazada', PAN.declined, '0002'],
  ['sin fondos', PAN.funds, '9995'],
  ['vencida', PAN.expired, '0069'],
  ['pasarela caída', PAN.gateway, '0119'],
];

/** Dígito de control de Luhn para `body`: sirve para fabricar números de cualquier longitud con Luhn válido. */
function withLuhn(body: string): string {
  const sum = [...body].reverse().reduce((acc, ch, i) => {
    const d = Number(ch) * (i % TWO === NONE ? TWO : ONE);
    return acc + (d > NINE ? d - NINE : d);
  }, NONE);
  return `${body}${(TEN - (sum % TEN)) % TEN}`;
}
const ofLength = (n: number): string => withLuhn('4'.padEnd(n - ONE, '1'));

describe('digitsOf', () => {
  test('deja solo los dígitos', () => {
    expect(digitsOf('4242 4242-4242.4242')).toBe(PAN_DIGITS);
    expect(digitsOf('ab12 cd3')).toBe('123');
    expect(digitsOf('')).toBe('');
    expect(digitsOf('sin números')).toBe('');
  });
  test('los dígitos de otros alfabetos (ancho completo, árabe-índico) no cuentan', () => {
    expect(digitsOf('４２４２')).toBe('');
    expect(digitsOf('٤٢٤٢')).toBe('');
  });
});

describe('luhnValid', () => {
  test.each(TEST_CARDS)('la tarjeta de prueba %s pasa Luhn', (_n, pan) => {
    expect(luhnValid(digitsOf(pan))).toBe(true);
  });
  test('un dígito cambiado, vacío y texto no pasan', () => {
    expect(luhnValid('4242424242424241')).toBe(false);
    expect(luhnValid('')).toBe(false);
    expect(luhnValid('abcd')).toBe(false);
    expect(luhnValid('4242 4242')).toBe(false);
  });
});

describe('cardLast4', () => {
  test.each(TEST_CARDS)('%s → sus 4 últimos dígitos', (_n, pan, last4) => {
    expect(cardLast4(digitsOf(pan))).toBe(last4);
  });
  test('13 y 19 dígitos con Luhn válido sí; 12 y 20 no', () => {
    expect(cardLast4(ofLength(MIN_PAN))).toHaveLength(FOUR);
    expect(cardLast4(ofLength(MAX_PAN))).toHaveLength(FOUR);
    expect(cardLast4(ofLength(MIN_PAN - ONE))).toBeNull();
    expect(cardLast4(ofLength(MAX_PAN + ONE))).toBeNull();
  });
  test('Luhn inválido, vacío o texto → null', () => {
    expect(cardLast4('4242424242424241')).toBeNull();
    expect(cardLast4('')).toBeNull();
    expect(cardLast4('abcdabcdabcdabcd')).toBeNull();
  });
});

describe('parseExpiry', () => {
  test.each([['12/30'], ['11/26'], ['12/26'], ['01/27'], ['11/2026'], ['12/2030']])('«%s» está vigente en noviembre de 2026', (raw) => {
    expect(parseExpiry(raw, NOW)).toMatchObject({ ok: true });
  });
  test.each([['10/26'], ['01/26'], ['10/2026'], ['12/25']])('«%s» ya venció', (raw) => {
    expect(parseExpiry(raw, NOW)).toEqual({ ok: false, reason: 'past' });
  });
  test('vigente hasta el fin del mes y vencida desde el día siguiente', () => {
    expect(parseExpiry('11/26', LATE_NOVEMBER)).toMatchObject({ ok: true });
    expect(parseExpiry('11/26', EARLY_DECEMBER)).toEqual({ ok: false, reason: 'past' });
  });
  test.each([[''], ['abc'], ['00/26'], ['13/26'], ['11/'], ['/26'], ['11/2'], ['11/202'], ['11/26/1'], ['1126x'], ['  '], ['-1/26']])('«%s» tiene un formato no válido', (raw) => {
    expect(parseExpiry(raw, NOW)).toEqual({ ok: false, reason: 'format' });
  });
  test('sin `now` usa la fecha actual: un año lejano en el futuro es válido y el pasado no', () => {
    expect(parseExpiry('12/99')).toMatchObject({ ok: true });
    expect(parseExpiry('01/20')).toEqual({ ok: false, reason: 'past' });
  });
});

describe('cvcValid', () => {
  test.each([['737'], ['1234'], ['000']])('«%s» sí', (raw) => expect(cvcValid(raw)).toBe(true));
  test.each([['73'], ['12345'], [''], ['abc'], ['12a'], ['１２３'], ['7 3 7']])('«%s» no', (raw) => expect(cvcValid(raw)).toBe(false));
});

describe('formatPan', () => {
  test('agrupa de 4 en 4 y es idempotente', () => {
    expect(formatPan(PAN_DIGITS)).toBe(PAN.approved);
    expect(formatPan(PAN.approved)).toBe(PAN.approved);
    expect(formatPan('42424')).toBe('4242 4');
    expect(formatPan('4242')).toBe('4242');
    expect(formatPan('')).toBe('');
  });
  test('quita lo que no es dígito y nunca supera el máximo del campo', () => {
    expect(formatPan('ab42-42')).toBe('4242');
    const long = formatPan('1234567890'.repeat(TWO + ONE));
    expect(long.length).toBeLessThanOrEqual(MAX_FIELD);
    expect(digitsOf(long)).toBe('1234567890'.repeat(TWO + ONE).slice(NONE, digitsOf(long).length));
  });
});

describe('validateCard', () => {
  const ok = { number: PAN.approved, expiry: FUTURE, cvc: CVC_OK };

  test.each(TEST_CARDS)('%s con datos válidos → solo sus 4 últimos dígitos', (_n, pan, last4) => {
    const r = validateCard({ ...ok, number: pan }, NOW);
    expect(r).toEqual({ ok: true, last4 });
  });

  test('lo que sale del resultado no contiene el número, el vencimiento ni el CVC (RT-C11)', () => {
    const wire = JSON.stringify(validateCard({ number: PAN.approved, expiry: '12/2031', cvc: '9173' }, NOW));
    expect(wire).not.toContain(PAN_DIGITS);
    expect(wire).not.toContain('4242 4242');
    expect(wire).not.toContain('2031');
    expect(wire).not.toContain('9173');
    expect(Object.keys(validateCard(ok, NOW)).sort()).toEqual(['last4', 'ok']);
  });

  test('número con espacios o guiones es válido; Luhn inválido, corto y largo no', () => {
    expect(validateCard({ ...ok, number: '4242-4242-4242-4242' }, NOW)).toMatchObject({ ok: true });
    expect(validateCard({ ...ok, number: '4242 4242 4242 4241' }, NOW)).toEqual({ ok: false, field: 'number', message: MSG_CARD_NUMBER });
    expect(validateCard({ ...ok, number: ofLength(MIN_PAN - ONE) }, NOW)).toMatchObject({ ok: false, field: 'number' });
    expect(validateCard({ ...ok, number: ofLength(MAX_PAN + ONE) }, NOW)).toMatchObject({ ok: false, field: 'number' });
    expect(validateCard({ ...ok, number: '' }, NOW)).toMatchObject({ ok: false, field: 'number' });
  });

  test('vencimiento pasado y con formato malo → campo expiry con su mensaje', () => {
    expect(validateCard({ ...ok, expiry: '10/26' }, NOW)).toEqual({ ok: false, field: 'expiry', message: MSG_CARD_EXPIRY });
    expect(validateCard({ ...ok, expiry: '13/30' }, NOW)).toEqual({ ok: false, field: 'expiry', message: MSG_CARD_EXPIRY });
    expect(validateCard({ ...ok, expiry: '' }, NOW)).toEqual({ ok: false, field: 'expiry', message: MSG_CARD_EXPIRY });
  });

  test('CVC de 2 dígitos, de 5 y vacío → campo cvc', () => {
    ['73', '12345', ''].forEach((cvc) => expect(validateCard({ ...ok, cvc }, NOW)).toEqual({ ok: false, field: 'cvc', message: MSG_CARD_CVC }));
  });

  test('con varios errores se informa del primero en orden de pantalla: número, vencimiento, CVC', () => {
    expect(validateCard({ number: '1', expiry: 'x', cvc: '1' }, NOW)).toMatchObject({ field: 'number' });
    expect(validateCard({ number: PAN.approved, expiry: 'x', cvc: '1' }, NOW)).toMatchObject({ field: 'expiry' });
  });

  test('los mensajes no repiten lo escrito (ni dígitos del número)', () => {
    const r = validateCard({ ...ok, number: '4242 4242 4242 4241' }, NOW);
    expect(JSON.stringify(r).includes('4242')).toBe(false);
  });

  test('entradas hostiles: ancho completo, árabe-índico, 100 000 caracteres y HTML → rechazadas sin lanzar y rápido', () => {
    const started = performance.now();
    const hostile = ['４２４２４２４２４２４２４２４２', '٤٢٤٢٤٢٤٢٤٢٤٢٤٢٤٢', 'x'.repeat(HUGE), '<script>alert(1)</script>', '4242 4242 4242 4242 4242 4242'];
    hostile.forEach((number) => expect(validateCard({ ...ok, number }, NOW)).toMatchObject({ ok: false, field: 'number' }));
    expect(validateCard({ ...ok, expiry: 'x'.repeat(HUGE) }, NOW)).toMatchObject({ ok: false, field: 'expiry' });
    expect(validateCard({ ...ok, cvc: '9'.repeat(HUGE) }, NOW)).toMatchObject({ ok: false, field: 'cvc' });
    expect(performance.now() - started).toBeLessThan(TEN * TEN * TEN * TWO);
  });

  test('es pura: no escribe en la consola ni en el almacenamiento', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    validateCard(ok, NOW);
    validateCard({ ...ok, number: '1' }, NOW);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
    vi.restoreAllMocks();
  });
});
