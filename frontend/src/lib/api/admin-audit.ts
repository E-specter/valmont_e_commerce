// Registro de auditoría del backoffice (audit SPEC §13.6). Solo lectura; el actor lo resuelve el servidor.
// `before` y `after` son datos no confiables: JSON libre que no se interpreta.
import type { Page, Transport } from './http';

export type AuditActor = { id: string; name: string | null; email: string | null };

export type AuditEntrySummary = {
  id: number;
  occurred_at: string;
  action: string;
  entity_type: string;
  entity_id: string;
  actor: AuditActor | null;
  actor_role: string | null;
};

export type AuditEntryDetail = AuditEntrySummary & {
  request_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

export type AuditFilterOptions = { actions: string[]; entity_types: string[] };

/** Fechas 'YYYY-MM-DD'; `page_size` ≤ 50. */
export type AuditQuery = {
  occurred_from?: string;
  occurred_to?: string;
  action?: string;
  entity_type?: string;
  entity_id?: string;
  actor_id?: string;
  actor_q?: string;
  page?: number;
  page_size?: number;
};

/** GET /audit/log. Lista cerrada de claves. */
export function listAuditLog(t: Transport, q: AuditQuery = {}): Promise<Page<AuditEntrySummary>> {
  const { occurred_from, occurred_to, action, entity_type, entity_id, actor_id, actor_q, page, page_size } = q;
  return t({
    method: 'GET',
    path: '/audit/log',
    query: { occurred_from, occurred_to, action, entity_type, entity_id, actor_id, actor_q, page, page_size },
  });
}

/** GET /audit/log/{id}. El id viaja como texto: llega a 2^63-1. */
export function getAuditEntry(t: Transport, entryId: string): Promise<AuditEntryDetail> {
  return t({ method: 'GET', path: `/audit/log/${encodeURIComponent(entryId)}` });
}

/** GET /audit/filters. */
export function getAuditFilters(t: Transport): Promise<AuditFilterOptions> {
  return t({ method: 'GET', path: '/audit/filters' });
}
