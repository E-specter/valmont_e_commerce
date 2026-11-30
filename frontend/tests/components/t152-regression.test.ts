import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import Availability from '../../src/components/ui/Availability.astro';
import Badge from '../../src/components/ui/Badge.astro';
import Button from '../../src/components/ui/Button.astro';
import Card from '../../src/components/ui/Card.astro';
import DefinitionList from '../../src/components/ui/DefinitionList.astro';
import EmptyState from '../../src/components/ui/EmptyState.astro';
import Icon from '../../src/components/ui/Icon.astro';
import IconButton from '../../src/components/ui/IconButton.astro';
import Notice from '../../src/components/ui/Notice.astro';
import Price from '../../src/components/ui/Price.astro';
import TextLink from '../../src/components/ui/TextLink.astro';
import { ICONS } from '../../src/components/ui/icons';
import AvailabilityBefore from '../helpers/fixtures/before-t152/Availability.astro';
import BadgeBefore from '../helpers/fixtures/before-t152/Badge.astro';
import ButtonBefore from '../helpers/fixtures/before-t152/Button.astro';
import CardBefore from '../helpers/fixtures/before-t152/Card.astro';
import DefinitionListBefore from '../helpers/fixtures/before-t152/DefinitionList.astro';
import EmptyStateBefore from '../helpers/fixtures/before-t152/EmptyState.astro';
import IconBefore from '../helpers/fixtures/before-t152/Icon.astro';
import IconButtonBefore from '../helpers/fixtures/before-t152/IconButton.astro';
import NoticeBefore from '../helpers/fixtures/before-t152/Notice.astro';
import PriceBefore from '../helpers/fixtures/before-t152/Price.astro';
import TextLinkBefore from '../helpers/fixtures/before-t152/TextLink.astro';
import { ICONS as ICONS_BEFORE } from '../helpers/fixtures/before-t152/icons';
import { FRONTEND } from '../helpers/css';
import { renderAstro } from '../helpers/render';

// T-152 · RIESGO PRINCIPAL: añadir `Stepper` y `QuantityStepper` (y los componentes de cart/ y orders/) no cambia el HTML de los
// `ui/` existentes. Los fixtures `before-t152/*` son copias EXACTAS de `frontend/src/components/ui/*` en main e1af234
// (solo cambia la ruta de `lib/format` en Price). Se compara el marcado, no los estilos.
const MONEY = (amount: number) => ({ amount, currency: 'PEN' });
const PRICE = 1_250_000;
const FRACTION = 1_062_550;
const DISCOUNT = 250_000;
const LEAD_DAYS = 45;
// Acepta ` data-astro-cid-abc123` y ` data-astro-cid-abc123="x"`; rechaza `data-tone="light"`.
const CID_ATTR = / data-astro-cid-\w+(="[^"]*")?/g;
// Acepta la clase de ámbito ` astro-abc123`; rechaza `astro` suelto.
const CID_CLASS = /\s?astro-[a-z0-9]+/g;
// Acepta un bloque `<style>…</style>` completo, incluso con saltos de línea.
const STYLE_BLOCK = /<style[\s\S]*?<\/style>/g;
const WHITESPACE_RUN = /\s+/g;
const normalize = (html: string): string => html.replace(STYLE_BLOCK, '').replace(CID_ATTR, '').replace(CID_CLASS, '').replace(WHITESPACE_RUN, ' ').trim();

type Component = Parameters<typeof renderAstro>[0];
type Props = Record<string, unknown>;
type Slots = Record<string, string>;
type Case = [name: string, props: Props, slots?: Slots];
const render = (c: Component, props: Props, slots: Slots = {}): Promise<string> => renderAstro(c, { props, slots });

const SUITES: [name: string, now: Component, before: Component, cases: Case[]][] = [
  ['Card', Card, CardBefore, [
    ['por defecto', {}, { default: '<p>x</p>' }],
    ['article, forest, relleno lg', { as: 'article', tone: 'forest', padding: 'lg' }, { default: 'x' }],
    ['borde suave y clase', { outline: 'soft', class: 'extra', id: 'c1' }, { default: 'x' }],
  ]],
  ['Price', Price, PriceBefore, [
    ['entero', { price: MONEY(PRICE) }],
    ['con céntimos', { price: MONEY(FRACTION), size: 'lg' }],
    ['con promoción', { price: MONEY(PRICE - DISCOUNT), originalPrice: MONEY(PRICE), discountAmount: MONEY(DISCOUNT), align: 'end' }],
  ]],
  ['DefinitionList', DefinitionList, DefinitionListBefore, [
    ['apilada', { items: [{ term: 'Método', description: 'Envío a domicilio' }] }],
    ['filas en dos columnas', { items: [{ term: 'A', description: 'a' }, { term: 'B', description: 'b' }], variant: 'rows', columns: 2 }],
  ]],
  ['Icon', Icon, IconBefore, [
    ['decorativo', { name: 'check' }],
    ['con etiqueta y tamaño', { name: 'lock', size: 24, label: 'Seguro' }],
    ['plus y minus (los usa QuantityStepper)', { name: 'plus', size: 16 }],
    ['trash', { name: 'trash' }],
  ]],
  ['IconButton', IconButton, IconButtonBefore, [
    ['botón', { icon: 'minus', label: 'Disminuir' }],
    ['submit con nombre y valor', { icon: 'plus', label: 'Aumentar', type: 'submit', name: 'quantity', value: '3' }],
    ['enlace deshabilitado', { icon: 'trash', label: 'Quitar', href: '/x', disabled: true }],
    ['pulsado', { icon: 'heart', label: 'Guardar', pressed: true, variant: 'plain', size: 32 }],
  ]],
  ['Notice', Notice, NoticeBefore, [
    ['info', {}, { default: '<p>Mensaje</p>' }],
    ['warning con título y acciones', { tone: 'warning', title: 'Ojo' }, { default: 'Cuidado', actions: '<a href="/r">Reintentar</a>' }],
    ['success', { tone: 'success' }, { default: 'Hecho' }],
  ]],
  ['Button', Button, ButtonBefore, [
    ['primario', {}, { default: 'Ir al pago' }],
    ['enlace', { href: '/checkout' }, { default: 'Ir al pago' }],
    ['enlace deshabilitado', { href: '/checkout', disabled: true }, { default: 'Ir al pago' }],
    ['submit ancho completo', { type: 'submit', fullWidth: true }, { default: 'Confirmar pedido' }],
  ]],
  ['TextLink', TextLink, TextLinkBefore, [
    ['simple', { href: '/relojes' }, { default: 'Seguir comprando' }],
    ['con flecha', { href: '/relojes', arrow: true }, { default: 'Ver' }],
  ]],
  ['Badge', Badge, BadgeBefore, [
    ['estado', {}, { default: 'Pagado' }],
    ['tono forest', { tone: 'forest' }, { default: 'Entregado' }],
  ]],
  ['EmptyState', EmptyState, EmptyStateBefore, [
    ['básico', { title: 'Tu carrito está vacío' }],
    ['con descripción e icono', { title: 'Vacío', description: 'Nada aún', icon: 'lock', headingLevel: 3 }],
  ]],
  ['Availability', Availability, AvailabilityBefore, [
    ['en stock', { availability: { status: 'in_stock', lead_time_days: null } }],
    ['bajo pedido', { availability: { status: 'on_request', lead_time_days: LEAD_DAYS } }],
  ]],
];

describe.each(SUITES)('%s: el HTML no cambia', (_name, now, before, cases) => {
  test.each(cases)('%s', async (_case, props, slots) => {
    expect(normalize(await render(now, props, slots))).toBe(normalize(await render(before, props, slots)));
  });
});

describe('icons.ts: no se edita en este paquete', () => {
  // T-235 añade solo `pause` (botón de pausa del arte de acceso, WCAG 2.2.2); el resto sigue idéntico al de main.
  test('el mapa de iconos es idéntico al de main salvo `pause` (T-235): ni otro añadido ni uno cambiado', () => {
    const { pause, ...rest } = ICONS as Record<string, unknown>;
    expect(pause).toEqual(['M6 4h4v16H6z', 'M14 4h4v16h-4z']);
    expect(rest).toEqual(ICONS_BEFORE);
  });

  test('siguen estando los iconos que usan los componentes nuevos', () => {
    ['plus', 'minus', 'check', 'lock', 'trash'].forEach((name) => expect(Object.keys(ICONS)).toContain(name));
  });
});

describe('ui/: el conjunto de archivos', () => {
  const FIXTURES = join(FRONTEND, 'tests/helpers/fixtures/before-t152');
  const UI = join(FRONTEND, 'src/components/ui');
  const NEW_IN_T152 = ['QuantityStepper.astro', 'Stepper.astro'];

  test('solo se añaden Stepper y QuantityStepper; ningún otro archivo de ui/ aparece ni desaparece', () => {
    const before = readdirSync(FIXTURES).sort();
    const now = readdirSync(UI).sort();
    expect(now.filter((f) => !before.includes(f)).sort()).toEqual(NEW_IN_T152);
    expect(before.filter((f) => !now.includes(f))).toEqual([]);
  });
});
