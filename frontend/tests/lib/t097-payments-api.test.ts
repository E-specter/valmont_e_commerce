import { describe, expect, test } from 'vitest';
import { ApiError } from '../../src/lib/api/http';
import { gatewayUnavailable, getOrderPayments, payOrder, paymentConflict } from '../../src/lib/api/payments';
import {
  FAILURE_CODES,
  HOSTILE_ID,
  HTTP,
  ORDER_STATUSES,
  REMOVE,
  apiError,
  attemptBody,
  cleanQuery,
  expectInvalidResponse,
  expectRejectedBeforeCall,
  expectSafeId,
  headerOf,
  keysOf,
  money,
  mutate,
  orderId,
  orderPaymentsBody,
  recorder,
  settle,
  uuidA,
  uuidB,
  wire,
} from '../helpers/purchase-api';
import { snippetDiagnostics } from '../helpers/ts-snippet';

// T-097 · lib/api/payments.ts (STATUS ui §11.5.3, CP-2, RT-C11; payments SPEC §7, CA-PAYMENTS-17).
// Lo más importante: la capa de red solo conoce los 4 últimos dígitos. Número, vencimiento y CVC no existen para ella.
const ONE = 1;
const TWO = 2;
const FOUR = 4;
const THREE = 3;
const NL = '\n';
const FIVE = 5;
const MAX_ATTEMPTS = 5;
const LAST4 = '4242';
const NUMERIC_LAST4 = 4242;
const PATH = `/payments/orders/${orderId}/attempts`;
// Valores falsos de tarjeta: ninguno puede aparecer jamás en una petición ni en un error.
const PAN = '4111111111111111';
const PAN_SPACED = '4111 1111 1111 1111';
const PAN_DASHED = '4111-1111-1111-1111';
const CVC = '737';
const EXPIRY = '12/30';
const CARD_VALUES = [PAN, PAN_SPACED, PAN_DASHED, EXPIRY];
const CARD_NAMES = ['card_number', 'cardnumber', 'number', 'cvc', 'cvv', 'cvn', 'security_code', 'exp', 'expiry', 'expiration', 'exp_month', 'exp_year', 'card_exp', 'holder', 'pan'];

type PayArgs = { last4: unknown; key: unknown; id: unknown };
const OK_ARGS: PayArgs = { last4: LAST4, key: uuidA, id: orderId };
// Los argumentos se sustituyen con `...over`: un `undefined` explícito llega tal cual (no se rellena con un valor por defecto).
const pay = (t: Parameters<typeof payOrder>[0], over: Partial<PayArgs> = {}) => {
  const a = { ...OK_ARGS, ...over };
  return payOrder(t, a.id as string, a.key as string, a.last4 as string);
};
const wireText = (v: unknown) => JSON.stringify(v);

describe('payOrder: petición', () => {
  test('POST /payments/orders/{id}/attempts con Idempotency-Key y cuerpo exactamente {card_last4}', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    await payOrder(transport, orderId, uuidA, LAST4);
    expect(seen).toHaveLength(ONE);
    expect(seen[0]).toMatchObject({ method: 'POST', path: PATH });
    expect(headerOf(seen[0], 'idempotency-key')).toBe(uuidA);
    expect(wire(seen[0].body)).toEqual({ card_last4: LAST4 });
    expect(keysOf(seen[0].body)).toEqual(['card_last4']);
    expect(cleanQuery(seen[0].query)).toEqual({});
  });

  test.each(['0000', '0042', '9999', '1234'])('los 4 dígitos %s viajan como texto, con los ceros a la izquierda', async (last4) => {
    const { transport, last } = recorder(() => attemptBody());
    await payOrder(transport, orderId, uuidA, last4);
    expect(wire(last().body)).toEqual({ card_last4: last4 });
  });

  test('la clave es la que pasa el llamador: dos pagos con claves distintas llevan cabeceras distintas', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    await payOrder(transport, orderId, uuidA, LAST4);
    await payOrder(transport, orderId, uuidB, LAST4);
    expect(headerOf(seen[0], 'idempotency-key')).toBe(uuidA);
    expect(headerOf(seen[ONE], 'idempotency-key')).toBe(uuidB);
  });

  test('un reintento con la misma clave reenvía la misma cabecera (no la renueva)', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    await payOrder(transport, orderId, uuidA, LAST4);
    await payOrder(transport, orderId, uuidA, LAST4);
    expect(headerOf(seen[0], 'idempotency-key')).toBe(headerOf(seen[ONE], 'idempotency-key'));
  });

  test('sin credenciales ni cookies propias: las pone el transporte', async () => {
    const { transport, last } = recorder(() => attemptBody());
    await payOrder(transport, orderId, uuidA, LAST4);
    expect(headerOf(last(), 'authorization')).toBeUndefined();
    expect(headerOf(last(), 'cookie')).toBeUndefined();
  });

  test('el id de pedido va codificado en la ruta y no escapa de /payments/orders', async () => {
    const e = await expectRejectedBeforeCall((t) => pay(t, { id: HOSTILE_ID }));
    expect(e.message).not.toContain(HOSTILE_ID);
  });
});

describe('payOrder: lo que NUNCA viaja (CA-PAYMENTS-17, RT-C11)', () => {
  test('un parámetro de más con número, CVC y vencimiento se ignora: el cuerpo sigue siendo {card_last4}', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    const hostile = payOrder as unknown as (...a: unknown[]) => Promise<unknown>;
    await hostile(transport, orderId, uuidA, LAST4, { card_number: PAN, cvc: CVC, card_exp: EXPIRY, number: PAN, cvv: CVC, expiry: EXPIRY });
    expect(keysOf(wire(seen[0].body))).toEqual(['card_last4']);
    const text = wireText(seen);
    [...CARD_VALUES, CVC].forEach((v) => expect(text, v).not.toContain(v));
  });

  test.each(CARD_NAMES)('el cuerpo no tiene un campo llamado %s', async (name) => {
    const { transport, last } = recorder(() => attemptBody());
    const hostile = payOrder as unknown as (...a: unknown[]) => Promise<unknown>;
    await hostile(transport, orderId, uuidA, LAST4, { [name]: PAN });
    expect(wire(last().body)).not.toHaveProperty(name);
    expect(keysOf(wire(last().body))).toEqual(['card_last4']);
  });

  test.each([
    ['número completo de 16 dígitos', PAN],
    ['número con espacios', PAN_SPACED],
    ['número con guiones', PAN_DASHED],
    ['CVC de 3 dígitos', CVC],
    ['vencimiento MM/AA', EXPIRY],
    ['5 dígitos', '42424'],
    ['3 dígitos', '424'],
  ])('card_last4 = %s → invalid_request, sin llamar y sin repetir el valor en el error', async (_n, value) => {
    const e = await expectRejectedBeforeCall((t) => pay(t, { last4: value }));
    expect(e.message).not.toContain(value);
    expect(JSON.stringify(e)).not.toContain(value);
    expect(String(e.details ?? '')).not.toContain(value);
  });

  test.each([
    ['letras', 'abcd'],
    ['vacío', ''],
    ['un espacio al inicio', ' 4242'],
    ['un espacio al final', '4242 '],
    ['salto de línea final', '4242\n'],
    ['un salto de línea dentro', '42\n42'],
    ['con signo', '+424'],
    ['negativo', '-424'],
    ['decimal', '42.4'],
    ['notación científica', '4e12'],
    ['hexadecimal', '0x12'],
    ['dígitos de ancho completo', '４２４２'],
    ['dígitos arábigo-índicos', '٤٢٤٢'],
    ['dígitos con ceros de ancho cero', '42​42'],
    ['número', NUMERIC_LAST4],
    ['nulo', null],
    ['indefinido', undefined],
    ['arreglo', ['4242']],
    ['booleano', true],
  ])('card_last4 inválido (%s) → invalid_request y no llama', async (_n, value) => {
    await expectRejectedBeforeCall((t) => pay(t, { last4: value }));
  });

  test('un objeto que se convierte en "4242" no puede colar otros campos: se rechaza o viaja como texto', async () => {
    const smuggler = { toString: () => LAST4, card_number: PAN, cvc: CVC, card_exp: EXPIRY };
    const { transport, seen } = recorder(() => attemptBody());
    const out = await settle(() => pay(transport, { last4: smuggler }));
    if (!out.ok) {
      expect((out.error as ApiError).code).toBe('invalid_request');
      expect(seen).toHaveLength(0);
      return;
    }
    expect(wire(seen[0].body)).toEqual({ card_last4: LAST4 });
    [...CARD_VALUES, CVC].forEach((v) => expect(wireText(seen), v).not.toContain(v));
  });

  test('una cadena envuelta en String() (objeto) no se serializa con otra forma', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    const out = await settle(() => pay(transport, { last4: new String(LAST4) }));
    if (!out.ok) return expect(seen).toHaveLength(0);
    expect(wire(seen[0].body)).toEqual({ card_last4: LAST4 });
  });

  test('sin PAN: el número no aparece en ninguna parte de la petición', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    await pay(transport);
    CARD_VALUES.forEach((v) => expect(wireText(seen), v).not.toContain(v));
    expect(wireText(seen)).not.toContain(CVC);
  });

  test('ninguna petición lleva más de 4 dígitos seguidos fuera de los UUID (no cabe un número de tarjeta)', async () => {
    const { transport, seen } = recorder(() => attemptBody());
    await pay(transport);
    const withoutUuids = wireText(seen).replaceAll(orderId, '').replaceAll(uuidA, '');
    const isDigit = (ch: string) => ch >= '0' && ch <= '9';
    const { longest } = [...withoutUuids].reduce((acc, ch) => {
      const run = isDigit(ch) ? acc.run + ONE : 0;
      return { run, longest: Math.max(acc.longest, run) };
    }, { run: 0, longest: 0 });
    expect(longest).toBeLessThanOrEqual(FOUR);
  });
});

const BAD_KEYS: [string, unknown][] = [
  ['vacía', ''],
  ['texto libre', 'not-a-uuid'],
  ['36 caracteres no hexadecimales', 'zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz'],
  ['UUID con salto de línea final', `${uuidA}\n`],
  ['UUID más inyección de cabecera', `${uuidA}\r\nX-Evil: 1`],
  ['UUID con espacio inicial', ` ${uuidA}`],
  ['UUID con un carácter de más', `${uuidA}0`],
  ['nulo', null],
  ['indefinido', undefined],
  ['objeto', { id: uuidA }],
];
const BAD_ORDER_IDS: [string, unknown][] = [
  ['vacío', ''],
  ['texto libre', 'abc'],
  ['recorrido de ruta', '../x'],
  ['UUID más segmento de ruta', `${orderId}/../x`],
  ['UUID con consulta', `${orderId}?x=1`],
  ['UUID con salto de línea', `${orderId}\n`],
  ['nulo', null],
  ['indefinido', undefined],
];

describe('payOrder: validación de la clave y del pedido', () => {
  test.each(BAD_KEYS)('clave %s → invalid_request y no llama', async (_n, key) => {
    await expectRejectedBeforeCall((t) => pay(t, { key }));
  });

  test.each(BAD_ORDER_IDS)('pedido %s → invalid_request y no llama', async (_n, id) => {
    await expectRejectedBeforeCall((t) => pay(t, { id }));
  });

  test('una clave en mayúsculas es válida y viaja sin cambios', async () => {
    const upper = uuidA.toUpperCase();
    const { transport, last } = recorder(() => attemptBody());
    await payOrder(transport, orderId, upper, LAST4);
    expect(headerOf(last(), 'idempotency-key')).toBe(upper);
  });

  test('un objeto con toString() de UUID no se usa como clave ni como id (se rechaza o viaja como texto)', async () => {
    const asKey = { toString: () => uuidA };
    const { transport, seen } = recorder(() => attemptBody());
    const out = await settle(() => pay(transport, { key: asKey, id: asKey }));
    if (!out.ok) return expect(seen).toHaveLength(0);
    expect(typeof headerOf(seen[0], 'idempotency-key')).toBe('string');
    expect(typeof seen[0].path).toBe('string');
  });
});

describe('payOrder: resultado', () => {
  test('un intento aprobado trae failure_code: null y se devuelve tal cual', async () => {
    const body = attemptBody();
    const { transport } = recorder(() => body);
    const r = await payOrder(transport, orderId, uuidA, LAST4);
    expect(r).toEqual(body);
    expect(r.failure_code).toBeNull();
  });

  test.each(FAILURE_CODES)('un intento rechazado (%s) es un resultado, no una excepción', async (code) => {
    const body = attemptBody({ status: 'rejected', failure_code: code });
    const { transport } = recorder(() => body);
    const out = await settle(() => payOrder(transport, orderId, uuidA, LAST4));
    expect(out).toEqual({ ok: true, value: body });
  });

  test('un rechazo no trae card_last4 distinto del enviado (solo 4 dígitos en la respuesta)', async () => {
    const { transport } = recorder(() => attemptBody({ status: 'rejected', failure_code: 'card_declined' }));
    const r = await payOrder(transport, orderId, uuidA, LAST4);
    expect(r.card_last4).toBe(LAST4);
  });
});

const attempt = attemptBody();
const BAD_ATTEMPTS: [string, unknown][] = [
  ['status desconocido', mutate(attempt, ['status'], 'bogus')],
  ['status ausente', mutate(attempt, ['status'], REMOVE)],
  ['status en otra grafía', mutate(attempt, ['status'], 'APPROVED')],
  ['failure_code desconocido en un rechazo', mutate(attempt, ['status'], 'rejected')],
  ['failure_code fuera de la unión', mutate(mutate(attempt, ['status'], 'rejected'), ['failure_code'], 'gateway_unavailable')],
  ['amount.amount no numérico', mutate(attempt, ['amount', 'amount'], 'x')],
  ['amount ausente', mutate(attempt, ['amount'], REMOVE)],
  ['amount.currency distinta de PEN', mutate(attempt, ['amount', 'currency'], 'USD')],
  ['respuesta nula', null],
  ['respuesta sin cuerpo', undefined],
  ['respuesta de texto', 'ok'],
  ['respuesta es un arreglo', []],
];

describe('payOrder: forma de la respuesta (RT-C5)', () => {
  test.each(BAD_ATTEMPTS)('%s → ApiError(0, invalid_response)', async (_n, reply) => {
    await expectInvalidResponse((t) => pay(t), reply);
  });
});

describe('getOrderPayments', () => {
  test('GET /payments/orders/{id}/attempts sin cuerpo, sin consulta y sin Idempotency-Key', async () => {
    const { transport, last } = recorder(() => orderPaymentsBody());
    await getOrderPayments(transport, orderId);
    expect(last()).toMatchObject({ method: 'GET', path: PATH });
    expect(last().body).toBeUndefined();
    expect(cleanQuery(last().query)).toEqual({});
    expect(headerOf(last(), 'idempotency-key')).toBeUndefined();
  });

  test('devuelve los intentos del servidor tal cual', async () => {
    const body = orderPaymentsBody();
    const { transport } = recorder(() => body);
    await expect(getOrderPayments(transport, orderId)).resolves.toEqual(body);
  });

  test('un pedido sin intentos y sin permiso de pago es válido', async () => {
    const body = orderPaymentsBody({ attempts: [], can_pay: false, attempts_left: 0 });
    const { transport } = recorder(() => body);
    await expect(getOrderPayments(transport, orderId)).resolves.toEqual(body);
  });

  test('el id hostil no escapa de /payments/orders (se rechaza o va codificado)', async () => {
    await expectSafeId((t, id) => getOrderPayments(t, id), '/payments/orders/', '/attempts', HOSTILE_ID);
  });

  const base = orderPaymentsBody();
  test.each([
    ['attempts ausente', mutate(base, ['attempts'], REMOVE)],
    ['attempts nulo', mutate(base, ['attempts'], null)],
    ['attempts es un objeto', mutate(base, ['attempts'], {})],
    ['attempts_left no numérico', mutate(base, ['attempts_left'], 'x')],
    ['attempts_left ausente', mutate(base, ['attempts_left'], REMOVE)],
    ['can_pay ausente', mutate(base, ['can_pay'], REMOVE)],
    ['un intento con status desconocido', mutate(base, ['attempts', 0, 'status'], 'bogus')],
    ['un intento con importe no numérico', mutate(base, ['attempts', 0, 'amount', 'amount'], 'x')],
    ['un intento nulo', mutate(base, ['attempts', 0], null)],
    ['respuesta nula', null],
    ['respuesta de texto', 'ok'],
  ])('%s → ApiError(0, invalid_response)', async (_n, reply) => {
    await expectInvalidResponse((t) => getOrderPayments(t, orderId), reply);
  });
});

describe('paymentConflict', () => {
  test.each(ORDER_STATUSES)('order_not_payable con status %s devuelve {status}', (status) => {
    expect(paymentConflict(apiError(HTTP.conflict, 'order_not_payable', { status }))).toEqual({ code: 'order_not_payable', status });
  });

  test('order_already_paid e idempotency_key_reused se reconocen sin details', () => {
    expect(paymentConflict(apiError(HTTP.conflict, 'order_already_paid'))).toEqual({ code: 'order_already_paid' });
    expect(paymentConflict(apiError(HTTP.conflict, 'idempotency_key_reused'))).toEqual({ code: 'idempotency_key_reused' });
  });

  test('too_many_attempts trae max', () => {
    expect(paymentConflict(apiError(HTTP.conflict, 'too_many_attempts', { max: MAX_ATTEMPTS }))).toEqual({ code: 'too_many_attempts', max: MAX_ATTEMPTS });
  });

  test.each([
    ['401', apiError(HTTP.unauthorized, 'unauthorized')],
    ['401 con un código de 409', apiError(HTTP.unauthorized, 'order_already_paid')],
    ['404', apiError(HTTP.notFound, 'not_found')],
    ['404 con un código de 409', apiError(HTTP.notFound, 'order_already_paid')],
    ['422', apiError(HTTP.invalid, 'validation_error', [{ loc: ['body', 'card_last4'], msg: 'x', type: 'string_pattern_mismatch' }])],
    ['422 con un código de 409', apiError(HTTP.invalid, 'too_many_attempts', { max: MAX_ATTEMPTS })],
    ['500', apiError(HTTP.server, 'internal_error')],
    ['500 con un código de 409', apiError(HTTP.server, 'idempotency_key_reused')],
    ['503 de la pasarela', apiError(HTTP.unavailable, 'payment_gateway_unavailable')],
    ['409 con código ajeno', apiError(HTTP.conflict, 'something_else')],
    ['409 de pedidos (not_cancellable)', apiError(HTTP.conflict, 'not_cancellable', { status: 'pagado' })],
    ['red', new ApiError(0, 'network', 'sin conexión')],
  ])('devuelve null con %s', (_n, e) => {
    expect(paymentConflict(e)).toBeNull();
  });

  test.each([
    ['order_not_payable', null],
    ['order_not_payable', { status: 'bogus' }],
    ['order_not_payable', { status: '<script>' }],
    ['too_many_attempts', null],
    ['too_many_attempts', { max: '5' }],
  ])('%s con details mal formados (%j) no inventa datos', (code, details) => {
    const r = paymentConflict(apiError(HTTP.conflict, code, details)) as Record<string, unknown> | null;
    if (r === null) return;
    expect(r.code).toBe(code);
    if (r.status !== undefined) expect(ORDER_STATUSES).toContain(r.status);
    if (r.max !== undefined) expect(typeof r.max).toBe('number');
  });
});

describe('gatewayUnavailable', () => {
  test('verdadero solo con 503 payment_gateway_unavailable', () => {
    expect(gatewayUnavailable(apiError(HTTP.unavailable, 'payment_gateway_unavailable'))).toBe(true);
  });

  test.each([
    ['503 con otro código (auth_unavailable)', apiError(HTTP.unavailable, 'auth_unavailable')],
    ['503 sin código reconocible', apiError(HTTP.unavailable, 'invalid_response')],
    ['500 con el código de la pasarela', apiError(HTTP.server, 'payment_gateway_unavailable')],
    ['502 con el código de la pasarela', apiError(HTTP.server + TWO, 'payment_gateway_unavailable')],
    ['409', apiError(HTTP.conflict, 'order_already_paid')],
    ['401', apiError(HTTP.unauthorized, 'unauthorized')],
    ['red', new ApiError(0, 'network', 'sin conexión')],
    ['tiempo agotado', new ApiError(0, 'timeout', 'lento')],
  ])('falso con %s', (_n, e) => {
    expect(gatewayUnavailable(e)).toBe(false);
  });
});

// ---- la firma no acepta datos de tarjeta (prueba de tipos) ---------------------------------------------
describe('payOrder: la firma solo tiene 4 parámetros y el último es texto', () => {
  const HEAD = "import { payOrder } from './payments';\nimport type { Transport } from './http';\ndeclare const t: Transport;\ndeclare const id: string;\n";

  test('payOrder.length === 4 en ejecución', () => {
    expect(payOrder.length).toBe(FOUR);
  });

  test('la llamada correcta compila sin errores (la prueba de tipos no falla por otra causa)', () => {
    expect(snippetDiagnostics(`${HEAD}payOrder(t, id, id, '4242');\n`)).toEqual([]);
  });

  test.each([
    ['un quinto parámetro con datos de tarjeta', "payOrder(t, id, id, '4242', { card_number: '4111111111111111', cvc: '737', card_exp: '12/30' });"],
    ['un quinto parámetro con el CVC', "payOrder(t, id, id, '4242', '737');"],
    ['un objeto de tarjeta en lugar de los 4 dígitos', "payOrder(t, id, id, { number: '4111111111111111', cvc: '737', exp: '12/30' });"],
    ['un número en lugar de texto', 'payOrder(t, id, id, 4242);'],
    ['sin los 4 dígitos', 'payOrder(t, id, id);'],
  ])('no compila con %s', (_n, call) => {
    const d = snippetDiagnostics(`${HEAD}${call}\n`);
    expect(d.length, `se esperaba un error de tipos para: ${call}`).toBeGreaterThan(0);
  });

  test('Parameters<typeof payOrder> es [Transport, string, string, string]: el último no es any ni unión', () => {
    const lines = [
      "const n: Parameters<typeof payOrder>['length'] = 4;", // válida
      "const last: Parameters<typeof payOrder>[3] = 'abcd';", // válida
      'const bad1: Parameters<typeof payOrder>[3] = 5;',
      "const bad2: Parameters<typeof payOrder>[3] = { cvc: '737' };",
      "const bad3: Parameters<typeof payOrder>['length'] = 5;",
    ];
    const failing = snippetDiagnostics(`${HEAD}${lines.join(NL)}${NL}`).map((d) => d.line);
    const first = HEAD.split(NL).length;
    // Fallan las tres últimas líneas; las dos primeras compilan.
    expect(failing.sort()).toEqual([first + TWO, first + THREE, first + FOUR]);
  });

  test('PaymentAttempt y OrderPayments no tienen campos de número, vencimiento ni CVC', () => {
    // Una sola compilación: una línea por nombre y por tipo; cada línea debe dar error ("la propiedad no existe").
    const head = ["import type { PaymentAttempt, OrderPayments } from './payments';", 'declare const a: PaymentAttempt;', 'declare const o: OrderPayments;', ''].join(NL);
    const names = CARD_NAMES.filter((n) => n !== 'number');
    const probes = names.flatMap((n) => [`void a.${n};`, `void o.${n};`]);
    const failing = new Set(snippetDiagnostics(`${head}${probes.join(NL)}${NL}`).map((d) => d.line));
    const firstLine = head.split(NL).length;
    const exists = probes.filter((_p, i) => !failing.has(firstLine + i));
    expect(exists, 'campos que existen y no deberían').toEqual([]);
  });
});

// Una prueba más de tipos, vigilada también por `npm run check` (astro check incluye tests/).
const typedGuard = async () => {
  const { transport } = recorder();
  // @ts-expect-error un quinto parámetro con datos de tarjeta no existe
  await payOrder(transport, orderId, uuidA, LAST4, { card_number: PAN });
  // @ts-expect-error el último parámetro es el texto de 4 dígitos, no un objeto de tarjeta
  await payOrder(transport, orderId, uuidA, { number: PAN, cvc: CVC });
  // @ts-expect-error los 4 dígitos son obligatorios
  await payOrder(transport, orderId, uuidA);
};
test('las llamadas con datos de tarjeta fallan en tiempo de compilación (ver @ts-expect-error de este archivo)', () => {
  expect(typeof typedGuard).toBe('function');
  expect(FIVE).toBe(MAX_ATTEMPTS);
  expect(money(ONE).currency).toBe('PEN');
});
