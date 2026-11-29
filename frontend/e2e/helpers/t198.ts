import { expect, type Locator, type Page } from '@playwright/test';
import { ASSISTANT_NOTICE_VERSION } from '../../src/lib/assistant/notice';

// T-198 · ayudantes de los E2E de «Mis gustos» y «Retomaste tu último chat». El API del asistente se simula en el navegador (`page.route` sobre
// /bff/assistant/*) con un estado en memoria que imita el servidor (SPEC §4 R6 y §7.1); el flujo con el proveedor simulado de punta a punta es T-191.
// Se consulta por rol y nombre accesible, no por clases. Puerto propio: `E2E_PORT=4351 npm run test:e2e -- e2e/t198-*.spec.ts`.
export const OK = 200;
export const NO_CONTENT = 204;
export const UNPROCESSABLE = 422;
export const NONE = 0;
export const ONE = 1;
export const TOUCH = 44;
export const TOLERANCE = 0.5;
const SMALL_W = 360;
const SMALL_H = 740;
const BUDGET_CENTS = 2_000_000;
const DIAMETER_MM = 40;
export const SMALL = { width: SMALL_W, height: SMALL_H };
export const NOTICE_VERSION = ASSISTANT_NOTICE_VERSION;
export const ACCOUNT_TAG = '0123456789abcdef';
export const EXPORT_FILE = 'valmont-mis-datos-asistente.json';
export const EXPIRES = '2026-11-29T20:30:00Z'; // 15:30 en Lima
const LABEL_CUT = 30;

export type Taste = { key: string; value: unknown; status: string; evidence: string | null; expires_at: string | null; updated_at: string };
export type Call = { method: string; path: string; body: unknown };

export const STYLE_INFERRED: Taste = {
  key: 'style', value: 'elegant', status: 'inferred', evidence: 'Pediste algo refinado para cenas', expires_at: '2027-05-28T03:00:00Z', updated_at: '2026-11-28T12:00:00Z',
};
export const BUDGET_CONFIRMED: Taste = { key: 'budget_max', value: BUDGET_CENTS, status: 'confirmed', evidence: null, expires_at: null, updated_at: '2026-11-28T12:00:00Z' };
export const DIAMETER_CONFIRMED: Taste = { key: 'case_diameter_mm_min', value: DIAMETER_MM, status: 'confirmed', evidence: null, expires_at: null, updated_at: '2026-11-28T12:00:00Z' };
export const SERVER_CHAT = {
  mode: 'recommendations',
  product_slug: null,
  messages: [
    { role: 'user', content: 'Busco un reloj elegante', at: '2026-11-28T12:00:00Z', cards: [] },
    { role: 'assistant', content: 'Con gusto, te muestro opciones.', at: '2026-11-28T12:00:05Z', cards: [] },
  ],
  updated_at: '2026-11-28T12:00:05Z',
  expires_at: EXPIRES,
};

// Acepta el lanzador del widget: "Chat con IA" casa; "Cerrar el asistente" no.
// https://regex101.com/?regex=chat%20con%20ia&flags=i
export const LAUNCHER = /chat con ia/i;
// Acepta el atajo de gustos: "Mis gustos" casa; "Mis pedidos" no.
// https://regex101.com/?regex=%5Emis%20gustos%24&flags=i
export const TASTES_BUTTON = /^mis gustos$/i;
// Acepta el control de quitar un gusto: "Quitar Estilo" casa; "Cambiar" no.
// https://regex101.com/?regex=quitar&flags=i
export const QUITAR = /quitar/i;
// Acepta el control de cambiar un gusto: "Cambiar Estilo" casa; "Quitar" no.
// https://regex101.com/?regex=cambiar&flags=i
export const CAMBIAR = /cambiar/i;
// Acepta el control de guardar el valor editado: "Guardar" casa; "Cancelar" no.
// https://regex101.com/?regex=%5Eguardar&flags=i
export const GUARDAR = /^guardar/i;
// Acepta el control de cancelar: "Cancelar" casa; "Guardar" no.
// https://regex101.com/?regex=cancelar&flags=i
export const CANCELAR = /cancelar/i;
// Acepta el control de borrar todos los gustos: "Borrar todos" casa; "Quitar" no.
// https://regex101.com/?regex=borrar%20todos&flags=i
export const BORRAR_TODOS = /borrar todos/i;
// Acepta el control que confirma el borrado: "Sí, borrar todos" casa; "Cancelar" no.
// https://regex101.com/?regex=s%5Bi%C3%AD%5D%2C%20borrar&flags=i
export const YES_BORRAR = /s[ií], borrar/i;
// Acepta el enlace de exportar los datos: "Exportar mis datos" casa; "Quitar" no.
// https://regex101.com/?regex=exportar&flags=i
export const EXPORTAR = /exportar/i;
// Acepta la oferta del panel vacío: "Ayúdame a elegir" casa; "Mis gustos" no.
// https://regex101.com/?regex=ay%5Bu%C3%BA%5Ddame%20a%20elegir&flags=i
export const AYUDAME = /ay[uú]dame a elegir/i;
// Acepta el rótulo de la evidencia: "Lo dedujimos de: algo" casa; "Confirmado" no.
// https://regex101.com/?regex=lo%20dedujimos%20de&flags=i
export const DEDUJIMOS = /lo dedujimos de/i;
// Acepta el estado inferido: "Estilo inferido" casa; "confirmado" no.
// https://regex101.com/?regex=inferido&flags=i
export const INFERIDO = /inferido/i;
// Acepta el estado confirmado: "Estilo confirmado" casa; "inferido" no.
// https://regex101.com/?regex=confirmado&flags=i
export const CONFIRMADO = /confirmado/i;
// Acepta el rótulo del gusto de estilo: "Estilo" casa; "Uso" no.
// https://regex101.com/?regex=estilo&flags=i
export const STYLE_LABEL = /estilo/i;
// Acepta el rótulo del presupuesto: "Presupuesto máx." casa; "Estilo" no.
// https://regex101.com/?regex=presupuesto&flags=i
export const BUDGET_LABEL = /presupuesto/i;
// Acepta el rótulo del aviso: "Retomaste tu último chat" casa; "Borrar conversación" no.
// https://regex101.com/?regex=retomaste%20tu%20%5Bu%C3%BA%5Dltimo%20chat&flags=i
export const RESUME = /retomaste tu [uú]ltimo chat/i;
// Acepta un control de borrado: "Borrar y empezar de nuevo" casa; "Cancelar" no.
// https://regex101.com/?regex=borrar&flags=i
export const BORRAR = /borrar/i;
// Acepta la hora de caducidad en Lima: "3:30 p. m." y "15:30" casa; "8:30 p. m." no.
// https://regex101.com/?regex=%5Cb%2815%3A30%7C0%3F3%3A30%29%5Cb&flags=
export const EXPIRY_TIME = /\b(15:30|0?3:30)\b/;
// Acepta la ruta de un gusto por clave: "/taste/style" casa; "/taste" no.
// https://regex101.com/?regex=%5E%2Ftaste%2F%28%5Ba-z_%5D%2B%29%24&flags=
export const TASTE_PATH = /^\/taste\/([a-z_]+)$/;

const NOT_FOUND = 404;
type Reply = { status: number; contentType?: string; headers?: Record<string, string>; body?: string };
const json = (body: unknown, status = OK): Reply => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const rejected = (t: Taste): Taste => ({ ...t, status: 'rejected', value: null, evidence: null, expires_at: null });

export type Mock = { calls: Call[]; tastes: () => Taste[]; failNextPut: () => void };

/** Cliente con sesión y el aviso aceptado; estado de gustos y de conversación en memoria. */
export async function mockAssistant(page: Page, opts: { tastes?: Taste[]; conversation?: unknown } = {}): Promise<Mock> {
  let tastes = (opts.tastes ?? []).map((t) => ({ ...t }));
  let conversation: unknown = opts.conversation ?? null;
  let failPut = false;
  const calls: Call[] = [];
  const state = () => ({
    enabled: true,
    account_tag: ACCOUNT_TAG,
    notice: { current_version: NOTICE_VERSION, accepted_version: NOTICE_VERSION, accepted_at: '2026-11-28T12:00:00Z' },
    care: { available: false, topics: [] },
    taste_count: tastes.filter((t) => t.status !== 'rejected').length,
    has_conversation: conversation !== null,
  });
  const quit = (key: string): void => {
    // inferido → rechazado; confirmado o rechazado → se borra la fila (R6)
    const quitted = (t: Taste): Taste[] => (t.status === 'inferred' ? [rejected(t)] : []);
    tastes = tastes.flatMap((t) => (t.key === key ? quitted(t) : [t]));
  };
  const respond = (method: string, path: string, body: Record<string, unknown> | null): Reply => {
    const key = TASTE_PATH.exec(path)?.[ONE];
    if (method === 'GET' && path === '/state') return json(state());
    if (method === 'GET' && path === '/conversation') return json({ conversation });
    if (method === 'DELETE' && path === '/conversation') {
      conversation = null;
      return { status: NO_CONTENT };
    }
    if (method === 'GET' && path === '/taste') return json({ tastes });
    if (method === 'DELETE' && path === '/taste') {
      tastes = [];
      return { status: NO_CONTENT };
    }
    if (method === 'GET' && path === '/taste/export') {
      const headers = { 'content-disposition': `attachment; filename="${EXPORT_FILE}"`, 'cache-control': 'no-store' };
      return { status: OK, contentType: 'application/json', headers, body: JSON.stringify({ exported_at: '2026-11-28T12:00:00Z', tastes, notice_acceptances: [], conversation: null }) };
    }
    if (method === 'PUT' && key && failPut) {
      failPut = false;
      return json({ error: { code: 'validation_error', message: 'El valor del gusto no es válido.', details: [] } }, UNPROCESSABLE);
    }
    if (method === 'PUT' && key) {
      const saved: Taste = { key, value: body?.value, status: 'confirmed', evidence: null, expires_at: null, updated_at: '2026-11-28T12:30:00Z' };
      tastes = [...tastes.filter((t) => t.key !== key), saved];
      return json(saved);
    }
    if (method === 'DELETE' && key) {
      quit(key);
      return { status: NO_CONTENT };
    }
    return json({ error: { code: 'not_found', message: 'No existe.', details: null } }, NOT_FOUND);
  };
  await page.route('**/bff/assistant/**', (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace('/bff/assistant', '');
    const raw = req.postData();
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    calls.push({ method: req.method(), path, body });
    return route.fulfill(respond(req.method(), path, body));
  });
  return { calls, tastes: () => tastes, failNextPut: () => (failPut = true) };
}

// --- Consultas ------------------------------------------------------------------------------------------------------
export const widget = (page: Page): Locator => page.locator('valmont-assistant');
export const launcher = (page: Page): Locator => widget(page).getByRole('button', { name: LAUNCHER });
export const windowOf = (page: Page): Locator => widget(page).getByRole('dialog');
export const rowOf = (page: Page, label: RegExp): Locator => windowOf(page).getByRole('listitem').filter({ hasText: label });
export const rowControl = (page: Page, label: RegExp, name: RegExp): Locator => rowOf(page, label).getByRole('button', { name });

export async function openWidget(page: Page): Promise<void> {
  await page.goto('/');
  await launcher(page).click();
  await expect(windowOf(page)).toBeVisible();
}
export async function openTastes(page: Page): Promise<void> {
  await openWidget(page);
  await windowOf(page).getByRole('button', { name: TASTES_BUTTON }).click();
  await expect(windowOf(page).getByRole('button', { name: EXPORTAR }).or(windowOf(page).getByRole('link', { name: EXPORTAR }))).toBeVisible();
}
export const exportLink = (page: Page): Locator => windowOf(page).getByRole('link', { name: EXPORTAR });

/** `true` si algo del panel se sale de la ventana o de la pantalla. */
export const overflowX = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export async function widestChild(page: Page): Promise<number> {
  return windowOf(page).evaluate((win) => {
    const limit = win.getBoundingClientRect().right;
    return Math.max(0, ...[...win.querySelectorAll('*')].filter((el) => el.getClientRects().length > 0).map((el) => el.getBoundingClientRect().right - limit));
  });
}
/** Controles táctiles (botones, enlaces, etiquetas de radio) por debajo de 44 px. */
export async function smallTargets(page: Page): Promise<string[]> {
  return windowOf(page)
    .locator('button, a[href], label:has(input[type="radio"])')
    .evaluateAll(
      (els, args) =>
        els
          .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
          .map((el) => ({ text: `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, args.cut)}`, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
          .filter((b) => b.w < args.min || b.h < args.min)
          .map((b) => `${b.text} ${Math.round(b.w)}x${Math.round(b.h)}`),
      { min: TOUCH - TOLERANCE, cut: LABEL_CUT },
    );
}
// Acepta el rótulo del diámetro: "Diámetro mín." casa; "Estilo" no.
// https://regex101.com/?regex=di%5Ba%C3%A1%5Dmetro&flags=i
export const DIAMETER_LABEL = /di[aá]metro/i;
// Acepta el control de confirmar un gusto inferido: "Confirmar Estilo" casa; "Guardar" no.
// https://regex101.com/?regex=%5Econfirmar&flags=i
export const CONFIRMAR = /^confirmar/i;
// Acepta el mensaje de rechazo del servidor: "El valor del gusto no es válido." casa; "Guardamos tu estilo." no.
// https://regex101.com/?regex=no%20es%20v%5Ba%C3%A1%5Dlido%7Cno%20se%20pudo%7Cerror&flags=i
export const REJECTED = /no es v[aá]lido|no se pudo|error/i;
export const CENTS_FOR_15000_SOLES = 1_500_000;
// Acepta el campo del importe: "Importe en soles (S/)" casa; "Escribe tu consulta" no.
// https://regex101.com/?regex=importe&flags=i
export const AMOUNT_FIELD = /importe/i;
