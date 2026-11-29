import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import * as api from '../../src/lib/api/admin-inventory';
import { exportedType, fnSignature, fromSchema, fromType, keysOfShape, list, rec, requiredOfShape, type Shape, type Spec } from '../helpers/openapi-shape';
import { cleanQuery, recorder, wire } from '../helpers/t144';
import { movement, PRODUCT, stockDetail } from '../helpers/t211';
import { snippetDiagnostics } from '../helpers/ts-snippet';

// T-211 · contrato (api-contract-review §6): tipos y llamadas de lib/api/admin-inventory.ts frente al OpenAPI de
// /api/v1/inventory/admin/*. Copia recortada de /openapi.json (create_app().openapi(), 2026-11-29):
// tests/helpers/fixtures/openapi-inventory.json. Los tipos se leen con el compilador de TypeScript.
const HERE = dirname(fileURLToPath(import.meta.url));
const SPEC = JSON.parse(readFileSync(join(HERE, '../helpers/fixtures/openapi-inventory.json'), 'utf8')) as Spec;
const FILE = 'admin-inventory.ts';
const PREFIX = '/api/v1';
const ONE = 1;
const TWO = 2;
const THREE = 3;
const MAX_PAGE_SIZE = 48;
const MAX_PAGE = 1000;
const MAX_Q = 100;
const MAX_NOTE = 500;
const MAX_INT = 2147483647;
const HEAD = `import { recordMovement, type MovementInput, type MovementInputKind } from './admin-inventory';\nimport type { Transport } from './http';\ndeclare const t: Transport;\n`;

const schema = (n: string) => rec(SPEC.components.schemas[n]);
const props = (n: string) => rec(schema(n).properties);
const ref = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const op = (template: string, method: string) => rec(rec(SPEC.paths[`${PREFIX}${template}`])[method]);
const okSchema = (template: string, method: string) => {
  const r = rec(op(template, method).responses);
  return rec(rec(rec(r['200'] ?? r['201']).content)['application/json']).schema;
};
const queryParams = (template: string) => list(op(template, 'get').parameters).map(rec);

describe('tipos de respuesta ≡ esquemas del OpenAPI (campos, obligatoriedad, nulabilidad, tipos y enums)', () => {
  test.each([
    ['StockItem', 'StockItemOut'],
    ['StockMovement', 'StockMovementOut'],
    ['StockItemDetail', 'StockItemDetailOut'],
    ['StockMovementKind', 'MovementKind'],
    ['StockStatus', 'AvailabilityStatus'],
  ])('tipo %s ≡ esquema %s', (tsName, schemaName) => {
    expect(fromType(FILE, exportedType(FILE, tsName))).toEqual(fromSchema(SPEC, ref(schemaName)));
  });

  test('InventorySettings ≡ SettingsOut', () => {
    expect(fromType(FILE, exportedType(FILE, 'InventorySettings'))).toEqual(fromSchema(SPEC, ref('SettingsOut')));
  });

  test('las funciones devuelven lo que declara el OpenAPI (200 o 201)', () => {
    const cases: [string, string, string, string][] = [
      ['getStock', '/inventory/admin/stock/{product_id}', 'get', 'StockItemDetailOut'],
      ['recordMovement', '/inventory/admin/stock/{product_id}/movements', 'post', 'StockMovementOut'],
      ['getInventorySettings', '/inventory/admin/settings', 'get', 'SettingsOut'],
      ['updateInventorySettings', '/inventory/admin/settings', 'patch', 'SettingsOut'],
      ['listStock', '/inventory/admin/stock', 'get', 'StockPageOut'],
    ];
    cases.forEach(([fn, template, method, name]) => {
      expect(rec(okSchema(template, method)).$ref, `${fn} ${method} ${template}`).toBe(`#/components/schemas/${name}`);
      expect(fnSignature(FILE, fn).awaited, fn).toEqual(fromSchema(SPEC, ref(name)));
    });
  });

  test('los campos anulables del contrato siguen siendo anulables y obligatorios (no se estrechan)', () => {
    const m = fromType(FILE, exportedType(FILE, 'StockMovement')) as Extract<Shape, { kind: 'object' }>;
    ['note', 'actor_id', 'order_id'].forEach((f) => {
      expect(m.props[f].shape.nullable, f).toBe(true);
      expect(m.props[f].required, f).toBe(true);
    });
  });
});

describe('cuerpo de entrada ≡ MovementIn y SettingsIn', () => {
  test('MovementInput lleva exactamente kind, quantity y note; solo note es opcional', () => {
    const shape = fromType(FILE, exportedType(FILE, 'MovementInput'));
    expect(keysOfShape(shape)).toEqual(Object.keys(props('MovementIn')).sort());
    expect(requiredOfShape(shape)).toEqual((list(schema('MovementIn').required) as string[]).slice().sort());
  });

  test('MovementInputKind ≡ MovementIn.kind (los 4 tipos que acepta el servidor, sin venta)', () => {
    const ts = fromType(FILE, exportedType(FILE, 'MovementInputKind'));
    expect(ts).toEqual(fromSchema(SPEC, props('MovementIn').kind));
    expect((ts as Extract<Shape, { kind: 'enum' }>).values).not.toContain('venta');
  });

  test('recordMovement: el segundo parámetro es MovementInput y no acepta `venta` (comprobado con el compilador)', () => {
    expect(snippetDiagnostics(`${HEAD}recordMovement(t, 'x', { kind: 'merma', quantity: 1, note: 'n' });\n`)).toEqual([]);
    expect(snippetDiagnostics(`${HEAD}recordMovement(t, 'x', { kind: 'venta', quantity: 1 });\n`).length).toBeGreaterThan(0);
    expect(snippetDiagnostics(`${HEAD}const k: MovementInputKind = 'venta';\n`).length).toBeGreaterThan(0);
  });

  test('MovementInput no admite campos de identidad ni de importes (comprobado con el compilador)', () => {
    ['user_id', 'actor_id', 'order_id', 'on_hand'].forEach((field) => {
      const d = snippetDiagnostics(`${HEAD}const i: MovementInput = { kind: 'entrada', quantity: 1, ${field}: 'x' };\n`);
      expect(d.length, field).toBeGreaterThan(0);
    });
  });

  test('un cuerpo real cumple MovementIn: claves, enum, rango de quantity y largo de note', async () => {
    const { transport, last } = recorder(() => movement());
    await api.recordMovement(transport, PRODUCT, { kind: 'ajuste_inventario', quantity: 0, note: 'x'.repeat(MAX_NOTE) });
    const body = wire(last().body) as Record<string, unknown>;
    const p = props('MovementIn') as Record<string, Record<string, unknown>>;
    expect(Object.keys(body).filter((k) => !(k in p))).toEqual([]); // additionalProperties: false
    expect((p.kind.enum as string[]).includes(String(body.kind))).toBe(true);
    expect(p.quantity.minimum).toBe(0);
    expect(p.quantity.maximum).toBe(MAX_INT);
    expect(String(body.note).length).toBeLessThanOrEqual(MAX_NOTE);
    const note = rec(list(p.note.anyOf).map(rec).find((x) => x.type === 'string'));
    expect(note.maxLength).toBe(MAX_NOTE);
  });

  test('updateInventorySettings: el cuerpo es SettingsIn (low_stock_threshold entero de 1 a 2 147 483 647)', async () => {
    const { transport, last } = recorder(() => ({ low_stock_threshold: THREE }));
    await api.updateInventorySettings(transport, THREE);
    expect(Object.keys(wire(last().body) as object)).toEqual(Object.keys(props('SettingsIn')));
    const t = rec(props('SettingsIn').low_stock_threshold);
    expect([t.type, t.minimum, t.maximum]).toEqual(['integer', ONE, MAX_INT]);
    expect(schema('SettingsIn').additionalProperties).toBe(false);
  });
});

describe('método, ruta y consulta ≡ OpenAPI', () => {
  test('listStock: la lista cerrada de claves es exactamente la del OpenAPI; page_size ≤ 48, page ≤ 1000, q ≤ 100', async () => {
    const names = queryParams('/inventory/admin/stock').map((p) => String(p.name)).sort();
    expect(names).toEqual(['page', 'page_size', 'q', 'status']);
    const { transport, last } = recorder(() => ({ items: [], total: 0, page: 1, page_size: 1 }));
    await api.listStock(transport, { q: 'a', status: 'low_stock', page: TWO, page_size: MAX_PAGE_SIZE });
    expect(Object.keys(cleanQuery(last().query)).sort()).toEqual(names);
    const by = (n: string) => rec(rec(queryParams('/inventory/admin/stock').find((p) => p.name === n)).schema);
    expect(by('page_size').maximum).toBe(MAX_PAGE_SIZE);
    expect(by('page').maximum).toBe(MAX_PAGE);
    expect(rec(list(by('q').anyOf).map(rec).find((x) => x.type === 'string')).maxLength).toBe(MAX_Q);
  });

  test.each([
    ['getStock', 'get', '/inventory/admin/stock/{product_id}', (t: Parameters<typeof api.getStock>[0]) => api.getStock(t, PRODUCT)],
    ['recordMovement', 'post', '/inventory/admin/stock/{product_id}/movements', (t: Parameters<typeof api.getStock>[0]) => api.recordMovement(t, PRODUCT, { kind: 'entrada', quantity: ONE })],
    ['getInventorySettings', 'get', '/inventory/admin/settings', (t: Parameters<typeof api.getStock>[0]) => api.getInventorySettings(t)],
    ['updateInventorySettings', 'patch', '/inventory/admin/settings', (t: Parameters<typeof api.getStock>[0]) => api.updateInventorySettings(t, THREE)],
  ])('%s usa %s %s', async (_name, method, template, run) => {
    const replies: [string, unknown][] = [['movements', movement()], ['settings', { low_stock_threshold: THREE }]];
    const { transport, last } = recorder(() => replies.find(([part]) => template.includes(part))?.[1] ?? stockDetail());
    await run(transport);
    expect(last().method.toLowerCase()).toBe(method);
    expect(last().path).toBe(template.replace('{product_id}', PRODUCT));
    expect(op(template, method), `el OpenAPI declara ${method} ${template}`).toBeDefined();
    expect(op(template, method).requestBody !== undefined).toBe(last().body !== undefined);
  });

  test('el OpenAPI no declara DELETE ni PUT en inventory/admin: el cliente tampoco los ofrece', () => {
    const methods = Object.values(SPEC.paths).flatMap((p) => Object.keys(rec(p)));
    expect(methods.filter((m) => ['delete', 'put'].includes(m))).toEqual([]);
    // Acepta «getStock»; rechaza «deleteStock», «removeMovement» y «sellStock».
    // https://regex101.com/?regex=%5E(delete%7Cremove%7Csell)&testString=deleteStock
    expect(Object.keys(api).filter((k) => /^(delete|remove|sell)/i.test(k))).toEqual([]);
  });

  test('todos los endpoints exigen sesión de administrador: 401 y 403 documentados', () => {
    Object.entries(SPEC.paths).forEach(([path, item]) => {
      Object.entries(rec(item)).forEach(([method, o]) => {
        const codes = Object.keys(rec(rec(o).responses));
        expect(codes, `${method} ${path}`).toEqual(expect.arrayContaining(['401', '403']));
      });
    });
  });

  test('los errores documentados de recordMovement incluyen 404, 409 y 422 (los que el cliente traduce)', () => {
    const codes = Object.keys(rec(op('/inventory/admin/stock/{product_id}/movements', 'post').responses));
    expect(codes).toEqual(expect.arrayContaining(['404', '409', '422']));
  });
});
