import { describe, expect, test } from 'vitest';
import { getCareGuide } from '../../src/lib/api/admin-assistant';
import { ApiError } from '../../src/lib/api/http';
import { recorder } from '../helpers/t144';
import { ST } from '../helpers/t142';
import { SECTIONS, guide, pending } from '../helpers/t202';

// T-202 · cliente de la guía de cuidado (E-A10, D-058): GET /admin/assistant/care-guide y forma de la respuesta.
// Toda forma inesperada → ApiError(0, 'invalid_response'). El error del transporte (401/403/503) se propaga tal cual.
const NUMERIC = 7;
const NUMERIC_BODY = 3;
const NUMERIC_DATE = 20_261_128;
const get = (body: unknown) => getCareGuide(recorder(() => body).transport);

const expectInvalid = async (p: Promise<unknown>) => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e, 'debía rechazar').toBeInstanceOf(ApiError);
  expect(e).toMatchObject({ status: 0, code: 'invalid_response' });
};
const without = (key: string) => {
  const rest = { ...guide() } as Record<string, unknown>;
  delete rest[key];
  return rest;
};

describe('getCareGuide · petición', () => {
  test('hace UNA sola GET a /admin/assistant/care-guide, sin cuerpo ni parámetros', async () => {
    const rec = recorder(() => guide());
    await getCareGuide(rec.transport);
    expect(rec.seen).toHaveLength(1);
    expect(rec.last()).toMatchObject({ method: 'GET', path: '/admin/assistant/care-guide' });
    expect(rec.last().body).toBeUndefined();
    expect(rec.last().query ?? {}).toEqual({});
  });
});

describe('getCareGuide · respuestas válidas', () => {
  test('vigente: devuelve la guía tal cual', async () => {
    expect(await get(guide())).toEqual(guide());
  });

  test.each(['empty', 'invalid'] as const)('pendiente con problem=%s y todo en null: se acepta', async (problem) => {
    expect(await get(pending(problem))).toEqual(pending(problem));
  });

  test('sin secciones (lista vacía) es válido; las secciones conservan clave, título y cuerpo', async () => {
    expect(await get(guide({ sections: [] }))).toMatchObject({ sections: [] });
    expect((await get(guide())).sections).toEqual(SECTIONS);
  });

  test('un cuerpo con saltos de línea y HTML se devuelve sin tocar (el escape es de la vista)', async () => {
    const body = 'a\n<b>b</b>';
    expect((await get(guide({ sections: [{ key: 'k', title: '<i>t</i>', body }] }))).sections[0]).toEqual({ key: 'k', title: '<i>t</i>', body });
  });
});

describe('getCareGuide · forma inválida → invalid_response', () => {
  test.each([
    ['null', null],
    ['undefined', undefined],
    ['un string', 'ok'],
    ['un número', 1],
    ['un arreglo', []],
    ['un objeto vacío', {}],
  ])('el cuerpo es %s', async (_n, body) => expectInvalid(get(body)));

  test.each(['available', 'version', 'reviewed_by', 'reviewed_on', 'sections', 'problem'])('falta el campo %s', async (key) => {
    await expectInvalid(get(without(key)));
  });

  test.each([
    ['available no booleano (string)', { available: 'true' }],
    ['available numérico', { available: 1 }],
    ['available null', { available: null }],
    ['version numérica', { version: 1 }],
    ['reviewed_by numérico', { reviewed_by: NUMERIC }],
    ['reviewed_by objeto', { reviewed_by: {} }],
    ['sections no es lista (objeto)', { sections: {} }],
    ['sections null', { sections: null }],
    ['sections como string', { sections: 'x' }],
    ['una sección null', { sections: [null] }],
    ['una sección sin key', { sections: [{ title: 't', body: 'b' }] }],
    ['una sección sin title', { sections: [{ key: 'k', body: 'b' }] }],
    ['una sección sin body', { sections: [{ key: 'k', title: 't' }] }],
    ['una sección con body numérico', { sections: [{ key: 'k', title: 't', body: NUMERIC_BODY }] }],
    ['una sección con title null', { sections: [{ key: 'k', title: null, body: 'b' }] }],
    ['una sección válida y otra mala', { sections: [SECTIONS[0], { key: 'k' }] }],
    ['una sección que es un string', { sections: ['texto'] }],
  ])('%s', async (_n, over) => {
    await expectInvalid(get(guide(over as never)));
  });

  test.each([
    ['formato dd/mm/aaaa', '28/11/2026'],
    ['sin ceros', '2026-1-5'],
    ['con hora (ISO completo)', '2026-11-28T00:00:00Z'],
    ['con espacios', ' 2026-11-28'],
    ['con salto de línea final', '2026-11-28\n'],
    ['vacía', ''],
    ['texto', 'ayer'],
    ['número', NUMERIC_DATE],
    ['objeto', {}],
  ])('reviewed_on con fecha mala: %s', async (_n, reviewed_on) => {
    await expectInvalid(get(guide({ reviewed_on: reviewed_on as never })));
  });

  test.each([
    ['otro texto', 'other'],
    ['mayúsculas', 'EMPTY'],
    ['cadena vacía', ''],
    ['número', 1],
    ['booleano', false],
    ['objeto', {}],
  ])('problem con un valor desconocido: %s', async (_n, problem) => {
    await expectInvalid(get(guide({ problem: problem as never })));
  });
});

describe('getCareGuide · coherencia entre available y problem (vigente ⇔ sin problema)', () => {
  test.each([
    ['vigente con problem=empty', { available: true, problem: 'empty' }],
    ['vigente con problem=invalid', { available: true, problem: 'invalid' }],
    ['pendiente sin problem', { available: false, problem: null }],
  ])('%s → invalid_response', async (_n, over) => {
    await expectInvalid(get(guide(over as never)));
  });

  test.each(['empty', 'invalid'] as const)('pendiente con problem=%s sigue siendo válido', async (problem) => {
    expect(await get(guide({ available: false, problem }))).toMatchObject({ available: false, problem });
  });

  test('vigente sin problem sigue siendo válido', async () => {
    expect(await get(guide({ available: true, problem: null }))).toMatchObject({ available: true, problem: null });
  });
});

describe('getCareGuide · errores del transporte', () => {
  test.each([ST.UNAUTHORIZED, ST.FORBIDDEN, ST.UNAVAILABLE])('un ApiError %i se propaga sin convertirlo', async (status) => {
    const err = new ApiError(status, 'x', 'msg');
    const t = async () => {
      throw err;
    };
    await expect(getCareGuide(t as never)).rejects.toBe(err);
  });
});
