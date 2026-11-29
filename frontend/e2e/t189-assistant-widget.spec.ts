import { expect, test, type Locator, type Page } from '@playwright/test';
import { ASSISTANT_NOTICE_VERSION } from '../src/lib/assistant/notice';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import { SEED_SKU } from './helpers/orders-live';
import { indices, sequence } from './helpers/ui-a';

// T-189 · E2E del widget del asistente (CA-ASSISTANT-35, 38, 39; SPEC §11.1, §11.8). Sin sesión real: el estado del asistente se simula en el
// navegador (`page.route` sobre /bff/assistant/*) salvo el caso «sin sesión», que usa la ruta SSR de verdad (responde 401 sola, R18).
// El flujo con el proveedor simulado de punta a punta es T-191. Las pruebas con sesión, checkout y /admin están en t189-assistant-checkout.spec.ts.
const API = 'http://127.0.0.1:8000/api/v1';
const NONE = 0;
const ONE = 1;
const HALF = 2;
const OK = 200;
const UNAUTHORIZED = 401;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const SMALL_W = 360;
const SMALL_H = 740;
const WIDE = { width: DESKTOP_W, height: DESKTOP_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const TOUCH = 44;
const TOLERANCE = 0.5;
const MIN_SHEET_WIDTH = 324;
const SLOW = 120_000;
const TAB_STOPS = 12;
const MAX_MOTION_S = 0.01; // «0.00001s» es el idioma habitual de reduced-motion
const LABEL_CUT = 30;
const PRICE_CENTS = 1850050;
const STATE_URL = '**/bff/assistant/state';
const MESSAGES_URL = '**/bff/assistant/messages';
const CONVERSATION_URL = '**/bff/assistant/conversation';
// La versión viene del código (T-205): el servidor y el widget deben coincidir (se comprueba en assistant-flow.spec.ts).
const NOTICE_VERSION = ASSISTANT_NOTICE_VERSION;
const HOSTILE = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
const STORE_PATHS = ['/', '/relojes', '/nosotros', '/privacidad', '/terminos', '/pagina-que-no-existe-t189'];
const AUTH_PATHS = ['/ingresar', '/registro'];
// Acepta el nombre accesible del lanzador: "Chat con IA" casa; "Cerrar el asistente" no.
// https://regex101.com/?regex=chat%20con%20ia&flags=i
const LAUNCHER = /chat con ia/i;
// Acepta el nombre del botón de cerrar: "Cerrar el asistente" casa; "Enviar" no.
// https://regex101.com/?regex=cerrar&flags=i
const CLOSE = /cerrar/i;
// Acepta el enlace de ingreso con retorno: "/ingresar?next=%2F" casa; "/registro" no.
// https://regex101.com/?regex=%5E%2Fingresar%5C%3Fnext%3D&flags=
const LOGIN_NEXT = /^\/ingresar\?next=/;
// Acepta el texto del catálogo: "Ver el catálogo" casa; "Contacto" no.
// https://regex101.com/?regex=cat%C3%A1logo&flags=i
const CATALOG = /cat[aá]logo/i;
// Acepta el texto de contacto: "Contacto" casa; "Catálogo" no.
// https://regex101.com/?regex=contacto&flags=i
const CONTACT = /contacto/i;
// Acepta el botón de información del reloj: "Información de Valmont Aurora" casa; "Catálogo" no.
// https://regex101.com/?regex=%5Einformaci%C3%B3n%20de%20&flags=i
const INFO = /^informaci[oó]n de /i;
// Acepta la URL de una ficha: "http://localhost:4321/relojes/demo-1" casa; "http://localhost:4321/relojes" no.
// https://regex101.com/?regex=%2Frelojes%2F%5Ba-z0-9-%5D%2B%24&flags=
const PRODUCT_URL = /\/relojes\/[a-z0-9-]+$/;
// Acepta la URL del catálogo: "http://localhost:4321/relojes" casa; "http://localhost:4321/nosotros" no.
// https://regex101.com/?regex=%2Frelojes&flags=
const CATALOG_URL = /\/relojes/;
// Acepta las URL del código del widget: "/src/islands/assistant-widget.ts" casa; "/src/islands/countdown.ts" no.
// https://regex101.com/?regex=assistant&flags=
const ASSISTANT_URL = /assistant/;

const widget = (page: Page): Locator => page.locator('valmont-assistant');
const launcher = (page: Page): Locator => widget(page).getByRole('button', { name: LAUNCHER });
const windowOf = (page: Page): Locator => widget(page).getByRole('dialog');
const json = (body: unknown) => ({ status: OK, contentType: 'application/json', body: JSON.stringify(body) });

const stateOk = (accepted = true) => ({
  enabled: true,
  account_tag: '0123456789abcdef',
  notice: { current_version: NOTICE_VERSION, accepted_version: accepted ? NOTICE_VERSION : null, accepted_at: accepted ? '2026-11-28T12:00:00Z' : null },
  care: { available: false, topics: [] },
  taste_count: 0,
  has_conversation: false,
});
const card = (over: Record<string, unknown> = {}) => ({
  slug: 'demo-automatico-001',
  name: 'Valmont Aurora',
  price: { amount: PRICE_CENTS, currency: 'PEN' },
  original_price: null,
  availability: { status: 'in_stock', lead_time_days: null },
  image: null,
  reason: 'Automático y de 40 mm, dentro de tu presupuesto.',
  matches: ['budget', 'movement'],
  ...over,
});
const replyOk = (over: Record<string, unknown> = {}) => ({
  mode: 'recommendations',
  message: 'Te propongo un reloj dentro de tu presupuesto.',
  cards: [card()],
  tastes: [],
  quick_replies: ['Caja de acero'],
  out_of_scope: false,
  degraded: false,
  degraded_reason: null,
  ...over,
});
/** Simula en el navegador un cliente con sesión y el aviso aceptado (o no). */
async function asCustomer(page: Page, opts: { accepted?: boolean; reply?: unknown } = {}): Promise<void> {
  await page.route(STATE_URL, (r) => r.fulfill(json(stateOk(opts.accepted ?? true))));
  await page.route(CONVERSATION_URL, (r) => r.fulfill(json({ conversation: null })));
  await page.route(MESSAGES_URL, (r) => r.fulfill(json(opts.reply ?? replyOk())));
}
const openWidget = async (page: Page): Promise<void> => {
  await launcher(page).click();
  await expect(windowOf(page)).toBeVisible();
};
const firstSlug = async (page: Page): Promise<string> => {
  // T-207: el primero del listado es el publicado más reciente, que puede ser un `QA-*` de otra suite que se borra a mitad de la prueba; se usa un reloj de la semilla.
  const res = await page.request.get(`${API}/catalog/products?page_size=48`);
  expect(res.status()).toBe(OK);
  const seed = ((await res.json()) as { items: { slug: string; sku: string }[] }).items.find((p) => SEED_SKU.test(p.sku));
  expect(seed, 'el backend debe tener un reloj de la semilla').toBeTruthy();
  return seed!.slug;
};
const overflowX = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const boxIn = async (el: Locator, size: { width: number; height: number }): Promise<void> => {
  const box = (await el.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(box.y).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width + TOLERANCE);
  expect(box.y + box.height).toBeLessThanOrEqual(size.height + TOLERANCE);
};
const typeAndSend = async (page: Page, text: string): Promise<void> => {
  await windowOf(page).getByRole('textbox').fill(text);
  await page.keyboard.press('Enter');
};

test.describe.configure({ timeout: SLOW });

test.describe('CA-ASSISTANT-38 · dónde aparece', () => {
  STORE_PATHS.forEach((path) =>
    test(`aparece en ${path}: un solo widget con el lanzador visible`, async ({ page }) => {
      await page.goto(path);
      await expect(widget(page)).toHaveCount(ONE);
      await expect(launcher(page)).toBeVisible();
    }),
  );

  // El paso de assistantProduct desde la ficha es de T-190 (y su E2E de T-191): aquí solo se exige que el widget esté en la ficha.
  test('aparece en la ficha de un reloj', async ({ page }) => {
    const slug = await firstSlug(page);
    await page.goto(`/relojes/${slug}`);
    await expect(widget(page)).toHaveCount(ONE);
    await expect(launcher(page)).toBeVisible();
  });

  test('en la portada no hay «Información de [reloj]»', async ({ page }) => {
    await asCustomer(page);
    await page.goto('/');
    await openWidget(page);
    await expect(windowOf(page).getByRole('button', { name: INFO })).toHaveCount(NONE);
  });

  AUTH_PATHS.forEach((path) =>
    test(`no aparece en ${path} (AuthLayout)`, async ({ page }) => {
      await page.goto(path);
      await expect(widget(page)).toHaveCount(NONE);
      await expect(page.getByRole('button', { name: LAUNCHER })).toHaveCount(NONE);
    }),
  );
});

test.describe('CA-ASSISTANT-35 · sin sesión (ruta SSR real, R18)', () => {
  test('el lanzador abre «Ingresa para usar el asistente» con enlace a /ingresar?next= y la ruta responde 401 sin tocar el backend', async ({ page }) => {
    const toBackend: string[] = [];
    page.on('request', (r) => r.url().startsWith('http://127.0.0.1:8000') && toBackend.push(r.url()));
    const stateResponse = page.waitForResponse((r) => r.url().includes('/bff/assistant/state'));
    await page.goto('/');
    await launcher(page).click();
    expect((await stateResponse).status()).toBe(UNAUTHORIZED);
    await expect(windowOf(page)).toContainText('Ingresa para usar el asistente');
    const href = await windowOf(page).locator('a[href^="/ingresar"]').first().getAttribute('href');
    expect(href).toMatch(LOGIN_NEXT);
    expect(toBackend, 'el navegador no habla con el backend').toEqual([]);
  });

  test('sin sesión no se hace ninguna otra llamada a /bff/assistant', async ({ page }) => {
    const calls: string[] = [];
    page.on('request', (r) => r.url().includes('/bff/assistant/') && calls.push(new URL(r.url()).pathname));
    await page.goto('/');
    await launcher(page).click();
    await expect(windowOf(page)).toContainText('Ingresa para usar el asistente');
    expect(calls).toEqual(['/bff/assistant/state']);
  });
});

test.describe('CA-ASSISTANT-39 · accesibilidad (§11.8)', () => {
  test('al abrir, el foco entra en la ventana; Esc cierra y devuelve el foco al lanzador', async ({ page }) => {
    await asCustomer(page);
    await page.goto('/');
    await openWidget(page);
    expect(await page.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(windowOf(page)).toBeHidden();
    await expect(launcher(page)).toBeFocused();
    await expect(launcher(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('el botón de cerrar es alcanzable con el teclado (Shift+Tab desde el campo) y devuelve el foco al lanzador', async ({ page }) => {
    await asCustomer(page);
    await page.goto('/');
    await openWidget(page);
    const labels = await sequence(indices(TAB_STOPS), async () => {
      await page.keyboard.press('Shift+Tab');
      return page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim() ?? '');
    });
    expect(labels.some((l) => CLOSE.test(l)), 'el botón de cerrar es alcanzable con el teclado').toBe(true);
    await windowOf(page).getByRole('button', { name: CLOSE }).click();
    await expect(launcher(page)).toBeFocused();
  });

  test('axe: sin violaciones con el widget cerrado y con el widget abierto (sin sesión)', async ({ page }) => {
    await page.goto('/');
    await expectNoA11yViolations(page);
    await openWidget(page);
    await expectNoA11yViolations(page);
  });

  test('axe: sin violaciones con el aviso, con tarjetas y respuestas rápidas y con el rechazo', async ({ page }) => {
    await asCustomer(page, { accepted: false });
    await page.goto('/');
    await openWidget(page);
    await expect(windowOf(page).getByRole('button', { name: 'Entendido' })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.unroute(STATE_URL);
    await page.route(STATE_URL, (r) => r.fulfill(json(stateOk(true))));
    await page.reload();
    await openWidget(page);
    await typeAndSend(page, 'Busco un reloj elegante');
    await expect(windowOf(page)).toContainText('Te propongo un reloj');
    await expectNoA11yViolations(page);
    await page.unroute(MESSAGES_URL);
    await page.route(MESSAGES_URL, (r) =>
      r.fulfill(json(replyOk({ out_of_scope: true, message: 'Solo puedo ayudarte con relojes Valmont.', cards: [], quick_replies: ['Ver el catálogo'] }))),
    );
    await typeAndSend(page, '¿Capital de Francia?');
    await expect(windowOf(page)).toContainText('Solo puedo ayudarte');
    await expectNoA11yViolations(page);
  });

  test('los objetivos táctiles del lanzador y de la ventana abierta miden al menos 44 px', async ({ page }) => {
    await asCustomer(page);
    await page.goto('/');
    const l = (await launcher(page).boundingBox())!;
    expect(Math.min(l.width, l.height)).toBeGreaterThanOrEqual(TOUCH - TOLERANCE);
    await openWidget(page);
    const small = await windowOf(page)
      .locator('button, textarea, input')
      .evaluateAll(
        (els, args) =>
          els
            .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
            .map((el) => ({ text: `${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, args.cut)}`, w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
            .filter((b) => b.w < args.min || b.h < args.min)
            .map((b) => `${b.text} ${Math.round(b.w)}x${Math.round(b.h)}`),
        { min: TOUCH - TOLERANCE, cut: LABEL_CUT },
      );
    expect(small, 'controles por debajo de 44 px').toEqual([]);
  });

  test('prefers-reduced-motion: la ventana y el lanzador no animan', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await asCustomer(page);
    await page.goto('/');
    const durations = (loc: Locator) => loc.evaluate((el) => [getComputedStyle(el).transitionDuration, getComputedStyle(el).animationDuration]);
    (await durations(launcher(page))).flatMap((d) => d.split(',')).forEach((d) => expect(parseFloat(d)).toBeLessThanOrEqual(MAX_MOTION_S));
    await openWidget(page);
    (await durations(windowOf(page))).flatMap((d) => d.split(',')).forEach((d) => expect(parseFloat(d)).toBeLessThanOrEqual(MAX_MOTION_S));
  });
});

test.describe('CA-ASSISTANT-39 · R11: el texto hostil se ve como texto', () => {
  test('una respuesta con <script> e <img onerror> se muestra literal y no se ejecuta', async ({ page }) => {
    await asCustomer(page, { reply: replyOk({ message: HOSTILE, cards: [card({ name: HOSTILE, reason: HOSTILE })], quick_replies: [HOSTILE] }) });
    const errors = collectConsoleErrors(page);
    await page.goto('/');
    await openWidget(page);
    await typeAndSend(page, 'hola');
    await expect(windowOf(page)).toContainText('onerror');
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__xss)).toBeUndefined();
    expect(await windowOf(page).locator('script, img[onerror]').count()).toBe(NONE);
    expect(errors.filter((e) => e.includes('__xss'))).toEqual([]);
  });
});

test.describe('CA-ASSISTANT-39 · móvil y escritorio', () => {
  test('a 360 px el lanzador cabe y la ventana abierta ocupa la pantalla sin desbordar', async ({ page }) => {
    await page.setViewportSize(SMALL);
    await asCustomer(page);
    await page.goto('/');
    await boxIn(launcher(page), SMALL);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    await openWidget(page);
    const box = (await windowOf(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(MIN_SHEET_WIDTH);
    await boxIn(windowOf(page), SMALL);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });

  test('a 1280 px la ventana abierta queda dentro de la pantalla', async ({ page }) => {
    await page.setViewportSize(WIDE);
    await asCustomer(page);
    await page.goto('/');
    await openWidget(page);
    await boxIn(windowOf(page), WIDE);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
  });
});

test.describe('CA-ASSISTANT-38 · el sitio no depende del widget', () => {
  test.describe('sin JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('el catálogo carga y se llega a una ficha con un clic; el widget no tapa el contenido', async ({ page }) => {
      const res = await page.goto('/relojes');
      expect(res?.status()).toBe(OK);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const link = page.locator('main a[href^="/relojes/"]').first();
      await expect(link).toBeVisible();
      const covered = await link.evaluate((el, half) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / half, r.y + r.height / half);
        return top !== null && !el.contains(top) && top.closest('valmont-assistant') !== null;
      }, HALF);
      expect(covered, 'el widget no cubre el primer reloj').toBe(false);
      await link.click();
      await expect(page).toHaveURL(PRODUCT_URL);
    });
  });

  test('con el script del widget roto, el catálogo y la ficha siguen funcionando', async ({ page }) => {
    await page.route(ASSISTANT_URL, (r) => (r.request().resourceType() === 'script' ? r.abort() : r.continue()));
    await page.goto('/relojes');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.locator('main a[href^="/relojes/"]').first().click();
    await expect(page).toHaveURL(PRODUCT_URL);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('con la ruta del asistente caída, abrir el widget deja un mensaje local con enlaces al catálogo y al contacto', async ({ page }) => {
    await page.route('**/bff/assistant/**', (r) => r.abort());
    await page.goto('/');
    await launcher(page).click();
    await expect(windowOf(page).getByRole('link', { name: CATALOG }).first()).toBeVisible();
    await expect(windowOf(page).getByRole('link', { name: CONTACT }).first()).toBeVisible();
    await windowOf(page).getByRole('link', { name: CATALOG }).first().click();
    await expect(page).toHaveURL(CATALOG_URL);
  });
});
