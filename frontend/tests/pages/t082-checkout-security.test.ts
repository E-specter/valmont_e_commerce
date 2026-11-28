import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import CheckoutPage from '../../src/pages/checkout/index.astro';
import { FOREIGN_ORIGINS, cacheIsNoStore, locationOf } from '../helpers/t060';

import {
  CVC_VALUE, EXPIRY_VALUE, LEAK, PAN_DIGITS, ST, installCheckoutBackend, renderStore, shippingForm, supabaseMock, uuidA,
  type Init, type Rendered, type SupabaseMock,
} from '../helpers/t082';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-082 · seguridad de `POST /checkout` (RT-C1…C4, C10, C11) y revisión de las fuentes:
//  - orden de las defensas: Origin (403) → formulario (415) → sesión (302/303) → lista cerrada (400, SIN ninguna llamada a fetch) → formato → API;
//  - una clave extra (de tarjeta, de identidad, de importes) nunca llega a la API ni se refleja;
//  - la identidad sale de la sesión, nunca de un campo; ningún dato personal ni de tarjeta en consola, URL ni cabeceras;
//  - capas (RT-C8), sin `console.*` ni almacenamiento (RT-C10) y sin importar `astro:env` en `lib/purchase`.
const NONE = 0;
const ONE = 1;
const SENTINEL_VALUE = 'VALOR-CENTINELA-QX';
const LOGIN_NEXT = '/ingresar?next=%2Fcheckout';
const SRC = join(__dirname, '..', '..', 'src');
// Claves que un cliente hostil podría añadir al formulario: ninguna debe llegar a la API ni reflejarse (RT-C3, RT-C11).
const EXTRA_KEYS = [
  'card_number', 'cvv', 'cvc', 'card_exp', 'expiry', 'holder', 'card_token', 'user_id', 'customer_id', 'owner', 'role', 'amount', 'total', 'price', 'subtotal',
  'shipping', 'status', 'lines', 'items', 'delivery', 'order_id', 'id', 'idempotency_key', 'Idempotency-Key', '_method', 'next', 'volver', 'redirect', 'motivo',
  'quantity', 'product_id', 'selected', 'discount', 'promotion_id', 'is_admin', '__proto__', 'constructor', 'recipient_name ', 'Phone',
];
const BAD_ACTIONS: (string | null)[] = ['pay', 'cancel', 'delete', 'qty', 'CONFIRM', 'confirm ;', '', null];

let sb: SupabaseMock;
let consoleSpies: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  sb = supabaseMock();
  consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
});
afterEach(() => {
  consoleSpies.forEach((s) => expect(s.mock.calls, 'console').toEqual([]));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const go = (init: Init = {}): Promise<Rendered> => renderStore(CheckoutPage, '/checkout', sb, init);
const post = (fields: Record<string, string>, init: Init = {}): Promise<Rendered> => go({ method: 'POST', fields, ...init });
const read = (...parts: string[]): string => readFileSync(join(SRC, ...parts), 'utf8').split('\r\n').join('\n');
const formOf = (pairs: [string, string | File][]): FormData => {
  const data = new FormData();
  pairs.forEach(([k, v]) => data.append(k, v));
  return data;
};
const pairsOf = (fields: Record<string, string>): [string, string][] => Object.entries(fields);
const reflects = (rendered: Rendered, ...values: string[]): string[] => values.filter((v) => rendered.html.includes(v));

describe('RT-C3 · lista cerrada: una clave extra → 400 sin ninguna llamada a fetch', () => {
  test.each(EXTRA_KEYS)('«%s» en un formulario válido → 400, fetch sin llamar, no-store y sin reflejar el valor', async (key) => {
    const be = installCheckoutBackend();
    const rendered = await post({ ...shippingForm(), [key]: SENTINEL_VALUE });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched(), 'fetch no se llama').toBe(true);
    expect(rendered.html).not.toContain(SENTINEL_VALUE);
    expect(rendered.html).not.toContain(key.trim() === '' ? SENTINEL_VALUE : `${key}="`);
    expect(cacheIsNoStore(rendered.res)).toBe(true);
    expect(rendered.res.headers.get('location')).toBeNull();
  });

  test.each(['card_number', 'cvv', 'cvc', 'card_exp'])('«%s» con un número, CVC o vencimiento reales → 400, nada llega al API ni se refleja', async (key) => {
    const be = installCheckoutBackend();
    const value = { card_exp: EXPIRY_VALUE, card_number: PAN_DIGITS, cvv: CVC_VALUE, cvc: CVC_VALUE }[key] ?? CVC_VALUE;
    const rendered = await post({ ...shippingForm(), [key]: value });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
    expect(reflects(rendered, PAN_DIGITS, CVC_VALUE, EXPIRY_VALUE)).toEqual([]);
  });

  test('todas las claves de tarjeta a la vez → 400', async () => {
    const be = installCheckoutBackend();
    const rendered = await post({ ...shippingForm(), card_number: PAN_DIGITS, cvv: CVC_VALUE, card_exp: EXPIRY_VALUE });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
  });

  test('la clave extra gana a la validación de formato: con además campos vacíos, sigue siendo 400 (no 422) y sin fetch', async () => {
    const be = installCheckoutBackend();
    const rendered = await post({ ...shippingForm({ recipient_name: '', card_last4: '' }), user_id: uuidA });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
  });

  test('identidad en el formulario (user_id, customer_id) nunca llega al API: la identidad sale de la sesión', async () => {
    const be = installCheckoutBackend();
    await post({ ...shippingForm(), user_id: uuidA, customer_id: uuidA });
    expect(be.calls).toHaveLength(NONE);
    const ok = await post(shippingForm());
    expect(ok.res.status).toBe(ST.SEE_OTHER);
    expect(be.calls.map((c) => `${c.path}${c.raw ?? ''}${c.query}`).join(' ')).not.toContain('user_id');
  });

  test('una clave permitida repetida (dos valores) → 400 sin fetch', async () => {
    const be = installCheckoutBackend();
    const rendered = await go({ method: 'POST', form: formOf([...pairsOf(shippingForm()), ['recipient_name', 'Otro Nombre']]) });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
  });

  test('card_last4 repetido (uno bueno y uno malo) → 400 sin fetch', async () => {
    const be = installCheckoutBackend();
    const rendered = await go({ method: 'POST', form: formOf([...pairsOf(shippingForm()), ['card_last4', PAN_DIGITS]]) });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
    expect(reflects(rendered, PAN_DIGITS)).toEqual([]);
  });

  test('un archivo en una clave permitida, o un campo con archivo, → 400 sin fetch', async () => {
    const be = installCheckoutBackend();
    const file = new File([PAN_DIGITS], 'tarjeta.txt', { type: 'text/plain' });
    const withFile = pairsOf(shippingForm()).filter(([k]) => k !== 'recipient_name');
    const a = await go({ method: 'POST', form: formOf([...withFile, ['recipient_name', file]]) });
    const b = await go({ method: 'POST', form: formOf([...pairsOf(shippingForm()), ['card_number', file]]) });
    expect([a.res.status, b.res.status]).toEqual([ST.BAD_REQUEST, ST.BAD_REQUEST]);
    expect(be.untouched()).toBe(true);
    expect(reflects(a, PAN_DIGITS)).toEqual([]);
    expect(reflects(b, PAN_DIGITS)).toEqual([]);
  });

  test.each(BAD_ACTIONS)('_action «%s» distinta de confirm → 400 sin fetch', async (action) => {
    const be = installCheckoutBackend();
    const fields: Record<string, string> = shippingForm();
    if (action === null) delete fields._action;
    else fields._action = action;
    const rendered = await post(fields);
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
  });

  test('un cuerpo vacío con tipo de formulario → 400 sin fetch', async () => {
    const be = installCheckoutBackend();
    const rendered = await go({ method: 'POST', body: '' });
    expect(rendered.res.status).toBe(ST.BAD_REQUEST);
    expect(be.untouched()).toBe(true);
  });

  test('las claves de la consulta (?card_number=…) no cuentan como entrada del POST y tampoco se reflejan', async () => {
    const be = installCheckoutBackend();
    const rendered = await post(shippingForm(), { query: `?card_number=${PAN_DIGITS}&_action=pay&user_id=${uuidA}` });
    expect(rendered.res.status).toBe(ST.SEE_OTHER);
    expect(be.calls.map((c) => `${c.path}${c.query}${c.raw ?? ''}`).join(' ')).not.toContain(PAN_DIGITS);
    expect(reflects(rendered, PAN_DIGITS)).toEqual([]);
  });
});

describe('RT-C1 · Origin (403, antes de leer nada)', () => {
  test.each(FOREIGN_ORIGINS)('Origin «%s» → 403 sin cuerpo útil, sin fetch', async (origin) => {
    const be = installCheckoutBackend();
    const { res, html } = await post(shippingForm(), { origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(html).toBe('');
    expect(be.untouched()).toBe(true);
    expect(sb.signOut).not.toHaveBeenCalled();
  });

  test('sin cabecera Origin → 403', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(shippingForm(), { origin: null });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.untouched()).toBe(true);
  });

  test('el Origin se comprueba antes que la sesión y antes que el formulario: sin sesión y con Origin ajeno → 403; con JSON y Origin ajeno → 403', async () => {
    const be = installCheckoutBackend();
    expect((await post(shippingForm(), { origin: 'https://evil.example', session: null })).res.status).toBe(ST.FORBIDDEN);
    expect((await go({ method: 'POST', origin: 'https://evil.example', body: '{}', contentType: 'application/json' })).res.status).toBe(ST.FORBIDDEN);
    expect(be.untouched()).toBe(true);
  });

  test('un Origin ajeno con claves extra sigue siendo 403 (no 400)', async () => {
    installCheckoutBackend();
    expect((await post({ ...shippingForm(), card_number: PAN_DIGITS }, { origin: 'https://evil.example' })).res.status).toBe(ST.FORBIDDEN);
  });

  test('el Origin propio deja pasar la compra', async () => {
    installCheckoutBackend();
    expect((await post(shippingForm())).res.status).toBe(ST.SEE_OTHER);
  });
});

describe('RT-C2 · el cuerpo debe ser un formulario (415, nunca 500)', () => {
  const NOT_FORMS: [string, string, string][] = [
    ['JSON', 'application/json', JSON.stringify(shippingForm())],
    ['texto plano', 'text/plain', 'recipient_name=Ana'],
    ['XML', 'application/xml', '<a/>'],
    ['multipart sin frontera', 'multipart/form-data', 'basura'],
    ['sin tipo de contenido', '', 'recipient_name=Ana'],
    ['tipo inventado', 'application/x-evil', 'a=b'],
  ];

  test.each(NOT_FORMS)('%s → 415 y sin fetch', async (_name, contentType, body) => {
    const be = installCheckoutBackend();
    const { res, html } = await go({ method: 'POST', body, contentType: contentType === '' ? undefined : contentType, headers: contentType === '' ? { 'content-type': '' } : {} });
    expect(res.status).toBe(ST.UNSUPPORTED);
    expect(html).toBe('');
    expect(be.untouched()).toBe(true);
  });

  test('el 415 llega antes que la comprobación de sesión (sin sesión y con JSON → 415)', async () => {
    const be = installCheckoutBackend();
    const { res } = await go({ method: 'POST', body: '{}', contentType: 'application/json', session: null });
    expect(res.status).toBe(ST.UNSUPPORTED);
    expect(be.untouched()).toBe(true);
  });
});

describe('sesión', () => {
  test('sin sesión, un POST válido → 303 al ingreso con next y sin tocar el API (no se crea nada)', async () => {
    const be = installCheckoutBackend();
    const { res } = await post(shippingForm(), { session: null });
    expect([ST.FOUND, ST.SEE_OTHER]).toContain(res.status);
    expect(res.headers.get('location')).toBe(LOGIN_NEXT);
    expect(cacheIsNoStore(res)).toBe(true);
    expect(be.untouched()).toBe(true);
  });

  test('la sesión llega antes que la lista cerrada: sin sesión y con clave extra → redirección al ingreso, no 400', async () => {
    const be = installCheckoutBackend();
    const { res } = await post({ ...shippingForm(), card_number: PAN_DIGITS }, { session: null });
    expect([ST.FOUND, ST.SEE_OTHER]).toContain(res.status);
    expect(be.untouched()).toBe(true);
  });

  test('cada llamada al API lleva el Bearer de la sesión y nunca otro; las cookies del navegador no viajan al API', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm());
    expect(be.calls.length).toBeGreaterThan(NONE);
    be.calls.forEach((c) => {
      expect(c.auth?.startsWith('Bearer ')).toBe(true);
      expect(c.headers.get('cookie')).toBeNull();
    });
  });
});

describe('RT-C10 · datos personales y tarjeta: nunca en la URL ni en la consola ni en las cabeceras', () => {
  test('una compra completa no deja nada en la consola, ni datos personales ni de tarjeta en la URL de destino', async () => {
    installCheckoutBackend();
    const { res } = await post(shippingForm());
    const target = decodeURIComponent(locationOf(res).href);
    ['Ana', 'Larco', 'Miraflores', '987654321', '4242', uuidA].forEach((v) => expect(target, v).not.toContain(v));
    [...res.headers.entries()].forEach(([name, value]) => {
      expect(value, name).not.toContain('Larco');
      expect(`${name}${value}`.includes('\n')).toBe(false);
    });
  });

  test('la respuesta de error no incluye el cuerpo del backend ni trazas', async () => {
    installCheckoutBackend({ override: (c) => (c.method === 'POST' && c.path === '/orders' ? new Response(`Traceback (most recent call last)\n${LEAK}\n${PAN_DIGITS}`, { status: ST.SERVER }) : undefined) });
    const { res, html } = await post(shippingForm());
    expect(res.status).toBe(ST.UNAVAILABLE);
    ['Traceback', LEAK, PAN_DIGITS, 'api.test', '.ts:'].forEach((v) => expect(html, v).not.toContain(v));
  });

  test('un error del API que contiene datos personales del cliente no los refleja en el aviso', async () => {
    installCheckoutBackend({ override: (c) => (c.method === 'POST' && c.path === '/orders' ? new Response(JSON.stringify({ error: { code: 'conflict', message: 'Av. Larco 123 / +51987654321', details: null } }), { status: ST.CONFLICT }) : undefined) });
    const { doc } = await post(shippingForm({ address_line: 'Av. Distinta 9' }));
    const alerts = [...doc.querySelectorAll('main [role="alert"]')].map((a) => a.textContent ?? '').join(' ');
    expect(alerts).not.toContain('Av. Larco 123 / +51987654321');
  });

  test('POST con claves duplicadas del servidor de pruebas: cada cuerpo hacia el API es JSON, sin datos de tarjeta de ninguna clase', async () => {
    const be = installCheckoutBackend();
    await post(shippingForm());
    be.calls.filter((c) => c.method === 'POST').forEach((c) => {
      expect(c.headers.get('content-type')).toContain('application/json');
      [PAN_DIGITS, CVC_VALUE, EXPIRY_VALUE, 'cvv', 'card_number'].forEach((v) => expect(c.raw ?? '', v).not.toContain(v));
    });
  });
});

describe('RT-C8 · capas y fuentes (revisión)', () => {
  const FILES = [
    ['pages', 'checkout', 'index.astro'],
    ['components', 'checkout', 'DeliveryFields.astro'],
    ['lib', 'purchase', 'checkout-form.ts'],
    ['islands', 'delivery-toggle.ts'],
  ];

  test.each(FILES)('«%s/%s…» no escribe en la consola (RT-C10)', (...parts) => {
    expect(read(...parts)).not.toContain('console.');
  });

  test('los componentes y las islas no importan de lib/server (RT-C8)', () => {
    ['components', 'islands'].forEach((dir) => {
      const walk = (sub: string): string[] =>
        readdirSync(join(SRC, sub), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(sub, e.name)) : [join(sub, e.name)]));
      walk(dir).filter((f) => f.endsWith('.astro') || f.endsWith('.ts')).forEach((f) => expect(read(f), f).not.toContain('lib/server'));
    });
  });

  test('lib/purchase/checkout-form.ts es puro: sin astro:env, sin fetch, sin almacenamiento ni cookies', () => {
    const src = read('lib', 'purchase', 'checkout-form.ts');
    ['astro:env', 'lib/server', 'fetch(', 'localStorage', 'sessionStorage', 'document.', 'cookies'].forEach((w) => expect(src, w).not.toContain(w));
  });

  test('la isla del toggle no usa red, almacenamiento ni cookies', () => {
    const src = read('islands', 'delivery-toggle.ts');
    ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'localStorage', 'sessionStorage', 'document.cookie', 'innerHTML', 'eval('].forEach((w) => expect(src, w).not.toContain(w));
  });

  test('DeliveryFields no usa HTML sin escapar ni set:html y no tiene campos de tarjeta', () => {
    const src = read('components', 'checkout', 'DeliveryFields.astro');
    ['set:html', 'innerHTML', 'card_', 'data-card', 'cc-number'].forEach((w) => expect(src, w).not.toContain(w));
  });

  test('la página no usa set:html ni escribe la tarjeta: sin card_number, cvv ni cvc como nombre y sin almacenamiento', () => {
    const src = read('pages', 'checkout', 'index.astro');
    ['set:html', 'localStorage', 'sessionStorage', 'name="card_number"', 'name="cvv"', 'name="cvc"', 'document.cookie'].forEach((w) => expect(src, w).not.toContain(w));
    expect(src).toContain('data-card-form');
    expect(src).toContain('novalidate');
  });

  test('la fecha de nacimiento solo se compara con null (nunca se pinta, se interpola ni se envía) en la página', () => {
    const src = read('pages', 'checkout', 'index.astro').replaceAll('birth_date_required', '');
    const uses = src.split('\n').filter((l) => l.includes('birth_date'));
    expect(uses).toHaveLength(ONE);
    expect(uses[NONE]).toContain('birth_date === null');
    expect(src.includes('${profile.birth')).toBe(false);
  });

  test('la página no importa nada de pago de T-098 salvo PaymentFields y las funciones públicas de la API', () => {
    const src = read('pages', 'checkout', 'index.astro');
    expect(src).toContain("components/checkout/PaymentFields.astro");
    expect(src).not.toContain('lib/purchase/card');
  });

});
