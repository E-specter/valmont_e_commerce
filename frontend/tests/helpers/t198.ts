// Ayudantes de T-198 (panel «Mis gustos» y aviso «Retomaste tu último chat»), sobre los de T-189: el widget REAL (marcado de ChatWidget.astro) con el
// cliente de API simulado. Se consulta por rol, nombre y texto, nunca por clases: el DOM lo decide frontend-dev; el contrato son STATUS «T-198» y SPEC §4 R6,
// §7, §11.5 y §11.6.
// SUPUESTOS (documentados en el traspaso): cada gusto es una fila con un control «Quitar» (el ancestro más pequeño que contiene su rótulo y un solo «Quitar»);
// el editor por clave usa `select`/radios cuyo `value` es el código del servidor (`modern`, `daily`…) o un `input` para soles y milímetros; «Guardar» envía.
import { expect, vi } from 'vitest';
import { getPanel, registerPanel, type PanelContext } from '../../src/islands/assistant-core';
import { isHidden, nameOf, arrange, state, settle, press } from './t189';
import { taste } from './t188';

export { taste };
type Api = typeof import('../../src/lib/api/assistant');
export type Taste = { key: string; value: unknown; status: string; evidence: string | null; expires_at: string | null; updated_at: string };
type Mount = (el: HTMLElement, ctx: PanelContext) => () => void;

export const MAX_BUDGET_CENTS = 2_147_483_647;
export const STYLES = ['classic', 'elegant', 'sporty', 'minimalist', 'modern', 'vintage'];
export const USAGES = ['daily', 'formal', 'sport', 'gift', 'collection'];
const BUDGET_MAX_CENTS = 2_000_000;
const DIAMETER_MM = 40;
const SHOWN = 300;

// Acepta espacios repetidos: "a   b" casa; "ab" no.
// https://regex101.com/?regex=%5Cs%2B&flags=g
export const SPACES = /\s+/g;
// Acepta el rótulo del aviso: "Retomaste tu último chat" casa; "Borrar conversación" no.
// https://regex101.com/?regex=retomaste%20tu%20%5Bu%C3%BA%5Dltimo%20chat&flags=i
export const RESUME = /retomaste tu [uú]ltimo chat/i;
// Acepta el atajo de gustos: "Mis gustos" casa; "Mis pedidos" no.
// https://regex101.com/?regex=%5Emis%20gustos%24&flags=i
export const TASTES_BUTTON = /^mis gustos$/i;
// Acepta el control de quitar un gusto: "Quitar Estilo" casa; "Cambiar" no.
// https://regex101.com/?regex=quitar&flags=i
export const QUITAR = /quitar/i;
// Acepta el control de cambiar un gusto: "Cambiar Estilo" casa; "Quitar" no.
// https://regex101.com/?regex=cambiar&flags=i
export const CAMBIAR = /cambiar/i;
// Acepta el control de confirmar un gusto inferido: "Confirmar Estilo" casa; "Cancelar" no.
// https://regex101.com/?regex=%5Econfirmar&flags=i
export const CONFIRMAR = /^confirmar/i;
// Acepta el control de guardar el valor editado: "Guardar" casa; "Cancelar" no.
// https://regex101.com/?regex=%5Eguardar&flags=i
export const GUARDAR = /^guardar/i;
// Acepta cancelar la edición o el borrado: "Cancelar" y "Conservar mis gustos" casa; "Guardar" no.
// https://regex101.com/?regex=cancelar%7Cconservar&flags=i
export const CANCELAR = /cancelar|conservar/i;
// Acepta el control de borrar todos los gustos: "Borrar todos" casa; "Quitar" no.
// https://regex101.com/?regex=borrar%20todos&flags=i
export const BORRAR_TODOS = /borrar todos/i;
// Acepta un control de borrado: "Sí, borrar todos" casa; "Cancelar" no.
// https://regex101.com/?regex=borrar%7Celiminar&flags=i
export const BORRAR = /borrar|eliminar/i;
// Acepta el enlace de exportar los datos: "Exportar mis datos" casa; "Quitar" no.
// https://regex101.com/?regex=exportar%7Cdescargar&flags=i
export const EXPORTAR = /exportar|descargar/i;
// Acepta la oferta del panel vacío: "Ayúdame a elegir" casa; "Mis gustos" no.
// https://regex101.com/?regex=ay%5Bu%C3%BA%5Ddame%20a%20elegir&flags=i
export const AYUDAME = /ay[uú]dame a elegir/i;
// Acepta el rótulo de la evidencia: "Lo dedujimos de: algo" casa; "Confirmado" no.
// https://regex101.com/?regex=lo%20dedujimos%20de&flags=i
export const DEDUJIMOS = /lo dedujimos de/i;
// Acepta el rótulo de la caducidad: "Caduca el 27 de mayo" casa; "Confirmado" no.
// https://regex101.com/?regex=caduca&flags=i
export const CADUCA = /caduca/i;
// Acepta el estado inferido: "Estilo inferido" casa; "confirmado" no.
// https://regex101.com/?regex=inferido&flags=i
export const INFERIDO = /inferido/i;
// Acepta el estado confirmado: "Estilo confirmado" casa; "inferido" no.
// https://regex101.com/?regex=confirmado&flags=i
export const CONFIRMADO = /confirmado/i;
// Acepta el estado rechazado: "Estilo descartado" casa; "inferido" no.
// https://regex101.com/?regex=descartado%7Crechazado&flags=i
export const DESCARTADO = /descartado|rechazado/i;
// Acepta el control de volver al chat: "Volver al chat" casa; "Cerrar" no.
// https://regex101.com/?regex=volver%20al%20chat&flags=i
export const VOLVER = /volver al chat/i;
// Acepta el control de borrar la conversación: "Borrar conversación" casa; "Borrar todos" no.
// https://regex101.com/?regex=borrar%20conversaci%5Bo%C3%B3%5Dn&flags=i
export const BORRAR_CONVERSACION = /borrar conversaci[oó]n/i;
// Acepta el control de cerrar el widget: "Cerrar el asistente" casa; "Volver al chat" no.
// https://regex101.com/?regex=cerrar&flags=i
export const CLOSE = /cerrar/i;
// Acepta el rótulo del gusto de estilo: "Estilo" casa; "Uso" no.
// https://regex101.com/?regex=estilo&flags=i
export const STYLE_LABEL = /estilo/i;
// Acepta el rótulo del gusto de uso: "Uso" casa; "Usuario" no.
// https://regex101.com/?regex=%5Cbuso%5Cb&flags=i
export const USAGE_LABEL = /\buso\b/i;
// Acepta el rótulo del presupuesto máximo: "Presupuesto máx." casa; "Presupuesto mín." no.
// https://regex101.com/?regex=presupuesto.*m%5Ba%C3%A1%5Dx&flags=i
export const BUDGET_MAX_LABEL = /presupuesto.*m[aá]x/i;
// Acepta el rótulo del diámetro mínimo: "Diámetro mín." casa; "Diámetro máx." no.
// https://regex101.com/?regex=di%5Ba%C3%A1%5Dmetro.*m%5Bi%C3%AD%5Dn&flags=i
export const DIAMETER_MIN_LABEL = /di[aá]metro.*m[ií]n/i;
// Acepta la fecha de caducidad en hora de Lima: "27 de mayo de 2027" casa; "28 de mayo de 2027" no.
// https://regex101.com/?regex=27%20de%20mayo%20de%202027%7C27%2F05%2F2027&flags=
export const EXPIRY_DAY_OK = /27 de mayo de 2027|27\/05\/2027/;
// Acepta la fecha de caducidad en UTC (error de zona): "28 de mayo de 2027" casa; "27 de mayo de 2027" no.
// https://regex101.com/?regex=28%20de%20mayo%7C28%2F05%2F2027&flags=
export const EXPIRY_DAY_UTC = /28 de mayo|28\/05\/2027/;
// Acepta la hora de caducidad en Lima: "3:30 p. m." y "15:30" casa; "8:30 p. m." no.
// https://regex101.com/?regex=%5Cb%2815%3A30%7C0%3F3%3A30%29%5Cb&flags=
export const EXPIRY_TIME_OK = /\b(15:30|0?3:30)\b/;
// Acepta la hora de caducidad en UTC (error de zona): "8:30 p. m." casa; "3:30 p. m." no.
// https://regex101.com/?regex=%5Cb%2820%3A30%7C8%3A30%29%5Cb&flags=
export const EXPIRY_TIME_UTC = /\b(20:30|8:30)\b/;
// Acepta separadores de miles: "20,000" casa; "20000" no.
// https://regex101.com/?regex=%5B%2C%5Cs%5D&flags=g
export const THOUSANDS = /[,\s]/g;
// Acepta la primera opción de «Ayúdame a elegir»: "Recomiéndame un reloj" casa; "Comparar relojes" no.
// https://regex101.com/?regex=recomi%5Be%C3%A9%5Dndame%20un%20reloj&flags=i
export const CHOOSE_MENU = /recomi[eé]ndame un reloj/i;
// Acepta el chip del gusto de estilo: "Estilo: elegante · inferido" casa; "Uso: diario" no.
// https://regex101.com/?regex=estilo%3A%20elegante&flags=i
export const CHIP_STYLE = /estilo: elegante/i;
// Acepta el nombre de una acción por gusto: "Quitar Estilo" casa; "Borrar todos" no.
// https://regex101.com/?regex=%5E%28quitar%7Ccambiar%7Cconfirmar%7Cguardar%29&flags=i
export const TASTE_ACTION = /^(quitar|cambiar|confirmar|guardar)/i;

export const squash = (s: string | null | undefined): string => (s ?? '').replace(SPACES, ' ').trim();
const TEXT_NODE = 3;
// Texto con un espacio entre elementos hermanos (textContent los pega: «UsoInferido»), como lo lee una persona.
const flat = (n: Node): string => (n.nodeType === TEXT_NODE ? (n.textContent ?? '') : [...n.childNodes].map(flat).join(' '));
export const textOf = (n: Node | null | undefined): string => squash(n ? flat(n) : '');

// --- Registro y sonda del panel -----------------------------------------------------------------------------------
export type Probe = { el: HTMLElement | null; ctx: PanelContext | null; mounts: number; cleanups: number };
let real: Mount | undefined;

/** Carga el widget y la isla de gustos; falla si la isla no llama a `registerPanel('tastes', …)`. */
export async function loadTastes(): Promise<void> {
  await import('../../src/islands/assistant-core');
  await import('../../src/islands/assistant-widget');
  await customElements.whenDefined('valmont-assistant');
  await import('../../src/islands/assistant-tastes');
  real ??= getPanel('tastes');
  if (!real) throw new Error("assistant-tastes no registró el panel con registerPanel('tastes', …)");
}

/** Envuelve el panel real para saber cuándo se monta y se limpia, y con qué `PanelContext`. */
export function spyPanel(): Probe {
  const probe: Probe = { el: null, ctx: null, mounts: 0, cleanups: 0 };
  registerPanel('tastes', (el, ctx) => {
    probe.el = el;
    probe.ctx = ctx;
    probe.mounts += 1;
    const off = real!(el, ctx);
    return () => {
      probe.cleanups += 1;
      off();
    };
  });
  return probe;
}

// --- Servidor simulado (estado en memoria; imita la semántica de SPEC §4 R6 y §7.1) ---------------------------------
const rejectedOf = (t: Taste): Taste => ({ ...t, status: 'rejected', value: null, evidence: null, expires_at: null });
/** Configura los métodos del cliente. `getState` devuelve `taste_count` = gustos que no están descartados. */
export function arrangeTastes(api: Api, initial: Taste[], over: { conversation?: unknown; state?: Record<string, unknown> } = {}): { rows: () => Taste[] } {
  let rows = initial.map((t) => ({ ...t }));
  const active = () => rows.filter((t) => t.status !== 'rejected').length;
  const current = () => state({ taste_count: active(), ...over.state });
  arrange(api, { state: current(), conversation: over.conversation });
  vi.mocked(api.getState).mockImplementation(async () => current() as never);
  vi.mocked(api.listTastes).mockReset().mockImplementation(async () => rows.map((t) => ({ ...t })) as never);
  vi.mocked(api.confirmTaste)
    .mockReset()
    .mockImplementation((async (key: string, value: unknown) => {
      const saved = taste({ key, value, status: 'confirmed', evidence: null, expires_at: null });
      rows = [...rows.filter((t) => t.key !== key), saved];
      return saved;
    }) as never);
  vi.mocked(api.removeTaste)
    .mockReset()
    .mockImplementation((async (key: string) => {
      // inferido → rechazado (se conserva sin valor); confirmado o rechazado → se borra la fila (R6)
      const quitted = (t: Taste): Taste[] => (t.status === 'inferred' ? [rejectedOf(t)] : []);
      rows = rows.flatMap((t) => (t.key === key ? quitted(t) : [t]));
    }) as never);
  vi.mocked(api.clearTastes)
    .mockReset()
    .mockImplementation((async () => {
      rows = [];
    }) as never);
  return { rows: () => rows };
}

export const tastesOf = {
  inferredStyle: () => taste({ key: 'style', value: 'elegant', status: 'inferred', evidence: 'Pediste algo refinado para cenas', expires_at: '2027-05-28T03:00:00Z' }),
  inferredUsage: () => taste({ key: 'usage', value: 'daily', status: 'inferred', evidence: 'Dijiste que lo llevarás a diario', expires_at: '2027-05-28T03:00:00Z' }),
  budgetMax: () => taste({ key: 'budget_max', value: BUDGET_MAX_CENTS, status: 'confirmed', evidence: null, expires_at: null }),
  diameterMin: () => taste({ key: 'case_diameter_mm_min', value: DIAMETER_MM, status: 'confirmed', evidence: null, expires_at: null }),
};

// --- Consultas dentro del panel ---------------------------------------------------------------------------------------
export const panelEl = (p: Probe): HTMLElement => {
  if (!p.el) throw new Error('el panel no se montó');
  return p.el;
};
const CONTROLS = 'button, a[href]';
export const controlsIn = (root: ParentNode, re: RegExp): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((el) => !isHidden(el) && re.test(nameOf(el)));
export const controlIn = (root: ParentNode, re: RegExp): HTMLElement => {
  const c = controlsIn(root, re)[0];
  if (!c) throw new Error(`no hay un control visible ${re} en: «${textOf(root as Node).slice(0, SHOWN)}»`);
  return c;
};
export const hasControl = (root: ParentNode, re: RegExp): boolean => controlsIn(root, re).length > 0;
export const panelText = (p: Probe): string => textOf(p.el);

/** Fila de un gusto: el ancestro más pequeño con su rótulo y un único control «Quitar». */
export function rowOf(p: Probe, label: RegExp): HTMLElement {
  const host = panelEl(p);
  const climb = (n: HTMLElement | null): HTMLElement | null => {
    if (!n || n === host) return null;
    return label.test(textOf(n)) && controlsIn(n, QUITAR).length === 1 ? n : climb(n.parentElement);
  };
  const row = controlsIn(host, QUITAR)
    .map((remove) => climb(remove.parentElement))
    .find((n) => n !== null);
  if (!row) throw new Error(`no hay fila de ${label} con un control «Quitar»; panel: «${panelText(p).slice(0, SHOWN)}»`);
  return row;
}
export const rowCount = (p: Probe): number => controlsIn(panelEl(p), QUITAR).length;

export const click = (el: Element): boolean => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
// Las regiones vivas se rellenan con un pequeño retraso a propósito (para reanunciar un texto repetido): se espera antes de mirar.
const ANNOUNCE_WAIT_MS = 100;
export async function act(el: Element): Promise<void> {
  click(el);
  await settle();
  await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_WAIT_MS));
}

/** Abre el panel pulsando «Mis gustos» (vista vacía del chat). */
export async function openPanel(p: Probe): Promise<HTMLElement> {
  await press(TASTES_BUTTON);
  return panelEl(p);
}

// --- Editor -----------------------------------------------------------------------------------------------------------------
type Field = HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement;
const SKIP_TYPES = ['hidden', 'submit', 'button', 'reset', 'image'];
const FREE_TYPES = ['radio', 'checkbox'];
export const fieldsOf = (p: Probe): Field[] =>
  [...panelEl(p).querySelectorAll<Field>('select, input, textarea')].filter((f) => !isHidden(f) && !(f instanceof HTMLInputElement && SKIP_TYPES.includes(f.type)));
/** Valores que el editor ofrece (opciones de `select` o radios), sin el marcador vacío. */
export const choicesOf = (p: Probe): string[] =>
  fieldsOf(p).flatMap((f) => {
    if (f instanceof HTMLSelectElement) return [...f.options].map((o) => o.value).filter((v) => v !== '');
    return f instanceof HTMLInputElement && f.type === 'radio' ? [f.value] : [];
  });
/** El campo libre del editor (soles o milímetros). */
export const freeField = (p: Probe): HTMLInputElement => {
  const f = fieldsOf(p).find((x): x is HTMLInputElement => x instanceof HTMLInputElement && !FREE_TYPES.includes(x.type));
  if (!f) throw new Error(`el editor no tiene un campo de texto o número; panel: «${panelText(p).slice(0, SHOWN)}»`);
  return f;
};
export function pick(p: Probe, value: string): void {
  const f = fieldsOf(p);
  const select = f.find((x): x is HTMLSelectElement => x instanceof HTMLSelectElement);
  if (select) {
    select.value = value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }
  const radio = f.find((x): x is HTMLInputElement => x instanceof HTMLInputElement && x.type === 'radio' && x.value === value);
  if (!radio) throw new Error(`el editor no ofrece «${value}»`);
  click(radio);
}
export function typeIn(p: Probe, text: string): void {
  const f = freeField(p);
  f.value = text;
  f.dispatchEvent(new Event('input', { bubbles: true }));
  f.dispatchEvent(new Event('change', { bubbles: true }));
}
/** Pulsa «Cambiar» en la fila y deja el editor abierto. */
export async function edit(p: Probe, label: RegExp): Promise<void> {
  await act(controlIn(rowOf(p, label), CAMBIAR));
}
export async function save(p: Probe): Promise<void> {
  await act(controlIn(panelEl(p), GUARDAR));
}
const LIVE = '[role="alert"], [role="status"], [aria-live]';
export const liveText = (p: Probe): string => [...panelEl(p).querySelectorAll(LIVE)].map(textOf).join(' ').trim();
/** Señal de que el editor rechazó un valor: un mensaje en una región viva, `aria-invalid` o un mensaje de validación nativo. */
export function showsInvalid(p: Probe): boolean {
  const invalid = fieldsOf(p).some((x) => x.getAttribute('aria-invalid') === 'true' || x.validationMessage.length > 0);
  return liveText(p).length > 0 || invalid;
}

export function expectNotCalled(...fns: unknown[]): void {
  fns.forEach((f) => expect(f).not.toHaveBeenCalled());
}
// Acepta el enlace de la tarjeta de gustos del chat: "Ver y editar mis gustos" casa; "Mis gustos" no.
// https://regex101.com/?regex=ver%20y%20editar%20mis%20gustos&flags=i
export const EDIT_TASTES = /ver y editar mis gustos/i;
// Acepta un rótulo de gusto con valor numérico en el nombre: "Presupuesto máx." casa; "Estilo" no.
// https://regex101.com/?regex=presupuesto&flags=i
export const BUDGET_LABEL = /presupuesto/i;
