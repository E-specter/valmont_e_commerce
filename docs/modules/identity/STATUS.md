# identity — Estado
> Fase: 1 (T-016) y ampliación T-113 (RF01.07) · Estado del módulo: DONE (backend integrado; el frontend consume el contrato desde T-126…T-129; ampliación T-113 aprobada en D-045 e implementada en T-138 y T-139; FK de perfiles en T-158) · Última actualización: 2026-11-29 claude-leader (T-206)

> **Frontend de Clientes (T-226a, T-226c, T-226d, T-226e; D-069):** los paquetes están en `docs/modules/ui/STATUS.md` §13 y el diseño en `docs/design_ui/VIEWS.md` §12.10. Consumen `GET /identity/admin/customers` y `/{user_id}` (SPEC §15.6).

## Plan

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-008 | SPEC de identity | claude-leader | D-009 | DONE (9e92a53; el frontend consume el contrato desde T-126…T-129) |
| T-016 | Verificación del JWT, `app.profiles`, `current_user` / `require_admin`, `GET` y `PATCH /me` | backend-dev + qa-reviewer | T-007, T-015 | DONE |
| T-113 | Ampliación de la SPEC: fecha de nacimiento y mayoría de edad para comprar (§13) | module-coordinator | D-041 (P-8), RF01.07 | DONE (D-045) |
| T-138 | identity backend: migración `0012`, dominio, `UpdateProfile`, `EnsureAdult`, `GET`/`PATCH /me` con `birth_date`, wiring | backend-dev + qa-reviewer | T-113 aprobada; P-IDENTITY-5 | DONE (026c5db) |
| T-139 | orders: exigir la mayoría de edad al crear el pedido (cambio mínimo) | backend-dev + qa-reviewer (revisión de seguridad a fondo) | T-138 (firmas; la integración exige T-138 integrada); P-IDENTITY-4, P-IDENTITY-8 | DONE (df42025) |
| T-158 | identity backend: migración `0013` (borrar perfiles sin usuario en Auth y FK `app.profiles.user_id → auth.users(id) ON DELETE CASCADE`) y 401 si el usuario ya no existe | backend-dev + qa-reviewer (en paralelo) | D-052.1 | DONE (9aeffcb) |
| T-225a | identity backend: migración `0016` (vista `app.auth_emails`, índice de perfiles), directorio de clientes, `ActorDirectory` y auditoría de la apertura | backend-dev + qa-reviewer | D-069; P-IDENTITY-9 a 11 | BACKLOG (§15) |
| T-225b | identity backend: rutas `GET /api/v1/identity/admin/customers` y `/{user_id}` | backend-dev + qa-reviewer | T-225a (firmas); contrato aprobado | BACKLOG (§15.6) |
| T-225f | Verificación transversal de Clientes y Auditoría (identity, orders, audit), con seguridad a fondo | qa-reviewer | T-225a a T-225e | BACKLOG |

## Paquetes de tarea

### T-016 — Autenticación y perfil (identity)
- Objetivo: cada solicitud protegida conoce `CurrentUser(user_id, role)` a partir del token de Supabase, y el cliente lee y edita su perfil (`GET` y `PATCH /api/v1/identity/me`).
- Responsable: backend-dev (revisan claude-leader y qa-reviewer) · Módulo: identity · Requisitos: RF01.05, RF01.06, RF11.02, RF13.01, RF13.02, RNF10 · Decisiones: D-009, D-010, D-015
- Leer: `docs/modules/identity/SPEC.md` (completa: es el contrato); `docs/modules.md` §3 (excepción de auth) y §4; `.claude/skills/backend-module-implementation/SKILL.md`; `.claude/skills/database-migration-review/SKILL.md`; `backend/src/valmont/shared/{config,errors,db}.py`; `backend/migrations/env.py`; `backend/tests/conftest.py`.
- Contratos aplicables: SPEC §7 (ProfileOut, ProfileUpdateIn, códigos `unauthenticated`/`forbidden`/`validation_error`) y formato de error de `modules.md` §4.4.
- Dependencias: T-007 y T-015 (hechas).
- Puede modificar: `backend/src/valmont/shared/auth.py` (nuevo), `backend/src/valmont/shared/money.py` (nuevo: `Money` = `{amount: int ≥ 0, currency: "PEN"}`, reutilizable por otros módulos), `backend/src/valmont/shared/config.py` (añadir `supabase_jwt_secret: SecretStr | None = None`), `backend/src/valmont/modules/__init__.py` y `backend/src/valmont/modules/identity/**` (nuevos), `backend/src/valmont/main.py` (registrar el router), `backend/migrations/env.py` (solo la línea de registro del módulo), `backend/migrations/versions/0002_*.py` (nuevo, `--rev-id 0002`), `backend/tests/**`, `backend/pyproject.toml` + `backend/uv.lock` (solo `uv add pyjwt`).
- Protegido: `docs/**`, `frontend/**`, `supabase/**`, `.claude/**`, `backend/.env` (no leas ni imprimas el secreto real).
- Resultado esperado:
  1. `shared/auth.py`: `verify_token(token) -> TokenClaims(user_id: UUID, email: str | None)` con PyJWT: `algorithms=["HS256"]` (solo ese), `audience="authenticated"`, `options={"require": ["exp", "sub"]}`; `sub` debe ser un UUID válido; cualquier fallo → `AppError("unauthenticated", …, 401)` con la cabecera `WWW-Authenticate: Bearer`. El secreto viene de `Settings.supabase_jwt_secret`; si falta, error de configuración (500, sin revelar el motivo al cliente). El `role` del token de Supabase (`authenticated`) **no** es el rol de la app.
  2. `modules/identity/domain.py`: `Profile`, `Preferences` (invariante `budget_min ≤ budget_max`), `Role` (`customer` | `admin`), normalización de `full_name` (1–120, sin espacios sobrantes) y `phone` (`^\+?[0-9]{6,15}$` tras quitar espacios). Python puro.
  3. `modules/identity/application.py`: puerto `ProfileRepository` (Protocol) y casos de uso `EnsureProfile` (idempotente) y `UpdateProfile` (solo los campos enviados; `preferences` se reemplaza completo; `accept_privacy_version` fija `privacy_version` y `privacy_accepted_at` con la hora del servidor).
  4. `modules/identity/adapters/persistence.py`: `ProfileRow(Base)` = `app.profiles` exactamente como la SPEC §6 (CHECK de rol y de `jsonb_typeof`, defaults de servidor); creación con `INSERT … ON CONFLICT (user_id) DO NOTHING` + lectura (nunca "comprobar y luego insertar").
  5. `modules/identity/adapters/http.py`: `current_user` (cabecera `Authorization: Bearer` → `verify_token` → `EnsureProfile` → `CurrentUser`), `require_admin` (403 `forbidden`), router `/api/v1/identity` con `GET /me` y `PATCH /me`; esquemas Pydantic con `extra="forbid"` en la entrada (un `role` o `user_id` en el cuerpo → 422); salida con dinero en el formato `Money` y fechas ISO 8601 UTC. La sesión, siempre con `SessionDep`.
  6. Migración `0002` generada con `uv run alembic revision --autogenerate --rev-id 0002 -m "identity profiles"` y revisada a mano (CHECK, defaults y downgrade que borra la tabla).
- Criterios de aceptación: CA-IDENTITY-01 a CA-IDENTITY-05 de la SPEC §10 (el 06 E2E lo ejecuta el Leader con Supabase real). Además: tokens firmados con otro secreto, con `alg` distinto de HS256 (p. ej. `none`), caducados, con `aud` incorrecto o sin `sub` → 401; dos llamadas a `GET /me` con el mismo token → una sola fila en `app.profiles`.
- Pruebas obligatorias (desde `backend/`): `uv run ruff format --check .`, `uv run ruff check .`, `uv run pytest -q`, `uv run pytest -m integration -q`, la comprobación de capas de la skill de puertas (`grep … src/valmont/modules/*/domain* src/valmont/modules/*/application*` vacía), `uv run alembic upgrade head` + `uv run alembic check` contra la BD de desarrollo, y `downgrade` a `0001` + `upgrade head` sobre `valmont_test` (la prueba de reversibilidad existente). Los tokens de prueba se fabrican con PyJWT y un secreto de prueba; `get_settings` está cacheado (`cache_clear` o `dependency_overrides` en las pruebas).
- Seguridad: no registrar tokens, cabeceras de autorización ni cuerpos; el `user_id` sale solo del token; mensajes 401 genéricos (no revelar si falló la firma o la caducidad).
- Estado inicial: READY · IDs reservados: ninguno (tarea hoja)
- Escalar si: el contrato de la SPEC no cubre un caso, hace falta otra dependencia, o algo exige tocar el esquema `auth` de Supabase.

### T-113 — Ampliación de la SPEC de identity: fecha de nacimiento y mayoría de edad
- Objetivo: `SPEC.md` §13 cerrada y aprobada, con las preguntas de negocio resueltas por el usuario.
- Responsable: module-coordinator · Módulo: identity · Requisitos: RF01.07 · Decisiones: D-041 (P-8), D-015
- Leer: `docs/decisions.md` D-041 punto 8; `SPEC.md` §13; orders SPEC §3 (UC-ORDERS-01) y §4 (R8, R9, R18); `docs/modules/ui/STATUS.md` T-128, T-131 y T-126.
- Estado: **IN_REVIEW**. Falta: aprobación del contrato (backend-lead y frontend-lead), respuestas del usuario a P-IDENTITY-4…8 (SPEC §13.12) y la actualización de los documentos ajenos listados en "Discrepancias y riesgos" (los hace el Leader).

### T-138 — identity backend: fecha de nacimiento y `EnsureAdult`
- Objetivo: el perfil guarda `birth_date` (migración `0012`), `GET` y `PATCH /me` la exponen con las reglas R6–R12 y orders puede pedir `EnsureAdult`.
- Responsable: backend-dev (pruebas: qa-reviewer; revisan backend-lead y el Leader) · Módulo: identity · Requisitos: RF01.07, RNF10 · Decisiones: D-041 (P-8)
- Leer: `docs/modules/identity/SPEC.md` §13 completa (es el contrato) y §5–§7; `backend/src/valmont/modules/identity/**`; `backend/migrations/versions/0002_identity_profiles.py` y `0011_payments.py` (estilo de migración); `.claude/skills/backend-module-implementation/SKILL.md` y `database-migration-review/SKILL.md`; `backend/src/valmont/modules/orders/adapters/wiring.py` (patrón del proveedor).
- Contratos aplicables: SPEC §13.7 (ProfileOut, ProfileUpdateIn, 409 `birth_date_locked`, 422 `birth_date_future` / `birth_date_too_old`).
- Dependencias: T-113 aprobada; P-IDENTITY-5 (si el usuario no elige B, se retira `set_birth_date_if_unset` y `BirthDateLocked`, y el resto no cambia).
- Puede modificar: `backend/src/valmont/modules/identity/domain.py`, `application.py`, `adapters/http.py`, `adapters/persistence.py`, `adapters/wiring.py` (nuevo); `backend/migrations/versions/0012_profile_birth_date.py` (nuevo).
- Protegido (no tocar): `backend/src/valmont/modules/orders/**` (T-139), `shared/**`, `main.py`, `migrations/env.py` (el módulo ya está registrado), `backend/tests/**` (solo qa-reviewer), `docs/**`, `frontend/**`, `supabase/**`.
- Resultado esperado y **firmas públicas** (QA escribe las pruebas contra ellas; no se cambian sin escalar):
  - `identity/domain.py`:
    ```python
    MAJORITY_AGE: Final = 18
    MAX_AGE_YEARS: Final = 120
    MIN_BIRTH_DATE: Final = date(1900, 1, 1)

    class BirthDateInvalid(ProfileError):
        reason: Literal["future", "too_old"]
        def __init__(self, reason: Literal["future", "too_old"]) -> None: ...
    class BirthDateLocked(Exception): ...
    class AgeRequirementError(Exception): ...        # sin fecha ni edad en el mensaje ni en los atributos
    class BirthDateRequired(AgeRequirementError): ...
    class Underage(AgeRequirementError): ...

    def lima_today(now: datetime) -> date: ...        # (now UTC − 5 h).date(); ValueError si `now` no tiene zona horaria
    def parse_birth_date(value: str) -> date: ...      # R6: regex ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ + calendario real; ProfileError si no
    def age_on(birth_date: date, today: date) -> int: ...  # años cumplidos (R8); 29-feb cumple el 1-mar
    def check_birth_date_range(birth_date: date, today: date) -> None: ...  # BirthDateInvalid("future") si > today; ("too_old") si age_on > MAX_AGE_YEARS; también si < MIN_BIRTH_DATE (too_old)
    def is_adult(birth_date: date, today: date) -> bool: ...  # age_on(...) >= MAJORITY_AGE
    # Profile gana: birth_date: date | None = None   (último campo, con valor por defecto)
    ```
  - `identity/application.py`:
    ```python
    class ProfileRepository(Protocol):          # + un método; los demás no cambian
        def set_birth_date_if_unset(self, user_id: UUID, birth_date: date) -> bool: ...
        # True si escribió (la columna era NULL); False si ya había un valor. Atómico (UPDATE … WHERE birth_date IS NULL).
    class ProfileChanges(TypedDict, total=False):   # + birth_date: date
    class UpdateProfile:                         # constructor y llamada sin cambios de firma
        def __init__(self, repo: ProfileRepository, clock: Callable[[], datetime] = ...) -> None: ...
        def __call__(self, user_id: UUID, changes: ProfileChanges) -> Profile: ...
        # Si "birth_date" in changes, PRIMERO: today = lima_today(clock()); check_birth_date_range (BirthDateInvalid);
        # set_birth_date_if_unset → si False y repo.get(user_id).birth_date != valor → BirthDateLocked (igual → sigue).
        # Después, el resto de campos como hoy. Si solo venía birth_date, devuelve repo.get(user_id).
    class EnsureAdult:
        def __init__(self, repo: ProfileRepository) -> None: ...
        def __call__(self, user_id: UUID, now: datetime) -> None: ...
        # repo.get(user_id).birth_date is None → BirthDateRequired; not is_adult(fecha, lima_today(now)) → Underage. No devuelve nada.
    __all__ = [..., "BirthDateRequired", "Underage", "EnsureAdult"]   # reexportación para orders
    ```
  - `identity/adapters/persistence.py`: `ProfileRow.birth_date: Mapped[date | None] = mapped_column(Date)` y `CheckConstraint("birth_date >= DATE '1900-01-01'", name="birth_date_range")`; `_to_domain` copia `birth_date`; `SqlProfileRepository.set_birth_date_if_unset(self, user_id: UUID, birth_date: date) -> bool` (`update(ProfileRow).where(user_id == …, birth_date IS NULL).values(birth_date=…, updated_at=func.now())`, `rowcount == 1`). `update()` no recibe `birth_date`.
  - `identity/adapters/wiring.py` (nuevo; no importa `identity.adapters.http`): `def get_ensure_adult(session: SessionDep) -> EnsureAdult` (con `SqlProfileRepository(session)`: la misma transacción de la solicitud).
  - `identity/adapters/http.py`:
    - `ProfileUpdateIn.birth_date`: opcional, no nulo (null → 422, mismo patrón que `preferences`), `str` validado con `parse_birth_date`.
    - `ProfileOut.birth_date: date | None` (JSON `YYYY-MM-DD`); `from_domain` la copia.
    - `get_me` y `update_me` reciben `response: Response` y fijan `Cache-Control: no-store`.
    - `update_me` traduce `BirthDateInvalid` → `AppError("validation_error", "Datos de entrada no válidos.", 422, [{"loc": ["body", "birth_date"], "type": "birth_date_future" | "birth_date_too_old", "msg": <texto fijo sin el valor>}])` y `BirthDateLocked` → `AppError("birth_date_locked", "La fecha de nacimiento ya está registrada y no se puede cambiar.", 409)`. El OpenAPI de `PATCH /me` declara además del 422 un 409 local: `{409: {"model": ErrorOut, "description": "`birth_date_locked`: la fecha ya está registrada."}}` (`ERROR_RESPONSES` de `shared/errors.py` no trae 409 y ese archivo está protegido).
  - `backend/migrations/versions/0012_profile_birth_date.py` (`--rev-id 0012`, `down_revision = "0011"`): `upgrade` = `op.add_column("profiles", sa.Column("birth_date", sa.Date(), nullable=True), schema="app")` + `op.create_check_constraint(op.f("ck_profiles_birth_date_range"), "profiles", "birth_date >= DATE '1900-01-01'", schema="app")`; `downgrade` = quita el `CHECK` y la columna. Generada con `alembic revision --autogenerate` y revisada a mano; `alembic check` sin diferencias.
- Criterios de aceptación: SPEC §13.10, CA-IDENTITY-07 a CA-IDENTITY-14, CA-IDENTITY-17 y CA-IDENTITY-18.
- Pruebas obligatorias (las escribe y ejecuta qa-reviewer, D-033): las de SPEC §13.11 (unitarias de dominio y aplicación, HTTP, integración, migración y seguridad); puertas: `uv run ruff format --check .`, `uv run ruff check .`, `uv run pytest -q`, `uv run pytest -m integration -q`, comprobación de capas de la skill de puertas, `uv run alembic upgrade head` + `uv run alembic check`, `downgrade` a `0011` + `upgrade head` sobre `valmont_test`, `tests/test_app_role.py`.
- Seguridad: la fecha no se registra en logs ni en errores (ni la edad), el `msg` de 422 no repite el valor, nada en la auditoría, `Cache-Control: no-store`, la identidad solo sale del token. La migración de `downgrade` destruye datos: no se ejecuta en un entorno con clientes reales sin copia y aprobación del usuario.
- Revisión manual (el usuario, tras integrar): en http://localhost:8000/docs, con "Authorize" y el token de una cuenta de prueba, `PATCH /api/v1/identity/me` con `{"birth_date": "1990-05-17"}` → 200; repetirlo con `"1991-01-01"` → 409 `birth_date_locked`; con `"2999-01-01"` → 422.
- Estado inicial: **BLOCKED** (aprobación del contrato y P-IDENTITY-5). READY en cuanto el usuario confirme la opción B (recomendada) y backend-lead y frontend-lead aprueben.
- Entrega: cambio preparado sin commit (`git add <rutas>`) y mensaje propuesto: `feat(identity): fecha de nacimiento en el perfil y EnsureAdult (T-138)`.
- IDs reservados: ninguno. (T-138 y T-139 salen del bloque T-138/T-139 que `ui/STATUS.md` deja libre y que ningún documento usa; el Leader debe confirmarlo o dar otro rango.)
- Escalar si: orders o payments necesitan leer la fecha (se pide un caso de uso, nunca la columna); el usuario elige otra opción en P-IDENTITY-5; hace falta tocar `shared/` o `env.py`.

### T-139 — orders: exigir la mayoría de edad al crear el pedido (cambio mínimo)
- Objetivo: `POST /api/v1/orders` rechaza con 409 `birth_date_required` o `underage` antes de tocar el carrito o el stock; el resto del comportamiento no cambia.
- Responsable: backend-dev (pruebas: qa-reviewer, **revisión de seguridad a fondo**: orders está auditado) · Módulo: orders (consume identity) · Requisitos: RF01.07, RF04.01 · Decisiones: D-041 (P-8), D-040
- Leer: `docs/modules/identity/SPEC.md` §13.7–§13.8 y §13.10 (CA-IDENTITY-15 y 16); `docs/modules/orders/SPEC.md` §3 (UC-ORDERS-01), R4, R8, R9; `backend/src/valmont/modules/orders/application.py` (`CreateOrder`) y `adapters/http.py` (`get_create_order`, `_translated`, `_CONFLICT`).
- Contratos aplicables: SPEC identity §13.7 (errores 409 de orders). El resto del contrato de orders no cambia.
- Dependencias: T-138 (las firmas de `EnsureAdult`, `BirthDateRequired`, `Underage` y `get_ensure_adult` ya están cerradas arriba; el desarrollo puede ir en paralelo, la integración exige T-138 integrada); P-IDENTITY-4 opción A y P-IDENTITY-8 opción A.
- Puede modificar: `backend/src/valmont/modules/orders/application.py` (solo `CreateOrder`: un parámetro y una llamada; y los imports), `backend/src/valmont/modules/orders/adapters/http.py` (solo `get_create_order`, `_translated`, la documentación y ejemplos de `_CONFLICT`).
- Protegido: `orders/domain.py`, `orders/adapters/persistence.py`, `orders/adapters/wiring.py`, `orders/adapters/admin_http.py`, payments, `identity/**` (T-138), `backend/tests/**`, `docs/**`.
- Resultado esperado y **firmas públicas**:
  ```python
  # orders/application.py
  from valmont.modules.identity.application import BirthDateRequired, EnsureAdult, Underage
  class CreateOrder:
      def __init__(self, orders, prepare, remove, reserve, pickup_store, clock, audit,
                   adult: EnsureAdult) -> None: ...        # `adult`, ÚLTIMO parámetro y obligatorio (sin valor por defecto)
      def __call__(self, user_id: UUID, idempotency_key: str, delivery: DeliveryDetails) -> CreatedOrder: ...
      # Orden: now = clock.now(); find_by_key (repetición → 200 SIN comprobar edad);
      #        self._adult(user_id, now); PickupUnavailable; PrepareCheckout; … (sin más cambios)
  # orders/adapters/http.py
  def get_create_order(..., audit: AuditRecorderDep, adult: Annotated[EnsureAdult, Depends(get_ensure_adult)]) -> CreateOrder
  # get_ensure_adult: valmont.modules.identity.adapters.wiring
  # _translated(): BirthDateRequired → AppError("birth_date_required", "Indica tu fecha de nacimiento para comprar.", 409)
  #                Underage        → AppError("underage", "Debes tener 18 años cumplidos para comprar.", 409)   # details = None
  ```
  Ni la fecha ni la edad aparecen en la respuesta, el log ni la auditoría. El OpenAPI de `POST /orders` lista los dos códigos en la descripción y los ejemplos del 409.
- Criterios de aceptación: SPEC identity §13.10, CA-IDENTITY-15 y CA-IDENTITY-16; ninguna prueba existente de orders cambia de expectativa.
- Pruebas obligatorias (qa-reviewer): las de §13.11 para orders (sin fecha, menor, adulto; sin reserva ni pedido ni carrito modificado ni auditoría en los 409; menor con carrito vacío y con `pickup` sin boutique; repetición de clave sin invocar `EnsureAdult`; `CreateOrder` con `EnsureAdult` real y falso); los constructores de `CreateOrder` en `tests/orders/` (helpers, `test_create_order_concurrency.py`, `test_journey.py`) reciben el parámetro nuevo; puertas completas, ya que orders está auditado (`ruff format --check`, `ruff check`, `pytest -q`, `pytest -m integration -q`, capas).
- Seguridad: revisión de qa-reviewer a fondo (aislamiento, errores sin datos, orden de comprobaciones, sin efecto en R4 ni en la idempotencia R8).
- Revisión manual (el usuario): con una cuenta de prueba sin fecha, `POST /api/v1/orders` con carrito válido → 409 `birth_date_required`; tras `PATCH /me` con una fecha de adulto → 201; con una fecha de menor (otra cuenta) → 409 `underage`.
- Estado inicial: **BLOCKED** (T-138 y decisiones). READY cuando T-138 esté aprobada o sus firmas confirmadas.
- Entrega: cambio preparado sin commit y mensaje propuesto: `feat(orders): exigir 18 años cumplidos al crear el pedido (T-139)`.
- IDs reservados: ninguno.
- Escalar si: el cambio exige tocar el dominio o la persistencia de orders, o rompe una prueba existente de forma que no sea el constructor nuevo; el usuario elige comprobar también al pagar (P-IDENTITY-8 B: sería otra tarea en payments).

### T-158 — identity backend: FK de perfiles hacia `auth.users` y limpieza de huérfanos
- Objetivo: `app.profiles.user_id` referencia `auth.users(id)` con `ON DELETE CASCADE`, tras borrar los perfiles que ya no tienen usuario en Auth. Borrar un usuario de Auth arrastra su perfil, su carrito y su lista de deseos; con pedidos o intentos de pago el borrado de Auth se rechaza (`RESTRICT` de `orders` y `payment_attempts`, sin cambios).
- Responsable: backend-dev (pruebas: qa-reviewer, en paralelo con el mismo paquete; revisan backend-lead y el Leader) · Módulo: identity · Requisitos: RF01.05, RNF10 (integridad y privacidad de la cuenta) · Decisiones: D-052.1 (APROBADA: la limpieza destructiva queda aprobada para los huérfanos de la BD local), N-19 de `docs/modules/ui/STATUS.md`.
- Leer: `docs/decisions.md` D-052; `docs/modules/identity/SPEC.md` §6 y §13.7; `backend/migrations/versions/0002_identity_profiles.py`, `0008_cart.py`, `0010_orders.py` y `0011_payments.py` (las FK hacia `profiles` y su `ON DELETE`); `backend/src/valmont/modules/identity/adapters/{persistence,http}.py`, `domain.py`, `application.py` (`EnsureProfile`); `backend/src/valmont/shared/db.py` (convención de nombres); `backend/src/valmont/modules/cart/adapters/persistence.py:138` (patrón `IntegrityError` → constraint); `.claude/skills/database-migration-review/SKILL.md`; `backend/tests/conftest.py` (BD temporal, T-018r).
- Contratos aplicables: ninguno cambia (sin endpoints nuevos). Una solicitud con un token válido de un usuario que ya no existe en Auth responde 401 `unauthenticated` (hoy recrearía el perfil).
- Dependencias: D-052 aprobada. Numeración: `0013` queda reservada a T-158; si otra rama añade migraciones, la que se integre después reajusta su `down_revision` (Alembic de cabeza única).
- Puede modificar: `backend/migrations/versions/0013_profile_auth_fk.py` (nuevo); `backend/src/valmont/modules/identity/adapters/persistence.py`, `adapters/http.py`, `domain.py`.
- Protegido (no tocar): `backend/migrations/env.py`, `backend/src/valmont/shared/**`, `main.py`, los demás módulos (`cart`, `wishlist`, `orders`, `payments`), `backend/src/valmont/scripts/**`, `backend/tests/**` (solo qa-reviewer), `docs/**`, `frontend/**`, `supabase/**`, `deploy/**`.
- Evidencia leída (solo lectura, BD local `supabase_db_valmont`, 2026-11-28):
  - `app.profiles` = 764 filas: **757 huérfanas** (3 con `role='admin'`, creadas entre 2026-11-27 y 2026-11-28) y 7 con usuario. Los 757 huérfanos tienen **0** pedidos, **0** intentos de pago, **0** carritos y **0** listas de deseos. `auth.users` = 12 filas (5 sin perfil, normal: el perfil se crea con la primera llamada autenticada).
  - FK que apuntan a `app.profiles`: `carts` y `wishlist_items` `CASCADE`; `orders` y `payment_attempts` `RESTRICT`. `cart_items` cae con su carrito (`CASCADE`). No hay más FK hacia `profiles`: `audit_log`, `stock_movements` y `order_status_history` guardan `actor_id` **sin FK**, así que no bloquean ni se borran.
  - Permisos: el rol de migraciones es `postgres` (`DATABASE_URL`); tiene `USAGE` sobre `auth` y `REFERENCES` sobre `auth.users` (con `GRANT OPTION`; dueño de la tabla: `supabase_auth_admin`). `valmont_app` no tiene ni `USAGE` en `auth` ni `REFERENCES`: no los necesita, porque el chequeo de una FK se ejecuta con los privilegios del dueño de la tabla referenciada (QA lo comprueba, F5). No se concede nada nuevo.
  - **Las BD de pruebas no tienen esquema `auth`** (`valmont_test` y `template1` no lo tienen): una FK incondicional haría fallar `upgrade head` en toda la suite. Se resuelve en las pruebas (ver «Adaptación»), no con una migración condicional ni creando `auth` desde Alembic.
  - `auth.users` tiene 12 filas: `ADD CONSTRAINT` toma `SHARE ROW EXCLUSIVE` sobre ella unos milisegundos. `NOT VALID` + `VALIDATE` no aporta nada aquí (Alembic corre todo en una sola transacción, que conserva el bloqueo hasta el `COMMIT`, y la tabla es diminuta): se añade la FK directamente.
- Resultado esperado y **firmas públicas** (QA escribe las pruebas contra ellas; no se cambian sin escalar):
  - `backend/migrations/versions/0013_profile_auth_fk.py` (`--rev-id 0013`, `down_revision = "0012"`, nombre de la FK `fk_profiles_user_id_users`, el que da la convención de `shared/db.py`). Orden: precondiciones → `DELETE` → FK. Todo en la transacción de la migración (si algo falla, no queda nada aplicado):
    ```python
    FK = "fk_profiles_user_id_users"

    def upgrade() -> None:
        # No espera sin límite tras una transacción larga de Auth; SET LOCAL vale hasta el COMMIT.
        op.execute("SET LOCAL lock_timeout = '5s'")
        op.execute("""
            DO $$
            DECLARE n integer;
            BEGIN
                IF to_regclass('auth.users') IS NULL THEN
                    RAISE EXCEPTION 'T-158: no existe auth.users (BD sin Supabase Auth). En pruebas hay que crear un auth.users mínimo antes de migrar.';
                END IF;
                IF NOT has_table_privilege(current_user, 'auth.users', 'REFERENCES') THEN
                    RAISE EXCEPTION 'T-158: el rol de migraciones % no tiene REFERENCES sobre auth.users.', current_user;
                END IF;
                SELECT count(*) INTO n FROM app.profiles p
                 WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.user_id)
                   AND (EXISTS (SELECT 1 FROM app.orders o WHERE o.user_id = p.user_id)
                     OR EXISTS (SELECT 1 FROM app.payment_attempts a WHERE a.user_id = p.user_id));
                IF n > 0 THEN
                    RAISE EXCEPTION 'T-158: % perfil(es) sin usuario en Auth tienen pedidos o intentos de pago y no se borran (los pedidos nunca se borran). No se aplica nada; decide a mano (recrear el usuario de Auth con el mismo id, o anonimizar) y repite.', n
                        USING ERRCODE = 'restrict_violation';
                END IF;
            END $$
        """)
        # Destructivo (aprobado en D-052.1). Arrastra carts, cart_items y wishlist_items de esos perfiles (CASCADE).
        op.execute("DELETE FROM app.profiles p WHERE NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.user_id)")
        op.create_foreign_key(op.f(FK), "profiles", "users", ["user_id"], ["id"],
                              source_schema="app", referent_schema="auth", ondelete="CASCADE")

    def downgrade() -> None:
        # Solo quita la FK. Los perfiles borrados por upgrade NO se recuperan (ni sus carritos y listas).
        op.drop_constraint(op.f(FK), "profiles", schema="app", type_="foreignkey")
    ```
    La docstring de la migración declara que es destructiva, que el `downgrade` no recupera datos y que antes de aplicarla en un entorno con clientes reales hay copia de seguridad (`deploy/scripts/backup.sh`, `docs/deploy.md`). El mensaje de error lleva solo el recuento: ningún id ni dato personal. (`%` dentro de `op.execute` con texto plano: si SQLAlchemy lo interpreta como parámetro, usar `%%` o `exec_driver_sql`.)
  - `identity/adapters/persistence.py`: que el modelo coincida con la BD para que `alembic check` no proponga quitar la FK: `ProfileRow.user_id` con `ForeignKey("auth.users.id", ondelete="CASCADE")` y, junto a él, una `Table("users", Base.metadata, Column("id", Uuid, primary_key=True), schema="auth")` mínima (solo referencia; `env.py` ya excluye el esquema `auth` de la comparación). Si `alembic check` no queda limpio sin tocar `env.py`, se escala. `SqlProfileRepository.add_if_absent(user_id)`: si el `INSERT … ON CONFLICT DO NOTHING` lanza `IntegrityError` cuyo `diag.constraint_name == "fk_profiles_user_id_users"`, lanza `UnknownUser`; cualquier otra `IntegrityError` se relanza.
  - `identity/domain.py`: `class UnknownUser(Exception): ...` (el id no existe en Auth; sin atributos ni mensaje con datos).
  - `identity/adapters/http.py`: `current_profile` traduce `UnknownUser` → `raise unauthenticated() from None` (401 `unauthenticated`, `WWW-Authenticate: Bearer`, mensaje genérico; sin tocar el 503 de `auth_unavailable`). `EnsureProfile` no cambia: la excepción sube.
  - Sin cambios en `review_admin.py` ni `seed_dev.py` (ver «Riesgos»).
- Criterios de aceptación:
  - [ ] `0013` sube y baja sobre una BD temporal; `alembic check` sin diferencias; `base → head → base → head` en verde.
  - [ ] Los perfiles sin usuario en Auth desaparecen con sus carritos, `cart_items` y listas; los perfiles con usuario quedan intactos.
  - [ ] Con un perfil huérfano con pedido o intento de pago, `upgrade` falla con el mensaje claro, **no aplica nada** (la versión sigue en `0012`, ningún perfil ni pedido borrado) y no se borra ningún pedido.
  - [ ] FK `fk_profiles_user_id_users` → `auth.users(id)`, `ON DELETE CASCADE`, validada.
  - [ ] Borrar un usuario de Auth arrastra perfil, carrito y lista; con pedido (o intento de pago) el borrado falla y todo queda igual.
  - [ ] Token válido de un usuario borrado de Auth → 401 `unauthenticated`, sin crear perfil y sin 500.
  - [ ] Las suites de identity, cart, wishlist, orders, payments, scripts y `test_app_role.py` en verde tras la adaptación de pruebas; el número de pruebas no baja.
  - [ ] `ruff format --check` y `ruff check` limpios; capas hexagonales intactas; nada nuevo en `pyproject.toml`.
- Pruebas obligatorias (las escribe y ejecuta qa-reviewer, D-033; BD temporal de T-018r, nunca `postgres` ni `valmont_test`):
  - **Migración** (`migration_config`; bajar a `0012`, sembrar, subir a `0013`): M1 huérfanos sin pedidos (3 perfiles; uno con carrito, `cart_items` y lista) y 2 perfiles válidos con carrito → solo los huérfanos y sus hijos desaparecen; M2 huérfano con pedido (construirlo con los helpers y borrar después su fila de `auth.users` ya en `0012`, donde no hay FK), y variante con intento de pago → `upgrade` lanza con el mensaje, la versión sigue en `0012`, los huérfanos sin pedido también siguen ahí (todo o nada) y el pedido sigue; M3 sin `auth.users` (borrar el stub en `0012`) → mensaje de auth ausente, y el stub se restaura; M4 `downgrade` a `0012` quita solo la FK (filas intactas) y `upgrade` la repone; `pg_constraint`: nombre, `confdeltype = 'c'`, `convalidated`; M5 `alembic check` limpio.
  - **Comportamiento de la FK** (`db_session`): F1 insertar un perfil sin usuario de Auth → `IntegrityError` `23503` con el nombre de la FK; F2 borrar el usuario → perfil, carrito (+ ítems) y lista caen y los de otro usuario no; F3 usuario con pedido → el borrado falla (`23001`) y perfil, pedido y carrito siguen; F4 igual con intento de pago; F5 como `valmont_app` (`SET ROLE`) crear un perfil de un usuario existente funciona sin concesiones nuevas sobre `auth` (`test_app_role.py` sigue verde sin tocar su mapa).
  - **Identity**: I1 `add_if_absent` de un id inexistente → `UnknownUser` (otra `IntegrityError` se relanza); I2 `add_if_absent` de uno existente dos veces → sin error y una fila; I3 HTTP: `GET /me` con un token válido y un repositorio que lanza `UnknownUser` → 401 `unauthenticated`, `WWW-Authenticate: Bearer`, cuerpo y logs sin el nombre de la FK ni SQL.
  - **Pila local real** (Admin API y `psql` sobre usuarios `qa-t158-…` propios): crear usuario → `GET /me` 200 → borrarlo con `DELETE /auth/v1/admin/users/<id>` → su perfil desaparece y su token viejo da 401. Cliente con pedido: `BEGIN; DELETE FROM auth.users WHERE id = '<cliente.demo>'; ROLLBACK;` debe dar error de restricción (el `ROLLBACK` garantiza que no se borra nada aunque la FK faltara; ejecutarlo contra la BD ya migrada, no antes).
  - **Mutantes** (cada uno debe detectarse): sin `ON DELETE CASCADE` (F2); `RESTRICT` en vez de `CASCADE` (F2); sin la precondición de pedidos (M2: falla con un error de FK genérico, no con el mensaje); sin el `DELETE` (M1); sin el mapeo `UnknownUser` (I3: 500).
  - **Regresión**: línea base `pytest -q` y `pytest -m integration -q` antes y después; mismas pruebas, sin `skip` nuevos. Puertas: `ruff format --check`, `ruff check`, capas, `alembic check`.
- **Adaptación de las pruebas existentes (qa-reviewer; recuento sobre el código de `main`):** las BD temporales no tienen `auth`, y casi todas las pruebas de BD crean perfiles con `uuid4()` sin usuario. Un único arreglo central y unos 30 puntos directos:
  1. `tests/conftest.py::_temporary_database`: antes de `command.upgrade`, en la BD nueva, `CREATE SCHEMA IF NOT EXISTS auth` y `CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)` (mínimo; `test_review_admin_integration.py` usa el Auth real, no el stub).
  2. `tests/cart/cart_helpers.py::add_profile`: insertar antes `INSERT INTO auth.users (id) VALUES (:id) ON CONFLICT DO NOTHING`. Cubre sin más edición unas **108 llamadas en 24 archivos** (cart, wishlist, orders, payments) y los helpers de orders y payments que dependen de él. Añadir `add_auth_user(session, user_id)` para los usos directos.
  3. Inserciones directas por archivo (usar `add_auth_user`): `tests/test_app_role.py` (7 `INSERT INTO app.profiles` con la sesión de `valmont_app`: el usuario falso se siembra con la sesión propietaria, porque `valmont_app` no tiene permiso sobre `auth`), `identity/test_birth_date_migration.py` (2), `identity/test_birth_date_persistence.py` (1 directa + unas 15 vía `EnsureProfile(SqlProfileRepository(...))`), `identity/test_persistence.py` (unas 5). Las de identity con repositorio falso (`identity_helpers.py`, `birth_date_helpers.py`, `test_application.py`, `test_http.py`, `test_hardening_headers.py`) **no se ven afectadas**.
  4. Pruebas de migración que bajan y suben (`identity/test_birth_date_migration.py`, `cart|wishlist|orders|payments/test_migration.py`): al subir de nuevo a `head` se borran los perfiles sembrados sin usuario; sus limpiadores posteriores ya admiten que no queden filas. Revisar cada una y sembrar con usuario cuando necesiten sobrevivir.
  5. Limpiadores existentes (`payments/conftest.py`, `orders|payments/test_migration.py`): siguen válidos; borrar también el usuario falso es opcional (UUID únicos).
  6. Los ayudantes E2E del frontend (`frontend/e2e/helpers/admin.ts`, `frontend/tests/helpers/supabase-live.ts`) borran el perfil antes que el usuario de Auth: siguen funcionando; quedan redundantes y no se tocan aquí.
- Seguridad: la migración no registra ids ni datos personales; no se concede nada a `anon`, `authenticated` ni `valmont_app`; el borrado en cascada solo alcanza datos del propio usuario (no hay FK a `audit_log`, `stock_movements` ni `order_status_history`, que conservan su `actor_id`). Efecto positivo: un token aún válido de un usuario borrado ya no recrea un perfil. `UnknownUser` se traduce a un 401 genérico, sin revelar si el usuario existió.
- Riesgos:
  - **Destructiva y no reversible:** el `downgrade` solo quita la FK; los perfiles, carritos y listas borrados no vuelven. Antes de aplicarla con clientes reales, copia con `deploy/scripts/backup.sh` y aprobación del usuario (D-011; T-018g está BLOQUEADA hasta su ficha de auditoría). En local no hace falta copia: los 757 son restos de pruebas.
  - **Huérfano con pedidos:** si existiera, la migración aborta con el mensaje y no borra nada (se eligió fallar y no excluirlo: con él presente la FK no se puede crear, y borrarlo es imposible por el `RESTRICT`, que protege los pedidos). Se decide a mano (recrear el usuario de Auth con el mismo id, o anonimizar según la política pendiente P-IDENTITY-1 / orders R-5).
  - **Riesgo de carrera (perfil antes que usuario de Auth):** no hay flujo que lo haga. El perfil solo nace en `EnsureProfile`, tras verificar un token firmado por Auth (el usuario existe); `review_admin.py` crea el usuario por la Admin API y luego lee su id de `auth.users` antes de insertar el perfil; `seed_dev.py` no crea perfiles; `/auth/callback` (frontend) no escribe en `app.profiles`. Único caso nuevo: token aún vigente de un usuario ya borrado → hoy recrea el perfil, con la FK da 401 (cubierto arriba). Una cascada en vuelo durante una solicitud ya autenticada puede dar un 500 puntual (aceptado).
  - **Borrado «suave» de Auth** (`should_soft_delete`): deja la fila en `auth.users` y no dispara la cascada; no se usa hoy. Queda anotado.
  - **Despliegue:** `deploy/scripts/migrate.sh` debe correr con Auth ya iniciado y migrado (si no, falla con el mensaje de `auth.users` ausente, que es lo deseado). Bloqueo de `auth.users` de milisegundos; `lock_timeout` de 5 s evita esperar tras una transacción larga.
- Revisión manual (el usuario, tras integrar y `scripts/review-up.sh`): en Studio, `select count(*) from app.profiles` pasa de 764 a 7 (más los perfiles con usuario que se hayan creado entre tanto); `cliente.demo@example.com` y `admin.demo@example.com` siguen entrando y viendo su pedido; en Studio (esquema `app` → `profiles` → «Relationships») aparece la FK a `auth.users`.
- Estado inicial: **READY** en cuanto backend-lead apruebe el paquete (el Leader lo integra tras QA). QA y dev en paralelo con estas firmas.
- Entrega: cambio preparado sin commit (`git add <rutas>`) y mensaje propuesto: `feat(identity): FK de perfiles hacia auth.users y limpieza de huérfanos (T-158)`. Documentación para el Leader al integrar: `docs/setup.md` (las BD de pruebas llevan un `auth.users` mínimo) y marcar N-19 de `ui/STATUS.md` como cerrada.
- IDs reservados: T-158 (D-052); ninguno más.
- Escalar si: `alembic check` exige tocar `migrations/env.py` o `shared/`; `valmont_app` necesita permisos sobre `auth`; aparece un perfil huérfano con pedidos en un entorno real; hace falta tocar otro módulo (`cart`, `wishlist`, `orders`, `payments`); la FK exige crear `auth` en una migración.

### T-225a — identity backend: directorio de clientes, `ActorDirectory` y auditoría de la apertura
- Objetivo: identity lista y busca perfiles con su correo, devuelve el detalle de uno registrando `identity.customer_viewed` en la misma transacción, y ofrece `ActorDirectory` (migración `0016` incluida). Sin HTTP (T-225b).
- Responsable: backend-dev (pruebas: qa-reviewer en paralelo; revisan backend-lead y el Leader) · Módulo: identity · Requisitos: RF13.04, RF14.01 · Decisiones: D-069
- Leer: `docs/modules/identity/SPEC.md` §15 completa (y §5–§6); `docs/modules/audit/SPEC.md` §3–§5 (AUDIT-R1 a R6) y §8; `backend/src/valmont/modules/identity/**`; `backend/migrations/versions/0013_profile_auth_fk.py` (precondición `DO $$`) y `0005_inventory.py` (vista y `GRANT` a `valmont_app`); `backend/src/valmont/modules/inventory/adapters/persistence.py` (`_contains`, `_matches`: búsqueda sin tildes con comodines escapados); `backend/src/valmont/modules/orders/adapters/persistence.py` (`list_all`, `_page`: orden y paginación); `docs/modules.md` §3 (excepciones 2 y 7); skills `backend-module-implementation` y `database-migration-review`.
- Contratos aplicables: puertos de SPEC §15.4 (sin HTTP).
- Dependencias: P-IDENTITY-9 (opción A), P-IDENTITY-10 y P-IDENTITY-11 aprobadas por el usuario. La excepción 10 de `modules.md` §3 (si P-IDENTITY-10 = D) la redacta el Leader.
- Puede modificar: `backend/src/valmont/modules/identity/domain.py`, `application.py`, `adapters/persistence.py`, `adapters/wiring.py`; `backend/migrations/versions/0016_customer_directory.py` (nuevo, `--rev-id 0016`, `down_revision = "0015"`).
- Protegido (no tocar): `adapters/http.py` de identity (no cambia: `ProfileOut` de `/me` queda igual), `shared/**`, `main.py`, `migrations/env.py` (identity ya está registrado), los demás módulos, `backend/tests/**` (solo qa-reviewer: incluye `AUTH_STUB` de `conftest.py` y `test_app_role.py`), `docs/**`, `frontend/**`, `supabase/**`.
- Resultado esperado:
  1. Dominio y casos de uso exactamente con las firmas de §15.4 (`CustomerSummary`, `CustomerDetail`, `ActorInfo`, `CustomerNotFound`, `CustomerQuery`, `CustomerPage`, `CustomerDirectory`, `ActorDirectory`, `ListCustomers`, `GetCustomer`); `GetCustomer` registra solo si el perfil existe, con `after={"scope": "profile"}` (R18).
  2. `SqlCustomerDirectory` y `SqlActorDirectory`: `app.profiles LEFT JOIN app.auth_emails`; `q` con R17 (`app.f_unaccent(full_name)` + `ILIKE` con `ESCAPE`, y `email ILIKE`); orden `created_at DESC, user_id DESC`; `LIMIT/OFFSET`; `COUNT` con los mismos filtros; `describe` con `WHERE user_id = ANY(:ids)`; `find_ids` con `LIMIT :limit`. La vista se declara con un `Table` en una `MetaData` aparte (como `_AUTH_USERS`), para que `alembic check` no proponga crearla. Si P-IDENTITY-10 = D, una segunda consulta agrupada sobre `app.orders` por los ids de la página.
  3. `0016`: la vista `app.auth_emails`, `GRANT SELECT` a `valmont_app`, el índice `ix_profiles_created_at_user_id` y la precondición de §15.5; `downgrade` quita índice y vista. Sin tocar `auth`.
  4. Proveedores `get_customer_directory` y `get_actor_directory` en `wiring.py`.
- Criterios de aceptación: CA-IDENTITY-24 a 27, 29, 31 y 32 de SPEC §15.9 en la parte que no depende de HTTP; las del HTTP (28, 30) son de T-225b.
- Firmas públicas: SPEC §15.4 (QA escribe contra ellas; no se cambian sin escalar).
- Pruebas obligatorias (las escribe qa-reviewer; desde `backend/`): las de §15.10 y las puertas `uv run ruff format --check .`, `uv run ruff check .`, `uv run pytest -q`, `uv run pytest -m integration -q`, la comprobación de capas (`grep -rnE "^(from|import) (fastapi|pydantic|sqlalchemy|httpx|supabase)" src/valmont/modules/*/domain* src/valmont/modules/*/application*` → vacío), `uv run alembic upgrade head` + `uv run alembic check`, y subir/bajar/subir `0016` en `valmont_test`. `python -c "import valmont.main"` sin ciclo de importación.
- Revisión manual: ninguna sola; se revisa con T-225b.
- Seguridad: ni correo, nombre, teléfono ni fecha en logs, en la auditoría ni en mensajes de excepción; consultas parametrizadas con los comodines escapados; la vista no se concede a nadie más que a `valmont_app`; no se crea `GRANT` por columna ni se toca `auth`; el repositorio no escribe en `app.profiles`.
- Estado inicial: BACKLOG (pasa a READY al aprobarse P-IDENTITY-9 a 11)
- Entrega: cambio preparado sin commit (`git add <rutas>`) y mensaje propuesto en el punto 12 del traspaso: `feat(identity): directorio de clientes, correo por vista y auditoría de la apertura (T-225a)`.
- IDs reservados: ninguno
- Escalar si: el rol de migraciones no puede crear la vista en el stack de lanzamiento (`has_table_privilege` falla); `alembic check` insiste en la vista; hace falta tocar `shared/` o `main.py`; hay que importar `identity.application` desde audit (ciclo).

### T-225b — identity backend: rutas de administración de clientes
- Objetivo: `GET /api/v1/identity/admin/customers` y `/{user_id}` con el contrato de SPEC §15.6, registradas en la aplicación.
- Responsable: backend-dev (pruebas: qa-reviewer en paralelo; revisan backend-lead y el Leader) · Módulo: identity · Requisitos: RF13.02, RF13.04, RF14.01 · Decisiones: D-069
- Leer: SPEC §15.2, §15.3 (R15 a R19), §15.6 y §15.8; `backend/src/valmont/modules/orders/adapters/admin_http.py` (patrón de router de administración: `require_admin`, `q` con control de caracteres, `page`/`page_size`, errores declarados); `backend/src/valmont/modules/identity/adapters/http.py` (`require_admin`, `ProfileOut`); `shared/errors.py`; `backend/src/valmont/main.py`.
- Contratos aplicables: SPEC §15.6 (PROPUESTO; hasta que lo aprueben backend-lead y frontend-lead nadie lo implementa).
- Dependencias: T-225a (firmas; integra después).
- Puede modificar: `backend/src/valmont/modules/identity/adapters/admin_http.py` (nuevo) y `backend/src/valmont/main.py` (**solo** `app.include_router(identity_admin_http.router)` junto a `identity_http.router`; el Leader lo autoriza al lanzar el paquete).
- Protegido (no tocar): el resto de `main.py`, `identity/adapters/http.py`, `shared/**`, `backend/tests/**`, `docs/**`, `frontend/**`.
- Resultado esperado: router con `prefix="/api/v1/identity/admin"`, `dependencies=[Depends(require_admin)]`, esquemas `CustomerPageOut`, `CustomerSummaryOut`, `CustomerDetailOut` (campos de §15.6; `phone` y `birth_date` solo en el detalle), `Cache-Control: no-store` en ambas respuestas, `q` con `has_unsafe_chars` → 422 `loc ["query","q"]`, `CustomerNotFound` → 404 `not_found`, errores declarados con `ERROR_RESPONSES`; sin cuerpo en ninguna ruta.
- Criterios de aceptación: CA-IDENTITY-24 a 26, 28, 29 y 30 de SPEC §15.9 (el 29 de punta a punta con el `AuditRecorderDep` real).
- Firmas públicas: rutas y esquemas de §15.6; `router` en `identity/adapters/admin_http.py`.
- Pruebas obligatorias (qa-reviewer): HTTP, integración y seguridad de §15.10; puertas: ruff x2, `pytest -q`, `pytest -m integration -q`, capas, y la comprobación del OpenAPI (`uv run python -c "import json; from valmont.main import app; …/api/v1/identity/admin/customers…"`) contra §15.6.
- Revisión manual (Leader, tras integrar en `main`): con `scripts/review-up.sh`, `curl` con el token de un administrador al listado (`?q=`), al detalle de un cliente y, con un cliente, al listado (403); comprobar la fila `identity.customer_viewed` en `app.audit_log`.
- Seguridad: R15 a R19; el `user_id` de la ruta nunca decide quién es el solicitante; el 404 no audita; ningún dato personal en logs.
- Estado inicial: BACKLOG (READY al aprobarse el contrato y T-225a con firmas)
- Entrega: cambio preparado sin commit y mensaje propuesto: `feat(identity): rutas de administración de clientes (T-225b)`.
- IDs reservados: ninguno
- Escalar si: el contrato no cubre un caso; hace falta cambiar algo más de `main.py`.

### T-225f — Verificación transversal del backend de Clientes y Auditoría
- Objetivo: veredicto único de qa-reviewer sobre T-225a a T-225e juntas y la auditoría de seguridad de lo que expone datos personales.
- Responsable: qa-reviewer · Módulos: identity, orders, audit · Requisitos: RF13.02, RF13.04, RF14.01, RF14.02, RNF10 · Decisiones: D-069
- Leer: SPEC identity §15, audit §13 y orders R22; STATUS de los tres módulos; skills `testing-and-quality-gates` y `version-control` §A2.
- Dependencias: T-225a a T-225e preparadas.
- Puede modificar: `backend/tests/**` (solo qa-reviewer, incluidos el `AUTH_STUB` con `email` y `test_app_role.py` para la vista).
- Resultado esperado: recorrido completo (administrador lista, abre un cliente, ve sus pedidos con `user_id` y encuentra la entrada `identity.customer_viewed` con su nombre en la auditoría); matriz cliente/administrador/anónimo en las siete rutas nuevas; ninguna fuga de correo, nombre, teléfono ni fecha en logs ni auditoría; inmutabilidad intacta; `test_app_role` con la vista y los índices; rendimiento de CA-IDENTITY-32 y CA-AUDIT-16; `alembic upgrade head` + `alembic check` y subir/bajar/subir de `0016` y `0017`.
- Pruebas obligatorias: todas las puertas de `testing-and-quality-gates` para un cambio backend con migración; mutaciones sobre `GetCustomer` (auditar solo si existe), el filtro `user_id`, la resolución de `actor_q` y la regla `entity_id` sin `entity_type`.
- Estado inicial: BACKLOG
- Entrega: veredicto con commit base y huella de lo preparado (skill `version-control` §A2).
- Escalar si: un dato personal aparece en un log o en la auditoría (bloqueante); `valmont_app` obtiene más privilegios que los de §15.5.

## Traspasos

#### Traspaso T-225 (planificación backend) — 2026-11-29 — backend-lead
1. Estado final: IN_REVIEW (solo documentación). T-225a a T-225f en BACKLOG hasta que el usuario apruebe las decisiones y los contratos pasen de PROPUESTO a APROBADO (backend-lead y frontend-lead).
2. Cambios: identity SPEC §15 (UC-IDENTITY-09 y 10, IDENTITY-R15 a R20, CA-IDENTITY-24 a 32, P-IDENTITY-9 a 11); audit SPEC §13 (UC-AUDIT-03 a 05, AUDIT-R7 a R11, CA-AUDIT-06 a 16, P-AUDIT-3 a 5; P-AUDIT-2 resuelta); orders SPEC (UC-ORDERS-07, §7, ORDERS-R22, CA-ORDERS-27 y 28); paquetes T-225a a T-225f en los tres STATUS y filas en `tasks.md`.
3. Archivos: `docs/modules/identity/SPEC.md`, `docs/modules/audit/SPEC.md`, `docs/modules/orders/SPEC.md`, los tres `STATUS.md` y `docs/agents/tasks.md`.
4. Hechos comprobados (BD local, solo lectura y una transacción deshecha): `postgres` tiene `SELECT` con `GRANT OPTION` sobre `auth.users` (dueño `supabase_auth_admin`); `valmont_app` no tiene `USAGE` en `auth`; `CREATE VIEW` sobre `auth.users` funciona como `postgres` (no persistió); `pg_trgm` no está instalada; las BD de pruebas tienen un `auth.users (id)` sin `email`.
5. Pruebas ejecutadas: ninguna (documentación). No ejecutado: todas las del plan (las escribe y ejecuta qa-reviewer, D-033).
6. Dependencias: T-225b depende de T-225a; T-225d, de T-225a (migración `0016` y `ActorDirectory`); T-225e, de T-225d; T-225f, de todas; T-225c es independiente. Dos líneas de `main.py` (b y e) las autoriza el Leader.
7. Riesgos: R-T225-1 el listado de clientes (correos) no se audita (D-069.3); R-T225-2 leer el registro no deja rastro; R-T225-3 búsqueda sin índice (escaneo) válida hasta ~100 000 perfiles; R-T225-4 la vista depende de que el rol de migraciones del stack de lanzamiento tenga `SELECT` sobre `auth.users` (la precondición de `0016` lo comprueba); R-T225-5 la fecha de nacimiento exacta al administrador requiere visto bueno legal (D-069).
8. Decisiones técnicas por aprobar (opciones y recomendación en las SPEC):
   - P-IDENTITY-9, correo: A vista `app.auth_emails` (recomendada); B `GRANT` por columna sobre `auth.users`; C API de Auth con la clave de servicio; D copiar el correo a `app.profiles`.
   - P-IDENTITY-10, nº de pedidos del listado: D lectura SQL de `app.orders.user_id` con excepción 10 en `modules.md` (recomendada); A omitirlo; B puerto en orders (ciclo).
   - P-IDENTITY-11 y AUDIT-R6: A `after = {"scope": "profile"}` (recomendada); B `{"viewed": true}`; C relajar el `CHECK`.
   - P-AUDIT-3, actor: B `actor_q` (nombre o correo, ≤ 50 coincidencias) más `actor_id` (recomendada); A solo UUID; C selector de administradores.
   - P-AUDIT-4, índices: B dos índices (acción; actor parcial) y recuento exacto (recomendada); A ninguno; C total aproximado.
   - P-AUDIT-5, lista de acciones: C `GET /audit/filters` (recomendada); A texto libre; B lista fija en el frontend.
9. Preguntas: las del punto 8 (las de negocio ya están en D-069 y no se reabren).
10. Documentación pendiente del Leader: excepción 10 de `modules.md` §3 (si P-IDENTITY-10 = D); RF13.04 y RF14.01 en `requirements.md` al implementarse; D-070 con las decisiones aprobadas.
11. Siguiente acción: el Leader plantea el punto 8 al usuario; con las recomendadas, T-225a y T-225c pasan a READY y se lanzan con qa-reviewer en paralelo (firmas en identity §15.4 y orders R22); frontend-lead planifica las pantallas aparte.
12. Commits: ninguno — preparado. Rutas: los archivos del punto 3. Mensaje propuesto: `docs(identity,audit,orders): SPEC y paquetes de Clientes y Auditoría del backoffice (T-225)`.

### Traspaso T-139 (backend-dev) — IN_REVIEW
1. Tarea: T-139. 2. Estado: IN_REVIEW (implementado, sin probar).
3. Hecho: `orders/application.py`: `CreateOrder(..., audit, adult: EnsureAdult)` (último, obligatorio) y `self._adult(user_id, now)` tras `find_by_key` y antes de `PickupUnavailable`/`PrepareCheckout`. `orders/adapters/http.py`: `get_create_order` con `adult` (`Depends(get_ensure_adult)`), `_translated` (`BirthDateRequired` → 409 `birth_date_required`; `Underage` → 409 `underage`, sin `details`), descripción y ejemplos del 409.
4. Firmas: exactamente las del paquete.
5. Estático: `uv run ruff format .` → 273 files left unchanged; `uv run ruff check .` → All checks passed!; `import valmont.main` → ok.
6. NO EJECUTADO: pruebas (D-028, D-033). Los constructores de `CreateOrder` en `tests/orders/` deben recibir `adult` (lo hace QA).
7. Seguridad: ni fecha ni edad en errores, logs ni auditoría; excepciones sin datos; sin cambios en R4/R8. Rollback: el 409 sale como `AppError` dentro de la misma ruta, igual que los demás.
8. Nota: orders/http.py no fija `Cache-Control: no-store` en ningún error (no hay patrón); no lo añadí. Si se quiere, es decisión de QA/Leader.
9. Commits: ninguno — preparado (`orders/application.py`, `orders/adapters/http.py`, este STATUS). Mensaje: `feat(orders): exigir mayoría de edad al crear el pedido (T-139)`.

### Traspaso T-138 (backend-dev) — IN_REVIEW
1. Tarea: T-138. 2. Estado: IN_REVIEW (implementado, sin probar; pruebas de QA pendientes).
3. Hecho: `domain.py` (constantes, `BirthDateInvalid/Locked`, `AgeRequirementError/BirthDateRequired/Underage`, `lima_today`, `parse_birth_date`, `age_on`, `check_birth_date_range`, `is_adult`, `Profile.birth_date`); `application.py` (`set_birth_date_if_unset`, `UpdateProfile` con `birth_date`, `EnsureAdult`, `__all__`); `persistence.py` (columna, CHECK, `set_birth_date_if_unset` atómico); `wiring.py` nuevo (`get_ensure_adult`); `http.py` (`birth_date` en In/Out, `no-store`, 422 `birth_date_future|too_old`, 409 `birth_date_locked`); migración `0012`.
4. Firmas: exactamente las del paquete, sin cambios.
5. Estático: `uv run ruff format .` y `ruff check .` limpios en mi código; falla E501 en `backend/tests/identity/birth_date_helpers.py:1` (archivo de QA, línea de 102 caracteres; no lo toco).
6. Migración (BD local): `alembic upgrade head` → 0012; `alembic check` → "No new upgrade operations detected"; `downgrade -1` → 0011; `upgrade head` → 0012 (head). El autogenerate no detecta CHECK: añadido a mano (`ck_profiles_birth_date_range`).
7. Importar la app y `wiring` → ok. Capas (grep de la skill) → vacía.
8. NO EJECUTADO: pruebas (D-028, D-033).
9. Seguridad: la fecha no va a logs, errores ni `msg`; las excepciones no llevan fecha ni edad; sin auditoría; `Cache-Control: no-store` en GET y PATCH /me; no se toca `main.py`, `env.py`, `shared/`, orders.
10. Notas: `test_app_role.py` no cambia (columna nueva, sin tabla nueva). Si el cuerpo trae `birth_date` igual a la ya fijada, es idempotente (200).
11. Riesgos: ninguno abierto. Bloqueos: ninguno.
12. Commits: ninguno — preparado (6 archivos de identity y migración). Mensaje: `feat(identity): fecha de nacimiento fijable una vez y verificación de mayoría de edad (T-138)`.

#### Traspaso T-113 — 2026-11-27 — module-coordinator
1. Estado final: IN_REVIEW (solo documentación). T-138 y T-139 quedan BLOQUEADAS por decisiones del usuario y por la aprobación del contrato.
2. Cambios: `SPEC.md` §13 (reglas IDENTITY-R6…R14, modelo, migración `0012`, contrato, dónde se exige, privacidad, CA-IDENTITY-07…18, plan de pruebas, P-IDENTITY-4…8); paquetes T-113, T-138 y T-139 con firmas exactas.
3. Archivos: `docs/modules/identity/SPEC.md`, `docs/modules/identity/STATUS.md`.
4. Decisiones: ninguna nueva (propuestas por aprobar: dónde se exige = solo al crear el pedido; fecha fijable una vez; errores 409 `birth_date_required` y `underage`).
5. Pruebas ejecutadas: ninguna (solo documentación). Comprobaciones de lectura: la última migración es `0011` (siguiente `0012`, sin otra rama que la use); T-138 y T-139 no figuran en ningún documento.
6. Pruebas no ejecutadas: todas las de T-138 y T-139 (las escribe y ejecuta qa-reviewer, D-033).
7. Dependencias pendientes: respuestas del usuario P-IDENTITY-4…8; aprobación del contrato por backend-lead y frontend-lead; confirmar el rango T-138/T-139.
8. Riesgos: ver "Discrepancias y riesgos" (R-IDENT-1…R-IDENT-5).
9. Preguntas: SPEC §13.12.
10. Documentación actualizada: ver 3.
11. Siguiente acción recomendada: el Leader plantea P-IDENTITY-4…7 al usuario con las opciones del §13.12; con la recomendada (A, B, A, A) T-138 pasa a READY.
12. Commits: ninguno — preparado. Rutas: `docs/modules/identity/SPEC.md`, `docs/modules/identity/STATUS.md`. Mensaje propuesto: `docs(identity): fecha de nacimiento y mayoría de edad para comprar (T-113)`.

#### Revisión T-016 — 2026-10-27 — qa-reviewer + claude-leader
- **E2E con Supabase real (claude-leader):** registro 200 → login sin confirmar 400 `email_not_confirmed` → correo en Mailpit → enlace 303 → login 200 → token **ES256** → `GET /me` **401**. Causa: la verificación solo aceptaba HS256. Decisión del usuario: D-018 (JWKS).
- **qa-reviewer: CAMBIOS REQUERIDOS.** BLOQUEANTE-1: un `\x00` en textos de entrada → 500 y nombre y teléfono en el log. IMPORTANTE-1: `create_engine` sin `hide_parameters`. IMPORTANTE-2: el OpenAPI no declara el formato real de los errores. Menores M1–M6 (strip y min_length, bool estricto, invariantes en el dominio, pruebas que faltan). Verificado sin problemas: aislamiento por usuario, `extra="forbid"`, `require_admin`, `ON CONFLICT` concurrente, CHECKs y downgrade de `0002`, ausencia de email y de tokens en los logs.
- **Ronda 1 (backend-dev):** 64 pruebas unitarias + 11 de integración en verde; migración `0002` aplicada; puertas limpias. Interpretaciones aceptadas por el Leader: 401 vía `HTTPException` (para llevar `WWW-Authenticate`); `null` en `full_name` y `phone` borra el valor y en los demás campos → 422; `Money.currency` por defecto `PEN`.
- **Ronda 2 (backend-dev):** JWKS con PyJWKClient (`algorithms=["ES256"]`, `aud`, `iss`, `exp`, `sub`; 503 `auth_unavailable` si Auth no responde; `pyjwt[crypto]`); rechazo de caracteres Cc/Cs en el dominio; `hide_parameters=True`; `ErrorOut`/`ERROR_RESPONSES` en el OpenAPI; M1–M3, M5 y M6; `__init__.py` en `tests/`. Pruebas de mutación: sin el rechazo de controles fallan 13/15; con `hide_parameters=False` falla la prueba del log.
- **Verificación del Leader:** `ruff format --check` → 34 files already formatted · `ruff check` → All checks passed! · `pytest -q` → 133 passed · `pytest -m integration -q` → 12 passed · JWKS real: 1 clave EC P-256 `ES256`/`sig` con `kid` · **E2E (CA-IDENTITY-06):** registro 200 → login sin confirmar 400 → Mailpit → confirmación 303 → login 200 → token ES256 → `GET /me` ×2 200/200 `customer` (1 fila en BD) → `PATCH` 200 (nombre normalizado, privacidad aceptada) → `role` en el cuerpo 422 → token basura 401.
- **Re-verificación de qa-reviewer: APROBADO.** Cerrados BLOQUEANTE-1, IMPORTANTE-1 e IMPORTANTE-2. Ataques al JWKS real (otra clave, confusión de algoritmo, secreto heredado de la CLI, `none`) → 401; JWKS caído con clave en caché → 200 y sin caché → 503; PyJWT 2.15.1 limita el refresco por `kid` desconocido a uno cada 30 s. Menores pendientes → T-018.

## Discrepancias y riesgos

- ~~No hay FK a `auth.users`~~ (decisión de la SPEC §6, revocada por D-052.1): un perfil queda huérfano si se borra el usuario en Supabase Auth (757 en la BD local). Se corrige en T-158 (FK con `CASCADE` y limpieza). La cancelación de cuenta con pedidos sigue pendiente (P-IDENTITY-1, orders R-5).
- Las claves públicas del JWKS se cachean por `kid` sin caducidad: tras revocar una clave en Supabase hay que reiniciar el backend (anotado en `docs/deploy.md` §C).
- `current_user` ejecuta un `INSERT … ON CONFLICT DO NOTHING` por solicitud autenticada (no escribe si el perfil existe). Revisar si la carga lo exige.
- El contrato de la SPEC §7 está implementado pero sigue en PROPUESTO hasta que lo revise el consumidor frontend (T-008).

### T-113 (fecha de nacimiento)

- **R-IDENT-1 (documentos ajenos por actualizar, los hace el Leader):** (a) `docs/agents/tasks.md`: filas T-138 y T-139 y T-113 a `IN_REVIEW`; (b) `docs/requirements.md`: RF01.07 a `PROPUESTO` con la SPEC §13; (c) orders SPEC §3 (UC-ORDERS-01: errores `birth_date_required` y `underage`) y regla ORDERS-R21 (orden de comprobaciones); (d) `docs/design_ui/VIEWS.md` §4.4 y H-18, que aún dicen "no hay campo de fecha de nacimiento"; (e) `docs/modules/ui/STATUS.md`: G-1 y T-131.
- **R-IDENT-2 (tránsito por Supabase Auth):** si la fecha se pide en el registro, viaja en `user_metadata` y queda en Auth y en los tokens hasta que `/auth/callback` la borre. Mitigación en SPEC §13.9. Debe revisarlo qa-reviewer a fondo en T-131.
- **R-IDENT-3 (T-131 incompleta tal como está redactada):** su "Puede modificar" no incluye `frontend/src/pages/auth/callback.ts` (de T-126, ya integrado), que es quien hace el `PATCH /me` y tendría que enviar `birth_date` y borrarla de los metadatos. Además `/cuenta` (T-129) no tiene el campo, y un cliente antiguo recibe `birth_date_required` sin lugar donde corregirlo (P-IDENTITY-4 A lo necesita), y el checkout debe traducir `birth_date_required` y `underage`. Habrá que ampliar T-131 o abrir otra tarea de ui. El registro con confirmación de correo hace el `PATCH` **al confirmar**, no al enviar el formulario (R-UI-2).
- **R-IDENT-4 (rectificación, Ley 29733):** con la fecha fijable una vez no hay forma de corregirla desde la aplicación; hace falta el procedimiento SQL documentado (con entrada de auditoría sin el valor) o un endpoint de administración. Un error de tecleo en el registro deja al cliente sin poder comprar hasta que el administrador intervenga. Mitigación en la interfaz: pedir confirmación visible de la fecha antes de enviar.
- **R-IDENT-5 (declarada, no verificada; texto legal):** la comprobación es una declaración. `legal.ts` debe ampliarse (conservación, no compartir con terceros ni con la IA, rectificación) y lo revisará un abogado; los menores tienen protección reforzada.
- **R-IDENT-6 (suposiciones a confirmar):** la regla del 29 de febrero (cumple el 1 de marzo), el máximo de 120 años y Lima = UTC−5 fijo son hipótesis conservadoras; el artículo 42 del Código Civil se cita por D-041 sin consultar una fuente jurídica.
- **T-158 (cierre):** el borrado de Auth bloqueado por un pedido o un intento de pago da SQLSTATE `23503` (`table_name` = `orders` o `payment_attempts`); `23001` solo lo lanza la precondición de la migración. La precondición «sin `REFERENCES`» no se puede probar en las BD temporales (Alembic corre como propietario).
