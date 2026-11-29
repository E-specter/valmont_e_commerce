import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import * as api from '../../src/lib/api/admin-promotions';
import { PROMOTION_SCOPES, PROMOTION_STATUSES } from '../../src/lib/admin/promotions';
import { cleanQuery, recorder } from '../helpers/t144';
import { CATEGORY_ID, ENDS_UTC, PRODUCT_A, PROMO_ID, promoDetail, promoPage, STARTS_UTC } from '../helpers/t213';
import { fnNamed, fromSchema, fromType, keysOf, requiredOf, typeNamed, type J, type Obj, type Spec } from '../helpers/t213-shape';

// T-213 · contrato: tipos y llamadas de lib/api/admin-promotions.ts frente al OpenAPI de /api/v1/promotions/admin/* (api-contract-review §6).
//   - Siempre contra una copia recortada: tests/helpers/fixtures/openapi-promotions.json (leída de create_app().openapi() en 5f114c2).
//   - Además, contra http://127.0.0.1:8000/openapi.json si el backend está levantado.
const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE: Spec = JSON.parse(readFileSync(join(HERE, '../helpers/fixtures/openapi-promotions.json'), 'utf8'));
const LIVE_URL = 'http://127.0.0.1:8000/openapi.json';
const LIVE_TIMEOUT_MS = 3000;
const RELATIVE = '/promotions/admin';
const PREFIX = `/api/v1${RELATIVE}`;
const FILE = 'admin-promotions.ts';
const MAX_PAGE_SIZE = 48;
const MAX_PAGE = 1000;
const MAX_IDS = 100;
const CENTS = 20000;
const MAX_NAME = 120;
const PAGE_TWO = 2;

// Las respuestas deben tener la forma válida: los clientes rechazan el resto (t213-promotions-shape).
const validReply = (req: { method: string; path: string }) => (req.method === 'GET' && req.path.endsWith('/promotions') ? promoPage() : promoDetail());

const live: Spec | null = await fetch(LIVE_URL, { signal: AbortSignal.timeout(LIVE_TIMEOUT_MS) })
  .then((r) => (r.ok ? r.json() : null))
  .catch(() => null);

const suites: [string, Spec][] = [['fixture (copia de /openapi.json, 2026-11-29)', FIXTURE]];
if (live) suites.push(['OpenAPI en vivo (127.0.0.1:8000)', live]);

const schemaRef = (n: string) => ({ $ref: `#/components/schemas/${n}` });
const CATEGORY_REF = 'valmont__modules__promotions__adapters__admin_http__CategoryRefOut';

describe.each(suites)('contrato de promociones frente a %s', (_label, spec) => {
  const op = (path: string, method: string) => spec.paths[`${PREFIX}${path}`][method];
  const resolve = (s: J): J => (s.$ref ? spec.components.schemas[s.$ref.split('/').pop() as string] : s);
  const schemaKeys = (s: J): string[] => Object.keys(resolve(s).properties).sort();
  const schemaRequired = (s: J): string[] => [...(resolve(s).required ?? [])].sort();
  const body = (path: string, method: string): J => op(path, method).requestBody.content['application/json'].schema;
  const okSchema = (path: string, method: string): J => {
    const r = op(path, method).responses;
    return (r['200'] ?? r['201']).content['application/json'].schema;
  };
  const queryParams = (): J[] => op('/promotions', 'get').parameters.filter((p: J) => p.in === 'query');

  const ONE = '/promotions/{promotion_id}';

  // --- las seis operaciones existen con el método y las respuestas documentadas ---------------
  test.each([
    ['/promotions', 'get'],
    ['/promotions', 'post'],
    [ONE, 'get'],
    [ONE, 'patch'],
    [`${ONE}/activate`, 'post'],
    [`${ONE}/deactivate`, 'post'],
  ])('%s %s existe y documenta 401 y 403 (solo administración)', (path, method) => {
    const operation = op(path, method);
    expect(operation, `${method} ${path}`).toBeDefined();
    expect(operation.responses['401']).toBeDefined();
    expect(operation.responses['403']).toBeDefined();
    expect(operation.responses['422']).toBeDefined();
  });

  test('las rutas con id documentan 404; el alta responde 201', () => {
    [ONE, `${ONE}/activate`, `${ONE}/deactivate`].forEach((p) => {
      const methods = p === ONE ? ['get', 'patch'] : ['post'];
      methods.forEach((m) => expect(op(p, m).responses['404'], `${m} ${p}`).toBeDefined());
    });
    expect(op('/promotions', 'post').responses['201']).toBeDefined();
  });

  test('no hay otras operaciones: ni DELETE ni PUT (las promociones no se borran, R8)', () => {
    const all = Object.entries(spec.paths).filter(([p]) => p.startsWith(PREFIX));
    expect(all.flatMap(([, ops]) => Object.keys(ops)).sort()).toEqual(['get', 'get', 'patch', 'post', 'post', 'post']);
  });

  // --- tipos de respuesta -----------------------------------------------------------------
  test.each([
    ['PromotionKind', 'PromotionKind'],
    ['PromotionScope', 'PromotionScope'],
    ['PromotionStatus', 'PromotionStatus'],
    ['PromotionCategoryRef', CATEGORY_REF],
    ['PromotionSummary', 'PromotionSummaryOut'],
    ['PromotionProduct', 'PromotionProductOut'],
    ['PromotionDetail', 'PromotionDetailOut'],
  ])('tipo %s ≡ esquema %s (campos, obligatoriedad, nulabilidad, tipos y enums)', (tsName, schemaName) => {
    expect(fromType(FILE, typeNamed(FILE, tsName))).toEqual(fromSchema(spec, schemaRef(schemaName)));
  });

  test('los campos anulables del contrato siguen siendo anulables y obligatorios (no se estrechan)', () => {
    const summary = fromType(FILE, typeNamed(FILE, 'PromotionSummary')) as Obj;
    ['percent_off', 'amount_off', 'category'].forEach((f) => {
      expect(summary.props[f].shape.nullable, f).toBe(true);
      expect(summary.props[f].required, f).toBe(true);
    });
  });

  // --- funciones: lo que devuelve cada una -------------------------------------------------
  test.each([
    ['listPromotions', '/promotions', 'get'],
    ['getPromotion', ONE, 'get'],
    ['createPromotion', '/promotions', 'post'],
    ['updatePromotion', ONE, 'patch'],
    ['activatePromotion', `${ONE}/activate`, 'post'],
    ['deactivatePromotion', `${ONE}/deactivate`, 'post'],
  ])('%s devuelve lo que declara el 200/201 de %s %s', (fn, path, method) => {
    expect(fnNamed(FILE, fn).awaited).toEqual(fromSchema(spec, okSchema(path, method)));
  });

  // --- consulta del listado ----------------------------------------------------------------
  test('listPromotions: sus parámetros de consulta son exactamente los del OpenAPI, todos opcionales', () => {
    const q = fnNamed(FILE, 'listPromotions').param(1);
    expect(keysOf(q)).toEqual(queryParams().map((p) => p.name as string).sort());
    expect(keysOf(q)).toEqual(['page', 'page_size', 'scope', 'status']);
    expect(requiredOf(q)).toEqual([]);
    expect(queryParams().every((p) => !p.required)).toBe(true);
  });

  test('límites de la consulta: page 1…1000, page_size 1…48', () => {
    const by = Object.fromEntries(queryParams().map((p) => [p.name, p.schema]));
    expect(by.page).toMatchObject({ minimum: 1, maximum: MAX_PAGE });
    expect(by.page_size).toMatchObject({ minimum: 1, maximum: MAX_PAGE_SIZE });
  });

  test('status y scope del OpenAPI ≡ PROMOTION_STATUSES y PROMOTION_SCOPES', () => {
    const enumOf = (name: string) => [...(resolve(queryParams().find((p) => p.name === name)!.schema.anyOf[0]).enum as string[])].sort();
    expect(enumOf('status')).toEqual([...PROMOTION_STATUSES].sort());
    expect(enumOf('scope')).toEqual([...PROMOTION_SCOPES].sort());
  });

  // --- cuerpos -----------------------------------------------------------------------------
  test('PromotionInput ≡ PromotionIn y PromotionPatch ≡ PromotionUpdateIn (mismas claves y obligatoriedad)', () => {
    const input = fromType(FILE, typeNamed(FILE, 'PromotionInput'));
    const patch = fromType(FILE, typeNamed(FILE, 'PromotionPatch'));
    expect(keysOf(input)).toEqual(schemaKeys(body('/promotions', 'post')));
    expect(requiredOf(input)).toEqual(schemaRequired(body('/promotions', 'post')));
    expect(keysOf(patch)).toEqual(schemaKeys(body(ONE, 'patch')));
    expect(requiredOf(patch)).toEqual([]);
    expect(schemaRequired(body(ONE, 'patch'))).toEqual([]);
  });

  test('H-P4: el servidor admite `null` explícito en los cuatro valores opcionales, en el alta y en el PATCH', () => {
    const nullable = ['amount_off', 'category_id', 'percent_off', 'product_ids'];
    [body('/promotions', 'post'), body(ONE, 'patch')].forEach((schema) => {
      const shape = fromSchema(spec, schema) as Obj;
      expect(Object.entries(shape.props).filter(([, p]) => p.shape.nullable).map(([k]) => k).sort()).toEqual(nullable);
    });
    const input = fromType(FILE, typeNamed(FILE, 'PromotionInput')) as Obj;
    nullable.forEach((f) => expect(input.props[f].shape.nullable, f).toBe(true));
  });

  test('el cuerpo no admite claves extra (additionalProperties: false) y name se limita a 120', () => {
    expect(resolve(body('/promotions', 'post')).additionalProperties).toBe(false);
    expect(resolve(body(ONE, 'patch')).additionalProperties).toBe(false);
    expect(resolve(body('/promotions', 'post')).properties.name.maxLength).toBe(MAX_NAME);
    expect(resolve(body('/promotions', 'post')).properties.product_ids.anyOf[0].maxItems).toBe(MAX_IDS);
  });

  test('amount_off es Money: entero en céntimos y PEN', () => {
    const money = fromSchema(spec, schemaRef('Money-Input')) as Obj;
    expect(money.props.amount.shape.kind).toBe('number');
    expect(resolve(schemaRef('Money-Input')).properties.currency.const).toBe('PEN');
  });

  // --- lo que cada función envía realmente --------------------------------------------------------
  type Call = [string, (t: ReturnType<typeof recorder>['transport']) => Promise<unknown>, string, string];
  const INPUT: api.PromotionInput = {
    name: 'Clásicos',
    kind: 'fixed_amount',
    percent_off: null,
    amount_off: { amount: CENTS, currency: 'PEN' },
    scope: 'category',
    product_ids: null,
    category_id: CATEGORY_ID,
    starts_at: STARTS_UTC,
    ends_at: ENDS_UTC,
  };
  const calls: Call[] = [
    ['listPromotions', (t) => api.listPromotions(t, { status: 'active', scope: 'products', page: PAGE_TWO, page_size: MAX_PAGE_SIZE }), 'get', '/promotions'],
    ['getPromotion', (t) => api.getPromotion(t, PROMO_ID), 'get', ONE],
    ['createPromotion', (t) => api.createPromotion(t, INPUT), 'post', '/promotions'],
    ['updatePromotion', (t) => api.updatePromotion(t, PROMO_ID, { name: 'x' }), 'patch', ONE],
    ['activatePromotion', (t) => api.activatePromotion(t, PROMO_ID), 'post', `${ONE}/activate`],
    ['deactivatePromotion', (t) => api.deactivatePromotion(t, PROMO_ID), 'post', `${ONE}/deactivate`],
  ];

  test.each(calls)('%s envía el método y la ruta que declara el OpenAPI y solo parámetros declarados', async (_fn, run, method, template) => {
    const { transport, last } = recorder(validReply);
    await run(transport);
    const sent = last();
    expect(sent.method.toLowerCase()).toBe(method);
    expect(sent.path.replace(PROMO_ID, '{promotion_id}')).toBe(`${RELATIVE}${template}`);
    const declared = (op(template, method).parameters ?? []).filter((p: J) => p.in === 'query').map((p: J) => p.name);
    expect(Object.keys(cleanQuery(sent.query)).filter((k) => !declared.includes(k))).toEqual([]);
  });

  test('las claves del cuerpo enviado existen en el esquema y se incluyen las obligatorias', async () => {
    const check = async (run: (t: ReturnType<typeof recorder>['transport']) => Promise<unknown>, path: string, method: string) => {
      const { transport, last } = recorder(validReply);
      await run(transport);
      const schema = body(path, method);
      const sent = JSON.parse(JSON.stringify(last().body)) as Record<string, unknown>;
      expect(Object.keys(sent).filter((k) => !schemaKeys(schema).includes(k))).toEqual([]);
      expect(schemaRequired(schema).filter((k) => !(k in sent))).toEqual([]);
    };
    await check((t) => api.createPromotion(t, INPUT), '/promotions', 'post');
    await check((t) => api.updatePromotion(t, PROMO_ID, { scope: 'products', product_ids: [PRODUCT_A], category_id: null }), ONE, 'patch');
  });

  test('activate y deactivate no declaran cuerpo', () => {
    expect(op(`${ONE}/activate`, 'post').requestBody).toBeUndefined();
    expect(op(`${ONE}/deactivate`, 'post').requestBody).toBeUndefined();
  });

  test('ninguna operación declara cabecera de idempotencia (solo los pagos la exigen)', () => {
    const headers = Object.entries(spec.paths)
      .filter(([p]) => p.startsWith(PREFIX))
      .flatMap(([, ops]) => Object.values<J>(ops).flatMap((o) => (o.parameters ?? []).filter((p: J) => p.in === 'header')));
    expect(headers).toEqual([]);
  });

  test('el cuerpo del alta no trae identidad ni estado: el servidor los calcula (RN-09, R9)', () => {
    const keys = schemaKeys(body('/promotions', 'post'));
    expect(['id', 'user_id', 'actor_id', 'status', 'is_active', 'product_count', 'created_at'].filter((k) => keys.includes(k))).toEqual([]);
  });
});
