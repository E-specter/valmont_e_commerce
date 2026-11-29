// T-018h: patrones de `security.allowedDomains` de Astro a partir de SITE_URL (compose la toma de PUBLIC_URL de deploy/.env).
// Astro solo confía en X-Forwarded-Host/-Proto/-Port si coinciden con uno de estos patrones; sin ellos,
// tras Caddy la URL de la petición no coincide con su Origin y todo POST de /bff y /salir da 403.
// El valor se graba en el manifiesto al compilar: cambiar de dominio exige recompilar el frontend.

/**
 * @param {string | undefined} publicUrl p. ej. "https://valmont.pe" o "https://localhost:18443"
 * @returns {{ protocol: 'https', hostname: string, port?: string }[]}
 */
export function allowedDomainsFrom(publicUrl) {
  const raw = (publicUrl ?? '').trim();
  if (raw === '') return []; // desarrollo y E2E: sin proxy, nada que validar
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`SITE_URL (PUBLIC_URL de deploy/.env) no es una URL válida: "${raw}" (se espera p. ej. https://valmont.pe)`);
  }
  if (url.protocol !== 'https:') {
    throw new Error(`SITE_URL (PUBLIC_URL de deploy/.env) debe usar https: (recibido "${url.protocol}")`);
  }
  // url.port queda vacío con el 443 explícito o implícito: el patrón sin puerto cubre ambos.
  return [url.port ? { protocol: 'https', hostname: url.hostname, port: url.port } : { protocol: 'https', hostname: url.hostname }];
}
