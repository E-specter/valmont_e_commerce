import { describe, expect, test } from 'vitest';
import OrderLineMini from '../../src/components/cart/OrderLineMini.astro';
import { formatMoney, type Money } from '../../src/lib/format';
import { text, ui } from '../helpers/ui';

// T-152 · OrderLineMini (STATUS ui §11.7): miniatura (`width`/`height` explícitos), nombre, cantidad, importe opcional y detalle.
// Sin imagen: bloque del token con role="img" y «Sin imagen de {name}». El total llega hecho (no se calcula).
const NONE = 0;
const ONE = 1;
const SIZES = [50, 60, 96] as const;
const LONG = 120;
const money = (amount: number): Money => ({ amount, currency: 'PEN' });
const LINE_TOTAL = money(2_500_000);
const IMAGE = { url: 'https://img.valmont.test/aurum.jpg', alt: 'Cronógrafo Aurum, vista frontal' };
const NAME = 'Cronógrafo Aurum';
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

const render = async (props: Record<string, unknown> = {}) => {
  const body = await ui(OrderLineMini, { name: NAME, image: IMAGE, quantity: 2, ...props });
  return { body, img: body.querySelector('img'), placeholder: body.querySelector('[role="img"]'), content: norm(text(body)), link: body.querySelector('a') };
};

describe('con imagen', () => {
  test('<img> con src, alt de la imagen y dimensiones explícitas (sin saltos de maquetación)', async () => {
    const { img } = await render();
    expect(img?.getAttribute('src')).toBe(IMAGE.url);
    expect(img?.getAttribute('alt')).toBe(IMAGE.alt);
    const [w, h] = [Number(img?.getAttribute('width')), Number(img?.getAttribute('height'))];
    expect(w).toBeGreaterThan(NONE);
    expect(h).toBeGreaterThan(NONE);
    expect(w).toBe(h);
  });

  test('no pinta el marcador de «sin imagen»', async () => {
    const { placeholder } = await render();
    expect(placeholder).toBeNull();
  });

  test.each(SIZES)('size=%i → width y height son ese tamaño', async (size) => {
    const { img } = await render({ size });
    expect(img?.getAttribute('width')).toBe(String(size));
    expect(img?.getAttribute('height')).toBe(String(size));
  });

  test('sin `size` usa uno de los tres tamaños del diseño', async () => {
    const { img } = await render();
    expect(SIZES.map(String)).toContain(img?.getAttribute('width'));
  });

  test('un alt con comillas y etiquetas no rompe el atributo (RT-5)', async () => {
    const alt = '"><script>alert(1)</script>';
    const { body, img } = await render({ image: { url: IMAGE.url, alt } });
    expect(body.querySelector('script')).toBeNull();
    expect(img?.getAttribute('alt')).toBe(alt);
  });
});

describe('sin imagen', () => {
  test('bloque con role="img" y el nombre accesible «Sin imagen de {name}», y ningún <img>', async () => {
    const { img, placeholder } = await render({ image: null });
    expect(img).toBeNull();
    expect(placeholder).not.toBeNull();
    expect(placeholder?.getAttribute('aria-label')).toBe(`Sin imagen de ${NAME}`);
  });

  test('el nombre del producto con HTML no inyecta nodos en el aria-label', async () => {
    const hostile = '"><img src=x onerror=alert(1)>';
    const { body, placeholder } = await render({ image: null, name: hostile });
    expect(body.querySelectorAll('img')).toHaveLength(NONE);
    expect(placeholder?.getAttribute('aria-label')).toBe(`Sin imagen de ${hostile}`);
  });
});

describe('nombre, cantidad, importe y detalle', () => {
  test('muestra el nombre y la cantidad', async () => {
    const { content } = await render({ quantity: 3 });
    expect(content).toContain(NAME);
    expect(content).toMatch(/\b3\b/);
  });

  test('con `total` muestra el importe con formatMoney', async () => {
    const { content } = await render({ total: LINE_TOTAL });
    expect(content).toContain(norm(formatMoney(LINE_TOTAL)));
  });

  test.each([[null], [undefined]])('total=%j → no pinta ningún importe', async (total) => {
    const { content } = await render({ total });
    expect(content).not.toContain('S/');
  });

  test('un total de cero SÍ se pinta (cero no es "sin importe")', async () => {
    const { content } = await render({ total: money(NONE) });
    expect(content).toContain(norm(formatMoney(money(NONE))));
  });

  test('con `detail` lo muestra; con null no deja rastro', async () => {
    expect((await render({ detail: 'Ref. VM-0001' })).content).toContain('Ref. VM-0001');
    expect((await render({ detail: null })).content).not.toMatch(/null|undefined/);
  });

  test('no calcula nada: el importe mostrado es el recibido aunque no coincida con cantidad × algo', async () => {
    const odd = money(777_700);
    const { content } = await render({ quantity: 4, total: odd });
    expect(content).toContain(norm(formatMoney(odd)));
    expect(content).not.toContain(norm(formatMoney(money(odd.amount * 4))));
  });
});

describe('enlace opcional', () => {
  test('con `href` el producto es un enlace a esa ruta', async () => {
    const { link } = await render({ href: '/relojes/cronografo-aurum' });
    expect(link?.getAttribute('href')).toBe('/relojes/cronografo-aurum');
  });

  test('sin `href` no hay ningún enlace', async () => {
    expect((await render()).link).toBeNull();
  });

  test('con enlace, el nombre accesible del enlace incluye el nombre del reloj (no es un «clic aquí»)', async () => {
    const { link } = await render({ href: '/relojes/x' });
    expect(`${text(link)} ${link?.getAttribute('aria-label') ?? ''}`).toContain(NAME);
  });
});

describe('seguridad y texto largo', () => {
  const HOSTILE = '<img src=x onerror=alert(1)>';

  test('nombre, detalle y alt con HTML se escapan', async () => {
    const { body, content } = await render({ name: HOSTILE, detail: HOSTILE, image: { url: IMAGE.url, alt: 'ok' } });
    expect(body.querySelectorAll('img')).toHaveLength(ONE);
    expect(content).toContain(HOSTILE);
  });

  test('un nombre de 120 caracteres sin espacios se pinta completo', async () => {
    const long = 'W'.repeat(LONG);
    expect((await render({ name: long })).content).toContain(long);
  });

  test('no emite scripts ni importa nada de servidor (solo props)', async () => {
    expect((await render()).body.querySelector('script')).toBeNull();
  });
});
