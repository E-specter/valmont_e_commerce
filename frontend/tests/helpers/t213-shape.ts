// T-213 · forma normalizada de un esquema OpenAPI y de un tipo de TypeScript (leído con el compilador, sin expresiones regulares).
// Misma técnica que tests/lib/admin-api-contract.test.ts (T-144), reducida a lo que necesita promociones.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect } from 'vitest';

// El OpenAPI es JSON sin tipar: un único alias laxo (lo que devuelve JSON.parse), a propósito.
export type J = ReturnType<typeof JSON.parse>;
export type Spec = { paths: Record<string, Record<string, J>>; components: { schemas: Record<string, J> } };

export type Shape =
  | { kind: 'string' | 'number' | 'boolean'; nullable: boolean }
  | { kind: 'enum'; values: string[]; nullable: boolean }
  | { kind: 'array'; items: Shape; nullable: boolean }
  | { kind: 'object'; props: Record<string, { required: boolean; shape: Shape }>; nullable: boolean };
export type Obj = Extract<Shape, { kind: 'object' }>;

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../../src/lib/api');

export function fromSchema(spec: Spec, s: J, nullable = false): Shape {
  if (s.$ref) return fromSchema(spec, spec.components.schemas[s.$ref.split('/').pop() as string], nullable);
  if (s.anyOf) {
    const rest = s.anyOf.filter((x: J) => x.type !== 'null');
    expect(rest.length, 'anyOf con más de un tipo no nulo').toBe(1);
    return fromSchema(spec, rest[0], true);
  }
  if (s.enum) return { kind: 'enum', values: [...s.enum].sort(), nullable };
  if (s.const !== undefined) return { kind: 'string', nullable };
  const scalar: Record<string, 'string' | 'number' | 'boolean'> = { string: 'string', integer: 'number', number: 'number', boolean: 'boolean' };
  if (scalar[s.type]) return { kind: scalar[s.type], nullable };
  if (s.type === 'array') return { kind: 'array', items: fromSchema(spec, s.items), nullable };
  if (s.type === 'object') {
    const req = new Set<string>(s.required ?? []);
    const props = Object.fromEntries(Object.entries<J>(s.properties).map(([k, v]) => [k, { required: req.has(k), shape: fromSchema(spec, v) }]));
    return { kind: 'object', props, nullable };
  }
  throw new Error(`esquema no soportado: ${JSON.stringify(s)}`);
}

const programs = new Map<string, { checker: ts.TypeChecker; source: ts.SourceFile }>();
function load(file: string) {
  const full = join(SRC, file);
  const hit = programs.get(file);
  if (hit) return hit;
  const program = ts.createProgram([full], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    types: [],
  });
  const source = program.getSourceFile(full);
  expect(source, `${file} existe`).toBeDefined();
  const entry = { checker: program.getTypeChecker(), source: source! };
  programs.set(file, entry);
  return entry;
}

const TWO_MEMBERS = 2;

export function fromType(file: string, t: ts.Type, nullable = false): Shape {
  const { checker, source } = load(file);
  if (t.isUnion()) {
    const nonNull = t.types.filter((x) => !(x.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
    const isNullable = nullable || nonNull.length !== t.types.length;
    if (nonNull.length === TWO_MEMBERS && nonNull.every((x) => x.flags & ts.TypeFlags.BooleanLiteral)) return { kind: 'boolean', nullable: isNullable };
    if (nonNull.length > 1 && nonNull.every((x) => x.isStringLiteral())) {
      return { kind: 'enum', values: nonNull.map((x) => (x as ts.StringLiteralType).value).sort(), nullable: isNullable };
    }
    expect(nonNull.length, `unión no soportada: ${checker.typeToString(t)}`).toBe(1);
    return fromType(file, nonNull[0], isNullable);
  }
  if (t.flags & ts.TypeFlags.StringLike) return { kind: 'string', nullable };
  if (t.flags & ts.TypeFlags.NumberLike) return { kind: 'number', nullable };
  if (t.flags & ts.TypeFlags.BooleanLike) return { kind: 'boolean', nullable };
  if (checker.isArrayType(t)) return { kind: 'array', items: fromType(file, checker.getTypeArguments(t as ts.TypeReference)[0]), nullable };
  const props: Record<string, { required: boolean; shape: Shape }> = {};
  checker.getPropertiesOfType(t).forEach((p) => {
    props[p.name] = { required: !(p.flags & ts.SymbolFlags.Optional), shape: fromType(file, checker.getTypeOfSymbolAtLocation(p, source)) };
  });
  return { kind: 'object', props, nullable };
}

/** Tipo exportado con `export type Name = …`. */
export function typeNamed(file: string, name: string): ts.Type {
  const { checker, source } = load(file);
  const decl = source.statements.find((s): s is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(s) && s.name.text === name);
  expect(decl, `tipo ${name} exportado en ${file}`).toBeDefined();
  return checker.getTypeAtLocation(decl!.name);
}

/** Función exportada: su tipo de retorno (ya sin la promesa) y la forma de cada parámetro. */
export function fnNamed(file: string, name: string) {
  const { checker, source } = load(file);
  const decl = source.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === name);
  expect(decl, `función ${name} exportada en ${file}`).toBeDefined();
  const sig = checker.getSignatureFromDeclaration(decl!)!;
  const awaited = fromType(file, checker.getAwaitedType(checker.getReturnTypeOfSignature(sig))!);
  const param = (i: number): Obj =>
    fromType(file, checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(sig.parameters[i], decl!))) as Obj;
  return { awaited, param, paramCount: sig.parameters.length };
}

export const keysOf = (s: Shape): string[] => Object.keys((s as Obj).props).sort();
export const requiredOf = (s: Shape): string[] =>
  Object.entries((s as Obj).props)
    .filter(([, p]) => p.required)
    .map(([k]) => k)
    .sort();
