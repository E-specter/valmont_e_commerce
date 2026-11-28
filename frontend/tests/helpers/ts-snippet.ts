// Compila un fragmento de TypeScript junto a `src/lib/api/` y devuelve sus errores de tipos.
// Sirve para probar que una firma NO acepta algo (T-097): un `// @ts-expect-error` solo lo vigila `astro check`;
// aquí la comprobación corre también en `npm test`.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const HERE = dirname(fileURLToPath(import.meta.url));
const norm = (p: string) => p.replaceAll('\\', '/');
export const API_DIR = norm(join(HERE, '../../src/lib/api'));
const VIRTUAL = `${API_DIR}/__snippet.ts`;

export type SnippetDiagnostic = { code: number; text: string; line: number }; // line: 1-based

export function snippetDiagnostics(snippet: string): SnippetDiagnostic[] {
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (f) => norm(f) === VIRTUAL || fileExists.call(host, f);
  host.readFile = (f) => (norm(f) === VIRTUAL ? snippet : readFile.call(host, f));
  host.getSourceFile = (f, lang, onError, shouldCreate) =>
    norm(f) === VIRTUAL ? ts.createSourceFile(f, snippet, lang) : getSourceFile.call(host, f, lang, onError, shouldCreate);
  const program = ts.createProgram([VIRTUAL], options, host);
  return ts
    .getPreEmitDiagnostics(program, program.getSourceFile(VIRTUAL))
    .filter((d) => d.file && norm(d.file.fileName) === VIRTUAL)
    .map((d) => ({
      code: d.code,
      text: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
      line: d.file!.getLineAndCharacterOfPosition(d.start ?? 0).line + 1,
    }));
}
