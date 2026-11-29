// Panel «Mis gustos» y aviso «Retomaste tu último chat» (assistant SPEC §11.5 y §11.6, T-198).
// Se acopla al widget por `registerPanel`, `PanelContext` y el evento `valmont:assistant:loaded`.
// Todo texto del servidor (evidencia incluida) entra con `textContent`: nunca `innerHTML` (R11).
// El servidor decide: la validación del cliente es solo una ayuda y un 422 se muestra como error del campo.
import {
  EXPORT_URL,
  NoSessionError,
  clearTastes,
  confirmTaste,
  getConversation,
  listTastes,
  removeTaste,
} from '../lib/api/assistant';
import { ApiError } from '../lib/api/http';
import { formatDate, formatMoney } from '../lib/format';
import type { ConversationView, Taste, TasteKey } from '../lib/assistant/types';
import { registerPanel, type PanelContext } from './assistant-core';

const MAX_BUDGET_CENTS = 2_147_483_647; // = backend MAX_BUDGET_CENTS (R6)
const MIN_MM = 20;
const MAX_MM = 60;
const CENTS = 100;
const REANNOUNCE_MS = 50;
const DECIMALS = 2;
const HTTP_UNPROCESSABLE = 422;

const KEYS: TasteKey[] = ['budget_min', 'budget_max', 'style', 'usage', 'materials', 'movements', 'case_diameter_mm_min', 'case_diameter_mm_max'];
const LABELS: Record<TasteKey, string> = {
  budget_min: 'Presupuesto mínimo',
  budget_max: 'Presupuesto máximo',
  style: 'Estilo',
  usage: 'Uso',
  materials: 'Material de la caja',
  movements: 'Movimiento',
  case_diameter_mm_min: 'Diámetro mínimo',
  case_diameter_mm_max: 'Diámetro máximo',
};
// Vocabularios cerrados de R6, con su texto en español.
const VOCAB: Partial<Record<TasteKey, [string, string][]>> = {
  style: [
    ['classic', 'Clásico'],
    ['elegant', 'Elegante'],
    ['sporty', 'Deportivo'],
    ['minimalist', 'Minimalista'],
    ['modern', 'Moderno'],
    ['vintage', 'Vintage'],
  ],
  usage: [
    ['daily', 'Diario'],
    ['formal', 'Formal'],
    ['sport', 'Deporte'],
    ['gift', 'Regalo'],
    ['collection', 'Colección'],
  ],
};
const STATUS_TEXT: Record<Taste['status'], string> = { confirmed: 'Confirmado', inferred: 'Inferido', rejected: 'Descartado' };
const isMoney = (k: TasteKey): boolean => k === 'budget_min' || k === 'budget_max';
const isMm = (k: TasteKey): boolean => k === 'case_diameter_mm_min' || k === 'case_diameter_mm_max';
const isEditable = (k: TasteKey): boolean => isMoney(k) || isMm(k) || k in VOCAB; // materials y movements no tienen lista cerrada en el cliente

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

const codeText = (code: string, key: TasteKey): string =>
  VOCAB[key]?.find(([c]) => c === code)?.[1] ?? code.replaceAll('_', ' ').replaceAll('-', ' ');

export function valueText(t: Taste): string {
  const v = t.value;
  if (v === null) return '';
  if (typeof v === 'number') return isMoney(t.key) ? formatMoney({ amount: v, currency: 'PEN' }) : `${v} mm`;
  return (Array.isArray(v) ? v : [v]).map((c) => codeText(c, t.key)).join(', ');
}

/** Soles escritos por el cliente → céntimos enteros, sin coma flotante; `null` si no es un importe válido. */
export function solesToCents(text: string): number | null {
  // Importe en soles: acepta '1500', '1500.5' y '1500,50'; rechaza '-3', '1e3' y más de 2 decimales.
  // Probar: https://regex101.com/?regex=%5E(%5Cd%7B1%2C10%7D)(%3F%3A%5B.%2C%5D(%5Cd%7B1%2C2%7D))%3F%24&testString=1500%2C50
  const m = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const cents = Number(m[1]) * CENTS + Number((m[2] ?? '').padEnd(DECIMALS, '0') || 0);
  return Number.isSafeInteger(cents) && cents <= MAX_BUDGET_CENTS ? cents : null;
}

const centsToSoles = (cents: number): string => String(cents / CENTS).replace('.', ',');

// --- Retomar el último chat (SPEC §11.6) ------------------------------------------------------------------
// El widget avisa con `valmont:assistant:loaded`; si el chat del servidor es más reciente que el local, el
// controlador lo adopta (`adoptConversation`) y el propio widget pinta el aviso de `ResumeBanner`.
type Widget = HTMLElement & { adoptConversation?(conv: ConversationView): boolean };

async function checkResume(): Promise<void> {
  try {
    const conv = await getConversation();
    if (conv) (document.querySelector('valmont-assistant') as Widget | null)?.adoptConversation?.(conv);
  } catch {
    /* sin chat que retomar o sin red: el widget sigue con su historial local */
  }
}

// --- Panel -------------------------------------------------------------------------------------------------
type Mode = { kind: 'list' } | { kind: 'edit'; key: TasteKey } | { kind: 'confirm' };

function mountPanel(host: HTMLElement, ctx: PanelContext): () => void {
  const root = host.closest<HTMLElement>('valmont-assistant');
  let tastes: Taste[] | null = null;
  let mode: Mode = { kind: 'list' };
  let busy = false;
  let failed = false;
  let disposed = false;

  const live = el('p', 'sr-only');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const view = el('div', 'vmt');
  host.append(live, view);

  const announce = (text: string): void => {
    live.textContent = '';
    setTimeout(() => (live.textContent = text), REANNOUNCE_MS); // reanuncia aunque el texto se repita
  };
  const tpl = (name: string): HTMLElement | null =>
    (root?.querySelector<HTMLTemplateElement>(`template[data-tpl="${name}"]`)?.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined) ?? null;

  const button = (label: string, act: string, cls = 'vmw-chip', aria?: string): HTMLButtonElement => {
    const b = el('button', cls, label);
    b.type = 'button';
    b.dataset.ta = act;
    if (aria) b.setAttribute('aria-label', aria);
    if (busy) b.disabled = true;
    return b;
  };

  const errorText = (e: unknown): string => {
    if (e instanceof NoSessionError) {
      void ctx.refreshState(); // el widget pasa a «sin sesión»
      return 'Tu sesión terminó. Vuelve a ingresar para ver tus gustos.';
    }
    if (e instanceof ApiError && e.status === HTTP_UNPROCESSABLE) return 'Ese valor no es válido. Revísalo e inténtalo de nuevo.';
    return 'No pudimos completar la acción. Inténtalo de nuevo.';
  };

  const publish = (): void => {
    ctx.tastesChanged?.(tastes ?? []); // los chips del chat
    void ctx.refreshState(); // actualiza `taste_count` del estado del widget
  };

  async function reload(): Promise<void> {
    try {
      tastes = await listTastes();
      failed = false;
      publish();
    } catch (e) {
      failed = true;
      announce(errorText(e));
    }
  }

  /** Ejecuta una acción, recarga la lista y anuncia el resultado. */
  async function run(action: () => Promise<unknown>, done: string): Promise<void> {
    if (busy) return;
    busy = true;
    paint();
    let ok = false;
    try {
      await action();
      mode = { kind: 'list' };
      await reload();
      announce(done);
      ok = true;
    } catch (e) {
      announce(errorText(e));
      setEditError(errorText(e));
    } finally {
      busy = false;
      paint();
      if (ok) focusAfter('title');
    }
  }

  let editError: string | null = null;
  const setEditError = (t: string | null): void => {
    editError = t;
  };

  // --- Pintado ---
  function paint(): void {
    if (disposed) return;
    const focusKey = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.focus : undefined;
    view.setAttribute('aria-busy', String(busy));
    view.replaceChildren(...currentParts());
    if (focusKey) view.querySelector<HTMLElement>(`[data-focus="${focusKey}"]`)?.focus();
  }

  function currentParts(): HTMLElement[] {
    if (tastes === null) return [failed ? errorView() : el('p', 'vmw-status', 'Cargando tus gustos…')];
    return mode.kind === 'edit' ? [editView(mode.key)] : listView();
  }

  function errorView(): HTMLElement {
    const n = tpl('tastes-error') ?? el('p', 'vmw-muted', 'No pudimos cargar tus gustos.');
    return n;
  }

  function heading(text: string): HTMLElement {
    const h = el('h3', 'vmt-title', text);
    h.tabIndex = -1;
    h.dataset.focus = 'title';
    return h;
  }

  function listView(): HTMLElement[] {
    const rows = [...(tastes ?? [])].sort((a, b) => KEYS.indexOf(a.key) - KEYS.indexOf(b.key));
    const out: HTMLElement[] = [heading('Mis gustos')];
    if (mode.kind === 'confirm') return [...out, confirmView(rows.length)];
    if (rows.length === 0) {
      const empty = tpl('tastes-empty');
      return [...out, ...(empty ? [empty] : []), exportLink()];
    }
    out.push(el('p', 'vmw-muted', rows.length === 1 ? 'Tienes 1 gusto guardado.' : `Tienes ${rows.length} gustos guardados.`));
    const list = el('ul', 'vmt-list');
    rows.forEach((t) => list.append(rowView(t)));
    out.push(list, el('div', 'vmt-foot'));
    const foot = out[out.length - 1];
    const clearBtn = button('Borrar todos', 'clear', 'vmt-btn vmt-btn--danger');
    clearBtn.dataset.focus = 'clear';
    foot.append(exportLink(), clearBtn);
    return out;
  }

  function exportLink(): HTMLElement {
    const a = el('a', 'vmt-btn', 'Exportar');
    a.href = EXPORT_URL;
    a.download = '';
    return a;
  }

  function rowView(t: Taste): HTMLElement {
    const li = el('li', `vmt-row vmt-row--${t.status}`);
    const head = el('div', 'vmt-head');
    head.append(el('span', 'vmw-label', LABELS[t.key]), el('span', `vmw-tag${t.status === 'confirmed' ? '' : ' vmw-tag--dashed'}`, STATUS_TEXT[t.status]));
    li.append(head);
    if (t.status === 'rejected') li.append(el('p', 'vmw-muted', 'Dijiste que no. No volveré a sugerirlo.'));
    else li.append(el('p', 'vmt-value', valueText(t)));
    if (t.status === 'inferred') {
      if (t.evidence) li.append(el('p', 'vmw-muted', `Lo dedujimos de: «${t.evidence}».`));
      if (t.expires_at) li.append(el('p', 'vmt-small', `Caduca el ${formatDate(t.expires_at)}`));
    }
    const acts = el('div', 'vmw-tags');
    const name = LABELS[t.key];
    const add = (label: string, act: string): void => {
      const b = button(label, act, 'vmw-chip', `${label}: ${name}`);
      b.dataset.key = t.key;
      b.dataset.focus = `${act}-${t.key}`;
      acts.append(b);
    };
    if (t.status === 'rejected') add('Olvidar', 'remove');
    else {
      if (t.status === 'inferred') add('Confirmar', 'confirm');
      if (isEditable(t.key)) add('Cambiar', 'edit');
      add('Quitar', 'remove');
    }
    li.append(acts);
    return li;
  }

  function confirmView(count: number): HTMLElement {
    const n = tpl('tastes-confirm') ?? el('div');
    const text = n.querySelector('[data-slot="count"]');
    if (text) text.textContent = count === 1 ? 'Se borrará el gusto que guardamos.' : `Se borrarán los ${count} gustos que guardamos, también los descartados.`;
    n.querySelector<HTMLElement>('[data-ta="clear-no"]')?.setAttribute('data-focus', 'clear-no');
    queueMicrotask(() => n.querySelector<HTMLElement>('[data-ta="clear-no"]')?.focus()); // el foco va a la opción segura
    return n;
  }

  function editView(key: TasteKey): HTMLElement {
    const current = tastes?.find((t) => t.key === key)?.value ?? null;
    const form = el('form', 'vmt-edit');
    form.noValidate = true;
    form.dataset.key = key;
    const h = heading(`Cambiar ${LABELS[key].toLowerCase()}`);
    form.append(h, el('p', 'vmw-muted', 'Elige un valor. Al guardar, este gusto queda confirmado.'));
    const vocab = VOCAB[key];
    if (vocab) {
      const group = el('fieldset', 'vmt-opts');
      group.append(Object.assign(el('legend', 'sr-only'), { textContent: LABELS[key] }));
      vocab.forEach(([code, label]) => {
        const l = el('label', 'vmt-opt');
        const r = el('input');
        r.type = 'radio';
        r.name = 'value';
        r.value = code;
        r.checked = current === code;
        l.append(r, el('span', undefined, label));
        group.append(l);
      });
      form.append(group);
    } else {
      const id = `vmt-in-${key}`;
      const label = el('label', 'vmt-field', isMoney(key) ? 'Importe en soles (S/)' : 'Diámetro en milímetros');
      label.htmlFor = id;
      const input = el('input', 'vmt-input');
      input.id = id;
      input.name = 'value';
      input.autocomplete = 'off';
      input.setAttribute('aria-describedby', 'vmt-err');
      if (isMoney(key)) {
        input.type = 'text';
        input.inputMode = 'decimal';
        input.value = typeof current === 'number' ? centsToSoles(current) : '';
      } else {
        input.type = 'number';
        input.min = String(MIN_MM);
        input.max = String(MAX_MM);
        input.step = '1';
        input.value = typeof current === 'number' ? String(current) : '';
      }
      form.append(label, input);
    }
    const err = el('p', 'vmt-error', editError ?? '');
    err.id = 'vmt-err';
    err.hidden = !editError;
    const save = el('button', 'vmt-btn vmt-btn--primary', 'Guardar');
    save.type = 'submit';
    save.disabled = busy;
    form.append(err, save, button('Cancelar', 'cancel', 'vmt-btn'));
    queueMicrotask(() => (form.querySelector<HTMLElement>('input:checked, .vmt-input') ?? h).focus());
    return form;
  }

  /** Lee el valor del editor; `null` si no es válido (el servidor vuelve a validar). */
  function readEdit(form: HTMLFormElement, key: TasteKey): number | string | null {
    const raw = new FormData(form).get('value');
    if (typeof raw !== 'string' || raw.trim() === '') return null;
    if (isMoney(key)) return solesToCents(raw);
    if (isMm(key)) {
      const n = Number(raw);
      return Number.isInteger(n) && n >= MIN_MM && n <= MAX_MM ? n : null;
    }
    return VOCAB[key]?.some(([c]) => c === raw) ? raw : null;
  }

  function invalidText(key: TasteKey): string {
    if (isMoney(key)) return `Escribe un importe en soles, hasta S/ ${centsToSoles(MAX_BUDGET_CENTS)}.`;
    if (isMm(key)) return `Escribe un diámetro entre ${MIN_MM} y ${MAX_MM} mm.`;
    return 'Elige un valor de la lista.';
  }

  function onSubmit(e: SubmitEvent): void {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const key = form.dataset.key as TasteKey;
    const value = readEdit(form, key);
    if (value === null) {
      setEditError(invalidText(key));
      paint();
      announce(editError ?? '');
      return;
    }
    setEditError(null);
    void run(() => confirmTaste(key, value), `Guardamos tu ${LABELS[key].toLowerCase()} como confirmado.`);
  }

  function focusAfter(name: string): void {
    queueMicrotask(() => view.querySelector<HTMLElement>(`[data-focus="${name}"]`)?.focus());
  }

  function onClick(e: MouseEvent): void {
    const t = (e.target as Element).closest<HTMLElement>('[data-ta]');
    if (!t || busy) return;
    const key = t.dataset.key as TasteKey | undefined;
    const row = key ? tastes?.find((x) => x.key === key) : undefined;
    const actions: Record<string, () => unknown> = {
      retry: () => load(),
      confirm: () => row && run(() => confirmTaste(row.key, row.value), `Confirmamos tu ${LABELS[row.key].toLowerCase()}.`),
      edit: () => {
        setEditError(null);
        mode = { kind: 'edit', key: key as TasteKey };
        paint();
      },
      cancel: () => {
        mode = { kind: 'list' };
        setEditError(null);
        paint();
        focusAfter(key ? `edit-${key}` : 'title');
      },
      remove: () => key && run(() => removeTaste(key), `${row?.status === 'rejected' ? 'Olvidamos' : 'Quitamos'} tu ${LABELS[key].toLowerCase()}.`),
      clear: () => {
        mode = { kind: 'confirm' };
        paint();
      },
      'clear-no': () => {
        mode = { kind: 'list' };
        paint();
        focusAfter('clear');
      },
      'clear-yes': () => run(() => clearTastes(), 'Borramos todos tus gustos.'),
      choose: () => goChoose(),
    };
    void actions[t.dataset.ta ?? '']?.();
  }

  /** «Ayúdame a elegir»: vuelve al chat y abre ese menú; con el chat ya empezado, enfoca el campo de texto. */
  function goChoose(): void {
    root?.querySelector<HTMLElement>('[data-do="panel_back"]')?.click();
    const choose = root?.querySelector<HTMLElement>('[data-do="quick"][data-arg="choose"]');
    (choose ?? root?.querySelector<HTMLElement>('[data-input]'))?.click();
    if (!choose) root?.querySelector<HTMLElement>('[data-input]')?.focus();
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape' && mode.kind !== 'list') {
      e.stopPropagation();
      mode = { kind: 'list' };
      paint();
    }
  }

  view.addEventListener('click', onClick);
  view.addEventListener('submit', onSubmit);
  view.addEventListener('keydown', onKey);
  async function load(): Promise<void> {
    failed = false;
    tastes = null;
    paint();
    await reload();
    paint();
    focusAfter('title');
  }
  void load();

  return () => {
    disposed = true;
    host.replaceChildren();
  };
}

registerPanel('tastes', mountPanel);
document.addEventListener('valmont:assistant:loaded', () => void checkResume());
