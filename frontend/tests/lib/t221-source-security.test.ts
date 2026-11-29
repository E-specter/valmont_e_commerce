import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { FRONTEND } from '../helpers/css';

// T-221 · seguridad como prueba de código fuente de la recuperación de contraseña (identity SPEC §14; RNF10).
// La contraseña nueva no se registra, no va en URLs ni en el navegador; ningún secreto ni clave de servicio llega a estos archivos.
const FILES = [
  'src/pages/recuperar.astro',
  'src/pages/nueva-contrasena.astro',
  'src/lib/server/recovery.ts',
  'src/components/auth/RecoverForm.astro',
  'src/components/auth/NewPasswordForm.astro',
];
const PAGES = FILES.filter((f) => f.startsWith('src/pages/'));
const read = (f: string): string => readFileSync(join(FRONTEND, f), 'utf8');
// Quita comentarios de bloque, HTML y de línea (sin tocar "https://") para no confundir una explicación con código.
// Acepta "/* x */", "<!-- x -->" y "// x"; rechaza "https://x" (los dos puntos antes de // lo protegen).
const COMMENTS = [/\/\*[\s\S]*?\*\//g, /<!--[\s\S]*?-->/g];
// Comentario de línea: casa con "x // nota" y rechaza "https://x". Probar: https://regex101.com/?flavor=javascript&regex=(%5E%7C%5B%5E%3A%5D)%5C%2F%5C%2F.*%24&flags=gm
const LINE_COMMENT = /(^|[^:])\/\/.*$/gm;
const code = (s: string): string => COMMENTS.reduce((acc, re) => acc.replace(re, ''), s).replace(LINE_COMMENT, '$1');
const lower = (f: string): string => code(read(f)).toLowerCase();

// Fragmentos que ningún archivo de la recuperación debe contener (en minúsculas).
const FORBIDDEN = ['console.', 'localstorage', 'sessionstorage', 'indexeddb', 'document.cookie', 'public_', 'service_role', 'supabase_service', '?password=', '&password=', '?email=', '&email='];
// Fragmentos que sí deben estar.
const NO_STORE = 'private, no-store';

describe.each(FILES)('%s', (f) => {
  test('existe', () => {
    expect(existsSync(join(FRONTEND, f))).toBe(true);
  });

  test.each(FORBIDDEN)('no contiene "%s" (consola, almacenamiento, PUBLIC_, claves de servicio ni datos en la URL)', (fragment) => {
    expect(lower(f)).not.toContain(fragment);
  });
});

describe.each(PAGES)('%s · cabeceras y método', (f) => {
  test('declara Cache-Control private, no-store y no se prerenderiza', () => {
    const src = read(f).replaceAll(' ', '');
    expect(src).toContain(NO_STORE.replaceAll(' ', ''));
    expect(src).toContain('prerender=false');
  });

  test('comprueba el Origin en el POST', () => {
    expect(read(f)).toContain("headers.get('origin')");
  });
});

// Espacios en blanco: casa con "a  b" (espacios o saltos) y rechaza "ab". Probar: https://regex101.com/?flavor=javascript&regex=%5Cs%2B&flags=g
const WHITESPACE = /\s+/g;
// signOut({ scope: 'others' }) sin espacios: casa con "signOut({scope:'others'})" y rechaza "signOut({scope:'global'})". Probar: https://regex101.com/?flavor=javascript&regex=signOut%5C(%5C%7Bscope%3A%5B'%22%5Dothers%5B'%22%5D%5C%7D%5C)&flags=
const SIGN_OUT_OTHERS = /signOut\(\{scope:['"]others['"]\}\)/;

describe('nueva-contrasena · contrato con Auth', () => {
  const src = (): string => code(read('src/pages/nueva-contrasena.astro')).replaceAll(WHITESPACE, '');

  test('cambia la contraseña con updateUser y cierra las demás sesiones con signOut({ scope: "others" })', () => {
    expect(src()).toContain('auth.updateUser(');
    expect(src()).toMatch(SIGN_OUT_OTHERS);
  });

  test('nunca usa signOut global/local ni signInWithPassword', () => {
    expect(src()).not.toContain("scope:'global'");
    expect(src()).not.toContain("scope:'local'");
    expect(src()).not.toContain('signInWithPassword');
  });

  test('la decisión de acceso usa isRecoverySession del access token de locals.session, no un parámetro de la URL ni del formulario', () => {
    expect(src()).toContain('isRecoverySession(locals.session.accessToken');
    expect(src()).not.toContain("searchParams.get('type')");
  });
});

describe('recuperar · contrato con Auth', () => {
  test('usa resetPasswordForEmail con redirectTo calculado por recoveryRedirectTo(origen de la petición)', () => {
    const src = code(read('src/pages/recuperar.astro')).replaceAll(WHITESPACE, '');
    expect(src).toContain('resetPasswordForEmail(');
    expect(src).toContain('recoveryRedirectTo(url.origin)');
  });
});
