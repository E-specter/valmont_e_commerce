import { defineConfig } from '@playwright/test';
import base from '../playwright.config';

// T-208 · lanzador de las suites transversales (accesibilidad, rendimiento, API): cada una levanta su propio backend y el servidor de PRODUCCIÓN, así que no
// necesita `astro dev`. Un solo worker: las mediciones de rendimiento no deben competir por CPU.
// `playwright.config.ts` ignora t208-perf y t208-api-latency (testIgnore) para que `npm run test:e2e` no las ejecute con ruido; aquí se vuelven a incluir (testIgnore: []).
// `t208-a11y` sí está en la configuración por defecto. Uso: `npx playwright test -c e2e/t208.config.ts` (o un archivo concreto). Requiere `npm run db:start` y `npm run build`.
export default defineConfig({
  ...base,
  testDir: '.',
  testIgnore: [],
  testMatch: /t208-.*\.spec\.ts/,
  outputDir: '../test-results',
  reporter: [['list']],
  fullyParallel: false,
  workers: 1,
  webServer: undefined,
});
