# ui — Estado
> Fase: 4 (pista de frontend) · Estado: PLANIFICADO (T-116…T-137 con paquete y casi todos DONE; **backoffice: T-142…T-149 y T-084 en §10**; **compra del cliente: T-060…T-062, T-069, T-081…T-083, T-086, T-087, T-097, T-098 y T-151…T-155 en §11**) · Última actualización: 2026-11-28 frontend-lead (T-060, plan de la compra del cliente)
> Fuentes: `docs/design_ui/BRIEF.md` y `VIEWS.md` (§2–§11), D-012, D-014, D-024, D-025, D-041. Figma: **no se ha consultado nada nuevo** en este plan; cada paquete cita los nodos que frontend-dev puede consultar **una vez** (D-031).

## 1. Plan

Rango reservado del módulo: **T-116–T-139**. En uso: T-116–T-131. Libres: **T-132–T-139** (correcciones `fix`, lote 2 de `ui/`, islas de carrito, deseos y pedidos, `ChatWidget`).

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-130 | Infraestructura de pruebas del frontend (Vitest, Playwright) | qa-reviewer | **aprobación del usuario de las dependencias (pregunta 9 del traspaso)** | DONE (eaa407b) |
| T-116 | Tokens, fuentes, `global.css`, `BaseLayout`, `StoreLayout`, `AuthLayout` y variables de entorno | frontend-dev + qa-reviewer | D-012 | DONE (7459771) |
| T-117 | `ui/` lote 1A: `Icon`, `Wordmark`, `Checkerboard`, `Button`, `IconButton`, `TextLink`, `Field`, `Checkbox` | frontend-dev + qa-reviewer | T-116 | DONE (92f6727) |
| T-118 | `ui/` lote 1B: `Card`, `Badge`, `Chip`, `Price`, `Availability`, `Notice`, `EmptyState`, `Skeleton` y `lib/format.ts` | frontend-dev + qa-reviewer | T-116 (`Icon` de T-117 solo al integrar) | DONE (a280dda) |
| T-119 | `SiteHeader`, `SiteFooter`, `PageTitle`, `lib/site.ts` y cableado de los layouts | frontend-dev + qa-reviewer | T-117, T-118, D-041 (P-1) | DONE (4974fb3) |
| T-120 | Cliente de API del servidor (`lib/api/http.ts`, `server.ts`, `catalog.ts`) | frontend-dev + qa-reviewer | T-116 (esquema de variables) | DONE (d90bbc9) |
| T-121 | Portada `/` (SSR con caché corta) | frontend-dev + qa-reviewer | T-118, T-119, T-120, D-041 (P-2) | DONE (6b54197) |
| T-122 | "Nosotros" `/nosotros` y páginas legales `/privacidad`, `/terminos` | frontend-dev + qa-reviewer | T-119, T-123 (`DefinitionList`), D-041 (P-9) | DONE (97fb7ad) |
| T-123 | `Breadcrumb`, `Pagination`, `DefinitionList`, `ProductCard` (4 variantes) y `ProductGrid` | frontend-dev + qa-reviewer | T-117, T-118, T-120 (tipos) | DONE (eff4acc) |
| T-124 | Catálogo `/relojes`: filtros por URL, chips, paginación y estados | frontend-dev + qa-reviewer | T-119, T-120, T-123, D-041 (P-2, P-3) | DONE (414be2f) |
| T-125 | Ficha `/relojes/[slug]`, galería, `BuyBox` y página 404 | frontend-dev + qa-reviewer | T-119, T-120, T-123 | DONE (079de69) |
| T-126 | Sesión SSR: `@supabase/ssr`, middleware, guardia de rutas, `/auth/callback`, `/salir` y proxy `/bff/*` | frontend-dev + qa-reviewer (revisión de seguridad a fondo) | T-120; **aprobación de `@supabase/ssr` y `@supabase/supabase-js`**; D-025, D-041 (P-5); aviso de config de Supabase (§6) | DONE (5a1e137) |
| T-127 | Ingreso `/ingresar` (`AuthSplit`, `WatchmakerArtwork`, `AuthForm`) | frontend-dev + qa-reviewer | T-117, T-118, T-119, T-126 | DONE (7d712fe) |
| T-128 | Registro `/registro` (alta, consentimiento, estado "revisa tu correo") | frontend-dev + qa-reviewer | T-127 | DONE (4849483) |
| T-129 | Cuenta `/cuenta`: perfil y cierre de sesión | frontend-dev + qa-reviewer | T-119, T-126 | DONE (8fd9aec) |
| T-131 | Fecha de nacimiento en el registro (+18) | frontend-dev + qa-reviewer | T-113 (identity, sin hacer), T-128 | DONE (4849483, dentro de T-128) |
| T-132 | fix: orden de capas CSS declarado en `BaseLayout` (en producción `components` quedaba debajo de `reset`) y textos largos en migas, `BuyBox` | frontend-dev + qa-reviewer | T-116 | DONE (73f2459) |
| T-133 | fix visual A: cabecera y pie: damero de dos filas, wordmark más grande compatible con P-1, pie en móvil y contacto sin Jaro (D-01, D-02, D-09, D-14; D-044) | frontend-dev + qa-reviewer | REVIEW-2026-11-27 | DONE (48ffdd5) |

| T-134 | fix visual B: barra de filtros alineada en escritorio y plegable en móvil, "Limpiar filtros" de 44 px (D-05, D-11) | frontend-dev + qa-reviewer | REVIEW-2026-11-27 | DONE (cc0c7fb) |
| T-135 | fix visual C: pie de tarjeta homogéneo en una fila (divisor, precio y "Ver detalles" alineados) (D-10) | frontend-dev + qa-reviewer | REVIEW-2026-11-27 | DONE (f4d723e) |
| T-136 | fix visual D: Jaro solo en el wordmark; botones y enlaces en la familia del brief (D-04; D-044) | frontend-dev + qa-reviewer | T-133 (pie) | DONE (161e085) |
| T-137 | fix visual E: foto del hero sustituida por un bloque de marca (D-044) y ajustes menores D-03, D-06, D-07, D-08, D-12, D-13 | frontend-dev + qa-reviewer | REVIEW-2026-11-27 | DONE (948e515) |

> **Backoffice (D-046, D-049):** su plan de implementación (T-142…T-149 y T-084, contratos y reglas RT-B) está en **§10** al final de este documento. **Inventario y Promociones (D-064, T-211…T-216)** están en **§12**. **Clientes y Auditoría (D-069, D-070, T-226a…T-226g)** están en **§13**.
> **Compra del cliente (D-014, D-039…D-041, D-043, D-045, D-047):** carrito, deseos, checkout, pago, confirmación y pedidos (T-060…T-062, T-069, T-081…T-083, T-086, T-087, T-097, T-098, T-151…T-155) están en **§11**. **§11 sustituye a «Ajustes propuestos» de §7** para T-060, T-069, T-081, T-082 y T-083 (islas con `/bff` pasan a formularios `POST` con SSR, D-CP1) y cierra R-UI-7 (D-014).

### Orden y paralelismo (rutas disjuntas)

```
Ola 0   T-130 (QA, bloquea la ejecución de pruebas de todas las demás)
Ola 1   T-116
Ola 2   T-117 ∥ T-118 ∥ T-120          (T-118 importa Icon: se integra después de T-117)
Ola 3   T-119 ∥ T-123 ∥ T-126
Ola 4   T-121 ∥ T-122 ∥ T-124 ∥ T-125 ∥ T-127 ∥ T-129
Ola 5   T-128 → T-131
```

- Cada **∥** comparte cero archivos de producción con sus pares (ver "Puede modificar" de cada paquete). Los únicos archivos compartidos y su dueño: `astro.config.mjs`, `src/env.d.ts` (base) y `src/layouts/*` → T-116, retocados en serie por T-119 (layouts) y T-126 (`env.d.ts`, `Locals`); `frontend/package.json` → T-130 (test) y T-126 (`@supabase/*`), nunca a la vez.
- Páginas de muestrario para la revisión visual: `src/pages/dev/<grupo>.astro` (una por paquete: `tokens`, `ui-a`, `ui-b`, `layout`), con `export const prerender = false` y respuesta 404 si no es `import.meta.env.DEV`. No existen en producción.
- Tamaño: cada paquete es de **un día** de un desarrollador como máximo; si un paquete excede, frontend-dev lo devuelve con `BLOCKED` antes de ampliar el alcance.
- Lo que **no** cubre este plan (VIEWS §11, puntos 7–10): lote 2 de `ui/` (`QuantityStepper`, `Stepper`, `Timeline`), `WishlistToggle`, `AddToCart`, `ChatWidget` y el backoffice. Los desbloquean T-060, T-069, T-081…T-084 (ver el traspaso, punto 9 y "Ajustes propuestos").

## 2. Reglas transversales (RT) — aplican a todos los paquetes

- **RT-1 Estilos (D-012):** solo variables de `tokens.css`; cero `#`, `px` de tipografía o `font-family` sueltos (`grep` de revisión). El `<style>` de cada componente va envuelto en `@layer components { … }`. Responsive por *container queries* en componentes y por `@media (min-width: 800px)` / `(min-width: 1280px)` (literales: las variables no valen en `@media`) en layouts; diseño desde 360 px.
- **RT-2 Componentes:** Astro sin estado; datos solo por props tipadas (`interface Props`), sin `fetch`. Atributos HTML restantes con `...rest`. Reutilizar antes de crear (revisar `src/components/**` y la matriz de `VIEWS.md` §6).
- **RT-3 Estados de vista:** en páginas SSR, **cargando** lo cubre el HTML en streaming de Astro (sin esqueleto); se implementan error (con reintento), vacío, éxito y, si aplica, 404. Los esqueletos son para islas y para botones `loading`. (Concreta `VIEWS.md` §2: Figma no dibuja ninguno.)
- **RT-4 Accesibilidad (WCAG 2.2 AA):** un `h1`; landmarks (`header`, `nav` con `aria-label`, `main#contenido`, `footer`); `lang="es"`; foco visible de 2 px con separación de 2; objetivo táctil ≥ 44 × 44; contraste ≥ 4,5:1 (pares de BRIEF §11; el amarillo y la menta **nunca** como texto sobre marfil; texto de error con `--color-red-strong`); estado nunca solo con color; `prefers-reduced-motion`; mayúsculas por CSS; `alt` siempre del contrato.
- **RT-5 Seguridad:** sin `set:html` con datos del servidor; el token no entra en el HTML ni en props de islas; sin PII ni respuestas de la API en `console`; la interfaz oculta controles pero la autorización es del backend (RF13.02); importes y estados **siempre** los del servidor (RN-09).
- **RT-6 Imágenes:** `<img>` con `width`/`height`, `decoding="async"`, `loading="lazy"` salvo la de LCP; URL y `alt` del contrato. Fotografía de marca (portada, nosotros, auth): `download_assets` de los nodos citados a `frontend/src/assets/**`; si un nodo trae relleno ajeno a la relojería (BRIEF §9), bloque de color del token y se anota.
- **RT-7 Formatos:** todo importe y fecha pasa por `lib/format.ts` (P-3, D-037); nada de `toFixed` ni `toLocaleString` sueltos.
- **RT-8 Figma:** solo los nodos citados, cada uno una vez (`get_design_context` con la skill `figma:figma-design-to-code`; `get_screenshot` para la revisión); la salida (React + Tailwind) se traduce a tokens, no se copia. Lo aprendido va al traspaso. Skills `modern-web-guidance` y `frontend-design` obligatorias.
- **RT-9 Dependencias:** ninguna nueva; si falta algo, `BLOCKED` y se escala a frontend-lead.
- **RT-10 Revisión de frontend-lead:** lista de `DESIGN.md` §9 + captura de Playwright frente a `get_screenshot` del frame (1280, y 375 donde Figma lo dibuja) + el kit o la página del paquete.
- **RT-11 Entrega:** `git add <rutas exactas>` sin commit; mensaje propuesto con el formato `<tipo>(<ámbito>): <resumen> (T-NNN)`. frontend-dev solo pasa `npm run check` (no cuenta como evidencia); las pruebas las escribe y ejecuta qa-reviewer (D-033).
- **RT-12 Pruebas de QA (D-033):** componentes `.astro` con la Container API de Astro en entorno `node` (Astro 6+ no las renderiza en `happy-dom`); islas y scripts de cliente con `happy-dom`; `lib/**` unitarias con `fetch` simulado; E2E y accesibilidad (axe) con Playwright sobre el stack de `scripts/review-up.sh`. Rutas de QA: `frontend/tests/**` y `frontend/e2e/**`. Puertas: `npm run check`, `npm run build`, `npm test`, `npm run test:e2e` (los dos últimos existen cuando T-130 se apruebe y se implemente).

## 3. Contratos transversales del plan (los cierra frontend-lead; los consumen varios paquetes)

**3.1 Transporte (T-120).** Único punto con `fetch` a la API; módulos `lib/api/<módulo>.ts` reciben el transporte como primer argumento, de modo que sirven en el servidor (SSR) y en el navegador (islas) sin duplicarse.

```ts
// lib/api/http.ts
export type Money = { amount: number; currency: 'PEN' };               // céntimos enteros (D-015)
export type Page<T> = { items: T[]; total: number; page: number; page_size: number };
export class ApiError extends Error {
  status: number;      // HTTP; 0 si no hubo respuesta
  code: string;        // del cuerpo {"error":{"code"}} o 'network' | 'timeout' | 'invalid_response'
  details: unknown;    // error.details o null
}
export type Query = Record<string, string | number | boolean | readonly string[] | null | undefined>;
export type Transport = <T>(req: {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;                       // relativo a /api/v1, p. ej. '/catalog/products'
  query?: Query; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal;
}) => Promise<T>;
export function toQueryString(q: Query): string;   // omite undefined, null y ''; arrays → clave repetida; orden estable (alfabético)
// lib/api/server.ts
export function serverTransport(opts?: { accessToken?: string | null }): Transport; // base API_BASE_URL + '/api/v1'; Bearer si hay token; tiempo máximo 8 s; 204 → undefined
```

**3.2 Sesión (T-126).** El token vive solo en cookies `httpOnly` de `@supabase/ssr` y en `Astro.locals` del servidor.

```ts
// src/env.d.ts
type Session = { userId: string; email: string | null; accessToken: string; expiresAt: number /* epoch s */ };
declare namespace App { interface Locals { session: Session | null; supabase: import('@supabase/supabase-js').SupabaseClient } }
// lib/server/guard.ts
export const PROTECTED_PREFIXES: readonly string[];           // ['/cuenta', '/carrito', '/checkout']
export function isProtectedPath(pathname: string): boolean;   // prefijo exacto por segmento: '/cuenta/x' sí, '/cuentas' no
export function safeNext(raw: string | null | undefined, fallback?: string): string; // solo rutas internas ('/x', no '//x', no '/\x', sin esquema); si no, fallback ('/')
export function loginUrl(url: URL): string;                   // '/ingresar?next=' + encodeURIComponent(pathname + search)
// lib/server/session.ts
export function apiFor(locals: App.Locals): Transport;        // serverTransport({ accessToken: locals.session?.accessToken })
```

Reglas: el middleware no toca rutas prerenderizadas (`context.isPrerendered`); en rutas protegidas sin sesión responde 302 a `loginUrl`; cabecera `Cache-Control: private, no-store` en esas rutas. Variables de entorno **solo de servidor** (`astro:env/server`, `access: 'secret'`): `API_BASE_URL` (por defecto `http://127.0.0.1:8000`), `SUPABASE_URL` (por defecto `http://127.0.0.1:54321`), `SUPABASE_ANON_KEY` (obligatoria; la clave anónima o publicable del proyecto). Ninguna `PUBLIC_*`.

**3.3 Proxy para islas (T-126).** Las islas no pueden leer la cookie `httpOnly`, así que llaman a `/bff/*` (mismo origen) y el servidor de Astro añade el Bearer. **No se usa `/api/*`**: en producción el Caddy (`deploy/Caddyfile`) lo enruta directo al backend, sin sesión.

| Aspecto | Contrato |
|---|---|
| Ruta | `src/pages/bff/[...path].ts` (todos los métodos), `prerender = false` |
| Lista permitida | `^(cart\|wishlist\|orders)(/[^/]+)*$` sin `orders/admin`; todo lo demás → 404 `not_found` |
| Sin sesión | 401 `{"error":{"code":"unauthenticated","message":"…","details":null}}` (formato común) |
| Origen | en métodos distintos de GET, `Origin` debe ser igual a `url.origin`; si no, 403 `forbidden` |
| Entrada | reenvía método, query, cuerpo JSON (solo `content-type: application/json`, máx. 16 KiB → 413) y la cabecera `Idempotency-Key`; descarta el resto de cabeceras del cliente |
| Salida | mismo estado y mismo cuerpo que el backend; sin `Set-Cookie`; `Cache-Control: no-store`; tiempo máximo 10 s → 504 `{"error":{"code":"timeout"}}` |
| Cliente | `lib/api/browser.ts`: `export const browserTransport: Transport` (`fetch('/bff' + path)`, `credentials: 'same-origin'`; lanza `ApiError`) |

**3.4 Formato (T-118).**

```ts
// lib/format.ts
export function formatMoney(m: Money): string;
// es-PE, PEN; 0 decimales si amount % 100 === 0, 2 si no (P-3). {amount: 8450000} → "S/ 84,500"; {amount: 1062550} → "S/ 10,625.50"; {amount: 5} → "S/ 0.05".
// El espacio entre "S/" y la cifra es el que emite Intl (U+00A0): QA compara contra Intl, no contra un literal con espacio normal.
export function formatDate(iso: string, style?: 'date' | 'datetime'): string;   // UTC → America/Lima, es-PE: "15 de agosto de 2026" (date) | "15 de agosto de 2026, 3:04 p. m." (datetime)
export function formatDateOnly(isoDate: string): string;                        // 'YYYY-MM-DD' (estimated_delivery_on) → "10 de diciembre de 2026", sin desplazamiento de zona
```

## 4. Paquetes de tarea

### T-116 — Tokens, fuentes, estilos globales, layouts y entorno
- Objetivo: el sitio tiene sus tokens de diseño, sus cuatro familias tipográficas alojadas en el propio sitio, la cascada ordenada con `@layer` y los tres layouts base, de modo que cualquier página posterior solo compone componentes.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta frontend-lead) · Módulo: ui · Requisitos: RNF03, RNF04, RNF07, RNF01
- Leer: `docs/design_ui/BRIEF.md` §2–§6, §11, §13 (los valores **ya están allí**: no se vuelve a pedir `get_variable_defs`); `VIEWS.md` §2; D-012; Astro: guía "Using custom fonts" y "Using environment variables" (MCP `astro-docs`).
- Contratos aplicables: ninguno (sin API).
- Dependencias: D-012.
- Puede modificar: `frontend/astro.config.mjs` (solo `fonts` y `env.schema`), `frontend/src/styles/tokens.css`, `frontend/src/styles/global.css`, `frontend/src/layouts/{BaseLayout,StoreLayout,AuthLayout}.astro`, `frontend/src/env.d.ts` (tipos del esquema), `frontend/.env.example` (nombres sin valores), `frontend/public/brand/symbol.svg` y `frontend/public/favicon.svg`, `frontend/src/pages/dev/tokens.astro`.
- Protegido: `frontend/package.json` y `package-lock.json`, `backend/**`, `deploy/**`, `src/pages/index.astro` (lo sustituye T-121).
- Resultado esperado:
  - `tokens.css`: todo `BRIEF.md` §13 más los roles de §2 (`--bg-page`, `--bg-inverse`, `--bg-surface`, `--bg-surface-dark`, `--stroke-default|soft|strong|control|on-dark`, `--text-primary|secondary|on-dark|accent`, `--state-active|success|error|cancelled`), `--color-red-strong` (PROPUESTA de §11), `--stroke-control: rgb(0 35 18 / .6)`, `--shadow-overlay`, `--focus-ring`, movimiento (§5) y `--page-margin` (30 px editorial / 60 px transaccional, con `clamp` hacia 16 px en 360).
  - Escala tipográfica de §3 como `--text-display|h1|h2|h3|body-editorial|body-ui|caption` (tamaño con `clamp()` entre Mobile y Desktop) más `--leading-*`.
  - Fuentes con la API de fuentes de Astro (`fonts` en `astro.config.mjs`, proveedor Google, sin dependencia npm; Astro descarga en el build y sirve desde el propio sitio): Jaro 400, Phudu `"600 700"`, Staatliches 400 y Geist `"400 700"`, subconjunto `latin`, `cssVariable` `--f-jaro|--f-phudu|--f-staatliches|--f-geist`, `fallbacks` con familia genérica; `tokens.css` mapea `--font-brand|heading|editorial|ui` a esas variables. Precarga solo de Phudu y Geist.
  - `global.css`: `@layer reset, tokens, base, components, utilities;`, reset mínimo, `box-sizing`, tipografía base (Geist 16/24), `:focus-visible` con `--focus-ring`, `.sr-only`, `[hidden]`, `@media (prefers-reduced-motion: reduce)`, enlace "Saltar al contenido".
  - `BaseLayout` (`lang="es"`, `charset`, `viewport`, `title`/`description`, `<Font>` de las cuatro familias, `global.css`, favicon, `noindex` opcional); `StoreLayout` y `AuthLayout` como carcasas (`<main id="contenido" tabindex="-1">` y, en auth, el reparto 50/50 con fondo `--bg-inverse`); T-119 les añade cabecera y pie.
  - Esquema `env` (3.2) y `frontend/.env.example` con los tres nombres y **sin valores**.
  - `symbol.svg` descargado con `download_assets` del símbolo (`125:13047` / `1:120`).
  - `/dev/tokens`: muestra paleta con su par de contraste, escala tipográfica con una frase con `ñ ¿ ¡ á é í ó ú ü` en cada familia, espaciado, radios y foco.
- Criterios de aceptación:
  - [ ] Los 14 colores y los roles de BRIEF §2 existen con sus hex; `grep -rnE "#[0-9A-Fa-f]{3,8}\b" frontend/src --include=*.astro --include=*.css` solo da `tokens.css`.
  - [ ] Las cuatro familias cargan desde el propio origen (sin peticiones a `fonts.googleapis.com` ni `fonts.gstatic.com` en producción) y `ñ ¿ ¡ á é í ó ú ü` se ven en cada una; si Staatliches no trae `¿ ¡`, se anota en el traspaso.
  - [ ] Cada layout produce `lang="es"`, un solo `main#contenido`, y el enlace "Saltar al contenido" lleva a él.
  - [ ] `--color-red-strong` y `--stroke-control` cumplen BRIEF §11 (≥ 4,5:1 y ≥ 3:1).
  - [ ] Sin `PUBLIC_*`; `npm run build` no exige variables de entorno (valores por defecto; `SUPABASE_ANON_KEY` solo se valida en tiempo de ejecución de las rutas que la usan, T-126).
- Firmas públicas:
  - Variables CSS: nombres de BRIEF §13 y los de "Resultado esperado".
  - `BaseLayout` Props: `{ title: string; description?: string; noindex?: boolean }`; slots `default` y `head`.
  - `StoreLayout` Props: `{ title: string; description?: string; noindex?: boolean; headerVariant?: 'full' | 'compact' }`; slot `default`.
  - `AuthLayout` Props: `{ title: string; description?: string; variant: 'login' | 'register' }`; slots `default` (formulario) y `art` (arte).
  - Módulos: `astro:env/server` exporta `API_BASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
- Pruebas obligatorias (qa-reviewer; T-130): componente de cada layout (Container API: `lang`, `main#contenido`, skip link, `<title>`, `noindex`); unitaria de `tokens.css` (cada variable de BRIEF §13 y §2 declarada; cálculo de contraste de los pares críticos ≥ umbral); búsqueda de valores sueltos (regla de RT-1) como prueba; `npm run check`; `npm run build`; E2E ligero: `/dev/tokens` sin errores de consola y sin peticiones externas de fuentes.
- Diseño (frontend): BRIEF §2–§6 y §13; nodos `125:13186`, `125:13232` (color), `125:13387` (escala), `125:13604` (espaciado), `125:13535` · `125:13554` · `125:13569` (retícula), `125:13581` (contenedor) **solo para verificar un valor dudoso**, y `125:13047` para `download_assets`. Filas de VIEWS: §2 (layouts).
- Revisión manual (el usuario, en `main`): http://localhost:4321/dev/tokens — ver paleta, tipos (con tildes y `¿ ¡`), foco al tabular y el comportamiento a 360 px.
- Seguridad: ninguna clave en el repo; `.env.example` sin valores; las fuentes no abren conexiones a terceros desde el navegador.
- Estado inicial: READY
- Entrega: RT-11; mensaje propuesto `feat(frontend): tokens, fuentes y layouts base (T-116)`.
- IDs reservados: ninguno.
- Escalar si: la API de fuentes de Astro no encuentra una familia en el proveedor Google (proponer archivos `woff2` locales con licencia OFL), o `get_variable_defs` contradice BRIEF §2.

### T-117 — `ui/` lote 1A: marca, acciones y campos
- Objetivo: existen los componentes genéricos de marca, acción y entrada de formulario con todos sus estados.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RNF07, RNF04
- Leer: `BRIEF.md` §1, §7 (Button, IconButton, Input, Checkbox), §8, §11, §12.1–3; `VIEWS.md` §5–§6; RT-1…RT-5.
- Contratos aplicables: ninguno.
- Dependencias: T-116.
- Puede modificar: `frontend/src/components/ui/{Icon,Wordmark,Checkerboard,Button,IconButton,TextLink,Field,Checkbox}.astro`, `frontend/src/components/ui/icons.ts`, `frontend/src/pages/dev/ui-a.astro`.
- Protegido: todo lo demás (en especial `ui/` de T-118, `layouts/`, `lib/`).
- Resultado esperado: los 8 componentes. `Icon`: SVG propios en el estilo del brief (trazo 1,5–2, terminal redondo), sin dependencia. `Button` una sola geometría en píldora con altura fija (BRIEF §12.1), no las del Figma. `Field` con borde `--stroke-control` y fondo (§12.3). Contraste del botón `mint`: ink sobre menta (§12.2).
- Criterios de aceptación:
  - [ ] Cada interactivo tiene reposo, hover, `focus-visible`, activo, deshabilitado y (Button) cargando; el objetivo táctil es ≥ 44 × 44 aunque el dibujo sea de 32.
  - [ ] `Button` con `href` renderiza `<a>`; sin `href`, `<button>` (`type` por defecto `button`); `loading` pone `aria-busy="true"`, impide el doble clic y anuncia "Cargando" a lectores de pantalla.
  - [ ] `IconButton` exige `label` (nombre accesible) y refleja `pressed` con `aria-pressed`.
  - [ ] `Field` enlaza `label` con `for`/`id`; con `error`, `aria-invalid="true"` y `aria-describedby` al mensaje (texto en `--color-red-strong`, con icono, no solo color); `hint` también por `aria-describedby`.
  - [ ] `Icon` sin `label` es `aria-hidden`; con `label`, `role="img"` y `aria-label`.
  - [ ] Wordmark: texto "Valmont" con mayúsculas por CSS; no se deforma ni cambia de color fuera de `ink`/`ivory`. `Checkerboard` es decorativo (`aria-hidden`), sin elementos por módulo (gradiente cónico repetido), y toca el borde del contenedor.
  - [ ] Ningún valor suelto (RT-1).
- Firmas públicas (contra las que QA escribe sus pruebas):
  - `icons.ts`: `export type IconName = 'search'|'heart'|'heart-off'|'shopping-bag'|'message-circle'|'user'|'x'|'send'|'check'|'check-circle'|'x-circle'|'alert-triangle'|'info'|'lock'|'mail'|'eye'|'eye-off'|'clock'|'calendar'|'credit-card'|'chevron-down'|'arrow-right'|'arrow-left'|'grid'|'list'|'menu'|'plus'|'minus'`.
  - `Icon` Props: `{ name: IconName; size?: 16 | 20 | 24 | 32 /* 20 */; label?: string }`.
  - `Wordmark` Props: `{ tone?: 'ink' | 'ivory' /* ink */; href?: string }` (con `href`, es un enlace a `/` con nombre accesible "Valmont, inicio").
  - `Checkerboard` Props: `{ palette?: 'storefront' | 'auth' /* storefront: ink/ivory; auth: forest/mint */; cell?: 16 | 24 | 32 /* 24 */; rows?: 1 | 2 /* 1 */ }`.
  - `Button` Props: `{ variant?: 'primary'|'dark'|'secondary'|'mint' /* primary */; size?: 'md'|'lg' /* md */; href?: string; type?: 'button'|'submit'|'reset'; loading?: boolean; disabled?: boolean; fullWidth?: boolean; iconRight?: IconName } & HTMLAttributes`; slot `default`.
  - `IconButton` Props: `{ icon: IconName; label: string; variant?: 'plain'|'outline' /* outline */; size?: 32|44|56 /* 44 */; pressed?: boolean; href?: string; type?: 'button'|'submit'; disabled?: boolean }`.
  - `TextLink` Props: `{ href: string; arrow?: boolean; tone?: 'ink'|'ivory'|'forest' /* ink */; external?: boolean /* añade rel="noopener noreferrer" y target="_blank" */ }`.
  - `Field` Props: `{ id: string; name: string; label: string; type?: 'text'|'email'|'password'|'tel'|'date'|'search'|'number' /* text */; value?: string; placeholder?: string; autocomplete?: string; inputmode?: string; required?: boolean; disabled?: boolean; readonly?: boolean; error?: string; hint?: string; iconLeft?: IconName; minlength?: number; maxlength?: number; min?: number; max?: number; pattern?: string }`; slot `action` (botón a la derecha, p. ej. el ojo).
  - `Checkbox` Props: `{ id: string; name: string; label?: string; value?: string /* 'on' */; checked?: boolean; required?: boolean; disabled?: boolean; error?: string }`; slot `default` (etiqueta con enlaces; sustituye a `label`).
- Pruebas obligatorias: por criterio, con la Container API (HTML esperado de cada variante y atributo ARIA), contraste de los pares usados (cálculo), `/dev/ui-a` con axe sin violaciones y navegación por teclado (Tab/Espacio/Enter) en E2E; `npm run check`; `npm run build`.
- Diseño (frontend): nodos de BRIEF §7: Button `125:13758`, `55:412`, `43:355` (geometría **no** se copia, §12.1); Input `125:13781`, `32:634`, `43:413`; Checkbox/Toggle `32:648`; Wordmark `125:13037`; Damero `125:13065`; iconos `125:14171`; Link `125:13750`. Matriz VIEWS §6: filas Button, IconButton, TextLink, Field, Checkbox, Checkerboard, Wordmark, Icon.
- Revisión manual (el usuario): http://localhost:4321/dev/ui-a — todos los estados (el kit fuerza hover/foco con clases solo en `/dev`), tabulación y lectura con zoom 200 %.
- Seguridad: `external` añade `rel` seguro; sin `set:html`.
- Estado inicial: BACKLOG (READY al integrar T-116)
- Entrega: RT-11; `feat(frontend): componentes ui de marca, acciones y campos (T-117)`.
- IDs reservados: ninguno.
- Escalar si: un estado exige un token que no existe o el contraste del brief no alcanza para un par.

### T-118 — `ui/` lote 1B: superficies, estado y avisos, y formato
- Objetivo: existen la tarjeta, las etiquetas, el precio, la disponibilidad y los avisos de interfaz, más el formateo de importes y fechas en `es-PE`.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF02.08, RF09.02, RNF07 · D-015, D-037, D-041 (P-3)
- Leer: `BRIEF.md` §7 (Card, Badge, Chip, Precio, Disponibilidad), §10, §11; `VIEWS.md` §4.5 (tarjeta), §9 (H-14, H-26), §10 (P-3); catalog SPEC §7 (`Availability`, `Money`); RT-1…RT-7.
- Contratos aplicables: `Money` (D-015) y `Availability` de catalog §7; el precio con promoción de promotions §7 (`original_price`, `discount_amount`, ambos `null` sin descuento).
- Dependencias: T-116. `Notice`/`EmptyState` importan `Icon` (T-117): se pueden escribir en paralelo con la firma cerrada, pero se integran después de T-117.
- Puede modificar: `frontend/src/components/ui/{Card,Badge,Chip,Price,Availability,Notice,EmptyState,Skeleton}.astro`, `frontend/src/components/ui/availability.ts`, `frontend/src/lib/format.ts`, `frontend/src/pages/dev/ui-b.astro`.
- Protegido: lo no listado; en especial `ui/` de T-117 y `lib/api/**`.
- Resultado esperado: los 8 componentes y `lib/format.ts`. Sombras ninguna (superficies planas con borde, BRIEF §4). El precio usa `font-variant-numeric: tabular-nums`.
- Criterios de aceptación:
  - [ ] `formatMoney`: `{amount: 8450000}` → `S/ 84,500`; `{amount: 1062550}` → `S/ 10,625.50`; `{amount: 5}` → `S/ 0.05`; nunca calcula (solo formatea).
  - [ ] `Price` con `originalPrice` y `discountAmount` no nulos pinta el vigente, el original tachado en `<del>` con texto oculto "Precio original" y "Ahorras S/ X" visible; con ambos `null`, solo el vigente.
  - [ ] `Availability` cubre los 4 estados con **texto + punto** (no solo color): `in_stock` "En stock", `low_stock` "Quedan pocas unidades", `out_of_stock` "Agotado", `on_request` "Bajo pedido, entrega estimada en N días" (N = `lead_time_days`; si es `null`, "Bajo pedido"). Nunca muestra cantidades.
  - [ ] `Notice`: `error` usa `role="alert"`, el resto `role="status"`; incluye icono y texto, no solo color; slot `actions`.
  - [ ] `EmptyState` con encabezado del nivel pedido y slot `action`; `Skeleton` es `aria-hidden` y se detiene con `prefers-reduced-motion`.
  - [ ] `Chip` como enlace (`a`) marca `aria-current="true"` si está activo; `as="span"` + `aria-disabled="true"` es no interactivo (D-041 P-2); la variante removible tiene un enlace "Quitar filtro {label}".
  - [ ] `Badge` de producto y de estado según BRIEF §7 (colores de los 4 estados de pedido: amarillo, forest + blanco, outline, ciruela + blanco).
  - [ ] Sin valores sueltos.
- Firmas públicas:
  - `Card` Props: `{ as?: 'div'|'article'|'section'|'li' /* div */; tone?: 'surface'|'ink'|'forest' /* surface */; padding?: 'sm'|'md'|'lg' /* md */; outline?: 'strong'|'soft' /* strong */ }`; slot `default`.
  - `Badge` Props: `{ kind?: 'status'|'product'|'count' /* status */; tone?: 'yellow'|'forest'|'outline'|'plum'|'mint'|'red' /* outline */ }`; slot `default`.
  - `Chip` Props: `{ label: string; as?: 'a'|'button'|'span' /* a */; href?: string; active?: boolean; tone?: 'forest'|'outline'|'yellow'|'mint'|'red' /* outline */; removeHref?: string }`.
  - `Price` Props: `{ price: Money; originalPrice?: Money | null; discountAmount?: Money | null; size?: 'sm'|'md'|'lg' /* md */; align?: 'start'|'end' /* start */ }`.
  - `Availability` Props: `{ availability: { status: 'in_stock'|'low_stock'|'out_of_stock'|'on_request'; lead_time_days: number | null }; showLabel?: boolean /* true */ }`; `availability.ts` exporta `availabilityLabel(a): string`.
  - `Notice` Props: `{ tone?: 'info'|'success'|'error'|'warning' /* info */; title?: string }`; slots `default`, `actions`.
  - `EmptyState` Props: `{ title: string; description?: string; icon?: IconName; headingLevel?: 2|3|4 /* 2 */ }`; slot `action`.
  - `Skeleton` Props: `{ variant?: 'line'|'block'|'card' /* line */; lines?: number /* 1 */; width?: string; height?: string }`.
  - `lib/format.ts`: `formatMoney`, `formatDate`, `formatDateOnly` (3.4).
- Pruebas obligatorias: unitarias de `format.ts` (tabla de importes enteros y con fracción, miles, cero, importes grandes; fechas en el borde de día UTC/Lima: `2026-08-16T03:00:00Z` es 15 de agosto en Lima; `estimated_delivery_on` sin desplazamiento); Container API de cada componente y variante (roles ARIA, texto de los 4 estados, `<del>`); `/dev/ui-b` con axe; `npm run check`; `npm run build`.
- Diseño (frontend): Card `51:395`; badges `54:380`, `54:397`, `54:413`, `54:429` y de producto `51:398`; Chip `125:13798`, `54:357`; Precio `51:395`, `55:397`; Disponibilidad `55:400`. Notice, EmptyState y Skeleton **no están en Figma** (BRIEF §12): se diseñan desde tokens. VIEWS §6: filas Card, Badge, Chip, Price, Availability, Notice, EmptyState, Skeleton.
- Revisión manual (el usuario): http://localhost:4321/dev/ui-b — precios con y sin promoción, los cuatro estados de disponibilidad, avisos y vacío.
- Seguridad: los avisos escriben texto (no HTML) venido del servidor.
- Estado inicial: BACKLOG (READY al integrar T-116)
- Entrega: RT-11; `feat(frontend): componentes ui de superficie, precio y avisos y formato es-PE (T-118)`.
- IDs reservados: ninguno.
- Escalar si: `Intl` de Node no emite `S/` con `es-PE` (ICU recortado): se propone empaquetar los datos de `Intl` o formatear a mano con las mismas reglas.

### T-119 — Cabecera, pie y título de página
- Objetivo: todas las páginas comparten una cabecera con carrito, cuenta, lista de deseos y búsqueda (P-1), un pie con datos de contacto únicos y el título de página.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF02.02, RF03.01, RF10.01, RNF04, RNF07 · D-041 (P-1)
- Leer: `BRIEF.md` §1 (lockup, damero), §6, §8, §12.8; `VIEWS.md` §3, §4.5 (título), §9 (H-22, H-23), §10 (P-1); los componentes de T-117 y T-118.
- Contratos aplicables: ninguno (los contadores de carrito y deseos **no** van en esta versión: G-7).
- Dependencias: T-117, T-118.
- Puede modificar: `frontend/src/components/layout/{SiteHeader,SiteFooter,PageTitle}.astro`, `frontend/src/lib/site.ts`, `frontend/src/layouts/{StoreLayout,AuthLayout}.astro` (solo para insertar cabecera y pie), `frontend/src/pages/dev/layout.astro`.
- Protegido: `ui/**`, `BaseLayout`, `astro.config.mjs`, `lib/api/**`.
- Resultado esperado:
  - `SiteHeader` `full`: `Wordmark` con símbolo y descriptor, `<nav aria-label="Principal">` con **Relojes** `/relojes`, **Nosotros** `/nosotros`, **Contacto** `/nosotros#contacto` (enlaces fijos, P-1); formulario de búsqueda (`<form role="search" method="get" action="/relojes">` con `q`, ≤ 100); accesos con `IconButton` a `/cuenta/lista-de-deseos` ("Lista de deseos"), `/carrito` ("Carrito") y `/cuenta` ("Mi cuenta"); damero `storefront` al pie. `compact`: wordmark + Nosotros y Contacto, sin accesos ni damero.
  - Menú móvil sin framework: botón con `popovertarget` y `popover` (`<nav>` dentro), cierra con `Esc` y al elegir; la búsqueda se pliega dentro. Sin JavaScript propio si el navegador lo soporta; si hace falta, un `<script>` < 30 líneas.
  - `SiteFooter`: enlaces (Relojes, Nosotros, Contacto, Privacidad `/privacidad`, Términos `/terminos`), teléfono y correo de `lib/site.ts`, wordmark gigante decorativo, "© 2026 Valmont. Todos los derechos reservados.", damero.
  - `lib/site.ts`: `SITE` (nombre, descriptor, teléfono `+51 (1) 625-4500`, correo `contacto@valmont.pe`, Instagram `@valmontperu`) y `PRIVACY_VERSION = '2026-10'`. Fuente única del contacto (H-22).
  - `PageTitle` y cableado en `StoreLayout` (cabecera `full` salvo `headerVariant="compact"`) y `AuthLayout` (cabecera `compact`).
- Criterios de aceptación:
  - [ ] Existe un único `h1` por página (lo pone `PageTitle`, no la cabecera); `aria-current="page"` en el enlace de la ruta actual.
  - [ ] Los tres accesos tienen nombre accesible y objetivo ≥ 44 × 44; el enlace de cuenta apunta **siempre** a `/cuenta` (el servidor decide: redirige a `/ingresar` sin sesión; así sirve también en páginas estáticas).
  - [ ] La cabecera no pinta datos por usuario (invariante: las páginas públicas pueden llevar `Cache-Control: public`; si se añaden contadores, pasan a `private`).
  - [ ] En 360 px no hay desbordamiento horizontal; el menú móvil se opera con teclado y devuelve el foco al botón al cerrar.
  - [ ] El damero ocupa el 100 % del contenedor con `overflow: clip` (BRIEF §6), no un ancho fijo.
  - [ ] Sin valores sueltos.
- Firmas públicas:
  - `SiteHeader` Props: `{ variant?: 'full' | 'compact' /* full */; currentPath?: string /* Astro.url.pathname */ }`.
  - `SiteFooter` Props: ninguno.
  - `PageTitle` Props: `{ title: string; kicker?: string; description?: string; align?: 'start' | 'center' /* start */; level?: 1 | 2 /* 1 */ }`; slot `meta`.
  - `lib/site.ts`: `export const SITE: { name: string; tagline: string; phone: string; email: string; instagram: { label: string; href: string } }; export const PRIVACY_VERSION: string`.
- Pruebas obligatorias: Container API (landmarks, enlaces y `aria-current`, búsqueda `action`/`method`/`name="q"`, variante `compact`, un solo `h1` con `PageTitle`); E2E a 1280, 800 y 360 (sin desbordamiento, menú móvil con teclado, `Esc`); axe; `npm run check`; `npm run build`.
- Diseño (frontend): `SiteHeader` `1:116` (desktop), `1:709` (tablet), `1:780` (mobile), compacto `32:577`, copias `51:671`, `56:306`, `54:602`, `42:258`, `43:578` (solo para ver variaciones, una vez); `SiteFooter` `1:235`; títulos `51:342`, `40:699`, `54:347`. Los accesos de cuenta, carrito, deseos y búsqueda **no existen en Figma** (P-1): se diseñan con los iconos del brief. Menú móvil no dibujado: se diseña con tokens. VIEWS: §3, matriz filas SiteHeader, SiteFooter, PageTitle.
- Revisión manual (el usuario): http://localhost:4321/dev/layout — cabecera y pie a tres anchos; tabular por la cabecera; abrir y cerrar el menú móvil.
- Seguridad: la búsqueda va por GET y no registra el término; los enlaces externos (Instagram) con `rel` seguro.
- Estado inicial: BACKLOG (depende de T-117 y T-118)
- Entrega: RT-11; `feat(frontend): cabecera, pie y título de página (T-119)`.
- IDs reservados: ninguno.
- Escalar si: el usuario quiere contadores en la cabecera (rompe la caché pública y exige datos por usuario en cada página).

### T-120 — Cliente de API del servidor y de catálogo
- Objetivo: existe el único punto de acceso a la API desde el servidor de Astro, con errores tipados, y las funciones y tipos de catalog que consumen portada, catálogo y ficha.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui (lib) · Requisitos: RF02.01–08, RF09.02
- Leer: `docs/modules.md` §5 y §6; catalog SPEC §7 (esquemas y parámetros); `backend/src/valmont/modules/catalog/adapters/http.py` (campos reales: `original_price`, `discount_amount` en `ProductSummaryOut`; `ProductSort`); `docs/modules/promotions/SPEC.md` §7 (precio); contratos 3.1.
- Contratos aplicables: catalog §7 (APROBADO) y el OpenAPI real.
- Dependencias: T-116 (esquema de variables de entorno).
- Puede modificar: `frontend/src/lib/api/{http,server,catalog}.ts`.
- Protegido: `lib/format.ts`, componentes, páginas, `astro.config.mjs`, `backend/**`.
- Resultado esperado: contratos 3.1 y el módulo de catálogo con tipos exactos del OpenAPI. Los tipos nulos del contrato se conservan (`movement`, `case_material`, `case_diameter_mm`, `water_resistance_m` pueden ser `null`).
- Criterios de aceptación:
  - [ ] `serverTransport` antepone `API_BASE_URL + '/api/v1'`, envía `Accept: application/json`, añade `Authorization: Bearer` solo si hay token y corta a los 8 s con `ApiError` `code: 'timeout'`.
  - [ ] Un cuerpo de error `{"error":{"code","message","details"}}` se convierte en `ApiError` con esos campos y el `status`; un fallo de red es `status: 0`, `code: 'network'`; un cuerpo no JSON o sin el formato, `code: 'invalid_response'`.
  - [ ] `toQueryString` omite `undefined`, `null` y `''`, repite las claves de los arrays y ordena de forma estable; escapa valores.
  - [ ] `getProduct` con 404 lanza `ApiError` con `status: 404`; `listProducts` con 422 lanza `ApiError` con `details`.
  - [ ] Ninguna función acepta ni envía precios, totales o ids de usuario.
- Firmas públicas:
  - `http.ts` y `server.ts`: contratos 3.1.
  - `catalog.ts`:
    ```ts
    export type Category = { slug: string; name: string; description: string | null };
    export type AttributeValue = { code: string; label: string };
    export type ProductImage = { id: string; url: string; alt: string };
    export type Availability = { status: 'in_stock'|'low_stock'|'out_of_stock'|'on_request'; lead_time_days: number | null };
    export type ProductSummary = { id: string; slug: string; sku: string; name: string;
      category: { slug: string; name: string }; price: Money; original_price: Money | null; discount_amount: Money | null;
      movement: AttributeValue | null; case_material: AttributeValue | null; case_diameter_mm: number | null;
      water_resistance_m: number | null; main_image: ProductImage; availability: Availability };
    export type ProductDetail = ProductSummary & { description: string; specs: { label: string; value: string }[]; images: ProductImage[]; related: ProductSummary[] };
    export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'relevance';
    export type ProductFilters = { q?: string; category?: string; movement?: string; case_material?: string;
      case_diameter_mm_min?: number; case_diameter_mm_max?: number; water_resistance_m_min?: number;
      price_min?: number; price_max?: number /* céntimos */; available?: boolean; sort?: ProductSort; page?: number; page_size?: number };
    export function listProducts(t: Transport, f?: ProductFilters): Promise<Page<ProductSummary>>;
    export function getProduct(t: Transport, slug: string): Promise<ProductDetail>;
    export function listCategories(t: Transport): Promise<Category[]>;
    export function getAttributes(t: Transport): Promise<{ movements: AttributeValue[]; case_materials: AttributeValue[] }>;
    ```
    `available: true` se envía como `available=true`; `false` o ausente no se envía. Verificar los nombres contra `/openapi.json` al implementar; si difieren, gana el OpenAPI y se registra.
- Pruebas obligatorias (qa-reviewer): unitarias con `fetch` simulado por ruta: URL final (con y sin filtros), cabeceras, mapeo de cada error (404, 422, 5xx, red, tiempo agotado, cuerpo no JSON), `toQueryString`; prueba de contrato contra una muestra del OpenAPI (nombres de campos); `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible; se ejerce en T-121, T-124 y T-125.
- Seguridad: no registra cuerpos ni cabeceras; no acepta URLs absolutas en `path` (solo rutas que empiezan por `/`); `Authorization` solo se añade si el llamador lo pasa.
- Estado inicial: BACKLOG (READY al integrar T-116)
- Entrega: RT-11; `feat(frontend): cliente de API del servidor y de catálogo (T-120)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI real difiere de catalog §7 o necesita un campo que el contrato no ofrece.

### T-121 — Portada `/`
- Objetivo: la portada presenta la marca y lleva al catálogo, con los mosaicos de colección tomados de las categorías reales.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF02.01 · D-041 (P-2)
- Leer: `VIEWS.md` §4.1, §9 (H-06), §10 (P-2); `BRIEF.md` §9, §10; T-118 y T-119; `lib/api/catalog.ts`.
- Contratos aplicables: `GET /api/v1/catalog/categories` y `GET /api/v1/catalog/products?sort=newest&page_size=1` (catalog §7).
- Dependencias: T-118, T-119, T-120.
- Puede modificar: `frontend/src/pages/index.astro`, `frontend/src/components/home/{HeroCta,ManifestoBlock,CollectionTile,CollectionLinks,StoreBanner,FeaturedProduct}.astro`, `frontend/src/data/home.ts`, `frontend/src/assets/home/**`.
- Protegido: `ui/**`, `layout/**`, `lib/**`.
- Resultado esperado: la página (`prerender = false`, `Cache-Control: public, max-age=60`) con las secciones de `1:187`…`1:231`. Textos de marca en `data/home.ts` (en español, sin lorem ni francés). Los 3 mosaicos y los enlaces tipográficos son las primeras categorías por `position` (`/relojes?category=<slug>`); el bloque de producto protagonista usa el reloj más reciente (`sort=newest`, `page_size=1`) con `Price` y su ficha; la invitación a "boutiques" enlaza a `/nosotros#contacto`.
- Criterios de aceptación:
  - [ ] Los mosaicos enlazan a categorías existentes (no se inventan colecciones); con `categories` vacío o error de API la página sigue sirviéndose: un único enlace "Ver todos los relojes" a `/relojes`, sin `Notice` de error ni 500.
  - [ ] El bloque "Novedad" solo aparece si hay producto; muestra precio vigente con `Price`; sin imagen, bloque de color del token.
  - [ ] Un solo `h1` (el del hero); `alt` de las fotos descriptivo; la imagen de LCP sin `loading="lazy"`.
  - [ ] Apila correctamente a 800 y 375 (dibujados en Figma: `1:658`, `1:779`); sin desbordamiento a 360.
  - [ ] No hay `ChatWidget` (llega con el contrato de assistant) ni "Boutiques/Tiendas" como pantalla (P-1).
- Firmas públicas:
  - `HeroCta` Props: `{ title: string; ctaLabel: string; ctaHref: string; image: { src: ImageMetadata | string; alt: string } }`.
  - `ManifestoBlock` Props: `{ text: string; linkLabel: string; linkHref: string }`.
  - `CollectionTile` Props: `{ title: string; href: string; image?: { src: ImageMetadata | string; alt: string } | null }`.
  - `CollectionLinks` Props: `{ links: { label: string; href: string }[] }`.
  - `StoreBanner` Props: `{ title: string; text: string; linkLabel: string; linkHref: string; image?: { src: ImageMetadata | string; alt: string } | null }`.
  - `FeaturedProduct` Props: `{ product: ProductSummary }`.
  - Ruta `/` (GET, SSR).
- Pruebas obligatorias: Container API de cada componente (props → HTML; `image` nula); E2E con la API simulada o real: con categorías (3 mosaicos con `href` correcto), con lista vacía y con API caída (página 200 y enlace de respaldo); axe; capturas a 1280, 800 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): `1:1283` (Desktop `1:115`, Tablet `1:658`, Mobile `1:779`); secciones `1:187` (CTA), `1:193` (manifiesto), `1:197` (producto protagonista), `1:203` (mosaicos), `1:226` (enlaces), `1:231` (invitación), `Main` `1:186`. Imágenes con `download_assets` (RT-6). VIEWS §4.1.
- Revisión manual (el usuario): http://localhost:4321/ con el catálogo sembrado (`seed_dev`): mosaicos con las categorías demo, enlace al catálogo filtrado; apagar el backend y recargar (la portada sigue).
- Seguridad: URLs de imagen solo del contrato (Storage) o de `assets`; sin `set:html`.
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): portada con categorías reales (T-121)`.
- IDs reservados: ninguno.
- Escalar si: el usuario prefiere portada estática (los mosaicos pasan a `/relojes`) o quiere un "destacado" administrable (requiere ampliar catalog, P-2 B).

### T-122 — "Nosotros" y páginas legales
- Objetivo: el visitante lee la historia y el contacto de la marca (contenido de demostración) y existen las páginas de privacidad y términos a las que enlazan el pie y el registro.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RNF10 (consentimiento y política) · D-041 (P-9), D-024
- Leer: `VIEWS.md` §4.2, §9 (H-22), §10 (P-9); `BRIEF.md` §10; `lib/site.ts`; `DefinitionList` de T-123.
- Contratos aplicables: ninguno (estático).
- Dependencias: T-119, T-123.
- Puede modificar: `frontend/src/pages/{nosotros,privacidad,terminos}.astro`, `frontend/src/components/about/{AwardsList,ContactBlock}.astro`, `frontend/src/data/about.ts`, `frontend/src/data/legal.ts`, `frontend/src/assets/about/**`.
- Protegido: `ui/**`, `layout/**`, `lib/site.ts`.
- Resultado esperado: tres páginas **estáticas** (`prerender = true`). "Nosotros" con las secciones `1:383`, `1:388` (reconocimientos + imagen) y `1:419` (`id="contacto"`, contacto desde `SITE`). Los textos, reconocimientos y "Est. …" se **redactan** coherentes con la marca (ficticios, P-9) y cada sección con contenido de demostración lleva `data-demo-content` y una etiqueta visible discreta "Contenido de demostración" (para la lista de lanzamiento: `grep -rn data-demo-content`). `/privacidad` y `/terminos`: texto de demostración con los elementos de la Ley 29733 (responsable, finalidad, derechos de acceso, rectificación, cancelación y oposición, plazo, versión `PRIVACY_VERSION`) y su fecha.
- Criterios de aceptación:
  - [ ] Teléfono, correo y red salen de `SITE`; el mismo teléfono en pie y en "Nosotros" (H-22).
  - [ ] Cada página: un `h1`, jerarquía de encabezados sin saltos, longitud de línea de 55–75 caracteres en texto largo, `alt` descriptivo.
  - [ ] `data-demo-content` presente en cada bloque de demostración; ningún dato de Figma (reconocimientos 2022–2025, "Est. 2005", `@valmontperu` si no coincide con `SITE`) se copia sin pasar por `data/about.ts`.
  - [ ] Responsive a 1280, 800 y 375 (dibujado en Figma: `1:381`, `1:436`, `1:491`).
- Firmas públicas:
  - `AwardsList` Props: `{ items: { year: number; title: string; description?: string }[] }`.
  - `ContactBlock` Props: `{ phone: string; email: string; instagram: { label: string; href: string }; image?: { src: ImageMetadata | string; alt: string } | null }`.
  - Rutas `/nosotros`, `/privacidad`, `/terminos` (GET, estáticas); ancla `#contacto`.
- Pruebas obligatorias: Container API (props → HTML, `data-demo-content`, un `h1`), prueba de que el pie y `/nosotros` muestran el mismo teléfono, E2E (las tres rutas responden 200, ancla `#contacto`, enlaces del pie) y axe; `npm run check`; `npm run build` (las tres rutas aparecen como estáticas).
- Diseño (frontend): `1:1284` (Desktop `1:381`, Tablet `1:436`, Mobile `1:491`); `1:383`, `1:388`, `1:391`, `1:419`. `/privacidad` y `/terminos` **no existen en Figma**: se diseñan con tokens y `PageTitle`.
- Revisión manual (el usuario): http://localhost:4321/nosotros, `/privacidad`, `/terminos`; localizar la etiqueta de demostración.
- Seguridad: sin datos personales reales; el contenido de demostración queda marcado para retirarlo antes de producción (lista de lanzamiento).
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): nosotros y páginas legales de demostración (T-122)`.
- IDs reservados: ninguno.
- Escalar si: el usuario entrega texto legal real (sustituye `data/legal.ts`), o quiere publicar los reconocimientos de Figma (P-9 B exige confirmar su veracidad).

### T-123 — Migas, paginación, lista de definiciones, `ProductCard` y `ProductGrid`
- Objetivo: existen los componentes de producto y de navegación que reutilizan catálogo, ficha y, después, lista de deseos.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF02.01, RF02.03, RF02.05, RF02.07, RF02.08, RF09.02, RNF07
- Leer: `VIEWS.md` §4.5 (tarjeta), §4.6, §4.12, §5, §6 (matriz: ProductCard 4 variantes), §9 (H-02, H-04); `BRIEF.md` §7 (Card de producto, Breadcrumb, Pagination), §9; T-118; tipos de T-120.
- Contratos aplicables: `ProductSummary` (3 / T-120).
- Dependencias: T-117, T-118, T-120 (solo tipos).
- Puede modificar: `frontend/src/components/ui/{Breadcrumb,Pagination,DefinitionList}.astro`, `frontend/src/components/catalog/{ProductCard,ProductGrid}.astro`, `frontend/src/components/catalog/spec-line.ts`, `frontend/src/pages/dev/products.astro`.
- Protegido: `ui/` de T-117/T-118, páginas, `lib/api/**`.
- Resultado esperado: los 5 componentes. `ProductCard` es **un enlace único** sobre la tarjeta (patrón de enlace extendido, sin enlaces anidados); la acción de corazón no entra todavía (la añade la tarea de `WishlistToggle`, que modifica este archivo: ver "Ajustes propuestos"). Sin badges "Nuevo"/"Edición limitada" (no hay dato: H-02, D-041 P-2).
- Criterios de aceptación:
  - [ ] Cada variante usa los mismos datos de `ProductSummary`; imagen con relación de aspecto única por variante (PROPUESTA de BRIEF §12.5: 4:5 en `store` y `wishlist`, 1:1 en `related` y `compact`), `alt` del contrato, `width`/`height`, `loading="lazy"` salvo `priority`.
  - [ ] La ficha corta es `{case_diameter_mm}mm · {movement.label} · {case_material.label}` y **omite los nulos** sin dejar separadores huérfanos (RF02.07); si los tres son nulos, no se pinta la línea.
  - [ ] El precio sale de `Price` con `original_price` y `discount_amount`; la disponibilidad se muestra con `Availability` salvo en `compact`.
  - [ ] `ProductGrid` es una lista (`ul`) con 1 columna en 360, 2 en 800 y 3 en 1280 (container query) y acepta el encabezado accesible `label`.
  - [ ] `Breadcrumb`: `nav` con `aria-label`, `ol`, último elemento sin enlace y con `aria-current="page"`.
  - [ ] `Pagination`: no se pinta si `total <= pageSize`; página actual con `aria-current="page"`, "Anterior"/"Siguiente" con `rel`, deshabilitados (sin enlace) en los extremos, ventana de páginas con elipsis sin saltos de foco; cada enlace es un `<a>` (funciona sin JS).
  - [ ] `DefinitionList` genera `<dl>` con `<dt>`/`<dd>` y admite 1 o 2 columnas por container query.
- Firmas públicas:
  - `Breadcrumb` Props: `{ items: { label: string; href?: string }[] }`.
  - `Pagination` Props: `{ page: number; pageSize: number; total: number; hrefFor: (page: number) => string; siblings?: number /* 1 */ }`.
  - `DefinitionList` Props: `{ items: { term: string; description: string }[]; columns?: 1 | 2 /* 1 */ }`.
  - `ProductCard` Props: `{ product: ProductSummary; variant?: 'store'|'related'|'wishlist'|'compact' /* store */; headingLevel?: 2 | 3 | 4 /* 3 */; priority?: boolean /* false */ }`; slot `action` (reservado).
  - `ProductGrid` Props: `{ products: ProductSummary[]; variant?: 'store'|'related'|'wishlist'|'compact' /* store */; label: string; headingLevel?: 2 | 3 | 4 }` (envuelve cada tarjeta en `li`).
  - `spec-line.ts`: `export function specLine(p: Pick<ProductSummary, 'case_diameter_mm'|'movement'|'case_material'>): string | null`.
- Pruebas obligatorias: unitarias de `specLine` (los 8 casos de nulos); Container API de cada variante (un único `<a>` por tarjeta, `alt`, precio con y sin promoción, `Availability`, `priority`); `Pagination` (1 página, primera, intermedia, última, muchas páginas, `hrefFor` llamado con cada número); axe sobre `/dev/products`; `npm run check`; `npm run build`.
- Diseño (frontend): tarjeta tienda `51:395`, relacionados `55:497`, wishlist `40:706`, compacta `40:753` (3 tarjetas); Breadcrumb `51:336`, `55:371`; Paginación `51:554`, `54:440`; tabla de especificaciones `55:419` (para `DefinitionList`). VIEWS §6: filas ProductCard, ProductGrid, Breadcrumb, Pagination, DefinitionList.
- Revisión manual (el usuario): http://localhost:4321/dev/products — las cuatro variantes con datos de ejemplo (precio con promoción, agotado, bajo pedido, sin imagen), paginación en varios estados.
- Seguridad: texto de producto como texto (nunca `set:html`).
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): tarjetas de producto, migas, paginación y lista de definiciones (T-123)`.
- IDs reservados: ninguno.
- Escalar si: Figma o el usuario piden badges, o una relación de aspecto distinta de la propuesta.

### T-124 — Catálogo `/relojes`
- Objetivo: el visitante explora los relojes, filtra y ordena con parámetros de URL (compartible y sin JavaScript) y navega por páginas.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF02.01–04, RF02.08, RF09.02, RNF01 · D-041 (P-2, P-3)
- Leer: `VIEWS.md` §4.5, §9 (H-02…H-04, H-23, H-24), §10 (P-2); catalog §7 (parámetros) y `ProductSort`; T-120, T-123.
- Contratos aplicables: `GET /api/v1/catalog/products`, `/categories`, `/attributes`.
- Dependencias: T-119, T-120, T-123.
- Puede modificar: `frontend/src/pages/relojes/index.astro`, `frontend/src/components/catalog/{FilterBar,ActiveFilters,FeaturedBanner}.astro`, `frontend/src/lib/catalog/query.ts`, `frontend/src/data/featured.ts`.
- Protegido: `ProductCard` y demás componentes de T-123, `lib/api/**`, `pages/relojes/[slug].astro`.
- Resultado esperado: página SSR (`prerender = false`, `Cache-Control: public, max-age=30, stale-while-revalidate=60`) con migas (Inicio › Relojes [› categoría]), `PageTitle` "Nuestros relojes" con "{total} modelos" (singular con 1), `FilterBar`, chips de filtros activos con "Limpiar todo", `ProductGrid` y `Pagination`. Los filtros son un `<form method="get" action="/relojes">` con botón "Aplicar" (sin envío automático al cambiar: WCAG 3.2.2). Una sola petición a `listProducts` más `listCategories` y `getAttributes` en paralelo (`Promise.all`).
  - **Parámetros de URL** (mismos nombres que la API, salvo precio): `q`, `category`, `movement`, `case_material`, `price_min`, `price_max` (**en soles enteros en la URL**; `parseCatalogQuery` los convierte a céntimos para la API), `available=1`, `sort`, `page`.
  - **Estático y no interactivo (D-041 P-2):** el desplegable "Complicación" (uno solo, BRIEF §12.4), el interruptor cuadrícula/lista y el banner `FeaturedBanner` ("Destacado del mes"; texto de `data/featured.ts`, **sin botón ni enlace**, marcado "Contenido de demostración" con `data-demo-content`). Los controles estáticos van fuera del `<form>`, con `aria-disabled="true"` y fuera del orden de tabulación.
  - La etiqueta del filtro de `available` es "Solo disponibles" (excluye solo agotados: incluye bajo pedido).
- Criterios de aceptación:
  - [ ] Cada filtro del contrato (categoría, movimiento, material, precio mín./máx., disponibles, orden) funciona sin JavaScript y se refleja en la URL; recargar o compartir la URL reproduce el listado.
  - [ ] `parseCatalogQuery` descarta valores desconocidos (orden no listado, `page` no numérico o < 1, precios negativos o no enteros) y marca `invalid` sin lanzar; `price_min > price_max` se corrige no enviando la petición y mostrando `Notice` de error con el enlace "Limpiar filtros".
  - [ ] Estados: **vacío** ("Ningún reloj coincide con tu búsqueda" + acción "Limpiar filtros"; también con `category` desconocida, que el servidor devuelve como `items: []`), **error** (422 → `Notice` con "Revisa los filtros"; 5xx o red → `Notice` "No pudimos cargar los relojes" con enlace "Reintentar" a la misma URL y estado HTTP 502), **éxito**. Una página fuera de rango (`page` > última) redirige a la última o muestra vacío con enlace a la página 1 (decisión del desarrollador, anotada).
  - [ ] Los chips de filtros activos dan el nombre (`label`) del atributo y el enlace "Quitar" regenera la URL sin ese filtro y sin `page`.
  - [ ] Cambiar un filtro reinicia `page` a 1.
  - [ ] `q` ≤ 100 caracteres (el servidor responde 422 si no): se recorta en `parseCatalogQuery`.
  - [ ] Las imágenes de LCP (primeras 3 tarjetas) con `priority`.
- Firmas públicas:
  - `lib/catalog/query.ts`:
    ```ts
    export type CatalogQuery = { q?: string; category?: string; movement?: string; case_material?: string; price_min_soles?: number; price_max_soles?: number; available?: boolean; sort?: ProductSort; page: number };
    export function parseCatalogQuery(sp: URLSearchParams): { query: CatalogQuery; filters: ProductFilters; invalid: boolean };   // filters: céntimos y page_size = 24
    export function catalogHref(q: Partial<CatalogQuery>): string;   // '/relojes?…' ordenado y sin valores vacíos; omite page=1
    export function activeChips(q: CatalogQuery, lookups: { categories: Category[]; movements: AttributeValue[]; case_materials: AttributeValue[] }): { label: string; removeHref: string }[];
    ```
  - `FilterBar` Props: `{ categories: Category[]; movements: AttributeValue[]; materials: AttributeValue[]; query: CatalogQuery; action?: string /* '/relojes' */ }`.
  - `ActiveFilters` Props: `{ chips: { label: string; removeHref: string }[]; clearHref: string }`.
  - `FeaturedBanner` Props: `{ kicker: string; title: string; description?: string; price?: Money }`.
  - Ruta `GET /relojes?…`.
- Pruebas obligatorias: unitarias de `parseCatalogQuery`/`catalogHref`/`activeChips` (parámetros inválidos, ida y vuelta, soles↔céntimos, reinicio de `page`); Container API de `FilterBar` (valores preseleccionados, campos fuera del `form` para los estáticos) y `ActiveFilters`; E2E contra el stack sembrado: filtrar por categoría/movimiento/material, rango de precio, solo disponibles, ordenar por precio, paginar (24 por página), sin resultados, URL inválida, API caída (502 con reintento); axe; capturas a 1280 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): `51:323`; `51:336` (migas), `51:342` (título), `51:345` (banner), `51:357` (barra de filtros: `51:366` y `51:369` son el mismo "Complicación"), `51:394` (rejilla), `51:554` (paginación). VIEWS §4.5.
- Revisión manual (el usuario): http://localhost:4321/relojes — filtrar, ordenar, copiar la URL en otra pestaña, buscar algo inexistente, apagar el backend y recargar.
- Seguridad: valores de la URL se validan antes de llegar a la API y se escapan al pintarse; no se reenvía ningún parámetro desconocido.
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): catálogo con filtros por URL y paginación (T-124)`.
- IDs reservados: ninguno.
- Escalar si: el usuario quiere el filtro "Complicación" funcional, "En stock / Por encargo" por separado o buscador con sugerencias (requiere ampliar catalog con `api-contract-review`).

### T-125 — Ficha de producto `/relojes/[slug]` y página 404
- Objetivo: el visitante ve el detalle completo de un reloj (galería, precio vigente, disponibilidad, especificaciones, relacionados) y una página 404 coherente para lo inexistente.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF02.05–08, RF09.02, RF03.01 (punto de entrada del carrito) · D-024
- Leer: `VIEWS.md` §4.6, §9 (H-04, H-05, H-07, H-13), §10 (P-2); catalog §7 (`ProductDetail`); T-118, T-123.
- Contratos aplicables: `GET /api/v1/catalog/products/{slug}` (404 si no existe o no está publicado).
- Dependencias: T-119, T-120, T-123.
- Puede modificar: `frontend/src/pages/relojes/[slug].astro`, `frontend/src/pages/404.astro`, `frontend/src/components/catalog/{ProductGallery,BuyBox}.astro`, `frontend/src/components/catalog/spec-rows.ts`.
- Protegido: `ProductCard` y demás de T-123, `lib/api/**`, `pages/relojes/index.astro`.
- Resultado esperado:
  - Página SSR (`Cache-Control: public, max-age=30, stale-while-revalidate=60`) con migas, galería (principal 712 × 593 y miniaturas; sin JavaScript las miniaturas son enlaces a la imagen; con JavaScript, un `<script>` < 30 líneas cambia la principal y `aria-current`), `BuyBox` (colección, `h1` con el nombre, "Ref. {sku}", `Price` con promoción, "IGV incluido" fijo [H-13], `Availability`, slot `actions` vacío hasta T-060, enlace "Consultar con un asesor" a `/nosotros#contacto`), `DefinitionList` de especificaciones y relacionados (`ProductGrid variant="related"`, solo si hay).
  - `spec-rows.ts` construye las filas: Referencia (`sku`), Movimiento, Diámetro de caja, Material de caja y Resistencia al agua (solo los no nulos) y a continuación `specs[]` en el orden del servidor, sin repetir una etiqueta ya mostrada.
  - `404.astro`: `EmptyState` "Esta página no existe" + enlace al catálogo; sirve de destino de `Astro.rewrite('/404')` con estado 404.
  - **No se implementan** `CaliberSection` ni `CraftCard` (H-07): las cifras (72 h, COSC…) son contenido por modelo sin contrato; mostrarlas fijas sería afirmar datos falsos. Se retoman si catalog amplía el contrato.
  - Sin valoraciones ni selector de material (H-04, H-05).
- Criterios de aceptación:
  - [ ] `getProduct` con 404 → respuesta 404 con la página `404.astro` (mismo mensaje para inexistente y borrador); 5xx o red → estado 502, `Notice` "No pudimos cargar este reloj" con "Reintentar".
  - [ ] Producto agotado (`out_of_stock`) muestra el precio, el aviso "Agotado" y, cuando exista el slot `actions`, el botón de compra deshabilitado (no se oculta el precio, VIEWS §4.6). `on_request` muestra "entrega estimada en N días".
  - [ ] Un solo `h1`; la imagen principal es la de LCP: sin `loading="lazy"` y con `fetchpriority="high"`; las miniaturas con `alt` propio; `title` y `meta description` (primeros 155 caracteres de `description`) y `og:image` de la imagen principal.
  - [ ] La descripción se pinta como texto con saltos de línea preservados (`white-space: pre-line`), nunca con `set:html`.
  - [ ] Producto sin `related` no pinta la sección; sin `specs` extra, solo las filas estructuradas.
  - [ ] A 360 px la galería y el `BuyBox` se apilan sin desbordamiento.
- Firmas públicas:
  - `ProductGallery` Props: `{ images: ProductImage[]; productName: string }` (≥ 1 imagen).
  - `BuyBox` Props: `{ product: ProductDetail }`; slot `actions`.
  - `spec-rows.ts`: `export function specRows(p: ProductDetail): { term: string; description: string }[]`.
  - Rutas: `GET /relojes/{slug}` y `404`.
- Pruebas obligatorias: unitarias de `specRows` (sin nulos duplicados, orden); Container API de `ProductGallery` (1 y 5 imágenes) y `BuyBox` (los 4 estados de disponibilidad, con y sin promoción); E2E: ficha existente, slug inexistente (404), producto agotado y bajo pedido (semilla `seed_dev`), API caída (502); axe; capturas a 1280 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): `55:358`; `55:371` (migas), `55:379` (hero), `55:380` (galería), `55:387` (info), `55:397` (precio), `55:400` (disponibilidad), `55:412` (acciones), `55:419` (especificaciones), `55:493`/`55:497` (relacionados). VIEWS §4.6.
- Revisión manual (el usuario): http://localhost:4321/relojes/<slug> de un reloj de la semilla (con promoción, agotado y bajo pedido) y de un slug inventado (404).
- Seguridad: las URL de imagen son del contrato; sin HTML del servidor; el botón de compra es solo experiencia: el backend valida stock (RN-14).
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): ficha de producto y página 404 (T-125)`.
- IDs reservados: ninguno.
- Escalar si: el usuario quiere "El Calibre" y "Artesanía" por modelo (requiere ampliar catalog) o contenido de marca genérico (decisión de producto).

### T-126 — Sesión SSR, guardia de rutas, `/auth/callback`, `/salir` y proxy `/bff/*`
- Objetivo: el servidor de Astro conoce al usuario por una cookie `httpOnly`, protege las rutas de cuenta y reenvía el Bearer a FastAPI, sin exponer el token al navegador.
- Responsable: frontend-dev (pruebas: qa-reviewer con **revisión de seguridad a fondo**) · Módulo: ui · Requisitos: RF01.02, RF01.03, RF01.05, RNF02 · D-025, D-041 (P-5)
- Leer: contratos 3.1–3.3 de este STATUS; D-025; `VIEWS.md` §2 (H-01); skill `supabase` (sección SSR con Astro y `@supabase/ssr`); guías de Astro: middleware, cookies y `locals`; `supabase/config.toml` (`[auth]`, `[auth.email]`) y `supabase/templates/confirmation.html` (usa `{{ .ConfirmationURL }}`); `docs/modules/identity/SPEC.md` §7.
- Contratos aplicables: Supabase Auth (cliente oficial); identity §7 (`PATCH /identity/me`).
- Dependencias: T-120; **aprobación de `@supabase/ssr` y `@supabase/supabase-js`** (pregunta 9); aviso de configuración de Supabase (§6, lo gestiona el Leader).
- Puede modificar: `frontend/package.json` y `package-lock.json` (solo esas dos dependencias, tras la aprobación), `frontend/src/middleware.ts`, `frontend/src/env.d.ts` (`Locals`), `frontend/src/lib/server/{supabase,guard,session}.ts`, `frontend/src/lib/api/browser.ts`, `frontend/src/pages/bff/[...path].ts`, `frontend/src/pages/auth/callback.ts`, `frontend/src/pages/salir.ts`, `frontend/.env.example`.
- Protegido: `lib/api/{http,server,catalog}.ts` (solo se consumen), páginas y componentes, `backend/**`, `supabase/**`, `deploy/**`.
- Resultado esperado: contratos 3.2 y 3.3 implementados.
  - `lib/server/supabase.ts`: `createSupabaseServer({ request, cookies })` con `createServerClient` (`getAll`/`setAll` sobre las cookies de Astro) forzando `httpOnly: true`, `sameSite: 'lax'`, `secure: import.meta.env.PROD`, `path: '/'`.
  - `middleware.ts`: crea el cliente, valida la sesión (preferir `auth.getClaims()`, verificación local del JWT; si la versión instalada no lo trae, `auth.getUser()`), deja `locals.session` y `locals.supabase`, deja que `@supabase/ssr` renueve y reescriba las cookies, y aplica la guardia de rutas protegidas.
  - `GET /auth/callback?code&next`: `exchangeCodeForSession(code)`; si `user_metadata` trae `full_name` y `accept_privacy_version` (los puso el registro), hace **una vez** `PATCH /identity/me` con ellos; redirige a `safeNext(next, '/cuenta')`; sin `code` o con error → `/ingresar?error=confirmacion`.
  - `POST /salir`: `auth.signOut()`, borra cookies, redirige 303 a `/`. Solo POST (un GET no cierra sesión).
  - `/bff/*` y `browser.ts` según 3.3.
- Criterios de aceptación:
  - [ ] Tras iniciar sesión, la cookie de sesión es `HttpOnly` y `SameSite=Lax` (`Secure` en producción); `document.cookie` no la muestra; el token no aparece en ningún HTML ni respuesta de `/bff/*`.
  - [ ] `/cuenta`, `/carrito` y `/checkout` (y subrutas) sin sesión → 302 a `/ingresar?next=<ruta original codificada>`; `/cuentas` y `/carritos` **no** se protegen.
  - [ ] `safeNext` rechaza `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:…`, rutas con saltos de línea y cualquier valor que no empiece por `/`; devuelve el `fallback`.
  - [ ] `/bff/cart` con sesión devuelve el mismo cuerpo que `GET /api/v1/cart`; sin sesión, 401 con el formato común; `/bff/orders/admin/...`, `/bff/identity/me` y `/bff/catalog/...` → 404; `POST` con `Origin` ajeno → 403; cuerpo > 16 KiB → 413; el backend lento → 504.
  - [ ] El proxy reenvía `Idempotency-Key` y descarta `Cookie`, `Authorization` y cualquier otra cabecera del cliente.
  - [ ] Cuando el backend responde 401 (token caducado y renovación fallida), el servidor limpia la sesión y las rutas protegidas redirigen al ingreso.
  - [ ] Sin las variables obligatorias, las rutas con sesión responden 500 con mensaje genérico (sin nombres de variables) y el resto del sitio sigue funcionando.
  - [ ] No se usa `localStorage`/`sessionStorage` para tokens; no hay `PUBLIC_*` nuevas.
- Firmas públicas: contratos 3.2 y 3.3 (tipos `Session`, `App.Locals`, `isProtectedPath`, `safeNext`, `loginUrl`, `apiFor`, `browserTransport`; rutas `GET /auth/callback`, `POST /salir`, `ALL /bff/*`).
- Pruebas obligatorias (qa-reviewer; seguridad a fondo): unitarias de `isProtectedPath` y `safeNext` (tabla de entradas hostiles); middleware con un `Request` simulado (con y sin cookie; ruta pública, protegida y prerenderizada); `/bff/*` con `fetch` simulado (tabla de lista permitida, métodos, `Origin`, tamaño, cabeceras descartadas, tiempo agotado, que nunca se devuelva `Set-Cookie`); E2E contra Supabase y backend locales: iniciar sesión, verificar atributos de la cookie, acceder a `/bff/cart`, cerrar sesión, expirar la sesión; revisión: ningún token en HTML ni en `console`; `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): con `frontend/.env` creado (ver §6) y Supabase en marcha, abrir `/carrito` sin sesión (redirige a `/ingresar`), iniciar sesión (T-127), en DevTools → Application → Cookies comprobar `HttpOnly`, y abrir http://localhost:4321/bff/cart (devuelve el carrito en JSON con sesión; 401 sin ella).
- Seguridad: ninguna clave en el repo (`SUPABASE_ANON_KEY` solo en `.env` no versionado); la cookie nunca se lee desde el cliente; el proxy es una lista de permitidos, no un reenviador abierto (sin SSRF: el destino lo fija `API_BASE_URL`); validar `next` contra redirección abierta; `checkOrigin` de Astro activo.
- Estado inicial: BLOCKED (aprobación de dependencias, §6)
- Entrega: RT-11; `feat(frontend): sesión SSR con cookie httpOnly y proxy autenticado (T-126)`.
- IDs reservados: ninguno.
- Escalar si: `emailRedirectTo` no está permitido por Supabase (ver §6), el cliente de `@supabase/ssr` no puede forzar `httpOnly`, o el backend necesita CORS.

### T-127 — Ingreso `/ingresar`
- Objetivo: el usuario inicia sesión con correo y contraseña y vuelve a la página que quería.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF01.02, RNF07 · D-025
- Leer: `VIEWS.md` §4.3, §9 (H-18); `BRIEF.md` §11, §12.2–3; contratos 3.2; T-117, T-118, T-119, T-126.
- Contratos aplicables: Supabase Auth `signInWithPassword` (errores: `invalid_credentials`, `email_not_confirmed`, `over_request_rate_limit`, fallos de red o 5xx).
- Dependencias: T-117, T-118, T-119, T-126.
- Puede modificar: `frontend/src/pages/ingresar.astro`, `frontend/src/components/auth/{AuthSplit,WatchmakerArtwork,AuthForm}.astro`, `frontend/src/islands/password-toggle.ts`, `frontend/src/lib/server/auth-errors.ts`, `frontend/src/assets/auth/**`.
- Protegido: `middleware.ts` y lo demás de T-126, `ui/**`, `layout/**`.
- Resultado esperado: página SSR (`prerender = false`, `Cache-Control: private, no-store`) con `AuthLayout variant="login"`. El formulario es un `<form method="post">` de la propia página (funciona sin JavaScript); el manejador `POST` valida, llama a `locals.supabase.auth.signInWithPassword` y redirige 303 a `safeNext(next)`. La isla `password-toggle` (TypeScript puro, `initPasswordToggle(root?)`) alterna `type` del campo y `aria-pressed` del botón "Mostrar contraseña". **Sin** "Recuérdame" ni "¿Olvidaste tu contraseña?" (H-18; RF01.04 es POSTERIOR). "Crear cuenta Valmont +" enlaza a `/registro?next=…`.
- Criterios de aceptación:
  - [ ] Credenciales válidas → 303 a `safeNext(next)` (por defecto `/cuenta`) con la cookie puesta; ya autenticado → redirige sin mostrar el formulario.
  - [ ] Estados y estado HTTP: campo vacío o correo mal formado → 422 con error por campo (`Field.error`) y `Notice` resumen; credenciales erróneas → 401 con **el mismo mensaje** para correo inexistente y contraseña errónea ("Correo o contraseña incorrectos"); correo sin confirmar → 403 con "Confirma tu correo para ingresar" (sin revelar nada más); límite de intentos → 429 con "Demasiados intentos; espera un momento"; Supabase o red caídos → 503 `Notice` con "Reintentar". El correo escrito se conserva; la contraseña **nunca** se vuelve a pintar.
  - [ ] `Notice` de error con `role="alert"` y foco al resumen al cargar la respuesta de error; `autocomplete="email"` y `autocomplete="current-password"`; `Field` de contraseña con la acción del ojo (`IconButton` con `label` "Mostrar contraseña"/"Ocultar contraseña").
  - [ ] Contraste del botón: ink sobre menta (BRIEF §12.2); campos con `--stroke-control` (§12.3).
  - [ ] Los textos del arte están en español ("Instrumento relojero de precisión · Calibre Valmont 2026 · 24 rubíes"); el arte es decorativo (`aria-hidden`) y se oculta o reduce en 360 px.
  - [ ] Sin JavaScript el formulario funciona completo.
- Firmas públicas:
  - `AuthSplit` Props: `{ variant: 'login' | 'register' }`; slots `default` (formulario) y `art`.
  - `WatchmakerArtwork` Props: `{ variant: 'movement' | 'mainspring' }` (SVG decorativo).
  - `AuthForm` Props: `{ mode: 'login'; email?: string; errors?: { form?: string; email?: string; password?: string }; next?: string }`.
  - `lib/server/auth-errors.ts`: `export function mapAuthError(e: { code?: string; status?: number; name?: string } | null): { status: 401|403|422|429|503; message: string }`.
  - `islands/password-toggle.ts`: `export function initPasswordToggle(root?: ParentNode): void`.
  - Ruta `GET|POST /ingresar?next=`.
- Pruebas obligatorias: unitarias de `mapAuthError` (cada código de Supabase, error de red, 5xx); `initPasswordToggle` con `happy-dom` (alterna `type` y `aria-pressed`, idempotente); Container API de `AuthForm` (errores por campo, `autocomplete`, contraseña sin `value`); E2E contra el stack (login correcto con redirección a `next`, contraseña errónea, correo inexistente con el **mismo** mensaje, `next` hostil ignorado, sin JavaScript); axe; capturas a 1440 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): `32:576` (1440 × 1372); `32:584` (`Split_Layout`), `32:585` (arte), `32:621` (`Form_Header`), `32:631` (`Credentials_Form`), `32:654` (`Action_Group`), `32:665` (damero menta), `32:577` (cabecera compacta). Los `ChatWidget` `104:636`/`104:613` no se implementan. Solo desktop en Figma: tablet y móvil se derivan de BRIEF §6. VIEWS §4.3.
- Revisión manual (el usuario): http://localhost:4321/ingresar — entrar con un usuario creado en Studio o por el registro; probar contraseña errónea; entrar a `/carrito` sin sesión y comprobar que vuelve a `/carrito` tras ingresar.
- Seguridad: el mismo mensaje y tiempo para correo inexistente y contraseña errónea (RN anti-enumeración); la contraseña no se registra ni se devuelve; `next` validado; el formulario protegido por `checkOrigin`.
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): pantalla de ingreso (T-127)`.
- IDs reservados: ninguno.
- Escalar si: el registro de arte de la pantalla de registro (`34:595`) no se puede ubicar con una llamada de `get_metadata`, o el usuario exige "Recuérdame".

### T-128 — Registro `/registro`
- Objetivo: un visitante crea su cuenta de cliente, acepta la política de privacidad y recibe el aviso de confirmar su correo.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF01.01, RNF10, RNF07 · D-025, D-041 (P-8 parcial: ver T-131)
- Leer: `VIEWS.md` §4.4, §9 (H-18), §10 (P-8); identity §7 (`PATCH /me`, validación 422 por `type`); `supabase/config.toml` (`enable_confirmations = true`, `minimum_password_length = 6`); T-126 y T-127.
- Contratos aplicables: Supabase Auth `signUp`; `PATCH /api/v1/identity/me` con `full_name` y `accept_privacy_version` (hecho por `/auth/callback` de T-126 tras la confirmación).
- Dependencias: T-127.
- Puede modificar: `frontend/src/pages/registro.astro`, `frontend/src/components/auth/RegisterForm.astro`, `frontend/src/lib/server/register.ts`.
- Protegido: `AuthSplit`, `WatchmakerArtwork`, `AuthForm`, `auth-errors.ts` (solo se importan), `middleware.ts`.
- Resultado esperado: página SSR con `AuthLayout variant="register"` y `WatchmakerArtwork variant="mainspring"`. Campos: nombre completo, correo, contraseña, repetir contraseña, casilla "Acepto los términos y la política de privacidad" (enlaces a `/terminos` y `/privacidad`, texto con `PRIVACY_VERSION`). `POST`: `signUp({ email, password, options: { emailRedirectTo: <origen>/auth/callback?next=/cuenta, data: { full_name, accept_privacy_version: PRIVACY_VERSION } } })`.
  - Con confirmación activa (`session` nula): estado éxito "Revisa tu correo: te enviamos un enlace para confirmar tu cuenta" (en desarrollo, el correo está en Mailpit, http://127.0.0.1:54324). Si la respuesta ya trae sesión (confirmación desactivada), el servidor hace `PATCH /identity/me` y redirige a `/cuenta`.
  - Un correo ya registrado produce **el mismo** estado de éxito (Supabase no lo revela): no se confirma ni se niega su existencia.
  - **Sin** fecha de nacimiento todavía: la añade T-131 cuando T-113 deje el contrato (G-1).
- Criterios de aceptación:
  - [ ] Validación en el servidor (422 con error por campo): nombre (1–120, el límite real lo da identity §7), correo, contraseña ≥ 6 (el mínimo de Supabase local; subirlo es decisión de seguridad, §7 riesgo R-UI-3), repetición idéntica, casilla obligatoria.
  - [ ] Errores de Supabase mapeados: `weak_password` (mensaje con la regla), `over_request_rate_limit` (429), red o 5xx (503 con reintento); contraseña nunca devuelta al HTML.
  - [ ] Éxito sin sesión: `role="status"` con el aviso; el formulario se sustituye por el estado de éxito; no se inicia sesión.
  - [ ] La casilla enlaza a páginas que existen (T-122) y el texto cita la versión de la política.
  - [ ] Sin JavaScript el formulario funciona completo; con él, solo el ojo de contraseña (isla de T-127).
  - [ ] Ya autenticado → redirige a `safeNext(next)`.
- Firmas públicas:
  - `RegisterForm` Props: `{ values?: { full_name?: string; email?: string }; errors?: { form?: string; full_name?: string; email?: string; password?: string; password_confirm?: string; accept_terms?: string } }`.
  - `lib/server/register.ts`: `export function validateRegister(input: { full_name: string; email: string; password: string; password_confirm: string; accept_terms: boolean }): { ok: true } | { ok: false; errors: Record<string, string> }`.
  - Ruta `GET|POST /registro?next=`.
- Pruebas obligatorias: unitarias de `validateRegister` (límites, repetición, casilla); Container API de `RegisterForm` (errores por campo, sin `value` en contraseñas, enlaces legales); E2E contra el stack: registro completo, abrir el correo de Mailpit (API local de Mailpit) y seguir el enlace hasta `/auth/callback` → sesión iniciada y `GET /identity/me` con `full_name` y `privacy_version`; correo repetido con el mismo mensaje; contraseña débil; axe; capturas a 1440 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): `34:595` (1440 × 1532); formulario `34:658`; el nodo del arte se localiza con **una** llamada a `get_metadata` sobre `34:595`. VIEWS §4.4.
- Revisión manual (el usuario): http://localhost:4321/registro — crear una cuenta, abrir http://127.0.0.1:54324 (Mailpit), confirmar el correo, quedar con la sesión iniciada en `/cuenta`.
- Seguridad: sin enumeración de cuentas; `full_name` y consentimiento viajan en `user_metadata` firmado por Supabase y se registran en el backend al confirmar (R-UI-2); la contraseña no se registra; `next` validado; sin fecha de nacimiento aún (dato personal: RNF10).
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): pantalla de registro con consentimiento (T-128)`.
- IDs reservados: ninguno.
- Escalar si: el usuario quiere confirmación de correo desactivada en desarrollo, o el backend necesita registrar el consentimiento en el momento del alta (cambio de contrato de identity).

### T-129 — Cuenta `/cuenta`: perfil y cierre de sesión
- Objetivo: el cliente ve y edita su nombre y teléfono, y cierra la sesión; la cabecera tiene un destino real para "Mi cuenta".
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF01.03, RF01.06 · D-025
- Leer: identity §7 (`ProfileOut`, `ProfileUpdateIn`, notas de contrato); T-118, T-119, T-126.
- Contratos aplicables: `GET /api/v1/identity/me`, `PATCH /api/v1/identity/me` (solo `full_name` y `phone`).
- Dependencias: T-119, T-126.
- Puede modificar: `frontend/src/pages/cuenta/index.astro`, `frontend/src/components/account/ProfileForm.astro`, `frontend/src/lib/api/identity.ts`.
- Protegido: lo demás de T-126, `ui/**`, `layout/**`, `lib/api/{http,server,catalog}.ts`.
- Resultado esperado: página protegida (la guardia de T-126; `Cache-Control: private, no-store`) con `PageTitle` "Mi cuenta", el correo (de `locals.session.email`, solo lectura), un formulario `POST` con nombre y teléfono (el manejador hace `PATCH` con solo los campos cambiados; vacío = `null` para borrar), enlaces a "Mis pedidos" (`/cuenta/pedidos`) y "Lista de deseos" (`/cuenta/lista-de-deseos`) y un `<form method="post" action="/salir">` con el botón "Cerrar sesión". **No hay frame de Figma**: se diseña con tokens y `Card` (G-3). Preferencias del perfil y marketing no entran.
- Criterios de aceptación:
  - [ ] Sin sesión, 302 a `/ingresar?next=/cuenta`; con sesión, carga el perfil con `GET /identity/me` y muestra los valores actuales.
  - [ ] Éxito ("Datos guardados", `role="status"`), 422 por campo (traducido por `type`: `string_too_long`, `string_too_short`, etc., a mensajes en español), 401 (sesión caducada → redirección al ingreso), 5xx o red → `Notice` con reintento; el formulario conserva lo escrito.
  - [ ] "Cerrar sesión" es un `POST` (nunca un enlace GET) y deja la sesión cerrada; tras él, `/cuenta` vuelve a pedir ingreso.
  - [ ] Los enlaces a pedidos y deseos se pintan aunque las páginas lleguen después (404 temporal anotado en la revisión).
  - [ ] No se muestra el rol, el `user_id` ni datos de otros usuarios.
- Firmas públicas:
  - `lib/api/identity.ts`: `export type Profile = { user_id: string; role: 'customer' | 'admin'; full_name: string | null; phone: string | null; privacy_version: string | null; marketing_opt_in: boolean }` (campos no usados por la UI se tipan según el OpenAPI); `getProfile(t: Transport): Promise<Profile>`; `updateProfile(t: Transport, changes: { full_name?: string | null; phone?: string | null }): Promise<Profile>`.
  - `ProfileForm` Props: `{ values: { full_name: string; phone: string }; email: string | null; errors?: { form?: string; full_name?: string; phone?: string }; saved?: boolean }`.
  - Ruta `GET|POST /cuenta`.
- Pruebas obligatorias: unitarias de `getProfile`/`updateProfile` (cuerpo del `PATCH` solo con campos cambiados; `null` para borrar; 422 con `details`); Container API de `ProfileForm`; E2E: ver perfil, editar, 422 de campo, cerrar sesión, acceso sin sesión; axe; `npm run check`; `npm run build`.
- Diseño (frontend): sin frame (G-3); `PageTitle` `54:347` y `Card` como referencia de estilo.
- Revisión manual (el usuario): http://localhost:4321/cuenta — editar el nombre, recargar, cerrar sesión y volver a entrar.
- Seguridad: el cliente nunca envía `user_id` ni `role`; el correo sale de la sesión validada, no de un parámetro; `no-store`.
- Estado inicial: BACKLOG
- Entrega: RT-11; `feat(frontend): página de cuenta con perfil y cierre de sesión (T-129)`.
- IDs reservados: ninguno.
- Escalar si: el usuario quiere editar las preferencias o la baja de la cuenta (otro RF).

### T-130 — Infraestructura de pruebas del frontend
- Objetivo: el frontend puede ejecutar pruebas unitarias, de componente, de isla y E2E con accesibilidad, con los comandos de la skill `testing-and-quality-gates`.
- Responsable: qa-reviewer (acepta frontend-lead) · Módulo: ui · Requisitos: RNF07, D-028, D-033
- Leer: `docs/skills/README.md`; `testing-and-quality-gates` §1–§2; guía "Testing" de Astro (Vitest y Container API); `frontend/package.json`.
- Contratos aplicables: ninguno.
- Dependencias: **aprobación del usuario** de las dependencias de desarrollo (pregunta 9 del traspaso).
- Puede modificar: `frontend/package.json` y `package-lock.json` (solo `devDependencies` y `scripts` `test`, `test:e2e`), `frontend/vitest.config.ts`, `frontend/playwright.config.ts`, `frontend/tests/helpers/**`, `frontend/e2e/helpers/**`, `.gitignore` de `frontend/` (resultados de prueba), y una fila en la tabla de puertas de `.claude/skills/testing-and-quality-gates/SKILL.md` (E2E y pruebas del frontend ya no "no configuradas") vía Leader.
- Protegido: `frontend/src/**` (código de producción), `astro.config.mjs`, el `Dockerfile` (las devDependencies no entran en la imagen: usa `npm ci --omit=dev`).
- Resultado esperado: `npm test` (Vitest con `getViteConfig`: proyecto `components` en entorno `node` para la Container API y `lib`; proyecto `dom` en `happy-dom` para islas y scripts); `npm run test:e2e` (Playwright, Chromium, 1280 y 375, `baseURL` `http://localhost:4321`, reutiliza el servidor ya levantado por `scripts/review-up.sh`; ayudas para axe y para leer el buzón de Mailpit); un ejemplo mínimo de cada tipo que pasa en verde.
- Criterios de aceptación: `npm test` y `npm run test:e2e` ejecutan su ejemplo y fallan si se rompe; `npm run build` y la imagen de Docker no cambian de tamaño; el entorno `node` renderiza un `.astro` con la Container API y `happy-dom` ejecuta un script de isla.
- Firmas públicas: scripts `test`, `test:e2e`; carpetas `frontend/tests/**` (Vitest) y `frontend/e2e/**` (Playwright).
- Pruebas obligatorias: las propias de infraestructura (ejemplos en verde y rojo deliberado); `npm run check` sin cambios; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible; `npm test` en `frontend/`.
- Seguridad: los navegadores de Playwright se descargan fuera del repo (caché de usuario); sin credenciales de prueba en el repo (usuarios de prueba creados en cada ejecución).
- Estado inicial: BLOCKED (decisión del usuario)
- Entrega: RT-11; `test(frontend): infraestructura de pruebas con Vitest y Playwright (T-130)`.
- IDs reservados: ninguno.
- Escalar si: Vitest no renderiza componentes con la versión de Astro instalada, o el usuario aprueba solo una parte (se ajusta el alcance).

### T-131 — Fecha de nacimiento en el registro (+18)
- Objetivo: el registro pide la fecha de nacimiento y exige 18 años, según el contrato de identity que deje T-113.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF01.07 · D-041 (P-8)
- Leer: la SPEC de identity ampliada por T-113 (contrato de `birth_date`, dónde se exige, mensajes de error); `VIEWS.md` §4.4; T-128.
- Contratos aplicables: **por definir en T-113** (no se inventa ningún campo).
- Dependencias: T-113 (backend, sin hacer), T-128.
- Puede modificar: `frontend/src/components/auth/RegisterForm.astro`, `frontend/src/lib/server/register.ts`, `frontend/src/lib/api/identity.ts` (solo los tipos nuevos).
- Protegido: lo demás.
- Resultado esperado y criterios: se cierran cuando T-113 fije el contrato (campo `Field type="date"` con "Debes tener 18 años o más", validación en el servidor por el backend, tratamiento de dato personal sin registrarlo en consola). Firmas, pruebas y revisión manual se completan entonces.
- Estado inicial: BLOCKED (T-113)
- Entrega: RT-11; `feat(frontend): fecha de nacimiento en el registro (T-131)`.
- IDs reservados: ninguno.
- Escalar si: T-113 deja la edad en otra pantalla (p. ej. al comprar), no en el registro.

## 5. Huecos entre diseño, contrato y requisitos (este plan; complementan `VIEWS.md` §9)

| ID | Vista / paquete | Hueco | Tratamiento |
|---|---|---|---|
| G-1 | Registro (T-128, T-131) | Fecha de nacimiento (P-8): `ProfileOut` no la tiene hasta T-113. | Registro sin el campo; T-131 lo añade. |
| G-2 | T-122 | `/privacidad` y `/terminos` no existen en Figma y el registro los necesita. | Páginas de demostración con tokens. |
| G-3 | T-129 | `/cuenta` no tiene frame (RF01.03 y RF01.06 sin pantalla). | Diseño propio con BRIEF; es el destino de "Mi cuenta". |
| G-4 | T-121 | Colecciones de la portada (Classique…) no existen; "destacado" tampoco. | Mosaicos = categorías reales (`GET /categories`); bloque "Novedad" = `sort=newest` (dato real). Alternativa: estática. |
| G-5 | T-124 | Banner "Destacado del mes", filtro "Complicación", vista lista, badges: sin contrato. | Estático y no interactivo (D-041 P-2); badges no se pintan. |
| G-6 | T-125 | "El Calibre" y "Artesanía" (cifras por modelo) sin contrato (H-07). | No se implementan. |
| G-7 | T-119 | Contadores de carrito y deseos en la cabecera exigen `GET /cart` y `GET /wishlist` en cada página. | Fuera; si se piden, las páginas públicas pasan a `Cache-Control: private`. |
| G-8 | T-126, T-128 | `emailRedirectTo` de la confirmación debe estar en `additional_redirect_urls` de Supabase. | §6. |
| G-9 | T-127 | "Recuérdame", "¿Olvidaste tu contraseña?" y reenviar confirmación (RF01.04 POSTERIOR). | Omitidos. |
| G-10 | T-083 (ajuste) | `OrderSummaryOut` (listado) no trae imágenes ni líneas: las "hasta 2 miniaturas" de "Mis pedidos" no tienen dato (P-7 solo cubre el detalle). | Omitir miniaturas en el listado, o ampliar el listado con `api-contract-review`. |

## 6. Dependencias, configuración y riesgos

- **Dependencias nuevas** (todas requieren aprobación del usuario; ver pregunta 9): `@supabase/ssr` y `@supabase/supabase-js` (T-126, producción); `vitest`, `happy-dom`, `@playwright/test`, `@axe-core/playwright` (T-130, solo desarrollo). **No** requieren dependencia: fuentes (API de fuentes de Astro), variables de entorno (`astro:env`), iconos (SVG propios), menú móvil (`popover`).
- **Aviso al Leader (config, puerta Docker D-011):** el enlace del correo de confirmación debe volver a `/auth/callback`. `supabase/config.toml` permite hoy solo `http://localhost:4321`; hay que añadir `http://localhost:4321/auth/callback` a `additional_redirect_urls` (y su equivalente en producción, `deploy/compose.yml`). Requiere reiniciar Supabase. Alternativa sin tocar la config: `emailRedirectTo` = `http://localhost:4321` y que el middleware trate `?code=` en `/` (más frágil).
- **Aviso al Leader (revisión manual):** T-126 necesita `frontend/.env` con `SUPABASE_ANON_KEY` (y `SUPABASE_URL`, `API_BASE_URL` si difieren de los valores por defecto). `scripts/review-up.sh` puede generarlo desde `npx supabase status -o env` (sin imprimir la clave) y debe reiniciar `astro dev` si el archivo cambia. `docs/setup.md` §3 debe nombrarlo.
- **R-UI-1:** `astro dev` ya en marcha no recoge variables de entorno nuevas: reiniciarlo tras crear `.env`.
- **R-UI-2:** el consentimiento de privacidad se registra en el backend al confirmar el correo (no al enviar el formulario): `privacy_accepted_at` refleja el momento de la confirmación. Revisar con backend-lead si la Ley 29733 exige la fecha del alta.
- **R-UI-3:** el mínimo de contraseña de Supabase local es 6 (`minimum_password_length`); recomendar subirlo (≥ 8) en `config.toml` y producción: decisión de seguridad del Leader.
- **R-UI-4:** si el contador de carrito o deseos entra en la cabecera, hay que quitar el `public` de la caché de portada, catálogo y ficha.
- **R-UI-5:** la imagen de producto viene de Storage (`http://127.0.0.1:54321/storage/v1/...` en local): se usa `<img>` simple (sin el servicio de imágenes de Astro) para no declarar dominios; el recorte lo hace el CSS.
- **R-UI-6:** `/dev/*` existe solo en desarrollo; QA verifica que en `npm run build` + `astro preview` respondan 404.
- **R-UI-7 (D-014):** la decisión de Preact se toma con la isla `Cart` de T-060: la medida es el número de líneas de manipulación de DOM del módulo de la isla (`wc -l` de `src/islands/cart*.ts` sin imports ni tipos) frente al umbral de ~200. Las islas de T-126 a T-129 son pequeñas (`password-toggle`) y no cuentan.

## 7. Ajustes propuestos a los paquetes existentes (no se editan sus STATUS; los aplica el Leader o module-coordinator)

| Paquete | Ajuste |
|---|---|
| **T-060** carrito | Dependencias: T-116…T-119, T-120, T-123, T-126. Firmas: las funciones de `lib/api/cart.ts` reciben `t: Transport` primero (`getCart(t)`, `addToCart(t, productId, quantity?)`, `updateCartItem(t, productId, {quantity?, selected?})`, `removeFromCart(t, productId)`); la isla usa `browserTransport` (`/bff/cart…`) y la página `/carrito` pinta el `CartOut` inicial desde el servidor (`apiFor(locals)`) y se lo pasa a la isla. Figma: `43:285`, `43:297` (Stepper), `43:306`/`43:311` (líneas), `43:339` (resumen); `QuantityStepper`, `Stepper` y `Checkbox` de selección son nuevos o de T-117. Dividir (IDs T-132…T-135): (a) `cart.ts` + `QuantityStepper` + `Stepper`; (b) `/carrito`, `CartLine`, `OrderSummary`, isla `Cart` (medida D-014); (c) isla `AddToCart` en el slot `actions` de `BuyBox` (toca `[slug].astro` de T-125). Estado: pasa a READY cuando se integren T-116…T-126. Sin sesión, "Añadir" redirige a `/ingresar?next=`. Con contadores en cabecera: R-UI-4. |
| **T-069** deseos | Dependencias: T-120, T-123, T-126 (no T-111). Reutiliza `ProductCard` (variantes `wishlist` y `compact`), no crea otra tarjeta; la isla `WishlistToggle` modifica `ProductCard` (slot `action`) y obtiene el estado inicial de `GET /wishlist` en el servidor (una petición por página con sesión). Figma: `40:686`, `40:699`, `40:704`/`40:706`. El bloque "También te gustarán" (`40:753`) se omite (H-09: sin contrato; D-041 P-2). "Pasar al carrito" depende de `cart.ts` (T-132). Firmas con `t: Transport` primero. Ruta `/cuenta/lista-de-deseos`. |
| **T-054** promociones | El precio tachado en tienda ya lo cubren `Price` (T-118), los tipos de T-120 y las tarjetas de T-123/T-125: se retira de su alcance. Queda el **backoffice** (sin frames, `admin` no capturado): `BackofficeLayout`, guardia de rol (solo experiencia), lista permitida de `/bff` para `promotions/admin` o formularios SSR. Dependencias: T-126 y un paquete de diseño del backoffice (VIEWS §11.10), aún sin ID. Ruta de componentes: `components/backoffice/promotions/**` (no existe `components/storefront/`). Estado: BACKLOG. |
| **T-081** cliente de orders | Dependencias: T-120 y T-126; solo T-074…T-076 (cliente final) están en `main`: dividir en cliente final (listo para READY) y administración (espera a T-078/T-079). Firmas con `t: Transport` primero; `createOrder(t, idempotencyKey, delivery)` pasa la clave por `Idempotency-Key` (el proxy `/bff` la reenvía); `listOrders(t, { status?: OrderStatus[], page?, page_size? })` (parámetro repetido, T-075); `OrderLine` incluye `image: {url, alt} | null` (P-7). |
| **T-082** checkout | Dividir: (a) **entrega y creación del pedido** (`/checkout`, `/checkout/confirmacion/[order_id]` con el estado `pendiente_pago` y su cuenta atrás), listo cuando estén T-060 y T-081; (b) **pago** (tarjeta solo en el cliente, P-4) cuando exista la SPEC de payments (T-090+). Figma: `43:374`, `43:386` (stepper), `43:407` (formularios), `43:459` (resumen); `43:503`, `43:516`, `43:523`, `43:538`, `43:550`. Resumen y líneas salen de `GET /cart` (trae `image` y `slug`: no hace falta ampliar `CheckoutLine`). Campos de ubigeo como texto (H-11). Clave de idempotencia con `crypto.randomUUID()` guardada en `sessionStorage` por intento. Dependencias: T-117…T-119, T-126, lote 2 de `ui/` (`Stepper`). |
| **T-083** mis pedidos | Figma: `54:335`, `54:347`, `54:357`, `54:374`/`54:375`, `54:440`; detalle `54:463`, `54:475`, `54:488`, `54:514`, `54:516`, `54:533`, `54:547`, `54:562`, `54:577`. **Sin** `Payment_Card`, "Rastrear envío" ni "Solicitar devolución" (H-17). Mapa de estados agrupados solo en el frontend (`lib/orders/status.ts`, P-6) y filtro con `status` repetido. Hueco G-10: el listado no trae miniaturas. Dependencias: T-123 (`Breadcrumb`, `Pagination`), `Chip`, `Badge`, `Timeline` (lote 2), T-126. |
| **T-084** backoffice de pedidos | Sin frames (`admin` no capturada) y depende de T-078/T-079 (BACKLOG). Queda en el carril de backoffice, tras el diseño desde BRIEF; no entra en esta pista. |

## 8. Traspasos

#### Traspaso T-060 y T-069 (carrito y lista de deseos) — 2026-11-28 — frontend-dev
1. Estado: IN_REVIEW (pendiente de QA). Rama `c-cart` (desde f1cbd8d). Serie: T-060 y luego T-069.
2. T-060: `pages/carrito/index.astro`, `cart/CartLine.astro`, `lib/purchase/cart-form.ts` (`parseCartAction`, y `isId`, UUID puro reutilizado por T-069).
3. T-069: `pages/cuenta/lista-de-deseos.astro`, `wishlist/WishlistCard.astro`, `lib/purchase/wishlist-form.ts` (importa `isId` de `cart-form`).
4. Figma consultado una vez: `43:306` (líneas) y `40:706` (tarjeta). Resto (`43:285/297/339`, `40:686/699/704`) cubierto por T-152, `PageTitle`, `Badge` y VIEWS.
5. Desviación: `CartLine` usa un `<form>` por control (selección, cantidad, quitar), cada uno con `_action` y `product_id`: un solo formulario no puede llevar tres `_action` sin JS; el `QuantityStepper` no reenvía el atributo `form`. Firmas y rutas intactas.
6. Texto de `on_request`: lo da `Availability` («Bajo pedido, entrega estimada en N días»; coma en vez de «·»); `ui/` es protegido.
7. Sin prerender; `noStore`; 302/303 a `/ingresar`, 403 Origin, 415, 400 sin llamar, 401 `endSession`, 404 de línea o de quitar como éxito, 409 con `cartConflictMessage`, 422 `MSG_ACTION_INVALID` (carrito) o «Este reloj ya no está disponible.» (mover), resto 503.
8. Mover: `addToCart` y, solo si tuvo éxito, `removeFromWishlist`; si el quitar falla, 303 igual (salvo 401).
9. Estático: `npm run check → 0 errors, 0 warnings, 11 hints`. NO EJECUTADO: pruebas, build (D-033).
10. Riesgos: no verificado en navegador (360/375 px, axe); `min-inline-size: 0` y `overflow-wrap` aplicados. Falta que QA decida si exige un solo `<form>` por línea.
11. Commits: ninguno — preparado. T-060: `frontend/src/pages/carrito/index.astro`, `components/cart/CartLine.astro`, `lib/purchase/cart-form.ts` · `feat(ui): carrito de la tienda (T-060)`. T-069: `pages/cuenta/lista-de-deseos.astro`, `components/wishlist/WishlistCard.astro`, `lib/purchase/wishlist-form.ts` · `feat(ui): lista de deseos (T-069)`.
12. Ajena sin preparar: `frontend/tests/helpers/t060.ts` (no es mía).

### Traspaso T-098 y T-086 · frontend-dev · IN_REVIEW
1. Hecho: `lib/purchase/card.ts`, `components/checkout/PaymentFields.astro`, `islands/card-fields.ts`, `pages/checkout/pago/[order_id].astro` (T-098); `pages/checkout/confirmacion/[order_id].astro` (T-086); `Field` con `name` opcional.
2. RT-C11: los 3 campos sin `name` ni `form`; `card_last4` oculto; el script lo escribe y vacia los campos (tambien en `pagehide`; `pageshow` persistido recarga). `POST` solo `_action|pay_key|card_last4` (otra clave, 400 antes de llamar a la API).
3. Resultados: aprobado 303 confirmacion; rechazado 303 `?motivo=` con clave nueva; 0119 `?motivo=gateway_unavailable`; 409 por rama; otro 5xx 503 con la misma `pay_key`; `idempotency_key_reused` 409 con clave nueva.
4. Confirmacion: solo pagado o posterior dice «confirmado»; pendiente muestra Notice y «Pagar»; `getOrderPayments` fallido omite la tarjeta.
5. Figma: solo `43:550` (rotulos: primario «Ver mi pedido»; el secundario dibujado en frances, H-21, se usa «Seguir comprando»). El resto, de VIEWS/BRIEF.
6. Estatico: `npm run check` -> 0 errors, 0 warnings, 11 hints (todos en `tests/`, ajenos). NO EJECUTADO: pruebas y build (D-033). Sin `console`, sin `lib/server` en components/islands (grep vacio).
7. Notas: la confirmacion usa `Fragment slot` y el pago usa `Promise.all` de getOrder y getOrderPayments (un fallo = 503).
12. Commits: ninguno. T-098 preparado (5 archivos); T-086 sin preparar (`frontend/src/pages/checkout/confirmacion/[order_id].astro`) para no mezclar commits.

#### Traspaso T-083 y T-087 (mis pedidos y detalle de pedido) — 2026-11-28 — frontend-dev
1. Estado: IN_REVIEW (pendiente de QA). Rama `c-orders` (desde f1cbd8d). Serie: T-083 y luego T-087.
2. T-083: `lib/purchase/order-query.ts` (`parseOrderListQuery`, `orderListHref`), `components/orders/{OrderCard,OrderFilters}.astro`, `pages/cuenta/pedidos/index.astro`.
3. T-087: `lib/purchase/order-actions.ts` (`parseOrderAction`, `rebuyQuantity`), `components/orders/{OrderProgress,OrderActions}.astro`, `pages/cuenta/pedidos/[order_id].astro`. Firmas del paquete.
4. DISCREPANCIA: el paquete de T-083 dice «fuera de rango → 302 a la última»; el encargo del Leader dice «Esta página no existe». Implementé el segundo (`EmptyState` + «Ir a la página 1», como el listado del backoffice). Cambiar es una línea.
5. Decisiones: `parseOrderAction` recibe `FormData` y exige exactamente la clave `_action` (una sola vez). Recompra en serie con `reduce`: 401 sale a `storeErrorResponse`; `cart_full` y errores 5xx o de red detienen el bucle; 404, 409 y 422 saltan la línea. `requireSession` va antes de `isUuid`.
6. Decisiones de texto (no fijadas por el paquete): «Ya no quedan intentos de pago para este pedido.» (`attemptsLeft = 0` sin `canPay`); sin fila de IGV en el resumen (el contrato no lo trae); sección «Recojo» (en vez de «Envío») con solo la entrega estimada; «Precio unitario: S/ …» como `detail` de cada línea; `Notice` «Pedido cancelado» solo si `?cancelado=1` y el pedido está `cancelado`.
7. «Pago pendiente» se muestra en `pendiente_pago` aunque `getOrderPayments` falle; con fallo, `canPay = false` (no se ofrece «Pagar»).
8. `OrderCard`: la cuenta atrás parte de `now` del servidor; `expirado` muestra «Venció». Nombres de pedido con `overflow-wrap`; rejilla de 2 columnas desde `@media (min-width: 1280px)`.
9. `OrderProgress`: contraste AA con `--text-secondary` en pasos futuros (sin `opacity`); pulso solo con `prefers-reduced-motion: no-preference`; conectores con `:has()`.
10. Figma consultados (1 vez): 54:375 (tarjeta), 54:488 (progreso). No consultados (cubiertos por VIEWS §4.10-4.11 y por T-152): resto de nodos del paquete. Se descartaron las miniaturas del 54:375 (D-CP4 A).
11. Estático: `npm run check` → 0 errors, 0 warnings, 11 hints (ajenos, en `tests/`). `grep lib/server src/components src/islands` vacío; sin `console.*`. NO EJECUTADO: pruebas ni build (D-028, D-033).
12. Ajenos sin preparar (de QA): `frontend/tests/helpers/t083.ts`, `frontend/tests/lib/t083-order-query.test.ts`. Commits: ninguno, preparado. T-083: `feat(ui): mis pedidos (T-083)`; T-087: `feat(ui): detalle del pedido del cliente (T-087)`.

#### Traspaso T-151 y T-152 (base y componentes de la compra) — 2026-11-28 — frontend-dev
1. Estado: IN_REVIEW (pendiente de QA). Rama `t151-152` (desde e1af234). Serie: T-151 y luego T-152.
2. T-151: `lib/server/store.ts`, `lib/purchase/{form,messages,errors,order-status}.ts`, `islands/countdown.ts`, con las firmas y textos de 11.5.2 palabra por palabra.
3. T-152: `ui/{Stepper,QuantityStepper}`, `cart/{OrderSummary,OrderLineMini}`, `orders/AddressBlock`, `pages/dev/purchase.astro`. `QuantityStepper` reutiliza `IconButton` (submit, name/value; sin JS).
4. Decisiones: `pickFields` marca como `extra` tambien las claves repetidas (endurece RT-C3) y devuelve '' para las permitidas ausentes; `customerBadge` usa `ORDER_STATUS_LABEL` del backoffice; `OrderSummary` pinta nota (con `lock`) tras el slot `cta`, y `foot` al final; `AddressBlock` une `address` con ", " y usa `h2`.
5. Figma consultados (1 vez): 43:297, 43:339, 43:538, 43:523. No consultados (variantes ya cubiertas): 43:386, 43:459, 54:516, 54:562.
6. Estatico: `npm run check` -> 0 errors, 0 warnings, 10 hints (ajenos). `grep lib/server src/components src/islands` vacio.
7. NO EJECUTADO: pruebas ni build (D-028, D-033). Hook ts-patterns obligo a Record en vez de switch, constantes sin numeros magicos y sin bucles.
8. Archivos ajenos sin preparar en el worktree: `frontend/tests/lib/t151-store.test.ts`, `frontend/tests/helpers/fixtures/before-t152/` (de QA, no mios).
9. Commits: ninguno, preparado. T-151: `feat(ui): base de servidor y textos de la compra (T-151)`; T-152: `feat(ui): componentes compartidos de la compra (T-152)`.

### Traspaso T-061 + T-081 + T-097 — clientes de API de la compra (frontend-dev, 2026-11-28) · IN_REVIEW
1. Hecho: `lib/api/cart.ts`, `wishlist.ts`, `orders.ts` y `payments.ts` con las firmas de 11.5.3 (snake_case, sin `created` en `payOrder`).
2. Contrato: tipos 1:1 con 11.5.3, que 11.5.4 cotejó con el OpenAPI; el vivo (127.0.0.1:8000) tiene las mismas rutas y cabecera `idempotency-key` en `POST /orders` y `POST /payments/…`. Sin campos inventados.
3. Forma (RT-C5): toda respuesta se valida y, si no cuadra, `ApiError(0,'invalid_response')`. Un `status` desconocido, `items` ausente o un importe no numérico fallan. Los importes exigen `currency === 'PEN'`.
4. cart: `updateCartItem` sin campos lanza `invalid_request` sin llamar. Cuerpos con lista cerrada. `cartConflict` y `wishlistFull` devuelven `null` si no es 409.
5. orders: `createOrder` exige UUID y lo envía en `Idempotency-Key`. El cuerpo es `{delivery}` con lista por modalidad (`pickup`: 3 campos). `listOrders` envía `status` repetido. `OrderStatus` se reexporta de `admin-orders`.
6. orders: `checkoutConflict` tipa los 8 códigos. Con `details` mal formados en `checkout_blocked`, `insufficient_stock` o `too_many_pending_orders` devuelve `null` (decisión mía; el paquete no lo fija). `notCancellable` devuelve `{status}`.
7. payments: `payOrder` valida UUID de pedido y de clave y `/^[0-9]{4}$/` antes de llamar. El cuerpo es solo `{card_last4}`. Un `rejected` es resultado. `grep card_number|cvc|cvv|expiry payments.ts` → vacío.
8. Reintentos: las funciones reciben la clave, no la generan. Reutilizarla en un reintento de la misma operación lógica o generar otra es decisión de la página (T-082/T-098).
9. Capas: ningún import de `lib/server/**` ni `astro:env`. Sin `console.*` (grep → 0). Constantes `MSG_*` sin `key`/`secret`/`password`/`token` en el nombre.
10. Hook `typescript-patterns-enforcer`: lo atendí (sin bucles, `switch` ni números mágicos; regex comentadas). Los helpers `isObj`, `isNum` e `isMoney` se repiten por archivo porque el paquete limita los archivos modificables.
11. Estático: `npm run check` → 0 errors, 0 warnings, 10 hints (previos, en `tests/`). NO EJECUTADO: pruebas ni build (D-033).
12. Commit: ninguno — preparado. Rutas: `frontend/src/lib/api/{cart,wishlist,orders,payments}.ts` y este STATUS. Mensajes:
    - `feat(ui): clientes de API de carrito y deseos (T-061)`
    - `feat(ui): cliente de API de pedidos de la tienda (T-081)`
    - `feat(ui): cliente de API de pagos (T-097)`

#### Traspaso T-148 (imágenes del producto) — 2026-11-27 — frontend-dev
1. Estado: IN_REVIEW (pendiente de QA). Rama `t148-ui` (desde 7477bd6).
2. Hecho: slot `images` de `[product_id].astro` con `_action` image-upload | image-alt | image-move | image-order | image-delete; `admin/ImageManager`, `ui/FileDropzone`, isla `image-sort` (firmas del paquete).
3. Transporte: `serverTransport({accessToken, timeoutMs})` (8 s por defecto) y `apiFor(locals, {timeoutMs})`; `FormData` se envía tal cual, sin `Content-Type` (se descarta el que venga) ni `JSON.stringify`; JSON y validación de `path` sin cambios. La subida usa 20 s.
4. Seguridad: `Origin` 403 antes de todo; `Content-Length` > 6 MiB → 413 antes de leer el cuerpo; `request.clone().formData()` en `try` (415); 303 `no-store` a `#imagenes-titulo`; `image_id`/`ids` UUID; `image-order` exige exactamente el conjunto actual (si no, 409 sin llamar); respuesta o `images` de forma inesperada → 503; sin mutación por GET.
5. Errores (sin `msg` del backend): 413 y archivo > 5 MiB «El archivo supera los 5 MiB»; 415 «Formato no admitido: usa JPEG, PNG o WebP»; 422 `invalid_image`/`image_dimensions_exceeded`/`animated_image` en el campo del archivo; otro 422 en el `alt`; 409 `last_image` con `MSG_LAST_IMAGE`; 503 `storage_unavailable` con «Reintentar».
6. Decisiones: el `alt` se recorta y se valida 1–150 antes de llamar; el archivo se reenvía como `imagen` (el nombre del cliente no se usa); «Subir/Bajar» siempre presentes, en el borde son un 303 sin llamada; el servidor calcula el orden de `image-move`; arrastre HTML5 sobre la fila (`draggable` se desactiva mientras se edita un campo), `aria-live` «Imagen movida a la posición N», asa visible solo con la isla lista; `max` sin límite por defecto.
7. Figma: sin nueva consulta (`201:748` ya consultado en T-147); miniaturas de 56 px de VIEWS §12.2.
8. Sin blocker. Riesgos: el `alt` tecleado no se conserva tras un error de subida (la firma de `ImageManager` no lo admite); la subida de 5 MiB en 20 s sin verificar (escalar si falla).
9. Estático: `npm run check → 0 errors, 0 warnings, 9 hints` (los avisos son de `tests/` ajenos). `NO EJECUTADO: pruebas ni build (D-028, D-033)`.
10. Pruebas obligatorias: las del paquete T-148 (transporte, Container API, `happy-dom` de `image-sort`, página, E2E, axe, build).
11. Archivos: `frontend/src/pages/admin/productos/[product_id].astro`, `components/admin/ImageManager.astro`, `components/ui/FileDropzone.astro`, `islands/image-sort.ts`, `lib/api/server.ts`, `lib/server/session.ts`, este STATUS.
12. Commit: ninguno — preparado. Mensaje: `feat(ui): imágenes del producto en el backoffice (T-148)`.

#### Traspaso T-149 (listado de productos `/admin/productos`) — 2026-11-27 — frontend-dev
1. Estado final: IN_REVIEW (D-AB2 = A). Sin frame de Figma; patrón de `/admin/pedidos`.
2. Cambios: `pages/admin/productos/index.astro` y `components/admin/ProductsTable.astro` (Props `{ items: readonly AdminProduct[] }`). `nav.ts` ya tenía Productos habilitado.
3. Consulta: `GET /catalog/admin/products?status&q&page&page_size=20` vía `listAdminProducts`; lista cerrada (status draft|published, q ≤ 100, page 1-4 dígitos); `q` y `status` se conservan en paginación.
4. Contrato: el OpenAPI/`AdminProduct` no trae stock ni filtro de categoría: no se muestran (no se inventan).
5. Estados: 503 + «Reintentar» (error o forma inesperada), 422 en `q`, página fuera de rango, vacío con y sin filtros, 401/403 por `adminErrorResponse`, `no-store`.
6. Columnas: miniatura (sin imagen: placeholder con aria-label), nombre y SKU enlazados a `/admin/productos/{id}`, categoría, precio `formatMoney`, `productPill`, actualizado. Botón «Nuevo producto» en la cabecera y en el vacío sin filtros.
7. Reutiliza AdminLayout, DataTable, StatusPill, Pagination, EmptyState, Notice, Chip, Field, Button. El formulario de filtros va en la página (no había archivo permitido para un componente aparte).
8. Análisis estático: `npm run check` → 0 errors, 0 warnings, 9 hints (preexistentes en tests).
9. NO EJECUTADO: pruebas y build (D-028, D-033).
10. Revisión visual: `/admin/productos` con un borrador y un publicado; pantalla derivada para la segunda pasada de diseño (H-B7).
11. Riesgos: la miniatura usa `main_image.url` tal cual, como `ProductCard`.
12. Commit: ninguno — preparado. Propuesto: `feat(ui): listado de productos del backoffice (T-149)`.

#### Traspaso T-145 (panel `/admin` + acceso del administrador) — 2026-11-27 — frontend-dev
1. Tarea: T-145, más (a) enlace «Ir al backoffice» en `/cuenta` y (b) destino `/admin` tras ingresar (autorizados por el Leader).
2. Estado: IN_REVIEW. 3. Rama `t145-ui` (desde e38ab9b).
4. Archivos nuevos: `pages/admin/index.astro`, `components/admin/{DashboardKpis,DashboardAlerts,DashboardOrders,DashboardStock}.astro`, `lib/admin/dashboard.ts` (firmas exactas del paquete). Editados: `pages/cuenta/index.astro` (solo un `<li>` si `profile.role === 'admin'`), `pages/ingresar.astro` (solo tras el éxito del login). `nav.ts` ya tenía `panel` habilitado: sin cambio.
5. `loadDashboard`: 4 llamadas con `Promise.allSettled`; 401/403 se relanzan, otro fallo o forma inesperada da `{ ok: false }` y `null` solo en ese bloque.
6. Ingreso: sin `next` válido (`safeNext(raw, '') === ''`) y con sesión nueva, `GET /identity/me` con `serverTransport` y el token recién emitido; `role === 'admin'` → `/admin`; cualquier fallo → `/cuenta`. Un `next` explícito gana. Resto del flujo intacto.
7. Figma: `194:206` consultado una vez (sesión creada); capturas y datos del frame no repetidos.
8. Decisiones propias: «Ver inventario» e «Inventario» del frame no se pintan (`/admin/inventario` está deshabilitado); la alerta de stock bajo/agotado enlaza a `/admin/productos`. Sin alerta «vencen pronto» (H-B2). Alertas con pluralización 1/N. KPI enlazan a `/admin/pedidos?status=…`.
9. Sin blocker. Riesgo: `/admin/productos` como destino de las alertas es provisional hasta T-inventario.
10. Análisis estático: `npm run check → 0 errors, 0 warnings, 6 hints`.
11. NO EJECUTADO: pruebas y build (D-028, D-033). Pruebas obligatorias: las del paquete T-145 más (a) y (b): cliente sin enlace, admin con enlace; login sin `next` admin → `/admin`, cliente → `/cuenta`, `me` falla → `/cuenta`, `next` explícito gana.
12. Commit: ninguno, preparado. Mensaje: `feat(ui): panel del backoffice y acceso del administrador desde la tienda (T-145)`.

#### Traspaso T-084 (listado de pedidos del backoffice) — 2026-11-27 — frontend-dev
1. Tarea: T-084. Estado: IN_REVIEW (pendiente de QA).
2. Hecho: `pages/admin/pedidos/index.astro` (SSR, `requireAdmin`, `adminErrorResponse`, `parseOrderQuery`, `page_size` 20), `components/admin/OrderFilters.astro` y `OrdersTable.astro` con las firmas del paquete; `nav.ts`: Pedidos `enabled: true` (única línea compartida).
3. Filtros: formulario GET sin `page` (vuelve a 1); `status` viaja en un `hidden`; chips como enlaces (`hrefForStatus` conserva `q` y fechas); «Limpiar filtros» enlaza a `/admin/pedidos`.
4. Tabla: número enlaza a `/admin/pedidos/{id}?volver=<orderQueryString codificada>` (sin `volver` si está vacía); fila `id="o-{id}"`; distrito o «Recojo en tienda»; «Vence …» solo en `pendiente_pago`, con `formatDateTimeNumeric` completo (el frame muestra «dd/mm hh:mm»).
5. Estados: vacío con y sin filtros, 422 (`fieldErrors` de `q`, `created_from`, `created_to` junto al campo, sin tabla), fallo → 503 con `Notice` y «Reintentar». 401/403/404 por `adminErrorResponse`. Cargando (`197:778`) no se pinta (AB-5).
6. Figma consultados: `197:200`, `197:554`, `197:1058` (una vez cada uno). Desviaciones: sin columna de chevron (el número es el único foco); etiqueta «Número o destinatario» (H-B5) y «Desde/Hasta»; «Unidades» por «Artículos»; sin texto «Mostrando 1–8 de 47» (usa `Pagination` de ui).
7. Estático: `npm run check → 0 errors, 0 warnings, 4 hints` (avisos previos en tests/e2e ajenos). `NO EJECUTADO: pruebas ni build (D-033)`.
8. Pendiente para QA: contraste AA de `Field tone="dark"` y chips bajo `[data-context]`; la alineación vertical de «Aplicar/Limpiar» (margen fijo) a 1440; `?page` mayor al total muestra el vacío con la paginación.
9. Commit: ninguno — preparado. Mensaje: `feat(ui): listado de pedidos del backoffice (T-084)`.

#### Traspaso T-147 (implementación) — 2026-11-27 — frontend-dev
1. Estado: IN_REVIEW. Hecho: `/admin/productos/nuevo` y `/admin/productos/[product_id]` (SSR, POST+PRG; `_action` save|publish|unpublish), `ProductForm`, `SpecsEditor`, `PublishPanel`, `ui/{Select,Textarea,RadioGroup}`, islas `specs-editor` y `unsaved-changes`, `lib/admin/product-form.ts` (firmas del paquete + `saveErrors`, `EMPTY_PRODUCT_VALUES`, `MSG_*` del formulario) y `productos` habilitado en `nav.ts`.
2. Seguridad: `Origin` 403 antes de la guardia, `formData()` en `try` (415), 303 `private, no-store`, UUID inválido → rewrite `/404` sin llamada, sin mutación por GET, `status`/`id`/`images` nunca se leen del cuerpo.
3. Decisiones: `ProductForm` añade el slot `panel` (aside con `PublishPanel`); `images` queda fuera del `<form>` (sin formularios anidados) y en crear muestra «Guarda el producto para añadir imágenes»; `?creado=1` · `?guardado=1|sin-cambios` para el aviso; el mapeo 422 `amount`→precio y `label|value`→especificaciones; el error de pares incompletos va en la fila 1.
4. Figma `201:748` (fileKey `xRC4mg5JmdqlZ6mbv97kGO`, 1 consulta): ajustado (categoría en Datos, etiquetas, política de venta, especificaciones con contador y papelera redonda, panel de 340 px con Guardar/Publicar/Descartar). Desviaciones: sin tarjeta «Registro» ni checklist ✓/✗ (el panel solo conoce `missing` tras un intento; firma cerrada), pill de estado junto al título (AdminLayout protegido; va en el panel), sin alerta de error de imágenes (T-148), crear usa Guardar en el pie del formulario.
5. Verificación: `npm run check → 0 errors, 0 warnings, 4 hints`; `grep -rn "lib/server" src/components src/islands` → vacío. NO EJECUTADO: pruebas ni build (D-028, D-033).
6. Riesgos: `hidden` de los botones de la isla depende de `button[hidden]{display:none}`; diámetro con un decimal solo se valida en formato; plazo según política lo valida el backend (422).
7. Siguiente: qa-reviewer (unitarias, Container API, páginas, E2E, axe, captura a 1440); T-148 rellena el slot `images`.
12. Commits: ninguno — preparado. Mensaje: `feat(ui): formulario de producto y publicación del backoffice (T-147)`.

#### Traspaso T-146 (detalle de pedido del backoffice) — 2026-11-27 — frontend-dev
1. Tarea: T-146. Estado: IN_REVIEW (pendiente de QA).
2. Hecho: `pages/admin/pedidos/[order_id].astro` (GET|POST SSR, PRG) y `components/admin/{OrderLines,OrderSummaryCard,OrderDelivery,OrderActions}.astro` con las firmas del paquete. Reutiliza AdminLayout, StatusPill, Timeline, ConfirmDialog, DataTable, DefinitionList, Field, Notice, islas confirm-dialog y form-busy.
3. Seguridad: `order_id` no UUID → `rewrite('/404')` antes de cualquier llamada; `Origin` ajeno → 403; `formData()` en `try` → 415; éxito → 303 `no-store` a `?actualizado=1`; 409 `invalid_transition` → relee el detalle y avisa (409); 422 → `fieldErrors` (note, carrier, tracking_code); cancelar sin motivo → 422 local sin llamar; `to` fuera de los 5 destinos → 422 sin llamar; cuerpo solo `to`, `note`, `carrier`, `tracking_code` (los dos últimos solo con `enviado`).
4. `?volver=` (aviso del Leader, T-084): nunca se usa como URL ni ruta; se pasa por `parseOrderQuery` + `orderQueryString` y el destino se monta como `/admin/pedidos` + `?` + consulta resultante (+ `#o-{id}`); inválido o ausente → `/admin/pedidos`. El mismo valor saneado se reenvía en el 303.
5. Figma: `199:542` y `200:639`, una consulta cada uno. Desviaciones: importes con `formatMoney` (D-B6 B, sin `.00`); el bloque «Qué acciones aparecen» de Figma no se pinta (D-B4); el motivo es un `Field` de una línea (no hay `Textarea` hasta T-147); `Card` sin la cabecera a 20 px (padding de `Card` md); cabecera de línea «Dto. unitario» (el servidor da el descuento por unidad). `paid_at` rotula el total como «Total pagado».
6. Historial: llega del más antiguo; se invierte y el primero (más reciente) es `current`. Cuenta = `user_id` abreviado (8 + «…», D-AB4).
7. Nota: el formulario del diálogo es de `ConfirmDialog` (sin `data-busy-on-submit`); `OrderActions` añade un guardián de envío doble que ignora «Volver» (`method=dialog`).
8. `lib/admin/nav.ts` sin tocar: «Pedidos» sigue deshabilitado hasta T-084 (el detalle usa `section="pedidos"`).
9. Análisis estático: `npm run check` → 0 errors, 0 warnings, 4 hints (preexistentes en tests/e2e). `NO EJECUTADO: pruebas ni build (D-028, D-033)`.
10. Pendiente de QA: Container API, página con `fetch` simulado, E2E y capturas 1440.
11. Riesgos: no se verificó en navegador; el tamaño del diálogo (30rem de ConfirmDialog) es menor que los 520 px de Figma.
12. Commits: ninguno — preparado. Rutas: `frontend/src/pages/admin/pedidos/[order_id].astro`, `frontend/src/components/admin/{OrderLines,OrderSummaryCard,OrderDelivery,OrderActions}.astro`, `docs/modules/ui/STATUS.md`. Mensaje: `feat(ui): detalle de pedido con transiciones y cancelación (T-146)`.

#### Traspaso T-143 (base de UI del backoffice) — 2026-11-27 — frontend-dev
1. Tarea: T-143. Estado: IN_REVIEW (pendiente de QA).
2. Hecho: `StatusPill`+`status-pill.ts`, `DataTable`, `Timeline`, `ConfirmDialog` (`<dialog>`, `commandfor`/`command="show-modal"`, cancelar con `formmethod="dialog"`), `admin/KpiCard`, islas `confirm-dialog` y `form-busy`, `Button` (`danger`, `ghost`, `sm`), `Notice` (ya tenía slot `actions`; añadido el aspecto Alert en backoffice), `pages/dev/admin-ui.astro`.
3. Auditoría de roles (sustituidos, idénticos en tienda por ser `--text-primary` = ink): `TextLink` (color), `IconButton` (2), `Field` (borde y sombra de foco), `Button` secundario (fg/borde). Con `[data-context=backoffice]` solo en `Button` secundario (borde de control) y `Notice` (tarjeta + contorno 1 px por tono), vía `:global`, sin efecto en la tienda.
4. Auditoría, NO sustituibles sin cambiar la tienda (siguen con `--color-*`): `Availability`, `Badge`, `Card` (tono ink), `Checkbox`, `Checkerboard`, `Chip`, `Field` (fondo/error), `IconButton` (variantes), `Pagination`, `Price`, `Wordmark`, `Button` primario/dark/mint. Son colores de marca/estado sin rol equivalente; `Chip`, `Checkbox`, `Pagination` y `Badge` en backoffice (T-084/T-146) necesitarán revisión o roles nuevos (pedir a T-142). `Button dark` no se ve sobre el fondo del backoffice (no se usa ahí).
5. Tokens de 3.5 usados sin existir aún en esta rama (los aporta T-142): `--size-control-sm`, `--size-th`, `--size-row`, `--size-row-lg`, `--size-pill`, `--content-max-bo`, `--radius-dialog`, `--bg-surface-raised`, `--stroke-control` (ya existe). Sin ellos `/dev/admin-ui` se ve mal hasta integrar T-142.
6. `admin-ui` usa `<div data-context="backoffice" class="on-dark">` en vez de `BaseLayout context` (aún no existe); con T-142 puede cambiarse sin más.
7. Decisiones: `KpiCard` `pending`/`error` llevan `role="group"` y `aria-label` («Etiqueta: Sin contrato/No disponible»); `DataTable` lleva `role="region"` + `tabindex=0` + `caption` `sr-only`; las celdas numéricas piden `data-align="end"` en el `<td>`. Overlay del diálogo `--overlay-forest-strong` (92 %, el contrato dice 75 %: sin token de 75 %, se anota).
8. Figma: `193:21` (una consulta; respuesta dispersa: solo iconos + captura, usada como referencia visual de Alert/Pill/KpiCard). `200:639` no consultado (lo cubre T-146 y VIEWS §12).
9. Comprobado: `npm run check` → 0 errors. NO EJECUTADO: pruebas ni build (D-033).
10. Pendiente para QA: la unión `PillTone` debe igualar la de `lib/admin/status.ts`; contrastes de §12.7 (el tono `pending` amarillo sobre transparente depende del fondo de tarjeta).
11. Riesgos: tienda intacta por construcción (cambios aditivos o con el mismo valor calculado); falta verificarlo con la prueba de estilos de QA.
12. Git: ninguno — preparado. Mensaje: `feat(ui): componentes base del backoffice (T-143)`.


#### Traspaso T-142 (marco del backoffice) — 2026-11-27 — frontend-dev
1. Tarea: T-142 (D-049, D-050). Estado: IN_REVIEW (pendiente de QA).
2. Hecho: 3.5 en `tokens.css` (13 tokens + bloque `[data-context='backoffice']` al final, `:root` intacto); `BaseLayout` con `context`; `AdminLayout` (sidebar 260 con popover por debajo de 1025 px, topbar 72, migas, cabecera con slot `actions`); `NavItem`, `UserMenu`; `lib/admin/nav.ts` (solo Panel habilitado, resto «Pronto» sin `href`); `lib/server/admin.ts` (3.6); `/admin` en `PROTECTED_PREFIXES`; `formatDateTimeNumeric`; 17 iconos; `/admin/sin-permiso` (403), `/admin/no-disponible` (503), `/dev/admin-layout` (404 fuera de desarrollo).
3. Archivos: `frontend/src/{styles/tokens.css,layouts/{AdminLayout,BaseLayout}.astro,components/admin/{NavItem,UserMenu}.astro,components/ui/icons.ts,lib/admin/nav.ts,lib/server/{admin,guard}.ts,lib/format.ts,pages/admin/{sin-permiso,no-disponible}.astro,pages/dev/admin-layout.astro}`.
4. Decisiones: un solo `<nav>` (la barra lateral es el propio popover; `display` de autor lo fija en escritorio). `UserMenu` repite «Ver tienda» solo por debajo de 1025 px. `h1` con `--text-h3` (30 px a 1440; Figma 32). Damero de 20 px calculado (`--space-16 + --space-4`), sin token nuevo. Iconos dibujados a mano (Figma solo entrega SVG temporales).
5. Figma (una consulta por nodo): `194:35` y `193:21` (incluye `NavItem` `193:189`). La captura salió en esa misma consulta; no se repitió. Captura de `/dev/admin-layout` frente al frame: NO hecha (requiere sesión de administrador y servidor).
6. Ejecutado: `npm run check → 0 errors, 0 warnings, 3 hints` (hints en tests de QA, ajenos). NO EJECUTADO: pruebas y build (D-028, D-033).
7. Riesgos: `AdminLayout` con prop aditiva `minimal?: boolean` (autorizada por el Leader): solo wordmark, contenido y «Volver a la tienda»; sin barra lateral, migas ni `UserMenu`. La usan `/admin/sin-permiso` y `/admin/no-disponible`. `Button` `secondary` usa tinta sobre oscuro: las páginas de T-142 usan `mint`; lo corrige la auditoría de T-143. `Astro.url` tras `rewrite` no se ha comprobado en ejecución (Reintentar usa `pathname`).
8. Siguiente: QA (tests ya presentes en `frontend/tests/**` sin preparar por mí).
12. Commits: ninguno — preparado. Mensaje: `feat(ui): marco del backoffice, tema oscuro y guardia de administrador (T-142)`.



#### Traspaso T-144 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-144, clientes de API de administración y utilidades `lib/admin/*`.
2. Hecho: `lib/api/admin-{orders,catalog,inventory}.ts` (firmas 3.7, cotejadas con el OpenAPI vivo: rutas, métodos, consultas y campos 1:1; sin discrepancias) y `lib/admin/{status,money,order-query,errors,messages}.ts` (3.8).
3. Archivos: solo los 8 de "Puede modificar" más `messages.ts`; nada protegido ni de T-142/T-143.
4. Decisiones: `listAdminOrders`, `listStock`, `listAdminProducts` y `transitionOrder` desestructuran la lista cerrada de claves; `PillTone` duplicado a propósito en `status.ts`; `parseSoles` con regex ASCII y `parseInt` sobre enteros (sin `parseFloat`).
5. `uploadProductImage` solo arma el `FormData` (`file`, `alt`); la rama de FormData del transporte es de T-148 (hoy `http`/`server` no la contemplan).
6. `fieldErrors`: `missing`/`string_too_short` → «Completa este campo.», `string_too_long` → texto largo, resto → «El valor no es válido.»; nunca `msg`.
7. `MSG_PUBLISH_MISSING` y los `MSG_*` sin las palabras del hook de secretos; sin `console.*`, sin imports de `lib/server` ni `astro:env`.
8. Ejecutado: `npm run check → 0 errors, 0 warnings, 2 hints` (análisis estático, no es evidencia). NO EJECUTADO: pruebas ni build (D-028, D-033).
9. Pendiente para QA: criterios de T-144 (tabla de bordes de `parseSoles`, `parseOrderQuery`, `transitionTargets`, `fieldErrors`, pills, fuente sin `lib/server`).
10. Riesgos: ninguno de contrato; `parseOrderQuery.invalid` es informativo (la página no lo exige).
11. Siguiente: QA modo B; T-145/T-084/T-146/T-147 importan estas firmas.
12. Commits: ninguno — preparado. Mensaje: `feat(ui): clientes de API de administración y utilidades (T-144)`.
#### Traspaso T-128 + T-131 (registro con fecha de nacimiento) — 2026-11-27 — frontend-dev
1. Tarea: T-128 + T-131 (D-045, N-8). Estado: IN_REVIEW (pendiente de QA).
2. Hecho: `/registro` SSR (`registro.astro`, `RegisterForm.astro`, `lib/server/register.ts`) y `/auth/callback` ampliado.
3. `validateRegister(input, today?)`, `limaToday(now?)`, `isAdult(birth, today)` (regla del 29-feb: tupla mes/día, SPEC identity §13.3). Errores por campo: formato, futura, 1900, más de 120 años, menor ("Debes tener 18 años o más").
4. POST: Origin 403, `formData()` en try (415), 303 con `no-store`, `next` por `safeNext`. Menor o dato inválido: 422 **antes** de `signUp`; la fecha no sale de la página.
5. `signUp` con `data: { full_name, accept_privacy_version, birth_date }`. Sin sesión: éxito (`sent`) igual para correo nuevo o repetido. Con sesión: `PATCH /identity/me` de mejor esfuerzo y 303.
6. `callback.ts`: añade `birth_date` (si cumple `YYYY-MM-DD`) al PATCH y luego `auth.updateUser({ data: { birth_date: null } })`, ambos de mejor esfuerzo, sin consola.
7. `RegisterForm`: props aditivas `next`, `maxDate` (hoy en Lima, para `max`) y `sent`; no importa de `lib/server`.
8. Desviaciones: (a) sin consulta a Figma: la skill exigía fileKey, que no consta en `docs/`; se siguió VIEWS §4.4 (no se gastó cuota); revisar posición del arte y la fecha en la captura. (b) `Field.max` está tipado `number` y `ui/` es ajeno: se pasa `max` de fecha con un cast `as object` en el componente. (c) `Checkbox` no tiene `tone="dark"`: color de texto y error ajustados desde `RegisterForm` con `:global`; el borde de la casilla sobre forest no se tocó (revisar contraste en QA/frontend-lead).
9. Análisis estático: `npm run check` → 0 errors, 0 warnings, 0 hints.
10. NO EJECUTADO: pruebas y build (D-028, D-033).
11. Para QA: unitarias de `validateRegister`/`isAdult` (18 hoy, mañana, 29-feb, 120/121 años), Container API de `RegisterForm`, E2E (menor rechazado sin llamar a Auth; mayor: Mailpit, callback, `GET /identity/me` con `birth_date` y metadatos sin la fecha; correo repetido), axe, capturas 1440 y 375.
12. Commit: ninguno, preparado. Mensaje: `feat(ui): pantalla de registro con fecha de nacimiento y consentimiento (T-128)`.

#### Traspaso T-129 — 2026-11-27 — frontend-dev
1. Tarea: T-129 `/cuenta` (perfil, fecha de nacimiento D-045/N-8, cierre de sesión). Estado: IN_REVIEW.
2. Hecho: `pages/cuenta/index.astro` (SSR, `no-store`), `components/account/ProfileForm.astro`, `lib/api/identity.ts` (`Profile.birth_date`, `updateProfile` con `birth_date?`). Transporte `apiFor(locals)`; sin `fetch` nuevo; sin dependencias.
3. Comportamiento: GET carga `getProfile`; POST comprueba `Origin` (403), `formData()` en `try` (415), PATCH solo con campos cambiados (vacío = `null`; `birth_date` solo si estaba vacía). Éxito: 303 a `/cuenta?guardado=1` (PRG) con "Datos guardados" (`role="status"`).
4. Fecha: sin ella, `Field type="date"` + hint D-045 + `autocomplete="bday"`; con ella, solo lectura (`formatDateOnly`) + "Para corregirla, contacta con atención al cliente."
5. Errores: 422 por `loc` → campo (`birth_date_future|too_old|underage`, formato, nombre, teléfono); 409 `birth_date_locked` → mensaje de formulario; 401 → 302 `/ingresar?next=%2Fcuenta`; 5xx/red → 503 con `Notice` y "Reintentar" (en carga) o mensaje de formulario; el formulario conserva lo escrito.
6. Privacidad: la fecha no va a consola ni logs; no hay `console.*`. No se muestra rol ni `user_id`.
7. Cierre de sesión: `<form method="post" action="/salir">`; enlaces a `/cuenta/pedidos` y `/cuenta/lista-de-deseos` (404 hasta sus tareas).
8. Figma: ninguno (G-3); tokens, `PageTitle`, `Card`, `Field`, `Button`, `Notice`, `TextLink`.
9. Decisión menor: el aviso de éxito usa PRG con `?guardado=1`; sin cambios en el formulario se muestra "Datos guardados" sin llamar al backend.
10. Riesgo: si el backend responde 401 con una cookie aún válida, `/ingresar` redirige de vuelta a `/cuenta` (bucle posible; caso de token revocado, N-9).
11. Evidencia: `npm run check → 0 errors, 0 warnings (185 files)`; NO EJECUTADO: pruebas ni build (D-028, D-033).
12. Commit: ninguno, preparado. Mensaje: `feat(ui): página de cuenta con perfil, fecha de nacimiento y cierre de sesión (T-129)`.

#### Traspaso T-127 (correcciones tras QA) — 2026-11-27 — frontend-dev
- Contraste: el formulario va sobre `forest` (VIEWS §4.3; sin consulta a Figma). Prop aditiva y opcional `tone?: 'light'|'dark'` (por defecto `light`) en `layout/PageTitle.astro` y `ui/Field.astro`; `dark` usa solo tokens existentes (menta, marfil, `--color-red-soft` para el error). `AuthForm` pasa `tone="dark"`.
- POST con cuerpo no formulario: 415 (antes 500). Con sesión, 303 con `Cache-Control: private, no-store` (Response manual).
- `AuthForm` ya no importa de `lib/server`: el mensaje 503 vive en `src/lib/auth-messages.ts` (`auth-errors.ts` lo reexporta); `next` llega validado desde la página.
- RT-1: `font-size` del arte con token; `toFixed` sustituido por `Math.round`.
- `npm run check → 0 errors, 0 warnings (181 files)`; pruebas NO EJECUTADAS. Preparado, sin commit; mensaje: `feat(ui): pantalla de ingreso (T-127)`.

#### Traspaso T-127 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-127 · 2. Estado: IN_REVIEW (listo para QA). Figma: no se consultó; nodos ya documentados en VIEWS §4.3 y BRIEF §12 (D-031, cuota).
3. Hecho: `pages/ingresar.astro` (SSR, GET|POST `/ingresar?next=`), `components/auth/{AuthSplit,WatchmakerArtwork,AuthForm}.astro`, `islands/password-toggle.ts`, `lib/server/auth-errors.ts`. Sin cambios en `ui/**`, `layout/**`, `layouts/**`, `middleware.ts`; sin tokens nuevos ni `assets/auth` (arte en SVG inline).
4. `AuthSplit` envuelve `AuthLayout` (título por variante) y reenvía slots `art` y por defecto; el `AuthLayout` existente ya oculta el arte bajo 800 px.
5. POST: Origin igual a `url.origin` (si no, 403, como `/salir`); `next` por `safeNext` (fallback `/cuenta`), también el del campo oculto; ya autenticado, 303 sin formulario. 422 por campo (`novalidate`, valida el servidor); credenciales 401, correo sin confirmar 403, límite 429, red/5xx/`AuthConfigError` 503 con "Reintentar" (enlace a `/ingresar?next=`). Éxito, 303 a `next`. `Cache-Control: private, no-store`.
6. Contraseña: sin `value`, no se registra; sin `console`. Mismo mensaje para correo inexistente y contraseña errónea (cualquier 4xx no listado cae en 401 genérico).
7. `Notice` de error con `tabindex="-1" autofocus` (foco sin JS). El ojo (`IconButton`, `data-password-toggle`, `aria-controls="password"`) queda oculto por CSS hasta que la isla lo activa; alterna `type`, `aria-pressed` y `aria-label`; idempotente (`data-ready`).
8. Sin "Recuérdame" ni "¿Olvidaste…?" (H-18). "Crear cuenta Valmont +" apunta a `/registro?next=`.
9. Desviaciones: `mapAuthError` acepta además `message?: string` (la prueba de QA `tests/lib/auth-errors.test.ts:94` lo pasa; sin ello `npm run check` falla). Añadido `SERVICE_UNAVAILABLE_MESSAGE` (export). `AuthForm` valida `next` otra vez. El arte es una interpretación SVG de `32:585` (sin captura de Figma): revisar contra el frame.
10. Pendiente de QA: `AuthLayout` no pinta `SiteFooter` ni damero propio (el damero menta va al final del formulario); revisar visualmente.
11. Evidencia: `npm run check → 0 errors, 0 warnings, 0 hints (175 files)` (análisis estático, no cuenta). NO EJECUTADO: pruebas ni build (D-028, D-033).
12. Commit: ninguno, preparado. Mensaje: `feat(ui): pantalla de ingreso (T-127)`.

#### Traspaso T-126 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-126 · 2. Estado: IN_REVIEW (listo para QA, revisión de seguridad a fondo). Figma: no aplica.
3. Hecho: `lib/server/{guard,supabase,session}.ts`, `middleware.ts`, `env.d.ts` (`Session`, `App.Locals`), `lib/api/browser.ts`, `pages/bff/[...path].ts`, `pages/auth/callback.ts`, `pages/salir.ts`, `.env.example`, `astro.config.mjs` (`SUPABASE_ANON_KEY` obligatoria, sin `shortcut`), `scripts/review-up.sh` (genera `frontend/.env`).
4. Versiones (D-042): `@supabase/ssr` 0.12.7, `@supabase/supabase-js` 2.119.2 (rangos `^`). Solo esas; `package-lock.json` +10 paquetes transitivos.
5. Seguridad: cookies `httpOnly`, `SameSite=Lax`, `path=/`, `Secure` en PROD, forzadas en `cookieOptions` y en cada `setAll`. Sesión con `getClaims()` (renueva si caduca) y token de `getSession()` solo si hay claims; nunca se lee `session.user`. Token solo en `locals`; no hay `PUBLIC_*`. Sin logs de sesión.
6. Middleware: no toca `isPrerendered`; cliente de Supabase perezoso (`locals.supabase` es un getter, uno por petición); sin cookie `sb-*-auth-token` no crea cliente. Protegida sin sesión → 302 `loginUrl`; `Cache-Control: private, no-store` en protegidas y cuando se escriben cookies. Con cookie y sin configuración: protegidas → 500 genérico; públicas siguen.
7. `isProtectedPath` decodifica, colapsa `//` y pasa a minúsculas (`/%63uenta` y `/Cuenta` protegidas; `/cuentas` no; decodificación inválida → protegida). `safeNext` rechaza `\`, control, `//`, sin `/` inicial y origen distinto.
8. Proxy `/bff/*`: orden 404 (lista + sin `.`/`..`/`\`/`?`/`#` ni `orders/admin`) → 405 (solo GET/POST/PATCH/PUT/DELETE) → 403 (no-GET sin `Origin` igual a `url.origin`; la ausencia también) → 401 → `Idempotency-Key` (`[\x21-\x7e]{1,128}`, si no 400) → cuerpo (≤16 KiB, 413; no JSON 415; JSON inválido 400). Solo envía `Authorization`, `Accept`, `Content-Type` e `Idempotency-Key`. `redirect: 'manual'`, 10 s → 504, red → 502. Respuesta: estado y cuerpo del backend, sin `Set-Cookie`, `no-store`; no-JSON → 502.
9. Desviación consciente: el proxy usa `fetch` directo (no `serverTransport`) porque el transporte devuelve datos y pierde el estado (p. ej. 201 de `POST /orders`) y el cuerpo exacto del error; destino igualmente fijo (`API_BASE_URL` + `/api/v1/` + segmentos codificados). Si el backend responde 401 se llama `endSession` (signOut local + borra cookies `sb-*`; esa `Set-Cookie` es nuestra, no del backend).
10. `/auth/callback`: sin `code` o con `error` o fallo → 302 `/ingresar?error=confirmacion`; éxito → PATCH `/identity/me` (mejor esfuerzo, solo si `full_name` y `accept_privacy_version` son cadenas) y 302 `safeNext(next,'/cuenta')`. `/salir`: POST con `Origin` igual (si no 403), `signOut({scope:'local'})`, 303 `/`; GET → 405. `session.ts` exporta además `resolveSession` y `endSession` (adición a las firmas).
11. Para el Leader: `supabase/config.toml` línea 172, `additional_redirect_urls = ["http://localhost:4321", "http://localhost:4321/auth/callback"]` (sin tocarlo yo). `review-up.sh` crea `frontend/.env` solo si no existe (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `API_BASE_URL`; nunca `service_role`) y reinicia `astro dev` si lo creó; no probado (Supabase local no levantado). `docs/setup.md` §3 debe nombrar `frontend/.env`. Tras `astro dev`, `npm run build` sin variables debería seguir pasando (no ejecutado).
12. `cd frontend && npm run check → 1 error`: `tests/components/site-layout.test.ts:299` (prueba de QA, protegida) pasa `locals.session = { id: 's-1' }` y choca con el tipo `Session` del contrato 3.2; corregir ahí (no es de producción). Resto: 0 errors. `NO EJECUTADO: pruebas ni build (D-028, D-033)`. El hook de estilo del entorno exigió enlaces a regex101 y constantes para códigos HTTP: no aplicado (no es regla del proyecto).
13b. Corrección tras QA (bloqueante): `SUPABASE_ANON_KEY` vuelve a `optional: true` (shortcut: ningún import de `astro:env` falla al cargar); su ausencia acaba en `AuthConfigError` y solo responden 500 genérico protegidas, `/bff`, `/auth/callback` y `/salir` (con cookie de sesión; sin ella `/bff` da 401). `/salir` y callback leen `locals.supabase` dentro de `try`; el proxy exige `application/json` exacto (con parámetros). `env -u SUPABASE_ANON_KEY npm run build` → ok; servidor sin clave: `/` 200, `/relojes` 200, `/cuenta` 302, `/bff/cart` 401; con cookie `sb-*`: `/bff/cart` 500, `/cuenta` 500, `/relojes` 200. `npm run check` → 0 errors.
13. Commit: ninguno — preparado. Mensaje: `feat(ui): sesión SSR con cookie httpOnly, guardia de rutas y proxy /bff (T-126)`.

### T-136 · frontend-dev · IN_REVIEW (Jaro solo en el wordmark, D-044)
Cambio solo de familia, peso, tamaño y espaciado de letra; sin lógica.

| Archivo | Antes | Ahora |
|---|---|---|
| ui/Button | Jaro 20 px | Phudu 600, 16 px (`--text-body-ui`), tracking 0.02em, mayúsculas |
| catalog/ProductCard `.cta` | Jaro 20 px | Phudu 600, 16 px, tracking 0.02em, mayúsculas |
| home/CollectionLinks | Jaro | Phudu 700 |
| home/FeaturedProduct h2 | Jaro 400 | Phudu 700 |
| pages/nosotros `.awards__block` | Jaro | Phudu 700 |
| ui/Badge `product` | Jaro | Geist 700 |
| layout/SiteHeader nav | Jaro 20 px | Geist 600, 16 px, tracking 0.04em; mayúsculas se mantienen (BRIEF §3: MAYÚSCULAS en navegación) |
| ui/Wordmark, SiteFooter `.site-footer__mark` | Jaro | Jaro (sin cambio; la regla es solo el wordmark) |

- Pie: se quitó el flex de >=800 px; los enlaces siguen en la rejilla de 2 columnas, sin huérfanos.
- `grep font-brand` fuera de tokens.css: solo Wordmark y `.site-footer__mark`. `dev/tokens.astro` intacta.
- `npm run check → 0 errors, 0 warnings, 0 hints` (no cuenta como evidencia). NO EJECUTADO: pruebas ni vista en navegador (D-033).
- Para QA: comprobar desbordamiento a 360/375/800/1280 (Phudu 700 es ancha en CollectionLinks gigantes, FeaturedProduct h2 y nosotros). Pruebas existentes (`ui-actions`, `t133-header-footer`) pueden esperar `--font-brand` en botón/nav: revisar, no tocadas.

#### Traspaso T-133 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-133 · 2. Estado: IN_REVIEW (listo para QA). Figma: no consultado (D-031, cuota; D-02 y D-09 ya documentados en REVIEW-2026-11-27).
3. Hecho: D-01 `Checkerboard rows={2}` en cabecera y pie. D-02 el wordmark de la cabecera `full` mide `25cqi` del contenedor de marca (móvil) y `min(8rem, 16cqi)` desde 800 px; el contenedor es `.site-header__brand` (`container-type: inline-size`, `flex: 1`). Desde 800 px la marca pasa a ser un bloque (wordmark + símbolo, y el descriptor debajo, `flex-basis: 100%`); la búsqueda mide `clamp(12rem, 22vw, 18rem)`. D-09 pie en < 800: enlaces en rejilla de 2 columnas (sin huérfano), wordmark `14cqi` centrado; desde 800 vuelve a flex y `24cqi`. D-14 el contacto del pie pasa a `--font-ui` (Geist), sin mayúsculas ni Jaro; solo el wordmark conserva Jaro.
4. Anchos del wordmark de la cabecera (antes → después): 360 px: 92 → 120; 375: ~95 → 134; 800: ~115 → 227; 1280: 115 → 467 (Figma ≈ 490). Medidos en dev (`astro dev`, detenido). Sin desbordamiento horizontal a 360, 375, 800 y 1280.
5. Decisión mía: por debajo de ~12 rem de ancho de marca (móvil) se oculta el símbolo de 32 px para dar el sitio al wordmark junto a los 4 botones de 44 px (se quitó además el `gap` de 4 px entre botones). Sigue en ≥ 480 px aprox. Si el Leader prefiere símbolo en móvil, el wordmark baja a ≈ 95 px.
6. Para QA: pruebas que asuman `rows=1`/`data-rows`, el tamaño `--text-h3` del wordmark, símbolo visible en móvil, contacto en `--font-brand`/mayúsculas o enlaces del pie en flex en móvil pueden cambiar (`site-layout.test.ts`, `site-header-footer.spec.ts`). No tocadas. Comprobar foco/primer enfocable (enlace de salto) y menú móvil. `Wordmark.astro` sin cambios (el tamaño se fija desde la cabecera).
7. `cd frontend && npm run check → 0 errors, 0 warnings, 0 hints`. `NO EJECUTADO: pruebas (D-028, D-033)`.
12. Commits: ninguno — preparado: `frontend/src/components/layout/SiteHeader.astro`, `SiteFooter.astro`, este STATUS. Mensaje: `fix(ui): cabecera y pie con damero de dos filas, wordmark mayor y contacto legible (T-133)`.

#### Traspaso T-135 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-135 (D-10) · 2. Estado: IN_REVIEW (listo para QA). Figma: no consultado.
3. Hecho (solo `catalog/ProductCard.astro`; `ProductGrid` sin cambios): `Availability` sale del pie y pasa al cuerpo, en su propia línea; el pie queda precio (izq.) + "Ver detalles" (der.) en una fila sin wrap. El `.price` del pie reserva la 2.ª línea (original + ahorro) con `min-block-size` desde tokens, así el pie mide igual con o sin descuento. `wishlist` y `compact` conservan `flex-wrap`; `compact` sin reserva. Props y enlace extendido intactos.
4. Medidas (top de `.foot`/precio/"Ver detalles", px, dev :4338, backend main):
   - Antes: `/dev/products` 1280 store `993/972/993` y 800 `989/970` (±19-21 px por una tarjeta con descuento/disponibilidad larga); `/relojes` 1280 `2284/2305/2305`.
   - Después: `/relojes` 1280 y 800, y `/dev/products` store/related/wishlist 1280 y 800: top de pie, precio y "Ver detalles" idénticos en cada fila (diferencia 0 px).
5. Evidencia: `npm run check → 0 errors, 0 warnings, 0 hints`. Medición con Playwright ad hoc (script temporal borrado). NO EJECUTADO: pruebas ni build (D-033). CLS: no medido; imagen con `aspect-ratio` y pie de altura reservada.
6. Riesgo: la reserva de 2.ª línea usa `--leading-body-ui`; si el original envuelve a 3 líneas en tarjetas muy estrechas (<~240 px) vuelve a desalinear. Disponibilidad movida sobre el divisor (cambia el orden visual vs. antes).
12. Commit: ninguno — preparado. Mensaje propuesto: `fix(ui): pie de tarjeta de producto alineado en la rejilla (T-135)`.

#### Traspaso T-134 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-134 (D-05, D-11) · 2. Estado: IN_REVIEW. 3. Hecho: `FilterBar` envuelto en `<details class="filters">` sin JS; `<summary>` "Filtros" + "N activos"; abierto si hay filtros activos u `open`. Precios en 2 columnas en móvil; fila de acciones única (casilla + Aplicar + Limpiar). "Limpiar filtros" 44 px.
4. Archivos: `components/catalog/FilterBar.astro`, `pages/relojes/index.astro` (solo pasa `open`), esta STATUS. `ActiveFilters` sin cambios.
5. Decisiones: en >= 800 px el resumen se oculta y `details::details-content{content-visibility:visible}` fuerza la barra desplegada; solo bajo `@supports selector(::details-content)`, si no, el resumen sigue siendo un plegable usable. Prop opcional aditiva `open?` en `FilterBar` (para error de validación; las demás no cambian).
6. Medidas (dev, 375 px): primer reloj a 809 px de scroll con plegado (antes ~1400 según REVIEW); resumen 44 px; con filtros activos abre y muestra "2 activos". 1280 px: Aplicar, Limpiar y casilla en la misma fila (top 813, alto 44); selects alineados (top 747).
7. Figma: no consultado. 8. Análisis estático: `npm run check` -> 0 errors, 0 warnings. NO EJECUTADO: pruebas (D-028, D-033).
9. Para QA: revisar `e2e/catalog*.spec.ts` que asuman los filtros visibles a 375 sin filtros activos (ahora cerrados; hay que abrir el `summary`). Foco visible y estado nativo del `details`.
10. Commit: ninguno, preparado. Mensaje: `fix(ui): barra de filtros alineada y plegable en móvil (T-134)`.

#### Traspaso T-137 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-137 · 2. Estado: IN_REVIEW (listo para QA). Figma: no consultado.
3. Hecho: `HeroCta` sin foto: bloque de marca (forest, `/brand/symbol.svg`, `Checkerboard rows=2`); prop `image` ahora opcional (foto propia futura, sin marcas ajenas). `hero.png` borrado (`git rm`). D-03 `margin-block-start: --space-48` en el hero. D-06 `PageTitle` en `--color-forest`. D-07 `FeaturedBanner` en ink, 50/50 (texto + bloque forest-mid con símbolo), sin CTA (P-2). D-08 manifiesto en h2 (32/36 a 375) y h1 desde 800 px; enlaces `clamp(36px…128px)` y "(demo)" con `nowrap`. D-12 `DefinitionList` variante `rows` (etiqueta/valor, desde 480 px de contenedor); la ficha la usa. D-13 asesor `align-self: flex-start`.
4. Fuera de la lista "Puede modificar" (mínimo imprescindible): `pages/index.astro` (quita import e `image` de hero.png, que ya no existe) y `pages/relojes/[slug].astro` (`variant="rows"` en lugar de `columns={2}`). Sin tocar T-134.
5. D-06: el título del catálogo sale forest solo con `PageTitle`; la frase de apoyo con el total vive en `pages/relojes/index.astro` (T-134): pendiente allí. D-07: el informe excluye el CTA hasta P-2; el encargo pedía CTA: se siguió el informe.
6. Para QA: las pruebas de portada que exigen `img[fetchpriority=high]` como LCP del hero deben cambiar (ya no hay imagen; el hero lleva `<img>` decorativa del símbolo, `alt=""`). `imageAlt` eliminado de `data/home.ts`. Revisar `[data-columns='2']` de la ficha (ya no se usa ahí) y capturas 1280/375.
6b. Corrección RT-1 (QA): `--text-giant` añadido a `tokens.css` (autorizado por el Leader); `CollectionLinks` usa `var(--text-giant)`.
7. `cd frontend && npm run check → 0 errors, 0 warnings, 0 hints`. `NO EJECUTADO: pruebas (D-028, D-033)`.
12. Commit: ninguno — preparado. Propuesto: `fix(ui): hero sin marca ajena y ajustes visuales menores de la revisión (T-137)`.

#### Traspaso T-122 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-122 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `/nosotros`, `/privacidad`, `/terminos` estáticas (`prerender = true`), un `h1` cada una. Nosotros: hero + compromisos (`AwardsList`) + `ContactBlock#contacto` (teléfono, correo y red de `SITE`). Legales con secciones de `data/legal.ts`; `/privacidad` muestra fecha y `PRIVACY_VERSION`. Cada bloque lleva `data-demo-content` y un `Badge` "Contenido de demostración".
4. Archivos: `frontend/src/pages/{nosotros,privacidad,terminos}.astro`, `frontend/src/components/about/{AwardsList,ContactBlock}.astro`, `frontend/src/data/{about,legal}.ts`.
5. Estático: `npm run check -> 0 errors, 0 warnings, 0 hints (121 files)`. NO EJECUTADO: pruebas y build (D-033).
6. Figma: sesión creada; `get_design_context` de `1:381` una vez (Tablet/Mobile no consultados: se resuelven apilando a <800 px). Las fotos del nodo (hombre preparando bebidas, destilería) son ajenas a la relojería (BRIEF §9): no se descargan; bloque de color de token (mint y forest-mid) y se anota. Sin `assets/about/`.
7. No copiado (P-9): reconocimientos 2022-2025, "Est. 2005", "Mike Vera", teléfono +51 987... del frame. Compromisos ficticios en `about.ts`.
8. Desviaciones: `ContactBlock` no usa `DefinitionList` (su estilo es para fondo claro; lista `dl` propia). `ContactBlock` tiene `<slot />` y `<slot name="media" />` extra para la etiqueta de demostración. `AwardsList` recibe `items` mutables (`[...about.awards.items]`). `min-height: 240px` suelto como en `StoreBanner`.
9. Cache-Control: el paquete no lo pide; páginas prerenderizadas.
10. Textos legales no definitivos; revisar por abogado.
11. Revisión: http://localhost:4321/nosotros, /privacidad, /terminos.
12. Commit: ninguno — preparado. Mensaje: `feat(ui): página Nosotros y páginas legales con contenido de demostración (T-122)`.

#### Traspaso T-124 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-124 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `/relojes` SSR con migas, `PageTitle` + "{total} modelos" (`role="status"`), `FeaturedBanner`, `FilterBar` (form GET con "Aplicar"), `ActiveFilters`, `ProductGrid` (h2 por tarjeta) y `Pagination`; estados vacío, 422, error/5xx (502 + "Reintentar"), rango de precio invertido (sin petición) y URL inválida (Notice, valores ignorados). Página > última: 302 a la última.
4. Archivos: `frontend/src/pages/relojes/index.astro`, `frontend/src/components/catalog/{FilterBar,ActiveFilters,FeaturedBanner}.astro`, `frontend/src/lib/catalog/query.ts`, `frontend/src/data/featured.ts`, esta STATUS.
5. Estático: `npm run check -> 0 errors, 0 warnings, 0 hints (94 files)`. Comprobado con curl en dev (no es evidencia): /relojes 200 "12 modelos"; rango invertido 200 + Notice; sort/page/precio inválidos 200 + Notice; page=99 302. NO EJECUTADO: build y pruebas (D-033).
6. Contrato: sin cambios. N-3 resuelto en `parseCatalogQuery` (lista cerrada, slugs `^[a-z0-9][a-z0-9_-]{0,63}$`, soles enteros <= 1e8, `relevance` sin `q` se descarta por el 422 de CATALOG-R8). `lib/api/catalog.ts` (protegido) no se tocó: `listProducts` sigue reenviando `{...f}`, pero `filters` ya viene limpio.
7. Decisiones: chips de precio "Desde/Hasta S/ X" con `formatMoney({amount: soles*100})` (solo presentación); chip `q` "Búsqueda: ..." (al quitarlo se elimina `sort=relevance`); `q` viaja en un hidden del form; selects nativos con tokens (no hay `Select` en ui/); orden "Relevancia" solo con `q`; "Complicación" y vista cuadrícula/lista fuera del form, inertes (`aria-disabled`/`aria-hidden`); banner sin foto (BRIEF §9), `data-demo-content`; 422 responde 200 con Notice, 5xx/red 502; Cache-Control público solo en éxito, `no-store` en errores. Imágenes LCP (3 primeras): las marca `ProductGrid`.
8. Seguridad: sin `set:html`; valores de URL validados y escapados por Astro; sin parámetros desconocidos hacia la API.
9. Figma (una vez cada uno): `51:357` y `51:345`. Desviaciones: Figma usa desplegables en fila y conmutador de stock; aquí cuadrícula con etiquetas visibles, precio en dos campos y "Solo disponibles" como casilla. Sin captura contrastada (RT-10, frontend-lead).
10. Para QA: Container API de `FilterBar`/`ActiveFilters`; unitarias de query.ts; E2E con `SUPABASE_ANON_KEY` definida (la ruta importa `astro:env/server`).
13. Corrección tras QA: H-1 bloque `<style is:inline>@layer ...</style>` en `BaseLayout.astro`; H-2 `Limpiar todo` con min 44 px; H-3 `q` sin caracteres de control antes de recortar. `npm run check` sin errores.
12. Commit: ninguno, preparado. Mensaje: `feat(ui): catálogo de relojes con filtros por URL y paginación (T-124)`.

#### Traspaso T-125 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-125 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: ficha `/relojes/[slug]` (SSR, `Cache-Control: public, max-age=30, stale-while-revalidate=60`), `ProductGallery`, `BuyBox`, `specRows` y `404.astro`. Firmas del paquete sin cambios. Producto inexistente o despublicado: `Astro.rewrite('/404')` con estado 404 real; `slug` vacío, `.` o `..` también a 404 sin llamar a la API (N-2). Error 5xx o red: estado 502, `Cache-Control: no-store`, `Notice` "No pudimos cargar este reloj" con "Reintentar" (enlace a la misma URL) y `h1` "Reloj no disponible".
4. Archivos: `frontend/src/pages/relojes/[slug].astro`, `frontend/src/pages/404.astro`, `frontend/src/components/catalog/{ProductGallery,BuyBox}.astro`, `frontend/src/components/catalog/spec-rows.ts`, esta STATUS.
5. Estático: `npm run check -> 0 errors, 0 warnings, 0 hints (93 files)`. NO EJECUTADO: build y pruebas (D-033). Humo en `astro dev :4328`: demo-lira-37 200 con caché y un `h1`; slug inexistente 404 con `404.astro`; `/relojes/.` 404.
6. Contrato: solo tipos de `ProductDetail`; sin cambios en `lib/api/**` ni en `relojes/index.astro`.
7. Decisiones: `404.astro` lleva `prerender = false`, porque Astro prohíbe el `rewrite` de una ruta bajo demanda a una prerenderizada (`ForbiddenRewrite`). El `h1` de la 404 es `sr-only` ("Error 404") porque `EmptyState` solo llega a h2. Galería: principal con `fetchpriority="high"`, sin lazy, 712 × 593 y `aspect-ratio`; miniaturas = `<a href=imagen>`; un `<script>` de menos de 30 líneas cambia `src`/`alt` y `aria-current`; sin `images` se usa `main_image`; con una sola imagen no hay miniaturas. `BuyBox` incluye la descripción (`white-space: pre-line`, sin `set:html`) y "IGV incluido" fijo (H-13); el slot `actions` solo se pinta si lo rellenan (T-060): hoy no hay botón de compra ni de deseos, sin llamadas a la API. Agotado: `Availability` dice "Agotado" y el precio se mantiene. `og:image` por el slot `head`; `meta description` a 155 caracteres. Migas: Inicio > Relojes > categoría (`/relojes?category=`) > nombre. Dos columnas desde 1280 px (460 px de info), apilado por debajo. Sin badges, valoraciones, selector de material, "El Calibre" ni "Artesanía" (P-2, H-04, H-05, H-07).
8. Seguridad: texto como texto; sin `set:html`; URL de imagen del contrato; sin `fetch` en componentes.
9. Figma: solo `55:379` (hero), una vez con `get_design_context`; el resto (`55:358`, migas, specs, relacionados) NO consultado (cuota); specs y relacionados siguen `VIEWS.md` §4.6. Diferencias deliberadas con el frame: sin valoración, sin selector de material, sin botones (slot), "IGV incluido" sin "Envío internacional asegurado". Pendiente la comparación visual de frontend-lead (RT-10).
10. Para QA: `astro dev` exige `SUPABASE_ANON_KEY` (esquema de `astro.config.mjs`; T-126 aún no existe): en la prueba manual la pasé por entorno de proceso, sin archivo. Con `curl`, `.` y `..` se normalizan antes de llegar a Astro (usar `--path-as-is`; `..` nunca llega a la ruta).
12. Commits: ninguno, preparado. Mensaje: `feat(ui): ficha de producto con galería, compra y página 404 (T-125)`.
13. Fix T-132 (aparte, commit propio): `BaseLayout.astro` declara `@layer reset, tokens, base, components, utilities;` en `<style is:inline>` como primer hijo del `<head>` (mismo orden que `global.css`); `overflow-wrap: anywhere` en `.collection` y `.description` de `BuyBox` y en el último elemento de `Breadcrumb` (los `dd` de `DefinitionList` ya lo tenían, sin cambios). `npm run check -> 0 errors, 0 warnings, 0 hints (102 files)`. Mensaje: `fix(ui): orden de capas CSS declarado en BaseLayout y ajuste de textos largos (T-132)`.

#### Traspaso T-121 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-121 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: portada `/` SSR (`prerender=false`, `Cache-Control: public, max-age=60`). Componentes `home/{HeroCta,ManifestoBlock,CollectionTile,CollectionLinks,StoreBanner,FeaturedProduct}` con las firmas del paquete (`CollectionTile` añade `cta?` y `FeaturedProduct` añade `badge?`/`cta?`, opcionales); textos demo en `data/home.ts` (P-9); `assets/home/hero.png`.
4. Datos: `listCategories` y `listProducts({sort:'newest',page_size:1})` con `serverTransport()` en `Promise.allSettled`; fallo o lista vacía: sin mosaicos ni enlaces, un solo botón "Ver todos los relojes" a `/relojes`; sin producto no hay "Novedad". Nunca 500, sin `Notice`.
5. Mosaicos = 3 primeras categorías, enlaces = 4 primeras, `/relojes?category=<slug>`; confía en el orden de la API (`Category` no trae `position`).
6. Figma: sesión `xRC4mg5JmdqlZ6mbv97kGO`; `get_design_context` de `1:115` y `1:779` (una vez). `1:658` (tablet) NO consultado: se apila como mobile a <800 (VIEWS §4.1); QA/lead lo cotejan con `get_screenshot`.
7. Desviaciones del frame: foto de mosaicos y de "Stocklist" no usadas (el frame trae cócteles y no hay imagen por categoría): bloque de color del token (RT-6/BRIEF §9). Foto del producto = `main_image` del contrato. Solo se descargó la foto del hero (`hero.png`, 1920x848, optimizada por `astro:assets` a webp). "Tiendas/Boutiques" omitido (P-1). El `h1` del frame (producto) pasa a `h2`; el `h1` es el del hero.
8. Imágenes: hero `loading=eager` + `fetchpriority=high`; resto `lazy` con `width`/`height`.
9. Dependencia T-123: ninguna (no usa `ProductCard`/`ProductGrid`).
10. Verificación manual (no es evidencia): dev en 4322 con backend real: 200, un `h1`, 3 mosaicos, "Novedad", sin desbordamiento a 360. Servidor detenido. Para correr dev hizo falta `SUPABASE_ANON_KEY` en el entorno (falta en `.env` del worktree).
11. Estático: `npm run check` → 0 errors, 0 warnings, 0 hints (82 archivos). NO EJECUTADO: pruebas, build y grep N-4 de `dist/client` (D-033): QA debe repetirlo; la portada solo importa `server.ts` en el frontmatter.
12b. Ajuste del Leader: `frontend/astro.config.mjs` (solo `env.schema`): `SUPABASE_ANON_KEY` pasa a `optional: true` hasta T-126. Verificado: `astro dev --port 4322` sin esa variable → `/` 200; servidor detenido.
12c. Corrección RT-1 (rechazo de QA): el velo de `FeaturedProduct.astro` usa `color-mix()` con `--color-forest-deep`, sin `rgb()` ni tokens nuevos; mismo color y opacidades (92 % y 35 %).
12d. RT-1 (2.ª corrección): `color-mix` tampoco vale fuera de `tokens.css`; se añaden `--overlay-forest-strong/soft` (autorizado por el Leader) y el velo de `FeaturedProduct` los usa.
12. Entrega: ninguno — preparado. Mensaje: `feat(ui): portada de la tienda con categorías y productos reales (T-121)`.

#### Traspaso T-123 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-123 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `Breadcrumb`, `Pagination`, `DefinitionList`, `ProductCard` (4 variantes), `ProductGrid`, `specLine` y `/dev/products` (404 fuera de DEV). Firmas del paquete sin cambios. N-1: `format.ts` importa `Money` de `lib/api/http.ts` y lo reexporta (`export type { Money }`) para no tocar `Price.astro` (protegido); mismo comportamiento.
4. Archivos: `frontend/src/components/ui/{Breadcrumb,Pagination,DefinitionList}.astro`, `frontend/src/components/catalog/{ProductCard,ProductGrid}.astro`, `.../catalog/spec-line.ts`, `frontend/src/pages/dev/products.astro`, `frontend/src/lib/format.ts`, esta STATUS.
5. Estático: `npm run check -> 0 errors, 0 warnings, 0 hints (75 files)`. NO EJECUTADO: build y pruebas (D-033).
6. Contrato: solo tipos de `ProductSummary`; sin cambios en `lib/api/**`.
7. Decisiones: enlace extendido (`a::after` sobre el `h*`), un solo `<a>`; "Ver detalles"/"Descubrir" son `span aria-hidden`. Slot `action` va sobre la imagen con `z-index` (lo rellena T-069). `priority` solo da `loading="eager"` + `fetchpriority="high"`; `ProductGrid` lo activa en las 3 primeras de `store`. Sin imagen (`main_image.url` vacía): bloque con `role="img"`. Paginación: página fuera de rango se acota; hueco de 1 página se rellena, mayor = elipsis `aria-hidden`; anterior/siguiente deshabilitados = `span aria-disabled`; a <800 px solo la flecha (el texto queda para lectores de pantalla). Rejilla por container query (600 px = 2, 960 px = 3); `compact` siempre 1 columna. `ProductCard` usa `<style is:global>` porque la raíz es `Card` (clase por prop).
8. Seguridad: texto como texto, sin `set:html`; sin `fetch`; importes solo vía `Price`.
9. Figma: NO consultado en esta ejecución (cuota, D-031); se usó lo documentado en `BRIEF.md` §7/§12.5 y `VIEWS.md` §4.5. Pendiente la comparación visual de frontend-lead (RT-10) con `51:395`, `55:497`, `40:706`, `40:753`, `51:336`, `51:554`.
10. Para QA: Container API sobre cada componente; la elipsis es `li[aria-hidden]`; `/dev/products` en http://localhost:4321/dev/products.
11b. Corrección tras rechazo de QA: texto de Anterior/Siguiente oculto solo a la vista (no `display: none`) bajo 800 px; `pagers[0]` con total 10; migas con `min-width` 44 px. `npm run check` sin errores.
12. Commits: ninguno, preparado. Mensaje: `feat(ui): tarjeta y rejilla de producto, migas, paginación y lista de definiciones (T-123)`.

#### Traspaso T-119 (implementación) — 2026-11-27 — frontend-dev
1. Tarea: T-119 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `SiteHeader` (full/compact), `SiteFooter`, `PageTitle`, `lib/site.ts`, cableado en `StoreLayout` y `AuthLayout` (cabecera compact) y `/dev/layout` (404 fuera de DEV). Firmas del paquete sin cambios.
4. Archivos: `frontend/src/components/layout/{SiteHeader,SiteFooter,PageTitle}.astro`, `frontend/src/lib/site.ts`, `frontend/src/layouts/{StoreLayout,AuthLayout}.astro`, `frontend/src/pages/dev/layout.astro`.
5. Estático: `npm run check -> 0 errors, 0 warnings, 0 hints (64 files)` (no cuenta como evidencia). NO EJECUTADO: build y pruebas (D-033).
6. Figma (una vez cada uno): `1:116` (cabecera) y `1:235` (pie). Resto de nodos no consultados. Aprendido: lockup = wordmark 128 + símbolo 120 + descriptor (Staatliches 30) + línea con enlaces; los enlaces amarillos de Figma NO cumplen AA sobre marfil (RT-4): se usan en tinta. Pie: wordmark 240 px sobre 1280 (aprox. 24cqi), enlaces y contacto en columnas, damero al pie.
7. Inferido: (a) el símbolo usa `/brand/symbol.svg` de T-116 (`<img alt="" 32x32`); mi copia de Figma `1:120` se borró y difería de la de `125:13047` (116 px, círculo y rayos frente a 120 px de trazados): usé la de T-116 por orden del Leader. (b) Menú móvil = `popover` (auto) con botón `popovertarget`, botón de cierre con `autofocus` (Esc y devolución del foco nativos) y un `<script>` de 3 líneas que lo cierra al elegir un enlace. Desde 800 px el popover es `display: contents` y el nav/búsqueda quedan en línea. (c) `compact` no lleva menú: nav inline con Nosotros y Contacto; hereda el color (sirve sobre verde en auth). (d) `aria-current` solo en Nosotros/Relojes y accesos; Contacto (ancla) nunca; `/cuenta` no se marca en `/cuenta/lista-de-deseos`. (e) Teléfono y correo con `tel:`/`mailto:`; Instagram en el pie con `external`. (f) `/dev/layout` también muestra una cabecera compact (segundo `nav` "Principal" solo en esa página de desarrollo).
8. Riesgos: popover y `::backdrop` sin comprobar en navegador (solo `check`); con 4 botones a 360 px el wordmark puede quedar justo: revisar en E2E 360. Sin símbolo en `compact` (el paquete lo excluye).
9-11. Sin dependencias, sin cambios de contrato ni de configuración.
12. Commit: ninguno, preparado. Mensaje propuesto: `feat(ui): cabecera, pie y título de página de la tienda (T-119)`.
13. Corrección tras QA: anillo de foco propio en `input` de búsqueda; `currentPath` por defecto `Astro.url.pathname`; `text-decoration-thickness` 1.5px -> `--stroke-dot`. Sin token equivalente (se dejan, RT-1 menor): `3px` del subrayado actual y `18rem` del ancho de búsqueda.

#### Traspaso T-120 (implementación) — 2026-11-26 — frontend-dev
1. Tarea: T-120 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `http.ts` (tipos 3.1, `ApiError`, `toQueryString`, helper `parseResponse`), `server.ts` (`serverTransport`) y `catalog.ts` (tipos y 4 funciones) con las firmas del paquete sin cambios.
4. Archivos: `frontend/src/lib/api/{http,server,catalog}.ts`.
5. Estático: `npm run check → 0 errors, 0 warnings, 0 hints (46 files)`. NO EJECUTADO: build y pruebas (D-033).
6. Contrato: `/openapi.json` real coincide con catalog §7: `ProductSummaryOut`/`ProductDetailOut` (con `original_price` y `discount_amount` obligatorios y anulables), `AvailabilityOut`, `ProductSort`, parámetros de `/catalog/products`, 404 y 422 con `ErrorOut`. Sin huecos de contrato.
7. Decisiones: `parseResponse` exportado de `http.ts` (adición a la firma; lo reutilizará `browser.ts` de T-126). `path` que no empiece por `/` o empiece por `//` lanza `ApiError` status 0 `invalid_request` sin llamar a `fetch`. `AbortSignal.timeout(8000)` combinado con la señal del llamador; sin reintentos. `getProduct` codifica el slug con `encodeURIComponent`.
8. Seguridad: `API_BASE_URL` solo vía `astro:env/server`; sin `PUBLIC_*`; no se registra nada; ninguna función acepta precios, totales ni ids de usuario.
9. Nota para QA: `server.ts` importa `astro:env/server`; en Vitest se resuelve con `getViteConfig` o se simula con `vi.mock`.
12. Commits: ninguno, preparado. Mensaje: `feat(ui): cliente de API del servidor y de catálogo (T-120)`.

#### Traspaso T-118 (implementación) — 2026-11-26 — frontend-dev
1. Tarea: T-118 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `Card`, `Badge`, `Chip`, `Price`, `Availability`, `Notice`, `EmptyState`, `Skeleton`, `availability.ts`, `lib/format.ts` y `/dev/ui-b` (404 fuera de DEV). Firmas del paquete sin cambios.
4. Archivos: `frontend/src/components/ui/{Card,Badge,Chip,Price,Availability,Notice,EmptyState,Skeleton}.astro`, `ui/availability.ts`, `frontend/src/lib/format.ts`, `frontend/src/pages/dev/ui-b.astro`.
5. Estático: `npm run check → 0 errors, 0 warnings, 0 hints (55 files)`. Comprobado a mano en Node 26: `formatMoney` 8450000/1062550/5/0 → "S/ 84,500", "S/ 10,625.50", "S/ 0.05", "S/ 0" y fechas del contrato (no cuenta como evidencia). NO EJECUTADO: build y pruebas (D-033).
6. Figma: no se consultó ningún nodo; BRIEF §7 ya documenta los valores (D-031). Notice, EmptyState y Skeleton salen de tokens.
7. Decisiones de implementación (para QA y frontend-lead):
   - `Money` se declara en `lib/format.ts` (mismo tipo que exportará `lib/api/http.ts`, T-120); al integrar T-120 se puede reexportar.
   - `formatDate(..., 'datetime')` concatena fecha + ", " + hora porque `Intl` emite "a las"; el 'date' usa `Intl` directo.
   - `availabilityLabel`: con `lead_time_days === 1` dice "1 día" (el paquete decía "N días"). Exporta también los tipos `Availability`/`AvailabilityStatus`.
   - `Price`: el original y "Ahorras" se muestran cada uno si su prop no es nula (no exige ambos); `<del>` lleva `<span class="sr-only">Precio original </span>`.
   - `Badge`: sin `tone`, `kind="product"` es amarillo; status y count, outline.
   - `Chip`: siempre `<span class="chip">` envolvente; el interior (`.main`) es `a`/`button`/`span`. `a` activo: `aria-current="true"`; `button` activo: `aria-pressed="true"`; `span`: `aria-disabled="true"` siempre. Removible: `<a class="remove" aria-label="Quitar filtro {label}">` con `Icon x`. El activo añade una marca ✓ por CSS.
   - `Notice`: `role="alert"` solo en `error`; icono por tono (info, check-circle, x-circle, alert-triangle); `actions` solo se pinta si hay slot.
   - `Skeleton`: `aria-hidden="true"`, `style` con `--sk-w`/`--sk-h`; `lines` aplica solo a `line` (última barra al 60 %).
   - `Availability`: con `showLabel={false}` el texto queda `sr-only`; el punto cambia de forma/relleno por estado.
8. Riesgos: contraste del texto `--color-forest-mid` en "Ahorras" sobre marfil (11,95) y badge `plum`/blanco (no medido en BRIEF §11) pendientes de axe en `/dev/ui-b`; el área táctil de `Chip` se amplía con `::after`.
9. Revisión manual: http://localhost:4321/dev/ui-b
10. Siguiente: qa-reviewer (Container API, axe, `npm run build`); T-119/T-123 consumen estos componentes.
11. Bloqueos: ninguno.
    Corrección tras QA modo A: `Chip` con `min-width`/`min-height` 44 px en `.main` y `.remove` (margen negativo mantiene la píldora compacta); `formatMoney` con `BigInt` y cadena decimal para `Intl` (sin `amount / 100`).
    Corrección 2 tras QA: `decimal` tipado como `${number}` en `formatMoney` (ts 2769); tokens `--size-dot` y `--stroke-dot` en `tokens.css` (autorizado) usados por `Availability`.
12. Commit: ninguno — preparado. Propuesto: `feat(ui): superficies, estado, avisos y formato de precios (T-118)`.

#### Traspaso T-117 (implementación) — 2026-11-26 — frontend-dev
1. Tarea: T-117 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: los 8 componentes `ui/` con las firmas del paquete sin cambios, `icons.ts` (28 iconos, un `string[]` de trazos por nombre, sin `set:html`) y `/dev/ui-a` (404 fuera de DEV).
4. Archivos: `frontend/src/components/ui/{Icon,Wordmark,Checkerboard,Button,IconButton,TextLink,Field,Checkbox}.astro`, `ui/icons.ts`, `frontend/src/pages/dev/ui-a.astro`.
5. Estático: `npm run check → 0 errors, 0 warnings, 0 hints (36 files)`; grep de `#hex` en `ui/` y `ui-a` → vacío. NO EJECUTADO: build y pruebas (D-033).
6. Figma (ajuste del Leader): `get_metadata` de `125:14171` y `download_assets` de sus 4 iconos (`search`, `heart`, `shopping-bag`, `message-circle`, uno a uno). El nodo trae solo esos 4 más `bell` (no está en `IconName`, no se añade). Sus trazos (20x20, stroke 1,8) se escalaron x1,2 a 24x24 y el trazo de `Icon` pasó a 2,16 para igualarlo; un `<path>` por icono. Los otros 24 `IconName` siguen dibujados a mano (Figma no los trae). Sin fills ni colores fijos. `modern-web-guidance` (CLI `npx`) no pudo ejecutarse (ruta con espacios).
   Correcciones tras QA (modo A): `class` recibida se suma en `IconButton` y `TextLink` (`Button` ya lo hacía); `IconButton` sin `label` y `Checkbox` sin `label` ni slot lanzan `Error`; el slot de `Checkbox` sustituye a `label`; spinner con `--dur-spin: 800ms` (único cambio en `tokens.css`) y sin giro con `prefers-reduced-motion`; hover de `Checkbox` (borde 3 px + mint-soft).
7. Inferido: hover primary = ink/amarillo, secondary = ink/marfil, dark = forest-mid, mint = mint-soft; activo = hover + 1 px abajo + subrayado. Deshabilitado = opacidad .55 + borde discontinuo + cursor. Pulsado de IconButton = forest relleno + icono relleno. `lg` = 56 px, `md` = 44 px. Texto de Button en Jaro `--text-body-editorial`. Foco de Field: borde ink + anillo estándar (el amarillo no llega a 3:1 sobre blanco).
8. Riesgos: (a) `Button`, `IconButton` y `TextLink` extienden `HTMLAttributes` (class, data-*); `Field` y `Checkbox` no admiten `class`. (b) `href` + `disabled`/`loading`: se quita el `href` y se pone `aria-disabled="true"` y `role="link"`. (c) `Button loading` (de `<button>`) usa `disabled` nativo contra el doble envío; añade `aria-busy`, spinner y `.sr-only` "Cargando". (d) `TextLink` sin flecha va en línea (< 44 px, exento por WCAG 2.5.8); con flecha mide 44. (e) Clases `.is-hover/.is-active/.is-focus` quedan en el CSS de producción, solo las usa `/dev/ui-a`. (f) `Wordmark` sin `href` es `<span>`. (g) `Checkbox`: la marca es un `Icon` visible con `:checked`; `label` y slot se concatenan.
9. Pruebas propuestas: las del paquete; además, `Icon` renderiza un `<path>` por trazo y `Field` con hint y error da `aria-describedby="id-hint id-error"`.
10. Seguridad: `external` añade `target="_blank"` y `rel="noopener noreferrer"`; sin `set:html`; sin `fetch`.
11. Siguiente: QA; después T-118 (importa `Icon`) y T-119.
12. Commit: ninguno, preparado. Mensaje propuesto: `feat(ui): componentes base de marca, acciones y campos (T-117)`.

#### Traspaso T-116 (implementación) — 2026-11-26 — frontend-dev
1. Tarea: T-116 · 2. Estado: IN_REVIEW (listo para QA).
3. Hecho: `tokens.css` (BRIEF §13, roles §2, escala `--text-*`/`--leading-*`/`--tracking-*`, `--page-margin*`, foco, movimiento); `global.css` (`@layer reset, tokens, base, components, utilities`, tokens importados con `layer(tokens)`); `BaseLayout`/`StoreLayout`/`AuthLayout` con las firmas del paquete; `fonts` y `env.schema` en `astro.config.mjs`; `env.d.ts`; `.env.example` (3 nombres sin valor); `public/brand/symbol.svg` (Figma `125:13047`, SVG de 1 067 B); `public/favicon.svg` (símbolo sobre forest); `/dev/tokens`.
4. Archivos: `frontend/astro.config.mjs`, `src/styles/{tokens,global}.css`, `src/layouts/{Base,Store,Auth}Layout.astro`, `src/env.d.ts`, `frontend/.env.example`, `public/brand/symbol.svg`, `public/favicon.svg`, `src/pages/dev/tokens.astro`.
5. Estático: `npm run check → 0 errors, 0 warnings, 0 hints (20 files)`; grep de `#hex` en `src` (`*.astro`, `*.css`) fuera de `tokens.css` → sin resultados. NO EJECUTADO: build y pruebas (D-028, D-033).
6. Figma: solo `download_assets` de `125:13047` (una vez). Nada más.
7. Inferido (no literal en el brief): (a) `<title>` se escribe tal cual `title`, sin sufijo; (b) `--page-margin` = editorial por defecto, `--page-margin-transactional` aparte; (c) interlineados como cociente (display .83, h1/h2 1.1, h3 1.3, editorial 1.4, ui 1.5, caption 1.15) y tracking en `em`; (d) `.on-dark` cambia `--focus-color` a amarillo; `AuthLayout` lo aplica y toda su superficie es `--bg-inverse`; (e) bajo 800 px `AuthLayout` oculta el slot `art` (decorativo; Figma no dibuja mobile de auth); (f) `StoreLayout` limita `main` a `--container-max` con `--page-margin`; `headerVariant` queda solo en `data-header-variant` hasta T-119; (g) Jaro sin eje `opsz`; (h) `AuthLayout` siempre `noindex`.
8. Riesgos para QA y el Leader: nadie ha ejecutado `astro build`. Comprobar que (i) Google resuelve las cuatro familias con `weights: ['600 700']` y `['400 700']` (si no, escalar: `woff2` locales), (ii) Staatliches trae `¿ ¡` (si no, anotar), (iii) Vite resuelve `@import './tokens.css' layer(tokens)`. `SUPABASE_ANON_KEY` es obligatoria en el esquema: un import de `astro:env/server` en una ruta prerenderizada la exigiría en el build (T-126 debe usarla solo en rutas SSR). Los pares de contraste de `/dev/tokens` son los de BRIEF §11 (texto fijo, no calculados).
9. Pruebas propuestas: las del paquete; además `--font-brand|heading|editorial|ui` en `tokens.css` y `<link rel=preload>` solo de Phudu y Geist.
10. Seguridad: sin secretos ni `PUBLIC_*`; `/dev/tokens` responde 404 si no es `import.meta.env.DEV`.
11. Siguiente: QA, luego T-117, T-118 y T-120.
12. Commit: ninguno, preparado. Mensaje propuesto: `feat(ui): tokens, fuentes, estilos globales y layouts base (T-116)`.

#### Traspaso T-116 (planificación de la pista de frontend) — 2026-11-26 — frontend-lead
Plan completo en este documento. Estado: IN_REVIEW. Sin pruebas ejecutadas (planificación; solo documentación). Archivos: `docs/modules/ui/STATUS.md` (nuevo) y una aclaración en `docs/design_ui/VIEWS.md` §11. Preguntas para el usuario, ajustes a paquetes existentes, filas de `tasks.md` y línea de rangos: ver el traspaso final entregado al Leader.

## 9. Discrepancias y riesgos

- `VIEWS.md` §2 dice portada, ingreso y registro "estáticos"; este plan los hace SSR: la portada por las categorías reales (G-4) y ingreso y registro porque su formulario es un `POST` de la propia página (cookie de sesión). Se anota una aclaración en `VIEWS.md` §11.
- `T-081` pide "T-074…T-079 integradas": solo T-074…T-076 están en `main`; la parte del cliente final (crear, listar, ver y cancelar) puede arrancar ya, la de administración espera a T-078 y T-079.

#### Notas del Leader tras QA de T-118 y T-120 (2026-11-27)
- **N-1 (T-123):** `Money` está declarado dos veces, en `lib/format.ts` (T-118) y en `lib/api/http.ts` (T-120). T-123 deja uno solo: `format.ts` importa el tipo de `lib/api/http.ts`. Es un cambio solo de tipos.
- **N-2 (T-125):** `getProduct('.')` o `getProduct('..')` se normalizan en la URL (`/products/.` → `/products/`, que da un 307 a la lista). La ficha `[slug].astro` responde 404 a un `slug` igual a `.` o `..` sin llamar a la API, o `getProduct` codifica el punto como `%2E`.
- **N-3 (T-124):** `listProducts` reenvía al servidor cualquier clave extra (`{ ...f }`). El catálogo construye la consulta con la lista cerrada de filtros a partir de `searchParams`.
- **N-4 (T-121):** cuando una página use `server.ts`, se repite el grep de `dist/client` (`API_BASE_URL`, `127.0.0.1:8000`, `api/v1`), que debe salir vacío.
- **N-5 (QA, todas las tareas):** los valores falsos de las pruebas no deben coincidir con el patrón del hook de secretos (`.githooks`). Se definen como constantes con otro nombre (`FAKE_BEARER`) o con menos de 8 caracteres.
- **N-6 (payments, D-043):** la pantalla de pago T-082b de esta pista es **T-098** del STATUS de payments: entrega y tarjeta en una sola pantalla (P-5), con el formulario de tarjeta solo en el cliente, del que viajan únicamente los 4 últimos dígitos (P-1).
- **N-7 (QA de T-124, riesgo):** una pasada de `npm test` dio 1 fallo de 1579 justo después de `npm run check` y no se reprodujo en 8 pasadas, ni con carga. No se capturó el nombre. Si vuelve a aparecer, QA lo identifica y lo clasifica (inestable o defecto) antes de seguir. Segunda aparición en QA de T-134: 1 E2E de 680 en 1 de 4 pasadas completas, sin identificar, con la máquina cargada. A la tercera, QA ejecuta con `--reporter=line` y guarda el nombre.
- **N-8 (D-045, identity T-113):** T-131 (fecha de nacimiento en el registro) amplía su alcance: el formulario de registro exige la fecha y bloquea a los menores (P-7) antes de llamar a Auth; `/auth/callback` (T-126) guarda `birth_date` con el `PATCH /identity/me` y la borra de `user_metadata`; Mi cuenta (T-129) permite al cliente antiguo fijarla una vez; el checkout (T-082) traduce los 409 `birth_date_required` y `underage`.
- **N-9 (T-126, informativos de QA, aceptados por el Leader):** (1) tras `/salir` o tras borrar un usuario, su JWT sigue siendo válido hasta caducar (~1 h), porque `getClaims()` y el backend lo verifican en local; es el compromiso de no consultar Auth en cada petición. (2) **Despliegue:** sin `security.allowedDomains` en Astro, `url.origin` es siempre `http://localhost:<puerto>`, así que detrás de Caddy con HTTPS todo POST de `/bff` y `/salir` daría 403 por `Origin`; va a T-018 y debe resolverse antes del despliegue.
- **N-7 (actualización, QA de T-129):** E2E intermitentes bajo carga con la suite completa, ajenos a la tarea: `t127-login.spec.ts:315` (anti-enumeración por tiempos) y `catalog-filterbar.spec.ts:103` (móvil, Enter en el plegable). Pendientes de estabilizar como T-018q de frontend.

## 10. Backoffice (T-142…T-149 y T-084) — plan de implementación

> Planificado el 2026-11-27 por frontend-lead (T-142). Dirección visual y decisiones D-B1…D-B7 **aprobadas** (D-046, D-049). Fuentes: `VIEWS.md` §12, `BRIEF.md` §14, el OpenAPI de `/api/v1/*/admin` (leído del backend en marcha el 2026-11-27), `orders/SPEC.md` §4 y §7, y §2–§3 de este STATUS. **No se consultó Figma**: cada paquete cita nodos ya documentados (una consulta por nodo en todo el plan). Los paquetes de este bloque se delegan completos (PROTOCOL §3); las pruebas las escribe y ejecuta solo qa-reviewer (D-033), en paralelo con el código y con las firmas de abajo.

### 10.1 Plan

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-142 | Tema `[data-context="backoffice"]`, `AdminLayout`, guardia de administrador y página «Sin permiso», `NavItem`, `UserMenu` e iconos | frontend-dev + qa-reviewer | T-116, T-117, T-126 | DONE (7652900) |
| T-143 | Base de UI: ajuste de `ui/` al contexto, `Button` danger/ghost/sm, `Notice` con acción, `StatusPill`, `DataTable`, `Timeline`, `ConfirmDialog`, `KpiCard`, `form-busy` | frontend-dev + qa-reviewer | T-117, T-118; se integra después de T-142 | DONE (a1aaa6f) |
| T-144 | Clientes de API de administración (`lib/api/admin-*.ts`) y utilidades puras (`lib/admin/*`) | frontend-dev + qa-reviewer | T-118 (`formatMoney`), T-120 | DONE (56cdf71) |
| T-145 | Panel `/admin` (KPI y alertas derivados de los listados) | frontend-dev + qa-reviewer | T-142, T-143, T-144 | DONE (7ba2ee5) |
| T-084 | Listado de pedidos `/admin/pedidos` (**reutiliza el ID**; el detalle pasa a T-146) | frontend-dev + qa-reviewer | T-142, T-143, T-144 | DONE (63e5182) |
| T-146 | Detalle de pedido, transiciones y diálogo «Cancelar y reembolsar» | frontend-dev + qa-reviewer | T-142, T-143, T-144 | DONE (101d720) |
| T-147 | Formulario de producto (crear y editar), publicación, `Select`, `Textarea`, `RadioGroup`, `SpecsEditor` | frontend-dev + qa-reviewer | T-142, T-143, T-144 | DONE (824c83b) |
| T-148 | Imágenes del producto: subida, `alt`, reordenar (D-B7), borrar, errores 413/415/409/503 | frontend-dev + qa-reviewer | T-147 | DONE (b375e50) |
| T-149 | Listado de productos `/admin/productos` (sin frame: patrón de pedidos) | frontend-dev + qa-reviewer | T-143, T-144; **D-AB2** | DONE (c400a1c) |

IDs T-142…T-149 reservados a esta pista (el Leader los confirma). **Sin paquete, a propósito:** inventario y promociones (contrato listo, sin diseño: H-B7), reportes (H-B1), clientes y auditoría (H-B3) y el endpoint de resumen (T-141, backend). Sus entradas del menú salen «Pronto».

### 10.2 Orden y paralelismo (rutas disjuntas)

```
Ola 1   T-142 ∥ T-143 ∥ T-144           (disjuntos; T-143 se revisa visualmente cuando T-142 esté integrado)
Ola 2   T-145 ∥ T-084 ∥ T-146 ∥ T-147   (disjuntos: cada uno es dueño de su página y sus componentes de `admin/`)
Ola 3   T-148 (tras T-147) ∥ T-149 (si D-AB2 = A)
```
- **Archivos compartidos y dueño:** `tokens.css`, `icons.ts`, `format.ts`, `guard.ts` y `BaseLayout.astro` → solo T-142. `ui/Button`, `ui/Notice` y el resto de `ui/` existente → solo T-143. `lib/api/server.ts` y `lib/server/session.ts` → solo T-148 (cambio aditivo, ver su paquete). `ui/Select`, `ui/Textarea`, `ui/RadioGroup` → T-147; `ui/FileDropzone` → T-148. `lib/admin/nav.ts` → T-142 lo crea; cada pantalla (T-145, T-084, T-147, T-149) cambia **una sola línea** (`enabled: true` de su entrada). Es el único solape: el Leader lo resuelve al integrar en serie.
- Un paquete = un día de un desarrollador como máximo; si se excede, `BLOCKED` y se divide.
- **QA y desarrollador reciben el mismo paquete** (firmas cerradas): QA escribe `frontend/tests/**` y `frontend/e2e/**`; el desarrollador, solo `frontend/src/**`. El ayudante E2E `frontend/e2e/helpers/admin.ts` (crear un usuario administrador, ver D-AB3) lo escribe QA en T-142 y lo reutilizan los demás.

### 10.3 Decisiones de arquitectura (las cierra frontend-lead; la recomendación de AB-1 va al usuario)

- **AB-1 Acceso a las rutas de administración: SSR con `serverTransport` (recomendado), sin proxy de administración.** Las páginas `/admin/**` se renderizan en el servidor con `apiFor(locals)`; el token no sale del servidor y no se añade superficie nueva. `/bff` conserva su lista cerrada (`orders/admin` sigue en 404, T-126). Las mutaciones son **formularios `POST` de la propia página** (PRG, funcionan sin JavaScript, como `/cuenta`). Las islas son solo mejoras progresivas (diálogo, arrastrar y soltar, indicador de envío): ninguna llama a la API. *Por qué no un proxy `/bff-admin`:* convertiría cualquier XSS en un cliente autenticado de administrador, duplicaría la lista permitida y la verificación de rol, y no aporta nada mientras no haya tablas «en vivo». *Coste aceptado:* una recarga por acción y la subida de imágenes en dos saltos (navegador → Astro → API, ≤ 5 MiB). *Alternativa B:* proxy con lista cerrada y rol comprobado en el servidor de Astro; solo si se pide edición en línea.
- **AB-2 Guardia y rol.** Dos capas, ninguna decide permisos: (1) `/admin` entra en `PROTECTED_PREFIXES` (sin sesión → 302 a ingreso, `no-store`); (2) cada página llama a `requireAdmin(Astro)` (`lib/server/admin.ts`), que lee `GET /identity/me` y, si `role !== 'admin'`, responde 403 con la página «Sin permiso». **Es solo comodidad:** la autorización real es de cada endpoint (`require_admin`), y **un 403 de cualquier llamada** (rol retirado a media sesión) se trata igual con `adminErrorResponse`. Una llamada de más por página (`/me`) es el precio de no confiar en claims del JWT.
- **AB-3 Mutaciones (PRG).** Todo `POST` de página: `Origin` igual a `url.origin` (403), `request.formData()` dentro de `try` (415), validación mínima de formato (la regla de negocio es del backend), llamada con `apiFor(locals)`, éxito → **303** con `Cache-Control: private, no-store` (Response manual), error → la misma página con el estado HTTP real (422, 409, 413…), `no-store` y lo escrito conservado. La página nunca envía `user_id`, `role` ni importes calculados en el cliente.
- **AB-4 Tema (D-B2 A).** `data-context="backoffice"` en `<html>` desde `AdminLayout` (prop aditiva `context` de `BaseLayout`), no en un contenedor: así el fondo, el `color-scheme` y el desbordamiento son oscuros. El bloque reasigna **roles** (§10.5). Los componentes `ui/` no cambian de código por el tema; solo se audita que usen roles y no colores directos (T-143).
- **AB-5 Estados.** RT-3 se mantiene: en SSR «cargando» lo cubre el streaming de Astro, así que el esqueleto de `bo/03c` **no se pinta en las cargas de página** (excepción informada; `Skeleton` queda para islas). Sí se implementan vacío, error con «Reintentar», `guardando` (botón `loading` por `form-busy`) y `pending` de `KpiCard`. Descartado: *server islands* con `fallback` (añaden cifrado de props y rutas `/_server-islands/`, riesgo con la sesión).
- **AB-6 Responsive.** Figma solo dibuja 1440 px. Se implementa ≥ 1024 px como el frame y, por debajo, la barra lateral pasa a un menú con `popover` (sin dependencias) y las tablas a un contenedor con `overflow-x` enfocable (H-B8). frontend-lead lo revisa; no se inventa más diseño.
- **AB-7 D-B6 B (importes) y D-B5 A (fechas).** Importes con `formatMoney` (P-3, «S/ 84,500»): los frames con `.00` fijo se ajustan al implementar. Fechas con `formatDateTimeNumeric` (T-142): `27/11/2026 15:04`, 24 h, `America/Lima`; las de calendario (`estimated_delivery_on`) con `formatDateOnly`.

### 10.4 Reglas transversales del backoffice (RT-B; se suman a RT-1…RT-12)

- **RT-B1 Origen:** todo `POST` de página compara `Origin` con `url.origin`; ausente o distinto → 403 (T-126, T-127).
- **RT-B2 Cuerpo:** `formData()` en `try`; cuerpo no formulario → **415**, nunca 500 (T-127, T-128, T-129).
- **RT-B3 PRG:** éxito → **303** con `Cache-Control: private, no-store` hecho a mano (el middleware lo garantiza en rutas protegidas, pero el 303 lo fija igualmente). Errores y 200 también `no-store`.
- **RT-B4 Hook de secretos:** `.githooks/pre-commit` rechaza literales de 8 o más caracteres asignados a nombres que contienen `key`, `secret`, `password` o `token`. Todo texto de interfaz con esos nombres vive en constantes `MSG_*` de `lib/admin/messages.ts` (nombres sin esas palabras); los valores falsos de las pruebas, con otro nombre o de menos de 8 caracteres (N-5).
- **RT-B5 RT-1:** sin `#hex`, `rgb()`, `color-mix`, `px` de tipografía ni `font-family` fuera de `tokens.css`; cada `<style>` en `@layer components`. Un token que falte se pide a T-142, no se inventa.
- **RT-B6 Capas:** los componentes (`components/**`) e islas **no importan de `lib/server/**`**; reciben todo por props. Los textos compartidos salen de `lib/admin/*` (neutro, sin `astro:env`). `grep -rn "lib/server" src/components src/islands` debe salir vacío.
- **RT-B7 Privacidad:** nombre, teléfono y dirección del pedido solo se pintan a un administrador verificado; nunca en `console`, logs ni URL; las páginas `/admin/**` llevan `noindex` y `no-store`.
- **RT-B8 Errores del backend:** 401 → cierra la sesión local y 302 a ingreso (con `next`); 403 → «Sin permiso» (403); 404 → `/404`; 409 y 422 → estado de la propia vista; 5xx o red → 503 con `Notice` y «Reintentar». Siempre por `adminErrorResponse` y `lib/admin/errors.ts`.
- **RT-B9 Texto del servidor:** `note`, `alt`, `recipient_name`, `reference` y nombres de producto se pintan como texto (sin `set:html`). Los mensajes de `ApiError` (en inglés o técnicos) no se muestran: se traducen por `code` y por `type` de 422.
- **RT-B10 Accesibilidad:** un `h1`; `nav aria-label="Administración"`; `main#contenido`; enlace de salto; foco amarillo de 2 px; objetivos ≥ 40 px (botones) y 44 px (controles); estado nunca solo con color; `prefers-reduced-motion`; `aria-busy` al enviar; errores por campo con `aria-describedby` y un resumen con `role="alert"` y foco.
- **RT-B11 Entrega:** `git add <rutas exactas>`, sin commit; solo `npm run check`; mensaje propuesto `<tipo>(<ámbito>): <resumen> (T-NNN)`.

### 10.5 Contratos transversales del backoffice (los cierra frontend-lead)

**3.5 Tokens (T-142 los declara en `tokens.css`; los demás solo los usan).** El BRIEF §14 llama `--bg-surface-dark` al `#002C18`, pero `tokens.css` ya usa ese nombre para forest-deep (`#001A0B`). Se resuelve con nombres nuevos; `--bg-surface-dark` **no cambia** (sidebar, barra superior, cabecera de tabla y caja de campo).

| Token nuevo | Valor | Uso |
|---|---|---|
| `--color-forest-card` | `#002c18` | tarjetas, tablas y diálogos |
| `--text-secondary-on-dark` | `#ebd394` | ayuda y metadatos (10,40 sobre tarjeta) |
| `--bg-surface-raised` | `var(--color-forest-mid)` | nav activo, pill «enviado», esqueletos, miniaturas |
| `--stroke-control-on-dark` | `rgb(179 239 178 / 0.5)` | borde de campos y botones secundarios (≥ 4,00) |
| `--stroke-soft-on-dark` | `rgb(179 239 178 / 0.2)` | divisores de fila |
| `--size-sidebar` · `--size-topbar` | `260px` · `72px` | retícula |
| `--size-control-sm` · `--size-control` | `40px` · `44px` | botón y campo |
| `--size-th` · `--size-row` · `--size-row-lg` | `44px` · `56px` · `80px` | tabla |
| `--size-pill` · `--content-max-bo` | `24px` · `1180px` | pill y ancho de contenido |
| `--radius-dialog` | `12px` | diálogo (el `lg` de Figma es 12; el `--radius-lg` del proyecto es 16) |

Bloque de contexto (reasigna roles; fuera de él, la tienda queda idéntica):
```css
[data-context="backoffice"] {
  color-scheme: dark;
  --bg-page: var(--color-forest);          --bg-surface: var(--color-forest-card);
  --text-primary: var(--color-ivory);      --text-secondary: var(--text-secondary-on-dark);
  --stroke-default: var(--stroke-on-dark); --stroke-soft: var(--stroke-soft-on-dark);
  --stroke-control: var(--stroke-control-on-dark);  --stroke-strong: var(--color-mint);
  --focus-color: var(--color-yellow);
  --color-red-strong: var(--color-red);    /* texto de error sobre oscuro: el rojo claro (4,67 sobre tarjeta) */
}
```

**3.6 Servidor de administración (`lib/server/admin.ts`, T-142).**
```ts
import type { Profile } from '../api/identity';
import type { Transport } from '../api/http';
export type AdminCtx = { api: Transport; profile: Profile };            // profile.role === 'admin'
export type AdminGate = { ok: true; ctx: AdminCtx } | { ok: false; response: Response };
type AstroLike = Pick<import('astro').AstroGlobal, 'locals' | 'url' | 'request' | 'cookies' | 'rewrite'>;
/** GET /identity/me. 401 → endSession + 302 loginUrl · role ≠ admin → rewrite('/admin/sin-permiso') (403) · 5xx o red → rewrite('/admin/no-disponible') (503). */
export function requireAdmin(astro: AstroLike): Promise<AdminGate>;
/** ApiError 401 → 302 login · 403 → sin permiso · 404 → rewrite('/404'); lo demás (incluido lo que no es ApiError) → null: lo trata la página. */
export function adminErrorResponse(astro: AstroLike, e: unknown): Promise<Response | null>;
export function checkAdminOrigin(request: Request, url: URL): boolean;   // Origin === url.origin; ausente → false
export function seeOther(location: string): Response;                    // 303 + Cache-Control: private, no-store
export function isUuid(s: string): boolean;                              // 8-4-4-4-12 hexadecimal, sin recortar
```
Uso: `const gate = await requireAdmin(Astro); if (!gate.ok) return gate.response; const { api, profile } = gate.ctx;`.

**3.7 API de administración (T-144; tipos 1:1 con el OpenAPI; dinero = `Money` de `http.ts`; todas reciben `t: Transport` primero).**
```ts
// lib/api/admin-orders.ts
export type OrderStatus = 'pendiente_pago'|'pagado'|'en_preparacion'|'enviado'|'listo_para_recojo'|'entregado'|'cancelado'|'expirado';
export type TransitionTarget = 'en_preparacion'|'enviado'|'listo_para_recojo'|'entregado'|'cancelado';
export type AdminOrderSummary = { id: string; number: string; status: OrderStatus; total: Money; item_count: number; created_at: string;
  expires_at: string|null; estimated_delivery_on: string|null; user_id: string; recipient_name: string; district: string|null };
export type AdminOrderQuery = { status?: OrderStatus; q?: string; created_from?: string; created_to?: string; page?: number; page_size?: number }; // fechas 'YYYY-MM-DD'; page_size ≤ 50
export type AdminOrderLine = { product_id: string; sku: string; name: string; image: { url: string; alt: string }|null; quantity: number; list_price: Money;
  unit_price: Money; discount_amount: Money; line_total: Money; fulfillment: 'stock'|'made_to_order'; lead_time_days: number|null };
export type AdminDelivery = { delivery_method: 'shipping'|'pickup'; recipient_name: string; phone: string; department: string|null; province: string|null; district: string|null;
  address_line: string|null; reference: string|null; pickup_store: { name: string; address: string; hours: string }|null; carrier: string|null; tracking_code: string|null; shipped_at: string|null };
export type AdminHistoryEntry = { from_status: OrderStatus|null; status: OrderStatus; at: string; actor: 'customer'|'admin'|'system'; actor_id: string|null; note: string|null };
export type AdminOrderDetail = Omit<AdminOrderSummary, 'recipient_name'|'district'> & { paid_at: string|null; expires_in_seconds: number|null; subtotal: Money; shipping: Money; lines: AdminOrderLine[];
  delivery: AdminDelivery; refund: { amount: Money; at: string }|null; history: AdminHistoryEntry[]; can_cancel: boolean; can_transition_to: OrderStatus[] };
export function listAdminOrders(t: Transport, q?: AdminOrderQuery): Promise<Page<AdminOrderSummary>>;   // GET /orders/admin
export function getAdminOrder(t: Transport, orderId: string): Promise<AdminOrderDetail>;               // GET /orders/admin/{id}
export function transitionOrder(t: Transport, orderId: string,
  body: { to: TransitionTarget; note?: string; carrier?: string; tracking_code?: string }): Promise<AdminOrderDetail>;   // POST …/transitions
// lib/api/admin-inventory.ts
export type StockStatus = 'in_stock'|'low_stock'|'out_of_stock'|'on_request';
export type StockItem = { product_id: string; sku: string; name: string; product_status: 'draft'|'published'; on_hand: number; reserved: number; available: number; status: StockStatus };
export function listStock(t: Transport, q?: { q?: string; status?: StockStatus; page?: number; page_size?: number }): Promise<Page<StockItem>>;   // GET /inventory/admin/stock; page_size ≤ 48
// lib/api/admin-catalog.ts
export type ProductStatus = 'draft'|'published';   export type OrderPolicy = 'stock'|'made_to_order'|'backorder';
export type ProductImage = { id: string; url: string; alt: string };
export type AdminProduct = { id: string; slug: string; sku: string; name: string; category: { slug: string; name: string }; price: Money;
  movement: { code: string; label: string }|null; case_material: { code: string; label: string }|null; case_diameter_mm: number|null; water_resistance_m: number|null;
  main_image: ProductImage|null; description: string; specs: { label: string; value: string }[]; images: ProductImage[]; status: ProductStatus; order_policy: OrderPolicy;
  lead_time_days: number|null; category_id: string; movement_code: string|null; case_material_code: string|null; published_at: string|null; created_at: string; updated_at: string };
export type ProductInput = { sku: string; slug?: string|null; name: string; description: string; category_id: string; price: Money; order_policy: OrderPolicy;
  lead_time_days?: number|null; movement_code?: string|null; case_material_code?: string|null; case_diameter_mm?: string|null; water_resistance_m?: number|null;
  specs: { label: string; value: string }[] };
export type ProductPatch = Partial<ProductInput>;                         // solo lo cambiado; null borra los opcionales
export type AdminCategory = { id: string; slug: string; name: string; description: string|null; position: number; is_active: boolean };
export type AdminAttributeValue = { code: string; label: string; position: number; is_active: boolean };
export function listAdminProducts(t: Transport, q?: { q?: string; status?: ProductStatus; page?: number; page_size?: number }): Promise<Page<AdminProduct>>;  // page_size ≤ 48
export function getAdminProduct(t: Transport, id: string): Promise<AdminProduct>;
export function createProduct(t: Transport, input: ProductInput): Promise<AdminProduct>;                           // 201
export function updateProduct(t: Transport, id: string, patch: ProductPatch): Promise<AdminProduct>;
export function publishProduct(t: Transport, id: string): Promise<AdminProduct>;                                   // 409 publish_requirements_unmet con details.missing
export function unpublishProduct(t: Transport, id: string): Promise<AdminProduct>;
export function listAdminCategories(t: Transport): Promise<AdminCategory[]>;
export function getAdminAttributes(t: Transport): Promise<{ movements: AdminAttributeValue[]; case_materials: AdminAttributeValue[] }>;
export function uploadProductImage(t: Transport, productId: string, file: File, alt: string): Promise<ProductImage>;  // multipart: `file` y `alt` (1–150)
export function updateImageAlt(t: Transport, productId: string, imageId: string, alt: string): Promise<ProductImage>;
export function reorderImages(t: Transport, productId: string, imageIds: string[]): Promise<ProductImage[]>;       // PUT …/images/order; el cuerpo es el arreglo de UUID
export function deleteImage(t: Transport, productId: string, imageId: string): Promise<void>;                      // 204; 409 last_image
```

**3.8 Utilidades puras (T-144, `lib/admin/*`; sin `astro:env`, importables desde componentes).**
```ts
// status.ts
export const ORDER_STATUSES: readonly OrderStatus[];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string>;   // «Pendiente de pago», «Pagado», «En preparación», «Enviado», «Listo para recojo», «Entregado», «Cancelado», «Expirado»
export function orderPill(s: OrderStatus): { label: string; tone: PillTone };    // VIEWS §12.4: pending·paid·active·transit·transit·done·cancelled·neutral
export function productPill(s: ProductStatus): { label: string; tone: PillTone }; // draft «Borrador» neutral · published «Publicado» paid
export function transitionLabel(to: TransitionTarget, from: OrderStatus): string; // «Preparar pedido» · «Marcar como enviado» · «Marcar listo para recojo» · «Marcar como entregado» · cancelar: «Cancelar y reembolsar» si from ∈ {pagado, en_preparacion}, si no «Cancelar pedido»
export function cancelCopy(from: OrderStatus): { title: string; body: string; confirm: string }; // pagado/en_preparacion: reembolso simulado del total, no repone stock; pendiente_pago: libera reservas, sin reembolso
export function transitionTargets(canTransitionTo: readonly OrderStatus[]): TransitionTarget[]; // intersección con los 5 destinos; avance primero, cancelar al final; nunca deduce estados
// money.ts   (aritmética entera, sin coma flotante; H-B6)
export function parseSoles(text: string): { ok: true; cents: number } | { ok: false };   // '1250' · '1250.5' · '1250.50'; sin miles ni coma decimal; ≤ 9 enteros; 0 no válido
export function solesInput(cents: number): string;                                        // 125000 → '1250'; 125050 → '1250.50'
// order-query.ts
export function parseOrderQuery(sp: URLSearchParams): { query: AdminOrderQuery; invalid: string[] }; // lista cerrada; status por lista blanca; fechas /^\d{4}-\d{2}-\d{2}$/; q recortado ≤ 100; page 1…1000; page_size fijo 20
export function orderQueryString(q: AdminOrderQuery): string;                                        // orden alfabético, sin `page=1`
// errors.ts
export function fieldErrors(e: ApiError, fields: readonly string[]): Record<string, string>;        // 422: último elemento de `loc` → campo; texto en español por `type`, genérico si no hay
// messages.ts: constantes MSG_* (RT-B4)
```
`formatDateTimeNumeric(iso: string): string` → `"27/11/2026 15:04"` (T-142, en `lib/format.ts`). `PillTone = 'pending'|'paid'|'active'|'transit'|'done'|'cancelled'|'neutral'` se exporta desde `lib/admin/status.ts` (T-144); `components/ui/status-pill.ts` (T-143) declara la misma unión (ver su paquete).

### 10.6 Huecos del backoffice (complementan `VIEWS.md` §12.5)

| ID | Hueco | Efecto | Tratamiento |
|---|---|---|---|
| H-B4 (confirmado en el OpenAPI) | El detalle y el listado de pedidos no traen correo ni nombre de la cuenta, solo `user_id`; el correo vive en `auth.users` | La tarjeta «Entrega» muestra la cuenta como `user_id` abreviado (8 primeros) | **No bloquea.** Propuesta a backend-lead (D-AB4): `customer: {email, full_name} \| null` en el detalle, cambio compatible vía un puerto de identity |
| H-B5 (cerrado) | Semántica de `q` en pedidos | `q` busca por **número** (`VAL-000123` o `123`) o por **destinatario** (contiene, sin distinguir mayúsculas); las fechas son días de Lima | Placeholder «Número o destinatario»; verificado en `orders/adapters/persistence.py` |
| H-B6 (cerrado) | Importe de entrada | Se escribe en soles (`1250.50`) y viaja en céntimos | `parseSoles` y `solesInput` en T-144; el backend valida |
| H-B8 | Tableta y móvil del backoffice no están dibujados | Comportamiento mínimo (AB-6) | frontend-lead revisa; diseño propio solo si el usuario lo pide |
| H-B9 | `AdminOrderSummaryOut` no trae `delivery_method` | «Recojo en tienda» se infiere de `district = null` (VIEWS §12.2) | Aceptado; si falla, ampliar el listado (compatible) |
| H-B10 | `GET /catalog/admin/products` existe y no tiene frame | Sin pantalla de entrada al formulario | T-149 y D-AB2 |
| H-B11 | `GET /orders/admin` no documenta el orden | «Pedidos por preparar» puede no salir del más antiguo | Se pinta el orden recibido; si el negocio lo pide, parámetro `sort` (compatible, backend) |
| H-B12 | Sin módulo de inventario en pantalla | La nota tras cancelar un pedido pagado (R15, no repone stock) es texto sin enlace | Se enlaza cuando exista inventario (H-B7). **Diseñado (D-064, VIEWS §12.9) y asignado a T-215** (§12): el diálogo añade «Registrar la devolución en Inventario» a `/admin/inventario` |

### 10.7 Paquetes de tarea (PROTOCOL §3)

Todos: RT-1…RT-12 y RT-B1…RT-B11 aplican; skills `frontend-module-implementation`, `modern-web-guidance` y `frontend-design`; revisión de frontend-lead con la lista de `DESIGN.md` §9 y captura de Playwright frente al frame (1440). Estado inicial y escalado, en cada uno.

### T-142 — Tema, `AdminLayout`, guardia de administrador y «Sin permiso»
- Objetivo: `/admin/**` exige sesión y rol de administrador (comodidad; el backend decide), se pinta con el tema oscuro del backoffice y tiene su marco (barra lateral con 8 módulos, barra superior, migas, cabecera de página).
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta frontend-lead) · Módulo: ui (backoffice) · Requisitos: RF13.02, RF13.01, RNF07 · D-046, D-049 (D-B1, D-B2)
- Leer: `VIEWS.md` §12.1–12.3, §12.7; `BRIEF.md` §14; este STATUS §3.2 y §10.3–10.5; `frontend/src/{middleware.ts,lib/server/{guard,session}.ts,layouts/BaseLayout.astro,styles/tokens.css,components/ui/{Icon,Wordmark,Checkerboard,Breadcrumb}.astro}`; traspasos de T-126, T-127 y T-129 (§8).
- Contratos aplicables: `GET /api/v1/identity/me` (`role`, `full_name`); §10.5 (3.5 y 3.6).
- Dependencias: T-116, T-117, T-126.
- Puede modificar: `frontend/src/styles/tokens.css` (solo los tokens de 3.5 y el bloque de contexto), `frontend/src/layouts/{AdminLayout,BaseLayout}.astro` (en `BaseLayout`, solo la prop aditiva `context`), `frontend/src/components/admin/{NavItem,UserMenu}.astro`, `frontend/src/components/ui/icons.ts` (solo añadir), `frontend/src/lib/admin/nav.ts`, `frontend/src/lib/server/admin.ts`, `frontend/src/lib/server/guard.ts` (solo `PROTECTED_PREFIXES`), `frontend/src/lib/format.ts` (solo añadir `formatDateTimeNumeric`), `frontend/src/pages/admin/{sin-permiso,no-disponible}.astro`, `frontend/src/pages/dev/admin-layout.astro` (solo desarrollo, 404 en producción).
- Protegido: `middleware.ts`, `lib/server/{session,supabase}.ts`, `lib/api/**`, `components/ui/**` (de T-143; `icons.ts` es la excepción y es de este paquete), `backend/**`, `supabase/**`, `deploy/**`.
- Resultado esperado:
  - 3.5 y 3.6 implementados; `BaseLayout` con `context?: 'store'|'backoffice'` que pone `data-context` en `<html>`.
  - `AdminLayout` con la retícula de VIEWS §12.1 (`bo/01-layout`): barra lateral fija de 260 con `Wordmark`, 8 `NavItem` y damero de 20 px al pie; barra superior de 72 con `Breadcrumb`, enlace «Ver tienda» (`/`) y `UserMenu`; cabecera de página (`h1`, slot `actions`); contenido de 1116 útiles.
  - `lib/admin/nav.ts` con las 8 entradas en este orden: Panel, Pedidos, Productos, Inventario, Promociones, Reportes, Clientes, Auditoría. **Solo Panel `enabled: true`**; el resto `false` hasta que su pantalla exista (D-B1: se pintan sin `href`, con `aria-disabled="true"` y el texto visible «Pronto»).
  - 17 iconos nuevos en `icons.ts` (los de `bo/componentes` que faltan: `dashboard`, `orders`, `watch`, `inventory`, `tag`, `chart`, `users`, `shield`, `external`, `chevron`, `alert`, `upload`, `trash`, `back`, `chevdown`, `image`, `drag`), con trazados propios en el estilo de los existentes (sin dependencias).
  - `/admin/sin-permiso` (estado 403, `h1` «No tienes permiso», enlace a la tienda y a «Cerrar sesión») y `/admin/no-disponible` (503, `Notice` de error con «Reintentar»), ambas con `AdminLayout` mínimo sin datos de administración.
- Criterios de aceptación:
  - [ ] `isProtectedPath` protege `/admin`, `/admin/x`, `/ADMIN/x`, `/%61dmin/x`, `/admin//x`; **no** `/administracion` ni `/admins`. Sin sesión → 302 `/ingresar?next=…` con `Cache-Control: private, no-store`.
  - [ ] `requireAdmin`: perfil `customer` → 403 «Sin permiso»; perfil `admin` → `{ ok: true }`; `/me` con 401 → cierra la sesión local y 302 al ingreso; `/me` con 5xx o sin red → 503 `no-disponible`; ningún caso devuelve datos de administración.
  - [ ] `adminErrorResponse`: 401, 403 y 404 como en 3.6; 409, 422 y 5xx → `null`; un error que no es `ApiError` → `null`.
  - [ ] `AdminLayout`: `<html lang="es" data-context="backoffice">`, `noindex`, enlace de salto, `nav aria-label="Administración"` con 8 entradas (activa con `aria-current="page"`; deshabilitadas sin `href`), `main#contenido`, un solo `h1`, migas, `UserMenu` con «Ver tienda» y `<form method="post" action="/salir">`.
  - [ ] Los pares de contraste de VIEWS §12.7 se cumplen con los tokens declarados; las páginas de la tienda no cambian (los valores de `:root` y de los roles no se alteran fuera del contexto).
  - [ ] ≤ 1024 px: la barra lateral se sustituye por un menú con `popover` navegable por teclado; sin JavaScript el menú sigue siendo un `<nav>` utilizable.
  - [ ] RT-1: sin valores sueltos; el HTML y los JS entregados al cliente no contienen `Authorization`, `API_BASE_URL` ni la respuesta de `/identity/me` más allá de `full_name`.
- Firmas públicas:
  - `AdminLayout` Props `{ title: string; section: AdminSection; crumbs?: { label: string; href?: string }[]; userName: string | null; description?: string }`; slots `default` y `actions`.
  - `NavItem` Props `{ label: string; href?: string; icon: IconName; current?: boolean; disabled?: boolean; hint?: string }` (`hint` = «Pronto»).
  - `UserMenu` Props `{ name: string | null }`.
  - `lib/admin/nav.ts`: `export type AdminSection = 'panel'|'pedidos'|'productos'|'inventario'|'promociones'|'reportes'|'clientes'|'auditoria'; export type NavEntry = { section: AdminSection; label: string; href: string; icon: IconName; enabled: boolean }; export const ADMIN_NAV: readonly NavEntry[];` (href: `/admin`, `/admin/pedidos`, `/admin/productos`, `/admin/inventario`, `/admin/promociones`, `/admin/reportes`, `/admin/clientes`, `/admin/auditoria`).
  - `lib/server/admin.ts` y tokens: 3.5 y 3.6. `lib/format.ts`: `formatDateTimeNumeric(iso: string): string`.
  - Rutas `GET /admin/sin-permiso` (403) y `GET /admin/no-disponible` (503).
- Pruebas obligatorias (qa-reviewer): unitarias de `isProtectedPath` (tabla de rutas), `requireAdmin` y `adminErrorResponse` (Astro y `fetch` simulados; cada rama), `checkAdminOrigin`, `isUuid`, `seeOther` (303 y `no-store`), `formatDateTimeNumeric` (`2026-11-27T20:04:00Z` → `27/11/2026 15:04`; medianoche de Lima; `00:05` sin «a. m.»; 24 h); `tokens.test.ts` ampliado (cada token de 3.5, el bloque de contexto, contraste de los pares de §12.7 calculado, los valores de la tienda intactos); Container API de `AdminLayout`, `NavItem` y `UserMenu`; E2E con un **usuario administrador y otro cliente creados por la suite** (D-AB3): sin sesión → ingreso; cliente → 403 sin ningún dato; administrador → marco, navegación, «Salir»; `/bff/orders/admin/x` sigue en 404; axe; capturas a 1440 y 1024; `npm run check`; `npm run build`; `grep` de `dist/client` sin `API_BASE_URL` ni `api/v1` (N-4).
- Diseño (frontend): `194:35` (`bo/01-layout`) y `193:189` (set `NavItem`), `193:21` (iconos `icon/*`), una consulta por nodo. VIEWS §12.1 (layout), §12.3, BRIEF §14. Revisión: captura de `/dev/admin-layout` frente al frame.
- Revisión manual (el usuario): con un administrador (ver D-AB3) abrir `/dev/admin-layout` y, tras T-145, `/admin`: marco oscuro, navegación con «Pronto», migas, «Ver tienda» y «Cerrar sesión»; con un cliente, `/admin` muestra «Sin permiso».
- Seguridad: ocultar la navegación no es autorización; `no-store` y `noindex`; el correo y el rol no salen del servidor; `/admin/sin-permiso` no revela si existe la ruta consultada.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): marco del backoffice, tema oscuro y guardia de administrador (T-142)`.
- IDs reservados: ninguno.
- Escalar si: `Astro.rewrite` no conserva el estado 403 o repite el middleware de forma que cree un bucle; o `data-context` en `<html>` rompe el orden de capas de `BaseLayout`.

### T-143 — Base de UI del backoffice
- Objetivo: existen los componentes reutilizables que piden varias pantallas (tabla, pill de estado, línea de tiempo, diálogo, tarjeta KPI, aviso con acción, botones peligro y fantasma) y los de la tienda ya se ven bien dentro del contexto.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RNF07 · D-049 (D-B2, D-B4)
- Leer: `VIEWS.md` §12.3–12.4 y §12.7; `BRIEF.md` §7 y §14; `components/ui/**` (T-117, T-118, T-123); §10.5 (3.5).
- Contratos aplicables: ninguno de API.
- Dependencias: T-117, T-118. Se integra después de T-142 (usa sus tokens; si falta uno, `BLOCKED` y se pide a T-142).
- Puede modificar: `frontend/src/components/ui/{Button,Notice}.astro` (solo variantes y slot aditivos), `components/ui/{StatusPill,DataTable,Timeline,ConfirmDialog}.astro`, `components/ui/status-pill.ts`, `components/admin/KpiCard.astro`, `frontend/src/islands/{confirm-dialog,form-busy}.ts`, `frontend/src/pages/dev/admin-ui.astro`, y el `<style>` de los demás `ui/` existentes **solo** para cambiar un color directo por su rol (auditoría).
- Protegido: `tokens.css`, `icons.ts`, `format.ts`, `layouts/**`, `lib/**`, `pages/**` salvo la de muestrario.
- Resultado esperado:
  - **Auditoría de roles:** listar (en el traspaso) los `ui/` que usan `--color-*` en vez de roles; sustituir donde el aspecto de la tienda no cambie. Los que no se puedan, se anotan.
  - `Button`: variantes `danger` (contorno rojo) y `ghost`; tamaño `sm` (40 px). `Notice`: slot nombrado `actions` y las variantes de «Alert» de Figma (`warning`, `danger` = `error`, `info`).
  - `StatusPill` (punto + texto, 24 px; tonos de VIEWS §12.4), `DataTable` (cabecera de 44 en `--bg-surface-dark`, filas de 56 u 80, divisor `--stroke-soft`, números alineados a la derecha con `font-variant-numeric: tabular-nums`, región desplazable y enfocable), `Timeline`, `ConfirmDialog` sobre `<dialog>` (cierra con `Esc`, foco atrapado por el navegador, `aria-labelledby`; abrir con **Invoker Commands** `commandfor`/`command="show-modal"`; la isla `confirm-dialog` es el respaldo y abre en `showModal()` el que venga con `open`), `KpiCard` (data, pending con borde discontinuo y «Sin contrato», error).
  - `form-busy`: al enviar un formulario con `data-busy-on-submit`, `aria-busy="true"` y el botón de envío `loading` y deshabilitado (después del envío, para que su valor viaje); idempotente.
  - `pages/dev/admin-ui.astro` con todos los estados bajo `data-context="backoffice"`.
- Criterios de aceptación:
  - [ ] En la tienda, `Button`, `Notice` y el resto de `ui/` se ven **igual** (mismos estilos calculados con y sin el contexto, por rol).
  - [ ] `StatusPill` nunca comunica solo con color; los 7 tonos cumplen los contrastes de §12.7.
  - [ ] `DataTable`: `<table>` con `<caption>` (visible solo para lectores), `scope="col"`, sin tabla de diseño; con muchas columnas se desplaza dentro de su región.
  - [ ] `ConfirmDialog` sin JavaScript abre con `command` y cierra con el botón de cancelar (`formmethod="dialog"`); con `open` se pinta ya visible; `Esc` lo cierra; el botón de confirmar es el único que envía.
  - [ ] `KpiCard pending`: texto «Sin contrato» y `aria-label` completo; `state="error"` ofrece el texto «No disponible».
  - [ ] Sin valores sueltos (RT-1); `components/**` no importa de `lib/server`.
- Firmas públicas:
  - `components/ui/status-pill.ts`: `export type PillTone = 'pending'|'paid'|'active'|'transit'|'done'|'cancelled'|'neutral'` (**la misma unión** que declara `lib/admin/status.ts` de T-144; se duplica a propósito para que los dos paquetes pasen `npm run check` por separado, y una prueba de QA exige que coincidan). `StatusPill` Props `{ label: string; tone: PillTone }`.
  - `DataTable` Props `{ columns: readonly DataTableColumn[]; caption: string; density?: 'md'|'lg' }` con `export interface DataTableColumn { key: string; header: string; align?: 'start'|'end'|'center'; width?: string; hideHeader?: boolean }`; slot `default` = las `<tr>` del `<tbody>`.
  - `Timeline` Props `{ label: string; items: readonly { title: string; at: string; note?: string | null; actor?: string; current?: boolean }[] }` (`at` llega ya formateada).
  - `ConfirmDialog` Props `{ id: string; title: string; description?: string; confirmLabel: string; cancelLabel?: string; tone?: 'danger'|'primary'; open?: boolean; action?: string }`; slot `default` = los campos del formulario (incluidos los `hidden`); el formulario es `method="post"`.
  - `KpiCard` Props `{ label: string; value?: string; state?: 'data'|'pending'|'error'; hint?: string; href?: string }`.
  - `Button` Props adicionales `variant: … | 'danger' | 'ghost'`, `size: … | 'sm'`; `Notice` slot `actions`.
  - `islands/confirm-dialog.ts`: `export function initConfirmDialog(root?: ParentNode): void`; `islands/form-busy.ts`: `export function initFormBusy(root?: ParentNode): void`.
- Pruebas obligatorias (qa-reviewer): Container API de cada componente (atributos, roles, variantes, `caption`, `scope`, sin `set:html`); `happy-dom` de las dos islas (idempotentes, `showModal` solo con `open`, el botón conserva su valor al enviar); igualdad de las dos uniones `PillTone` (la de `status-pill.ts` y la de `lib/admin/status.ts`); prueba de estilos: auditoría de roles (los `ui/` no usan `--color-*` directos salvo lista anotada) y RT-1; E2E del muestrario: `Esc`, foco dentro del diálogo, `command` sin JavaScript, axe en el muestrario, capturas a 1440; `npm run check`; `npm run build`.
- Diseño (frontend): `193:21` (`bo/componentes`; sets `Button` `193:146`, `StatusPill` `193:171`, `KpiCard` `193:198`, `Alert` `193:229`) **una sola consulta**. Tabla, línea de tiempo y diálogo salen de BRIEF §14 y VIEWS §12 (cabecera 44, filas 56 y 80, diálogo con borde de control y fondo al 75 %): sus frames (`197:200`, `199:542`, `200:639`) los consultan T-084 y T-146.
- Revisión manual (el usuario): `/dev/admin-ui` con la sesión de administrador (muestrario de estados).
- Seguridad: el diálogo no envía datos al cancelar; ningún componente imprime datos con `set:html`.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): componentes base del backoffice (T-143)`.
- IDs reservados: ninguno.
- Escalar si: un rol necesario no existe en `tokens.css` (se pide a T-142), o la auditoría cambia el aspecto de la tienda.

### T-144 — Clientes de API de administración y utilidades
- Objetivo: una sola capa tipada de acceso a los endpoints de administración y las funciones puras que usan varias pantallas, sin interfaz.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF13.03, RF06.01–RF06.03, RF12.02 · D-015, D-037
- Leer: §10.5 (3.6–3.8); `lib/api/{http,server,identity,catalog}.ts`; `lib/format.ts`; `orders/SPEC.md` §7; `catalog/SPEC.md` §7; el OpenAPI (`http://127.0.0.1:8000/openapi.json`) para cotejar cada tipo.
- Contratos aplicables: `/api/v1/orders/admin*`, `/api/v1/catalog/admin/*`, `/api/v1/inventory/admin/stock` (solo lectura). No se inventa ningún campo: lo que difiera del OpenAPI se anota y se escala.
- Dependencias: T-118, T-120.
- Puede modificar: `frontend/src/lib/api/{admin-orders,admin-catalog,admin-inventory}.ts`, `frontend/src/lib/admin/{status,money,order-query,errors,messages}.ts`.
- Protegido: `lib/api/{http,server,browser,catalog,identity}.ts` (solo se importan), `lib/format.ts`, `lib/server/**`, `components/**`, `pages/**`.
- Resultado esperado: las firmas de 3.7 y 3.8, con cuerpos y consultas exactos: `listAdminOrders` envía solo las claves de `AdminOrderQuery` (lista cerrada, como N-3); `transitionOrder` envía únicamente `to`, `note`, `carrier` y `tracking_code`; `updateProduct` envía lo recibido sin añadir claves; `reorderImages` envía el arreglo de UUID como cuerpo; `uploadProductImage` arma un `FormData` con `file` y `alt` (la rama de `FormData` del transporte es de T-148: aquí solo se arma el cuerpo y se documenta). Mensajes en `messages.ts` con constantes `MSG_*` (RT-B4): permiso, no disponible, estado cambiado, nota obligatoria, campo obligatorio, `sku_taken`, `slug_taken`, `slug_locked`, `last_image`, `file_too_large`, `unsupported_media_type`, `storage_unavailable` y un mapa `MSG_PUBLISH_MISSING` (`description` «Descripción», `category` «Categoría», `price` «Precio», `image` «Al menos una imagen», `lead_time_days` «Plazo de entrega»).
- Criterios de aceptación:
  - [ ] Cada función usa el método, la ruta y la consulta del OpenAPI; el `id` va codificado en la ruta; ninguna usa `fetch` directo.
  - [ ] `parseSoles` acepta `1250`, `1250.5`, `1250.50` y rechaza `''`, `0`, `-1`, `1,250`, `1250,50`, `1e3`, `12.505`, `١٢٣` y más de 9 enteros; `solesInput(parseSoles(x).cents)` es el entero o el decimal canónico; sin `parseFloat` ni `Number` sobre decimales.
  - [ ] `parseOrderQuery` descarta claves ajenas, `status` fuera de la lista, fechas mal formadas, `q` con más de 100 caracteres (recortado) y `page` fuera de 1…1000; `orderQueryString` es estable y omite `page=1`.
  - [ ] `transitionTargets(['pagado','en_preparacion','cancelado'])` → `['en_preparacion','cancelado']`; `['enviado','entregado']` → `['entregado']`; nunca devuelve `pagado`, `pendiente_pago` ni `expirado`.
  - [ ] `fieldErrors` traduce por `loc` y `type`; sin `details` devuelve `{}`; nunca expone `msg` en inglés.
  - [ ] `orderPill` y `productPill` cubren los 8 + 2 estados con el mapa de VIEWS §12.4.
- Firmas públicas: las de 3.7 y 3.8 (QA escribe contra ellas).
- Pruebas obligatorias (qa-reviewer): unitarias con `fetch` simulado de cada función (método, ruta, consulta, cuerpo, `Authorization` solo si hay token, 401/403/404/409/422/413/415/503 → `ApiError` con `status`, `code` y `details`); `parseSoles` y `solesInput` con tabla de bordes; `parseOrderQuery`; `transitionTargets`; `fieldErrors`; `orderPill`/`productPill`; prueba de fuente: `lib/admin/**` y `lib/api/admin-*.ts` no importan de `astro:env` ni de `lib/server`; `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible.
- Seguridad: nada de importes calculados (RN-09): `parseSoles` solo convierte lo escrito; la identidad sale del token, nunca de un parámetro; ningún `user_id` en cuerpos.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): clientes de API de administración y utilidades (T-144)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI discrepa de 3.7 (se corrige 3.7 con `api-contract-review` antes de seguir) o `case_diameter_mm` no acepta una cadena decimal.

### T-145 — Panel `/admin`
- Objetivo: el administrador ve de un vistazo qué pedidos esperan preparación, cuántos están pendientes de pago y qué stock está bajo o agotado, con datos derivados de los listados (D-B3 A).
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui (backoffice) · Requisitos: RF13.01, RF13.03, RF06.06 · D-049 (D-B3)
- Leer: `VIEWS.md` §12.2 (fila Panel) y §12.5 (H-B1, H-B2); §10.3–10.5; T-142, T-143, T-144.
- Contratos aplicables: `GET /orders/admin?status&page_size` y `GET /inventory/admin/stock?status&page_size`.
- Dependencias: T-142, T-143, T-144.
- Puede modificar: `frontend/src/pages/admin/index.astro`, `frontend/src/components/admin/{DashboardKpis,DashboardAlerts,DashboardOrders,DashboardStock}.astro`, `frontend/src/lib/admin/dashboard.ts`, y una línea de `lib/admin/nav.ts` (`panel`).
- Protegido: todo lo de T-142…T-144 (solo se importa).
- Resultado esperado: `loadDashboard` hace **4 llamadas en paralelo** (`Promise.allSettled`): pedidos `pagado` con `page_size=5` (da el KPI «Por preparar» y las 5 filas), pedidos `pendiente_pago` con `page_size=1`, stock `low_stock` con `page_size=4` (KPI «Stock bajo» y mini tabla) y stock `out_of_stock` con `page_size=1`. Un fallo parcial degrada solo ese bloque; un 401 o 403 se relanza y lo trata `adminErrorResponse`. KPI «Ventas del período» en `pending` (H-B1); la alerta «vencen pronto» se omite (H-B2). Alertas: «N productos agotados» y «N con stock bajo» solo si N > 0. Tabla «Pedidos por preparar» (número con enlace a `/admin/pedidos/{id}`, destinatario, total con `formatMoney`, fecha con `formatDateTimeNumeric`) y «Ver todos» a `/admin/pedidos?status=pagado`. Vacíos: «Nada por preparar» y «Sin productos con stock bajo».
- Criterios de aceptación:
  - [ ] Con la API sana, los cuatro KPI muestran el `total` del listado correspondiente y la tabla las 5 filas recibidas, en el orden recibido.
  - [ ] Si una de las 4 llamadas falla (5xx o red), solo su bloque muestra el error con «Reintentar» (recarga de la página); la página responde 200.
  - [ ] Si alguna llamada responde 403, la página responde 403 «Sin permiso»; con 401, redirige al ingreso.
  - [ ] «Ventas del período» aparece `pending` con «Sin contrato» y no llama a la API.
  - [ ] No se calcula ningún importe ni total en el cliente; las cifras son `total` o `formatMoney`.
  - [ ] `loadDashboard` está aislada en `lib/admin/dashboard.ts` para que T-141 solo cambie su interior.
- Firmas públicas: `export type Count = { ok: true; total: number } | { ok: false }`; `export type DashboardData = { toPrepare: Count; pendingPayment: Count; lowStock: Count; outOfStock: Count; ordersToPrepare: AdminOrderSummary[] | null; lowStockItems: StockItem[] | null }`; `export function loadDashboard(t: Transport): Promise<DashboardData>`. Componentes: `DashboardKpis` `{ data: DashboardData }`, `DashboardAlerts` `{ data: DashboardData }`, `DashboardOrders` `{ items: AdminOrderSummary[] | null }`, `DashboardStock` `{ items: StockItem[] | null }`. Ruta `GET /admin`.
- Pruebas obligatorias (qa-reviewer): unitarias de `loadDashboard` (4 llamadas y sus consultas exactas; fallo parcial; 401/403 relanzados); Container API de los cuatro componentes (datos, vacío, error, `pending`); E2E con administrador y datos sembrados por la suite (un pedido pagado y un producto con stock bajo, creados por la API): cifras, enlaces, 403 de un cliente; axe; capturas a 1440; `npm run check`; `npm run build`.
- Diseño (frontend): `194:206` (`bo/02-panel`), una consulta; VIEWS §12.2; los importes sin `.00` fijo (D-B6 B).
- Revisión manual (el usuario): `/admin` con un pedido pagado y un producto con stock bajo; comparar con el frame.
- Seguridad: solo lectura; `no-store`; sin PII en consola.
- Estado inicial: READY al integrar T-142…T-144 · Entrega: RT-B11; `feat(ui): panel de administración con KPI y alertas (T-145)`.
- IDs reservados: ninguno.
- Escalar si: las 4 llamadas hacen lento el panel (> 1 s con datos de demostración): se adelanta T-141.

### T-084 — Listado de pedidos `/admin/pedidos` (reutiliza el ID; ver `orders/STATUS.md`)
- Objetivo: el administrador busca y filtra pedidos y abre uno, con paginación y los estados vacío, error y filtros activos en la URL.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend, backoffice) · Requisitos: RF13.03, RF12.02 · CA-ORDERS-16 · D-049 (D-B5, D-B6)
- Leer: `VIEWS.md` §12.2 (fila listado), §12.5 (H-B5); `orders/SPEC.md` §7 (`GET /admin`); §10.3–10.5; T-142, T-143, T-144.
- Contratos aplicables: `GET /api/v1/orders/admin?status&q&created_from&created_to&page&page_size` (`page_size` ≤ 50; fechas entre 2000 y 2100; `q` por número o destinatario).
- Dependencias: T-142, T-143, T-144.
- Puede modificar: `frontend/src/pages/admin/pedidos/index.astro`, `frontend/src/components/admin/{OrderFilters,OrdersTable}.astro`, y una línea de `lib/admin/nav.ts` (`pedidos`).
- Protegido: lo demás; en particular `pages/admin/pedidos/[order_id].astro` (T-146).
- Resultado esperado: formulario de filtros **GET** (funciona sin JavaScript): `Field type="search"` «Número o destinatario», dos `Field type="date"` («Desde», «Hasta») y `Chip` de enlace por estado («Todos» y los 8 estados) con el estado activo en amarillo; «Aplicar» y «Limpiar filtros». Tabla con `DataTable`: número (enlace a `/admin/pedidos/{id}?volver=<orderQueryString saneada, codificada>`; la fila lleva `id="o-{id}"` para recuperar el foco al volver), destinatario, distrito o «Recojo en tienda» (H-B9), unidades, `StatusPill`, total (`formatMoney`), creado (`formatDateTimeNumeric`) y, solo en `pendiente_pago`, «Vence …» (`expires_at`). `Pagination` con `hrefFor` que conserva la consulta. Estados: vacío con filtros («No hay pedidos con estos filtros» y «Limpiar filtros»), vacío sin filtros («Aún no hay pedidos»), error 503 con «Reintentar» (`bo/03d`), 422 de `q` con mensaje junto al campo. La página fija `page_size` en 20.
- Criterios de aceptación:
  - [ ] La consulta se construye solo con `parseOrderQuery` (lista cerrada); `?status=otro`, `?page=0`, `?created_from=x` se ignoran sin error, y se pintan los filtros válidos.
  - [ ] Filtrar por estado, texto y fechas devuelve las filas del backend; la paginación conserva los filtros; cambiar un filtro vuelve a `page=1`.
  - [ ] Vacío, error y 422 de `q` se distinguen y no pintan una tabla vacía; el 403 y el 401 usan `adminErrorResponse`.
  - [ ] Cada fila: `StatusPill` con texto, importes de `formatMoney`, fechas `dd/mm/aaaa hh:mm` en Lima.
  - [ ] Teclado: se puede filtrar y recorrer la tabla y la paginación; el enlace del número es el único foco de la fila.
  - [ ] Sin JavaScript todo funciona.
- Firmas públicas: `OrderFilters` Props `{ values: { status?: OrderStatus; q?: string; created_from?: string; created_to?: string }; errors?: { q?: string; created_from?: string; created_to?: string }; action: string; hrefForStatus: (s: OrderStatus | null) => string }`; `OrdersTable` Props `{ items: AdminOrderSummary[]; backQuery: string }` (`backQuery` = `orderQueryString` de la consulta actual). Ruta `GET /admin/pedidos?status&q&created_from&created_to&page`.
- Pruebas obligatorias (qa-reviewer): Container API de `OrderFilters` y `OrdersTable` (cada estado de pill, «Recojo en tienda», «Vence», `hrefFor`, valores conservados, errores por campo); página con `fetch` simulado (consulta exacta enviada, vacío, error, 422, 403, 401); E2E con administrador y pedidos sembrados por la suite (estados distintos): filtros, paginación, `q` por número y por destinatario, vacío, enlace al detalle; accesibilidad con axe; capturas de `197:200`, `197:554` y `197:1058` a 1440; `npm run check`; `npm run build`.
- Diseño (frontend): `197:200`, `197:554`, `197:1058` (`bo/03`, `03b`, `03d`), una consulta cada uno; `197:778` (`03c`, cargando) **no se implementa en SSR** (AB-5). Importes sin `.00` fijo (D-B6 B).
- Revisión manual (el usuario): `/admin/pedidos` con varios pedidos; probar cada filtro, el vacío (`?q=zzzz`) y el enlace al detalle.
- Seguridad: solo lectura; `q` se envía como parámetro (nunca en HTML sin escapar); `recipient_name` como texto; `no-store`.
- Estado inicial: READY al integrar T-142…T-144 · Entrega: RT-B11; `feat(ui): listado de pedidos del backoffice (T-084)`.
- IDs reservados: ninguno.
- Escalar si: el backend no filtra como describe H-B5, o la tabla de 8 columnas no cabe en 1116 px sin romper la retícula.

### T-146 — Detalle de pedido, transiciones y «Cancelar y reembolsar»
- Objetivo: el administrador abre un pedido, lo lleva por sus estados válidos o lo cancela con motivo, y ve el reembolso y el historial.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend, backoffice) · Requisitos: RF13.03, RF12.02, RF04.04 · CA-ORDERS-17, 18, 19 · D-049 (D-B4)
- Leer: `VIEWS.md` §12.2 (fila detalle) y §12.4 (transiciones); `orders/SPEC.md` §4 (R10, R15, R19, R20), §5 y §7 (`transitions`); §10.3–10.5; T-084 (solo la forma del enlace de vuelta).
- Contratos aplicables: `GET /orders/admin/{id}` y `POST /orders/admin/{id}/transitions {to, note?, carrier?, tracking_code?}` (`note` 1–500; `carrier` y `tracking_code` 1–60, solo con `to = enviado`; 404, 409 `invalid_transition` con `details {from, to, allowed}`, 422).
- Dependencias: T-142, T-143, T-144.
- Puede modificar: `frontend/src/pages/admin/pedidos/[order_id].astro`, `frontend/src/components/admin/{OrderActions,OrderLines,OrderDelivery,OrderSummaryCard}.astro`.
- Protegido: `pages/admin/pedidos/index.astro` y sus componentes (T-084), `lib/admin/**` y `lib/api/**` (solo se importan).
- Resultado esperado: página con `Breadcrumb` (Pedidos › VAL-…) y enlace «Volver a pedidos» a `/admin/pedidos?{consulta}#o-{id}`, donde la consulta sale de **`parseOrderQuery(new URLSearchParams(volver))` + `orderQueryString`** (nunca se copia el valor crudo de `?volver=`); `h1` con el número y `StatusPill`; líneas con `DataTable` de filas de 80 (miniatura o marcador si `image` es nulo, nombre, SKU, cantidad, precio unitario con `Price`/`formatMoney`, `line_total`), totales (`subtotal`, `shipping`, `total`), `Timeline` del historial (`actor` → «Cliente», «Administrador», «Sistema»; `note` como texto; el estado actual en amarillo), tarjeta «Entrega» (`DefinitionList`: método, destinatario, teléfono, dirección o tienda de recojo, transportista y seguimiento si existen, **cuenta = `user_id` abreviado**, H-B4), bloque «Reembolso» si `refund` (monto y fecha) y `OrderActions`. **Solo se pintan los destinos de `transitionTargets(can_transition_to)`** (D-B4 A). Cada avance es un formulario `POST` con `to` oculto; «Marcar como enviado» pide `carrier` y `tracking_code` opcionales; **cancelar** abre `ConfirmDialog` con `note` obligatoria (1–500) y el texto de `cancelCopy` según el estado; tras cancelar un pedido pagado, una nota fija («El stock no se repone automáticamente: si la pieza vuelve a la tienda, registra una devolución en Inventario», R15). Un pedido terminal no muestra acciones. El `POST` de la página (campo `_action=transition`) valida que `to` sea uno de los 5 destinos (si no, 422 sin llamar) y manda **solo** `to`, `note`, `carrier` y `tracking_code`.
- Criterios de aceptación:
  - [ ] Los botones salen exactamente de `can_transition_to` del servidor: un pedido `pagado` ofrece «Preparar pedido» y «Cancelar y reembolsar»; `en_preparacion` con envío, «Marcar como enviado» y cancelar; con recojo, «Marcar listo para recojo»; `enviado` y `listo_para_recojo`, solo «Marcar como entregado»; `entregado`, `cancelado` y `expirado`, ninguno.
  - [ ] Éxito → 303 a la misma página con el estado nuevo y un aviso («Pedido actualizado», `role="status"`); la vista usa el cuerpo recibido, nunca calcula estados.
  - [ ] Cancelar sin motivo → 422 con el error junto al campo y el diálogo abierto; con motivo, un `pagado` queda `cancelado` con el bloque de reembolso (`formatMoney`) y la nota R15; un `pendiente_pago`, sin reembolso y con el texto de «libera las reservas».
  - [ ] 409 `invalid_transition` → vuelve a leer el detalle, muestra el estado actual y un `Notice` de aviso («El estado del pedido cambió: se muestra el estado actual»); nunca reintenta solo.
  - [ ] 404 → `/404`; `order_id` que no es UUID → `/404` **sin** llamar a la API; 403 y 401 por `adminErrorResponse`; 5xx o red → 503 con «Reintentar».
  - [ ] Enviar dos veces seguidas no duplica la acción en el cliente (`form-busy`); el backend resuelve la carrera con el 409.
  - [ ] Sin imagen de línea no se rompe la fila; `note` con `<script>` se muestra como texto.
- Firmas públicas: `OrderActions` Props `{ orderId: string; status: OrderStatus; canTransitionTo: readonly OrderStatus[]; deliveryMethod: 'shipping'|'pickup'; values?: { note?: string; carrier?: string; tracking_code?: string }; errors?: { form?: string; note?: string; carrier?: string; tracking_code?: string }; cancelOpen?: boolean }`; `OrderLines` Props `{ lines: readonly AdminOrderLine[] }`; `OrderDelivery` Props `{ delivery: AdminDelivery; userId: string }`; `OrderSummaryCard` Props `{ subtotal: Money; shipping: Money; total: Money; refund: { amount: Money; at: string } | null; paidAt: string | null }`. Ruta `GET|POST /admin/pedidos/[order_id]` (`_action=transition`, campos `to`, `note`, `carrier`, `tracking_code`).
- Pruebas obligatorias (qa-reviewer): Container API (acciones por estado y modalidad, diálogo abierto con error, terminal sin acciones, imagen nula, `note` hostil); página con `fetch` simulado (cuerpo exacto del `POST`, `Origin` ajeno → 403, cuerpo no formulario → 415, 303 con `no-store`, 409 con relectura, 422, 404, UUID inválido sin llamada); E2E con administrador y pedidos sembrados (pagado, en preparación con envío y con recojo): recorrer `pagado → en_preparacion → enviado → entregado`, el de recojo, cancelar uno pagado (reembolso visible) y uno pendiente; un cliente no entra; axe; capturas de `199:542` y `200:639` a 1440; `npm run check`; `npm run build`.
- Diseño (frontend): `199:542` (`bo/04-pedido-detalle`) y `200:639` (`bo/04b-cancelar-dialogo`), una consulta cada uno. VIEWS §12.2 y §12.4.
- Revisión manual (el usuario): con un pedido pagado, prepararlo, enviarlo con transportista, entregarlo; con otro pagado, cancelarlo con motivo y ver el reembolso; probar un pedido de recojo.
- Seguridad: el cliente no decide qué transiciones existen ni calcula importes; PII solo a administrador; `to` validado contra los 5 destinos; sin `console`; `no-store`.
- Estado inicial: READY al integrar T-142…T-144 · Entrega: RT-B11; `feat(ui): detalle de pedido con transiciones y cancelación (T-146)`.
- IDs reservados: ninguno.
- Escalar si: `can_transition_to` incluye un destino que la interfaz no sabe pintar (se ignora y se registra), o el diálogo no cabe en 1116 px.

### T-147 — Formulario de producto (crear y editar) y publicación
- Objetivo: el administrador crea un producto, lo edita (solo lo cambiado) y lo publica o despublica, con los errores 409 y 422 junto a su campo.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: catalog (frontend, backoffice) · Requisitos: RF06.01, RF06.02, RF06.07, RF02.03 · D-049, D-015, D-037
- Leer: `VIEWS.md` §12.2 (fila producto) y §12.5 (H-B6); `catalog/SPEC.md` §4 y §7 (administración); §10.3–10.5; T-142…T-144.
- Contratos aplicables: `POST /catalog/admin/products`, `GET|PATCH …/products/{id}`, `POST …/publish` y `…/unpublish`, `GET …/categories`, `GET …/attributes`. Errores: 409 `sku_taken`, `slug_taken`, `slug_locked`, `publish_requirements_unmet` (`details.missing`), 422 por campo.
- Dependencias: T-142, T-143, T-144.
- Puede modificar: `frontend/src/pages/admin/productos/{nuevo,[product_id]}.astro`, `frontend/src/components/admin/{ProductForm,SpecsEditor,PublishPanel}.astro`, `frontend/src/components/ui/{Select,Textarea,RadioGroup}.astro`, `frontend/src/islands/{specs-editor,unsaved-changes}.ts`, `frontend/src/lib/admin/product-form.ts`, y una línea de `lib/admin/nav.ts` (`productos`).
- Protegido: `pages/admin/productos/index.astro` (T-149), la sección de imágenes (T-148: el formulario deja un hueco `<slot name="images" />`), lo demás.
- Resultado esperado: dos rutas con el mismo `ProductForm` y la tarjeta lateral `PublishPanel` (VIEWS `bo/05`): bloques Datos (SKU, slug opcional, nombre, descripción), Precio y venta (`Field` «Precio (S/)» en soles con `parseSoles`, política `RadioGroup` stock / bajo pedido / sobre pedido, plazo en días), Atributos (`Select` de categoría, movimiento y material de caja de las listas del backend; diámetro con un decimal; resistencia al agua en metros), Especificaciones (`SpecsEditor`, hasta 40 pares etiqueta/valor; sin JavaScript se pintan las existentes y 2 vacías; con JavaScript se añaden y quitan) y Publicación (`PublishPanel`: estado `Borrador`/`Publicado`, «Publicar» y «Despublicar»). **Crear:** `POST` → 303 a `/admin/productos/{id}?creado=1`; las imágenes aparecen tras guardar (aviso «Guarda el producto para añadir imágenes»). **Editar:** `GET` carga el producto; el `POST` relee el producto, calcula con `diffProduct` **solo los campos cambiados** (vacío en un opcional → `null`) y llama a `PATCH`; sin cambios no llama («Sin cambios»). Los mensajes de error van por `fieldErrors`; 409 `sku_taken`/`slug_taken` bajo su campo; 409 `slug_locked` como mensaje de formulario; el plazo obligatorio fuera de «stock» es una regla del backend (422), no de la interfaz. Publicar con 409 `publish_requirements_unmet` lista `details.missing` traducido (`MSG_PUBLISH_MISSING`). `unsaved-changes` avisa al salir con cambios sin guardar.
- Criterios de aceptación:
  - [ ] Crear con datos válidos → producto en `draft` y redirección; con SKU repetido → 409 bajo el campo SKU y lo escrito conservado; con datos inválidos → 422 por campo (nombre, descripción, plazo, diámetro…).
  - [ ] Editar solo el nombre envía un `PATCH` con `{ name }` y nada más; vaciar «Resistencia al agua» envía `water_resistance_m: null`; el precio viaja como `{ amount, currency: 'PEN' }` con `amount` entero de `parseSoles`.
  - [ ] El precio se muestra al editar con `solesInput` y en las tarjetas con `formatMoney` (D-B6 B); `1250.50` ↔ `125050`.
  - [ ] Publicar un producto incompleto → 409 con la lista de requisitos faltantes en español; completo → `published`; «Despublicar» vuelve a `draft`.
  - [ ] `product_id` que no es UUID → `/404` sin llamada; 404 → `/404`; 403 y 401 por `adminErrorResponse`.
  - [ ] El formulario nunca envía `status`, `id`, `published_at` ni `images`; los campos extra del cuerpo recibido se ignoran.
  - [ ] Teclado y lectores: etiquetas, `aria-describedby`, resumen de errores con foco; sin JavaScript crear y editar funcionan.
- Firmas públicas:
  - `lib/admin/product-form.ts`: `export type ProductFormValues = { sku: string; slug: string; name: string; description: string; category_id: string; price: string; order_policy: OrderPolicy; lead_time_days: string; movement_code: string; case_material_code: string; case_diameter_mm: string; water_resistance_m: string; specs: { label: string; value: string }[] }`; `readProductForm(fd: FormData): ProductFormValues`; `toProductValues(p: AdminProduct): ProductFormValues`; `validateProductForm(v: ProductFormValues): { ok: true; input: ProductInput } | { ok: false; errors: Partial<Record<keyof ProductFormValues | 'form', string>> }` (solo formato: obligatorios y precio con `parseSoles`); `diffProduct(original: ProductFormValues, next: ProductFormValues): ProductPatch`.
  - `ProductForm` Props `{ mode: 'create'|'edit'; values: ProductFormValues; errors?: Partial<Record<keyof ProductFormValues | 'form', string>>; categories: readonly AdminCategory[]; movements: readonly AdminAttributeValue[]; caseMaterials: readonly AdminAttributeValue[]; saved?: 'created'|'updated'|'unchanged' }`; slot `images`.
  - `PublishPanel` Props `{ productId: string; status: ProductStatus; missing?: readonly string[]; error?: string }`. `SpecsEditor` Props `{ specs: readonly { label: string; value: string }[]; errors?: Record<number, string>; max?: number }`.
  - `ui/Select` Props `{ id: string; name: string; label: string; options: readonly { value: string; label: string }[]; value?: string; placeholder?: string; required?: boolean; disabled?: boolean; error?: string; hint?: string }`; `ui/Textarea` Props `{ id: string; name: string; label: string; value?: string; rows?: number; maxlength?: number; required?: boolean; error?: string; hint?: string }`; `ui/RadioGroup` Props `{ name: string; legend: string; options: readonly { value: string; label: string; hint?: string }[]; value?: string; error?: string; required?: boolean }`.
  - `islands/specs-editor.ts`: `initSpecsEditor(root?: ParentNode): void`; `islands/unsaved-changes.ts`: `initUnsavedChanges(root?: ParentNode): void`.
  - Rutas `GET|POST /admin/productos/nuevo` y `GET|POST /admin/productos/[product_id]` (`_action` = `save`, `publish`, `unpublish`).
- Pruebas obligatorias (qa-reviewer): unitarias de `readProductForm`, `validateProductForm`, `diffProduct` (nombre solo, `null` de opcionales, precio, orden de `specs`) y `toProductValues`; Container API de `ProductForm`, `PublishPanel`, `SpecsEditor`, `Select`, `Textarea`, `RadioGroup` (estados, errores, `aria`); `happy-dom` de las dos islas; páginas con `fetch` simulado (cuerpos exactos, `Origin` 403, 415, 303 con `no-store`, 409, 422, 404, UUID inválido); E2E con administrador: crear, editar, 409 de SKU, 422, publicar incompleto y completo, despublicar, un cliente no entra; axe; capturas de `201:748` a 1440; `npm run check`; `npm run build`.
- Diseño (frontend): `201:748` (`bo/05-producto-formulario`), una consulta. Componentes nuevos `Select`, `Textarea`, `RadioGroup` genéricos en `ui/` (VIEWS §12.3; **`Textarea` aparte** y no un `Field` multilínea, para no ampliar la unión de `Field.type`).
- Revisión manual (el usuario): crear un producto, repetir su SKU, editarlo, intentar publicarlo sin imagen y leer el aviso.
- Seguridad: el rol lo exige el backend en cada llamada; sin `set:html`; `sku`, `slug` y texto como texto; el precio se envía como entero validado por el servidor; sin PII.
- Estado inicial: READY al integrar T-142…T-144 · Entrega: RT-B11; `feat(ui): formulario de producto y publicación del backoffice (T-147)`.
- IDs reservados: ninguno.
- Escalar si: las listas de atributos o categorías no coinciden con el contrato, o el diámetro exige un formato que no sea una cadena decimal.

### T-148 — Imágenes del producto
- Objetivo: en la edición de un producto se suben, describen, reordenan (arrastrando o con botones) y borran sus imágenes, con los errores del backend explicados.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: catalog (frontend, backoffice) · Requisitos: RF06.03 · D-019, D-048, D-049 (D-B7), WCAG 2.5.7
- Leer: `VIEWS.md` §12.2 (fila producto: imágenes) ; `catalog/SPEC.md` §4 (R11) y §7 (imágenes); `hardening/STATUS.md` T-018i (WebP: el contrato `{id,url,alt}` **no cambia**); §10.3–10.5; T-147.
- Contratos aplicables: `POST …/products/{id}/images` (multipart `file` + `alt` 1–150; JPEG, PNG o WebP; ≤ 5 MiB; el servidor convierte a WebP y limpia metadatos), `PATCH …/images/{image_id}` (`alt`), `PUT …/images/order` (arreglo de UUID), `DELETE …/images/{image_id}` (204). Errores: 413 `file_too_large`, 415 `unsupported_media_type`, 503 `storage_unavailable`, 409 `last_image`, 422, 404.
- Dependencias: T-147.
- Puede modificar: `frontend/src/pages/admin/productos/[product_id].astro` (solo el relleno del slot `images` y el manejo de sus `_action`), `frontend/src/components/admin/ImageManager.astro`, `frontend/src/components/ui/FileDropzone.astro`, `frontend/src/islands/image-sort.ts`, `frontend/src/lib/api/server.ts` (**solo** la rama de `FormData` y `timeoutMs`, aditivas), `frontend/src/lib/server/session.ts` (**solo** `apiFor(locals, opts?)` aditivo).
- Protegido: lo demás de T-147 (formulario, panel, `product-form.ts`), `lib/api/{http,browser}.ts`.
- Resultado esperado:
  - Transporte: si `req.body instanceof FormData`, se envía tal cual sin `Content-Type` (el navegador del servidor pone el límite) ni `JSON.stringify`; `serverTransport({ accessToken, timeoutMs })` con 8 s por defecto; `apiFor(locals, { timeoutMs })`. La subida usa 20 s.
  - `ImageManager`: miniaturas con `alt` editable (`_action=image-alt`), **botones «Subir» y «Bajar»** (siempre presentes; `_action=image-move`, el servidor calcula el nuevo orden y llama a `PUT order`), **arrastrar y soltar** con `image-sort` (HTML5, `draggable`; al soltar rellena el campo `ids` y envía `_action=image-order`; un `aria-live` anuncia «Imagen movida a la posición N»), «Eliminar» con `ConfirmDialog`, y `FileDropzone` para subir una imagen con su `alt` obligatorio (`_action=image-upload`). La primera imagen es la principal (se rotula).
  - Antes de leer el cuerpo, si `Content-Length` > 6 MiB → 413 con el mensaje; si el archivo recibido pesa > 5 MiB, también (el backend sigue siendo la autoridad).
  - Modo crear: sin imágenes (aviso de T-147).
- Criterios de aceptación:
  - [ ] Subir un JPEG, un PNG y un WebP válidos añade la imagen y 303; el `alt` vacío → 422 junto al campo, sin llamar si el formulario lo trae vacío.
  - [ ] Archivo de > 5 MiB → 413 con «El archivo supera los 5 MiB»; tipo no permitido (p. ej. GIF o un texto renombrado) → 415 con «Formato no admitido: usa JPEG, PNG o WebP»; Storage caído → 503 con «Reintentar»; ninguno rompe el formulario ni pierde lo escrito.
  - [ ] Mover con los botones y con arrastrar y soltar produce el mismo `PUT` (arreglo completo de UUID en el nuevo orden); la primera imagen cambia de principal.
  - [ ] Borrar la última imagen de un producto publicado → 409 `last_image` con «Un producto publicado necesita al menos una imagen»; borrar otra, 204 y 303.
  - [ ] El orden por teclado es completo sin ratón (2.5.7); `aria-live` anuncia el movimiento; `prefers-reduced-motion` desactiva animaciones.
  - [ ] `FormData` en el transporte no altera los envíos JSON existentes (`Content-Type` solo para JSON).
  - [ ] El `alt` y el nombre del archivo se pintan como texto; el nombre del archivo del cliente no se usa para nada.
- Firmas públicas: `ImageManager` Props `{ productId: string; images: readonly ProductImage[]; published: boolean; errors?: { form?: string; file?: string; alt?: string; imageId?: string }; max?: number }`; `FileDropzone` Props `{ id: string; name: string; label: string; accept: string; maxBytes: number; hint?: string; error?: string }`; `islands/image-sort.ts`: `export function initImageSort(root?: ParentNode): void`; transporte: `serverTransport(opts: { accessToken?: string | null; timeoutMs?: number })`, `apiFor(locals: App.Locals, opts?: { timeoutMs?: number })`. `_action` = `image-upload`, `image-alt`, `image-move`, `image-order`, `image-delete`.
- Pruebas obligatorias (qa-reviewer): `server-transport.test.ts` ampliado (`FormData` sin `Content-Type` manual, JSON sin cambios, `timeoutMs`); Container API de `ImageManager` y `FileDropzone`; `happy-dom` de `image-sort` (reorden, campo `ids`, `aria-live`, idempotente); página con `fetch` simulado (cada `_action`, `Origin`, 415 de cuerpo, 413 por `Content-Length`, 409 `last_image`, 503); E2E con administrador y archivos de prueba generados por la suite (JPEG, PNG, WebP válidos; un GIF; uno de 5 MiB + 1): subir, describir, mover con botones, con arrastre y borrar; comprobar que la URL guardada responde y, tras T-018i, que es WebP; axe; `npm run check`; `npm run build`; `grep` de `dist/client` sin `api/v1`.
- Diseño (frontend): `201:748` (ya consultado en T-147: sin nueva consulta; las miniaturas de 56 px, el `drag` y los estados salen de VIEWS §12.2). `FileDropzone` genérico en `ui/`.
- Revisión manual (el usuario): editar un producto, subir una foto, mover una con el ratón y otra con los botones, borrar una, intentar subir un GIF y un archivo enorme.
- Seguridad: el tipo y el tamaño lo valida el servidor (la comprobación del cliente es comodidad); los archivos no se guardan en disco ni se registran; `Origin` y 415 como RT-B1/B2; el cambio del transporte no debe permitir rutas absolutas (se conserva la validación de `path`).
- Estado inicial: READY al integrar T-147 · Entrega: RT-B11; `feat(ui): imágenes del producto en el backoffice (T-148)`.
- IDs reservados: ninguno.
- Escalar si: la subida de 5 MiB no cabe en 20 s en local, o el backend exige un orden parcial en `PUT order`.

### T-149 — Listado de productos `/admin/productos` (BLOCKED: D-AB2)
- Objetivo: el administrador ve los productos (también borradores), los busca por nombre o SKU, filtra por estado y llega al formulario.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: catalog (frontend, backoffice) · Requisitos: RF06.01, RF13.01 · H-B10
- Leer: `VIEWS.md` §12.2 (patrón del listado de pedidos) y §12.5 (H-B7, H-B10); §10.3–10.5; T-084 (patrón); T-143, T-144.
- Contratos aplicables: `GET /catalog/admin/products?status&q&page&page_size` (`page_size` ≤ 48).
- Dependencias: T-143, T-144; **decisión D-AB2 = A**.
- Puede modificar: `frontend/src/pages/admin/productos/index.astro`, `frontend/src/components/admin/ProductsTable.astro`, y una línea de `lib/admin/nav.ts` (`productos`, si T-147 aún no la cambió).
- Protegido: `[product_id].astro`, `nuevo.astro` y el resto.
- Resultado esperado: **sin frame en Figma**: se compone con el patrón de `bo/03` (barra de filtros GET con `Field` de búsqueda y chips Todos/Borrador/Publicado, `DataTable`, `Pagination`, vacío y error). Columnas: miniatura (`main_image`, `alt` del contrato), nombre y SKU con enlace a `/admin/productos/{id}`, categoría, precio (`formatMoney`), `StatusPill` (`productPill`), actualizado (`formatDateTimeNumeric`). Botón «Nuevo producto» → `/admin/productos/nuevo`. Se anota como pantalla derivada para la segunda pasada de diseño (H-B7).
- Criterios de aceptación: como T-084 (consulta con lista cerrada, vacío, error, 403/401, teclado); borradores visibles con su pill; sin imagen no se rompe; `q` y `status` se conservan en la paginación.
- Firmas públicas: `ProductsTable` Props `{ items: readonly AdminProduct[] }`. Ruta `GET /admin/productos?status&q&page`.
- Pruebas obligatorias (qa-reviewer): Container API de `ProductsTable`; página con `fetch` simulado (consulta exacta, vacío, error, 403); E2E con administrador (borrador y publicado sembrados): lista, filtros, enlace al formulario, «Nuevo producto»; axe; `npm run check`; `npm run build`.
- Diseño (frontend): sin frame; patrón `197:200` y `bo/componentes`. frontend-lead revisa la coherencia con `bo/03`.
- Revisión manual (el usuario): `/admin/productos` con un borrador y un publicado; abrir uno; «Nuevo producto».
- Seguridad: como T-084.
- Estado inicial: BLOCKED (decisión D-AB2) · Entrega: RT-B11; `feat(ui): listado de productos del backoffice (T-149)`.
- IDs reservados: ninguno.
- Escalar si: el usuario prefiere esperar a la segunda pasada de diseño (D-AB2 = B).

### 10.8 Decisiones que necesitan al usuario o al Leader

| ID | Decide | Pregunta | Opciones | Recomendada |
|---|---|---|---|---|
| D-AB1 | Usuario | Cómo accede el backoffice a la API de administración | (A) SSR con `serverTransport` y formularios `POST` de la propia página, sin proxy; (B) proxy `/bff-admin` con lista cerrada y rol comprobado en Astro | **A** (§10.3 AB-1): el token no sale del servidor, `/bff` conserva su lista cerrada y no hay superficie nueva; el coste es una recarga por acción |
| D-AB2 | Usuario | Listado de productos sin frame (H-B7, H-B10): sin él no hay entrada al formulario | (A) T-149 ya, con el patrón de pedidos y revisión del usuario; (B) esperar a la segunda pasada de diseño; (C) sin listado (solo URL directa) | **A**: reutiliza `DataTable`, chips y paginación; lo derivado se marca para la segunda pasada |
| D-AB3 | Leader (puerta Docker, D-011) | Administrador para las pruebas E2E y la revisión manual: el rol se asigna con `update app.profiles set role = 'admin'` (docs/deploy.md) | (A) `qa-reviewer` lo hace por `docker exec` + `psql` contra la base **local de desarrollo**, solo sobre usuarios que crea la suite, y los borra; y `review-up.sh` crea un administrador de revisión; (B) un script de siembra del Leader; (C) sin E2E de administrador | **A**, con ficha de auditoría breve (qué comando, sobre qué usuarios, cómo revertir) |
| D-AB4 | Usuario → backend-lead | Correo y nombre del cliente en el detalle del pedido (H-B4) | (A) MVP con `user_id` abreviado; (B) `customer {email, full_name}` en `AdminOrderDetailOut` (cambio compatible, `api-contract-review`; el correo vive en `auth.users`, requiere un puerto de identity) | **A** ahora; **B** en una tarea de backend aparte cuando haya Clientes (RF13.04) |
| D-AB5 | Leader | Rango de IDs: T-142…T-149 para esta pista; `T-084` se reutiliza para el listado | Confirmar o reasignar | Confirmar |

**Sin bloqueos de contrato** para T-142…T-148: todos los endpoints usados existen y se cotejaron con el OpenAPI. Pantallas no planificadas (a propósito): inventario y promociones (H-B7, falta diseño), reportes (H-B1, sin contrato), clientes y auditoría (H-B3, sin endpoints).

### 10.9 Traspaso de la planificación (T-142)

#### Traspaso T-142 (plan del backoffice) — 2026-11-27 — frontend-lead
1. Estado final: IN_REVIEW (solo documentación; el Leader revisa y hace el commit).
2. Cambios: sección §10 de este STATUS con 9 paquetes (T-142…T-149 y T-084), contratos transversales, reglas RT-B y decisiones D-AB1…D-AB5; `orders/STATUS.md` (T-084) y filas en `tasks.md`.
3. Archivos: `docs/modules/ui/STATUS.md`, `docs/modules/orders/STATUS.md`, `docs/agents/tasks.md`.
4. Decisiones tomadas: AB-1…AB-7 (§10.3), propuestas; D-AB1…D-AB5 pendientes (§10.8).
5. Pruebas: ninguna (documentación). Se leyó el OpenAPI del backend en marcha y se cotejó cada tipo de 3.7.
6. No ejecutadas: todas (no hay código).
7. Dependencias pendientes: D-AB2 y D-AB3.
8. Riesgos: T-143 modifica la apariencia de `ui/` si la auditoría de roles lo exige (se comprueba que la tienda no cambie); el solape de `nav.ts`; la caída de rendimiento del panel con 4 llamadas (T-141).
9. Preguntas: §10.8.
10. Documentación actualizada: este STATUS, `orders/STATUS.md`, `tasks.md`.
11. Siguiente acción: lanzar la ola 1 (T-142 ∥ T-143 ∥ T-144) con `qa-reviewer` en paralelo.
12. Commits: ninguno — preparado. Mensaje: `docs(ui): paquetes de implementación del backoffice (T-142)`.
- **N-10 (D-050):** D-AB1 A, D-AB2 A (T-149 READY tras T-084), D-AB3 A (admin local para QA `qa-*` y `admin.demo@example.com` en review-up), D-AB4 A, D-AB5 rango T-142…T-149 confirmado.
- **N-11 (cerrada por T-171, 9c700e8):** un PATCH con 409 `publish_requirements_unmet` sobre un producto publicado muestra un mensaje genérico; sería mejor listar los requisitos. `MSG_STATE_CHANGED` de `lib/admin/messages.ts` debe alinearse con el texto del 409 de T-146 («El estado del pedido cambió: se muestra el estado actual»).
- **N-12 (QA de T-149):** la búsqueda `q` del backend de catalog es de texto completo (tsvector, `websearch_to_tsquery`): encuentra palabras y SKU completos, no prefijos. Si se quiere búsqueda por prefijo o subcadena, es un cambio de backend.

## 11. Compra del cliente (T-060…T-062, T-069, T-081…T-083, T-086, T-087, T-097, T-098, T-151…T-155) — plan de implementación

> Planificado el 2026-11-28 por frontend-lead (T-060). Cierra **la compra del cliente de punta a punta en la tienda**: carrito → entrega y pago → confirmación → mis pedidos → cancelar, más la lista de deseos. Fuentes: `VIEWS.md` §4.7–§4.12 y §9, `BRIEF.md`, D-014, D-039…D-041, D-043, D-045, D-047, los STATUS de cart, wishlist, orders y payments, y el OpenAPI del backend en marcha (cotejado el 2026-11-28, §11.5.4). **No se consultó Figma**: cada paquete cita nodos ya documentados en `VIEWS.md`; frontend-dev los consulta una vez (RT-8). Los paquetes se delegan completos (PROTOCOL §3); las pruebas las escribe y ejecuta solo qa-reviewer (D-033), en paralelo con el código y con las firmas de abajo.

### 11.1 Plan

Estado: **READY** = se puede delegar hoy; «READY al integrar X» = se delega cuando X esté en `main`. Los IDs T-061, T-062, T-086 y T-087 salen de los rangos libres de cart y orders; **T-151…T-155 son nuevos (D-CP5: el Leader los reserva)**.

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-151 | Base de servidor y de textos de la compra: `lib/server/store.ts`, `lib/purchase/*`, isla de cuenta atrás | frontend-dev + qa-reviewer | T-126 (DONE) | DONE (0d079d3) |
| T-152 | Componentes compartidos: `Stepper`, `QuantityStepper`, `OrderSummary`, `OrderLineMini`, `AddressBlock` | frontend-dev + qa-reviewer | T-117, T-118 (DONE) | DONE (0d079d3) |
| T-061 | Clientes de API de cart y wishlist (`lib/api/cart.ts`, `lib/api/wishlist.ts`) | frontend-dev + qa-reviewer | T-120 (DONE); contrato cotejado | DONE (33b0e8d) |
| T-081 | Cliente de API de orders de la tienda (`lib/api/orders.ts`) | frontend-dev + qa-reviewer | T-120 (DONE); contrato cotejado | DONE (33b0e8d) |
| T-097 | Cliente de API de payments (`lib/api/payments.ts`) | frontend-dev + qa-reviewer | T-120 (DONE); contrato cotejado | DONE (33b0e8d) |
| T-060 | Carrito `/carrito` | frontend-dev + qa-reviewer | T-061, T-151, T-152 | DONE (81cd14b) |
| T-069 | Lista de deseos `/cuenta/lista-de-deseos` | frontend-dev + qa-reviewer | T-061, T-151 | DONE (81cd14b) |
| T-098 | Pantalla de pago `/checkout/pago/[order_id]`, `PaymentFields` y script de tarjeta (solo `card_last4` sale del navegador) | frontend-dev + qa-reviewer | T-081, T-097, T-151, T-152 | DONE (9c2f0b2) |
| T-083 | Mis pedidos `/cuenta/pedidos` | frontend-dev + qa-reviewer | T-081, T-151, T-152 | DONE (f7d5fed) |
| T-086 | Confirmación `/checkout/confirmacion/[order_id]` | frontend-dev + qa-reviewer | T-081, T-097, T-151, T-152 | DONE (9c2f0b2) |
| T-087 | Detalle de pedido `/cuenta/pedidos/[order_id]`: progreso, cancelar, «Pagar» y volver a comprar | frontend-dev + qa-reviewer | T-061, T-081, T-097, T-151, T-152 | DONE (f7d5fed) |
| T-082 | Entrega y creación del pedido `/checkout`: envío o recojo, tarjeta, crear el pedido y pagarlo en dos llamadas | frontend-dev + qa-reviewer | T-060, T-061, T-081, T-097, T-098, T-151, T-152 | DONE (012ae72) |
| T-062 | Acciones de compra en la ficha: «Añadir al carrito» y corazón de deseos | frontend-dev + qa-reviewer | T-060, T-061, T-151 | DONE (ea54cc9) |
| T-153 | E2E integral de la compra de punta a punta (qa-reviewer; no escribe código de producción) | qa-reviewer | T-060, T-062, T-069, T-082, T-083, T-086, T-087, T-098 | DONE (ce65b31) |
| T-154 | Contadores de carrito y deseos en la cabecera | frontend-dev + qa-reviewer | T-060, T-069, T-061, T-151; **D-CP3 = B** | DONE (28f35df) |
| T-155 | Corazón de deseos en las tarjetas del catálogo | frontend-dev + qa-reviewer | T-062, T-154, T-069; **D-CP3 = B** | DONE (6aee8a6) |
| T-157 | fix de pruebas E2E desactualizadas que destapó la suite completa (N-17) | qa-reviewer | T-153 | DONE (fe28f7c) |

IDs reservados a esta pista: T-151…T-155 (propuestos), más T-061, T-062, T-086 y T-087 de los rangos de cart y orders. Libres tras este plan: cart T-063–T-064; orders T-088–T-089.

### 11.2 Orden y paralelismo (rutas disjuntas)

```
Ola 1   T-151 ∥ T-152 ∥ T-061 ∥ T-081 ∥ T-097        (clientes de API y base; ningún archivo compartido)
Ola 2   T-060 ∥ T-069 ∥ T-098 ∥ T-083 ∥ T-086 ∥ T-087 (cada una es dueña de su página y sus componentes)
Ola 3   T-082 ∥ T-062                                  (T-082 usa PaymentFields de T-098 y el carrito de T-060)
Ola 4   T-153 (QA)            D-CP3 = B: T-154 ∥ T-062 (ola 3) → T-155 (tras integrar ambas)
```
- **Secuencia lógica:** clientes de API → carrito y deseos → pago → checkout → mis pedidos y confirmación → ficha → E2E integral. Los pedidos de prueba de las olas 2 y 3 se siembran por API (`placeOrder` de `e2e/helpers/orders-live.ts`), así que T-098, T-083, T-086 y T-087 **no esperan** a T-082.
- **Archivos compartidos y dueño** (un paquete = un dueño; los demás solo importan):
  - `lib/server/store.ts`, `lib/purchase/{form,messages,errors,order-status}.ts`, `islands/countdown.ts` → T-151.
  - `components/ui/{Stepper,QuantityStepper}.astro`, `components/cart/{OrderSummary,OrderLineMini}.astro`, `components/orders/AddressBlock.astro` → T-152.
  - `lib/api/cart.ts` y `lib/api/wishlist.ts` → T-061 · `lib/api/orders.ts` → T-081 · `lib/api/payments.ts` → T-097.
  - `components/ui/Field.astro` (solo hacer `name` opcional, cambio aditivo) → T-098.
  - `pages/relojes/[slug].astro` y `components/catalog/BuyActions.astro` → T-062. `SiteHeader`, `StoreLayout`, `middleware.ts` y `lib/server/counts.ts` → T-154; `ProductGrid`, `WishlistHeart` y `pages/relojes/index.astro` → T-155; `ProductCard` → nadie (T-155 usa su slot `action`).
  - Si un paquete necesita un texto nuevo de `messages.ts`, lo define en su propio archivo (`lib/purchase/<área>.ts`); T-151 no se reabre.
- Cada paquete es de **un día** de un desarrollador como máximo; si excede, `BLOCKED` y se divide con IDs que pida al Leader.
- **QA y desarrollador reciben el mismo paquete** (firmas cerradas): QA escribe `frontend/tests/**` y `frontend/e2e/**`; el desarrollador, solo `frontend/src/**`. Ayudantes E2E ya existentes en `frontend/e2e/helpers/`: `createQaUser`, `makeAdult`, `placeOrder`, `pickStockProduct`, `stockOf`, `purgeSuiteOrders`, `expectNoA11yViolations`, `collectConsoleErrors`.

### 11.3 Decisiones de arquitectura (las cierra frontend-lead; la recomendación de CP-1 va al usuario, D-CP1)

- **CP-1 Todo por SSR con formularios `POST` de la propia página y redirección 303 (PRG), sin islas que llamen a la API y sin ampliar `/bff`** (mismo patrón aprobado para el backoffice, AB-1 y D-050). Cada acción (cambiar cantidad, marcar, quitar, guardar, cancelar, confirmar, pagar) es un formulario que funciona sin JavaScript; las islas son solo mejoras (cuenta atrás, validación de tarjeta, diálogo, indicador de envío). *Por qué:*
  1. el token no sale del servidor y no se añade superficie: `/bff` conserva su lista cerrada (`cart|wishlist|orders`; **payments no entra**) y quedaría sin uso en la compra;
  2. **D-014 se resuelve sin Preact:** la mayor isla (`card-fields.ts`, tarjeta) tiene unas 80 líneas y no repinta listas (el criterio es ~200 líneas de DOM en la isla del carrito, que aquí no existe); R-UI-7 queda cerrada;
  3. la clave de idempotencia, el doble clic y el reintento tras un corte se resuelven con la clave que va en el formulario (la misma clave en cada envío de esa página);
  4. las pruebas son de formulario y de HTML, no de estado de cliente. *Coste aceptado:* una recarga por acción (con ancla a la línea) y sin actualización optimista. *Alternativa B:* islas con `/bff` (VIEWS §8): `Cart` y `CheckoutForm` con Preact y `payments` en la lista permitida.
- **CP-2 Pago por SSR (justificación para payments).** El formulario de tarjeta tiene tres campos **sin atributo `name`**: por especificación HTML un control sin `name` no se envía, ni siquiera si falla el JavaScript. Un script (`card-fields.ts`) valida (Luhn, vencimiento, CVC) y escribe los 4 últimos dígitos en un campo oculto `card_last4`; al enviar, vacía los tres campos. El servidor de Astro recibe solo `card_last4` y las dos claves de idempotencia, y llama a `POST /payments/orders/{id}/attempts` con `payOrder`. Con un `/bff/payments` la tarjeta tampoco saldría, pero haría falta una isla con `fetch`, un `Idempotency-Key` más en la lista del proxy y abrir `payments` a cualquier XSS (cada línea de la lista permitida es lo que un script inyectado puede usar con la sesión del cliente). Por SSR **no se amplía nada**.
- **CP-3 Dos llamadas en `/checkout` (D-043 P-5).** `POST /checkout` valida la entrega y los 4 dígitos, **crea el pedido** (`createOrder`, clave A) y **lo paga** (`payOrder`, clave B). Si el pago es rechazado o la pasarela cae, el pedido ya existe y sigue `pendiente_pago`: el cliente pasa (303) a `/checkout/pago/{id}?motivo=…`, la misma pantalla que ofrece el botón «Pagar» del detalle (D-043 P-5). Un pedido nunca se crea sin una tarjeta válida en el navegador.
- **CP-4 Claves de idempotencia (D-047).** UUID de `crypto.randomUUID()` generado **al renderizar** la página (`newKey()`), en campos ocultos `order_key` y `pay_key`; el mismo valor se reenvía en cada envío del mismo formulario (si hay error se vuelve a pintar con las mismas claves). Tras un rechazo la pantalla de pago se renderiza de nuevo con una clave nueva.
- **CP-5 Sesión y caché.** `/carrito`, `/checkout/**` y `/cuenta/**` ya son rutas protegidas (302 a `/ingresar?next=` y `private, no-store`, T-126). La ficha `/relojes/[slug]` recibe un `POST` (T-062): sin sesión responde 303 a `loginUrl`; con sesión pasa a `private, no-store` y lee la lista de deseos para pintar el corazón (una llamada, tope de 50); sin sesión conserva `public, max-age=30` y añade `Vary: Cookie`.
- **CP-6 Importes.** Todo importe sale del servidor tal cual (`Price`, `formatMoney`). Textos fijos permitidos: «IGV incluido» (H-13) y «Envío gratuito» en carrito y checkout (D-040.2: envío gratis a todo el Perú; el carrito no devuelve envío). En pedidos se pinta `shipping` del servidor (`amount` 0 → «Gratis»). Cuando exista tarifa de envío, el texto del carrito debe cambiar (riesgo R-C4).
- **CP-7 Estados de pedido (D-041 P-6).** Las etiquetas son las de `ORDER_STATUS_LABEL` (lib/admin/status, se reutiliza); el filtro de «Mis pedidos» agrupa solo en la presentación (`lib/purchase/order-status.ts`, T-151) y consulta con `status` repetido. Se añade el grupo **«Por pagar»** (no dibujado en Figma) porque el cliente necesita llegar a «Pagar» (H-14).

### 11.4 Reglas transversales de la compra (RT-C; se suman a RT-1…RT-12)

- **RT-C1 Origen:** todo `POST` compara `Origin` con `url.origin` (`checkOrigin`); ausente o distinto → 403 sin cuerpo útil, antes de leer nada.
- **RT-C2 Cuerpo:** `readForm(request)` (`request.clone().formData()` dentro de `try`); no es un formulario → **415**, nunca 500.
- **RT-C3 Lista cerrada de entrada:** cada ruta tiene una lista de `_action` y, por acción, de claves permitidas (`pickFields`). **Una clave que no esté → 400, sin llamar a la API** y sin devolver su valor. Los UUID se validan con `isUuid`; los enteros con `intIn`; `volver`/`next` con `safeNext`. Las consultas (`estado`, `page`, `motivo`, `agregado`, `recompra`…) se leen con lista blanca (`flash`); un valor fuera de lista se ignora.
- **RT-C4 PRG:** éxito → **303** con `Cache-Control: private, no-store` (`seeOther`) y, si hay línea afectada, ancla `#linea-<id>` (el elemento lleva `tabindex="-1"` para recibir el foco). Errores 409, 422 y 503 → la misma página con el estado HTTP real, `no-store` y lo escrito conservado (**nunca** la tarjeta).
- **RT-C5 Forma de las respuestas:** cada cliente de `lib/api/*` valida la forma mínima de lo que recibe y lanza `ApiError(0, 'invalid_response')` si no coincide; la página lo trata como 503 con `Notice` y «Reintentar» (nunca un 500 ni una pantalla en blanco).
- **RT-C6 Errores del backend por página:** 401 → `endSession` + 302 al ingreso (`storeErrorResponse`); 404 → `rewrite('/404')`; 409 y 422 → estado de la propia vista con el texto de `lib/purchase/messages.ts` (por `code`, `details` y `loc`; **el `message` en inglés del servidor nunca se muestra**); 5xx, red o `invalid_response` → 503.
- **RT-C7 Hook de secretos:** `.githooks/pre-commit` rechaza literales de 8 o más caracteres asignados a nombres que contienen `key`, `secret`, `password` o `token`. Los textos son constantes `MSG_*` **sin** esas palabras en el nombre (`MSG_REQUEST_REUSED`, no `MSG_IDEMPOTENCY_KEY…`); en las pruebas, los UUID y valores falsos van en constantes como `uuidA` (N-5).
- **RT-C8 Capas:** `components/**` e `islands/**` no importan de `lib/server/**`; reciben todo por props. `grep -rn "lib/server" src/components src/islands` debe salir vacío. Los módulos de `lib/purchase/**` no importan `astro:env`.
- **RT-C9 Maquetación:** 360 px sin desplazamiento horizontal: los hijos de rejilla y de flex llevan `min-inline-size: 0`; textos largos con `overflow-wrap: anywhere`; las dos columnas (contenido + resumen de 380 px) solo desde 1280 px (literal en `@media`), apiladas por debajo (BRIEF §6); objetivos táctiles ≥ 44 × 44.
- **RT-C10 Datos personales:** nombre, teléfono y dirección solo se pintan al cliente dueño; nunca en `console`, logs ni URL; las páginas de compra llevan `noindex`. Sin `console.*` en `pages/checkout`, `islands/card-fields.ts` ni `lib/purchase/card.ts` (grep de revisión). CRLF: las pruebas que leen fuentes o fixtures normalizan el fin de línea; ninguna cabecera lleva `\r` ni `\n`.
- **RT-C11 Tarjeta (verificable, CP-2):** el número completo, el vencimiento y el CVC **no llegan al servidor de Astro**; solo `card_last4` (`^[0-9]{4}$`). Cómo se comprueba (qa-reviewer, T-098, T-082 y T-153):

| Afirmación | Comprobación |
|---|---|
| Los 3 campos no tienen `name` y no se envían ni sin JavaScript | Container API de `PaymentFields`: ningún `<input data-card>` con `name` ni `form`; Playwright con `javaScriptEnabled: false`: el `POST` no contiene esas claves y responde 422 sin crear pedido |
| El cuerpo del `POST` lleva solo claves permitidas | E2E: se intercepta **toda** petición del navegador; el cuerpo de `POST /checkout` y de `POST /checkout/pago/…` tiene exactamente `_action`, `pay_key`, `card_last4` (y, en `/checkout`, `order_key` y los campos de entrega) |
| Ninguna petición, URL, cabecera, almacenamiento ni cookie contiene el número | E2E: se teclea `4242 4242 4242 4242`, CVC `737` y vencimiento; ninguna petición contiene los 16 dígitos (con o sin espacios) ni el CVC como valor de campo; `localStorage`, `sessionStorage` y `document.cookie` sin dígitos de la tarjeta |
| El servidor rechaza lo que no espera | Prueba de página con `fetch` simulado: `POST` con `card_number`, `cvc` o `card_exp` → 400 y `fetch` **no** se llama |
| Los campos se vacían al enviar | `happy-dom`: tras `submit`, los tres campos tienen `value === ''` y `card_last4` el valor correcto; con tarjeta no válida no se envía y se enfoca el primer campo con error |
| Sin registro | `grep` de revisión sin `console.` en los archivos de pago; la prueba de página espía `console` y no recibe ninguna llamada |

### 11.5 Contratos transversales de la compra (los cierra frontend-lead)

**11.5.1 Rutas** (todas `prerender = false`; las del cliente ya están bajo la guardia de T-126).

| Ruta | Métodos y `_action` | Consulta (lista blanca) | Paquete |
|---|---|---|---|
| `/carrito` | GET · POST `qty`, `select`, `remove` | `agregado=<uuid>`, `recompra=<n>-<m>` | T-060 |
| `/checkout` | GET · POST `confirm` | — | T-082 |
| `/checkout/pago/[order_id]` | GET · POST `pay` | `motivo` ∈ `card_declined`, `insufficient_funds`, `expired_card`, `order_expired`, `gateway_unavailable` | T-098 |
| `/checkout/confirmacion/[order_id]` | GET | — | T-086 |
| `/cuenta/pedidos` | GET | `estado` ∈ grupos de `order-status.ts`, `page` (1…1000) | T-083 |
| `/cuenta/pedidos/[order_id]` | GET · POST `cancel`, `rebuy` | `cancelado=1` | T-087 |
| `/cuenta/lista-de-deseos` | GET · POST `remove`, `to-cart` | `quitado=1` | T-069 |
| `/relojes/[slug]` | GET · POST `cart-add`, `wishlist-add`, `wishlist-remove` | `deseos` ∈ `guardado`, `quitado` | T-062 |

**11.5.2 Servidor y formularios (T-151).** Módulos neutros: `lib/purchase/*` no importa `astro:env` ni `lib/server`; `lib/server/store.ts` es solo de servidor.

```ts
// lib/server/store.ts
import type { AstroGlobal } from 'astro';
type StoreAstro = Pick<AstroGlobal, 'locals' | 'url' | 'request' | 'cookies' | 'rewrite'>;
export { seeOther, isUuid } from './admin';                 // 303 + 'private, no-store' · UUID 8-4-4-4-12 sin recortar
export function checkOrigin(request: Request, url: URL): boolean;            // Origin === url.origin; ausente → false (= checkAdminOrigin)
export function noStore(astro: Pick<AstroGlobal, 'response'>): void;          // Cache-Control: private, no-store
export function requireSession(astro: StoreAstro): Response | null;           // sin sesión → loginUrl (GET → 302, POST → 303); con sesión → null
export function storeErrorResponse(astro: StoreAstro, e: unknown): Promise<Response | null>;
  // ApiError 401 → endSession + 302 loginUrl · 404 → rewrite('/404') · lo demás (incluido lo que no es ApiError) → null
export function readForm(request: Request): Promise<FormData | null>;         // request.clone().formData() en try; null → el llamador responde 415
export function newKey(): string;                                              // crypto.randomUUID()

// lib/purchase/form.ts (puro)
export function str(data: FormData, key: string): string;                      // string recortada; '' si falta o no es string (un File nunca pasa)
export function pickFields(data: FormData, allowed: readonly string[]): { values: Record<string, string>; extra: string[] };
  // `extra` = claves no permitidas (o con archivo); nunca devuelve sus valores
export function intIn(raw: string, min: number, max: number): number | null;   // /^\d{1,4}$/ dentro del rango; si no, null
export function flash(sp: URLSearchParams, key: string, allowed: readonly string[]): string | null;  // el valor solo si ∈ allowed
export function flashUuid(sp: URLSearchParams, key: string): string | null;    // solo si es UUID

// lib/purchase/errors.ts (puro)
export function deliveryFieldErrors(e: ApiError): Record<string, string>;
  // 422: último elemento de `loc` → campo (recipient_name, phone, department, province, district, address_line, reference);
  // `missing` y `string_too_short` → MSG_FIELD_REQUIRED (de lib/admin/messages), el resto → DELIVERY_FIELD_MESSAGE[campo]; campos ajenos se ignoran

// lib/purchase/order-status.ts (puro)
import type { OrderStatus } from '../api/admin-orders';
export { ORDER_STATUSES, ORDER_STATUS_LABEL } from '../admin/status';          // reutilización: no se duplica
export type OrderGroup = 'todos' | 'por-pagar' | 'en-proceso' | 'enviado' | 'entregado' | 'cancelado';
export const ORDER_GROUPS: readonly { key: OrderGroup; label: string; statuses: readonly OrderStatus[] }[];
  // todos: [] (sin filtro) · por-pagar «Por pagar»: pendiente_pago · en-proceso «En proceso»: pagado, en_preparacion ·
  // enviado «Enviado»: enviado, listo_para_recojo · entregado «Entregado»: entregado · cancelado «Cancelado»: cancelado, expirado
export function parseGroup(raw: string | null | undefined): OrderGroup;        // lista blanca; si no, 'todos'
export function statusesOf(g: OrderGroup): OrderStatus[] | undefined;          // undefined para 'todos'
export type BadgeTone = 'yellow' | 'forest' | 'outline' | 'plum' | 'mint' | 'red';   // = Badge.tone
export function customerBadge(s: OrderStatus): { label: string; tone: BadgeTone };
  // pendiente_pago yellow · pagado mint · en_preparacion outline · enviado yellow · listo_para_recojo yellow · entregado forest · cancelado plum · expirado outline
export const PROGRESS_STEPS: Record<'shipping' | 'pickup', readonly OrderStatus[]>;
  // shipping: pagado, en_preparacion, enviado, entregado · pickup: pagado, en_preparacion, listo_para_recojo, entregado (D-040.4; el paso previo «Pedido creado» lo pinta la vista)

// islands/countdown.ts
export function countdownText(seconds: number): string;   // ≤0 «Venció» · <60 «Vence en menos de 1 min» · <3600 «Vence en N min» (N = techo) · si no «Vence en H h MM min»
export function initCountdown(root?: ParentNode): void;   // <time data-countdown data-seconds="N">: refresca cada 30 s con los segundos del servidor y performance.now(); nunca la hora del cliente; no recarga la página
```

`lib/purchase/messages.ts` (T-151; constantes sin `key`, `secret`, `password` ni `token` en el nombre; textos exactos):

| Constante o función | Texto |
|---|---|
| `CHECKOUT_STEPS` | `['Carrito', 'Entrega y pago', 'Confirmación']` |
| `MSG_UNAVAILABLE` | «No pudimos conectar con el servidor. Inténtalo de nuevo en unos minutos.» |
| `MSG_FORM_INVALID` | «Revisa los campos marcados.» |
| `MSG_ACTION_INVALID` | «No pudimos completar la acción. Vuelve a intentarlo.» |
| `MSG_CART_FAILED` | «No pudimos actualizar tu carrito. Inténtalo de nuevo.» |
| `MSG_REQUEST_REUSED` | «La solicitud ya se usó con otros datos. Recarga la página e inténtalo de nuevo.» |
| `MSG_CARD_REQUIRED` | «Escribe los datos de la tarjeta y activa JavaScript para pagar.» |
| `MSG_CARD_NUMBER` · `MSG_CARD_EXPIRY` · `MSG_CARD_CVC` | «Revisa el número de tarjeta e inténtalo nuevamente.» · «Revisa la fecha de vencimiento (MM/AA).» · «Revisa el código de seguridad.» |
| `MSG_DEMO_PAYMENT` | «Pago de demostración: no se realiza ningún cobro. El resultado depende de los 4 últimos dígitos de la tarjeta.» |
| `DEMO_CARDS` | `[{last4:'4242', result:'Aprobada'}, {last4:'0002', result:'Rechazada'}, {last4:'9995', result:'Sin fondos'}, {last4:'0069', result:'Vencida'}, {last4:'0119', result:'Pasarela no disponible'}]` |
| `DELIVERY_FIELD_MESSAGE` | recipient_name «Escribe el nombre de quien recibe (hasta 80 caracteres).» · phone «Escribe un teléfono válido, de 6 a 15 dígitos, con + opcional.» · department «Indica el departamento.» · province «Indica la provincia.» · district «Indica el distrito.» · address_line «Escribe la dirección (hasta 150 caracteres).» · reference «La referencia admite hasta 150 caracteres.» |
| `cartConflictMessage({code, max_quantity?, max_lines?})` | quantity_limit «Puedes llevar como máximo N unidades de cada reloj.» · out_of_stock «Este reloj está agotado por ahora.» · insufficient_stock «Solo quedan N unidades disponibles.» · cart_full «Tu carrito admite hasta N relojes distintos. Quita alguno para añadir otro.» · otro: `MSG_CART_FAILED` |
| `checkoutConflictMessage({code, max?})` | empty_selection «Selecciona al menos un reloj en tu carrito.» · checkout_blocked «Algunos relojes de tu carrito ya no se pueden comprar. Revísalos antes de continuar.» · insufficient_stock «Otro cliente reservó antes algunas unidades. Revisa tu carrito.» · too_many_pending_orders «Tienes N pedidos pendientes de pago. Págalos o cancélalos para crear otro.» · pickup_unavailable «El recojo en tienda no está disponible por ahora. Elige envío a domicilio.» · idempotency_conflict «Estamos procesando tu pedido. Espera unos segundos y pulsa «Confirmar pedido» de nuevo.» · birth_date_required «Necesitamos tu fecha de nacimiento para completar la compra. Agrégala en Mi cuenta.» · underage «Debes tener 18 años cumplidos para comprar.» |
| `paymentFailureMessage(code)` (detallado, D-043 P-3; con un proveedor real se sustituye por uno genérico solo aquí) | card_declined «Tu tarjeta fue rechazada. Revisa los datos o prueba con otra tarjeta.» · insufficient_funds «La tarjeta no tiene fondos suficientes. Prueba con otra tarjeta.» · expired_card «La tarjeta está vencida. Prueba con otra tarjeta.» · order_expired «El tiempo para pagar este pedido terminó. Vuelve a elegir tus relojes.» · gateway_unavailable «El servicio de pagos no responde. Inténtalo de nuevo en unos minutos.» · otro «No pudimos procesar el pago. Inténtalo de nuevo.» |
| `paymentConflictMessage({code, max?})` | order_not_payable «Este pedido ya no se puede pagar.» · order_already_paid «Este pedido ya está pagado.» · too_many_attempts «Alcanzaste el máximo de N intentos rechazados para este pedido.» |

**11.5.3 Tipos y clientes de API (T-061, T-081, T-097; snake_case 1:1 con el OpenAPI, dinero = `Money` de `http.ts`).** Todas las funciones reciben `t: Transport` primero y validan la forma de la respuesta (RT-C5).

```ts
// lib/api/cart.ts (T-061)
import type { ApiError, Money, Transport } from './http';
import type { Availability } from './catalog';
export type CartLineStatus = 'ok' | 'insufficient_stock' | 'out_of_stock' | 'unavailable';
export type CartItem = { product_id: string; sku: string | null; slug: string; name: string; image: { url: string; alt: string } | null;
  quantity: number; selected: boolean; status: CartLineStatus; availability: Availability | null; max_quantity: number;
  unit_price: Money | null; original_price: Money | null; discount_amount: Money | null; subtotal: Money | null };
export type Cart = { items: CartItem[]; item_count: number; selected_count: number; total: Money; can_checkout: boolean };
export function getCart(t: Transport): Promise<Cart>;                                                        // GET /cart
export function addToCart(t: Transport, productId: string, quantity?: number): Promise<Cart>;               // POST /cart/items {product_id, quantity?}; quantity 1…5
export function updateCartItem(t: Transport, productId: string, changes: { quantity?: number; selected?: boolean }): Promise<Cart>;  // PATCH; al menos un campo
export function removeFromCart(t: Transport, productId: string): Promise<Cart>;                              // DELETE
export type CartConflict = { code: 'quantity_limit' | 'out_of_stock' | 'insufficient_stock' | 'cart_full'; max_quantity?: number; max_lines?: number };
export function cartConflict(e: ApiError): CartConflict | null;                                              // 409 tipado por `code` y `details`; si no, null

// lib/api/wishlist.ts (T-061)
export type WishlistItem = { product_id: string; sku: string | null; slug: string; name: string; status: 'available' | 'unavailable'; added_at: string;
  image: { url: string; alt: string } | null; availability: Availability | null; unit_price: Money | null; original_price: Money | null; discount_amount: Money | null };
export type Wishlist = { items: WishlistItem[]; item_count: number; max_items: number };
export function getWishlist(t: Transport): Promise<Wishlist>;                                                // GET /wishlist
export function addToWishlist(t: Transport, productId: string): Promise<Wishlist>;                          // POST /wishlist/items {product_id}
export function removeFromWishlist(t: Transport, productId: string): Promise<Wishlist>;                     // DELETE /wishlist/items/{id}
export function hasProduct(w: Wishlist, productId: string): boolean;                                         // puro
export function wishlistFull(e: ApiError): { max_items: number } | null;                                     // 409 wishlist_full

// lib/api/orders.ts (T-081)  · imports: ApiError, Money, Page, Transport de './http'; CartLineStatus de './cart'
export type { OrderStatus } from './admin-orders';
export type OrderLine = { product_id: string; sku: string; name: string; image: { url: string; alt: string } | null; quantity: number;
  list_price: Money; unit_price: Money; discount_amount: Money; line_total: Money; fulfillment: 'stock' | 'made_to_order'; lead_time_days: number | null };
export type OrderDelivery = { delivery_method: 'shipping' | 'pickup'; recipient_name: string; phone: string; department: string | null; province: string | null;
  district: string | null; address_line: string | null; reference: string | null; pickup_store: { name: string; address: string; hours: string } | null;
  carrier: string | null; tracking_code: string | null; shipped_at: string | null };
export type OrderHistoryEntry = { from_status: OrderStatus | null; status: OrderStatus; at: string; actor: 'customer' | 'admin' | 'system' };
export type OrderSummary = { id: string; number: string; status: OrderStatus; total: Money; item_count: number; created_at: string; expires_at: string | null; estimated_delivery_on: string | null };
export type OrderDetail = OrderSummary & { paid_at: string | null; expires_in_seconds: number | null; subtotal: Money; shipping: Money; lines: OrderLine[];
  delivery: OrderDelivery; refund: { amount: Money; at: string } | null; history: OrderHistoryEntry[]; can_cancel: boolean };
export type DeliveryInput =
  | { delivery_method: 'shipping'; recipient_name: string; phone: string; department: string; province: string; district: string; address_line: string; reference?: string | null }
  | { delivery_method: 'pickup'; recipient_name: string; phone: string };
export function createOrder(t: Transport, idempotencyKey: string, delivery: DeliveryInput): Promise<OrderDetail>;   // POST /orders; la clave debe ser UUID (si no, ApiError 'invalid_request' sin llamar); body {delivery}
export function listOrders(t: Transport, q?: { status?: readonly OrderStatus[]; page?: number; page_size?: number }): Promise<Page<OrderSummary>>;  // GET /orders; `status` repetido (≤ 8); page_size ≤ 50
export function getOrder(t: Transport, orderId: string): Promise<OrderDetail>;                              // GET /orders/{id}
export function cancelOrder(t: Transport, orderId: string): Promise<OrderDetail>;                          // POST /orders/{id}/cancel (sin cuerpo)
export type CheckoutConflict =
  | { code: 'empty_selection' } | { code: 'pickup_unavailable' } | { code: 'idempotency_conflict' } | { code: 'birth_date_required' } | { code: 'underage' }
  | { code: 'checkout_blocked'; issues: { product_id: string; status: CartLineStatus }[] }
  | { code: 'insufficient_stock'; product_ids: string[] } | { code: 'too_many_pending_orders'; max: number };
export function checkoutConflict(e: ApiError): CheckoutConflict | null;                                     // 409 de createOrder
export function notCancellable(e: ApiError): { status: OrderStatus } | null;                                // 409 not_cancellable

// lib/api/payments.ts (T-097) — corrige la firma provisional de payments/STATUS: snake_case y sin `created` (el Transport no expone el 201/200)
export type FailureCode = 'card_declined' | 'insufficient_funds' | 'expired_card' | 'order_expired';
export type PaymentAttempt = { id: string; order_id: string; status: 'approved' | 'rejected'; failure_code: FailureCode | null; amount: Money; card_last4: string; created_at: string };
export type OrderPayments = { order_id: string; can_pay: boolean; attempts_left: number; attempts: PaymentAttempt[] };
export function payOrder(t: Transport, orderId: string, idempotencyKey: string, cardLast4: string): Promise<PaymentAttempt>;
  // POST /payments/orders/{id}/attempts, cabecera Idempotency-Key, cuerpo {card_last4}; valida /^[0-9]{4}$/ y UUID antes de llamar (ApiError 'invalid_request'); NINGUNA función acepta número, vencimiento ni CVC
export function getOrderPayments(t: Transport, orderId: string): Promise<OrderPayments>;                  // GET …/attempts
export type PaymentConflict = { code: 'order_not_payable'; status: OrderStatus } | { code: 'order_already_paid' } | { code: 'too_many_attempts'; max: number } | { code: 'idempotency_key_reused' };
export function paymentConflict(e: ApiError): PaymentConflict | null;                                       // 409
export function gatewayUnavailable(e: ApiError): boolean;                                                   // 503 payment_gateway_unavailable
```

**11.5.4 Cotejo del contrato (frontend-lead, 2026-11-28, OpenAPI del backend en marcha frente a cada SPEC §7).** Sin discrepancias de campos ni de códigos en cart, wishlist, orders (tienda) ni payments: los tipos de 11.5.3 son 1:1 con `CartOut`, `WishlistOut`, `OrderDetailOut`, `OrderPageOut`, `PayOrderIn`, `PaymentAttemptOut` y `OrderPaymentsOut`. Hallazgos que condicionan el diseño: (1) `OrderDetailOut` del cliente **no** trae `user_id`, notas ni `can_transition_to`, y `history[]` solo `from_status`, `status`, `at`, `actor`; (2) `Idempotency-Key` es UUID de 36 caracteres en `POST /orders` y `POST /payments/…` (D-047); (3) `GET /orders?status` admite hasta 8 valores repetidos y `page_size` ≤ 50; (4) el 422 de la entrega llega con `loc ["body","delivery","<shipping|pickup>","<campo>"]` y `type` `value_error` (la regla es del dominio); (5) un pago rechazado es **201 con `status: "rejected"`**, no un error; (6) `OrderSummaryOut` (listado) no trae miniaturas ni líneas (G-10); (7) las respuestas de cart y wishlist **no** traen la colección del reloj (H-09): se pinta `sku`. **Con esto frontend-lead da por aprobado el contrato §7 de cart, wishlist, orders y payments para el frontend**; la firma formal de backend-lead es una formalidad (implementado y auditado por QA).

### 11.6 Cabecera de la tienda, huecos y bloqueos

**Cabecera (pedido del usuario).** Los accesos **ya existen**: `SiteHeader` (T-119, DONE) tiene corazón → `/cuenta/lista-de-deseos`, bolsa → `/carrito`, usuario → `/cuenta` y buscador, con `aria-current`. **Ningún paquete de este plan los toca.** El diseño **no pide contador** (los frames de cabecera no traen carrito ni deseos, VIEWS P-1 y G-7; el recuento «N relojes guardados» está en el título de la lista de deseos y «N modelos» en el título del carrito): el contador es una extensión que costaría dos llamadas por página con sesión y volver `private` el catálogo y la ficha (R-UI-4). Queda como **T-154 (opcional, BACKLOG)** si el usuario lo quiere (D-CP3): `lib/server/counts.ts`, prop `counts` de `SiteHeader` y `Badge kind="count"`; las llamadas fallan en silencio (sin contador) y llevan 2 s de tiempo máximo.

| ID | Hueco | Bloquea | Tratamiento |
|---|---|---|---|
| H-27 | **No existe frame para «Pagar un pedido pendiente»** (D-043 P-5: el pedido ya existe y se retoma desde el detalle o tras un rechazo) | No | Se compone con la sección «Método de pago» de `43:407` (`43:413`/`43:414`), el resumen `43:459` y `Notice`; frontend-lead revisa la captura en 1280 y 375 |
| H-28 | El listado `GET /orders` no trae miniaturas (G-10; Figma `54:375` dibuja hasta 2) | No | **D-CP4 A:** la tarjeta de pedido no lleva miniaturas; B = ampliar `OrderSummaryOut` con `images` (aditivo, backend, `api-contract-review`) |
| H-29 | Figma no dibuja la selección por línea del carrito, el estado por línea ni el precio con promoción (H-10) | No | Diseñados con BRIEF §7 (○): control de selección de 44 px con `aria-checked`, `Notice` por línea, `Price` con tachado |
| H-30 | Los rótulos de los botones de la fila final de la confirmación (`43:550`) no se capturaron | No | «Ver mi pedido» (primario, guía de marca) y «Seguir comprando» (secundario); T-086 puede consultar `43:550` una vez para confirmarlos |
| H-31 | El pedido pendiente no trae la dirección de la boutique antes de crearse (el recojo la muestra en el pedido, `pickup_store`) | No | En `/checkout` el recojo dice «Verás la dirección de la boutique al confirmar»; el detalle y la confirmación la muestran |
| H-32 | Figma dibuja IGV (18 %), «Rastrear envío», «Solicitar devolución», factura y marca de la tarjeta (H-17) | No | Omitidos; «IGV incluido» fijo; el método de pago sale de `getOrderPayments` como «Tarjeta terminada en 4242» (sin marca: el contrato no la trae) |
| H-33 | `/cuenta` no permite volver al checkout tras fijar la fecha de nacimiento (D-045) | No | El aviso enlaza a `/cuenta` y a «Volver al carrito»; no se toca T-129 |

**No hay bloqueos de contrato ni de diseño para ningún paquete.** Lo único que falta antes de delegar es la reserva de IDs (D-CP5).

**T-065 (SPEC de wishlist, IN_REVIEW «falta aprobación»).** No queda **ninguna decisión del usuario**: las cuatro preguntas (P-WISH-1…4) se resolvieron en **D-039** (2026-11-26); el Leader ya aprobó la SPEC (T-066 nació READY «SPEC aprobada por el Leader»; `tasks.md` y `modules.md` §3 la dan por aprobada y el lector compartido ya consta en la excepción (6)); el backend (T-066…T-068) está integrado y auditado por QA. Lo que quedaba era administrativo: (a) el contrato §7, cotejado hoy con el OpenAPI por frontend-lead (11.5.4); (b) la firma formal de backend-lead, que ya implementó y verificó el contrato; (c) cambiar el encabezado de la SPEC a APROBADO y la fila de T-065 a DONE. Esta planificación deja la fila de `wishlist/STATUS.md` en DONE (D-039); el Leader solo corrige el encabezado de `SPEC.md` al integrar.

### 11.7 Paquetes de tarea (PROTOCOL §3)

Todos: RT-1…RT-12 y RT-C1…RT-C11 aplican; skills `frontend-module-implementation`, `modern-web-guidance` y `frontend-design`; `docs/design_ui/BRIEF.md` y `VIEWS.md` (§4.7–§4.12); revisión de frontend-lead con la lista de `DESIGN.md` §9 y captura de Playwright frente al frame (1280) y a 375 (derivada). **Entrega de todos:** `git add <rutas exactas>` sin commit, solo `npm run check`, mensaje propuesto `<tipo>(<ámbito>): <resumen> (T-NNN)`; qa-reviewer verifica y el Leader hace el commit (D-033, D-034). **Pruebas de todos:** las escribe y ejecuta solo qa-reviewer (`npm run check`, `npm run build`, `npm test`, `npm run test:e2e`); lo que cada paquete lista es lo **mínimo obligatorio**. Estado inicial y escalado, en cada uno.

#### Ola 1 — base y clientes de API

### T-151 — Base de servidor y de textos de la compra
- Objetivo: los helpers de servidor, de formulario, los mensajes, el mapa de estados del cliente y la cuenta atrás que usan todas las pantallas existen una sola vez.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF03, RF04, RF05, RNF07 · D-043, D-045, D-047
- Leer: §11.3–§11.5 de este STATUS; `lib/server/{admin,guard,session}.ts`; `lib/admin/{errors,messages,status}.ts`; `pages/cuenta/index.astro` (patrón `POST` + PRG); `middleware.ts`; `islands/form-busy.ts` (estilo de isla).
- Contratos aplicables: ninguno de API (11.5.2).
- Dependencias: T-126 (DONE).
- Puede modificar: `frontend/src/lib/server/store.ts`, `frontend/src/lib/purchase/{form,messages,errors,order-status}.ts`, `frontend/src/islands/countdown.ts`.
- Protegido: todo lo demás; `lib/server/admin.ts` y `lib/admin/**` se importan, no se editan.
- Resultado esperado: las firmas exactas de 11.5.2 (incluida la tabla de textos, palabra por palabra). `ORDER_STATUSES` y `ORDER_STATUS_LABEL` se **reexportan** de `lib/admin/status` (no se duplican).
- Criterios de aceptación:
  - [ ] `checkOrigin` es falso con `Origin` ausente, ajeno o `null`; verdadero solo con el propio.
  - [ ] `readForm` devuelve `null` con cuerpo JSON o vacío y `FormData` con un formulario; no consume el `Request` original.
  - [ ] `pickFields` separa en `extra` toda clave no permitida y todo valor `File`; `intIn('05',1,5)`, `intIn('6',1,5)`, `intIn('1e1',1,20)` y `intIn('',1,5)` → `5`, `null`, `null`, `null`.
  - [ ] `flash` y `flashUuid` solo devuelven valores de la lista o UUID; `parseGroup('x')` → `todos`; `statusesOf('en-proceso')` → `['pagado','en_preparacion']`; `statusesOf('todos')` → `undefined`.
  - [ ] `deliveryFieldErrors` traduce `loc ["body","delivery","shipping","phone"]` a `{ phone: «Escribe un teléfono válido…» }` y no muestra jamás el `msg` del servidor.
  - [ ] `countdownText`: `0` → «Venció», `59` → «Vence en menos de 1 min», `61` → «Vence en 2 min», `3600` → «Vence en 1 h 00 min».
  - [ ] Ningún nombre de constante contiene `key`, `secret`, `password` ni `token` (el hook de commit pasa).
- Firmas públicas: 11.5.2.
- Pruebas obligatorias (qa-reviewer): unitarias de cada función pura con la tabla de entradas hostiles (`//evil`, `/\x`, saltos de línea, UUID con espacios o mayúsculas, claves duplicadas, `File`); `happy-dom` de `initCountdown` con `performance.now` simulado (no usa `Date`); prueba de capas (`lib/purchase` sin `astro:env` ni `lib/server`); `npm run check`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible; `npm test` en `frontend/`.
- Seguridad: nada de lo que entra se devuelve sin validar; los mensajes nunca incluyen datos del cliente ni el `message` del backend.
- Estado inicial: **READY** · Entrega: `feat(ui): base de servidor y textos de la compra (T-151)`.
- IDs reservados: ninguno.
- Escalar si: `lib/admin/status` cambia de forma, o un paquete necesita un texto que no cabe en su propio archivo.

### T-152 — Componentes compartidos de la compra
- Objetivo: `Stepper`, `QuantityStepper`, `OrderSummary`, `OrderLineMini` y `AddressBlock` existen una vez, con datos solo por props.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui · Requisitos: RF03.01–RF03.07, RF04.01, RNF01, RNF07
- Leer: `VIEWS.md` §4.7–§4.9, §4.11 y §5–§6; `BRIEF.md` §7; `components/ui/{Card,Price,DefinitionList,Notice,Icon,IconButton}.astro` y `components/ui/icons.ts` (iconos disponibles: `plus`, `minus`, `check`, `lock`, `trash`); `components/catalog/ProductCard.astro` (imagen sin foto y `no-image`).
- Contratos aplicables: ninguno de API.
- Dependencias: T-117, T-118 (DONE).
- Puede modificar: `frontend/src/components/ui/{Stepper,QuantityStepper}.astro`, `frontend/src/components/cart/{OrderSummary,OrderLineMini}.astro`, `frontend/src/components/orders/AddressBlock.astro`, `frontend/src/pages/dev/purchase.astro` (muestrario solo en desarrollo, 404 en producción como los demás `dev/*`).
- Protegido: el resto de `ui/`, `catalog/`, `layout/`, `admin/`.
- Resultado esperado y firmas (`Money` de `lib/format`):
  - `Stepper` Props `{ steps: readonly string[]; current: number /* 1-based, se acota */; label?: string /* 'Progreso de la compra' */ }`: `<ol>`; cada paso es texto y círculo de 24 px (el estado nunca solo con color: completado con `check`, actual con `aria-current="step"` y amarillo, pendiente en contorno); Figma `43:297`, `43:386`.
  - `QuantityStepper` Props `{ quantity: number; max: number; min?: number /* 1 */; label: string /* «Cantidad de {nombre}» */ }`: `<div role="group" aria-label={label}>` con `<button type="submit" name="quantity" value={quantity-1}>` («Disminuir cantidad»), `<output>{quantity}</output>` y `<button type="submit" name="quantity" value={quantity+1}>` («Aumentar cantidad»). **No tiene `<form>` propio** (lo pone quien lo usa). `-` deshabilitado con `quantity <= min`; `+` con `quantity >= max`; botones de 44 × 44.
  - `OrderSummary` Props `{ title?: string /* 'Resumen del pedido' */; rows: readonly { label: string; value: string | Money }[]; total: Money; totalLabel?: string /* 'Total' */; note?: string; headingLevel?: 2 | 3 }` y slots `cta` y `foot`; `Money` se pinta con `formatMoney`; Figma `43:339`, `43:459`, `54:547`.
  - `OrderLineMini` Props `{ name: string; image: { url: string; alt: string } | null; quantity: number; total?: Money | null; size?: 50 | 60 | 96; detail?: string | null; href?: string }`; sin imagen, bloque del token con `role="img"` y «Sin imagen de {name}»; `width`/`height` explícitos; Figma `43:538`, `54:516`.
  - `AddressBlock` Props `{ title?: string /* 'Entrega' */; method: 'shipping' | 'pickup'; recipient: string; phone: string; address?: readonly string[]; reference?: string | null; store?: { name: string; address: string; hours: string } | null }`: `DefinitionList` con «Método» («Envío a domicilio» / «Recojo en tienda»), destinatario, teléfono y dirección o tienda; Figma `43:523`, `54:562`.
- Criterios de aceptación:
  - [ ] Ningún componente importa de `lib/server` ni hace `fetch`; sin `#hex`, `rgb()` ni `px` de tipografía fuera de tokens.
  - [ ] Un nombre de 120 caracteres sin espacios no desborda a 360 px (`min-inline-size: 0`, `overflow-wrap: anywhere`).
  - [ ] `QuantityStepper` con `quantity = 1` deshabilita «Disminuir»; con `quantity = max`, «Aumentar»; con `max = 0` ambos.
  - [ ] `OrderSummary` con 3 filas y `total`: una sola `h2`/`h3`, los importes con el formato de `formatMoney`, el slot `cta` al final.
  - [ ] Foco visible de 2 px, contraste AA (el amarillo solo como relleno con texto `ink`).
- Pruebas obligatorias (qa-reviewer): Container API de los cinco (props, estados límite, texto largo, sin imagen); axe sobre `dev/purchase` a 1280 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): nodos `43:297`, `43:386`, `43:339`, `43:459`, `43:538`, `54:516`, `43:523`, `54:562`; reutiliza `Card`, `Price`, `DefinitionList`, `Icon`.
- Revisión manual (el usuario): `http://localhost:4321/dev/purchase` (solo desarrollo).
- Seguridad: texto del servidor (nombres, direcciones) siempre como texto, nunca `set:html` (RT-5).
- Estado inicial: **READY** · Entrega: `feat(ui): componentes compartidos de la compra (T-152)`.
- IDs reservados: ninguno.
- Escalar si: hace falta un icono que `icons.ts` no tiene (se pide a frontend-lead; no se edita ese archivo aquí).

### T-061 — Clientes de API de cart y wishlist
- Objetivo: `lib/api/cart.ts` y `lib/api/wishlist.ts` con tipos 1:1 con el OpenAPI, errores 409 tipados y validación de la forma de la respuesta.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: cart y wishlist (frontend) · Requisitos: RF03.01–RF03.07, RF10.01–RF10.04
- Leer: 11.5.3; `cart/SPEC.md` §7 y `wishlist/SPEC.md` §7; `lib/api/{http,catalog,identity}.ts` (patrón y `Availability`).
- Contratos aplicables: `GET /cart`, `POST /cart/items`, `PATCH|DELETE /cart/items/{product_id}`, `GET /wishlist`, `POST /wishlist/items`, `DELETE /wishlist/items/{product_id}` (cotejado, 11.5.4).
- Dependencias: T-120 (DONE).
- Puede modificar: `frontend/src/lib/api/cart.ts`, `frontend/src/lib/api/wishlist.ts`.
- Protegido: el resto de `lib/api/` y de `frontend/src/**`.
- Resultado esperado: las firmas de 11.5.3. Cada función valida la forma (arreglos y números, `total.currency === 'PEN'`, `status` dentro de la unión) y lanza `ApiError(0, 'invalid_response', …)` si no coincide. `updateCartItem` sin ningún campo lanza `ApiError(0, 'invalid_request', …)` sin llamar. El cuerpo de cada escritura se arma con lista cerrada (`product_id`, `quantity`, `selected`): nunca viaja otra clave, ni precios, ni `user_id`. `productId` se codifica en la ruta (`encodeURIComponent`).
- Criterios de aceptación:
  - [ ] Cada ruta usa método, ruta y cuerpo exactos; `addToCart(t, id)` envía `{product_id, quantity: 1}`.
  - [ ] `cartConflict` distingue `quantity_limit`, `out_of_stock`, `insufficient_stock` (con `max_quantity`) y `cart_full` (con `max_lines`); devuelve `null` con 401, 404, 422 y 5xx.
  - [ ] `wishlistFull` devuelve `{max_items}` solo con 409 `wishlist_full`.
  - [ ] Una respuesta con `items` ausente, un `status` desconocido o un importe no numérico → `invalid_response`.
  - [ ] `npm run check` limpio, sin `any`.
- Firmas públicas: 11.5.3 (`getCart`, `addToCart`, `updateCartItem`, `removeFromCart`, `cartConflict`, `getWishlist`, `addToWishlist`, `removeFromWishlist`, `hasProduct`, `wishlistFull`).
- Pruebas obligatorias (qa-reviewer, `frontend/tests/lib/`): cada función con `Transport` simulado (método, ruta, cuerpo, consulta); tabla de 409 y de formas inválidas; que ninguna escritura incluya claves ajenas; `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible; se ejerce en T-060, T-062 y T-069.
- Seguridad: sin importes ni identificadores de usuario en los cuerpos (RN-09, RN-10); sin registro de respuestas.
- Estado inicial: **READY** · Entrega: `feat(ui): clientes de API de carrito y lista de deseos (T-061)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI vivo difiere de 11.5.3.

### T-081 — Cliente de API de orders de la tienda
- Objetivo: `lib/api/orders.ts` con tipos exactos del cliente final y los 409 tipados; **no** incluye la administración (ya está en `admin-orders.ts`, T-144).
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend) · Requisitos: RF04, RF11.01, RF12 · D-047
- Leer: 11.5.3; `orders/SPEC.md` §7; `lib/api/{http,admin-orders}.ts`.
- Contratos aplicables: `POST /orders`, `GET /orders`, `GET /orders/{id}`, `POST /orders/{id}/cancel` (cotejado, 11.5.4).
- Dependencias: T-120 (DONE).
- Puede modificar: `frontend/src/lib/api/orders.ts`.
- Protegido: `admin-orders.ts` y el resto de `lib/api/`; `backend/**`.
- Resultado esperado: las firmas de 11.5.3. `OrderStatus` se reexporta de `admin-orders` (un solo tipo). `createOrder` exige que `idempotencyKey` sea UUID (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`) y lo pasa en `Idempotency-Key`; el cuerpo es `{delivery}` armado con lista cerrada por modalidad (en `pickup` no viaja ningún campo de dirección). `listOrders` envía `status` repetido. Valida la forma de cada respuesta (RT-C5).
- Criterios de aceptación:
  - [ ] `createOrder` con clave no UUID lanza `ApiError` `invalid_request` sin llamar; con `pickup` el cuerpo tiene solo `delivery_method`, `recipient_name` y `phone`.
  - [ ] `listOrders(t, {status: ['pagado','en_preparacion'], page: 2})` pide `?page=2&status=pagado&status=en_preparacion` (orden estable de `toQueryString`).
  - [ ] `checkoutConflict` distingue los 8 códigos de 11.5.3 con sus `details`; `notCancellable` devuelve `{status}`; ambos `null` con otros errores.
  - [ ] Una respuesta sin `lines`, con `delivery` nulo o con un `status` fuera de los 8 → `invalid_response`.
- Firmas públicas: 11.5.3 (`createOrder`, `listOrders`, `getOrder`, `cancelOrder`, `checkoutConflict`, `notCancellable`, tipos).
- Pruebas obligatorias (qa-reviewer): cada función con `Transport` simulado; tabla de 409 y 422 (`details` con `loc`); formas inválidas; `npm run check`; `npm run build`.
- Diseño (frontend): no aplica. Revisión manual (el usuario): ninguna visible.
- Seguridad: nunca importes ni `user_id` en las solicitudes (RN-09, RN-10); sin registro de la dirección.
- Estado inicial: **READY** (contrato cotejado, 11.5.4) · Entrega: `feat(ui): cliente de API de pedidos de la tienda (T-081)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI vivo difiere de 11.5.3.

### T-097 — Cliente de API de payments
- Objetivo: `lib/api/payments.ts` que solo sabe enviar los 4 últimos dígitos.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: payments (frontend) · Requisitos: RF05.01, RF05.02, RF05.04 · D-041 P-4, D-043 P-1, D-047
- Leer: 11.3 (CP-2), 11.5.3; `payments/SPEC.md` §7; `lib/api/{http,orders}.ts`.
- Contratos aplicables: `POST /payments/orders/{order_id}/attempts` y `GET /payments/orders/{order_id}/attempts` (cotejado, 11.5.4).
- Dependencias: T-120 (DONE); `OrderStatus` viene de `admin-orders` (ya existe, sin esperar a T-081).
- Puede modificar: `frontend/src/lib/api/payments.ts`.
- Protegido: el resto de `lib/api/`; `backend/**`.
- Resultado esperado: las firmas de 11.5.3, que **sustituyen** a las provisionales de `payments/STATUS.md` (camelCase y `created`). `payOrder` valida `cardLast4` (`/^[0-9]{4}$/`) y `idempotencyKey` (UUID) y el cuerpo es exactamente `{ card_last4 }`; el `orderId` se valida como UUID y se codifica. **Ninguna función, tipo ni parámetro recibe número de tarjeta, vencimiento o CVC.**
- Criterios de aceptación:
  - [ ] `payOrder(t, id, uuid, '4242')` → `POST`, ruta, cabecera `Idempotency-Key` y cuerpo `{card_last4:'4242'}` y nada más; con `'42424242'`, `'abcd'` o clave no UUID lanza `ApiError` `invalid_request` sin llamar.
  - [ ] Un intento `rejected` es un resultado (no una excepción): `failure_code` ∈ la unión; `approved` trae `failure_code: null`.
  - [ ] `paymentConflict` distingue `order_not_payable` (con `status`), `order_already_paid`, `too_many_attempts` (con `max`) e `idempotency_key_reused`; `gatewayUnavailable` es verdadero solo con 503 `payment_gateway_unavailable`.
  - [ ] Formas inválidas (`attempts` ausente, `attempts_left` no numérico) → `invalid_response`.
  - [ ] `grep -n "card_number\|cvc\|cvv\|expiry" frontend/src/lib/api/payments.ts` sale vacío.
- Firmas públicas: 11.5.3 (`payOrder`, `getOrderPayments`, `paymentConflict`, `gatewayUnavailable`, tipos).
- Pruebas obligatorias (qa-reviewer): `Transport` simulado por función y por error; **que el cuerpo enviado tenga solo `card_last4`** y que la función no acepte otros parámetros (prueba de tipos con `// @ts-expect-error`); `npm run check`; `npm run build`.
- Diseño (frontend): no aplica. Revisión manual (el usuario): ninguna visible; se ejerce en T-098.
- Seguridad: CA-PAYMENTS-17 empieza aquí: el único dato de tarjeta que existe para la capa de red son 4 dígitos.
- Estado inicial: **READY** · Entrega: `feat(ui): cliente de API de pagos con solo los 4 últimos dígitos (T-097)`.
- IDs reservados: ninguno.
- Escalar si: el contrato cambia o el OpenAPI vivo difiere de 11.5.3.

#### Ola 2 — pantallas (disjuntas entre sí)

### T-060 — Carrito `/carrito`
- Objetivo: el cliente ve y edita su carrito (cantidad, selección, quitar) y pasa al pago solo cuando el servidor lo permite (`can_checkout`).
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: cart (frontend) · Requisitos: RF03.01–RF03.07, RF09.02, RN-05 · D-014, D-037, D-038
- Leer: §11.3 (CP-1, CP-6), 11.4, 11.5; `VIEWS.md` §4.7 y H-09, H-10, H-13, H-21; `cart/SPEC.md` §3 (UC-CART-01…05) y §7; `pages/cuenta/index.astro` (patrón PRG); `components/ui/{Price,Availability,Notice,EmptyState,Button,TextLink,Card}.astro`; T-151 y T-152.
- Contratos aplicables: `GET /cart`, `PATCH|DELETE /cart/items/{product_id}` (T-061).
- Dependencias: T-061, T-151, T-152.
- Puede modificar: `frontend/src/pages/carrito/index.astro`, `frontend/src/components/cart/CartLine.astro`, `frontend/src/lib/purchase/cart-form.ts`.
- Protegido: `components/cart/{OrderSummary,OrderLineMini}.astro` (T-152), `lib/api/**`, `lib/purchase/{form,messages,errors,order-status}.ts`, `lib/server/**`, `SiteHeader`, `ProductCard`, `[slug].astro`.
- Resultado esperado:
  - `pages/carrito/index.astro` (`GET|POST /carrito`): `h1` «Tu carrito» con «N relojes · M seleccionados» (cifras `item_count` y `selected_count` del servidor); `Stepper` (`CHECKOUT_STEPS`, paso 1); lista `<ul>` de `CartLine`; enlace «← Seguir comprando» a `/relojes`; `OrderSummary` (filas «Subtotal» = `total`, «Envío» = «Gratuito», «IGV» = «Incluido»; total = `total`; slot `cta`: `Button href="/checkout"` «Ir al pago», `disabled` si `!can_checkout`, y una línea de ayuda: sin selección «Selecciona al menos un reloj.», con selección bloqueada «Hay relojes seleccionados que no se pueden comprar.»; `foot`: «Pago 100 % seguro y protegido» con `lock`).
  - `CartLine` (un `<li id="linea-{product_id}" tabindex="-1">` con su propio `<form method="post">` y campos ocultos `_action` y `product_id`): control de selección (botón de envío `role="checkbox"` y `aria-checked`, 44 × 44, `name="selected"` y `value` el estado contrario, etiqueta «Incluir {name} en el pedido»); imagen de 140 × 140 con enlace a `/relojes/{slug}` (sin imagen: bloque del token); nombre; «Ref. {sku}» (H-09); `Availability` (en `on_request`: «Bajo pedido · entrega estimada en N días»); `Price` con `unit_price`, `original_price` y `discount_amount`; `QuantityStepper` (`max` = `max_quantity`); «Subtotal» de la línea; botón-enlace «Quitar» (`_action=remove`); por `status`, un `Notice` de la línea: `insufficient_stock` «Solo quedan {max_quantity} unidades. Ajusta la cantidad o quítalo.», `out_of_stock` «Agotado por ahora. Quítalo o desmárcalo para continuar.», `unavailable` «Este reloj ya no está disponible.» (sin precio, sin cantidad: solo «Quitar»). Una línea `unavailable` o `out_of_stock` no tiene `QuantityStepper`.
  - `lib/purchase/cart-form.ts` (puro): `parseCartAction(data: FormData): CartAction | { error: 'invalid' }` con `CartAction = { kind: 'qty'; productId: string; quantity: number } | { kind: 'select'; productId: string; selected: boolean } | { kind: 'remove'; productId: string }`. Claves permitidas: `qty` → `_action`, `product_id`, `quantity` (entero 1…5); `select` → `_action`, `product_id`, `selected` (`'true'|'false'`); `remove` → `_action`, `product_id`.
  - `POST`: RT-C1…C4; acción → `updateCartItem` o `removeFromCart` con `apiFor(locals)`; éxito → `seeOther('/carrito#linea-<id>')` (`remove` → `/carrito`); 404 de la línea → como éxito; 409 → la misma página con 409 y `Notice` `warning` con `cartConflictMessage`; 422 → `MSG_ACTION_INVALID`; forma inválida → 400 sin llamar.
  - Consulta `?agregado=<uuid>`: `Notice` de éxito `role="status"` «Añadimos {name} a tu carrito.» si la línea existe; `?recompra=<n>-<m>`: «Añadimos {n} de {m} relojes de tu pedido anterior; el resto ya no está disponible o supera el máximo.».
  - Estados: error (503, `Notice` con «Reintentar»), vacío (`EmptyState` «Tu carrito está vacío» + `Button` «Ver relojes»), éxito, línea con aviso. «Cargando» lo cubre el HTML en streaming (RT-3).
- Criterios de aceptación:
  - [ ] Sin sesión, `GET` y `POST /carrito` → 302 a `/ingresar?next=%2Fcarrito`; respuestas `private, no-store`.
  - [ ] Cambiar cantidad, marcar/desmarcar y quitar funcionan **sin JavaScript** y devuelven 303 con ancla a la línea; el total, `can_checkout` y los subtotales son siempre los del servidor (la página no suma nada).
  - [ ] «Ir al pago» está deshabilitado (sin `href`, `aria-disabled`) con `can_checkout = false`; con `true` lleva a `/checkout`.
  - [ ] Un 409 `insufficient_stock` pinta «Solo quedan N unidades disponibles.» y la cantidad no cambia; una cantidad fuera de 1…5 o un campo extra → 400 sin llamar a la API.
  - [ ] `Origin` ajeno → 403; cuerpo JSON → 415.
  - [ ] 360 px sin desplazamiento horizontal con un nombre de 120 caracteres; WCAG 2.2 AA (axe) con líneas en cada `status`.
- Firmas públicas: `parseCartAction`; props de `CartLine` `{ line: CartItem; error?: string }`; ruta `GET|POST /carrito` con `_action` ∈ `qty|select|remove`.
- Pruebas obligatorias (qa-reviewer): unitarias de `parseCartAction` (tabla hostil); Container API de `CartLine` (cada `status`, con y sin promoción, `on_request`, sin imagen, nombre largo); página con `fetch` simulado (vacío, 503, 409, 404 de línea, 422, `invalid_response`, redirección); E2E con cliente real (`createQaUser`, `makeAdult`, `pickStockProduct`): añadir por API → editar cantidad, desmarcar y marcar, ver bajar y subir el total, quitar, vacío; un artículo con stock 0 (administrador) bloquea «Ir al pago»; sin JavaScript; axe a 1280 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `43:285` (página), `43:297` (stepper), `43:306`/`43:311` (líneas), `43:339` (resumen); `PageTitle` `54:347` como referencia de título. Reutiliza `Stepper`, `QuantityStepper`, `OrderSummary` (T-152), `Price`, `Availability`, `Notice`, `EmptyState`, `Button`. H-10 y H-21 (traducir `Retirer`, `Sous-total`, `Offerte`).
- Revisión manual (el usuario): `http://localhost:4321/carrito` con un cliente: cambiar cantidades, desmarcar uno y ver bajar el total, quitar, ver el aviso de un reloj agotado.
- Seguridad: el servidor decide importes, estados y topes; el formulario solo manda `product_id`, `quantity` o `selected`; sin `console`; `Origin` comprobado.
- Estado inicial: READY al integrar la ola 1 · Entrega: `feat(ui): pantalla del carrito (T-060)`.
- IDs reservados: ninguno.
- Escalar si: Figma o el contrato exigen un dato que el carrito no trae (colección: H-09), o el control de selección no cabe en `Checkbox`/`Button` sin un componente nuevo fuera de este paquete.

### T-069 — Lista de deseos `/cuenta/lista-de-deseos`
- Objetivo: el cliente ve sus relojes guardados, los quita o los pasa al carrito.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: wishlist (frontend) · Requisitos: RF10.01–RF10.04, RN-03 · D-039, D-CP2
- Leer: §11.3, 11.4, 11.5; `VIEWS.md` §4.12 y H-09, H-22; `wishlist/SPEC.md` §3, §7; `pages/cuenta/index.astro`; `components/catalog/ProductCard.astro` (variante `wishlist`, por qué no se reutiliza); T-151.
- Contratos aplicables: `GET /wishlist`, `DELETE /wishlist/items/{id}` (T-061) y `POST /cart/items` (`addToCart`, T-061).
- Dependencias: T-061, T-151.
- Puede modificar: `frontend/src/pages/cuenta/lista-de-deseos.astro`, `frontend/src/components/wishlist/WishlistCard.astro`, `frontend/src/lib/purchase/wishlist-form.ts`.
- Protegido: `ProductCard`, `ProductGrid`, `lib/api/**`, `lib/purchase/{form,messages,errors,order-status}.ts`, `cuenta/index.astro`.
- Resultado esperado:
  - **Reutilización:** `ProductCard` variante `wishlist` exige `ProductSummary` (colección, movimiento, material, diámetro) y el contrato de deseos no los trae (H-09); mapearlo exigiría datos inventados. Se crea `WishlistCard` con `Card`, `Price`, `Availability`, `Button` e `IconButton` (matriz de VIEWS §6 actualizada).
  - Página: `PageTitle` centrado con `kicker` «Mi cuenta», `h1` «Lista de deseos» y `Badge kind="count"` «N relojes guardados» (`item_count`; con aviso «Tope de {max_items}» solo si `item_count >= max_items`); rejilla de 3 columnas desde 1280, 2 desde 800 y 1 debajo (`ul`).
  - `WishlistCard` Props `{ item: WishlistItem; error?: string }`: imagen 320 × 400 con corazón relleno arriba a la derecha (`IconButton` `pressed`, `_action=remove`, «Quitar de la lista de deseos»), nombre con enlace a `/relojes/{slug}`, «Ref. {sku}», `Availability`, `Price`, botón «Descubrir» (enlace a la ficha) y «Mover al carrito» (`_action=to-cart`; deshabilitado con `out_of_stock`). `status = unavailable`: tarjeta atenuada solo con nombre, «Ya no está disponible» y «Quitar» (sin precio, imagen ni «Mover al carrito»).
  - `lib/purchase/wishlist-form.ts` (puro): `parseWishlistAction(data): { kind: 'remove' | 'to-cart'; productId: string } | { error: 'invalid' }`; claves permitidas `_action`, `product_id`.
  - `POST`: `remove` → `removeFromWishlist` → 303 `/cuenta/lista-de-deseos?quitado=1`; `to-cart` → `addToCart(api, id, 1)` y, **solo si tuvo éxito**, `removeFromWishlist` (mover, D-CP2 A; si falla el quitar, igualmente 303) → 303 `/carrito?agregado=<id>`; 409 de cart → la misma página con `cartConflictMessage` en la tarjeta (409); 422 de cart (el reloj ya no está publicado) → la misma página con 422 y «Este reloj ya no está disponible.»; 404/422 en `remove` → como éxito.
  - Consulta `?quitado=1`: `Notice` `role="status"` «Quitamos el reloj de tu lista.».
  - Estados: vacío (`EmptyState` «Aún no guardas relojes» + «Ver relojes»), error 503 con «Reintentar», éxito, `unavailable`. **No** se dibuja «También te gustarán» (`40:753`, H-09, D-041 P-2).
- Criterios de aceptación:
  - [ ] Sin sesión → 302 a `/ingresar?next=%2Fcuenta%2Flista-de-deseos`; `private, no-store`.
  - [ ] Quitar y «Mover al carrito» funcionan sin JavaScript; tras mover, el reloj está en `/carrito` y ya no en la lista.
  - [ ] Un reloj despublicado sigue en la lista como `unavailable` y se puede quitar.
  - [ ] El precio es el del servidor con el original tachado si hay `original_price`; ningún importe se calcula.
  - [ ] `product_id` no UUID, `_action` desconocida o clave extra → 400 sin llamar; `Origin` ajeno → 403; 415 con cuerpo no formulario.
  - [ ] 360 px sin desplazamiento horizontal; axe a 1280 y 375.
- Firmas públicas: `parseWishlistAction`; `WishlistCard` Props `{ item: WishlistItem; error?: string }`; ruta `GET|POST /cuenta/lista-de-deseos` con `_action` ∈ `remove|to-cart`.
- Pruebas obligatorias (qa-reviewer): unitarias de `parseWishlistAction`; Container API de `WishlistCard` (disponible, agotado, bajo pedido, con promoción, `unavailable`, sin imagen); página con `fetch` simulado (vacío, 503, 409 de cart, 422, el quitar fallido tras añadir); E2E con cliente real: añadir por API → ver → «Mover al carrito» → carrito → lista vacía; un administrador despublica → `unavailable`; sin JavaScript; axe; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `40:686`, `40:699` (cabecera y `Counter Badge`), `40:704`/`40:706` (rejilla y tarjeta); `40:753` omitido. H-22: imágenes del contrato, no las de cócteles.
- Revisión manual (el usuario): `/cuenta/lista-de-deseos` con 2 relojes guardados (desde la ficha, tras T-062, o por `/docs`): mover uno al carrito, quitar el otro, despublicar uno desde el panel.
- Seguridad: la lista es la de la sesión (sin `user_id`); `Origin` comprobado; textos del servidor como texto.
- Estado inicial: READY al integrar la ola 1 · Entrega: `feat(ui): pantalla de la lista de deseos (T-069)`.
- IDs reservados: ninguno.
- Escalar si: el usuario decide D-CP2 = B (solo añadir, sin quitar).

### T-098 — Pantalla de pago `/checkout/pago/[order_id]`, `PaymentFields` y script de tarjeta
- Objetivo: el cliente paga un pedido pendiente con el formulario de tarjeta del diseño; del navegador solo salen los 4 últimos dígitos.
- Responsable: frontend-dev (pruebas: qa-reviewer, seguridad a fondo) · Módulo: payments (frontend, área `checkout`) · Requisitos: RF05.01, RF05.02, RF05.04, RNF02 · D-041 P-4, D-043, D-047
- Leer: §11.3 (CP-2, CP-3, CP-4), 11.4 (RT-C11), 11.5; `payments/SPEC.md` §3, §4 (R7, R9), §7 («Consumo desde la interfaz») y §10 (CA-PAYMENTS-17); `VIEWS.md` §4.8 y H-12, H-27; `components/ui/Field.astro`; `pages/cuenta/index.astro`; `islands/{form-busy,password-toggle}.ts`; T-097, T-151, T-152.
- Contratos aplicables: `GET /orders/{id}` (`getOrder`, T-081) y `GET` y `POST /payments/orders/{id}/attempts` (T-097).
- Dependencias: T-081 (`getOrder`), T-097, T-151, T-152.
- Puede modificar: `frontend/src/pages/checkout/pago/[order_id].astro`, `frontend/src/components/checkout/PaymentFields.astro`, `frontend/src/islands/card-fields.ts`, `frontend/src/lib/purchase/card.ts`, `frontend/src/components/ui/Field.astro` (**solo** hacer `name` opcional: cambio de tipo aditivo; los usos existentes no cambian).
- Protegido: el resto de `ui/`, `components/checkout/DeliveryFields.astro` y `pages/checkout/index.astro` (T-082), `lib/api/**`, `lib/purchase/{form,messages,errors,order-status}.ts`.
- Resultado esperado:
  - `lib/purchase/card.ts` (puro, sin DOM): `digitsOf(raw)`, `luhnValid(pan)`, `cardLast4(pan): string | null` (13–19 dígitos y Luhn), `parseExpiry(raw, now?): { ok: true } | { ok: false; reason: 'format' | 'past' }` (`MM/AA` o `MM/AAAA`; vigente hasta el fin del mes), `cvcValid(raw)` (3 o 4 dígitos), `formatPan(raw)` (grupos de 4), `validateCard({number, expiry, cvc}, now?): { ok: true; last4: string } | { ok: false; field: 'number' | 'expiry' | 'cvc'; message: string }` (mensajes `MSG_CARD_*`).
  - `components/checkout/PaymentFields.astro` Props `{ errors?: { number?: string; expiry?: string; cvc?: string }; showDemo?: boolean /* true */ }`: `<fieldset>` «Método de pago» con tres `Field` **sin `name` ni `form`** (`data-card="number|expiry|cvc"`, `autocomplete` `cc-number|cc-exp|cc-csc`, `inputmode="numeric"`, `spellcheck="false"`, `autocapitalize="off"`, `maxlength` 23, 7 y 4), un `<input type="hidden" name="card_last4" value="">`, un `<noscript>` con `MSG_CARD_REQUIRED`, y `Notice info` «Pago de demostración» (`MSG_DEMO_PAYMENT` y `DEMO_CARDS`) cuando `showDemo`. El `<form>` lo pone la página.
  - `islands/card-fields.ts`: `initCardFields(root?)` sobre `form[data-card-form]`; en `submit` llama a `validateCard` con los valores de los tres campos: si es inválido, `preventDefault`, muestra el error en el campo (`aria-describedby`, `role="alert"` en el resumen) y enfoca el primero con error; si es válido, escribe `last4` en `card_last4` y **vacía los tres campos** antes de que el navegador envíe. Mientras se escribe, agrupa el número y pone la barra del vencimiento. Sin `fetch`, sin `console`, sin almacenamiento, sin eventos de analítica; se vacían también en `pagehide`.
  - `pages/checkout/pago/[order_id].astro` (`GET|POST`): `isUuid` o `rewrite('/404')`; `getOrder` + `getOrderPayments`; 404 del pedido → `/404` (mismo para ajeno e inexistente). Según el pedido: `pagado` o posterior → 303 a `/checkout/confirmacion/{id}`; `cancelado`/`expirado` → `Notice` con enlaces a `/cuenta/pedidos/{id}` y `/relojes`; `pendiente_pago` → `h1` «Pagar pedido {number}», `Stepper` (paso 2), `OrderLineMini` por línea, `OrderSummary` (subtotal, envío, total del servidor, «IGV incluido»), cuenta atrás (`<time data-countdown data-seconds={expires_in_seconds}>`), «Te quedan {attempts_left} intentos», `PaymentFields`, `pay_key` oculto (`newKey()`, o el recibido si es UUID) y `Button` «Pagar {formatMoney(total)}» con `form-busy`. Con `can_pay = false` y `attempts_left = 0`: `Notice` `paymentConflictMessage(too_many_attempts)` sin formulario y enlace al detalle. `?motivo=` (lista blanca) abre un `Notice error` `role="alert"` con `paymentFailureMessage`.
  - `POST` (`_action=pay`; claves permitidas `_action`, `pay_key`, `card_last4` — **cualquier otra → 400, sin llamar a la API**): `card_last4` debe cumplir `^[0-9]{4}$` (si no, 422 con `MSG_CARD_REQUIRED`, sin llamar); `payOrder`. `approved` → 303 `/checkout/confirmacion/{id}`; `rejected` → 303 `/checkout/pago/{id}?motivo=<failure_code>` (con clave nueva al renderizar); 503 `payment_gateway_unavailable` → 303 `?motivo=gateway_unavailable`; 409 `order_already_paid` → 303 a la confirmación; 409 `order_not_payable` → 303 a `/cuenta/pedidos/{id}`; 409 `too_many_attempts` → 303 a la propia pantalla (muestra el aviso); otro 5xx/red → misma página con 503 y la misma `pay_key`.
- Criterios de aceptación:
  - [ ] **CA-PAYMENTS-17 (RT-C11):** ninguna petición del navegador contiene el número, el vencimiento ni el CVC; los 3 campos no tienen `name` ni se envían sin JavaScript; el cuerpo del `POST` es exactamente `_action`, `pay_key`, `card_last4`.
  - [ ] Con `4242 4242 4242 4242` → aprobado y confirmación; con `4000 0000 0000 0002` → vuelve a la pantalla con «Tu tarjeta fue rechazada…» y «Te quedan 4 intentos»; `9995`, `0069` y `0119` muestran su texto; al quinto rechazo desaparece el formulario.
  - [ ] Doble clic y reintento con el mismo formulario envían la misma `pay_key` (un solo intento en el backend).
  - [ ] Número con Luhn inválido, vencimiento pasado o CVC de 2 dígitos no envían nada y enfocan el campo.
  - [ ] Pedido ajeno o inexistente → 404 idéntico; sin sesión → 302 al ingreso; `Origin` ajeno → 403; cuerpo JSON → 415.
  - [ ] Tras enviar y volver atrás, los tres campos están vacíos.
  - [ ] 360 px sin desplazamiento horizontal; axe a 1280 y 375 con error en cada campo.
- Firmas públicas: `cardLast4`, `luhnValid`, `parseExpiry`, `cvcValid`, `validateCard`, `formatPan`, `digitsOf`; `PaymentFields` Props `{ errors?; showDemo? }`; `initCardFields(root?)`; ruta `GET|POST /checkout/pago/[order_id]` con `_action=pay`.
- Pruebas obligatorias (qa-reviewer; seguridad a fondo): unitarias de `card.ts` (tarjetas de prueba `4242…4242`, `4000…0002`, `…9995`, `…0069`, `…0119`, todas con Luhn válido; números de 12 y 20 dígitos; vencimientos del mes actual y pasado; CVC); Container API de `PaymentFields` (RT-C11, sin `name`); `happy-dom` de `initCardFields` (valida, escribe `card_last4`, vacía, no envía con error, sin `fetch`); página con `fetch` simulado (cada rama de `payOrder`, el 400 por clave extra con `fetch` sin llamar, `console` espiado sin llamadas); **E2E con interceptación de red de todo el tráfico (RT-C11)**, con y sin JavaScript, doble clic, atrás del navegador, `localStorage`/`sessionStorage`/cookies; pedido sembrado por API (`placeOrder(…, {pay:false})`); aislamiento entre dos clientes; axe; `npm run check`; `npm run build`.
- Diseño (frontend): sección «Método de pago» de Figma `43:407` (`43:413`, `43:414` campos; Geist en los campos, BRIEF §3) y resumen `43:459`; sin frame propio (H-27). Reutiliza `Field`, `Notice`, `Button`, `Stepper`, `OrderSummary`, `OrderLineMini`.
- Revisión manual (el usuario): crear un pedido pendiente (T-082 o `/docs`) y abrir `/checkout/pago/{id}`: pagar con `4242 4242 4242 4242` (aprobado) y con `4000 0000 0000 0002` (rechazado, ver el mensaje y reintentar); abrir DevTools → Network y comprobar que el `POST` solo lleva `card_last4`.
- Seguridad: es el paquete de seguridad del pago en la interfaz: RT-C11 y RT-C10 al pie de la letra; cero `console`, cero almacenamiento, cero analítica sobre los campos; el servidor rechaza lo inesperado.
- Estado inicial: READY al integrar la ola 1 · Entrega: `feat(ui): pantalla de pago simulado sin datos de tarjeta en el servidor (T-098)`.
- IDs reservados: ninguno.
- Escalar si: el diseño exige enviar más datos de la tarjeta, o `Field` no admite `name` opcional sin cambiar su marcado.

### T-083 — Mis pedidos `/cuenta/pedidos`
- Objetivo: el cliente ve su historial, lo filtra por estado y llega a cada pedido o a «Pagar».
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend, área `account`) · Requisitos: RF11.01, RF12.01 · D-041 P-6, P-7
- Leer: §11.3 (CP-7), 11.4, 11.5; `VIEWS.md` §4.10 y H-14, H-16, H-26; `orders/SPEC.md` §7 (`OrderPageOut`); `pages/admin/pedidos/index.astro` y `lib/admin/order-query.ts` (patrón de consulta con lista cerrada); `components/ui/{Chip,Badge,Pagination,Breadcrumb,EmptyState}.astro`; T-081, T-151, T-152.
- Contratos aplicables: `GET /orders?status&page&page_size` (T-081).
- Dependencias: T-081, T-151, T-152.
- Puede modificar: `frontend/src/pages/cuenta/pedidos/index.astro`, `frontend/src/components/orders/{OrderCard,OrderFilters}.astro`, `frontend/src/lib/purchase/order-query.ts`.
- Protegido: `pages/cuenta/pedidos/[order_id].astro` y `OrderProgress` (T-087), `ui/**`, `lib/api/**`, `AddressBlock` (T-152).
- Resultado esperado:
  - `lib/purchase/order-query.ts` (puro): `parseOrderListQuery(sp: URLSearchParams): { group: OrderGroup; page: number }` (lista blanca: `estado` por `parseGroup`, `page` entero 1…1000, `page_size` fijo 10; todo lo demás se ignora) y `orderListHref(q: { group: OrderGroup; page: number }): string` (alfabético, sin `estado=todos` ni `page=1`).
  - Página: `Breadcrumb` (Inicio › Mi cuenta › Mis pedidos), `h1` «Mis pedidos», descripción «Historial completo de tus compras en Valmont.»; `OrderFilters` (`Chip`s como enlaces, `aria-current` en el activo, un `nav aria-label="Filtrar pedidos por estado"`); lista `<ul>` de `OrderCard`; `Pagination` (`hrefFor` = `orderListHref`); sin selector de orden (H-16).
  - `OrderCard` Props `{ order: OrderSummary; now?: number /* ms; por defecto Date.now() del servidor */ }`: «Pedido {number}», fecha (`formatDate`), `Badge` (`customerBadge`), «{item_count} artículos», total (`Price`), `TextLink` «Ver detalle» a `/cuenta/pedidos/{id}`; si `pendiente_pago`: `<time data-countdown>` con los segundos hasta `expires_at` calculados **en el servidor** al renderizar (diferencia con la hora del servidor, nunca la del navegador) y `Button` «Pagar» a `/checkout/pago/{id}`; `expirado` con texto «Venció». **Sin miniaturas** (H-28, D-CP4 A).
  - Estados: vacío sin filtro (`EmptyState` «Aún no tienes pedidos» + «Ver relojes»), vacío con filtro («Ningún pedido en este estado» + «Ver todos»), error 503 con «Reintentar», éxito. Página fuera de rango → «Esta página no existe» con «Ir a la página 1» (sin redirección).
- Criterios de aceptación:
  - [ ] Sin sesión → 302 al ingreso; `private, no-store`; `?estado=<x>` desconocido o `page=0`/`abc` se ignoran (sin 422 hacia el backend).
  - [ ] El grupo «En proceso» consulta `status=pagado&status=en_preparacion`; «Cancelado» incluye `expirado`.
  - [ ] Cada tarjeta enlaza a su detalle; solo `pendiente_pago` muestra «Pagar» y cuenta atrás.
  - [ ] Las fechas salen en `America/Lima` y los importes con `formatMoney`.
  - [ ] Un cliente solo ve sus pedidos (el listado es el de la sesión); sin `user_id` en ninguna consulta.
  - [ ] 360 px sin desplazamiento horizontal; axe a 1280 y 375.
- Firmas públicas: `parseOrderListQuery`, `orderListHref`; `OrderCard` Props `{ order: OrderSummary; now?: number }`; `OrderFilters` Props `{ active: OrderGroup; hrefFor: (g: OrderGroup) => string }`; ruta `GET /cuenta/pedidos?estado&page`.
- Pruebas obligatorias (qa-reviewer): unitarias de `order-query.ts` (entradas hostiles); Container API de `OrderCard` y `OrderFilters` (cada estado, nombre largo); página con `fetch` simulado (consulta exacta por grupo, vacío, vacío con filtro, 503, `invalid_response`, fuera de rango); E2E con dos clientes y pedidos sembrados por API (pendiente, pagado, cancelado): filtros, paginación, «Pagar» solo en el pendiente, aislamiento; axe; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `54:335`, `54:347`, `54:357` (píldoras), `54:374`/`54:375` (tarjeta), `54:440`; insignias `54:380`, `54:397`, `54:413`, `54:429`. Se añade «Por pagar» (H-14).
- Revisión manual (el usuario): `/cuenta/pedidos` con un pedido pagado, uno pendiente y uno cancelado: cambiar de filtro y pulsar «Pagar».
- Seguridad: `status` solo de la lista blanca; sin datos de otros clientes; sin `console`.
- Estado inicial: READY al integrar la ola 1 · Entrega: `feat(ui): mis pedidos con filtro de estado (T-083)`.
- IDs reservados: ninguno.
- Escalar si: el usuario decide D-CP4 = B (miniaturas: requiere cambio de contrato).

### T-086 — Confirmación `/checkout/confirmacion/[order_id]`
- Objetivo: tras pagar, el cliente ve su pedido confirmado; si no está pagado, la pantalla no dice «confirmado».
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend, área `checkout`) · Requisitos: RF04.01, RF05.02, RF12.01 · D-040
- Leer: `VIEWS.md` §4.9 y H-12, H-14, H-17, H-30; `orders/SPEC.md` §7; `components/ui/{Card,DefinitionList,Notice,Button}.astro`; T-081, T-097, T-151, T-152.
- Contratos aplicables: `GET /orders/{id}`, `GET /payments/orders/{id}/attempts` (T-081, T-097).
- Dependencias: T-081, T-097, T-151, T-152.
- Puede modificar: `frontend/src/pages/checkout/confirmacion/[order_id].astro`.
- Protegido: `pages/checkout/index.astro` y `pago/**`, todo `components/**` salvo importar.
- Resultado esperado: `isUuid` o `rewrite('/404')`; `getOrder` (404 → `/404`, indistinguible para ajeno e inexistente) y `getOrderPayments` (si falla, se omite la línea de tarjeta; nunca rompe la página). `Stepper` (paso 3). Por estado: `pagado`, `en_preparacion`, `enviado`, `listo_para_recojo`, `entregado` → bloque de éxito (`check`, `h1` «Pedido confirmado», «Número de pedido: {number}», agradecimiento) + `AddressBlock` (envío o recojo con `pickup_store`) + entrega estimada (`formatDateOnly` de `estimated_delivery_on`; si es `null`, «Te avisaremos cuando esté listo») + método de pago «Tarjeta terminada en {card_last4}» (intento `approved`) + «Total pagado» (`total`, `Price`) + `OrderLineMini` (size 50) por línea + fila de botones: `Button` «Ver mi pedido» (a `/cuenta/pedidos/{id}`) y `Button secondary` «Seguir comprando» (a `/relojes`). `pendiente_pago` → `h1` «Pedido pendiente de pago», `Notice warning` con cuenta atrás y `Button` «Pagar» a `/checkout/pago/{id}`. `cancelado` → `h1` «Pedido cancelado»; `expirado` → `h1` «Pedido vencido»; ambos con enlace a `/cuenta/pedidos/{id}` y a `/relojes`. 503 con `Notice` y «Reintentar». `noindex`.
- Criterios de aceptación:
  - [ ] Un pedido `pendiente_pago` nunca muestra «Pedido confirmado».
  - [ ] Pedido de otro cliente o inexistente → el mismo 404; sin sesión → 302 al ingreso.
  - [ ] Importes (`total`, `line_total`) y fechas tal cual del servidor; ningún cálculo.
  - [ ] Sin la línea de tarjeta si `getOrderPayments` falla o no hay intento aprobado.
  - [ ] 360 px sin desplazamiento horizontal; axe a 1280 y 375 (con y sin recojo).
- Firmas públicas: ruta `GET /checkout/confirmacion/[order_id]`; sin componentes nuevos.
- Pruebas obligatorias (qa-reviewer): página con `fetch` simulado (cada estado de pedido, recojo y envío, `estimated_delivery_on` nulo, fallo de `getOrderPayments`, 404, 503); E2E con pedidos sembrados por API (pagado por envío, pagado por recojo, pendiente, cancelado) y aislamiento entre dos clientes; axe; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `43:503`, `43:516` (bloque de éxito), `43:523` (detalles), `43:538` (artículos), `43:550` (botones; consultar una vez para confirmar rótulos, H-30).
- Revisión manual (el usuario): tras pagar en el checkout, ver la confirmación; abrirla con un pedido pendiente (no dice «confirmado»).
- Seguridad: el id del pedido de la ruta solo se pide con la sesión del cliente; el backend responde 404 si no es suyo.
- Estado inicial: READY al integrar la ola 1 · Entrega: `feat(ui): confirmación del pedido (T-086)`.
- IDs reservados: ninguno.
- Escalar si: Figma `43:550` pide un botón que el contrato no soporta.

### T-087 — Detalle de pedido `/cuenta/pedidos/[order_id]`
- Objetivo: el cliente ve su pedido completo con el progreso, puede pagarlo si está pendiente, cancelarlo si el servidor lo permite o volver a comprar.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend, área `account`) · Requisitos: RF12.01, RF12.02, RF04.04, RF04.06 · D-016, D-040, D-043 P-5
- Leer: §11.3, 11.4, 11.5; `VIEWS.md` §4.11 y H-14, H-17, H-26; `orders/SPEC.md` §7 y D-040 (P-6); `components/ui/{ConfirmDialog,Timeline,DefinitionList,Notice,Badge}.astro` y `islands/{confirm-dialog,form-busy}.ts`; `components/admin/OrderActions.astro` (uso del diálogo, patrón); T-061, T-081, T-097, T-151, T-152.
- Contratos aplicables: `GET /orders/{id}`, `POST /orders/{id}/cancel`, `GET /payments/orders/{id}/attempts`, `POST /cart/items` (T-081, T-097, T-061).
- Dependencias: T-061, T-081, T-097, T-151, T-152.
- Puede modificar: `frontend/src/pages/cuenta/pedidos/[order_id].astro`, `frontend/src/components/orders/{OrderProgress,OrderActions}.astro`, `frontend/src/lib/purchase/order-actions.ts`.
- Protegido: `pages/cuenta/pedidos/index.astro` y `OrderCard`/`OrderFilters` (T-083), `ui/Timeline.astro` (de T-143: no se toca), `pago/**`.
- Resultado esperado:
  - **Reutilización:** `Timeline` (T-143) es el registro de eventos de administración (con actor y nota) y no tiene pasos futuros; el progreso del cliente es de pasos fijos con «pendiente», así que se crea `OrderProgress` en lugar de modificar `Timeline` (protegido).
  - `OrderProgress` Props `{ method: 'shipping' | 'pickup'; status: OrderStatus; history: readonly OrderHistoryEntry[] }`: pasos «Pedido creado» + `PROGRESS_STEPS[method]`; cada paso lleva la fecha (`formatDate` datetime) de su entrada del `history` y el actual `aria-current="step"` (pulso solo sin `prefers-reduced-motion`); los pasos futuros, atenuados y con texto «Pendiente». Con `cancelado` o `expirado` se pintan solo los pasos alcanzados y un paso final «Cancelado»/«Vencido» con su fecha. Figma `54:488`.
  - `lib/purchase/order-actions.ts` (puro): `parseOrderAction(data): { kind: 'cancel' | 'rebuy' } | { error: 'invalid' }` (solo `_action`; **ninguna otra clave**) y `rebuyQuantity(q: number): number` (= `min(q, 5)`).
  - Página: `Breadcrumb`, `h1` «Pedido {number}» con `Badge` (`customerBadge`); `OrderProgress`; columna izquierda: «Artículos» (`OrderLineMini` size 96 con precio unitario y `line_total`, y «Bajo pedido · N días» si `fulfillment = made_to_order`), «Envío» (`carrier`, `tracking_code` como texto y entrega estimada; **sin «Rastrear envío»**, H-17); columna derecha (desde 1280, apilada debajo): `OrderSummary` (subtotal, envío «Gratis» si `amount = 0`, «IGV incluido», reembolso si `refund`, total), `AddressBlock` y tarjeta «Pago» («Tarjeta terminada en {card_last4} · Pago verificado» con el intento `approved` de `getOrderPayments`; «Pago pendiente» si `pendiente_pago`; se omite si falla). **Sin «Solicitar devolución» ni factura** (H-17).
  - `OrderActions` Props `{ order: OrderDetail; canPay: boolean; attemptsLeft: number }`: con `pendiente_pago`: `<time data-countdown>`, `Button` «Pagar» (a `/checkout/pago/{id}`, solo si `canPay`) y, si `can_cancel`, «Cancelar pedido» que abre `ConfirmDialog` (`tone="danger"`; título «¿Cancelar el pedido {number}?», texto «Liberaremos los relojes reservados. No se te ha cobrado nada.», confirmar «Cancelar pedido», volver «Volver»; formulario con `_action=cancel`). Con cualquier otro estado distinto de `pendiente_pago`: `Button secondary` «Volver a comprar» (`_action=rebuy`). **Los controles salen de `can_cancel` y de `pendiente_pago` del servidor; la interfaz no decide permisos.**
  - `POST` (RT-C1…C4): `cancel` → `cancelOrder` → 303 `/cuenta/pedidos/{id}?cancelado=1` (la página muestra «Pedido cancelado» y el `Notice` de éxito `role="status"`); 409 `not_cancellable` → la misma página con 409 y «El pedido ya no se puede cancelar (estado: {etiqueta})»; 404 → `/404`. `rebuy` → por cada línea `addToCart(api, product_id, rebuyQuantity(quantity))` en serie, contando éxitos (un 409/422 cuenta como no añadido; `cart_full` detiene el bucle; un 401 sale a `storeErrorResponse`) → 303 `/carrito?recompra=<éxitos>-<total>`.
  - Consulta `?cancelado=1`: `Notice` de éxito. Estados: error 503 con «Reintentar», 404 (`/404`), éxito, `pendiente_pago`, cancelado (con `refund` si existe), expirado. `noindex`.
- Criterios de aceptación:
  - [ ] Pedido ajeno o inexistente → 404 idéntico; sin sesión → 302 al ingreso.
  - [ ] «Cancelar pedido» solo aparece con `can_cancel = true`; confirma en un diálogo modal con foco atrapado y `Esc`; sin JavaScript, el `<dialog open>` y el formulario siguen funcionando (patrón de `OrderActions` del backoffice).
  - [ ] Cancelar un pendiente lo deja `cancelado` y libera el stock (comprobado por API); cancelar un pedido ya cancelado es idempotente (200 en el backend, SPEC §4 CA-ORDERS-12): responde 303 sin error; el 409 `not_cancellable` solo aparece en un estado que no se puede cancelar (por ejemplo, un pedido pagado) y se muestra sin romper la página.
  - [ ] «Pagar» solo con `pendiente_pago` y `can_pay`; con 5 rechazos no se ofrece.
  - [ ] «Volver a comprar» añade cada línea (máximo 5) y avisa «Añadimos N de M…» en `/carrito`.
  - [ ] Ningún cuerpo de `POST` trae claves distintas de `_action` (400 si las hay); `Origin` ajeno → 403.
  - [ ] Los importes del servidor sin cálculo; envío «Gratis» solo si `amount = 0`; 360 px sin desplazamiento horizontal; axe a 1280 y 375.
- Firmas públicas: `parseOrderAction`, `rebuyQuantity`; `OrderProgress` Props `{ method; status; history }`; `OrderActions` Props `{ order; canPay; attemptsLeft }`; ruta `GET|POST /cuenta/pedidos/[order_id]` con `_action` ∈ `cancel|rebuy`.
- Pruebas obligatorias (qa-reviewer): unitarias de `order-actions.ts`; Container API de `OrderProgress` (envío y recojo, cada estado, cancelado y expirado, fechas) y `OrderActions` (cada combinación de estado, `can_cancel`, `canPay`); página con `fetch` simulado (404, 409 `not_cancellable`, recompra con éxitos parciales y con `cart_full`, 503, fallo de `getOrderPayments`); E2E de **cancelar un pedido pendiente** (sembrado con `placeOrder(…, {pay:false})`): detalle → diálogo → cancelado; stock liberado por API; «Volver a comprar» tras un pagado; aislamiento entre dos clientes; axe a 1280 y 375; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `54:463`, `54:475`, `54:488` (progreso; nodo pulsante `54:497`), `54:514`, `54:516`, `54:533`, `54:547`, `54:562`, `54:570` (pago), `54:577` (botones). H-14: los pasos son los de D-040.4, no los de Figma.
- Revisión manual (el usuario): abrir el detalle de un pedido pagado (progreso, pago), de uno pendiente (cuenta atrás, «Pagar», «Cancelar pedido») y recomprar.
- Seguridad: la interfaz oculta controles según el servidor, pero la autorización es del backend (409/404); `note` y textos como texto; sin `console`.
- Estado inicial: READY al integrar la ola 1 · Entrega: `feat(ui): detalle de pedido con cancelación y recompra (T-087)`.
- IDs reservados: ninguno.
- Escalar si: el usuario quiere cancelar pedidos pagados desde la tienda (D-016 lo reserva al administrador).

#### Ola 3 — checkout y ficha

### T-082 — Entrega y creación del pedido `/checkout`
- Objetivo: desde el carrito, el cliente elige envío o recojo, escribe sus datos y la tarjeta y confirma: el pedido se crea y se paga en una sola pantalla (RNF01: carrito → checkout → confirmación = 3 pantallas).
- Responsable: frontend-dev (pruebas: qa-reviewer, seguridad a fondo) · Módulo: orders (frontend, área `checkout`) · Requisitos: RF04.01, RF04.03, RF04.05, RF04.07, RF05.01, RNF01 · D-040, D-043 P-5, D-045, D-047
- Leer: §11.3 (CP-3, CP-4), 11.4, 11.5; `VIEWS.md` §4.8 y H-11, H-12, H-13, H-21, H-31, H-33; `orders/SPEC.md` §4 (R2, R8, R13) y §7; `payments/SPEC.md` §7 («Consumo desde la interfaz»); `pages/checkout/pago/[order_id].astro` y `PaymentFields` (T-098); `pages/cuenta/index.astro`; `components/ui/{RadioGroup,Field,Notice,Button}.astro`; T-060, T-061, T-081, T-097, T-098, T-151, T-152.
- Contratos aplicables: `GET /cart`, `GET /identity/me`, `POST /orders`, `POST /payments/orders/{id}/attempts` (T-061, T-081, T-097; `getProfile` de `lib/api/identity.ts`).
- Dependencias: T-060, T-061, T-081, T-097, T-098, T-151, T-152.
- Puede modificar: `frontend/src/pages/checkout/index.astro`, `frontend/src/components/checkout/DeliveryFields.astro`, `frontend/src/lib/purchase/checkout-form.ts`, `frontend/src/islands/delivery-toggle.ts`.
- Protegido: `PaymentFields`, `islands/card-fields.ts`, `lib/purchase/card.ts` y `pago/**` (T-098), `pages/carrito/**` (T-060), `confirmacion/**` (T-086), `lib/api/**`, `lib/purchase/{form,messages,errors,order-status}.ts`.
- Resultado esperado:
  - `lib/purchase/checkout-form.ts` (puro): `parseCheckout(data: FormData): { ok: true; delivery: DeliveryInput; last4: string; orderKey: string; payKey: string } | { ok: false; values: Record<string, string>; errors: Record<string, string>; extra: string[] }`. Claves permitidas: `_action` (`confirm`), `delivery_method` (`shipping|pickup`), `recipient_name`, `phone`, `department`, `province`, `district`, `address_line`, `reference`, `order_key`, `pay_key`, `card_last4`; **cualquier otra** queda en `extra`. Valida solo formato (obligatorio, recortado, longitudes 80, 16, 40, 40, 40, 150, 150; `card_last4` `^[0-9]{4}$`; claves UUID, si no se generan nuevas); la regla de negocio es del backend. En `pickup` se descartan los campos de dirección. `values` nunca contiene `card_last4`.
  - `components/checkout/DeliveryFields.astro` Props `{ values: Record<string, string>; errors?: Record<string, string>; method: 'shipping' | 'pickup' }`: `RadioGroup` «Método de entrega» («Envío a domicilio — gratuito» / «Recojo en tienda», con el aviso «Verás la dirección de la boutique al confirmar», H-31); nombre de quien recibe o recoge (`autocomplete="name"`), teléfono (`type="tel"`, `autocomplete="tel"`); solo en envío: departamento, provincia, distrito, dirección, referencia (opcional). Todo en español (H-21), con `Field`.
  - `islands/delivery-toggle.ts`: `initDeliveryToggle(root?)`: con «Recojo» oculta y deshabilita los campos de dirección (mejora progresiva: sin JavaScript se ven todos y el servidor ignora los de dirección en recojo).
  - `pages/checkout/index.astro` (`GET|POST /checkout`):
    - `GET`: `getCart` (forma inválida o 5xx → 503). Si `selected_count = 0` o `!can_checkout` → 303 a `/carrito`. `getProfile` (si falla, se continúa): con `birth_date = null`, `Notice warning` «Necesitamos tu fecha de nacimiento para completar la compra» con enlace a `/cuenta` y «Volver al carrito», y el botón deshabilitado (el backend sigue decidiendo: el 409 se traduce igual); nombre y teléfono del perfil como valores iniciales. Muestra `h1` «Entrega y pago», `Stepper` (paso 2), `DeliveryFields`, `PaymentFields` (T-098), `order_key` y `pay_key` ocultos (`newKey()`), resumen lateral con `OrderSummary` (filas «Subtotal» = `total`, «Envío» «Gratuito», «IGV» «Incluido»; total = `total`) y `OrderLineMini` (size 60) de las líneas con `selected` (solo `name`, `image`, `quantity`, `subtotal` del servidor), `Button` «Confirmar pedido» con `form-busy`, y «Volver al carrito».
    - `POST` (`_action=confirm`; RT-C1…C4; **claves extra → 400 sin llamar a la API**): `parseCheckout` inválido → 422 con errores por campo y `MSG_CARD_REQUIRED` si falta `card_last4` (no se crea nada). Válido → `createOrder(api, orderKey, delivery)`; luego `payOrder(api, order.id, payKey, last4)`:
      - `approved` → 303 `/checkout/confirmacion/{id}`;
      - `rejected` → 303 `/checkout/pago/{id}?motivo=<failure_code>`; 503 de pasarela → 303 `…?motivo=gateway_unavailable`;
      - 409 `order_already_paid` → confirmación; 409 `order_not_payable` → `/cuenta/pedidos/{id}`; otro error de pago → 303 `/checkout/pago/{id}` (el pedido existe y se retoma allí).
    - Errores de `createOrder` (misma página, estado real, claves conservadas, **nunca la tarjeta**): 409 con `checkoutConflictMessage` en un `Notice` `role="alert"` y enlaces (`checkout_blocked`, `insufficient_stock` y `empty_selection` → «Revisar mi carrito» a `/carrito`, y con `issues`/`product_ids` los nombres de los relojes afectados tomados del carrito; `too_many_pending_orders` → «Ver mis pedidos» a `/cuenta/pedidos?estado=por-pagar`; `birth_date_required` → «Ir a Mi cuenta» a `/cuenta`; `underage` sin enlace de arreglo; `pickup_unavailable` preselecciona envío); 422 → `deliveryFieldErrors`; `invalid_response` o 5xx → 503 con `MSG_UNAVAILABLE`.
- Criterios de aceptación:
  - [ ] **Compra de punta a punta:** carrito → `/checkout` → envío + `4242 4242 4242 4242` → 303 a la confirmación con el pedido `pagado`; el carrito queda sin esas líneas y el stock descontado (por API).
  - [ ] **Rechazo:** con `4000 0000 0000 0002` el pedido queda creado y `pendiente_pago`, y el cliente llega a `/checkout/pago/{id}` con el mensaje de rechazo; ningún segundo pedido se crea al reintentar el mismo formulario (misma `order_key`).
  - [ ] **RT-C11:** el cuerpo de `POST /checkout` solo trae las claves permitidas; la tarjeta no llega al servidor de Astro (ver tabla de 11.4); sin JavaScript no se crea ningún pedido (422).
  - [ ] Recojo en tienda: solo nombre y teléfono; el pedido se crea con `delivery_method: pickup` y sin campos de dirección.
  - [ ] Los 409 y 422 se traducen por `code` y `loc`; el `message` del backend no se muestra; cada 409 de `createOrder` mantiene lo escrito (menos la tarjeta) y la misma `order_key`.
  - [ ] Sin selección o con `can_checkout = false` → 303 a `/carrito`; sin sesión → 302 al ingreso; `Origin` ajeno → 403; cuerpo JSON → 415.
  - [ ] Doble clic: una sola creación y un solo pago (claves); el botón queda en «cargando».
  - [ ] Ningún importe se calcula; 360 px sin desplazamiento horizontal (formulario y resumen apilados bajo 1280); axe a 1280 y 375 con errores por campo.
- Firmas públicas: `parseCheckout`; `DeliveryFields` Props `{ values; errors?; method }`; `initDeliveryToggle(root?)`; ruta `GET|POST /checkout` con `_action=confirm`.
- Pruebas obligatorias (qa-reviewer; seguridad a fondo): unitarias de `parseCheckout` (tabla por modalidad, claves extra, `card_last4` inválido, claves no UUID, longitudes); Container API de `DeliveryFields`; `happy-dom` del toggle; página con `fetch` simulado (cada rama de `createOrder` y de `payOrder` de arriba, **el 400 por clave extra con `fetch` sin llamar**, `console` espiado, `invalid_response`, carrito sin selección); **E2E con cliente real y la compra completa**: `createQaUser`, `makeAdult`, producto con stock (`pickStockProduct`), carrito por API → `/checkout` (envío) → `4242` → confirmación; segundo pedido por recojo con `0002` → pantalla de pago con rechazo; **interceptación de red de todo el tráfico (RT-C11)**, con y sin JavaScript, doble clic y atrás del navegador; cliente sin fecha de nacimiento → aviso; carrito con una línea agotada (administrador) → redirige; tres pedidos pendientes → `too_many_pending_orders`; aislamiento; axe; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `43:374` (página), `43:386` (stepper simplificado a 3 pasos), `43:407` (formularios `1. Dirección de entrega` y `2. Método de pago`), `43:459` (resumen). H-11: campos del contrato, no los de Figma; H-21: traducir `Ville`, `Nom`, etc., sin los datos de París.
- Revisión manual (el usuario): con un cliente con fecha de nacimiento y un reloj en el carrito: `/checkout`, completar la entrega, pagar con `4242 4242 4242 4242` y ver la confirmación; repetir con `4000 0000 0000 0002` y ver el rechazo; DevTools → Network para comprobar que el `POST` solo lleva `card_last4`.
- Seguridad: RT-C11 (el número y el CVC no salen del navegador) y D-045 (los 409 de edad); sin dirección ni teléfono en `console`, logs ni URL; el servidor no decide importes ni estados.
- Estado inicial: READY al integrar la ola 2 · Entrega: `feat(ui): checkout con entrega, creación del pedido y pago (T-082)`.
- IDs reservados: ninguno.
- Escalar si: el diseño exige otro paso intermedio, hace falta un dato del contrato que el carrito o el pedido no traen, o `createOrder` exige la tarjeta antes de crear (hoy no).

### T-062 — Acciones de compra en la ficha: «Añadir al carrito» y corazón de deseos
- Objetivo: desde la ficha de un reloj el cliente lo añade al carrito o lo guarda en su lista de deseos; sin sesión, la acción lo lleva a ingresar y volver.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: cart y wishlist (frontend, ficha) · Requisitos: RF03.01, RF10.01, RF10.02, RF02.08 · D-039, D-041 P-1
- Leer: §11.3 (CP-1, CP-5), 11.4, 11.5; `VIEWS.md` §4.6 (botones de acción) y H-04; `pages/relojes/[slug].astro` y `components/catalog/BuyBox.astro` (slot `actions`); `components/ui/{IconButton,Button,Notice}.astro`; T-060, T-061, T-151.
- Contratos aplicables: `POST /cart/items`, `POST|DELETE /wishlist/items`, `GET /wishlist` (T-061).
- Dependencias: T-060, T-061, T-151.
- Puede modificar: `frontend/src/pages/relojes/[slug].astro`, `frontend/src/components/catalog/BuyActions.astro`, `frontend/src/lib/purchase/product-actions.ts`.
- Protegido: `BuyBox`, `ProductCard`, `ProductGrid`, `FilterBar`, `pages/relojes/index.astro`, `SiteHeader`, `lib/api/**`.
- Resultado esperado:
  - `lib/purchase/product-actions.ts` (puro): `parseProductAction(data: FormData): { kind: 'cart-add' | 'wishlist-add' | 'wishlist-remove'; productId: string; back: string } | { error: 'invalid' }`; claves permitidas `_action`, `product_id`, `volver` (`volver` pasa por `safeNext`, por defecto la propia ficha). El `product_id` se **compara con el `id` del producto de la ficha** (`getProduct`): si difiere → 400 (una ficha no actúa sobre otro reloj).
  - `BuyActions.astro` Props `{ productId: string; slug: string; availability: Availability; inWishlist: boolean; signedIn: boolean; error?: string; notice?: 'guardado' | 'quitado' }`, que se pone en el slot `actions` de `BuyBox`: un `<form method="post">` con `Button` «Añadir al carrito» (`_action=cart-add`; con `out_of_stock` queda deshabilitado con el texto «Agotado» y el precio sigue visible) y otro `<form method="post">` con `IconButton` de corazón (56 px, `pressed` = `inWishlist`, `_action=wishlist-add|wishlist-remove`, etiqueta «Guardar en lista de deseos» / «Quitar de la lista de deseos»); un `Notice` `role="alert"` para `error` y uno `role="status"` para `notice`.
  - Página `[slug].astro`: `POST` en la propia ficha (**no** bajo la guardia de rutas): RT-C1…C3; **sin sesión** → 303 a `loginUrl` con `next` = la ficha (el middleware no protege esta ruta, la página responde) sin llamar a la API; con sesión: `cart-add` → `addToCart(api, id, 1)` → 303 `/carrito?agregado=<id>`; `wishlist-add|remove` → 303 a la ficha con `?deseos=guardado|quitado`; 409 de cart → la ficha con 409 y `cartConflictMessage`; 409 `wishlist_full` → «Tu lista de deseos está llena (máximo N). Quita alguno para guardar otro.»; 422 → «Este reloj ya no está disponible.»; 401 → `storeErrorResponse`.
  - `GET` con sesión: `getWishlist(api)` (una llamada; si falla, el corazón se pinta sin marcar y no rompe la ficha) y `Cache-Control: private, no-store`; sin sesión conserva `public, max-age=30, stale-while-revalidate=60` y añade `Vary: Cookie`. La respuesta de un `POST` es siempre `private, no-store`.
- Criterios de aceptación:
  - [ ] Con sesión, «Añadir al carrito» deja el reloj en `/carrito` (cantidad suma si ya estaba) con el aviso de añadido; sin JavaScript también.
  - [ ] Sin sesión, ambos botones llevan a `/ingresar?next=<ficha>` y tras ingresar se vuelve a la ficha; no se llama a la API.
  - [ ] El corazón refleja la lista del servidor (`aria-pressed`) y alterna guardar y quitar; guardarlo dos veces no duplica (idempotente).
  - [ ] Reloj agotado: botón de carrito deshabilitado, corazón activo, precio visible; reloj `on_request`: se puede añadir y la disponibilidad dice el plazo.
  - [ ] `product_id` distinto del de la ficha, `_action` desconocida o clave extra → 400; `Origin` ajeno → 403; el `volver` externo (`//x`, `https://x`) se ignora.
  - [ ] La ficha anónima sigue siendo cacheable (`public`) y la de un cliente nunca (`private, no-store`).
  - [ ] 360 px sin desplazamiento horizontal; axe con y sin sesión.
- Firmas públicas: `parseProductAction`; `BuyActions` Props `{ productId; slug; availability; inWishlist; signedIn; error?; notice? }`; ruta `POST /relojes/[slug]` con `_action` ∈ `cart-add|wishlist-add|wishlist-remove`.
- Pruebas obligatorias (qa-reviewer): unitarias de `parseProductAction` (`volver` hostil, UUID, kind); Container API de `BuyActions` (con y sin sesión, corazón marcado, agotado, error y aviso); página con `fetch` simulado (cada rama, `product_id` ajeno, cabeceras de caché con y sin sesión, fallo de `getWishlist`); E2E con cliente real: añadir desde la ficha → carrito, guardar → `/cuenta/lista-de-deseos`, quitar; sin sesión; reloj agotado (stock 0 por administrador); axe; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `55:412` (`Action Buttons`: «Añadir al Carrito» + corazón de 56 px) y `55:400` (disponibilidad); la ficha ya está implementada (T-125).
- Revisión manual (el usuario): `/relojes/<slug>` con y sin sesión: añadir al carrito, guardar y quitar el corazón, ver el reloj en `/cuenta/lista-de-deseos`.
- Seguridad: el producto sale de la ficha, no del cliente; sin precios ni `user_id`; `Origin` comprobado; la ficha pública no lleva datos por usuario.
- Estado inicial: READY al integrar la ola 2 · Entrega: `feat(ui): añadir al carrito y guardar en deseos desde la ficha (T-062)`.
- IDs reservados: ninguno.
- Escalar si: hace falta que el catálogo muestre el corazón en cada tarjeta (T-155, D-CP3).

#### Ola 4 — verificación integral y extras

### T-153 — E2E integral de la compra de punta a punta (qa-reviewer)
- Objetivo: una suite que recorre la compra del cliente como un usuario real, contra el stack de `scripts/review-up.sh`, con evidencia `comando → resultado`.
- Responsable: qa-reviewer (no escribe código de producción; los hallazgos se devuelven como `fix` con ID que reserve el Leader) · Módulo: ui · Requisitos: RF03, RF04, RF05, RF10, RF11, RF12, RNF01, RNF07
- Leer: este §11; `frontend/e2e/helpers/{admin,orders-live,orders,axe,page}.ts`; `testing-and-quality-gates`.
- Dependencias: T-060, T-062, T-069, T-082, T-083, T-086, T-087, T-098 integradas en `main`.
- Puede modificar: `frontend/e2e/purchase-flow.spec.ts`, `frontend/e2e/purchase-security.spec.ts`, `frontend/e2e/helpers/purchase.ts`.
- Protegido: `frontend/src/**`, `backend/**`.
- Escenarios obligatorios (cada uno limpia sus datos con `purgeSuiteOrders` y borra a sus usuarios):
  1. **Compra aprobada:** cliente nuevo con fecha de nacimiento (`makeAdult`) → ficha → «Añadir al carrito» → `/carrito` (cantidad +1 y −1, desmarcar y marcar viendo el total del servidor, quitar y volver a añadir) → «Ir al pago» → `/checkout` (envío) → `4242 4242 4242 4242` → confirmación (número `VAL-…`, «Pedido confirmado», «Tarjeta terminada en 4242») → `/cuenta/pedidos` (filtro «En proceso») → detalle (sin «Cancelar», progreso). Por API: stock `on_hand` −1 y `reserved` 0; el carrito sin esa línea.
  2. **Rechazo y cancelación:** segundo pedido por recojo con `4000 0000 0000 0002` → `/checkout/pago/{id}` con el mensaje de rechazo y «Te quedan 4 intentos» → `/cuenta/pedidos?estado=por-pagar` lo muestra con cuenta atrás → detalle → «Cancelar pedido» → diálogo → `Cancelado`; `reserved` vuelve a 0; «Volver a comprar» deja el reloj en el carrito.
  3. **Reintento:** pedido pendiente → «Pagar» → `9995`, `0069` y `0119` muestran su texto y el pedido sigue pendiente → `4242` → aprobado; con 5 rechazos aparece `too_many_attempts` y desaparece el formulario.
  4. **Tarjeta (RT-C11):** interceptación de **toda** petición en `/checkout` y `/checkout/pago/…`, con y sin JavaScript, doble clic, atrás del navegador; el cuerpo es exactamente el permitido; ni el número ni el CVC en URL, cabeceras, cuerpos, `localStorage`, `sessionStorage` ni `document.cookie`; el `POST` de otro origen → 403.
  5. **Errores de compra:** cliente sin fecha → aviso y 409 `birth_date_required` con enlace a `/cuenta`; línea agotada (administrador) → «Ir al pago» deshabilitado; tres pedidos pendientes → `too_many_pending_orders`; `Origin` ajeno en las 6 rutas con `POST` → 403; cuerpo JSON → 415.
  6. **Aislamiento:** el cliente B recibe el mismo 404 en `/cuenta/pedidos/{A}`, `/checkout/pago/{A}` y `/checkout/confirmacion/{A}`; sin sesión, las 8 rutas de §11.5.1 → 302 a `/ingresar?next=…`.
  7. **Deseos:** guardar desde la ficha → `/cuenta/lista-de-deseos` → «Mover al carrito» → carrito y lista vacía; un administrador despublica un reloj guardado → `unavailable`; sin sesión, el corazón lleva a `/ingresar?next=<ficha>`.
  8. **Accesibilidad y responsive:** axe sin infracciones y sin desplazamiento horizontal a 1280 y 375 en carrito, checkout, pago, confirmación, mis pedidos, detalle y lista de deseos; teclado: se completa la compra sin ratón.
- Criterios de aceptación: los 8 escenarios en verde en `npm run test:e2e` con evidencia; ningún hallazgo crítico o mayor abierto; los menores, como `fix` o riesgo aceptado en este STATUS.
- Revisión manual (el usuario): el Leader entrega las URL de `review-up.sh`; recorrer la compra a mano (carrito, pago aprobado y rechazado, mis pedidos, cancelar).
- Estado inicial: READY al integrar la ola 3 · Entrega: `test(ui): E2E integral de la compra del cliente (T-153)`.
- IDs reservados: `fix` que reserve el Leader.
- Escalar si: aparece una fuga de datos entre clientes o un dato de tarjeta fuera del navegador (CRÍTICO, al Leader de inmediato).

### T-154 — Contadores de carrito y deseos en la cabecera
- Objetivo: con sesión, la bolsa y el corazón de la cabecera de la tienda muestran cuántos relojes hay en el carrito y en la lista de deseos; sin sesión nada cambia, ni en la vista ni en las llamadas.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui (frontend, cabecera) · Requisitos: RF03.01, RF10.03 · D-041 P-1, D-051 (D-CP3 = B)
- Leer: §11.3 (CP-1), 11.5.3; `VIEWS.md` §4.6 y G-7; `components/layout/SiteHeader.astro`, `layouts/StoreLayout.astro`, `middleware.ts`, `lib/server/session.ts` (`apiFor` con `timeoutMs`), `components/ui/{Badge,IconButton}.astro`; `tests/lib/session-middleware.test.ts` (línea base).
- Contratos aplicables: `GET /cart` (solo `item_count`) y `GET /wishlist` (solo `item_count`), ya consumidos por `getCart` y `getWishlist` (T-061). **Sin contrato nuevo.** `item_count` del carrito cuenta **líneas** (relojes distintos, `len(lines)`), no unidades: es el mismo número que «N relojes» de `/carrito`.
- Dependencias: T-060, T-069, T-061, T-151 (todas integradas en `main`). **Paralela a T-062**: no comparten archivos (T-062 toca `[slug].astro`, `BuyActions` y `lib/purchase/product-actions.ts`). T-155 depende de esta.
- Puede modificar: `frontend/src/components/layout/SiteHeader.astro`, `frontend/src/layouts/StoreLayout.astro`, `frontend/src/middleware.ts`, `frontend/src/lib/server/counts.ts` (nuevo).
- Protegido: `components/ui/**` (`IconButton` no tiene slot: el badge se coloca desde `SiteHeader`, sin tocarlo), `lib/api/**`, `lib/server/{store,session,guard}.ts`, **todas las páginas** (ninguna llama a `headerCounts`; lo hace el layout), `pages/relojes/[slug].astro`, `BuyActions`, `lib/purchase/**`.
- Decisiones de arquitectura (las cierra frontend-lead, con evidencia):
  - **TC-1 · `Cache-Control` en el middleware, no en el layout ni en cada página.** La guía de Astro (error `ResponseSentError`) dice que cabeceras y estado solo se fijan en el componente de página: con el streaming HTML, lo que fije un layout o un componente después del primer envío no se aplica. El layout es donde se llama a `headerCounts`, así que no puede fijar la cabecera; fijarla en cada página son ~12 archivos y un olvido filtra un contador privado a una caché compartida. El middleware ya es el dueño de las reglas privadas (`NO_STORE`, rutas protegidas, cookies renovadas) y ya reconstruye la respuesta tras `next()` (`new Response(response.body, response)`), así que cubre toda página, presente y futura, y **sobrescribe** el `public` que fijan la portada, el catálogo y la ficha cuando hay sesión.
  - **TC-2 · una sola llamada doble por página: en `StoreLayout`**, solo con `headerVariant === 'full'` y solo si hay `locals.session`. Las páginas no la repiten. Las prerenderizadas (`/nosotros`, `/privacidad`, `/terminos`) no pasan por el middleware: `locals.session` no existe, `headerCounts` devuelve `null` sin llamar y no muestran contadores (límite conocido, ver «Escalar si»). El backoffice usa `AdminLayout`: no lleva contadores.
  - **TC-3 · memo por petición** (`WeakMap` con `Astro.locals` como clave): la llamada a `getWishlist` se hace **una vez** por petición aunque la pida también una página (T-155 reutiliza `wishlistOnce`). La ficha (T-062) llama a `getWishlist` por su cuenta: queda una llamada repetida ahí, aceptada.
- Resultado esperado:
  - `lib/server/counts.ts` (solo servidor): `type HeaderCounts = { cart: number; wishlist: number }`; `wishlistOnce(astro: Pick<AstroGlobal, 'locals'>): Promise<Wishlist | null>` (sin sesión → `null` **sin llamar**; con sesión, `getWishlist(apiFor(astro.locals, { timeoutMs: 2000 }))`; cualquier fallo, también un 401, → `null`; memoizada por `astro.locals`); `headerCounts(astro: Pick<AstroGlobal, 'locals'>): Promise<HeaderCounts | null>` (`getCart`, también memoizado, y `wishlistOnce` en paralelo; si **cualquiera** falla → `null`: sin contador, nunca un 500; usa `item_count` de cada uno). No registra datos del usuario.
  - `StoreLayout.astro`: `const counts = headerVariant === 'full' ? await headerCounts(Astro) : null;` y `<SiteHeader … counts={counts} />`. Sin más cambios.
  - `SiteHeader.astro` Props `+ counts?: { cart: number; wishlist: number } | null`. Cada uno de los dos accesos (corazón y bolsa) pasa a `<span class="site-header__access">` (`position: relative`, `display: inline-flex`) con el `IconButton` y, solo si `n > 0`, un `Badge kind="count" tone="yellow" aria-hidden="true"` posicionado en la esquina superior derecha (`position: absolute`, `pointer-events: none`, `min-inline-size: 1.25rem`, relleno de 4 px, `--text-caption`; **no desplaza ni agranda** el botón de 44 px). Texto `n > 99 ? '99+' : String(n)`. El nombre accesible lleva el número: `label="Carrito, N relojes"` (`1 reloj`) y `label="Lista de deseos, N relojes guardados"` (`1 reloj guardado`); con `counts` ausente, `null` o `0` el `label` queda **exactamente** «Carrito» y «Lista de deseos» (lo que hoy comprueban `t133-header-footer.test.ts` y `site-header-footer.spec.ts`). `aria-current` y el resto del marcado no cambian; la variante `compact` no se toca.
  - `middleware.ts`, tras `next()` y solo en rutas no prerenderizadas: con `locals.session` → `Cache-Control: private, no-store` (sobrescribe lo de la página); sin sesión y sin `Cache-Control` `no-store` ni `private` en la respuesta → añade `Cookie` a `Vary` si no está (sin duplicar el que ponga T-062), para que una caché no sirva la página anónima, sin contadores y con corazones de «ingresar», a quien ya tiene sesión. Se conservan las reglas actuales (rutas protegidas, cookies renovadas, 302 sin sesión).
- Criterios de aceptación:
  - [ ] Sin sesión: **cero** llamadas a la API desde la cabecera, marcado idéntico al de hoy (mismos `label`) y las páginas públicas conservan su `Cache-Control` (`public…` en portada, catálogo y ficha), más `Vary: Cookie`.
  - [ ] Con sesión: portada, catálogo, ficha y `/404` salen con `Cache-Control: private, no-store`; la cabecera muestra los números del servidor; con `0` no se pinta nada.
  - [ ] Con sesión hay **una** llamada a `GET /cart` y **una** a `GET /wishlist` por página renderizada (la cabecera y T-155 comparten `wishlistOnce`).
  - [ ] Si la API falla, tarda más de 2 s o responde con forma inválida: la página se sirve igual, sin contadores y con 200; un 401 no cierra la sesión desde la cabecera.
  - [ ] Nombre accesible con el número (`Carrito, 3 relojes`); el badge es `aria-hidden` y no entra en el orden de tabulación; contraste tinta sobre amarillo ≥ 4,5:1; con `99+` no se desborda.
  - [ ] Tras añadir al carrito o guardar un reloj (PRG) el siguiente GET ya trae el número nuevo.
  - [ ] La variante `compact`, el backoffice y las páginas prerenderizadas no llaman a la API ni cambian; las rutas protegidas y las cookies renovadas siguen en `private, no-store`.
  - [ ] 360 px y 1280 px sin desplazamiento horizontal ni movimiento de los cuatro botones (comparar con y sin contadores); axe con y sin sesión.
- Firmas públicas: `headerCounts`, `wishlistOnce`, tipo `HeaderCounts`; `SiteHeader` Props `+ counts?`; sin rutas nuevas.
- Pruebas obligatorias (qa-reviewer): unitarias de `counts.ts` (sin sesión no llama a `fetch`; fallo, tiempo máximo y forma inválida → `null`; memo: dos llamadas con el mismo `locals` = un `fetch` por recurso; otro `locals` = otra llamada); Container API de `SiteHeader` (`counts` ausente, `null`, `0`, `1`, `3`, `120` → `99+`; `label`, `aria-hidden`, `aria-current` intacto); `StoreLayout` con y sin sesión y con la variante `compact`; middleware (actualizar `tests/lib/session-middleware.test.ts`: con sesión pisa el `public` de la página, sin sesión añade `Vary: Cookie` sin duplicarlo, prerenderizada intacta); páginas con `fetch` simulado (portada y catálogo con sesión: cabecera y caché); **E2E con cliente real**: el contador sube al añadir desde la ficha o el carrito y baja al quitar, con el mismo número que `/carrito` y `/cuenta/lista-de-deseos`; cliente nuevo sin nada → sin badge; cerrar sesión → sin badge; el catálogo anónimo sigue `public`; axe; capturas a 360 y 1280; `npm run check`; `npm run build`.
- Diseño (frontend): **sin frame de Figma** (G-7: los frames de cabecera no traen contadores); se usan los tokens del BRIEF (`Badge` de conteo en amarillo con tinta, `--text-caption`) sin consultar Figma de nuevo. Revisión de frontend-lead: captura a 1280 y 360 frente a la cabecera actual (la diferencia debe ser solo la esquina del badge).
- Revisión manual (el usuario): sin sesión la cabecera es la de siempre; con sesión, añadir un reloj y ver `1` sobre la bolsa, guardarlo y ver `1` sobre el corazón; quitarlos y ver que desaparecen; DevTools → Network → documento de la portada: `Cache-Control: private, no-store`.
- Seguridad: la identidad sale de la sesión validada del middleware; nada del usuario va a la URL ni a un registro; ocultar el contador no es un control de acceso; ninguna página con sesión se puede cachear en común (TC-1); `Vary: Cookie` evita servir la versión anónima a un cliente con sesión.
- Estado inicial: **READY** (paralela a T-062) · Entrega: `feat(ui): contadores de carrito y deseos en la cabecera (T-154)`.
- IDs reservados: ninguno.
- Escalar si: el coste de dos llamadas por página con sesión (más hasta 2 s de espera si la API está caída, porque el layout espera antes de enviar el HTML) no se acepta (alternativa: contadores solo en las rutas de cuenta); las páginas prerenderizadas deben mostrar contadores (habría que hacerlas SSR, cambio de caché fuera de este paquete); o `new Response(response.body, response)` rompe el streaming de alguna página.

### T-155 — Corazón de deseos en las tarjetas del catálogo
- Objetivo: cada tarjeta del catálogo `/relojes` lleva el corazón de Figma (`51:395`) para guardar o quitar el reloj de la lista de deseos sin entrar a la ficha; sin sesión, el corazón lleva a ingresar y vuelve al catálogo.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: wishlist (frontend, catálogo) · Requisitos: RF10.01, RF10.02, RF02.08 · D-041 P-1, D-051 (D-CP3 = B)
- Leer: §11.3 (CP-1, CP-5), 11.5; el paquete T-062 (acción `POST /relojes/[slug]`) **y su código ya integrado**; el paquete T-154 (`wishlistOnce`); `VIEWS.md` §4.2 (tarjeta `51:395`) y §4.6; `BRIEF.md` (IconButton de 32 px en la tarjeta); `components/catalog/{ProductCard,ProductGrid}.astro` (slot `action`); `pages/relojes/index.astro`; `lib/catalog/query.ts` (`catalogHref`); `lib/server/guard.ts` (`loginUrl`, `safeNext`); `components/ui/IconButton.astro`.
- Contratos aplicables: `POST|DELETE /wishlist/items` y `GET /wishlist` (T-061) **a través del `POST /relojes/{slug}` de T-062**; esta tarea no tiene acción de servidor propia.
- Dependencias: **T-062 integrada en `main`** (la acción), **T-154 integrada** (`wishlistOnce`, la caché `private` del middleware y el `Vary`), T-069. Orden: T-062 ∥ T-154 → T-155.
- Puede modificar: `frontend/src/components/catalog/ProductGrid.astro`, `frontend/src/components/catalog/WishlistHeart.astro` (nuevo), `frontend/src/pages/relojes/index.astro`.
- Protegido: `ProductCard.astro` (**ni una línea de marcado ni de estilos**: el slot `action` ya existe), `BuyActions`, `pages/relojes/[slug].astro`, `lib/purchase/product-actions.ts` (T-062), `middleware.ts`, `counts.ts`, `SiteHeader`, `StoreLayout` (T-154), `lib/api/**`, `FilterBar`, `Pagination`.
- Decisiones de arquitectura (las cierra frontend-lead, con evidencia):
  - **TH-1 · sin cambio en `ProductCard`**: ya tiene `<slot name="action">` dentro de `.media` (se pinta solo si el slot se rellena, `Astro.slots.has('action')`), posicionado arriba a la derecha con `z-index: 2` por encima del enlace extendido (`.name a::after`). El enlace del nombre está en `.body`, **hermano** de `.media`: el corazón (un `<form>` con un botón) no queda dentro de ningún `<a>`. El único cambio mínimo está en `ProductGrid`, que hoy no reenvía el slot: recibe una prop opcional y rellena el slot de cada tarjeta.
  - **TH-2 · el corazón reutiliza el `POST` de T-062.** Cada formulario envía a `/relojes/{slug}` de **su propio** reloj (T-062 exige que `product_id` coincida con el de la ficha, así que no hay forma de actuar sobre otro). Campos: `_action` (`wishlist-add` si no está guardado, `wishlist-remove` si lo está), `product_id` y `volver`.
  - **TH-3 · `volver` conserva la consulta**: `volver = catalogHref(query) + '#reloj-' + slug` (`query` ya validado por `parseCatalogQuery`; nunca `Astro.url.search` en crudo, que arrastraría parámetros hostiles o inválidos). Siempre es una ruta interna que pasa `safeNext`. El `<li>` de `ProductGrid` lleva `id="reloj-{slug}"` para que el navegador vuelva a la tarjeta tras la recarga.
  - **TH-4 · una sola lectura de la lista**: `wishlistOnce(Astro)` (T-154) en la página, **una** llamada a `GET /wishlist` aunque la cabecera también la pida. Si falla (`null`), **no se pintan corazones** (un corazón apagado sería falso); el catálogo se sirve igual. Sin sesión no se llama.
  - **TH-5 · sin sesión el corazón es un enlace, no un `POST`**: `IconButton href` a `loginUrl(new URL(back, Astro.url))` (`/ingresar?next=<catálogo>`): tras ingresar vuelve al catálogo y el HTML anónimo sigue siendo idéntico para todos (cacheable, `Vary: Cookie`).
  - **TH-6 · caché**: la página conserva su `Cache-Control` (`public, max-age=30, stale-while-revalidate=60` sin sesión; el middleware de T-154 la pasa a `private, no-store` con sesión). No se toca el código de caché de la página.
  - **Alcance**: solo `/relojes`. La portada no usa `ProductCard` (`FeaturedProduct` es otro componente). Los **relacionados de la ficha** viven en `[slug].astro` (archivo de T-062): quedan **fuera**; son una línea (`hearts` en su `ProductGrid`) y se proponen como T-156 opcional tras integrar T-062 (decisión del usuario).
- Resultado esperado:
  - `components/catalog/WishlistHeart.astro` Props `{ productId: string; slug: string; name: string; saved: boolean; signedIn: boolean; back: string }`. Con sesión: `<form method="post" action="/relojes/{encodeURIComponent(slug)}">` con tres `<input type="hidden">` (`_action`, `product_id`, `volver`) y `IconButton` `type="submit"` `variant="outline"` `size={32}` `icon="heart"` `pressed={saved}`; etiqueta **constante** `Guardar {name} en la lista de deseos` (botón de alternancia: el estado lo da `aria-pressed`; el nombre del reloj distingue los botones repetidos de la página). Sin sesión: `IconButton href={loginUrl(new URL(back, Astro.url))}` con la misma etiqueta y sin `pressed`.
  - `components/catalog/ProductGrid.astro` Props `+ hearts?: { signedIn: boolean; saved: ReadonlySet<string>; back: string }`; `<li id={`reloj-${product.slug}`}>`; si `hearts`: `<WishlistHeart slot="action" … />` dentro de cada `ProductCard`, con `back = hearts.back + '#reloj-' + slug`. Sin `hearts` el marcado queda **igual que hoy** salvo el `id` del `<li>` (las otras páginas que usan `ProductGrid` no cambian de comportamiento).
  - `pages/relojes/index.astro`: la lectura de la lista va en el `Promise.all` del catálogo, solo con sesión (`Astro.locals.session ? wishlistOnce(Astro) : null`); `hearts = result && (!session || list) ? { signedIn: Boolean(session), saved: new Set(list?.items.map((i) => i.product_id)), back: catalogHref(query) } : undefined`, y se pasa a `<ProductGrid hearts={hearts} … />`.
  - **Precondición con T-062 (verificar al empezar; si no se cumple, `BLOCKED`):** el `POST` de T-062, con `volver` distinto de la propia ficha, responde **303 a `volver` tal cual** (sin añadir `?deseos=…` ni reescribirlo; el aviso solo se pinta al volver a la ficha). Si no, el catálogo acabaría en `/relojes?…#reloj-x?deseos=guardado`.
  - Comportamiento conocido: un 409 `wishlist_full` o un 422 desde la tarjeta se muestran en la **ficha** de ese reloj (T-062 responde con la página de la ficha); no se añade un aviso nuevo al catálogo.
- Criterios de aceptación:
  - [ ] Con sesión, cada tarjeta del catálogo muestra un corazón; los relojes guardados salen con `aria-pressed="true"` y relleno; pulsarlo guarda o quita, y se vuelve al **mismo** catálogo (filtros, orden y página conservados) con el corazón actualizado y la tarjeta a la vista (`#reloj-<slug>`); sin JavaScript también.
  - [ ] Sin sesión, el corazón es un enlace a `/ingresar?next=<catálogo con su consulta>`; tras ingresar se vuelve al catálogo; el catálogo anónimo conserva `Cache-Control: public…` y `Vary: Cookie`.
  - [ ] La tarjeta sigue teniendo **un solo** enlace al reloj (el del nombre, ampliado); el corazón no está dentro de ningún `<a>`, no abre la ficha al pulsarlo y su área táctil de 44 px no tapa el enlace fuera de su esquina; el foco por teclado recorre corazón → enlace (el slot está en `.media`, antes de `.body`) como paradas consecutivas por tarjeta, con anillo visible.
  - [ ] Con sesión hay **una** llamada a `GET /wishlist` por carga del catálogo (compartida con la cabecera de T-154); si falla, el catálogo sale completo y sin corazones, con 200.
  - [ ] `volver` es siempre una ruta interna construida desde `catalogHref(query)`: un `?q=` con `//evil`, `\`, saltos de línea o parámetros extra no llegan al formulario.
  - [ ] Página fuera de rango, error 502, filtros inválidos y catálogo vacío siguen funcionando; `ProductGrid` en la ficha (relacionados) y en `dev/products` no cambia.
  - [ ] `ProductCard.astro` queda **sin diferencias** en `git diff`; 360 px sin desplazamiento horizontal; el corazón no oculta el precio ni el nombre; axe con y sin sesión.
- Firmas públicas: `WishlistHeart` Props `{ productId; slug; name; saved; signedIn; back }`; `ProductGrid` Props `+ hearts?: { signedIn; saved; back }`; formulario `POST /relojes/{slug}` con `_action`, `product_id`, `volver` (el de T-062).
- Pruebas obligatorias (qa-reviewer): Container API de `WishlistHeart` (guardado, no guardado, sin sesión, nombre con tildes y comillas, `slug` con caracteres a codificar; campos y valores exactos; sin anidar enlaces); `ProductGrid` con y sin `hearts` (`id` del `<li>`, el slot solo se rellena con `hearts`; la prueba del slot en `product-card.test.ts` sigue en verde); página `/relojes` con `fetch` simulado (con sesión: una sola `GET /wishlist`; sin sesión: ninguna; fallo de la lista → sin corazones; `volver` con consulta y página; consulta hostil; caché con y sin sesión); **E2E con cliente real**: filtrar y paginar → guardar desde la tarjeta → vuelve al mismo catálogo con el corazón marcado → aparece en `/cuenta/lista-de-deseos` y el contador de la cabecera sube → quitar desde la tarjeta; sin sesión → ingresar → vuelve al catálogo; sin JavaScript; teclado (Tab, Enter, Espacio); reloj agotado; **aislamiento** (el corazón del cliente A no se ve para B; un `product_id` ajeno al slug → 400 de T-062); axe; capturas a 360 y 1280 frente a `51:395`; `npm run check`; `npm run build`.
- Diseño (frontend): Figma `51:395` (tarjeta: badge y botón corazón sobre la imagen; `IconButton` circular de 32 px, blanco con borde forest, relleno al guardar, BRIEF §IconButton); ya documentado en `VIEWS.md` §4.2, sin consulta nueva a Figma. Los badges «Nuevo» y «Edición limitada» de la misma tarjeta siguen omitidos (H-02).
- Revisión manual (el usuario): `/relojes` con y sin sesión: guardar un reloj desde la tarjeta con un filtro y la página 2 activos y comprobar que se vuelve al mismo sitio; verlo en `/cuenta/lista-de-deseos`; quitarlo; sin sesión, pulsar el corazón y ver que se vuelve al catálogo tras ingresar.
- Seguridad: el reloj sale de la tarjeta (base de datos) y T-062 lo compara con la ficha; sin precios ni `user_id` en el formulario; `Origin` comprobado en T-062; `volver` pasa por `safeNext`; el HTML con sesión es `private, no-store` y el anónimo no lleva datos por usuario; ocultar el corazón no es un control (la lista la protege el backend).
- Estado inicial: **READY al integrar T-062 y T-154** · Entrega: `feat(ui): corazón de deseos en las tarjetas del catálogo (T-155)`.
- IDs reservados: ninguno (T-156 opcional para los relacionados: lo reserva el Leader si el usuario lo pide).
- Escalar si: T-062 no devuelve 303 a `volver` tal cual o no acepta un `volver` de otra ruta (cambio de una línea en `[slug].astro`: lo hace quien tenga T-062, no T-155); `ProductCard` necesita cambios de marcado; el usuario no acepta que el catálogo con sesión deje de cachearse.

### 11.8 Decisiones que necesitan al usuario o al Leader

| ID | Decide | Pregunta | Opciones | Recomendada |
|---|---|---|---|---|
| D-CP1 | Usuario | Cómo se implementa la compra y el pago en el navegador (cierra D-014 con evidencia) | (A) SSR con formularios `POST` y redirección 303, sin islas con `fetch`, sin ampliar `/bff` y con el pago por SSR (solo `card_last4` llega al servidor de Astro); (B) islas `Cart` y `CheckoutForm` con Preact (VIEWS §8) y `/bff` ampliado a `payments` | **A** (§11.3, CP-1 y CP-2): el token no sale del servidor, no hay superficie nueva, funciona sin JavaScript, D-014 queda en «TypeScript sin framework» y la tarjeta no pasa ni por un proxy; coste: una recarga por acción |
| D-CP2 | Usuario | «Mover al carrito» desde la lista de deseos (D-039.1: «si se quiere, retira») | (A) añade al carrito **y** quita de la lista; (B) solo añade y el reloj sigue guardado | **A**: es lo que dice «mover» (P-WISH-1) y evita duplicar la lista con el carrito |
| D-CP3 | Usuario | Extras que el diseño no dibuja: contadores en la cabecera (T-154) y corazón en cada tarjeta del catálogo (T-155) | (A) diferir: los accesos de la cabecera ya existen y el corazón vive en la ficha y en la lista; (B) hacerlos ya (catálogo y ficha con sesión dejan de cachearse y cada página con sesión hace 1–2 llamadas más) | **A**: no están en Figma, cuestan caché y llamadas, y la compra no los necesita |
| D-CP4 | Usuario → backend-lead | Miniaturas en «Mis pedidos» (H-28; Figma dibuja hasta 2 por tarjeta, `GET /orders` no las trae) | (A) sin miniaturas en la tarjeta (el detalle sí las trae, D-041 P-7); (B) añadir `images` (primeras 2) a `OrderSummaryOut`: cambio compatible con `api-contract-review` y una tarea de backend | **A** en el MVP; **B** si el usuario quiere la fidelidad visual |
| D-CP5 | Leader | Rango de IDs | Reservar **T-151…T-155** para esta pista y confirmar T-061, T-062, T-086 y T-087 de los rangos libres de cart y orders | Confirmar |

**Sin bloqueos de contrato ni de diseño** (ver 11.6). El pago de demostración debe quedar señalado en la interfaz (`MSG_DEMO_PAYMENT`, R-8 de payments): el cartel y la lista `DEMO_CARDS` se **retiran antes de producción** (lista de lanzamiento, junto con el contenido de demostración de D-041 P-9).

### 11.9 Riesgos de la compra

- **R-C1 (pedido sin pago):** crear el pedido y pagarlo son dos llamadas; si el pago falla, el cliente deja un pedido `pendiente_pago` que retiene stock hasta 30 minutos y cuenta para el tope de 3 pedidos sin pagar. Mitigación: la pantalla de pago y «Pagar» del detalle lo retoman; vence solo (D-017) y se puede cancelar.
- **R-C2 (clave y recarga):** las claves de idempotencia viven en el HTML de la página; volver atrás y reenviar reutiliza la misma clave y devuelve el mismo pedido y el mismo intento (comportamiento deseado). Una clave de pago de otro pedido da 409 `idempotency_key_reused` → `MSG_REQUEST_REUSED`.
- **R-C3 (JavaScript):** sin JavaScript no se puede pagar (la tarjeta se valida y se trunca en el navegador); `MSG_CARD_REQUIRED` y el `<noscript>` lo explican. Es el precio de que la tarjeta nunca viaje.
- **R-C4 (envío gratis, texto fijo):** el carrito y el checkout dicen «Envío gratuito» por D-040.2 porque la API del carrito no devuelve envío; si algún día hay tarifa (`shipping_amount > 0`), esos textos y `OrderSummary` deben leerla del servidor (cambio de contrato de cart).
- **R-C5 (despliegue):** detrás de Caddy con HTTPS, sin `security.allowedDomains` todos los `POST` de la tienda darían 403 por `Origin` (N-9); es una condición de T-018, no de este plan.
- **R-C6 (cuenta atrás):** usa los segundos del servidor al renderizar y un reloj monotónico; no recarga la página al llegar a 0 (el siguiente `GET` ya refleja `expirado`).
- **R-C7 (`/bff`):** este plan no lo usa; su lista permitida (`cart|wishlist|orders`) queda como superficie sin consumidor y T-018 puede recortarla.
- **R-C8 (carreras de stock):** el stock real lo decide el backend al crear el pedido; entre el carrito y «Confirmar» otro cliente puede reservar: se traduce el 409 `insufficient_stock` y se vuelve al carrito.

### 11.10 Traspaso de la planificación (T-060)

#### Traspaso T-060 (plan de la compra del cliente) — 2026-11-28 — frontend-lead
1. Estado final: IN_REVIEW (solo documentación; el Leader revisa y hace el commit).
2. Cambios: sección §11 de este STATUS con 16 paquetes (T-151, T-152, T-061, T-081, T-097, T-060, T-069, T-098, T-083, T-086, T-087, T-082, T-062, T-153 y los opcionales T-154 y T-155), contratos 11.5, reglas RT-C y decisiones D-CP1…D-CP5; avisos en los STATUS de cart, wishlist, orders y payments; filas de `tasks.md`; ajustes en `VIEWS.md`.
3. Archivos: `docs/modules/ui/STATUS.md`, `docs/modules/{cart,wishlist,orders,payments}/STATUS.md`, `docs/agents/tasks.md`, `docs/design_ui/VIEWS.md`.
4. Decisiones tomadas: CP-1…CP-7 (§11.3), propuestas; D-CP1…D-CP5 pendientes (§11.8).
5. Pruebas: ninguna (documentación). Se leyó el OpenAPI del backend en marcha y se cotejó cada tipo de 11.5.3 (11.5.4).
6. No ejecutadas: todas (no hay código).
7. Dependencias pendientes: D-CP5 (IDs) para delegar; D-CP1 antes de la ola 2.
8. Riesgos: R-C1…R-C8 (§11.9).
9. Preguntas: §11.8.
10. Documentación actualizada: este STATUS, los cuatro STATUS de módulo, `tasks.md`, `VIEWS.md`.
11. Siguiente acción: el Leader reserva los IDs y lanza la ola 1 (T-151 ∥ T-152 ∥ T-061 ∥ T-081 ∥ T-097) con `qa-reviewer` en paralelo.
12. Commits: ninguno — preparado. Mensaje: `docs(ui): paquetes de la compra del cliente (T-060)`.
- **N-13 (D-051):** D-CP1 A, D-CP2 A, **D-CP3 B** (T-154 y T-155 dejan de ser opcionales: se completan sus paquetes y se hacen tras el flujo principal), D-CP4 A, D-CP5 IDs T-151…T-155 confirmados.
- **N-14 (ola 2 de la compra):** el E2E completo de toda la suite no se pudo cerrar dos veces con varias QA en paralelo (memoria y datos compartidos; una prueba de T-060 publicaba un producto de 120 caracteres que rompía otras suites, ya corregido). Se ejecuta en la ventana de T-153, sin otras suites activas.
- **N-15 (T-154, cerrada por T-172, a55f67d):** con sesión, `/carrito`, `/cuenta/lista-de-deseos` y la ficha leen `/cart` o `/wishlist` dos veces (la página y la cabecera), porque las páginas no usan el memo de `counts.ts`. Mejora futura: que lo reutilicen. Las páginas prerenderizadas (`/nosotros`, `/privacidad`, `/terminos`) no muestran contadores (D-W2 = A por defecto).
- **N-16 (T-155, cerrada por T-172, a55f67d):** `WishlistHeart` duplica en una línea `loginUrl` de `lib/server/guard.ts` (los componentes no importan `lib/server`); una prueba fija que ambos coinciden. Mejora futura: moverlo a un módulo puro como `lib/safe-next.ts`. El corazón en «relacionados» de la ficha queda fuera (D-W1 = A por defecto).
- **N-14 cerrada (T-153):** la suite E2E completa (2654 pruebas) se ejecutó sin otras suites activas, en unos 23 min por pasada: 2002 passed, 21 failed, 603 skipped (móvil con escritura). Precondición: `npm run build` antes de la suite (catalog-filterbar, catalog-states, home-degraded y product-detail-stub usan `dist/server/entry.mjs`).
- **N-17 → T-157 (qa-reviewer, solo pruebas):** pruebas desactualizadas, no defectos del producto. A1: `product-detail.spec.ts:93,110` y `product-detail-stub.spec.ts` exigen 0 botones en `main`, pero T-062 añadió «Añadir al carrito» y el corazón. A2: `t126-session.spec.ts:156,211` esperan `no-store` exacto y el middleware (T-154) da `private, no-store`. A3: `t143-store-regression.spec.ts` tiene huellas caducas por T-062/T-154/T-155 (recapturar con `T143_CAPTURE=1`). N-7: `t128-register.spec.ts:469` lee el contraste en mitad de la transición de 150 ms (`expect.poll`). C2: los helpers de prueba borran el usuario de Auth sin su perfil y dejan perfiles huérfanos (702 → 757).
- **N-18 (MENOR):** una cookie de sesión inventada hace que `@supabase/ssr` escriba un aviso con traza en la consola del servidor; la respuesta es 302 y no hay fuga.
- **N-19 (cerrada por T-158, 9aeffcb):** `app.profiles` no tiene FK hacia `auth.users`, así que borrar un usuario de Auth deja su perfil huérfano (757 en la BD local, restos de las suites). Los helpers de QA ya borran el perfil. Propuesta: FK `user_id → auth.users(id)`, previa limpieza de los huérfanos (migración revisada con `database-migration-review`).
- **T-171 (9c700e8):** cierra N-11 y unifica `MSG_STATE_CHANGED`. N-7: un `npm test` dio un fallo intermitente en una prueba con `'1990-05-17'` (checkout o cuenta, no tocada por T-171) que pasó en las dos ejecuciones siguientes.
- **T-172 (a55f67d):** cierra N-15 y N-16. Pendiente menor: `/checkout` sigue leyendo `/cart` dos veces (la página y la cabecera), porque no llama a `remember`; se arregla con una línea si hace falta.

## 12. Inventario y Promociones (T-211…T-216) — plan de implementación (D-064)

> Planificado el 2026-11-29 por frontend-lead. Alcance: D-064 (Inventario y Promociones entran en el MVP; Clientes y Auditoría quedan para después). Diseño: `docs/design_ui/VIEWS.md` §12.9 (sección `backoffice-inv-promo` `235:2039` del archivo de Figma; **pendiente de aprobación escrita del usuario**). Contratos: el OpenAPI de `/api/v1/inventory/admin/*` y `/api/v1/promotions/admin/*` leído del backend el 2026-11-29 y cotejado con `inventory/SPEC.md` §7 y `promotions/SPEC.md` §7. **Sin código:** este bloque solo contiene paquetes. La parte de backoffice de **T-054** queda sustituida por T-214 y T-216 (nota en `promotions/STATUS.md`).

### 12.1 Plan

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-211 | Cliente de API y utilidades de inventario (`admin-inventory.ts`, `lib/admin/inventory.ts`) | frontend-dev + qa-reviewer | T-144 | READY |
| T-213 | Cliente de API y utilidades de promociones (`admin-promotions.ts`, `lib/admin/promotions.ts`) | frontend-dev + qa-reviewer | T-144 | READY |
| T-212 | Pantalla `/admin/inventario`: lista, filtros y umbral; activa «Inventario» en el menú | frontend-dev + qa-reviewer | T-142, T-143, T-211; **aprobación de los frames `bo/07…`** | BLOCKED (aprobación del usuario en Figma) |
| T-215 | Detalle `/admin/inventario/[product_id]`: cifras, movimientos, formulario y confirmación de merma; enlace de H-B12 | frontend-dev + qa-reviewer | T-211, T-212; **aprobación de `bo/08…`** | BLOCKED (aprobación) |
| T-214 | Pantalla `/admin/promociones`: lista y filtros; activa «Promociones» en el menú | frontend-dev + qa-reviewer | T-142, T-143, T-213; **aprobación de `bo/09…`** | BLOCKED (aprobación) |
| T-216 | Formulario `/admin/promociones/nueva` y `/[promotion_id]`: alta, edición, activar y desactivar | frontend-dev + qa-reviewer | T-213, T-214; **aprobación de `bo/10…`** | BLOCKED (aprobación) |

IDs T-211…T-216 reservados a esta pista (el Leader los confirma; T-210 es el CHANGELOG). El precio promocional en la tienda (la otra mitad de T-054) **ya existe**: `ui/Price.astro` recibe `originalPrice` y `discountAmount` y lo usan el catálogo, la ficha, el carrito y la lista de deseos; se verifica en la revisión manual de T-216, sin paquete nuevo.

### 12.2 Orden y paralelismo (rutas disjuntas)

```
Ola 1   T-211 ∥ T-213            (sin interfaz; ya se pueden delegar)
Ola 2   T-212 ∥ T-214            (tras la aprobación de Figma; cada una cambia UNA línea de nav.ts)
Ola 3   T-215 ∥ T-216
```
- **Dueños de archivos:** `lib/api/admin-inventory.ts` y `lib/admin/inventory.ts` → T-211; `lib/api/admin-promotions.ts` y `lib/admin/promotions.ts` → T-213 (cada una con sus textos `MSG_*`, sin tocar `lib/admin/messages.ts`, para evitar solapes). `components/admin/Inventory*`, `Threshold*`, `Stock*`, `Movement*` → T-212 y T-215 (cada una los suyos); `components/admin/Promotion*` → T-214 y T-216. `lib/admin/nav.ts`: T-212 cambia solo `inventario` y T-214 solo `promociones`. `ui/ConfirmDialog.astro`: solo T-215, de forma aditiva.
- QA y desarrollador reciben el mismo paquete (firmas cerradas); QA escribe `frontend/tests/**` y `frontend/e2e/**`, el desarrollador solo `frontend/src/**`. El ayudante E2E de administrador (`frontend/e2e/helpers/admin.ts`) ya existe.
- **Condición para las olas 2 y 3:** el usuario aprueba por escrito los frames (VIEWS §12.9). T-211 y T-213 no dependen de ella.

### 12.3 Decisiones de arquitectura (las cierra frontend-lead; las de contenido van al usuario en §12.7)

- **AIP-1 Rutas y renderizado.** Todo SSR con `requireAdmin` y el transporte de servidor (AB-1, AB-2); sin proxy. GET de listados con la consulta en la URL; mutaciones por `POST` de la propia página con PRG (AB-3, RT-B1…RT-B3).
  - `/admin/inventario`: `GET` (`?status&q&page`) y `POST` con `intent=threshold`.
  - `/admin/inventario/[product_id]`: `GET` y `POST` del movimiento.
  - `/admin/promociones`: `GET` (`?status&scope&page`).
  - `/admin/promociones/nueva`: `GET` y `POST`.
  - `/admin/promociones/[promotion_id]`: `GET` y `POST` con `intent` ∈ `save`, `activate`, `deactivate`.
- **AIP-2 Aviso de éxito.** Tras un PRG la página muestra un `Notice` con `role="status"` según `?ok=` de una **lista cerrada** (`umbral`, `movimiento`, `creada`, `guardada`, `activada`, `desactivada`); un valor desconocido se ignora y nada del servidor se refleja en el aviso.
- **AIP-3 Confirmación de la merma (D-IP3).** Sin JavaScript el formulario se envía directo y el servidor valida. Con JavaScript (mejora progresiva, `<script>` de Astro del componente), si el tipo es `merma` se abre `ui/ConfirmDialog` con la cantidad escrita y su botón confirma el formulario. Si `ConfirmDialog` no sirve tal cual (su `<form>` interno), T-215 añade una prop opcional **aditiva**, sin cambiar a los usos existentes.
- **AIP-4 Fechas de Lima.** `lib/admin/promotions.ts` convierte `datetime-local` (`aaaa-mm-ddThh:mm`, hora de Lima) a UTC sumando 5 h por aritmética de enteros sobre `Date.UTC` (Lima no tiene horario de verano) y a la inversa; nunca interpreta cadenas locales con `new Date(string)`.
- **AIP-5 `PATCH` completo (H-P4).** La edición envía el conjunto coherente completo (`name`, `kind`, `percent_off` o `amount_off`, `scope`, `product_ids` o `category_id`, `starts_at`, `ends_at`), con `null` explícito en lo que no corresponde; el servidor valida el resultado (R14).
- **AIP-6 Selector de relojes (D-IP1).** `PromotionProductPicker` pinta una lista de casillas con los primeros 48 relojes de `listAdminProducts` (borradores con su etiqueta) dentro de un `fieldset`; el filtro por texto es una isla opcional (`islands/product-filter.ts`, sin dependencias) que solo oculta filas. Sin JavaScript se elige en la lista completa.
- **AIP-7 Estados.** `stockPill` y `promotionPill` usan los 7 tonos existentes (VIEWS §12.9); no se añaden variantes a `StatusPill`.
- **AIP-8 Estados de vista.** Como RT-3 y AB-5: **cargando** no se pinta en SSR (los frames `bo/07c` y `bo/09c` son referencia); sí vacío, error con «Reintentar», 422, 409 y éxito.

### 12.4 Reglas transversales

RT-1…RT-12 y RT-B1…RT-B11 aplican. Además:
- **RT-IP1 Sin cálculos.** El cliente no calcula disponibilidad, estado de promoción, descuentos, precios vigentes ni la diferencia de un ajuste; muestra lo que devuelve el servidor. «Activar» y «Desactivar» dependen de `is_active`.
- **RT-IP2 Textos del servidor.** `name`, `note`, SKU y nombres de relojes se pintan como texto; los mensajes de `ApiError` no se muestran: se traducen por `code`, `type` y `loc`. En el 409 las cifras (`details.on_hand`, `details.reserved`) se insertan en el texto propio.
- **RT-IP3 Identidad.** Ningún cuerpo lleva `actor_id`, `user_id` ni importes calculados; el actor lo pone el servidor por la sesión.
- **RT-IP4 Menú.** Al activar una entrada de `nav.ts` se cambia solo su `enabled`; el resto del archivo no se toca.

### 12.5 Paquetes de tarea (PROTOCOL §3)

Todos: skills `frontend-module-implementation`, `modern-web-guidance` y `frontend-design`; revisión de frontend-lead con la lista de `DESIGN.md` §9 y capturas de Playwright frente a los frames (1440 y 375). Los nodos están en VIEWS §12.9.

### T-211 — Cliente de API y utilidades de inventario
- Objetivo: la capa tipada de acceso a stock, movimientos y umbral, y las funciones puras que usarán T-212 y T-215, sin interfaz.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: inventory (frontend, backoffice) · Requisitos: RF06.04, RF06.06, D-027
- Leer: `inventory/SPEC.md` §4 (INVENTORY-R5, R6, R9) y §7; VIEWS §12.9 (filas de inventario); `lib/api/{http,admin-inventory}.ts`; `lib/admin/{status,money,errors,messages}.ts` (patrón); el OpenAPI (`/api/v1/inventory/admin/*`) para cotejar cada tipo.
- Contratos aplicables: `GET /inventory/admin/stock`, `GET /inventory/admin/stock/{product_id}`, `POST …/movements`, `GET` y `PATCH /inventory/admin/settings`.
- Dependencias: T-144 (DONE).
- Puede modificar: `frontend/src/lib/api/admin-inventory.ts` (amplía `listStock`), `frontend/src/lib/admin/inventory.ts` (nuevo).
- Protegido: `lib/api/{http,server,browser}.ts`, `lib/admin/messages.ts` y el resto de `lib/admin/**`, `lib/format.ts`, `components/**`, `pages/**`.
- Resultado esperado: las firmas de abajo, con cuerpos y consultas exactos; las constantes `MSG_INV_*` viven en `lib/admin/inventory.ts` (permiso, no disponible, nota obligatoria, cantidad inválida, ajuste sin cambio, stock reservado, stock insuficiente).
- Criterios de aceptación:
  - [ ] Cada función usa el método, la ruta y la consulta del OpenAPI; el `id` va codificado en la ruta; ninguna usa `fetch` directo.
  - [ ] `recordMovement` envía solo `kind`, `quantity` y, si hay texto, `note` recortada; nunca `venta`.
  - [ ] `listStock` envía solo `q`, `status`, `page` y `page_size` (lista cerrada).
  - [ ] `parseInventoryQuery` descarta claves ajenas, `status` fuera de los 4 valores, `q` de más de 100 caracteres (recortado) y `page` fuera de 1…1000; `inventoryQueryString` es estable y omite `page=1`.
  - [ ] `parseMovementForm` exige un entero estricto (`/^\d+$/`, hasta 2 147 483 647): 0 solo en `ajuste_inventario`, 1 o más en los demás; nota recortada de hasta 500 caracteres y obligatoria en `merma` y `ajuste_inventario`; una nota solo de espacios cuenta como ausente. Es **ayuda de formato**: el servidor decide.
  - [ ] `parseThreshold` acepta enteros de 1 a 2 147 483 647 y rechaza `''`, `0`, `-1`, `1.5`, `1e3` y más de 10 dígitos.
  - [ ] `inventoryFieldErrors` traduce 422 por `loc` (`kind`, `quantity`, `note`) y `no_change`; `conflictMessage` convierte 409 `stock_reserved` e `insufficient_stock` en texto con `details.on_hand` y `details.reserved`, y devuelve `null` para otros errores.
  - [ ] `stockPill` cubre los 4 estados con el mapa de VIEWS §12.9; `signedDelta(4)` → `+4`, `signedDelta(-2)` → `−2` (signo menos tipográfico); `shortId` devuelve los 8 primeros caracteres o `—` si es `null`.
- Firmas públicas:
  - `lib/api/admin-inventory.ts`: `StockMovementKind` (`entrada` | `ajuste_inventario` | `merma` | `devolucion` | `venta`); `MovementInputKind` (sin `venta`); `StockMovement { id: number; product_id; kind; quantity_delta: number; on_hand_after: number; note: string | null; actor_id: string | null; order_id: string | null; created_at }`; `StockItemDetail = StockItem & { movements: StockMovement[] }`; `MovementInput { kind: MovementInputKind; quantity: number; note?: string | null }`; `InventorySettings { low_stock_threshold: number }`; `getStock(t, productId)`, `recordMovement(t, productId, input)`, `getInventorySettings(t)`, `updateInventorySettings(t, threshold)`.
  - `lib/admin/inventory.ts`: `STOCK_STATUSES`, `STOCK_STATUS_LABEL`, `stockPill(s) → { label; tone }`, `MOVEMENT_KIND_LABEL`, `MOVEMENT_INPUT_OPTIONS: readonly { value: MovementInputKind; label: string; hint: string }[]`, `parseInventoryQuery(sp: URLSearchParams)`, `inventoryQueryString(q)`, `parseMovementForm(fd: FormData)`, `parseThreshold(text)`, `signedDelta(n)`, `shortId(id)`, `inventoryFieldErrors(e)`, `conflictMessage(e)`.
- Pruebas obligatorias (qa-reviewer): unitarias con `fetch` simulado de cada función (método, ruta, consulta, cuerpo, `Authorization` solo con token, 401/403/404/409/422/503 → `ApiError` con `status`, `code` y `details`); tabla de bordes de `parseMovementForm`, `parseThreshold` y `parseInventoryQuery`; `stockPill`; `signedDelta`; `conflictMessage`; prueba de fuente: `lib/admin/**` y `lib/api/admin-*.ts` no importan de `astro:env` ni de `lib/server`; `npm run check`; `npm run build`.
- Diseño (frontend): no aplica (textos y mapa de estados de VIEWS §12.9).
- Revisión manual (el usuario): ninguna visible.
- Seguridad: nada de importes ni cifras calculadas; el actor sale de la sesión; ninguna petición con `user_id` ni `actor_id`.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): cliente de API y utilidades de inventario (T-211)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI discrepa de este paquete (se corrige con `api-contract-review` antes de seguir), o `listStock` ya no acepta `status`.

### T-213 — Cliente de API y utilidades de promociones
- Objetivo: la capa tipada de acceso a las promociones y las funciones puras (estado, textos, fechas de Lima, formulario) que usarán T-214 y T-216, sin interfaz.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: promotions (frontend, backoffice) · Requisitos: RF09.01, RF09.02, D-015, D-037
- Leer: `promotions/SPEC.md` §4 (PROMOTIONS-R1…R5, R8…R10, R14) y §7; VIEWS §12.9 (filas de promociones y huecos H-P1…H-P5); `lib/api/{http,admin-catalog}.ts`; `lib/admin/{money,status,errors}.ts`; el OpenAPI (`/api/v1/promotions/admin/*`).
- Contratos aplicables: `GET`/`POST /promotions/admin/promotions`, `GET`/`PATCH …/{id}`, `POST …/{id}/activate` y `…/deactivate`.
- Dependencias: T-144 (DONE).
- Puede modificar: `frontend/src/lib/api/admin-promotions.ts` y `frontend/src/lib/admin/promotions.ts` (nuevos).
- Protegido: `lib/api/{http,server,browser,admin-catalog}.ts`, `lib/admin/messages.ts` y el resto de `lib/admin/**`, `lib/format.ts`, `components/**`, `pages/**`.
- Resultado esperado: las firmas de abajo; textos `MSG_PROMO_*` dentro de `lib/admin/promotions.ts`.
- Criterios de aceptación:
  - [ ] Cada función usa el método, la ruta y la consulta del OpenAPI; `listPromotions` envía solo `status`, `scope`, `page` y `page_size` (≤ 48).
  - [ ] `createPromotion` y `updatePromotion` envían exactamente las claves recibidas; `activatePromotion` y `deactivatePromotion` no llevan cuerpo.
  - [ ] `limaLocalToUtcIso('2026-12-01T00:00')` → `2026-12-01T05:00:00Z`; `limaLocalToUtcIso('2026-12-31T23:59')` → `2027-01-01T04:59:00Z`; `utcIsoToLimaLocal` es su inversa; rechaza `''`, fechas inexistentes (`2026-02-30T10:00`) y formatos distintos; sin `new Date(string)` sobre texto local.
  - [ ] `parsePromotionForm` construye el conjunto coherente: `percent` → `percent_off` entero 1–90 y `amount_off: null`; `fixed_amount` → `amount_off { amount, currency: 'PEN' }` con `parseSoles` y `percent_off: null`; `products` → `product_ids` (1–100 distintos, sin repetidos) y `category_id: null`; `category` → `category_id` y `product_ids: null`; `catalog` → ambos `null`. Es **ayuda de formato**: el servidor valida (R1, R2, R4).
  - [ ] `promotionFieldErrors` traduce 422 por `loc` (`name`, `percent_off`, `amount_off`, `product_ids`, `category_id`, `starts_at`, `ends_at`); nunca expone `msg`.
  - [ ] `promotionPill` cubre los 4 estados con el mapa de VIEWS §12.9; `discountLabel` formatea `percent_off` (`15 %`) o `formatMoney(amount_off)` sin calcular; `scopeLabel` da «N productos», «Categoría: X» o «Todo el catálogo».
  - [ ] `parsePromotionQuery` descarta claves ajenas, `status` y `scope` fuera de lista y `page` fuera de 1…1000; `promotionQueryString` es estable y omite `page=1`.
- Firmas públicas:
  - `lib/api/admin-promotions.ts`: `PromotionKind` (`percent` | `fixed_amount`), `PromotionScope` (`products` | `category` | `catalog`), `PromotionStatus` (`inactive` | `scheduled` | `active` | `expired`), `PromotionCategoryRef { id; slug; name }`, `PromotionSummary { id; name; kind; percent_off: number | null; amount_off: Money | null; scope; category: PromotionCategoryRef | null; starts_at; ends_at; is_active: boolean; status; product_count: number; created_at; updated_at }`, `PromotionProduct { id; sku; name; list_price: Money; price: Money }`, `PromotionDetail = PromotionSummary & { products: PromotionProduct[] }`, `PromotionInput { name; kind; percent_off?: number | null; amount_off?: Money | null; scope; product_ids?: string[] | null; category_id?: string | null; starts_at: string; ends_at: string }`, `PromotionPatch = Partial<PromotionInput>`; `listPromotions(t, q)`, `getPromotion(t, id)`, `createPromotion(t, input)`, `updatePromotion(t, id, patch)`, `activatePromotion(t, id)`, `deactivatePromotion(t, id)`.
  - `lib/admin/promotions.ts`: `PROMOTION_STATUSES`, `PROMOTION_STATUS_LABEL`, `promotionPill(s)`, `PROMOTION_SCOPES`, `PROMOTION_SCOPE_LABEL`, `discountLabel(p)`, `scopeLabel(p)`, `parsePromotionQuery(sp)`, `promotionQueryString(q)`, `limaLocalToUtcIso(local)`, `utcIsoToLimaLocal(iso)`, `parsePromotionForm(fd)` → `{ ok: true; input: PromotionInput } | { ok: false; errors: Partial<Record<'name'|'percent_off'|'amount_off'|'product_ids'|'category_id'|'starts_at'|'ends_at', string>> }`, `promotionFieldErrors(e)`.
- Pruebas obligatorias (qa-reviewer): unitarias con `fetch` simulado de cada función; tablas de bordes de `limaLocalToUtcIso` (fin de año, 29 de febrero de un año bisiesto, medianoche), `parsePromotionForm` (los 6 cruces tipo × alcance, 0 y 101 relojes, repetidos, `percent_off` 0, 1, 90 y 91, `amount_off` `''`, `0`, `1250.50`), `parsePromotionQuery`, `promotionPill`, `scopeLabel`; prueba de fuente (sin `astro:env` ni `lib/server`); `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible.
- Seguridad: nada de descuentos ni precios calculados (RN-09); `name` como texto; ningún cuerpo con ids ajenos al formulario.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): cliente de API y utilidades de promociones (T-213)`.
- IDs reservados: ninguno.
- Escalar si: el `PATCH` con `null` explícito para el tipo o el alcance que sobra devuelve 422 en el OpenAPI en marcha (H-P4: se decide con backend-lead si basta enviar solo los campos que cambian), o `amount_off` no acepta el `Money` de `parseSoles`.

### T-212 — Pantalla `/admin/inventario`: lista, filtros y umbral
- Objetivo: el administrador ve el stock de cada reloj con su disponibilidad, filtra por estado y texto, abre el detalle y cambia el umbral de stock bajo; «Inventario» sale de «Pronto».
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: inventory (frontend, backoffice) · Requisitos: RF06.04, RF13.03, D-027, D-064
- Leer: VIEWS §12.9 (frames `bo/07`, `07b`, `07d`, `07e`, `07m`; fila «Inventario, lista»); §10.3–10.5 y T-084 (patrón de listado); T-211; `components/ui/{DataTable,Chip,Pagination,EmptyState,Notice,StatusPill,Field,Button}.astro`.
- Contratos aplicables: `GET /inventory/admin/stock?q&status&page&page_size`, `GET` y `PATCH /inventory/admin/settings`.
- Dependencias: T-142, T-143, T-211; **aprobación de los frames por el usuario**.
- Puede modificar: `frontend/src/pages/admin/inventario/index.astro`, `frontend/src/components/admin/{InventoryFilters,InventoryTable,ThresholdForm}.astro`, `lib/admin/nav.ts` (solo `inventario`) y los destinos del panel: `components/admin/DashboardKpis.astro` («Stock bajo» → `/admin/inventario?status=low_stock`) y `DashboardAlerts.astro` (hoy todas las alertas enlazan a `/admin/productos`; las de stock bajo y agotado pasan a `/admin/inventario?status=low_stock` y `?status=out_of_stock`, y lo demás no cambia).
- Protegido: `pages/admin/inventario/[product_id].astro` (T-215), `lib/api/**`, `lib/admin/**` salvo `nav.ts`, el resto de `components/**`.
- Resultado esperado: formulario de filtros **GET** (funciona sin JavaScript): `Field type="search"` «Buscar» (nombre o SKU, hasta 100 caracteres), «Aplicar» y «Limpiar», y `Chip` de enlace por disponibilidad (Todos y los 4 estados) con el activo en amarillo. Tabla con `DataTable` (reloj con SKU y «Borrador» si `product_status = 'draft'` enlazando a `/admin/inventario/{product_id}`, en almacén, reservado, disponible, `StatusPill` de `stockPill`) y `Pagination` que conserva los filtros. Tarjeta del umbral: texto «N unidades disponibles o menos» y «Cambiar» (con JavaScript abre el formulario en línea; sin él, `?editar=umbral` lo muestra); `POST` con `intent=threshold` valida con `parseThreshold` y llama a `updateInventorySettings`; 422 → error junto al campo y sin perder lo escrito; éxito → 303 `?ok=umbral`. La página pide stock y umbral en paralelo; si falla uno de los dos se pinta el error con «Reintentar».
- Criterios de aceptación:
  - [ ] La consulta se construye solo con `parseInventoryQuery`; `?status=otro`, `?page=0` y `?q=` con 101 caracteres no rompen la página.
  - [ ] Filtrar por estado y texto devuelve las filas del backend; cambiar un filtro vuelve a `page=1`; la paginación conserva los filtros.
  - [ ] Vacío (con filtros), error (503/red) y 422 del umbral se distinguen; el 403 y el 401 usan `adminErrorResponse`.
  - [ ] Cada fila muestra disponibilidad con punto y texto, y las cifras tal como llegan; sin cálculos en el cliente.
  - [ ] El `h1` es «Inventario»; la tabla tiene `caption`; el enlace del reloj es el único foco de la fila; los chips son enlaces con `aria-current` en el activo.
  - [ ] «Inventario» queda habilitado en el menú (y en el menú móvil) y las otras entradas no cambian; los enlaces del panel apuntan al listado filtrado.
  - [ ] Sin JavaScript se filtra, se pagina y se cambia el umbral.
- Firmas públicas: `InventoryFilters` Props `{ values: { q?: string; status?: StockStatus }; error?: string; action: string; hrefForStatus: (s: StockStatus | null) => string }`; `InventoryTable` Props `{ items: readonly StockItem[]; backQuery: string }`; `ThresholdForm` Props `{ value: number; editing: boolean; error?: string; action: string }`. Ruta `GET /admin/inventario?status&q&page&editar` y `POST /admin/inventario` (`intent=threshold`, `low_stock_threshold`).
- Pruebas obligatorias (qa-reviewer): Container API de `InventoryFilters`, `InventoryTable` (los 4 estados, «Borrador», cifras, enlaces) y `ThresholdForm` (vista, edición, error); página con `fetch` simulado (consulta exacta enviada, vacío, error, 422, 403, 401, `?ok=umbral`, `?ok=otro` ignorado); E2E con administrador y relojes sembrados con stock distinto (usa la semilla de T-209 y movimientos de la suite): filtros, búsqueda por SKU, paginación, cambiar el umbral y ver que un reloj pasa a «Stock bajo», enlace al detalle; `nav.ts` (la entrada habilitada); axe; capturas de `236:2062`, `236:2608`, `236:3387`, `236:3759` a 1440 y de `240:3688` a 375; `npm run check`; `npm run build`.
- Diseño (frontend): `236:2062`, `236:2608`, `236:3387`, `236:3759`, `240:3688` (VIEWS §12.9), una consulta cada uno; `236:2980` (cargando) **no se implementa en SSR** (AIP-8). Importes: no hay en esta pantalla.
- Revisión manual (el usuario): `/admin/inventario` con varios relojes; probar cada chip, buscar un SKU, cambiar el umbral a 5 y comprobar que más relojes pasan a «Stock bajo», y el enlace al detalle; el panel `/admin` lleva a esta lista desde «Stock bajo».
- Seguridad: solo lectura salvo el umbral; `q` se envía como parámetro y se pinta escapado; `Origin` y `formData()` como RT-B1/RT-B2; `no-store`; el rol real lo comprueba el backend.
- Estado inicial: BLOCKED (aprobación escrita de los frames en Figma, D-064) → READY al integrar T-211 · Entrega: RT-B11; `feat(ui): inventario del backoffice, lista y umbral (T-212)`.
- IDs reservados: ninguno.
- Escalar si: el backend no filtra como describe VIEWS §12.9, la tabla de 6 columnas no cabe en 1116 px sin romper la retícula, o el usuario pide cambiar el mapa de tonos (D-IP5).

### T-215 — Detalle de inventario, movimientos y confirmación de merma
- Objetivo: el administrador abre un reloj, ve su stock y su historial, registra un movimiento (entrada, ajuste de inventario, merma o devolución) con nota y confirma una merma antes de enviarla; el diálogo de cancelar un pedido pagado enlaza al inventario (H-B12).
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: inventory (frontend, backoffice) · Requisitos: RF06.04, RF06.06, INVENTORY-R5, R6, R9
- Leer: VIEWS §12.9 (frames `bo/08`…`08f`, `08m`; fila «Inventario, detalle»; regla «Merma»); T-211, T-212; `components/ui/{ConfirmDialog,RadioGroup,Textarea,Field,Notice,DataTable,StatusPill}.astro`; `components/admin/{KpiCard,OrderActions}.astro` (patrón de diálogo y de `POST`); `lib/admin/status.ts` (`cancelCopy`).
- Contratos aplicables: `GET /inventory/admin/stock/{product_id}`, `POST …/movements` (201; 404, 409 `insufficient_stock` y `stock_reserved`, 422 `validation_error` y `no_change`), `GET /inventory/admin/settings`.
- Dependencias: T-211, T-212; **aprobación de los frames**.
- Puede modificar: `frontend/src/pages/admin/inventario/[product_id].astro`, `frontend/src/components/admin/{StockSummary,MovementForm,MovementsTable}.astro`, `components/ui/ConfirmDialog.astro` (solo una prop opcional aditiva, si hace falta, AIP-3), `components/admin/OrderActions.astro` (el enlace de H-B12 en el diálogo de cancelar un pedido pagado o en preparación) y `components/admin/DashboardStock.astro` (enlace de cada fila a `/admin/inventario/{product_id}`).
- Protegido: `lib/api/**`, `lib/admin/**`, `pages/admin/inventario/index.astro` (T-212) y el resto de `components/**`.
- Resultado esperado: cabecera (volver a `/admin/inventario`, nombre, SKU, `StatusPill` de publicación, «Editar producto» a `/admin/productos/{id}`), cuatro `KpiCard` (en almacén, reservado, disponible, disponibilidad con el umbral), formulario «Registrar movimiento» con `RadioGroup` (4 tipos con su ayuda), «Cantidad» (la etiqueta pasa a «Cantidad contada» en el ajuste) y «Nota» (`Textarea`, obligatoria en `merma` y `ajuste_inventario`), y `MovementsTable` (fecha `dd/mm/aaaa hh:mm` de Lima, motivo, cambio con signo, stock final, nota, registrado por; en `venta`, «Pedido · ver» a `/admin/pedidos/{order_id}`; vacío «Sin movimientos todavía»). Errores: 422 por campo con `inventoryFieldErrors` y resumen; 422 `no_change` → «La cantidad contada coincide con el stock actual; no hay nada que registrar.»; 409 → `Notice` de error con `conflictMessage`; 404 → `/404`. Éxito → 303 `?ok=movimiento`. Confirmación de la merma con `ConfirmDialog` (AIP-3), con el texto de VIEWS §12.9. H-B12: en el diálogo de cancelar un pedido pagado, tras «El stock no se repone automáticamente.», el enlace «Registrar la devolución en Inventario» a `/admin/inventario`.
- Criterios de aceptación:
  - [ ] El cuerpo del `POST` lleva solo `kind`, `quantity` y `note`; `quantity` es entero; nunca hay `venta`, `actor_id` ni cifras derivadas.
  - [ ] Cada tipo muestra su ayuda; el ajuste cambia la etiqueta a «Cantidad contada» y admite 0; los demás exigen 1 o más (como ayuda; manda el servidor).
  - [ ] 422, 409, `no_change` y 404 se distinguen y conservan lo escrito; el 409 usa las cifras del servidor.
  - [ ] Con JavaScript, la merma abre el diálogo con «Se descontarán N unidades de «nombre» del stock…» (N es lo escrito) y confirmar envía; cancelar vuelve al formulario con el foco; el diálogo no aparece en los otros tipos. Sin JavaScript el formulario se envía directo.
  - [ ] Tras registrar, la tabla muestra el movimiento más reciente primero y las cifras nuevas del servidor; `?ok=movimiento` pinta `role="status"`.
  - [ ] `note` y nombres como texto (sin HTML); `actor_id` abreviado; fechas en Lima.
  - [ ] El enlace de H-B12 aparece solo en los pedidos que no reponen stock (`pagado` y `en_preparacion`) y no cambia el resto del diálogo.
  - [ ] Teclado: se puede registrar un movimiento y confirmar la merma sin ratón; `RadioGroup` con flechas; el foco vuelve al botón que abrió el diálogo.
- Firmas públicas: `StockSummary` Props `{ item: StockItem; threshold: number }`; `MovementForm` Props `{ action: string; productName: string; values?: { kind?: MovementInputKind; quantity?: string; note?: string }; errors?: { kind?: string; quantity?: string; note?: string }; conflict?: string; summary?: string }`; `MovementsTable` Props `{ items: readonly StockMovement[] }`. Ruta `GET /admin/inventario/{product_id}?ok` y `POST` (campos `kind`, `quantity`, `note`).
- Pruebas obligatorias (qa-reviewer): Container API de `StockSummary`, `MovementForm` (cada tipo, errores por campo, conflicto, valores conservados) y `MovementsTable` (signos, `venta` con enlace, vacío, nota con saltos de línea); página con `fetch` simulado (cuerpo exacto, 201→303, 409, 422, `no_change`, 404, 403, 401); E2E con administrador: entrada, ajuste (cantidad contada), merma con diálogo (aceptar y cancelar), devolución, 409 por reservas (un pedido pendiente de pago reserva stock) y 422; comprobar en la tienda que la disponibilidad cambia; el enlace de H-B12 en un pedido pagado; axe; capturas de `237:2489`, `237:3004`, `237:3509`, `237:4024`, `237:4546`, `237:4967` a 1440 y de `240:3938` a 375; `npm run check`; `npm run build`.
- Diseño (frontend): `237:2489`, `237:3004`, `237:3509`, `237:4024`, `237:4546`, `237:4967`, `240:3938` y el componente `237:4530`.
- Revisión manual (el usuario): abrir un reloj con stock, registrar una entrada y una devolución, un ajuste con nota, y una merma (ver el diálogo y cancelar una vez); provocar el 409 pidiendo en la tienda un reloj y dando de baja más de lo libre; en un pedido pagado, abrir «Cancelar y reembolsar» y seguir el enlace a Inventario.
- Seguridad: `POST` con `Origin`, `formData()` en `try`, validación de formato y sin `actor_id`; el 409 no revela más datos que `on_hand` y `reserved` del producto; `note` sin HTML; `no-store`; la autorización real es del backend.
- Estado inicial: BLOCKED (aprobación de los frames) → READY al integrar T-211 y T-212 · Entrega: RT-B11; `feat(ui): detalle de inventario, movimientos y confirmación de merma (T-215)`.
- IDs reservados: ninguno.
- Escalar si: `ConfirmDialog` exige más que una prop aditiva, el 409 no trae `details`, o el usuario decide un panel lateral en vez de una ruta (D-IP2).

### T-214 — Pantalla `/admin/promociones`: lista y filtros
- Objetivo: el administrador ve todas las promociones con su estado, tipo, alcance y vigencia, filtra por estado y alcance y abre una para editarla; «Promociones» sale de «Pronto». Sustituye a T-054 en la parte de la lista.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: promotions (frontend, backoffice) · Requisitos: RF09.01, RF09.02, RF13.03, D-064
- Leer: VIEWS §12.9 (frames `bo/09`, `09b`, `09d`, `09m`; fila «Promociones, lista»; mapa de estados); T-084 (patrón de listado); T-213; `components/ui/{DataTable,Chip,Pagination,EmptyState,Notice,StatusPill,Button}.astro`.
- Contratos aplicables: `GET /promotions/admin/promotions?status&scope&page&page_size`.
- Dependencias: T-142, T-143, T-213; **aprobación de los frames**.
- Puede modificar: `frontend/src/pages/admin/promociones/index.astro`, `frontend/src/components/admin/{PromotionFilters,PromotionsTable}.astro` y `lib/admin/nav.ts` (solo `promociones`).
- Protegido: `pages/admin/promociones/nueva.astro` y `[promotion_id].astro` (T-216), `lib/api/**`, `lib/admin/**` salvo `nav.ts`, el resto de `components/**`.
- Resultado esperado: `Chip` de enlace por estado (Todas, Activas, Programadas, Vencidas, Desactivadas) y por alcance (Todos, Productos, Categoría, Catálogo), ambos filtros GET que se combinan y conservan; botón «Nueva promoción» a `/admin/promociones/nueva`. `DataTable` con nombre (enlace a `/admin/promociones/{id}`, único foco de la fila), `discountLabel`, `scopeLabel`, vigencia en dos líneas («Desde …» y «Hasta …», `formatDateTimeNumeric`) y `StatusPill` de `promotionPill`; `Pagination`. Vacío con filtros (con «Limpiar filtros» y «Nueva promoción») y vacío total («Aún no hay promociones»); error con «Reintentar». `?ok=` muestra el aviso de T-216 (`creada`, `guardada`, `activada`, `desactivada`).
- Criterios de aceptación:
  - [ ] La consulta sale solo de `parsePromotionQuery`; valores ajenos se ignoran sin error.
  - [ ] El estado de cada fila es el `status` del servidor (no se compara con fechas en el cliente); una promoción `inactive` con fechas vigentes muestra «Desactivada».
  - [ ] Descuento y alcance como en VIEWS §12.9 (`15 %`, `S/ 200.00` según `formatMoney`, «3 productos», «Categoría: Clásicos», «Todo el catálogo»).
  - [ ] Vacío, error y 403/401 se distinguen; el orden es el recibido (`starts_at` descendente).
  - [ ] `h1` «Promociones»; tabla con `caption`; chips con `aria-current`; sin JavaScript todo funciona.
  - [ ] «Promociones» queda habilitada en el menú y en el móvil; las demás entradas no cambian.
- Firmas públicas: `PromotionFilters` Props `{ values: { status?: PromotionStatus; scope?: PromotionScope }; hrefForStatus: (s: PromotionStatus | null) => string; hrefForScope: (s: PromotionScope | null) => string }`; `PromotionsTable` Props `{ items: readonly PromotionSummary[] }`. Ruta `GET /admin/promociones?status&scope&page&ok`.
- Pruebas obligatorias (qa-reviewer): Container API de `PromotionFilters` y `PromotionsTable` (los 4 estados, los 3 alcances, `fixed_amount`, enlaces); página con `fetch` simulado (consulta exacta, vacío, error, 403, 401, `?ok=`); E2E con administrador y promociones sembradas por la suite (una de cada estado: activa, programada, vencida y desactivada): filtros combinados, paginación, vacío, enlace al formulario; `nav.ts`; axe; capturas de `239:3021`, `239:3494`, `239:4250` a 1440 y de `240:4196` a 375; `npm run check`; `npm run build`.
- Diseño (frontend): `239:3021`, `239:3494`, `239:4250`, `240:4196`; `239:3862` (cargando) no se implementa en SSR.
- Revisión manual (el usuario): `/admin/promociones` con la promoción de las semillas y las que cree la suite; probar cada chip, el vacío y el enlace al formulario.
- Seguridad: solo lectura; `name` como texto; `no-store`; 403/401 por `adminErrorResponse`.
- Estado inicial: BLOCKED (aprobación de los frames) → READY al integrar T-213 · Entrega: RT-B11; `feat(ui): lista de promociones del backoffice (T-214)`.
- IDs reservados: ninguno.
- Escalar si: `status` del servidor no coincide con la SPEC (R9) o la tabla de 6 columnas no cabe en 1116 px.

### T-216 — Formulario de promoción: alta, edición, activar y desactivar
- Objetivo: el administrador crea y edita promociones (porcentaje o monto fijo; productos, categoría o todo el catálogo; vigencia en hora de Lima) y las activa o desactiva con confirmación; completa la parte de backoffice de T-054.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: promotions (frontend, backoffice) · Requisitos: RF09.01, RF09.02, PROMOTIONS-R1…R5, R8, R10, R14
- Leer: VIEWS §12.9 (frames `bo/10`…`10d`, `10m`; fila «Promociones, formulario»; H-P1…H-P5); `promotions/SPEC.md` §4 y §7; T-213, T-214; T-147 (patrón de formulario y de `POST`); `components/ui/{Field,Select,RadioGroup,Checkbox,Notice,ConfirmDialog,StatusPill,Button}.astro`; `lib/api/admin-catalog.ts` (`listAdminProducts`, `listAdminCategories`).
- Contratos aplicables: `POST` y `GET`/`PATCH /promotions/admin/promotions[/{id}]`, `POST …/activate` y `…/deactivate`; apoyos de catalog: `GET /catalog/admin/products?page_size=48` y `GET /catalog/admin/categories`.
- Dependencias: T-213, T-214; **aprobación de los frames**.
- Puede modificar: `frontend/src/pages/admin/promociones/{nueva,[promotion_id]}.astro`, `frontend/src/components/admin/{PromotionForm,PromotionProductPicker,PromotionStatusPanel}.astro` y, opcional, `frontend/src/islands/product-filter.ts`.
- Protegido: `pages/admin/promociones/index.astro` (T-214), `lib/api/**`, `lib/admin/**`, el resto de `components/**`.
- Resultado esperado: formulario en tarjetas «Descuento», «Alcance» y «Vigencia» (VIEWS §12.9). `RadioGroup` para el tipo y el alcance; el campo de valor cambia con el tipo («Porcentaje (1 a 90)» o «Monto (S/)» con `parseSoles`); alcance `products` → `PromotionProductPicker` (AIP-6), `category` → `Select` de categorías, `catalog` → solo texto; vigencia con `datetime-local` en hora de Lima (AIP-4). Alta → 201 → 303 al formulario de edición con `?ok=creada`; edición → `PATCH` completo (AIP-5) → `?ok=guardada`. En edición: `PromotionStatusPanel` con el `StatusPill`, «Desactivar» (si `is_active`, con `ConfirmDialog` de tono primario) o «Activar» (si no), «Precios hoy» con `products[]` (lista y vigente tal como llegan) solo con alcance `products`, el aviso `warning` si la promoción está activa y la nota de R8 si `status = 'expired'`. Errores: 422 por campo con `promotionFieldErrors` y resumen con foco; 404 → `/404`; 403/401 por `adminErrorResponse`.
- Criterios de aceptación:
  - [ ] El cuerpo es el conjunto coherente de `parsePromotionForm`; fechas convertidas a UTC; nunca lleva `status`, `is_active`, `product_count` ni precios.
  - [ ] Cambiar el tipo o el alcance en edición envía el valor nuevo y `null` en lo que sobra; el servidor decide (H-P4).
  - [ ] Cada 422 se marca en su campo (`name`, valor, `product_ids`, `category_id`, `ends_at`) y se conserva lo escrito, incluida la selección de relojes y el alcance; el resumen lleva `role="alert"`.
  - [ ] «Activar» y «Desactivar» dependen solo de `is_active`; repetirlos no falla (el servidor responde 200); tras actuar, `?ok=activada` o `?ok=desactivada`.
  - [ ] Los relojes y las categorías vienen de las listas de catalog (hasta 48); un reloj `draft` lleva su etiqueta.
  - [ ] «Precios hoy» muestra `list_price` y `price` del servidor sin restas ni porcentajes en el cliente.
  - [ ] Sin JavaScript se crea, se edita, se activa y se desactiva (el diálogo es mejora progresiva); con JavaScript el filtro de relojes solo oculta filas y mantiene la selección.
  - [ ] Teclado y lector de pantalla: `fieldset` con `legend` en tipo, alcance y relojes; recuento `aria-live`; foco al resumen de errores; el diálogo devuelve el foco.
- Firmas públicas: `PromotionForm` Props `{ mode: 'create' | 'edit'; action: string; values: PromotionFormValues; errors?: Partial<Record<PromotionField, string>>; summary?: string; categories: readonly AdminCategory[]; products: readonly AdminProduct[] }` con `PromotionFormValues { name: string; kind: PromotionKind; value: string; scope: PromotionScope; productIds: readonly string[]; categoryId: string; startsAt: string; endsAt: string }`; `PromotionProductPicker` Props `{ products: readonly AdminProduct[]; selected: readonly string[]; error?: string }`; `PromotionStatusPanel` Props `{ promotion: PromotionDetail; action: string }`. Rutas `GET`/`POST /admin/promociones/nueva` y `GET`/`POST /admin/promociones/{promotion_id}` (`intent` ∈ `save`, `activate`, `deactivate`).
- Pruebas obligatorias (qa-reviewer): Container API de `PromotionForm` (alta y edición, los 3 alcances, errores por campo), `PromotionProductPicker` y `PromotionStatusPanel` (activa, programada, vencida, desactivada); página con `fetch` simulado (cuerpo exacto de cada cruce tipo × alcance, 201→303, `PATCH` completo, `activate`, `deactivate`, 422, 404, 403, 401, `?ok=`); E2E con administrador: crear una promoción de cada tipo y alcance, editarla, desactivarla (con el diálogo) y reactivarla, y verificar en la tienda que el precio tachado aparece y desaparece (CA-PROMOTIONS-01 a 04 y 17), 422 de fechas y de porcentaje; axe; capturas de `239:4615`, `239:5041`, `239:5541`, `239:6013` a 1440 y de `240:4423` a 375; `npm run check`; `npm run build`.
- Diseño (frontend): `239:4615`, `239:5041`, `239:5541`, `239:6013`, `240:4423`, componente `237:4530`.
- Revisión manual (el usuario): crear una promoción de cada tipo y alcance, ver el precio tachado en el catálogo y la ficha, editarla (cambiar el alcance), desactivarla y comprobar que vuelve el precio normal; provocar un 422 (porcentaje 95, fin anterior al inicio).
- Seguridad: `POST` con `Origin`, `formData()` en `try` y validación de formato; `name` como texto; ids de relojes y de categoría solo de las listas que sirvió el servidor (el backend valida las referencias); nunca precios ni estados calculados; `no-store`.
- Estado inicial: BLOCKED (aprobación de los frames) → READY al integrar T-213 y T-214 · Entrega: RT-B11; `feat(ui): formulario de promociones del backoffice (T-216)`.
- IDs reservados: ninguno.
- Escalar si: `PATCH` con `null` explícito falla (H-P4), el catálogo supera 48 relojes (D-IP1), o `Select` y `RadioGroup` no cubren un caso de los frames.
- **Nota del Leader (cierre, 5562ce1):** al crear, guardar, activar o desactivar se redirige a la **lista** `/admin/promociones?ok=creada|guardada|activada|desactivada` (no al formulario de edición); `ui/Field` admite `datetime-local`; la lectura de promociones sin productos la corrige T-217.

### 12.6 Huecos y notas

Los huecos de contrato H-I1…H-I6 y H-P1…H-P5 están en `docs/design_ui/VIEWS.md` §12.9 (ninguno bloquea). **H-B12** (la nota de «no repone stock» sin enlace) queda cerrada por T-215. **H-B7** queda resuelta en el diseño; falta la aprobación del usuario.

### 12.7 Decisiones que necesitan al usuario

| ID | Decide | Pregunta | Opciones | Recomendada |
|---|---|---|---|---|
| D-IP0 | Usuario | ¿Apruebas por escrito los frames de VIEWS §12.9 (`235:2039`)? Sin ello T-212, T-214, T-215 y T-216 no se delegan | Sí / con cambios / no | Revisar en Figma y responder |
| D-IP1 | Usuario | Selector de relojes de una promoción (H-P1) | (A) lista con los primeros 48 relojes y filtro local; (B) selector con búsqueda en el servidor (exigiría abrir una ruta de administración en `/bff`, contra AB-1); (C) lista paginada con GET | **A**: el catálogo tiene 12; sin superficie nueva |
| D-IP2 | Usuario | Detalle de inventario | (A) ruta propia `/admin/inventario/[product_id]`; (B) panel lateral con isla | **A**: funciona sin JavaScript y se enlaza |
| D-IP3 | Usuario | Confirmación antes de registrar | (A) solo la merma; (B) merma y ajuste; (C) ninguna | **A**: la merma da de baja unidades; el ajuste y la entrada se corrigen con otro movimiento |
| D-IP4 | Usuario | Alcance de una promoción | (A) productos, categoría y «todo el catálogo» (el API tiene los tres); (B) solo productos y categoría | **A**: es lo que implementa el backend |
| D-IP5 | Usuario | Colores de estado sin variantes nuevas (VIEWS §12.9) | (A) mapa propuesto; (B) añadir tonos | **A** |
| D-IP6 | Usuario | Fechas de vigencia | (A) `datetime-local` en hora de Lima (UTC−5); (B) fecha y hora en campos separados | **A** |
| D-IP7 | Leader | IDs T-211…T-216 | Confirmar | Confirmar |

### 12.8 Traspaso de la planificación (T-211…T-216)

#### Traspaso T-211…T-216 (plan de Inventario y Promociones) — 2026-11-29 — frontend-lead
1. Estado final: IN_REVIEW (solo documentación y Figma; el Leader revisa y hace el commit). Los frames quedan **pendientes de aprobación escrita del usuario**.
2. Cambios: 23 frames y 1 componente local en la sección `backoffice-inv-promo` (`235:2039`) de Figma; `VIEWS.md` §12.9 (frames, vistas, mapa de estados, accesibilidad, huecos) y H-B7 resuelta; este §12 con 6 paquetes; nota en `promotions/STATUS.md` (T-054).
3. Archivos: `docs/design_ui/VIEWS.md`, `docs/modules/ui/STATUS.md`, `docs/modules/promotions/STATUS.md`.
4. Decisiones tomadas: AIP-1…AIP-8 (§12.3), propuestas; D-IP0…D-IP7 pendientes (§12.7).
5. Pruebas: ninguna (documentación y diseño). Se leyó el OpenAPI de inventory y promotions del backend en marcha y se cotejó cada tipo; capturas de Figma revisadas por frontend-lead.
6. No ejecutadas: todas (no hay código).
7. Dependencias pendientes: D-IP0 (aprobación en Figma) para T-212, T-214, T-215 y T-216; D-IP7 (IDs).
8. Riesgos: PATCH con `null` explícito (H-P4); más de 48 relojes (H-P1); `ConfirmDialog` y la merma (AIP-3); solape de `nav.ts` (una línea cada paquete).
9. Preguntas: §12.7.
10. Documentación actualizada: este STATUS (§10.6, H-B12), `VIEWS.md`, `promotions/STATUS.md`.
11. Siguiente acción: el Leader reserva los IDs, lanza la ola 1 (T-211 ∥ T-213) con `qa-reviewer` en paralelo y pide al usuario la aprobación de los frames.
12. Commits: ninguno — preparado. Mensaje: `docs(ui): paquetes de Inventario y Promociones del backoffice (T-211)`.


## 13. Clientes y Auditoría (T-226a…T-226g) — plan de implementación (D-069, D-070)

> Planificado el 2026-11-29 por frontend-lead. Alcance: D-069 (solo consulta; el detalle muestra todo el perfil, con la fecha de nacimiento exacta; abrirlo se audita en el servidor; **sin frames nuevos**, patrones del backoffice) y D-070. Diseño, estados, mapas de texto, privacidad en pantalla (PV-1…PV-9) y reutilización: `docs/design_ui/VIEWS.md` §12.10. Contratos (APROBADOS): `identity/SPEC.md` §15.6, `audit/SPEC.md` §13.6 y `orders/SPEC.md` (ORDERS-R22, `user_id` en `GET /orders/admin`). Backend: T-225a/b (identity), T-225c (orders), T-225d/e (audit), T-225f (verificación). **Sin código:** este bloque solo contiene paquetes. No se consultó Figma (D-069.4).

### 13.1 Plan

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-226a | Cliente de API y utilidades de clientes (`admin-customers.ts`, `lib/admin/customers.ts`) | frontend-dev + qa-reviewer | T-144 | READY |
| T-226b | Cliente de API y utilidades de auditoría (`admin-audit.ts`, `lib/admin/audit.ts`) | frontend-dev + qa-reviewer | T-144 | READY |
| T-226c | Pedidos: filtro `user_id` (cliente de API, consulta, filtros, chip «Cliente») y enlace «Ver cliente» en el detalle del pedido | frontend-dev + qa-reviewer | T-084, T-146; backend T-225c para el E2E | READY |
| T-226d | Pantalla `/admin/clientes`: búsqueda, rol y paginación; activa «Clientes» en el menú | frontend-dev + qa-reviewer | T-142, T-143, T-226a | BACKLOG → READY al integrar T-226a |
| T-226e | Detalle `/admin/clientes/[user_id]`: perfil completo, últimos pedidos y enlaces a auditoría | frontend-dev + qa-reviewer | T-226a, T-226c; backend T-225b | BACKLOG → READY al integrar T-226a y T-226c |
| T-226f | Pantalla `/admin/auditoria`: filtros y paginación; activa «Auditoría» en el menú | frontend-dev + qa-reviewer | T-142, T-143, T-226b; backend T-225e | BACKLOG → READY al integrar T-226b |
| T-226g | Detalle `/admin/auditoria/[entry_id]`: entrada y tabla de antes y después | frontend-dev + qa-reviewer | T-226b, T-226f | BACKLOG → READY al integrar T-226b y T-226f |

### 13.2 Orden y paralelismo (rutas disjuntas)

```
Ola 1   T-226a ∥ T-226b ∥ T-226c   (sin pantallas nuevas; ya se pueden delegar)
Ola 2   T-226d ∥ T-226f            (cada una cambia UNA línea de nav.ts)
Ola 3   T-226e ∥ T-226g
```
- **Dueños de archivos:** `lib/api/admin-customers.ts` y `lib/admin/customers.ts` → T-226a; `lib/api/admin-audit.ts` y `lib/admin/audit.ts` → T-226b (cada uno con sus textos `MSG_CUS_*` y `MSG_AUD_*`, sin tocar `lib/admin/messages.ts`); `components/admin/Customer*` → T-226d (`CustomerFilters`, `CustomersTable`) y T-226e (`CustomerProfile`); `components/admin/Audit*` → T-226f (`AuditFilters`, `AuditTable`) y T-226g (`AuditEntryCard`, `AuditChanges`). `lib/admin/nav.ts`: T-226d cambia solo `clientes` y T-226f solo `auditoria`. `admin-orders.ts`, `order-query.ts`, `OrderFilters`, `OrderDelivery` y `pedidos/index.astro`: solo T-226c.
- QA y desarrollador reciben el mismo paquete (firmas cerradas); QA escribe `frontend/tests/**` y `frontend/e2e/**`, el desarrollador solo `frontend/src/**`. Los E2E usan el ayudante de administrador existente (`e2e/helpers/admin.ts`, `backoffice.ts`) y el backend integrado con T-225a a T-225e.
- **No hay condición de aprobación de Figma** (D-069.4): las olas 2 y 3 dependen solo del código previo.

### 13.3 Decisiones de arquitectura (las cierra frontend-lead; las de contenido van al usuario en §13.7)

- **AC-1 Renderizado.** Todo SSR (`prerender = false`) con `requireAdmin` y el transporte de servidor; formularios `GET` (funcionan sin JavaScript); **sin islas ni `<script>` de cliente** (PV-2). Sin proxy ni `fetch` en el navegador.
- **AC-2 Solo `GET` (RT-CA1).** Cada página, antes de cualquier llamada a la API, responde **405** con `Allow: GET` y `Cache-Control: private, no-store` a todo método distinto de `GET` (incluido `HEAD`: una página SSR lo renderiza igual, y en el detalle de cliente eso registraría una apertura).
- **AC-3 Detalle de cliente.** Perfil y últimos pedidos se piden **en paralelo** (`Promise.allSettled`): el resultado del perfil decide la página (404/403/401/503 por `adminErrorResponse`) y el de los pedidos solo degrada su bloque. Una sola lectura del perfil por solicitud (PV-5).
- **AC-4 Vuelta.** `?volver=` lleva la consulta de la lista **sin `q` ni `actor_q`** (`customerBackQuery`, `auditBackQuery`) y se reconstruye con la lista blanca de `parse…Query`; el destino lo monta la página (como T-146).
- **AC-5 Textos propios.** Acciones y entidades de la auditoría se traducen con los mapas de VIEWS §12.10 y **caen al código** si no los conocen; nada se oculta. Los valores de `before` y `after` no se interpretan (H-C6).
- **AC-6 Filtros de auditoría.** `action` y `entity_type` son `Select` alimentados por `GET /audit/filters`; si esa llamada falla, la lista sigue y ambos pasan a `Field` de texto (el servidor valida).
- **AC-7 Reutilización.** El detalle de cliente reutiliza `admin/OrdersTable` tal cual; la tabla de cambios es `DataTable`; ningún componente nuevo va a `ui/`.
- **AC-8 Estados de vista.** Como RT-3 y AIP-8: **cargando** no se pinta en SSR; sí vacío, error con «Reintentar», 422 por campo y 403/404.
- **AC-9 Identificador de entrada.** `entry_id` es texto en la ruta; `parseEntryId` lo valida (entero positivo sin ceros a la izquierda, ≤ 9 223 372 036 854 775 807, con `BigInt`) y solo entonces llega a la API; si no, `rewrite('/404')`.

### 13.4 Reglas transversales

RT-1…RT-12, RT-B1…RT-B11 y RT-IP1…RT-IP4 aplican. Además:
- **RT-CA1 Solo lectura:** ninguna ruta de este bloque tiene `POST`; ver AC-2.
- **RT-CA2 Privacidad:** PV-1…PV-9 de VIEWS §12.10, con pruebas (ver cada paquete). Ningún dato personal en `console`, logs, `title`, `data-*` ni URL (salvo `q`/`actor_q` en la lista que los escribe, D-CL1).
- **RT-CA3 Sin cálculos:** `order_count`, `total`, el rol y los actores son los del servidor; no se calcula la edad, ni recuentos, ni se infieren permisos.
- **RT-CA4 Menú:** al activar una entrada de `nav.ts` se cambia solo su `enabled` (RT-IP4).

### 13.5 Paquetes de tarea (PROTOCOL §3)

Todos: skills `frontend-module-implementation`, `modern-web-guidance` y `frontend-design`; revisión de frontend-lead con la lista de `DESIGN.md` §9 y capturas de Playwright frente a los frames de referencia de VIEWS §12.10 (1440 y 375). Las pruebas de página usan `fetch` simulado y el patrón de `tests/pages/t084-pedidos-page.test.ts` y `t146-order-detail-page.test.ts`; los E2E, el de `e2e/t212-admin-inventory.spec.ts` (backend propio, sesión real de Supabase local, usuarios `qa-*` borrados al final, axe con `e2e/helpers/axe.ts`).

### T-226a — Cliente de API y utilidades de clientes
- Objetivo: la capa tipada de acceso a `identity/admin/customers` y las funciones puras (consulta, textos, errores) que usarán T-226d y T-226e, sin interfaz.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: identity (frontend, backoffice) · Requisitos: RF13.04 · Decisiones: D-069, D-070
- Leer: `identity/SPEC.md` §15.1–15.3 y §15.6; VIEWS §12.10 (filas de clientes y mapas de texto); `lib/api/{http,admin-orders}.ts` y `lib/admin/{order-query,status,errors}.ts` (patrón).
- Contratos aplicables: `GET /identity/admin/customers?q&role&page&page_size` y `GET /identity/admin/customers/{user_id}` (identity SPEC §15.6).
- Dependencias: T-144 (DONE).
- Puede modificar: `frontend/src/lib/api/admin-customers.ts` y `frontend/src/lib/admin/customers.ts` (nuevos).
- Protegido: `lib/api/{http,server,browser,identity}.ts`, `lib/admin/messages.ts` y el resto de `lib/admin/**`, `lib/format.ts`, `components/**`, `pages/**`.
- Resultado esperado: las firmas de abajo, con consultas exactas; los textos `MSG_CUS_*` viven en `lib/admin/customers.ts`.
- Criterios de aceptación:
  - [ ] `listCustomers` envía solo `q`, `role`, `page` y `page_size` (lista cerrada); `getCustomer` codifica el id en la ruta; ninguna lleva cuerpo, `user_id` de sesión ni `fetch` directo.
  - [ ] `parseCustomerQuery` descarta claves ajenas, `role` fuera de `customer`/`admin`, `page` fuera de 1…1000 y recorta `q` a 100; `page_size` fijo en 20; `invalid` nombra lo descartado.
  - [ ] `customerQueryString` es estable (orden `page`, `q`, `role`) y omite `page=1`; `customerBackQuery` **nunca** incluye `q`.
  - [ ] `customerFieldErrors` traduce 422 con `loc` `["query","q"]` a `MSG_CUS_Q_INVALID`; nunca expone `msg`.
  - [ ] `rolePill('customer')` → «Cliente»/`neutral`; `rolePill('admin')` → «Administrador»/`transit`; `customerName` → «Sin nombre» y `customerEmail` → «Sin correo» cuando son `null` (y `''` cuenta como `null`); `privacyLabel` y `marketingLabel` dan los textos de VIEWS §12.10.
- Firmas públicas:
  - `lib/api/admin-customers.ts`: `CustomerRole = 'customer' | 'admin'`; `CustomerSummary { user_id: string; full_name: string | null; email: string | null; role: CustomerRole; created_at: string; order_count: number }`; `CustomerDetail { user_id: string; full_name: string | null; email: string | null; phone: string | null; role: CustomerRole; birth_date: string | null; privacy_version: string | null; privacy_accepted_at: string | null; marketing_opt_in: boolean; created_at: string }`; `CustomerQuery { q?: string; role?: CustomerRole; page?: number; page_size?: number }`; `listCustomers(t: Transport, q?: CustomerQuery): Promise<Page<CustomerSummary>>`; `getCustomer(t: Transport, userId: string): Promise<CustomerDetail>`.
  - `lib/admin/customers.ts`: `CUSTOMER_ROLES`, `CUSTOMER_ROLE_LABEL` (singular), `CUSTOMER_ROLE_FILTER_LABEL` («Clientes», «Administradores»), `rolePill(r) → { label; tone: PillTone }`, `customerName(c)`, `customerEmail(c)`, `privacyLabel(version, acceptedAt)`, `marketingLabel(optIn)`, `parseCustomerQuery(sp: URLSearchParams) → { query; invalid }`, `customerQueryString(q)`, `customerBackQuery(q)`, `customerFieldErrors(e: ApiError) → { q?: string }`, y las constantes `MSG_CUS_*` (títulos, vacíos, error, aviso de auditoría, 422).
- Pruebas obligatorias (qa-reviewer): unitarias con `fetch` simulado (método, ruta, consulta exacta, `Authorization` solo con token, 401/403/404/422/503 → `ApiError` con `status`, `code` y `details`); tablas de bordes de `parseCustomerQuery` (`role=otro`, `page=0`, `1001`, `1e3`, `q` de 101, claves ajenas como `user_id`, `email` y `birth_date`); `customerBackQuery` sin `q`; `rolePill`; `privacyLabel`; prueba de fuente (sin `astro:env` ni `lib/server`, sin `console`); `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible.
- Seguridad: ninguna petición lleva `user_id`, `actor_id` ni `birth_date` del solicitante; el tipo del detalle no declara `preferences`.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): cliente de API y utilidades de clientes (T-226a)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI en marcha discrepa de identity SPEC §15.6 (se corrige con `api-contract-review` antes de seguir).

### T-226b — Cliente de API y utilidades de auditoría
- Objetivo: la capa tipada de acceso a `audit/log`, `audit/log/{id}` y `audit/filters`, y las funciones puras (consulta, etiquetas, actor, filas de cambios, errores) que usarán T-226f y T-226g, sin interfaz.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: audit (frontend, backoffice) · Requisitos: RF14.01, RF14.02 · Decisiones: D-069, D-070 (P-AUDIT-3, P-AUDIT-5)
- Leer: `audit/SPEC.md` §13.3 (AUDIT-R8 a R11) y §13.6; VIEWS §12.10 (filas de auditoría y mapas de texto); `lib/api/{http,admin-orders}.ts`, `lib/admin/{order-query,errors,inventory}.ts` (patrón y `shortId`).
- Contratos aplicables: `GET /audit/log`, `GET /audit/log/{entry_id}` y `GET /audit/filters` (audit SPEC §13.6).
- Dependencias: T-144 (DONE); `shortId` de T-211.
- Puede modificar: `frontend/src/lib/api/admin-audit.ts` y `frontend/src/lib/admin/audit.ts` (nuevos).
- Protegido: `lib/api/{http,server,browser}.ts`, `lib/admin/messages.ts` y el resto de `lib/admin/**` (se importa `shortId`, no se edita), `lib/format.ts`, `components/**`, `pages/**`.
- Resultado esperado: las firmas de abajo; textos `MSG_AUD_*` y mapas de etiquetas dentro de `lib/admin/audit.ts`.
- Criterios de aceptación:
  - [ ] `listAuditLog` envía solo `occurred_from`, `occurred_to`, `action`, `entity_type`, `entity_id`, `actor_id`, `actor_q`, `page` y `page_size` (≤ 50); `getAuditEntry` codifica el id; `getAuditFilters` no lleva consulta; ninguna usa `fetch` directo.
  - [ ] `parseAuditQuery` descarta claves ajenas, fechas que no son `YYYY-MM-DD`, `actor_id` que no es UUID (se normaliza a minúsculas) y `page` fuera de 1…1000; recorta `action` a 80, `entity_type` a 60, `entity_id` a 120 y `actor_q` a 100; `entity_id` **se conserva** sin `entity_type` (lo juzga el servidor y se muestra su 422); `invalid` nombra lo descartado.
  - [ ] `auditQueryString` es estable (alfabético: `action`, `actor_id`, `actor_q`, `entity_id`, `entity_type`, `occurred_from`, `occurred_to`, `page`) y omite `page=1`; `auditBackQuery` **nunca** incluye `actor_q`.
  - [ ] `parseEntryId('1')` → `'1'`; `'9223372036854775807'` → igual; `'9223372036854775808'`, `'0'`, `'-1'`, `'01'`, `'1.5'`, `'abc'`, `''` y `'１２'` → `null`.
  - [ ] `actionLabel` y `entityLabel` dan los textos de VIEWS §12.10 y **devuelven el propio valor** si no lo conocen; `entityHref` solo da ruta para `order`, `profile`, `product` y `promotion` con `entity_id` UUID, y `null` en el resto; `actorView(null)` → `{ primary: 'Sistema', system: true }`, con nombre y correo → nombre y correo debajo, solo correo → el correo, ninguno → «Cuenta no disponible» con `shortId(id)`.
  - [ ] `changeRows` hace la unión de claves de `before` y `after` en orden alfabético, distingue clave ausente (`absent`) de `null`, cadena vacía (`empty`), texto, número y booleano («Sí»/«No») como `text`, y objeto o lista como `json` (`JSON.stringify(v, null, 2)`); con `before` y `after` en `null` devuelve `[]`; usa `Object.hasOwn` (una clave `__proto__` o `constructor` no rompe nada).
  - [ ] `auditFieldErrors` traduce 422 por `loc` y `type`: `occurred_from`/`occurred_to` («Usa una fecha entre 2000 y 2100.»), `action`, `entity_type`, `entity_id` («Indica el tipo de entidad y un identificador válido.»), `actor_id`, y `actor_q` con `type = too_many_matches` → «Hay demasiadas coincidencias. Escribe más del nombre o el correo.»; nunca expone `msg`.
- Firmas públicas:
  - `lib/api/admin-audit.ts`: `AuditActor { id: string; name: string | null; email: string | null }`; `AuditEntrySummary { id: number; occurred_at: string; action: string; entity_type: string; entity_id: string; actor: AuditActor | null; actor_role: string | null }`; `AuditEntryDetail = AuditEntrySummary & { request_id: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null }`; `AuditFilterOptions { actions: string[]; entity_types: string[] }`; `AuditQuery { occurred_from?: string; occurred_to?: string; action?: string; entity_type?: string; entity_id?: string; actor_id?: string; actor_q?: string; page?: number; page_size?: number }`; `listAuditLog(t: Transport, q?: AuditQuery): Promise<Page<AuditEntrySummary>>`; `getAuditEntry(t: Transport, entryId: string): Promise<AuditEntryDetail>`; `getAuditFilters(t: Transport): Promise<AuditFilterOptions>`.
  - `lib/admin/audit.ts`: `AUDIT_ACTION_LABEL`, `AUDIT_ENTITY_LABEL`, `actionLabel(code)`, `actionOption(code)`, `entityLabel(type)`, `entityHref(type, id) → string | null`, `roleLabel(role: string | null) → string | null`, `ActorView { primary: string; secondary: string | null; system: boolean }`, `actorView(actor: AuditActor | null)`, `parseAuditQuery(sp)`, `auditQueryString(q)`, `auditBackQuery(q)`, `parseEntryId(s: string) → string | null`, `ChangeCell`, `ChangeRow { field: string; before: ChangeCell; after: ChangeCell }`, `changeRows(before, after) → ChangeRow[]`, `cellText(c: ChangeCell) → string` («—», «Vacío», «Texto vacío», el texto o el JSON), `auditFieldErrors(e: ApiError)`, y las constantes `MSG_AUD_*`.
- Pruebas obligatorias (qa-reviewer): unitarias con `fetch` simulado de las tres funciones (método, ruta, consulta exacta, `Authorization`, 401/403/404/422/503); tablas de bordes de `parseEntryId`, `parseAuditQuery` (fechas `2026-02-30` pasa la forma y la juzga el servidor, `27/11/2026` se descarta, UUID en mayúsculas), `auditBackQuery`, `changeRows` (creación, borrado, anidados, `null` frente a ausente, claves hostiles, valores con `<script>`), `actorView`, `entityHref`, `auditFieldErrors`; prueba de fuente (sin `astro:env`, `lib/server` ni `console`); `npm run check`; `npm run build`.
- Diseño (frontend): no aplica.
- Revisión manual (el usuario): ninguna visible.
- Seguridad: solo lectura (ninguna función usa otro método que `GET`); `before` y `after` se tratan como datos no confiables; el actor lo resuelve el servidor.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): cliente de API y utilidades de auditoría (T-226b)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI discrepa de audit SPEC §13.6, o `id` llega como texto en lugar de entero (se ajusta el tipo con backend-lead).

### T-226c — Pedidos: filtro por cliente y enlace «Ver cliente»
- Objetivo: el listado de pedidos acepta `?user_id=` (ORDERS-R22) y lo muestra como un filtro quitable; el detalle del pedido enlaza al cliente.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: orders (frontend, backoffice) · Requisitos: RF13.03, RF13.04 · Decisiones: D-069
- Leer: `orders/SPEC.md` ORDERS-R22 y §7 (fila `GET /orders/admin`); `lib/api/admin-orders.ts`, `lib/admin/order-query.ts`, `components/admin/{OrderFilters,OrderDelivery}.astro`, `components/ui/Chip.astro` (`removeHref`), `pages/admin/pedidos/index.astro`.
- Contratos aplicables: `GET /orders/admin?…&user_id` (cambio compatible).
- Dependencias: T-084, T-146 (DONE); backend T-225c para el E2E.
- Puede modificar: `lib/api/admin-orders.ts` (solo añadir `user_id?: string` a `AdminOrderQuery` y a la lista cerrada de `listAdminOrders`), `lib/admin/order-query.ts` (aditivo), `components/admin/OrderFilters.astro` (aditivo: `values.user_id`, `removeCustomerHref`), `components/admin/OrderDelivery.astro` (aditivo: enlace) y `pages/admin/pedidos/index.astro` (aditivo).
- Protegido: `pages/admin/pedidos/[order_id].astro`, el resto de `lib/**` y de `components/**`.
- Resultado esperado:
  - `parseOrderQuery` acepta `user_id` si es un UUID (se normaliza a minúsculas); si no, lo descarta y lo lista en `invalid`. `orderQueryString` lo incluye en orden alfabético (tras `status`). Sin `user_id`, el resultado es idéntico al actual.
  - `OrderFilters`: con `values.user_id`, un `<input type="hidden" name="user_id">` (Aplicar lo conserva) y un `Chip` «Cliente: 3f1c9a2e…» (8 primeros) con `removeHref` que quita `user_id` y vuelve a la página 1; «Limpiar filtros» lo quita. Los chips de estado y la paginación lo conservan (ya usan `...query`).
  - `pedidos/index.astro`: `hasFilters` cuenta `user_id`; el vacío con `user_id` dice «No hay pedidos con estos filtros» (sin revelar si la cuenta existe).
  - `OrderDelivery`: bajo la lista, `TextLink` «Ver cliente» a `/admin/clientes/{userId}` con `data-astro-prefetch="false"`; la fila «Cuenta del cliente» no cambia.
- Criterios de aceptación:
  - [ ] `listAdminOrders(t, { user_id })` envía `user_id` en la consulta; sin él, la petición es idéntica a la actual (las pruebas existentes no cambian).
  - [ ] `?user_id=no-es-uuid` y `?user_id=` no rompen la página; `?user_id=<UUID>` filtra y el chip lo muestra; quitarlo vuelve a `/admin/pedidos` conservando estado, texto y fechas.
  - [ ] Abrir un pedido desde la lista filtrada y volver conserva `user_id` (`volver`).
  - [ ] «Ver cliente» apunta a `/admin/clientes/{user_id}` y no cambia nada más del detalle.
- Pruebas obligatorias (qa-reviewer): ampliar `admin-orders-api`, `admin-order-query` y `t084-pedidos-page` (consulta exacta con `user_id`, normalización, descarte, chip, quitar, `volver`); Container API de `OrderFilters` y `OrderDelivery`; E2E con un cliente con pedidos y otro sin ellos (filtra, quitar el chip, enlace «Ver cliente» abre el detalle); axe a 1280 y 375 de `/admin/pedidos?user_id=…`; `npm run check`; `npm run build`.
- Diseño (frontend): patrón `197:200`; el chip usa el `Chip` con `removeHref` existente. Sin consultas a Figma.
- Revisión manual (el usuario): `/admin/pedidos?user_id=<id de un cliente>` y el enlace «Ver cliente» en un pedido.
- Seguridad: el `user_id` de la URL es un filtro de administrador; nunca sustituye a la identidad del solicitante (ORDERS-R22); el valor se valida como UUID antes de viajar.
- Estado inicial: READY · Entrega: RT-B11; `feat(ui): pedidos del backoffice filtrables por cliente (T-226c)`.
- IDs reservados: ninguno.
- Escalar si: el backend no filtra como describe ORDERS-R22 o `Chip` no admite un `removeHref` en un chip que no sea de enlace.

### T-226d — Pantalla `/admin/clientes`
- Objetivo: el administrador busca clientes por nombre o correo, filtra por rol, pagina y abre el detalle; «Clientes» sale de «Pronto».
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: identity (frontend, backoffice) · Requisitos: RF13.04 · Decisiones: D-069, D-070 (P-IDENTITY-10: columna «Pedidos»)
- Leer: VIEWS §12.10 (fila «Clientes, lista», PV-1…PV-9); `pages/admin/pedidos/index.astro`, `components/admin/{OrderFilters,OrdersTable}.astro` (patrón); T-226a.
- Contratos aplicables: `GET /identity/admin/customers` (identity SPEC §15.6).
- Dependencias: T-142, T-143, T-226a; backend T-225b para el E2E.
- Puede modificar: `frontend/src/pages/admin/clientes/index.astro`, `frontend/src/components/admin/{CustomerFilters,CustomersTable}.astro` y `lib/admin/nav.ts` (solo `clientes`).
- Protegido: `pages/admin/clientes/[user_id].astro` (T-226e), `lib/api/**`, `lib/admin/**` salvo `nav.ts`, el resto de `components/**`.
- Resultado esperado: formulario `GET` (`role="search"`, funciona sin JavaScript) con `Field type="search"` «Nombre o correo» (hasta 100 caracteres), «Aplicar» y «Limpiar filtros», y `Chip` de enlace por rol (Todos, Clientes, Administradores) con `aria-current` en el activo; cambiar el rol vuelve a `page=1` y conserva `q`. Tabla `DataTable` «Clientes» con columnas Cliente (enlace al detalle, `data-astro-prefetch="false"`, `?volver=` de `customerBackQuery`), Correo, Rol (`StatusPill`), Pedidos (a la derecha) y Alta; `Pagination` que conserva los filtros. Cabecera `no-store`, `noindex` (vía `AdminLayout`), 405 si no es `GET` (AC-2). El `h1` es «Clientes» y la descripción «Consulta los perfiles de la tienda. Solo lectura.». Los estados, textos de vacío y error son los de VIEWS §12.10 con `MSG_CUS_*`.
- Criterios de aceptación:
  - [ ] La consulta se construye solo con `parseCustomerQuery`; `?role=otro`, `?page=0` y `?q=` de 101 caracteres no rompen la página.
  - [ ] Buscar y filtrar por rol devuelve las filas del backend; la paginación conserva `q` y `role`; un `422` de `q` se muestra junto al campo y sin tabla.
  - [ ] Distingue vacío sin filtros, vacío con filtros, página fuera de rango, error 503 con «Reintentar», 403 y 401 (`adminErrorResponse`).
  - [ ] La tabla muestra «Sin nombre» y «Sin correo» para `null`, el rol con texto y forma (no solo color) y `order_count` tal como llega.
  - [ ] Ningún dato personal aparece en `title`, `data-*`, `aria-label` ni en los enlaces de fila (solo el UUID y `volver` sin `q`); `Cache-Control: private, no-store` en 200, 403, 422 y 503.
  - [ ] «Clientes» queda habilitado en el menú de escritorio y en el móvil; las otras entradas no cambian.
  - [ ] Sin JavaScript se busca, se filtra y se pagina.
- Firmas públicas: `CustomerFilters` Props `{ values: { q?: string; role?: CustomerRole }; error?: string; action: string; hrefForRole: (r: CustomerRole | null) => string }`; `CustomersTable` Props `{ items: readonly CustomerSummary[]; backQuery: string }`. Ruta `GET /admin/clientes?q&role&page`.
- Pruebas obligatorias (qa-reviewer): Container API de `CustomerFilters` (valores, error, chips con `aria-current`) y `CustomersTable` (nombres y correos nulos, los dos roles, `order_count` 0 y 12, enlaces con `volver` sin `q`, texto hostil escapado); página con `fetch` simulado (consulta exacta enviada, vacío, vacío filtrado, fuera de rango, error, 422, 403, 401, 405 en `POST` y `HEAD` sin llamada a la API, cabeceras `no-store`); `nav.ts` (entrada habilitada); E2E con administrador y clientes sembrados (con tildes, sin nombre): búsqueda por nombre sin tildes y por correo, rol, paginación, abrir el detalle, la lista **no** crea filas en `/admin/auditoria`; axe a 1280 y 375, sin desbordar a 320; capturas a 1440 y 375 frente a `197:200` y `213:2208`; `npm run check`; `npm run build`.
- Diseño (frontend): patrón `197:200`, `197:554`, `197:1058` y móvil `213:2208`, ya documentados (sin consulta nueva a Figma). Cargando: no se implementa en SSR.
- Revisión manual (el usuario): `/admin/clientes` con varios clientes y un administrador; buscar por nombre y por correo, filtrar por rol, paginar y abrir un detalle.
- Seguridad: solo lectura; `q` se envía como parámetro y se pinta escapado; la lista muestra correos, por eso `no-store`; el rol real lo comprueba el backend.
- Estado inicial: BACKLOG → READY al integrar T-226a · Entrega: RT-B11; `feat(ui): clientes del backoffice, lista y búsqueda (T-226d)`.
- IDs reservados: ninguno.
- Escalar si: la tabla de 5 columnas no cabe en 1116 px sin romper la retícula, o el usuario decide D-CL1 = B (cambia el formulario a `POST`).

### T-226e — Detalle `/admin/clientes/[user_id]`
- Objetivo: el administrador ve el perfil completo de un cliente (con la fecha de nacimiento exacta), sus últimos pedidos y llega a su actividad en auditoría; abrirlo queda registrado por el servidor.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: identity (frontend, backoffice) · Requisitos: RF13.04, RF14.01 · Decisiones: D-069.2, D-069.3, D-CL2
- Leer: VIEWS §12.10 (fila «Cliente, detalle», PV-1…PV-9, mapas de texto); `pages/admin/pedidos/[order_id].astro` y `components/admin/OrderDelivery.astro` (patrón de `Card` y `DefinitionList`); T-226a y T-226c.
- Contratos aplicables: `GET /identity/admin/customers/{user_id}` (identity SPEC §15.6; IDENTITY-R18: cada lectura correcta inserta una fila de auditoría) y `GET /orders/admin?user_id&page_size=5`.
- Dependencias: T-226a, T-226c; backend T-225b y T-225c.
- Puede modificar: `frontend/src/pages/admin/clientes/[user_id].astro` y `frontend/src/components/admin/CustomerProfile.astro`.
- Protegido: `pages/admin/clientes/index.astro` (T-226d), `lib/**`, el resto de `components/**` (se reutiliza `OrdersTable` sin cambios).
- Resultado esperado: `h1` «Cliente», `title` «Cliente · Backoffice · Valmont», migas «Clientes › Detalle», descripción «Abrir este perfil queda registrado en la auditoría.» (si D-CL2 = A). Un `UUID` inválido → `rewrite('/404')` sin llamar a la API; método distinto de `GET` → 405 antes de todo. `CustomerProfile` es una `Card` «Perfil» con `DefinitionList` (`columns=2`, `variant="rows"`): Nombre, Correo, Teléfono, Fecha de nacimiento (`formatDateOnly`), Rol (`StatusPill`), Alta (`formatDateTimeNumeric`), Política de privacidad (`privacyLabel`), Comunicaciones (`marketingLabel`); los nulos con «No registrado/a» o «Sin correo». Bajo ella, dos `TextLink`: «Ver su actividad» (`/admin/auditoria?actor_id=…`) y «Ver quién consultó este perfil» (`/admin/auditoria?entity_type=profile&entity_id=…`). Tarjeta «Pedidos»: `OrdersTable` con los 5 últimos y «Ver todos los pedidos (N)» (`N` = `total` del servidor) a `/admin/pedidos?user_id=…`; sin pedidos, `EmptyState` «Este cliente aún no tiene pedidos»; si el listado falla (≠ 401/403), `Notice` de error en esa tarjeta con «Reintentar» y el perfil intacto. Perfil 5xx o red → 503 con `Notice`; 404/403/401 por `adminErrorResponse`. Botón «Volver a clientes» con la lista blanca de `volver`. Todo con `Cache-Control: private, no-store` (también en los `rewrite`).
- Criterios de aceptación:
  - [ ] Cada visita hace **una** llamada `GET …/customers/{id}` (y una de pedidos); ningún reintento, precarga ni segunda lectura; `POST` y `HEAD` → 405 sin ninguna llamada.
  - [ ] El perfil muestra todos los campos de D-069.2 con `birth_date` exacta y legible; `full_name`, `email` y `phone` hostiles (`<img onerror>`) salen escapados.
  - [ ] El HTML no contiene la fecha ISO, ni el teléfono o el correo fuera de la tarjeta de perfil (`title`, migas, `aria-label`, `data-*`, `href`, `hidden`), ni `preferences`.
  - [ ] Sin pedidos, con pedidos y con el listado de pedidos caído se pintan como indica el resultado esperado; el perfil sobrevive al fallo de pedidos.
  - [ ] 404 (UUID inexistente) y no UUID → `/404`; 403 → «Sin permiso»; 401 → ingreso; 503 con «Reintentar».
  - [ ] Los enlaces de actividad apuntan a las URL exactas de VIEWS §12.10 y solo llevan UUID y códigos.
  - [ ] Un cliente (no administrador) que abre la URL ve «Sin permiso» (403) y el backend no recibe ninguna lectura del perfil.
- Firmas públicas: `CustomerProfile` Props `{ customer: CustomerDetail }`. Ruta `GET /admin/clientes/[user_id]?volver`.
- Pruebas obligatorias (qa-reviewer): Container API de `CustomerProfile` (todos los campos, nulos, cliente y administrador, texto hostil); página con `fetch` simulado (una sola llamada por tipo, 200, 404, no UUID sin llamada, 403, 401, 503, pedidos caído con perfil sano, pedidos vacío, 405 en `POST`/`HEAD`, `no-store`, ausencia de la fecha ISO y del teléfono fuera de la tarjeta, `title` sin datos personales, `volver` hostil ignorado); E2E con administrador, Supabase local y backend integrado: abrir un cliente de `/admin/clientes`, ver el perfil y sus pedidos, **abrirlo dos veces y comprobar en `/admin/auditoria` dos entradas «Perfil de cliente consultado»**, y que la lista y el 404 no dejan entradas; un cliente recibe 403; axe a 1280 y 375; captura a 1440 y 375 frente a `199:542`; `npm run check`; `npm run build`.
- Diseño (frontend): patrón `199:542` (detalle con `Card`) y `211:3494` (403), ya documentados (sin consulta nueva a Figma).
- Revisión manual (el usuario): abrir el detalle de un cliente con pedidos y de uno sin ellos, ver todos los datos, usar los tres enlaces, y comprobar en Auditoría la entrada de la apertura.
- Seguridad: lectura con efecto (una fila de auditoría por apertura, IDENTITY-R18): sin prefetch ni reintentos; privacidad PV-1…PV-9; el rol real lo comprueba el backend; el `user_id` de la ruta no es la identidad del solicitante.
- Estado inicial: BACKLOG → READY al integrar T-226a y T-226c · Entrega: RT-B11; `feat(ui): detalle de cliente del backoffice (T-226e)`.
- IDs reservados: ninguno.
- Escalar si: el detalle devuelve campos fuera de `CustomerDetailOut` (p. ej. `preferences`), o el 5xx del backend impide distinguir «no se pudo leer» de «no se pudo auditar» (mismo tratamiento: 503).

### T-226f — Pantalla `/admin/auditoria`
- Objetivo: el administrador consulta el registro de auditoría con filtros por fecha, acción, entidad y actor, pagina y abre cada entrada; «Auditoría» sale de «Pronto».
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: audit (frontend, backoffice) · Requisitos: RF14.01, RF14.02, RF13.02 · Decisiones: D-069, D-070 (P-AUDIT-3, P-AUDIT-5)
- Leer: VIEWS §12.10 (fila «Auditoría, lista», mapas de texto, PV); `pages/admin/pedidos/index.astro`, `components/admin/OrderFilters.astro`, `components/ui/{Select,Chip,Field}.astro` (patrón); T-226b.
- Contratos aplicables: `GET /audit/log` y `GET /audit/filters` (audit SPEC §13.6).
- Dependencias: T-142, T-143, T-226b; backend T-225e para el E2E.
- Puede modificar: `frontend/src/pages/admin/auditoria/index.astro`, `frontend/src/components/admin/{AuditFilters,AuditTable}.astro` y `lib/admin/nav.ts` (solo `auditoria`).
- Protegido: `pages/admin/auditoria/[entry_id].astro` (T-226g), `lib/api/**`, `lib/admin/**` salvo `nav.ts`, el resto de `components/**`.
- Resultado esperado: formulario `GET` (`role="search"`, funciona sin JavaScript) con `Field type="date"` «Desde» y «Hasta», `Select` «Acción» (opción «Todas las acciones» y `actionOption` por cada acción de `/audit/filters`; un valor de la URL ausente de la lista se añade como opción), `Select` «Entidad» (`entityLabel`), `Field` «Identificador de la entidad» (ayuda: «Requiere elegir una entidad»), `Field type="search"` «Actor (nombre o correo)» (hasta 100 caracteres) y «Aplicar»/«Limpiar filtros»; con `actor_id` activo, `Chip` «Actor: 3f1c9a2e…» con `removeHref` y un `<input type="hidden" name="actor_id">`. Tabla `DataTable` «Registro de auditoría»: Fecha (`formatDateTimeNumeric`), Acción (enlace al detalle con `?volver=` de `auditBackQuery`, etiqueta y código en `<code>` debajo), Entidad (`entityLabel` y el id abreviado, con enlace si `entityHref`), Actor (`actorView` y el rol) y `Pagination` que conserva los filtros. Lista y filtros se piden **en paralelo**; si `/audit/filters` falla, `Select` → `Field`. `h1` «Auditoría», descripción «Registro de solo lectura de las operaciones críticas.». Cabecera `no-store`; 405 si no es `GET`; estados y textos de VIEWS §12.10 (`MSG_AUD_*`).
- Criterios de aceptación:
  - [ ] La consulta se construye solo con `parseAuditQuery`; claves ajenas, fechas mal formadas y `actor_id` no UUID no rompen la página ni viajan.
  - [ ] Cada filtro llega al backend con su nombre exacto; cambiar un filtro vuelve a `page=1`; la paginación los conserva todos (también `actor_id` y `actor_q`).
  - [ ] Cada 422 (fechas fuera de rango, `action` con forma inválida, `entity_id` sin `entity_type`, `actor_q` con `too_many_matches`) se muestra junto a su campo, con los valores escritos conservados y sin tabla.
  - [ ] Las filas con `actor: null` dicen «Sistema»; las de perfil sin datos, «Cuenta no disponible» con el id abreviado; una acción o entidad desconocida se ve con su código.
  - [ ] Vacío sin filtros, vacío con filtros, página fuera de rango, 503, 403 y 401 se distinguen; con `/audit/filters` caído, la lista funciona y el formulario usa texto libre.
  - [ ] Ningún `before` ni `after` aparece en la lista; los enlaces de entidad solo existen para `order`, `profile`, `product` y `promotion` con UUID; `Cache-Control: private, no-store` en 200, 403, 422 y 503.
  - [ ] «Auditoría» queda habilitada en el menú (escritorio y móvil) y las demás entradas no cambian; sin JavaScript se filtra y se pagina.
- Firmas públicas: `AuditFilters` Props `{ values: AuditQuery; options: AuditFilterOptions | null; errors?: Partial<Record<'occurred_from'|'occurred_to'|'action'|'entity_type'|'entity_id'|'actor_id'|'actor_q', string>>; action: string; removeActorHref?: string }` (`options: null` = texto libre); `AuditTable` Props `{ items: readonly AuditEntrySummary[]; backQuery: string }`. Ruta `GET /admin/auditoria?occurred_from&occurred_to&action&entity_type&entity_id&actor_id&actor_q&page`.
- Pruebas obligatorias (qa-reviewer): Container API de `AuditFilters` (con y sin `options`, errores por campo, valor desconocido añadido, chip de actor) y `AuditTable` (Sistema, actor con nombre y correo, actor sin datos, acción y entidad desconocidas, enlace de entidad solo con UUID, texto hostil escapado); página con `fetch` simulado (consulta exacta enviada, ambas llamadas en paralelo, filtros caídos, vacío, vacío filtrado, fuera de rango, 422 de cada campo, 403, 401, 503, 405, `no-store`); `nav.ts`; E2E con administrador: generar entradas (cambiar un pedido de estado, abrir un perfil, cambiar el umbral), filtrar por fecha de Lima (borde 23:59/00:00), acción, entidad y actor (por nombre sin tildes y por correo), paginar y abrir el detalle; un cliente recibe 403; axe a 1280 y 375, sin desbordar a 320; capturas a 1440 y 375 frente a `197:200` y `213:2208`; `npm run check`; `npm run build`.
- Diseño (frontend): patrón `197:200`, `197:554`, `197:1058` y móvil `213:2208` (sin consulta nueva a Figma). Cargando: no se implementa en SSR.
- Revisión manual (el usuario): `/admin/auditoria` tras cambiar un pedido de estado y abrir el detalle de un cliente; filtrar por acción, por fecha, por actor (nombre y correo) y por entidad; abrir una entrada.
- Seguridad: solo lectura (el registro es de solo inserción, RF14.02); el término del actor y los valores filtrados se envían como parámetros y se pintan escapados; leer el registro no lo modifica.
- Estado inicial: BACKLOG → READY al integrar T-226b · Entrega: RT-B11; `feat(ui): auditoría del backoffice, lista y filtros (T-226f)`.
- IDs reservados: ninguno.
- Escalar si: el formulario de 6 controles no cabe en 1116 px sin romper la retícula (se propone una segunda fila), o `GET /audit/filters` devuelve más de 200 valores (el `Select` no basta y se propone una búsqueda).

### T-226g — Detalle `/admin/auditoria/[entry_id]`
- Objetivo: el administrador ve una entrada completa del registro: quién, cuándo, qué entidad y la tabla de antes y después de los campos que cambiaron.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: audit (frontend, backoffice) · Requisitos: RF14.01 · Decisiones: D-069
- Leer: VIEWS §12.10 (fila «Auditoría, detalle», mapas, PV); `pages/admin/pedidos/[order_id].astro`, `components/ui/{Card,DefinitionList,DataTable}.astro` (patrón); T-226b.
- Contratos aplicables: `GET /audit/log/{entry_id}` (audit SPEC §13.6; AUDIT-R10 y R11).
- Dependencias: T-226b, T-226f; backend T-225e.
- Puede modificar: `frontend/src/pages/admin/auditoria/[entry_id].astro` y `frontend/src/components/admin/{AuditEntryCard,AuditChanges}.astro`.
- Protegido: `pages/admin/auditoria/index.astro` (T-226f), `lib/**`, el resto de `components/**`.
- Resultado esperado: `h1` «Entrada de auditoría», migas «Auditoría › Entrada {id}», botón «Volver a auditoría» (lista blanca de `volver`). `AuditEntryCard`: `Card` «Entrada» con `DefinitionList`: Fecha y hora, Acción (etiqueta y código), Entidad (tipo, id completo en `<code>` y enlace si `entityHref`), Actor (`actorView`), Rol al registrar (`roleLabel`), Identificador de solicitud (`request_id`, «No registrado» si nulo). `AuditChanges`: `Card` «Cambios» con `DataTable` (caption «Campos modificados»; columnas Campo, Antes, Después) y una fila por `changeRows`; la clave en `<code>`; celdas `json` en un bloque `<code>` con `white-space: pre-wrap`, `overflow-wrap: anywhere` y región desplazable enfocable; `absent` → «—» con texto oculto «No existía»; sin filas → `EmptyState` «Esta entrada no guarda valores». `parseEntryId` inválido → `rewrite('/404')` sin API; 404 → `/404`; 403, 401, 503 (con «Reintentar»); 405 si no es `GET`; `no-store`.
- Criterios de aceptación:
  - [ ] Una sola llamada `GET /audit/log/{id}`; `'0'`, `'-5'`, `'abc'`, `'01'` y `'9223372036854775808'` no la hacen y dan 404.
  - [ ] La tabla muestra la unión de claves de `before` y `after`, ordenada, con los siete tipos de celda (ausente, `null`, texto vacío, texto, número, booleano, JSON); valores hostiles (`<script>`, `<img onerror>`) y claves hostiles salen como texto.
  - [ ] Una entrada de creación (`before: null`) muestra «—» en «Antes»; una sin valores muestra el `EmptyState`.
  - [ ] El actor `null` dice «Sistema»; con perfil sin datos, «Cuenta no disponible» y el id abreviado; `actor_role` es el guardado.
  - [ ] Valores largos o anidados no ensanchan la página a 375 ni a 320 (desplazan dentro de su región).
  - [ ] Ningún valor de `before`/`after` va a `console`, `title` ni `data-*`; `Cache-Control: private, no-store` en 200, 403, 404 y 503.
- Firmas públicas: `AuditEntryCard` Props `{ entry: AuditEntryDetail }`; `AuditChanges` Props `{ before: Record<string, unknown> | null; after: Record<string, unknown> | null }` (usa `changeRows` y `cellText`). Ruta `GET /admin/auditoria/[entry_id]?volver`.
- Pruebas obligatorias (qa-reviewer): Container API de `AuditEntryCard` (Sistema, actor, sin perfil, sin `request_id`) y `AuditChanges` (todos los tipos de celda, anidados, sin cambios, texto hostil); página con `fetch` simulado (una llamada, 200, 404, id inválido sin llamada, 403, 401, 503, 405, `no-store`, `volver` hostil ignorado); E2E con administrador: abrir desde la lista una entrada `orders.status_changed` (antes `pagado`, después `en_preparacion`) y una `identity.customer_viewed` (`scope: profile`), y la de un cliente 403; axe a 1280 y 375; captura a 1440 y 375 frente a `199:542`; `npm run check`; `npm run build`.
- Diseño (frontend): patrón `199:542` (sin consulta nueva a Figma).
- Revisión manual (el usuario): abrir la entrada de un cambio de estado de pedido y la de la apertura de un perfil; comprobar el actor, la fecha y la tabla de antes y después.
- Seguridad: solo lectura; `before` y `after` son datos no confiables y se pintan como texto; nada se registra en logs (AUDIT-R11).
- Estado inicial: BACKLOG → READY al integrar T-226b y T-226f · Entrega: RT-B11; `feat(ui): detalle de entrada de auditoría del backoffice (T-226g)`.
- IDs reservados: ninguno.
- Escalar si: `before`/`after` llegan como texto JSON en lugar de objetos, o el servidor devuelve `id` como cadena.

### 13.6 Huecos y notas

Los huecos H-C1…H-C7 y los riesgos de privacidad están en VIEWS §12.10. Notas para el Leader:
- **Lectura con efecto (H-C2):** abrir el detalle de un cliente escribe en la auditoría; por eso el detalle no se pagina (los pedidos viven en `/admin/pedidos?user_id=`), no hay precarga y todo método distinto de `GET` da 405.
- **Filas para `docs/agents/tasks.md` (las añade el Leader):** T-226a a T-226g como en §13.1, rol `frontend-dev + qa-reviewer`, módulo `ui` (backoffice), con las dependencias de backend T-225b, T-225c y T-225e para los E2E.
- **Verificación transversal:** T-225f (QA, seguridad a fondo) debe incluir la comprobación E2E de que abrir un perfil deja una fila y de que listar no la deja; los paquetes T-226e y T-226f ya la piden desde el frontend.

### 13.7 Decisiones que necesitan al usuario

| ID | Pregunta | Opciones | Recomendada |
|---|---|---|---|
| D-CL1 | **Dónde viaja el término de búsqueda** de clientes (`q`) y de actor (`actor_q`), que puede ser un nombre o un correo | (A) en la URL de la propia lista (`?q=`), como `/admin/pedidos`: se puede paginar, volver y compartir el enlace; la URL queda en el historial del navegador del administrador y en los registros de acceso del servidor, y nunca se copia al detalle (`volver` sin `q`); (B) en el cuerpo de un `POST`, y la lista se pinta en esa misma respuesta (sin redirección): la URL queda sin datos personales, pero «Atrás» pide reenviar el formulario, la paginación pasa a botones y no se puede enlazar una búsqueda | **A**: es una herramienta interna para administradores autenticados, con páginas `no-store` y `noindex`; el riesgo residual es el historial local y los logs de acceso (revisar que el servidor no registre la consulta). B si el asesor legal lo exige. |
| D-CL2 | **Aviso en el detalle del cliente** de que abrirlo queda registrado | (A) mostrar «Abrir este perfil queda registrado en la auditoría.» bajo el título; (B) no mostrar nada | **A**: transparencia para el administrador y refuerza la finalidad del acceso (nota legal de D-069) |

### 13.8 Traspaso de la planificación (T-226a…T-226g)

Ver la respuesta de la sesión de frontend-lead del 2026-11-29: documentación en `docs/design_ui/VIEWS.md` §12.10 y este bloque; sin código ni pruebas.
