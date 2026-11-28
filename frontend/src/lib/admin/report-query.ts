// Consulta de /admin/reportes: lista cerrada de claves (from, to, group, sort). Lo no válido se
// descarta sin error; el calendario y el rango (≤ 366 días) los decide el servidor.
import type { ReportGroup, ReportRange, TopSort } from '../api/admin-reports';

// Forma de un día ISO: acepta "2026-11-27"; rechaza "27/11/2026" y "x".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2026-11-27
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GROUPS: readonly string[] = ['day', 'week', 'month'];
const SORTS: readonly string[] = ['units', 'revenue'];

/** `invalid` nombra las claves recibidas (no vacías) pero descartadas. Un valor vacío cuenta como ausente. */
export function parseReportQuery(sp: URLSearchParams): {
  range: ReportRange;
  group: ReportGroup;
  sort: TopSort;
  invalid: string[];
} {
  const invalid: string[] = [];
  const pick = (key: string, ok: (v: string) => boolean): string | undefined => {
    const v = sp.get(key);
    if (typeof v !== 'string' || v === '') return undefined;
    if (ok(v)) return v;
    invalid.push(key);
    return undefined;
  };
  const from = pick('from', (v) => DATE.test(v));
  const to = pick('to', (v) => DATE.test(v));
  const group = pick('group', (v) => GROUPS.includes(v)) as ReportGroup | undefined;
  const sort = pick('sort', (v) => SORTS.includes(v)) as TopSort | undefined;
  return {
    range: { ...(from ? { from } : {}), ...(to ? { to } : {}) },
    group: group ?? 'day',
    sort: sort ?? 'units',
    invalid,
  };
}
