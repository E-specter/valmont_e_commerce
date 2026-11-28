import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND, read } from '../helpers/css';

// T-151 · capas y seguridad del código fuente (RT-C7, RT-C8, RT-C10). Sin ejecutar nada: lectura de los archivos del paquete.
const PURCHASE = ['form', 'messages', 'errors', 'order-status'].map((n) => `src/lib/purchase/${n}.ts`);
const SERVER_ONE = ['src/lib/server/store.ts', 'src/islands/countdown.ts'];
const PACKAGE_FILES = [...PURCHASE, ...SERVER_ONE];
const NONE = 0;
// Normaliza CRLF (RT-C10): las pruebas que leen fuentes no dependen del fin de línea.
const src = (rel: string): string => read(rel).replaceAll('\r\n', '\n');
const code = (rel: string): string => src(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// Acepta una asignación de literal largo a un nombre vigilado, (literal de 8 o más caracteres tras `=` o `:`); no casa con un nombre sin esas palabras como `MSG_REQUEST_REUSED`.
// Es el patrón del hook .githooks/pre-commit (RT-C7). https://regex101.com/?regex=(api%5B_-%5D%3Fkey%7Csecret%7Cpassword%7Ctoken)%5B%22'%20%5D*%5B%3A%3D%5D%20*%5B%22'%5D%5B%5E%22'%5D%7B8%2C%7D%5B%22'%5D&flags=i
const HOOK_PATTERN = /(api[_-]?key|secret|password|token)["' ]*[:=] *["'][^"']{8,}["']/i;
// Acepta `const MSG_TOKEN_X = '…'` o `export const keyLabel = "…"`; rechaza `export function newKey()` (una función no es una constante de texto).
// https://regex101.com/?regex=const%5Cs%2B%5Cw*(key%7Csecret%7Cpassword%7Ctoken)%5Cw*%5Cs*(%3A%5B%5E%3D%5D%2B)%3F%3D%5Cs*%5B'%22%60%5D&flags=i
const CONST_WITH_WATCHED_NAME = /const\s+\w*(key|secret|password|token)\w*\s*(:[^=]+)?=\s*['"`]/i;
// Acepta `console.log(`, `console.error (`; rechaza `consoleX` o un comentario sin llamada.
// https://regex101.com/?regex=%5Cbconsole%5Cs*%5C.&flags=g
const CONSOLE = /\bconsole\s*\./;
// Acepta `e.msg` o `d.message`; rechaza `MSG_FORBIDDEN` o `messages`.
// https://regex101.com/?regex=%5C.(msg%7Cmessage)%5Cb
const SERVER_TEXT = /\.(msg|message)\b/;

describe('los archivos del paquete existen', () => {
  test.each(PACKAGE_FILES)('%s', (rel) => {
    expect(existsSync(join(FRONTEND, rel))).toBe(true);
  });
});

describe('RT-C8 · capas', () => {
  test.each(PURCHASE)('%s no importa astro:env ni lib/server', (rel) => {
    const text = code(rel);
    expect(text).not.toMatch(/astro:env/);
    expect(text).not.toMatch(/lib\/server|\.\.\/server\//);
  });

  test('lib/purchase/** (todo el directorio) no importa astro:env ni lib/server', () => {
    const files = walk(join(FRONTEND, 'src/lib/purchase')).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThanOrEqual(PURCHASE.length);
    const offenders = files.filter((f) => /astro:env|lib\/server|\.\.\/server\//.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  test('components/** e islands/** no importan de lib/server/** (grep de revisión vacío)', () => {
    const files = [...walk(join(FRONTEND, 'src/components')), ...walk(join(FRONTEND, 'src/islands'))].filter((f) => /\.(astro|ts)$/.test(f));
    expect(files.length).toBeGreaterThan(NONE);
    expect(files.filter((f) => /lib\/server/.test(readFileSync(f, 'utf8')))).toEqual([]);
  });

  test('lib/server/store.ts es el único módulo nuevo de servidor y reexporta de ./admin (no duplica)', () => {
    const text = code('src/lib/server/store.ts');
    expect(text).toMatch(/from\s+['"]\.\/admin['"]/);
    expect(text).toMatch(/seeOther/);
    expect(text).toMatch(/isUuid/);
    expect(text).not.toMatch(/function\s+seeOther|function\s+isUuid/);
  });

  test('order-status reexporta de lib/admin/status (no copia los estados ni los rótulos)', () => {
    const text = code('src/lib/purchase/order-status.ts');
    expect(text).toMatch(/from\s+['"]\.\.\/admin\/status['"]/);
    expect(text).not.toMatch(/pendiente_pago:\s*['"]Pendiente de pago['"]/);
  });

  test('lib/admin/** y lib/server/admin.ts no se editan: siguen sin importar nada de lib/purchase', () => {
    const files = [...walk(join(FRONTEND, 'src/lib/admin')), join(FRONTEND, 'src/lib/server/admin.ts')];
    expect(files.filter((f) => /lib\/purchase|\.\.\/purchase\//.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});

describe('RT-C7 · el hook de secretos pasa', () => {
  test.each(PACKAGE_FILES)('%s: ningún literal de 8 o más caracteres asignado a key/secret/password/token', (rel) => {
    expect(src(rel).split('\n').filter((l) => HOOK_PATTERN.test(l))).toEqual([]);
  });

  test.each(PACKAGE_FILES)('%s: ninguna constante de texto con key/secret/password/token en el nombre', (rel) => {
    expect(code(rel).split('\n').filter((l) => CONST_WITH_WATCHED_NAME.test(l))).toEqual([]);
  });
});

describe('RT-C10 · sin registro y sin texto del servidor', () => {
  test.each(PACKAGE_FILES)('%s no llama a console', (rel) => {
    expect(code(rel)).not.toMatch(CONSOLE);
  });

  test.each(['src/lib/purchase/errors.ts', 'src/lib/purchase/messages.ts'])('%s nunca lee `.msg` ni `.message` del servidor (RT-C6)', (rel) => {
    expect(code(rel)).not.toMatch(SERVER_TEXT);
  });
});

describe('islands/countdown.ts · reloj y navegación', () => {
  const text = (): string => code('src/islands/countdown.ts');

  test('mide con performance.now()', () => {
    expect(text()).toMatch(/performance\.now\s*\(/);
  });

  test('nunca la hora del cliente: ni Date ni Intl', () => {
    expect(text()).not.toMatch(/\bnew\s+Date\b|\bDate\s*\.|\bDate\s*\(/);
    expect(text()).not.toMatch(/\bIntl\b/);
  });

  test('no recarga ni navega la página', () => {
    expect(text()).not.toMatch(/location\s*\.\s*(reload|assign|replace|href)|history\s*\.|window\.open/);
  });

  test('no guarda nada en el navegador (RT-C10)', () => {
    expect(text()).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
  });
});
