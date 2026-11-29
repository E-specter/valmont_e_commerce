import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TAG_A, TAG_B, storedMessage } from '../helpers/t188';
import type { StoredMessage } from '../../src/lib/assistant/types';

// T-189 · `clearOtherHistories(tag)` de lib/assistant/store.ts (decisión del Leader, SPEC §11.6): en un navegador compartido, al abrir con una cuenta se borra
// el historial de las demás y solo se conserva el propio; lo que no es del asistente no se toca. Entorno happy-dom (localStorage real).
type Store = typeof import('../../src/lib/assistant/store');
let store: Store;
const PREFIX = 'valmont.assistant.v1.';
const TAG_C = 'aaaabbbbccccdddd';
const keyOf = (tag: string): string => `${PREFIX}${tag}`;
const msg = (content: string) => storedMessage({ content }) as StoredMessage;
const keys = (): string[] => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).sort();

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  store = await import('../../src/lib/assistant/store');
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('clearOtherHistories', () => {
  test('conserva el historial de la cuenta indicada y borra el de las demás', () => {
    store.saveHistory(TAG_A, [msg('de A')]);
    store.saveHistory(TAG_B, [msg('de B')]);
    store.saveHistory(TAG_C, [msg('de C')]);
    store.clearOtherHistories(TAG_B);
    expect(keys()).toEqual([keyOf(TAG_B)]);
    expect(store.loadHistory(TAG_B).map((m) => m.content)).toEqual(['de B']);
    expect(store.loadHistory(TAG_A)).toEqual([]);
    expect(store.loadHistory(TAG_C)).toEqual([]);
  });

  test('no toca las claves ajenas al historial del asistente (otras claves, otra versión de clave, otros prefijos)', () => {
    localStorage.setItem('otra.clave', 'se queda');
    localStorage.setItem('valmont.cart', 'se queda');
    localStorage.setItem('valmont.assistant.otro', 'se queda');
    localStorage.setItem(keyOf(TAG_A), JSON.stringify([msg('de A')]));
    store.clearOtherHistories(TAG_B);
    expect(keys()).toEqual(['otra.clave', 'valmont.assistant.otro', 'valmont.cart']);
  });

  test('sin historial de otras cuentas no hace nada y no falla', () => {
    store.saveHistory(TAG_A, [msg('de A')]);
    expect(() => store.clearOtherHistories(TAG_A)).not.toThrow();
    expect(store.loadHistory(TAG_A).map((m) => m.content)).toEqual(['de A']);
  });

  test('es idempotente', () => {
    store.saveHistory(TAG_A, [msg('de A')]);
    store.saveHistory(TAG_B, [msg('de B')]);
    store.clearOtherHistories(TAG_A);
    store.clearOtherHistories(TAG_A);
    expect(keys()).toEqual([keyOf(TAG_A)]);
  });

  test('borra también la copia en memoria de las otras cuentas (sin localStorage utilizable)', () => {
    store.saveHistory(TAG_A, [msg('de A')]);
    store.saveHistory(TAG_B, [msg('de B')]);
    vi.stubGlobal('localStorage', {
      length: 0,
      key: () => null,
      clear: () => undefined,
      getItem: () => {
        throw new DOMException('bloqueado', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('bloqueado', 'SecurityError');
      },
      removeItem: () => {
        throw new DOMException('bloqueado', 'SecurityError');
      },
    });
    expect(() => store.clearOtherHistories(TAG_B)).not.toThrow();
    expect(store.loadHistory(TAG_A)).toEqual([]);
    expect(store.loadHistory(TAG_B).map((m) => m.content)).toEqual(['de B']);
  });

  test('un tag no válido no deja pasar nada: no conserva ninguna clave del asistente (no se usa de clave)', () => {
    store.saveHistory(TAG_A, [msg('de A')]);
    store.clearOtherHistories('../../x');
    expect(keys().filter((k) => k.startsWith(PREFIX))).toEqual([]);
  });
});
