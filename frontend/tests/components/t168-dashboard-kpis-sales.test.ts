import { describe, expect, test } from 'vitest';
import DashboardKpis from '../../src/components/admin/DashboardKpis.astro';
import type { DashboardData } from '../../src/lib/admin/dashboard';
import { formatMoney } from '../../src/lib/format';
import { HOSTILE } from '../helpers/t084';
import { KPI_LABELS, SALES, TOTALS, errorKpis, kpi, kpiHint, kpiState, kpiValue, money } from '../helpers/t145';
import { text, ui } from '../helpers/ui';

// T-168 · Container API de DashboardKpis con el KPI «Ventas del período» (data y error). Sin red.
const NONE = 0;
const ONE = 1;
const THREE = 3;
const FOUR = 4;
const NET_WITH_CENTS = 2_468_050;
/** `formatMoney` usa espacio duro (U+00A0); `text()` lo normaliza a un espacio normal. */
const plain = (s: string): string => s.replaceAll(' ', ' ');
const good = (total: number) => ({ ok: true as const, total });
const BAD = { ok: false } as const;
const salesOk = (over: Partial<{ net: ReturnType<typeof money>; orders: number; from: string; to: string }> = {}) => ({
  ok: true as const,
  net: SALES.net,
  orders: SALES.orders,
  from: SALES.from,
  to: SALES.to,
  ...over,
});
const data = (over: Partial<DashboardData> = {}): DashboardData => ({
  sales: salesOk(),
  toPrepare: good(TOTALS.toPrepare),
  pendingPayment: good(TOTALS.pendingPayment),
  lowStock: good(TOTALS.lowStock),
  outOfStock: good(TOTALS.outOfStock),
  ordersToPrepare: null,
  lowStockItems: null,
  ...over,
});
const sales = (b: ParentNode) => kpi(b, KPI_LABELS.sales);

describe('DashboardKpis · «Ventas del período» con datos', () => {
  test('estado data y el valor es formatMoney(net) del servidor', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    expect(kpiState(b, KPI_LABELS.sales)).toBe('data');
    expect(kpiValue(b, KPI_LABELS.sales)).toBe(plain(formatMoney(SALES.net)));
    expect(kpiValue(b, KPI_LABELS.sales)).toBe('S/ 24,680');
  });

  test('un neto con céntimos se formatea con formatMoney', async () => {
    const b = await ui(DashboardKpis, { data: data({ sales: salesOk({ net: money(NET_WITH_CENTS) }) }) });
    expect(kpiValue(b, KPI_LABELS.sales)).toBe('S/ 24,680.50');
  });

  test('neto 0 es un dato: «S/ 0», no «No disponible»', async () => {
    const b = await ui(DashboardKpis, { data: data({ sales: salesOk({ net: money(NONE), orders: NONE }) }) });
    expect(kpiState(b, KPI_LABELS.sales)).toBe('data');
    expect(kpiValue(b, KPI_LABELS.sales)).toBe(plain(formatMoney(money(NONE))));
  });

  test('H-B1: nada de «Sin contrato», «Pendiente» ni estado pending en el panel (con datos ni con error)', async () => {
    const all = [data(), data({ sales: BAD }), data({ toPrepare: BAD, pendingPayment: BAD, lowStock: BAD, outOfStock: BAD, sales: BAD })];
    const bodies = await Promise.all(all.map((d) => ui(DashboardKpis, { data: d })));
    bodies.forEach((b) => {
      expect(text(b)).not.toContain('Sin contrato');
      expect(text(b)).not.toContain('Pendiente:');
      expect(b.querySelectorAll('.kpi[data-state="pending"]')).toHaveLength(NONE);
    });
  });

  test('enlaza a /admin/reportes: es un <a> con href exacto y el rótulo y el valor dentro del enlace', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    const card = sales(b);
    expect(card?.tagName.toLowerCase()).toBe('a');
    expect(card?.getAttribute('href')).toBe('/admin/reportes');
    expect(text(card)).toContain(KPI_LABELS.sales);
    expect(text(card)).toContain('S/ 24,680');
  });

  test('la pista indica el período (30 días)', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    expect(kpiHint(b, KPI_LABELS.sales).toLowerCase()).toContain('30 días');
  });

  test('no pinta bruto, reembolsado ni ninguna cifra que no sea el neto', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    const shown = text(sales(b));
    expect(shown).not.toContain(plain(formatMoney(SALES.gross)));
    expect(shown).not.toContain(plain(formatMoney(SALES.refunded)));
    expect(shown).not.toContain(plain(formatMoney(money(SALES.gross.amount - SALES.refunded.amount))));
    ['NaN', 'undefined', 'null', '[object'].forEach((g) => expect(shown, g).not.toContain(g));
  });

  test('from/to hostiles del servidor nunca inyectan marcado', async () => {
    const b = await ui(DashboardKpis, { data: data({ sales: salesOk({ from: HOSTILE, to: HOSTILE }) }) });
    expect(sales(b)?.querySelector('script, img')).toBeNull();
    expect(b.querySelector('.kpis script:not([src])')).toBeNull();
  });

  test('siguen los cuatro KPI, con «Ventas del período» como último', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    const labels = [...b.querySelectorAll('.kpi .label')].map((l) => text(l));
    expect(labels).toEqual([KPI_LABELS.toPrepare, KPI_LABELS.pendingPayment, KPI_LABELS.lowStock, KPI_LABELS.sales]);
  });
});

describe('DashboardKpis · «Ventas del período» con error', () => {
  test('{ ok: false }: «No disponible» (texto y aria-label), borde discontinuo por data-state, sin enlace ni cifra', async () => {
    const b = await ui(DashboardKpis, { data: data({ sales: BAD }) });
    const card = sales(b);
    expect(card?.getAttribute('data-state')).toBe('error');
    expect(text(card?.querySelector('.value'))).toBe('No disponible');
    expect(card?.getAttribute('aria-label')).toBe(`${KPI_LABELS.sales}: No disponible`);
    expect(card?.tagName.toLowerCase()).not.toBe('a');
    expect(card?.getAttribute('href')).toBeNull();
    expect(text(card)).not.toContain('S/');
  });

  test('solo ese KPI degrada: los otros tres conservan su total y estado data', async () => {
    const b = await ui(DashboardKpis, { data: data({ sales: BAD }) });
    expect(errorKpis(b)).toHaveLength(ONE);
    expect(kpiValue(b, KPI_LABELS.toPrepare)).toBe(String(TOTALS.toPrepare));
    expect(kpiValue(b, KPI_LABELS.pendingPayment)).toBe(String(TOTALS.pendingPayment));
    expect(kpiValue(b, KPI_LABELS.lowStock)).toBe(String(TOTALS.lowStock));
  });

  test('los otros tres en error no arrastran al de ventas, que sigue con su neto', async () => {
    const b = await ui(DashboardKpis, { data: data({ toPrepare: BAD, pendingPayment: BAD, lowStock: BAD }) });
    expect(errorKpis(b)).toHaveLength(THREE);
    expect(kpiState(b, KPI_LABELS.sales)).toBe('data');
    expect(kpiValue(b, KPI_LABELS.sales)).toBe('S/ 24,680');
  });

  test('todo caído: cuatro «No disponible», nunca «Sin contrato»', async () => {
    const b = await ui(DashboardKpis, { data: data({ toPrepare: BAD, pendingPayment: BAD, lowStock: BAD, outOfStock: BAD, sales: BAD }) });
    expect(errorKpis(b)).toHaveLength(FOUR);
    expect(text(b)).not.toContain('Sin contrato');
  });
});
