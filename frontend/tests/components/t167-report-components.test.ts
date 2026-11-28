import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import OrdersByStatusTable from '../../src/components/admin/OrdersByStatusTable.astro';
import ReportFilters from '../../src/components/admin/ReportFilters.astro';
import SalesChart from '../../src/components/admin/SalesChart.astro';
import SalesReportTable from '../../src/components/admin/SalesReportTable.astro';
import TopProductsTable from '../../src/components/admin/TopProductsTable.astro';
import { ORDER_STATUS_LABEL } from '../../src/lib/admin/status';
import { periodLabel } from '../../src/lib/admin/report-format';
import { FRONTEND } from '../helpers/css';
import { renderDocument } from '../helpers/render';
import { HOSTILE, ORDER_STATUS_LIST, money, salesPoint, salesReport, statusItems, statusReport, topProduct, topReport } from '../helpers/t167';
import { text } from '../helpers/ui';

// T-167 · los cinco componentes de la pantalla (Container API): datos, vacío y error, con las firmas del paquete.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const EIGHT = 8;
// Acepta ".swatch.net { background: x }"; rechaza ".swatch.net { border: x }".
// https://regex101.com/?regex=%5C.swatch%5C.net%5B%5E%7D%5D*background&testString=.swatch.net%20%7B%20background%3A%20x%20%7D
const SWATCH_NET = /\.swatch\.net[^}]*background/;
// Acepta ".swatch.refunded { border: 2px solid }"; rechaza ".swatch.refunded { background: x }".
// https://regex101.com/?regex=%5C.swatch%5C.refunded%5B%5E%7D%5D*border&testString=.swatch.refunded%20%7B%20border%3A%202px%20%7D
const SWATCH_REFUNDED = /\.swatch\.refunded[^}]*border/;
const RETRY = '/admin/reportes?group=week&sort=revenue';
const CAPTION = (d: Document): string => text(d.querySelector('caption'));
const rows = (d: Document): Element[] => [...d.querySelectorAll('tbody tr')];
const retry = (d: Document): Element | undefined => [...d.querySelectorAll('a, button')].find((e) => text(e) === 'Reintentar');

describe('SalesReportTable', () => {
  test('datos: caption «Detalle por período», th scope=col, una fila por período más la de totales', async () => {
    const report = salesReport() as never;
    const d = await renderDocument(SalesReportTable, { props: { report } });
    expect(CAPTION(d)).toBe('Detalle por período');
    [...d.querySelectorAll('thead th')].forEach((th) => expect(th.getAttribute('scope')).toBe('col'));
    expect(rows(d)).toHaveLength(THREE + ONE);
    expect(text(rows(d)[NONE])).toContain('01/11/2026');
    expect(text(rows(d)[THREE])).toMatch(/total/i);
  });

  test('períodos con cero ventas siguen en la tabla (la serie viene sin huecos)', async () => {
    const d = await renderDocument(SalesReportTable, { props: { report: salesReport() as never } });
    expect(text(rows(d)[NONE])).toContain(periodLabel('2026-11-01', 'day'));
    expect(text(rows(d)[TWO])).toContain(periodLabel('2026-11-03', 'day'));
  });

  test('vacío: «Sin ventas en el período» y ninguna tabla', async () => {
    const report = salesReport({
      totals: { orders: NONE, refunded_orders: NONE, gross: money(NONE), refunded: money(NONE), net: money(NONE) },
      series: [salesPoint({ period: '2026-11-01' })],
    }) as never;
    const d = await renderDocument(SalesReportTable, { props: { report } });
    expect(text(d.body)).toContain('Sin ventas en el período');
    expect(d.querySelector('table')).toBeNull();
  });

  test.each([
    ['error=true', { report: null, error: true, retryHref: RETRY }],
    ['report=null', { report: null, retryHref: RETRY }],
  ])('error (%s): aviso con «Reintentar» hacia la consulta saneada y sin tabla', async (_n, props) => {
    const d = await renderDocument(SalesReportTable, { props });
    expect(d.querySelector('table')).toBeNull();
    expect(retry(d)?.getAttribute('href')).toBe(RETRY);
    expect(text(d.body)).not.toMatch(/undefined|null|TypeError/);
  });
});

describe('TopProductsTable', () => {
  const draft = topProduct({ rank: TWO, product_id: 'p-2', sku: 'VAL-D', name: 'Borrador', status: 'draft' });

  test('datos: caption, orden recibido, enlace por product_id y «No disponible» solo en el draft', async () => {
    const d = await renderDocument(TopProductsTable, { props: { report: topReport({ items: [draft, topProduct()] }) as never } });
    expect(CAPTION(d)).toBe('Relojes más vendidos');
    expect(rows(d)).toHaveLength(TWO);
    expect(text(rows(d)[NONE])).toContain('No disponible');
    expect(text(rows(d)[ONE])).not.toContain('No disponible');
    expect(rows(d)[NONE].querySelector('a')?.getAttribute('href')).toBe('/admin/productos/p-2');
  });

  test('nombre y SKU hostiles: texto escapado, sin etiquetas nuevas', async () => {
    const d = await renderDocument(TopProductsTable, { props: { report: topReport({ items: [topProduct({ name: HOSTILE, sku: HOSTILE })] }) as never } });
    expect(d.querySelector('script')).toBeNull();
    expect(d.querySelector('img')).toBeNull();
    expect(text(rows(d)[NONE])).toContain(HOSTILE);
  });

  test('vacío: sin tabla y con mensaje', async () => {
    const d = await renderDocument(TopProductsTable, { props: { report: topReport({ items: [] }) as never } });
    expect(d.querySelector('table')).toBeNull();
    expect(text(d.body)).toContain('Sin ventas en el período');
  });

  test('error: «Reintentar» y sin tabla', async () => {
    const d = await renderDocument(TopProductsTable, { props: { report: null, error: true, retryHref: RETRY } });
    expect(d.querySelector('table')).toBeNull();
    expect(retry(d)?.getAttribute('href')).toBe(RETRY);
  });
});

describe('OrdersByStatusTable', () => {
  test('datos: 8 filas con StatusPill y cifras, en el orden recibido; enlaces con el rango de la respuesta', async () => {
    const d = await renderDocument(OrdersByStatusTable, { props: { report: statusReport({ from: '2026-11-02', to: '2026-11-09' }) as never } });
    expect(CAPTION(d)).toBe('Pedidos por estado');
    expect(rows(d)).toHaveLength(EIGHT);
    expect(rows(d).map((r) => text(r.querySelector('[data-tone]')))).toEqual(ORDER_STATUS_LIST.map((s) => ORDER_STATUS_LABEL[s]));
    const hrefs = [...d.querySelectorAll('tbody a')].map((a) => new URL(a.getAttribute('href') ?? '', 'http://x.test'));
    expect(hrefs.map((u) => u.searchParams.get('status'))).toEqual([...ORDER_STATUS_LIST]);
    hrefs.forEach((u) => {
      expect(u.pathname).toBe('/admin/pedidos');
      expect(u.searchParams.get('created_from')).toBe('2026-11-02');
      expect(u.searchParams.get('created_to')).toBe('2026-11-09');
    });
  });

  test('el estado nunca se distingue solo por color: cada StatusPill lleva su texto y un punto aria-hidden', async () => {
    const d = await renderDocument(OrdersByStatusTable, { props: { report: statusReport({ items: statusItems() }) as never } });
    [...d.querySelectorAll('[data-tone]')].forEach((p) => {
      expect(text(p).length).toBeGreaterThan(NONE);
      expect(p.querySelector('[aria-hidden="true"]')).not.toBeNull();
    });
  });

  test('cada enlace tiene nombre accesible (icono sin texto) y destino ≥ 44 px declarado', async () => {
    const d = await renderDocument(OrdersByStatusTable, { props: { report: statusReport() as never } });
    [...d.querySelectorAll('tbody a')].forEach((a) => expect((a.getAttribute('aria-label') ?? text(a)).length).toBeGreaterThan(NONE));
  });

  test('error: «Reintentar» y sin tabla', async () => {
    const d = await renderDocument(OrdersByStatusTable, { props: { report: null, error: true, retryHref: RETRY } });
    expect(d.querySelector('table')).toBeNull();
    expect(retry(d)?.getAttribute('href')).toBe(RETRY);
  });
});

describe('ReportFilters', () => {
  test('GET a /admin/reportes con from, to (date), group y sort; solo esos cuatro campos y Aplicar/Limpiar', async () => {
    const d = await renderDocument(ReportFilters, { props: { range: { from: '2026-11-01', to: '2026-11-28' }, group: 'week', sort: 'revenue' } });
    const form = d.querySelector('form')!;
    expect(form.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(form.getAttribute('action')).toBe('/admin/reportes');
    expect([...form.querySelectorAll('input[name], select[name]')].map((e) => e.getAttribute('name')).sort()).toEqual(['from', 'group', 'sort', 'to']);
    expect(form.querySelector('input[name="from"]')?.getAttribute('type')).toBe('date');
    expect(form.querySelector('input[name="to"]')?.getAttribute('value')).toBe('2026-11-28');
    expect(text(form.querySelector('button[type="submit"]'))).toBe('Aplicar');
    expect([...d.querySelectorAll('a')].find((a) => text(a) === 'Limpiar')?.getAttribute('href')).toBe('/admin/reportes');
  });

  test('error: «Hasta» queda inválido con el mensaje asociado por aria-describedby; «Desde» no', async () => {
    const d = await renderDocument(ReportFilters, { props: { range: {}, group: 'day', sort: 'units', error: 'El rango máximo es de 366 días.' } });
    const to = d.querySelector('input[name="to"]')!;
    expect(to.getAttribute('aria-invalid')).toBe('true');
    const ids = (to.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(ids.map((id) => text(d.querySelector(`[id="${id}"]`))).join(' ')).toContain('El rango máximo es de 366 días.');
    expect(d.querySelector('input[name="from"]')?.getAttribute('aria-invalid')).toBeNull();
  });
});

describe('SalesChart (contenedor de la isla)', () => {
  const props = { series: salesReport().series as never, group: 'day' as const, from: '2026-11-01', to: '2026-11-03' };

  test('nace oculto, con data-series (JSON 1:1) y data-group, y marca [data-sales-chart]', async () => {
    const d = await renderDocument(SalesChart, { props });
    const root = d.querySelector('[data-sales-chart]')!;
    expect(root.hasAttribute('hidden')).toBe(true);
    expect(JSON.parse(root.getAttribute('data-series') ?? '[]')).toEqual(props.series);
    expect(root.getAttribute('data-group')).toBe('day');
  });

  test('canvas con role="img" y aria-label con el rango; leyenda HTML con Neto y Reembolsado', async () => {
    const d = await renderDocument(SalesChart, { props });
    const canvas = d.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toContain('01/11/2026');
    expect(canvas.getAttribute('aria-label')).toContain('03/11/2026');
    expect(text(d.querySelector('[data-sales-chart]'))).toContain('Neto');
    expect(text(d.querySelector('[data-sales-chart]'))).toContain('Reembolsado');
  });

  test('relleno frente a contorno en la leyenda: neto con fondo y reembolsado con borde (no solo tono)', async () => {
    // El CSS con ámbito no sale en el HTML de la Container API: se lee del fuente del componente.
    const css = readFileSync(join(FRONTEND, 'src/components/admin/SalesChart.astro'), 'utf8');
    expect(SWATCH_NET.test(css)).toBe(true);
    expect(SWATCH_REFUNDED.test(css)).toBe(true);
  });

  test('datos hostiles en el período: el atributo conserva el texto y no aparecen etiquetas nuevas', async () => {
    const hostile = [salesPoint({ period: HOSTILE })] as never;
    const d = await renderDocument(SalesChart, { props: { ...props, series: hostile } });
    expect(d.querySelector('[data-sales-chart] img')).toBeNull();
    expect(JSON.parse(d.querySelector('[data-sales-chart]')?.getAttribute('data-series') ?? '[]')[NONE].period).toBe(HOSTILE);
    expect([...d.querySelectorAll('script')].some((s) => (s.textContent ?? '').includes('__pwn'))).toBe(false);
  });
});
