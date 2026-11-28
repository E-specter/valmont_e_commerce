// 422 de la entrega por campo (RT-C6): se traduce por `loc` y `type`; el `msg` del servidor nunca se muestra.
import type { ApiError } from '../api/http';
import { MSG_FIELD_REQUIRED } from '../admin/messages';
import { DELIVERY_FIELD_MESSAGE } from './messages';

type Detail = { loc?: unknown; type?: unknown };

const REQUIRED_TYPES = ['missing', 'string_too_short'];

/** El último elemento de `loc` es el campo; el primero gana; los campos ajenos se ignoran. */
export function deliveryFieldErrors(e: ApiError): Record<string, string> {
  const details = Array.isArray(e.details) ? (e.details as Detail[]) : [];
  return details.reduce<Record<string, string>>((acc, d) => {
    const loc = Array.isArray(d?.loc) ? d.loc : [];
    const field = String(loc[loc.length - 1]);
    if (!Object.hasOwn(DELIVERY_FIELD_MESSAGE, field) || field in acc) return acc;
    return { ...acc, [field]: REQUIRED_TYPES.includes(String(d.type)) ? MSG_FIELD_REQUIRED : DELIVERY_FIELD_MESSAGE[field] };
  }, {});
}
