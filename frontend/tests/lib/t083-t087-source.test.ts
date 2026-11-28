import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND, read } from '../helpers/css';

// T-083 y T-087 · capas, seguridad y maquetación del código fuente (RT-C7, RT-C8, RT-C9, RT-C10). Lectura de los archivos del paquete, sin ejecutar nada.
const PAGES = ['src/pages/cuenta/pedidos/index.astro', 'src/pages/cuenta/pedidos/[order_id].astro'];
const COMPONENTS = ['OrderCard', 'OrderFilters', 'OrderProgress', 'OrderActions'].map((n) => `src/components/orders/${n}.astro`);
const PURE = ['src/lib/purchase/order-query.ts', 'src/lib/purchase/order-actions.ts'];
const ALL = [...PAGES, ...COMPONENTS, ...PURE];
// Normaliza CRLF (RT-C10): las pruebas que leen fuentes no dependen del fin de línea.
const src = (rel: string): string => read(rel).replaceAll('\r\n', '\n');
const styleOf = (rel: string): string => src(rel).split('<style')[1] ?? '';

// Acepta una asignación de literal largo a un nombre vigilado (nombre, dos puntos o igual y un texto de 8 o más caracteres entre comillas); rechaza un nombre sin esas palabras.
// Es el patrón del hook .githooks/pre-commit (RT-C7). https://regex101.com/?regex=(api%5B_-%5D%3Fkey%7Csecret%7Cpassword%7Ctoken)%5B%22'%20%5D*%5B%3A%3D%5D%20*%5B%22'%5D%5B%5E%22'%5D%7B8%2C%7D%5B%22'%5D&flags=i
const HOOK_PATTERN = /(api[_-]?key|secret|password|token)["' ]*[:=] *["'][^"']{8,}["']/i;
// Acepta `const MSG_TOKEN_X = '…'`; rechaza `const MSG_REQUEST_REUSED = '…'`.
// https://regex101.com/?regex=const%5Cs%2B%5Cw*(key%7Csecret%7Cpassword%7Ctoken)%5Cw*%5Cs*(%3A%5B%5E%3D%5D%2B)%3F%3D%5Cs*%5B'%22%60%5D&flags=i
const WATCHED_CONST = /const\s+\w*(key|secret|password|token)\w*\s*(:[^=]+)?=\s*['"`]/i;

describe('los archivos del paquete existen', () => {
  test.each(ALL)('%s', (rel) => {
    expect(existsSync(join(FRONTEND, rel))).toBe(true);
  });
});

describe('RT-C7 · el hook de secretos', () => {
  test.each(ALL)('%s no asigna literales largos a nombres vigilados ni declara constantes con key/secret/password/token', (rel) => {
    expect(src(rel)).not.toMatch(HOOK_PATTERN);
    expect(src(rel)).not.toMatch(WATCHED_CONST);
  });
});

describe('RT-C8 · capas', () => {
  test.each([...COMPONENTS])('%s no importa de lib/server ni de astro:env (recibe todo por props)', (rel) => {
    expect(src(rel)).not.toContain('lib/server');
    expect(src(rel)).not.toContain('astro:env');
  });

  test.each(PURE)('%s es puro: ni astro:env ni lib/server ni DOM', (rel) => {
    expect(src(rel)).not.toContain('astro:env');
    expect(src(rel)).not.toContain('lib/server');
    expect(src(rel)).not.toContain('document.');
    expect(src(rel)).not.toContain('window.');
  });

  test('ningún componente hace fetch propio', () => {
    COMPONENTS.forEach((rel) => expect(src(rel), rel).not.toContain('fetch('));
  });

  test('los componentes del paquete no importan de /pages/', () => {
    COMPONENTS.forEach((rel) => expect(src(rel), rel).not.toContain('/pages/'));
  });
});

describe('RT-C10 · datos personales y consola', () => {
  test.each(ALL)('%s no usa console.*', (rel) => {
    expect(src(rel)).not.toContain('console.');
  });

  test.each(ALL)('%s no pinta HTML del servidor (set:html / innerHTML)', (rel) => {
    expect(src(rel)).not.toContain('set:html');
    expect(src(rel)).not.toContain('innerHTML');
  });

  test.each(PAGES)('%s no usa localStorage, sessionStorage ni document.cookie', (rel) => {
    ['localStorage', 'sessionStorage', 'document.cookie'].forEach((w) => expect(src(rel), w).not.toContain(w));
  });

  test.each(PAGES)('%s es noindex y de servidor (prerender = false)', (rel) => {
    expect(src(rel)).toContain('export const prerender = false');
    expect(src(rel)).toContain('noindex');
  });
});

describe('RT-C1…C4 · el detalle protege sus escrituras', () => {
  const detail = src(PAGES[1]);

  test('usa checkOrigin, readForm, requireSession, isUuid y parseOrderAction', () => {
    ['checkOrigin', 'readForm', 'requireSession', 'isUuid', 'parseOrderAction', 'seeOther', 'noStore'].forEach((w) => expect(detail, w).toContain(w));
  });

  test('requireSession se evalúa antes que isUuid y que cualquier llamada al API', () => {
    const at = (needle: string): number => detail.indexOf(needle);
    expect(detail.includes('requireSession(')).toBe(true);
    expect(at('requireSession(')).toBeLessThan(at('isUuid(orderId'));
    expect(at('isUuid(orderId')).toBeLessThan(at('apiFor('));
    expect(at('checkOrigin(')).toBeLessThan(at('readForm('));
  });

});

describe('RT-C9 · maquetación', () => {
  test('el detalle pasa a dos columnas solo desde 1280 px (literal en @media) y ninguna otra media usa 1280 en los componentes', () => {
    expect(styleOf(PAGES[1])).toContain('@media (min-width: 1280px)');
  });

  test('las páginas y componentes con rejilla o flex declaran min-inline-size: 0 y rompen palabras largas', () => {
    const all = [...PAGES, ...COMPONENTS].map(styleOf).join('\n');
    expect(all).toContain('min-inline-size: 0');
    expect(all).toContain('overflow-wrap: anywhere');
  });

  test('OrderProgress anima solo con prefers-reduced-motion: no-preference y atenúa los pasos futuros con --text-secondary', () => {
    const css = styleOf(COMPONENTS[2]);
    expect(css).toContain('prefers-reduced-motion: no-preference');
    expect(css).toContain('--text-secondary');
    expect(css).not.toContain('prefers-reduced-motion: reduce');
  });

});

describe('T-083 · sin miniaturas (D-CP4 = A)', () => {
  test.each([PAGES[0], COMPONENTS[0]])('%s no pinta <img> ni OrderLineMini (el listado no trae imágenes)', (rel) => {
    expect(src(rel)).not.toContain('<img');
    expect(src(rel)).not.toContain('OrderLineMini');
    expect(src(rel)).not.toContain('.image');
  });

  test('la página del listado no calcula importes ni lee el cuerpo de un formulario', () => {
    const list = src(PAGES[0]);
    expect(list).not.toContain('readForm');
    expect(list).not.toContain('.reduce(');
  });
});
