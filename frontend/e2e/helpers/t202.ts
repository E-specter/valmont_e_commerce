// Soporte E2E de T-202: una API SIMULADA de identity + admin/assistant (el endpoint de T-201 aún no está integrado en `main`)
// y el servidor de producción de Astro apuntando a ella (`startSite` de T-167). La sesión es REAL (Supabase local); el rol lo
// declara el stub según el token del usuario. Datos ficticios (sin PII). Requiere `npm run build` previo.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export { startSite, type Site } from './t167';

const LOOPBACK = '127.0.0.1';
const OK = 200;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const UNAVAILABLE = 503;

export const HOSTILE = 'Texto </script><script>window.__pwn=1</script><img src=x onerror=window.__pwn=2>';
const REPEAT = 3;
export const LONG_WORD = 'ParaCuidarElMovimientoMecanicoSinInterrupcionesNiAtajosDeNingunTipoCadaCincoAnosEnUnTallerAutorizadoValmont'.repeat(REPEAT);

export type Mode = 'ok' | 'empty' | 'invalid' | 'hostile' | 'long' | 'unauth' | 'forbidden' | 'unavailable' | 'network' | 'bad-shape';
export type Hit = { path: string; auth: string | null };
export type Stub = {
  origin: string;
  setMode(mode: Mode): void;
  /** token → rol que devuelve /identity/me */
  roles: Map<string, 'admin' | 'customer'>;
  hits: Hit[];
  guideHits(): Hit[];
  close(): Promise<void>;
};

const section = (key: string, title: string, body: string) => ({ key, title, body });
// Acepta "Bearer abc" y deja "abc"; rechaza "abc" sin prefijo (no cambia).
// https://regex101.com/?regex=%5EBearer%20&testString=Bearer%20abc
const BEARER_PREFIX = /^Bearer /;
const GUIDE_PATH = '/admin/assistant/care-guide';
const base = {
  available: true,
  version: 'v1-e2e',
  reviewed_by: 'Gerente de Prueba',
  reviewed_on: '2026-11-28',
  problem: null,
  sections: [
    section('agua', 'Resistencia al agua', 'Primera línea.\nSegunda línea tras un salto.'),
    section('servicio', 'Servicio periódico', 'Revisión cada cinco años.'),
  ],
};

const bodyFor = (mode: Mode): unknown => {
  if (mode === 'empty') return { ...base, available: false, version: null, reviewed_by: null, reviewed_on: null, sections: [], problem: 'empty' };
  if (mode === 'invalid') return { ...base, available: false, version: null, reviewed_by: null, reviewed_on: null, sections: [], problem: 'invalid' };
  if (mode === 'hostile') return { ...base, version: HOSTILE, reviewed_by: HOSTILE, sections: [section('h', HOSTILE, HOSTILE)] };
  if (mode === 'long') return { ...base, version: LONG_WORD, reviewed_by: LONG_WORD, sections: [section('l', LONG_WORD, LONG_WORD)] };
  if (mode === 'bad-shape') return { unexpected: true };
  return base;
};

const profile = (role: string) => ({
  user_id: '3f1c2a9e-5b7d-4c1e-9a10-0123456789ab',
  role,
  full_name: 'Admin QA',
  phone: null,
  birth_date: null,
  preferences: {},
  privacy_version: null,
  privacy_accepted_at: null,
  marketing_opt_in: false,
  created_at: '2026-10-26T19:58:00Z',
  updated_at: '2026-10-26T20:00:00Z',
});

const err = (status: number, code: string) => ({ status, body: { error: { code, message: 'MSG-DEL-BACKEND-QX', details: null } } });

export async function startStub(): Promise<Stub> {
  let mode: Mode = 'ok';
  const hits: Hit[] = [];
  const roles = new Map<string, 'admin' | 'customer'>();
  const reply = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', `http://${LOOPBACK}`);
    const auth = req.headers.authorization ?? null;
    const path = url.pathname.replace('/api/v1', '');
    hits.push({ path, auth });
    const token = (auth ?? '').replace(BEARER_PREFIX, '');
    if (path === '/identity/me') {
      const role = roles.get(token);
      return role ? reply(res, OK, profile(role)) : reply(res, UNAUTHORIZED, err(UNAUTHORIZED, 'unauthenticated').body);
    }
    if (path !== GUIDE_PATH) return reply(res, NOT_FOUND, err(NOT_FOUND, 'not_found').body);
    if (roles.get(token) !== 'admin') return reply(res, FORBIDDEN, err(FORBIDDEN, 'forbidden').body);
    if (mode === 'unauth') return reply(res, UNAUTHORIZED, err(UNAUTHORIZED, 'unauthenticated').body);
    if (mode === 'forbidden') return reply(res, FORBIDDEN, err(FORBIDDEN, 'forbidden').body);
    if (mode === 'unavailable') return reply(res, UNAVAILABLE, err(UNAVAILABLE, 'unavailable').body);
    if (mode === 'network') return void req.socket.destroy();
    return reply(res, OK, bodyFor(mode));
  });
  await new Promise<void>((ok) => server.listen(0, LOOPBACK, ok));
  const { port } = server.address() as { port: number };
  return {
    origin: `http://${LOOPBACK}:${port}`,
    setMode: (m) => void (mode = m),
    roles,
    hits,
    guideHits: () => hits.filter((h) => h.path === GUIDE_PATH),
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}
