// Etiquetas de período de los reportes (D-B5). Fechas de calendario: sin zona horaria del navegador.
import type { ReportGroup } from '../api/admin-reports';

// Acepta "2026-11-28"; rechaza "28/11/2026" (se devuelve tal cual).
// https://regex101.com/?regex=%5E%28%5Cd%7B4%7D%29-%28%5Cd%7B2%7D%29-%28%5Cd%7B2%7D%29%24&testString=2026-11-28
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

// Como es-PE (setiembre); la tabla evita Intl fuera de lib/format.ts.
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

// Mes 01-12 y día 01-31 (el calendario fino lo valida el servidor).
function parts(isoDate: string): [string, string, string] | null {
  const m = typeof isoDate === 'string' ? DAY.exec(isoDate) : null;
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return [m[1], m[2], m[3]];
}

/** 'YYYY-MM-DD' → 'dd/mm/aaaa'. */
export function dayLabel(isoDate: string): string {
  const p = parts(isoDate);
  return p ? `${p[2]}/${p[1]}/${p[0]}` : isoDate;
}

/** día → '28/11/2026'; semana → 'Semana del 23/11/2026'; mes → 'noviembre de 2026'. */
export function periodLabel(isoDate: string, group: ReportGroup): string {
  const p = parts(isoDate);
  if (!p) return isoDate;
  if (group === 'week') return `Semana del ${dayLabel(isoDate)}`;
  if (group === 'month') return `${MONTHS[+p[1] - 1]} de ${p[0]}`;
  return dayLabel(isoDate);
}
