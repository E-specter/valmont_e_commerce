// Recuperación de contraseña (T-221, RF01.04, SPEC identity §14).
export const RECOVERY_MAX_AGE_S = 900;

// Textos en el módulo neutro: los componentes no importan de lib/server (guardas de capas).
export { MSG_PASSWORD_UPDATED, MSG_RECOVERY_LINK_INVALID, MSG_RECOVERY_SENT, MSG_SAME_PASSWORD } from '../auth-messages';

/** ¿El access token viene del enlace de recuperación, reciente? La firma ya la validó el middleware. */
export function isRecoverySession(accessToken: string, nowS: number = Math.floor(Date.now() / 1000)): boolean {
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!Array.isArray(payload?.amr)) return false;
    return payload.amr.some((a: unknown) => {
      const { method, timestamp } = (a ?? {}) as { method?: unknown; timestamp?: unknown };
      return method === 'recovery' && typeof timestamp === 'number' && nowS - timestamp >= 0 && nowS - timestamp <= RECOVERY_MAX_AGE_S;
    });
  } catch {
    return false;
  }
}

export function recoveryRedirectTo(origin: string): string {
  return `${origin}/auth/callback?type=recovery&next=${encodeURIComponent('/nueva-contrasena')}`;
}
