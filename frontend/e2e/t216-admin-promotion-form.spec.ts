import { execFileSync } from 'node:child_process';
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { apiCall, createCustomer, dropCustomer, loginAs, startBackend, startStore, type Backend, type Customer, type Store } from './helpers/assistant';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { holdStock } from './helpers/stock-lock';

// T-216 · formulario de promoción (/admin/promociones/nueva y /[promotion_id]) de punta a punta con un BACKEND PROPIO (uvicorn en un puerto libre, base de
// datos local) y el servidor de producción de Astro apuntando a él (requiere `npm run build`). Nada usa :4321 ni :8000. La sesión es REAL (Supabase local)
// con usuarios `qa-t126-t191*`, borrados en afterAll. Toda promoción de la suite se llama `QA-T216-*`, empieza en 2030 (nunca afecta a un precio de hoy), se
// desactiva al terminar y, si la base lo permite, se borra: las promociones de demostración no se tocan.
// La lista /admin/promociones es de T-214 (otra rama): aquí se comprueba la redirección 303 a `/admin/promociones?ok=…`, no la lista.
// Una sola pasada en escritorio (cambia el ancho dentro de las pruebas: 1440, 375 y 320).
const NEW_PATH = '/admin/promociones/nueva';
const EDIT_BASE = '/admin/promociones';
const LIST_PATH = '/admin/promociones';
const PREFIX = 'QA-T216-';
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 120_000;
const OK = 200;
const FOUND = 302;
const SEE_OTHER = 303;
const FORBIDDEN = 403;
const UNSUPPORTED = 415;
const NO_STORE = 'private, no-store';
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 900;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const API_PAGE_SIZE = 48;
const MAX_PAGES = 5;
const NAME_MAX = 120;
const STARTS_LOCAL = '2030-01-01T00:00';
const ENDS_LOCAL = '2030-02-01T00:00';
const STARTS_UTC = '2030-01-01T05:00:00Z';
const ENDS_UTC = '2030-02-01T05:00:00Z';
const ENDS_BEFORE_LOCAL = '2029-12-01T00:00';
const HOSTILE = '<img src=x onerror=window.__pwn=1><script>window.__pwn=2</script>';
const PSQL_TIMEOUT_MS = 30_000;
const DB_CONTAINER = 'supabase_db_valmont';
const CENTS_PER_SOL = 100;
const FOCUS_WAIT = 5_000;
const RADIX = 36;
const NOT_FOUND = 404;
const UNPROCESSABLE = 422;
const PERCENT_A = 10;
const PERCENT_B = 5;
const PERCENT_C = 20;
const PERCENT_D = 12;
const PERCENT_E = 13;
const CENTS_CATEGORY = 15050;
const CENTS_EDIT = 9990;
// Relojes de la semilla (`seed_dev` DEMO-… y `seed_showcase` VMT-…). Acepta "VMT-NAZ-43" y "DEMO-001"; rechaza "QA-T149-MX1-T214".
// https://regex101.com/?regex=%5E(DEMO%7CVMT)-&testString=VMT-NAZ-43
const SEED_SKU = /^(DEMO|VMT)-/;

type ApiProduct = { id: string; sku: string; name: string };
type ApiPromotion = {
  id: string;
  name: string;
  kind: string;
  percent_off: number | null;
  amount_off: { amount: number; currency: string } | null;
  scope: string;
  category: { id: string; name: string } | null;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  updated_at: string;
  status: string;
  product_count: number;
  products: { id: string; sku: string; name: string; list_price: { amount: number }; price: { amount: number } }[];
};

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let backend: Backend;
let site: Store;
let admin: Customer;
let customer: Customer;
const stamp = Date.now().toString(RADIX);
const NAME = `${PREFIX}${stamp}`;
let promoId = '';
let watches: ApiProduct[] = [];
let categories: { id: string; name: string }[] = [];

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas y crea datos: una sola pasada (escritorio)');
});

// T-207: crea y lista promociones `QA-*`; se turna con t214/t216/t208-a11y para que sus «programadas» no se crucen (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  backend = await startBackend({});
  site = await startStore(backend.apiBase, env);
  admin = await createCustomer(env, backend.apiBase, 'p216a', 'admin');
  customer = await createCustomer(env, backend.apiBase, 'p216c', 'customer');
  // T-207: solo relojes de la semilla. El listado va por `updated_at` descendente, así que los primeros son los borradores `QA-*` que otras suites crean y borran
  // a la vez (t149, t214…): si la prueba los elegía, su casilla desaparecía a mitad de la prueba (timeout) y, si llegaba a usarlos en una promoción, impedía borrarlos.
  watches = (await apiCall<{ items: ApiProduct[] }>(backend.apiBase, admin, 'GET', `/catalog/admin/products?page_size=${API_PAGE_SIZE}`)).body.items.filter((p) => SEED_SKU.test(p.sku));
  categories = (await apiCall<{ id: string; name: string }[]>(backend.apiBase, admin, 'GET', '/catalog/admin/categories')).body;
});

test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  try {
    // Desactiva y, si la base lo permite, borra solo las filas `QA-T216-*` (nunca una de demostración).
    await Promise.all((await qaPromotions()).map((p) => apiCall(backend.apiBase, admin, 'POST', `/promotions/admin/promotions/${p.id}/deactivate`)));
    try {
      execFileSync(
        'docker',
        ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `DELETE FROM app.promotions WHERE name LIKE '${PREFIX}%'`],
        { timeout: PSQL_TIMEOUT_MS, stdio: 'ignore' },
      );
    } catch {
      // La tabla de apoyo puede impedir el borrado: se queda desactivada, que también vale.
    }
  } finally {
    site?.stop();
    backend?.stop();
    await Promise.all([dropCustomer(env, admin), dropCustomer(env, customer)]);
  }
});
holdStock.after(test);

// --- ayudantes --------------------------------------------------------------------------------------------------
const as = (context: BrowserContext, user: Customer): Promise<void> => loginAs(context, user, site.origin);
const cookieOf = (user: Customer): string => user.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const editPath = (id: string): string => `${EDIT_BASE}/${id}`;
const nameField = (page: Page): Locator => page.locator('input[name="name"]');
const percentField = (page: Page): Locator => page.locator('input[name="percent_off"]');
const amountField = (page: Page): Locator => page.locator('input[name="amount_off"]');
const startsField = (page: Page): Locator => page.locator('input[name="starts_at"]');
const endsField = (page: Page): Locator => page.locator('input[name="ends_at"]');
const categoryField = (page: Page): Locator => page.locator('select[name="category_id"]');
const watchBoxes = (page: Page): Locator => page.locator('input[type="checkbox"][name="product_ids"]');
const kindRadio = (page: Page, kind: 'percent' | 'fixed_amount'): Locator => page.locator(`input[type="radio"][name="kind"][value="${kind}"]`);
const scopeRadio = (page: Page, scope: 'products' | 'category' | 'catalog'): Locator => page.locator(`input[type="radio"][name="scope"][value="${scope}"]`);
const summary = (page: Page): Locator => page.getByRole('alert').filter({ hasText: 'Revisa los campos marcados' });
const aside = (page: Page): Locator => page.getByRole('complementary', { name: 'Estado' });
const submitMain = (page: Page): Locator => page.locator('form.promo-form button[type="submit"]').first();
/** Los radios son controles a medida: se pulsa su etiqueta (toda la fila es la zona pulsable). */
const choose = (control: Locator): Promise<void> => control.locator('xpath=ancestor::label[1]').click();
/** Casilla por SKU (el SKU está en el texto de su fila). */
const watchRow = (page: Page, sku: string): Locator => page.locator('[data-product-row]').filter({ hasText: sku });
const watchBox = (page: Page, sku: string): Locator => watchRow(page, sku).locator('input[type="checkbox"]');
/** Predicados de URL (sin expresiones regulares). */
const redirected = (ok: string) => (u: URL): boolean => u.pathname === LIST_PATH && u.searchParams.get('ok') === ok;
const sameDay = (a: string, b: string): boolean => Date.parse(a) === Date.parse(b);

async function open(page: Page, path: string, width = DESKTOP, user: Customer = admin): Promise<void> {
  await page.setViewportSize({ width, height: HEIGHT });
  await as(page.context(), user);
  const res = await page.goto(`${site.origin}${path}`);
  expect(res?.status()).toBe(OK);
}
const openNew = async (page: Page, width = DESKTOP): Promise<void> => {
  await open(page, NEW_PATH, width);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(nameField(page)).toBeVisible();
};
const openEdit = async (page: Page, id: string, width = DESKTOP): Promise<void> => {
  await open(page, editPath(id), width);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(nameField(page)).toBeVisible();
};

const apiGet = async (id: string): Promise<ApiPromotion> => (await apiCall<ApiPromotion>(backend.apiBase, admin, 'GET', `/promotions/admin/promotions/${id}`)).body;
const apiPost = (path: string): Promise<{ status: number; body: unknown }> => apiCall(backend.apiBase, admin, 'POST', path);

/** Todas las promociones `QA-T216-*` que ve el administrador. */
async function qaPromotions(n = ONE, seen: ApiPromotion[] = []): Promise<ApiPromotion[]> {
  const res = await apiCall<{ items: ApiPromotion[]; total: number }>(backend.apiBase, admin, 'GET', `/promotions/admin/promotions?page_size=${API_PAGE_SIZE}&page=${n}`);
  if (res.status !== OK) throw new Error(`GET /promotions/admin/promotions → ${res.status} ${JSON.stringify(res.body)}`);
  const all = [...seen, ...res.body.items];
  const done = n >= MAX_PAGES || all.length >= res.body.total || res.body.items.length === NONE;
  const mine = all.filter((p) => p.name.startsWith(PREFIX));
  return done ? mine : qaPromotions(n + ONE, all);
}
const findByName = async (name: string): Promise<ApiPromotion> => {
  const found = (await qaPromotions()).find((p) => p.name === name);
  if (!found) throw new Error(`no existe la promoción ${name}`);
  return apiGet(found.id);
};
/** Solo los dígitos de un importe mostrado («S/ 12,500.50» → «1250050») para compararlo con céntimos sin depender del formato regional. */
const digits = (text: string): string => [...text].filter((c) => c >= '0' && c <= '9').join('');
const centsDigits = (cents: number): string => digits(cents % CENTS_PER_SOL === NONE ? String(cents / CENTS_PER_SOL) : (cents / CENTS_PER_SOL).toFixed(TWO));

/** Rellena las fechas de la vigencia (hora de Lima). */
async function fillDates(page: Page, starts = STARTS_LOCAL, ends = ENDS_LOCAL): Promise<void> {
  await startsField(page).fill(starts);
  await endsField(page).fill(ends);
}
/** Espera la respuesta de un POST a `path` y devuelve su estado y `Location`. */
const submitAndWait = async (page: Page, path: string, click: () => Promise<void>): Promise<{ status: number; location: string }> => {
  const waiting = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === path);
  await click();
  const res = await waiting;
  return { status: res.status(), location: res.headers().location ?? '' };
};

// --- acceso -----------------------------------------------------------------------------------------------------
test.describe('acceso y seguridad de la petición', () => {
  [NEW_PATH, editPath('3f1c2a9e-5b7d-4c1e-9a10-0123456789ab')].forEach((path) =>
    test(`${path} sin sesión → 302 al ingreso con next, no-store y sin cuerpo`, async ({ request }) => {
      const res = await request.get(`${site.origin}${path}`, { maxRedirects: NONE, failOnStatusCode: false });
      expect(res.status()).toBe(FOUND);
      expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(path)}`);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
      expect(await res.text()).toBe('');
    }));

  [NEW_PATH, editPath('3f1c2a9e-5b7d-4c1e-9a10-0123456789ab')].forEach((path) =>
    test(`un cliente en ${path}: 403 «Sin permiso», no-store y ningún campo del formulario`, async ({ request }) => {
      const res = await request.get(`${site.origin}${path}`, { headers: { cookie: cookieOf(customer) }, maxRedirects: NONE, failOnStatusCode: false });
      expect(res.status()).toBe(FORBIDDEN);
      expect(res.headers()['cache-control'] ?? '').toContain('no-store');
      const html = await res.text();
      expect(html).toContain('No tienes permiso');
      ['name="percent_off"', 'name="product_ids"', 'name="intent"'].forEach((w) => expect(html, w).not.toContain(w));
    }));

  test('un cliente no crea: POST con Origin propio → 403 y no aparece ninguna promoción nueva; con Origin ajeno o sin Origin, el administrador tampoco', async ({ request }) => {
    const before = (await qaPromotions()).length;
    const form = { intent: 'save', name: `${PREFIX}${stamp}-hack`, kind: 'percent', percent_off: '10', scope: 'catalog', starts_at: STARTS_LOCAL, ends_at: ENDS_LOCAL };
    const post = (user: Customer, origin: string | null, path = NEW_PATH) =>
      request.post(`${site.origin}${path}`, { headers: { cookie: cookieOf(user), ...(origin ? { origin } : {}) }, form, maxRedirects: NONE, failOnStatusCode: false });
    expect((await post(customer, site.origin)).status()).toBe(FORBIDDEN);
    expect((await post(admin, 'https://evil.example')).status()).toBe(FORBIDDEN);
    expect((await post(admin, null)).status()).toBe(FORBIDDEN);
    expect((await qaPromotions()).length).toBe(before);
  });

  test('un cuerpo que no es formulario (JSON o texto plano) da 415 y no crea nada', async ({ request }) => {
    const before = (await qaPromotions()).length;
    const send = (contentType: string, data: string) =>
      request.post(`${site.origin}${NEW_PATH}`, { headers: { cookie: cookieOf(admin), origin: site.origin, 'content-type': contentType }, data, maxRedirects: NONE, failOnStatusCode: false });
    expect((await send('application/json', '{"name":"x"}')).status()).toBe(UNSUPPORTED);
    expect((await send('text/plain', 'name=x')).status()).toBe(UNSUPPORTED);
    expect((await qaPromotions()).length).toBe(before);
  });

  test('una promoción que no existe (UUID válido) o un id que no es UUID: 404', async ({ request }) => {
    const get = (id: string) => request.get(`${site.origin}${editPath(id)}`, { headers: { cookie: cookieOf(admin) }, maxRedirects: NONE, failOnStatusCode: false });
    expect((await get('00000000-0000-4000-8000-000000000000')).status()).toBe(NOT_FOUND);
    expect((await get('no-es-un-uuid')).status()).toBe(NOT_FOUND);
  });

  test('un cliente no activa ni desactiva: POST con intent y Origin propio → 403', async ({ request }) => {
    const res = await request.post(`${site.origin}${editPath('3f1c2a9e-5b7d-4c1e-9a10-0123456789ab')}`, {
      headers: { cookie: cookieOf(customer), origin: site.origin },
      form: { intent: 'deactivate' },
      maxRedirects: NONE,
      failOnStatusCode: false,
    });
    expect(res.status()).toBe(FORBIDDEN);
  });
});

// --- formulario de alta ------------------------------------------------------------------------------------------
test.describe('alta', () => {
  test('1440: el selector trae los relojes del backend (hasta 48), con JavaScript el filtro solo oculta filas y la selección no se pierde', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await openNew(page);
    await scopeRadio(page, 'products').check({ force: true });
    // El selector trae hasta 48 relojes de todos los estados: otras suites añaden borradores a la vez, así que se exige al menos la semilla leída y no más del tope.
    await expect.poll(() => watchBoxes(page).count()).toBeGreaterThanOrEqual(Math.min(watches.length, API_PAGE_SIZE));
    expect(await watchBoxes(page).count()).toBeLessThanOrEqual(API_PAGE_SIZE);
    const first = watches[NONE];
    const second = watches[ONE];
    const filter = page.getByRole('searchbox');
    await expect(filter).toBeVisible();
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await filter.fill(first.sku);
    await expect(watchRow(page, first.sku)).toBeVisible();
    await expect(watchRow(page, second.sku)).toBeHidden();
    await watchBox(page, first.sku).check();
    await filter.fill('zzzz-no-existe');
    await expect(page.getByText('Ningún reloj coincide')).toBeVisible();
    await filter.fill(second.sku);
    await watchBox(page, second.sku).check();
    await filter.fill('');
    await expect(watchRow(page, first.sku)).toBeVisible();
    await expect(watchBox(page, first.sku)).toBeChecked();
    await expect(watchBox(page, second.sku)).toBeChecked();
    await expect(page.getByText('2 relojes seleccionados')).toBeVisible();
    expect(requests.filter((u) => u.startsWith(site.origin) && !u.includes('/_astro/'))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('crear una promoción de porcentaje con relojes: 303 a la lista con ?ok=creada y el backend la guarda con los valores exactos (Lima → UTC)', async ({ page }) => {
    await openNew(page);
    await nameField(page).fill(NAME);
    await choose(kindRadio(page, 'percent'));
    await percentField(page).fill('10');
    await choose(scopeRadio(page, 'products'));
    await watchBox(page, watches[NONE].sku).check();
    await watchBox(page, watches[ONE].sku).check();
    await fillDates(page);
    const out = await submitAndWait(page, NEW_PATH, () => submitMain(page).click());
    expect(out).toEqual({ status: SEE_OTHER, location: `${LIST_PATH}?ok=creada` });
    await page.waitForURL(redirected('creada'));
    const saved = await findByName(NAME);
    promoId = saved.id;
    expect(saved).toMatchObject({ kind: 'percent', percent_off: PERCENT_A, amount_off: null, scope: 'products', category: null, product_count: TWO });
    expect(saved.products.map((p) => p.id).sort()).toEqual([watches[NONE].id, watches[ONE].id].sort());
    expect(sameDay(saved.starts_at, STARTS_UTC)).toBe(true);
    expect(sameDay(saved.ends_at, ENDS_UTC)).toBe(true);
  });

  test('crear una promoción de monto fijo en una categoría y otra en todo el catálogo: cada una guarda su alcance y su monto en céntimos', async ({ page }) => {
    test.skip(categories.length === NONE, 'no hay categorías en la base');
    await openNew(page);
    await nameField(page).fill(`${NAME}-cat`);
    await choose(kindRadio(page, 'fixed_amount'));
    await amountField(page).fill('150.50');
    await choose(scopeRadio(page, 'category'));
    await categoryField(page).selectOption(categories[NONE].id);
    await fillDates(page);
    expect((await submitAndWait(page, NEW_PATH, () => submitMain(page).click())).location).toBe(`${LIST_PATH}?ok=creada`);
    expect(await findByName(`${NAME}-cat`)).toMatchObject({ kind: 'fixed_amount', percent_off: null, amount_off: { amount: CENTS_CATEGORY, currency: 'PEN' }, scope: 'category', product_count: NONE });

    await openNew(page);
    await nameField(page).fill(`${NAME}-todo`);
    await choose(kindRadio(page, 'percent'));
    await percentField(page).fill('5');
    await choose(scopeRadio(page, 'catalog'));
    await expect(page.getByRole('main')).toContainText('Todo el catálogo');
    await fillDates(page);
    expect((await submitAndWait(page, NEW_PATH, () => submitMain(page).click())).location).toBe(`${LIST_PATH}?ok=creada`);
    expect(await findByName(`${NAME}-todo`)).toMatchObject({ kind: 'percent', percent_off: PERCENT_B, scope: 'catalog', category: null, product_count: NONE });
  });

  test('«Todo el catálogo» con relojes que seguían marcados: el backend recibe el alcance sin relojes (null explícito)', async ({ page }) => {
    await openNew(page);
    await nameField(page).fill(`${NAME}-null`);
    await percentField(page).fill('7');
    await choose(scopeRadio(page, 'products'));
    await watchBox(page, watches[NONE].sku).check();
    await choose(scopeRadio(page, 'catalog'));
    await fillDates(page);
    await submitAndWait(page, NEW_PATH, () => submitMain(page).click());
    expect(await findByName(`${NAME}-null`)).toMatchObject({ scope: 'catalog', product_count: NONE, products: [] });
  });

  test('tras crear, la lista real muestra el aviso «Promoción creada.» y la fila nueva con su nombre', async ({ page }) => {
    await openNew(page);
    await nameField(page).fill(`${NAME}-lista`);
    await percentField(page).fill('4');
    await choose(scopeRadio(page, 'catalog'));
    await fillDates(page);
    await submitAndWait(page, NEW_PATH, () => submitMain(page).click());
    await page.waitForURL(redirected('creada'));
    await expect(page.getByRole('main').getByRole('status')).toContainText('Promoción creada.');
    await expect(page.getByRole('main').getByRole('link', { name: `${NAME}-lista` })).toBeVisible();
  });

  test('validación de formato: porcentaje 95 y nombre vacío se marcan junto al campo, con el resumen enfocado, sin crear nada y conservando lo escrito', async ({ page }) => {
    const before = (await qaPromotions()).length;
    await openNew(page);
    await choose(scopeRadio(page, 'products'));
    await watchBox(page, watches[NONE].sku).check();
    await percentField(page).fill('95');
    await fillDates(page);
    const waiting = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === NEW_PATH);
    await submitMain(page).click();
    expect((await waiting).status()).toBe(UNPROCESSABLE);
    await expect(summary(page)).toBeVisible();
    await expect(nameField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(percentField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('main')).toContainText('1 a 90');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role')), { timeout: FOCUS_WAIT }).toBe('alert');
    await expect(watchBox(page, watches[NONE].sku)).toBeChecked();
    await expect(startsField(page)).toHaveValue(STARTS_LOCAL);
    await expect(percentField(page)).toHaveValue('95');
    expect((await qaPromotions()).length).toBe(before);
  });

  test('422 del servidor: un fin anterior al inicio se marca en «Termina» y se conserva todo lo elegido; no se crea nada', async ({ page }) => {
    const before = (await qaPromotions()).length;
    await openNew(page);
    await nameField(page).fill(`${NAME}-422`);
    await percentField(page).fill('10');
    await choose(scopeRadio(page, 'products'));
    await watchBox(page, watches[ONE].sku).check();
    await fillDates(page, STARTS_LOCAL, ENDS_BEFORE_LOCAL);
    const waiting = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === NEW_PATH);
    await submitMain(page).click();
    expect((await waiting).status()).toBe(UNPROCESSABLE);
    await expect(endsField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(summary(page)).toBeVisible();
    await expect(nameField(page)).toHaveValue(`${NAME}-422`);
    await expect(watchBox(page, watches[ONE].sku)).toBeChecked();
    await expect(scopeRadio(page, 'products')).toBeChecked();
    await expect(endsField(page)).toHaveValue(ENDS_BEFORE_LOCAL);
    expect((await qaPromotions()).length).toBe(before);
  });

  test('un nombre hostil se guarda y se muestra como texto: ni se ejecuta ni crea elementos', async ({ page }) => {
    const hostile = `${NAME}-xss ${HOSTILE}`;
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await openNew(page);
    await nameField(page).fill(hostile.slice(NONE, NAME_MAX));
    await percentField(page).fill('3');
    await choose(scopeRadio(page, 'catalog'));
    await fillDates(page);
    await submitAndWait(page, NEW_PATH, () => submitMain(page).click());
    const saved = (await qaPromotions()).find((p) => p.name.startsWith(`${NAME}-xss`));
    expect(saved).toBeDefined();
    await openEdit(page, (saved as ApiPromotion).id);
    await expect(nameField(page)).toHaveValue((saved as ApiPromotion).name);
    await expect(page.locator('img[src="x"]')).toHaveCount(NONE);
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
    expect(dialogs).toEqual([]);
  });
});

// --- edición, activar y desactivar -------------------------------------------------------------------------------------
test.describe('edición', () => {
  test.beforeEach(() => {
    test.skip(!promoId, 'la promoción de la suite no se creó');
  });

  test('precarga: nombre, tipo, valor, alcance, relojes marcados y fechas en hora de Lima; «Precios hoy» con los precios del servidor', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await openEdit(page, promoId);
    const api = await apiGet(promoId);
    await expect(nameField(page)).toHaveValue(NAME);
    await expect(kindRadio(page, 'percent')).toBeChecked();
    await expect(percentField(page)).toHaveValue('10');
    await expect(scopeRadio(page, 'products')).toBeChecked();
    await expect(watchBox(page, watches[NONE].sku)).toBeChecked();
    await expect(watchBox(page, watches[ONE].sku)).toBeChecked();
    await expect(watchBoxesChecked(page)).toHaveCount(TWO);
    await expect(startsField(page)).toHaveValue(STARTS_LOCAL);
    await expect(endsField(page)).toHaveValue(ENDS_LOCAL);
    await expect(aside(page)).toContainText('Programada');
    await expect(aside(page)).toContainText('Precios hoy');
    await Promise.all(
      api.products.map(async (p) => {
        const row = aside(page).locator('li').filter({ hasText: p.name });
        await expect(row).toHaveCount(ONE);
        const shown = digits((await row.innerText()).replace(p.name, ''));
        expect(shown).toContain(centsDigits(p.list_price.amount));
        expect(shown).toContain(centsDigits(p.price.amount));
      }),
    );
    expect(errors).toEqual([]);
  });

  test('cambiar tipo y alcance: monto fijo + categoría, luego todo el catálogo y luego porcentaje + un reloj; el backend acepta el PATCH completo con null explícito (H-P4)', async ({ page }) => {
    test.skip(categories.length === NONE, 'no hay categorías en la base');
    await openEdit(page, promoId);
    await nameField(page).fill(`${NAME}-b`);
    await choose(kindRadio(page, 'fixed_amount'));
    await amountField(page).fill('99.90');
    await choose(scopeRadio(page, 'category'));
    await categoryField(page).selectOption(categories[NONE].id);
    expect((await submitAndWait(page, editPath(promoId), () => submitMain(page).click())).location).toBe(`${LIST_PATH}?ok=guardada`);
    expect(await apiGet(promoId)).toMatchObject({
      name: `${NAME}-b`, kind: 'fixed_amount', percent_off: null, amount_off: { amount: CENTS_EDIT, currency: 'PEN' }, scope: 'category', product_count: NONE, category: { id: categories[NONE].id },
    });

    await openEdit(page, promoId);
    await expect(kindRadio(page, 'fixed_amount')).toBeChecked();
    await expect(categoryField(page)).toHaveValue(categories[NONE].id);
    await choose(scopeRadio(page, 'catalog'));
    expect((await submitAndWait(page, editPath(promoId), () => submitMain(page).click())).location).toBe(`${LIST_PATH}?ok=guardada`);
    expect(await apiGet(promoId)).toMatchObject({ scope: 'catalog', category: null, product_count: NONE });

    await openEdit(page, promoId);
    await choose(kindRadio(page, 'percent'));
    await percentField(page).fill('20');
    await choose(scopeRadio(page, 'products'));
    await watchBox(page, watches[TWO].sku).check();
    await nameField(page).fill(NAME);
    expect((await submitAndWait(page, editPath(promoId), () => submitMain(page).click())).location).toBe(`${LIST_PATH}?ok=guardada`);
    const back = await apiGet(promoId);
    expect(back).toMatchObject({ name: NAME, kind: 'percent', percent_off: PERCENT_C, amount_off: null, scope: 'products', product_count: ONE, category: null });
    expect(back.products[NONE].id).toBe(watches[TWO].id);
  });

  test('un fin anterior al inicio en edición: 422 en «Termina», el resumen con foco y la promoción queda como estaba', async ({ page }) => {
    const before = await apiGet(promoId);
    await openEdit(page, promoId);
    await endsField(page).fill(ENDS_BEFORE_LOCAL);
    const waiting = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === editPath(promoId));
    await submitMain(page).click();
    expect((await waiting).status()).toBe(UNPROCESSABLE);
    await expect(endsField(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(summary(page)).toBeVisible();
    await expect(endsField(page)).toHaveValue(ENDS_BEFORE_LOCAL);
    await expect(aside(page)).toBeVisible();
    const after = await apiGet(promoId);
    expect(after.ends_at).toBe(before.ends_at);
    expect(after.updated_at).toBe(before.updated_at);
  });

  test('desactivar con confirmación: Esc y «Cancelar» no envían nada y devuelven el foco; confirmar redirige con ?ok=desactivada y el servidor la deja desactivada', async ({ page }) => {
    await apiPost(`/promotions/admin/promotions/${promoId}/activate`);
    expect((await apiGet(promoId)).is_active).toBe(true);
    await openEdit(page, promoId);
    const trigger = aside(page).getByRole('button', { name: 'Desactivar' });
    const dialog = page.getByRole('dialog', { name: 'Desactivar promoción' });
    const deactivations = (): number => backend.hits().filter((h) => h.method === 'POST' && h.path.endsWith('/deactivate')).length;
    const base = deactivations();

    await trigger.click();
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d: HTMLDialogElement) => d.matches(':modal'))).toBe(true);
    await expect(dialog).toContainText('pedidos ya creados no cambian');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(dialog).toBeVisible();
    // El botón de cancelar es el que cierra el diálogo sin enviar (formmethod="dialog"), sea cual sea su rótulo.
    await dialog.locator('button[formmethod="dialog"]').click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(deactivations()).toBe(base);
    expect((await apiGet(promoId)).is_active).toBe(true);

    await trigger.click();
    const out = await submitAndWait(page, editPath(promoId), () => dialog.getByRole('button', { name: 'Desactivar' }).click());
    expect(out).toEqual({ status: SEE_OTHER, location: `${LIST_PATH}?ok=desactivada` });
    await page.waitForURL(redirected('desactivada'));
    expect(deactivations()).toBe(base + ONE);
    expect(await apiGet(promoId)).toMatchObject({ is_active: false, status: 'inactive' });
  });

  test('activar no pide confirmación: un clic redirige con ?ok=activada y el estado vuelve a «Programada»; repetirlo no falla', async ({ page }) => {
    await openEdit(page, promoId);
    await expect(aside(page)).toContainText('Desactivada');
    await expect(page.getByRole('dialog')).toHaveCount(NONE);
    const out = await submitAndWait(page, editPath(promoId), () => aside(page).getByRole('button', { name: 'Activar' }).click());
    expect(out).toEqual({ status: SEE_OTHER, location: `${LIST_PATH}?ok=activada` });
    expect(await apiGet(promoId)).toMatchObject({ is_active: true, status: 'scheduled' });
    expect((await apiPost(`/promotions/admin/promotions/${promoId}/activate`)).status).toBe(OK);
    await openEdit(page, promoId);
    await expect(aside(page)).toContainText('Programada');
    await expect(aside(page).getByRole('button', { name: 'Desactivar' })).toBeVisible();
  });
});

const watchBoxesChecked = (page: Page): Locator => page.locator('input[type="checkbox"][name="product_ids"]:checked');

// --- sin JavaScript ------------------------------------------------------------------------------------------------------
test.describe('sin JavaScript', () => {
  test('se crea, se edita, se desactiva y se activa con formularios normales (PRG)', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: DESKTOP, height: HEIGHT } });
    const nojs = `${NAME}-nojs`;
    try {
      await as(ctx, admin);
      const page = await ctx.newPage();
      await page.goto(`${site.origin}${NEW_PATH}`);
      await nameField(page).fill(nojs);
      await percentField(page).fill('12');
      await choose(scopeRadio(page, 'catalog'));
      await fillDates(page);
      await submitMain(page).click();
      await page.waitForURL(redirected('creada'));
      const created = await findByName(nojs);
      expect(created).toMatchObject({ percent_off: PERCENT_D, scope: 'catalog' });

      await page.goto(`${site.origin}${editPath(created.id)}`);
      await nameField(page).fill(`${nojs}-2`);
      await percentField(page).fill('13');
      await submitMain(page).click();
      await page.waitForURL(redirected('guardada'));
      expect(await apiGet(created.id)).toMatchObject({ name: `${nojs}-2`, percent_off: PERCENT_E });

      await page.goto(`${site.origin}${editPath(created.id)}`);
      // Sin JavaScript el formulario directo del <noscript> y el diálogo nativo (Invoker Commands) llevan al mismo POST.
      const direct = page.locator('form:has(input[name="intent"][value="deactivate"]) button[type="submit"]:visible').first();
      await direct.click();
      const confirm = page.locator('dialog[open] button[type="submit"]:not([formmethod="dialog"])');
      if (await confirm.count()) await confirm.first().click();
      await page.waitForURL(redirected('desactivada'));
      expect((await apiGet(created.id)).is_active).toBe(false);

      await page.goto(`${site.origin}${editPath(created.id)}`);
      await page.locator('form:has(input[name="intent"][value="activate"]) button[type="submit"]').click();
      await page.waitForURL(redirected('activada'));
      expect((await apiGet(created.id)).is_active).toBe(true);
    } finally {
      await ctx.close();
    }
  });
});

// --- accesibilidad y maquetación -----------------------------------------------------------------------------------------
test.describe('accesibilidad (axe, WCAG 2.2 AA), teclado y maquetación', () => {
  type Step = [string, (page: Page, width: number) => Promise<void>];
  const states: Step[] = [
    ['alta vacía', (page, w) => openNew(page, w)],
    [
      'alta con errores',
      async (page, w) => {
        await openNew(page, w);
        await submitMain(page).click();
        await expect(summary(page)).toBeVisible();
      },
    ],
    ['alta con alcance «categoría»', async (page, w) => {
      await openNew(page, w);
      await choose(scopeRadio(page, 'category'));
    }],
    ['edición de una promoción', (page, w) => openEdit(page, promoId, w)],
    [
      'edición con el diálogo abierto',
      async (page, w) => {
        await openEdit(page, promoId, w);
        await aside(page).getByRole('button', { name: 'Desactivar' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      },
    ],
  ];
  const widths = [DESKTOP, MOBILE];

  widths.forEach((width) =>
    states.forEach(([name, go]) =>
      test(`axe a ${width}px · ${name}: sin violaciones`, async ({ page }) => {
        test.skip(!promoId, 'la promoción de la suite no se creó');
        await go(page, width);
        await expectNoA11yViolations(page);
      })));

  [DESKTOP, MOBILE, SMALL].forEach((width) =>
    states.forEach(([name, go]) =>
      test(`${width}px · ${name}: la página no se desborda horizontalmente`, async ({ page }) => {
        test.skip(!promoId, 'la promoción de la suite no se creó');
        await go(page, width);
        expect(await overflow(page)).toBeLessThanOrEqual(NONE);
      })));

  test('320 px con un nombre de 120 caracteres sin espacios y un error: sin desborde', async ({ page }) => {
    await openNew(page, SMALL);
    await nameField(page).fill('N'.repeat(NAME_MAX));
    await submitMain(page).click();
    await expect(summary(page)).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(NONE);
  });

  test('tipo, alcance y relojes son grupos (fieldset con legend) y cada campo tiene su etiqueta', async ({ page }) => {
    await openNew(page);
    const groups = await page.evaluate(() => {
      const legendOf = (sel: string): string => document.querySelector(sel)?.closest('fieldset')?.querySelector('legend')?.textContent?.trim() ?? '';
      return [legendOf('input[name="kind"]'), legendOf('input[name="scope"]'), legendOf('input[type="checkbox"][name="product_ids"]')];
    });
    groups.forEach((g) => expect(g.length).toBeGreaterThan(NONE));
    const labelled = ['input[name="name"]', 'input[name="percent_off"]', 'input[name="starts_at"]', 'input[name="ends_at"]', 'select[name="category_id"]'];
    await Promise.all(
      labelled.map(async (sel) => {
        const label = await page.locator(sel).evaluate((el) => (el as HTMLInputElement).labels?.[0]?.textContent?.trim() ?? '');
        expect(label.length, sel).toBeGreaterThan(NONE);
      }),
    );
  });

  test('teclado: el recuento de relojes es aria-live y las casillas se marcan con la barra espaciadora', async ({ page }) => {
    await openNew(page);
    await choose(scopeRadio(page, 'products'));
    const live = page.locator('[aria-live="polite"]').filter({ hasText: 'seleccionad' });
    await expect(live).toHaveCount(ONE);
    await watchBox(page, watches[NONE].sku).focus();
    await page.keyboard.press('Space');
    await expect(watchBox(page, watches[NONE].sku)).toBeChecked();
    await expect(live).toContainText('1 reloj seleccionado');
  });

  test('foco visible: el botón «Crear promoción» muestra un anillo al recibir el foco por teclado', async ({ page }) => {
    await openNew(page);
    const button = submitMain(page);
    await button.focus();
    const outline = await button.evaluate((el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow);
    expect(outline).not.toBe('none');
  });
});
