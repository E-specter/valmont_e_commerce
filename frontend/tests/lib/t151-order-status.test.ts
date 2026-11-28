import { describe, expect, test } from 'vitest';
import { ORDER_STATUSES as ADMIN_STATUSES, ORDER_STATUS_LABEL as ADMIN_LABELS } from '../../src/lib/admin/status';
import type { OrderStatus } from '../../src/lib/api/admin-orders';
import {
  ORDER_GROUPS, ORDER_STATUSES, ORDER_STATUS_LABEL, PROGRESS_STEPS, customerBadge, parseGroup, statusesOf, type BadgeTone, type OrderGroup,
} from '../../src/lib/purchase/order-status';
import { read } from '../helpers/css';

// T-151 · lib/purchase/order-status.ts (STATUS ui 11.5.2, CP-7, D-041 P-6): grupos del filtro, insignia del cliente y progreso.
const ALL_STATUSES: OrderStatus[] = ['pendiente_pago', 'pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'];
const GROUP_KEYS: OrderGroup[] = ['todos', 'por-pagar', 'en-proceso', 'enviado', 'entregado', 'cancelado'];
const EXPECTED_GROUPS: Record<Exclude<OrderGroup, 'todos'>, { label: string; statuses: OrderStatus[] }> = {
  'por-pagar': { label: 'Por pagar', statuses: ['pendiente_pago'] },
  'en-proceso': { label: 'En proceso', statuses: ['pagado', 'en_preparacion'] },
  enviado: { label: 'Enviado', statuses: ['enviado', 'listo_para_recojo'] },
  entregado: { label: 'Entregado', statuses: ['entregado'] },
  cancelado: { label: 'Cancelado', statuses: ['cancelado', 'expirado'] },
};
const BADGE_TONES: BadgeTone[] = ['yellow', 'forest', 'outline', 'plum', 'mint', 'red'];
const EXPECTED_BADGE: Record<OrderStatus, BadgeTone> = {
  pendiente_pago: 'yellow',
  pagado: 'mint',
  en_preparacion: 'outline',
  enviado: 'yellow',
  listo_para_recojo: 'yellow',
  entregado: 'forest',
  cancelado: 'plum',
  expirado: 'outline',
};

describe('reutilización de lib/admin/status (no se duplica)', () => {
  test('ORDER_STATUSES y ORDER_STATUS_LABEL son los mismos objetos', () => {
    expect(ORDER_STATUSES).toBe(ADMIN_STATUSES);
    expect(ORDER_STATUS_LABEL).toBe(ADMIN_LABELS);
  });

  test('los 8 estados del backend', () => {
    expect([...ORDER_STATUSES]).toEqual(ALL_STATUSES);
  });
});

describe('ORDER_GROUPS', () => {
  test('las seis claves, en el orden del filtro', () => {
    expect(ORDER_GROUPS.map((g) => g.key)).toEqual(GROUP_KEYS);
  });

  test('«todos» no filtra: lista de estados vacía y con rótulo', () => {
    const todos = ORDER_GROUPS.find((g) => g.key === 'todos');
    expect(todos?.statuses).toEqual([]);
    expect((todos?.label ?? '').trim()).not.toBe('');
  });

  test.each(Object.entries(EXPECTED_GROUPS))('%s → rótulo y estados exactos', (key, expected) => {
    const group = ORDER_GROUPS.find((g) => g.key === key);
    expect(group?.label).toBe(expected.label);
    expect([...(group?.statuses ?? [])]).toEqual(expected.statuses);
  });

  test('cada estado del backend está en exactamente un grupo (sin huecos ni repetidos)', () => {
    const all = ORDER_GROUPS.filter((g) => g.key !== 'todos').flatMap((g) => [...g.statuses]);
    expect([...all].sort()).toEqual([...ALL_STATUSES].sort());
  });

  test('los rótulos son únicos', () => {
    const labels = ORDER_GROUPS.map((g) => g.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('parseGroup (lista blanca)', () => {
  test.each(GROUP_KEYS)('%s → él mismo', (key) => {
    expect(parseGroup(key)).toBe(key);
  });

  test.each([['x'], [''], ['EN-PROCESO'], ['En-Proceso'], [' en-proceso'], ['en-proceso '], ['en_proceso'], ['pagado'], ['__proto__'], ['constructor'], ['toString'], ['hasOwnProperty'], ['<script>'], ['en-proceso\n']])(
    '%j → todos',
    (raw) => {
      expect(parseGroup(raw)).toBe('todos');
    },
  );

  test.each([[null], [undefined]])('%j → todos', (raw) => {
    expect(parseGroup(raw)).toBe('todos');
  });
});

describe('statusesOf', () => {
  test("'en-proceso' → ['pagado','en_preparacion']", () => {
    expect(statusesOf('en-proceso')).toEqual(['pagado', 'en_preparacion']);
  });

  test("'todos' → undefined (sin filtro)", () => {
    expect(statusesOf('todos')).toBeUndefined();
  });

  test.each(Object.entries(EXPECTED_GROUPS))('%s → sus estados', (key, expected) => {
    expect(statusesOf(key as OrderGroup)).toEqual(expected.statuses);
  });

  test('devuelve una copia: modificarla no altera ORDER_GROUPS', () => {
    const first = statusesOf('en-proceso');
    first?.push('entregado');
    expect(statusesOf('en-proceso')).toEqual(['pagado', 'en_preparacion']);
    expect([...(ORDER_GROUPS.find((g) => g.key === 'en-proceso')?.statuses ?? [])]).toEqual(['pagado', 'en_preparacion']);
  });

  test('encadenado con parseGroup: un valor hostil de la URL no filtra nada', () => {
    expect(statusesOf(parseGroup("pagado' OR 1=1"))).toBeUndefined();
    expect(statusesOf(parseGroup('__proto__'))).toBeUndefined();
  });
});

describe('customerBadge', () => {
  test.each(ALL_STATUSES)('%s → rótulo de ORDER_STATUS_LABEL y el tono del paquete', (status) => {
    expect(customerBadge(status)).toEqual({ label: ORDER_STATUS_LABEL[status], tone: EXPECTED_BADGE[status] });
  });

  test('todos los tonos existen en Badge.tone (no hay tonos inventados)', () => {
    const badge = read('src/components/ui/Badge.astro');
    BADGE_TONES.forEach((tone) => expect(badge).toContain(`'${tone}'`));
    ALL_STATUSES.forEach((s) => expect(BADGE_TONES).toContain(customerBadge(s).tone));
  });

  test('el rótulo de un estado de pago pendiente es el de la tabla ("Pendiente de pago")', () => {
    expect(customerBadge('pendiente_pago').label).toBe('Pendiente de pago');
  });
});

describe('PROGRESS_STEPS (D-040.4)', () => {
  test('envío a domicilio', () => {
    expect([...PROGRESS_STEPS.shipping]).toEqual(['pagado', 'en_preparacion', 'enviado', 'entregado']);
  });

  test('recojo en tienda', () => {
    expect([...PROGRESS_STEPS.pickup]).toEqual(['pagado', 'en_preparacion', 'listo_para_recojo', 'entregado']);
  });

  test('solo tienen las dos modalidades y todos sus pasos son estados válidos', () => {
    expect(Object.keys(PROGRESS_STEPS).sort()).toEqual(['pickup', 'shipping']);
    Object.values(PROGRESS_STEPS).flat().forEach((s) => expect(ALL_STATUSES).toContain(s));
  });
});
