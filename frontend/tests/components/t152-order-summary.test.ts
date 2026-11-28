import { describe, expect, test } from 'vitest';
import OrderSummary from '../../src/components/cart/OrderSummary.astro';
import { formatMoney, type Money } from '../../src/lib/format';
import { text, ui } from '../helpers/ui';

// T-152 · OrderSummary (STATUS ui §11.7): título (una sola h2/h3), filas etiqueta/valor, total, nota y los slots `cta` y `foot`.
// Los importes llegan hechos del servidor: se pintan con `formatMoney` y NO se suman ni se calculan aquí (RN-09, CP-6).
const NONE = 0;
const ONE = 1;
const money = (amount: number): Money => ({ amount, currency: 'PEN' });
const SUBTOTAL = money(1_250_000);
const SHIPPING = money(0);
const TOTAL = money(1_250_000);
const FRACTION = money(1_062_550);
const DISCOUNT = money(-5000);
// Un total que NO es la suma de las filas: si la página calculara algo, saldría 2.500.000 y no este valor.
const SERVER_TOTAL = money(9_876_500);
const ROW_A = money(1_000_000);
const ROW_B = money(1_500_000);
const SUM_OF_ROWS = money(ROW_A.amount + ROW_B.amount);
const ROWS = [
  { label: 'Subtotal', value: SUBTOTAL },
  { label: 'Envío', value: 'Gratuito' },
  { label: 'IGV', value: 'Incluido' },
];
const CTA = '<a class="qa-cta" href="/checkout">Ir al pago</a>';
const FOOT = '<p class="qa-foot">Pago 100 % seguro y protegido</p>';
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

const render = async (props: Record<string, unknown> = {}, slots: Record<string, string> = {}) => {
  const body = await ui(OrderSummary, { rows: ROWS, total: TOTAL, ...props }, slots);
  const headings = [...body.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  return { body, headings, content: norm(text(body)) };
};

describe('título', () => {
  test('por defecto «Resumen del pedido» en una sola h2', async () => {
    const { headings } = await render();
    expect(headings).toHaveLength(ONE);
    expect(headings[NONE].tagName).toBe('H2');
    expect(text(headings[NONE])).toBe('Resumen del pedido');
  });

  test('`headingLevel: 3` → una sola h3 (y ninguna h2)', async () => {
    const { headings, body } = await render({ headingLevel: 3 });
    expect(headings).toHaveLength(ONE);
    expect(headings[NONE].tagName).toBe('H3');
    expect(body.querySelector('h2')).toBeNull();
  });

  test('`title` propio sustituye al de por defecto', async () => {
    const { headings, content } = await render({ title: 'Tu pedido' });
    expect(text(headings[NONE])).toBe('Tu pedido');
    expect(content).not.toContain('Resumen del pedido');
  });

  test('con 3 filas y total sigue habiendo un solo encabezado (las filas no son encabezados)', async () => {
    expect((await render()).headings).toHaveLength(ONE);
  });

  test('si la raíz usa aria-labelledby, apunta a un elemento que existe y es el título', async () => {
    const { body, headings } = await render();
    const labelled = body.querySelector('[aria-labelledby]');
    if (labelled) {
      const target = body.querySelector(`[id="${labelled.getAttribute('aria-labelledby')}"]`);
      expect(target).not.toBeNull();
      expect(text(target)).toBe(text(headings[NONE]));
    }
  });
});

describe('filas, importes y total', () => {
  test('cada fila muestra su etiqueta y su valor de texto tal cual, en orden', async () => {
    const { content } = await render();
    const positions = ['Subtotal', formatMoney(SUBTOTAL), 'Envío', 'Gratuito', 'IGV', 'Incluido'].map((t) => content.indexOf(norm(t)));
    expect(positions.every((p) => p >= NONE)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  test('un valor Money se pinta con formatMoney (entero sin decimales, con céntimos con dos)', async () => {
    const { content } = await render({ rows: [{ label: 'A', value: SUBTOTAL }, { label: 'B', value: FRACTION }, { label: 'C', value: SHIPPING }] });
    [SUBTOTAL, FRACTION, SHIPPING].forEach((m) => expect(content).toContain(norm(formatMoney(m))));
    expect(norm(formatMoney(FRACTION))).toContain('10,625.50');
  });

  test('un importe negativo (descuento) también sale de formatMoney', async () => {
    const { content } = await render({ rows: [{ label: 'Descuento', value: DISCOUNT }] });
    expect(content).toContain(norm(formatMoney(DISCOUNT)));
  });

  test('un valor de texto con cifras NO se reinterpreta como dinero', async () => {
    const { content } = await render({ rows: [{ label: 'Envío', value: '1250' }] });
    expect(content).toContain('1250');
    expect(content).not.toContain(norm(formatMoney(money(1250))));
  });

  test('el total se pinta con formatMoney bajo la etiqueta «Total» por defecto', async () => {
    const { content } = await render({ total: TOTAL });
    expect(content).toContain('Total');
    expect(content).toContain(norm(formatMoney(TOTAL)));
  });

  test('`totalLabel` propio sustituye a «Total»', async () => {
    const { content } = await render({ totalLabel: 'Total pagado' });
    expect(content).toContain('Total pagado');
  });

  test('el total es el del servidor: no se suma nada (filas 10.000 + 15.000 y total 98.765 → solo 98.765)', async () => {
    const { content } = await render({ rows: [{ label: 'A', value: ROW_A }, { label: 'B', value: ROW_B }], total: SERVER_TOTAL });
    expect(content).toContain(norm(formatMoney(SERVER_TOTAL)));
    expect(content).not.toContain(norm(formatMoney(SUM_OF_ROWS)));
  });

  test('un total de cero se pinta como importe (no queda vacío)', async () => {
    const { content } = await render({ total: money(NONE) });
    expect(content).toContain(norm(formatMoney(money(NONE))));
  });

  test('sin filas muestra solo el total y no lanza', async () => {
    const { content } = await render({ rows: [] });
    expect(content).toContain(norm(formatMoney(TOTAL)));
  });

  test('el total viene después de todas las filas', async () => {
    const { content } = await render({ totalLabel: 'Total a pagar' });
    expect(content.indexOf('Incluido')).toBeLessThan(content.indexOf('Total a pagar'));
  });
});

describe('nota y slots', () => {
  test('la nota se pinta si se da', async () => {
    expect((await render({ note: 'Precios con IGV incluido.' })).content).toContain('Precios con IGV incluido.');
  });

  test('el slot `cta` va al final: después del total', async () => {
    const { content, body } = await render({ totalLabel: 'Total a pagar' }, { cta: CTA });
    expect(body.querySelector('a.qa-cta')?.getAttribute('href')).toBe('/checkout');
    expect(content.indexOf('Total a pagar')).toBeLessThan(content.indexOf('Ir al pago'));
    expect(content.indexOf(norm(formatMoney(TOTAL)))).toBeLessThan(content.indexOf('Ir al pago'));
  });

  test('el slot `foot` va después de `cta`', async () => {
    const { content } = await render({}, { cta: CTA, foot: FOOT });
    expect(content.indexOf('Ir al pago')).toBeLessThan(content.indexOf('Pago 100 % seguro y protegido'));
  });

  test('solo `foot` (sin cta) también se pinta', async () => {
    const { body } = await render({}, { foot: FOOT });
    expect(body.querySelector('.qa-foot')).not.toBeNull();
  });

  test('sin slots no aparece contenido de slots ni lanza', async () => {
    const { body } = await render();
    expect(body.querySelector('a.qa-cta')).toBeNull();
    expect(body.querySelector('.qa-foot')).toBeNull();
  });
});

describe('seguridad: texto del servidor como texto (RT-5)', () => {
  const HOSTILE = '<img src=x onerror=alert(1)>';

  test('título, etiquetas, valores y nota con HTML se escapan', async () => {
    const { body, content } = await render({
      title: HOSTILE,
      rows: [{ label: HOSTILE, value: HOSTILE }],
      totalLabel: HOSTILE,
      note: HOSTILE,
    });
    expect(body.querySelector('img')).toBeNull();
    expect(content).toContain(HOSTILE);
  });

  test('el componente no emite scripts', async () => {
    expect((await render()).body.querySelector('script')).toBeNull();
  });
});

describe('texto largo', () => {
  test('una etiqueta de 120 caracteres sin espacios se pinta completa (el desbordamiento se controla con CSS: ver la prueba de estilos)', async () => {
    const long = 'W'.repeat(120);
    const { content } = await render({ rows: [{ label: long, value: 'x' }] });
    expect(content).toContain(long);
  });
});
