# Planificación — Valmont_E_Commerce

> Fuente canónica del plan maestro, la fase actual y el estado general.
> Tareas: [agents/tasks.md](agents/tasks.md) · Decisiones: [decisions.md](decisions.md) · Requisitos: [requirements.md](requirements.md).
> Vocabulario de estado: PROPUESTO · PLANIFICADO · EN DESARROLLO · IMPLEMENTADO · PROBADO · REVISADO · INTEGRADO · LISTO PARA ENTREGA.

## Estado actual (2026-11-29)

- **`main` en `41b4934`** (D-063, plan de la Fase 7). El push de los commits pendientes lo hace el usuario.
- **Fases 0 a 6 completadas:** los 11 módulos del backend integrados y verificados por QA, con migraciones 0001–0015; la tienda, la compra de punta a punta, el backoffice, los reportes y el asistente de IA integrados en `main`. Detalle por tarea en [agents/tasks.md](agents/tasks.md) y en los `docs/modules/*/STATUS.md`.
  - **Auditorías finales de seguridad con Opus (D-032):** orders (T-080 y fix T-085), payments (T-096 y fix T-099) y assistant (T-193; correcciones T-204, `ed43518`). Todas sin hallazgos críticos ni altos abiertos.
  - **Último recuento de QA (T-204):** 5839 unitarias, 3995 de integración y 11498 de Vitest, más las E2E de las tareas afectadas.
- **Fase 7 en curso (D-063):** primero T-206 (estado de `docs/`, IN_REVIEW) y T-209 (semilla del catálogo realista, IN_PROGRESS); después T-207 (regresión completa) en paralelo con T-208 (accesibilidad y rendimiento con Playwright).
- **Qué queda para el MVP:**
  - T-018h: dominio por variable de entorno (D-F1).
  - T-018g: copias de seguridad, con la ficha D-011.
  - T-017: runbook cerrado (§E de `docs/deploy.md`); la sección B y §E quedan 🧭 hasta probarlas en un equipo Linux.
  - T-210: CHANGELOG y etiqueta `v1.0.0`.
- **Pendiente de decisión del usuario (Fase 5) y BACKLOG:**
  - T-054: promociones en el backoffice. Sin diseño (H-B7), igual que el inventario.
  - Las secciones Clientes y Auditoría del backoffice, que aparecen como «Pronto» (D-049).
  - T-141: endpoint de resumen del panel.
- **Pendientes del usuario o de terceros:** el visto bueno del asesor sobre el aviso del asistente (T-194) y la instalación de la purga programada en el servidor (T-196).

## Ruta al MVP (desde 2026-11-26): dos pistas en paralelo

La interfaz no espera al backend completo: catalog, inventory e identity ya tienen API. Cada tarea termina con QA → commit → `main` → `scripts/review-up.sh` → revisión manual del usuario (D-034).

| Orden | Pista backend (backend-lead) | Pista frontend (frontend-lead) | Hito revisable en `main` |
|---|---|---|---|
| 1 | SPEC de promotions (T-050) → implementación (T-051…T-054) | T-110 brief desde Figma → T-111 vistas, matriz de reutilización, D-012 y D-014 | Brief y vistas aprobados |
| 2 | cart (T-055…T-064) | Sistema de diseño: tokens + componentes `ui/` | Catálogo de componentes |
| 3 | wishlist (T-065…T-069) | Inicio, listado con filtros y ficha de producto (API de catalog) | **Tienda navegable** (Fase 3) |
| 4 | orders (T-070…T-089) | Registro, sesión y perfil (identity); carrito y deseos | Cuenta y carrito |
| 5 | payments simulados (T-090…T-099) | Checkout, pago simulado y seguimiento | **Compra de punta a punta** (Fase 4) |
| 6 | reports y endurecimiento T-018 | Backoffice: productos, inventario, promociones, pedidos, reportes | **Backoffice** (Fase 5) |
| 7 | assistant (3 modos, herramientas autorizadas) | Interfaz del asistente | **Asistente** (Fase 6) |
| 8 | Regresión, seguridad (QA con Opus en orders, payments y assistant) | E2E con Playwright, a11y, rendimiento | **MVP listo** (Fase 7) |

Dentro de cada pista, el código (dev) y las pruebas (QA) del mismo paquete avanzan en paralelo (D-033).

## Fases

| Fase | Objetivo | Criterio de salida | Estado |
|---|---|---|---|
| 0 | Diagnóstico y preparación | Diagnóstico, `docs/` base, protocolos y plan coherentes con el repositorio | COMPLETADA |
| 1 | Fundamentos técnicos | Entornos funcionando: backend y frontend base, Supabase local, configuración por entorno, errores y logging, migraciones, auth decidida, puertas de calidad | COMPLETADA en backend y BD (2026-10-27); frontend: esqueleto hecho, D-012 y D-014 aprobadas (2026-11-26) |
| 2 | Dominio comercial y datos | Entidades, restricciones, estados y migraciones de identity, audit, catalog, inventory, cart, wishlist, orders y payments con pruebas de persistencia | COMPLETADA: backend de los 8 módulos integrado; cierre con la auditoría de payments T-096 y su fix T-099 (`8672a96`) |
| 3 | Experiencia de catálogo | Sistema visual desde Figma (D-031); inicio, catálogo, filtros, ficha y promociones con datos reales | COMPLETADA: hito «tienda navegable» con T-124 (`414be2f`) y correcciones visuales de D-044 (T-133…T-137) |
| 4 | Compra y cuenta | Registro, sesión, perfil, carrito con selección, deseos, pedido, entrega, pago simulado y seguimiento de punta a punta | COMPLETADA: E2E integral de la compra T-153 (`ce65b31`); ola 3 cerrada con T-155 (`6aee8a6`) |
| 5 | Administración | Backoffice protegido: productos, inventario, promociones, pedidos, clientes, auditoría y reportes | COMPLETADA para el alcance actual: pedidos y productos (T-142…T-149, cierre `e38ab9b`) y reportes (T-160…T-169, cierre `4837c4c`). Pendiente de decisión del usuario: promociones (T-054), inventario, Clientes y Auditoría en el backoffice |
| 6 | Asistente de IA | Tres modos con herramientas autorizadas, aislamiento de datos y evaluación de respuestas | COMPLETADA: T-180…T-205; evaluación real T-192 (D-061), auditoría con Opus T-193 y correcciones T-204 (`ed43518`) |
| 7 | Endurecimiento y entrega | Regresión, E2E, seguridad, rendimiento, accesibilidad y runbook; versión reproducible | EN CURSO (D-063): T-206 y T-209 → T-207 ∥ T-208 → T-018h, T-018g y T-017 → T-210 (`v1.0.0`) |

No se avanza a una fase dependiente sin sus fundamentos críticos.

## Orden de trabajo: backend y base de datos

| Orden | Tarea | Depende de | Paralelizable con |
|---|---|---|---|
| 1 | T-012 Credenciales fuera + git base | Que el usuario cierre VS Code | 2 (los docs ya están, T-013) |
| 2 | T-014 Docker Desktop → T-006 Supabase local | Puerta Docker (confirmación) | 3 |
| 3 | T-007 Base del backend (configuración, errores, logs) | T-012 | 2 |
| 4 | T-015 Capa de datos (SQLAlchemy + Alembic, esquema `app`) | T-006 | 5 |
| 5 | T-008 SPEC de identity → T-016 autenticación | Campos del perfil (pregunta) · T-015 | — |
| 6 | T-017 Ficha de lanzamiento `docs/deploy.md` | T-014…T-016 verificados | — |
| 7 | Fase 2: audit → catalog → inventory → promotions → cart → wishlist → orders → payments, con el hito M1 tras inventory | Fase 1 | Por módulos independientes |

T-009 (SPEC de catalog) se ejecuta dentro del ciclo de catalog de la Fase 2. Pista de frontend (en paralelo): Figma por MCP (D-031) → T-110 brief y T-111 vistas; T-010 (Kombai) se canceló.

## Estrategia de pruebas

| Nivel | Qué valida | Herramienta | Desde |
|---|---|---|---|
| Unitarias | Reglas de dominio, cálculos, transiciones de estado | pytest | Fase 1 |
| Integración | Adaptadores, BD, auth | pytest + BD de pruebas | Fase 2 |
| Contrato | OpenAPI ↔ cliente del frontend | snapshot de OpenAPI + tipos generados (pendiente) | Fase 2 |
| E2E | Flujos completos (prompt maestro §13.4) | Playwright (propuesto) | Fase 3 |
| Seguridad | Roles, aislamiento por usuario, inyección, prompt injection | pytest + revisión `qa-reviewer` | Fase 2 |

## Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| ~~Sin Docker: no hay Supabase local~~ (obsoleto: resuelto con T-014 y T-006, D-011 y D-034) | Bloquea la persistencia y la auth (Fase 1–2) | Resolver D-011; mientras tanto, trabajar en dominio puro y SPECs |
| Implementación fuera del sistema de diseño o de la arquitectura | Deuda visual y lógica en la UI | Figma por MCP (D-031), componentes `ui/` reutilizables, revisión de frontend-lead con `DESIGN.md` §9 y captura de Playwright frente al frame |
| Sin activos de marca oficiales | Identidad provisional | Tokens marcados como PROPUESTA en `DESIGN.md` hasta tener Figma |
| Contexto de agentes desbordado | Trabajo repetido o incoherente | Protocolo de contexto y traspaso ([agents/PROTOCOL.md](agents/PROTOCOL.md)) |
