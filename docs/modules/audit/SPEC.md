# audit — Especificación
> Estado: IMPLEMENTADO (T-021) · Requisitos: RF14.01, RF14.02 · Decisiones: D-010 · Dueño: backend · **AMPLIACIÓN T-225 (D-069, §13: lectura del registro en el backoffice) PROPUESTA, sin implementar** · Última actualización: 2026-11-29 backend-lead (T-225)

## 1. Problema y alcance

Las operaciones comerciales críticas deben dejar un rastro fiable de quién cambió qué, cuándo y de qué valor a qué valor (OE05).

- **Incluye:** la tabla `app.audit_log`, de solo inserción; el caso de uso para registrar una operación; el puerto que usan los demás módulos; la inmutabilidad impuesta en la propia BD.
- **No incluye:** la política de retención (P-AUDIT-1). La consulta del backoffice (UC-AUDIT-03) se especifica en la ampliación T-225 (§13), solo de lectura.

## 2. Actores y permisos

| Actor | Puede | No puede |
|---|---|---|
| Otros módulos (catalog, inventory, orders, payments, identity) | Registrar entradas dentro de su propia transacción | Leer, modificar ni borrar entradas |
| Administrador | Consultar el registro (§13) | Modificar ni borrar entradas |
| Nadie | — | `UPDATE`, `DELETE` o `TRUNCATE` sobre `app.audit_log` |

## 3. Casos de uso

| ID | Actor | Entrada | Resultado | Errores | RF |
|---|---|---|---|---|---|
| UC-AUDIT-01 | Otro módulo | `AuditEntry(action, entity_type, entity_id, actor_id?, actor_role?, before?, after?)` | Una fila en `app.audit_log` dentro de la misma transacción que la operación auditada | Entrada inválida → `ValueError` en el dominio | RF14.01 |
| UC-AUDIT-02 | Cualquiera, por SQL | `UPDATE`, `DELETE` o `TRUNCATE` sobre `app.audit_log` | Error de la BD; nada cambia | — | RF14.02 |
| UC-AUDIT-03 | Administrador | Filtros por entidad, acción y fechas | Listado paginado: ver §13 (UC-AUDIT-03 a 05) | 403 | RF14.01 |

## 4. Reglas de negocio

- **AUDIT-R1:** el registro comparte transacción con la operación auditada. Nunca hay una operación hecha sin rastro ni un rastro de algo que no ocurrió.
- **AUDIT-R2:** `before` y `after` guardan solo los campos que cambian. Nunca datos de tarjeta ni secretos; los datos personales solo si son el objeto del cambio (p. ej. el rol).
- **AUDIT-R3:** las acciones se nombran `<módulo>.<verbo_en_pasado>` (`^[a-z]+\.[a-z_]+$`), p. ej. `catalog.price_changed`, `inventory.stock_adjusted`, `orders.status_changed`, `payments.result_recorded`, `identity.role_changed`.
- **AUDIT-R4:** cada entrada guarda el `X-Request-ID` de la solicitud, para correlacionarla con los logs.
- **AUDIT-R5:** `actor_id` nulo significa "sistema" (p. ej. la expiración automática de pedidos, D-017).
- **AUDIT-R6:** al menos uno de `before` o `after` existe (alta: solo `after`; baja: solo `before`).

## 5. Modelo de dominio

- **AuditEntry** (inmutable): `action` (AUDIT-R3), `entity_type` (1–60 caracteres), `entity_id` (1–120 caracteres), `actor_id` (UUID opcional), `actor_role` (texto opcional), `before` y `after` (diccionarios opcionales, AUDIT-R6).

## 6. Persistencia

```
app.audit_log
  id           bigint       GENERATED ALWAYS AS IDENTITY  PK
  occurred_at  timestamptz  NOT NULL DEFAULT now()
  action       text         NOT NULL  CHECK (action ~ '^[a-z]+\.[a-z_]+$')
  entity_type  text         NOT NULL
  entity_id    text         NOT NULL
  actor_id     uuid         NULL
  actor_role   text         NULL
  request_id   text         NULL
  before       jsonb        NULL
  after        jsonb        NULL
  CHECK (before IS NOT NULL OR after IS NOT NULL)
  INDEX (entity_type, entity_id, occurred_at)
  INDEX (occurred_at)
```

- **Inmutabilidad:** una función `app.reject_audit_change()` con dos triggers: `BEFORE UPDATE OR DELETE FOR EACH ROW` y `BEFORE TRUNCATE FOR EACH STATEMENT`. Cualquier intento lanza una excepción.
- **Defensa adicional en producción (hito M1):** el rol `valmont_app` solo tendrá `INSERT` y `SELECT` sobre esta tabla.
- **Migración:** `0003`. El `downgrade` elimina triggers, función y tabla (solo para BD locales o de pruebas).

## 7. Contrato API

Sin endpoints de escritura. La consulta del administrador (UC-AUDIT-03 a 05) está en §13.6 (PROPUESTO).

## 8. Dependencias

- **Expone:** el puerto `AuditRecorder` (`modules/audit/application.py`, método `record(entry)`) y la dependencia `AuditRecorderDep` (`modules/audit/adapters/http.py`), que construye `SqlAuditRecorder` sobre la sesión de la solicitud (`SessionDep`).
- **Excepción documentada** en `docs/modules.md` §3: los routers de otros módulos importan `AuditRecorderDep`, y sus casos de uso reciben un `AuditRecorder`.
- **Consume:** `valmont.shared.logs.request_id_var` (AUDIT-R4).

## 9. Seguridad

- Inmutabilidad en la BD (triggers) y, en producción, por privilegios.
- Sin secretos ni datos de tarjeta (AUDIT-R2).
- El registro nunca se escribe en los logs de la aplicación.

## 10. Criterios de aceptación

- [x] CA-AUDIT-01 (UC-AUDIT-01; RF14.01): `record` inserta una fila con todos los campos, `occurred_at` del servidor y el `request_id` de la solicitud en curso.
- [x] CA-AUDIT-02 (AUDIT-R1): si la transacción que rodea al registro hace rollback, no queda ninguna fila.
- [x] CA-AUDIT-03 (UC-AUDIT-02; RF14.02): `UPDATE`, `DELETE` y `TRUNCATE` sobre `app.audit_log` fallan y no cambian nada.
- [x] CA-AUDIT-04 (AUDIT-R3, AUDIT-R6): una acción mal nombrada o sin `before` ni `after` se rechaza en el dominio, y también por los CHECK de la BD.
- [x] CA-AUDIT-05: `alembic check` limpio; bajar y subir la migración funciona (prueba de reversibilidad existente).

## 11. Plan de pruebas

- **Unitarias:** validación de `AuditEntry`.
- **Integración (`-m integration`):** inserción con `request_id`; rollback; inmutabilidad ante `UPDATE`, `DELETE` y `TRUNCATE`; CHECK de la BD saltándose el dominio.

## 12. Preguntas abiertas

| ID | Pregunta | Hipótesis conservadora | Decide |
|---|---|---|---|
| P-AUDIT-1 | ¿Cuánto tiempo se conserva el registro? | Indefinidamente durante el MVP; se define antes de producción junto con la política de datos personales (Ley 29733) | usuario |
| P-AUDIT-2 | ¿Qué filtros y columnas necesita el backoffice? | **Resuelta (D-069):** fechas, acción, entidad y actor, con el detalle de `before` y `after`; ver §13 | usuario |

## 13. Ampliación T-225: lectura del registro en el backoffice (RF14.01, RF14.02, D-069)

> Estado: APROBADO (D-069, D-070: P-AUDIT-3 = B, P-AUDIT-4 = B, P-AUDIT-5 = C). Solo lectura: el registro sigue siendo de solo inserción (RF14.02).

### 13.1 Alcance

- **Incluye:** listado paginado del registro con filtros por rango de fechas, acción, entidad y actor; detalle de una entrada con `before` y `after`; la lista de acciones y tipos de entidad para los filtros; el nombre o correo del actor de cada fila (AUDIT-R5); los índices que esas consultas necesitan.
- **No incluye:** exportar, editar, borrar ni anotar entradas; la política de retención (P-AUDIT-1); filtrar por «solo Sistema»; buscar dentro de `before` y `after`. Con esto se cierra UC-AUDIT-03 y se responde P-AUDIT-2 (D-069).

### 13.2 Casos de uso

| ID | Actor | Entrada | Resultado | Errores | RF |
|---|---|---|---|---|---|
| UC-AUDIT-03 | Admin | `GET /api/v1/audit/log?occurred_from&occurred_to&action&entity_type&entity_id&actor_id&actor_q&page&page_size` | Página de entradas, la más reciente primero, con el actor resuelto | 401, 403, 422 | RF14.01 |
| UC-AUDIT-04 | Admin | `GET /api/v1/audit/log/{entry_id}` | La entrada completa con `request_id`, `before` y `after` | 401, 403, 404, 422 | RF14.01 |
| UC-AUDIT-05 | Admin | `GET /api/v1/audit/filters` | Acciones y tipos de entidad que existen en el registro | 401, 403 | RF14.01 |

### 13.3 Reglas de negocio

- **AUDIT-R7 (solo lectura):** las tres rutas son `GET` y cuelgan de `require_admin` (RF13.02, RF14.02). No existe ruta de escritura, y `valmont_app` conserva solo `SELECT, INSERT` sobre `app.audit_log`; los triggers de inmutabilidad no cambian. Leer el registro **no** crea entradas (evita ruido y recursión; ver riesgo R-T225-2).
- **AUDIT-R8 (orden y paginación):** `occurred_at DESC, id DESC`. `page` 1–1000 y `page_size` 1–50 (20 por defecto); una página posterior a la última devuelve `items: []` con el `total` real. `total` es el recuento exacto con los mismos filtros (P-AUDIT-4).
- **AUDIT-R9 (filtros, todos opcionales y combinados con AND):**
  - `occurred_from` y `occurred_to`: fechas `YYYY-MM-DD` de `America/Lima`, ambas incluidas (D-015, como ORDERS-R17), entre 2000-01-01 y 2100-12-31; fuera de rango → 422; `from > to` da una página vacía.
  - `action`: valor exacto con la forma de AUDIT-R3, ≤ 80 caracteres; otra forma → 422.
  - `entity_type` (≤ 60) y `entity_id` (≤ 120): valores exactos, sin caracteres Cc, Cs o Cf (422). `entity_id` **exige** `entity_type` (422 `loc ["query","entity_id"]` si falta) para usar el índice `(entity_type, entity_id, occurred_at)`.
  - `actor_id`: UUID exacto.
  - `actor_q`: texto de 1 a 100 caracteres (mismas reglas que IDENTITY-R17) que se resuelve **en el servidor** por `ActorDirectory.find_ids` a los ids de los perfiles que coinciden por nombre o correo. Sin coincidencias → página vacía sin consultar el registro. Más de 50 coincidencias → 422 (`type` `too_many_matches`, «Afina la búsqueda del actor»), para no truncar en silencio. Con `actor_id` y `actor_q` a la vez se intersectan.
- **AUDIT-R10 (el actor):** `actor_id` nulo = «Sistema» (AUDIT-R5): la respuesta trae `actor: null` y es la interfaz la que escribe «Sistema». Con `actor_id` y perfil existente, `actor = {id, name, email}` (cada uno puede ser `null`). Con `actor_id` de un perfil que ya no existe, `actor = {id, name: null, email: null}`: nunca falla ni se oculta la fila. `actor_role` es el rol que se guardó al registrar, no el actual.
- **AUDIT-R11 (fidelidad y privacidad):** `before` y `after` se devuelven tal como se guardaron (AUDIT-R2 ya impide secretos y obliga a guardar solo lo que cambia); no se reescriben ni se filtran. El listado **no** los incluye. Todas las respuestas llevan `Cache-Control: no-store`, y el cuerpo de `before`/`after` nunca va a los logs.

### 13.4 Modelo de dominio y puertos (firmas públicas)

`audit/domain.py` (nuevo, dataclasses `frozen=True`; las lecturas no se validan, ya lo hizo `AuditEntry` al insertarlas):
```python
@dataclass(frozen=True)
class AuditSummary:
    id: int; occurred_at: datetime; action: str; entity_type: str; entity_id: str
    actor_id: UUID | None; actor_role: str | None

@dataclass(frozen=True)
class AuditRecord(AuditSummary):  # el detalle
    request_id: str | None; before: dict[str, Any] | None; after: dict[str, Any] | None

@dataclass(frozen=True)
class AuditActor:
    user_id: UUID; name: str | None; email: str | None

@dataclass(frozen=True)
class AuditItem:  # una fila resuelta; actor None = Sistema
    entry: AuditSummary  # AuditRecord en el detalle
    actor: AuditActor | None

class AuditEntryNotFound(Exception): ...
class TooManyActorMatches(Exception): ...
```
`audit/application.py` (se añaden; `AuditRecorder` no cambia):
```python
ACTOR_MATCH_LIMIT = 50

@dataclass(frozen=True)
class AuditListRequest:
    occurred_from: date | None; occurred_to: date | None
    action: str | None; entity_type: str | None; entity_id: str | None
    actor_id: UUID | None; actor_q: str | None
    page: int; page_size: int

@dataclass(frozen=True)
class AuditQuery:  # lo que recibe el lector; actor_ids: None = sin filtro, () = ninguno
    occurred_from: date | None; occurred_to: date | None
    action: str | None; entity_type: str | None; entity_id: str | None
    actor_ids: tuple[UUID, ...] | None
    page: int; page_size: int

@dataclass(frozen=True)
class AuditPage:
    items: tuple[AuditItem, ...]; total: int; page: int; page_size: int

@dataclass(frozen=True)
class AuditFilters:
    actions: tuple[str, ...]; entity_types: tuple[str, ...]   # ordenados, como mucho 200 de cada

class AuditReader(Protocol):
    def list(self, query: AuditQuery) -> tuple[tuple[AuditSummary, ...], int]: ...  # filas y total
    def get(self, entry_id: int) -> AuditRecord | None: ...
    def filters(self) -> AuditFilters: ...

class ActorLike(Protocol):  # lo satisface identity.ActorInfo; sin importar identity
    @property
    def user_id(self) -> UUID: ...
    @property
    def name(self) -> str | None: ...
    @property
    def email(self) -> str | None: ...

class ActorDirectory(Protocol):  # lo implementa identity.ActorDirectory (identity SPEC §15.4)
    def describe(self, user_ids: Collection[UUID]) -> Mapping[UUID, ActorLike]: ...
    def find_ids(self, term: str, limit: int) -> Sequence[UUID]: ...

class ListAuditLog:
    def __init__(self, reader: AuditReader, actors: ActorDirectory) -> None: ...
    def __call__(self, request: AuditListRequest) -> AuditPage: ...  # TooManyActorMatches

class GetAuditEntry:
    def __init__(self, reader: AuditReader, actors: ActorDirectory) -> None: ...
    def __call__(self, entry_id: int) -> AuditItem: ...  # AuditEntryNotFound

class ListAuditFilters:
    def __init__(self, reader: AuditReader) -> None: ...
    def __call__(self) -> AuditFilters: ...
```
`ListAuditLog` hace: resolver `actor_q`/`actor_id` en `actor_ids` (vacío → `AuditPage` vacío sin llamar a `reader.list`), `reader.list`, y **un solo** `actors.describe` con los `actor_id` distintos de la página. `audit/adapters/persistence.py` añade `SqlAuditReader(session)`; `audit/adapters/admin_http.py` (nuevo): router `prefix="/api/v1/audit"` con `Depends(require_admin)` por ruta y `get_actor_directory` de `identity/adapters/wiring.py` (excepción 7). Ninguna firma existente (`AuditEntry`, `AuditRecorder`, `AuditRecorderDep`) cambia.

### 13.5 Persistencia (migración `0017`, aditiva y reversible)

```
app.audit_log  (+)
  INDEX ix_audit_log_action_occurred_at (action, occurred_at DESC)
  INDEX ix_audit_log_actor_id_occurred_at (actor_id, occurred_at DESC) WHERE actor_id IS NOT NULL
```
- **Qué cubre cada consulta:** solo fechas → `ix_audit_log_occurred_at` (existente, recorrido inverso); entidad → `ix_audit_log_entity` (existente); acción → el índice nuevo; actor → el índice parcial. Filtros combinados: el planificador escoge el más selectivo y filtra el resto. El listado selecciona solo las columnas de `AuditSummary` (nunca `before` ni `after`).
- **Coste:** dos índices de b-tree sobre una tabla de solo inserción: cada inserción de auditoría escribe dos entradas más (microsegundos). Sin ellos, filtrar por acción o actor recorrería el índice de fechas entero.
- **`filters()`:** `SELECT DISTINCT action` y `SELECT DISTINCT entity_type`, con `LIMIT 200`, aprovechando el índice de acción y el de entidad. Tabla grande: leer solo el índice; si pasa del millón de filas, pasar a una tabla de acciones conocidas (`shortcut`).
- **Recuento exacto:** `count(*)` con los mismos filtros; con solo un rango de fechas es un recorrido de índice. `shortcut:` exacto hasta ~1 M de filas; después, tope (`LIMIT 10001`) con `total` marcado como aproximado, o paginación por cursor (P-AUDIT-4).
- **Migración:** `CREATE INDEX` ordinario dentro de la transacción de Alembic (la tabla es pequeña en el lanzamiento; con millones de filas habría que usar `CONCURRENTLY` fuera de transacción). Los triggers de inmutabilidad no se ven afectados (solo bloquean `UPDATE`, `DELETE` y `TRUNCATE`). `downgrade`: `DROP INDEX` de los dos. Los índices también se declaran en `AuditLogRow.__table_args__` (Alembic autogenera y `alembic check` queda limpio). Sin `GRANT` nuevo: `valmont_app` ya tiene `SELECT` sobre la tabla.
- **Lectura de actores:** a través de `ActorDirectory` (identity), que usa `app.profiles` y la vista `app.auth_emails` (identity SPEC §15.5): audit no lee tablas de otro módulo.

### 13.6 Contrato API (PROPUESTO)

Prefijo `/api/v1/audit`. Errores en el formato común y declarados en el OpenAPI (`ERROR_RESPONSES`): 401, 403, 404 (solo el detalle), 422, 503. Todas las respuestas llevan `Cache-Control: no-store`. Cambio **compatible** (rutas nuevas). `filters` se declara antes que `log/{entry_id}`.

| Método | Ruta | Auth | Request | Response | Errores |
|---|---|---|---|---|---|
| GET | `/log?occurred_from&occurred_to&action&entity_type&entity_id&actor_id&actor_q&page&page_size` | admin | filtros de AUDIT-R9; `page` 1–1000; `page_size` 1–50 (20) | 200 `AuditPageOut` | 401, 403, 422 |
| GET | `/log/{entry_id}` | admin | `entry_id` entero 1 a 2⁶³−1 | 200 `AuditDetailOut` | 401, 403, 404 `not_found`, 422 |
| GET | `/filters` | admin | — | 200 `AuditFiltersOut` | 401, 403 |

```jsonc
// AuditPageOut
{"items": [AuditItemOut], "total": 482, "page": 1, "page_size": 20}
// AuditItemOut
{"id": 9041, "occurred_at": "2026-11-29T15:02:11Z", "action": "orders.status_changed",
 "entity_type": "order", "entity_id": "6c0e…",
 "actor": {"id": "3f1c…", "name": "Laura Quispe", "email": "laura@valmont.pe"},   // null = Sistema
 "actor_role": "admin"}
// AuditDetailOut = AuditItemOut +
{"request_id": "b1f0…", "before": {"status": "pagado"}, "after": {"status": "en_preparacion"}}   // cada uno puede ser null
// AuditFiltersOut
{"actions": ["catalog.price_changed", "orders.status_changed"], "entity_types": ["order", "product"]}
```
- `id` es el identificador de la fila (entero). `before` y `after` son objetos JSON arbitrarios tal como se guardaron (el OpenAPI los declara `object | null`).
- Los 422 de filtros llevan `details` como el resto: `[{"loc": ["query", campo], "type", "msg"}]`; `type = too_many_matches` para `actor_q`.

### 13.7 Dependencias

- **Consume:** `ActorDirectory` de identity (`identity/adapters/wiring.py`), que a su vez usa la vista `app.auth_emails`; `require_admin` (excepción 1). Audit declara su propio puerto estructural: no importa `identity.application`, porque identity ya importa `audit.application` (un ciclo rompería la carga).
- **Expone:** los tres casos de uso de lectura a su router; `AuditRecorder` no cambia.
- **Orden de migraciones:** `0017` sigue a `0016` (identity); T-225d depende de T-225a.

### 13.8 Seguridad y privacidad (Ley 29733)

- **Autorización:** `require_admin` en las tres rutas (RF13.02); un cliente recibe 403 y sin token 401. El filtro `actor_id` o `actor_q` no da acceso a nada que el administrador no vea ya por el registro.
- **Datos personales en la lectura:** el registro puede contener, por AUDIT-R2, datos personales de quien es objeto del cambio (p. ej. el rol); el correo y el nombre del actor salen de identity, solo en la respuesta. No se registran en logs.
- **Solo lectura real:** sin `POST`, `PUT`, `PATCH` ni `DELETE`; 405 si se intenta. Ninguna consulta construye SQL por concatenación; los textos filtran por igualdad.
- **Abuso:** `page_size ≤ 50`, `page ≤ 1000` (máx. 50 000 filas visibles por consulta; para más, acotar por fechas), `actor_q` ≤ 50 coincidencias y `LIMIT 200` en `filters`.
- **Lectura no auditada (R-T225-2):** quien lee el registro no deja rastro propio (D-069 solo pide auditar el detalle de un cliente). Se puede añadir `audit.log_viewed` más adelante.

### 13.9 Criterios de aceptación

- [ ] **CA-AUDIT-06** (UC-AUDIT-03; RF14.01, R7, R8): con token de administrador el listado devuelve las entradas con `id`, `occurred_at`, `action`, `entity_type`, `entity_id`, `actor` y `actor_role`, de `occurred_at` descendente (empates por `id` descendente), y sin `before` ni `after`; cliente → 403; sin token → 401; `page_size=51`, `page=0` y `page=1001` → 422; una página posterior a la última → `items: []` con el `total` real; `no-store`.
- [ ] **CA-AUDIT-07** (R9, fechas): `occurred_from` y `occurred_to` incluyen el día completo de Lima (una entrada a las 23:59 del 27 en Lima, 04:59Z del 28, entra en el 27 y no en el 28; una a las 00:00 de Lima del 28 entra en el 28); fecha fuera de 2000–2100 o mal formada → 422; `from > to` → vacío.
- [ ] **CA-AUDIT-08** (R9, igualdad): `action` y `entity_type` filtran por valor exacto; `entity_id` con `entity_type` filtra una entidad; `entity_id` sin `entity_type` → 422; `action` con forma inválida → 422; caracteres Cc, Cs o Cf → 422; los filtros se combinan con AND y `total` cuenta lo filtrado.
- [ ] **CA-AUDIT-09** (R9, actor): `actor_id` devuelve solo las entradas de ese actor; `actor_q` por nombre sin tildes ni mayúsculas o por fragmento del correo devuelve las entradas de todos los perfiles que coinciden; sin coincidencias → `total: 0`; más de 50 coincidencias → 422 `too_many_matches`; `actor_id` y `actor_q` se intersectan.
- [ ] **CA-AUDIT-10** (R10): una entrada con `actor_id` nulo (p. ej. `orders.status_changed` por expiración) trae `actor: null`; con un perfil existente trae su nombre y correo; con el perfil borrado trae `actor = {id, name: null, email: null}` y `actor_role` guardado; la página resuelve a todos los actores con una sola consulta a `describe`.
- [ ] **CA-AUDIT-11** (UC-AUDIT-04; R11): el detalle devuelve `request_id`, `before` y `after` idénticos a lo insertado (también anidados y con valores `null`/ausentes); `entry_id` inexistente → 404 `not_found`; `0`, negativo, texto o mayor que 2⁶³−1 → 422; cliente → 403.
- [ ] **CA-AUDIT-12** (UC-AUDIT-05): `filters` devuelve las acciones y tipos de entidad distintos presentes, ordenados y con un máximo de 200; cliente → 403.
- [ ] **CA-AUDIT-13** (R7; UC-AUDIT-02): `POST`, `PUT`, `PATCH` y `DELETE` sobre `/api/v1/audit/**` → 405; tras leer, `app.audit_log` no tiene filas nuevas; los `UPDATE`, `DELETE` y `TRUNCATE` siguen fallando y `valmont_app` conserva solo `SELECT, INSERT` (`tests/test_app_role.py` sin cambios en esa tabla).
- [ ] **CA-AUDIT-14** (privacidad): ningún registro de log contiene `before`, `after`, nombres ni correos de una lectura; las tres rutas declaran sus errores en el OpenAPI.
- [ ] **CA-AUDIT-15** (migración `0017`): subir crea los dos índices; bajar a `0016` los quita; `alembic check` limpio; la prueba de inmutabilidad existente sigue pasando.
- [ ] **CA-AUDIT-16** (rendimiento): con 100 000 filas, el listado con solo fechas, con `action`, con `actor_id` y con `entity_type`+`entity_id` responde en menos de 300 ms y su plan usa un índice, no un escaneo secuencial de la tabla.

### 13.10 Plan de pruebas (las escribe qa-reviewer, D-033)

- **Unitarias:** `ListAuditLog` y `GetAuditEntry` con lector y directorio falsos (resolución de `actor_q` y `actor_id`; vacío sin llamar al lector; el límite de 50; una sola llamada a `describe`; Sistema y perfil borrado; `AuditEntryNotFound`).
- **HTTP:** CA-06 a CA-09, 11, 12 y 14 con `TestClient`, lector y directorio falsos y las dos clases de token; OpenAPI.
- **Integración (`-m integration`):** `SqlAuditReader` contra BD real (orden y desempate, fechas de Lima en los bordes, igualdades, `before`/`after` anidados, actor sin perfil); CA-10, 13, 15 y 16 (100 000 filas sembradas con `generate_series`; plan con `EXPLAIN`); recorrido completo con el `ActorDirectory` real de identity.
- **Seguridad:** cliente contra las tres rutas; ausencia de escritura (405); `before`/`after` fuera de los logs; que leer no inserta.
- **E2E manual (Leader, Supabase local):** cambiar un pedido de estado y abrir el detalle de un cliente, y ver ambas entradas en `/admin/auditoria` con su actor.

### 13.11 Decisiones técnicas por aprobar

| ID | Decisión | Opciones | Recomendada | Decide |
|---|---|---|---|---|
| P-AUDIT-3 | **Filtro por actor** (D-069 pide «actor»; el registro guarda un UUID) | A) Solo `actor_id` UUID: sencillo, pero el administrador tendría que pegar un identificador. B) `actor_q` por nombre o correo, resuelto en el servidor a ≤ 50 ids por `ActorDirectory`, además de `actor_id` (esta SPEC). C) Una lista de administradores para un selector: no cubre a los clientes, que también son actores (cancelan pedidos) y deja fuera al actor borrado. | **B** | usuario |
| P-AUDIT-4 | **Índices y recuento** | A) Sin índices nuevos: filtrar por acción o actor recorre el índice de fechas entero. B) Dos índices (acción y actor parcial) y recuento exacto (esta SPEC). C) B más `total` aproximado con tope (`LIMIT 10001`) desde el inicio. | **B**: coste de inserción mínimo y recuento exacto hasta ~1 M de filas; C si el registro crece más rápido de lo previsto. | backend-lead |
| P-AUDIT-5 | **Lista de acciones para el filtro** | A) Texto libre: el administrador debe conocer los nombres. B) Lista fija en el frontend: se desactualiza al añadir una acción en el backend. C) `GET /audit/filters` con los valores presentes en el registro (esta SPEC). | **C**: una consulta acotada y siempre al día. | backend-lead / frontend-lead |
