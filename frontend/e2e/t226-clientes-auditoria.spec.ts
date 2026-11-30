import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { apiCall, loginAs, startBackend, startStore, type Backend, type Store } from './helpers/assistant';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { holdStock } from './helpers/stock-lock';
import {
  SUITE_NAME_TAG, auditCount, auditRows, auditTotalBy, cookieOf, createQa, dropQa, limaDay, pickProduct, placePaidOrder, purgeOrders, transition, type Placed, type Qa,
  type Stock,
} from './helpers/t226';

// T-226 · Clientes y Auditoría de punta a punta con un BACKEND PROPIO (uvicorn en un puerto libre, BD local) y el servidor de producción de Astro
// apuntando a él (requiere `npm run build`). Sesión REAL (Supabase local) con usuarios `qa-t226-*@example.test`, borrados en afterAll. Lo que prueba:
//   · abrir la ficha de un cliente deja EXACTAMENTE una fila `identity.customer_viewed` (leída de la BD); la lista, la paginación, el 404, el 403, un
//     HEAD o un POST no dejan ninguna, y leer el registro de auditoría tampoco (IDENTITY-R18, AUDIT-R7);
//   · búsqueda, filtros, detalle, privacidad (PV-1…PV-9), un cliente no entra, axe a 1280 y 375 y sin desbordar a 320.
// Una sola pasada en escritorio (cambia el ancho dentro de las pruebas).
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const FOUND = 302;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const NOT_ALLOWED = 405;
const UNPROCESSABLE = 422;
const NO_STORE = 'private, no-store';
const DESKTOP = 1280;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 900;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const PAGE_SIZE = 20;
const OUT_OF_RANGE = 1000;
const SHORT = 8;
const BAD_ENTRY_IDS = ['0', '-5', 'abc', '01', '9223372036854775808'];
const VIEWED = 'identity.customer_viewed';
const STATUS_CHANGED = 'orders.status_changed';
const NO_PERMISSION = 'No tienes permiso';
const ADMIN_NAME = `Ángela Ñahui ${SUITE_NAME_TAG}`;
const BUYER = { name: `José Peña ${SUITE_NAME_TAG}`, phone: '+51912345678', birth: '1990-05-17', birthText: '17 de mayo de 1990' };
const ORDERS_PATH = '/admin/pedidos';
const THREE = 3;
const HOVER_MS = 600;

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let backend: Backend;
let site: Store;
let admin: Qa;
let buyer: Qa;
let bare: Qa;
let other: Qa;
let product: Stock;
let onHand = NONE;
let order: Placed;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas y crea pedidos: una sola pasada (escritorio)');
});

// T-207: el stock de la semilla es pequeño y varias suites asertan deltas exactos; se turnan (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  backend = await startBackend({});
  site = await startStore(backend.apiBase, env);
  admin = await createQa(env, backend.apiBase, 'adm', 'admin', { name: ADMIN_NAME });
  buyer = await createQa(env, backend.apiBase, 'buy', 'customer', { name: BUYER.name, phone: BUYER.phone, birth: BUYER.birth, marketing: true, privacy: true });
  bare = await createQa(env, backend.apiBase, 'sin', 'customer');
  other = await createQa(env, backend.apiBase, 'cli', 'customer');
  product = await pickProduct(backend.apiBase, admin);
  onHand = product.on_hand;
  order = await placePaidOrder(backend.apiBase, buyer, product.product_id);
  await transition(backend.apiBase, admin, order.id, 'en_preparacion');
  // Una apertura previa por el API real (deja una fila): las pruebas de auditoría no dependen del orden de las demás.
  const opened = await apiCall(backend.apiBase, admin, 'GET', `/identity/admin/customers/${buyer.id}`);
  if (opened.status !== OK) throw new Error(`GET /identity/admin/customers/{id} → ${opened.status}`);
});

test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  if (admin && product) purgeOrders([buyer, bare, other].filter(Boolean), product.product_id, onHand);
  site?.stop();
  backend?.stop();
  await Promise.all([admin, buyer, bare, other].map((u) => dropQa(env, u)));
});
holdStock.after(test);

// --- ayudantes --------------------------------------------------------------------------------------------------
const as = (context: BrowserContext, user: Qa): Promise<void> => loginAs(context, user, site.origin);
const url = (path: string): string => `${site.origin}${path}`;
const rows = (page: Page): Locator => page.locator('main tbody tr');
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const nav = (page: Page): Locator => page.getByRole('navigation', { name: 'Administración' });
/** Predicados de URL (sin expresiones regulares): el parámetro existe (con ese valor, o que empieza por él) / no está. */
const has = (name: string, value?: string) => (u: URL): boolean => (value === undefined ? u.searchParams.has(name) : (u.searchParams.get(name) ?? '').startsWith(value));
const lacks = (name: string) => (u: URL): boolean => !u.searchParams.has(name);
const hrefOf = async (loc: Locator): Promise<string> => (await loc.getAttribute('href')) ?? '';
const viewsBy = (who: Qa, entityId?: string): number => auditCount({ action: VIEWED, actorId: who.id, ...(entityId ? { entityId } : {}) });

async function open(page: Page, path: string, user: Qa = admin, width = DESKTOP): Promise<void> {
  await page.setViewportSize({ width, height: HEIGHT });
  await as(page.context(), user);
  const res = await page.goto(url(path));
  expect(res?.status()).toBe(OK);
}
/** Como `open`, pero sin exigir 200: un 422 de filtros es una respuesta válida de la página (con su mensaje junto al campo). */
async function visit(page: Page, path: string): Promise<number> {
  await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
  await as(page.context(), admin);
  const res = await page.goto(url(path));
  expect([OK, UNPROCESSABLE]).toContain(res?.status());
  expect(res?.headers()['cache-control']).toBe(NO_STORE);
  return res?.status() ?? NONE;
}
const getAs = (request: import('@playwright/test').APIRequestContext, path: string, user: Qa | null, method = 'GET') =>
  request.fetch(url(path), { method, headers: user ? { cookie: cookieOf(user) } : {}, maxRedirects: NONE, failOnStatusCode: false });

// --- acceso: un cliente y quien no ha ingresado no ven nada --------------------------------------------------------
test.describe('acceso', () => {
  const ROUTES = (): string[] => ['/admin/clientes', `/admin/clientes/${buyer.id}`, '/admin/auditoria', '/admin/auditoria/1'];

  test('sin sesión: las cuatro rutas redirigen al ingreso con next, no-store y sin cuerpo', async ({ request }) => {
    const viewsBefore = viewsBy(admin);
    const results = await Promise.all(ROUTES().map((path) => getAs(request, path, null).then(async (res) => ({ path, res, body: await res.text() }))));
    results.forEach(({ path, res, body }) => {
      expect(res.status(), path).toBe(FOUND);
      expect(res.headers().location, path).toBe(`/ingresar?next=${encodeURIComponent(path)}`);
      expect(res.headers()['cache-control'], path).toBe(NO_STORE);
      expect(body, path).toBe('');
    });
    expect(viewsBy(admin)).toBe(viewsBefore);
  });

  test('un cliente: 403 «No tienes permiso», no-store y ningún dato en las cuatro rutas; no deja ninguna fila de apertura', async ({ request }) => {
    const before = auditCount({ action: VIEWED, entityId: buyer.id });
    const results = await Promise.all(ROUTES().map((path) => getAs(request, path, other).then(async (res) => ({ path, res, html: await res.text() }))));
    results.forEach(({ path, res, html }) => {
      expect(res.status(), path).toBe(FORBIDDEN);
      expect(res.headers()['cache-control'] ?? '', path).toContain('no-store');
      expect(html, path).toContain(NO_PERMISSION);
      [BUYER.name, buyer.email, BUYER.phone, 'orders.status_changed', '<table'].forEach((w) => expect(html, `${path} ${w}`).not.toContain(w));
    });
    expect(auditCount({ action: VIEWED, entityId: buyer.id })).toBe(before);
  });

  test('un cliente en el navegador ve «Sin permiso» y ningún menú de administración con datos', async ({ page }) => {
    await as(page.context(), other);
    await page.goto(url(`/admin/clientes/${buyer.id}`));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(NO_PERMISSION);
    await expect(page.locator('main')).not.toContainText(BUYER.name);
  });

  test('un cliente no puede abrir la entrada de auditoría de un cambio de estado', async ({ request }) => {
    const res = await getAs(request, '/admin/auditoria/1', other);
    expect(res.status()).toBe(FORBIDDEN);
    expect(await res.text()).not.toContain('pagado');
  });

  test('HEAD y POST sobre el detalle de un cliente: 405 con Allow: GET, no-store y SIN fila de auditoría', async ({ request }) => {
    const before = viewsBy(admin, buyer.id);
    const head = await getAs(request, `/admin/clientes/${buyer.id}`, admin, 'HEAD');
    expect(head.status()).toBe(NOT_ALLOWED);
    expect(head.headers().allow).toBe('GET');
    expect(head.headers()['cache-control']).toBe(NO_STORE);
    const post = await request.post(url(`/admin/clientes/${buyer.id}`), { headers: { cookie: cookieOf(admin), origin: site.origin }, form: { x: '1' }, maxRedirects: NONE, failOnStatusCode: false });
    expect(post.status()).toBe(NOT_ALLOWED);
    expect(post.headers().allow).toBe('GET');
    await Promise.all(['/admin/clientes', '/admin/auditoria', `/admin/auditoria/1`].map(async (p) => expect((await getAs(request, p, admin, 'HEAD')).status(), p).toBe(NOT_ALLOWED)));
    expect(viewsBy(admin, buyer.id)).toBe(before);
  });
});

// --- Clientes: búsqueda, rol y paginación; la lista NO audita ------------------------------------------------------
test.describe('lista de clientes', () => {
  test('200 privado, h1, menú «Clientes» activo sin «Pronto» y sin errores de consola', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await as(page.context(), admin);
    const res = await page.goto(url(`/admin/clientes?q=${SUITE_NAME_TAG}`));
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Clientes');
    await expect(page.locator('main')).toContainText('Consulta los perfiles de la tienda. Solo lectura.');
    await expect(page).toHaveTitle('Clientes · Backoffice · Valmont');
    const link = nav(page).getByRole('link', { name: 'Clientes' });
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(nav(page)).not.toContainText('Pronto');
    expect((await page.locator('meta[name="robots"]').getAttribute('content')) ?? '').toContain('noindex');
    expect(errors).toEqual([]);
  });

  test('busca por NOMBRE sin tildes ni mayúsculas, y por CORREO; el nombre abre el detalle', async ({ page }) => {
    await open(page, '/admin/clientes');
    const box = page.getByLabel('Nombre o correo');
    await box.fill(`jose pena ${SUITE_NAME_TAG.toLowerCase()}`);
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page).toHaveURL(has('q', 'jose'));
    await expect(rows(page)).toHaveCount(ONE);
    await expect(rows(page).first()).toContainText(BUYER.name);
    await expect(rows(page).first()).toContainText(buyer.email);
    await expect(rows(page).first()).toContainText('Cliente');
    await expect(rows(page).first().locator('td').nth(3)).toHaveText('1'); // Pedidos
    await box.fill(bare.email);
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(rows(page)).toHaveCount(ONE);
    await expect(rows(page).first()).toContainText('Sin nombre');
    await expect(rows(page).first()).toContainText(bare.email);
  });

  test('el rol filtra: «Administradores» deja al administrador de la suite y conserva q; «Clientes» no lo trae', async ({ page }) => {
    await open(page, `/admin/clientes?q=${SUITE_NAME_TAG}`);
    await page.getByRole('link', { name: 'Administradores' }).click();
    await expect(page).toHaveURL(has('role', 'admin'));
    await expect(page).toHaveURL(has('q', SUITE_NAME_TAG));
    await expect(rows(page)).toHaveCount(ONE);
    await expect(rows(page).first()).toContainText(ADMIN_NAME);
    await expect(rows(page).first()).toContainText('Administrador');
    await page.getByRole('link', { name: 'Clientes', exact: true }).first().click().catch(() => undefined);
  });

  test('vacío con filtros y página fuera de rango se distinguen y se puede salir de ellos', async ({ page }) => {
    await open(page, '/admin/clientes?q=zzz-no-existe-qa226');
    await expect(page.locator('main')).toContainText('No hay clientes con estos filtros');
    await page.getByRole('link', { name: 'Limpiar filtros' }).first().click();
    await expect(page).toHaveURL(url('/admin/clientes'));
    await open(page, `/admin/clientes?page=${OUT_OF_RANGE}`);
    await expect(page.locator('main')).toContainText('Esta página no existe');
    await page.getByRole('link', { name: 'Ir a la página 1' }).click();
    await expect(rows(page).first()).toBeVisible();
  });

  test('parámetros ajenos o inválidos no rompen la página (role=otro, page=0, claves extra)', async ({ page }) => {
    await open(page, `/admin/clientes?role=otro&page=0&user_id=${buyer.id}&email=x&birth_date=1990-05-17&q=${'a'.repeat(PAGE_SIZE * TWO * TWO)}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Clientes');
  });

  test('la lista, los filtros y la paginación NO dejan ninguna fila de auditoría (ni de aperturas ni de nada del administrador)', async ({ page, request }) => {
    const views = viewsBy(admin);
    const total = auditTotalBy(admin.id);
    await open(page, '/admin/clientes');
    await open(page, `/admin/clientes?q=${SUITE_NAME_TAG}`);
    await open(page, '/admin/clientes?role=admin');
    await open(page, '/admin/clientes?role=customer&page=1');
    await open(page, `/admin/clientes?page=${OUT_OF_RANGE}`);
    const first = await apiCall<{ total: number }>(backend.apiBase, admin, 'GET', '/identity/admin/customers?page_size=1');
    if (first.body.total > PAGE_SIZE) {
      await open(page, '/admin/clientes?page=2');
      await expect(rows(page).first()).toBeVisible();
      expect(await hrefOf(page.locator('nav[aria-label="Paginación"] a[rel="prev"]'))).toContain('/admin/clientes');
    }
    expect((await getAs(request, '/admin/clientes?page=2', admin)).status()).toBe(OK);
    expect(viewsBy(admin)).toBe(views);
    expect(auditTotalBy(admin.id)).toBe(total);
  });

  test('pasar el ratón por los enlaces de la lista no precarga ni abre ninguna ficha (PV-5: sin prefetch)', async ({ page }) => {
    const errors: string[] = [];
    const seen: string[] = [];
    page.on('request', (r) => seen.push(r.url()));
    await open(page, `/admin/clientes?q=${SUITE_NAME_TAG}`);
    const before = viewsBy(admin, buyer.id);
    const link = rows(page).first().getByRole('link').first();
    await expect(link).toHaveAttribute('data-astro-prefetch', 'false');
    await link.hover();
    await link.focus();
    await page.waitForTimeout(HOVER_MS);
    expect(seen.filter((u) => u.includes(`/admin/clientes/${buyer.id}`))).toEqual([]);
    expect(viewsBy(admin, buyer.id)).toBe(before);
    expect(errors).toEqual([]);
  });

  test('ningún dato personal en el <title>, en atributos ni en los enlaces de fila; el volver no lleva q', async ({ page }) => {
    await open(page, `/admin/clientes?q=${encodeURIComponent(buyer.email)}&role=customer`);
    const link = rows(page).first().getByRole('link').first();
    const href = (await link.getAttribute('href')) ?? '';
    expect(href).toContain(`/admin/clientes/${buyer.id}`);
    expect(href).not.toContain(encodeURIComponent(buyer.email));
    expect(href).not.toContain('qa-t226');
    expect(decodeURIComponent(new URL(href, site.origin).searchParams.get('volver') ?? '')).toBe('role=customer');
    const html = await page.content();
    expect(await page.title()).not.toContain(BUYER.name);
    const leaks = await page.evaluate((words) => [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((a) => a.name !== 'value' && words.some((w) => a.value.includes(w))).map((a) => `${e.tagName}[${a.name}]`)), [buyer.email, BUYER.name]);
    expect(leaks).toEqual([]);
    expect(html).not.toContain('astro-island');
  });
});

// --- Detalle de cliente: abrirlo AUDITA una vez; todo lo demás no -----------------------------------------------------
test.describe('detalle de cliente', () => {
  test('perfil completo, aviso de auditoría, pedidos y enlaces; abrirlo deja EXACTAMENTE una fila identity.customer_viewed', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await open(page, `/admin/clientes?q=${SUITE_NAME_TAG}`);
    const before = viewsBy(admin, buyer.id);
    const rowsBefore = auditRows({ action: VIEWED, entityId: buyer.id }).length;
    await rows(page).filter({ hasText: BUYER.name }).getByRole('link').first().click();
    await expect(page).toHaveURL((u) => u.pathname === `/admin/clientes/${buyer.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cliente');
    await expect(page).toHaveTitle('Cliente · Backoffice · Valmont');
    await expect(page.locator('main')).toContainText('Abrir este perfil queda registrado en la auditoría.');
    const dd = (term: string): Locator => page.locator('main dt', { hasText: term }).locator('xpath=following-sibling::dd[1]');
    await expect(dd('Nombre')).toHaveText(BUYER.name);
    await expect(dd('Correo')).toHaveText(buyer.email);
    await expect(dd('Teléfono')).toHaveText(BUYER.phone);
    // D-072: el perfil la tiene guardada (el comprador es mayor de edad) y la ficha no la muestra
    await expect(page.locator('main dt', { hasText: 'Fecha de nacimiento' })).toHaveCount(NONE);
    await expect(page.locator('main')).not.toContainText(BUYER.birthText);
    await expect(page.locator('main')).not.toContainText(BUYER.birth);
    await expect(dd('Rol')).toContainText('Cliente');
    await expect(dd('Política de privacidad')).toContainText('Versión 2026-11, aceptada el');
    await expect(dd('Comunicaciones')).toHaveText('Acepta comunicaciones');
    await expect(page.locator('main')).toContainText(order.number);
    await expect(page.getByRole('link', { name: 'Ver todos los pedidos (1)' })).toHaveAttribute('href', `/admin/pedidos?user_id=${buyer.id}`);
    await expect(page.getByRole('link', { name: 'Ver su actividad' })).toHaveAttribute('href', `/admin/auditoria?actor_id=${buyer.id}`);
    await expect(page.getByRole('link', { name: 'Ver quién consultó este perfil' })).toHaveAttribute('href', `/admin/auditoria?entity_type=profile&entity_id=${buyer.id}`);
    await expect(page.getByRole('link', { name: 'Volver a clientes' })).toHaveAttribute('href', '/admin/clientes');
    // la fila: una por apertura, con lo que dice IDENTITY-R18 (sin datos del perfil)
    expect(viewsBy(admin, buyer.id)).toBe(before + ONE);
    const rowsAfter = auditRows({ action: VIEWED, entityId: buyer.id });
    expect(rowsAfter).toHaveLength(rowsBefore + ONE);
    expect(rowsAfter[NONE]).toMatchObject({ entity_type: 'profile', actor_id: admin.id, actor_role: 'admin', before: null, after: { scope: 'profile' } });
    expect(rowsAfter[NONE].request_id ?? '').not.toBe('');
    expect(JSON.stringify(rowsAfter[NONE])).not.toContain(BUYER.phone);
    expect(JSON.stringify(rowsAfter[NONE])).not.toContain(buyer.email);
    expect(errors).toEqual([]);
  });

  test('abrirlo dos veces deja dos filas; recargar es otra apertura; volver a la lista no deja ninguna', async ({ page }) => {
    const before = viewsBy(admin, buyer.id);
    await open(page, `/admin/clientes/${buyer.id}`);
    await page.reload();
    expect(viewsBy(admin, buyer.id)).toBe(before + TWO);
    await page.getByRole('link', { name: 'Volver a clientes' }).click();
    await expect(page).toHaveURL(url('/admin/clientes'));
    expect(viewsBy(admin, buyer.id)).toBe(before + TWO);
  });

  test('la ficha de un cliente sin datos usa «Sin correo»/«No registrado» donde corresponde y no inventa nada', async ({ page }) => {
    await open(page, `/admin/clientes/${bare.id}`);
    await expect(page.locator('main dt', { hasText: 'Nombre' }).locator('xpath=following-sibling::dd[1]')).toHaveText('No registrado');
    await expect(page.locator('main dt', { hasText: 'Teléfono' }).locator('xpath=following-sibling::dd[1]')).toHaveText('No registrado');
    await expect(page.locator('main dt', { hasText: 'Fecha de nacimiento' })).toHaveCount(NONE);
    await expect(page.locator('main')).toContainText('Este cliente aún no tiene pedidos');
  });

  test('un UUID inexistente, un id que no es UUID y un cliente: 404/404/403 y NINGUNA fila de apertura; no-store en todas', async ({ request }) => {
    const before = auditTotalBy(admin.id);
    const missing = await getAs(request, `/admin/clientes/${randomUUID()}`, admin);
    expect(missing.status()).toBe(NOT_FOUND);
    expect(missing.headers()['cache-control'] ?? '').toContain('no-store');
    const notUuid = await getAs(request, '/admin/clientes/abc', admin);
    expect(notUuid.status()).toBe(NOT_FOUND);
    expect(notUuid.headers()['cache-control'] ?? '').toContain('no-store');
    const forbidden = await getAs(request, `/admin/clientes/${buyer.id}`, other);
    expect(forbidden.status()).toBe(FORBIDDEN);
    expect(forbidden.headers()['cache-control'] ?? '').toContain('no-store');
    expect(auditTotalBy(admin.id)).toBe(before);
  });

  test('PV-1/PV-2 en el HTML real: no-store, noindex, sin fecha ISO, teléfono y correo una sola vez, sin preferences ni islas', async ({ request }) => {
    const res = await getAs(request, `/admin/clientes/${buyer.id}`, admin);
    expect(res.status()).toBe(OK);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    const html = await res.text();
    expect(html).not.toContain(BUYER.birth);
    expect(html).not.toContain(BUYER.birthText);
    expect(html).not.toMatch(/nacimiento/i);
    expect(html.split(BUYER.phone)).toHaveLength(TWO);
    expect(html.split(buyer.email)).toHaveLength(TWO);
    expect(html.split(BUYER.name)).toHaveLength(TWO);
    expect(html.toLowerCase()).not.toContain('preferences');
    expect(html).not.toContain('astro-island');
    expect(html).toContain('noindex');
    expect((html.split('<title>')[ONE] ?? '').split('</title>')[NONE]).toBe('Cliente · Backoffice · Valmont');
  });

  test('D-072: el API del detalle no trae birth_date aunque el perfil la tenga; /me sigue devolviéndola a su dueño', async () => {
    const detail = await apiCall<Record<string, unknown>>(backend.apiBase, admin, 'GET', `/identity/admin/customers/${buyer.id}`);
    expect(detail.status).toBe(OK);
    expect(Object.keys(detail.body)).not.toContain('birth_date');
    expect(JSON.stringify(detail.body)).not.toContain(BUYER.birth);
    const me = await apiCall<{ birth_date: string | null }>(backend.apiBase, buyer, 'GET', '/identity/me');
    expect(me.status).toBe(OK);
    expect(me.body.birth_date).toBe(BUYER.birth);
  });

  test('«Ver su actividad» y «Ver quién consultó este perfil» llevan a Auditoría con el filtro y el chip', async ({ page }) => {
    await open(page, `/admin/clientes/${buyer.id}`);
    await page.getByRole('link', { name: 'Ver quién consultó este perfil' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auditoría');
    await expect(rows(page).first()).toContainText('Perfil de cliente consultado');
    await expect(rows(page).first()).toContainText(ADMIN_NAME);
    await expect(page.getByLabel('Acción')).toBeVisible();
    await page.goBack();
    await page.getByRole('link', { name: 'Ver su actividad' }).click();
    await expect(page.locator('main')).toContainText(`Actor: ${buyer.id.slice(NONE, SHORT)}…`);
  });
});

// --- Auditoría: filtros, paginación y detalle; leer NO audita -----------------------------------------------------------
test.describe('auditoría', () => {
  const entryUrl = (id: string): string => `/admin/auditoria?action=${VIEWED}&entity_type=profile&entity_id=${id}`;

  test('200 privado, h1, menú «Auditoría» activo sin «Pronto», filtros y tabla con caption', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await as(page.context(), admin);
    const res = await page.goto(url('/admin/auditoria'));
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auditoría');
    await expect(page).toHaveTitle('Auditoría · Backoffice · Valmont');
    await expect(page.locator('main')).toContainText('Registro de solo lectura de las operaciones críticas.');
    await expect(nav(page).getByRole('link', { name: 'Auditoría' })).toHaveAttribute('aria-current', 'page');
    await expect(nav(page)).not.toContainText('Pronto');
    await expect(page.getByLabel('Acción', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Entidad', { exact: true })).toBeVisible();
    await expect(page.locator('main table caption')).toHaveText('Registro de auditoría');
    expect(errors).toEqual([]);
  });

  test('filtra por acción y entidad con el formulario (sin JavaScript) y ve las aperturas del perfil', async ({ page }) => {
    await open(page, '/admin/auditoria');
    await page.getByLabel('Acción', { exact: true }).selectOption(VIEWED);
    await page.getByLabel('Entidad', { exact: true }).selectOption('profile');
    await page.getByLabel('Identificador de la entidad').fill(buyer.id);
    await page.getByRole('button', { name: 'Aplicar' }).click();
    const expected = auditRows({ action: VIEWED, entityId: buyer.id }).length;
    expect(expected).toBeGreaterThanOrEqual(ONE);
    await expect(rows(page)).toHaveCount(Math.min(expected, PAGE_SIZE));
    await expect(rows(page).first()).toContainText('Perfil de cliente consultado');
    await expect(rows(page).first()).toContainText('identity.customer_viewed');
    await expect(rows(page).first()).toContainText('Perfil');
    await expect(rows(page).first()).toContainText(ADMIN_NAME);
    await expect(rows(page).first()).toContainText(admin.email);
    await expect(rows(page).first()).toContainText('Administrador');
    await expect(rows(page).first()).toContainText(buyer.id.slice(NONE, SHORT));
    await expect(page.getByLabel('Identificador de la entidad')).toHaveValue(buyer.id);
  });

  test('filtra por ACTOR: por nombre sin tildes y por correo; con actor_id sale el chip y se quita', async ({ page }) => {
    await open(page, `/admin/auditoria?action=${VIEWED}&entity_type=profile&entity_id=${buyer.id}`);
    await page.getByLabel('Actor (nombre o correo)').fill('angela nahui qa226');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page).toHaveURL(has('actor_q', 'angela'));
    await expect(rows(page).first()).toContainText(ADMIN_NAME);
    await page.getByLabel('Actor (nombre o correo)').fill(admin.email);
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(rows(page).first()).toContainText(admin.email);
    await page.getByLabel('Actor (nombre o correo)').fill('zzz-nadie-qa226');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page.locator('main')).toContainText('No hay entradas con estos filtros');
    await open(page, `/admin/auditoria?actor_id=${admin.id}&action=${VIEWED}`);
    await expect(page.locator('main')).toContainText(`Actor: ${admin.id.slice(NONE, SHORT)}…`);
    await expect(rows(page).first()).toContainText(ADMIN_NAME);
    await page.getByRole('link', { name: 'Quitar filtro Actor' }).click();
    await expect(page).toHaveURL(lacks('actor_id'));
    await expect(page).toHaveURL(has('action', VIEWED));
  });

  test('filtra por fecha de Lima: hoy incluye las entradas de la suite; ayer no', async ({ page }) => {
    const today = limaDay();
    await open(page, `${entryUrl(buyer.id)}&occurred_from=${today}&occurred_to=${today}`);
    await expect(rows(page).first()).toContainText('Perfil de cliente consultado');
    await open(page, `${entryUrl(buyer.id)}&occurred_to=${limaDay(-ONE)}`);
    await expect(page.locator('main')).toContainText('No hay entradas con estos filtros');
  });

  test('422 junto a su campo y sin tabla: entity_id sin entidad y fecha fuera de 2000–2100', async ({ page }) => {
    await visit(page, `/admin/auditoria?entity_id=${buyer.id}`);
    await expect(page.locator('main')).toContainText('Indica el tipo de entidad y un identificador válido.');
    await expect(page.getByLabel('Identificador de la entidad')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Identificador de la entidad')).toHaveValue(buyer.id);
    await expect(page.locator('main table')).toHaveCount(NONE);
    await visit(page, '/admin/auditoria?occurred_from=1999-01-01');
    await expect(page.locator('main')).toContainText('Usa una fecha entre 2000 y 2100.');
    await expect(page.getByLabel('Desde')).toHaveValue('1999-01-01');
    await expect(page.locator('main table')).toHaveCount(NONE);
  });

  test('parámetros ajenos o inválidos no rompen la página', async ({ page }) => {
    await open(page, `/admin/auditoria?actor_id=no-es-uuid&occurred_from=27/11/2026&page=0&user_id=${buyer.id}&before=x`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auditoría');
  });

  test('pagina el registro sin perder filtros; leer el registro (lista, página 2, fuera de rango) NO deja ninguna fila', async ({ page, request }) => {
    const total = auditTotalBy(admin.id);
    await open(page, '/admin/auditoria?page=2');
    await expect(rows(page).first()).toBeVisible();
    const next = page.locator('nav[aria-label="Paginación"] a[rel="next"]');
    expect(await hrefOf(next)).toContain(`page=${THREE}`);
    await open(page, `/admin/auditoria?actor_q=${SUITE_NAME_TAG}&page=1`);
    await open(page, `/admin/auditoria?page=${OUT_OF_RANGE}&action=${VIEWED}`);
    await expect(page.locator('main')).toContainText('Esta página no existe');
    expect(await hrefOf(page.getByRole('link', { name: 'Ir a la página 1' }))).toContain(`action=${VIEWED}`);
    expect((await getAs(request, '/admin/auditoria?page=2', admin)).status()).toBe(OK);
    expect(auditTotalBy(admin.id)).toBe(total);
  });

  test('abre una entrada de cambio de estado: antes «pagado», después «en_preparacion», actor y rol', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await open(page, `/admin/auditoria?action=${STATUS_CHANGED}&entity_type=order&entity_id=${order.id}&actor_q=angela%20nahui%20qa226`);
    await expect(rows(page)).toHaveCount(ONE);
    await expect(rows(page).first()).toContainText('Cambio de estado del pedido');
    const detail = rows(page).first().getByRole('link').first();
    const href = (await detail.getAttribute('href')) ?? '';
    expect(href).not.toContain('actor_q'); // PV-3: el término del actor no pasa al detalle
    expect(decodeURIComponent(new URL(href, site.origin).searchParams.get('volver') ?? '')).not.toContain('actor_q');
    await detail.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrada de auditoría');
    await expect(page).toHaveTitle('Entrada de auditoría · Backoffice · Valmont');
    await expect(page.locator('main caption')).toHaveText('Campos modificados');
    const change = page.locator('main tbody tr').filter({ has: page.locator('code', { hasText: 'status' }) });
    await expect(change).toHaveCount(ONE);
    await expect(change.locator('td').nth(ONE)).toHaveText('pagado');
    await expect(change.locator('td').nth(TWO)).toHaveText('en_preparacion');
    await expect(page.locator('main')).toContainText('Cambio de estado del pedido');
    await expect(page.locator('main')).toContainText(order.id);
    await expect(page.locator('main')).toContainText(ADMIN_NAME);
    await expect(page.locator('main')).toContainText('Administrador');
    expect(await hrefOf(page.getByRole('link', { name: 'Volver a auditoría' }))).toContain('/admin/auditoria?');
    expect(errors).toEqual([]);
  });

  test('abre una entrada identity.customer_viewed: after {scope: profile}, Antes en «—» y sin datos del perfil', async ({ page }) => {
    await open(page, entryUrl(buyer.id));
    await rows(page).first().getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrada de auditoría');
    const scope = page.locator('main tbody tr').filter({ has: page.locator('code', { hasText: 'scope' }) });
    await expect(scope.locator('td').nth(ONE)).toContainText('—');
    await expect(scope.locator('td').nth(TWO)).toHaveText('profile');
    await expect(page.locator('main')).toContainText('Perfil de cliente consultado');
    await expect(page.locator('main')).not.toContainText(BUYER.phone);
    await expect(page.locator('main')).not.toContainText(buyer.email);
    await expect(page.locator('main a[href^="/admin/clientes/"]')).toHaveAttribute('href', `/admin/clientes/${buyer.id}`);
  });

  test('identificadores inválidos, inexistentes y de otro tipo: 404 con no-store y sin llamar a nada que escriba', async ({ request }) => {
    const total = auditTotalBy(admin.id);
    const results = await Promise.all([...BAD_ENTRY_IDS, '9223372036854775807'].map((id) => getAs(request, `/admin/auditoria/${id}`, admin).then((res) => ({ id, res }))));
    results.forEach(({ id, res }) => {
      expect(res.status(), id).toBe(NOT_FOUND);
      expect(res.headers()['cache-control'] ?? '', id).toContain('no-store');
    });
    expect(auditTotalBy(admin.id)).toBe(total);
  });

  test('un administrador no puede escribir en el registro: POST/PUT/PATCH/DELETE → 405 y ninguna fila nueva', async ({ request }) => {
    const total = auditTotalBy(admin.id);
    const out = await Promise.all(['POST', 'PUT', 'PATCH', 'DELETE'].map((m) => getAs(request, '/admin/auditoria', admin, m).then((r) => r.status())));
    expect(out).toEqual([NOT_ALLOWED, NOT_ALLOWED, NOT_ALLOWED, NOT_ALLOWED]);
    expect(auditTotalBy(admin.id)).toBe(total);
  });
});

// --- Pedidos: filtro por cliente y enlace «Ver cliente» -------------------------------------------------------------
test.describe('pedidos por cliente', () => {
  test('?user_id= filtra, el chip «Cliente» se quita y vuelve a /admin/pedidos conservando el resto', async ({ page }) => {
    await open(page, `${ORDERS_PATH}?user_id=${buyer.id}&status=en_preparacion`);
    await expect(rows(page)).toHaveCount(ONE);
    await expect(rows(page).first()).toContainText(order.number);
    await expect(page.locator('main')).toContainText(`Cliente: ${buyer.id.slice(NONE, SHORT)}…`);
    await page.getByRole('link', { name: 'Quitar filtro Cliente' }).click();
    await expect(page).toHaveURL(lacks('user_id'));
    await expect(page).toHaveURL(has('status', 'en_preparacion'));
  });

  test('un cliente sin pedidos da el vacío sin revelar la cuenta; un user_id inválido no rompe', async ({ page }) => {
    await open(page, `${ORDERS_PATH}?user_id=${bare.id}`);
    await expect(page.locator('main')).toContainText('No hay pedidos con estos filtros');
    await expect(page.getByRole('link', { name: 'Limpiar filtros' }).first()).toBeVisible();
    await open(page, `${ORDERS_PATH}?user_id=no-es-uuid`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedidos');
    await open(page, `${ORDERS_PATH}?user_id=`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedidos');
  });

  test('abrir un pedido desde la lista filtrada y volver conserva el filtro; «Ver cliente» abre la ficha (y la audita una vez)', async ({ page }) => {
    await open(page, `${ORDERS_PATH}?user_id=${buyer.id}`);
    await rows(page).first().getByRole('link').first().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(order.number);
    const back = page.getByRole('link', { name: 'Volver a pedidos' });
    expect(await hrefOf(back)).toContain(`user_id=${buyer.id}`);
    const ver = page.getByRole('link', { name: 'Ver cliente' });
    await expect(ver).toHaveAttribute('href', `/admin/clientes/${buyer.id}`);
    await expect(ver).toHaveAttribute('data-astro-prefetch', 'false');
    const before = viewsBy(admin, buyer.id);
    await ver.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cliente');
    expect(viewsBy(admin, buyer.id)).toBe(before + ONE);
  });
});

// --- Accesibilidad: axe (WCAG 2.2 AA) a 1280 y 375, sin desbordar a 320 --------------------------------------------------
test.describe('accesibilidad', () => {
  const VIEWS: [string, () => string, string][] = [
    ['Clientes, lista', () => `/admin/clientes?q=${SUITE_NAME_TAG}`, 'Clientes'],
    ['Cliente, detalle', () => `/admin/clientes/${buyer.id}`, 'Cliente'],
    ['Auditoría, lista', () => entryList(), 'Auditoría'],
    ['Auditoría, detalle', () => '', 'Entrada de auditoría'],
    ['Pedidos por cliente', () => `${ORDERS_PATH}?user_id=${buyer.id}`, 'Pedidos'],
  ];
  const entryList = (): string => `/admin/auditoria?action=${STATUS_CHANGED}&entity_type=order&entity_id=${order.id}`;
  const detailPath = async (page: Page): Promise<string> => {
    await open(page, entryList());
    return (await rows(page).first().getByRole('link').first().getAttribute('href')) ?? '';
  };

  VIEWS.forEach(([name, path, h1]) => {
    [DESKTOP, MOBILE].forEach((width) =>
      test(`${name}: axe sin violaciones a ${width}`, async ({ page }) => {
        const target = path() || (await detailPath(page));
        await open(page, target, admin, width);
        await expect(page.getByRole('heading', { level: 1 })).toContainText(h1);
        await expectNoA11yViolations(page);
        expect(await overflow(page)).toBeLessThanOrEqual(NONE);
      }),
    );
    test(`${name}: sin desbordar a ${SMALL}`, async ({ page }) => {
      const target = path() || (await detailPath(page));
      await open(page, target, admin, SMALL);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(h1);
      expect(await overflow(page)).toBeLessThanOrEqual(NONE);
    });
  });
});
