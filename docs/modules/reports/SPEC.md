# reports — Especificación
> Estado: PROPUESTO (contrato §7 pendiente de backend-lead y frontend-lead; alcance y decisiones D-R1…D-R8 pendientes del usuario y del Leader, ver STATUS §Decisiones) · Requisitos: RF07.01, RF07.02, RF07.03, RF07.04 · Reglas: RN-09, RN-15, RNF03, RNF07, RNF10 · Decisiones: D-015, D-016, D-017, D-022, D-040, D-046, D-049, D-050, D-052 · Dueño: module-coordinator · Última actualización: 2026-11-28 module-coordinator (T-160)

## 1. Problema y alcance

Dar al administrador tres lecturas agregadas del negocio, calculadas por el servidor con los datos de pedidos y catálogo: cuánto se vendió (ventas por período), qué se vende más (productos más vendidos) y en qué estado están los pedidos. Los períodos se miden en `America/Lima` y las ventas cuentan lo pagado menos lo reembolsado (RF07.04, D-015, D-016).

- **Incluye:**
  - Ventas por período, agrupadas por día, semana o mes, con totales (UC-REPORTS-01).
  - Productos más vendidos del período (UC-REPORTS-02).
  - Pedidos por estado de los creados en el período (UC-REPORTS-03).
  - Un caso de uso de consumo para el panel: el KPI «Ventas del período» reutiliza la lectura de ventas (UC-REPORTS-04, cierra H-B1 de `docs/design_ui/VIEWS.md`).
  - Pantalla `/admin/reportes` del backoffice, el KPI del panel y la activación del menú «Reportes» (sin «Pronto»).
  - Dos índices de lectura en `app.orders` (§6).
- **No incluye:**
  - **Exportación** (CSV, PDF, Excel): RF07 no la pide. Queda fuera del MVP; si se quiere, es una tarea posterior (D-R6).
  - Reportes de clientes, de inventario, de promociones o de auditoría; márgenes, costos, impuestos (IGV, D-022) y comparativas entre períodos.
  - Reportes en tiempo real, programados o enviados por correo; tablas de resumen precalculadas (no hacen falta con el volumen del MVP).
  - Datos personales de clientes en cualquier reporte (RNF10).
  - Un endpoint de resumen del panel (T-141): sigue en BACKLOG y ya no bloquea H-B1 (§8, D-R5).
  - Escritura de cualquier tipo: el módulo es de solo lectura y no tiene tablas propias.

## 2. Actores y permisos

| Actor | Puede | No puede |
|---|---|---|
| Administrador (`require_admin`) | Consultar los tres reportes | Modificar nada (no hay escrituras) |
| Cliente (sesión de rol `customer`) | Nada | Cualquier reporte: **403** `forbidden` |
| Sin sesión o token inválido | Nada | Cualquier reporte: **401** `unauthenticated` |
| Módulo assistant (futuro) | Nada en el MVP | Los reportes son del backoffice; si el asistente los necesitara, sería una SPEC nueva (RNF10) |

El rol sale de `app.profiles` (identity), nunca del cuerpo ni de un parámetro. La autorización es del backend; el frontend solo oculta navegación (RN, AGENTS.md).

## 3. Casos de uso

| ID | Actor | Entrada | Resultado | Errores | RF |
|---|---|---|---|---|---|
| UC-REPORTS-01 | Administrador | `from`, `to` (fechas de Lima), `group` (`day`, `week`, `month`) | Serie con un punto por período, **incluidos los vacíos**, y los totales: pedidos pagados, bruto, reembolsado y neto | 401, 403, 422 (rango, grupo), 503 | RF07.01, RF07.04 |
| UC-REPORTS-02 | Administrador | `from`, `to`, `limit` (1–50, por defecto 10), `sort` (`units` o `revenue`) | Los productos más vendidos de los pedidos pagados y **no reembolsados** del período, con unidades e ingresos | 401, 403, 422, 503 | RF07.02, RF07.04 |
| UC-REPORTS-03 | Administrador | `from`, `to` | Cantidad de pedidos creados en el período por **cada uno** de los 8 estados (los vacíos con 0) y el total | 401, 403, 422, 503 | RF07.03, RF07.04 |
| UC-REPORTS-04 | Administrador (panel) | ninguna (usa los valores por defecto de UC-REPORTS-01: últimos 30 días) | La cifra neta y el número de pedidos del KPI «Ventas del período» del panel `/admin` | los de UC-REPORTS-01 | RF07.01, RF07.04 |

Valores por defecto de `from` y `to` (los tres reportes): `to` = hoy en Lima y `from` = `to` − 29 días (30 días con hoy). Si solo viene `from`, `to` = hoy; si solo viene `to`, `from` = `to` − 29 días. La respuesta devuelve siempre las fechas efectivas.

## 4. Reglas de negocio

Globales aplicables: RN-09 (los importes los calcula el servidor; el cliente nunca los calcula), RN-15 (soles como enteros en céntimos), RNF10 (minimización), D-015 (zona `America/Lima`, fechas en UTC en la API), D-016 (reembolso simulado), D-017 (vencimiento perezoso).

- **REPORTS-R1 (qué es una venta):** un pedido es una venta cuando tiene `paid_at` (CHECK `ck_orders_paid_at_set` de orders). Eso incluye `pagado`, `en_preparacion`, `enviado`, `listo_para_recojo`, `entregado` **y** `cancelado` con pago (cancelado por un administrador tras pagar, D-016), que entra como bruto y se descuenta en `refunded`. Nunca cuentan `pendiente_pago`, `expirado` ni `cancelado` sin pago (no tienen `paid_at`).
- **REPORTS-R2 (qué momento define el período):**
  - Ventas (UC-01) y productos (UC-02): `paid_at`.
  - Pedidos por estado (UC-03): `created_at` (pedidos creados en el período, en su estado actual).
  - Un instante pertenece al período si, convertido a `America/Lima`, su fecha cae entre `from` y `to`, **ambas incluidas**.
- **REPORTS-R3 (importe de una venta):** `orders.total_amount` (subtotal + envío; el envío vale 0 en el MVP, D-040; sin IGV, D-022).
- **REPORTS-R4 (reembolsos, D-016, propuesta D-R1 = A):** orders solo modela un reembolso **total** (`refunded_amount = total_amount`, CHECK `ck_orders_refund_total`; solo en `cancelado`). Para cada pedido pagado en el período: `gross` suma su `total_amount`, `refunded` suma su `refunded_amount` (0 si no tiene) y `net = gross − refunded`. Así `net` nunca es negativo (cabe en `Money`, que exige `amount ≥ 0`) y el pedido pagado y reembolsado resta de **su** período de pago. Consecuencia aceptada: un reembolso posterior cambia la cifra del período en que se pagó. La regla ya admite reembolsos parciales futuros (no hay que cambiar el contrato).
- **REPORTS-R5 (límites de día y semana):**
  - Un día de Lima va de 00:00:00 a 23:59:59.999999 de `America/Lima`. Lima no tiene horario de verano (UTC−5 todo el año), pero el código usa la zona con `zoneinfo`, no un desfase fijo. Ejemplo: `2026-11-28T04:59:59Z` es el 27/11 en Lima y `2026-11-28T05:00:00Z` es el 28/11.
  - La consulta usa `[inicio de from en UTC, inicio de to + 1 día en UTC)`; la fecha del período se calcula con `date_trunc(<grupo>, instante AT TIME ZONE 'America/Lima')`.
  - Semana: de lunes a domingo (ISO); `period` es el lunes. Mes: `period` es el día 1.
  - Los períodos de los extremos pueden ser parciales: los totales y cada punto solo suman lo comprendido entre `from` y `to`; `period` es el inicio del bloque aunque sea anterior a `from`.
- **REPORTS-R6 (serie densa):** la serie incluye **todos** los períodos entre el de `from` y el de `to`, con ceros donde no hubo ventas, para que la tabla y el gráfico no tengan huecos. Se completa en el dominio (función pura).
- **REPORTS-R7 (rango):** `from ≤ to` y `to − from + 1 ≤ 366` días; fechas entre 2000-01-01 y 2100-12-31 (como el filtro de orders, ORDERS-R17). Fuera de eso, 422. Se permite un `to` futuro (el reporte sale vacío por esos días).
- **REPORTS-R8 (productos más vendidos):**
  - Se cuentan las líneas de pedidos pagados en el período **y sin reembolso** (`refunded_amount IS NULL`); un pedido cancelado y reembolsado no suma unidades ni ingresos (el pedido es completo: las líneas no se devuelven por separado).
  - `units` = suma de `quantity`; `revenue` = suma de `line_total_amount` (con promociones aplicadas, sin envío).
  - **Orden y empates:** `sort=units` (por defecto): unidades descendente, luego ingresos descendente, luego `sku` ascendente, luego `product_id`. `sort=revenue`: ingresos descendente, luego unidades descendente, luego `sku`, luego `product_id`. El resultado es determinista. `rank` es la posición (1…n): no hay puestos compartidos.
  - **Productos despublicados:** siguen apareciendo (es historia de ventas) con `status = "draft"`, y la interfaz los marca como «No disponible» (D-R7). Los productos no se borran físicamente (FK `RESTRICT` de `order_lines.product_id`); el nombre y el SKU son los **actuales** del catálogo, no la instantánea de la línea.
  - Un producto con ventas solo en pedidos reembolsados no aparece.
- **REPORTS-R9 (pedidos por estado):** los 8 estados de orders, siempre, en el orden del ciclo de vida: `pendiente_pago`, `pagado`, `en_preparacion`, `enviado`, `listo_para_recojo`, `entregado`, `cancelado`, `expirado`. Un pedido `pendiente_pago` cuyo `expires_at` ya pasó se cuenta como `expirado` aunque nadie lo haya consultado (D-017: el vencimiento es perezoso). El reporte **no escribe**: no cambia el estado guardado ni libera reservas (hipótesis H-3).
- **REPORTS-R10 (importes en la interfaz, D-049 D-B6):** el servidor entrega céntimos; el frontend los formatea como la tienda (`formatMoney`, P-3) y no suma, resta ni promedia.
- **REPORTS-R11 (instantáneas distintas):** las tres lecturas son llamadas independientes; una venta que ocurre entre dos de ellas puede hacer que no cuadren al céntimo. Es aceptable (solo lectura, sin transacción compartida).

## 5. Modelo de dominio

Sin entidades persistentes. Objetos de valor y funciones puras en `domain.py` (sin `fastapi`, `pydantic` ni `sqlalchemy`):

- `ReportGroup` (`DAY`, `WEEK`, `MONTH`) y `TopSort` (`UNITS`, `REVENUE`).
- `ReportPeriod(date_from, date_to)`: invariantes REPORTS-R7; `days`; `default(today)`; `resolve(date_from, date_to, today)`.
- `bucket_start(day, group)` y `bucket_starts(period, group)`: inicios de bloque (REPORTS-R5 y R6).
- `ORDER_STATUSES`: los 8 estados en orden de ciclo de vida. Es una copia (modules.md §3: no se importa el dominio de orders); una prueba de contrato la compara con el CHECK real.
- Resultados de solo lectura: `SalesPoint(period, orders, gross, refunded)` con `net = gross − refunded`, `SalesReport(period, group, points, totals)`, `TopProduct(rank, product_id, sku, name, status, units, revenue)`, `StatusCount(status, count)`.
- Excepción de dominio: `InvalidReportPeriod(ValueError)` (rango invertido, mayor de 366 días o fuera de 2000–2100); el router la convierte en 422.

Invariantes de los resultados: todos los importes son enteros ≥ 0; `net = gross − refunded ≥ 0`; la suma de la serie es igual a los totales; las cuentas por estado suman `total`.

## 6. Persistencia

Reports **no tiene tablas ni escribe nada**. Lee en SQL (excepción (8) de `modules.md` §3, E-1) estas columnas y no más:

| Tabla | Columnas |
|---|---|
| `app.orders` | `id`, `status`, `total_amount`, `paid_at`, `refunded_amount`, `created_at`, `expires_at` |
| `app.order_lines` | `order_id`, `product_id`, `quantity`, `line_total_amount` |
| `app.products` | `id`, `sku`, `name`, `status` |

Ninguna lleva datos personales: no se lee `user_id`, ni `deliveries`, ni notas.

**Consultas** (agregadas en SQL, una por reporte, una sola sentencia cada una; esbozo, el SQL final es de T-162):

```sql
-- UC-01
SELECT date_trunc(:group, o.paid_at AT TIME ZONE 'America/Lima')::date AS period,
       count(*) AS orders, count(*) FILTER (WHERE o.refunded_amount IS NOT NULL) AS refunded_orders,
       sum(o.total_amount) AS gross, sum(coalesce(o.refunded_amount, 0)) AS refunded
FROM app.orders o WHERE o.paid_at >= :lo AND o.paid_at < :hi GROUP BY 1 ORDER BY 1;
-- UC-02
SELECT l.product_id, sum(l.quantity) AS units, sum(l.line_total_amount) AS revenue
FROM app.order_lines l JOIN app.orders o ON o.id = l.order_id
WHERE o.paid_at >= :lo AND o.paid_at < :hi AND o.refunded_amount IS NULL
GROUP BY l.product_id ORDER BY ... LIMIT :limit;   -- y unión con app.products por id
-- UC-03
SELECT CASE WHEN status = 'pendiente_pago' AND expires_at <= now() THEN 'expirado' ELSE status END AS status,
       count(*) FROM app.orders WHERE created_at >= :lo AND created_at < :hi GROUP BY 1;
```

`:lo` y `:hi` los calcula el adaptador a partir de las fechas de Lima (`datetime.combine(día, time.min, tzinfo=LIMA).astimezone(UTC)`, igual que `_lima_midnight` de orders). `:group` solo toma los tres valores del enumerado.

**Índices nuevos** (migración de T-162, revisada con `database-migration-review`; no destructiva, reversible):

| Índice | Definición | Para |
|---|---|---|
| `ix_orders_paid_at` | `app.orders (paid_at) WHERE paid_at IS NOT NULL` (parcial) | UC-01 y UC-02: solo los pedidos pagados |
| `ix_orders_created_at` | `app.orders (created_at)` | UC-03: el índice `(status, created_at)` existente no sirve para un rango sobre todos los estados |

`downgrade` los borra (no hay datos que perder). El `id` de la revisión es el siguiente libre al implementar (T-158 puede tomar `0013`; coordinar con backend-lead). El rol `valmont_app` ya tiene `SELECT` sobre las tres tablas; no hay `GRANT` nuevo.

## 7. Contrato API (PROPUESTO)

Prefijo `/api/v1/reports`. Todas las rutas son `GET`, de solo lectura, con `Authorization: Bearer <token>` y dependencia `require_admin`. Todas responden con `Cache-Control: private, no-store`. Los importes son `Money` (`{"amount": <entero en céntimos ≥ 0>, "currency": "PEN"}`). Las fechas de entrada y salida (`from`, `to`, `period`) son `YYYY-MM-DD` en `America/Lima`.

| Método | Ruta | Auth | Request (query) | Response 200 | Errores |
|---|---|---|---|---|---|
| GET | `/api/v1/reports/sales` | admin | `from`, `to` (fechas opcionales), `group` (`day` por defecto, `week`, `month`) | `SalesReportOut` | 401, 403, 422, 503 |
| GET | `/api/v1/reports/top-products` | admin | `from`, `to`, `limit` (1–50; 10), `sort` (`units` por defecto, `revenue`) | `TopProductsOut` | 401, 403, 422, 503 |
| GET | `/api/v1/reports/orders-by-status` | admin | `from`, `to` | `OrdersByStatusOut` | 401, 403, 422, 503 |

**Parámetros comunes.** `from` y `to` están entre 2000-01-01 y 2100-12-31, con los valores por defecto del §3. Un valor desconocido de `group` o `sort`, un `limit` fuera de 1–50 o una fecha mal formada → 422 (validación de FastAPI). `from > to` y un rango de más de 366 días → 422 con `details[0].loc = ["query", "to"]` y mensajes «La fecha final debe ser igual o posterior a la inicial.» y «El rango máximo es de 366 días.». Los parámetros desconocidos se ignoran (FastAPI).

**`SalesReportOut`**
```json
{
  "from": "2026-11-01", "to": "2026-11-28", "group": "day", "timezone": "America/Lima",
  "totals": {
    "orders": 12, "refunded_orders": 1,
    "gross": {"amount": 15800000, "currency": "PEN"},
    "refunded": {"amount": 1200000, "currency": "PEN"},
    "net": {"amount": 14600000, "currency": "PEN"}
  },
  "series": [
    {"period": "2026-11-01", "orders": 0, "gross": {"amount": 0, "currency": "PEN"},
     "refunded": {"amount": 0, "currency": "PEN"}, "net": {"amount": 0, "currency": "PEN"}}
  ]
}
```
`orders` = pedidos con `paid_at` en el período (incluye los reembolsados); `refunded_orders` = de ellos, los reembolsados; `series` ordenada por `period` ascendente, de `bucket_start(from)` a `bucket_start(to)`, sin huecos.

**`TopProductsOut`**
```json
{
  "from": "2026-11-01", "to": "2026-11-28", "sort": "units",
  "items": [
    {"rank": 1, "product_id": "b1c9…", "sku": "VAL-AUR-001", "name": "Valmont Aurora",
     "status": "published", "units": 7, "revenue": {"amount": 59150000, "currency": "PEN"}}
  ]
}
```
`status` ∈ `published`, `draft`. Lista vacía si no hubo ventas. Sin imágenes ni enlaces públicos (el administrador navega por `product_id`).

**`OrdersByStatusOut`**
```json
{
  "from": "2026-11-01", "to": "2026-11-28", "total": 40,
  "items": [{"status": "pendiente_pago", "count": 3}, {"status": "pagado", "count": 5}, "… 8 elementos siempre …"]
}
```

**Errores** (formato común `{"error": {"code", "message", "details"}}`, `shared/errors.py`): `unauthenticated` 401 con `WWW-Authenticate: Bearer`; `forbidden` 403; `validation_error` 422 sin devolver el `input`; `auth_unavailable` 503. No hay 404, 409 ni 413.

**Compatibilidad (`api-contract-review`):** rutas nuevas, sin consumidores previos; añadir campos a las respuestas después es compatible; cambiar la regla de reembolsos (D-R1) o el sentido de `period` sería incompatible y exige versión nueva.

## 8. Dependencias

- **Consume:**
  - `identity`: `require_admin` y `CurrentUser` (excepción (2) de modules.md §3; ya la usan los routers `admin`).
  - Lectura SQL de `orders`, `order_lines` y `products` con las columnas del §6: **excepción (8) propuesta (E-1)**, para que la registre el Leader en `modules.md` §3 antes de T-161. Alternativa descartada: vistas de contrato en orders (`app.order_sales`), más ceremonia por la misma lectura.
  - Reloj de la BD (`SELECT now()`), con un puerto `Clock` propio de reports.
- **Expone:** los tres `GET`. No exporta casos de uso a otros módulos en el MVP.
- **Frontend** (`docs/modules/ui` §10): `lib/api/admin-reports.ts`, página `/admin/reportes` y el KPI del panel (`loadDashboard`). **Cierre de H-B1:** el KPI «Ventas del período» llama a `GET /reports/sales` (por defecto, últimos 30 días) y muestra `totals.net`; no hace falta el endpoint de resumen. T-141 (resumen único del panel) sigue en BACKLOG y, si algún día se hace, puede incluir esa cifra. D-B1 (módulos «Pronto») se cumple: «Reportes» pasa a habilitado.
- **Arquitectura:** `domain.py`, `application.py` (puertos `ReportsReadModel`, `Clock` y tres casos de uso), `adapters/persistence.py`, `adapters/http.py`; sin `wiring.py` (nadie compone reports).

## 9. Seguridad

- **Autorización:** `require_admin` en las tres rutas, a nivel de ruta (`dependencies=[Depends(require_admin)]`); 403 al cliente y 401 sin sesión. Prueba de contrato: toda ruta de `/api/v1/reports/*` del OpenAPI exige `require_admin`.
- **Datos personales (RNF10, Ley 29733):** ninguna respuesta lleva `user_id`, nombre, correo, teléfono ni dirección; solo agregados y datos de catálogo. No se registra la consulta con datos.
- **Caché:** `Cache-Control: private, no-store` en las tres respuestas; el frontend (SSR, D-050) las pide sin proxy y con `no-store`.
- **Entrada:** fechas y enumerados tipados; `group` y `sort` nunca se concatenan al SQL (enumerados cerrados y parámetros enlazados); `limit` ≤ 50; rango ≤ 366 días.
- **Auditoría (RF14):** no aplica; RF14.01 cubre operaciones críticas (precio, stock, estado, pagos, roles) y los reportes son de solo lectura. Si se quisiera auditar el acceso a los reportes, sería una decisión nueva.
- **Disponibilidad:** consultas agregadas con índices (§6) y tope de rango; sin carga en la tienda pública (rutas de administración).
- **Frontend:** SSR; el token no sale del servidor de Astro (D-050); formularios `GET`; sin `innerHTML`; nombres de producto escapados.

## 10. Criterios de aceptación

- [ ] CA-REPORTS-01 (UC-01, RF07.01): con pedidos pagados en varios días, `GET /reports/sales?group=day` devuelve un punto por día del rango (con ceros), `orders`, `gross`, `refunded` y `net` correctos, y `totals` igual a la suma de la serie.
- [ ] CA-REPORTS-02 (UC-01, RF07.04, R5): un pedido pagado a las `04:59:59Z` cuenta en el día anterior de Lima y uno a las `05:00:00Z` en el siguiente; el límite del último día incluye hasta `23:59:59` de Lima.
- [ ] CA-REPORTS-03 (UC-01, RF07.04, R1, R4): un pedido pagado y luego cancelado con reembolso suma su total en `gross` y en `refunded` y 0 en `net`; uno `pendiente_pago`, `expirado` o `cancelado` sin pago no suma nada; `net ≥ 0` siempre.
- [ ] CA-REPORTS-04 (UC-01, R5): `group=week` agrupa de lunes a domingo con `period` = lunes y `group=month` con `period` = día 1; los extremos parciales solo suman lo comprendido entre `from` y `to`.
- [ ] CA-REPORTS-05 (UC-01, R7): `from > to`, un rango de 367 días, una fecha fuera de 2000–2100, una fecha mal formada y un `group` desconocido → 422 con el formato común y sin eco del `input`; 366 días exactos → 200.
- [ ] CA-REPORTS-06 (UC-01, §3): sin parámetros, `from` = hoy − 29 y `to` = hoy en Lima, y la respuesta lo dice; con solo `from` o solo `to`, los complementos del §3.
- [ ] CA-REPORTS-07 (UC-02, RF07.02, R8): el top ordena por `units` y desempata por `revenue`, `sku` y `product_id` (resultado idéntico en dos llamadas); `sort=revenue` ordena por ingresos; `limit` recorta y `rank` es 1…n.
- [ ] CA-REPORTS-08 (UC-02, R8): las líneas de un pedido reembolsado no cuentan; un producto despublicado sigue en el top con `status = "draft"`; el nombre y el SKU son los actuales del catálogo.
- [ ] CA-REPORTS-09 (UC-02, R8): la suma de `revenue` de todos los productos (sin límite) es igual a la suma de los subtotales de los pedidos pagados no reembolsados del período.
- [ ] CA-REPORTS-10 (UC-03, RF07.03, R9): devuelve siempre los 8 estados en el orden del ciclo de vida, con 0 en los vacíos; `total` es la suma; el período usa `created_at` en Lima.
- [ ] CA-REPORTS-11 (UC-03, R9): un pedido `pendiente_pago` con `expires_at` pasado se cuenta como `expirado` sin modificar la fila.
- [ ] CA-REPORTS-12 (§9): sin token → 401; token válido de un cliente → 403; ambos con el formato común y sin datos; vale para las tres rutas.
- [ ] CA-REPORTS-13 (§9, RNF10): el JSON de las tres respuestas no contiene `user_id`, correo, teléfono, nombre de destinatario ni dirección (inspección del cuerpo con pedidos que los tienen).
- [ ] CA-REPORTS-14 (§7): las tres respuestas llevan `Cache-Control: private, no-store`; el OpenAPI declara 401, 403, 422 y 503 y `Money` con `currency` obligatoria.
- [ ] CA-REPORTS-15 (§6, RNF03): con datos de demostración, las tres consultas responden p95 < 300 ms; `EXPLAIN` de UC-01 y UC-03 usa los índices nuevos (comprobable con un volumen sembrado).
- [ ] CA-REPORTS-16 (UC-01, UC-02, UC-03): las tres lecturas no cambian ninguna fila (estado, reservas, `updated_at`); el rol `valmont_app` no necesita permisos nuevos.
- [ ] CA-REPORTS-17 (frontend, UC-01…03): `/admin/reportes` pinta ventas, productos y pedidos por estado con tablas accesibles (`DataTable`, `caption`, `scope="col"`), filtros por GET (`from`, `to`, `group`, `sort`) que sobreviven a la recarga, y estados cargando, error por bloque, vacío y éxito.
- [ ] CA-REPORTS-18 (frontend, R10): ningún importe se calcula en el cliente; los céntimos del servidor se formatean con `formatMoney`; las fechas, `dd/mm/aaaa` (D-B5).
- [ ] CA-REPORTS-19 (frontend, §9): un cliente que abre `/admin/reportes` ve «Sin permiso» (403) y sin sesión va al ingreso; un 422 de fechas se muestra junto a los campos.
- [ ] CA-REPORTS-20 (UC-04, H-B1): el KPI «Ventas del período» del panel deja de estar `pending`: muestra `totals.net` de los últimos 30 días y el número de pedidos; si la llamada falla, solo ese KPI degrada; el menú «Reportes» ya no dice «Pronto» y enlaza a `/admin/reportes`.
- [ ] CA-REPORTS-21 (frontend, RNF07): axe sin violaciones en `/admin/reportes`; todo gráfico (si D-R4 lo incluye) tiene una tabla equivalente y no usa solo el color.

## 11. Plan de pruebas

Las escribe y ejecuta solo `qa-reviewer` (D-028, D-033).

- **Unitarias (dominio, sin BD ni red):** `ReportPeriod` (resolución de valores por defecto, 366 y 367 días, invertido, bordes 2000/2100); `bucket_start` y `bucket_starts` para día, semana (lunes; cruce de año; semana ISO 53) y mes (31, 30 y 29 días; cruce de año); serie densa y totales (la suma de la serie = totales); `net = gross − refunded`; casos de uso con un `ReportsReadModel` falso (se respeta el orden, `limit`, `rank`, los 8 estados).
- **Integración con BD real (T-018r, marcadas `integration`):**
  - Datos sembrados por la suite con pedidos en los estados pagado, en preparación, entregado, pendiente, vencido, cancelado sin pago y cancelado con reembolso, con `paid_at` en los bordes de Lima (`04:59:59Z`, `05:00:00Z`, fin de mes, cambio de año).
  - Las tres consultas contra los CA-01…11 y la invariante de CA-09.
  - Productos despublicados; empates de unidades con distinto ingreso y de ambos.
  - `EXPLAIN` con volumen sembrado (CA-15) y la migración (`alembic upgrade` y `downgrade` de los dos índices, `alembic check` sin diferencias).
  - No-escritura (CA-16).
- **Contrato (OpenAPI):** las tres rutas, parámetros, enumerados, `Money-Output` con `currency` obligatoria, respuestas 401, 403, 422 y 503, `Cache-Control`; `ORDER_STATUSES` igual al CHECK `ck_orders_status`; las rutas de reports están todas bajo `require_admin`.
- **Seguridad:** 401, 403 (cliente con `role='customer'`) y 200 (administrador) en las tres rutas; ausencia de datos personales (CA-13); `group` con `'; DROP…`, `limit=0`, `limit=51`, fechas malformadas → 422 sin 500; sin traza en los errores.
- **Frontend:** unitarias de `admin-reports.ts` (consultas exactas, errores) y del parseo de filtros; Container API de los componentes (datos, vacío, error por bloque, `pending` del KPI); **E2E** con Playwright y un administrador de la suite (D-AB3): pedidos sembrados por la API, `/admin/reportes` con cifras que coinciden con las del servidor, filtros por URL, 403 de un cliente, 401 sin sesión, KPI del panel y menú sin «Pronto»; axe; capturas a 1440 contra el frame de Figma (T-165).
- **Bordes:** período sin ventas (todo ceros, vacío en la interfaz); un solo día; rango de 366 días con `group=day`; `limit=50` con menos de 50 productos; nombre de producto largo; importes grandes (≥ 10⁹ céntimos) sin pérdida de precisión.

## 12. Preguntas abiertas

| ID | Pregunta | Hipótesis conservadora | Decide |
|---|---|---|---|
| D-R1 | Atribución de reembolsos: ¿al período en que se pagó (A) o al período en que se reembolsó (B, exige un importe con signo)? | A (R4): `net ≥ 0`, `Money` sin cambios | Usuario |
| D-R2 | Ranking del top: ¿unidades, ingresos o ambos con parámetro? | `sort` con `units` por defecto | Usuario |
| D-R3 | Rango máximo y por defecto | 366 días y últimos 30 días | Usuario |
| D-R4 | ¿Gráfico en el MVP? | Gráfico de barras en SVG propio con la tabla como alternativa (sin dependencias nuevas) | Usuario |
| D-R5 | KPI del panel: ¿cifra de los últimos 30 días con `GET /reports/sales`, esperar a T-141 o mes en curso? | Últimos 30 días con `/reports/sales` | Usuario |
| D-R6 | Exportación a CSV | Fuera del MVP (RF07 no la pide) | Usuario |
| D-R7 | Productos despublicados en el top | Aparecen con la etiqueta «No disponible» | Usuario |
| D-R8 | Diseño de `/admin/reportes` | frontend-lead lo diseña en Figma y el usuario lo aprueba (D-046) | Usuario |
| E-1 | Lectura SQL de orders y catalog por reports: excepción (8) en `modules.md` §3 o vistas de contrato en orders | Excepción (8), con las columnas del §6 | Leader (con backend-lead) |
| E-2 | Los dos índices del §6 en una migración propia de T-162 y el id de la revisión frente a T-158 | Migración de reports, id libre al implementar | backend-lead |
| H-3 | El reporte cuenta como `expirado` el pedido pendiente ya vencido sin escribir (R9) | Sí: es la verdad de D-017 y evita escribir en una lectura | Leader |
| H-4 | `total_amount` incluye el envío (0 en el MVP); si algún día se cobra, ¿las ventas incluyen el envío? | Sí (R3); el contrato no cambia | Leader (cuando exista el cobro de envío) |
| H-5 | La zona `America/Lima` está fija en código (D-015), no es configurable | Fija | — |

## 13. Ampliación T-141: resumen del panel (D-073)

- **UC-REPORTS-04:** un administrador pide `GET /api/v1/reports/dashboard`, sin parámetros, y recibe en una llamada los KPI, las alertas y las dos tablas del panel `/admin`. Sustituye las cinco llamadas de T-145 y T-168.
- **Composición** (`modules.md` §3, excepción 7): el adaptador HTTP de reports compone, con la sesión y la transacción de la solicitud:
  - `ListAdminOrders` (`orders/adapters/wiring.py: get_list_admin_orders`), que expira antes los pedidos vencidos, como el listado;
  - `StockReader` (`inventory/adapters/wiring.py: get_stock_reader`, el mismo proveedor que usa el listado de stock);
  - `GetSalesReport` de reports.

  `domain.py` y `application.py` no cambian ni importan otros módulos.
- **REPORTS-D1 (cifras idénticas a los listados):**
  - `to_prepare` y `pending_payment` son el `total` del listado de pedidos con `status=pagado` y `status=pendiente_pago`;
  - `low_stock` y `out_of_stock` son el `total` del listado de stock con `status=low_stock` y `status=out_of_stock`;
  - `orders_to_prepare` son los 5 primeros pagados, en el orden del listado; `low_stock_items`, los 4 primeros con stock bajo, en el orden del listado;
  - `sales` son `totals.net` y `totals.orders` de `GET /reports/sales` sin fechas (últimos 30 días, D-R5), con su `from` y su `to`.
- **REPORTS-D2 (minimización):** cada pedido lleva solo `id`, `number`, `status`, `total`, `recipient_name` y `created_at`, y cada producto solo `product_id`, `name` y `available`. No van el `user_id`, el distrito, el correo, el SKU ni el stock físico.
- **REPORTS-D3 (todo o nada):** no hay respuestas parciales. Un fallo es el error común (401, 403, 503 `db_unavailable`, 500), y el panel lo muestra con `/admin/no-disponible`.
- **REPORTS-D4:** solo GET y solo administradores. `Cache-Control: private, no-store` en el 200 y en los errores 401, 403, 404 y 405. El 500 y el 503 inesperados salen del middleware común con `no-store` (igual que en el resto de rutas de reports).

```json
{"to_prepare": 3, "pending_payment": 1, "low_stock": 2, "out_of_stock": 0,
 "orders_to_prepare": [{"id": "…", "number": "VAL-000123", "status": "pagado",
   "total": {"amount": 1250000, "currency": "PEN"}, "recipient_name": "Ana Torres",
   "created_at": "2026-11-30T15:00:00Z"}],
 "low_stock_items": [{"product_id": "…", "name": "Valmont Héritage 38", "available": 1}],
 "sales": {"from": "2026-11-01", "to": "2026-11-30", "net": {"amount": 14170000, "currency": "PEN"}, "orders": 12}}
```

**Criterios de aceptación:**
- [ ] **CA-REPORTS-D1:** con datos sembrados, cada cifra y cada fila coincide con la del listado equivalente (pedidos, stock y ventas) en la misma base de datos.
- [ ] **CA-REPORTS-D2:** las filas tienen exactamente las claves de REPORTS-D2; el OpenAPI las declara así.
- [ ] **CA-REPORTS-D3:** sin token → 401; cliente → 403; BD caída → 503 `db_unavailable`. Todos con `no-store`.
- [ ] **CA-REPORTS-D4:** un pedido pendiente ya vencido no cuenta en `pending_payment`, igual que en el listado.
- [ ] **CA-REPORTS-D5 (frontend):** `/admin` hace una sola petición al backend para sus datos. El panel se ve igual que antes con datos y vacío. Un 5xx o una forma inválida → «No disponible»; 401 → ingreso; 403 → sin permiso.
