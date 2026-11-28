// Isla del gráfico «Ventas por período» (T-167, D-053 D-R4). Sin framework (D-014). Chart.js se importa
// de forma diferida y solo con los módulos usados, así que solo viaja en /admin/reportes. Los datos
// llegan del servidor en `data-series`; aquí no se calcula ningún importe.
import type { ReportGroup, SalesPoint } from '../lib/api/admin-reports';
import { axisLabel, chartModel } from '../lib/admin/report-chart';
import { formatMoney } from '../lib/format';

const READY = 'ready';
const FONT_PX = 12;
const OUTLINE_PX = 2;
const WIDE_TICKS = 12;
const NARROW_TICKS = 6;
const NARROW_PX = 480;
const show = (el: HTMLElement, visible: boolean): void => {
  el.hidden = !visible;
};

const token = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();
const money = (m: SalesPoint['net']) => formatMoney(m);

function readSeries(el: HTMLElement): { series: SalesPoint[]; group: ReportGroup } | null {
  try {
    const series: unknown = JSON.parse(el.dataset.series ?? '');
    const group = el.dataset.group;
    if (!Array.isArray(series) || series.length === 0 || (group !== 'day' && group !== 'week' && group !== 'month')) return null;
    return { series: series as SalesPoint[], group };
  } catch {
    return null;
  }
}

async function draw(el: HTMLElement): Promise<void> {
  const canvas = el.querySelector('canvas');
  const data = readSeries(el);
  if (!canvas || !data) return;
  const { Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip } = await import('chart.js');
  if (!el.isConnected) return;
  Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

  const { series, group } = data;
  const model = chartModel(series, group);
  const colors = {
    net: token(el, '--color-mint'),
    refunded: token(el, '--color-yellow'),
    surface: token(el, '--bg-surface'),
    raised: token(el, '--bg-surface-raised'),
    text: token(el, '--text-secondary'),
    primary: token(el, '--text-primary'),
    soft: token(el, '--stroke-soft'),
    control: token(el, '--stroke-control'),
  };
  const font = { family: token(el, '--font-ui') || 'sans-serif', size: FONT_PX };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  // Visible antes de medir: un contenedor oculto tiene tamaño 0.
  show(el, true);
  const chart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels: model.labels,
      datasets: [
        { label: 'Neto', data: model.net, backgroundColor: colors.net, borderColor: colors.surface, borderWidth: 1 },
        { label: 'Reembolsado', data: model.refunded, backgroundColor: 'transparent', borderColor: colors.refunded, borderWidth: OUTLINE_PX },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: motion.matches ? false : undefined,
      transitions: motion.matches ? { active: { animation: { duration: 0 } } } : undefined,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          border: { color: colors.control },
          ticks: { color: colors.text, font, maxRotation: 0, autoSkip: true, maxTicksLimit: WIDE_TICKS, callback: (_v, i) => axisLabel(model.labels[i] ?? '') },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: colors.soft },
          border: { display: false },
          ticks: { color: colors.text, font, callback: (v) => formatMoney({ amount: Number(v), currency: 'PEN' }) },
        },
      },
      plugins: {
        tooltip: {
          backgroundColor: colors.raised,
          borderColor: colors.control,
          borderWidth: 1,
          titleColor: colors.primary,
          bodyColor: colors.primary,
          displayColors: false,
          // Dos barras por período: un solo cuadro con los valores del servidor.
          filter: (item) => item.datasetIndex === 0,
          callbacks: {
            title: (items) => {
              const p = series[items[0]?.dataIndex ?? 0];
              return p ? `${model.labels[items[0].dataIndex]} · ${p.orders} ${p.orders === 1 ? 'pedido' : 'pedidos'}` : '';
            },
            label: (item) => {
              const p = series[item.dataIndex];
              return p ? [`Bruto: ${money(p.gross)}`, `Reembolsado: ${money(p.refunded)}`, `Neto: ${money(p.net)}`] : '';
            },
          },
        },
      },
      onResize: (c, size) => {
        const x = c.options.scales?.x;
        if (x?.ticks) x.ticks.maxTicksLimit = size.width < NARROW_PX ? NARROW_TICKS : WIDE_TICKS;
      },
    },
  });

  // La preferencia puede cambiar con la página abierta.
  const onMotion = () => {
    chart.options.animation = motion.matches ? false : undefined;
    chart.options.transitions = motion.matches ? { active: { animation: { duration: 0 } } } : undefined;
    chart.update('none');
  };
  motion.addEventListener('change', onMotion);

  // Si el nodo se retira del documento, se libera la instancia.
  const gone = new MutationObserver(() => {
    if (el.isConnected) return;
    motion.removeEventListener('change', onMotion);
    chart.destroy();
    gone.disconnect();
  });
  gone.observe(document.body, { childList: true, subtree: true });
}

function bind(el: HTMLElement): void {
  if (el.dataset[READY] !== undefined) return;
  el.dataset[READY] = '';
  // Sin gráfico (fallo de carga o de dibujo) vuelve a ocultarse: la tabla es la lectura completa.
  const start = async (): Promise<void> => {
    try {
      await draw(el);
    } catch {
      show(el, false);
    }
  };
  if (!('IntersectionObserver' in window)) return void start();
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    void start();
  });
  // El contenedor está `hidden` (no tiene caja): se observa el nodo que sí la tiene.
  io.observe(el.parentElement ?? el);
}

/** Idempotente: cada `[data-sales-chart]` se inicia una sola vez. */
export function initSalesCharts(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-sales-chart]').forEach(bind);
}
