import { expect, test as base, type BrowserContext } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { ASSISTANT_NOTICE_VERSION } from '../src/lib/assistant/notice';
import { cardsOf, createCustomer, dropCustomer, loginAs, openWidget, say, startBackend, startStore, type Backend, type Customer, type Store } from './helpers/assistant';
import { sequence } from './helpers/ui-a';

// T-191 · datos que el backend real entrega al widget y que se ven en la interfaz (CA-ASSISTANT-01, 36 y 49): la URL de la imagen de cada tarjeta y los textos de
// la ficha en español. Van en su propio archivo e independientes entre sí: si una falla, la otra se ejecuta igual (cada worker levanta su backend y su cliente).
// Backend real con el modelo simulado; sesión real de Supabase local con un cliente `qa-t126-t191*` que se borra al terminar. Solo escritorio.
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const NONE = 0;
const OK = 200;
const NO_CONTENT = 204;
// Acepta un código interno de disponibilidad: "Disponibilidad: out_of_stock" casa; "Disponibilidad: agotado" no.
// https://regex101.com/?regex=(in_stock%7Clow_stock%7Cout_of_stock%7Con_request)&flags=&testString=Disponibilidad%3A%20out_of_stock
const AVAILABILITY_CODE = /(in_stock|low_stock|out_of_stock|on_request)/;

let env: LiveEnv;
let be: Backend;
let store: Store;
let user: Customer;

const test = base.extend({
  page: async ({ page }, use) => {
    const direct: string[] = [];
    page.on('request', (r) => r.url().startsWith(be.origin) && direct.push(r.url()));
    await use(page);
    expect(direct, 'el navegador no debe pedir nada directamente al backend').toEqual([]);
  },
});

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  be = await startBackend({ ASSISTANT_PROVIDER: 'fake', ASSISTANT_USER_PER_MIN: '600', ASSISTANT_USER_PER_DAY: '5000', ASSISTANT_GLOBAL_PER_MIN: '6000' });
  store = await startStore(be.apiBase, env);
  user = await createCustomer(env, be.apiBase, 'data');
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  store?.stop();
  be?.stop();
  await dropCustomer(env, user);
});

const ready = async (context: BrowserContext): Promise<void> => {
  await loginAs(context, user, store.origin);
  const headers = { origin: store.origin };
  await context.request.post(`${store.origin}/bff/assistant/notice`, { data: { version: ASSISTANT_NOTICE_VERSION }, headers });
  expect((await context.request.delete(`${store.origin}/bff/assistant/conversation`, { headers })).status()).toBe(NO_CONTENT);
};

test.describe.configure({ timeout: TEST_TIMEOUT });

test.describe('CA-ASSISTANT-49 · las imágenes de las tarjetas', () => {
  test('las miniaturas de las tarjetas cargan (la URL de la imagen sale bien formada del backend)', async ({ page, context }) => {
    await ready(context);
    await openWidget(page, `${store.origin}/`);
    await say(page, 'Demo');
    await expect(cardsOf(page).first()).toBeVisible();
    const srcs = await cardsOf(page).locator('img').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).src));
    expect(srcs.length).toBeGreaterThan(NONE);
    await sequence(srcs, async (src) => {
      // Una sola vez la ruta pública de Storage: «.../products/<uuid>/<uuid>.png», sin otra URL codificada dentro.
      expect(src, 'la URL no debe llevar otra URL codificada dentro').not.toContain('%3A');
      expect((await fetch(src)).status, src).toBe(OK);
    });
    await expect.poll(() => cardsOf(page).locator('img').evaluateAll((imgs, min) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > min), NONE)).toBe(true);
  });

  test('por el BFF: cada tarjeta de la respuesta trae una URL de imagen bien formada y que existe', async ({ context }) => {
    await ready(context);
    const res = await context.request.post(`${store.origin}/bff/assistant/messages`, { data: { mode: 'recommendations', message: 'Demo' }, headers: { origin: store.origin } });
    expect(res.status()).toBe(OK);
    const { cards } = (await res.json()) as { cards: { slug: string; image: { url: string } | null }[] };
    expect(cards.length).toBeGreaterThan(NONE);
    await sequence(cards, async (c) => {
      expect(c.image, `${c.slug} trae imagen`).not.toBeNull();
      expect(c.image!.url, `${c.slug}: la URL no debe llevar otra URL codificada dentro`).not.toContain('%3A');
      expect((await fetch(c.image!.url)).status, c.image!.url).toBe(OK);
    });
  });
});

test.describe('CA-ASSISTANT-36 · textos del backend en español', () => {
  test('«Información de [reloj]» responde en español: la disponibilidad no se muestra como código interno', async ({ context }) => {
    await ready(context);
    const list = await (await fetch(`${be.apiBase}/api/v1/catalog/products?page_size=24`)).json();
    const target = (list as { items: { slug: string; name: string }[] }).items.find((p) => p.slug === 'demo-jade-39')!;
    const res = await context.request.post(`${store.origin}/bff/assistant/messages`, {
      data: { mode: 'product', quick_action: 'product_info', context: { product_slug: target.slug } },
      headers: { origin: store.origin },
    });
    expect(res.status()).toBe(OK);
    const { message } = (await res.json()) as { message: string };
    expect(message).toContain(target.name);
    expect(message, 'la interfaz es en español: sin códigos como in_stock').not.toMatch(AVAILABILITY_CODE);
  });
});
