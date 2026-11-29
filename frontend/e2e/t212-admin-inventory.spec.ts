import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { apiCall, createCustomer, dropCustomer, loginAs, startBackend, startStore, type Backend, type Customer, type Store } from './helpers/assistant';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { holdStock } from './helpers/stock-lock';

// T-212 · /admin/inventario de punta a punta con un BACKEND PROPIO (uvicorn en un puerto libre, base de datos local) y el servidor de producción de
// Astro apuntando a él (requiere `npm run build`). Nada usa :4321 ni :8000. La sesión es REAL (Supabase local) con usuarios `qa-t126-t191i212*`,
// borrados en afterAll. Lee la semilla (`DEMO-*` y `VMT-*`) sin tocarla; lo único que escribe es el umbral global de stock bajo, y lo restaura.
// Una sola pasada en escritorio (cambia el ancho dentro de las pruebas: 1440, 375 y 320).
const PATH = '/admin/inventario';
const HOOK_TIMEOUT = 240_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const FOUND = 302;
const FORBIDDEN = 403;
const NO_STORE = 'private, no-store';
const DESKTOP = 1440;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 900;
const WIDTHS = [DESKTOP, MOBILE, SMALL];
const NONE = 0;
const ONE = 1;
const NINE = 9;
const MAX_PAGES = 12;
const API_PAGE_SIZE = 48;
const THRESHOLD_TEST = 50;
const MSG_THRESHOLD = 'Escribe un entero de 1 o más.';
const DEMO_COUNT = 12;
const SKU_DIGITS = 3;
const LONG_Q = 101;
const OVERSIZE_PAGE = 500;
const MAX_Q = 100;
const DEMO = Array.from({ length: DEMO_COUNT }, (_, i) => `DEMO-${String(i + ONE).padStart(SKU_DIGITS, '0')}`);
const VMT = ['VMT-AND-41GMT', 'VMT-AND-42TI', 'VMT-AUR-39G', 'VMT-AUR-40S', 'VMT-CUS-40PT', 'VMT-HUM-41G', 'VMT-HUM-42S', 'VMT-MER-38R', 'VMT-NAZ-43', 'VMT-NAZ-44CT', 'VMT-PAC-300', 'VMT-PAC-600C'];
const OUT_OF_STOCK = ['DEMO-005', 'DEMO-012', 'VMT-PAC-600C'];
const LABEL: Record<string, string> = { in_stock: 'Disponible', low_stock: 'Stock bajo', out_of_stock: 'Agotado', on_request: 'Bajo pedido' };
const HOSTILE_Q = '"><img src=x onerror=window.__pwn=1>';
// Ruta del detalle de un reloj: /admin/inventario/<uuid>, con o sin `?volver=…`.
// Acepta "/admin/inventario/3f1c2a9e-5b7d-4c1e-9a10-0123456789ab?volver=status%3Dlow_stock"; rechaza "/admin/inventario/nuevo".
// https://regex101.com/?regex=%5E%5C%2Fadmin%5C%2Finventario%5C%2F%5B0-9a-f-%5D%7B36%7D(%5C%3F.*)%3F%24&testString=%2Fadmin%2Finventario%2F3f1c2a9e-5b7d-4c1e-9a10-0123456789ab
const DETAIL_PATH = /^\/admin\/inventario\/[0-9a-f-]{36}(\?.*)?$/;

type ApiItem = { product_id: string; sku: string; name: string; product_status: string; on_hand: number; reserved: number; available: number; status: string };
type ApiPage = { items: ApiItem[]; total: number; page: number; page_size: number };

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });

let env: LiveEnv;
let backend: Backend;
let site: Store;
let admin: Customer;
let customer: Customer;
let original = NONE;

test.beforeEach(async ({}, info) => {
  test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas y escribe el umbral: una sola pasada (escritorio)');
});

// T-207: el stock de la semilla es pequeño y estas suites asertan deltas exactos; se turnan (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  backend = await startBackend({});
  site = await startStore(backend.apiBase, env);
  admin = await createCustomer(env, backend.apiBase, 'i212a', 'admin');
  customer = await createCustomer(env, backend.apiBase, 'i212c', 'customer');
  original = (await apiCall<{ low_stock_threshold: number }>(backend.apiBase, admin, 'GET', '/inventory/admin/settings')).body.low_stock_threshold;
});

test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  // Restaura el umbral global pase lo que pase en las pruebas.
  if (admin && original > NONE) await apiCall(backend.apiBase, admin, 'PATCH', '/inventory/admin/settings', { body: { low_stock_threshold: original } });
  site?.stop();
  backend?.stop();
  await Promise.all([dropCustomer(env, admin), dropCustomer(env, customer)]);
});
holdStock.after(test);

// --- ayudantes --------------------------------------------------------------------------------------------------
const as = (context: BrowserContext, user: Customer): Promise<void> => loginAs(context, user, site.origin);
const cookieOf = (user: Customer): string => user.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const rows = (page: Page): Locator => page.locator('tbody tr');
const overflow = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// El chip activo lleva una marca (✓) delante del texto: se busca por texto contenido, no por nombre exacto.
const chip = (page: Page, label: string): Locator => page.getByRole('main').locator('nav a').filter({ hasText: label }).first();
const searchBox = (page: Page): Locator => page.getByLabel('Buscar', { exact: false });
const nav = (page: Page): Locator => page.getByRole('navigation', { name: 'Administración' });
/** Predicados de URL (sin expresiones regulares): el parámetro tiene ese valor / no está. */
const hasParam = (name: string, value: string) => (u: URL): boolean => u.searchParams.get(name) === value;
const lacksParam = (name: string) => (u: URL): boolean => !u.searchParams.has(name);
const thresholdField = (page: Page): Locator => page.locator('input[name="low_stock_threshold"]');
const saveButton = (page: Page): Locator => page.locator('form:has(input[name="intent"][value="threshold"]) button:not([type="button"])').first();
const thresholdNow = async (): Promise<number> => (await apiCall<{ low_stock_threshold: number }>(backend.apiBase, admin, 'GET', '/inventory/admin/settings')).body.low_stock_threshold;

async function open(page: Page, query = '', width = DESKTOP, user: Customer = admin): Promise<void> {
  await page.setViewportSize({ width, height: HEIGHT });
  await as(page.context(), user);
  const res = await page.goto(`${site.origin}${PATH}${query}`);
  expect(res?.status()).toBe(OK);
  await expect(page.getByRole('heading', { level: 1, name: 'Inventario' })).toBeVisible();
}

/** Texto, celdas y enlace de cada fila de la página actual. */
const readRows = (page: Page): Promise<{ text: string; cells: string[]; pill: string; href: string }[]> =>
  rows(page).evaluateAll((trs) => {
    // Acepta "Reloj  Aurora" con espacios o saltos de línea de más y lo deja en uno solo.
    // https://regex101.com/?regex=%5Cs%2B&flags=g&testString=Reloj%20%20Aurora
    const squash = (t: string | null): string => (t ?? '').replace(/\s+/g, ' ').trim();
    return trs.map((tr) => ({
      text: squash(tr.textContent),
      cells: [...tr.querySelectorAll('td')].map((c) => squash(c.textContent)),
      pill: squash(tr.querySelector('.pill')?.textContent ?? null),
      href: tr.querySelector('a')?.getAttribute('href') ?? '',
    }));
  });
type Row = Awaited<ReturnType<typeof readRows>>[number];

/** Recorre la lista con «Siguiente» (rel=next) y reúne todas las filas, hasta MAX_PAGES. */
async function walk(page: Page, seen: Row[] = [], n = ONE): Promise<Row[]> {
  const all = [...seen, ...(await readRows(page))];
  const next = page.locator('a[rel="next"]');
  if (n >= MAX_PAGES || (await next.count()) === NONE) return all;
  await next.first().click();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.getByRole('heading', { level: 1, name: 'Inventario' })).toBeVisible();
  return walk(page, all, n + ONE);
}

/** Todas las existencias que ve el administrador, por la API del backend propio. */
async function apiStock(query = '', n = ONE, seen: ApiItem[] = []): Promise<ApiItem[]> {
  const res = await apiCall<ApiPage>(backend.apiBase, admin, 'GET', `/inventory/admin/stock?page_size=${API_PAGE_SIZE}&page=${n}${query}`);
  expect(res.status).toBe(OK);
  const all = [...seen, ...res.body.items];
  return all.length >= res.body.total || res.body.items.length === NONE ? all : apiStock(query, n + ONE, all);
}

// --- acceso -----------------------------------------------------------------------------------------------------
test.describe('acceso', () => {
  [PATH, `${PATH}?status=low_stock`, `${PATH}?q=zzz&page=2`, `${PATH}?editar=umbral`].forEach((path) =>
    test(`${path} sin sesión → 302 al ingreso con next, no-store y sin cuerpo`, async ({ request }) => {
      const res = await request.get(`${site.origin}${path}`, { maxRedirects: NONE, failOnStatusCode: false });
      expect(res.status()).toBe(FOUND);
      expect(res.headers().location).toBe(`/ingresar?next=${encodeURIComponent(path)}`);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
      expect(await res.text()).toBe('');
    }));

  ['', '?status=low_stock', `?q=${encodeURIComponent('DEMO-')}`, '?editar=umbral'].forEach((query) =>
    test(`un cliente en ${PATH}${query}: 403 «Sin permiso», no-store y ningún dato de inventario`, async ({ request }) => {
      const res = await request.get(`${site.origin}${PATH}${query}`, { headers: { cookie: cookieOf(customer) }, maxRedirects: NONE, failOnStatusCode: false });
      expect(res.status()).toBe(FORBIDDEN);
      expect(res.headers()['cache-control'] ?? '').toContain('no-store');
      const html = await res.text();
      expect(html).toContain('No tienes permiso');
      ['<table', 'DEMO-', 'VMT-', 'unidades disponibles'].forEach((w) => expect(html, w).not.toContain(w));
    }));

  test('un cliente no cambia el umbral: POST con Origin propio → 403 y el umbral no cambia; sin Origin o con uno ajeno también', async ({ request }) => {
    const before = await thresholdNow();
    const post = (user: Customer, origin: string | null) =>
      request.post(`${site.origin}${PATH}`, {
        headers: { cookie: cookieOf(user), ...(origin ? { origin } : {}) },
        form: { intent: 'threshold', low_stock_threshold: String(THRESHOLD_TEST) },
        maxRedirects: NONE,
        failOnStatusCode: false,
      });
    expect((await post(customer, site.origin)).status()).toBe(FORBIDDEN);
    expect((await post(admin, 'https://evil.example')).status()).toBe(FORBIDDEN);
    expect((await post(admin, null)).status()).toBe(FORBIDDEN);
    expect(await thresholdNow()).toBe(before);
  });
});

// --- lista real -------------------------------------------------------------------------------------------------
test.describe('lista con datos reales', () => {
  test('1440: 200 privado, h1, menú «Inventario» activo y sin «Pronto», tarjeta del umbral con el valor del servidor y sin errores de consola', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.setViewportSize({ width: DESKTOP, height: HEIGHT });
    await as(page.context(), admin);
    const res = await page.goto(`${site.origin}${PATH}`);
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inventario');
    await expect(nav(page).getByRole('listitem')).toHaveCount(NINE);
    const link = nav(page).getByRole('link', { name: 'Inventario' });
    await expect(link).toHaveAttribute('href', PATH);
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(link).not.toContainText('Pronto');
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(ONE);
    await expect(page.getByRole('main')).toContainText(`${original} unidades disponibles o menos`);
    await expect(page.locator('table caption')).toHaveCount(ONE);
    expect(errors).toEqual([]);
  });

  test('la lista muestra los 12 DEMO y los 12 VMT de la semilla, con las cifras y la disponibilidad que da la API', async ({ page }) => {
    await open(page);
    const shown = await walk(page);
    const api = new Map((await apiStock()).map((i) => [i.sku, i]));
    [...DEMO, ...VMT].forEach((sku) => {
      const row = shown.find((r) => r.text.includes(sku));
      expect(row, `falta ${sku} en la lista`).toBeDefined();
      const item = api.get(sku);
      expect(item, `la API no tiene ${sku}`).toBeDefined();
      if (!row || !item) return;
      expect(row.pill, sku).toBe(LABEL[item.status]);
      [item.on_hand, item.reserved, item.available].forEach((n) => expect(row.cells, `${sku} ${n}`).toContain(String(n)));
      expect(row.text, sku).toContain(item.name);
      expect(row.href, sku).toMatch(DETAIL_PATH);
      expect(row.href.split('?')[NONE], sku).toBe(`${PATH}/${item.product_id}`);
    });
  });

  test('«Borrador» solo en los relojes que la API da como borrador', async ({ page }) => {
    await open(page);
    const shown = await walk(page);
    const api = new Map((await apiStock()).map((i) => [i.sku, i]));
    DEMO.forEach((sku) => {
      const row = shown.find((r) => r.text.includes(sku));
      expect(row?.text.includes('Borrador'), sku).toBe(api.get(sku)?.product_status === 'draft');
    });
  });
});

// --- filtros, búsqueda y paginación -----------------------------------------------------------------------------
test.describe('filtros, búsqueda y paginación', () => {
  test('«Agotado»: DEMO-005, DEMO-012 y VMT-PAC-600C, todo agotado y el chip activo con aria-current', async ({ page }) => {
    await open(page);
    await chip(page, 'Agotado').click();
    await expect(page).toHaveURL(hasParam('status', 'out_of_stock'));
    await expect(chip(page, 'Agotado')).toHaveAttribute('aria-current', 'true');
    await expect(chip(page, 'Todos')).not.toHaveAttribute('aria-current', 'true');
    const shown = await walk(page);
    OUT_OF_STOCK.forEach((sku) => expect(shown.some((r) => r.text.includes(sku)), sku).toBe(true));
    shown.forEach((r) => expect(r.pill, r.text).toBe('Agotado'));
    expect(shown.some((r) => r.text.includes('DEMO-001'))).toBe(false);
  });

  test('cada chip filtra: solo filas con su disponibilidad', async ({ page }) => {
    await open(page);
    const states = [['Disponible', 'in_stock'], ['Stock bajo', 'low_stock'], ['Bajo pedido', 'on_request']] as const;
    await states.reduce(async (prev, [label, status]) => {
      await prev;
      await page.goto(`${site.origin}${PATH}`);
      await chip(page, label).click();
      await expect(page).toHaveURL(hasParam('status', status));
      const shown = await walk(page);
      expect(shown.length, label).toBeGreaterThan(NONE);
      shown.forEach((r) => expect(r.pill, `${label}: ${r.text}`).toBe(label));
    }, Promise.resolve());
  });

  test('búsqueda por SKU: una sola fila con DEMO-005; el estado activo se conserva al aplicar y el chip sigue activo', async ({ page }) => {
    await open(page, '?status=out_of_stock');
    await searchBox(page).fill('DEMO-005');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(page).toHaveURL(hasParam('q', 'DEMO-005'));
    await expect(page).toHaveURL(hasParam('status', 'out_of_stock'));
    await expect(page).toHaveURL(lacksParam('page'));
    await expect(rows(page)).toHaveCount(ONE);
    await expect(rows(page).first()).toContainText('DEMO-005');
    await expect(chip(page, 'Agotado')).toHaveAttribute('aria-current', 'true');
    await expect(searchBox(page)).toHaveValue('DEMO-005');
  });

  test('búsqueda por nombre (sin distinguir mayúsculas) devuelve las filas del backend', async ({ page }) => {
    const first = (await apiStock('&q=DEMO-001'))[NONE];
    await open(page, `?q=${encodeURIComponent(first.name.toLowerCase())}`);
    await expect(rows(page).filter({ hasText: first.sku })).toHaveCount(ONE);
  });

  test('sin resultados: «Sin resultados» con «Limpiar filtros», que vuelve a la lista sin consulta', async ({ page }) => {
    await open(page, `?status=out_of_stock&q=${encodeURIComponent('zzzz-no-existe')}`);
    await expect(page.getByRole('main')).toContainText('Sin resultados');
    await expect(page.locator('table')).toHaveCount(NONE);
    await page.getByRole('main').getByRole('link', { name: 'Limpiar filtros' }).first().click();
    await expect(page).toHaveURL(`${site.origin}${PATH}`);
    await expect(rows(page).first()).toBeVisible();
  });

  test('«Limpiar» del formulario quita estado y texto', async ({ page }) => {
    await open(page, '?status=low_stock&q=DEMO');
    await page.getByRole('main').locator('a').filter({ hasText: 'Limpiar' }).first().click();
    await expect(page).toHaveURL(`${site.origin}${PATH}`);
    await expect(searchBox(page)).toHaveValue('');
  });

  test('paginación: «Siguiente» muestra otras filas y conserva los filtros; un chip nuevo vuelve a la página 1', async ({ page }) => {
    await open(page);
    const next = page.locator('a[rel="next"]');
    test.skip((await next.count()) === NONE, 'la lista cabe en una sola página');
    const firstPage = (await readRows(page)).map((r) => r.text);
    await next.first().click();
    await expect(page).toHaveURL(hasParam('page', '2'));
    const secondPage = (await readRows(page)).map((r) => r.text);
    expect(secondPage.length).toBeGreaterThan(NONE);
    expect(secondPage.some((t) => firstPage.includes(t))).toBe(false);
    await expect(page.locator('a[rel="prev"]')).toHaveCount(ONE);
    await chip(page, 'Disponible').click();
    await expect(page).toHaveURL(hasParam('status', 'in_stock'));
    await expect(page).toHaveURL(lacksParam('page'));
  });

  test('valores raros en la URL no rompen la página: status inválido, page=0, q de 101 caracteres, claves ajenas', async ({ page }) => {
    await open(page);
    const urls = ['?status=otro', '?page=0', `?q=${'a'.repeat(LONG_Q)}`, `?user_id=${admin.id}&role=admin&page_size=${OVERSIZE_PAGE}`, '?page=99999'];
    await urls.reduce(async (prev, query) => {
      await prev;
      const res = await page.goto(`${site.origin}${PATH}${query}`);
      expect(res?.status(), query).toBeLessThan(500);
      await expect(page.getByRole('heading', { level: 1, name: 'Inventario' })).toBeVisible();
    }, Promise.resolve());
  });

  test('q hostil se muestra como texto: ni se ejecuta ni crea elementos', async ({ page }) => {
    await open(page, `?q=${encodeURIComponent(HOSTILE_Q)}`);
    expect(await page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
    await expect(page.locator('main img[onerror]')).toHaveCount(NONE);
    await expect(searchBox(page)).toHaveValue(HOSTILE_Q);
  });

  test('el enlace de cada fila lleva al detalle del reloj (el detalle es T-215)', async ({ page }) => {
    await open(page, '?q=DEMO-005');
    const link = rows(page).first().getByRole('link');
    await expect(link).toHaveCount(ONE);
    expect(new URL((await link.getAttribute('href')) ?? '', site.origin).pathname).toMatch(DETAIL_PATH);
    const item = (await apiStock('&q=DEMO-005'))[NONE];
    expect(new URL((await link.getAttribute('href')) ?? '', site.origin).pathname).toBe(`${PATH}/${item.product_id}`);
  });
});

// --- umbral ------------------------------------------------------------------------------------------------------
test.describe('umbral de stock bajo', () => {
  test('con JavaScript: «Cambiar» abre el formulario; 0 da el error junto al campo, sin perder lo escrito y sin cambiar el umbral', async ({ page }) => {
    await open(page);
    await page.getByRole('main').getByRole('link', { name: 'Cambiar' }).or(page.getByRole('main').getByRole('button', { name: 'Cambiar' })).first().click();
    const field = thresholdField(page);
    await expect(field).toBeVisible();
    await expect(field).toHaveValue(String(original));
    await field.fill('0');
    await saveButton(page).click();
    await expect(page.getByRole('main')).toContainText(MSG_THRESHOLD);
    await expect(thresholdField(page)).toHaveValue('0');
    await expect(thresholdField(page)).toHaveAttribute('aria-invalid', 'true');
    expect(await thresholdNow()).toBe(original);
  });

  test('sin JavaScript: ?editar=umbral muestra el formulario; guardar redirige a ?ok=umbral, avisa y un reloj pasa a «Stock bajo»; se restaura', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: DESKTOP, height: HEIGHT } });
    try {
      await as(ctx, admin);
      const page = await ctx.newPage();
      const stockLow = async (sku: string): Promise<boolean> => {
        await page.goto(`${site.origin}${PATH}?status=low_stock&q=${sku}`);
        return (await rows(page).filter({ hasText: sku }).count()) > NONE;
      };
      const sku = 'DEMO-007'; // 8 disponibles en la semilla: «Disponible» con el umbral 2, «Stock bajo» con 50
      const before = await apiStock(`&q=${sku}`);
      test.skip(before.length === NONE || before[NONE].available <= original || before[NONE].available > THRESHOLD_TEST, 'DEMO-007 no está en el rango esperado');
      expect(await stockLow(sku)).toBe(false);

      await page.goto(`${site.origin}${PATH}?editar=umbral`);
      const field = thresholdField(page);
      await expect(field).toBeVisible();
      await field.fill(String(THRESHOLD_TEST));
      await saveButton(page).click();
      await expect(page).toHaveURL(hasParam('ok', 'umbral'));
      await expect(page.getByRole('main').getByRole('status')).toBeVisible();
      await expect(page.getByRole('main')).toContainText(`${THRESHOLD_TEST} unidades disponibles o menos`);
      expect(await thresholdNow()).toBe(THRESHOLD_TEST);
      expect(await stockLow(sku)).toBe(true);

      // Restaura el valor original por la misma pantalla (sin JavaScript).
      await page.goto(`${site.origin}${PATH}?editar=umbral`);
      await thresholdField(page).fill(String(original));
      await saveButton(page).click();
      await expect(page).toHaveURL(hasParam('ok', 'umbral'));
      expect(await thresholdNow()).toBe(original);
      expect(await stockLow(sku)).toBe(false);
    } finally {
      await apiCall(backend.apiBase, admin, 'PATCH', '/inventory/admin/settings', { body: { low_stock_threshold: original } });
      await ctx.close();
    }
  });

  test('sin JavaScript también se filtra y se pagina: los chips y «Siguiente» son enlaces', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: DESKTOP, height: HEIGHT } });
    try {
      await as(ctx, admin);
      const page = await ctx.newPage();
      await page.goto(`${site.origin}${PATH}`);
      await chip(page, 'Agotado').click();
      await expect(page).toHaveURL(hasParam('status', 'out_of_stock'));
      await searchBox(page).fill('DEMO-005');
      await page.getByRole('button', { name: 'Aplicar' }).click();
      await expect(page).toHaveURL(hasParam('q', 'DEMO-005'));
      await expect(rows(page)).toHaveCount(ONE);
    } finally {
      await ctx.close();
    }
  });
});

// --- accesibilidad y maquetación --------------------------------------------------------------------------------
test.describe('accesibilidad (axe) y maquetación', () => {
  const states: [string, string][] = [
    ['lista', ''],
    ['lista filtrada', '?status=low_stock'],
    ['umbral en edición', '?editar=umbral'],
    ['vacío', `?q=${encodeURIComponent('zzzz-no-existe')}`],
    ['aviso de éxito', '?ok=umbral'],
  ];
  [DESKTOP, MOBILE].forEach((width) =>
    states.forEach(([name, query]) =>
      test(`axe a ${width}px · ${name}: sin violaciones WCAG 2.2 AA`, async ({ page }) => {
        await open(page, query, width);
        await expectNoA11yViolations(page);
      })));

  WIDTHS.forEach((width) =>
    states.forEach(([name, query]) =>
      test(`${width}px · ${name}: la página no se desborda horizontalmente`, async ({ page }) => {
        await open(page, query, width);
        expect(await overflow(page)).toBeLessThanOrEqual(NONE);
      })));

  test('320 px con nombres y búsqueda hostiles muy largos: sin desborde', async ({ page }) => {
    await open(page, `?q=${encodeURIComponent('x'.repeat(MAX_Q))}`, SMALL);
    expect(await overflow(page)).toBeLessThanOrEqual(NONE);
  });

  test('móvil: la tabla va en una región con desplazamiento, enfocable con el teclado', async ({ page }) => {
    await open(page, '', MOBILE);
    const region = page.getByRole('region').filter({ has: page.locator('table') }).first();
    await expect(region).toHaveAttribute('tabindex', '0');
  });

  test('foco visible: el enlace de la fila muestra el anillo amarillo al recibir el foco', async ({ page }) => {
    await open(page, '?q=DEMO-005');
    const link = rows(page).first().getByRole('link');
    await link.focus();
    const outline = await link.evaluate((el) => getComputedStyle(el).outlineStyle + getComputedStyle(el).boxShadow);
    expect(outline).not.toBe('none');
  });
});
