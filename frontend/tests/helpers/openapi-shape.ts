// Formas normalizadas de un esquema OpenAPI y de un tipo de TypeScript, para compararlos campo a campo
// (nombres, obligatoriedad, nulabilidad, tipos y enums). Mismo método que admin-api-contract.test.ts (T-144),
// con los tipos leídos con el compilador de TypeScript, no con expresiones regulares.
import { join } from 'node:path';
import ts from 'typescript';
import { expect } from 'vitest';
import { API_DIR } from './ts-snippet';

// El OpenAPI es JSON sin tipar: se lee como `unknown` y se estrecha con estos ayudantes.
export type Rec = Record<string, unknown>;
export const rec = (x: unknown): Rec => (x ?? {}) as Rec;
export const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
export type Spec = { paths: Record<string, Rec>; components: { schemas: Record<string, Rec> } };

export type Shape =
  | { kind: 'string' | 'number' | 'boolean'; nullable: boolean }
  | { kind: 'enum'; values: string[]; nullable: boolean }
  | { kind: 'array'; items: Shape; nullable: boolean }
  | { kind: 'object'; props: Record<string, { required: boolean; shape: Shape }>; nullable: boolean };
export type Obj = Extract<Shape, { kind: 'object' }>;
const BOOL_MEMBERS = 2;

/** Resuelve `$ref` y devuelve el esquema como objeto. */
export const resolveRef = (spec: Spec, s: unknown): Rec => {
  const o = rec(s);
  return typeof o.$ref === 'string' ? spec.components.schemas[o.$ref.split('/').pop() as string] : o;
};

export function fromSchema(spec: Spec, schema: unknown, nullable = false): Shape {
  const s = rec(schema);
  if (typeof s.$ref === 'string') return fromSchema(spec, resolveRef(spec, s), nullable);
  if (s.anyOf) {
    const rest = list(s.anyOf).filter((x) => rec(x).type !== 'null');
    expect(rest.length, 'anyOf con más de un tipo no nulo').toBe(1);
    return fromSchema(spec, rest[0], true);
  }
  if (s.enum) return { kind: 'enum', values: (list(s.enum) as string[]).slice().sort(), nullable };
  if (s.const !== undefined) return { kind: 'string', nullable };
  const scalar: Record<string, Shape['kind']> = { string: 'string', integer: 'number', number: 'number', boolean: 'boolean' };
  const type = String(s.type);
  if (scalar[type]) return { kind: scalar[type], nullable } as Shape;
  if (type === 'array') return { kind: 'array', items: fromSchema(spec, s.items), nullable };
  if (type === 'object') {
    const req = new Set(list(s.required) as string[]);
    const props = Object.fromEntries(Object.entries(rec(s.properties)).map(([k, v]) => [k, { required: req.has(k), shape: fromSchema(spec, v) }]));
    return { kind: 'object', props, nullable };
  }
  throw new Error(`esquema no soportado: ${JSON.stringify(s)}`);
}

const programs = new Map<string, { checker: ts.TypeChecker; source: ts.SourceFile }>();
export function load(file: string) {
  const full = join(API_DIR, file);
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

export function fromType(file: string, t: ts.Type, nullable = false): Shape {
  const { checker, source } = load(file);
  if (t.isUnion()) {
    const nonNull = t.types.filter((x) => !(x.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined)));
    const isNullable = nullable || nonNull.length !== t.types.length;
    if (nonNull.length === BOOL_MEMBERS && nonNull.every((x) => x.flags & ts.TypeFlags.BooleanLiteral)) return { kind: 'boolean', nullable: isNullable };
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

/** Tipo exportado por `file`, también si es una reexportación (`export type { X } from`). */
export function exportedType(file: string, name: string): ts.Type {
  const { checker, source } = load(file);
  const mod = checker.getSymbolAtLocation(source);
  expect(mod, `${file} es un módulo`).toBeDefined();
  const found = checker.getExportsOfModule(mod!).find((s) => s.name === name);
  expect(found, `tipo ${name} exportado en ${file}`).toBeDefined();
  const sym = found!.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(found!) : found!;
  return checker.getDeclaredTypeOfSymbol(sym);
}

export function fnSignature(file: string, name: string) {
  const { checker, source } = load(file);
  const decl = source.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === name);
  expect(decl, `función ${name} exportada en ${file}`).toBeDefined();
  const sig = checker.getSignatureFromDeclaration(decl!)!;
  const awaited = fromType(file, checker.getAwaitedType(checker.getReturnTypeOfSignature(sig))!);
  const paramType = (i: number): ts.Type => checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(sig.parameters[i], decl!));
  return { awaited, paramType, paramNames: sig.parameters.map((p) => p.name), paramCount: sig.parameters.length, decl: decl! };
}

export const keysOfShape = (s: Shape): string[] => Object.keys((s as Obj).props).sort();
export const requiredOfShape = (s: Shape): string[] =>
  Object.entries((s as Obj).props)
    .filter(([, p]) => p.required)
    .map(([k]) => k)
    .sort();
