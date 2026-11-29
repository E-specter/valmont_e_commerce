import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { isValidSlug } from '../../src/lib/assistant/slug';
// El comparador de prioridad de rutas de Astro (el que ordena `bff/[...path]` frente a `bff/assistant/[...path]`).
import { routeComparator } from '../../node_modules/astro/dist/core/routing/priority.js';
import { getParts } from '../../node_modules/astro/dist/core/routing/parts.js';
import { FakeServer, ORIGIN, SESSION, fakeCookies } from '../helpers/t126';

// T-188 · seguridad como prueba de código fuente y de enrutado: isValidSlug, sin innerHTML en el cliente, el token fuera del
// navegador, el `/bff` genérico intacto y la ruta del asistente que gana (H-A3).
const h = vi.hoisted(() => ({ api: 'http://127.0.0.1:1' }));
vi.mock('astro:env/server', () => ({
  get API_BASE_URL() {
    return h.api;
  },
  SUPABASE_URL: 'http://sb.test',
  SUPABASE_ANON_KEY: 'anon-value-for-tests',
}));

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = join(FRONTEND, 'src');
const read = (rel: string) => readFileSync(join(FRONTEND, rel), 'utf8');
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const rel = (f: string) => relative(FRONTEND, f).replaceAll('\\', '/');
// Quita comentarios para no dar falsos positivos con la documentación.
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const ROUTE = 'src/pages/bff/assistant/[...path].ts';
const GENERIC = 'src/pages/bff/[...path].ts';
const CLIENT_FILES = ['src/lib/api/assistant.ts', 'src/lib/assistant/types.ts', 'src/lib/assistant/store.ts', 'src/lib/assistant/slug.ts', 'src/lib/assistant/notice.ts', 'src/lib/assistant/storage-keys.ts'];

describe('isValidSlug: ^[a-z0-9-]{1,100}$', () => {
  test.each(['a', '0', '-', 'demo-automatico-001', 'valmont-aurora', 'a'.repeat(100), '1-2-3'])('acepta %j', (s) => {
    expect(isValidSlug(s)).toBe(true);
  });

  test.each([
    '', 'a'.repeat(101), 'Demo', 'DEMO-1', 'a b', ' a', 'a ', 'a_b', 'a.b', 'a/b', '/a', '../x', '..', '.', 'a\\b', 'a?x', 'a#x', 'a%2fb', 'a%00',
    'a\n', '\na', 'a\r\nb', 'a\u0000', 'a\t', 'ñ', 'café', 'ａｂｃ', 'a​', 'а-b' /* a cirílica */, '<script>', '"><img src=x onerror=alert(1)>',
    'javascript:alert(1)', 'data:text/html,x', 'http://evil.test', '//evil.test', 'a;b', 'a,b', "a'b", 'a"b', 'a<b', 'a>b', 'a&b', 'a=b',
  ])('rechaza %j', (s) => {
    expect(isValidSlug(s)).toBe(false);
  });

  test.each([undefined, null, 7, {}, [], ['a'], true, Symbol('a')])('un valor que no es texto (%s) → false y no lanza', (v) => {
    expect(() => isValidSlug(v as never)).not.toThrow();
    expect(isValidSlug(v as never)).toBe(false);
  });

  test('un objeto con toString "válido" no engaña a la validación', () => {
    expect(isValidSlug({ toString: () => 'abc' } as never)).toBe(false);
  });
});

describe('ningún texto del modelo llega a innerHTML (R11, LLM05)', () => {
  const FILES = [...CLIENT_FILES, ROUTE];
  const DANGEROUS = /\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function\s*\(|set:html|dangerouslySetInnerHTML|createContextualFragment|DOMParser|\.srcdoc|setAttribute\(\s*['"]on/i;

  test.each(FILES)('%s: sin innerHTML, outerHTML, insertAdjacentHTML, document.write, eval ni new Function', (f) => {
    expect(code(read(f))).not.toMatch(DANGEROUS);
  });

  test.each(FILES)('%s: sin console.* ni debugger (no se registra contenido de chats)', (f) => {
    expect(code(read(f))).not.toMatch(/\bconsole\.\w+|\bdebugger\b/);
  });

  test('todo lo nuevo de lib/assistant y lib/api/assistant está cubierto por esta lista', () => {
    const present = [...walk(join(SRC, 'lib/assistant')), join(SRC, 'lib/api/assistant.ts')].map(rel).sort();
    expect(present).toEqual([...CLIENT_FILES].sort());
  });
});

describe('el token y el entorno del servidor no llegan al navegador', () => {
  test.each(CLIENT_FILES)('%s: no importa lib/server, astro:env ni lee el entorno', (f) => {
    const c = code(read(f));
    expect(c).not.toMatch(/lib\/server|astro:env|import\.meta\.env|process\.env|API_BASE_URL|SUPABASE/);
  });

  test.each(CLIENT_FILES)('%s: sin Authorization, Bearer, access_token ni cookies', (f) => {
    expect(code(read(f))).not.toMatch(/Authorization|Bearer|access_?token|refresh_?token|document\.cookie|sb-.*-auth/i);
  });

  test.each(CLIENT_FILES)('%s: sin URL del backend ni claves escritas en el código', (f) => {
    expect(code(read(f))).not.toMatch(/127\.0\.0\.1|localhost|:8000|\/api\/v1|eyJ[A-Za-z0-9_-]{10,}/);
  });

  test('el cliente solo habla con /bff/assistant (misma web), nunca con otro destino', () => {
    const c = code(read('src/lib/api/assistant.ts'));
    const urls = [...c.matchAll(/['"`](\/bff[^'"`]*|https?:[^'"`]*)['"`]/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => !u.startsWith('/bff/assistant'))).toEqual([]);
  });

  test('el almacén solo usa localStorage (no sessionStorage, IndexedDB ni cookies)', () => {
    const c = code(read('src/lib/assistant/store.ts'));
    expect(c).not.toMatch(/sessionStorage|indexedDB|document\.cookie|caches\./);
    expect(c).toMatch(/localStorage/);
  });

  test('T-200 · el módulo hoja de borrado solo usa localStorage y solo toca la familia valmont.assistant.', () => {
    const c = code(read('src/lib/assistant/storage-keys.ts'));
    expect(c).not.toMatch(/sessionStorage|indexedDB|document\.cookie|caches\.|fetch\(/);
    expect(c).toMatch(/localStorage/);
    expect(c).toContain("'valmont.assistant.'");
  });

  test('la ruta fija prerender=false, redirect manual y no reenvía Set-Cookie ni cabeceras del cliente', () => {
    const c = code(read(ROUTE));
    expect(c).toMatch(/export const prerender\s*=\s*false/);
    expect(c).toMatch(/redirect:\s*['"]manual['"]/);
    expect(c).not.toMatch(/['"]set-cookie['"]/i);
    expect(c).not.toMatch(/\.\.\.\s*request\.headers|new Headers\(\s*request|Object\.fromEntries\(\s*request\.headers|upstream\.headers\)|\.\.\.\s*upstream\.headers/);
    expect(c).not.toMatch(/console\./);
    expect(c).toMatch(/export const ALL\b/);
  });

  test('la ruta sale solo hacia API_BASE_URL + /api/v1/assistant/', () => {
    const c = code(read(ROUTE));
    expect(c).toMatch(/API_BASE_URL/);
    expect(c).toMatch(/\/api\/v1\/assistant\//);
  });
});

describe('H-A3: el /bff genérico no captura /bff/assistant/** y su lista no cambia', () => {
  const compare = routeComparator as unknown as (a: unknown, b: unknown) => number;
  const asRoute = (file: string) => {
    const segments = file
      .replace(/^src\/pages\//, '')
      .replace(/\.ts$/, '')
      .split('/')
      .map((s) => getParts(s, file));
    return { route: `/${file}`, segments, type: 'endpoint' as const };
  };

  test('el comparador de rutas de Astro pone assistant/[...path] antes que [...path]', () => {
    const sorted = [asRoute(GENERIC), asRoute(ROUTE)].sort(compare);
    expect(sorted.map((r) => r.route)).toEqual([`/${ROUTE}`, `/${GENERIC}`]);
    expect([asRoute(ROUTE), asRoute(GENERIC)].sort(compare).map((r) => r.route)).toEqual([`/${ROUTE}`, `/${GENERIC}`]);
  });

  test('ambos archivos existen y son endpoints no prerenderizados', () => {
    for (const f of [GENERIC, ROUTE]) expect(code(read(f))).toMatch(/export const prerender\s*=\s*false/);
  });

  test('la lista permitida del /bff genérico sigue siendo exactamente cart|wishlist|orders', () => {
    const c = code(read(GENERIC));
    expect(c).toContain('const ALLOWED = /^(cart|wishlist|orders)(\\/[^/]+)*$/;');
    expect(c).not.toMatch(/assistant/i);
  });

  test.each(['assistant', 'assistant/state', 'assistant/messages', 'assistant/taste/export', 'assistant/conversation'])(
    'si el genérico recibiera %j, lo rechaza con 404 sin llamar al backend',
    async (path) => {
      const backend = await new FakeServer().start();
      h.api = backend.base;
      try {
        const { ALL } = await import('../../src/pages/bff/[...path]');
        const url = new URL(`${ORIGIN}/bff/${path}`);
        const res = (await ALL({ request: new Request(url), url, params: { path }, locals: { session: SESSION, supabase: {} }, cookies: fakeCookies() } as never)) as Response;
        expect(res.status).toBe(404);
        expect(backend.seen).toHaveLength(0);
      } finally {
        await backend.stop();
      }
    },
  );
});
