// Ayudantes de T-190 (entradas al asistente desde Mi cuenta y la ficha): consultas por rol y nombre accesible sobre el HTML que
// entrega la Container API. No dependen de clases ni de la estructura interna: el contrato son los textos, los roles y los enlaces
// de STATUS «T-190» (CA-ASSISTANT-42). Sin red.
export const NONE = 0;
export const ONE = 1;
export const FOUR = 4;
export const HOSTILE = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';

// Acepta el título del bloque: "Asistente VALMONT" y "asistente valmont" casan; "Asistente con IA" no.
// https://regex101.com/?regex=%5Easistente%20valmont%24&flags=i
export const BLOCK_TITLE = /^asistente valmont$/i;
// Acepta el enlace al asesor: "Consultar con un asesor" casa; "Consultar el catálogo" no.
// https://regex101.com/?regex=consultar%20con%20un%20asesor&flags=i
export const ASESOR = /consultar con un asesor/i;
// Acepta el acceso a gustos: "Mis gustos" casa; "Mis pedidos" no.
// https://regex101.com/?regex=mis%20gustos&flags=i
export const TASTES = /mis gustos/i;
// Acepta el acceso a pedidos: "Mis pedidos" y "Consultar pedido" casan; "Mis gustos" no.
// https://regex101.com/?regex=pedido&flags=i
export const ORDERS = /pedido/i;
// Acepta el acceso a recomendaciones: "Recomendaciones" y "Ayúdame a elegir" casan; "Mis pedidos" no.
// https://regex101.com/?regex=recomend%7Celegir&flags=i
export const RECOMMEND = /recomend|elegir/i;
// Acepta el nombre de una entrada al asistente en la ficha: "Preguntar al asistente" y "Consultar con un asesor" casan; "Añadir al carrito" no.
// https://regex101.com/?regex=asistente%7Casesor%7Cpregunt&flags=i
export const FICHA_ENTRY = /asistente|asesor|pregunt/i;
// Acepta un destino interno: "/relojes" y "/nosotros#contacto" casan; "//evil.test" y "https://evil.test" no.
// https://regex101.com/?regex=%5E%2F(%3F!%2F)&flags=
export const INTERNAL = /^\/(?!\/)/;

// Acepta espacios repetidos: "a   b" casa; "ab" no.
// https://regex101.com/?regex=%5Cs%2B&flags=g
const SPACES = /\s+/g;
export const squash = (s: string | null | undefined): string => (s ?? '').replace(SPACES, ' ').trim();

/** Nombre accesible aproximado: aria-label, o el texto (con el `alt` de las imágenes). */
export function nameOf(el: Element): string {
  const label = el.getAttribute('aria-label');
  if (label) return squash(label);
  const alt = [...el.querySelectorAll('img[alt]')].map((i) => i.getAttribute('alt')).join(' ');
  return squash(`${el.textContent ?? ''} ${alt}`);
}

const CONTROLS = 'button, a[href], [role="button"], [role="link"]';
export const controlsIn = (scope: ParentNode): Element[] => [...scope.querySelectorAll(CONTROLS)];
export const named = (scope: ParentNode, re: RegExp): Element[] => controlsIn(scope).filter((c) => re.test(nameOf(c)));

/** Bloque «Asistente VALMONT» de Mi cuenta: la sección que contiene ese encabezado dentro de `main` (el diálogo del widget queda fuera de `main`). */
export function assistantBlock(doc: Document): Element | null {
  const main = doc.querySelector('main');
  const heading = [...(main?.querySelectorAll('h1, h2, h3, h4') ?? [])].find((h) => BLOCK_TITLE.test(squash(h.textContent)));
  return heading ? (heading.closest('section, [role="region"], aside, article') ?? heading.parentElement) : null;
}
export const headingsOf = (doc: Document): Element[] =>
  [...(doc.querySelector('main')?.querySelectorAll('h1, h2, h3, h4') ?? [])].filter((h) => BLOCK_TITLE.test(squash(h.textContent)));

/** HTML en bruto del bloque (incluye lo que haya dentro de `<noscript>`), desde su encabezado hasta el cierre de la sección. */
export function rawBlock(html: string): string {
  // Acepta el título como texto de una etiqueta: "<h2>Asistente VALMONT</h2>" casa; "Asistente con IA" no.
  // https://regex101.com/?regex=%3E%5Cs*Asistente%20VALMONT%5Cs*%3C&flags=i
  const at = html.search(/>\s*Asistente VALMONT\s*</i);
  if (at < NONE) return '';
  const end = html.indexOf('</section>', at);
  return html.slice(at, end < NONE ? undefined : end);
}

/** El widget del asistente de la página (uno solo, fuera de `main`). */
export const widgetOf = (doc: Document): Element | null => doc.querySelector('valmont-assistant');
