import { devices, expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { HOOK_TIMEOUT, loginAs, setupWorld, teardownWorld, type World } from './helpers/t208';
import { CLS_TARGET, CPU_THROTTLE, INP_TARGET_MS, LCP_TARGET_MS, SLOW_4G, commonInteractions, measure, median, type Network, type Sample } from './helpers/t208-perf';

// T-208 · rendimiento (RNF03; D-063 D-F3 = A) sobre el SERVIDOR DE PRODUCCIÓN (`npm run build`), nunca `astro dev`: LCP, CLS, INP (Event Timing) y peso de JS y CSS
// transferidos en portada, /relojes, ficha (VMT con foto generada y DEMO) y checkout, en escritorio (1280x800, sin limitación) y en móvil emulado (Pixel 7,
// CPU 4x por CDP; sin limitar la red y con la red móvil de Lighthouse de 1,6 Mbps y 150 ms). Cada medición es la MEDIANA de tres cargas con contexto nuevo (sin caché). Objetivos: LCP <= 2,5 s, CLS <= 0,1, INP <= 200 ms.
// La salida `T208-PERF | …` es la tabla que se reporta. Solo escritorio de Playwright (fija sus propios perfiles) y un solo worker.
const TEST_TIMEOUT = 300_000;
const RUNS = 3;
const DESKTOP_W = 1280;
const DESKTOP_H = 800;
const NO_THROTTLE = 1;
const MIN_INTERACTIONS = 1;

type Who = 'anon' | 'customer';
type Target = { name: string; who: Who; path: (w: World) => string; extra?: (page: Page) => Promise<void> };
type Profile = { name: string; throttle: number; options: Record<string, unknown>; network?: Network };

const typeInFirstField = async (page: Page): Promise<void> => {
  const field = page.locator('main input[name="recipient_name"]').first();
  if (await field.isVisible().catch(() => false)) await field.fill('Cliente de prueba');
  const radio = page.locator('main input[type="radio"]').last();
  if (await radio.count()) await radio.check({ force: true }).catch(() => undefined);
};
const openFilters = async (page: Page): Promise<void> => {
  const summary = page.locator('details:has(form) summary').first();
  if (await summary.isVisible().catch(() => false)) await summary.click();
};

const TARGETS: Target[] = [
  { name: 'portada', who: 'anon', path: () => '/' },
  { name: '/relojes', who: 'anon', path: () => '/relojes', extra: openFilters },
  { name: 'ficha VMT', who: 'anon', path: (w) => `/relojes/${w.vmt?.slug ?? w.demo.slug}` },
  { name: 'ficha DEMO', who: 'anon', path: (w) => `/relojes/${w.demo.slug}` },
  { name: 'checkout', who: 'customer', path: () => '/checkout', extra: typeInFirstField },
];
const PROFILES: Profile[] = [
  { name: 'escritorio', throttle: NO_THROTTLE, options: { viewport: { width: DESKTOP_W, height: DESKTOP_H } } },
  { name: 'móvil (CPU 4x)', throttle: CPU_THROTTLE, options: { ...devices['Pixel 7'] } },
  { name: 'móvil (CPU 4x, 1,6 Mbps/150 ms)', throttle: CPU_THROTTLE, options: { ...devices['Pixel 7'] }, network: SLOW_4G },
];

let w: World;

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'fija sus propios perfiles de dispositivo: se ejecuta una vez (escritorio)'));
test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  w = await setupWorld();
  // Calienta el servidor (primera petición de cada ruta) para no medir el arranque en frío de Node.
  await Promise.all(TARGETS.filter((t) => t.who === 'anon').map((t) => fetch(w.url(t.path(w))).then((r) => r.arrayBuffer())));
});
test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  await teardownWorld(w);
});

async function contextFor(browser: Browser, who: Who, profile: Profile): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: 'es-PE', ...profile.options });
  if (who === 'customer') await loginAs(context, w.customer, w.store.origin);
  return context;
}

const RUN_TIMEOUT_MS = 60_000;
const ATTEMPTS = 2;
const timeout = (ms: number): Promise<never> => new Promise((_, reject) => setTimeout(() => reject(new Error(`la medición superó ${ms} ms`)), ms));

/** Una carga medida en un contexto nuevo. Un renderizador colgado (visto una vez con CPU 4x) no debe llevarse los cinco minutos del test: se reintenta una vez. */
async function sampleOnce(browser: Browser, target: Target, profile: Profile, attempt = 1): Promise<Sample> {
  const context = await contextFor(browser, target.who, profile);
  try {
    return await Promise.race([measure(context, w.url(target.path(w)), (page) => commonInteractions(page, target.extra), profile.throttle, profile.network), timeout(RUN_TIMEOUT_MS)]);
  } catch (e) {
    if (attempt >= ATTEMPTS) throw e;
    console.log(`T208-PERF | reintento de ${target.name} · ${profile.name}: ${(e as Error).message}`);
    return sampleOnce(browser, target, profile, attempt + 1);
  } finally {
    await context.close().catch(() => undefined);
  }
}

const row = (t: Target, p: Profile, s: Sample, runs: Sample[]): string =>
  `T208-PERF | ${t.name} | ${p.name} | LCP ${s.lcp} ms (${runs.map((r) => r.lcp).join('/')}) [${s.lcpEl}] | CLS ${s.cls} | INP ${s.inp} ms (${s.interactions} int.) | TTFB ${s.ttfb} ms | JS ${s.jsKb} KB | CSS ${s.cssKb} KB | total ${s.totalKb} KB | ${s.requests} peticiones`;

test.describe('LCP, CLS, INP y peso (build de producción)', () => {
  PROFILES.forEach((profile) => {
    TARGETS.forEach((target) => {
      test(`${target.name} · ${profile.name}`, async ({ browser }) => {
        const runs = await Array.from({ length: RUNS }).reduce<Promise<Sample[]>>(async (acc) => {
          const done = await acc;
          return [...done, await sampleOnce(browser, target, profile)];
        }, Promise.resolve([]));
        const pick = (f: (s: Sample) => number): number => median(runs.map(f));
        const med: Sample = {
          lcp: pick((s) => s.lcp), lcpEl: runs[0].lcpEl, cls: pick((s) => s.cls), inp: pick((s) => s.inp), interactions: pick((s) => s.interactions), ttfb: pick((s) => s.ttfb),
          jsKb: pick((s) => s.jsKb), cssKb: pick((s) => s.cssKb), totalKb: pick((s) => s.totalKb), requests: pick((s) => s.requests), fallbackMs: pick((s) => s.fallbackMs),
        };
        console.log(row(target, profile, med, runs));
        test.info().annotations.push({ type: 'perf', description: row(target, profile, med, runs) });
        expect.soft(med.lcp, `LCP de ${target.name} (${profile.name}) <= ${LCP_TARGET_MS} ms`).toBeLessThanOrEqual(LCP_TARGET_MS);
        expect.soft(med.cls, `CLS de ${target.name} (${profile.name}) <= ${CLS_TARGET}`).toBeLessThanOrEqual(CLS_TARGET);
        expect.soft(med.inp, `INP de ${target.name} (${profile.name}) <= ${INP_TARGET_MS} ms`).toBeLessThanOrEqual(INP_TARGET_MS);
        expect(med.interactions, 'Event Timing debe registrar al menos una interacción').toBeGreaterThanOrEqual(MIN_INTERACTIONS);
      });
    });
  });
});
