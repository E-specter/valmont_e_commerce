import { describe, expect, test } from 'vitest';
import OrderCard from '../../src/components/orders/OrderCard.astro';
import OrderFilters from '../../src/components/orders/OrderFilters.astro';
import { formatDate, formatMoney } from '../../src/lib/format';
import { ORDER_GROUPS, ORDER_STATUSES, customerBadge, type OrderGroup } from '../../src/lib/purchase/order-status';
import type { OrderStatus } from '../../src/lib/api/orders';
import { money, norm, orderId, orderSummaryBody } from '../helpers/t083';
import { text, ui } from '../helpers/ui';

// T-083 · OrderCard y OrderFilters (STATUS ui §11.7). `OrderCard` Props `{ order, now? }`; `OrderFilters` Props `{ active, hrefFor }`.
// «Pedido {number}», fecha (Lima), Badge del estado, «{n} artículos», total (formatMoney), «Ver detalle»; solo `pendiente_pago` lleva «Pagar» y cuenta atrás
// calculada con la hora del servidor (la prop `now`); `expirado` dice «Venció»; sin miniaturas (D-CP4 A).
const NONE = 0;
const ONE = 1;
const THREE = 3;
const LONG = 120;
const SECONDS_20_MIN = 1200;
const SECONDS_30_MIN = 1800;
const NOW = Date.parse('2030-01-01T00:00:00Z');
const IN_20_MIN = '2030-01-01T00:20:00Z';
const IN_30_MIN = '2030-01-01T00:30:00Z';
const TEN_MINUTES_MS = 600_000;
const THIRTY_MINUTES_MS = 1_800_000;
const TEN_MINUTES_AFTER = NOW + TEN_MINUTES_MS;
const PRICE_250000 = 250000;

type Order = ReturnType<typeof orderSummaryBody>;
const order = (over: Record<string, unknown> = {}): Order => orderSummaryBody({ id: orderId, expires_at: null, ...over });
const card = async (o: Order, now: number = NOW) => {
  const body = await ui(OrderCard, { order: o, now });
  const links = [...body.querySelectorAll('a')] as HTMLAnchorElement[];
  return {
    body,
    content: norm(text(body)),
    links,
    link: (label: string) => links.find((a) => norm(text(a)).includes(label)),
    countdown: body.querySelector('time[data-countdown]'),
  };
};

describe('OrderCard · contenido', () => {
  test('«Pedido {número}», «{n} artículos» y el total con formatMoney', async () => {
    const { content } = await card(order({ number: 'VAL-000777', item_count: THREE, total: money(PRICE_250000) }));
    expect(content).toContain('Pedido VAL-000777');
    expect(content).toContain('3 artículos');
    expect(content).toContain(norm(formatMoney(money(PRICE_250000))));
    expect(content).toContain('S/ 2,500');
  });

  test('un solo artículo: el texto sigue indicando la cantidad (1 artículo)', async () => {
    expect((await card(order({ item_count: ONE }))).content).toContain('1 artículo');
  });

  test('la fecha sale en la hora de Lima: 03:30 UTC del 10/03 es todavía el 9 de marzo', async () => {
    const { content } = await card(order({ created_at: '2026-03-10T03:30:00Z' }));
    expect(content).toContain('9 de marzo de 2026');
    expect(content).not.toContain('10 de marzo de 2026');
    expect(content).toContain(formatDate('2026-03-10T03:30:00Z'));
  });

  test('«Ver detalle» enlaza al detalle del pedido (una sola vez)', async () => {
    const { links } = await card(order());
    const detail = links.filter((a) => norm(text(a)).includes('Ver detalle'));
    expect(detail).toHaveLength(ONE);
    expect(detail[NONE].getAttribute('href')).toBe(`/cuenta/pedidos/${orderId}`);
  });

  test.each(ORDER_STATUSES)('estado %s: el Badge lleva la etiqueta y el tono de customerBadge', async (status: OrderStatus) => {
    const { body } = await card(order({ status, expires_at: status === 'pendiente_pago' ? IN_30_MIN : null }));
    const badge = body.querySelector('[data-tone]');
    expect(badge, 'falta el Badge').not.toBeNull();
    expect(norm(text(badge))).toBe(customerBadge(status).label);
    expect(badge?.getAttribute('data-tone')).toBe(customerBadge(status).tone);
  });

  test('sin miniaturas: ninguna imagen ni figura, aunque el servidor enviara una', async () => {
    const { body } = await card(order({ images: [{ url: 'https://img.test/x.jpg', alt: 'x' }], image: { url: 'https://img.test/x.jpg', alt: 'x' } }));
    expect(body.querySelector('img, picture, svg[role="img"], [role="img"]')).toBeNull();
  });

  test('no pinta identificadores internos ni campos que el listado no trae', async () => {
    const { content } = await card(order({ user_id: 'u-secreto-1234', recipient_name: 'Nombre Ajeno' }));
    expect(content).not.toContain('u-secreto-1234');
    expect(content).not.toContain('Nombre Ajeno');
    expect(content).not.toContain(orderId);
  });

  test('un número hostil o de 120 caracteres se pinta como texto, completo y sin marcado', async () => {
    const hostile = await card(order({ number: '<img src=x onerror=alert(1)>' }));
    expect(hostile.body.querySelector('img')).toBeNull();
    expect([...hostile.body.querySelectorAll('*')].some((el) => el.hasAttribute('onerror'))).toBe(false);
    expect(hostile.content).toContain('<img src=x onerror=alert(1)>');
    const long = await card(order({ number: 'V'.repeat(LONG) }));
    expect(long.content).toContain('V'.repeat(LONG));
  });
});

describe('OrderCard · «Pagar» y cuenta atrás (solo pendiente_pago)', () => {
  test('pendiente_pago: «Pagar» enlaza a /checkout/pago/{id}', async () => {
    const { link } = await card(order({ status: 'pendiente_pago', expires_at: IN_30_MIN }));
    expect(link('Pagar')?.getAttribute('href')).toBe(`/checkout/pago/${orderId}`);
  });

  test.each(ORDER_STATUSES.filter((s) => s !== 'pendiente_pago'))('estado %s: ni «Pagar» ni cuenta atrás', async (status: OrderStatus) => {
    const { link, countdown, content } = await card(order({ status, expires_at: IN_30_MIN }));
    expect(link('Pagar')).toBeUndefined();
    expect(countdown).toBeNull();
    expect(content).not.toContain('Pagar');
  });

  test('la cuenta atrás parte de la hora del servidor (`now`), no de la del navegador: 30 y 20 minutos', async () => {
    const thirty = await card(order({ status: 'pendiente_pago', expires_at: IN_30_MIN }));
    expect(thirty.countdown?.getAttribute('data-seconds')).toBe(String(SECONDS_30_MIN));
    const twenty = await card(order({ status: 'pendiente_pago', expires_at: IN_20_MIN }));
    expect(twenty.countdown?.getAttribute('data-seconds')).toBe(String(SECONDS_20_MIN));
    const later = await card(order({ status: 'pendiente_pago', expires_at: IN_30_MIN }), TEN_MINUTES_AFTER);
    expect(later.countdown?.getAttribute('data-seconds')).toBe(String(SECONDS_20_MIN));
  });

  test('el texto de la cuenta atrás es legible (no «NaN») y empieza por «Vence»', async () => {
    const { countdown } = await card(order({ status: 'pendiente_pago', expires_at: IN_30_MIN }));
    expect(norm(text(countdown)).startsWith('Vence')).toBe(true);
    expect(norm(text(countdown))).not.toContain('NaN');
  });

  test('un pedido pendiente ya vencido por la hora del servidor dice «Venció»', async () => {
    const { content, countdown } = await card(order({ status: 'pendiente_pago', expires_at: IN_20_MIN }), NOW + THIRTY_MINUTES_MS);
    expect(content).toContain('Venció');
    if (countdown) expect(Number(countdown.getAttribute('data-seconds'))).toBeLessThanOrEqual(NONE);
  });

  test('expirado: dice «Venció» y no ofrece pagar', async () => {
    const { content, link } = await card(order({ status: 'expirado', expires_at: '2020-01-01T00:00:00Z' }));
    expect(content).toContain('Venció');
    expect(link('Pagar')).toBeUndefined();
  });

  test('pendiente_pago sin `expires_at`: «Pagar» sigue y no hay un contador roto', async () => {
    const { link, countdown, content } = await card(order({ status: 'pendiente_pago', expires_at: null }));
    expect(link('Pagar')).toBeDefined();
    expect(content).not.toContain('NaN');
    if (countdown) expect(countdown.getAttribute('data-seconds')).not.toBe('NaN');
  });
});

describe('OrderFilters', () => {
  const hrefFor = (g: OrderGroup): string => (g === 'todos' ? '/cuenta/pedidos' : `/cuenta/pedidos?estado=${g}`);
  const filters = async (active: OrderGroup) => {
    const body = await ui(OrderFilters, { active, hrefFor });
    const nav = body.querySelector('nav[aria-label="Filtrar pedidos por estado"]');
    const links = [...(nav?.querySelectorAll('a') ?? [])] as HTMLAnchorElement[];
    return { nav, links };
  };

  test('un nav con nombre accesible y un enlace por grupo, en el orden del diseño', async () => {
    const { nav, links } = await filters('todos');
    expect(nav).not.toBeNull();
    expect(links.map((a) => norm(text(a)))).toEqual(['Todos', 'Por pagar', 'En proceso', 'Enviado', 'Entregado', 'Cancelado']);
    expect(links).toHaveLength(ORDER_GROUPS.length);
  });

  test('cada enlace usa hrefFor(grupo)', async () => {
    const { links } = await filters('todos');
    links.forEach((a, i) => expect(a.getAttribute('href')).toBe(hrefFor(ORDER_GROUPS[i].key)));
  });

  test.each(ORDER_GROUPS.map((g) => g.key))('activo=%s: solo ese enlace lleva aria-current', async (active) => {
    const { links } = await filters(active);
    const current = links.filter((a) => a.hasAttribute('aria-current') && a.getAttribute('aria-current') !== 'false');
    expect(current).toHaveLength(ONE);
    expect(norm(text(current[NONE]))).toBe(ORDER_GROUPS.find((g) => g.key === active)?.label);
  });

  test('son enlaces (GET): sin botones ni formularios', async () => {
    const body = await ui(OrderFilters, { active: 'todos', hrefFor });
    expect(body.querySelector('form, button, input, select')).toBeNull();
  });
});
