// Ayudantes E2E de T-082 (`/checkout`): carrito y pedidos de un cliente de la suite por el API real, y medidas de maquetación. Todo lo que se crea
// lo borra `purgeSuiteOrders` (T-146) al terminar; solo usuarios `qa-t142-*`. Sin datos reales de tarjeta: solo las tarjetas de prueba de payments R12.
import type { Page } from '@playwright/test';
import { api } from './orders-live';
import type { QaUser } from './admin';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const PAGE_SIZE = 50;
const TOUCH = 44;
const TOLERANCE = 0.5;
const LABEL_CUT = 40;

export type CartLine = { product_id: string; quantity: number; selected: boolean; status: string };
export type CartView = { items: CartLine[]; item_count: number; selected_count: number; can_checkout: boolean };
export type OrderRow = { id: string; number: string; status: string };
export type OrderFull = OrderRow & { delivery: { delivery_method: string; recipient_name: string; phone: string; department: string | null; address_line: string | null }; lines: { product_id: string }[] };

export async function cartOf(user: QaUser): Promise<CartView> {
  const r = await api<CartView>(user, 'GET', '/cart');
  if (r.status !== HTTP_OK) throw new Error(`GET cart → ${r.status}`);
  return r.body;
}
/** Una unidad del producto en el carrito (seleccionada). */
export async function seedCart(user: QaUser, productId: string, quantity = 1): Promise<void> {
  const r = await api(user, 'POST', '/cart/items', { body: { product_id: productId, quantity } });
  if (![HTTP_OK, HTTP_CREATED].includes(r.status)) throw new Error(`POST cart/items → ${r.status}`);
}
export async function emptyCart(user: QaUser): Promise<void> {
  const cart = await cartOf(user);
  await Promise.all(cart.items.map((l) => api(user, 'DELETE', `/cart/items/${l.product_id}`)));
}
export async function ordersOf(user: QaUser): Promise<OrderRow[]> {
  const r = await api<{ items: OrderRow[] }>(user, 'GET', `/orders?page_size=${PAGE_SIZE}`);
  if (r.status !== HTTP_OK) throw new Error(`GET orders → ${r.status}`);
  return r.body.items;
}
export async function orderFull(user: QaUser, id: string): Promise<OrderFull> {
  const r = await api<OrderFull>(user, 'GET', `/orders/${id}`);
  if (r.status !== HTTP_OK) throw new Error(`GET orders/{id} → ${r.status}`);
  return r.body;
}
/** Cancela todos los pedidos pendientes de pago del cliente (libera cupo y stock). */
export async function cancelAllPending(user: QaUser): Promise<void> {
  const rows = await ordersOf(user);
  await Promise.all(rows.filter((o) => o.status === 'pendiente_pago').map((o) => api(user, 'POST', `/orders/${o.id}/cancel`, { body: {} }).catch(() => undefined)));
}

/** Desplazamiento horizontal de la página en píxeles (debe ser 0). */
export const overflowOf = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * Controles visibles de `main` por debajo de 44 × 44 (RT-C9): botones, campos y radios (se mide su etiqueta) y enlaces sueltos (no los que van dentro
 * de una frase). Devuelve una descripción por incumplimiento.
 */
export function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(({ min, tol, cut }) => {
    const visible = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const label = (el: Element): string => (el.getAttribute('aria-label') ?? el.textContent ?? el.getAttribute('name') ?? '').trim().slice(0, cut);
    const controls = [...document.querySelectorAll('main button, main input:not([type="hidden"]), main select, main textarea, main a[href]')].filter(visible);
    return controls
      .filter((el) => {
        if (el.tagName === 'A') {
          const own = (el.textContent ?? '').trim();
          const around = (el.parentElement?.textContent ?? '').trim();
          if (around !== own) return false; // enlace dentro de una frase
        }
        return true;
      })
      .map((el) => {
        const isRadio = el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'radio';
        const box = (isRadio ? (el.closest('label') ?? el) : el).getBoundingClientRect();
        return { text: `${el.tagName.toLowerCase()} «${label(el)}» ${Math.round(box.width)}x${Math.round(box.height)}`, ok: box.height >= min - tol && box.width >= min - tol };
      })
      .filter((c) => !c.ok)
      .map((c) => c.text);
  }, { min: TOUCH, tol: TOLERANCE, cut: LABEL_CUT });
}
