// Cliente del asistente (assistant SPEC §7) para el navegador: habla con `/bff/assistant/*` (E-A5), nunca
// con el backend ni con un token. Una forma inesperada llega como ApiError 'invalid_response' (el widget
// pasa al modo degradado). El texto del modelo es siempre texto: aquí no se interpreta como HTML.
import { ApiError, parseResponse } from './http';
import type {
  AssistantMode,
  AssistantReply,
  AssistantState,
  ConversationView,
  ProductCard,
  QuickAction,
  Taste,
  TasteKey,
} from '../assistant/types';

const HTTP_UNAUTHENTICATED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_RATE_LIMITED = 429;
const MSG_BAD_SHAPE = 'Respuesta no válida del servidor.';
const MSG_NO_SESSION = 'Inicia sesión para usar el asistente.';
const MSG_NOTICE = 'Acepta el aviso del asistente para continuar.';
const MSG_RATE_LIMITED = 'Demasiadas consultas. Intenta de nuevo en unos instantes.';
const MSG_NETWORK = 'No se pudo conectar con el servidor.';
const MSG_TIMEOUT = 'El servidor tardó demasiado en responder.';
const DEFAULT_RETRY_SECONDS = 60;
const MAX_RETRY_SECONDS = 3600;
const MESSAGES_TIMEOUT_MS = 32_000; // la ruta corta a los 30 s
const DEFAULT_TIMEOUT_MS = 12_000; // la ruta corta a los 10 s

export const EXPORT_URL = '/bff/assistant/taste/export';

export class NoSessionError extends ApiError {
  constructor() {
    super(HTTP_UNAUTHENTICATED, 'unauthenticated', MSG_NO_SESSION);
    this.name = 'NoSessionError';
  }
}
export class NoticeRequiredError extends ApiError {
  constructor(details: unknown = null) {
    super(HTTP_FORBIDDEN, 'notice_required', MSG_NOTICE, details);
    this.name = 'NoticeRequiredError';
  }
}
export class AssistantRateLimited extends ApiError {
  retryAfterSeconds: number;
  constructor(retryAfterSeconds: number, details: unknown = null) {
    super(HTTP_RATE_LIMITED, 'rate_limited', MSG_RATE_LIMITED, details);
    this.name = 'AssistantRateLimited';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// --- Validación de forma ---------------------------------------------------------------------------
const bad = () => new ApiError(0, 'invalid_response', MSG_BAD_SHAPE);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isStrOrNull = (v: unknown): boolean => v === null || isStr(v);
const isInt = (v: unknown): boolean => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isBool = (v: unknown): boolean => typeof v === 'boolean';
const isArrOf = (v: unknown, ok: (i: unknown) => boolean): boolean => Array.isArray(v) && v.every(ok);
const isMoney = (v: unknown): boolean => isObj(v) && isInt(v.amount) && v.currency === 'PEN';
const oneOf = (v: unknown, options: readonly string[]): boolean => isStr(v) && options.includes(v);

const MODES = ['product', 'order', 'recommendations'];
const MATCHES = ['budget', 'material', 'movement', 'diameter'];
const TASTE_STATUSES = ['confirmed', 'inferred', 'rejected'];
const TASTE_KEYS = [
  'budget_min',
  'budget_max',
  'style',
  'usage',
  'materials',
  'movements',
  'case_diameter_mm_min',
  'case_diameter_mm_max',
];

export const isProductCard = (c: unknown): c is ProductCard =>
  isObj(c) &&
  isStr(c.slug) &&
  isStr(c.name) &&
  isMoney(c.price) &&
  (c.original_price === null || isMoney(c.original_price)) &&
  isObj(c.availability) &&
  isStr(c.availability.status) &&
  (c.availability.lead_time_days === null || isInt(c.availability.lead_time_days)) &&
  (c.image === null || (isObj(c.image) && isStr(c.image.url) && isStr(c.image.alt))) &&
  isStr(c.reason) &&
  isArrOf(c.matches, (m) => oneOf(m, MATCHES));

const isTaste = (t: unknown): t is Taste =>
  isObj(t) &&
  oneOf(t.key, TASTE_KEYS) &&
  (t.value === null || isStr(t.value) || typeof t.value === 'number' || isArrOf(t.value, isStr)) &&
  oneOf(t.status, TASTE_STATUSES) &&
  isStrOrNull(t.evidence) &&
  isStrOrNull(t.expires_at) &&
  isStr(t.updated_at);

const isReply = (r: unknown): r is AssistantReply =>
  isObj(r) &&
  oneOf(r.mode, MODES) &&
  isStr(r.message) &&
  isArrOf(r.cards, isProductCard) &&
  isArrOf(r.tastes, isTaste) &&
  isArrOf(r.quick_replies, isStr) &&
  isBool(r.out_of_scope) &&
  isBool(r.degraded) &&
  isStrOrNull(r.degraded_reason);

const isState = (s: unknown): s is AssistantState =>
  isObj(s) &&
  isBool(s.enabled) &&
  isStr(s.account_tag) &&
  isObj(s.notice) &&
  isStr(s.notice.current_version) &&
  isStrOrNull(s.notice.accepted_version) &&
  isStrOrNull(s.notice.accepted_at) &&
  isObj(s.care) &&
  isBool(s.care.available) &&
  isArrOf(s.care.topics, (t) => isObj(t) && isStr(t.key) && isStr(t.title)) &&
  isInt(s.taste_count) &&
  isBool(s.has_conversation);

const isConversation = (c: unknown): c is ConversationView =>
  isObj(c) &&
  oneOf(c.mode, MODES) &&
  isStrOrNull(c.product_slug) &&
  isArrOf(
    c.messages,
    (m) =>
      isObj(m) &&
      (m.role === 'user' || m.role === 'assistant') &&
      isStr(m.content) &&
      isStr(m.at) &&
      isArrOf(m.cards, isProductCard),
  ) &&
  isStr(c.updated_at) &&
  isStr(c.expires_at);

function check<T>(ok: boolean, v: unknown): T {
  if (!ok) throw bad();
  return v as T;
}

// --- Transporte ------------------------------------------------------------------------------------
type Call = {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
};

/** fetch a `/bff/assistant{path}` con plazo propio; traduce 401, 403 notice_required y 429 a errores tipados. */
async function call<T>({ method, path, body, signal, timeoutMs = DEFAULT_TIMEOUT_MS }: Call): Promise<T> {
  let timedOut = false;
  const timer = AbortSignal.timeout(timeoutMs);
  timer.addEventListener('abort', () => (timedOut = true));
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const res = await fetch(`/bff/assistant${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      signal: signal ? AbortSignal.any([signal, timer]) : timer,
    });
    return await parseResponse<T>(res);
  } catch (e) {
    if (e instanceof ApiError) throw translate(e);
    if (timedOut) throw new ApiError(0, 'timeout', MSG_TIMEOUT);
    if (signal?.aborted) throw e; // cancelación del propio widget
    throw new ApiError(0, 'network', MSG_NETWORK);
  }
}

function translate(e: ApiError): ApiError {
  if (e.status === HTTP_UNAUTHENTICATED) return new NoSessionError();
  if (e.status === HTTP_FORBIDDEN && e.code === 'notice_required') return new NoticeRequiredError(e.details);
  if (e.status === HTTP_RATE_LIMITED) {
    const secs = isObj(e.details) ? e.details.retry_after_seconds : undefined;
    const retry = typeof secs === 'number' && secs >= 1 && secs <= MAX_RETRY_SECONDS ? Math.ceil(secs) : DEFAULT_RETRY_SECONDS;
    return new AssistantRateLimited(retry, e.details);
  }
  return e;
}

// --- Funciones públicas ----------------------------------------------------------------------------
export async function sendMessage(
  input: {
    mode: AssistantMode;
    message?: string;
    quick_action?: QuickAction;
    context?: { product_slug?: string; care_topic?: string };
  },
  opts: { signal?: AbortSignal } = {},
): Promise<AssistantReply> {
  const r = await call<unknown>({
    method: 'POST',
    path: '/messages',
    body: {
      mode: input.mode,
      message: input.message,
      quick_action: input.quick_action,
      // Solo los campos del contrato; JSON.stringify omite las claves undefined.
      context: input.context && {
        product_slug: input.context.product_slug,
        care_topic: input.context.care_topic,
      },
    },
    signal: opts.signal,
    timeoutMs: MESSAGES_TIMEOUT_MS,
  });
  return check<AssistantReply>(isReply(r), r);
}

/** `null` = sin sesión (el widget no hace más llamadas). */
export async function getState(): Promise<AssistantState | null> {
  try {
    const r = await call<unknown>({ method: 'GET', path: '/state' });
    return check<AssistantState>(isState(r), r);
  } catch (e) {
    if (e instanceof NoSessionError) return null;
    throw e;
  }
}

export async function acceptNotice(version: string): Promise<{ version: string; accepted_at: string }> {
  const r = await call<unknown>({ method: 'POST', path: '/notice', body: { version } });
  return check(isObj(r) && isStr(r.version) && isStr(r.accepted_at), r);
}

/** `null` = no hay chat vigente. Sin sesión lanza NoSessionError. */
export async function getConversation(): Promise<ConversationView | null> {
  const r = await call<unknown>({ method: 'GET', path: '/conversation' });
  const c = isObj(r) ? r.conversation : undefined;
  if (c === null) return null;
  return check<ConversationView>(isConversation(c), c);
}

export async function deleteConversation(): Promise<void> {
  await call<void>({ method: 'DELETE', path: '/conversation' });
}

export async function listTastes(): Promise<Taste[]> {
  const r = await call<unknown>({ method: 'GET', path: '/taste' });
  const tastes = isObj(r) ? r.tastes : undefined;
  return check<Taste[]>(isArrOf(tastes, isTaste), tastes);
}

export async function confirmTaste(key: TasteKey, value: unknown): Promise<Taste> {
  const r = await call<unknown>({ method: 'PUT', path: `/taste/${encodeURIComponent(key)}`, body: { value } });
  return check<Taste>(isTaste(r), r);
}

export async function removeTaste(key: TasteKey): Promise<void> {
  await call<void>({ method: 'DELETE', path: `/taste/${encodeURIComponent(key)}` });
}

export async function clearTastes(): Promise<void> {
  await call<void>({ method: 'DELETE', path: '/taste' });
}
