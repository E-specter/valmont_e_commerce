import { describe, expect, test } from 'vitest';
import WishlistCard from '../../src/components/wishlist/WishlistCard.astro';
import { parseWishlistAction } from '../../src/lib/purchase/wishlist-form';
import { money, otherProductId, productId, wishlistItem, type Json } from '../helpers/purchase-api';
import { renderDocument } from '../helpers/render';
import { control, controls, flat, soles, startsWith, submission, text } from '../helpers/t060';

// T-069 · WishlistCard (STATUS ui §11.7). Props `{ item: WishlistItem; error?: string }`. Imagen de 320 × 400 con el corazón relleno (IconButton `pressed`,
// «Quitar de la lista de deseos»), nombre con enlace a la ficha, «Ref. {sku}», Availability, Price, «Descubrir» (enlace) y «Mover al carrito» (envío, deshabilitado
// con `out_of_stock`). `unavailable`: tarjeta atenuada solo con nombre, «Ya no está disponible» y «Quitar» (sin precio, imagen ni «Mover al carrito»).
// Cada control funciona sin JavaScript: envía `_action` y `product_id` a la propia página.
const NAME = 'Aurelia';
const IMG_W = 320;
const IMG_H = 400;
const PRICE = 125_000;
const LIST = 150_000;
const SAVED = 25_000;
const LEAD = 21;
const LONG = 120;
const MIN_LINKS = 2;
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';

async function render(over: Json = {}, error?: string) {
  const doc = await renderDocument(WishlistCard, { props: { item: wishlistItem(over), ...(error === undefined ? {} : { error }) } });
  return { doc, t: flat(text(doc.body)), body: doc.body };
}
const gone = (): Json => ({ product_id: otherProductId, sku: null, status: 'unavailable', image: null, availability: null, unit_price: null, original_price: null, discount_amount: null });
const heart = (scope: ParentNode): HTMLElement | undefined => control(scope, 'Quitar de la lista de deseos');
const move = (scope: ParentNode): HTMLElement | undefined => control(scope, 'Mover al carrito');

describe('tarjeta de un reloj disponible', () => {
  test('nombre con enlace a la ficha, «Ref. {sku}» y «Descubrir» a la ficha', async () => {
    const { body, t } = await render();
    expect(t).toContain(NAME);
    expect(t).toContain('Ref. VAL-0001');
    expect(body.querySelectorAll('a[href="/relojes/aurelia"]').length).toBeGreaterThanOrEqual(MIN_LINKS);
    expect(control(body, startsWith('Descubrir'))?.getAttribute('href')).toBe('/relojes/aurelia');
  });

  test('imagen de 320 × 400 con el alt del contrato', async () => {
    const { body } = await render();
    const img = body.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://img.test/aurelia.jpg');
    expect(img.getAttribute('alt')).toBe(NAME);
    expect(img.getAttribute('width')).toBe(String(IMG_W));
    expect(img.getAttribute('height')).toBe(String(IMG_H));
  });

  test('sin imagen: sin <img> y la tarjeta sigue completa', async () => {
    const { body, t } = await render({ image: null });
    expect(body.querySelector('img')).toBeNull();
    expect(t).toContain(NAME);
    expect(move(body)).toBeDefined();
  });

  test('el corazón es un botón de envío con el nombre «Quitar de la lista de deseos» y aria-pressed="true"', async () => {
    const { body } = await render();
    const h = heart(body) as HTMLButtonElement;
    expect(h.tagName).toBe('BUTTON');
    expect(h.getAttribute('type')).toBe('submit');
    expect(h.getAttribute('aria-pressed')).toBe('true');
  });

  test('precio del servidor con el original tachado y el ahorro; sin promoción no hay tachado', async () => {
    const promo = await render({ original_price: money(LIST), discount_amount: money(SAVED) });
    expect(promo.t).toContain(soles(PRICE));
    expect(flat(text(promo.body.querySelector('del')))).toContain(soles(LIST));
    expect(promo.t).toContain(`Ahorras ${soles(SAVED)}`);
    const plain = await render();
    expect(plain.body.querySelector('del')).toBeNull();
    expect(plain.t).toContain(soles(PRICE));
  });

  test.each([
    ['in_stock', null, 'En stock'],
    ['low_stock', null, 'Quedan pocas unidades'],
    ['on_request', LEAD, 'Bajo pedido'],
  ] as const)('disponibilidad %s', async (status, days, label) => {
    const { t } = await render({ availability: { status, lead_time_days: days } });
    expect(t).toContain(label);
    if (days) expect(t).toContain(`entrega estimada en ${LEAD} días`);
  });

  test('agotado: «Mover al carrito» deshabilitado y la tarjeta sigue mostrando la disponibilidad', async () => {
    const { body, t } = await render({ availability: { status: 'out_of_stock', lead_time_days: null } });
    expect(t).toContain('Agotado');
    const m = move(body) as HTMLElement;
    expect(m).toBeDefined();
    expect(m.hasAttribute('disabled') || m.getAttribute('aria-disabled') === 'true').toBe(true);
  });

  test('con stock «Mover al carrito» está habilitado', async () => {
    const { body } = await render();
    const m = move(body) as HTMLElement;
    expect(m.hasAttribute('disabled')).toBe(false);
    expect(m.getAttribute('aria-disabled')).not.toBe('true');
  });

  test('un nombre de 120 caracteres y datos hostiles se pintan como texto', async () => {
    const long = await render({ name: 'W'.repeat(LONG) });
    expect(long.t).toContain('W'.repeat(LONG));
    const bad = await render({ name: HOSTILE, sku: HOSTILE, image: { url: 'https://img.test/a.jpg', alt: HOSTILE } });
    expect(bad.doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(bad.doc.querySelector('script#pwn')).toBeNull();
    expect(bad.doc.querySelector('[onerror], [onload]')).toBeNull();
  });

  test('el error de la acción (409 o 422 traducido) se pinta en la tarjeta como aviso de advertencia, como texto', async () => {
    const msg = 'Puedes llevar como máximo 5 unidades de cada reloj.';
    const ok = await render({}, msg);
    expect(ok.t).toContain(msg);
    expect(ok.body.querySelector('[data-tone="warning"]')).not.toBeNull();
    const bad = await render({}, HOSTILE);
    expect(bad.doc.querySelector('#pwn, img[onerror]')).toBeNull();
  });
});

describe('sin JavaScript: cada control envía lo que parseWishlistAction espera', () => {
  const action = async (find: (b: HTMLElement) => HTMLElement | undefined, over: Json = {}) => {
    const { doc, body } = await render(over);
    const el = find(body) as HTMLElement;
    expect(el).toBeDefined();
    const sent = submission(doc, el);
    expect(sent.method).toBe('post');
    expect(['', '/cuenta/lista-de-deseos']).toContain(sent.action);
    return parseWishlistAction(sent.data);
  };

  test('el corazón → remove', async () => {
    expect(await action(heart)).toEqual({ kind: 'remove', productId });
  });

  test('«Mover al carrito» → to-cart', async () => {
    expect(await action(move)).toEqual({ kind: 'to-cart', productId });
  });

  test('ningún control envía importes ni ids de usuario', async () => {
    const { doc, body } = await render();
    [heart(body), move(body)].forEach((b) => {
      const keys = [...submission(doc, b as HTMLElement).data.keys()];
      expect(keys.sort()).toEqual(['_action', 'product_id']);
    });
  });
});

describe('reloj que ya no está disponible', () => {
  test('solo el nombre, «Ya no está disponible» y «Quitar»: sin precio, imagen, «Mover al carrito», «Descubrir» ni enlace a la ficha', async () => {
    const { body, t } = await render(gone());
    expect(t).toContain(NAME);
    expect(t).toContain('Ya no está disponible');
    expect(t).not.toContain('S/');
    expect(body.querySelector('del')).toBeNull();
    expect(body.querySelector('img')).toBeNull();
    expect(move(body)).toBeUndefined();
    expect(control(body, startsWith('Descubrir'))).toBeUndefined();
    expect(body.querySelector('a[href^="/relojes/"]')).toBeNull();
    expect(control(body, startsWith('Quitar'))).toBeDefined();
  });

  test('«Quitar» envía remove del producto retirado', async () => {
    const { doc, body } = await render(gone());
    const q = controls(body, startsWith('Quitar'))[0];
    expect(parseWishlistAction(submission(doc, q).data)).toEqual({ kind: 'remove', productId: otherProductId });
  });

  test('sin sku no aparece «Ref.» ni «null»', async () => {
    const { t } = await render(gone());
    expect(t).not.toContain('Ref.');
    expect(t).not.toContain('null');
  });
});
