// Módulo hoja (sin imports): lo usa el script de cierre de sesión de BaseLayout en todas las páginas (T-200).
export const PREFIX = 'valmont.assistant.';

/** Borra de localStorage todas las claves `valmont.assistant.*` de cualquier cuenta. */
export function clearAssistantKeys(): void {
  try {
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((k): k is string => k?.startsWith(PREFIX) ?? false)
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* sin almacenamiento */
  }
}
