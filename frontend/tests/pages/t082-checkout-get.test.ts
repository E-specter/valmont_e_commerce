import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CheckoutPage from '../../src/pages/checkout/index.astro';
import { MSG_CARD_REQUIRED, MSG_UNAVAILABLE } from '../../src/lib/purchase/messages';
import { inSequence } from '../helpers/t129';
import { cacheIsNoStore, leaks, locationOf, mainText as mainOf } from '../helpers/t060';
import {
  BEARER, CVC_VALUE, LONG_DIGITS, NAME_B, NAME_C, ORDER_ID, PAN_DIGITS, SERVER_TOTAL, SUBTOTAL_A, SUBTOTAL_B, ST, UUID_SHAPE, checkoutCart,
  countMoney, emptyCheckoutCart, errorResponse, installCheckoutBackend, json, money, productId, profileBody, renderStore, soles, supabaseMock, cartItem, isCartGet,
  flat, withoutIds, type Init, type Rendered, type SupabaseMock,
} from '../helpers/t082';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-082 · GET /checkout con la Container API y un backend de cart e identity simulado (STATUS ui §11, T-082). El middleware no corre aquí: la sesión sin
// iniciar se cubre por la red de seguridad de `requireSession` y, de punta a punta, en el E2E. El backend decide; la página solo pinta (RN-09, CP-6).
const NONE = 0;
const ONE = 1;
const TWO = 2;
const WEIRD_LINE = 111_100;
const WEIRD_TOTAL = 987_654;
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const LOGIN_NEXT = '/ingresar?next=%2Fcheckout';
const CHECKOUT_NAMES = ['_action', 'delivery_method', 'recipient_name', 'phone', 'department', 'province', 'district', 'address_line', 'reference', 'order_key', 'pay_key', 'card_last4'];
const SERVER_ERRORS = [ST.SERVER, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const PLACEHOLDER = '1234 5678 9012 3456';

let sb: SupabaseMock;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  sb = supabaseMock();
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  // RT-C10: ni el render ni nada de la página escribe en la consola (hay datos personales en juego).
  consoleSpies.forEach((s) => expect(s.mock.calls, 'console').toEqual([]));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const get = (init: Init = {}): Promise<Rendered> => renderStore(CheckoutPage, '/checkout', sb, init);
const mainText = (doc: Document): string => mainOf(doc);
const form = (doc: Document): Element | null => doc.querySelector('form[data-card-form]');
const hidden = (doc: Document, name: string): string => doc.querySelector(`input[type="hidden"][name="${name}"]`)?.getAttribute('value') ?? '';
const submit = (doc: Document): Element | null => form(doc)?.querySelector('button[type="submit"]') ?? null;
const input = (doc: Document, name: string): Element | null => doc.querySelector(`input[name="${name}"]`);
const linksOf = (doc: Document): { href: string; label: string }[] =>
  [...doc.querySelectorAll('main a[href]')].map((a) => ({ href: a.getAttribute('href') ?? '', label: flat(a.textContent ?? '') }));
const nonReadCalls = (be: ReturnType<typeof installCheckoutBackend>): number => be.nonReads().length;

describe('GET · carrito listo para pagar', () => {
  test('200: un solo h1 «Entrega y pago», paso 2 del Stepper, noindex y no-store', async () => {
    installCheckoutBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(mainText(doc)).toContain('Entrega y pago');
    expect(doc.querySelector('h1')?.textContent?.trim()).toBe('Entrega y pago');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(cacheIsNoStore(res)).toBe(true);
    const step = doc.querySelector('nav[aria-label="Progreso de la compra"] [aria-current="step"]');
    expect(step?.textContent).toContain('Entrega y pago');
  });

  test('un solo formulario POST con data-card-form, data-busy-on-submit y novalidate, hacia /checkout', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    expect(doc.querySelectorAll('form[method="post"], form[method="POST"]').length).toBeGreaterThanOrEqual(ONE);
    const f = form(doc)!;
    expect(f.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(['', '/checkout', null]).toContain(f.getAttribute('action'));
    expect(f.hasAttribute('data-busy-on-submit')).toBe(true);
    expect(f.hasAttribute('novalidate')).toBe(true);
  });

  test('los únicos `name` del formulario son los 12 de la lista cerrada; la tarjeta no tiene `name` ni `form` (RT-C11)', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    const names = [...form(doc)!.querySelectorAll('[name]')].map((e) => e.getAttribute('name') ?? '');
    expect([...new Set(names)].sort()).toEqual([...CHECKOUT_NAMES].sort());
    const cards = form(doc)!.querySelectorAll('input[data-card]');
    expect(cards).toHaveLength(ONE + TWO);
    cards.forEach((c) => expect(c.hasAttribute('name') || c.hasAttribute('form')).toBe(false));
    // nada con name fuera del formulario que pudiera asociarse por `form="…"`
    expect(doc.querySelectorAll('[form]')).toHaveLength(NONE);
  });

  test('ocultos: _action=confirm, order_key y pay_key UUID distintos, card_last4 vacío', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    expect(hidden(doc, '_action')).toBe('confirm');
    expect(hidden(doc, 'order_key')).toMatch(UUID_SHAPE);
    expect(hidden(doc, 'pay_key')).toMatch(UUID_SHAPE);
    expect(hidden(doc, 'order_key')).not.toBe(hidden(doc, 'pay_key'));
    expect(hidden(doc, 'card_last4')).toBe('');
  });

  test('cada visita genera claves nuevas (nunca las de otra visita)', async () => {
    installCheckoutBackend();
    const a = (await get()).doc;
    const b = (await get()).doc;
    expect(hidden(a, 'order_key')).not.toBe(hidden(b, 'order_key'));
    expect(hidden(a, 'pay_key')).not.toBe(hidden(b, 'pay_key'));
  });

  test('entrega: envío marcado por defecto, aviso del recojo y bloque de dirección visible y habilitado', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    expect(input(doc, 'delivery_method')).not.toBeNull();
    expect(doc.querySelector('input[name="delivery_method"][value="shipping"]')?.hasAttribute('checked')).toBe(true);
    expect(doc.querySelector('input[name="delivery_method"][value="pickup"]')?.hasAttribute('checked')).toBe(false);
    expect(mainText(doc)).toContain('Verás la dirección de la boutique al confirmar');
    const fs = doc.querySelector('fieldset[data-address-fields]')!;
    expect(fs.hasAttribute('hidden') || fs.hasAttribute('disabled')).toBe(false);
  });

  test('pago (T-098): tres campos de tarjeta, aviso para activar JavaScript y aviso de demostración', async () => {
    installCheckoutBackend();
    const { doc, html } = await get();
    expect(doc.querySelectorAll('input[data-card]')).toHaveLength(ONE + TWO);
    expect(html).toContain(MSG_CARD_REQUIRED);
    expect(mainText(doc)).toContain('Pago de demostración');
  });

  test('botón «Confirmar pedido» (submit, habilitado) y enlace «Volver al carrito» a /carrito', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    const btn = submit(doc)!;
    expect(btn.textContent?.trim()).toBe('Confirmar pedido');
    expect(btn.hasAttribute('disabled')).toBe(false);
    expect(linksOf(doc)).toContainEqual({ href: '/carrito', label: 'Volver al carrito' });
  });

  test('resumen: Subtotal y Total son el total del servidor; «Envío» «Gratuito»; «IGV» «Incluido»', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    const t = mainText(doc);
    expect(countMoney(t, SERVER_TOTAL)).toBe(TWO);
    ['Subtotal', 'Envío', 'Gratuito', 'IGV', 'Incluido', 'Total'].forEach((w) => expect(t, w).toContain(w));
  });

  test('ningún importe se calcula: totales y subtotales de línea salen del servidor aunque no cuadren', async () => {
    installCheckoutBackend({
      cart: checkoutCart({
        total: money(WEIRD_TOTAL),
        items: [
          cartItem({ product_id: productId, name: 'Aurelia', quantity: TWO, unit_price: money(ONE), subtotal: money(WEIRD_LINE) }),
        ],
        selected_count: ONE,
      }),
    });
    const t = mainText((await get()).doc);
    expect(countMoney(t, WEIRD_TOTAL)).toBe(TWO);
    expect(countMoney(t, WEIRD_LINE)).toBe(ONE);
    expect(t).not.toContain(soles(SUBTOTAL_A));
    expect(t).not.toContain(soles(TWO)); // 2 × unit_price
  });

  test('solo las líneas seleccionadas, con nombre, cantidad y subtotal del servidor; nada del SKU ni de las no seleccionadas', async () => {
    installCheckoutBackend();
    const { doc } = await get();
    const t = mainText(doc);
    expect(t).toContain('Aurelia');
    expect(t).toContain(NAME_B);
    expect(t).not.toContain(NAME_C);
    expect(t).toContain(soles(SUBTOTAL_A));
    expect(t).toContain(soles(SUBTOTAL_B));
    expect(t).not.toContain('VAL-0001');
    expect(t).toContain('Cantidad: 2');
  });

  test('imagen de línea con alt del servidor y sin imagen un rol accesible (no una imagen rota)', async () => {
    installCheckoutBackend({ cart: checkoutCart({ items: [cartItem({ product_id: productId, name: 'Aurelia', image: null })], selected_count: ONE }) });
    const { doc } = await get();
    expect(doc.querySelector('main img[src=""]')).toBeNull();
    expect(doc.querySelector('[role="img"][aria-label*="Aurelia"]')).not.toBeNull();
  });

  test('nombres hostiles del carrito y del perfil salen como texto/valor, nunca como marcado', async () => {
    installCheckoutBackend({
      cart: checkoutCart({ items: [cartItem({ product_id: productId, name: HOSTILE })], selected_count: ONE }),
      profile: profileBody({ full_name: HOSTILE, phone: HOSTILE }),
    });
    const { doc } = await get();
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(mainText(doc)).toContain(HOSTILE);
    expect(input(doc, 'recipient_name')?.getAttribute('value')).toBe(HOSTILE);
  });

  test('solo llama a GET /cart y GET /identity/me, con el Bearer de la sesión; nunca escribe', async () => {
    const be = installCheckoutBackend();
    await get();
    // La página lee el carrito y el perfil; la cabecera (T-154) añade sus lecturas de `/cart` y `/wishlist`: solo lecturas, la lista una vez.
    const seen = be.seen();
    expect(seen.filter((c) => c !== 'GET /cart' && c !== 'GET /wishlist').sort()).toEqual(['GET /identity/me']);
    expect(seen.filter((c) => c === 'GET /cart').length).toBeGreaterThanOrEqual(1);
    expect(seen.filter((c) => c === 'GET /cart').length).toBeLessThanOrEqual(2);
    expect(seen.filter((c) => c === 'GET /wishlist').length).toBeLessThanOrEqual(1);
    expect(be.calls.every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    expect(nonReadCalls(be)).toBe(NONE);
  });

  test('la consulta no se usa ni se refleja (ni ids, ni tarjeta, ni user_id)', async () => {
    const be = installCheckoutBackend();
    const { html } = await get({ query: `?user_id=${ORDER_ID}&customer_id=${ORDER_ID}&order_id=${ORDER_ID}&card_number=${PAN_DIGITS}&cvv=${CVC_VALUE}&delivery_method=pickup&recipient_name=${HOSTILE}` });
    expect(be.calls.map((c) => `${c.path}?${c.query.toString()}`).join(' ')).not.toContain(ORDER_ID);
    [PAN_DIGITS, CVC_VALUE, 'pwn'].forEach((v) => expect(html, v).not.toContain(v));
    expect(html).not.toContain(HOSTILE);
  });

  test('el HTML no trae ningún número de tarjeta (13 o más dígitos), ni datos personales de la fecha de nacimiento', async () => {
    installCheckoutBackend();
    const { html } = await get();
    expect(withoutIds(html).replaceAll(PLACEHOLDER, '').match(LONG_DIGITS)?.[NONE] ?? 'ok').toBe('ok');
    expect(html).not.toContain('1990-05-17');
    expect(leaks(html)).toEqual([]);
  });
});

describe('GET · datos del perfil', () => {
  test('nombre y teléfono del perfil son los valores iniciales del formulario', async () => {
    installCheckoutBackend({ profile: profileBody({ full_name: 'Ana Díaz', phone: '+51 987 654 321' }) });
    const { doc } = await get();
    expect(input(doc, 'recipient_name')?.getAttribute('value')).toBe('Ana Díaz');
    expect(input(doc, 'phone')?.getAttribute('value')).toBe('+51 987 654 321');
  });

  test('perfil sin nombre ni teléfono: campos vacíos sin «null» ni «undefined»', async () => {
    installCheckoutBackend({ profile: profileBody({ full_name: null, phone: null }) });
    const { doc, html } = await get();
    expect(input(doc, 'recipient_name')?.getAttribute('value') ?? '').toBe('');
    expect(input(doc, 'phone')?.getAttribute('value') ?? '').toBe('');
    expect(mainText(doc)).not.toContain('null');
    expect(html).not.toContain('undefined');
  });

  test('sin fecha de nacimiento: aviso con enlaces a /cuenta y al carrito, y el botón deshabilitado', async () => {
    installCheckoutBackend({ profile: profileBody({ birth_date: null }) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(mainText(doc)).toContain('Necesitamos tu fecha de nacimiento para completar la compra');
    const links = linksOf(doc);
    expect(links.some((l) => l.href === '/cuenta')).toBe(true);
    expect(links).toContainEqual({ href: '/carrito', label: 'Volver al carrito' });
    const btn = submit(doc)!;
    expect(btn.hasAttribute('disabled') || btn.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  test('con fecha de nacimiento no hay aviso y el botón está habilitado', async () => {
    installCheckoutBackend({ profile: profileBody({ birth_date: '1990-05-17' }) });
    const { doc } = await get();
    expect(mainText(doc)).not.toContain('Necesitamos tu fecha de nacimiento');
    expect(submit(doc)!.hasAttribute('disabled')).toBe(false);
  });

  test.each([[ST.SERVER], [ST.UNAVAILABLE], [ST.NOT_FOUND]])('si el perfil falla (%i) se continúa: 200, formulario, botón habilitado y sin aviso', async (status) => {
    installCheckoutBackend({ override: (c) => (c.path === '/identity/me' ? errorResponse(status, 'x') : undefined) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(form(doc)).not.toBeNull();
    expect(submit(doc)!.hasAttribute('disabled')).toBe(false);
    expect(mainText(doc)).not.toContain('Necesitamos tu fecha de nacimiento');
  });

  test('si el perfil falla por la red o con una forma inválida, se continúa igual', async () => {
    await inSequence(
      [() => { throw new TypeError('fetch failed'); }, () => json({ nope: true }), () => json('texto')],
      async (reply) => {
        installCheckoutBackend({ override: (c) => (c.path === '/identity/me' ? (reply() as Response) : undefined) });
        const { res, doc } = await get();
        expect(res.status).toBe(ST.OK);
        expect(form(doc)).not.toBeNull();
        vi.unstubAllGlobals();
      },
    );
  });
});

describe('GET · sin nada que pagar o con el carrito caído', () => {
  test('selected_count = 0 → 303 a /carrito, no-store y sin cuerpo', async () => {
    installCheckoutBackend({ cart: emptyCheckoutCart() });
    const { res, html } = await get();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(locationOf(res).pathname + locationOf(res).search).toBe('/carrito');
    expect(cacheIsNoStore(res)).toBe(true);
    expect(html).toBe('');
  });

  test('carrito con líneas pero ninguna seleccionada → 303 a /carrito', async () => {
    installCheckoutBackend({ cart: checkoutCart({ selected_count: NONE, can_checkout: false }) });
    expect((await get()).res.status).toBe(ST.SEE_OTHER);
  });

  test('can_checkout = false (aunque haya selección) → 303 a /carrito', async () => {
    installCheckoutBackend({ cart: checkoutCart({ can_checkout: false }) });
    const { res } = await get();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(locationOf(res).pathname).toBe('/carrito');
  });

  test('la redirección no depende de la consulta ni deja datos en la URL', async () => {
    installCheckoutBackend({ cart: emptyCheckoutCart() });
    const { res } = await get({ query: `?next=https://evil.example&card_number=${PAN_DIGITS}` });
    expect(locationOf(res).href).toBe('http://localhost:4321/carrito');
  });

  test.each(SERVER_ERRORS)('el carrito responde %i → 503 con aviso traducido, reintento y sin formulario', async (status) => {
    installCheckoutBackend({ override: (c) => (isCartGet(c) ? errorResponse(status, 'boom') : undefined) });
    const { res, doc, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
    expect(leaks(html)).toEqual([]);
    expect(doc.querySelector('input[data-card]')).toBeNull();
    expect(cacheIsNoStore(res)).toBe(true);
  });

  test('corte de red o forma inválida del carrito → 503 (nunca un 500 ni pantalla en blanco)', async () => {
    await inSequence(
      [() => { throw new TypeError('fetch failed'); }, () => json({ items: 'x' }), () => json({ items: [], total: 'x' }), () => json(null)],
      async (reply) => {
        installCheckoutBackend({ override: (c) => (isCartGet(c) ? (reply() as Response) : undefined) });
        const { res, doc, html } = await get();
        expect(res.status).toBe(ST.UNAVAILABLE);
        expect(mainText(doc)).toContain(MSG_UNAVAILABLE);
        expect(leaks(html)).toEqual([]);
        vi.unstubAllGlobals();
      },
    );
  });

  test('401 del backend: cierra la sesión y redirige al ingreso', async () => {
    installCheckoutBackend({ override: (c) => (isCartGet(c) ? errorResponse(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await get();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(sb.signOut).toHaveBeenCalledTimes(ONE);
  });

  test('sin sesión: 302 al ingreso con next, no-store, sin llamar al API', async () => {
    const be = installCheckoutBackend();
    const { res } = await get({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(be.untouched()).toBe(true);
  });

});
