import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors, collectExternalRequests } from './helpers/page';
import { openPage } from './helpers/ui-a';

// T-194 · la sección «Asistente de IA» de /privacidad en el navegador (CA-ASSISTANT-34 y 37): el ancla /privacidad#asistente-ia
// lleva a la sección, los id son únicos, axe no encuentra violaciones y /terminos y /nosotros no cambian. Se corre en 1280 y 375
// (proyectos desktop y mobile). El aviso del widget aún no está montado (T-189): su enlace a /privacidad se prueba en Vitest.
const SLOW = 180_000;
const OK = 200;
const ONE = 1;
const H2 = 2;
const NINE = 9;
const TOLERANCE = 1; // px
const PATH = '/privacidad';
const ANCHOR = '#asistente-ia';
const SECTION = 'main section#asistente-ia';
const NAV_MS = 15_000;

test.describe('/privacidad#asistente-ia', () => {
  test.describe.configure({ timeout: SLOW });

  test('el ancla lleva a la sección: URL con hash, :target, h2 visible, a la vista y con consola limpia', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const external = collectExternalRequests(page);
    const res = await page.goto(`${PATH}${ANCHOR}`);
    expect(res?.status()).toBe(OK);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveURL((u) => u.pathname === PATH && u.hash === ANCHOR, { timeout: NAV_MS });
    const section = page.locator(SECTION);
    await expect(section).toHaveCount(ONE);
    await expect(section.getByRole('heading', { level: H2, name: 'Asistente de IA' })).toBeVisible();
    await expect(section).toBeInViewport();
    expect(await section.evaluate((el) => el.matches(':target'))).toBe(true);
    expect(errors).toEqual([]);
    expect(external, `peticiones externas: ${external.join(', ')}`).toEqual([]);
  });

  test('la sección es una región con nombre «Asistente de IA» y trae sus nueve párrafos', async ({ page }) => {
    await openPage(page, PATH);
    await expect(page.getByRole('region', { name: 'Asistente de IA' })).toHaveCount(ONE);
    await expect(page.locator(`${SECTION} p`)).toHaveCount(NINE);
  });

  test('el texto visible nombra al proveedor y su país, el cero retención y los plazos, sin marcadores [..]', async ({ page }) => {
    await openPage(page, PATH);
    const section = page.locator(SECTION);
    await expect(section).toContainText('OpenRouter');
    await expect(section).toContainText('Estados Unidos');
    await expect(section).toContainText('cero retención');
    await expect(section).toContainText('metadatos');
    await expect(section).toContainText('180 días');
    await expect(section).toContainText('24 horas');
    await expect(section).toContainText('El historial completo (hasta 200 mensajes) vive solo en tu navegador');
    await expect(section).toContainText('aviso del asistente, versión 2, del 29 de noviembre de 2026');
    await expect(section).toContainText('No decide precios, stock, disponibilidad ni el estado de tus pedidos');
    const text = (await page.locator('main').textContent()) ?? '';
    expect(text.includes('[') || text.includes(']')).toBe(false);
  });

  test('todos los id del DOM son únicos (incluidos «contenido» y los *-title) y cada ancla de sección existe una vez', async ({ page }) => {
    await openPage(page, PATH);
    const ids = await page.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(ids.filter((id) => id === 'contenido')).toHaveLength(ONE);
    expect(ids).toContain('asistente-ia');
    expect(ids).toContain('asistente-ia-title');
    const labelled = await page.evaluate(() => [...document.querySelectorAll('main section[aria-labelledby]')].map((s) => s.getAttribute('aria-labelledby')!));
    labelled.forEach((id) => expect(ids, id).toContain(id));
  });

  test('un solo h1, h2 sin saltos y la página sigue estática: sin Set-Cookie, sin scripts en main', async ({ page }) => {
    const res = await page.goto(PATH);
    expect(res?.headers()['set-cookie']).toBeUndefined();
    expect(await page.evaluate(() => document.querySelectorAll('h1').length)).toBe(ONE);
    expect(await page.locator('main script').count()).toBe(0);
    const levels = await page.evaluate(() => [...document.querySelectorAll('main h1,main h2,main h3')].map((h) => h.tagName));
    const nums = levels.map((t) => Number(t.slice(ONE)));
    expect(nums.filter((l, i) => i > 0 && l - nums[i - ONE] > ONE)).toEqual([]);
  });

  test('axe sin violaciones (WCAG 2.2 AA) en la página y sin desbordamiento horizontal', async ({ page }) => {
    await openPage(page, `${PATH}${ANCHOR}`);
    await expectNoA11yViolations(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(TOLERANCE);
  });
});

test.describe('/terminos y /nosotros no cambian', () => {
  test.describe.configure({ timeout: SLOW });

  ['/terminos', '/nosotros'].forEach((path) => {
    test(`${path}: sin la sección del asistente, sin mención de OpenRouter y con id únicos`, async ({ page }) => {
      await openPage(page, `${path}${ANCHOR}`);
      await expect(page.locator(SECTION)).toHaveCount(0);
      await expect(page.locator('main')).not.toContainText('OpenRouter');
      const ids = await page.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
      expect(ids).not.toContain('asistente-ia');
    });

    test(`${path}: axe sin violaciones`, async ({ page }) => {
      await openPage(page, path);
      await expectNoA11yViolations(page);
    });
  });
});
