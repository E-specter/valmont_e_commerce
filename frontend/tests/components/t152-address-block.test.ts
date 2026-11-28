import { describe, expect, test } from 'vitest';
import AddressBlock from '../../src/components/orders/AddressBlock.astro';
import { text, ui } from '../helpers/ui';

// T-152 · AddressBlock (STATUS ui §11.7): `DefinitionList` con «Método» («Envío a domicilio» / «Recojo en tienda»),
// destinatario, teléfono y dirección (envío) o tienda (recojo). Datos personales: solo se pintan como texto (RT-C10, RT-5).
const NONE = 0;
const ONE = 1;
const LONG = 120;
const RECIPIENT = 'Ana María Torres Quispe';
const PHONE = '+51 987 654 321';
const ADDRESS = ['Av. Larco 1234, Dpto. 502', 'Miraflores, Lima, Lima'];
const REFERENCE = 'Frente al parque Kennedy, portón negro';
const STORE = { name: 'Boutique Valmont San Isidro', address: 'Av. Conquistadores 450, San Isidro', hours: 'Lun a Sáb, 10:00 a 20:00' };
const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

const shipping = { method: 'shipping', recipient: RECIPIENT, phone: PHONE, address: ADDRESS, reference: REFERENCE, store: null };
const pickup = { method: 'pickup', recipient: RECIPIENT, phone: PHONE, store: STORE };

const render = async (props: Record<string, unknown>) => {
  const body = await ui(AddressBlock, props);
  const terms = [...body.querySelectorAll('dt')].map((e) => norm(text(e)));
  const defs = [...body.querySelectorAll('dd')].map((e) => norm(text(e)));
  return { body, terms, defs, content: norm(text(body)), headings: [...body.querySelectorAll('h1,h2,h3,h4,h5,h6')] };
};

describe('estructura (DefinitionList)', () => {
  test('una lista de definición: tantos <dt> como <dd>, y el primer término es «Método»', async () => {
    const { terms, defs, body } = await render(shipping);
    expect(body.querySelector('dl')).not.toBeNull();
    expect(terms.length).toBe(defs.length);
    expect(terms[NONE].toLowerCase()).toBe('método');
  });

  test('título por defecto «Entrega» y `title` propio lo sustituye', async () => {
    expect((await render(shipping)).content).toContain('Entrega');
    const custom = await render({ ...shipping, title: 'Dirección de entrega' });
    expect(custom.content).toContain('Dirección de entrega');
  });

  test('no emite scripts ni formularios (es solo lectura)', async () => {
    const { body } = await render(shipping);
    expect(body.querySelector('script')).toBeNull();
    expect(body.querySelector('form')).toBeNull();
    expect(body.querySelector('input,button,a')).toBeNull();
  });
});

describe('envío a domicilio', () => {
  test('«Método» = «Envío a domicilio»', async () => {
    const { defs } = await render(shipping);
    expect(defs[NONE]).toBe('Envío a domicilio');
  });

  test('muestra destinatario, teléfono, cada línea de la dirección y la referencia', async () => {
    const { content } = await render(shipping);
    [RECIPIENT, PHONE, ...ADDRESS, REFERENCE].forEach((t) => expect(content).toContain(t));
  });

  test('las líneas de la dirección salen en orden', async () => {
    const { content } = await render(shipping);
    expect(content.indexOf(ADDRESS[NONE])).toBeLessThan(content.indexOf(ADDRESS[ONE]));
  });

  test('NO pinta la tienda aunque llegue una (el método decide)', async () => {
    const { content } = await render({ ...shipping, store: STORE });
    expect(content).not.toContain(STORE.name);
    expect(content).not.toContain(STORE.hours);
  });

  test.each([[null], [undefined]])('reference=%j → no deja «null» ni «undefined»', async (reference) => {
    const { content } = await render({ ...shipping, reference });
    expect(content).not.toMatch(/null|undefined/);
    expect(content).toContain(ADDRESS[NONE]);
  });

  test('sin `address` no lanza ni pinta «undefined»', async () => {
    const { content, terms } = await render({ method: 'shipping', recipient: RECIPIENT, phone: PHONE });
    expect(content).not.toMatch(/undefined|null/);
    expect(terms.length).toBeGreaterThan(NONE);
  });

  test('con `address` vacío no lanza ni pinta «undefined»', async () => {
    const { content } = await render({ ...shipping, address: [], reference: null });
    expect(content).not.toMatch(/undefined|null/);
  });
});

describe('recojo en tienda', () => {
  test('«Método» = «Recojo en tienda»', async () => {
    const { defs } = await render(pickup);
    expect(defs[NONE]).toBe('Recojo en tienda');
  });

  test('muestra destinatario, teléfono y el nombre, la dirección y el horario de la tienda', async () => {
    const { content } = await render(pickup);
    [RECIPIENT, PHONE, STORE.name, STORE.address, STORE.hours].forEach((t) => expect(content).toContain(t));
  });

  test('no pinta «Envío a domicilio»', async () => {
    expect((await render(pickup)).content).not.toContain('Envío a domicilio');
  });

  test.each([[null], [undefined]])('store=%j (el pedido aún no tiene la boutique) → no lanza ni pinta «null»/«undefined»', async (store) => {
    const { content, defs } = await render({ method: 'pickup', recipient: RECIPIENT, phone: PHONE, store });
    expect(content).not.toMatch(/null|undefined/);
    expect(defs[NONE]).toBe('Recojo en tienda');
    expect(content).toContain(RECIPIENT);
  });
});

describe('seguridad: datos personales y del servidor solo como texto (RT-5, RT-C10)', () => {
  const HOSTILE = '<img src=x onerror=alert(1)>';

  test('envío: destinatario, teléfono, dirección y referencia con HTML se escapan', async () => {
    const { body, content } = await render({ method: 'shipping', recipient: HOSTILE, phone: HOSTILE, address: [HOSTILE], reference: HOSTILE });
    expect(body.querySelector('img')).toBeNull();
    expect(content).toContain(HOSTILE);
  });

  test('recojo: nombre, dirección y horario de la tienda con HTML se escapan', async () => {
    const { body } = await render({ method: 'pickup', recipient: 'A', phone: '1', store: { name: HOSTILE, address: HOSTILE, hours: HOSTILE } });
    expect(body.querySelector('img')).toBeNull();
  });

  test('el teléfono no se convierte en enlace tel: ni se expone en atributos', async () => {
    const { body } = await render(shipping);
    expect(body.innerHTML).not.toContain('tel:');
    expect(body.querySelector('a')).toBeNull();
  });
});

describe('texto largo', () => {
  test('una dirección de 120 caracteres sin espacios se pinta completa (el desbordamiento lo controla el CSS)', async () => {
    const long = 'W'.repeat(LONG);
    const { content } = await render({ ...shipping, address: [long], reference: long });
    expect(content).toContain(long);
  });
});
