import { describe, expect, test } from 'vitest';
import CustomerFilters from '../../src/components/admin/CustomerFilters.astro';
import CustomerProfile from '../../src/components/admin/CustomerProfile.astro';
import CustomersTable from '../../src/components/admin/CustomersTable.astro';
import { renderAstro, parseHtml } from '../helpers/render';
import { CUSTOMER_ID, HOSTILE, OTHER_ID, PERSON, attributeValues, customerDetail, customerRow, linkByText, manyCustomers } from '../helpers/t226';
import { text, ui } from '../helpers/ui';

// T-226d y T-226e · Container API de CustomerFilters, CustomersTable y CustomerProfile (STATUS ui §13.5, VIEWS §12.10, PV-1…PV-9). Sin red.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const FIVE = 5;
const TWELVE = 12;
const MAX_Q = 100;
const COLUMNS = ['Cliente', 'Correo', 'Rol', 'Pedidos', 'Alta'];
const ROLE_LABELS = ['Todos', 'Clientes', 'Administradores'];
const hrefForRole = (r: 'customer' | 'admin' | null): string => (r ? `/q/rol/${r}` : '/q/rol');
const BACK = 'page=2&role=admin';

const filters = (props: Record<string, unknown> = {}) => ui(CustomerFilters, { values: {}, action: '/admin/clientes', hrefForRole, ...props });
const table = (items: unknown[], backQuery = '') => ui(CustomersTable, { items, backQuery });
const profile = (customer = customerDetail()) => ui(CustomerProfile, { customer });
const chips = (b: ParentNode): HTMLAnchorElement[] => [...b.querySelectorAll('a[href]')].filter((a) => ROLE_LABELS.includes(text(a).replace('✓', '').trim())) as HTMLAnchorElement[];
const chip = (b: ParentNode, label: string): HTMLAnchorElement | undefined => chips(b).find((a) => text(a).replace('✓', '').trim() === label);
const rows = (b: ParentNode): Element[] => [...b.querySelectorAll('tbody tr')];
const cells = (tr: Element): string[] => [...tr.querySelectorAll('td')].map((c) => text(c));
const termOf = (b: ParentNode, term: string): string => {
  const dt = [...b.querySelectorAll('dt')].find((e) => text(e) === term);
  return text(dt?.parentElement?.querySelector('dd'));
};

describe('CustomerFilters · búsqueda y chips de rol (sin JavaScript)', () => {
  test('un <form method=get role=search> hacia la acción, con «Aplicar» y «Limpiar filtros»', async () => {
    const b = await filters();
    const form = b.querySelector('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(form?.getAttribute('action')).toBe('/admin/clientes');
    expect(form?.getAttribute('role')).toBe('search');
    expect(text(b.querySelector('button[type="submit"]'))).toBe('Aplicar');
    expect(linkByText(b, 'Limpiar filtros')?.getAttribute('href')).toBe('/admin/clientes');
  });

  test('«Nombre o correo»: type=search, name=q, hasta 100 caracteres, con etiqueta asociada', async () => {
    const b = await filters({ values: { q: 'ana' } });
    const input = b.querySelector('input[name="q"]');
    expect(input?.getAttribute('type')).toBe('search');
    expect(input?.getAttribute('maxlength')).toBe(String(MAX_Q));
    expect(input?.getAttribute('value')).toBe('ana');
    const label = b.querySelector(`label[for="${input?.getAttribute('id')}"]`);
    expect(text(label)).toBe('Nombre o correo');
  });

  test('un texto hostil en q se escapa: ni elemento ni atributo suelto', async () => {
    const b = await filters({ values: { q: `"><img src=x onerror=alert(1)>${HOSTILE}` } });
    expect(b.querySelector('img')).toBeNull();
    expect(b.querySelector('script')).toBeNull();
    expect([...b.querySelectorAll('*')].some((e) => e.hasAttribute('onerror'))).toBe(false);
  });

  test('tres chips de rol (Todos, Clientes, Administradores) como enlaces con el href de hrefForRole', async () => {
    const b = await filters();
    expect(chips(b).map((a) => text(a).replace('✓', '').trim())).toEqual(ROLE_LABELS);
    expect(chip(b, 'Todos')?.getAttribute('href')).toBe(hrefForRole(null));
    expect(chip(b, 'Clientes')?.getAttribute('href')).toBe(hrefForRole('customer'));
    expect(chip(b, 'Administradores')?.getAttribute('href')).toBe(hrefForRole('admin'));
  });

  test('sin rol: solo «Todos» lleva aria-current', async () => {
    const b = await filters();
    expect(chips(b).filter((a) => a.hasAttribute('aria-current')).map((a) => text(a).replace('✓', '').trim())).toEqual(['Todos']);
  });

  test.each([['customer', 'Clientes'], ['admin', 'Administradores']] as const)('role=%s: solo «%s» lleva aria-current; «Todos» deja de llevarlo', async (role, label) => {
    const b = await filters({ values: { role } });
    expect(chips(b).filter((a) => a.hasAttribute('aria-current')).map((a) => text(a).replace('✓', '').trim())).toEqual([label]);
  });

  test('con error: se pinta junto al campo, con aria-invalid y aria-describedby', async () => {
    const b = await filters({ values: { q: 'x' }, error: 'Revisa la búsqueda.' });
    const input = b.querySelector('input[name="q"]');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    const ids = (input?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    expect(ids.map((id) => text(b.querySelector(`[id="${id}"]`))).join(' ')).toContain('Revisa la búsqueda.');
  });

  test('sin error no hay aria-invalid', async () => {
    const b = await filters();
    expect(b.querySelector('input[name="q"]')?.hasAttribute('aria-invalid')).toBe(false);
  });

  test('no hay scripts ni islas', async () => {
    const html = await renderAstro(CustomerFilters, { props: { values: { q: 'ana' }, action: '/admin/clientes', hrefForRole } });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('astro-island');
  });
});

describe('CustomersTable · lista de clientes', () => {
  test('tabla con caption «Clientes» y las cinco columnas, con scope=col', async () => {
    const b = await table([customerRow()]);
    expect(text(b.querySelector('caption'))).toBe('Clientes');
    const heads = [...b.querySelectorAll('thead th')];
    expect(heads.map((h) => text(h))).toEqual(COLUMNS);
    heads.forEach((h) => expect(h.getAttribute('scope')).toBe('col'));
  });

  test('una fila por cliente con nombre, correo, rol, pedidos y alta en hora de Lima', async () => {
    const b = await table([customerRow()]);
    const [name, email, role, orders, created] = cells(rows(b)[NONE]);
    expect(name).toBe(PERSON.name);
    expect(email).toBe(PERSON.email);
    expect(role).toContain('Cliente');
    expect(orders).toBe('3');
    expect(created).toBe('26/10/2026 14:58');
  });

  test('«Pedidos» se alinea a la derecha (cabecera y celdas)', async () => {
    const b = await table([customerRow()]);
    expect([...b.querySelectorAll('thead th')][COLUMNS.indexOf('Pedidos')].getAttribute('data-align')).toBe('end');
    expect([...rows(b)[NONE].querySelectorAll('td')][COLUMNS.indexOf('Pedidos')].getAttribute('data-align')).toBe('end');
  });

  test('nombre y correo nulos: «Sin nombre» y «Sin correo»; la cadena vacía cuenta como nulo', async () => {
    const b = await table([customerRow({ full_name: null, email: null }), customerRow({ full_name: '', email: '' })]);
    rows(b).forEach((tr) => {
      expect(cells(tr)[NONE]).toBe('Sin nombre');
      expect(cells(tr)[ONE]).toBe('Sin correo');
    });
  });

  test('los dos roles con texto y forma (píldora), no solo color', async () => {
    const b = await table([customerRow({ role: 'customer' }), customerRow({ user_id: OTHER_ID, role: 'admin' })]);
    const pills = [...b.querySelectorAll('tbody .pill')];
    expect(pills.map((p) => text(p))).toEqual(['Cliente', 'Administrador']);
    pills.forEach((p) => expect(p.querySelector('.dot')).not.toBeNull());
    expect(new Set(pills.map((p) => p.getAttribute('data-tone'))).size).toBe(TWO);
  });

  test('order_count tal como llega: 0 y 12 (nunca se recalcula ni se oculta el cero)', async () => {
    const b = await table([customerRow({ order_count: 0 }), customerRow({ order_count: TWELVE })]);
    expect(rows(b).map((tr) => cells(tr)[COLUMNS.indexOf('Pedidos')])).toEqual(['0', '12']);
  });

  test('el nombre enlaza al detalle con ?volver= sin q, sin precarga y es el único enlace de la fila', async () => {
    const b = await table([customerRow()], BACK);
    const links = [...rows(b)[NONE].querySelectorAll('a')];
    expect(links).toHaveLength(ONE);
    const a = links[NONE];
    expect(a.getAttribute('data-astro-prefetch')).toBe('false');
    const url = new URL(a.getAttribute('href') ?? '', 'http://x.test');
    expect(url.pathname).toBe(`/admin/clientes/${CUSTOMER_ID}`);
    expect(url.searchParams.get('volver')).toBe(BACK);
    expect([...url.searchParams.keys()]).toEqual(['volver']);
  });

  test('sin backQuery el enlace va limpio, sin ?volver=', async () => {
    const b = await table([customerRow()], '');
    expect(rows(b)[NONE].querySelector('a')?.getAttribute('href')).toBe(`/admin/clientes/${CUSTOMER_ID}`);
  });

  test('ningún dato personal en atributos: ni title, ni aria-label, ni data-*, ni href (solo UUID y volver)', async () => {
    const b = await table([customerRow()], BACK);
    const attrs = attributeValues(b);
    [PERSON.name, PERSON.email, 'lucia', 'quispe'].forEach((w) => expect(attrs.filter((a) => a.toLowerCase().includes(w.toLowerCase())), w).toEqual([]));
  });

  test('texto hostil en nombre y correo: escapado, sin elementos inyectados', async () => {
    const b = await table([customerRow({ full_name: HOSTILE, email: HOSTILE })]);
    expect(b.querySelector('tbody img')).toBeNull();
    expect(b.querySelector('script')).toBeNull();
    expect(text(rows(b)[NONE])).toContain(HOSTILE);
  });

  test('20 filas se pintan todas, en el orden recibido', async () => {
    const items = manyCustomers(FIVE * TWO * TWO);
    const b = await table(items);
    expect(rows(b)).toHaveLength(items.length);
    expect(cells(rows(b)[NONE])[NONE]).toBe('Cliente 1');
  });

  test('no se inyecta JavaScript ni islas', async () => {
    const html = await renderAstro(CustomersTable, { props: { items: [customerRow()], backQuery: '' } });
    expect(html).not.toContain('astro-island');
    expect(html).not.toContain('<script');
  });
});

describe('CustomerProfile · perfil completo (D-069.2)', () => {
  test('tarjeta «Perfil» con los siete campos, en ese orden, sin fecha de nacimiento (D-072)', async () => {
    const b = await profile();
    expect(text(b.querySelector('h2'))).toBe('Perfil');
    expect([...b.querySelectorAll('dt')].map((e) => text(e))).toEqual([
      'Nombre', 'Correo', 'Teléfono', 'Rol', 'Alta', 'Política de privacidad', 'Comunicaciones',
    ]);
  });

  test('valores: nombre, correo, teléfono, rol, alta, privacidad y marketing', async () => {
    const b = await profile();
    expect(termOf(b, 'Nombre')).toBe(PERSON.name);
    expect(termOf(b, 'Correo')).toBe(PERSON.email);
    expect(termOf(b, 'Teléfono')).toBe(PERSON.phone);
    expect(termOf(b, 'Rol')).toContain('Cliente');
    expect(termOf(b, 'Alta')).toBe('26/10/2026 14:58');
    expect(termOf(b, 'Política de privacidad')).toBe('Versión 2026-11, aceptada el 26/10/2026 15:00');
    expect(termOf(b, 'Comunicaciones')).toBe('No acepta comunicaciones');
  });

  test('administrador y marketing true', async () => {
    const b = await profile(customerDetail({ role: 'admin', marketing_opt_in: true }));
    expect(termOf(b, 'Rol')).toContain('Administrador');
    expect(termOf(b, 'Comunicaciones')).toBe('Acepta comunicaciones');
  });

  test('aunque el payload traiga una fecha de nacimiento, la ficha no la pinta en ninguna forma (D-072)', async () => {
    for (const birth of [PERSON.birth, '2000-01-01', '1999-12-31']) {
      const b = await profile(customerDetail({ birth_date: birth }));
      expect([...b.querySelectorAll('dt')].map((e) => text(e))).not.toContain('Fecha de nacimiento');
      expect(b.textContent ?? '').not.toContain(birth);
      expect(b.textContent ?? '').not.toMatch(/nacimiento/i);
    }
    const html = await renderAstro(CustomerProfile, { props: { customer: customerDetail({ birth_date: PERSON.birth }) } });
    expect(html).not.toContain(PERSON.birth);
    expect(html).not.toContain(PERSON.birthText);
    expect(html).not.toContain('17/05/1990');
  });

  test('el HTML no contiene la fecha ISO, ni el teléfono ni el correo repetidos, ni preferences (PV-2)', async () => {
    const html = await renderAstro(CustomerProfile, { props: { customer: customerDetail({ birth_date: PERSON.birth }) } });
    expect(html).not.toContain(PERSON.birth);
    expect(html.split(PERSON.phone)).toHaveLength(TWO);
    expect(html.split(PERSON.email)).toHaveLength(TWO);
    expect(html).not.toContain(PERSON.birthText);
    expect(html.toLowerCase()).not.toContain('preferences');
  });

  test('el teléfono es texto, nunca un enlace tel:', async () => {
    const b = await profile();
    expect(b.querySelector('a[href^="tel:"]')).toBeNull();
    expect(b.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  test('ningún dato personal en atributos (title, aria-label, data-*, href, hidden)', async () => {
    const b = await profile(customerDetail({ birth_date: PERSON.birth }));
    const attrs = attributeValues(b);
    [PERSON.name, PERSON.email, PERSON.phone, PERSON.birth, PERSON.birthText].forEach((w) => expect(attrs.filter((a) => a.includes(w)), w).toEqual([]));
    expect(b.querySelector('[hidden]')).toBeNull();
    expect(b.querySelector('script[type="application/json"]')).toBeNull();
  });

  test('nulos con texto: nombre y teléfono «No registrado», correo «Sin correo», privacidad «No registrada»', async () => {
    const b = await profile(customerDetail({ full_name: null, email: null, phone: null, privacy_version: null, privacy_accepted_at: null }));
    expect(termOf(b, 'Nombre')).toBe('No registrado');
    expect(termOf(b, 'Correo')).toBe('Sin correo');
    expect(termOf(b, 'Teléfono')).toBe('No registrado');
    expect(termOf(b, 'Política de privacidad')).toBe('No registrada');
  });

  test('dos enlaces de auditoría con las URL exactas de VIEWS §12.10 (solo UUID y códigos)', async () => {
    const b = await profile();
    expect(linkByText(b, 'Ver su actividad')?.getAttribute('href')).toBe(`/admin/auditoria?actor_id=${CUSTOMER_ID}`);
    expect(linkByText(b, 'Ver quién consultó este perfil')?.getAttribute('href')).toBe(`/admin/auditoria?entity_type=profile&entity_id=${CUSTOMER_ID}`);
  });

  test('texto hostil en nombre, correo y teléfono: escapado, sin elementos inyectados', async () => {
    const html = await renderAstro(CustomerProfile, { props: { customer: customerDetail({ full_name: HOSTILE, email: HOSTILE, phone: HOSTILE }) } });
    const doc = parseHtml(html);
    expect(doc.querySelector('img')).toBeNull();
    expect(doc.querySelector('script#pwn')).toBeNull();
    expect(text(doc.querySelector('dl'))).toContain(HOSTILE);
  });

  test('sin JavaScript ni islas', async () => {
    const html = await renderAstro(CustomerProfile, { props: { customer: customerDetail() } });
    expect(html).not.toContain('astro-island');
    expect(html).not.toContain('<script');
  });
});
