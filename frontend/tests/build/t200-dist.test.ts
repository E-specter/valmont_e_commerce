import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND } from '../helpers/css';

// T-200 (b) · resultado de `npm run build`: el script de BaseLayout llega a las páginas ya empaquetado, pequeño y sin red.
// Se mira una página prerenderizada (su script va en línea). Sin build previo se omite y el informe lo declara.
const CLIENT = join(FRONTEND, 'dist', 'client');
const PAGES = ['nosotros', 'privacidad', 'terminos'];
const built = PAGES.every((p) => existsSync(join(CLIENT, p, 'index.html')));
const ONE = 1;
const MAX_SCRIPT_BYTES = 1024;
// Cada <script type="module"> en línea: "<script type=\"module\">var e=1;</script>" casa; un <script src=…> no.
// Probar: https://regex101.com/?flavor=javascript&regex=%3Cscript%20type%3D%22module%22%3E(%5B%5Cs%5CS%5D*%3F)%3C%5C%2Fscript%3E&flags=g
const INLINE_MODULE = /<script type="module">([\s\S]*?)<\/script>/g;
// Red, otros almacenes, cookies o identidad: "fetch(" y "document.cookie" casan; "localStorage" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cbfetch%5C(%7CXMLHttpRequest%7CsendBeacon%7CsessionStorage%7Cdocument%5C.cookie%7Caccount_tag%7Cuser_id&flags=
const FORBIDDEN = /\bfetch\(|XMLHttpRequest|sendBeacon|sessionStorage|document\.cookie|account_tag|user_id/;

// Rutas del API del servidor: "/bff/x" y "/api/v1/cart" casan; "/salir" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5C%2Fbff%7C%5C%2Fapi%5C%2Fv1&flags=
const API_PATHS = /\/bff|\/api\/v1/;

const html = (page: string): string => readFileSync(join(CLIENT, page, 'index.html'), 'utf8');
// Tras T-189 el módulo hoja `storage-keys` lo comparten el widget y BaseLayout, y Vite lo saca a un chunk:
// el script de BaseLayout llega como archivo `BaseLayout.astro_astro_type_script_*.js` que importa ese chunk.
// "/_astro/BaseLayout.astro_astro_type_script_index_0_lang.Ab1.js" casa; "/_astro/ChatWidget.astro_…js" no.
// Probar: https://regex101.com/?flavor=javascript&regex=src%3D%22(%5C%2F_astro%5C%2FBaseLayout%5B%5E%22%5D*%5C.js)%22&flags=g
const LAYOUT_SRC = /src="(\/_astro\/BaseLayout[^"]*\.js)"/g;
// Imports estáticos relativos de un chunk: `import{n as e}from"./storage-keys.Cu1.js"` casa.
// Probar: https://regex101.com/?flavor=javascript&regex=from%22%5C.%5C%2F(%5B%5E%22%5D%2B)%22&flags=g
const STATIC_IMPORT = /from\s*["'`]\.\/([^"'`]+)["'`]/g;

/** Código del script de cierre de sesión (en línea o por archivo) y sus chunks importados, transitivamente. */
const logoutGraph = (page: string): { files: string[]; code: string } => {
  const doc = html(page);
  const inline = [...doc.matchAll(INLINE_MODULE)].map((m) => m[ONE]).filter((s) => s.includes('/salir'));
  const external = [...doc.matchAll(LAYOUT_SRC)].map((m) => m[ONE]);
  const entries = [...inline.map((code) => ({ file: 'inline', code })), ...external.map((src) => ({ file: src, code: readFileSync(join(CLIENT, src), 'utf8') }))];
  expect(entries).toHaveLength(ONE); // exactamente un script de cierre de sesión por página
  const files = [entries[0].file];
  let code = entries[0].code;
  const pending = [...code.matchAll(STATIC_IMPORT)].map((m) => m[ONE]);
  while (pending.length > 0) {
    const name = pending.pop() as string;
    if (files.includes(name)) continue;
    const chunk = readFileSync(join(CLIENT, '_astro', name), 'utf8');
    files.push(name);
    code += `
${chunk}`;
    pending.push(...[...chunk.matchAll(STATIC_IMPORT)].map((m) => m[ONE]));
  }
  return { files, code };
};

describe.skipIf(!built)('dist de T-200: el script de cierre de sesión de BaseLayout', () => {
  test.each(PAGES)('/%s lleva exactamente un script que escucha `submit`, apunta a /salir y borra valmont.assistant.*', (page) => {
    const { code } = logoutGraph(page);
    expect(code).toContain('submit');
    expect(code).toContain('/salir');
    expect(code).toContain('valmont.assistant.');
  });

  test.each(PAGES)('/%s: el script (con sus chunks) es diminuto y no usa red, cookies ni identidad', (page) => {
    const { code } = logoutGraph(page);
    expect(code.length).toBeLessThan(MAX_SCRIPT_BYTES);
    expect(code).not.toMatch(FORBIDDEN);
  });

  test.each(PAGES)('/%s: no arrastra el cliente del API (ni store.ts): solo el script y el chunk storage-keys, sin rutas /api ni /bff', (page) => {
    const { files, code } = logoutGraph(page);
    expect(code).not.toMatch(API_PATHS);
    expect(files).toHaveLength(2);
    expect(files[1]).toMatch(/^storage-keys\./);
  });
});
