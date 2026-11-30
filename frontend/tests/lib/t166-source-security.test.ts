import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// T-166 · prueba de código fuente de lib/api/admin-reports.ts, lib/admin/report-query.ts y lib/admin/report-format.ts
// (RT-B4, RT-B6, RT-B7, RN-09, D-050, D-B5): sin servidor, sin red directa, sin consola, sin HTML, sin cálculo de importes.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
const EOL = '\n';
const NONE = 0;
const ROUTES = 4; // T-141 añade getDashboard a las tres de T-166
// Acepta "from './http'"; rechaza una línea sin origen.
const FROM = /from '([^']+)'/;
// Acepta "export function f(" y "export async function f("; rechaza "function f(".
const EXPORTED = /export (?:async )?function /;
// Acepta "method: 'GET'"; rechaza "method: 'POST'".
const GET = /method: 'GET'/g;
// Acepta "pick('from'"; rechaza "sp.get('from'".
const PICK = /pick\('(\w+)'/g;
const MIN_LITERAL = 8;
const FILES = {
  api: 'src/lib/api/admin-reports.ts',
  query: 'src/lib/admin/report-query.ts',
  format: 'src/lib/admin/report-format.ts',
};
const ALL = Object.values(FILES);
// Solo líneas de código: se descartan comentarios de línea y de bloque.
const code = (f: string) =>
  readFileSync(join(FRONTEND, f), 'utf8')
    .split(EOL)
    .filter((l) => !['//', '/*', '*'].some((c) => l.trimStart().startsWith(c)))
    .join(EOL);
const importLines = (f: string) => code(f).split(EOL).filter((l) => l.includes('import ') || l.includes('from ') || l.includes('require('));

describe('los archivos del paquete existen', () => {
  test.each(ALL)('%s', (f) => {
    expect(existsSync(join(FRONTEND, f))).toBe(true);
  });
});

describe('capas y servidor', () => {
  test.each(ALL)('%s no importa de lib/server, astro:env, node:, supabase ni del entorno', (f) => {
    const banned = ['astro:env', 'lib/server', "/server'", '/server"', 'node:', 'astro:middleware', 'supabase', 'api/server'];
    expect(importLines(f).filter((l) => banned.some((b) => l.includes(b)))).toEqual([]);
    expect(['process.env', 'import.meta.env'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(ALL)('%s no importa de components/ ni de pages/ (la capa baja no depende de la alta)', (f) => {
    expect(importLines(f).filter((l) => l.includes('components/') || l.includes('/pages/'))).toEqual([]);
  });

  test.each(ALL)('%s no importa nada fuera de lib/ (solo ./http, ./admin-orders, ../api/…)', (f) => {
    const targets = importLines(f).map((l) => FROM.exec(l)?.[1]).filter(Boolean) as string[];
    expect(targets.filter((t) => !t.startsWith('./') && !t.startsWith('../api/'))).toEqual([]);
  });
});

describe('cliente de API: solo por el transporte', () => {
  test('sin fetch, XMLHttpRequest, WebSocket, cookies, almacenamiento ni URLs fijas', () => {
    const c = code(FILES.api);
    const banned = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'document.cookie', 'localStorage', 'sessionStorage', 'API_BASE_URL', '127.0.0.1', 'localhost', 'http://', 'https://'];
    expect(banned.filter((b) => c.includes(b))).toEqual([]);
  });

  test('toda función exportada recibe el transporte como primer parámetro', () => {
    const exported = code(FILES.api).split(EXPORTED).slice(1);
    expect(exported.length).toBe(ROUTES);
    expect(exported.filter((chunk) => !chunk.slice(chunk.indexOf('(') + 1).trimStart().startsWith('t: Transport'))).toEqual([]);
  });

  test('las cuatro rutas exactas del contrato (T-141 añade /reports/dashboard) y solo GET', () => {
    const c = code(FILES.api);
    ['/reports/sales', '/reports/top-products', '/reports/orders-by-status', '/reports/dashboard'].forEach((p) => expect(c).toContain(`'${p}'`));
    expect(["method: 'POST'", "method: 'PUT'", "method: 'PATCH'", "method: 'DELETE'"].filter((m) => c.includes(m))).toEqual([]);
    expect(c.match(GET)?.length).toBe(ROUTES);
  });

  test('no envía cuerpo, identidad ni cabeceras propias', () => {
    const c = code(FILES.api);
    expect(['body:', 'user_id', 'headers:', 'Authorization', 'Bearer'].filter((b) => c.includes(b))).toEqual([]);
  });
});

describe('privacidad y mensajes', () => {
  test.each(ALL)('%s: sin console.*, debugger ni logging', (f) => {
    expect(['console.', 'debugger'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(ALL)('%s: sin HTML (set:html, innerHTML, dangerouslySetInnerHTML, document.write, eval)', (f) => {
    expect(['set:html', 'innerHTML', 'outerHTML', 'dangerouslySetInnerHTML', 'document.write', 'eval(', 'new Function('].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(ALL)('%s: sin literales que dispararían el hook de secretos (RT-B4)', (f) => {
    const watched = ['key', 'secret', 'password', 'token'];
    const offenders = code(f)
      .split(EOL)
      .filter((l) => {
        const lower = l.toLowerCase();
        const at = ['=', ':'].map((op) => lower.indexOf(op)).filter((i) => i >= NONE);
        if (at.length === NONE) return false;
        const left = lower.slice(NONE, Math.min(...at));
        const right = l.slice(Math.min(...at) + 1).trim();
        const literal = ["'", '"'].some((q) => right.startsWith(q) && right.split(q)[1].length >= MIN_LITERAL);
        return literal && watched.some((w) => left.includes(w));
      });
    expect(offenders).toEqual([]);
  });

  test('los textos de interfaz compartidos viven en messages.ts, no en el cliente', () => {
    const spanish = ['No tienes permiso', 'Inténtalo de nuevo', 'Completa este campo'];
    expect(spanish.filter((t) => code(FILES.api).includes(t))).toEqual([]);
  });
});

describe('importes y fechas (RN-09, D-015, D-B5)', () => {
  test.each(ALL)('%s: ninguna aritmética sobre `amount` ni acumulación de importes', (f) => {
    const c = code(f);
    expect(['.amount *', '.amount +', '.amount -', '.amount /', 'reduce(', 'Math.round', 'Math.floor', 'Math.ceil', 'parseFloat'].filter((b) => c.includes(b))).toEqual([]);
  });

  test.each([FILES.query, FILES.format])('%s: no formatea importes (Intl.NumberFormat, toLocaleString, toFixed): se usa formatMoney', (f) => {
    expect(['Intl.NumberFormat', 'toLocaleString', 'toFixed', 'currency'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test('report-format.ts no depende de la zona horaria del navegador (sin getters locales ni now)', () => {
    const c = code(FILES.format);
    const banned = ['getFullYear(', 'getMonth(', 'getDate(', 'getDay(', 'getHours(', 'getTimezoneOffset(', 'Date.now(', 'new Date()', 'toLocaleDateString', 'toLocaleString', 'toString()'];
    expect(banned.filter((b) => c.includes(b))).toEqual([]);
    // Si formatea con Intl, fija la zona UTC (un instante local movería el día).
    if (c.includes('Intl.DateTimeFormat')) expect(c).toContain("timeZone: 'UTC'");
    if (c.includes('new Date(')) expect(c).toContain('Date.UTC(');
  });

  test('report-format.ts no suma ni resta días (el período lo da el servidor)', () => {
    expect(['setDate(', 'setUTCDate(', 'getUTCDate() +', '86400000', '24 * 60'].filter((b) => code(FILES.format).includes(b))).toEqual([]);
  });
});

describe('la consulta no sale de la lista blanca', () => {
  test('report-query.ts no reenvía parámetros sin filtrar (sin Object.fromEntries/entries sobre la URL)', () => {
    const c = code(FILES.query);
    expect(['Object.fromEntries(sp', 'Object.fromEntries(searchParams', 'sp.entries()', 'searchParams.entries()', 'sp.forEach', 'sp.keys()', 'Object.assign('].filter((b) => c.includes(b))).toEqual([]);
  });

  test('report-query.ts lee solo from, to, group y sort', () => {
    const keys = [...code(FILES.query).matchAll(PICK)].map((m) => m[1]).sort();
    expect(keys).toEqual(['from', 'group', 'sort', 'to']);
  });
});
