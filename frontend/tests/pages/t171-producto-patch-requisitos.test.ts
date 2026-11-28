import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import Editar from '../../src/pages/admin/productos/[product_id].astro';
import { MSG_PUBLISH_MISSING, MSG_STATE_CHANGED, MSG_UNAVAILABLE } from '../../src/lib/admin/messages';
import { FRONTEND, read } from '../helpers/css';
import { BEARER } from '../helpers/t129';
import { BACKEND_MSG, PRODUCT_ID, adminProduct, apiError, catalogBackend, setEntries, valueOf, type Entry } from '../helpers/t147';
import { ST, alertText, entriesOf, openPage, supabaseMock, withAction, type Init, type SupabaseMock } from '../helpers/t147-pages';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-171 (N-11) · el PATCH de un producto con 409 `publish_requirements_unmet` lista los requisitos que faltan (solo los códigos
// conocidos); si no queda ninguno, sale el error genérico. `MSG_STATE_CHANGED` es el único texto del cambio de estado del pedido.
const NONE = 0;
const ONE = 1;
const PANEL_TITLE = 'No se puede publicar todavía';
const ALL_CODES = ['description', 'category', 'price', 'image', 'lead_time_days'];
const LEAKS = [BACKEND_MSG, 'Mensaje del servidor en inglés.', 'api.test', 'ECONNREFUSED', BEARER];
const unmet = (details: unknown) => (c: { method: string }) => (c.method === 'PATCH' ? apiError(ST.CONFLICT, 'publish_requirements_unmet', details) : undefined);

let sb: SupabaseMock;
beforeEach(() => {
  sb = supabaseMock();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (init: Init = {}) => openPage(Editar, `/admin/productos/${PRODUCT_ID}`, sb, { params: { product_id: PRODUCT_ID }, ...init });
const published = () => adminProduct({ status: 'published', published_at: '2026-11-22T10:00:00Z' });

/** El formulario recién cargado, con los cambios dados, listo para enviarse con «Guardar». */
async function edited(changes: Record<string, string>, product = published()): Promise<Entry[]> {
  const previous = globalThis.fetch;
  catalogBackend({ product });
  const { doc } = await open();
  vi.stubGlobal('fetch', previous);
  return setEntries(withAction(entriesOf(doc), 'save'), changes);
}

/** Envía el guardado y el backend responde 409 `publish_requirements_unmet` con `details`. */
async function patchUnmet(details: unknown, changes: Record<string, string> = { description: '', name: 'Nombre conservado' }) {
  const entries = await edited(changes);
  const be = catalogBackend({ product: published(), override: unmet(details) });
  const out = await open({ method: 'POST', entries });
  return { ...out, be, entries };
}

/** Los requisitos listados dentro del aviso «No se puede publicar todavía». */
const listed = (doc: Document): string[] => {
  const notice = [...doc.querySelectorAll('[data-tone="warning"]')].find((n) => text(n).includes(PANEL_TITLE));
  return [...(notice?.querySelectorAll('li') ?? [])].map((li) => text(li));
};
const noLeaks = (html: string) => LEAKS.forEach((l) => expect(html, l).not.toContain(l));

describe('PATCH con 409 publish_requirements_unmet: lista los requisitos que faltan', () => {
  test.each([
    ['1 requisito', ['description']],
    ['3 requisitos', ['description', 'image', 'lead_time_days']],
    ['todos los códigos', ALL_CODES],
  ])('%s: estado 409, aviso «No se puede publicar todavía» y cada uno con su etiqueta, en orden', async (_n, missing) => {
    const { res, doc, html, be } = await patchUnmet({ missing });
    expect(res.status).toBe(ST.CONFLICT);
    expect(text(doc.body)).toContain(PANEL_TITLE);
    expect(listed(doc)).toEqual(missing.map((k) => MSG_PUBLISH_MISSING[k]));
    expect(be.patches()).toHaveLength(ONE);
    noLeaks(html);
  });

  test('no aparece el mensaje genérico «no disponible» ni en el formulario ni en el panel', async () => {
    const { doc } = await patchUnmet({ missing: ['description', 'image'] });
    expect(text(doc.body)).not.toContain(MSG_UNAVAILABLE);
    expect(alertText(doc)).not.toContain(MSG_UNAVAILABLE);
  });

  test('el formulario conserva lo escrito y el producto sigue publicado', async () => {
    const { doc } = await patchUnmet({ missing: ['description'] }, { description: '', name: 'Nombre conservado', sku: 'QA-OTRO-SKU' });
    const e = entriesOf(doc);
    expect(valueOf(e, 'name')).toBe('Nombre conservado');
    expect(valueOf(e, 'description')).toBe('');
    expect(valueOf(e, 'sku')).toBe('QA-OTRO-SKU');
    const labels = [...doc.querySelectorAll('button')].map((b) => text(b));
    expect(labels).toContain('Despublicar');
    expect(labels).toContain('Guardar cambios');
  });

  test.each([
    ['un desconocido entre conocidos', ['description', 'algo_nuevo', 'image'], ['description', 'image']],
    ['claves del prototipo entre conocidos', ['__proto__', 'constructor', 'toString', 'price'], ['price']],
    ['no-strings entre conocidos', [ONE, null, { x: 'description' }, ['image'], 'category'], ['category']],
  ])('%s: solo se listan las etiquetas conocidas, nunca el código en crudo', async (_n, missing, expected) => {
    const { res, doc, html } = await patchUnmet({ missing });
    expect(res.status).toBe(ST.CONFLICT);
    expect(listed(doc)).toEqual(expected.map((k) => MSG_PUBLISH_MISSING[k]));
    ['algo_nuevo', '__proto__', 'constructor', 'toString', '[object Object]'].forEach((w) => expect(html, w).not.toContain(w));
    expect(text(doc.body)).not.toContain(MSG_UNAVAILABLE);
    expect(valueOf(entriesOf(doc), 'name')).toBe('Nombre conservado');
  });

  test.each([
    ['solo códigos desconocidos', { missing: ['algo_nuevo', 'otro_mas'] }],
    ['solo claves del prototipo', { missing: ['__proto__', 'constructor', 'hasOwnProperty'] }],
    ['solo no-strings', { missing: [ONE, null, { x: 'description' }, ['image']] }],
    ['missing es un string', { missing: 'description' }],
    ['missing es un objeto', { missing: { description: true } }],
    ['missing vacío', { missing: [] }],
    ['details ausente (null)', null],
    ['details es un string', 'description'],
    ['details es un arreglo', ['description']],
    ['details sin missing', { otra: ['description'] }],
  ])('%s: 409 sin 500, sin lista, aviso genérico coherente, valores conservados y sin trazas', async (_n, details) => {
    const { res, doc, html } = await patchUnmet(details);
    expect(res.status).toBe(ST.CONFLICT);
    ['algo_nuevo', 'otro_mas', '__proto__', 'hasOwnProperty', '[object Object]'].forEach((w) => expect(html, w).not.toContain(w));
    expect(listed(doc)).toEqual([]);
    expect(text(doc.body)).not.toContain(PANEL_TITLE);
    expect(text(doc.body)).toContain(MSG_UNAVAILABLE);
    expect(valueOf(entriesOf(doc), 'name')).toBe('Nombre conservado');
    expect(valueOf(entriesOf(doc), 'description')).toBe('');
    noLeaks(html);
  });

  test('el mismo 409 en un borrador también lista los requisitos', async () => {
    const entries = await edited({ description: '' }, adminProduct());
    catalogBackend({ override: unmet({ missing: ['category'] }) });
    const { res, doc } = await open({ method: 'POST', entries });
    expect(res.status).toBe(ST.CONFLICT);
    expect(listed(doc)).toEqual([MSG_PUBLISH_MISSING.category]);
  });
});

describe('Regresión: la acción «Publicar» y los demás errores del PATCH', () => {
  const only = (action: string): Entry[] => [['_action', action]];
  const onPublish = (details: unknown) => (c: { path: string }) => (c.path.endsWith('/publish') ? apiError(ST.CONFLICT, 'publish_requirements_unmet', details) : undefined);

  test('publicar con 409 publish_requirements_unmet lista los requisitos conocidos como siempre', async () => {
    catalogBackend({ override: onPublish({ missing: ['description', 'image'] }) });
    const { res, doc } = await open({ method: 'POST', entries: only('publish') });
    expect(res.status).toBe(ST.CONFLICT);
    expect(listed(doc)).toEqual([MSG_PUBLISH_MISSING.description, MSG_PUBLISH_MISSING.image]);
    expect(text(doc.body)).not.toContain(MSG_UNAVAILABLE);
  });

  test.each([[null], [{ missing: ['algo_nuevo', '__proto__'] }], [{ missing: 'description' }], [{ missing: [] }]])(
    'publicar con requisitos inutilizables (%j): 409, sin lista ni códigos en crudo y con el aviso genérico',
    async (details) => {
      catalogBackend({ override: onPublish(details) });
      const { res, doc, html } = await open({ method: 'POST', entries: only('publish') });
      expect(res.status).toBe(ST.CONFLICT);
      expect(listed(doc)).toEqual([]);
      expect(text(doc.body)).toContain(MSG_UNAVAILABLE);
      ['algo_nuevo', '__proto__'].forEach((w) => expect(html, w).not.toContain(w));
      noLeaks(html);
    },
  );

  test('el PATCH con otro 409 (sku_taken) no abre el aviso de publicación', async () => {
    const entries = await edited({ sku: 'QA-DUP' });
    catalogBackend({ product: published(), override: (c) => (c.method === 'PATCH' ? apiError(ST.CONFLICT, 'sku_taken') : undefined) });
    const { res, doc } = await open({ method: 'POST', entries });
    expect(res.status).toBe(ST.CONFLICT);
    expect(text(doc.body)).not.toContain(PANEL_TITLE);
  });

  test('el PATCH con 503 sigue mostrando «no disponible» y no el aviso de publicación', async () => {
    const entries = await edited({ name: 'Otro nombre' });
    catalogBackend({ product: published(), override: (c) => (c.method === 'PATCH' ? apiError(ST.UNAVAILABLE, 'internal_error') : undefined) });
    const { res, doc } = await open({ method: 'POST', entries });
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(text(doc.body)).toContain(MSG_UNAVAILABLE);
    expect(text(doc.body)).not.toContain(PANEL_TITLE);
  });

  test('sin cambios en el formulario no hay PATCH ni aviso: 303', async () => {
    const entries = await edited({});
    const be = catalogBackend({ product: published(), override: unmet({ missing: ['description'] }) });
    const { res } = await open({ method: 'POST', entries });
    expect(res.status).toBe(ST.SEE_OTHER);
    expect(be.patches()).toHaveLength(NONE);
  });
});

describe('MSG_STATE_CHANGED y la página de pedido', () => {
  const ORDER_PAGE = 'src/pages/admin/pedidos/[order_id].astro';
  const NEW_TEXT = 'El estado del pedido cambió: se muestra el estado actual.';
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));

  test('tiene exactamente el texto acordado', () => {
    expect(MSG_STATE_CHANGED).toBe(NEW_TEXT);
  });

  test('la página de pedido importa MSG_STATE_CHANGED y no declara su propio texto ni MSG_STATE_NOW', () => {
    const src = read(ORDER_PAGE);
    // Un `import { …MSG_STATE_CHANGED… } from '…/lib/admin/messages'`: casa "import { MSG_STATE_CHANGED } from '../../lib/admin/messages'" y no "const MSG_STATE_CHANGED = 'x'".
    // https://regex101.com/?regex=import%5Cs*%5C%7B%5B%5E%7D%5D*%5CbMSG_STATE_CHANGED%5Cb%5B%5E%7D%5D*%5C%7D%5Cs*from%5Cs*%5B'%22%5D%5B%5E'%22%5D*lib%2Fadmin%2Fmessages%5B'%22%5D
    expect(src).toMatch(/import\s*\{[^}]*\bMSG_STATE_CHANGED\b[^}]*\}\s*from\s*['"][^'"]*lib\/admin\/messages['"]/);
    expect(src).not.toContain('MSG_STATE_NOW');
    expect(src).not.toContain(NEW_TEXT);
  });

  test('ningún archivo de src conserva MSG_STATE_NOW ni el texto antiguo', () => {
    // Casa "MSG_STATE_NOW" y "Revisa su estado actual antes de continuar"; no casa "MSG_STATE_CHANGED".
    // https://regex101.com/?regex=MSG_STATE_NOW%7CRevisa%20su%20estado%20actual%20antes%20de%20continuar
    const hits = walk(join(FRONTEND, 'src')).filter((f) => /MSG_STATE_NOW|Revisa su estado actual antes de continuar/.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});
