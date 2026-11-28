import { describe, expect, test } from 'vitest';
import PaymentFields from '../../src/components/checkout/PaymentFields.astro';
import Field from '../../src/components/ui/Field.astro';
import { DEMO_CARDS, MSG_CARD_CVC, MSG_CARD_EXPIRY, MSG_CARD_NUMBER, MSG_CARD_REQUIRED, MSG_DEMO_PAYMENT } from '../../src/lib/purchase/messages';
import { renderAstro, parseHtml } from '../helpers/render';
import { flat } from '../helpers/t146';
import { text, ui } from '../helpers/ui';

// T-098 · PaymentFields (STATUS ui §11, T-098 y RT-C11): tres campos de tarjeta SIN `name` ni `form` (el navegador no los envía ni sin
// JavaScript), un `card_last4` oculto, `<noscript>` con MSG_CARD_REQUIRED y el aviso de demostración. El `<form>` lo pone la página.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const NUMBER_MAX = 23;
const EXPIRY_MAX = 7;
const CVC_MAX = 4;
const KINDS = ['number', 'expiry', 'cvc'] as const;
const AUTOCOMPLETE: Record<string, string> = { number: 'cc-number', expiry: 'cc-exp', cvc: 'cc-csc' };
const MAXLEN: Record<string, number> = { number: NUMBER_MAX, expiry: EXPIRY_MAX, cvc: CVC_MAX };
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const norm = flat;

const render = async (props: Record<string, unknown> = {}) => {
  const body = await ui(PaymentFields, props);
  const inputs = Object.fromEntries(KINDS.map((k) => [k, body.querySelector<HTMLInputElement>(`input[data-card="${k}"]`)!])) as Record<(typeof KINDS)[number], HTMLInputElement>;
  return { body, inputs, content: norm(text(body)) };
};
const describedText = (body: Element, input: Element): string =>
  (input.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => text(body.querySelector(`[id="${id}"]`))).join(' ');

describe('RT-C11 · los tres campos no se envían', () => {
  test('hay exactamente tres campos de tarjeta y ninguno lleva `name` ni `form`', async () => {
    const { body, inputs } = await render();
    expect(body.querySelectorAll('[data-card]')).toHaveLength(THREE);
    KINDS.forEach((k) => {
      expect(inputs[k], k).not.toBeNull();
      expect(inputs[k].hasAttribute('name'), `${k} con name`).toBe(false);
      expect(inputs[k].hasAttribute('form'), `${k} con form`).toBe(false);
    });
  });

  test('el único control con `name` es el oculto `card_last4`, vacío', async () => {
    const { body } = await render();
    const named = [...body.querySelectorAll('[name]')];
    expect(named).toHaveLength(ONE);
    expect(named[NONE].getAttribute('name')).toBe('card_last4');
    expect(named[NONE].getAttribute('type')).toBe('hidden');
    expect(named[NONE].getAttribute('value') ?? '').toBe('');
  });

  test('ningún campo trae valor, ni siquiera con `errors` y `showDemo` en cualquier combinación', async () => {
    await Promise.all([{}, { showDemo: false }, { errors: { number: 'x', expiry: 'y', cvc: 'z' } }].map(async (props) => {
      const { body } = await render(props);
      [...body.querySelectorAll('input')].forEach((i) => expect(i.getAttribute('value') ?? '', JSON.stringify(props)).toBe(''));
      expect(body.querySelector('form')).toBeNull();
      expect(body.querySelectorAll('[name]:not([name="card_last4"])')).toHaveLength(NONE);
    }));
  });

  test('no hay `<form>` propio (lo pone la página) ni `<textarea>`/`<select>` con nombre', async () => {
    const { body } = await render();
    expect(body.querySelector('form, textarea, select')).toBeNull();
  });
});

describe('atributos de cada campo', () => {
  test.each(KINDS)('«%s»: autocomplete, inputmode numérico, sin corrector y maxlength', async (kind) => {
    const { inputs } = await render();
    const el = inputs[kind];
    expect(el.getAttribute('autocomplete')).toBe(AUTOCOMPLETE[kind]);
    expect(el.getAttribute('inputmode')).toBe('numeric');
    expect(el.getAttribute('spellcheck')).toBe('false');
    expect(el.getAttribute('autocapitalize')).toBe('off');
    expect(el.getAttribute('maxlength')).toBe(String(MAXLEN[kind]));
  });

  test('cada campo tiene un `id` único y una etiqueta asociada con texto', async () => {
    const { body, inputs } = await render();
    const ids = KINDS.map((k) => inputs[k].id);
    expect(new Set(ids).size).toBe(THREE);
    ids.forEach((id) => {
      expect(id).not.toBe('');
      expect(norm(text(body.querySelector(`label[for="${id}"]`))).length).toBeGreaterThan(NONE);
    });
  });

  test('`fieldset` con leyenda «Método de pago»', async () => {
    const { body } = await render();
    expect(body.querySelector('fieldset')).not.toBeNull();
    expect(norm(text(body.querySelector('fieldset > legend')))).toBe('Método de pago');
  });
});

describe('sin JavaScript y aviso de demostración', () => {
  test('el HTML lleva un `<noscript>` con MSG_CARD_REQUIRED', async () => {
    const html = await renderAstro(PaymentFields, { props: {} });
    const start = html.indexOf('<noscript>');
    expect(start, 'falta <noscript>').toBeGreaterThanOrEqual(NONE);
    expect(html.slice(start, html.indexOf('</noscript>', start))).toContain(MSG_CARD_REQUIRED);
  });

  test('con `showDemo` (por defecto) lista las tarjetas de prueba y el texto de demostración', async () => {
    await Promise.all([{}, { showDemo: true }].map(async (props) => {
      const { content } = await render(props);
      expect(content).toContain('Pago de demostración');
      expect(content).toContain(norm(MSG_DEMO_PAYMENT));
      DEMO_CARDS.forEach((c) => {
        expect(content).toContain(c.last4);
        expect(content).toContain(c.result);
      });
    }));
  });

  test('`showDemo: false` no pinta el aviso ni las tarjetas', async () => {
    const { content } = await render({ showDemo: false });
    expect(content).not.toContain('Pago de demostración');
    DEMO_CARDS.forEach((c) => expect(content).not.toContain(c.result));
  });

  test('las tarjetas de demostración son solo los 4 últimos dígitos: ningún número completo en el HTML', async () => {
    const html = await renderAstro(PaymentFields, { props: {} });
    // Una racha de 13 o más dígitos (un número completo) no debe aparecer en ninguna parte del marcado.
    expect([...html].reduce<string[]>((runs, ch) => (ch >= '0' && ch <= '9' ? [...runs.slice(NONE, -ONE), `${runs.at(-ONE) ?? ''}${ch}`] : [...runs, '']), ['']).filter((run) => run.length >= TWO * TWO * TWO).length).toBe(NONE);
  });
});

describe('errores por campo', () => {
  test('cada error se pinta junto a su campo, enlazado con aria-describedby y aria-invalid', async () => {
    const errors = { number: MSG_CARD_NUMBER, expiry: MSG_CARD_EXPIRY, cvc: MSG_CARD_CVC };
    const { body, inputs } = await render({ errors });
    KINDS.forEach((k) => {
      expect(inputs[k].getAttribute('aria-invalid'), k).toBe('true');
      expect(describedText(body, inputs[k]), k).toContain(errors[k]);
    });
  });

  test('sin errores no hay aria-invalid ni mensajes', async () => {
    const { body, inputs } = await render();
    KINDS.forEach((k) => expect(inputs[k].hasAttribute('aria-invalid')).toBe(false));
    [MSG_CARD_NUMBER, MSG_CARD_EXPIRY, MSG_CARD_CVC].forEach((m) => expect(norm(text(body))).not.toContain(m));
  });

  test('solo el campo con error se marca como inválido', async () => {
    const { inputs } = await render({ errors: { expiry: MSG_CARD_EXPIRY } });
    expect(inputs.expiry.getAttribute('aria-invalid')).toBe('true');
    expect(inputs.number.hasAttribute('aria-invalid')).toBe(false);
    expect(inputs.cvc.hasAttribute('aria-invalid')).toBe(false);
  });

  test('un error con HTML sale como texto', async () => {
    const { body } = await render({ errors: { number: HOSTILE } });
    expect(body.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(text(body)).toContain(HOSTILE);
  });
});

describe('ui/Field: `name` es opcional (aditivo)', () => {
  test('sin `name` el <input> no lleva el atributo; con `name` lo conserva', async () => {
    const without = await ui(Field, { id: 'f1', label: 'Campo' });
    expect(without.querySelector('input')!.hasAttribute('name')).toBe(false);
    const withName = await ui(Field, { id: 'f2', name: 'email', label: 'Correo', type: 'email', required: true, hint: 'ayuda', error: 'mal' });
    const input = withName.querySelector('input')!;
    expect(input.getAttribute('name')).toBe('email');
    expect(input.getAttribute('type')).toBe('email');
    expect(input.hasAttribute('required')).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('f2-hint f2-error');
  });

  test('el marcado con `name` no cambió: etiqueta, contenedor y orden de atributos del uso existente', async () => {
    const html = await renderAstro(Field, { props: { id: 'e', name: 'email', label: 'Correo', type: 'email' } });
    const doc = parseHtml(html);
    expect(doc.querySelector('.field label')?.getAttribute('for')).toBe('e');
    expect(doc.querySelector('.field .box input#e[name="email"][type="email"]')).not.toBeNull();
  });
});
