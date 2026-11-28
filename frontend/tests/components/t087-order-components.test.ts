import { describe, expect, test } from 'vitest';
import OrderActions from '../../src/components/orders/OrderActions.astro';
import OrderProgress from '../../src/components/orders/OrderProgress.astro';
import { formatDate } from '../../src/lib/format';
import { ORDER_STATUSES, PROGRESS_STEPS } from '../../src/lib/purchase/order-status';
import type { OrderHistoryEntry, OrderStatus } from '../../src/lib/api/orders';
import { HOSTILE, norm, orderDetailBody, orderId } from '../helpers/t083';
import { text, ui } from '../helpers/ui';

// T-087 · OrderProgress `{ method, status, history }` y OrderActions `{ order, canPay, attemptsLeft }` (STATUS ui §11.7).
// Progreso: «Pedido creado» + PROGRESS_STEPS[method], fecha de Lima por paso, el actual con aria-current="step", los futuros «Pendiente»;
// cancelado/expirado → solo los pasos alcanzados y un paso final «Cancelado»/«Vencido».
// Acciones: los controles salen de `can_cancel`, de `pendiente_pago` y de `canPay` del servidor; la interfaz no decide permisos.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const SECONDS_LEFT = 1500;
const STEP_LABEL: Record<string, string> = {
  pagado: 'Pagado',
  en_preparacion: 'En preparación',
  enviado: 'Enviado',
  listo_para_recojo: 'Listo para recojo',
  entregado: 'Entregado',
};
const DAYS: Record<string, string> = {
  pendiente_pago: '2026-11-20T15:00:00Z',
  pagado: '2026-11-21T16:00:00Z',
  en_preparacion: '2026-11-22T17:00:00Z',
  enviado: '2026-11-23T18:00:00Z',
  listo_para_recojo: '2026-11-23T18:00:00Z',
  entregado: '2026-11-24T19:00:00Z',
  cancelado: '2026-11-25T20:00:00Z',
  expirado: '2026-11-25T21:00:00Z',
};

const entry = (status: OrderStatus, from: OrderStatus | null, at = DAYS[status]): OrderHistoryEntry => ({ from_status: from, status, at, actor: 'system' });
/** Historial que llega hasta `last` por el camino de `method`. */
function historyUpTo(method: 'shipping' | 'pickup', last: OrderStatus): OrderHistoryEntry[] {
  const path: OrderStatus[] = ['pendiente_pago', ...PROGRESS_STEPS[method]];
  const upto = path.indexOf(last);
  const chain = upto === -ONE ? path : path.slice(NONE, upto + ONE);
  return chain.map((s, i) => entry(s, i === NONE ? null : chain[i - ONE]));
}

const progress = async (props: { method: 'shipping' | 'pickup'; status: OrderStatus; history: OrderHistoryEntry[] }) => {
  const body = await ui(OrderProgress, props);
  const items = [...body.querySelectorAll('li')];
  return {
    body,
    items,
    labels: items.map((li) => norm(text(li))),
    current: [...body.querySelectorAll('[aria-current="step"]')],
    // El texto de un paso futuro termina en «Pendiente» (etiqueta y estado van pegados, sin fecha).
    pendientes: items.filter((li) => norm(text(li)).endsWith('Pendiente')),
  };
};

describe('OrderProgress · envío y recojo', () => {
  test('envío en «pagado»: 5 pasos en orden, el actual es «Pagado», con fecha en los alcanzados y «Pendiente» en los futuros', async () => {
    const { items, labels, current, pendientes } = await progress({ method: 'shipping', status: 'pagado', history: historyUpTo('shipping', 'pagado') });
    expect(items).toHaveLength(FIVE);
    const order = ['Pedido creado', 'Pagado', 'En preparación', 'Enviado', 'Entregado'];
    order.forEach((label, i) => expect(labels[i].startsWith(label), `${i}: ${labels[i]}`).toBe(true));
    expect(current).toHaveLength(ONE);
    expect(norm(text(current[NONE]))).toContain('Pagado');
    expect(pendientes).toHaveLength(THREE);
    expect(labels[NONE]).toContain(norm(formatDate(DAYS.pendiente_pago, 'datetime')));
    expect(labels[ONE]).toContain(norm(formatDate(DAYS.pagado, 'datetime')));
  });

  test('recojo: el tercer paso es «Listo para recojo» y no existe «Enviado»', async () => {
    const { labels } = await progress({ method: 'pickup', status: 'pagado', history: historyUpTo('pickup', 'pagado') });
    expect(labels[THREE].startsWith('Listo para recojo')).toBe(true);
    expect(labels.some((l) => l.startsWith('Enviado'))).toBe(false);
  });

  test('envío: nunca aparece «Listo para recojo»', async () => {
    const { labels } = await progress({ method: 'shipping', status: 'enviado', history: historyUpTo('shipping', 'enviado') });
    expect(labels.some((l) => l.includes('Listo para recojo'))).toBe(false);
  });

  const IN_FLIGHT: [OrderStatus, string, number][] = [
    ['pagado', 'Pagado', THREE],
    ['en_preparacion', 'En preparación', TWO],
    ['enviado', 'Enviado', ONE],
  ];
  test.each(IN_FLIGHT)('envío en %s: el paso actual es «%s» y quedan %i por cumplir', async (status, label, left) => {
    const { current, pendientes } = await progress({ method: 'shipping', status, history: historyUpTo('shipping', status) });
    expect(current).toHaveLength(ONE);
    expect(norm(text(current[NONE]))).toContain(label);
    expect(pendientes).toHaveLength(left);
  });

  test('recojo en listo_para_recojo: actual «Listo para recojo» y uno pendiente', async () => {
    const { current, pendientes } = await progress({ method: 'pickup', status: 'listo_para_recojo', history: historyUpTo('pickup', 'listo_para_recojo') });
    expect(norm(text(current[NONE]))).toContain('Listo para recojo');
    expect(pendientes).toHaveLength(ONE);
  });

  test('pendiente_pago: «Pedido creado» es el actual y los cuatro pasos siguientes están «Pendiente»', async () => {
    const { current, pendientes, labels } = await progress({ method: 'shipping', status: 'pendiente_pago', history: historyUpTo('shipping', 'pendiente_pago') });
    expect(current).toHaveLength(ONE);
    expect(norm(text(current[NONE]))).toContain('Pedido creado');
    expect(pendientes).toHaveLength(FOUR);
    expect(labels[NONE]).toContain(norm(formatDate(DAYS.pendiente_pago, 'datetime')));
  });

  test.each(['shipping', 'pickup'] as const)('%s entregado: todo cumplido, sin «Pendiente», y como mucho un paso actual (el último)', async (method) => {
    const { items, pendientes, current, labels } = await progress({ method, status: 'entregado', history: historyUpTo(method, 'entregado') });
    expect(items).toHaveLength(FIVE);
    expect(pendientes).toHaveLength(NONE);
    expect(current.length).toBeLessThanOrEqual(ONE);
    if (current.length === ONE) expect(norm(text(current[NONE]))).toContain('Entregado');
    expect(labels[FOUR]).toContain(norm(formatDate(DAYS.entregado, 'datetime')));
  });

  test('un solo paso con aria-current en cualquier estado en curso', async () => {
    const states = ORDER_STATUSES.filter((s) => s !== 'cancelado' && s !== 'expirado' && s !== 'entregado');
    await Promise.all(
      states.map(async (status) => {
        const method = status === 'listo_para_recojo' ? 'pickup' : 'shipping';
        const { current } = await progress({ method, status, history: historyUpTo(method, status) });
        expect(current.length, status).toBe(ONE);
      }),
    );
  });

  test('las fechas salen en la hora de Lima (UTC-5): 03:30 UTC del 10/03 es el 9 de marzo', async () => {
    const history = [entry('pendiente_pago', null, '2026-03-10T03:30:00Z')];
    const { labels } = await progress({ method: 'shipping', status: 'pendiente_pago', history });
    expect(labels[NONE]).toContain('9 de marzo de 2026');
    expect(labels[NONE]).not.toContain('10 de marzo de 2026');
  });

  test('un paso alcanzado sin entrada en el historial no rompe la página ni pinta «Invalid Date» o «undefined»', async () => {
    const { body, items } = await progress({ method: 'shipping', status: 'enviado', history: [entry('pendiente_pago', null)] });
    expect(items).toHaveLength(FIVE);
    expect(text(body)).not.toContain('Invalid Date');
    expect(text(body)).not.toContain('undefined');
    expect(text(body)).not.toContain('NaN');
  });

  test('es una lista ordenada y no emite formularios ni botones', async () => {
    const { body } = await progress({ method: 'shipping', status: 'pagado', history: historyUpTo('shipping', 'pagado') });
    expect(body.querySelector('ol')).not.toBeNull();
    expect(body.querySelector('form, button, a, input')).toBeNull();
  });
});

describe('OrderProgress · cancelado y expirado', () => {
  test('cancelado desde pendiente: solo «Pedido creado» y «Cancelado» (con fecha); ni pasos futuros ni «Pendiente»', async () => {
    const history = [entry('pendiente_pago', null), entry('cancelado', 'pendiente_pago')];
    const { items, labels, pendientes } = await progress({ method: 'shipping', status: 'cancelado', history });
    expect(items).toHaveLength(TWO);
    expect(labels[NONE].startsWith('Pedido creado')).toBe(true);
    expect(labels[ONE].startsWith('Cancelado')).toBe(true);
    expect(labels[ONE]).toContain(norm(formatDate(DAYS.cancelado, 'datetime')));
    expect(pendientes).toHaveLength(NONE);
    ['Pagado', 'En preparación', 'Enviado', 'Entregado'].forEach((l) => expect(labels.join(' ')).not.toContain(l));
  });

  test('cancelado después de pagar: «Pedido creado», «Pagado» y «Cancelado»', async () => {
    const history = [entry('pendiente_pago', null), entry('pagado', 'pendiente_pago'), entry('cancelado', 'pagado')];
    const { items, labels } = await progress({ method: 'shipping', status: 'cancelado', history });
    expect(items).toHaveLength(THREE);
    ['Pedido creado', 'Pagado', 'Cancelado'].forEach((l, i) => expect(labels[i].startsWith(l), labels[i]).toBe(true));
  });

  test('expirado: el paso final es «Vencido» (no «Expirado») y también hay solo pasos alcanzados', async () => {
    const history = [entry('pendiente_pago', null), entry('expirado', 'pendiente_pago')];
    const { items, labels, pendientes } = await progress({ method: 'pickup', status: 'expirado', history });
    expect(items).toHaveLength(TWO);
    expect(labels[ONE].startsWith('Vencido')).toBe(true);
    expect(labels[ONE]).toContain(norm(formatDate(DAYS.expirado, 'datetime')));
    expect(labels.join(' ')).not.toContain('Expirado');
    expect(pendientes).toHaveLength(NONE);
  });
});

// ---- OrderActions ----------------------------------------------------------------------------------------------------
type Detail = ReturnType<typeof orderDetailBody>;
const detail = (over: Record<string, unknown> = {}): Detail => orderDetailBody({ id: orderId, number: 'VAL-000123', expires_in_seconds: SECONDS_LEFT, ...over });
const actions = async (order: Detail, canPay: boolean, attemptsLeft: number) => {
  const body = await ui(OrderActions, { order, canPay, attemptsLeft });
  const links = [...body.querySelectorAll('a')] as HTMLAnchorElement[];
  const dialog = body.querySelector('dialog');
  const outside = (el: Element): boolean => !el.closest('dialog');
  const controls = [...body.querySelectorAll('button, a')].filter(outside).map((el) => norm(text(el)));
  return {
    body,
    dialog,
    links,
    controls,
    pay: links.find((a) => norm(text(a)) === 'Pagar'),
    trigger: body.querySelector('button[command="show-modal"]'),
    rebuy: [...body.querySelectorAll('form')].find((f) => f.querySelector('input[name="_action"][value="rebuy"]')),
    time: body.querySelector('time[data-countdown]'),
  };
};

describe('OrderActions · pendiente_pago', () => {
  const pending = (over: Record<string, unknown> = {}) => detail({ status: 'pendiente_pago', can_cancel: true, ...over });

  test('«Pagar» enlaza a /checkout/pago/{id} y hay cuenta atrás con los segundos del servidor', async () => {
    const { pay, time } = await actions(pending(), true, FOUR);
    expect(pay?.getAttribute('href')).toBe(`/checkout/pago/${orderId}`);
    expect(time?.getAttribute('data-seconds')).toBe(String(SECONDS_LEFT));
  });

  test('can_cancel: «Cancelar pedido» abre un diálogo modal (command/commandfor) con el texto exacto', async () => {
    const { trigger, dialog } = await actions(pending(), true, FOUR);
    expect(trigger).not.toBeNull();
    expect(norm(text(trigger))).toBe('Cancelar pedido');
    expect(dialog?.id).toBeTruthy();
    expect(trigger?.getAttribute('commandfor')).toBe(dialog?.id);
    expect(norm(text(dialog?.querySelector('h2')))).toBe('¿Cancelar el pedido VAL-000123?');
    expect(norm(text(dialog))).toContain('Liberaremos los relojes reservados. No se te ha cobrado nada.');
    const labels = [...(dialog?.querySelectorAll('button') ?? [])].map((b) => norm(text(b)));
    expect(labels).toEqual(expect.arrayContaining(['Volver', 'Cancelar pedido']));
  });

  test('el formulario del diálogo es POST y solo trae `_action=cancel` (ninguna otra clave con nombre)', async () => {
    const { dialog } = await actions(pending(), true, FOUR);
    const form = dialog?.querySelector('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    const named = [...(form?.querySelectorAll('[name]') ?? [])].map((el) => `${el.getAttribute('name')}=${el.getAttribute('value')}`);
    expect(named).toEqual(['_action=cancel']);
  });

  test('sin can_cancel (el servidor no lo permite): no hay botón, ni diálogo, ni texto «Cancelar pedido»', async () => {
    const { trigger, dialog, body } = await actions(pending({ can_cancel: false }), true, FOUR);
    expect(trigger).toBeNull();
    expect(dialog).toBeNull();
    expect(norm(text(body))).not.toContain('Cancelar pedido');
  });

  test('sin canPay (cinco rechazos): no se ofrece «Pagar»', async () => {
    const { pay, links } = await actions(pending(), false, NONE);
    expect(pay).toBeUndefined();
    expect(links.some((a) => (a.getAttribute('href') ?? '').includes('/checkout/pago'))).toBe(false);
  });

  test('canPay falso con intentos restantes tampoco ofrece «Pagar» (manda el servidor)', async () => {
    expect((await actions(pending(), false, THREE)).pay).toBeUndefined();
  });

  test('un pedido pendiente no ofrece «Volver a comprar»', async () => {
    const { rebuy, controls } = await actions(pending(), true, FOUR);
    expect(rebuy).toBeUndefined();
    expect(controls).not.toContain('Volver a comprar');
  });

  test('el número hostil del pedido se pinta como texto en el título del diálogo', async () => {
    const { dialog, body } = await actions(pending({ number: HOSTILE }), true, FOUR);
    expect(dialog?.querySelector('img')).toBeNull();
    expect([...body.querySelectorAll('*')].some((el) => el.hasAttribute('onerror'))).toBe(false);
  });
});

describe('OrderActions · cualquier otro estado', () => {
  const OTHERS = ORDER_STATUSES.filter((s) => s !== 'pendiente_pago');

  test.each(OTHERS)('%s: «Volver a comprar» (secundario) en un formulario POST con solo `_action=rebuy`', async (status) => {
    const { rebuy, controls } = await actions(detail({ status, can_cancel: false, expires_in_seconds: null }), false, NONE);
    expect(rebuy, 'falta el formulario de recompra').toBeDefined();
    expect(rebuy?.getAttribute('method')?.toLowerCase()).toBe('post');
    const named = [...(rebuy?.querySelectorAll('[name]') ?? [])].map((el) => `${el.getAttribute('name')}=${el.getAttribute('value')}`);
    expect(named).toEqual(['_action=rebuy']);
    expect(controls).toContain('Volver a comprar');
  });

  test.each(OTHERS)('%s: nunca «Pagar» ni cuenta atrás, aunque canPay sea verdadero', async (status) => {
    const { pay, time } = await actions(detail({ status, can_cancel: false, expires_in_seconds: null }), true, FOUR);
    expect(pay).toBeUndefined();
    expect(time).toBeNull();
  });

  test.each(OTHERS)('%s con can_cancel=false: no hay cancelación', async (status) => {
    const { trigger, dialog } = await actions(detail({ status, can_cancel: false, expires_in_seconds: null }), false, NONE);
    expect(trigger).toBeNull();
    expect(dialog).toBeNull();
  });

  test('ningún formulario de recompra lleva identificadores, cantidades ni importes', async () => {
    const { rebuy } = await actions(detail({ status: 'pagado', can_cancel: false, expires_in_seconds: null }), false, NONE);
    expect(rebuy?.querySelector('input[name]:not([name="_action"]), select[name], textarea[name]')).toBeNull();
  });
});
