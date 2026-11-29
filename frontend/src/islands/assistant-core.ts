// Lógica del widget del asistente (SPEC §11), sin DOM: estados, botones y llamadas al cliente de API.
// `assistant-widget.ts` la pinta. Nada de lo que escribe el modelo se interpreta como HTML (R11).
import {
  AssistantRateLimited,
  NoSessionError,
  NoticeRequiredError,
  acceptNotice,
  deleteConversation,
  getState,
  sendMessage,
} from '../lib/api/assistant';
import { ApiError } from '../lib/api/http';
import { formatMoney } from '../lib/format';
import { ASSISTANT_NOTICE_VERSION } from '../lib/assistant/notice';
import { isValidSlug } from '../lib/assistant/slug';
import { clearAllAssistantStorage, clearHistory, clearOtherHistories, loadHistory, saveHistory } from '../lib/assistant/store';
import type {
  AssistantMode,
  AssistantReply,
  AssistantState,
  MatchCode,
  ProductCard,
  ConversationView,
  QuickAction,
  StoredMessage,
  Taste,
} from '../lib/assistant/types';

export type { AssistantMode };

// --- Registro de paneles (T-198 registra «Mis gustos») ---------------------------------------------
export type PanelContext = { state: AssistantState; refreshState(): Promise<void>; close(): void; /** T-198: los gustos vigentes tras una acción, para los chips del chat. */ tastesChanged?(tastes: Taste[]): void };
type PanelMount = (el: HTMLElement, ctx: PanelContext) => () => void;
const panels = new Map<'tastes', PanelMount>();

export function registerPanel(id: 'tastes', mount: PanelMount): void {
  panels.set(id, mount);
}
export const getPanel = (id: 'tastes'): PanelMount | undefined => panels.get(id);

// --- Textos fijos (SPEC §11.3) -----------------------------------------------------------------------
export const MATCH_LABELS: Record<MatchCode, string> = {
  budget: 'Presupuesto',
  material: 'Material',
  movement: 'Movimiento',
  diameter: 'Diámetro',
};

export const CHOOSE_OPTIONS = [
  { label: 'Recomiéndame un reloj', message: 'Ayúdame a elegir un reloj' },
  { label: 'Comparar relojes', message: 'Quiero comparar relojes' },
  { label: 'Comparar mis deseados', message: 'Compara los relojes de mi lista de deseos' },
] as const;

export const MAX_CARDS = 3;
export const CARE_PENDING_REASON = 'Guía oficial en preparación';

export type QuickButton = {
  id: 'catalog' | 'choose' | 'my_orders' | 'tastes' | 'care' | 'product_info';
  label: string;
  /** «pendiente»: se pinta con `aria-disabled` y `reason` en texto. */
  pending?: boolean;
  reason?: string;
};

/** Botones de inicio rápido visibles según el estado y la página (SPEC §11.3). */
export function quickButtons(state: AssistantState, product?: { slug: string; name: string } | null): QuickButton[] {
  const out: QuickButton[] = [];
  if (product) out.push({ id: 'product_info', label: `Información de ${product.name}` });
  out.push({ id: 'catalog', label: 'Catálogo' }, { id: 'choose', label: 'Ayúdame a elegir' }, { id: 'my_orders', label: 'Mis pedidos' });
  out.push({ id: 'tastes', label: 'Mis gustos' });
  out.push(
    state.care.available
      ? { id: 'care', label: 'Cuidado de mi reloj' }
      : { id: 'care', label: 'Cuidado de mi reloj', pending: true, reason: CARE_PENDING_REASON },
  );
  return out;
}

/** Enlace a la ficha solo con un slug válido (R11); si no, `null` y la tarjeta no es enlace. */
export const cardHref = (slug: string): string | null => (isValidSlug(slug) ? `/relojes/${slug}` : null);

// --- Controlador -------------------------------------------------------------------------------------
export type View = 'checking' | 'nosession' | 'disabled' | 'notice' | 'chat' | 'load_error';
export type TurnKind = 'normal' | 'refusal' | 'degraded' | 'error';
export type Turn = StoredMessage & {
  kind: TurnKind;
  quickReplies: string[];
  tastes: Taste[];
  degradedReason?: string | null;
};

export const MSG_NETWORK_FALLBACK = 'No pudimos conectar con el asistente. Puedes seguir explorando el catálogo o escribirnos.';
export const MSG_BAD_SHAPE = 'El asistente no pudo responder bien esta vez. Puedes explorar el catálogo mientras tanto.';
const MAX_QUICK_REPLIES = 4;
const MS_PER_S = 1000;

const replyKind = (r: AssistantReply): TurnKind => {
  if (r.out_of_scope) return 'refusal';
  return r.degraded ? 'degraded' : 'normal';
};

type Deps = {
  getState: typeof getState;
  sendMessage: typeof sendMessage;
  acceptNotice: typeof acceptNotice;
  deleteConversation: typeof deleteConversation;
  now: () => number;
};
const realDeps: Deps = { getState, sendMessage, acceptNotice, deleteConversation, now: () => Date.now() };

export class AssistantController {
  product: { slug: string; name: string } | null;
  view: View = 'checking';
  state: AssistantState | null = null;
  turns: Turn[] = [];
  mode: AssistantMode;
  menu: 'choose' | 'care' | null = null;
  pending = false;
  noticeBusy = false;
  noticeFailed = false;
  /** Caducidad del chat retomado del servidor (T-198); `null` si no se muestra el aviso «Retomaste tu último chat». */
  resumeExpiresAt: string | null = null;
  /** Marca de tiempo (ms) en que termina el 429; `null` si no hay límite activo. */
  retryAt: number | null = null;
  private tag: string | null = null;
  private abort: AbortController | null = null;
  private loading: Promise<void> | null = null;

  constructor(
    product: { slug: string; name: string } | null = null,
    private readonly onChange: () => void = () => {},
    private readonly deps: Deps = realDeps,
  ) {
    // Un slug inválido no da botón de producto ni contexto (R11).
    this.product = product && isValidSlug(product.slug) ? product : null;
    this.mode = this.product ? 'product' : 'recommendations';
  }

  private emit(): void {
    this.onChange();
  }

  /** Consulta el estado al abrir. Sin sesión no hace ninguna otra llamada (R18). */
  load(): Promise<void> {
    this.loading ??= this.loadOnce();
    return this.loading;
  }

  private async loadOnce(): Promise<void> {
    try {
      await this.doLoad();
    } finally {
      this.loading = null;
    }
  }

  private async doLoad(): Promise<void> {
    this.view = 'checking';
    this.emit();
    let state: AssistantState | null;
    try {
      state = await this.deps.getState();
    } catch (e) {
      if (e instanceof NoSessionError) state = null;
      else {
        this.view = 'load_error';
        this.emit();
        return;
      }
    }
    if (state === null) {
      this.dropSession();
      return;
    }
    // La sesión cambió de cuenta: el historial local de la anterior no se conserva.
    if (this.tag && this.tag !== state.account_tag) clearHistory(this.tag);
    clearOtherHistories(state.account_tag); // otra cuenta en el mismo navegador no ve ni conserva el historial ajeno
    this.tag = state.account_tag;
    this.state = state;
    this.turns = loadHistory(state.account_tag).map((m) => ({ ...m, kind: 'normal', quickReplies: [], tastes: [] }));
    this.view = this.viewFor(state);
    this.emit();
  }

  private viewFor(state: AssistantState): View {
    if (!state.enabled) return 'disabled';
    const accepted = state.notice.accepted_version === state.notice.current_version;
    return accepted && state.notice.current_version === ASSISTANT_NOTICE_VERSION ? 'chat' : 'notice';
  }

  private dropSession(): void {
    this.abort?.abort();
    this.pending = false;
    this.state = null;
    this.tag = null;
    this.turns = [];
    this.resumeExpiresAt = null;
    this.retryAt = null;
    clearAllAssistantStorage();
    this.view = 'nosession';
    this.emit();
  }

  async accept(): Promise<void> {
    if (this.view !== 'notice' || this.noticeBusy || !this.state) return;
    this.noticeBusy = true;
    this.noticeFailed = false;
    this.emit();
    try {
      await this.deps.acceptNotice(ASSISTANT_NOTICE_VERSION);
      this.state = { ...this.state, notice: { ...this.state.notice, accepted_version: ASSISTANT_NOTICE_VERSION } };
      this.view = 'chat';
    } catch (e) {
      if (e instanceof NoSessionError) return this.dropSession();
      this.noticeFailed = true;
    } finally {
      this.noticeBusy = false;
      this.emit();
    }
  }

  /** Evento valmont:assistant:open con productSlug: pasa a ser el reloj en pantalla si el slug es válido. */
  setProductSlug(slug: string): void {
    if (!isValidSlug(slug)) return;
    this.product = { slug, name: this.product?.slug === slug ? this.product.name : 'este reloj' };
    this.mode = 'product';
    this.emit();
  }

  setMenu(menu: 'choose' | 'care' | null): void {
    this.menu = menu;
    this.emit();
  }

  /** Atajos de §11.3: `quick_action` o apertura de un submenú, según el botón. */
  runQuick(id: QuickButton['id'], careTopic?: string): Promise<void> | void {
    const slug = this.product?.slug;
    const name = this.product?.name ?? '';
    const actions: Record<QuickButton['id'], () => Promise<void> | void> = {
      catalog: () => this.submit({ mode: 'product', quick_action: 'catalog' }, 'Catálogo'),
      my_orders: () => this.submit({ mode: 'order', quick_action: 'my_orders' }, 'Mis pedidos'),
      product_info: () =>
        slug ? this.submit({ mode: 'product', quick_action: 'product_info', context: { product_slug: slug } }, `Información de ${name}`) : undefined,
      care: () => this.runCare(careTopic),
      choose: () => this.setMenu(this.menu === 'choose' ? null : 'choose'),
      tastes: () => undefined, // lo abre el widget con valmont:assistant:panel
    };
    return actions[id]();
  }

  private runCare(careTopic?: string): Promise<void> | void {
    if (!this.state?.care.available) return;
    const topics = this.state.care.topics;
    if (topics.length > 0 && !careTopic) return this.setMenu('care');
    const title = topics.find((t) => t.key === careTopic)?.title ?? 'Cuidado de mi reloj';
    return this.submit({ mode: 'product', quick_action: 'care', context: careTopic ? { care_topic: careTopic } : undefined }, title);
  }

  /** Opción de «Ayúdame a elegir»: mensaje fijo en modo recommendations (E-A8). */
  choose(index: number): Promise<void> | void {
    const opt = CHOOSE_OPTIONS[index];
    if (!opt) return;
    this.mode = 'recommendations';
    return this.submit({ mode: 'recommendations', message: opt.message }, opt.message);
  }

  /** Texto libre o respuesta rápida, en el modo vigente. */
  say(text: string): Promise<void> | void {
    const message = text.trim();
    if (!message) return;
    return this.submit({ mode: this.mode, message }, message);
  }

  private async submit(
    input: { mode: AssistantMode; message?: string; quick_action?: QuickAction; context?: { product_slug?: string; care_topic?: string } },
    shown: string,
  ): Promise<void> {
    // No se envía sin sesión, sin estado, sin aceptar el aviso, con otra petición en curso ni en cuenta atrás.
    if (this.view !== 'chat' || this.pending || !this.state || this.retryActive()) return;
    this.mode = input.mode;
    this.resumeExpiresAt = null;
    const ctx = input.context ?? (this.product && input.mode !== 'order' ? { product_slug: this.product.slug } : undefined);
    this.menu = null;
    this.pending = true;
    this.push({ role: 'user', content: shown, at: new Date(this.deps.now()).toISOString(), cards: [] });
    this.abort = new AbortController();
    try {
      const reply = await this.deps.sendMessage({ ...input, context: ctx }, { signal: this.abort.signal });
      this.pushReply(reply);
    } catch (e) {
      this.handleError(e);
    } finally {
      this.pending = false;
      this.emit();
    }
  }

  private push(m: StoredMessage, extra: Partial<Turn> = {}): void {
    this.turns.push({ ...m, kind: 'normal', quickReplies: [], tastes: [], ...extra });
    this.save();
    this.emit();
  }

  private pushReply(r: AssistantReply): void {
    const kind = replyKind(r);
    this.push(
      { role: 'assistant', content: r.message, at: new Date(this.deps.now()).toISOString(), cards: r.out_of_scope ? [] : r.cards },
      { kind, quickReplies: r.quick_replies.slice(0, MAX_QUICK_REPLIES), tastes: r.tastes, degradedReason: r.degraded_reason },
    );
  }

  private handleError(e: unknown): void {
    if (e instanceof NoSessionError) return this.dropSession();
    if (e instanceof NoticeRequiredError) {
      // Se descarta el mensaje del cliente que no llegó a procesarse y se reabre el aviso.
      this.turns.pop();
      this.save();
      if (this.state) this.state = { ...this.state, notice: { ...this.state.notice, accepted_version: null } };
      this.view = 'notice';
      return;
    }
    if (e instanceof AssistantRateLimited) {
      this.turns.pop();
      this.save();
      this.retryAt = this.deps.now() + e.retryAfterSeconds * MS_PER_S;
      return;
    }
    if (e instanceof DOMException && e.name === 'AbortError') return;
    // Error de red o respuesta inválida: mensaje local que no se guarda como historial del servidor.
    const bad = e instanceof ApiError && e.code === 'invalid_response';
    this.turns.push({
      role: 'assistant',
      content: bad ? MSG_BAD_SHAPE : MSG_NETWORK_FALLBACK,
      at: new Date(this.deps.now()).toISOString(),
      cards: [],
      kind: 'error',
      quickReplies: [],
      tastes: [],
    });
  }

  retryActive(): boolean {
    return this.retryAt !== null && this.retryAt > this.deps.now();
  }
  retrySeconds(): number {
    return this.retryAt === null ? 0 : Math.max(0, Math.ceil((this.retryAt - this.deps.now()) / MS_PER_S));
  }
  endRetry(): void {
    this.retryAt = null;
    this.emit();
  }

  async clearConversation(): Promise<void> {
    if (this.tag) clearHistory(this.tag);
    this.turns = [];
    this.menu = null;
    this.resumeExpiresAt = null;
    this.emit();
    try {
      await this.deps.deleteConversation();
    } catch (e) {
      if (e instanceof NoSessionError) this.dropSession();
      // otros errores: el historial local ya está vacío; el chat del servidor caduca solo (24 h)
    }
  }

  /** SPEC §11.6: si el chat del servidor es más reciente que el último mensaje local, lo adopta y muestra el aviso. */
  adoptServerConversation(conv: ConversationView): boolean {
    if (this.view !== 'chat' || !this.tag || this.pending) return false;
    const last = this.turns.at(-1);
    if (last && Date.parse(conv.updated_at) <= Date.parse(last.at)) return false;
    this.turns = conv.messages.map((m) => ({ ...m, kind: 'normal', quickReplies: [], tastes: [] }));
    this.resumeExpiresAt = conv.expires_at;
    this.save();
    this.emit();
    return true;
  }

  /** T-198: tras confirmar, cambiar o quitar gustos, el último bloque de chips refleja los vigentes. */
  updateTastes(tastes: Taste[]): void {
    const last = this.turns.findLast((t) => t.role === 'assistant' && t.tastes.length > 0);
    if (!last) return;
    last.tastes = tastes.filter((t) => t.status !== 'rejected');
    this.emit();
  }

  async refreshState(): Promise<void> {
    await this.load();
  }

  private save(): void {
    // Los mensajes locales de error no se guardan: no son parte de la conversación.
    if (this.tag) saveHistory(this.tag, this.turns.filter((t) => t.kind !== 'error'));
  }
}

export type CardView = ProductCard;

// --- Chips de gustos de una respuesta («Lo que entendí de tus gustos») -----------------------------------
const TASTE_LABELS: Record<Taste['key'], string> = {
  budget_min: 'Presupuesto mín.',
  budget_max: 'Presupuesto máx.',
  style: 'Estilo',
  usage: 'Uso',
  materials: 'Material',
  movements: 'Movimiento',
  case_diameter_mm_min: 'Diámetro mín.',
  case_diameter_mm_max: 'Diámetro máx.',
};
const TASTE_VALUES: Record<string, string> = {
  classic: 'clásico',
  elegant: 'elegante',
  sporty: 'deportivo',
  minimalist: 'minimalista',
  modern: 'moderno',
  vintage: 'vintage',
  daily: 'diario',
  formal: 'formal',
  sport: 'deporte',
  gift: 'regalo',
  collection: 'colección',
};
const TASTE_STATUS: Record<Taste['status'], string> = { confirmed: 'confirmado', inferred: 'inferido', rejected: 'descartado' };
const MONEY_KEYS: readonly Taste['key'][] = ['budget_min', 'budget_max'];
const MM_KEYS: readonly Taste['key'][] = ['case_diameter_mm_min', 'case_diameter_mm_max'];

// Códigos de material y movimiento: acepta 'rose_gold' o 'rose-gold' y los lee como 'rose gold'; no toca 'steel'.
// Probar: https://regex101.com/?regex=%5B_-%5D&flags=g&testString=rose_gold%20rose-gold%20steel
const tasteValue = (t: Taste): string => {
  const v = t.value;
  if (v === null) return '';
  if (typeof v === 'number') {
    if (MONEY_KEYS.includes(t.key)) return formatMoney({ amount: v, currency: 'PEN' });
    return MM_KEYS.includes(t.key) ? `${v} mm` : String(v);
  }
  const items = Array.isArray(v) ? v : [v];
  return items.map((i) => TASTE_VALUES[i] ?? i.replace(/[_-]/g, ' ')).join(', ');
};

export const tasteChip = (t: Taste): { text: string; inferred: boolean } => ({
  text: `${TASTE_LABELS[t.key]}: ${tasteValue(t)} · ${TASTE_STATUS[t.status]}`,
  inferred: t.status !== 'confirmed',
});
