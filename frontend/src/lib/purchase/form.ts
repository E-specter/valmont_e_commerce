// Lectura segura de formularios y consultas de la compra (RT-C3). Puro: sin entorno ni servidor.

// UUID 8-4-4-4-12 hexadecimal: "0a1b2c3d-0000-4000-8000-000000000000" sí; " 0a1b…" con espacios o "xyz" no.
// Probar: https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&flags=i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Entero decimal de 1 a 4 cifras: "05" y "12" sí; "1e1", "-1", "" y "12345" no.
// Probar: https://regex101.com/?regex=%5E%5Cd%7B1%2C4%7D%24
const SMALL_INT = /^\d{1,4}$/;

/** Cadena recortada; '' si falta o no es texto (un `File` nunca pasa). */
export function str(data: FormData, key: string): string {
  const v = data.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * Separa lo permitido de lo demás. `extra` lista las claves no permitidas, repetidas o con archivo,
 * y nunca sus valores. Las permitidas ausentes valen ''.
 */
export function pickFields(data: FormData, allowed: readonly string[]): { values: Record<string, string>; extra: string[] } {
  const entries = [...data.entries()];
  const repeated = (key: string): boolean => entries.filter(([k]) => k === key).length > 1;
  const extra = entries
    .filter(([key, value]) => !allowed.includes(key) || typeof value !== 'string' || repeated(key))
    .map(([key]) => key);
  const values = Object.fromEntries(allowed.map((key) => [key, str(data, key)]));
  return { values, extra: [...new Set(extra)] };
}

/** Entero decimal de 1 a 4 cifras dentro del rango; si no, null. */
export function intIn(raw: string, min: number, max: number): number | null {
  if (!SMALL_INT.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}

/** RT-C3: el valor de la consulta solo si está en la lista. */
export function flash(sp: URLSearchParams, key: string, allowed: readonly string[]): string | null {
  const v = sp.get(key);
  return v !== null && allowed.includes(v) ? v : null;
}

export function flashUuid(sp: URLSearchParams, key: string): string | null {
  const v = sp.get(key);
  return v !== null && UUID.test(v) ? v : null;
}
