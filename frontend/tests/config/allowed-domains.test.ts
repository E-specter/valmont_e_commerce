import { spawnSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import { allowedDomainsFrom } from '../../config/allowed-domains.mjs';
import { FRONTEND } from '../helpers/css';

// T-018h · security.allowedDomains de Astro a partir de PUBLIC_URL (deploy/.env).
describe('allowedDomainsFrom', () => {
  test.each([undefined, '', '   '])('sin dominio (%j) devuelve []', (value) => {
    expect(allowedDomainsFrom(value)).toEqual([]);
  });

  test('https con puerto no estándar incluye el puerto', () => {
    expect(allowedDomainsFrom('https://localhost:18443')).toEqual([{ protocol: 'https', hostname: 'localhost', port: '18443' }]);
  });

  test('https sin puerto no incluye la clave port', () => {
    const [pattern] = allowedDomainsFrom('https://valmont.pe');
    expect(pattern).toEqual({ protocol: 'https', hostname: 'valmont.pe' });
    expect('port' in pattern).toBe(false);
  });

  test('el 443 explícito equivale a ninguno (sin port)', () => {
    const [pattern] = allowedDomainsFrom('https://valmont.pe:443');
    expect(pattern).toEqual({ protocol: 'https', hostname: 'valmont.pe' });
    expect('port' in pattern).toBe(false);
  });

  test('ignora espacios alrededor, una barra final y una ruta', () => {
    expect(allowedDomainsFrom('  https://valmont.pe/  ')).toEqual([{ protocol: 'https', hostname: 'valmont.pe' }]);
    expect(allowedDomainsFrom('https://valmont.pe/tienda')).toEqual([{ protocol: 'https', hostname: 'valmont.pe' }]);
  });

  test('el hostname sale en minúsculas', () => {
    expect(allowedDomainsFrom('https://VALMONT.pe')).toEqual([{ protocol: 'https', hostname: 'valmont.pe' }]);
  });

  test('devuelve exactamente un patrón', () => {
    expect(allowedDomainsFrom('https://valmont.pe')).toHaveLength(1);
  });

  test.each(['http://x', 'http://localhost:4321', 'ftp://valmont.pe'])('el esquema no https (%s) lanza error', (value) => {
    expect(() => allowedDomainsFrom(value)).toThrow('https');
  });

  test.each(['nada', 'valmont.pe', '://x', 'https://'])('una URL inválida (%s) lanza error claro', (value) => {
    expect(() => allowedDomainsFrom(value)).toThrow('SITE_URL');
  });
});

// El build real debe fallar con un mensaje claro: la configuración se evalúa al cargar astro.config.mjs.
describe('astro.config.mjs con SITE_URL', () => {
  const load = (publicUrl: string) =>
    spawnSync(
      process.execPath,
      ['--input-type=module', '-e', "const m = await import('./astro.config.mjs'); console.log(JSON.stringify(m.default.security))"],
      { cwd: FRONTEND, env: { ...process.env, SITE_URL: publicUrl }, encoding: 'utf8' },
    );

  test('SITE_URL=http://x aborta con el motivo en stderr (SITE_URL)', () => {
    const r = load('http://x');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('SITE_URL (PUBLIC_URL de deploy/.env) debe usar https');
  });

  test('SITE_URL=https://localhost:18443 se graba en security.allowedDomains', () => {
    const r = load('https://localhost:18443');
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ allowedDomains: [{ protocol: 'https', hostname: 'localhost', port: '18443' }] });
  });

  test('SITE_URL vacío deja allowedDomains en []', () => {
    const r = load('');
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ allowedDomains: [] });
  });
});
