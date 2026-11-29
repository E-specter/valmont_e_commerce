// Ayudantes de T-202 (/admin/asistente): cuerpo sano de la guía de cuidado y un backend simulado de identity + admin/assistant. Sin red.
import { vi } from 'vitest';
import { ST } from './t142';
import { USER_ID, json, profile, type ProfileJson } from './t129';

export const ME_PATH = '/api/v1/identity/me';
export const GUIDE_PATH = '/api/v1/admin/assistant/care-guide';
export const BACKEND_MSG = 'MSG-DEL-BACKEND-QX';
export const HOSTILE = '</script><script>window.__pwn=1</script><img src=x onerror=alert(1)>';

export type Section = { key: string; title: string; body: string };
export type Guide = {
  available: boolean;
  version: string | null;
  reviewed_by: string | null;
  reviewed_on: string | null;
  sections: Section[];
  problem: null | 'empty' | 'invalid';
};

export const SECTIONS: Section[] = [
  { key: 'agua', title: 'Resistencia al agua', body: 'Primera línea del cuidado.\nSegunda línea, tras un salto de línea.' },
  { key: 'servicio', title: 'Servicio periódico', body: 'Lleva tu reloj a revisión cada cinco años.' },
];

/** Guía vigente de ejemplo (valores neutros; la fecha larga esperada es «28 de noviembre de 2026»). */
export const guide = (over: Partial<Guide> = {}): Guide => ({
  available: true,
  version: 'v1-demo',
  reviewed_by: 'Gerente de Prueba',
  reviewed_on: '2026-11-28',
  sections: SECTIONS,
  problem: null,
  ...over,
});

export const pending = (problem: 'empty' | 'invalid'): Guide =>
  guide({ available: false, version: null, reviewed_by: null, reviewed_on: null, sections: [], problem });

export const apiError = (status: number, code: string): Response => json({ error: { code, message: BACKEND_MSG, details: null } }, status);

export type Seen = { method: string; url: URL; auth: string | null };
type Options = { role?: unknown; me?: () => Response | Promise<Response>; guide?: (s: Seen) => Response | Promise<Response> };

/** `fetch` falso: /identity/me con el rol dado (por defecto admin) y la guía con su manejador (por defecto, la guía vigente). */
export function installAssistantBackend(opts: Options = {}) {
  const calls: Seen[] = [];
  const meBody: Omit<ProfileJson, 'role'> & { role: unknown } = { ...profile({ user_id: USER_ID }), role: 'role' in opts ? opts.role : 'admin' };
  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const seen: Seen = { method: init?.method ?? 'GET', url, auth: new Headers(init?.headers).get('authorization') };
    calls.push(seen);
    if (url.pathname === ME_PATH) return opts.me ? opts.me() : json(meBody);
    if (url.pathname === GUIDE_PATH) return opts.guide ? opts.guide(seen) : json(guide());
    return apiError(ST.NOT_FOUND, 'not_found');
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    fetchMock,
    guideCalls: (): Seen[] => calls.filter((c) => c.url.pathname === GUIDE_PATH),
    others: (): Seen[] => calls.filter((c) => c.url.pathname !== ME_PATH && c.url.pathname !== GUIDE_PATH),
  };
}
