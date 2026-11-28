// Estados de pedido para el cliente (STATUS ui §11.5.2). Puro; las etiquetas se reutilizan del backoffice.
import type { OrderStatus } from '../api/admin-orders';
import { ORDER_STATUS_LABEL } from '../admin/status';

export { ORDER_STATUSES, ORDER_STATUS_LABEL } from '../admin/status';

export type OrderGroup = 'todos' | 'por-pagar' | 'en-proceso' | 'enviado' | 'entregado' | 'cancelado';

export const ORDER_GROUPS: readonly { key: OrderGroup; label: string; statuses: readonly OrderStatus[] }[] = [
  { key: 'todos', label: 'Todos', statuses: [] },
  { key: 'por-pagar', label: 'Por pagar', statuses: ['pendiente_pago'] },
  { key: 'en-proceso', label: 'En proceso', statuses: ['pagado', 'en_preparacion'] },
  { key: 'enviado', label: 'Enviado', statuses: ['enviado', 'listo_para_recojo'] },
  { key: 'entregado', label: 'Entregado', statuses: ['entregado'] },
  { key: 'cancelado', label: 'Cancelado', statuses: ['cancelado', 'expirado'] },
];

export function parseGroup(raw: string | null | undefined): OrderGroup {
  return ORDER_GROUPS.find((g) => g.key === raw)?.key ?? 'todos';
}

export function statusesOf(g: OrderGroup): OrderStatus[] | undefined {
  const found = ORDER_GROUPS.find((x) => x.key === g);
  return found && found.statuses.length > 0 ? [...found.statuses] : undefined;
}

export type BadgeTone = 'yellow' | 'forest' | 'outline' | 'plum' | 'mint' | 'red'; // = Badge.tone

const TONE: Record<OrderStatus, BadgeTone> = {
  pendiente_pago: 'yellow',
  pagado: 'mint',
  en_preparacion: 'outline',
  enviado: 'yellow',
  listo_para_recojo: 'yellow',
  entregado: 'forest',
  cancelado: 'plum',
  expirado: 'outline',
};

export function customerBadge(s: OrderStatus): { label: string; tone: BadgeTone } {
  return { label: ORDER_STATUS_LABEL[s], tone: TONE[s] };
}

// El paso previo «Pedido creado» lo pinta la vista (D-040.4).
export const PROGRESS_STEPS: Record<'shipping' | 'pickup', readonly OrderStatus[]> = {
  shipping: ['pagado', 'en_preparacion', 'enviado', 'entregado'],
  pickup: ['pagado', 'en_preparacion', 'listo_para_recojo', 'entregado'],
};
