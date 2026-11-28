import type { Page } from '@playwright/test';

/** Recoge errores de consola y de página desde que se llama; sin PII ni cuerpos de respuesta. */
export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/** Recoge las URL pedidas a hosts distintos del sitio (p. ej. fuentes de Google). */
export function collectExternalRequests(page: Page, ownOrigin = `http://localhost:${process.env.E2E_PORT ?? '4321'}`): string[] {
  const external: string[] = [];
  page.on('request', (r) => {
    const url = r.url();
    if (/^https?:/.test(url) && new URL(url).origin !== ownOrigin) external.push(url);
  });
  return external;
}

/**
 * T-134 · en < 800 px la barra de filtros va en un `<details>` cerrado sin filtros activos; en escritorio el resumen
 * está oculto y la barra siempre se ve. Abre el resumen solo si es visible y el plegable sigue cerrado.
 */
export async function openFilters(page: Page): Promise<void> {
  const details = page.locator('details:has(form)').first();
  const summary = details.locator('summary').first();
  if ((await summary.isVisible()) && !(await details.evaluate((d) => (d as HTMLDetailsElement).open))) await summary.click();
}

/** Nombres accesibles permitidos en los botones de la ficha desde T-062: comprar (o «Agotado», deshabilitado) y el corazón de deseos. */
const FICHA_BUTTONS = ['Añadir al carrito', 'Agotado', 'Guardar en lista de deseos', 'Quitar de la lista de deseos'];

/**
 * T-157 · la ficha solo puede tener los botones de T-062 (a lo sumo uno de compra y un corazón) y ningún control de stock o cantidad:
 * cualquier otro botón, un campo numérico o un spinbutton hace fallar la prueba.
 */
export async function expectOnlyT062Buttons(page: Page): Promise<void> {
  const names = await page
    .locator('main button')
    .evaluateAll((els) => els.map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()));
  const unexpected = names.filter((n) => !FICHA_BUTTONS.includes(n));
  if (unexpected.length > 0) throw new Error(`botones no permitidos en la ficha: ${JSON.stringify(unexpected)}`);
  const buy = names.filter((n) => n === 'Añadir al carrito' || n === 'Agotado');
  const hearts = names.filter((n) => n.endsWith('lista de deseos'));
  if (buy.length > 1 || hearts.length > 1) throw new Error(`botones repetidos en la ficha: ${JSON.stringify(names)}`);
  const quantityControls = await page.locator('main input[type="number"], main [role="spinbutton"], main input[name="quantity"], main input[name="stock"]').count();
  if (quantityControls > 0) throw new Error('la ficha no debe tener controles de cantidad ni de stock');
}
