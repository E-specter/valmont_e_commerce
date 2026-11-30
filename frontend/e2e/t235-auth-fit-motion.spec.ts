import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

// T-235 · páginas de acceso (/ingresar, /registro, y por AuthLayout /recuperar y /nueva-contrasena):
//  1) caben en la ventana visible SIN desplazamiento (scrollHeight <= innerHeight) en escritorio y en móvil;
//  2) el arte relojero (figure.art) se anima (BRIEF §5), se pausa con un botón (WCAG 2.2.2) y respeta prefers-reduced-motion.
// Páginas anónimas: no hace falta sesión ni datos. Los envíos vacíos se validan en el servidor de la página (422), sin llamar a Supabase.
// Solo el proyecto «desktop»: cada caso fija su propio tamaño de ventana.
const NONE = 0;
const UNPROCESSABLE = 422;
const TAB_LIMIT = 30;
const SETTLE_TIMEOUT = 10_000;
const CLS_WINDOW_MS = 2500;
const CLS_MAX = 0.01;
const SETTLE_MS = 300;
const TABLET_FROM = 800;
const MIN_TARGET = 24; // WCAG 2.5.8
const W_1280 = 1280;
const W_1366 = 1366;
const W_1440 = 1440;
const W_1920 = 1920;
const W_360 = 360;
const W_390 = 390;
const H_720 = 720;
const H_740 = 740;
const H_768 = 768;
const H_800 = 800;
const H_844 = 844;
const H_900 = 900;
const H_1080 = 1080;
const DESKTOP_SIZES = [
  { width: W_1280, height: H_720 },
  { width: W_1366, height: H_768 },
  { width: W_1440, height: H_900 },
  { width: W_1920, height: H_1080 },
];
const MOBILE_SIZES = [
  { width: W_360, height: H_740 },
  { width: W_390, height: H_844 },
];
const DESKTOP = { width: W_1280, height: H_800 };
const PAUSE_NAME = 'Pausar animación';
// Solo se animan propiedades que no provocan maquetación (CLS = 0): transform/opacity y sus formas individuales.
const COMPOSITOR_PROPS = new Set(['transform', 'opacity', 'rotate', 'scale', 'translate', 'offset', 'easing', 'composite', 'computedOffset']);

type Entry = { name: string; path: string; submit?: string; variant?: 'movement' | 'mainspring' };
const LOGIN: Entry = { name: 'ingreso', path: '/ingresar', submit: 'Ingresar', variant: 'movement' };
const REGISTER: Entry = { name: 'registro', path: '/registro', submit: 'Crear cuenta', variant: 'mainspring' };
const RECOVER: Entry = { name: 'recuperar', path: '/recuperar' };

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'cada caso fija su propio tamaño; se ejecuta una vez');
});

async function open(page: Page, path: string, size = DESKTOP): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}

/** Envía el formulario vacío y espera la respuesta 422 de la propia página (errores bajo los campos). */
async function submitEmpty(page: Page, entry: Entry): Promise<void> {
  const isPost = (r: { request: () => { method: () => string }; url: () => string }): boolean =>
    r.request().method() === 'POST' && new URL(r.url()).pathname === entry.path;
  const [res] = await Promise.all([
    page.waitForResponse(isPost),
    page.getByRole('button', { name: entry.submit!, exact: true }).click(),
  ]);
  expect(res.status()).toBe(UNPROCESSABLE);
  await expect(page.getByRole('alert').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Pulsa Tab hasta que el foco llega a `target` (o se agotan los intentos). */
async function tabTo(page: Page, target: Locator, left: number): Promise<boolean> {
  if (left === NONE) return false;
  await page.keyboard.press('Tab');
  return (await target.evaluate((el) => el === document.activeElement)) || tabTo(page, target, left - 1);
}

const overflow = (page: Page): Promise<{ scrollHeight: number; innerHeight: number }> =>
  page.evaluate(() => ({ scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight }));

async function expectFits(page: Page, label: string): Promise<void> {
  const { scrollHeight, innerHeight } = await overflow(page);
  expect(scrollHeight, `${label}: scrollHeight ${scrollHeight} > innerHeight ${innerHeight}`).toBeLessThanOrEqual(innerHeight);
  // «Cabe» no puede lograrse recortando (overflow: clip/hidden): todo lo visible de la página debe quedar dentro de la ventana.
  const clipped = await page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll('.auth *').forEach((el) => {
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (style.display === 'none' || style.visibility === 'hidden' || (r.width === 0 && r.height === 0)) return;
      if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') return;
      if (r.bottom > window.innerHeight + 1 || r.top < -1 || r.right > window.innerWidth + 1 || r.left < -1) {
        out.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} (top ${Math.round(r.top)}, bottom ${Math.round(r.bottom)}, right ${Math.round(r.right)})`);
      }
    });
    // Contenedores con desplazamiento interno = recorte disfrazado.
    document.querySelectorAll('.auth, .auth *').forEach((el) => {
      const style = getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1) out.push(`scroll interno en ${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
    });
    return out;
  });
  expect(clipped, `${label}: elementos fuera de la ventana o recortados`).toEqual([]);
}

const figure = (page: Page): Locator => page.locator('figure.art[data-variant]');
const toggle = (page: Page): Locator => page.locator('button[data-art-toggle]');

/** Animaciones (CSS o Web Animations) de la figura y de todos sus descendientes. */
const animations = (page: Page): Promise<{ count: number; states: string[]; props: string[] }> =>
  figure(page).evaluate((el) => {
    const list = el.getAnimations({ subtree: true });
    const props = new Set<string>();
    // Solo las continuas (iterations = Infinity): son las que cuestan en cada fotograma. La entrada puntual (draw, 400 ms) no cuenta.
    list.filter((a) => a.effect?.getComputedTiming().iterations === Infinity).forEach((a) => {
      const keyframes = (a.effect as KeyframeEffect | null)?.getKeyframes?.() ?? [];
      keyframes.forEach((k) => Object.keys(k).forEach((p) => props.add(p)));
    });
    return { count: list.length, states: list.map((a) => a.playState), props: [...props] };
  });

// ---------------------------------------------------------------------------------------------------------------------
// 1 · Sin desplazamiento
// ---------------------------------------------------------------------------------------------------------------------
test.describe('T-235 · sin scroll en escritorio', () => {
  DESKTOP_SIZES.forEach((size) => {
    const tag = `${size.width}x${size.height}`;
    [LOGIN, REGISTER].forEach((entry) => {
      test(`${entry.name} ${tag} · estado inicial cabe sin desplazamiento`, async ({ page }) => {
        await open(page, entry.path, size);
        await expectFits(page, `${entry.name} ${tag} inicial`);
      });

      test(`${entry.name} ${tag} · con errores de validación (envío vacío) sigue sin desplazamiento`, async ({ page }) => {
        await open(page, entry.path, size);
        await submitEmpty(page, entry);
        await expectFits(page, `${entry.name} ${tag} con errores`);
      });
    });

    test(`recuperar ${tag} · estado inicial cabe sin desplazamiento`, async ({ page }) => {
      await open(page, RECOVER.path, size);
      await expectFits(page, `recuperar ${tag}`);
    });
  });

  test('ingreso 1280x720 · correo mal formado (422) tampoco desplaza', async ({ page }) => {
    await open(page, LOGIN.path, DESKTOP_SIZES[NONE]!);
    await page.locator('input[autocomplete="email"]').fill('ana-sin-arroba');
    await page.locator('input[autocomplete="current-password"]').fill('x');
    await submitEmpty(page, LOGIN);
    await expectFits(page, 'ingreso 1280x720 correo inválido');
  });
});

test.describe('T-235 · sin scroll en móvil (arte oculto)', () => {
  MOBILE_SIZES.forEach((size) => {
    const tag = `${size.width}x${size.height}`;
    [LOGIN, RECOVER, REGISTER].forEach((entry) => {
      test(`${entry.name} ${tag} · estado inicial cabe sin desplazamiento y el arte no se ve`, async ({ page }) => {
        await open(page, entry.path, size);
        await expectFits(page, `${entry.name} ${tag}`);
        await expect(figure(page)).toBeHidden();
        await expect(toggle(page)).toBeHidden();
      });
    });
  });

  test('registro 360x740 con errores · informativo (no falla)', async ({ page }, testInfo) => {
    await open(page, REGISTER.path, MOBILE_SIZES[NONE]!);
    await submitEmpty(page, REGISTER);
    const { scrollHeight, innerHeight } = await overflow(page);
    testInfo.annotations.push({ type: 'info', description: `registro 360x740 con errores: scrollHeight=${scrollHeight}, innerHeight=${innerHeight}` });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 2 · Arte animado, pausa y reduced-motion
// ---------------------------------------------------------------------------------------------------------------------
test.describe('T-235 · arte animado', () => {
  [LOGIN, REGISTER].forEach((entry) => {
    test(`${entry.name} · figura decorativa aria-hidden, variante ${entry.variant}, en marcha y con animaciones activas`, async ({ page }) => {
      await open(page, entry.path);
      const fig = figure(page);
      await expect(fig).toBeVisible();
      await expect(fig).toHaveAttribute('data-variant', entry.variant!);
      await expect(fig).toHaveAttribute('aria-hidden', 'true');
      await expect(fig).toHaveAttribute('data-motion', 'running');
      await expect.poll(async () => (await animations(page)).count, { timeout: SETTLE_TIMEOUT }).toBeGreaterThan(NONE);
      const { states } = await animations(page);
      expect(states.every((s) => s === 'running'), `estados: ${states.join(',')}`).toBe(true);
    });

    test(`${entry.name} · las animaciones continuas solo animan transform/opacity (sin CLS ni repintado de maquetación)`, async ({ page }) => {
      await open(page, entry.path);
      await expect.poll(async () => (await animations(page)).count, { timeout: SETTLE_TIMEOUT }).toBeGreaterThan(NONE);
      const { props } = await animations(page);
      expect(props.filter((p) => !COMPOSITOR_PROPS.has(p)), `propiedades animadas: ${props.join(',')}`).toEqual([]);
    });

    test(`${entry.name} · botón de pausa visible, fuera de la figura aria-hidden, con nombre «${PAUSE_NAME}» y aria-pressed="false"`, async ({ page }) => {
      await open(page, entry.path);
      const btn = toggle(page);
      await expect(btn).toBeVisible();
      await expect(btn).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByRole('button', { name: PAUSE_NAME })).toHaveCount(1);
      expect(await btn.evaluate((el) => el.closest('[aria-hidden="true"]') === null), 'el botón no puede estar dentro de un aria-hidden').toBe(true);
      const box = await btn.boundingBox();
      expect(box?.width ?? NONE).toBeGreaterThanOrEqual(MIN_TARGET);
      expect(box?.height ?? NONE).toBeGreaterThanOrEqual(24);
    });

    test(`${entry.name} · clic pausa todas las animaciones y otro clic las reanuda`, async ({ page }) => {
      await open(page, entry.path);
      await expect.poll(async () => (await animations(page)).count, { timeout: SETTLE_TIMEOUT }).toBeGreaterThan(NONE);
      const btn = toggle(page);

      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      await expect(figure(page)).toHaveAttribute('data-motion', 'paused');
      const paused = await animations(page);
      expect(paused.count).toBeGreaterThan(NONE);
      expect(paused.states.every((s) => s === 'paused'), `estados: ${paused.states.join(',')}`).toBe(true);

      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'false');
      await expect(figure(page)).toHaveAttribute('data-motion', 'running');
      const running = await animations(page);
      expect(running.states.every((s) => s === 'running'), `estados: ${running.states.join(',')}`).toBe(true);
    });

    test(`${entry.name} · pausar no desplaza ni cambia la altura de la página`, async ({ page }) => {
      await open(page, entry.path, DESKTOP_SIZES[NONE]!);
      await toggle(page).click();
      await expectFits(page, `${entry.name} pausado`);
    });
  });

  test('ingreso · el botón se opera con el teclado (Tab, Enter pausa, Espacio reanuda) y muestra foco visible', async ({ page }) => {
    await open(page, LOGIN.path);
    const btn = toggle(page);
    const reached = await tabTo(page, btn, TAB_LIMIT);
    expect(reached, 'el botón de pausa debe ser alcanzable con Tab').toBe(true);

    const ring = await btn.evaluate((el) => {
      const s = getComputedStyle(el);
      return { focusVisible: el.matches(':focus-visible'), outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, shadow: s.boxShadow !== 'none' };
    });
    expect(ring.focusVisible).toBe(true);
    expect(ring.outline || ring.shadow, 'indicador de foco visible (anillo)').toBe(true);

    await page.keyboard.press('Enter');
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await expect(figure(page)).toHaveAttribute('data-motion', 'paused');
    expect((await animations(page)).states.every((s) => s === 'paused')).toBe(true);

    await page.keyboard.press('Space');
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await expect(figure(page)).toHaveAttribute('data-motion', 'running');
  });

  test('recuperar · si lleva arte, también está animado y tiene su botón de pausa (AuthLayout compartido)', async ({ page }) => {
    await open(page, RECOVER.path);
    await expect(figure(page)).toHaveAttribute('data-motion', 'running');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('T-235 · prefers-reduced-motion: reduce', () => {
  [LOGIN, REGISTER].forEach((entry) => {
    test(`${entry.name} · sin animaciones activas y sin botón de pausa`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, entry.path);
      await expect(figure(page)).toBeVisible();
      const { states } = await animations(page);
      expect(states.filter((s) => s === 'running'), `animaciones en marcha: ${states.join(',')}`).toEqual([]);
      await expect(toggle(page)).toBeHidden();
    });
  });

  test('ingreso · reduced-motion mantiene el diseño sin desplazamiento', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, LOGIN.path, DESKTOP_SIZES[NONE]!);
    await expectFits(page, 'ingreso reduced-motion');
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 3 · Sin regresiones de accesibilidad con la animación (axe WCAG 2.2 AA), en marcha y en pausa
// ---------------------------------------------------------------------------------------------------------------------
test.describe('T-235 · axe con el arte animado', () => {
  [LOGIN, REGISTER].forEach((entry) => {
    test(`${entry.name} · axe limpio en marcha, en pausa y con errores`, async ({ page }) => {
      await open(page, entry.path);
      await expectNoA11yViolations(page);
      await toggle(page).click();
      await expectNoA11yViolations(page);
      await submitEmpty(page, entry);
      await expectNoA11yViolations(page);
    });
  });

  [LOGIN, REGISTER, RECOVER].forEach((entry) => {
    test(`${entry.name} · CLS ~ 0 al cargar, con el arte animándose y al pausar (T-208 no mide estas páginas)`, async ({ page }) => {
      await page.addInitScript(() => {
        (window as unknown as { __cls: number }).__cls = 0;
        new PerformanceObserver((list) => {
          list.getEntries().forEach((e) => {
            const shift = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
            if (!shift.hadRecentInput) (window as unknown as { __cls: number }).__cls += shift.value;
          });
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await open(page, entry.path);
      await page.waitForTimeout(CLS_WINDOW_MS);
      if (await toggle(page).isVisible()) await toggle(page).click();
      await page.waitForTimeout(SETTLE_MS);
      const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
      expect(cls, `CLS ${cls}`).toBeLessThanOrEqual(CLS_MAX);
    });
  });

  test('recuperar · axe limpio con el arte en marcha y en pausa', async ({ page }) => {
    await open(page, RECOVER.path);
    await expectNoA11yViolations(page);
    await toggle(page).click();
    await expectNoA11yViolations(page);
  });

  test('el breakpoint del arte sigue siendo 800 px: a 799 px no hay arte ni botón; a 800 px sí', async ({ page }) => {
    await open(page, LOGIN.path, { width: TABLET_FROM - 1, height: H_900 });
    await expect(figure(page)).toBeHidden();
    await expect(toggle(page)).toBeHidden();
    await page.setViewportSize({ width: TABLET_FROM, height: H_900 });
    await expect(figure(page)).toBeVisible();
    await expect(toggle(page)).toBeVisible();
  });
});
