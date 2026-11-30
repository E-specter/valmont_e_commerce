import { describe, expect, test } from 'vitest';
import OrderDelivery from '../../src/components/admin/OrderDelivery.astro';
import OrderFilters from '../../src/components/admin/OrderFilters.astro';
import { renderAstro } from '../helpers/render';
import { CUSTOMER_ID, linkByText } from '../helpers/t226';
import { text, ui } from '../helpers/ui';

// T-226c · Container API de OrderFilters (filtro `user_id` con chip «Cliente» quitable) y de OrderDelivery (enlace «Ver cliente»).
// Cambios ADITIVOS: sin `user_id` ambos se pintan como siempre. Sin red.
const NONE = 0;
const ONE = 1;
const SHORT = 8;
const DOCUMENT_POSITION_FOLLOWING = 4; // valor de Node.DOCUMENT_POSITION_FOLLOWING (en el entorno `node` no existe Node)
const ACTION = '/admin/pedidos';
const REMOVE = '/admin/pedidos?q=ana&status=pagado';
const hrefForStatus = (s: string | null): string => (s ? `/q/estado/${s}` : '/q/estado');
const filters = (props: Record<string, unknown> = {}) => ui(OrderFilters, { values: {}, action: ACTION, hrefForStatus, ...props });
const DELIVERY = {
  delivery_method: 'shipping', recipient_name: 'Destinataria Prueba', phone: '+51999888777', department: 'Lima', province: 'Lima', district: 'Miraflores',
  address_line: 'Av. Larco 123', reference: null, pickup_store: null, carrier: null, tracking_code: null, shipped_at: null,
};
const delivery = (userId = CUSTOMER_ID, d: Record<string, unknown> = {}) => ui(OrderDelivery, { delivery: { ...DELIVERY, ...d }, userId });

describe('OrderFilters · filtro por cliente (user_id)', () => {
  test('con user_id: input oculto name=user_id con el UUID, para que «Aplicar» lo conserve', async () => {
    const b = await filters({ values: { user_id: CUSTOMER_ID }, removeCustomerHref: REMOVE });
    const hidden = [...b.querySelectorAll('input[type="hidden"][name="user_id"]')];
    expect(hidden).toHaveLength(ONE);
    expect(hidden[NONE].getAttribute('value')).toBe(CUSTOMER_ID);
  });

  test('chip «Cliente: 3f1c9a2e…» (8 primeros caracteres) con quitar hacia removeCustomerHref', async () => {
    const b = await filters({ values: { user_id: CUSTOMER_ID }, removeCustomerHref: REMOVE });
    expect(text(b)).toContain(`Cliente: ${CUSTOMER_ID.slice(NONE, SHORT)}…`);
    expect(text(b)).not.toContain(CUSTOMER_ID);
    const remove = b.querySelector('a[aria-label^="Quitar filtro"]');
    expect(remove?.getAttribute('aria-label')).toContain('Cliente');
    expect(remove?.getAttribute('href')).toBe(REMOVE);
  });

  test('el chip de cliente no es un enlace de navegación hacia el UUID: solo «quitar» lleva a otra consulta', async () => {
    const b = await filters({ values: { user_id: CUSTOMER_ID }, removeCustomerHref: REMOVE });
    const hrefs = [...b.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.filter((h) => h.includes(CUSTOMER_ID))).toEqual([]);
  });

  test('con user_id y status: ambos ocultos se conservan', async () => {
    const b = await filters({ values: { user_id: CUSTOMER_ID, status: 'pagado' }, removeCustomerHref: REMOVE });
    expect(b.querySelector('input[type="hidden"][name="status"]')?.getAttribute('value')).toBe('pagado');
    expect(b.querySelector('input[type="hidden"][name="user_id"]')?.getAttribute('value')).toBe(CUSTOMER_ID);
  });

  test('«Limpiar filtros» sigue apuntando a la acción (sin user_id)', async () => {
    const b = await filters({ values: { user_id: CUSTOMER_ID }, removeCustomerHref: REMOVE });
    expect(linkByText(b, 'Limpiar filtros')?.getAttribute('href')).toBe(ACTION);
  });

  test('sin user_id: ni input oculto ni chip «Cliente»', async () => {
    const b = await filters({ values: { status: 'pagado', q: 'ana' } });
    expect(b.querySelector('input[name="user_id"]')).toBeNull();
    expect(text(b)).not.toContain('Cliente:');
    expect(b.querySelector('a[aria-label^="Quitar filtro"]')).toBeNull();
  });

  test('aditivo: con o sin removeCustomerHref y sin user_id el HTML es idéntico', async () => {
    const base = await renderAstro(OrderFilters, { props: { values: { status: 'pagado' }, action: ACTION, hrefForStatus } });
    const withProp = await renderAstro(OrderFilters, { props: { values: { status: 'pagado' }, action: ACTION, hrefForStatus, removeCustomerHref: REMOVE } });
    expect(withProp).toBe(base);
  });

  test('los chips de estado y el formulario siguen ahí (Aplicar, Todos y los ocho estados)', async () => {
    const b = await filters({ values: { user_id: CUSTOMER_ID }, removeCustomerHref: REMOVE });
    expect(text(b.querySelector('button[type="submit"]'))).toBe('Aplicar');
    expect(b.querySelectorAll('nav[aria-label="Filtrar por estado"] a')).toHaveLength(ONE + 'pendiente_pago pagado en_preparacion enviado listo_para_recojo entregado cancelado expirado'.split(' ').length);
  });
});

describe('OrderDelivery · «Ver cliente»', () => {
  test('un enlace «Ver cliente» a /admin/clientes/{user_id}, sin precarga', async () => {
    const b = await delivery();
    const link = linkByText(b, 'Ver cliente');
    expect(link?.getAttribute('href')).toBe(`/admin/clientes/${CUSTOMER_ID}`);
    expect(link?.getAttribute('data-astro-prefetch')).toBe('false');
    expect([...b.querySelectorAll('a')].filter((a) => text(a) === 'Ver cliente')).toHaveLength(ONE);
  });

  test('el enlace va bajo la lista y no cambia la fila «Cuenta del cliente» (id abreviado)', async () => {
    const b = await delivery();
    const dl = b.querySelector('dl');
    const link = linkByText(b, 'Ver cliente');
    expect(dl?.contains(link as never)).toBe(false);
    expect(Boolean(dl && link && (dl.compareDocumentPosition(link as never) & DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    const term = [...b.querySelectorAll('dt')].find((e) => text(e) === 'Cuenta del cliente');
    expect(text(term?.parentElement?.querySelector('dd'))).toBe(`${CUSTOMER_ID.slice(NONE, SHORT)}…`);
  });

  test('el resto de la tarjeta Entrega no cambia', async () => {
    const b = await delivery();
    expect(text(b.querySelector('h2'))).toBe('Entrega');
    const terms = [...b.querySelectorAll('dt')].map((e) => text(e));
    expect(terms).toEqual(['Método', 'Destinatario', 'Teléfono', 'Dirección', 'Cuenta del cliente']);
  });

  test('el id del enlace es el de la prop, codificado: nada de la entrega entra en la URL', async () => {
    const b = await delivery();
    const href = linkByText(b, 'Ver cliente')?.getAttribute('href') ?? '';
    expect(href).not.toContain('Destinataria');
    expect(href).not.toContain('999888777');
  });
});
