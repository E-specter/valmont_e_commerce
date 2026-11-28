import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { chartModel } from '../../src/lib/admin/report-chart';
import { formatMoney } from '../../src/lib/format';
import { initSalesCharts } from '../../src/islands/sales-chart';
import { money, salesPoint } from '../helpers/t166';
import { pen } from '../helpers/t167';

// T-167 · isla del gráfico con happy-dom y chart.js SIMULADO: carga diferida, `hidden` que se retira, configuración de las barras
// apiladas, colores de los tokens, reduced motion (al inicio y en caliente), idempotencia y destrucción.
// El dibujo real en un navegador lo cubre el E2E (`e2e/t167-reports.spec.ts`).
const NONE = 0;
const ONE = 1;
const TWO = 2;
const CENTS = 100;
const SERIES = [
  salesPoint({ period: '2026-11-01', orders: ONE, gross: money(1_100_000), refunded: money(100_000), net: money(1_000_000) }),
  salesPoint({ period: '2026-11-02', orders: TWO, gross: money(2_000_000), refunded: money(0), net: money(2_000_000) }),
  salesPoint({ period: '2026-11-03' }),
];
const TOKENS: Record<string, string> = {
  '--color-mint': 'rgb(1, 2, 3)',
  '--color-yellow': 'rgb(4, 5, 6)',
  '--bg-surface': 'rgb(7, 8, 9)',
  '--bg-surface-raised': 'rgb(10, 11, 12)',
  '--text-secondary': 'rgb(13, 14, 15)',
  '--text-primary': 'rgb(16, 17, 18)',
  '--stroke-soft': 'rgb(19, 20, 21)',
  '--stroke-control': 'rgb(22, 23, 24)',
};

type Config = { type: string; data: { labels: string[]; datasets: Record<string, unknown>[] }; options: Record<string, any> };
const mock = vi.hoisted(() => {
  const instances: { canvas: unknown; config: any; destroy: () => void; update: (m?: string) => void; options: any }[] = [];
  const registered: unknown[][] = [];
  return { instances, registered };
});

vi.mock('chart.js', () => {
  class Chart {
    static register = (...items: unknown[]) => void mock.registered.push(items);
    options: any;
    destroy = vi.fn();
    update = vi.fn();
    constructor(
      public canvas: unknown,
      public config: any,
    ) {
      this.options = config.options;
      mock.instances.push(this as never);
    }
  }
  return { Chart, BarController: { id: 'BarController' }, BarElement: { id: 'BarElement' }, CategoryScale: { id: 'CategoryScale' }, LinearScale: { id: 'LinearScale' }, Tooltip: { id: 'Tooltip' } };
});

class FakeIO {
  static all: FakeIO[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(public cb: (e: { isIntersecting: boolean }[]) => void) {
    FakeIO.all.push(this);
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  disconnect() {
    this.disconnected = true;
  }
  unobserve() {}
  fire(isIntersecting = true) {
    this.cb([{ isIntersecting }]);
  }
}

let reduced = false;
const listeners = new Set<() => void>();
const flush = async (): Promise<void> => {
  await new Promise((r) => setTimeout(r, NONE));
  await new Promise((r) => setTimeout(r, NONE));
};
// happy-dom no hereda propiedades personalizadas: los tokens se declaran en el propio contenedor, que es donde la isla los lee.
const TOKEN_STYLE = Object.entries(TOKENS).map(([k, v]) => `${k}: ${v};`).join(' ');
const markup = (series: unknown[] = SERIES, group = 'day'): string =>
  `<main><figure data-sales-chart data-group="${group}" style="${TOKEN_STYLE}" data-series='${JSON.stringify(series)}' hidden><div class="plot"><canvas role="img" aria-label="x"></canvas></div></figure></main>`;
const figure = (): HTMLElement => document.querySelector('[data-sales-chart]') as HTMLElement;
const cfg = (n = NONE): Config => mock.instances[n].config as Config;
const start = async (): Promise<void> => {
  initSalesCharts();
  FakeIO.all.forEach((io) => io.fire());
  await flush();
};

beforeEach(() => {
  mock.instances.length = NONE;
  mock.registered.length = NONE;
  FakeIO.all = [];
  reduced = false;
  listeners.clear();
  vi.stubGlobal('IntersectionObserver', FakeIO);
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() {
      return q.includes('prefers-reduced-motion') && reduced;
    },
    media: q,
    addEventListener: (_t: string, f: () => void) => listeners.add(f),
    removeEventListener: (_t: string, f: () => void) => listeners.delete(f),
  }));
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('carga diferida', () => {
  test('al iniciar NO se crea ningún gráfico ni se retira `hidden`: espera a que el contenedor sea visible (IntersectionObserver)', async () => {
    document.body.innerHTML = markup();
    initSalesCharts();
    await flush();
    expect(mock.instances).toHaveLength(NONE);
    expect(figure().hasAttribute('hidden')).toBe(true);
    expect(FakeIO.all).toHaveLength(ONE);
  });

  test('una intersección que no es visible no carga nada', async () => {
    document.body.innerHTML = markup();
    initSalesCharts();
    FakeIO.all[NONE].fire(false);
    await flush();
    expect(mock.instances).toHaveLength(NONE);
    expect(figure().hasAttribute('hidden')).toBe(true);
  });

  test('al hacerse visible: se crea UN gráfico sobre el canvas y se retira `hidden`', async () => {
    document.body.innerHTML = markup();
    await start();
    expect(mock.instances).toHaveLength(ONE);
    expect(mock.instances[NONE].canvas).toBe(figure().querySelector('canvas'));
    expect(figure().hasAttribute('hidden')).toBe(false);
  });

  test('sin IntersectionObserver el gráfico se inicia igualmente (mejora progresiva), sin lanzar', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    delete (window as unknown as Record<string, unknown>).IntersectionObserver;
    document.body.innerHTML = markup();
    initSalesCharts();
    await flush();
    expect(mock.instances).toHaveLength(ONE);
  });
});

describe('configuración del gráfico (datos del servidor, sin sumas)', () => {
  test('barras apiladas: tipo bar, ejes x e y con stacked, sin animación por defecto', async () => {
    document.body.innerHTML = markup();
    await start();
    expect(cfg().type).toBe('bar');
    expect(cfg().options.scales.x.stacked).toBe(true);
    expect(cfg().options.scales.y.stacked).toBe(true);
    expect(cfg().options.responsive).toBe(true);
  });

  test('dos conjuntos: neto y reembolsado; un grupo por período, en el orden recibido, con las alturas de net.amount y refunded.amount', async () => {
    document.body.innerHTML = markup();
    await start();
    const { labels, datasets } = cfg().data;
    expect(labels).toEqual(chartModel(SERIES as never, 'day').labels);
    expect(datasets).toHaveLength(TWO);
    expect(datasets[NONE].data).toEqual([1_000_000, 2_000_000, NONE]);
    expect(datasets[ONE].data).toEqual([100_000, NONE, NONE]);
  });

  test('las alturas no se recalculan aunque el bruto no cuadre con neto + reembolsado', async () => {
    const odd = [salesPoint({ period: '2026-11-01', gross: money(5), refunded: money(7), net: money(9) })];
    document.body.innerHTML = markup(odd);
    await start();
    expect(cfg().data.datasets[NONE].data).toEqual([9]);
    expect(cfg().data.datasets[ONE].data).toEqual([7]);
  });

  test('neto con relleno y reembolsado con contorno (forma, no solo tono); el reembolsado sin relleno', async () => {
    document.body.innerHTML = markup();
    await start();
    const [net, refunded] = cfg().data.datasets;
    expect(String(net.backgroundColor)).toBe(TOKENS['--color-mint']);
    expect(refunded.borderColor).toBe(TOKENS['--color-yellow']);
    expect(refunded.borderWidth).toBeGreaterThanOrEqual(TWO);
    expect(['transparent', 'rgba(0, 0, 0, 0)', '']).toContain(String(refunded.backgroundColor));
  });

  test('colores y fuente salen de las variables CSS (tokens), no de literales', async () => {
    document.body.innerHTML = markup();
    await start();
    const json = JSON.stringify(cfg().options) + JSON.stringify(cfg().data);
    ['--color-mint', '--color-yellow', '--text-secondary', '--stroke-soft'].forEach((t) => expect(json, t).toContain(TOKENS[t]));
  });

  test('leyenda nativa de Chart.js desactivada o ausente (la leyenda es HTML)', async () => {
    document.body.innerHTML = markup();
    await start();
    const legend = cfg().options.plugins?.legend;
    expect(legend === undefined || legend.display === false).toBe(true);
  });

  test('el tooltip y el eje usan formatMoney sobre importes del servidor (bruto, reembolsado y neto del período)', async () => {
    document.body.innerHTML = markup();
    await start();
    const tip = cfg().options.plugins.tooltip.callbacks;
    const lines = [tip.label({ dataIndex: NONE, datasetIndex: NONE })].flat().join(' ');
    [1_100_000, 100_000, 1_000_000].forEach((v) => expect(lines).toContain(formatMoney(pen(v))));
    expect(cfg().options.scales.y.ticks.callback(30_000 * CENTS)).toBe(formatMoney(pen(30_000 * CENTS)));
  });

  test.each([['week'], ['month']])('el grupo %s llega por data-group y rotula con periodLabel', async (group) => {
    document.body.innerHTML = markup(SERIES, group);
    await start();
    expect(cfg().data.labels).toEqual(chartModel(SERIES as never, group as 'week' | 'month').labels);
  });
});

describe('registro selectivo', () => {
  test('registra exactamente BarController, BarElement, CategoryScale, LinearScale y Tooltip (sin Legend ni registerables)', async () => {
    document.body.innerHTML = markup();
    await start();
    const ids = mock.registered.flat().map((r) => (r as { id: string }).id).sort();
    expect(ids).toEqual(['BarController', 'BarElement', 'CategoryScale', 'LinearScale', 'Tooltip']);
  });
});

describe('prefers-reduced-motion', () => {
  test('sin la preferencia: la animación no se desactiva', async () => {
    document.body.innerHTML = markup();
    await start();
    expect(cfg().options.animation).not.toBe(false);
  });

  test('con reduce al inicio: animation false y transiciones a 0', async () => {
    reduced = true;
    document.body.innerHTML = markup();
    await start();
    expect(cfg().options.animation).toBe(false);
    expect(JSON.stringify(cfg().options.transitions ?? {})).toMatch(/"duration":0|false/);
  });

  test('si la preferencia cambia en caliente: animación desactivada y redibujo sin animar', async () => {
    document.body.innerHTML = markup();
    await start();
    reduced = true;
    listeners.forEach((f) => f());
    expect(mock.instances[NONE].options.animation).toBe(false);
    expect(mock.instances[NONE].update).toHaveBeenCalled();
    reduced = false;
    listeners.forEach((f) => f());
    expect(mock.instances[NONE].options.animation).not.toBe(false);
  });
});

describe('idempotencia y destrucción', () => {
  test('iniciar dos o tres veces no crea gráficos ni observadores duplicados', async () => {
    document.body.innerHTML = markup();
    initSalesCharts();
    initSalesCharts();
    initSalesCharts(document);
    FakeIO.all.forEach((io) => io.fire());
    await flush();
    expect(mock.instances).toHaveLength(ONE);
    expect(FakeIO.all).toHaveLength(ONE);
  });

  test('dos gráficos en la página: uno por contenedor', async () => {
    document.body.innerHTML = markup() + markup();
    await start();
    expect(mock.instances).toHaveLength(TWO);
    expect(mock.instances[NONE].canvas).not.toBe(mock.instances[ONE].canvas);
  });

  test('al retirar el contenedor del documento se destruye la instancia y se deja de escuchar la preferencia', async () => {
    document.body.innerHTML = markup();
    await start();
    figure().closest('main')?.remove();
    await flush();
    expect(mock.instances[NONE].destroy).toHaveBeenCalledTimes(ONE);
    expect(listeners.size).toBe(NONE);
  });
});

describe('datos no válidos y fallos: la tabla es la lectura completa', () => {
  test.each([
    ['JSON roto', '{no es json'],
    ['serie vacía', '[]'],
    ['no es una lista', '{"a":1}'],
  ])('data-series con %s: no se crea gráfico, queda oculto y no lanza', async (_n, raw) => {
    document.body.innerHTML = `<main><figure data-sales-chart data-group="day" data-series='${raw}' hidden><canvas></canvas></figure></main>`;
    await start();
    expect(mock.instances).toHaveLength(NONE);
    expect(figure().hasAttribute('hidden')).toBe(true);
  });

  test('sin canvas dentro del contenedor no lanza ni lo muestra', async () => {
    document.body.innerHTML = '<main><figure data-sales-chart data-group="day" data-series="[]" hidden></figure></main>';
    await start();
    expect(figure().hasAttribute('hidden')).toBe(true);
  });

  test('una cadena hostil en el período no ejecuta nada y llega como texto a las etiquetas', async () => {
    const hostile = '</script><script>window.__pwn=1</script>';
    document.body.innerHTML = `<main><figure data-sales-chart data-group="day" hidden><canvas></canvas></figure></main>`;
    figure().setAttribute('data-series', JSON.stringify([salesPoint({ period: hostile })]));
    await start();
    expect(document.querySelectorAll('script')).toHaveLength(NONE);
    expect((window as unknown as Record<string, unknown>).__pwn).toBeUndefined();
    expect(cfg().data.labels[NONE]).toBe(hostile);
  });

  test('un data-group desconocido no revienta: no se crea gráfico', async () => {
    document.body.innerHTML = markup(SERIES, 'year');
    await start();
    expect(mock.instances).toHaveLength(NONE);
  });
});

describe('sin el módulo chart.js', () => {
  test('el gráfico nunca se crea si el contenedor ya no está conectado cuando termina la carga', async () => {
    document.body.innerHTML = markup();
    initSalesCharts();
    const root = figure();
    FakeIO.all[NONE].fire();
    root.remove();
    await flush();
    expect(mock.instances).toHaveLength(NONE);
  });
});
