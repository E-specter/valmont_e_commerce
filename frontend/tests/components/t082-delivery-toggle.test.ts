import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import DeliveryFields from '../../src/components/checkout/DeliveryFields.astro';
import { initDeliveryToggle } from '../../src/islands/delivery-toggle';
import { renderAstro } from '../helpers/render';

// T-082 · islands/delivery-toggle.ts con el marcado REAL de DeliveryFields (Container API) dentro de happy-dom. Mejora progresiva: con «Recojo» oculta y
// deshabilita los campos de dirección (un `fieldset` deshabilitado no envía nada); con «Envío» los muestra y habilita; nombre y teléfono no se tocan;
// no usa red, consola ni almacenamiento; es idempotente y no falla sin el marcado.
const ONE = 1;
const ADDRESS = ['department', 'province', 'district', 'address_line', 'reference'];
const ALWAYS = ['recipient_name', 'phone'];

let win: Window;
let fetchSpy: ReturnType<typeof vi.fn>;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

const mount = async (method: 'shipping' | 'pickup'): Promise<void> => {
  const html = await renderAstro(DeliveryFields, { props: { values: { recipient_name: 'Ana Díaz', phone: '+51987654321', department: 'Lima', address_line: 'Av. Larco 123' }, method } });
  win = new Window();
  win.document.body.innerHTML = `<form method="post">${html}</form>`;
};
const radio = (value: string): HTMLInputElement => win.document.querySelector(`input[type="radio"][name="delivery_method"][value="${value}"]`) as unknown as HTMLInputElement;
const choose = (value: string): void => {
  radio(value).checked = true;
  radio(value).dispatchEvent(new win.Event('change', { bubbles: true }) as unknown as Event);
  radio(value).dispatchEvent(new win.Event('click', { bubbles: true }) as unknown as Event);
};
const field = (name: string): HTMLInputElement => win.document.querySelector(`input[name="${name}"]`) as unknown as HTMLInputElement;
const block = (): HTMLFieldSetElement => win.document.querySelector('fieldset[data-address-fields]') as unknown as HTMLFieldSetElement;
const hiddenAnywhere = (el: Element | null): boolean =>
  el !== null && (el.hasAttribute('hidden') || (el as HTMLElement).style?.display === 'none' || hiddenAnywhere(el.parentElement));
const disabledAnywhere = (el: Element | null, self: Element | null = el): boolean =>
  el !== null && ((el.hasAttribute('disabled') && (el.tagName === 'FIELDSET' || el === self)) || disabledAnywhere(el.parentElement, self));
/** Lo que enviaría el navegador: controles con `name`, sin los deshabilitados (ni los de un fieldset deshabilitado) y solo el radio marcado. */
const wire = (): string[] =>
  ([...win.document.querySelectorAll('input[name]')] as unknown as HTMLInputElement[])
    .filter((el) => !disabledAnywhere(el))
    .filter((el) => el.type !== 'radio' || el.checked)
    .map((el) => el.getAttribute('name') ?? '');

beforeEach(() => {
  fetchSpy = vi.fn();
  const denied = new Proxy({}, { get: () => () => { throw new Error('almacenamiento tocado'); } });
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('localStorage', denied);
  vi.stubGlobal('sessionStorage', denied);
  vi.stubGlobal('XMLHttpRequest', fetchSpy);
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  consoleSpies.forEach((s) => expect(s).not.toHaveBeenCalled());
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const init = (): void => initDeliveryToggle(win.document as unknown as Document);

describe('arranque', () => {
  test('con «Envío» marcado deja todo visible y habilitado', async () => {
    await mount('shipping');
    init();
    expect(hiddenAnywhere(block())).toBe(false);
    expect(disabledAnywhere(block())).toBe(false);
    [...ADDRESS, ...ALWAYS].forEach((n) => expect(disabledAnywhere(field(n)), n).toBe(false));
  });

  test('con «Recojo» marcado desde el servidor, oculta y deshabilita la dirección y no envía esos campos', async () => {
    await mount('pickup');
    init();
    expect(hiddenAnywhere(block())).toBe(true);
    expect(disabledAnywhere(field('address_line'))).toBe(true);
    expect(wire().sort()).toEqual(['delivery_method', 'phone', 'recipient_name']);
  });

  test('sin JavaScript (sin init) el marcado de envío ya muestra todos los campos', async () => {
    await mount('shipping');
    ADDRESS.forEach((n) => expect(hiddenAnywhere(field(n)), n).toBe(false));
  });
});

describe('alternar', () => {
  test('Envío → Recojo: dirección oculta y deshabilitada; nombre y teléfono siguen activos y visibles', async () => {
    await mount('shipping');
    init();
    choose('pickup');
    ADDRESS.forEach((n) => {
      expect(hiddenAnywhere(field(n)), `${n} oculto`).toBe(true);
      expect(disabledAnywhere(field(n)), `${n} deshabilitado`).toBe(true);
    });
    ALWAYS.forEach((n) => {
      expect(hiddenAnywhere(field(n)), n).toBe(false);
      expect(disabledAnywhere(field(n)), n).toBe(false);
    });
    expect(wire().sort()).toEqual(['delivery_method', 'phone', 'recipient_name']);
  });

  test('Recojo → Envío: la dirección vuelve visible y habilitada, con lo escrito conservado', async () => {
    await mount('shipping');
    init();
    choose('pickup');
    choose('shipping');
    ADDRESS.forEach((n) => {
      expect(hiddenAnywhere(field(n)), n).toBe(false);
      expect(disabledAnywhere(field(n)), n).toBe(false);
    });
    expect(field('address_line').getAttribute('value')).toBe('Av. Larco 123');
    expect(wire()).toHaveLength(ALWAYS.length + ADDRESS.length + ONE);
  });

  test('varias alternancias seguidas terminan en el estado del último radio', async () => {
    await mount('shipping');
    init();
    ['pickup', 'shipping', 'pickup', 'pickup', 'shipping', 'pickup'].forEach(choose);
    expect(hiddenAnywhere(block())).toBe(true);
    expect(radio('pickup').checked).toBe(true);
  });

  test('init repetido no duplica comportamiento ni lanza', async () => {
    await mount('shipping');
    init();
    init();
    choose('pickup');
    expect(hiddenAnywhere(block())).toBe(true);
    choose('shipping');
    expect(hiddenAnywhere(block())).toBe(false);
  });

  test('el valor del radio no cambia: la isla no toca `delivery_method` más allá de leerlo', async () => {
    await mount('shipping');
    init();
    choose('pickup');
    expect([radio('shipping').value, radio('pickup').value]).toEqual(['shipping', 'pickup']);
  });
});

describe('robustez y seguridad', () => {
  test('sin el marcado de entrega no hace nada ni lanza', () => {
    const w = new Window();
    w.document.body.innerHTML = '<main><p>vacío</p></main>';
    expect(() => initDeliveryToggle(w.document as unknown as Document)).not.toThrow();
    expect(() => initDeliveryToggle(w.document.body as unknown as ParentNode)).not.toThrow();
  });

  test('con una raíz acotada solo actúa dentro de ella', async () => {
    await mount('shipping');
    const other = win.document.createElement('div');
    other.innerHTML = '<fieldset data-address-fields><input name="outside"></fieldset>';
    win.document.body.appendChild(other);
    initDeliveryToggle(win.document.querySelector('[data-delivery]')!.parentElement as unknown as ParentNode);
    choose('pickup');
    expect(win.document.querySelector('input[name="outside"]')?.closest('fieldset')?.hasAttribute('disabled')).toBe(false);
  });

  test('el marcado sin radios o sin bloque de dirección no rompe', () => {
    const w = new Window();
    w.document.body.innerHTML = '<section data-delivery><input name="recipient_name"></section>';
    expect(() => initDeliveryToggle(w.document as unknown as Document)).not.toThrow();
    expect(w.document.querySelector('input')?.hasAttribute('disabled')).toBe(false);
  });

  test('no escribe nada en el DOM más allá de hidden/disabled (ningún campo nuevo con name)', async () => {
    await mount('shipping');
    const before = win.document.querySelectorAll('[name]').length;
    init();
    choose('pickup');
    choose('shipping');
    expect(win.document.querySelectorAll('[name]').length).toBe(before);
  });
});
