import { describe, expect, test } from 'vitest';
import { read } from '../helpers/css';

// T-215 · pruebas de fuente del detalle de inventario: capas (RT-B6), privacidad (RT-B7), guardia antes de pedir datos, escritura acotada al
// movimiento (kind, quantity, note), identidad por la sesión (RT-IP3), textos del servidor sin reflejar (RT-IP2), sin cálculos (RT-IP1) y tokens (RT-B5).
const PAGE = 'src/pages/admin/inventario/[product_id].astro';
const COMPONENTS = ['StockSummary', 'MovementForm', 'MovementsTable'].map((n) => `src/components/admin/${n}.astro`);
const OWN = [PAGE, ...COMPONENTS];
// Literal de 8 o más caracteres asignado a un nombre sensible (el patrón de `.githooks/pre-commit`, RT-B4).
// Acepta una asignación con un literal largo (nombre sensible, dos puntos, comillas, 8 o más caracteres); rechaza uno corto.
// https://regex101.com/?regex=(api%5B_-%5D%3Fkey%7Csecret%7Cpassword%7Ctoken)%5B%22'%20%5D*%5B%3A%3D%5D%20*%5B%22'%5D%5B%5E%22'%5D%7B8%2C%7D%5B%22'%5D&testString=password%3A%20%22abcdefgh1%22
const SECRET_HOOK = /(api[_-]?key|secret|password|token)["' ]*[:=] *["'][^"']{8,}["']/i;
// Color en notación hexadecimal de 3 a 8 dígitos dentro de un CSS.
// Acepta "color: #fff"; rechaza "color: var(--x)".
// https://regex101.com/?regex=%23%5B0-9a-fA-F%5D%7B3%2C8%7D%5Cb&testString=color%3A%20%23fff
const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/;
// Tamaño de letra fijo en píxeles.
// Acepta "font-size: 14px"; rechaza "font-size: var(--text-body)".
// https://regex101.com/?regex=font-size%5Cs*%3A%5Cs*%5Cd%2B(%5C.%5Cd%2B)%3Fpx&testString=font-size%3A%2014px
const FONT_PX = /font-size\s*:\s*\d+(\.\d+)?px/;
const COLOR_FUNCTIONS = ['rgb(', 'rgba(', 'hsl(', 'hsla(', 'color-mix('];
const EVENT_HANDLERS = [' onclick=', ' onerror=', ' onload=', ' onfocus=', ' onsubmit=', ' onchange='];
const ONE = 1;

/** Quita lo que está entre `open` y `close` (comentarios), sin expresiones regulares. */
function dropBetween(src: string, open: string, close: string): string {
  const at = src.indexOf(open);
  if (at < 0) return src;
  const end = src.indexOf(close, at + open.length);
  return end < 0 ? src.slice(0, at) : dropBetween(src.slice(0, at) + src.slice(end + close.length), open, close);
}
const code = (file: string): string =>
  dropBetween(dropBetween(read(file), '<!--', '-->'), '/*', '*/')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n');
const hasAny = (src: string, needles: readonly string[]): string[] => needles.filter((n) => src.includes(n));
const compact = (src: string): string => src.split('').filter((c) => c.trim() !== '').join('');
const styleOf = (file: string): string => {
  const src = read(file);
  const at = src.indexOf('<style');
  return at < 0 ? '' : src.slice(src.indexOf('>', at) + ONE, src.indexOf('</style>', at));
};

describe('capas y privacidad (RT-B6, RT-B7, RT-B9)', () => {
  test.each(COMPONENTS)('%s es un componente: no importa de lib/server ni lee sesión, entorno ni red', (file) => {
    expect(hasAny(code(file), ['lib/server', 'astro:env', 'Astro.locals', 'apiFor', 'requireAdmin', 'getProfile', 'fetch('])).toEqual([]);
  });

  test.each(OWN)('%s: sin set:html, innerHTML, console, almacenamiento del navegador ni handlers en línea', (file) => {
    const src = code(file);
    expect(hasAny(src, ['set:html', 'set:text', 'innerHTML', 'dangerouslySetInnerHTML', 'console.', 'localStorage', 'sessionStorage', 'define:vars'])).toEqual([]);
    expect(hasAny(src.toLowerCase(), EVENT_HANDLERS)).toEqual([]);
  });

  test.each(OWN)('%s: sin literales que dispare el hook de secretos (RT-B4)', (file) => {
    const src = read(file);
    expect(SECRET_HOOK.test(src)).toBe(false);
    expect(src.includes('eyJ')).toBe(false);
  });

  test.each(OWN)('%s: no lee campos que el contrato no tiene', (file) => {
    expect(hasAny(code(file), ['.cost', '.price', '.discount', '.rating', '.brand', '.stock_on_hand', '.internal'])).toEqual([]);
  });

  test.each(OWN)('%s: no calcula cifras de stock en el cliente (RT-IP1: sin restas ni sumas de existencias)', (file) => {
    expect(hasAny(compact(code(file)), ['on_hand-', 'on_hand+', '.reserved+', 'reserved-', 'available-', 'available+', 'available*', 'on_hand_after-', 'on_hand_after+', 'quantity_delta+', 'quantity_delta*'])).toEqual([]);
  });

  test.each(OWN)('%s: no muestra mensajes del servidor (RT-IP2): ni error.message ni .msg', (file) => {
    expect(hasAny(compact(code(file)), ['e.message', 'err.message', 'error.message', '.msg}', '{e.details', 'JSON.stringify(e'])).toEqual([]);
  });
});

describe('la página', () => {
  const src = code(PAGE);
  const flat = compact(src);

  test('no se prerenderiza y exige administrador antes de pedir datos', () => {
    expect(src).toContain('export const prerender = false');
    expect(src).toContain('await requireAdmin(Astro)');
    expect(src).toContain('if (!gate.ok) return gate.response');
    expect(src.indexOf('requireAdmin(Astro)')).toBeLessThan(src.indexOf('getStock('));
    expect(src.indexOf('requireAdmin(Astro)')).toBeLessThan(src.indexOf('getInventorySettings('));
    expect(src.indexOf('requireAdmin(Astro)')).toBeLessThan(src.indexOf('recordMovement('));
  });

  test('respuesta siempre privada: Cache-Control private, no-store fijado por la propia página', () => {
    expect(src).toContain("headers.set('Cache-Control'");
    expect(src).toContain("'private, no-store'");
  });

  test('un id que no es UUID no llega a la API (isUuid antes de pedir nada)', () => {
    expect(src).toContain('isUuid(');
    expect(src.indexOf('isUuid(')).toBeLessThan(src.indexOf('getStock('));
  });

  test('lee con getStock + getInventorySettings y escribe solo con recordMovement; sin fetch directo ni otros verbos', () => {
    ['getStock(', 'getInventorySettings(', 'recordMovement(', 'adminErrorResponse('].forEach((n) => expect(src, n).toContain(n));
    expect(hasAny(src, ['fetch(', '@supabase', 'supabase.', 'updateInventorySettings', 'listStock(', "'PUT'", "'DELETE'", "'PATCH'", 'createProduct', 'updateProduct', 'transitionOrder'])).toEqual([]);
  });

  test('la escritura valida con parseMovementForm, comprueba el Origin, lee el formulario en un try y termina en 303', () => {
    ['parseMovementForm(', 'checkAdminOrigin(', 'formData()', 'seeOther('].forEach((n) => expect(src, n).toContain(n));
    expect(src.indexOf('checkAdminOrigin(')).toBeLessThan(src.indexOf('formData()'));
    expect(src.indexOf('formData()')).toBeLessThan(src.indexOf('recordMovement('));
    expect(flat).toContain('try{');
  });

  test('el 422 y el 409 se traducen con inventoryFieldErrors y conflictMessage (no con el texto del backend)', () => {
    ['inventoryFieldErrors(', 'conflictMessage('].forEach((n) => expect(src, n).toContain(n));
  });

  test('el cuerpo no se arma con el formulario entero ni lleva identidad: sin Object.fromEntries(formData) ni actor_id/user_id/order_id', () => {
    expect(hasAny(src, ['Object.fromEntries(data', 'Object.fromEntries(form', '...Object.fromEntries', 'Object.fromEntries(await', 'actor_id', 'user_id', 'order_id'])).toEqual([]);
  });

  test('nunca se registra una `venta` desde el administrador', () => {
    expect(hasAny(src, ["'venta'", '"venta"'])).toEqual([]);
  });

  test('el aviso de éxito sale de una lista cerrada (?ok=movimiento), no de la URL', () => {
    expect(src).toContain("'movimiento'");
    expect(hasAny(src, ['searchParams.get(\'ok\')}', 'set:html'])).toEqual([]);
  });

  test('«volver» se reconstruye con parseInventoryQuery e inventoryQueryString (lista cerrada), nunca se refleja tal cual', () => {
    ['parseInventoryQuery(', 'inventoryQueryString('].forEach((n) => expect(src, n).toContain(n));
  });

  test('usa AdminLayout con la sección inventario y los componentes del paquete', () => {
    expect(src).toContain('section="inventario"');
    ['StockSummary', 'MovementForm', 'MovementsTable'].forEach((n) => expect(src, n).toContain(n));
    expect(src.indexOf('<table')).toBe(-ONE);
  });
});

describe('RT-B5 · estilos solo con tokens y en @layer components', () => {
  test.each(OWN)('%s: sin #hex, rgb(), color-mix, font-family propio ni px de tipografía', (file) => {
    const css = styleOf(file);
    expect(HEX_COLOR.test(css)).toBe(false);
    expect(hasAny(css, COLOR_FUNCTIONS)).toEqual([]);
    expect(FONT_PX.test(css)).toBe(false);
    css.split(';').filter((d) => d.includes('font-family')).forEach((d) => expect(d).toContain('var('));
    if (css.trim()) expect(css).toContain('@layer components');
  });
});

describe('alcance: lo protegido no se toca', () => {
  test('lib/api/admin-inventory.ts y lib/admin/inventory.ts conservan las funciones que el paquete usa', () => {
    const api = read('src/lib/api/admin-inventory.ts');
    ['export async function recordMovement', 'export async function getStock', 'export async function getInventorySettings'].forEach((n) => expect(api, n).toContain(n));
    const lib = read('src/lib/admin/inventory.ts');
    ['export function parseMovementForm', 'export function inventoryFieldErrors', 'export function conflictMessage', 'export function signedDelta', 'export function shortId'].forEach((n) => expect(lib, n).toContain(n));
  });

  test('el cliente de API no deja registrar `venta`: recordMovement lo rechaza antes de enviar', () => {
    const api = read('src/lib/api/admin-inventory.ts');
    expect(api).toContain('INPUT_KINDS.includes(input.kind)');
  });
});
