import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  AssistantRateLimited,
  EXPORT_URL,
  NoSessionError,
  NoticeRequiredError,
  acceptNotice,
  clearTastes,
  confirmTaste,
  deleteConversation,
  getConversation,
  getState,
  listTastes,
  removeTaste,
  sendMessage,
} from '../../src/lib/api/assistant';
import { ApiError } from '../../src/lib/api/http';
import { XSS_PAYLOADS, card, conversation, reply, state, taste } from '../helpers/t188';

// T-188 · cliente `lib/api/assistant.ts` (assistant SPEC §7, R11, E-A5). `fetch` simulado: rutas exactas hacia `/bff/assistant/*`,
// solo los campos del contrato, errores tipados, validación de la forma, plazos y texto del modelo tratado como texto.
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const apiErr = (code: string, details: unknown = null) => ({ error: { code, message: 'Mensaje del servidor.', details } });

type Init = RequestInit & { headers: Record<string, string> };
let fetchMock: ReturnType<typeof vi.fn>;
const last = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, Init];
  return { url, init };
};
const answer = (res: Response | (() => Response)) => fetchMock.mockImplementation(async () => (typeof res === 'function' ? res() : res.clone()));
const fail = async (p: Promise<unknown>): Promise<ApiError> => {
  try {
    await p;
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('se esperaba un rechazo');
};

beforeEach(() => {
  fetchMock = vi.fn(async () => json({}));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const MSG = { mode: 'recommendations' as const, message: 'Busco algo elegante' };

// [nombre, ejecuta, método, URL exacta, cuerpo esperado, respuesta válida]
const CALLS: [string, () => Promise<unknown>, string, string, unknown, Response | (() => Response)][] = [
  ['sendMessage', () => sendMessage(MSG), 'POST', '/bff/assistant/messages', MSG, () => json(reply())],
  ['getState', () => getState(), 'GET', '/bff/assistant/state', undefined, () => json(state())],
  ['acceptNotice', () => acceptNotice('v1'), 'POST', '/bff/assistant/notice', { version: 'v1' }, () => json({ version: 'v1', accepted_at: '2026-11-28T12:00:00Z' })],
  ['getConversation', () => getConversation(), 'GET', '/bff/assistant/conversation', undefined, () => json({ conversation: conversation() })],
  ['deleteConversation', () => deleteConversation(), 'DELETE', '/bff/assistant/conversation', undefined, () => new Response(null, { status: 204 })],
  ['listTastes', () => listTastes(), 'GET', '/bff/assistant/taste', undefined, () => json({ tastes: [taste()] })],
  ['confirmTaste', () => confirmTaste('style', 'elegant'), 'PUT', '/bff/assistant/taste/style', { value: 'elegant' }, () => json(taste({ status: 'confirmed' }))],
  ['removeTaste', () => removeTaste('style'), 'DELETE', '/bff/assistant/taste/style', undefined, () => new Response(null, { status: 204 })],
  ['clearTastes', () => clearTastes(), 'DELETE', '/bff/assistant/taste', undefined, () => new Response(null, { status: 204 })],
];

describe('rutas exactas y petición', () => {
  test.each(CALLS)('%s → %s %s, relativa y sin credenciales propias', async (_n, run, method, url, body, ok) => {
    answer(ok);
    await run();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(last().url).toBe(url);
    expect(last().init.method).toBe(method);
    expect(last().url).not.toMatch(/^[a-z]+:|\?|#/i); // sin host, sin query
    expect(last().init.credentials).toBe('same-origin');
    expect(last().init.headers.Accept).toBe('application/json');
    const names = Object.keys(last().init.headers).map((k) => k.toLowerCase());
    expect(names.filter((n) => !['accept', 'content-type'].includes(n))).toEqual([]); // sin Authorization, Cookie, X-User-Id...
    if (body === undefined) {
      expect(last().init.body).toBeUndefined();
      expect(names).not.toContain('content-type');
    } else {
      expect(JSON.parse(last().init.body as string)).toEqual(body);
      expect(last().init.headers['Content-Type']).toBe('application/json');
    }
  });

  test('EXPORT_URL apunta a la ruta del sitio, no al backend', () => {
    expect(EXPORT_URL).toBe('/bff/assistant/taste/export');
  });

  test.each(['../conversation', 'a/b', 'a?x=1', 'a#b', '%2e%2e', 'a b', '..'])('una clave hostil %j no cambia la ruta: se codifica o no se envía', async (key) => {
    answer(() => new Response(null, { status: 204 }));
    await removeTaste(key as never).catch(() => undefined);
    await confirmTaste(key as never, 'x').catch(() => undefined);
    for (const [url] of fetchMock.mock.calls as [string][]) {
      expect(url.startsWith('/bff/assistant/taste/')).toBe(true);
      expect(url.slice('/bff/assistant/taste/'.length)).toBe(encodeURIComponent(key));
    }
  });
});

describe('sendMessage: solo los campos del contrato', () => {
  test('envía exactamente lo que se le da: mode y message', async () => {
    answer(json(reply()));
    await sendMessage({ mode: 'order', message: 'Mi pedido' });
    expect(JSON.parse(last().init.body as string)).toEqual({ mode: 'order', message: 'Mi pedido' });
  });

  test('atajo: mode + quick_action + context, sin message ni campos añadidos', async () => {
    answer(json(reply()));
    await sendMessage({ mode: 'product', quick_action: 'product_info', context: { product_slug: 'demo-automatico-001' } });
    const sent = JSON.parse(last().init.body as string) as Record<string, unknown>;
    expect(sent).toEqual({ mode: 'product', quick_action: 'product_info', context: { product_slug: 'demo-automatico-001' } });
    expect(Object.keys(sent).sort()).toEqual(['context', 'mode', 'quick_action']);
  });

  test('nunca añade historial, gustos, identidad, hora ni importes (el servidor guarda lo suyo, R7)', async () => {
    answer(json(reply()));
    await sendMessage(MSG);
    const sent = JSON.parse(last().init.body as string) as Record<string, unknown>;
    expect(Object.keys(sent).every((k) => ['mode', 'message', 'quick_action', 'context'].includes(k))).toBe(true);
    expect(last().init.body as string).not.toMatch(/history|preferences|user_id|customer_id|session|token|email|price|amount/);
  });

  test('un message undefined no viaja como null', async () => {
    answer(json(reply()));
    await sendMessage({ mode: 'product', quick_action: 'catalog', message: undefined });
    expect(JSON.parse(last().init.body as string)).not.toHaveProperty('message');
  });

  test('devuelve la respuesta válida sin transformarla', async () => {
    answer(json(reply()));
    expect(await sendMessage(MSG)).toEqual(reply());
  });

  test.each([
    ['degradado con tarjetas', reply({ degraded: true, degraded_reason: 'provider_unavailable' })],
    ['fuera de rol', reply({ out_of_scope: true, cards: [], tastes: [] })],
    ['con precio tachado, imagen nula y bajo pedido', reply({ cards: [card({ original_price: { amount: 2000000, currency: 'PEN' }, image: null, availability: { status: 'on_request', lead_time_days: 14 } })] })],
    ['gustos de todos los tipos de valor', reply({ tastes: [taste({ value: 1500000, key: 'budget_max' }), taste({ value: ['steel', 'gold'], key: 'materials' }), taste({ value: null, key: 'usage', status: 'rejected', evidence: null, expires_at: null })] })],
    ['en el máximo del contrato (3 tarjetas, 8 gustos, 4 respuestas rápidas, 1.500 caracteres)', reply({ message: 'm'.repeat(1500), cards: [card(), card(), card()], tastes: Array.from({ length: 8 }, () => taste()), quick_replies: ['a', 'b', 'c', 'd'.repeat(40)] })],
  ])('acepta %s', async (_n, body) => {
    answer(json(body));
    expect(await sendMessage(MSG)).toEqual(body);
  });
});

describe('sendMessage: el cuerpo se construye solo con los campos del contrato (corrección 1)', () => {
  const sent = () => JSON.parse(last().init.body as string) as Record<string, unknown>;

  test('campos ajenos en el nivel superior no viajan (historial, gustos, identidad, importes)', async () => {
    answer(json(reply()));
    await sendMessage({ mode: 'order', message: 'hola', history: [{ role: 'assistant', content: 'x' }], preferences: { style: 'sporty' }, user_id: 'otro', customer_id: 'otro', session_id: 's', price: 1, token: 't', email: 'a@b.c' } as never);
    expect(sent()).toEqual({ mode: 'order', message: 'hola' });
  });

  test('campos ajenos dentro de context no viajan', async () => {
    answer(json(reply()));
    await sendMessage({ mode: 'product', quick_action: 'product_info', context: { product_slug: 'demo-1', user_id: 'otro', care_topic: 'agua', extra: 1 } } as never);
    expect(sent()).toEqual({ mode: 'product', quick_action: 'product_info', context: { product_slug: 'demo-1', care_topic: 'agua' } });
  });

  test('un prototipo o propiedad heredada tampoco se cuela', async () => {
    answer(json(reply()));
    const input = Object.assign(Object.create({ user_id: 'heredado' }), { mode: 'order', message: 'hola' });
    await sendMessage(input as never);
    expect(sent()).toEqual({ mode: 'order', message: 'hola' });
    expect(last().init.body as string).not.toContain('heredado');
  });

  test('un context vacío o ausente no inventa claves', async () => {
    answer(json(reply()));
    await sendMessage({ mode: 'product', quick_action: 'catalog' });
    expect(sent()).toEqual({ mode: 'product', quick_action: 'catalog' });
  });

  test('las cuatro claves permitidas viajan con su valor exacto', async () => {
    answer(json(reply()));
    const full = { mode: 'product', message: 'm', quick_action: 'care', context: { product_slug: 'a-1', care_topic: 'agua' } };
    await sendMessage(full as never);
    expect(sent()).toEqual(full);
  });
});

describe('429: retryAfterSeconds acotado entre 1 y 3600, 60 por defecto (corrección 3)', () => {
  const retry = async (details: unknown) => {
    answer(json(apiErr('rate_limited', details), 429));
    return ((await fail(sendMessage(MSG))) as AssistantRateLimited).retryAfterSeconds;
  };

  test.each([[1, 1], [2, 2], [12, 12], [60, 60], [3599, 3599], [3600, 3600]])('retry_after_seconds %d (en rango) → %d', async (value, expected) => {
    expect(await retry({ retry_after_seconds: value })).toBe(expected);
  });

  test.each([[0], [-1], [-5], [3601], [86_400], [1e9], [Number.MAX_SAFE_INTEGER], [Infinity], [-Infinity]])('retry_after_seconds %s (fuera de rango) → 60', async (value) => {
    expect(await retry({ retry_after_seconds: value })).toBe(60);
  });

  test.each([['abc'], ['30'], [null], [true], [[]], [{}], [undefined]])('retry_after_seconds %j (no numérico) → 60', async (value) => {
    expect(await retry({ retry_after_seconds: value })).toBe(60);
  });

  test('un decimal en rango se redondea a entero dentro de 1..3600', async () => {
    const r = await retry({ retry_after_seconds: 12.3 });
    expect(Number.isInteger(r)).toBe(true);
    expect(r).toBeGreaterThanOrEqual(1);
    expect(r).toBeLessThanOrEqual(3600);
  });

  test.each([[undefined], [null], ['x'], [[]]])('sin details útiles (%j) → 60', async (details) => {
    expect(await retry(details)).toBe(60);
  });

  test('el constructor directo también respeta el tope', () => {
    expect(new AssistantRateLimited(60).retryAfterSeconds).toBe(60);
  });
});

describe('sendMessage: errores tipados', () => {
  test('401 → NoSessionError (es un ApiError 401 unauthenticated)', async () => {
    answer(json(apiErr('unauthenticated'), 401));
    const e = await fail(sendMessage(MSG));
    expect(e).toBeInstanceOf(NoSessionError);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(401);
    expect(e.code).toBe('unauthenticated');
  });

  test('401 con cuerpo no estándar sigue siendo NoSessionError', async () => {
    answer(new Response('<html>no</html>', { status: 401, headers: { 'content-type': 'text/html' } }));
    expect(await fail(sendMessage(MSG))).toBeInstanceOf(NoSessionError);
  });

  test('403 notice_required → NoticeRequiredError con details.current_version', async () => {
    answer(json(apiErr('notice_required', { current_version: 'v1' }), 403));
    const e = await fail(sendMessage(MSG));
    expect(e).toBeInstanceOf(NoticeRequiredError);
    expect(e.status).toBe(403);
    expect(e.code).toBe('notice_required');
    expect(e.details).toEqual({ current_version: 'v1' });
  });

  test('403 con otro código NO es NoticeRequiredError', async () => {
    answer(json(apiErr('forbidden'), 403));
    const e = await fail(sendMessage(MSG));
    expect(e).not.toBeInstanceOf(NoticeRequiredError);
    expect(e).not.toBeInstanceOf(NoSessionError);
    expect(e.status).toBe(403);
    expect(e.code).toBe('forbidden');
  });

  test('429 → AssistantRateLimited con retryAfterSeconds de details.retry_after_seconds', async () => {
    answer(json(apiErr('rate_limited', { retry_after_seconds: 12, scope: 'minute' }), 429));
    const e = (await fail(sendMessage(MSG))) as AssistantRateLimited;
    expect(e).toBeInstanceOf(AssistantRateLimited);
    expect(e.status).toBe(429);
    expect(e.retryAfterSeconds).toBe(12);
  });

  test.each([[undefined], [null], [{}], [{ retry_after_seconds: 'abc' }], [{ retry_after_seconds: -5 }], [{ retry_after_seconds: 0 }], [{ retry_after_seconds: Number.NaN }], ['texto']])(
    '429 con details %j → retryAfterSeconds finito y positivo (nunca NaN ni negativo)',
    async (details) => {
      answer(json(apiErr('rate_limited', details), 429));
      const e = (await fail(sendMessage(MSG))) as AssistantRateLimited;
      expect(e).toBeInstanceOf(AssistantRateLimited);
      expect(Number.isFinite(e.retryAfterSeconds)).toBe(true);
      expect(e.retryAfterSeconds).toBeGreaterThan(0);
    },
  );

  test.each([[413, 'payload_too_large'], [415, 'unsupported_media_type'], [422, 'validation_error'], [500, 'internal_error'], [502, 'network'], [504, 'timeout']])(
    '%i %s → ApiError con ese estado y código (ni NoSession ni NoticeRequired)',
    async (status, c) => {
      answer(json(apiErr(c), status));
      const e = await fail(sendMessage(MSG));
      expect(e).toBeInstanceOf(ApiError);
      expect(e).not.toBeInstanceOf(NoSessionError);
      expect(e).not.toBeInstanceOf(NoticeRequiredError);
      expect(e).not.toBeInstanceOf(AssistantRateLimited);
      expect(e.status).toBe(status);
      expect(e.code).toBe(c);
    },
  );

  test('un fallo de red → ApiError 0 network sin filtrar el mensaje original', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch http://10.0.0.5:8000/secret'));
    const e = await fail(sendMessage(MSG));
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(0);
    expect(e.code).toBe('network');
    expect(e.message).not.toMatch(/10\.0\.0\.5|secret/);
  });

  test('la señal del llamante se combina con el plazo: abortar cancela la petición y rechaza', async () => {
    let seen: AbortSignal | undefined;
    fetchMock.mockImplementation(
      (_u: string, init: RequestInit) =>
        new Promise((_ok, no) => {
          seen = init.signal as AbortSignal;
          seen.addEventListener('abort', () => no(seen!.reason ?? new DOMException('abort', 'AbortError')));
        }),
    );
    const ctrl = new AbortController();
    const p = fail(sendMessage(MSG, { signal: ctrl.signal }));
    await Promise.resolve();
    ctrl.abort();
    const e = await p;
    expect(seen?.aborted).toBe(true);
    expect(e).toBeDefined();
  });
});

describe('plazos propios: no se queda colgado', () => {
  /** AbortSignal.timeout(ms) gobernado por los temporizadores simulados. */
  function fakeTimeouts() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException('timeout', 'TimeoutError')), ms);
      return c.signal;
    });
    fetchMock.mockImplementation(
      (_u: string, init: RequestInit) =>
        new Promise((_ok, no) => {
          const s = init.signal as AbortSignal;
          s.addEventListener('abort', () => no(s.reason ?? new DOMException('abort', 'AbortError')));
        }),
    );
  }
  const settled = (p: Promise<unknown>) => {
    const box = { done: false, error: undefined as unknown };
    p.then(
      () => (box.done = true),
      (e) => {
        box.done = true;
        box.error = e;
      },
    );
    return box;
  };

  test('messages: sigue esperando hasta la ruta (30 s) y se corta poco después con ApiError timeout', async () => {
    fakeTimeouts();
    const box = settled(sendMessage(MSG));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(box.done).toBe(false); // el 504 de la ruta (30 s) debe llegar antes que el corte del cliente
    await vi.advanceTimersByTimeAsync(3_001); // hasta 33 s
    expect(box.done).toBe(true);
    expect(box.error).toBeInstanceOf(ApiError);
    expect((box.error as ApiError).code).toBe('timeout');
    expect((box.error as ApiError).status).toBe(0);
  });

  test.each([['getState', () => getState()], ['listTastes', () => listTastes()], ['deleteConversation', () => deleteConversation()], ['acceptNotice', () => acceptNotice('v1')]])(
    '%s: espera lo que la ruta (10 s) y se corta antes de 14 s con timeout',
    async (_n, run) => {
      fakeTimeouts();
      const box = settled(run());
      await vi.advanceTimersByTimeAsync(9_999);
      expect(box.done).toBe(false);
      await vi.advanceTimersByTimeAsync(4_001);
      expect(box.done).toBe(true);
      expect((box.error as ApiError).code).toBe('timeout');
    },
  );

  test('un 504 timeout de la ruta llega como ApiError 504 timeout', async () => {
    answer(json(apiErr('timeout'), 504));
    const e = await fail(sendMessage(MSG));
    expect(e.status).toBe(504);
    expect(e.code).toBe('timeout');
  });
});

describe('forma de la respuesta de sendMessage: una forma inesperada es invalid_response, sin datos crudos', () => {
  const RAW = 'RAWSECRET-9f3a';
  const base = reply();
  const without = (k: string) => {
    const { [k]: _omit, ...rest } = base as Record<string, unknown>;
    return rest;
  };
  const BAD: [string, unknown][] = [
    ['no es un objeto (null)', null],
    ['no es un objeto (array)', [base]],
    ['no es un objeto (texto)', RAW],
    ['no es un objeto (número)', 42],
    ['mode ausente', without('mode')],
    ['mode desconocido', reply({ mode: 'admin' })],
    ['mode numérico', reply({ mode: 1 })],
    ['message ausente', without('message')],
    ['message numérico', reply({ message: 123 })],
    ['message nulo', reply({ message: null })],
    ['cards ausente', without('cards')],
    ['cards nulo', reply({ cards: null })],
    ['cards es un objeto', reply({ cards: card() })],
    ['una tarjeta no es objeto', reply({ cards: ['x'] })],
    ['tarjeta sin slug', reply({ cards: [card({ slug: undefined })] })],
    ['tarjeta con slug numérico', reply({ cards: [card({ slug: 7 })] })],
    ['tarjeta sin name', reply({ cards: [card({ name: undefined })] })],
    ['tarjeta sin price', reply({ cards: [card({ price: undefined })] })],
    ['price con decimales', reply({ cards: [card({ price: { amount: 10.5, currency: 'PEN' } })] })],
    ['price negativo', reply({ cards: [card({ price: { amount: -1, currency: 'PEN' } })] })],
    ['price como texto', reply({ cards: [card({ price: { amount: '100', currency: 'PEN' } })] })],
    ['price en otra moneda', reply({ cards: [card({ price: { amount: 100, currency: 'USD' } })] })],
    ['original_price inválido', reply({ cards: [card({ original_price: 'barato' })] })],
    ['original_price sin moneda', reply({ cards: [card({ original_price: { amount: 1 } })] })],
    ['availability ausente', reply({ cards: [card({ availability: undefined })] })],
    ['availability.status numérico', reply({ cards: [card({ availability: { status: 1, lead_time_days: null } })] })],
    ['lead_time_days como texto', reply({ cards: [card({ availability: { status: 'on_request', lead_time_days: '14' } })] })],
    ['image como texto', reply({ cards: [card({ image: 'https://x/a.jpg' })] })],
    ['image sin alt', reply({ cards: [card({ image: { url: 'https://x/a.jpg' } })] })],
    ['image.url numérica', reply({ cards: [card({ image: { url: 5, alt: 'a' } })] })],
    ['reason numérico', reply({ cards: [card({ reason: 1 })] })],
    ['reason ausente', reply({ cards: [card({ reason: undefined })] })],
    ['matches no es lista', reply({ cards: [card({ matches: 'budget' })] })],
    ['matches con un código desconocido', reply({ cards: [card({ matches: ['budget', 'color'] })] })],
    ['tastes ausente', without('tastes')],
    ['tastes no es lista', reply({ tastes: {} })],
    ['gusto con clave fuera de la lista (p. ej. de salud)', reply({ tastes: [taste({ key: 'health' })] })],
    ['gusto con estado desconocido', reply({ tastes: [taste({ status: 'maybe' })] })],
    ['gusto con valor objeto', reply({ tastes: [taste({ value: { a: 1 } })] })],
    ['gusto con valor lista de números', reply({ tastes: [taste({ value: [1, 2] })] })],
    ['gusto con evidencia numérica', reply({ tastes: [taste({ evidence: 5 })] })],
    ['gusto sin updated_at', reply({ tastes: [taste({ updated_at: undefined })] })],
    ['quick_replies ausente', without('quick_replies')],
    ['quick_replies con un número', reply({ quick_replies: ['a', 2] })],
    ['out_of_scope ausente', without('out_of_scope')],
    ['out_of_scope como texto', reply({ out_of_scope: 'false' })],
    ['degraded ausente', without('degraded')],
    ['degraded numérico', reply({ degraded: 0 })],
    ['degraded_reason numérico', reply({ degraded_reason: 5 })],
  ];

  test.each(BAD)('%s → ApiError invalid_response', async (_n, body) => {
    answer(json(body));
    const e = await fail(sendMessage(MSG));
    expect(e).toBeInstanceOf(ApiError);
    expect(e.code).toBe('invalid_response');
    expect(e).not.toBeInstanceOf(NoSessionError);
  });

  test('el error de forma no contiene los datos crudos recibidos', async () => {
    answer(json({ ...reply({ mode: 'nope' }), leak: RAW, message: RAW }));
    const e = await fail(sendMessage(MSG));
    expect(e.code).toBe('invalid_response');
    expect(`${e.message}|${JSON.stringify(e.details)}|${e.name}`).not.toContain(RAW);
  });

  test.each([['HTML', '<html>RAWSECRET-9f3a</html>', 'text/html'], ['texto', 'RAWSECRET-9f3a', 'text/plain'], ['JSON roto', '{"mode":"RAWSECRET-9f3a', 'application/json'], ['vacío', '', 'application/json']])(
    'una respuesta 200 que es %s → invalid_response sin el contenido',
    async (_n, body, ct) => {
      answer(new Response(body, { status: 200, headers: { 'content-type': ct } }));
      const e = await fail(sendMessage(MSG));
      expect(e.code).toBe('invalid_response');
      expect(`${e.message}|${JSON.stringify(e.details)}`).not.toContain('RAWSECRET');
    },
  );

  test('un 500 con cuerpo no estándar → ApiError invalid_response sin datos crudos', async () => {
    answer(new Response('Traceback RAWSECRET-9f3a', { status: 500, headers: { 'content-type': 'text/plain' } }));
    const e = await fail(sendMessage(MSG));
    expect(e.status).toBe(500);
    expect(`${e.message}|${JSON.stringify(e.details)}`).not.toContain('RAWSECRET');
  });
});

describe('el texto del modelo es texto: se entrega tal cual, sin interpretarlo ni limpiarlo como HTML', () => {
  test.each(XSS_PAYLOADS)('message %j llega idéntico como cadena (el widget lo pone con textContent)', async (payload) => {
    answer(json(reply({ message: payload, quick_replies: [payload], cards: [card({ reason: payload })], tastes: [taste({ evidence: payload })] })));
    const r = await sendMessage(MSG);
    expect(typeof r.message).toBe('string');
    expect(r.message).toBe(payload);
    expect(r.quick_replies).toEqual([payload]);
    expect(r.cards[0].reason).toBe(payload);
    expect(r.tastes[0].evidence).toBe(payload);
  });

  test('el cliente no toca el DOM ni evalúa: no hay document, innerHTML ni eval en este entorno', async () => {
    answer(json(reply({ message: '<script>globalThis.__pwned = 1</script>' })));
    await sendMessage(MSG);
    expect((globalThis as Record<string, unknown>).__pwned).toBeUndefined();
  });
});

describe('getState', () => {
  test('401 → null (sin sesión) y no lanza', async () => {
    answer(json(apiErr('unauthenticated'), 401));
    expect(await getState()).toBeNull();
  });

  test('401 con cuerpo no estándar → null', async () => {
    answer(new Response('', { status: 401, headers: { 'content-type': 'text/plain' } }));
    expect(await getState()).toBeNull();
  });

  test('devuelve el estado válido', async () => {
    answer(json(state({ enabled: false, care: { available: true, topics: [{ key: 'agua', title: 'Agua' }] }, taste_count: 3, has_conversation: true })));
    const s = await getState();
    expect(s?.enabled).toBe(false);
    expect(s?.care.topics).toEqual([{ key: 'agua', title: 'Agua' }]);
  });

  test.each([
    ['sin enabled', state({ enabled: undefined })],
    ['sin account_tag', state({ account_tag: undefined })],
    ['account_tag numérico', state({ account_tag: 5 })],
    ['sin notice', state({ notice: undefined })],
    ['notice.current_version ausente', state({ notice: { accepted_version: null, accepted_at: null } })],
    ['care sin topics', state({ care: { available: true } })],
    ['topics con un elemento mal formado', state({ care: { available: true, topics: [{ key: 1 }] } })],
    ['taste_count negativo o decimal', state({ taste_count: -1 })],
    ['has_conversation como texto', state({ has_conversation: 'yes' })],
    ['no es un objeto', []],
    ['nulo', null],
  ])('%s → invalid_response', async (_n, body) => {
    answer(json(body));
    expect((await fail(getState())).code).toBe('invalid_response');
  });

  test.each([[500], [403], [422]])('un %i no se confunde con "sin sesión": lanza ApiError', async (status) => {
    answer(json(apiErr('x'), status));
    const e = await fail(getState());
    expect(e.status).toBe(status);
  });

  test('un fallo de red lanza ApiError network (no null)', async () => {
    fetchMock.mockRejectedValue(new TypeError('x'));
    expect((await fail(getState())).code).toBe('network');
  });
});

describe('el resto de funciones', () => {
  test.each(CALLS.filter(([n]) => !['sendMessage', 'getState'].includes(n)))('%s: 401 → NoSessionError', async (_n, run) => {
    answer(json(apiErr('unauthenticated'), 401));
    expect(await fail(run())).toBeInstanceOf(NoSessionError);
  });

  test('acceptNotice: 409 notice_version_mismatch conserva details.current_version y no es NoSessionError', async () => {
    answer(json(apiErr('notice_version_mismatch', { current_version: 'v2' }), 409));
    const e = await fail(acceptNotice('v1'));
    expect(e.status).toBe(409);
    expect(e.code).toBe('notice_version_mismatch');
    expect(e.details).toEqual({ current_version: 'v2' });
  });

  test('acceptNotice: devuelve version y accepted_at; forma inválida → invalid_response', async () => {
    answer(json({ version: 'v1', accepted_at: '2026-11-28T12:00:00Z' }));
    expect(await acceptNotice('v1')).toEqual({ version: 'v1', accepted_at: '2026-11-28T12:00:00Z' });
    answer(json({ version: 'v1' }));
    expect((await fail(acceptNotice('v1'))).code).toBe('invalid_response');
    answer(json({ version: 1, accepted_at: 'x' }));
    expect((await fail(acceptNotice('v1'))).code).toBe('invalid_response');
  });

  test('getConversation: {conversation:null} → null; con chat → el chat', async () => {
    answer(json({ conversation: null }));
    expect(await getConversation()).toBeNull();
    answer(json({ conversation: conversation() }));
    expect(await getConversation()).toEqual(conversation());
  });

  test.each([
    ['sin la clave conversation', {}],
    ['conversation como texto', { conversation: 'x' }],
    ['mode inválido', { conversation: conversation({ mode: 'x' }) }],
    ['mensaje con rol "system" (no existe)', { conversation: conversation({ messages: [{ role: 'system', content: 'x', at: 'a', cards: [] }] }) }],
    ['mensaje con content numérico', { conversation: conversation({ messages: [{ role: 'user', content: 5, at: 'a', cards: [] }] }) }],
    ['mensaje con tarjeta inválida', { conversation: conversation({ messages: [{ role: 'assistant', content: 'x', at: 'a', cards: [{ slug: 'a' }] }] }) }],
    ['messages no es lista', { conversation: conversation({ messages: 'x' }) }],
    ['sin expires_at', { conversation: conversation({ expires_at: undefined }) }],
  ])('getConversation: %s → invalid_response', async (_n, body) => {
    answer(json(body));
    expect((await fail(getConversation())).code).toBe('invalid_response');
  });

  test('listTastes: devuelve la lista; vacía es válida; forma inválida → invalid_response', async () => {
    answer(json({ tastes: [] }));
    expect(await listTastes()).toEqual([]);
    answer(json({ tastes: [taste(), taste({ key: 'budget_max', value: 900000 })] }));
    expect(await listTastes()).toHaveLength(2);
    for (const body of [{}, { tastes: 'x' }, { tastes: [taste({ key: 'religion' })] }, { tastes: [taste({ status: 'x' })] }, [taste()]]) {
      answer(json(body));
      expect((await fail(listTastes())).code, JSON.stringify(body)).toBe('invalid_response');
    }
  });

  test('confirmTaste: devuelve el gusto; 422 → ApiError 422 validation_error; forma inválida → invalid_response', async () => {
    answer(json(taste({ status: 'confirmed' })));
    expect((await confirmTaste('style', 'elegant')).status).toBe('confirmed');
    answer(json(apiErr('validation_error', [{ loc: ['body', 'value'], type: 'x', msg: 'm' }]), 422));
    const e = await fail(confirmTaste('budget_max', 'abc'));
    expect(e.status).toBe(422);
    expect(e.code).toBe('validation_error');
    answer(json({ ok: true }));
    expect((await fail(confirmTaste('style', 'elegant'))).code).toBe('invalid_response');
  });

  test('confirmTaste envía solo {value}, con números y listas tal cual', async () => {
    answer(json(taste({ key: 'materials', value: ['steel'], status: 'confirmed' })));
    await confirmTaste('materials', ['steel']);
    expect(JSON.parse(last().init.body as string)).toEqual({ value: ['steel'] });
    expect(last().url).toBe('/bff/assistant/taste/materials');
  });

  test.each([
    ['deleteConversation', () => deleteConversation()],
    ['removeTaste', () => removeTaste('style')],
    ['clearTastes', () => clearTastes()],
  ])('%s: 204 → undefined; 500 → ApiError', async (_n, run) => {
    answer(() => new Response(null, { status: 204 }));
    expect(await run()).toBeUndefined();
    answer(json(apiErr('internal_error'), 500));
    expect((await fail(run())).status).toBe(500);
  });
});

describe('jerarquía de errores', () => {
  test('los tres errores son ApiError con su estado y código', () => {
    expect(new NoSessionError()).toMatchObject({ status: 401, code: 'unauthenticated' });
    expect(new NoticeRequiredError()).toMatchObject({ status: 403, code: 'notice_required' });
    expect(new AssistantRateLimited(9)).toMatchObject({ status: 429, code: 'rate_limited', retryAfterSeconds: 9 });
    for (const e of [new NoSessionError(), new NoticeRequiredError(), new AssistantRateLimited(1)]) {
      expect(e).toBeInstanceOf(ApiError);
      expect(e).toBeInstanceOf(Error);
    }
  });
});
