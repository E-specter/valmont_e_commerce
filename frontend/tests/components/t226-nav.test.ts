import { describe, expect, test } from 'vitest';
import AdminLayout from '../../src/layouts/AdminLayout.astro';
import { ADMIN_NAV } from '../../src/lib/admin/nav';
import { renderDocument } from '../helpers/render';
import { text } from '../helpers/ui';

// T-226d y T-226f · «Clientes» y «Auditoría» salen de «Pronto» (D-B1, RT-CA4): solo cambia `enabled` de esas dos entradas, en el menú de
// escritorio y en el móvil. Las demás entradas no cambian.
const NINE = 9;
const ONE = 1;
const SECTIONS = ['panel', 'pedidos', 'productos', 'inventario', 'promociones', 'reportes', 'asistente', 'clientes', 'auditoria'];
const HREFS = ['/admin', '/admin/pedidos', '/admin/productos', '/admin/inventario', '/admin/promociones', '/admin/reportes', '/admin/asistente', '/admin/clientes', '/admin/auditoria'];
const layout = (section: string, title: string) => renderDocument(AdminLayout, { props: { title, section, userName: 'Ana Torres' }, slots: { default: '<p>Contenido</p>' } });

describe('nav.ts · Clientes y Auditoría habilitados', () => {
  test('las nueve entradas, en su orden y con su destino, todas habilitadas', () => {
    expect(ADMIN_NAV.map((e) => e.section)).toEqual(SECTIONS);
    expect(ADMIN_NAV.map((e) => e.href)).toEqual(HREFS);
    expect(ADMIN_NAV).toHaveLength(NINE);
    expect(ADMIN_NAV.filter((e) => !e.enabled).map((e) => e.section)).toEqual([]);
  });

  test('«Clientes» y «Auditoría» conservan etiqueta e icono; solo cambia enabled', () => {
    expect(ADMIN_NAV.find((e) => e.section === 'clientes')).toMatchObject({ label: 'Clientes', href: '/admin/clientes', icon: 'users', enabled: true });
    expect(ADMIN_NAV.find((e) => e.section === 'auditoria')).toMatchObject({ label: 'Auditoría', href: '/admin/auditoria', icon: 'shield', enabled: true });
  });
});

describe('AdminLayout · el menú no dice «Pronto» en ninguna entrada', () => {
  test('ninguna entrada está deshabilitada ni lleva «Pronto»; las nueve son enlaces', async () => {
    const doc = await layout('panel', 'Panel');
    const navs = [...doc.querySelectorAll('nav[aria-label="Administración"]')];
    expect(navs.length).toBeGreaterThanOrEqual(ONE);
    navs.forEach((nav) => {
      expect(nav.querySelectorAll('[aria-disabled="true"]')).toHaveLength(0);
      expect(text(nav)).not.toContain('Pronto');
      expect([...nav.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).toEqual(HREFS);
    });
  });

  test.each([
    ['clientes', 'Clientes', '/admin/clientes'],
    ['auditoria', 'Auditoría', '/admin/auditoria'],
  ])('section="%s": «%s» es el único enlace actual (aria-current="page") en todos los menús', async (section, label, href) => {
    const doc = await layout(section, label);
    const navs = [...doc.querySelectorAll('nav[aria-label="Administración"]')];
    expect(navs.length).toBeGreaterThanOrEqual(ONE);
    navs.forEach((nav) => {
      const current = [...nav.querySelectorAll('[aria-current="page"]')];
      expect(current).toHaveLength(ONE);
      expect(current[0].tagName).toBe('A');
      expect(current[0].getAttribute('href')).toBe(href);
      expect(text(current[0])).toContain(label);
    });
  });
});
