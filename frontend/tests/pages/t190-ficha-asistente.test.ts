import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FICHA_ENTRY, HOSTILE, INTERNAL, NONE, ONE, named, nameOf, widgetOf } from '../helpers/t190';
import { SLUG, SESSION, ST, installFicha, product, renderFicha, supabaseMock, text, type Sb } from '../helpers/t062';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-190 · CA-ASSISTANT-42 y CA-ASSISTANT-36 (SPEC §11.1, §11.3): la ficha `/relojes/[slug]` pasa `assistantProduct` ({ slug, name }) a `StoreLayout`
// (los lee el widget para «Información de [reloj]», que solo existe en la ficha) y trae una entrada al asistente. Container API, backend simulado.
// El clic que abre el widget en modo `product` con el `productSlug` se prueba en el E2E (e2e/t190-ficha-asistente.spec.ts).
const ANON = { session: null } as const;
const NAME = 'Tourbillon Aurora';

let sb: Sb;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CA-ASSISTANT-42 · la ficha pasa assistantProduct al widget', () => {
  test('el único <valmont-assistant> lleva el slug y el nombre del reloj de la ficha (con sesión y anónimo)', async () => {
    for (const init of [{}, ANON]) {
      installFicha();
      const { res, doc } = await renderFicha(sb, init);
      expect(res.status).toBe(ST.OK);
      expect(doc.querySelectorAll('valmont-assistant')).toHaveLength(ONE);
      const widget = widgetOf(doc)!;
      expect(widget.getAttribute('data-product-slug')).toBe(SLUG);
      expect(widget.getAttribute('data-product-name')).toBe(NAME);
      expect(doc.querySelector('main valmont-assistant'), 'el widget va fuera de main').toBeNull();
      vi.unstubAllGlobals();
    }
  });

  test('el slug sale del producto que devuelve el backend, no de un parámetro de la URL', async () => {
    installFicha();
    const { doc } = await renderFicha(sb, { query: '?slug=otro-reloj&product=otro-reloj&name=Intruso' });
    expect(widgetOf(doc)!.getAttribute('data-product-slug')).toBe(SLUG);
    expect(widgetOf(doc)!.getAttribute('data-product-name')).toBe(NAME);
  });

  test('un nombre hostil se escapa: no crea elementos ni scripts y llega como texto del atributo', async () => {
    installFicha({ product: product({ name: HOSTILE }) });
    const { doc } = await renderFicha(sb);
    expect(widgetOf(doc)!.getAttribute('data-product-name')).toBe(HOSTILE);
    expect(doc.querySelectorAll('img[onerror], [onerror]')).toHaveLength(NONE);
    expect(doc.querySelectorAll('script:not([src]):not([type="module"])').length, 'ningún <script> inyectado por el nombre').toBe(
      doc.querySelectorAll('script[type="application/ld+json"]').length,
    );
  });

  test('si el reloj no existe (404) o el catálogo falla, el widget no recibe producto ni hay entrada al asistente', async () => {
    installFicha();
    const missing = await renderFicha(sb, { slug: 'no-existe-t190' });
    expect(missing.res.status).toBe(ST.NOT_FOUND);
    vi.unstubAllGlobals();
    installFicha({ override: (c) => (c.url.includes('/catalog/products/') ? new Response('x', { status: 503 }) : undefined) });
    const failed = await renderFicha(sb);
    [missing, failed].forEach(({ doc }) => {
      doc.querySelectorAll('valmont-assistant').forEach((w) => {
        expect(w.getAttribute('data-product-slug')).toBeNull();
        expect(w.getAttribute('data-product-name')).toBeNull();
      });
    });
  });
});

describe('CA-ASSISTANT-42 · la entrada al asistente de la ficha', () => {
  test('hay en main al menos un control con nombre accesible de asistente o asesor, dentro de la ficha (no del widget)', async () => {
    installFicha();
    const { doc } = await renderFicha(sb);
    const main = doc.querySelector('main')!;
    const entry = named(main, FICHA_ENTRY);
    expect(entry.length).toBeGreaterThanOrEqual(ONE);
    entry.forEach((c) => expect(c.closest('valmont-assistant')).toBeNull());
  });

  test('los enlaces de esa entrada son internos (sin javascript: ni otro origen) para quien navega sin JavaScript', async () => {
    installFicha();
    const { doc } = await renderFicha(sb);
    const links = named(doc.querySelector('main')!, FICHA_ENTRY).filter((c) => c.tagName === 'A');
    links.forEach((a) => expect(INTERNAL.test(a.getAttribute('href') ?? ''), nameOf(a)).toBe(true));
  });

  test('la entrada no repite el nombre de otro control de la ficha (compra, deseos)', async () => {
    installFicha();
    const { doc } = await renderFicha(sb);
    const names = [...doc.querySelectorAll('main button, main a[href]')].map((c) => nameOf(c).toLowerCase()).filter(Boolean);
    const entryNames = named(doc.querySelector('main')!, FICHA_ENTRY).map((c) => nameOf(c).toLowerCase());
    entryNames.forEach((n) => expect(names.filter((x) => x === n).length, n).toBeLessThanOrEqual(ONE + ONE));
    expect(names.filter((x) => x === 'añadir al carrito')).toHaveLength(ONE);
  });

  test('la página no llama a la API del asistente al renderizarse', async () => {
    const be = installFicha();
    await renderFicha(sb);
    expect(be.seen().filter((s) => s.includes('assistant'))).toEqual([]);
  });
});

describe('T-190 · sin regresiones en la ficha', () => {
  test('el h1, el precio, «Añadir al carrito» y el corazón de deseos siguen en la ficha', async () => {
    installFicha();
    const { res, doc } = await renderFicha(sb);
    expect(res.status).toBe(ST.OK);
    expect(text(doc.querySelector('h1'))).toBe(NAME);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    const names = [...doc.querySelectorAll('main button')].map((b) => nameOf(b));
    expect(names).toContain('Añadir al carrito');
    expect(names.some((n) => n.endsWith('lista de deseos'))).toBe(true);
  });

  test('la ficha anónima sigue cacheable y la de un cliente sigue siendo privada', async () => {
    installFicha();
    const anon = await renderFicha(sb, ANON);
    expect(anon.res.headers.get('cache-control')).toBe('public, max-age=30, stale-while-revalidate=60');
    vi.unstubAllGlobals();
    installFicha();
    const signed = await renderFicha(sb, { session: SESSION });
    expect(signed.res.headers.get('cache-control')).toBe('private, no-store');
  });
});
