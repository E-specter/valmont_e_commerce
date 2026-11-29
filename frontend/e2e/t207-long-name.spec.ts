import { expect, test, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { createQaUser, deleteQaUser, type QaUser } from './helpers/admin';
import { activeCategories, addImage, api, cleanup, createProductViaApi, unique, type ApiProduct } from './helpers/t147';

// T-207 · un reloj publicado con un nombre de 100 letras seguidas (sin espacios) no debe ensanchar la página de la tienda. Hoy lo hace: el nombre de
// `ProductCard` (`.product-card .name a`) no parte palabras largas, así que la tarjeta sale de la ventana y toda la página se desplaza en horizontal. Se ve en el
// listado de la colección y, según el ancho, en la ficha del propio reloj; en una pasada completa el reloj largo de t060 ensanchó además la ficha de un reloj vecino
// por «relacionados» (346 px en t062): el mismo defecto.
// Los productos `QA-T147-*` los crea y borra esta suite (una colección propia: la penúltima activa, para no mezclarse con las demás suites).
// Una sola pasada en escritorio: cambia el ancho dentro de las pruebas.
const BASE = `http://localhost:${process.env.E2E_PORT ?? '4321'}`;
const HOOK_TIMEOUT = 120_000;
const OK = 200;
const CREATED = 201;
const UNITS = 3;
const LONG_WORD = 100;
const MOBILE = 375;
const SMALL = 320;
const WIDTHS = [MOBILE, SMALL];
const PENULTIMATE = -2;
const LAST = -1;
const ALT_MAX = 40;
const CULPRITS_MAX = 4;
const CLASS_MAX = 30;
const HEIGHT = 800;
const TOLERANCE = 1;
const NONE = 0;

let env: LiveEnv;
let admin: QaUser | undefined;
let categorySlug = '';
let long: ApiProduct;

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de las pruebas: una sola pasada (escritorio)'));
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't207-admin', 'admin');
  const categories = await activeCategories(admin);
  const category = categories.at(PENULTIMATE) ?? categories.at(LAST);
  if (!category) throw new Error('no hay una categoría activa');
  categorySlug = category.slug;
  const mark = unique();
  const make = async (name: string, slug: string): Promise<ApiProduct> => {
    const product = await createProductViaApi(admin!, category.id, { name, slug });
    await addImage(admin!, product.id, `Imagen de ${name.slice(NONE, ALT_MAX)}`);
    expect((await api(admin!, 'POST', `/catalog/admin/products/${product.id}/publish`)).status, 'publicar').toBe(OK);
    // Con unidades en stock el reloj entra en «relacionados» de las fichas de su colección.
    expect([OK, CREATED], 'stock').toContain((await api(admin!, 'POST', `/inventory/admin/stock/${product.id}/movements`, { kind: 'entrada', quantity: UNITS, note: 'QA T-207' })).status);
    return product;
  };
  long = await make(`${'W'.repeat(LONG_WORD)} ${mark}`, `qa-t207-largo-${mark.toLowerCase()}`);
});
test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  if (!admin) return;
  const left = await cleanup(admin);
  await deleteQaUser(env, admin);
  expect(left, 'quedaron productos de la suite').toBe(NONE);
});

async function overflowOf(page: Page, path: string, width: number): Promise<{ over: number; culprits: string[] }> {
  await page.setViewportSize({ width, height: HEIGHT });
  const res = await page.goto(`${BASE}${path}`);
  expect(res?.status(), path).toBe(OK);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(([max, classMax]) => ({
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    culprits: [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
      .slice(0, max)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, classMax)}|${Math.round(el.getBoundingClientRect().right)}px`),
  }), [CULPRITS_MAX, CLASS_MAX] as const);
}

test.describe('un nombre de reloj larguísimo y sin espacios no desborda la tienda', () => {
  WIDTHS.forEach((width) => {
    test(`${width} px: la ficha del propio reloj largo no se desplaza en horizontal`, async ({ page }) => {
      const { over, culprits } = await overflowOf(page, `/relojes/${long.slug}`, width);
      expect(over, `desborde de ${over} px por ${culprits.join(', ')}`).toBeLessThanOrEqual(TOLERANCE);
    });

    test(`${width} px: el listado de la colección con el reloj largo no se desplaza en horizontal`, async ({ page }) => {
      const { over, culprits } = await overflowOf(page, `/relojes?category=${categorySlug}`, width);
      expect(over, `desborde de ${over} px por ${culprits.join(', ')}`).toBeLessThanOrEqual(TOLERANCE);
    });
  });
});
