import { describe, expect, test } from 'vitest';
import DashboardAlerts from '../../src/components/admin/DashboardAlerts.astro';
import DashboardKpis from '../../src/components/admin/DashboardKpis.astro';
import InventoryFilters from '../../src/components/admin/InventoryFilters.astro';
import InventoryTable from '../../src/components/admin/InventoryTable.astro';
import ThresholdForm from '../../src/components/admin/ThresholdForm.astro';
import type { StockStatus } from '../../src/lib/api/admin-inventory';
import type { Count, DashboardData } from '../../src/lib/admin/dashboard';
import { MSG_INV_THRESHOLD_INVALID, STOCK_STATUS_LABEL, stockPill } from '../../src/lib/admin/inventory';
import { HOSTILE, OTHER_ID, STATUS_OF, item, manyItems } from '../helpers/t212';
import { KPI_LABELS, SALES, TOTALS, kpi, lowStockItems, ordersToPrepare } from '../helpers/t145';
import { describedBy, text, ui } from '../helpers/ui';

// T-212 · Container API de `InventoryFilters`, `InventoryTable` y `ThresholdForm` (firmas del paquete) y de los destinos del panel
// (`DashboardKpis`, `DashboardAlerts`). Sin red.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const MAX_Q = 100;
const ACTION = '/admin/inventario';
const STATUSES: readonly StockStatus[] = ['in_stock', 'low_stock', 'out_of_stock', 'on_request'];
const THRESHOLD = 4;
const BACK = 'status=low_stock&q=Ana';
const DETAIL_ID = '0a0a0a0a-1111-4222-8333-444455556666';
const ON_HAND_ROW = 17;
const RESERVED_ROW = 3;
const AVAILABLE_ROW = 11;

const hrefForStatus = (s: StockStatus | null): string => (s ? `${ACTION}?status=${s}` : ACTION);
const links = (b: ParentNode): HTMLAnchorElement[] => [...b.querySelectorAll('a')] as HTMLAnchorElement[];
const linkNamed = (b: ParentNode, label: string): HTMLAnchorElement | undefined => links(b).find((a) => text(a) === label);
const rows = (b: ParentNode): Element[] => [...b.querySelectorAll('tbody tr')];
const field = (b: ParentNode): HTMLInputElement | null => b.querySelector('input[name="low_stock_threshold"]');
const hidden = (el: Element | null): boolean => el === null || el.closest('[hidden]') !== null;

describe('InventoryFilters', () => {
  const render = (props: Record<string, unknown> = {}) => ui(InventoryFilters, { values: {}, action: ACTION, hrefForStatus, ...props });

  test('formulario GET hacia `action`, con campo type=search name=q, etiqueta «Buscar», máximo 100 y «Aplicar» de envío', async () => {
    const b = await render({ values: { q: 'Ana' } });
    const q = b.querySelector('input[name="q"]');
    const form = q?.closest('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(form?.getAttribute('action')).toBe(ACTION);
    expect(q?.getAttribute('type')).toBe('search');
    expect(q?.getAttribute('value')).toBe('Ana');
    expect(q?.getAttribute('maxlength')).toBe(String(MAX_Q));
    expect(text(b.querySelector(`label[for="${q?.id}"]`))).toContain('Buscar');
    const apply = [...(form?.querySelectorAll('button') ?? [])].find((el) => text(el).includes('Aplicar'));
    expect(apply?.getAttribute('type')).not.toBe('button');
  });

  test('«Limpiar» lleva a `action` sin consulta', async () => {
    const b = await render({ values: { q: 'Ana', status: 'low_stock' } });
    const clear = links(b).find((a) => text(a).startsWith('Limpiar'));
    expect(clear?.getAttribute('href')).toBe(ACTION);
  });

  test('los chips son enlaces en el orden Todos y los 4 estados, con el href de hrefForStatus', async () => {
    const b = await render();
    const chips = links(b).filter((a) => ['Todos', ...STATUSES.map((s) => STOCK_STATUS_LABEL[s])].includes(text(a)));
    expect(chips.map((a) => text(a))).toEqual(['Todos', 'Disponible', 'Stock bajo', 'Agotado', 'Bajo pedido']);
    expect(chips.map((a) => a.getAttribute('href'))).toEqual([hrefForStatus(null), ...STATUSES.map(hrefForStatus)]);
  });

  test('sin estado, «Todos» es el activo (aria-current) y ningún otro', async () => {
    const b = await render();
    expect(linkNamed(b, 'Todos')?.getAttribute('aria-current')).toBeTruthy();
    STATUSES.forEach((s) => expect(linkNamed(b, STOCK_STATUS_LABEL[s])?.getAttribute('aria-current') ?? null, s).toBeNull());
  });

  test.each(STATUSES)('con status=%s solo ese chip es el activo y el formulario lo conserva en un campo oculto', async (status) => {
    const b = await render({ values: { status } });
    expect(linkNamed(b, STOCK_STATUS_LABEL[status])?.getAttribute('aria-current')).toBeTruthy();
    expect(linkNamed(b, 'Todos')?.getAttribute('aria-current') ?? null).toBeNull();
    expect(b.querySelectorAll('a[aria-current]')).toHaveLength(ONE);
    expect(b.querySelector('input[name="q"]')?.closest('form')?.querySelector('input[name="status"]')?.getAttribute('value')).toBe(status);
  });

  test('sin estado no hay campo oculto status, y nunca hay page ni page_size', async () => {
    const b = await render({ values: { q: 'x' } });
    const form = b.querySelector('input[name="q"]')?.closest('form');
    expect(form?.querySelector('input[name="status"]')).toBeNull();
    expect(form?.querySelector('input[name="page"], input[name="page_size"]')).toBeNull();
  });

  test('error: el campo queda inválido y el mensaje se anuncia con aria-describedby', async () => {
    const b = await render({ values: { q: 'Ana' }, error: 'Texto demasiado largo.' });
    const q = b.querySelector('input[name="q"]');
    expect(q?.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(b, q as Element).map((d) => d.text).join(' ')).toContain('Texto demasiado largo.');
  });

  test('q hostil se pinta escapado en el atributo value', async () => {
    const attack = '"><script>window.__pwn=1</script>';
    const b = await render({ values: { q: attack } });
    expect(b.querySelector('input[name="q"]')?.getAttribute('value')).toBe(attack);
    expect([...b.querySelectorAll('script')].some((s) => (s.textContent ?? '').includes('__pwn'))).toBe(false);
  });
});

describe('InventoryTable', () => {
  const render = (items: unknown[], backQuery = BACK) => ui(InventoryTable, { items, backQuery });

  test('una tabla con caption y las columnas de reloj, en almacén, reservado y disponible', async () => {
    const b = await render(manyItems(TWO));
    expect(b.querySelectorAll('table')).toHaveLength(ONE);
    expect(text(b.querySelector('table caption'))).not.toBe('');
    const head = text(b.querySelector('thead')).toLowerCase();
    ['reloj', 'en almacén', 'reservado', 'disponible'].forEach((h) => expect(head, h).toContain(h));
    expect(rows(b)).toHaveLength(TWO);
  });

  test.each(STATUSES)('estado %s: etiqueta y tono de stockPill (punto + texto)', async (status) => {
    const b = await render([item({ status })]);
    const pill = rows(b)[NONE].querySelector('.pill');
    expect(text(pill)).toBe(STATUS_OF[status]);
    expect(text(pill)).toBe(stockPill(status).label);
    expect(pill?.getAttribute('data-tone')).toBe(stockPill(status).tone);
    expect(pill?.querySelector('.dot')).not.toBeNull();
  });

  test('cifras tal como llegan, sin cálculo en el cliente (disponible ≠ en almacén − reservado)', async () => {
    const b = await render([item({ on_hand: ON_HAND_ROW, reserved: RESERVED_ROW, available: AVAILABLE_ROW })]);
    const cells = [...rows(b)[NONE].querySelectorAll('td')].map((c) => text(c));
    [ON_HAND_ROW, RESERVED_ROW, AVAILABLE_ROW].forEach((n) => expect(cells, String(n)).toContain(String(n)));
    expect(cells).not.toContain(String(ON_HAND_ROW - RESERVED_ROW));
  });

  test('cero se muestra como «0», no como vacío ni «—»', async () => {
    const b = await render([item({ on_hand: NONE, reserved: NONE, available: NONE, status: 'out_of_stock' })]);
    const cells = [...rows(b)[NONE].querySelectorAll('td')].map((c) => text(c));
    expect(cells.filter((c) => c === '0').length).toBeGreaterThanOrEqual(THREE);
  });

  test('el nombre con su SKU enlaza a /admin/inventario/{product_id}; es el único enlace de la fila', async () => {
    const b = await render([item({ product_id: DETAIL_ID, name: 'Reloj Uno', sku: 'QA-T212-AAA' })]);
    const row = rows(b)[NONE];
    expect(row.querySelectorAll('a')).toHaveLength(ONE);
    const a = row.querySelector('a');
    expect(new URL(a?.getAttribute('href') ?? '', 'http://x.test').pathname).toBe(`${ACTION}/${DETAIL_ID}`);
    expect(text(row)).toContain('Reloj Uno');
    expect(text(row)).toContain('QA-T212-AAA');
  });

  test('`volver` conserva solo la consulta recibida (backQuery) y nada más', async () => {
    const b = await render([item({ product_id: DETAIL_ID })], BACK);
    const href = rows(b)[NONE].querySelector('a')?.getAttribute('href') ?? '';
    const back = new URL(href, 'http://x.test').searchParams.get('volver');
    if (back !== null) expect(new URLSearchParams(back).toString()).toBe(new URLSearchParams(BACK).toString());
  });

  test('«Borrador» solo con product_status draft', async () => {
    const b = await render([item({ product_status: 'draft', sku: 'A-1' }), item({ product_status: 'published', sku: 'B-2' })]);
    const [draft, published] = rows(b);
    expect(text(draft)).toContain('Borrador');
    expect(text(published)).not.toContain('Borrador');
  });

  test('nombre y SKU hostiles se pintan como texto', async () => {
    const b = await render([item({ name: HOSTILE, sku: HOSTILE })]);
    expect(b.querySelector('img[src="x"], [onerror]')).toBeNull();
    expect([...b.querySelectorAll('script')].some((s) => (s.textContent ?? '').includes('__pwn'))).toBe(false);
    expect(text(rows(b)[NONE])).toContain(HOSTILE);
  });

  test('no pinta campos que no son de la fila (actor, nota interna) aunque lleguen', async () => {
    const b = await render([{ ...item(), actor_id: OTHER_ID, internal_note: 'NOTA-INTERNA-QX' }]);
    expect(text(b)).not.toContain('NOTA-INTERNA-QX');
    expect(b.innerHTML).not.toContain(OTHER_ID);
  });

  test('sin filas no inventa ninguna', async () => {
    const b = await render([]);
    expect(rows(b)).toHaveLength(NONE);
  });
});

describe('ThresholdForm', () => {
  const render = (props: Record<string, unknown> = {}) => ui(ThresholdForm, { value: THRESHOLD, editing: false, action: ACTION, ...props });

  test('vista: «N unidades disponibles o menos» con el valor recibido y un enlace «Cambiar» a ?editar=umbral', async () => {
    const b = await render();
    expect(text(b)).toContain(`${THRESHOLD} unidades disponibles o menos`);
    const change = linkNamed(b, 'Cambiar');
    expect(change).toBeDefined();
    const target = new URL(change?.getAttribute('href') ?? '', `http://x.test${ACTION}`);
    expect(target.pathname).toBe(ACTION);
    expect(target.searchParams.get('editar')).toBe('umbral');
  });

  test('vista: no hay campo de umbral visible ni mensaje de error', async () => {
    const b = await render();
    expect(hidden(field(b))).toBe(true);
    expect(b.querySelector('[role="alert"]')).toBeNull();
  });

  test('edición: formulario POST a `action` con intent=threshold, campo con el valor, etiqueta y botón de envío', async () => {
    const b = await render({ editing: true });
    const input = field(b);
    expect(input).not.toBeNull();
    expect(hidden(input)).toBe(false);
    expect(input?.getAttribute('value')).toBe(String(THRESHOLD));
    expect(text(b.querySelector(`label[for="${input?.id}"]`))).not.toBe('');
    const form = input?.closest('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(form?.getAttribute('action')).toBe(ACTION);
    expect(form?.querySelector('input[name="intent"]')?.getAttribute('value')).toBe('threshold');
    expect([...(form?.querySelectorAll('button') ?? [])].some((el) => el.getAttribute('type') !== 'button')).toBe(true);
  });

  test('edición: ofrece una salida (enlace o botón «Cancelar») sin enviar nada', async () => {
    const b = await render({ editing: true });
    const out = [...b.querySelectorAll('a, button')].find((el) => text(el).toLowerCase().includes('cancelar'));
    expect(out, 'falta «Cancelar»').toBeDefined();
    if (out?.tagName === 'BUTTON') expect(out.getAttribute('type')).toBe('button');
  });

  test('error: campo inválido con el mensaje anunciado por aria-describedby y el valor escrito', async () => {
    const b = await render({ editing: true, value: 0, error: MSG_INV_THRESHOLD_INVALID });
    const input = field(b);
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(b, input as Element).map((d) => d.text).join(' ')).toContain(MSG_INV_THRESHOLD_INVALID);
    expect(input?.getAttribute('value')).toBe('0');
  });

  test('sin error el campo no se marca inválido', async () => {
    const b = await render({ editing: true });
    expect(field(b)?.getAttribute('aria-invalid') ?? 'false').not.toBe('true');
  });

  test('un valor de texto hostil se pinta escapado en el campo', async () => {
    const attack = '"><script>window.__pwn=1</script>';
    const b = await render({ editing: true, value: attack, error: MSG_INV_THRESHOLD_INVALID });
    expect(field(b)?.getAttribute('value')).toBe(attack);
    expect([...b.querySelectorAll('script')].some((s) => (s.textContent ?? '').includes('__pwn'))).toBe(false);
  });
});

describe('destinos del panel hacia el inventario (DashboardKpis, DashboardAlerts)', () => {
  const good = (total: number): Count => ({ ok: true, total });
  const data = (over: Partial<DashboardData> = {}): DashboardData => ({
    sales: { ok: true, net: SALES.net, orders: SALES.orders, from: SALES.from, to: SALES.to },
    toPrepare: good(TOTALS.toPrepare),
    pendingPayment: good(TOTALS.pendingPayment),
    lowStock: good(TOTALS.lowStock),
    outOfStock: good(TOTALS.outOfStock),
    ordersToPrepare: ordersToPrepare(),
    lowStockItems: lowStockItems(),
    ...over,
  });

  test('el KPI «Stock bajo» enlaza a /admin/inventario?status=low_stock', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    expect(kpi(b, KPI_LABELS.lowStock)?.getAttribute('href')).toBe(`${ACTION}?status=low_stock`);
  });

  test('los otros tres KPI no cambian de destino', async () => {
    const b = await ui(DashboardKpis, { data: data() });
    expect(kpi(b, KPI_LABELS.toPrepare)?.getAttribute('href')).toBe('/admin/pedidos?status=pagado');
    expect(kpi(b, KPI_LABELS.pendingPayment)?.getAttribute('href')).toBe('/admin/pedidos?status=pendiente_pago');
    expect(kpi(b, KPI_LABELS.sales)?.getAttribute('href')).toBe('/admin/reportes');
  });

  test('la alerta de agotados enlaza a ?status=out_of_stock y la de stock bajo a ?status=low_stock', async () => {
    const b = await ui(DashboardAlerts, { data: data() });
    const alerts = [...b.querySelectorAll('li')];
    const out = alerts.find((li) => text(li).includes('agotados'));
    const low = alerts.find((li) => text(li).includes('con stock bajo'));
    expect(out?.querySelector('a')?.getAttribute('href')).toBe(`${ACTION}?status=out_of_stock`);
    expect(low?.querySelector('a')?.getAttribute('href')).toBe(`${ACTION}?status=low_stock`);
  });

  test('con solo una de las dos alertas, solo se pinta su enlace y ninguno va a /admin/productos', async () => {
    const onlyLow = await ui(DashboardAlerts, { data: data({ outOfStock: good(NONE) }) });
    expect(links(onlyLow).map((a) => a.getAttribute('href'))).toEqual([`${ACTION}?status=low_stock`]);
    const onlyOut = await ui(DashboardAlerts, { data: data({ lowStock: good(NONE) }) });
    expect(links(onlyOut).map((a) => a.getAttribute('href'))).toEqual([`${ACTION}?status=out_of_stock`]);
  });

  test('sin alertas no se pinta ningún enlace', async () => {
    const b = await ui(DashboardAlerts, { data: data({ outOfStock: good(NONE), lowStock: good(NONE) }) });
    expect(links(b)).toHaveLength(NONE);
  });

  test('con ambas alertas hay exactamente dos y cada una con su propio destino', async () => {
    const b = await ui(DashboardAlerts, { data: data() });
    expect(b.querySelectorAll('li')).toHaveLength(TWO);
    expect(new Set(links(b).map((a) => a.getAttribute('href'))).size).toBe(TWO);
  });
});
