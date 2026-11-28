import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { loginUrl } from '../../src/lib/login-url';
import { loginUrl as viaGuard } from '../../src/lib/server/guard';
import { FRONTEND } from '../helpers/css';

// T-172 (N-16) · `loginUrl` vive en lib/login-url.ts (puro); guard.ts la reexporta; WishlistHeart la importa de ahí y ya no la duplica.
// Este archivo NO simula `astro:env`: importar lib/login-url sin el entorno ya prueba que es puro.
const NONE = 0;
const mentions = (src: string, words: string[]): boolean => words.some((w) => src.includes(w));
const isCode = (f: string): boolean => f.endsWith('.astro') || f.endsWith('.ts');
const read = (rel: string): string => readFileSync(join(FRONTEND, rel), 'utf8');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
// Origen de cada importación o reexportación: "import { x } from './a'" y "export { x } from './a'" dan './a'.
// Probar: https://regex101.com/?flavor=javascript&regex=%5E%5Cs*(%3F%3Aimport%7Cexport)%5B%5E%3B%5D*%3F%5Cbfrom%5Cs*%5B%27%22%5D(%5B%5E%27%22%5D%2B)%5B%27%22%5D&flags=gm
const SPECIFIER = /^\s*(?:import|export)[^;]*?\bfrom\s*['"]([^'"]+)['"]/gm;
const specifiers = (src: string): string[] => [...src.matchAll(SPECIFIER)].map((m) => m[1]);
// La fórmula de loginUrl en un archivo: "next=${encodeURIComponent(url.pathname + url.search" casa; "next=${encodeURIComponent(safe)}" no.
// Probar: https://regex101.com/?flavor=javascript&regex=next%3D%5C%24%5C%7BencodeURIComponent%5C(%5Cs*%5B%5Cw.%5D%2B%5C.pathname%5Cs*%2B%5Cs*%5B%5Cw.%5D%2B%5C.search&flags=
const FORMULA = /next=\$\{encodeURIComponent\(\s*[\w.]+\.pathname\s*\+\s*[\w.]+\.search/;
/** La fórmula de antes de T-172 (guard.ts), como referencia. */
const legacy = (url: URL): string => `/ingresar?next=${encodeURIComponent(url.pathname + url.search)}`;

const URLS = [
  'http://t.test/carrito',
  'http://t.test/carrito?a=1&b=2',
  'http://t.test/cuenta/lista-de-deseos',
  'http://t.test/relojes?category=clasica&page=2',
  'http://t.test/relojes/tourbillon-aurora',
  'http://t.test/',
  'http://t.test/buscar?q=reloj%20de%20pared&x=%C3%B1',
  'http://t.test/cuenta?x=1&next=//evil.com',
  'http://t.test/a%20b/c?d=e#fragmento',
  'http://t.test/p?next=%2F%2Fevil.com&u=https://evil.example',
  'https://otro.test:8443/checkout?step=2',
];

describe('loginUrl (lib/login-url.ts)', () => {
  test.each(URLS)('%s → igual que la fórmula anterior', (raw) => {
    expect(loginUrl(new URL(raw))).toBe(legacy(new URL(raw)));
  });

  test('valores concretos conocidos', () => {
    expect(loginUrl(new URL('http://t.test/carrito?a=1&b=2'))).toBe('/ingresar?next=%2Fcarrito%3Fa%3D1%26b%3D2');
    expect(loginUrl(new URL('http://t.test/cuenta'))).toBe('/ingresar?next=%2Fcuenta');
    expect(loginUrl(new URL('http://t.test/'))).toBe('/ingresar?next=%2F');
  });

  test.each(URLS)('%s → el destino es interno y el `next` se recupera tal cual (sin fragmento ni origen)', (raw) => {
    const u = new URL(raw);
    const out = new URL(loginUrl(u), 'http://t.test');
    expect(out.origin).toBe('http://t.test');
    expect(out.pathname).toBe('/ingresar');
    expect(out.searchParams.get('next')).toBe(u.pathname + u.search);
    expect(loginUrl(u).startsWith('//')).toBe(false);
  });

  test('`guard.ts` la reexporta: es la misma función', () => {
    expect(viaGuard).toBe(loginUrl);
  });
});

describe('capas (RT-C8)', () => {
  test('lib/login-url.ts no importa astro:env, lib/server ni nada del servidor; sin dependencias', () => {
    const src = read('src/lib/login-url.ts');
    expect(mentions(src, ['astro:env', 'lib/server', './server/', '../server/'])).toBe(false);
    expect(mentions(src, ['process.env', 'import.meta.env'])).toBe(false);
    expect(specifiers(src).filter((s) => !s.startsWith('node:'))).toEqual([]);
  });

  test('guard.ts reexporta desde ../login-url y ya no define la función', () => {
    const src = read('src/lib/server/guard.ts');
    expect(specifiers(src)).toContain('../login-url');
    expect(src).not.toContain('function loginUrl');
    expect(src).not.toContain('/ingresar?next=');
  });

  test('WishlistHeart importa loginUrl de lib/login-url y no repite la fórmula ni importa lib/server', () => {
    const src = read('src/components/catalog/WishlistHeart.astro');
    expect(specifiers(src)).toContain('../../lib/login-url');
    expect(src).not.toContain('/ingresar?next=');
    expect(src).not.toContain('lib/server');
  });

  test('en todo src/ la fórmula de loginUrl vive solo en lib/login-url.ts', () => {
    const files = walk(join(FRONTEND, 'src')).filter(isCode);
    const holders = files.filter((f) => FORMULA.test(readFileSync(f, 'utf8')));
    expect(holders.map((f) => f.replaceAll('\\', '/').split('/src/')[1])).toEqual(['lib/login-url.ts']);
  });

  test('components/** e islands/** no importan de lib/server/** (grep de revisión vacío)', () => {
    const files = [...walk(join(FRONTEND, 'src/components')), ...walk(join(FRONTEND, 'src/islands'))].filter(isCode);
    expect(files.length).toBeGreaterThan(NONE);
    expect(files.filter((f) => readFileSync(f, 'utf8').includes('lib/server'))).toEqual([]);
  });
});
