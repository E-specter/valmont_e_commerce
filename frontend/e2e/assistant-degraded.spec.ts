import { expect, test as base, type BrowserContext } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { ASSISTANT_NOTICE_VERSION } from '../src/lib/assistant/notice';
import {
  bubbles, cardsOf, createCustomer, dropCustomer, loginAs, openWidget, recordReplies, say, startBackend, startStore, textbox, userBubbles, windowOf,
  type Backend, type Customer, type Store,
} from './helpers/assistant';

// T-191 · E2E del asistente degradado y del límite de uso (CA-ASSISTANT-18 y 19) con BACKENDS REALES levantados por esta suite, cada uno con su entorno y su
// servidor de la tienda: (a) `ASSISTANT_PROVIDER=off`, (b) `openrouter` sin clave, (c) `openrouter` con una credencial de mentira y la URL del proveedor apuntando
// a un puerto local cerrado (proveedor caído SIN salir a Internet), (d) `fake` con `ASSISTANT_USER_PER_MIN=2` para el 429. Sesión real de Supabase local con
// clientes `qa-t126-t191*` que se borran al terminar. Solo escritorio. Requiere `npm run db:start` y `npm run build`. Nada usa :4321 ni :8000.
const HOOK_TIMEOUT = 300_000;
const TEST_TIMEOUT = 90_000;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const SIX = 6;
const OK = 200;
const NO_CONTENT = 204;
const TOO_MANY = 429;
const SERVER_ERROR = 500;
const MINUTE_S = 60;
const CENTS = 100;
const MAX_DECIMALS = 2;
const FAST_MS = 1000;
const COUNTDOWN_MS = 5000;
const DEAD_PROVIDER = 'http://127.0.0.1:9';
const PROVIDER_TIMEOUT_S = '3';
// Credencial de mentira: la URL del proveedor es un puerto local cerrado, así que no sale nada a Internet.
const NOT_A_CREDENTIAL = 'e2e-t191-not-a-credential';
const DISABLED_TEXT = 'El asistente está desactivado por ahora.';
// Acepta cualquier espacio (incluido el irrompible): "S/ 5" casa; "S/5" no.
// https://regex101.com/?regex=%5Cs%2B&flags=g
const SPACES = /\s+/g;
// Acepta el aviso del modo degradado: "Respuesta simplificada, sin el asistente." casa; "Esto es lo que encontré." no.
// https://regex101.com/?regex=respuesta%20simplificada&flags=i
const SIMPLIFIED = /respuesta simplificada/i;
// Acepta el aviso del límite: "Demasiadas consultas" casa; "Respuesta simplificada" no.
// https://regex101.com/?regex=demasiadas%20consultas&flags=i
const RATE_LIMITED = /demasiadas consultas/i;
// Acepta la cuenta atrás del límite: "Podrás escribir de nuevo en 57 s." captura 57; "Demasiadas consultas" no.
// https://regex101.com/?regex=de%20nuevo%20en%20(%5Cd%2B)%20s&flags=i&testString=Podr%C3%A1s%20escribir%20de%20nuevo%20en%2057%20s.
const SECONDS = /de nuevo en (\d+) s/i;
// Acepta el enlace al catálogo: "Ver el catálogo" casa; "Contacto" no.
// https://regex101.com/?regex=ver%20el%20cat%C3%A1logo&flags=i
const CATALOG_LINK = /ver el cat[aá]logo/i;

type Product = { slug: string; name: string; price: { amount: number } };
type Variant = { name: string; env: Record<string, string> };
type Rig = { be: Backend; store: Store; user: Customer };

const VARIANTS: Variant[] = [
  { name: 'ASSISTANT_PROVIDER=off', env: { ASSISTANT_PROVIDER: 'off' } },
  { name: 'openrouter sin clave', env: { ASSISTANT_PROVIDER: 'openrouter', OPENROUTER_API_KEY: '' } },
];
const EXTRA: Variant[] = [
  {
    name: 'caído',
    env: { ASSISTANT_PROVIDER: 'openrouter', OPENROUTER_API_KEY: NOT_A_CREDENTIAL, OPENROUTER_BASE_URL: DEAD_PROVIDER, ASSISTANT_REQUEST_TIMEOUT_S: PROVIDER_TIMEOUT_S },
  },
  { name: 'límite', env: { ASSISTANT_PROVIDER: 'fake', ASSISTANT_USER_PER_MIN: '2' } },
];

let env: LiveEnv;
let catalog: Product[];
const rigs: Rig[] = [];
const rigOf: Record<string, Rig> = {};

const test = base.extend({
  page: async ({ page }, use) => {
    const direct: string[] = [];
    page.on('request', (r) => rigs.some((g) => r.url().startsWith(g.be.origin)) && direct.push(r.url()));
    await use(page);
    expect(direct, 'el navegador no debe pedir nada directamente al backend').toEqual([]);
  },
});

test.describe.configure({ mode: 'serial', timeout: TEST_TIMEOUT });
test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'escribe datos reales: se ejecuta una vez (escritorio)'));

const rigUp = async (v: Variant, tag: string): Promise<void> => {
  const be = await startBackend(v.env);
  const rig: Rig = { be, store: await startStore(be.apiBase, env), user: await createCustomer(env, be.apiBase, tag) };
  rigs.push(rig);
  rigOf[v.name] = rig;
};

test.beforeAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  await Promise.all([...VARIANTS, ...EXTRA].map((v, i) => rigUp(v, `deg${i}`)));
  catalog = ((await (await fetch(`${rigs[NONE].be.apiBase}/api/v1/catalog/products?page_size=24`)).json()) as { items: Product[] }).items;
});

test.afterAll(async ({}, info) => {
  if (info.project.name !== 'desktop') return;
  info.setTimeout(HOOK_TIMEOUT);
  rigs.forEach((g) => {
    g.store.stop();
    g.be.stop();
  });
  await Promise.all(rigs.map((g) => dropCustomer(env, g.user)));
});

// --- ayudantes -------------------------------------------------------------------------------------------------------------------------------------------
const norm = (s: string): string => s.replace(SPACES, ' ').trim();
const soles = (cents: number): string =>
  `S/ ${(cents / CENTS).toLocaleString('en-US', { minimumFractionDigits: cents % CENTS === NONE ? NONE : MAX_DECIMALS, maximumFractionDigits: MAX_DECIMALS })}`;
const priceOf = (slug: string): number => catalog.find((p) => p.slug === slug)?.price.amount ?? NONE;
const open = async (context: BrowserContext, g: Rig): Promise<void> => {
  await loginAs(context, g.user, g.store.origin);
  const origin = { origin: g.store.origin };
  await context.request.post(`${g.store.origin}/bff/assistant/notice`, { data: { version: ASSISTANT_NOTICE_VERSION }, headers: origin });
  expect((await context.request.delete(`${g.store.origin}/bff/assistant/conversation`, { headers: origin })).status()).toBe(NO_CONTENT);
};
const send = (context: BrowserContext, g: Rig, data: unknown) => context.request.post(`${g.store.origin}/bff/assistant/messages`, { data, headers: { origin: g.store.origin } });
const messageStatuses = (g: Rig): number[] => g.be.assistantHits().filter((h) => h.path.endsWith('/messages')).map((h) => h.status);

// --- (a) y (b): apagado y sin clave ----------------------------------------------------------------------------------------------------------------------
VARIANTS.forEach(({ name }) =>
  test.describe(`CA-ASSISTANT-18 · ${name}`, () => {
    test('el widget abre «El asistente no está disponible por ahora» con enlace al catálogo, sin campo de texto ni mensajes', async ({ page, context }) => {
      const g = rigOf[name];
      await open(context, g);
      const before = messageStatuses(g).length;
      await openWidget(page, `${g.store.origin}/`);
      await expect(windowOf(page)).toContainText('El asistente no está disponible por ahora');
      await expect(windowOf(page).getByRole('link', { name: CATALOG_LINK })).toHaveAttribute('href', '/relojes');
      await expect(textbox(page)).toBeHidden();
      expect(messageStatuses(g).length).toBe(before);
    });

    test('por el BFF: una pregunta libre responde 200 degradado con tarjetas leídas de la BD (precio real), nunca 5xx', async ({ context }) => {
      const g = rigOf[name];
      await open(context, g);
      const res = await send(context, g, { mode: 'recommendations', message: 'Demo' });
      expect(res.status()).toBe(OK);
      const body = await res.json();
      expect(body).toMatchObject({ degraded: true, degraded_reason: 'disabled', out_of_scope: false });
      expect(body.message).toContain(DISABLED_TEXT);
      expect(body.cards.length).toBeGreaterThan(NONE);
      expect(body.cards.length).toBeLessThanOrEqual(THREE);
      body.cards.forEach((c: { slug: string; price: { amount: number } }) => expect(c.price.amount, c.slug).toBe(priceOf(c.slug)));
      expect(g.be.turns().at(-1)).toMatchObject({ outcome: 'degraded:disabled', provider: '-', rounds: NONE });
      const orders = await (await send(context, g, { mode: 'order', message: '¿Dónde está mi pedido?' })).json();
      expect(orders).toMatchObject({ degraded: true, degraded_reason: 'disabled', cards: [] });
      expect(orders.message).toContain('Aún no tienes pedidos.');
      g.be.hits().forEach((h) => expect(h.status, `${h.method} ${h.path}`).toBeLessThan(SERVER_ERROR));
    });

    test('los atajos sin modelo (catálogo y cuidado) siguen funcionando por el BFF con el asistente apagado', async ({ context }) => {
      const g = rigOf[name];
      await open(context, g);
      const catalogReply = await (await send(context, g, { mode: 'product', quick_action: 'catalog' })).json();
      expect(catalogReply).toMatchObject({ degraded: false, message: 'Estas son las categorías de nuestro catálogo.' });
      const care = await (await send(context, g, { mode: 'product', quick_action: 'care', context: { care_topic: 'limpieza' } })).json();
      expect(care).toMatchObject({ degraded: false, out_of_scope: false });
      expect(care.message.length).toBeGreaterThan(NONE);
    });
  }),
);

// --- (c) proveedor caído en pleno uso ---------------------------------------------------------------------------------------------------------------------
test.describe('CA-ASSISTANT-18 · el proveedor falla en pleno uso (puerto local cerrado)', () => {
  test('en el widget: respuesta simplificada con tarjetas de la BD y el aviso «sin el asistente»; el chat sigue usable', async ({ page, context }) => {
    const g = rigOf['caído'];
    await open(context, g);
    const replies = recordReplies(page);
    await openWidget(page, `${g.store.origin}/`);
    await expect(textbox(page)).toBeVisible();
    await say(page, 'Demo');
    await expect(windowOf(page).getByText(SIMPLIFIED)).toBeVisible();
    await expect(cardsOf(page).first()).toBeVisible();
    expect(await cardsOf(page).count()).toBeLessThanOrEqual(THREE);
    const prices = await cardsOf(page).locator('.vmw-card__price').allInnerTexts();
    const slugs = await cardsOf(page).evaluateAll((els) => els.map((e) => e.getAttribute('href')!.replace('/relojes/', '')));
    expect(prices.map(norm)).toEqual(slugs.map((s) => soles(priceOf(s))));
    await expect.poll(() => replies.length).toBe(ONE);
    expect(replies[NONE]).toMatchObject({ status: OK, body: { degraded: true, degraded_reason: 'provider_unavailable', out_of_scope: false } });
    expect(g.be.turns().at(-1)).toMatchObject({ provider: 'OpenRouterModel', outcome: 'degraded:provider_unavailable' });
    await expect(userBubbles(page)).toHaveText(['Demo']);
    await expect(bubbles(page)).toHaveCount(ONE);
    const after = await send(context, g, { mode: 'order', message: 'mi pedido' });
    expect(after.status()).toBe(OK);
    expect((await after.json()).degraded).toBe(true);
  });

  test('tras varios fallos seguidos el circuito se abre: sigue siendo 200 degradado y responde en menos de 1 s', async ({ context }) => {
    const g = rigOf['caído'];
    await open(context, g);
    const times = await Array.from({ length: SIX }).reduce<Promise<number[]>>(async (acc, _, i) => {
      const done = await acc;
      const t0 = Date.now();
      const res = await send(context, g, { mode: 'recommendations', message: `Demo ${i}` });
      expect(res.status()).toBe(OK);
      expect((await res.json()).degraded).toBe(true);
      return [...done, Date.now() - t0];
    }, Promise.resolve([]));
    expect(times.at(-1)!, `con el circuito abierto (${times.join(' ms, ')} ms)`).toBeLessThan(FAST_MS);
    g.be.hits().forEach((h) => expect(h.status, `${h.method} ${h.path}`).toBeLessThan(SERVER_ERROR));
  });
});

// --- (d) 429 ----------------------------------------------------------------------------------------------------------------------------------------------
test.describe('CA-ASSISTANT-19 · límite por minuto (ASSISTANT_USER_PER_MIN=2)', () => {
  test('el tercer mensaje recibe 429 con cuenta atrás: el widget lo muestra, retira el mensaje no procesado y no envía mientras corre', async ({ page, context }) => {
    const g = rigOf['límite'];
    await open(context, g);
    const replies = recordReplies(page);
    await openWidget(page, `${g.store.origin}/`);
    await say(page, 'uno');
    await expect(bubbles(page)).toHaveCount(ONE);
    await say(page, 'dos');
    await expect(bubbles(page)).toHaveCount(TWO);
    const turnsBefore = g.be.turns().length;
    await say(page, 'tres');
    await expect(windowOf(page).getByText(RATE_LIMITED)).toBeVisible();
    await expect.poll(() => replies.map((r) => r.status)).toEqual([OK, OK, TOO_MANY]);
    expect(replies[TWO].body).toMatchObject({ error: { code: 'rate_limited', details: { retry_after_seconds: expect.any(Number) } } });
    await expect(userBubbles(page), 'el mensaje que no se procesó se retira del chat').toHaveText(['uno', 'dos']);
    const first = Number(SECONDS.exec(await windowOf(page).innerText())?.[ONE]);
    expect(first).toBeGreaterThan(NONE);
    expect(first).toBeLessThanOrEqual(MINUTE_S);
    await expect.poll(async () => Number(SECONDS.exec(await windowOf(page).innerText())?.[ONE]), { timeout: COUNTDOWN_MS }).toBeLessThan(first);
    // Mientras dura la cuenta atrás no se envía nada.
    const sentBefore = replies.length;
    await textbox(page).fill('cuatro');
    await page.keyboard.press('Enter');
    await expect(textbox(page)).toHaveValue('cuatro');
    expect(replies.length).toBe(sentBefore);
    // El backend rechazó sin llamar al modelo.
    expect(messageStatuses(g)).toEqual([OK, OK, TOO_MANY]);
    expect(g.be.turns().slice(turnsBefore).every((t) => t.rounds === NONE && t.tools === '-'), 'ninguna ronda del modelo tras el límite').toBe(true);
  });

  test('el backend responde 429 con Retry-After y details.retry_after_seconds (el BFF reenvía el cuerpo)', async ({ context }) => {
    const g = rigOf['límite'];
    const direct = await fetch(`${g.be.apiBase}/api/v1/assistant/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${g.user.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'recommendations', message: 'cinco' }),
    });
    expect(direct.status).toBe(TOO_MANY);
    const retry = Number(direct.headers.get('retry-after'));
    expect(retry).toBeGreaterThan(NONE);
    expect(retry).toBeLessThanOrEqual(MINUTE_S);
    expect(((await direct.json()) as { error: { details: { retry_after_seconds: number } } }).error.details.retry_after_seconds).toBeGreaterThan(NONE);
    await loginAs(context, g.user, g.store.origin);
    const viaBff = await send(context, g, { mode: 'recommendations', message: 'seis' });
    expect(viaBff.status()).toBe(TOO_MANY);
    expect((await viaBff.json()).error).toMatchObject({ code: 'rate_limited', details: { scope: 'minute' } });
  });
});
