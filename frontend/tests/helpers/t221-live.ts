// T-221 · usuarios de prueba `qa-t221-*` contra el Supabase local (API de administración). Las claves viven solo en memoria.
// Solo se crea y se borra lo que crea esta suite.
import { dropQaProfile, type LiveEnv } from './supabase-live';

export const QA_OLD_PHRASE = 'Qa-T221-Antigua-2026!';
export const QA_NEW_PHRASE = 'Qa-T221-Nueva-2026!';
export const QA_THIRD_PHRASE = 'Qa-T221-Tercera-2026!';

const RADIX = 36;
const SKIP = 2;
const LEN = 7;
const OK_MAX = 300;
const uniqueSuffix = (): string => `${Date.now()}-${Math.random().toString(RADIX).slice(SKIP, LEN)}`;

export type RecoveryUser = { id: string; email: string };

async function admin<T>(env: LiveEnv, path: string, init: RequestInit = {}): Promise<{ status: number; body: T | undefined }> {
  const res = await fetch(`${env.url}${path}`, {
    ...init,
    headers: { apikey: env.service, authorization: `Bearer ${env.service}`, 'content-type': 'application/json', ...init.headers },
  });
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as T) : undefined };
}

/** Correo único `qa-t221-<tag>-…` que no existe en Auth (para probar la no enumeración). */
export const ghostEmail = (tag = 'ghost'): string => `qa-t221-${tag}-${uniqueSuffix()}@example.test`;

/** Crea un cliente confirmado `qa-t221-*` con la contraseña antigua. */
export async function createRecoveryUser(env: LiveEnv, tag: string): Promise<RecoveryUser> {
  const email = ghostEmail(tag);
  const { status, body } = await admin<{ id: string }>(env, '/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, password: QA_OLD_PHRASE, email_confirm: true }),
  });
  if (status >= OK_MAX || !body) throw new Error(`No se pudo crear el usuario de prueba (HTTP ${status})`);
  return { id: body.id, email };
}

export async function deleteRecoveryUser(env: LiveEnv, user: RecoveryUser): Promise<void> {
  dropQaProfile(user.id);
  await admin(env, `/auth/v1/admin/users/${user.id}`, { method: 'DELETE' }).catch(() => undefined);
}

/** ¿Auth acepta esta contraseña para este correo? (API de contraseña con la clave anónima; no toca el navegador.) */
export async function passwordWorks(env: LiveEnv, email: string, phrase: string): Promise<boolean> {
  const res = await fetch(`${env.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.anon, authorization: `Bearer ${env.anon}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: phrase }),
  });
  return res.ok;
}

/** Usuarios `qa-t221-*` que quedaron en Auth (control de limpieza). */
export async function leftovers(env: LiveEnv, mine: string[]): Promise<string[]> {
  const { body } = await admin<{ users: { email: string }[] }>(env, '/auth/v1/admin/users?per_page=1000');
  return (body?.users ?? []).map((u) => u.email).filter((e) => mine.includes(e));
}
