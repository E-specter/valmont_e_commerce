import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import * as api from '../../src/lib/api/admin-inventory';
import * as inv from '../../src/lib/admin/inventory';

// T-211 · prueba de código fuente de lib/api/admin-inventory.ts y lib/admin/inventory.ts (RT-B4, RT-B6, RT-B7,
// RT-IP1…RT-IP3, RN-09): solo por el transporte, sin servidor, sin red directa, sin consola y sin identidad ni
// cifras calculadas en el cliente.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
const EOL = '\n';
const NONE = 0;
const MIN_MSG = 7;
const FILES = { api: 'src/lib/api/admin-inventory.ts', utils: 'src/lib/admin/inventory.ts' };
const ALL = Object.values(FILES);
// Acepta "from './http'"; rechaza una línea sin origen.
// https://regex101.com/?regex=from%20%27(%5B%5E%27%5D%2B)%27&testString=import%20%7B%20x%20%7D%20from%20%27.%2Fhttp%27
const FROM = /from '([^']+)'/;
// Acepta "export function f(" y "export async function f("; rechaza "function f(".
// https://regex101.com/?regex=export%20(%3F%3Aasync%20)%3Ffunction%20&testString=export%20async%20function%20f(
const EXPORTED = /export (?:async )?function /;
// Solo líneas de código: se descartan comentarios de línea y de bloque.
const code = (f: string) =>
  readFileSync(join(FRONTEND, f), 'utf8')
    .split(EOL)
    .filter((l) => !['//', '/*', '*'].some((c) => l.trimStart().startsWith(c)))
    .join(EOL);
const importLines = (f: string) => code(f).split(EOL).filter((l) => l.includes('import ') || l.includes('from ') || l.includes('require('));

describe('los archivos del paquete existen y exportan lo acordado', () => {
  test.each(ALL)('%s existe', (f) => {
    expect(existsSync(join(FRONTEND, f))).toBe(true);
  });

  test('admin-inventory.ts: funciones del cliente (sin borrar ni vender)', () => {
    const fns = Object.entries(api).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(fns).toEqual(['getInventorySettings', 'getStock', 'listStock', 'recordMovement', 'updateInventorySettings']);
  });

  test('inventory.ts: las firmas públicas del paquete', () => {
    const names = ['STOCK_STATUSES', 'STOCK_STATUS_LABEL', 'stockPill', 'MOVEMENT_KIND_LABEL', 'MOVEMENT_INPUT_OPTIONS', 'parseInventoryQuery', 'inventoryQueryString', 'parseMovementForm', 'parseThreshold', 'signedDelta', 'shortId', 'inventoryFieldErrors', 'conflictMessage'];
    expect(names.filter((n) => !(n in inv))).toEqual([]);
  });

  test('los MSG_INV_* viven en lib/admin/inventory.ts (y son al menos los 7 del paquete)', () => {
    const own = Object.keys(inv).filter((k) => k.startsWith('MSG_INV_'));
    expect(own.length).toBeGreaterThanOrEqual(MIN_MSG);
    own.forEach((k) => expect(typeof (inv as Record<string, unknown>)[k], k).toBe('string'));
  });
});

describe('capas y servidor', () => {
  test.each(ALL)('%s no importa de lib/server, astro:env, node:, supabase ni del entorno', (f) => {
    const banned = ['astro:env', 'lib/server', "/server'", '/server"', 'node:', 'astro:middleware', 'supabase', 'api/server'];
    expect(importLines(f).filter((l) => banned.some((b) => l.includes(b)))).toEqual([]);
    expect(['process.env', 'import.meta.env'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(ALL)('%s no importa de components/ ni de pages/', (f) => {
    expect(importLines(f).filter((l) => l.includes('components/') || l.includes('/pages/'))).toEqual([]);
  });

  test.each(ALL)('%s solo importa de lib/ (./…, ../api/…)', (f) => {
    const targets = importLines(f).map((l) => FROM.exec(l)?.[1]).filter(Boolean) as string[];
    expect(targets.filter((t) => !t.startsWith('./') && !t.startsWith('../api/'))).toEqual([]);
  });

  test('no modifica el resto de lib/admin: messages.ts no declara MSG_INV_*', () => {
    expect(readFileSync(join(FRONTEND, 'src/lib/admin/messages.ts'), 'utf8')).not.toContain('MSG_INV_');
  });
});

describe('cliente de API: solo por el transporte', () => {
  test('sin fetch, XMLHttpRequest, WebSocket, cookies, almacenamiento ni URLs fijas', () => {
    const c = code(FILES.api);
    const banned = ['fetch(', 'fetch ', 'XMLHttpRequest', 'WebSocket', 'document.cookie', 'localStorage', 'sessionStorage', 'API_BASE_URL', '127.0.0.1', 'localhost', 'http://', 'https://'];
    expect(banned.filter((b) => c.includes(b))).toEqual([]);
  });

  test('toda función exportada recibe el transporte como primer parámetro y usa método y ruta de /inventory/admin', () => {
    const c = code(FILES.api);
    const exported = c.split(EXPORTED).slice(1);
    expect(exported).toHaveLength(Object.values(api).filter((v) => typeof v === 'function').length);
    expect(exported.filter((chunk) => !chunk.slice(chunk.indexOf('(') + 1).trimStart().startsWith('t: Transport'))).toEqual([]);
    expect(c).toContain('/inventory/admin');
  });

  test('el id de la ruta se codifica con encodeURIComponent y no se concatena sin codificar', () => {
    const c = code(FILES.api);
    expect(c).toContain('encodeURIComponent');
    expect(c.split(EOL).filter((l) => l.includes('path:') && l.includes('${') && l.includes('productId') && !l.includes('enc(') && !l.includes('encodeURIComponent'))).toEqual([]);
  });

  test('sin identidad ni importes en lo que envía: ni user_id, ni actor_id, ni cálculo sobre amount', () => {
    const c = code(FILES.api);
    const body = c.split(EOL).filter((l) => l.includes('body'));
    expect(body.filter((l) => ['user_id', 'actor_id', 'order_id'].some((k) => l.includes(k)))).toEqual([]);
    expect(['.amount *', '.amount +', '.amount -', '.amount /'].filter((b) => c.includes(b))).toEqual([]);
  });

  test('el cuerpo del movimiento no menciona `venta` como tipo enviable', () => {
    const c = code(FILES.api);
    const bodyLines = c.split(EOL).filter((l) => l.includes('body:'));
    expect(bodyLines.filter((l) => l.includes('venta'))).toEqual([]);
  });
});

describe('privacidad y mensajes', () => {
  test.each(ALL)('%s: sin console.* ni debugger (RT-B7)', (f) => {
    expect(['console.', 'debugger'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(ALL)('%s: sin innerHTML ni HTML incrustado (los textos del servidor son texto)', (f) => {
    expect(['innerHTML', 'set:html', 'dangerouslySetInnerHTML', 'insertAdjacentHTML'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test('inventory.ts no formatea importes ni usa new Date(texto): no hay fechas ni dinero aquí', () => {
    const c = code(FILES.utils);
    expect(['Intl.NumberFormat', 'toLocaleString', 'toFixed', 'parseFloat', 'new Date('].filter((b) => c.includes(b))).toEqual([]);
  });

  test('inventory.ts no calcula la diferencia de un ajuste ni la disponibilidad (RT-IP1)', () => {
    const c = code(FILES.utils);
    expect(['on_hand -', 'on_hand +', 'reserved -', '.available =', 'available:'].filter((b) => c.includes(b))).toEqual([]);
  });

  test('inventory.ts no refleja el message ni el msg del servidor (RT-IP2)', () => {
    const c = code(FILES.utils);
    expect(['.message', '.msg', 'e.message', 'error.message'].filter((b) => c.includes(b))).toEqual([]);
  });

  test.each(ALL)('%s: sin literales que dispararían el hook de secretos (RT-B4)', (f) => {
    const watched = ['key', 'secret', 'password', 'token'];
    const minLiteral = 8;
    const offenders = code(f)
      .split(EOL)
      .filter((l) => {
        const lower = l.toLowerCase();
        const at = ['=', ':'].map((op) => lower.indexOf(op)).filter((i) => i >= NONE);
        if (at.length === NONE) return false;
        const left = lower.slice(NONE, Math.min(...at));
        const right = l.slice(Math.min(...at) + 1).trim();
        const literal = ["'", '"'].some((q) => right.startsWith(q) && right.split(q)[1].length >= minLiteral);
        return literal && watched.some((w) => left.includes(w));
      });
    expect(offenders).toEqual([]);
  });
});
