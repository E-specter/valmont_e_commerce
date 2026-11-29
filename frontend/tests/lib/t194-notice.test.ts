import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ASSISTANT_NOTICE, ASSISTANT_NOTICE_ACCEPT, ASSISTANT_NOTICE_VERSION } from '../../src/lib/assistant/notice';
import { privacy } from '../../src/data/legal';
import { FRONTEND } from '../helpers/css';

// T-194 · aviso corto del widget (CA-ASSISTANT-34 y 37; SPEC R10; D-058.3; E-A11). Las constantes son contrato con el backend.
const ONE = 1;
const MAX_CHARS = 600;
const APPROVED_CHARS = 593;
const DOMAIN_PY = resolve(FRONTEND, '../backend/src/valmont/modules/assistant/domain.py');
// Marcas diacríticas Unicode: la "ó" descompuesta deja "o" + U+0301 y casa; "o" no.
// Probar: https://regex101.com/?flavor=javascript&regex=%5Cp%7BM%7D&flags=gu
const DIACRITICS = /\p{M}/gu;
const norm = (s: string): string => s.normalize('NFD').replace(DIACRITICS, '').toLowerCase();
const has = (needle: string): boolean => norm(ASSISTANT_NOTICE).includes(norm(needle));
const hasBracket = (s: string): boolean => s.includes('[') || s.includes(']');
/** Valor de `NOTICE_VERSION = "2"` en domain.py (la línea que empieza por el nombre, entre comillas). */
const backendVersion = (): string | undefined =>
  readFileSync(DOMAIN_PY, 'utf8')
    .split('\n')
    .find((l) => l.startsWith('NOTICE_VERSION'))
    ?.split('"')[ONE];

describe('notice.ts · constantes', () => {
  test('ASSISTANT_NOTICE_ACCEPT es exactamente «Entendido» y la versión es exactamente "2" (D-B8)', () => {
    expect(ASSISTANT_NOTICE_ACCEPT).toBe('Entendido');
    expect(ASSISTANT_NOTICE_VERSION).toBe('2');
    expect(typeof ASSISTANT_NOTICE_VERSION).toBe('string');
  });

  test('ASSISTANT_NOTICE es un texto de 600 caracteres o menos (593 en la versión 2 aprobada), sin saltos ni marcadores', () => {
    expect(typeof ASSISTANT_NOTICE).toBe('string');
    expect(ASSISTANT_NOTICE.length).toBeGreaterThan(0);
    expect(ASSISTANT_NOTICE.length).toBeLessThanOrEqual(MAX_CHARS);
    expect(ASSISTANT_NOTICE.length).toBe(APPROVED_CHARS);
    expect(hasBracket(ASSISTANT_NOTICE)).toBe(false);
    ['\r', '\n', '<', '>'].forEach((c) => expect(ASSISTANT_NOTICE.includes(c), JSON.stringify(c)).toBe(false));
    expect(ASSISTANT_NOTICE).toBe(ASSISTANT_NOTICE.trim());
  });

  test('el módulo exporta exactamente esas tres constantes', async () => {
    const mod = await import('../../src/lib/assistant/notice');
    expect(Object.keys(mod).sort()).toEqual(['ASSISTANT_NOTICE', 'ASSISTANT_NOTICE_ACCEPT', 'ASSISTANT_NOTICE_VERSION']);
  });
});

describe('notice.ts · versión igual a la del backend (SPEC R10)', () => {
  test('ASSISTANT_NOTICE_VERSION === NOTICE_VERSION de domain.py', () => {
    expect(backendVersion(), 'NOTICE_VERSION no se encontró en domain.py').toBeDefined();
    expect(ASSISTANT_NOTICE_VERSION).toBe(backendVersion());
  });

  test('la versión que declara la sección de /privacidad es la misma que la del aviso', () => {
    const p9 = privacy.sections.find((s) => s.id === 'asistente-ia')!.paragraphs.find((p) => p.startsWith('Versión'))!;
    expect(p9).toContain(`versión ${ASSISTANT_NOTICE_VERSION},`);
  });
});

describe('notice.ts · contenido (SPEC R10 y R4)', () => {
  test('nombra al proveedor (OpenRouter), su país (EE. UU.), los modelos de Anthropic y que se exige cero retención', () => {
    ['OpenRouter', 'EE. UU.', 'Anthropic', 'cero retención'].forEach((t) => expect(has(t), t).toBe(true));
  });

  test('dice qué se envía y qué no: sin nombre, correo, teléfono, dirección ni datos de pago, y no escribirlos en el chat', () => {
    expect(has('enviamos tus mensajes, tus gustos y los datos del catálogo y de tus pedidos')).toBe(true);
    ['No enviamos tu nombre, correo, teléfono, dirección ni datos de pago', 'no los escribas en el chat'].forEach((t) => expect(has(t), t).toBe(true));
  });

  test('dice qué se guarda: gustos hasta borrarlos, deducidos 180 días, último chat 24 h fuera de las copias', () => {
    ['hasta que los borres', 'los deducidos, 180 días', 'último chat 24 h', 'fuera de las copias de seguridad'].forEach((t) => expect(has(t), t).toBe(true));
  });

  test('dice que este navegador guarda el historial hasta cerrar sesión (D-B8, versión 2)', () => {
    expect(has('este navegador guarda tu historial hasta que cierres sesión')).toBe(true);
  });

  test('menciona los derechos (ver, borrar y exportar los gustos) y el consentimiento «Entendido»', () => {
    expect(has('Puedes ver, borrar y exportar tus gustos')).toBe(true);
    expect(ASSISTANT_NOTICE).toContain(`«${ASSISTANT_NOTICE_ACCEPT}»`);
    expect(has('aceptas este uso')).toBe(true);
  });

  test('enlaza a /privacidad, la ruta de la política', () => {
    expect(ASSISTANT_NOTICE.endsWith('Detalles en /privacidad.')).toBe(true);
    expect(privacy.title).toBe('Política de privacidad');
  });

  test('es coherente con la sección larga: mismas cifras (180 días, 24 h) y mismo proveedor', () => {
    const long = privacy.sections.find((s) => s.id === 'asistente-ia')!.paragraphs.join('\n');
    expect(long).toContain('180 días');
    expect(long).toContain('24 horas');
    expect(long).toContain('OpenRouter');
    expect(ASSISTANT_NOTICE).toContain('180 días');
    expect(ASSISTANT_NOTICE).toContain('24 h');
  });

  test('no contiene correos ni URL absolutas', () => {
    expect(ASSISTANT_NOTICE.includes('@')).toBe(false);
    expect(norm(ASSISTANT_NOTICE).includes('http')).toBe(false);
  });
});
