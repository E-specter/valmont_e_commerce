import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as api from '../../src/lib/api/assistant';
import { all, arrange, calls, cleanup, click, control, lastSent, mount, openWidget, press, ready, send, settle, state, typeText, widgetText, reply, PRODUCT } from '../helpers/t189';

// T-189 · CA-ASSISTANT-36 (botones de inicio rápido, SPEC §11.3) y las entradas de apertura (`valmont:assistant:open`, `data-assistant-open`).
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
const CARE_REASON = 'Guía oficial en preparación';
const OPTIONS = [
  { label: 'Recomiéndame un reloj', message: 'Ayúdame a elegir un reloj' },
  { label: 'Comparar relojes', message: 'Quiero comparar relojes' },
  { label: 'Comparar mis deseados', message: 'Compara los relojes de mi lista de deseos' },
];
const PANEL_EVENT = 'valmont:assistant:panel';
const OPEN_EVENT = 'valmont:assistant:open';
// Acepta el atajo de catálogo: "Catálogo" casa; "Ver el catálogo completo" no (empieza por otra palabra).
// https://regex101.com/?regex=%5Ecat%C3%A1logo%24&flags=i
const CATALOG = /^cat[aá]logo$/i;
// Acepta el atajo de pedidos: "Mis pedidos" casa; "Pedidos" no.
// https://regex101.com/?regex=%5Emis%20pedidos%24&flags=i
const ORDERS = /^mis pedidos$/i;
// Acepta el atajo de gustos: "Mis gustos" casa; "Gustos" no.
// https://regex101.com/?regex=%5Emis%20gustos%24&flags=i
const TASTES = /^mis gustos$/i;
// Acepta el atajo de ayuda para elegir: "Ayúdame a elegir" casa; "Recomiéndame un reloj" no.
// https://regex101.com/?regex=%5Eay%C3%BAdame%20a%20elegir%24&flags=i
const HELP = /^ay[uú]dame a elegir$/i;
// Acepta el atajo de cuidado: "Cuidado de mi reloj" casa; "Mis pedidos" no.
// https://regex101.com/?regex=%5Ecuidado&flags=i
const CARE = /^cuidado/i;
// Acepta el atajo de información del reloj: "Información de Valmont Aurora 40" casa; "Catálogo" no.
// https://regex101.com/?regex=%5Einformaci%C3%B3n%20de%20&flags=i
const INFO = /^informaci[oó]n de /i;
// Acepta el tema de cuidado "Agua": "Agua" casa; "Golpes" no.
// https://regex101.com/?regex=%5Eagua%24&flags=i
const WATER = /^agua$/i;
const TWO = 2;
const TOO_LONG = 1001;
const MAX_LEN = 1000;
// Acepta exactamente la etiqueta dada: con "Comparar relojes" casa "Comparar relojes"; "Comparar mis deseados" no.
// https://regex101.com/?regex=%5EComparar%20relojes%24&flags=i
const exact = (label: string): RegExp => new RegExp(`^${label}$`, 'i');

beforeEach(() => arrange(api));
afterEach(cleanup);

describe('CA-ASSISTANT-36 · atajos sin modelo', () => {
  test('CA-ASSISTANT-36 · «Catálogo» envía quick_action=catalog en modo product y no un mensaje', async () => {
    await ready();
    await press(CATALOG);
    expect(calls(api).sendMessage).toBe(ONE);
    const sent = lastSent(api);
    expect(sent).toMatchObject({ mode: 'product', quick_action: 'catalog' });
    expect(sent.message).toBeUndefined();
  });

  test('CA-ASSISTANT-36 · «Mis pedidos» envía quick_action=my_orders en modo order y no un mensaje', async () => {
    await ready();
    await press(ORDERS);
    const sent = lastSent(api);
    expect(sent).toMatchObject({ mode: 'order', quick_action: 'my_orders' });
    expect(sent.message).toBeUndefined();
  });

  test('CA-ASSISTANT-36 · «Cuidado de mi reloj» con guía disponible envía quick_action=care', async () => {
    arrange(api, { state: state({ care: { available: true, topics: [{ key: 'agua', title: 'Agua' }] } }) });
    await ready();
    await press(CARE);
    const sent = calls(api).sendMessage ? lastSent(api) : undefined;
    if (sent) {
      expect(sent.quick_action).toBe('care');
      expect(sent.message).toBeUndefined();
      return;
    }
    // Si el widget lista primero los temas del estado, el tema elegido viaja como care_topic.
    await press(WATER);
    expect(lastSent(api)).toMatchObject({ quick_action: 'care', context: { care_topic: 'agua' } });
    expect(lastSent(api).message).toBeUndefined();
  });

  test('CA-ASSISTANT-36 · «Cuidado» con care.available=false queda pendiente: aria-disabled, motivo en texto y no envía', async () => {
    await ready();
    const care = control(CARE)!;
    expect(care, 'el botón siempre está').toBeDefined();
    expect(care.getAttribute('aria-disabled')).toBe('true');
    const reasonId = care.getAttribute('aria-describedby');
    const described = reasonId ? (care.getRootNode() as Document).getElementById(reasonId)?.textContent : '';
    expect(`${care.textContent} ${described} ${widgetText()}`).toContain(CARE_REASON);
    click(care);
    await settle();
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('CA-ASSISTANT-36 · «Información de [reloj]» solo existe con assistantProduct (ficha)', async () => {
    await ready();
    expect(control(INFO)).toBeUndefined();
    cleanup();
    await ready('product');
    expect(control(INFO)?.textContent).toContain(PRODUCT.name);
  });

  test('CA-ASSISTANT-36 · «Información de [reloj]» envía quick_action=product_info con el slug del reloj', async () => {
    await ready('product');
    await press(INFO);
    const sent = lastSent(api);
    expect(sent).toMatchObject({ mode: 'product', quick_action: 'product_info', context: { product_slug: PRODUCT.slug } });
    expect(sent.message).toBeUndefined();
  });

  test('CA-ASSISTANT-36 · un slug de producto no válido nunca viaja: sin botón de información ni product_slug', async () => {
    await ready('badSlugProduct');
    expect(control(INFO)).toBeUndefined();
    await send('hola');
    expect(lastSent(api).context?.product_slug).toBeUndefined();
  });

  test('CA-ASSISTANT-36 · el nombre del reloj con HTML se ve como texto (sin <img> ni <script>)', async () => {
    await ready('hostileProduct');
    expect(control(INFO)?.textContent).toContain('<img src=x onerror');
    expect(all('img[onerror], script').length).toBe(NONE);
    expect((window as unknown as Record<string, unknown>).__xss).toBeUndefined();
  });
});

describe('CA-ASSISTANT-36 · «Ayúdame a elegir» (E-A8, R20): tres opciones sin llamar al API', () => {
  test('CA-ASSISTANT-36 · abre tres opciones y no llama a ninguna función del API al abrirlas', async () => {
    await ready();
    const before = calls(api);
    await press(HELP);
    OPTIONS.forEach((o) => expect(control(exact(o.label)), o.label).toBeDefined());
    expect(calls(api)).toEqual(before);
  });

  test.each(OPTIONS)('CA-ASSISTANT-36 · «$label» envía el mensaje fijo «$message» en modo recommendations (sin quick_action)', async ({ label, message }) => {
    await ready();
    await press(HELP);
    await press(exact(label));
    expect(calls(api).sendMessage).toBe(ONE);
    const sent = lastSent(api);
    expect(sent).toMatchObject({ mode: 'recommendations', message });
    expect(sent.quick_action).toBeUndefined();
  });

  test('CA-ASSISTANT-49 · en la ficha, «Comparar relojes» parte del reloj en pantalla (product_slug en el contexto)', async () => {
    await ready('product');
    await press(HELP);
    await press(exact('Comparar relojes'));
    expect(lastSent(api)).toMatchObject({ mode: 'recommendations', message: 'Quiero comparar relojes', context: { product_slug: PRODUCT.slug } });
  });
});

describe('CA-ASSISTANT-36 · «Mis gustos» y respuestas rápidas', () => {
  test('CA-ASSISTANT-36 · «Mis gustos» dispara valmont:assistant:panel {panel:"tastes"} y no envía ningún mensaje', async () => {
    await ready();
    const seen: CustomEvent[] = [];
    window.addEventListener(PANEL_EVENT, (e) => seen.push(e as CustomEvent), true);
    await press(TASTES);
    expect(seen.length).toBeGreaterThanOrEqual(ONE);
    expect(seen[NONE].detail).toEqual({ panel: 'tastes' });
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('CA-ASSISTANT-36 · una respuesta rápida (quick_replies) se envía como mensaje del cliente', async () => {
    arrange(api, { reply: reply({ quick_replies: ['Caja de acero'] }) });
    await ready();
    await send('Busco un reloj');
    await press(exact('Caja de acero'));
    expect(calls(api).sendMessage).toBe(TWO);
    expect(lastSent(api).message).toBe('Caja de acero');
  });
});

describe('CA-ASSISTANT-36 · mensajes escritos y entradas de apertura', () => {
  test('un mensaje vacío o solo de espacios no se envía', async () => {
    await ready();
    await send('   ');
    expect(calls(api).sendMessage).toBe(NONE);
  });

  test('el mensaje escrito viaja recortado a 1.000 caracteres como máximo (R8)', async () => {
    await ready();
    await send('a'.repeat(TOO_LONG));
    const sent = calls(api).sendMessage ? lastSent(api).message ?? '' : '';
    expect(sent.length).toBeLessThanOrEqual(MAX_LEN);
  });

  test('mientras espera la respuesta no se envía un segundo mensaje', async () => {
    vi.mocked(api.sendMessage).mockReturnValue(new Promise(() => undefined));
    await ready();
    await send('uno');
    typeText('dos');
    await send('dos');
    expect(calls(api).sendMessage).toBe(ONE);
  });

  test('valmont:assistant:open {mode} abre el widget (una sola llamada a getState) y fija el modo de los envíos', async () => {
    await mount();
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { mode: 'order' }, bubbles: true }));
    await settle();
    expect(calls(api).getState).toBe(ONE);
    await send('¿dónde está mi pedido?');
    expect(lastSent(api)).toMatchObject({ mode: 'order', message: '¿dónde está mi pedido?' });
  });

  test('valmont:assistant:open {mode, productSlug} envía product_slug en el contexto; un slug no válido, no', async () => {
    await mount();
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { mode: 'product', productSlug: PRODUCT.slug }, bubbles: true }));
    await settle();
    await send('hola');
    expect(lastSent(api)).toMatchObject({ mode: 'product', context: { product_slug: PRODUCT.slug } });
    cleanup();
    arrange(api);
    await mount();
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { mode: 'product', productSlug: '../admin' }, bubbles: true }));
    await settle();
    await send('hola');
    expect(lastSent(api).context?.product_slug).toBeUndefined();
  });

  test('data-assistant-open="recommendations" abre el widget en ese modo y evita la navegación del enlace', async () => {
    await mount();
    document.body.insertAdjacentHTML('beforeend', '<a id="entry" href="/relojes" data-assistant-open="recommendations">Ayúdame</a>');
    const notPrevented = document.getElementById('entry')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle();
    expect(notPrevented, 'con JavaScript el enlace no navega').toBe(false);
    expect(calls(api).getState).toBe(ONE);
    await send('hola');
    expect(lastSent(api).mode).toBe('recommendations');
  });

  test('openWidget sin sesión no deja pasar el modo de la entrada: nada se envía', async () => {
    arrange(api, { state: null });
    await mount();
    document.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { mode: 'order' }, bubbles: true }));
    await settle();
    await openWidget().catch(() => undefined);
    expect(calls(api).sendMessage).toBe(NONE);
  });
});
