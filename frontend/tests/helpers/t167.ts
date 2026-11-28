// Ayudantes de T-167 (/admin/reportes): un backend simulado de `/identity/me` y de las tres rutas de reportes. Sin red.
import { vi } from 'vitest';
import type { Money } from '../../src/lib/api/http';
import { ST } from './t142';
import { USER_ID, json, profile, type ProfileJson } from './t129';
import { ORDER_STATUS_LIST, money, salesPoint, salesReport, statusItems, statusReport, topProduct, topReport } from './t166';

export { ORDER_STATUS_LIST, money, salesPoint, salesReport, statusItems, statusReport, topProduct, topReport };
/** Money tipado (PEN) para pasar a formatMoney. */
export const pen = (amount: number): Money => ({ amount, currency: 'PEN' });
export const ME_PATH = '/api/v1/identity/me';
export const SALES_PATH = '/api/v1/reports/sales';
export const TOP_PATH = '/api/v1/reports/top-products';
export const STATUS_PATH = '/api/v1/reports/orders-by-status';
export const REPORT_PATHS = [SALES_PATH, TOP_PATH, STATUS_PATH];
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const HOSTILE = '</script><script>window.__pwn=1</script><img src=x onerror=alert(1)>';

export type Seen = { method: string; url: URL; auth: string | null; params: Record<string, string> };
export type Reply = Response | Promise<Response>;
type Handler = (seen: Seen) => Reply;
type Options = {
  role?: unknown;
  me?: () => Reply;
  sales?: Handler;
  top?: Handler;
  status?: Handler;
};

/** Cuerpo de error del formato común. */
export const apiError = (status: number, code: string, details: unknown = null): Response =>
  json({ error: { code, message: BACKEND_MSG, details } }, status);

/** 422 de fechas: `loc` apunta al campo `to` (o al que se pida). */
export const rangeError = (field: 'from' | 'to' = 'to', type = 'value_error'): Response =>
  apiError(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['query', field], type, msg: BACKEND_MSG }]);

/**
 * `fetch` falso. `/identity/me` responde con el rol dado (por defecto `admin`); cada ruta de reportes, con su manejador
 * (por defecto el cuerpo sano de t166). Un manejador puede lanzar para simular un fallo de red.
 */
export function installReportsBackend(opts: Options = {}) {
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
    if (url.pathname === SALES_PATH) return opts.sales ? opts.sales(seen) : json(salesReport());
    if (url.pathname === TOP_PATH) return opts.top ? opts.top(seen) : json(topReport());
    if (url.pathname === STATUS_PATH) return opts.status ? opts.status(seen) : json(statusReport());
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    fetchMock,
    reports: (): Seen[] => calls.filter((c) => REPORT_PATHS.includes(c.url.pathname)),
    on: (path: string): Seen[] => calls.filter((c) => c.url.pathname === path),
    others: (): Seen[] => calls.filter((c) => c.url.pathname !== ME_PATH && !REPORT_PATHS.includes(c.url.pathname)),
  };
}
