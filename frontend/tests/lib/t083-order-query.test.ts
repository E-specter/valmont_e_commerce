import { describe, expect, test } from 'vitest';
import { orderListHref, parseOrderListQuery } from '../../src/lib/purchase/order-query';
import { ORDER_GROUPS, type OrderGroup } from '../../src/lib/purchase/order-status';

// T-083 · lib/purchase/order-query.ts (puro): `estado` por lista blanca de grupos, `page` entero 1…1000, todo lo demás se ignora (RT-C3).
const BASE = '/cuenta/pedidos';
const FIRST = 1;
const MAX_PAGE = 1000;
const NONE = 0;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const TEN = 10;
const MID = 37;
const NEAR_MAX = 999;
const HUGE = 100_000;
const sp = (q: string): URLSearchParams => new URLSearchParams(q);
const GROUPS = ORDER_GROUPS.map((g) => g.key);
const FILTERED = GROUPS.filter((g) => g !== 'todos');

describe('parseOrderListQuery · valores válidos', () => {
  test('sin consulta: todos y página 1', () => {
    expect(parseOrderListQuery(sp(''))).toEqual({ group: 'todos', page: FIRST });
  });

  test.each(GROUPS)('estado=%s es un grupo válido', (g) => {
    expect(parseOrderListQuery(sp(`estado=${g}`)).group).toBe(g);
  });

  test.each([[FIRST], [TWO], [MID], [NEAR_MAX], [MAX_PAGE]])('page=%i entra tal cual', (n) => {
    expect(parseOrderListQuery(sp(`page=${n}`)).page).toBe(n);
  });

  test('estado y page a la vez', () => {
    expect(parseOrderListQuery(sp('estado=en-proceso&page=3'))).toEqual({ group: 'en-proceso', page: THREE });
  });

  test('devuelve solo `group` y `page` (page_size es fijo y no se expone ni se lee)', () => {
    expect(Object.keys(parseOrderListQuery(sp('estado=cancelado&page=2&page_size=50'))).sort()).toEqual(['group', 'page']);
  });
});

describe('parseOrderListQuery · entradas hostiles se ignoran', () => {
  const BAD_GROUPS = ['x', '', 'PAGADO', 'Por-Pagar', 'pagado', 'pendiente_pago', 'cancelado,pagado', 'en-proceso ', ' en-proceso', '../x', '<script>', '%00', 'null', 'todos;DROP'];
  test.each(BAD_GROUPS)('estado=%j → todos', (v) => {
    expect(parseOrderListQuery(new URLSearchParams({ estado: v })).group).toBe('todos');
  });

  const BAD_PAGES = ['0', '-1', 'abc', '', '1.5', '1e1', '1001', '99999', '12345678901234567890', 'NaN', 'Infinity', '0x10', '+', '<script>', '%00', '٣'];
  test.each(BAD_PAGES)('page=%j → 1', (v) => {
    expect(parseOrderListQuery(new URLSearchParams({ page: v })).page).toBe(FIRST);
  });

  test('claves ajenas (status, user_id, page_size, q, volver) no cambian el resultado', () => {
    const base = parseOrderListQuery(sp('estado=entregado&page=2'));
    const noisy = parseOrderListQuery(sp('estado=entregado&page=2&status=pagado&user_id=x&page_size=500&q=zzz&volver=//evil.example&order_by=total'));
    expect(noisy).toEqual(base);
  });

  test('claves repetidas: siempre un grupo válido y una página dentro del rango', () => {
    const out = parseOrderListQuery(sp('estado=x&estado=cancelado&page=0&page=7&page=abc'));
    expect(GROUPS).toContain(out.group);
    expect(out.page).toBeGreaterThanOrEqual(FIRST);
    expect(out.page).toBeLessThanOrEqual(MAX_PAGE);
  });

  test('una consulta enorme no rompe ni cambia el resultado', () => {
    const out = parseOrderListQuery(sp(`estado=${'a'.repeat(HUGE)}&page=${'9'.repeat(HUGE)}`));
    expect(out).toEqual({ group: 'todos', page: FIRST });
  });
});

describe('orderListHref', () => {
  test('todos y página 1: la ruta limpia, sin estado=todos ni page=1', () => {
    expect(orderListHref({ group: 'todos', page: FIRST })).toBe(BASE);
  });

  test.each(FILTERED)('estado=%s en la página 1: solo el estado', (g) => {
    expect(orderListHref({ group: g, page: FIRST })).toBe(`${BASE}?estado=${g}`);
  });

  test('página > 1 con todos: solo page', () => {
    expect(orderListHref({ group: 'todos', page: FOUR })).toBe(`${BASE}?page=4`);
  });

  test('estado y página: orden alfabético (estado antes que page)', () => {
    expect(orderListHref({ group: 'por-pagar', page: TWO })).toBe(`${BASE}?estado=por-pagar&page=2`);
  });

  test('la salida siempre es una ruta interna sin origen, esquema ni saltos de línea', () => {
    GROUPS.forEach((group) =>
      [FIRST, TWO, MAX_PAGE].forEach((page) => {
        const href = orderListHref({ group, page });
        expect(href.startsWith(`${BASE}`)).toBe(true);
        expect(href.includes('//')).toBe(false);
        expect(href.includes('\n') || href.includes('\r') || href.includes('\\')).toBe(false);
        expect(href.includes('todos')).toBe(false);
      }),
    );
  });

  test('ida y vuelta: parsear lo que se genera devuelve lo mismo', () => {
    GROUPS.forEach((group) =>
      [FIRST, TWO, TEN, MAX_PAGE].forEach((page) => {
        const href = orderListHref({ group, page });
        const query = new URL(href, 'http://x.test').searchParams;
        expect(parseOrderListQuery(query)).toEqual({ group, page });
      }),
    );
  });

  test('un grupo fuera de la lista (forzado por tipos) no inyecta nada en la ruta', () => {
    const href = orderListHref({ group: '"><script>' as OrderGroup, page: FIRST });
    expect(href.includes('<')).toBe(false);
    expect(href.includes('"')).toBe(false);
    expect(href.startsWith(BASE)).toBe(true);
    expect(href.length).toBeGreaterThan(NONE);
  });
});
