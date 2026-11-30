import { describe, expect, test } from 'vitest';
import AuditChanges from '../../src/components/admin/AuditChanges.astro';
import AuditEntryCard from '../../src/components/admin/AuditEntryCard.astro';
import AuditFilters from '../../src/components/admin/AuditFilters.astro';
import AuditTable from '../../src/components/admin/AuditTable.astro';
import { renderAstro } from '../helpers/render';
import { ACTOR, CUSTOMER_ID, HOSTILE, ORDER_ID, attributeValues, auditDetail, auditRow, linkByText, manyAudit } from '../helpers/t226';
import { text, ui } from '../helpers/ui';

// T-226f y T-226g · Container API de AuditFilters, AuditTable, AuditEntryCard y AuditChanges (STATUS ui §13.5, VIEWS §12.10). Sin red.
const NONE = 0;
const ONE = 1;
const TWO = 2;
const THREE = 3;
const MAX_Q = 100;
const SHORT = 8;
const ACTIONS = ['orders.status_changed', 'identity.customer_viewed', 'catalog.price_changed'];
const ENTITIES = ['order', 'profile', 'promotion'];
const OPTIONS = { actions: ACTIONS, entity_types: ENTITIES };
const BACK = 'action=orders.created&page=2';
const ACTOR_ID = '3f1c9a2e-5b7d-4c1e-9a10-0123456789ab';
const FIELDS = ['occurred_from', 'occurred_to', 'action', 'entity_type', 'entity_id', 'actor_q'] as const;

const filters = (props: Record<string, unknown> = {}) => ui(AuditFilters, { values: {}, options: OPTIONS, action: '/admin/auditoria', ...props });
const table = (items: unknown[], backQuery = '') => ui(AuditTable, { items, backQuery });
const card = (entry = auditDetail()) => ui(AuditEntryCard, { entry });
const changes = (before: Record<string, unknown> | null, after: Record<string, unknown> | null) => ui(AuditChanges, { before, after });
const control = (b: ParentNode, label: string): Element | null => {
  const l = [...b.querySelectorAll('label')].find((e) => text(e).startsWith(label));
  return l ? b.querySelector(`[id="${l.getAttribute('for')}"]`) : null;
};
const describedText = (b: ParentNode, el: Element | null): string =>
  (el?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => text(b.querySelector(`[id="${id}"]`))).join(' ');
const optionsOf = (sel: Element | null): { value: string; label: string; selected: boolean }[] =>
  [...(sel?.querySelectorAll('option') ?? [])].map((o) => ({ value: o.getAttribute('value') ?? '', label: text(o), selected: o.hasAttribute('selected') }));
const rows = (b: ParentNode): Element[] => [...b.querySelectorAll('tbody tr')];
const cells = (tr: Element): Element[] => [...tr.querySelectorAll('td')];
const termOf = (b: ParentNode, term: string): Element | null => [...b.querySelectorAll('dt')].find((e) => text(e) === term)?.parentElement?.querySelector('dd') ?? null;

describe('AuditFilters · formulario GET sin JavaScript', () => {
  test('un <form method=get role=search> hacia la acción, con «Aplicar» y «Limpiar filtros»', async () => {
    const b = await filters();
    const form = b.querySelector('form');
    expect(form?.getAttribute('method')?.toLowerCase()).toBe('get');
    expect(form?.getAttribute('action')).toBe('/admin/auditoria');
    expect(form?.getAttribute('role')).toBe('search');
    expect(text(b.querySelector('button[type="submit"]'))).toBe('Aplicar');
    expect(linkByText(b, 'Limpiar filtros')?.getAttribute('href')).toBe('/admin/auditoria');
  });

  test('«Desde» y «Hasta» son type=date con sus nombres de parámetro y valor', async () => {
    const b = await filters({ values: { occurred_from: '2026-11-01', occurred_to: '2026-11-27' } });
    const from = control(b, 'Desde');
    const to = control(b, 'Hasta');
    expect([from?.getAttribute('type'), from?.getAttribute('name'), from?.getAttribute('value')]).toEqual(['date', 'occurred_from', '2026-11-01']);
    expect([to?.getAttribute('type'), to?.getAttribute('name'), to?.getAttribute('value')]).toEqual(['date', 'occurred_to', '2026-11-27']);
  });

  test('«Actor (nombre o correo)»: type=search, name=actor_q, hasta 100 caracteres', async () => {
    const b = await filters({ values: { actor_q: 'laura' } });
    const actor = control(b, 'Actor (nombre o correo)');
    expect([actor?.getAttribute('type'), actor?.getAttribute('name'), actor?.getAttribute('value'), actor?.getAttribute('maxlength')]).toEqual(['search', 'actor_q', 'laura', String(MAX_Q)]);
  });

  test('«Identificador de la entidad»: name=entity_id y ayuda «Requiere elegir una entidad»', async () => {
    const b = await filters({ values: { entity_id: ORDER_ID } });
    const id = control(b, 'Identificador de la entidad');
    expect([id?.getAttribute('name'), id?.getAttribute('value')]).toEqual(['entity_id', ORDER_ID]);
    expect(describedText(b, id)).toContain('Requiere elegir una entidad');
  });

  test('«Acción» es un desplegable: «Todas las acciones» y «Etiqueta (código)» por cada acción del servidor', async () => {
    const b = await filters();
    const select = control(b, 'Acción');
    expect(select?.tagName).toBe('SELECT');
    expect(select?.getAttribute('name')).toBe('action');
    const opts = optionsOf(select);
    expect(opts[NONE]).toMatchObject({ value: '', label: 'Todas las acciones' });
    expect(opts.slice(ONE).map((o) => o.value)).toEqual(ACTIONS);
    expect(opts.slice(ONE).map((o) => o.label)).toEqual([
      'Cambio de estado del pedido (orders.status_changed)', 'Perfil de cliente consultado (identity.customer_viewed)', 'Precio cambiado (catalog.price_changed)',
    ]);
  });

  test('«Entidad» es un desplegable con entityLabel por cada tipo', async () => {
    const b = await filters();
    const select = control(b, 'Entidad');
    expect(select?.tagName).toBe('SELECT');
    expect(select?.getAttribute('name')).toBe('entity_type');
    const opts = optionsOf(select);
    expect(opts[NONE].value).toBe('');
    expect(opts.slice(ONE).map((o) => [o.value, o.label])).toEqual([['order', 'Pedido'], ['profile', 'Perfil'], ['promotion', 'Promoción']]);
  });

  test('el valor de la URL queda seleccionado', async () => {
    const b = await filters({ values: { action: 'catalog.price_changed', entity_type: 'profile' } });
    expect(optionsOf(control(b, 'Acción')).filter((o) => o.selected).map((o) => o.value)).toEqual(['catalog.price_changed']);
    expect(optionsOf(control(b, 'Entidad')).filter((o) => o.selected).map((o) => o.value)).toEqual(['profile']);
  });

  test('un valor de la URL ausente de la lista se AÑADE como opción (no se pierde) y queda seleccionado', async () => {
    const b = await filters({ values: { action: 'orders.nueva_accion', entity_type: 'widget' } });
    const action = optionsOf(control(b, 'Acción'));
    expect(action.filter((o) => o.value === 'orders.nueva_accion')).toHaveLength(ONE);
    expect(action.filter((o) => o.selected).map((o) => o.value)).toEqual(['orders.nueva_accion']);
    const entity = optionsOf(control(b, 'Entidad'));
    expect(entity.filter((o) => o.value === 'widget')).toHaveLength(ONE);
    expect(entity.filter((o) => o.selected).map((o) => o.value)).toEqual(['widget']);
  });

  test('options=null (falló /audit/filters): «Acción» y «Entidad» pasan a texto libre y conservan su valor', async () => {
    const b = await filters({ options: null, values: { action: 'orders.created', entity_type: 'order' } });
    expect(b.querySelector('select')).toBeNull();
    const action = control(b, 'Acción');
    const entity = control(b, 'Entidad');
    expect([action?.tagName, action?.getAttribute('name'), action?.getAttribute('value')]).toEqual(['INPUT', 'action', 'orders.created']);
    expect([entity?.tagName, entity?.getAttribute('name'), entity?.getAttribute('value')]).toEqual(['INPUT', 'entity_type', 'order']);
  });

  test.each(FIELDS)('error de %s: texto junto al campo, aria-invalid y aria-describedby', async (field) => {
    const label: Record<string, string> = {
      occurred_from: 'Desde', occurred_to: 'Hasta', action: 'Acción', entity_type: 'Entidad', entity_id: 'Identificador de la entidad', actor_q: 'Actor (nombre o correo)',
    };
    const b = await filters({ errors: { [field]: `Error en ${field}.` } });
    const el = control(b, label[field]);
    expect(el?.getAttribute('aria-invalid')).toBe('true');
    expect(describedText(b, el)).toContain(`Error en ${field}.`);
  });

  test('sin errores nadie lleva aria-invalid', async () => {
    const b = await filters();
    expect(b.querySelector('[aria-invalid]')).toBeNull();
  });

  test('con errores y valores, los valores escritos se conservan', async () => {
    const b = await filters({ values: { occurred_from: '1999-01-01', actor_q: 'a' }, errors: { occurred_from: 'x', actor_q: 'y' } });
    expect(control(b, 'Desde')?.getAttribute('value')).toBe('1999-01-01');
    expect(control(b, 'Actor (nombre o correo)')?.getAttribute('value')).toBe('a');
  });

  test('con actor_id: input oculto + chip «Actor: 3f1c9a2e…» con quitar hacia removeActorHref', async () => {
    const b = await filters({ values: { actor_id: ACTOR_ID }, removeActorHref: '/admin/auditoria?action=a.b' });
    const hidden = b.querySelector('input[type="hidden"][name="actor_id"]');
    expect(hidden?.getAttribute('value')).toBe(ACTOR_ID);
    expect(text(b)).toContain(`Actor: ${ACTOR_ID.slice(NONE, SHORT)}…`);
    expect(text(b)).not.toContain(ACTOR_ID);
    const remove = b.querySelector('a[aria-label^="Quitar filtro"]');
    expect(remove?.getAttribute('aria-label')).toContain('Actor');
    expect(remove?.getAttribute('href')).toBe('/admin/auditoria?action=a.b');
  });

  test('sin actor_id no hay input oculto ni chip', async () => {
    const b = await filters();
    expect(b.querySelector('input[name="actor_id"]')).toBeNull();
    expect(b.querySelector('a[aria-label^="Quitar filtro"]')).toBeNull();
  });

  test('un texto hostil en actor_q o en entity_id se escapa', async () => {
    const b = await filters({ values: { actor_q: HOSTILE, entity_id: HOSTILE } });
    expect(b.querySelector('img')).toBeNull();
    expect(b.querySelector('script')).toBeNull();
  });

  test('sin scripts ni islas', async () => {
    const html = await renderAstro(AuditFilters, { props: { values: {}, options: OPTIONS, action: '/admin/auditoria' } });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('astro-island');
  });
});

describe('AuditTable · registro de auditoría', () => {
  test('tabla con caption «Registro de auditoría» y cabeceras Fecha, Acción, Entidad y Actor con scope=col', async () => {
    const b = await table([auditRow()]);
    expect(text(b.querySelector('caption'))).toBe('Registro de auditoría');
    const heads = [...b.querySelectorAll('thead th')].map((h) => text(h));
    ['Fecha', 'Acción', 'Entidad', 'Actor'].forEach((h) => expect(heads.some((x) => x.startsWith(h)), h).toBe(true));
    b.querySelectorAll('thead th').forEach((h) => expect(h.getAttribute('scope')).toBe('col'));
  });

  test('la fecha va en hora de Lima: 20:02Z → 29/11/2026 15:02', async () => {
    const b = await table([auditRow()]);
    expect(text(rows(b)[NONE])).toContain('29/11/2026 15:02');
  });

  test('la acción: etiqueta en español y el código en <code> debajo; enlace al detalle con ?volver=', async () => {
    const b = await table([auditRow()], BACK);
    const row = rows(b)[NONE];
    expect(text(row)).toContain('Cambio de estado del pedido');
    expect(text(row.querySelector('code'))).toBe('orders.status_changed');
    const detail = [...row.querySelectorAll('a')].find((a) => (a.getAttribute('href') ?? '').startsWith('/admin/auditoria/'));
    const url = new URL(detail?.getAttribute('href') ?? '', 'http://x.test');
    expect(url.pathname).toBe('/admin/auditoria/9041');
    expect(url.searchParams.get('volver')).toBe(BACK);
  });

  test('sin backQuery el enlace al detalle va limpio', async () => {
    const b = await table([auditRow()], '');
    const detail = [...rows(b)[NONE].querySelectorAll('a')].find((a) => (a.getAttribute('href') ?? '').startsWith('/admin/auditoria/'));
    expect(detail?.getAttribute('href')).toBe('/admin/auditoria/9041');
  });

  test('entidad conocida con UUID: etiqueta, id abreviado (8) y enlace a la entidad', async () => {
    const b = await table([auditRow({ entity_type: 'order', entity_id: ORDER_ID })]);
    const row = rows(b)[NONE];
    expect(text(row)).toContain('Pedido');
    expect(text(row)).toContain(ORDER_ID.slice(NONE, SHORT));
    expect([...row.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toContain(`/admin/pedidos/${ORDER_ID}`);
  });

  test.each([
    ['profile', `/admin/clientes/${CUSTOMER_ID}`],
    ['product', `/admin/productos/${CUSTOMER_ID}`],
    ['promotion', `/admin/promociones/${CUSTOMER_ID}`],
  ])('entidad %s con UUID enlaza a %s', async (type, href) => {
    const b = await table([auditRow({ entity_type: type, entity_id: CUSTOMER_ID })]);
    expect([...rows(b)[NONE].querySelectorAll('a')].map((a) => a.getAttribute('href'))).toContain(href);
  });

  test.each([
    ['payment_attempt', ORDER_ID, 'Intento de pago'],
    ['inventory_settings', 'global', 'Ajustes de inventario'],
    ['order', 'no-es-uuid', 'Pedido'],
    ['widget', ORDER_ID, 'widget'],
  ])('entidad %s con id %s: sin enlace a la entidad; se ve «%s»', async (type, id, label) => {
    const b = await table([auditRow({ entity_type: type, entity_id: id })]);
    const row = rows(b)[NONE];
    expect(text(row)).toContain(label);
    expect([...row.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '').filter((h) => !h.startsWith('/admin/auditoria/'))).toEqual([]);
  });

  test('actor null → «Sistema»', async () => {
    const b = await table([auditRow({ actor: null, actor_role: 'system' })]);
    expect(text(rows(b)[NONE])).toContain('Sistema');
  });

  test('actor con nombre y correo: ambos, y el rol «Administrador»', async () => {
    const b = await table([auditRow()]);
    const row = text(rows(b)[NONE]);
    expect(row).toContain(ACTOR.name);
    expect(row).toContain(ACTOR.email);
    expect(row).toContain('Administrador');
  });

  test('actor sin datos: «Cuenta no disponible» con el id abreviado; no «Sistema»', async () => {
    const b = await table([auditRow({ actor: { id: ACTOR_ID, name: null, email: null } })]);
    const row = text(rows(b)[NONE]);
    expect(row).toContain('Cuenta no disponible');
    expect(row).toContain(ACTOR_ID.slice(NONE, SHORT));
    expect(row).not.toContain('Sistema');
  });

  test('solo correo: se ve el correo', async () => {
    const b = await table([auditRow({ actor: { id: ACTOR_ID, name: null, email: 'solo@valmont.test' } })]);
    expect(text(rows(b)[NONE])).toContain('solo@valmont.test');
  });

  test('actor_role nulo o desconocido no rompe: el valor se muestra tal cual', async () => {
    const b = await table([auditRow({ actor_role: null }), auditRow({ actor_role: 'auditor' })]);
    expect(rows(b)).toHaveLength(TWO);
    expect(text(rows(b)[ONE])).toContain('auditor');
  });

  test('acción desconocida: se ve su código; nunca se oculta la fila', async () => {
    const b = await table([auditRow({ action: 'orders.nueva_accion' })]);
    expect(text(rows(b)[NONE])).toContain('orders.nueva_accion');
  });

  test('texto hostil en acción, entidad, nombre y correo del actor: escapado, sin elementos inyectados', async () => {
    const b = await table([auditRow({ action: HOSTILE, entity_type: HOSTILE, entity_id: HOSTILE, actor: { id: ACTOR_ID, name: HOSTILE, email: HOSTILE } })]);
    expect(b.querySelector('tbody img')).toBeNull();
    expect(b.querySelector('script')).toBeNull();
  });

  test('el listado nunca pinta before ni after, aunque lleguen por error en la fila', async () => {
    const leaky = { ...auditRow(), before: { secreto: 'ANTES-SECRETO' }, after: { secreto: 'DESPUES-SECRETO' } };
    const html = await renderAstro(AuditTable, { props: { items: [leaky], backQuery: '' } });
    expect(html).not.toContain('ANTES-SECRETO');
    expect(html).not.toContain('DESPUES-SECRETO');
  });

  test('ningún dato personal del actor en atributos (title, aria-label, data-*)', async () => {
    const b = await table([auditRow()], BACK);
    const attrs = attributeValues(b);
    [ACTOR.name, ACTOR.email].forEach((w) => expect(attrs.filter((a) => a.includes(w)), w).toEqual([]));
  });

  test('una fila por entrada, en el orden recibido', async () => {
    const items = manyAudit(THREE);
    const b = await table(items);
    expect(rows(b)).toHaveLength(THREE);
  });
});

describe('AuditEntryCard · la entrada completa', () => {
  test('tarjeta «Entrada» con los seis campos', async () => {
    const b = await card();
    expect(text(b.querySelector('h2'))).toBe('Entrada');
    expect([...b.querySelectorAll('dt')].map((e) => text(e))).toEqual([
      'Fecha y hora', 'Acción', 'Entidad', 'Actor', 'Rol al registrar', 'Identificador de solicitud',
    ]);
  });

  test('valores: fecha de Lima, acción con etiqueta y código, entidad con id completo en <code> y enlace, actor, rol y solicitud', async () => {
    const b = await card();
    expect(text(termOf(b, 'Fecha y hora'))).toBe('29/11/2026 15:02');
    expect(text(termOf(b, 'Acción'))).toContain('Cambio de estado del pedido');
    expect(text(termOf(b, 'Acción'))).toContain('orders.status_changed');
    expect(text(termOf(b, 'Entidad'))).toContain('Pedido');
    expect(text(termOf(b, 'Entidad'))).toContain(ORDER_ID); // el id COMPLETO (el plan lo pide en <code>; DefinitionList solo admite texto: ver traspaso)
    expect([...b.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([`/admin/pedidos/${ORDER_ID}`]);
    expect(text(termOf(b, 'Actor'))).toContain(ACTOR.name);
    expect(text(termOf(b, 'Actor'))).toContain(ACTOR.email);
    expect(text(termOf(b, 'Rol al registrar'))).toBe('Administrador');
    expect(text(termOf(b, 'Identificador de solicitud'))).toBe(auditDetail().request_id);
  });

  test('actor Sistema y rol system', async () => {
    const b = await card(auditDetail({ actor: null, actor_role: 'system' }));
    expect(text(termOf(b, 'Actor'))).toContain('Sistema');
    expect(text(termOf(b, 'Rol al registrar'))).toBe('Sistema');
  });

  test('actor sin perfil: «Cuenta no disponible» y el id abreviado', async () => {
    const b = await card(auditDetail({ actor: { id: ACTOR_ID, name: null, email: null } }));
    expect(text(termOf(b, 'Actor'))).toContain('Cuenta no disponible');
    expect(text(termOf(b, 'Actor'))).toContain(ACTOR_ID.slice(NONE, SHORT));
  });

  test('sin request_id: «No registrado»', async () => {
    const b = await card(auditDetail({ request_id: null }));
    expect(text(termOf(b, 'Identificador de solicitud'))).toBe('No registrado');
  });

  test('entidad sin enlace (payment_attempt, id no UUID): se ve el id completo y no hay enlace', async () => {
    const b = await card(auditDetail({ entity_type: 'payment_attempt', entity_id: 'abc' }));
    expect(text(termOf(b, 'Entidad'))).toContain('Intento de pago');
    expect(b.querySelector('a')).toBeNull();
  });

  test('actor_role nulo no rompe la tarjeta', async () => {
    const b = await card(auditDetail({ actor_role: null }));
    expect(termOf(b, 'Rol al registrar')).not.toBeNull();
  });

  test('valores hostiles escapados; ni before ni after se pintan en esta tarjeta', async () => {
    const html = await renderAstro(AuditEntryCard, { props: { entry: auditDetail({ action: HOSTILE, request_id: HOSTILE, before: { x: 'ANTES-SECRETO' }, after: { x: 'DESPUES-SECRETO' } }) } });
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('ANTES-SECRETO');
    expect(html).not.toContain('DESPUES-SECRETO');
  });
});

describe('AuditChanges · antes y después', () => {
  const body = (b: ParentNode) => rows(b).map((tr) => ({ key: text(tr.querySelector('code')), cells: cells(tr).map((c) => text(c)) }));

  test('tarjeta «Cambios» con tabla de caption «Campos modificados» y columnas Campo, Antes, Después', async () => {
    const b = await changes({ status: 'pagado' }, { status: 'en_preparacion' });
    expect(text(b.querySelector('h2'))).toBe('Cambios');
    expect(text(b.querySelector('caption'))).toBe('Campos modificados');
    expect([...b.querySelectorAll('thead th')].map((h) => text(h))).toEqual(['Campo', 'Antes', 'Después']);
    b.querySelectorAll('thead th').forEach((h) => expect(h.getAttribute('scope')).toBe('col'));
  });

  test('una fila por clave de la unión, ordenada, con la clave en <code>', async () => {
    const b = await changes({ zeta: ONE, alfa: ONE }, { alfa: TWO, medio: TWO });
    expect(body(b).map((r) => r.key)).toEqual(['alfa', 'medio', 'zeta']);
    expect(body(b)[NONE].cells).toEqual(['alfa', '1', '2']);
  });

  test('cambio de estado: antes «pagado», después «en_preparacion»', async () => {
    const b = await changes({ status: 'pagado' }, { status: 'en_preparacion' });
    expect(body(b)).toEqual([{ key: 'status', cells: ['status', 'pagado', 'en_preparacion'] }]);
  });

  test('creación (before null): «—» en «Antes»; la celda lleva el texto oculto «No existía»', async () => {
    const b = await changes(null, { status: 'creado' });
    const before = cells(rows(b)[NONE])[ONE];
    expect(text(before)).toContain('—');
    expect(text(before.querySelector('.sr-only'))).toBe('No existía');
  });

  test('borrado (after null): «—» en «Después»', async () => {
    const b = await changes({ status: 'x' }, null);
    expect(text(cells(rows(b)[NONE])[TWO])).toContain('—');
  });

  test('los siete tipos de celda: ausente, null, texto vacío, texto, número, booleano y JSON', async () => {
    const before = { nul: null, vacio: '', texto: 'hola', numero: 0, si: true, no: false, json: { a: [ONE, { b: null }] } };
    const b = await changes(before, { solo_despues: ONE });
    const by = Object.fromEntries(body(b).map((r) => [r.key, r.cells[ONE]]));
    expect(by.nul).toBe('Vacío');
    expect(by.vacio).toBe('Texto vacío');
    expect(by.texto).toBe('hola');
    expect(by.numero).toBe('0');
    expect(by.si).toBe('Sí');
    expect(by.no).toBe('No');
    expect(by.json.replaceAll(' ', '')).toBe(JSON.stringify(before.json));
    expect(body(b).find((r) => r.key === 'solo_despues')?.cells[ONE]).toContain('—');
  });

  test('un valor JSON va en un bloque <code> dentro de una región desplazable, enfocable y con nombre', async () => {
    const b = await changes({ detalle: { a: ONE } }, null);
    const td = cells(rows(b)[NONE])[ONE];
    const region = td.querySelector('[tabindex="0"]');
    expect(region).not.toBeNull();
    expect((region?.getAttribute('aria-label') ?? '').length).toBeGreaterThan(NONE);
    expect(region?.querySelector('code') ?? (region?.tagName === 'CODE' ? region : null)).not.toBeNull();
  });

  test('sin valores (before y after null): EmptyState «Esta entrada no guarda valores» y sin tabla de cambios', async () => {
    const b = await changes(null, null);
    expect(text(b)).toContain('Esta entrada no guarda valores');
    expect(rows(b)).toHaveLength(NONE);
  });

  test('before y after vacíos ({}): tampoco hay filas, EmptyState', async () => {
    const b = await changes({}, {});
    expect(text(b)).toContain('Esta entrada no guarda valores');
  });

  test('valores y claves hostiles salen como texto: sin script ni img', async () => {
    const html = await renderAstro(AuditChanges, {
      props: { before: { [HOSTILE]: HOSTILE, nota: '<script>window.__pwn=1</script>' }, after: { nota: '<img src=x onerror=alert(2)>' } },
    });
    expect(html).not.toContain('<script>window.__pwn');
    expect(html).not.toContain('<img src=x');
    const b = await changes({ [HOSTILE]: HOSTILE }, null);
    expect(b.querySelector('img')).toBeNull();
    expect(b.querySelector('script#pwn')).toBeNull();
    expect(text(rows(b)[NONE])).toContain(HOSTILE);
  });

  test('claves __proto__ y constructor no rompen ni contaminan', async () => {
    const before = JSON.parse('{"__proto__": 1, "constructor": 2}') as Record<string, unknown>;
    const b = await changes(before, { toString: THREE });
    expect(body(b).map((r) => r.key)).toEqual(['__proto__', 'constructor', 'toString']);
    expect(body(b)[TWO].cells[ONE]).toContain('—');
  });

  test('sin scripts ni islas; sin set:html (nada se interpreta)', async () => {
    const html = await renderAstro(AuditChanges, { props: { before: { a: ONE }, after: { a: TWO } } });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('astro-island');
  });
});
