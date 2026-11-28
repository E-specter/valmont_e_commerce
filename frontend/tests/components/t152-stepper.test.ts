import { describe, expect, test } from 'vitest';
import Stepper from '../../src/components/ui/Stepper.astro';
import { CHECKOUT_STEPS } from '../../src/lib/purchase/messages';
import { root, text, ui } from '../helpers/ui';

// T-152 · Stepper (STATUS ui §11.7): `<ol>`, un `li` por paso, el estado nunca solo con color (completado con `check`,
// actual con `aria-current="step"`, pendiente sin ninguno de los dos). `current` es 1-based y se acota.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const HUNDRED = 100;
const STEPS = [...CHECKOUT_STEPS];
const DEFAULT_LABEL = 'Progreso de la compra';

const render = async (props: Record<string, unknown>) => {
  const body = await ui(Stepper, { steps: STEPS, ...props });
  const ol = body.querySelector('ol');
  const items = [...(ol?.querySelectorAll(':scope > li') ?? [])];
  const current = [...body.querySelectorAll('[aria-current="step"]')];
  /** Estado de cada paso, deducido solo de señales que no son color: icono `check` y aria-current. */
  const states = items.map((li) => {
    if (li.matches('[aria-current="step"]') || li.querySelector('[aria-current="step"]')) return 'current';
    return li.querySelector('svg[data-icon="check"]') ? 'done' : 'pending';
  });
  return { body, ol, items, current, states };
};

describe('estructura y ARIA', () => {
  test('es una lista ordenada <ol> con un <li> por paso y el texto de cada paso, en orden', async () => {
    const { ol, items } = await render({ current: ONE });
    expect(ol).not.toBeNull();
    expect(items).toHaveLength(STEPS.length);
    items.forEach((li, i) => expect(text(li)).toContain(STEPS[i]));
  });

  test('etiqueta accesible por defecto: «Progreso de la compra»', async () => {
    const { ol } = await render({ current: ONE });
    expect(ol?.getAttribute('aria-label') ?? ol?.closest('[aria-label]')?.getAttribute('aria-label')).toBe(DEFAULT_LABEL);
  });

  test('`label` propio sustituye a la etiqueta por defecto', async () => {
    const { body } = await render({ current: ONE, label: 'Pasos del pedido' });
    expect(body.querySelector('[aria-label="Pasos del pedido"]')).not.toBeNull();
    expect(body.querySelector(`[aria-label="${DEFAULT_LABEL}"]`)).toBeNull();
  });

  test('exactamente un paso es el actual (aria-current="step")', async () => {
    const { current } = await render({ current: TWO });
    expect(current).toHaveLength(ONE);
  });

  test('el icono de «completado» es decorativo (aria-hidden), no un nombre accesible repetido', async () => {
    const { body } = await render({ current: THREE });
    const icons = [...body.querySelectorAll('svg[data-icon="check"]')];
    expect(icons.length).toBeGreaterThan(NONE);
    icons.forEach((svg) => expect(svg.getAttribute('aria-hidden')).toBe('true'));
  });

  test('no emite scripts ni manejadores en línea (no depende de JavaScript)', async () => {
    const { body } = await render({ current: TWO });
    expect(body.querySelector('script')).toBeNull();
    expect(body.innerHTML).not.toMatch(/\son[a-z]+=/i);
  });
});

describe('estados: completado, actual y pendiente (nunca solo color)', () => {
  test.each([
    [ONE, ['current', 'pending', 'pending']],
    [TWO, ['done', 'current', 'pending']],
    [THREE, ['done', 'done', 'current']],
  ])('current=%i → %j', async (current, expected) => {
    expect((await render({ current })).states).toEqual(expected);
  });

  test('un paso completado lleva check y los pendientes no', async () => {
    const { items } = await render({ current: TWO });
    expect(items[NONE].querySelector('svg[data-icon="check"]')).not.toBeNull();
    expect(items[TWO].querySelector('svg[data-icon="check"]')).toBeNull();
    expect(items[ONE].querySelector('svg[data-icon="check"]')).toBeNull();
  });

  test('el paso actual y el pendiente se distinguen por algo más que el texto (atributo, marca o clase)', async () => {
    const { items } = await render({ current: ONE });
    const outer = (li: Element): string => li.outerHTML.replace(/>[^<]*</g, '><');
    expect(outer(items[NONE])).not.toBe(outer(items[ONE]));
  });
});

describe('`current` se acota (1-based)', () => {
  test.each([
    ['0 → primer paso', NONE, ['current', 'pending', 'pending']],
    ['negativo → primer paso', -HUNDRED, ['current', 'pending', 'pending']],
    ['mayor que el total → último paso', HUNDRED, ['done', 'done', 'current']],
    ['justo uno más que el total → último paso', STEPS.length + ONE, ['done', 'done', 'current']],
  ])('%s', async (_n, current, expected) => {
    const { states, current: marked } = await render({ current });
    expect(states).toEqual(expected);
    expect(marked).toHaveLength(ONE);
  });
});

describe('bordes', () => {
  test('un solo paso: es el actual', async () => {
    const { states, items } = await render({ steps: ['Único'], current: ONE });
    expect(items).toHaveLength(ONE);
    expect(states).toEqual(['current']);
  });

  test('cuatro pasos (otro flujo): el tercero actual deja dos completados y uno pendiente', async () => {
    const { states } = await render({ steps: ['A', 'B', 'C', 'D'], current: THREE });
    expect(states).toEqual(['done', 'done', 'current', 'pending']);
  });

  test('sin pasos no lanza y no marca ningún paso como actual', async () => {
    const { current, items } = await render({ steps: [], current: ONE });
    expect(items).toHaveLength(NONE);
    expect(current).toHaveLength(NONE);
  });

  test('el contenedor raíz existe (nada de fragmentos huérfanos)', async () => {
    const { body } = await render({ current: ONE });
    expect(root(body)).toBeTruthy();
  });
});

describe('seguridad: el texto de los pasos y de la etiqueta se escapa', () => {
  const HOSTILE = '<img src=x onerror=alert(1)>';

  test('un paso con HTML se pinta como texto, sin crear elementos', async () => {
    const { body, items } = await render({ steps: [HOSTILE, 'B'], current: ONE });
    expect(body.querySelector('img')).toBeNull();
    expect(text(items[NONE])).toContain(HOSTILE);
  });

  test('una etiqueta con comillas y etiquetas no rompe el atributo ni inyecta nodos', async () => {
    const { body } = await render({ current: ONE, label: '"><script>alert(1)</script>' });
    expect(body.querySelector('script')).toBeNull();
    expect(body.querySelector('[aria-label=\'"><script>alert(1)</script>\']')).not.toBeNull();
  });
});
