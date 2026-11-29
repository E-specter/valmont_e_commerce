// Ayudantes de T-212 (pantalla /admin/inventario): existencias falsas y un backend simulado de `/identity/me`, `/inventory/admin/stock` y
// `/inventory/admin/settings` (GET y PATCH). Sin red. Formas según el OpenAPI de inventory (fixtures/openapi-inventory.json).
import { vi } from 'vitest';
import type { StockItem, StockStatus } from '../../src/lib/api/admin-inventory';
import { ST } from './t142';
import { USER_ID, json, profile, type ProfileJson } from './t129';

export const ME_PATH = '/api/v1/identity/me';
export const STOCK_PATH = '/api/v1/inventory/admin/stock';
export const SETTINGS_PATH = '/api/v1/inventory/admin/settings';
export const PAGE_PATH = '/admin/inventario';
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const HOSTILE = '<img src=x onerror=alert(1)><script>window.__pwn=1</script>';
export const THRESHOLD = 2;
const HEX_WIDTH = 12;
const RADIX = 16;
const FIRST = 1;
const DEFAULT_PAGE_SIZE = 24;
const ID_DIGITS = 4;
export const ON_HAND = 5;
export const RESERVED = 2;
export const AVAILABLE = 3;

export const OTHER_ID = '9d8c7b6a-1111-4222-8333-444455556666';

/** Una fila del listado (la misma forma que StockItemOut). */
export const item = (over: Partial<StockItem> = {}): StockItem => ({
  product_id: '7a2d3b0f-6c8e-4d2f-8b21-1234567890bc',
  sku: 'QA-T212-0001',
  name: 'Reloj Aurora',
  product_status: 'published',
  on_hand: ON_HAND,
  reserved: RESERVED,
  available: AVAILABLE,
  status: 'in_stock',
  ...over,
});

const hex = (n: number): string => n.toString(RADIX).padStart(HEX_WIDTH, '0');
/** `count` filas con ids, SKU y nombres distintos. */
export const manyItems = (count: number, over: Partial<StockItem> = {}): StockItem[] =>
  Array.from({ length: count }, (_, i) =>
    item({
      product_id: `00000000-0000-4000-8000-${hex(i + FIRST)}`,
      sku: `QA-T212-${String(i + FIRST).padStart(ID_DIGITS, '0')}`,
      name: `Reloj ${i + FIRST}`,
      ...over,
    }),
  );

export type Reply = Response | Promise<Response>;
export type Seen = { method: string; url: URL; auth: string | null; params: Record<string, string>; body: Record<string, unknown> | null };
type Options = {
  role?: unknown;
  me?: () => Reply;
  stock?: (seen: Seen) => Reply;
  settings?: (seen: Seen) => Reply;
  patch?: (seen: Seen) => Reply;
};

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

/** 422 de FastAPI sobre un campo del cuerpo. `msg` va en inglés y con una marca: nunca debe mostrarse. */
export const bodyInvalid = (field: string, type = 'greater_than_equal'): Response =>
  apiError(ST.UNPROCESSABLE, 'validation_error', [{ loc: ['body', field], type, msg: BACKEND_MSG }]);

export const STATUS_OF: Record<StockStatus, string> = { in_stock: 'Disponible', low_stock: 'Stock bajo', out_of_stock: 'Agotado', on_request: 'Bajo pedido' };

/**
 * `fetch` falso. `/identity/me` responde con el rol dado (por defecto `admin`); el listado de existencias, los ajustes y el PATCH, con las
 * funciones de `opts`. El umbral guardado se actualiza con cada PATCH válido. Registra cada llamada (método, URL, Bearer, consulta y cuerpo).
 */
export function installInventoryBackend(opts: Options = {}) {
  const calls: Seen[] = [];
  const state = { threshold: THRESHOLD };
  const meBody: Omit<ProfileJson, 'role'> & { role: unknown } = { ...profile({ user_id: USER_ID }), role: 'role' in opts ? opts.role : 'admin' };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const seen: Seen = {
      method: init?.method ?? 'GET',
      url,
      auth: new Headers(init?.headers).get('authorization'),
      params: Object.fromEntries(url.searchParams.entries()),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null,
    };
    calls.push(seen);
    if (url.pathname === ME_PATH) return opts.me ? opts.me() : json(meBody);
    if (url.pathname === STOCK_PATH) return opts.stock ? opts.stock(seen) : json(pageOf([], seen));
    if (url.pathname === SETTINGS_PATH && seen.method === 'GET') return opts.settings ? opts.settings(seen) : json({ low_stock_threshold: state.threshold });
    if (url.pathname === SETTINGS_PATH && seen.method === 'PATCH') {
      if (opts.patch) return opts.patch(seen);
      state.threshold = Number(seen.body?.low_stock_threshold ?? state.threshold);
      return json({ low_stock_threshold: state.threshold });
    }
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  const on = (path: string, method?: string): Seen[] => calls.filter((c) => c.url.pathname === path && (!method || c.method === method));
  return {
    calls,
    state,
    fetchMock,
    stocks: (): Seen[] => on(STOCK_PATH),
    settingsReads: (): Seen[] => on(SETTINGS_PATH, 'GET'),
    patches: (): Seen[] => on(SETTINGS_PATH, 'PATCH'),
    others: (): Seen[] => calls.filter((c) => c.url.pathname !== ME_PATH && c.url.pathname !== STOCK_PATH && c.url.pathname !== SETTINGS_PATH),
  };
}
