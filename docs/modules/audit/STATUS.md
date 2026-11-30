# audit — Estado
> Fase: 2 · Estado del módulo: DONE en backend · Última actualización: 2026-10-27 claude-leader

> **Frontend de Auditoría (T-226b, T-226f, T-226g; D-069):** los paquetes están en `docs/modules/ui/STATUS.md` §13 y el diseño en `docs/design_ui/VIEWS.md` §12.10. Consumen `GET /audit/log`, `/log/{entry_id}` y `/filters` (SPEC §13.6).

## Plan

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-020 | SPEC de audit | claude-leader | — | DONE |
| T-021 | `app.audit_log` de solo inserción, puerto `AuditRecorder` y `AuditRecorderDep` | backend-dev (revisa claude-leader) | T-015 | DONE |
| T-225d | audit backend: lector del registro, casos de uso de lectura y migración `0017` (índices) | backend-dev + qa-reviewer | T-225a; P-AUDIT-3 a 5 | BACKLOG (§13) |
| T-225e | audit backend: rutas `GET /api/v1/audit/log`, `/log/{entry_id}` y `/filters` | backend-dev + qa-reviewer | T-225d; contrato aprobado | BACKLOG (§13.6) |

IDs reservados del módulo: T-020–T-024 (libres: T-022–T-024). T-225a a T-225f: ampliación de lectura (D-069).

## Paquetes de tarea

### T-021 — Registro de auditoría de solo inserción
- Objetivo: cualquier módulo puede registrar una operación crítica en `app.audit_log` dentro de su propia transacción, y nadie puede modificar ni borrar el registro.
- Responsable: backend-dev (revisa claude-leader) · Módulo: audit · Requisitos: RF14.01, RF14.02 · Decisiones: D-010
- Leer: `docs/modules/audit/SPEC.md` (completa); `docs/modules.md` §3 y §4; `.claude/skills/backend-module-implementation/SKILL.md`; `.claude/skills/database-migration-review/SKILL.md`; como referencia de estilo y estructura, el módulo `backend/src/valmont/modules/identity/` y sus pruebas en `backend/tests/identity/`.
- Contratos aplicables: ninguno HTTP; el puerto `AuditRecorder` y la dependencia `AuditRecorderDep` de la SPEC §8.
- Dependencias: T-015 (hecha).
- Puede modificar: `backend/src/valmont/modules/audit/**` (nuevo: `__init__.py`, `domain.py`, `application.py`, `adapters/__init__.py`, `adapters/persistence.py`, `adapters/http.py` solo con la dependencia), `backend/migrations/env.py` (solo la línea de registro del módulo), `backend/migrations/versions/0003_*.py` (nuevo, `--rev-id 0003`), `backend/tests/audit/**` (nuevo, con `__init__.py`).
- Protegido: todo lo demás (`docs/**`, `shared/**`, otros módulos, `main.py`, `pyproject.toml`). Sin dependencias nuevas.
- Resultado esperado: `AuditEntry` con sus validaciones (dominio puro); puerto `AuditRecorder`; `SqlAuditRecorder(session)`, que inserta en la sesión recibida (sin commit propio) y toma el `request_id` de `valmont.shared.logs.request_id_var` (`None` si vale `"-"`); `AuditRecorderDep = Annotated[AuditRecorder, Depends(...)]` sobre `SessionDep`; migración `0003` con la tabla, los CHECK, los índices, la función y los dos triggers de la SPEC §6, revisada a mano (Alembic no autogenera triggers ni funciones: van con `op.execute`, y el `downgrade` los elimina en orden inverso).
- Criterios de aceptación: CA-AUDIT-01 a CA-AUDIT-05 de la SPEC §10.
- Pruebas obligatorias (desde `backend/`): `uv run ruff format --check .`, `uv run ruff check .`, `uv run pytest -q`, `uv run pytest -m integration -q`, la comprobación de capas (`grep -rnE "^(from|import) (fastapi|pydantic|sqlalchemy|httpx|supabase)" src/valmont/modules/*/domain* src/valmont/modules/*/application*` → vacío), `uv run alembic upgrade head` + `uv run alembic check` contra la BD de desarrollo.
- Seguridad: no registrar en logs el contenido de `before` y `after`; la prueba de inmutabilidad debe ejecutarse con el usuario de la conexión de pruebas. Corrección: en Supabase local `postgres` no es superusuario, sino propietario de la tabla; es el rol más fuerte disponible.
- Estado inicial: READY · IDs reservados: ninguno (tarea hoja)
- Escalar si: hace falta tocar `shared/`, añadir una dependencia, o el diseño del puerto no encaja con cómo lo usarán catalog e inventory.

### T-225d — audit backend: lector del registro, casos de uso y migración `0017`
- Objetivo: audit lista, filtra y detalla entradas con el actor resuelto, y los índices que esas consultas necesitan. Sin HTTP (T-225e).
- Responsable: backend-dev (pruebas: qa-reviewer en paralelo; revisan backend-lead y el Leader) · Módulo: audit · Requisitos: RF14.01, RF14.02 · Decisiones: D-069
- Leer: `docs/modules/audit/SPEC.md` §13 completa y §4–§6; `docs/modules/identity/SPEC.md` §15.4 (`ActorDirectory`); `backend/src/valmont/modules/audit/**`; `backend/migrations/versions/0003_audit_log.py` y `0014_reports_indexes.py` (estilo de migración de índices); `backend/src/valmont/modules/orders/adapters/persistence.py` (`_lima_midnight`, `list_all`, `_page`); skills `backend-module-implementation` y `database-migration-review`.
- Contratos aplicables: puertos de SPEC §13.4 (sin HTTP).
- Dependencias: T-225a (la migración `0016` y la firma de `ActorDirectory`); P-AUDIT-3 a 5 aprobadas.
- Puede modificar: `backend/src/valmont/modules/audit/domain.py`, `application.py`, `adapters/persistence.py` (`SqlAuditReader` y los dos `Index` en `AuditLogRow`); `backend/migrations/versions/0017_audit_read_indexes.py` (nuevo, `--rev-id 0017`, `down_revision = "0016"`).
- Protegido (no tocar): `AuditEntry`, `AuditRecorder`, `SqlAuditRecorder`, `AuditRecorderDep` (sin cambios de firma), `0003`, `shared/**`, `main.py`, el resto de módulos, `backend/tests/**`, `docs/**`, `frontend/**`.
- Resultado esperado:
  1. Dominio y casos de uso con las firmas de §13.4 (`AuditSummary`, `AuditRecord`, `AuditActor`, `AuditItem`, `AuditEntryNotFound`, `TooManyActorMatches`, `AuditListRequest`, `AuditQuery`, `AuditPage`, `AuditFilters`, `AuditReader`, `ActorLike`, `ActorDirectory`, `ListAuditLog`, `GetAuditEntry`, `ListAuditFilters`); `application.py` no importa `identity`.
  2. `SqlAuditReader`: condiciones de R9 (fechas de Lima inclusivas como `_lima_midnight`; igualdades; `actor_id = ANY(:ids)` o `IN`), orden `occurred_at DESC, id DESC`, `LIMIT/OFFSET`, `count(*)` con las mismas condiciones, listado **sin** `before`, `after` ni `request_id` (columnas explícitas), `get` por id, `filters` con `DISTINCT … ORDER BY … LIMIT 200`. `entry_id` mayor que 2⁶³−1 no llega a la BD.
  3. `0017`: los dos índices de §13.5 (el segundo con `postgresql_where=text("actor_id IS NOT NULL")`), declarados también en `AuditLogRow.__table_args__`; `downgrade` los elimina. Sin `GRANT`.
- Criterios de aceptación: CA-AUDIT-06 a 12 (parte de aplicación y persistencia), 13 (privilegios), 15 y 16 de SPEC §13.9.
- Firmas públicas: SPEC §13.4.
- Pruebas obligatorias (las escribe qa-reviewer): §13.10 (unitarias e integración); puertas: ruff x2, `pytest -q`, `pytest -m integration -q`, capas, `alembic upgrade head` + `alembic check`, subir/bajar/subir `0017`, y la prueba de inmutabilidad existente.
- Revisión manual: con T-225e.
- Seguridad: nunca SQL concatenado; `before` y `after` nunca a logs; el lector solo hace `SELECT`; `ActorDirectory` se recibe por puerto (sin `import identity`); `actor_q` con más de 50 coincidencias se rechaza, no se trunca.
- Estado inicial: BACKLOG (READY al aprobarse P-AUDIT-3 a 5 y con T-225a integrada o con sus firmas)
- Entrega: cambio preparado sin commit y mensaje propuesto: `feat(audit): lector del registro con filtros e índices de lectura (T-225d)`.
- IDs reservados: ninguno
- Escalar si: hay que tocar la tabla más allá de los índices, `shared/` o `AuditEntry`; la prueba de inmutabilidad falla tras los índices.

### T-225e — audit backend: rutas de lectura del registro
- Objetivo: `GET /api/v1/audit/log`, `/log/{entry_id}` y `/filters` con el contrato de SPEC §13.6, registradas en la aplicación.
- Responsable: backend-dev (pruebas: qa-reviewer en paralelo; revisan backend-lead y el Leader) · Módulo: audit · Requisitos: RF13.02, RF14.01, RF14.02 · Decisiones: D-069
- Leer: SPEC audit §13.2, §13.3, §13.6 y §13.8; `backend/src/valmont/modules/orders/adapters/admin_http.py` (rango de fechas `_MIN_DAY`/`_MAX_DAY`, `page`/`page_size`, validación de `q`); `backend/src/valmont/modules/identity/adapters/wiring.py`; `backend/src/valmont/main.py`; `shared/errors.py`.
- Contratos aplicables: SPEC §13.6 (PROPUESTO; sin aprobación nadie la implementa).
- Dependencias: T-225d y T-225a (`get_actor_directory`).
- Puede modificar: `backend/src/valmont/modules/audit/adapters/admin_http.py` (nuevo) y `backend/src/valmont/main.py` (**solo** `app.include_router(audit_admin_http.router)`; lo autoriza el Leader al lanzar el paquete).
- Protegido (no tocar): `audit/adapters/http.py` (`AuditRecorderDep`), el resto de `main.py`, `shared/**`, `backend/tests/**`, `docs/**`, `frontend/**`.
- Resultado esperado: router `prefix="/api/v1/audit"` con `Depends(require_admin)` por ruta; esquemas `AuditPageOut`, `AuditItemOut` (con `actor: AuditActorOut | None`), `AuditDetailOut`, `AuditFiltersOut`; `/filters` declarada antes de `/log/{entry_id}`; validaciones de R9 (`pattern` de `action`, `max_length`, `entity_id` sin `entity_type` → 422 con `loc ["query","entity_id"]`, caracteres no seguros, rango de fechas, `entry_id` entre 1 y 2⁶³−1); `TooManyActorMatches` → 422 `validation_error` con `type` `too_many_matches` y `loc ["query","actor_q"]`; `AuditEntryNotFound` → 404 `not_found`; `Cache-Control: no-store`; sin rutas de escritura.
- Criterios de aceptación: CA-AUDIT-06 a 09, 11, 12, 13 y 14 de SPEC §13.9.
- Firmas públicas: rutas y esquemas de §13.6; `router` en `audit/adapters/admin_http.py`.
- Pruebas obligatorias (qa-reviewer): HTTP, integración y seguridad de §13.10; puertas: ruff x2, `pytest -q`, `pytest -m integration -q`, capas, comprobación del OpenAPI de las tres rutas contra §13.6.
- Revisión manual (Leader, tras integrar): con `scripts/review-up.sh`, listar la auditoría como administrador (`?action=orders.status_changed`, `?actor_q=<nombre>`, rango de fechas), abrir una entrada y ver `before` y `after`, y comprobar el 403 con un cliente.
- Seguridad: R7, R9 y R11; ningún `before`/`after` en logs; leer no inserta.
- Estado inicial: BACKLOG
- Entrega: cambio preparado sin commit y mensaje propuesto: `feat(audit): rutas de lectura del registro (T-225e)`.
- IDs reservados: ninguno
- Escalar si: el contrato no cubre un caso; hace falta otro cambio en `main.py`.

## Traspasos

#### Traspaso T-021 — 2026-10-27 — backend-dev (revisado por claude-leader)
1. Estado final: DONE (aceptado por claude-leader).
2. Cambios: `AuditEntry` (dominio puro con AUDIT-R3 y AUDIT-R6); puerto `AuditRecorder`; `SqlAuditRecorder` (un INSERT en la sesión recibida, sin commit propio; `request_id` del contexto); `AuditRecorderDep` sobre `SessionDep`; migración `0003` (tabla, CHECK, índices, función y triggers de UPDATE/DELETE y TRUNCATE; `downgrade` en orden inverso). `JSONB(none_as_null=True)` para que `None` sea NULL de SQL y no burle el CHECK.
3. Pruebas (reejecutadas por el Leader): `ruff format --check` → 45 files already formatted · `ruff check` → All checks passed! · `pytest -q` → 147 passed · `pytest -m integration -q` → 22 passed · `alembic check` → No new upgrade operations detected. Integración: todos los campos y el `request_id`, rollback sin filas, UPDATE/DELETE/TRUNCATE rechazados, CHECK de la BD, bajada y subida pasando por `0003`.
4. No ejecutado: bajar y subir en la BD de desarrollo (borraría `app.profiles`; cubierto en `valmont_test`).
5. Riesgos: ver la sección siguiente.

## Discrepancias y riesgos

- El propietario de la tabla (en local, `postgres`) o un superusuario pueden desactivar los triggers (`ALTER TABLE … DISABLE TRIGGER`). La garantía completa llega en producción con el rol `valmont_app`, que no es propietario (hito M1).
- AUDIT-R1 depende de que los endpoints consumidores pidan la sesión con `SessionDep` (`docs/modules.md` §4.5).
- Un `entity_id` hecho solo de espacios pasa la validación (riesgo bajo: los consumidores pasan identificadores reales).
