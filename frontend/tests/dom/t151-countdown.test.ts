import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { countdownText, initCountdown } from '../../src/islands/countdown';

// T-151 · islands/countdown.ts (STATUS ui 11.5.2): `countdownText` (puro) e `initCountdown` con happy-dom.
// `<time data-countdown data-seconds="N">` se refresca cada 30 s con los segundos DEL SERVIDOR y `performance.now()`;
// nunca la hora del cliente (`Date`), y no recarga la página.
const NONE = 0;
const ONE = 1;
const TICK_MS = 30_000;
const SERVER_NOW = 4_102_444_800_000; // año 2100: si la isla usara `Date`, el resultado no podría ser el esperado
const MINUTE = 60;
const HOUR = 3600;
const TEN = 10;
const NINE = 9;
const NINETY = 90;
const HALF_HOUR = 1800;
const HOUR_HALF = 5400;
const TEN_MIN = TEN * MINUTE;
const NINE_MIN = NINE * MINUTE;
const ONE_HOUR_NINE = HOUR + NINE_MIN;
const FOUR_TICKS = 4;
const TWO_TICKS = 2;
const SIX_TICKS = 6;
const AFTER_FOUR_TICKS = 'Vence en 8 min'; // 600 s − 120 s = 480 s
const SHORT = 45;

const TEXT_CASES: [number, string][] = [
  [NONE, 'Venció'],
  [-ONE, 'Venció'],
  [-HOUR, 'Venció'],
  [ONE, 'Vence en menos de 1 min'],
  [MINUTE / TWO_TICKS, 'Vence en menos de 1 min'],
  [MINUTE - ONE, 'Vence en menos de 1 min'],
  [MINUTE, 'Vence en 1 min'],
  [MINUTE + ONE, 'Vence en 2 min'],
  [NINETY, 'Vence en 2 min'],
  [MINUTE * TWO_TICKS, 'Vence en 2 min'],
  [MINUTE * TWO_TICKS + ONE, 'Vence en 3 min'],
  [HALF_HOUR, 'Vence en 30 min'],
  [HOUR - MINUTE, 'Vence en 59 min'],
  [HOUR - MINUTE + ONE, 'Vence en 60 min'],
  [HOUR - ONE, 'Vence en 60 min'],
  [HOUR, 'Vence en 1 h 00 min'],
  [HOUR + MINUTE, 'Vence en 1 h 01 min'],
  [HOUR_HALF, 'Vence en 1 h 30 min'],
  [HOUR * TWO_TICKS, 'Vence en 2 h 00 min'],
  [HOUR * TWO_TICKS + MINUTE, 'Vence en 2 h 01 min'],
];
// Acepta "Vence en 10 min" o "Vence en 9 min"; rechaza "Venció" o "Vence en 1 h 00 min".
// https://regex101.com/?regex=%5EVence%20en%20(10%7C9)%20min%24 (prueba: "Vence en 9 min" sí, "Venció" no)
const STILL_RUNNING = /^Vence en (10|9) min$/;

describe('countdownText', () => {
  test.each(TEXT_CASES)('%i s → «%s»', (seconds, expected) => {
    expect(countdownText(seconds)).toBe(expected);
  });

  test('el cero de los minutos va con dos cifras (01…09)', () => {
    expect(countdownText(ONE_HOUR_NINE)).toBe('Vence en 1 h 09 min');
  });
});

describe('initCountdown', () => {
  let clock = NONE;

  beforeEach(() => {
    clock = NONE;
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.spyOn(Date, 'now').mockReturnValue(SERVER_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  const timeEl = (seconds: string | number | null, initial = 'Vence en 10 min'): string =>
    `<time data-countdown ${seconds === null ? '' : `data-seconds="${seconds}"`}>${initial}</time>`;
  const all = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('time')];
  /** Avanza el reloj de la isla (performance.now) y los temporizadores, de 30 en 30 s, `ticks` veces. */
  const advance = (ticks: number): void => {
    Array.from({ length: ticks }).forEach(() => {
      clock += TICK_MS;
      vi.advanceTimersByTime(TICK_MS);
    });
  };

  test('refresca el texto con los segundos del servidor menos lo transcurrido en performance.now', () => {
    document.body.innerHTML = timeEl(TEN_MIN);
    initCountdown();
    advance(FOUR_TICKS); // 120 s
    expect(all()[NONE].textContent).toBe(AFTER_FOUR_TICKS);
  });

  test('cuando se agota muestra «Venció» y no se queda en negativo', () => {
    document.body.innerHTML = timeEl(SHORT, 'Vence en 1 min');
    initCountdown();
    advance(TWO_TICKS);
    expect(all()[NONE].textContent).toBe('Venció');
    advance(FOUR_TICKS);
    expect(all()[NONE].textContent).toBe('Venció');
  });

  test('NUNCA usa la hora del cliente: con Date.now() fijo en el año 2100 el resultado es el mismo', () => {
    document.body.innerHTML = timeEl(TEN_MIN);
    initCountdown();
    advance(FOUR_TICKS);
    expect(all()[NONE].textContent).toBe(AFTER_FOUR_TICKS);
  });

  test('si performance.now no avanza, el texto no cambia (el tiempo no sale de ningún otro reloj)', () => {
    document.body.innerHTML = timeEl(TEN_MIN);
    initCountdown();
    vi.advanceTimersByTime(TICK_MS * SIX_TICKS);
    expect(all()[NONE].textContent).toMatch(STILL_RUNNING);
  });

  test('cada <time> cuenta con sus propios segundos', () => {
    document.body.innerHTML = timeEl(TEN_MIN) + timeEl(NINETY, 'Vence en 2 min');
    initCountdown();
    advance(FOUR_TICKS);
    expect(all().map((e) => e.textContent)).toEqual([AFTER_FOUR_TICKS, 'Venció']);
  });

  test.each([[''], ['   '], ['abc'], ['NaN'], ['1e3x'], ['-1'], ['-600'], ['Infinity'], ['-Infinity']])('data-seconds=%j (no válido) → conserva el texto del servidor y nunca pinta NaN', (bad) => {
    document.body.innerHTML = timeEl(bad, 'Vence en 10 min');
    expect(() => initCountdown()).not.toThrow();
    advance(FOUR_TICKS);
    expect(all()[NONE].textContent).toBe('Vence en 10 min');
  });

  test('data-seconds="0" es válido: muestra «Venció» y no se queda con el texto del servidor', () => {
    document.body.innerHTML = timeEl('0', 'Vence en 10 min');
    initCountdown();
    advance(TWO_TICKS);
    expect(all()[NONE].textContent).toBe('Venció');
  });

  test('un valor inválido no arranca ningún temporizador', () => {
    document.body.innerHTML = timeEl('abc') + timeEl('-5') + timeEl('');
    initCountdown();
    expect(vi.getTimerCount()).toBe(NONE);
  });

  test('sin data-seconds → conserva el texto', () => {
    document.body.innerHTML = timeEl(null, 'Vence en 10 min');
    initCountdown();
    advance(TWO_TICKS);
    expect(all()[NONE].textContent).toBe('Vence en 10 min');
  });

  test('solo toca los <time data-countdown>; un <time> sin la marca y otros elementos quedan intactos', () => {
    document.body.innerHTML = `<time data-seconds="5">tal cual</time><p data-seconds="5">tal cual</p>${timeEl(TEN_MIN)}`;
    initCountdown();
    advance(FOUR_TICKS);
    const times = document.querySelectorAll('time');
    expect(times[NONE]?.textContent).toBe('tal cual');
    expect(document.querySelector('p')?.textContent).toBe('tal cual');
    expect(times[ONE]?.textContent).toBe(AFTER_FOUR_TICKS);
  });

  test('con `root` solo actúa dentro de ese nodo', () => {
    document.body.innerHTML = `<section id="a">${timeEl(TEN_MIN)}</section><section id="b">${timeEl(TEN_MIN)}</section>`;
    initCountdown(document.getElementById('a') as HTMLElement);
    advance(FOUR_TICKS);
    const [inside, outside] = all();
    expect(inside.textContent).toBe(AFTER_FOUR_TICKS);
    expect(outside.textContent).toBe('Vence en 10 min');
  });

  test('sin elementos no lanza ni deja temporizadores colgados', () => {
    document.body.innerHTML = '<p>nada</p>';
    expect(() => initCountdown()).not.toThrow();
    expect(vi.getTimerCount()).toBe(NONE);
  });

  test('no recarga ni navega: el DOM de alrededor sigue siendo el mismo nodo', () => {
    document.body.innerHTML = `<main id="m">${timeEl(SHORT, 'Vence en 1 min')}</main>`;
    const main = document.getElementById('m');
    initCountdown();
    advance(FOUR_TICKS);
    expect(document.getElementById('m')).toBe(main);
    expect(all()[NONE].textContent).toBe('Venció');
  });
});
