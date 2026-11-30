# Registro de decisiones — Valmont_E_Commerce

> Una entrada por decisión. No se reescriben: si una decisión cambia, se agrega otra que la reemplaza (`Reemplaza a D-xxx`).
> Estados: `PROPUESTA` (requiere aprobación del usuario) · `APROBADA` · `ADOPTADA` (decisión reversible tomada por el Leader dentro de su autoridad) · `REEMPLAZADA`.

**Plantilla para decisiones importantes (desde D-031):** Contexto · Decisión · Alcance · Fuera de alcance · Limitaciones y riesgos · Requisitos afectados · Casos de uso · Alternativas descartadas · Consecuencias (archivos y tareas) · Reversión. Las decisiones menores pueden usar solo Contexto · Decisión · Consecuencia.

| ID | Fecha | Decisión | Estado |
|---|---|---|---|
| D-001 | 2026-10-26 | Reinicio del proyecto desde cero | APROBADA |
| D-002 | 2026-10-26 | `docs/` como fuente de verdad, con la estructura del skill coordinador | APROBADA |
| D-003 | 2026-10-26 | IDs de requisitos estables; no usar `actualizar-requerimientos-rf` | ADOPTADA |
| D-004 | 2026-10-26 | Jerarquía de agentes como subagentes de Claude Code | ADOPTADA |
| D-005 | 2026-10-26 | `AGENTS.md` como instrucciones comunes a todos los agentes | ADOPTADA |
| D-006 | 2026-10-26 | Flujo visual Figma → Kombai → revisión | REEMPLAZADA por D-031 |
| D-007 | 2026-10-26 | Backend: Python 3.14 + uv + FastAPI, paquete `valmont` | ADOPTADA |
| D-008 | 2026-10-26 | Frontend: Astro 7 + npm + TypeScript strict | ADOPTADA |
| D-009 | 2026-10-26 | Supabase Auth + verificación del token en FastAPI | APROBADA |
| D-010 | 2026-10-26 | SQLAlchemy 2 síncrono + psycopg 3 + Alembic, esquema `app` | APROBADA |
| D-011 | 2026-10-26 | Docker Desktop + CLI de Supabase vía npx; lanzamiento portable con Compose | APROBADA (puerta Docker acotada por D-034) |
| D-012 | 2026-11-26 | Estilos del frontend: CSS propio con variables (`tokens.css`) y estilos con ámbito de Astro | APROBADA |
| D-013 | 2026-10-26 | Git + commit base, con credenciales fuera del proyecto | APROBADA (integración en `main`: D-034) |
| D-014 | 2026-11-26 | Islas: TypeScript sin framework; Preact solo si la isla del carrito (T-060) supera ~200 líneas de DOM | APROBADA (criterio; se aplica en T-060) |
| D-015 | 2026-10-26 | Perú: PEN en céntimos, America/Lima, Ley 29733 | APROBADA |
| D-016 | 2026-10-26 | Cancelación: cliente solo sin pagar; admin pagados con reembolso simulado | APROBADA |
| D-017 | 2026-10-26 | Reserva de stock de 30 min al crear el pedido | APROBADA |
| D-018 | 2026-10-27 | Verificación de tokens con el JWKS de Supabase (ES256); reemplaza el mecanismo de D-009 | APROBADA |
| D-019 | 2026-10-27 | Imágenes de producto en Supabase Storage, subidas a través del backend | APROBADA |
| D-020 | 2026-10-27 | Atributos de relojería: columnas para filtros + ficha técnica libre | APROBADA |
| D-021 | 2026-10-27 | Catálogo con categorías planas y sin variantes | APROBADA |
| D-022 | 2026-10-27 | Precios guardados con IGV incluido | APROBADA |
| D-023 | 2026-10-27 | Estados de disponibilidad y política de venta por producto (incluye "Bajo pedido") | APROBADA |
| D-024 | 2026-10-27 | Frontend: SSR con `@astrojs/node` para listado, categoría y ficha | APROBADA |
| D-025 | 2026-10-27 | Sesión en cookies con `@supabase/ssr`; el servidor de Astro reenvía el Bearer a FastAPI | APROBADA |
| D-026 | 2026-10-27 | Protocolo de control de versiones: commits atómicos comunicados, paquete de push y push del usuario | APROBADA |
| D-027 | 2026-10-27 | Inventory: umbral de "Últimas unidades" 2 (configurable), un solo almacén y motivos cerrados con nota | APROBADA |
| D-028 | 2026-10-27 | Las pruebas las ejecuta solo qa-reviewer; el Leader hace el commit tras su APROBADO | APROBADA (quién escribe las pruebas: D-033) |
| D-029 | 2026-10-27 | Lanzamiento portable (M1): Caddy, frontend en contenedor desde ya y primera prueba en https://localhost | APROBADA |
| D-030 | 2026-10-27 | Copias de seguridad: disco distinto más copia semanal fuera del equipo, cifradas con GPG | APROBADA |
| D-031 | 2026-11-26 | Figma por MCP reemplaza a Kombai: brief técnico de diseño y marca, inventario de vistas y componentes reutilizables | APROBADA |
| D-032 | 2026-11-26 | Modelos 5.5, esfuerzo por rol y presupuesto de tokens | APROBADA |
| D-033 | 2026-11-26 | Las pruebas las escribe y ejecuta QA; los desarrolladores no escriben pruebas | APROBADA |
| D-034 | 2026-11-26 | Integración en `main` tras el APROBADO de QA y proyecto levantado desde `main` para la revisión manual | APROBADA |
| D-035 | 2026-11-26 | Plugins, skills y MCP oficiales del proyecto declarados en `.claude/` | APROBADA |
| D-036 | 2026-11-26 | Commits y PR sin firma de IA: autoría solo del usuario | APROBADA |
| D-037 | 2026-11-26 | Promociones: porcentaje o monto fijo; alcance producto, categoría o catálogo; gana el menor precio final; vigencia obligatoria | APROBADA |
| D-038 | 2026-11-26 | Carrito: hasta 5 unidades sin pasar del stock, bajo pedido junto a stock, agotados marcados que bloquean la compra, sin caducidad, sin invitado | APROBADA |
| D-039 | 2026-11-26 | Lista de deseos: mover al carrito desde la pantalla, tope blando de 50, despublicados visibles y marcados; lectura de producto compartida en `shared/` | APROBADA |
| D-040 | 2026-11-26 | Pedidos: envío a domicilio y recojo en tienda, envío gratis a todo el Perú, datos sin DNI, bajo pedido con pago completo; proveedores `adapters/wiring.py` por módulo | APROBADA |
| D-041 | 2026-11-26 | Interfaz: respuestas P-1…P-9 (cabecera, filtros estáticos, precio es-PE con D-037, pago simulado sin PAN, cookie httpOnly, estados agrupados solo en la vista, miniaturas del lector compartido, fecha de nacimiento +18, contenido de demo) | APROBADA |
| D-042 | 2026-11-26 | Frontend: dependencias de pruebas (Vitest, happy-dom, Playwright, axe) y de sesión (`@supabase/ssr`, `supabase-js`), fuentes con la API de Astro y callback de Auth autorizado | APROBADA |
| D-043 | 2026-11-27 | Pagos simulados: resultado por los 4 últimos dígitos (matiza D-041 P-4), hasta 5 rechazos, mensaje detallado en la demo, `card_last4` guardado, pago en una sola pantalla, sin vista de administración | APROBADA |
| D-044 | 2026-11-27 | Revisión visual: foto del hero sustituida (marca ajena), Jaro solo en el wordmark, símbolo de la guía de marca, wordmark de cabecera más grande compatible con P-1 | APROBADA |
| D-045 | 2026-11-27 | Fecha de nacimiento: obligatoria en el registro, fijable una vez, menores no se registran, clientes antiguos la completan antes de comprar; edad comprobada al crear el pedido | APROBADA |
| D-046 | 2026-11-27 | Backoffice diseñado en Figma por frontend-lead desde el brief (opción 1); el usuario aprueba los frames antes de implementar | APROBADA |
| D-047 | 2026-11-27 | Endurecimiento: Idempotency-Key solo UUID, filtro bidi/invisibles común, cuerpo JSON 256 KiB, imágenes convertidas a WebP, limpieza de Storage también automática | APROBADA |
| D-048 | 2026-11-27 | Pillow aprobado para convertir las imágenes de producto a WebP optimizado y eliminar todos sus metadatos | APROBADA |
| D-049 | 2026-11-27 | Backoffice: menú con módulos «Pronto», tema por contexto, KPI derivados (endpoint de resumen después), solo transiciones válidas, fechas absolutas en Lima, importes como la tienda, reordenar con arrastre y botones | APROBADA |
| D-050 | 2026-11-27 | Backoffice por SSR sin proxy, listado de productos ya, admin local para QA y revisión (ficha aceptada), cliente por id abreviado en el MVP, rango T-142…T-149 | APROBADA |
| D-051 | 2026-11-28 | Compra del cliente por SSR con formularios (sin Preact ni /bff de pagos), mover al carrito añade y quita, contadores de cabecera y corazón en tarjetas ya, sin miniaturas en Mis pedidos | APROBADA |
| D-052 | 2026-11-28 | Perfiles: borrar los huérfanos y añadir la FK hacia auth.users (T-158); siguiente pista: reportes (T-160…T-169); sin corazón en relacionados ni contadores en páginas prerenderizadas | APROBADA |
| D-053 | 2026-11-28 | Reportes: reembolso al período de pago, top por unidades con orden por ingresos, rango 366 días (30 por defecto), gráfico con librería, KPI de 30 días, sin CSV, despublicados como «No disponible», diseño en Figma | APROBADA |
| D-054 | 2026-11-28 | Credenciales locales de revisión (admin y comprador) en backend/.env, mostradas en una tabla al final de review-up.sh | APROBADA |
| D-055 | 2026-11-28 | Asistente: replanteo con agente interno (OpenRouter, memoria y perfil en el sistema, búsqueda vectorial), httpx, perfil + último chat 24 h en servidor, todo con sesión, widget en casi todas las páginas, Figma, TypeScript, aviso y botones rápidos, evaluación opt-in, cumplimiento Perú → EE. UU. → ISO | APROBADA (plan v2 pendiente) |
| D-056 | 2026-11-28 | Asistente plan v2: ideas de Hermes Agent sin instalarlo, ZDR estricto y rol estricto del asistente, sin embeddings en el MVP, chat 24 h desde el último mensaje, sin «Temporadas», cuidado solo con documentación oficial, lanzador sin sesión, inferidos 180 días, aviso por cuenta y versión, modelos de OpenRouter por configuración | APROBADA |
| D-057 | 2026-11-28 | Asistente: guía de cuidado en JSON versionado, evidencia del aviso borrada con la cuenta, términos de relojería en breve, «Ayúdame a elegir» con recomendar y comparar (1 a 1, varios o los deseados), borradores del aviso y de la guía por el Leader, claves del asistente en `.env` | APROBADA |
| D-058 | 2026-11-28 | Asistente: frames de T-187 aprobados, guía en «tú» firmada por el gerente y visible en el backoffice, aviso v1 cargado pendiente del asesor, borrador de los datos de servicio, stock de demostración repuesto, tope de presupuesto | APROBADA |
| D-059 | 2026-11-29 | Asistente: puerta D-011 abierta para T-196 (purga programada y exclusión del chat del respaldo) y corrida de la evaluación real T-192 autorizada hasta US$ 5 | APROBADA |
| D-060 | 2026-11-29 | Política de privacidad versión 2026-11 (28-11-2026) por la sección del asistente; los registros nuevos aceptan esa versión | APROBADA |
| D-061 | 2026-11-29 | Corrida de confirmación de T-192 autorizada (dentro del tope de US$ 5 de D-059); resultado aprobado, modelo definitivo Haiku 5.5 con respaldo Sonnet 5.5 | APROBADA |
| D-062 | 2026-11-29 | Historial local del chat: se mantiene (hasta 200 mensajes, hasta cerrar sesión) y se informa; aviso del asistente versión 2 que todos aceptan de nuevo | APROBADA |
| D-063 | 2026-11-29 | Fase 7 (endurecimiento y entrega): dominio por variable de entorno, catálogo realista versionado solo para desarrollo y pruebas, rendimiento con Playwright, orden docs y semilla → regresión y a11y/rendimiento → despliegue y runbook | APROBADA |
| D-064 | 2026-11-29 | Alcance del backoffice para el MVP: Inventario y Promociones antes de cerrar; Clientes y Auditoría después del MVP | APROBADA |
| D-065 | 2026-11-29 | Inventario y Promociones: frames aprobados; selector de 48 relojes con filtro local, detalle de inventario como página, confirmación solo en merma, alcance «Todo el catálogo», mapa de tonos y fechas en hora de Lima | APROBADA |
| D-066 | 2026-11-29 | Aprobación del asesor legal: aviso del asistente versión 2 y sección «Asistente de IA» de `/privacidad` (política 2026-11) aprobados sin cambios; cierra lo pendiente de D-058.3 y D-062 | APROBADA |
| D-067 | 2026-11-29 | Fichas D-011 de T-018h y T-018g confirmadas; HSTS de 1 año sin `includeSubDomains` ni `preload`; prueba Docker en un stack aparte con `deploy/.env` nuevo | APROBADA |
| D-068 | 2026-11-29 | Recuperación de contraseña (RF01.04) en v1.1.0: pantallas propias con el diseño de ingreso, cierre de las demás sesiones al cambiarla y plantillas de correo en español también en el stack de lanzamiento | APROBADA |
| D-069 | 2026-11-29 | Backoffice Clientes y Auditoría (v1.2.0): solo consulta; detalle con todo el perfil; abrir el detalle de un cliente se audita; patrones del backoffice sin frames nuevos | APROBADA |
| D-070 | 2026-11-29 | Decisiones técnicas de T-225: correo por la vista `app.auth_emails`, nº de pedidos con lectura SQL (excepción 10), `customer_viewed` con `{"scope": "profile"}`, filtro de actor por nombre o correo, dos índices de auditoría y `GET /audit/filters` | APROBADA |
| D-071 | 2026-11-29 | Frontend de Clientes y Auditoría: la búsqueda (`q`, `actor_q`) viaja en la URL de la lista; la ficha avisa de que abrirla queda auditado | APROBADA |
| D-073 | 2026-11-30 | Resumen del panel (T-141): `GET /reports/dashboard` compone los casos de uso de orders e inventory; sin alerta de vencimiento; todo o nada | APROBADA |
| D-074 | 2026-11-30 | Demostración pública con un túnel rápido de Cloudflare (T-236): servicio `tunnel` en el perfil `tunnel` y puerto interno `:8081` de Caddy, sin publicar. `deploy/scripts/tunnel.sh` cambia `PUBLIC_URL` y reconstruye. El público entra con 5 cuentas invitado; la de administración, solo el presentador. Los datos de la demo se completan sin borrar (T-237). | APROBADA |
| D-072 | 2026-11-30 | v1.2.1: la ficha del cliente deja de mostrar la fecha de nacimiento (corrige D-069.2, recomendación del asesor legal); la BD caída responde 503 `db_unavailable` | APROBADA |

---

### D-001 — Reinicio desde cero
- **Contexto:** la sesión anterior dejó errores: `git init` sin commit inicial, un worktree en rama huérfana y un movimiento de `backend/` bloqueado por un lock de archivos de Windows.
- **Decisión:** se descarta todo lo anterior. Al reiniciar, la raíz solo contenía carpetas vacías de configuración de IA.
- **Consecuencia:** no se arrastra código previo; ver la lección en [setup.md](setup.md#problemas-conocidos).

### D-002 — `docs/` como fuente de verdad
- **Contexto:** el prompt maestro propone `/doc/00-project…07-decisions`; el skill `coordinador-multiagente` y la carpeta existente usan `docs/` con `planning.md`, `modules.md`, `requirements.md`, `setup.md`, `design_ui/`, `skills/` y `agents/`. El usuario pidió respetar la estructura actual.
- **Decisión:** usar `docs/` con la estructura del skill, más `decisions.md`, `prompt_maestro.md` y `modules/<módulo>/` (SPEC y STATUS por módulo). El prompt maestro permite adaptar nombres y granularidad (§9).
- **Alternativas:** `/doc` con 8 subcarpetas (rechazada: duplica la convención del skill y crea archivos vacíos).
- **Consecuencia:** el mapeo del §9 del prompt maestro está en [agents/_registry.md](agents/_registry.md).

### D-003 — Identificadores de requisitos estables
- **Contexto:** el prompt maestro exige identificadores estables; la skill `actualizar-requerimientos-rf` renumera todo el documento y su dominio es un sistema de cobranzas.
- **Decisión:** `RFnn.mm` sin renumeración; las reglas de edición están en la cabecera de [requirements.md](requirements.md).
- **Consecuencia:** esa skill de usuario no se usa en este proyecto.

### D-004 — Jerarquía de agentes en Claude Code
- **Contexto:** se verificó en la documentación oficial que los subagentes (`.claude/agents/*.md`) inician con contexto aislado, reciben skills precargadas (`skills:`) y pueden lanzar subagentes hasta 3 niveles por debajo de la sesión principal.
- **Decisión:** Leader = sesión principal; niveles 2–4 = subagentes `backend-lead`, `frontend-lead`, `module-coordinator`, `backend-dev`, `frontend-dev`; más el auxiliar `qa-reviewer`. Los desarrolladores no pueden delegar.
- **Consecuencia:** el estado compartido vive en `docs/`; ver [agents/PROTOCOL.md](agents/PROTOCOL.md).

### D-005 — `AGENTS.md` como instrucciones comunes
- **Contexto:** Kombai lee el `AGENTS.md` de la raíz como regla de proyecto; Codex y otros agentes también lo leen; Claude Code lee `CLAUDE.md`.
- **Decisión:** `AGENTS.md` es canónico y `CLAUDE.md` lo importa (`@AGENTS.md`) y añade lo específico de Claude Code. Las reglas exclusivas de Kombai van en `.kombai/rules/`.

### D-006 — Flujo visual Figma → Kombai
- **Contexto:** el usuario usará Kombai (extensión de VS Code) conectado a Figma para el diseño visual del frontend.
- **Decisión:** Figma es la fuente visual; Kombai genera los componentes en `frontend/src/components/<área>/`; frontend-lead revisa contra [design_ui/DESIGN.md](design_ui/DESIGN.md) antes de integrarlos. El sistema de diseño de Kombai (`.ds`) se genera desde `DESIGN.md` y se guarda en `.kombai/design-systems/`.
- **Consecuencia:** Kombai no toca `backend/`, `docs/` (salvo `design_ui/`) ni `src/lib/api/`; ver `.kombai/rules/valmont-frontend.md`.

### D-007 — Backend Python 3.14 + uv + FastAPI
- **Contexto:** el sistema tiene Python 3.15.1, pero no hay garantía de ruedas binarias de todas las dependencias para 3.15. `uv` gestiona su propio intérprete.
- **Decisión:** `.python-version = 3.14`, `requires-python >= 3.14`, layout `src/` con paquete `valmont`, `fastapi[standard]`, `pytest` y `ruff` como dependencias de desarrollo.

### D-008 — Frontend Astro 7 + npm
- **Decisión:** plantilla `minimal`, TypeScript `strict`, `@astrojs/check` como verificación de tipos y npm como gestor (pnpm 11 bloquea por defecto los scripts de instalación de dependencias nativas, lo que añade fricción a los agentes).

### D-009 — Supabase Auth + verificación en FastAPI (APROBADA)
- **Decisión:** Supabase Auth gestiona registro, inicio de sesión, confirmación de correo y recuperación (RF01.01–RF01.04). El frontend inicia sesión con supabase-js y envía el access token a FastAPI. FastAPI lo verifica con PyJWT (HS256, `audience="authenticated"`, `exp` y `sub` obligatorios) usando el secreto JWT del entorno.
- **Por qué HS256:** la documentación de la CLI local y del autohospedado no ofrece claves asimétricas ni JWKS (verificado el 2026-10-26). Si llegan, el cambio se limita a `shared/auth.py`.
- **Corregido por D-018 (2026-10-27):** la suposición de HS256 resultó falsa en la prueba de punta a punta: Supabase local (Auth v2.197) firma los tokens de usuario con ES256. El resto de D-009 sigue vigente.
- **Roles:** en `app.profiles` (`customer` | `admin`), leídos en cada solicitud, por lo que se pueden revocar al instante. El perfil se crea al vuelo en la primera solicitud (`INSERT … ON CONFLICT DO NOTHING`), sin triggers en el esquema de Supabase.
- **Alternativa descartada:** auth propia en FastAPI (más código y más superficie de seguridad).

### D-010 — SQLAlchemy 2 + Alembic, esquema `app` (APROBADA)
- **Decisión:** SQLAlchemy 2 síncrono con psycopg 3; el pool de hilos de FastAPI basta para la carga prevista. Migraciones con Alembic en `backend/migrations/` (tabla de versiones en `app`). Todas las tablas en el esquema `app`, que PostgREST no expone (por defecto solo `public`, `storage` y `graphql_public`). Una transacción por solicitud vía la dependencia `get_session`. Pruebas de integración contra la BD `valmont_test`.
- **Alternativas descartadas:** migraciones SQL de la CLI de Supabase (sin autogeneración y atadas a la CLI) y `supabase-py` (sin transacciones entre tablas).

### D-011 — Docker Desktop + CLI de Supabase; lanzamiento portable (APROBADA)
- **Decisión:** en desarrollo, Docker Desktop (WSL2) + CLI de Supabase vía `npx`, con versión fijada en el `package.json` raíz (mismo comando en Windows y en Linux). Para el lanzamiento, Docker Compose con los mismos archivos en Windows 11 o Linux; para producción se recomienda Linux, porque Docker Desktop necesita una sesión iniciada. Pasos en `docs/deploy.md`.
- **Puerta Docker (condición del usuario):** toda acción de Docker (instalar, configurar, arrancar o detener contenedores, borrar volúmenes) la ejecuta el Leader tras mostrar una auditoría (qué hace, qué cambia, riesgos, cómo revertir) y recibir confirmación.
- **Alternativas descartadas:** Docker Engine en WSL2 (más pasos, no documentado por Supabase para Windows) y PostgreSQL nativo (sin Auth ni Studio locales).

### D-012 — Estilos del frontend (APROBADA, 2026-11-26)
- **Opciones:** (a) Tailwind CSS v4 con los tokens como variables CSS; (b) CSS propio con variables y estilos con ámbito de Astro.
- **Decisión del usuario:** (b). Los tokens de `docs/design_ui/BRIEF.md` §13 van en `tokens.css` como variables CSS; cada componente usa estilos con ámbito de Astro, `@layer` para la cascada y *container queries* para el responsive. Sin colores, tamaños ni fuentes sueltos (DESIGN §9).
- **Evidencia:** `docs/design_ui/VIEWS.md` §7 (Figma sin variables enlazadas, sistema pequeño y cerrado, cero dependencias nuevas).
- **Consecuencia:** la salida de referencia de Figma (Tailwind) se traduce a variables; no se instala Tailwind.

### D-013 — Git, commit base y credenciales fuera del proyecto (APROBADA)
- **Contexto:** la carpeta no es un repositorio. Los worktrees de Claude Code necesitan al menos un commit; su ausencia causó el fallo de la sesión anterior. Además, `.claude_session/` (tokens de Claude) estaba dentro del proyecto y la alcanza cualquier herramienta que lo recorra.
- **Decisión:** `git init -b main` + commit base revisado con `git status --ignored`. `.claude_session/` se mueve a `%USERPROFILE%\.claude-valmont` y `CLAUDE_CONFIG_DIR` apunta allí. El trabajo sigue en ramas por tarea; integrar en `main` lo autoriza el usuario.

### D-014 — Framework de islas (APROBADA como criterio, 2026-11-26)
- **Opciones:** TypeScript sin framework vs Preact. Se decide con la primera isla real (carrito o asistente); el prompt maestro pide no añadir un framework sin justificación.
- **Decisión del usuario:** las islas empiezan en TypeScript sin framework (`<script>` de Astro o elementos personalizados). Si la isla del carrito (T-060) supera ~200 líneas de manipulación de DOM, frontend-lead propone adoptar Preact (`preact` + `@astrojs/preact`) en `Cart`, `CheckoutForm` y `ChatWidget`, con la medida del tamaño, y el usuario aprueba las dependencias.
- **Evidencia:** `docs/design_ui/VIEWS.md` §8.

### D-015 — País de operación: Perú (APROBADA)
- **Decisión:** importes en soles como entero en céntimos con código ISO 4217 (`{"amount": 125000, "currency": "PEN"}` = S/ 1,250.00 en formato `es-PE`; corregido el 2026-10-27, el ejemplo original decía "S/ 1 250,00"). Fechas guardadas y transmitidas en UTC; los períodos de los reportes se calculan en `America/Lima` (RF07.04). La protección de datos personales sigue la Ley 29733 y su reglamento (RNF10).

### D-016 — Cancelación de pedidos (APROBADA)
- **Decisión:** el cliente solo cancela pedidos en `pendiente_pago`. Un administrador puede cancelar un pedido pagado antes del envío; esa cancelación registra un reembolso simulado (RF05.05, ahora MVP). Los reportes de ventas cuentan lo pagado menos lo reembolsado.
- **Por qué:** evita pedidos cancelados con pago aprobado y sin devolución (auditoría #3) y encaja con la atención personalizada de una marca de lujo.

### D-017 — Reserva de stock al crear el pedido (APROBADA)
- **Decisión:** al crear el pedido, cada línea reserva stock con una única sentencia condicional (`UPDATE … WHERE disponible >= cantidad`); si no actualiza filas, no hay stock y el pedido no se crea. La reserva vence a los 30 minutos. La disponibilidad solo cuenta las reservas vigentes, así que la caducidad es correcta sin proceso en segundo plano. Al registrarse el pago, la reserva se convierte en descuento de stock; un pedido vencido pasa a `expirado` al consultarse.
- **Por qué:** evita vender dos veces la misma unidad bajo concurrencia (auditoría #2) y que los checkouts abandonados bloqueen stock para siempre (auditoría #4).

### D-018 — Verificación de tokens con el JWKS de Supabase (APROBADA; reemplaza el mecanismo de D-009)
- **Contexto:** en la prueba de punta a punta de T-016, un access token real de Supabase local llegó con `alg: ES256`, y la verificación HS256 lo rechazó (401). Supabase recomienda validar contra su JWKS público.
- **Decisión del usuario:** FastAPI descarga y cachea las claves públicas de `<SUPABASE_URL>/auth/v1/.well-known/jwks.json` y valida firma ES256, `aud=authenticated`, `iss` esperado, `exp` y `sub`. Ajustes: `SUPABASE_URL` (dónde el backend alcanza Auth) y `SUPABASE_JWT_ISSUER` opcional (por defecto `<SUPABASE_URL>/auth/v1`; en producción el `iss` público puede diferir de la URL interna de Docker). El backend ya no guarda ningún secreto compartido. Si Auth no responde → 503 `auth_unavailable`; un token inválido → 401 `unauthenticated`.
- **Alternativas descartadas:** preguntar a Auth en cada solicitud (una llamada de red por solicitud) y forzar HS256 (no recomendado por Supabase y sin forma documentada).

### D-019 — Imágenes de producto en Supabase Storage (APROBADA)
- **Decisión del usuario:** un bucket público `products`. El administrador sube desde el backoffice; FastAPI valida (JPEG, PNG o WebP; hasta 5 MB) y sube con la clave de servicio de Supabase, que solo existe en el backend (`SUPABASE_SERVICE_ROLE_KEY`). La URL pública y la ruta se guardan en `app.product_images`. En producción, los archivos viven en el volumen del Supabase autohospedado, con el mismo backup que la BD.
- **Consecuencia:** hay que activar `[storage]` en `supabase/config.toml` (puerta Docker) antes de la tarea de imágenes.
- **Alternativas descartadas:** carpeta en el servidor del backend (backup y escalado aparte) y URLs externas (dependencia de terceros).

### D-020 — Atributos de relojería (APROBADA)
- **Decisión del usuario:** columnas tipadas para los filtros de RF02.03 (tipo de movimiento, material de la caja, diámetro en mm, resistencia al agua en m), con listas de valores que gestiona el administrador (`app.movement_types`, `app.case_materials`), y una ficha técnica libre `specs` (jsonb) que se muestra pero no filtra.
- **Alternativa descartada:** atributos dinámicos tipo EAV (filtros complejos y lentos).

### D-021 — Categorías planas, sin variantes (APROBADA)
- **Decisión del usuario:** cada reloj es un producto con su SKU y su stock; cada producto pertenece a una sola categoría de primer nivel.
- **Alternativas descartadas:** colecciones editoriales y variantes por correa o tamaño (se pueden añadir después sin romper el modelo).

### D-022 — Precio con IGV incluido (APROBADA)
- **Decisión del usuario:** el precio guardado y mostrado es el precio final al consumidor, en céntimos de PEN, con IGV incluido. El desglose del IGV (18 %) solo se calculará cuando haya comprobantes electrónicos (fuera del MVP).

### D-023 — Disponibilidad y política de venta por producto (APROBADA)
- **Decisión del usuario:** el cliente ve cuatro estados: **Disponible**, **Últimas unidades**, **Agotado** y **Bajo pedido** (con su plazo estimado). Cada producto tiene una política de venta configurable: `stock` (solo se vende con stock; sin stock = Agotado), `made_to_order` (siempre Bajo pedido) o `backorder` (con stock se vende normal; al agotarse pasa a Bajo pedido). Los productos bajo pedido llevan `lead_time_days`.
- **Consecuencias:** catalog guarda la política y el plazo (T-026); inventory calcula el estado (T-030), con un umbral de "últimas unidades" por decidir (propuesta: 2); orders crea pedidos bajo pedido sin reserva de stock y con fecha estimada (RF04.07, RN-16). Las condiciones comerciales del bajo pedido (adelanto, cancelación, plazos) se preguntarán en la SPEC de orders.

### D-024 — Renderizado en servidor del catálogo (APROBADA)
- **Decisión del usuario:** listado, categoría y ficha se renderizan en el servidor con `@astrojs/node` (standalone) y caché corta; portada y páginas legales, estáticas. Motivos: filtros y paginación por URL, SEO completo y precio y disponibilidad siempre al día (RN-14).
- **Consecuencias:** nueva dependencia de frontend (`@astrojs/node`); en el hito M1 el frontend corre como contenedor Node.

### D-025 — Sesión en cookies con @supabase/ssr (APROBADA)
- **Decisión del usuario:** la sesión de Supabase viaja en cookies seguras (httpOnly) gestionadas con `@supabase/ssr`. El servidor de Astro lee la sesión y reenvía `Authorization: Bearer` a FastAPI.
- **Consecuencias:** FastAPI no necesita CORS para el sitio; el token no queda expuesto a scripts del navegador; cuenta y carrito se pueden renderizar en el servidor. Requiere D-024.

### D-026 — Protocolo de control de versiones (APROBADA)
- **Petición del usuario (2026-10-27):** cada implementación o aporte atómico completo queda registrado en un commit; los agentes pueden hacer commits, pero siempre se comunican al usuario y se recopilan para que él haga el push.
- **Decisión:** reglas en `docs/agents/PROTOCOL.md` §11 y procedimiento en la skill `version-control`. Un commit por aporte atómico con puertas en verde; formato `<tipo>(<ámbito>): <resumen> (T-NNN)` con trailer `Agent:`; los subagentes hacen commit solo si su paquete dice `Commit: sí` y lo listan en el punto 12 del traspaso; el Leader lo informa al usuario en el mismo turno y prepara el paquete de push desde `git log` (sin listas a mano). Solo el usuario hace push; integrar en `main`, con su autorización.
- **Cumplimiento:** hooks versionados en `.githooks/` (`commit-msg`: formato y `T-NNN`; `pre-commit`: `.env`, secretos literales, JWT y valores en `.env.example`), activos con `git config core.hooksPath .githooks`.
- **Modificada por D-028:** los commits del trabajo delegado los hace el Leader tras el `APROBADO` de qa-reviewer; los subagentes ya no hacen commit.

### D-027 — Inventory: umbral, ubicación y motivos (APROBADA)
- **Decisiones del usuario:** "Últimas unidades" con 2 o menos unidades disponibles, como ajuste global que el admin cambia sin desplegar; un único almacén (las ubicaciones se pueden añadir después sin romper el modelo); motivos de movimiento cerrados (`entrada`, `ajuste_inventario`, `merma`, `devolucion`) con nota obligatoria en ajustes y mermas, más `venta`, que registra el sistema.
- **Refinamiento técnico del Leader:** como las reservas vencen solas (D-017), la reserva atómica bloquea la fila de stock (`FOR UPDATE`), suma las reservas vigentes e inserta la nueva; varias líneas se bloquean ordenadas por producto. Misma garantía sin carreras que pedía D-017 (SPEC de inventory, INVENTORY-R4).

### D-028 — Las pruebas las ejecuta QA (APROBADA)
- **Petición del usuario (2026-10-27):** "Cada pruebas y tests las corren los QA, no los mismos desarrolladores".
- **Qué puede ejecutar quien implementa** (backend-dev, frontend-dev, Kombai u otro agente, por elección del usuario): escribe el código y sus pruebas, pero no las ejecuta.
  - No ejecuta `pytest` (unitarias o de integración), las migraciones reversibles, `alembic check`, `npm run build` ni E2E.
  - Solo puede pasar el análisis estático (`ruff format`, `ruff check`, capas, `npm run check`), que no cuenta como evidencia.
- **Quién verifica:** `qa-reviewer` ejecuta todas las puertas de toda tarea con código y es el único que puede declarar que pasan. Los líderes, el coordinador y el Leader tampoco ejecutan pruebas: se las piden.
- **Commit tras el APROBADO (también elegido por el usuario):**
  1. Quien implementa deja el cambio preparado (`git add`), sin commit, y propone el mensaje.
  2. QA verifica exactamente lo preparado y anota su huella (`git diff --cached | git hash-object --stdin`).
  3. El Leader comprueba que la huella no ha cambiado y hace el commit.

  Esto cambia D-026 en quién hace el commit.
- **Vigencia:** desde 2026-10-27, después del commit `615189d` (ronda 2 de T-042, hecha antes de la regla).
- **Coste asumido:** toda tarea con código pasa por qa-reviewer, y una errata en una prueba cuesta una ronda de QA.
- **Dónde se aplica:**
  - `AGENTS.md` y `CLAUDE.md`.
  - `docs/agents/PROTOCOL.md` §1, §3, §5, §6 y §11.
  - `.claude/agents/*`.
  - Las skills `testing-and-quality-gates`, `version-control`, `context-handoff`, `backend-module-implementation` y `frontend-module-implementation`.

### D-029 — Lanzamiento portable, hito M1 (APROBADA)
- **Decisiones del usuario (2026-10-27):**
  - Proxy inverso **Caddy**: HTTPS automático cuando haya dominio; con `localhost`, su autoridad interna.
  - El **contenedor del frontend** (Astro SSR con `@astrojs/node`, D-024) entra ya en M1, con el esqueleto actual.
  - La primera prueba se hace en este Windows 11 con `https://localhost`. El dominio real se configura después cambiando una variable.
- **Refinamiento técnico del Leader:**
  - Solo Caddy publica puertos (80/443). En la prueba local se enlazan a `127.0.0.1`, así que no se exponen a la red.
  - Supabase autohospedado con los archivos oficiales en una versión fijada y sin los servicios que no se usan (realtime, functions, analytics/vector, y studio en producción).
  - El backend se conecta con el rol `valmont_app`, de privilegios mínimos. Las migraciones corren con el rol propietario.
  - Cada paso de Docker pasa la puerta D-011: ficha de auditoría y confirmación del usuario.
- **Puertos configurables (refinamiento de T-104, a petición del usuario):** Caddy publica `HTTP_PORT` y `HTTPS_PORT`, y Mailpit (solo con el perfil `local`) `MAILPIT_PORT`. Por defecto son 80/443/8025, como pide D-029. La primera prueba corrió en `127.0.0.1:18080/18443/18025`, con `PUBLIC_URL=https://localhost:18443`.
- **Riesgo principal (T-100):** el backend solo acepta tokens ES256 verificados por JWKS (D-018). El Auth autohospedado debe firmar con una clave asimétrica; si la versión oficial no lo permite, se escala antes de tocar D-018.
- **Tareas:** T-100–T-104 (`docs/agents/tasks.md`).

### D-030 — Copias de seguridad cifradas y fuera del equipo (APROBADA)
- **Decisiones del usuario (2026-10-27, RNF12 y Ley 29733):**
  - La copia diaria va a un **disco distinto** del sistema.
  - **Una vez por semana**, una copia sale del equipo: a otro disco guardado en otro sitio o a una carpeta en la nube que sincroniza el usuario.
  - Cada copia va **cifrada con GPG** a la clave pública del responsable. La clave privada se guarda **fuera del servidor** y solo hace falta para restaurar.
- **Refinamiento técnico del Leader:**
  - El cifrado es obligatorio: `backup.sh` falla si no hay destinatario GPG.
  - El texto en claro solo vive en un temporal con permisos 700, que se borra también si el proceso se interrumpe.
  - Cada copia es un único archivo `.gpg`, con su suma SHA-256 del cifrado, para comprobar la integridad sin la clave.
  - GnuPG ya viene con Git para Windows y con Linux, así que no añade dependencias.
  - La subida automática a la nube queda para después del lanzamiento.
- **Refinamientos de la prueba real (T-103, 2026-10-28):**
  - Los datos de Supabase se copian con **lista blanca**: todo `auth` (salvo `schema_migrations`), más `storage.buckets` y `storage.objects`. El rol `postgres` no puede escribir en las tablas vectoriales de Storage, y Valmont no las usa. Si se activan S3, transformaciones o vectores, hay que ampliar la lista.
  - Al restaurar se omiten las ACL de las funciones de `unaccent` en el esquema `extensions`, que son de `supabase_admin`. La ACL de `app.f_unaccent` se conserva.
  - La copia solo se restaura sobre las mismas imágenes de Supabase. El `MANIFEST` las registra y `restore.sh` avisa si difieren.
- **Tareas:** T-103.

### D-031 — Figma por MCP reemplaza a Kombai (APROBADA; reemplaza a D-006)
- **Contexto:** el usuario (2026-11-26) dejó de usar Kombai: el desarrollo visual sale de Figma, al que se accede por su MCP oficial porque ahí está el prototipado completo del proyecto. T-010 seguía bloqueada esperando D-012 y la URL de Figma.
- **Decisión:** Figma es la única fuente visual y se lee con el MCP oficial (plugin `figma@claude-plugins-official` o conector de claude.ai). El flujo es este:
  1. El usuario comparte la URL del archivo o prototipo.
  2. **T-110 (frontend-lead):** con `get_metadata` (estructura) y luego `get_variable_defs`, `get_design_context` y `get_screenshot` de los frames clave, redacta `docs/design_ui/BRIEF.md`, el **brief técnico de diseño y marca**. Cubre tokens (color, tipografía, espaciado, radios, sombras, movimiento), retícula y breakpoints, componentes base con sus variantes y estados, iconografía, tratamiento de imagen, voz y tono, accesibilidad y la correspondencia de cada token con una variable CSS.
  3. **T-111 (frontend-lead):** redacta `docs/design_ui/VIEWS.md`, el **inventario de vistas**. Para cada frame registra: ruta de Astro, layout, componentes reutilizables, datos (endpoint y RF) y estados (carga, vacío, error, éxito). Incluye una matriz de reutilización componente × vista.
  4. Con BRIEF y VIEWS se deciden D-012 (estilos) y D-014 (islas) con evidencia, no por suposición.
  5. **Implementación:** frontend-dev usa la skill `figma:figma-design-to-code` nodo a nodo. Primero los átomos reutilizables en `frontend/src/components/ui/` y después las vistas, que los componen. Un componente nuevo solo se crea si VIEWS no lista uno reutilizable.
- **Alcance:** toda la interfaz (tienda y backoffice): tokens, componentes, layouts y vistas.
- **Fuera de alcance:** Figma no define reglas de negocio, contratos ni datos, que vienen de la SPEC y la API. No se inventan activos de marca oficiales. Code Connect (`figma:figma-code-connect`) solo si el plan de Figma lo permite.
- **Limitaciones y riesgos:**
  - El MCP de Figma exige que el usuario se autentique en la configuración `.claude-valmont` (`/mcp`).
  - Figma limita las llamadas según el plan y el asiento; en los planes básicos el cupo es muy bajo. Por eso cada nodo se consulta **una vez** y su resultado se guarda en BRIEF y VIEWS. Está prohibido volver a consultar lo que ya está documentado.
  - `get_design_context` devuelve código de referencia (React + Tailwind por defecto). Se adapta a Astro y a los tokens; nunca se pega tal cual.
  - Una vista incompleta en el prototipo se registra en VIEWS como `PENDIENTE`; no se inventa.
- **Requisitos afectados:** RNF01, RNF04, RNF07, RF02, RF03, RF04, RF10, RF11; prompt maestro §3.
- **Casos de uso:**
  - CU-D1: crear el brief desde Figma.
  - CU-D2: implementar una vista nueva. Se busca su frame en VIEWS, se reutilizan los componentes listados y solo se crean en `ui/` los que falten.
  - CU-D3: el diseño cambia en Figma. frontend-lead actualiza BRIEF o VIEWS (solo la diferencia) y abre una tarea.
  - CU-D4: revisión visual. Captura de Playwright de la vista frente a `get_screenshot` del frame.
- **Alternativas descartadas:** Kombai (lo descartó el usuario); maquetar desde capturas de pantalla (se pierden los tokens exactos).
- **Consecuencias:**
  - D-006 queda REEMPLAZADA y se elimina `.kombai/`.
  - T-010 pasa a CANCELLED y la sustituyen T-110 y T-111.
  - Se actualizan PROTOCOL §1 y §9, `AGENTS.md`, `CLAUDE.md`, `design_ui/DESIGN.md`, `frontend-lead`, `frontend-dev`, la skill `frontend-module-implementation` y `setup.md` §1 y §5.
- **Reversión:** restaurar `.kombai/` desde el commit anterior a T-108.

### D-032 — Modelos 5.5, esfuerzo por rol y presupuesto de tokens (APROBADA)
- **Contexto:** el usuario (2026-11-26) pidió que el Leader defina modelo, esfuerzo, responsabilidad y especificación de cada agente con modelos 5.5, con eficiencia y calidad, y cuidando el consumo de tokens. T-107 había puesto todos los subagentes en Sonnet 5.5 sin fijar el esfuerzo.
- **Decisión:**

  | Rol | Modelo | Esfuerzo | Motivo |
  |---|---|---|---|
  | Leader (sesión principal) | Opus 5.5 | `high`; `xhigh` solo para decisiones de arquitectura o seguridad | Coherencia global; lo elige el usuario con `/model` |
  | `backend-lead`, `frontend-lead` | Sonnet 5.5 | `high` | Diseño y revisión de contratos |
  | `module-coordinator` | Sonnet 5.5 | `high` | Un error de especificación es el más caro de corregir |
  | `qa-reviewer` | Sonnet 5.5 | `high` | Escribe y ejecuta las pruebas (D-033) y revisa la seguridad |
  | `backend-dev`, `frontend-dev` | Sonnet 5.5 | `medium` | Implementación acotada por un paquete cerrado |
  | `code-simplifier` | Sonnet 5.5 | `medium` | Limpieza de diffs grandes |
  | Búsquedas mecánicas (agente `Explore`) | Haiku 5.5 | `low` | Barridos de archivos sin juicio de diseño |

  - **Única escalada permitida:** la auditoría final de seguridad de orders, payments y assistant (RF04, RF05, RF08) puede lanzarse con `qa-reviewer` en `model: "opus"`, y queda anotado en el traspaso.
- **Presupuesto de tokens (reglas para todo agente):**
  1. Leer `docs/` por ID o por sección (`grep`), nunca entero; `prompt_maestro.md`, solo la sección citada.
  2. Antes de explorar, buscar en claude-mem (`mem-search`); para la documentación de librerías, context7 o el MCP de Astro, no la web.
  3. Delegar solo los paquetes cuyo tamaño justifica arrancar un contexto nuevo. Lo pequeño lo hace quien lo tiene.
  4. Precargar en cada subagente (`skills:`) solo las skills de su rol; el resto se invoca cuando hace falta.
  5. Lo que se obtiene de Figma se guarda en `docs/design_ui/` y no se vuelve a consultar (D-031).
  6. Traspasos de 40 líneas como máximo, con referencias en vez de copias.
  7. Una sola ronda de QA por tarea como objetivo: el paquete llega con criterios verificables.
  8. Orquestaciones masivas (Workflow) solo si el usuario las pide.
  9. Los plugins ajenos al proyecto se desactivan en `.claude/settings.json` (D-035).
- **Alcance:** todos los agentes de Claude Code del proyecto.
- **Fuera de alcance:** el modelo de la sesión principal, que lo elige el usuario.
- **Limitaciones:**
  - `xhigh` y `max` solo existen en Opus.
  - El campo `effort` de la frontmatter necesita una versión reciente de Claude Code; si se ignora, el subagente hereda el esfuerzo de la sesión.
- **Requisitos afectados:** OE06, OE07, prompt maestro §10.7 y §22.
- **Casos de uso:**
  - CU-M1: implementar un paquete con backend-dev (Sonnet, `medium`).
  - CU-M2: especificar un módulo con module-coordinator (Sonnet, `high`).
  - CU-M3: localizar todos los usos de un símbolo con Explore (Haiku, `low`).
  - CU-M4: auditoría de payments con qa-reviewer en Opus.
- **Consecuencias:** frontmatter de `.claude/agents/*.md`, `CLAUDE.md`, PROTOCOL §1 y §8.
- **Reversión:** editar la frontmatter.

### D-033 — Las pruebas las escribe y ejecuta QA (APROBADA; modifica D-028)
- **Contexto:** el usuario (2026-11-26) indicó: "los que hacen el código (los dev), no desarrollan las pruebas, esto lo hacen los auditores (qa)". En D-028, quien implementaba escribía las pruebas.
- **Decisión:** `qa-reviewer` pasa a ser el **auditor QA**. Escribe todas las pruebas (unitarias, integración, contrato, seguridad y E2E con Playwright) a partir de la SPEC y de los criterios de aceptación, y sigue siendo el único que las ejecuta. Los desarrolladores escriben solo código de producción (y las migraciones autorizadas); no crean ni modifican pruebas, `conftest`, *fixtures*, *factories* ni datos de prueba.
- **Flujo por tarea (las pruebas salen de la especificación):**
  1. El paquete está READY, con criterios verificables y el contrato o las firmas públicas cerradas.
  2. QA escribe las pruebas y las prepara con `git add`. Puede ejecutarlas para verlas fallar.
  3. En paralelo, el desarrollador implementa: rutas disjuntas (`src/**` frente a `tests/**`), en la misma copia. Solo pasa el análisis estático y prepara sus cambios.
  4. QA ejecuta todas las puertas sobre lo preparado, anota la huella y da su veredicto.
  5. Si falla por el código, corrige el desarrollador. Si la prueba contradice la SPEC, la corrige QA. Si la SPEC es ambigua, decide el coordinador o el Leader.
  6. El Leader hace un único commit atómico con código y pruebas, e integra (D-034).
- **Alcance:** `backend/tests/**`, `frontend/tests/**`, `frontend/e2e/**` y su configuración.
- **Fuera de alcance:** QA no edita código de producción, migraciones ni `docs/`, salvo su traspaso y el STATUS de la tarea.
- **Limitaciones y riesgos:**
  - Separar autoría y prueba da independencia, a cambio de que una prueba escrita contra detalles internos no encaje. Por eso las pruebas atacan la interfaz pública (casos de uso, puertos, endpoints, DOM accesible), y las firmas van en el paquete.
  - QA recibe `Write` y `Edit`. El protocolo limita sus rutas y el Leader comprueba en el diff que no tocó `src/`.
- **Requisitos afectados:** RNF11, prompt maestro §13.
- **Casos de uso:**
  - CU-Q1: tarea nueva de backend.
  - CU-Q2: error encontrado. QA escribe la prueba que lo reproduce y el desarrollador lo corrige.
  - CU-Q3: flujo E2E con Playwright.
- **Vigencia:** las tareas que empiecen desde el 2026-11-26 (promotions en adelante). QA mantiene también las pruebas existentes.
- **Consecuencias:** `AGENTS.md`, PROTOCOL §1, §3 y §5, los agentes `backend-dev`, `frontend-dev` y `qa-reviewer`, y las skills `testing-and-quality-gates`, `backend-module-implementation`, `frontend-module-implementation` y `version-control`.

### D-034 — Integración en `main` y revisión manual tras cada implementación (APROBADA; modifica D-013 y D-011)
- **Contexto:** el usuario (2026-11-26) pidió: "después de cada implementación, se debe levantar el proyecto en main para la revisión manual", y terminar el MVP lo antes posible. Hasta ahora cada integración en `main` y cada arranque de contenedores requerían su autorización.
- **Decisión:**
  1. **Integración.** Tras el APROBADO de QA y el commit en la rama de la tarea, el Leader integra en `main` con fast-forward. El usuario lo autorizó de forma permanente el 2026-11-26. Si el fast-forward no es posible, la rama de la tarea (local y sin publicar) se rebasa sobre `main` y QA vuelve a verificar.
  2. **Revisión manual.** El Leader ejecuta `scripts/review-up.sh` en la copia de `main`. El script es idempotente: Supabase local, dependencias, migraciones aprobadas, backend y frontend en modo desarrollo. Después le pasa al usuario las URLs y qué revisar (los criterios de aceptación de la tarea). En las integraciones siguientes, los servidores de desarrollo recargan solos.
  3. **Push.** Lo sigue haciendo el usuario, con el paquete de push.
- **Autorización de Docker:** queda autorizado arrancar (`npm run db:start`) y detener conservando los datos (`npm run db:stop`) el stack local de desarrollo. Siguen pasando por la puerta D-011:
  - instalar o actualizar Docker;
  - cambiar la configuración;
  - borrar volúmenes (`supabase stop --no-backup`, `supabase db reset`);
  - todo el stack de `deploy/`.
- **Fuera de alcance:** producción, push y migraciones destructivas, que siguen requiriendo aprobación expresa.
- **Limitaciones y riesgos:**
  - `main` avanza en local sin pull request: la revisión de código es la de QA más el Leader.
  - Un fallo que aparezca en la revisión manual se corrige con una tarea `fix` nueva; `main` no se reescribe.
  - Las migraciones se aplican solas a la BD de desarrollo: solo las aprobadas por QA y reversibles.
  - Los puertos 8000 (backend) y 4321 (frontend) deben estar libres.
- **Casos de uso:**
  - CU-I1: tarea backend integrada → `/docs` de la API listo para probarse.
  - CU-I2: tarea frontend integrada → vista en `http://localhost:4321`.
  - CU-I3: el usuario rechaza la revisión → tarea `fix`.
- **Consecuencias:** PROTOCOL §11.7, `CLAUDE.md`, la skill `version-control`, `setup.md` §3 y `scripts/review-up.sh`.
- **Reversión:** volver a exigir la autorización en PROTOCOL §11.7.

### D-035 — Plugins, skills y MCP oficiales del proyecto (APROBADA)
- **Contexto:** el usuario (2026-11-26) fijó las herramientas: ponytail, find-skills, superpowers, claude-mem, frontend-design, playwright, code-simplifier, context7 y modern-web-guidance, junto con las CLI y los MCP oficiales de cada tecnología. La configuración `.claude-valmont` de las terminales del proyecto solo tenía `frontend-design`, mientras que la de usuario cargaba decenas de skills ajenas al proyecto, con el gasto de tokens que eso supone.
- **Decisión:**
  - **`.claude/settings.json` (versionado):**
    - `extraKnownMarketplaces` con ponytail y thedotmack (claude-mem).
    - Activados en `enabledPlugins`: superpowers, ponytail, claude-mem, frontend-design, playwright, code-simplifier, context7 y figma.
    - Desactivados **solo en este proyecto**: product-management, cowork-plugin-management, design, engineering, code-review, claude-code-setup, skill-creator y github.
  - **Skills de terceros**, instaladas en el proyecto con la CLI oficial `skills`: find-skills (vercel-labs/skills) y modern-web-guidance (GoogleChrome). Se versiona `skills-lock.json`; las carpetas se ignoran en git y se restauran con `npm run skills:install` (solo para Claude Code; `experimental_install` instala para todos los agentes y llena la raíz de carpetas).
  - **`.mcp.json` (versionado):**
    - `astro-docs` (`https://mcp.docs.astro.build/mcp`): solo lectura de la documentación.
    - `supabase-local` (`http://127.0.0.1:54321/mcp`): solo en desarrollo.
  - **MCP de plugin o de la cuenta:** Figma, Playwright y context7.
  - **CLI oficiales:** `uv`, `supabase` (vía `npx`), `astro`, `npm`, `git` y `skills`.
  - **Uso por rol:** la tabla canónica está en `docs/skills/README.md`.
- **Política de uso:**
  - `supabase-local` solo para lectura y diagnóstico (tablas, avisos, logs). El esquema cambia únicamente con Alembic.
  - Instalar una skill nueva (find-skills) requiere la aprobación del Leader.
  - Las skills de terceros se revisan antes de usarse, porque corren con todos los permisos del agente.
- **Limitaciones y riesgos:**
  - Al abrir el proyecto con `.claude-valmont`, Claude Code pide confiar en los marketplaces y en los plugins declarados.
  - Figma y context7 exigen OAuth del usuario.
  - `supabase-local` tiene acceso total a la BD local.
  - Desactivar un plugin aquí no lo desinstala en la cuenta.
- **Requisitos afectados:** OE06, OE07, RNF05.
- **Casos de uso:**
  - CU-T1: API de FastAPI o SQLAlchemy → context7.
  - CU-T2: HTML, CSS o JS → modern-web-guidance, obligatoria.
  - CU-T3: diseño → MCP de Figma.
  - CU-T4: E2E o revisión visual → Playwright.
  - CU-T5: diagnóstico de la BD → `supabase-local`.
  - CU-T6: falta una capacidad → find-skills, con propuesta al Leader.
- **Reversión:** borrar `.claude/settings.json`, `.mcp.json` y `skills-lock.json`.

### D-036 — Commits y PR sin firma de IA (APROBADA; modifica D-026 §formato)
- **Contexto:** el usuario (2026-11-26) asume el 100 % de la responsabilidad del proyecto y pidió quitar la firma de Claude de git: solo debe constar su firma (`Especter <especter.o.a@gmail.com>`).
- **Decisión:** ningún commit ni PR lleva `Co-Authored-By` de Claude o Anthropic, `Claude-Session`, `Agent:` ni "Generated with Claude Code". El autor y quien hace el commit es la identidad de git del usuario.
- **Cómo se garantiza:**
  - `.claude/settings.json`: `attribution` vacío e `includeCoAuthoredBy: false`.
  - El hook `.githooks/commit-msg` rechaza esos trailers.
  - Lo recogen PROTOCOL §11.4 y la skill `version-control`.
- **Alcance:** los commits desde el 2026-11-26.
- **Fuera de alcance:** la historia ya existente no se reescribe. Hacerlo cambiaría todos los hashes y es una operación destructiva que el usuario no ha pedido.
- **Limitación:** la trazabilidad de qué agente hizo qué se mantiene en los traspasos de `docs/` (STATUS y `tasks.md`), no en git.

### D-037 — Reglas de negocio de promociones (APROBADA)
- **Contexto:** SPEC de promotions (T-050, `docs/modules/promotions/SPEC.md`). El usuario respondió P-PROMO-1, 2, 3 y 6 el 2026-11-26. P-PROMO-4 y P-PROMO-5 las adopta el Leader con la recomendación de la SPEC.
- **Decisión:**
  1. **Tipo:** `percent` (entero de 1 a 90) o `fixed_amount` (céntimos de PEN, mayor que 0). El precio final nunca baja de 1 céntimo.
  2. **Alcance:** `products` (de 1 a 100 elegidos), `category` (una categoría, incluidos los productos que se añadan después) o `catalog` (todo).
  3. **Solapes:** no se acumulan. Gana la que deja el **menor precio final**; si empatan, la de menor `id`.
  4. **Redondeo:** el porcentaje se redondea al céntimo más cercano, con la mitad hacia arriba, y se calcula en enteros.
  5. **Tienda:** precio vigente más el precio original tachado (CATALOG-R13), con una forma pública válida para los dos tipos de descuento.
  6. **Vigencia:** inicio y fin obligatorios.
- **Alcance:** RF09.01 y RF09.02. El precio vigente lo calcula el servidor y lo consumen catalog (vista `app.product_effective_price`), cart y orders (puerto `GetEffectivePrices`).
- **Fuera de alcance:** cupones y códigos, descuentos por cantidad o por cliente, promociones por pedido completo y combinar descuentos.
- **Limitaciones y riesgos:**
  - Con alcance `category` o `catalog`, un producto que se crea más tarde entra en la promoción sin que nadie lo revise. La auditoría (RF14) registra la promoción, no cada producto afectado.
  - Comparar promociones por precio final hace que la ganadora pueda variar de un producto a otro dentro de una misma categoría.
- **Requisitos afectados:** RF09.01, RF09.02, RF14, RN-04 (instantánea de precio en el pedido), D-015, D-022.
- **Casos de uso:** UC-PROMOTIONS-01…06 de la SPEC.
- **Alternativas descartadas:** solo porcentaje o solo lista de productos (las recomendaba la SPEC; el usuario eligió la opción completa); acumular descuentos; prohibir solapes; vigencia sin fin.
- **Consecuencias:** excepción (5) en `docs/modules.md` §3; migración 0007; T-051…T-054.
- **Reversión:** añadir una decisión que restrinja tipos o alcances. El modelo con columna de tipo y de alcance lo admite sin migrar datos.

### D-038 — Reglas de negocio del carrito (APROBADA)
- **Contexto:** SPEC de cart (T-055, `docs/modules/cart/SPEC.md`). El usuario respondió P-CART-1…4 el 2026-11-26, en todos los casos con la opción recomendada. P-CART-5, 6 y 7 las adopta el Leader.
- **Decisión:**
  1. **Cantidad:** hasta 5 unidades por artículo, nunca más que el stock disponible.
  2. **Bajo pedido:** se añade al carrito junto con los artículos en stock (RF04.07); cada línea muestra su plazo.
  3. **Agotado o despublicado ya en el carrito:** se queda marcado con su `status` y bloquea la compra (`can_checkout = false`) hasta que el cliente lo quita o lo desmarca. Nada desaparece sin avisar.
  4. **Caducidad:** el carrito no caduca. El precio y la disponibilidad se recalculan en cada lectura y no se congela el precio: la instantánea la toma orders (RN-04).
  5. **Invitado:** no hay carrito anónimo. Uno por cliente autenticado (RN-02, RF03.07).
  6. **Datos por artículo** (P-CART-6): los de la SPEC §7. Se ajustan con Figma (T-111).
  7. **Lectura de otros módulos** (P-CART-7): en SQL, con la excepción (6) de `docs/modules.md` §3, el mismo patrón que las excepciones (3)…(5); el precio sale de la vista de promotions, así que carrito y ficha no discrepan.
- **Alcance:** RF03.01…RF03.07. Puerto hacia orders: `PrepareCheckout` y `RemoveCheckedOutItems`.
- **Fuera de alcance:** carrito de invitado y su fusión al iniciar sesión, caducidad, guardar para más tarde (eso es wishlist, RF10), y reservar stock al añadir (la reserva la hace el pedido, D-017).
- **Limitaciones y riesgos:**
  - Sin reserva al añadir, dos clientes pueden tener la última unidad en el carrito; el pedido la decide (D-017).
  - Con bajo pedido y stock parcial, el carrito indica `ok` y orders trata la línea según su política.
  - El tope de 20 líneas por carrito es una hipótesis de la SPEC.
- **Requisitos afectados:** RF03, RF04.07, RN-02, RN-04, RN-05, RN-09, D-017, D-023, D-037.
- **Casos de uso:** UC-CART-01…07 de la SPEC.
- **Alternativas descartadas:** 1 por reloj o tope por producto; no admitir bajo pedido o en pedido aparte; quitar o excluir en silencio los agotados; caducidad a los 30 días; carrito de invitado; puertos por lotes nuevos en catalog, inventory y promotions.
- **Consecuencias:** excepción (6); migración 0008; T-056…T-060.
- **Reversión:** una decisión nueva que cambie el tope o la política. El modelo admite cambiar el tope sin migrar datos.

### D-039 — Lista de deseos y lectura compartida de productos (APROBADA)
- **Contexto:** SPEC de wishlist (T-065). El usuario respondió P-WISH-1…3 el 2026-11-26, en los tres casos con la opción recomendada. El Leader decidió P-WISH-4 y cómo se reutiliza la lectura de productos, siguiendo el criterio del usuario de reutilizar código en todo el proyecto.
- **Decisión:**
  1. **Mover al carrito:** lo hace la pantalla, que llama a cart y, si se quiere, retira el artículo de la lista. No hay ruta de servidor nueva.
  2. **Tope:** 50 artículos por cliente, tope blando. Se cuenta antes de insertar, sin bloqueo; en una carrera puede excederse en 1, y se acepta.
  3. **Despublicado:** sigue visible, marcado `unavailable`, solo con nombre y slug, igual que en D-038.3.
  4. **Sin duplicados:** UNIQUE por cliente y producto (RN-03). Agregar y retirar son idempotentes.
  5. **Reutilización:** la lectura por lotes de producto, disponibilidad, precio vigente y primera imagen, que hoy vive en `SqlCartCatalog`, se extrae a `backend/src/valmont/shared/product_snapshots.py`. La usan cart (sin cambiar su comportamiento) y wishlist, así que no se duplican la consulta ni la URL de imagen. Sustituye a la excepción (7) que pedía la SPEC.
- **Alcance:** RF10.01…RF10.04 y RN-03.
- **Fuera de alcance:** mover al carrito en el servidor, compartir la lista, avisos de bajada de precio y listas múltiples.
- **Limitaciones y riesgos:**
  - Con el tope blando, una carrera puede dejar 51 artículos.
  - La extracción a `shared/` toca cart, que ya está integrado. Lo cubren sus pruebas de regresión, y QA ejecuta la suite completa.
- **Requisitos afectados:** RF10, RN-03, D-038.
- **Casos de uso:** los UC de `docs/modules/wishlist/SPEC.md`.
- **Alternativas descartadas:** ruta atómica de mover; sin tope o con tope de 20; ocultar o borrar los despublicados; replicar la consulta de cart dentro de wishlist; puertos por lotes nuevos en catalog, inventory y promotions.
- **Consecuencias:** `shared/product_snapshots.py` (T-066); migración 0009; excepción (6) de `modules.md` §3 ampliada a la lectura compartida; T-066…T-069.
- **Reversión:** una decisión nueva sobre el tope. La lectura compartida no tiene vuelta atrás razonable: es la forma de no duplicar la consulta.

### D-040 — Reglas de negocio de pedidos y composición entre módulos (APROBADA)
- **Contexto:** SPEC de orders (T-070). El usuario respondió P-1, 2, 3 y 5 el 2026-11-26. El Leader adoptó las recomendaciones técnicas de la SPEC (E-1…E-3, P-4, 6, 7, 8, 9, 10 y 11).
- **Decisión:**
  1. **Entrega:** el cliente elige `shipping` (envío a domicilio) o `pickup` (recojo en tienda).
     - En el envío se piden nombre, teléfono, departamento, provincia, distrito, dirección y referencia opcional, sin DNI (Ley 29733: minimización).
     - En el recojo se piden nombre y teléfono de quien recoge.
     - Hay una sola boutique; sus datos van en configuración. Lo confirmó el usuario el 2026-11-26, junto con nombre y teléfono para el recojo y el estado `listo_para_recojo`.
  2. **Costo:** envío gratis a todo el Perú. `shipping_amount` queda modelado y vale 0.
  3. **Bajo pedido:** pago completo al crear el pedido, con las mismas reglas que el resto. Los artículos con y sin stock se entregan juntos.
  4. **Estados:**
     - Recojo: `pendiente_pago → pagado → en_preparacion → listo_para_recojo → entregado`.
     - Envío: `… → en_preparacion → enviado → entregado`.
     - Cancelación según D-016, antes de `enviado` o `listo_para_recojo`.
     - Si la reserva vence sin pago (D-017), el pedido se cancela.
  5. **Número visible:** secuencial `VAL-000123`.
  6. **Pedidos sin pagar:** como máximo 3 por cliente.
  7. **Reembolso simulado** (D-016): es un dato de orders (`refunded_amount`). Para que el stock vuelva, el administrador registra una `devolucion` en inventory.
  8. **Composición entre módulos** (excepción (7) de `modules.md` §3): cada módulo puede exponer `adapters/wiring.py` con proveedores de FastAPI de sus casos de uso, y otro router puede importarlos. La lógica sigue entrando solo por los puertos de `application`. Orders tiene FK a `app.profiles` y `app.products`.
- **Alcance:** RF04, RF11.01, RF12 y RF13.03. Payments (T-090+) marcará el pedido como pagado a través del puerto que define esta SPEC.
- **Fuera de alcance:** pagos reales, operador logístico, varias boutiques, cobro de envío, adelantos o pagos parciales, y facturación electrónica.
- **Limitaciones y riesgos:**
  - Hay carreras entre pago, cancelación y vencimiento. Se mitigan con un orden fijo de bloqueo: carrito → pedido → reservas → stock.
  - La dirección es un dato personal y falta definir la política de supresión.
  - La clave de idempotencia no guarda la huella del cuerpo.
- **Requisitos afectados:** RF04, RF05.05, RF11.01, RF12, RF13.03, RF14, D-015, D-016, D-017, D-022, D-023, D-037, D-038.
- **Casos de uso:** UC-ORDERS-01…10 de la SPEC.
- **Alternativas descartadas:** solo envío o solo recojo; tarifa fija o solo Lima; pedir el DNI; adelanto y saldo; separar en pedidos distintos lo que tiene stock y lo que va bajo pedido; puertos sin proveedores (orders no podría construir los casos de uso de cart e inventory).
- **Consecuencias:** excepción (7); migración 0010; T-071…T-084.
- **Reversión:** decisiones nuevas sobre la entrega o el costo. El modelo admite `shipping_amount > 0` y varias boutiques sin migrar los pedidos existentes.

### D-041 — Interfaz: preguntas P-1…P-9 del inventario de vistas (APROBADA, 2026-11-26)
- **Contexto:** `docs/design_ui/VIEWS.md` §10 (T-111) dejó nueve preguntas entre el diseño de Figma, el contrato y los requisitos. P-1 se decidió junto con D-012 y D-014.
- **Decisiones del usuario:**
  1. **P-1 (navegación):** la cabecera añade carrito, cuenta, lista de deseos y búsqueda con los iconos del brief, y enlaces fijos (Relojes, Nosotros, Contacto).
  2. **P-2 (filtros y etiquetas sin contrato):** solo funcionan los filtros que ofrece catalog (movimiento, material, precio, categoría, disponibilidad). El resto del diseño (filtro "Complicación", badges, "destacado") se maqueta **estático y no interactivo** (sin aparentar que filtra: `aria-disabled` o fuera del formulario), listo para cuando catalog lo amplíe con `api-contract-review`.
  3. **P-3 (precio):** el frontend formatea con `Intl.NumberFormat('es-PE')`: `S/ 84,500` si el importe es entero y con 2 decimales si no. Los importes siguen en céntimos enteros calculados por el servidor (D-015, RN-09). **Se mantiene D-037:** todo importe derivado con fracción de céntimo se redondea al céntimo más cercano, con la mitad hacia arriba, en aritmética entera (el usuario lo confirmó frente a redondear siempre hacia arriba).
  4. **P-4 (pago simulado):** formulario de tarjeta como en el diseño, pero el número y el CVV **nunca salen del navegador** ni se guardan o registran; el servidor solo simula el resultado (aprobado o rechazado). payments (T-090+) se diseña con un puerto de pasarela y un adaptador simulado, para sustituirlo por un proveedor real con tokenización o campos alojados (PCI DSS) sin cambiar orders ni la interfaz.
  5. **P-5 (sesión en SSR):** cookie `httpOnly` emitida tras Supabase Auth y reenviada como Bearer al backend (confirma D-025).
  6. **P-6 (estados de pedido):** la agrupación de etiquetas es **solo de presentación** (un mapa en el frontend); la BD y la API siguen con los ocho estados como única fuente, sin estados agrupados guardados. El filtro `status` de `GET /api/v1/orders` acepta **varios valores** (parámetro repetido), cambio compatible (T-075).
  7. **P-7 (miniaturas en pedidos):** la imagen de cada línea se lee al consultar con el lector compartido `valmont.shared.product_snapshots` (imagen vigente del producto, no parte de la instantánea del pedido); `OrderLineOut.image` es `null` si el producto ya no está publicado o no tiene imagen (T-074, T-075).
  8. **P-8 (mayoría de edad):** el perfil guarda la **fecha de nacimiento** y el backend exige 18 años cumplidos (fecha de Lima) para comprar (capacidad de contratar, Código Civil art. 42). Es un dato personal (Ley 29733 y su reglamento; buenas prácticas ISO/IEC 27001 y 27701): finalidad declarada (verificar la edad), consentimiento en el registro, solo la ven su dueño y el administrador, no aparece en logs, listados ni auditoría, y entra en la política de supresión pendiente (orders R-5). Nuevo RF01.07; tarea T-113.
  9. **P-9 (contenido de "Nosotros"):** no se usa el texto de Figma tal cual: se redacta un contenido coherente con la marca, ficticio y señalado como de demostración, y **se retira o sustituye antes de producción** (lista de lanzamiento).
- **Alternativas descartadas:** ampliar catalog en el MVP (P-2); 2 decimales siempre y redondeo siempre hacia arriba (P-3); botón "Simular pago" sin formulario (P-4); token en el navegador (P-5); una etiqueta por estado (P-6); imagen guardada en el pedido (P-7); sin fecha de nacimiento (P-8); contenido de Figma tal cual (P-9).
- **Consecuencias:** ajustes en los paquetes T-074 y T-075 de orders; RF01.07 y T-113 (identity); notas para payments (T-090) y para las pantallas de VIEWS §11.

### D-042 — Pista de frontend: dependencias, fuentes y callback de Auth (APROBADA, 2026-11-26)
- **Contexto:** el plan de frontend-lead (`docs/modules/ui/STATUS.md`, T-116…T-131) necesitaba dependencias nuevas, que exigen aprobación (AGENTS.md), y un cambio en `supabase/config.toml` (puerta D-011). Estrategia de dos pistas en paralelo: el frontend solo consume endpoints ya integrados en `main`.
- **Decisiones del usuario:**
  1. **Pruebas del frontend (solo desarrollo, T-130):** `vitest`, `happy-dom`, `@playwright/test` (descarga Chromium fuera del repo) y `@axe-core/playwright`. No entran en la imagen de producción (`npm ci --omit=dev`).
  2. **Sesión SSR (producción, T-126):** `@supabase/ssr` y `@supabase/supabase-js`, el par oficial para la cookie `httpOnly` de D-025 y P-5.
  3. **Fuentes:** API de fuentes de Astro con proveedor Google. Se descargan al compilar y se sirven desde el propio sitio; el navegador no contacta a Google. Sin dependencia nueva.
  4. **Callback de Auth:** se autoriza añadir `http://localhost:4321/auth/callback` a `additional_redirect_urls` en `supabase/config.toml` y reiniciar el Supabase local conservando los datos cuando llegue T-126 o T-127, con su ficha de auditoría.
- **Alternativas descartadas:** solo Vitest y happy-dom (sin E2E ni a11y automática hasta T-126); aplazar la sesión (sin ingreso, carrito ni cuenta); fuentes `woff2` versionadas; preguntar de nuevo antes del callback.
- **Consecuencias:** T-130 y T-116 READY; T-126 desbloqueada en cuanto a dependencias. Preact sigue sujeto al criterio de D-014 (T-060).

### D-043 — Pagos simulados (APROBADA, 2026-11-27)
- **Contexto:** SPEC de payments (T-090) con un puerto de pasarela y un adaptador simulado (D-041 P-4). Faltaban las preguntas de negocio P-1…P-6 de su §12.
- **Decisiones del usuario:**
  1. **P-1, simulación:** regla determinista sobre los **4 últimos dígitos** de la tarjeta, como las tarjetas de prueba (0002 rechazada, 9995 sin fondos, 0069 vencida, 0119 pasarela caída; el resto se aprueba). **Matiza D-041 P-4:** el número completo y el CVV siguen sin salir del navegador; solo viajan los 4 últimos dígitos, un dato truncado que PCI DSS permite guardar.
  2. **P-2, reintentos:** hasta **5 rechazos** por pedido. A partir del quinto, el pedido no admite más intentos (dentro de su ventana de 30 minutos).
  3. **P-3, mensaje:** detallado por motivo en el simulador. Con un proveedor real se pasa a uno genérico.
  4. **P-4, `card_last4`:** se guarda en cada intento para mostrar "terminada en …" y para la trazabilidad. No aparece en logs ni en la auditoría.
  5. **P-5, flujo:** una sola pantalla con entrega y tarjeta. Al confirmar se crea el pedido y se paga, en dos llamadas. El detalle de un pedido pendiente ofrece "Pagar" para retomarlo antes de que venza.
  6. **P-6, administración:** sin vista de intentos en el MVP. El detalle del pedido ya muestra el pago, el reembolso y el historial.
- **Alternativas descartadas:** escenario elegido en desarrollo y resultado al azar (P-1); sin tope o un solo reintento (P-2); siempre genérico (P-3); no guardar `card_last4` (P-4); dos pasos (P-5); `GET` de administración (P-6).
- **Consecuencias:** SPEC de payments aprobada; RF05.01…RF05.04 aprobados; T-091 y T-092 READY; E-P2 registrada en `modules.md` §3; la pantalla T-082b de ui es T-098 de payments.

### D-044 — Revisión visual del hito "tienda navegable" (APROBADA, 2026-11-27)
- **Contexto:** revisión visual en lote (RT-10) de frontend-lead frente a Figma: `docs/design_ui/REVIEW-2026-11-27.md`. Las capturas quedaron fuera del repo.
- **Decisiones del usuario:**
  1. **Foto del hero:** se **sustituye ya**. La de Figma muestra la marca CITIZEN y un botón impreso en la imagen que no funciona. Hasta tener una foto propia sin marcas ajenas va un bloque de la marca (color, damero y símbolo).
  2. **Jaro solo en el wordmark:** el logotipo VALMONT conserva Jaro. Botones, contacto y textos que usaban Jaro pasan a otra familia del brief (Phudu para títulos y llamadas, Geist para UI), porque Jaro dibuja la V como U ("UER").
  3. **Símbolo:** el de la guía de marca (`125:13047`), el mismo en todas partes.
  4. **Wordmark de cabecera:** más grande, hasta donde lo permitan los accesos de D-041 P-1 (búsqueda, carrito, cuenta, lista de deseos), sin desbordar en móvil.
- **Sin pregunta, porque siguen el diseño:** damero de dos filas en la cabecera y el pie (D-01); barra de filtros alineada y plegable en móvil (D-05, D-11); pie de tarjeta homogéneo (D-10); ajustes menores D-03, D-06…D-09 y D-12…D-14.
- **Consecuencias:** tareas de corrección T-133…T-137 en `docs/modules/ui/STATUS.md`.

### D-045 — Fecha de nacimiento y mayoría de edad (APROBADA, 2026-11-27)
- **Contexto:** ampliación de la SPEC de identity (T-113, §13) para RF01.07 y D-041 P-8.
- **Decisiones del usuario:**
  1. **P-IDENTITY-4:** los clientes existentes sin fecha la completan **antes de su primera compra**; mientras tanto navegan y usan su cuenta con normalidad.
  2. **P-IDENTITY-5:** la fecha se fija **una sola vez**; una corrección la hace soporte o un administrador (R-IDENT-4).
  3. **P-IDENTITY-6:** la fecha es **obligatoria en el registro**. Viaja en `user_metadata`, se guarda en el perfil al confirmar el correo (`/auth/callback`) y se borra de los metadatos de Auth.
  4. **P-IDENTITY-7:** un **menor de 18 años no se registra**: el formulario lo impide y no se guarda su fecha.
- **Decisión del Leader (P-IDENTITY-8):** la mayoría de edad se comprueba **solo al crear el pedido**, antes de preparar el carrito y reservar stock. Como la fecha no se puede cambiar libremente, comprobarla también al pagar no aporta nada. Orders recibe el puerto `EnsureAdult` y devuelve 409 `birth_date_required` o `underage`.
- **Consecuencias:** SPEC de identity §13 aprobada; T-138 (backend de identity) READY; T-139 (orders exige la edad) tras T-138; T-131 (registro) se amplía a `/auth/callback`, a Mi cuenta (cliente sin fecha) y al checkout (los dos 409).

### D-046 — Diseño del backoffice en Figma (APROBADA, 2026-11-27)
- **Contexto:** el frame de administración del archivo de Figma (`189:309`) se descartó en T-111 por tener otro diseño y una estructura pobre; las pantallas de administración (p. ej. T-084) quedaban en BACKLOG "sin diseño".
- **Decisión del usuario:** opción 1. frontend-lead diseña **en el archivo de Figma** (`xRC4mg5JmdqlZ6mbv97kGO`, MCP) los frames base del backoffice a partir de BRIEF §1 y §7 (contexto backoffice: verde dominante, amarillo como señal, sidebar fijo de 260 px, Geist, densidad alta, KPI, tablas, alertas, elevación por color, tablero 07 `125:14038`). El usuario los aprueba o corrige en Figma; después se extraen a `VIEWS.md` y se implementan como la tienda (D-031).
- **Alternativas descartadas:** especificar solo por escrito en `VIEWS.md` (no se ve hasta construirlo); que el usuario diseñe en Figma.
- **Consecuencias:** tarea T-140 (diseño del backoffice en Figma, frontend-lead); las pantallas de administración (T-084 y las de catálogo, inventario, promociones y reportes) pasan a depender de T-140 aprobada.

### D-047 — Endurecimiento T-018: decisiones D-H1…D-H4 (APROBADA, 2026-11-27)
- **Contexto:** plan de endurecimiento de backend-lead en `docs/modules/hardening/STATUS.md` (T-018a…h).
- **Decisiones del usuario:**
  1. **D-H1:** `Idempotency-Key` de pedidos y pagos **solo en formato UUID** (422 en otro caso). Cambio de contrato sin consumidor desplegado; checkout (T-082) y pago (T-098) generan la clave con `crypto.randomUUID()`. Habilita T-018c.
  2. **D-H2:** filtro común en `shared/` contra controles bidireccionales y caracteres invisibles, **usado por todos los módulos** (identity, orders, catalog, inventory, promotions). Habilita T-018d.
  3. **D-H3:** límite del cuerpo JSON de **256 KiB** (multipart, 6 MiB). **Además**, las imágenes de producto subidas se **convierten a WebP optimizado** (formato ligero recomendado para la web); requiere una tarea nueva (T-018i) y una librería de imágenes, pendiente de aprobación como dependencia.
  4. **D-H4:** limpieza de imágenes huérfanas **también automática ya**: script manual (`--apply`) y temporizador en `deploy/`. El temporizador toca `deploy/` y exige la ficha de auditoría y la confirmación del usuario antes de aplicarse (D-011).
- **Consecuencias:** T-018c y T-018d pasan a READY; T-018i (WebP) nueva; el temporizador de T-018f se separa y queda a la espera de la ficha (D-011).

### D-048 — Pillow para optimizar imágenes de producto (APROBADA, 2026-11-27)
- **Contexto:** D-047 (D-H3) pide convertir las imágenes de producto a WebP optimizado; el backend no tenía librería de imágenes.
- **Decisión del usuario:** se aprueba **Pillow** como dependencia del backend. El proceso, además de convertir a WebP, **elimina todos los metadatos** de la imagen (EXIF, GPS, XMP, IPTC, perfiles y comentarios) antes de guardarla en Storage.
- **Alternativa descartada:** convertir en el navegador del administrador (el servidor no garantizaría formato ni limpieza).
- **Consecuencias:** T-018i pasa a planificarse (paquete de backend-lead) y después a READY.

### D-049 — Decisiones de diseño del backoffice D-B1…D-B7 (APROBADA, 2026-11-27)
- **Contexto:** frames del backoffice en Figma (T-140, D-046; `docs/design_ui/VIEWS.md` §12).
- **Decisiones del usuario:**
  1. **D-B1 = A:** los módulos sin contrato (Reportes, Clientes, Auditoría) aparecen en el menú deshabilitados, con la etiqueta «Pronto».
  2. **D-B2 = A:** el tema oscuro se implementa con un contexto `[data-context="backoffice"]` que reasigna los roles semánticos de los tokens existentes; un único sistema de tokens.
  3. **D-B3 = A y después B:** en el MVP, los KPI y las alertas del panel se derivan de los listados existentes; **después** se crea un endpoint de resumen propio (tarea T-141, BACKLOG).
  4. **D-B4 = A:** en el detalle del pedido solo se pintan las transiciones válidas (`can_transition_to`).
  5. **D-B5 = A:** fechas absolutas `dd/mm/aaaa hh:mm` (24 h) en `America/Lima`.
  6. **D-B6 = B:** los importes del backoffice se muestran **igual que en la tienda** (P-3), para que el administrador vea exactamente lo que ve el cliente. Los frames con 2 decimales fijos se ajustan al implementar.
  0. **Dirección visual de los frames de T-140: aprobada por el usuario.**
  7. **D-B7 = A:** reordenar imágenes con arrastrar y soltar más botones «Subir/Bajar» para teclado (WCAG 2.5.7).

### D-050 — Implementación del backoffice: D-AB1…D-AB5 (APROBADA, 2026-11-27)
- **Contexto:** plan de implementación del backoffice (T-142, `docs/modules/ui/STATUS.md` §10).
- **Decisiones del usuario:**
  1. **D-AB1 = A:** el backoffice llama a las rutas de administración por SSR (`serverTransport`) y sus acciones son formularios POST de la propia página (PRG). No hay proxy de administración; `/bff` sigue devolviendo 404 en `orders/admin`.
  2. **D-AB2 = A:** el listado de productos (T-149) se hace ya, con el patrón visual del listado de pedidos aprobado, y se revisa visualmente al terminar.
  3. **D-AB3 = A (ficha de auditoría aceptada):** qa-reviewer marca `role='admin'` en `app.profiles` de la BD local, con `docker exec` + `psql`, **solo** para usuarios `qa-*` que crea y borra su propia suite; `scripts/review-up.sh` crea un administrador de revisión `admin.demo@example.com`. Solo en local, nunca en producción. Se revierte con `role='customer'` o borrando el usuario.
  4. **D-AB4 = A:** en el MVP, el detalle del pedido muestra el identificador abreviado del cliente y los datos de entrega; el nombre y el correo llegarán con el módulo Clientes (tarea de backend posterior).
- **Decisión del Leader (D-AB5):** se confirma el rango T-142…T-149, y T-084 se reutiliza para el listado de pedidos.
- **Consecuencias:** T-142, T-143 y T-144 (ola 1) READY; T-149 pasa de BLOCKED a READY tras T-084.

### D-051 — Compra del cliente: D-CP1…D-CP5 (APROBADA, 2026-11-28)
- **Contexto:** plan de la compra del cliente de punta a punta (`docs/modules/ui/STATUS.md` §11, frontend-lead).
- **Decisiones del usuario:**
  1. **D-CP1 = A:** carrito, deseos, checkout, pago y pedidos por SSR con formularios POST y PRG, sin Preact ni ampliar `/bff`. El pago va por SSR: los campos de tarjeta no tienen `name` y un script mínimo envía solo `card_last4`; el número completo y el CVV nunca llegan al servidor de Astro (D-043 P-1).
  2. **D-CP2 = A:** «Mover al carrito» desde la lista de deseos añade al carrito y quita de la lista.
  3. **D-CP3 = B:** se hacen ya los contadores de carrito y deseos en la cabecera (T-154) y el corazón de deseos en las tarjetas del catálogo (T-155), aunque el diseño no los dibuja. Coste aceptado: 1–2 llamadas más por página con sesión y menos caché en el catálogo. Van después del flujo principal.
  4. **D-CP4 = A:** el listado de «Mis pedidos» no lleva miniaturas; las imágenes se ven en el detalle.
- **Decisión del Leader (D-CP5):** se reservan T-151…T-155; T-061, T-062, T-086 y T-087 salen de los rangos libres de cart y orders.
- **Consecuencias:** ola 1 READY (T-151, T-152, T-061, T-081, T-097); T-154 y T-155 pasan de opcionales a planificados (sus paquetes se completan antes de lanzarlos).

### D-052 — Perfiles sin FK, siguiente pista y extras de la compra (APROBADA, 2026-11-28)
- **Contexto:** cierre de la compra del cliente (T-153, T-157). QA encontró que `app.profiles` no tiene FK hacia `auth.users` (N-19 del STATUS de ui): borrar un usuario de Auth deja su perfil huérfano; hay 757 en la BD local, restos de las suites.
- **Decisiones del usuario (todas las recomendadas):**
  1. **N-19 = A:** una migración revisada con `database-migration-review` borra los perfiles sin usuario en Auth y añade la FK `app.profiles.user_id → auth.users(id) ON DELETE CASCADE`. Los pedidos mantienen su `RESTRICT`: no se puede borrar de Auth a un cliente con pedidos. Tarea **T-158** (identity, backend). La limpieza es destructiva y queda aprobada para estos huérfanos.
  2. **Siguiente pista = reportes** (RF07, módulo `reports`): SPEC y contrato primero (cierra H-B1 del backoffice); IDs **T-160…T-169**.
  3. **D-W1 = A:** el corazón de deseos no se añade a «relacionados» de la ficha (T-156 queda sin reservar). **D-W2 = A:** `/nosotros`, `/privacidad` y `/terminos` siguen prerenderizadas, sin contadores.
- **Consecuencias:** T-158 READY cuando backend-lead apruebe su paquete; reports pasa de BACKLOG a SPECIFICATION.

### D-053 — Reportes: respuestas D-R1…D-R8 y decisiones del Leader (APROBADA, 2026-11-28)
- **Contexto:** SPEC de reports (T-160, `docs/modules/reports/SPEC.md` y §Decisiones de su STATUS).
- **Decisiones del usuario:**
  1. **D-R1 = A:** el reembolso se imputa al período en que se pagó el pedido (`neto = bruto − reembolsado` por pedido, nunca negativo).
  2. **D-R2 = A:** el top se ordena por unidades por defecto, con `sort=revenue` a elección.
  3. **D-R3 = A:** rango máximo de 366 días; por defecto los últimos 30 incluido hoy.
  4. **D-R4 = C, «bien elaborada»:** gráfico con una **librería de gráficos** (dependencia nueva aprobada por el usuario). frontend-lead la elige y la justifica en T-165: accesible (tabla equivalente visible y `aria`), versión fijada, empaquetada con el build (sin CDN), cargada solo en `/admin/reportes`, sin datos fuera de lo que da el backend.
  5. **D-R5 = A:** el KPI «Ventas del período» del panel muestra `totals.net` de `GET /reports/sales` (últimos 30 días).
  6. **D-R6 = A:** sin exportación en el MVP.
  7. **D-R7 = A, con la etiqueta «No disponible»:** un reloj despublicado sigue en el top con esa etiqueta; uno **borrado definitivamente** desaparece. Hoy no existe el borrado definitivo de un producto y la FK `RESTRICT` de `order_lines.product_id` impide borrar un reloj vendido; la regla queda escrita para cuando exista.
  8. **D-R8 = A:** frontend-lead diseña `/admin/reportes` y el KPI en Figma y el usuario los aprueba antes de implementar.
- **Decisiones del Leader:** **E-1** (reports lee en SQL solo las columnas fijadas de `orders`, `order_lines` y `products`: excepción (8) de `modules.md` §3); **E-2** (índices `ix_orders_paid_at` parcial e `ix_orders_created_at` en una migración propia de T-162, la **0014**, después de la 0013 de T-158); **H-3** (un `pendiente_pago` vencido cuenta como `expirado` sin escribir, D-017).
- **Consecuencias:** T-161, T-165 y T-166 pasan a READY; T-167 depende de la librería elegida en T-165.
- **Aprobación del diseño (2026-11-28):** el usuario aprueba los frames de T-165 (`bo/06…`, `bo/02b-panel-ventas`) y la dependencia **`chart.js@4.6.1`** (exacta, MIT; solo en `/admin/reportes`).

### D-054 — Credenciales locales de revisión (APROBADA, 2026-11-28)
- **Decisión del usuario:** `backend/.env` (no versionado) guarda las contraseñas de `admin.demo@example.com` (`REVIEW_ADMIN_PASSWORD`) y `comprador.demo@example.com` (`REVIEW_CUSTOMER_PASSWORD`, cliente adulto); `scripts/review-up.sh` las muestra en una tabla al final de cada arranque para las pruebas manuales. Sustituye la regla de T-150 de no imprimir la contraseña. Siguen sin ir a `docs/`, commits ni logs, y la `service_role` nunca se imprime. Tarea **T-159**.

### D-055 — Asistente de IA: respuestas a D-AS1…D-AS11 y replanteo (APROBADA con plan v2 pendiente, 2026-11-28)
- **Contexto:** SPEC v1 del asistente (T-180, `docs/modules/assistant/SPEC.md` y su STATUS).
- **Decisiones del usuario:**
  1. **D-AS1 (replanteo):** en lugar de un modelo sin estado, un **agente interno pequeño y específico** (inspirado en sistemas tipo «Hermes») que vive dentro del sistema: **OpenRouter** como pasarela para gestionar varios modelos (incluidos los de Anthropic), **memoria e información relevante del cliente almacenadas en el sistema** y **datos vectoriales en la BD** para las recomendaciones. Se pide un **plan v2** que cubra todos los requisitos con esta propuesta, para replantearlo después con el equipo.
  2. **D-AS2:** `httpx` (ya en el proyecto), **sin dependencias nuevas** (el usuario escribió «A», pero eligió explícitamente `httpx`, que era la opción B; con OpenRouter, API REST, es lo natural).
  3. **D-AS3 (variante de B):** todo el historial en el navegador; en el servidor, el **modelo de perfil del cliente y sus gustos** y el **último chat durante 24 h** (para retomarlo desde otro dispositivo). El modelado contempla el **perfil del cliente** y el **perfil del producto**.
  4. **D-AS4 = A:** respuesta completa, para verificar la información antes de mostrarla.
  5. **D-AS5:** **todo el asistente con sesión** (recomendaciones personalizadas, asesoría y asistencia técnica), por la filosofía de exclusividad; el catálogo y las recomendaciones generales ya son públicos en la web.
  6. **D-AS6 = A** (visitante no aplica por D-AS5; cliente 10/min y 100/día, global 60/min, presupuesto diario), **con el control de costes de OpenRouter** para mantener coste y calidad acotados.
  7. **D-AS7 = C, con matiz:** el widget en casi todas las páginas, **incluido el checkout**; **no** en ingreso ni registro (y, por coherencia, no en `/admin`, que es otro contexto).
  8. **D-AS8 = A:** diseño en Figma antes de implementar.
  9. **D-AS9 = B:** isla en TypeScript sin framework (D-014 sigue sin framework).
  10. **D-AS10:** aviso con «Entendido» antes del primer mensaje, y en el primer mensaje **botones de inicio rápido**: «Catálogo», «Mis pedidos», «Mis gustos», «Temporadas», «Cuidado de mi reloj», «Información de [producto en pantalla]», etc., con una UI/UX pulida.
  11. **D-AS11 = A:** evaluación con el modelo real opt-in, para verificar que funciona.
- **Riesgos (indicaciones del usuario):** documentar las implicancias con la configuración completa de OpenRouter; cumplimiento **mínimo el de Perú** (Ley 29733 y su reglamento) y después **EE. UU.** y la normativa internacional (**ISO** principalmente); la revisión de varios procesos (límites en memoria) se acepta; OpenRouter no impide usar modelos de Anthropic.
- **Decisiones del Leader (sobre la SPEC v1, siguen vigentes si el plan v2 las mantiene):** E-A1 (fábricas `build_*` de catalog, orders e identity, excepción (9) de `modules.md` §3), E-A2 (`optional_user`, que con D-AS5 puede no hacer falta), E-A3 (pedido por número entre los 50 más recientes), E-A4 (configuración en `shared/config.py`), E-A5 (ruta SSR propia `bff/assistant/messages`).
- **Consecuencias:** T-180 vuelve a IN_PROGRESS para el plan v2; ningún paquete de implementación arranca hasta que el usuario apruebe el plan v2.

### D-056 — Asistente: decisiones del plan v2 (APROBADA, 2026-11-28)
- **Contexto:** `docs/modules/assistant/PLAN-v2.md` §11 y `CUMPLIMIENTO.md` (T-180).
- **Decisiones del usuario:**
  1. **D-V1 = A («integrando Hermes»):** se toman las ideas de Hermes Agent (memoria persistente, perfil del cliente, habilidades) **sin instalar su framework** (D-055.2: `httpx`, sin dependencias nuevas). Si el usuario quisiera instalar Hermes Agent, se reabre D-AS2.
  2. **D-V2 = A:** **ZDR estricto** con cualquier proveedor de OpenRouter, más un **rol estricto del asistente**: solo temas del rubro (relojería Valmont), del contexto de compra y de la cuenta del cliente; rechaza con cortesía lo ajeno y no sale de su rol.
  3. **D-V3 = D:** **sin embeddings en el MVP**; sin `pgvector`. Las recomendaciones usan filtros en SQL y la búsqueda de texto de catalog; el perfil de producto es estructurado. (H-V3 comprobado: la imagen local trae `vector` 0.8.2 por si se añade después.)
  4. **D-V4 = A:** último chat 24 h desde el último mensaje y fuera de los respaldos.
  5. **D-V5 = C:** «Temporadas» fuera del MVP.
  6. **D-V6 = A:** «Cuidado de mi reloj» responde **solo con documentación oficial** curada y aportada por el negocio; el asistente no usa su conocimiento general en ese tema y, si no está documentado, lo dice.
  7. **D-V7 = A:** sin sesión, el widget muestra «Ingresa para usar el asistente» sin llamar al backend.
  8. **D-V9 = A:** los gustos inferidos caducan a los 180 días; confirmados y rechazados se conservan hasta que el cliente los borre.
  9. **D-V10 = A:** aviso «Entendido» una vez por cuenta y versión del texto, guardado como evidencia.
  10. **D-V11:** cualquier modelo disponible en OpenRouter, **por configuración**; arranque con Haiku 5.5 y respaldo Sonnet 5.5 si cumplen ZDR; el definitivo lo decide la evaluación real (T-192).
- **Decisiones del Leader:** D-V8 = A (no se guarda vector del cliente; sin embeddings ya no aplica), D-V12 = A (nuevos RF08 en `requirements.md`), D-V13 (mantener E-A1, E-A3, E-A4, E-A5; E-A2 desaparece), D-V14 (sin `pgvector` ya no hay migración de extensión).
- **Acciones del usuario fuera del código:** cuenta de OpenRouter con crédito y tope de gasto por clave; texto oficial de la guía de cuidado; revisión legal del flujo transfronterizo y del banco de datos ante la ANPD (CUMPLIMIENTO.md).
- **Estado de las acciones del usuario (2026-11-28):** el usuario **tiene cuenta de OpenRouter** y su **asesor legal dio el visto bueno**. Pendiente: añadir él mismo `OPENROUTER_API_KEY` en `backend/.env` (nunca en el chat, `docs/` ni commits) con tope de gasto por clave antes de T-183/T-192, y aportar el texto oficial de la guía de cuidado.
- **Consecuencias:** SPEC v2 y paquetes definitivos en T-180; luego la ola 1.

### D-057 — Asistente: D-N1…D-N4, comparar y borradores (APROBADA, 2026-11-28)
- **Contexto:** SPEC del asistente §14.1 (T-180) y STATUS.
- **Decisiones del usuario:**
  1. **D-N1 = A:** la guía oficial de cuidado vive en `content/care_guide.es.json`, versionada y cargada con un commit que el usuario revisa.
  2. **D-N2 = A:** la evidencia del aviso se borra con la cuenta (`ON DELETE CASCADE` a `app.profiles`).
  3. **D-N3 = A:** el rol estricto admite explicar en breve términos generales de relojería, sin afirmar nada de un producto Valmont que no venga de una herramienta (R16 ya lo recoge).
  4. **D-N4 = A, ampliada:** «Ayúdame a elegir» sirve para **recomendar** y para **comparar**: 1 a 1, entre varios relojes o entre los de la lista de deseos.
  5. **Aviso de privacidad (T-194):** el Leader prepara un borrador apoyado en fuentes oficiales (Ley 29733 y su reglamento, documentación de OpenRouter) y el usuario lo aprueba.
  6. **Guía de cuidado (T-199):** el Leader prepara un borrador con las recomendaciones estándar de fuentes expertas verificables (normas ISO y manuales de fabricantes); el usuario lo aprueba y firma (`reviewed_by`). Sigue valiendo R17: el asistente solo responde con el texto aprobado.
  7. **Configuración:** el Leader escribe las claves `ASSISTANT_*` y `OPENROUTER_API_KEY` en `backend/.env` (clave vacía, proveedor `off`); el usuario escribe los valores. Se documenta en `docs/setup.md`.
- **Decisiones del Leader (para D-N4):**
  - **E-A6:** herramienta nueva de solo lectura `list_my_wishlist` (modos product y recommendations), con `wishlist.GetWishlist(ctx.user_id)` por la fábrica `wishlist.adapters.wiring.build_get_wishlist`; la excepción (9) de `modules.md` se amplía a wishlist.
  - **E-A7:** se comparan **como máximo 3 relojes** por turno (igual que `MAX_CARDS`), con datos de `get_product_details`; no hay herramienta de comparación aparte. Si se piden más, el asistente pide elegir 3.
  - **E-A8:** «Ayúdame a elegir» abre tres opciones sin modelo («Recomiéndame un reloj», «Comparar relojes», «Comparar mis deseados»), y cada una envía un mensaje fijo en el modo `recommendations`.
- **Consecuencias:** SPEC v2.1 (R20, la herramienta `list_my_wishlist`, §11.3, CA-ASSISTANT-48 y 49); T-182 amplía su alcance (también `domain.py`: `TOOLS` y prompt); T-187 añade las tres opciones; T-200 agrupa los pendientes técnicos (lectura única del carrito en el checkout y borrado del historial local al cerrar sesión).

### D-058 — Asistente: D-B1…D-B6 (APROBADA, 2026-11-28)
- **Contexto:** borradores de T-194 y T-199 (`docs/modules/assistant/borradores/`), frames de T-187 y QA de T-200.
- **Decisiones del usuario:**
  1. **D-B5 = A:** el usuario **aprueba por escrito los frames de T-187** (página `assistant` `221:13`), con los frames 12 (deseado «No disponible») y 17 (degradado de pedidos) como texto de `message`. T-189 pasa a READY.
  2. **D-B1 = A:** la guía de cuidado tutea, como el resto del sitio.
  3. **D-B2 = A:** el aviso del widget (versión 1) y la sección «Asistente de IA» de `/privacidad` se cargan ya, **pendientes de la confirmación del asesor legal** (comunicación del flujo transfronterizo a la ANPD, art. 21.2 del reglamento; si «Entendido» basta como consentimiento). Si el asesor pide cambios, se sube la versión y se vuelve a pedir el aviso (R10).
  4. **D-B3:** el Leader redacta también los cuatro datos del negocio de la guía (plazo de servicio, prueba de hermeticidad, canal de servicio y garantía), con redacción prudente que no promete políticas que no existen.
  5. **D-B4:** la guía la aprueba y firma **Victor Valmont, Gerente** (`reviewed_by`). Además, **la guía vigente y sus datos de aprobación deben verse en el backoffice**.
  6. **D-B6 = A:** se repone el stock de demostración con ajustes auditados de inventory (DEMO-007 de 4 a 8; el resto ya estaba en su nivel; DEMO-005 y DEMO-012 están agotados por diseño de la semilla).
- **Decisiones del Leader:**
  - **E-A9 (corregida en T-186):** `MAX_BUDGET_CENTS = 2_147_483_647` (unos S/ 21,4 millones, el máximo de `products.price_cents`, `integer`) para `budget_min` y `budget_max`; fuera de rango → `InvalidTaste` (422). Las herramientas y el degradado acotan además los precios en céntimos a ese máximo. Hallazgo 4 de T-186.
  - **E-A10:** la vista del backoffice es **de solo lectura** (D-N1 = A sigue: la guía se cambia con un commit revisado). Muestra el estado (vigente o pendiente), la versión, quién aprobó, la fecha y las secciones. Endpoint `GET /api/v1/admin/assistant/care-guide` (solo administrador, T-201) y página `/admin/asistente` (T-202). Reutiliza los componentes del backoffice sin un frame nuevo; frontend-lead la revisa.
  - **E-A11:** el texto del aviso vive en `frontend/src/lib/assistant/notice.ts` (lo crea el Leader); T-194 queda en la sección de `/privacidad`, adaptada al estilo de `legal.ts` (sin marcadores de razón social: remite, como el resto de la política, al responsable y al correo de contacto ya publicados).

### D-059 — Asistente: T-196 y T-192 autorizadas (APROBADA, 2026-11-29)
- **Contexto:** ficha de auditoría D-011 de T-196 presentada por el Leader; la clave de OpenRouter ya está en `backend/.env` (puesta por el usuario, con `ASSISTANT_PROVIDER=openrouter`).
- **Decisiones del usuario:**
  1. **«Confirmo T-196»:** se abre la puerta D-011 para crear `deploy/systemd/valmont-assistant-purge.{service,timer}`, añadir `--exclude-table-data=app.assistant_conversations` en `deploy/scripts/backup.sh` y documentarlo en `docs/setup.md`. No se toca el stack local, `restore.sh` ni producción; la prueba de copia y restauración se hace en una base temporal, nunca en la de desarrollo. El usuario instala el temporizador en el servidor al desplegar.
  2. **«Autorizo T-192 hasta US$ 5»:** una corrida de la evaluación con el modelo real (`-m llm_eval`) con un tope de gasto de US$ 5 medido con `usage`; QA corta si se acerca al tope. La clave nunca se imprime ni se registra.

### D-060 — Versión de la política de privacidad (APROBADA, 2026-11-29)
- **Contexto:** T-194 añadió la sección «Asistente de IA» a `/privacidad`, pero la cabecera seguía en «Versión 2026-10, 1 de octubre» (hallazgo de QA).
- **Decisión del usuario (D-B7 = A):** `PRIVACY_VERSION = '2026-11'` y `updated = 2026-11-28` en la política (los términos no cambian). Los registros nuevos aceptan la 2026-11; los clientes existentes conservan la versión que aceptaron, y antes de usar el asistente aceptan además su aviso propio (R10). Implementado en T-203 (7b5ff31).

### D-061 — Corrida de confirmación de T-192 (APROBADA, 2026-11-29)
- **Decisión del usuario:** «Autorizo la corrida de confirmación de T-192», dentro del tope de US$ 5 de D-059.
- **Resultado:** aprobada (ver la nota «T-192 — corrida 2» en el STATUS del asistente); gasto acumulado ≈ US$ 0,20. **Modelo definitivo (D-056.10):** `anthropic/claude-haiku-5.5` con respaldo `anthropic/claude-sonnet-5.5`, ambos por endpoints ZDR (Vertex y Bedrock); sin H-R2.

### D-062 — Historial local del chat y aviso versión 2 (APROBADA, 2026-11-29)
- **Contexto:** hallazgo B5 de la auditoría T-193: el navegador guarda hasta 200 mensajes sin la caducidad de 24 h del servidor y el aviso corto no lo decía (la política de `/privacidad` sí).
- **Decisión del usuario (D-B8 = B):** se mantiene el historial local y se informa. El aviso del widget pasa a la **versión 2** (593 caracteres, añade «este navegador guarda tu historial hasta que cierres sesión»); frontend y backend suben `NOTICE_VERSION` a «2», y cada cliente lo acepta de nuevo (R10). Para caber en 600 caracteres el aviso dice «ver, borrar y exportar tus gustos» (corregir sigue disponible en «Mis gustos» y descrito en `/privacidad`, P7). `/privacidad`: P5 precisa «hasta 200 mensajes», P9 «versión 2, del 29 de noviembre de 2026», fecha de actualización 29-11-2026; la versión de la política sigue en `2026-11`. Implementado en T-205 (b6076a9). Aprobado por el asesor legal junto con D-058.3 (D-066).

### D-063 — Plan de la Fase 7 (APROBADA, 2026-11-29)
- **Decisiones del usuario:**
  1. **D-F1 = A:** el dominio de producción se parametriza por variable de entorno (`PUBLIC_SITE_URL` o equivalente) y se documenta; se rellena al desplegar (cierra el hallazgo M3 del asistente en T-018h).
  2. **D-F2 = A:** el catálogo realista de 12 relojes (fotos generadas con IA en Figma, archivo «Valmont — Catálogo de pruebas») se versiona como **semilla opcional, exclusiva para desarrollo y pruebas**: se niega a correr con `ENVIRONMENT=prod`, es idempotente por SKU y no sustituye a `seed_dev` (las E2E dependen de DEMO-*). Sirve para que cualquier colaborador tenga los mismos datos.
  3. **D-F3 = A:** el rendimiento se mide con Playwright y la API de rendimiento del navegador (LCP, CLS, INP), sin dependencias nuevas.
  4. **D-F4 = A:** orden: T-206 (estado de `docs/`) y T-209 (semilla) → T-207 (regresión completa) ∥ T-208 (accesibilidad y rendimiento) → T-018h (dominio real), T-018g (copias, con ficha D-011) y T-017 (runbook) → T-210 (CHANGELOG y etiqueta `v1.0.0`, el push lo hace el usuario).

### D-064 — Alcance del backoffice para el MVP (APROBADA, 2026-11-29)
- **Contexto:** la Fase 5 del plan define el backoffice con productos, inventario, promociones, pedidos, clientes, auditoría y reportes; Inventario, Promociones, Clientes y Auditoría siguen como «Pronto» (H-B7, H-B3).
- **Decisión del usuario (D-F5 = A):** **Inventario** (`/admin/inventario`, sobre la API de inventory ya existente) y **Promociones** (`/admin/promociones`, T-054, sobre la API de promotions ya existente) entran antes de cerrar el MVP, con diseño en Figma (D-031) y QA. **Clientes y Auditoría** quedan para después del MVP (necesitan API nueva de lectura y revisión de privacidad).
- **Consecuencias en el plan de la Fase 7 (D-063):** frontend-lead planifica y diseña ambas pantallas ya; T-208 (accesibilidad y rendimiento) arranca en paralelo sobre las páginas existentes; **T-207 (regresión completa) pasa al final**, tras integrar las dos pantallas; después T-018h, T-018g, T-017 y T-210.

### D-065 — Diseño de Inventario y Promociones (APROBADA, 2026-11-29)
- **Contexto:** frames de `backoffice-inv-promo` (`235:2039`, archivo `xRC4mg5JmdqlZ6mbv97kGO`), VIEWS §12.9 y ui/STATUS §12.7.
- **Decisiones del usuario:** **D-IP0** frames aprobados por escrito (bo/07…bo/10, sus estados y las versiones móviles). **D-IP1 = A** selector de relojes con los primeros 48 y filtro local (H-P1). **D-IP2 = A** el detalle de inventario es una página `/admin/inventario/[product_id]`. **D-IP3 = A** solo la merma pide confirmación. **D-IP4 = A** se incluye el alcance «Todo el catálogo». **D-IP5 = A** tonos: Disponible = paid, Stock bajo = active, Agotado = cancelled, Bajo pedido = transit; Activa = paid, Programada = pending, Vencida = neutral, Desactivada = cancelled. **D-IP6 = A** campos `datetime-local` en hora de Lima.
- **Consecuencias:** T-212, T-214, T-215 y T-216 pasan a READY (tras integrar T-211 y T-213); los huecos H-I1…H-I6 y H-P1…H-P5 se aceptan como están en VIEWS §12.9.

### D-066 — Aprobación del asesor legal del aviso y de la política (APROBADA, 2026-11-29)
- **Contexto:** D-058.3 (D-B2 = A) y D-062 cargaron el aviso del widget y la sección «Asistente de IA» de `/privacidad` pendientes de la confirmación del asesor legal (comunicación del flujo transfronterizo a la ANPD, REG art. 21.2, y si «Entendido» basta como consentimiento).
- **Decisión:** el usuario informa que el asesor legal **aprobó** los textos publicados: aviso versión 2 (`NOTICE_VERSION` = «2», botón «Entendido» con la frase «Al pulsar «Entendido» aceptas este uso») y la política de privacidad versión `2026-11` (actualizada el 29-11-2026). No cambia ningún texto, así que **no se sube la versión** ni se vuelve a pedir el aviso (R10).
- **Fuera del código (titular del negocio):** los trámites ante la ANPD que el asesor haya indicado (comunicación del flujo transfronterizo, inscripción o actualización del banco de datos) y comprobar en la cuenta de OpenRouter que el ZDR sigue activo. El repositorio no los verifica.
- **Efecto:** T-194 y T-205 quedan sin pendientes legales; `borradores/aviso-privacidad.md` queda como antecedente histórico.

### D-067 — Despliegue con dominio real y copias: fichas D-011 y HSTS (APROBADA, 2026-11-29)
- **Fichas D-011:** el usuario confirmó T-018h (editar `deploy/`, `astro.config` y el Dockerfile del frontend; reconstruir imágenes y probar tras Caddy) y T-018g (los 4 MENOR de `backup.sh`/`restore.sh` y la prueba real con un stack temporal que se borra al final).
- **HSTS:** `max-age=31536000`, sin `includeSubDomains` ni `preload` (se puede retirar dejándolo caducar); solo con dominio real (`HSTS_MAX_AGE` vacío en local).
- **Stack de prueba:** no existía `deploy/.env` y los volúmenes `valmont_*` de T-104 necesitan sus contraseñas originales; el usuario eligió un **stack nuevo y aparte** (`valmont-t018h`, `.env` nuevo, nunca impreso), que sirve de origen a la copia de T-018g (destino `valmont-t018g`). Al final se borran solo los volúmenes de esos dos proyectos; los `valmont_*` no se tocan.
- **Variable del frontend:** `SITE_URL` (tomada de `PUBLIC_URL` por compose), para mantener intactas las guardas que prohíben `PUBLIC_*` en el frontend. Implementado en T-018h (7a413d0).

### D-068 — Recuperación de contraseña, RF01.04 (APROBADA, 2026-11-29)
- **Contexto:** RF01.04 quedó POSTERIOR en el MVP. Con `v1.0.0`, un cliente que olvida su contraseña no tiene cómo recuperar el acceso. Además, al redactar el plan se vio que `deploy/compose.yml` no configura plantillas de correo en Auth: en producción, la confirmación de registro ya sale con la plantilla por defecto de Supabase, en inglés.
- **Decisiones del usuario:**
  1. Se hace en `v1.1.0`: RF01.04 pasa a la versión 1.1 (T-221).
  2. Al restablecer la contraseña se cierran las demás sesiones del cliente (`signOut({ scope: 'others' })`).
  3. Las pantallas `/recuperar` y `/nueva-contrasena` reutilizan `AuthSplit` y `AuthForm` del ingreso, sin frames nuevos en Figma; el ingreso enlaza «¿Olvidaste tu contraseña?» (H-18).
  4. Las 5 plantillas y los asuntos en español de `supabase/templates/` se aplican también en el stack de lanzamiento (T-222, con ficha D-011).
- **Seguridad (Leader):** `/nueva-contrasena` solo acepta una sesión nacida de un enlace de recuperación, según el `amr` del access token (`method` = `recovery`), con menos de 15 minutos. No sirve una cookie de marca, porque el cliente la puede fabricar. `/recuperar` responde siempre igual, exista o no la cuenta (no revela qué correos están registrados).

### D-069 — Backoffice: Clientes y Auditoría, RF13.04 y lectura de RF14 (APROBADA, 2026-11-29)
- **Contexto:** las secciones Clientes y Auditoría aparecen como «Pronto» en el menú (D-049, D-B1; H-B3: no hay endpoints, y audit solo inserta).
- **Decisiones del usuario:**
  1. **Solo consulta.** Clientes: listado con búsqueda por nombre o correo y paginación, y un detalle de solo lectura con el perfil y los pedidos del cliente. Sin cambio de rol ni bloqueo desde la pantalla.
  2. **El detalle muestra todo el perfil:** nombre, correo, teléfono, fecha de alta, rol, versión de privacidad aceptada, consentimiento de marketing y **fecha de nacimiento exacta**. Carrito, lista de deseos y gustos del asistente quedan fuera.
  3. **Abrir el detalle de un cliente se audita:** `identity.customer_viewed`, con actor y fecha y sin copiar los datos vistos. El listado no se audita.
  4. **Diseño con los patrones aprobados del backoffice:** listado con filtros y `DataTable`, como Pedidos; detalle con `Card`, como el pedido. Sin frames nuevos en Figma.
- **Auditoría (pantalla):** listado del registro con filtros por fecha, acción, entidad y actor, y paginación. El detalle de una entrada muestra los campos que cambiaron en una tabla de antes y después. Solo lectura: el registro sigue siendo de solo inserción (RF14.02).
- **Nota legal (Leader):** `/privacidad` dice que la fecha de nacimiento sirve para verificar la mayoría de edad y no se usa con fines comerciales. Mostrarla al administrador no es un uso comercial, pero conviene que el asesor legal confirme que la consulta interna cabe en esa finalidad.

### D-070 — Decisiones técnicas de Clientes y Auditoría, T-225 (APROBADA, 2026-11-29)
Propuestas por backend-lead (identity SPEC §15.11, audit SPEC §13.11); el usuario aprobó las recomendadas:
- **P-IDENTITY-9 = A:** el correo se lee por la vista `app.auth_emails` (solo `id` y `email`), creada por una migración con los privilegios de su propietario, con `SELECT` solo para `valmont_app`. Sin `GRANT` sobre `auth.users` ni copia del correo (IDENTITY-R4).
- **P-IDENTITY-10 = D:** el listado muestra el número de pedidos con una lectura SQL agrupada de `app.orders.user_id` sobre los ids de la página (`modules.md` §3, excepción 10).
- **P-IDENTITY-11 = A:** `identity.customer_viewed` guarda `after = {"scope": "profile"}`, sin datos personales.
- **P-AUDIT-3 = B:** filtro de actor `actor_q` por nombre o correo, resuelto en el servidor a 50 ids como máximo por `ActorDirectory`, además de `actor_id`.
- **P-AUDIT-4 = B:** dos índices nuevos (por acción y por actor, parcial) y recuento exacto.
- **P-AUDIT-5 = C:** `GET /audit/filters` con las acciones presentes en el registro, para el desplegable.

### D-071 — Frontend de Clientes y Auditoría: D-CL1 y D-CL2 (APROBADA, 2026-11-29)
Propuestas por frontend-lead (`docs/design_ui/VIEWS.md` §12.10, T-226):
- **D-CL1 = A:** el término de búsqueda (`q`, `actor_q`) viaja en la URL de la lista, como en Pedidos. Así se puede paginar, volver atrás y enlazar. Nunca pasa al detalle (`?volver=` no lo lleva), y las páginas son `private, no-store` y `noindex`. **Condición:** ningún registro del servidor guarda la query. Hoy se cumple, comprobado por el Leader: el backend registra `request.url.path` sin la query y el `Caddyfile` no tiene `log`. Si algún día se activan los registros de acceso, hay que excluir la query o pasar a la opción B (POST).
- **D-CL2 = A:** la ficha del cliente muestra bajo el título «Abrir este perfil queda registrado en la auditoría.».

### D-072 — v1.2.1: sin fecha de nacimiento en la ficha y 503 con la BD caída (APROBADA, 2026-11-30)
- **Fecha de nacimiento (corrige D-069.2):** el asesor legal recomendó mostrar solo la edad o no mostrar el dato. **Decisión del usuario: no mostrarlo.** `CustomerDetailOut` deja de incluir `birth_date` y la ficha `/admin/clientes/[user_id]` ya no tiene esa fila. El dato sigue guardándose solo para verificar la mayoría de edad (IDENTITY-R7b), como dice `/privacidad`. `GET /me` no cambia: el cliente sigue viendo su propia fecha (T-228).
- **BD caída (BACKLOG de T-224):** si la base de datos no responde o corta la conexión, la API responde **503 `db_unavailable`** («Servicio no disponible temporalmente.») en lugar de 500 `internal_error`. Cuenta como «no responde»: el pool agotado, un error de psycopg sin SQLSTATE (no hubo respuesta del servidor), SQLSTATE de clase 08 y 57P01-57P03, o una conexión invalidada. Un error de la consulta sigue siendo 500. La traza sigue en el log con su `X-Request-ID` (T-229).

### D-073 — Resumen del panel en una sola llamada, T-141 (APROBADA, 2026-11-30)
Cierra D-B3 «después B» (D-049). Decisiones del usuario, todas en su opción recomendada:
1. **Componer lo existente:** `GET /api/v1/reports/dashboard` llama en una sola transacción a `ListAdminOrders` (orders) y `StockReader` (inventory), a través de sus `adapters/wiring.py` (`modules.md` §3, excepción 7), y a `GetSalesReport` de reports. Las cifras son las mismas que las de los listados. No hay SQL nuevo entre módulos, y el dominio y la aplicación de reports no cambian.
2. **Sin alerta de «pedidos que vencen pronto»** (H-B2): el administrador no puede hacer nada para evitar el vencimiento.
3. **Todo o nada:** si falla alguna parte, la respuesta es el error común (503 `db_unavailable`, 500) y el panel muestra «No disponible», con «Reintentar».
