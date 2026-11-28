// Servidor de la tienda (STATUS ui §11.5.2, RT-C1…C6). Solo de servidor; la identidad sale de la sesión.
import type { AstroGlobal } from 'astro';
import { ApiError } from '../api/http';
import { checkAdminOrigin } from './admin';
import { loginUrl } from './guard';
import { endSession } from './session';

type StoreAstro = Pick<AstroGlobal, 'locals' | 'url' | 'request' | 'cookies' | 'rewrite'>;

const NO_STORE = 'private, no-store';
const FOUND = 302;
const SEE_OTHER = 303;
const UNAUTHORIZED = 401;
const NOT_FOUND = 404;

export { seeOther, isUuid } from './admin';

/** RT-C1: el `Origin` de un POST debe ser el del propio sitio; ausente o `null` → false. */
export function checkOrigin(request: Request, url: URL): boolean {
  return checkAdminOrigin(request, url);
}

export function noStore(astro: Pick<AstroGlobal, 'response'>): void {
  astro.response.headers.set('Cache-Control', NO_STORE);
}

/** Sin sesión → redirección al ingreso (GET 302, POST 303); con sesión → null. */
export function requireSession(astro: StoreAstro): Response | null {
  if (astro.locals.session) return null;
  const status = astro.request.method === 'GET' ? FOUND : SEE_OTHER;
  return new Response(null, { status, headers: { Location: loginUrl(astro.url), 'Cache-Control': NO_STORE } });
}

/** ApiError 401 → endSession + 302 al ingreso · 404 → /404; lo demás (incluido lo que no es ApiError) → null: lo trata la página. */
export async function storeErrorResponse(astro: StoreAstro, e: unknown): Promise<Response | null> {
  if (!(e instanceof ApiError)) return null;
  if (e.status === UNAUTHORIZED) {
    await endSession(astro.locals.supabase, astro.cookies, astro.request);
    return new Response(null, { status: FOUND, headers: { Location: loginUrl(astro.url), 'Cache-Control': NO_STORE } });
  }
  if (e.status === NOT_FOUND) return astro.rewrite('/404');
  return null;
}

/** RT-C2: formulario o null (el llamador responde 415). No consume el `Request` original. */
export async function readForm(request: Request): Promise<FormData | null> {
  try {
    return await request.clone().formData();
  } catch {
    return null;
  }
}

export function newKey(): string {
  return crypto.randomUUID();
}
