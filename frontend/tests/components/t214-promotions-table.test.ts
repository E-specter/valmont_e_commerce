import { describe, expect, test } from 'vitest';
import PromotionsTable from '../../src/components/admin/PromotionsTable.astro';
import { discountLabel, promotionPill, scopeLabel } from '../../src/lib/admin/promotions';
import type { PromotionStatus, PromotionSummary } from '../../src/lib/api/admin-promotions';
import { formatMoney } from '../../src/lib/format';
import { text, ui } from '../helpers/ui';
import { ENDS_LIMA, HOSTILE, NIGHT_LIMA, NIGHT_UTC, STARTS_LIMA, fixedPromo, manyPromos, promoSummary } from '../helpers/t214';

// T-214 · Container API de PromotionsTable (Props { items: readonly PromotionSummary[] }, STATUS ui §12.7). Sin red.
const NONE = 0;
const ONE = 1;
const THREE = 3;
const FOUR = 4;
const PERCENT = 15;
const TWO_HUNDRED_SOLES = 20_000;
const WITH_CENTS = 125_050;
const THREE_PRODUCTS = 3;
const MIN_COLUMNS = 5;
const ID = '0a0a0a0a-1111-4222-8333-444455556666';
const ID_B = '1b1b1b1b-1111-4222-8333-444455556666';
const ID_C = '2c2c2c2c-1111-4222-8333-444455556666';
const FOCUSABLE = 'a, button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
// Espacio de no separación (U+00A0) del importe → espacio normal. Acepta "S/ 200", rechaza "S/ 200" (no cambia nada).
// https://regex101.com/?regex=%5Cs&testString=S%2F%C2%A0200
const flat = (s: string): string => s.replace(/\s/g, ' ');

const render = (items: readonly unknown[] = [promoSummary()]) => ui(PromotionsTable, { items: items as readonly PromotionSummary[] });
const rows = (b: ParentNode): Element[] => [...b.querySelectorAll('tbody tr')];
const rowText = (row: Element): string => flat(text(row));
const money = (amount: number): string => flat(formatMoney({ amount, currency: 'PEN' }));

describe('PromotionsTable · estructura y accesibilidad', () => {
  test('una tabla con caption, encabezados th scope=col no vacíos y una fila por promoción', async () => {
    const b = await render(manyPromos(THREE));
    expect(b.querySelectorAll('table')).toHaveLength(ONE);
    expect(text(b.querySelector('caption'))).not.toBe('');
    const heads = [...b.querySelectorAll('thead th')];
    expect(heads.length).toBeGreaterThanOrEqual(MIN_COLUMNS);
    heads.forEach((th) => {
      expect(th.getAttribute('scope')).toBe('col');
      expect(text(th)).not.toBe('');
    });
    expect(rows(b)).toHaveLength(THREE);
  });

  test('las columnas del paquete existen: promoción (nombre), descuento, alcance, vigencia y estado', async () => {
    const b = await render();
    const heads = [...b.querySelectorAll('thead th')].map((th) => text(th).toLowerCase()).join('|');
    ['promoci', 'descuento', 'alcance', 'vigencia', 'estado'].forEach((h) => expect(heads, h).toContain(h));
  });

  test('el nombre es un enlace a /admin/promociones/{id} y es el ÚNICO foco de la fila', async () => {
    const row = rows(await render([promoSummary({ id: ID, name: 'Temporada de otoño' })]))[NONE];
    const focusable = [...row.querySelectorAll(FOCUSABLE)];
    expect(focusable).toHaveLength(ONE);
    expect(focusable[NONE].getAttribute('href')).toBe(`/admin/promociones/${ID}`);
    expect(text(focusable[NONE])).toBe('Temporada de otoño');
  });

  test('conserva el orden recibido (starts_at descendente lo decide el servidor, no el cliente)', async () => {
    const items = [promoSummary({ id: ID, name: 'Zeta' }), promoSummary({ id: ID_B, name: 'Alfa' }), promoSummary({ id: ID_C, name: 'Mu' })];
    const names = rows(await render(items)).map((r) => text(r.querySelector('a')));
    expect(names).toEqual(['Zeta', 'Alfa', 'Mu']);
  });

  test('sin elementos: no revienta y no pinta filas', async () => {
    expect(rows(await render([]))).toHaveLength(NONE);
  });
});

describe('PromotionsTable · estado: sale del servidor, con el mapa de tonos de D-IP5', () => {
  const TONES: Record<PromotionStatus, [string, string]> = {
    active: ['Activa', 'paid'],
    scheduled: ['Programada', 'pending'],
    expired: ['Vencida', 'neutral'],
    inactive: ['Desactivada', 'cancelled'],
  };

  test.each(Object.entries(TONES))('status=%s → «%s», tono %s (texto y tono por promotionPill)', async (status, [label, tone]) => {
    const row = rows(await render([promoSummary({ status })]))[NONE];
    const pill = row.querySelector('.pill');
    expect(text(pill)).toBe(label);
    expect(pill?.getAttribute('data-tone')).toBe(tone);
    expect(promotionPill(status as PromotionStatus)).toEqual({ label, tone });
  });

  test('una promoción inactive con fechas vigentes muestra «Desactivada» (no se compara con fechas en el cliente)', async () => {
    const row = rows(await render([promoSummary({ status: 'inactive', is_active: false, starts_at: '2020-01-01T05:00:00Z', ends_at: '2099-01-01T05:00:00Z' })]))[NONE];
    expect(text(row.querySelector('.pill'))).toBe('Desactivada');
  });

  test('con fechas pasadas pero status active sigue «Activa»; con fechas futuras y status expired, «Vencida»', async () => {
    const past = rows(await render([promoSummary({ status: 'active', starts_at: '2001-01-01T05:00:00Z', ends_at: '2001-02-01T05:00:00Z' })]))[NONE];
    const future = rows(await render([promoSummary({ status: 'expired', starts_at: '2098-01-01T05:00:00Z', ends_at: '2099-02-01T05:00:00Z' })]))[NONE];
    expect(text(past.querySelector('.pill'))).toBe('Activa');
    expect(text(future.querySelector('.pill'))).toBe('Vencida');
  });

  test('el estado no depende solo del color: toda fila lleva el texto', async () => {
    const b = await render(manyPromos(FOUR));
    rows(b).forEach((r) => expect(text(r.querySelector('.pill'))).not.toBe(''));
  });
});

describe('PromotionsTable · descuento y alcance', () => {
  test('porcentaje: «15 %»', async () => {
    const row = rows(await render([promoSummary({ percent_off: PERCENT, amount_off: null, kind: 'percent' })]))[NONE];
    expect(rowText(row)).toContain('15 %');
    expect(discountLabel(promoSummary() as PromotionSummary)).toBe('15 %');
  });

  test('monto fijo: el importe por formatMoney (S/ 200), sin «%»', async () => {
    const row = rows(await render([fixedPromo({ amount_off: { amount: TWO_HUNDRED_SOLES, currency: 'PEN' } })]))[NONE];
    expect(rowText(row)).toContain(money(TWO_HUNDRED_SOLES));
    expect(rowText(row)).not.toContain('%');
  });

  test('monto fijo con céntimos: se conservan (S/ 1,250.50)', async () => {
    const row = rows(await render([fixedPromo({ amount_off: { amount: WITH_CENTS, currency: 'PEN' } })]))[NONE];
    expect(rowText(row)).toContain(money(WITH_CENTS));
  });

  test('alcance «productos»: «3 productos» y «1 producto» (singular)', async () => {
    const three = rows(await render([promoSummary({ scope: 'products', product_count: THREE_PRODUCTS })]))[NONE];
    const one = rows(await render([promoSummary({ scope: 'products', product_count: 1 })]))[NONE];
    expect(rowText(three)).toContain('3 productos');
    expect(rowText(one)).toContain('1 producto');
    expect(rowText(one)).not.toContain('1 productos');
  });

  test('alcance «categoría»: «Categoría: Clásicos»', async () => {
    const row = rows(await render([fixedPromo()]))[NONE];
    expect(rowText(row)).toContain('Categoría: Clásicos');
    expect(scopeLabel(fixedPromo() as PromotionSummary)).toBe('Categoría: Clásicos');
  });

  test('alcance «Todo el catálogo» (D-IP4): sin categoría ni recuento de productos', async () => {
    const row = rows(await render([promoSummary({ scope: 'catalog', category: null, product_count: 0 })]))[NONE];
    expect(rowText(row)).toContain('Todo el catálogo');
    expect(rowText(row)).not.toContain('Categoría:');
    expect(rowText(row)).not.toContain('0 productos');
  });
});

describe('PromotionsTable · vigencia en hora de Lima, en dos líneas', () => {
  test('«Desde …» y «Hasta …» con dd/mm/aaaa hh:mm en hora de Lima (UTC-5), en elementos separados', async () => {
    const row = rows(await render([promoSummary()]))[NONE];
    const t = rowText(row);
    expect(t).toContain(`Desde ${STARTS_LIMA}`);
    expect(t).toContain(`Hasta ${ENDS_LIMA}`);
    const cell = [...row.querySelectorAll('td')].find((c) => flat(text(c)).includes('Desde'))!;
    const lines = [...cell.children].map((c) => flat(text(c)));
    expect(lines.some((l) => l.includes('Desde') && !l.includes('Hasta'))).toBe(true);
    expect(lines.some((l) => l.includes('Hasta') && !l.includes('Desde'))).toBe(true);
  });

  test('03:30 UTC es todavía el día anterior en Lima (22:30); no se muestra en UTC', async () => {
    const row = rows(await render([promoSummary({ starts_at: NIGHT_UTC })]))[NONE];
    expect(rowText(row)).toContain(`Desde ${NIGHT_LIMA}`);
    expect(rowText(row)).not.toContain('10/03/2026');
    expect(rowText(row)).not.toContain('03:30');
  });
});

describe('PromotionsTable · seguridad', () => {
  test('un nombre hostil se pinta como texto: sin scripts ni elementos inyectados', async () => {
    const b = await render([promoSummary({ name: HOSTILE })]);
    expect(b.querySelector('img[src="x"], [onerror]')).toBeNull();
    expect([...b.querySelectorAll('script')].some((s) => (s.textContent ?? '').includes('__pwn'))).toBe(false);
    expect(text(rows(b)[NONE].querySelector('a'))).toBe(HOSTILE);
  });

  test('un id con caracteres reservados se codifica en el enlace', async () => {
    const b = await render([promoSummary({ id: 'a/b?c#d' })]);
    expect(rows(b)[NONE].querySelector('a')?.getAttribute('href')).toBe('/admin/promociones/a%2Fb%3Fc%23d');
  });

  test('las fechas de creación y edición no se pintan', async () => {
    const row = rows(await render([promoSummary({ created_at: '2001-02-03T04:05:06Z', updated_at: '2002-03-04T05:06:07Z' })]))[NONE];
    expect(rowText(row)).not.toContain('2001');
    expect(rowText(row)).not.toContain('2002');
  });
});
