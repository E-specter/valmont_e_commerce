import { describe, expect, test } from 'vitest';
import AdminLayout from '../../src/layouts/AdminLayout.astro';
import AuthLayout from '../../src/layouts/AuthLayout.astro';
import StoreLayout from '../../src/layouts/StoreLayout.astro';
import { renderAstro, renderDocument, parseHtml } from '../helpers/render';

// T-189 · CA-ASSISTANT-38 (SPEC §11.1): `StoreLayout` incluye `<valmont-assistant>` (`assistant` por defecto true, `assistantProduct` opcional);
// `AuthLayout` y `AdminLayout` no lo incluyen. Container API (entorno node).
const NONE = 0;
const ONE = 1;
const HOSTILE = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
const PRODUCT = { slug: 'valmont-aurora-40', name: 'Valmont Aurora 40' };
const store = (props: Record<string, unknown> = {}): Promise<Document> =>
  renderDocument(StoreLayout, { props: { title: 'Valmont', ...props }, slots: { default: '<h1>Contenido</h1>' } });
const widgets = (doc: Document): Element[] => [...doc.querySelectorAll('valmont-assistant')];

describe('CA-ASSISTANT-38 · StoreLayout incluye el widget', () => {
  test('por defecto hay exactamente un <valmont-assistant> con su lanzador, fuera de main', async () => {
    const doc = await store();
    expect(widgets(doc).length).toBe(ONE);
    expect(doc.querySelector('main valmont-assistant'), 'el widget no va dentro de main').toBeNull();
    expect(widgets(doc)[NONE].querySelector('button[aria-expanded]')).not.toBeNull();
  });

  test('assistant={false} lo quita de la página', async () => {
    expect(widgets(await store({ assistant: false })).length).toBe(NONE);
  });

  test('assistant={true} explícito lo incluye', async () => {
    expect(widgets(await store({ assistant: true })).length).toBe(ONE);
  });

  test.each(['full', 'compact'])('con headerVariant=%s (portada y checkout) lo incluye', async (headerVariant) => {
    expect(widgets(await store({ headerVariant })).length).toBe(ONE);
  });

  test('sin assistantProduct no hay datos de producto en el elemento', async () => {
    const el = widgets(await store())[NONE];
    expect(el.getAttribute('data-product-slug')).toBeNull();
    expect(el.getAttribute('data-product-name')).toBeNull();
  });

  test('assistantProduct pasa el slug y el nombre al elemento (atributos) y el nombre hostil se escapa', async () => {
    const el = widgets(await store({ assistantProduct: PRODUCT }))[NONE];
    expect(el.getAttribute('data-product-slug')).toBe(PRODUCT.slug);
    expect(el.getAttribute('data-product-name')).toBe(PRODUCT.name);
    const html = await renderAstro(StoreLayout, { props: { title: 'Valmont', assistantProduct: { slug: PRODUCT.slug, name: HOSTILE } }, slots: { default: '<h1>x</h1>' } });
    const doc = parseHtml(html);
    expect(doc.querySelectorAll('img[onerror]').length).toBe(NONE);
    expect(widgets(doc)[NONE].getAttribute('data-product-name')).toBe(HOSTILE);
    expect(doc.querySelectorAll('script').length, 'ningún <script> inyectado por el nombre').toBe(doc.querySelectorAll('script[src], script[type="module"]').length);
  });

  test('el enlace «Saltar al contenido» sigue siendo el primer elemento enfocable (el widget va después)', async () => {
    const doc = await store();
    const first = doc.body.querySelector('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    expect(first?.textContent).toContain('Saltar al contenido');
  });

  test('el marcado del widget es el mismo para cualquier visitante (no depende de la sesión)', async () => {
    const outer = (doc: Document): string => widgets(doc)[NONE].outerHTML;
    expect(outer(await store())).toBe(outer(await store()));
  });
});

describe('CA-ASSISTANT-38 · AuthLayout y AdminLayout no lo incluyen', () => {
  test.each(['login', 'register'] as const)('AuthLayout (%s) no tiene el widget', async (variant) => {
    const doc = await renderDocument(AuthLayout, { props: { title: 'Ingresar', variant }, slots: { default: '<h1>Formulario</h1>' } });
    expect(widgets(doc).length).toBe(NONE);
    expect(doc.querySelector('[data-launcher], .vmw-launcher')).toBeNull();
  });

  test('AdminLayout no tiene el widget', async () => {
    const doc = await renderDocument(AdminLayout, { props: { title: 'Panel', section: 'panel', userName: 'Ana Torres' }, slots: { default: '<h1>Panel</h1>' } });
    expect(widgets(doc).length).toBe(NONE);
  });

  test('AdminLayout mínimo (sin menú) tampoco', async () => {
    const doc = await renderDocument(AdminLayout, { props: { title: 'Sin permiso', minimal: true }, slots: { default: '<h1>x</h1>' } });
    expect(widgets(doc).length).toBe(NONE);
  });
});
