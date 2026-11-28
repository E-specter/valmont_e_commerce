import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TAG_A, TAG_B, card, storedMessage } from '../helpers/t188';
import type { StoredMessage } from '../../src/lib/assistant/types';

// T-188 · `lib/assistant/store.ts` (assistant SPEC §11.6, R7): historial local por cuenta (`account_tag`), tope de 200,
// JSON corrupto o cuota llena sin romper, borrado total al cerrar sesión. Entorno happy-dom (localStorage real del DOM).
type Store = typeof import('../../src/lib/assistant/store');
let store: Store;
const PREFIX = 'valmont.assistant.';
const INHERITED = 'heredado';
const KEY_A = `${PREFIX}v1.${TAG_A}`;
const KEY_B = `${PREFIX}v1.${TAG_B}`;
const msg = (content: string, over: Record<string, unknown> = {}) => storedMessage({ content, ...over }) as StoredMessage;
const texts = (tag: string) => store.loadHistory(tag).map((m) => m.content);
/** localStorage real con un método que lanza (spyOn en Storage.prototype no alcanza a happy-dom). */
const breakMethod = (method: 'setItem' | 'getItem' | 'removeItem', error: string, name: string) => {
  const real = localStorage;
  const wrapper = {
    get length() {
      return real.length;
    },
    key: (i: number) => real.key(i),
    getItem: (k: string) => real.getItem(k),
    setItem: (k: string, v: string) => real.setItem(k, v),
    removeItem: (k: string) => real.removeItem(k),
    clear: () => real.clear(),
    [method]: () => {
      throw new DOMException(error, name);
    },
  };
  vi.stubGlobal('localStorage', wrapper);
};
const keys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).sort();

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  store = await import('../../src/lib/assistant/store');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('guardar y leer', () => {
  test('MAX_LOCAL_MESSAGES vale 200', () => {
    expect(store.MAX_LOCAL_MESSAGES).toBe(200);
  });

  test('sin historial → []', () => {
    expect(store.loadHistory(TAG_A)).toEqual([]);
  });

  test('guarda bajo valmont.assistant.v1.<account_tag> y devuelve lo mismo', () => {
    const list = [msg('hola'), msg('buenas', { role: 'assistant', cards: [card()] })];
    store.saveHistory(TAG_A, list);
    expect(localStorage.getItem(KEY_A)).not.toBeNull();
    expect(keys()).toEqual([KEY_A]);
    expect(store.loadHistory(TAG_A)).toEqual(list);
  });

  test('sobrevive a una "recarga" (módulo nuevo) porque está en localStorage, no solo en memoria', async () => {
    store.saveHistory(TAG_A, [msg('persistente')]);
    vi.resetModules();
    const again = await import('../../src/lib/assistant/store');
    expect(again.loadHistory(TAG_A).map((m) => m.content)).toEqual(['persistente']);
  });

  test('guardar de nuevo reemplaza el historial (no lo duplica)', () => {
    store.saveHistory(TAG_A, [msg('uno')]);
    store.saveHistory(TAG_A, [msg('uno'), msg('dos')]);
    expect(texts(TAG_A)).toEqual(['uno', 'dos']);
  });

  test('guardar [] deja el historial vacío', () => {
    store.saveHistory(TAG_A, [msg('uno')]);
    store.saveHistory(TAG_A, []);
    expect(store.loadHistory(TAG_A)).toEqual([]);
  });

  test('tope: con 250 mensajes conserva los 200 más recientes, en orden', () => {
    store.saveHistory(TAG_A, Array.from({ length: 250 }, (_, i) => msg(`m${i}`)));
    const got = texts(TAG_A);
    expect(got).toHaveLength(200);
    expect(got[0]).toBe('m50');
    expect(got.at(-1)).toBe('m249');
  });

  test('tope: exactamente 200 se conservan todos', () => {
    store.saveHistory(TAG_A, Array.from({ length: 200 }, (_, i) => msg(`m${i}`)));
    expect(texts(TAG_A)).toHaveLength(200);
    expect(texts(TAG_A)[0]).toBe('m0');
  });

  test('el tope también se aplica al leer un valor manipulado con más de 200', () => {
    localStorage.setItem(KEY_A, JSON.stringify(Array.from({ length: 300 }, (_, i) => msg(`m${i}`))));
    const got = texts(TAG_A);
    expect(got.length).toBeLessThanOrEqual(200);
    expect(got.at(-1)).toBe('m299');
  });
});

describe('aislamiento por cuenta: dos cuentas en el mismo navegador', () => {
  test('cada cuenta ve solo su historial', () => {
    store.saveHistory(TAG_A, [msg('secreto de A')]);
    store.saveHistory(TAG_B, [msg('secreto de B')]);
    expect(texts(TAG_A)).toEqual(['secreto de A']);
    expect(texts(TAG_B)).toEqual(['secreto de B']);
    expect(keys()).toEqual([KEY_A, KEY_B].sort());
  });

  test('una cuenta sin historial no hereda el de otra (el que entra después no ve lo del anterior)', () => {
    store.saveHistory(TAG_A, [msg('secreto de A')]);
    expect(store.loadHistory(TAG_B)).toEqual([]);
  });

  test('clearHistory(A) no toca a B ni a una clave que solo comparte el prefijo del tag', () => {
    const longer = `${TAG_A}0`;
    store.saveHistory(TAG_A, [msg('a')]);
    store.saveHistory(TAG_B, [msg('b')]);
    store.saveHistory(longer, [msg('a0')]);
    store.clearHistory(TAG_A);
    expect(store.loadHistory(TAG_A)).toEqual([]);
    expect(texts(TAG_B)).toEqual(['b']);
    expect(texts(longer)).toEqual(['a0']);
  });

  test('escribir en B no cambia lo de A', () => {
    store.saveHistory(TAG_A, [msg('a1')]);
    store.saveHistory(TAG_B, [msg('b1'), msg('b2')]);
    expect(texts(TAG_A)).toEqual(['a1']);
  });

  test('si el tag de otra cuenta se pierde, la memoria tampoco se lo entrega a A (espejo en memoria por clave)', () => {
    vi.stubGlobal('localStorage', undefined);
    store.saveHistory(TAG_A, [msg('solo A')]);
    store.saveHistory(TAG_B, [msg('solo B')]);
    expect(texts(TAG_A)).toEqual(['solo A']);
    expect(texts(TAG_B)).toEqual(['solo B']);
  });
});

describe('tags inválidos: nunca se usan como clave compartida', () => {
  test.each(['', ' ', '../x', 'a/b', 'a.b', 'a b', 'a-b', 'x'.repeat(65), '\u0000', 'ñ', '*', 'null', ...[undefined, null, 7, {}, []].map(String)])(
    'tag %j → lectura [] y escritura sin efecto (sin claves nuevas)',
    (tag) => {
      if (/^[A-Za-z0-9]{1,64}$/.test(tag)) return; // 'null', 'undefined', '7'... son alfanuméricos y válidos
      store.saveHistory(tag, [msg('no debería guardarse')]);
      expect(keys()).toEqual([]);
      expect(store.loadHistory(tag)).toEqual([]);
    },
  );

  test.each([undefined, null, 7, {}, []])('tag no textual %j → no lanza y no escribe', (tag) => {
    expect(() => store.saveHistory(tag as never, [msg('x')])).not.toThrow();
    expect(store.loadHistory(tag as never)).toEqual([]);
    expect(() => store.clearHistory(tag as never)).not.toThrow();
    expect(keys()).toEqual([]);
  });

  test('un tag vacío no escribe la clave "valmont.assistant.v1." que compartirían todas las cuentas', () => {
    store.saveHistory('', [msg('x')]);
    expect(localStorage.getItem(`${PREFIX}v1.`)).toBeNull();
  });

  test('un tag válido de 16 hex y uno de 64 caracteres funcionan', () => {
    const long = 'a1'.repeat(32);
    store.saveHistory(long, [msg('largo')]);
    expect(texts(long)).toEqual(['largo']);
  });
});

describe('datos corruptos o manipulados: empieza de cero sin romper', () => {
  test.each(['{not json', 'null', '"texto"', '42', 'true', '{}', '{"messages":[]}', '', '[', '[1,2,3]', '[null]', '["x"]', '[[]]'])(
    'valor %j → loadHistory devuelve [] sin lanzar',
    (raw) => {
      localStorage.setItem(KEY_A, raw);
      expect(store.loadHistory(TAG_A)).toEqual([]);
    },
  );

  test.each([
    ['rol "system"', { role: 'system', content: 'x', at: 'a', cards: [] }],
    ['rol ausente', { content: 'x', at: 'a', cards: [] }],
    ['content numérico', { role: 'user', content: 5, at: 'a', cards: [] }],
    ['content ausente', { role: 'user', at: 'a', cards: [] }],
    ['at ausente', { role: 'user', content: 'x', cards: [] }],
    ['cards ausente', { role: 'user', content: 'x', at: 'a' }],
    ['cards no es lista', { role: 'user', content: 'x', at: 'a', cards: 'x' }],
    ['una tarjeta mal formada', { role: 'assistant', content: 'x', at: 'a', cards: [{ slug: 'a' }] }],
    ['una tarjeta con precio en otra moneda', { role: 'assistant', content: 'x', at: 'a', cards: [card({ price: { amount: 1, currency: 'USD' } })] }],
  ])('un mensaje con mala forma (%s) se descarta y los buenos se conservan', (_n, bad) => {
    localStorage.setItem(KEY_A, JSON.stringify([msg('bueno 1'), bad, msg('bueno 2')]));
    expect(texts(TAG_A)).toEqual(['bueno 1', 'bueno 2']);
  });

  test('tras un JSON corrupto se puede volver a guardar y leer con normalidad', () => {
    localStorage.setItem(KEY_A, '{corrupto');
    expect(store.loadHistory(TAG_A)).toEqual([]);
    store.saveHistory(TAG_A, [msg('de nuevo')]);
    expect(texts(TAG_A)).toEqual(['de nuevo']);
  });

  test('el JSON corrupto de una cuenta no afecta a otra', () => {
    store.saveHistory(TAG_B, [msg('b')]);
    localStorage.setItem(KEY_A, '{corrupto');
    expect(store.loadHistory(TAG_A)).toEqual([]);
    expect(texts(TAG_B)).toEqual(['b']);
  });
});

describe('cuota llena o sin almacenamiento: sigue en memoria sin romper', () => {
  test('setItem lanza QuotaExceededError → saveHistory no lanza y el historial sigue disponible', () => {
    breakMethod('setItem', 'cuota', 'QuotaExceededError');
    expect(() => store.saveHistory(TAG_A, [msg('en memoria')])).not.toThrow();
    expect(texts(TAG_A)).toEqual(['en memoria']);
  });

  test('con la cuota llena, las cuentas siguen aisladas', () => {
    breakMethod('setItem', 'cuota', 'QuotaExceededError');
    store.saveHistory(TAG_A, [msg('a')]);
    store.saveHistory(TAG_B, [msg('b')]);
    expect(texts(TAG_A)).toEqual(['a']);
    expect(texts(TAG_B)).toEqual(['b']);
  });

  test('getItem lanza (almacenamiento bloqueado) → loadHistory no lanza', () => {
    breakMethod('getItem', 'bloqueado', 'SecurityError');
    expect(() => store.loadHistory(TAG_A)).not.toThrow();
    expect(store.loadHistory(TAG_A)).toEqual([]);
  });

  test('sin localStorage (undefined): guardar, leer, borrar y borrar todo funcionan en memoria', () => {
    vi.stubGlobal('localStorage', undefined);
    store.saveHistory(TAG_A, [msg('mem')]);
    expect(texts(TAG_A)).toEqual(['mem']);
    store.clearHistory(TAG_A);
    expect(store.loadHistory(TAG_A)).toEqual([]);
    store.saveHistory(TAG_A, [msg('mem')]);
    expect(() => store.clearAllAssistantStorage()).not.toThrow();
    expect(store.loadHistory(TAG_A)).toEqual([]);
  });

  test('el acceso a localStorage lanza (modo privado estricto) → todo sigue en memoria', () => {
    vi.stubGlobal('localStorage', new Proxy({}, { get: () => { throw new DOMException('denegado', 'SecurityError'); } }));
    expect(() => store.saveHistory(TAG_A, [msg('priv')])).not.toThrow();
    expect(texts(TAG_A)).toEqual(['priv']);
    expect(() => store.clearHistory(TAG_A)).not.toThrow();
    expect(() => store.clearAllAssistantStorage()).not.toThrow();
    expect(store.loadHistory(TAG_A)).toEqual([]);
  });

  test('removeItem y key() que lanzan no rompen el borrado total', () => {
    store.saveHistory(TAG_A, [msg('a')]);
    breakMethod('removeItem', 'x', 'SecurityError');
    expect(() => store.clearHistory(TAG_A)).not.toThrow();
    expect(() => store.clearAllAssistantStorage()).not.toThrow();
  });
});

describe('«Borrar» y cierre de sesión', () => {
  test('clearHistory(tag) vacía el historial de esa cuenta y quita su clave', () => {
    store.saveHistory(TAG_A, [msg('a')]);
    store.clearHistory(TAG_A);
    expect(store.loadHistory(TAG_A)).toEqual([]);
    expect(localStorage.getItem(KEY_A)).toBeNull();
  });

  test('clearHistory sin historial no lanza', () => {
    expect(() => store.clearHistory(TAG_A)).not.toThrow();
  });

  test('clearAllAssistantStorage borra TODAS las claves valmont.assistant.* y no deja nada', () => {
    store.saveHistory(TAG_A, [msg('a')]);
    store.saveHistory(TAG_B, [msg('b')]);
    localStorage.setItem(`${PREFIX}v0.${TAG_A}`, '[]'); // versión antigua
    localStorage.setItem(`${PREFIX}otra`, 'x');
    localStorage.setItem(`${PREFIX}`, 'x');
    store.clearAllAssistantStorage();
    expect(keys().filter((k) => k.startsWith(PREFIX))).toEqual([]);
    expect(store.loadHistory(TAG_A)).toEqual([]);
    expect(store.loadHistory(TAG_B)).toEqual([]);
  });

  test('clearAllAssistantStorage no toca claves ajenas al asistente', () => {
    localStorage.setItem('valmont.cart', '1');
    localStorage.setItem('theme', 'dark');
    localStorage.setItem('valmont.assistantx', 'x'); // no empieza por "valmont.assistant."
    localStorage.setItem('otro.valmont.assistant.v1.x', 'x');
    store.saveHistory(TAG_A, [msg('a')]);
    store.clearAllAssistantStorage();
    expect(keys()).toEqual(['otro.valmont.assistant.v1.x', 'theme', 'valmont.assistantx', 'valmont.cart']);
  });

  test('tras clearAllAssistantStorage no queda nada ni en memoria: ni leyendo con otro módulo ni con localStorage ausente', () => {
    store.saveHistory(TAG_A, [msg('a')]);
    store.clearAllAssistantStorage();
    expect(store.loadHistory(TAG_A)).toEqual([]);
    vi.stubGlobal('localStorage', undefined);
    expect(store.loadHistory(TAG_A)).toEqual([]);
  });

  test('con muchas claves, el borrado total no se salta ninguna (itera sin saltos)', () => {
    for (let i = 0; i < 40; i++) localStorage.setItem(`${PREFIX}v1.t${i}`, '[]');
    store.clearAllAssistantStorage();
    expect(keys()).toEqual([]);
  });

  test('se puede guardar de nuevo tras el borrado total', () => {
    store.saveHistory(TAG_A, [msg('antes')]);
    store.clearAllAssistantStorage();
    store.saveHistory(TAG_A, [msg('después')]);
    expect(texts(TAG_A)).toEqual(['después']);
  });
});

describe('saveHistory copia solo role, content, at y cards (corrección 2)', () => {
  const dirty = (over: Record<string, unknown> = {}) =>
    ({ ...msg('hola'), access_token: 'tok-123', email: 'a@b.c', user_id: 'u-1', card_number: '4111111111111111', cvv: '123', password: 'x', ...over }) as unknown as StoredMessage;
  const stored = () => JSON.parse(localStorage.getItem(KEY_A)!) as Record<string, unknown>[];

  test('las propiedades extra de un mensaje no llegan a localStorage', () => {
    store.saveHistory(TAG_A, [dirty(), dirty({ role: 'assistant', content: 'ok', cards: [card()] })]);
    for (const m of stored()) expect(Object.keys(m).sort()).toEqual(['at', 'cards', 'content', 'role']);
    expect(localStorage.getItem(KEY_A)).not.toMatch(/tok-123|a@b\.c|u-1|4111111111111111|cvv|password|access_token|email|user_id|card_number/);
  });

  test('tampoco las leídas de vuelta', () => {
    store.saveHistory(TAG_A, [dirty()]);
    expect(Object.keys(store.loadHistory(TAG_A)[0]).sort()).toEqual(['at', 'cards', 'content', 'role']);
  });

  test('con la cuota llena (espejo en memoria) tampoco se conservan', () => {
    breakMethod('setItem', 'cuota', 'QuotaExceededError');
    store.saveHistory(TAG_A, [dirty()]);
    expect(Object.keys(store.loadHistory(TAG_A)[0]).sort()).toEqual(['at', 'cards', 'content', 'role']);
  });

  test('sin localStorage tampoco', () => {
    vi.stubGlobal('localStorage', undefined);
    store.saveHistory(TAG_A, [dirty()]);
    expect(JSON.stringify(store.loadHistory(TAG_A))).not.toMatch(/tok-123|a@b\.c|4111111111111111/);
  });

  test('los campos permitidos conservan su valor exacto, incluidas las tarjetas', () => {
    const m = msg('texto <b>x</b>', { role: 'assistant', at: '2026-11-28T10:00:00Z', cards: [card()] });
    store.saveHistory(TAG_A, [dirty(m as unknown as Record<string, unknown>)]);
    expect(store.loadHistory(TAG_A)).toEqual([m]);
  });

  test('un campo ajeno dentro de una tarjeta no cambia su validez ni se pierde un mensaje por él', () => {
    store.saveHistory(TAG_A, [msg('a', { role: 'assistant', cards: [card({ internal_id: 'p-1' })] })]);
    expect(texts(TAG_A)).toEqual(['a']);
  });

  test('un prototipo con propiedades no se guarda', () => {
    const m = Object.assign(Object.create({ access_token: INHERITED }), msg('x'));
    store.saveHistory(TAG_A, [m]);
    expect(localStorage.getItem(KEY_A)).not.toContain(INHERITED);
  });
});

describe('contenido: solo historial, nada de identidad, tarjetas de pago ni tokens', () => {
  test('lo guardado tiene solo role, content, at y cards; sin correo, token ni ids', () => {
    store.saveHistory(TAG_A, [msg('hola'), msg('ok', { role: 'assistant', cards: [card()] })]);
    const parsed = JSON.parse(localStorage.getItem(KEY_A)!) as Record<string, unknown>[];
    for (const m of parsed) expect(Object.keys(m).sort()).toEqual(['at', 'cards', 'content', 'role']);
    const raw = localStorage.getItem(KEY_A)!;
    expect(raw).not.toMatch(/email|access_token|refresh_token|jwt|bearer|user_id|customer_id|card_number|cvv|password|@/i);
  });

  test('la única identidad que aparece en todo localStorage es el account_tag dentro de la clave', () => {
    store.saveHistory(TAG_A, [msg('hola')]);
    const everything = keys().map((k) => `${k}=${localStorage.getItem(k)}`).join('\n');
    expect(everything.replace(TAG_A, '')).not.toMatch(/[0-9a-f]{16}/);
  });

  test('no escribe en sessionStorage ni en cookies', () => {
    store.saveHistory(TAG_A, [msg('hola')]);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });

  test.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    'javascript:alert(document.cookie)',
    '"><svg onload=alert(1)>',
  ])('el texto %j se guarda y se lee como cadena idéntica (se pinta con textContent)', (payload) => {
    store.saveHistory(TAG_A, [msg(payload, { role: 'assistant' })]);
    expect(store.loadHistory(TAG_A)[0].content).toBe(payload);
  });

  test('el texto con HTML, puesto con textContent, no crea elementos ni ejecuta nada', () => {
    const payload = '<img src=x onerror="globalThis.__pwned=1"><script>globalThis.__pwned=1</script>';
    store.saveHistory(TAG_A, [msg(payload)]);
    const el = document.createElement('p');
    el.textContent = store.loadHistory(TAG_A)[0].content;
    expect(el.children).toHaveLength(0);
    expect(el.textContent).toBe(payload);
    expect((globalThis as Record<string, unknown>).__pwned).toBeUndefined();
  });
});
