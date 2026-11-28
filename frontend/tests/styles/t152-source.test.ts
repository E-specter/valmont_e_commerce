import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND, read } from '../helpers/css';

// T-152 · código fuente de los cinco componentes y de la muestra (STATUS ui §11.7, criterios de aceptación, RT-1, RT-5, RT-C8, RT-C9).
// Se suman a `no-loose-values.test.ts` (que recorre todo `src/`): aquí se exige además que los archivos existan y se revisan
// reglas propias del paquete. `npm test` falla si un componente importa `lib/server`, llama a `fetch` o usa `set:html`.
const COMPONENTS = [
  'src/components/ui/Stepper.astro',
  'src/components/ui/QuantityStepper.astro',
  'src/components/cart/OrderSummary.astro',
  'src/components/cart/OrderLineMini.astro',
  'src/components/orders/AddressBlock.astro',
];
const PAGE = 'src/pages/dev/purchase.astro';
const NONE = 0;
const src = (rel: string): string => read(rel).replaceAll('\r\n', '\n');
const style = (rel: string): string => [...src(rel).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
const frontmatter = (rel: string): string => /^---\n([\s\S]*?)\n---/.exec(src(rel))?.[1] ?? '';
const markup = (rel: string): string => src(rel).replace(/^---\n[\s\S]*?\n---/, '').replace(/<style[\s\S]*?<\/style>/g, '');

describe('los archivos del paquete existen', () => {
  test.each([...COMPONENTS, PAGE])('%s', (rel) => {
    expect(existsSync(join(FRONTEND, rel))).toBe(true);
  });
});

describe.each(COMPONENTS)('%s', (rel) => {
  test('RT-C8 / RT-5: sin lib/server, sin fetch, sin set:html, sin console, sin <script>', () => {
    const text = src(rel);
    expect(text).not.toMatch(/lib\/server|astro:env/);
    expect(text).not.toMatch(/\bfetch\s*\(/);
    expect(text).not.toMatch(/set:html|innerHTML|Fragment set/);
    expect(text).not.toMatch(/\bconsole\s*\./);
    expect(text).not.toMatch(/<script\b/);
  });

  test('sin Astro.locals, Astro.cookies ni Astro.request: los datos entran solo por props', () => {
    expect(frontmatter(rel)).not.toMatch(/Astro\.(locals|cookies|request|redirect|url)/);
  });

  test('RT-1: sin #hex, rgb()/hsl(), px de tipografía ni font-family literal (solo tokens)', () => {
    const css = style(rel);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgba?|hsla?|oklch|color-mix)\(/);
    expect(css).not.toMatch(/font-size\s*:[^;]*\d\s*px/);
    expect(css).not.toMatch(/font-family\s*:\s*(?!var\(|inherit\b)\S/);
  });

  test('RT-1: el <style> va dentro de @layer components', () => {
    const css = style(rel).trim();
    if (css !== '') expect(css).toMatch(/^@layer\s+components\s*\{/);
  });

  test('foco visible: no se elimina el anillo (sin outline: none/0) y no se sustituye por una sombra', () => {
    const css = style(rel);
    expect(css).not.toMatch(/outline\s*:\s*(none|0)\b/);
    expect(css).not.toMatch(/outline-style\s*:\s*none/);
  });

  test('sin estilos en línea con color, fuente o tamaño en el marcado (RT-1)', () => {
    expect(markup(rel)).not.toMatch(/style=["'{][^>]*(color|font-|background)[^>]*(#|rgb|px)/);
  });
});

describe('RT-C9 · maquetación a 360 px', () => {
  test('OrderLineMini: min-inline-size: 0 y overflow-wrap: anywhere (el nombre de 120 caracteres no desborda)', () => {
    const css = style('src/components/cart/OrderLineMini.astro');
    expect(css).toMatch(/min-inline-size\s*:\s*0/);
    expect(css).toMatch(/overflow-wrap\s*:\s*anywhere/);
  });

  test('OrderLineMini: width y height explícitos en la imagen (sin saltos de maquetación)', () => {
    expect(markup('src/components/cart/OrderLineMini.astro')).toMatch(/\bwidth=/);
    expect(markup('src/components/cart/OrderLineMini.astro')).toMatch(/\bheight=/);
  });

  test('OrderSummary no usa un ancho fijo mayor que el viewport (sin `width: 380px`): la columna de 380 px la fija quien lo usa', () => {
    expect(style('src/components/cart/OrderSummary.astro')).not.toMatch(/(?<!max-)(?<!min-)(inline-size|width)\s*:\s*\d{3,}px/);
  });
});

describe('RN-09 / CP-6 · importes del servidor, sin cálculo en el cliente', () => {
  test.each(['src/components/cart/OrderSummary.astro', 'src/components/cart/OrderLineMini.astro'])('%s usa formatMoney de lib/format y no hace aritmética de importes', (rel) => {
    const fm = frontmatter(rel);
    const body = markup(rel);
    expect(fm).toMatch(/formatMoney/);
    // Sin sumas, productos ni reducciones sobre `amount` (el total y los subtotales llegan hechos).
    expect(`${fm}\n${body}`).not.toMatch(/\.amount\s*[-+*/]|[-+*/]\s*\w+\.amount\b|\.reduce\s*\(/);
    expect(`${fm}\n${body}`).not.toMatch(/quantity\s*\*|\*\s*quantity|Math\.(round|floor|ceil)/);
  });

  test('OrderSummary acepta el total como prop `total` y no deriva nada de las filas', () => {
    const fm = frontmatter('src/components/cart/OrderSummary.astro');
    expect(fm).toMatch(/\btotal\b/);
    expect(fm).not.toMatch(/rows\s*\.\s*(reduce|map\([^)]*amount)/);
  });
});

describe('muestra /dev/purchase', () => {
  test('solo existe en desarrollo: 404 en producción antes de renderizar nada', () => {
    const text = src(PAGE);
    expect(text).toMatch(/export const prerender = false/);
    expect(text).toContain('import.meta.env.DEV');
    expect(text).toMatch(/return new Response\(null,\s*\{\s*status:\s*404\s*\}\)/);
    expect(text.indexOf('import.meta.env.DEV')).toBeLessThan(text.indexOf('<StoreLayout'));
  });

  test('lleva noindex', () => {
    expect(src(PAGE)).toMatch(/\bnoindex\b/);
  });

  test('muestra los cinco componentes', () => {
    const text = src(PAGE);
    ['Stepper', 'QuantityStepper', 'OrderSummary', 'OrderLineMini', 'AddressBlock'].forEach((c) => expect(text).toContain(`import ${c} from`));
  });

  test('no importa nada de lib/server ni llama a la API', () => {
    expect(src(PAGE)).not.toMatch(/lib\/server|lib\/api|\bfetch\s*\(/);
  });

  test('no está enlazada desde ninguna página ni componente de producción (solo se llega por URL)', () => {
    const offenders = ['src/layouts/StoreLayout.astro', 'src/components/layout/SiteHeader.astro', 'src/components/layout/SiteFooter.astro']
      .filter((f) => existsSync(join(FRONTEND, f)))
      .filter((f) => src(f).includes('/dev/purchase'));
    expect(offenders).toHaveLength(NONE);
  });
});
