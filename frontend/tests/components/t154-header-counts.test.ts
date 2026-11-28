import { describe, expect, test } from 'vitest';
import SiteHeader from '../../src/components/layout/SiteHeader.astro';
import { renderAstro, parseHtml } from '../helpers/render';

// T-154 · SiteHeader con `counts?` (STATUS ui «T-154 > Resultado esperado / Criterios»). Container API; se localiza por rol, nombre y atributos.
// Contadores: badge `aria-hidden`, número en el nombre accesible, 0 no se pinta, `99+` por encima de 99, compact intacta.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const NINETY_NINE = 99;
const HUNDRED = 100;
const OVER = 120;
const MANY = 150;

// Espacios en blanco consecutivos: "a  b c" casa; "abc" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cs%2B&flags=g
const WS = /\s+/g;
// Un dígito: "Carrito 3" casa; "Carrito" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cd&flags=
const DIGIT = /\d/;
// Todo lo que no es dígito: "a3b" casa en "a" y "b"; "33" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5CD&flags=g
const NON_DIGIT = /\D/g;
// Clase badge en el HTML: 'class="x badge"' casa; 'class="iconbtn"' no.
// Probar: https://regex101.com/?flavor=javascript&regex=class%3D%22%5B%5E%22%5D*%5Cbbadge%5Cb&flags=
const BADGE_CLASS = /class="[^"]*\bbadge\b/;

type Component = Parameters<typeof renderAstro>[0];
type Counts = { cart: number; wishlist: number } | null | undefined;

const html = (props: Record<string, unknown> = {}): Promise<string> => renderAstro(SiteHeader as Component, { props });
const header = async (counts?: Counts, extra: Record<string, unknown> = {}): Promise<Document> => parseHtml(await html(counts === undefined ? extra : { counts, ...extra }));
const WISH = 'a[href="/cuenta/lista-de-deseos"]';
const CART = 'a[href="/carrito"]';
const ACCOUNT = 'a[href="/cuenta"]';
const badges = (doc: Document): Element[] => [...doc.querySelectorAll('.badge')];
const badgeOf = (doc: Document, link: string): Element | null => doc.querySelector(link)?.closest('.site-header__access')?.querySelector('.badge') ?? null;
const labelOf = (doc: Document, link: string): string | null => doc.querySelector(link)?.getAttribute('aria-label') ?? null;
const text = (el: Element | null): string => (el?.textContent ?? '').replace(WS, ' ').trim();
const focusables = (doc: Document): number => doc.querySelectorAll('a[href], button, input, [tabindex]').length;

describe('sin contadores: `counts` ausente, null o en cero → la cabecera de siempre', () => {
  test.each([
    ['ausente', undefined],
    ['null', null],
    ['ceros', { cart: NONE, wishlist: NONE }],
  ] as [string, Counts][])('%s: nombres exactos «Carrito» y «Lista de deseos», sin badges', async (_n, counts) => {
    const doc = await header(counts);
    expect(labelOf(doc, CART)).toBe('Carrito');
    expect(labelOf(doc, WISH)).toBe('Lista de deseos');
    expect(labelOf(doc, ACCOUNT)).toBe('Mi cuenta');
    expect(badges(doc)).toHaveLength(NONE);
  });

  test('ausente, null y ceros producen el MISMO HTML (el 0 no se pinta ni se oculta con CSS)', async () => {
    const [a, b, c] = await Promise.all([html(), html({ counts: null }), html({ counts: { cart: NONE, wishlist: NONE } })]);
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(a).not.toMatch(/class="[^"]*\bbadge\b/);
  });

  test('un número negativo tampoco se pinta', async () => {
    const doc = await header({ cart: -ONE, wishlist: -THREE });
    expect(badges(doc)).toHaveLength(NONE);
    expect(labelOf(doc, CART)).toBe('Carrito');
    expect(labelOf(doc, WISH)).toBe('Lista de deseos');
  });
});

describe('con contadores', () => {
  test('1 → «Carrito, 1 reloj» y «Lista de deseos, 1 reloj guardado» (singular)', async () => {
    const doc = await header({ cart: ONE, wishlist: ONE });
    expect(labelOf(doc, CART)).toBe('Carrito, 1 reloj');
    expect(labelOf(doc, WISH)).toBe('Lista de deseos, 1 reloj guardado');
  });

  test('3 y 2 → plural, cada número en su acceso', async () => {
    const doc = await header({ cart: THREE, wishlist: TWO });
    expect(labelOf(doc, CART)).toBe('Carrito, 3 relojes');
    expect(labelOf(doc, WISH)).toBe('Lista de deseos, 2 relojes guardados');
    expect(text(badgeOf(doc, CART))).toBe('3');
    expect(text(badgeOf(doc, WISH))).toBe('2');
    expect(badges(doc)).toHaveLength(TWO);
  });

  test('solo el carrito con número → un único badge, en la bolsa; «Mi cuenta» nunca lleva badge', async () => {
    const doc = await header({ cart: THREE, wishlist: NONE });
    expect(badges(doc)).toHaveLength(ONE);
    expect(text(badgeOf(doc, CART))).toBe('3');
    expect(badgeOf(doc, WISH)).toBeNull();
    expect(labelOf(doc, WISH)).toBe('Lista de deseos');
    expect(badgeOf(doc, ACCOUNT)).toBeNull();
  });

  test('solo la lista con número → un único badge, en el corazón', async () => {
    const doc = await header({ cart: NONE, wishlist: ONE });
    expect(badges(doc)).toHaveLength(ONE);
    expect(text(badgeOf(doc, WISH))).toBe('1');
    expect(badgeOf(doc, CART)).toBeNull();
    expect(labelOf(doc, CART)).toBe('Carrito');
  });

  test.each([
    [NINETY_NINE, '99'],
    [HUNDRED, '99+'],
    [OVER, '99+'],
    [MANY, '99+'],
  ])('%i → se muestra «%s», y el nombre accesible conserva el número real', async (n, shown) => {
    const doc = await header({ cart: n, wishlist: n });
    expect(text(badgeOf(doc, CART))).toBe(shown);
    expect(text(badgeOf(doc, WISH))).toBe(shown);
    expect(labelOf(doc, CART)).toBe(`Carrito, ${n} relojes`);
    expect(labelOf(doc, WISH)).toBe(`Lista de deseos, ${n} relojes guardados`);
  });

  test('el badge es decorativo (aria-hidden), de conteo amarillo, y no es enfocable ni interactivo', async () => {
    const doc = await header({ cart: THREE, wishlist: TWO });
    badges(doc).forEach((b) => {
      expect(b.getAttribute('aria-hidden')).toBe('true');
      expect(b.getAttribute('data-kind')).toBe('count');
      expect(b.getAttribute('data-tone')).toBe('yellow');
      expect(b.hasAttribute('tabindex')).toBe(false);
      expect(b.closest('a, button')).toBeNull();
      expect(b.querySelector('a, button, input')).toBeNull();
    });
  });

  test('no entra en el orden de tabulación: los mismos enlaces y botones que sin contadores', async () => {
    const [without, withCounts] = [await header(), await header({ cart: OVER, wishlist: THREE })];
    expect(focusables(withCounts)).toBe(focusables(without));
    expect([...withCounts.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).toEqual([...without.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')));
  });

  test('el nombre accesible no cambia con el texto del badge (el número va solo en aria-label, sin duplicarse)', async () => {
    const doc = await header({ cart: THREE, wishlist: TWO });
    expect(text(doc.querySelector(CART))).not.toMatch(DIGIT);
    expect(text(doc.querySelector(CART)?.parentElement ?? null).replace(NON_DIGIT, '')).toBe('3');
  });

  test('aria-current sigue en su acceso y la tinta/relleno de la página actual no depende de los contadores', async () => {
    const onCart = await header({ cart: THREE, wishlist: TWO }, { currentPath: '/carrito' });
    expect(onCart.querySelector(CART)?.getAttribute('aria-current')).toBe('page');
    expect(onCart.querySelector(WISH)?.hasAttribute('aria-current')).toBe(false);
    expect(onCart.querySelector(ACCOUNT)?.hasAttribute('aria-current')).toBe(false);
    const onList = await header({ cart: THREE, wishlist: TWO }, { currentPath: '/cuenta/lista-de-deseos' });
    expect(onList.querySelector(WISH)?.getAttribute('aria-current')).toBe('page');
    expect(onList.querySelector(ACCOUNT)?.hasAttribute('aria-current')).toBe(false);
  });

  test('el resto del marcado no cambia: buscador, menú, enlaces de navegación y damero', async () => {
    const [a, b] = [await header(), await header({ cart: THREE, wishlist: TWO })];
    const rest = (d: Document): string[] => [...d.querySelectorAll('nav a, form[role="search"] *, .checkerboard, #menu-principal button')].map((e) => e.outerHTML);
    expect(rest(b)).toEqual(rest(a));
    expect(b.querySelectorAll('header')).toHaveLength(ONE);
  });
});

describe('variante compact: no se toca', () => {
  test('con `counts` produce el mismo HTML que sin ellos y no pinta accesos ni badges', async () => {
    const plain = await html({ variant: 'compact' });
    const withCounts = await html({ variant: 'compact', counts: { cart: THREE, wishlist: TWO } });
    expect(withCounts).toBe(plain);
    const doc = parseHtml(withCounts);
    expect(badges(doc)).toHaveLength(NONE);
    expect(doc.querySelector(CART)).toBeNull();
    expect(doc.querySelector(WISH)).toBeNull();
  });
});

describe('sin sesión el marcado es el de hoy salvo el envoltorio de los accesos', () => {
  test('los accesos van en span.site-header__access; su contenido (IconButton) conserva href, nombre y atributos', async () => {
    const doc = await header();
    const wraps = [...doc.querySelectorAll('.site-header__access')];
    expect(wraps).toHaveLength(TWO);
    expect(wraps.map((w) => w.tagName)).toEqual(['SPAN', 'SPAN']);
    expect(wraps.map((w) => w.querySelector('a')?.getAttribute('href'))).toEqual(['/cuenta/lista-de-deseos', '/carrito']);
    wraps.forEach((w) => expect(w.querySelector('a')?.getAttribute('data-size')).toBe('44'));
  });
});
