// Envío / recojo: con «Recojo» oculta y deshabilita los campos de dirección (mejora progresiva).
// Un `fieldset` deshabilitado no envía sus campos; el servidor igualmente descarta la dirección en recojo.
const PICKUP = 'pickup';
const LABEL = { pickup: 'Nombre de quien recoge', shipping: 'Nombre de quien recibe' } as const;

function bind(root: HTMLElement): void {
  if (root.dataset.deliveryReady !== undefined) return;
  root.setAttribute('data-delivery-ready', '');
  const radios = root.querySelectorAll<HTMLInputElement>('input[type="radio"][name="delivery_method"]');
  const address = root.querySelector<HTMLFieldSetElement>('fieldset[data-address-fields]');
  const nameLabel = root.querySelector<HTMLLabelElement>('label[for="recipient-name"]');
  if (!address) return;
  const sync = (): void => {
    const pickup = [...radios].some((r) => r.checked && r.value === PICKUP);
    address.disabled = pickup;
    address.hidden = pickup;
    if (nameLabel?.firstChild) nameLabel.firstChild.textContent = pickup ? LABEL.pickup : LABEL.shipping;
  };
  radios.forEach((r) => r.addEventListener('change', sync));
  sync();
}

export function initDeliveryToggle(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-delivery]').forEach(bind);
}
