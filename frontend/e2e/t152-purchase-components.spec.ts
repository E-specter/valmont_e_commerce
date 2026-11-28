import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors, collectExternalRequests } from './helpers/page';
import { FOCUS_RING_MIN, MIN_TEXT_CONTRAST, TOUCH_TARGET, indices, openPage, sequence, textContrast } from './helpers/ui-a';

// T-152 · E2E de /dev/purchase (muestrario de Stepper, QuantityStepper, OrderSummary, OrderLineMini y AddressBlock; solo existe con
// `astro dev`) en 1280 y 375 (proyectos desktop y mobile), más 360 y 800. Localiza por rol, ARIA y estilos calculados, no por clases.
const PAGE = '/dev/purchase';
const SLOW = 180_000;
const WIDTHS = [360, 375, 800, 1280];
const VIEWPORT_HEIGHT = 800;
const TAB_LIMIT = 80;
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const SIZE_TOLERANCE = 0.5;
const MARK = 'data-qa-text';
const PROGRESS = 'Progreso de la compra';
const POST_URL = 'http://qa-post.test/quantity';

const open = (page: Page): Promise<void> => openPage(page, PAGE);
const all = async (loc: Locator): Promise<Locator[]> => indices(await loc.count()).map((i) => loc.nth(i));
const main = (page: Page): Locator => page.locator('main#contenido');
const groups = (page: Page): Locator => page.locator('[role="group"][aria-label^="Cantidad"]');

test.describe('página de muestra', () => {
  test('carga sin errores de consola ni peticiones a terceros; un h1, main#contenido y noindex', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const external = collectExternalRequests(page);
    await open(page);
    expect(external, `peticiones externas: ${external.join(', ')}`).toEqual([]);
    expect(errors).toEqual([]);
    expect(await page.evaluate(() => document.querySelectorAll('h1').length)).toBe(ONE);
    await expect(page.locator('main#contenido')).toHaveCount(ONE);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('accesibilidad (axe, WCAG 2.2 AA): 0 violaciones', async ({ page }) => {
    await open(page);
    await expectNoA11yViolations(page);
  });

  test('sin desplazamiento horizontal a 360, 375, 800 y 1280 px, con textos de 120 caracteres sin espacios (RT-C9)', async ({ page }) => {
    const overflows = await sequence(WIDTHS, async (width) => {
      await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
      await open(page);
      return { width, overflow: await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) };
    });
    expect(overflows.filter((o) => o.overflow > NONE)).toEqual([]);
  });

  test('la muestra incluye textos largos sin espacios (si no, la prueba de 360 px no probaría nada)', async ({ page }) => {
    await open(page);
    const longest = await page.evaluate(() => Math.max(...[...document.querySelectorAll('main *')].map((e) => (e.children.length === 0 ? (e.textContent ?? '').split(' ').reduce((m, w) => Math.max(m, w.length), 0) : 0))));
    expect(longest).toBeGreaterThanOrEqual(100);
  });

  test('ningún elemento de la muestra sobresale por la derecha del viewport a 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: VIEWPORT_HEIGHT });
    await open(page);
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll('main *')]
        .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(e).position !== 'absolute')
        .map((e) => `${e.tagName.toLowerCase()}.${e.className.toString()}`),
    );
    expect(wide).toEqual([]);
  });

  test('todo SVG de la muestra es decorativo (aria-hidden) o tiene role="img" con nombre', async ({ page }) => {
    await open(page);
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('main svg')]
        .filter((s) => s.getAttribute('aria-hidden') !== 'true' && !(s.getAttribute('role') === 'img' && (s.getAttribute('aria-label') ?? '').trim() !== ''))
        .map((s) => s.outerHTML.split('>')[NONE]),
    );
    expect(bad).toEqual([]);
  });
});

test.describe('Stepper', () => {
  const steppers = (page: Page): Locator => page.locator(`[aria-label="${PROGRESS}"]`);

  test('hay una lista ordenada «Progreso de la compra» por cada estado, con un solo paso actual en cada una', async ({ page }) => {
    await open(page);
    const lists = steppers(page);
    expect(await lists.count()).toBeGreaterThanOrEqual(THREE);
    const reports = await sequence(await all(lists), (loc) =>
      loc.evaluate((el) => ({
        ordered: (el.tagName === 'OL' ? el : el.querySelector('ol')) !== null,
        steps: (el.tagName === 'OL' ? el : el.querySelector('ol'))?.querySelectorAll(':scope > li').length ?? 0,
        current: el.querySelectorAll('[aria-current="step"]').length,
      })),
    );
    reports.forEach((r) => expect(r).toEqual({ ordered: true, steps: THREE, current: ONE }));
  });

  test('el estado nunca es solo color: los completados llevan un icono de check y cada paso tiene texto', async ({ page }) => {
    await open(page);
    const reports = await sequence(await all(steppers(page)), (loc) =>
      loc.evaluate((el) => {
        const items = [...el.querySelectorAll('li')];
        const cur = items.findIndex((li) => li.matches('[aria-current="step"]') || li.querySelector('[aria-current="step"]'));
        return { cur, checks: items.map((li) => li.querySelectorAll('svg[data-icon="check"]').length), texts: items.map((li) => (li.textContent ?? '').trim().length) };
      }),
    );
    reports.forEach((r) => {
      r.texts.forEach((n) => expect(n).toBeGreaterThan(NONE));
      r.checks.forEach((c, i) => expect(c > NONE, `paso ${String(i + ONE)} (actual ${String(r.cur + ONE)})`).toBe(i < r.cur));
    });
  });

  test('el círculo de cada paso mide 24 px (el contorno del marcador)', async ({ page }) => {
    await open(page);
    const sizes = await steppers(page).first().evaluate((el) =>
      [...el.querySelectorAll('li *')]
        .filter((n) => n.children.length === 0 || n.querySelector('svg'))
        .map((n) => ({ w: n.getBoundingClientRect().width, h: n.getBoundingClientRect().height, round: getComputedStyle(n).borderRadius })),
    );
    const circle = sizes.find((s) => Math.abs(s.w - 24) <= SIZE_TOLERANCE && Math.abs(s.h - 24) <= SIZE_TOLERANCE);
    expect(circle, `ningún marcador de 24 × 24: ${JSON.stringify(sizes)}`).toBeDefined();
  });
});

test.describe('QuantityStepper', () => {
  test('cada grupo tiene etiqueta «Cantidad…», dos botones con nombre y una salida con el número', async ({ page }) => {
    await open(page);
    const reports = await sequence(await all(groups(page)), (loc) =>
      loc.evaluate((el) => ({
        buttons: [...el.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? (b.textContent ?? '').trim()),
        out: (el.querySelector('output')?.textContent ?? '').trim(),
        form: el.querySelector('form') !== null,
      })),
    );
    expect(reports.length).toBeGreaterThanOrEqual(TWO);
    reports.forEach((r) => {
      expect(r.buttons).toEqual(['Disminuir cantidad', 'Aumentar cantidad']);
      expect(r.out).toMatch(/^\d+$/);
      expect(r.form).toBe(false);
    });
  });

  test('los botones miden al menos 44 × 44 (también los deshabilitados)', async ({ page }) => {
    await open(page);
    const buttons = await all(groups(page).locator('button'));
    expect(buttons.length).toBeGreaterThanOrEqual(TWO * TWO);
    const sizes = await sequence(buttons, (b) => b.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    }));
    sizes.forEach((s) => {
      expect(s.w).toBeGreaterThanOrEqual(TOUCH_TARGET - SIZE_TOLERANCE);
      expect(s.h).toBeGreaterThanOrEqual(TOUCH_TARGET - SIZE_TOLERANCE);
    });
  });

  test('los estados límite están en la muestra: «Disminuir» deshabilitado en el mínimo, «Aumentar» en el máximo y ambos con max = 0', async ({ page }) => {
    await open(page);
    const states = await sequence(await all(groups(page)), (loc) =>
      loc.evaluate((el) => {
        const [down, up] = [...el.querySelectorAll('button')] as HTMLButtonElement[];
        return { q: Number((el.querySelector('output')?.textContent ?? '').trim()), down: down.disabled, up: up.disabled };
      }),
    );
    expect(states.some((s) => s.q === ONE && s.down)).toBe(true);
    expect(states.some((s) => s.up && !s.down)).toBe(true);
    expect(states.some((s) => s.up && s.down)).toBe(true);
    expect(states.some((s) => !s.up && !s.down)).toBe(true);
  });

  test('un botón deshabilitado no recibe el foco con el teclado', async ({ page }) => {
    await open(page);
    const disabled = groups(page).locator('button:disabled').first();
    await expect(disabled).toBeDisabled();
    const focused = await sequence(indices(TAB_LIMIT), async () => {
      await page.keyboard.press('Tab');
      return page.evaluate(() => (document.activeElement as HTMLButtonElement | null)?.disabled === true);
    });
    expect(focused.some(Boolean)).toBe(false);
  });

  // Sin JavaScript: el navegador envía el formulario con el botón pulsado (name=quantity, value=N). Se toma el HTML real del
  // componente de la muestra y se envía desde una página con JavaScript desactivado.
  test('SIN JavaScript, cada botón envía name=quantity con la cantidad ∓ 1 (envío nativo del formulario)', async ({ page, browser }) => {
    await open(page);
    const html = await groups(page).first().evaluate((el) => el.outerHTML);
    const quantity = Number(await groups(page).first().locator('output').innerText());
    const context = await browser.newContext({ javaScriptEnabled: false });
    const plain = await context.newPage();
    const bodies: string[] = [];
    await plain.route(POST_URL, async (route) => {
      bodies.push(route.request().postData() ?? '');
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<p>ok</p>' });
    });
    const send = async (name: string): Promise<void> => {
      await plain.setContent(`<form method="post" action="${POST_URL}">${html}</form>`);
      await Promise.all([plain.waitForRequest(POST_URL), plain.getByRole('button', { name }).click()]);
    };
    await send('Disminuir cantidad');
    await send('Aumentar cantidad');
    await context.close();
    expect(bodies).toEqual([`quantity=${String(quantity - ONE)}`, `quantity=${String(quantity + ONE)}`]);
  });

  test('SIN JavaScript, un botón deshabilitado no envía nada', async ({ page, browser }) => {
    await open(page);
    const html = await groups(page).locator('xpath=ancestor-or-self::*[@role="group"]').filter({ has: page.locator('button:disabled') }).first().evaluate((el) => el.outerHTML);
    const context = await browser.newContext({ javaScriptEnabled: false });
    const plain = await context.newPage();
    const bodies: string[] = [];
    await plain.route(POST_URL, async (route) => {
      bodies.push(route.request().postData() ?? '');
      await route.fulfill({ status: 200, contentType: 'text/html', body: '<p>ok</p>' });
    });
    await plain.setContent(`<form method="post" action="${POST_URL}">${html}</form>`);
    const disabled = plain.locator('button:disabled').first();
    await expect(disabled).toBeDisabled();
    await disabled.click({ force: true, timeout: 2000 }).catch(() => undefined);
    await plain.waitForTimeout(300);
    await context.close();
    expect(bodies).toEqual([]);
  });
});

test.describe('OrderSummary, OrderLineMini y AddressBlock', () => {
  test('OrderSummary: un solo título, filas con importes en formato es-PE y el enlace «Ir al pago» después del total', async ({ page }) => {
    await open(page);
    const summary = main(page).getByRole('heading', { name: 'Resumen del pedido' });
    await expect(summary).toHaveCount(ONE);
    const info = await summary.evaluate((h) => {
      const box = h.parentElement as HTMLElement;
      const scope = [box, box.parentElement as HTMLElement].find((n) => n.querySelector('a[href="/checkout"]')) ?? box;
      const text = (scope.textContent ?? '').replace(/\s+/g, ' ');
      return { text, headings: scope.querySelectorAll('h1,h2,h3,h4,h5,h6').length, link: text.indexOf('Ir al pago'), total: text.indexOf('Total') };
    });
    expect(info.headings).toBe(ONE);
    expect(info.text).toMatch(/S\/\s?196,500/);
    expect(info.total).toBeGreaterThan(-ONE);
    expect(info.link).toBeGreaterThan(info.total);
  });

  test('«Ir al pago» es un enlace de verdad (rol link) a /checkout', async ({ page }) => {
    await open(page);
    await expect(main(page).getByRole('link', { name: 'Ir al pago' })).toHaveAttribute('href', '/checkout');
  });

  test('OrderLineMini sin imagen: bloque con role="img" y «Sin imagen de {nombre}»', async ({ page }) => {
    await open(page);
    await expect(main(page).getByRole('img', { name: 'Sin imagen de Tourbillon Classique' })).toBeVisible();
  });

  test('OrderLineMini: los tamaños 50, 60 y 96 se respetan (el bloque sin imagen mide lo pedido)', async ({ page }) => {
    await open(page);
    const sizes = await sequence(['Tourbillon Classique', 'Perpetual Moon Phase', 'Calibre 96'], (name) =>
      main(page).getByRole('img', { name: `Sin imagen de ${name}` }).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.width), Math.round(r.height)];
      }),
    );
    expect(sizes).toEqual([[50, 50], [60, 60], [96, 96]]);
  });

  test('AddressBlock: ambas modalidades (envío a domicilio y recojo en tienda) con su método y datos', async ({ page }) => {
    await open(page);
    const text = ((await main(page).innerText()) ?? '').replace(/\s+/g, ' ');
    ['Envío a domicilio', 'Recojo en tienda', 'Carlos Mendoza', 'Av. Santa Cruz 850', 'Boutique Valmont', 'Lun a sáb, 10:00 a 19:00'].forEach((t) => expect(text).toContain(t));
    expect(await main(page).locator('dl').count()).toBeGreaterThanOrEqual(TWO);
  });
});

test.describe('contraste, teclado y estilo', () => {
  test('todo texto visible de la muestra alcanza 4,5:1 sobre su fondo efectivo (los inactivos están exentos)', async ({ page }) => {
    test.setTimeout(SLOW);
    await open(page);
    await page.evaluate((mark) => {
      document.querySelectorAll('main *').forEach((e) => {
        const hasText = (e.textContent ?? '').trim() !== '';
        if (e.children.length === 0 && hasText && !e.closest('[aria-disabled="true"], [aria-hidden="true"], svg, del, button:disabled')) e.setAttribute(mark, 'true');
      });
    }, MARK);
    const leaves = await all(page.locator(`[${MARK}]`));
    expect(leaves.length, 'la muestra debería tener texto que medir').toBeGreaterThan(NONE);
    const reports = await sequence(leaves, async (loc) => ({ label: ((await loc.textContent()) ?? '').trim().slice(0, 30), ratio: (await textContrast(loc)).ratio }));
    expect(reports.filter((r) => r.ratio < MIN_TEXT_CONTRAST).map((r) => `"${r.label}" ${String(r.ratio)}`)).toEqual([]);
  });

  test('el amarillo solo se usa como relleno: ningún texto de la muestra es amarillo sobre fondo claro', async ({ page }) => {
    await open(page);
    const offenders = await page.evaluate(() =>
      [...document.querySelectorAll('main *')]
        .filter((e) => e.children.length === 0 && (e.textContent ?? '').trim() !== '' && getComputedStyle(e).color === 'rgb(255, 217, 0)')
        .map((e) => `${e.tagName.toLowerCase()} "${(e.textContent ?? '').trim()}"`),
    );
    expect(offenders).toEqual([]);
  });

  test('Tab recorre los controles activos de la muestra y cada parada tiene anillo de foco de 2 px con separación', async ({ page }) => {
    test.setTimeout(SLOW);
    await open(page);
    const stops = await sequence(indices(TAB_LIMIT), async () => {
      await page.keyboard.press('Tab');
      return page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || !el.closest('main')) return null;
        const s = getComputedStyle(el);
        return { who: `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`, w: parseFloat(s.outlineWidth), style: s.outlineStyle, offset: parseFloat(s.outlineOffset) };
      });
    });
    const seen = stops.filter((s): s is NonNullable<typeof s> => s !== null);
    expect(seen.length).toBeGreaterThanOrEqual(THREE);
    expect(seen.filter((s) => s.style === 'none' || s.w < FOCUS_RING_MIN || s.offset < FOCUS_RING_MIN).map((s) => s.who)).toEqual([]);
  });

  test('ninguna superficie dibuja sombra (BRIEF §4: planas con borde)', async ({ page }) => {
    await open(page);
    const shadows = await page.evaluate(() =>
      [...document.querySelectorAll('main *')].filter((e) => getComputedStyle(e).boxShadow !== 'none').map((e) => `${e.tagName.toLowerCase()}.${e.className.toString()}`),
    );
    expect(shadows).toEqual([]);
  });

  test('animaciones: con prefers-reduced-motion no hay transiciones en la muestra', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const moving = await page.evaluate(() =>
      [...document.querySelectorAll('main *')]
        .filter((e) => {
          const s = getComputedStyle(e);
          return s.transitionDuration.split(',').some((d) => parseFloat(d) > 0.01) || s.animationName !== 'none';
        })
        .map((e) => `${e.tagName.toLowerCase()}.${e.className.toString()}`),
    );
    expect(moving).toEqual([]);
  });
});
