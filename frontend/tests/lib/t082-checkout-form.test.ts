import { describe, expect, test } from 'vitest';
import { parseCheckout } from '../../src/lib/purchase/checkout-form';
import { uuidA, uuidB } from '../helpers/purchase-api';
import { PAN_DIGITS, PAN_SPACED, CVC_VALUE, UUID_SHAPE, pickupForm, shippingForm } from '../helpers/t082';

// T-082 · `parseCheckout(data: FormData)` (STATUS ui §11, T-082): puro; valida solo el formato (obligatorio, recortado y longitudes 80, 16, 40, 40, 40,
// 150, 150; `card_last4` `^[0-9]{4}$`); claves UUID o nuevas; en recojo se descartan los campos de dirección; cualquier clave que no sea de la lista
// cerrada queda en `extra` (sin su valor) y `values` nunca contiene `card_last4` (RT-C3, RT-C11).
const NONE = 0;
const ONE = 1;
const TWO = 2;
const NAME_MAX = 80;
const PHONE_MAX = 16;
const LOCATION_MAX = 40;
const LINE_MAX = 150;
const SENTINEL_VALUE = 'VALOR-CENTINELA-QX';
const ALLOWED = ['_action', 'delivery_method', 'recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference', 'order_key', 'pay_key', 'card_last4'];
const ADDRESS = ['department', 'province', 'district', 'address_line', 'reference'];

const formOf = (fields: Record<string, string>): FormData => {
  const data = new FormData();
  Object.entries(fields).forEach(([k, v]) => data.append(k, v));
  return data;
};
const without = (fields: Record<string, string>, ...keys: string[]): Record<string, string> =>
  Object.fromEntries(Object.entries(fields).filter(([k]) => !keys.includes(k)));
const parse = (fields: Record<string, string>) => parseCheckout(formOf(fields));
const bad = (fields: Record<string, string>) => {
  const out = parse(fields);
  if (out.ok) throw new Error('debía ser inválido');
  return out;
};
const good = (fields: Record<string, string>) => {
  const out = parse(fields);
  if (!out.ok) throw new Error(`debía ser válido: ${JSON.stringify(out.errors)} ${JSON.stringify(out.extra)}`);
  return out;
};

describe('envío: formulario válido', () => {
  test('devuelve delivery con los 8 campos, los 4 dígitos y las claves recibidas', () => {
    const out = good(shippingForm());
    expect(out.delivery).toEqual({
      delivery_method: 'shipping', recipient_name: 'Ana Díaz', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores',
      address_line: 'Av. Larco 123', reference: 'Frente al parque',
    });
    expect(out.last4).toBe('4242');
    expect(out.orderKey).toBe(uuidA);
    expect(out.payKey).toBe(uuidB);
  });

  test('los campos se recortan antes de enviarse', () => {
    const out = good(shippingForm({ recipient_name: '  Ana Díaz  ', phone: ' +51987654321 ', department: ' Lima ', address_line: '\tAv. Larco 123\t', reference: ' Frente al parque ' }));
    expect(out.delivery).toMatchObject({ recipient_name: 'Ana Díaz', phone: '+51987654321', department: 'Lima', address_line: 'Av. Larco 123', reference: 'Frente al parque' });
  });

  test('la referencia es opcional: vacía, en blanco o ausente no es un error y no viaja como texto vacío', () => {
    [shippingForm({ reference: '' }), shippingForm({ reference: '   ' }), without(shippingForm(), 'reference')].forEach((fields) => {
      const out = good(fields);
      expect((out.delivery as { reference?: string | null }).reference || null).toBeNull();
    });
  });

  test('card_last4 con espacios alrededor se recorta; los 4 dígitos pasan tal cual', () => {
    expect(good(shippingForm({ card_last4: ' 0002 ' })).last4).toBe('0002');
    ['4242', '0002', '9995', '0069', '0119', '0000'].forEach((d) => expect(good(shippingForm({ card_last4: d })).last4).toBe(d));
  });
});

describe('recojo: solo nombre y teléfono', () => {
  test('delivery es exactamente {delivery_method, recipient_name, phone}', () => {
    expect(good(pickupForm()).delivery).toStrictEqual({ delivery_method: 'pickup', recipient_name: 'Ana Díaz', phone: '+51987654321' });
  });

  test('los campos de dirección enviados se descartan (no viajan al backend ni causan error)', () => {
    const out = good(pickupForm({ department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 123', reference: 'Frente al parque' }));
    expect(out.delivery).toStrictEqual({ delivery_method: 'pickup', recipient_name: 'Ana Díaz', phone: '+51987654321' });
    expect(JSON.stringify(out)).not.toContain('Larco');
  });

  test('en recojo la dirección vacía o demasiado larga no es un error', () => {
    expect(parse(pickupForm({ department: '', address_line: '' })).ok).toBe(true);
    expect(parse(pickupForm({ address_line: 'x'.repeat(LINE_MAX + ONE), department: 'y'.repeat(LOCATION_MAX + ONE) })).ok).toBe(true);
  });

  test('en recojo siguen siendo obligatorios nombre y teléfono', () => {
    ['recipient_name', 'phone'].forEach((field) => {
      expect(bad(pickupForm({ [field]: '' })).errors[field], field).toEqual(expect.any(String));
      expect(bad(pickupForm({ [field]: '   ' })).errors[field], field).toEqual(expect.any(String));
      expect(bad(without(pickupForm(), field)).errors[field], field).toEqual(expect.any(String));
    });
  });
});

describe('obligatorios y longitudes (tabla por campo)', () => {
  test.each(['recipient_name', 'phone', 'department', 'province', 'district', 'address_line'])('envío: «%s» vacío, en blanco o ausente → error de ese campo', (field) => {
    [{ [field]: '' }, { [field]: '    ' }].forEach((over) => {
      const out = bad(shippingForm(over));
      expect(out.errors[field], JSON.stringify(over)).toEqual(expect.any(String));
      expect(out.errors[field].length).toBeGreaterThan(NONE);
    });
    expect(bad(without(shippingForm(), field)).errors[field]).toEqual(expect.any(String));
  });

  test.each([
    ['recipient_name', NAME_MAX],
    ['phone', PHONE_MAX],
    ['department', LOCATION_MAX],
    ['province', LOCATION_MAX],
    ['district', LOCATION_MAX],
    ['address_line', LINE_MAX],
    ['reference', LINE_MAX],
  ] as const)('envío: «%s» acepta %i caracteres y rechaza uno más', (field, max) => {
    expect(parse(shippingForm({ [field]: 'a'.repeat(max) })).ok, `${field} en el límite`).toBe(true);
    const out = bad(shippingForm({ [field]: 'a'.repeat(max + ONE) }));
    expect(out.errors[field], `${field} excedido`).toEqual(expect.any(String));
    expect(Object.keys(out.errors).filter((k) => k !== field)).toEqual([]);
  });

  test('recojo: nombre y teléfono respetan 80 y 16', () => {
    expect(parse(pickupForm({ recipient_name: 'a'.repeat(NAME_MAX), phone: '1'.repeat(PHONE_MAX) })).ok).toBe(true);
    expect(bad(pickupForm({ recipient_name: 'a'.repeat(NAME_MAX + ONE) })).errors.recipient_name).toEqual(expect.any(String));
    expect(bad(pickupForm({ phone: '1'.repeat(PHONE_MAX + ONE) })).errors.phone).toEqual(expect.any(String));
  });

  test('la longitud se mide después de recortar (espacios sobrantes no cuentan)', () => {
    expect(parse(shippingForm({ recipient_name: `  ${'a'.repeat(NAME_MAX)}  ` })).ok).toBe(true);
  });

  test('la regla de negocio (formato del teléfono, mínimos) es del backend: «abc» pasa el formato local', () => {
    expect(parse(shippingForm({ phone: 'abc' })).ok).toBe(true);
    expect(parse(shippingForm({ recipient_name: 'A' })).ok).toBe(true);
  });
});

describe('delivery_method', () => {
  test.each([['drone'], ['SHIPPING'], ['Pickup'], [' ship '], ['']])('«%s» → inválido', (method) => {
    const out = bad(shippingForm({ delivery_method: method }));
    expect(out.errors.delivery_method).toEqual(expect.any(String));
  });

  test('ausente → inválido', () => {
    expect(bad(without(shippingForm(), 'delivery_method')).errors.delivery_method).toEqual(expect.any(String));
  });
});

describe('card_last4 (solo 4 dígitos, nunca un número)', () => {
  test.each([[''], ['424'], ['42424'], ['abcd'], ['4 242'], ['42.4'], ['４２４２'], ['٤٢٤٢'], [PAN_DIGITS], [PAN_SPACED], ['4242\u0000'], ['+424']])('«%s» → inválido y sin pasar a values', (last4) => {
    const out = bad(shippingForm({ card_last4: last4 }));
    expect(JSON.stringify(out)).not.toContain(PAN_DIGITS);
    expect(Object.keys(out.values)).not.toContain('card_last4');
    expect(out.extra).toEqual([]);
  });

  test('ausente → inválido', () => {
    const out = bad(without(shippingForm(), 'card_last4'));
    expect(Object.keys(out.values)).not.toContain('card_last4');
  });

  test('values nunca contiene card_last4, ni con otro error y con 4 dígitos válidos', () => {
    const out = bad(shippingForm({ recipient_name: '' }));
    expect(Object.keys(out.values)).not.toContain('card_last4');
    expect(Object.values(out.values)).not.toContain('4242');
    expect(out.errors.recipient_name).toEqual(expect.any(String));
  });

  test('values solo tiene claves de la lista cerrada y nada que sea de tarjeta', () => {
    const out = bad(shippingForm({ recipient_name: '', district: '' }));
    Object.keys(out.values).forEach((k) => expect(ALLOWED, k).toContain(k));
    expect(Object.keys(out.values).filter((k) => k.includes('card') || k.includes('cvc') || k.includes('exp'))).toEqual([]);
  });
});

describe('claves fuera de la lista cerrada (RT-C3)', () => {
  const EXTRAS = ['card_number', 'cvv', 'cvc', 'card_exp', 'expiry', 'holder', 'user_id', 'customer_id', 'amount', 'total', 'price', 'status', 'lines', 'delivery', 'order_id', 'card_token', '_method', 'items', 'role'];

  test.each(EXTRAS)('«%s» → inválido, listada en extra y sin devolver su valor', (key) => {
    const out = bad({ ...shippingForm(), [key]: SENTINEL_VALUE });
    expect(out.extra).toEqual([key]);
    expect(JSON.stringify(out)).not.toContain(SENTINEL_VALUE);
  });

  test('un número de tarjeta o un CVC enviados con otro nombre nunca salen en el resultado', () => {
    const out = bad({ ...shippingForm(), card_number: PAN_DIGITS, cvv: CVC_VALUE, card_exp: '12/30' });
    expect(out.extra.sort()).toEqual(['card_exp', 'card_number', 'cvv']);
    const dump = JSON.stringify(out);
    [PAN_DIGITS, CVC_VALUE, '12/30'].forEach((v) => expect(dump).not.toContain(v));
  });

  test('varias claves extra: todas listadas, una vez', () => {
    const data = formOf(shippingForm());
    data.append('zeta', SENTINEL_VALUE);
    data.append('zeta', SENTINEL_VALUE);
    data.append('alfa', SENTINEL_VALUE);
    expect([...(parseCheckout(data) as { extra: string[] }).extra].sort()).toEqual(['alfa', 'zeta']);
  });

  test.each(['Recipient_Name', ' phone', 'phone ', 'RECIPIENT_NAME', '__proto__', 'constructor', 'toString', 'delivery.phone', 'phone[]'])('la clave «%s» (variante o peligrosa) es extra', (key) => {
    const out = bad({ ...shippingForm(), [key]: SENTINEL_VALUE });
    expect(out.extra).toContain(key);
  });

  test('una clave permitida repetida (dos valores) es extra', () => {
    const data = formOf(shippingForm());
    data.append('recipient_name', 'Otro Nombre');
    const out = parseCheckout(data);
    expect(out.ok).toBe(false);
    expect((out as { extra: string[] }).extra).toContain('recipient_name');
  });

  test('un archivo en una clave permitida es extra', () => {
    const data = formOf(without(shippingForm(), 'recipient_name'));
    data.append('recipient_name', new File([SENTINEL_VALUE], 'x.txt', { type: 'text/plain' }));
    const out = parseCheckout(data);
    expect(out.ok).toBe(false);
    expect((out as { extra: string[] }).extra).toContain('recipient_name');
    expect(JSON.stringify(out)).not.toContain(SENTINEL_VALUE);
  });

  test.each([['pay'], ['delete'], [''], ['CONFIRM'], ['confirm '.repeat(TWO)]])('_action «%s» distinta de confirm no es una entrada válida', (action) => {
    expect(parse(shippingForm({ _action: action })).ok).toBe(false);
  });

  test('_action ausente no es una entrada válida', () => {
    expect(parse(without(shippingForm(), '_action')).ok).toBe(false);
  });
});

describe('claves de idempotencia', () => {
  test('UUID válidos se conservan', () => {
    const out = good(shippingForm());
    expect([out.orderKey, out.payKey]).toEqual([uuidA, uuidB]);
  });

  test.each([['abc'], [''], ['not-a-uuid'], [`${uuidA}x`], [uuidA.replaceAll('-', '')], ['<script>'], ['../..']])('«%s» no es UUID: se genera una nueva', (junk) => {
    const out = good(shippingForm({ order_key: junk, pay_key: junk }));
    [out.orderKey, out.payKey].forEach((k) => {
      expect(k).toMatch(UUID_SHAPE);
      expect(k).not.toBe(junk);
    });
  });

  test('ausentes: se generan dos UUID válidos y distintos entre sí y en cada llamada', () => {
    const a = good(without(shippingForm(), 'order_key', 'pay_key'));
    const b = good(without(shippingForm(), 'order_key', 'pay_key'));
    expect(a.orderKey).toMatch(UUID_SHAPE);
    expect(a.payKey).toMatch(UUID_SHAPE);
    expect(a.orderKey).not.toBe(a.payKey);
    expect([a.orderKey, a.payKey]).not.toEqual([b.orderKey, b.payKey]);
  });

  test('con errores, las claves recibidas se conservan para volver a pintar (la misma clave en cada reenvío)', () => {
    const out = bad(shippingForm({ recipient_name: '' }));
    expect(out.values.order_key ?? uuidA).toBe(uuidA);
    expect(out.values.pay_key ?? uuidB).toBe(uuidB);
  });
});

describe('values y errores al fallar', () => {
  test('values conserva lo escrito (sin recortar nada más) de los campos de entrega', () => {
    const out = bad(shippingForm({ district: '' }));
    expect(out.values).toMatchObject({ delivery_method: 'shipping', recipient_name: 'Ana Díaz', phone: '+51987654321', department: 'Lima', province: 'Lima', address_line: 'Av. Larco 123' });
    expect(out.errors.district).toEqual(expect.any(String));
    expect(Object.keys(out.errors)).toEqual(['district']);
  });

  test('un texto hostil se devuelve como dato (la página lo escapa) y nunca se ejecuta aquí', () => {
    const hostile = '<script>alert(1)</script>';
    const out = bad(shippingForm({ recipient_name: hostile, district: '' }));
    expect(out.values.recipient_name).toBe(hostile);
  });

  test('en recojo con error, values no arrastra campos de dirección con datos', () => {
    const out = bad(pickupForm({ recipient_name: '', address_line: 'Av. Larco 123', department: 'Lima' }));
    ADDRESS.forEach((k) => expect(out.values[k] ?? '').toBe(''));
    expect(Object.keys(out.errors)).toEqual(['recipient_name']);
  });

  test('varios errores a la vez: uno por campo', () => {
    const out = bad(shippingForm({ recipient_name: '', phone: '', department: '', address_line: '' }));
    expect(Object.keys(out.errors).sort()).toEqual(['address_line', 'department', 'phone', 'recipient_name']);
  });
});
