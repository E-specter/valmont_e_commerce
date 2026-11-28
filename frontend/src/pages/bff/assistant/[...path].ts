// Ruta propia del asistente (E-A5; más específica que `bff/[...path]`, cuya lista no se toca, D-050/D-051).
// Lista CERRADA de (método, ruta). Sin sesión responde 401 sin llamar al backend (R18); con sesión añade el
// Bearer, que no sale del servidor. Devuelve solo estado, tipo, Content-Disposition y cuerpo, sin caché.
import type { APIRoute } from 'astro';
import { API_BASE_URL } from 'astro:env/server';
import { endSession } from '../../../lib/server/session';

export const prerender = false;

const MAX_BODY = 8_192; // 8 KiB
const MESSAGES_TIMEOUT_MS = 30_000;
const TIMEOUT_MS = 10_000;
const HTTP = {
  noContent: 204,
  unauthenticated: 401,
  forbidden: 403,
  notFound: 404,
  methodNotAllowed: 405,
  tooLarge: 413,
  unsupportedMedia: 415,
  invalid: 422,
  badGateway: 502,
  timeout: 504,
} as const;
// Quita barras finales: 'http://api///' pasa a 'http://api'.
const TRAILING_SLASHES = /\/+$/;
const NO_STORE = { 'Cache-Control': 'private, no-store' };
const WRITES = new Set(['POST', 'PUT', 'DELETE']);
const WITH_BODY = new Set(['POST', 'PUT']);
// Acepta 'application/json' y 'application/json; charset=utf-8'; rechaza 'application/jsonx'.
const JSON_TYPE = /^application\/json\s*(;.*)?$/i;
// Acepta 'budget_max'; rechaza 'Budget', '1x' o claves de más de 40 caracteres.
const TASTE_KEY = /^[a-z][a-z_]{0,39}$/;

const MSG_NOT_FOUND = 'No encontrado.';
const MSG_METHOD = 'Método no permitido.';
const MSG_ORIGIN = 'Origen no permitido.';
const MSG_NO_SESSION = 'Inicia sesión para usar el asistente.';
const MSG_TOO_LARGE = 'Cuerpo demasiado grande.';
const MSG_MEDIA = 'Solo se admite application/json.';
const MSG_INVALID = 'Solicitud no válida.';
const MSG_TIMEOUT = 'El servidor tardó demasiado en responder.';
const MSG_NETWORK = 'No se pudo conectar con el servidor.';
const MSG_BAD_UPSTREAM = 'Respuesta no válida del servidor.';

// Lista cerrada (ruta → métodos). `taste/{key}` se resuelve aparte.
const FIXED: Record<string, string[]> = {
  state: ['GET'],
  'taste/export': ['GET'],
  messages: ['POST'],
  notice: ['POST'],
  conversation: ['GET', 'DELETE'],
  taste: ['GET', 'DELETE'],
};
// Acepta 'taste/style'; rechaza 'taste/a/b' y 'taste/'.
const TASTE_ITEM = /^taste\/([^/]+)$/;

/** Métodos permitidos de una ruta de la lista cerrada, o null si la ruta no existe. */
function allowedMethods(path: string): string[] | null {
  if (Object.hasOwn(FIXED, path)) return FIXED[path];
  const m = TASTE_ITEM.exec(path);
  return m && TASTE_KEY.test(m[1]) ? ['PUT', 'DELETE'] : null;
}

function problem(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message, details: null } }, { status, headers: NO_STORE });
}

/** Lee el cuerpo con tope de tamaño; null si lo supera. */
async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return null;
  if (!request.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export const ALL: APIRoute = async ({ request, url, params, locals, cookies }) => {
  const path = params.path ?? '';
  const methods = allowedMethods(path);
  if (!methods) return problem(HTTP.notFound, 'not_found', MSG_NOT_FOUND);
  if (!methods.includes(request.method)) return problem(HTTP.methodNotAllowed, 'method_not_allowed', MSG_METHOD);
  if (WRITES.has(request.method) && request.headers.get('origin') !== url.origin) {
    return problem(HTTP.forbidden, 'forbidden', MSG_ORIGIN); // CSRF
  }
  if (!locals.session) return problem(HTTP.unauthenticated, 'unauthenticated', MSG_NO_SESSION); // sin llamar al backend

  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${locals.session.accessToken}`,
  };
  let body: string | undefined;
  if (WITH_BODY.has(request.method)) {
    if (!JSON_TYPE.test(request.headers.get('content-type') ?? '')) {
      return problem(HTTP.unsupportedMedia, 'unsupported_media_type', MSG_MEDIA);
    }
    const text = await readBody(request);
    if (text === null) return problem(HTTP.tooLarge, 'payload_too_large', MSG_TOO_LARGE);
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error(MSG_INVALID);
    } catch {
      return problem(HTTP.invalid, 'validation_error', MSG_INVALID); // el backend valida el contenido
    }
    headers['Content-Type'] = 'application/json';
    body = text;
  }

  const target = `${API_BASE_URL.replace(TRAILING_SLASHES, '')}/api/v1/assistant/${path}`;
  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(path === 'messages' ? MESSAGES_TIMEOUT_MS : TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      return problem(HTTP.timeout, 'timeout', MSG_TIMEOUT);
    }
    return problem(HTTP.badGateway, 'network', MSG_NETWORK);
  }

  if (upstream.status === HTTP.unauthenticated) await endSession(locals.supabase, cookies, request);
  if (upstream.status === HTTP.noContent) return new Response(null, { status: HTTP.noContent, headers: NO_STORE });
  if (!JSON_TYPE.test(upstream.headers.get('content-type') ?? '')) {
    return problem(HTTP.badGateway, 'invalid_response', MSG_BAD_UPSTREAM);
  }
  const out: Record<string, string> = { 'Content-Type': 'application/json', ...NO_STORE };
  const disposition = upstream.headers.get('content-disposition');
  if (disposition) out['Content-Disposition'] = disposition;
  return new Response(await upstream.text(), { status: upstream.status, headers: out });
};
