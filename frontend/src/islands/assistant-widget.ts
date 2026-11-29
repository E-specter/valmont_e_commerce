// Elemento personalizado <valmont-assistant> (D-014, sin framework). El marcado fijo y las plantillas llegan
// de ChatWidget.astro; aquí se pinta el cuerpo según el estado de `AssistantController`. Todo texto del servidor
// o del modelo entra con `textContent` (R11): nunca `innerHTML`.
import { availabilityLabel, type Availability } from '../components/ui/availability';
import { isValidSlug } from '../lib/assistant/slug';
import { ASSISTANT_NOTICE, ASSISTANT_NOTICE_ACCEPT } from '../lib/assistant/notice';
import { loginUrl } from '../lib/login-url';
import { formatDate, formatMoney } from '../lib/format';
import type { ConversationView, ProductCard } from '../lib/assistant/types';
import {
  AssistantController,
  CHOOSE_OPTIONS,
  MATCH_LABELS,
  cardHref,
  MAX_CARDS,
  getPanel,
  quickButtons,
  tasteChip,
  type AssistantMode,
  type QuickButton,
  type Turn,
} from './assistant-core';

const MS_PER_S = 1000;
const IME_KEYCODE = 229; // Safari entrega el Enter que confirma una composición con keyCode 229
const OPEN_EVENT = 'valmont:assistant:open';
const PANEL_EVENT = 'valmont:assistant:panel';
const LOADED_EVENT = 'valmont:assistant:loaded'; // el estado ya cargó y el chat está listo (T-198 retoma el chat del servidor)
// URL de imagen segura: acepta 'https://x/y.jpg' y '/media/a.jpg'; rechaza 'javascript:alert(1)' y '//otro/x.jpg' (T-193 B7).
// Probar: https://regex101.com/?regex=%5E(https%3F%3A%5C%2F%5C%2F%7C%5C%2F(%3F!%5C%2F))&testString=https%3A%2F%2Fx%2Fy.jpg%0A%2F%2Fotro%2Fx.jpg%0Ajavascript%3Aalert(1)
const SAFE_IMAGE = /^(https?:\/\/|\/(?!\/))/;

type OpenDetail = { mode?: AssistantMode; productSlug?: string; panel?: 'tastes' };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};

export class ValmontAssistant extends HTMLElement {
  private ctl!: AssistantController;
  private launcher!: HTMLButtonElement;
  private win!: HTMLDialogElement;
  private body!: HTMLElement;
  private form!: HTMLFormElement;
  private input!: HTMLTextAreaElement;
  private timer: ReturnType<typeof setInterval> | null = null;
  private unmountPanel: (() => void) | null = null;
  private ready = false;

  connectedCallback(): void {
    if (this.ready) return;
    const launcher = this.querySelector<HTMLButtonElement>('[data-launcher]');
    const win = this.querySelector<HTMLDialogElement>('[data-window]');
    const body = this.querySelector<HTMLElement>('[data-body]');
    const form = this.querySelector<HTMLFormElement>('[data-form]');
    const input = this.querySelector<HTMLTextAreaElement>('[data-input]');
    if (!launcher || !win || !body || !form || !input) return; // marcado incompleto: el widget no se activa
    this.ready = true;
    Object.assign(this, { launcher, win, body, form, input });
    const { productSlug, productName } = this.dataset;
    const product = productSlug && productName && isValidSlug(productSlug) ? { slug: productSlug, name: productName } : null;
    this.ctl = new AssistantController(product, () => this.render());

    launcher.addEventListener('click', () => (this.win.open ? this.close() : void this.open()));
    this.querySelector('[data-act="close"]')?.addEventListener('click', () => this.close());
    this.querySelector('[data-act="clear"]')?.addEventListener('click', () => void this.ctl.clearConversation());
    document.addEventListener('keydown', (e) => e.key === 'Escape' && this.close()); // Esc cierra aunque el foco se haya perdido tras un re-pintado
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.sendInput();
    });
    input.addEventListener('keydown', (e) => this.onInputKey(e));
    this.body.addEventListener('click', (e) => this.onBodyClick(e));
    document.addEventListener(OPEN_EVENT, (e) => void this.onOpenEvent(e as CustomEvent<OpenDetail>));
    document.addEventListener(PANEL_EVENT, () => void this.showPanel());
    document.addEventListener('click', (e) => this.onTrigger(e));
  }

  // --- Abrir y cerrar (diálogo no modal, SPEC §11.8) -------------------------------------------------
  async open(): Promise<void> {
    if (this.win.open) return;
    this.win.show();
    this.launcher.setAttribute('aria-expanded', 'true');
    this.render();
    this.focusFirst();
    await this.ctl.load();
    this.focusFirst();
    if (this.ctl.view === 'chat') document.dispatchEvent(new CustomEvent(LOADED_EVENT));
  }

  /** T-198: adopta el chat del servidor si es más reciente que el local. */
  adoptConversation(conv: ConversationView): boolean {
    return this.ctl.adoptServerConversation(conv);
  }

  close(): void {
    if (!this.win.open) return;
    this.stopTimer();
    this.hidePanel(false); // la limpieza del panel registrado corre al cerrar (ctx.close() o Esc)
    this.win.close();
    this.launcher.setAttribute('aria-expanded', 'false');
    this.launcher.focus();
  }

  private focusFirst(): void {
    const target = this.form.hidden ? this.body.querySelector<HTMLElement>('button, a[href]') : this.input;
    (target ?? this.win.querySelector<HTMLElement>('[data-act="close"]'))?.focus();
  }

  private async onOpenEvent(e: CustomEvent<OpenDetail>): Promise<void> {
    const { mode, panel, productSlug } = e.detail ?? {};
    await this.open();
    if (productSlug) this.ctl.setProductSlug(productSlug);
    if (mode) this.ctl.mode = mode;
    if (panel === 'tastes') this.requestPanel();
  }

  /** Cualquier elemento de la página con `data-assistant-open="<mode>"` abre el widget en ese modo. */
  private onTrigger(e: MouseEvent): void {
    const t = (e.target as Element | null)?.closest<HTMLElement>('[data-assistant-open]');
    if (!t) return;
    e.preventDefault();
    const mode = t.dataset.assistantOpen as AssistantMode;
    void this.onOpenEvent(new CustomEvent<OpenDetail>(OPEN_EVENT, { detail: { mode } }));
  }

  // --- Entrada ----------------------------------------------------------------------------------------
  private onInputKey(e: KeyboardEvent): void {
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    if (e.isComposing || e.keyCode === IME_KEYCODE) return; // IME: ese Enter confirma la composición
    this.form.requestSubmit();
  }

  private sendInput(): void {
    const text = this.input.value;
    if (!text.trim() || this.ctl.pending || this.ctl.retryActive()) return; // el texto se conserva
    this.input.value = '';
    void this.ctl.say(text);
  }

  private onBodyClick(e: MouseEvent): void {
    const t = (e.target as Element).closest<HTMLElement>('[data-do]');
    if (!t || t.getAttribute('aria-disabled') === 'true') return;
    const act = t.dataset.do;
    const arg = t.dataset.arg ?? '';
    const actions: Record<string, () => unknown> = {
      quick: () => (arg === 'tastes' ? this.requestPanel() : this.ctl.runQuick(arg as QuickButton['id'])),
      choose: () => this.ctl.choose(Number(arg)),
      care: () => this.ctl.runQuick('care', arg),
      reply: () => this.ctl.say(arg),
      accept: () => this.ctl.accept(),
      retry: () => this.ctl.load(),
      menu_back: () => this.ctl.setMenu(null),
      panel_back: () => this.hidePanel(),
      clear: () => this.ctl.clearConversation(),
    };
    void actions[act ?? '']?.();
  }

  /** «Mis gustos» pide el panel por evento: T-198 lo registra y el widget lo monta. */
  private requestPanel(): void {
    document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { panel: 'tastes' } }));
  }

  // --- Panel «Mis gustos» (lo registra T-198 con registerPanel) -----------------------------------------
  private async showPanel(): Promise<void> {
    await this.open();
    if (!this.ctl.state) return;
    const mount = getPanel('tastes');
    this.hidePanel(false);
    this.body.replaceChildren();
    const host = el('div', 'vmw-panel');
    const back = el('button', 'vmw-link', 'Volver al chat');
    back.type = 'button';
    back.dataset.do = 'panel_back';
    if (!mount) {
      host.append(el('p', 'vmw-muted', 'Esta sección todavía no está disponible.'));
      this.body.append(back, host);
      return;
    }
    this.body.append(back, host);
    this.unmountPanel = mount(host, {
      state: this.ctl.state,
      refreshState: () => this.ctl.refreshState(),
      close: () => this.close(),
      tastesChanged: (t) => this.ctl.updateTastes(t),
    });
  }

  private hidePanel(rerender = true): void {
    this.unmountPanel?.();
    this.unmountPanel = null;
    if (rerender) this.render();
  }

  // --- Pintado ----------------------------------------------------------------------------------------
  private render(): void {
    if (!this.ready || !this.win.open || this.unmountPanel) return;
    const { view } = this.ctl;
    const views: Record<string, () => Node[]> = {
      checking: () => [this.status('Comprobando tu sesión…')],
      nosession: () => [this.tpl('nosession', (n) => n.querySelector('[data-login]')?.setAttribute('href', loginUrl(new URL(location.href))))],
      disabled: () => [this.tpl('disabled')],
      load_error: () => [this.tpl('load_error')],
      notice: () => [this.noticeView()],
      chat: () => this.chatView(),
    };
    this.body.replaceChildren(...(views[view]?.() ?? []));
    this.form.hidden = view !== 'chat';
    this.body.scrollTop = this.body.scrollHeight;
    this.syncTimer();
  }

  private status(text: string): HTMLElement {
    const s = el('p', 'vmw-status', text);
    s.setAttribute('role', 'status');
    return s;
  }

  /** Clona una plantilla de ChatWidget.astro (reutiliza Notice, Button y TextLink de `ui/`). */
  private tpl(name: string, fill?: (root: DocumentFragment) => void): DocumentFragment {
    const t = this.querySelector<HTMLTemplateElement>(`template[data-tpl="${name}"]`);
    const frag = t ? (t.content.cloneNode(true) as DocumentFragment) : document.createDocumentFragment();
    fill?.(frag);
    return frag;
  }

  private noticeView(): Node {
    return this.tpl('notice', (n) => {
      const text = n.querySelector('[data-slot="text"]');
      if (text) text.textContent = ASSISTANT_NOTICE;
      const btn = n.querySelector<HTMLElement>('[data-accept]');
      const label = btn?.querySelector('.label');
      if (label) label.textContent = ASSISTANT_NOTICE_ACCEPT;
      if (btn && this.ctl.noticeBusy) btn.setAttribute('disabled', '');
      n.querySelector('[data-slot="failed"]')?.toggleAttribute('hidden', !this.ctl.noticeFailed);
    });
  }

  private chatView(): Node[] {
    const { turns, pending } = this.ctl;
    const out: Node[] = turns.length === 0 ? this.emptyView() : turns.flatMap((t) => this.turnView(t));
    if (this.ctl.resumeExpiresAt) out.unshift(this.tpl('resume', (n) => this.setSlot(n, 'expires', `Caduca el ${formatDate(this.ctl.resumeExpiresAt ?? '', 'datetime')}, 24 h después de tu último mensaje.`)));
    if (pending) out.push(this.status('El asistente está escribiendo…'));
    if (this.ctl.retryActive()) out.push(this.tpl('ratelimit', (n) => this.fillCountdown(n)));
    const last = turns[turns.length - 1];
    if (last && last.role === 'assistant' && !pending) out.push(this.repliesView(last));
    return out;
  }

  private emptyView(): Node[] {
    const { state, product, menu } = this.ctl;
    if (!state) return [];
    const wrap = el('div', 'vmw-empty');
    wrap.append(el('p', 'vmw-lead', '¿En qué puedo ayudarte? Elige una opción o escribe tu consulta.'));
    const list = el('div', 'vmw-quick');
    quickButtons(state, product).forEach((q) => list.append(this.quickButton(q)));
    wrap.append(list);
    if (menu === 'choose') wrap.append(this.chooseMenu());
    if (menu === 'care') wrap.append(this.careMenu());
    return [wrap];
  }

  private quickButton(q: QuickButton): HTMLElement {
    const b = el('button', 'vmw-chip', q.label);
    b.type = 'button';
    b.dataset.do = 'quick';
    b.dataset.arg = q.id;
    if (q.pending) {
      b.setAttribute('aria-disabled', 'true');
      const reason = el('span', 'vmw-chip__reason', q.reason);
      reason.id = 'vmw-care-reason';
      b.setAttribute('aria-describedby', reason.id);
      const cell = el('div', 'vmw-pending');
      cell.append(b, reason);
      return cell;
    }
    return b;
  }

  private chooseMenu(): HTMLElement {
    const box = el('div', 'vmw-menu');
    box.append(el('p', 'vmw-label', 'Ayúdame a elegir'));
    CHOOSE_OPTIONS.forEach((o, i) => {
      const b = el('button', 'vmw-chip', o.label);
      b.type = 'button';
      b.dataset.do = 'choose';
      b.dataset.arg = String(i);
      box.append(b);
    });
    return box;
  }

  private careMenu(): HTMLElement {
    const box = el('div', 'vmw-menu');
    box.append(el('p', 'vmw-label', 'Cuidado de mi reloj: elige un tema'));
    (this.ctl.state?.care.topics ?? []).forEach((t) => {
      const b = el('button', 'vmw-chip', t.title);
      b.type = 'button';
      b.dataset.do = 'care';
      b.dataset.arg = t.key;
      box.append(b);
    });
    return box;
  }

  private repliesView(last: Turn): Node {
    const box = el('div', 'vmw-replies');
    last.quickReplies.forEach((r) => {
      const b = el('button', 'vmw-chip', r);
      b.type = 'button';
      b.dataset.do = 'reply';
      b.dataset.arg = r;
      box.append(b);
    });
    return box;
  }

  private turnView(t: Turn): Node[] {
    if (t.role === 'user') {
      const row = el('div', 'vmw-msg vmw-msg--user');
      row.append(el('p', 'vmw-bubble vmw-bubble--user', t.content));
      return [row];
    }
    if (t.kind === 'error') return [this.tpl('error', (n) => this.setSlot(n, 'text', t.content))];
    const row = el('div', 'vmw-msg');
    row.append(el('p', 'vmw-who', 'Asistente'));
    // El rechazo fuera de rol es neutro: sin color de alerta, sin role="alert" (§11.8).
    row.append(el('p', t.kind === 'refusal' ? 'vmw-bubble vmw-bubble--neutral' : 'vmw-bubble', t.content));
    const out: Node[] = [row];
    if (t.kind === 'degraded') out.push(this.tpl('degraded'));
    t.cards.slice(0, MAX_CARDS).forEach((c) => out.push(this.cardView(c)));
    if (t.tastes.length > 0) out.push(this.tastesView(t));
    return out;
  }

  private setSlot(root: DocumentFragment, slot: string, text: string): void {
    const node = root.querySelector(`[data-slot="${slot}"]`);
    if (node) node.textContent = text;
  }

  private tastesView(t: Turn): HTMLElement {
    const box = el('div', 'vmw-tastes');
    box.append(el('p', 'vmw-label', 'Lo que entendí de tus gustos'));
    const tags = el('div', 'vmw-tags');
    t.tastes.forEach((ta) => {
      const chip = tasteChip(ta);
      tags.append(el('span', chip.inferred ? 'vmw-tag vmw-tag--dashed' : 'vmw-tag', chip.text));
    });
    box.append(tags);
    const more = el('button', 'vmw-link', 'Ver y editar mis gustos');
    more.type = 'button';
    more.dataset.do = 'quick';
    more.dataset.arg = 'tastes';
    box.append(more);
    return box;
  }

  private cardView(c: ProductCard): HTMLElement {
    const wrap = el('div', 'vmw-cardwrap');
    const href = cardHref(c.slug);
    const card = href ? el('a', 'vmw-card') : el('div', 'vmw-card');
    if (href) (card as HTMLAnchorElement).href = href;
    const thumb = el('span', 'vmw-thumb');
    if (c.image && SAFE_IMAGE.test(c.image.url)) {
      const img = el('img');
      img.src = c.image.url;
      img.alt = c.image.alt;
      img.loading = 'lazy';
      thumb.append(img);
    }
    const info = el('span', 'vmw-card__body');
    info.append(el('span', 'vmw-card__name', c.name));
    const row = el('span', 'vmw-card__row');
    row.append(el('span', 'vmw-card__price', formatMoney(c.price)));
    if (c.original_price) row.append(el('del', 'vmw-card__old', formatMoney(c.original_price)));
    row.append(this.availability(c.availability));
    info.append(row, el('span', 'vmw-card__reason', c.reason));
    card.append(thumb, info);
    wrap.append(card);
    if (c.matches.length > 0) {
      const m = el('div', 'vmw-tags');
      m.append(el('span', 'vmw-muted', 'Coincide con tus gustos:'));
      c.matches.forEach((code) => m.append(el('span', 'vmw-tag', MATCH_LABELS[code])));
      wrap.append(m);
    }
    return wrap;
  }

  private availability(a: ProductCard['availability']): HTMLElement {
    const s = el('span', 'vmw-avail');
    s.dataset.status = a.status;
    s.append(el('span', 'vmw-dot'), el('span', undefined, availabilityLabel(a as Availability)));
    return s;
  }

  // --- Cuenta atrás del 429 -------------------------------------------------------------------------------
  private fillCountdown(root: ParentNode): void {
    const secs = root.querySelector('[data-slot="secs"]');
    if (secs) secs.textContent = String(this.ctl.retrySeconds());
  }

  private syncTimer(): void {
    if (!this.ctl.retryActive()) return this.stopTimer();
    this.timer ??= setInterval(() => this.tick(), MS_PER_S);
  }

  private tick(): void {
    if (!this.ctl.retryActive()) {
      this.stopTimer();
      this.ctl.endRetry();
      return;
    }
    this.fillCountdown(this.body);
  }

  private stopTimer(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

if (!customElements.get('valmont-assistant')) customElements.define('valmont-assistant', ValmontAssistant);
