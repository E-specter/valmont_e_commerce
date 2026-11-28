// Modelo del gráfico de ventas (T-167): 1 a 1 con la serie del servidor, sin sumar ni restar importes.
import type { ReportGroup, SalesPoint } from '../api/admin-reports';
import { dayLabel, periodLabel } from './report-format';

const GROUP_NAME: Record<ReportGroup, string> = { day: 'día', week: 'semana', month: 'mes' };
const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

/** `net` y `refunded` en céntimos, tal como llegan; la barra completa es el bruto. */
export function chartModel(series: SalesPoint[], group: ReportGroup): { labels: string[]; net: number[]; refunded: number[] } {
  return {
    labels: series.map((p) => periodLabel(p.period, group)),
    net: series.map((p) => p.net.amount),
    refunded: series.map((p) => p.refunded.amount),
  };
}

/** Resumen para lectores de pantalla; remite a la tabla, que sigue visible. */
export function chartAriaLabel(from: string, to: string, group: ReportGroup): string {
  return `Gráfico de barras de ventas por ${GROUP_NAME[group]}, del ${dayLabel(from)} al ${dayLabel(to)}: neto y reembolsado de cada período. Los mismos valores están en la tabla «Detalle por período».`;
}

// Acepta "28/11/2026", "Semana del 23/11/2026" y "noviembre de 2026"; lo demás se devuelve igual.
// https://regex101.com/?regex=(%5Cd%7B2%7D%2F%5Cd%7B2%7D)%2F%5Cd%7B4%7D%24&testString=Semana%20del%2023%2F11%2F2026
const DAY_END = /(\d{2}\/\d{2})\/\d{4}$/;
const MONTH_LABEL = /^(\p{L}+) de (\d{4})$/u;

/** Etiqueta corta del eje X: «28/11» o «nov 2026». */
export function axisLabel(label: string): string {
  const d = DAY_END.exec(label);
  if (d) return d[1];
  const m = MONTH_LABEL.exec(label);
  const i = m ? MONTHS.indexOf(m[1]) : -1;
  return m && i >= 0 ? `${MONTH_SHORT[i]} ${m[2]}` : label;
}
