import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { FRONTEND } from '../helpers/css';

// T-167 · resultado de `npm run build`: Chart.js viaja en UN chunk que solo carga la isla de /admin/reportes.
// Ninguna otra página (prerenderizada o SSR) ni otro paquete de cliente lo referencia. Sin build previo se omite y el informe lo declara.
const CLIENT = join(FRONTEND, 'dist', 'client');
const SERVER = join(FRONTEND, 'dist', 'server');
const ASTRO = join(CLIENT, '_astro');
const built = existsSync(ASTRO) && existsSync(SERVER);
const NONE = 0;
const ONE = 1;
const KIB = 1024;
const MIN_CHART_BYTES = 100 * KIB;
const MAX_GZIP_KIB = 60;
const TEXT = /\.(html|js|mjs|css|json|txt|map)$/;

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const read = (f: string): string => readFileSync(f, 'utf8');
const names = (files: string[]): string[] => files.map((f) => f.slice(FRONTEND.length + ONE).replaceAll('\\', '/')).sort();

describe.skipIf(!built)('dist de T-167: el chunk de Chart.js', () => {
  const clientJs = built ? walk(ASTRO).filter((f) => f.endsWith('.js')) : [];
  const chartChunks = clientJs.filter((f) => statSync(f).size > MIN_CHART_BYTES && read(f).includes('BarController'));
  const chunkName = chartChunks[NONE] ? chartChunks[NONE].split(/[\\/]/).pop() ?? '' : '';
  const allClient = built ? walk(CLIENT).filter((f) => TEXT.test(f)) : [];

  test('Chart.js está en un único chunk de cliente y pesa lo esperado (mini­ficado y gzip)', () => {
    expect(chartChunks).toHaveLength(ONE);
    const bytes = readFileSync(chartChunks[NONE]);
    const gzipKib = gzipSync(bytes).length / KIB;
    // Referencia de diseño (VIEWS §12.8): 152 KB / 53 KB gzip con barras y tooltip.
    expect(gzipKib).toBeLessThan(MAX_GZIP_KIB);
    console.warn(`T-167 chunk de Chart.js: ${chunkName} · ${(bytes.length / KIB).toFixed(1)} KiB · ${gzipKib.toFixed(1)} KiB gzip`);
  });

  test('solo un archivo de cliente nombra el chunk: el script de la isla (SalesChart), y lo carga con import() dinámico, no estático', () => {
    const holders = allClient.filter((f) => read(f).includes(chunkName));
    expect(names(holders)).toHaveLength(ONE);
    expect(holders[NONE]).toMatch(/SalesChart\.astro_astro_type_script/);
    const body = read(holders[NONE]);
    expect(body).toContain(`import(\`./${chunkName}\`)`.replace('`', '`'));
    expect(body).not.toMatch(new RegExp(`from\\s*[\`"']\\./${chunkName.replaceAll('.', '\\.')}`));
    // Importación estática de efecto lateral (`import"./chunk.js"`). El script minificado va en una sola línea y empieza con otro `import{…}from"./format…"`
    // (T-189 comparte `format` con el widget), así que ya no vale un `^import[^(].*chunk` que cruce sentencias.
    expect(body).not.toMatch(new RegExp(`(^|[;}])\\s*import\\s*[\`"']\\./${chunkName.replaceAll('.', '\\.')}`));
  });

  test('ningún otro JavaScript de cliente contiene código de Chart.js (BarController, @kurkle/color)', () => {
    const holders = clientJs.filter((f) => /BarController|kurkle/i.test(read(f)));
    // El script de la isla nombra BarController al registrarlo; no lleva el código de la librería.
    expect(names(holders)).toEqual(names([...chartChunks, ...clientJs.filter((f) => /SalesChart\.astro_astro_type_script/.test(f))]));
    clientJs.filter((f) => /SalesChart\.astro_astro_type_script/.test(f)).forEach((f) => expect(statSync(f).size).toBeLessThan(MIN_CHART_BYTES));
  });

  test('ningún HTML prerenderizado (la tienda) referencia el chunk, la isla ni el gráfico', () => {
    const htmls = allClient.filter((f) => f.endsWith('.html'));
    expect(htmls.length).toBeGreaterThan(NONE);
    htmls.forEach((f) => {
      const html = read(f);
      expect(html, f).not.toContain(chunkName);
      expect(html, f).not.toContain('SalesChart');
      expect(html, f).not.toContain('data-sales-chart');
      expect(html, f).not.toContain('chart.js');
    });
  });

  test('ningún CSS ni otro asset de cliente menciona el chunk', () => {
    const others = allClient.filter((f) => !f.endsWith('.js') && read(f).includes(chunkName));
    expect(names(others)).toEqual([]);
  });

  test('en el servidor, solo el chunk de la página reportes incluye el componente del gráfico (no el layout ni otras páginas)', () => {
    const chunks = walk(join(SERVER, 'chunks')).filter((f) => f.endsWith('.mjs'));
    const holders = chunks.filter((f) => /data-sales-chart/.test(read(f)));
    expect(names(holders)).toHaveLength(ONE);
    expect(holders[NONE]).toMatch(/reportes/);
    chunks.filter((f) => !/reportes/.test(f)).forEach((f) => expect(read(f), f).not.toContain('SalesChart.astro_astro_type_script'));
  });

  test('el cliente no incluye datos ni rutas de la API de reportes', () => {
    const offenders = allClient.filter((f) => /reports\/(sales|top-products|orders-by-status)|api\/v1/.test(read(f)));
    expect(names(offenders)).toEqual([]);
  });

  test('/admin/reportes no se prerenderiza (SSR con guardia): ningún HTML estático de reportes', () => {
    const rels = walk(CLIENT).map((f) => f.slice(CLIENT.length).replaceAll('\\', '/'));
    expect(rels.filter((r) => /reportes/i.test(r) && !r.startsWith('/_astro/'))).toEqual([]);
  });
});
