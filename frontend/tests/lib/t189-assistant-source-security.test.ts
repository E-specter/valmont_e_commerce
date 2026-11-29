import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// T-189 · seguridad del widget como prueba de código fuente (SPEC R11, R18, §11.1, §11.9; STATUS «T-189 › Seguridad»): nada de HTML construido con texto
// ajeno, ningún secreto ni llamada directa al backend, el almacenamiento solo por `lib/assistant/store.ts`, sin framework y sin leer la sesión al renderizar.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const rel = (f: string): string => relative(FRONTEND, f).replaceAll('\\', '/');
const exists = (d: string): boolean => {
  try {
    return statSync(join(FRONTEND, d)).isDirectory();
  } catch {
    return false;
  }
};
const COMPONENTS = exists('src/components/assistant') ? walk(join(FRONTEND, 'src/components/assistant')) : [];
const ISLANDS = ['src/islands/assistant-core.ts', 'src/islands/assistant-widget.ts'];
const FILES = [...COMPONENTS.map(rel), ...ISLANDS];
const read = (f: string): string => readFileSync(join(FRONTEND, f), 'utf8');
/** Líneas de código: sin comentarios de línea ni de bloque iniciados al comienzo de la línea. */
const codeLines = (f: string): string[] => read(f).split('\n').filter((l) => !['//', '*', '/*'].some((c) => l.trim().startsWith(c)));
const hits = (needles: string[], files = FILES): string[] =>
  files.flatMap((f) => codeLines(f).flatMap((l, i) => needles.filter((n) => l.includes(n)).map((n) => `${f}:${i + 1} ${n}`)));

describe('CA-ASSISTANT-39 · R11: sin HTML construido con texto ajeno', () => {
  test('existen el componente y las dos islas', () => {
    expect(COMPONENTS.some((f) => f.endsWith('ChatWidget.astro'))).toBe(true);
    ISLANDS.forEach((f) => expect(() => read(f)).not.toThrow());
  });

  test('ningún innerHTML con contenido, outerHTML, insertAdjacentHTML, document.write, set:html, eval ni new Function', () => {
    const cleaned = (f: string): string => codeLines(f).join('\n').split("innerHTML = ''").join('').split('innerHTML = ""').join('').split('replaceChildren()').join('');
    const bad = ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'set:html', 'eval(', 'new Function', 'dangerouslySetInnerHTML'];
    const found = FILES.flatMap((f) => bad.filter((b) => cleaned(f).includes(b)).map((b) => `${f}: ${b}`));
    expect(found).toEqual([]);
  });

  test('el texto del modelo entra por textContent / createTextNode (la isla usa alguno de los dos)', () => {
    const island = read('src/islands/assistant-widget.ts');
    expect(island.includes('textContent') || island.includes('createTextNode')).toBe(true);
  });

  test('los enlaces a /relojes/ se forman tras isValidSlug', () => {
    const joined = ISLANDS.map(read).join('\n');
    expect(joined).toContain('isValidSlug');
    expect(joined).toContain('/relojes/');
  });
});

describe('seguridad y capas', () => {
  test('el widget solo habla con el cliente lib/api/assistant: ni fetch directo, ni /api/v1, ni Bearer, ni claves', () => {
    expect(hits(['fetch(', '/api/v1', 'API_BASE_URL', 'Authorization', 'Bearer', 'service_role', 'SUPABASE', 'OPENROUTER', 'sk-or-'])).toEqual([]);
  });

  test('el almacenamiento del navegador solo se toca a través de lib/assistant/store.ts', () => {
    expect(hits(['localStorage', 'sessionStorage', 'document.cookie', 'indexedDB'])).toEqual([]);
    expect(ISLANDS.map(read).join('\n')).toContain('lib/assistant/store');
  });

  test('sin framework de interfaz (isla TypeScript con elemento personalizado, D-AS9)', () => {
    expect(hits(["from 'react'", "from 'vue'", "from 'svelte'", "from 'preact'", "from 'solid-js'", "from 'lit'", "from 'alpinejs'", 'jquery'])).toEqual([]);
    expect(read('src/islands/assistant-widget.ts')).toContain('customElements.define');
  });

  test('las islas no importan código de servidor (lib/server, astro:env/server, node:)', () => {
    expect(hits(['lib/server', 'astro:env/server', "from 'node:", 'astro:middleware'], ISLANDS)).toEqual([]);
  });

  test('el componente no lee la sesión al renderizar (las páginas prerenderizadas siguen prerenderizadas, D-W2)', () => {
    expect(hits(['Astro.locals', 'Astro.cookies', 'Astro.request.headers', 'headerCounts', 'getSession', 'Astro.session'], COMPONENTS.map(rel))).toEqual([]);
    const layout = read('src/layouts/StoreLayout.astro');
    expect(layout).not.toContain('prerender');
  });

  test('el cierre de sesión borra el historial: se usa clearAllAssistantStorage o se borra por cuenta (clearHistory)', () => {
    const joined = ISLANDS.map(read).join('\n');
    expect(joined.includes('clearAllAssistantStorage') || joined.includes('clearHistory')).toBe(true);
  });

  test('ningún .astro del widget carga scripts de terceros ni recursos externos', () => {
    expect(hits(['http://', 'https://', '//cdn', 'is:inline'], COMPONENTS.filter((f) => f.endsWith('.astro')).map(rel))).toEqual([]);
  });

  test('el widget no está en layouts de ingreso, registro ni backoffice (código fuente)', () => {
    ['src/layouts/AuthLayout.astro', 'src/layouts/AdminLayout.astro'].forEach((f) => {
      expect(read(f)).not.toContain('ChatWidget');
      expect(read(f)).not.toContain('valmont-assistant');
    });
  });
});
