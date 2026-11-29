import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// T-213 · prueba de código fuente de lib/api/admin-promotions.ts y lib/admin/promotions.ts
// (RT-B4, RT-B6, RN-09, D-015, D-B5): sin servidor, sin red directa, sin consola, sin HTML, sin cálculo de importes ni de estado.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
const EOL = '\n';
const NONE = 0;
const SIX = 6;
const MIN_LITERAL = 8;
const FILES = { api: 'src/lib/api/admin-promotions.ts', util: 'src/lib/admin/promotions.ts' };
const ALL = Object.values(FILES);

// Solo líneas de código: se descartan comentarios de línea y de bloque.
const code = (f: string) =>
  readFileSync(join(FRONTEND, f), 'utf8')
    .split(EOL)
    .filter((l) => !['//', '/*', '*'].some((c) => l.trimStart().startsWith(c)))
    .join(EOL);
const importLines = (f: string) => code(f).split(EOL).filter((l) => l.includes('import ') || l.includes('from ') || l.includes('require('));
/** Destinos de los `from '…'`, sin expresiones regulares. */
const targets = (f: string): string[] =>
  importLines(f)
    .map((l) => l.split(" from '")[1]?.split("'")[0])
    .filter((t): t is string => Boolean(t));
/** Cuerpo de cada función exportada, con su nombre. */
const exportedFns = (f: string): { name: string; text: string }[] =>
  code(f)
    .split('export ')
    .slice(1)
    .filter((c) => c.startsWith('function ') || c.startsWith('async function '))
    .map((c) => ({ name: c.replace('async ', '').slice('function '.length).split('(')[0].trim(), text: c }));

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

  test('el cliente de API solo importa de ./http (tipos y ApiError)', () => {
    expect(targets(FILES.api).filter((t) => t !== './http')).toEqual([]);
  });

  test('las utilidades solo importan de lib/ (api, format, admin)', () => {
    expect(targets(FILES.util).filter((t) => !t.startsWith('./') && !t.startsWith('../api/') && t !== '../format')).toEqual([]);
  });

  test('las utilidades reutilizan parseSoles (lib/admin/money) y formatMoney (lib/format) en vez de reescribirlos', () => {
    expect(targets(FILES.util)).toEqual(expect.arrayContaining(['./money', '../format']));
    expect(code(FILES.util)).toContain('parseSoles');
    expect(code(FILES.util)).toContain('formatMoney');
  });
});

describe('cliente de API: solo por el transporte', () => {
  test('sin fetch, XMLHttpRequest, WebSocket, cookies, almacenamiento ni URLs fijas', () => {
    const c = code(FILES.api);
    const banned = ['fetch(', 'XMLHttpRequest', 'WebSocket', 'document.cookie', 'localStorage', 'sessionStorage', 'API_BASE_URL', '127.0.0.1', 'localhost', 'http://', 'https://'];
    expect(banned.filter((b) => c.includes(b))).toEqual([]);
  });

  test('exporta exactamente las seis funciones del paquete y todas reciben el transporte primero', () => {
    const fns = exportedFns(FILES.api);
    expect(fns.map((f) => f.name).sort()).toEqual(['activatePromotion', 'createPromotion', 'deactivatePromotion', 'getPromotion', 'listPromotions', 'updatePromotion']);
    expect(fns).toHaveLength(SIX);
    expect(fns.filter((f) => !f.text.slice(f.text.indexOf('(') + 1).trimStart().startsWith('t: Transport'))).toEqual([]);
  });

  test('las rutas, bajo /promotions/admin/promotions, y solo GET, POST y PATCH', () => {
    const c = code(FILES.api);
    expect(c).toContain('/promotions/admin/promotions');
    expect(c).toContain('activate');
    expect(c).toContain('deactivate');
    expect(["method: 'PUT'", "method: 'DELETE'"].filter((m) => c.includes(m))).toEqual([]);
    expect(["method: 'GET'", "method: 'POST'", "method: 'PATCH'"].filter((m) => !c.includes(m))).toEqual([]);
  });

  test('activate y deactivate no llevan cuerpo; get y list tampoco', () => {
    const fns = exportedFns(FILES.api);
    ['activatePromotion', 'deactivatePromotion', 'getPromotion', 'listPromotions'].forEach((n) => {
      const text = fns.find((f) => f.name === n)?.text ?? '';
      expect(text, n).not.toContain('body');
    });
  });

  test('el id de la ruta se codifica (encodeURIComponent)', () => {
    expect(code(FILES.api)).toContain('encodeURIComponent');
  });

  test('no envía identidad ni cabeceras propias', () => {
    const c = code(FILES.api);
    expect(['user_id', 'actor_id', 'headers:', 'Authorization', 'Bearer'].filter((b) => c.includes(b))).toEqual([]);
  });

  test('los textos de interfaz no viven en el cliente de API', () => {
    const spanish = ['No tienes permiso', 'Inténtalo de nuevo', 'Completa este campo'];
    expect(spanish.filter((t) => code(FILES.api).includes(t))).toEqual([]);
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

  test('los textos MSG_PROMO_* viven en las utilidades y se declaran como constantes', () => {
    expect(code(FILES.util)).toContain('MSG_PROMO_');
  });
});

describe('importes, estado y fechas (RN-09, D-015, D-B5, PROMOTIONS-R9)', () => {
  test.each(ALL)('%s: ninguna aritmética sobre `amount` ni acumulación de importes', (f) => {
    const c = code(f);
    const banned = ['.amount *', '.amount +', '.amount -', '.amount /', 'amount_off *', 'percent_off *', 'percent_off /', 'price *', 'reduce(', 'Math.round', 'Math.floor', 'Math.ceil', 'parseFloat'];
    expect(banned.filter((b) => c.includes(b))).toEqual([]);
  });

  test('las utilidades no formatean importes por su cuenta: se usa formatMoney', () => {
    expect(['Intl.NumberFormat', 'toLocaleString', 'toFixed'].filter((b) => code(FILES.util).includes(b))).toEqual([]);
  });

  test('el estado lo da el servidor: las utilidades no leen el reloj ni comparan las fechas con `now`', () => {
    const c = code(FILES.util);
    expect(['Date.now(', 'new Date()', 'performance.now', 'setTimeout', 'setInterval'].filter((b) => c.includes(b))).toEqual([]);
  });

  test('las fechas de Lima no pasan por el analizador de fechas del navegador ni por la zona del equipo', () => {
    const c = code(FILES.util);
    const banned = [
      "new Date('",
      'new Date(`',
      'new Date("',
      'getTimezoneOffset(',
      'getFullYear(',
      'getMonth(',
      'getDate(',
      'getDay(',
      'getHours(',
      'getMinutes(',
      'toLocaleDateString',
      'toLocaleTimeString',
    ];
    expect(banned.filter((b) => c.includes(b))).toEqual([]);
  });

  test('si construye fechas con `new Date(`, parte de Date.UTC (números, no texto local)', () => {
    const c = code(FILES.util);
    if (c.includes('new Date(')) expect(c).toContain('Date.UTC(');
  });
});
