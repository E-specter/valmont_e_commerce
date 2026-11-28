import { describe, expect, test } from 'vitest';
import CartLine from '../../src/components/cart/CartLine.astro';
import { parseCartAction } from '../../src/lib/purchase/cart-form';
import { cartItem, money, otherProductId, productId, unavailableCartItem, type Json } from '../helpers/purchase-api';
import { renderDocument } from '../helpers/render';
import { control, controls, flat, soles, startsWith, submission, text } from '../helpers/t060';

// T-060 · CartLine (STATUS ui §11.7): `<li id="linea-{product_id}" tabindex="-1">` con su formulario `POST`, control de selección (role="checkbox"),
// imagen de 140 × 140 con enlace a la ficha, nombre, «Ref. {sku}», Availability, Price, QuantityStepper, «Subtotal», «Quitar» y un Notice por `status`.
// Props `{ line: CartItem; error?: string }`. Todo importe es el del servidor; la línea no calcula nada.
const NAME = 'Aurelia';
const THREE = 3;
const FOUR = 4;
const TWO = 2;
const ONE = 1;
const FIVE = 5;
const LEAD_DAYS = 14;
const IMG = 140;
const LONG_NAME = 120;
const UNIT = 125_000;
const ORIGINAL = 150_000;
const SAVED = 25_000;
const SUBTOTAL_SERVER = 777_700; // a propósito distinto de unit × quantity: la línea debe pintar el del servidor
const HOSTILE = '<script id="pwn">window.__pwned=1</script><img src=x onerror=alert(1)>';
const MSG_LOW = (n: number): string => `Solo quedan ${n} unidades. Ajusta la cantidad o quítalo.`;
const MSG_OUT = 'Agotado por ahora. Quítalo o desmárcalo para continuar.';
const MSG_GONE = 'Este reloj ya no está disponible.';

async function render(over: Json = {}, error?: string) {
  const doc = await renderDocument(CartLine, { props: { line: cartItem(over), ...(error === undefined ? {} : { error }) } });
  const li = doc.querySelector('li') as HTMLLIElement;
  return { doc, li, t: flat(text(li)) };
}
const checkbox = (li: Element): HTMLElement => li.querySelector('[role="checkbox"]') as HTMLElement;
const nameOfControl = (doc: Document, el: Element): string => {
  const labelled = (el.getAttribute('aria-labelledby') ?? '').split(' ').filter(Boolean).map((id) => text(doc.getElementById(id))).join(' ');
  return flat(el.getAttribute('aria-label') ?? (labelled || text(el)));
};

describe('estructura de la línea', () => {
  test('un <li> con id linea-{product_id} y tabindex -1 (recibe el foco tras la redirección)', async () => {
    const { li } = await render();
    expect(li).not.toBeNull();
    expect(li.getAttribute('id')).toBe(`linea-${productId}`);
    expect(li.getAttribute('tabindex')).toBe('-1');
  });

  test('tiene su propio formulario POST con product_id oculto y sin campos de importe ni de usuario', async () => {
    const { li } = await render();
    const form = li.querySelector('form') as HTMLFormElement;
    expect(form).not.toBeNull();
    expect((form.getAttribute('method') ?? '').toLowerCase()).toBe('post');
    const hidden = [...li.querySelectorAll('input')].map((i) => i.getAttribute('name'));
    expect(hidden).toContain('product_id');
    expect(li.querySelector(`input[name="product_id"]`)?.getAttribute('value')).toBe(productId);
    ['user_id', 'price', 'unit_price', 'total', 'subtotal', 'amount'].forEach((k) => expect(hidden, k).not.toContain(k));
    expect(form.getAttribute('action') ?? '').not.toContain('http');
  });

  test('el nombre, la referencia y el enlace a la ficha salen de la línea', async () => {
    const { li, t } = await render();
    expect(t).toContain(NAME);
    expect(t).toContain('Ref. VAL-0001');
    const links = [...li.querySelectorAll('a[href="/relojes/aurelia"]')];
    expect(links.length).toBeGreaterThan(0);
  });

  test('imagen de 140 × 140 dentro del enlace a la ficha; con alt vacío el enlace de la miniatura queda oculto al lector (el nombre ya enlaza)', async () => {
    const { li } = await render();
    const img = li.querySelector('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://img.test/aurelia.jpg');
    expect(img.getAttribute('width')).toBe(String(IMG));
    expect(img.getAttribute('height')).toBe(String(IMG));
    const link = img.closest('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/relojes/aurelia');
    const alt = img.getAttribute('alt');
    if (alt === '') {
      expect(link.getAttribute('aria-hidden')).toBe('true');
      expect(link.getAttribute('tabindex')).toBe('-1');
      expect(li.querySelectorAll('a[href="/relojes/aurelia"]').length).toBeGreaterThan(ONE);
    } else {
      expect(alt).toBe(NAME);
    }
  });

  test('sin imagen: un bloque en su lugar, sin <img>, y el enlace a la ficha sigue', async () => {
    const { li, t } = await render({ image: null });
    expect(li.querySelector('img')).toBeNull();
    expect(t).toContain(NAME);
    expect(li.querySelector('a[href="/relojes/aurelia"]')).not.toBeNull();
  });

  test('sku nulo: no aparece «Ref.» vacío ni «null»', async () => {
    const { t } = await render({ sku: null });
    expect(t).not.toContain('Ref.');
    expect(t).not.toContain('null');
    expect(t).not.toContain('undefined');
  });

  test('datos del servidor hostiles (nombre, sku) salen como texto: ni elementos ni atributos inyectados', async () => {
    const { doc, t } = await render({ name: HOSTILE, sku: HOSTILE, image: { url: 'https://img.test/a.jpg', alt: HOSTILE } });
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(doc.querySelector('[onerror], [onload]')).toBeNull();
    expect(t).toContain('window.__pwned=1');
  });

  test('un nombre de 120 caracteres sin espacios se pinta entero', async () => {
    const long = 'W'.repeat(LONG_NAME);
    const { t } = await render({ name: long });
    expect(t).toContain(long);
  });
});

describe('importes del servidor', () => {
  test('precio unitario, original tachado y ahorro tal como llegan; «Subtotal» es el del servidor (no unit × cantidad)', async () => {
    const { li, t } = await render({ subtotal: money(SUBTOTAL_SERVER) });
    expect(t).toContain(soles(UNIT));
    expect(flat(text(li.querySelector('del')))).toContain(soles(ORIGINAL));
    expect(t).toContain(`Ahorras ${soles(SAVED)}`);
    expect(t).toContain('Subtotal');
    expect(t).toContain(soles(SUBTOTAL_SERVER));
    expect(t).not.toContain(soles(UNIT * TWO));
  });

  test('sin promoción: no hay precio tachado ni «Ahorras»', async () => {
    const { li, t } = await render({ original_price: null, discount_amount: null });
    expect(li.querySelector('del')).toBeNull();
    expect(t).not.toContain('Ahorras');
    expect(t).toContain(soles(UNIT));
  });

  test('un subtotal con fracción (céntimos) se pinta con el formato del servidor', async () => {
    const odd = 1_062_550;
    const { t } = await render({ subtotal: money(odd) });
    expect(t).toContain(soles(odd));
  });
});

describe('disponibilidad', () => {
  test('en stock', async () => {
    expect((await render({ availability: { status: 'in_stock', lead_time_days: null } })).t).toContain('En stock');
  });

  test('bajo pedido muestra la entrega estimada en días', async () => {
    const { t } = await render({ availability: { status: 'on_request', lead_time_days: LEAD_DAYS }, max_quantity: FIVE });
    expect(t).toContain('Bajo pedido');
    expect(t).toContain(`entrega estimada en ${LEAD_DAYS} días`);
  });

  test('sin disponibilidad (null) no rompe', async () => {
    const { li } = await render({ availability: null });
    expect(li).not.toBeNull();
  });
});

describe('cantidad', () => {
  test('grupo «Cantidad de {nombre}» con la cantidad actual y max = max_quantity', async () => {
    const { li } = await render({ quantity: THREE, max_quantity: THREE });
    const group = li.querySelector('[role="group"]') as HTMLElement;
    expect(group.getAttribute('aria-label')).toBe(`Cantidad de ${NAME}`);
    expect(flat(text(group.querySelector('output')))).toBe(String(THREE));
    expect((control(li, 'Aumentar cantidad') as HTMLButtonElement).disabled).toBe(true);
    expect((control(li, 'Disminuir cantidad') as HTMLButtonElement).disabled).toBe(false);
  });

  test('con 1 unidad «Disminuir» está deshabilitado; con tope mayor «Aumentar» no', async () => {
    const { li } = await render({ quantity: ONE, max_quantity: FIVE });
    expect((control(li, 'Disminuir cantidad') as HTMLButtonElement).disabled).toBe(true);
    expect((control(li, 'Aumentar cantidad') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('sin JavaScript: cada control envía lo que parseCartAction espera', () => {
  const act = async (label: Parameters<typeof control>[1], over: Json = {}) => {
    const { doc, li } = await render(over);
    const el = control(li, label);
    expect(el, `falta el control ${String(label)}`).toBeDefined();
    const sent = submission(doc, el as HTMLElement);
    expect(sent.method).toBe('post');
    expect(['', '/carrito']).toContain(sent.action);
    return parseCartAction(sent.data);
  };

  test('«Aumentar cantidad» → qty con la cantidad + 1', async () => {
    expect(await act('Aumentar cantidad', { quantity: TWO, max_quantity: FIVE })).toEqual({ kind: 'qty', productId, quantity: THREE });
  });

  test('«Disminuir cantidad» → qty con la cantidad − 1', async () => {
    expect(await act('Disminuir cantidad', { quantity: THREE, max_quantity: FIVE })).toEqual({ kind: 'qty', productId, quantity: TWO });
  });

  test('«Quitar» → remove', async () => {
    expect(await act(startsWith('Quitar'))).toEqual({ kind: 'remove', productId });
  });

  test('la casilla de una línea seleccionada envía select con false; la de una no seleccionada, true', async () => {
    const on = await render({ selected: true });
    expect(parseCartAction(submission(on.doc, checkbox(on.li)).data)).toEqual({ kind: 'select', productId, selected: false });
    const off = await render({ selected: false });
    expect(parseCartAction(submission(off.doc, checkbox(off.li)).data)).toEqual({ kind: 'select', productId, selected: true });
  });

  test('ninguna acción envía importes, ids de usuario ni claves repetidas (el parser las rechazaría)', async () => {
    const { doc, li } = await render({ quantity: TWO });
    const buttons = [...li.querySelectorAll('button')].filter((b) => !b.hasAttribute('disabled'));
    expect(buttons.length).toBeGreaterThan(THREE);
    buttons.forEach((b) => {
      const sent = submission(doc, b);
      const keys = [...sent.data.keys()];
      ['user_id', 'price', 'unit_price', 'total', 'subtotal'].forEach((k) => expect(keys).not.toContain(k));
      expect(parseCartAction(sent.data)).not.toEqual({ error: 'invalid' });
    });
  });
});

describe('selección', () => {
  test('control de envío con role="checkbox", aria-checked, name="selected" y value contrario', async () => {
    const on = await render({ selected: true });
    const box = checkbox(on.li);
    expect(box.tagName).toBe('BUTTON');
    expect(box.getAttribute('type')).toBe('submit');
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(box.getAttribute('name')).toBe('selected');
    expect(box.getAttribute('value')).toBe('false');
    const off = await render({ selected: false });
    expect(checkbox(off.li).getAttribute('aria-checked')).toBe('false');
    expect(checkbox(off.li).getAttribute('value')).toBe('true');
  });

  test('nombre accesible «Incluir {nombre} en el pedido»', async () => {
    const { doc, li } = await render();
    expect(nameOfControl(doc, checkbox(li))).toBe(`Incluir ${NAME} en el pedido`);
  });
});

describe('avisos por estado de la línea', () => {
  test('ok: sin aviso de línea', async () => {
    const { li } = await render();
    expect(li.querySelector('[data-tone="warning"], [data-tone="error"]')).toBeNull();
  });

  test('insufficient_stock: «Solo quedan N unidades…», el stepper sigue con tope N', async () => {
    const { li, t } = await render({ status: 'insufficient_stock', max_quantity: TWO, quantity: FOUR });
    expect(t).toContain(MSG_LOW(TWO));
    expect(li.querySelector('[role="group"]')).not.toBeNull();
    expect((control(li, 'Aumentar cantidad') as HTMLButtonElement).disabled).toBe(true);
    expect(li.querySelector('[data-tone="warning"]')).not.toBeNull();
  });

  test('out_of_stock: «Agotado por ahora…», sin stepper y con «Quitar»', async () => {
    const { li, t } = await render({ status: 'out_of_stock', max_quantity: 0 });
    expect(t).toContain(MSG_OUT);
    expect(li.querySelector('[role="group"]')).toBeNull();
    expect(control(li, 'Aumentar cantidad')).toBeUndefined();
    expect(control(li, startsWith('Quitar'))).toBeDefined();
    expect(checkbox(li)).not.toBeNull();
  });

  test('unavailable: «Este reloj ya no está disponible.», sin precio, sin cantidad y solo «Quitar»', async () => {
    const line = unavailableCartItem();
    const doc = await renderDocument(CartLine, { props: { line } });
    const li = doc.querySelector('li') as HTMLElement;
    const t = flat(text(li));
    expect(li.getAttribute('id')).toBe(`linea-${otherProductId}`);
    expect(t).toContain(MSG_GONE);
    expect(t).not.toContain('S/');
    expect(li.querySelector('del')).toBeNull();
    expect(li.querySelector('[role="group"]')).toBeNull();
    expect(controls(li, (n) => n.toLowerCase().includes('cantidad'))).toHaveLength(0);
    const removal = control(li, startsWith('Quitar'));
    expect(removal).toBeDefined();
    expect(parseCartAction(submission(doc, removal as HTMLElement).data)).toEqual({ kind: 'remove', productId: otherProductId });
    expect(li.querySelector('img')).toBeNull();
  });

  test('error de la acción (409 traducido): aviso de advertencia dentro de la línea', async () => {
    const msg = 'Solo quedan 2 unidades disponibles.';
    const { li, t } = await render({}, msg);
    expect(t).toContain(msg);
    expect(li.querySelector('[data-tone="warning"]')).not.toBeNull();
  });

  test('el texto del error se pinta como texto, no como HTML', async () => {
    const { doc, li } = await render({}, HOSTILE);
    expect(doc.querySelector('#pwn, img[onerror]')).toBeNull();
    expect(doc.querySelector('script#pwn')).toBeNull();
    expect(li.textContent).toContain('window.__pwned=1');
  });
});
