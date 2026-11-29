import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { ApiError } from '../../src/lib/api/http';
import { formatMoney } from '../../src/lib/format';
import { cleanup, mount, openWidget } from '../helpers/t189';
import {
  BUDGET_MAX_LABEL, CANCELAR, CONFIRMADO, DIAMETER_MIN_LABEL, GUARDAR, MAX_BUDGET_CENTS, STYLES, STYLE_LABEL, THOUSANDS, USAGES, USAGE_LABEL,
  act, arrangeTastes, choicesOf, controlIn, edit, fieldsOf, freeField, hasControl, loadTastes, openPanel, panelEl, pick, rowOf, save, showsInvalid, spyPanel, squash,
  tastesOf, textOf, typeIn, type Probe, type Taste,
} from '../helpers/t198';

// T-198 · CA-ASSISTANT-40 · «Cambiar»: editor por clave con solo los valores permitidos (SPEC §4 R6). La validación del cliente es solo una ayuda: el servidor decide (§7.2/§7.4).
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
const CENTS_PER_SOL = 100;
const SOLES = 15_000;
const MAX_SOLES = 21_474_836; // 21.474.836 soles = 2.147.483.600 céntimos ≤ MAX_BUDGET_CENTS
const OVER_SOLES = 21_474_837; // = 2.147.483.700 céntimos > MAX_BUDGET_CENTS
const UNPROCESSABLE = 422;
const BUDGET_PREFILL_SOLES = 20_000;
const DIAMETER_MIN = 20;
const DIAMETER_MAX = 60;
const DIAMETER_PREFILL = 40;
const HOSTILE = '<img src=x onerror="window.__xss=1">';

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
const selected = (): string => {
  const f = fieldsOf(probe);
  const select = f.find((x): x is HTMLSelectElement => x instanceof HTMLSelectElement);
  return select ? select.value : (f.find((x): x is HTMLInputElement => x instanceof HTMLInputElement && x.type === 'radio' && x.checked)?.value ?? '');
};
const sortedChoices = (): string[] => [...choicesOf(probe)].sort();
const confirmCalls = () => vi.mocked(api.confirmTaste).mock.calls;

describe('CA-ASSISTANT-40 · editor de estilo y uso (vocabulario cerrado)', () => {
  test('estilo: ofrece exactamente classic, elegant, sporty, minimalist, modern y vintage, con el actual elegido', async () => {
    await start([tastesOf.inferredStyle()]);
    await edit(probe, STYLE_LABEL);
    expect(sortedChoices()).toEqual([...STYLES].sort());
    expect(selected()).toBe('elegant');
  });

  test('estilo: elegir «modern» y Guardar → confirmTaste("style", "modern"); la fila queda confirmada y sin editor', async () => {
    await start([tastesOf.inferredStyle()]);
    await edit(probe, STYLE_LABEL);
    pick(probe, 'modern');
    await save(probe);
    expect(confirmCalls()).toEqual([['style', 'modern']]);
    expect(textOf(rowOf(probe, STYLE_LABEL)).toLowerCase()).toContain('moderno');
    expect(textOf(rowOf(probe, STYLE_LABEL))).toMatch(CONFIRMADO);
    expect(hasControl(panelEl(probe), GUARDAR), 'el editor se cerró').toBe(false);
  });

  test('estilo: no hay campo libre (no se puede escribir un valor fuera del vocabulario) y lo elegido siempre es del vocabulario', async () => {
    await start([tastesOf.inferredStyle()]);
    await edit(probe, STYLE_LABEL);
    expect(() => freeField(probe), 'sin campo de texto ni de número').toThrow();
    expect(STYLES).toContain(selected());
  });

  test('uso: ofrece exactamente daily, formal, sport, gift y collection; elegir «gift» → confirmTaste("usage", "gift")', async () => {
    await start([tastesOf.inferredUsage()]);
    await edit(probe, USAGE_LABEL);
    expect(sortedChoices()).toEqual([...USAGES].sort());
    pick(probe, 'gift');
    await save(probe);
    expect(confirmCalls()).toEqual([['usage', 'gift']]);
  });

  test('Cancelar cierra el editor sin llamar a confirmTaste y deja el gusto como estaba', async () => {
    await start([tastesOf.inferredStyle()]);
    await edit(probe, STYLE_LABEL);
    pick(probe, 'vintage');
    await act(controlIn(panelEl(probe), CANCELAR));
    expect(api.confirmTaste).not.toHaveBeenCalled();
    expect(hasControl(panelEl(probe), GUARDAR)).toBe(false);
    expect(textOf(rowOf(probe, STYLE_LABEL)).toLowerCase()).toContain('elegante');
  });
});

describe('CA-ASSISTANT-40 · editor de presupuesto (soles → céntimos, tope MAX_BUDGET_CENTS)', () => {
  test('muestra el valor actual en soles (2.000.000 céntimos → 20000), no en céntimos', async () => {
    await start([tastesOf.budgetMax()]);
    await edit(probe, BUDGET_MAX_LABEL);
    expect(Number(freeField(probe).value.replace(THOUSANDS, ''))).toBe(BUDGET_PREFILL_SOLES);
  });

  test('15000 soles → confirmTaste("budget_max", 1500000) con un entero (céntimos)', async () => {
    await start([tastesOf.budgetMax()]);
    await edit(probe, BUDGET_MAX_LABEL);
    typeIn(probe, String(SOLES));
    await save(probe);
    expect(confirmCalls()).toEqual([['budget_max', SOLES * CENTS_PER_SOL]]);
    expect(textOf(rowOf(probe, BUDGET_MAX_LABEL))).toContain(squash(formatMoney({ amount: SOLES * CENTS_PER_SOL, currency: 'PEN' })));
  });

  test('el tope: el mayor importe entero en soles que cabe se envía; un sol más se rechaza sin llamar al servidor', async () => {
    expect(MAX_SOLES * CENTS_PER_SOL).toBeLessThanOrEqual(MAX_BUDGET_CENTS);
    expect(OVER_SOLES * CENTS_PER_SOL).toBeGreaterThan(MAX_BUDGET_CENTS);
    await start([tastesOf.budgetMax()]);
    await edit(probe, BUDGET_MAX_LABEL);
    typeIn(probe, String(OVER_SOLES));
    await save(probe);
    expect(api.confirmTaste).not.toHaveBeenCalled();
    expect(showsInvalid(probe), 'se explica el rechazo').toBe(true);
    expect(hasControl(panelEl(probe), GUARDAR), 'el editor sigue abierto').toBe(true);
    typeIn(probe, String(MAX_SOLES));
    await save(probe);
    expect(confirmCalls()).toEqual([['budget_max', MAX_SOLES * CENTS_PER_SOL]]);
  });

  test.each(['-5', 'abc', '', '   ', HOSTILE])('el importe «%s» no es válido: no se envía y se explica', async (typed) => {
    await start([tastesOf.budgetMax()]);
    await edit(probe, BUDGET_MAX_LABEL);
    typeIn(probe, typed);
    await save(probe);
    expect(api.confirmTaste).not.toHaveBeenCalled();
    expect(showsInvalid(probe)).toBe(true);
  });
});

describe('CA-ASSISTANT-40 · editor de diámetro (enteros 20…60)', () => {
  test('muestra el valor actual (40) y los extremos 20 y 60 se aceptan como enteros', async () => {
    await start([tastesOf.diameterMin()]);
    await edit(probe, DIAMETER_MIN_LABEL);
    expect(Number(freeField(probe).value)).toBe(DIAMETER_PREFILL);
    typeIn(probe, String(DIAMETER_MIN));
    await save(probe);
    expect(confirmCalls()).toEqual([['case_diameter_mm_min', DIAMETER_MIN]]);
    await edit(probe, DIAMETER_MIN_LABEL);
    typeIn(probe, String(DIAMETER_MAX));
    await save(probe);
    expect(confirmCalls().at(-ONE)).toEqual(['case_diameter_mm_min', DIAMETER_MAX]);
  });

  test.each([String(DIAMETER_MIN - ONE), String(DIAMETER_MAX + ONE), '40.5', 'abc', '', HOSTILE])('el diámetro «%s» no es válido: no se envía y se explica', async (typed) => {
    await start([tastesOf.diameterMin()]);
    await edit(probe, DIAMETER_MIN_LABEL);
    typeIn(probe, typed);
    await save(probe);
    expect(api.confirmTaste).not.toHaveBeenCalled();
    expect(showsInvalid(probe)).toBe(true);
  });
});

describe('CA-ASSISTANT-40 · el servidor decide', () => {
  test('un 422 al guardar deja el editor abierto con lo escrito y un mensaje; corregir y guardar funciona', async () => {
    await start([tastesOf.budgetMax()]);
    await edit(probe, BUDGET_MAX_LABEL);
    vi.mocked(api.confirmTaste).mockRejectedValueOnce(new ApiError(UNPROCESSABLE, 'validation_error', 'El presupuesto no es válido.'));
    typeIn(probe, String(SOLES));
    await save(probe);
    expect(showsInvalid(probe)).toBe(true);
    expect(hasControl(panelEl(probe), GUARDAR), 'el editor sigue abierto').toBe(true);
    await save(probe);
    expect(confirmCalls().length).toBe(ONE + ONE);
    expect(hasControl(panelEl(probe), GUARDAR)).toBe(false);
  });

  test('el editor no deja campos ni opciones vacías cuando no hay nada abierto', async () => {
    await start([tastesOf.inferredStyle(), tastesOf.budgetMax()]);
    expect(fieldsOf(probe).length).toBe(NONE);
    expect(hasControl(panelEl(probe), GUARDAR)).toBe(false);
  });
});
