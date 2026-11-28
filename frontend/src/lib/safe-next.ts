// Validación de `next`/`volver` (STATUS ui §3.2). Puro: sin dependencias del servidor ni del entorno.
/** Solo rutas internas ('/x'): no '//x', no con '\', sin esquema ni caracteres de control. Si no, `fallback`. */
export function safeNext(raw: string | null | undefined, fallback = '/'): string {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return fallback;
  // Rechaza '\' y caracteres de control: "/a\b" y "/a<LF>b" fallan; "/a/b" pasa.
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  try {
    if (new URL(raw, 'http://internal.invalid').origin !== 'http://internal.invalid') return fallback;
  } catch {
    return fallback;
  }
  return raw;
}
