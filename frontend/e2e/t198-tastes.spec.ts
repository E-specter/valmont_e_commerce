import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { collectConsoleErrors } from './helpers/page';
import {
  AMOUNT_FIELD, AYUDAME, BORRAR, CENTS_FOR_15000_SOLES, CONFIRMAR, DIAMETER_LABEL, REJECTED, BORRAR_TODOS, BUDGET_CONFIRMED, BUDGET_LABEL, CAMBIAR, CANCELAR, CONFIRMADO, DEDUJIMOS, DIAMETER_CONFIRMED, EXPIRY_TIME, GUARDAR, INFERIDO, NONE, ONE, QUITAR, RESUME,
  SERVER_CHAT, SMALL, STYLE_INFERRED, STYLE_LABEL, YES_BORRAR, exportLink, mockAssistant, openTastes, openWidget, overflowX, rowControl, rowOf, smallTargets, widestChild, windowOf,
} from './helpers/t198';

// T-198 · CA-ASSISTANT-40 · E2E de «Mis gustos» y de «Retomaste tu último chat» (SPEC §11.5, §11.6, §11.8). Sin sesión real: el API del asistente se simula en el
// navegador con estado en memoria (helpers/t198.ts). Corre en escritorio (1280) y en móvil (375); los de 360 px cambian el viewport dentro de la prueba.
// Ejecutar con un puerto propio: `E2E_PORT=4351 npx playwright test e2e/t198-tastes.spec.ts` (los :4321 y :8000 son de la revisión manual).
const SLOW = 120_000;
test.describe.configure({ timeout: SLOW });

test.describe('CA-ASSISTANT-40 · Mis gustos desde el widget', () => {
  test('«Mis gustos» abre el panel con los gustos, su estado, la evidencia y la caducidad', async ({ page }) => {
    await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED] });
    const errors = collectConsoleErrors(page);
    await openTastes(page);
    await expect(rowOf(page, STYLE_LABEL)).toContainText(INFERIDO);
    await expect(rowOf(page, STYLE_LABEL)).toContainText(DEDUJIMOS);
    await expect(rowOf(page, STYLE_LABEL)).toContainText('Pediste algo refinado para cenas');
    await expect(rowOf(page, BUDGET_LABEL)).toContainText(CONFIRMADO);
    await expect(rowOf(page, BUDGET_LABEL)).not.toContainText(DEDUJIMOS);
    expect(errors).toEqual([]);
  });

  test('Cambiar: elegir otro estilo y Guardar envía PUT /taste/style {value:"modern"} y la fila queda confirmada', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED] });
    await openTastes(page);
    await rowControl(page, STYLE_LABEL, CAMBIAR).click();
    await windowOf(page).locator('input[type="radio"][value="modern"]').check({ force: true });
    await windowOf(page).getByRole('button', { name: GUARDAR }).click();
    await expect.poll(() => mock.calls.filter((c) => c.method === 'PUT')).toEqual([{ method: 'PUT', path: '/taste/style', body: { value: 'modern' } }]);
    await expect(rowOf(page, STYLE_LABEL)).toContainText(CONFIRMADO);
    await expect(rowOf(page, STYLE_LABEL)).not.toContainText(DEDUJIMOS);
    expect(mock.tastes().find((t) => t.key === 'style')?.value).toBe('modern');
  });

  test('Cambiar el presupuesto: 15000 soles viajan como 1500000 céntimos', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [BUDGET_CONFIRMED] });
    await openTastes(page);
    await rowControl(page, BUDGET_LABEL, CAMBIAR).click();
    await windowOf(page).getByRole('textbox', { name: AMOUNT_FIELD }).fill('15000');
    await windowOf(page).getByRole('button', { name: GUARDAR }).click();
    await expect.poll(() => mock.calls.filter((c) => c.method === 'PUT').map((c) => c.body)).toEqual([{ value: CENTS_FOR_15000_SOLES }]);
  });

  test('Cambiar con un valor inválido no llama al servidor y explica el rechazo', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [DIAMETER_CONFIRMED] });
    await openTastes(page);
    await rowControl(page, DIAMETER_LABEL, CAMBIAR).click();
    await windowOf(page).getByRole('spinbutton').fill('99');
    await windowOf(page).getByRole('button', { name: GUARDAR }).click();
    await expect(windowOf(page)).toContainText('20');
    expect(mock.calls.filter((c) => c.method === 'PUT')).toEqual([]);
  });

  test('Quitar: DELETE /taste/budget_max y la fila desaparece; la otra se queda', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED] });
    await openTastes(page);
    await rowControl(page, BUDGET_LABEL, QUITAR).click();
    await expect.poll(() => mock.calls.filter((c) => c.method === 'DELETE')).toEqual([{ method: 'DELETE', path: '/taste/budget_max', body: null }]);
    await expect(rowOf(page, BUDGET_LABEL)).toHaveCount(NONE);
    await expect(rowOf(page, STYLE_LABEL)).toHaveCount(ONE);
  });

  test('Quitar con el teclado (foco + Enter) funciona y el foco no se pierde en <body>', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED] });
    await openTastes(page);
    await rowControl(page, BUDGET_LABEL, QUITAR).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => mock.calls.filter((c) => c.method === 'DELETE').length).toBe(ONE);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('dialog') !== null)).toBe(true); // el foco se restituye tras repintar
  });

  // El nombre del archivo lo fija la cabecera Content-Disposition del servidor (SPEC §7.1): una descarga no pasa por page.route, así que aquí solo se comprueba el enlace.
  test('Exportar: el enlace nativo a /bff/assistant/taste/export inicia una descarga', async ({ page }) => {
    await mockAssistant(page, { tastes: [STYLE_INFERRED] });
    await openTastes(page);
    await expect(exportLink(page)).toHaveAttribute('href', '/bff/assistant/taste/export');
    const [download] = await Promise.all([page.waitForEvent('download'), exportLink(page).click()]);
    expect(download.url()).toContain("/bff/assistant/taste/export");
  });

  test('Borrar todos pide confirmación: Cancelar conserva los gustos y confirmar los borra (DELETE /taste) con la oferta «Ayúdame a elegir»', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED] });
    await openTastes(page);
    await windowOf(page).getByRole('button', { name: BORRAR_TODOS }).click();
    expect(mock.calls.filter((c) => c.method === 'DELETE')).toEqual([]);
    await windowOf(page).getByRole('button', { name: CANCELAR }).click();
    await expect(rowOf(page, STYLE_LABEL)).toHaveCount(ONE);
    expect(mock.calls.filter((c) => c.method === 'DELETE')).toEqual([]);
    await windowOf(page).getByRole('button', { name: BORRAR_TODOS }).click();
    await windowOf(page).getByRole('button', { name: YES_BORRAR }).click();
    await expect.poll(() => mock.calls.filter((c) => c.method === 'DELETE')).toEqual([{ method: 'DELETE', path: '/taste', body: null }]);
    await expect(windowOf(page).getByRole('listitem')).toHaveCount(NONE);
    await expect(windowOf(page).getByRole('button', { name: AYUDAME })).toBeVisible();
  });

  test('un 422 del servidor se muestra y el panel sigue usable (el reintento funciona)', async ({ page }) => {
    const mock = await mockAssistant(page, { tastes: [STYLE_INFERRED] });
    await openTastes(page);
    mock.failNextPut();
    await rowControl(page, STYLE_LABEL, CONFIRMAR).click();
    await expect(windowOf(page)).toContainText(REJECTED);
    await expect(rowOf(page, STYLE_LABEL)).toContainText(INFERIDO);
    await rowControl(page, STYLE_LABEL, CONFIRMAR).click();
    await expect(rowOf(page, STYLE_LABEL)).toContainText(CONFIRMADO);
  });
});

test.describe('CA-ASSISTANT-40 · accesibilidad y 360 px de «Mis gustos»', () => {
  test('axe (WCAG 2.2 AA): lista, editor, confirmación de borrado y panel vacío', async ({ page }) => {
    await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED, DIAMETER_CONFIRMED] });
    await openTastes(page);
    await expectNoA11yViolations(page);
    await rowControl(page, STYLE_LABEL, CAMBIAR).click();
    await expect(windowOf(page).getByRole('button', { name: GUARDAR })).toBeVisible();
    await expectNoA11yViolations(page);
    await windowOf(page).getByRole('button', { name: CANCELAR }).click();
    await windowOf(page).getByRole('button', { name: BORRAR_TODOS }).click();
    await expect(windowOf(page).getByRole('button', { name: YES_BORRAR })).toBeVisible();
    await expectNoA11yViolations(page);
    await windowOf(page).getByRole('button', { name: YES_BORRAR }).click();
    await expect(windowOf(page).getByRole('button', { name: AYUDAME })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('a 360 px la lista, el editor y la confirmación caben sin desbordar y con objetivos de 44 px', async ({ page }) => {
    await page.setViewportSize(SMALL);
    await mockAssistant(page, { tastes: [STYLE_INFERRED, BUDGET_CONFIRMED, DIAMETER_CONFIRMED] });
    await openTastes(page);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    expect(await widestChild(page), 'nada se sale de la ventana (lista)').toBeLessThanOrEqual(NONE);
    expect(await smallTargets(page), 'lista: controles por debajo de 44 px').toEqual([]);
    await rowControl(page, STYLE_LABEL, CAMBIAR).click();
    await expect(windowOf(page).getByRole('button', { name: GUARDAR })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    expect(await widestChild(page), 'nada se sale de la ventana (editor)').toBeLessThanOrEqual(NONE);
    expect(await smallTargets(page), 'editor: controles por debajo de 44 px').toEqual([]);
    await windowOf(page).getByRole('button', { name: CANCELAR }).click();
    await windowOf(page).getByRole('button', { name: BORRAR_TODOS }).click();
    await expect(windowOf(page).getByRole('button', { name: YES_BORRAR })).toBeVisible();
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    expect(await widestChild(page), 'nada se sale de la ventana (confirmación)').toBeLessThanOrEqual(NONE);
    expect(await smallTargets(page), 'confirmación: controles por debajo de 44 px').toEqual([]);
  });

  test('con prefers-reduced-motion el panel abre y cierra sin errores de consola', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockAssistant(page, { tastes: [STYLE_INFERRED] });
    const errors = collectConsoleErrors(page);
    await openTastes(page);
    await page.keyboard.press('Escape');
    await expect(windowOf(page)).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test.describe('CA-ASSISTANT-40 · «Retomaste tu último chat»', () => {
  test('con un chat del servidor más reciente que lo local aparece con la hora de caducidad en Lima y pasa axe', async ({ page }) => {
    await mockAssistant(page, { conversation: SERVER_CHAT });
    await openWidget(page);
    await expect(windowOf(page)).toContainText(RESUME);
    await expect(windowOf(page)).toContainText(EXPIRY_TIME);
    await expectNoA11yViolations(page);
  });

  test('a 360 px el aviso cabe sin desbordar', async ({ page }) => {
    await page.setViewportSize(SMALL);
    await mockAssistant(page, { conversation: SERVER_CHAT });
    await openWidget(page);
    await expect(windowOf(page)).toContainText(RESUME);
    expect(await overflowX(page)).toBeLessThanOrEqual(NONE);
    expect(await widestChild(page)).toBeLessThanOrEqual(NONE);
    expect(await smallTargets(page)).toEqual([]);
  });

  test('«Borrar» del aviso envía DELETE /conversation, el aviso desaparece y el historial local queda vacío', async ({ page }) => {
    const mock = await mockAssistant(page, { conversation: SERVER_CHAT });
    await openWidget(page);
    await expect(windowOf(page)).toContainText(RESUME);
    await windowOf(page).getByRole('log').getByRole('button', { name: BORRAR }).click();
    await expect.poll(() => mock.calls.filter((c) => c.method === 'DELETE' && c.path === '/conversation').length).toBe(ONE);
    await expect(windowOf(page)).not.toContainText(RESUME);
    const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('valmont.assistant.v1.')).map((k) => localStorage.getItem(k)));
    expect(stored.every((v) => v === null || JSON.parse(v).length === 0)).toBe(true);
  });

  test('sin conversación no aparece', async ({ page }) => {
    await mockAssistant(page, { conversation: null });
    await openWidget(page);
    await expect(windowOf(page)).not.toContainText(RESUME);
  });
});
