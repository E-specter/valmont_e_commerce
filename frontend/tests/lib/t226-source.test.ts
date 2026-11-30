import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import * as customersApi from '../../src/lib/api/admin-customers';
import * as auditApi from '../../src/lib/api/admin-audit';
import * as customers from '../../src/lib/admin/customers';
import * as audit from '../../src/lib/admin/audit';

// T-226 · prueba de código fuente (RT-B4, RT-B6, RT-B7, RT-IP1…RT-IP3, RT-CA1…RT-CA4, PV-2, PV-5, PV-7, PV-8): los clientes de API y las
// utilidades no tocan el servidor ni la red; las páginas y componentes no tienen JavaScript de cliente, HTML crudo, consola ni precarga.
const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), '../..');
const EOL = '\n';
const NONE = 0;
const LIB = [
  'src/lib/api/admin-customers.ts',
  'src/lib/admin/customers.ts',
  'src/lib/api/admin-audit.ts',
  'src/lib/admin/audit.ts',
];
const API = ['src/lib/api/admin-customers.ts', 'src/lib/api/admin-audit.ts'];
const PAGES = [
  'src/pages/admin/clientes/index.astro',
  'src/pages/admin/clientes/[user_id].astro',
  'src/pages/admin/auditoria/index.astro',
  'src/pages/admin/auditoria/[entry_id].astro',
];
const COMPONENTS = [
  'CustomerFilters', 'CustomersTable', 'CustomerProfile', 'AuditFilters', 'AuditTable', 'AuditEntryCard', 'AuditChanges',
].map((n) => `src/components/admin/${n}.astro`);
const VIEWS = [...PAGES, ...COMPONENTS];
// Acepta "from './http'"; rechaza una línea sin origen.
// https://regex101.com/?regex=from%20%27(%5B%5E%27%5D%2B)%27&testString=import%20%7B%20x%20%7D%20from%20%27.%2Fhttp%27
const FROM = /from '([^']+)'/;
// Acepta "export function f(" y "export async function f("; rechaza "function f(".
// https://regex101.com/?regex=export%20(%3F%3Aasync%20)%3Ffunction%20&testString=export%20async%20function%20f(
const EXPORTED = /export (?:async )?function /;
// Acepta "method: 'GET'" y captura GET; rechaza "method = 'GET'".
// https://regex101.com/?regex=method%3A%20%27(%5BA-Z%5D%2B)%27&flags=g&testString=method%3A%20%27GET%27
const METHOD = /method: '([A-Z]+)'/g;
// Acepta "<script>" y "<script type=...": rechaza "<scripts" (otra etiqueta).
// https://regex101.com/?regex=%3Cscript%5B%5Cs%3E%5D&testString=%3Cscript%3E
const SCRIPT_TAG = /<script[\s>]/;
// Acepta " client:load" y las otras directivas de isla; rechaza "client-side".
// https://regex101.com/?regex=%5Cs(client%3A(load%7Cidle%7Cvisible%7Cmedia%7Conly))&testString=%3CX%20client%3Aload%2F%3E
const CLIENT_DIRECTIVE = /\sclient:(load|idle|visible|media|only)/;
// Acepta "title={customer.email}" (un dato personal dentro de un title); rechaza "title=\"Cliente\"".
// https://regex101.com/?regex=title%3D%5C%7B%5B%5E%7D%5D*(full_name%7Cemail%7Cphone%7Cbirth_date)&testString=title%3D%7Bc.email%7D
const TITLE_DATA = /title=\{[^}]*(full_name|email|phone|birth_date)/;
// Acepta "data-x={c.phone}"; rechaza "data-x=\"1\"".
// https://regex101.com/?regex=data-%5Ba-z-%5D%2B%3D%5C%7B%5B%5E%7D%5D*(full_name%7Cemail%7Cphone%7Cbirth_date)&testString=data-x%3D%7Bc.phone%7D
const DATA_ATTR = /data-[a-z-]+=\{[^}]*(full_name|email|phone|birth_date)/;
const read = (f: string): string => readFileSync(join(FRONTEND, f), 'utf8');
// Solo líneas de código: se descartan comentarios de línea y de bloque.
const code = (f: string): string =>
  read(f)
    .split(EOL)
    .filter((l) => !['//', '/*', '*'].some((c) => l.trimStart().startsWith(c)))
    .join(EOL);
const importLines = (f: string): string[] => code(f).split(EOL).filter((l) => l.includes('import ') || l.includes('from ') || l.includes('require('));

describe('los archivos del paquete existen y exportan lo acordado', () => {
  test.each([...LIB, ...VIEWS])('%s existe', (f) => {
    expect(existsSync(join(FRONTEND, f))).toBe(true);
  });

  test('admin-customers.ts: solo las dos funciones de lectura', () => {
    const fns = Object.entries(customersApi).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(fns).toEqual(['getCustomer', 'listCustomers']);
  });

  test('admin-audit.ts: solo las tres funciones de lectura', () => {
    const fns = Object.entries(auditApi).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(fns).toEqual(['getAuditEntry', 'getAuditFilters', 'listAuditLog']);
  });

  test('customers.ts y audit.ts: las firmas públicas del paquete', () => {
    const c = ['CUSTOMER_ROLES', 'CUSTOMER_ROLE_LABEL', 'CUSTOMER_ROLE_FILTER_LABEL', 'rolePill', 'customerName', 'customerEmail', 'privacyLabel', 'marketingLabel', 'parseCustomerQuery', 'customerQueryString', 'customerBackQuery', 'customerFieldErrors'];
    const a = ['AUDIT_ACTION_LABEL', 'AUDIT_ENTITY_LABEL', 'actionLabel', 'actionOption', 'entityLabel', 'entityHref', 'roleLabel', 'actorView', 'parseAuditQuery', 'auditQueryString', 'auditBackQuery', 'parseEntryId', 'changeRows', 'cellText', 'auditFieldErrors'];
    expect(c.filter((n) => !(n in customers))).toEqual([]);
    expect(a.filter((n) => !(n in audit))).toEqual([]);
  });
});

describe('capas y servidor', () => {
  test.each(LIB)('%s no importa de lib/server, astro:env, node:, supabase ni del entorno', (f) => {
    const banned = ['astro:env', 'lib/server', "/server'", '/server"', 'node:', 'astro:middleware', 'supabase', 'api/server'];
    expect(importLines(f).filter((l) => banned.some((b) => l.includes(b)))).toEqual([]);
    expect(['process.env', 'import.meta.env'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(LIB)('%s no importa de components/ ni de pages/', (f) => {
    expect(importLines(f).filter((l) => l.includes('components/') || l.includes('/pages/'))).toEqual([]);
  });

  test.each(LIB)('%s solo importa de lib/ (./…, ../api/…, ../admin/…, ../format)', (f) => {
    const targets = importLines(f).map((l) => FROM.exec(l)?.[1]).filter(Boolean) as string[];
    expect(targets.filter((t) => !t.startsWith('./') && !t.startsWith('../api/') && !t.startsWith('../admin/') && t !== '../format')).toEqual([]);
  });

  test('lib/admin/messages.ts no se toca: sin MSG_CUS_* ni MSG_AUD_*', () => {
    const messages = read('src/lib/admin/messages.ts');
    expect(['MSG_CUS_', 'MSG_AUD_'].filter((w) => messages.includes(w))).toEqual([]);
  });
});

describe('clientes de API: solo por el transporte y solo lectura (RT-CA1)', () => {
  test.each(API)('%s: sin fetch, XMLHttpRequest, WebSocket, cookies, almacenamiento ni URLs fijas', (f) => {
    const banned = ['fetch(', 'fetch ', 'XMLHttpRequest', 'WebSocket', 'document.cookie', 'localStorage', 'sessionStorage', 'API_BASE_URL', '127.0.0.1', 'localhost', 'http://', 'https://'];
    expect(banned.filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(API)('%s: ningún método distinto de GET', (f) => {
    const methods = [...code(f).matchAll(METHOD)].map((m) => m[1]);
    expect(methods.length).toBeGreaterThan(NONE);
    expect(methods.filter((m) => m !== 'GET')).toEqual([]);
    expect(code(f)).not.toContain('body:');
  });

  test.each(API)('%s: toda función exportada recibe el transporte como primer parámetro', (f) => {
    const exported = code(f).split(EXPORTED).slice(1);
    expect(exported.length).toBeGreaterThan(NONE);
    expect(exported.filter((chunk) => !chunk.slice(chunk.indexOf('(') + 1).trimStart().startsWith('t: Transport'))).toEqual([]);
  });

  test.each(API)('%s: el id de la ruta se codifica y no se concatena sin codificar', (f) => {
    const c = code(f);
    expect(c).toContain('encodeURIComponent');
    expect(c.split(EOL).filter((l) => l.includes('path:') && l.includes('${') && !l.includes('encodeURIComponent') && !l.includes('enc('))).toEqual([]);
  });

  test('ninguna petición lleva la identidad del solicitante ni datos personales: el tipo del detalle no declara preferences', () => {
    const c = `${code(API[0])}${EOL}${code(API[1])}`;
    const query = c.split(EOL).filter((l) => l.includes('query:'));
    expect(query.filter((l) => ['user_id', 'birth_date', 'email'].some((k) => l.includes(k)))).toEqual([]);
    expect(code(API[0])).not.toContain('preferences');
  });
});

describe('privacidad y mensajes (RT-IP2, RT-B7)', () => {
  test.each(LIB)('%s: sin console.* ni debugger', (f) => {
    expect(['console.', 'debugger'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(LIB)('%s: sin innerHTML ni HTML incrustado', (f) => {
    expect(['innerHTML', 'set:html', 'dangerouslySetInnerHTML', 'insertAdjacentHTML'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(['src/lib/admin/customers.ts', 'src/lib/admin/audit.ts'])('%s no refleja el message ni el msg del servidor', (f) => {
    expect(['.message', '.msg', 'e.message', 'error.message'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test('customers.ts no calcula la edad ni recuentos (RT-CA3)', () => {
    const c = code('src/lib/admin/customers.ts');
    expect(['getFullYear', 'getTime', 'Date.now', 'new Date()', 'order_count +', 'order_count -', '.length +'].filter((b) => c.includes(b))).toEqual([]);
  });

  test.each(LIB)('%s: sin literales que dispararían el hook de secretos (RT-B4)', (f) => {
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

describe('páginas y componentes: sin JavaScript de cliente, HTML crudo, consola ni precarga (PV-2, PV-5, PV-7, PV-8)', () => {
  test.each(VIEWS)('%s: sin <script>, islas ni directivas client:', (f) => {
    const c = code(f);
    expect(c).not.toMatch(SCRIPT_TAG);
    expect(c).not.toMatch(CLIENT_DIRECTIVE);
    expect(c).not.toContain('is:inline');
  });

  test.each(VIEWS)('%s: sin set:html, innerHTML, console ni fetch directo', (f) => {
    const c = code(f);
    expect(['set:html', 'innerHTML', 'console.', 'debugger', 'fetch(', 'localStorage', 'sessionStorage', 'document.cookie'].filter((b) => c.includes(b))).toEqual([]);
  });

  test.each(PAGES)('%s: SSR, sin prerender, no-store y 405 si no es GET', (f) => {
    const c = code(f);
    expect(c).toContain('export const prerender = false');
    expect(c).toContain('private, no-store');
    expect(c).toContain('405');
    expect(c).toContain('GET');
    expect(c).toContain('requireAdmin');
  });

  test.each(PAGES)('%s: no define POST ni otro método de escritura', (f) => {
    const c = code(f);
    expect(['export const POST', 'export async function POST', 'export const PUT', 'export const PATCH', 'export const DELETE'].filter((b) => c.includes(b))).toEqual([]);
  });

  test.each(PAGES)('%s: nunca vuelca un ApiError ni sus mensajes a la página', (f) => {
    expect(['.message', '.msg', 'e.details', 'JSON.stringify(e'].filter((b) => code(f).includes(b))).toEqual([]);
  });

  test.each(PAGES)('%s: ningún dato va a title ni a atributos data-/aria-label con valores del cliente', (f) => {
    const c = code(f);
    expect(c).not.toMatch(TITLE_DATA);
    expect(c).not.toMatch(DATA_ATTR);
  });

  test('«Ver cliente» y los enlaces al detalle de cliente declaran data-astro-prefetch="false" (PV-5)', () => {
    const files = ['src/components/admin/OrderDelivery.astro', 'src/components/admin/CustomersTable.astro', 'src/components/admin/AuditTable.astro', 'src/components/admin/AuditEntryCard.astro'];
    files.forEach((f) => expect(read(f), f).toContain('data-astro-prefetch="false"'));
  });

  test('la configuración de Astro no activa la precarga global (un prefetch registraría una apertura que nadie hizo)', () => {
    expect(read('astro.config.mjs')).not.toContain('prefetch');
  });
});
