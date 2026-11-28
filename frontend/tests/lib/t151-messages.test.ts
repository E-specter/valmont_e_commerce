import { describe, expect, test } from 'vitest';
import { MSG_FIELD_REQUIRED } from '../../src/lib/admin/messages';
import { ApiError } from '../../src/lib/api/http';
import { deliveryFieldErrors } from '../../src/lib/purchase/errors';
import * as messages from '../../src/lib/purchase/messages';
import {
  CHECKOUT_STEPS, DELIVERY_FIELD_MESSAGE, DEMO_CARDS, MSG_ACTION_INVALID, MSG_CARD_CVC, MSG_CARD_EXPIRY, MSG_CARD_NUMBER, MSG_CARD_REQUIRED,
  MSG_CART_FAILED, MSG_DEMO_PAYMENT, MSG_FORM_INVALID, MSG_REQUEST_REUSED, MSG_UNAVAILABLE, cartConflictMessage, checkoutConflictMessage,
  paymentConflictMessage, paymentFailureMessage,
} from '../../src/lib/purchase/messages';

// T-151 · textos de la compra (STATUS ui 11.5.2, tabla de `messages.ts`, palabra por palabra) y `deliveryFieldErrors`.
// RT-C6: el `message` en inglés del backend y el `msg` de pydantic nunca se muestran. RT-C7: nombres sin key/secret/password/token.
const NONE = 0;
const MAX_QTY = 3;
const UNPROCESSABLE = 422;
const ANSWER = 42;
// Acepta "undefined", "NaN" o "null" como palabra suelta en un texto; rechaza "Solo quedan 3 unidades disponibles.".
// https://regex101.com/?regex=undefined%7CNaN%7Cnull&flags=g (prueba: "undefined" sí, "unidades" no)
const NO_PLACEHOLDER = /undefined|NaN|null/;
// Acepta inglés técnico como "Field required" o "the"; rechaza "Revisa los campos marcados.".
// https://regex101.com/?regex=%5Cb(the%7Cfield%20required%7Cinvalid%7Cerror%3A%7Cexception%7Ctraceback%7Cundefined%7Cnull)%5Cb&flags=i (prueba: "Field required" sí, "Revisa" no)
const ENGLISH_NOISE = /\b(the|field required|invalid|error:|exception|traceback|undefined|null)\b/i;
// Acepta "MSG_REQUEST_KEY" o "apiToken"; rechaza "MSG_REQUEST_REUSED" y "DEMO_CARDS".
// https://regex101.com/?regex=key%7Csecret%7Cpassword%7Ctoken&flags=i (prueba: "apiToken" sí, "DEMO_CARDS" no)
const FORBIDDEN_NAME = /key|secret|password|token/i;
const MAX_LINES = 20;
const MAX_PENDING = 3;
const MAX_ATTEMPTS = 3;
const ENGLISH = 'Field required: backend internal message about stock for product 42';
const uuidA = '3f1c2a9e-5b7d-4c1e-9a10-0123456789ab';

/** Las funciones reciben el tipo del cliente de API (T-061/T-081); aquí se prueban con la forma literal del paquete. */
const call = (fn: (arg: never) => string, arg: unknown): string => fn(arg as never);

describe('constantes de texto (palabra por palabra)', () => {
  test('CHECKOUT_STEPS', () => {
    expect([...CHECKOUT_STEPS]).toEqual(['Carrito', 'Entrega y pago', 'Confirmación']);
  });

  test.each([
    [MSG_UNAVAILABLE, 'No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.'],
    [MSG_FORM_INVALID, 'Revisa los campos marcados.'],
    [MSG_ACTION_INVALID, 'No pudimos completar la acción. Vuelve a intentarlo.'],
    [MSG_CART_FAILED, 'No pudimos actualizar tu carrito. Inténtalo de nuevo.'],
    [MSG_REQUEST_REUSED, 'La solicitud ya se usó con otros datos. Recarga la página e inténtalo de nuevo.'],
    [MSG_CARD_REQUIRED, 'Escribe los datos de la tarjeta y activa JavaScript para pagar.'],
    [MSG_CARD_NUMBER, 'Revisa el número de tarjeta e inténtalo nuevamente.'],
    [MSG_CARD_EXPIRY, 'Revisa la fecha de vencimiento (MM/AA).'],
    [MSG_CARD_CVC, 'Revisa el código de seguridad.'],
    [MSG_DEMO_PAYMENT, 'Pago de demostración: no se realiza ningún cobro. El resultado depende de los 4 últimos dígitos de la tarjeta.'],
  ])('%s', (actual, expected) => {
    expect(actual).toBe(expected);
  });

  test('DEMO_CARDS', () => {
    expect(DEMO_CARDS.map((c) => ({ ...c }))).toEqual([
      { last4: '4242', result: 'Aprobada' },
      { last4: '0002', result: 'Rechazada' },
      { last4: '9995', result: 'Sin fondos' },
      { last4: '0069', result: 'Vencida' },
      { last4: '0119', result: 'Pasarela no disponible' },
    ]);
  });

  test('DELIVERY_FIELD_MESSAGE', () => {
    expect({ ...DELIVERY_FIELD_MESSAGE }).toEqual({
      recipient_name: 'Escribe el nombre de quien recibe (hasta 80 caracteres).',
      phone: 'Escribe un teléfono válido, de 6 a 15 dígitos, con + opcional.',
      department: 'Indica el departamento.',
      province: 'Indica la provincia.',
      district: 'Indica el distrito.',
      address_line: 'Escribe la dirección (hasta 150 caracteres).',
      reference: 'La referencia admite hasta 150 caracteres.',
    });
  });
});

describe('cartConflictMessage', () => {
  test.each([
    [{ code: 'quantity_limit', max_quantity: MAX_QTY }, 'Puedes llevar como máximo 3 unidades de cada reloj.'],
    [{ code: 'out_of_stock' }, 'Este reloj está agotado por ahora.'],
    [{ code: 'insufficient_stock', max_quantity: MAX_QTY }, 'Solo quedan 3 unidades disponibles.'],
    [{ code: 'cart_full', max_lines: MAX_LINES }, 'Tu carrito admite hasta 20 relojes distintos. Quita alguno para añadir otro.'],
  ])('%j', (conflict, expected) => {
    expect(call(cartConflictMessage, conflict)).toBe(expected);
  });

  test.each([['otro'], [''], ['constructor'], ['__proto__'], ['toString'], ['hasOwnProperty']])('código %j → MSG_CART_FAILED', (code) => {
    expect(call(cartConflictMessage, { code })).toBe(MSG_CART_FAILED);
  });

  test('un número ausente no pinta "undefined" ni "NaN"', () => {
    ['quantity_limit', 'insufficient_stock', 'cart_full'].forEach((code) => {
      expect(call(cartConflictMessage, { code })).not.toMatch(NO_PLACEHOLDER);
    });
  });

  test('ignora todo lo que no es el código y los topes: el message del servidor no se cuela', () => {
    const out = call(cartConflictMessage, { code: 'insufficient_stock', max_quantity: MAX_QTY, message: ENGLISH, msg: ENGLISH, details: ENGLISH });
    expect(out).toBe('Solo quedan 3 unidades disponibles.');
  });
});

// Cifra ausente o no válida (no entero ≥ 0): el texto con «N» no se pinta; se usa el genérico del conflicto.
const BAD_COUNTS: unknown[] = [undefined, null, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3', {}];
const CART_NEEDS: [string, string][] = [['quantity_limit', 'max_quantity'], ['insufficient_stock', 'max_quantity'], ['cart_full', 'max_lines']];

describe('cifras ausentes o inválidas (dev T-151, ronda 2)', () => {
  test.each(CART_NEEDS.flatMap(([code, key]) => BAD_COUNTS.map((v): [string, string, unknown] => [code, key, v])))(
    'cartConflictMessage %s con %s=%j → MSG_CART_FAILED',
    (code, key, value) => {
      expect(call(cartConflictMessage, { code, [key]: value })).toBe(MSG_CART_FAILED);
    },
  );

  test.each(CART_NEEDS)('%s con la cifra 0 sigue siendo válida (0 es un entero ≥ 0)', (code, key) => {
    const out = call(cartConflictMessage, { code, [key]: NONE });
    expect(out).not.toBe(MSG_CART_FAILED);
    expect(out).toContain('0');
  });

  test.each(BAD_COUNTS)('too_many_pending_orders con max=%j → MSG_ACTION_INVALID', (max) => {
    expect(call(checkoutConflictMessage, { code: 'too_many_pending_orders', max })).toBe(MSG_ACTION_INVALID);
  });

  test.each(BAD_COUNTS)('too_many_attempts con max=%j → MSG_ACTION_INVALID', (max) => {
    expect(call(paymentConflictMessage, { code: 'too_many_attempts', max })).toBe(MSG_ACTION_INVALID);
  });

  test('los códigos sin cifra no dependen de ella', () => {
    expect(call(checkoutConflictMessage, { code: 'underage' })).toBe('Debes tener 18 años cumplidos para comprar.');
    expect(call(paymentConflictMessage, { code: 'order_already_paid' })).toBe('Este pedido ya está pagado.');
  });

  test('un código desconocido en checkout y en pagos → MSG_ACTION_INVALID (también __proto__)', () => {
    ['otro', '__proto__', 'constructor', ''].forEach((code) => {
      expect(call(checkoutConflictMessage, { code, max: MAX_PENDING })).toBe(MSG_ACTION_INVALID);
      expect(call(paymentConflictMessage, { code, max: MAX_ATTEMPTS })).toBe(MSG_ACTION_INVALID);
    });
  });
});

describe('checkoutConflictMessage', () => {
  test.each([
    [{ code: 'empty_selection' }, 'Selecciona al menos un reloj en tu carrito.'],
    [{ code: 'checkout_blocked', issues: [{ product_id: uuidA, status: 'unavailable' }] }, 'Algunos relojes de tu carrito ya no se pueden comprar. Revísalos antes de continuar.'],
    [{ code: 'insufficient_stock', product_ids: [uuidA] }, 'Otro cliente reservó antes algunas unidades. Revisa tu carrito.'],
    [{ code: 'too_many_pending_orders', max: MAX_PENDING }, 'Tienes 3 pedidos pendientes de pago. Págalos o cancélalos para crear otro.'],
    [{ code: 'pickup_unavailable' }, 'El recojo en tienda no está disponible por ahora. Elige envío a domicilio.'],
    [{ code: 'idempotency_conflict' }, 'Estamos procesando tu pedido. Espera unos segundos y pulsa «Confirmar pedido» de nuevo.'],
    [{ code: 'birth_date_required' }, 'Necesitamos tu fecha de nacimiento para completar la compra. Agrégala en Mi cuenta.'],
    [{ code: 'underage' }, 'Debes tener 18 años cumplidos para comprar.'],
  ])('%j', (conflict, expected) => {
    expect(call(checkoutConflictMessage, conflict)).toBe(expected);
  });

  test('nunca incluye identificadores de productos ni datos del cliente', () => {
    const out = call(checkoutConflictMessage, { code: 'insufficient_stock', product_ids: [uuidA] });
    expect(out).not.toContain(uuidA);
  });

  test('los 8 códigos dan 8 textos distintos', () => {
    const codes = ['empty_selection', 'checkout_blocked', 'insufficient_stock', 'too_many_pending_orders', 'pickup_unavailable', 'idempotency_conflict', 'birth_date_required', 'underage'];
    const texts = codes.map((code) => call(checkoutConflictMessage, { code, max: MAX_PENDING }));
    expect(new Set(texts).size).toBe(codes.length);
  });
});

describe('paymentFailureMessage (detallado, D-043 P-3)', () => {
  test.each([
    ['card_declined', 'Tu tarjeta fue rechazada. Revisa los datos o prueba con otra tarjeta.'],
    ['insufficient_funds', 'La tarjeta no tiene fondos suficientes. Prueba con otra tarjeta.'],
    ['expired_card', 'La tarjeta está vencida. Prueba con otra tarjeta.'],
    ['order_expired', 'El tiempo para pagar este pedido terminó. Vuelve a elegir tus relojes.'],
    ['gateway_unavailable', 'El servicio de pagos no responde. Inténtalo de nuevo en unos minutos.'],
  ])('%s', (code, expected) => {
    expect(call(paymentFailureMessage, code)).toBe(expected);
  });

  test.each([['otro'], [''], ['constructor'], ['__proto__'], ['toString'], ['CARD_DECLINED'], ['card_declined '], ['<script>alert(1)</script>']])(
    'código %j → el texto genérico, sin repetir el código',
    (code) => {
      const out = call(paymentFailureMessage, code);
      expect(out).toBe('No pudimos procesar el pago. Inténtalo de nuevo.');
      if (code.length > 0) expect(out).not.toContain(code);
    },
  );
});

describe('paymentConflictMessage', () => {
  test.each([
    [{ code: 'order_not_payable' }, 'Este pedido ya no se puede pagar.'],
    [{ code: 'order_already_paid' }, 'Este pedido ya está pagado.'],
    [{ code: 'too_many_attempts', max: MAX_ATTEMPTS }, 'Alcanzaste el máximo de 3 intentos rechazados para este pedido.'],
  ])('%j', (conflict, expected) => {
    expect(call(paymentConflictMessage, conflict)).toBe(expected);
  });

  test('el estado del pedido (`status`) y otros campos del conflicto no se pintan', () => {
    const out = call(paymentConflictMessage, { code: 'order_not_payable', status: 'cancelado', message: ENGLISH });
    expect(out).toBe('Este pedido ya no se puede pagar.');
  });
});

describe('RT-C6 · ningún texto sale del servidor y todos están en español', () => {
  const strings = Object.entries(messages as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string');

  test('hay constantes de texto que revisar', () => {
    expect(strings.length).toBeGreaterThanOrEqual(MAX_LINES / MAX_PENDING);
  });

  test.each(strings)('%s no es inglés técnico ni queda vacío', (_name, text) => {
    expect(text.trim()).not.toBe('');
    expect(text).not.toMatch(/\b(the|field required|invalid|error:|exception|traceback|undefined|null)\b/i);
  });

  test('ninguna función de texto devuelve el `message` o el `msg` del backend', () => {
    const hostile = { code: 'insufficient_stock', message: ENGLISH, msg: ENGLISH, max_quantity: MAX_QTY, max: MAX_PENDING };
    const outputs = [
      call(cartConflictMessage, hostile),
      call(checkoutConflictMessage, hostile),
      call(paymentConflictMessage, { ...hostile, code: 'too_many_attempts' }),
      call(paymentFailureMessage, ENGLISH),
    ];
    outputs.forEach((o) => expect(o).not.toContain('backend internal'));
  });
});

describe('RT-C7 · el nombre de ninguna constante contiene key, secret, password ni token', () => {
  test.each([
    ['messages', Object.keys(messages)],
  ])('exportaciones de %s', (_n, names) => {
    expect(names.filter((n) => FORBIDDEN_NAME.test(n))).toEqual([]);
  });
});

describe('deliveryFieldErrors (422 de la entrega)', () => {
  const NAMES = ['recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference'] as const;
  const err = (details: unknown, status = UNPROCESSABLE): ApiError => new ApiError(status, 'validation_error', ENGLISH, details);
  const loc = (field: string, method = 'shipping'): string[] => ['body', 'delivery', method, field];
  const detail = (field: string, type = 'value_error', method = 'shipping') => ({ loc: loc(field, method), msg: `Value error, ${ENGLISH}`, type });

  test('el ejemplo del paquete: loc ["body","delivery","shipping","phone"] → texto de teléfono', () => {
    expect(deliveryFieldErrors(err([detail('phone')]))).toEqual({ phone: 'Escribe un teléfono válido, de 6 a 15 dígitos, con + opcional.' });
  });

  test.each(NAMES)('%s con value_error → su texto de DELIVERY_FIELD_MESSAGE', (field) => {
    expect(deliveryFieldErrors(err([detail(field)]))).toEqual({ [field]: DELIVERY_FIELD_MESSAGE[field] });
  });

  test.each(['missing', 'string_too_short'])('%s → "Completa este campo." (MSG_FIELD_REQUIRED de lib/admin)', (type) => {
    expect(MSG_FIELD_REQUIRED).toBe('Completa este campo.');
    expect(deliveryFieldErrors(err([detail('recipient_name', type)]))).toEqual({ recipient_name: MSG_FIELD_REQUIRED });
  });

  test.each(['string_too_long', 'string_pattern_mismatch', 'value_error', 'literal_error', 'tipo_desconocido'])('%s en recipient_name → su texto propio', (type) => {
    expect(deliveryFieldErrors(err([detail('recipient_name', type)]))).toEqual({ recipient_name: DELIVERY_FIELD_MESSAGE.recipient_name });
  });

  test('el recojo (pickup) también traduce nombre y teléfono', () => {
    const out = deliveryFieldErrors(err([detail('recipient_name', 'missing', 'pickup'), detail('phone', 'value_error', 'pickup')]));
    expect(out).toEqual({ recipient_name: MSG_FIELD_REQUIRED, phone: DELIVERY_FIELD_MESSAGE.phone });
  });

  test('varios campos a la vez', () => {
    const out = deliveryFieldErrors(err(NAMES.map((n) => detail(n))));
    expect(Object.keys(out).sort()).toEqual([...NAMES].sort());
  });

  test('NUNCA muestra el `msg` del servidor (ni el message del error)', () => {
    const out = deliveryFieldErrors(err([detail('phone'), detail('address_line', 'string_too_long')]));
    const dump = JSON.stringify(out);
    expect(dump).not.toContain('Value error');
    expect(dump).not.toContain(ENGLISH);
  });

  test.each([['delivery_method'], ['order_key'], ['x'], ['body'], ['delivery'], ['shipping'], ['__proto__'], ['constructor']])(
    'campo ajeno %j → se ignora',
    (field) => {
      expect(deliveryFieldErrors(err([detail(field)]))).toEqual({});
    },
  );

  test.each([[null], [undefined], ['texto'], [{}], [ANSWER], [[]]])('details %j → {} sin lanzar', (details) => {
    expect(deliveryFieldErrors(err(details))).toEqual({});
  });

  test.each([[[null]], [[undefined]], [['x']], [[{}]], [[{ loc: 'phone', type: 'value_error' }]], [[{ loc: [], type: 'value_error' }]], [[{ loc: null }]]])(
    'elementos mal formados %j → {} sin lanzar',
    (details) => {
      expect(() => deliveryFieldErrors(err(details))).not.toThrow();
      expect(deliveryFieldErrors(err(details))).toEqual({});
    },
  );

  test('un elemento mal formado no impide traducir los buenos', () => {
    expect(deliveryFieldErrors(err([null, { loc: 1 }, detail('district')]))).toEqual({ district: DELIVERY_FIELD_MESSAGE.district });
  });

  test('el campo sale del ÚLTIMO elemento de loc (aunque antes haya otro nombre de campo)', () => {
    const out = deliveryFieldErrors(err([{ loc: ['body', 'phone', 'delivery', 'district'], type: 'value_error', msg: ENGLISH }]));
    expect(out).toEqual({ district: DELIVERY_FIELD_MESSAGE.district });
  });
});
