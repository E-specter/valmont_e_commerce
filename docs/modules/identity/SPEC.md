# identity — Especificación
> Estado: IMPLEMENTADO en backend (T-016, verificado de punta a punta con Supabase real); contrato API pendiente de revisión por el consumidor frontend · **AMPLIACIÓN T-113 APROBADA (D-045) (§13, RF01.07: fecha de nacimiento y mayoría de edad) PROPUESTA, sin implementar** · Requisitos: RF01.01–RF01.07, RF11.02, RF13.01, RF13.02, RF13.04 · Decisiones: D-009, D-010, D-015, D-018, D-041 (P-8) · Dueño: backend · **AMPLIACIÓN T-225 (D-069, §15: clientes en el backoffice, RF13.04) PROPUESTA, sin implementar** · Última actualización: 2026-11-29 backend-lead (T-225)

## 1. Problema y alcance

El backend debe saber **quién** hace cada solicitud y **qué rol** tiene, y el cliente debe poder mantener sus datos básicos y preferencias.

- **Incluye:** verificación del access token de Supabase en cada solicitud protegida; perfil del cliente (lectura y edición); roles `customer` y `admin`; dependencias de autenticación para el resto de módulos; registro del consentimiento a la política de privacidad (Ley 29733).
- **Delegado a Supabase Auth (sin endpoints en FastAPI):** registro, inicio y cierre de sesión, confirmación de correo y recuperación de acceso (RF01.01–RF01.04). Se configuran en `supabase/config.toml` y los usa el frontend con supabase-js.
- **Ampliación T-113 (§13):** fecha de nacimiento en el perfil y comprobación de los 18 años para comprar (RF01.07).
- **No incluye:** interfaz (frontend); gestión de roles por un administrador con auditoría (Fase 5). El listado de clientes (UC-IDENTITY-06) se especifica en la ampliación T-225 (§15), solo de lectura.

## 2. Actores y permisos

| Actor | Puede | No puede |
|---|---|---|
| Visitante | Registrarse e iniciar sesión (en Supabase Auth) | Llamar a `/api/v1/identity/*` |
| Cliente (`customer`) | Ver y editar su propio perfil | Cambiar su rol; ver otros perfiles |
| Administrador (`admin`) | Lo mismo que el cliente; pasar `require_admin`; consultar clientes (Fase 5) | Cambiar roles desde `/me` |
| Otros módulos | Usar `current_user` y `require_admin` (excepción de `modules.md` §3) | Escribir en `app.profiles` |

## 3. Casos de uso

| ID | Actor | Entrada | Resultado | Errores | RF |
|---|---|---|---|---|---|
| UC-IDENTITY-00 | Visitante | Formularios del frontend → Supabase Auth | Cuenta creada, sesión iniciada o cerrada, acceso recuperado | Los de Supabase Auth | RF01.01, RF01.02, RF01.03, RF01.04 |
| UC-IDENTITY-01 | Cualquier ruta protegida | `Authorization: Bearer <token>` | `CurrentUser(user_id, role)` | 401 `unauthenticated` | RF01.05 |
| UC-IDENTITY-02 | Cliente | `GET /api/v1/identity/me` | Su perfil; se crea al vuelo con rol `customer` la primera vez | 401 | RF01.06, RF13.01 |
| UC-IDENTITY-03 | Cliente | `PATCH /api/v1/identity/me` | Perfil actualizado | 401, 422 `validation_error` | RF01.06, RF11.02 |
| UC-IDENTITY-04 | Cliente | `PATCH …/me` con `accept_privacy_version` | `privacy_version` + `privacy_accepted_at` fijados por el servidor | 401, 422 | RNF10 |
| UC-IDENTITY-05 | Ruta de administración | `CurrentUser` | Continúa si `role = admin` | 403 `forbidden` | RF13.02 |
| UC-IDENTITY-06 | Administrador | Listado de clientes (Fase 5) | Clientes según permisos | 403 | RF13.04 |

## 4. Reglas de negocio

- **Globales aplicables:** RN-10 (cada cliente solo accede a sus datos).
- **IDENTITY-R1:** el rol nunca se cambia desde `/me`. Si el cuerpo trae un campo no permitido (`role`, `user_id`…), se responde 422.
- **IDENTITY-R2:** un perfil nuevo nace con `role = customer`. El primer administrador se fija con SQL documentado en `docs/deploy.md`.
- **IDENTITY-R3:** `privacy_accepted_at` lo fija el servidor (`now()`); el cliente solo envía la versión aceptada.
- **IDENTITY-R4:** el correo vive solo en Supabase Auth; el perfil no lo duplica (minimización, Ley 29733).
- **IDENTITY-R5:** el perfil se crea con `INSERT … ON CONFLICT DO NOTHING`. Dos primeras solicitudes simultáneas producen una sola fila (`modules.md` §4.8).

## 5. Modelo de dominio

- **Profile:** `user_id` (UUID), `role` (`customer` | `admin`), `full_name` (opcional, 1–120 caracteres sin espacios sobrantes), `phone` (opcional, `^\+?[0-9]{6,15}$` tras quitar espacios), `preferences`, `privacy_version` (opcional, ≤ 20 caracteres), `privacy_accepted_at`, `marketing_opt_in` (bool).
- **Preferences** (objeto de valor): `style` (texto opcional, ≤ 40), `budget_min` y `budget_max` (dinero opcional en céntimos PEN, ≥ 0), `materials` (lista de hasta 10 textos ≤ 40).
  - Invariante: si `budget_min` y `budget_max` existen, entonces `budget_min ≤ budget_max`.
- **CurrentUser:** `user_id`, `role`. Es lo único que otros módulos reciben.

## 6. Persistencia

```
app.profiles
  user_id              uuid         PK                       (= claim sub)
  role                 text         NOT NULL DEFAULT 'customer'  CHECK (role IN ('customer','admin'))
  full_name            text         NULL
  phone                text         NULL
  preferences          jsonb        NOT NULL DEFAULT '{}'    CHECK (jsonb_typeof(preferences) = 'object')
  privacy_version      text         NULL
  privacy_accepted_at  timestamptz  NULL
  marketing_opt_in     boolean      NOT NULL DEFAULT false
  created_at           timestamptz  NOT NULL DEFAULT now()
  updated_at           timestamptz  NOT NULL DEFAULT now()
```

- ~~Sin FK a `auth.users`~~ (revocado por D-052.1, T-158): `user_id` referencia `auth.users(id)` con `ON DELETE CASCADE` (migración `0013`); las BD de pruebas llevan un `auth.users` mínimo. Un token válido de un usuario ya borrado de Auth da 401 y no recrea el perfil.
- Las preferencias se guardan en céntimos (`{"style": …, "budget_min": 300000, …}`); la API las expone con el formato de dinero de la convención.
- Revisión: skill `database-migration-review`.

## 7. Contrato API (PROPUESTO)

| Método | Ruta | Auth | Request | Response | Errores |
|---|---|---|---|---|---|
| GET | `/api/v1/identity/me` | customer \| admin | — | 200 `ProfileOut` | 401 |
| PATCH | `/api/v1/identity/me` | customer \| admin | `ProfileUpdateIn` (todos los campos opcionales; campos extra prohibidos) | 200 `ProfileOut` | 401, 422 |

```jsonc
// ProfileOut
{
  "user_id": "3f1c…",
  "role": "customer",
  "full_name": "Ana Torres",
  "phone": "+51987654321",
  "preferences": {
    "style": "clásico",
    "budget_min": {"amount": 300000, "currency": "PEN"},
    "budget_max": {"amount": 900000, "currency": "PEN"},
    "materials": ["acero", "oro rosa"]
  },
  "privacy_version": "2026-10",
  "privacy_accepted_at": "2026-10-26T20:00:00Z",
  "marketing_opt_in": false,
  "created_at": "2026-10-26T19:58:00Z",
  "updated_at": "2026-10-26T20:00:00Z"
}

// ProfileUpdateIn (cualquier subconjunto)
{"full_name": "…", "phone": "…", "preferences": {…}, "marketing_opt_in": true, "accept_privacy_version": "2026-10"}
```

> **T-113:** `ProfileOut` y `ProfileUpdateIn` ganan `birth_date` (§13.7). Lo de abajo describe lo implementado en T-016 y no cambia.

**Notas de contrato (revisión de frontend-lead, 2026-10-27; APROBADO CON CAMBIOS):**
- `preferences` en `PATCH` **reemplaza el objeto entero**: el cliente envía siempre el objeto completo.
- `full_name: null` y `phone: null` borran el dato; `preferences`, `marketing_opt_in` y `accept_privacy_version` no admiten `null` (422).
- `preferences.materials` contiene códigos de `/api/v1/catalog/attributes` (`case_materials[].code`), aprobado por el usuario.
- `validation_error.details` = `[{"loc": ["body", campo…], "type": str, "msg": str}]` (sin `input` ni `url`); el frontend traduce por `type` (T-019).
- `Money.currency` es obligatorio en el esquema de salida del OpenAPI (T-019).

Errores con el formato común `{"error": {"code", "message", "details"}}`, declarados en el OpenAPI: `unauthenticated` (401), `forbidden` (403), `validation_error` (422), `auth_unavailable` (503).

## 8. Dependencias

- **Consume:** Supabase Auth (emite los tokens; claves públicas en su JWKS, en `SUPABASE_URL`; D-018).
- **Expone:** `current_user` y `require_admin` (`modules/identity/adapters/http.py`); el caso de uso `EnsureProfile`.

## 9. Seguridad

- **Verificación del token (D-018):** firma ES256 con las claves del JWKS de Supabase, `audience="authenticated"`, `iss` igual al emisor esperado, `exp`, `sub` e `iss` obligatorios, `sub` debe ser un UUID. Cualquier otro `alg` (incluidos `none` y HS256) → 401. JWKS inalcanzable → 503 `auth_unavailable`.
- **Entradas de texto:** se rechazan los caracteres de control y los sustitutos UTF-16 sueltos (422); un NUL llegaba a PostgreSQL y provocaba un 500 (hallazgo de QA).
- **Identidad:** el `user_id` sale solo del token, nunca del cuerpo ni de la ruta.
- **401 frente a 403:** 401 = no autenticado; 403 = autenticado sin rol suficiente.
- **Logs:** no se registran tokens ni cuerpos de solicitud.
- **Ley 29733:** minimización (sin correo duplicado, sin documento de identidad), consentimiento registrado con versión y fecha, marketing con consentimiento aparte.

## 10. Criterios de aceptación

- [x] CA-IDENTITY-01 (UC-01, UC-02; RF01.05, RF01.06): con un token válido, `GET /me` → 200, y dos llamadas dejan una sola fila en `app.profiles`.
- [x] CA-IDENTITY-02 (UC-01; RF01.05): sin cabecera, cabecera mal formada, firma inválida, token caducado, `aud` distinto de `authenticated` o `sub` ausente o no UUID → 401 `unauthenticated` con el formato común.
- [x] CA-IDENTITY-03 (UC-03; RF01.06, RF11.02): `PATCH` actualiza solo los campos enviados; `role` en el cuerpo → 422; `budget_min > budget_max` → 422; teléfono inválido → 422.
- [x] CA-IDENTITY-04 (UC-04; RNF10): `accept_privacy_version` fija `privacy_accepted_at` con la hora del servidor.
- [x] CA-IDENTITY-05 (UC-05; RF13.01, RF13.02): con `require_admin`, un `customer` → 403 `forbidden` y un `admin` → pasa.
- [x] CA-IDENTITY-06 (UC-00; RF01.01–RF01.04): de punta a punta con Supabase local, registro → confirmación en Mailpit → token real → `GET /me` → 200.

## 11. Plan de pruebas

- **Unitarias:** invariante de `Preferences`; normalización de `full_name` y `phone`.
- **HTTP:** tokens fabricados en la prueba con PyJWT y un secreto de prueba (válido, caducado, firma o `aud` incorrectos, sin `sub`); `require_admin` con una ruta de prueba.
- **Integración** (`-m integration`): `EnsureProfile` idempotente, incluidas dos sesiones que insertan el mismo `user_id`; PATCH persistido.
- **E2E manual (CA-IDENTITY-06):** contra Supabase local, con los pasos de `docs/deploy.md`.

## 12. Preguntas abiertas

| ID | Pregunta | Hipótesis conservadora | Decide |
|---|---|---|---|
| P-IDENTITY-1 | Derecho de cancelación (Ley 29733): ¿eliminar la cuenta desde el perfil en el MVP? | Fuera del backend de la Fase 1; se pregunta al construir la pantalla de perfil (Fase 4) | usuario |
| P-IDENTITY-2 | ¿Taxonomía cerrada de estilos y materiales? | Texto libre acotado hasta definir el catálogo (Fase 2) y el asistente (Fase 6) | usuario |
| P-IDENTITY-3 | Texto y versión de la política de privacidad | El backend solo guarda la versión aceptada; el contenido legal lo aporta el usuario | usuario |

---

## 13. Ampliación T-113: fecha de nacimiento y mayoría de edad para comprar (RF01.07, D-041 P-8)

> Estado: **PROPUESTO**. Lo implementado (§1–§12) no cambia. Las reglas marcadas "hipótesis" dependen de las preguntas P-IDENTITY-4…8 (§13.12); con la opción recomendada, esta sección es la especificación cerrada. Aprueban el contrato backend-lead y frontend-lead; el alcance, el Leader y el usuario.

### 13.1 Alcance

- **Incluye:** `birth_date` en el perfil (lectura y escritura por su dueño en `/me`); la comprobación de 18 años cumplidos (fecha de Lima) al crear un pedido; el caso de uso `EnsureAdult` que orders consume; el tratamiento como dato personal (Ley 29733, RNF10).
- **No incluye:** verificación documental de la edad (la fecha es **declarada**, ver §13.9); lectura por el administrador (la daría UC-IDENTITY-06, Fase 5, y no existe ruta de administración de perfiles); corrección de la fecha por el administrador (hipótesis P-IDENTITY-5: procedimiento documentado, tarea futura); la interfaz (T-131 y `/cuenta`); la política de supresión (P-IDENTITY-1 y orders R-5).

### 13.2 Casos de uso

| ID | Actor | Entrada | Resultado | Errores | RF |
|---|---|---|---|---|---|
| UC-IDENTITY-07 | Cliente o administrador | `PATCH /me` con `birth_date` | Fecha guardada si no había una; con la misma fecha, 200 sin cambios | 401, 409 `birth_date_locked`, 422 | RF01.07 |
| UC-IDENTITY-08 | Orders (caso de uso `EnsureAdult`, al crear un pedido) | `user_id`, `now` | Sin resultado si tiene 18 años cumplidos en la fecha de Lima de `now` | `BirthDateRequired`, `Underage` (orders: 409 `birth_date_required` / `underage`) | RF01.07 |
| UC-IDENTITY-02 (ampliado) | Cliente | `GET /me` | `ProfileOut` incluye `birth_date` (`null` si no hay) | 401 | RF01.06, RF01.07 |

### 13.3 Reglas

- **IDENTITY-R6 (formato):** `birth_date` entra y sale como `YYYY-MM-DD` (10 caracteres ASCII `[0-9]`, fecha de calendario real). Se rechazan con 422: hora o zona (`1990-05-17T00:00:00`), otros formatos (`17/05/1990`, `1990-5-17`, `19900517`), dígitos no ASCII, fechas inexistentes (`2001-02-29`), números, booleanos, cadenas vacías, con espacios sobrantes y `null`. `fromisoformat` de Python **no** basta (acepta `19900517`): se exige la expresión regular y después se valida el calendario.
- **IDENTITY-R7 (rango):** no posterior a la fecha de hoy en Lima y con **≤ 120 años cumplidos** (`MAX_AGE_YEARS = 120`). Hoy en Lima = `(now UTC − 5 h).date()`, con la hora del servidor (`UpdateProfile` ya recibe un reloj), nunca la del cliente. La BD añade `CHECK (birth_date >= DATE '1900-01-01')` (un `CHECK` no puede usar `now()`).
- **IDENTITY-R7b (menores, D-045 P-IDENTITY-7, Leader 2026-11-27):** `PATCH /me` rechaza una fecha con **menos de 18 años cumplidos** en Lima con 422 `type` **`birth_date_underage`**, sin escribir nada (ni la fecha ni el resto de campos), con un `msg` fijo que no repite el valor. El formulario de registro lo impide antes, pero la regla vive en el backend: de un menor no se guarda la fecha.
- **IDENTITY-R8 (mayoría de edad):** `MAJORITY_AGE = 18` años **cumplidos** en la fecha de Lima del momento de la comprobación (capacidad de ejercicio plena, Código Civil art. 42). Se cumple desde las 00:00 de Lima del día del cumpleaños; quien nació un 29 de febrero cumple el 1 de marzo en los años no bisiestos (hipótesis conservadora). Fórmula: `años = hoy.year − nac.year − ((hoy.month, hoy.day) < (nac.month, nac.day))`. Atajo heredado de orders R5: Lima = UTC−5 fijo (sin horario de verano); revisar si cambia la regla horaria.
- **IDENTITY-R9 (quién lee y escribe):**
  - **Escribe** solo su dueño, por `PATCH /me` (la identidad sale del token, R1). Ningún otro módulo escribe `app.profiles` (§2).
  - **Lee** su dueño (`GET /me`) y, cuando exista UC-IDENTITY-06, el administrador. **Ningún otro módulo la lee**: orders recibe `EnsureAdult`, que **no devuelve ni la fecha ni la edad** (solo lanza o no).
  - **No sale** en: logs, auditoría, listados, el cuerpo ni `details` de ningún error (ni de 422 ni de 409), pedidos, pagos, el asistente de IA (datos mínimos al proveedor, RNF10) ni el correo. Una 422 no repite el valor recibido (`validation_error.details` ya no lleva `input`, T-019).
  - `GET` y `PATCH /me` responden `Cache-Control: no-store` (llevan datos personales; mismo criterio que payments).
- **IDENTITY-R10 (inmutabilidad, hipótesis P-IDENTITY-5):** se fija **una vez**. Con la fecha ya guardada, el mismo valor es idempotente (200) y uno distinto → 409 `birth_date_locked`. Evita que un menor cambie la fecha para pasar la comprobación. La rectificación (derecho ARCO) se pide al administrador, que hoy solo puede hacerla por un procedimiento documentado (SQL con registro en auditoría **sin el valor**: `{"changed": true}`); un endpoint de administración queda como tarea futura. La fijación es atómica (`UPDATE … WHERE birth_date IS NULL`): dos solicitudes simultáneas con fechas distintas dejan una sola.
- **IDENTITY-R11 (sin borrado por PATCH):** `birth_date: null` → 422 (como `preferences`). Solo se borra al suprimir la cuenta (P-IDENTITY-1 y orders R-5; hipótesis: se elimina con el perfil o se anonimiza si hay pedidos).
- **IDENTITY-R12 (perfil sin fecha):** es válido (clientes anteriores a T-113 y altas sin fecha). Puede navegar y usar el carrito; no puede crear pedidos (R13).
- **IDENTITY-R13 (dónde se exige, ver §13.8):** en `CreateOrder` (UC-ORDERS-01), antes de tocar el carrito o el stock. Sin fecha → `birth_date_required`; menor → `underage`.
- **IDENTITY-R14 (auditoría):** en el MVP identity no audita la fijación de la fecha (identity no escribe en auditoría hoy y hay que evitar el valor). Si más adelante se audita (corrección por el administrador), `before` y `after` serán `{"changed": true}` sin la fecha. Una prueba comprueba que ninguna fila de `app.audit_log` contiene la fecha.

### 13.4 Modelo de dominio (`identity/domain.py`)

- `Profile` gana `birth_date: date | None = None`.
- Constantes `MAJORITY_AGE = 18`, `MAX_AGE_YEARS = 120`, `MIN_BIRTH_DATE = date(1900, 1, 1)` y `_LIMA = timezone(timedelta(hours=-5))` (propia: el dominio no importa el de orders).
- Funciones puras `lima_today`, `parse_birth_date`, `age_on`, `check_birth_date_range`, `is_adult` y los errores `BirthDateInvalid(ProfileError)`, `BirthDateLocked`, `BirthDateRequired`, `Underage` (firmas exactas en `STATUS.md`, T-138).
- `AgeRequirementError` es la base de `BirthDateRequired` y `Underage`; ninguna lleva la fecha ni la edad.

### 13.5 Persistencia (migración `0012`, aditiva y reversible)

```
app.profiles  (+)
  birth_date  date  NULL   CHECK (birth_date >= DATE '1900-01-01')   -- ck_profiles_birth_date_range
```

- `ADD COLUMN … NULL` sin valor por defecto: solo metadatos, sin reescribir la tabla; los clientes existentes quedan en `NULL` (R12).
- `downgrade`: quita el `CHECK` y la columna. **Destruye los datos de la columna**: en un entorno con clientes reales exige copia previa y aprobación del usuario (skill `database-migration-review`). Sin índice (no se consulta por fecha). Los privilegios de `valmont_app` ya son a nivel de tabla (`0006`).
- La fecha vive **solo en `app.profiles`**; no se copia a pedidos, pagos ni auditoría.

### 13.6 Dependencias

- **Expone:** `EnsureAdult` y las excepciones `BirthDateRequired` y `Underage` por `identity/application.py`; el proveedor `get_ensure_adult` en `identity/adapters/wiring.py` (`modules.md` §3, excepción 7, como orders para payments). Orders ya depende de identity (`modules.md` §3).
- **Consume:** nada nuevo.

### 13.7 Contrato API (PROPUESTO)

| Método | Ruta | Cambio | Errores nuevos |
|---|---|---|---|
| GET | `/api/v1/identity/me` | `ProfileOut.birth_date: string \| null` (`YYYY-MM-DD`) | — |
| PATCH | `/api/v1/identity/me` | `ProfileUpdateIn.birth_date` (opcional, no nulo, `YYYY-MM-DD`) | 409 `birth_date_locked`; 422 con `loc ["body","birth_date"]` |

- Errores 422 de `birth_date`: los de formato (R6) con `type` `value_error`; los de rango con `type` **`birth_date_future`**, **`birth_date_too_old`** y **`birth_date_underage`** (R7b) (el frontend traduce por `type`, T-019). El `msg` no repite el valor.
- `409 birth_date_locked`: `{"error": {"code": "birth_date_locked", "message": "La fecha de nacimiento ya está registrada y no se puede cambiar.", "details": null}}`. Declarado en el OpenAPI de `PATCH /me`.
- Si el cuerpo trae otros campos y `birth_date` falla, no se escribe **nada** (una sola transacción por solicitud; la excepción deshace todo).
- **Orders (`POST /api/v1/orders`), errores nuevos (409, formato común, `details: null`):** `birth_date_required` ("Indica tu fecha de nacimiento para comprar.") y `underage` ("Debes tener 18 años cumplidos para comprar."). Ninguno lleva la fecha ni la edad. Se declaran en el OpenAPI junto a los otros 409 del alta. (Nombres alternativos si el Leader los prefiere: un único `age_not_verified`; se descartó porque la interfaz necesita distinguir "falta el dato" de "no puede comprar".)

### 13.8 Dónde se exige: análisis y propuesta

| Opción | A favor | En contra |
|---|---|---|
| **Al crear el pedido (propuesta)** | Es el momento en que el cliente se compromete y se reserva stock; un menor no llega a bloquear stock. Un solo punto y un solo módulo auditado que se toca. El pedido repetido por clave (200) no se vuelve a comprobar. | Un pedido `pendiente_pago` creado antes del despliegue podría pagarse sin comprobación durante ≤ 30 min (ventana de pago); es despreciable. |
| Al pagar | Defensa en profundidad. | Toca también payments (otro módulo auditado), añade un error al contrato de pago y un fallo tardío en la interfaz (después de reservar). Con R10 (fecha inmodificable) un pedido que pasó la comprobación sigue siendo válido al pagar. |
| En los dos sitios | Lo más estricto. | Doble coste y dos contratos; sin ganancia mientras la fecha no se pueda cambiar. |

**Propuesta:** solo al crear el pedido. Añadir el pago solo si el usuario elige que la fecha sea editable (P-IDENTITY-5, opción A).

**Cambio mínimo en orders** (lo hace T-139; orders está auditado):
1. `CreateOrder.__init__` recibe `adult: EnsureAdult` como **último** parámetro.
2. En `__call__`, justo después de `find_by_key` (repetición de clave) y **antes** de `PickupUnavailable` y de `PrepareCheckout`: `self._adult(user_id, now)` (el mismo `now` del reloj de la BD).
3. `_translated()` traduce `BirthDateRequired` → 409 `birth_date_required` y `Underage` → 409 `underage`; el OpenAPI (`_CONFLICT`) los documenta.
4. `get_create_order` añade `Depends(get_ensure_adult)`.
5. Orden de errores resultante: repetición (200) → edad → recojo no disponible → carrito vacío → … Hay que documentarlo en orders SPEC §3 (UC-ORDERS-01, errores) y en una regla ORDERS-R21 (a cargo del Leader, fuera de esta carpeta).

### 13.9 Seguridad y privacidad (Ley 29733, ISO/IEC 27001 y 27701)

- **Finalidad declarada:** verificar la mayoría de edad para comprar. `frontend/src/data/legal.ts` (sección "Datos que tratamos y su finalidad") ya dice "Fecha de nacimiento: verificar que eres mayor de edad para comprar. No se usa con fines comerciales."; es coherente con esta SPEC. **Faltan en el texto de demostración** (aviso para frontend-lead; aquí no se cambia): el plazo de conservación de este dato, que se pide en el registro bajo consentimiento, que no se comparte con terceros ni con el asistente de IA, y que la rectificación se solicita por el correo de contacto (R10). Lo revisará un abogado antes de producción (D-041 P-9).
- **Consentimiento:** el registro ya guarda `privacy_version` y `privacy_accepted_at`; la fecha se pide en el mismo formulario bajo ese consentimiento (la versión de la política debe subir si cambia el texto).
- **Minimización:** solo la fecha, sin documento de identidad; no se devuelve la edad calculada; el mensaje de `underage` no revela cuántos años tiene.
- **Confidencialidad:** `ProfileOut` solo la entrega al dueño (la identidad sale del token); sin ruta de lectura por otro usuario; `no-store`; sin registro del cuerpo (`hide_parameters=True` ya evita volcarla en los errores de SQLAlchemy).
- **Tránsito por Supabase Auth (riesgo R-IDENT-2):** con confirmación de correo no hay sesión al registrarse, así que, si se pide en el registro (P-IDENTITY-6 A), la fecha viaja en `user_metadata` hasta `/auth/callback`. Ahí queda en `raw_user_meta_data` y en el claim `user_metadata` de cada token mientras no se borre. Mitigación obligatoria para T-131: el callback la envía al backend y después la **borra** de los metadatos (`auth.updateUser({ data: { birth_date: null } })`), nunca la pone en una URL ni en un log, y el backend **no confía** en ese claim (solo acepta la fecha por `PATCH /me`, que la valida). Alternativa sin este riesgo: pedirla después de confirmar el correo (P-IDENTITY-6 B).
- **Declarada, no verificada:** cualquiera puede escribir una fecha falsa; el control es de buena fe y deja constancia. Si el negocio exige más (documento), es otra tarea.
- **Menores:** los datos de menores tienen protección reforzada; ver P-IDENTITY-7.
- **Supresión:** entra en la política pendiente (orders R-5, P-IDENTITY-1): al cerrar la cuenta se borra o anonimiza; con pedidos, el FK `RESTRICT` obliga a decidirlo antes de producción.

### 13.10 Criterios de aceptación

- [ ] **CA-IDENTITY-07** (UC-07; RF01.07): `PATCH /me {"birth_date": "1990-05-17"}` → 200 con `birth_date: "1990-05-17"`; `GET /me` lo devuelve; sin fecha, `null`.
- [ ] **CA-IDENTITY-08** (R6): `17/05/1990`, `1990-5-17`, `19900517`, `1990-05-17T00:00:00`, `1990-05-17T00:00:00Z`, `2001-02-29`, `""`, ` 1990-05-17`, `１９９０-05-17`, `19900517` (número), `true` y `null` → 422 `validation_error` con `loc ["body","birth_date"]`; ni `message` ni `details` contienen el valor enviado.
- [ ] **CA-IDENTITY-09** (R7): con reloj fijo, mañana de Lima → 422 `birth_date_future`; hoy de Lima → 422 `birth_date_underage` (R7b); 18 años cumplidos hoy en Lima → 200 y 18 años mañana → 422 `birth_date_underage`; exactamente 120 años → 200; 121 años → 422 `birth_date_too_old`; `1899-12-31` → 422; el `CHECK` de la BD rechaza `1899-12-31` insertado directamente.
- [ ] **CA-IDENTITY-10** (R7, zona): con `now = 2026-11-28T03:00Z` (22:00 del 27 en Lima), `2026-11-28` → 422 `birth_date_future`; con `now = 2026-11-28T05:00Z` (00:00 del 28 en Lima) → 200.
- [ ] **CA-IDENTITY-11** (R10, hipótesis): con la fecha fijada, otra distinta → 409 `birth_date_locked` y el valor original intacto; la misma → 200; dos solicitudes simultáneas con fechas distintas → una gana y la otra recibe 409 (integración, dos sesiones).
- [ ] **CA-IDENTITY-12** (atomicidad): `PATCH` con `birth_date` bloqueada y `full_name` nuevo → 409 y `full_name` sin cambiar; con `full_name` inválido y `birth_date` válida → 422 y nada escrito.
- [ ] **CA-IDENTITY-13** (R9, privacidad): durante un `PATCH` correcto, uno 422 y uno 409, ningún registro de log (todos los niveles) ni fila de `app.audit_log` contiene la fecha; `GET` y `PATCH /me` llevan `Cache-Control: no-store`; con el token de A, `GET /me` solo devuelve la fecha de A; el OpenAPI declara `birth_date` y el 409.
- [ ] **CA-IDENTITY-14** (UC-08; R8): `EnsureAdult` sin fecha → `BirthDateRequired`; el día anterior al 18.º cumpleaños (fecha de Lima) → `Underage`; el día del cumpleaños a las 00:00 de Lima → sin error; nacido el 29-02-2008: el 28-02-2026 → `Underage` y el 01-03-2026 → sin error; `now` sin zona horaria → `ValueError`; la excepción no contiene la fecha ni la edad.
- [ ] **CA-IDENTITY-15** (R13; RF01.07): `POST /orders` con carrito válido: sin fecha → 409 `birth_date_required`; menor → 409 `underage`; adulto → 201 como hoy. En los dos 409 no hay fila en `orders`, no se reserva stock, el carrito queda intacto y no hay entrada de auditoría; `details` es `null`.
- [ ] **CA-IDENTITY-16** (R13, orden): un menor con carrito vacío recibe `underage` (no `empty_selection`); con `pickup` sin boutique, `underage`; repetir la clave de un pedido existente → 200 sin invocar `EnsureAdult`.
- [ ] **CA-IDENTITY-17** (migración): `upgrade 0012` añade la columna `NULL` y los perfiles existentes quedan en `NULL`; `downgrade 0011` la quita; `alembic check` sin diferencias; `valmont_app` puede escribir `birth_date` (`tests/test_app_role.py`).
- [ ] **CA-IDENTITY-18** (aislamiento): `grep -rn birth_date backend/src/valmont/modules` solo da resultados dentro de `modules/identity/`, salvo los nombres del error `BirthDateRequired` y del código `birth_date_required` en orders (el dato nunca sale de identity); orders solo importa `EnsureAdult`, `BirthDateRequired` y `Underage`. Una entrada inválida (`Idempotency-Key` o cuerpo) responde 422 antes que el 409 de edad, porque FastAPI valida antes de ejecutar el caso de uso (T-139).

### 13.11 Plan de pruebas (las escribe qa-reviewer, D-033)

- **Unitarias (dominio y aplicación):** `parse_birth_date` (la lista de CA-08), `age_on`, `check_birth_date_range`, `is_adult` con fechas límite: día antes y día del cumpleaños, 29 de febrero, año bisiesto, 120 años, frontera de Lima (UTC−5). `UpdateProfile` con repositorio falso y reloj fijo: fija, repite, bloqueada, rango, `birth_date` más otros campos. `EnsureAdult` con repositorio falso.
- **HTTP:** CA-07, 08, 09, 12 y 13 con `TestClient`; el 422 con el formato común; OpenAPI.
- **Integración (`-m integration`):** persistencia de `birth_date`, `CHECK` de la BD, `set_birth_date_if_unset` concurrente (dos sesiones), reversibilidad de `0012`, `test_app_role`; en orders, `CreateOrder` con `EnsureAdult` real contra la BD (CA-15, CA-16) y un recorrido `journey` con un adulto.
- **Regresión de orders:** los constructores de `CreateOrder` en `tests/orders/` reciben el nuevo parámetro; ninguna expectativa existente cambia (sus clientes de prueba pasan a tener `birth_date` de adulto).
- **Seguridad (qa-reviewer, a fondo por tocar orders):** la fecha ausente de logs, auditoría y errores; un cliente no puede leer ni escribir la de otro (el cuerpo no admite `user_id`); intento de cambiar la fecha tras la compra.
- **E2E manual (el Leader, con Supabase local):** registro → confirmación → `PATCH` con la fecha → `POST /orders` con un adulto (201) y con un menor (409 `underage`); cuenta antigua sin fecha → 409 `birth_date_required`.

### 13.12 Preguntas abiertas (para el usuario; el Leader las formula)

| ID | Pregunta | Opciones | Recomendada | Decide |
|---|---|---|---|---|
| P-IDENTITY-4 | **Clientes que ya existen sin fecha.** | A) Se les pide antes de su primera compra: `birth_date_required` y la interfaz los lleva a `/cuenta`. B) Se les bloquea todo el sitio privado hasta completarla. C) Se asume mayor de edad (contradice D-041). | **A**: no estorba a quien solo navega y la regla se cumple en el único punto donde importa. | usuario |
| P-IDENTITY-5 | **¿Se puede corregir la fecha?** | A) Libre: el cliente la cambia cuando quiera (un menor podría cambiarla para comprar; haría falta exigirla también al pagar). B) Una sola vez; la corrección la hace soporte o el administrador (derecho de rectificación, Ley 29733). C) Editable solo hasta el primer pedido (exige que identity sepa de los pedidos: dependencia circular). | **B**: cierra la trampa más simple y cumple ARCO por canal humano; coste: más adelante hay que escribir un endpoint de administración (mientras tanto, el procedimiento SQL documentado). | usuario |
| P-IDENTITY-6 | **¿Se exige al registrarse o solo al comprar?** | A) Obligatoria en el registro (Figma y D-041): viaja en `user_metadata` hasta `/auth/callback` y allí se borra (R-IDENT-2). B) Se pide al confirmar el correo, en un paso "completa tu perfil", sin pasar por `user_metadata`. C) Solo al comprar. | **A**, por coherencia con el diseño y D-041; B si la revisión de seguridad rechaza el tránsito por `user_metadata`. | usuario |
| P-IDENTITY-7 | **¿Puede un menor crear una cuenta?** | A) No: el formulario lo rechaza sin enviar nada y no se guarda su fecha (minimización; la regla de compra sigue en el backend por si alguien usa la API directa). B) Sí, puede navegar pero no comprar (se guarda su fecha). | **A**: guarda menos datos de menores, que tienen protección reforzada (a validar con asesoría legal antes de producción). | usuario |
| P-IDENTITY-8 | **Alcance de la comprobación.** | A) Solo al crear el pedido (§13.8). B) También al pagar. | **A** mientras la fecha no sea editable. | Leader / backend-lead |

## 14. Ampliación T-221: recuperación de contraseña (RF01.04, D-068)

- **Flujo:**
  1. `/ingresar` enlaza «¿Olvidaste tu contraseña?» con `/recuperar`.
  2. `/recuperar` (POST con Origin y correo válidos) llama a `resetPasswordForEmail(email, { redirectTo: <origen>/auth/callback?type=recovery&next=/nueva-contrasena })` y muestra **siempre** el mismo aviso neutro.
  3. El enlace del correo (plantilla `recovery.html`) vuelve a `/auth/callback`, que canjea el código (PKCE) y, con `type=recovery`, redirige a `/nueva-contrasena` sin tocar el perfil; si el canje falla, a `/recuperar?error=enlace`.
  4. `/nueva-contrasena` pide la contraseña nueva y su confirmación (mismas reglas que el registro: 6–1024 caracteres, iguales), llama a `updateUser({ password })`, cierra las demás sesiones con `signOut({ scope: 'others' })` y lleva a `/cuenta`, donde un aviso confirma el cambio.
- **R-IDENT-REC-1 (sesión de recuperación):** `/nueva-contrasena`, en GET y en POST, exige una sesión cuyo access token lleve en `amr` una entrada `method` = `recovery` con `timestamp` de hace 15 minutos o menos. Si no es así, 303 a `/recuperar?error=enlace`, sin formulario ni cambio.
- **R-IDENT-REC-2 (sin enumeración):** `/recuperar` responde lo mismo, con el mismo estado, exista o no la cuenta, y también si Auth contesta que el correo no existe. Solo distingue Auth inalcanzable (sin respuesta, o 502/503/504 de la pasarela) con el aviso de servicio no disponible. Cualquier otro error de Auth responde como el éxito, porque depende de que la cuenta exista: el 429 del intervalo mínimo entre envíos a un mismo usuario (hallazgo de QA en T-221) y el 500 de un fallo de SMTP. Con sesión iniciada, `/recuperar` lleva a `/cuenta`, salvo un GET con `?error=enlace`.
- **R-IDENT-REC-3 (mismo navegador):** con PKCE, el enlace solo funciona en el navegador donde se pidió. En otro, el aviso de enlace no válido lo dice («ábrelo en el mismo navegador donde lo pediste»).
- **Criterios de aceptación:**
  - [ ] **CA-IDENTITY-19** (E2E, Mailpit): pedir la recuperación → correo «Restablece tu contraseña de Valmont» → enlace → `/nueva-contrasena` → contraseña nueva → `/cuenta` con el aviso → cerrar sesión → ingresar con la nueva sí y con la antigua no.
  - [ ] **CA-IDENTITY-20** (R-IDENT-REC-2): un correo sin cuenta recibe el mismo estado y el mismo texto que uno con cuenta, y no se envía correo.
  - [ ] **CA-IDENTITY-21** (R-IDENT-REC-1): con una sesión normal, ingresada con contraseña, `/nueva-contrasena` (GET y POST) → 303 a `/recuperar?error=enlace` y la contraseña no cambia; sin sesión, lo mismo; una sesión de recuperación de hace más de 15 minutos, lo mismo.
  - [ ] **CA-IDENTITY-22** (cierre de sesiones): otra sesión del mismo cliente, abierta antes del cambio, deja de servir: su refresh falla y vuelve a `/ingresar`.
  - [ ] **CA-IDENTITY-23** (validación y errores): contraseña corta, larga o distinta de la confirmación → 422 con el mensaje en el campo; `same_password` → «Elige una contraseña distinta de la anterior»; Origin ajeno → 403; un cuerpo que no es un formulario → 415; un enlace caducado o usado → `/recuperar?error=enlace` con el aviso; axe sin violaciones en `/recuperar` y `/nueva-contrasena`.

## 15. Ampliación T-225: clientes en el backoffice (RF13.04, D-069)

> Estado: APROBADO (D-069, D-070: P-IDENTITY-9 = A, P-IDENTITY-10 = D, P-IDENTITY-11 = A). Solo lectura: ningún endpoint de esta sección escribe en `app.profiles`.

### 15.1 Alcance

- **Incluye:** listado paginado de perfiles con búsqueda por nombre o correo; detalle de un perfil con los datos de D-069.2; la auditoría de abrir ese detalle (D-069.3); la lectura del correo desde Supabase Auth; el puerto `ActorDirectory` que usa audit para mostrar al actor de cada entrada (audit SPEC §13).
- **No incluye (D-069):** cambiar el rol, bloquear o editar a un cliente; carrito, lista de deseos y gustos del asistente. Tampoco `preferences` del perfil (estilo, presupuesto y materiales): D-069.2 no las nombra y se aplica la minimización (IDENTITY-R19); se añaden si el usuario lo pide.
- **Los pedidos del cliente** no pasan por identity: el frontend usa el filtro `user_id` de `GET /api/v1/orders/admin` (orders SPEC §3 y ORDERS-R22).

### 15.2 Casos de uso

| ID | Actor | Entrada | Resultado | Errores | RF |
|---|---|---|---|---|---|
| UC-IDENTITY-09 | Admin | `GET /api/v1/identity/admin/customers?q&role&page&page_size` | Página de perfiles (nombre, correo, rol, alta y, si P-IDENTITY-10 = D, nº de pedidos), el más reciente primero. No se audita (D-069.3) | 401, 403, 422 | RF13.04 |
| UC-IDENTITY-10 | Admin | `GET /api/v1/identity/admin/customers/{user_id}` | Perfil completo de D-069.2 y una entrada `identity.customer_viewed` en la misma transacción | 401, 403, 404, 422 | RF13.04, RF14.01 |

UC-IDENTITY-06 queda cubierto por estos dos.

### 15.3 Reglas de negocio

- **IDENTITY-R15 (solo lectura y solo administrador):** las dos rutas cuelgan de `require_admin` (RF13.02). Un cliente recibe 403 y sin token 401. No hay ruta de escritura sobre clientes.
- **IDENTITY-R16 (listado):** incluye todos los perfiles, también los `admin` (la columna rol los distingue; el filtro opcional `role` los separa). Orden `created_at DESC, user_id DESC`. `page` 1–1000, `page_size` 1–50 (20 por defecto); una página posterior a la última devuelve `items: []` con el `total` real (como ORDERS-R17).
- **IDENTITY-R17 (búsqueda `q`):** se recorta; vacío equivale a ausente; máximo 100 caracteres; con caracteres Cc, Cs o Cf (`has_unsafe_chars`) → 422 `validation_error` con `loc ["query","q"]`. Coincidencia por **subcadena** de todo `q`: en el nombre, sin tildes ni mayúsculas (`app.f_unaccent` + `ILIKE`), **o** en el correo, sin mayúsculas. `%`, `_` y `\` son literales. Sin tokenizar ni fuzzy.
- **IDENTITY-R18 (auditar la apertura):** `GetCustomer` lee el perfil y, solo si existe, registra con `AuditRecorder` (misma transacción, AUDIT-R1) `AuditEntry("identity.customer_viewed", "profile", str(user_id), admin.user_id, "admin", after={"scope": "profile"})`. Sin `before`, y el `after` no lleva ningún dato visto (P-IDENTITY-11). Una apertura = una entrada (sin deduplicar). Si el registro falla, la solicitud falla y no se devuelve el perfil: no hay lectura sin rastro. Un 404, 403, 401 o 422 no registra nada. El listado no registra nada (D-069.3). Un administrador que se abre a sí mismo también queda registrado.
- **IDENTITY-R19 (privacidad de la respuesta):** el detalle devuelve `birth_date` exacta, correo y teléfono, por lo que lleva `Cache-Control: no-store`, igual que el listado (correos). Esos valores no van a logs, a la auditoría ni a mensajes de error; ninguna de estas rutas admite cuerpo. El detalle no incluye `preferences`.
- **IDENTITY-R20 (el correo):** vive solo en `auth.users` (IDENTITY-R4: no se copia a `app.profiles`). Se lee por la vista `app.auth_emails` (§15.5); es `null` si el usuario de Auth no tiene correo (cuentas anónimas). Nunca se concede a `valmont_app` acceso directo a `auth` (los tests de T-158 siguen en pie).

### 15.4 Modelo de dominio y puertos (firmas públicas)

`identity/domain.py` (nuevo, dataclasses `frozen=True`):
```python
@dataclass(frozen=True)
class CustomerSummary:
    user_id: UUID; full_name: str | None; email: str | None
    role: Role; created_at: datetime
    order_count: int  # solo si P-IDENTITY-10 = D; si no, el campo no existe

@dataclass(frozen=True)
class CustomerDetail:
    profile: Profile; email: str | None

@dataclass(frozen=True)
class ActorInfo:
    user_id: UUID; role: str; name: str | None; email: str | None

class CustomerNotFound(Exception): ...
```
`identity/application.py` (se añade a `__all__`):
```python
@dataclass(frozen=True)
class CustomerQuery:
    q: str | None; role: Role | None; page: int; page_size: int

@dataclass(frozen=True)
class CustomerPage:
    items: tuple[CustomerSummary, ...]; total: int; page: int; page_size: int

class CustomerDirectory(Protocol):
    def search(self, query: CustomerQuery) -> CustomerPage: ...
    def get(self, user_id: UUID) -> CustomerDetail | None: ...

class ActorDirectory(Protocol):  # lo consume audit (audit SPEC §13.4)
    def describe(self, user_ids: Collection[UUID]) -> Mapping[UUID, ActorInfo]: ...  # solo los que existen
    def find_ids(self, term: str, limit: int) -> Sequence[UUID]: ...  # misma coincidencia que R17; como mucho `limit`

class ListCustomers:
    def __init__(self, directory: CustomerDirectory) -> None: ...
    def __call__(self, query: CustomerQuery) -> CustomerPage: ...

class GetCustomer:
    def __init__(self, directory: CustomerDirectory, audit: AuditRecorder) -> None: ...
    def __call__(self, admin: CurrentUser, user_id: UUID) -> CustomerDetail: ...  # CustomerNotFound
```
`identity/adapters/persistence.py`: `SqlCustomerDirectory(session)` y `SqlActorDirectory(session)`; `identity/adapters/wiring.py`: `get_customer_directory(session: SessionDep)` y `get_actor_directory(session: SessionDep)` (modules.md §3, excepción 7). `identity/adapters/admin_http.py` (nuevo): router `prefix="/api/v1/identity/admin"`, con `ListCustomers` y `GetCustomer` en sus proveedores y `AuditRecorderDep` (excepción 2).

### 15.5 Persistencia (migración `0016`, aditiva y reversible)

```
app.auth_emails  (vista, dueño: el rol de migraciones)
  SELECT id AS user_id, email::text AS email FROM auth.users
  GRANT SELECT ON app.auth_emails TO valmont_app      -- nada para anon, authenticated ni PUBLIC

app.profiles  (+)
  INDEX ix_profiles_created_at_user_id (created_at DESC, user_id DESC)
```
- **Por qué una vista:** una vista de PostgreSQL se ejecuta con los privilegios de su dueño. El rol de migraciones (`postgres`) tiene `SELECT` sobre `auth.users` (comprobado en el Supabase local: `postgres=ar*wdDxtm/supabase_auth_admin`; el stack de lanzamiento usa la misma imagen y la 0013 ya exige `REFERENCES` sobre esa tabla; `CREATE VIEW` sobre `auth.users` probada en una transacción deshecha). `valmont_app` ve solo `user_id` y `email`, sin `GRANT` por columna (skill `database-migration-review` §3) y sin tocar `auth`. `app` no está en `schemas` de la API de Supabase: la vista no se publica.
- **Precondición** (`DO $$`, como la 0013): `auth.users` existe, tiene la columna `email` y el rol de migraciones tiene `SELECT`; si no, `RAISE EXCEPTION` con un mensaje accionable. No se crea nada en `auth`.
- **Rendimiento:** la búsqueda por nombre y por correo es un escaneo con filtro: sin `pg_trgm` (extensión nueva, requiere aprobación) ni índice sobre `auth.users` (no es nuestra tabla; `users_email_partial_key` solo sirve para prefijos). Aceptable hasta decenas de miles de perfiles (la cartera de clientes de una boutique); `page_size ≤ 50` acota lo que viaja, y el `COUNT` usa los mismos filtros. `shortcut:` escaneo de `app.profiles` + `auth.users`; pasar a `pg_trgm` (índice GIN sobre el nombre y una copia del correo) si pasan de ~100 000 perfiles o la búsqueda supera 300 ms. El índice de `created_at` evita ordenar toda la tabla en el listado sin `q`.
- **Si P-IDENTITY-10 = D:** `order_count` sale de una consulta agrupada sobre los ≤ 50 ids de la página: `SELECT user_id, count(*) FROM app.orders WHERE user_id = ANY(:ids) GROUP BY user_id`, que usa `ix_orders_user_id_created_at`. Cuenta pedidos de cualquier estado. Identity solo lee esa columna (propuesta de excepción 10 de `modules.md` §3, a cargo del Leader).
- **`downgrade`:** `DROP INDEX` y `DROP VIEW`; no destruye datos.
- **Pruebas de BD (QA):** el `auth.users` mínimo de `tests/conftest.py` (`AUTH_STUB`) gana `email text` (con `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, porque `valmont_test` ya tiene el stub); `tests/test_app_role.py` suma la vista (solo `SELECT`) y comprueba que `anon`, `authenticated` y `PUBLIC` no la leen y que `valmont_app` sigue sin `USAGE` en `auth`.

### 15.6 Contrato API (PROPUESTO)

Prefijo `/api/v1/identity/admin`. Errores en el formato común y declarados en el OpenAPI (`ERROR_RESPONSES`): 401, 403, 404 (solo el detalle), 422, 503. Ambas respuestas llevan `Cache-Control: no-store`.

| Método | Ruta | Auth | Request | Response | Errores |
|---|---|---|---|---|---|
| GET | `/customers?q&role&page&page_size` | admin | `q` ≤ 100; `role` `customer` \| `admin`; `page` 1–1000; `page_size` 1–50 (20) | 200 `CustomerPageOut` | 401, 403, 422 |
| GET | `/customers/{user_id}` | admin | `user_id` UUID | 200 `CustomerDetailOut` | 401, 403, 404 `not_found`, 422 |

```jsonc
// CustomerPageOut
{"items": [CustomerSummaryOut], "total": 137, "page": 1, "page_size": 20}
// CustomerSummaryOut
{"user_id": "3f1c…", "full_name": "Ana Torres", "email": "ana@example.com", "role": "customer",
 "created_at": "2026-10-26T19:58:00Z", "order_count": 3}   // order_count solo con P-IDENTITY-10 = D
// CustomerDetailOut
{"user_id": "3f1c…", "full_name": "Ana Torres", "email": "ana@example.com", "phone": "+51987654321",
 "role": "customer", "birth_date": "1990-05-17", "privacy_version": "2026-11",
 "privacy_accepted_at": "2026-10-26T20:00:00Z", "marketing_opt_in": false,
 "created_at": "2026-10-26T19:58:00Z"}
```
- Los campos opcionales son `null` cuando no hay dato (`full_name`, `email`, `phone`, `birth_date`, `privacy_version`, `privacy_accepted_at`). Fechas UTC ISO 8601; `birth_date` `YYYY-MM-DD` (sin zona).
- Cambio **compatible** (rutas nuevas; `ProfileOut` de `/me` no cambia). Ninguna ruta acepta cuerpo; el `user_id` de la ruta nunca sustituye a la identidad del administrador (que sale del token).

### 15.7 Dependencias

- **Consume:** `AuditRecorder` (audit); la vista `app.auth_emails`; con P-IDENTITY-10 = D, `app.orders.user_id` en SQL.
- **Expone:** `ActorDirectory` por `identity/adapters/wiring.py` (lo importa `audit/adapters/admin_http.py`, excepción 7). Audit declara su propio puerto estructural equivalente (audit SPEC §13.4): no hay importación cruzada entre las dos `application` (identity ya importa de audit, y un ciclo rompería la carga).

### 15.8 Seguridad y privacidad (Ley 29733)

- **Autorización:** solo `require_admin`; los 401, 403 y 404 no revelan datos. El detalle de un `user_id` inexistente es 404 sin auditar.
- **Trazabilidad:** abrir un detalle deja actor, fecha y `request_id` (AUDIT-R4) sin copiar los datos. Un administrador que haga barridos (muchas aperturas) queda visible en la auditoría; el listado, que muestra correos, no se audita por D-069.3 (riesgo R-T225-1 aceptado).
- **Finalidad:** `/privacidad` limita la fecha de nacimiento a verificar la mayoría de edad. Mostrarla al administrador no es un uso comercial, pero el asesor legal debe confirmar que la consulta interna cabe en esa finalidad (nota del Leader en D-069).
- **Mínimos privilegios:** `valmont_app` solo gana `SELECT` en una vista de dos columnas; el acceso a `auth.users` sigue negado.
- **Inyección:** consultas parametrizadas; los comodines `LIKE` se escapan.

### 15.9 Criterios de aceptación

- [ ] **CA-IDENTITY-24** (UC-09; RF13.04, R15): con token de administrador, el listado devuelve todos los perfiles (clientes y administradores) con `user_id`, `full_name`, `email`, `role` y `created_at`, el más reciente primero; un cliente recibe 403 y sin token 401; la respuesta lleva `no-store`.
- [ ] **CA-IDENTITY-25** (R16): `page_size=51`, `page=0` y `page=1001` → 422; una página posterior a la última → `items: []` con el `total` real; `role=admin` solo devuelve administradores; `role=otro` → 422.
- [ ] **CA-IDENTITY-26** (R17): `q` encuentra por nombre sin tildes ni mayúsculas (`jose` halla «José Pérez»), por un fragmento del correo en cualquier caja y por subcadena; `%`, `_` y `\` no actúan de comodín; `q` con NUL o caracteres bidi → 422 `loc ["query","q"]`; 101 caracteres → 422; `q` en blanco equivale a sin filtro; `q` y `role` se combinan con AND y `total` cuenta lo filtrado.
- [ ] **CA-IDENTITY-27** (R20): el `email` coincide con `auth.users.email`; un usuario sin correo da `null`; `valmont_app` no tiene `USAGE` en `auth` ni `SELECT` en `auth.users`; solo `valmont_app` lee `app.auth_emails` (no `anon`, `authenticated` ni `PUBLIC`).
- [ ] **CA-IDENTITY-28** (UC-10): el detalle devuelve exactamente los campos de `CustomerDetailOut` (sin `preferences`), con `birth_date` exacta; `user_id` desconocido → 404 `not_found`; no UUID → 422; cliente → 403; `no-store`.
- [ ] **CA-IDENTITY-29** (R18; AUDIT-R1): cada detalle correcto inserta una fila de `app.audit_log` con `action = identity.customer_viewed`, `entity_type = profile`, `entity_id = user_id`, `actor_id` y `actor_role = admin` del solicitante, `before` nulo, `after = {"scope": "profile"}` y el `request_id`; abrirlo dos veces da dos filas; el listado, un 404, un 403, un 401 y un 422 no dejan fila; si `AuditRecorder` lanza una excepción la respuesta es 500 sin datos del perfil y no queda fila; un administrador que abre su propio detalle también queda registrado.
- [ ] **CA-IDENTITY-30** (R19): tras listar y abrir detalles, ninguna fila de `app.audit_log`, ningún registro de log (todos los niveles) ni mensaje de error contiene la fecha de nacimiento, el teléfono, el correo o el nombre del cliente; el OpenAPI declara ambas rutas con sus errores; `GET /me` no cambia de forma.
- [ ] **CA-IDENTITY-31** (migración `0016`): subir crea la vista y el índice; bajar a `0015` los quita; `alembic check` limpio; con la precondición incumplida (sin columna `email`) la migración aborta con el mensaje; `tests/test_app_role.py` actualizado.
- [ ] **CA-IDENTITY-32** (rendimiento): con 5 000 perfiles y sus usuarios de Auth, el listado con y sin `q` responde en menos de 300 ms y, con P-IDENTITY-10 = D, su plan consulta `app.orders` una sola vez.

### 15.10 Plan de pruebas (las escribe qa-reviewer, D-033)

- **Unitarias:** `ListCustomers` y `GetCustomer` con directorio y registrador falsos (auditar solo si existe; excepción del registrador; el administrador como actor).
- **HTTP (`TestClient`):** CA-24, 25, 26, 28 y 30 con directorios falsos, `dependency_overrides` de `require_admin` y tokens de las dos clases; OpenAPI.
- **Integración (`-m integration`):** `SqlCustomerDirectory` y `SqlActorDirectory` contra BD real (acentos, comodines, correo `null`, orden y paginación, `find_ids` con `limit`); CA-27, 29, 31 y 32; privilegios con `test_app_role`.
- **Seguridad (a fondo por exponer datos personales):** cliente contra ambas rutas; cuerpo ignorado; ausencia de datos personales en logs y auditoría; 404 sin fila; un barrido de aperturas visible en la auditoría.
- **E2E manual (Leader, Supabase local):** ingresar como administrador, abrir el listado y un detalle y ver la entrada en `/admin/auditoria`.

### 15.11 Decisiones técnicas por aprobar

| ID | Decisión | Opciones | Recomendada | Decide |
|---|---|---|---|---|
| P-IDENTITY-9 | **Cómo lee el backend el correo** (`auth.users`, que `valmont_app` no puede leer) | A) Vista `app.auth_emails` con los privilegios del dueño de la migración (esta SPEC). B) `GRANT SELECT (id, email) ON auth.users` a `valmont_app`: viola «nunca `GRANT` por columna», rompe los tests de T-158 y depende de un esquema que gestiona Supabase. C) API de administración de Auth con la clave de servicio: una llamada HTTP por página, sin búsqueda por correo ni transacción común, más latencia y un punto de fallo (503). D) Copiar el correo a `app.profiles`: contradice IDENTITY-R4, hay que sincronizar los cambios de correo con un disparador sobre `auth.users` y rellenar los existentes. | **A**: una migración, un permiso mínimo, búsqueda y orden en SQL; verificado que el rol de migraciones puede crearla en Supabase local. | usuario |
| P-IDENTITY-10 | **Número de pedidos en el listado** | A) Omitirlo (el detalle ya lista los pedidos con su filtro). D) Lectura SQL de `app.orders.user_id` agrupada por página, con una excepción nueva en `modules.md` §3 (precedente: reports, excepción 8). B) Puerto en orders que identity importe: crea un ciclo identity ↔ orders. | **D**: es barato (≤ 50 ids con un índice existente) y es lo que el usuario pidió «si es barato»; A si se prefiere cero excepciones. | usuario / Leader |
| P-IDENTITY-11 | **`after` de `identity.customer_viewed`** (AUDIT-R6 exige `before` o `after`) | A) `{"scope": "profile"}`: constancia de qué se vio, sin datos. B) `{"viewed": true}`, como el `{"changed": true}` de IDENTITY-R14. C) Relajar AUDIT-R6 y el `CHECK` de la BD para esta acción: toca la tabla de solo inserción. | **A**: sin cambio de esquema y deja sitio a otros ámbitos de lectura. | backend-lead |
