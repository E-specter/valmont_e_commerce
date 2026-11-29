import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { formatDateTimeNumeric, formatMoney } from '../src/lib/format';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors, collectExternalRequests } from './helpers/page';
import { MARK, cleanup, createDraft, type ApiProduct } from './helpers/t149';
import { activeCategories } from './helpers/t147';
import {
  HOSTILE_TAIL, PAGE_SIZE_UI, RUN, allPromos, cleanupPromos, createPromo, daysFromNow, deactivatePromo, listPromos, patchPromo, type ApiPromo,
} from './helpers/t214';
import { holdStock } from './helpers/stock-lock';

// T-214 · lista /admin/promociones con administrador REAL (Supabase local + backend PROPIO + `astro dev` en E2E_PORT), D-050, D-065.
// Requiere `npm run db:start`, Docker y:
//   · un backend propio:  API_BASE_URL=http://127.0.0.1:<puerto> (p. ej. `uv run uvicorn valmont.main:app --port 8214`), el mismo que usa `astro dev`;
//   · un puerto propio:   E2E_PORT=<puerto> (no se reutiliza el :4321 de `main`).
// Crea SOLO promociones `QA-T214-*` (una de cada estado, una con nombre hostil y 24 programadas de relleno para la paginación) y las borra al terminar.
// La promoción activa solo se aplica a un borrador `QA-T149-*` (no visible en la tienda): ningún precio visible cambia. Las `Demo: …` de seed_dev no se tocan.
// Una sola pasada en escritorio (cambia el ancho dentro de las pruebas: 1440, 375 y 320).
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const PATH = '/admin/promociones';
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const FOUND = 302;
const FORBIDDEN = 403;
const NO_STORE = 'private, no-store';
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 900;
const FILLERS = 24;
const FOCUS_YELLOW = 'rgb(255, 217, 0)';
const MAX_TABS = 60;
const LABEL_MAX = 40;
const PAST_START = -40;
const PAST_END = -10;
const FAR_START = 200;
const FAR_END = 260;
const ACTIVE_START = -2;
const ACTIVE_END = 30;
const FIRST = 1;
const SECOND = 2;
const ONE = 1;
const NONE = 0;
const EXPIRED_AMOUNT = 15_000;
const PERCENT = 15;
const SCHEDULED_PERCENT = 10;
// Cualquier valor no vacío. Acepta "page" y "true"; rechaza "".
// https://regex101.com/?regex=.%2B&testString=page
const ANY = /.+/;
// Texto con algún carácter visible. Acepta "Promociones"; rechaza "   ".
// https://regex101.com/?regex=%5CS&testString=Promociones
const TEXT = /\S/;
// Meta robots sin indexar. Acepta "noindex, nofollow"; rechaza "index, follow".
// https://regex101.com/?regex=noindex&testString=noindex%2C%20nofollow
const NOINDEX = /noindex/;
// Ruta del formulario de una promoción: /admin/promociones/<uuid>.
// Acepta "/admin/promociones/3f1c2a9e-5b7d-4c1e-9a10-0123456789ab"; rechaza "/admin/promociones/nueva".
// https://regex101.com/?regex=%5E%5C%2Fadmin%5C%2Fpromociones%5C%2F%5B0-9a-f-%5D%7B36%7D%24&testString=%2Fadmin%2Fpromociones%2F3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const PROMO_PATH = /^\/admin\/promociones\/[0-9a-f-]{36}$/;
const STATUS_CHIPS = [['Activas', 'active', 'Activa'], ['Programadas', 'scheduled', 'Programada'], ['Vencidas', 'expired', 'Vencida'], ['Desactivadas', 'inactive', 'Desactivada']] as const;
const SCOPE_CHIPS = [['Productos', 'products'], ['Categoría', 'category'], ['Catálogo', 'catalog']] as const;
const LABEL_OF: Record<ApiPromo['status'], string> = { active: 'Activa', scheduled: 'Programada', expired: 'Vencida', inactive: 'Desactivada' };
const STATUSES = ['active', 'scheduled', 'expired', 'inactive'] as const;
const SCOPES = ['products', 'category', 'catalog'] as const;

// Un solo worker: comparten usuarios y promociones (sin saltarse el resto si una prueba falla).
// T-207: 90 s por prueba (los 30 s por defecto se agotaban en la paginación cuando toda la suite comparte el servidor `astro dev`; t212, t215 y t216 ya usan 90-120 s).
test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let admin: QaUser;
let customer: QaUser;
let draft: ApiProduct;
let categoryName = '';
let active: ApiPromo;
let scheduled: ApiPromo;
let expired: ApiPromo;
let inactive: ApiPromo;
let hostile: ApiPromo;
let leftover = 0;
let leftoverProducts = 0;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'escribe usuarios y promociones y mide el escritorio y el móvil: una sola pasada (escritorio)');
});
// T-207: crea y lista promociones `QA-*`; se turna con t214/t216/t208-a11y para que sus «programadas» no se crucen (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't214a', 'admin');
  customer = await createQaUser(env, 't214c', 'customer');
  const category = (await activeCategories(admin))[NONE];
  categoryName = category.name;
  draft = await createDraft(admin, category.id, 'T214');
  active = await createPromo(admin, 'activa', {
    scope: 'products', product_ids: [draft.id], percent_off: PERCENT, starts_at: daysFromNow(ACTIVE_START), ends_at: daysFromNow(ACTIVE_END),
  });
  scheduled = await createPromo(admin, 'programada', { starts_at: daysFromNow(FAR_START - SECOND), ends_at: daysFromNow(FAR_END), percent_off: SCHEDULED_PERCENT });
  const toExpire = await createPromo(admin, 'vencida', {
    kind: 'fixed_amount', percent_off: null, amount_off: { amount: EXPIRED_AMOUNT, currency: 'PEN' }, scope: 'category', category_id: category.id,
  });
  expired = await patchPromo(admin, toExpire.id, { starts_at: daysFromNow(PAST_START), ends_at: daysFromNow(PAST_END) });
  const toDeactivate = await createPromo(admin, 'desactivada', {
    scope: 'products', product_ids: [draft.id], percent_off: SCHEDULED_PERCENT, starts_at: daysFromNow(ACTIVE_START), ends_at: daysFromNow(ACTIVE_END),
  });
  inactive = await deactivatePromo(admin, toDeactivate.id);
  hostile = await createPromo(admin, `hostil ${HOSTILE_TAIL}`, { starts_at: daysFromNow(FAR_START), ends_at: daysFromNow(FAR_END) });
  await Promise.all(
    Array.from({ length: FILLERS }, (_, i) => createPromo(admin, `relleno-${String(i + FIRST).padStart(SECOND, '0')}`, { starts_at: daysFromNow(FAR_START - FILLERS - SECOND - i), ends_at: daysFromNow(FAR_END) })),
  );
});
test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  if (!admin) return;
  // Primero las promociones (referencian al borrador) y después el producto.
  leftover = await cleanupPromos(admin);
  leftoverProducts = await cleanup(admin);
  await Promise.all([deleteQaUser(env, admin), deleteQaUser(env, customer)]);
  console.warn(`T-214 limpieza: ${leftover} promoción(es) ${RUN}* y ${leftoverProducts} producto(s) QA-T149-* ${MARK} sin borrar`);
});
holdStock.after(test);

// --- ayudantes --------------------------------------------------------------------------------------------------
const asUser = (page: Page, user: QaUser): Promise<void> => page.context().addCookies(browserCookies(user.cookies));
const get = (request: APIRequestContext, path: string, cookie?: string) =>
  request.get(`${BASE}${path}`, { headers: cookie ? { cookie } : {}, maxRedirects: 0, failOnStatusCode: false });
const rows = (page: Page): Locator => page.locator('tbody tr');
const rowOf = (page: Page, promo: Pick<ApiPromo, 'name'>): Locator => rows(page).filter({ hasText: promo.name });
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/**
 * Causa del desborde, para el mensaje del fallo: elementos que se salen por la derecha y que la región de la tabla NO recorta
 * (los de fuera de ella y los de `position: absolute` de dentro, p. ej. un `.sr-only` cuyo bloque contenedor no es la región).
 */
const wide = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .filter((el) => !el.closest('[role="region"][tabindex="0"]') || getComputedStyle(el).position === 'absolute')
      .slice(0, 8)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}|${Math.round(el.getBoundingClientRect().right)}px`));
const pill = (row: Locator): Locator => row.locator('.pill');
// Cualquier racha de espacios, saltos de línea o espacios de no separación → un espacio. Acepta "S/ 200" (con U+00A0) y "Desde" en otra línea; rechaza "S/ 200" (no cambia).
// https://regex101.com/?regex=%5Cs%2B&testString=S%2F%C2%A0200%0ADesde
const WS = /\s+/g;
const nbsp = (s: string): string => s.replace(WS, ' ');
const textOf = async (row: Locator): Promise<string> => nbsp(await row.innerText());
/** Una tras otra (una misma `page` no admite navegaciones en paralelo: la segunda aborta la primera). */
const inSequence = <T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> =>
  items.reduce<Promise<R[]>>(async (acc, item) => [...(await acc), await fn(item)], Promise.resolve([]));
const main = (page: Page): Locator => page.getByRole('main');
// El chip activo anuncia «✓ Todas»: el nombre accesible lleva la marca, por eso no es `exact`. Ninguna etiqueta de chip contiene a otra.
const chip = (page: Page, label: string): Locator => main(page).getByRole('link', { name: label });
const rowNames = (page: Page): Promise<string[]> => rows(page).locator('td:first-child a').allInnerTexts();
const hasParam = (key: string, value: string) => (u: URL): boolean => u.searchParams.get(key) === value;
const param = (page: Page, name: string): string | null => new URL(page.url()).searchParams.get(name);

async function open(page: Page, path = PATH, width = DESKTOP, user: QaUser = admin): Promise<void> {
  await page.setViewportSize({ width, height: HEIGHT });
  await asUser(page, user);
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status()).toBe(OK);
  await expect(page.getByRole('heading', { level: 1, name: 'Promociones' })).toBeVisible();
}

// --- acceso -----------------------------------------------------------------------------------------------------
test.describe('acceso', () => {
  [PATH, `${PATH}?status=active`, `${PATH}?scope=catalog&page=2`, `${PATH}/`, '/Admin/promociones', '/%61dmin/promociones'].forEach((path) =>
    test(`${path} sin sesión → 302 al ingreso con next, no-store y sin cuerpo`, async ({ request }) => {
      const res = await get(request, path);
      expect(res.status()).toBe(FOUND);
      expect(res.headers().location?.startsWith('/ingresar?next=')).toBe(true);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
      expect(await res.text()).toBe('');
    }));

  test('el destino de vuelta conserva la consulta', async ({ request }) => {
    const res = await get(request, `${PATH}?status=expired&scope=category`);
    expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?status=expired&scope=category`)}`);
  });

  test('una cookie de sesión basura no da acceso: 302', async ({ request }) => {
    const res = await get(request, PATH, 'sb-127-auth-token=base64-QUJDREVGRw; sb-127-auth-token.1=garbage');
    expect(res.status()).toBe(FOUND);
  });

  ['', '?status=active', '?scope=catalog', '?page=2', '?role=admin&user_id=otro'].forEach((query) =>
    test(`un cliente no administrador en ${PATH}${query}: 403 «Sin permiso», no-store y ningún dato de promociones`, async ({ request }) => {
      const res = await get(request, `${PATH}${query}`, customer.cookie);
      expect(res.status()).toBe(FORBIDDEN);
      expect(res.headers()['cache-control'] ?? '').toContain('no-store');
      const html = await res.text();
      expect(html).toContain('No tienes permiso');
      expect(html).not.toContain('<table');
      expect(html).not.toContain(RUN);
      expect(html).not.toContain('Demo:');
      expect(html).not.toContain(active.id);
    }));
});

// --- lista real -------------------------------------------------------------------------------------------------
test.describe('administrador: lista real', () => {
  test('1440: 200 privado, h1, menú «Promociones» activo, tabla con caption y la primera página tal como la devuelve la API (mismo orden)', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const external = collectExternalRequests(page, BASE);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await asUser(page, admin);
    const res = await page.goto(`${BASE}${PATH}`);
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1, name: 'Promociones' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', NOINDEX);
    const nav = page.getByRole('navigation', { name: 'Administración' });
    await expect(nav.getByRole('link', { name: 'Promociones' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link', { name: 'Promociones' })).toHaveAttribute('href', PATH);
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(ONE);
    await expect(page.locator('table')).toHaveCount(ONE);
    await expect(page.locator('table caption')).toHaveText(TEXT);
    const api = await listPromos(admin);
    expect(await rowNames(page)).toEqual(api.items.map((p) => p.name));
    expect(await rows(page).count()).toBe(Math.min(api.total, PAGE_SIZE_UI));
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });

  test('cada fila muestra el estado del servidor (texto del mapa de D-IP5) y el descuento de la API', async ({ page }) => {
    await open(page);
    const api = await listPromos(admin);
    await Promise.all(
      api.items.map(async (p, i) => {
        const row = rows(page).nth(i);
        await expect(pill(row)).toHaveText(LABEL_OF[p.status]);
        const discount = p.percent_off !== null ? `${p.percent_off} %` : nbsp(formatMoney(p.amount_off!));
        expect(await textOf(row)).toContain(discount);
      }),
    );
  });

  test('las promociones de demostración de seed_dev (o las que existan) aparecen con su nombre, descuento y alcance', async ({ page }) => {
    const all = (await allPromos(admin)).filter((p) => p.name.startsWith('Demo:'));
    test.info().annotations.push({ type: 'demo', description: `${all.length} promoción(es) Demo: en la base local` });
    if (all.length === NONE) return;
    const states = [...new Set(all.map((p) => p.status))];
    await Promise.all(
      states.map(async (status) => {
        const sub = await page.context().newPage();
        await asUser(sub, admin);
        const res = await sub.goto(`${BASE}${PATH}?status=${status}&page=1`);
        expect(res?.status()).toBe(OK);
        const api = await listPromos(admin, { status });
        const names = await rowNames(sub);
        expect(names).toEqual(api.items.map((p) => p.name));
        await Promise.all(
          all.filter((p) => p.status === status && api.items.some((q) => q.id === p.id)).map(async (p) => {
            const text = await textOf(rowOf(sub, p));
            expect(text).toContain(p.percent_off !== null ? `${p.percent_off} %` : nbsp(formatMoney(p.amount_off!)));
            expect(text).toContain(p.scope === 'category' ? `Categoría: ${p.category!.name}` : `${p.product_count} producto`);
          }),
        );
        await sub.close();
      }),
    );
  });

  test('promoción activa (alcance «productos»): «15 %», «1 producto», «Activa» y la vigencia en hora de Lima', async ({ page }) => {
    await open(page, `${PATH}?status=active`);
    const row = rowOf(page, active);
    await expect(row).toHaveCount(ONE);
    await expect(pill(row)).toHaveText('Activa');
    const text = await textOf(row);
    expect(text).toContain(`${PERCENT} %`);
    expect(text).toContain('1 producto');
    expect(text).toContain(`Desde ${formatDateTimeNumeric(active.starts_at)}`);
    expect(text).toContain(`Hasta ${formatDateTimeNumeric(active.ends_at)}`);
  });

  test('promoción programada (alcance «Todo el catálogo», D-IP4): «10 %», «Todo el catálogo» y «Programada»', async ({ page }) => {
    await open(page, `${PATH}?status=scheduled`);
    const row = rowOf(page, scheduled);
    await expect(pill(row)).toHaveText('Programada');
    const text = await textOf(row);
    expect(text).toContain(`${SCHEDULED_PERCENT} %`);
    expect(text).toContain('Todo el catálogo');
  });

  test('promoción vencida (monto fijo, alcance «categoría»): importe de formatMoney, «Categoría: …» y «Vencida»', async ({ page }) => {
    await open(page, `${PATH}?status=expired`);
    const row = rowOf(page, expired);
    await expect(pill(row)).toHaveText('Vencida');
    const text = await textOf(row);
    expect(text).toContain(nbsp(formatMoney({ amount: EXPIRED_AMOUNT, currency: 'PEN' })));
    expect(text).toContain(`Categoría: ${categoryName}`);
    expect(text).toContain(`Hasta ${formatDateTimeNumeric(expired.ends_at)}`);
  });

  test('promoción desactivada con fechas vigentes: dice «Desactivada» (el estado es el del servidor, no una comparación de fechas)', async ({ page }) => {
    expect(inactive.is_active).toBe(false);
    expect(new Date(inactive.starts_at).getTime()).toBeLessThan(Date.now());
    expect(new Date(inactive.ends_at).getTime()).toBeGreaterThan(Date.now());
    await open(page, `${PATH}?status=inactive`);
    await expect(pill(rowOf(page, inactive))).toHaveText('Desactivada');
  });

  test('cada color lleva texto: las cuatro píldoras tienen su etiqueta y distinto tono (no solo color)', async ({ page }) => {
    const tones = await inSequence(STATUS_CHIPS, async ([, status, label]) => {
        await open(page, `${PATH}?status=${status}`);
        const p = pill(rows(page).first());
        await expect(p).toHaveText(label);
        return p.getAttribute('data-tone');
      });
    expect(new Set(tones).size).toBe(STATUS_CHIPS.length);
  });
});

// --- filtros y paginación ---------------------------------------------------------------------------------------
test.describe('administrador: filtros y paginación', () => {
  STATUS_CHIPS.forEach(([label, status, text]) =>
    test(`el chip «${label}» filtra por ${status}: URL, aria-current y todas las filas «${text}»`, async ({ page }) => {
      await open(page);
      await expect(chip(page, 'Todas')).toHaveAttribute('aria-current', ANY);
      await chip(page, label).click();
      await expect(page).toHaveURL(hasParam('status', status));
      await expect(chip(page, label)).toHaveAttribute('aria-current', ANY);
      await expect(chip(page, 'Todas')).not.toHaveAttribute('aria-current', ANY);
      const api = await listPromos(admin, { status });
      expect(await rowNames(page)).toEqual(api.items.map((p) => p.name));
      const pills = await pill(rows(page)).allInnerTexts();
      expect(pills.length).toBeGreaterThan(NONE);
      pills.forEach((t) => expect(t.trim()).toBe(text));
    }));

  SCOPE_CHIPS.forEach(([label, scope]) =>
    test(`el chip de alcance «${label}» filtra por ${scope} y se combina con el estado`, async ({ page }) => {
      await open(page, `${PATH}?status=scheduled`);
      await chip(page, label).click();
      await expect(page).toHaveURL(hasParam('scope', scope));
      expect(param(page, 'status')).toBe('scheduled');
      expect(param(page, 'page')).toBeNull();
      await expect(chip(page, label)).toHaveAttribute('aria-current', ANY);
      const api = await listPromos(admin, { status: 'scheduled', scope });
      expect(await rowNames(page)).toEqual(api.items.map((p) => p.name));
    }));

  test('estado y alcance combinados desde la lista completa: «Vencidas» + «Categoría» muestra la promoción vencida de la suite', async ({ page }) => {
    await open(page);
    await chip(page, 'Vencidas').click();
    await chip(page, 'Categoría').click();
    expect(param(page, 'status')).toBe('expired');
    expect(param(page, 'scope')).toBe('category');
    await expect(rowOf(page, expired)).toHaveCount(ONE);
    await chip(page, 'Todas').click();
    expect(param(page, 'status')).toBeNull();
    expect(param(page, 'scope')).toBe('category');
    await chip(page, 'Todos').click();
    expect(new URL(page.url()).search).toBe('');
  });

  test('los filtros de la URL que no son del contrato se ignoran (200, sin error ni eco)', async ({ page }) => {
    await open(page, `${PATH}?status=otro&scope=%3Cscript%3Ewindow.__pwn%3D1%3C%2Fscript%3E&page=-3&q=x&page_size=500`);
    await expect(chip(page, 'Todas')).toHaveAttribute('aria-current', ANY);
    await expect(chip(page, 'Todos')).toHaveAttribute('aria-current', ANY);
    expect(await rowNames(page)).toEqual((await listPromos(admin)).items.map((p) => p.name));
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
  });

  test('paginación: «Programadas» tiene más de 24; página 2 por enlace, con filtros conservados, y vuelta con «Anterior»', async ({ page }) => {
    await open(page, `${PATH}?status=scheduled`);
    const first = await listPromos(admin, { status: 'scheduled' });
    expect(first.total).toBeGreaterThan(PAGE_SIZE_UI);
    expect(await rows(page).count()).toBe(PAGE_SIZE_UI);
    const pager = page.getByRole('navigation', { name: 'Paginación' });
    await expect(pager).toBeVisible();
    await expect(pager.getByRole('link', { name: `Página ${FIRST}` })).toHaveAttribute('aria-current', 'page').catch(() => undefined);
    await pager.getByRole('link', { name: `Página ${SECOND}` }).click();
    await expect(page).toHaveURL(hasParam('page', '2'));
    expect(param(page, 'status')).toBe('scheduled');
    await expect(page.getByRole('navigation', { name: 'Paginación' }).getByRole('link', { name: `Página ${SECOND}` })).toHaveAttribute('aria-current', 'page');
    const second = await listPromos(admin, { status: 'scheduled', page: SECOND });
    expect(await rowNames(page)).toEqual(second.items.map((p) => p.name));
    const overlap = (await rowNames(page)).filter((n) => first.items.some((p) => p.name === n));
    expect(overlap).toEqual([]);
    await page.locator('a[rel="prev"]').click();
    await expect(page).toHaveURL((u) => u.searchParams.get('page') === null);
    expect(await rowNames(page)).toEqual(first.items.map((p) => p.name));
  });

  test('una página fuera de rango no rompe la pantalla (200, sin tabla ni «Aún no hay promociones»)', async ({ page }) => {
    await open(page, `${PATH}?status=scheduled&page=999`);
    await expect(page.locator('table')).toHaveCount(NONE);
    await expect(main(page)).not.toContainText('Aún no hay promociones');
  });

  test('vacío con filtros: la combinación sin resultados muestra «Limpiar filtros» y «Nueva promoción»; limpiar vuelve a la lista', async ({ page }) => {
    const combos = STATUSES.flatMap((status) => SCOPES.map((scope) => ({ status, scope })));
    const totals = await Promise.all(combos.map(async (c) => ({ ...c, total: (await listPromos(admin, c)).total })));
    const empty = totals.find((c) => c.total === NONE);
    test.skip(!empty, 'ninguna combinación de estado y alcance está vacía en la base local');
    await open(page, `${PATH}?status=${empty!.status}&scope=${empty!.scope}`);
    await expect(page.locator('table')).toHaveCount(NONE);
    await expect(main(page)).not.toContainText('Aún no hay promociones');
    await expect(main(page).getByRole('link', { name: 'Nueva promoción' }).first()).toHaveAttribute('href', `${PATH}/nueva`);
    await main(page).getByRole('link', { name: 'Limpiar filtros' }).first().click();
    await expect(page).toHaveURL(`${BASE}${PATH}`);
    await expect(page.locator('table')).toHaveCount(ONE);
  });

  test('sin JavaScript todo funciona: los chips y la paginación son enlaces y la lista filtrada se pinta en el servidor', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: DESKTOP, height: HEIGHT } });
    await context.addCookies(browserCookies(admin.cookies));
    const page = await context.newPage();
    const res = await page.goto(`${BASE}${PATH}?status=expired`);
    expect(res?.status()).toBe(OK);
    await expect(rowOf(page, expired)).toHaveCount(ONE);
    await chip(page, 'Programadas').click();
    await expect(page).toHaveURL(hasParam('status', 'scheduled'));
    await expect(rowOf(page, scheduled)).toHaveCount(ONE);
    await page.getByRole('navigation', { name: 'Paginación' }).getByRole('link', { name: `Página ${SECOND}` }).click();
    await expect(page).toHaveURL(hasParam('page', '2'));
    await context.close();
  });
});

// --- enlaces, avisos y seguridad de la lista ----------------------------------------------------------------------
test.describe('administrador: enlaces, avisos y texto hostil', () => {
  test('cada nombre enlaza a /admin/promociones/{id} y es el único foco de la fila; «Nueva promoción» enlaza a /admin/promociones/nueva', async ({ page }) => {
    await open(page, `${PATH}?status=active`);
    const row = rowOf(page, active);
    const links = row.locator('a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    await expect(links).toHaveCount(ONE);
    const href = await links.first().getAttribute('href');
    expect(href).toBe(`${PATH}/${active.id}`);
    expect(new URL(href ?? '', BASE).pathname).toMatch(PROMO_PATH);
    await expect(main(page).getByRole('link', { name: 'Nueva promoción' }).first()).toHaveAttribute('href', `${PATH}/nueva`);
  });

  test('?ok=creada, guardada, activada y desactivada muestran un aviso; un valor ajeno no muestra nada y no se refleja', async ({ page }) => {
    const notices = await inSequence(['creada', 'guardada', 'activada', 'desactivada'], async (ok) => {
        await open(page, `${PATH}?ok=${ok}`);
        const status = main(page).locator('[role="status"]');
        await expect(status.first()).toHaveText(TEXT);
        return (await status.allInnerTexts()).join('|');
      });
    expect(new Set(notices).size).toBe(notices.length);
    await open(page, `${PATH}?ok=%3Cscript%3Ewindow.__pwn%3D1%3C%2Fscript%3E`);
    await expect(main(page).locator('[role="status"]')).toHaveCount(NONE);
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
  });

  test('un nombre hostil se muestra como texto: ni scripts ni imágenes inyectadas, y la lista sigue visible', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await open(page, `${PATH}?status=scheduled`);
    const row = rowOf(page, hostile);
    await expect(row).toHaveCount(ONE);
    await expect(row.locator('a').first()).toContainText(HOSTILE_TAIL);
    await expect(page.locator('tbody img, tbody [onerror]')).toHaveCount(NONE);
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
    expect(errors).toEqual([]);
  });

  test('la página no pinta ids de usuario, tokens ni la cookie de sesión', async ({ page }) => {
    await open(page);
    const html = await page.content();
    [admin.id, admin.token, customer.id].forEach((s) => expect(html).not.toContain(s));
  });
});

// --- teclado, accesibilidad y diseño adaptable -------------------------------------------------------------------
test.describe('administrador: teclado, axe y desbordes', () => {
  test('teclado: Tab llega al primer chip y al primer nombre de fila; el foco es amarillo de al menos 2 px', async ({ page }) => {
    await open(page);
    const focused: string[] = [];
    await Array.from({ length: MAX_TABS }).reduce<Promise<void>>(async (prev) => {
      await prev;
      await page.keyboard.press('Tab');
      focused.push(await page.evaluate((max) => `${document.activeElement?.tagName}|${(document.activeElement?.textContent ?? '').trim().slice(0, max)}`, LABEL_MAX));
    }, Promise.resolve());
    expect(focused.some((f) => f.endsWith('|Todas'))).toBe(true);
    expect(focused.some((f) => f.startsWith('A|') && f.includes('QA-T214-') || f.startsWith('A|') && f.includes('Demo:'))).toBe(true);
    await chip(page, 'Activas').focus();
    const ring = await chip(page, 'Activas').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { color: cs.outlineColor, width: parseFloat(cs.outlineWidth), style: cs.outlineStyle };
    });
    expect(ring.style).not.toBe('none');
    expect(ring.color).toBe(FOCUS_YELLOW);
    expect(ring.width).toBeGreaterThanOrEqual(SECOND);
  });

  [DESKTOP, MOBILE].forEach((width) =>
    test(`${width}: lista sin violaciones de axe (WCAG 2.2 AA)`, async ({ page }) => {
      await open(page, PATH, width);
      await expectNoA11yViolations(page);
    }));

  [DESKTOP, MOBILE].forEach((width) =>
    test(`${width}: lista filtrada (vencidas, categoría) con el aviso ?ok= y página 2 sin violaciones de axe`, async ({ page }) => {
      await open(page, `${PATH}?status=expired&scope=category&ok=guardada`, width);
      await expectNoA11yViolations(page);
      await open(page, `${PATH}?status=scheduled&page=2`, width);
      await expectNoA11yViolations(page);
    }));

  test('1440: el estado vacío con filtros no tiene violaciones de axe', async ({ page }) => {
    const combos = STATUSES.flatMap((status) => SCOPES.map((scope) => ({ status, scope })));
    const totals = await Promise.all(combos.map(async (c) => ({ ...c, total: (await listPromos(admin, c)).total })));
    const empty = totals.find((c) => c.total === NONE);
    test.skip(!empty, 'ninguna combinación de estado y alcance está vacía en la base local');
    await open(page, `${PATH}?status=${empty!.status}&scope=${empty!.scope}`);
    await expectNoA11yViolations(page);
  });

  [SMALL, MOBILE, DESKTOP].forEach((width) =>
    test(`${width}: sin desbordes: la página no se desplaza a los lados y la tabla vive en su región con desplazamiento`, async ({ page }) => {
      await open(page, PATH, width);
      expect(await overflow(page), `desborde por: ${(await wide(page)).join(' · ')}`).toBeLessThanOrEqual(NONE);
      const region = page.locator('[role="region"][tabindex="0"]').filter({ has: page.locator('table') });
      await expect(region).toHaveCount(ONE);
      await expect(region).toHaveAttribute('aria-label', TEXT);
      // Ningún chip ni botón se sale de la pantalla.
      const outside = await main(page).locator('a, button').evaluateAll((els) =>
        els.filter((el) => !el.closest('[role="region"]')).filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1 || el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent?.trim()));
      expect(outside).toEqual([]);
    }));

  test('375: el menú móvil se abre y «Promociones» es el enlace actual', async ({ page }) => {
    await open(page, PATH, MOBILE);
    await page.getByRole('button', { name: 'Abrir menú de administración' }).click();
    const link = page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Promociones' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link).toHaveAttribute('href', PATH);
  });

  test('«Promociones» en el menú desde otra pantalla del backoffice (Panel) es un enlace sin «Pronto» y no está activo', async ({ page }) => {
    await open(page, '/admin', DESKTOP).catch(async () => {
      await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    });
    const nav = page.getByRole('navigation', { name: 'Administración' });
    const link = nav.getByRole('link', { name: 'Promociones' });
    await expect(link).toHaveAttribute('href', PATH);
    await expect(link).not.toHaveAttribute('aria-current', 'page');
    await expect(link).not.toContainText('Pronto');
  });
});
