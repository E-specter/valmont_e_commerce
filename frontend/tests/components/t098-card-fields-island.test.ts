import { Window } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import PaymentFields from '../../src/components/checkout/PaymentFields.astro';
import { initCardFields } from '../../src/islands/card-fields';
import { MSG_CARD_CVC, MSG_CARD_EXPIRY, MSG_CARD_NUMBER } from '../../src/lib/purchase/messages';
import { CVC_VALUE, KEY_A, PAN, PAN_DIGITS } from '../helpers/t098';
import { renderAstro } from '../helpers/render';

// T-098 · islands/card-fields.ts con el marcado REAL de PaymentFields (Container API) dentro de una ventana de happy-dom (RT-C11):
// valida con `validateCard`; si es válido escribe `card_last4`, vacía los tres campos ANTES de que el navegador envíe y no toca
// ni la red, ni la consola, ni el almacenamiento; si no, `preventDefault`, muestra el error accesible y enfoca el campo.
const TWO = 2;
const FUTURE_YEARS = 3;
const CENTURY = 100;
const FUTURE_EXPIRY = `12/${String((new Date().getFullYear() + FUTURE_YEARS) % CENTURY).padStart(TWO, '0')}`;
const PAST_EXPIRY = '01/20';
const FORM_FIELDS = '<input type="hidden" name="_action" value="pay"><input type="hidden" name="pay_key" value="KEY"><button type="submit">Pagar</button>';

let win: Window;
let form: HTMLFormElement;
let fetchSpy: ReturnType<typeof vi.fn>;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

const field = (kind: string): HTMLInputElement => win.document.querySelector(`input[data-card="${kind}"]`) as unknown as HTMLInputElement;
const last4 = (): HTMLInputElement => win.document.querySelector('input[name="card_last4"]') as unknown as HTMLInputElement;
const fill = (number: string, expiry: string, cvc: string): void => {
  field('number').value = number;
  field('expiry').value = expiry;
  field('cvc').value = cvc;
};
const type = (kind: string, value: string): void => {
  field(kind).value = value;
  field(kind).dispatchEvent(new win.Event('input', { bubbles: true }) as unknown as Event);
};
/** Envía como el navegador: dispara `submit` (cancelable) y devuelve si lo canceló el script. */
const submit = (): boolean => {
  const ev = new win.Event('submit', { bubbles: true, cancelable: true });
  form.dispatchEvent(ev as unknown as Event);
  return ev.defaultPrevented;
};
/** Lo que el navegador enviaría después de `submit`: solo los controles con `name`. */
const wire = (): [string, string][] => [...new win.FormData(form as unknown as ConstructorParameters<typeof win.FormData>[0]).entries()].map(([k, v]) => [k, String(v)]);
const alerts = (): string => [...win.document.querySelectorAll('[role="alert"]')].map((e) => e.textContent ?? '').join(' ');
const describedText = (el: Element): string =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => win.document.getElementById(id)?.textContent ?? '').join(' ');

beforeEach(async () => {
  const html = await renderAstro(PaymentFields, { props: {} });
  win = new Window();
  win.document.body.innerHTML = `<form method="post" data-card-form>${html}${FORM_FIELDS.replace('KEY', KEY_A)}</form>`;
  form = win.document.querySelector('form') as unknown as HTMLFormElement;
  fetchSpy = vi.fn();
  const denied = new Proxy({}, { get: () => () => { throw new Error('almacenamiento tocado'); } });
  vi.stubGlobal('document', win.document);
  vi.stubGlobal('window', win);
  vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
  vi.stubGlobal('HTMLFormElement', win.HTMLFormElement);
  vi.stubGlobal('HTMLInputElement', win.HTMLInputElement);
  vi.stubGlobal('HTMLElement', win.HTMLElement);
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('localStorage', denied);
  vi.stubGlobal('sessionStorage', denied);
  vi.stubGlobal('XMLHttpRequest', fetchSpy);
  vi.stubGlobal('navigator', { sendBeacon: fetchSpy });
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  consoleSpies.forEach((s) => expect(s).not.toHaveBeenCalled());
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('envío válido', () => {
  test('escribe card_last4, vacía los tres campos y deja el envío en marcha', () => {
    initCardFields();
    fill(PAN.approved, FUTURE_EXPIRY, CVC_VALUE);
    expect(submit()).toBe(false);
    expect(last4().value).toBe('4242');
    ['number', 'expiry', 'cvc'].forEach((k) => expect(field(k).value, k).toBe(''));
  });

  test('lo que viaja es solo _action, pay_key y card_last4: sin número, vencimiento ni CVC', () => {
    initCardFields();
    fill(PAN.declined, FUTURE_EXPIRY, CVC_VALUE);
    submit();
    expect(wire().map(([k]) => k).sort()).toEqual(['_action', 'card_last4', 'pay_key']);
    expect(Object.fromEntries(wire())).toMatchObject({ _action: 'pay', pay_key: KEY_A, card_last4: '0002' });
    const blob = JSON.stringify(wire());
    expect(blob).not.toContain('4000');
    expect(blob).not.toContain(CVC_VALUE);
    expect(blob).not.toContain(FUTURE_EXPIRY);
  });

  test('cada tarjeta de prueba escribe sus 4 últimos dígitos', () => {
    initCardFields();
    [[PAN.approved, '4242'], [PAN.declined, '0002'], [PAN.funds, '9995'], [PAN.expired, '0069'], [PAN.gateway, '0119']].forEach(([pan, digits]) => {
      fill(pan, FUTURE_EXPIRY, CVC_VALUE);
      expect(submit(), pan).toBe(false);
      expect(last4().value, pan).toBe(digits);
    });
  });

  test('con CVC de 4 dígitos y vencimiento de 4 cifras de año también', () => {
    initCardFields();
    fill(PAN_DIGITS, `12/${new Date().getFullYear() + FUTURE_YEARS}`, '1234');
    expect(submit()).toBe(false);
    expect(last4().value).toBe('4242');
  });

  test('no usa red, consola ni almacenamiento (se comprueba en afterEach y aquí con un envío completo)', () => {
    initCardFields();
    fill(PAN.approved, FUTURE_EXPIRY, CVC_VALUE);
    type('number', PAN_DIGITS);
    submit();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('envío no válido', () => {
  test('número con Luhn malo: no se envía, error enlazado en el campo, alerta y foco en el número', () => {
    initCardFields();
    fill('4242 4242 4242 4241', FUTURE_EXPIRY, CVC_VALUE);
    expect(submit()).toBe(true);
    expect(last4().value).toBe('');
    expect(field('number').getAttribute('aria-invalid')).toBe('true');
    expect(describedText(field('number'))).toContain(MSG_CARD_NUMBER);
    expect(alerts()).toContain(MSG_CARD_NUMBER);
    expect(win.document.activeElement).toBe(field('number'));
  });

  test('vencimiento pasado: error en el vencimiento y foco ahí', () => {
    initCardFields();
    fill(PAN.approved, PAST_EXPIRY, CVC_VALUE);
    expect(submit()).toBe(true);
    expect(describedText(field('expiry'))).toContain(MSG_CARD_EXPIRY);
    expect(win.document.activeElement).toBe(field('expiry'));
    expect(last4().value).toBe('');
  });

  test('CVC de 2 dígitos: error en el CVC y foco ahí', () => {
    initCardFields();
    fill(PAN.approved, FUTURE_EXPIRY, '73');
    expect(submit()).toBe(true);
    expect(describedText(field('cvc'))).toContain(MSG_CARD_CVC);
    expect(win.document.activeElement).toBe(field('cvc'));
  });

  test('campos vacíos: no se envía y enfoca el primero (número)', () => {
    initCardFields();
    expect(submit()).toBe(true);
    expect(win.document.activeElement).toBe(field('number'));
  });

  test('con varios errores se enfoca el primero en orden de pantalla', () => {
    initCardFields();
    fill('1', PAST_EXPIRY, '1');
    submit();
    expect(win.document.activeElement).toBe(field('number'));
  });

  test('corregir y reenviar funciona: el error desaparece y el envío sale', () => {
    initCardFields();
    fill('1', FUTURE_EXPIRY, CVC_VALUE);
    expect(submit()).toBe(true);
    fill(PAN.approved, FUTURE_EXPIRY, CVC_VALUE);
    expect(submit()).toBe(false);
    expect(field('number').hasAttribute('aria-invalid') && field('number').getAttribute('aria-invalid') !== 'false').toBe(false);
    expect(last4().value).toBe('4242');
  });

  test('solo un campo queda marcado como inválido a la vez', () => {
    initCardFields();
    fill(PAN.approved, PAST_EXPIRY, '1');
    submit();
    const invalid = ['number', 'expiry', 'cvc'].filter((k) => field(k).getAttribute('aria-invalid') === 'true');
    expect(invalid).toEqual(['expiry']);
  });
});

describe('mientras se escribe', () => {
  test('el número se agrupa de 4 en 4', () => {
    initCardFields();
    type('number', PAN_DIGITS);
    expect(field('number').value).toBe(PAN.approved);
    type('number', '42424');
    expect(field('number').value).toBe('4242 4');
  });

  test('el vencimiento recibe la barra', () => {
    initCardFields();
    type('expiry', '1230');
    expect(field('expiry').value).toBe('12/30');
    type('expiry', '12');
    expect(field('expiry').value).toBe('12');
  });

  test('las letras no entran en el número ni en el vencimiento', () => {
    initCardFields();
    type('number', 'ab42');
    expect(field('number').value).toBe('42');
    type('expiry', 'x1y2z3');
    expect(field('expiry').value.includes('x')).toBe(false);
  });
});

describe('pagehide e idempotencia', () => {
  test('pagehide vacía los tres campos (atrás del navegador)', () => {
    initCardFields();
    fill(PAN.approved, FUTURE_EXPIRY, CVC_VALUE);
    win.dispatchEvent(new win.Event('pagehide'));
    ['number', 'expiry', 'cvc'].forEach((k) => expect(field(k).value, k).toBe(''));
  });

  test('inicializar dos veces no duplica el efecto', () => {
    initCardFields();
    initCardFields();
    fill(PAN.approved, FUTURE_EXPIRY, CVC_VALUE);
    expect(submit()).toBe(false);
    expect(last4().value).toBe('4242');
    type('number', PAN_DIGITS);
    expect(field('number').value).toBe(PAN.approved);
  });

  test('sin formularios con data-card-form no hace nada ni lanza', () => {
    win.document.body.innerHTML = '<p>nada</p>';
    expect(() => initCardFields()).not.toThrow();
  });
});
