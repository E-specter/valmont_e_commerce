import { afterEach, describe, expect, test, vi } from 'vitest';
import Pedidos from '../../src/pages/admin/pedidos/index.astro';
import { BEARER } from '../helpers/t129';
import { CUSTOMER_ID, ST, installBackend, json, linkByText, orderRow, pageOf, renderPage, type Init } from '../helpers/t226';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226c · /admin/pedidos?user_id=<UUID> (ORDERS-R22): el filtro de administrador llega al backend, se ve como un chip «Cliente» quitable y se conserva
// en estados, paginación y `volver`. Es aditivo: sin user_id la página no cambia (los tests de T-084 siguen en pie).
const NONE = 0;
const ONE = 1;
const TOTAL = 45;
const PAGE_SIZE = 20;
const SHORT = 8;
const PATH = '/admin/pedidos';
const get = (query = '', init: Init = {}) => renderPage(Pedidos, PATH, { ...init, query });
const withOrders = (total = ONE) => installBackend({ orders: (s) => json(pageOf([orderRow(ONE)], s, { total })) });
const main = (d: Document): string => text(d.querySelector('main'));
const urlOf = (a: Element | null | undefined): URL => new URL(a?.getAttribute('href') ?? '', 'http://x.test');
const removeChip = (d: Document): HTMLAnchorElement | null => d.querySelector('main a[aria-label^="Quitar filtro Cliente"]');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /admin/pedidos?user_id= · el filtro llega al backend', () => {
  test('un UUID válido viaja en la consulta junto al resto de filtros', async () => {
    const be = withOrders();
    const { res } = await get(`?user_id=${CUSTOMER_ID}&status=pagado&q=Ana&created_from=2026-11-01&created_to=2026-11-27&page=2`);
    expect(res.status).toBe(ST.OK);
    expect(be.orders()[NONE].params).toEqual({
      user_id: CUSTOMER_ID, status: 'pagado', q: 'Ana', created_from: '2026-11-01', created_to: '2026-11-27', page: '2', page_size: String(PAGE_SIZE),
    });
    expect(be.orders()[NONE].auth).toBe(`Bearer ${BEARER}`);
  });

  test('en mayúsculas se normaliza a minúsculas', async () => {
    const be = withOrders();
    await get(`?user_id=${CUSTOMER_ID.toUpperCase()}`);
    expect(be.orders()[NONE].params.user_id).toBe(CUSTOMER_ID);
  });

  test.each(['?user_id=no-es-uuid', '?user_id=', `?user_id=${CUSTOMER_ID}x`, '?user_id=<script>', '?user_id=1'])('%s no rompe la página y no viaja', async (query) => {
    const be = withOrders();
    const { res } = await get(query);
    expect(res.status).toBe(ST.OK);
    expect(be.orders()[NONE].params).toEqual({ page_size: String(PAGE_SIZE) });
  });

  test('sin user_id la petición es idéntica a la de siempre', async () => {
    const be = withOrders();
    await get('?status=pagado');
    expect(be.orders()[NONE].params).toEqual({ status: 'pagado', page_size: String(PAGE_SIZE) });
  });

  test('la identidad del solicitante nunca sustituye al filtro: no se envía ningún otro id', async () => {
    const be = withOrders();
    await get(`?user_id=${CUSTOMER_ID}`);
    expect(Object.keys(be.orders()[NONE].params)).not.toContain('actor_id');
    expect(be.orders()[NONE].url.href).not.toContain('3f1c2a9e');
  });
});

describe('chip «Cliente» y conservación del filtro', () => {
  test('el chip dice «Cliente: 3f1c9a2e…» (8 primeros) y no pinta el UUID entero', async () => {
    withOrders();
    const { doc } = await get(`?user_id=${CUSTOMER_ID}`);
    expect(main(doc)).toContain(`Cliente: ${CUSTOMER_ID.slice(NONE, SHORT)}…`);
    expect(main(doc)).not.toContain(CUSTOMER_ID);
  });

  test('quitar el chip vuelve a /admin/pedidos conservando estado, texto y fechas, sin user_id y en la página 1', async () => {
    withOrders();
    const { doc } = await get(`?user_id=${CUSTOMER_ID}&status=pagado&q=Ana&created_from=2026-11-01&created_to=2026-11-27&page=2`);
    const u = urlOf(removeChip(doc));
    expect(u.pathname).toBe(PATH);
    expect([...u.searchParams.entries()].sort()).toEqual([['created_from', '2026-11-01'], ['created_to', '2026-11-27'], ['q', 'Ana'], ['status', 'pagado']]);
  });

  test('sin user_id no hay chip «Cliente»', async () => {
    withOrders();
    const { doc } = await get('?status=pagado');
    expect(removeChip(doc)).toBeNull();
    expect(main(doc)).not.toContain('Cliente:');
  });

  test('«Aplicar» conserva user_id (input oculto) y «Limpiar filtros» lo quita', async () => {
    withOrders();
    const { doc } = await get(`?user_id=${CUSTOMER_ID}`);
    expect(doc.querySelector('main input[type="hidden"][name="user_id"]')?.getAttribute('value')).toBe(CUSTOMER_ID);
    expect(linkByText(doc, 'Limpiar filtros')?.getAttribute('href')).toBe(PATH);
  });

  test('los chips de estado conservan user_id y vuelven a la página 1', async () => {
    withOrders();
    const { doc } = await get(`?user_id=${CUSTOMER_ID}&page=2`);
    const chips = [...doc.querySelectorAll('main nav[aria-label="Filtrar por estado"] a')];
    expect(chips.length).toBeGreaterThan(ONE);
    chips.forEach((a) => {
      const u = urlOf(a);
      expect(u.searchParams.get('user_id'), a.getAttribute('href') ?? '').toBe(CUSTOMER_ID);
      expect(u.searchParams.has('page')).toBe(false);
    });
  });

  test('la paginación conserva user_id', async () => {
    installBackend({ orders: (s) => json(pageOf([orderRow(ONE)], s, { total: TOTAL })) });
    const { doc } = await get(`?user_id=${CUSTOMER_ID}&page=2`);
    const links = [...doc.querySelectorAll('nav[aria-label="Paginación"] a')];
    expect(links.length).toBeGreaterThan(ONE);
    links.forEach((a) => expect(urlOf(a).searchParams.get('user_id'), a.getAttribute('href') ?? '').toBe(CUSTOMER_ID));
  });

  test('abrir un pedido desde la lista filtrada y volver conserva user_id (`volver`)', async () => {
    withOrders();
    const { doc } = await get(`?user_id=${CUSTOMER_ID}&status=pagado`);
    const detail = doc.querySelector('main tbody tr a');
    const volver = new URLSearchParams(urlOf(detail).searchParams.get('volver') ?? '');
    expect(volver.get('user_id')).toBe(CUSTOMER_ID);
    expect(volver.get('status')).toBe('pagado');
  });
});

describe('vacío con user_id (sin revelar si la cuenta existe)', () => {
  test('«No hay pedidos con estos filtros» y «Limpiar filtros»; el mismo texto exista o no el cliente', async () => {
    installBackend({ orders: (s) => json(pageOf([], s)) });
    const { res, doc } = await get(`?user_id=${CUSTOMER_ID}`);
    expect(res.status).toBe(ST.OK);
    expect(main(doc)).toContain('No hay pedidos con estos filtros');
    expect(linkByText(doc, 'Limpiar filtros')?.getAttribute('href')).toBe(PATH);
    ['no existe', 'no se encontr', 'cuenta'].forEach((w) => expect(main(doc).toLowerCase(), w).not.toContain(w));
  });
});
