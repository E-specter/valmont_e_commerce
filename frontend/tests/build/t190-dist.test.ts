import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND, read } from '../helpers/css';
import { parseHtml } from '../helpers/render';

// T-190 · las páginas prerenderizadas no cambian (D-W2): /nosotros, /privacidad y /terminos siguen siendo HTML estático con el MISMO widget (sin producto
// ni entradas del asistente), y /cuenta y la ficha siguen siendo SSR (`prerender = false`). Parte de las pruebas lee el código fuente; la parte de `dist/`
// se omite sin build previo y el informe lo declara (no sustituye a la puerta `npm run build`).
const STATIC_PAGES = ['nosotros', 'privacidad', 'terminos'];
const SSR_PAGES = ['src/pages/cuenta/index.astro', 'src/pages/relojes/[slug].astro'];
const CLIENT = join(FRONTEND, 'dist', 'client');
const built = STATIC_PAGES.every((r) => existsSync(join(CLIENT, r, 'index.html')));
const ONE = 1;
const NONE = 0;
const html = (route: string): string => readFileSync(join(CLIENT, route, 'index.html'), 'utf8');
const widgetHtml = (page: string): string => page.match(/<valmont-assistant[\s\S]*?<\/valmont-assistant>/)?.[NONE] ?? '';

describe('T-190 · código fuente', () => {
  test.each(SSR_PAGES)('%s sigue siendo SSR (prerender = false)', (file) => {
    expect(read(file)).toMatch(/export const prerender = false;/);
  });

  test.each(STATIC_PAGES)('src/pages/%s.astro sigue prerenderizada y no usa las entradas ni assistantProduct', (page) => {
    const src = read(`src/pages/${page}.astro`);
    expect(src).not.toMatch(/prerender\s*=\s*false/);
    expect(src).not.toContain('AssistantEntry');
    expect(src).not.toContain('assistantProduct');
  });

  test('StoreLayout sigue sin conocer la entrada: solo recibe assistantProduct y lo pasa al widget', () => {
    const src = read('src/layouts/StoreLayout.astro');
    expect(src).not.toContain('AssistantEntry');
    expect(src).toMatch(/assistantProduct/);
  });
});

describe.skipIf(!built)('T-190 · build · páginas prerenderizadas', () => {
  test.each(STATIC_PAGES)('/%s: un solo <valmont-assistant>, sin datos de producto, y sin entradas al asistente en main', (route) => {
    const doc = parseHtml(html(route));
    expect(doc.querySelectorAll('valmont-assistant')).toHaveLength(ONE);
    const widget = doc.querySelector('valmont-assistant')!;
    expect(widget.getAttribute('data-product-slug')).toBeNull();
    expect(widget.getAttribute('data-product-name')).toBeNull();
    expect(doc.querySelectorAll('main [data-assistant-entry], main [data-assistant-open]')).toHaveLength(NONE);
    expect(doc.querySelector('main')?.textContent ?? '').not.toContain('Asistente VALMONT');
  });

  test('el marcado del widget es el mismo en las tres páginas prerenderizadas', () => {
    const [first, ...rest] = STATIC_PAGES.map((r) => widgetHtml(html(r)));
    expect(first.length).toBeGreaterThan(NONE);
    rest.forEach((w) => expect(w).toBe(first));
  });

  test('ni /cuenta ni las fichas se generan como HTML estático', () => {
    expect(existsSync(join(CLIENT, 'cuenta', 'index.html'))).toBe(false);
    const relojes = join(CLIENT, 'relojes');
    const statics = existsSync(relojes) ? readdirSync(relojes) : [];
    expect(statics, 'ninguna ficha prerenderizada').toEqual([]);
  });
});
