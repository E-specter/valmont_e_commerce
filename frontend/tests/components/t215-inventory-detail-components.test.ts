import { describe, expect, test } from 'vitest';
import DashboardStock from '../../src/components/admin/DashboardStock.astro';
import MovementForm from '../../src/components/admin/MovementForm.astro';
import MovementsTable from '../../src/components/admin/MovementsTable.astro';
import OrderActions from '../../src/components/admin/OrderActions.astro';
import StockSummary from '../../src/components/admin/StockSummary.astro';
import type { MovementInputKind, StockMovement, StockStatus } from '../../src/lib/api/admin-inventory';
import { MOVEMENT_KIND_LABEL, MSG_INV_NO_CHANGE, STOCK_STATUS_LABEL } from '../../src/lib/admin/inventory';
import { cancelCopy } from '../../src/lib/admin/status';
import { formatDateTimeNumeric } from '../../src/lib/format';
import type { OrderStatus } from '../../src/lib/api/admin-orders';
import { lowStockItems, stockItem } from '../helpers/t145';
import { ORDER_ID as ADMIN_ORDER_ID, allowedFrom, flat } from '../helpers/t146';
import { ACTOR_ID, AVAILABLE, NAME, ON_HAND, ORDER_ID, PRODUCT_ID, RESERVED, detailOf, movement } from '../helpers/t215';
import { describedBy, text, ui } from '../helpers/ui';

// T-215 · Container API de `StockSummary`, `MovementForm` y `MovementsTable` (firmas del paquete), del enlace de H-B12 en `OrderActions`
// y del destino de `DashboardStock`. Sin red. La interacción (diálogo de la merma, foco, teclado) va en el E2E.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const ID_PREFIX = 8;
const THRESHOLD_VALUE = 6;
const MAX_NOTE = 500;
const MIN_HINT = 8;
const ACTION = `/admin/inventario/${PRODUCT_ID}?volver=status%3Dlow_stock`;
const KINDS: readonly MovementInputKind[] = ['entrada', 'ajuste_inventario', 'merma', 'devolucion'];
const STATUSES: readonly StockStatus[] = ['in_stock', 'low_stock', 'out_of_stock', 'on_request'];
const HOSTILE = '"><script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const MINUS = '−';
const INVENTORY_LINK = 'Registrar la devolución en Inventario';
const STOCK_NOTE = 'El stock no se repone automáticamente.';

const links = (b: ParentNode): HTMLAnchorElement[] => [...b.querySelectorAll('a')] as HTMLAnchorElement[];
const radios = (b: ParentNode): HTMLInputElement[] => [...b.querySelectorAll('input[type="radio"][name="kind"]')] as HTMLInputElement[];
const quantity = (b: ParentNode): HTMLInputElement | null => b.querySelector('input[name="quantity"]');
const note = (b: ParentNode): HTMLTextAreaElement | null => b.querySelector('textarea[name="note"]');
const labelOf = (b: ParentNode, el: Element | null): string => text(b.querySelector(`label[for="${el?.id}"]`));
const hasLabel = (b: ParentNode, start: string): boolean => [...b.querySelectorAll('label')].some((l) => text(l).startsWith(start));
/** El formulario que envía el movimiento: el que lleva el campo `quantity`. */
const formOf = (b: ParentNode): HTMLFormElement | null => quantity(b)?.closest('form') ?? null;
const submitters = (b: ParentNode): HTMLButtonElement[] =>
  ([...(formOf(b)?.querySelectorAll('button') ?? [])] as HTMLButtonElement[]).filter((x) => !x.closest('dialog') && x.getAttribute('type') !== 'button');
type Label = (lower: string) => boolean;
// Las cuatro tarjetas por el texto de su etiqueta (sin mayúsculas): «En almacén», «Reservado», «Disponible», «Disponibilidad».
const L: Record<'stock' | 'reserved' | 'available' | 'availability', Label> = {
  stock: (t) => t.includes('almac'),
  reserved: (t) => t.includes('reservad'),
  available: (t) => t.startsWith('disponible') && !t.startsWith('disponibilidad'),
  availability: (t) => t.startsWith('disponibilidad'),
};
const kpiOf = (b: ParentNode, label: Label): Element | undefined => [...b.querySelectorAll('[data-state]')].find((k) => label(text(k.querySelector('.label')).toLowerCase()));
const valueOf = (b: ParentNode, label: Label): string => text(kpiOf(b, label)?.querySelector('.value'));
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
/** Los números enteros que aparecen en un texto, como cadenas. */
const numbersIn = (t: string): string[] =>
  [...t].reduce<string[]>((acc, c, i) => {
    if (!isDigit(c)) return acc;
    return isDigit(t[i - ONE]) ? [...acc.slice(NONE, -ONE), `${acc[acc.length - ONE]}${c}`] : [...acc, c];
  }, []);

describe('StockSummary', () => {
  const render = (over: Record<string, unknown> = {}, threshold = THRESHOLD_VALUE) => ui(StockSummary, { item: detailOf(over), threshold });

  test('cuatro tarjetas: en almacén, reservado, disponible y disponibilidad', async () => {
    const b = await render();
    expect(b.querySelectorAll('[data-state]')).toHaveLength(FOUR);
    Object.entries(L).forEach(([name, label]) => expect(kpiOf(b, label), name).toBeDefined());
  });

  test('las cifras son las del servidor, sin cálculos: available a propósito distinto de on_hand − reserved', async () => {
    const b = await render();
    expect(valueOf(b, L.stock)).toBe(String(ON_HAND));
    expect(valueOf(b, L.reserved)).toBe(String(RESERVED));
    expect(valueOf(b, L.available)).toBe(String(AVAILABLE));
    expect(text(b)).not.toContain(String(ON_HAND - RESERVED));
  });

  test.each(STATUSES)('la disponibilidad %s se dice con texto (no solo color) y el umbral va en la misma tarjeta', async (status) => {
    const b = await render({ status });
    const card = kpiOf(b, L.availability);
    expect(text(card)).toContain(STOCK_STATUS_LABEL[status]);
    expect(numbersIn(text(card))).toContain(String(THRESHOLD_VALUE));
  });

  test('el umbral viene de la propiedad, no de otra cifra', async () => {
    const b = await render({}, THREE);
    expect(numbersIn(text(kpiOf(b, L.availability)))).toContain(String(THREE));
    expect(numbersIn(text(kpiOf(b, L.availability)))).not.toContain(String(THRESHOLD_VALUE));
  });

  test('ceros y reservas de cero se pintan como «0», nunca vacíos', async () => {
    const b = await render({ on_hand: NONE, reserved: NONE, available: NONE, status: 'out_of_stock' });
    [L.stock, L.reserved, L.available].forEach((label) => expect(valueOf(b, label)).toBe('0'));
  });

  test('no pinta null, undefined ni NaN', async () => {
    const t = text(await render());
    ['null', 'undefined', 'NaN'].forEach((w) => expect(t, w).not.toContain(w));
  });
});

describe('MovementForm', () => {
  const render = (props: Record<string, unknown> = {}) => ui(MovementForm, { action: ACTION, productName: NAME, ...props });

  test('formulario POST hacia `action`, sin JavaScript: botón de envío fuera de cualquier diálogo', async () => {
    const b = await render();
    const form = formOf(b);
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(form?.getAttribute('action')).toBe(ACTION);
    expect(submitters(b).length).toBeGreaterThan(NONE);
    expect(text(submitters(b)[NONE])).not.toBe('');
  });

  test('un grupo de radios `kind` en un fieldset con legend: los 4 tipos, en orden, y nunca `venta`', async () => {
    const b = await render();
    expect(radios(b).map((r) => r.value)).toEqual([...KINDS]);
    expect(radios(b)[NONE].closest('fieldset')?.querySelector('legend')).not.toBeNull();
    expect(b.querySelector('input[value="venta"]')).toBeNull();
  });

  // La redacción de la ayuda es del diseño (bo/08); se exige que cada tipo tenga la suya, distinta de la etiqueta y de las demás.
  test.each(KINDS)('el tipo %s lleva su etiqueta y una ayuda propia dentro de la etiqueta del radio', async (kind) => {
    const b = await render();
    const label = radios(b).find((r) => r.value === kind)?.closest('label');
    const hint = text(label).replace(MOVEMENT_KIND_LABEL[kind], '').trim();
    expect(text(label)).toContain(MOVEMENT_KIND_LABEL[kind]);
    expect(hint.length).toBeGreaterThan(MIN_HINT);
  });

  test('las cuatro ayudas son distintas entre sí', async () => {
    const b = await render();
    const hints = radios(b).map((r) => text(r.closest('label')).replace(MOVEMENT_KIND_LABEL[r.value as MovementInputKind], '').trim());
    expect(new Set(hints).size).toBe(KINDS.length);
  });

  test('`quantity` y `note` tienen etiqueta asociada; la nota es un textarea', async () => {
    const b = await render();
    expect(quantity(b)).not.toBeNull();
    expect(labelOf(b, quantity(b))).not.toBe('');
    expect(note(b)).not.toBeNull();
    expect(labelOf(b, note(b))).not.toBe('');
  });

  test('la nota tiene tope de 500 caracteres', async () => {
    expect(note(await render())?.getAttribute('maxlength')).toBe(String(MAX_NOTE));
  });

  test('con el ajuste elegido la cantidad se llama «Cantidad contada»; con los demás, «Cantidad»', async () => {
    const adjust = await render({ values: { kind: 'ajuste_inventario' } });
    expect(labelOf(adjust, quantity(adjust))).toContain('Cantidad contada');
    await Promise.all(
      (['entrada', 'merma', 'devolucion'] as const).map(async (kind) => {
        const b = await render({ values: { kind } });
        expect(labelOf(b, quantity(b)), kind).toContain('Cantidad');
        expect(labelOf(b, quantity(b)), kind).not.toContain('contada');
      }),
    );
  });

  test.each(KINDS)('los valores conservados marcan el tipo %s, la cantidad y la nota', async (kind) => {
    const b = await render({ values: { kind, quantity: '9', note: 'Recuento del jueves' } });
    expect(radios(b).filter((r) => r.hasAttribute('checked')).map((r) => r.value)).toEqual([kind]);
    expect(quantity(b)?.getAttribute('value')).toBe('9');
    expect(note(b)?.textContent).toBe('Recuento del jueves');
  });

  test('sin valores no hay cantidad ni nota escritas', async () => {
    const b = await render();
    expect(quantity(b)?.getAttribute('value') ?? '').toBe('');
    expect(note(b)?.textContent ?? '').toBe('');
  });

  test('la cantidad escrita se conserva tal cual aunque sea inválida («abc», «-1», «1.5»)', async () => {
    await Promise.all(
      ['abc', '-1', '1.5', ''].map(async (q) => {
        const b = await render({ values: { kind: 'entrada', quantity: q } });
        expect(quantity(b)?.getAttribute('value') ?? '', q).toBe(q);
      }),
    );
  });

  test('error de cantidad: junto al campo, aria-invalid y aria-describedby con el texto', async () => {
    const b = await render({ errors: { quantity: MSG_INV_NO_CHANGE }, values: { kind: 'ajuste_inventario', quantity: '17' } });
    const q = quantity(b);
    expect(q?.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(b, q!).map((d) => d.text)).toContain(MSG_INV_NO_CHANGE);
    expect(note(b)?.getAttribute('aria-invalid')).toBeNull();
  });

  test('error de nota: junto a la nota, no junto a la cantidad', async () => {
    const b = await render({ errors: { note: 'Escribe el motivo del movimiento.' }, values: { kind: 'merma', quantity: '2' } });
    expect(note(b)?.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(b, note(b)!).map((d) => d.text)).toContain('Escribe el motivo del movimiento.');
    expect(quantity(b)?.getAttribute('aria-invalid')).toBeNull();
  });

  test('error de tipo: se dice con texto en el grupo de radios', async () => {
    const b = await render({ errors: { kind: 'Elige el tipo de movimiento.' } });
    expect(text(radios(b)[NONE].closest('fieldset'))).toContain('Elige el tipo de movimiento.');
  });

  test('resumen: «Revisa los campos marcados» en un role="alert"', async () => {
    const b = await render({ summary: 'Revisa los campos marcados', errors: { quantity: 'x' } });
    expect([...b.querySelectorAll('[role="alert"]')].map((a) => text(a)).join(' ')).toContain('Revisa los campos marcados');
  });

  test('conflicto 409: un aviso role="alert" con el texto recibido y el formulario conservado', async () => {
    const msg = 'El stock no puede quedar por debajo de lo reservado por pedidos. En almacén: 5; reservado: 2.';
    const b = await render({ conflict: msg, values: { kind: 'merma', quantity: '4', note: 'Pieza dañada' } });
    expect([...b.querySelectorAll('[role="alert"]')].map((a) => text(a)).join(' ')).toContain(msg);
    expect(quantity(b)?.getAttribute('value')).toBe('4');
    expect(note(b)?.textContent).toBe('Pieza dañada');
    expect(radios(b).find((r) => r.hasAttribute('checked'))?.value).toBe('merma');
  });

  test('sin errores no hay ningún role="alert"', async () => {
    expect(await render()).toSatisfy((b: HTMLElement) => b.querySelectorAll('[role="alert"]').length === NONE);
  });

  test('la merma tiene su diálogo de confirmación en el marcado, cerrado por defecto y con nombre accesible', async () => {
    const b = await render();
    const dialogs = b.querySelectorAll('dialog');
    expect(dialogs).toHaveLength(ONE);
    expect(dialogs[NONE].hasAttribute('open')).toBe(false);
    expect(dialogs[NONE].getAttribute('aria-labelledby')).toBeTruthy();
  });

  test('el diálogo tiene un botón que solo cierra y otro que confirma; el de envío del formulario no está dentro del diálogo', async () => {
    const b = await render();
    const buttons = [...(b.querySelector('dialog')?.querySelectorAll('button') ?? [])];
    expect(buttons.some((x) => x.getAttribute('formmethod') === 'dialog')).toBe(true);
    expect(buttons.some((x) => x.getAttribute('formmethod') !== 'dialog')).toBe(true);
    expect(submitters(b).every((x) => !x.closest('dialog'))).toBe(true);
  });

  test('un nombre de reloj hostil se escapa: no crea elementos ni scripts', async () => {
    const b = await render({ productName: HOSTILE });
    expect(b.querySelector('#pwn, img[onerror], script#pwn')).toBeNull();
  });

  test('valores hostiles en cantidad y nota se pintan como texto', async () => {
    const b = await render({ values: { kind: 'entrada', quantity: HOSTILE, note: `</textarea>${HOSTILE}` } });
    expect(b.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(note(b)?.textContent).toBe(`</textarea>${HOSTILE}`);
  });

  test('el formulario no lleva campos ocultos del cliente (actor, usuario, importes ni cifras derivadas)', async () => {
    const names = [...(formOf(await render())?.querySelectorAll('input[type="hidden"]') ?? [])].map((i) => i.getAttribute('name') ?? '');
    ['actor_id', 'user_id', 'order_id', 'quantity_delta', 'on_hand', 'on_hand_after', 'available', 'total', 'amount'].forEach((n) => expect(names, n).not.toContain(n));
  });

  test('las etiquetas «Cantidad» y «Nota» existen', async () => {
    const b = await render();
    expect(hasLabel(b, 'Cantidad')).toBe(true);
    expect(hasLabel(b, 'Nota')).toBe(true);
  });
});

describe('MovementsTable', () => {
  const render = (items: readonly StockMovement[]) => ui(MovementsTable, { items });
  const rows = (b: ParentNode): Element[] => [...b.querySelectorAll('tbody tr')];
  const mixed = (): StockMovement[] => [
    movement({ kind: 'venta', quantity_delta: -TWO, on_hand_after: ON_HAND, order_id: ORDER_ID, actor_id: null, note: null, created_at: '2026-11-28T14:05:00Z' }),
    movement({ kind: 'merma', quantity_delta: -ONE, on_hand_after: ON_HAND + TWO, note: 'Pieza dañada', created_at: '2026-11-27T20:00:00Z' }),
    movement({ kind: 'entrada', quantity_delta: FOUR, on_hand_after: ON_HAND + THREE, created_at: '2026-11-26T05:00:00Z' }),
    movement({ kind: 'ajuste_inventario', quantity_delta: NONE - THREE, on_hand_after: ON_HAND - ONE, note: 'Recuento', created_at: '2026-11-25T05:00:00Z' }),
    movement({ kind: 'devolucion', quantity_delta: ONE, on_hand_after: ON_HAND, created_at: '2026-11-24T05:00:00Z' }),
  ];

  test('una tabla con caption y cabeceras de columna con scope="col"', async () => {
    const b = await render(mixed());
    expect(b.querySelectorAll('table')).toHaveLength(ONE);
    expect(text(b.querySelector('table caption'))).not.toBe('');
    const heads = [...b.querySelectorAll('thead th')];
    expect(heads.length).toBeGreaterThanOrEqual(FOUR);
    heads.forEach((h) => expect(h.getAttribute('scope')).toBe('col'));
  });

  test('las columnas dicen fecha, motivo, cambio, stock final, nota y registrado por', async () => {
    const heads = [...(await render(mixed())).querySelectorAll('thead th')].map((h) => text(h).toLowerCase()).join(' | ');
    ['fecha', 'motivo', 'cambio', 'stock final', 'nota', 'registrado'].forEach((w) => expect(heads).toContain(w));
  });

  test('una fila por movimiento y en el orden recibido (el más reciente primero)', async () => {
    const items = mixed();
    const r = rows(await render(items));
    expect(r).toHaveLength(items.length);
    items.forEach((m, i) => expect(text(r[i])).toContain(MOVEMENT_KIND_LABEL[m.kind]));
  });

  test('el cambio lleva signo explícito: «+4» y «−2» con el menos tipográfico; el stock final es la cifra del servidor', async () => {
    const r = rows(await render(mixed()));
    expect(text(r[TWO])).toContain('+4');
    expect(text(r[NONE])).toContain(`${MINUS}2`);
    expect(text(r[NONE])).not.toContain('-2');
    expect(text(r[THREE])).toContain(`${MINUS}3`);
    expect(text(r[NONE])).toContain(String(ON_HAND));
  });

  test('la fecha es dd/mm/aaaa hh:mm en hora de Lima', async () => {
    const r = rows(await render(mixed()));
    expect(text(r[ONE])).toContain('27/11/2026 15:00');
    expect(text(r[ONE])).toContain(formatDateTimeNumeric('2026-11-27T20:00:00Z'));
    expect(text(r[NONE])).toContain('28/11/2026 09:05');
  });

  test('la venta enlaza a «Pedido · ver» hacia /admin/pedidos/{order_id}; los demás tipos no enlazan', async () => {
    const r = rows(await render(mixed()));
    const link = links(r[NONE]).find((a) => text(a).includes('Pedido'));
    expect(text(link)).toContain('ver');
    expect(link?.getAttribute('href')).toBe(`/admin/pedidos/${ORDER_ID}`);
    r.slice(ONE).forEach((row) => expect(links(row)).toHaveLength(NONE));
  });

  test('el id del pedido se codifica en el enlace (nunca sale de la ruta)', async () => {
    const b = await render([movement({ kind: 'venta', order_id: 'a/../b?x=1#y', quantity_delta: -ONE })]);
    const href = links(b)[NONE]?.getAttribute('href') ?? '';
    expect(href.startsWith('/admin/pedidos/')).toBe(true);
    expect(href).not.toContain('/../');
    expect(href).not.toContain('#');
  });

  test('«registrado por» muestra solo los 8 primeros caracteres del actor y nunca el id completo', async () => {
    const t = text(await render([movement({ actor_id: ACTOR_ID })]));
    expect(t).toContain(ACTOR_ID.slice(NONE, ID_PREFIX));
    expect(t).not.toContain(ACTOR_ID);
  });

  test('sin actor (venta del sistema) se pinta un guion, no «null»', async () => {
    const t = text(await render([movement({ kind: 'venta', actor_id: null, order_id: ORDER_ID, quantity_delta: -ONE })]));
    ['null', 'undefined'].forEach((w) => expect(t, w).not.toContain(w));
  });

  test('la nota respeta los saltos de línea del texto y se pinta como texto', async () => {
    const b = await render([movement({ note: 'Primera línea\nSegunda línea' })]);
    const cell = [...b.querySelectorAll('tbody td')].find((c) => (c.textContent ?? '').includes('Primera línea'));
    expect(cell?.textContent).toContain('Primera línea');
    expect(cell?.textContent).toContain('Segunda línea');
    expect(cell?.textContent).toContain('\n');
  });

  test('una nota hostil no crea elementos', async () => {
    const b = await render([movement({ note: HOSTILE })]);
    expect(b.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(text(b)).toContain('<script id="pwn">');
  });

  test('sin movimientos: «Sin movimientos todavía» y ninguna fila', async () => {
    const b = await render([]);
    expect(text(b)).toContain('Sin movimientos todavía');
    expect(rows(b)).toHaveLength(NONE);
  });

  test('con movimientos no se dice «Sin movimientos todavía»', async () => {
    expect(text(await render(mixed()))).not.toContain('Sin movimientos todavía');
  });

  test('no pinta null, undefined ni NaN con notas ausentes', async () => {
    const t = text(await render([movement({ note: null, actor_id: null })]));
    ['null', 'undefined', 'NaN'].forEach((w) => expect(t, w).not.toContain(w));
  });
});

describe('H-B12 · OrderActions · enlace a Inventario en el diálogo de cancelar', () => {
  const render = (status: OrderStatus, method: 'shipping' | 'pickup' = 'shipping') =>
    ui(OrderActions, { orderId: ADMIN_ORDER_ID, status, canTransitionTo: allowedFrom(status, method), deliveryMethod: method });
  const inventoryLinks = (b: ParentNode): HTMLAnchorElement[] => links(b).filter((a) => text(a) === INVENTORY_LINK);

  test.each(['pagado', 'en_preparacion'] as OrderStatus[])('en un pedido %s el diálogo trae «Registrar la devolución en Inventario» hacia /admin/inventario', async (status) => {
    const b = await render(status);
    const found = inventoryLinks(b.querySelector('dialog')!);
    expect(found).toHaveLength(ONE);
    expect(found[NONE].getAttribute('href')).toBe('/admin/inventario');
  });

  test('el enlace va tras «El stock no se repone automáticamente.»', async () => {
    const dialog = (await render('pagado')).querySelector('dialog')!;
    const t = flat(text(dialog));
    expect(t.indexOf(flat(STOCK_NOTE))).toBeGreaterThanOrEqual(NONE);
    expect(t.indexOf(INVENTORY_LINK)).toBeGreaterThan(t.indexOf(flat(STOCK_NOTE)));
  });

  test('un pedido pendiente de pago no lleva el enlace (la cancelación libera reservas): ni en el diálogo ni fuera', async () => {
    const b = await render('pendiente_pago');
    expect(inventoryLinks(b)).toHaveLength(NONE);
    expect(text(b)).not.toContain('Inventario');
  });

  test.each(['enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'] as OrderStatus[])('un pedido %s no ofrece cancelar y no lleva el enlace', async (status) => {
    expect(inventoryLinks(await render(status))).toHaveLength(NONE);
  });

  test.each(['pagado', 'en_preparacion', 'pendiente_pago'] as OrderStatus[])('el resto del diálogo (%s) no cambia: título, texto, formulario y botones de cancelCopy', async (status) => {
    const dialog = (await render(status)).querySelector('dialog')!;
    const copy = cancelCopy(status);
    expect(flat(text(dialog))).toContain(flat(copy.body));
    expect(text(dialog.querySelector('h2'))).toBe(copy.title);
    const form = dialog.querySelector('form')!;
    expect(form.getAttribute('method')?.toLowerCase()).toBe('post');
    expect([...form.querySelectorAll('input[type="hidden"]')].map((i) => `${i.getAttribute('name')}=${i.getAttribute('value')}`)).toEqual(['_action=transition', 'to=cancelado']);
    expect(form.querySelector('[name="note"]')?.hasAttribute('required')).toBe(true);
    const confirm = [...form.querySelectorAll('button')].find((x) => x.getAttribute('formmethod') !== 'dialog');
    expect(text(confirm)).toBe(copy.confirm);
  });

  test('el enlace no es un botón ni envía el formulario: es un <a> normal, sin target ni rel hacia fuera', async () => {
    const a = inventoryLinks((await render('pagado')).querySelector('dialog')!)[NONE];
    expect(a.tagName).toBe('A');
    expect(a.getAttribute('target')).toBeNull();
    expect(a.getAttribute('href')?.startsWith('/')).toBe(true);
  });

  test('el diálogo sigue siendo único y cerrado por defecto', async () => {
    const dialogs = (await render('pagado')).querySelectorAll('dialog');
    expect(dialogs).toHaveLength(ONE);
    expect(dialogs[NONE].hasAttribute('open')).toBe(false);
  });
});

describe('DashboardStock · cada fila enlaza al detalle de inventario', () => {
  const rows = (b: ParentNode): Element[] => [...b.querySelectorAll('tbody tr')];

  test('el nombre de cada fila enlaza a /admin/inventario/{product_id}', async () => {
    const items = lowStockItems();
    const r = rows(await ui(DashboardStock, { items }));
    expect(r).toHaveLength(items.length);
    r.forEach((row, i) => expect(row.querySelector('a')?.getAttribute('href')).toBe(`/admin/inventario/${items[i].product_id}`));
  });

  test('el id del producto se codifica en el enlace', async () => {
    const b = await ui(DashboardStock, { items: [stockItem(NONE, { product_id: 'a/../b?x=1#y' })] });
    const href = rows(b)[NONE].querySelector('a')?.getAttribute('href') ?? '';
    expect(href.startsWith('/admin/inventario/')).toBe(true);
    expect(href).not.toContain('/../');
    expect(href).not.toContain('#');
  });

  test('ninguna fila sigue enlazando a /admin/productos/', async () => {
    const b = await ui(DashboardStock, { items: lowStockItems() });
    links(b).forEach((a) => expect(a.getAttribute('href')).not.toContain('/admin/productos/'));
  });
});
