#!/usr/bin/env node
// T-232c · Capturas de pantalla de la entrega del MVP, en una sola ejecución y con un solo Chromium.
//
// USO (desde la raíz del repositorio)
//   node scripts/demo/capture.mjs --credentials <ruta/.env> [--base-url https://localhost:18443] [--only <carpeta|nn>]
//   node scripts/demo/capture.mjs --terminal <archivo.json>
//
// OPCIONES
//   --credentials <ruta>  .env con DEMO_BASE_URL, DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD, DEMO_CUSTOMER_EMAIL y DEMO_CUSTOMER_PASSWORD.
//                         Nunca se imprimen ni salen en una captura (no se fotografía ningún formulario de acceso).
//   --base-url <url>      Sustituye a DEMO_BASE_URL (por defecto, https://localhost:18443; certificado de la CA interna de Caddy).
//   --only <sección>      Repite una sola sección: 01-catalogo, 02-carrito, 03-pedido, 04-pago, 05-admin-inventario, 06-asistente,
//                         10-auditoria-metricas (también vale solo el prefijo: «03»).
//   --terminal <json>     Modo terminal (no abre la app ni inicia sesión; se ejecuta solo). El JSON es una lista de
//                         { "out": "docs/evidencias/…png", "title": "…", "command": "…", "file": "<ruta al .txt>", "tail": 60 }.
//                         Se conservan las últimas `tail` líneas (60 por defecto) con la nota «… N líneas omitidas».
//
// SALIDA  docs/evidencias/<carpeta>/<nn>-<nombre>.png, viewport 1440×900 (fullPage solo donde se indica), dentro de un marco de
//         navegador con la URL real. Antes de cada captura se comprueba un texto o elemento esperado: si falta, se registra el
//         fallo, no se guarda esa imagen y se sigue con la siguiente. Termina con código 1 si hubo fallos.
// REQUISITOS  Chromium de Playwright ya instalado en frontend/ (no se añade nada). El Leader lo ejecuta con el dataset cargado.
// SUPUESTOS  El pedido del cliente se crea con la tarjeta rechazada (4000 0000 0000 0002) para pasar por la pantalla de pago y
//            después se paga con la aprobada (4242…): son las tarjetas simuladas de payments R12.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const VIEW = { width: 1440, height: 900 };
const DEFAULT_BASE = 'https://localhost:18443';
const WAIT = 15_000;
const LOGIN_WAIT = 25_000;
const ASSISTANT_WAIT = 90_000;
const RANGE_DAYS = 60;
const CARDS = { approved: '4242424242424242', declined: '4000000000000002' };
const CVC = '7381';
const DELIVERY = { recipient_name: 'Cliente Demo', phone: '+51987654321', department: 'Lima', province: 'Lima', district: 'Miraflores', address_line: 'Av. Larco 1234, piso 5', reference: 'Frente al parque' };
const ASK = 'Busco un reloj de buceo automático por debajo de S/ 50 000, ¿qué me recomiendas?';

// --- argumentos ----------------------------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const results = { done: [], fail: [], warn: [] };
let secrets = [];
const scrub = (s) => secrets.reduce((t, v) => (v ? t.split(v).join('***') : t), String(s));
const step = async (label, fn) => {
  try {
    await fn();
  } catch (e) {
    results.fail.push(`${label}: ${scrub(String(e?.message ?? e).split('\n')[0])}`);
  }
};

function loadPlaywright() {
  const dirs = [resolve(ROOT, 'frontend'), resolve(ROOT, '../../../frontend')]; // el worktree no tiene node_modules: se usa el del árbol principal
  const dir = dirs.find((d) => existsSync(resolve(d, 'node_modules/playwright/package.json')));
  if (!dir) throw new Error('No se encontró playwright en frontend/node_modules (npm install en frontend/).');
  return createRequire(resolve(dir, 'package.json'))('playwright');
}

function readEnv(file) {
  const env = {};
  readFileSync(resolve(file), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  });
  return env;
}

// --- marco de navegador y captura ---------------------------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Envuelve una captura PNG (Buffer) en un marco de navegador mínimo con la URL y devuelve el PNG del marco. */
async function framed(framePage, png, url) {
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#dee1e6;font:13px system-ui,Segoe UI,sans-serif}
    .win{width:${VIEW.width}px;background:#fff}
    .bar{display:flex;align-items:center;gap:12px;height:44px;padding:0 14px;background:#f1f3f4;border-bottom:1px solid #cfd3d8}
    .dots{display:flex;gap:7px}.dots i{width:12px;height:12px;border-radius:50%;background:#ff5f57}.dots i:nth-child(2){background:#febc2e}.dots i:nth-child(3){background:#28c840}
    .url{flex:1;height:28px;line-height:28px;padding:0 14px;border-radius:14px;background:#fff;border:1px solid #d5d9de;color:#3c4043;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    img{display:block;width:${VIEW.width}px}
  </style><div class="win"><div class="bar"><span class="dots"><i></i><i></i><i></i></span><span class="url">${esc(url)}</span></div><img id="shot" src="data:image/png;base64,${png.toString('base64')}"></div>`;
  await framePage.setContent(html);
  await framePage.evaluate(() => document.getElementById('shot').decode());
  return framePage.screenshot({ fullPage: true });
}

const asLocator = (page, x) => (typeof x === 'function' ? x(page) : page.getByText(x).first());
async function settle(page, fullPage) {
  await page.waitForLoadState('networkidle', { timeout: WAIT }).catch(() => undefined);
  if (fullPage) {
    // desplaza la página para que carguen las imágenes diferidas y vuelve arriba
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 80));
      }
      window.scrollTo(0, 0);
    });
  }
  await page.waitForFunction(() => document.fonts.status === 'loaded' && [...document.images].every((i) => i.complete), null, { timeout: WAIT }).catch(() => undefined);
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
  if (broken) results.warn.push(`${page.url()}: ${broken} imagen(es) sin cargar`);
}

/**
 * Captura `page` dentro del marco de navegador. `expects` son obligatorios (texto, RegExp o `(page) => Locator`); `soft` solo avisa;
 * con `optional` la falta de lo esperado es un aviso y no un fallo. Sin lo esperado no se guarda la imagen.
 */
async function shot(ctx, page, { dir, file, expects = [], soft = [], fullPage = false, optional = false }) {
  const label = `${dir}/${file}`;
  const miss = async (list) => {
    const out = [];
    for (const x of list) await asLocator(page, x).waitFor({ state: 'visible', timeout: WAIT }).catch(() => out.push(String(x)));
    return out;
  };
  const missing = await miss(expects);
  if (missing.length) {
    (optional ? results.warn : results.fail).push(`${label}: falta ${missing.join(' | ')} en ${page.url()}`);
    return;
  }
  (await miss(soft)).forEach((m) => results.warn.push(`${label}: falta ${m}`));
  await settle(page, fullPage);
  const png = await page.screenshot({ fullPage });
  const out = resolve(ROOT, 'docs/evidencias', dir, `${file}.png`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await framed(ctx.frame, png, page.url()));
  results.done.push(label);
}

// --- sesiones y utilidades de la tienda ---------------------------------------------------------------------------------
async function login(browser, base, email, password) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: VIEW, locale: 'es-PE' });
  const page = await context.newPage();
  await page.goto(`${base}/ingresar`);
  await page.locator('input[autocomplete="email"]').fill(email);
  await page.locator('input[autocomplete="current-password"]').fill(password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/ingresar'), { timeout: LOGIN_WAIT });
  return { context, page };
}

const productLinks = async (page) =>
  [...new Set(await page.$$eval('main a[href^="/relojes/"]', (as) => as.map((a) => a.getAttribute('href')).filter((h) => /^\/relojes\/[^/?#]+$/.test(h))))];

/** Añade a la cesta el primer reloj con stock del listado; devuelve su ruta. */
async function addInStockWatch(page, base) {
  await page.goto(`${base}/relojes`);
  const links = (await productLinks(page)).slice(0, 12);
  for (const href of links) {
    await page.goto(`${base}${href}`);
    const add = page.getByRole('button', { name: 'Añadir al carrito', exact: true });
    if ((await add.count()) && (await add.isEnabled())) {
      await Promise.all([page.waitForURL('**/carrito**', { timeout: LOGIN_WAIT }), add.click()]);
      return href;
    }
  }
  throw new Error('no hay un reloj en stock que añadir al carrito');
}
async function ensureCart(page, base) {
  await page.goto(`${base}/carrito`);
  if (!(await page.locator('li[id^="linea-"]').count())) await addInStockWatch(page, base);
}

const typeCard = async (page, pan) => {
  await page.locator('input[data-card="number"]').pressSequentially(pan);
  await page.locator('input[data-card="expiry"]').pressSequentially(`12${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`);
  await page.locator('input[data-card="cvc"]').pressSequentially(CVC);
};

/** Checkout con la dirección rellenada y la tarjeta rechazada: crea el pedido y deja la pantalla de pago. `beforeCard` captura el formulario. */
async function placeOrder(c, page, beforeCard) {
  const { base, state } = c;
  await ensureCart(page, base);
  await page.goto(`${base}/checkout`);
  for (const [name, value] of Object.entries(DELIVERY)) {
    const f = page.locator(`input[name="${name}"]`);
    if (await f.count()) await f.fill(value);
  }
  if (beforeCard) await beforeCard();
  await typeCard(page, CARDS.declined);
  await Promise.all([page.waitForURL('**/checkout/pago/**', { timeout: LOGIN_WAIT }), page.getByRole('button', { name: 'Confirmar pedido' }).click()]);
  state.payUrl = page.url();
}
const orderId = (url) => /\/pago\/([^/?#]+)/.exec(url)?.[1] ?? '';

// --- secciones ------------------------------------------------------------------------------------------------------------
async function s01(c) {
  const { base } = c;
  const page = (await c.session('guest')).page;
  const dir = '01-catalogo';
  await step(`${dir}/01-portada`, async () => {
    await page.goto(`${base}/`);
    await shot(c, page, { dir, file: '01-portada', expects: [(p) => p.getByRole('heading', { level: 1 }).first()] });
  });
  await step(`${dir}/02-listado`, async () => {
    await page.goto(`${base}/relojes`);
    await shot(c, page, { dir, file: '02-listado', fullPage: true, expects: [(p) => p.locator('main a[href^="/relojes/"]').first()] });
  });
  await step(`${dir}/03-filtro-categoria`, async () => {
    await page.goto(`${base}/relojes`);
    const slugs = await page.$$eval('#f-category option', (os) => os.map((o) => o.value).filter(Boolean));
    if (!slugs.length) throw new Error('no se encontraron categorías en el filtro (#f-category)');
    for (const slug of slugs.slice(0, 5)) {
      await page.goto(`${base}/relojes?category=${encodeURIComponent(slug)}`);
      if ((await productLinks(page)).length) break;
    }
    await shot(c, page, { dir, file: '03-filtro-categoria', expects: [(p) => p.locator('main a[href^="/relojes/"]').first()] });
  });
  await step(`${dir}/04-ficha`, async () => {
    await page.goto(`${base}/relojes`);
    const [first] = await productLinks(page);
    if (!first) throw new Error('el listado no tiene relojes');
    await page.goto(`${base}${first}`);
    await shot(c, page, { dir, file: '04-ficha', fullPage: true, expects: [(p) => p.getByRole('heading', { level: 1 }), 'Especificaciones'], soft: [(p) => p.locator('[aria-label^="Imágenes de"], main img').first()] });
  });
}

async function s02(c) {
  const page = (await c.session('customer')).page;
  await step('02-carrito/01-carrito', async () => {
    await addInStockWatch(page, c.base);
    await page.goto(`${c.base}/carrito`);
    await shot(c, page, { dir: '02-carrito', file: '01-carrito', expects: [(p) => p.locator('li[id^="linea-"]').first()] });
  });
}

async function s03(c) {
  const { base, state } = c;
  const page = (await c.session('customer')).page;
  const dir = '03-pedido';
  await step(`${dir}/01-checkout-direccion`, async () => {
    await placeOrder(c, page, () => shot(c, page, { dir, file: '01-checkout-direccion', expects: [(p) => p.locator('input[name="recipient_name"]')] }));
  });
  await step(`${dir}/02-pedido-creado`, async () => {
    if (!state.payUrl) throw new Error('no se creó el pedido');
    await page.goto(state.payUrl);
    await shot(c, page, { dir, file: '02-pedido-creado', expects: [(p) => p.getByRole('heading', { level: 1 }).filter({ hasText: 'Pagar pedido' })] });
  });
  await step(`${dir}/03-lista-pedidos`, async () => {
    await page.goto(`${base}/cuenta/pedidos`);
    await shot(c, page, { dir, file: '03-lista-pedidos', expects: [(p) => p.locator('article[aria-label^="Pedido"]').first()] });
  });
  await step(`${dir}/04-detalle-pedido`, async () => {
    await page.goto(`${base}/cuenta/pedidos`);
    const link = page.locator('article[aria-label^="Pedido"]').filter({ hasText: /Entregado|Enviado/ }).first().getByRole('link', { name: 'Ver detalle' });
    if (!(await link.count())) throw new Error('el cliente no tiene un pedido entregado o enviado en la primera página');
    await link.click();
    await shot(c, page, { dir, file: '04-detalle-pedido', fullPage: true, expects: [(p) => p.locator('ol[aria-label="Progreso del pedido"]')] });
  });
}

async function s04(c) {
  const { base, state } = c;
  const page = (await c.session('customer')).page;
  const dir = '04-pago';
  await step(`${dir}/pedido-previo`, async () => {
    if (!state.payUrl) await placeOrder(c, page);
  });
  if (!state.payUrl) return;
  await step(`${dir}/01-intento-rechazado`, async () => {
    await page.goto(state.payUrl);
    await shot(c, page, { dir, file: '01-intento-rechazado', expects: [(p) => p.getByRole('alert').filter({ hasText: 'Tu tarjeta fue rechazada' }).first()], soft: [/Te quedan? \d+ intentos?/] });
  });
  await step(`${dir}/02-pago-aprobado`, async () => {
    await page.goto(`${base}/checkout/pago/${orderId(state.payUrl)}`);
    await typeCard(page, CARDS.approved);
    await Promise.all([page.waitForURL('**/checkout/confirmacion/**', { timeout: LOGIN_WAIT }), page.getByRole('button', { name: 'Pagar S/' }).click()]);
    await shot(c, page, { dir, file: '02-pago-aprobado', expects: [(p) => p.getByRole('heading', { level: 1 }).filter({ hasText: 'Pedido confirmado' })] });
  });
  await step(`${dir}/03-intentos-pago`, async () => {
    await page.goto(`${base}/cuenta/pedidos/${orderId(state.payUrl)}`);
    await shot(c, page, { dir, file: '03-intentos-pago', fullPage: true, optional: true, expects: [(p) => p.locator('#pago-title')] });
  });
}

async function s05(c) {
  const { base } = c;
  const page = (await c.session('admin')).page;
  const dir = '05-admin-inventario';
  await step(`${dir}/01-inventario`, async () => {
    await page.goto(`${base}/admin/inventario`);
    await shot(c, page, { dir, file: '01-inventario', expects: [(p) => p.locator('tbody tr').filter({ hasText: 'Stock bajo' }).first(), (p) => p.locator('tbody tr').filter({ hasText: 'Agotado' }).first()] });
  });
  await step(`${dir}/02-detalle-movimientos`, async () => {
    await page.goto(`${base}/admin/inventario`);
    const href = await page.locator('tbody tr a[href^="/admin/inventario/"]').first().getAttribute('href');
    if (!href) throw new Error('el inventario no tiene productos');
    await page.goto(`${base}${href}`);
    await shot(c, page, { dir, file: '02-detalle-movimientos', fullPage: true, expects: [(p) => p.getByRole('heading', { name: 'Movimientos' }), (p) => p.locator('main table tbody tr').first()] });
  });
  await step(`${dir}/03-panel`, async () => {
    await page.goto(`${base}/admin`);
    await shot(c, page, { dir, file: '03-panel', expects: [(p) => p.getByRole('heading', { level: 1, name: 'Panel' }), (p) => p.locator('.kpi').first()], soft: [(p) => p.getByRole('heading', { name: 'Alertas' })] });
  });
}

async function s06(c) {
  const { base } = c;
  const page = (await c.session('customer')).page;
  await step('06-asistente/01-recomendacion', async () => {
    await page.goto(`${base}/`);
    const widget = page.locator('valmont-assistant');
    await widget.getByRole('button', { name: /chat con ia/i }).click();
    const win = widget.getByRole('dialog');
    await win.waitFor({ state: 'visible', timeout: WAIT });
    await win.getByText('Comprobando tu sesión…').waitFor({ state: 'hidden', timeout: WAIT }).catch(() => undefined);
    const accept = win.getByRole('button', { name: 'Entendido' });
    if (await accept.isVisible().catch(() => false)) await accept.click();
    await win.getByRole('textbox').fill(ASK);
    await page.keyboard.press('Enter');
    const cards = win.getByRole('log').locator('a.vmw-card');
    const failed = widget.locator('[role="alert"]');
    const outcome = await Promise.race([
      cards.first().waitFor({ state: 'visible', timeout: ASSISTANT_WAIT }).then(() => 'cards'),
      failed.first().waitFor({ state: 'visible', timeout: ASSISTANT_WAIT }).then(() => 'alert'),
    ]).catch(() => 'timeout');
    if (outcome === 'cards') await page.waitForTimeout(1500); // deja terminar de pintar la respuesta
    else results.warn.push(`06-asistente/01-recomendacion: el asistente no devolvió tarjetas (${outcome}); se captura igualmente`);
    // Desplaza el historial para que se vean la pregunta y el comienzo de la respuesta.
    await win.getByRole('log').getByText(ASK, { exact: false }).last().evaluate((el) => el.scrollIntoView({ block: 'start' })).catch(() => undefined);
    await shot(c, page, { dir: '06-asistente', file: '01-recomendacion', expects: [(p) => p.locator('valmont-assistant').getByRole('dialog')] });
    // Segunda vista: las tarjetas de producto con precio y disponibilidad de la BD.
    await cards.first().evaluate((el) => el.scrollIntoView({ block: 'start' })).catch(() => undefined);
    await shot(c, page, { dir: '06-asistente', file: '02-tarjetas', expects: [(p) => p.locator('valmont-assistant a.vmw-card').first()] });
  });
}

async function s10(c) {
  const { base } = c;
  const page = (await c.session('admin')).page;
  const dir = '10-auditoria-metricas';
  const first = (sel) => (p) => p.locator(sel).first();
  await step(`${dir}/01-auditoria`, async () => {
    await page.goto(`${base}/admin/auditoria`);
    await shot(c, page, { dir, file: '01-auditoria', expects: [first('main tbody tr')] });
  });
  await step(`${dir}/02-detalle-entrada`, async () => {
    await page.goto(`${base}/admin/auditoria`);
    const hrefs = await page.$$eval('main tbody a[href^="/admin/auditoria/"]', (as) => [...new Set(as.map((a) => a.getAttribute('href')))]);
    for (const href of hrefs.slice(0, 12)) {
      await page.goto(`${base}${href}`);
      if (await page.locator('table').filter({ hasText: 'Antes' }).first().isVisible().catch(() => false)) break; // una entrada con campos antes/después
    }
    await shot(c, page, { dir, file: '02-detalle-entrada', fullPage: true, expects: [(p) => p.locator('table').filter({ hasText: 'Antes' }).first()] });
  });
  await step(`${dir}/03-reportes`, async () => {
    const day = (d) => new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
    await page.goto(`${base}/admin/reportes?from=${day(RANGE_DAYS)}&to=${day(0)}`);
    await shot(c, page, { dir, file: '03-reportes', fullPage: true, expects: [first('figure[data-sales-chart]:not([hidden]) canvas')] });
  });
  await step(`${dir}/04-pedidos`, async () => {
    await page.goto(`${base}/admin/pedidos`);
    await shot(c, page, { dir, file: '04-pedidos', expects: [first('main tbody tr')] });
  });
  await step(`${dir}/05-clientes`, async () => {
    await page.goto(`${base}/admin/clientes`);
    await shot(c, page, { dir, file: '05-clientes', expects: [first('main tbody tr')] });
  });
  await step(`${dir}/06-ficha-cliente`, async () => {
    await page.goto(`${base}/admin/clientes`);
    const href = await page.locator('main tbody a[href^="/admin/clientes/"]').first().getAttribute('href');
    if (!href) throw new Error('no hay clientes en la lista');
    await page.goto(`${base}${href}`);
    await shot(c, page, { dir, file: '06-ficha-cliente', fullPage: true, expects: [(p) => p.getByRole('heading', { level: 1, name: 'Cliente' })] });
  });
}

const SECTIONS = [['01-catalogo', s01], ['02-carrito', s02], ['03-pedido', s03], ['04-pago', s04], ['05-admin-inventario', s05], ['06-asistente', s06], ['10-auditoria-metricas', s10]];

// --- modo terminal -----------------------------------------------------------------------------------------------------
async function terminal(browser, listFile) {
  const items = JSON.parse(readFileSync(resolve(listFile), 'utf8'));
  const context = await browser.newContext({ viewport: { width: 1100, height: 700 } });
  const page = await context.newPage();
  for (const it of items) {
    await step(`terminal/${it.out}`, async () => {
      const raw = readFileSync(resolve(ROOT, it.file), 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r/g, '');
      const all = raw.replace(/\n+$/, '').split('\n');
      // Si el log empieza con su propia línea «$ comando» (el comando real), esa manda y no se duplica.
      const command = all[0].startsWith('$ ') ? all[0].slice(2) : (it.command ?? '');
      const lines = all[0].startsWith('$ ') ? all.slice(1) : all;
      const tail = it.tail ?? 60;
      const kept = lines.slice(-tail);
      const omitted = lines.length - kept.length;
      const body = `${omitted > 0 ? `… ${omitted} líneas omitidas\n` : ''}${kept.join('\n')}`;
      await page.setContent(`<!doctype html><meta charset="utf-8"><style>
        body{margin:0;padding:24px;background:#2b2f36}
        .term{width:1052px;background:#0d1117;border-radius:8px;overflow:hidden;box-shadow:0 6px 24px #0008}
        .top{display:flex;align-items:center;gap:10px;height:34px;padding:0 14px;background:#1c2128;color:#9da7b3;font:12px system-ui,sans-serif}
        .top i{width:11px;height:11px;border-radius:50%;background:#ff5f57}.top i+i{background:#febc2e}.top i+i+i{background:#28c840}
        pre{margin:0;padding:16px 18px;color:#d1d7e0;font:13px/1.45 Consolas,'Cascadia Mono','DejaVu Sans Mono',monospace;white-space:pre-wrap;word-break:break-word;tab-size:4}
        .cmd{color:#7ee787}
      </style><div class="term"><div class="top"><i></i><i></i><i></i><span>${esc(it.title ?? '')}</span></div><pre><span class="cmd">$ ${esc(command)}</span>\n${esc(body)}</pre></div>`);
      const out = resolve(ROOT, it.out);
      mkdirSync(dirname(out), { recursive: true });
      await page.locator('.term').screenshot({ path: out });
      results.done.push(it.out);
    });
  }
  await context.close();
}

// --- principal --------------------------------------------------------------------------------------------------------------
async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  try {
    if (opt('terminal')) {
      await terminal(browser, opt('terminal'));
      return;
    }
    const credFile = opt('credentials');
    if (!credFile) throw new Error('Falta --credentials <ruta al .env>.');
    const env = readEnv(credFile);
    const need = ['DEMO_ADMIN_EMAIL', 'DEMO_ADMIN_PASSWORD', 'DEMO_CUSTOMER_EMAIL', 'DEMO_CUSTOMER_PASSWORD'].filter((k) => !env[k]);
    if (need.length) throw new Error(`Faltan claves en el .env: ${need.join(', ')}`);
    secrets = [env.DEMO_ADMIN_PASSWORD, env.DEMO_CUSTOMER_PASSWORD, env.DEMO_ADMIN_EMAIL, env.DEMO_CUSTOMER_EMAIL];
    const base = (opt('base-url') ?? env.DEMO_BASE_URL ?? DEFAULT_BASE).replace(/\/$/, '');

    const only = opt('only');
    const chosen = SECTIONS.filter(([name]) => !only || name === only || name.startsWith(only));
    if (!chosen.length) throw new Error(`--only «${only}» no coincide con ninguna sección.`);

    const frameCtx = await browser.newContext({ viewport: { width: VIEW.width, height: 400 } });
    const sessions = {};
    const creds = { admin: [env.DEMO_ADMIN_EMAIL, env.DEMO_ADMIN_PASSWORD], customer: [env.DEMO_CUSTOMER_EMAIL, env.DEMO_CUSTOMER_PASSWORD] };
    const c = {
      base,
      state: {},
      frame: await frameCtx.newPage(),
      session: (who) =>
        (sessions[who] ??= who === 'guest'
          ? browser.newContext({ ignoreHTTPSErrors: true, viewport: VIEW, locale: 'es-PE' }).then(async (context) => ({ context, page: await context.newPage() }))
          : login(browser, base, ...creds[who])),
    };
    for (const [name, fn] of chosen) await step(name, () => fn(c));
  } finally {
    await browser.close();
  }
}

await main().catch((e) => results.fail.push(`general: ${scrub(String(e?.message ?? e).split('\n')[0])}`));
console.log(`Capturas hechas: ${results.done.length}`);
console.log(`Fallos: ${results.fail.length}${results.fail.map((f) => `\n  - ${f}`).join('')}`);
console.log(`Avisos: ${results.warn.length}${results.warn.map((w) => `\n  - ${w}`).join('')}`);
process.exitCode = results.fail.length ? 1 : 0;
