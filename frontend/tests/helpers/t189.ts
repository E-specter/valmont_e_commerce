// Ayudantes de T-189 (widget del asistente, `<valmont-assistant>`): montaje del elemento, consultas por rol y nombre accesible
// (sin depender de clases ni de la estructura interna: el DOM lo decide frontend-dev, el contrato son el texto, los roles y los eventos
// de STATUS «T-189 › Firmas públicas») y los datos de las respuestas. Las simulaciones del cliente de API (`vi.mock`) van en cada prueba.
// El marcado es el REAL de `ChatWidget.astro`: lo renderiza el globalSetup del proyecto `dom` (Container API) y llega con `inject`.
// SUPUESTO: el enlace de ingreso lo forma el widget con `loginUrl(location)`.
import { expect, inject, vi } from 'vitest';
import { ASSISTANT_NOTICE_VERSION } from '../../src/lib/assistant/notice';
import { clearAllAssistantStorage } from '../../src/lib/assistant/store';
import { TAG_A, TAG_B, card, conversation, reply, state as baseState, storedMessage } from './t188';

export { TAG_A, TAG_B, card, conversation, reply, storedMessage };
export const NOTICE_VERSION = ASSISTANT_NOTICE_VERSION;
export const PRODUCT = { slug: 'valmont-aurora-40', name: 'Valmont Aurora 40' };
export const ATTR_PRODUCT_SLUG = 'data-product-slug';
export const ATTR_PRODUCT_NAME = 'data-product-name';
const SETTLE_ROUNDS = 6;
const SHOWN_CHARS = 300;

// Acepta espacios repetidos: "a   b" casa; "ab" no.
// https://regex101.com/?regex=%5Cs%2B&flags=g
const SPACES = /\s+/g;
// Acepta el separador de ids de aria-labelledby: "a b" casa; "ab" no.
// https://regex101.com/?regex=%5Cs%2B&flags=
const ID_SEPARATOR = /\s+/;
// Acepta el nombre del lanzador: "Chat con IA" y "Abrir asistente" casan; "Cerrar" no.
// https://regex101.com/?regex=chat%20con%20ia%7Casistente&flags=i
const LAUNCHER_NAME = /chat con ia|asistente/i;
// Acepta el botón de enviar: "Enviar" y "Enviar mensaje" casan; "Reenviar" no.
// https://regex101.com/?regex=%5Eenviar&flags=i
const SEND_NAME = /^enviar/i;

/** Estado con el aviso ya aceptado (versión vigente = la del frontend). */
export const state = (over: Record<string, unknown> = {}) =>
  baseState({ notice: { current_version: NOTICE_VERSION, accepted_version: NOTICE_VERSION, accepted_at: '2026-11-28T12:00:00Z' }, ...over });
/** Estado con el aviso pendiente (cuenta que nunca lo aceptó). */
export const stateNoNotice = (over: Record<string, unknown> = {}) =>
  state({ notice: { current_version: NOTICE_VERSION, accepted_version: null, accepted_at: null }, ...over });

// --- Tiempo -----------------------------------------------------------------------------------------------------
const tick = (): Promise<unknown> => (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(0) : new Promise((r) => setTimeout(r, 0)));
/** Deja correr las promesas y los temporizadores de 0 ms (también con temporizadores simulados). */
export const settle = (rounds = SETTLE_ROUNDS): Promise<unknown> =>
  Array.from({ length: rounds }).reduce<Promise<unknown>>(async (previous) => {
    await previous;
    await tick();
  }, Promise.resolve());

// --- DOM ------------------------------------------------------------------------------------------------------------
export const host = (): HTMLElement => {
  const el = document.querySelector<HTMLElement>('valmont-assistant');
  if (!el) throw new Error('no hay <valmont-assistant> en el documento');
  return el;
};

/** `querySelectorAll` que también entra en los shadow roots abiertos. */
export function deepAll<T extends Element = HTMLElement>(root: ParentNode, selector: string): T[] {
  const own = (root as Element).shadowRoot;
  const nested = [...root.querySelectorAll('*')].flatMap((el) => (el.shadowRoot ? deepAll<T>(el.shadowRoot, selector) : []));
  return [...root.querySelectorAll<T>(selector), ...(own ? deepAll<T>(own, selector) : []), ...nested];
}
export const all = <T extends Element = HTMLElement>(selector: string): T[] => deepAll<T>(host(), selector);

const squash = (s: string | null | undefined): string => (s ?? '').replace(SPACES, ' ').trim();
const readText = (n: ParentNode): string => `${n.textContent ?? ''} ${(n as Element).shadowRoot ? readText((n as Element).shadowRoot as ParentNode) : ''}`;
/** Texto del widget (light y shadow DOM), con los espacios comprimidos. */
export const widgetText = (): string => squash(readText(host()));

export const isHidden = (el: Element): boolean => !!el.closest('[hidden], [inert], [aria-hidden="true"]');

/** Nombre accesible aproximado: aria-label, aria-labelledby (mismo documento o shadow root) o el texto. */
export function nameOf(el: Element): string {
  const label = el.getAttribute('aria-label');
  if (label) return squash(label);
  const root = el.getRootNode() as Document | ShadowRoot;
  const by = (el.getAttribute('aria-labelledby') ?? '').split(ID_SEPARATOR).map((id) => squash(root.getElementById?.(id)?.textContent)).join(' ');
  const forLabel = el.id ? squash(root.querySelector?.(`label[for="${el.id}"]`)?.textContent) : '';
  return squash(by) || forLabel || squash(el.textContent) || squash(el.getAttribute('title')) || squash(el.querySelector('img')?.getAttribute('alt'));
}

const CONTROLS = 'button, a[href], [role="button"], [role="link"]';
/** Primer control visible (botón o enlace) cuyo nombre casa con `re`. */
export const control = (re: RegExp): HTMLElement | undefined => all(CONTROLS).find((el) => !isHidden(el) && re.test(nameOf(el)));
export const controls = (re: RegExp): HTMLElement[] => all(CONTROLS).filter((el) => !isHidden(el) && re.test(nameOf(el)));

export const dialog = (): HTMLElement | undefined => all('[role="dialog"], dialog')[0];
export function isOpen(): boolean {
  const d = dialog();
  if (!d || isHidden(d)) return false;
  return d.tagName === 'DIALOG' ? d.hasAttribute('open') : true;
}
export const launcher = (): HTMLButtonElement => {
  const b = all<HTMLButtonElement>('button').find((x) => !x.closest('[role="dialog"], dialog') && (x.hasAttribute('aria-expanded') || LAUNCHER_NAME.test(nameOf(x))));
  if (!b) throw new Error('no se encontró el lanzador (botón fuera del diálogo con aria-expanded o «Chat con IA»)');
  return b;
};
export const textbox = (): HTMLInputElement | HTMLTextAreaElement | undefined =>
  all<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"], input:not([type]), [role="textbox"]').find((el) => !isHidden(el));
export const liveRegions = (): HTMLElement[] => all('[aria-live="polite"], [role="log"]');
export const statuses = (): HTMLElement[] => all('[role="status"]').filter((el) => !isHidden(el));
export const cardLinks = (): HTMLAnchorElement[] => all<HTMLAnchorElement>('a[href]').filter((a) => (a.getAttribute('href') ?? '').startsWith('/relojes/'));

const innermost = (el: Element | null): Element | null => (el?.shadowRoot?.activeElement ? innermost(el.shadowRoot.activeElement) : el);
/** Elemento enfocado, entrando en los shadow roots. */
export const deepActive = (): Element | null => innermost(document.activeElement);

export const click = (el: Element): boolean => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
export const key = (target: Element | Document, k: string, over: KeyboardEventInit = {}): boolean =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...over }));

// --- Montaje -------------------------------------------------------------------------------------------------------
/** Carga el elemento personalizado (idempotente: el registro de `customElements` vive todo el archivo). */
export async function load(): Promise<void> {
  await import('../../src/islands/assistant-core');
  await import('../../src/islands/assistant-widget');
  await customElements.whenDefined('valmont-assistant');
}

export type Variant = 'default' | 'product' | 'hostileProduct' | 'badSlugProduct' | 'checkout';
/** Monta el `<valmont-assistant>` real (sin sus <script>, que no se ejecutan en una plantilla) y deja que se inicialice. */
// Cada <valmont-assistant> engancha escuchadores en `document` (en la página real hay uno solo); aquí se recogen para soltarlos entre pruebas.
type Listener = Parameters<Document['addEventListener']>;
const hooked: Listener[] = [];
let spied = false;
export async function mount(variant: Variant = 'default'): Promise<HTMLElement> {
  await load();
  if (!spied) {
    spied = true;
    const real = document.addEventListener.bind(document);
    document.addEventListener = ((...args: Listener) => {
      hooked.push(args);
      real(...args);
    }) as Document['addEventListener'];
  }
  const template = document.createElement('template');
  template.innerHTML = inject('assistantHtml')[variant];
  template.content.querySelectorAll('script').forEach((s) => s.remove());
  document.body.appendChild(template.content);
  await settle();
  return host();
}

/** Pulsa el lanzador y espera a que `getState` y el dibujo terminen. */
export async function openWidget(): Promise<void> {
  click(launcher());
  await settle();
}

export function typeText(text: string): void {
  const box = textbox();
  if (!box) throw new Error('no hay campo de texto visible');
  box.value = text;
  box.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}
export function submit(): void {
  const send = controls(SEND_NAME).find((b) => b.tagName === 'BUTTON');
  if (send) {
    click(send);
    return;
  }
  const form = (textbox()?.closest('form') as HTMLFormElement | null) ?? all<HTMLFormElement>('form')[0];
  form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
export async function send(text: string): Promise<void> {
  typeText(text);
  submit();
  await settle();
}
export async function press(re: RegExp): Promise<void> {
  const c = control(re);
  if (!c) throw new Error(`no se encontró un control visible con nombre ${re}; texto: «${widgetText().slice(0, SHOWN_CHARS)}»`);
  click(c);
  await settle();
}

/** Monta y abre el widget. */
export async function ready(variant: Variant = 'default'): Promise<void> {
  await mount(variant);
  await openWidget();
}

export function cleanup(): void {
  hooked.splice(0).forEach(([type, listener, options]) => document.removeEventListener(type, listener, options));
  document.body.innerHTML = '';
  localStorage.clear();
  clearAllAssistantStorage(); // el almacén guarda además una copia en memoria
  vi.useRealTimers();
}

export const expectNoInjected = (): void => {
  expect(all('script').length, 'no debe haber <script> dentro del widget').toBe(0);
  expect(all('[onerror], [onload], [onclick], [onmouseover]').length, 'ningún manejador en línea').toBe(0);
  expect((window as unknown as Record<string, unknown>).__xss, 'el payload no se ejecutó').toBeUndefined();
};

// --- Cliente de API simulado ------------------------------------------------------------------------------------
type Api = typeof import('../../src/lib/api/assistant');
type Over = { state?: unknown; conversation?: unknown; reply?: unknown };
/** Deja las funciones simuladas de `lib/api/assistant` con respuestas válidas; `state: null` = sin sesión. */
export function arrange(api: Api, over: Over = {}): void {
  const st = 'state' in over ? over.state : state();
  vi.mocked(api.getState).mockReset().mockResolvedValue(st as never);
  vi.mocked(api.getConversation).mockReset().mockResolvedValue((over.conversation ?? null) as never);
  vi.mocked(api.sendMessage).mockReset().mockResolvedValue((over.reply ?? reply()) as never);
  vi.mocked(api.acceptNotice).mockReset().mockResolvedValue({ version: NOTICE_VERSION, accepted_at: '2026-11-28T12:00:00Z' });
  vi.mocked(api.deleteConversation).mockReset().mockResolvedValue(undefined);
  vi.mocked(api.listTastes).mockReset().mockResolvedValue([]);
}
/** Llamadas hechas a cada función simulada (para «ninguna otra llamada»). */
export const calls = (api: Api): Record<string, number> => ({
  getState: vi.mocked(api.getState).mock.calls.length,
  getConversation: vi.mocked(api.getConversation).mock.calls.length,
  sendMessage: vi.mocked(api.sendMessage).mock.calls.length,
  acceptNotice: vi.mocked(api.acceptNotice).mock.calls.length,
  deleteConversation: vi.mocked(api.deleteConversation).mock.calls.length,
  listTastes: vi.mocked(api.listTastes).mock.calls.length,
});
type Sent = { mode: string; message?: string; quick_action?: string; context?: { product_slug?: string; care_topic?: string } };
/** Argumento de la última llamada a `sendMessage`. */
export const lastSent = (api: Api): Sent => vi.mocked(api.sendMessage).mock.calls.at(-1)![0] as unknown as Sent;
