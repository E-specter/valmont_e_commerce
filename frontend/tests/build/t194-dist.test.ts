import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { privacy } from '../../src/data/legal';
import { FRONTEND } from '../helpers/css';
import { parseHtml } from '../helpers/render';

// T-194 · resultado de `npm run build`: /privacidad sigue prerenderizada (D-W2) con la nueva sección y el ancla.
// Sin build previo se omite y el informe lo declara (no sustituye a la puerta `npm run build`).
const CLIENT = join(FRONTEND, 'dist', 'client');
const built = existsSync(join(CLIENT, 'privacidad', 'index.html'));
const ONE = 1;
const NINE = 9;
const html = (route: string): string => readFileSync(join(CLIENT, route, 'index.html'), 'utf8');
const dupIds = (doc: Document): string[] => {
  const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id);
  return ids.filter((id, i) => ids.indexOf(id) !== i);
};

describe.skipIf(!built)('build · /privacidad con la sección «Asistente de IA»', () => {
  test('/privacidad es HTML estático en dist/client con <section id="asistente-ia" aria-labelledby="asistente-ia-title"> y su h2', () => {
    const doc = parseHtml(html('privacidad'));
    const sec = doc.getElementById('asistente-ia');
    expect(sec?.tagName).toBe('SECTION');
    expect(sec?.getAttribute('aria-labelledby')).toBe('asistente-ia-title');
    expect(doc.getElementById('asistente-ia-title')?.textContent).toBe('Asistente de IA');
    expect(sec!.querySelectorAll('p').length).toBe(NINE);
  });

  test('todos los id del HTML construido son únicos (incluidos «contenido» y los *-title)', () => {
    const doc = parseHtml(html('privacidad'));
    expect(dupIds(doc)).toEqual([]);
    const ids = [...doc.querySelectorAll('[id]')].map((e) => e.id);
    expect(ids.filter((id) => id === 'contenido')).toHaveLength(ONE);
    expect(ids.filter((id) => id.endsWith('-title')).length).toBeGreaterThanOrEqual(privacy.sections.length);
  });

  test('el HTML construido no tiene marcadores [..] en el texto de la sección', () => {
    const sec = parseHtml(html('privacidad')).getElementById('asistente-ia')!;
    expect(sec.textContent!.includes('[') || sec.textContent!.includes(']')).toBe(false);
  });

  test('/terminos y /nosotros construidos no mencionan el asistente y tienen ids únicos', () => {
    ['terminos', 'nosotros'].forEach((r) => {
      const doc = parseHtml(html(r));
      expect(doc.getElementById('asistente-ia')).toBeNull();
      expect(doc.querySelector('main')!.textContent!.includes('OpenRouter')).toBe(false);
      expect(dupIds(doc)).toEqual([]);
    });
  });
});
