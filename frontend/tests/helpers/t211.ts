// Ayudantes de T-211 (cliente de API y utilidades de inventario). Respuestas válidas según el OpenAPI de
// /api/v1/inventory/admin/* (copia en fixtures/openapi-inventory.json) y variantes hostiles.
import { ApiError } from '../../src/lib/api/http';

export const PRODUCT = '7a2d3b0f-6c8e-4d2f-8b21-1234567890bc';
export const ACTOR = '0c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d4e5';
export const ORDER = '6f1c2a9e-5b7d-4c1e-9a10-0123456789ab';
const ON_HAND = 5;
const RESERVED = 2;
const AVAILABLE = 3;
const MOVE_ID = 41;
const DELTA_IN = 4;
const DELTA_OUT = -2;

export const stockItem = (over: Record<string, unknown> = {}) => ({
  product_id: PRODUCT,
  sku: 'VAL-AUR-001',
  name: 'Valmont Aurora',
  product_status: 'published',
  on_hand: ON_HAND,
  reserved: RESERVED,
  available: AVAILABLE,
  status: 'in_stock',
  ...over,
});

export const movement = (over: Record<string, unknown> = {}) => ({
  id: MOVE_ID,
  product_id: PRODUCT,
  kind: 'entrada',
  quantity_delta: DELTA_IN,
  on_hand_after: ON_HAND,
  note: 'Lote de octubre',
  actor_id: ACTOR,
  order_id: null,
  created_at: '2026-11-28T15:04:05Z',
  ...over,
});

export const stockDetail = (over: Record<string, unknown> = {}) => ({
  ...stockItem(),
  movements: [
    movement(),
    movement({ id: MOVE_ID - 1, kind: 'venta', quantity_delta: DELTA_OUT, on_hand_after: 1, note: null, actor_id: null, order_id: ORDER }),
  ],
  ...over,
});

/** Un ApiError como lo produciría el transporte: status, code, mensaje y details. */
export const apiError = (status: number, code: string, details: unknown = null, message = 'Mensaje del servidor.') =>
  new ApiError(status, code, message, details);

/** Detalle de un 422 de FastAPI: `loc` termina en el campo. `msg` va en inglés a propósito: nunca debe mostrarse. */
export const detail = (field: string, type = 'value_error', msg = 'Input should be greater than 0') => ({ loc: ['body', field], type, msg });

export const U_MINUS = '−';
export const EM_DASH = '—';
export const MAX_INT = 2147483647;
