import { describe, expect, test } from 'vitest';
import DeliveryFields from '../../src/components/checkout/DeliveryFields.astro';
import { DELIVERY_FIELD_MESSAGE } from '../../src/lib/purchase/messages';
import { flat } from '../helpers/t146';
import { text, ui } from '../helpers/ui';

// T-082 · DeliveryFields Props `{ values; errors?; method }` (STATUS ui §11, T-082; H-11, H-21, H-31): RadioGroup «Método de entrega» con las dos opciones y el
// aviso del recojo; nombre y teléfono siempre; departamento, provincia, distrito, dirección y referencia (opcional) en un bloque de dirección que solo
// aplica al envío. Todo en español, con `Field`, sin tarjeta y sin más `name` que los del contrato.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const ALL_NAMES = ['delivery_method', 'recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference'];
const ADDRESS = ['department', 'province', 'district', 'address_line', 'reference'];
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
// Rótulos en francés y datos de París del diseño de Figma (H-21): ninguno debe llegar a la pantalla.
const FRENCH = ['Ville', 'Prénom', 'Adresse', 'Code postal', 'Pays', 'Téléphone', 'Retirer', 'Paris'];
const says = (shown: string, ...words: string[]): boolean => words.some((w) => shown.toLowerCase().includes(w));
const VALUES = { recipient_name: 'Ana Díaz', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 123', reference: 'Frente al parque' };

const render = async (props: Record<string, unknown> = {}) => {
  const body = await ui(DeliveryFields, { values: {}, method: 'shipping', ...props });
  const input = (name: string): HTMLInputElement => body.querySelector(`input[name="${name}"]`) as HTMLInputElement;
  const labelOf = (name: string): string => flat(text(body.querySelector(`label[for="${input(name).id}"]`)));
  const described = (name: string): string =>
    (input(name).getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => flat(text(body.querySelector(`[id="${id}"]`)))).join(' ');
  return { body, input, labelOf, described, content: flat(text(body)) };
};

describe('estructura', () => {
  test('los únicos controles con `name` son los 8 del contrato (nada de tarjeta, ids ni importes)', async () => {
    const { body } = await render({ values: VALUES });
    const names = [...body.querySelectorAll('[name]')].map((e) => e.getAttribute('name'));
    expect([...new Set(names)].sort()).toEqual([...ALL_NAMES].sort());
    expect(names.filter((n) => n === 'delivery_method')).toHaveLength(TWO);
  });

  test('no trae `<form>`, botones de envío ni campos de tarjeta (el formulario es de la página)', async () => {
    const { body } = await render({ values: VALUES });
    expect(body.querySelector('form')).toBeNull();
    expect(body.querySelector('button[type="submit"], input[type="submit"]')).toBeNull();
    expect(body.querySelector('[data-card], [name^="card"], [autocomplete^="cc-"]')).toBeNull();
  });

  test('método de entrega: grupo con leyenda y dos radios con sus textos y el aviso del recojo (H-31)', async () => {
    const { body, content } = await render();
    expect(content).toContain('Método de entrega');
    const radios = [...body.querySelectorAll<HTMLInputElement>('input[type="radio"][name="delivery_method"]')];
    expect(radios.map((r) => r.value)).toEqual(['shipping', 'pickup']);
    expect(content).toContain('Envío a domicilio — gratuito');
    expect(content).toContain('Recojo en tienda');
    expect(content).toContain('Verás la dirección de la boutique al confirmar');
    expect(body.querySelector('fieldset legend')).not.toBeNull();
  });

  test('cada campo tiene una etiqueta asociada por `for` e `id` único', async () => {
    const { body, input, labelOf } = await render({ values: VALUES });
    ALL_NAMES.filter((n) => n !== 'delivery_method').forEach((n) => {
      expect(input(n).id, n).not.toBe('');
      expect(body.querySelectorAll(`[id="${input(n).id}"]`), n).toHaveLength(ONE);
      expect(labelOf(n).length, n).toBeGreaterThan(NONE);
    });
  });

  test('textos en español (H-21): nombre, teléfono, departamento, provincia, distrito, dirección y referencia opcional', async () => {
    const { labelOf, content } = await render();
    expect(says(labelOf('recipient_name'), 'nombre')).toBe(true);
    expect(says(labelOf('phone'), 'teléfono', 'telefono')).toBe(true);
    expect(says(labelOf('department'), 'departamento')).toBe(true);
    expect(says(labelOf('province'), 'provincia')).toBe(true);
    expect(says(labelOf('district'), 'distrito')).toBe(true);
    expect(says(labelOf('address_line'), 'dirección', 'direccion')).toBe(true);
    expect(says(labelOf('reference'), 'referencia')).toBe(true);
    expect(says(labelOf('reference'), 'opcional')).toBe(true);
    FRENCH.forEach((w) => expect(content, w).not.toContain(w));
  });

  test('atributos de teclado y autocompletado: nombre `name`, teléfono `tel`', async () => {
    const { input } = await render();
    expect(input('recipient_name').getAttribute('autocomplete')).toBe('name');
    expect(input('phone').getAttribute('type')).toBe('tel');
    expect(input('phone').getAttribute('autocomplete')).toBe('tel');
  });

  test('longitudes máximas coherentes con el contrato cuando se declaran', async () => {
    const { input } = await render();
    const max: Record<string, string> = { recipient_name: '80', phone: '16', department: '40', province: '40', district: '40', address_line: '150', reference: '150' };
    Object.entries(max).forEach(([n, m]) => {
      const attr = input(n).getAttribute('maxlength');
      if (attr !== null) expect(attr, n).toBe(m);
    });
  });

  test('la referencia no es obligatoria; nombre y teléfono sí lo son', async () => {
    const { input } = await render();
    expect(input('reference').hasAttribute('required')).toBe(false);
    expect(input('recipient_name').hasAttribute('required')).toBe(true);
    expect(input('phone').hasAttribute('required')).toBe(true);
  });
});

describe('método y valores', () => {
  test.each([['shipping', 'pickup'], ['pickup', 'shipping']] as const)('method «%s»: solo ese radio marcado', async (method, other) => {
    const { body } = await render({ method });
    expect(body.querySelector<HTMLInputElement>(`input[value="${method}"]`)?.hasAttribute('checked')).toBe(true);
    expect(body.querySelector<HTMLInputElement>(`input[value="${other}"]`)?.hasAttribute('checked')).toBe(false);
  });

  test('values rellena cada campo', async () => {
    const { input } = await render({ values: VALUES });
    Object.entries(VALUES).forEach(([n, v]) => expect(input(n).getAttribute('value'), n).toBe(v));
  });

  test('sin values los campos van vacíos (nunca «undefined» ni «null»)', async () => {
    const { input, content } = await render();
    ALL_NAMES.filter((n) => n !== 'delivery_method').forEach((n) => expect(input(n).getAttribute('value') ?? '', n).toBe(''));
    ['undefined', 'null', 'NaN'].forEach((bad) => expect(content, bad).not.toContain(bad));
  });

  test('values nunca pinta claves ajenas (card_last4, order_key, pay_key)', async () => {
    const { body } = await render({ values: { ...VALUES, card_last4: '4242', order_key: 'abc', pay_key: 'def', card_number: '4242424242424242' } });
    expect(body.innerHTML).not.toContain('4242424242424242');
    expect(body.querySelector('[name="card_last4"], [name="order_key"], [name="pay_key"]')).toBeNull();
  });

  test('un texto hostil en values sale escapado como valor, no como marcado', async () => {
    const { body, input } = await render({ values: { ...VALUES, recipient_name: HOSTILE, reference: HOSTILE } });
    expect(body.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(input('recipient_name').getAttribute('value')).toBe(HOSTILE);
  });
});

describe('errores por campo', () => {
  test.each(['recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference'])('«%s»: el mensaje se pinta, se asocia con aria-describedby y marca aria-invalid', async (name) => {
    const message = DELIVERY_FIELD_MESSAGE[name];
    const { input, described, content } = await render({ values: VALUES, errors: { [name]: message } });
    expect(content).toContain(message);
    expect(input(name).getAttribute('aria-invalid')).toBe('true');
    expect(described(name)).toContain(message);
  });

  test('un campo sin error no se marca como inválido', async () => {
    const { input } = await render({ values: VALUES, errors: { phone: DELIVERY_FIELD_MESSAGE.phone } });
    ['recipient_name', 'department', 'province', 'district', 'address_line', 'reference'].forEach((n) => expect(input(n).hasAttribute('aria-invalid'), n).toBe(false));
  });

  test('error del método de entrega: se pinta junto al grupo', async () => {
    const { content, body } = await render({ errors: { delivery_method: 'Elige cómo recibir tu pedido.' } });
    expect(content).toContain('Elige cómo recibir tu pedido.');
    expect(body.querySelector('fieldset[aria-invalid="true"]')).not.toBeNull();
  });

  test('sin errores no hay mensajes ni aria-invalid', async () => {
    const { body } = await render({ values: VALUES });
    expect(body.querySelector('[aria-invalid]')).toBeNull();
    expect(body.querySelector('.error')).toBeNull();
  });

  test('un error con texto hostil se escapa', async () => {
    const { body } = await render({ errors: { phone: HOSTILE } });
    expect(body.querySelector('#pwn, img[onerror]')).toBeNull();
  });

  test('una clave de error desconocida (p. ej. card_last4) no rompe ni se pinta como campo', async () => {
    const { content, body } = await render({ values: VALUES, errors: { card_last4: 'Revisa la tarjeta.' } });
    expect(body.querySelector('[aria-invalid]')).toBeNull();
    expect(content).not.toContain('undefined');
  });
});

describe('bloque de dirección (progresivo)', () => {
  const block = (body: HTMLElement): Element | null => body.querySelector('fieldset[data-address-fields]');

  test('envío: los 5 campos de dirección están dentro del bloque, visible y habilitado', async () => {
    const { body } = await render({ method: 'shipping', values: VALUES });
    const fs = block(body)!;
    expect(fs).not.toBeNull();
    ADDRESS.forEach((n) => expect(fs.querySelector(`input[name="${n}"]`), n).not.toBeNull());
    expect(fs.hasAttribute('hidden')).toBe(false);
    expect(fs.hasAttribute('disabled')).toBe(false);
  });

  test('recojo: el bloque de dirección va oculto y deshabilitado (no envía nada) y nombre y teléfono quedan fuera de él', async () => {
    const { body } = await render({ method: 'pickup', values: VALUES });
    const fs = block(body)!;
    expect(fs.hasAttribute('hidden')).toBe(true);
    expect(fs.hasAttribute('disabled')).toBe(true);
    expect(fs.querySelector('input[name="recipient_name"], input[name="phone"]')).toBeNull();
  });

  test('la raíz lleva [data-delivery] para la isla', async () => {
    const { body } = await render();
    expect(body.querySelector('[data-delivery]')).not.toBeNull();
    expect(body.querySelector('[data-delivery] input[name="delivery_method"]')).not.toBeNull();
  });
});
