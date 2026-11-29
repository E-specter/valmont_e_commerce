// T-189 · globalSetup del proyecto `dom`: renderiza `ChatWidget.astro` con la Container API (en Node; happy-dom no puede) y entrega el HTML
// a las pruebas de isla con `inject('assistantHtml')`. Así el elemento `<valmont-assistant>` se prueba con el marcado REAL del componente.
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import type { TestProject } from 'vitest/node';

const ORIGIN = 'http://localhost:4321';
const PRODUCT = { slug: 'valmont-aurora-40', name: 'Valmont Aurora 40' };
const HOSTILE_NAME = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';

export type AssistantHtml = Record<'default' | 'product' | 'hostileProduct' | 'badSlugProduct' | 'checkout', string>;

declare module 'vitest' {
  export interface ProvidedContext {
    assistantHtml: AssistantHtml;
  }
}

export default async function setup(project: TestProject): Promise<void> {
  // El componente importa su isla (usa HTMLElement y customElements): en Node bastan estos sustitutos mínimos, solo para poder cargarlo.
  const g = globalThis as Record<string, unknown>;
  g.HTMLElement ??= class {};
  g.customElements ??= { get: () => undefined, define: () => undefined };
  // T-198: la isla de gustos engancha un escuchador en `document` al cargarse; en Node basta un sustituto sin efecto.
  g.document ??= { addEventListener: () => undefined, removeEventListener: () => undefined };
  const { default: ChatWidget } = await import('../../src/components/assistant/ChatWidget.astro');
  const container = await AstroContainer.create();
  const render = (props: Record<string, unknown>, path = '/'): Promise<string> =>
    container.renderToString(ChatWidget, { props, request: new Request(`${ORIGIN}${path}`) });
  const [base, product, hostileProduct, badSlugProduct, checkout] = await Promise.all([
    render({}),
    render({ product: PRODUCT }, '/relojes/valmont-aurora-40'),
    render({ product: { slug: PRODUCT.slug, name: HOSTILE_NAME } }),
    render({ product: { slug: '../admin Bad Slug', name: 'Reloj' } }),
    render({}, '/checkout'),
  ]);
  project.provide('assistantHtml', { default: base, product, hostileProduct, badSlugProduct, checkout });
}
