import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

// T-141 (api-contract-review §6) · los tipos Dashboard, DashboardOrder y DashboardStockItem de lib/api/admin-reports.ts frente al OpenAPI de GET /reports/dashboard.
//   - Siempre contra una copia recortada: tests/helpers/fixtures/openapi-t141.json (generada de `app.openapi()` del backend de T-141).
//   - Además, contra el backend en vivo si ya sirve la ruta: OPENAPI_URL (por defecto http://127.0.0.1:8000/openapi.json); un backend antiguo sin ella se omite.
const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = join(HERE, '../../src/lib/api/admin-reports.ts');
const FIXTURE = JSON.parse(readFileSync(join(HERE, '../helpers/fixtures/openapi-t141.json'), 'utf8'));
const LIVE_URL = process.env.OPENAPI_URL ?? 'http://127.0.0.1:8000/openapi.json';
const LIVE_TIMEOUT_MS = 3000;
const PATH = '/api/v1/reports/dashboard';
const REF = '#/components/schemas/';
type Operation = { parameters?: unknown[]; requestBody?: unknown; responses: Record<string, { content?: Record<string, { schema: { $ref?: string } }> }> };
type Schema = { properties: Record<string, { $ref?: string; items?: { $ref?: string }; enum?: string[] }>; required?: string[] };
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const live: Spec | null = await fetch(LIVE_URL, { signal: AbortSignal.timeout(LIVE_TIMEOUT_MS) })
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
const liveHasRoute = !!live && Object.keys(live.paths).includes(PATH);

const program = ts.createProgram([FILE], { strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true, skipLibCheck: true });
const checker = program.getTypeChecker();

/** Propiedades de un tipo: nombre → obligatoria. */
function propsOf(type: ts.Type): Record<string, boolean> {
  return Object.fromEntries(checker.getPropertiesOfType(type).map((p) => [p.name, (p.flags & ts.SymbolFlags.Optional) === 0]));
}
function exported(name: string): ts.Type {
  const sf = program.getSourceFile(FILE)!;
  const decl = sf.statements.find((s): s is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(s) && s.name.text === name);
  if (!decl) throw new Error(`falta el tipo ${name}`);
  return checker.getTypeAtLocation(decl.name);
}
/** El tipo de una propiedad (p. ej. `Dashboard['sales']`). */
function propType(parent: string, prop: string): ts.Type {
  const symbol = checker.getPropertiesOfType(exported(parent)).find((p) => p.name === prop)!;
  return checker.getTypeOfSymbol(symbol);
}
const sorted = (o: object): string[] => Object.keys(o).sort();
const suffix = (r?: string): string => (r ?? '').replace(REF, '');

const suites: [string, Spec][] = [['fixture (copia de app.openapi() de T-141)', FIXTURE]];
if (liveHasRoute) suites.push([`OpenAPI en vivo (${LIVE_URL})`, live!]);

describe.each(suites)('contrato del resumen del panel frente a %s', (_label, spec) => {
  const schema = (n: string): Schema => spec.components.schemas[n];

  test.each([
    ['Dashboard', 'DashboardOut'],
    ['DashboardOrder', 'DashboardOrderOut'],
    ['DashboardStockItem', 'DashboardStockOut'],
  ])('%s ≡ %s: mismas propiedades y misma obligatoriedad', (tsName, api) => {
    const s = schema(api);
    expect(s, `falta ${api} en el OpenAPI`).toBeDefined();
    const mine = propsOf(exported(tsName));
    expect(sorted(mine)).toEqual(sorted(s.properties));
    const required = Object.entries(mine).filter(([, r]) => r).map(([k]) => k).sort();
    expect(required).toEqual([...(s.required ?? [])].sort());
  });

  test('Dashboard["sales"] ≡ DashboardSalesOut (from, to, net, orders; todas obligatorias)', () => {
    const s = schema('DashboardSalesOut');
    const mine = propsOf(propType('Dashboard', 'sales'));
    expect(sorted(mine)).toEqual(sorted(s.properties));
    expect(sorted(mine)).toEqual(['from', 'net', 'orders', 'to']);
    expect([...(s.required ?? [])].sort()).toEqual(['from', 'net', 'orders', 'to']);
  });

  test('las filas y las ventas referencian los esquemas esperados', () => {
    const d = schema('DashboardOut').properties;
    expect(suffix(d.orders_to_prepare.items?.$ref)).toBe('DashboardOrderOut');
    expect(suffix(d.low_stock_items.items?.$ref)).toBe('DashboardStockOut');
    expect(suffix(d.sales.$ref)).toBe('DashboardSalesOut');
    expect(suffix(schema('DashboardOrderOut').properties.total.$ref)).toBe('Money-Output');
    expect(suffix(schema('DashboardSalesOut').properties.net.$ref)).toBe('Money-Output');
  });

  test('el estado del pedido es la lista cerrada de los ocho estados', () => {
    expect(schema('DashboardOrderOut').properties.status.enum).toEqual(['pendiente_pago', 'pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado']);
  });

  test('REPORTS-D2: el contrato no declara user_id, district, sku ni on_hand en ninguna fila', () => {
    ['DashboardOrderOut', 'DashboardStockOut', 'DashboardSalesOut', 'DashboardOut'].forEach((n) => {
      const keys = Object.keys(schema(n).properties);
      ['user_id', 'district', 'sku', 'on_hand', 'reserved', 'phone', 'email'].forEach((k) => expect(keys, `${n}.${k}`).not.toContain(k));
    });
    ['Dashboard', 'DashboardOrder', 'DashboardStockItem'].forEach((n) => ['user_id', 'district', 'sku', 'on_hand'].forEach((k) => expect(Object.keys(propsOf(exported(n))), `${n}.${k}`).not.toContain(k)));
  });

  test(`GET ${PATH}: solo lectura, sin parámetros, responde con DashboardOut y declara 401, 403 y 503`, () => {
    const item = spec.paths[PATH];
    expect(item, `falta ${PATH}`).toBeDefined();
    expect(Object.keys(item)).toEqual(['get']);
    expect(item.get.parameters ?? []).toEqual([]);
    expect(item.get.requestBody).toBeUndefined();
    expect(suffix(item.get.responses['200'].content?.['application/json'].schema.$ref)).toBe('DashboardOut');
    ['401', '403', '503'].forEach((c) => expect(Object.keys(item.get.responses), c).toContain(c));
    ['401', '403', '503'].forEach((c) => expect(suffix(item.get.responses[c].content?.['application/json'].schema.$ref), c).toBe('ErrorOut'));
  });
});
