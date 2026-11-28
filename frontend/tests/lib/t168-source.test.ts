import { describe, expect, test } from 'vitest';
import { read } from '../helpers/css';

// T-168 · pruebas de fuente: la quinta llamada usa getSalesReport sin from/to, va en el mismo allSettled y el KPI enlaza a reportes.
// Las reglas generales del panel (sin cálculo de importes, sin consola, sin secretos) las aplica t145-source.test.ts a los mismos archivos.
const ONE = 1;
const LIB = 'src/lib/admin/dashboard.ts';
const KPIS = 'src/components/admin/DashboardKpis.astro';
const KPI_CARD = 'src/components/admin/KpiCard.astro';

const lines = (file: string): string =>
  read(file)
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n');

describe('lib/admin/dashboard.ts', () => {
  const src = lines(LIB);

  test('reutiliza getSalesReport de lib/api/admin-reports (no arma la ruta ni usa fetch)', () => {
    expect(src).toContain('getSalesReport(');
    expect(src).toContain('/api/admin-reports');
    expect(src.toLowerCase()).not.toContain("'/reports");
    expect(src).not.toContain('fetch(');
  });

  test('la llamada de reportes no recibe from ni to', () => {
    const at = src.indexOf('getSalesReport(');
    const call = src.slice(at, src.indexOf(')', at));
    expect(at).toBeGreaterThan(-ONE);
    ['from', 'to'].forEach((k) => expect(call.replaceAll(' ', ''), k).not.toContain(`${k}:`));
  });

  test('va dentro del MISMO Promise.allSettled que los listados (en paralelo)', () => {
    const at = src.indexOf('Promise.allSettled');
    const block = src.slice(at, src.indexOf(']);', at));
    expect(at).toBeGreaterThan(-ONE);
    expect(block).toContain('getSalesReport(');
    expect(block).toContain('listAdminOrders(');
    expect(block).toContain('listStock(');
  });

  test('no calcula importes: sin restas de bruto y reembolsado ni sumas de la serie', () => {
    ['gross -', 'gross-', '.gross', '.refunded', '.series', 'reduce('].forEach((n) => expect(src, n).not.toContain(n));
  });
});

describe('DashboardKpis.astro', () => {
  const src = lines(KPIS);

  test('el KPI de ventas enlaza a /admin/reportes y usa formatMoney', () => {
    expect(src).toContain('/admin/reportes');
    expect(src).toContain('formatMoney(');
  });

  test('ya no hay estado pending ni «Sin contrato» ni «Pendiente: reportes»', () => {
    ['state="pending"', "'pending'", 'Sin contrato', 'Pendiente: reportes', 'RF07'].forEach((n) => expect(src, n).not.toContain(n));
  });

  test('no toca bruto, reembolsado ni la serie', () => {
    ['gross', 'refunded', 'series'].forEach((n) => expect(src, n).not.toContain(n));
  });
});

describe('KpiCard.astro (protegido)', () => {
  test('conserva los tres estados y sus textos (data, pending «Sin contrato», error «No disponible»)', () => {
    const src = read(KPI_CARD);
    ['pending', 'error', 'Sin contrato', 'No disponible'].forEach((n) => expect(src, n).toContain(n));
  });
});

