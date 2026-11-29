// Ayudante E2E de T-214: promociones de prueba `QA-T214-*` contra el backend y la BD locales reales, y su limpieza.
// Nunca toca otras promociones (las de `seed_dev`, `Demo: …`, no se tocan): todo borrado exige que el nombre empiece por `QA-T214-<ejecución>-`.
// Las promociones activas de la suite se aplican SOLO a un borrador `QA-T149-*` (no visible en la tienda), así que no cambian ningún precio visible.
// Las programadas empiezan en el futuro; la vencida se crea con fin futuro y se edita al pasado (PROMOTIONS-R10 solo exige fin futuro al crear).
// El módulo no tiene API de borrado: la fila se borra con `docker exec … psql` (mismo contenedor que `helpers/admin.ts`).
import { execFileSync } from 'node:child_process';
import type { Money } from '../../src/lib/format';
import type { QaUser } from './admin';
import { api, unique } from './t147';

export const NAME_PREFIX = 'QA-T214-';
export const RUN = `${NAME_PREFIX}${unique()}-`;
const DB_CONTAINER = 'supabase_db_valmont';
const TIMEOUT_MS = 30_000;
const CREATED = 201;
const OK = 200;
const DAY_MS = 86_400_000;
const PAGE_SIZE = 48;
const MAX_PAGES = 10;
const FIRST = 1;
const DEFAULT_PERCENT = 10;
const DEFAULT_START_DAYS = 10;
const DEFAULT_END_DAYS = 40;
export const PAGE_SIZE_UI = 24;
export const HOSTILE_TAIL = '<img src=x onerror=window.__pwn=1>';
// Acepta "QA-T214-1A2B3C-"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5EQA-T214-%5B0-9A-Z%5D%2B-%24&testString=QA-T214-1A2B3C-
const RUN_OK = /^QA-T214-[0-9A-Z]+-$/;

export type ApiPromo = {
  id: string; name: string; kind: 'percent' | 'fixed_amount'; percent_off: number | null; amount_off: Money | null;
  scope: 'products' | 'category' | 'catalog'; category: { id: string; slug: string; name: string } | null; product_count: number;
  starts_at: string; ends_at: string; is_active: boolean; status: 'inactive' | 'scheduled' | 'active' | 'expired';
};
export type PromoBody = Record<string, unknown>;

// Quita los milisegundos del ISO. Acepta "2026-12-01T05:00:00.000Z" → "2026-12-01T05:00:00Z"; rechaza "2026-12-01T05:00:00Z" (no cambia).
// https://regex101.com/?regex=%5C.%5Cd%7B3%7DZ%24&testString=2026-12-01T05%3A00%3A00.000Z
const MILLIS = /\.\d{3}Z$/;
export const daysFromNow = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString().replace(MILLIS, 'Z');

/** Crea una promoción de prueba por la API; el nombre siempre empieza por `RUN`. */
export async function createPromo(user: QaUser, tag: string, body: PromoBody): Promise<ApiPromo> {
  const res = await api<ApiPromo>(user, 'POST', '/promotions/admin/promotions', {
    name: `${RUN}${tag}`,
    kind: 'percent',
    percent_off: DEFAULT_PERCENT,
    amount_off: null,
    scope: 'catalog',
    product_ids: null,
    category_id: null,
    starts_at: daysFromNow(DEFAULT_START_DAYS),
    ends_at: daysFromNow(DEFAULT_END_DAYS),
    ...body,
  });
  if (res.status !== CREATED) throw new Error(`no se pudo crear la promoción de prueba (${tag}): ${res.status}`);
  return res.body;
}

export async function patchPromo(user: QaUser, id: string, body: PromoBody): Promise<ApiPromo> {
  const res = await api<ApiPromo>(user, 'PATCH', `/promotions/admin/promotions/${id}`, body);
  if (res.status !== OK) throw new Error(`no se pudo editar la promoción de prueba: ${res.status}`);
  return res.body;
}

export async function deactivatePromo(user: QaUser, id: string): Promise<ApiPromo> {
  const res = await api<ApiPromo>(user, 'POST', `/promotions/admin/promotions/${id}/deactivate`);
  if (res.status !== OK) throw new Error(`no se pudo desactivar la promoción de prueba: ${res.status}`);
  return res.body;
}

/** Una página del listado de administración, tal como la ve la pantalla (el mismo `page_size`). */
export async function listPromos(user: QaUser, query: Record<string, string | number> = {}, pageSize = PAGE_SIZE_UI) {
  const qs = new URLSearchParams({ page_size: String(pageSize), ...Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)])) });
  const res = await api<{ items: ApiPromo[]; total: number; page: number; page_size: number }>(user, 'GET', `/promotions/admin/promotions?${qs}`);
  return res.body;
}

/** Todas las promociones (recorre las páginas de 48). */
export async function allPromos(user: QaUser): Promise<ApiPromo[]> {
  const found: ApiPromo[] = [];
  await Array.from({ length: MAX_PAGES }, (_, i) => i + FIRST).reduce<Promise<void>>(async (prev, page) => {
    await prev;
    found.push(...((await listPromos(user, { page }, PAGE_SIZE)).items ?? []));
  }, Promise.resolve());
  return found;
}

function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], {
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
  }).trim();
}

/** Borra las promociones `QA-T214-<ejecución>-*` (y solo ellas). Devuelve cuántas quedaron (0 = todo borrado). */
export async function cleanupPromos(user: QaUser): Promise<number> {
  if (!RUN_OK.test(RUN)) throw new Error('prefijo de ejecución no válido');
  try {
    psql(`DELETE FROM app.promotion_products WHERE promotion_id IN (SELECT id FROM app.promotions WHERE name LIKE '${RUN}%')`);
    psql(`DELETE FROM app.promotions WHERE name LIKE '${RUN}%'`);
  } catch {
    // sin Docker: quedan como promociones programadas o inactivas, sin efecto en los precios de la tienda
  }
  return (await allPromos(user)).filter((p) => p.name.startsWith(RUN)).length;
}
