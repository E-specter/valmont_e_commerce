import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Editar from '../../src/pages/admin/promociones/[promotion_id].astro';
import { PROMOTION_STATUS_LABEL } from '../../src/lib/admin/promotions';
import { formatMoney } from '../../src/lib/format';
import { inSequence } from '../helpers/t129';
import { ST, alertText, describedText, isRedirect, openPage, supabaseMock, type Init, type SupabaseMock } from '../helpers/t147-pages';
import {
  AMOUNT_CENTS, CATEGORY_ID, CROSSES, HOSTILE, LEAKS, NO_STORE, OTHER_CATEGORY_ID, PERCENT, PRODUCT_A, PRODUCT_B, PROMO_ID, SERVER_FIELDS,
  STARTS_LOCAL, STARTS_UTC, apiError, checkboxes, checkedIds, entriesFor, entriesOf, expectedBody, field, formOf, isInvalid, promoBackend, promoDetail,
  promoProduct, radioChecked, textOf, validation, type Entry, type PromoCall,
} from '../helpers/t216';
import { fixedPromo } from '../helpers/t213';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-216 · `GET|POST /admin/promociones/[promotion_id]` con la Container API, un `fetch` falso como backend y Supabase simulado.
// `intent` ∈ save | activate | deactivate. Tras guardar, activar o desactivar el servidor redirige a la lista con `?ok=` (la lista es de T-214).
const NONE = 0;
const ONE = 1;
const TWO = 2;
const HERE = `/admin/promociones/${PROMO_ID}`;
const PROMO_PATH = `/promotions/admin/promotions/${PROMO_ID}`;
const LIST = '/admin/promociones';
const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://127.0.0.1:4321'];
const OUTSIDE_ID = '11111111-2222-4333-8444-555555555555';
const CENTS_PER_SOL = 100;
const ERROR_FLOOR = 400;
const ERROR_CEIL = 600;
const BAD_IDS = ['abc', '123', '..%2F..%2Fx', 'null', `${PROMO_ID}/activate`, ` ${PROMO_ID}`, `${PROMO_ID}0`, PROMO_ID.replaceAll('-', ''), '<script>', "' OR 1=1 --"];
const LIST_PRICE = 1250000;
const ODD_PRICE = 999900;

const ACTIVE = promoDetail({ status: 'active', is_active: true });
const FIXED_CATEGORY = promoDetail({ ...fixedPromo({ status: 'scheduled' }), products: [] });
const CATALOG_WIDE = promoDetail({ scope: 'catalog', product_count: NONE, products: [], status: 'active' });

let sb: SupabaseMock;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (init: Init = {}, id: string = PROMO_ID) => openPage(Editar, `/admin/promociones/${id}`, sb, { params: { promotion_id: id }, ...init });
const post = (entries: readonly Entry[], init: Init = {}, id: string = PROMO_ID) => open({ method: 'POST', entries, ...init }, id);
const intent = (value: string): Entry[] => [['intent', value]];
const noLeaks = (html: string) => LEAKS.forEach((l) => expect(html, l).not.toContain(l));
/** Importe como lo muestra la página: los espacios (también el no separable de `Intl`) normalizados como en `textOf`. */
const shown = (amount: number): string => formatMoney({ amount, currency: 'PEN' }).replaceAll(' ', ' ');
const panel = (doc: Document): Element => doc.querySelector('aside') as Element;
/** Cuántas escrituras llegaron a promotions (todo menos GET). */
const writes = (be: ReturnType<typeof promoBackend>): PromoCall[] => be.writes();
const patchBody = (be: ReturnType<typeof promoBackend>) => be.patches()[NONE].body;
/** El formulario recién cargado, tal como lo enviaría el navegador al guardar (con `intent=save`). */
async function loaded(be: ReturnType<typeof promoBackend>): Promise<Entry[]> {
  const { doc } = await open();
  be.calls.splice(NONE);
  return [...entriesOf(doc), ['intent', 'save']];
}
describe('GET /admin/promociones/[promotion_id]', () => {
  test('200: un h1, noindex, no-store, formulario POST a la propia ruta, «Volver a promociones» y solo lecturas al backend', async () => {
    const be = promoBackend();
    const { res, doc } = await open();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(textOf(doc.querySelector('h1')).length).toBeGreaterThan(NONE);
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(formOf(doc).getAttribute('method')?.toLowerCase()).toBe('post');
    expect(formOf(doc).getAttribute('action')).toBe(HERE);
    expect([...doc.querySelectorAll('a')].find((a) => textOf(a) === 'Volver a promociones')?.getAttribute('href')).toBe(LIST);
    expect(be.writes()).toHaveLength(NONE);
    expect(be.calls.every((c) => c.auth?.startsWith('Bearer '))).toBe(true);
    expect(be.promotions().map((c) => `${c.method} ${c.path}`)).toEqual([`GET ${PROMO_PATH}`]);
  });

  test('precarga una promoción de porcentaje con relojes: nombre, tipo, valor, alcance, relojes marcados y fechas en hora de Lima', async () => {
    promoBackend();
    const { doc } = await open();
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Temporada de otoño');
    expect(radioChecked(doc, 'kind')).toBe('percent');
    expect(field(doc, 'percent_off')?.getAttribute('value')).toBe(String(PERCENT));
    expect(radioChecked(doc, 'scope')).toBe('products');
    expect(checkedIds(doc).sort()).toEqual([PRODUCT_A, PRODUCT_B].sort());
    expect(field(doc, 'starts_at')?.getAttribute('value')).toBe(STARTS_LOCAL);
    // 2026-12-31T04:59:00Z son las 23:59 del 30 de diciembre en Lima (UTC-5).
    expect(field(doc, 'ends_at')?.getAttribute('value')).toBe('2026-12-30T23:59');
  });

  test('precarga un monto fijo con categoría: el monto en soles (no en céntimos) y la categoría elegida', async () => {
    promoBackend({ promotion: FIXED_CATEGORY });
    const { doc } = await open();
    expect(radioChecked(doc, 'kind')).toBe('fixed_amount');
    expect(Number(field(doc, 'amount_off')?.getAttribute('value'))).toBe(AMOUNT_CENTS / CENTS_PER_SOL);
    expect(radioChecked(doc, 'scope')).toBe('category');
    const selected = [...(field(doc, 'category_id') as Element).querySelectorAll('option')].find((o) => o.hasAttribute('selected'));
    expect(selected?.getAttribute('value')).toBe(CATEGORY_ID);
    expect(checkedIds(doc)).toEqual([]);
  });

  test('precarga «Todo el catálogo»: sin relojes marcados ni categoría', async () => {
    promoBackend({ promotion: CATALOG_WIDE });
    const { doc } = await open();
    expect(radioChecked(doc, 'scope')).toBe('catalog');
    expect(checkedIds(doc)).toEqual([]);
    expect(field(doc, 'category_id')?.getAttribute('value') ?? '').toBe('');
  });

  test.each([
    ['2026-12-01T05:00:00Z', '2026-12-01T00:00'],
    ['2026-12-01T03:00:00Z', '2026-11-30T22:00'],
    ['2027-01-01T04:59:00Z', '2026-12-31T23:59'],
    ['2026-12-01T00:00:00-05:00', '2026-12-01T00:00'],
  ])('la fecha del servidor %s se muestra como %s en hora de Lima', async (iso, local) => {
    promoBackend({ promotion: promoDetail({ starts_at: iso }) });
    const { doc } = await open();
    expect(field(doc, 'starts_at')?.getAttribute('value')).toBe(local);
  });

  test('un reloj de la promoción que quedó fuera de los 48 se conserva marcado en la lista', async () => {
    promoBackend({ promotion: promoDetail({ products: [promoProduct(), promoProduct({ id: OUTSIDE_ID, sku: 'DEMO-FUERA', name: 'Reloj fuera de la lista' })], product_count: TWO }) });
    const { doc, html } = await open();
    expect(checkedIds(doc)).toContain(OUTSIDE_ID);
    expect(html).toContain('Reloj fuera de la lista');
  });

  test('un reloj en borrador del selector lleva su etiqueta «Borrador»', async () => {
    promoBackend();
    const { html } = await open();
    expect(html).toContain('Borrador');
  });

  test('ida y vuelta: guardar el formulario sin tocarlo envía exactamente lo que había (fechas incluidas)', async () => {
    const be = promoBackend();
    const entries = await loaded(be);
    const { res } = await post(entries);
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(patchBody(be)).toEqual({
      name: 'Temporada de otoño', kind: 'percent', percent_off: PERCENT, amount_off: null, scope: 'products', product_ids: [PRODUCT_A, PRODUCT_B], category_id: null,
      starts_at: STARTS_UTC, ends_at: '2026-12-31T04:59:00Z',
    });
  });

  test.each([
    ['monto fijo con categoría', FIXED_CATEGORY, { kind: 'fixed_amount', percent_off: null, amount_off: { amount: AMOUNT_CENTS, currency: 'PEN' }, scope: 'category', product_ids: null, category_id: CATEGORY_ID }],
    ['porcentaje en todo el catálogo', CATALOG_WIDE, { kind: 'percent', percent_off: PERCENT, amount_off: null, scope: 'catalog', product_ids: null, category_id: null }],
  ])('ida y vuelta de %s', async (_n, promotion, expected) => {
    const be = promoBackend({ promotion });
    const { res } = await post(await loaded(be));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(patchBody(be)).toMatchObject(expected);
  });
});

describe('GET · panel de estado, aviso y «Precios hoy»', () => {
  test('promoción activa: aviso warning de que los cambios se aplican ya; desactivada: sin aviso', async () => {
    promoBackend({ promotion: ACTIVE });
    const active = await open();
    expect(active.doc.querySelectorAll('[data-tone="warning"]')).toHaveLength(ONE);
    promoBackend({ promotion: promoDetail({ status: 'inactive', is_active: false }) });
    const inactive = await open();
    expect(inactive.doc.querySelectorAll('[data-tone="warning"]')).toHaveLength(NONE);
  });

  test.each([
    ['active', true, 'Desactivar'],
    ['scheduled', true, 'Desactivar'],
    ['expired', true, 'Desactivar'],
    ['inactive', false, 'Activar'],
    ['active', false, 'Activar'],
  ])('estado %s con is_active=%s: el botón principal es «%s» (depende solo de is_active) y el estado sale del servidor', async (status, isActive, label) => {
    promoBackend({ promotion: promoDetail({ status, is_active: isActive }) });
    const { doc } = await open();
    const aside = panel(doc);
    const names = [...aside.querySelectorAll('button')].map((b) => textOf(b));
    expect(names).toContain(label);
    expect(names).not.toContain(label === 'Activar' ? 'Desactivar' : 'Activar');
    expect(textOf(aside)).toContain(PROMOTION_STATUS_LABEL[status as keyof typeof PROMOTION_STATUS_LABEL]);
  });

  test('«Activar» es un formulario POST directo a la propia ruta con intent=activate y sin diálogo', async () => {
    promoBackend({ promotion: promoDetail({ status: 'inactive', is_active: false }) });
    const { doc } = await open();
    const form = [...panel(doc).querySelectorAll('form')].find((f) => f.querySelector('input[name="intent"][value="activate"]')) as HTMLFormElement;
    expect(form.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(form.getAttribute('action')).toBe(HERE);
    expect(textOf(form.querySelector('button[type="submit"]'))).toBe('Activar');
    expect(doc.querySelectorAll('dialog')).toHaveLength(NONE);
  });

  test('«Desactivar» abre un diálogo de confirmación: el botón no envía nada y el POST vive dentro del <dialog> cerrado', async () => {
    const be = promoBackend({ promotion: ACTIVE });
    const { doc } = await open();
    const trigger = [...panel(doc).querySelectorAll('button')].find((b) => textOf(b) === 'Desactivar') as Element;
    expect(trigger.getAttribute('type')).toBe('button');
    expect(trigger.getAttribute('command')).toBe('show-modal');
    const dialog = doc.querySelector(`dialog[id="${trigger.getAttribute('commandfor')}"]`) as Element;
    expect(dialog).not.toBeNull();
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy();
    const form = dialog.querySelector('form') as HTMLFormElement;
    expect(form.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(form.getAttribute('action')).toBe(HERE);
    expect(form.querySelector('input[name="intent"][value="deactivate"]')).not.toBeNull();
    const text = textOf(dialog);
    expect(text).toContain('Desactivar promoción');
    expect(text).toContain('pedidos ya creados no cambian');
    // Todo formulario que desactiva está dentro del diálogo (o del respaldo sin JavaScript): nunca suelto en la página.
    [...doc.querySelectorAll('form')]
      .filter((f) => f.querySelector('input[name="intent"][value="deactivate"]'))
      .forEach((f) => expect(f.closest('dialog') ?? f.closest('noscript')).not.toBeNull());
    expect(be.writes()).toHaveLength(NONE);
  });

  test('«Precios hoy» muestra list_price y price tal como llegan del servidor, sin restas ni porcentajes en el cliente', async () => {
    promoBackend({
      promotion: promoDetail({ products: [promoProduct({ list_price: { amount: LIST_PRICE, currency: 'PEN' }, price: { amount: ODD_PRICE, currency: 'PEN' } })], product_count: ONE }),
    });
    const { doc } = await open();
    const aside = textOf(panel(doc));
    expect(aside).toContain('Precios hoy');
    expect(aside).toContain(shown(LIST_PRICE));
    expect(aside).toContain(shown(ODD_PRICE));
    // El 15 % de 12,500.00 sería 10,625.00: esa cifra no la calcula nadie en el cliente.
    expect(aside).not.toContain(shown(LIST_PRICE - (LIST_PRICE * PERCENT) / CENTS_PER_SOL));
    expect(aside).toContain('Heritage 38');
  });

  test.each([['categoría', FIXED_CATEGORY], ['catálogo', CATALOG_WIDE]])('«Precios hoy» solo existe con alcance «relojes» (no con %s)', async (_n, promotion) => {
    promoBackend({ promotion });
    const { doc } = await open();
    expect(textOf(panel(doc))).not.toContain('Precios hoy');
  });

  test('una promoción vencida lleva la nota de PROMOTIONS-R8: se edita la fecha de fin; una activa no', async () => {
    promoBackend({ promotion: promoDetail({ status: 'expired', is_active: true }) });
    expect((await open()).html).toContain('edita la fecha de fin');
    promoBackend({ promotion: ACTIVE });
    expect((await open()).html).not.toContain('edita la fecha de fin');
  });

  test('el nombre hostil se pinta como texto: sin <script> ni <img> como elementos y el valor del campo intacto', async () => {
    promoBackend({ promotion: promoDetail({ name: HOSTILE }) });
    const { doc, html } = await open();
    expect([...doc.querySelectorAll('script')].filter((e) => (e.textContent ?? '').includes('__pwned'))).toHaveLength(NONE);
    expect(doc.querySelectorAll('img[src="x"]')).toHaveLength(NONE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe(HOSTILE);
    expect(html).not.toContain('<script>window.__pwned=1</script></');
  });
});

describe('GET · acceso y errores', () => {
  test.each(BAD_IDS)('promotion_id %j no es un UUID: 404 sin ninguna llamada al backend', async (id) => {
    const be = promoBackend();
    const { res, doc } = await open({}, id);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.promotions()).toHaveLength(NONE);
    expect(be.catalog()).toHaveLength(NONE);
    expect(formOf(doc)).toBeUndefined();
  });

  test('un UUID válido que no existe: 404 sin formulario ni trazas', async () => {
    promoBackend({ promotion: null });
    const { res, doc, html } = await open();
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(formOf(doc)).toBeUndefined();
    noLeaks(html);
  });

  test('sin sesión (red de seguridad): 302 al ingreso y ninguna llamada', async () => {
    const be = promoBackend();
    const { res } = await open({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(HERE)}`);
    expect(be.calls).toHaveLength(NONE);
  });

  test('un cliente (rol ≠ admin): 403 «Sin permiso», sin leer la promoción ni mostrar sus datos', async () => {
    const be = promoBackend({ role: 'customer' });
    const { res, doc, html } = await open();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.promotions()).toHaveLength(NONE);
    expect(be.catalog()).toHaveLength(NONE);
    expect(formOf(doc)).toBeUndefined();
    expect(html).not.toContain('Temporada de otoño');
  });

  test('/identity/me 401: cierra la sesión local y 302 al ingreso', async () => {
    promoBackend({ override: (c) => (c.path === '/identity/me' ? apiError(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await open();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toContain('/ingresar?next=');
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE])('/identity/me %i: 503 sin formulario ni trazas', async (status) => {
    promoBackend({ override: (c) => (c.path === '/identity/me' ? apiError(status, 'internal_error') : undefined) });
    const { res, doc, html } = await open();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(formOf(doc)).toBeUndefined();
    noLeaks(html);
  });

  test.each([
    ['la promoción 401', PROMO_PATH, ST.UNAUTHORIZED, ST.FOUND],
    ['la promoción 403', PROMO_PATH, ST.FORBIDDEN, ST.FORBIDDEN],
    ['la promoción 404', PROMO_PATH, ST.NOT_FOUND, ST.NOT_FOUND],
    ['la promoción 500', PROMO_PATH, ST.SERVER_ERROR, ST.UNAVAILABLE],
    ['las categorías 500', '/catalog/admin/categories', ST.SERVER_ERROR, ST.UNAVAILABLE],
    ['los relojes 500', '/catalog/admin/products', ST.SERVER_ERROR, ST.UNAVAILABLE],
    ['los relojes 403', '/catalog/admin/products', ST.FORBIDDEN, ST.FORBIDDEN],
  ])('lectura: %s → página %i y sin formulario ni trazas', async (_n, path, status, expected) => {
    promoBackend({ override: (c) => (c.method === 'GET' && c.path === path ? apiError(status, 'x') : undefined) });
    const { res, doc, html } = await open();
    expect(res.status).toBe(expected);
    expect(formOf(doc)).toBeUndefined();
    noLeaks(html);
  });

  test.each([['null', 'null'], ['sin products', JSON.stringify({ ...ACTIVE, products: undefined })], ['kind desconocido', JSON.stringify({ ...ACTIVE, kind: 'otro' })]])(
    'la promoción responde 200 con una forma inesperada (%s): 503, nunca 500 ni formulario',
    async (_n, body) => {
      promoBackend({ override: (c) => (c.method === 'GET' && c.path === PROMO_PATH ? new Response(body, { status: ST.OK, headers: { 'content-type': 'application/json' } }) : undefined) });
      const { res, doc } = await open();
      expect(res.status).toBe(ST.UNAVAILABLE);
      expect(formOf(doc)).toBeUndefined();
    },
  );

  test('ninguna mutación por GET: ni intent ni parámetros que imiten campos', async () => {
    const be = promoBackend();
    const { doc } = await open({ query: '?intent=deactivate&name=HACK&kind=fixed_amount&ok=guardada' });
    expect(be.writes()).toHaveLength(NONE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Temporada de otoño');
  });
});

describe('POST · guardar: PATCH completo con el conjunto coherente', () => {
  test.each(CROSSES)('%s × %s en una promoción de porcentaje y relojes: un solo PATCH con el cuerpo exacto y 303 a la lista con ?ok=guardada', async (kind, scope) => {
    const be = promoBackend();
    const { res } = await post(entriesFor(kind, scope));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`${LIST}?ok=guardada`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(writes(be)).toHaveLength(ONE);
    const call = be.patches()[NONE];
    expect(call.path).toBe(PROMO_PATH);
    expect(call.auth?.startsWith('Bearer ')).toBe(true);
    expect(call.body).toEqual(expectedBody(kind, scope));
    expect(call.raw).not.toContain('NaN');
  });

  test.each(CROSSES)('%s × %s: el cuerpo nunca lleva status, is_active, product_count, precios ni id', async (kind, scope) => {
    const be = promoBackend();
    await post(entriesFor(kind, scope));
    const keys = Object.keys(patchBody(be) as object);
    SERVER_FIELDS.forEach((k) => expect(keys, k).not.toContain(k));
    expect(keys.sort()).toEqual(['amount_off', 'category_id', 'ends_at', 'kind', 'name', 'percent_off', 'product_ids', 'scope', 'starts_at']);
  });

  test('cambiar de porcentaje+relojes a monto+categoría envía el valor nuevo y null explícito en lo que sobra (H-P4)', async () => {
    const be = promoBackend();
    await post(entriesFor('fixed_amount', 'category', { category_id: OTHER_CATEGORY_ID }));
    const raw = be.patches()[NONE].raw ?? '';
    expect(raw).toContain('"percent_off":null');
    expect(raw).toContain('"product_ids":null');
    expect(patchBody(be)).toMatchObject({ percent_off: null, product_ids: null, category_id: OTHER_CATEGORY_ID, amount_off: { amount: AMOUNT_CENTS, currency: 'PEN' } });
  });

  test('cambiar de relojes a «Todo el catálogo» ignora los relojes que seguían marcados y manda product_ids y category_id null', async () => {
    const be = promoBackend();
    await post(entriesFor('percent', 'catalog', { product_ids: [PRODUCT_A, PRODUCT_B], category_id: CATEGORY_ID }));
    expect(patchBody(be)).toMatchObject({ scope: 'catalog', product_ids: null, category_id: null });
  });

  test('las fechas se convierten de hora de Lima a UTC (+5 h), también al cambiar de día', async () => {
    const be = promoBackend();
    await post(entriesFor('percent', 'catalog', { starts_at: '2026-12-31T20:30', ends_at: '2027-01-01T00:00' }));
    expect(patchBody(be)).toMatchObject({ starts_at: '2027-01-01T01:30:00Z', ends_at: '2027-01-01T05:00:00Z' });
  });

  test('la identidad de la promoción sale de la URL: un id o promotion_id en el cuerpo no cambia la ruta ni viaja', async () => {
    const be = promoBackend();
    await post([...entriesFor('percent', 'catalog'), ['id', OUTSIDE_ID], ['promotion_id', OUTSIDE_ID], ['user_id', 'otro'], ['status', 'active'], ['is_active', 'true']]);
    const call = be.patches()[NONE];
    expect(call.path).toBe(PROMO_PATH);
    expect(call.raw).not.toContain(OUTSIDE_ID);
    expect(call.raw).not.toContain('otro');
    expect(writes(be)).toHaveLength(ONE);
  });

  test.each([['0'], ['91'], ['15.5'], [''], ['abc']])('porcentaje %j: 422 en el campo, ningún PATCH y la página conserva el panel de estado', async (value) => {
    const be = promoBackend();
    const { res, doc } = await post(entriesFor('percent', 'catalog', { percent_off: value }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(writes(be)).toHaveLength(NONE);
    expect(isInvalid(doc, 'percent_off')).toBe(true);
    expect(describedText(doc, field(doc, 'percent_off')).length).toBeGreaterThan(NONE);
    expect(textOf(panel(doc))).toContain('Desactivar');
  });

  test('con errores locales lo escrito se conserva: nombre, relojes elegidos, alcance y fechas; el resumen lleva role="alert"', async () => {
    promoBackend();
    const { res, doc } = await post(entriesFor('percent', 'products', { name: 'Conservado QA', percent_off: '95', product_ids: [PRODUCT_B], starts_at: '2026-12-05T08:30' }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Conservado QA');
    expect(checkedIds(doc)).toEqual([PRODUCT_B]);
    expect(radioChecked(doc, 'scope')).toBe('products');
    expect(field(doc, 'starts_at')?.getAttribute('value')).toBe('2026-12-05T08:30');
    expect(alertText(doc)).toContain('Revisa los campos marcados');
  });

  test('«relojes» sin ninguno marcado y nombre vacío: ambos errores y ningún PATCH', async () => {
    const be = promoBackend();
    const { res, doc } = await post(entriesFor('percent', 'products', { name: '', product_ids: [] }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(be.patches()).toHaveLength(NONE);
    expect(isInvalid(doc, 'name')).toBe(true);
    expect(checkboxes(doc).length).toBeGreaterThan(NONE);
  });

  test.each([
    ['name', 'percent', 'catalog'],
    ['percent_off', 'percent', 'catalog'],
    ['amount_off', 'fixed_amount', 'catalog'],
    ['category_id', 'percent', 'category'],
    ['starts_at', 'percent', 'catalog'],
    ['ends_at', 'percent', 'catalog'],
  ] as const)('422 del backend con loc body.%s: estado 422, campo marcado con texto en español, lo escrito conservado y sin el msg del servidor', async (loc, kind, scope) => {
    promoBackend({ override: (c) => (c.method === 'PATCH' ? validation({ loc: ['body', loc], type: 'value_error' }) : undefined) });
    const { res, doc, html } = await post(entriesFor(kind, scope, { name: 'Conservado QA' }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(isInvalid(doc, loc)).toBe(true);
    expect(describedText(doc, field(doc, loc)).length).toBeGreaterThan(NONE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Conservado QA');
    noLeaks(html);
    expect(alertText(doc).length).toBeGreaterThan(NONE);
  });

  test('422 por product_ids: el selector de relojes marcado y la selección conservada', async () => {
    promoBackend({ override: (c) => (c.method === 'PATCH' ? validation({ loc: ['body', 'product_ids'], type: 'reference_not_found' }) : undefined) });
    const { res, doc } = await post(entriesFor('percent', 'products'));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(checkedIds(doc).sort()).toEqual([PRODUCT_A, PRODUCT_B].sort());
  });

  test('422 sin detalles o con una ubicación desconocida: sigue siendo 422 con mensaje de formulario, nunca un 500', async () => {
    await inSequence([validation({ loc: ['body', 'campo_nuevo'], type: 'x' }), apiError(ST.UNPROCESSABLE, 'validation_error', null)], async (reply) => {
      promoBackend({ override: (c) => (c.method === 'PATCH' ? reply : undefined) });
      const { res, doc, html } = await post(entriesFor('percent', 'catalog'));
      expect(res.status).toBe(ST.UNPROCESSABLE);
      expect(alertText(doc).length).toBeGreaterThan(NONE);
      noLeaks(html);
    });
  });

  test.each([ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE])('el PATCH responde %i: 503 «no disponible», valores conservados y sin trazas', async (status) => {
    promoBackend({ override: (c) => (c.method === 'PATCH' ? apiError(status, 'internal_error') : undefined) });
    const { res, doc, html } = await post(entriesFor('percent', 'catalog', { name: 'Conservado QA' }));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(alertText(doc).toLowerCase()).toContain('disponible');
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Conservado QA');
    noLeaks(html);
  });

  test('fallo de red al guardar: 503, no un 500', async () => {
    promoBackend({
      override: (c) => {
        if (c.method === 'PATCH') throw new TypeError('fetch failed');
        return undefined;
      },
    });
    const { res, html } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(ST.UNAVAILABLE);
    noLeaks(html);
  });

  test('401 al guardar: cierra la sesión local y 302 al ingreso', async () => {
    promoBackend({ override: (c) => (c.method === 'PATCH' ? apiError(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(ST.FOUND);
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([[ST.FORBIDDEN], [ST.NOT_FOUND]])('el PATCH responde %i (rol retirado o promoción borrada): respuesta de la guardia con ese estado, no un 500', async (status) => {
    promoBackend({ override: (c) => (c.method === 'PATCH' ? apiError(status, 'x') : undefined) });
    const { res, html } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(status);
    noLeaks(html);
  });

  test('el nombre hostil de un envío con error se pinta como texto', async () => {
    promoBackend();
    const { doc } = await post(entriesFor('percent', 'catalog', { name: HOSTILE, percent_off: '99' }));
    expect([...doc.querySelectorAll('script')].filter((e) => (e.textContent ?? '').includes('__pwned'))).toHaveLength(NONE);
    expect(doc.querySelectorAll('img[src="x"]')).toHaveLength(NONE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe(HOSTILE);
  });
});

describe('POST · activar y desactivar', () => {
  test('desactivar: un único POST …/deactivate sin cuerpo, sin PATCH, y 303 a la lista con ?ok=desactivada (no-store)', async () => {
    const be = promoBackend();
    const { res } = await post(intent('deactivate'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`${LIST}?ok=desactivada`);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(writes(be)).toHaveLength(ONE);
    expect(be.actions()[NONE]).toMatchObject({ method: 'POST', path: `${PROMO_PATH}/deactivate`, body: null, raw: null });
    expect(be.actions()[NONE].auth?.startsWith('Bearer ')).toBe(true);
    expect(be.patches()).toHaveLength(NONE);
  });

  test('activar: un único POST …/activate sin cuerpo y 303 a la lista con ?ok=activada', async () => {
    const be = promoBackend({ promotion: promoDetail({ status: 'inactive', is_active: false }) });
    const { res } = await post(intent('activate'));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(`${LIST}?ok=activada`);
    expect(writes(be)).toHaveLength(ONE);
    expect(be.actions()[NONE]).toMatchObject({ method: 'POST', path: `${PROMO_PATH}/activate`, body: null });
  });

  test('repetir la acción no falla: desactivar dos veces (el servidor responde 200) redirige las dos', async () => {
    const be = promoBackend();
    const first = await post(intent('deactivate'));
    const second = await post(intent('deactivate'));
    expect([first.res.status, second.res.status]).toEqual([ST.SEE_OTHER, ST.SEE_OTHER]);
    expect(be.actions()).toHaveLength(TWO);
    const again = await post(intent('activate'));
    const twice = await post(intent('activate'));
    expect([again.res.status, twice.res.status]).toEqual([ST.SEE_OTHER, ST.SEE_OTHER]);
  });

  test('la acción solo depende de intent: el resto del formulario que viaje con ella no guarda nada', async () => {
    const be = promoBackend();
    const { res } = await post([...entriesFor('fixed_amount', 'catalog', { name: 'Intento de cambio', intent: undefined }), ...intent('deactivate')]);
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.patches()).toHaveLength(NONE);
    expect(be.actions()).toHaveLength(ONE);
    expect(be.actions()[NONE].raw).toBeNull();
  });

  test.each([[''], ['delete'], ['SAVE'], ['activate,deactivate'], ['__proto__'], ['publish']])('intent %j desconocido: 4xx y ninguna escritura', async (value) => {
    const be = promoBackend();
    const { res } = await post([['intent', value]]);
    expect(res.status).toBeGreaterThanOrEqual(ERROR_FLOOR);
    expect(res.status).toBeLessThan(ERROR_CEIL);
    expect(writes(be)).toHaveLength(NONE);
  });

  test('sin intent: 4xx y ninguna escritura (aunque el cuerpo parezca un formulario válido)', async () => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog').filter(([k]) => k !== 'intent'));
    expect(res.status).toBeGreaterThanOrEqual(ERROR_FLOOR);
    expect(isRedirect(res)).toBe(false);
    expect(writes(be)).toHaveLength(NONE);
  });

  test.each([['deactivate'], ['activate']])('%s con 404 (la promoción ya no existe): 404 real, no 500', async (value) => {
    promoBackend({ override: (c) => (c.method === 'POST' && c.path.endsWith(`/${value}`) ? apiError(ST.NOT_FOUND, 'not_found') : undefined) });
    const { res } = await post(intent(value));
    expect(res.status).toBe(ST.NOT_FOUND);
  });

  test.each([['deactivate'], ['activate']])('%s con 401: cierra la sesión local y 302 al ingreso', async (value) => {
    promoBackend({ override: (c) => (c.method === 'POST' && c.path.endsWith(`/${value}`) ? apiError(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await post(intent(value));
    expect(res.status).toBe(ST.FOUND);
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([['deactivate'], ['activate']])('%s con 403 (rol retirado): 403 «Sin permiso»', async (value) => {
    promoBackend({ override: (c) => (c.method === 'POST' && c.path.endsWith(`/${value}`) ? apiError(ST.FORBIDDEN, 'forbidden') : undefined) });
    const { res } = await post(intent(value));
    expect(res.status).toBe(ST.FORBIDDEN);
  });

  test.each([[ST.SERVER_ERROR], [ST.UNAVAILABLE]])('desactivar con %i: no redirige, la página sigue con su formulario y un aviso sin trazas', async (status) => {
    promoBackend({ override: (c) => (c.method === 'POST' && c.path.endsWith('/deactivate') ? apiError(status, 'internal_error') : undefined) });
    const { res, doc, html } = await post(intent('deactivate'));
    expect(isRedirect(res)).toBe(false);
    expect(res.status).toBeGreaterThanOrEqual(ERROR_FLOOR);
    expect(res.status).toBeLessThan(ERROR_CEIL);
    expect(formOf(doc)).toBeDefined();
    expect(alertText(doc).length).toBeGreaterThan(NONE);
    noLeaks(html);
  });

  test('fallo de red al activar: no redirige, aviso y sin trazas', async () => {
    promoBackend({
      promotion: promoDetail({ status: 'inactive', is_active: false }),
      override: (c) => {
        if (c.method === 'POST' && c.path.endsWith('/activate')) throw new TypeError('fetch failed');
        return undefined;
      },
    });
    const { res, html } = await post(intent('activate'));
    expect(isRedirect(res)).toBe(false);
    expect(res.status).toBeGreaterThanOrEqual(ERROR_FLOOR);
    noLeaks(html);
  });

  test('una respuesta 200 con forma inesperada al desactivar no es un éxito: no redirige', async () => {
    promoBackend({ override: (c) => (c.method === 'POST' && c.path.endsWith('/deactivate') ? new Response('null', { status: ST.OK, headers: { 'content-type': 'application/json' } }) : undefined) });
    const { res } = await post(intent('deactivate'));
    expect(isRedirect(res)).toBe(false);
  });
});

describe('POST · seguridad de la petición', () => {
  const ACTIONS: [string, Entry[]][] = [['guardar', entriesFor('percent', 'catalog')], ['desactivar', intent('deactivate')], ['activar', intent('activate')]];

  test.each(FOREIGN_ORIGINS.flatMap((o) => ACTIONS.map(([n, e]): [string, string, Entry[]] => [n, o, e])))('%s con Origin %s → 403 sin tocar el backend', async (_n, origin, entries) => {
    const be = promoBackend();
    const { res } = await post(entries, { origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test.each(ACTIONS)('%s sin cabecera Origin → 403 sin tocar el backend', async (_n, entries) => {
    const be = promoBackend();
    const { res } = await post(entries, { origin: null });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each([
    ['JSON', 'application/json', '{"intent":"deactivate"}'],
    ['texto plano', 'text/plain', 'intent=deactivate'],
    ['multipart roto', 'multipart/form-data; boundary=zzz', 'no es multipart'],
  ])('un cuerpo que no es formulario (%s) → 415 y ninguna escritura', async (_n, contentType, rawBody) => {
    const be = promoBackend();
    const { res } = await open({ method: 'POST', rawBody, contentType });
    expect(res.status).toBe(ST.UNSUPPORTED_MEDIA);
    expect(writes(be)).toHaveLength(NONE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test.each(ACTIONS)('un cliente que envía «%s»: 403 y ninguna escritura ni lectura de la promoción', async (_n, entries) => {
    const be = promoBackend({ role: 'customer' });
    const { res } = await post(entries);
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(writes(be)).toHaveLength(NONE);
    expect(be.promotions()).toHaveLength(NONE);
  });

  test.each(ACTIONS)('«%s» sin sesión (red de seguridad): 302 y ninguna llamada', async (_n, entries) => {
    const be = promoBackend();
    const { res } = await post(entries, { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each(BAD_IDS)('POST con promotion_id %j que no es UUID: 404 y ninguna llamada', async (id) => {
    const be = promoBackend();
    const { res } = await post(intent('deactivate'), {}, id);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(be.promotions()).toHaveLength(NONE);
    expect(be.catalog()).toHaveLength(NONE);
    expect(writes(be)).toHaveLength(NONE);
  });

  test.each(ACTIONS)('«%s» sobre una promoción que no existe: 404 y ninguna escritura', async (_n, entries) => {
    const be = promoBackend({ promotion: null });
    const { res } = await post(entries);
    expect(res.status).toBe(ST.NOT_FOUND);
    expect(writes(be)).toHaveLength(NONE);
  });

  test('la redirección nunca depende de lo que envía el cliente: siempre a la lista, relativa y fija', async () => {
    promoBackend();
    const { res } = await post([...entriesFor('percent', 'catalog'), ['next', 'https://evil.example'], ['redirect', 'https://evil.example'], ['ok', 'otra']]);
    expect(res.headers.get('location')).toBe(`${LIST}?ok=guardada`);
  });
});
