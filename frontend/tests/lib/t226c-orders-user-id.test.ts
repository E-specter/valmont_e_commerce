import { describe, expect, test } from 'vitest';
import { listAdminOrders } from '../../src/lib/api/admin-orders';
import { orderQueryString, parseOrderQuery } from '../../src/lib/admin/order-query';
import { cleanQuery, recorder } from '../helpers/t144';

// T-226c · filtro `user_id` del listado de pedidos (ORDERS-R22): aditivo. Sin `user_id` todo queda idéntico al comportamiento anterior
// (los tests de T-084 y T-144 siguen en pie); con `user_id` solo viaja un UUID, normalizado a minúsculas.
const ONE = 1;
const TWO = 2;
const PAGE_SIZE = 20;
const USER = '3f1c9a2e-5b7d-4c1e-9a10-0123456789ab';
const USER_UPPER = '3F1C9A2E-5B7D-4C1E-9A10-0123456789AB';
const sp = (s: string): URLSearchParams => new URLSearchParams(s);

describe('listAdminOrders · user_id', () => {
  test('con user_id viaja en la consulta junto al resto', async () => {
    const { transport, seen } = recorder(() => ({ items: [], total: 0, page: ONE, page_size: PAGE_SIZE }));
    await listAdminOrders(transport, { user_id: USER, status: 'pagado', q: 'ana', created_from: '2026-11-01', created_to: '2026-11-27', page: TWO, page_size: PAGE_SIZE });
    expect(seen[0]).toMatchObject({ method: 'GET', path: '/orders/admin' });
    expect(cleanQuery(seen[0].query)).toEqual({
      user_id: USER, status: 'pagado', q: 'ana', created_from: '2026-11-01', created_to: '2026-11-27', page: TWO, page_size: PAGE_SIZE,
    });
  });

  test('sin user_id la petición es idéntica a la de antes (ninguna clave nueva)', async () => {
    const { transport, last } = recorder(() => ({ items: [], total: 0, page: ONE, page_size: PAGE_SIZE }));
    await listAdminOrders(transport, { status: 'pagado', page: ONE });
    expect(cleanQuery(last().query)).toEqual({ status: 'pagado', page: ONE });
    expect(Object.keys(last().query ?? {})).not.toContain('actor_id');
  });

  test('la lista cerrada sigue cerrada: claves ajenas no viajan, ni siquiera junto a user_id', async () => {
    const { transport, last } = recorder(() => ({ items: [], total: 0, page: ONE, page_size: PAGE_SIZE }));
    await listAdminOrders(transport, { user_id: USER, email: 'a@b.test', actor_id: USER, sort: 'x' } as never);
    expect(cleanQuery(last().query)).toEqual({ user_id: USER });
  });
});

describe('parseOrderQuery · user_id', () => {
  test('un UUID válido viaja; en mayúsculas se normaliza a minúsculas', () => {
    expect(parseOrderQuery(sp(`user_id=${USER}`)).query.user_id).toBe(USER);
    const upper = parseOrderQuery(sp(`user_id=${USER_UPPER}`));
    expect(upper.query.user_id).toBe(USER);
    expect(upper.invalid).toEqual([]);
  });

  test.each(['no-es-uuid', `${USER}x`, `x${USER}`, USER.replaceAll('-', ''), '<script>', `${USER}/../x`, '1'])(
    'user_id=%j se descarta y se nombra en invalid',
    (value) => {
      const { query, invalid } = parseOrderQuery(new URLSearchParams({ user_id: value }));
      expect(query.user_id).toBeUndefined();
      expect(invalid).toContain('user_id');
    },
  );

  test('user_id vacío no rompe y no viaja', () => {
    expect(parseOrderQuery(sp('user_id=')).query.user_id).toBeUndefined();
  });

  test('convive con los demás filtros y no los altera', () => {
    const { query, invalid } = parseOrderQuery(sp(`status=pagado&q=Ana&created_from=2026-11-01&user_id=${USER}&page=2`));
    expect(query).toEqual({ status: 'pagado', q: 'Ana', created_from: '2026-11-01', user_id: USER, page: TWO, page_size: PAGE_SIZE });
    expect(invalid).toEqual([]);
  });

  test('sin user_id el resultado es el de siempre', () => {
    expect(parseOrderQuery(sp('status=pagado&page=2'))).toEqual({ query: { status: 'pagado', page: TWO, page_size: PAGE_SIZE }, invalid: [] });
  });
});

describe('orderQueryString · user_id', () => {
  test('va en orden alfabético, tras status', () => {
    const keys = [...new URLSearchParams(orderQueryString({ user_id: USER, status: 'pagado', q: 'a', page: TWO, created_to: '2026-11-27', created_from: '2026-11-01' })).keys()];
    expect(keys).toEqual(['created_from', 'created_to', 'page', 'q', 'status', 'user_id']);
  });

  test('solo user_id → user_id=<uuid>; sin él, la cadena es idéntica a la actual', () => {
    expect(orderQueryString({ user_id: USER })).toBe(`user_id=${USER}`);
    expect(orderQueryString({ status: 'pagado', q: 'ana', page: ONE })).toBe('q=ana&status=pagado');
  });

  test('ida y vuelta: la cadena se vuelve a leer igual (lo usa `volver`)', () => {
    const q = { user_id: USER, status: 'pagado' as const, page: TWO, page_size: PAGE_SIZE };
    expect(parseOrderQuery(sp(orderQueryString(q))).query).toEqual(q);
  });
});
