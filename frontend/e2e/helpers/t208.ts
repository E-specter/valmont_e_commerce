// T-208 · mundo compartido de las suites transversales de accesibilidad y rendimiento.
// Levanta un backend propio (modelo simulado, puerto libre) y el SERVIDOR DE PRODUCCIÓN de Astro (`npm run build` previo) apuntando a él; crea un cliente y un
// administrador reales (`qa-t126-t191t208*`) y deja datos para recorrer todo el mapa del sitio: un pedido pagado, uno pendiente de pago, un deseo y un carrito con
// una línea. Nada usa :4321 ni :8000. Al terminar se borran pedidos, pagos, reservas, carritos y usuarios, y `on_hand` vuelve a su valor inicial.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../../tests/helpers/supabase-live';
import { SEED_SKU } from './orders-live';
import { apiCall, createCustomer, dropCustomer, loginAs, purgeOrders, startBackend, startStore, type Backend, type Customer, type Store } from './assistant';

const OK = 200;
const CREATED = 201;
const NONE = 0;
const UNITS_NEEDED = 6;
const PAGE_SIZE = 48;
const APPROVED_LAST4 = '4242';
const ADULT_BIRTH_DATE = '1990-05-17';
export const HOOK_TIMEOUT = 300_000;

type Stock = { product_id: string; sku: string; on_hand: number; available: number; product_status: string };
type Product = { id: string; slug: string; sku: string };

export type World = {
  env: LiveEnv;
  be: Backend;
  store: Store;
  admin: Customer;
  customer: Customer;
  /** Reloj de la semilla DEMO-* y de la realista VMT-* (None si la BD local no tiene ese catálogo). */
  demo: Product;
  vmt: Product | undefined;
  stock: Stock;
  baseline: number;
  paidOrderId: string;
  pendingOrderId: string;
  /** Id de un producto para la edición del backoffice. */
  adminProductId: string;
  /** Promoción `QA-T208-a11y-*` de alcance «todo el catálogo» que empieza en 2030 (no afecta a ningún precio de hoy), para la edición de promociones. */
  promotionId: string;
  url(path: string): string;
};

const delivery = {
  delivery_method: 'shipping', recipient_name: 'Cliente QA T-208', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores',
  address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque',
};

export async function setupWorld(): Promise<World> {
  const env = liveEnv();
  if (!env) throw new Error('Supabase local no disponible (npm run db:start)');
  const be = await startBackend({ ASSISTANT_PROVIDER: 'fake', ASSISTANT_USER_PER_MIN: '600', ASSISTANT_USER_PER_DAY: '5000', ASSISTANT_GLOBAL_PER_MIN: '6000' });
  const store = await startStore(be.apiBase, env);
  const admin = await createCustomer(env, be.apiBase, 'a208', 'admin');
  const customer = await createCustomer(env, be.apiBase, 'c208');
  const call = <T>(c: Customer, m: string, p: string, body?: unknown, headers?: Record<string, string>) => apiCall<T>(be.apiBase, c, m, p, { body, headers });

  expect((await call(customer, 'PATCH', '/identity/me', { birth_date: ADULT_BIRTH_DATE })).status, 'comprar exige +18').toBe(OK);
  const list = await call<{ items: Stock[] }>(admin, 'GET', `/inventory/admin/stock?status=in_stock&page_size=${PAGE_SIZE}`);
  const stock = list.body.items.filter((i) => i.product_status === 'published' && SEED_SKU.test(i.sku) && i.available >= UNITS_NEEDED).sort((a, b) => a.available - b.available)[NONE];
  if (!stock) throw new Error(`Se necesita un producto publicado con ${UNITS_NEEDED} unidades disponibles`);
  const catalog = await fetch(`${be.apiBase}/api/v1/catalog/products?page_size=${PAGE_SIZE}`).then((r) => r.json() as Promise<{ items: Product[] }>);
  const demo = catalog.items.find((p) => p.sku.startsWith('DEMO-'));
  if (!demo) throw new Error('Falta el catálogo DEMO-* (seed_dev)');
  const vmt = catalog.items.find((p) => p.sku.startsWith('VMT-'));

  const order = async (pay: boolean): Promise<string> => {
    expect([OK, CREATED]).toContain((await call(customer, 'POST', '/cart/items', { product_id: stock.product_id, quantity: 1 })).status);
    const created = await call<{ id: string }>(customer, 'POST', '/orders', { delivery }, { 'idempotency-key': randomUUID() });
    expect([OK, CREATED], 'POST /orders').toContain(created.status);
    if (pay) {
      const paid = await call<{ status: string }>(customer, 'POST', `/payments/orders/${created.body.id}/attempts`, { card_last4: APPROVED_LAST4 }, { 'idempotency-key': randomUUID() });
      expect(paid.body.status, 'el simulador aprueba la tarjeta 4242').toBe('approved');
    }
    return created.body.id;
  };
  const paidOrderId = await order(true);
  const pendingOrderId = await order(false);
  expect([OK, CREATED]).toContain((await call(customer, 'POST', '/wishlist/items', { product_id: demo.id })).status);
  expect([OK, CREATED]).toContain((await call(customer, 'POST', '/cart/items', { product_id: stock.product_id, quantity: 1 })).status);
  const promo = await call<{ id: string }>(admin, 'POST', '/promotions/admin/promotions', {
    // T-207: el prefijo no puede empezar por `QA-T216-`: la limpieza de t216 borra `QA-T216-%` y se llevaba esta fila a mitad de la auditoría (404).
    name: `QA-T208-a11y-${Date.now()}`, kind: 'percent', percent_off: 5, scope: 'catalog', starts_at: '2030-01-01T05:00:00Z', ends_at: '2030-02-01T05:00:00Z',
  });
  expect(promo.status, 'POST /promotions/admin/promotions').toBe(CREATED);
  return {
    env, be, store, admin, customer, demo, vmt, stock, baseline: stock.on_hand, paidOrderId, pendingOrderId, adminProductId: stock.product_id, promotionId: promo.body.id,
    url: (path) => `${store.origin}${path}`,
  };
}

export async function teardownWorld(w: World | undefined): Promise<void> {
  if (!w) return;
  // Solo la fila de la suite (alcance catálogo: sin filas de productos que dejar huérfanas).
  await apiCall(w.be.apiBase, w.admin, 'POST', `/promotions/admin/promotions/${w.promotionId}/deactivate`);
  try {
    execFileSync('docker', ['exec', 'supabase_db_valmont', 'psql', '-U', 'postgres', '-d', 'postgres', '-c', "DELETE FROM app.promotions WHERE name LIKE 'QA-T208-a11y-%'"], { timeout: 30_000, stdio: 'ignore' });
  } catch {
    // Queda desactivada, que también vale.
  }
  w.store.stop();
  w.be.stop();
  purgeOrders([w.customer, w.admin], w.stock.product_id, w.baseline);
  await Promise.all([dropCustomer(w.env, w.customer), dropCustomer(w.env, w.admin)]);
}

export { loginAs };
