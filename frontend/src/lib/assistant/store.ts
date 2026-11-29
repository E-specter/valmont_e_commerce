// Historial local del widget (SPEC §11.6): solo en el navegador, una clave por cuenta (`account_tag`).
// Sin localStorage, o si se llena la cuota, sigue en memoria. No guarda identidad ni secretos.
import { isProductCard } from '../api/assistant';
import { clearAssistantKeys, PREFIX } from './storage-keys';
import type { StoredMessage } from './types';

export const MAX_LOCAL_MESSAGES = 200;
// account_tag de 1 a 64 letras o dígitos ASCII: acepta "a1b2c3d4e5f60718", rechaza "a.b" y "".
// https://regex101.com/?flavor=javascript&regex=%5E%5BA-Za-z0-9%5D%7B1%2C64%7D%24&testString=a1b2c3d4e5f60718%0Aa.b
const TAG = /^[A-Za-z0-9]{1,64}$/; // el servidor envía 16 hex; cualquier otra cosa no se usa de clave

const memory = new Map<string, string>();
const keyOf = (tag: string): string | null => (typeof tag === 'string' && TAG.test(tag) ? `${PREFIX}v1.${tag}` : null);

const isMessage = (m: unknown): m is StoredMessage => {
  if (typeof m !== 'object' || m === null) return false;
  const r = m as Record<string, unknown>;
  return (
    (r.role === 'user' || r.role === 'assistant') &&
    typeof r.content === 'string' &&
    typeof r.at === 'string' &&
    Array.isArray(r.cards) &&
    r.cards.every(isProductCard)
  );
};

export function loadHistory(tag: string): StoredMessage[] {
  const key = keyOf(tag);
  if (!key) return [];
  let raw: string | null;
  try {
    raw = localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    raw = memory.get(key) ?? null;
  }
  if (raw === null) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isMessage).slice(-MAX_LOCAL_MESSAGES) : [];
  } catch {
    return []; // JSON corrupto: se empieza de cero
  }
}

export function saveHistory(tag: string, messages: StoredMessage[]): void {
  const key = keyOf(tag);
  if (!key) return;
  const raw = JSON.stringify(
    messages.slice(-MAX_LOCAL_MESSAGES).map(({ role, content, at, cards }) => ({ role, content, at, cards })),
  );
  memory.set(key, raw);
  try {
    localStorage.setItem(key, raw);
  } catch {
    /* cuota o almacenamiento bloqueado: queda en memoria */
  }
}

export function clearHistory(tag: string): void {
  const key = keyOf(tag);
  if (!key) return;
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    /* sin almacenamiento */
  }
}

/** Al cerrar sesión: borra todas las claves `valmont.assistant.*` de cualquier cuenta. */
export function clearAllAssistantStorage(): void {
  memory.clear();
  clearAssistantKeys();
}

const HISTORY_PREFIX = `${PREFIX}v1.`;

/** Navegador compartido: borra el historial de toda cuenta cuyo `account_tag` no sea `tag`. */
export function clearOtherHistories(tag: string): void {
  const keep = keyOf(tag);
  const isOther = (k: string | null | undefined): k is string => !!k && k.startsWith(HISTORY_PREFIX) && k !== keep;
  [...memory.keys()].filter(isOther).forEach((k) => memory.delete(k));
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    keys.filter(isOther).forEach((k) => localStorage.removeItem(k));
  } catch {
    /* sin almacenamiento */
  }
}
