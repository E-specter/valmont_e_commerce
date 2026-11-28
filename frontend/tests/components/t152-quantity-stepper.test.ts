import { describe, expect, test } from 'vitest';
import QuantityStepper from '../../src/components/ui/QuantityStepper.astro';
import { text, ui } from '../helpers/ui';

// T-152 · QuantityStepper (STATUS ui §11.7): `<div role="group" aria-label={label}>` con dos botones de envío
// (`name="quantity"`, `value` = cantidad ∓ 1) y `<output>`; SIN `<form>` propio; funciona sin JavaScript;
// «Disminuir» deshabilitado con quantity <= min y «Aumentar» con quantity >= max.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const FIVE = 5;
const LONG = 120;
const LABEL = 'Cantidad de Cronógrafo Aurum';

const render = async (props: Record<string, unknown>) => {
  const body = await ui(QuantityStepper, { quantity: THREE, max: FIVE, label: LABEL, ...props });
  const group = body.querySelector('[role="group"]');
  const buttons = [...body.querySelectorAll('button')] as HTMLButtonElement[];
  const name = (b: Element): string => b.getAttribute('aria-label') ?? text(b);
  const down = buttons.find((b) => name(b) === 'Disminuir cantidad');
  const up = buttons.find((b) => name(b) === 'Aumentar cantidad');
  return { body, group, buttons, down, up, output: body.querySelector('output') };
};

describe('estructura y ARIA', () => {
  test('grupo con la etiqueta recibida («Cantidad de {nombre}»)', async () => {
    const { group } = await render({});
    expect(group).not.toBeNull();
    expect(group?.tagName).toBe('DIV');
    expect(group?.getAttribute('aria-label')).toBe(LABEL);
  });

  test('dos botones, «Disminuir cantidad» antes que «Aumentar cantidad», y un <output> con la cantidad', async () => {
    const { buttons, down, up, output } = await render({ quantity: FOUR });
    expect(buttons).toHaveLength(TWO);
    expect(buttons[NONE]).toBe(down);
    expect(buttons[ONE]).toBe(up);
    expect(output?.tagName).toBe('OUTPUT');
    expect(text(output)).toBe('4');
  });

  test('NO tiene <form> propio (lo pone quien lo usa)', async () => {
    const { body } = await render({});
    expect(body.querySelector('form')).toBeNull();
  });

  test('los dos botones son de envío con name="quantity"', async () => {
    const { down, up } = await render({});
    [down, up].forEach((b) => {
      expect(b?.getAttribute('type')).toBe('submit');
      expect(b?.getAttribute('name')).toBe('quantity');
    });
  });

  test('el valor que envía cada botón es la cantidad menos uno y más uno', async () => {
    const { down, up } = await render({ quantity: THREE });
    expect(down?.getAttribute('value')).toBe('2');
    expect(up?.getAttribute('value')).toBe('4');
  });

  test('los iconos de los botones son decorativos (aria-hidden): el nombre accesible es el texto o el aria-label', async () => {
    const { buttons } = await render({});
    buttons.forEach((b) => {
      b.querySelectorAll('svg').forEach((svg) => expect(svg.getAttribute('aria-hidden')).toBe('true'));
      expect((b.getAttribute('aria-label') ?? text(b)).length).toBeGreaterThan(NONE);
    });
  });

  test('los botones muestran los iconos minus y plus', async () => {
    const { down, up } = await render({});
    expect(down?.querySelector('svg[data-icon="minus"]')).not.toBeNull();
    expect(up?.querySelector('svg[data-icon="plus"]')).not.toBeNull();
  });
});

describe('funciona sin JavaScript', () => {
  test('ni <script> ni manejadores en línea ni botones de tipo "button": todo se resuelve con el envío nativo del formulario', async () => {
    const { body, buttons } = await render({});
    expect(body.querySelector('script')).toBeNull();
    expect(body.innerHTML.toLowerCase()).not.toContain(' onclick');
    buttons.forEach((b) => expect(b.getAttribute('type')).not.toBe('button'));
  });

  test('ningún atributo de los botones depende de una isla (sin data-* de comportamiento)', async () => {
    const { buttons } = await render({});
    buttons.forEach((b) => {
      const dataAttrs = [...b.attributes].map((a) => a.name).filter((n) => n.startsWith('data-') && !n.startsWith('data-astro-cid'));
      expect(dataAttrs.filter((n) => /island|client|hydrate|action|command/i.test(n))).toEqual([]);
    });
  });
});

describe('límites: mínimo y máximo', () => {
  test('quantity = 1 (min por defecto) → «Disminuir» deshabilitado y «Aumentar» activo', async () => {
    const { down, up } = await render({ quantity: ONE, max: FIVE });
    expect(down?.disabled).toBe(true);
    expect(up?.disabled).toBe(false);
  });

  test('quantity = max → «Aumentar» deshabilitado y «Disminuir» activo', async () => {
    const { down, up } = await render({ quantity: FIVE, max: FIVE });
    expect(up?.disabled).toBe(true);
    expect(down?.disabled).toBe(false);
  });

  test('max = 0 → ambos deshabilitados (con la cantidad mínima)', async () => {
    const { down, up } = await render({ quantity: ONE, max: NONE });
    expect(down?.disabled).toBe(true);
    expect(up?.disabled).toBe(true);
  });

  test('max = 0 y quantity = 0 → ambos deshabilitados', async () => {
    const { down, up } = await render({ quantity: NONE, max: NONE });
    expect(down?.disabled).toBe(true);
    expect(up?.disabled).toBe(true);
  });

  test('quantity = 1 y max = 1 → ambos deshabilitados (un solo reloj posible)', async () => {
    const { down, up } = await render({ quantity: ONE, max: ONE });
    expect(down?.disabled).toBe(true);
    expect(up?.disabled).toBe(true);
  });

  test('en el centro del rango ambos están activos', async () => {
    const { down, up } = await render({ quantity: THREE, max: FIVE });
    expect(down?.disabled).toBe(false);
    expect(up?.disabled).toBe(false);
  });

  test('quantity > max (el tope bajó): «Aumentar» deshabilitado, «Disminuir» activo y la salida muestra la cantidad real', async () => {
    const { down, up, output } = await render({ quantity: FIVE, max: THREE });
    expect(up?.disabled).toBe(true);
    expect(down?.disabled).toBe(false);
    expect(text(output)).toBe('5');
  });

  test('`min` propio: quantity = min deshabilita «Disminuir»; quantity = min + 1 lo activa y su valor es min', async () => {
    const atMin = await render({ quantity: TWO, min: TWO, max: FIVE });
    expect(atMin.down?.disabled).toBe(true);
    const above = await render({ quantity: THREE, min: TWO, max: FIVE });
    expect(above.down?.disabled).toBe(false);
    expect(above.down?.getAttribute('value')).toBe('2');
  });

  test('quantity por debajo de min también deshabilita «Disminuir» (nunca enviaría un valor menor que el mínimo)', async () => {
    const { down } = await render({ quantity: NONE, min: ONE, max: FIVE });
    expect(down?.disabled).toBe(true);
  });

  test('un botón deshabilitado usa el atributo `disabled` (no solo una clase), así no envía nada sin JavaScript', async () => {
    const { down } = await render({ quantity: ONE, max: FIVE });
    expect(down?.hasAttribute('disabled')).toBe(true);
  });

  test('el último valor posible hacia arriba y hacia abajo se envía tal cual (cantidad 2 → 1 y 3; cantidad 4 de 5 → 5)', async () => {
    const two = await render({ quantity: TWO, max: FIVE });
    expect([two.down?.getAttribute('value'), two.up?.getAttribute('value')]).toEqual(['1', '3']);
    const four = await render({ quantity: FOUR, max: FIVE });
    expect(four.up?.getAttribute('value')).toBe('5');
    expect(four.up?.disabled).toBe(false);
  });
});

describe('texto del servidor', () => {
  test('una etiqueta con comillas y etiquetas no rompe el atributo ni inyecta nodos (RT-5)', async () => {
    const label = 'Cantidad de "><img src=x onerror=alert(1)>';
    const { body, group } = await render({ label });
    expect(body.querySelector('img')).toBeNull();
    expect(group?.getAttribute('aria-label')).toBe(label);
  });

  test('un nombre de 120 caracteres sin espacios se acepta en la etiqueta sin alterarla', async () => {
    const label = `Cantidad de ${'W'.repeat(LONG)}`;
    expect((await render({ label })).group?.getAttribute('aria-label')).toBe(label);
  });
});
