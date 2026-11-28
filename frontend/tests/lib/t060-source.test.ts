import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND, read } from '../helpers/css';

// T-060 y T-069 · capas y seguridad del código fuente (RT-C3, RT-C7, RT-C8, RT-C10, CP-1). Sin ejecutar nada: lectura de los archivos de los paquetes.
const PAGES = ['src/pages/carrito/index.astro', 'src/pages/cuenta/lista-de-deseos.astro'];
const COMPONENTS = ['src/components/cart/CartLine.astro', 'src/components/wishlist/WishlistCard.astro'];
const FORMS = ['src/lib/purchase/cart-form.ts', 'src/lib/purchase/wishlist-form.ts'];
const ALL = [...PAGES, ...COMPONENTS, ...FORMS];
const NONE = 0;
const src = (rel: string): string => read(rel).replaceAll('\r\n', '\n');
// Acepta `/* nota */` en varias líneas; rechaza `a / b`.
// https://regex101.com/?regex=%5C%2F%5C*%5B%5Cs%5CS%5D*%3F%5C*%5C%2F&flags=g
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
// Acepta una línea que empieza por `// nota`; rechaza `const a = 1; // nota` (esa se conserva).
// https://regex101.com/?regex=%5E%5Cs*%5C%2F%5C%2F.*%24&flags=gm
const LINE_COMMENT = /^\s*\/\/.*$/gm;
const code = (rel: string): string => src(rel).replace(BLOCK_COMMENT, '').replace(LINE_COMMENT, '');
// Acepta `e.message` o `d.msg`; rechaza `MSG_UNAVAILABLE`.
// https://regex101.com/?regex=%5C.(msg%7Cmessage)%5Cb
const SERVER_TEXT = /\.(msg|message)\b/;

// Acepta una asignación de literal largo a un nombre vigilado (el patrón del hook .githooks/pre-commit, RT-C7); rechaza `MSG_REQUEST_REUSED = '…'`.
// https://regex101.com/?regex=(api%5B_-%5D%3Fkey%7Csecret%7Cpassword%7Ctoken)%5B%22'%20%5D*%5B%3A%3D%5D%20*%5B%22'%5D%5B%5E%22'%5D%7B8%2C%7D%5B%22'%5D&flags=i
const HOOK_PATTERN = /(api[_-]?key|secret|password|token)["' ]*[:=] *["'][^"']{8,}["']/i;
// Acepta `const keyLabel = "…"`; rechaza `export function newKey()` (una función no es una constante de texto).
// https://regex101.com/?regex=const%5Cs%2B%5Cw*(key%7Csecret%7Cpassword%7Ctoken)%5Cw*%5Cs*(%3A%5B%5E%3D%5D%2B)%3F%3D%5Cs*%5B'%22%60%5D&flags=i
const WATCHED_CONST = /const\s+\w*(key|secret|password|token)\w*\s*(:[^=]+)?=\s*['"`]/i;
// Acepta `console.log(` y `console .error`; rechaza `consoleX`.
// https://regex101.com/?regex=%5Cbconsole%5Cs*%5C.
const CONSOLE = /\bconsole\s*\./;
// Acepta `item.unit_price.amount * 2` o `a + b.amount`; rechaza `price.amount` solo (se pinta, no se calcula).
// https://regex101.com/?regex=%5C.amount%5Cs*%5B-%2B*%2F%5D%7C%5B-%2B*%2F%5D%5Cs*%5Cw%2B(%5C.%5Cw%2B)*%5C.amount
const MONEY_MATH = /\.amount\s*[-+*/]|[-+*/]\s*\w+(\.\w+)*\.amount/;
// Acepta `#fff`, `#1a2b3c` y `rgb(0 0 0)`; rechaza `var(--color-ink)`.
// https://regex101.com/?regex=%23%5B0-9a-fA-F%5D%7B3%2C8%7D%5Cb%7Crgba%3F%5C(
const RAW_COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\(/;
// Acepta `fetch(` y `fetch (`; rechaza `prefetch` o `refetch`.
// https://regex101.com/?regex=(%5E%7C%5B%5E%5Cw.%5D)fetch%5Cs*%5C(
const FETCH_CALL = /(^|[^\w.])fetch\s*\(/;

describe('los archivos de los paquetes existen', () => {
  test.each(ALL)('%s', (rel) => {
    expect(existsSync(join(FRONTEND, rel))).toBe(true);
  });
});

describe('seguridad (RT-C7, RT-C10)', () => {
  test.each(ALL)('%s: sin console.*', (rel) => {
    expect(CONSOLE.test(code(rel))).toBe(false);
  });

  test.each(ALL)('%s: ningún literal que active el hook de secretos ni constantes con nombres vigilados', (rel) => {
    expect(HOOK_PATTERN.test(src(rel))).toBe(false);
    expect(WATCHED_CONST.test(src(rel))).toBe(false);
  });

  test.each([...PAGES, ...COMPONENTS])('%s: texto del servidor como texto (sin set:html ni innerHTML)', (rel) => {
    expect(src(rel)).not.toContain('set:html');
    expect(src(rel)).not.toContain('innerHTML');
  });

  test.each(PAGES)('%s: ningún dato personal ni el mensaje del servidor llega al HTML (sin .message ni .msg del error)', (rel) => {
    expect(SERVER_TEXT.test(code(rel))).toBe(false);
  });
});

describe('capas (RT-C8, CP-1)', () => {
  test.each(COMPONENTS)('%s: no importa de lib/server ni de astro:env, ni hace fetch (todo llega por props)', (rel) => {
    expect(code(rel)).not.toContain('lib/server');
    expect(code(rel)).not.toContain('astro:env');
    expect(FETCH_CALL.test(code(rel))).toBe(false);
  });

  test.each(FORMS)('%s: módulo puro (sin astro:env, lib/server, fetch ni almacenamiento)', (rel) => {
    const c = code(rel);
    ['astro:env', 'lib/server', '/server/', 'localStorage', 'sessionStorage', 'document.', 'window.'].forEach((w) => expect(c, w).not.toContain(w));
    expect(FETCH_CALL.test(c)).toBe(false);
  });

  test.each(PAGES)('%s: ruta dinámica que se pinta en el servidor, sin llamar a fetch ni a /bff desde el navegador', (rel) => {
    const c = code(rel);
    expect(c).toContain('export const prerender = false');
    expect(FETCH_CALL.test(c)).toBe(false);
    expect(c).not.toContain('/bff');
    expect(c).not.toContain('client:');
  });

  test.each(PAGES)('%s: usa los helpers compartidos de la compra (origen, formulario, sesión, PRG)', (rel) => {
    const c = code(rel);
    ['checkOrigin', 'readForm', 'requireSession', 'seeOther', 'apiFor'].forEach((fn) => expect(c, fn).toContain(fn));
  });

  test.each(PAGES)('%s: la entrada pasa por el analizador de lista cerrada del paquete', (rel) => {
    const parser = rel.includes('carrito') ? 'parseCartAction' : 'parseWishlistAction';
    expect(code(rel)).toContain(parser);
  });

  test.each(PAGES)('%s: la identidad sale de la sesión: no hay user_id ni customer_id en la página', (rel) => {
    expect(code(rel)).not.toContain('user_id');
    expect(code(rel)).not.toContain('customer_id');
  });
});

describe('importes del servidor (RN-09, CP-6)', () => {
  test.each([...PAGES, ...COMPONENTS])('%s: ninguna operación aritmética sobre importes ni sumas con reduce()', (rel) => {
    const c = code(rel);
    expect(MONEY_MATH.test(c)).toBe(false);
    expect(c).not.toContain('.reduce(');
  });
});

describe('maquetación (RT-C9, DESIGN §9)', () => {
  test.each(COMPONENTS)('%s: sin colores crudos y con protección contra el desbordamiento a 360 px', (rel) => {
    const c = src(rel);
    expect(RAW_COLOR.test(c)).toBe(false);
    expect(c).toContain('min-inline-size: 0');
    expect(c).toContain('overflow-wrap: anywhere');
  });

  test('la página del carrito pone las dos columnas solo desde 1280 px (literal en @media)', () => {
    expect(src(PAGES[NONE])).toContain('1280px');
  });
});
