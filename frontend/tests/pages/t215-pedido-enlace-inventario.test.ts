import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import OrderPage from '../../src/pages/admin/pedidos/[order_id].astro';
import { cancelCopy } from '../../src/lib/admin/status';
import type { OrderStatus } from '../../src/lib/api/admin-orders';
import { parseHtml } from '../helpers/render';
import { ORDER_ID, ORIGIN, SESSION, ST, detail, flat, installOrderBackend } from '../helpers/t146';
import { COOKIE_HEADER } from '../helpers/t142';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-215 · H-B12 en la página real del detalle de pedido del backoffice: el diálogo de cancelar un pedido pagado (o en preparación) enlaza
// a Inventario, y solo ahí. El marcado del componente está en `t215-inventory-detail-components.test.ts`; esto prueba la composición.
const ONE = 1;
const NONE = 0;
const LINK = 'Registrar la devolución en Inventario';

let signOut: ReturnType<typeof vi.fn>;
beforeEach(() => {
  signOut = vi.fn(async () => ({ error: null }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openOrder(status: OrderStatus) {
  installOrderBackend(detail(status));
  const request = new Request(`${ORIGIN}/admin/pedidos/${ORDER_ID}`, { headers: { cookie: COOKIE_HEADER } });
  const container = await AstroContainer.create();
  const res = await container.renderToResponse(OrderPage, {
    request,
    params: { order_id: ORDER_ID },
    locals: { session: SESSION, supabase: { auth: { signOut } } } as never,
    routeType: 'page',
  });
  return { res, doc: parseHtml(await res.text()) };
}
const inventoryLinks = (d: Document): HTMLAnchorElement[] => ([...d.querySelectorAll('main a')] as HTMLAnchorElement[]).filter((a) => text(a) === LINK);

describe('H-B12 · el detalle de un pedido enlaza al inventario donde el stock no se repone solo', () => {
  test.each(['pagado', 'en_preparacion'] as OrderStatus[])('pedido %s: el diálogo de «Cancelar y reembolsar» trae el enlace a /admin/inventario', async (status) => {
    const { res, doc } = await openOrder(status);
    expect(res.status).toBe(ST.OK);
    const found = inventoryLinks(doc);
    expect(found).toHaveLength(ONE);
    expect(found[NONE].getAttribute('href')).toBe('/admin/inventario');
    expect(found[NONE].closest('dialog')).not.toBeNull();
  });

  test('el enlace va dentro del diálogo, después de la advertencia de que el stock no se repone', async () => {
    const dialog = (await openOrder('pagado')).doc.querySelector('main dialog')!;
    const t = flat(text(dialog));
    expect(t).toContain(flat(cancelCopy('pagado').body));
    expect(t.indexOf(LINK)).toBeGreaterThan(t.indexOf('El stock no se repone automáticamente.'));
  });

  test.each(['pendiente_pago', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'] as OrderStatus[])('pedido %s: sin enlace a Inventario', async (status) => {
    expect(inventoryLinks((await openOrder(status)).doc)).toHaveLength(NONE);
  });

  test('el pedido pendiente de pago conserva su diálogo propio (liberar reservas) sin cambios', async () => {
    const dialog = (await openOrder('pendiente_pago')).doc.querySelector('main dialog')!;
    expect(flat(text(dialog))).toContain(flat(cancelCopy('pendiente_pago').body));
    expect(text(dialog)).not.toContain('Inventario');
  });

  test('el diálogo sigue enviando la cancelación por POST a esta misma página, con motivo obligatorio', async () => {
    const form = (await openOrder('pagado')).doc.querySelector('main dialog form')!;
    expect(form.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(form.querySelector('[name="note"]')?.hasAttribute('required')).toBe(true);
    expect(form.querySelector('input[name="to"]')?.getAttribute('value')).toBe('cancelado');
  });
});
