// Datos de tarjeta (RT-C11): valida en el navegador, escribe solo los 4 últimos dígitos en `card_last4` y vacía los
// campos antes de enviar. Sin red, sin consola, sin almacenamiento y sin analítica sobre estos campos.
import { digitsOf, formatPan, validateCard, type CardField } from '../lib/purchase/card';

const FIELDS: readonly CardField[] = ['number', 'expiry', 'cvc'];
const SUMMARY_ID = 'card-summary';
const EXPIRY_DIGITS = 2;
const EXPIRY_MAX = 4;

type Inputs = Record<CardField, HTMLInputElement>;

function inputsOf(form: HTMLFormElement): Inputs | null {
  const found = FIELDS.map((f) => form.querySelector<HTMLInputElement>(`input[data-card="${f}"]`));
  return found.every((i): i is HTMLInputElement => i !== null)
    ? { number: found[0] as HTMLInputElement, expiry: found[1] as HTMLInputElement, cvc: found[2] as HTMLInputElement }
    : null;
}

// «0827» → «08/27»; «8» queda como «8» hasta que haya dos dígitos.
function formatExpiry(raw: string): string {
  const d = digitsOf(raw).slice(0, EXPIRY_MAX);
  return d.length > EXPIRY_DIGITS ? `${d.slice(0, EXPIRY_DIGITS)}/${d.slice(EXPIRY_DIGITS)}` : d;
}

const clear = (inputs: Inputs): void => FIELDS.forEach((f) => Object.assign(inputs[f], { value: '' }));

function bind(form: HTMLFormElement): void {
  if (form.dataset.cardReady !== undefined) return;
  const inputs = inputsOf(form);
  const last4 = form.querySelector<HTMLInputElement>('input[name="card_last4"]');
  const summary = form.querySelector<HTMLElement>('[data-card-summary]');
  if (!inputs || !last4) return;
  form.setAttribute('data-card-ready', '');
  const showError = (field: CardField | null, message: string): void => {
    FIELDS.forEach((f) => {
      if (f === field) {
        inputs[f].setAttribute('aria-invalid', 'true');
        inputs[f].setAttribute('aria-describedby', SUMMARY_ID);
      } else {
        inputs[f].removeAttribute('aria-invalid');
        inputs[f].removeAttribute('aria-describedby');
      }
    });
    if (summary) {
      summary.textContent = message;
      summary.hidden = message === '';
    }
  };
  inputs.number.addEventListener('input', () => (inputs.number.value = formatPan(inputs.number.value)));
  inputs.expiry.addEventListener('input', () => (inputs.expiry.value = formatExpiry(inputs.expiry.value)));
  form.addEventListener('submit', (event) => {
    const result = validateCard({ number: inputs.number.value, expiry: inputs.expiry.value, cvc: inputs.cvc.value });
    if (!result.ok) {
      event.preventDefault();
      showError(result.field, result.message);
      inputs[result.field].focus();
      return;
    }
    showError(null, '');
    last4.value = result.last4;
    clear(inputs);
  });
  // Atrás del navegador (bfcache): ningún dato de la tarjeta queda en los campos.
  addEventListener('pagehide', () => {
    clear(inputs);
  });
}

export function initCardFields(root: ParentNode = document): void {
  root.querySelectorAll<HTMLFormElement>('form[data-card-form]').forEach(bind);
}
