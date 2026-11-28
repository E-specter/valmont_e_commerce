import { afterEach, describe, expect, test, vi } from 'vitest';
import { catalogHref, parseCatalogQuery } from '../../src/lib/catalog/query';
import { loginUrl } from '../../src/lib/server/guard';
import { BEARER, CACHE_PUBLIC, FOREIGN_ID, IDS, SECRET_TEXT, SESSION, WATCHES, cards, cartBody, hiddenFields, installCatalog, json, renderCatalog, watch, wishlistBody, wishlistItem, ORIGIN } from '../helpers/t155';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-155 · `/relojes` con `fetch` simulado: corazón por tarjeta, una sola lectura de la lista, `volver` desde `catalogHref(query)`,
// privacidad (sin sesión nada por usuario) y estados (502, vacío, fuera de rango). Sin middleware: aquí se prueba la página.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const SERVER_ERROR = 500;
const UNAUTHORIZED = 401;
const BAD_GATEWAY = 502;
const OK = 200;
const FOUND = 302;
const TOTAL_MANY = 60;
const WISH_N = 2;
const PAGE_SIZE = 24;
const INVALID = 422;
const GUEST = { session: null };
// Control o barra invertida: "/a\b" y "/a<LF>b" casan; "/a/b" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5B%5Cx00-%5Cx1f%5Cx7f%5C%5C%5D&flags=
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

const asGuest = (p = '/relojes') => renderCatalog(p, GUEST);

afterEach(() => vi.unstubAllGlobals());

const heartOf = (li: Element): Element | null => li.querySelector('.media form, .media a[href^="/ingresar"]');
const saved = (...ids: string[]) => () => json(wishlistBody({ items: ids.map((id, n) => wishlistItem({ product_id: id, slug: `x-${n}`, name: `X${n}` })), item_count: ids.length }));

describe('/relojes con sesión · corazones', () => {
  test('cada tarjeta lleva un corazón que refleja la lista del servidor (aria-pressed) y su etiqueta con el nombre', async () => {
    installCatalog({ wishlist: saved(IDS[ONE]) });
    const { res, doc } = await renderCatalog();
    expect(res.status).toBe(OK);
    const lis = cards(doc);
    expect(lis).toHaveLength(WATCHES.length);
    lis.forEach((li, n) => {
      const button = li.querySelector('.media form button') as Element;
      expect(button.getAttribute('aria-pressed')).toBe(String(n === ONE));
      expect(button.getAttribute('aria-label')).toBe(`Guardar ${WATCHES[n].name} en la lista de deseos`);
      expect(li.id).toBe(`reloj-${WATCHES[n].slug}`);
    });
  });

  test('el formulario envía exactamente _action, product_id y volver; cada uno al POST de su propio reloj', async () => {
    installCatalog({ wishlist: saved(IDS[NONE]) });
    const { doc } = await renderCatalog('/relojes');
    cards(doc).forEach((li, n) => {
      const w = WATCHES[n];
      const form = li.querySelector('form') as Element;
      expect(form.getAttribute('method')?.toLowerCase()).toBe('post');
      expect(form.getAttribute('action')).toBe(`/relojes/${w.slug}`);
      expect(hiddenFields(form)).toEqual({ _action: n === NONE ? 'wishlist-remove' : 'wishlist-add', product_id: w.id, volver: `/relojes#reloj-${w.slug}` });
    });
  });

  test('`volver` conserva filtros, orden y página (catalogHref de la consulta validada) + #reloj-{slug}', async () => {
    installCatalog({ wishlist: saved(), total: TOTAL_MANY });
    const path = '/relojes?category=clasica&sort=price_desc&available=1&price_min=1000&page=2';
    const { doc } = await renderCatalog(path);
    const { query } = parseCatalogQuery(new URL(`${ORIGIN}${path}`).searchParams);
    cards(doc).forEach((li, n) => {
      const volver = hiddenFields(li.querySelector('form') as Element).volver;
      expect(volver).toBe(`${catalogHref(query)}#reloj-${WATCHES[n].slug}`);
      const url = new URL(volver, ORIGIN);
      expect(url.pathname).toBe('/relojes');
      expect(Object.fromEntries(url.searchParams)).toEqual({ category: 'clasica', sort: 'price_desc', available: '1', price_min: '1000', page: '2' });
      expect(url.hash).toBe(`#reloj-${WATCHES[n].slug}`);
    });
  });

  test('una consulta hostil no llega al formulario: ni parámetros extra, ni `//`, ni `\\`, ni saltos de línea', async () => {
    installCatalog({ wishlist: saved(), total: TOTAL_MANY });
    const hostile = '/relojes?q=%2F%2Fevil.example%0D%0ASet-Cookie%3Ax&utm_source=x&volver=https%3A%2F%2Fevil.example&next=%2F%2Fevil&page=2&category=%5C%5Cevil&redirect=//evil';
    const { res, doc } = await renderCatalog(hostile);
    expect(res.status).toBe(OK);
    cards(doc).forEach((li) => {
      const volver = hiddenFields(li.querySelector('form') as Element).volver;
      expect(volver.startsWith('/relojes')).toBe(true);
      expect(volver.startsWith('//')).toBe(false);
      expect(volver).not.toMatch(CONTROL_OR_BACKSLASH);
      ['utm_source', 'redirect', 'evil.example/', 'next=', 'volver='].forEach((bad) => expect(volver, bad).not.toContain(bad));
      expect(new URL(volver, ORIGIN).origin).toBe(ORIGIN);
      const keys = [...new URL(volver, ORIGIN).searchParams.keys()];
      expect(keys.every((k) => ['q', 'page', 'category'].includes(k))).toBe(true);
    });
  });

  test('con filtros inválidos (valores ignorados) el `volver` sale de la consulta ya validada', async () => {
    installCatalog({ wishlist: saved() });
    const { doc } = await renderCatalog('/relojes?sort=bogus&page=abc&category=Oro%20Rosa&available=1');
    cards(doc).forEach((li, n) => expect(hiddenFields(li.querySelector('form') as Element).volver).toBe(`/relojes?available=1#reloj-${WATCHES[n].slug}`));
  });

  test('UNA sola lectura de /wishlist por carga (página + cabecera) y una de /cart; con el Bearer de la sesión', async () => {
    const backend = installCatalog({ wishlist: saved(IDS[NONE]) });
    await renderCatalog();
    expect(backend.wishReads()).toHaveLength(ONE);
    expect(backend.cartReads()).toHaveLength(ONE);
    expect(backend.privateCalls().every((c) => c.auth === `Bearer ${BEARER}`)).toBe(true);
    // La página no hace más llamadas de compra por su cuenta: las dos lecturas son las de la cabecera/memo.
    expect(backend.pageStoreCalls()).toEqual([]);
  });

  test('el catálogo público sigue sin enviar el Bearer', async () => {
    const backend = installCatalog();
    await renderCatalog();
    expect(backend.calls.filter((c) => c.url.includes('/catalog/')).every((c) => c.auth === null)).toBe(true);
  });

  test('la cabecera comparte esa lectura: el contador de deseos sale del mismo GET', async () => {
    const backend = installCatalog({ wishlist: saved(IDS[NONE], IDS[ONE]) });
    const { doc } = await renderCatalog();
    expect(doc.querySelector('header a[href="/cuenta/lista-de-deseos"]')?.getAttribute('aria-label')).toBe(`Lista de deseos, ${WISH_N} relojes guardados`);
    expect(backend.wishReads()).toHaveLength(ONE);
  });

  test('un reloj solo cuenta como guardado por su product_id; ids ajenos al catálogo se ignoran; un artículo no disponible sigue marcado', async () => {
    installCatalog({
      wishlist: () =>
        json(wishlistBody({ items: [wishlistItem({ product_id: FOREIGN_ID, slug: 'ajeno', name: 'Ajeno' }), wishlistItem({ product_id: IDS[TWO], slug: 'x', name: 'X', status: 'unavailable' })], item_count: TWO })),
    });
    const { doc } = await renderCatalog();
    expect(cards(doc).map((li) => li.querySelector('button')?.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });

  test('lista vacía: todos los corazones sin marcar con acción wishlist-add', async () => {
    installCatalog({ wishlist: saved() });
    const { doc } = await renderCatalog();
    cards(doc).forEach((li) => {
      expect(li.querySelector('button')?.getAttribute('aria-pressed')).toBe('false');
      expect(hiddenFields(li.querySelector('form') as Element)._action).toBe('wishlist-add');
    });
  });

  test.each([
    ['/wishlist 500', () => json({ error: { code: 'internal', message: SECRET_TEXT, details: null } }, SERVER_ERROR)],
    ['/wishlist 401', () => json({ error: { code: 'unauthorized', message: SECRET_TEXT, details: null } }, UNAUTHORIZED)],
    ['/wishlist con otra forma', () => json({ hola: 'mundo' })],
    [
      '/wishlist sin red',
      () => {
        throw new TypeError('fetch failed');
      },
    ],
  ] as [string, () => Response][])('si la lista falla (%s): el catálogo sale completo, 200, sin ningún corazón ni formulario y sin filtrar detalles', async (_n, wishlist) => {
    const backend = installCatalog({ wishlist });
    const { res, doc, html } = await renderCatalog();
    expect(res.status).toBe(OK);
    expect(cards(doc)).toHaveLength(WATCHES.length);
    WATCHES.forEach((w) => expect(html).toContain(w.name));
    expect(doc.querySelector('.media form, .media button, [aria-pressed], a[href^="/ingresar"]')).toBeNull();
    expect(doc.querySelector('main form[action^="/relojes/"]')).toBeNull();
    expect(html).not.toContain(SECRET_TEXT);
    expect(html).not.toContain('fetch failed');
    expect(html).not.toContain(BEARER);
    // La lectura que falla se hace una sola vez (no se reintenta por la cabecera ni por la página).
    expect(backend.wishReads()).toHaveLength(ONE);
    // Un corazón apagado sería falso: no hay corazón con sesión, tampoco como enlace de «ingresar».
    expect(cards(doc).map(heartOf)).toEqual(WATCHES.map(() => null));
  });

  test('la sesión no cambia el nombre ni el precio: el HTML con sesión solo añade el corazón', async () => {
    installCatalog({ wishlist: saved() });
    const [guest, member] = [await asGuest(), await renderCatalog()];
    const body = (d: Document): string[] => cards(d).map((li) => (li.querySelector('.body')?.textContent ?? '').replace(/\s+/g, ' ').trim());
    expect(body(member.doc)).toEqual(body(guest.doc));
  });
});

describe('/relojes sin sesión · corazón como enlace', () => {
  test.each([
    ['locals sin sesión (null)', GUEST],
    ['locals vacío', {}],
  ])('%s: CERO llamadas a /cart y /wishlist; el corazón es un enlace a /ingresar?next=<catálogo con consulta>', async (_n, locals) => {
    const backend = installCatalog();
    const path = '/relojes?category=clasica&sort=price_asc&page=2';
    const { res, doc } = await renderCatalog(path, locals);
    expect(res.status).toBe(OK);
    expect(backend.privateCalls()).toEqual([]);
    const { query } = parseCatalogQuery(new URL(`${ORIGIN}${path}`).searchParams);
    cards(doc).forEach((li, n) => {
      const a = li.querySelector('.media a') as Element;
      expect(a.getAttribute('href')).toBe(loginUrl(new URL(`${catalogHref(query)}#reloj-${WATCHES[n].slug}`, ORIGIN)));
      expect(new URL(a.getAttribute('href') ?? '', ORIGIN).searchParams.get('next')).toBe(catalogHref(query));
      expect(a.getAttribute('aria-label')).toBe(`Guardar ${WATCHES[n].name} en la lista de deseos`);
      expect(a.hasAttribute('aria-pressed')).toBe(false);
      expect(li.querySelector('form, input, button')).toBeNull();
    });
  });

  test('sin consulta: next=/relojes', async () => {
    installCatalog();
    const { doc } = await asGuest();
    expect(new URL(cards(doc)[NONE].querySelector('.media a')?.getAttribute('href') ?? '', ORIGIN).searchParams.get('next')).toBe('/relojes');
  });

  test('el HTML anónimo es idéntico para todos: no depende de lo que haya en la API de la lista ni en el carrito', async () => {
    installCatalog({ wishlist: saved(IDS[NONE], IDS[ONE]), cart: () => json(cartBody({ item_count: TWO })) });
    const a = await asGuest();
    installCatalog({ wishlist: saved(), cart: () => json(cartBody({ item_count: NONE })) });
    const b = await asGuest();
    expect(b.html).toBe(a.html);
    expect(a.html).not.toContain('aria-pressed');
    expect(a.html).not.toContain('wishlist-add');
    expect(a.html).not.toContain('wishlist-remove');
    expect(a.html).not.toContain(SESSION.email);
    expect(a.html).not.toContain(SESSION.userId);
  });

  test('conserva Cache-Control público (el middleware añade Vary: Cookie y lo pisa solo con sesión)', async () => {
    installCatalog();
    const { res } = await asGuest('/relojes?category=clasica');
    expect(res.headers.get('cache-control')).toBe(CACHE_PUBLIC);
  });

  test('un `volver` hostil tampoco llega al enlace de ingresar', async () => {
    installCatalog();
    const { doc } = await asGuest('/relojes?q=%2F%2Fevil.example&redirect=https%3A%2F%2Fevil.example');
    cards(doc).forEach((li) => {
      const href = li.querySelector('.media a')?.getAttribute('href') ?? '';
      const next = new URL(href, ORIGIN).searchParams.get('next') ?? '';
      expect(next.startsWith('/relojes')).toBe(true);
      expect(next).not.toContain('redirect');
      expect(next.startsWith('//')).toBe(false);
    });
  });
});

describe('/relojes · estructura de la tarjeta', () => {
  test.each([
    ['con sesión', undefined],
    ['sin sesión', GUEST],
  ])('%s: un solo enlace al reloj por tarjeta; el corazón no está dentro de un <a>; sin <a> ni <form> anidados', async (_n, locals) => {
    installCatalog({ wishlist: saved(IDS[ONE]) });
    const { doc } = await renderCatalog('/relojes', locals ?? { session: SESSION });
    cards(doc).forEach((li, n) => {
      const toWatch = [...li.querySelectorAll('a')].filter((a) => a.getAttribute('href') === `/relojes/${WATCHES[n].slug}`);
      expect(toWatch).toHaveLength(ONE);
      expect(toWatch[NONE].closest('.media')).toBeNull();
      const heart = heartOf(li) as Element;
      expect(heart).not.toBeNull();
      expect(heart.closest('a:not([href^="/ingresar"])')).toBeNull();
      expect(li.querySelector('a a, a form, a button, a input, form form, form a')).toBeNull();
      expect(li.querySelectorAll('h2')).toHaveLength(ONE);
    });
    const ids = cards(doc).map((li) => li.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('/relojes · estados que siguen funcionando', () => {
  test('error del catálogo (502): aviso con reintento, sin tarjetas ni corazones, Cache-Control no-store', async () => {
    installCatalog({ products: () => json({ error: { code: 'internal', message: SECRET_TEXT, details: null } }, SERVER_ERROR), wishlist: saved() });
    const { res, doc, html } = await renderCatalog();
    expect(res.status).toBe(BAD_GATEWAY);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(doc.querySelector('form[action^="/relojes/"], [aria-pressed]')).toBeNull();
    expect(cards(doc)).toHaveLength(NONE);
    expect(html).not.toContain(SECRET_TEXT);
  });

  test('catálogo vacío: estado vacío, sin lista de tarjetas ni corazones, con y sin sesión', async () => {
    installCatalog({ items: [], total: NONE, wishlist: saved() });
    const member = await renderCatalog();
    const guest = await asGuest();
    [member, guest].forEach(({ res, doc, html }) => {
      expect(res.status).toBe(OK);
      expect(html).toContain('Ningún reloj coincide con tu búsqueda');
      expect(cards(doc)).toHaveLength(NONE);
      expect(doc.querySelector('[aria-pressed], form[action^="/relojes/"]')).toBeNull();
    });
  });

  test('página fuera de rango sigue redirigiendo (302) a la última', async () => {
    installCatalog({ items: [], total: TOTAL_MANY });
    const { res } = await renderCatalog('/relojes?page=99');
    expect(res.status).toBe(FOUND);
    expect(res.headers.get('location')).toBe(catalogHref({ page: Math.ceil(TOTAL_MANY / PAGE_SIZE) }));
  });

  test('filtro rechazado por el servidor (422): aviso y sin corazones', async () => {
    installCatalog({ products: () => json({ error: { code: 'validation_error', message: SECRET_TEXT, details: null } }, INVALID), wishlist: saved() });
    const { res, doc } = await renderCatalog('/relojes?q=x');
    expect(res.status).toBe(OK);
    expect(doc.querySelector('[aria-pressed], form[action^="/relojes/"]')).toBeNull();
  });

  test('un reloj agotado también lleva su corazón (guardarlo no depende del stock)', async () => {
    installCatalog({ items: [watch(0, { availability: { status: 'out_of_stock', lead_time_days: null } })], wishlist: saved() });
    const { doc } = await renderCatalog();
    expect(doc.querySelector('#reloj-reloj-0 form button')).not.toBeNull();
  });
});
