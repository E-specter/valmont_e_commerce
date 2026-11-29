import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { registerPanel, type PanelContext } from '../../src/islands/assistant-core';
import {
  all, arrange, calls, cleanup, click, control, deepActive, dialog, host, isOpen, key, launcher, mount, nameOf, press, ready, settle, textbox, typeText, widgetText,
} from '../helpers/t189';

// T-189 · CA-ASSISTANT-39 (accesibilidad §11.8: foco, Esc, teclado, nombres) y la interfaz de paneles `registerPanel`/`PanelContext` (T-198 se engancha aquí).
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
const MAX_LEN = 1000;
const PANEL_EVENT = 'valmont:assistant:panel';
const OPEN_EVENT = 'valmont:assistant:open';
// Acepta el botón de cerrar: "Cerrar el asistente" casa; "Borrar conversación" no.
// https://regex101.com/?regex=cerrar&flags=i
const CLOSE = /cerrar/i;
// Acepta el atajo de gustos: "Mis gustos" casa; "Mis pedidos" no.
// https://regex101.com/?regex=%5Emis%20gustos%24&flags=i
const TASTES = /^mis gustos$/i;

beforeEach(() => arrange(api));
afterEach(cleanup);

describe('CA-ASSISTANT-39 · accesibilidad (§11.8)', () => {
  test('el lanzador es un botón nativo con nombre y aria-expanded="false"; la ventana está cerrada', async () => {
    await mount();
    const l = launcher();
    expect(l.tagName).toBe('BUTTON');
    expect(nameOf(l).length).toBeGreaterThan(NONE);
    expect(l.getAttribute('aria-expanded')).toBe('false');
    expect(isOpen()).toBe(false);
  });

  test('al abrir: aria-expanded="true", diálogo con nombre accesible y NO modal, y el foco entra en la ventana', async () => {
    await ready();
    expect(launcher().getAttribute('aria-expanded')).toBe('true');
    expect(isOpen()).toBe(true);
    const d = dialog()!;
    expect(nameOf(d).length).toBeGreaterThan(NONE);
    expect(d.getAttribute('aria-modal')).not.toBe('true');
    expect(d.contains(deepActive()), 'el foco está dentro del diálogo').toBe(true);
  });

  test('Esc (con el foco en el campo) cierra, actualiza aria-expanded y devuelve el foco al lanzador', async () => {
    await ready();
    key(deepActive() ?? document.body, 'Escape');
    await settle();
    expect(isOpen()).toBe(false);
    expect(launcher().getAttribute('aria-expanded')).toBe('false');
    expect(deepActive()).toBe(launcher());
  });

  test('el botón «Cerrar» cierra y devuelve el foco al lanzador; con la ventana cerrada, Esc no hace nada', async () => {
    await ready();
    await press(CLOSE);
    expect(isOpen()).toBe(false);
    expect(deepActive()).toBe(launcher());
    expect(() => key(document.body, 'Escape')).not.toThrow();
    expect(isOpen()).toBe(false);
  });

  test('teclado completo: todos los controles tienen nombre accesible y ninguno es un div con role="button"', async () => {
    await ready();
    const unnamed = all('button, a[href], textarea, input').filter((el) => !el.closest('[hidden]') && nameOf(el).length === NONE && !el.hasAttribute('data-ignore'));
    expect(unnamed.map((el) => el.outerHTML.slice(NONE, MAX_LEN))).toEqual([]);
    expect(all('[role="button"]:not(button):not(a)').length).toBe(NONE);
  });

  test('el campo de texto tiene etiqueta y límite de 1.000 caracteres (R8)', async () => {
    await ready();
    const box = textbox()!;
    expect(nameOf(box).length > NONE || !!(box.id && all(`label[for="${box.id}"]`).length)).toBe(true);
    expect((box as HTMLTextAreaElement).maxLength).toBe(MAX_LEN);
  });

  test('Enter envía el mensaje; Shift+Enter no', async () => {
    await ready();
    typeText('hola');
    key(textbox()!, 'Enter', { shiftKey: true });
    await settle();
    expect(calls(api).sendMessage).toBe(NONE);
    key(textbox()!, 'Enter');
    await settle();
    expect(calls(api).sendMessage).toBe(ONE);
  });
});

describe('registerPanel / PanelContext (firma pública para T-198)', () => {
  let cleanupPanel: ReturnType<typeof vi.fn>;
  let mountPanel: ReturnType<typeof vi.fn>;
  const ctxOf = (): PanelContext => mountPanel.mock.calls[NONE][ONE] as PanelContext;
  beforeEach(() => {
    cleanupPanel = vi.fn();
    mountPanel = vi.fn(() => cleanupPanel);
    registerPanel('tastes', mountPanel as never);
  });

  test('valmont:assistant:panel {panel:"tastes"} monta el panel una vez, dentro del widget, con un PanelContext completo', async () => {
    await ready();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    expect(mountPanel).toHaveBeenCalledTimes(ONE);
    const [el] = mountPanel.mock.calls[NONE] as [HTMLElement];
    expect(host().contains(el)).toBe(true);
    expect(ctxOf().state.account_tag).toBeTypeOf('string');
    expect(ctxOf().refreshState).toBeTypeOf('function');
    expect(ctxOf().close).toBeTypeOf('function');
  });

  test('«Mis gustos» monta el panel registrado', async () => {
    await ready();
    await press(TASTES);
    expect(mountPanel).toHaveBeenCalledTimes(ONE);
  });

  test('valmont:assistant:open {panel:"tastes"} abre el widget y monta el panel', async () => {
    await mount();
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    expect(isOpen()).toBe(true);
    expect(mountPanel).toHaveBeenCalledTimes(ONE);
  });

  test('ctx.refreshState() vuelve a pedir el estado al API', async () => {
    await ready();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    const before = calls(api).getState;
    await ctxOf().refreshState();
    expect(calls(api).getState).toBe(before + ONE);
  });

  test('ctx.close() cierra el widget y desmonta el panel (llama a la función devuelta por mount)', async () => {
    await ready();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    ctxOf().close();
    await settle();
    expect(isOpen()).toBe(false);
    expect(cleanupPanel).toHaveBeenCalledTimes(ONE);
  });

  test('cerrar con Esc también desmonta el panel', async () => {
    await ready();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    key(deepActive() ?? dialog()!, 'Escape');
    await settle();
    expect(cleanupPanel).toHaveBeenCalledTimes(ONE);
  });

  test('sin sesión no se monta ningún panel ni se hace otra llamada', async () => {
    arrange(api, { state: null });
    await ready();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    expect(mountPanel).not.toHaveBeenCalled();
    expect(calls(api)).toMatchObject({ getState: ONE, sendMessage: NONE, listTastes: NONE });
    expect(widgetText()).toContain('Ingresa para usar el asistente');
  });

  test('con un panel que no pinta nada, «Mis gustos» no rompe el widget ni envía mensajes', async () => {
    registerPanel('tastes', (() => () => undefined) as never);
    await ready();
    expect(() => click(control(TASTES)!)).not.toThrow();
    await settle();
    expect(isOpen()).toBe(true);
    expect(calls(api).sendMessage).toBe(NONE);
  });
});
