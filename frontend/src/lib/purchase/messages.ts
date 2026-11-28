// Textos de la compra (STATUS ui §11.5.2). Constantes `MSG_*` sin palabras vetadas por el hook (RT-C7).
export const CHECKOUT_STEPS: readonly string[] = ['Carrito', 'Entrega y pago', 'Confirmación'];

export const MSG_UNAVAILABLE = 'No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.';
export const MSG_FORM_INVALID = 'Revisa los campos marcados.';
export const MSG_ACTION_INVALID = 'No pudimos completar la acción. Vuelve a intentarlo.';
export const MSG_CART_FAILED = 'No pudimos actualizar tu carrito. Inténtalo de nuevo.';
export const MSG_REQUEST_REUSED = 'La solicitud ya se usó con otros datos. Recarga la página e inténtalo de nuevo.';
export const MSG_CARD_REQUIRED = 'Escribe los datos de la tarjeta y activa JavaScript para pagar.';
export const MSG_CARD_NUMBER = 'Revisa el número de tarjeta e inténtalo nuevamente.';
export const MSG_CARD_EXPIRY = 'Revisa la fecha de vencimiento (MM/AA).';
export const MSG_CARD_CVC = 'Revisa el código de seguridad.';
export const MSG_DEMO_PAYMENT =
  'Pago de demostración: no se realiza ningún cobro. El resultado depende de los 4 últimos dígitos de la tarjeta.';

export const DEMO_CARDS: readonly { last4: string; result: string }[] = [
  { last4: '4242', result: 'Aprobada' },
  { last4: '0002', result: 'Rechazada' },
  { last4: '9995', result: 'Sin fondos' },
  { last4: '0069', result: 'Vencida' },
  { last4: '0119', result: 'Pasarela no disponible' },
];

export const DELIVERY_FIELD_MESSAGE: Record<string, string> = {
  recipient_name: 'Escribe el nombre de quien recibe (hasta 80 caracteres).',
  phone: 'Escribe un teléfono válido, de 6 a 15 dígitos, con + opcional.',
  department: 'Indica el departamento.',
  province: 'Indica la provincia.',
  district: 'Indica el distrito.',
  address_line: 'Escribe la dirección (hasta 150 caracteres).',
  reference: 'La referencia admite hasta 150 caracteres.',
};

// Entero >= 0; si no, el mensaje con cifra no se pinta (nunca «undefined» ni «NaN»).
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

const CART_NEEDS: Record<string, 'max_quantity' | 'max_lines'> = {
  quantity_limit: 'max_quantity',
  insufficient_stock: 'max_quantity',
  cart_full: 'max_lines',
};

const CART_CONFLICT: Record<string, (c: { max_quantity?: number; max_lines?: number }) => string> = {
  quantity_limit: (c) => `Puedes llevar como máximo ${c.max_quantity} unidades de cada reloj.`,
  out_of_stock: () => 'Este reloj está agotado por ahora.',
  insufficient_stock: (c) => `Solo quedan ${c.max_quantity} unidades disponibles.`,
  cart_full: (c) => `Tu carrito admite hasta ${c.max_lines} relojes distintos. Quita alguno para añadir otro.`,
};

export function cartConflictMessage(c: { code: string; max_quantity?: number; max_lines?: number }): string {
  if (!Object.hasOwn(CART_CONFLICT, c.code)) return MSG_CART_FAILED;
  const need = CART_NEEDS[c.code];
  return need && !isCount(c[need]) ? MSG_CART_FAILED : CART_CONFLICT[c.code](c);
}

const CHECKOUT_CONFLICT: Record<string, (c: { max?: number }) => string> = {
  empty_selection: () => 'Selecciona al menos un reloj en tu carrito.',
  checkout_blocked: () => 'Algunos relojes de tu carrito ya no se pueden comprar. Revísalos antes de continuar.',
  insufficient_stock: () => 'Otro cliente reservó antes algunas unidades. Revisa tu carrito.',
  too_many_pending_orders: (c) => `Tienes ${c.max} pedidos pendientes de pago. Págalos o cancélalos para crear otro.`,
  pickup_unavailable: () => 'El recojo en tienda no está disponible por ahora. Elige envío a domicilio.',
  idempotency_conflict: () => 'Estamos procesando tu pedido. Espera unos segundos y pulsa «Confirmar pedido» de nuevo.',
  birth_date_required: () => 'Necesitamos tu fecha de nacimiento para completar la compra. Agrégala en Mi cuenta.',
  underage: () => 'Debes tener 18 años cumplidos para comprar.',
};

export function checkoutConflictMessage(c: { code: string; max?: number }): string {
  if (c.code === 'too_many_pending_orders' && !isCount(c.max)) return MSG_ACTION_INVALID;
  return Object.hasOwn(CHECKOUT_CONFLICT, c.code) ? CHECKOUT_CONFLICT[c.code](c) : MSG_ACTION_INVALID;
}

// Detallado (D-043 P-3). Con un proveedor real se sustituye por un texto genérico solo aquí.
const PAYMENT_FAILURE: Record<string, string> = {
  card_declined: 'Tu tarjeta fue rechazada. Revisa los datos o prueba con otra tarjeta.',
  insufficient_funds: 'La tarjeta no tiene fondos suficientes. Prueba con otra tarjeta.',
  expired_card: 'La tarjeta está vencida. Prueba con otra tarjeta.',
  order_expired: 'El tiempo para pagar este pedido terminó. Vuelve a elegir tus relojes.',
  gateway_unavailable: 'El servicio de pagos no responde. Inténtalo de nuevo en unos minutos.',
};

export function paymentFailureMessage(code: string | null | undefined): string {
  return code && Object.hasOwn(PAYMENT_FAILURE, code) ? PAYMENT_FAILURE[code] : 'No pudimos procesar el pago. Inténtalo de nuevo.';
}

const PAYMENT_CONFLICT: Record<string, (c: { max?: number }) => string> = {
  order_not_payable: () => 'Este pedido ya no se puede pagar.',
  order_already_paid: () => 'Este pedido ya está pagado.',
  too_many_attempts: (c) => `Alcanzaste el máximo de ${c.max} intentos rechazados para este pedido.`,
};

export function paymentConflictMessage(c: { code: string; max?: number }): string {
  if (c.code === 'too_many_attempts' && !isCount(c.max)) return MSG_ACTION_INVALID;
  return Object.hasOwn(PAYMENT_CONFLICT, c.code) ? PAYMENT_CONFLICT[c.code](c) : MSG_ACTION_INVALID;
}
