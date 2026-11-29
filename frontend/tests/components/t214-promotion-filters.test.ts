import { describe, expect, test } from 'vitest';
import PromotionFilters from '../../src/components/admin/PromotionFilters.astro';
import type { PromotionScope, PromotionStatus } from '../../src/lib/api/admin-promotions';
import { text, ui } from '../helpers/ui';

// T-214 · Container API de PromotionFilters (Props { values: { status?, scope? }, hrefForStatus, hrefForScope }, STATUS ui §12.7). Sin red.
const NONE = 0;
const ONE = 1;
const STATUS_LABELS = ['Todas', 'Activas', 'Programadas', 'Vencidas', 'Desactivadas'];
const SCOPE_LABELS = ['Todos', 'Productos', 'Categoría', 'Catálogo'];
const STATUS_OF: Record<string, PromotionStatus | null> = { Todas: null, Activas: 'active', Programadas: 'scheduled', Vencidas: 'expired', Desactivadas: 'inactive' };
const SCOPE_OF: Record<string, PromotionScope | null> = { Todos: null, Productos: 'products', Categoría: 'category', Catálogo: 'catalog' };

// Los href son una función de lo que la página decide: aquí se distinguen por prefijo para saber qué chip es de qué grupo.
const hrefForStatus = (s: PromotionStatus | null) => (s ? `/q/estado/${s}` : '/q/estado');
const hrefForScope = (s: PromotionScope | null) => (s ? `/q/alcance/${s}` : '/q/alcance');

type Values = { status?: PromotionStatus; scope?: PromotionScope };
const render = (values: Values = {}) => ui(PromotionFilters, { values, hrefForStatus, hrefForScope });
const chips = (b: ParentNode): HTMLAnchorElement[] => [...b.querySelectorAll('a[href]')] as HTMLAnchorElement[];
const chip = (b: ParentNode, label: string): HTMLAnchorElement | undefined => chips(b).find((a) => text(a) === label);

describe('PromotionFilters · chips de estado y de alcance', () => {
  test('cinco chips de estado y cuatro de alcance, con esas etiquetas y en ese orden', async () => {
    const b = await render();
    const labels = chips(b).map((a) => text(a));
    expect(labels.filter((l) => STATUS_LABELS.includes(l))).toEqual(STATUS_LABELS);
    expect(labels.filter((l) => SCOPE_LABELS.includes(l))).toEqual(SCOPE_LABELS);
  });

  test('cada chip de estado es un enlace (sin JavaScript) con el href que da hrefForStatus', async () => {
    const b = await render();
    STATUS_LABELS.forEach((l) => expect(chip(b, l)?.getAttribute('href'), l).toBe(hrefForStatus(STATUS_OF[l])));
  });

  test('cada chip de alcance es un enlace (sin JavaScript) con el href que da hrefForScope', async () => {
    const b = await render();
    SCOPE_LABELS.forEach((l) => expect(chip(b, l)?.getAttribute('href'), l).toBe(hrefForScope(SCOPE_OF[l])));
  });

  test('sin valores: «Todas» y «Todos» llevan aria-current y ningún otro chip', async () => {
    const b = await render();
    const current = chips(b).filter((a) => a.hasAttribute('aria-current')).map((a) => text(a));
    expect(current.sort()).toEqual(['Todas', 'Todos']);
  });

  test.each(['active', 'scheduled', 'expired', 'inactive'] as const)('status=%s: solo ese chip de estado está activo; «Todas» deja de estarlo', async (status) => {
    const b = await render({ status });
    const label = Object.keys(STATUS_OF).find((k) => STATUS_OF[k] === status)!;
    expect(chip(b, label)?.getAttribute('aria-current')).toBeTruthy();
    STATUS_LABELS.filter((l) => l !== label).forEach((l) => expect(chip(b, l)?.hasAttribute('aria-current'), l).toBe(false));
    expect(chip(b, 'Todos')?.hasAttribute('aria-current')).toBe(true); // el alcance no se tocó
  });

  test.each(['products', 'category', 'catalog'] as const)('scope=%s: solo ese chip de alcance está activo; «Todos» deja de estarlo', async (scope) => {
    const b = await render({ scope });
    const label = Object.keys(SCOPE_OF).find((k) => SCOPE_OF[k] === scope)!;
    expect(chip(b, label)?.getAttribute('aria-current')).toBeTruthy();
    SCOPE_LABELS.filter((l) => l !== label).forEach((l) => expect(chip(b, l)?.hasAttribute('aria-current'), l).toBe(false));
    expect(chip(b, 'Todas')?.hasAttribute('aria-current')).toBe(true);
  });

  test('estado y alcance a la vez: un chip activo por grupo', async () => {
    const b = await render({ status: 'expired', scope: 'catalog' });
    const current = chips(b).filter((a) => a.hasAttribute('aria-current')).map((a) => text(a));
    expect(current.sort()).toEqual(['Catálogo', 'Vencidas']);
  });

  test('los grupos son regiones de navegación con nombre accesible propio y distinto', async () => {
    const b = await render();
    const navs = [...b.querySelectorAll('nav')];
    expect(navs.length).toBeGreaterThanOrEqual(ONE);
    const names = navs.map((n) => n.getAttribute('aria-label') ?? '');
    names.forEach((n) => expect(n).not.toBe(''));
    expect(new Set(names).size).toBe(names.length);
  });

  test('solo lectura: ningún formulario POST ni botón de envío', async () => {
    const b = await render({ status: 'active' });
    expect(b.querySelector('form[method="post" i]')).toBeNull();
    expect(b.querySelectorAll('[type="submit"]')).toHaveLength(NONE);
  });

  test('un grupo no usa el href del otro (no se cruzan hrefForStatus y hrefForScope)', async () => {
    const b = await render();
    STATUS_LABELS.forEach((l) => expect(chip(b, l)?.getAttribute('href'), l).toContain('/q/estado'));
    SCOPE_LABELS.forEach((l) => expect(chip(b, l)?.getAttribute('href'), l).toContain('/q/alcance'));
  });
});
