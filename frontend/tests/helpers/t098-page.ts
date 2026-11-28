// Arnés de páginas de T-098 y T-086: renderiza `/checkout/pago/[order_id]` y `/checkout/confirmacion/[order_id]` con la Container API,
// la sesión del cliente y el `fetch` simulado de `t098.ts`. El middleware no corre aquí: la red de seguridad de la página y, de punta a
// punta, el E2E cubren la guardia. `rewrite('/404')` se resuelve contra la página real para ver el estado HTTP que verá el usuario.
import { App } from 'astro/app';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { vi } from 'vitest';
import NotFound from '../../src/pages/404.astro';
import { formatMoney } from '../../src/lib/format';
import { parseHtml } from './render';
import { flat } from './t146';
import { text } from './ui';
import { money, ORDER_ID, ORIGIN, SESSION } from './t098';

export const COOKIE_HEADER = 'sb-127-auth-token=base64-QUJD; sb-127-auth-token.1=REVG; theme=dark';
const NONE = 0;

export type Init = {
  method?: string;
  query?: string;
  fields?: Record<string, string>;
  /** Pares repetidos o con archivo: sustituye a `fields`. */
  formData?: FormData;
  headers?: Record<string, string>;
  origin?: string | null;
  session?: unknown;
  body?: string;
  contentType?: string;
};

export function supabaseMock() {
  const signOut = vi.fn(async () => ({ error: null }));
  return { auth: { signOut }, signOut };
}

export type Rendered = Awaited<ReturnType<typeof renderRoute>>;

/** `route`: 'pago' o 'confirmacion'. */
export async function renderRoute(route: 'pago' | 'confirmacion', sb: ReturnType<typeof supabaseMock>, id: string, init: Init = {}) {
  const Page = route === 'pago' ? (await import('../../src/pages/checkout/pago/[order_id].astro')).default : (await import('../../src/pages/checkout/confirmacion/[order_id].astro')).default;
  const method = init.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  const isMultipart = hasBody && init.formData !== undefined;
  const body = hasBody ? (init.formData ?? init.body ?? new URLSearchParams(init.fields ?? {}).toString()) : undefined;
  const headers: Record<string, string> = {
    cookie: COOKIE_HEADER,
    ...(hasBody && !isMultipart ? { 'content-type': init.contentType ?? 'application/x-www-form-urlencoded' } : {}),
    ...(hasBody && origin !== null ? { origin } : {}),
    ...init.headers,
  };
  const request = new Request(`${ORIGIN}/checkout/${route === 'pago' ? 'pago' : 'confirmacion'}/${encodeURIComponent(id)}${init.query ?? ''}`, { method, headers, body });
  const container = await AstroContainer.create();
  container.insertPageRoute('/404', NotFound);
  const session = 'session' in init ? init.session : SESSION;
  const res = await container.renderToResponse(Page, {
    request,
    params: { order_id: id },
    locals: { session: session as App.Locals['session'], supabase: sb as unknown as App.Locals['supabase'] },
    routeType: 'page',
  });
  const html = await res.text();
  return { res, html, doc: parseHtml(html) };
}

/** Sigue una redirección como un navegador: misma ruta y consulta de `Location`, con las cookies que puso la respuesta. */
export async function follow(route: 'pago' | 'confirmacion', sb: ReturnType<typeof supabaseMock>, res: Response, init: Init = {}): Promise<Rendered> {
  const target = new URL(res.headers.get('location') ?? '/', ORIGIN);
  const cookies = [...App.getSetCookieFromResponse(res)].map((c) => c.split(';')[NONE]);
  const id = decodeURIComponent(target.pathname.split('/').pop() ?? '');
  return renderRoute(route, sb, id, { ...init, query: target.search, headers: { ...(cookies.length ? { cookie: [COOKIE_HEADER, ...cookies].join('; ') } : {}), ...init.headers } });
}

export const soles = (amount: number): string => flat(formatMoney(money(amount)));
export const mainText = (doc: Document): string => flat(text(doc.querySelector('main')));
export const hiddenValue = (doc: Document, name: string): string => (doc.querySelector(`input[type="hidden"][name="${name}"]`)?.getAttribute('value') ?? '');
export const cacheOk = (res: Response): boolean => (res.headers.get('cache-control') ?? '').includes('no-store');
export const isRedirect = (res: Response, ...codes: number[]): boolean => codes.includes(res.status);
export const location = (res: Response): URL => new URL(res.headers.get('location') ?? '', ORIGIN);
export const payPath = (id = ORDER_ID): string => `/checkout/pago/${id}`;
export const confirmPath = (id = ORDER_ID): string => `/checkout/confirmacion/${id}`;
export const detailPath = (id = ORDER_ID): string => `/cuenta/pedidos/${id}`;
