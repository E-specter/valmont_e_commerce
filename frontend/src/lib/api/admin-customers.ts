// Clientes del backoffice (identity SPEC §15.6). Solo lectura: el rol y el recuento son los del servidor.
// Ninguna petición lleva `user_id` ni `birth_date` del solicitante; el detalle no declara `preferences`.
import type { Page, Transport } from './http';

export type CustomerRole = 'customer' | 'admin';

export type CustomerSummary = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: CustomerRole;
  created_at: string;
  order_count: number;
};

export type CustomerDetail = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: CustomerRole;
  birth_date: string | null; // 'YYYY-MM-DD'
  privacy_version: string | null;
  privacy_accepted_at: string | null;
  marketing_opt_in: boolean;
  created_at: string;
};

/** `page_size` ≤ 50 (la pantalla usa 20). */
export type CustomerQuery = { q?: string; role?: CustomerRole; page?: number; page_size?: number };

/** GET /identity/admin/customers. Lista cerrada de claves. */
export function listCustomers(t: Transport, q: CustomerQuery = {}): Promise<Page<CustomerSummary>> {
  const { q: text, role, page, page_size } = q;
  return t({ method: 'GET', path: '/identity/admin/customers', query: { q: text, role, page, page_size } });
}

/** GET /identity/admin/customers/{id}. Cada lectura correcta queda en la auditoría (IDENTITY-R18). */
export function getCustomer(t: Transport, userId: string): Promise<CustomerDetail> {
  return t({ method: 'GET', path: `/identity/admin/customers/${encodeURIComponent(userId)}` });
}
