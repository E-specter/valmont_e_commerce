import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type ts from 'typescript';
import { describe, expect, test } from 'vitest';
import * as cart from '../../src/lib/api/cart';
import * as orders from '../../src/lib/api/orders';
import * as payments from '../../src/lib/api/payments';
import * as wishlist from '../../src/lib/api/wishlist';
import {
  exportedType,
  fnSignature,
  fromSchema,
  fromType,
  keysOfShape,
  list,
  load,
  rec,
  requiredOfShape,
  resolveRef,
  type Rec,
  type Shape,
  type Spec,
} from '../helpers/openapi-shape';
import { HOSTILE_ID, PICKUP, SHIPPING, headerOf, orderId, productId, recorder, uuidA, wire, cleanQuery, ORDER_STATUSES } from '../helpers/purchase-api';

// T-061 · T-081 · T-097 · contrato: los tipos y las llamadas de lib/api/{cart,wishlist,orders,payments}.ts frente al OpenAPI (api-contract-review §6).
//   - Siempre contra una copia recortada: tests/helpers/fixtures/openapi-purchase.json (leída de /openapi.json el 2026-11-28).
//   - Además, contra http://127.0.0.1:8000/openapi.json si el backend está levantado.
const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(readFileSync(join(HERE, '../helpers/fixtures/openapi-purchase.json'), 'utf8')) as Spec;
const LIVE_URL = 'http://127.0.0.1:8000/openapi.json';
const LIVE_TIMEOUT_MS = 3000;
const PREFIX = '/api/v1';
const PAGE_TWO = 2;
const MAX_STATUS = 8;
const MAX_PAGE_SIZE = 50;
const MAX_PAGE = 1000;
const MAX_QTY = 5;
const UUID_LEN = 36;
const THREE = 3;
const CHANGES_ARG = 2;
const NUMERIC_LAST4 = 4242;
const CONFLICT = 409;
const UNAVAILABLE = 503;

const live: Spec | null = await fetch(LIVE_URL, { signal: AbortSignal.timeout(LIVE_TIMEOUT_MS) })
  .then((r) => (r.ok ? ((r.json() as unknown) as Promise<Spec>) : null))
  .catch(() => null);

const suites: [string, Spec][] = [['fixture (copia de /openapi.json, 2026-11-28)', FIXTURE]];
if (live) suites.push(['OpenAPI en vivo (127.0.0.1:8000)', live]);

// ---- validador mínimo de valores contra un esquema OpenAPI (solo lo que usan estos contratos) -----------------------
// Aplica un patrón del esquema: '^[0-9]{4}$' acepta '4242' y rechaza '42424'.
// https://regex101.com/?regex=%5E%5B0-9%5D%7B4%7D%24&testString=4242%0A42424
const matchesPattern = (pattern: string, text: string): boolean => new RegExp(pattern).test(text);

function validate(spec: Spec, schema: unknown, value: unknown, at = '$'): string[] {
  const s = resolveRef(spec, schema);
  if (s.oneOf) {
    const d = rec(s.discriminator);
    const tag = String(rec(value)[String(d.propertyName)]);
    const target = rec(d.mapping)[tag];
    return target ? validate(spec, { $ref: target }, value, at) : [`${at}: ${tag} no está en el mapping`];
  }
  if (s.anyOf) return list(s.anyOf).some((x) => validate(spec, x, value, at).length === 0) ? [] : [`${at}: ninguna rama de anyOf acepta ${JSON.stringify(value)}`];
  if (value === null) return s.type === 'null' ? [] : [`${at}: nulo no permitido`];
  if (s.const !== undefined && value !== s.const) return [`${at}: debe ser ${String(s.const)}`];
  if (s.enum && !list(s.enum).includes(value)) return [`${at}: ${String(value)} no está en el enum`];
  const type = String(s.type);
  if (type === 'string') {
    if (typeof value !== 'string') return [`${at}: no es texto`];
    const text: string = value;
    return [
      typeof s.maxLength === 'number' && text.length > s.maxLength ? `${at}: excede maxLength` : '',
      typeof s.minLength === 'number' && text.length < s.minLength ? `${at}: menor que minLength` : '',
      typeof s.pattern === 'string' && !matchesPattern(s.pattern, text) ? `${at}: no cumple el patrón ${s.pattern}` : '',
    ].filter(Boolean);
  }
  if (type === 'integer') {
    if (typeof value !== 'number' || !Number.isInteger(value)) return [`${at}: no es entero`];
    return [
      typeof s.minimum === 'number' && value < s.minimum ? `${at}: menor que minimum` : '',
      typeof s.maximum === 'number' && value > s.maximum ? `${at}: mayor que maximum` : '',
    ].filter(Boolean);
  }
  if (type === 'boolean') return typeof value === 'boolean' ? [] : [`${at}: no es booleano`];
  if (type === 'array') {
    if (!Array.isArray(value)) return [`${at}: no es un arreglo`];
    const tooMany = typeof s.maxItems === 'number' && value.length > s.maxItems ? [`${at}: excede maxItems`] : [];
    return [...tooMany, ...value.flatMap((v, i) => validate(spec, s.items, v, `${at}[${i}]`))];
  }
  if (type === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) return [`${at}: no es un objeto`];
    const obj = value as Rec;
    const props = rec(s.properties);
    const missing = (list(s.required) as string[]).filter((k) => !(k in obj)).map((k) => `${at}: falta ${k}`);
    const extra = s.additionalProperties === false ? Object.keys(obj).filter((k) => !(k in props)).map((k) => `${at}: clave ajena ${k}`) : [];
    const inner = Object.entries(obj).filter(([k]) => k in props).flatMap(([k, v]) => validate(spec, props[k], v, `${at}.${k}`));
    return [...missing, ...extra, ...inner];
  }
  return [`${at}: tipo no soportado ${type}`];
}

type Call = {
  name: string;
  run: (t: ReturnType<typeof recorder>['transport']) => Promise<unknown>;
  method: string;
  template: string;
  body?: string; // nombre del esquema del cuerpo
};
const PRODUCT_ID = productId;
const CALLS: Call[] = [
  { name: 'getCart', run: (t) => cart.getCart(t), method: 'get', template: '/cart' },
  { name: 'addToCart', run: (t) => cart.addToCart(t, PRODUCT_ID, THREE), method: 'post', template: '/cart/items', body: 'CartItemIn' },
  { name: 'updateCartItem (cantidad y selección)', run: (t) => cart.updateCartItem(t, PRODUCT_ID, { quantity: MAX_QTY, selected: false }), method: 'patch', template: '/cart/items/{product_id}', body: 'CartItemUpdateIn' },
  { name: 'updateCartItem (solo selección)', run: (t) => cart.updateCartItem(t, PRODUCT_ID, { selected: true }), method: 'patch', template: '/cart/items/{product_id}', body: 'CartItemUpdateIn' },
  { name: 'removeFromCart', run: (t) => cart.removeFromCart(t, PRODUCT_ID), method: 'delete', template: '/cart/items/{product_id}' },
  { name: 'getWishlist', run: (t) => wishlist.getWishlist(t), method: 'get', template: '/wishlist' },
  { name: 'addToWishlist', run: (t) => wishlist.addToWishlist(t, PRODUCT_ID), method: 'post', template: '/wishlist/items', body: 'WishlistItemIn' },
  { name: 'removeFromWishlist', run: (t) => wishlist.removeFromWishlist(t, PRODUCT_ID), method: 'delete', template: '/wishlist/items/{product_id}' },
  { name: 'createOrder (envío)', run: (t) => orders.createOrder(t, uuidA, SHIPPING), method: 'post', template: '/orders', body: 'CreateOrderIn' },
  { name: 'createOrder (envío sin referencia)', run: (t) => orders.createOrder(t, uuidA, { ...SHIPPING, reference: undefined }), method: 'post', template: '/orders', body: 'CreateOrderIn' },
  { name: 'createOrder (recojo)', run: (t) => orders.createOrder(t, uuidA, PICKUP), method: 'post', template: '/orders', body: 'CreateOrderIn' },
  { name: 'listOrders', run: (t) => orders.listOrders(t, { status: ['pagado', 'en_preparacion'], page: PAGE_TWO, page_size: MAX_PAGE_SIZE }), method: 'get', template: '/orders' },
  { name: 'getOrder', run: (t) => orders.getOrder(t, orderId), method: 'get', template: '/orders/{order_id}' },
  { name: 'cancelOrder', run: (t) => orders.cancelOrder(t, orderId), method: 'post', template: '/orders/{order_id}/cancel' },
  { name: 'payOrder', run: (t) => payments.payOrder(t, orderId, uuidA, '4242'), method: 'post', template: '/payments/orders/{order_id}/attempts', body: 'PayOrderIn' },
  { name: 'getOrderPayments', run: (t) => payments.getOrderPayments(t, orderId), method: 'get', template: '/payments/orders/{order_id}/attempts' },
];

// Para cada operación: función del módulo, plantilla y qué esquema de respuesta declara.
const RETURNS: [file: string, fn: string, template: string, method: string][] = [
  ['cart.ts', 'getCart', '/cart', 'get'],
  ['cart.ts', 'addToCart', '/cart/items', 'post'],
  ['cart.ts', 'updateCartItem', '/cart/items/{product_id}', 'patch'],
  ['cart.ts', 'removeFromCart', '/cart/items/{product_id}', 'delete'],
  ['wishlist.ts', 'getWishlist', '/wishlist', 'get'],
  ['wishlist.ts', 'addToWishlist', '/wishlist/items', 'post'],
  ['wishlist.ts', 'removeFromWishlist', '/wishlist/items/{product_id}', 'delete'],
  ['orders.ts', 'createOrder', '/orders', 'post'],
  ['orders.ts', 'listOrders', '/orders', 'get'],
  ['orders.ts', 'getOrder', '/orders/{order_id}', 'get'],
  ['orders.ts', 'cancelOrder', '/orders/{order_id}/cancel', 'post'],
  ['payments.ts', 'payOrder', '/payments/orders/{order_id}/attempts', 'post'],
  ['payments.ts', 'getOrderPayments', '/payments/orders/{order_id}/attempts', 'get'],
];

const TYPES: [file: string, tsName: string, schemaName: string][] = [
  ['cart.ts', 'CartLineStatus', 'CartLineStatus'],
  ['cart.ts', 'CartItem', 'CartItemOut'],
  ['cart.ts', 'Cart', 'CartOut'],
  ['wishlist.ts', 'WishlistItem', 'WishlistItemOut'],
  ['wishlist.ts', 'Wishlist', 'WishlistOut'],
  ['orders.ts', 'OrderStatus', 'OrderStatus'],
  ['orders.ts', 'OrderLine', 'OrderLineOut'],
  ['orders.ts', 'OrderDelivery', 'DeliveryOut'],
  ['orders.ts', 'OrderHistoryEntry', 'HistoryEntryOut'],
  ['orders.ts', 'OrderSummary', 'OrderSummaryOut'],
  ['orders.ts', 'OrderDetail', 'OrderDetailOut'],
  ['payments.ts', 'FailureCode', 'FailureCode'],
  ['payments.ts', 'PaymentAttempt', 'PaymentAttemptOut'],
  ['payments.ts', 'OrderPayments', 'OrderPaymentsOut'],
];

const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const concretePath = (path: string) => path.replace(orderId, '{order_id}').replace(PRODUCT_ID, '{product_id}');

describe.each(suites)('contrato de la compra frente a %s', (_label, spec) => {
  const op = (template: string, method: string) => rec(rec(spec.paths[`${PREFIX}${template}`])[method]);
  const params = (template: string, method: string) => list(op(template, method).parameters).map(rec);
  const okSchema = (template: string, method: string) => {
    const r = rec(op(template, method).responses);
    return rec(rec(rec(r['200'] ?? r['201']).content)['application/json']).schema;
  };
  const requestSchema = (n: string) => spec.components.schemas[n];
  const schemaKeys = (n: string) => Object.keys(rec(requestSchema(n).properties)).sort();
  const schemaRequired = (n: string) => (list(requestSchema(n).required) as string[]).slice().sort();

  // --- tipos de respuesta -----------------------------------------------------------------------
  test.each(TYPES)('%s · tipo %s ≡ esquema %s (campos, obligatoriedad, nulabilidad, tipos y enums)', (file, tsName, schemaName) => {
    expect(fromType(file, exportedType(file, tsName))).toEqual(fromSchema(spec, ref(schemaName)));
  });

  test('los campos anulables del contrato siguen siendo anulables y obligatorios (no se estrechan)', () => {
    const item = fromType('cart.ts', exportedType('cart.ts', 'CartItem')) as Extract<Shape, { kind: 'object' }>;
    ['sku', 'image', 'availability', 'unit_price', 'original_price', 'discount_amount', 'subtotal'].forEach((f) => {
      expect(item.props[f].shape.nullable, f).toBe(true);
      expect(item.props[f].required, f).toBe(true);
    });
    const detail = fromType('orders.ts', exportedType('orders.ts', 'OrderDetail')) as Extract<Shape, { kind: 'object' }>;
    ['expires_at', 'estimated_delivery_on', 'paid_at', 'expires_in_seconds', 'refund'].forEach((f) => {
      expect(detail.props[f].shape.nullable, f).toBe(true);
      expect(detail.props[f].required, f).toBe(true);
    });
    const attempt = fromType('payments.ts', exportedType('payments.ts', 'PaymentAttempt')) as Extract<Shape, { kind: 'object' }>;
    expect(attempt.props.failure_code.shape.nullable).toBe(true);
  });

  test('OrderDetail no trae user_id, notas ni can_transition_to: eso es de administración', () => {
    const keys = keysOfShape(fromType('orders.ts', exportedType('orders.ts', 'OrderDetail')));
    ['user_id', 'note', 'actor_id', 'can_transition_to', 'recipient_name_admin'].forEach((k) => expect(keys, k).not.toContain(k));
    const history = keysOfShape(fromType('orders.ts', exportedType('orders.ts', 'OrderHistoryEntry')));
    expect(history).toEqual(['actor', 'at', 'from_status', 'status']);
  });

  // --- funciones: lo que devuelve cada una ---------------------------------------------------------
  test.each(RETURNS)('%s · %s devuelve lo que declara 200/201 de %s %s', (file, fn, template, method) => {
    expect(fnSignature(file, fn).awaited).toEqual(fromSchema(spec, okSchema(template, method)));
  });

  // --- consultas y cuerpos: nombres exactos --------------------------------------------------------
  test('las claves de consulta de listOrders ≡ parámetros de consulta de GET /orders (todos opcionales)', () => {
    const q = fromType('orders.ts', fnSignature('orders.ts', 'listOrders').paramType(1));
    const declared = params('/orders', 'get').filter((p) => p.in === 'query');
    expect(keysOfShape(q)).toEqual(declared.map((p) => String(p.name)).sort());
    expect(requiredOfShape(q)).toEqual([]);
    expect(declared.every((p) => p.required === false)).toBe(true);
  });

  test('límites de GET /orders: status ≤ 8 valores del enum, page ≤ 1000, page_size ≤ 50', () => {
    const byName = Object.fromEntries(params('/orders', 'get').map((p) => [String(p.name), rec(p.schema)]));
    const status = list(byName.status.anyOf).map(rec).find((x) => x.type === 'array') as Rec;
    expect(status.maxItems).toBe(MAX_STATUS);
    expect(fromSchema(spec, status.items)).toEqual({ kind: 'enum', values: [...ORDER_STATUSES].sort(), nullable: false });
    expect(byName.page.maximum).toBe(MAX_PAGE);
    expect(byName.page_size.maximum).toBe(MAX_PAGE_SIZE);
  });

  test('el cambio de updateCartItem ≡ CartItemUpdateIn (mismas claves, ninguna obligatoria)', () => {
    const changes = fromType('cart.ts', fnSignature('cart.ts', 'updateCartItem').paramType(CHANGES_ARG));
    expect(keysOfShape(changes)).toEqual(schemaKeys('CartItemUpdateIn'));
    expect(requiredOfShape(changes)).toEqual(schemaRequired('CartItemUpdateIn'));
  });

  test('DeliveryInput ≡ ShippingIn | PickupIn (mismas claves y obligatoriedad por modalidad)', () => {
    const { checker, source } = load('orders.ts');
    const t = exportedType('orders.ts', 'DeliveryInput') as ts.UnionType;
    expect(t.types, 'DeliveryInput es una unión de dos modalidades').toHaveLength(PAGE_TWO);
    const byMethod = Object.fromEntries(
      t.types.map((m) => {
        const tag = checker.getTypeOfSymbolAtLocation(m.getProperty('delivery_method')!, source) as ts.StringLiteralType;
        return [tag.value, fromType('orders.ts', m)];
      }),
    );
    expect(Object.keys(byMethod).sort()).toEqual(['pickup', 'shipping']);
    expect(keysOfShape(byMethod.shipping)).toEqual(schemaKeys('ShippingIn'));
    expect(requiredOfShape(byMethod.shipping)).toEqual(schemaRequired('ShippingIn'));
    expect(keysOfShape(byMethod.pickup)).toEqual(schemaKeys('PickupIn'));
    expect(requiredOfShape(byMethod.pickup)).toEqual(schemaRequired('PickupIn'));
  });

  test('las entradas del OpenAPI son cerradas (additionalProperties: false): una clave de más sería un 422', () => {
    ['CartItemIn', 'CartItemUpdateIn', 'WishlistItemIn', 'CreateOrderIn', 'ShippingIn', 'PickupIn', 'PayOrderIn'].forEach((n) => {
      expect(requestSchema(n).additionalProperties, n).toBe(false);
    });
  });

  // --- lo que cada función envía realmente -----------------------------------------------------------
  test.each(CALLS.map((c) => [c.name, c] as const))('%s envía el método, la ruta y los parámetros que declara el OpenAPI', async (_n, c) => {
    const { transport, last } = recorder();
    await c.run(transport).catch(() => undefined); // la respuesta vacía no importa: se comprueba lo enviado
    const sent = last();
    expect(sent.method.toLowerCase()).toBe(c.method);
    expect(concretePath(sent.path)).toBe(c.template);
    const operation = op(c.template, c.method);
    expect(Object.keys(operation).length, `${c.method} ${c.template} existe en el OpenAPI`).toBeGreaterThan(0);
    const declaredQuery = params(c.template, c.method).filter((p) => p.in === 'query').map((p) => String(p.name));
    expect(Object.keys(cleanQuery(sent.query)).filter((k) => !declaredQuery.includes(k))).toEqual([]);
    const responses = rec(operation.responses);
    expect(responses['401'], 'documenta 401').toBeDefined();
    expect(list(operation.security).length, 'exige autenticación').toBeGreaterThan(0);
  });

  test.each(CALLS.filter((c) => c.body).map((c) => [c.name, c] as const))('%s: el cuerpo enviado cumple el esquema (claves, tipos, límites y patrones)', async (_n, c) => {
    const { transport, last } = recorder();
    await c.run(transport).catch(() => undefined);
    expect(validate(spec, ref(c.body as string), wire(last().body))).toEqual([]);
  });

  test.each(CALLS.filter((c) => !c.body && c.method !== 'get').map((c) => [c.name, c] as const))('%s: la operación no declara cuerpo y no se envía ninguno', async (_n, c) => {
    const { transport, last } = recorder();
    await c.run(transport).catch(() => undefined);
    expect(rec(op(c.template, c.method)).requestBody).toBeUndefined();
    expect(last().body).toBeUndefined();
  });

  test('la consulta de listOrders cumple los parámetros del OpenAPI', async () => {
    const { transport, last } = recorder(() => ({ items: [], total: 0, page: 1, page_size: MAX_PAGE_SIZE }));
    await orders.listOrders(transport, { status: ['pagado', 'en_preparacion'], page: PAGE_TWO, page_size: MAX_PAGE_SIZE });
    const q = cleanQuery(last().query);
    const errors = params('/orders', 'get').flatMap((p) => (String(p.name) in q ? validate(spec, p.schema, q[String(p.name)], String(p.name)) : []));
    expect(errors).toEqual([]);
  });

  // --- idempotencia -----------------------------------------------------------------------------------
  const idemDeclared = (template: string, method: string) => params(template, method).find((p) => String(p.name).toLowerCase() === 'idempotency-key');

  test.each(CALLS.map((c) => [c.name, c] as const))('%s: envía Idempotency-Key si y solo si la operación la declara', async (_n, c) => {
    const { transport, last } = recorder();
    await c.run(transport).catch(() => undefined);
    const declared = idemDeclared(c.template, c.method);
    const sentValue = headerOf(last(), 'idempotency-key');
    expect(sentValue !== undefined).toBe(declared !== undefined);
    if (declared) {
      expect(declared.required).toBe(true);
      expect(validate(spec, declared.schema, sentValue)).toEqual([]);
      expect(sentValue).toHaveLength(UUID_LEN);
    }
  });

  test('solo crear pedido y pagar declaran Idempotency-Key en cart, wishlist, orders y payments (D-047)', () => {
    const withHeader = Object.entries(spec.paths)
      .filter(([path]) => /* cart, wishlist, orders (tienda) y payments */ ['/cart', '/wishlist', '/orders', '/payments'].some((p) => path.startsWith(`${PREFIX}${p}`) && !path.includes('/admin')))
      .flatMap(([path, ops]) =>
        Object.entries(rec(ops))
          .filter(([, o]) => list(rec(o).parameters).some((p) => String(rec(p).name).toLowerCase().includes('idempotency')))
          .map(([m]) => `${m} ${path.replace(PREFIX, '')}`),
      )
      .sort();
    expect(withHeader).toEqual(['post /orders', 'post /payments/orders/{order_id}/attempts']);
  });

  // --- pagos: solo 4 dígitos --------------------------------------------------------------------------
  test('PayOrderIn tiene una sola clave, card_last4, obligatoria y con el patrón ^[0-9]{4}$', () => {
    const schema = requestSchema('PayOrderIn');
    expect(schemaKeys('PayOrderIn')).toEqual(['card_last4']);
    expect(schemaRequired('PayOrderIn')).toEqual(['card_last4']);
    expect(rec(rec(schema.properties).card_last4).pattern).toBe('^[0-9]{4}$');
  });

  test('ningún esquema de pagos tiene campos de número, vencimiento ni CVC', () => {
    const banned = ['card_number', 'cardnumber', 'cvc', 'cvv', 'cvn', 'expiry', 'expiration', 'exp_month', 'exp_year', 'security_code'];
    const offenders = Object.entries(spec.components.schemas).flatMap(([name, s]) =>
      Object.keys(rec(s.properties)).filter((k) => banned.some((b) => k.toLowerCase().includes(b))).map((k) => `${name}.${k}`),
    );
    expect(offenders).toEqual([]);
  });

  test.each([
    ['4242', true],
    ['0000', true],
    ['4111111111111111', false],
    ['424', false],
    ['abcd', false],
    ['4242\n', false],
    [' 4242', false],
    ['４２４２', false],
    ['737', false],
  ])('el patrón del servidor para card_last4 %j da %s: es el mismo criterio que aplica el cliente', (value, ok) => {
    const errors = validate(spec, rec(requestSchema('PayOrderIn').properties).card_last4, value);
    expect(errors.length === 0).toBe(ok);
  });

  test('el validador de esquemas de esta prueba rechaza claves ajenas y números (control negativo)', () => {
    expect(validate(spec, ref('PayOrderIn'), { card_last4: '4242', cvc: '737' })).not.toEqual([]);
    expect(validate(spec, ref('PayOrderIn'), { card_last4: NUMERIC_LAST4 })).not.toEqual([]);
    expect(validate(spec, ref('CartItemUpdateIn'), { quantity: MAX_QTY + 1 })).not.toEqual([]);
    expect(validate(spec, ref('CreateOrderIn'), { delivery: { ...PICKUP, address_line: 'x' } })).not.toEqual([]);
  });

  // --- errores documentados ----------------------------------------------------------------------------
  test.each([
    ['/cart/items', 'post', CONFLICT, ['quantity_limit', 'out_of_stock', 'insufficient_stock', 'cart_full']],
    ['/cart/items/{product_id}', 'patch', CONFLICT, ['quantity_limit', 'out_of_stock', 'insufficient_stock', 'cart_full']],
    ['/wishlist/items', 'post', CONFLICT, ['wishlist_full']],
    ['/orders', 'post', CONFLICT, ['empty_selection', 'checkout_blocked', 'insufficient_stock', 'too_many_pending_orders', 'pickup_unavailable', 'idempotency_conflict', 'birth_date_required', 'underage']],
    ['/orders/{order_id}/cancel', 'post', CONFLICT, ['not_cancellable']],
    ['/payments/orders/{order_id}/attempts', 'post', CONFLICT, ['order_not_payable', 'order_already_paid', 'too_many_attempts', 'idempotency_key_reused']],
    ['/payments/orders/{order_id}/attempts', 'post', UNAVAILABLE, ['payment_gateway_unavailable']],
  ] as [string, string, number, string[]][])('%s %s documenta en %i los códigos que tipifican los clientes', (template, method, status, codes) => {
    const text = JSON.stringify(rec(op(template, method).responses)[String(status)]);
    codes.forEach((c) => expect(text, c).toContain(c));
  });

  test('los errores usan ErrorOut { error: { code, message, details? } }, lo que parseResponse espera', () => {
    const body = spec.components.schemas.ErrorBody;
    expect(Object.keys(rec(body.properties)).sort()).toEqual(['code', 'details', 'message']);
    expect((list(body.required) as string[]).slice().sort()).toEqual(['code', 'message']);
    expect(spec.components.schemas.ErrorOut.required).toEqual(['error']);
  });

  test('un id hostil queda fuera de la plantilla del OpenAPI: nunca produce otra ruta', async () => {
    const { transport, seen } = recorder();
    await cart.removeFromCart(transport, HOSTILE_ID).catch(() => undefined);
    if (seen.length === 0) return;
    expect(seen[0].path.startsWith('/cart/items/')).toBe(true);
    expect(seen[0].path.slice('/cart/items/'.length).includes('/')).toBe(false);
  });
});

// ---- firma de pagos --------------------------------------------------------------------------------------
describe('la firma de payOrder, según el compilador', () => {
  const sig = fnSignature('payments.ts', 'payOrder');

  test('tiene exactamente 4 parámetros: transporte, pedido, clave y los 4 dígitos', () => {
    expect(sig.paramCount).toBe(PAGE_TWO + PAGE_TWO);
    expect(sig.paramNames[0]).toBe('t');
  });

  test('ningún parámetro se llama como un dato de tarjeta distinto de los 4 dígitos', () => {
    const banned = ['number', 'pan', 'cvc', 'cvv', 'cvn', 'expiry', 'expiration', 'exp', 'holder', 'card'];
    const names = sig.paramNames.map((n) => n.toLowerCase());
    expect(names.filter((n) => banned.some((b) => n === b || n.startsWith(`${b}_`)))).toEqual([]);
    expect(names.some((n) => n.includes('last4'))).toBe(true);
  });

  test('el último parámetro es texto', () => {
    expect(fromType('payments.ts', sig.paramType(THREE))).toEqual({ kind: 'string', nullable: false });
  });
});
