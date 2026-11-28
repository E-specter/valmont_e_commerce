# reports — Estado
> Fase: 5 (adelantada por D-052.2) · Estado del módulo: DONE (T-160…T-169 integradas) · Última actualización: 2026-11-28 module-coordinator (T-160)

## Plan

IDs reservados del módulo: **T-160–T-169** (D-052.2). En uso: los diez. Libres: ninguno (una corrección posterior pide un ID nuevo al Leader).

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-160 | SPEC de reports y descomposición en paquetes | module-coordinator | RF07, D-015, D-016, D-052 | IN_REVIEW |
| T-161 | Dominio y casos de uso: periodos, bloques, serie densa, `GetSalesReport`, `GetTopProducts`, `GetOrdersByStatus` y puertos | backend-dev + qa-reviewer | T-160 aprobada; E-1 registrada por el Leader; D-R1, D-R2, D-R3 | DONE (205cbcf) |
| T-162 | Migración de los dos índices y `SqlReportsReadModel` (las tres consultas SQL) | backend-dev + qa-reviewer | T-161 | DONE (893b022) |
| T-163 | Endpoints `GET /api/v1/reports/{sales,top-products,orders-by-status}`, esquemas, `require_admin`, `no-store` y registro en `main.py` | backend-dev + qa-reviewer | T-161 (T-162 para la integración real) | DONE (175b842) |
| T-164 | Verificación transversal del backend: integración con BD real, límites de Lima, seguridad, no-escritura y rendimiento | qa-reviewer | T-162, T-163 | DONE (6b7bba1) |
| T-165 | Diseño en Figma de `/admin/reportes` y del KPI «Ventas del período» (D-046) y actualización de `VIEWS.md` | frontend-lead | contrato §7 de la SPEC; D-R4, D-R8 | DONE (aprobado por el usuario, D-053) |
| T-166 | Cliente de API de reportes y utilidades de la pantalla (`admin-reports.ts`, `report-query.ts`, `report-format.ts`) | frontend-dev + qa-reviewer | contrato §7 aprobado (no necesita el backend; se coteja con el OpenAPI de T-163) | DONE (049a6a0) |
| T-167 | Pantalla `/admin/reportes` y activación del menú «Reportes» | frontend-dev + qa-reviewer | T-165 aprobada por el usuario, T-166 | DONE (fc08000) |
| T-168 | KPI «Ventas del período» del panel `/admin` (cierra H-B1) | frontend-dev + qa-reviewer | T-166, T-163 | DONE (0f84459) |
| T-169 | E2E de reportes: pantalla, KPI, menú, 401, 403 y axe | qa-reviewer | T-163, T-167, T-168 | DONE (f6a87f5) |

**Decisiones propias del módulo:** D-R1…D-R8 al usuario y E-1, E-2 y H-3 al Leader y backend-lead (SPEC §12 y §Decisiones de este STATUS). **Pendientes de registrar por el Leader** al aprobar: la excepción (8) en `docs/modules.md` §3 y una decisión (D-053) con las respuestas del usuario.

**Orden y paralelismo (rutas disjuntas, D-033):**
```
Ola 0   T-160 (esta) → aprobación del Leader / backend-lead / frontend-lead y respuestas D-R1…D-R8
Ola 1   T-161 ∥ T-165 ∥ T-166       (backend dominio ∥ diseño Figma ∥ cliente de API: tocan carpetas distintas)
Ola 2   T-162 ∥ T-163               (persistencia ∥ HTTP; se juntan en T-164) · T-167 cuando T-165 y T-166 estén integradas
Ola 3   T-164 ∥ T-168 · T-167       (T-168 necesita T-163 integrada)
Ola 4   T-169
```
- **QA y desarrollador reciben el mismo paquete** con las firmas cerradas (D-033): qa-reviewer escribe `backend/tests/reports/**`, `frontend/tests/**` y `frontend/e2e/**`; el desarrollador, solo código de producción.
- **Un archivo, un dueño:** `backend/src/valmont/main.py` solo T-163 (una línea de `include_router`); `frontend/src/lib/admin/nav.ts` solo T-167 (una línea, `reportes` → `enabled: true`); `lib/admin/dashboard.ts` y `DashboardKpis.astro` solo T-168; `docs/design_ui/VIEWS.md` solo T-165.
- **Migración:** solo T-162. Número de revisión: el siguiente libre en ese momento (T-158 de identity puede tomar `0013`).
- **Filas para `docs/agents/tasks.md`:** ya añadidas en esta rama (T-160…T-169).

## Decisiones que necesitan al usuario o al Leader

> Cada una se pregunta al usuario con sus opciones. Todas tienen la recomendación de module-coordinator; los argumentos están en la SPEC §4 y §12.

| ID | Decide | Pregunta | Opciones | Recomendada |
|---|---|---|---|---|
| D-R1 | Usuario | ¿A qué período se imputa un reembolso? (RF07.04, D-016: «lo pagado menos lo reembolsado») | (A) Al período en que se **pagó** el pedido: `neto = bruto − reembolsado` por pedido, siempre ≥ 0, sin cambiar `Money`; un reembolso posterior modifica la cifra del período pasado. (B) Al período en que se **reembolsó**: el reporte es de flujo de caja y no cambia hacia atrás, pero un período puede dar neto negativo y exige un importe con signo (cambio en `shared/money.py` o un tipo nuevo). | **A**: es lo que dice D-16 pedido a pedido, cabe en el contrato actual y el reembolso en el MVP es siempre total y de un pedido cancelado; B se hace después sin tocar los datos |
| D-R2 | Usuario | ¿Cómo se ordena «productos más vendidos» (RF07.02)? | (A) Parámetro `sort`: unidades por defecto e ingresos a elección; (B) solo unidades; (C) solo ingresos | **A**: relojería de lujo vende pocas unidades de ticket muy distinto; cuesta un parámetro y un selector |
| D-R3 | Usuario | Rango y valores por defecto de los reportes | (A) Máximo 366 días, por defecto los últimos 30 (con hoy); (B) máximo 92 días; (C) sin tope | **A**: un año completo con `group=month`; el tope protege la BD y el valor por defecto evita que el cliente calcule fechas |
| D-R4 | Usuario | ¿Gráfico en `/admin/reportes`? | (A) Solo tablas en el MVP; (B) gráfico de barras en SVG propio generado en el servidor, accesible, con la tabla equivalente debajo y sin dependencias; (C) librería de gráficos (Chart.js u otra): dependencia nueva, pide aprobación | **B**: el reporte de ventas por período se lee mejor y cuesta unas 60 líneas; si se recorta, queda la tabla (A) sin rehacer nada; C no aporta lo que justifique un paquete y JavaScript en el cliente |
| D-R5 | Usuario | KPI «Ventas del período» del panel (H-B1) | (A) `totals.net` de `GET /reports/sales` por defecto (últimos 30 días, 1 llamada más); (B) esperar T-141 (resumen único del panel); (C) mes en curso | **A**: cierra H-B1 sin endpoint nuevo; T-141 puede absorberla después; C obliga a calcular fechas de Lima en el cliente |
| D-R6 | Usuario | Exportación (CSV) | (A) Fuera del MVP (RF07 no la pide); (B) CSV de las tres tablas en el backend | **A**: ahorra una tarea y evita decidir el formato de importes para hojas de cálculo; se añade después con el mismo servicio |
| D-R7 | Usuario | Productos despublicados en el top | (A) Aparecen con la etiqueta «No disponible»; (B) solo se listan los publicados | **A**: es historia de ventas; ocultarlos hace que el top no cuadre con el total de ventas |
| D-R8 | Usuario | Diseño de la pantalla (no existe en Figma: el archivo `xRC4mg5JmdqlZ6mbv97kGO`, página `backoffice`, solo trae `bo/01…05` y la entrada `nav/Reportes`) | (A) frontend-lead diseña los frames en Figma y el usuario los aprueba antes de implementar (como D-046); (B) implementar sin Figma componiendo `DataTable`, `Field`, `Select` y `KpiCard` del backoffice | **A**: mismo proceso que el resto del backoffice; el diseño es una tarea corta (T-165) que corre en paralelo con T-161 |
| E-1 | Leader (con backend-lead) | Cómo lee reports los datos de orders y catalog | (A) Excepción (8) en `modules.md` §3: lectura SQL de las columnas del SPEC §6; (B) vistas de contrato en orders (`app.order_sales`) y catalog | **A**: mismo patrón que las excepciones (3)–(6); B añade una migración en otro módulo por la misma lectura |
| E-2 | backend-lead | Los índices `ix_orders_paid_at` (parcial) e `ix_orders_created_at` en una migración de T-162 | (A) Sí; (B) sin índices hasta medir | **A**: no destructiva y reversible; T-164 mide con `EXPLAIN` |
| H-3 | Leader | El pedido `pendiente_pago` vencido se cuenta como `expirado` sin escribir | (A) Sí (D-017); (B) por el estado guardado | **A** |

**Cómo se cierra H-B1:** el KPI «Ventas del período» usa `GET /reports/sales` (T-168), la pantalla `/admin/reportes` la crea T-167 y el menú pierde «Pronto» (D-B1). Tras T-165, `VIEWS.md` §12.2 (filas Panel y Reportes) y §12.5 (H-B1 → resuelta) las actualiza frontend-lead.

## Paquetes de tarea

### T-161 — Dominio y casos de uso de reports
- Objetivo: la lógica de períodos, bloques, serie densa, totales y orden del top existe sin BD ni HTTP y queda cubierta por pruebas unitarias.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: reports · Requisitos: RF07.01, RF07.02, RF07.03, RF07.04 · Decisiones: D-015, D-016, D-017, D-033, D-R1, D-R2, D-R3
- Leer: `docs/modules/reports/SPEC.md` §3–§5 y §7; `backend/src/valmont/modules/orders/application.py` (patrón de casos de uso, `Clock`, `AdminOrderQuery`) y `orders/adapters/persistence.py` (`_LIMA`, `_lima_midnight`); `docs/modules.md` §4.
- Contratos aplicables: SPEC §5 (dominio) y §7 (formas de salida, que consume T-163).
- Dependencias: SPEC aprobada; **E-1 registrada por el Leader en `docs/modules.md` §3 (excepción 8)**; D-R1, D-R2 y D-R3 contestadas (si D-R1 = B o D-R3 ≠ A el paquete se rehace).
- Puede modificar: `backend/src/valmont/modules/reports/__init__.py`, `domain.py` y `application.py` (nuevos).
- Protegido: todo lo demás, en especial `main.py`, `shared/`, los demás módulos, `migrations/**` y `backend/tests/**`. Sin dependencias nuevas.
- Resultado esperado: `domain.py` sin `fastapi`, `pydantic` ni `sqlalchemy`; `application.py` con los puertos y los tres casos de uso.
- Criterios de aceptación:
  - [ ] `ReportPeriod.resolve` aplica los valores por defecto del SPEC §3 y rechaza rango invertido, de más de 366 días y fuera de 2000–2100 con `InvalidReportPeriod`.
  - [ ] `bucket_starts` cubre día, semana (lunes) y mes, con extremos parciales, cruce de año y semana ISO 53, y devuelve la serie densa en orden ascendente.
  - [ ] `GetSalesReport` completa con ceros los bloques sin ventas, calcula `net = gross − refunded` y totales iguales a la suma de la serie; los importes son enteros ≥ 0.
  - [ ] `GetTopProducts` conserva el orden que entrega el puerto, numera `rank` 1…n y respeta `limit`.
  - [ ] `GetOrdersByStatus` devuelve los 8 estados en el orden de `ORDER_STATUSES` con 0 en los ausentes y `total` = suma.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas (contra las que escribe QA), en `valmont.modules.reports`:
  - `domain`: `MIN_DAY: date`, `MAX_DAY: date`, `MAX_DAYS: int = 366`, `LIMA: ZoneInfo`; `class ReportGroup(StrEnum)`: `DAY="day"`, `WEEK="week"`, `MONTH="month"`; `class TopSort(StrEnum)`: `UNITS="units"`, `REVENUE="revenue"`; `ORDER_STATUSES: tuple[str, ...]` (los 8, SPEC R9); `class InvalidReportPeriod(ValueError)`.
  - `domain.ReportPeriod` (dataclass congelada): campos `date_from: date`, `date_to: date`; `days -> int`; `@classmethod resolve(date_from: date | None, date_to: date | None, today: date) -> ReportPeriod`.
  - `domain.bucket_start(day: date, group: ReportGroup) -> date`; `domain.bucket_starts(period: ReportPeriod, group: ReportGroup) -> list[date]`; `domain.today_in_lima(now: datetime) -> date`.
  - Resultados (dataclasses congeladas): `SalesRow(period: date, orders: int, refunded_orders: int, gross: int, refunded: int)`; `SalesPoint(period: date, orders: int, gross: int, refunded: int)` con propiedad `net`; `SalesTotals(orders: int, refunded_orders: int, gross: int, refunded: int)` con `net`; `SalesReport(period: ReportPeriod, group: ReportGroup, totals: SalesTotals, series: list[SalesPoint])`; `TopProductRow(product_id: UUID, sku: str, name: str, status: str, units: int, revenue: int)`; `TopProduct(rank: int, product_id: UUID, sku: str, name: str, status: str, units: int, revenue: int)`; `TopProductsReport(period: ReportPeriod, sort: TopSort, items: list[TopProduct])`; `StatusCount(status: str, count: int)`; `OrdersByStatusReport(period: ReportPeriod, total: int, items: list[StatusCount])`.
  - `application`: `class Clock(Protocol)`: `now() -> datetime` (con zona, UTC); `class ReportsReadModel(Protocol)`: `sales(period: ReportPeriod, group: ReportGroup) -> list[SalesRow]`, `top_products(period: ReportPeriod, limit: int, sort: TopSort) -> list[TopProductRow]`, `orders_by_status(period: ReportPeriod) -> dict[str, int]` (el puerto ya entrega el top ordenado, SPEC R8, y los estados sin pedidos pueden faltar); `GetSalesReport(read_model: ReportsReadModel, clock: Clock)` con `__call__(date_from: date | None, date_to: date | None, group: ReportGroup = ReportGroup.DAY) -> SalesReport`; `GetTopProducts(read_model, clock)` con `__call__(date_from: date | None, date_to: date | None, limit: int = 10, sort: TopSort = TopSort.UNITS) -> TopProductsReport`; `GetOrdersByStatus(read_model, clock)` con `__call__(date_from: date | None, date_to: date | None) -> OrdersByStatusReport`.
- Pruebas obligatorias (qa-reviewer; `ruff format --check`, `ruff check`, `pytest -q`): `backend/tests/reports/test_domain.py` y `test_application.py` con un `ReportsReadModel` y un `Clock` falsos: un test por criterio y por borde del SPEC §11 (semana ISO 53, 29 de febrero, 366 días, 31 de diciembre).
- Diseño (frontend): no aplica.
- Revisión manual: ninguna (sin superficie).
- Seguridad: nada de datos personales en los tipos de resultado.
- Estado inicial: BLOCKED (aprobación de la SPEC y D-R1…D-R3) · Entrega: cambio preparado sin commit; `feat(reports): dominio y casos de uso de reportes (T-161)`.
- IDs reservados: ninguno.
- Escalar si: el reembolso deja de ser total (D-R1) o un estado nuevo de pedido aparece fuera de `ORDER_STATUSES`.

### T-162 — Migración de índices y `SqlReportsReadModel`
- Objetivo: las tres consultas agregadas devuelven lo que dice el SPEC contra la BD real, con los límites de día de Lima y con índices.
- Responsable: backend-dev (pruebas: qa-reviewer; la migración la revisa backend-lead con `database-migration-review`) · Módulo: reports · Requisitos: RF07.01–04 · Decisiones: D-015, D-016, D-017, E-1, E-2, H-3
- Leer: SPEC §4 (R1–R9), §6; `backend/migrations/versions/0010_orders.py` (nombres de índices, convenciones) y `0011_payments.py`; `backend/src/valmont/modules/orders/adapters/persistence.py` (filas, `_lima_midnight`, `SqlClock`); `backend/src/valmont/shared/product_snapshots.py` (patrón de tablas ligeras de solo lectura, `table()` y `column()`); `backend/migrations/env.py`.
- Contratos aplicables: puertos de T-161 (`ReportsReadModel`, `Clock`).
- Dependencias: T-161 integrada; excepción (8) registrada; E-2.
- Puede modificar: `backend/src/valmont/modules/reports/adapters/__init__.py` y `adapters/persistence.py` (nuevos); `backend/migrations/versions/<siguiente>_reports_indexes.py` (nueva; id secuencial, `--rev-id`); `backend/migrations/env.py` **solo** si hace falta registrar `persistence` (no declara tablas propias: probablemente nada).
- Protegido: `app.orders` y el resto de tablas (no se modifican columnas ni datos), las migraciones anteriores, los demás módulos, `main.py`, `backend/tests/**`.
- Resultado esperado: `SqlReportsReadModel` y `SqlClock` con tablas ligeras de solo lectura (`table()` y `column()`, nunca los modelos de otros módulos) y la migración de `ix_orders_paid_at` (`WHERE paid_at IS NOT NULL`) e `ix_orders_created_at`, con `downgrade` que los borra.
- Criterios de aceptación:
  - [ ] `sales` agrupa por `date_trunc(<grupo>, paid_at AT TIME ZONE 'America/Lima')::date`, filtra `paid_at` con `[lo, hi)` calculados desde medianoches de Lima y devuelve `refunded_orders`, `gross` y `refunded` por bloque; solo bloques con ventas (el dominio completa los vacíos).
  - [ ] `top_products` agrega solo líneas de pedidos con `paid_at` en el rango y `refunded_amount IS NULL`, une `app.products` (`sku`, `name`, `status` actuales) y ordena según SPEC R8, incluidos los desempates, con `LIMIT`.
  - [ ] `orders_by_status` filtra por `created_at` y cuenta como `expirado` el `pendiente_pago` con `expires_at <= now()` (R9); no escribe.
  - [ ] Cada método ejecuta **una** sentencia; `group` y `sort` no se interpolan en el SQL (valores enlazados o ramas fijas).
  - [ ] La migración es reversible, no toca datos y `alembic check` queda sin diferencias; el rol `valmont_app` no necesita permisos nuevos.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `valmont.modules.reports.adapters.persistence.SqlReportsReadModel(session: Session)` (implementa `ReportsReadModel`) y `SqlClock(session: Session)` (implementa `Clock`: `SELECT now()`). Migración: `upgrade()` crea los dos índices en el esquema `app`; `downgrade()` los borra.
- Pruebas obligatorias (qa-reviewer; ejecuta `ruff`, `pytest -q`, `pytest -m integration -q`, `alembic upgrade head`, `alembic downgrade -1`, `alembic check`): `backend/tests/reports/test_persistence.py` (integración, datos sembrados con los estados del SPEC §11 y los bordes `04:59:59Z`/`05:00:00Z`), una prueba de la migración y, en `backend/tests/test_migrations.py`, la presencia y el reverso de los índices.
- Diseño (frontend): no aplica.
- Revisión manual: ninguna.
- Seguridad: solo `SELECT`; ninguna columna personal; SQL parametrizado.
- Estado inicial: BACKLOG (READY al integrar T-161) · Entrega: preparado sin commit; `feat(reports): consultas agregadas e índices de lectura (T-162)`.
- IDs reservados: ninguno.
- Escalar si: `EXPLAIN` no usa los índices con volumen sembrado, o T-158 ocupó el id de la revisión.

### T-163 — Endpoints de reportes
- Objetivo: las tres rutas del SPEC §7 responden con el contrato, solo a administradores y sin caché.
- Responsable: backend-dev (pruebas: qa-reviewer; contrato: backend-lead y frontend-lead con `api-contract-review`) · Módulo: reports · Requisitos: RF07.01–04 · Decisiones: D-015, D-049, D-050
- Leer: SPEC §3, §7, §9; `backend/src/valmont/modules/orders/adapters/admin_http.py` (patrón de router de administración, `require_admin`, `ERROR_RESPONSES`, validación de fechas con `AppError("validation_error", …, 422, detail)`); `shared/errors.py`; `shared/money.py`; `main.py`.
- Contratos aplicables: SPEC §7.
- Dependencias: T-161 integrada (T-162 para el funcionamiento real; las pruebas HTTP usan casos de uso falsos).
- Puede modificar: `backend/src/valmont/modules/reports/adapters/http.py` (nuevo) y `backend/src/valmont/main.py` (**una** línea `include_router`, más el import).
- Protegido: `reports/domain.py`, `application.py`, `persistence.py`, `shared/`, los demás routers y `backend/tests/**`.
- Resultado esperado: router `/api/v1/reports`, esquemas Pydantic de salida con `Money` de `shared/money.py`, proveedores `Depends` que construyen los casos de uso con `SessionDep`, `SqlReportsReadModel` y `SqlClock`, y la conversión de `InvalidReportPeriod` en 422.
- Criterios de aceptación:
  - [ ] Las tres rutas devuelven las formas de SPEC §7, con `Money` (`amount` entero y `currency` `PEN` obligatoria en el OpenAPI), `period` y fechas en `YYYY-MM-DD`.
  - [ ] Cada ruta tiene `dependencies=[Depends(require_admin)]` y responde 401 sin token y 403 con un cliente.
  - [ ] Todas las respuestas 200 llevan `Cache-Control: private, no-store`.
  - [ ] `from`, `to` entre 2000-01-01 y 2100-12-31; `limit` 1–50; `group` y `sort` enumerados; un rango inválido responde 422 `validation_error` con `details[0].loc = ["query", "to"]` y sin `input`.
  - [ ] El parámetro `from` se declara con `alias="from"`; el OpenAPI lo publica como `from`.
  - [ ] El OpenAPI declara 401, 403, 422 y 503 con `ERROR_RESPONSES`; sin parámetros de usuario ni datos personales.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `GET /api/v1/reports/sales?from&to&group` → `SalesReportOut`; `GET /api/v1/reports/top-products?from&to&limit&sort` → `TopProductsOut`; `GET /api/v1/reports/orders-by-status?from&to` → `OrdersByStatusOut` (SPEC §7). `valmont.modules.reports.adapters.http`: `router`, `get_get_sales_report(session: SessionDep) -> GetSalesReport`, `get_get_top_products(session: SessionDep) -> GetTopProducts`, `get_get_orders_by_status(session: SessionDep) -> GetOrdersByStatus`. Esquemas: `SalesPointOut`, `SalesTotalsOut`, `SalesReportOut`, `TopProductOut`, `TopProductsOut`, `StatusCountOut`, `OrdersByStatusOut`.
- Pruebas obligatorias (qa-reviewer; `ruff`, `pytest -q`, `pytest -m integration -q`): `backend/tests/reports/test_http.py` (casos de uso falsos: contrato, 401/403/422, cabeceras, ausencia de datos personales, parámetros extremos) y la prueba de contrato del OpenAPI (rutas, enumerados, `require_admin` en todas, `ORDER_STATUSES` igual al CHECK).
- Diseño (frontend): no aplica.
- Revisión manual: ninguna (el usuario revisa la pantalla en T-167).
- Seguridad: SPEC §9; sin modo de pasar un `user_id`; no se registra el cuerpo ni datos del resultado en los logs.
- Estado inicial: BACKLOG (READY al integrar T-161) · Entrega: preparado sin commit; `feat(reports): API de reportes para administración (T-163)`.
- IDs reservados: ninguno.
- Escalar si: el frontend necesita un campo que el contrato no trae (se propone con `api-contract-review`; no se improvisa).

### T-164 — Verificación transversal del backend de reports
- Objetivo: el backend completo cumple CA-REPORTS-01…16 de punta a punta contra la BD real, incluidos seguridad, no-escritura y rendimiento.
- Responsable: qa-reviewer · Módulo: reports · Requisitos: RF07.01–04, RNF03, RNF10 · Decisiones: D-028, D-033
- Leer: SPEC §4, §9, §10, §11; `testing-and-quality-gates`; `backend/tests/orders/` (cómo se siembran pedidos pagados y cancelados con reembolso por la API y por SQL).
- Contratos aplicables: SPEC §7 y OpenAPI generado.
- Dependencias: T-162 y T-163 integradas.
- Puede modificar: `backend/tests/reports/**` (y `backend/tests/test_app_role.py` solo si el rol necesita una comprobación nueva).
- Protegido: todo `backend/src/**`; nunca se edita producción: los hallazgos se devuelven al Leader.
- Resultado esperado: veredicto con evidencia `comando → resultado` y los hallazgos clasificados.
- Criterios de aceptación: los CA-REPORTS-01 a 16 comprobados, con los bordes de Lima, el empate del top, el despublicado, el reembolsado, el vencido no escrito, las 3 rutas con 401/403/200, ausencia de PII y `EXPLAIN` con volumen sembrado.
- Firmas públicas: las de T-161…T-163.
- Pruebas obligatorias (todas las puertas): `uv run ruff format --check .`; `uv run ruff check .`; `uv run pytest -q`; `uv run pytest -m integration -q`; `uv run alembic upgrade head`, `alembic downgrade -1` y `alembic check`.
- Diseño (frontend): no aplica.
- Revisión manual: ninguna.
- Seguridad: auditoría de las tres rutas (sin escalada a Opus: no maneja pedidos, pagos ni asistente).
- Estado inicial: BACKLOG · Entrega: veredicto en este STATUS y la huella de lo verificado (`version-control` §A2).
- IDs reservados: ninguno.
- Escalar si: un importe no cuadra entre las tres consultas (SPEC R11 no lo explica) o un hallazgo mayor de seguridad.

### T-165 — Diseño en Figma de `/admin/reportes` y del KPI «Ventas del período»
- Objetivo: frames aprobados por el usuario y filas de `VIEWS.md` listas para implementar (D-046, D-R8).
- Responsable: frontend-lead · Módulo: ui (backoffice) · Requisitos: RF07.01–03, RNF07 · Decisiones: D-046, D-049, D-R4, D-R8
- Leer: SPEC §3, §7, §10 (CA-17…21); `docs/design_ui/DESIGN.md`, `BRIEF.md` §1, §7, §14; `VIEWS.md` §12 (frames `bo/01…05`, `KpiCard`, `DataTable`, `StatusPill`, `Field`, `Chip`, `Alert`); en Figma, archivo `xRC4mg5JmdqlZ6mbv97kGO`, página `backoffice` (`193:13`), por MCP (una consulta por nodo, D-031).
- Contratos aplicables: SPEC §7 (campos, estados y vacíos que debe dibujar).
- Dependencias: contrato §7 aprobado; D-R4 y D-R8 contestadas.
- Puede modificar: el archivo de Figma (página `backoffice`: frames nuevos `bo/06-reportes`, `bo/06b-reportes-vacio`, `bo/06c-reportes-cargando`, `bo/06d-reportes-error` y la variante con datos del KPI «Ventas del período» en `bo/02-panel`); `docs/design_ui/VIEWS.md` §12 (filas Panel y Reportes, matriz 12.3, H-B1 → resuelta, decisiones 12.6).
- Protegido: `bo/01…05` ya aprobados (solo se amplía el KPI del panel con su variante `data`), `BRIEF.md` salvo tokens nuevos justificados, `frontend/src/**`.
- Resultado esperado: la pantalla con filtros (desde, hasta, agrupar por, ordenar el top), tabla de ventas (período, pedidos, bruto, reembolsado, neto) con fila de totales, tabla del top, tabla de pedidos por estado con `StatusPill`, el gráfico de barras si D-R4 = B (tabla equivalente debajo, sin color como único canal), y los estados cargando, vacío, error por bloque y 422 de fechas; componentes del backoffice reutilizados (`DataTable`, `Field`, `Chip`, `StatusPill`, `Alert`, `KpiCard`); tokens del tema oscuro; a 1440 px, con medidas de contraste del `VIEWS.md` §12.7.
- Criterios de aceptación: los frames existen y el usuario los aprueba por escrito; cada frame cita su nodo en `VIEWS.md`; sin componentes nuevos salvo el gráfico (si D-R4 = B) y el selector de filtros; contraste ≥ 4,5 en texto y ≥ 3 en barras y bordes.
- Firmas públicas: el nombre de los frames y sus nodos, escritos en `VIEWS.md`.
- Pruebas obligatorias: ninguna (diseño); la revisión del usuario sustituye a QA.
- Diseño (frontend): este paquete lo crea.
- Revisión manual: el usuario aprueba o corrige los frames en Figma.
- Seguridad: no se publican datos reales ni nombres de clientes en el diseño.
- Estado inicial: BLOCKED (D-R4, D-R8) · Entrega: frames y `VIEWS.md` actualizado; commit de docs por el Leader.
- IDs reservados: ninguno.
- Escalar si: el diseño exige un campo que el contrato no trae.
- **Resultado (2026-11-28, frontend-lead):** 14 frames nuevos en la página `backoffice` (7 de escritorio, 6 de móvil y el menú móvil) y `bo/02b-panel-ventas` con el KPI; nodos y reglas en `VIEWS.md` §12.1, §12.2 y §12.8. Librería elegida: **Chart.js 4.6.1** (comparada con uPlot, Frappe Charts y ECharts). Sin campos fuera del contrato: la serie trae `net` y `refunded`, el enlace de estados usa `from` y `to` de la respuesta. Observaciones para el usuario: ver el traspaso.

### T-166 — Cliente de API de reportes y utilidades
- Objetivo: el backoffice puede pedir los tres reportes con tipos 1:1 con el OpenAPI y construir los filtros de la URL.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui (backoffice) · Requisitos: RF07.01–03 · Decisiones: D-049, D-050, D-R1…D-R3
- Leer: SPEC §7; `frontend/src/lib/api/admin-orders.ts` y `admin-inventory.ts` (patrón de cliente y tipos), `lib/api/http.ts` (`Transport`, `Money`, `ApiError`), `lib/admin/order-query.ts` (parseo de filtros con lista cerrada), `lib/admin/status.ts`, `lib/format.ts` (`formatMoney`, `formatDateOnly`), `docs/modules/ui/STATUS.md` §10.5.
- Contratos aplicables: SPEC §7; si ya está integrado T-163, cotejar con `/openapi.json`.
- Dependencias: contrato §7 aprobado.
- Puede modificar: `frontend/src/lib/api/admin-reports.ts`, `frontend/src/lib/admin/report-query.ts`, `frontend/src/lib/admin/report-format.ts` (nuevos).
- Protegido: `lib/api/http.ts`, `lib/format.ts`, `lib/admin/nav.ts`, `dashboard.ts`, `pages/**`, `components/**`, `frontend/tests/**`, `frontend/e2e/**`. Sin dependencias nuevas.
- Resultado esperado: funciones y tipos tal como siguen; `report-query.ts` descarta lo no válido sin error (como `order-query.ts`) y devuelve la lista de claves descartadas; `report-format.ts` solo formatea (sin sumar importes).
- Criterios de aceptación:
  - [ ] Cada función hace **un** `GET` a la ruta del SPEC §7 con la consulta exacta (`from`, `to`, `group`, `limit`, `sort`; solo las claves recibidas) y devuelve el JSON tipado.
  - [ ] 401, 403, 422 y 503 llegan como `ApiError` (los trata `adminErrorResponse` y la página).
  - [ ] `parseReportQuery` acepta `YYYY-MM-DD`, `group` ∈ `day|week|month` y `sort` ∈ `units|revenue` y descarta lo demás; no valida el calendario ni el rango (lo decide el servidor).
  - [ ] `periodLabel` y `dayLabel` formatean según el grupo y `dd/mm/aaaa` (D-B5); sin zona horaria del navegador (fechas de calendario).
  - [ ] Ninguna función calcula importes; `npm run check` sin errores.
- Firmas públicas:
  - `lib/api/admin-reports.ts`: `type ReportGroup = 'day' | 'week' | 'month'`; `type TopSort = 'units' | 'revenue'`; `type SalesPoint = { period: string; orders: number; gross: Money; refunded: Money; net: Money }`; `type SalesReport = { from: string; to: string; group: ReportGroup; timezone: 'America/Lima'; totals: { orders: number; refunded_orders: number; gross: Money; refunded: Money; net: Money }; series: SalesPoint[] }`; `type TopProduct = { rank: number; product_id: string; sku: string; name: string; status: 'published' | 'draft'; units: number; revenue: Money }`; `type TopProductsReport = { from: string; to: string; sort: TopSort; items: TopProduct[] }`; `type StatusCount = { status: OrderStatus; count: number }`; `type OrdersByStatusReport = { from: string; to: string; total: number; items: StatusCount[] }`; `type ReportRange = { from?: string; to?: string }`; `getSalesReport(t: Transport, q?: ReportRange & { group?: ReportGroup }): Promise<SalesReport>`; `getTopProducts(t: Transport, q?: ReportRange & { limit?: number; sort?: TopSort }): Promise<TopProductsReport>`; `getOrdersByStatus(t: Transport, q?: ReportRange): Promise<OrdersByStatusReport>`.
  - `lib/admin/report-query.ts`: `parseReportQuery(sp: URLSearchParams): { range: ReportRange; group: ReportGroup; sort: TopSort; invalid: string[] }` (valores por defecto: `group = 'day'`, `sort = 'units'`).
  - `lib/admin/report-format.ts`: `dayLabel(isoDate: string): string` (`28/11/2026`), `periodLabel(isoDate: string, group: ReportGroup): string` (día: `28/11/2026`; semana: `Semana del 23/11/2026`; mes: `noviembre de 2026`).
- Pruebas obligatorias (qa-reviewer; `npm run check`, pruebas unitarias del frontend con Vitest): consultas exactas y errores de las tres funciones; `parseReportQuery` (válidos, inválidos, claves desconocidas, mayúsculas, vacíos); `dayLabel` y `periodLabel` (cruce de año, febrero, semana que empieza el mes anterior).
- Diseño (frontend): no aplica.
- Revisión manual: ninguna.
- Seguridad: solo lectura; `no-store` lo pone el transporte SSR (D-050).
- Estado inicial: BACKLOG (READY al aprobar el contrato) · Entrega: preparado sin commit; `feat(ui): cliente de API de reportes (T-166)`.
- IDs reservados: ninguno.
- Escalar si: el OpenAPI de T-163 difiere de la SPEC.

### T-167 — Pantalla `/admin/reportes` y activación del menú
- Objetivo: el administrador ve ventas por período, productos más vendidos y pedidos por estado, con filtros en la URL, y entra desde el menú.
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui (backoffice) · Requisitos: RF07.01–04, RNF07 · Decisiones: D-049 (B1, B5, B6), D-050, D-R4, D-R7
- Leer: SPEC §3, §4 (R6, R8, R9, R10), §7, §9; `VIEWS.md` §12.2 (fila «Reportes»), §12.3 y **§12.8** (anatomía, estados, gráfico y librería); `docs/modules/ui/STATUS.md` §10.3–10.5 (SSR, `requireAdmin`, `adminErrorResponse`, `no-store`) y los paquetes T-084 y T-149 (patrón de listado con filtros GET y tabla); `frontend/src/pages/admin/pedidos/index.astro`, `components/admin/{OrderFilters,OrdersTable}.astro`, `components/ui/{DataTable,Field,Select,Notice,EmptyState,Skeleton,StatusPill}.astro`, `lib/admin/{nav,status,errors,messages}.ts`; los nodos de Figma que cita T-165 (una consulta, D-031).
- Contratos aplicables: SPEC §7 y `lib/api/admin-reports.ts` (T-166).
- Dependencias: T-165 aprobada por el usuario (D-R8); T-166 integrada; T-163 integrada para ver datos reales; el usuario aprueba la dependencia `chart.js` 4.6.1 en el momento de integrar T-167 (D-053 la autoriza).
- Puede modificar: `frontend/src/pages/admin/reportes.astro`; `frontend/src/components/admin/{ReportFilters,SalesReportTable,SalesChart,TopProductsTable,OrdersByStatusTable}.astro`; `frontend/src/islands/sales-chart.ts` y `frontend/src/lib/admin/report-chart.ts` (nuevos); `frontend/package.json` y `package-lock.json` (**solo** `chart.js` `4.6.1`, versión exacta: `npm install --save-exact chart.js@4.6.1`); `frontend/src/lib/admin/nav.ts` (**una línea**: `reportes` → `enabled: true`); `frontend/src/lib/admin/messages.ts` (textos nuevos, aditivo).
- Protegido: todo lo de T-142…T-146 salvo lo indicado, `lib/api/**`, `lib/format.ts`, `dashboard.ts`, `DashboardKpis.astro`, `frontend/tests/**`, `frontend/e2e/**`. **Única dependencia nueva autorizada: `chart.js` 4.6.1** (D-053 D-R4 = C, elegida y justificada en `VIEWS.md` §12.8: MIT, 53 KB gzip con `BarController`, `BarElement`, `CategoryScale`, `LinearScale` y `Tooltip`); ninguna otra, ni CDN. Solo se importa desde `islands/sales-chart.ts`, nunca desde la tienda.
- Resultado esperado: la página SSR con `requireAdmin`, `parseReportQuery` y **3 llamadas en paralelo** (`Promise.allSettled`) a `getSalesReport`, `getTopProducts` y `getOrdersByStatus`; el formulario de filtros por `GET` (`from`, `to` con `type="date"`, `group`, `sort`) con «Aplicar» y «Limpiar»; la tabla de ventas con fila de totales; el top con el producto despublicado marcado «No disponible» y enlace a `/admin/productos/{product_id}`; los pedidos por estado con `StatusPill` y enlace a `/admin/pedidos?status=<estado>`; los 4 `KpiCard` de totales (`totals.orders` con `refunded_orders`, `gross`, `refunded`, `net`; sin sumar nada en el cliente) y el gráfico de barras apiladas de `SalesChart` (neto con relleno y reembolsado con contorno; leyenda HTML; `<canvas role="img">` con `aria-label` que resume el rango y remite a la tabla «Detalle por período», que **sigue visible**). `SalesChart` está oculto (`hidden`) hasta que la isla se inicializa: sin JavaScript o si falla la carga de `chart.js`, la tabla es la lectura completa. La isla se carga con `IntersectionObserver` y `await import('chart.js')`; lee los colores y la fuente de las variables CSS (`getComputedStyle`: menta, amarillo, `surface`, texto secundario, `stroke-soft`); con `prefers-reduced-motion: reduce` usa `animation: false` y `transitions` desactivadas (también si la preferencia cambia en caliente); redibuja al cambiar el tamaño; destruye la instancia si el nodo se retira. Un fallo parcial degrada solo ese bloque con «Reintentar»; 401 y 403 se relanzan; el 422 de fechas se muestra en los campos; `Cache-Control: private, no-store`.
- Criterios de aceptación:
  - [ ] Con la API sana, cada bloque muestra las filas recibidas en el orden recibido, con los importes con `formatMoney` y las fechas con `dd/mm/aaaa`; ningún importe se calcula en el cliente (CA-REPORTS-18).
  - [ ] Los filtros viven en la URL; recargar o compartir el enlace conserva el reporte; los valores no válidos se ignoran sin error (T-166).
  - [ ] Un bloque que falla muestra su error con «Reintentar» y la página responde 200; con 403, «Sin permiso»; con 401, redirige al ingreso (CA-REPORTS-19).
  - [ ] Un 422 del servidor (rango mayor de 366 días o invertido) se muestra como mensaje junto a «Hasta» y los bloques no pintan datos.
  - [ ] Estados vacío (sin ventas: «Sin ventas en el período»), cargando (`Skeleton` en la navegación) y éxito, según el frame.
  - [ ] Tablas con `caption`, `scope="col"`, números alineados a la derecha; el estado nunca se distingue solo por color (CA-REPORTS-21); axe sin violaciones.
  - [ ] Gráfico: un grupo por período recibido, en el orden recibido; las alturas salen de `net.amount` y `refunded.amount` sin operaciones; neto y reembolsado se distinguen por relleno frente a contorno (no solo por tono); la leyenda es HTML; el `canvas` tiene `role="img"` y `aria-label`; la tabla equivalente sigue visible con el gráfico activo; con `prefers-reduced-motion: reduce` no hay animación; sin JavaScript la tabla es suficiente; `chart.js` no aparece en el HTML ni en el JavaScript de ninguna otra página.
  - [ ] Los 4 KPI de totales y la fila de totales muestran las cifras de `totals`; cada fila de «Pedidos por estado» enlaza a `/admin/pedidos?status=<estado>&created_from=<from>&created_to=<to>` con el `from` y el `to` de la respuesta (cotejar con `order-query.ts` que el rango es inclusivo y de calendario de Lima).
  - [ ] El menú «Reportes» ya no muestra «Pronto», enlaza a `/admin/reportes` y se marca activo con `aria-current="page"`.
  - [ ] Sin datos de clientes ni de otras fuentes; nombres escapados; sin JavaScript necesario para leer los reportes.
- Firmas públicas: ruta `GET /admin/reportes?from&to&group&sort`. Componentes: `ReportFilters` `{ range: ReportRange; group: ReportGroup; sort: TopSort; error?: string }`; `SalesReportTable` `{ report: SalesReport | null; error?: boolean }`; `SalesChart` `{ series: SalesPoint[]; group: ReportGroup; from: string; to: string }` (isla con `data-series`; `from` y `to` para el `aria-label`). `lib/admin/report-chart.ts`: `chartModel(series: SalesPoint[], group: ReportGroup): { labels: string[]; net: number[]; refunded: number[] }` (puro, sin sumas; `labels` con `periodLabel` de T-166, formato corto en el eje) y `chartAriaLabel(from: string, to: string, group: ReportGroup): string`. `islands/sales-chart.ts`: `initSalesCharts(root?: ParentNode): void` (idempotente, busca `[data-sales-chart]`). **No hace falta ningún componente `ui/` nuevo:** la etiqueta «No disponible» es `<StatusPill label="No disponible" tone="neutral" />` y los selectores usan `ui/Select`. El componente de los KPI es el `KpiCard` existente. `TopProductsTable` `{ report: TopProductsReport | null; error?: boolean }`; `OrdersByStatusTable` `{ report: OrdersByStatusReport | null; error?: boolean }`.
- Pruebas obligatorias (qa-reviewer; `npm run check`, `npm run build`, Vitest, Container API de los cuatro componentes en datos, vacío y error; `report-chart.ts` (correspondencia 1:1 con la serie, serie vacía y de 366 puntos, etiquetas por grupo) y la isla con `happy-dom` y `chart.js` simulado (carga diferida, `hidden` que se retira, reduced motion al inicio y en caliente, idempotencia y destrucción); E2E en T-169 con captura a 1440 y 375 contra los frames): un caso por criterio.
- Diseño (frontend): `bo/06-reportes` `211:1107` y variantes (`211:1712` vacío, `211:2155` cargando, `211:2608` error parcial, `211:3167` fechas, `211:3494` sin permiso; móvil `213:1707`, `213:2028`, `213:2208`, `213:2355`, `213:2627`, `213:2692`, menú `213:2720`), bloques en `VIEWS.md` §12.8; reutiliza `DataTable`, `Field`, `Select`, `Chip`, `StatusPill`, `Notice`, `EmptyState`, `Skeleton`, `Card`, `KpiCard`.
- Revisión manual (el usuario): `/admin/reportes` con pedidos pagados, uno cancelado con reembolso y un producto despublicado; comparar con el frame y cambiar fechas y agrupación.
- Seguridad: RT-B del backoffice (Origin no aplica: solo `GET`); `no-store`; sin PII en consola ni en el HTML.
- Estado inicial: BACKLOG (READY al integrar T-165, T-166) · Entrega: RT-B11; `feat(ui): reportes de ventas, productos y pedidos en el backoffice (T-167)`.
- IDs reservados: ninguno.
- Escalar si: el diseño aprobado necesita un dato que el contrato no trae.

### T-168 — KPI «Ventas del período» del panel
- Objetivo: el KPI deja de estar `pending` y muestra las ventas netas de los últimos 30 días (cierra H-B1; D-R5).
- Responsable: frontend-dev (pruebas: qa-reviewer) · Módulo: ui (backoffice) · Requisitos: RF07.01, RF07.04, RF13.01 · Decisiones: D-049 (B3, B6), D-R5
- Leer: SPEC §3 (UC-04), §7; `docs/modules/ui/STATUS.md` §10.7 T-145; `frontend/src/lib/admin/dashboard.ts` (`loadDashboard`, `settle`, `Count`), `components/admin/{DashboardKpis,KpiCard}.astro`, `pages/admin/index.astro`; `VIEWS.md` §12.2 fila Panel (actualizada por T-165).
- Contratos aplicables: `GET /reports/sales` (SPEC §7) vía `getSalesReport`.
- Dependencias: T-166 integrada; T-163 integrada (T-165 no bloquea: `KpiCard` ya tiene `data`).
- Puede modificar: `frontend/src/lib/admin/dashboard.ts`, `frontend/src/components/admin/DashboardKpis.astro` y, si hace falta, `frontend/src/pages/admin/index.astro`.
- Protegido: `KpiCard.astro`, el resto de componentes y páginas, `lib/api/**`, `frontend/tests/**`, `frontend/e2e/**`.
- Resultado esperado: `loadDashboard` añade una **quinta llamada** en el mismo `Promise.allSettled`: `getSalesReport(t, { group: 'month' })` (por defecto, últimos 30 días) y expone `sales`. El KPI muestra `formatMoney(totals.net)` con la pista «Últimos 30 días · N pedidos» y enlaza a `/admin/reportes`. Si esa llamada falla (no 401 ni 403) solo ese KPI pasa a `error` («No disponible»); 401 y 403 se relanzan como hasta ahora.
- Criterios de aceptación:
  - [ ] El KPI muestra el `totals.net` recibido, con la pista de pedidos y el período efectivo (`from`–`to` del servidor), y no calcula nada.
  - [ ] Una respuesta con forma inesperada o un fallo 5xx degrada solo ese KPI; los otros tres KPI y las tablas siguen.
  - [ ] Con 401 redirige al ingreso y con 403 muestra «Sin permiso» (como el resto del panel).
  - [ ] La llamada es una más; el panel sigue respondiendo con los demás bloques si reports falla.
  - [ ] Ya no aparece «Sin contrato» en el panel; `loadDashboard` conserva el patrón para que T-141 solo cambie su interior.
- Firmas públicas: `DashboardData` gana `sales: { ok: true; net: Money; orders: number; from: string; to: string } | { ok: false }`; `loadDashboard(t: Transport): Promise<DashboardData>` (misma firma). `DashboardKpis` `{ data: DashboardData }` (misma).
- Pruebas obligatorias (qa-reviewer; unitarias de `loadDashboard` con 5 llamadas y sus consultas, fallo parcial, 401/403 relanzados; Container API de `DashboardKpis`; E2E en T-169; `npm run check`, `npm run build`).
- Diseño (frontend): `bo/02b-panel-ventas` `211:3784` (KPI `211:3853`, variante con datos de T-165) frente a `bo/02-panel` `194:206`; sin cambios de layout.
- Revisión manual (el usuario): `/admin` con pedidos pagados: la cifra coincide con `/admin/reportes` (últimos 30 días).
- Seguridad: solo lectura; sin PII.
- Estado inicial: BACKLOG (READY al integrar T-166 y T-163) · Entrega: `feat(ui): KPI de ventas del período en el panel (T-168)`.
- IDs reservados: ninguno.
- Escalar si: la quinta llamada vuelve lento el panel (> 1 s con datos de demostración): se adelanta T-141.

### T-169 — E2E de reportes
- Objetivo: el flujo del administrador por reportes y el KPI se comprueba en el navegador contra el stack real, con sus fallos de acceso.
- Responsable: qa-reviewer · Módulo: ui + reports · Requisitos: RF07.01–04, RNF07 · Decisiones: D-028, D-033, D-AB3
- Leer: SPEC §10 (CA-REPORTS-17…21) y §11; `frontend/e2e/t084-admin-orders.spec.ts` y `frontend/e2e/helpers/` (ayudante de administrador, D-AB3); `docs/modules/ui/STATUS.md` §10 y §11 (convenciones E2E de la compra, T-153).
- Contratos aplicables: SPEC §7 y la interfaz de T-167 y T-168.
- Dependencias: T-163, T-167 y T-168 integradas.
- Puede modificar: `frontend/e2e/t169-reports.spec.ts` y `frontend/e2e/helpers/**`, `frontend/tests/**` (unitarias y Container de T-166…T-168 si no las cubrió su propia tarea).
- Protegido: todo `frontend/src/**` y `backend/src/**`.
- Resultado esperado: veredicto con evidencia `comando → resultado`.
- Criterios de aceptación: con un administrador (`qa-*`) y pedidos sembrados por la API (uno pagado, uno cancelado con reembolso, uno pendiente, un producto despublicado con venta): `/admin/reportes` muestra las cifras del servidor (bruto, reembolsado, neto), el top con «No disponible» y los 8 estados; los filtros por URL; un rango de más de 366 días muestra el 422; un cliente ve «Sin permiso» (403) y sin sesión va al ingreso; el KPI del panel coincide con la pantalla; el menú «Reportes» sin «Pronto»; axe sin violaciones; capturas a 1440 contra el frame de T-165; las suites de la compra y del backoffice siguen verdes.
- Firmas públicas: las de T-166…T-168.
- Pruebas obligatorias (todas las puertas): `npm run check`; `npm run build`; Vitest; `npx playwright test e2e/t169-reports.spec.ts`; la suite E2E existente del backoffice (regresión).
- Diseño (frontend): frames de T-165.
- Revisión manual: ninguna.
- Seguridad: cuentas de prueba `qa-*` creadas y borradas por la propia suite (D-AB3); nada de datos personales en las capturas.
- Estado inicial: BACKLOG · Entrega: veredicto en este STATUS; huella de lo verificado.
- IDs reservados: ninguno.
- Escalar si: una cifra de pantalla no coincide con el servidor, o axe encuentra una violación mayor.

## Traspasos

### T-165 — Diseño en Figma de Reportes · frontend-lead · IN_REVIEW (2026-11-28)
1. Estado: IN_REVIEW; falta la aprobación escrita del usuario (D-R8). Solo se tocó Figma (página `backoffice`) y `docs/`.
2. Entregables: 14 frames (`bo/06…`, `bo/06m…`, `bo/06m-menu`, `bo/02b-panel-ventas`); `VIEWS.md` §12.1, §12.2, §12.3, §12.5 (H-B1 resuelta), §12.6 y §12.8; paquetes de T-167 y T-168 actualizados.
3. Librería: Chart.js 4.6.1 exacta (comparada con uPlot, Frappe Charts y ECharts; tabla y medidas en `VIEWS.md` §12.8). Sin componentes `ui/` nuevos: «No disponible» es `StatusPill` con `tone="neutral"`.
4. Pruebas: ninguna (diseño). Capturas de Figma revisadas por el frontend-lead; la revisión del usuario sustituye a QA.
5. Riesgos: ver el traspaso a quien lanzó la tarea (dependencia nueva, enlace de estados con rango, tableta sin dibujar).

### T-160 — SPEC de reports · module-coordinator · IN_REVIEW (2026-11-28)
1. Estado: IN_REVIEW. Entregables: `docs/modules/reports/SPEC.md` y este STATUS; fila de `reports` en `docs/modules.md` pasa a SPECIFICATION; filas T-160…T-169 en `docs/agents/tasks.md`.
2. Qué se verificó leyendo el código: `orders` guarda `paid_at` (CHECK en todos los estados pagados), `refunded_amount` y `refunded_at` (solo en `cancelado`, siempre total, CHECK `ck_orders_refund_total`); `order_lines` lleva `product_id`, `quantity` y `line_total_amount`; los importes son `BigInteger` en céntimos y `Money` exige `amount ≥ 0`; el filtro de fechas de orders ya usa medianoches de Lima (`_lima_midnight`); `require_admin` ya sirve a los routers `admin`; el panel `loadDashboard` y `KpiCard` ya tienen el estado `pending`.
3. Figma: **el diseño de Reportes no existe**. El archivo `xRC4mg5JmdqlZ6mbv97kGO`, página `backoffice` (`193:13`), solo contiene `bo/01…05`, `bo/componentes` y la entrada `nav/Reportes`/`icon/chart`; consultado por MCP el 2026-11-28. Hay que hacerlo (T-165, frontend-lead).
4. Pruebas: no aplica (solo documentación). Cobertura de requisitos: `for id in RF07.01 RF07.02 RF07.03 RF07.04; do grep -q "$id" docs/modules/reports/SPEC.md || echo "FALTA $id"; done` → sin salida.
5. Commits: ninguno — preparado (`git add docs/modules/reports docs/modules.md docs/agents/tasks.md`); mensaje propuesto: `docs(reports): SPEC y paquetes de reportes (T-160)`.

## Discrepancias y riesgos

- **R-1 (reembolsos parciales futuros):** hoy el reembolso es siempre total y de un pedido cancelado. Si el producto añade devoluciones parciales, REPORTS-R8 (excluir el pedido reembolsado del top) deja de ser exacta: habría que restar por línea. Está marcado en R4 y en la regla de escalada de T-161.
- **R-2 (el reembolso cambia el pasado):** con D-R1 = A, un reembolso modifica la cifra del período en que se pagó. Es una decisión consciente y la pantalla debe mostrar `bruto`, `reembolsado` y `neto` por separado para que se entienda.
- **R-3 (vencimiento perezoso):** orders solo marca `expirado` cuando alguien consulta (D-017). El reporte lo cuenta como vencido sin escribir (H-3); la lista de pedidos y el reporte pueden diferir hasta que se consulte la lista.
- **R-4 (frontera entre módulos):** reports lee las tablas de orders y catalog en SQL. Requiere registrar la excepción (8) en `modules.md` (E-1); si cambia una columna de orders, el módulo se rompe. T-164 lo cubre con pruebas de contrato (columnas y `ORDER_STATUSES`).
- **R-5 (migración):** T-158 (identity) y T-162 pueden competir por el id de la revisión; resolver al integrar (backend-lead), no al planificar.
- **R-6 (rendimiento del panel):** una quinta llamada en `/admin` (T-168). Medir; si pasa de 1 s, adelantar T-141.
- **R-7 (consistencia entre lecturas):** las tres consultas no comparten transacción (R11); cifras ligeramente distintas son posibles si hay ventas entre llamadas.
- **R-8 (zona horaria):** la zona `America/Lima` está fija (D-015). `zoneinfo` necesita la base de zonas; en Windows la aporta `tzdata`, que ya está en `uv.lock` (marcador `sys_platform == 'win32'`), así que no hay dependencia nueva; T-161 lo verifica.
- **Discrepancia registrada:** `docs/modules.md` §3 da la fase 5 a reports; D-052.2 la adelanta. No cambia dependencias (orders y catalog están integrados).

## Respuestas del usuario (D-053, 2026-11-28)
- D-R1 = A · D-R2 = A · D-R3 = A · **D-R4 = C** (librería de gráficos, «bien elaborada»: la elige frontend-lead en T-165, accesible con tabla equivalente, versión fijada, sin CDN, solo en `/admin/reportes`; sustituye al SVG propio de B en T-167) · D-R5 = A · D-R6 = A · **D-R7 = A con «No disponible»** (un despublicado sigue con esa etiqueta; un borrado definitivo desaparece, hoy imposible por la FK `RESTRICT` de `order_lines.product_id`) · D-R8 = A.
- Leader: E-1 aprobada (excepción (8) en `modules.md` §3), E-2 aprobada (migración **0014**, tras la 0013 de T-158), H-3 aprobada.
- **Aprobación del usuario (2026-11-28, D-R8):** frames de Reportes `bo/06…` y `bo/02b-panel-ventas` aprobados; dependencia `chart.js@4.6.1` (versión exacta, MIT) aprobada para T-167.
- **T-162 (cierre):** `alembic check` no compara la condición de un índice parcial (límite de Alembic); la cubren la prueba de `pg_indexes` y la del modelo `OrderRow`. El desempate final por `product_id` no se puede provocar con datos reales (`uq_products_sku`).
- **T-168 (cierre):** un 403 de reports degrada solo el KPI (no se relanza), porque las otras llamadas del panel ya exigen administrador; la pista es «Netas · últimos 30 días», como el frame aprobado, sin el número de pedidos ni las fechas (que viajan en `DashboardData.sales`).
- **T-163 (cierre):** riesgos menores aceptados: Pydantic admite fechas laxas (`20261128`, `2026-11-28T00:00:00`) con el rango validado; los 404/405 de fuera de las rutas y el 500 llevan solo `no-store`; `InvalidReportPeriod` siempre se señala en `to`.
- **T-167 (cierre):** un 404 de una llamada de reportes degrada solo su bloque (decisión del Leader); sin skeleton porque la página es SSR completa; importes con `formatMoney` del sitio (sin `.00` en enteros), como la tienda.
- **T-164 (cierre, APROBADO):** R11 cuadra; sin hallazgos bloqueantes ni importantes. Mejoras menores para una tarea posterior: (1) abrir la transacción de reports con `SET TRANSACTION READ ONLY` como defensa en profundidad (`valmont_app` necesita escribir en orders, order_lines y products para sus propios módulos, así que el rol no puede ser de solo lectura); (2) tipar las columnas de importe del `table()` ligero de `reports/adapters/persistence.py` como `BigInteger`, igual que la BD.
- **T-169 (cierre, APROBADO):** pantalla = API cifra por cifra con datos reales; suite E2E completa en verde tras corregir `t142-admin` (esperaba «Pronto» en Reportes). Riesgo conocido R-3: en un stack compartido, cualquier lectura de pedidos marca los pendientes vencidos de todos; la no escritura de reports la prueba T-164.
- **T-170 (46660e8):** las dos mejoras menores de T-164 hechas: `SET LOCAL transaction_read_only = on` antes de cada consulta de reports y columnas de importe `BigInteger`.
