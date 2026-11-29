import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { ApiError } from '../../src/lib/api/http';
import { loadHistory, saveHistory } from '../../src/lib/assistant/store';
import { TAG_A, all, arrange, calls, cleanup, conversation, host, isOpen, mount, openWidget, press, settle, state, storedMessage, widgetText } from '../helpers/t189';
import {
  BORRAR, BORRAR_CONVERSACION, CLOSE, EXPIRY_TIME_OK, EXPIRY_TIME_UTC, RESUME, act, controlsIn, loadTastes, spyPanel, textOf,
} from '../helpers/t198';

// T-198 · CA-ASSISTANT-40 · «Retomaste tu último chat» (SPEC §11.2 y §11.6): al abrir, si `getConversation()` es más reciente que el último mensaje local,
// el widget lo avisa con la hora de caducidad; «Borrar conversación» vacía lo local y llama a `deleteConversation()`. Todo con el widget real y el API simulado.
vi.mock('../../src/lib/api/assistant', async (original) => ({
  ...(await original<typeof import('../../src/lib/api/assistant')>()),
  getState: vi.fn(),
  getConversation: vi.fn(),
  sendMessage: vi.fn(),
  acceptNotice: vi.fn(),
  deleteConversation: vi.fn(),
  listTastes: vi.fn(),
  confirmTaste: vi.fn(),
  removeTaste: vi.fn(),
  clearTastes: vi.fn(),
}));

const NONE = 0;
const ONE = 1;
const LOCAL_OLD = '2026-11-28T10:00:00Z';
const SERVER_AT = '2026-11-28T12:00:00Z';
const LOCAL_NEW = '2026-11-28T13:00:00Z';
const EXPIRES = '2026-11-29T20:30:00Z'; // 15:30 en Lima (UTC-5); en UTC serían las 20:30
const LABEL = 'Retomaste tu último chat';

beforeAll(loadTastes); // la isla de T-198 incluye el aviso: se carga igual que en la página
beforeEach(() => {
  spyPanel();
});
afterEach(cleanup);

const server = (over: Record<string, unknown> = {}) => conversation({ updated_at: SERVER_AT, expires_at: EXPIRES, ...over });
const seedLocal = (...at: string[]): void => saveHistory(TAG_A, at.map((when) => storedMessage({ at: when })) as never);
async function openWith(conv: unknown, opts: { local?: string[]; has?: boolean } = {}): Promise<void> {
  arrange(api, { state: state({ has_conversation: opts.has ?? conv !== null }), conversation: conv });
  seedLocal(...(opts.local ?? []));
  await mount();
  await openWidget();
  await settle();
}
const bannerEl = (): HTMLElement | undefined =>
  all('*').find((el) => RESUME.test(textOf(el)) && ![...el.children].some((child) => RESUME.test(textOf(child))));
const climbToClear = (n: HTMLElement | null): HTMLElement | undefined => {
  if (!n || n === host()) return undefined;
  return controlsIn(n, BORRAR).find((b) => !b.closest('header')) ?? climbToClear(n.parentElement);
};
/** El control de borrar del propio aviso (no el «Borrar conversación» del encabezado del widget). Supuesto: su nombre contiene «borrar». */
const bannerClear = (): HTMLElement | undefined => climbToClear(bannerEl()?.parentElement ?? null);
const mentions = (): number => widgetText().split(LABEL).length - ONE;

describe('CA-ASSISTANT-40 · aparece cuando el chat del servidor es más reciente', () => {
  test('el servidor es más reciente que el último mensaje local → «Retomaste tu último chat» con la hora de caducidad en Lima', async () => {
    await openWith(server(), { local: [LOCAL_OLD] });
    expect(widgetText()).toMatch(RESUME);
    const banner = textOf(bannerEl()?.parentElement);
    expect(banner).toMatch(EXPIRY_TIME_OK);
    expect(banner).not.toMatch(EXPIRY_TIME_UTC);
    expect(calls(api).getConversation).toBeGreaterThanOrEqual(ONE);
  });

  test('sin historial local (otra ventana o datos borrados) y con chat en el servidor → aparece', async () => {
    await openWith(server());
    expect(widgetText()).toMatch(RESUME);
  });

  test('el último mensaje local es más reciente que el del servidor → no aparece', async () => {
    await openWith(server(), { local: [LOCAL_OLD, LOCAL_NEW] });
    expect(widgetText()).not.toMatch(RESUME);
  });

  test('el último mensaje local es igual al del servidor → no aparece (solo si es más reciente)', async () => {
    await openWith(server(), { local: [SERVER_AT] });
    expect(widgetText()).not.toMatch(RESUME);
  });

  test('cerrar y reabrir no duplica el aviso', async () => {
    await openWith(server(), { local: [LOCAL_OLD] });
    await press(CLOSE);
    await openWidget();
    await settle();
    expect(mentions()).toBeLessThanOrEqual(ONE);
  });
});

describe('CA-ASSISTANT-40 · no aparece cuando no corresponde', () => {
  test('getConversation() = null (no hay chat vigente) → no aparece', async () => {
    await openWith(null, { local: [LOCAL_OLD] });
    expect(widgetText()).not.toMatch(RESUME);
    expect(isOpen()).toBe(true);
  });

  test('has_conversation=false y sin chat → no aparece aunque haya historial local', async () => {
    await openWith(null, { local: [LOCAL_OLD], has: false });
    expect(widgetText()).not.toMatch(RESUME);
  });

  test('si getConversation() falla, no hay aviso y el widget sigue usable', async () => {
    arrange(api, { state: state({ has_conversation: true }) });
    vi.mocked(api.getConversation).mockRejectedValue(new ApiError(0, 'network', 'No se pudo conectar con el servidor.'));
    await mount();
    await openWidget();
    await settle();
    expect(widgetText()).not.toMatch(RESUME);
    expect(widgetText()).toContain('Catálogo');
    expect(isOpen()).toBe(true);
  });

  test('sin sesión no se pide la conversación ni se muestra el aviso (R18)', async () => {
    arrange(api, { state: null });
    await mount();
    await openWidget();
    await settle();
    expect(calls(api).getConversation).toBe(NONE);
    expect(widgetText()).not.toMatch(RESUME);
  });

  test('una fecha de caducidad ilegible no rompe el widget ni muestra «Invalid Date» ni «NaN»', async () => {
    await openWith(server({ expires_at: 'no-es-una-fecha' }), { local: [LOCAL_OLD] });
    expect(widgetText()).not.toContain('Invalid');
    expect(widgetText()).not.toContain('NaN');
    expect(isOpen()).toBe(true);
  });

  test('el texto del chat del servidor, aunque sea hostil, no se interpreta como HTML', async () => {
    const hostile = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
    await openWith(server({ messages: [storedMessage({ content: hostile }), storedMessage({ role: 'assistant', content: hostile })] }), { local: [LOCAL_OLD] });
    expect(all('script, img[onerror]').length).toBe(NONE);
    expect((window as unknown as Record<string, unknown>).__xss).toBeUndefined();
  });
});

describe('CA-ASSISTANT-40 · «Borrar conversación»', () => {
  test('con el aviso visible, «Borrar conversación» del encabezado vacía lo local, llama a deleteConversation() una vez y el aviso desaparece', async () => {
    await openWith(server(), { local: [LOCAL_OLD] });
    expect(widgetText()).toMatch(RESUME);
    await act(controlsIn(host(), BORRAR_CONVERSACION)[NONE]);
    expect(calls(api).deleteConversation).toBe(ONE);
    expect(loadHistory(TAG_A)).toEqual([]);
    expect(widgetText()).not.toMatch(RESUME);
  });

  test('el control de borrar del aviso vacía el historial local, llama a deleteConversation() una vez y el aviso desaparece', async () => {
    await openWith(server(), { local: [LOCAL_OLD] });
    expect(loadHistory(TAG_A).length).toBeGreaterThan(NONE);
    const clear = bannerClear();
    expect(clear, 'el aviso ofrece su propio control de borrar').toBeDefined();
    await act(clear!);
    expect(calls(api).deleteConversation).toBe(ONE);
    expect(loadHistory(TAG_A)).toEqual([]);
    expect(widgetText()).not.toMatch(RESUME);
  });

  test('si deleteConversation() falla, el historial local ya quedó vacío y el widget sigue abierto', async () => {
    await openWith(server(), { local: [LOCAL_OLD] });
    vi.mocked(api.deleteConversation).mockRejectedValueOnce(new ApiError(0, 'network', 'No se pudo conectar con el servidor.'));
    await act(bannerClear()!);
    expect(loadHistory(TAG_A)).toEqual([]);
    expect(isOpen()).toBe(true);
  });
});
