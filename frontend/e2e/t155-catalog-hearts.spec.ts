import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { API, QA_PHRASE, browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { expectNoA11yViolations } from './helpers/axe';
import { api as userApi } from './helpers/orders-live';
import { collectConsoleErrors } from './helpers/page';

// T-155 · corazón de deseos en las tarjetas de /relojes con cliente real (D-050): dos clientes `qa-t142-t155-*` que la suite crea y borra
// (con sus listas). Los relojes son los de la semilla (`DEMO-*`): solo se LEEN; lo único que se escribe es la lista de los clientes de la suite.
// Requiere `npm run db:start`, el backend en :8000 y Docker. Solo escritorio (escribe datos); el ancho se cambia dentro de cada prueba.
// La semilla (12 relojes) cabe en una sola página (24): la página 2 se prueba en las pruebas de página con `fetch` simulado.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const OK = 200;
const BAD_REQUEST = 400;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const NO_STORE = 'private, no-store';
const W_DESKTOP = 1280;
const W_PHONE = 375;
const W_SMALL = 360;
const H_DESKTOP = 800;
const H_PHONE = 812;
const TOUCH = 44;
const HALF_TOUCH = 21; // medio objetivo táctil menos 1 px de margen
const TOLERANCE = 1;
const DRAWN = 32; // px del dibujo del corazón
const ZONE_REACH = 22; // medio objetivo táctil (44 px) más 1 px de holgura
const REDIRECT_STATUSES = [301, 302, 303, 307];
const PAGE_SIZE = 48;
const SHOTS = 'test-results/t155';
const FILTER = 'category=demo-vestir&sort=price_asc';
const FILTER_PATH = `/relojes?${FILTER}`;

// Cabecera pública: "public, max-age=30" casa; "private, no-store" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Epublic&flags=
const PUBLIC_CC = /^public/;
// Directivas que permitirían una caché compartida: "public" y "s-maxage=1" casan; "private, no-store" no.
// Probar: https://regex101.com/?flavor=javascript&regex=public%7Cs-maxage&flags=
const SHARED_CC = /public|s-maxage/;
// Un valor de `Vary` con Cookie: "Accept-Encoding, Cookie" casa; "Accept-Encoding" no.
// Probar: https://regex101.com/?flavor=javascript&regex=cookie&flags=i
const COOKIE_TOKEN = /cookie/i;
// Llamada del navegador a la API de compra: ".../cart", ".../wishlist/items" y ".../wishlist?x=1" casan; "/carrito" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5C%2F(cart%7Cwishlist)(%5C%2F%7C%24%7C%5C%3F)&flags=
const PURCHASE_API = /\/(cart|wishlist)(\/|$|\?)/;
// Atributo aria-pressed en una etiqueta (no el selector del CSS): '<button aria-pressed="true">' casa; ".iconbtn[aria-pressed='true']" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%3C%5B%5E%3E%5D*%5B%20%5Daria-pressed%3D%22&flags=
const PRESSED_ATTR = /<[^>]*[ ]aria-pressed="/;

type Listed = { id: string; slug: string; name: string; availability: { status: string } };
type Wish = { items: { product_id: string }[]; item_count: number };

let env: LiveEnv;
let owner: QaUser;
let other: QaUser;
let inCategory: Listed[] = []; // relojes de FILTER, en el orden del catálogo
let target: Listed; // reloj con stock del filtro
let outOfStock: Listed | undefined;

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

// --- ayudantes -----------------------------------------------------------------------------------------------------
const wishOf = async (user: QaUser): Promise<Wish> => (await userApi<Wish>(user, 'GET', '/wishlist')).body;
const wishIds = async (user: QaUser): Promise<string[]> => (await wishOf(user)).items.map((i) => i.product_id);
async function emptyList(user: QaUser | undefined): Promise<void> {
  if (!user) return;
  await Promise.all((await wishOf(user)).items.map((i) => userApi(user, 'DELETE', `/wishlist/items/${i.product_id}`)));
}
async function signedAs(page: Page, user: QaUser): Promise<void> {
  await page.context().clearCookies();
  await page.context().addCookies(browserCookies(user.cookies));
}
async function open(page: Page, path: string): Promise<void> {
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBe(OK);
}
const labelOf = (w: Listed): string => `Guardar ${w.name} en la lista de deseos`;
const heartBtn = (page: Page, w: Listed): Locator => page.getByRole('button', { name: labelOf(w), exact: true });
const heartLink = (page: Page, w: Listed): Locator => page.getByRole('link', { name: labelOf(w), exact: true });
const cardOf = (page: Page, w: Listed): Locator => page.locator(`li[id="reloj-${w.slug}"]`);
const here = (page: Page): string => new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash;
const headerAccess = (page: Page, href: string): Locator => page.locator('header.site-header').first().locator(`a[href="${href}"]`);
const wishBadge = (page: Page): Locator =>
  headerAccess(page, '/cuenta/lista-de-deseos').locator('xpath=ancestor::span[contains(@class,"site-header__access")]').locator('.badge');
const sized = (page: Page, width: number, height: number): Promise<void> => page.setViewportSize({ width, height });
const noOverflow = async (page: Page): Promise<void> => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, 'desplazamiento horizontal').toBeLessThanOrEqual(TOLERANCE);
};
/** Ejecuta una función asíncrona por elemento, de uno en uno (comparten datos reales y el mismo navegador). */
const serially = <T>(items: readonly T[], fn: (item: T) => Promise<void>): Promise<void> =>
  items.reduce<Promise<void>>(async (prev, item) => {
    await prev;
    await fn(item);
  }, Promise.resolve());
const varyCookieCount = (vary: string | undefined): number => (vary ?? '').split(',').filter((v) => COOKIE_TOKEN.test(v)).length;

/** Contexto del navegador sin JavaScript con la sesión del cliente (los formularios deben bastar). */
async function noScriptPage(browser: Browser, user: QaUser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE, viewport: { width: W_DESKTOP, height: H_DESKTOP } });
  await context.addCookies(browserCookies(user.cookies));
  return { page: await context.newPage(), close: () => context.close() };
}

// --- datos de la suite ---------------------------------------------------------------------------------------------
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  owner = await createQaUser(env, 't155-a', 'customer');
  other = await createQaUser(env, 't155-b', 'customer');
  const res = await fetch(`${API}/api/v1/catalog/products?${FILTER}&page_size=${PAGE_SIZE}`);
  inCategory = ((await res.json()) as { items: Listed[] }).items;
  const stocked = inCategory.find((i) => i.availability.status === 'in_stock');
  if (!stocked || inCategory.length < TWO) throw new Error('Se necesita una categoría demo con 2 relojes y uno con stock');
  target = stocked;
  const all = ((await (await fetch(`${API}/api/v1/catalog/products?page_size=${PAGE_SIZE}`)).json()) as { items: Listed[] }).items;
  outOfStock = all.find((i) => i.availability.status === 'out_of_stock');
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  await emptyList(owner);
  await emptyList(other);
  await deleteQaUser(env, owner);
  await deleteQaUser(env, other);
});

test.beforeEach(async ({}, info) => {
  if (info.project.name !== 'desktop' || !owner) return;
  await emptyList(owner);
});

// --- caché y privacidad ----------------------------------------------------------------------------------------------
test.describe('Cache-Control, Vary y datos por usuario', () => {
  test('sin sesión: el catálogo conserva `public…` con Vary: Cookie una vez; el corazón es un enlace a ingresar con la consulta; sin datos de nadie', async ({ request }) => {
    const res = await request.get(`${BASE}${FILTER_PATH}`, { maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(OK);
    expect(res.headers()['cache-control']).toBe('public, max-age=30, stale-while-revalidate=60');
    expect(res.headers()['cache-control']).toMatch(PUBLIC_CC);
    expect(varyCookieCount(res.headers().vary)).toBe(ONE);
    expect(res.headers()['set-cookie']).toBeUndefined();
    const html = await res.text();
    expect(html).not.toMatch(PRESSED_ATTR);
    expect(html).not.toContain('wishlist-add');
    expect(html).not.toContain('wishlist-remove');
    expect(html).not.toContain(owner.email);
    expect(html).not.toContain(owner.id);
    expect(html).toContain(`/ingresar?next=${encodeURIComponent(FILTER_PATH)}`);
  });

  test('con sesión: `private, no-store`, nunca una directiva compartida; los corazones son formularios', async ({ request }) => {
    const res = await request.get(`${BASE}${FILTER_PATH}`, { headers: { cookie: owner.cookie }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(OK);
    expect(res.headers()['cache-control']).toBe(NO_STORE);
    expect(res.headers()['cache-control']).not.toMatch(SHARED_CC);
    const html = await res.text();
    expect(html).toMatch(PRESSED_ATTR);
    expect(html).toContain('wishlist-add');
    expect(html).not.toContain(owner.id); // el identificador del usuario no se escribe en el HTML
  });

  test('una cookie de sesión manipulada se trata como anónima (enlaces a ingresar, caché pública)', async ({ request }) => {
    const res = await request.get(`${BASE}${FILTER_PATH}`, { headers: { cookie: 'sb-127-auth-token=base64-AAAA' }, maxRedirects: 0, failOnStatusCode: false });
    expect(res.status()).toBe(OK);
    expect(res.headers()['cache-control']).toMatch(PUBLIC_CC);
    const html = await res.text();
    expect(html).not.toMatch(PRESSED_ATTR);
    expect(html).toContain('/ingresar?next=');
  });
});

// --- guardar y quitar desde la tarjeta -------------------------------------------------------------------------------------
test.describe('Guardar y quitar desde la tarjeta', () => {
  test('guardar con un filtro activo vuelve al MISMO catálogo con el ancla, con el corazón marcado; la lista y el contador lo reflejan', async ({ page }) => {
    await signedAs(page, owner);
    const errors = collectConsoleErrors(page);
    const apiCalls: string[] = [];
    page.on('request', (r) => PURCHASE_API.test(new URL(r.url()).pathname) && new URL(r.url()).origin !== BASE && apiCalls.push(r.url()));
    await open(page, FILTER_PATH);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'false');
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
    expect(here(page)).toBe(`${FILTER_PATH}#reloj-${target.slug}`);
    expect(new URL(page.url()).searchParams.get('deseos')).toBeNull();
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'true');
    // El resto de las tarjetas siguen sin marcar.
    await expect(page.locator('li[id^="reloj-"] button[aria-pressed="true"]')).toHaveCount(ONE);
    expect(await wishIds(owner)).toEqual([target.id]);
    await expect(wishBadge(page)).toHaveText('1');
    await expect(cardOf(page, target)).toBeInViewport();
    expect(apiCalls, 'el navegador no habla con la API de compra').toEqual([]);
    expect(errors).toEqual([]);
    // Aparece en la lista de deseos.
    await open(page, '/cuenta/lista-de-deseos');
    await expect(page.getByRole('main')).toContainText(target.name);
  });

  test('quitar desde la tarjeta: vuelve al mismo catálogo, corazón sin marcar, lista vacía y sin contador', async ({ page }) => {
    await userApi(owner, 'POST', '/wishlist/items', { body: { product_id: target.id } });
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'true');
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'false');
    expect(await wishIds(owner)).toEqual([]);
    await expect(wishBadge(page)).toHaveCount(NONE);
  });

  test('el corazón refleja la lista del servidor al cargar (lo guardado fuera de la tarjeta sale marcado)', async ({ page }) => {
    const [first, second] = inCategory;
    await userApi(owner, 'POST', '/wishlist/items', { body: { product_id: second.id } });
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    await expect(heartBtn(page, second)).toHaveAttribute('aria-pressed', 'true');
    await expect(heartBtn(page, first)).toHaveAttribute('aria-pressed', 'false');
  });

  test('sin JavaScript también: guardar y quitar con los formularios', async ({ browser }) => {
    const { page, close } = await noScriptPage(browser, owner);
    try {
      await open(page, FILTER_PATH);
      await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
      await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'true');
      expect(await wishIds(owner)).toEqual([target.id]);
      await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
      await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'false');
      expect(await wishIds(owner)).toEqual([]);
    } finally {
      await close();
    }
  });

  test('un reloj agotado también se puede guardar desde su tarjeta', async ({ page }) => {
    test.skip(!outOfStock, 'la semilla no tiene un reloj agotado');
    const w = outOfStock as Listed;
    await signedAs(page, owner);
    await open(page, '/relojes');
    await Promise.all([page.waitForURL(`${BASE}/relojes#reloj-${w.slug}`), heartBtn(page, w).click()]);
    await expect(heartBtn(page, w)).toHaveAttribute('aria-pressed', 'true');
    expect(await wishIds(owner)).toEqual([w.id]);
  });

  test('una consulta hostil no sale del sitio ni se arrastra al volver (solo los filtros válidos)', async ({ page }) => {
    await signedAs(page, owner);
    await open(page, `${FILTER_PATH}&utm_source=zz&redirect=${encodeURIComponent('//evil.example')}&volver=${encodeURIComponent('https://evil.example')}`);
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
    expect(new URL(page.url()).origin).toBe(BASE);
    expect([...new URL(page.url()).searchParams.keys()].sort()).toEqual(['category', 'sort']);
  });

  test('teclado: Tab llega al corazón con anillo de foco visible y Espacio / Enter lo activan', async ({ page }) => {
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    const button = heartBtn(page, target);
    await button.focus();
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth), 'anillo de foco').not.toContain('none');
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), page.keyboard.press('Space')]);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'true');
    await heartBtn(page, target).focus();
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`, { waitUntil: 'load' }), page.keyboard.press('Enter')]);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'false');
    expect(await wishIds(owner)).toEqual([]);
  });

  test('orden de tabulación: enlace del reloj y corazón de una tarjeta son paradas consecutivas, antes de las de la siguiente', async ({ page }) => {
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    const [first, second] = inCategory;
    await heartBtn(page, first).focus(); // punto de partida: la primera tarjeta
    const stops: string[] = [];
    await serially(Array.from({ length: TWO + TWO }), async () => {
      stops.push(await page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim()));
      await page.keyboard.press('Tab');
    });
    // Cada tarjeta aporta exactamente dos paradas (corazón y enlace) y la segunda tarjeta no se mezcla con la primera.
    const mine = new Set([labelOf(first), first.name]);
    const next = new Set([labelOf(second), second.name]);
    expect(stops.slice(NONE, TWO).every((s) => mine.has(s)), `paradas ${stops.join(' | ')}`).toBe(true);
    expect(stops.slice(TWO).every((s) => next.has(s)), `paradas ${stops.join(' | ')}`).toBe(true);
    test.info().annotations.push({ type: 'orden observado', description: stops.join(' → ') });
  });
});

// --- sin sesión ---------------------------------------------------------------------------------------------------------
test.describe('Sin sesión', () => {
  test('el corazón lleva a ingresar con el catálogo y, tras ingresar, se vuelve al mismo catálogo', async ({ page }) => {
    await page.context().clearCookies();
    await open(page, FILTER_PATH);
    await expect(heartBtn(page, target)).toHaveCount(NONE);
    await heartLink(page, target).click();
    await expect(page).toHaveURL(`${BASE}/ingresar?next=${encodeURIComponent(FILTER_PATH)}`);
    await page.locator('input[autocomplete="email"]').fill(owner.email);
    await page.locator('input[autocomplete="current-password"]').fill(QA_PHRASE);
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}`), page.getByRole('button', { name: 'Ingresar', exact: true }).click()]);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'false');
  });

  test('el enlace de ingresar no está dentro del enlace del reloj y no abre la ficha', async ({ page }) => {
    await page.context().clearCookies();
    await open(page, FILTER_PATH);
    const link = heartLink(page, target);
    expect(await link.evaluate((el) => el.closest('li')?.querySelectorAll('a').length)).toBe(TWO);
    expect(await link.evaluate((el) => el.parentElement?.closest('a') ?? null)).toBeNull();
    await link.click();
    expect(new URL(page.url()).pathname).toBe('/ingresar');
  });
});

// --- estructura, apilado y tamaño -----------------------------------------------------------------------------------------------
test.describe('Tarjeta: apilado, objetivo táctil y estructura', () => {
  test('pulsar el corazón NO abre la ficha, pero un clic en el resto de la tarjeta sí', async ({ page }) => {
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    await cardOf(page, target).scrollIntoViewIfNeeded();
    const box = (await heartBtn(page, target).boundingBox()) as { x: number; y: number; width: number; height: number };
    const [cx, cy] = [box.x + box.width / TWO, box.y + box.height / TWO];
    // Lo que hay en el centro y en los bordes del objetivo táctil de 44 px es el corazón (el enlace extendido queda debajo).
    const probes = [[NONE, NONE], [HALF_TOUCH, NONE], [-HALF_TOUCH, NONE], [NONE, HALF_TOUCH], [NONE, -HALF_TOUCH]];
    await serially(probes, async ([dx, dy]) => {
      const isHeart = await page.evaluate(([x, y, label]) => document.elementFromPoint(x as number, y as number)?.closest('button')?.getAttribute('aria-label') === label, [cx + dx, cy + dy, labelOf(target)]);
      expect(isHeart, `punto (${dx}, ${dy}) del objetivo táctil`).toBe(true);
    });
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
    expect(new URL(page.url()).pathname).toBe('/relojes');
    // Un clic en el centro de la tarjeta (lejos de la esquina del corazón) abre la ficha.
    const card = (await cardOf(page, target).boundingBox()) as { x: number; y: number; width: number; height: number };
    await page.mouse.click(card.x + card.width / TWO, card.y + card.height / TWO);
    await page.waitForURL(`${BASE}/relojes/${target.slug}`);
  });

  test('el objetivo táctil mide al menos 44 px (32 de dibujo + zona ampliada) y no tapa el nombre ni el precio', async ({ page }) => {
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    const button = heartBtn(page, target);
    const sizes = await button.evaluate((el) => {
      const after = getComputedStyle(el, '::after');
      return { w: parseFloat(after.width), h: parseFloat(after.height), box: el.getBoundingClientRect().width };
    });
    expect(sizes.box).toBeCloseTo(DRAWN, NONE);
    expect(sizes.w).toBeGreaterThanOrEqual(TOUCH);
    expect(sizes.h).toBeGreaterThanOrEqual(TOUCH);
    const overlaps = await button.evaluate((el, reach) => {
      const card = el.closest('li') as HTMLElement;
      const a = el.getBoundingClientRect();
      const zone = { left: a.left + a.width / 2 - reach, right: a.right - a.width / 2 + reach, top: a.top + a.height / 2 - reach, bottom: a.bottom - a.height / 2 + reach };
      const hit = (n: Element | null): boolean => {
        if (!n) return false;
        const r = n.getBoundingClientRect();
        return r.left < zone.right && r.right > zone.left && r.top < zone.bottom && r.bottom > zone.top;
      };
      return { name: hit(card.querySelector('.name a')), price: hit(card.querySelector('.foot')) };
    }, ZONE_REACH);
    expect(overlaps).toEqual({ name: false, price: false });
  });

  test('la tarjeta sigue teniendo un solo enlace al reloj y el corazón no está dentro de ningún <a>', async ({ page }) => {
    await signedAs(page, owner);
    await open(page, FILTER_PATH);
    await serially(inCategory, async (w) => {
      await expect(cardOf(page, w).locator(`a[href="/relojes/${w.slug}"]`)).toHaveCount(ONE);
      await expect(cardOf(page, w).locator('a')).toHaveCount(ONE);
      await expect(cardOf(page, w).locator('a form, a button, form form')).toHaveCount(NONE);
      await expect(cardOf(page, w).locator('.media form button')).toHaveCount(ONE);
    });
    expect(await cardOf(page, target).evaluate((el) => el.id)).toBe(`reloj-${target.slug}`);
  });
});

// --- accesibilidad y responsive ----------------------------------------------------------------------------------------------------
test.describe('Accesibilidad y diseño adaptable', () => {
  ([['1280', W_DESKTOP, H_DESKTOP], ['375', W_PHONE, H_PHONE]] as const).forEach(([name, width, height]) => {
    test(`axe (WCAG 2.2 AA) a ${name} px con sesión y sin sesión, con un reloj guardado`, async ({ page }) => {
      await userApi(owner, 'POST', '/wishlist/items', { body: { product_id: target.id } });
      await sized(page, width, height);
      await signedAs(page, owner);
      await open(page, FILTER_PATH);
      await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'true');
      await expectNoA11yViolations(page);
      await noOverflow(page);
      await page.context().clearCookies();
      await open(page, FILTER_PATH);
      await expect(heartLink(page, target)).toBeVisible();
      await expectNoA11yViolations(page);
      await noOverflow(page);
    });
  });

  test('a 360 px no hay desplazamiento horizontal con y sin sesión, y el corazón no se sale de su tarjeta ni oculta nombre ni precio', async ({ page }) => {
    await sized(page, W_SMALL, H_PHONE);
    await signedAs(page, owner);
    await serially([owner, undefined], async (user) => {
      if (user) await signedAs(page, user);
      else await page.context().clearCookies();
      await open(page, '/relojes');
      await noOverflow(page);
      const geometry = await page.locator('li[id^="reloj-"]').evaluateAll((lis) =>
        lis.map((li) => {
          const heart = li.querySelector('.media button, .media a') as HTMLElement;
          const card = li.querySelector('article') as HTMLElement;
          const h = heart.getBoundingClientRect();
          const c = card.getBoundingClientRect();
          const name = (li.querySelector('.name a') as HTMLElement).getBoundingClientRect();
          return { inside: h.left >= c.left && h.right <= c.right && h.top >= c.top, noNameOverlap: h.bottom <= name.top || h.top >= name.bottom };
        }),
      );
      expect(geometry.length).toBeGreaterThan(NONE);
      geometry.forEach((g) => expect(g).toEqual({ inside: true, noNameOverlap: true }));
    });
  });

  test('capturas a 360 y 1280 (con un reloj guardado) para la revisión visual frente a Figma 51:395', async ({ page }) => {
    await userApi(owner, 'POST', '/wishlist/items', { body: { product_id: target.id } });
    await signedAs(page, owner);
    await serially([[W_SMALL, H_PHONE], [W_DESKTOP, H_DESKTOP]], async ([width, height]) => {
      await sized(page, width, height);
      await open(page, FILTER_PATH);
      await cardOf(page, target).scrollIntoViewIfNeeded();
      await cardOf(page, target).screenshot({ path: `${SHOTS}/card-${width}.png` });
      await page.locator('ul[aria-label="Relojes"]').screenshot({ path: `${SHOTS}/grid-${width}.png` });
    });
  });
});

// --- aislamiento ------------------------------------------------------------------------------------------------------------------------
test.describe('Aislamiento entre clientes', () => {
  test('lo que guarda un cliente no se ve para otro; cada uno actúa sobre su propia lista', async ({ page }) => {
    await userApi(owner, 'POST', '/wishlist/items', { body: { product_id: target.id } });
    await signedAs(page, other);
    await open(page, FILTER_PATH);
    await expect(heartBtn(page, target)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('li[id^="reloj-"] button[aria-pressed="true"]')).toHaveCount(NONE);
    await Promise.all([page.waitForURL(`${BASE}${FILTER_PATH}#reloj-${target.slug}`), heartBtn(page, target).click()]);
    expect(await wishIds(other)).toEqual([target.id]);
    expect(await wishIds(owner)).toEqual([target.id]);
    await emptyList(other);
    expect(await wishIds(owner), 'quitar la del otro no toca la mía').toEqual([target.id]);
  });

  test('un product_id ajeno al slug del formulario se rechaza (400) y no cambia ninguna lista', async ({ request }) => {
    const [first, second] = inCategory;
    const res = await request.post(`${BASE}/relojes/${first.slug}`, {
      headers: { cookie: owner.cookie, origin: BASE },
      form: { _action: 'wishlist-add', product_id: second.id, volver: FILTER_PATH },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    expect(res.status()).toBe(BAD_REQUEST);
    expect(await wishIds(owner)).toEqual([]);
  });

  test('un POST con Origin ajeno desde una tarjeta no cambia la lista', async ({ request }) => {
    const res = await request.post(`${BASE}/relojes/${target.slug}`, {
      headers: { cookie: owner.cookie, origin: 'https://evil.example' },
      form: { _action: 'wishlist-add', product_id: target.id, volver: FILTER_PATH },
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    expect(REDIRECT_STATUSES).not.toContain(res.status());
    expect(res.status()).toBeGreaterThanOrEqual(BAD_REQUEST);
    expect(await wishIds(owner)).toEqual([]);
  });
});
