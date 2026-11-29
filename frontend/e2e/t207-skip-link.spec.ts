import { expect, test, type Page } from '@playwright/test';
import { liveEnv, type LiveEnv } from '../tests/helpers/supabase-live';
import { browserCookies, createQaUser, deleteQaUser, type QaUser } from './helpers/admin';

// T-207 · el enlace «Saltar al contenido» del BaseLayout (primer Tab) no debe tapar los controles de la cabecera del backoffice. En móvil
// (375 px) aparece sobre el botón que abre el menú lateral (`.admin__open`). Una sola pasada (escritorio): cambia el ancho dentro de la prueba.
// Usa un administrador `qa-t142-t207-*` que crea y borra esta suite.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const HOOK_TIMEOUT = 120_000;
const MOBILE = 375;
const SMALL = 320;
const HEIGHT = 800;
const NONE = 0;
const PAGES = ['/admin', '/admin/inventario', '/admin/promociones'];

let env: LiveEnv;
let admin: QaUser | undefined;

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'cambia el ancho dentro de la prueba: una sola pasada (escritorio)'));
test.beforeAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  const e = liveEnv();
  if (!e) throw new Error('Supabase local no disponible (npm run db:start)');
  env = e;
  admin = await createQaUser(env, 't207', 'admin');
});
test.afterAll(async () => {
  test.setTimeout(HOOK_TIMEOUT);
  await deleteQaUser(env, admin);
});

type Box = { left: number; top: number; right: number; bottom: number };
/** Área en píxeles cuadrados de la intersección de dos rectángulos (0 si no se tocan). */
const overlap = (a: Box, b: Box): number => Math.max(NONE, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(NONE, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

async function rects(page: Page): Promise<{ skip: Box; open: Box; openVisible: boolean }> {
  return page.evaluate(() => {
    const box = (el: Element): { left: number; top: number; right: number; bottom: number } => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const open = document.querySelector('.admin__open') as HTMLElement;
    return { skip: box(document.querySelector('.skip-link') as HTMLElement), open: box(open), openVisible: getComputedStyle(open).display !== 'none' };
  });
}

test.describe('«Saltar al contenido» en el backoffice móvil', () => {
  [MOBILE, SMALL].forEach((width) =>
    PAGES.forEach((path) => {
      test(`${path} a ${width} px: con el foco en el enlace de salto, no tapa el botón del menú`, async ({ page, context }) => {
        await context.addCookies(browserCookies(admin!.cookies));
        await page.setViewportSize({ width, height: HEIGHT });
        await page.goto(`${BASE}${path}`);
        await page.getByRole('heading', { level: 1 }).waitFor();
        await page.keyboard.press('Tab');
        const skip = page.getByRole('link', { name: 'Saltar al contenido' });
        await expect(skip).toBeFocused();
        const { skip: s, open, openVisible } = await rects(page);
        expect(openVisible, 'en móvil el botón del menú es visible').toBe(true);
        expect(overlap(s, open), `enlace de salto ${JSON.stringify(s)} sobre .admin__open ${JSON.stringify(open)}`).toBe(NONE);
      });
    }),
  );
});
