import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

// T-226f (verificación transversal, api-contract-review §6) · los tipos de lib/api/admin-customers.ts y admin-audit.ts frente al OpenAPI del backend.
//   - Siempre contra una copia recortada: tests/helpers/fixtures/openapi-t226.json (leída de /openapi.json el 2026-11-29).
//   - Además, contra el backend en vivo si ya sirve estas rutas: OPENAPI_URL (por defecto http://127.0.0.1:8000/openapi.json); un backend antiguo sin ellas se omite.
// Los tipos se leen con el compilador de TypeScript (el verificador de tipos, que resuelve `A & {…}`), no con expresiones regulares.
const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '../../src/lib/api');
const FIXTURE = JSON.parse(readFileSync(join(HERE, '../helpers/fixtures/openapi-t226.json'), 'utf8'));
const LIVE_URL = process.env.OPENAPI_URL ?? 'http://127.0.0.1:8000/openapi.json';
const LIVE_TIMEOUT_MS = 3000;
const PREFIX = '/api/v1';
type Operation = { parameters?: { name: string; in: string }[]; responses: Record<string, { content?: Record<string, { schema: { $ref?: string } }> }> };
type Schema = { properties: Record<string, unknown>; required?: string[] };
type Spec = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const live: Spec | null = await fetch(LIVE_URL, { signal: AbortSignal.timeout(LIVE_TIMEOUT_MS) })
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);
const liveHasRoutes = !!live && Object.keys(live.paths).some((p) => p.endsWith('/identity/admin/customers')) && Object.keys(live.paths).some((p) => p.endsWith('/audit/log'));

const FILES = [join(SRC, 'admin-customers.ts'), join(SRC, 'admin-audit.ts')];
const program = ts.createProgram(FILES, { strict: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, noEmit: true, skipLibCheck: true });
const checker = program.getTypeChecker();

/** Propiedades de un tipo exportado: nombre → obligatoria. */
function members(file: string, name: string): Record<string, boolean> {
  const sf = program.getSourceFile(file)!;
  const decl = sf.statements.find((s): s is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(s) && s.name.text === name);
  if (!decl) throw new Error(`falta el tipo ${name}`);
  const type = checker.getTypeAtLocation(decl.name);
  return Object.fromEntries(checker.getPropertiesOfType(type).map((p) => [p.name, (p.flags & ts.SymbolFlags.Optional) === 0]));
}
const sorted = (o: object): string[] => Object.keys(o).sort();

const PAIRS: [string, string, string][] = [
  [FILES[0], 'CustomerSummary', 'CustomerSummaryOut'],
  [FILES[0], 'CustomerDetail', 'CustomerDetailOut'],
  [FILES[1], 'AuditActor', 'AuditActorOut'],
  [FILES[1], 'AuditEntrySummary', 'AuditItemOut'],
  [FILES[1], 'AuditEntryDetail', 'AuditDetailOut'],
  [FILES[1], 'AuditFilterOptions', 'AuditFiltersOut'],
];
const QUERIES: [string, string, string][] = [
  [FILES[0], 'CustomerQuery', '/identity/admin/customers'],
  [FILES[1], 'AuditQuery', '/audit/log'],
];
const ENDPOINTS: [string, string][] = [
  ['/identity/admin/customers', 'CustomerPageOut'],
  ['/identity/admin/customers/{user_id}', 'CustomerDetailOut'],
  ['/audit/log', 'AuditPageOut'],
  ['/audit/log/{entry_id}', 'AuditDetailOut'],
  ['/audit/filters', 'AuditFiltersOut'],
];

const suites: [string, Spec][] = [['fixture (copia de /openapi.json, 2026-11-29)', FIXTURE]];
if (liveHasRoutes) suites.push([`OpenAPI en vivo (${LIVE_URL})`, live!]);

describe.each(suites)('contrato de Clientes y Auditoría frente a %s', (_label, spec) => {
  const schema = (n: string): Schema => spec.components.schemas[n];

  test.each(PAIRS)('%s ≡ %s: mismas propiedades y misma obligatoriedad', (file, ts_, api) => {
    const s = schema(api);
    expect(s, `falta ${api} en el OpenAPI`).toBeDefined();
    const mine = members(file, ts_);
    expect(sorted(mine)).toEqual(sorted(s.properties));
    const required = Object.entries(mine).filter(([, r]) => r).map(([k]) => k).sort();
    expect(required).toEqual([...(s.required ?? [])].sort());
  });

  test('el detalle del cliente no declara `preferences` (IDENTITY-R19)', () => {
    expect(Object.keys(schema('CustomerDetailOut').properties)).not.toContain('preferences');
    expect(Object.keys(members(FILES[0], 'CustomerDetail'))).not.toContain('preferences');
  });

  test('el detalle del cliente no declara `birth_date` ni en el OpenAPI ni en el tipo (D-072, CA-IDENTITY-28)', () => {
    expect(Object.keys(schema('CustomerDetailOut').properties)).not.toContain('birth_date');
    expect(schema('CustomerDetailOut').required ?? []).not.toContain('birth_date');
    expect(Object.keys(members(FILES[0], 'CustomerDetail'))).not.toContain('birth_date');
    expect(Object.keys(schema('CustomerSummaryOut').properties)).not.toContain('birth_date');
  });

  test.each(QUERIES)('%s: las claves de la consulta ≡ los parámetros de GET %s', (file, name, path) => {
    const params = (spec.paths[`${PREFIX}${path}`].get.parameters ?? []).filter((p) => p.in === 'query').map((p) => p.name);
    expect(sorted(members(file, name))).toEqual([...params].sort());
    expect(Object.values(members(file, name)).some(Boolean), 'toda la consulta es opcional').toBe(false);
  });

  test.each(ENDPOINTS)('GET %s existe, es solo lectura y responde con %s', (path, out) => {
    const item = spec.paths[`${PREFIX}${path}`];
    expect(item, `falta ${path}`).toBeDefined();
    expect(Object.keys(item)).toEqual(['get']);
    expect(item.get.responses['200'].content?.['application/json'].schema.$ref).toBe(`#/components/schemas/${out}`);
    expect(Object.keys(item.get.responses)).toContain('401');
    expect(Object.keys(item.get.responses)).toContain('403');
  });

  test('el sobre de página es items/total/page/page_size en las dos listas', () => {
    ['CustomerPageOut', 'AuditPageOut'].map((n) => expect(sorted(schema(n).properties), n).toEqual(['items', 'page', 'page_size', 'total']));
  });
});
