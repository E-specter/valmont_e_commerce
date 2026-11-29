import { expect, test } from '@playwright/test';
import { HOOK_TIMEOUT, setupWorld, teardownWorld, type World } from './helpers/t208';

// T-208 · latencia de la API (RNF03: lectura p95 < 300 ms con datos de prueba). 50 solicitudes SECUENCIALES por endpoint contra un backend propio (modelo simulado,
// puerto libre; nada usa :8000), tras 5 de calentamiento que no cuentan. Endpoints públicos principales (catálogo, ficha, categorías) y con sesión (carrito,
// `/assistant/state`, deseos, pedidos). p50 y p95 por rango más cercano. La salida `T208-API | …` es la tabla que se reporta. Un solo worker, solo escritorio.
const TEST_TIMEOUT = 300_000;
const REQUESTS = 50;
const WARMUP = 5;
const P50 = 0.5;
const P95 = 0.95;
const P95_BUDGET_MS = 300;
const OK = 200;
const MS_DIGITS = 1;

type Endpoint = { name: string; path: (w: World) => string; auth: boolean };

const ENDPOINTS: Endpoint[] = [
  { name: 'GET /catalog/products (24)', path: () => '/api/v1/catalog/products?page_size=24', auth: false },
  { name: 'GET /catalog/products?q=reloj', path: () => '/api/v1/catalog/products?q=reloj&page_size=24', auth: false },
  { name: 'GET /catalog/products/{slug} (ficha DEMO)', path: (w) => `/api/v1/catalog/products/${w.demo.slug}`, auth: false },
  { name: 'GET /catalog/products/{slug} (ficha VMT)', path: (w) => `/api/v1/catalog/products/${w.vmt?.slug ?? w.demo.slug}`, auth: false },
  { name: 'GET /catalog/categories', path: () => '/api/v1/catalog/categories', auth: false },
  { name: 'GET /cart (con sesión)', path: () => '/api/v1/cart', auth: true },
  { name: 'GET /assistant/state (con sesión)', path: () => '/api/v1/assistant/state', auth: true },
  { name: 'GET /wishlist (con sesión)', path: () => '/api/v1/wishlist', auth: true },
  { name: 'GET /orders (con sesión)', path: () => '/api/v1/orders?page_size=20', auth: true },
];

let w: World;

test.describe.configure({ mode: 'default', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'mide la API una vez (escritorio)'));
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

/** Percentil por rango más cercano sobre una lista ya ordenada. */
const percentile = (sorted: number[], p: number): number => sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)];

/** `n` solicitudes una tras otra; devuelve la duración de cada una en ms y el estado de la última. */
async function timeSequential(url: string, headers: Record<string, string>, n: number): Promise<{ ms: number[]; status: number }> {
  const step = async (acc: Promise<{ ms: number[]; status: number }>): Promise<{ ms: number[]; status: number }> => {
    const { ms } = await acc;
    const t0 = performance.now();
    const res = await fetch(url, { headers });
    await res.arrayBuffer();
    return { ms: [...ms, performance.now() - t0], status: res.status };
  };
  return Array.from({ length: n }).reduce<Promise<{ ms: number[]; status: number }>>((acc) => step(acc), Promise.resolve({ ms: [], status: 0 }));
}

test.describe('latencia de la API (50 solicitudes secuenciales)', () => {
  ENDPOINTS.forEach((endpoint) => {
    test(endpoint.name, async () => {
      const url = `${w.be.apiBase}${endpoint.path(w)}`;
      const headers: Record<string, string> = endpoint.auth ? { authorization: `Bearer ${w.customer.token}` } : {};
      expect((await timeSequential(url, headers, WARMUP)).status, 'el endpoint responde 200').toBe(OK);
      const { ms, status } = await timeSequential(url, headers, REQUESTS);
      const sorted = [...ms].sort((a, b) => a - b);
      const p50 = percentile(sorted, P50);
      const p95 = percentile(sorted, P95);
      const line = `T208-API | ${endpoint.name} | n=${ms.length} | p50 ${p50.toFixed(MS_DIGITS)} ms | p95 ${p95.toFixed(MS_DIGITS)} ms | max ${sorted.at(-1)?.toFixed(MS_DIGITS)} ms | estado ${status}`;
      console.log(line);
      test.info().annotations.push({ type: 'perf', description: line });
      expect(status).toBe(OK);
      expect(p95, `p95 de ${endpoint.name} < ${P95_BUDGET_MS} ms (RNF03)`).toBeLessThan(P95_BUDGET_MS);
    });
  });
});
