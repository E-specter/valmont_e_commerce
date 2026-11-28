import { describe, expect, test } from 'vitest';
import BuyActions from '../../src/components/catalog/BuyActions.astro';
import { parseProductAction } from '../../src/lib/purchase/product-actions';
import { renderDocument } from '../helpers/render';
import { control, controls, submission } from '../helpers/t060';
import { uuidA } from '../helpers/purchase-api';
import { text } from '../helpers/ui';

// T-062 · BuyActions (STATUS ui «T-062»). Props `{ productId, slug, availability, inWishlist, signedIn, error?, notice? }`.
// Dos formularios `post` (sin JavaScript): «Añadir al carrito» y el corazón de 56 px (`aria-pressed` = lista del servidor).
const NONE = 0;
const ONE = 1;
const TWO = 2;
const SLUG = 'tourbillon-aurora';
const LEAD_DAYS = 14;
const HOSTILE = '<img src=x onerror=alert(1)><script id="pwn">1</script>';
type Av = { status: 'in_stock' | 'low_stock' | 'out_of_stock' | 'on_request'; lead_time_days: number | null };
const IN_STOCK: Av = { status: 'in_stock', lead_time_days: null };
const ADD = 'Añadir al carrito';
const SAVE = 'Guardar en lista de deseos';
const UNSAVE = 'Quitar de la lista de deseos';

type Props = { availability?: Av; inWishlist?: boolean; signedIn?: boolean; error?: string; notice?: 'guardado' | 'quitado'; slug?: string };
const render = (over: Props = {}): Promise<Document> =>
  renderDocument(BuyActions, { props: { productId: uuidA, slug: SLUG, availability: IN_STOCK, inWishlist: false, signedIn: true, ...over } });
const sent = (doc: Document, name: string) => {
  const el = control(doc, name) as HTMLElement;
  return submission(doc, el);
};

describe('estructura: formularios que funcionan sin JavaScript', () => {
  test('dos formularios method=post y ningún script ni manejador en línea', async () => {
    const doc = await render();
    const forms = [...doc.querySelectorAll('form')];
    expect(forms).toHaveLength(TWO);
    forms.forEach((f) => {
      expect(f.getAttribute('method')?.toLowerCase()).toBe('post');
      const action = f.getAttribute('action');
      if (action) expect(action.startsWith('/') && !action.startsWith('//')).toBe(true);
    });
    expect(doc.querySelectorAll('script')).toHaveLength(NONE);
    expect(doc.querySelector('[onclick], [onsubmit]')).toBeNull();
  });

  test('cada botón de acción vive dentro de un formulario y es de tipo submit', async () => {
    const doc = await render();
    [ADD, SAVE].forEach((name) => {
      const el = control(doc, name) as HTMLElement;
      expect(el, name).toBeDefined();
      expect(el.closest('form'), name).not.toBeNull();
      expect(el.getAttribute('type')).toBe('submit');
    });
  });

  test('no hay enlaces de acción: comprar y guardar no son <a>', async () => {
    const doc = await render();
    expect(doc.querySelectorAll('a[href]')).toHaveLength(NONE);
  });
});

describe('«Añadir al carrito»', () => {
  test('envía solo claves de la lista cerrada y el parser lo reconoce como cart-add de este reloj', async () => {
    const doc = await render();
    const { data, method } = sent(doc, ADD);
    expect(method).toBe('post');
    const keys = [...data.keys()];
    keys.forEach((k) => expect(['_action', 'product_id', 'volver']).toContain(k));
    expect(data.get('_action')).toBe('cart-add');
    expect(data.get('product_id')).toBe(uuidA);
    expect(parseProductAction(data)).toMatchObject({ kind: 'cart-add', productId: uuidA });
  });

  test('nunca envía precio, cantidad ni identidad (RN-09, RN-10)', async () => {
    const doc = await render();
    const html = doc.body.innerHTML;
    ['user_id', 'customer_id', 'price', 'quantity', 'total', 'name="role"'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('volver es la propia ficha, con el slug codificado', async () => {
    const doc = await render({ slug: 'reloj ñ/x?y' });
    const { data } = sent(doc, ADD);
    expect(data.get('volver')).toBe(`/relojes/${encodeURIComponent('reloj ñ/x?y')}`);
  });

  test.each<[string, Av]>([
    ['in_stock', { status: 'in_stock', lead_time_days: null }],
    ['low_stock', { status: 'low_stock', lead_time_days: null }],
    ['on_request', { status: 'on_request', lead_time_days: LEAD_DAYS }],
  ])('%s: el botón está activo', async (_n, availability) => {
    const doc = await render({ availability });
    const el = control(doc, ADD) as HTMLElement;
    expect(el).toBeDefined();
    expect(el.hasAttribute('disabled')).toBe(false);
    expect(el.getAttribute('aria-disabled')).not.toBe('true');
  });

  test('agotado: queda deshabilitado con el texto «Agotado» y no ofrece «Añadir al carrito»', async () => {
    const doc = await render({ availability: { status: 'out_of_stock', lead_time_days: null } });
    expect(control(doc, ADD)).toBeUndefined();
    const soldOut = [...doc.querySelectorAll('button')].find((b) => text(b) === 'Agotado');
    expect(soldOut).toBeDefined();
    expect(soldOut?.hasAttribute('disabled')).toBe(true);
  });

  test('agotado: el corazón sigue activo (se puede guardar)', async () => {
    const doc = await render({ availability: { status: 'out_of_stock', lead_time_days: null } });
    const heart = control(doc, SAVE) as HTMLElement;
    expect(heart).toBeDefined();
    expect(heart.hasAttribute('disabled')).toBe(false);
    expect(parseProductAction(submission(doc, heart).data)).toMatchObject({ kind: 'wishlist-add' });
  });
});

describe('corazón de deseos', () => {
  test('sin guardar: aria-pressed=false, etiqueta «Guardar en lista de deseos» y envía wishlist-add', async () => {
    const doc = await render({ inWishlist: false });
    const heart = control(doc, SAVE) as HTMLElement;
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    expect(control(doc, UNSAVE)).toBeUndefined();
    expect(parseProductAction(submission(doc, heart).data)).toMatchObject({ kind: 'wishlist-add', productId: uuidA });
  });

  test('guardado: aria-pressed=true, etiqueta «Quitar de la lista de deseos» y envía wishlist-remove', async () => {
    const doc = await render({ inWishlist: true });
    const heart = control(doc, UNSAVE) as HTMLElement;
    expect(heart.getAttribute('aria-pressed')).toBe('true');
    expect(control(doc, SAVE)).toBeUndefined();
    expect(parseProductAction(submission(doc, heart).data)).toMatchObject({ kind: 'wishlist-remove', productId: uuidA });
  });

  test('es de 56 px', async () => {
    const heart = (await render()).querySelector('[aria-pressed]') as HTMLElement;
    expect(heart.getAttribute('data-size')).toBe('56');
  });

  test('es el único elemento con aria-pressed', async () => {
    expect((await render({ inWishlist: true })).querySelectorAll('[aria-pressed]')).toHaveLength(ONE);
  });

  test('sin sesión: el corazón y el carrito siguen siendo formularios (el servidor los lleva a ingresar)', async () => {
    const doc = await render({ signedIn: false });
    expect(doc.querySelectorAll('form')).toHaveLength(TWO);
    expect(controls(doc, ADD)).toHaveLength(ONE);
    expect(control(doc, SAVE)?.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('avisos', () => {
  test('error → un único role=alert con el texto; sin error no hay alerta', async () => {
    const withError = await render({ error: 'Este reloj ya no está disponible.' });
    const alerts = withError.querySelectorAll('[role="alert"]');
    expect(alerts).toHaveLength(ONE);
    expect(text(alerts[NONE])).toContain('Este reloj ya no está disponible.');
    expect((await render()).querySelectorAll('[role="alert"]')).toHaveLength(NONE);
  });

  test.each(['guardado', 'quitado'] as const)('notice=%s → un role=status no vacío', async (notice) => {
    const doc = await render({ notice });
    const status = doc.querySelectorAll('[role="status"]');
    expect(status).toHaveLength(ONE);
    expect(text(status[NONE]).length).toBeGreaterThan(NONE);
    expect(doc.querySelectorAll('[role="alert"]')).toHaveLength(NONE);
  });

  test('«guardado» y «quitado» dicen cosas distintas', async () => {
    const a = text((await render({ notice: 'guardado' })).querySelector('[role="status"]'));
    const b = text((await render({ notice: 'quitado' })).querySelector('[role="status"]'));
    expect(a).not.toBe(b);
  });

  test('sin notice no hay role=status', async () => {
    expect((await render()).querySelectorAll('[role="status"]')).toHaveLength(NONE);
  });

  test('un error con HTML se pinta como texto', async () => {
    const doc = await render({ error: HOSTILE });
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(text(doc.querySelector('[role="alert"]'))).toContain('onerror=alert(1)');
  });
});
