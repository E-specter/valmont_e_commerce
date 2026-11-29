import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Nueva from '../../src/pages/admin/promociones/nueva.astro';
import { MSG_FIELD_REQUIRED, MSG_FIELD_TOO_LONG } from '../../src/lib/admin/messages';
import {
  MSG_PROMO_AMOUNT, MSG_PROMO_CATEGORY_REQUIRED, MSG_PROMO_DATE, MSG_PROMO_PERCENT_RANGE, MSG_PROMO_PRODUCTS_MAX, MSG_PROMO_PRODUCTS_REQUIRED,
} from '../../src/lib/admin/promotions';
import { inSequence } from '../helpers/t129';
import { ST, alertText, describedText, isRedirect, openPage, supabaseMock, type Init, type SupabaseMock } from '../helpers/t147-pages';
import {
  CATEGORIES, CATEGORY_ID, DRAFT_ID, HOSTILE, LEAKS, NO_STORE, OTHER_CATEGORY_ID, PRODUCT_A, PRODUCT_B,
  AMOUNT_CENTS, AMOUNT_TEXT, CROSSES, KINDS, PERCENT, SCOPES, SERVER_FIELDS, STARTS_LOCAL, apiError, checkboxes, checkedIds, entriesFor, expectedBody, field, formOf, groupOf, isInvalid, promoBackend, radioChecked,
  radioValues, textOf, uuids, validation, watches, type Entry, type Kind, type Scope,
} from '../helpers/t216';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-216 · `GET|POST /admin/promociones/nueva` con la Container API, un `fetch` falso como backend (identity, catalog y promotions) y Supabase simulado.
// La guardia del middleware (T-126) no corre aquí: se prueba la página por sí sola y, de extremo a extremo, en el E2E.
// Tras el alta el servidor redirige a la lista con `?ok=creada` (la lista es de T-214): aquí se comprueba solo la redirección.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const MAX_NAME = 120;
const MAX_IDS = 100;
const FORM_LIMIT = 48;
const PATH = '/admin/promociones/nueva';
const OK_LOCATION = '/admin/promociones?ok=creada';
const MAX_PERCENT = 90;
const MID_PERCENT = 45;
const CENTS_1250 = 125000;
const CENTS_1250_5 = 125050;
const CREATED = 201;
const FOREIGN_ORIGINS = ['https://evil.example', 'null', 'http://localhost:4322', 'http://localhost:4321.evil.example', 'http://127.0.0.1:4321', 'https://localhost:4321'];

let sb: SupabaseMock;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (init: Init = {}) => openPage(Nueva, PATH, sb, init);
const post = (entries: readonly Entry[], init: Init = {}) => open({ method: 'POST', entries, ...init });
const noLeaks = (html: string) => LEAKS.forEach((l) => expect(html, l).not.toContain(l));

describe('GET /admin/promociones/nueva', () => {
  test('200: un h1, noindex, no-store, formulario POST, tarjetas «Descuento», «Alcance» y «Vigencia» y la nota «Cómo se aplica»', async () => {
    promoBackend();
    const { res, doc, html } = await open();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(textOf(doc.querySelector('h1')).toLowerCase()).toContain('nueva promoción');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(formOf(doc).getAttribute('method')?.toLowerCase()).toBe('post');
    ['Descuento', 'Alcance', 'Vigencia', 'Cómo se aplica'].forEach((w) => expect(html, w).toContain(w));
    expect(doc.querySelectorAll('[role="alert"]')).toHaveLength(NONE);
    expect(formOf(doc).querySelectorAll('button[type="submit"]').length).toBeGreaterThan(NONE);
  });

  test('el tipo y el alcance son radios con los valores del contrato, dentro de un fieldset con legend; el selector de relojes también', async () => {
    promoBackend();
    const { doc } = await open();
    expect(radioValues(doc, 'kind').sort()).toEqual([...KINDS].sort());
    expect(radioValues(doc, 'scope').sort()).toEqual([...SCOPES].sort());
    [formOf(doc).querySelector('input[name="kind"]'), formOf(doc).querySelector('input[name="scope"]'), checkboxes(doc)[NONE]].forEach((el) => {
      const group = groupOf(el);
      expect(group, el?.getAttribute('name') ?? '').not.toBeNull();
      expect(textOf(group?.querySelector('legend')).length).toBeGreaterThan(NONE);
    });
  });

  test('«Todo el catálogo» es un alcance y solo se pinta el texto: no pide relojes ni categoría', async () => {
    promoBackend();
    const { html, doc } = await open();
    expect(html).toContain('Todo el catálogo');
    expect(radioValues(doc, 'scope')).toContain('catalog');
  });

  test('las fechas son campos datetime-local (hora de Lima) y cada control con nombre tiene su etiqueta', async () => {
    promoBackend();
    const { doc, html } = await open();
    ['starts_at', 'ends_at'].forEach((n) => expect(field(doc, n)?.getAttribute('type'), n).toBe('datetime-local'));
    expect(html).toContain('Lima');
    ['name', 'percent_off', 'amount_off', 'category_id', 'starts_at', 'ends_at'].forEach((n) => {
      const el = field(doc, n) as Element;
      const id = el.getAttribute('id') ?? '';
      expect(id, n).not.toBe('');
      expect(textOf(doc.querySelector(`label[for="${id}"]`)).length, n).toBeGreaterThan(NONE);
    });
  });

  test('el campo de valor cambia con el tipo: «Porcentaje (1 a 90)» y «Monto (S/)»', async () => {
    promoBackend();
    const { html } = await open();
    expect(html).toContain('Porcentaje (1 a 90)');
    expect(html).toContain('Monto (S/)');
  });

  test('los relojes y las categorías salen del backend con el Bearer: relojes con page_size=48 y un borrador con su etiqueta', async () => {
    const be = promoBackend();
    const { doc, html } = await open();
    const list = be.calls.find((c) => c.path === '/catalog/admin/products');
    expect(list?.query.page_size).toBe(String(FORM_LIMIT));
    expect(be.calls.find((c) => c.path === '/catalog/admin/categories')).toBeDefined();
    expect(be.calls.every((c) => c.auth?.startsWith('Bearer '))).toBe(true);
    expect(checkboxes(doc)).toHaveLength(FORM_LIMIT);
    expect(checkboxes(doc).map((c) => c.getAttribute('value'))).toEqual(expect.arrayContaining([PRODUCT_A, PRODUCT_B, DRAFT_ID]));
    const options = [...(field(doc, 'category_id') as Element).querySelectorAll('option')].map((o) => o.getAttribute('value'));
    expect(options).toEqual(expect.arrayContaining(CATEGORIES.map((c) => c.id)));
    expect(html).toContain('Borrador');
    expect(be.writes()).toHaveLength(NONE);
    expect(be.promotions()).toHaveLength(NONE);
  });

  test('más de 48 relojes: solo se muestran los 48 que sirvió el backend y el recuento arranca en 0 con aria-live', async () => {
    const be = promoBackend({ products: watches(FORM_LIMIT + TWO).concat(watches(TWO)) });
    const { doc } = await open();
    expect(be.calls.find((c) => c.path === '/catalog/admin/products')?.query.page_size).toBe(String(FORM_LIMIT));
    expect(checkboxes(doc)).toHaveLength(FORM_LIMIT);
    expect(checkedIds(doc)).toEqual([]);
    const live = [...doc.querySelectorAll('[aria-live]')].find((e) => textOf(e).includes('seleccionad'));
    expect(live?.getAttribute('aria-live')).toBe('polite');
  });

  test('ninguna mutación por GET: ni intent ni parámetros que imiten campos escriben o rellenan el formulario', async () => {
    const be = promoBackend();
    const { doc } = await open({ query: '?intent=save&name=HACK&kind=fixed_amount&scope=catalog&ok=creada' });
    expect(be.writes()).toHaveLength(NONE);
    expect(be.promotions()).toHaveLength(NONE);
    expect((field(doc, 'name') as Element).getAttribute('value') ?? '').toBe('');
  });

  test('sin sesión (red de seguridad): 302 al ingreso y ninguna llamada', async () => {
    const be = promoBackend();
    const { res } = await open({ session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(PATH)}`);
    expect(be.calls).toHaveLength(NONE);
  });

  test('un cliente (rol ≠ admin): 403 «Sin permiso», sin tocar catálogo ni promociones y sin formulario', async () => {
    const be = promoBackend({ role: 'customer' });
    const { res, doc, html } = await open();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.catalog()).toHaveLength(NONE);
    expect(be.promotions()).toHaveLength(NONE);
    expect(formOf(doc)).toBeUndefined();
    expect(html).not.toContain('Crear promoción');
  });

  test('/identity/me 401: cierra la sesión local y 302 al ingreso con `next`', async () => {
    promoBackend({ override: (c) => (c.path === '/identity/me' ? apiError(ST.UNAUTHORIZED, 'unauthenticated') : undefined) });
    const { res } = await open();
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toContain('/ingresar?next=');
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE])('/identity/me %i: 503 «no disponible», sin formulario ni trazas', async (status) => {
    promoBackend({ override: (c) => (c.path === '/identity/me' ? apiError(status, 'internal_error') : undefined) });
    const { res, doc, html } = await open();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(formOf(doc)).toBeUndefined();
    noLeaks(html);
  });

  test.each([
    ['categorías 500', '/catalog/admin/categories', ST.SERVER_ERROR, ST.UNAVAILABLE],
    ['categorías 403', '/catalog/admin/categories', ST.FORBIDDEN, ST.FORBIDDEN],
    ['relojes 500', '/catalog/admin/products', ST.SERVER_ERROR, ST.UNAVAILABLE],
    ['relojes 403', '/catalog/admin/products', ST.FORBIDDEN, ST.FORBIDDEN],
  ])('listas de apoyo: %s → página %i sin formulario ni trazas', async (_n, path, status, expected) => {
    promoBackend({ override: (c) => (c.path === path ? apiError(status, 'x') : undefined) });
    const { res, doc, html } = await open();
    expect(res.status).toBe(expected);
    expect(formOf(doc)).toBeUndefined();
    noLeaks(html);
  });

  test('la lista de relojes con una forma inesperada (200 con null) es 503, nunca 500', async () => {
    promoBackend({ override: (c) => (c.path === '/catalog/admin/products' ? new Response('null', { status: ST.OK, headers: { 'content-type': 'application/json' } }) : undefined) });
    const { res, doc } = await open();
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(formOf(doc)).toBeUndefined();
  });
});

describe('POST · alta: el cuerpo exacto de los 6 cruces tipo × alcance', () => {
  test.each(CROSSES)('%s × %s: un solo POST /promotions/admin/promotions con el conjunto coherente (null explícito en lo que sobra) y 303 a la lista con ?ok=creada', async (kind, scope) => {
    const be = promoBackend();
    const { res } = await post(entriesFor(kind, scope));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(res.headers.get('location')).toBe(OK_LOCATION);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
    expect(be.writes()).toHaveLength(ONE);
    const call = be.posts()[NONE];
    expect(call.method).toBe('POST');
    expect(call.auth?.startsWith('Bearer ')).toBe(true);
    expect(call.body).toEqual(expectedBody(kind, scope));
    expect(call.raw).not.toContain('NaN');
  });

  test.each(CROSSES)('%s × %s: el cuerpo nunca lleva status, is_active, product_count, precios ni id', async (kind, scope) => {
    const be = promoBackend();
    await post(entriesFor(kind, scope));
    const keys = Object.keys(be.posts()[NONE].body as object);
    SERVER_FIELDS.forEach((k) => expect(keys, k).not.toContain(k));
    expect(keys.sort()).toEqual(['amount_off', 'category_id', 'ends_at', 'kind', 'name', 'percent_off', 'product_ids', 'scope', 'starts_at']);
  });

  test('«Todo el catálogo» ignora los relojes y la categoría que quedaron marcados en el formulario: product_ids y category_id van null', async () => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog', { product_ids: [PRODUCT_A], category_id: CATEGORY_ID }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.posts()[NONE].body).toMatchObject({ scope: 'catalog', product_ids: null, category_id: null });
  });

  test('el tipo «monto fijo» ignora un porcentaje que quedó escrito, y «porcentaje» ignora el monto', async () => {
    const be = promoBackend();
    await post(entriesFor('fixed_amount', 'catalog', { percent_off: '50' }));
    await post(entriesFor('percent', 'catalog', { amount_off: '999' }));
    expect(be.posts()[NONE].body).toMatchObject({ kind: 'fixed_amount', percent_off: null, amount_off: { amount: AMOUNT_CENTS, currency: 'PEN' } });
    expect(be.posts()[ONE].body).toMatchObject({ kind: 'percent', percent_off: PERCENT, amount_off: null });
  });

  test.each([['1', ONE], ['90', MAX_PERCENT], ['45', MID_PERCENT]])('porcentaje "%s" es válido y viaja como el entero %i', async (text, value) => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog', { percent_off: text }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect((be.posts()[NONE].body as { percent_off: unknown }).percent_off).toBe(value);
  });

  test.each([[AMOUNT_TEXT, AMOUNT_CENTS], ['1250', CENTS_1250], ['1250.5', CENTS_1250_5], ['1250.50', CENTS_1250_5], ['0.01', ONE]])('monto "%s" → amount entero %i en céntimos, moneda PEN', async (text, cents) => {
    const be = promoBackend();
    const { res } = await post(entriesFor('fixed_amount', 'catalog', { amount_off: text }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect((be.posts()[NONE].body as { amount_off: unknown }).amount_off).toEqual({ amount: cents, currency: 'PEN' });
  });

  test('las fechas se escriben en hora de Lima y viajan en UTC (+5 h, sin segundos de más); el cambio de día y de año se respeta', async () => {
    const be = promoBackend();
    await post(entriesFor('percent', 'catalog', { starts_at: '2026-12-31T20:30', ends_at: '2027-01-01T00:00' }));
    expect(be.posts()[NONE].body).toMatchObject({ starts_at: '2027-01-01T01:30:00Z', ends_at: '2027-01-01T05:00:00Z' });
  });

  test('el nombre viaja recortado y como texto', async () => {
    const be = promoBackend();
    await post(entriesFor('percent', 'catalog', { name: `   ${HOSTILE}   ` }));
    expect((be.posts()[NONE].body as { name: string }).name).toBe(HOSTILE);
  });

  test('campos extra (status, is_active, id, price, product_count, user_id, role…) y claves ajenas se ignoran', async () => {
    const be = promoBackend();
    const extra: Entry[] = [...SERVER_FIELDS, 'user_id', 'role', '__proto__', 'constructor'].map((n): Entry => [n, 'published']);
    const { res } = await post([...entriesFor('percent', 'products'), ...extra]);
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.posts()[NONE].raw).not.toContain('published');
    expect(be.calls.every((c) => Boolean(c.auth))).toBe(true);
  });

  test('un nombre con el máximo de 120 caracteres se acepta', async () => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog', { name: 'N'.repeat(MAX_NAME) }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect((be.posts()[NONE].body as { name: string }).name).toHaveLength(MAX_NAME);
  });

  test('100 relojes distintos se aceptan y viajan en el orden elegido', async () => {
    const be = promoBackend();
    const ids = uuids(MAX_IDS);
    const { res } = await post(entriesFor('percent', 'products', { product_ids: ids }));
    expect(res.status).toBe(ST.SEE_OTHER);
    expect((be.posts()[NONE].body as { product_ids: string[] }).product_ids).toEqual(ids);
  });
});

describe('POST · alta: validación de formato junto al campo (sin llamar al backend)', () => {
  const rejected = async (entries: Entry[]) => {
    const be = promoBackend();
    const out = await post(entries);
    expect(out.res.status).toBe(ST.UNPROCESSABLE);
    expect(be.posts()).toHaveLength(NONE);
    expect(be.writes()).toHaveLength(NONE);
    return out;
  };

  test.each([['0'], ['91'], ['100'], ['15.5'], ['1e1'], ['-5'], [''], ['abc'], ['   ']])('porcentaje %j: 422 en el campo con su mensaje, sin POST', async (text) => {
    const { doc } = await rejected(entriesFor('percent', 'catalog', { percent_off: text }));
    expect(isInvalid(doc, 'percent_off')).toBe(true);
    expect(describedText(doc, field(doc, 'percent_off'))).toContain(MSG_PROMO_PERCENT_RANGE);
  });

  test.each([['abc'], ['1.250,50'], [''], ['1250,5'], ['-3']])('monto %j: 422 en el campo con su mensaje, sin POST', async (text) => {
    const { doc } = await rejected(entriesFor('fixed_amount', 'catalog', { amount_off: text }));
    expect(isInvalid(doc, 'amount_off')).toBe(true);
    expect(describedText(doc, field(doc, 'amount_off'))).toContain(MSG_PROMO_AMOUNT);
  });

  test.each([[''], ['    ']])('nombre %j: obligatorio', async (name) => {
    const { doc } = await rejected(entriesFor('percent', 'catalog', { name }));
    expect(isInvalid(doc, 'name')).toBe(true);
    expect(describedText(doc, field(doc, 'name'))).toContain(MSG_FIELD_REQUIRED);
  });

  test('nombre de 121 caracteres: demasiado largo', async () => {
    const { doc } = await rejected(entriesFor('percent', 'catalog', { name: 'N'.repeat(MAX_NAME + ONE) }));
    expect(describedText(doc, field(doc, 'name'))).toContain(MSG_FIELD_TOO_LONG);
  });

  test('alcance «relojes» sin ninguno elegido: el error queda en el selector de relojes', async () => {
    const { doc } = await rejected(entriesFor('percent', 'products', { product_ids: [] }));
    expect(describedText(doc, groupOf(checkboxes(doc)[NONE]))).toContain(MSG_PROMO_PRODUCTS_REQUIRED);
  });

  test('alcance «relojes» con 101 elegidos o con ids repetidos: «hasta 100 distintos»', async () => {
    await inSequence([uuids(MAX_IDS + ONE), [PRODUCT_A, PRODUCT_A]], async (ids) => {
      const { doc } = await rejected(entriesFor('percent', 'products', { product_ids: ids }));
      expect(describedText(doc, groupOf(checkboxes(doc)[NONE]))).toContain(MSG_PROMO_PRODUCTS_MAX);
    });
  });

  test('alcance «categoría» sin categoría: el error queda en el selector', async () => {
    const { doc } = await rejected(entriesFor('percent', 'category', { category_id: '' }));
    expect(isInvalid(doc, 'category_id')).toBe(true);
    expect(describedText(doc, field(doc, 'category_id'))).toContain(MSG_PROMO_CATEGORY_REQUIRED);
  });

  test.each([['starts_at', '', MSG_FIELD_REQUIRED], ['ends_at', '', MSG_FIELD_REQUIRED], ['starts_at', '2026-13-45T99:99', MSG_PROMO_DATE], ['ends_at', '2026-02-30T10:00', MSG_PROMO_DATE], ['ends_at', '2026-12-31', MSG_PROMO_DATE]])('%s = %j: error del campo', async (name, value, message) => {
    const { doc } = await rejected(entriesFor('percent', 'catalog', { [name]: value }));
    expect(isInvalid(doc, name)).toBe(true);
    expect(describedText(doc, field(doc, name))).toContain(message);
  });

  test('un cuerpo sin tipo ni alcance válidos no es de este formulario: 422 y ningún POST', async () => {
    await rejected(entriesFor('percent', 'catalog', { kind: 'otro', scope: 'otro' }));
  });

  test('con varios errores a la vez: un resumen con role="alert" y todos los campos marcados', async () => {
    const { doc } = await rejected(entriesFor('percent', 'category', { name: '', percent_off: '95', category_id: '', ends_at: '' }));
    ['name', 'percent_off', 'category_id', 'ends_at'].forEach((n) => expect(isInvalid(doc, n), n).toBe(true));
    const summary = [...doc.querySelectorAll('[role="alert"]')].find((e) => textOf(e).includes('Revisa los campos marcados'));
    expect(summary, alertText(doc)).toBeDefined();
  });

  test('lo escrito se conserva: nombre, tipo, valor, alcance, relojes elegidos, categoría y fechas', async () => {
    promoBackend();
    const sent = entriesFor('fixed_amount', 'products', { name: 'Conservado QA', amount_off: '1.250,50', product_ids: [PRODUCT_B, DRAFT_ID], starts_at: STARTS_LOCAL, ends_at: '' });
    const { res, doc } = await post(sent);
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Conservado QA');
    expect(radioChecked(doc, 'kind')).toBe('fixed_amount');
    expect(radioChecked(doc, 'scope')).toBe('products');
    expect(field(doc, 'amount_off')?.getAttribute('value')).toBe('1.250,50');
    expect(checkedIds(doc).sort()).toEqual([PRODUCT_B, DRAFT_ID].sort());
    expect(field(doc, 'starts_at')?.getAttribute('value')).toBe(STARTS_LOCAL);
    const live = [...doc.querySelectorAll('[aria-live]')].map((e) => textOf(e)).join(' ');
    expect(live).toContain('2 relojes seleccionados');
  });

  test('con alcance «categoría» se conserva la categoría elegida tras un error', async () => {
    promoBackend();
    const { doc } = await post(entriesFor('percent', 'category', { category_id: OTHER_CATEGORY_ID, percent_off: '99' }));
    const selected = [...(field(doc, 'category_id') as Element).querySelectorAll('option')].find((o) => o.hasAttribute('selected'));
    expect(selected?.getAttribute('value')).toBe(OTHER_CATEGORY_ID);
    expect(radioChecked(doc, 'scope')).toBe('category');
  });

  test('el nombre hostil se pinta como texto: sin <script> ni <img> en el HTML y el valor del campo intacto', async () => {
    promoBackend();
    const { doc } = await post(entriesFor('percent', 'catalog', { name: HOSTILE, percent_off: '99' }));
    // En un atributo entrecomillado el texto es inerte: lo que importa es lo que el analizador convierte en elementos.
    expect([...doc.querySelectorAll('script')].filter((e) => (e.textContent ?? '').includes('__pwned'))).toHaveLength(NONE);
    expect(doc.querySelectorAll('img[src="x"]')).toHaveLength(NONE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe(HOSTILE);
  });
});

describe('POST · alta: respuestas del backend', () => {
  const create = (reply: Response) => promoBackend({ override: (c) => (c.method === 'POST' && c.path === '/promotions/admin/promotions' ? reply : undefined) });

  test.each([
    ['name', 'name'],
    ['percent_off', 'percent_off'],
    ['amount_off', 'amount_off'],
    ['category_id', 'category_id'],
    ['starts_at', 'starts_at'],
    ['ends_at', 'ends_at'],
  ])('422 del backend con loc body.%s: estado 422, el campo marcado con un texto en español y lo escrito conservado', async (loc, name) => {
    create(validation({ loc: ['body', loc], type: 'value_error' }));
    const kind: Kind = name === 'amount_off' ? 'fixed_amount' : 'percent';
    const scope: Scope = name === 'category_id' ? 'category' : 'catalog';
    const { res, doc, html } = await post(entriesFor(kind, scope, { name: 'Conservado QA' }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(isInvalid(doc, name)).toBe(true);
    expect(describedText(doc, field(doc, name)).length).toBeGreaterThan(NONE);
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Conservado QA');
    noLeaks(html);
    expect(alertText(doc).length).toBeGreaterThan(NONE);
  });

  test('422 del backend por product_ids: el selector de relojes marcado y la selección conservada', async () => {
    create(validation({ loc: ['body', 'product_ids'], type: 'reference_not_found' }));
    const { res, doc, html } = await post(entriesFor('percent', 'products'));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(describedText(doc, groupOf(checkboxes(doc)[NONE])).length).toBeGreaterThan(NONE);
    expect(checkedIds(doc).sort()).toEqual([PRODUCT_A, PRODUCT_B].sort());
    expect(radioChecked(doc, 'scope')).toBe('products');
    noLeaks(html);
  });

  test('422 por «fin anterior al inicio» (ends_at) conserva todo lo escrito: tipo, alcance, relojes, categoría y fechas', async () => {
    create(validation({ loc: ['body', 'ends_at'], type: 'value_error' }));
    const { res, doc } = await post(entriesFor('fixed_amount', 'products', { starts_at: '2026-12-31T10:00', ends_at: '2026-12-01T10:00' }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(isInvalid(doc, 'ends_at')).toBe(true);
    expect(field(doc, 'starts_at')?.getAttribute('value')).toBe('2026-12-31T10:00');
    expect(field(doc, 'ends_at')?.getAttribute('value')).toBe('2026-12-01T10:00');
    expect(radioChecked(doc, 'kind')).toBe('fixed_amount');
    expect(checkedIds(doc)).toHaveLength(TWO);
  });

  test('422 con una ubicación desconocida o sin detalles: sigue siendo 422 con un mensaje de formulario, nunca un 500', async () => {
    await inSequence([validation({ loc: ['body', 'campo_nuevo'], type: 'x' }), apiError(ST.UNPROCESSABLE, 'validation_error', null)], async (reply) => {
      create(reply);
      const { res, doc, html } = await post(entriesFor('percent', 'catalog'));
      expect(res.status).toBe(ST.UNPROCESSABLE);
      expect(alertText(doc).length).toBeGreaterThan(NONE);
      noLeaks(html);
    });
  });

  test.each([ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE])('el alta responde %i: 503 «no disponible» con lo escrito conservado y sin trazas', async (status) => {
    create(apiError(status, 'internal_error'));
    const { res, doc, html } = await post(entriesFor('percent', 'catalog', { name: 'Conservado QA' }));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(alertText(doc).toLowerCase()).toContain('disponible');
    expect(field(doc, 'name')?.getAttribute('value')).toBe('Conservado QA');
    noLeaks(html);
  });

  test('fallo de red al crear: 503 y mensaje, no un 500', async () => {
    promoBackend({
      override: (c) => {
        if (c.method === 'POST' && c.path === '/promotions/admin/promotions') throw new TypeError('fetch failed');
        return undefined;
      },
    });
    const { res, doc, html } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(alertText(doc).length).toBeGreaterThan(NONE);
    noLeaks(html);
  });

  test('respuesta 201 con una forma inesperada: 503, no una redirección a un id inventado', async () => {
    create(new Response('{"id":1}', { status: CREATED, headers: { 'content-type': 'application/json' } }));
    const { res } = await post(entriesFor('percent', 'catalog'));
    expect(isRedirect(res)).toBe(false);
    expect(res.status).toBe(ST.UNAVAILABLE);
  });

  test('401 al crear: cierra la sesión local y 302 al ingreso', async () => {
    create(apiError(ST.UNAUTHORIZED, 'unauthenticated'));
    const { res } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toContain('/ingresar?next=');
    expect(sb.signOut).toHaveBeenCalled();
  });

  test.each([
    [ST.FORBIDDEN, ST.FORBIDDEN],
    [ST.NOT_FOUND, ST.NOT_FOUND],
  ])('el alta responde %i (rol retirado o referencia inexistente): respuesta de la guardia con ese estado, no un 500', async (status, expected) => {
    create(apiError(status, 'x'));
    const { res, html } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(expected);
    noLeaks(html);
  });

  test('un cliente que envía el formulario: 403 y ninguna escritura', async () => {
    const be = promoBackend({ role: 'customer' });
    const { res } = await post(entriesFor('percent', 'catalog'));
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.writes()).toHaveLength(NONE);
    expect(be.promotions()).toHaveLength(NONE);
  });

  test('un POST sin sesión (red de seguridad) no llama al backend', async () => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog'), { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(be.calls).toHaveLength(NONE);
  });

  test('una redirección tras el alta nunca apunta a otro sitio: es relativa y fija', async () => {
    promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog', { next: 'https://evil.example', redirect: 'https://evil.example' }));
    expect(res.headers.get('location')).toBe(OK_LOCATION);
  });
});

describe('POST · alta: seguridad de la petición', () => {
  test.each(FOREIGN_ORIGINS)('Origin %s → 403 sin tocar el backend', async (origin) => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog'), { origin });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('sin cabecera Origin → 403 sin tocar el backend', async () => {
    const be = promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog'), { origin: null });
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(be.calls).toHaveLength(NONE);
  });

  test.each([
    ['JSON', 'application/json', '{"name":"x"}'],
    ['texto plano', 'text/plain', 'name=x'],
    ['multipart roto', 'multipart/form-data; boundary=zzz', 'no es multipart'],
  ])('un cuerpo que no es formulario (%s) → 415 y ninguna escritura', async (_n, contentType, rawBody) => {
    const be = promoBackend();
    const { res } = await open({ method: 'POST', rawBody, contentType });
    expect(res.status).toBe(ST.UNSUPPORTED_MEDIA);
    expect(be.writes()).toHaveLength(NONE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('las respuestas de error de la página no se guardan en caché', async () => {
    promoBackend();
    const { res } = await post(entriesFor('percent', 'catalog', { percent_off: '99' }));
    expect(res.status).toBe(ST.UNPROCESSABLE);
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('un reloj se envía solo por id: ni el nombre ni el SKU del selector viajan al backend', async () => {
    const be = promoBackend();
    await post(entriesFor('percent', 'products'));
    const raw = be.posts()[NONE].raw ?? '';
    ['DEMO-H38', 'Heritage', 'sku', 'list_price'].forEach((w) => expect(raw, w).not.toContain(w));
  });
});
