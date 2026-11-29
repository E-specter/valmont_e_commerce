// Ayudantes E2E de T-190 (entradas al asistente desde Mi cuenta y la ficha): registro de los eventos `valmont:assistant:*` que llegan a `document`,
// simulación del asistente en el navegador (como en T-189; el flujo con el proveedor simulado es T-191) y un «sondeo» que pulsa cada control de una
// zona y anota qué hizo (abrir el widget con qué detalle, o navegar). No depende de clases ni de atributos internos: solo de roles, nombres y eventos.
import { expect, type Locator, type Page } from '@playwright/test';
import { ASSISTANT_NOTICE_VERSION } from '../../src/lib/assistant/notice';
import { sequence } from './ui-a';

export const NONE = 0;
export const ONE = 1;
export const OK = 200;
export const TOUCH = 44;
export const TOLERANCE = 0.5;
export const OPEN_EVENT = 'valmont:assistant:open';
export const PANEL_EVENT = 'valmont:assistant:panel';
const SETTLE_MS = 5000;
const NOTICE_VERSION = ASSISTANT_NOTICE_VERSION;
const PRICE_CENTS = 1850050;
const LABEL_CUT = 30;

// Acepta el nombre del lanzador: "Chat con IA" casa; "Cerrar el asistente" no.
// https://regex101.com/?regex=chat%20con%20ia&flags=i
export const LAUNCHER = /chat con ia/i;
// Acepta el botón de información del reloj: "Información de Valmont Aurora" casa; "Catálogo" no.
// https://regex101.com/?regex=%5Einformaci%C3%B3n%20de%20&flags=i
export const INFO = /^informaci[oó]n de /i;
// Acepta el enlace al asesor: "Consultar con un asesor" casa; "Consultar el catálogo" no.
// https://regex101.com/?regex=consultar%20con%20un%20asesor&flags=i
export const ASESOR = /consultar con un asesor/i;
// Acepta el acceso a gustos: "Mis gustos" casa; "Mis pedidos" no.
// https://regex101.com/?regex=mis%20gustos&flags=i
export const TASTES = /mis gustos/i;
// Acepta el acceso a pedidos: "Mis pedidos" casa; "Mis gustos" no.
// https://regex101.com/?regex=pedido&flags=i
export const ORDERS = /pedido/i;
// Acepta el acceso a recomendaciones: "Recomendaciones" y "Ayúdame a elegir" casan; "Mis pedidos" no.
// https://regex101.com/?regex=recomend%7Celegir&flags=i
export const RECOMMEND = /recomend|elegir/i;
// Acepta un nombre de entrada al asistente en la ficha: "Preguntar al asistente" y "Consultar con un asesor" casan; "Añadir al carrito" no.
// https://regex101.com/?regex=asistente%7Casesor%7Cpregunt&flags=i
export const FICHA_ENTRY = /asistente|asesor|pregunt/i;

export type Seen = { type: string; detail: Record<string, unknown> | null };
type Win = { __vm?: Seen[] };

/** Anota los eventos `valmont:assistant:open` y `:panel` que llegan a `document` desde que carga cada página. */
export async function recordEvents(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as Win;
    w.__vm = [];
    ['valmont:assistant:open', 'valmont:assistant:panel'].forEach((type) =>
      document.addEventListener(type, (e) => w.__vm!.push({ type, detail: JSON.parse(JSON.stringify((e as CustomEvent).detail ?? null)) })),
    );
  });
}
export const seen = (page: Page): Promise<Seen[]> => page.evaluate(() => (window as unknown as Win).__vm ?? []);

const state = () => ({
  enabled: true,
  account_tag: '0123456789abcdef',
  notice: { current_version: NOTICE_VERSION, accepted_version: NOTICE_VERSION, accepted_at: '2026-11-28T12:00:00Z' },
  care: { available: false, topics: [] },
  taste_count: 0,
  has_conversation: false,
});
const reply = () => ({
  mode: 'recommendations',
  message: 'Te propongo un reloj dentro de tu presupuesto.',
  cards: [
    {
      slug: 'demo-automatico-001',
      name: 'Valmont Aurora',
      price: { amount: PRICE_CENTS, currency: 'PEN' },
      original_price: null,
      availability: { status: 'in_stock', lead_time_days: null },
      image: null,
      reason: 'Automático y de 40 mm.',
      matches: ['budget'],
    },
  ],
  tastes: [],
  quick_replies: [],
  out_of_scope: false,
  degraded: false,
  degraded_reason: null,
});
const json = (body: unknown) => ({ status: OK, contentType: 'application/json', body: JSON.stringify(body) });

export type SentBody = { mode?: string; message?: string; quick_action?: string; context?: { product_slug?: string; care_topic?: string } };
/** Simula en el navegador un cliente con sesión y el aviso aceptado; devuelve los cuerpos enviados a `POST /bff/assistant/messages`. */
export async function mockAssistant(page: Page): Promise<SentBody[]> {
  const sent: SentBody[] = [];
  await page.route('**/bff/assistant/state', (r) => r.fulfill(json(state())));
  await page.route('**/bff/assistant/conversation', (r) => r.fulfill(json({ conversation: null })));
  await page.route('**/bff/assistant/taste', (r) => r.fulfill(json({ tastes: [] })));
  await page.route('**/bff/assistant/messages', (r) => {
    sent.push(r.request().postDataJSON() as SentBody);
    return r.fulfill(json(reply()));
  });
  return sent;
}

export const widget = (page: Page): Locator => page.locator('valmont-assistant');
export const launcher = (page: Page): Locator => widget(page).getByRole('button', { name: LAUNCHER });
export const windowOf = (page: Page): Locator => widget(page).getByRole('dialog');

/** Escribe y envía un mensaje por el campo del widget abierto. */
export async function say(page: Page, text: string): Promise<void> {
  await windowOf(page).getByRole('textbox').fill(text);
  await page.keyboard.press('Enter');
}

export const overflowX = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Enlaces y botones visibles de `scope` por debajo de 44 px de alto (los enlaces dentro de un párrafo quedan exentos: WCAG 2.5.8, enlace en línea). */
export const smallTargets = (scope: Locator): Promise<string[]> =>
  scope.locator('a[href], button').evaluateAll(
    (els, args) =>
      els
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('p'))
        .map((el) => ({ text: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, args.cut), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
        .filter((b) => b.h < args.min)
        .map((b) => `${b.text} ${Math.round(b.w)}x${Math.round(b.h)}`),
    { min: TOUCH - TOLERANCE, cut: LABEL_CUT },
  );

export type Probe = { name: string; href: string | null; events: Seen[]; navigated: boolean };
type Found = { index: number; name: string; href: string | null };
/**
 * Pulsa, de uno en uno y con la página recargada cada vez, los enlaces y botones de `scope` cuyo nombre y destino pasan `keep`, y anota los
 * eventos del asistente que provocó cada uno (o si navegó). El asistente ya debe estar simulado y la sesión puesta.
 */
export async function probeControls(page: Page, url: string, scope: (p: Page) => Locator, keep: (name: string, href: string | null) => boolean): Promise<Probe[]> {
  await page.goto(url);
  const found: Found[] = await scope(page)
    .locator('a[href], button')
    .evaluateAll((els) =>
      els.map((el, index) => ({
        index,
        // Acepta espacios repetidos: "a   b" casa; "ab" no.
        // https://regex101.com/?regex=%5Cs%2B&flags=g
        name: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
        href: el.getAttribute('href'),
      })),
    );
  return sequence(
    found.filter((f) => keep(f.name, f.href)),
    async (c): Promise<Probe> => {
      await page.goto(url);
      const start = page.url();
      await scope(page).locator('a[href], button').nth(c.index).click();
      // Espera a que el clic produzca algo (evento o navegación); un control inerte agota el plazo y se informa como tal.
      await expect
        .poll(async () => page.url() !== start || (await seen(page).catch(() => [])).length > NONE, { timeout: SETTLE_MS })
        .toBe(true)
        .catch(() => undefined);
      const navigated = page.url() !== start;
      return { name: c.name, href: c.href, events: navigated ? [] : await seen(page), navigated };
    },
  );
}

/** El widget está abierto y el foco quedó dentro del diálogo. */
export async function expectOpenWithFocusInside(page: Page): Promise<void> {
  await expect(windowOf(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('valmont-assistant dialog'))).toBe(true);
}
