// Ayudante de T-154: con sesión, toda página de la tienda con cabecera completa hace dos lecturas propias de la cabecera (`GET /cart` y
// `GET /wishlist`, memoizadas por petición). Las pruebas de páginas que cuentan «las llamadas de la página» las separan con este filtro,
// para seguir afirmando exactamente lo que la página pide por su cuenta sin que la cabecera cuente como una llamada de la página.
// Una lectura de la cabecera: "GET http://api.test:8000/api/v1/cart" y "GET /wishlist" casan; "GET /cart/items/x" y "POST /cart" no.
// Probar: https://regex101.com/?flavor=javascript&regex=(%5E%7C%5C%2F)(cart%7Cwishlist)%24&flags=
const HEADER_PATH = /(^|\/)(cart|wishlist)$/;

type Callish = { method: string; url?: string; path?: string };

export const isHeaderRead = (c: Callish): boolean => c.method === 'GET' && HEADER_PATH.test((c.url ?? c.path ?? '').split('?')[0]);
/** Las llamadas que hace la página por su cuenta (sin las dos lecturas de la cabecera). */
export const pageCalls = <T extends Callish>(calls: T[]): T[] => calls.filter((c) => !isHeaderRead(c));
/** Las lecturas de la cabecera. */
export const headerReads = <T extends Callish>(calls: T[]): T[] => calls.filter(isHeaderRead);
