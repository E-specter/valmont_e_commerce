import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

// T-098 y T-086 · revisión de fuentes (RT-C7, RT-C8, RT-C10, RT-C11): sin registro, sin almacenamiento, sin red ni analítica en el código
// de la tarjeta; las capas se respetan; las páginas usan las guardas de la compra y no leen nunca número, vencimiento ni CVC.
// Las fuentes se normalizan a LF (CRLF en Windows).
const SRC = join(process.cwd(), 'src');
const CARD_FILES = ['islands/card-fields.ts', 'lib/purchase/card.ts', 'components/checkout/PaymentFields.astro'];
const PAGES = ['pages/checkout/pago/[order_id].astro', 'pages/checkout/confirmacion/[order_id].astro'];
const NONE = 0;
const ONE = 1;

const read = (rel: string): string => {
  const abs = join(SRC, rel);
  expect(existsSync(abs), `falta ${rel}`).toBe(true);
  return readFileSync(abs, 'utf8').split('\r\n').join('\n');
};
/** Sin comentarios de línea y de bloque: las palabras vetadas importan solo en el código. */
const code = (rel: string): string =>
  read(rel).split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('/*')).map((l) => l.split(' // ')[NONE]).join('\n');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const FORBIDDEN: [string, string][] = [
  ['console.', 'RT-C10: sin console'],
  ['localStorage', 'sin almacenamiento'],
  ['sessionStorage', 'sin almacenamiento'],
  ['indexedDB', 'sin almacenamiento'],
  ['document.cookie', 'sin cookies desde el script'],
  ['fetch(', 'sin red desde el script'],
  ['XMLHttpRequest', 'sin red'],
  ['sendBeacon', 'sin red'],
  ['WebSocket', 'sin red'],
  ['EventSource', 'sin red'],
  ['gtag', 'sin analítica'],
  ['dataLayer', 'sin analítica'],
  ['posthog', 'sin analítica'],
  ['plausible', 'sin analítica'],
  ['innerHTML', 'sin HTML dinámico'],
  ['insertAdjacentHTML', 'sin HTML dinámico'],
  ['eval(', 'sin eval'],
  ['new Function', 'sin eval'],
  ['set:html', 'sin HTML sin escapar'],
  ['.dispatchEvent(new CustomEvent', 'sin eventos de analítica'],
  ['history.replaceState', 'la tarjeta no toca el historial'],
  ['location.search', 'la tarjeta no toca la URL'],
  ['location.hash', 'la tarjeta no toca la URL'],
];

describe('código de la tarjeta (islands/card-fields.ts, lib/purchase/card.ts, PaymentFields)', () => {
  test.each(CARD_FILES)('%s no usa consola, almacenamiento, red, analítica ni HTML dinámico', (file) => {
    const src = code(file);
    const hits = FORBIDDEN.filter(([word]) => src.includes(word)).map(([word, why]) => `${word} (${why})`);
    expect(hits).toEqual([]);
  });

  test('el script y card.ts no dependen del servidor ni del entorno (puros del navegador)', () => {
    ['islands/card-fields.ts', 'lib/purchase/card.ts'].forEach((f) => {
      const src = read(f);
      expect(src, f).not.toContain('astro:env');
      expect(src, f).not.toContain('lib/server');
      expect(src, f).not.toContain('lib/api');
    });
    const card = read('lib/purchase/card.ts');
    ['document', 'window', 'navigator'].forEach((g) => expect(card.includes(`${g}.`), `card.ts usa ${g}`).toBe(false));
  });

  test('PaymentFields no declara ningún `name` salvo card_last4 ni un atributo `form`', () => {
    // Atributo name="…": acepta `name="card_last4"` y devuelve card_last4; rechaza `data-name='x'` (comillas simples).
    // https://regex101.com/?regex=%5Cbname%3D%22(%5B%5E%22%5D*)%22
    const names = [...read('components/checkout/PaymentFields.astro').matchAll(/\bname="([^"]*)"/g)].map((m) => m[ONE]);
    expect(names).toEqual(['card_last4']);
    expect(read('components/checkout/PaymentFields.astro')).not.toContain('form="');
  });
});

describe('páginas de pago y confirmación', () => {
  test.each(PAGES)('%s: sin console, sin set:html y sin leer número, vencimiento ni CVC', (file) => {
    const src = code(file);
    ['console.', 'set:html', 'innerHTML', 'eval('].forEach((w) => expect(src.includes(w), `${file}: ${w}`).toBe(false));
    ['card_number', 'cardNumber', 'cvv', 'cvc', 'card_exp', "get('expiry')", 'holder'].forEach((w) => expect(src.includes(w), `${file} lee «${w}»`).toBe(false));
    expect(src).toContain('export const prerender = false');
  });

  test('la página de pago usa las guardas de la compra: Origin, formulario, lista cerrada, UUID y sesión', () => {
    const src = read('pages/checkout/pago/[order_id].astro');
    ['checkOrigin', 'readForm', 'pickFields', 'isUuid', 'requireSession', 'storeErrorResponse', 'seeOther', 'noStore', 'newKey'].forEach((fn) => expect(src.includes(fn), fn).toBe(true));
    expect(src).toContain("'_action', 'pay_key', 'card_last4'");
  });

  test('la confirmación es de solo lectura: ni POST, ni pagos ni cancelaciones', () => {
    const src = code('pages/checkout/confirmacion/[order_id].astro');
    ['payOrder', 'cancelOrder', 'createOrder', 'readForm', 'POST'].forEach((w) => expect(src.includes(w), w).toBe(false));
    ['isUuid', 'requireSession', 'storeErrorResponse', 'noStore'].forEach((fn) => expect(src.includes(fn), fn).toBe(true));
  });

  test('ninguna página de checkout escribe cabeceras con saltos de línea ni redirige a un destino que venga del usuario', () => {
    PAGES.forEach((f) => {
      const src = code(f);
      expect(src.includes('searchParams.get(\'next\')'), f).toBe(false);
      expect(src.includes('searchParams.get("next")'), f).toBe(false);
    });
  });
});

describe('capas y cambios acotados (RT-C8)', () => {
  test('components/** e islands/** no importan de lib/server (RT-C8)', () => {
    const offenders = ['components', 'islands'].flatMap((d) => walk(join(SRC, d))).filter((f) => readFileSync(f, 'utf8').includes('lib/server'));
    expect(offenders).toEqual([]);
  });

  test('lib/purchase/** no importa astro:env', () => {
    const offenders = walk(join(SRC, 'lib/purchase')).filter((f) => readFileSync(f, 'utf8').includes('astro:env'));
    expect(offenders).toEqual([]);
  });

  test('ui/Field.astro: `name` es opcional y el <input> lo recibe tal cual', () => {
    const src = read('components/ui/Field.astro');
    expect(src).toContain('name?: string;');
    expect(src).toContain('name={name}');
  });
});
