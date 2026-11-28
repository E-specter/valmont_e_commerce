import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';
import * as cart from '../../src/lib/api/cart';
import * as orders from '../../src/lib/api/orders';
import * as payments from '../../src/lib/api/payments';
import * as wishlist from '../../src/lib/api/wishlist';

// T-061 · T-081 · T-097 · seguridad como prueba de código fuente (RT-C7, RT-C8, RT-C10, RT-C11, "Seguridad" de cada paquete).
// Se lee el AST con el compilador de TypeScript: los comentarios no dan falsos positivos y las cadenas no se confunden con código.
const HERE = dirname(fileURLToPath(import.meta.url));
const FRONTEND = join(HERE, '../..');
const API = join(FRONTEND, 'src/lib/api');
const CLIENTS = ['cart.ts', 'wishlist.ts', 'orders.ts', 'payments.ts'];
// Un cliente de compra solo puede importar de sus hermanos de lib/api: nunca de lib/server, astro:*, ./server ni ./browser.
const ALLOWED_IMPORTS = ['./http', './catalog', './cart', './admin-orders', './orders'];
const FORBIDDEN_GLOBALS = ['console', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'localStorage', 'sessionStorage', 'document', 'window', 'navigator', 'process', 'eval', 'Function', 'globalThis'];
const NO_RETRY = ['retry', 'retries', 'setTimeout', 'setInterval', 'backoff'];
const NO_KEY_GENERATION = ['randomUUID', 'getRandomValues', 'random'];
const USER_IDENTITY = ['user_id', 'userid', 'customer_id', 'customerid', 'x-user', 'x-customer'];
// Lo que jamás puede existir para la capa de red de pagos (CA-PAYMENTS-17). El primer grupo es el `grep` del paquete T-097.
const PACKAGE_GREP = ['card_number', 'cvc', 'cvv', 'expiry'];
const CARD_DATA = ['card_number', 'cardnumber', 'cvc', 'cvv', 'cvn', 'security_code', 'securitycode', 'expiry', 'expiration', 'exp_month', 'exp_year', 'card_exp', 'cardholder', 'holder_name'];
const ORDER_STATUS_FILES = ['cart.ts', 'wishlist.ts', 'orders.ts', 'payments.ts'];

// El hook de secretos (.githooks/pre-commit), tal cual:
// acepta un nombre sensible seguido de ':' o '=' y un texto entre comillas de 8 o más caracteres; rechaza `password: str`.
// https://regex101.com/?regex=(api%5B_-%5D%3Fkey%7Csecret%7Cpassword%7Ctoken)%5B%22%27%20%5D*%5B%3A%3D%5D%20*%5B%22%27%5D%5B%5E%22%27%5D%7B8%2C%7D%5B%22%27%5D&flags=i&testString=password%3A%20str
const HOOK_SECRET = new RegExp('(api[_-]?key|secret|password|token)["\' ]*[:=] *["\'][^"\']{8,}["\']', 'i');
// Un JWT pegado: acepta tres tramos base64url que empiezan por 'eyJ' con 10 o más caracteres cada uno; rechaza 'eyJ.corto'.
// https://regex101.com/?regex=eyJ%5BA-Za-z0-9_-%5D%7B10%2C%7D%5C.%5BA-Za-z0-9_-%5D%7B10%2C%7D%5C.&testString=eyJ.corto
const HOOK_JWT = new RegExp('eyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.');

const read = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
const parse = (file: string) => ts.createSourceFile(file, read(join(API, file)), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
const walk = (node: ts.Node, visit: (n: ts.Node) => void): void => {
  visit(node);
  ts.forEachChild(node, (c) => walk(c, visit));
};
const collect = <T>(sf: ts.SourceFile, pick: (n: ts.Node) => T | undefined): T[] => {
  const out: T[] = [];
  walk(sf, (n) => {
    const v = pick(n);
    if (v !== undefined) out.push(v);
  });
  return out;
};
const textOf = (n: ts.Node) => n.getText();
const specifiers = (sf: ts.SourceFile): string[] =>
  collect(sf, (n) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) return n.moduleSpecifier.text;
    if (ts.isCallExpression(n) && (n.expression.kind === ts.SyntaxKind.ImportKeyword || textOf(n.expression) === 'require') && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) return n.arguments[0].text;
    if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteral(n.argument.literal)) return n.argument.literal.text;
    return undefined;
  });
const identifiers = (sf: ts.SourceFile): string[] => collect(sf, (n) => (ts.isIdentifier(n) ? n.text : undefined));
const TEXT_KINDS = new Set([
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.TemplateHead,
  ts.SyntaxKind.TemplateMiddle,
  ts.SyntaxKind.TemplateTail,
]);
const strings = (sf: ts.SourceFile): string[] => collect(sf, (n) => (TEXT_KINDS.has(n.kind) ? (n as ts.LiteralLikeNode).text : undefined));

describe('los cuatro clientes existen', () => {
  test.each(CLIENTS)('lib/api/%s existe', (f) => {
    expect(existsSync(join(API, f))).toBe(true);
  });
});

describe.each(CLIENTS)('lib/api/%s: sin efectos secundarios ni acceso directo a la red', (file) => {
  const sf = parse(file);

  test('solo importa de sus hermanos de lib/api (no de lib/server, astro:*, ./server ni ./browser)', () => {
    expect(specifiers(sf).filter((s) => !ALLOWED_IMPORTS.includes(s))).toEqual([]);
  });

  test('no usa console, fetch, XMLHttpRequest, almacenamiento ni globales del navegador (RT-C10)', () => {
    const used = identifiers(sf);
    expect(FORBIDDEN_GLOBALS.filter((g) => used.includes(g))).toEqual([]);
  });

  test('sin `debugger`', () => {
    expect(collect(sf, (n) => (n.kind === ts.SyntaxKind.DebuggerStatement ? 'debugger' : undefined))).toEqual([]);
  });

  test('sin `any` (criterio de aceptación)', () => {
    expect(collect(sf, (n) => (n.kind === ts.SyntaxKind.AnyKeyword ? textOf(n) : undefined))).toEqual([]);
  });

  test('sin identidad de usuario como identificador, clave o cadena (RN-10)', () => {
    const names = [...identifiers(sf), ...strings(sf)].map((x) => x.toLowerCase());
    expect(USER_IDENTITY.filter((w) => names.some((n) => n.includes(w)))).toEqual([]);
  });

  test('sin URL del backend ni dirección escrita en el código (127.0.0.1, localhost, :8000, http://)', () => {
    const all = strings(sf).map((x) => x.toLowerCase());
    expect(['127.0.0.1', 'localhost', ':8000', 'http://', 'https://'].filter((w) => all.some((s) => s.includes(w)))).toEqual([]);
  });

  test('sin reintentos, temporizadores ni generación de claves de idempotencia: la clave la pone el llamador', () => {
    const used = identifiers(sf);
    expect([...NO_RETRY, ...NO_KEY_GENERATION].filter((w) => used.includes(w))).toEqual([]);
  });

  test('sin literales que coincidan con el patrón del hook de secretos ni JWT pegados', () => {
    const text = read(join(API, file));
    expect(HOOK_SECRET.test(text)).toBe(false);
    expect(HOOK_JWT.test(text)).toBe(false);
  });

  test('arma las rutas con encodeURIComponent (un id nunca cambia la ruta)', () => {
    expect(identifiers(sf)).toContain('encodeURIComponent');
  });
});

describe('Idempotency-Key: solo donde el contrato la pide (D-047)', () => {
  test.each(['cart.ts', 'wishlist.ts'])('%s no menciona Idempotency-Key', (file) => {
    expect(read(join(API, file)).toLowerCase()).not.toContain('idempotency');
  });

  test.each(['orders.ts', 'payments.ts'])('%s envía la cabecera con la clave que recibe como parámetro', (file) => {
    const sf = parse(file);
    expect(strings(sf).map((s) => s.toLowerCase())).toContain('idempotency-key');
  });
});

describe('un solo tipo de OrderStatus (T-081)', () => {
  test.each(ORDER_STATUS_FILES)('%s no vuelve a declarar OrderStatus', (file) => {
    const declared = collect(parse(file), (n) => (ts.isTypeAliasDeclaration(n) && n.name.text === 'OrderStatus' ? 'OrderStatus' : undefined));
    expect(declared).toEqual([]);
  });

  test('orders.ts reexporta OrderStatus de ./admin-orders y payments.ts lo importa de ahí', () => {
    const reexport = collect(parse('orders.ts'), (n) =>
      ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier) && n.moduleSpecifier.text === './admin-orders' ? textOf(n) : undefined,
    );
    expect(reexport.join(' ')).toContain('OrderStatus');
    expect(specifiers(parse('payments.ts'))).toContain('./admin-orders');
  });
});

describe('payments.ts: solo los 4 últimos dígitos (CA-PAYMENTS-17, CP-2)', () => {
  const raw = read(join(API, 'payments.ts')).toLowerCase();
  const sf = parse('payments.ts');

  test.each(PACKAGE_GREP)('el archivo entero (comentarios incluidos) no contiene "%s" (el grep del paquete sale vacío)', (word) => {
    expect(raw).not.toContain(word);
  });

  test('sin ningún nombre de dato de tarjeta en identificadores ni en cadenas', () => {
    const names = [...identifiers(sf), ...strings(sf)].map((x) => x.toLowerCase());
    expect(CARD_DATA.filter((w) => names.some((n) => n.includes(w)))).toEqual([]);
  });

  test('card_last4 es la única clave de tarjeta: el único literal de objeto con "card" en el nombre', () => {
    const cardish = [...identifiers(sf), ...strings(sf)].filter((x) => x.toLowerCase().includes('card')).map((x) => x.toLowerCase());
    expect(cardish.filter((x) => !['card_last4', 'cardlast4', 'card_declined', 'expired_card'].includes(x))).toEqual([]);
  });

  test('no exporta nada cuyo nombre sugiera datos de tarjeta, y exporta las cuatro funciones del contrato', () => {
    const names = Object.keys(payments);
    expect(names).toEqual(expect.arrayContaining(['payOrder', 'getOrderPayments', 'paymentConflict', 'gatewayUnavailable']));
    expect(names.filter((n) => CARD_DATA.concat(['card', 'number', 'pan']).some((w) => n.toLowerCase().includes(w)))).toEqual([]);
  });
});

describe('las firmas públicas (STATUS ui §11.5.3)', () => {
  test('cart.ts exporta sus cinco funciones', () => {
    expect(Object.keys(cart)).toEqual(expect.arrayContaining(['getCart', 'addToCart', 'updateCartItem', 'removeFromCart', 'cartConflict']));
  });

  test('wishlist.ts exporta sus cinco funciones', () => {
    expect(Object.keys(wishlist)).toEqual(expect.arrayContaining(['getWishlist', 'addToWishlist', 'removeFromWishlist', 'hasProduct', 'wishlistFull']));
  });

  test('orders.ts exporta sus seis funciones y NO la administración (esa vive en admin-orders.ts)', () => {
    expect(Object.keys(orders)).toEqual(expect.arrayContaining(['createOrder', 'listOrders', 'getOrder', 'cancelOrder', 'checkoutConflict', 'notCancellable']));
    ['listAdminOrders', 'getAdminOrder', 'transitionOrder'].forEach((n) => expect(Object.keys(orders), n).not.toContain(n));
  });
});

describe('las pruebas de esta pista tampoco llevan literales del hook de secretos', () => {
  const OWN_TESTS = [
    'tests/lib/t061-cart-api.test.ts',
    'tests/lib/t061-wishlist-api.test.ts',
    'tests/lib/t081-orders-api.test.ts',
    'tests/lib/t097-payments-api.test.ts',
    'tests/lib/t061-purchase-transport.test.ts',
    'tests/lib/t061-purchase-api-contract.test.ts',
    'tests/lib/t061-purchase-source-security.test.ts',
    'tests/helpers/purchase-api.ts',
    'tests/helpers/openapi-shape.ts',
    'tests/helpers/ts-snippet.ts',
  ];

  test.each(OWN_TESTS)('%s', (f) => {
    const text = read(join(FRONTEND, f));
    expect(HOOK_SECRET.test(text)).toBe(false);
    expect(HOOK_JWT.test(text)).toBe(false);
  });

  test('el patrón del hook detecta un literal real y no un falso positivo (control)', () => {
    // Se arma por partes para que ESTE archivo no contenga un literal que active el hook.
    const sample = ['const x = { pass', 'word: "abcdefgh', '12" }'].join('');
    expect(HOOK_SECRET.test(sample)).toBe(true);
    expect(HOOK_SECRET.test('password: str')).toBe(false);
    expect(HOOK_SECRET.test('const idemKey = uuidA')).toBe(false);
  });
});
