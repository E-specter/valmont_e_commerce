import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { acceptNotice, createCustomer, dropCustomer, launcher, loginAs, openWidget, say, windowOf } from './helpers/assistant';
import { holdStock } from './helpers/stock-lock';
import { HOOK_TIMEOUT, setupWorld, teardownWorld, type World } from './helpers/t208';
import { axeProblems, keyboardProblems, overflowProblems, reducedMotionProblems, structureProblems, targetProblems } from './helpers/t208-a11y';

// T-208 · accesibilidad transversal (WCAG 2.2 AA, RNF07) sobre el MAPA COMPLETO del sitio y el SERVIDOR DE PRODUCCIÓN (`npm run build` previo), a 1280 y a 360 px.
// Por página y tamaño: axe (wcag2a/aa/21/22), un único h1 y main#contenido, desborde horizontal, objetivos >= 44 px, recorrido con Tab (primer foco = «Saltar al
// contenido», Enter lo lleva al contenido, orden = DOM, indicador visible, foco no tapado, sin trampa) y `prefers-reduced-motion`. Sesión real (Supabase local),
// backend propio con el modelo simulado y puertos libres: nada usa :4321 ni :8000. Solo escritorio (escribe datos y fija sus propios tamaños).
const TEST_TIMEOUT = 180_000;
const NOT_FOUND = 404;
const OK_BELOW = 400;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const SMALL_W = 360;
const SMALL_H = 740;
const DESKTOP = { width: DESKTOP_W, height: DESKTOP_H };
const SMALL = { width: SMALL_W, height: SMALL_H };
const TWICE = 2;
const NEWLINE = '\n';
// Objetivos: en táctil (360) el mínimo es el de la marca (44); en escritorio, el de WCAG 2.5.8 (24) y lo que no llega a 44 se informa sin fallar.
const WCAG_TARGET = 24;
const BRAND_TARGET = 44;
const SIZES = [
  { name: '1280', viewport: DESKTOP, minTarget: WCAG_TARGET, touch: false },
  { name: '360', viewport: SMALL, minTarget: BRAND_TARGET, touch: true },
];
const FORBIDDEN = 403;
const WIDGET = 'valmont-assistant';
const PAINT_TIMEOUT = 15_000;
const SETTLE_MS = 400;

type Who = 'anon' | 'customer' | 'admin';
type Entry = { name: string; who: Who; path: (w: World) => string; status?: number };

const PAGES: Entry[] = [
  { name: 'portada', who: 'anon', path: () => '/' },
  { name: 'catálogo /relojes', who: 'anon', path: () => '/relojes' },
  { name: 'catálogo filtrado', who: 'anon', path: () => '/relojes?sort=price_asc&q=a' },
  { name: 'ficha DEMO', who: 'anon', path: (w) => `/relojes/${w.demo.slug}` },
  { name: 'ficha VMT', who: 'anon', path: (w) => `/relojes/${w.vmt?.slug ?? w.demo.slug}` },
  { name: 'nosotros', who: 'anon', path: () => '/nosotros' },
  { name: 'privacidad', who: 'anon', path: () => '/privacidad' },
  { name: 'términos', who: 'anon', path: () => '/terminos' },
  { name: 'ingreso', who: 'anon', path: () => '/ingresar' },
  { name: 'registro', who: 'anon', path: () => '/registro' },
  { name: '404', who: 'anon', path: () => '/pagina-que-no-existe-t208', status: NOT_FOUND },
  { name: 'carrito', who: 'customer', path: () => '/carrito' },
  { name: 'checkout', who: 'customer', path: () => '/checkout' },
  { name: 'pago', who: 'customer', path: (w) => `/checkout/pago/${w.pendingOrderId}` },
  { name: 'confirmación', who: 'customer', path: (w) => `/checkout/confirmacion/${w.paidOrderId}` },
  { name: 'cuenta', who: 'customer', path: () => '/cuenta' },
  { name: 'mis pedidos', who: 'customer', path: () => '/cuenta/pedidos' },
  { name: 'detalle de pedido', who: 'customer', path: (w) => `/cuenta/pedidos/${w.paidOrderId}` },
  { name: 'lista de deseos', who: 'customer', path: () => '/cuenta/lista-de-deseos' },
  { name: 'admin panel', who: 'admin', path: () => '/admin' },
  { name: 'admin pedidos', who: 'admin', path: () => '/admin/pedidos' },
  { name: 'admin detalle de pedido', who: 'admin', path: (w) => `/admin/pedidos/${w.paidOrderId}` },
  { name: 'admin productos', who: 'admin', path: () => '/admin/productos' },
  { name: 'admin producto nuevo', who: 'admin', path: () => '/admin/productos/nuevo' },
  { name: 'admin producto (edición)', who: 'admin', path: (w) => `/admin/productos/${w.adminProductId}` },
  { name: 'admin inventario', who: 'admin', path: () => '/admin/inventario' },
  { name: 'admin inventario (detalle)', who: 'admin', path: (w) => `/admin/inventario/${w.adminProductId}` },
  { name: 'admin promociones', who: 'admin', path: () => '/admin/promociones' },
  { name: 'admin promoción nueva', who: 'admin', path: () => '/admin/promociones/nueva' },
  { name: 'admin promoción (edición)', who: 'admin', path: (w) => `/admin/promociones/${w.promotionId}` },
  { name: 'admin promociones filtradas', who: 'admin', path: () => '/admin/promociones?status=expired&scope=category' },
  { name: 'admin reportes', who: 'admin', path: () => '/admin/reportes' },
  { name: 'admin asistente', who: 'admin', path: () => '/admin/asistente' },
  { name: 'admin sin permiso', who: 'customer', path: () => '/admin/sin-permiso', status: FORBIDDEN },
];

// Acepta cualquier texto con al menos un carácter visible: "Hola" casa; "   " no.
// https://regex101.com/?regex=%5CS&flags=&testString=Hola
const NON_BLANK = /\S/;

let w: World;

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'recorre ambos tamaños por su cuenta: se ejecuta una vez (escritorio)'));
// T-207: crea y paga pedidos con un reloj de la semilla: se turna con las demás suites de compra (e2e/helpers/stock-lock.ts).
holdStock.before(test, HOOK_TIMEOUT);
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  w = await setupWorld();
});
test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  await teardownWorld(w);
});
holdStock.after(test);

async function contextFor(browser: Browser, who: Who, viewport: { width: number; height: number }, reducedMotion: 'reduce' | 'no-preference' = 'no-preference'): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: 'es-PE', viewport, hasTouch: viewport.width < DESKTOP.width, reducedMotion });
  if (who !== 'anon') await loginAs(context, who === 'admin' ? w.admin : w.customer, w.store.origin);
  return context;
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: PAINT_TIMEOUT }).catch(() => undefined);
  await page.waitForTimeout(SETTLE_MS);
}

const report = (label: string, problems: string[]): void => console.log(`T208-A11Y | ${label} | ${problems.length === 0 ? 'PASA' : `FALLA: ${problems.join(' ;; ')}`}`);

test.describe('mapa del sitio: axe, estructura, desborde, objetivos, teclado y movimiento reducido', () => {
  PAGES.forEach((entry) => {
    test(entry.name, async ({ browser }) => {
      const audit = async (size: (typeof SIZES)[number]): Promise<string[]> => {
        const context = await contextFor(browser, entry.who, size.viewport);
        const page = await context.newPage();
        const res = await page.goto(w.url(entry.path(w)));
        await settle(page);
        const status = res?.status() ?? 0;
        const okStatus = entry.status ? status === entry.status : status < OK_BELOW;
        const problems = [
          ...(okStatus ? [] : [`estado ${status} (se espera ${entry.status ?? `< ${OK_BELOW}`})`]),
          ...(await structureProblems(page)),
          ...(await axeProblems(page)),
          ...(await overflowProblems(page)),
          ...(await targetProblems(page, size.minTarget)),
          ...(await keyboardProblems(page)),
        ];
        const below44 = size.touch ? [] : await targetProblems(page, BRAND_TARGET);
        if (below44.length > 0) console.log(`T208-A11Y-INFO | ${entry.name} @${size.name} | objetivos < 44 px (solo informativo en escritorio): ${below44.join(' ;; ')}`);
        await context.close();
        report(`${entry.name} @${size.name}`, problems);
        return problems.map((p) => `[${size.name}] ${p}`);
      };
      // Secuencial: cada tamaño abre y cierra su propio contexto.
      const all = await SIZES.reduce<Promise<string[]>>(async (acc, size) => [...(await acc), ...(await audit(size))], Promise.resolve([]));
      expect(all, `${entry.name}:\n${all.join(NEWLINE)}`).toEqual([]);
    });
  });
});

test.describe('prefers-reduced-motion', () => {
  const SAMPLE: Entry[] = PAGES.filter((e) => ['portada', 'catálogo /relojes', 'ficha DEMO', 'carrito', 'checkout', 'cuenta', 'admin panel', 'admin reportes', 'admin asistente'].includes(e.name));
  SAMPLE.forEach((entry) => {
    test(`${entry.name}: sin animaciones ni transiciones de más de 1 ms`, async ({ browser }) => {
      const context = await contextFor(browser, entry.who, DESKTOP, 'reduce');
      const page = await context.newPage();
      await page.goto(w.url(entry.path(w)));
      await settle(page);
      const problems = await reducedMotionProblems(page);
      await context.close();
      report(`${entry.name} reduced-motion`, problems);
      expect(problems).toEqual([]);
    });
  });
});

test.describe('widget del asistente abierto', () => {
  SIZES.forEach((size) => {
    test(`cliente con sesión, a ${size.name} px: aviso, conversación y teclado`, async ({ browser }) => {
      // Cliente nuevo por tamaño: el aviso se acepta una sola vez por cuenta y aquí se audita también el estado «sin aceptar».
      const fresh = await createCustomer(w.env, w.be.apiBase, `w${size.name}`);
      const context = await contextFor(browser, 'anon', size.viewport);
      await loginAs(context, fresh, w.store.origin);
      const page = await context.newPage();
      await openWidget(page, w.url('/'));
      const notice = [...(await axeProblems(page)), ...(await overflowProblems(page)), ...(await targetProblems(page, size.minTarget, WIDGET))];
      report(`widget aviso @${size.name}`, notice);
      await acceptNotice(page);
      await say(page, 'Hola, ¿qué relojes tienen?');
      await expect(windowOf(page).getByRole('log')).toContainText(NON_BLANK, { timeout: PAINT_TIMEOUT });
      await page.waitForTimeout(SETTLE_MS * TWICE);
      const chat = [...(await axeProblems(page)), ...(await overflowProblems(page)), ...(await targetProblems(page, size.minTarget, WIDGET))];
      report(`widget conversación @${size.name}`, chat);
      await page.keyboard.press('Escape');
      await expect(windowOf(page)).toBeHidden();
      await expect(launcher(page)).toBeFocused();
      await context.close();
      await dropCustomer(w.env, fresh);
      expect([...notice.map((p) => `[aviso] ${p}`), ...chat.map((p) => `[chat] ${p}`)]).toEqual([]);
    });

    test(`visitante sin sesión, a ${size.name} px`, async ({ browser }) => {
      const context = await contextFor(browser, 'anon', size.viewport);
      const page = await context.newPage();
      await openWidget(page, w.url('/relojes'));
      const problems = [...(await axeProblems(page)), ...(await overflowProblems(page)), ...(await targetProblems(page, size.minTarget, WIDGET))];
      report(`widget visitante @${size.name}`, problems);
      await context.close();
      expect(problems).toEqual([]);
    });
  });
});
