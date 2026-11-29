import { describe, expect, test } from 'vitest';
import AssistantEntry from '../../src/components/assistant/AssistantEntry.astro';
import { parseHtml, renderAstro } from '../helpers/render';
import { HOSTILE, NONE, ONE, controlsIn, nameOf } from '../helpers/t190';

// T-190 · firma pública (STATUS «T-190»): `components/assistant/AssistantEntry.astro` con `mode?: AssistantMode`, `panel?: 'tastes'`,
// `label: string`, `productSlug?: string`. Container API (entorno node). El clic → `valmont:assistant:open` se prueba en el E2E.
// Aquí: el marcado es un control con el nombre dado, distinto para cada modo, panel y producto, y seguro ante textos hostiles.
const SLUG = 'valmont-aurora-40';
const render = (props: Record<string, unknown>): Promise<string> => renderAstro(AssistantEntry, { props });
const controlsOf = (html: string): Element[] => controlsIn(parseHtml(`<main>${html}</main>`));

describe('AssistantEntry · marcado', () => {
  test('pinta un único control (enlace o botón) cuyo nombre accesible es la etiqueta', async () => {
    const found = controlsOf(await render({ label: 'Mis pedidos', mode: 'order' }));
    expect(found).toHaveLength(ONE);
    expect(nameOf(found[NONE])).toContain('Mis pedidos');
  });

  test('un enlace trae un destino interno para quien navega sin JavaScript', async () => {
    const [control] = controlsOf(await render({ label: 'Recomendaciones', mode: 'recommendations' }));
    if (control.tagName === 'A') expect(control.getAttribute('href') ?? '').toMatch(/^\/(?!\/)/);
    else expect(control.tagName).toBe('BUTTON');
  });

  test.each([['product'], ['order'], ['recommendations']])('el modo «%s» queda en el marcado (cada modo da un marcado distinto)', async (mode) => {
    const html = await render({ label: 'Acceso', mode });
    expect(html).toContain(mode);
    const others = ['product', 'order', 'recommendations'].filter((m) => m !== mode);
    for (const other of others) expect(await render({ label: 'Acceso', mode: other })).not.toBe(html);
  });

  test('«panel» tastes queda en el marcado y lo distingue de una entrada sin panel', async () => {
    const withPanel = await render({ label: 'Mis gustos', panel: 'tastes' });
    expect(withPanel).toContain('tastes');
    expect(await render({ label: 'Mis gustos' })).not.toBe(withPanel);
  });

  test('«productSlug» válido queda en el marcado y distingue una ficha de otra', async () => {
    const html = await render({ label: 'Preguntar', mode: 'product', productSlug: SLUG });
    expect(html).toContain(SLUG);
    expect(await render({ label: 'Preguntar', mode: 'product', productSlug: 'otro-reloj' })).not.toBe(html);
  });
});

describe('AssistantEntry · seguridad (R11)', () => {
  test('una etiqueta hostil se escapa: es texto, no elementos ni scripts', async () => {
    const html = await render({ label: HOSTILE, mode: 'product' });
    const doc = parseHtml(`<main>${html}</main>`);
    expect(doc.querySelectorAll('img[onerror], [onerror]')).toHaveLength(NONE);
    expect(doc.querySelectorAll('script:not([src]):not([type="module"])').length).toBe(doc.querySelectorAll('script[type="application/json"]').length);
  });

  test.each([[HOSTILE], ['../admin Bad Slug'], ['a" onclick="window.__xss=1'], ['javascript:alert(1)']])('un productSlug no válido (%s) no abre un hueco en el marcado', async (productSlug) => {
    const html = await render({ label: 'Preguntar', mode: 'product', productSlug });
    const doc = parseHtml(`<main>${html}</main>`);
    expect(doc.querySelectorAll('[onclick], [onerror], img')).toHaveLength(NONE);
    expect(controlsOf(html)).toHaveLength(ONE);
    expect(html).not.toMatch(/href="javascript:/i);
  });
});
