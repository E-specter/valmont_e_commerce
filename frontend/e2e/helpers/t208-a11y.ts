// T-208 · comprobaciones de accesibilidad que se aplican a CADA página del mapa del sitio (axe + teclado + objetivos + desbordes + movimiento).
// Cada función devuelve la lista de problemas (cadenas legibles) en vez de lanzar: la suite acumula todos los de una página y los reporta juntos.
import type { Page } from '@playwright/test';
import { expectNoA11yViolations } from './axe';

const MIN_TARGET = 44; // `--touch-target` de la marca
const WCAG_MIN_TARGET = 24; // WCAG 2.5.8 (AA)
const TOLERANCE = 0.5;
const MAX_STOPS = 80;
const MAX_LIST = 12;
const SHORT = 40;
const AXE_CLIP = 900;
const ONE = 1;
const THREE = 3;
const FOCUS_POINTS = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]; // fracciones del rectángulo del foco que se prueban
const MAX_REPEAT = 8; // un campo datetime-local admite varios Tab dentro de sí mismo (día, mes, año, hora, minuto, a. m./p. m. y calendario: 7)
const FOCUS_KEY = 30;
const MS_PER_S = 1000;
const SENTENCE_SLACK = 3;
const QUARTER = 0.25;
const HALF = 0.5;
const THREE_QUARTERS = 0.75;
const SAMPLE_POINTS = [QUARTER, HALF, THREE_QUARTERS]; // puntos de la tarjeta donde se prueba si el enlace es extendido
const NEWLINE = '\n';
// Acepta cualquier racha de espacios o saltos de línea: "a \n b" casa; "ab" no.
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%0A%20b
const SPACES = /\s+/g;

const clip = (list: string[]): string[] => (list.length > MAX_LIST ? [...list.slice(0, MAX_LIST), `… y ${list.length - MAX_LIST} más`] : list);

export async function axeProblems(page: Page): Promise<string[]> {
  try {
    await expectNoA11yViolations(page);
    return [];
  } catch (e) {
    return [`axe: ${(e as Error).message.replace(SPACES, ' ').slice(0, AXE_CLIP)}`];
  }
}

/** El documento no debe desbordar en horizontal (WCAG 1.4.10, reflujo). */
export async function overflowProblems(page: Page): Promise<string[]> {
  const o = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  return o.scroll > o.client + ONE ? [`desborde horizontal: scrollWidth ${o.scroll} > ${o.client}`] : [];
}

/** Estructura mínima: idioma, título, un único h1 y un único `main#contenido` (destino del enlace «Saltar al contenido»). */
export async function structureProblems(page: Page): Promise<string[]> {
  const s = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.title.trim(),
    h1: [...document.querySelectorAll('h1')].filter((h) => h.getClientRects().length > 0).length,
    main: document.querySelectorAll('main').length,
    target: document.getElementById('contenido')?.tagName ?? null,
    skip: document.querySelector('a.skip-link')?.getAttribute('href') ?? null,
  }));
  return [
    ...(s.lang ? [] : ['falta html[lang]']),
    ...(s.title ? [] : ['título vacío']),
    ...(s.h1 === ONE ? [] : [`h1 visibles: ${s.h1} (se espera 1)`]),
    ...(s.main === ONE ? [] : [`landmarks main: ${s.main} (se espera 1)`]),
    ...(s.skip === '#contenido' && s.target === 'MAIN' ? [] : [`enlace de salto o destino: skip=${s.skip} destino=${s.target}`]),
  ];
}

/** Objetivos táctiles/de puntero: todo control visible mide >= 44 px (marca) y nunca < 24 (WCAG 2.5.8). Los enlaces dentro de una frase están exentos. */
export async function targetProblems(page: Page, minimum: number = MIN_TARGET, scope = ''): Promise<string[]> {
  const found = await page.evaluate(
    ({ min, tol, short, slack, nl, fractions, scope: only }) => {
      const SEL =
        'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=switch], [role=checkbox], [role=radio]';
      const out: { label: string; w: number; h: number }[] = [];
      const label = (el: Element): string => {
        const raw = el.getAttribute('aria-label') ?? (el as HTMLElement).innerText ?? el.getAttribute('name') ?? '';
        const type = el.getAttribute('type');
        return `${el.tagName.toLowerCase()}${type ? `[${type}]` : ''}("${raw.replaceAll(nl, ' ').trim().slice(0, short)}")`;
      };
      const check = (el: Element): void => {
        if ((el as HTMLButtonElement).disabled || el.closest('[inert],[aria-hidden="true"],[hidden]')) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return;
        // El enlace extendido solo se puede probar con un clic de verdad dentro de la ventana: se lleva la tarjeta a la vista antes de medir.
        if (el.tagName === 'A' && el.closest('article, li, [class*="card"]') && el.getBoundingClientRect().height + tol < min) el.scrollIntoView({ block: 'center' });
        const own = el.getBoundingClientRect();
        const lbl = (el as HTMLInputElement).labels?.[0];
        const l = lbl && ['checkbox', 'radio', 'file'].includes((el as HTMLInputElement).type) ? lbl.getBoundingClientRect() : own;
        // Enlace extendido (la tarjeta entera es el objetivo): si un clic dentro de la tarjeta cae en este enlace, el objetivo es la tarjeta.
        const card = el.tagName === 'A' ? el.closest('article, li, [class*="card"]') : null;
        const cr = card?.getBoundingClientRect();
        const stretched =
          !!cr && cr.height > own.height + tol && fractions.some((f) => {
            const hit = document.elementFromPoint(Math.min(cr.left + cr.width * f, innerWidth - 1), Math.min(cr.top + cr.height * f, innerHeight - 1));
            return !!hit && (hit === el || el.contains(hit));
          });
        const w = Math.max(own.width, l.width, stretched ? (cr?.width ?? 0) : 0);
        const h = Math.max(own.height, l.height, stretched ? (cr?.height ?? 0) : 0);
        if (w <= 1 || h <= 1) return; // visualmente oculto (sr-only)
        if (own.right <= 0 || own.left >= innerWidth) return; // fuera de la pantalla (cajón cerrado, enlace de salto)
        const p = el.parentElement;
        const inSentence = el.tagName === 'A' && cs.display === 'inline' && !!p && (p.textContent ?? '').trim().length > (el.textContent ?? '').trim().length + slack;
        if (!inSentence && (w + tol < min || h + tol < min)) out.push({ label: label(el), w: Math.round(w), h: Math.round(h) });
      };
      const visit = (root: ParentNode): void => {
        root.querySelectorAll(SEL).forEach(check);
        root.querySelectorAll('*').forEach((n) => n.shadowRoot && visit(n.shadowRoot));
      };
      visit((only && document.querySelector(only)) || document);
      return out;
    },
    { min: minimum, tol: TOLERANCE, short: SHORT, slack: SENTENCE_SLACK, nl: NEWLINE, fractions: SAMPLE_POINTS, scope },
  );
  return clip(found.map((t) => `objetivo ${t.w}x${t.h} (< ${t.w < WCAG_MIN_TARGET || t.h < WCAG_MIN_TARGET ? `${WCAG_MIN_TARGET} WCAG 2.5.8` : `${minimum} marca/táctil`}): ${t.label}`));
}

type Stop = { id: string; coveredBy: string; same: boolean; before: boolean; visibleRing: boolean; covered: boolean; positiveTabindex: boolean; onScreen: boolean };

/** Una parada de Tab: describe el elemento enfocado (o null si el foco salió del documento). */
async function nextStop(page: Page, keyLen: number): Promise<Stop | null> {
  await page.keyboard.press('Tab');
  return page.evaluate(
    ({ len, three, points }) => {
      const deep = (doc: Document | ShadowRoot): Element | null => {
        const a = doc.activeElement;
        return a?.shadowRoot ? (deep(a.shadowRoot) ?? a) : a;
      };
      const el = deep(document);
      if (!el || el === document.body || el === document.documentElement) return null;
      const host = (n: Element): Element => {
        const root = n.getRootNode();
        return root instanceof ShadowRoot ? host(root.host) : n;
      };
      const top = host(el);
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      // WCAG 2.4.11: solo falla si el elemento enfocado queda ENTERAMENTE oculto; se prueban el centro y cuatro puntos interiores.
      const probe = (n: Element | null, x: number, y: number): Element | null => {
        const inner = n?.shadowRoot?.elementFromPoint(x, y);
        return inner && inner !== n ? probe(inner, x, y) : n;
      };
      const hits = points.map(([fx, fy]) => {
        const x = Math.min(Math.max(r.left + r.width * fx, 0), innerWidth - 1);
        const y = Math.min(Math.max(r.top + r.height * fy, 0), innerHeight - 1);
        return probe(document.elementFromPoint(x, y), x, y);
      });
      const hidden = (hit: Element | null): boolean => !!hit && hit !== el && !el.contains(hit) && !hit.contains(el) && !(top !== el && (top === hit || top.contains(hit)));
      const covered = hits.every(hidden);
      const hit = hits[0];
      const ringed = (c: CSSStyleDeclaration, withShadow: boolean): boolean =>
        (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0) || (withShadow && c.boxShadow !== 'none' && c.boxShadow !== '');
      const ancestors = (n: Element): Element[] => (n.parentElement ? [n.parentElement, ...ancestors(n.parentElement)] : []);
      const one = (n: Element): string => `${n.tagName.toLowerCase()}.${String(n.getAttribute('class') ?? '').slice(0, len)}`;
      const describe = (n: Element | null): string => (n ? [n, ...ancestors(n).slice(0, three)].map(one).join(' < ') : '?');
      const key = `${top.tagName}#${top.id}.${top.className}|${el.tagName}|${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, len)}`;
      const w = window as unknown as { __t208prev?: Element; __t208last?: Element };
      const lastEl = w.__t208last;
      w.__t208last = el;
      const prevTop = w.__t208prev;
      w.__t208prev = top;
      return {
        id: key,
        same: lastEl === el,
        before: !!prevTop && prevTop !== top && !(prevTop.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING),
        visibleRing: ringed(cs, true) || ancestors(el).some((a) => ringed(getComputedStyle(a), false)),
        covered,
        coveredBy: covered ? describe(hit) : '',
        positiveTabindex: (el as HTMLElement).tabIndex > 0,
        onScreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
      };
    },
    { len: keyLen, three: THREE, points: FOCUS_POINTS },
  );
}

/** Recorre con Tab hasta que el foco sale del documento, se queda quieto más de `MAX_REPEAT` veces (trampa) o se agota el tope. */
async function walk(page: Page, stops: Stop[], repeat = 0): Promise<{ stops: Stop[]; trapped: string | null }> {
  if (stops.length >= MAX_STOPS) return { stops, trapped: null };
  const s = await nextStop(page, FOCUS_KEY);
  if (!s) return { stops, trapped: null };
  if (s.same) return repeat >= MAX_REPEAT ? { stops, trapped: s.id } : walk(page, stops, repeat + ONE);
  return walk(page, [...stops, s]);
}

/**
 * Recorrido con Tab desde el inicio de la página: el primer foco es «Saltar al contenido» (visible al enfocarse), Enter lo lleva a `main#contenido`,
 * el orden del foco sigue el del DOM (sin tabindex positivo), cada parada tiene indicador visible (WCAG 2.4.7), no queda tapada por otro elemento (2.4.11)
 * y no hay trampa de teclado.
 */
export async function keyboardProblems(page: Page): Promise<string[]> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo(0, 0);
    delete (window as unknown as { __t208prev?: Element }).__t208prev;
    delete (window as unknown as { __t208last?: Element }).__t208last;
  });
  const { stops, trapped } = await walk(page, []);
  const first = stops.at(0);
  const perStop = stops.flatMap((s) => [
    ...(s.before ? [`orden del foco distinto al del DOM en: ${s.id}`] : []),
    ...(s.visibleRing ? [] : [`sin indicador de foco visible: ${s.id}`]),
    ...(s.covered ? [`foco tapado por ${s.coveredBy} (WCAG 2.4.11): ${s.id}`] : []),
    ...(s.positiveTabindex ? [`tabindex positivo: ${s.id}`] : []),
  ]);
  const head = [
    ...(trapped ? [`posible trampa de teclado: el foco no avanza en «${trapped}»`] : []),
    ...(stops.length >= MAX_STOPS ? [`más de ${MAX_STOPS} paradas de teclado (¿trampa o página muy larga?)`] : []),
    ...(!first ? ['Tab no enfoca nada'] : []),
    ...(first && !first.id.includes('skip-link') ? [`el primer foco no es «Saltar al contenido»: ${first.id}`] : []),
    ...(first?.id.includes('skip-link') && !first.onScreen ? ['«Saltar al contenido» no se ve al recibir el foco'] : []),
  ];
  // Enter en el enlace de salto mueve el foco al contenido principal.
  const hasLink = await page.evaluate(() => {
    const link = document.querySelector<HTMLElement>('a.skip-link');
    link?.focus();
    return !!link;
  });
  await page.keyboard.press('Enter');
  const at = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || '');
  const skip = [
    ...(hasLink ? [] : ['no existe el enlace «Saltar al contenido»']),
    ...(hasLink && at !== 'contenido' ? [`Enter en «Saltar al contenido» deja el foco en «${at}» (se espera main#contenido)`] : []),
  ];
  return clip([...new Set([...head, ...perStop, ...skip])]);
}

/** Con `prefers-reduced-motion: reduce` ninguna animación o transición dura más de ~1 ms ni se repite sin fin (WCAG 2.3.3 / 2.2.2). */
export async function reducedMotionProblems(page: Page): Promise<string[]> {
  const bad = await page.evaluate(
    ({ maxMs, perSecond }) => {
      const where = (el: Element | null | undefined): string => `<${el?.tagName.toLowerCase() ?? '?'} class="${(el as HTMLElement | null)?.className ?? ''}">`;
      const running = document.getAnimations().flatMap((a) => {
        const t = a.effect?.getComputedTiming();
        const target = (a.effect as KeyframeEffect | null)?.target;
        const name = `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'anim'} en ${where(target)}`;
        if (!t) return [];
        if (t.iterations === Infinity) return [`bucle infinito: ${name}`];
        return Number(t.duration) > maxMs ? [`duración ${t.duration} ms: ${name}`] : [];
      });
      const secs = (v: string): number => Math.max(0, ...v.split(',').map((x) => parseFloat(x) || 0));
      const declared = [...document.querySelectorAll('*')].flatMap((el) => {
        const cs = getComputedStyle(el);
        return [
          ...(cs.animationName !== 'none' && secs(cs.animationDuration) > maxMs / perSecond ? [`animation ${cs.animationDuration} en ${where(el)}`] : []),
          ...(secs(cs.transitionDuration) > maxMs / perSecond ? [`transition ${cs.transitionDuration} en ${where(el)}`] : []),
        ];
      });
      return [...running, ...declared];
    },
    { maxMs: ONE, perSecond: MS_PER_S },
  );
  return clip([...new Set(bad)]).map((b) => `movimiento reducido: ${b}`);
}
