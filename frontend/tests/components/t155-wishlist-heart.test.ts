import { execFileSync } from 'node:child_process';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, test } from 'vitest';
import ProductGrid from '../../src/components/catalog/ProductGrid.astro';
import WishlistHeart from '../../src/components/catalog/WishlistHeart.astro';
import { loginUrl } from '../../src/lib/server/guard';
import { IDS, hiddenFields, watch, WATCHES } from '../helpers/t155';
import { parseHtml } from '../helpers/render';
import { text } from '../helpers/ui';

// T-155 · WishlistHeart y ProductGrid (`hearts`) con la Container API. Contrato: STATUS ui «T-155» (firmas y criterios).
const NONE = 0;
const ONE = 1;
const THREE = 3;
const SIZE = '32';
const ORIGIN = 'http://localhost:4321';
const BASE_COMMIT = 'e93dcf7'; // ProductCard no debe cambiar respecto a este commit (T-155; base actualizada tras T-219, e93dcf7)
const BACK = '/relojes?category=clasica&sort=price_desc&page=2#reloj-tourbillon';
const PRODUCT_ID = IDS[NONE];
// Caracteres que no deben quedar sin codificar en un segmento: "a/b" y "a b" casan; "a%2Fb" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5B%2F%3F%23%20%5D&flags=
const RAW_SEGMENT_CHARS = /[/?# ]/;

type Props = { productId: string; slug: string; name: string; saved: boolean; signedIn: boolean; back: string };
const base: Props = { productId: PRODUCT_ID, slug: 'tourbillon-aurora', name: 'Tourbillon Aurora', saved: false, signedIn: true, back: BACK };

async function heart(over: Partial<Props> = {}): Promise<Document> {
  const container = await AstroContainer.create();
  const html = await container.renderToString(WishlistHeart, { props: { ...base, ...over }, request: new Request(`${ORIGIN}/relojes`) });
  return parseHtml(html);
}
async function grid(props: Record<string, unknown>): Promise<Document> {
  const container = await AstroContainer.create();
  const html = await container.renderToString(ProductGrid, { props: { products: WATCHES, label: 'Relojes', ...props }, request: new Request(`${ORIGIN}/relojes`) });
  return parseHtml(html);
}
const urlOf = (href: string | null): URL => new URL(href ?? '', ORIGIN);

describe('WishlistHeart · con sesión', () => {
  test('no guardado: un formulario POST al reloj, tres campos ocultos exactos y botón de envío sin marcar', async () => {
    const doc = await heart();
    const forms = doc.querySelectorAll('form');
    expect(forms).toHaveLength(ONE);
    const form = forms[NONE];
    expect(form.getAttribute('method')?.toLowerCase()).toBe('post');
    expect(form.getAttribute('action')).toBe('/relojes/tourbillon-aurora');
    expect(hiddenFields(form)).toEqual({ _action: 'wishlist-add', product_id: PRODUCT_ID, volver: BACK });
    expect(form.querySelectorAll('input')).toHaveLength(THREE);
    form.querySelectorAll('input').forEach((i) => expect(i.getAttribute('type')).toBe('hidden'));
    const button = form.querySelector('button') as Element;
    expect(button.getAttribute('type')).toBe('submit');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('data-size')).toBe(SIZE);
    expect(button.querySelector('svg')).not.toBeNull();
    expect(form.querySelector('a')).toBeNull();
  });

  test('guardado: acción wishlist-remove y aria-pressed="true"; el resto igual', async () => {
    const form = (await heart({ saved: true })).querySelector('form') as Element;
    expect(hiddenFields(form)).toEqual({ _action: 'wishlist-remove', product_id: PRODUCT_ID, volver: BACK });
    expect(form.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
  });

  test('la etiqueta es constante (no cambia con el estado) y lleva el nombre del reloj', async () => {
    const [off, on] = await Promise.all([heart(), heart({ saved: true })]);
    const label = 'Guardar Tourbillon Aurora en la lista de deseos';
    expect(off.querySelector('button')?.getAttribute('aria-label')).toBe(label);
    expect(on.querySelector('button')?.getAttribute('aria-label')).toBe(label);
  });

  test('un nombre con tildes, comillas y signos se conserva exacto en la etiqueta (sin romper el atributo)', async () => {
    const name = `Reloj "Ébano" & O'Neil <b>`;
    const doc = await heart({ name });
    expect(doc.querySelector('button')?.getAttribute('aria-label')).toBe(`Guardar ${name} en la lista de deseos`);
    expect(doc.querySelector('b')).toBeNull();
    expect(doc.querySelectorAll('button')).toHaveLength(ONE);
  });

  test('un slug con caracteres a codificar va codificado en la acción, y no se refleja sin más', async () => {
    const doc = await heart({ slug: 'a b/ñ?x=1#y' });
    const action = doc.querySelector('form')?.getAttribute('action') ?? '';
    expect(action).toBe(`/relojes/${encodeURIComponent('a b/ñ?x=1#y')}`);
    expect(action.slice('/relojes/'.length)).not.toMatch(RAW_SEGMENT_CHARS);
  });

  test('no hay precios, ids de usuario ni otros campos: solo los tres del contrato de T-062', async () => {
    const form = (await heart()).querySelector('form') as Element;
    const names = [...form.querySelectorAll('[name]')].map((e) => e.getAttribute('name'));
    expect(names.sort()).toEqual(['_action', 'product_id', 'volver']);
  });
});

describe('WishlistHeart · sin sesión', () => {
  test('es un enlace a ingresar con `next` interno (sin fragmento), sin formulario ni aria-pressed ni campos', async () => {
    const doc = await heart({ signedIn: false });
    expect(doc.querySelector('form, input, button')).toBeNull();
    const a = doc.querySelector('a') as Element;
    expect(doc.querySelectorAll('a')).toHaveLength(ONE);
    expect(a.hasAttribute('aria-pressed')).toBe(false);
    expect(a.getAttribute('aria-label')).toBe('Guardar Tourbillon Aurora en la lista de deseos');
    expect(a.getAttribute('data-size')).toBe(SIZE);
    const href = a.getAttribute('href') ?? '';
    expect(href.startsWith('/ingresar?next=')).toBe(true);
    const next = urlOf(href).searchParams.get('next') ?? '';
    expect(next).toBe('/relojes?category=clasica&sort=price_desc&page=2');
    expect(next.startsWith('/') && !next.startsWith('//') && !next.includes('#')).toBe(true);
  });

  test('produce lo mismo que `loginUrl` de guard.ts para las mismas entradas', async () => {
    const backs = ['/relojes', '/relojes?q=%C3%A1%26b&category=clasica#reloj-x', '/relojes?price_min=1000&page=3#reloj-tourbillon-aurora'];
    await Promise.all(
      backs.map(async (back) => {
        const href = (await heart({ signedIn: false, back })).querySelector('a')?.getAttribute('href');
        expect(href, back).toBe(loginUrl(new URL(back, ORIGIN)));
      }),
    );
  });

  test('`saved` no cambia nada sin sesión (un anónimo nunca ve un corazón marcado)', async () => {
    const [a, b] = await Promise.all([heart({ signedIn: false, saved: false }), heart({ signedIn: false, saved: true })]);
    expect(b.body.innerHTML).toBe(a.body.innerHTML);
  });
});

describe('ProductGrid · hearts', () => {
  test('sin `hearts`: ningún corazón, ningún formulario; el <li> lleva id reloj-{slug}', async () => {
    const doc = await grid({});
    expect(doc.querySelector('form, button, input')).toBeNull();
    expect(doc.querySelector('[class*="action"]')).toBeNull();
    expect([...doc.querySelectorAll('ul > li')].map((li) => li.id)).toEqual(WATCHES.map((w) => `reloj-${w.slug}`));
  });

  test('sin `hearts` el <li> solo añade el id (sin otros atributos nuevos) y la tarjeta no gana contenedor de acción', async () => {
    const doc = await grid({});
    [...doc.querySelectorAll('ul > li')].forEach((li) => {
      const extra = [...li.attributes].map((a) => a.name).filter((n) => n !== 'id' && n !== 'class' && !n.startsWith('data-astro-cid'));
      expect(extra).toEqual([]);
      expect(li.querySelector('.media')?.children.length).toBe(ONE);
    });
  });

  test('con sesión: un formulario por tarjeta, de su reloj, con `volver` = back + #reloj-{slug} y el estado del servidor', async () => {
    const saved = new Set([IDS[ONE]]);
    const doc = await grid({ hearts: { signedIn: true, saved, back: '/relojes?category=clasica&page=2' } });
    const lis = [...doc.querySelectorAll('ul > li')];
    expect(lis).toHaveLength(WATCHES.length);
    lis.forEach((li, n) => {
      const w = WATCHES[n];
      const forms = li.querySelectorAll('form');
      expect(forms).toHaveLength(ONE);
      const form = forms[NONE];
      expect(form.getAttribute('action')).toBe(`/relojes/${w.slug}`);
      expect(hiddenFields(form)).toEqual({
        _action: saved.has(w.id) ? 'wishlist-remove' : 'wishlist-add',
        product_id: w.id,
        volver: `/relojes?category=clasica&page=2#reloj-${w.slug}`,
      });
      expect(form.querySelector('button')?.getAttribute('aria-pressed')).toBe(String(saved.has(w.id)));
      expect(form.querySelector('button')?.getAttribute('aria-label')).toBe(`Guardar ${w.name} en la lista de deseos`);
    });
  });

  test('sin sesión: un enlace a ingresar por tarjeta y ningún formulario ni campo', async () => {
    const doc = await grid({ hearts: { signedIn: false, saved: new Set<string>(), back: '/relojes?sort=price_asc' } });
    expect(doc.querySelector('form, input, button')).toBeNull();
    const hearts = [...doc.querySelectorAll('a[href^="/ingresar"]')];
    expect(hearts).toHaveLength(WATCHES.length);
    hearts.forEach((a) => expect(urlOf(a.getAttribute('href')).searchParams.get('next')).toBe('/relojes?sort=price_asc'));
  });

  test('estructura: cada tarjeta mantiene un solo enlace al reloj; el corazón no está dentro de ningún <a> y no hay <a> ni <form> anidados', async () => {
    const doc = await grid({ hearts: { signedIn: true, saved: new Set<string>(), back: '/relojes' } });
    [...doc.querySelectorAll('ul > li')].forEach((li, n) => {
      const toWatch = [...li.querySelectorAll('a')].filter((a) => a.getAttribute('href') === `/relojes/${WATCHES[n].slug}`);
      expect(toWatch).toHaveLength(ONE);
      expect(li.querySelectorAll('a')).toHaveLength(ONE);
      expect(li.querySelector('form')?.closest('a')).toBeNull();
      expect(li.querySelector('button')?.closest('a')).toBeNull();
      expect(li.querySelector('a a, a form, a button, form form')).toBeNull();
      expect(li.querySelector('.media')?.contains(li.querySelector('form'))).toBe(true);
      expect(text(li.querySelector('h3, h2, h4'))).toBe(WATCHES[n].name);
    });
  });

  test('el corazón no sustituye ni oculta nombre ni precio de la tarjeta', async () => {
    const [plain, hearted] = await Promise.all([grid({}), grid({ hearts: { signedIn: true, saved: new Set<string>(), back: '/relojes' } })]);
    const strip = (d: Document): string[] => [...d.querySelectorAll('li')].map((li) => text(li.querySelector('.body')));
    expect(strip(hearted)).toEqual(strip(plain));
  });

  test('ids repetidos: un slug por <li>; sin `hearts` y con `hearts` el id es el mismo', async () => {
    const a = await grid({});
    const b = await grid({ products: [watch(0)], hearts: { signedIn: true, saved: new Set<string>(), back: '/relojes' } });
    expect(a.querySelector('li')?.id).toBe('reloj-reloj-0');
    expect(b.querySelector('li')?.id).toBe('reloj-reloj-0');
  });
});

describe('ProductCard queda sin cambios', () => {
  test('ProductCard.astro no difiere de la base (marcado ni estilos)', () => {
    const run = (): string => execFileSync('git', ['diff', BASE_COMMIT, '--', 'src/components/catalog/ProductCard.astro'], { encoding: 'utf8' });
    expect(run()).toBe('');
  });
});
