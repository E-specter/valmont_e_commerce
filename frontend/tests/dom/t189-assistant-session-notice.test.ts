import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { ApiError } from '../../src/lib/api/http';
import { loginUrl } from '../../src/lib/login-url';
import { ASSISTANT_NOTICE, ASSISTANT_NOTICE_ACCEPT, ASSISTANT_NOTICE_VERSION } from '../../src/lib/assistant/notice';
import { all, arrange, calls, cleanup, click, control, controls, lastSent, mount, openWidget, press, ready, send, settle, state, stateNoNotice, submit, textbox, typeText, widgetText } from '../helpers/t189';

// T-189 · CA-ASSISTANT-35 (sin sesión) y CA-ASSISTANT-37 (aviso R10): el widget real (marcado de ChatWidget.astro) con el cliente de API simulado.
vi.mock('../../src/lib/api/assistant', async (original) => ({
  ...(await original<typeof import('../../src/lib/api/assistant')>()),
  getState: vi.fn(),
  getConversation: vi.fn(),
  sendMessage: vi.fn(),
  acceptNotice: vi.fn(),
  deleteConversation: vi.fn(),
  listTastes: vi.fn(),
}));

const NONE = 0;
const ONE = 1;
const TWO = 2;
const LOGIN_TEXT = 'Ingresa para usar el asistente';
const NOTICE_CHUNKS = ['exigimos cero retención', 'no los escribas en el chat'];
// Acepta el nombre del botón de aceptar: "Entendido" casa; "Cerrar" no.
// https://regex101.com/?regex=%5Eentendido%24&flags=i
const ACCEPT = /^entendido$/i;
// Acepta un enlace de ingreso: "/ingresar?next=%2Fa" casa; "/registro" no.
// https://regex101.com/?regex=%5E%2Fingresar%5C%3Fnext%3D&flags=
const LOGIN_HREF = /^\/ingresar\?next=/;
// Acepta el enlace al catálogo: "Ver el catálogo" casa; "Contacto" no.
// https://regex101.com/?regex=cat%C3%A1logo&flags=i
const CATALOG_LINK = /cat[aá]logo/i;
// Acepta el enlace de contacto: "Contacto" casa; "Catálogo" no.
// https://regex101.com/?regex=contacto&flags=i
const CONTACT_LINK = /contacto/i;
// Acepta la política de privacidad: "Política de privacidad" casa; "Entendido" no.
// https://regex101.com/?regex=privacidad&flags=i
const PRIVACY_LINK = /privacidad/i;
// Acepta los botones de inicio rápido: "Catálogo" y "Mis pedidos" casan; "Entendido" no.
// https://regex101.com/?regex=cat%C3%A1logo%7Cmis%20pedidos%7Cay%C3%BAdame&flags=i
const QUICK = /cat[aá]logo|mis pedidos|ay[uú]dame/i;

beforeEach(() => arrange(api));
afterEach(cleanup);

describe('CA-ASSISTANT-35 · sin sesión', () => {
  test('CA-ASSISTANT-35 · cerrado no llama a ninguna API; al abrir llama a getState una sola vez', async () => {
    await mount();
    expect(calls(api)).toMatchObject({ getState: NONE, sendMessage: NONE, getConversation: NONE });
    await openWidget();
    expect(calls(api).getState).toBe(ONE);
  });

  test('CA-ASSISTANT-35 · getState → null: «Ingresa para usar el asistente» con enlace a /ingresar?next= y ninguna otra llamada', async () => {
    arrange(api, { state: null });
    window.history.replaceState(null, '', '/relojes?categoria=demo');
    await ready();
    expect(widgetText()).toContain(LOGIN_TEXT);
    const link = all<HTMLAnchorElement>('a[href]').find((a) => (a.getAttribute('href') ?? '').startsWith('/ingresar'));
    expect(link, 'enlace de ingreso').toBeDefined();
    expect(link!.getAttribute('href')).toBe(loginUrl(new URL(window.location.href)));
    expect(link!.getAttribute('href')).toMatch(LOGIN_HREF);
    expect(calls(api)).toEqual({ getState: ONE, getConversation: NONE, sendMessage: NONE, acceptNotice: NONE, deleteConversation: NONE, listTastes: NONE });
  });

  test('CA-ASSISTANT-35 · sin sesión no se puede escribir ni enviar nada', async () => {
    arrange(api, { state: null });
    await ready();
    const box = textbox();
    expect(box === undefined || box.disabled).toBe(true);
    if (box && !box.disabled) {
      typeText('hola');
      submit();
      await settle();
    }
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('CA-ASSISTANT-35 · sesión caducada a mitad de uso (sendMessage → NoSessionError): mismo estado y sin más envíos', async () => {
    await ready();
    vi.mocked(api.sendMessage).mockRejectedValueOnce(new api.NoSessionError());
    await send('hola');
    expect(widgetText()).toContain(LOGIN_TEXT);
    expect(calls(api).sendMessage).toBe(ONE);
    expect(calls(api).acceptNotice).toBe(NONE);
  });

  test('CA-ASSISTANT-35 · el backend caído al abrir (getState falla) deja un mensaje local con enlaces al catálogo y al contacto', async () => {
    vi.mocked(api.getState).mockRejectedValue(new ApiError(0, 'network', 'sin conexión'));
    await ready();
    expect(control(CATALOG_LINK), 'enlace al catálogo').toBeDefined();
    expect(control(CONTACT_LINK), 'enlace de contacto').toBeDefined();
    expect(calls(api).sendMessage).toBe(NONE);
  });
});

describe('CA-ASSISTANT-37 · aviso antes del primer mensaje', () => {
  beforeEach(() => arrange(api, { state: stateNoNotice() }));

  test('CA-ASSISTANT-37 · sin aceptar: muestra el aviso (texto de notice.ts), «Entendido» y el enlace a /privacidad', async () => {
    await ready();
    const text = widgetText();
    NOTICE_CHUNKS.forEach((chunk) => expect(text).toContain(chunk));
    expect(ASSISTANT_NOTICE).toContain(NOTICE_CHUNKS[NONE]);
    expect(control(ACCEPT), `botón «${ASSISTANT_NOTICE_ACCEPT}»`).toBeDefined();
    expect((control(PRIVACY_LINK) as HTMLAnchorElement | undefined)?.getAttribute('href')).toBe('/privacidad');
  });

  test('CA-ASSISTANT-37 · no se envía nada sin aceptar (ni escribiendo ni con los botones)', async () => {
    await ready();
    if (textbox()) {
      typeText('hola');
      submit();
    }
    controls(QUICK).filter((b) => b.tagName === 'BUTTON').forEach(click);
    await settle();
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('CA-ASSISTANT-37 · «Entendido» llama a acceptNotice con la versión mostrada y habilita escribir', async () => {
    await ready();
    await press(ACCEPT);
    expect(api.acceptNotice).toHaveBeenCalledTimes(ONE);
    expect(api.acceptNotice).toHaveBeenCalledWith(ASSISTANT_NOTICE_VERSION);
    expect(control(ACCEPT)).toBeUndefined();
    await send('hola');
    expect(calls(api).sendMessage).toBe(ONE);
    expect(lastSent(api)).toMatchObject({ message: 'hola' });
  });

  test('CA-ASSISTANT-37 · si acceptNotice falla, el aviso sigue y no se envía; se puede reintentar', async () => {
    vi.mocked(api.acceptNotice).mockRejectedValueOnce(new ApiError(0, 'network', 'sin conexión'));
    await ready();
    await press(ACCEPT);
    expect(control(ACCEPT), 'el aviso sigue visible').toBeDefined();
    expect(calls(api).sendMessage).toBe(NONE);
    await press(ACCEPT);
    expect(calls(api).acceptNotice).toBe(TWO);
    expect(control(ACCEPT)).toBeUndefined();
  });

  test('CA-ASSISTANT-37 · con la versión aceptada no vuelve a mostrarse', async () => {
    arrange(api, { state: state() });
    await ready();
    expect(control(ACCEPT)).toBeUndefined();
    expect(widgetText()).not.toContain(NOTICE_CHUNKS[NONE]);
    expect(textbox()).toBeDefined();
  });

  test('CA-ASSISTANT-37 · con una versión nueva (aceptada ≠ vigente) vuelve a mostrarse', async () => {
    arrange(api, { state: state({ notice: { current_version: ASSISTANT_NOTICE_VERSION, accepted_version: '0', accepted_at: '2026-01-01T00:00:00Z' } }) });
    await ready();
    expect(control(ACCEPT)).toBeDefined();
  });

  test('T-205 · quien aceptó la versión 1 vuelve a ver el aviso de la versión 2 y «Entendido» envía la 2', async () => {
    arrange(api, { state: state({ notice: { current_version: '2', accepted_version: '1', accepted_at: '2026-11-28T12:00:00Z' } }) });
    await ready();
    expect(ASSISTANT_NOTICE_VERSION).toBe('2');
    expect(control(ACCEPT), 'el aviso se muestra otra vez').toBeDefined();
    expect(textbox()).toBeUndefined();
    await press(ACCEPT);
    expect(api.acceptNotice).toHaveBeenCalledWith('2');
    expect(control(ACCEPT)).toBeUndefined();
  });

  test('CA-ASSISTANT-37 · el servidor sube la versión (aceptada = antigua, vigente = nueva): se muestra el aviso y no se puede enviar', async () => {
    arrange(api, { state: state({ notice: { current_version: '3', accepted_version: ASSISTANT_NOTICE_VERSION, accepted_at: '2026-01-01T00:00:00Z' } }) });
    await ready();
    expect(control(ACCEPT), 'el aviso se muestra').toBeDefined();
    if (textbox()) {
      typeText('hola');
      submit();
      await settle();
    }
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('CA-ASSISTANT-37 · vigente distinta de la que conoce el frontend (aceptada = vigente = «3»): no avanza al chat hasta que coincidan', async () => {
    arrange(api, { state: state({ notice: { current_version: '3', accepted_version: '3', accepted_at: '2026-01-01T00:00:00Z' } }) });
    await ready();
    expect(control(ACCEPT), 'el aviso se muestra').toBeDefined();
    await press(ACCEPT);
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('CA-ASSISTANT-37 · NoticeRequiredError al enviar (el servidor exige el aviso) reabre el aviso sin reintentar en bucle', async () => {
    arrange(api, { state: state() });
    vi.mocked(api.sendMessage).mockRejectedValueOnce(new api.NoticeRequiredError());
    await ready();
    await send('hola');
    expect(control(ACCEPT), 'el aviso se reabre').toBeDefined();
    expect(calls(api).sendMessage).toBe(ONE);
  });
});
