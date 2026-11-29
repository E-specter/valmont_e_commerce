// T-208 · medición de rendimiento con la API de rendimiento del navegador (D-063, D-F3 = A; sin dependencias nuevas).
// LCP y CLS (ventanas de sesión de 5 s con huecos de 1 s, como en `web-vitals`) salen de PerformanceObserver; INP, de Event Timing (interacciones reales con
// teclado y puntero; con menos de 50 interacciones es la peor). El peso es el transferido (Resource Timing) de JS y CSS. En móvil se aplica CPU 4x por CDP.
import type { BrowserContext, Page } from '@playwright/test';

export const LCP_TARGET_MS = 2500;
export const CLS_TARGET = 0.1;
export const INP_TARGET_MS = 200;
export const CPU_THROTTLE = 4;
const SETTLE_MS = 1500;
const KEY_PRESSES = 3;
const MS_PER_KB = 1024;
const ROUND = 10;
const ROUND_CLS = 1000;
const PAIR = 2;

/** Se inyecta antes de que cargue la página: acumula LCP, CLS y los eventos de interacción en `window.__perf`. */
export const OBSERVERS = `(() => {
  const perf = { lcp: 0, lcpEl: '', cls: 0, events: [] };
  window.__perf = perf;
  const GAP = 1000, SPAN = 5000;
  let cur = 0, first = 0, last = 0;
  const watch = (type, fn, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch (e) {} };
  watch('largest-contentful-paint', (e) => { perf.lcp = e.startTime; perf.lcpEl = (e.element && (e.element.tagName + (e.url ? ' ' + e.url.split('/').pop().slice(0, 40) : ''))) || ''; });
  watch('layout-shift', (e) => {
    if (e.hadRecentInput) return;
    if (cur && e.startTime - last < GAP && e.startTime - first < SPAN) cur += e.value; else { cur = e.value; first = e.startTime; }
    last = e.startTime;
    perf.cls = Math.max(perf.cls, cur);
  });
  watch('event', (e) => { if (e.interactionId > 0) perf.events.push({ id: e.interactionId, name: e.name, duration: e.duration }); }, { durationThreshold: 16 });
})();`;

export type Sample = { lcp: number; lcpEl: string; cls: number; inp: number; interactions: number; ttfb: number; jsKb: number; cssKb: number; totalKb: number; requests: number; fallbackMs: number };

type Resource = { name: string; transfer: number; type: string };

/** Abre la página con los observadores, espera a que asiente, lee LCP/CLS/peso y entonces interactúa para medir INP. */
export type Network = { latency: number; down: number; up: number };
/** Perfil de red móvil por defecto de Lighthouse: 1,6 Mbps de bajada, 750 kbps de subida y 150 ms de latencia (bytes por segundo en CDP). */
const KBIT = 1024;
const BITS = 8;
const LIGHTHOUSE_DOWN_KBIT = 1638; // 1,6 Mbps
const LIGHTHOUSE_UP_KBIT = 750;
const LIGHTHOUSE_RTT_MS = 150;
export const SLOW_4G: Network = { latency: LIGHTHOUSE_RTT_MS, down: (LIGHTHOUSE_DOWN_KBIT * KBIT) / BITS, up: (LIGHTHOUSE_UP_KBIT * KBIT) / BITS };

export async function measure(context: BrowserContext, url: string, interact: (page: Page) => Promise<void>, throttle: number, network?: Network): Promise<Sample> {
  const page = await context.newPage();
  await page.addInitScript(OBSERVERS);
  const cdp = await context.newCDPSession(page);
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  if (network) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: network.latency, downloadThroughput: network.down, uploadThroughput: network.up });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(SETTLE_MS);
  const loaded = await page.evaluate(
    ({ kb }) => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const res: Resource[] = performance.getEntriesByType('resource').map((r) => {
        const e = r as PerformanceResourceTiming;
        return { name: e.name.split('?')[0], transfer: e.transferSize || e.encodedBodySize, type: e.initiatorType };
      });
      const sum = (f: (r: Resource) => boolean): number => res.filter(f).reduce((a, r) => a + r.transfer, nav.transferSize || 0) / kb;
      const own = (f: (r: Resource) => boolean): number => res.filter(f).reduce((a, r) => a + r.transfer, 0) / kb;
      const p = (window as unknown as { __perf: { lcp: number; lcpEl: string } }).__perf;
      return {
        lcp: p.lcp,
        lcpEl: p.lcpEl,
        ttfb: nav.responseStart,
        jsKb: own((r) => r.name.endsWith('.js') || r.name.endsWith('.mjs')),
        cssKb: own((r) => r.name.endsWith('.css')),
        totalKb: sum(() => true),
        requests: res.length + 1,
      };
    },
    { kb: MS_PER_KB },
  );
  const t0 = Date.now();
  await interact(page);
  const fallbackMs = Date.now() - t0;
  await page.waitForTimeout(SETTLE_MS / PAIR);
  const after = await page.evaluate(() => (window as unknown as { __perf: { cls: number; events: { id: number; duration: number }[] } }).__perf);
  const worst = after.events.reduce<Record<number, number>>((acc, e) => ({ ...acc, [e.id]: Math.max(acc[e.id] ?? 0, e.duration) }), {});
  const durations = Object.values(worst);
  await page.close();
  return {
    ...loaded,
    cls: Math.round(after.cls * ROUND_CLS) / ROUND_CLS,
    inp: durations.length ? Math.max(...durations) : 0,
    interactions: durations.length,
    fallbackMs,
    lcp: Math.round(loaded.lcp),
    ttfb: Math.round(loaded.ttfb),
    jsKb: Math.round(loaded.jsKb * ROUND) / ROUND,
    cssKb: Math.round(loaded.cssKb * ROUND) / ROUND,
    totalKb: Math.round(loaded.totalKb),
  };
}

/** Interacciones habituales: Tab, clic en el lanzador del asistente (abre y cierra con Escape) y, si hay, teclear en el primer campo de texto. */
export async function commonInteractions(page: Page, extra?: (page: Page) => Promise<void>): Promise<void> {
  await Array.from({ length: KEY_PRESSES }).reduce<Promise<void>>(async (p) => {
    await p;
    await page.keyboard.press('Tab');
  }, Promise.resolve());
  await extra?.(page);
  const launcher = page.locator('valmont-assistant').getByRole('button', { name: 'Chat con IA' });
  if (await launcher.isVisible().catch(() => false)) {
    await launcher.click();
    await page.waitForTimeout(SETTLE_MS / PAIR);
    await page.keyboard.press('Escape');
  }
}

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / PAIR)];
};
