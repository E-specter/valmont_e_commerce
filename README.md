# Valmont — Comercio electrónico de alta relojería mecánica

Tienda en línea y backoffice para **Valmont**, una casa de relojería mecánica de Lima. Incluye catálogo con filtros, carrito, pedidos con entrega o recojo en boutique, pagos simulados, inventario con movimientos, promociones, reportes, auditoría y un **asistente de IA** que recomienda relojes disponibles con datos reales de la base de datos.

- **Versión actual:** `v1.3.0` (ver [CHANGELOG.md](CHANGELOG.md)).
- **Estado:** MVP completo (RF01–RF14 de prioridad MVP), con pruebas automatizadas, auditorías de seguridad y despliegue con Docker Compose verificado.
- **Evidencias de la entrega:** al final de este documento, en [Evidencias](#evidencias).

---

## Índice

1. [Objetivos y alcance](#objetivos-y-alcance)
2. [Funcionalidades](#funcionalidades)
3. [Arquitectura](#arquitectura)
4. [Estructura del repositorio](#estructura-del-repositorio)
5. [Puesta en marcha (desarrollo)](#puesta-en-marcha-desarrollo)
6. [Despliegue](#despliegue)
7. [Operación y mantenimiento](#operación-y-mantenimiento)
8. [Datos de demostración](#datos-de-demostración)
9. [Pruebas y calidad](#pruebas-y-calidad)
10. [Seguridad y privacidad](#seguridad-y-privacidad)
11. [Documentación y metodología](#documentación-y-metodología)
12. [Evidencias](#evidencias)

---

## Objetivos y alcance

| ID | Objetivo |
|---|---|
| OE01 | Catálogo virtual para consultar, buscar y filtrar relojes por sus características. |
| OE02 | Automatizar la compra: carrito, pedido, modalidad de entrega y registro de pagos. |
| OE03 | Panel administrativo de productos, inventario, pedidos y reportes básicos. |
| OE04 | Asistente inteligente que recomiende relojes disponibles según presupuesto, estilo y preferencias. |
| OE05 | Seguridad, integridad y trazabilidad de las operaciones comerciales. |
| OE06 | Arquitectura modular, mantenible, comprobable y extensible. |
| OE07 | Continuidad mediante documentación persistente y coordinación multiagente. |
| OE08 | Control de calidad verificable, pruebas automatizadas y gestión de cambios. |

**Dentro del MVP:** RF01–RF14 con prioridad MVP (ver [docs/requirements.md](docs/requirements.md)), pagos **simulados** y un único asistente con tres modos.
**Fuera del alcance:** pagos monetarios reales, operadores logísticos, automatización de marketing, app móvil nativa y microservicios desplegados por separado.

## Funcionalidades

**Tienda**
- **Catálogo:** filtros por categoría, movimiento, material, diámetro, hermeticidad y precio. La búsqueda entiende tildes. La ficha tiene galería, especificaciones y disponibilidad (en stock, stock bajo, agotado o bajo pedido).
- **Precios:** salen del servidor y aplican las promociones vigentes.
- **Cuenta:**
  - registro con confirmación por correo, verificación de mayoría de edad e inicio de sesión (Supabase Auth, tokens ES256);
  - recuperación de contraseña y perfil.
- **Carrito y deseos:** carrito con avisos de stock y de cambios de precio, y lista de deseos.
- **Compra:** checkout con entrega a domicilio o recojo en la boutique, reserva de stock durante 30 minutos y **pago simulado** con registro de cada intento.
- **Pedidos:** seguimiento del pedido con su historial de estados.

**Backoffice (`/admin`)**
- **Panel:** KPI y alertas en una sola llamada (`GET /api/v1/reports/dashboard`).
- **Productos:** alta, edición, publicación e imágenes optimizadas.
- **Inventario:** stock disponible y reservado, umbral de stock bajo, movimientos (entrada, ajuste, merma, devolución, venta) y confirmación de mermas.
- **Promociones:** por porcentaje o importe fijo, con vigencia y alcance.
- **Pedidos:** lista, filtros, detalle y transiciones de estado controladas.
- **Reportes:** ventas por día, semana o mes, los relojes más vendidos y los pedidos por estado.
- **Clientes:** búsqueda y ficha de solo lectura. Abrir una ficha queda auditado.
- **Auditoría:** el registro de solo inserción, con filtros y el detalle de los cambios (antes y después).

**Asistente de IA**
- **Tres modos:** consulta de producto, estado de un pedido propio y recomendaciones por presupuesto, estilo y gustos.
- **Datos fiables:** el modelo (OpenRouter con retención cero) solo puede usar herramientas cerradas que autoriza el backend. **Precio, stock y estado salen siempre de la base de datos**, nunca de la memoria del modelo.
- **Límites y privacidad:** presupuesto diario, límites por cliente, modo degradado sin modelo, aviso de privacidad versionado y gustos que el cliente puede ver, borrar y exportar.

## Arquitectura

**Monolito modular** con arquitectura **hexagonal** (dominio → aplicación → adaptadores) en el backend y un frontend SSR que solo habla con el backend a través de su propio servidor (BFF).

| Capa | Tecnología |
|---|---|
| Frontend | Astro 7 (SSR, adaptador Node 26), TypeScript, CSS con tokens del sistema de diseño (Figma), Chart.js para reportes |
| Backend | FastAPI + SQLAlchemy 2 + Alembic, Python 3.14 gestionado con `uv` |
| Datos y autenticación | Supabase (PostgreSQL 17, Auth con tokens ES256 y JWKS, Storage para imágenes) |
| IA | OpenRouter (ZDR), con herramientas cerradas y límites en el backend |
| Despliegue | Docker Compose: Supabase autohospedado, backend, frontend y Caddy (HTTPS, cabeceras de seguridad) |

```
navegador ──HTTPS──► Caddy (único servicio con puertos publicados)
                       ├── /api/v1/...     → backend FastAPI (rol de BD valmont_app, mínimos privilegios)
                       ├── /auth/v1/...    → Kong → Supabase Auth
                       ├── /storage/v1/... → Kong → Supabase Storage (bucket products)
                       └── /               → frontend Astro (SSR + BFF)
                      backend ───────────────► PostgreSQL (esquema app)
```

**Módulos del backend** (`backend/src/valmont/modules/`): `identity`, `catalog`, `inventory`, `promotions`, `cart`, `wishlist`, `orders`, `payments`, `reports`, `audit` y `assistant`. Cada uno tiene su propio `domain.py`, `application.py` y `adapters/`. Las dependencias entre módulos son explícitas y están limitadas a las excepciones documentadas en [docs/modules.md](docs/modules.md) §3.

## Estructura del repositorio

| Ruta | Contenido |
|---|---|
| `backend/` | API FastAPI (`src/valmont`), migraciones Alembic (`migrations/`), pruebas (`tests/`) |
| `frontend/` | Tienda y backoffice Astro (`src/`), pruebas Vitest (`tests/`) y E2E Playwright (`e2e/`) |
| `deploy/` | Stack de lanzamiento: `compose.yml`, `Caddyfile`, scripts de secretos, migración, copia y restauración, unidades systemd |
| `supabase/` | Configuración de Supabase local y plantillas de correo en español |
| `scripts/` | `review-up.sh` (revisión local) y `demo/` (dataset y capturas de la demostración) |
| `docs/` | Fuente de verdad: requisitos, arquitectura, decisiones, plan, diseño, SPEC por módulo, evidencias |

## Puesta en marcha (desarrollo)

**Requisitos:** Git, Node.js ≥ 22.23 (verificado con 26.12), [uv](https://docs.astral.sh/uv/), Docker Desktop (o Docker Engine en Linux). Versiones verificadas en [docs/setup.md](docs/setup.md) §1.

```bash
git clone <repo> && cd valmont_e_commerce
git config core.hooksPath .githooks          # hooks de commits y secretos
cp backend/.env.example backend/.env         # completar según docs/setup.md
npm install && npm run db:start              # Supabase local (Postgres, Auth, Storage, Mailpit)
cd backend && uv sync && uv run alembic upgrade head && uv run python -m valmont.scripts.seed_dev && cd ..
bash scripts/review-up.sh                    # backend :8000, tienda :4321 y cuentas de revisión
```

| Servicio | URL local |
|---|---|
| Tienda y backoffice | http://localhost:4321 (backoffice en `/admin`) |
| API (OpenAPI) | http://127.0.0.1:8000/docs |
| Supabase Studio (esquema `app`) | http://127.0.0.1:54323 |
| Mailpit (correos de Auth) | http://127.0.0.1:54324 |

`review-up.sh` crea una cuenta de administrador y otra de comprador, y muestra sus contraseñas solo en la terminal local. El asistente necesita `OPENROUTER_API_KEY` en `backend/.env`; sin ella funciona en modo degradado ([docs/setup.md](docs/setup.md), «Configuración del asistente»).

## Despliegue

El mismo `deploy/compose.yml` sirve en Windows 11 y en Linux ([docs/deploy.md](docs/deploy.md) §C).

```bash
sh deploy/scripts/generate-env.sh                                  # secretos aleatorios, sin imprimirlos
# revisar en deploy/.env: SITE_ADDRESS, PUBLIC_URL, puertos, SMTP_*, ASSISTANT_PROVIDER
docker compose -f deploy/compose.yml --profile local up -d --build --wait
sh deploy/scripts/migrate.sh                                       # migraciones 0001 → 0017 y rol valmont_app
```

- **Resultado:** 8 servicios en marcha (7 con healthcheck `healthy`). La app queda en `PUBLIC_URL` (por ejemplo `https://localhost:18443`, con el certificado de la CA interna de Caddy).
- **Primer administrador:** se registra en la app y se le da el rol por SQL (§C, paso 8).
- **Dominio público con HTTPS automático:** `SITE_ADDRESS=<dominio>`, puertos 80/443 y `HSTS_MAX_AGE=31536000`.
- **Demostración pública sin abrir puertos, con un túnel rápido de Cloudflare (gratuito, sin cuenta, T-236):**
  ```bash
  sh deploy/scripts/tunnel.sh up      # arranca cloudflared (perfil tunnel), pone la URL https://….trycloudflare.com en PUBLIC_URL y reconstruye el frontend
  sh deploy/scripts/tunnel.sh status  # URL pública actual
  sh deploy/scripts/tunnel.sh down    # detiene el túnel y devuelve PUBLIC_URL a su valor anterior
  ```
  - Cloudflare termina el TLS y entra por el puerto interno `:8081` de Caddy, que no se publica: el sitio de producción no cambia.
  - La URL cambia en cada `up`. Mientras el túnel está activo, la app solo admite formularios desde esa URL.
  - Sin SLA: solo para demostraciones. Para un uso estable, un túnel con nombre y dominio propio.

## Operación y mantenimiento

Manual completo en [docs/deploy.md](docs/deploy.md) §E. Cubre la preparación, la operación diaria, la actualización, la rotación de claves y las incidencias.

| Tarea | Comando o referencia |
|---|---|
| Actualizar a una versión nueva | `git pull` → `docker compose -f deploy/compose.yml up -d --build --wait` → `sh deploy/scripts/migrate.sh` (idempotente) |
| Copia de seguridad cifrada (GPG) | `BACKUP_GPG_RECIPIENT=<clave> sh deploy/scripts/backup.sh` → `valmont-<fecha>.tar.gpg` y su `.sha256` |
| Restaurar | `sh deploy/scripts/restore.sh <copia>`, verificada tabla a tabla (§C, «Copias de seguridad y restauración») |
| Tareas programadas | Temporizadores systemd de purga del asistente y limpieza de Storage (`deploy/systemd/`) |
| Migración nueva (desarrollo) | `uv run alembic revision --autogenerate --rev-id 00NN -m "<cambio>"` → revisión con la skill `database-migration-review` |
| Apagar conservando los datos | `docker compose -f deploy/compose.yml --profile local down` (`-v` borra la BD: requiere aprobación) |

## Datos de demostración

`scripts/demo/` carga, por la API real, un dataset verosímil en una instancia desplegada:
- 18 relojes en 5 categorías, con especificaciones completas y 3 fotografías por reloj, generadas con la IA de Figma;
- stock y movimientos;
- promociones;
- clientes;
- unos 30 pedidos con pagos aprobados y rechazados, repartidos en 60 días.

`scripts/demo/capture.mjs` produce las capturas de [docs/evidencias](docs/evidencias/). Detalle en [scripts/demo/README.md](scripts/demo/README.md). Las imágenes son de diseños originales generados con IA, no de productos reales.

## Pruebas y calidad

| Suite | Comando | Alcance |
|---|---|---|
| Backend unitarias | `cd backend && uv run pytest -q` | Dominio, casos de uso, contratos HTTP, capas, seguridad |
| Backend integración | `uv run pytest -m integration -q` | Con PostgreSQL real; cada ejecución crea y borra su propia BD |
| Lint y formato | `uv run ruff check .` · `uv run ruff format --check .` | |
| Frontend tipos y build | `cd frontend && npm run check && npm run build` | |
| Frontend unitarias | `npx vitest run` | Componentes, páginas SSR, clientes de API y contrato con el OpenAPI |
| E2E | `npx playwright test` | Flujos completos en escritorio y móvil, accesibilidad con axe y rendimiento |

**Proceso:**
- **Quién prueba:** las pruebas las escribe y ejecuta un agente de QA independiente (D-033).
- **Verificación antes de integrar:**
  - cada cambio pasa QA y pruebas de mutación de los controles críticos;
  - antes del commit se comprueba la huella del índice aprobado;
  - la integración en `main` es por fast-forward (D-034).
- **Última regresión completa (2026-11-30):**
  - backend: 6087 unitarias y 4385 de integración con PostgreSQL real;
  - frontend: 14 400 Vitest y 2659 E2E de Playwright;
  - accesibilidad WCAG 2.2 AA de todo el mapa del sitio, más rendimiento.
- **Fallo conocido:** una prueba de regresión visual en móvil, por una diferencia de 0,016 px en un icono del filtro del catálogo. Pasa contra `main`.
- **Detalle:** comandos, logs y capturas en [docs/evidencias/07-pruebas](docs/evidencias/07-pruebas/RESUMEN.md).

## Seguridad y privacidad

- **Autorización siempre en el backend:** la identidad sale del token validado (ES256, JWKS), nunca de un id recibido, y un cliente solo accede a sus propios datos.
- **Mínimos privilegios:** el backend se conecta con el rol `valmont_app`. El esquema `app` está cerrado a la API de datos de Supabase y la auditoría es de solo inserción.
- **Datos de negocio:** precio, stock y estado de los pedidos salen siempre de la base de datos. Los importes se manejan en céntimos, nunca con decimales flotantes.
- **Defensas web:**
  - BFF con comprobación de `Origin`;
  - cabeceras de seguridad en Caddy (CSP `frame-ancestors`, `nosniff`, HSTS configurable);
  - límites de tamaño del cuerpo y errores sin trazas;
  - logs sin secretos ni parámetros SQL.
- **Privacidad (Ley 29733):** política versionada. La ficha del cliente en el backoffice no muestra la fecha de nacimiento (D-072), y abrirla queda auditado.
- **Auditorías:** auditorías finales con Opus de pedidos, pagos y asistente, sin hallazgos críticos ni altos abiertos. Evidencias en [docs/evidencias/08-seguridad](docs/evidencias/08-seguridad/).
- **Secretos:** nunca se versionan. El hook de pre-commit rechaza literales sospechosos.

## Documentación y metodología

| Documento | Para qué |
|---|---|
| [docs/requirements.md](docs/requirements.md) | RF, RNF y reglas de negocio, con identificadores estables |
| [docs/modules.md](docs/modules.md) | Arquitectura, módulos, convenciones y excepciones entre módulos |
| [docs/decisions.md](docs/decisions.md) | Decisiones (D-001 … D-073) con contexto y alternativas |
| [docs/planning.md](docs/planning.md) | Plan, fases y estado actual |
| [docs/setup.md](docs/setup.md) | Entorno, comandos y problemas conocidos |
| [docs/deploy.md](docs/deploy.md) | Lanzamiento, copias y manual de operación |
| [docs/design_ui/](docs/design_ui/) | Brief de marca y vistas desde Figma |
| `docs/modules/<módulo>/SPEC.md` | Especificación, contrato API y criterios de aceptación por módulo |
| [AGENTS.md](AGENTS.md) | Reglas para los agentes de IA que desarrollan el proyecto |

El proyecto se desarrolló con un **equipo multiagente** coordinado por un Leader:
- **Roles:** líderes técnicos de backend y frontend, coordinadores de módulo, desarrolladores y un QA independiente.
- **Fuente de verdad:** `docs/`.
- **Ciclo de cada tarea:** SPEC → código ∥ pruebas → verificación de QA → commit → `main` → revisión manual del propietario.

---

## Evidencias

Evidencias de la entrega del MVP, tomadas el 2026-11-30 en el stack de lanzamiento (`valmont-demo`, `https://localhost:18443`) con el dataset de [`scripts/demo/`](scripts/demo/). El índice completo, con el método y los límites, está en [docs/evidencias/README.md](docs/evidencias/README.md).
- **Capturas de navegador:** marco con la URL real; el script comprueba el contenido antes de cada captura.
- **Capturas de terminal:** se generan desde la salida real de cada comando, que se guarda en `logs/` junto a cada imagen.
- **Sin secretos:** ninguna imagen ni log contiene contraseñas ni claves.

| # | Requisito de la entrega | Evidencias |
| 1 | Catálogo de productos | [Portada](docs/evidencias/01-catalogo/01-portada.png) · [Listado](docs/evidencias/01-catalogo/02-listado.png) · [Filtro por categoría](docs/evidencias/01-catalogo/03-filtro-categoria.png) · [Ficha con galería y especificaciones](docs/evidencias/01-catalogo/04-ficha.png) |
| 2 | Carrito con un producto agregado | [Carrito](docs/evidencias/02-carrito/01-carrito.png) |
| 3 | Pedido generado con estado visible | [Checkout con dirección](docs/evidencias/03-pedido/01-checkout-direccion.png) · [Pedido creado, pendiente de pago](docs/evidencias/03-pedido/02-pedido-creado.png) · [Mis pedidos con sus estados](docs/evidencias/03-pedido/03-lista-pedidos.png) · [Detalle con historial de estados](docs/evidencias/03-pedido/04-detalle-pedido.png) |
| 4 | Pago simulado y registro de intentos | [Intento rechazado registrado](docs/evidencias/04-pago/01-intento-rechazado.png) · [Pago aprobado](docs/evidencias/04-pago/02-pago-aprobado.png) · [Intentos del pedido](docs/evidencias/04-pago/03-intentos-pago.png) |
| 5 | Panel de administración: stock y movimientos | [Inventario con stock bajo y agotado](docs/evidencias/05-admin-inventario/01-inventario.png) · [Movimientos de un producto](docs/evidencias/05-admin-inventario/02-detalle-movimientos.png) · [Panel con KPI y alertas](docs/evidencias/05-admin-inventario/03-panel.png) |
| 6 | Asistente con una recomendación | [Pregunta y respuesta](docs/evidencias/06-asistente/01-recomendacion.png) · [Tarjetas con precio y stock de la BD](docs/evidencias/06-asistente/02-tarjetas.png) |
| 7 | Pruebas de software | [Resumen con comandos y resultados](docs/evidencias/07-pruebas/RESUMEN.md) · [pytest unitario: 6087](docs/evidencias/07-pruebas/03-pytest-unitario.png) · [pytest integración con BD: 4385](docs/evidencias/07-pruebas/04-pytest-integracion.png) · [Vitest: 14 400](docs/evidencias/07-pruebas/07-vitest.png) · [E2E Playwright completa](docs/evidencias/07-pruebas/08-e2e-playwright-completa.png) · [Accesibilidad WCAG 2.2 AA y rendimiento](docs/evidencias/07-pruebas/10-e2e-t208-a11y-rendimiento.png) · [Stock y reservas](docs/evidencias/07-pruebas/11-inventario-stock-reservas.png) · [Pago simulado e idempotencia](docs/evidencias/07-pruebas/13-pagos-simulado-idempotencia.png) · [Resumen del panel](docs/evidencias/07-pruebas/16-resumen-panel-t141-backend.png) · [Accesibilidad de /ingresar](docs/evidencias/07-pruebas/20-a11y-ingreso-fix.png) |
| 8 | Pruebas de seguridad | [Resumen con comandos y resultados](docs/evidencias/08-seguridad/RESUMEN.md) · [Suite de seguridad del backend](docs/evidencias/08-seguridad/01-pytest-seguridad-por-nombre.png) · [Autorización 401/403 e IDOR](docs/evidencias/08-seguridad/10-autorizacion-401-403-idor.png) · [Precio y stock desde la BD](docs/evidencias/08-seguridad/11-precio-y-stock-desde-la-bd.png) · [Inyección, XSS y LIKE](docs/evidencias/08-seguridad/12-inyeccion-xss-like.png) · [Cabeceras y límite 413](docs/evidencias/08-seguridad/14-cabeceras-limites-413.png) · [Barandillas del asistente](docs/evidencias/08-seguridad/17-asistente-barandillas.png) · [Logs sin secretos](docs/evidencias/08-seguridad/18-sin-secretos-en-logs.png) · [Privacidad y auditoría de solo inserción](docs/evidencias/08-seguridad/19-privacidad-ficha-y-auditoria-solo-insercion.png) · [Mutación: el código previo a T-233 falla](docs/evidencias/08-seguridad/20-t233-mutacion-codigo-previo.png) |
| 9 | Resumen de despliegue | [docker compose ps: 8 servicios](docs/evidencias/09-despliegue/01-docker-compose-ps.png) · [Construcción y arranque](docs/evidencias/09-despliegue/02-docker-compose-up.png) · [Comprobaciones HTTP y cabeceras](docs/evidencias/09-despliegue/03-comprobaciones-http.png) · la app en `https://localhost:18443` (barra de direcciones de las capturas 1 a 6) |
| 10 | Auditoría, logs y métricas | [Registro de auditoría](docs/evidencias/10-auditoria-metricas/01-auditoria.png) · [Detalle antes y después](docs/evidencias/10-auditoria-metricas/02-detalle-entrada.png) · [Reportes de ventas (60 días)](docs/evidencias/10-auditoria-metricas/03-reportes.png) · [Pedidos del admin](docs/evidencias/10-auditoria-metricas/04-pedidos.png) · [Clientes](docs/evidencias/10-auditoria-metricas/05-clientes.png) · [Ficha de cliente auditada](docs/evidencias/10-auditoria-metricas/06-ficha-cliente.png) |
| 11 | Mantenimiento: migración, copias y documentación | [Migraciones 0001 → 0017](docs/evidencias/11-mantenimiento/01-migraciones.png) · [Copia cifrada con GPG y su suma](docs/evidencias/11-mantenimiento/02-copia-cifrada.png) · [Versión del esquema](docs/evidencias/11-mantenimiento/03-version-esquema.png) · [Manual: cómo actualizar](docs/evidencias/11-mantenimiento/04-manual-actualizar.png) |

**Túnel de Cloudflare:** las capturas se tomaron en local. Para la exposición, el stack se publica con `sh deploy/scripts/tunnel.sh up` (ver [Despliegue](#despliegue)).
