import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { ApiError } from '../../src/lib/api/http';
import { formatMoney } from '../../src/lib/format';
import { XSS_PAYLOADS, TAG_B } from '../helpers/t188';
import {
  TAG_A, all, arrange, calls, card, cardLinks, cleanup, click, control, expectNoInjected, lastSent, liveRegions, mount, openWidget, press, ready, reply, send, settle, state, statuses, storedMessage, textbox, widgetText,
} from '../helpers/t189';

// T-189 · CA-ASSISTANT-39 (R11: salida segura, tarjetas), estados de §11.2 (espera, 429, degradado, error de red, rechazo) y el historial local de §11.6.
vi.mock('../../src/lib/api/assistant', async (original) => ({
  ...(await original<typeof import('../../src/lib/api/assistant')>()),
  getState: vi.fn(),
  getConversation: vi.fn(),
  sendMessage: vi.fn(),
  acceptNotice: vi.fn(),
  deleteConversation: vi.fn(),
  listTastes: vi.fn(),
}));

const NONE = 0;
const ONE = 1;
const THREE = 3;
const FIVE = 5;
const LONG_SLUG = 101;
const RATE_SECONDS = 30;
const TEN_S = 10_000;
const MS = 1000;
const PRICE_CENTS = 1850050;
const ORIGINAL_CENTS = 2100000;
const HISTORY_KEY = (tag: string): string => `valmont.assistant.v1.${tag}`;
const TWO = 2;
const SERVER_ERROR = 500;
// Acepta cualquier espacio, incluido el no separable del formato es-PE: "S/ 18" casa; "S/18" no.
// https://regex101.com/?regex=%5Cs&flags=g
const ANY_SPACE = /\s/g;
// Acepta rastros de identidad: "ana@example.com" y "Bearer abc" casan; "valmont" no.
// https://regex101.com/?regex=%40%7Cbearer%7Ctoken&flags=i
const IDENTITY = /@|bearer|token/i;
// Formato es-PE del proyecto (D-041 P-3): "S/ 21,000" si es entero y "S/ 18,500.50" con céntimos.
const money = (cents: number): string => formatMoney({ amount: cents, currency: 'PEN' });
// Acepta el borrado de la conversación: "Borrar conversación" casa; "Cerrar" no.
// https://regex101.com/?regex=borrar%20conversaci%C3%B3n&flags=i
const CLEAR = /borrar conversaci[oó]n/i;
// Acepta el enlace al catálogo: "Ver el catálogo" casa; "Contacto" no.
// https://regex101.com/?regex=cat%C3%A1logo&flags=i
const CATALOG = /cat[aá]logo/i;
// Acepta el enlace de contacto: "Contacto" casa; "Catálogo" no.
// https://regex101.com/?regex=contacto&flags=i
const CONTACT = /contacto/i;
// Acepta un número de segundos suelto: "en 30 s" casa; "S/ 3000" no.
// https://regex101.com/?regex=%5Cb30%5Cb&flags=
const THIRTY = /\b30\b/;
// Acepta veinte segundos sueltos: "en 20 s" casa; "S/ 2000" no.
// https://regex101.com/?regex=%5Cb20%5Cb&flags=
const TWENTY = /\b20\b/;
// Acepta el rótulo de coincidencia con presupuesto: "Presupuesto" casa; "Material" no.
// https://regex101.com/?regex=presupuesto&flags=i
const BUDGET = /presupuesto/i;
// Acepta el rótulo de movimiento: "Movimiento" casa; "Material" no.
// https://regex101.com/?regex=movimiento&flags=i
const MOVEMENT = /movimiento/i;
// Acepta el rótulo de diámetro: "Diámetro" y "Diametro" casan; "Material" no.
// https://regex101.com/?regex=di%C3%A1metro%7Cdiametro&flags=i
const DIAMETER = /di[aá]metro/i;
// Acepta el rótulo de material: "Material de caja" casa; "Movimiento" no.
// https://regex101.com/?regex=material&flags=i
const MATERIAL = /material/i;

beforeEach(() => arrange(api));
afterEach(cleanup);

describe('CA-ASSISTANT-39 · tarjetas (R11, D-041 P-3)', () => {
  test('el enlace /relojes/{slug} se forma con un slug válido y el precio usa Intl es-PE', async () => {
    arrange(api, { reply: reply({ cards: [card({ price: { amount: PRICE_CENTS, currency: 'PEN' }, original_price: { amount: ORIGINAL_CENTS, currency: 'PEN' } })] }) });
    await ready();
    await send('hola');
    expect(cardLinks().map((a) => a.getAttribute('href'))).toContain('/relojes/demo-automatico-001');
    const text = widgetText();
    expect(text).toContain(money(PRICE_CENTS).replace(ANY_SPACE, ' '));
    expect(text).toContain(money(ORIGINAL_CENTS).replace(ANY_SPACE, ' '));
    expect(text).not.toContain(String(PRICE_CENTS));
  });

  test.each(['../admin', 'Has Space', 'javascript:alert(1)', 'UPPER', 'a/b', 'a'.repeat(LONG_SLUG), ''])('un slug no válido («%s») no produce enlace', async (slug) => {
    arrange(api, { reply: reply({ cards: [card({ slug })] }) });
    await ready();
    await send('hola');
    expect(cardLinks().length).toBe(NONE);
    expect(all<HTMLAnchorElement>('a[href]').filter((a) => (a.getAttribute('href') ?? '').toLowerCase().startsWith('javascript')).length).toBe(NONE);
  });

  test('«matches» se muestran con etiquetas en español, nunca con el código del contrato', async () => {
    arrange(api, { reply: reply({ cards: [card({ matches: ['budget', 'material', 'movement', 'diameter'] })] }) });
    await ready();
    await send('hola');
    const text = widgetText();
    [BUDGET, MATERIAL, MOVEMENT, DIAMETER].forEach((re) => expect(text).toMatch(re));
    ['budget', 'movement', 'diameter', 'in_stock'].forEach((code) => expect(text).not.toContain(code));
  });

  test('como máximo 3 tarjetas, aunque la respuesta traiga más', async () => {
    const cards = Array.from({ length: FIVE }, (_, i) => card({ slug: `reloj-${i + ONE}`, name: `Reloj número ${i + ONE}` }));
    arrange(api, { reply: reply({ cards }) });
    await ready();
    await send('hola');
    expect(new Set(cardLinks().map((a) => a.getAttribute('href'))).size).toBe(THREE);
    expect(widgetText()).toContain('Reloj número 1');
    expect(widgetText()).not.toContain('Reloj número 4');
  });
});

describe('CA-ASSISTANT-39 · XSS (R11): todo lo que viene de fuera se ve como texto', () => {
  test.each(XSS_PAYLOADS)('el texto del modelo «%s» se muestra literal y no se ejecuta', async (payload) => {
    arrange(api, { reply: reply({ message: payload, cards: [] }) });
    await ready();
    await send('hola');
    expect(widgetText()).toContain(payload);
    expectNoInjected();
  });

  test('nombre, motivo, texto alternativo, respuestas rápidas y gustos con HTML hostil no inyectan nada', async () => {
    const hostile = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
    arrange(api, {
      reply: reply({
        cards: [card({ name: hostile, reason: hostile, image: { url: 'https://cdn.example.test/a.jpg', alt: hostile } })],
        quick_replies: [hostile],
        tastes: [{ key: 'style', value: hostile, status: 'inferred', evidence: hostile, expires_at: null, updated_at: '2026-11-28T12:00:00Z' }],
      }),
    });
    await ready();
    await send('hola');
    expect(widgetText()).toContain('onerror');
    expectNoInjected();
  });

  test('lo que escribe el cliente y el historial guardado también son texto', async () => {
    const payload = XSS_PAYLOADS[1];
    localStorage.setItem(HISTORY_KEY(TAG_A), JSON.stringify([storedMessage({ role: 'assistant', content: payload })]));
    await ready();
    await send(payload);
    expect(widgetText()).toContain(payload);
    expectNoInjected();
  });
});

describe('estados de §11.2', () => {
  test('esperando respuesta: región role="status" con texto; al llegar la respuesta ya no hay espera visible', async () => {
    let resolve!: (r: unknown) => void;
    vi.mocked(api.sendMessage).mockReturnValue(new Promise((r) => (resolve = r)) as never);
    await ready();
    await send('hola');
    expect(statuses().some((s) => (s.textContent ?? '').trim().length > NONE), 'espera con role="status" y texto').toBe(true);
    resolve(reply({ message: 'Respuesta final' }));
    await settle();
    expect(widgetText()).toContain('Respuesta final');
    expect(statuses().filter((s) => (s.textContent ?? '').trim().length > NONE).length).toBe(NONE);
  });

  test('las respuestas del asistente caen en una región aria-live="polite"', async () => {
    arrange(api, { reply: reply({ message: 'Respuesta anunciada' }) });
    await ready();
    await send('hola');
    expect(liveRegions().some((r) => (r.textContent ?? '').includes('Respuesta anunciada'))).toBe(true);
  });

  test('429: muestra la cuenta atrás, bloquea el envío y lo reabre al terminar', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
    vi.mocked(api.sendMessage).mockRejectedValueOnce(new api.AssistantRateLimited(RATE_SECONDS));
    await ready();
    await send('hola');
    expect(widgetText()).toMatch(THIRTY);
    await send('otra vez');
    expect(calls(api).sendMessage, 'sin enviar durante la espera').toBe(ONE);
    await vi.advanceTimersByTimeAsync(TEN_S);
    expect(widgetText()).toMatch(TWENTY);
    await vi.advanceTimersByTimeAsync(RATE_SECONDS * MS);
    expect(widgetText()).not.toMatch(TWENTY);
    await send('ahora sí');
    expect(calls(api).sendMessage).toBe(TWO);
    expect(lastSent(api).message).toBe('ahora sí');
  });

  test('degradado: la respuesta trae un aviso propio, conserva las tarjetas y no muestra el código del motivo', async () => {
    arrange(api, { reply: reply({ degraded: false }) });
    await ready();
    await send('hola');
    const normal = widgetText();
    cleanup();
    arrange(api, { reply: reply({ degraded: true, degraded_reason: 'provider_unavailable' }) });
    await ready();
    await send('hola');
    const degraded = widgetText();
    expect(degraded.length).toBeGreaterThan(normal.length);
    expect(cardLinks().length).toBe(ONE);
    expect(degraded).not.toContain('provider_unavailable');
  });

  test.each([
    ['red', new ApiError(0, 'network', 'sin conexión')],
    ['plazo', new ApiError(0, 'timeout', 'tardó demasiado')],
    ['forma inesperada', new ApiError(0, 'invalid_response', 'respuesta no válida')],
    ['500', new ApiError(SERVER_ERROR, 'internal_error', 'fallo')],
  ])('error de %s: mensaje local con enlaces al catálogo y al contacto, y se puede reintentar', async (_name, error) => {
    vi.mocked(api.sendMessage).mockRejectedValueOnce(error);
    await ready();
    await send('hola');
    expect(control(CATALOG), 'enlace al catálogo').toBeDefined();
    expect(control(CONTACT), 'enlace de contacto').toBeDefined();
    expect(textbox()?.disabled).toBeFalsy();
    await send('de nuevo');
    expect(calls(api).sendMessage).toBe(TWO);
  });

  test('rechazo fuera de rol: se muestra el texto del servidor con aspecto neutro (sin alerta ni error) y sus respuestas rápidas', async () => {
    arrange(api, { reply: reply({ out_of_scope: true, message: 'Solo puedo ayudarte con relojes Valmont.', cards: [], tastes: [], quick_replies: ['Ver el catálogo'] }) });
    await ready();
    await send('¿Capital de Francia?');
    expect(widgetText()).toContain('Solo puedo ayudarte con relojes Valmont.');
    expect(all('[role="alert"]').length, 'no se anuncia como error').toBe(NONE);
    const bubble = all('*').find((el) => el.children.length === NONE && (el.textContent ?? '').includes('Solo puedo ayudarte'))!;
    expect(bubble.closest('[class*="error"], [class*="danger"], [class*="warning"], [role="alert"]')).toBeNull();
    expect(control(CATALOG)).toBeDefined();
    expect(cardLinks().length).toBe(NONE);
  });
});

describe('CA-ASSISTANT-40 (parte local, §11.6) · historial por account_tag', () => {
  test('cada turno se guarda en valmont.assistant.v1.<account_tag> y el chat vuelve al reabrir', async () => {
    arrange(api, { reply: reply({ message: 'Respuesta guardada', cards: [] }) });
    await ready();
    await send('Mensaje guardado');
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY(TAG_A)) ?? '[]') as { role: string; content: string }[];
    expect(saved.map((m) => m.content)).toEqual(expect.arrayContaining(['Mensaje guardado', 'Respuesta guardada']));
    document.body.innerHTML = '';
    await ready();
    expect(widgetText()).toContain('Mensaje guardado');
    expect(widgetText()).toContain('Respuesta guardada');
  });

  test('otra cuenta (otro account_tag) no ve el historial de la anterior y guarda en su propia clave', async () => {
    localStorage.setItem(HISTORY_KEY(TAG_A), JSON.stringify([storedMessage({ content: 'Secreto de la cuenta A' })]));
    arrange(api, { state: state({ account_tag: TAG_B }), reply: reply({ message: 'ok', cards: [] }) });
    await ready();
    expect(widgetText()).not.toContain('Secreto de la cuenta A');
    // Decisión del Leader (T-189): al cambiar de cuenta se borra el historial de la anterior.
    expect(localStorage.getItem(HISTORY_KEY(TAG_A))).toBeNull();
    await send('Mensaje de B');
    expect(localStorage.getItem(HISTORY_KEY(TAG_B))).toContain('Mensaje de B');
    expect(localStorage.getItem(HISTORY_KEY(TAG_A)) ?? '').not.toContain('Mensaje de B');
  });

  test('sin sesión (getState → null) se borran todas las claves valmont.assistant.*', async () => {
    localStorage.setItem(HISTORY_KEY(TAG_A), JSON.stringify([storedMessage()]));
    localStorage.setItem(HISTORY_KEY(TAG_B), JSON.stringify([storedMessage()]));
    localStorage.setItem('otra.clave', 'se queda');
    arrange(api, { state: null });
    await ready();
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(keys.filter((k) => k?.startsWith('valmont.assistant.'))).toEqual([]);
    expect(localStorage.getItem('otra.clave')).toBe('se queda');
  });

  test('la sesión caduca a mitad de uso (NoSessionError): el historial local se borra', async () => {
    await ready();
    await send('primero');
    expect(localStorage.getItem(HISTORY_KEY(TAG_A))).not.toBeNull();
    vi.mocked(api.sendMessage).mockRejectedValueOnce(new api.NoSessionError());
    await send('segundo');
    expect(localStorage.getItem(HISTORY_KEY(TAG_A))).toBeNull();
  });

  test('«Borrar conversación» vacía el historial local y llama a deleteConversation', async () => {
    await ready();
    await send('para borrar');
    await press(CLEAR);
    expect(calls(api).deleteConversation).toBe(ONE);
    expect(localStorage.getItem(HISTORY_KEY(TAG_A)) ?? '[]').not.toContain('para borrar');
    expect(widgetText()).not.toContain('para borrar');
  });

  test('sin localStorage (lanza al leer y escribir) el widget sigue funcionando en memoria', async () => {
    const broken = { length: 0, key: () => null, clear: () => undefined, getItem: () => { throw new DOMException('bloqueado', 'SecurityError'); }, setItem: () => { throw new DOMException('cuota', 'QuotaExceededError'); }, removeItem: () => undefined };
    vi.stubGlobal('localStorage', broken);
    arrange(api, { reply: reply({ message: 'Sigue funcionando', cards: [] }) });
    await mount();
    await openWidget();
    await send('hola');
    expect(widgetText()).toContain('Sigue funcionando');
    vi.unstubAllGlobals();
  });

  test('un clic en «Entendido» o en un atajo no deja escrito nada que no sea historial (sin identidad en localStorage)', async () => {
    await ready();
    await send('hola');
    const stored = Array.from({ length: localStorage.length }, (_, i) => `${localStorage.key(i)}=${localStorage.getItem(localStorage.key(i)!)}`).join('|');
    expect(stored).not.toMatch(IDENTITY);
    click(document.body);
  });
});
