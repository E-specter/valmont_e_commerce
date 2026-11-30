import { afterEach, describe, expect, test, vi } from 'vitest';
import Auditoria from '../../src/pages/admin/auditoria/index.astro';
import { BEARER } from '../helpers/t129';
import {
  ACTOR, BACKEND_MSG, CUSTOMER_ID, HOSTILE, NO_STORE, ORDER_ID, PAGE_SIZE, ST, USER_ID, apiError, attributeValues, auditRow, installBackend, json, linkByText,
  manyAudit, pageOf, queryError, renderPage, type Init,
} from '../helpers/t226';
import { text } from '../helpers/ui';

vi.mock('astro:env/server', () => ({ API_BASE_URL: 'http://api.test:8000' }));

// T-226f · ruta GET /admin/auditoria con la Container API y un backend simulado de audit (SPEC §13.6). El registro es de solo inserción: la página
// solo lee (405 para lo demás). Lista y filtros se piden en paralelo; si /audit/filters falla, la lista sigue y «Acción» y «Entidad» pasan a texto libre.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const TOTAL = 45;
const WAIT_MS = 400;
const POLL_MS = 4;
const SHORT = 8;
const MAX_PAGE_SIZE = 50;
const PATH = '/admin/auditoria';
const FILTER_OPTIONS = { actions: ['orders.status_changed', 'identity.customer_viewed'], entity_types: ['order', 'profile'] };
const SERVER_ERRORS = [ST.SERVER_ERROR, ST.BAD_GATEWAY, ST.UNAVAILABLE, ST.GATEWAY_TIMEOUT];
const LEAK_WORDS = ['fetch failed', 'TypeError', 'ECONNREFUSED', 'stack', '.ts:', 'api.test', BACKEND_MSG, BEARER];
const ALL_FILTERS = `occurred_from=2026-11-01&occurred_to=2026-11-27&action=orders.status_changed&entity_type=order&entity_id=${ORDER_ID}&actor_id=${CUSTOMER_ID}&actor_q=laura`;

const get = (query = '', init: Init = {}) => renderPage(Auditoria, PATH, { ...init, query });
const okBackend = (over: Parameters<typeof installBackend>[0] = {}) =>
  installBackend({ log: (s) => json(pageOf([auditRow()], s)), filters: () => json(FILTER_OPTIONS), ...over });
const rows = (d: Document): Element[] => [...d.querySelectorAll('main tbody tr')];
const main = (d: Document): string => text(d.querySelector('main'));
const pager = (d: Document): HTMLAnchorElement[] => [...d.querySelectorAll('nav[aria-label="Paginación"] a')] as HTMLAnchorElement[];
const urlOf = (a: Element | null | undefined): URL => new URL(a?.getAttribute('href') ?? '', 'http://x.test');
const noLeaks = (html: string): void => LEAK_WORDS.forEach((w) => expect(html, w).not.toContain(w));
const control = (d: Document, label: string): Element | null => {
  const l = [...d.querySelectorAll('main label')].find((e) => text(e).startsWith(label));
  return l ? d.querySelector(`[id="${l.getAttribute('for')}"]`) : null;
};
const describedText = (d: Document, el: Element | null): string =>
  (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => text(d.querySelector(`[id="${id}"]`))).join(' ');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('acceso · requireAdmin (D-050)', () => {
  test('sin sesión: 302 al ingreso con next, no-store y ninguna llamada a la API', async () => {
    const be = okBackend();
    const { res } = await get('?action=orders.created', { session: null });
    expect(res.status).toBe(ST.FOUND);
    expect(res.headers.get('location')).toBe(`/ingresar?next=${encodeURIComponent(`${PATH}?action=orders.created`)}`);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(be.calls).toHaveLength(NONE);
  });

  test('un cliente: 403 «No tienes permiso», no-store, ni el registro ni los filtros se leen y no se ve ninguna entrada', async () => {
    const be = okBackend({ role: 'customer' });
    const { res, html } = await get();
    expect(res.status).toBe(ST.FORBIDDEN);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(html).toContain('No tienes permiso');
    expect(be.logs()).toHaveLength(NONE);
    expect(be.filters()).toHaveLength(NONE);
    [ACTOR.email, 'orders.status_changed', '<table'].forEach((w) => expect(html, w).not.toContain(w));
  });

  test('/identity/me 401: cierra la sesión y 302; 503: «no disponible»', async () => {
    const be = okBackend({ me: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const out = await get();
    expect(out.res.status).toBe(ST.FOUND);
    expect(out.signOut).toHaveBeenCalled();
    expect(be.logs()).toHaveLength(NONE);
    okBackend({ me: () => apiError(ST.UNAVAILABLE, 'internal_error') });
    expect((await get()).res.status).toBe(ST.UNAVAILABLE);
  });

  test('el backend responde 401 o 403 al registro: 302 con sesión cerrada, o «Sin permiso»', async () => {
    okBackend({ log: () => apiError(ST.UNAUTHORIZED, 'unauthenticated') });
    const a = await get();
    expect(a.res.status).toBe(ST.FOUND);
    expect(a.signOut).toHaveBeenCalled();
    okBackend({ log: () => apiError(ST.FORBIDDEN, 'forbidden') });
    const b = await get();
    expect(b.res.status).toBe(ST.FORBIDDEN);
    expect(b.res.headers.get('cache-control')).toContain('no-store');
  });
});

describe('GET /admin/auditoria · lectura', () => {
  test('200: un h1 «Auditoría», la descripción, title, noindex y respuesta privada', async () => {
    okBackend();
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(doc.querySelectorAll('h1')).toHaveLength(ONE);
    expect(text(doc.querySelector('h1'))).toBe('Auditoría');
    expect(main(doc)).toContain('Registro de solo lectura de las operaciones críticas.');
    expect(text(doc.querySelector('title'))).toBe('Auditoría · Backoffice · Valmont');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex');
    expect(res.headers.get('cache-control')).toBe(NO_STORE);
  });

  test('una lectura del registro y una de los filtros, ambas GET con el Bearer; ninguna otra llamada de datos', async () => {
    const be = okBackend();
    await get();
    expect(be.logs()).toHaveLength(ONE);
    expect(be.filters()).toHaveLength(ONE);
    expect(be.data()).toHaveLength(TWO);
    be.calls.forEach((c) => {
      expect(c.method).toBe('GET');
      expect(c.auth).toBe(`Bearer ${BEARER}`);
    });
    expect(be.filters()[NONE].params).toEqual({});
  });

  test('lista y filtros se piden a la vez: el registro no responde hasta que /audit/filters ya salió', async () => {
    let filtersSeen = false;
    let logSawFilters = false;
    installBackend({
      log: () =>
        new Promise<Response>((done) => {
          const started = Date.now();
          const poll = (): void => {
            if (filtersSeen || Date.now() - started > WAIT_MS) {
              logSawFilters = filtersSeen;
              done(json(pageOf([auditRow()])));
              return;
            }
            setTimeout(poll, POLL_MS);
          };
          poll();
        }),
      filters: () => {
        filtersSeen = true;
        return json(FILTER_OPTIONS);
      },
    });
    const { res } = await get();
    expect(res.status).toBe(ST.OK);
    expect(logSawFilters).toBe(true);
  });

  test('la fila: fecha de Lima, etiqueta y código de la acción, entidad con id abreviado, actor con nombre y correo, y rol', async () => {
    okBackend();
    const { doc } = await get();
    const row = text(rows(doc)[NONE]);
    expect(row).toContain('29/11/2026 15:02');
    expect(row).toContain('Cambio de estado del pedido');
    expect(row).toContain('orders.status_changed');
    expect(row).toContain('Pedido');
    expect(row).toContain(ORDER_ID.slice(NONE, SHORT));
    expect(row).toContain(ACTOR.name);
    expect(row).toContain(ACTOR.email);
    expect(row).toContain('Administrador');
  });

  test('actor null → «Sistema»; sin datos → «Cuenta no disponible» con id abreviado; acción y entidad desconocidas con su código', async () => {
    okBackend({
      log: (s) =>
        json(pageOf([
          auditRow({ id: ONE, actor: null, actor_role: 'system' }),
          auditRow({ id: TWO, actor: { id: USER_ID, name: null, email: null }, entity_type: 'profile', entity_id: CUSTOMER_ID }),
          auditRow({ id: THREE, action: 'orders.nueva_accion', entity_type: 'widget' }),
        ], s)),
    });
    const { doc } = await get();
    const [a, b, c] = rows(doc).map((r) => text(r));
    expect(a).toContain('Sistema');
    expect(b).toContain('Cuenta no disponible');
    expect(b).toContain(USER_ID.slice(NONE, SHORT));
    expect(c).toContain('orders.nueva_accion');
    expect(c).toContain('widget');
  });

  test('los enlaces de entidad solo existen para order, profile, product y promotion con UUID', async () => {
    okBackend({
      log: (s) =>
        json(pageOf([
          auditRow({ id: ONE, entity_type: 'order', entity_id: ORDER_ID }),
          auditRow({ id: TWO, entity_type: 'payment_attempt', entity_id: ORDER_ID }),
          auditRow({ id: THREE, entity_type: 'order', entity_id: 'no-es-uuid' }),
        ], s)),
    });
    const { doc } = await get();
    const entityLinks = (r: Element): string[] => [...r.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '').filter((h) => !h.startsWith(`${PATH}/`));
    const [first, second, third] = rows(doc).map(entityLinks);
    expect(first).toEqual([`/admin/pedidos/${ORDER_ID}`]);
    expect(second).toEqual([]);
    expect(third).toEqual([]);
  });

  test('la acción enlaza al detalle con ?volver= SIN actor_q (PV-3) y sin precarga', async () => {
    okBackend();
    const { doc } = await get('?action=orders.status_changed&actor_q=laura%40valmont.test&page=2');
    const detail = [...rows(doc)[NONE].querySelectorAll('a')].find((a) => (a.getAttribute('href') ?? '').startsWith(`${PATH}/`));
    const u = urlOf(detail);
    expect(u.pathname).toBe(`${PATH}/9041`);
    expect(u.searchParams.get('volver')).toBe('action=orders.status_changed&page=2');
    expect(detail?.getAttribute('href')).not.toContain('laura');
  });

  test('ningún before ni after aparece en la lista, aunque el servidor los envíe por error', async () => {
    okBackend({ log: (s) => json(pageOf([{ ...auditRow(), before: { x: 'ANTES-SECRETO' }, after: { x: 'DESPUES-SECRETO' } }], s)) });
    const { html } = await get();
    expect(html).not.toContain('ANTES-SECRETO');
    expect(html).not.toContain('DESPUES-SECRETO');
  });

  test('PV-2: sin islas ni scripts con datos; nombre y correo del actor fuera de atributos', async () => {
    okBackend();
    const { doc, html } = await get();
    expect(html).not.toContain('astro-island');
    [...doc.querySelectorAll('script')].forEach((s) => expect(s.textContent ?? '').not.toContain(ACTOR.email));
    const attrs = attributeValues(doc);
    [ACTOR.name, ACTOR.email].forEach((w) => expect(attrs.filter((a) => a.includes(w)), w).toEqual([]));
  });

  test('textos hostiles (acción, entidad, nombre y correo del actor) se pintan como texto', async () => {
    okBackend({ log: (s) => json(pageOf([auditRow({ action: HOSTILE, entity_type: HOSTILE, actor: { id: USER_ID, name: HOSTILE, email: HOSTILE } })], s)) });
    const { html, doc } = await get();
    expect(html).not.toContain('<script id="pwn">');
    expect(doc.querySelector('main img')).toBeNull();
  });

  test('«Auditoría» activa en el menú y sin «Pronto»', async () => {
    okBackend();
    const { doc } = await get();
    const nav = doc.querySelector('nav[aria-label="Administración"]');
    expect(nav?.querySelector('a[href="/admin/auditoria"]')?.getAttribute('aria-current')).toBe('page');
    expect(text(nav)).not.toContain('Pronto');
  });

  test('console limpia y sin Bearer en la página', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    okBackend();
    const { html } = await get(`?${ALL_FILTERS}`);
    expect(html).not.toContain(BEARER);
    spies.forEach((s) => expect(s).not.toHaveBeenCalled());
  });
});

describe('GET /admin/auditoria · la consulta sale solo de parseAuditQuery (lista blanca)', () => {
  test('sin parámetros solo viaja page_size', async () => {
    const be = okBackend();
    await get();
    expect(Object.keys(be.logs()[NONE].params)).toEqual(['page_size']);
    expect(Number(be.logs()[NONE].params.page_size)).toBeLessThanOrEqual(MAX_PAGE_SIZE);
  });

  test('cada filtro llega con su nombre exacto', async () => {
    const be = okBackend();
    await get(`?${ALL_FILTERS}&page=2`);
    expect(be.logs()[NONE].params).toMatchObject({
      occurred_from: '2026-11-01', occurred_to: '2026-11-27', action: 'orders.status_changed', entity_type: 'order', entity_id: ORDER_ID, actor_id: CUSTOMER_ID,
      actor_q: 'laura', page: '2',
    });
  });

  test('actor_id en mayúsculas se normaliza; fechas mal formadas y actor_id no UUID no viajan ni rompen la página', async () => {
    const be = okBackend();
    const { res } = await get(`?actor_id=${CUSTOMER_ID.toUpperCase()}`);
    expect(res.status).toBe(ST.OK);
    expect(be.logs()[NONE].params.actor_id).toBe(CUSTOMER_ID);
    const bad = okBackend();
    const out = await get('?occurred_from=27/11/2026&occurred_to=x&actor_id=no-es-uuid&page=0');
    expect(out.res.status).toBe(ST.OK);
    expect(Object.keys(bad.logs()[NONE].params)).toEqual(['page_size']);
  });

  test('2026-02-30 pasa la forma y lo juzga el servidor; entity_id viaja aunque falte entity_type', async () => {
    const be = okBackend();
    await get(`?occurred_from=2026-02-30&entity_id=${ORDER_ID}`);
    expect(be.logs()[NONE].params).toMatchObject({ occurred_from: '2026-02-30', entity_id: ORDER_ID });
    expect(be.logs()[NONE].params.entity_type).toBeUndefined();
  });

  test.each(['user_id', 'email', 'before', 'after', 'sort', '__proto__', 'constructor'])('la clave ajena %s nunca llega al backend', async (key) => {
    const be = okBackend();
    await get(`?${key}=x&action=orders.created`);
    expect(Object.keys(be.logs()[NONE].params).sort()).toEqual(['action', 'page_size']);
  });
});

describe('GET /admin/auditoria · filtros, chip de actor y paginación (sin JavaScript)', () => {
  test('el formulario es GET con role=search y conserva los valores escritos', async () => {
    okBackend();
    const { doc } = await get(`?${ALL_FILTERS}`);
    const form = doc.querySelector('main form[role="search"]');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(form?.getAttribute('action')).toBe(PATH);
    expect(control(doc, 'Desde')?.getAttribute('value')).toBe('2026-11-01');
    expect(control(doc, 'Hasta')?.getAttribute('value')).toBe('2026-11-27');
    expect(control(doc, 'Actor (nombre o correo)')?.getAttribute('value')).toBe('laura');
    expect(control(doc, 'Identificador de la entidad')?.getAttribute('value')).toBe(ORDER_ID);
  });

  test('«Acción» y «Entidad» son desplegables alimentados por /audit/filters', async () => {
    okBackend();
    const { doc } = await get('?action=orders.status_changed');
    const action = control(doc, 'Acción');
    expect(action?.tagName).toBe('SELECT');
    expect([...(action?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'))).toEqual(['', ...FILTER_OPTIONS.actions]);
    expect(control(doc, 'Entidad')?.tagName).toBe('SELECT');
  });

  test.each([
    ['5xx', () => apiError(ST.UNAVAILABLE, 'internal_error')],
    ['red', () => Promise.reject(new TypeError('fetch failed'))],
  ])('con /audit/filters caído (%s): la lista funciona y «Acción» y «Entidad» pasan a texto libre', async (_name, reply) => {
    okBackend({ filters: reply });
    const { res, doc, html } = await get('?action=orders.created&entity_type=order');
    expect(res.status).toBe(ST.OK);
    expect(rows(doc)).toHaveLength(ONE);
    expect(doc.querySelector('main select')).toBeNull();
    expect(control(doc, 'Acción')?.getAttribute('value')).toBe('orders.created');
    expect(control(doc, 'Entidad')?.getAttribute('value')).toBe('order');
    noLeaks(html);
  });

  test('con actor_id: chip «Actor: 3f1c9a2e…» quitable; quitarlo vuelve a la página 1 conservando el resto y no pinta el UUID entero', async () => {
    okBackend();
    const { doc } = await get(`?actor_id=${CUSTOMER_ID}&action=orders.status_changed&page=2`);
    expect(main(doc)).toContain(`Actor: ${CUSTOMER_ID.slice(NONE, SHORT)}…`);
    expect(main(doc)).not.toContain(CUSTOMER_ID);
    expect(doc.querySelector('main input[type="hidden"][name="actor_id"]')?.getAttribute('value')).toBe(CUSTOMER_ID);
    const remove = urlOf(doc.querySelector('main a[aria-label^="Quitar filtro"]'));
    expect(remove.pathname).toBe(PATH);
    expect([...remove.searchParams.entries()]).toEqual([['action', 'orders.status_changed']]);
  });

  test('sin actor_id no hay chip', async () => {
    okBackend();
    const { doc } = await get();
    expect(doc.querySelector('main a[aria-label^="Quitar filtro"]')).toBeNull();
    expect(doc.querySelector('main input[name="actor_id"]')).toBeNull();
  });

  test('la paginación conserva TODOS los filtros, también actor_id y actor_q', async () => {
    okBackend({ log: (s) => json(pageOf(manyAudit(PAGE_SIZE), s, { total: TOTAL })), filters: () => json(FILTER_OPTIONS) });
    const { doc } = await get(`?${ALL_FILTERS}&page=2`);
    const links = pager(doc);
    expect(links.length).toBeGreaterThan(ONE);
    links.forEach((a) => {
      const u = urlOf(a);
      expect(u.pathname).toBe(PATH);
      [['occurred_from', '2026-11-01'], ['occurred_to', '2026-11-27'], ['action', 'orders.status_changed'], ['entity_type', 'order'], ['entity_id', ORDER_ID], ['actor_id', CUSTOMER_ID], ['actor_q', 'laura']].forEach(
        ([k, v]) => expect(u.searchParams.get(k), `${k} en ${a.getAttribute('href')}`).toBe(v),
      );
    });
  });

  test('sin más de una página no hay paginación', async () => {
    okBackend();
    expect(pager((await get()).doc)).toHaveLength(NONE);
  });
});

describe('GET /admin/auditoria · estados', () => {
  test('vacío sin filtros: «El registro está vacío»', async () => {
    okBackend({ log: (s) => json(pageOf([], s)) });
    const { res, doc } = await get();
    expect(res.status).toBe(ST.OK);
    expect(main(doc)).toContain('El registro está vacío');
    expect(doc.querySelector('main table')).toBeNull();
  });

  test.each(['?action=orders.created', `?actor_id=${CUSTOMER_ID}`, '?occurred_from=2026-11-01', '?actor_q=zzz'])('vacío con filtros (%s): «No hay entradas con estos filtros» y «Limpiar filtros»', async (query) => {
    okBackend({ log: (s) => json(pageOf([], s)) });
    const { doc } = await get(query);
    expect(main(doc)).toContain('No hay entradas con estos filtros');
    expect(linkByText(doc, 'Limpiar filtros')?.getAttribute('href')).toBe(PATH);
  });

  test('página fuera de rango: «Esta página no existe» y «Ir a la página 1» con los filtros', async () => {
    okBackend({ log: (s) => json(pageOf([], s, { total: TOTAL })) });
    const { doc } = await get('?action=orders.created&page=9');
    expect(main(doc)).toContain('Esta página no existe');
    const u = urlOf(linkByText(doc, 'Ir a la página 1'));
    expect([u.pathname, u.searchParams.get('action'), u.searchParams.has('page')]).toEqual([PATH, 'orders.created', false]);
  });

  test.each(SERVER_ERRORS)('registro %i: 503 con «Reintentar» hacia la misma URL, sin tabla, no-store y sin trazas', async (status) => {
    okBackend({ log: () => apiError(status, 'internal_error') });
    const { res, doc, html } = await get('?action=orders.created');
    expect(res.status).toBe(ST.UNAVAILABLE);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(linkByText(doc, 'Reintentar')?.getAttribute('href')).toBe(`${PATH}?action=orders.created`);
    expect(doc.querySelector('main table')).toBeNull();
    noLeaks(html);
  });

  test('un 200 con otra forma es un 503, nunca un 500', async () => {
    okBackend({ log: () => json({ items: 'x', total: 'y' }) });
    expect((await get()).res.status).toBe(ST.UNAVAILABLE);
  });

  const FIELD_LABEL: Record<string, string> = {
    occurred_from: 'Desde', occurred_to: 'Hasta', action: 'Acción', entity_type: 'Entidad', entity_id: 'Identificador de la entidad', actor_q: 'Actor (nombre o correo)',
  };
  test.each([
    ['occurred_from', 'value_error', '?occurred_from=1999-01-01'],
    ['occurred_to', 'value_error', '?occurred_to=2101-01-01'],
    ['action', 'string_pattern_mismatch', '?action=NO%20VALIDA'],
    ['entity_type', 'value_error', '?entity_type=x'],
    ['entity_id', 'value_error', `?entity_id=${ORDER_ID}`],
    ['actor_q', 'too_many_matches', '?actor_q=a'],
  ])('422 de %s (%s): mensaje junto a su campo, valores conservados, sin tabla ni msg del servidor', async (field, type, query) => {
    okBackend({ log: () => queryError(field, type) });
    const { res, doc, html } = await get(query);
    expect([ST.OK, ST.UNPROCESSABLE]).toContain(res.status);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const el = control(doc, FIELD_LABEL[field]);
    expect(el?.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(doc, el).length).toBeGreaterThan(NONE);
    expect(doc.querySelector('main table')).toBeNull();
    expect(html).not.toContain(BACKEND_MSG);
  });

  test('422 de actor_q too_many_matches: «Hay demasiadas coincidencias. Escribe más del nombre o el correo.»', async () => {
    okBackend({ log: () => queryError('actor_q', 'too_many_matches') });
    const { doc } = await get('?actor_q=a');
    expect(describedText(doc, control(doc, 'Actor (nombre o correo)'))).toContain('Hay demasiadas coincidencias. Escribe más del nombre o el correo.');
  });

  test('422 de entity_id: «Indica el tipo de entidad y un identificador válido.»', async () => {
    okBackend({ log: () => queryError('entity_id', 'value_error') });
    const { doc } = await get(`?entity_id=${ORDER_ID}`);
    expect(describedText(doc, control(doc, 'Identificador de la entidad'))).toContain('Indica el tipo de entidad y un identificador válido.');
  });

  test('422 de fechas: «Usa una fecha entre 2000 y 2100.» y los valores escritos se conservan', async () => {
    okBackend({ log: () => queryError('occurred_from', 'value_error') });
    const { doc } = await get('?occurred_from=1999-01-01&action=orders.created');
    expect(describedText(doc, control(doc, 'Desde'))).toContain('Usa una fecha entre 2000 y 2100.');
    expect(control(doc, 'Desde')?.getAttribute('value')).toBe('1999-01-01');
    expect(control(doc, 'Acción')?.tagName).toBe('SELECT');
  });

  test.each([
    [ST.OK, () => json(pageOf([auditRow()]))],
    [ST.FORBIDDEN, () => apiError(ST.FORBIDDEN, 'forbidden')],
    [ST.UNPROCESSABLE, () => queryError('action')],
    [ST.UNAVAILABLE, () => apiError(ST.UNAVAILABLE, 'internal_error')],
  ])('una respuesta que llega a %i lleva Cache-Control no-store (PV-1)', async (_status, reply) => {
    okBackend({ log: reply });
    const { res } = await get();
    expect(res.headers.get('cache-control')).toContain('no-store');
  });
});

describe('solo lectura (AC-2, RT-CA1): todo método distinto de GET da 405 antes de cualquier llamada', () => {
  test.each(['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'])('%s → 405, Allow: GET, no-store y ninguna llamada a la API', async (method) => {
    const be = okBackend();
    const { res } = await get('', { method });
    expect(res.status).toBe(ST.METHOD_NOT_ALLOWED);
    expect(res.headers.get('allow')).toBe('GET');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(be.calls).toHaveLength(NONE);
  });
});
