// Cuenta atrás del pedido pendiente: <time data-countdown data-seconds="N">. Parte de los segundos del servidor
// y avanza con performance.now(); nunca usa la hora del cliente ni recarga la página.
const REFRESH_MS = 30_000;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const MINUTE_DIGITS = 2;

export function countdownText(seconds: number): string {
  if (!(seconds > 0)) return 'Venció';
  if (seconds < SECONDS_PER_MINUTE) return 'Vence en menos de 1 min';
  if (seconds < SECONDS_PER_HOUR) return `Vence en ${Math.ceil(seconds / SECONDS_PER_MINUTE)} min`;
  const h = Math.floor(seconds / SECONDS_PER_HOUR);
  const m = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  return `Vence en ${h} h ${String(m).padStart(MINUTE_DIGITS, '0')} min`;
}

function bind(el: HTMLElement): void {
  if (el.dataset.countdownReady !== undefined) return;
  const raw = el.dataset.seconds;
  const total = raw !== undefined && raw.trim() !== '' ? Number(raw) : NaN;
  // Atributo vacío, no numérico o negativo: se conserva el texto del servidor y no hay cuenta atrás.
  if (!Number.isFinite(total) || total < 0) return;
  el.setAttribute('data-countdown-ready', '');
  const start = performance.now();
  const tick = (): void => {
    const left = total - (performance.now() - start) / MS_PER_SECOND;
    el.replaceChildren(countdownText(left));
    if (left <= 0) clearInterval(timer);
  };
  const timer = setInterval(tick, REFRESH_MS);
  tick();
}

export function initCountdown(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-countdown]').forEach(bind);
}
