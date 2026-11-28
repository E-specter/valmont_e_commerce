import { describe, expect, test } from 'vitest';
import { flash, flashUuid, intIn, pickFields, str } from '../../src/lib/purchase/form';
import { safeNext } from '../../src/lib/server/guard';

// T-151 · lib/purchase/form.ts (STATUS ui 11.5.2, RT-C3): lectura de formularios con lista cerrada y consultas con lista blanca.
// Tabla de entradas hostiles: //evil, /\x, saltos de línea, UUID con espacios o mayúsculas, claves duplicadas, File.
const NONE = 0;
const ONE = 1;
const uuidA = '3f1c2a9e-5b7d-4c1e-9a10-0123456789ab';
const uuidUpper = uuidA.toUpperCase();
const form = (pairs: [string, string | File][]): FormData => {
  const fd = new FormData();
  pairs.forEach(([k, v]) => fd.append(k, v));
  return fd;
};
const file = (): File => new File(['contenido'], 'x.txt', { type: 'text/plain' });

describe('str', () => {
  test('devuelve la cadena recortada', () => {
    expect(str(form([['a', '  hola \n']]), 'a')).toBe('hola');
  });

  test('"" si la clave falta', () => {
    expect(str(form([]), 'a')).toBe('');
  });

  test('un File nunca pasa: "" (no su nombre ni su contenido)', () => {
    expect(str(form([['a', file()]]), 'a')).toBe('');
  });

  test('con la clave duplicada lee solo un valor, sin unirlos', () => {
    const out = str(form([['a', 'uno'], ['a', 'dos']]), 'a');
    expect(['uno', 'dos']).toContain(out);
  });

  test('conserva el texto tal cual (sin interpretar HTML ni recortar por dentro)', () => {
    expect(str(form([['a', '<b>x</b>  y']]), 'a')).toBe('<b>x</b>  y');
  });
});

describe('pickFields', () => {
  test('devuelve los permitidos en `values` y nada en `extra` cuando no sobra nada', () => {
    const { values, extra } = pickFields(form([['_action', 'remove'], ['product_id', uuidA]]), ['_action', 'product_id']);
    expect(values).toEqual({ _action: 'remove', product_id: uuidA });
    expect(extra).toEqual([]);
  });

  test('los valores se recortan como en str', () => {
    expect(pickFields(form([['a', '  1 ']]), ['a']).values.a).toBe('1');
  });

  test('una clave permitida ausente vale "" (o no existe), nunca undefined con texto', () => {
    const { values } = pickFields(form([]), ['a']);
    expect(values.a ?? '').toBe('');
  });

  test('toda clave no permitida va a `extra`', () => {
    const { values, extra } = pickFields(form([['a', '1'], ['card_number', '4242'], ['price', '1']]), ['a']);
    expect(values).toEqual({ a: '1' });
    expect([...extra].sort()).toEqual(['card_number', 'price']);
  });

  test('`extra` solo lleva los NOMBRES: ni un valor sobrante aparece en el resultado', () => {
    const secretish = 'valor-hostil-qa-7731';
    const result = pickFields(form([['a', '1'], ['extra_key', secretish]]), ['a']);
    expect(JSON.stringify(result)).not.toContain(secretish);
  });

  test('un File en una clave permitida se trata como extra y su valor no llega a `values`', () => {
    const { values, extra } = pickFields(form([['a', file()]]), ['a']);
    expect(values.a ?? '').toBe('');
    expect(extra).toContain('a');
    expect(JSON.stringify(values)).not.toContain('x.txt');
  });

  test('un File en una clave no permitida también va a `extra`', () => {
    const { extra } = pickFields(form([['avatar', file()]]), ['a']);
    expect(extra).toContain('avatar');
  });

  test('claves duplicadas no permitidas: siguen en `extra`', () => {
    const { extra } = pickFields(form([['x', '1'], ['x', '2']]), ['a']);
    expect(extra).toContain('x');
  });

  test('clave permitida duplicada: no rompe y el valor es uno de los enviados', () => {
    const { values } = pickFields(form([['a', 'uno'], ['a', 'dos']]), ['a']);
    expect(['uno', 'dos']).toContain(values.a);
  });

  test('contaminación de prototipo: __proto__, constructor y prototype van a `extra` y no tocan Object.prototype', () => {
    const { values, extra } = pickFields(
      form([['__proto__', '{"polluted":"1"}'], ['constructor', 'x'], ['prototype', 'y'], ['a', '1']]),
      ['a'],
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(values)).toEqual(['a']);
    expect(extra).toEqual(expect.arrayContaining(['__proto__', 'constructor', 'prototype']));
  });

  test('la lista permitida distingue mayúsculas: "Quantity" no es "quantity"', () => {
    const { values, extra } = pickFields(form([['Quantity', '2']]), ['quantity']);
    expect(Object.keys(values).filter((k) => (values[k] ?? '') !== '')).toEqual([]);
    expect(extra).toEqual(['Quantity']);
  });

  test('una lista permitida vacía deja todo en `extra`', () => {
    const { values, extra } = pickFields(form([['a', '1']]), []);
    expect(Object.keys(values)).toEqual([]);
    expect(extra).toEqual(['a']);
  });

  test('un formulario vacío no tiene extra', () => {
    expect(pickFields(form([]), ['a', 'b']).extra).toEqual([]);
  });
});

// Rangos y resultados con nombre (sin números sueltos en las tablas).
type Range = readonly [min: number, max: number];
const R_1_5: Range = [1, 5];
const R_0_5: Range = [0, 5];
const R_0_3: Range = [0, 3];
const R_1_20: Range = [1, 20];
const R_1_1000: Range = [1, 1000];
const R_1_9999: Range = [1, 9999];
const R_1_99999: Range = [1, 99999];
const R_NEG: Range = [-5, 5];
const FIVE = 5;
const TWENTY = 20;
const THOUSAND = 1000;
const NINE_999 = 9999;

describe('intIn', () => {
  test.each([
    ['05', R_1_5, FIVE],
    ['1', R_1_5, ONE],
    ['5', R_1_5, FIVE],
    ['0001', R_1_5, ONE],
    ['0', R_0_5, NONE],
    ['1000', R_1_1000, THOUSAND],
    ['9999', R_1_9999, NINE_999],
    ['20', R_1_20, TWENTY],
  ] as [string, Range, number][])('intIn(%j, %j) → %i', (raw, [min, max], expected) => {
    expect(intIn(raw, min, max)).toBe(expected);
  });

  test.each([
    ['6', R_1_5],
    ['0', R_1_5],
    ['1e1', R_1_20],
    ['', R_1_5],
    [' ', R_1_5],
    [' 1', R_1_5],
    ['1 ', R_1_5],
    ['1\n', R_1_5],
    ['\n1', R_1_5],
    ['-1', R_NEG],
    ['+1', R_1_5],
    ['1.0', R_1_5],
    ['1,5', R_1_5],
    ['0x2', R_1_5],
    ['NaN', R_1_5],
    ['Infinity', R_1_5],
    ['abc', R_1_5],
    ['١٢', R_1_20], // dígitos arábigo-índicos
    ['１', R_1_5], // dígito de ancho completo
    ['12345', R_1_99999], // más de 4 dígitos, aunque el rango lo admita
    ['00001', R_1_5], // 5 dígitos
    ['1; DROP TABLE orders', R_1_5],
    ['__proto__', R_1_5],
  ] as [string, Range][])('intIn(%j, %j) → null', (raw, [min, max]) => {
    expect(intIn(raw, min, max)).toBeNull();
  });

  test('el cero válido no se confunde con "sin valor"', () => {
    const [min, max] = R_0_3;
    const out = intIn('0', min, max);
    expect(out).not.toBeNull();
    expect(out).toBe(NONE);
  });
});

describe('flash', () => {
  const sp = (q: string): URLSearchParams => new URLSearchParams(q);

  test('devuelve el valor solo si está en la lista', () => {
    expect(flash(sp('deseos=guardado'), 'deseos', ['guardado', 'quitado'])).toBe('guardado');
  });

  test.each([
    ['clave ausente', ''],
    ['valor fuera de lista', 'deseos=otro'],
    ['valor vacío', 'deseos='],
    ['otra capitalización', 'deseos=Guardado'],
    ['con HTML', 'deseos=%3Cscript%3Ealert(1)%3C%2Fscript%3E'],
    ['prototipo', 'deseos=__proto__'],
    ['constructor', 'deseos=constructor'],
    ['con salto de línea', 'deseos=guardado%0D%0ASet-Cookie%3A%20x%3D1'],
  ])('null con %s', (_n, q) => {
    expect(flash(sp(q), 'deseos', ['guardado', 'quitado'])).toBeNull();
  });

  test('la lista vacía nunca devuelve nada', () => {
    expect(flash(sp('deseos=guardado'), 'deseos', [])).toBeNull();
  });

  test('con la clave repetida no devuelve algo fuera de la lista', () => {
    const out = flash(sp('deseos=otro&deseos=guardado'), 'deseos', ['guardado']);
    expect(out === null || out === 'guardado').toBe(true);
  });

  test('solo mira la clave pedida', () => {
    expect(flash(sp('quitado=guardado'), 'deseos', ['guardado'])).toBeNull();
  });
});

describe('flashUuid', () => {
  const sp = (v: string): URLSearchParams => new URLSearchParams({ agregado: v });

  test('un UUID válido se devuelve tal cual', () => {
    expect(flashUuid(sp(uuidA), 'agregado')).toBe(uuidA);
  });

  test('un UUID en mayúsculas es un UUID (como isUuid): si se devuelve, es el mismo valor salvo mayúsculas', () => {
    const out = flashUuid(sp(uuidUpper), 'agregado');
    expect(out === null ? '' : out.toLowerCase()).toBe(uuidA);
  });

  test.each([
    ['con espacios delante', ` ${uuidA}`],
    ['con espacios detrás', `${uuidA} `],
    ['con salto de línea', `${uuidA}\n`],
    ['sin guiones', uuidA.replaceAll('-', '')],
    ['recortado', uuidA.slice(NONE, -ONE)],
    ['con basura detrás', `${uuidA}/../x`],
    ['inyección', "' OR 1=1 --"],
    ['vacío', ''],
    ['//evil', '//evil.example'],
  ])('null con %s', (_n, v) => {
    expect(flashUuid(sp(v), 'agregado')).toBeNull();
  });

  test('clave ausente → null', () => {
    expect(flashUuid(new URLSearchParams(), 'agregado')).toBeNull();
  });
});

describe('safeNext (parámetros `next` y `volver`, RT-C3)', () => {
  test.each([
    ['//evil.example'],
    ['///evil.example'],
    ['/\\evil.example'],
    ['/\\x'],
    ['/a\\b'],
    ['https://evil.example'],
    ['javascript:alert(1)'],
    ['/carrito\nSet-Cookie: x=1'],
    ['/carrito\r\nX: y'],
    ['/carrito\u0000'],
    ['carrito'],
    [''],
  ])('%j → el valor de reserva', (raw) => {
    expect(safeNext(raw, '/cuenta')).toBe('/cuenta');
  });

  test.each([[null], [undefined]])('%j → el valor de reserva', (raw) => {
    expect(safeNext(raw, '/cuenta')).toBe('/cuenta');
  });

  test('una ruta interna con consulta se conserva', () => {
    expect(safeNext('/cuenta/pedidos?estado=por-pagar', '/')).toBe('/cuenta/pedidos?estado=por-pagar');
  });
});
