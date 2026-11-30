import { describe, expect, test } from 'vitest';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { read } from '../helpers/css';

// T-212 · pruebas de fuente de /admin/inventario: capas (RT-B6), privacidad (RT-B7), lista cerrada (parseInventoryQuery), guardia,
// escritura acotada al umbral, estilos solo con tokens (RT-B5) y la entrada del menú (nav.ts).
const PAGE = 'src/pages/admin/inventario/index.astro';
const FILTERS = 'src/components/admin/InventoryFilters.astro';
const TABLE = 'src/components/admin/InventoryTable.astro';
const FORM = 'src/components/admin/ThresholdForm.astro';
const COMPONENTS = [FILTERS, TABLE, FORM];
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
// Campos que el contrato de StockItemOut no tiene: leerlos sería inventar datos.
const INVENTED = ['.cost', '.price', '.discount', '.rating', '.brand', '.actor_id', '.movements', '.stock_on_hand'];
const NOT_FOUND = -1;
const ZERO = 0;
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
    expect(hasAny(code(file), INVENTED)).toEqual([]);
  });

  test.each(OWN)('%s: no calcula cifras de stock en el cliente (sin on_hand - reserved ni restas de disponibilidad)', (file) => {
    const src = code(file).split('').filter((c) => c.trim() !== '').join('');
    expect(hasAny(src, ['on_hand-', 'on_hand+', '.reserved+', 'reserved-', 'available-', 'available+', 'available*'])).toEqual([]);
  });
});

describe('la página', () => {
  const src = code(PAGE);

  test('no se prerenderiza y exige administrador antes de pedir datos', () => {
    expect(src).toContain('export const prerender = false');
    expect(src).toContain('await requireAdmin(Astro)');
    expect(src).toContain('if (!gate.ok) return gate.response');
    expect(src.indexOf('requireAdmin(Astro)')).toBeLessThan(src.indexOf('listStock('));
    expect(src.indexOf('requireAdmin(Astro)')).toBeLessThan(src.indexOf('getInventorySettings('));
  });

  test('respuesta siempre privada: Cache-Control private, no-store fijado por la propia página', () => {
    expect(src).toContain("headers.set('Cache-Control'");
    expect(src).toContain("'private, no-store'");
  });

  test('la consulta sale de parseInventoryQuery y se lee con listStock + getInventorySettings (nada de fetch directo)', () => {
    ['parseInventoryQuery(', 'inventoryQueryString(', 'listStock(', 'getInventorySettings(', 'adminErrorResponse('].forEach((n) => expect(src, n).toContain(n));
    expect(hasAny(src, ['fetch(', '@supabase', 'supabase.'])).toEqual([]);
  });

  test('stock y umbral se piden juntos (Promise.all / Promise.allSettled), no uno tras otro', () => {
    expect(hasAny(src, ['Promise.all(', 'Promise.allSettled(']).length).toBeGreaterThan(ZERO);
  });

  test('la única escritura es el umbral: parseThreshold + updateInventorySettings, con Origin, formData y 303', () => {
    ['parseThreshold(', 'updateInventorySettings(', 'checkAdminOrigin(', 'formData()', 'seeOther('].forEach((n) => expect(src, n).toContain(n));
    expect(hasAny(src, ['recordMovement', 'getStock(', "'PUT'", "'DELETE'", 'createProduct', 'updateProduct', 'transitionOrder'])).toEqual([]);
  });

  test('el cuerpo del PATCH no se arma con el formulario entero (sin Object.fromEntries(formData) ni spread del cuerpo)', () => {
    expect(hasAny(src, ['Object.fromEntries(data', 'Object.fromEntries(form', '...Object.fromEntries', 'Object.fromEntries(await'])).toEqual([]);
  });

  test('usa AdminLayout con título «Inventario» y sección inventario (noindex lo pone el layout)', () => {
    expect(src).toContain('title="Inventario"');
    expect(src).toContain('section="inventario"');
  });

  test('usa los componentes de T-212 y los de ui/ (no duplica tablas, chips ni paginación)', () => {
    ['InventoryFilters', 'InventoryTable', 'ThresholdForm', 'Pagination'].forEach((n) => expect(src, n).toContain(n));
    expect(src.indexOf('<table')).toBe(NOT_FOUND);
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

describe('nav.ts · «Inventario» habilitado y nada más cambia', () => {
  test('inventario: enabled true, ruta /admin/inventario, etiqueta «Inventario», icono inventory', () => {
    expect(ADMIN_NAV.find((e) => e.section === 'inventario')).toMatchObject({ label: 'Inventario', href: '/admin/inventario', icon: 'inventory', enabled: true });
  });

  test('el orden y el destino de las nueve entradas no cambian', () => {
    expect(ADMIN_NAV.map((e) => e.section)).toEqual(['panel', 'pedidos', 'productos', 'inventario', 'promociones', 'reportes', 'asistente', 'clientes', 'auditoria']);
    expect(ADMIN_NAV.map((e) => e.href)).toEqual([
      '/admin', '/admin/pedidos', '/admin/productos', '/admin/inventario', '/admin/promociones', '/admin/reportes', '/admin/asistente', '/admin/clientes', '/admin/auditoria',
    ]);
    expect(ADMIN_NAV.map((e) => e.label)).toEqual(['Panel', 'Pedidos', 'Productos', 'Inventario', 'Promociones', 'Reportes', 'Asistente', 'Clientes', 'Auditoría']);
  });

  test('las demás entradas conservan su estado: «Inventario» (T-212) y «Promociones» (T-214) habilitadas; clientes y auditoría, desde T-226', () => {
    const state = Object.fromEntries(ADMIN_NAV.map((e) => [e.section, e.enabled]));
    expect(state).toEqual({ panel: true, pedidos: true, productos: true, inventario: true, promociones: true, reportes: true, asistente: true, clientes: true, auditoria: true });
  });

  test('nav.ts: la línea de «Inventario» no declara hint «Pronto»', () => {
    const line = read('src/lib/admin/nav.ts').split('\n').find((l) => l.includes("section: 'inventario'")) ?? '';
    expect(line).not.toContain('Pronto');
    expect(line).toContain('enabled: true');
  });
});
