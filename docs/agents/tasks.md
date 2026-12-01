# Tablero de tareas

> Escritura aditiva: cada agente agrega o actualiza solo sus filas (skill `coordinador-multiagente` §6).
> Estados y plantillas: [PROTOCOL.md](PROTOCOL.md) §3, §5, §6. Los paquetes de las tareas de módulo viven en `docs/modules/<módulo>/STATUS.md`; los de tareas transversales, abajo.

| ID | Descripción | Rol | Agente | RF / D | Documentos | Estado | Notas de continuidad |
|---|---|---|---|---|---|---|---|
| T-001 | Base documental `docs/` desde cero | docs, arquitectura | claude-leader | OE07 | requirements, modules, planning, setup, decisions | DONE | — |
| T-002 | Protocolo de agentes, subagentes y skills | docs, arquitectura | claude-leader | OE07, D-004 | agents/PROTOCOL.md, skills/README.md | DONE | Validado con T-007: backend-dev cargó sus skills y entregó el traspaso de 11 puntos |
| T-003 | Configuración de Kombai y flujo Figma | ui | claude-leader | D-006 | design_ui/DESIGN.md, `.kombai/rules/` | DONE | Obsoleta: Kombai eliminado en T-108 (D-031) |
| T-004 | Esqueleto backend FastAPI + uv con `/health` | arquitectura | claude-leader | D-007 | modules.md §4, setup.md §3 | DONE | ruff, pytest (1/1) y servidor con `curl` verificados |
| T-005 | Esqueleto frontend Astro 7 | arquitectura | claude-leader | D-008 | modules.md §5, setup.md §3 | DONE | `astro check` 0 errores, build OK |
| T-006 | Supabase local (CLI vía npx + `supabase/config.toml`) | arquitectura | claude-leader | D-011 | setup.md §3 | DONE | 7 contenedores sanos; Postgres 17.11; Auth y Mailpit responden 200; `backend/.env` creado (ignorado) |
| T-007 | Base del backend: configuración por entorno, errores centralizados, logging con id de solicitud | backend | backend-dev (revisa claude-leader) | RNF09, RNF05 | modules.md §4 | DONE | Traspaso abajo; 15 pruebas en verde |
| T-008 | SPEC del módulo `identity` | requisitos, backend | claude-leader | RF01, RF11.02, RF13, D-009 | docs/modules/identity/SPEC.md | DONE | Perfil mínimo aprobado por el usuario; falta que el frontend revise el contrato · 2026-11-29 (T-206): SPEC en `9e92a53`; el frontend consume el contrato desde T-126…T-129 y la ampliación T-113 está aprobada (D-045) |
| T-009 | SPEC del módulo `catalog` | requisitos | module-coordinator | RF02, RF06.01–03 | requirements.md RF02, RF06 | CANCELLED | Sustituida por T-025 (rango del módulo) |
| T-010 | Sistema de diseño Kombai (`.ds`) y primer componente desde Figma | ui | frontend-lead + Kombai | D-006, D-012 | design_ui/DESIGN.md | CANCELLED | Kombai eliminado (D-031); la sustituyen T-110 y T-111 |
| T-011 | Inicializar git y commit base | — | usuario | D-013 | decisions.md D-013 | CANCELLED | Fusionada en T-012 |
| T-012 | Credenciales fuera del proyecto + `git init` + commit base | — | claude-leader + usuario | D-013 | decisions.md D-013 | DONE | Credenciales en `%USERPROFILE%\.claude-valmont`; commit base `f931a54` en `main`; trabajo en la rama `worktree-fase1-backend-db` |
| T-013 | Documentación al día con D-009…D-017 y correcciones de la auditoría | docs | claude-leader | D-009…D-017 | decisions, requirements, modules, skills | DONE | — |
| T-014 | Instalar Docker Desktop | arquitectura | claude-leader | D-011 | setup.md §1 | DONE | Docker Desktop 29.9.2 + Compose v5.6.1; `hello-world` OK |
| T-015 | Capa de datos: SQLAlchemy + Alembic, esquema `app`, BD de pruebas | backend | backend-dev (revisa claude-leader) | D-010 | modules.md §4 | DONE | Traspaso abajo; 17 pruebas unitarias + 5 de integración |
| T-016 | Autenticación: verificación del JWT, `app.profiles`, `current_user` / `require_admin` | backend, seguridad | backend-dev + qa-reviewer | RF01.05, RF13.01, RF13.02, D-009, D-018 | docs/modules/identity/STATUS.md | DONE | 2 rondas; qa-reviewer APROBADO; E2E con token ES256 real OK |
| T-017 | Ficha de lanzamiento `docs/deploy.md` (Windows 11 / Linux) | docs, arquitectura | claude-leader | D-011 | docs/deploy.md | DONE | Sección A verificada (A-11 parcial hasta la Fase 5); B pendiente de un equipo Linux; C en el hito M1 · 2026-11-29 (T-206): D-063 (D-F4): el runbook se cierra tras T-018h y T-018g, antes de T-210 · 2026-11-29: runbook §E (preparación, operación, actualizar, rotar claves, incidencias, límites de v1.0.0); lo de Linux queda 🧭 hasta un servidor real |
| T-105 | Protocolo de control de versiones: PROTOCOL §11, skill `version-control` y hooks de `.githooks/` (petición del usuario) | docs, arquitectura | claude-leader | D-026 | docs/agents/PROTOCOL.md §11 | DONE | Hooks probados (9/9 casos) y activos con `core.hooksPath` |
| T-106 | Las pruebas las ejecuta solo qa-reviewer, y el Leader hace el commit tras su APROBADO (petición del usuario) | docs, arquitectura | claude-leader | D-028 | docs/agents/PROTOCOL.md §1, §3, §5, §11 | DONE | Rige desde 2026-10-27; la ronda 2 de T-042 (`615189d`) es anterior |
| T-107 | Subagentes con Sonnet 5.5 (`model: sonnet`): eficiencia, eficacia y bajo costo (petición del usuario) | arquitectura | claude-leader | — | `.claude/agents/*.md`, CLAUDE.md | DONE | Rige desde 2026-10-27; la prueba de humo de T-104 ya estaba en marcha con el modelo heredado. Ampliada con el esfuerzo por rol en T-108 (D-032) |
| T-108 | Configuración de Claude: Figma por MCP en lugar de Kombai, modelos y esfuerzo por rol, QA escribe las pruebas, integración en `main` con revisión manual, plugins/skills/MCP y commits sin firma de IA (petición del usuario) | arquitectura, docs | claude-leader (+ subagente de documentación) | D-031…D-036 | decisions.md, PROTOCOL.md, CLAUDE.md, AGENTS.md, `.claude/`, `.mcp.json`, `scripts/review-up.sh` | DONE | `49192b0`, `61de7e5`, `f0a61a9` integrados en `main`. Hook `commit-msg` probado (5/5 casos); `scripts/review-up.sh` verificado desde `main` (API, tienda, Studio y Mailpit responden) |
| T-110 | Brief técnico de diseño y marca desde Figma (`docs/design_ui/BRIEF.md`) | ui | frontend-lead | D-031, RNF01, RNF07 | design_ui/ | DONE | URL: archivo `xRC4mg5JmdqlZ6mbv97kGO` (VALMONT). Base obligatoria: la página `guide_design_brand` (brief existente), que se toma tal cual y se complementa. MCP de Figma autorizado el 2026-11-26 |
| T-111 | Inventario de vistas y matriz de componentes reutilizables (`docs/design_ui/VIEWS.md`); propuestas de D-012 y D-014 con evidencia | ui | frontend-lead | D-031, D-012, D-014 | design_ui/ | DONE | Va en la misma pasada que T-110. Páginas a capturar con estructura y detalle, coherentes con el brief: `landing`, `auth`, `products`, `orders`, `wishlist`, `pay`. No se capturan: `admin`, que tiene otro diseño y una estructura pobre (el backoffice se diseña desde el brief), ni `others`, la página de contacto básica (solo una nota en VIEWS) |
| T-113 | identity: fecha de nacimiento en el perfil y mayoría de edad (18) para comprar; ampliar la SPEC de identity (dónde se exige, migración, contrato de perfil, privacidad) | identity, backend | module-coordinator → backend-dev + qa-reviewer | RF01.07, D-041 (P-8), Ley 29733 | docs/modules/identity/ | DONE (SPEC aprobada, D-045) | Primero la ampliación de la SPEC; afecta a orders (comprobación al crear el pedido) y a la pantalla de registro |
| T-138 | identity backend: `birth_date` (migración 0012, dominio, repositorio, `GET`/`PATCH /identity/me`, fijable una vez) y `EnsureAdult` | identity, backend | backend-dev + qa-reviewer | RF01.07, D-041 P-8, D-045 | docs/modules/identity/STATUS.md | DONE (026c5db) | paquete en el STATUS de identity |
| T-139 | orders: exigir la mayoría de edad al crear el pedido (`EnsureAdult`, 409 `birth_date_required`/`underage`) | orders, backend | backend-dev + qa-reviewer | D-045 | docs/modules/identity/STATUS.md | DONE (df42025) | tras T-138; cambio mínimo en orders (auditado) |
| T-140 | Diseño del backoffice en Figma (frames base: layout con sidebar, panel de KPI, listado con tabla y filtros, detalle con formulario) y su extracción a `VIEWS.md` | ui, diseño | frontend-lead | D-046, BRIEF §1 y §7 | docs/design_ui/VIEWS.md §12, BRIEF.md §14 · Figma página `backoffice` `193:13` | DONE | dirección visual y decisiones D-B1…D-B7 aprobadas por el usuario (D-049); segunda pasada de diseño (productos, inventario, promociones; H-B7) pendiente |
| T-141 | Endpoint de resumen del panel de administración (KPI y alertas en una sola llamada), sustituye la derivación desde listados (D-049, D-B3 B) | backend, ui | claude-leader + qa-reviewer | D-049, D-073 | docs/modules/reports/SPEC.md §13 | DONE | 155fa90 · QA APROBADO: 6049 unitarias, 4379 de integración, 14400 Vitest, E2E del panel, 4 mutaciones detectadas · `GET /reports/dashboard`; `loadDashboard` con una sola llamada |
| T-142 | Backoffice: tema `[data-context="backoffice"]`, `AdminLayout`, guardia de administrador (`/admin/**`, 403 «Sin permiso»), `NavItem`, `UserMenu`, iconos; **plan de implementación del backoffice (§10 de ui/STATUS)** | ui | frontend-lead (plan); frontend-dev + qa-reviewer | D-046, D-049, RF13.02 | docs/modules/ui/STATUS.md §10 | DONE | acceso por SSR con `serverTransport` (D-AB1); ola 1 = T-142 ∥ T-143 ∥ T-144 · 2026-11-29 (T-206): integrada en `7652900`; plan aprobado en D-050 (`d352052`) |
| T-143 | Backoffice: base de UI (`StatusPill`, `DataTable`, `Timeline`, `ConfirmDialog`, `KpiCard`, `Button` danger/ghost/sm, `Notice` con acción, auditoría de roles) | ui | frontend-dev + qa-reviewer | D-049 | docs/modules/ui/STATUS.md §10.7 | DONE | paralelo a T-142; se integra después · 2026-11-29 (T-206): integrada en `a1aaa6f` |
| T-144 | Backoffice: clientes de API de administración (`lib/api/admin-{orders,catalog,inventory}.ts`) y utilidades puras (`lib/admin/*`) | ui | frontend-dev + qa-reviewer | D-015, D-037 | docs/modules/ui/STATUS.md §10.7 | DONE | firmas 3.7 y 3.8 cotejadas con el OpenAPI · 2026-11-29 (T-206): integrada en `56cdf71` |
| T-145 | Backoffice: panel `/admin` (KPI y alertas derivados de los listados, D-B3 A) | ui | frontend-dev + qa-reviewer | D-049 | docs/modules/ui/STATUS.md §10.7 | DONE | T-141 lo sustituirá por el endpoint de resumen · 2026-11-29 (T-206): integrada en `7ba2ee5` |
| T-084 | Backoffice de pedidos: **listado** (el detalle pasa a T-146) | orders, ui | frontend-dev + qa-reviewer | RF13.03, RF12.02, CA-ORDERS-16 | docs/modules/orders/STATUS.md T-084 · docs/modules/ui/STATUS.md §10.7 | DONE | ya no depende de T-081 ni de T-111 · 2026-11-29 (T-206): integrada en `63e5182` |
| T-146 | Backoffice: detalle de pedido, transiciones válidas y «Cancelar y reembolsar» | orders, ui | frontend-dev + qa-reviewer | RF13.03, RF04.04, CA-ORDERS-17…19 | docs/modules/ui/STATUS.md §10.7 | DONE (101d720) | solo se pintan los destinos de `can_transition_to` (D-B4) |
| T-147 | Backoffice: formulario de producto (crear y editar), publicación, `Select`, `Textarea`, `RadioGroup`, `SpecsEditor` | catalog, ui | frontend-dev + qa-reviewer | RF06.01, RF06.02, RF06.07 | docs/modules/ui/STATUS.md §10.7 | DONE | importes con `parseSoles` (H-B6) · 2026-11-29 (T-206): integrada en `824c83b` |
| T-148 | Backoffice: imágenes del producto (subida, `alt`, reordenar con arrastre y botones, borrar; 413/415/409/503) | catalog, ui | frontend-dev + qa-reviewer | RF06.03, D-048, D-049 (D-B7) | docs/modules/ui/STATUS.md §10.7 | DONE (b375e50) | amplía el transporte con `FormData` |
| T-149 | Backoffice: listado de productos `/admin/productos` (sin frame; patrón de pedidos) | catalog, ui | frontend-dev + qa-reviewer | RF06.01, H-B10 | docs/modules/ui/STATUS.md §10.7 | DONE | decisión D-AB2 del usuario · 2026-11-29 (T-206): integrada en `c400a1c`; desbloqueada por D-050 (D-AB2) |
| T-150 | Administrador de revisión `admin.demo@example.com` en `review-up.sh` | infra | — | D-050 (D-AB3) | docs/setup.md | DONE | `c2a8bc9`; regla de `service_role` ajustada en `79602f8` (fila añadida en T-206) |
| T-114 | Guía de revisión manual: qué muestra cada servicio (Studio en el esquema `app`, Mailpit, API con Authorize, tienda esqueleto) y aviso en `review-up.sh` | infra, docs | claude-leader | D-034, D-010 | docs/setup.md | DONE | Origen: el usuario no veía tablas en Studio (esquema `public`). Pendiente aparte: correos de Auth en inglés (plantillas en español, puerta Docker) |
| T-115 | Correos de Supabase Auth en español con la marca Valmont (confirmación, recuperación, enlace mágico, cambio de correo, invitación) | infra, ui | claude-leader | AGENTS.md (idioma), BRIEF §1-§2, D-011 (ficha aprobada por el usuario 2026-11-26) | supabase/templates/ | DONE | Verificado con un registro en Mailpit |
| T-116…T-131 | Pista de frontend: tokens y layouts, componentes `ui/`, cabecera y pie, portada, Nosotros, catálogo, ficha, sesión SSR, ingreso, registro, cuenta e infraestructura de pruebas | ui, frontend | frontend-dev + qa-reviewer (T-130: qa-reviewer) | D-012, D-014, D-024, D-025, D-041, D-042 | docs/modules/ui/STATUS.md | DONE | T-116 (7459771) y T-130 (eaa407b) DONE, QA APROBADO; T-117 DONE (92f6727); T-118 DONE (a280dda); T-120 DONE (d90bbc9); T-119 DONE (4974fb3); T-123 DONE (eff4acc); T-121 DONE (6b54197); T-125 DONE (079de69) y fix T-132 DONE (73f2459); T-122 DONE (97fb7ad); T-124 DONE (414be2f) — hito tienda navegable; fixes visuales T-133…T-137 (D-044; T-137 DONE 948e515, T-134 DONE cc0c7fb, T-135 DONE f4d723e, T-133 DONE 48ffdd5, T-136 DONE 161e085) — correcciones visuales de D-044 completas; T-126 DONE 5a1e137 (sesión SSR, `/bff`, guardia); T-127 DONE 7d712fe (ingreso); T-129 DONE 8fd9aec (cuenta); T-128 + T-131 DONE 4849483 (registro con fecha); T-131 BLOCKED (T-113); libres T-132…T-139. Ajustes propuestos a T-060, T-069, T-054 y T-081…T-084 en ui/STATUS §7 (los aplica cada tarea al planificarse) · 2026-11-29 (T-206): todas DONE en `docs/modules/ui/STATUS.md`; T-131 cerrada con T-128 en `4849483` |
| T-101 | Rol de BD `valmont_app` con privilegios mínimos (migración 0006) | backend, seguridad | backend-dev + qa-reviewer | D-029, RNF02 | paquete abajo | DONE | `4c6b79e`; APROBADA por qa-reviewer con D-028 (704 + 267, 3 mutantes detectados). Los dos MENOR: uno en la skill de migraciones y otro en T-100 |
| T-102 | Imagen del frontend: `@astrojs/node` 11.1.9 (D-024), `output: 'static'` con adaptador standalone y `frontend/Dockerfile` | frontend, arquitectura | frontend-dev + qa-reviewer | D-024, D-029 | paquete abajo | DONE | `aa0ae5b`; APROBADA por qa-reviewer con D-028. `output: 'static'` confirmado por el Leader (D-024). Sus dos MENOR (`init: true` y `**/.env*`) pasan a T-100 |
| T-100 | Imagen del backend y stack de despliegue `deploy/`: compose, Caddyfile, Supabase autohospedado fijado, `.env.example` y alta de la contraseña de `valmont_app` | backend, arquitectura | backend-dev + qa-reviewer | D-011, D-018, D-029 | paquete abajo | DONE | `666b3db`; APROBADA por qa-reviewer en la ronda 2 (D-028) y probada en ejecución en T-104. `roles.sql` recortado (BLOQUEANTE-1), Caddy solo con h1/h2 y LF en los archivos de Docker. Supabase fijado en el tag `self-hosted/v0.8.3`. ES256 resuelto con `GOTRUE_JWT_KEYS` (Auth v2.197.0); evidencia en el traspaso. Gateway Kong (override oficial, en desuso a favor de Envoy). `CONNECT` no se revoca (decisión en `deploy/scripts/migrate.sh`). Hechos los MENOR de T-101 y T-102 |
| T-103 | Copias de seguridad: `pg_dump` diario y restauración probada (RNF12) | arquitectura | backend-dev + qa-reviewer | D-029, RNF12 | paquete abajo | DONE | `f8f80a1` y `39b8bea`. La prueba real repetida está APROBADA por qa-reviewer: copia cifrada (D-030), restauración idéntica en un stack nuevo, negativa a repetir, fallo forzado, `--sobrescribir`, fallo del borrado y los negativos del pre-vuelo. Ficha §C-10 al día. Los MENOR pasan a T-018 y que el Leader haga el commit. Ver "ronda 3" en el traspaso |
| T-104 | Prueba de lanzamiento en este Windows 11 (`https://localhost`) y sección C de la ficha verificada | arquitectura | claude-leader + qa-reviewer | D-029 | docs/deploy.md §C | DONE | Ficha confirmada por el usuario (con puertos poco comunes). Puertos configurables en `f7f49e5`. Prueba de humo APROBADA por qa-reviewer: 8 servicios en healthy, ES256 de punta a punta, `valmont_app`, subidas por Caddy, búsqueda y auditoría. §C de la ficha al día. Stack detenido con los volúmenes conservados; quedan datos de prueba (usuario `qa-t104@example.test`, producto `QA-T104-001`) y 3 filas de auditoría imborrables en el volumen local |
| T-019 | Ajustes de contrato de identity tras la revisión de frontend-lead: `validation_error.details` sin `url` (solo `loc`, `type`, `msg`) y `Money.currency` obligatorio en el OpenAPI | backend | backend-dev | RF01.06 | docs/modules/identity/SPEC.md §7 | DONE | Hecho con T-027: `Money-Output` exige `amount` y `currency`; `details` = `loc`, `type`, `msg` |
| T-018 | Endurecimiento antes del lanzamiento (paraguas): se descompone en T-018a…T-018h y T-018q, con paquetes PROTOCOL §3 en `docs/modules/hardening/STATUS.md`. Incluye R-14 de orders y R-11/R-4/R-10 de payments, MENOR-1/2/3 de T-096, JWKS, `DETAIL` de PostgreSQL, bidi/invisibles, límites del OpenAPI, huérfanos de Storage (T-029), MENOR de T-103 y de T-104, ui N-9 y las pruebas inestables de payments | backend, seguridad | backend-dev + qa-reviewer | RNF02, RNF10, RNF12 | docs/modules/hardening/STATUS.md | IN_PROGRESS | READY: **T-018a** (cabeceras y límite de cuerpo), **T-018b** (logs y JWKS), **T-018e** (límites del OpenAPI), **T-018f** (huérfanos de Storage), **T-018q** (QA: pruebas inestables), todos en paralelo (archivos disjuntos). PROPUESTO, esperan decisión del Leader: **T-018c** (`Idempotency-Key` solo UUID, D-H1) y **T-018d** (bidi/invisibles en 6 módulos, D-H2). BLOCKED: **T-018g** (copias, `deploy/`: ficha D-011). BACKLOG: **T-018h** (despliegue con dominio real: Astro `allowedDomains`, Caddy, HSTS) · 2026-11-29 (T-206): DONE: T-018a y T-018b (`a75e77c`), T-018c y T-018e (`45ae4c1`), T-018d (`297a8d8`), T-018f (`42af4eb`), T-018i (`43d070f`), T-018q (`0d653d2`), T-018r (`085b32c`). Quedan, según D-063: **T-018h** (dominio por variable de entorno, D-F1; cierra M3 del asistente) y **T-018g** (copias, `deploy/`, ficha D-011), tras T-207 y T-208 (D-F4) · 2026-11-29: **T-018h DONE** (`7a413d0`; D-067). Queda **T-018g** · 2026-11-29: **T-018g DONE** (`a3c7f20`; corrige además la restauración rota desde la migración 0013). Endurecimiento cerrado |
| T-018i | Imágenes de producto subidas: WebP optimizado y sin metadatos con Pillow `==13.0.0` | backend | backend-dev + qa-reviewer | D-047 (D-H3), D-048 | docs/modules/hardening/STATUS.md | DONE | `43d070f`; SPEC de catalog al día en `7084aa5` (fila añadida en T-206) |
| T-018r | Aislamiento de la BD de las pruebas de integración y de migración (BD temporal por ejecución) | qa | qa-reviewer | — | docs/modules/hardening/STATUS.md, docs/setup.md | DONE | `085b32c`; cierre `93fb4e7` (fila añadida en T-206) |

| T-020 | SPEC de audit | requisitos, backend | claude-leader | RF14 | docs/modules/audit/SPEC.md | DONE | Sin preguntas de negocio bloqueantes |
| T-021 | `app.audit_log` de solo inserción, `AuditRecorder` y `AuditRecorderDep` | backend | backend-dev (revisa claude-leader) | RF14.01, RF14.02 | docs/modules/audit/STATUS.md | DONE | 147 pruebas unitarias + 22 de integración; migración 0003 |
| T-025 | SPEC de catalog | requisitos, backend | claude-leader | RF02, RF06.01–03, RF06.07, D-019…D-023 | docs/modules/catalog/SPEC.md | DONE | Contrato revisado por frontend-lead; cambios incorporados |
| T-026…T-031 | Implementación de catalog | backend | backend-dev (+ qa-reviewer en T-028) | ver STATUS de catalog | docs/modules/catalog/STATUS.md | DONE | T-026…T-031 DONE (T-030: `58fc964`, verificada por qa-reviewer con D-028); queda un MENOR de pruebas para la próxima tarea de catalog |
| T-040 | SPEC de inventory | requisitos, backend | claude-leader | RF06.04–06, D-017, D-023, D-027 | docs/modules/inventory/SPEC.md | DONE | Decisiones del usuario D-027 |
| T-041…T-044 | Implementación de inventory | backend | backend-dev + qa-reviewer | ver STATUS de inventory | docs/modules/inventory/STATUS.md | DONE | T-041…T-044 DONE (última: `08cefce`); verificadas por qa-reviewer con D-028 desde T-042 |
| T-050 | SPEC de promotions | requisitos, backend | module-coordinator (revisa claude-leader) | RF09.01, RF09.02, D-037 | docs/modules/promotions/SPEC.md | DONE | Contrato §7 e hipótesis H-1…H-7 aprobadas por el Leader; T-051 READY |
| T-051…T-054 | Implementación de promotions (esquema y puerto, API de administración, precio vigente en catalog, interfaz) | backend, frontend | backend-dev + qa-reviewer; frontend-dev en T-054 | ver STATUS de promotions | docs/modules/promotions/STATUS.md | IN_PROGRESS | Backend completo (T-051…T-053 DONE). T-054 espera a T-110 y T-111 (Figma). Pendiente menor de QA: pruebas que combinen q o available con filtros de precio |
| T-055 | SPEC de cart | requisitos, backend | module-coordinator (revisa claude-leader) | RF03, D-038 | docs/modules/cart/SPEC.md | DONE | Preguntas resueltas en D-038; excepción (6); T-056 READY |
| T-056…T-062 | Implementación de cart (esquema, lectura, operaciones, puerto para orders) y su interfaz: pantalla del carrito, clientes de API de cart y wishlist, acciones de la ficha | backend, frontend | backend-dev + qa-reviewer; frontend-dev en T-060…T-062 | ver STATUS de cart | docs/modules/cart/STATUS.md · docs/modules/ui/STATUS.md §11 | DONE | Backend completo (T-056…T-059 DONE). Plan de la compra del cliente (frontend-lead, 2026-11-28): T-060 carrito (READY al integrar la ola 1), **T-061 clientes de cart y wishlist (READY)**, T-062 ficha (READY al integrar la ola 2). Libres: T-063–T-064 · 2026-11-29 (T-206): T-060 `81cd14b`, T-061 `33b0e8d`, T-062 `ea54cc9`; T-063–T-064 sin usar |
| T-065 | SPEC de wishlist | requisitos, backend | module-coordinator (revisa claude-leader) | RF10, D-039 | docs/modules/wishlist/SPEC.md | DONE | SPEC aprobada (D-039); T-066 READY |
| T-066…T-069 | Implementación de wishlist (esquema y lectura compartida, GET, POST/DELETE, pantalla) | backend, frontend | backend-dev + qa-reviewer; frontend-dev en T-069 | ver STATUS de wishlist | docs/modules/wishlist/STATUS.md · docs/modules/ui/STATUS.md §11 | DONE | Backend completo (T-066…T-068 DONE). T-065 DONE (SPEC aprobada en D-039; sin decisiones pendientes). T-069 READY al integrar la ola 1 de ui §11; su cliente de API es T-061 · 2026-11-29 (T-206): T-069 integrada en `81cd14b` |
| T-070 | SPEC de orders | requisitos, backend | module-coordinator (revisa claude-leader) | RF04, RF11.01, RF12, RF13.03, D-040 | docs/modules/orders/SPEC.md | DONE | SPEC aprobada por el Leader (D-040, contrato §7, H-1…H-6); T-071 y T-072 READY |
| T-071…T-084 | Implementación de orders (costuras, dominio, esquema, crear, leer, cancelar, puerto de pago, administración, pantallas) | backend, frontend | backend-dev + qa-reviewer; frontend-dev en T-081…T-084 | ver STATUS de orders | docs/modules/orders/STATUS.md | DONE | T-071 y T-072 DONE (09cda5f), T-073 DONE (3194a85), T-074 DONE (d9682c6), T-075 DONE (ca7a40a), T-076 DONE (780a33e), T-077 DONE (39c503a), T-078 DONE (b31df9e), T-079 DONE (9e98c42), T-080 DONE (dd81602) y fix T-085 DONE (b8a2017), QA APROBADO. **Backend de orders completo y auditado.** Pantallas T-081…T-084 en la pista de frontend. Pantallas (frontend-lead, 2026-11-28; docs/modules/ui/STATUS.md §11): T-081 cliente READY; T-083 mis pedidos, T-086 confirmación y T-087 detalle READY al integrar la ola 1; T-082 checkout READY al integrar la ola 2. T-088–T-089 libres · 2026-11-29 (T-206): T-081 `33b0e8d`, T-082 `012ae72`, T-083 `f7d5fed`, T-084 `63e5182`; T-086 y T-087 en sus filas |
| T-090 | SPEC y plan de payments | requisitos, backend | module-coordinator (revisa claude-leader) | RF05, RN-08, RN-11, D-016, D-017, D-040, D-041, D-043 | docs/modules/payments/SPEC.md | DONE | SPEC aprobada con D-043 (P-1…P-6) |
| T-091 | Costura de orders: `adapters/wiring.py` (R-13) | backend | backend-dev + qa-reviewer | excepción (7), T-077 | docs/modules/payments/STATUS.md | DONE (ca73b56) | proveedores de orders para payments |
| T-092…T-096 | Implementación de payments (dominio y pasarela simulada, esquema 0011, pagar, consultar, seguridad final con Opus) | backend | backend-dev + qa-reviewer (T-096: qa-reviewer con Opus) | ver STATUS de payments | docs/modules/payments/STATUS.md | DONE | T-092 DONE (2d596a2); T-093 DONE (0d0fdd1); T-094 DONE (ec34d3a); T-095 DONE (fbd006a); T-096 DONE (auditoría con Opus APROBADA) y fix T-099 DONE (8672a96). **Backend de payments completo y auditado.** |
| T-097…T-098 | Cliente de API de payments y pantalla de pago (T-082b de la pista ui) | frontend | frontend-dev + qa-reviewer | ver STATUS de payments | docs/modules/payments/STATUS.md · docs/modules/ui/STATUS.md §11 | DONE | T-097 READY; T-098 READY al integrar la ola 1 (pago por SSR, solo `card_last4` llega al servidor de Astro, D-CP1) · 2026-11-29 (T-206): T-097 `33b0e8d`, T-098 `9c2f0b2` |
| T-060 (plan) | Plan de la compra del cliente de punta a punta: carrito, deseos, checkout, pago, confirmación y pedidos (16 paquetes, contratos, reglas RT-C, decisiones D-CP1…D-CP5) | ui, frontend | frontend-lead | D-014, D-039…D-041, D-043, D-045, D-047 | docs/modules/ui/STATUS.md §11 | DONE | solo documentación; delegar la ola 1 tras D-CP5 · 2026-11-29 (T-206): plan en `de46e13`; D-CP1…D-CP5 aprobadas en D-051 (`e1af234`) |
| T-061 | Clientes de API de cart y wishlist (`lib/api/cart.ts`, `lib/api/wishlist.ts`) | cart, wishlist, ui | frontend-dev + qa-reviewer | RF03, RF10 | docs/modules/ui/STATUS.md §11.7 | DONE | ola 1; con T-081 y T-097, preparados en la rama t-apis · 2026-11-29 (T-206): integrada en `33b0e8d` |
| T-062 | Acciones de compra en la ficha: «Añadir al carrito» y corazón de deseos | cart, wishlist, ui | frontend-dev + qa-reviewer | RF03.01, RF10.01 | docs/modules/ui/STATUS.md §11.7 | DONE | depende de T-060, T-061, T-151 · 2026-11-29 (T-206): integrada en `ea54cc9` |
| T-086 | Confirmación `/checkout/confirmacion/[order_id]` | orders, ui | frontend-dev + qa-reviewer | RF04.01, RF05.02, RF12.01 | docs/modules/ui/STATUS.md §11.7 | DONE | división de T-082 · 2026-11-29 (T-206): integrada en `9c2f0b2` |
| T-087 | Detalle de pedido `/cuenta/pedidos/[order_id]`: progreso, cancelar, «Pagar» y volver a comprar | orders, ui | frontend-dev + qa-reviewer | RF12, RF04.04 | docs/modules/ui/STATUS.md §11.7 | DONE | división de T-083 · 2026-11-29 (T-206): integrada en `f7d5fed` |
| T-151 | Base de servidor y textos de la compra (`lib/server/store.ts`, `lib/purchase/*`, cuenta atrás) | ui | frontend-dev + qa-reviewer | RF03, RF04, RF05 | docs/modules/ui/STATUS.md §11.7 | DONE | ola 1; ID propuesto (D-CP5) · 2026-11-29 (T-206): integrada en `0d079d3` |
| T-152 | Componentes compartidos de la compra: `Stepper`, `QuantityStepper`, `OrderSummary`, `OrderLineMini`, `AddressBlock` | ui | frontend-dev + qa-reviewer | RF03, RF04, RNF07 | docs/modules/ui/STATUS.md §11.7 | DONE | ola 1; ID propuesto (D-CP5) · 2026-11-29 (T-206): integrada en `0d079d3` |
| T-153 | E2E integral de la compra de punta a punta (carrito → checkout → pago 4242 y rechazo 0002 → mis pedidos → cancelar) y seguridad de la tarjeta | ui | qa-reviewer | RF03, RF04, RF05, RF10, RF11, RF12 | docs/modules/ui/STATUS.md §11.7 | DONE | ID propuesto (D-CP5) · 2026-11-29 (T-206): integrada en `ce65b31` |
| T-154 | Contadores de carrito y deseos en la cabecera | ui | frontend-dev + qa-reviewer | D-041 P-1 | docs/modules/ui/STATUS.md §11.7 | DONE | opcional; solo si D-CP3 = B · 2026-11-29 (T-206): integrada en `28f35df`; hecha por D-051 |
| T-155 | Corazón de deseos en las tarjetas del catálogo | ui, catalog | frontend-dev + qa-reviewer | RF10.01 | docs/modules/ui/STATUS.md §11.7 | DONE | opcional; solo si D-CP3 = B · 2026-11-29 (T-206): integrada en `6aee8a6`; hecha por D-051 |
| T-157 | Corrección de las pruebas E2E desactualizadas que destapó la suite completa (N-17) | ui | qa-reviewer | T-153 | docs/modules/ui/STATUS.md | DONE | `fe28f7c`; cierre `6a3796d` (fila añadida en T-206) |
| T-158 | identity: migración `0013` (borrar perfiles sin usuario en Auth y FK `app.profiles.user_id → auth.users(id) ON DELETE CASCADE`) y 401 si el usuario ya no existe | identity, backend | backend-dev + qa-reviewer | D-052.1 | docs/modules/identity/STATUS.md | DONE | `9aeffcb`; cierre `b99b425` (fila añadida en T-206) |
| T-159 | Comprador de revisión `comprador.demo@example.com` y tabla de credenciales locales al final de `review-up.sh` | infra | — | D-054 | docs/setup.md | DONE | `1f1dbd8` (fila añadida en T-206) |
| T-160 | SPEC de reports y descomposición en paquetes | reports | module-coordinator (revisa claude-leader) | RF07.01–04, D-052 | docs/modules/reports/SPEC.md, STATUS.md | DONE | contrato §7 y D-R1…D-R8 pendientes de aprobación · 2026-11-29 (T-206): integrada en `0c36a23`; SPEC y D-R1…D-R8 aprobadas en D-053 |
| T-161 | Reports: dominio y casos de uso (periodos, bloques, serie densa, top, estados) | backend | backend-dev + qa-reviewer | RF07.01–04, D-015, D-016 | docs/modules/reports/STATUS.md | DONE | SPEC aprobada, E-1 (excepción 8 de modules.md) y D-R1…D-R3 · 2026-11-29 (T-206): integrada en `205cbcf` |
| T-162 | Reports: migración de índices y `SqlReportsReadModel` | backend | backend-dev + qa-reviewer | RF07.01–04 | docs/modules/reports/STATUS.md | DONE | READY al integrar T-161; migración con database-migration-review · 2026-11-29 (T-206): integrada en `893b022` |
| T-163 | Reports: endpoints `GET /api/v1/reports/*` | backend | backend-dev + qa-reviewer | RF07.01–04 | docs/modules/reports/STATUS.md | DONE | READY al integrar T-161; en paralelo con T-162 · 2026-11-29 (T-206): integrada en `175b842` |
| T-164 | Reports: verificación transversal del backend (BD real, Lima, seguridad, rendimiento) | backend | qa-reviewer | RF07, RNF03, RNF10 | docs/modules/reports/STATUS.md | DONE | tras T-162 y T-163 · 2026-11-29 (T-206): integrada en `6b7bba1`; fix T-170 `46660e8` |
| T-165 | Diseño en Figma de `/admin/reportes` y del KPI de ventas (D-046) | ui, diseño | frontend-lead | RF07, D-R4, D-R8 | docs/modules/reports/STATUS.md, docs/design_ui/VIEWS.md §12.8 | DONE | frames `bo/06…` en Figma y librería elegida (Chart.js 4.6.1); falta la aprobación escrita del usuario (D-R8) · 2026-11-29 (T-206): integrada en `2757735`; aprobada por el usuario en D-053 (`713e24d`) |
| T-166 | Reports: cliente de API y utilidades del backoffice (`admin-reports.ts`) | ui | frontend-dev + qa-reviewer | RF07.01–03 | docs/modules/reports/STATUS.md | DONE | READY al aprobar el contrato §7 · 2026-11-29 (T-206): integrada en `049a6a0` |
| T-167 | Reports: pantalla `/admin/reportes` y menú sin «Pronto» | ui | frontend-dev + qa-reviewer | RF07.01–04, D-049 | docs/modules/reports/STATUS.md | DONE | tras T-165 aprobada, T-166 · 2026-11-29 (T-206): integrada en `fc08000` |
| T-168 | Reports: KPI «Ventas del período» del panel (cierra H-B1) | ui | frontend-dev + qa-reviewer | RF07.01, D-R5 | docs/modules/reports/STATUS.md | DONE | tras T-166 y T-163; T-141 sigue en BACKLOG · 2026-11-29 (T-206): integrada en `0f84459` |
| T-169 | Reports: E2E de pantalla, KPI, menú, 401, 403 y axe | ui | qa-reviewer | RF07, RNF07 | docs/modules/reports/STATUS.md | DONE | tras T-163, T-167 y T-168 · 2026-11-29 (T-206): integrada en `f6a87f5`; módulo reports completo |
| T-170 | Reports: transacción de solo lectura y columnas de importe `BigInteger` (mejoras menores de T-164) | reports, backend | — | RF07 | docs/modules/reports/STATUS.md | DONE | `46660e8`; cierre `b71c1dd` (fila añadida en T-206) |
| T-171 | Backoffice: requisitos de publicación al editar y mensaje común de cambio de estado (cierra N-11) | ui | — | — | docs/modules/ui/STATUS.md | DONE | `9c700e8`; cierre `1c621b5` (fila añadida en T-206) |
| T-172 | Una sola lectura de carrito y deseos por página y `loginUrl` compartido (cierra N-15 y N-16) | ui | — | — | docs/modules/ui/STATUS.md | DONE | `a55f67d`; cierre `1619700` (fila añadida en T-206) |

**Rangos reservados para la Fase 2** (PROTOCOL §6): audit T-020–T-024 · catalog T-025–T-039 · inventory T-040–T-049 · promotions T-050–T-054 · cart T-055–T-064 · wishlist T-065–T-069 · orders T-070–T-089 · payments T-090–T-099 · hito M1 de lanzamiento T-100–T-104 · ui (pista de frontend) T-116–T-139 · backoffice T-140–T-150 · compra del cliente T-151–T-155 (propuesto, D-CP5; usa además T-061, T-062 de cart y T-086, T-087 de orders).

Estados válidos: `BACKLOG` · `SPECIFICATION` · `READY` · `IN_PROGRESS` · `BLOCKED` · `IN_REVIEW` · `INTEGRATION` · `DONE` · `CANCELLED`.

## Paquetes de tareas transversales

### T-103 — Copias de seguridad y restauración probada
- **Objetivo:** una copia diaria del stack desplegado (BD y archivos de Storage) que se puede restaurar en un stack nuevo, siguiendo los pasos de la ficha (RNF12, `docs/deploy.md` C-10).
- **Responsable:** backend-dev (verifica qa-reviewer, acepta claude-leader) · Decisiones: D-011, D-028, D-029 · **Entrega:** preparada sin commit, con el mensaje propuesto (PROTOCOL §11.2).
- **Leer:**
  - `docs/deploy.md` §C;
  - `deploy/compose.yml` (servicios `db` y `storage` y los volúmenes `db-data` y `storage-data`);
  - `deploy/scripts/migrate.sh` (estilo y forma de no imprimir secretos);
  - la guía oficial de Supabase autohospedado sobre copias y restauración, en la misma versión fijada `self-hosted/v0.8.3`.
- **Puede modificar:**
  - `deploy/scripts/backup.sh` y `deploy/scripts/restore.sh` (nuevos, con LF);
  - `.gitignore`, solo para ignorar la carpeta de copias;
  - tu traspaso debajo de este paquete y la fila de T-103.
  - `docs/deploy.md` lo actualiza el Leader.
- **Resultado esperado:**
  1. **`backup.sh`:**
     - Hace un `pg_dump` de la BD `postgres` en formato custom, con lo necesario para restaurar usuarios (`auth`), metadatos de Storage (`storage`) y la app (`app`). Investiga qué recomienda Supabase para el autohospedado: roles del clúster, esquemas gestionados y orden.
     - Archiva los objetos del volumen de Storage.
     - Escribe en `${BACKUP_DIR:-deploy/backups}` con marca de fecha UTC, suma SHA-256 y retención configurable (`BACKUP_KEEP_DAYS`, 14 por defecto).
     - No imprime secretos y sale con un código distinto de 0 si algo falla.
  2. **`restore.sh`:**
     - Restaura en un stack **nuevo o vacío**, comprobando antes la suma.
     - Es destructivo, así que exige un indicador explícito (por ejemplo `--confirmo-restaurar`) y se niega si la BD de destino ya tiene datos de la app, salvo que se fuerce a propósito.
     - Al terminar, deja `valmont_app` y el bucket como `migrate.sh`.
  3. **Programación:** instrucciones para `cron` en Linux y el Programador de tareas en Windows (Git Bash o WSL) en tu traspaso, para que el Leader las pase a la ficha.
- **Criterios:**
  - Revisión estática (`sh -n`, LF, sin secretos, carpeta de copias ignorada).
  - La prueba real la hace el Leader con su ficha Docker y la verifica QA: copia → stack de prueba nuevo con otro nombre de proyecto → restauración. Se comprueba que el usuario de prueba de T-104 inicia sesión, que el producto `QA-T104-001` se lista con su imagen y que `audit_log` conserva sus filas.
- **D-028:** backend-dev solo hace análisis estático y `sh -n`; no ejecuta Docker ni pruebas.
- **Estado inicial:** READY · IDs reservados: ninguno.

#### Traspaso T-103 — 2026-10-27 — backend-dev
1. **Estado final:** IN_REVIEW. Scripts escritos y revisados de forma estática; ninguno se ha ejecutado.
2. **Cambios:**
   - `deploy/scripts/backup.sh` (formato de la ronda 2, D-030): crea en `${BACKUP_DIR:-deploy/backups}` el archivo cifrado `valmont-<AAAAMMDDTHHMMSSZ>.tar.gpg` y `valmont-<marca>.tar.gpg.sha256`. Dentro del tar cifrado van:
     - `db-app.dump`: `pg_dump -Fc -n app -e unaccent` (esquema `app` completo y la extensión que crea la migración 0004);
     - `db-supabase-data.dump`: `pg_dump -Fc --data-only -t 'auth.*' -t storage.buckets -t storage.objects -T auth.schema_migrations` (lista blanca desde la ronda 3);
     - `storage-objects.tar.gz`: el volumen `storage-data` con GNU tar y atributos extendidos;
     - `MANIFEST` (fecha, commit, versión de Postgres, revisión de Alembic) y `SHA256SUMS`.
   - Lo cifrado se escribe en archivos ocultos `.valmont-*.partial` y se renombra al terminar. Valida con `pg_restore -l` y `gzip -t`. Retención con `find -mindepth 1 -mtime +BACKUP_KEEP_DAYS` (14 por defecto) sobre los `.tar.gpg`, sus `.sha256` y los `.partial`, solo tras una copia correcta. Admite `-p proyecto`. `set -eu`, sin pipelines que enmascaren fallos y sin leer ni imprimir secretos (usa el `PGPASSWORD` que ya tiene el contenedor `db`).
   - `deploy/scripts/restore.sh <valmont-MARCA.tar.gpg>`: exige `--confirmo-restaurar`, comprueba el `.sha256` del archivo cifrado, descifra a un temporal 700, comprueba el `SHA256SUMS` interno y se niega si el destino tiene el esquema `app`, usuarios, buckets u objetos, salvo `--sobrescribir`. Después crea `valmont_app` (NOLOGIN, como la migración 0006), restaura `app`, carga los datos de `auth` y `storage` con `SET session_replication_role = replica` en una sola transacción, vuelca los archivos al volumen y ejecuta `migrate.sh` (migraciones pendientes, `LOGIN` y contraseña de `valmont_app`, bucket `products`). Admite `-p proyecto`, que `migrate.sh` hereda por `COMPOSE_PROJECT_NAME`.
   - `.gitignore`: `deploy/backups/`.
   - **Qué incluye la copia y por qué** (fuentes en el punto 4 del apéndice de abajo):
     - `app` completo, porque lo crean las migraciones de Valmont y sus permisos a `valmont_app` forman parte del esquema.
     - `auth` y `storage` solo datos: sus tablas las crean Auth y Storage al arrancar, con sus propietarios. Es lo que hace `supabase db dump`, y la guía de restauración carga los datos con `session_replication_role = replica`.
     - Sin roles: los reservados los crea la imagen y `valmont_app` sale de la migración 0006 más `migrate.sh`. La guía de Supabase advierte de que un `pg_dump` en bruto arrastra internos y da errores de permisos al restaurar.
     - Archivos de Storage aparte: el volcado SQL no los lleva (lo dice la misma guía) y Storage guarda `content-type` y `cache-control` en atributos extendidos `user.supabase.*` (storage-api v1.81.0, `src/storage/backend/file.ts`). Sin ellos sirve todo como `application/octet-stream`. Solo GNU tar los conserva, así que se usa un contenedor Debian de apoyo (`node:26.12.1-trixie-slim`, el tag de `frontend/Dockerfile` y `generate-env.sh`, ya presente tras construir el stack) con `--network none`.
     - Fuera, a propósito: `deploy/.env` (secretos; guardarlo aparte), `caddy-data` (el certificado se vuelve a emitir) y `db-config` (clave raíz de pgsodium; Valmont no usa Vault ni pgsodium, comprobado en las migraciones).
3. **Archivos modificados:** `deploy/scripts/backup.sh` (nuevo), `deploy/scripts/restore.sh` (nuevo; los dos se invocan con `sh`, y en el índice llevan modo 644 como los demás de `deploy/scripts`), `.gitignore`, `docs/agents/tasks.md` (este traspaso y la fila de T-103).
4. **Decisiones tomadas:** ninguna nueva en `docs/decisions.md`. Elecciones de diseño de arriba que el Leader puede elevar a D-nnn: dos volcados en lugar de uno, sin roles, GNU tar en un contenedor de apoyo.
5. **Pruebas ejecutadas → resultado observado (solo análisis estático):**
   - `sh -n deploy/scripts/backup.sh` → sin salida (sintaxis válida)
   - `sh -n deploy/scripts/restore.sh` → sin salida (sintaxis válida)
   - búsqueda de `\r` en los dos scripts → 0 coincidencias (LF)
   - búsqueda de secretos literales entre comillas en los dos scripts → vacía; los scripts no leen valores de `deploy/.env`, solo comprueban que exista
   - `command -v shellcheck` → no instalado
6. **Pruebas no ejecutadas y motivo:** `NO EJECUTADO: scripts, Docker y pruebas (D-028, D-011)`. Ni un solo comando de `docker` ni de los scripts; el stack sigue detenido.
7. **Dependencias pendientes:** la prueba real con su ficha D-011 y su verificación por qa-reviewer. Imagen `node:26.12.1-trixie-slim` presente en el equipo (la usa el build del frontend); si no, `docker run` la descarga.
8. **Riesgos conocidos** (supuestos no comprobados por no poder ejecutar nada):
   - **`postgres` y `session_replication_role`.** La guía oficial lo usa con `postgres`, y `migrate.sh` ya demuestra que `postgres` escribe en `storage.buckets`. Si el `SET` falla con "permission denied", la alternativa es `-U supabase_admin` (superusuario de la imagen, contraseña `POSTGRES_PASSWORD`) en ese único `psql`.
   - **`pg_dump -n app -e unaccent`.** Se apoya en que `-e` y `-n` se suman (la documentación de PostgreSQL no lo dice expresamente). Comprueba con `pg_restore -l db-app.dump`: debe aparecer `EXTENSION - unaccent`. Si falta, `restore.sh` fallaría al crear `app.f_unaccent`.
   - **Acoplamiento a `unaccent`.** Es la única extensión que crean las migraciones (0004). Si una migración futura crea otra, hay que añadir su `-e` en `backup.sh` (hay un comentario `shortcut:` en el código). Detección: la restauración falla en alto.
   - **Destino "vacío".** Se supone que Auth y Storage no insertan filas propias en `auth.*` ni `storage.*` al arrancar (aparte de sus tablas de migraciones, que se excluyen). Si lo hicieran, la carga fallaría por clave duplicada y se revertiría entera.
   - **tar con xattrs.** Ni la imagen de `db` ni la de `storage` garantizan GNU tar (no lo comprobé en ninguna), de ahí el contenedor Debian. Si el sistema de archivos del volumen no admite atributos `user.*`, `tar` falla y el script sale con error. Prueba clave: `Content-Type: image/…` de una imagen restaurada.
   - **`--sobrescribir`** borra `app` con `DROP SCHEMA … CASCADE` (incluida `audit_log`) y hace `TRUNCATE` de `auth` y `storage` (desde la ronda 3, solo de las tablas donde `postgres` tiene ese privilegio, sin `RESTART IDENTITY`). Los archivos que ya hubiera en el volumen no se borran.
   - **Consistencia.** Los dos volcados no comparten instantánea. `app.profiles` no tiene clave foránea a `auth.users` (migración 0002), así que un registro entre ambos volcados solo deja un perfil por crear (se crea en el primer `GET /identity/me`).
   - **`tar` de Storage:** si un archivo cambia mientras se lee (código 1 de GNU tar), reintenta una vez y, si vuelve a fallar, aborta; se prefiere repetir la copia antes que aceptar un archivo a medias.
9. **Preguntas que requieren decisión:** ninguna abierta. El destino en otro disco, la copia semanal fuera del equipo y el cifrado quedaron decididos en D-030; los scripts solo escriben en una ruta local, y la copia semanal fuera del equipo la hace el operador con el `.tar.gpg`.
10. **Documentación actualizada:** solo este archivo. `docs/deploy.md` C-10 lo actualiza el Leader con las instrucciones de programación de abajo.
11. **Siguiente acción recomendada:** el Leader prepara la ficha Docker de la prueba y la ejecuta. Propuesta:
    0. Antes de nada, un llavero temporal para la prueba (la clave privada no debe quedar en el equipo): `export GNUPGHOME=$(mktemp -d)`, `gpg --batch --pinentry-mode loopback --passphrase '' --quick-gen-key valmont-prueba default default never` e `export BACKUP_GPG_RECIPIENT=valmont-prueba`. Los dos scripts respetan `GNUPGHOME`.
    1. Con el stack original arrancado: `sh deploy/scripts/backup.sh`. Comprobar `valmont-<marca>.tar.gpg` y su `.sha256` (`sha256sum -c`, sin la clave); que no hay texto en claro en `BACKUP_DIR`; y, tras descifrar a mano, `EXTENSION - unaccent` en `pg_restore -l db-app.dump`.
    2. Stack nuevo en paralelo, sin tocar el original, con las mismas variables exportadas para **todos** los comandos siguientes (también `restore.sh`): `HTTP_PORT`, `HTTPS_PORT`, `MAILPIT_PORT` distintos y `PUBLIC_URL=https://localhost:<HTTPS_PORT nuevo>` (el emisor de los tokens usa `PUBLIC_URL`). Luego `docker compose -p valmont-restore -f deploy/compose.yml --profile local up -d --build --wait`. **No** ejecutar `migrate.sh`.
    3. `sh deploy/scripts/restore.sh -p valmont-restore --confirmo-restaurar deploy/backups/valmont-<marca>.tar.gpg`.
    4. Criterios de la tarea: el usuario `qa-t104@example.test` inicia sesión; `QA-T104-001` aparece en el catálogo con su imagen y `Content-Type` correcto; `app.audit_log` conserva sus 3 filas; `valmont_app` con `LOGIN`. Negativos: sin `--confirmo-restaurar` no hace nada; repetir el comando sobre el destino ya restaurado se niega; un byte alterado del `.tar.gpg` lo detiene en la suma, antes de tocar el destino; con otro `GNUPGHOME` sin la clave privada falla al descifrar y no deja nada escrito; sin `BACKUP_GPG_RECIPIENT` o con una clave inexistente, `backup.sh` falla sin llamar a Docker.
    5. Retirar el stack de prueba: `docker compose -p valmont-restore … down -v` (puerta D-011).
12. **Commits:** ninguno — preparado. Rutas preparadas: `deploy/scripts/backup.sh`, `deploy/scripts/restore.sh`, `.gitignore`, `docs/agents/tasks.md`. Mensaje propuesto: `feat(deploy): copias de seguridad y restauración del stack (T-103)`.

#### Traspaso T-103, ronda 2 — 2026-10-27 — backend-dev
Parte de lo preparado en la ronda 1 y de la revisión estática de qa-reviewer (APROBADO con 2 IMPORTANTES). Prevalece sobre los puntos 2, 9 y 11 de arriba en lo que cambia el formato; el resto sigue valiendo.
1. **Estado final:** IN_REVIEW. Nada se ha ejecutado.
2. **D-030 (cifrado GPG obligatorio):**
   - `backup.sh`:
     - Exige `BACKUP_GPG_RECIPIENT`. Comprueba `gpg` y hace un cifrado de prueba con `--trust-model always` (clave pública presente y utilizable) **antes de tocar Docker**. `--trust-model always` se justifica en la cabecera: el operador importa la clave a propósito y compara su huella.
     - Produce un único `valmont-<marca>.tar.gpg` y `valmont-<marca>.tar.gpg.sha256` (suma del cifrado). El texto en claro vive solo en `mktemp -d` (700, en `TMPDIR`), borrado por `trap` en EXIT y en HUP/INT/TERM. En `BACKUP_DIR` solo hay texto cifrado.
     - Retención sobre `valmont-*.tar.gpg`, sus `.sha256` y los `.partial`, con `-mindepth 1` (MENOR-1).
   - `restore.sh`: recibe el `.tar.gpg`; comprueba el `.sha256` primero, descifra con `gpg --decrypt` a un temporal 700 (sin `--batch`, para que gpg pueda pedir la frase de paso), extrae solo los cinco nombres esperados, comprueba el `SHA256SUMS` interno y sigue como antes.
3. **IMPORTANTE-1 (pre-vuelo completo):** en `restore.sh`, todo lo que puede fallar va antes de la primera escritura (el `DROP`/`TRUNCATE` de `--sobrescribir` o, si no, el `CREATE ROLE`):
   - contenedor `db` y volumen de Storage del destino;
   - imagen de apoyo (`docker image inspect … || docker pull -q`);
   - sonda `SET session_replication_role = replica` sin efectos;
   - `show server_version` del destino frente a `postgres=` del MANIFEST;
   - destino vacío;
   - añadido por mí: que `deploy/.env` tenga `POSTGRES_PASSWORD` y `VALMONT_APP_DB_PASSWORD`, porque `migrate.sh` las necesita al final.
4. **IMPORTANTE-2(a):** el `TRUNCATE` de `--sobrescribir` ya no lleva `CASCADE` (queda `RESTART IDENTITY`). El `DROP SCHEMA app CASCADE` se mantiene: es lo que borra `app`.
5. **MENOR aplicados:**
   - **2:** comentario de `backup.sh` corregido (la subida nueva deja archivos huérfanos; un borrado o reemplazo concurrente puede dejar una fila sin archivo).
   - **3:** guarda la salida de `pg_restore -l db-app.dump` y exige `EXTENSION - unaccent` con un `case`, sin tuberías.
   - **4:** un único reintento del tar de Storage si sale con código 1.
   - **7:** `touched=1` antes de la primera escritura; el `trap` de EXIT avisa por stderr "RESTAURACIÓN INCOMPLETA: recrea el stack vacío o repite con --sobrescribir" si la salida es distinta de 0.
   - **8:** los dos scripts comparan la etiqueta `com.docker.compose.project` del contenedor `db` con el proyecto pedido (`-p` o `COMPOSE_PROJECT_NAME`, en minúsculas como lo guarda Compose), abortan si difiere y siempre imprimen el proyecto.
   - **9 (comentario de `restore.sh`):** la copia lleva refresh tokens vigentes y secretos MFA que siguen sirviendo tras restaurar.
   - **5 (`flock`):** no se hace, como indicaste.
6. **Evidencia (solo estático):**
   - `sh -n deploy/scripts/backup.sh` → sin salida
   - `sh -n deploy/scripts/restore.sh` → sin salida
   - búsqueda de `\r` en los dos scripts → 0 coincidencias
   - búsqueda de secretos literales entre comillas en los dos scripts → vacía
   - `CASCADE` en los scripts → solo `DROP SCHEMA app CASCADE` y el comentario que explica su ausencia en el `TRUNCATE`
   - `NO EJECUTADO: scripts, Docker, gpg contra un llavero real y pruebas (D-028, D-011)`
7. **Riesgos nuevos o que cambian:**
   - La prueba real debe usar un llavero temporal (`GNUPGHOME`): propuesta en el punto 11 de arriba, con casos negativos de cifrado.
   - El cifrado de prueba de `backup.sh` falla si la clave no tiene subclave de cifrado utilizable; el mensaje lo dice.
   - `gpg --decrypt` sin `--batch` necesita `gpg-agent` y `pinentry` en una restauración manual con frase de paso. Está pensado para una persona; en el llavero temporal sin frase no pregunta.
   - `kill -9` no ejecuta ningún `trap` y dejaría el temporal en claro en `TMPDIR`. Se documenta en la cabecera de `backup.sh`. La copia en `TMPDIR` necesita sitio para toda la copia sin cifrar.
   - `umask 077` y los permisos 700 no existen en NTFS: en Windows la protección del temporal y de `BACKUP_DIR` depende de las ACL de la carpeta (lo documenta el Leader, MENOR-9).
   - La comprobación del proyecto (MENOR-8) solo puede comparar cuando hay `-p` o `COMPOSE_PROJECT_NAME`; sin ellos imprime el proyecto y no compara.
   - La comparación de versión de Postgres es de igualdad exacta de `show server_version`: un destino con una imagen más nueva se rechaza a propósito.
   - El `docker pull` del pre-vuelo necesita red si la imagen de apoyo no está.
   - El cifrado no firma: quien escriba en el destino de copias y tenga la clave pública podría fabricar una copia. Las sumas detectan corrupción, no autoría. Si importa, añadir `--sign` en una tarea futura.
8. **Commits:** ninguno — preparado. Mismas rutas y mismo mensaje propuesto: `feat(deploy): copias de seguridad y restauración del stack (T-103)`.

#### Traspaso T-103, ronda 3 — 2026-10-27 — backend-dev
Parte de `f8f80a1` (árbol limpio). Aplica tal cual los 3 BLOQUEANTES, el IMPORTANTE y los MENOR que qa-reviewer encontró al ejecutar con Docker. Prevalece sobre las rondas 1 y 2 en lo que las contradice.
1. **Estado final:** IN_REVIEW. Nada se ha ejecutado: ni Docker, ni los scripts, ni `gpg`.
2. **BLOQUEANTE-1** (`restore.sh`): el `pg_restore` de `app` falla por las ACL de `unaccent` (`grant options cannot be granted back to your own grantor`). Ahora vuelca la lista con `pg_restore -l > app.all`, quita las líneas ` ACL extensions ` con `grep -v > app.list` y restaura con `-L app.list`. Tres comandos, sin tuberías. La ACL de `app.f_unaccent` se conserva.
3. **BLOQUEANTE-2** (`backup.sh`): lista blanca `pg_dump -Fc --data-only -t 'auth.*' -t storage.buckets -t storage.objects -T auth.schema_migrations`, con el comentario de por qué (Valmont solo usa `buckets` y `objects`; si eso cambia, ampliar la lista). La comprobación del contenido exige `TABLE DATA auth users`, `storage buckets` y `storage objects`, con un `case`.
4. **BLOQUEANTE-3** (`restore.sh`, `--sobrescribir`):
   - Sin `RESTART IDENTITY`: las secuencias las fija el `setval` de la copia.
   - El `WHERE` del `TRUNCATE` añade `has_table_privilege(format('%I.%I', schemaname, tablename), 'TRUNCATE')`.
   - Siguen en la lista `s3_multipart_*` e `iceberg_*`, por su FK a `buckets`.
5. **IMPORTANTE-1** (`backup.sh`): `git rev-parse --short HEAD` sin `-C` (con `MSYS_NO_PATHCONV=1` fallaba y el `MANIFEST` decía siempre `commit=desconocido`).
6. **MENOR de la ronda 3:**
   - **1:** si falla el propio borrado de `--sobrescribir`, el aviso dice que se revirtió y que el destino no cambió, sin recomendar `--sobrescribir`. Variable `phase=borrado`.
   - **2:** la carga de datos usa `psql -q -o /dev/null`; los errores siguen por stderr.
   - **3:** `backup.sh` guarda en el `MANIFEST` una línea `imagen=` por cada imagen de `docker compose config --images` (solo nombres) y aborta si la lista sale vacía. `restore.sh` compara con las del destino y, si difieren, imprime un aviso con las dos listas y sigue.
7. **MENOR de la ronda 2:**
   - **A:** `backup.sh` escribe primero la suma, con el nombre final dentro, y renombra el `.tar.gpg` el último. Todo `valmont-*.tar.gpg` visible ya tiene su `.sha256`.
   - **B:** tras el `tar -xf`, `restore.sh` exige que los cinco miembros sean archivos regulares y no enlaces simbólicos.
   - **D:** `restore.sh` solo continúa si `used` es `f`; cualquier otro valor cuenta como destino con datos. Se aplica en el rechazo y en la rama del borrado.
   - **E:** `backup.sh` aborta si el temporal cae dentro de `BACKUP_DIR`. Añadí lo mismo en `restore.sh` respecto a la carpeta de la copia, por el mismo motivo.
8. **Evidencia (solo estático):**
   - `sh -n deploy/scripts/backup.sh` → sin salida
   - `sh -n deploy/scripts/restore.sh` → sin salida
   - búsqueda de `\r` en los dos scripts → 0 coincidencias
   - búsqueda de secretos literales entre comillas → vacía
   - `RESTART IDENTITY`, `git -C`, `-n storage` y `= t` → solo en comentarios y en la comprobación `ready` (correcta)
   - `NO EJECUTADO: scripts, Docker, gpg y pruebas (D-028, D-011)`
9. **Riesgos:**
   - La lista blanca deja fuera de la copia cualquier tabla de `storage` que no sea `buckets` u `objects`. Hoy es correcto para `STORAGE_BACKEND=file` sin S3.
   - `has_table_privilege` evita el `permission denied`, pero deja sin vaciar las tablas de vectores. Si algún día tuvieran datos, `--sobrescribir` no los borraría.
   - La comparación de imágenes es textual y usa `docker compose config --images` sin `--profile`: no incluye Mailpit en ninguno de los dos lados.
   - El filtro ` ACL extensions ` depende del formato de `pg_restore -l`. QA lo comprobó con la versión de la imagen de `db`.
10. **Commits:** ninguno — preparado. Mismas rutas y mismo mensaje propuesto que en la ronda 1, o uno de seguimiento si el Leader prefiere un commit aparte: `fix(deploy): corrige la restauración tras la prueba real (T-103)`.

**Apéndice del traspaso de T-103**

1. **Programación en Linux (`cron`).** Como usuario del grupo `docker`, con `crontab -e` (crea antes la carpeta de destino, en un disco distinto del de Docker):
   ```
   # copia diaria a las 03:00; si falla, el aviso sale por stderr y cron lo envía por correo (MAILTO)
   0 3 * * * cd /opt/valmont && BACKUP_GPG_RECIPIENT=copias@ejemplo.pe BACKUP_DIR=/mnt/copias/valmont BACKUP_KEEP_DAYS=14 sh deploy/scripts/backup.sh >> /mnt/copias/valmont/backup.log 2>&1 || echo "La copia de Valmont falló: revisa backup.log" >&2
   ```
   `BACKUP_GPG_RECIPIENT` es obligatorio (D-030) y su clave **pública** debe estar en el llavero del usuario de `cron` (`gpg --import clave-publica.asc`; compara la huella con `gpg --fingerprint`). La privada no debe estar en el servidor. En `crontab` el carácter `%` hay que escribirlo como `\%`; aquí no se usa.
2. **Programación en Windows 11 (Programador de tareas, con Git Bash).** Crea antes la carpeta de destino (por ejemplo `D:\copias-valmont`). Desde un `cmd` o PowerShell, sustituyendo las rutas:
   ```
   schtasks /Create /TN "Valmont copia diaria" /SC DAILY /ST 03:00 /TR "\"C:\Program Files\Git\bin\bash.exe\" -lc \"cd /c/valmont && BACKUP_GPG_RECIPIENT=copias@ejemplo.pe BACKUP_DIR=/d/copias-valmont sh deploy/scripts/backup.sh >> /d/copias-valmont/backup.log 2>&1\""
   ```
   - Importa antes la clave pública con el mismo usuario de Windows, en Git Bash: `gpg --import clave-publica.asc`.
   - Docker Desktop necesita una sesión de usuario iniciada (`docs/deploy.md` §D), así que la tarea debe ser "Ejecutar solo cuando el usuario haya iniciado sesión" (lo habitual con `schtasks` sin `/RU`). Comprueba el último resultado en el Programador (0 = correcto).
   - Con WSL: el programa es `wsl.exe` y los argumentos `-d Ubuntu -- sh -lc "cd /mnt/c/valmont && BACKUP_GPG_RECIPIENT=copias@ejemplo.pe BACKUP_DIR=/mnt/d/copias-valmont sh deploy/scripts/backup.sh >> /mnt/d/copias-valmont/backup.log 2>&1"`, con la integración de WSL de Docker Desktop activada.
3. **Restaurar (resumen para `docs/deploy.md` C-10).** Stack nuevo sin `migrate.sh` → `sh deploy/scripts/restore.sh [-p proyecto] --confirmo-restaurar <valmont-MARCA.tar.gpg>`, con la clave privada en el llavero (puede pedir su frase de paso) y el `.sha256` junto a la copia. Es destructivo y se niega sobre un destino con datos. Guarda aparte `deploy/.env`: no va en la copia. La suma del `.tar.gpg` se comprueba con `sha256sum -c valmont-MARCA.tar.gpg.sha256` desde su carpeta, sin la clave; es lo que conviene hacer también con la copia semanal que sale del equipo. Una restauración probada antes de abrir al público es lo que cierra RNF12.
4. **Fuentes consultadas.**
   - Supabase, "Restore a Platform Project to Self-Hosted" (`supabase.com/docs/guides/self-hosting/restore-from-platform`) y "Restore to a new project" (`…/platform/migrating-within-supabase/backup-restore`): órdenes `supabase db dump` (roles, esquema y datos con `--use-copy --data-only`), restauración con `psql --single-transaction --variable ON_ERROR_STOP=1` y `SET session_replication_role = replica` antes de los datos, el volcado no incluye objetos de Storage ni contraseñas de roles propios, y un `pg_dump` en bruto arrastra internos de Supabase.
   - No existe una guía oficial de copias para el autohospedado en `self-hosted/v0.8.3`: la página `self-hosting/docker` solo cita los directorios de datos al desinstalar, y `docker/README.md` del tag no dice cómo copiarlos. Lo de arriba es una adaptación para un stack nuevo de la misma versión.
   - PostgreSQL 17, `pg_dump`: `-e`, `-n`, `-T`, `--data-only` (incluye valores de secuencias) y `-Fc`.
   - `supabase/storage` v1.81.0, `src/storage/backend/file.ts`: atributos `user.supabase.content-type` y `user.supabase.cache-control`, y valores por defecto `application/octet-stream` y `no-cache` cuando faltan.

### T-100 — Imagen del backend y stack de despliegue `deploy/`
- **Objetivo:** con `docker compose -f deploy/compose.yml up -d` arranca Valmont completo en Windows 11 o Linux: Caddy, frontend, backend y un Supabase autohospedado mínimo. Solo Caddy publica puertos. El usuario confirmó la ficha de archivos de M1 el 2026-10-27; construir y arrancar es T-104, con otra ficha.
- **Responsable:** backend-dev (verifica qa-reviewer, acepta claude-leader) · Decisiones: D-009, D-011, D-018, D-019, D-028, D-029 · **Entrega:** preparada sin commit, con el mensaje propuesto (PROTOCOL §11.2).
- **Leer:**
  - `docs/decisions.md`: D-018 (ES256 por JWKS) y D-029.
  - `docs/deploy.md` §C.
  - `backend/src/valmont/shared/config.py` (variables) y `shared/auth.py` (`supabase_url` para JWKS frente a `supabase_jwt_issuer`).
  - `backend/src/valmont/main.py` (`app`) y `backend/migrations/env.py`.
  - `supabase/config.toml`: bucket `products` público, 5 MiB, jpeg/png/webp; `enable_confirmations`.
  - Los traspasos de T-101 y T-102, en este archivo.
  - Los archivos oficiales de Supabase autohospedado (`supabase/supabase`, carpeta `docker/`) en una versión fijada.
- **Puede modificar:**
  - `backend/Dockerfile` y `backend/.dockerignore` (nuevos);
  - `deploy/**` (nuevo);
  - `frontend/.dockerignore`, solo el MENOR-2 de T-102;
  - `backend/tests/test_app_role.py`, solo el MENOR-1 de T-101;
  - tu traspaso debajo de este paquete y la fila de T-100.
  - `docs/deploy.md` no: la completa el Leader en T-104.
- **Resultado esperado:**
  1. **`backend/Dockerfile` multietapa.**
     - `uv` copiado de `ghcr.io/astral-sh/uv` con etiqueta exacta (la local es 0.12.1) y `python:3.14.x-slim` también exacta.
     - `uv sync --frozen --no-dev` y usuario no root.
     - `HEALTHCHECK` con Python (`urllib`) a `/health`.
     - Arranque de producción, por ejemplo `fastapi run src/valmont/main.py --host 0.0.0.0 --port 8000 --proxy-headers`.
     - La imagen incluye `alembic` y `migrations/`, para poder migrar con `docker compose run --rm`. Las migraciones usan la URL del rol **propietario**, que se pasa solo en ese comando; el servicio usa la de `valmont_app`.
     - `backend/.dockerignore` con `**/.env*`, `.venv`, cachés y pruebas.
  2. **`deploy/supabase/`.** Los archivos oficiales en un tag o commit fijado (anota la URL y la versión), con **solo** los servicios necesarios:
     - `db`, `auth` y `kong`;
     - `storage`, y lo que `storage` requiera (`rest`, `imgproxy`), justificado;
     - fuera: studio, realtime, functions, analytics, vector y supavisor. Quita las dependencias que apunten a ellos.
  3. **Riesgo principal (D-018).** El Auth autohospedado debe firmar los access tokens con **ES256** y publicar `/auth/v1/.well-known/jwks.json`.
     - Investiga la configuración de GoTrue en la versión fijada (claves asimétricas o JWKS) y cómo se generan las claves.
     - Si no es posible, devuelve **BLOCKED** con lo que encontraste. No cambies `shared/auth.py` ni D-018.
  4. **`deploy/compose.yml`**, con proyecto `valmont`.
     - `caddy` en imagen exacta. Es el único con `ports`: `${BIND_ADDRESS:-127.0.0.1}:80` y `:443`.
     - `frontend`: build `../frontend`, `init: true` (MENOR-1 de T-102).
     - `backend`: build `../backend`, `init: true`, con estas variables:
       - `ENVIRONMENT=prod`;
       - `DATABASE_URL` con `valmont_app`;
       - `SUPABASE_URL` interno (`http://kong:8000`);
       - `SUPABASE_JWT_ISSUER=${PUBLIC_URL}/auth/v1`;
       - `STORAGE_PUBLIC_URL`;
       - `SUPABASE_SERVICE_ROLE_KEY`.
     - Los servicios de Supabase, con `include` o integrados.
     - Healthchecks con `depends_on: condition: service_healthy`.
     - Volúmenes con nombre para la BD, el almacenamiento y Caddy.
     - Para la prueba local se permite un `mailpit` bajo el perfil `local`, enlazado a `127.0.0.1`, para las confirmaciones de correo.
  5. **`deploy/Caddyfile`.**
     - `{$SITE_ADDRESS:localhost}`.
     - Rutas: `/api/*` → backend:8000; `/auth/v1/*` y `/storage/v1/*` → kong:8000; el resto → frontend:4321.
     - Límite de cuerpo adecuado a las imágenes de 5 MiB. Las subidas deben conservar `Content-Length` (ficha C, paso 13).
  6. **`deploy/.env.example`.** Solo marcadores, sin un solo valor real.
     - Contraseñas de Postgres y de `valmont_app`.
     - Claves de Auth y de API.
     - `SITE_ADDRESS=localhost`, `BIND_ADDRESS=127.0.0.1` y `PUBLIC_URL=https://localhost`.
     - SMTP.
  7. **`deploy/scripts/`, con LF.**
     - Generar `deploy/.env` con secretos aleatorios y claves sin imprimirlos.
     - Después de las migraciones:
       - `ALTER ROLE valmont_app LOGIN PASSWORD …`, con el rol que lo creó (comprueba que tiene `CREATEROLE`/`ADMIN`);
       - decide y documenta si se revoca `CONNECT` en las BD ajenas;
       - crea el bucket `products` igual que en `supabase/config.toml`.
  8. **MENOR pendientes.**
     - T-101: en `test_app_role.py`, `has_any_column_privilege` para SELECT, INSERT, UPDATE y REFERENCES.
     - T-102: `frontend/.dockerignore` con `**/.env*` y `**/node_modules`.
- **Criterios** (los ejecuta qa-reviewer, **sin arrancar contenedores**):
  - `docker compose -f deploy/compose.yml --env-file deploy/.env.example config --quiet` válido. Es lectura y análisis, no arranca nada.
  - Todas las imágenes con etiqueta exacta.
  - Solo Caddy publica puertos.
  - Ningún secreto versionado.
  - Los scripts con LF y `sh -n` correcto.
  - Las puertas del backend en verde, con la prueba de privilegios por columna detectando un `GRANT` por columna.
  - La comprobación ES256 resuelta con evidencia documental.
- **D-028:** backend-dev puede ejecutar el análisis estático y `docker compose … config`. No ejecuta pruebas ni `docker build`/`up`/`run`.
- **Estado inicial:** READY · IDs reservados: ninguno.

#### Traspaso T-100, ronda 2 — 2026-10-27 — backend-dev
Responde a la revisión de qa-reviewer: un BLOQUEANTE y dos MENOR. Lo demás se dio por verificado. Estado: IN_REVIEW.
- **BLOQUEANTE-1, `roles.sql` (decisión del Leader):**
  - `deploy/supabase/volumes/db/roles.sql` pasa a ser una copia recortada: se quita `ALTER USER supabase_functions_admin …`. La cabecera explica el recorte, igual que en `kong.yml`.
  - El código de `supabase/postgres` 17.6.1.136 lo confirma:
    - el rol solo se crea en `migrations/db/init-scripts/00000000000003-post-setup.sql` (`issue_pg_net_access`, al instalar `pg_net`);
    - `migrations/db/migrate.sh:44` corre los scripts de inicio con `ON_ERROR_STOP=1`.
  - `webhooks.sql` sigue sin montarse.
- **Repaso de los scripts de BD que montamos:**
  - En `roles.sql` todos los roles los crea la imagen:
    - `pgbouncer`, en `init-scripts/00-schema.sql`, que `Dockerfile-17:159` copia de `ansible/files/pgbouncer_config/pgbouncer_auth_schema.sql`;
    - `authenticator`, en `00000000000000-initial-schema.sql`;
    - `supabase_auth_admin`, en `…0001-auth-schema.sql`;
    - `supabase_storage_admin`, en `…0002-storage-schema.sql`.
  - `jwt.sql` solo usa la BD `postgres`, el parámetro `app.settings.jwt_exp` y la variable `JWT_EXP`, que está en el `environment` de `db`. No depende de los servicios quitados.
- **`deploy/compose.yml`:** la cabecera ya no da `roles.sql` por copia sin cambios. Copias exactas: `kong-entrypoint.sh` y `jwt.sql`. Recortados: `kong.yml` y `roles.sql`.
- **MENOR-2:** el `Caddyfile` añade las opciones globales `servers { protocols h1 h2 }`, sin HTTP/3. Así lo anunciado coincide con lo publicado (`443/tcp`) y lo comprobado sobre `Content-Length` para el paso 13 sigue valiendo.
- **MENOR-1 (alcance ampliado por el Leader):** el `.gitattributes` raíz añade `Dockerfile text eol=lf` y `.dockerignore text eol=lf`, con su comentario. Queda resuelto el riesgo de CRLF en los Dockerfiles de la ronda 1. `git check-attr` da `eol: lf` en los dos Dockerfiles y en los dos `.dockerignore`.
- **Riesgo nuevo, sin cambios (decisión del Leader):** `--forwarded-allow-ips *` hace que el backend acepte `X-Forwarded-*` de cualquier contenedor de la red interna, que es única. Hoy no se usa la IP del cliente. Si algún día se usa (límites de peticiones o auditoría por IP), hay que restringirla a Caddy o segmentar la red.
- **Evidencias (solo análisis estático):**
  - `docker compose -f deploy/compose.yml --env-file deploy/.env.example config --quiet` → exit 0.
  - `sh -n` sobre `migrate.sh`, `generate-env.sh` y `kong-entrypoint.sh` → exit 0 en los tres.
  - Búsqueda de `\r` en `deploy/` → ningún archivo.
- **NO EJECUTADO:**
  - Pruebas y Docker (D-028, D-011).
  - La sintaxis del `Caddyfile`: no hay `caddy` local y `caddy adapt` necesitaría Docker. qa-reviewer puede validarla en T-104 o en su revisión.
- **Commits:** ninguno, queda preparado. El mensaje propuesto no cambia.

#### Traspaso T-100 — 2026-10-27 — backend-dev
1. Estado final: IN_REVIEW (pendiente de qa-reviewer, D-028). No se construyó ni arrancó nada.
2. Cambios:
   - **`backend/Dockerfile`** multietapa, según la guía de uv en Docker:
     - `build` sobre `python:3.14.7-slim-trixie` con `uv` de `ghcr.io/astral-sh/uv:0.12.1`. Primero `uv sync --frozen --no-dev --no-install-project`, después `uv sync --frozen --no-dev --no-editable`.
     - `runtime`: la misma base, con `.venv`, `alembic.ini` y `migrations/`. Usuario `valmont` (uid 10001), `HEALTHCHECK` con `urllib` a `http://127.0.0.1:8000/health`.
     - Arranque: `fastapi run --entrypoint valmont.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips *`.
   - **`backend/.dockerignore`:** `**/.env*`, `.venv`, cachés, `tests` y los archivos de Docker.
   - **`deploy/compose.yml`** (proyecto `valmont`):
     - `caddy` (`caddy:2.11.7-alpine`) es el único servicio con `ports`, en `${BIND_ADDRESS:-127.0.0.1}:80` y `:443`.
     - `frontend` y `backend` con `build` e `init: true`. El backend recibe las variables del paquete.
     - Supabase: `db`, `auth`, `storage` y `kong`. Cada uno con healthcheck y `depends_on: service_healthy` (db → auth/storage → kong → backend → caddy).
     - Volúmenes con nombre: `db-data`, `db-config`, `storage-data`, `caddy-data` y `caddy-config`.
     - `mailpit` (`axllent/mailpit:v1.31.6`) solo con el perfil `local`, en `127.0.0.1:8025`.
   - **`deploy/supabase/`:** copias sin cambios de `volumes/api/kong-entrypoint.sh`, `volumes/db/roles.sql` y `volumes/db/jwt.sql`, con el mismo SHA-256 que en el tag. `volumes/api/kong.yml` está recortado: solo quedan las rutas oficiales de Auth y Storage, y su cabecera explica lo quitado.
   - **`deploy/Caddyfile`:** `{$SITE_ADDRESS:localhost}` con `request_body max_size 6MiB`. Enruta `/api/*` → `backend:8000`, `/auth/v1/*` y `/storage/v1/*` → `kong:8000`, y el resto → `frontend:4321`.
   - **`deploy/.env.example`:** solo marcadores. Los secretos van vacíos; los valores por defecto son `SITE_ADDRESS`, `BIND_ADDRESS` y `PUBLIC_URL`, y el SMTP apunta a Mailpit.
   - **`deploy/scripts/`:**
     - `generate-env.sh` + `generate-env.mjs` escriben `deploy/.env` sin imprimir nada, con permisos 600. Nunca sobrescriben: usan `flag: 'wx'`.
     - `migrate.sh`, en este orden:
       1. `alembic upgrade head` con la URL del propietario `postgres`, que viaja por el entorno (`-e DATABASE_URL`);
       2. comprueba `CREATEROLE` + `ADMIN`, `CONNECT` y el esquema de Storage;
       3. `ALTER ROLE valmont_app LOGIN PASSWORD`, con la contraseña entrando por stdin;
       4. `INSERT … ON CONFLICT` del bucket `products` (público, 5242880 bytes, jpeg/png/webp).
   - **`deploy/.gitattributes`:** `* text=auto eol=lf`. Con `core.autocrlf=true`, `kong-entrypoint.sh`, el SQL y el YAML llegarían con CRLF a los contenedores.
   - **MENOR-1 de T-101:** `TABLE_PRIVILEGES` usa `has_any_column_privilege` para SELECT, INSERT, UPDATE y REFERENCES, y `has_table_privilege` para el resto.
   - **MENOR-2 de T-102:** `frontend/.dockerignore` con `**/node_modules` y `**/.env*`.
3. Archivos modificados:
   - nuevos: `backend/Dockerfile`, `backend/.dockerignore`, `deploy/.env.example`, `deploy/.gitattributes`, `deploy/Caddyfile`, `deploy/compose.yml`, `deploy/scripts/generate-env.mjs`, `deploy/scripts/generate-env.sh`, `deploy/scripts/migrate.sh`, `deploy/supabase/volumes/api/kong-entrypoint.sh`, `deploy/supabase/volumes/api/kong.yml`, `deploy/supabase/volumes/db/jwt.sql` y `deploy/supabase/volumes/db/roles.sql`;
   - modificados: `backend/tests/test_app_role.py`, `frontend/.dockerignore` y `docs/agents/tasks.md`.
4. Decisiones tomadas (técnicas, dentro del paquete; ninguna D-xxx nueva):
   - **Riesgo ES256 (D-018): resuelto, no BLOCKED.**
     - Configuración: `GOTRUE_JWT_KEYS=${JWT_KEYS}`, un array JSON con una JWK EC P-256 privada (`alg: ES256`, `key_ops: ["sign","verify"]`) y la simétrica `oct`. `GOTRUE_JWT_ISSUER=${PUBLIC_URL}/auth/v1` coincide con `SUPABASE_JWT_ISSUER` del backend.
     - Fuentes, todas en la versión fijada:
       - (a) `docker/docker-compose.yml` del tag `self-hosted/v0.8.3` trae `#GOTRUE_JWT_KEYS: ${JWT_KEYS:-[]}` ("JSON array of signing JWKs (EC private + legacy symmetric)") y la imagen `supabase/gotrue:v2.197.0`.
       - (b) La guía oficial `apps/docs/content/guides/self-hosting/self-hosted-auth-keys.mdx` dice: "When `JWT_KEYS` is set, Auth will start signing new user session JWTs with the new asymmetric ES256 key pair". Añade que `curl …/auth/v1/.well-known/jwks.json` "should return the EC public key (the symmetric key is excluded)".
       - (c) El código de `supabase/auth` v2.197.0:
         - `internal/conf/configuration.go`: `JWTConfiguration.Keys JwtKeysDecoder`, es decir, `GOTRUE_JWT_KEYS`;
         - `internal/conf/jwk.go`: `GetSigningJwk` firma con la JWK cuyo `key_ops` contiene `sign`, y `Validate` exige exactamente una; `GetSigningAlg` → `ES256`;
         - `internal/api/jwks.go`: `WellKnownJwks` publica las claves públicas y omite las `oct`.
       - (d) `kong.yml` oficial: la ruta abierta `auth-v1-open-jwks` (`/auth/v1/.well-known/jwks.json`) no pide `apikey`, así que el backend la alcanza en `http://kong:8000`.
     - Generación de claves: replica `utils/generate-keys.sh` y `utils/add-new-auth-keys.sh` del mismo tag (EC P-256 con `crypto` de Node, `kid` UUID y `oct` = base64url de `JWT_SECRET`). No uso las claves opacas `sb_`, que no hacen falta.
   - **Versión de Supabase:** tag `self-hosted/v0.8.3` (commit `bc27d2661edd09a5d0b8d76ce33da6d4071a756e`, 2026-10-16), en https://github.com/supabase/supabase/tree/self-hosted/v0.8.3/docker. Es la última release; frente a `master` del 2026-10-22 solo cambian dos comentarios.
   - **Servicios integrados en `deploy/compose.yml`, sin `include`.** Así `docker compose config` y la interpolación usan un único `.env`.
   - **Gateway Kong, como pide el paquete.** En v0.8.3 el gateway por defecto es Envoy (servicio `api-gw` con los alias `envoy` y `kong`), y Kong es el override oficial `docker-compose.kong.yml`. Lo copié de ahí: imagen, healthcheck, entorno y entrypoint. Más `KONG_PORT_MAPS: "443:8000"`, como indica `docker-compose.caddy.yml`.
   - **`rest` e `imgproxy` quedan fuera** (el paquete pedía justificarlos):
     - en el código de `supabase/storage` v1.81.0, `src/config.ts` no lee `POSTGREST_URL`; el `depends_on: rest` oficial es heredado;
     - imgproxy solo se usa si `ENABLE_IMAGE_TRANSFORMATION=true` (`src/http/routes/render/index.ts` no registra rutas si no). Lo desactivo y Valmont sirve las imágenes tal cual;
     - desactivo también el endpoint S3 con `S3_PROTOCOL_ENABLED=false` (`src/http/routes/s3/index.ts`), así no hace falta ningún par de claves S3.
   - **BD:** solo se montan `roles.sql` (contraseñas de los roles internos de Auth y Storage) y `jwt.sql`. Quedan fuera los de `_supabase`, realtime, logs, pooler y webhooks, que solo sirven a servicios excluidos.
   - **Paridad con `supabase/config.toml`:** confirmación de correo obligatoria (`GOTRUE_MAILER_AUTOCONFIRM=false`), `jwt_expiry` 3600, Storage con límite de 5 MiB, y teléfono y anónimos desactivados.
   - **`Content-Length`:** comprobado en el código de Caddy v2.11.7:
     - `cloneRequest` copia la petición entera, incluido `ContentLength`;
     - `request_body` solo envuelve el cuerpo en `MaxBytesReader` y responde 413 si se pasa;
     - sin `request_buffers` no se reescribe el cuerpo.

     El backend sigue viendo el `Content-Length` del cliente. No activo `request_buffers` porque cambiaría la regla de T-029 (aceptaría cuerpos sin `Content-Length`).
   - **`CONNECT` no se revoca.** Está documentado en `migrate.sh`:
     - la única BD con datos es `postgres`, y valmont_app necesita `CONNECT` en ella (el script lo comprueba);
     - no se crea `_supabase`;
     - revocárselo a `PUBLIC` en `postgres` cortaría a los roles de Supabase que entran por esa vía.
   - **El rol que hace `ALTER ROLE` es `postgres`,** el mismo que corre las migraciones. En PostgreSQL 16+ recibe `ADMIN` al crear valmont_app en la 0006. El script exige `rolsuper` o `rolcreaterole` + `pg_has_role(current_user, 'valmont_app', 'MEMBER WITH ADMIN OPTION')` y, si no, falla con un mensaje claro.
   - **Base `python:3.14.7-slim-trixie`:** la misma versión que el Python local, donde qa-reviewer pasa `pytest`, y con la distribución fijada (criterio de T-102). Existen ya 3.14.8–3.14.10.
5. Pruebas ejecutadas → resultado observado (solo análisis estático, D-028):
   - `docker compose -f deploy/compose.yml --env-file deploy/.env.example config --quiet` → exit 0, sin avisos.
   - `… config --format json`, con y sin `--profile local` → `name: valmont`, todas las imágenes con etiqueta exacta y solo `caddy` con puertos (`127.0.0.1:80` y `:443`). Con el perfil `local` se añade `mailpit`, en `127.0.0.1:8025`.
   - `sh -n` sobre `deploy/scripts/generate-env.sh`, `deploy/scripts/migrate.sh` y `deploy/supabase/volumes/api/kong-entrypoint.sh` → exit 0 en los tres.
   - `node --check deploy/scripts/generate-env.mjs` → exit 0.
   - Búsqueda de `\r` en `deploy/` → ningún archivo (todos en LF).
   - `git check-ignore --no-index -v deploy/.env` → `.gitignore:8:.env`.
   - `cd backend && uv run ruff format .` → `93 files left unchanged`.
   - `cd backend && uv run ruff check .` → `All checks passed!`.
   - capas (grep) → vacío.
   - Sobre `git diff --cached`: grep de secretos literales → vacío; `^\+[A-Z_]*(KEY|SECRET|PASSWORD|TOKEN)[A-Z_]*=.+` → vacío; grep de JWT pegados (`eyJ…`) → vacío.
   - `git diff --cached --stat` → 16 archivos, solo los de T-100. `git diff` → vacío.
6. Pruebas no ejecutadas y motivo: NO EJECUTADO: pruebas y Docker (D-028, D-011). Lo que espero que observe qa-reviewer:
   - `pytest -q` → 704 passed, sin unitarias nuevas.
   - `pytest -m integration -q` → 267 passed. Mutante para el MENOR-1: con `GRANT SELECT (version_num) ON app.alembic_version TO valmont_app`, la prueba del mapa debe fallar.
   - Generador, sin Docker: `node deploy/scripts/generate-env.mjs deploy/.env.example <tmp>/x.env`. El archivo tiene las 7 claves rellenas y `JWT_KEYS` lleva una sola JWK con `key_ops` `sign`. Una segunda ejecución sobre el mismo destino falla con `EEXIST`.
   - T-104 (con ficha Docker):
     - `docker compose … up -d --build`, con todos los servicios `healthy`;
     - `sh deploy/scripts/migrate.sh`;
     - `curl -k https://localhost/auth/v1/.well-known/jwks.json` devuelve una clave `EC`/`ES256`;
     - registro → correo en Mailpit → token con `alg: ES256` → `GET /api/v1/identity/me` → 200;
     - subida de imagen de 5 MiB → 201, y de más de 5 MiB → 413.
7. Dependencias pendientes:
   - T-104: construir, arrancar, `migrate.sh` y la prueba de humo. `docs/deploy.md` §C está desactualizada:
     - el paso 4 cita `generate-keys.sh` (ahora `deploy/scripts/generate-env.sh`);
     - el paso 6 migra con `run --rm backend alembic upgrade head` sin la URL del propietario. Usar `deploy/scripts/migrate.sh`; con la URL del servicio (valmont_app) fallaría;
     - el paso 9 pide `GET /health`, pero Caddy no enruta `/health`: se comprueba con el estado `healthy` del contenedor.
   - T-018: sigue pendiente lo que listaba.
8. Riesgos conocidos:
   - **Kong está anunciado en desuso** en el CHANGELOG de v0.8.3 ("Upcoming deprecations: `docker-compose.kong.yml` … superseded by Envoy"). Pasar a Envoy no toca Caddy ni el backend, porque Envoy declara el alias `kong`, pero habría que recortar su `lds.template.yaml`. Conviene decidirlo antes de actualizar Supabase.
   - **No verificado en ejecución:**
     - que storage-api v1.81.0 arranque sin `rest` ni `imgproxy` (verificado solo en el código);
     - que `postgres` pueda escribir en `storage.buckets` en el autohospedado (la guía de Storage crea buckets por SQL);
     - que `pg_has_role(..., 'MEMBER WITH ADMIN OPTION')` dé verdadero con el `ADMIN` automático. Si no, el script falla con un mensaje claro, sin efectos a medias.
   - **Certificado de `https://localhost`:** lo firma la CA interna de Caddy, que el navegador del anfitrión no conoce. En T-104 habrá que aceptar el aviso o importar la raíz desde el volumen `caddy-data`.
   - **SMTP:** `.env.example` apunta a Mailpit. Sin `--profile local` y sin un SMTP real, Auth no envía los correos de confirmación.
   - **`deploy/.env` no se puede regenerar** tras el primer arranque sin perder el acceso a la BD (`roles.sql` solo corre al crearla). El generador se niega a sobrescribirlo.
   - **Respaldo con Docker:** en Linux sin Node, el generador usa `docker run node:26.12.1-trixie-slim` (puerta D-011).
   - **Dockerfiles con CRLF:** `backend/Dockerfile` y `frontend/Dockerfile` llegarán con CRLF en un clon de Windows (`core.autocrlf=true`). BuildKit suele tolerarlo, pero no lo he comprobado. Para fijar LF habría que añadir `Dockerfile* eol=lf` al `.gitattributes` raíz, que está fuera de mi alcance.
9. Preguntas que requieren decisión:
   - claude-leader: ¿Kong (lo que pide el paquete, en desuso en upstream) o Envoy (el gateway por defecto)? No bloquea.
   - claude-leader: ¿subir la base a `python:3.14.10-slim-trixie` tras la verificación? No bloquea.
10. Documentación actualizada: `docs/agents/tasks.md` (fila T-100 y este traspaso). `docs/deploy.md` no se toca: es de T-104.
11. Siguiente acción recomendada: qa-reviewer verifica lo preparado:
    - `config --quiet`, `sh -n`, ruff, capas y las puertas de secretos;
    - `pytest -q` y `pytest -m integration -q`, con el mutante por columna;
    - el generador sobre un destino temporal;
    - revisión estática de los Dockerfiles y del compose;
    - la huella de lo preparado.

    Después, el Leader hace el commit y abre T-104 con su ficha Docker.
12. Commits: ninguno — preparado (D-028).
    - Rutas preparadas: `backend/Dockerfile`, `backend/.dockerignore`, `backend/tests/test_app_role.py`, `frontend/.dockerignore`, `deploy/` (11 archivos) y `docs/agents/tasks.md`.
    - Mensaje propuesto: `feat(deploy): imagen del backend y stack de despliegue con Caddy y Supabase autohospedado (T-100)`.

### T-102 — Imagen del frontend (Astro SSR con `@astrojs/node`)
- **Objetivo:** el frontend se construye y arranca como contenedor Node, listo para el compose de T-100. Ficha de auditoría de archivos confirmada por el usuario el 2026-10-27.
- **Responsable:** frontend-dev (verifica qa-reviewer, acepta claude-leader) · Decisiones: D-024, D-028, D-029 · **Entrega:** preparada sin commit, con el mensaje propuesto (PROTOCOL §11.2).
- **Leer:**
  - `docs/decisions.md`: D-024 (SSR solo en listado, categoría y ficha; portada y legales estáticas) y D-029.
  - `frontend/astro.config.mjs` y `frontend/package.json`.
  - `docs/modules.md` §5.
  - La documentación oficial de `@astrojs/node` y de los modos de salida de Astro 7.
- **Puede modificar:**
  - `frontend/package.json` y `frontend/package-lock.json`;
  - `frontend/astro.config.mjs`;
  - `frontend/Dockerfile` y `frontend/.dockerignore` (nuevos);
  - tu traspaso debajo de este paquete y la fila de T-102.
- **Resultado esperado:**
  1. **Adaptador.** `@astrojs/node` instalado con `npm install --save-exact`, en una versión compatible con `astro` 7.4 que anotes con su fuente. Lo aprueba D-024.
  2. **Configuración.** Adaptador `node({ mode: 'standalone' })`, con el modo de salida que pide D-024: las páginas estáticas se prerenderizan y las del catálogo, cuando existan, se renderizan bajo demanda. El build debe dejar el servidor en `dist/server/entry.mjs`; compruébalo en la documentación, porque no puedes ejecutar el build.
  3. **`frontend/Dockerfile`** multietapa, con una imagen base de Node fijada a la misma versión mayor que la local (Node 26, etiqueta `-slim` exacta):
     - etapa de build: `npm ci` y `npm run build`;
     - etapa final: `dist/` y dependencias de producción (`npm ci --omit=dev`), usuario no root, `HOST=0.0.0.0`, `PORT=4321`, `EXPOSE 4321`;
     - `HEALTHCHECK` con `node` (la imagen slim no trae curl);
     - arranque con `node ./dist/server/entry.mjs`.
  4. **`frontend/.dockerignore`:** `node_modules`, `dist`, `.astro`, `.env*` y lo que no deba entrar en la imagen.
  5. **Sin valores de entorno horneados en la imagen.** Astro sustituye `PUBLIC_*` en el build. Documenta en el traspaso cómo se pasará la configuración en tiempo de ejecución cuando haga falta (por ejemplo, `astro:env` con contexto server). El esqueleto aún no la necesita.
- **Criterios** (los ejecuta qa-reviewer):
  - `npm run check` sin errores;
  - `npm run build` correcto, dejando `dist/server/entry.mjs`;
  - `node ./dist/server/entry.mjs` sirve la portada en el puerto 4321;
  - revisión estática del Dockerfile: base fijada, no root, sin secretos, caché de capas razonable.
  - La imagen se construye en T-104, con su propia ficha Docker.
- **D-028:** frontend-dev puede ejecutar `npm install` (para añadir la dependencia) y `npm run check` (análisis estático). No ejecuta `npm run build`, el servidor ni Docker.
- **Estado inicial:** READY · IDs reservados: ninguno.

#### Traspaso T-102 — 2026-10-27 — frontend-dev
1. Estado final: IN_REVIEW (pendiente de qa-reviewer, D-028).
2. Cambios:
   - **Adaptador:** `npm install --save-exact @astrojs/node@11.1.9` → `added 284 packages … found 0 vulnerabilities`. En `package.json` queda `"@astrojs/node": "11.1.9"`. En el lock solo hay líneas añadidas (222 inserciones, 0 borrados) y `astro` sigue en 7.4.2.
   - **`astro.config.mjs`:** `output: 'static'` y `adapter: node({ mode: 'standalone' })`.
   - **`Dockerfile`:** sigue la receta multietapa oficial (docs.astro.build/en/recipes/docker/), con estas etapas:
     - `base`: copia solo `package.json` y `package-lock.json`;
     - `prod-deps`: `npm ci --omit=dev`;
     - `build`: `npm ci`, después `COPY . .` y `npm run build`;
     - `runtime`: sobre `node:26.12.1-trixie-slim`, con `NODE_ENV=production`, `HOST=0.0.0.0` y `PORT=4321`. Copia `package.json`, `node_modules` de producción y `dist/`. Corre con `USER node` y `EXPOSE 4321`. El `HEALTHCHECK` es exec con `fetch` de Node a `http://127.0.0.1:$PORT/`, y arranca con `CMD ["node", "./dist/server/entry.mjs"]`.
     - No lleva `ARG` ni `ENV` de la aplicación ni secretos.
   - **`.dockerignore`:** excluye `node_modules`, `dist`, `.astro`, `.env*`, `.git`, `Dockerfile`, `.dockerignore`, editores (`.vscode`, `.idea`), `.DS_Store`, registros de npm/yarn/pnpm y `AGENTS.md`.
3. Archivos modificados:
   - `frontend/package.json` y `frontend/package-lock.json`;
   - `frontend/astro.config.mjs`;
   - `frontend/Dockerfile` y `frontend/.dockerignore` (nuevos);
   - `docs/agents/tasks.md` (fila T-102 y este traspaso).
4. Decisiones tomadas (técnicas, dentro del paquete; ninguna D-xxx nueva):
   - **`output: 'static'`, no `'server'` (discrepancia con el texto de la fila).**
     - D-024 pide portada y legales estáticas, y solo listado, categoría y ficha bajo demanda. `modules.md` §5 dice "SSG por defecto".
     - La guía oficial (docs.astro.build/en/guides/on-demand-rendering/) recomienda mantener `'static'` mientras la mayoría de páginas sean estáticas. Con `'server'`, la portada actual se renderizaría bajo demanda, salvo que se añadiera `prerender = true` a `index.astro`, que queda fuera de mi alcance.
     - Las páginas del catálogo pondrán `export const prerender = false`.
     - `dist/server/entry.mjs` se genera aunque todo esté prerenderizado. Lo comprobé en el código instalado:
       - `node_modules/@astrojs/node/dist/index.js` declara `adapterFeatures.buildOutput: "server"`;
       - `node_modules/astro/dist/integrations/hooks.js` (`setAdapter`) pone `settings.buildOutput = "server"` cuando ese valor no es `"static"`;
       - `node_modules/astro/dist/core/build/index.js` lo aplica después de la línea que lo fija según `output`.
     - La guía del adaptador confirma la ruta `./dist/server/entry.mjs` y que el modo standalone sirve `dist/client/`, donde queda la portada prerenderizada.
   - **Versión 11.1.9:**
     - `npm view @astrojs/node dist-tags` → `latest: 11.1.9`;
     - `npm view @astrojs/node@latest peerDependencies` → `astro: ^7.2.1`, que cubre la 7.4.2;
     - la guía del adaptador documenta la v11.1.9.
   - **Imagen base `node:26.12.1-trixie-slim`** (API de etiquetas de Docker Hub: amd64 y arm64, publicada el 2026-10-21):
     - fija la misma versión que la local (v26.12.1) y la distribución, mientras que `26.12.1-slim` es un alias que puede cambiar de Debian;
     - el lock trae los binarios nativos `linux-x64-gnu` y `linux-arm64-gnu` (rolldown, lightningcss, compilador de Astro y sharp), así que `npm ci` funciona en glibc.
   - **`prod-deps` es una etapa aparte**, como en la receta oficial: la caché de npm no llega a la imagen final y esa capa solo se rehace si cambian los manifiestos.
   - **Los archivos de la etapa final son de root**, de solo lectura para `node`: el servidor no escribe en disco.
   - **El `HEALTHCHECK` usa `127.0.0.1` y no `localhost`.** Node puede resolver `localhost` a `::1`, y el servidor escucha en `0.0.0.0` (solo IPv4).
   - **Configuración en tiempo de ejecución (pauta para cuando haga falta, por ejemplo la URL del backend o las claves de Supabase de D-025):**
     - No se usará `import.meta.env.PUBLIC_*` para valores que cambien según el entorno: Vite los sustituye en el build y quedarían dentro de la imagen.
     - Tampoco sirve `astro:env` con `access: 'public'`, ni siquiera con `context: 'server'`. Lo comprobé en `node_modules/astro/dist/env/vite-plugin-env.js`: las variables públicas se escriben como `export const KEY = "valor"` en el build.
     - Solo `envField.string({ context: 'server', access: 'secret' })` se lee al arrancar, mediante `_internalGetSecret` y `process.env` en el adaptador Node (`envGetSecret: "stable"`). Se usa aunque el valor no sea secreto, se importa desde `astro:env/server` y se pasa con `environment:` en el compose de T-100.
     - Si el navegador necesita un valor, el servidor lo escribe en la página.
     - Con `validateSecrets: true`, una variable que falte hace fallar el arranque.
5. Pruebas ejecutadas → resultado observado (solo análisis estático, D-028), desde `frontend/`:
   - `npm run check` (línea base, tras instalar y antes de tocar la configuración) → `Result (3 files): 0 errors, 0 warnings, 0 hints`
   - `npm run check` (con `astro.config.mjs` nuevo) → `Result (3 files): 0 errors, 0 warnings, 0 hints`
6. Pruebas no ejecutadas y motivo: NO EJECUTADO: build, servidor y Docker (D-028). Lo que espero que observe qa-reviewer:
   - `npm run build` termina con `mode: "server"` y deja `dist/server/entry.mjs` y `dist/client/index.html`. También registra el aviso del adaptador `Enabling sessions with filesystem storage` (punto 8).
   - `HOST=127.0.0.1 PORT=4321 node ./dist/server/entry.mjs` sirve la portada con 200. Sin `PORT`, el adaptador usa el `server.port` de Astro, que por defecto es 4321.
   - Revisión estática del `Dockerfile`: la imagen se construye en T-104.
7. Dependencias pendientes:
   - T-100: el servicio del compose con `build: ./frontend`, el puerto 4321 solo en la red interna (lo publica Caddy, D-029) y las variables de entorno según la pauta del punto 4.
   - T-104: construir la imagen y comprobar el `HEALTHCHECK`, `docker inspect --format '{{.State.Health.Status}}'` → `healthy`.
8. Riesgos conocidos:
   - **Sesiones de Astro.** El adaptador activa por defecto sesiones en disco, en `node_modules/.astro/sessions` dentro del contenedor (`cacheDir`). Hoy nadie usa `Astro.session` y D-025 lleva la sesión en cookies de `@supabase/ssr`. Si algún día se usa, el usuario `node` no puede escribir en `/app`: habría que poner `session: false` o elegir otro driver.
   - **Detrás de Caddy.** Astro comprueba el origen en los POST de páginas bajo demanda (`security.checkOrigin`). Con TLS terminado en Caddy, el servidor ve `http`. Hay que comprobarlo en T-104 con el primer formulario bajo demanda y, si falla, revisar `security.allowedDomains` y las cabeceras `X-Forwarded-*`. Hoy no hay páginas bajo demanda, así que no aplica.
   - **La versión de npm de la imagen no está verificada.** En local hay npm 12.2.1. El lock es compatible con cualquier npm reciente.
9. Preguntas que requieren decisión:
   - claude-leader: confirmar `output: 'static'` (punto 4) y, si procede, corregir "`output: 'server'`" en la descripción de la fila T-102. No bloquea.
10. Documentación actualizada: `docs/agents/tasks.md` (fila T-102 y este traspaso).
11. Siguiente acción recomendada: qa-reviewer ejecuta en `frontend/` `npm run check`, `npm run build` (comprobar `dist/server/entry.mjs`) y `node ./dist/server/entry.mjs` con `curl http://127.0.0.1:4321/` → 200. Después hace la revisión estática del `Dockerfile` y anota la huella de lo preparado.
12. Commits: ninguno — preparado (D-028).
    - Rutas preparadas: `frontend/package.json`, `frontend/package-lock.json`, `frontend/astro.config.mjs`, `frontend/Dockerfile`, `frontend/.dockerignore` y `docs/agents/tasks.md`.
    - Mensaje propuesto: `feat(frontend): imagen Docker con @astrojs/node (T-102)`.

### T-101 — Rol de BD `valmont_app` con privilegios mínimos
- **Objetivo:** el backend desplegado se conecta con un rol que no puede cambiar el esquema ni alterar el registro de auditoría (defensa en profundidad, además de los triggers de `audit_log`).
- **Responsable:** backend-dev (verifica qa-reviewer, acepta claude-leader) · Requisitos: RNF02 · Decisiones: D-010, D-028, D-029 · **Entrega:** preparada sin commit, con el mensaje propuesto (PROTOCOL §11.2).
- **Leer:**
  - `backend/migrations/versions/` (0001–0005; sobre todo 0001, por el `REVOKE` y los `IF EXISTS` en `pg_roles`).
  - La skill `database-migration-review`.
  - `backend/tests/conftest.py` (el fixture de la BD de pruebas).
- **Puede modificar:**
  - `backend/migrations/versions/0006_*.py` (nueva, `--rev-id 0006`);
  - `backend/tests/**` (archivo de pruebas nuevo);
  - tu traspaso debajo de este paquete.
- **Resultado esperado** (migración 0006):
  - **Rol:** crea `valmont_app NOLOGIN` si no existe. Los roles son del clúster y la BD de pruebas comparte clúster, así que debe ser idempotente. La contraseña y el `LOGIN` se fijan al desplegar (T-100), **nunca** en la migración.
  - **Permisos:**
    - `USAGE` en el esquema `app`.
    - `SELECT, INSERT, UPDATE, DELETE` en las tablas de `app` que escribe el backend.
    - En `app.audit_log`, **solo** `SELECT, INSERT`.
    - `SELECT` en las vistas (`product_availability`).
    - `USAGE, SELECT` en las secuencias.
    - Lo necesario para ejecutar `app.f_unaccent` (comprueba si hace falta `USAGE` en el esquema `extensions`).
  - **Sin poder de esquema:** sin `CREATE` en `app` y sin ser dueño de nada. `alembic_version` solo la toca el rol de migraciones.
  - **Tablas futuras:** una tabla nueva sin permisos para `valmont_app` debe hacer **fallar una prueba**, que compara los privilegios reales de cada tabla de `app` con un mapa esperado. Así cada módulo nuevo tiene que concederlos de forma explícita.
  - **`downgrade`:** retira los permisos de esta BD sin romper las demás del clúster.
- **Criterios** (integración, con `SET ROLE valmont_app` dentro de la transacción de prueba):
  - Lee y escribe las tablas del backend.
  - `UPDATE`/`DELETE` en `audit_log` dan `permission denied`, antes de llegar al trigger.
  - `CREATE TABLE` y `ALTER TABLE` en `app` fallan.
  - La prueba del mapa de privilegios cubre todas las tablas.
  - `alembic downgrade 0005` y después `upgrade head` funcionan.
  - En desarrollo el backend sigue conectándose como hoy: no cambia `.env`.
- **Pruebas obligatorias:** las escribe backend-dev; qa-reviewer ejecuta format, lint, `pytest -q`, `pytest -m integration -q`, capas, `alembic check` y las migraciones reversibles (D-028).
- **Estado inicial:** READY · IDs reservados: ninguno (tarea hoja).

#### Traspaso T-101 — 2026-10-27 — backend-dev
1. Estado final: IN_REVIEW (pendiente de qa-reviewer, D-028).
2. Cambios:
   - Migración `0006`, escrita a mano con el formato de 0005: crea `valmont_app NOLOGIN` solo si no existe, con un bloque `DO` sobre `pg_roles` como en 0001. Concede:
     - `USAGE` en `app`;
     - CRUD en las 9 tablas que escribe el backend;
     - `SELECT, INSERT` en `audit_log` y en `stock_movements` (decisión del Leader, punto 9);
     - `SELECT` en `product_availability`;
     - `USAGE, SELECT` en las secuencias;
     - `EXECUTE` en `app.f_unaccent(text)`.
   - El `downgrade` revoca todo eso en esta BD (con guarda `IF EXISTS`) y **no** hace `DROP ROLE`.
   - Pruebas de integración nuevas en `tests/test_app_role.py`.
3. Archivos modificados: `backend/migrations/versions/0006_app_role.py` (nuevo), `backend/tests/test_app_role.py` (nuevo) y `docs/agents/tasks.md` (fila y este traspaso).
4. Decisiones tomadas (técnicas, dentro del paquete; ninguna D-xxx nueva):
   - **Sin `DROP ROLE` en el `downgrade`.** El rol es del clúster: si la otra BD (desarrollo o `valmont_test`) conserva permisos, `DROP ROLE` falla (2BP01) y rompe el `downgrade`. En despliegue, además, se perderían el `LOGIN` y la contraseña de T-100. Sin permisos, el rol no alcanza nada de `app`.
   - **Sin `USAGE` en `extensions`.** `f_unaccent` tiene cuerpo SQL estándar (`RETURN`), enlazado al crearse, así que no busca `extensions.unaccent` por nombre. El `EXECUTE` en `unaccent` llega por `PUBLIC`. El `EXECUTE` en `app.f_unaccent` se concede de forma explícita. La prueba de lectura y escritura lo ejercita: inserta un producto (columna generada) y busca con `f_unaccent`.
   - **El fixture `app_session` se concede `SET` a sí mismo.** En PostgreSQL 16+, quien crea un rol sin ser superusuario recibe `ADMIN`, pero no `SET`, y `SET ROLE` lo exige. Solo lo hace si `pg_has_role('valmont_app', 'SET')` es falso, y el rollback de `db_session` lo deshace junto con el `SET LOCAL ROLE`.
   - **No se prueba `rolcanlogin`:** lo fija el despliegue. Sí se prueba que el rol no tiene `SUPERUSER`, `CREATEROLE`, `CREATEDB`, `REPLICATION` ni `BYPASSRLS`, y que no es dueño de nada (`pg_shdepend`).
5. Pruebas ejecutadas → resultado observado (solo análisis estático, desde `backend/`):
   - `uv run ruff format .` → 93 files left unchanged
   - `uv run ruff check .` → All checks passed!
   - capas (grep) → vacío
6. Pruebas no ejecutadas y motivo: NO EJECUTADO: pruebas ni migraciones (D-028). Esperado, sobre la base de la verificación de T-030 (704 + 256):
   - `pytest -q` → 704 passed (sin unitarias nuevas).
   - `pytest -m integration -q` → 267 passed (+11: atributos y propiedad, mapa de privilegios, lectura y escritura, 3 de `audit_log` con `UPDATE`/`DELETE`/`TRUNCATE`, 2 de `stock_movements` con `UPDATE`/`DELETE`, 2 de esquema, `downgrade 0005` → `upgrade head`).
   - `alembic check` → sin operaciones nuevas (los `GRANT` no están en los metadatos).
   - Migraciones reversibles en desarrollo, incluido `downgrade 0005` → `upgrade head`.
7. Dependencias pendientes:
   - T-100: `ALTER ROLE valmont_app LOGIN PASSWORD …` con el rol que lo creó (tiene `ADMIN`), y la `DATABASE_URL` del backend con `valmont_app`. Las migraciones siguen con el propietario.
   - `CONNECT` llega por `PUBLIC`: si la BD de despliegue lo revoca, T-100 debe concederlo.
8. Riesgos conocidos:
   - El `EXECUTE` de `extensions.unaccent` por `PUBLIC` solo queda probado en `valmont_test`. La prueba de humo de T-104 debería crear un producto y buscar como `valmont_app`.
   - Si `valmont_app` lo creó otro rol, el usuario de pruebas no tiene `ADMIN`, el `GRANT` del fixture falla y las 8 pruebas con `app_session` dan error (no pasan en falso).
   - Cada migración futura con tablas o secuencias en `app` debe concederlas y añadirlas al mapa; si no, la prueba del mapa falla. Es lo buscado.
   - Si la prueba de `downgrade` falla a mitad, deja `valmont_test` en 0005, igual que `test_migrations.py`.
9. Preguntas que requieren decisión: ninguna abierta. Resuelta por claude-leader el 2026-10-27:
   - `app.stock_movements` es un libro de movimientos y queda en `SELECT, INSERT`. Hay 2 pruebas nuevas: `UPDATE` y `DELETE` dan `permission denied` con una fila que casa.
   - El resto de tablas mantiene CRUD. Las pruebas del backend no corren como `valmont_app`, así que quitar un `DELETE` hoy sin uso podría romper producción sin que nada lo detecte. El mapa de privilegios obliga a decidirlo tabla a tabla.
   - El `downgrade` no cambia: `REVOKE ALL ON ALL TABLES IN SCHEMA app` ya cubre `stock_movements`.
10. Documentación actualizada: `docs/agents/tasks.md` (fila T-101 y este traspaso).
11. Siguiente acción recomendada: qa-reviewer ejecuta format, lint, `pytest -q`, `pytest -m integration -q`, capas, `alembic check` y las migraciones reversibles sobre lo preparado.
12. Commits: ninguno — preparado.
    - Rutas: `backend/migrations/versions/0006_app_role.py`, `backend/tests/test_app_role.py`, `docs/agents/tasks.md`.
    - Mensaje propuesto: `feat(db): rol valmont_app con privilegios mínimos (T-101)`.

### T-007 — Base del backend (configuración, errores, logging)
- Objetivo: el backend carga su configuración por entorno, responde a cualquier error con un formato JSON único y registra cada solicitud con un id.
- Responsable: backend-dev (revisa claude-leader) · Módulo: plataforma (`shared/`) · Requisitos: RNF09, RNF05, RNF02
- Leer: `docs/modules.md` §4 y §7; `backend/src/valmont/main.py`; `backend/tests/test_health.py`
- Contratos aplicables: formato de error de `modules.md` §4.4
- Dependencias: ninguna
- Puede modificar: `backend/src/valmont/main.py`, `backend/src/valmont/shared/**`, `backend/tests/**`, `backend/.env.example`, y `backend/pyproject.toml` + `backend/uv.lock` solo para dos cosas: `uv add pydantic-settings` (hoy llega de forma transitiva) y cambiar `fastapi[standard]` por `fastapi[standard-no-fastapi-cloud-cli]` (auditoría #16)
- Protegido: `frontend/**`, `docs/**` (salvo el traspaso en este archivo)
- Resultado esperado: `shared/config.py` (Settings con `ENVIRONMENT`), `shared/errors.py` (excepción base de la app + handlers), middleware de id de solicitud (`X-Request-ID`), `.env.example`
- Criterios de aceptación: (1) un error de dominio de prueba devuelve `{"error": {"code", "message", "details"}}` con el código HTTP correcto; (2) un error no controlado devuelve 500 con el mismo formato y sin traza; (3) toda respuesta incluye `X-Request-ID`: se reutiliza el entrante solo si cumple `^[A-Za-z0-9-]{1,64}$` (si no, se genera un UUID4, para evitar inyección en logs), y cada línea de log de la solicitud lleva ese id; (4) `/health` sigue funcionando y `uv run fastapi dev src/valmont/main.py` arranca
- Pruebas obligatorias: `uv run ruff format --check .`, `uv run ruff check .`, `uv run pytest -q`, con pruebas nuevas para (1)–(3)
- Seguridad: no exponer trazas ni datos internos en las respuestas; no registrar cabeceras de autorización
- Estado inicial: READY
- IDs reservados: ninguno (tarea hoja)
- Escalar si: hace falta otra dependencia, o el formato de error no cubre un caso

#### Traspaso T-007 — 2026-10-26 — backend-dev (revisado por claude-leader)
1. Estado final: DONE (aceptado por claude-leader).
2. Cambios: `shared/config.py` (Settings + `get_settings()` cacheada), `shared/errors.py` (AppError y formato común), `shared/logs.py` (middleware `X-Request-ID` + logging con `request_id`; el 500 se gestiona en el middleware para conservar la cabecera); `fastapi[standard-no-fastapi-cloud-cli]` y `pydantic-settings` como dependencias directas.
3. Revisión del Leader (añadido): `extra="ignore"` en Settings (si no, el `.env` de T-006 rompería el arranque); handler de `HTTPException` con códigos `unauthenticated`/`forbidden`/`not_found`/`method_not_allowed`/`http_error`; el 422 ya no devuelve `input`. Tres pruebas nuevas.
4. Pruebas: `uv run ruff format --check .` → 10 files already formatted · `uv run ruff check .` → All checks passed! · `uv run pytest -q` → 15 passed · humo `fastapi dev` + `curl /health` → 200 con `x-request-id` (hecho por backend-dev).
5. No ejecutadas: integración (sin BD en esta tarea), capas (aún no hay módulos), tipos (sin herramienta).
6. Riesgos aceptados: el access log de uvicorn duplica la línea de cada solicitud sin el id (en producción se usará `--no-access-log`, hito M1); `LOG_LEVEL` inválido aborta el arranque a propósito.

#### Traspaso T-015 — 2026-10-26 — backend-dev (revisado por claude-leader)
1. Estado final: DONE (aceptado por claude-leader).
2. Cambios: `shared/db.py` (`Base` en el esquema `app` con convención de nombres, `get_engine()` perezoso, `get_session()` + alias `SessionDep` con `scope="function"`); Alembic (`alembic.ini`, `migrations/env.py` limitado al esquema `app`, `version_table_schema="app"`, modo `--sql` rechazado); migración `0001` (REVOKE a `anon` y `authenticated`); `tests/conftest.py` (crea `valmont_test`, `upgrade head`, `db_session` con savepoint; exige el sufijo `_test`); marcador `integration`. Dependencias: sqlalchemy 2.1.6, psycopg[binary] 3.3.6, alembic 1.20.1.
3. Pruebas (reejecutadas por el Leader): `ruff format --check` → 16 files already formatted · `ruff check` → All checks passed! · `pytest -q` → 17 passed, 5 deselected · `pytest -m integration -q` → 5 passed · `alembic current` → 0001 (head) · `alembic check` → No new upgrade operations detected. backend-dev demostró además que sin `scope="function"` un fallo de commit devolvía 200.
4. Convenciones adoptadas (docs/modules.md §4.5 y §4.7): `SessionDep` obligatorio; `--rev-id` secuencial.
5. Riesgos: un `GRANT … TO PUBLIC` futuro sobre `app` anularía el REVOKE (la prueba de privilegios lo detectaría); las URLs de BD no son `SecretStr` (no registrar el objeto `Settings`).
| T-180 | SPEC v2 definitiva de assistant y paquetes T-181…T-199 (D-055, D-056) | assistant | module-coordinator (revisa claude-leader) | RF08.01–08, RF08.10–13, RF11.03, RNF10, RN-14, D-032 | docs/modules/assistant/SPEC.md, STATUS.md, requirements.md, modules.md | DONE | SPEC v2 lista; falta aprobar la SPEC (Leader) y el contrato §7 (backend-lead y frontend-lead); decisiones D-N1…D-N4 con recomendación · 2026-11-29 (T-206): integrada en `7cf1e1c`; SPEC aplicada por T-181…T-205; v2.2 en `95d8b50` (D-062) |
| T-181 | Assistant: dominio y agente (modos, rol estricto, gustos, `submit_reply`, puertos, `AnswerMessage`, `MemoryService`) | backend | backend-dev + qa-reviewer | RF08.01–08, RF08.10–13, RN-14 | docs/modules/assistant/STATUS.md | DONE | ola 1; al aprobar la SPEC · 2026-11-29 (T-206): integrada en `5adc32a` |
| T-182 | Assistant: herramientas de lectura, tarjetas con `matches`, degradado, guía de cuidado (cargador) y fábricas de catalog y orders | backend | backend-dev + qa-reviewer | RF08.01, RF08.02, RF08.05, RF08.07, RF08.10 | docs/modules/assistant/STATUS.md | DONE | c988672; QA: 5118 unitarias y 3578 de integración, mutaciones muertas |
| T-183 | Assistant: cliente OpenRouter con `httpx` (ZDR, respaldo, coste), modelo simulado y configuración | backend | backend-dev + qa-reviewer | RF08.07, RNF02, RNF10, D-056 | docs/modules/assistant/STATUS.md | DONE | READY al integrar T-181; sin dependencias nuevas; la clave solo la necesita T-192 · 2026-11-29 (T-206): integrada en `8365a8d` |
| T-184 | Assistant: límites por usuario y globales (memoria) y circuito | backend | backend-dev + qa-reviewer | RNF02, RNF10 | docs/modules/assistant/STATUS.md | DONE | READY al integrar T-181; H-A2 · 2026-11-29 (T-206): integrada en `df09cc7` |
| T-185 | Assistant: endpoints `/api/v1/assistant/*` (mensajes, estado, aviso, chat, gustos, exportación) y cableado | backend | backend-dev + qa-reviewer | RF08.01–13 | docs/modules/assistant/STATUS.md | DONE | 668d673; QA: 5409 unitarias y 3912 de integración, mutaciones muertas, OpenAPI ajeno sin cambios |
| T-186 | Assistant: verificación transversal del backend (integración, contrato, seguridad, memoria, ZDR) | backend | qa-reviewer | RF08, RN-14, RNF02, RNF10 | docs/modules/assistant/STATUS.md | DONE | 1ffd497; 2 rondas de correcciones (importes, pedidos, canario, tope, cuidado); QA: 5630 unitarias y 3955 de integración |
| T-187 | Diseño en Figma del asistente (widget, aviso, botones, «Mis gustos», retomar chat; H-20, P-1) | ui, diseño | frontend-lead | RF08, RF11.03, D-055, D-056 | docs/modules/assistant/STATUS.md, docs/design_ui/VIEWS.md | DONE | frames en Figma (página `assistant` 221:13) pendientes de aprobación escrita del usuario · 2026-11-29 (T-206): integrada en `a846136`; frames aprobados en D-058 |
| T-188 | Assistant: cliente de API, almacén local y ruta SSR `bff/assistant/[...path]` (sin sesión no llama al backend) | ui | frontend-dev + qa-reviewer | RF08, E-A5 | docs/modules/assistant/STATUS.md | DONE | ola 1; contrato §7 · 2026-11-29 (T-206): integrada en `a0d0884` |
| T-189 | Assistant: widget en TypeScript sin framework e inclusión en `StoreLayout` (checkout incluido) | ui | frontend-dev + qa-reviewer | RF08, RNF07 | docs/modules/assistant/STATUS.md | DONE | 8ccf57a; QA: 11308 Vitest, 214 E2E + regresión de tienda (732); isla 7,9 KB gzip |
| T-190 | Assistant: acceso desde Mi cuenta (RF11.03) y desde la ficha | ui | frontend-dev + qa-reviewer | RF11.03 | docs/modules/assistant/STATUS.md | DONE | 2041ed0; QA: 11403 Vitest, 350 E2E |
| T-191 | Assistant: E2E con el proveedor simulado (modos, atajos, gustos, aviso, sin sesión, rol, degradado, a11y, checkout) | ui | qa-reviewer | RF08, RF11.03, RNF07 | docs/modules/assistant/STATUS.md | DONE | bf0665f; 50 E2E con backend real y modelo simulado (2 rondas); 2 correcciones de producción |
| T-192 | Assistant: evaluación con el modelo real por OpenRouter (opt-in `llm_eval`; rol estricto, ZDR) | backend | qa-reviewer | RF08, RN-14, D-056 | docs/modules/assistant/STATUS.md | DONE | 2 corridas reales (≈ US$ 0,20 de US$ 5); CA-33 aprobado; Haiku 5.5 + respaldo Sonnet 5.5 |
| T-193 | Assistant: auditoría final de seguridad con Opus (D-032) | backend, ui | qa-reviewer (Opus) | RNF02, RNF10, RN-14, RF08.13 | docs/modules/assistant/STATUS.md | DONE | 3c879e7; APROBADO (0 críticos, 0 altos); 3 medios y 7 bajos → T-204 y B5 al usuario |
| T-194 | Assistant: aviso de privacidad por versión en `/privacidad` y del primer uso | ui | frontend-dev + qa-reviewer | RNF10, D-055.10, D-056.9 | docs/modules/assistant/STATUS.md | DONE | dd1f276; QA: 11086 Vitest, 88 E2E; pendiente del asesor; cabecera de la política sin subir versión (D-B7) |
| T-195 | Assistant: migración `0015_assistant` (gustos, chat, evidencia del aviso, uso diario; sin extensión) | backend | backend-dev + qa-reviewer | RF08.08, RF08.11, RNF10 | docs/modules/assistant/STATUS.md | DONE | 72ab10c (commit conjunto T-195+T-197); QA: 4888 unitarias y 3666 de integración, 7 mutaciones muertas |
| T-196 | Assistant: purga programada (`systemd`), exclusión del chat en `backup.sh` y documentación | backend, despliegue | backend-dev + qa-reviewer | RF08.11, RNF10, D-011 | docs/modules/assistant/STATUS.md, deploy/, docs/setup.md | DONE | c56d7c6; D-059; copia y restauración probadas en BD temporal (chat vacío con estructura); pendiente: instalar en el servidor |
| T-197 | Assistant: almacenes SQL (gustos, chat, aviso, presupuesto) y script `purge_assistant` | backend | backend-dev + qa-reviewer | RF08.06, RF08.08, RF08.11, RF08.12 | docs/modules/assistant/STATUS.md | DONE | 72ab10c (commit conjunto T-195+T-197); QA: 4888 unitarias y 3666 de integración, 7 mutaciones muertas |
| T-198 | Assistant: UI «Mis gustos» y «retomar tu último chat» | ui | frontend-dev + qa-reviewer | RF08.06, RF08.11, RF08.12 | docs/modules/assistant/STATUS.md | DONE | 94e73af; QA: 11435 Vitest, E2E del panel y del aviso, 44 px |
| T-199 | Assistant: cargar el contenido oficial de «Cuidado de mi reloj» | backend, contenido | backend-dev (carga) + negocio (texto) | RF08.10, D-056.6 | docs/modules/assistant/STATUS.md, backend/src/valmont/modules/assistant/content/care_guide.es.json | DONE | 95aae6d; QA: 5416 unitarias, 475 de integración del asistente; guía disponible con 12 temas |
| T-200 | Pendientes técnicos: lectura única del carrito en `/checkout` y borrado del historial local del asistente al cerrar sesión | ui | claude-leader + qa-reviewer | RNF10, D-057 | docs/modules/assistant/STATUS.md | DONE | 3ae8018; módulo hoja `storage-keys.ts`; QA: 11355 Vitest, 199 E2E |
| T-201 | Assistant: endpoint de solo lectura de la guía de cuidado para el backoffice (D-058, E-A10) | backend | backend-dev + qa-reviewer | RF08.10, D-058 | docs/modules/assistant/STATUS.md | DONE | a5a32d9; QA: 41 pruebas del endpoint, 5450 unitarias; OpenAPI ajeno sin cambios; archivo de 0 bytes → invalid |
| T-202 | Assistant: página `/admin/asistente` con la guía vigente y su aprobación (D-058, E-A10) | ui | frontend-dev + qa-reviewer | RF08.10, D-058 | docs/modules/assistant/STATUS.md | DONE | f7166aa; QA: 11192 Vitest, E2E con stub y con T-201 real, axe; respuestas incoherentes → no disponible |
| T-203 | Política de privacidad versión 2026-11 (D-060) | ui | claude-leader + qa-reviewer | D-060 | docs/decisions.md | DONE | 7b5ff31; QA: 11485 Vitest, E2E legales |
| T-204 | Assistant: correcciones medias y bajas de la auditoría T-193 (M1, M2, B1, B3, B6, B7) | backend, ui | backend-dev + frontend-dev + qa-reviewer | T-193 | docs/modules/assistant/STATUS.md | DONE | ed43518; QA: 5839 unitarias, 3995 de integración, 11498 Vitest, 83 E2E |
| T-205 | Assistant: aviso versión 2 con el historial local (D-062) | ui, backend | claude-leader + qa-reviewer | D-062, R10 | docs/modules/assistant/STATUS.md | DONE | b6076a9; QA: 5704 unitarias, 522 de integración, 11487 Vitest, 283 E2E |
| T-206 | Estado de `docs/`: tablero de tareas y «Estado actual» de la planificación al día con git, los STATUS y D-049…D-063 | docs | claude-leader (+ subagente de documentación) | D-063 (D-F4) | docs/agents/tasks.md, docs/planning.md | DONE | Fase 7, primera tanda con T-209; solo documentación · `8b4851c`; «Estado actual» renovado de nuevo al cerrar `v1.0.0` (T-210) |
| T-207 | Regresión completa del MVP (backend, Vitest y E2E) y estabilización de las pruebas inestables | qa | qa-reviewer | D-063 (D-F4), RNF11 | backend/tests, frontend (pruebas) | DONE | 7f920fa + 43d1151 (pruebas), arreglos de producción en T-219 (e93dcf7). QA: 5848 unitarias, 4021 de integración, 13281 Vitest, E2E completo 2634 passed / 0 failed / 0 flaky (desktop+mobile), t208-perf 15 y t208-api-latency 9 en verde. Catálogo DEMO+VMT por API; intermitentes resueltos (UUID con dígitos en t098/t082, cruce t214↔t216, stock compartido con `helpers/stock-lock.ts`, esperas de navegación); no reproducidos y solo endurecidos: t169 teclado, comparar del asistente, N-7 (t127). Datos `QA-*` y `qa-t142-*` antiguos en la BD de dev sin borrar (decide el usuario) |
| T-208 | Accesibilidad global (WCAG 2.2 AA) y rendimiento (LCP, CLS, INP) con Playwright y la API de rendimiento del navegador, sin dependencias nuevas | qa, ui | qa-reviewer + frontend-lead | D-063 (D-F3, D-F4), RNF03, RNF07 | docs/design_ui/DESIGN.md §9 | DONE | 966f3a1; axe 0 violaciones en 28 páginas y widget; objetivos táctiles 24/44 px; LCP ≤ 1,75 s, CLS ≤ 0,006, INP ≤ 64 ms; API p95 ≤ 31 ms; suites de rendimiento fuera de la config E2E por defecto (`-c e2e/t208.config.ts`) |
| T-209 | Semilla opcional del catálogo realista (12 relojes, fotos del archivo de Figma «Valmont — Catálogo de pruebas»), solo para desarrollo y pruebas: se niega con `ENVIRONMENT=prod`, idempotente por SKU, no sustituye a `seed_dev` (las E2E usan DEMO-*) | backend, qa | backend-dev + qa-reviewer | D-063 (D-F2) | backend/scripts | DONE | 1e730f3; `uv run python -m valmont.scripts.seed_showcase`; QA: 19 pruebas de la semilla, 5848 unitarias, 4005 de integración |
| T-220 | Deploy: recojo en tienda y asistente configurables en `deploy/compose.yml` (ficha D-011 confirmada) | deploy, docs | claude-leader + qa-reviewer | D-011, T-017 | deploy/compose.yml | DONE | hueco hallado al redactar el runbook: el backend del stack no recibía `PICKUP_STORE_*` ni las variables del asistente · QA APROBADO en Docker aparte (`valmont-t220`, borrado): valores por defecto, clave falsa, `fake` bloqueado; `tests/deploy` 26 passed |
| T-221 | Identity: recuperación de contraseña, RF01.04 (`/recuperar`, `/nueva-contrasena`, enlace en el ingreso) | ui, identity | claude-leader + frontend-dev + qa-reviewer | D-068, RF01.04 | docs/modules/identity/SPEC.md §14 | DONE | v1.1.0 · a50b69e · QA APROBADO en la 2.ª ronda: 13566 Vitest y 267 E2E de auth; corregidos la enumeración por el 429 de intervalo y el tope de 72 bytes (también en el registro) |
| T-222 | Deploy: plantillas y asuntos de correo de Auth en español en el stack de lanzamiento | deploy | claude-leader + qa-reviewer | D-068.4, D-011 | deploy/compose.yml | DONE | a0353df · ficha D-011 confirmada; QA APROBADO en Docker aparte (`valmont-t222`, borrado): correos de registro y recuperación en español a través de Caddy, `:8090` sin publicar, 13 pruebas estáticas en `tests/deploy` |
| T-223 | CHANGELOG y etiqueta `v1.1.0` (el push lo hace el usuario) | docs, git | claude-leader | D-068 | CHANGELOG.md | DONE | recuperación de contraseña (T-221) y correos en español en producción (T-222) |
| T-224 | Deuda v1.1.1: `connect_timeout` de la BD, limpieza de Storage solo en carpetas de producto, registros sin duplicar ni healthcheck, `TMPDIR` con barras invertidas | backend, deploy | claude-leader + qa-reviewer | D-011 (punto 4, ficha confirmada) | backend/src/valmont/shared, deploy/scripts | DONE | v1.1.1 · 04ab598 · QA APROBADO: 5929 unitarias y 4021 de integración; copia y restauración reales con `TMPDIR` `C:\…` en stacks aparte (borrados): antes `restore.sh` fallaba con rc 2 |
| T-210 | CHANGELOG y etiqueta `v1.0.0` (el push lo hace el usuario) | docs, git | claude-leader | D-063 (D-F4) | CHANGELOG.md | DONE | `CHANGELOG.md` 1.0.0, `planning.md` al día y etiqueta anotada local `v1.0.0`; el push de `main` y de la etiqueta lo hace el usuario |
| T-211 | Backoffice: cliente de API y utilidades de inventario (`lib/api/admin-inventory.ts`, `lib/admin/*`) | ui | frontend-dev + qa-reviewer | RF09, D-064 | docs/modules/ui/STATUS.md §12 | DONE | 3eee54f; QA: 294 pruebas propias, 11789 en total, mutaciones muertas; validación de forma (decisión del Leader) |
| T-212 | Backoffice: `/admin/inventario` (lista, filtros, umbral) y entrada del menú | ui | frontend-dev + qa-reviewer | RF09, D-064 | docs/modules/ui/STATUS.md §12 | DONE | 8b4ae1e; QA: 53 E2E, axe 1440/375, sin desbordes a 320; arreglo de DataTable compartido |
| T-213 | Backoffice: cliente de API y utilidades de promociones (`lib/api/admin-promotions.ts`) | ui | frontend-dev + qa-reviewer | RF06, D-064 | docs/modules/ui/STATUS.md §12 | DONE | 2a70502; QA: 536 pruebas propias, mutaciones muertas; validación de forma y fechas de Lima estrictas |
| T-214 | Backoffice: `/admin/promociones` (lista) y entrada del menú; sustituye a T-054 en backoffice | ui | frontend-dev + qa-reviewer | RF06, D-064 | docs/modules/ui/STATUS.md §12 | DONE | 00ec478; QA: 49 E2E, a11y global (t208) con Inventario y Promociones; sustituye a T-054 en backoffice |
| T-215 | Backoffice: `/admin/inventario/[product_id]` (movimientos, registrar, confirmar merma; enlace H-B12) | ui | frontend-dev + qa-reviewer | RF09, D-064 | docs/modules/ui/STATUS.md §12 | DONE | 3e25887; QA: 47 E2E, a11y global 45, 13010 Vitest; H-B12 enlazada |
| T-216 | Backoffice: formulario de promoción (alta, edición, activar y desactivar) | ui | frontend-dev + qa-reviewer | RF06, D-064 | docs/modules/ui/STATUS.md §12 | DONE | 5562ce1; QA: 51 E2E, a11y global 46; tras guardar redirige a la lista `/admin/promociones?ok=…` (decisión del Leader) |
| T-217 | Promotions: la lectura tolera promociones de productos sin productos (`Promotion.restore`) | backend | backend-dev + qa-reviewer | RF06, D-064 | docs/modules/promotions/STATUS.md | DONE | 7a3bd16; QA: 5848 unitarias, 4021 de integración; activar o desactivar una vaciada sigue en 422; la FK es RESTRICT (solo se llega por SQL directo) |
| T-218 | Docs: aprobación del asesor legal del aviso v2 y de `/privacidad` (D-066) | docs | claude-leader | D-066 | docs/decisions.md | DONE | solo documentación y un comentario de `notice.ts`; sin cambio de texto ni de versión |
| T-219 | UI: el enlace «Saltar al contenido» con foco aparece bajo la barra del admin (≤ 1024 px) y `overflow-wrap: anywhere` en el nombre de la tarjeta | ui | claude-leader + qa-reviewer | T-207 (d, f), WCAG 2.4.11 | frontend/src | DONE | e93dcf7; QA: `t207-skip-link` 6 y `t207-long-name` 4 en verde, E2E completo sin fallos |
| T-225 | Backoffice Clientes y Auditoría (v1.2.0): SPEC, contratos PROPUESTOS y paquetes de backend (identity §15, audit §13, orders R22) | backend, docs | backend-lead | D-069, RF13.04, RF14.01 | docs/modules/identity/SPEC.md §15, docs/modules/audit/SPEC.md §13 | IN_REVIEW | solo documentación; el Leader plantea al usuario las decisiones P-IDENTITY-9 a 11 y P-AUDIT-3 a 5; el frontend lo planifica frontend-lead con otros IDs |
| T-225a | identity: migración `0016` (vista `app.auth_emails`, índice), directorio de clientes, `ActorDirectory` y auditoría `identity.customer_viewed` | backend | backend-dev + qa-reviewer | D-069, RF13.04, RF14.01 | docs/modules/identity/STATUS.md | DONE | e0609a5 · QA APROBADO (dos revisores): 5960 unitarias, 4361 de integración · READY al aprobarse P-IDENTITY-9 a 11 |
| T-225b | identity: rutas `GET /api/v1/identity/admin/customers` y `/{user_id}` | backend | backend-dev + qa-reviewer | D-069, RF13.02, RF13.04 | docs/modules/identity/STATUS.md | DONE | e0609a5 · QA APROBADO (dos revisores): 5960 unitarias, 4361 de integración · depende de T-225a; una línea en `main.py` |
| T-225c | orders: filtro `user_id` en `GET /orders/admin` (ORDERS-R22) | backend | backend-dev + qa-reviewer | D-069, RF13.03 | docs/modules/orders/STATUS.md | DONE | e0609a5 · QA APROBADO (dos revisores): 5960 unitarias, 4361 de integración · independiente; sin migración |
| T-225d | audit: lector del registro, casos de uso y migración `0017` (índices) | backend | backend-dev + qa-reviewer | D-069, RF14.01 | docs/modules/audit/STATUS.md | DONE | e0609a5 · QA APROBADO (dos revisores): 5960 unitarias, 4361 de integración · depende de T-225a; READY al aprobarse P-AUDIT-3 a 5 |
| T-225e | audit: rutas `GET /api/v1/audit/log`, `/log/{entry_id}` y `/filters` | backend | backend-dev + qa-reviewer | D-069, RF13.02, RF14.01 | docs/modules/audit/STATUS.md | DONE | e0609a5 · QA APROBADO (dos revisores): 5960 unitarias, 4361 de integración · depende de T-225d; una línea en `main.py` |
| T-225f | Verificación transversal de Clientes y Auditoría (seguridad a fondo, rendimiento, migraciones) | backend, qa | qa-reviewer | D-069, RNF10 | docs/modules/identity/STATUS.md | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · tras T-225a a T-225e |
| T-226a | ui: cliente de API `lib/api/admin-customers.ts` y `lib/api/admin-audit.ts` | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-226b | ui: menú del backoffice con Clientes y Auditoría activos (fuera «Pronto») | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-226c | ui: filtro `user_id` en `/admin/pedidos` y enlace «Ver cliente» en el pedido | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-226d | ui: `/admin/clientes` (búsqueda, rol, paginación, nº de pedidos) | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-226e | ui: `/admin/clientes/[user_id]` (perfil completo, aviso D-CL2, pedidos y actividad) | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-226f | ui: `/admin/auditoria` (filtros de fecha, acción, entidad y actor) | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-226g | ui: `/admin/auditoria/[entry_id]` (antes y después, actor o «Sistema») | ui | frontend-dev + qa-reviewer | D-069, D-070, D-071 | docs/modules/ui/STATUS.md §13 | DONE | b398a44 · QA APROBADO (modo B + T-225f): 14407 Vitest, E2E de admin, 31 mutaciones detectadas · plan en `docs/design_ui/VIEWS.md` §12.10 |
| T-227 | CHANGELOG y etiqueta `v1.2.0` (el push lo hace el usuario) | docs, git | claude-leader | D-069 | CHANGELOG.md | DONE | Clientes y Auditoría en el backoffice |
| T-228 | identity + ui: la ficha del cliente deja de mostrar y de recibir la fecha de nacimiento | backend, ui | claude-leader + qa-reviewer | D-072 | docs/modules/identity/SPEC.md §15 | DONE | 8465878 · QA APROBADO: 5998 unitarias, 4366 de integración, 14425 Vitest, 49 E2E de clientes, mutaciones detectadas · recomendación del asesor legal |
| T-229 | shared: BD caída → 503 `db_unavailable` | backend | claude-leader + qa-reviewer | D-072 | docs/modules.md §4.4 | DONE | 8465878 · QA APROBADO: 5998 unitarias, 4366 de integración, 14425 Vitest, 49 E2E de clientes, mutaciones detectadas · BACKLOG de T-224 |
| T-230 | CHANGELOG y etiqueta `v1.2.1` (el push lo hace el usuario) | docs, git | claude-leader | D-072 | CHANGELOG.md | DONE | sin fecha de nacimiento en la ficha y 503 con la BD caída |
| T-231 | CHANGELOG y etiqueta `v1.3.0` (el push lo hace el usuario) | docs, git | claude-leader | D-073 | CHANGELOG.md | DONE | resumen del panel en una sola llamada |
| T-232 | Evidencias de la entrega del MVP: dataset de demostración (18 relojes con imágenes de Figma), `seed.py`, `capture.mjs`, `docs/evidencias/` y `README.md` general | docs, scripts, ui | claude-leader + frontend-lead + backend-dev + frontend-dev + qa-reviewer | D-011 | docs/evidencias/README.md | DONE | stack `valmont-demo` sin túnel (decisión del propietario); migración 0001→0017 y copia cifrada verificadas; enlace de recuperación de `/ingresar` a 24 px · QA APROBADO: 6087 unitarias, 4385 de integración, 14400 Vitest, 2659 E2E; 1 E2E visual móvil con 0,016 px de diferencia (pasa contra main) |
| T-233 | assistant: presupuesto inferido de soles a céntimos (×100 antes de validar, prompt v4) y búsqueda con filtros en lugar de texto | backend | claude-leader + qa-reviewer | — | backend/src/valmont/modules/assistant/domain.py | DONE | encontrado al capturar la evidencia · QA APROBADO: 184 pruebas del área; con el código previo, 13 fallan (mutación) |
| T-234 | CHANGELOG y etiqueta `v1.3.1` (el push lo hace el usuario) | docs, git | claude-leader | — | CHANGELOG.md | DONE | evidencias del MVP, dataset de demostración y presupuesto del asistente |
| T-235 | ui: páginas de acceso sin desplazamiento y arte relojero animado con pausa | ui | frontend-dev + qa-reviewer | — | docs/design_ui/BRIEF.md §5 | DONE | 380c955 · QA APROBADO: t235 (46 casos), t127/t221/t128 175 passed, t143 ingreso y registro recapturados, axe y CLS ≤ 0,006, Vitest 14400; en móvil con errores no cabe (informativo) |
| T-236 | deploy: túnel rápido de Cloudflare (`tunnel.sh`, perfil `tunnel`, Caddy `:8081`) | deploy | claude-leader + qa-reviewer | D-074 | docs/deploy.md §C fila 15 | DONE | f84dc7a · QA APROBADO: navegador real por el túnel, `down` restaura, 22 pruebas nuevas en tests/deploy (mutación detectada) |
| T-237 | demo: descripciones de categorías, 5 cuentas invitado, carritos y conversaciones del asistente | scripts | backend-dev + qa-reviewer | D-074 | scripts/demo/README.md | DONE | 5d87b4d · QA APROBADO: 16 perfiles completos, 35 pedidos intactos, 5 conversaciones con tarjetas reales, 2.ª pasada sin cambios ni llamadas al modelo |
| T-238 | docs: ficha del pitch y diapositivas | docs | claude-leader | — | docs/presentacion/ | DONE | 3b3d9b2 · cifras verificadas en el repo y en la BD de la demo |
| T-239 | CHANGELOG y etiqueta `v1.4.0` (el push lo hace el usuario) | docs, git | claude-leader | D-074 | CHANGELOG.md | DONE | acceso pulido, túnel de demostración, datos completos y pitch |
| T-240 | docs: ficha en diapositivas del asistente de IA con código real (cómo está hecho, recomendación y patrones) | docs | claude-leader + qa-reviewer | — | docs/presentacion/asistente-ia.html | DONE | 19 diapositivas, extractos con ruta y línea; sin desbordes a 1920×1080 · QA APROBADO (fidelidad): 0 líneas inventadas ni cambios de lógica, 1 línea citada corregida (SqlBudget.record :351) y 5 recortes marcados |
