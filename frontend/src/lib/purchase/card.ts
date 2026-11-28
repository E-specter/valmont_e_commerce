// Validación de la tarjeta en el navegador (RT-C11). Puro: sin DOM, sin red, sin registro.
// Nada de lo que entra aquí sale de la función salvo los 4 últimos dígitos.
import { MSG_CARD_CVC, MSG_CARD_EXPIRY, MSG_CARD_NUMBER } from './messages';

const MIN_PAN = 13;
const MAX_PAN = 19;
const GROUP = 4;
const BASE = 10;
const MONTHS = 12;
const CENTURY = 2000;
const LUHN_FOLD = 9;
const SHORT_YEAR = 2;

// Todo lo que no es dígito: de '4242 4242-x' deja '42424242'.
// Probar: https://regex101.com/?regex=%5CD&flags=g
const NON_DIGIT = /\D/g;
// Solo dígitos: '4242' sí; '42a2' y '' no.
// Probar: https://regex101.com/?regex=%5E%5Cd%2B%24
const ONLY_DIGITS = /^\d+$/;
// MM/AA o MM/AAAA: '08/27' y '8 / 2027' sí; '0827', '08-27' y '08/2' no.
// Probar: https://regex101.com/?regex=%5E(%5Cd%7B1%2C2%7D)%5Cs*%2F%5Cs*(%5Cd%7B2%7D%7C%5Cd%7B4%7D)%24
const EXPIRY = /^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/;
// 3 o 4 dígitos: '737' y '1234' sí; '73' y '12345' no.
// Probar: https://regex101.com/?regex=%5E%5Cd%7B3%2C4%7D%24
const CVC = /^\d{3,4}$/;
// Un grupo de 4 dígitos seguido de otro dígito: separa '42424242' en '4242 4242'.
// Probar: https://regex101.com/?regex=(%5Cd%7B4%7D)(%3F%3D%5Cd)&flags=g
const PAN_GROUP = /(\d{4})(?=\d)/g;

export type CardField = 'number' | 'expiry' | 'cvc';
export type CardCheck = { ok: true; last4: string } | { ok: false; field: CardField; message: string };

export function digitsOf(raw: string): string {
  return String(raw).replace(NON_DIGIT, '');
}

export function luhnValid(pan: string): boolean {
  if (!ONLY_DIGITS.test(pan)) return false;
  const sum = [...pan].reverse().reduce((acc, ch, i) => {
    const d = Number(ch) * (i % SHORT_YEAR === 1 ? SHORT_YEAR : 1);
    return acc + (d > LUHN_FOLD ? d - LUHN_FOLD : d);
  }, 0);
  return sum % BASE === 0;
}

/** Los 4 últimos dígitos si el número tiene 13–19 dígitos y pasa Luhn; si no, null. */
export function cardLast4(pan: string): string | null {
  const d = digitsOf(pan);
  return d.length >= MIN_PAN && d.length <= MAX_PAN && luhnValid(d) ? d.slice(-GROUP) : null;
}

/** Vigente hasta el fin del mes indicado. */
export function parseExpiry(raw: string, now: Date = new Date()): { ok: true } | { ok: false; reason: 'format' | 'past' } {
  const m = EXPIRY.exec(String(raw).trim());
  if (!m) return { ok: false, reason: 'format' };
  const month = Number(m[1]);
  if (month < 1 || month > MONTHS) return { ok: false, reason: 'format' };
  const year = m[2].length === SHORT_YEAR ? CENTURY + Number(m[2]) : Number(m[2]);
  const current = now.getFullYear() * MONTHS + now.getMonth();
  return year * MONTHS + (month - 1) >= current ? { ok: true } : { ok: false, reason: 'past' };
}

export function cvcValid(raw: string): boolean {
  return CVC.test(String(raw).trim());
}

/** «4242424242424242» → «4242 4242 4242 4242» (máximo 19 dígitos). */
export function formatPan(raw: string): string {
  return digitsOf(raw).slice(0, MAX_PAN).replace(PAN_GROUP, '$1 ');
}

export function validateCard(input: { number: string; expiry: string; cvc: string }, now: Date = new Date()): CardCheck {
  const last4 = cardLast4(input.number);
  if (last4 === null) return { ok: false, field: 'number', message: MSG_CARD_NUMBER };
  if (!parseExpiry(input.expiry, now).ok) return { ok: false, field: 'expiry', message: MSG_CARD_EXPIRY };
  if (!cvcValid(input.cvc)) return { ok: false, field: 'cvc', message: MSG_CARD_CVC };
  return { ok: true, last4 };
}
