// Ayudantes de T-214 (lista de promociones del backoffice): un backend simulado de `/identity/me` y `/promotions/admin/promotions`. Sin red.
import { vi } from 'vitest';
import { ST } from './t142';
import { USER_ID, json, profile, type ProfileJson } from './t129';
import { fixedPromo, promoSummary } from './t213';

export const ME_PATH = '/api/v1/identity/me';
export const LIST_PATH = '/api/v1/promotions/admin/promotions';
export const OTHER_ID = '9d8c7b6a-1111-4222-8333-444455556666';
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const HOSTILE = '<img src=x onerror=alert(1)><script>window.__pwn=1</script>';
/** 03:30 UTC del 10/03 es todavía el 9 de marzo en Lima (22:30). */
export const NIGHT_UTC = '2026-03-10T03:30:00Z';
export const NIGHT_LIMA = '09/03/2026 22:30';
/** 05:00 UTC del 01/12 = 00:00 en Lima (UTC-5); 04:59 UTC del 31/12 = 23:59 del 30/12. */
export const STARTS_LIMA = '01/12/2026 00:00';
export const ENDS_LIMA = '30/12/2026 23:59';
const HEX_WIDTH = 12;
const RADIX = 16;
const FIRST = 1;
const DEFAULT_PAGE_SIZE = 24;
const STATUS_CYCLE = ['active', 'scheduled', 'expired', 'inactive'] as const;

export { fixedPromo, promoSummary };

const hex = (n: number): string => n.toString(RADIX).padStart(HEX_WIDTH, '0');
/** `count` promociones con ids y nombres distintos (alternan los 4 estados del servidor). */
export const manyPromos = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    promoSummary({
      id: `00000000-0000-4000-8000-${hex(i + FIRST)}`,
      name: `Promoción ${i + FIRST}`,
      status: STATUS_CYCLE[i % STATUS_CYCLE.length],
      is_active: STATUS_CYCLE[i % STATUS_CYCLE.length] !== 'inactive',
    }),
  );

export type Reply = Response | Promise<Response>;
export type Seen = { method: string; url: URL; auth: string | null; params: Record<string, string> };
type Options = { role?: unknown; me?: () => Reply; list?: (seen: Seen) => Reply };

/** Cuerpo de página; `page_size` sale de lo pedido (o de 24), para que la paginación cuadre con lo que la página envió. */
export const pageOf = (items: unknown[], seen?: Seen, extra: { total?: number; page?: number } = {}) => ({
  items,
  total: extra.total ?? items.length,
  page: extra.page ?? Number(seen?.params.page ?? FIRST),
  page_size: Number(seen?.params.page_size ?? DEFAULT_PAGE_SIZE),
});

/** Cuerpo de error del formato común. */
export const apiError = (status: number, code: string, details: unknown = null): Response =>
  json({ error: { code, message: BACKEND_MSG, details } }, status);

/** `fetch` falso: `/identity/me` responde con el rol dado (por defecto `admin`); el listado, con `list`. Registra cada llamada. */
export function installPromoBackend(opts: Options = {}) {
  const calls: Seen[] = [];
  const meBody: Omit<ProfileJson, 'role'> & { role: unknown } = { ...profile({ user_id: USER_ID }), role: 'role' in opts ? opts.role : 'admin' };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const seen: Seen = {
      method: init?.method ?? 'GET',
      url,
      auth: new Headers(init?.headers).get('authorization'),
      params: Object.fromEntries(url.searchParams.entries()),
    };
    calls.push(seen);
    if (url.pathname === ME_PATH) return opts.me ? opts.me() : json(meBody);
    if (url.pathname === LIST_PATH) return opts.list ? opts.list(seen) : json(pageOf([], seen));
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    fetchMock,
    lists: (): Seen[] => calls.filter((c) => c.url.pathname === LIST_PATH),
    others: (): Seen[] => calls.filter((c) => c.url.pathname !== ME_PATH && c.url.pathname !== LIST_PATH),
  };
}
