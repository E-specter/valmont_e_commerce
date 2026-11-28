// Formulario de /checkout (RT-C3, RT-C11). Puro: valida solo el formato; las reglas de negocio son del backend.
// `values` nunca contiene `card_last4` ni ningún dato de tarjeta.
import { MSG_FIELD_REQUIRED } from '../admin/messages';
import type { DeliveryInput } from '../api/orders';
import { isId } from './cart-form';
import { pickFields } from './form';
import { DELIVERY_FIELD_MESSAGE, MSG_CARD_REQUIRED, MSG_FORM_INVALID } from './messages';

export const CHECKOUT_KEYS = [
  '_action',
  'delivery_method',
  'recipient_name',
  'phone',
  'department',
  'province',
  'district',
  'address_line',
  'reference',
  'order_key',
  'pay_key',
  'card_last4',
] as const;

const MAX_LEN: Record<string, number> = {
  recipient_name: 80,
  phone: 16,
  department: 40,
  province: 40,
  district: 40,
  address_line: 150,
  reference: 150,
};
const PICKUP_FIELDS = ['recipient_name', 'phone'] as const;
const SHIPPING_FIELDS = [...PICKUP_FIELDS, 'department', 'province', 'district', 'address_line'] as const;
// Últimos 4 dígitos: '4242' sí; '42424242' y 'abcd' no.
// Probar: https://regex101.com/?regex=%5E%5B0-9%5D%7B4%7D%24
const LAST4 = /^[0-9]{4}$/;

export type CheckoutParse =
  | { ok: true; delivery: DeliveryInput; last4: string; orderKey: string; payKey: string }
  | { ok: false; values: Record<string, string>; errors: Record<string, string>; extra: string[] };

export function parseCheckout(data: FormData): CheckoutParse {
  const picked = pickFields(data, CHECKOUT_KEYS);
  const { values: raw } = picked;
  const extra = raw._action === 'confirm' ? picked.extra : [...new Set([...picked.extra, '_action'])];
  const method = raw.delivery_method;
  const errors: Record<string, string> = {};
  if (method !== 'shipping' && method !== 'pickup') errors.delivery_method = MSG_FORM_INVALID;
  const pickup = method === 'pickup';
  const fields: readonly string[] = pickup ? PICKUP_FIELDS : SHIPPING_FIELDS;
  const kept = [...fields, ...(pickup ? [] : ['reference'])];
  kept.forEach((f) => {
    if (raw[f] === '' && f !== 'reference') errors[f] = MSG_FIELD_REQUIRED;
    else if (raw[f].length > MAX_LEN[f]) errors[f] = DELIVERY_FIELD_MESSAGE[f] ?? MSG_FORM_INVALID;
  });
  const last4 = LAST4.test(raw.card_last4) ? raw.card_last4 : '';
  if (last4 === '') errors.card_last4 = MSG_CARD_REQUIRED;
  const orderKey = isId(raw.order_key) ? raw.order_key : crypto.randomUUID();
  const payKey = isId(raw.pay_key) ? raw.pay_key : crypto.randomUUID();
  if (Object.keys(errors).length > 0 || extra.length > 0) {
    const values = Object.fromEntries(
      [...kept, 'delivery_method'].filter((k) => k !== 'delivery_method' || !errors.delivery_method).map((k) => [k, raw[k]]),
    );
    return { ok: false, values: { ...values, order_key: orderKey, pay_key: payKey }, errors, extra };
  }
  const base = { recipient_name: raw.recipient_name, phone: raw.phone };
  const delivery: DeliveryInput = pickup
    ? { delivery_method: 'pickup', ...base }
    : {
        delivery_method: 'shipping',
        ...base,
        department: raw.department,
        province: raw.province,
        district: raw.district,
        address_line: raw.address_line,
        reference: raw.reference === '' ? null : raw.reference,
      };
  return { ok: true, delivery, last4, orderKey, payKey };
}
