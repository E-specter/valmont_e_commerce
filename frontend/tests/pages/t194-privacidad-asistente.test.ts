import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import Nosotros from '../../src/pages/nosotros.astro';
import Privacidad from '../../src/pages/privacidad.astro';
import Terminos from '../../src/pages/terminos.astro';
import { about } from '../../src/data/about';
import { privacy, terms } from '../../src/data/legal';
import { FRONTEND, read } from '../helpers/css';
import { renderDocument } from '../helpers/render';

// T-194 · sección «Asistente de IA» de /privacidad (STATUS T-194, CA-ASSISTANT-34 y 37; D-058.3 y E-A11; borrador aprobado §2 y §3;
// SPEC R4, R6, R7, R10, §6.5 y §6.6). Se prueba el contenido publicado, no el borrador: el texto se coteja con la SPEC.
const NONE = 0;
const ONE = 1;
const NINE = 9;
const SECTION_ID = 'asistente-ia';
const SECTION_TITLE = 'Asistente de IA';
// Marcas diacríticas Unicode: la "ó" descompuesta deja "o" + U+0301 y casa; "o" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cp%7BM%7D&flags=gu
const DIACRITICS = /\p{M}/gu;
// Afirmaciones de cumplimiento legal o de garantía absoluta (SPEC R10: no se afirma que el aviso cumpla la ley).
const OVERCLAIMS = ['cumple la ley', 'cumple con la ley', 'garantizamos', 'plenamente seguro', '100%', '100 %'];
const hasBracket = (s: string): boolean => s.includes('[') || s.includes(']');
const norm = (s: string): string => s.normalize('NFD').replace(DIACRITICS, '').toLowerCase();
const has = (haystack: string, needle: string): boolean => norm(haystack).includes(norm(needle));
const sha = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex');

const section = privacy.sections.find((s) => s.id === SECTION_ID)!;
const paragraphs = section.paragraphs;
const all = paragraphs.join('\n');
const para = (start: string): string => {
  const found = paragraphs.filter((p) => norm(p).startsWith(norm(start)));
  expect(found, `un párrafo que empiece por «${start}»`).toHaveLength(ONE);
  return found[NONE];
};
const specText = read('../docs/modules/assistant/SPEC.md');

describe('/privacidad · datos de la sección «Asistente de IA»', () => {
  test('existe una sola sección con id y título esperados, con 9 párrafos, entre «cookies» y «derechos»', () => {
    expect(privacy.sections.filter((s) => s.id === SECTION_ID)).toHaveLength(ONE);
    expect(section.title).toBe(SECTION_TITLE);
    expect(paragraphs).toHaveLength(NINE);
    const ids = privacy.sections.map((s) => s.id);
    expect(ids.indexOf(SECTION_ID)).toBe(ids.indexOf('cookies') + ONE);
    expect(ids.indexOf('derechos')).toBe(ids.indexOf(SECTION_ID) + ONE);
    expect(paragraphs.every((p) => p.trim().length > NONE)).toBe(true);
  });

  test('los ids de las secciones de la política son únicos y válidos como ancla', () => {
    const ids = privacy.sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length > NONE && id === id.toLowerCase() && !id.includes(' ') && !id.includes('#'))).toBe(true);
  });

  test('no queda ningún marcador entre corchetes ni en la sección ni en la página renderizada', async () => {
    expect(hasBracket(all)).toBe(false);
    expect(hasBracket(section.title)).toBe(false);
    const doc = await renderDocument(Privacidad);
    expect(hasBracket(doc.querySelector('main')!.textContent!)).toBe(false);
    expect(hasBracket(privacy.sections.flatMap((s) => s.paragraphs).join('\n'))).toBe(false);
  });

  test('no afirma que cumple la ley ni promete garantías absolutas (SPEC R10)', () => {
    OVERCLAIMS.forEach((t) => expect(has(all, t), t).toBe(false));
  });

  test('P1 · responsable y finalidad: remite a «Responsable del tratamiento», es opcional, con sesión y sin publicidad', () => {
    const p = para('Responsable y finalidad');
    expect(p).toContain('«Responsable del tratamiento»');
    expect(privacy.sections.some((s) => s.title === 'Responsable del tratamiento')).toBe(true);
    expect(has(p, 'opcional')).toBe(true);
    expect(has(p, 'sesión iniciada')).toBe(true);
    expect(has(p, 'no se usan para publicidad ni se venden')).toBe(true);
  });

  test('P2 · base legal: consentimiento al pulsar «Entendido», la tienda funciona sin él y se puede revocar', () => {
    const p = para('Base legal');
    expect(has(p, 'consentimiento')).toBe(true);
    expect(p).toContain('«Entendido»');
    expect(has(p, 'antes de tu primer mensaje')).toBe(true);
    expect(has(p, 'catálogo, el carrito y el pago funcionan igual')).toBe(true);
    expect(has(p, 'revocarlo')).toBe(true);
    expect(p).toContain('«Tus derechos»');
    expect(privacy.sections.some((s) => s.title === 'Tus derechos')).toBe(true);
  });

  test('P3 · nombra al proveedor (OpenRouter) y su país (Estados Unidos), la transferencia fuera del Perú y el cero retención', () => {
    const p = para('Encargado y transferencia internacional');
    expect(p).toContain('OpenRouter');
    expect(has(p, 'Estados Unidos')).toBe(true);
    expect(has(p, 'fuera del Perú')).toBe(true);
    expect(has(p, 'Anthropic')).toBe(true);
    expect(has(p, 'cero retención de datos')).toBe(true);
    expect(has(p, 'no las usan para entrenar')).toBe(true);
  });

  test('P4 · qué se envía (≤ 10 mensajes, gustos, reloj en pantalla, catálogo, deseos, pedidos) y qué no (nombre, correo, teléfono, dirección, pago, ids, IP)', () => {
    const p = para('Qué enviamos al modelo');
    ['10', 'gustos', 'el reloj que estás viendo', 'catálogo', 'lista de deseos', 'pedidos'].forEach((t) => expect(has(p, t), t).toBe(true));
    expect(has(p, 'nunca enviamos')).toBe(true);
    const never = p.slice(norm(p).indexOf('nunca enviamos'));
    ['nombre', 'correo', 'teléfono', 'dirección', 'datos de pago', 'identificadores internos', 'IP'].forEach((t) => expect(has(never, t), t).toBe(true));
    expect(has(p, 'Lo que escribes sí se envía')).toBe(true);
    expect(has(p, 'no pongas en el chat datos personales, de salud ni de pago')).toBe(true);
  });

  test('P5 · qué se guarda: gustos hasta borrarlos, inferidos 180 días, último chat 24 h fuera de las copias, historial en el navegador', () => {
    const p = para('Qué guardamos y por cuánto tiempo');
    expect(has(p, 'hasta que los borres o elimines tu cuenta')).toBe(true);
    expect(has(p, 'deduce y no confirmas, 180 días')).toBe(true);
    expect(has(p, 'hasta 20 mensajes')).toBe(true);
    expect(has(p, '24 horas desde tu último mensaje')).toBe(true);
    expect(has(p, 'no entra en las copias de seguridad')).toBe(true);
    expect(has(p, 'Tus gustos y esa constancia sí entran en nuestras copias de seguridad')).toBe(true);
    expect(has(p, 'El historial completo (hasta 200 mensajes) vive solo en tu navegador y se borra al cerrar sesión')).toBe(true);
    expect(has(p, 'Borrar conversación')).toBe(true);
    expect(has(p, 'no guardan el contenido de tus mensajes')).toBe(true);
  });

  test('P6 · OpenRouter conserva metadatos (no el contenido), clasifica de forma anónima una muestra y puede retener lo señalado por su revisión de seguridad', () => {
    const p = para('Qué conserva OpenRouter');
    expect(has(p, 'metadatos')).toBe(true);
    expect(has(p, 'no su contenido')).toBe(true);
    expect(has(p, 'clasifica de forma anónima una pequeña muestra')).toBe(true);
    expect(has(p, 'sin asociarla a ninguna cuenta')).toBe(true);
    expect(has(p, 'incluidas las de cero retención')).toBe(true);
    expect(has(p, 'puede conservarse para revisión humana')).toBe(true);
  });

  test('P7 · el asistente no decide precios, stock ni pedidos, no compra ni modifica y no deduce datos sensibles', () => {
    const p = para('Perfil de gustos y decisiones');
    expect(has(p, 'No decide precios, stock, disponibilidad ni el estado de tus pedidos')).toBe(true);
    expect(has(p, 'salen siempre de nuestra base de datos')).toBe(true);
    expect(has(p, 'ni puede comprar, cancelar o modificar nada')).toBe(true);
    ['salud', 'religión', 'origen', 'orientación', 'opinión política', 'edad', 'género', 'estado civil'].forEach((t) => expect(has(p, t), t).toBe(true));
  });

  test('P8 · derechos: ver, corregir, borrar y exportar los gustos; derechos de la ley, gratis, correo de contacto, plazos y ANPD', () => {
    const p = para('Tus derechos sobre el asistente');
    expect(p).toContain('«Mis gustos»');
    ['ver', 'confirmar', 'corregir', 'quitar', 'borrar', 'exportar'].forEach((t) => expect(has(p, t), t).toBe(true));
    ['información', 'acceso', 'portabilidad', 'rectificación', 'cancelación', 'oposición', 'tratamiento objetivo'].forEach((t) => expect(has(p, t), t).toBe(true));
    expect(has(p, 'gratis')).toBe(true);
    expect(has(p, 'revocar tu consentimiento')).toBe(true);
    expect(has(p, 'correo de contacto indicado en la página de Nosotros')).toBe(true);
    expect(has(p, 'días hábiles desde el día siguiente')).toBe(true);
    expect(has(p, '8 para información, 20 para acceso y portabilidad, 10 para rectificación, cancelación u oposición')).toBe(true);
    expect(has(p, 'una vez por igual plazo')).toBe(true);
    expect(has(p, 'Autoridad Nacional de Protección de Datos Personales')).toBe(true);
  });

  test('P9 · versión 2 del aviso, del 29 de noviembre de 2026, y nueva aceptación si cambia (T-205)', () => {
    const p = para('Versión');
    expect(has(p, 'versión 2, del 29 de noviembre de 2026')).toBe(true);
    expect(has(p, 'versión 1')).toBe(false);
    expect(has(p, '28 de noviembre')).toBe(false);
    expect(has(p, 'te pediremos aceptarlo de nuevo')).toBe(true);
  });

  test('coherencia con la SPEC: 10 mensajes (R4), 20 mensajes y 24 h (R7), 180 días (R6), chat fuera de las copias y gustos dentro (§6.6)', () => {
    expect(specText).toContain('últimos ≤ 10 mensajes');
    expect(specText).toContain('últimos ≤ 20 mensajes');
    expect(specText).toContain('updated_at + 24 h');
    expect(specText).toContain("interval '180 days'");
    expect(specText).toContain('--exclude-table-data=app.assistant_conversations');
    expect(specText).toContain('Los gustos y la evidencia del aviso **sí** entran en la copia');
    // el texto publicado repite esas cifras
    ['24 horas', '180 días', 'hasta 20 mensajes'].forEach((t) => expect(has(para('Qué guardamos'), t), t).toBe(true));
    expect(has(para('Qué enviamos'), 'hasta 10')).toBe(true);
  });
});

describe('/privacidad · página renderizada (Container API)', () => {
  test('cada <section> lleva id igual al de su dato y aria-labelledby apuntando a su h2', async () => {
    const doc = await renderDocument(Privacidad);
    const sections = [...doc.querySelectorAll('main section')];
    expect(sections.map((s) => s.id)).toEqual(privacy.sections.map((s) => s.id));
    sections.forEach((s) => {
      expect(s.getAttribute('aria-labelledby')).toBe(`${s.id}-title`);
      expect(s.querySelector('h2')?.id).toBe(`${s.id}-title`);
    });
  });

  test('#asistente-ia contiene el h2 «Asistente de IA» y los 9 párrafos del texto', async () => {
    const doc = await renderDocument(Privacidad);
    const el = doc.getElementById(SECTION_ID)!;
    expect(el.tagName).toBe('SECTION');
    expect(el.querySelector('h2')!.textContent).toBe(SECTION_TITLE);
    expect([...el.querySelectorAll('p')].map((p) => p.textContent)).toEqual(paragraphs);
  });

  test('todos los id del HTML son únicos (incluidos «contenido» y los *-title)', async () => {
    const doc = await renderDocument(Privacidad);
    const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(ids).toContain('contenido');
    expect(ids).toContain(`${SECTION_ID}-title`);
  });

  test('toda referencia aria-labelledby, aria-describedby o aria-controls de la página resuelve a un id existente', async () => {
    const doc = await renderDocument(Privacidad);
    const attrs = ['aria-labelledby', 'aria-describedby', 'aria-controls'];
    const missing = [...doc.querySelectorAll('[aria-labelledby],[aria-describedby],[aria-controls]')].flatMap((e) =>
      attrs.flatMap((a) => (e.getAttribute(a) ?? '').split(' ').filter((id) => id && !doc.getElementById(id))),
    );
    expect(missing).toEqual([]);
  });

  test('la página sigue siendo estática: prerender = true en el código y sin scripts en main', async () => {
    expect(read('src/pages/privacidad.astro')).toContain('export const prerender = true;');
    const doc = await renderDocument(Privacidad);
    expect(doc.querySelectorAll('main script').length).toBe(NONE);
    expect(doc.querySelectorAll('h1').length).toBe(ONE);
  });
});

describe('T-194 · lo demás no cambia', () => {
  // Huellas calculadas sobre `main` (85a6586) con el mismo JSON.stringify; /terminos y /nosotros no se tocan.
  const TERMS_HASH = 'e8bc3803bb919ccf4eaa3429f4c0506f0282ca7dfe991726de42a9f026129104';
  const ABOUT_HASH = '144dc7b7030426de154ed1ae4021c687f008aa4fcbb5b4ba2f4fa35296eba465';
  const PRIVACY_REST_HASH = 'bb4e5ae8ce47093109b7341ddb0b6b4ca92e087431a05061475278be8cea8845';

  test('los datos de /terminos y /nosotros son idénticos a main', () => {
    expect(sha(terms)).toBe(TERMS_HASH);
    expect(sha(about)).toBe(ABOUT_HASH);
  });

  test('las demás secciones de /privacidad, su título y descripción son idénticos a main; la fecha pasa a 2026-11-29 (T-205)', () => {
    expect(privacy.updated).toBe('2026-11-29');
    // La huella de main incluye la fecha anterior: se restituye solo ese campo para seguir comparando todo lo demás.
    const rest = { ...privacy, updated: '2026-10-01', sections: privacy.sections.filter((s) => s.id !== SECTION_ID) };
    expect(sha(rest)).toBe(PRIVACY_REST_HASH);
  });

  test('/terminos y /nosotros siguen sin <section id> añadido ni mención del asistente', async () => {
    const t = await renderDocument(Terminos);
    const n = await renderDocument(Nosotros);
    expect(t.querySelectorAll('main section[id]').length).toBe(NONE);
    expect(has(t.querySelector('main')!.textContent!, 'OpenRouter')).toBe(false);
    expect(has(n.querySelector('main')!.textContent!, 'OpenRouter')).toBe(false);
    expect(t.getElementById(SECTION_ID)).toBeNull();
    expect(n.getElementById(SECTION_ID)).toBeNull();
  });

  test('terminos.astro y nosotros.astro no mencionan el asistente (el cambio de privacidad.astro no se coló)', () => {
    const base = resolve(FRONTEND, 'src/pages');
    ['terminos.astro', 'nosotros.astro'].forEach((f) => expect(has(readFileSync(resolve(base, f), 'utf8'), 'assistant') || has(readFileSync(resolve(base, f), 'utf8'), 'asistente')).toBe(false));
  });
});
