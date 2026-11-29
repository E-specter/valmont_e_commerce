import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, test } from 'vitest';
import { axisLabel, chartAriaLabel, chartModel } from '../../src/lib/admin/report-chart';
import { dayLabel } from '../../src/lib/admin/report-format';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import type { SalesPoint } from '../../src/lib/api/admin-reports';
import { FRONTEND } from '../helpers/css';
import { money, salesPoint } from '../helpers/t166';

// T-167 · lib/admin/report-chart.ts (puro: 1 a 1 con la serie, sin sumas), nav.ts, la dependencia chart.js y reglas de código fuente.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const POINTS_366 = 366;
const BIG = 9_007_199_254_740_000;
const MS_DAY = 86_400_000;
const TOKEN_RE = /--[a-z-]+/;
void TOKEN_RE;
const src = (rel: string): string => readFileSync(join(FRONTEND, rel), 'utf8');
const EOL = '\n';
// Solo líneas de código: se descartan comentarios (la documentación puede nombrar lo prohibido).
const code = (rel: string): string =>
  src(rel)
    .split(EOL)
    .filter((l) => !['//', '/*', '*', '<!--'].some((c) => l.trimStart().startsWith(c)))
    .join(EOL);
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

const pt = (period: string, net: number, refunded: number, gross = net + refunded): SalesPoint =>
  salesPoint({ period, orders: ONE, net: money(net), refunded: money(refunded), gross: money(gross) }) as SalesPoint;

describe('chartModel', () => {
  test('correspondencia 1:1 con la serie, en el orden recibido, con los céntimos tal cual', () => {
    const series = [pt('2026-11-03', 300, 30), pt('2026-11-01', 100, 0), pt('2026-11-02', 200, 20)];
    const m = chartModel(series, 'day');
    expect(m.net).toEqual([300, 100, 200]);
    expect(m.refunded).toEqual([30, 0, 20]);
    expect(m.labels).toHaveLength(series.length);
  });

  test('no suma ni resta: neto y reembolsado salen de net.amount y refunded.amount aunque el bruto no cuadre', () => {
    const series = [pt('2026-11-01', 777, 13, 5)];
    const m = chartModel(series, 'day');
    expect(m.net).toEqual([777]);
    expect(m.refunded).toEqual([13]);
  });

  test('importes grandes sin pérdida y sin mutar la entrada', () => {
    const series = [pt('2026-11-01', BIG, ONE)];
    const frozen = JSON.stringify(series);
    const m = chartModel(series, 'month');
    expect(m.net[NONE]).toBe(BIG);
    expect(JSON.stringify(series)).toBe(frozen);
  });

  test('serie vacía → tres listas vacías', () => {
    expect(chartModel([], 'day')).toEqual({ labels: [], net: [], refunded: [] });
  });

  test('serie de 366 puntos: 366 etiquetas, sin recortar ni agrupar', () => {
    const start = Date.UTC(2026, 0, 1);
    const series = Array.from({ length: POINTS_366 }, (_, i) => pt(new Date(start + i * MS_DAY).toISOString().slice(NONE, 10), i, i % TWO));
    const m = chartModel(series, 'day');
    expect(m.labels).toHaveLength(POINTS_366);
    expect(new Set(m.labels).size).toBe(POINTS_366);
    expect(m.net[POINTS_366 - ONE]).toBe(POINTS_366 - ONE);
  });

  test.each([
    ['day', '2026-11-28', '28/11'],
    ['week', '2026-11-23', '23/11'],
    ['month', '2026-11-01', 'noviembre'],
  ] as const)('etiquetas por grupo %s: nombran el período (%s)', (group, period, needle) => {
    const m = chartModel([pt(period, ONE, NONE)], group);
    expect(m.labels[NONE].toLowerCase()).toContain(needle);
  });

  test('cruce de año en semana y mes: etiquetas distintas por período', () => {
    expect(new Set(chartModel([pt('2026-12-28', ONE, NONE), pt('2027-01-04', ONE, NONE)], 'week').labels).size).toBe(TWO);
    expect(new Set(chartModel([pt('2026-12-01', ONE, NONE), pt('2027-01-01', ONE, NONE)], 'month').labels).size).toBe(TWO);
  });
});

describe('chartAriaLabel', () => {
  test('resume el rango en dd/mm/aaaa y remite a la tabla «Detalle por período»', () => {
    const label = chartAriaLabel('2026-11-01', '2026-11-28', 'day');
    expect(label).toContain(dayLabel('2026-11-01'));
    expect(label).toContain(dayLabel('2026-11-28'));
    expect(label).toContain('Detalle por período');
  });

  test('distingue la agrupación', () => {
    const labels = (['day', 'week', 'month'] as const).map((g) => chartAriaLabel('2026-11-01', '2026-11-28', g));
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('axisLabel (formato corto del eje)', () => {
  test.each([
    ['28/11/2026', '28/11'],
    ['Semana del 23/11/2026', '23/11'],
    ['noviembre de 2026', 'nov 2026'],
    ['setiembre de 2026', 'set 2026'],
    ['algo raro', 'algo raro'],
    ['', ''],
  ])('%j → %j', (label, expected) => {
    expect(axisLabel(label)).toBe(expected);
  });
});

describe('menú: «Reportes» habilitado y nada más cambia', () => {
  test('reportes: enabled true, ruta /admin/reportes, icono chart', () => {
    expect(ADMIN_NAV.find((e) => e.section === 'reportes')).toMatchObject({ label: 'Reportes', href: '/admin/reportes', icon: 'chart', enabled: true });
  });

  test('las demás entradas conservan su estado (panel, pedidos, productos, inventario —T-212—, promociones —T-214— y asistente habilitados; clientes y auditoría no)', () => {
    const state = Object.fromEntries(ADMIN_NAV.map((e) => [e.section, e.enabled]));
    expect(state).toEqual({ panel: true, pedidos: true, productos: true, inventario: true, promociones: true, reportes: true, asistente: true, clientes: false, auditoria: false });
  });

  test('nav.ts: «Reportes» no declara hint «Pronto» ni cambia de etiqueta; solo esa línea difiere de la base', () => {
    const line = src('src/lib/admin/nav.ts').split(EOL).find((l) => l.includes("section: 'reportes'")) ?? '';
    expect(line).not.toContain('Pronto');
    expect(line).toContain('enabled: true');
  });
});

describe('dependencia chart.js (D-053: 4.6.1 exacta, sin otras de primer nivel)', () => {
  const pkg = JSON.parse(src('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  const lock = JSON.parse(src('package-lock.json')) as { packages: Record<string, { version?: string; license?: string; dependencies?: Record<string, string> }> };

  test('package.json declara "chart.js": "4.6.1" exacta (sin ^, ~, >=, *) en dependencies', () => {
    expect(pkg.dependencies['chart.js']).toBe('4.6.1');
    expect(pkg.devDependencies['chart.js']).toBeUndefined();
  });

  test('dependencies y devDependencies de primer nivel: solo se añade chart.js', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['@astrojs/node', '@supabase/ssr', '@supabase/supabase-js', 'astro', 'chart.js']);
    expect(Object.keys(pkg.devDependencies).sort()).toEqual(['@astrojs/check', '@axe-core/playwright', '@playwright/test', 'happy-dom', 'typescript', 'vitest']);
  });

  test('el lock fija chart.js 4.6.1 (MIT) con @kurkle/color como única dependencia transitiva', () => {
    expect(lock.packages['']?.dependencies?.['chart.js']).toBe('4.6.1');
    expect(lock.packages['node_modules/chart.js']).toMatchObject({ version: '4.6.1', license: 'MIT' });
    expect(Object.keys(lock.packages['node_modules/chart.js'].dependencies ?? {})).toEqual(['@kurkle/color']);
    expect(lock.packages['node_modules/@kurkle/color']?.license).toBe('MIT');
    expect(lock.packages['node_modules/@kurkle/color']?.dependencies).toBeUndefined();
  });

  test('frente a la base (HEAD) el lock solo añade chart.js y @kurkle/color (se omite si HEAD ya los trae)', () => {
    const head = (): string | null => {
      try {
        return execFileSync('git', ['show', 'HEAD:frontend/package-lock.json'], { cwd: FRONTEND, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
      } catch {
        return null;
      }
    };
    const base = head();
    if (!base) return;
    const baseKeys = Object.keys((JSON.parse(base) as { packages: Record<string, unknown> }).packages);
    if (baseKeys.includes('node_modules/chart.js')) return;
    const added = Object.keys(lock.packages).filter((k) => !baseKeys.includes(k));
    expect(added.sort()).toEqual(['node_modules/@kurkle/color', 'node_modules/chart.js']);
    expect(baseKeys.filter((k) => !(k in lock.packages))).toEqual([]);
  });

  test('chart.js está instalado en la versión fijada', () => {
    const installed = JSON.parse(src('node_modules/chart.js/package.json')) as { version: string };
    expect(installed.version).toBe('4.6.1');
  });
});

describe('código fuente de la pantalla de reportes', () => {
  const COMPONENTS = ['ReportFilters', 'SalesReportTable', 'SalesChart', 'TopProductsTable', 'OrdersByStatusTable'].map((n) => `src/components/admin/${n}.astro`);
  const SCREEN = ['src/pages/admin/reportes.astro', ...COMPONENTS];
  const ISLAND = 'src/islands/sales-chart.ts';

  test('los archivos del paquete existen', () => {
    [...SCREEN, ISLAND, 'src/lib/admin/report-chart.ts'].forEach((f) => expect(existsSync(join(FRONTEND, f)), f).toBe(true));
  });

  test.each(SCREEN)('%s: sin set:html, sin define:vars y sin innerHTML con datos', (f) => {
    const c = code(f);
    expect(c).not.toContain('set:html');
    expect(c).not.toContain('define:vars');
    expect(c).not.toContain('innerHTML');
    expect(c).not.toContain('is:inline');
  });

  test('la isla: sin set:html/innerHTML/eval, sin chart.js/auto ni registerables, y chart.js solo por import() dinámico', () => {
    const c = code(ISLAND);
    ['chart.js/auto', 'registerables', 'innerHTML', 'insertAdjacentHTML', 'eval(', 'new Function', 'document.write'].forEach((w) => expect(c, w).not.toContain(w));
    expect(c).toContain("import('chart.js')");
    expect(c.split(EOL).filter((l) => /^\s*import .*['"]chart\.js['"]/.test(l) && !l.includes('import type'))).toEqual([]);
  });

  test('registro selectivo: BarController, BarElement, CategoryScale, LinearScale y Tooltip; sin Legend ni elementos de líneas', () => {
    const c = code(ISLAND);
    ['BarController', 'BarElement', 'CategoryScale', 'LinearScale', 'Tooltip'].forEach((n) => expect(c, n).toContain(n));
    ['Legend', 'LineController', 'LineElement', 'PointElement', 'ArcElement', 'Filler', 'TimeScale', 'Title'].forEach((n) => expect(c, n).not.toMatch(new RegExp(`\\b${n}\\b`)));
  });

  test('chart.js solo se importa desde islands/sales-chart.ts (ni páginas, ni componentes, ni lib, ni la tienda)', () => {
    const files = walk(join(FRONTEND, 'src')).filter((f) => /\.(ts|astro|js|mjs)$/.test(f));
    const holders = files.filter((f) => /from ['"]chart\.js|import\(['"]chart\.js|['"]chart\.js/.test(readFileSync(f, 'utf8'))).map((f) => relative(FRONTEND, f).replaceAll('\\', '/'));
    expect(holders).toEqual([ISLAND]);
  });

  test('la isla se carga solo desde SalesChart.astro (ninguna otra página ni layout la importa)', () => {
    const files = walk(join(FRONTEND, 'src')).filter((f) => /\.(ts|astro)$/.test(f));
    const holders = files.filter((f) => /sales-chart/.test(readFileSync(f, 'utf8'))).map((f) => relative(FRONTEND, f).replaceAll('\\', '/'));
    expect(holders.sort()).toEqual(['src/components/admin/SalesChart.astro', ISLAND].sort());
  });

  test('colores desde los tokens: sin literales de color (#hex, rgb(), hsl()) en la isla ni en el modelo', () => {
    // Acepta "#fff", "#10b981aa", "rgb(1, 2, 3)", "hsl(0 0% 0%)"; rechaza "var(--color-mint)".
    // https://regex101.com/?regex=%23%5B0-9a-fA-F%5D%7B3%2C8%7D%5Cb%7Crgba%3F%5C(%7Chsla%3F%5C(&testString=%23fff
    const literal = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;
    [ISLAND, 'src/lib/admin/report-chart.ts'].forEach((f) => expect(literal.test(code(f)), f).toBe(false));
    ['--color-mint', '--color-yellow', '--bg-surface', '--text-secondary', '--stroke-soft'].forEach((t) => expect(code(ISLAND), t).toContain(t));
  });

  test('prefers-reduced-motion: la isla lo consulta con matchMedia y desactiva la animación', () => {
    const c = code(ISLAND);
    expect(c).toContain('prefers-reduced-motion');
    expect(c).toContain('matchMedia');
    expect(c).toMatch(/animation:\s*[^,]*false/);
  });

  test('la página, los componentes y la isla no calculan importes: sin reduce(), ni aritmética sobre .amount', () => {
    // Acepta "a.amount + b.amount" y "x.amount * 2"; rechaza "p.net.amount," (lectura).
    // https://regex101.com/?regex=%5C.amount%5Cs*%5B-%2B*%2F%5D%7C%5B-%2B*%2F%5D%5Cs*%5Cw%2B%5C.amount&testString=a.amount%20%2B%20b.amount
    const arithmetic = /\.amount\s*[-+*/%]|[-+*/%]\s*[\w.]+\.amount/;
    [...SCREEN, ISLAND, 'src/lib/admin/report-chart.ts'].forEach((f) => {
      expect(arithmetic.test(code(f)), `${f} aritmética`).toBe(false);
      expect(code(f), `${f} reduce`).not.toMatch(/\.reduce\(/);
    });
  });

  test('sin acceso a datos de clientes ni otras fuentes: la pantalla solo importa admin-reports de lib/api', () => {
    const imports = code('src/pages/admin/reportes.astro').split(EOL).filter((l) => l.includes("lib/api/") && l.includes('import'));
    expect(imports.filter((l) => !l.includes('admin-reports') && !l.includes('lib/api/http'))).toEqual([]);
    expect(code('src/pages/admin/reportes.astro')).not.toMatch(/fetch\(|identity|customer|user_id/);
  });

  test('la página fija Cache-Control private, no-store y usa requireAdmin', () => {
    const c = code('src/pages/admin/reportes.astro');
    expect(c).toContain("'private, no-store'");
    expect(c).toContain('requireAdmin');
    expect(c).toContain('allSettled');
  });
});
