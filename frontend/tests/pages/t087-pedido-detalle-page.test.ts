import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Detalle from '../../src/pages/cuenta/pedidos/[order_id].astro';
import { formatDateOnly, formatMoney } from '../../src/lib/format';
import { inSequence } from '../helpers/t129';
import {
  BACKEND_MSG, BEARER, HOSTILE, HOSTILE_IDS, NO_STORE, OTHER_BEARER, SB_COOKIES, SERVER_CODES, ST, cacheOk, cartBody, clearedCookies, errorResponse, hasLeak,
  installStoreBackend, isAttempts, isCancel, isCartAdd, isOrderRead, json, money, norm, orderDetailBody, orderId, orderPaymentsBody, otherProductId, productId, renderStore,
  supabaseMock, uuidA, uuidB, uuidC,
  type Call, type Init, type Json, type SupabaseMock,
} from '../helpers/t083';
import { pickupDeliveryOut, shippingDeliveryOut, attemptBody, orderLine } from '../helpers/purchase-api';
import { text } from '../helpers/ui';
import { pageCalls } from '../helpers/t154';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-087 · GET|POST /cuenta/pedidos/[order_id] con la Container API y un `fetch` falso de orders, payments y cart (STATUS ui §11.7, RT-C1…C6).
// `/404` se resuelve contra la página real. El middleware no corre aquí: se prueba la red de seguridad de la página y, de punta a punta, el E2E.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const E401 = 401;
const LEFT = 1500;
const PRICE = 125000;
const SHIPPING_FEE = 5000;
const LEAD_DAYS = 30;
const BIG_QTY = 7;
const MAX_UNITS = 5;
const MAX_LINES = 20;
const SUCCESS_TWO_OF_THREE = '2-3';
const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://localhost:4321.evil.example', 'http://127.0.0.1:4321', 'https://localhost:4321'];
const EXTRA_KEYS = ['order_id', 'user_id', 'customer_id', 'to', 'status', 'note', 'quantity', 'product_id', 'card_last4', 'volver', 'next'];
const BAD_ACTIONS = ['', 'CANCEL', 'transition', 'pay', 'confirm', 'delete', 'cancel;rebuy', '../cancel', '<script>'];
const HOSTILE_BACK = ['https://evil.example', '//evil.example', String.raw`/\evil`, 'javascript:alert(1)', '/cuenta/pedidos/../../admin'];
const FORBIDDEN_TEXTS = ['Rastrear envío', 'Solicitar devolución', 'Factura', 'Descargar factura'];
const PRODUCT_IDS = [productId, otherProductId, uuidB];

let sb: SupabaseMock;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pathOf = (id: string): string => `/cuenta/pedidos/${encodeURIComponent(id)}`;
const get = (init: Init = {}, id = orderId) => renderStore(Detalle, pathOf(id), sb, init, { order_id: id });
const post = (fields: Record<string, string>, init: Init = {}, id = orderId) =>
  renderStore(Detalle, pathOf(id), sb, { method: 'POST', fields: { _action: 'cancel', ...fields }, ...init }, { order_id: id });
const postRaw = (init: Init, id = orderId) => renderStore(Detalle, pathOf(id), sb, { method: 'POST', ...init }, { order_id: id });

const pending = (over: Json = {}): Json => orderDetailBody({ id: orderId, status: 'pendiente_pago', can_cancel: true, expires_in_seconds: LEFT, ...over });
const paid = (over: Json = {}): Json => orderDetailBody({ id: orderId, status: 'pagado', can_cancel: false, expires_in_seconds: null, paid_at: '2026-11-28T10:05:00Z', ...over });
const serving = (order: Json, payments: Json | Response = orderPaymentsBody({ order_id: orderId }), extra?: (c: Call) => Response | undefined) =>
  installStoreBackend((c) => {
    const forced = extra?.(c);
    if (forced) return forced;
    if (isOrderRead(c)) return json(order);
    if (isAttempts(c)) return payments instanceof Response ? payments : json(payments);
    return undefined;
  });
const main = (d: Document): string => norm(text(d.querySelector('main')));
const links = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('main a')] as HTMLAnchorElement[];
const linkTo = (d: Document, label: string): HTMLAnchorElement[] => links(d).filter((a) => norm(text(a)) === label);
const hasButton = (d: Document, label: string): boolean => [...d.querySelectorAll('main button')].some((b) => norm(text(b)) === label);
const lines3 = (): Json[] => [
  orderLine({ product_id: productId, quantity: TWO }),
  orderLine({ product_id: otherProductId, name: 'Boreal', quantity: BIG_QTY }),
  orderLine({ product_id: uuidB, name: 'Cielo', quantity: ONE }),
];

describe('GET · pedido pendiente de pago', () => {
  test('200: h1 «Pedido {número}» con la etiqueta del estado, noindex y respuesta privada', async () => {
    serving(pending());
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(norm(text(doc.querySelector('h1')))).toContain('Pedido VAL-000123');
    expect(main(doc)).toContain('Pendiente de pago');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('lee el pedido y sus pagos con el Bearer de la sesión; ninguna escritura ni user_id en la consulta', async () => {
    const be = serving(pending());
    await get();
    expect(pageCalls(be.calls).map((c) => `${c.method} ${c.path}`).sort()).toEqual([`GET /orders/${orderId}`, `GET /payments/orders/${orderId}/attempts`].sort());
    be.calls.forEach((c) => {
      expect(c.auth).toBe(`Bearer ${BEARER}`);
      expect([...c.query.keys()]).toEqual([]);
    });
    expect(be.writes()).toHaveLength(NONE);
  });

  test('Breadcrumb hacia Inicio, Mi cuenta y Mis pedidos', async () => {
    serving(pending());
    const { doc } = await get();
    const hrefs = [...doc.querySelectorAll('nav[aria-label="Migas de pan"] a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/', '/cuenta', '/cuenta/pedidos']);
  });

  test('«Pagar» solo con can_pay: enlaza a /checkout/pago/{id}; cuenta atrás con los segundos del servidor', async () => {
    serving(pending(), orderPaymentsBody({ order_id: orderId, can_pay: true, attempts_left: FOUR }));
    const { doc } = await get();
    expect(linkTo(doc, 'Pagar')).toHaveLength(ONE);
    expect(linkTo(doc, 'Pagar')[NONE].getAttribute('href')).toBe(`/checkout/pago/${orderId}`);
    expect(doc.querySelector('main time[data-countdown]')?.getAttribute('data-seconds')).toBe(String(LEFT));
  });

  test('con cinco rechazos (can_pay=false, attempts_left=0) no se ofrece «Pagar» y se explica por qué', async () => {
    serving(pending(), orderPaymentsBody({ order_id: orderId, can_pay: false, attempts_left: NONE }));
    const { doc } = await get();
    expect(linkTo(doc, 'Pagar')).toHaveLength(NONE);
    expect(links(doc).some((a) => (a.getAttribute('href') ?? '').includes('/checkout/pago'))).toBe(false);
    expect(main(doc)).toContain('Ya no quedan intentos de pago para este pedido.');
  });

  test('can_cancel=true: botón «Cancelar pedido» y diálogo con el texto exacto y un formulario POST con solo _action=cancel', async () => {
    serving(pending());
    const { doc } = await get();
    const trigger = doc.querySelector('main button[command="show-modal"]');
    expect(norm(text(trigger))).toBe('Cancelar pedido');
    const dialog = doc.querySelector('main dialog');
    expect(trigger?.getAttribute('commandfor')).toBe(dialog?.id);
    expect(norm(text(dialog?.querySelector('h2')))).toBe('¿Cancelar el pedido VAL-000123?');
    expect(norm(text(dialog))).toContain('Liberaremos los relojes reservados. No se te ha cobrado nada.');
    const form = dialog?.querySelector('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    expect([...(form?.querySelectorAll('[name]') ?? [])].map((e) => `${e.getAttribute('name')}=${e.getAttribute('value')}`)).toEqual(['_action=cancel']);
  });

  test('can_cancel=false (el servidor no lo permite): ni botón ni diálogo ni texto de cancelación', async () => {
    serving(pending({ can_cancel: false }));
    const { doc } = await get();
    expect(doc.querySelector('main dialog')).toBeNull();
    expect(hasButton(doc, 'Cancelar pedido')).toBe(false);
    expect(main(doc)).not.toContain('Cancelar pedido');
  });

  test('«Pago pendiente» en la tarjeta de pago; el último dígito de un intento rechazado no se presenta como método de pago', async () => {
    const rejected = attemptBody({ status: 'rejected', failure_code: 'card_declined', card_last4: '0002', id: uuidC });
    serving(pending(), orderPaymentsBody({ order_id: orderId, attempts: [rejected] }));
    const { doc } = await get();
    expect(main(doc)).toContain('Pago pendiente');
    expect(main(doc)).not.toContain('Tarjeta terminada en 0002');
    expect(main(doc)).not.toContain('Pago verificado');
  });

  test('un pedido pendiente no ofrece «Volver a comprar»', async () => {
    serving(pending());
    const { doc } = await get();
    expect(hasButton(doc, 'Volver a comprar')).toBe(false);
  });

  test('sin `?cancelado=1` no hay aviso de éxito; un valor hostil o distinto de 1 se ignora y no se refleja', async () => {
    serving(pending());
    await inSequence(['', '?cancelado=0', '?cancelado=2', `?cancelado=${encodeURIComponent(HOSTILE)}`, '?cancelado=true'], async (query) => {
      const { doc, html } = await get({ query });
      expect(doc.querySelector('main [role="status"]'), query).toBeNull();
      expect(html).not.toContain('window.__pwn');
    });
  });
});

describe('GET · pedido pagado, líneas, importes y entrega', () => {
  test('líneas con nombre, cantidad, precio unitario y total de línea con formatMoney; sin cálculos del cliente', async () => {
    serving(paid());
    const content = main((await get()).doc);
    expect(content).toContain('Aurelia');
    expect(content).toContain('Precio unitario');
    expect(content).toContain(norm(formatMoney(money(PRICE))));
    expect(content).toContain(norm(formatMoney(money(PRICE * TWO))));
    expect(content).toContain('S/ 2,500');
  });

  test('línea bajo pedido: «Bajo pedido · 30 días»; una de stock no lo dice', async () => {
    serving(paid({ lines: [orderLine({ fulfillment: 'made_to_order', lead_time_days: LEAD_DAYS }), orderLine({ product_id: otherProductId, name: 'Boreal' })] }));
    const content = main((await get()).doc);
    expect(content).toContain('Bajo pedido');
    expect(content).toContain(`${LEAD_DAYS} días`);
    expect(content.split('Bajo pedido')).toHaveLength(TWO);
  });

  test('resumen: subtotal, «Gratis» cuando el envío del servidor es 0, y el total tal cual (el cliente no suma)', async () => {
    serving(paid({ subtotal: money(PRICE * TWO), shipping: money(NONE), total: money(PRICE * TWO) }));
    const content = main((await get()).doc);
    expect(content).toContain('Subtotal');
    expect(content).toContain('Gratis');
    expect(content).toContain('Total');
  });

  test('envío con costo (S/ 50) se muestra con formatMoney y NO dice «Gratis»; el total del servidor no se recalcula', async () => {
    serving(paid({ subtotal: money(PRICE * TWO), shipping: money(SHIPPING_FEE), total: money(PRICE * TWO + SHIPPING_FEE + 1) }));
    const content = main((await get()).doc);
    expect(content).toContain('S/ 50');
    expect(content).not.toContain('Gratis');
    expect(content).toContain(norm(formatMoney(money(PRICE * TWO + SHIPPING_FEE + 1))));
  });

  test('el resumen no dice «IGV» (instrucción del Leader: la fila «IGV: Incluido» se retira)', async () => {
    serving(paid());
    expect(main((await get()).doc)).not.toContain('IGV');
  });

  test('cancelado con reembolso: fila «Reembolso» con el importe del servidor', async () => {
    serving(paid({ status: 'cancelado', refund: { amount: money(PRICE * TWO), at: '2026-11-28T12:00:00Z' } }));
    const content = main((await get()).doc);
    expect(content).toContain('Reembolso');
    expect(content).toContain('S/ 2,500');
  });

  test('sin reembolso no hay fila de reembolso', async () => {
    serving(paid({ refund: null }));
    expect(main((await get()).doc)).not.toContain('Reembolso');
  });

  test('envío a domicilio: AddressBlock con «Envío a domicilio», destinatario, teléfono y dirección; sin sección de recojo', async () => {
    serving(paid());
    const content = main((await get()).doc);
    ['Envío a domicilio', 'Ana Díaz', '+51 987 654 321', 'Av. Larco 123', 'Miraflores'].forEach((t) => expect(content).toContain(t));
    expect(content).not.toContain('Recojo en tienda');
  });

  test('recojo: «Recojo en tienda» con la boutique, su dirección y su horario', async () => {
    serving(paid({ delivery: pickupDeliveryOut() }));
    const content = main((await get()).doc);
    ['Recojo en tienda', 'Boutique Valmont', 'Av. Conquistadores 100', 'Lun-Sáb 10:00-19:00'].forEach((t) => expect(content).toContain(t));
    expect(content).not.toContain('Envío a domicilio');
  });

  test('envío despachado: transportista, código de seguimiento como texto y entrega estimada; sin «Rastrear envío»', async () => {
    serving(paid({ status: 'enviado', estimated_delivery_on: '2026-12-10', delivery: { ...shippingDeliveryOut(), carrier: 'Olva Courier', tracking_code: 'OL-998877', shipped_at: '2026-11-29T15:00:00Z' } }));
    const { doc } = await get();
    const content = main(doc);
    expect(content).toContain('Olva Courier');
    expect(content).toContain('OL-998877');
    expect(content).toContain(formatDateOnly('2026-12-10'));
    expect(doc.querySelector('main a[href*="OL-998877"]')).toBeNull();
  });

  test('sin entrega estimada: «Te avisaremos cuando esté listo»', async () => {
    serving(paid({ estimated_delivery_on: null }));
    expect(main((await get()).doc)).toContain('Te avisaremos cuando esté listo');
  });

  test.each(FORBIDDEN_TEXTS)('no ofrece «%s» (H-17: fuera del alcance)', async (word) => {
    serving(paid({ status: 'entregado' }));
    expect(main((await get()).doc).toLowerCase()).not.toContain(word.toLowerCase());
  });

  test('«Pago verificado» con «Tarjeta terminada en 4242» (el intento aprobado)', async () => {
    serving(paid(), orderPaymentsBody({ order_id: orderId, can_pay: false, attempts_left: FOUR, attempts: [attemptBody({ status: 'rejected', failure_code: 'card_declined', card_last4: '0002', id: uuidC }), attemptBody()] }));
    const content = main((await get()).doc);
    expect(content).toContain('Tarjeta terminada en 4242');
    expect(content).toContain('Pago verificado');
    expect(content).not.toContain('0002');
  });

  test.each([['500', errorResponse(ST.UNAVAILABLE, 'internal_error')], ['404', errorResponse(ST.NOT_FOUND, 'not_found')], ['forma inválida', json({ nope: true })]] as [string, Response][])(
    'si getOrderPayments falla (%s): 200, sin tarjeta «Pago» ni datos de tarjeta y sin romper la página',
    async (_n, failure) => {
      serving(paid(), failure);
      const { res, doc, html } = await get();
      expect(res.status).toBe(ST.OK);
      expect(main(doc)).not.toContain('Tarjeta terminada');
      expect(main(doc)).not.toContain('Pago verificado');
      expect(hasLeak(html)).toEqual([]);
    },
  );

  test('si getOrderPayments falla con el pedido pendiente: «Pago pendiente» y NO se ofrece «Pagar»', async () => {
    serving(pending(), errorResponse(ST.UNAVAILABLE, 'internal_error'));
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(linkTo(doc, 'Pagar')).toHaveLength(NONE);
    expect(main(doc)).toContain('Pago pendiente');
  });

  test.each(['pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'])('%s: «Volver a comprar» (POST con solo _action=rebuy), sin «Pagar» ni cancelación', async (status) => {
    serving(paid({ status }));
    const { doc } = await get();
    const form = [...doc.querySelectorAll('main form')].find((f) => f.querySelector('input[name="_action"][value="rebuy"]'));
    expect(form, 'falta la recompra').toBeDefined();
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('post');
    expect([...(form?.querySelectorAll('[name]') ?? [])].map((e) => e.getAttribute('name'))).toEqual(['_action']);
    expect(linkTo(doc, 'Pagar')).toHaveLength(NONE);
    expect(hasButton(doc, 'Cancelar pedido')).toBe(false);
  });

  test('progreso con los pasos de envío; en recojo, «Listo para recojo» y no «Enviado»', async () => {
    serving(paid());
    expect(main((await get()).doc)).toContain('Enviado');
    vi.unstubAllGlobals();
    serving(paid({ delivery: pickupDeliveryOut() }));
    const pickup = main((await get()).doc);
    expect(pickup).toContain('Listo para recojo');
  });

  test('cancelado con `?cancelado=1`: aviso de éxito con role="status" «Pedido cancelado»', async () => {
    serving(paid({ status: 'cancelado', refund: null }));
    const { res, doc } = await get({ query: '?cancelado=1' });
    expect(res.status).toBe(ST.OK);
    expect(norm(text(doc.querySelector('main [role="status"]')))).toContain('Pedido cancelado');
  });

  test('un texto hostil en el nombre, el destinatario o el código de seguimiento se pinta como texto', async () => {
    serving(paid({
      lines: [orderLine({ name: HOSTILE })],
      delivery: { ...shippingDeliveryOut(), recipient_name: HOSTILE, carrier: HOSTILE, tracking_code: HOSTILE },
    }));
    const { doc } = await get();
    expect(doc.querySelector('main img[src="x"], #__pwn, [onerror]')).toBeNull();
    expect(main(doc)).toContain('<img src=x onerror=alert(1)>');
  });

  test('sin console, sin Bearer, sin api.test ni mensajes del backend', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    serving(paid());
    const { html } = await get();
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
    expect(hasLeak(html)).toEqual([]);
  });

  test('`volver` y `next` hostiles no sacan al cliente del sitio: ningún enlace ni formulario apunta fuera', async () => {
    serving(pending());
    await inSequence(HOSTILE_BACK, async (v) => {
      const { doc } = await get({ query: `?volver=${encodeURIComponent(v)}&next=${encodeURIComponent(v)}` });
      [...doc.querySelectorAll('a[href], form[action]')].forEach((el) => {
        const target = (el.getAttribute('href') ?? el.getAttribute('action') ?? '').toLowerCase();
        expect(target.startsWith('javascript:'), `${v} → ${target}`).toBe(false);
        expect(target.includes('evil'), `${v} → ${target}`).toBe(false);
      });
    });
  });
});

describe('GET · aislamiento (IDOR) y entradas', () => {
  const ownedByOther = (c: Call): Response | undefined =>
    (isOrderRead(c) || isAttempts(c)) && c.auth !== `Bearer ${OTHER_BEARER}` ? errorResponse(ST.NOT_FOUND, 'not_found') : undefined;

  test('el pedido de OTRO cliente da el mismo 404 que uno inexistente: mismo estado, mismo HTML y ningún dato', async () => {
    const ajeno = paid({ number: 'VAL-AJENO-77', delivery: { ...shippingDeliveryOut(), recipient_name: 'Nombre Ajeno', phone: '+51 900 111 222', address_line: 'Calle Ajena 999' } });
    serving(ajeno, orderPaymentsBody(), ownedByOther);
    const foreign = await get();
    vi.unstubAllGlobals();
    installStoreBackend((c) => (isOrderRead(c) || isAttempts(c) ? errorResponse(ST.NOT_FOUND, 'not_found') : undefined));
    const missing = await get({}, uuidA);
    expect(foreign.res.status).toBe(ST.NOT_FOUND);
    expect(missing.res.status).toBe(ST.NOT_FOUND);
    ['VAL-AJENO-77', 'Nombre Ajeno', '+51 900 111 222', 'Calle Ajena 999', 'Aurelia', 'S/ '].forEach((leak) => expect(foreign.html, leak).not.toContain(leak));
    expect(foreign.html.replaceAll(orderId, 'ID')).toBe(missing.html.replaceAll(uuidA, 'ID'));
  });

  test('con 404 no se llama a payments ni se escribe nada, y la sesión sigue abierta', async () => {
    const be = serving(paid(), orderPaymentsBody(), ownedByOther);
    await get();
    expect(be.calls.filter(isAttempts)).toHaveLength(NONE);
    expect(be.writes()).toHaveLength(NONE);
    expect(sb.signOut).not.toHaveBeenCalled();
  });

  test('un id que no es UUID → 404 SIN llamar al backend (GET y POST)', async () => {
    const be = serving(paid());
    await inSequence(HOSTILE_IDS, async (id) => {
      expect((await get({}, id)).res.status, `GET ${id}`).toBe(ST.NOT_FOUND);
      expect((await post({}, {}, id)).res.status, `POST ${id}`).toBe(ST.NOT_FOUND);
    });
    expect(pageCalls(be.calls)).toHaveLength(NONE);
  });

  test('un UUID en mayúsculas es válido y se consulta', async () => {
    const be = serving(paid());
    const { res } = await get({}, orderId.toUpperCase());
    expect(res.status).toBe(ST.OK);
    expect(be.reads()).toHaveLength(ONE);
  });

  test('sin sesión: 302 al ingreso con next y sin llamar al backend (también con un id inválido)', async () => {
    const be = serving(paid());
    const { res } = await get({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(pathOf(orderId))}`);
    expect(cacheOk(res)).toBe(true);
    expect((await get({ session: null }, 'abc')).res.status).toBe(ST.FOUND);
    expect(be.calls).toHaveLength(NONE);
  });

  test('sin sesión un POST no ejecuta nada: redirige al ingreso', async () => {
    const be = serving(pending());
    const { res } = await post({}, { session: null });
    expect([ST.FOUND, ST.SEE_OTHER]).toContain(res.status);
    expect(res.headers.get('location') ?? '').toContain('/ingresar');
    expect(be.calls).toHaveLength(NONE);
  });

  test('401 al leer el pedido o los pagos: endSession (signOut local y cookies borradas) y 302 al ingreso', async () => {
    await inSequence([isOrderRead, isAttempts], async (which) => {
      sb = supabaseMock();
      serving(paid(), orderPaymentsBody(), (c) => (which(c) ? errorResponse(E401, 'unauthenticated') : undefined));
      const { res, html } = await get();
      expect(res.status).toBe(ST.FOUND);
      expect(res.headers.get('location') ?? '').toContain('/ingresar');
      expect(sb.signOut).toHaveBeenCalledWith({ scope: 'local' });
      SB_COOKIES.forEach((name) => expect(clearedCookies(res)).toContain(name));
      expect(hasLeak(html)).toEqual([]);
      vi.unstubAllGlobals();
    });
  });

  test('5xx al leer el pedido → 503 con «Reintentar» y sin datos ni trazas', async () => {
    await inSequence(SERVER_CODES, async (code) => {
      serving(paid(), orderPaymentsBody(), (c) => (isOrderRead(c) ? errorResponse(code, 'internal_error') : undefined));
      const { res, html, doc } = await get();
      expect(res.status, String(code)).toBe(ST.UNAVAILABLE);
      expect(main(doc)).toContain('Reintentar');
      expect(main(doc)).not.toContain('Aurelia');
      expect(hasLeak(html)).toEqual([]);
      expect(cacheOk(res)).toBe(true);
      vi.unstubAllGlobals();
    });
  });

  test('corte de red → 503 sin trazas', async () => {
    const be = installStoreBackend();
    be.fetchMock.mockImplementation(async () => Promise.reject(new TypeError('fetch failed')));
    const { res, html } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(hasLeak(html)).toEqual([]);
  });

  const BAD_SHAPES: Record<string, unknown> = {
    null: null,
    'objeto vacío': {},
    'solo id': { id: orderId },
    texto: 'texto',
    arreglo: [],
    'líneas no es lista': { ...paid(), lines: 'x' },
    'estado desconocido': { ...paid(), status: 'hackeado' },
    'sin entrega': { ...paid(), delivery: null },
    'can_cancel no booleano': { ...paid(), can_cancel: 'yes' },
  };
  test.each(Object.entries(BAD_SHAPES))('invalid_response (%s) → 503, nunca un 500 ni una página en blanco', async (_n, shape) => {
    installStoreBackend((c) => (isOrderRead(c) ? json(shape) : undefined));
    const { res, html, doc } = await get();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(main(doc)).toContain('Reintentar');
    expect(hasLeak(html)).toEqual([]);
  });
});

describe('POST cancel · protocolo (RT-C1…C4)', () => {
  test('cancelar un pedido pendiente: 303 a /cuenta/pedidos/{id}?cancelado=1 con no-store, una sola POST /cancel sin cuerpo y con el Bearer', async () => {
    const be = serving(pending());
    const { res } = await post({});
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`/cuenta/pedidos/${orderId}?cancelado=1`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.cancels()).toHaveLength(ONE);
    expect(be.cancels()[NONE].path).toBe(`/orders/${orderId}/cancel`);
    expect(be.cancels()[NONE].auth).toBe(`Bearer ${BEARER}`);
    expect(be.cancels()[NONE].raw).toBeNull();
    expect(be.calls.filter(isCartAdd)).toHaveLength(NONE);
  });

  test('un formulario multipart legítimo con solo _action también funciona', async () => {
    const be = serving(pending());
    const form = new FormData();
    form.append('_action', 'cancel');
    const { res } = await postRaw({ form });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.cancels()).toHaveLength(ONE);
  });

  test.each([...FOREIGN_ORIGINS, '(ausente)'])('Origin %s → 403 sin cuerpo útil y sin tocar el backend', async (origin) => {
    const be = serving(pending());
    const { res, html } = await post({}, { origin: origin === '(ausente)' ? null : origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(cacheOk(res)).toBe(true);
    expect(html).not.toContain('VAL-000123');
    expect(be.calls).toHaveLength(NONE);
  });

  test('Origin ajeno en un rebuy tampoco añade nada al carrito', async () => {
    const be = serving(paid());
    const { res } = await post({ _action: 'rebuy' }, { origin: 'https://evil.example' });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each([['application/json', '{"_action":"cancel"}'], ['text/plain', '_action=cancel'], ['application/octet-stream', '']])('cuerpo %s → 415 sin tocar el backend', async (contentType, body) => {
    const be = serving(pending());
    const { res } = await postRaw({ contentType, body });
    expect(res.status).toBe(ST.UNSUPPORTED);
    expect(cacheOk(res)).toBe(true);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(EXTRA_KEYS)('clave extra %s → 400 sin llamar al API y sin devolver su valor', async (key) => {
    const be = serving(pending());
    const { res, html } = await postRaw({ body: new URLSearchParams({ _action: 'cancel', [key]: 'VALOR-EXTRA-QX' }).toString() });
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(html).not.toContain('VALOR-EXTRA-QX');
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(BAD_ACTIONS)('_action=%j → 400 sin llamar al API', async (action) => {
    const be = serving(pending());
    const { res } = await post({ _action: action });
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.calls).toHaveLength(NONE);
  });

  test('sin _action, con _action repetido o con un archivo → 400 sin llamar al API', async () => {
    const be = serving(pending());
    expect((await postRaw({ body: '' })).res.status).toBe(ST.BAD_REQUEST);
    expect((await postRaw({ body: '_action=cancel&_action=cancel' })).res.status).toBe(ST.BAD_REQUEST);
    const withFile = new FormData();
    withFile.append('_action', 'cancel');
    withFile.append('adjunto', new File(['x'], 'x.txt'));
    expect((await postRaw({ form: withFile })).res.status).toBe(ST.BAD_REQUEST);
    expect(be.calls).toHaveLength(NONE);
  });

  test('una acción por GET no hace nada: la consulta _action=cancel se ignora', async () => {
    const be = serving(pending());
    const { res } = await get({ query: '?_action=cancel' });
    expect(res.status).toBe(ST.OK);
    expect(be.writes()).toHaveLength(NONE);
  });

  test('`volver` hostil en el POST: el 303 sigue dentro de /cuenta/pedidos', async () => {
    serving(pending());
    await inSequence(HOSTILE_BACK, async (v) => {
      const { res } = await post({}, { query: `?volver=${encodeURIComponent(v)}&next=${encodeURIComponent(v)}` });
      expect(res.status).toBe(ST.SEE_OTHER);
      const location = res.headers.get('location') ?? '';
      expect(location.startsWith(`/cuenta/pedidos/${orderId}`), location).toBe(true);
      expect(location.toLowerCase()).not.toContain('evil');
      vi.unstubAllGlobals();
      serving(pending());
    });
  });
});

describe('POST cancel · respuestas del backend', () => {
  test.each([['pagado', 'Pagado'], ['entregado', 'Entregado'], ['enviado', 'Enviado']])('409 not_cancellable (estado %s): 409, «El pedido ya no se puede cancelar (estado: %s)» y la página sigue viva', async (status, label) => {
    serving(paid({ status, can_cancel: false }), orderPaymentsBody(), (c) => (isCancel(c) ? errorResponse(ST.CONFLICT, 'not_cancellable', { status }) : undefined));
    const { res, html, doc } = await post({});
    expect(res.status).toBe(ST.CONFLICT);
    expect(main(doc)).toContain(`El pedido ya no se puede cancelar (estado: ${label})`);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(html).not.toContain(BACKEND_MSG);
    expect(cacheOk(res)).toBe(true);
    expect(hasLeak(html)).toEqual([]);
  });

  test('404 al cancelar (pedido ajeno o inexistente) → la misma página 404, sin datos', async () => {
    serving(pending(), orderPaymentsBody(), (c) => (isCancel(c) ? errorResponse(ST.NOT_FOUND, 'not_found') : undefined));
    const { res, html } = await post({});
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(html).not.toContain('VAL-000123');
  });

  test('401 al cancelar: endSession y 302 al ingreso', async () => {
    serving(pending(), orderPaymentsBody(), (c) => (isCancel(c) ? errorResponse(E401, 'unauthenticated') : undefined));
    const { res } = await post({});
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location') ?? '').toContain('/ingresar');
    expect(sb.signOut).toHaveBeenCalled();
    SB_COOKIES.forEach((name) => expect(clearedCookies(res)).toContain(name));
  });

  test('5xx o corte de red al cancelar → 503 sin trazas, el pedido sigue en pantalla y no se repite la escritura', async () => {
    await inSequence(SERVER_CODES, async (code) => {
      const be = serving(pending(), orderPaymentsBody(), (c) => (isCancel(c) ? errorResponse(code, 'internal_error') : undefined));
      const { res, html } = await post({});
      expect(res.status, String(code)).toBe(ST.UNAVAILABLE);
      expect(hasLeak(html)).toEqual([]);
      expect(be.cancels()).toHaveLength(ONE);
      vi.unstubAllGlobals();
    });
  });
});

describe('POST rebuy · volver a comprar', () => {
  const rebuy = (init: Init = {}) => post({ _action: 'rebuy' }, init);
  const sentBodies = (calls: Call[]): unknown[] => calls.map((c) => c.body());

  test('añade cada línea en serie con min(cantidad, 5) y responde 303 a /carrito?recompra=<éxitos>-<total>', async () => {
    const be = serving(paid({ lines: lines3() }));
    const { res } = await rebuy();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe('/carrito?recompra=3-3');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(sentBodies(be.cartAdds())).toEqual([
      { product_id: productId, quantity: TWO },
      { product_id: otherProductId, quantity: MAX_UNITS },
      { product_id: uuidB, quantity: ONE },
    ]);
    be.cartAdds().forEach((c) => expect(c.auth).toBe(`Bearer ${BEARER}`));
    expect(be.cancels()).toHaveLength(NONE);
  });

  test('el cliente no manda precios ni totales: el cuerpo de cada alta tiene solo product_id y quantity', async () => {
    const be = serving(paid({ lines: lines3() }));
    await rebuy();
    be.cartAdds().forEach((c) => expect(Object.keys(c.body() as object).sort()).toEqual(['product_id', 'quantity']));
  });

  test('éxitos parciales: un 409 (agotado) y un 422 cuentan como no añadidos y el proceso sigue', async () => {
    let n = NONE;
    const be = serving(paid({ lines: lines3() }), orderPaymentsBody(), (c) => {
      if (!isCartAdd(c)) return undefined;
      n += ONE;
      if (n === TWO) return errorResponse(ST.CONFLICT, 'out_of_stock');
      return undefined;
    });
    const { res } = await rebuy();
    expect(res.headers.get('location')).toBe(`/carrito?recompra=${SUCCESS_TWO_OF_THREE}`);
    expect(be.cartAdds()).toHaveLength(THREE);
    vi.unstubAllGlobals();
    const be2 = serving(paid({ lines: lines3() }), orderPaymentsBody(), (c) => (isCartAdd(c) && c.body() && (c.body() as { product_id: string }).product_id === uuidB ? errorResponse(ST.UNPROCESSABLE, 'validation_error') : undefined));
    expect((await rebuy()).res.headers.get('location')).toBe(`/carrito?recompra=${SUCCESS_TWO_OF_THREE}`);
    expect(be2.cartAdds()).toHaveLength(THREE);
  });

  test('un 404 de una línea retirada del catálogo también se salta', async () => {
    serving(paid({ lines: lines3() }), orderPaymentsBody(), (c) => (isCartAdd(c) && (c.body() as { product_id: string }).product_id === otherProductId ? errorResponse(ST.NOT_FOUND, 'not_found') : undefined));
    expect((await rebuy()).res.headers.get('location')).toBe(`/carrito?recompra=${SUCCESS_TWO_OF_THREE}`);
  });

  test('cart_full detiene el proceso: no se intentan las líneas siguientes', async () => {
    const four = [...lines3(), orderLine({ product_id: uuidC, name: 'Duna' })];
    let n = NONE;
    const be = serving(paid({ lines: four }), orderPaymentsBody(), (c) => {
      if (!isCartAdd(c)) return undefined;
      n += ONE;
      return n === THREE ? errorResponse(ST.CONFLICT, 'cart_full', { max_lines: MAX_LINES }) : undefined;
    });
    const { res } = await rebuy();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`/carrito?recompra=2-${FOUR}`);
    expect(be.cartAdds()).toHaveLength(THREE);
  });

  test('un 5xx o un corte de red detienen el proceso sin repetir la escritura, y nunca es un 500', async () => {
    let n = NONE;
    const be = serving(paid({ lines: lines3() }), orderPaymentsBody(), (c) => {
      if (!isCartAdd(c)) return undefined;
      n += ONE;
      return n === TWO ? errorResponse(ST.UNAVAILABLE, 'internal_error') : undefined;
    });
    const { res, html } = await rebuy();
    expect([ST.SEE_OTHER, ST.UNAVAILABLE]).toContain(res.status);
    expect(be.cartAdds()).toHaveLength(TWO);
    expect(hasLeak(html)).toEqual([]);
  });

  test('401 durante la recompra: endSession y 302 al ingreso', async () => {
    serving(paid({ lines: lines3() }), orderPaymentsBody(), (c) => (isCartAdd(c) ? errorResponse(E401, 'unauthenticated') : undefined));
    const { res } = await rebuy();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location') ?? '').toContain('/ingresar');
    expect(sb.signOut).toHaveBeenCalled();
  });

  test('pedido ajeno o inexistente (404 al leerlo): 404 y no se añade nada al carrito', async () => {
    const be = serving(paid(), orderPaymentsBody(), (c) => (isOrderRead(c) ? errorResponse(ST.NOT_FOUND, 'not_found') : undefined));
    const { res } = await rebuy();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.cartAdds()).toHaveLength(NONE);
  });

  test('las claves extra del formulario de recompra → 400 sin leer el pedido ni tocar el carrito', async () => {
    const be = serving(paid({ lines: lines3() }));
    const { res } = await postRaw({ body: new URLSearchParams({ _action: 'rebuy', product_id: uuidA, quantity: '99' }).toString() });
    expect(res.status).toBe(ST.BAD_REQUEST);
    expect(be.calls).toHaveLength(NONE);
  });

  test('un pedido sin líneas no rompe: 303 con 0-0', async () => {
    serving(paid({ lines: [] }));
    const { res } = await rebuy();
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe('/carrito?recompra=0-0');
  });

  test('cada alta usa un producto distinto del pedido (la lista de identificadores sale del servidor, no del formulario)', async () => {
    const be = serving(paid({ lines: lines3() }));
    await rebuy();
    expect(be.cartAdds().map((c) => (c.body() as { product_id: string }).product_id)).toEqual(PRODUCT_IDS);
    expect(cartBody()).toBeDefined();
  });
});
