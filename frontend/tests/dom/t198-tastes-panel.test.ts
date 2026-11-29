import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { ApiError } from '../../src/lib/api/http';
import { formatMoney } from '../../src/lib/format';
import { calls, cleanup, control, expectNoInjected, host, isOpen, mount, openWidget, press, send, settle, widgetText } from '../helpers/t189';
import {
  AYUDAME, BORRAR, BORRAR_TODOS, BUDGET_MAX_LABEL, CADUCA, CANCELAR, CHIP_STYLE, CHOOSE_MENU, CONFIRMADO, CONFIRMAR, DEDUJIMOS, DESCARTADO, DIAMETER_MIN_LABEL,
  EDIT_TASTES, EXPIRY_DAY_OK, EXPIRY_DAY_UTC, EXPORTAR, INFERIDO, QUITAR, STYLE_LABEL, VOLVER,
  act, arrangeTastes, controlIn, controlsIn, hasControl, liveText, loadTastes, openPanel, panelEl, panelText, rowCount, rowOf, spyPanel, squash, taste, tastesOf, textOf,
  type Probe, type Taste,
} from '../helpers/t198';

// T-198 · CA-ASSISTANT-40 (SPEC §4 R6, §7, §11.5): panel «Mis gustos» del widget real (marcado de ChatWidget.astro) con el cliente de API simulado.
// El panel se registra con `registerPanel('tastes')` al importar `islands/assistant-tastes`; las pruebas lo envuelven (`spyPanel`) para ver su montaje y su limpieza.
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
const THREE = 3;
const UNPROCESSABLE = 422;
const BUDGET_CENTS = 2_000_000;
const DIAMETER = 40;
const HOSTILE = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
const EXPORT_URL = '/bff/assistant/taste/export';

let probe: Probe;
beforeAll(loadTastes);
beforeEach(() => {
  probe = spyPanel();
});
afterEach(cleanup);

/** Monta el widget con estos gustos en el «servidor» y abre «Mis gustos». */
async function start(rows: Taste[]): Promise<ReturnType<typeof arrangeTastes>> {
  const server = arrangeTastes(api, rows);
  await mount();
  await openWidget();
  await openPanel(probe);
  return server;
}
const stateCount = async (): Promise<number> => (await vi.mocked(api.getState).mock.results.at(-ONE)!.value).taste_count;

describe('CA-ASSISTANT-40 · registro y lista de gustos', () => {
  test('«Mis gustos» monta el panel registrado una vez, dentro del widget, y lo llena con GET /taste (una llamada)', async () => {
    await start([tastesOf.inferredStyle()]);
    expect(probe.mounts).toBe(ONE);
    expect(host().contains(panelEl(probe))).toBe(true);
    expect(calls(api).listTastes).toBe(ONE);
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('cada gusto sale en su fila con rótulo y valor legible (estilo, presupuesto en soles, diámetro en mm)', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax(), tastesOf.diameterMin()]);
    expect(textOf(rowOf(probe, STYLE_LABEL)).toLowerCase()).toContain('elegante');
    expect(textOf(rowOf(probe, BUDGET_MAX_LABEL))).toContain(squash(formatMoney({ amount: BUDGET_CENTS, currency: 'PEN' })));
    expect(textOf(rowOf(probe, DIAMETER_MIN_LABEL))).toContain(`${DIAMETER} mm`);
    expect(rowCount(probe)).toBe(THREE);
  });

  test('el estado se distingue con texto («inferido» / «confirmado»), no solo con el color', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    const inferred = textOf(rowOf(probe, STYLE_LABEL));
    const confirmed = textOf(rowOf(probe, BUDGET_MAX_LABEL));
    expect(inferred).toMatch(INFERIDO);
    expect(inferred).not.toMatch(CONFIRMADO);
    expect(confirmed).toMatch(CONFIRMADO);
    expect(confirmed).not.toMatch(INFERIDO);
  });

  test('un gusto descartado (rejected) se rotula como tal y no ofrece valor que confirmar', async () => {
    await start([taste({ key: 'usage', value: null, status: 'rejected', evidence: null, expires_at: null }), tastesOf.inferredStyle()]);
    expect(panelText(probe)).toMatch(DESCARTADO);
    expect(controlsIn(panelEl(probe), CONFIRMAR).length).toBe(ONE); // solo el del estilo inferido
  });

  test('inferido: «lo dedujimos de: …» con la evidencia; el confirmado no lo muestra', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    expect(textOf(rowOf(probe, STYLE_LABEL))).toMatch(DEDUJIMOS);
    expect(textOf(rowOf(probe, STYLE_LABEL))).toContain('Pediste algo refinado para cenas');
    expect(textOf(rowOf(probe, BUDGET_MAX_LABEL))).not.toMatch(DEDUJIMOS);
  });

  test('un confirmado con evidencia residual del servidor tampoco muestra «lo dedujimos de»', async () => {
    await start([taste({ key: 'style', value: 'modern', status: 'confirmed', evidence: 'texto residual', expires_at: null })]);
    expect(panelText(probe)).not.toMatch(DEDUJIMOS);
  });

  test('inferido: muestra la caducidad en hora de Lima (no el día UTC); el confirmado no caduca', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    const inferred = textOf(rowOf(probe, STYLE_LABEL));
    expect(inferred).toMatch(CADUCA);
    expect(inferred).toMatch(EXPIRY_DAY_OK);
    expect(inferred).not.toMatch(EXPIRY_DAY_UTC);
    expect(textOf(rowOf(probe, BUDGET_MAX_LABEL))).not.toMatch(CADUCA);
  });

  test('evidencia y valores hostiles (R11): se ven como texto, sin <img> ni <script>, y no se ejecutan', async () => {
    await start([
      taste({ key: 'style', value: 'elegant', status: 'inferred', evidence: HOSTILE, expires_at: '2027-05-28T03:00:00Z' }),
      taste({ key: 'materials', value: [HOSTILE], status: 'inferred', evidence: HOSTILE, expires_at: null }),
    ]);
    expect(panelText(probe)).toContain('onerror');
    expect(panelEl(probe).querySelectorAll('img, script, [onerror]').length).toBe(NONE);
    expectNoInjected();
  });
});

describe('CA-ASSISTANT-40 · confirmar, quitar y borrar', () => {
  test('Confirmar → confirmTaste(clave, valor actual); la fila queda «confirmada» sin evidencia ni botón Confirmar', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    expect(hasControl(rowOf(probe, BUDGET_MAX_LABEL), CONFIRMAR), 'un gusto ya confirmado no ofrece Confirmar').toBe(false);
    await act(controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR));
    expect(vi.mocked(api.confirmTaste).mock.calls).toEqual([['style', 'elegant']]);
    const row = textOf(rowOf(probe, STYLE_LABEL));
    expect(row).toMatch(CONFIRMADO);
    expect(row).not.toMatch(INFERIDO);
    expect(row).not.toMatch(DEDUJIMOS);
    expect(hasControl(rowOf(probe, STYLE_LABEL), CONFIRMAR)).toBe(false);
  });

  test('Quitar un inferido → removeTaste(clave); desaparece su evidencia y las demás filas siguen', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    await act(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    expect(vi.mocked(api.removeTaste).mock.calls).toEqual([['style']]);
    expect(panelText(probe)).not.toContain('Pediste algo refinado para cenas');
    expect(textOf(rowOf(probe, BUDGET_MAX_LABEL))).toMatch(CONFIRMADO);
    expectNoCalls(api.confirmTaste, api.clearTastes);
  });

  test('Quitar un confirmado → removeTaste(clave) y la fila deja de existir', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    await act(controlIn(rowOf(probe, BUDGET_MAX_LABEL), QUITAR));
    expect(vi.mocked(api.removeTaste).mock.calls).toEqual([['budget_max']]);
    expect(() => rowOf(probe, BUDGET_MAX_LABEL)).toThrow();
    expect(rowCount(probe)).toBe(ONE);
  });

  test('Borrar todos pide confirmación: el primer clic no borra; Cancelar conserva los gustos', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    await act(controlIn(panelEl(probe), BORRAR_TODOS));
    expect(api.clearTastes).not.toHaveBeenCalled();
    expect(hasControl(panelEl(probe), CANCELAR), 'hay una forma de cancelar').toBe(true);
    await act(controlIn(panelEl(probe), CANCELAR));
    expect(api.clearTastes).not.toHaveBeenCalled();
    expect(rowCount(probe)).toBe(TWO);
  });

  test('Borrar todos → confirmar → clearTastes() una vez; el panel queda vacío con la oferta «Ayúdame a elegir»', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    const first = controlIn(panelEl(probe), BORRAR_TODOS);
    await act(first);
    const options = controlsIn(panelEl(probe), BORRAR);
    const confirm = options.find((c) => c.textContent !== first.textContent) ?? options[NONE];
    await act(confirm);
    expect(api.clearTastes).toHaveBeenCalledTimes(ONE);
    expect(rowCount(probe)).toBe(NONE);
    expect(hasControl(panelEl(probe), AYUDAME)).toBe(true);
  });

  test('doble clic en Confirmar con la primera petición en curso → una sola llamada', async () => {
    await start([tastesOf.inferredStyle()]);
    let release: () => void = () => undefined;
    const original = vi.mocked(api.confirmTaste).getMockImplementation()!;
    vi.mocked(api.confirmTaste).mockImplementationOnce(
      () => new Promise((resolve) => (release = () => resolve(original('style', 'elegant')))),
    );
    const confirm = controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR);
    await act(confirm);
    await act(confirm);
    expect(api.confirmTaste).toHaveBeenCalledTimes(ONE);
    release();
    await settle();
    expect(textOf(rowOf(probe, STYLE_LABEL))).toMatch(CONFIRMADO);
  });
});

describe('CA-ASSISTANT-40 · exportar y vacío', () => {
  test('Exportar es un enlace nativo a EXPORT_URL (/bff/assistant/taste/export) y no hace ninguna llamada del cliente', async () => {
    await start([tastesOf.inferredStyle()]);
    const link = controlIn(panelEl(probe), EXPORTAR);
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe(api.EXPORT_URL);
    expect(api.EXPORT_URL).toBe(EXPORT_URL);
    await act(link);
    expectNoCalls(api.confirmTaste, api.removeTaste, api.clearTastes);
  });

  test('sin gustos: no hay filas ni «Quitar»; ofrece «Ayúdame a elegir»', async () => {
    await start([]);
    expect(rowCount(probe)).toBe(NONE);
    expect(hasControl(panelEl(probe), AYUDAME)).toBe(true);
    expect(panelText(probe).length).toBeGreaterThan(NONE);
  });

  test('«Ayúdame a elegir» del panel vacío lleva al flujo de elegir (menú de opciones o mensaje), sin romper el widget', async () => {
    await start([]);
    await act(controlIn(panelEl(probe), AYUDAME));
    const sentChoose = vi.mocked(api.sendMessage).mock.calls.length > NONE;
    expect(sentChoose || CHOOSE_MENU.test(widgetText())).toBe(true);
    expect(isOpen()).toBe(true);
  });
});

describe('CA-ASSISTANT-40 · tras cada acción se actualizan taste_count y los chips', () => {
  test('Confirmar, Quitar y Borrar todos vuelven a pedir el estado (GET /state) y taste_count refleja el servidor', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax(), tastesOf.diameterMin()]);
    expect(await stateCount()).toBe(THREE);
    const base = calls(api).getState;
    await act(controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR));
    expect(calls(api).getState).toBeGreaterThan(base);
    const afterConfirm = calls(api).getState;
    await act(controlIn(rowOf(probe, DIAMETER_MIN_LABEL), QUITAR));
    expect(calls(api).getState).toBeGreaterThan(afterConfirm);
    expect(await stateCount()).toBe(TWO);
    const afterRemove = calls(api).getState;
    await act(controlIn(panelEl(probe), BORRAR_TODOS));
    const options = controlsIn(panelEl(probe), BORRAR);
    await act(options[options.length - ONE]);
    expect(calls(api).getState).toBeGreaterThan(afterRemove);
    expect(await stateCount()).toBe(NONE);
  });

  test('una acción que falla (422) no pide el estado ni cambia nada', async () => {
    await start([tastesOf.inferredStyle()]);
    vi.mocked(api.confirmTaste).mockRejectedValueOnce(new ApiError(UNPROCESSABLE, 'validation_error', 'El valor no es válido.'));
    const base = calls(api).getState;
    await act(controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR));
    expect(calls(api).getState).toBe(base);
    expect(textOf(rowOf(probe, STYLE_LABEL))).toMatch(INFERIDO);
  });

  test('el chip del chat de un gusto quitado desaparece al volver al chat', async () => {
    arrangeTastes(api, [tastesOf.inferredStyle()]);
    await mount();
    await openWidget();
    await send('Busco algo elegante');
    expect(widgetText()).toMatch(CHIP_STYLE);
    await press(EDIT_TASTES);
    await act(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    await press(VOLVER);
    expect(widgetText()).not.toMatch(CHIP_STYLE);
  });
});

describe('CA-ASSISTANT-40 · errores del servidor: el panel no se rompe', () => {
  test('un 422 al confirmar se muestra en una región viva; las filas siguen y un reintento funciona', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    vi.mocked(api.confirmTaste).mockRejectedValueOnce(new ApiError(UNPROCESSABLE, 'validation_error', 'El valor del gusto no es válido.'));
    await act(controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR));
    expect(liveText(probe).length, 'mensaje en role=alert/status o aria-live').toBeGreaterThan(NONE);
    expect(rowCount(probe)).toBe(TWO);
    expect(isOpen()).toBe(true);
    await act(controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR));
    expect(textOf(rowOf(probe, STYLE_LABEL))).toMatch(CONFIRMADO);
  });

  test('un mensaje de error con HTML se muestra como texto (R11)', async () => {
    await start([tastesOf.inferredStyle()]);
    vi.mocked(api.confirmTaste).mockRejectedValueOnce(new ApiError(UNPROCESSABLE, 'validation_error', HOSTILE));
    await act(controlIn(rowOf(probe, STYLE_LABEL), CONFIRMAR));
    expect(panelEl(probe).querySelectorAll('img, script, [onerror]').length).toBe(NONE);
    expectNoInjected();
  });

  test('un fallo de red al quitar deja la fila y avisa; el widget sigue abierto', async () => {
    await start([tastesOf.inferredStyle()]);
    vi.mocked(api.removeTaste).mockRejectedValueOnce(new ApiError(0, 'network', 'No se pudo conectar con el servidor.'));
    await act(controlIn(rowOf(probe, STYLE_LABEL), QUITAR));
    expect(rowCount(probe)).toBe(ONE);
    expect(liveText(probe).length).toBeGreaterThan(NONE);
    expect(isOpen()).toBe(true);
  });

  test('si GET /taste falla, el panel lo dice y se puede volver al chat', async () => {
    arrangeTastes(api, []);
    vi.mocked(api.listTastes).mockRejectedValue(new ApiError(0, 'network', 'No se pudo conectar con el servidor.'));
    await mount();
    await openWidget();
    await openPanel(probe);
    expect(panelText(probe).length).toBeGreaterThan(NONE);
    expect(rowCount(probe)).toBe(NONE);
    await press(VOLVER);
    expect(control(VOLVER)).toBeUndefined();
    expect(isOpen()).toBe(true);
  });
});

function expectNoCalls(...fns: unknown[]): void {
  fns.forEach((f) => expect(f).not.toHaveBeenCalled());
}

