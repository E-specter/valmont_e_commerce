// Soporte E2E de T-167: una API SIMULADA de identity + reports (el backend de reportes, T-162/T-163, aún no está integrado) y el servidor
// de producción de Astro apuntando a ella. La sesión es REAL (Supabase local); el rol lo declara el stub según el token del usuario.
// Datos ficticios (sin PII). Nada de esto toca la base de datos. Requiere `npm run build` previo.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { resolve } from 'node:path';
import type { LiveEnv } from '../../tests/helpers/supabase-live';

const FRONTEND = resolve(import.meta.dirname, '../..');
const SERVER_ENTRY = resolve(FRONTEND, 'dist/server/entry.mjs');
const LOOPBACK = '127.0.0.1';
const READY_TIMEOUT_MS = 60_000;
const POLL_MS = 300;
const TAIL = 1500;
const OK = 200;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const UNPROCESSABLE = 422;
const UNAVAILABLE = 503;
const DAY_MS = 86_400_000;
const MAX_DAYS = 366;
const DEFAULT_DAYS = 30;
const MONDAY_SHIFT = 3;
const WEEK = 7;
const ISO_DAY = 10;
const PRIME = 7919;
const MOD = 13;
const CENTS_STEP = 250_000;
const REFUND_EVERY = 5;
const REFUND_SHARE = 5;

export const HOSTILE_NAME = 'Valmont </script><script>window.__pwn=1</script><img src=x onerror=window.__pwn=2>';
export const STATUSES = ['pendiente_pago', 'pagado', 'en_preparacion', 'enviado', 'listo_para_recojo', 'entregado', 'cancelado', 'expirado'] as const;
export const TODAY = '2026-11-28';

export type Mode = 'ok' | 'empty' | 'top-503' | 'sales-network' | 'all-503' | 'unauth' | 'forbidden';
export type Hit = { path: string; query: Record<string, string>; auth: string | null };
export type Stub = {
  origin: string;
  setMode(mode: Mode): void;
  /** token → rol que devuelve /identity/me */
  roles: Map<string, 'admin' | 'customer'>;
  hits: Hit[];
  reportHits(): Hit[];
  close(): Promise<void>;
};

const pen = (amount: number) => ({ amount, currency: 'PEN' });
const iso = (t: number): string => new Date(t).toISOString().slice(0, ISO_DAY);
const parse = (s: string | undefined, fallback: number): number => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(`${s}T00:00:00Z`) : fallback);
const bucket = (t: number, group: string): number => {
  if (group === 'week') return t - ((new Date(t).getUTCDay() + MONDAY_SHIFT) % WEEK) * DAY_MS;
  if (group === 'month') return Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth(), 1);
  return t;
};

function salesBody(q: Record<string, string>, empty: boolean) {
  const to = parse(q.to, Date.parse(`${TODAY}T00:00:00Z`));
  const from = parse(q.from, to - (DEFAULT_DAYS - 1) * DAY_MS);
  const group = q.group === 'week' || q.group === 'month' ? q.group : 'day';
  const points = new Map<number, { orders: number; gross: number; refunded: number }>();
  for (let t = bucket(from, group); t <= bucket(to, group); t = bucket(t + (group === 'month' ? 32 * DAY_MS : group === 'week' ? WEEK * DAY_MS : DAY_MS), group)) {
    points.set(t, { orders: 0, gross: 0, refunded: 0 });
  }
  if (!empty) {
    let i = 0;
    for (let t = from; t <= to; t += DAY_MS, i += 1) {
      const p = points.get(bucket(t, group));
      const gross = ((i * PRIME) % MOD) * CENTS_STEP;
      if (p && gross > 0) {
        p.orders += 1 + (i % 3);
        p.gross += gross;
        p.refunded += i % REFUND_EVERY === 0 ? Math.floor(gross / REFUND_SHARE) : 0;
      }
    }
  }
  const series = [...points].map(([t, p]) => ({ period: iso(t), orders: p.orders, gross: pen(p.gross), refunded: pen(p.refunded), net: pen(p.gross - p.refunded) }));
  const sum = (k: 'gross' | 'refunded' | 'net') => series.reduce((a, s) => a + s[k].amount, 0);
  return {
    from: iso(from),
    to: iso(to),
    group,
    timezone: 'America/Lima',
    totals: {
      orders: series.reduce((a, s) => a + s.orders, 0),
      refunded_orders: empty ? 0 : series.filter((s) => s.refunded.amount > 0).length,
      gross: pen(sum('gross')),
      refunded: pen(sum('refunded')),
      net: pen(sum('net')),
    },
    series,
  };
}

const topBody = (q: Record<string, string>, empty: boolean) => ({
  from: iso(parse(q.from, Date.parse(`${TODAY}T00:00:00Z`) - (DEFAULT_DAYS - 1) * DAY_MS)),
  to: iso(parse(q.to, Date.parse(`${TODAY}T00:00:00Z`))),
  sort: q.sort === 'revenue' ? 'revenue' : 'units',
  items: empty
    ? []
    : [
        { rank: 1, product_id: '0a0a0a0a-1111-4222-8333-444455556666', sku: 'STUB-AUR-001', name: 'Valmont Aurora', status: 'published', units: 7, revenue: pen(59_150_000) },
        { rank: 2, product_id: '0b0b0b0b-1111-4222-8333-444455556666', sku: 'STUB-DRF-002', name: 'Valmont Borrador', status: 'draft', units: 3, revenue: pen(21_000_000) },
        { rank: 3, product_id: '0c0c0c0c-1111-4222-8333-444455556666', sku: 'STUB-HOS-003', name: HOSTILE_NAME, status: 'published', units: 1, revenue: pen(8_450_000) },
      ],
});

const statusBody = (q: Record<string, string>, empty: boolean) => {
  const counts = empty ? [0, 0, 0, 0, 0, 0, 0, 0] : [3, 5, 1, 2, 4, 6, 7, 9];
  return {
    from: iso(parse(q.from, Date.parse(`${TODAY}T00:00:00Z`) - (DEFAULT_DAYS - 1) * DAY_MS)),
    to: iso(parse(q.to, Date.parse(`${TODAY}T00:00:00Z`))),
    total: counts.reduce((a, c) => a + c, 0),
    items: STATUSES.map((status, i) => ({ status, count: counts[i] })),
  };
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

const err = (status: number, code: string, details: unknown = null) => ({ status, body: { error: { code, message: 'MSG-DEL-BACKEND-QX', details } } });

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
    const query = Object.fromEntries(url.searchParams.entries());
    const auth = req.headers.authorization ?? null;
    const path = url.pathname.replace('/api/v1', '');
    hits.push({ path, query, auth });
    const token = (auth ?? '').replace(/^Bearer /, '');
    if (path === '/identity/me') {
      const role = roles.get(token);
      return role ? reply(res, OK, profile(role)) : reply(res, UNAUTHORIZED, err(UNAUTHORIZED, 'unauthenticated').body);
    }
    if (!path.startsWith('/reports/')) return reply(res, NOT_FOUND, err(NOT_FOUND, 'not_found').body);
    if (roles.get(token) !== 'admin') return reply(res, FORBIDDEN, err(FORBIDDEN, 'forbidden').body);
    if (mode === 'unauth') return reply(res, UNAUTHORIZED, err(UNAUTHORIZED, 'unauthenticated').body);
    if (mode === 'forbidden') return reply(res, FORBIDDEN, err(FORBIDDEN, 'forbidden').body);
    if (mode === 'all-503' || (mode === 'top-503' && path === '/reports/top-products')) return reply(res, UNAVAILABLE, err(UNAVAILABLE, 'auth_unavailable').body);
    if (mode === 'sales-network' && path === '/reports/sales') return void req.socket.destroy();
    const from = parse(query.from, NaN);
    const to = parse(query.to, NaN);
    if (!Number.isNaN(from) && !Number.isNaN(to)) {
      if (from > to) return reply(res, UNPROCESSABLE, err(UNPROCESSABLE, 'validation_error', [{ loc: ['query', 'to'], type: 'value_error', msg: 'La fecha final debe ser igual o posterior a la inicial.' }]).body);
      if ((to - from) / DAY_MS + 1 > MAX_DAYS) return reply(res, UNPROCESSABLE, err(UNPROCESSABLE, 'validation_error', [{ loc: ['query', 'to'], type: 'value_error', msg: 'El rango máximo es de 366 días.' }]).body);
    }
    const empty = mode === 'empty';
    if (path === '/reports/sales') return reply(res, OK, salesBody(query, empty));
    if (path === '/reports/top-products') return reply(res, OK, topBody(query, empty));
    if (path === '/reports/orders-by-status') return reply(res, OK, statusBody(query, empty));
    return reply(res, NOT_FOUND, err(NOT_FOUND, 'not_found').body);
  });
  await new Promise<void>((ok) => server.listen(0, LOOPBACK, ok));
  const { port } = server.address() as { port: number };
  return {
    origin: `http://${LOOPBACK}:${port}`,
    setMode: (m) => void (mode = m),
    roles,
    hits,
    reportHits: () => hits.filter((h) => h.path.startsWith('/reports/')),
    close: () => new Promise((ok) => server.close(() => ok())),
  };
}

const freePort = (): Promise<number> =>
  new Promise((ok, fail) => {
    const srv = createNetServer();
    srv.listen(0, LOOPBACK, () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => ok(port));
    });
    srv.on('error', fail);
  });

export type Site = { origin: string; stop(): void; log(): string };

/** Servidor de producción de Astro con API_BASE_URL del stub y el Supabase local REAL (las claves solo en el entorno del proceso hijo). */
export async function startSite(apiBase: string, env: LiveEnv): Promise<Site> {
  if (!existsSync(SERVER_ENTRY)) throw new Error('Falta dist/server/entry.mjs: ejecuta `npm run build` antes de este E2E.');
  const port = await freePort();
  let output = '';
  const child: ChildProcess = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: FRONTEND,
    env: { ...process.env, HOST: LOOPBACK, PORT: String(port), API_BASE_URL: apiBase, SUPABASE_URL: env.url, SUPABASE_ANON_KEY: env.anon },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout?.on('data', (d: Buffer) => (output += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (output += d.toString()));
  const origin = `http://${LOOPBACK}:${port}`;
  const deadline = Date.now() + READY_TIMEOUT_MS;
  const waitReady = async (): Promise<void> => {
    if (child.exitCode !== null) throw new Error(`el servidor terminó (${child.exitCode}):\n${output.slice(-TAIL)}`);
    const up = await fetch(`${origin}/nosotros`).then(
      (r) => r.status === OK,
      () => false,
    );
    if (up) return;
    if (Date.now() > deadline) throw new Error(`el servidor no arrancó a tiempo:\n${output.slice(-TAIL)}`);
    await new Promise((r) => setTimeout(r, POLL_MS));
    return waitReady();
  };
  await waitReady();
  return { origin, stop: () => void child.kill(), log: () => output };
}
