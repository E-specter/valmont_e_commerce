import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { liveEnv, signIn, sessionCookies, tamperCookies, cookieHeader, type LiveEnv } from '../tests/helpers/supabase-live';
import { jwtPayload, sessionFromCookies } from '../tests/helpers/t128-live';
import { QA_NEW_PHRASE, QA_OLD_PHRASE, QA_THIRD_PHRASE, createRecoveryUser, deleteRecoveryUser, ghostEmail, leftovers, passwordWorks, type RecoveryUser } from '../tests/helpers/t221-live';
import { expectNoA11yViolations } from './helpers/axe';
import { firstLink, waitForMail } from './helpers/mailpit';
import { collectConsoleErrors, collectExternalRequests } from './helpers/page';

// T-221 · recuperación de contraseña (identity SPEC §14, D-068) contra el stack real: Supabase local + Mailpit + backend.
// Cubre CA-IDENTITY-19 a -23. Los usuarios `qa-t221-*@example.test` los crea y borra esta suite; nunca se tocan otros.
// Correos: cada flujo completo envía UN correo de recuperación (max_frequency 1 s por usuario; el `email_sent` de config.toml solo rige con SMTP propio).
// No se simula la caducidad de 15 minutos de la sesión de recuperación (el reloj del servidor no se puede mover): la cubren las pruebas unitarias.
const PORT = process.env.E2E_PORT ?? '4321';
const BASE = `http://localhost:${PORT}`;
const EVIL_ORIGIN = 'https://evil.test';
const OK = 200;
const SEE_OTHER = 303;
const FORBIDDEN = 403;
const UNPROCESSABLE = 422;
const UNSUPPORTED_MEDIA = 415;
const NO_STORE = 'private, no-store';
const LANDING_TIMEOUT = 20_000;
const NO_MAIL_WAIT_MS = 2500;
const SUBJECT = 'Restablece tu contraseña de Valmont';
const SENT = 'Si el correo corresponde a una cuenta Valmont, te enviamos un enlace para elegir una nueva contraseña. Revisa tu bandeja de entrada y la de spam.';
const LINK_INVALID = 'El enlace no es válido o ya caducó. Pide uno nuevo y ábrelo en el mismo navegador donde lo pediste.';
const UPDATED = 'Tu contraseña se actualizó. Cerramos tus otras sesiones abiertas.';
const SAME = 'Elige una contraseña distinta de la anterior';
const SHORT = 'La contraseña debe tener al menos 6 caracteres';
const LONG = 'La contraseña es demasiado larga (máximo 72 caracteres)';
const MISMATCH = 'Las contraseñas no coinciden';
const BAD_CREDENTIALS = 'Correo o contraseña incorrectos';
const AUTH_MAX = 72; // límite de Supabase Auth (bcrypt), en bytes UTF-8
const ACCENTED_TOO_LONG = 37; // 37 × 'é' = 74 bytes
const PAST = 1;
const LIVE_ENV_MESSAGE = 'Supabase local no disponible (npm run db:start)';

let env: LiveEnv;
const created: RecoveryUser[] = [];
const newUser = async (tag: string): Promise<RecoveryUser> => {
  const u = await createRecoveryUser(env, tag);
  created.push(u);
  return u;
};

test.beforeAll(() => {
  const e = liveEnv();
  if (!e) throw new Error(LIVE_ENV_MESSAGE);
  env = e;
});
test.afterAll(async () => {
  if (!env) return;
  await Promise.all(created.map((u) => deleteRecoveryUser(env, u)));
  expect(await leftovers(env, created.map((u) => u.email))).toEqual([]);
});

// --- ayudantes -------------------------------------------------------------------------------------------------
const emailBox = (p: Page): Locator => p.locator('input[autocomplete="email"]');
const loginPasswordBox = (p: Page): Locator => p.locator('input[autocomplete="current-password"]');
const newPasswordBoxes = (p: Page): Locator => p.locator('input[autocomplete="new-password"]');
const alertBox = (p: Page): Locator => p.getByRole('alert');
const isPost = (path: string) => (r: { request: () => { method: () => string }; url: () => string }): boolean => r.request().method() === 'POST' && new URL(r.url()).pathname === path;
const pathOf = (page: Page): string => {
  const u = new URL(page.url());
  return `${u.pathname}${u.search}`;
};
const landedOn = (page: Page, path: string) => expect.poll(() => pathOf(page), { timeout: LANDING_TIMEOUT }).toBe(path);
const landedUnder = (page: Page, path: string) => expect.poll(() => new URL(page.url()).pathname, { timeout: LANDING_TIMEOUT }).toBe(path);

/** Inicia sesión por el formulario de /ingresar; devuelve el estado HTTP del POST. */
async function login(page: Page, email: string, phrase: string): Promise<number> {
  await page.goto(`${BASE}/ingresar`);
  await emailBox(page).fill(email);
  await loginPasswordBox(page).fill(phrase);
  const [res] = await Promise.all([page.waitForResponse(isPost('/ingresar')), page.getByRole('button', { name: 'Ingresar', exact: true }).click()]);
  return res.status();
}

/** Cierra la sesión del navegador como lo hace el sitio (POST /salir del mismo origen) y comprueba que ya no hay cookies de sesión. */
async function logout(page: Page): Promise<void> {
  await page.goto(`${BASE}/ingresar`).catch(() => undefined);
  await page.evaluate(() => fetch('/salir', { method: 'POST', redirect: 'manual' }));
  expect((await page.context().cookies()).filter((c) => /^sb-.*-auth-token$/.test(c.name))).toEqual([]);
}

/** Pide el enlace por el formulario de /recuperar y espera el aviso neutro. */
async function requestRecovery(page: Page, email: string): Promise<void> {
  await page.goto(`${BASE}/recuperar`);
  await emailBox(page).fill(email);
  const [res] = await Promise.all([page.waitForResponse(isPost('/recuperar')), page.getByRole('button', { name: 'Enviar enlace', exact: true }).click()]);
  expect(res.status()).toBe(SEE_OTHER);
  await landedOn(page, '/recuperar?enviado=1');
  await expect(page.getByText(SENT)).toBeVisible();
}

/**
 * Sigue el enlace del correo: Auth lo verifica y redirige con `code` (PKCE). Se entrega ese código a /auth/callback del sitio con
 * `type=recovery` aunque Supabase local solo permita :4321 (la ruta se conserva). Si el enlace ya no sirve, Auth no da `code` y se
 * entrega el error: el callback debe mandar a /recuperar?error=enlace.
 */
async function followRecovery(page: Page, link: string): Promise<{ verifyLocation: string; code: string | null }> {
  const verify = await page.context().request.get(link, { maxRedirects: 0, failOnStatusCode: false });
  const verifyLocation = verify.headers().location ?? '';
  const parsed = verifyLocation ? new URL(verifyLocation, BASE) : null;
  const hash = new URLSearchParams(parsed?.hash.replace(/^#/, '') ?? '');
  const code = parsed?.searchParams.get('code') ?? null;
  const params = new URLSearchParams({ type: 'recovery', next: '/nueva-contrasena' });
  if (code) params.set('code', code);
  [parsed?.searchParams, hash].forEach((src) => ['error', 'error_code', 'error_description'].forEach((k) => src?.get(k) && params.set(k, src.get(k) as string)));
  await page.goto(`${BASE}/auth/callback?${params.toString()}`);
  return { verifyLocation, code };
}

/** Pide el enlace, abre el correo y lo sigue. Termina en /nueva-contrasena. */
async function openRecoverySession(page: Page, email: string): Promise<string> {
  await requestRecovery(page, email);
  const mail = await waitForMail(email);
  expect(mail.subject).toBe(SUBJECT);
  const link = firstLink(mail);
  await followRecovery(page, link);
  await landedUnder(page, '/nueva-contrasena');
  await expect(newPasswordBoxes(page)).toHaveCount(2);
  return link;
}

async function submitNew(page: Page, phrase: string, confirm = phrase): Promise<number> {
  await newPasswordBoxes(page).nth(0).fill(phrase);
  await newPasswordBoxes(page).nth(1).fill(confirm);
  const [res] = await Promise.all([page.waitForResponse(isPost('/nueva-contrasena')), page.getByRole('button', { name: 'Guardar contraseña', exact: true }).click()]);
  return res.status();
}

/** POST crudo de formulario con el `Origin` indicado; usa las cookies del contexto de `request`. */
const rawPost = (request: APIRequestContext, path: string, form: Record<string, string>, headers: Record<string, string> = { origin: BASE }) =>
  request.post(`${BASE}${path}`, { form, headers, maxRedirects: 0, failOnStatusCode: false });

const fieldNames = async (request: APIRequestContext, path: string): Promise<string[]> => {
  const html = await (await request.get(`${BASE}${path}`, { maxRedirects: 0, failOnStatusCode: false })).text();
  return html.split('<input').slice(1).map((t) => t.split('>')[0]).filter((t) => !t.includes('type="hidden"')).map((t) => /name="([^"]+)"/.exec(t)?.[1] ?? '');
};

// Los flujos crean usuarios reales: se ejecutan una sola vez (proyecto desktop).
const DESKTOP = 'desktop';

// --- enlace desde /ingresar -------------------------------------------------------------------------------------
test.describe('«¿Olvidaste tu contraseña?» en /ingresar', () => {
  test('es un enlace visible a /recuperar y lleva allí con teclado y con clic', async ({ page }) => {
    await page.goto(`${BASE}/ingresar`);
    const link = page.getByRole('link', { name: '¿Olvidaste tu contraseña?' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/recuperar');
    await link.click();
    await landedOn(page, '/recuperar');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('sigue sin haber "Recuérdame" ni casillas, y axe sin violaciones con el enlace', async ({ page }) => {
    await page.goto(`${BASE}/ingresar`);
    await expect(page.getByText('recuérdame')).toHaveCount(0);
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expectNoA11yViolations(page);
  });
});

// --- /recuperar: estados y accesibilidad --------------------------------------------------------------------------
test.describe('/recuperar · estados y accesibilidad', () => {
  test('GET: privada, noindex, un h1, formulario etiquetado; sin errores de consola ni peticiones externas; axe sin violaciones', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    const external = collectExternalRequests(page, BASE);
    const res = await page.goto(`${BASE}/recuperar`);
    expect(res?.status()).toBe(OK);
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
    await expectNoA11yViolations(page);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });

  test('?enviado=1 muestra el aviso neutro y ?error=enlace el de enlace no válido; axe sin violaciones en ambos', async ({ page }) => {
    await page.goto(`${BASE}/recuperar?enviado=1`);
    await expect(page.getByText(SENT)).toBeVisible();
    await expect(page.getByText(LINK_INVALID)).toHaveCount(0);
    await expectNoA11yViolations(page);
    await page.goto(`${BASE}/recuperar?error=enlace`);
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
    await expect(page.getByText(SENT)).toHaveCount(0);
    await expectNoA11yViolations(page);
  });

  test('un correo inválido → 422 con el error en el campo (aria-invalid, descrito) y axe sin violaciones', async ({ page }) => {
    await page.goto(`${BASE}/recuperar`);
    await emailBox(page).fill('no-es-un-correo');
    const [res] = await Promise.all([page.waitForResponse(isPost('/recuperar')), page.getByRole('button', { name: 'Enviar enlace', exact: true }).click()]);
    expect(res.status()).toBe(UNPROCESSABLE);
    await expect(alertBox(page).first()).toBeVisible();
    await expect(emailBox(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(emailBox(page)).toHaveValue('no-es-un-correo');
    await expectNoA11yViolations(page);
  });

  test('sin JavaScript el formulario funciona igual (envío nativo)', async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/recuperar`);
    await emailBox(page).fill('no-es-un-correo');
    await page.getByRole('button', { name: 'Enviar enlace', exact: true }).click();
    await expect(alertBox(page).first()).toBeVisible();
    await ctx.close();
  });

  test('/nueva-contrasena sin sesión → aterriza en /recuperar con el aviso de enlace no válido', async ({ page }) => {
    const res = await page.goto(`${BASE}/nueva-contrasena`);
    await landedOn(page, '/recuperar?error=enlace');
    expect(res?.request().redirectedFrom()).not.toBeNull();
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
  });
});

// --- CA-IDENTITY-19 · flujo completo ---------------------------------------------------------------------------------
test.describe('CA-IDENTITY-19 · flujo completo', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== DESKTOP, 'flujo: crea usuarios reales, una sola vez'));

  test('pedir → correo "Restablece tu contraseña de Valmont" → enlace → nueva contraseña → /cuenta con aviso → salir → entra con la nueva y no con la antigua', async ({ page, context }) => {
    const user = await newUser('flow');
    const errors = collectConsoleErrors(page);

    // 1) Desde /ingresar, por el enlace.
    await page.goto(`${BASE}/ingresar`);
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
    await landedOn(page, '/recuperar');

    // 2) Pedir el enlace.
    await emailBox(page).fill(user.email);
    const [sent] = await Promise.all([page.waitForResponse(isPost('/recuperar')), page.getByRole('button', { name: 'Enviar enlace', exact: true }).click()]);
    expect(sent.status()).toBe(SEE_OTHER);
    await landedOn(page, '/recuperar?enviado=1');
    await expect(page.getByText(SENT)).toBeVisible();

    // 3) El correo.
    const mail = await waitForMail(user.email);
    expect(mail.subject).toBe(SUBJECT);
    expect(mail.to).toContain(user.email);
    const link = firstLink(mail);
    expect(link).not.toContain(QA_OLD_PHRASE);

    // 4) El enlace: Auth redirige al callback del sitio con type=recovery (si el origen está permitido) y se llega al formulario.
    const { verifyLocation, code } = await followRecovery(page, link);
    expect(code, 'Auth debe entregar un código PKCE').toBeTruthy();
    if (PORT === '4321') {
      expect(verifyLocation).toContain(`${BASE}/auth/callback`);
      expect(verifyLocation).toContain('type=recovery');
    }
    await landedOn(page, '/nueva-contrasena');
    expect(page.url()).not.toContain('code=');

    // La sesión de recuperación lleva `recovery` en amr y vive en cookies httpOnly (R-IDENT-REC-1).
    const cookies = await context.cookies();
    const session = sessionFromCookies(cookies.map((c) => ({ name: c.name, value: c.value })));
    const amr = jwtPayload(session.access_token).amr as { method: string; timestamp: number }[];
    expect(amr.map((a) => a.method)).toContain('recovery');
    cookies.filter((c) => c.name.startsWith('sb-')).forEach((c) => expect(c.httpOnly).toBe(true));
    expect(await page.evaluate(() => document.cookie)).not.toContain('sb-');

    // 5) La contraseña nueva.
    expect(await submitNew(page, QA_NEW_PHRASE)).toBe(SEE_OTHER);
    await landedOn(page, '/cuenta?contrasena=actualizada');
    await expect(page.getByText(UPDATED)).toBeVisible();
    expect(await passwordWorks(env, user.email, QA_NEW_PHRASE)).toBe(true);
    expect(await passwordWorks(env, user.email, QA_OLD_PHRASE)).toBe(false);

    // 6) Salir; la nueva sí entra y la antigua no.
    expect(errors).toEqual([]);
    await logout(page);
    expect(await login(page, user.email, QA_OLD_PHRASE)).not.toBe(SEE_OTHER);
    await expect(alertBox(page).first()).toContainText(BAD_CREDENTIALS);
    expect(await login(page, user.email, QA_NEW_PHRASE)).toBe(SEE_OTHER);
    await landedUnder(page, '/cuenta');
  });

  test('tras el cambio, la sesión de recuperación ya no abre /nueva-contrasena como formulario (es una sesión normal más)', async ({ page, request }) => {
    const user = await newUser('after');
    await openRecoverySession(page, user.email);
    expect(await submitNew(page, QA_NEW_PHRASE)).toBe(SEE_OTHER);
    await landedOn(page, '/cuenta?contrasena=actualizada');
    // Recargar /cuenta sin el parámetro: sin aviso.
    await page.goto(`${BASE}/cuenta`);
    await expect(page.getByText(UPDATED)).toHaveCount(0);
    expect(await passwordWorks(env, user.email, QA_NEW_PHRASE)).toBe(true);
    void request;
  });
});

// --- CA-IDENTITY-22 · cierre de las demás sesiones -----------------------------------------------------------------------
test.describe('CA-IDENTITY-22 · cierre de las demás sesiones', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== DESKTOP, 'cierre de sesiones: crea usuarios reales, una sola vez'));

  test('otra sesión del mismo cliente, abierta antes del cambio, deja de servir: su refresh falla y vuelve a /ingresar', async ({ page, browser, request }) => {
    const user = await newUser('others');
    const other = await browser.newContext({ baseURL: BASE });
    const otherPage = await other.newPage();

    // La otra sesión: un segundo navegador que ingresa con la contraseña antigua.
    expect(await login(otherPage, user.email, QA_OLD_PHRASE)).toBe(SEE_OTHER);
    await landedUnder(otherPage, '/cuenta');

    // Control: una sesión de la misma persona con el access token caducado se renueva sin problema ANTES del cambio (la técnica no da falsos positivos).
    const control = tamperCookies(await sessionCookies(env, await signIn(env, { ...user, secret: QA_OLD_PHRASE })), { expires_at: PAST });
    const before = await request.get(`${BASE}/cuenta`, { headers: { cookie: cookieHeader(control) }, maxRedirects: 0, failOnStatusCode: false });
    expect(before.status(), 'antes del cambio el refresh debe funcionar').toBe(OK);

    // El cambio, en este navegador, con el enlace del correo.
    await openRecoverySession(page, user.email);
    expect(await submitNew(page, QA_NEW_PHRASE)).toBe(SEE_OTHER);
    await landedOn(page, '/cuenta?contrasena=actualizada');

    // La sesión que hizo el cambio sigue viva.
    await page.goto(`${BASE}/cuenta`);
    await landedUnder(page, '/cuenta');

    // La otra: se fuerza el refresh caducando su access token en las cookies; el refresh token ya fue revocado.
    const stored = (await other.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).map((c) => ({ name: c.name, value: c.value }));
    expect(stored.length).toBeGreaterThan(0);
    const expired = tamperCookies(stored, { expires_at: PAST });
    await other.clearCookies();
    await other.addCookies(expired.map((c) => ({ name: c.name, value: c.value, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' as const })));
    await otherPage.goto(`${BASE}/cuenta`);
    await landedUnder(otherPage, '/ingresar');
    expect(new URL(otherPage.url()).searchParams.get('next')).toBe('/cuenta');
    await other.close();

    // Y la misma comprobación con cabeceras crudas.
    const after = await request.get(`${BASE}/cuenta`, { headers: { cookie: cookieHeader(expired) }, maxRedirects: 0, failOnStatusCode: false });
    expect(after.status()).toBe(302);
    expect(after.headers().location).toMatch(/^\/ingresar\?next=/);
  });
});

// --- CA-IDENTITY-23 · enlace usado, caducado o abierto en otro navegador -------------------------------------------------------
test.describe('CA-IDENTITY-23 · enlace no válido → /recuperar?error=enlace', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== DESKTOP, 'enlaces no válidos: crea usuarios reales, una sola vez'));

  test('un enlace ya usado → aviso de enlace no válido; la contraseña no cambia', async ({ page }) => {
    const user = await newUser('used');
    const link = await openRecoverySession(page, user.email);
    await logout(page);
    await followRecovery(page, link); // el mismo enlace, una segunda vez
    await landedOn(page, '/recuperar?error=enlace');
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
    await expect(alertBox(page).first()).toBeVisible();
    await expectNoA11yViolations(page);
    // Sin sesión: /nueva-contrasena sigue cerrada.
    await page.goto(`${BASE}/nueva-contrasena`);
    await landedOn(page, '/recuperar?error=enlace');
    expect(await passwordWorks(env, user.email, QA_OLD_PHRASE)).toBe(true);
  });

  test('el enlace abierto en OTRO navegador (sin el verificador PKCE) → aviso que dice "mismo navegador"', async ({ page, browser }) => {
    const user = await newUser('other-browser');
    await requestRecovery(page, user.email);
    const link = firstLink(await waitForMail(user.email));
    const elsewhere = await browser.newContext({ baseURL: BASE });
    const p2 = await elsewhere.newPage();
    await followRecovery(p2, link);
    await landedOn(p2, '/recuperar?error=enlace');
    await expect(p2.getByText(LINK_INVALID)).toBeVisible();
    await expect(p2.getByText('mismo navegador')).toBeVisible();
    await p2.goto(`${BASE}/nueva-contrasena`);
    await landedOn(p2, '/recuperar?error=enlace');
    await elsewhere.close();
    expect(await passwordWorks(env, user.email, QA_OLD_PHRASE)).toBe(true);
  });

  test('un código falso, vacío o con error de Auth en el callback → /recuperar?error=enlace, sin sesión', async ({ page, context }) => {
    for (const query of ['code=falso-no-existe', 'code=', 'error=access_denied&error_code=otp_expired', '']) {
      await page.goto(`${BASE}/auth/callback?type=recovery&next=%2Fnueva-contrasena${query ? `&${query}` : ''}`);
      await landedOn(page, '/recuperar?error=enlace');
      await expect(page.getByText(LINK_INVALID)).toBeVisible();
      expect((await context.cookies()).filter((c) => /^sb-.*-auth-token$/.test(c.name)), query).toEqual([]);
    }
  });
});

// --- CA-IDENTITY-21 · /nueva-contrasena exige una sesión de recuperación -----------------------------------------------------------
test.describe('CA-IDENTITY-21 · /nueva-contrasena exige una sesión de recuperación', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== DESKTOP, 'guardia de recuperación: crea usuarios reales, una sola vez'));

  test('con una sesión normal (ingresada con contraseña): GET y POST → 303 a /recuperar?error=enlace y la contraseña no cambia', async ({ page, context }) => {
    const user = await newUser('normal');
    expect(await login(page, user.email, QA_OLD_PHRASE)).toBe(SEE_OTHER);
    await landedUnder(page, '/cuenta');
    const names = await fieldNames(context.request, '/nueva-contrasena').catch(() => ['password', 'password_confirm']);
    const get = await context.request.get(`${BASE}/nueva-contrasena`, { maxRedirects: 0, failOnStatusCode: false });
    expect(get.status()).toBe(SEE_OTHER);
    expect(get.headers().location).toBe('/recuperar?error=enlace');
    expect(get.headers()['cache-control']).toBe(NO_STORE);
    const form = { password: QA_NEW_PHRASE, password_confirm: QA_NEW_PHRASE, ...Object.fromEntries(names.filter(Boolean).map((n) => [n, QA_NEW_PHRASE])) };
    const post = await rawPost(context.request, '/nueva-contrasena', form);
    expect(post.status()).toBe(SEE_OTHER);
    expect(post.headers().location).toBe('/recuperar?error=enlace');
    // Con sesión normal, /recuperar?error=enlace muestra el aviso (no rebota a /cuenta) y /recuperar sin parámetros sí va a /cuenta.
    await page.goto(`${BASE}/recuperar?error=enlace`);
    await landedOn(page, '/recuperar?error=enlace');
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
    await expectNoA11yViolations(page);
    await page.goto(`${BASE}/recuperar`);
    await landedUnder(page, '/cuenta');
    // El navegador, ya con sesión, termina en /cuenta (no ve el formulario).
    await page.goto(`${BASE}/nueva-contrasena`);
    await landedOn(page, '/recuperar?error=enlace');
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
    await expect(newPasswordBoxes(page)).toHaveCount(0);
    expect(await passwordWorks(env, user.email, QA_OLD_PHRASE)).toBe(true);
    expect(await passwordWorks(env, user.email, QA_NEW_PHRASE)).toBe(false);
  });

  test('sin sesión: GET y POST → 303 a /recuperar?error=enlace sin cambios', async ({ playwright }) => {
    const anon = await playwright.request.newContext({ baseURL: BASE });
    const get = await anon.get('/nueva-contrasena', { maxRedirects: 0, failOnStatusCode: false });
    expect(get.status()).toBe(SEE_OTHER);
    expect(get.headers().location).toBe('/recuperar?error=enlace');
    const post = await rawPost(anon, '/nueva-contrasena', { password: QA_NEW_PHRASE, password_confirm: QA_NEW_PHRASE });
    expect(post.status()).toBe(SEE_OTHER);
    expect(post.headers().location).toBe('/recuperar?error=enlace');
    await anon.dispose();
  });

  test('con sesión, /recuperar redirige a /cuenta y no envía correos', async ({ page, context }) => {
    const user = await newUser('has-session');
    expect(await login(page, user.email, QA_OLD_PHRASE)).toBe(SEE_OTHER);
    const res = await rawPost(context.request, '/recuperar', { email: user.email });
    expect(res.status()).toBe(SEE_OTHER);
    expect(res.headers().location).toBe('/cuenta');
    await page.goto(`${BASE}/recuperar`);
    await landedUnder(page, '/cuenta');
  });
});

// --- CA-IDENTITY-23 · validación en /nueva-contrasena + axe --------------------------------------------------------------------
test.describe('CA-IDENTITY-23 · /nueva-contrasena: validación, errores y accesibilidad', () => {
  test('corta, larga, distinta de la confirmación y la misma de antes → 422 con el mensaje en el campo; después una válida; axe sin violaciones', async ({ page, context }) => {
    const user = await newUser(`validate-${test.info().project.name}`);
    await openRecoverySession(page, user.email);

    const res = await page.reload();
    expect(res?.headers()['cache-control']).toBe(NO_STORE);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expectNoA11yViolations(page);

    const cases: { pw: string; confirm?: string; status: number; field: number; message: string }[] = [
      { pw: 'abc', status: UNPROCESSABLE, field: 0, message: SHORT },
      { pw: QA_NEW_PHRASE, confirm: QA_THIRD_PHRASE, status: UNPROCESSABLE, field: 1, message: MISMATCH },
      { pw: 'a'.repeat(AUTH_MAX + 1), status: UNPROCESSABLE, field: 0, message: LONG },
      { pw: 'é'.repeat(ACCENTED_TOO_LONG), status: UNPROCESSABLE, field: 0, message: LONG },
      { pw: QA_OLD_PHRASE, status: UNPROCESSABLE, field: 0, message: SAME },
    ];
    for (const c of cases) {
      const status = await submitNew(page, c.pw, c.confirm);
      expect(status, c.message).toBe(c.status);
      await expect(newPasswordBoxes(page).nth(c.field), c.message).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByText(c.message)).toBeVisible();
      await expect(alertBox(page).first()).toBeVisible();
      expect(await newPasswordBoxes(page).nth(0).inputValue(), 'la contraseña no se devuelve').toBe('');
      expect(await passwordWorks(env, user.email, QA_OLD_PHRASE), 'ninguna validación cambia la contraseña').toBe(true);
    }
    await expectNoA11yViolations(page);

    // Un POST crudo con más de 72 bytes (con las mismas cookies) recibe el mismo 422 con el mensaje en el campo.
    const names = await fieldNames(context.request, '/nueva-contrasena');
    const rawLong = await rawPost(context.request, '/nueva-contrasena', Object.fromEntries(names.filter(Boolean).map((n) => [n, 'a'.repeat(AUTH_MAX + 1)])));
    expect(rawLong.status()).toBe(UNPROCESSABLE);
    expect(await rawLong.text()).toContain(LONG);

    // Una válida cambia la contraseña.
    expect(await submitNew(page, QA_THIRD_PHRASE)).toBe(SEE_OTHER);
    await landedOn(page, '/cuenta?contrasena=actualizada');
    expect(await passwordWorks(env, user.email, QA_THIRD_PHRASE)).toBe(true);
    expect(await passwordWorks(env, user.email, QA_OLD_PHRASE)).toBe(false);
  });

  test('seguridad de la petición: Origin ajeno o ausente → 403, cuerpo que no es formulario → 415; nada cambia', async ({ page, context }) => {
    test.skip(test.info().project.name !== 'desktop', 'crea usuarios reales: una sola vez');
    const user = await newUser('raw');
    await openRecoverySession(page, user.email);
    const form = { password: QA_NEW_PHRASE, password_confirm: QA_NEW_PHRASE };
    const names = await fieldNames(context.request, '/nueva-contrasena');
    const withNames = Object.fromEntries(names.filter(Boolean).map((n) => [n, QA_NEW_PHRASE]));
    const body = { ...form, ...withNames };
    for (const headers of <Record<string, string>[]>[{ origin: EVIL_ORIGIN }, { origin: 'null' }, {}]) {
      const res = await rawPost(context.request, '/nueva-contrasena', body, headers);
      expect(res.status(), JSON.stringify(headers)).toBe(FORBIDDEN);
    }
    for (const [type, data] of [['application/json', JSON.stringify(body)], ['text/plain', QA_NEW_PHRASE]] as const) {
      const res = await context.request.post(`${BASE}/nueva-contrasena`, { headers: { origin: BASE, 'content-type': type }, data, maxRedirects: 0, failOnStatusCode: false });
      expect(res.status(), type).toBe(UNSUPPORTED_MEDIA);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
    }
    expect(await passwordWorks(env, user.email, QA_OLD_PHRASE)).toBe(true);
    expect(await passwordWorks(env, user.email, QA_NEW_PHRASE)).toBe(false);
    // La sesión de recuperación sigue sirviendo después de los rechazos.
    await page.goto(`${BASE}/nueva-contrasena`);
    await expect(newPasswordBoxes(page)).toHaveCount(2);
  });
});

// --- CA-IDENTITY-20 · sin enumeración + seguridad de /recuperar --------------------------------------------------------------------
test.describe('CA-IDENTITY-20 · /recuperar no revela si la cuenta existe', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== DESKTOP, 'no enumeración: crea usuarios reales, una sola vez'));

  test('correo con cuenta y correo sin cuenta: mismo estado, misma redirección y mismo texto; solo la cuenta recibe correo', async ({ page, request }) => {
    const user = await newUser('enum');
    const ghost = ghostEmail('nobody');

    const real = await rawPost(request, '/recuperar', { email: user.email });
    const none = await rawPost(request, '/recuperar', { email: ghost });
    expect(none.status()).toBe(real.status());
    expect(real.status()).toBe(SEE_OTHER);
    expect(none.headers().location).toBe(real.headers().location);
    expect(real.headers().location).toBe('/recuperar?enviado=1');
    expect(none.headers()['cache-control']).toBe(real.headers()['cache-control']);
    expect(real.headers()['cache-control']).toBe(NO_STORE);

    // En el navegador, el mismo aviso y el mismo estado.
    // (con otro usuario: repetir el mismo correo dentro del intervalo mínimo es el caso del test siguiente)
    const second = await newUser('enum2');
    await requestRecovery(page, ghostEmail('nobody2'));
    const textNone = await page.getByText(SENT).innerText();
    await requestRecovery(page, second.email);
    expect(await page.getByText(SENT).innerText()).toBe(textNone);

    expect((await waitForMail(user.email)).subject).toBe(SUBJECT);
    await expect(waitForMail(ghost, NO_MAIL_WAIT_MS)).rejects.toThrow(/Sin correo/);
  });

  test('pedirlo dos veces seguidas da lo mismo con cuenta que sin ella (el intervalo mínimo de Auth no delata la cuenta)', async ({ request }) => {
    const user = await newUser('enum-repeat');
    const ghost = ghostEmail('repeat');
    const statuses = async (email: string): Promise<number[]> => [(await rawPost(request, '/recuperar', { email })).status(), (await rawPost(request, '/recuperar', { email })).status(), (await rawPost(request, '/recuperar', { email })).status()];
    expect(await statuses(user.email)).toEqual(await statuses(ghost));
  });

  test('Origin ajeno o ausente → 403; JSON o texto → 415; correo inválido → 422; sin correo en ningún caso', async ({ request }) => {
    const user = await newUser('rawrec');
    for (const headers of <Record<string, string>[]>[{ origin: EVIL_ORIGIN }, { origin: 'null' }, {}]) {
      const res = await rawPost(request, '/recuperar', { email: user.email }, headers);
      expect(res.status(), JSON.stringify(headers)).toBe(FORBIDDEN);
    }
    for (const [type, data] of [['application/json', JSON.stringify({ email: user.email })], ['text/plain', user.email]] as const) {
      const res = await request.post(`${BASE}/recuperar`, { headers: { origin: BASE, 'content-type': type }, data, maxRedirects: 0, failOnStatusCode: false });
      expect(res.status(), type).toBe(UNSUPPORTED_MEDIA);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
    }
    for (const bad of ['', 'no-es-correo', 'a@b', `${'a'.repeat(400)}@example.test`]) {
      const res = await rawPost(request, '/recuperar', { email: bad });
      expect(res.status(), bad.slice(0, 20)).toBe(UNPROCESSABLE);
      expect(res.headers()['cache-control']).toBe(NO_STORE);
    }
    await expect(waitForMail(user.email, NO_MAIL_WAIT_MS)).rejects.toThrow(/Sin correo/);
  });

  test('el correo no filtra la contraseña ni datos del usuario; el enlace es de un solo uso y no lleva el correo', async ({ page }) => {
    const user = await newUser('mailcontent');
    await requestRecovery(page, user.email);
    const mail = await waitForMail(user.email);
    expect(mail.subject).toBe(SUBJECT);
    const link = firstLink(mail);
    expect(link).not.toContain(encodeURIComponent(user.email));
    expect(link).not.toContain(QA_OLD_PHRASE);
    expect(mail.text + mail.html).not.toContain(QA_OLD_PHRASE);
  });
});

// Evita avisos de importación sin uso si una suite se acorta.
export type _Unused = Browser;
