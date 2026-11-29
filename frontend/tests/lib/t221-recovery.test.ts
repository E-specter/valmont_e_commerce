import { describe, expect, test } from 'vitest';
import {
  MSG_PASSWORD_UPDATED, MSG_RECOVERY_LINK_INVALID, MSG_RECOVERY_SENT, MSG_SAME_PASSWORD, RECOVERY_MAX_AGE_S, isRecoverySession, recoveryRedirectTo,
} from '../../src/lib/server/recovery';
import { validateNewPassword, validateRegister } from '../../src/lib/server/register';
import { isProtectedPath } from '../../src/lib/server/guard';
import { ADULT_BIRTH, FAKE_EMAIL, FAKE_NAME, FAKE_PHRASE, OTHER_PHRASE } from '../helpers/t128';
import { MSG_FIELD, fakeJwt, jwtWithAmr } from '../helpers/t221';

// T-221 · unidades de la recuperación de contraseña (identity SPEC §14: R-IDENT-REC-1, CA-IDENTITY-21 y CA-IDENTITY-23).
const NOW = 1_800_000_000;
const MAX_AGE = 900;
const JUST_OVER = 901;
const FIVE_MIN = 300;
const ONE_S = 1;
const NONE = 0;
const ONE = 1;
const MIN_LEN = 6;
const MS_PER_S = 1000;
const FRESH = 5;
const HOURS = 7200;
const WEIRD_NUMBER = 7;
const MAX_LEN = 72; // Auth (bcrypt) rechaza más de 72 bytes UTF-8
const BYTES_PER_EMOJI = 4;
const ACCENTED_OK = 36; // 36 × 'é' = 72 bytes
const ACCENTED_TOO_LONG = 37; // 37 × 'é' = 74 bytes
const dig = (n: number): string => 'a'.repeat(n);
const rec = (age: number, now = NOW) => [{ method: 'recovery', timestamp: now - age }];

describe('RECOVERY_MAX_AGE_S y mensajes', () => {
  test('la ventana es de 15 minutos (900 s)', () => {
    expect(RECOVERY_MAX_AGE_S).toBe(MAX_AGE);
  });

  test('los cuatro mensajes son exactamente los del contrato', () => {
    expect(MSG_RECOVERY_SENT).toBe('Si el correo corresponde a una cuenta Valmont, te enviamos un enlace para elegir una nueva contraseña. Revisa tu bandeja de entrada y la de spam.');
    expect(MSG_RECOVERY_LINK_INVALID).toBe('El enlace no es válido o ya caducó. Pide uno nuevo y ábrelo en el mismo navegador donde lo pediste.');
    expect(MSG_SAME_PASSWORD).toBe('Elige una contraseña distinta de la anterior');
    expect(MSG_PASSWORD_UPDATED).toBe('Tu contraseña se actualizó. Cerramos tus otras sesiones abiertas.');
  });
});

describe('isRecoverySession · sesiones de recuperación válidas', () => {
  test.each([NONE, ONE, FIVE_MIN, MAX_AGE - ONE_S, MAX_AGE])('amr recovery de hace %i s → true (el límite de 900 s es inclusivo)', (age) => {
    expect(isRecoverySession(jwtWithAmr(rec(age)), NOW)).toBe(true);
  });

  test('recovery junto a otras entradas de amr → true', () => {
    const amr = [{ method: 'password', timestamp: NOW - HOURS }, ...rec(ONE)];
    expect(isRecoverySession(jwtWithAmr(amr), NOW)).toBe(true);
  });

  test('sin nowS usa el reloj real: una de hace 5 s sirve, una de hace 901 s no', () => {
    const real = Math.floor(Date.now() / MS_PER_S);
    expect(isRecoverySession(jwtWithAmr(rec(FRESH, real)))).toBe(true);
    expect(isRecoverySession(jwtWithAmr(rec(JUST_OVER, real)))).toBe(false);
  });

  test('no verifica la firma (la valida el middleware): una firma ajena no cambia el resultado', () => {
    const jwt = jwtWithAmr(rec(ONE));
    const tampered = `${jwt.split('.').slice(NONE, 2).join('.')}.OTRA-FIRMA`;
    expect(isRecoverySession(tampered, NOW)).toBe(true);
  });
});

describe('isRecoverySession · se rechaza', () => {
  test('caducada: 901 s', () => {
    expect(isRecoverySession(jwtWithAmr(rec(JUST_OVER)), NOW)).toBe(false);
  });

  test('caducada hace horas', () => {
    expect(isRecoverySession(jwtWithAmr(rec(HOURS)), NOW)).toBe(false);
  });

  test('timestamp en el futuro (reloj adelantado o manipulado)', () => {
    expect(isRecoverySession(jwtWithAmr([{ method: 'recovery', timestamp: NOW + ONE_S }]), NOW)).toBe(false);
    expect(isRecoverySession(jwtWithAmr([{ method: 'recovery', timestamp: NOW + MAX_AGE }]), NOW)).toBe(false);
  });

  test.each([
    ['solo password', [{ method: 'password', timestamp: NOW - ONE }]],
    ['solo otp', [{ method: 'otp', timestamp: NOW - ONE }]],
    ['solo magiclink', [{ method: 'magiclink', timestamp: NOW - ONE }]],
    ['solo oauth', [{ method: 'oauth', timestamp: NOW - ONE }]],
    ['amr vacío', []],
  ])('amr sin recovery (%s) → false', (_label, amr) => {
    expect(isRecoverySession(jwtWithAmr(amr), NOW)).toBe(false);
  });

  test('recovery caducada aunque otra entrada (password) sea reciente', () => {
    const amr = [{ method: 'password', timestamp: NOW - ONE }, ...rec(JUST_OVER)];
    expect(isRecoverySession(jwtWithAmr(amr), NOW)).toBe(false);
  });

  test('sin amr o con amr que no es un arreglo → false', () => {
    expect(isRecoverySession(fakeJwt({ sub: 'u' }), NOW)).toBe(false);
    [null, 'recovery', WEIRD_NUMBER, { method: 'recovery', timestamp: NOW }, true].forEach((amr) => expect(isRecoverySession(jwtWithAmr(amr), NOW)).toBe(false));
  });

  test.each([
    ['null', null],
    ['cadena', 'recovery'],
    ['número', WEIRD_NUMBER],
    ['arreglo', ['recovery']],
    ['method numérico', { method: WEIRD_NUMBER, timestamp: NOW }],
    ['method distinto', { method: 'Recovery ', timestamp: NOW }],
    ['sin timestamp', { method: 'recovery' }],
    ['timestamp cadena', { method: 'recovery', timestamp: String(NOW) }],
    ['timestamp null', { method: 'recovery', timestamp: null }],
    ['timestamp NaN', { method: 'recovery', timestamp: Number.NaN }],
    ['timestamp Infinity', { method: 'recovery', timestamp: Number.POSITIVE_INFINITY }],
  ])('entrada de amr malformada (%s) → false, sin excepción', (_label, entry) => {
    expect(() => isRecoverySession(jwtWithAmr([entry]), NOW)).not.toThrow();
    expect(isRecoverySession(jwtWithAmr([entry]), NOW)).toBe(false);
  });

  test.each([
    ['vacío', ''],
    ['sin puntos', 'abc'],
    ['dos partes', 'a.b'],
    ['carga útil no base64', 'a.!!!.c'],
    ['carga útil no JSON', `a.${Buffer.from('no es json').toString('base64url')}.c`],
    ['carga útil JSON null', fakeJwt('bnVsbA')],
    ['carga útil JSON arreglo', fakeJwt([])],
    ['carga útil JSON número', fakeJwt('NDI')],
    ['carga útil JSON cadena', fakeJwt(Buffer.from('"x"').toString('base64url'))],
  ])('token mal formado (%s) → false, sin excepción', (_label, jwt) => {
    expect(() => isRecoverySession(jwt, NOW)).not.toThrow();
    expect(isRecoverySession(jwt, NOW)).toBe(false);
  });

  test('un token no cadena (undefined/null/objeto) tampoco lanza', () => {
    [undefined, null, {}, NONE].forEach((v) => {
      expect(() => isRecoverySession(v as never, NOW)).not.toThrow();
      expect(isRecoverySession(v as never, NOW)).toBe(false);
    });
  });

  test('un `amr` falso en otro campo (user_metadata, app_metadata) no cuenta', () => {
    const jwt = fakeJwt({ sub: 'u', amr: [{ method: 'password', timestamp: NOW }], user_metadata: { amr: rec(ONE) }, app_metadata: { amr: rec(ONE) } });
    expect(isRecoverySession(jwt, NOW)).toBe(false);
  });
});

describe('recoveryRedirectTo', () => {
  test('devuelve <origen>/auth/callback?type=recovery&next=%2Fnueva-contrasena', () => {
    expect(recoveryRedirectTo('http://localhost:4321')).toBe('http://localhost:4321/auth/callback?type=recovery&next=%2Fnueva-contrasena');
    expect(recoveryRedirectTo('https://valmont.example')).toBe('https://valmont.example/auth/callback?type=recovery&next=%2Fnueva-contrasena');
  });

  test('el next va codificado (no "/nueva-contrasena" suelto) y se lee de vuelta como /nueva-contrasena', () => {
    const url = new URL(recoveryRedirectTo('http://localhost:4321'));
    expect(url.searchParams.get('type')).toBe('recovery');
    expect(url.searchParams.get('next')).toBe('/nueva-contrasena');
    expect(recoveryRedirectTo('http://localhost:4321')).toContain('next=%2Fnueva-contrasena');
  });
});

describe('validateNewPassword · límites 6–72 bytes e igualdad (mismos mensajes que el registro)', () => {
  test.each([
    [MIN_LEN - ONE, { password: MSG_FIELD.SHORT }],
    [MIN_LEN, {}],
    [MAX_LEN, {}],
    [MAX_LEN + ONE, { password: MSG_FIELD.LONG }],
  ])('%i caracteres iguales a su confirmación → %j', (len, expected) => {
    expect(validateNewPassword(dig(len), dig(len))).toEqual(expected);
  });

  test('72 bytes de ASCII pasan y 73 no; el mensaje nombra el máximo de 72', () => {
    expect(validateNewPassword(dig(MAX_LEN), dig(MAX_LEN))).toEqual({});
    expect(validateNewPassword(dig(MAX_LEN + ONE), dig(MAX_LEN + ONE))).toEqual({ password: MSG_FIELD.LONG });
    expect(MSG_FIELD.LONG).toContain('72');
  });

  test('el tope se cuenta en bytes UTF-8: 36 "é" (72 bytes) pasan; 37 "é" (74 bytes, solo 37 caracteres) no', () => {
    expect(validateNewPassword('é'.repeat(ACCENTED_OK), 'é'.repeat(ACCENTED_OK))).toEqual({});
    expect(validateNewPassword('é'.repeat(ACCENTED_TOO_LONG), 'é'.repeat(ACCENTED_TOO_LONG))).toEqual({ password: MSG_FIELD.LONG });
  });

  test('un emoji (4 bytes) cuenta por sus bytes: 18 emojis son 72 bytes y pasan; 19 no', () => {
    const emoji = (n: number): string => '😀'.repeat(n);
    const fits = MAX_LEN / BYTES_PER_EMOJI;
    expect(validateNewPassword(emoji(fits), emoji(fits))).toEqual({});
    expect(validateNewPassword(emoji(fits + ONE), emoji(fits + ONE))).toEqual({ password: MSG_FIELD.LONG });
  });

  test('vacía → "al menos 6 caracteres"', () => {
    expect(validateNewPassword('', '')).toEqual({ password: MSG_FIELD.SHORT });
  });

  test('distinta de la confirmación → error en password_confirm', () => {
    expect(validateNewPassword(FAKE_PHRASE, OTHER_PHRASE)).toEqual({ password_confirm: MSG_FIELD.MISMATCH });
  });

  test('confirmación vacía con contraseña válida → no coinciden', () => {
    expect(validateNewPassword(FAKE_PHRASE, '')).toEqual({ password_confirm: MSG_FIELD.MISMATCH });
  });

  test('corta y distinta: los dos errores a la vez', () => {
    expect(validateNewPassword('abc', 'abd')).toEqual({ password: MSG_FIELD.SHORT, password_confirm: MSG_FIELD.MISMATCH });
  });

  test('el espacio cuenta como carácter y no se recorta (6 espacios es válida en longitud)', () => {
    expect(validateNewPassword(' '.repeat(MIN_LEN), ' '.repeat(MIN_LEN))).toEqual({});
  });

  test('la validez no depende de mayúsculas ni de símbolos: solo longitud e igualdad', () => {
    expect(validateNewPassword('abcdef', 'ABCDEF')).toEqual({ password_confirm: MSG_FIELD.MISMATCH });
  });
});

describe('validateRegister · sin cambios de comportamiento', () => {
  const base = { full_name: FAKE_NAME, email: FAKE_EMAIL, password: FAKE_PHRASE, password_confirm: FAKE_PHRASE, accept_terms: true, birth_date: ADULT_BIRTH };
  const TODAY = '2026-11-29';

  test('una entrada válida sigue siendo { ok: true }', () => {
    expect(validateRegister(base, TODAY)).toEqual({ ok: true });
  });

  test('los errores de contraseña siguen en las mismas claves y con los mismos textos', () => {
    expect(validateRegister({ ...base, password: dig(MIN_LEN - ONE), password_confirm: dig(MIN_LEN - ONE) }, TODAY)).toEqual({ ok: false, errors: { password: MSG_FIELD.SHORT } });
    expect(validateRegister({ ...base, password: dig(MAX_LEN + ONE), password_confirm: dig(MAX_LEN + ONE) }, TODAY)).toEqual({ ok: false, errors: { password: MSG_FIELD.LONG } });
    expect(validateRegister({ ...base, password: dig(MAX_LEN), password_confirm: dig(MAX_LEN) }, TODAY)).toEqual({ ok: true });
    expect(validateRegister({ ...base, password: 'é'.repeat(ACCENTED_TOO_LONG), password_confirm: 'é'.repeat(ACCENTED_TOO_LONG) }, TODAY)).toEqual({ ok: false, errors: { password: MSG_FIELD.LONG } });
    expect(validateRegister({ ...base, password_confirm: OTHER_PHRASE }, TODAY)).toEqual({ ok: false, errors: { password_confirm: MSG_FIELD.MISMATCH } });
  });

  test('los demás campos se siguen validando junto con la contraseña', () => {
    const r = validateRegister({ ...base, full_name: '', email: 'no-es-correo', password: 'a', password_confirm: 'b', accept_terms: false, birth_date: '' }, TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['accept_terms', 'birth_date', 'email', 'full_name', 'password', 'password_confirm']);
  });
});

describe('guardia de rutas', () => {
  test('/recuperar y /nueva-contrasena NO son rutas protegidas: deciden por su cuenta (303 a /recuperar?error=enlace, no a /ingresar)', () => {
    ['/recuperar', '/nueva-contrasena', '/Nueva-Contrasena'].forEach((p) => expect(isProtectedPath(p), p).toBe(false));
  });

  test('/cuenta sigue protegida', () => {
    expect(isProtectedPath('/cuenta')).toBe(true);
  });
});
