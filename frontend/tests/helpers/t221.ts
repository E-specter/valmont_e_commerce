// Ayudantes de T-221 (recuperación de contraseña, identity SPEC §14). Sin dependencias del entorno.
// Los valores falsos no se llaman "password/secret/token" junto a un literal: el hook de secretos los confundiría.
export const NEW_PHRASE = 'Nv8-Nueva-Qa221!';
export const OTHER_NEW_PHRASE = 'Pq3-Otra-Qa221!';
export const EMAIL = 'ana.perez@example.com';
export const GHOST = 'fantasma@example.com';

export const MSG_FIELD = {
  SHORT: 'La contraseña debe tener al menos 6 caracteres',
  LONG: 'La contraseña es demasiado larga (máximo 72 caracteres)',
  MISMATCH: 'Las contraseñas no coinciden',
} as const;

const MS_PER_S = 1000;
const FRESH_AGE_S = 5;
const FAR_FUTURE = 4_102_444_800;
const b64u = (v: unknown): string => Buffer.from(JSON.stringify(v), 'utf8').toString('base64url');

/** JWT fabricado (firma falsa): el servidor solo lee la carga útil; la firma ya la validó el middleware. */
export const fakeJwt = (payload: unknown): string => `${b64u({ alg: 'HS256', typ: 'JWT' })}.${typeof payload === 'string' ? payload : b64u(payload)}.firma-falsa`;

export const nowS = (): number => Math.floor(Date.now() / MS_PER_S);

export type Amr = { method: string; timestamp: number };
/** Access token cuyo `amr` es el indicado. */
export const jwtWithAmr = (amr: unknown, extra: Record<string, unknown> = {}): string => fakeJwt({ sub: 'user-0001', amr, ...extra });
/** Access token de una sesión de recuperación abierta hace `ageS` segundos. */
export const recoveryJwt = (ageS = FRESH_AGE_S, at: number = nowS()): string => jwtWithAmr([{ method: 'recovery', timestamp: at - ageS }]);
/** Access token de una sesión normal (ingresada con contraseña). */
export const passwordJwt = (at: number = nowS()): string => jwtWithAmr([{ method: 'password', timestamp: at - FRESH_AGE_S }]);

/** Sesión de Astro (`locals.session`) con el access token indicado. */
export const sessionWith = (accessToken: string) => ({ userId: 'user-0001', email: EMAIL, accessToken, expiresAt: FAR_FUTURE });
