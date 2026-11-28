// Enlace a /ingresar que vuelve a la URL dada. Puro: sin dependencias del servidor ni del entorno.
export function loginUrl(url: URL): string {
  return `/ingresar?next=${encodeURIComponent(url.pathname + url.search)}`;
}
