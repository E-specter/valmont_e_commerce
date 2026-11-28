// Consulta de «Mis pedidos»: lista cerrada de claves (RT-C3). Todo lo demás se descarta. Puro.
import { parseGroup, type OrderGroup } from './order-status';

export const ORDER_PAGE_SIZE = 10;
const MAX_PAGE = 1000;

// Entero decimal de 1 a 4 cifras: "12" sí; "-1", "1e3", "abc" y "12345" no.
// https://regex101.com/?regex=%5E%5Cd%7B1%2C4%7D%24&testString=12
const PAGE = /^\d{1,4}$/;

/** `estado` por lista blanca, `page` entero 1…1000; el tamaño de página es fijo. */
export function parseOrderListQuery(sp: URLSearchParams): { group: OrderGroup; page: number } {
  const raw = sp.get('page');
  const n = raw !== null && PAGE.test(raw) ? parseInt(raw, 10) : 1;
  return { group: parseGroup(sp.get('estado')), page: n >= 1 && n <= MAX_PAGE ? n : 1 };
}

/** Claves en orden alfabético; sin `estado=todos` ni `page=1`. */
export function orderListHref(q: { group: OrderGroup; page: number }): string {
  const entries: [string, string][] = [
    ...(q.group !== 'todos' ? ([['estado', q.group]] as [string, string][]) : []),
    ...(q.page > 1 ? ([['page', String(q.page)]] as [string, string][]) : []),
  ];
  const s = new URLSearchParams(entries).toString();
  return s ? `/cuenta/pedidos?${s}` : '/cuenta/pedidos';
}
