import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FRONTEND } from '../helpers/css';

// T-200 (b) · el <script> de BaseLayout.astro: al ENVIAR un formulario con action="/salir" borra las claves `valmont.assistant.*` de
// localStorage (assistant SPEC §11.6, D-057) y no hace nada más. Astro empaqueta ese script al construir, así que aquí se toma su texto del
// archivo, se quita solo la línea `import` y se le pasa el `clearAssistantKeys` real (módulo hoja `storage-keys`); se ejecuta sobre happy-dom (document real).
// La prueba de punta a punta con la sesión real está en e2e/t200-logout-assistant.spec.ts.
const LAYOUT = readFileSync(join(FRONTEND, 'src', 'layouts', 'BaseLayout.astro'), 'utf8');
// El cuerpo del <script> sin atributos: "<script>\n…\n</script>" casa; "<script is:inline>" no (ese no se empaqueta).
// Probar: https://regex101.com/?flavor=javascript&regex=%3Cscript%3E(%5B%5Cs%5CS%5D*%3F)%3C%5C%2Fscript%3E&flags=
const SCRIPT = /<script>([\s\S]*?)<\/script>/;
// La línea del import: "import { x } from '../y';" casa; cualquier otra línea no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Eimport%20.*%3B%5Cs*%24&flags=gm
const IMPORT_LINE = /^\s*import .*;\s*$/gm;
// Los tipos de evento que el script registra: addEventListener('submit', … casa → «submit».
// Probar: https://regex101.com/?flavor=javascript&regex=addEventListener%5C(%5Cs*%27(%5Ba-z%5D%2B)%27&flags=g
const LISTENER = /addEventListener\(\s*'([a-z]+)'/g;
// Red o almacenes que el script no debe tocar: "fetch(url)" y "document.cookie" casan; "localStorage" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cbfetch%5C(%7CXMLHttpRequest%7CsendBeacon%7CsessionStorage%7Cdocument%5C.cookie&flags=
const FORBIDDEN_APIS = /\bfetch\(|XMLHttpRequest|sendBeacon|sessionStorage|document\.cookie/;
// El import esperado, desde cualquier módulo de lib/assistant: "import { clearAssistantKeys } from '../lib/assistant/storage-keys'" casa; "import { x } from '../lib/assistant/store'" no (arrastraría el cliente del API).
// Probar: https://regex101.com/?flavor=javascript&regex=import%20%5C%7B%20clearAssistantKeys%20%5C%7D%20from%20%27..%5C%2Flib%5C%2Fassistant%5C%2Fstorage-keys%27&flags=
const IMPORT_EXPECTED = /import \{ clearAssistantKeys \} from '\.\.\/lib\/assistant\/storage-keys'/;
// Una sentencia import o un import() dinámico: "import x from 'y'" y "await import('y')" casan; "// sin imports" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5E%5Cs*import%5Cb%7C%5Cbimport%5Cs*%5C(&flags=m
const HAS_IMPORT = /^\s*import|import\s*\(/m;
const NONE = 0;
const ONE = 1;
const PREFIX = 'valmont.assistant.';
const OWN = `${PREFIX}v1.cuenta0a`;
const OTHER_ACCOUNT = `${PREFIX}v1.cuenta0b`;
const FOREIGN = 'otra.app.preferencia';
const LOOKALIKE = 'valmont.assistantx.v1.zz'; // no es de la familia: le falta el punto tras «assistant»
const KEPT = [FOREIGN, LOOKALIKE].sort();

type KeysModule = typeof import('../../src/lib/assistant/storage-keys');
let keysModule: KeysModule;
let calls: number;
let ac: AbortController;

/** Instala el listener del layout sobre el `document` de la prueba (con `signal` para quitarlo después). */
function mount(): AbortController {
  const body = SCRIPT.exec(LAYOUT)?.[ONE];
  if (!body) throw new Error('BaseLayout.astro ya no tiene un <script> empaquetado');
  expect(body.match(IMPORT_LINE) ?? [], 'el script solo importa un módulo').toHaveLength(ONE);
  expect(body).toMatch(IMPORT_EXPECTED);
  const controller = new AbortController();
  const counted = (): void => {
    calls += ONE;
    keysModule.clearAssistantKeys();
  };
  const realAdd = document.addEventListener.bind(document);
  const add = vi.spyOn(document, 'addEventListener');
  add.mockImplementation(((type: string, listener: EventListenerOrEventListenerObject, opts?: AddEventListenerOptions | boolean) =>
    realAdd(type, listener, { ...(typeof opts === 'object' ? opts : { capture: !!opts }), signal: controller.signal })) as typeof document.addEventListener);
  new Function('clearAssistantKeys', body.replace(IMPORT_LINE, ''))(counted);
  add.mockRestore();
  return controller;
}

const seed = (): void => {
  [OWN, OTHER_ACCOUNT, FOREIGN, LOOKALIKE].forEach((k) => localStorage.setItem(k, '[]'));
};
const keys = (): string[] => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').sort();
const form = (attrs: Record<string, string>): HTMLFormElement => {
  const f = document.createElement('form');
  Object.entries(attrs).forEach(([k, v]) => f.setAttribute(k, v));
  const b = document.createElement('button');
  b.type = 'submit';
  f.append(b);
  document.body.append(f);
  return f;
};
/** Envía el formulario como lo haría el navegador (evento `submit` que sube hasta `document`); sin navegar. */
const submit = (f: HTMLFormElement): void => {
  f.addEventListener('submit', (e) => e.preventDefault());
  f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
};

beforeEach(async () => {
  localStorage.clear();
  document.body.innerHTML = '';
  calls = NONE;
  vi.resetModules();
  keysModule = await import('../../src/lib/assistant/storage-keys');
  ac = mount();
});
afterEach(() => {
  ac.abort();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('enviar el formulario de cierre de sesión', () => {
  test('action="/salir" (method post): borra todas las claves valmont.assistant.* de cualquier cuenta y conserva las ajenas', () => {
    seed();
    submit(form({ method: 'post', action: '/salir' }));
    expect(keys()).toEqual(KEPT);
    expect(calls).toBe(ONE);
  });

  test('con el almacenamiento vacío no falla', () => {
    submit(form({ method: 'post', action: '/salir' }));
    expect(keys()).toEqual([]);
  });

  test('un formulario anidado en un menú (como el de administración) también lo dispara: el evento sube hasta document', () => {
    seed();
    const wrap = document.createElement('div');
    wrap.setAttribute('popover', '');
    document.body.append(wrap);
    const f = form({ method: 'post', action: '/salir' });
    wrap.append(f);
    submit(f);
    expect(keys()).toEqual(KEPT);
  });

  test('si localStorage lanza, el envío sigue su curso (no se rompe el cierre de sesión)', () => {
    seed();
    vi.stubGlobal('localStorage', {
      get length(): number {
        throw new DOMException('bloqueado', 'SecurityError');
      },
      key: () => null,
      removeItem: () => undefined,
    });
    expect(() => submit(form({ method: 'post', action: '/salir' }))).not.toThrow();
  });
});

describe('ninguna otra cosa borra el historial', () => {
  test.each([
    ['otra acción (/cuenta)', { method: 'post', action: '/cuenta' }],
    ['/salir con consulta', { method: 'post', action: '/salir?x=1' }],
    ['/salir/ con barra final', { method: 'post', action: '/salir/' }],
    ['un prefijo parecido (/salirse)', { method: 'post', action: '/salirse' }],
    ['URL absoluta ajena', { method: 'post', action: 'https://evil.test/salir' }],
    ['sin action', { method: 'post' }],
    ['action vacío', { method: 'post', action: '' }],
    ['/checkout', { method: 'post', action: '/checkout' }],
    ['una búsqueda GET', { method: 'get', action: '/relojes' }],
    ['/ingresar', { method: 'post', action: '/ingresar' }],
  ] as [string, Record<string, string>][])('enviar un formulario con %s conserva todo', (_n, attrs) => {
    seed();
    const before = keys();
    submit(form(attrs));
    expect(keys()).toEqual(before);
    expect(calls).toBe(NONE);
  });

  test('montar el script (cargar el layout) no borra nada', () => {
    seed();
    const before = keys();
    ac.abort();
    ac = mount();
    expect(keys()).toEqual(before);
    expect(calls).toBe(NONE);
  });

  test('un clic en un enlace a /salir o en el botón, sin que se envíe el formulario, no borra nada (solo el envío)', () => {
    seed();
    const before = keys();
    const a = document.createElement('a');
    a.href = '/salir';
    document.body.append(a);
    a.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    const f = form({ method: 'post', action: '/salir' });
    f.querySelector('button')?.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    expect(keys()).toEqual(before);
    expect(calls).toBe(NONE);
  });

  test.each(['pagehide', 'beforeunload', 'visibilitychange', 'popstate', 'hashchange'])('el evento «%s» (navegación) no borra nada', (name) => {
    seed();
    const before = keys();
    window.dispatchEvent(new Event(name));
    document.dispatchEvent(new Event(name));
    expect(keys()).toEqual(before);
    expect(calls).toBe(NONE);
  });
});

describe('forma del script', () => {
  test('el módulo hoja storage-keys no importa nada (no arrastra el cliente del API a cada página)', () => {
    const src = readFileSync(join(FRONTEND, 'src', 'lib', 'assistant', 'storage-keys.ts'), 'utf8');
    expect(src).not.toMatch(HAS_IMPORT);
  });

  test('solo escucha `submit`, y no usa red ni otros almacenes (sin identidad ni envío de datos)', () => {
    const body = SCRIPT.exec(LAYOUT)?.[ONE] ?? '';
    expect([...body.matchAll(LISTENER)].map((m) => m[ONE])).toEqual(['submit']);
    expect(body).not.toMatch(FORBIDDEN_APIS);
  });
});
