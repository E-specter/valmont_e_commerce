// Ayudantes de T-191 · E2E del asistente de punta a punta con el BACKEND REAL y el modelo simulado (`ASSISTANT_PROVIDER=fake`).
// Cada suite levanta su propio backend (uvicorn del `.venv` de este árbol, puerto libre, entorno del PROCESO: `.env` no se toca) y el servidor de producción de Astro
// apuntando a él (`startSite` de T-167, requiere `npm run build`). Nada usa :4321 ni :8000. La sesión es REAL (Supabase local); los usuarios `qa-t126-t191*` se crean
// aquí y se borran al terminar (el perfil cae en cascada a las cuatro tablas del asistente). El registro de acceso de uvicorn es la evidencia de qué llegó al backend.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { sessionCookies, signIn, createUser, deleteUser, type CookiePair, type LiveEnv } from '../../tests/helpers/supabase-live';
import { startSite } from './t167';

const REPO = resolve(import.meta.dirname, '../../..');
const BACKEND = resolve(REPO, 'backend');
const LOOPBACK = '127.0.0.1';
const READY_TIMEOUT_MS = 90_000;
const POLL_MS = 300;
const TAIL = 2000;
const OK = 200;
const DB_CONTAINER = 'supabase_db_valmont';
const PSQL_TIMEOUT_MS = 30_000;
// Acepta "3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza cualquier otra cosa (se interpola en SQL).
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D(-%5B0-9a-f%5D%7B4%7D)%7B3%7D-%5B0-9a-f%5D%7B12%7D%24&testString=3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// Acepta la línea de acceso de la solicitud y captura método, ruta y estado. Desde T-224 el backend registra cada solicitud él mismo (nivel INFO, `valmont.shared.logs`) y
// silencia `uvicorn.access`; se mantiene también el formato de uvicorn por si se reactiva:
//   '2026-11-30 14:20:54,205 INFO [<id>] valmont.shared.logs: POST /api/v1/assistant/messages 401'  y  '127.0.0.1:5 - "POST /api/v1/assistant/messages HTTP/1.1" 200 OK'
const ACCESS = /(?:"|valmont\.shared\.logs: )(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS) (\S+?)(?: HTTP\/1\.1")? (\d{3})/g;

// Acepta la línea de un turno del asistente (R15, sin contenido): "assistant turn mode=product quick_action=catalog provider=X ... rounds=0 tools=- ... outcome=ok".
// https://regex101.com/?regex=assistant%20turn%20mode%3D(%5CS%2B)%20quick_action%3D(%5CS%2B)%20provider%3D(%5CS%2B)%20model%3D(%5CS%2B)%20served_by%3D(%5CS%2B)%20rounds%3D(%5Cd%2B)%20tools%3D(%5CS%2B).*%3F%20outcome%3D(%5CS%2B)&flags=g
const TURN = /assistant turn mode=(\S+) quick_action=(\S+) provider=(\S+) model=(\S+) served_by=(\S+) rounds=(\d+) tools=(\S+).*? outcome=(\S+)/g;

export type Hit = { method: string; path: string; status: number };
/** Un turno de `POST /messages` tal como lo registra el backend (R15: sin mensaje, chat ni identidad). */
export type Turn = { mode: string; quickAction: string; provider: string; rounds: number; tools: string; outcome: string };
export type Backend = {
  origin: string;
  apiBase: string;
  /** Solicitudes que llegaron a este backend (del registro de acceso de uvicorn). */
  hits(): Hit[];
  /** Solo las del asistente. */
  assistantHits(): Hit[];
  /** Turnos que registró el backend (línea `assistant turn …`). */
  turns(): Turn[];
  log(): string;
  stop(): void;
};

const freePort = (): Promise<number> =>
  new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, LOOPBACK, () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

const pythonOf = (): string => {
  const win = resolve(BACKEND, '.venv/Scripts/python.exe');
  const nix = resolve(BACKEND, '.venv/bin/python');
  const found = [win, nix].find((p) => existsSync(p));
  if (!found) throw new Error('Falta backend/.venv: ejecuta `uv sync` en backend/.');
  return found;
};

/** Mata el proceso y sus hijos (en Windows `kill()` no alcanza al proceso nieto). */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGKILL');
  } catch {
    // ya terminó
  }
}

/** Levanta el backend de este árbol con `overrides` en el ENTORNO del proceso (nunca en `.env`). */
export async function startBackend(overrides: Record<string, string>): Promise<Backend> {
  const port = await freePort();
  let output = '';
  const child = spawn(pythonOf(), ['-m', 'uvicorn', 'valmont.main:app', '--host', LOOPBACK, '--port', String(port)], {
    cwd: BACKEND,
    env: { ...process.env, ...overrides },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d: Buffer) => (output += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (output += d.toString()));
  const origin = `http://${LOOPBACK}:${port}`;
  const deadline = Date.now() + READY_TIMEOUT_MS;
  const waitReady = async (): Promise<void> => {
    if (child.exitCode !== null) throw new Error(`el backend terminó (${child.exitCode}):\n${output.slice(-TAIL)}`);
    const up = await fetch(`${origin}/api/v1/catalog/categories`).then(
      (r) => r.status > 0,
      () => false,
    );
    if (up) return;
    if (Date.now() > deadline) throw new Error(`el backend no arrancó a tiempo:\n${output.slice(-TAIL)}`);
    await new Promise((r) => setTimeout(r, POLL_MS));
    return waitReady();
  };
  await waitReady();
  const hits = (): Hit[] => [...output.matchAll(ACCESS)].map((m) => ({ method: m[1], path: m[2], status: Number(m[3]) }));
  return {
    origin,
    apiBase: origin,
    hits,
    assistantHits: () => hits().filter((h) => h.path.startsWith('/api/v1/assistant')),
    turns: () =>
      [...output.matchAll(TURN)].map((m) => ({ mode: m[1], quickAction: m[2], provider: m[3], rounds: Number(m[6]), tools: m[7], outcome: m[8] })),
    log: () => output,
    stop: () => killTree(child),
  };
}

// --- usuarios de la suite ------------------------------------------------------------------------------------------------------------------------------
export type Customer = { id: string; email: string; token: string; cookies: CookiePair[] };

function psql(sql: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], {
    encoding: 'utf8',
    timeout: PSQL_TIMEOUT_MS,
  }).trim();
}
const own = (id: string): string => {
  if (!UUID.test(id)) throw new Error('id de usuario no válido');
  return `user_id = '${id}' AND user_id IN (SELECT id FROM auth.users WHERE email LIKE 'qa-t126-t191%')`;
};

/** Crea un usuario `qa-t126-t191*` (prefijo de los ayudantes de Supabase de la casa) con sesión real y su perfil (creado de forma perezosa por el backend). */
export async function createCustomer(env: LiveEnv, apiBase: string, tag: string, role: 'admin' | 'customer' = 'customer'): Promise<Customer> {
  const user = await createUser(env, `t191${tag}`);
  const session = await signIn(env, user);
  const cookies = await sessionCookies(env, session);
  const res = await fetch(`${apiBase}/api/v1/identity/me`, { headers: { authorization: `Bearer ${session.access_token}` } });
  if (res.status !== OK) throw new Error(`GET /identity/me → ${res.status}`);
  if (role === 'admin') {
    const out = psql(`UPDATE app.profiles SET role = 'admin' WHERE ${own(user.id)} RETURNING user_id`);
    if (!out.includes(user.id)) throw new Error('no se cambió el rol: el usuario no es de la suite');
  }
  return { id: user.id, email: user.email, token: session.access_token, cookies };
}

/** Borra el perfil (cascada a gustos, último chat y evidencia del aviso) y el usuario de Auth. */
export async function dropCustomer(env: LiveEnv, c: Customer | undefined): Promise<void> {
  if (!c) return;
  await deleteUser(env, { id: c.id, email: c.email, secret: '' });
}

/** Cuenta las filas de las tablas del asistente de un usuario de la suite (verificación de la limpieza y de los borrados). */
export function rowsOf(c: Customer): { tastes: number; conversation: number; notices: number } {
  if (!UUID.test(c.id)) throw new Error('id de usuario no válido');
  const count = (table: string): number => Number(psql(`SELECT count(*) FROM app.${table} WHERE ${own(c.id)}`));
  return { tastes: count('assistant_tastes'), conversation: count('assistant_conversations'), notices: count('assistant_notice_acceptances') };
}

// Acepta un código de vocabulario cerrado: "elegant" casa; "Elegant 1" no.
// https://regex101.com/?regex=%5E%5Ba-z_%5D%7B1%2C20%7D%24&testString=elegant
const CODE = /^[a-z_]{1,20}$/;
// Acepta una evidencia corta sin comillas ni símbolos: "Pediste algo refinado" casa; "x'; DROP" no.
// https://regex101.com/?regex=%5E%5BA-Za-z%C3%81%C3%89%C3%8D%C3%93%C3%9A%C3%A1%C3%A9%C3%AD%C3%B3%C3%BA%C3%B1%20%5D%7B1%2C100%7D%24&testString=Pediste%20algo%20refinado
const EVIDENCE = /^[A-Za-zÁÉÍÓÚáéíóúñ ]{1,100}$/;

/** Siembra un gusto INFERIDO (el modelo simulado no deduce gustos): solo para un usuario de la suite, con vocabulario cerrado y caducidad a 170 días. */
export function seedInferred(c: Customer, key: 'style' | 'usage', value: string, evidence: string): void {
  if (!UUID.test(c.id) || !CODE.test(value) || !EVIDENCE.test(evidence)) throw new Error('valor no admitido');
  const out = psql(
    `INSERT INTO app.assistant_tastes (user_id, key, value, status, evidence, expires_at) SELECT p.user_id, '${key}', to_jsonb('${value}'::text), 'inferred', '${evidence}', now() + interval '170 days' FROM app.profiles p WHERE p.user_id = '${c.id}' AND p.user_id IN (SELECT id FROM auth.users WHERE email LIKE 'qa-t126-t191%') RETURNING user_id`,
  );
  if (!out.includes(c.id)) throw new Error('no se sembró: el usuario no es de la suite');
}

/** Siembra la aceptación de una versión del aviso (p. ej. la 1 de antes de T-205): el backend ya no admite aceptarla por la API. Solo usuarios de la suite. */
export function seedNotice(c: Customer, version: string): void {
  if (!UUID.test(c.id) || !/^[0-9]{1,3}$/.test(version)) throw new Error('valor no admitido');
  const out = psql(
    `INSERT INTO app.assistant_notice_acceptances (user_id, version) SELECT p.user_id, '${version}' FROM app.profiles p WHERE p.user_id = '${c.id}' AND p.user_id IN (SELECT id FROM auth.users WHERE email LIKE 'qa-t126-t191%') RETURNING user_id`,
  );
  if (!out.includes(c.id)) throw new Error('no se sembró: el usuario no es de la suite');
}

/** Cookies de sesión en un contexto del navegador para el sitio `origin`. */
export const loginAs = (context: BrowserContext, c: Customer, origin: string): Promise<void> =>
  context.addCookies(c.cookies.map((k) => ({ name: k.name, value: k.value, url: origin, httpOnly: true, sameSite: 'Lax' as const })));

// --- servidor de la tienda -----------------------------------------------------------------------------------------------------------------------------
export type Store = { origin: string; stop(): void; log(): string };
/**
 * Servidor de producción de Astro apuntando a `apiBase`. Se sirve como `localhost` (no `127.0.0.1`): la ruta `/bff` compara el `Origin` del navegador con
 * el origen que Astro ve, que es `http://localhost:<puerto>` aunque se llegue por 127.0.0.1 (con 127.0.0.1 todo POST daría 403).
 */
export async function startStore(apiBase: string, env: LiveEnv): Promise<Store> {
  const site = await startSite(apiBase, env);
  return { origin: site.origin.replace(LOOPBACK, 'localhost'), stop: site.stop, log: site.log };
}

/** Llamada JSON directa a un backend con el token de un cliente de la suite (preparación de datos, nunca la prueba en sí). */
export async function apiCall<T = unknown>(
  apiBase: string,
  c: Customer,
  method: string,
  path: string,
  opts: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; body: T }> {
  const res = await fetch(`${apiBase}/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${c.token}`, ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...opts.headers },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const raw = await res.text();
  return { status: res.status, body: (raw ? JSON.parse(raw) : undefined) as T };
}

// --- consultas del widget (por rol y nombre accesible, no por clases) ----------------------------------------------------------------------------------
// Acepta el lanzador del widget: "Chat con IA" casa; "Cerrar el asistente" no.
// https://regex101.com/?regex=chat%20con%20ia&flags=i
export const LAUNCHER = /chat con ia/i;
export const widget = (page: Page): Locator => page.locator('valmont-assistant');
export const launcher = (page: Page): Locator => widget(page).getByRole('button', { name: LAUNCHER });
export const windowOf = (page: Page): Locator => widget(page).getByRole('dialog');
export const logOf = (page: Page): Locator => windowOf(page).getByRole('log');
/** Los mensajes del asistente (párrafos que siguen al rótulo «Asistente»). */
export const bubbles = (page: Page): Locator => logOf(page).locator('.vmw-msg:not(.vmw-msg--user) > .vmw-bubble');
export const userBubbles = (page: Page): Locator => logOf(page).locator('.vmw-msg--user > .vmw-bubble');
export const cardsOf = (page: Page): Locator => logOf(page).locator('a.vmw-card');
export const textbox = (page: Page): Locator => windowOf(page).getByRole('textbox');
const ACCEPT = 'Entendido';

/** Abre la página, el widget y espera a que termine de comprobar la sesión. */
export async function openWidget(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await launcher(page).click();
  await expect(windowOf(page)).toBeVisible();
  await expect(windowOf(page).getByText('Comprobando tu sesión…')).toHaveCount(0);
}
/** Pulsa «Entendido» y espera a que aparezca el campo de texto. */
export async function acceptNotice(page: Page): Promise<void> {
  await windowOf(page).getByRole('button', { name: ACCEPT }).click();
  await expect(textbox(page)).toBeVisible();
}
export async function say(page: Page, text: string): Promise<void> {
  await textbox(page).fill(text);
  await page.keyboard.press('Enter');
}
/** Respuestas de `POST /bff/assistant/messages` (estado y cuerpo) a medida que llegan. */
export function recordReplies(page: Page): { status: number; body: Record<string, unknown> | null }[] {
  const seen: { status: number; body: Record<string, unknown> | null }[] = [];
  page.on('response', (r) => {
    if (r.request().method() !== 'POST' || !new URL(r.url()).pathname.endsWith('/bff/assistant/messages')) return;
    void r.json().then(
      (body: Record<string, unknown>) => seen.push({ status: r.status(), body }),
      () => seen.push({ status: r.status(), body: null }),
    );
  });
  return seen;
}

// --- pedidos de la suite (checkout) ------------------------------------------------------------------------------------------------------------------
const SUITE_EMAIL = "email LIKE 'qa-t126-t191%'";

/**
 * Borra los pedidos (con pagos, reservas, movimientos, líneas, entrega e historial) y los carritos de los clientes de ESTA suite y devuelve `on_hand` del
 * producto a su valor inicial. Una sola transacción; la subconsulta exige el correo `qa-t126-t191%`, así que nunca toca pedidos de otros usuarios.
 * Límite conocido: `app.audit_log` es inmutable y conserva sus filas de auditoría.
 */
export function purgeOrders(users: Customer[], productId: string, onHand: number): void {
  const ids = users.map((u) => u.id);
  if (ids.length === 0 || !ids.every((i) => UUID.test(i)) || !UUID.test(productId)) throw new Error('id no válido');
  const owners = ids.map((i) => `'${i}'`).join(', ');
  const mine = `(SELECT o.id FROM app.orders o WHERE o.user_id IN (${owners}) AND o.user_id IN (SELECT id FROM auth.users WHERE ${SUITE_EMAIL}))`;
  psql(
    [
      `DELETE FROM app.payment_attempts WHERE order_id IN ${mine}`,
      `DELETE FROM app.stock_reservations WHERE order_id IN ${mine}`,
      `DELETE FROM app.stock_movements WHERE order_id IN ${mine}`,
      `DELETE FROM app.order_status_history WHERE order_id IN ${mine}`,
      `DELETE FROM app.order_lines WHERE order_id IN ${mine}`,
      `DELETE FROM app.deliveries WHERE order_id IN ${mine}`,
      `DELETE FROM app.orders WHERE id IN ${mine}`,
      `DELETE FROM app.carts WHERE user_id IN (${owners}) AND user_id IN (SELECT id FROM auth.users WHERE ${SUITE_EMAIL})`,
      `UPDATE app.inventory_items SET on_hand = ${Math.trunc(onHand)} WHERE product_id = '${productId}'`,
    ].join('; '),
  );
}
