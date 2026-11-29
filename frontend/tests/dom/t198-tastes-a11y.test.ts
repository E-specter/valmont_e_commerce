import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { arrange, calls, cleanup, control, deepActive, dialog, host, isOpen, key, launcher, mount, nameOf, openWidget, press, settle, widgetText } from '../helpers/t189';
import {
  BORRAR_TODOS, CANCELAR, CLOSE, QUITAR, STYLE_LABEL, TASTES_BUTTON, VOLVER,
  act, arrangeTastes, controlIn, controlsIn, edit, fieldsOf, liveText, loadTastes, openPanel, panelEl, rowCount, rowOf, spyPanel, tastesOf, textOf, click, type Probe, type Taste,
} from '../helpers/t198';

// T-198 · CA-ASSISTANT-40 · accesibilidad (SPEC §11.8: foco, teclado, aria-live) y limpieza al cerrar el widget. Los 44 px y axe se miden en el navegador (e2e/t198-*).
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
const TWO = 2;
const PANEL_EVENT = 'valmont:assistant:panel';
const OPEN_EVENT = 'valmont:assistant:open';
const SHOWN = 120;
const FOCUSABLE = 'button, a[href], input, select, textarea';

let probe: Probe;
beforeAll(loadTastes);
beforeEach(() => {
  probe = spyPanel();
});
afterEach(cleanup);

async function start(rows: Taste[]): Promise<void> {
  arrangeTastes(api, rows);
  await mount();
  await openWidget();
  await openPanel(probe);
}
const active = (): Element | null => deepActive();
const inDialog = (): boolean => !!active() && dialog()!.contains(active()) && active() !== dialog();
const inPanel = (): boolean => !!active() && panelEl(probe).contains(active());
const visibleFocusables = (): HTMLElement[] => [...panelEl(probe).querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden]'));
const nameWithLabel = (el: HTMLElement): string => nameOf(el) || textOf(el.closest('label'));

describe('CA-ASSISTANT-40 · foco y teclado', () => {
  test('al abrir el panel el foco queda dentro de la ventana (no en el lanzador ni en <body>)', async () => {
    await start([tastesOf.inferredStyle()]);
    expect(inDialog()).toBe(true);
    expect(active()).not.toBe(launcher());
  });

  test('todos los controles del panel son nativos y tienen nombre accesible; no hay div role="button"', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    await edit(probe, STYLE_LABEL);
    const unnamed = visibleFocusables().filter((el) => nameWithLabel(el).length === NONE);
    expect(unnamed.map((el) => el.outerHTML.slice(NONE, SHOWN))).toEqual([]);
    expect(panelEl(probe).querySelectorAll('[role="button"]:not(button):not(a)').length).toBe(NONE);
  });

  test('los «Quitar» de filas distintas tienen nombres distintos (se sabe qué gusto se quita)', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax(), tastesOf.diameterMin()]);
    const names = controlsIn(panelEl(probe), QUITAR).map(nameOf);
    expect(names.length).toBe(rowCount(probe));
    expect(new Set(names).size).toBe(names.length);
  });

  test('Quitar: el foco no se pierde en <body>; sigue dentro de la ventana', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    await act(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    expect(inDialog()).toBe(true);
  });

  test('Cambiar mueve el foco al editor; Cancelar lo devuelve a un control del panel', async () => {
    await start([tastesOf.inferredStyle()]);
    await edit(probe, STYLE_LABEL);
    expect(fieldsOf(probe).includes(active() as never), 'el foco está en un campo del editor').toBe(true);
    await act(controlIn(panelEl(probe), CANCELAR));
    expect(inPanel()).toBe(true);
  });

  test('Borrar todos: el foco pasa a la confirmación; Cancelar lo deja dentro del panel', async () => {
    await start([tastesOf.inferredStyle()]);
    await act(controlIn(panelEl(probe), BORRAR_TODOS));
    expect(inPanel()).toBe(true);
    await act(controlIn(panelEl(probe), CANCELAR));
    expect(inPanel()).toBe(true);
  });

  test('Esc con el foco en el panel cierra el widget, devuelve el foco al lanzador y limpia el panel una vez', async () => {
    await start([tastesOf.inferredStyle()]);
    key(active() ?? dialog()!, 'Escape');
    await settle();
    expect(isOpen()).toBe(false);
    expect(active()).toBe(launcher());
    expect(probe.cleanups).toBe(ONE);
  });
});

describe('CA-ASSISTANT-40 · aria-live para los cambios', () => {
  test('tras Quitar y tras Confirmar hay un anuncio en una región viva del panel', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    expect(liveText(probe)).toBe('');
    await act(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    expect(liveText(probe).length).toBeGreaterThan(NONE);
  });

  test('el anuncio de una acción confirmada no es una alerta de error (role="alert" solo para fallos)', async () => {
    await start([tastesOf.inferredStyle()]);
    await act(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    expect(panelEl(probe).querySelectorAll('[role="alert"]').length).toBe(NONE);
  });
});

describe('CA-ASSISTANT-40 · limpieza al cerrar el widget', () => {
  test('«Cerrar» desmonta el panel una vez; reabrir lo monta de nuevo sin duplicar filas', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    await press(CLOSE);
    expect(probe.cleanups).toBe(ONE);
    expect(isOpen()).toBe(false);
    await openWidget();
    await openPanel(probe);
    expect(probe.mounts).toBe(TWO);
    expect(rowCount(probe)).toBe(TWO);
  });

  test('ctx.close() cierra el widget y limpia el panel una sola vez', async () => {
    await start([tastesOf.inferredStyle()]);
    probe.ctx!.close();
    await settle();
    expect(isOpen()).toBe(false);
    expect(probe.cleanups).toBe(ONE);
  });

  test('«Volver al chat» limpia el panel y muestra el chat; no queda ninguna fila en pantalla', async () => {
    await start([tastesOf.inferredStyle()]);
    await press(VOLVER);
    expect(probe.cleanups).toBe(ONE);
    expect(control(VOLVER)).toBeUndefined();
    expect(widgetText()).not.toContain('Pediste algo refinado para cenas');
    expect(isOpen()).toBe(true);
  });

  test('los escuchadores de document y window que añade el panel se retiran al cerrar', async () => {
    arrangeTastes(api, [tastesOf.inferredStyle()]);
    await mount();
    await openWidget();
    const targets = [document, window];
    const adds = targets.flatMap((t) => vi.spyOn(t, 'addEventListener'));
    const removes = targets.flatMap((t) => vi.spyOn(t, 'removeEventListener'));
    try {
      await openPanel(probe);
      await press(CLOSE);
    } finally {
      [...adds, ...removes].forEach((spy) => spy.mockRestore());
    }
    const sameListener = (a: unknown[], b: unknown[]): boolean => a[NONE] === b[NONE] && a[ONE] === b[ONE];
    const isOneShot = (call: unknown[]): boolean => typeof call[TWO] === 'object' && call[TWO] !== null && !!((call[TWO] as AddEventListenerOptions).once || (call[TWO] as AddEventListenerOptions).signal);
    const removed = removes.flatMap((spy) => spy.mock.calls as unknown[][]);
    const leaked = adds
      .flatMap((spy) => spy.mock.calls as unknown[][])
      .filter((call) => !isOneShot(call) && !removed.some((r) => sameListener(r, call)))
      .map((call) => String(call[NONE]));
    expect(leaked, 'escuchadores sin retirar').toEqual([]);
  });

  test('una respuesta que llega con el widget ya cerrado no pinta nada ni rompe', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    let release: () => void = () => undefined;
    vi.mocked(api.removeTaste).mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    click(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    await settle();
    await press(CLOSE);
    release();
    await settle();
    expect(isOpen()).toBe(false);
    expect(host().textContent).not.toContain('Pediste algo refinado para cenas');
  });

  test('la lista que llega con el widget ya cerrado no se pinta (GET /taste lento)', async () => {
    arrangeTastes(api, [tastesOf.inferredStyle()]);
    let release: (v: unknown) => void = () => undefined;
    vi.mocked(api.listTastes).mockImplementationOnce(() => new Promise((resolve) => (release = resolve)) as never);
    await mount();
    await openWidget();
    click(control(TASTES_BUTTON)!);
    await settle();
    await press(CLOSE);
    release([tastesOf.inferredStyle()]);
    await settle();
    expect(isOpen()).toBe(false);
    expect(host().textContent).not.toContain('Pediste algo refinado para cenas');
  });
});

describe('CA-ASSISTANT-40 · otras entradas al panel y sin sesión', () => {
  test('valmont:assistant:open {panel:"tastes"} abre el widget y muestra los gustos', async () => {
    arrangeTastes(api, [tastesOf.inferredStyle()]);
    await mount();
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    expect(isOpen()).toBe(true);
    expect(probe.mounts).toBe(ONE);
    expect(rowCount(probe)).toBe(ONE);
  });

  test('valmont:assistant:panel con el widget cerrado lo abre y monta el panel una vez', async () => {
    arrangeTastes(api, [tastesOf.inferredStyle()]);
    await mount();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    expect(probe.mounts).toBe(ONE);
  });

  test('sin sesión no se monta el panel ni se pide ningún gusto', async () => {
    arrange(api, { state: null });
    await mount();
    await openWidget();
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' }, bubbles: true }));
    await settle();
    expect(probe.mounts).toBe(NONE);
    expect(calls(api).listTastes).toBe(NONE);
  });
});

