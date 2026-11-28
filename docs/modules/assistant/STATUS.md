# assistant — Estado
> Fase: 6 · Estado del módulo: SPECIFICATION (**T-180 IN_PROGRESS: plan v2 en revisión**; la SPEC v1 queda sustituida donde D-055 la contradice; nada implementado) · Última actualización: 2026-11-28 module-coordinator (T-180)

## Plan v2 (D-055) — vigente en revisión

> **La SPEC v1 y los paquetes T-181…T-194 de abajo quedan SUSTITUIDOS en lo que D-055 contradice** (proveedor, dependencias, sesión, memoria, retención, widget, cumplimiento). Se conservan como base; la lista de qué se conserva y qué cambia está en `PLAN-v2.md` §10. No se borran. La SPEC v2 se redacta **después** de que el usuario resuelva las decisiones de abajo; hasta entonces **ningún paquete de implementación arranca** (D-055).
> Documentos del plan v2: [PLAN-v2.md](PLAN-v2.md) (arquitectura, datos, coste, olas, decisiones) · [CUMPLIMIENTO.md](CUMPLIMIENTO.md) (Perú, EE. UU., ISO, OpenRouter, riesgos, lista del usuario).

| ID | Título (v2) | Rol | Frente a la v1 | Estado |
|---|---|---|---|---|
| T-180 | SPEC v1 + plan v2 | module-coordinator | — | **IN_PROGRESS (plan v2 en revisión)** |
| T-181 | Dominio y agente (modos, recetas, perfil de gustos, bucle, puertos) | backend-dev + qa | Conservada, ampliada | BLOCKED (aprobación del plan v2) |
| T-182 | Herramientas de lectura, lectores y fábricas (sin `optional_user`) | backend-dev + qa | Conservada | BACKLOG |
| T-183 | Cliente OpenRouter con `httpx` (chat, embeddings, `provider`, `models`, coste), simulado, secretos | backend-dev + qa | **Sustituida** (v1: SDK Anthropic) | BACKLOG (cuenta de OpenRouter) |
| T-184 | Límites, presupuesto en BD y circuito | backend-dev + qa | Conservada, ampliada | BACKLOG |
| T-185 | Endpoints de mensajes, último chat y gustos | backend-dev + qa | Conservada, ampliada | BACKLOG |
| T-186 | Verificación transversal backend (seguridad y memoria) | qa-reviewer | Conservada, ampliada | BACKLOG |
| T-187 | Figma: widget, aviso, botones rápidos, «Mis gustos», retomar chat | frontend-lead | Conservada, ampliada | BACKLOG |
| T-188 | Cliente de API, estado local y ruta SSR `bff/assistant/*` (sesión obligatoria) | frontend-dev + qa | Conservada, ampliada | BACKLOG |
| T-189 | Widget en TypeScript sin framework e inclusión en layouts | frontend-dev + qa | **Cambia** (v1: Preact) | BACKLOG |
| T-190 | Entradas desde Mi cuenta y ficha; botones rápidos | frontend-dev + qa | Conservada | BACKLOG |
| T-191 | E2E con proveedor simulado | qa-reviewer | Conservada, ampliada | BACKLOG |
| T-192 | Evaluación con el modelo real por OpenRouter (opt-in) | qa-reviewer | Conservada | BACKLOG |
| T-193 | Auditoría final de seguridad con Opus (OWASP LLM01…10, memoria) | qa-reviewer (Opus) | Conservada, ampliada | BACKLOG |
| T-194 | Aviso de privacidad y `/privacidad` (OpenRouter, retención 24 h, gustos) | frontend-dev + qa | Conservada, ampliada | BACKLOG (revisión legal) |
| **T-195** | Migración Alembic: `vector`, 4 tablas, índices, grants + ficha Docker (D-011) | backend-dev + qa | **Nueva** | BACKLOG (puerta Docker) |
| **T-196** | Perfil del producto, embeddings y `find_similar_products` | backend-dev + qa | **Nueva** | BACKLOG |
| **T-197** | Memoria del cliente en servidor: gustos, último chat 24 h, purga y temporizador | backend-dev + qa | **Nueva** | BACKLOG |
| **T-198** | UI «Mis gustos» y «retomar tu último chat» | frontend-dev + qa | **Nueva** | BACKLOG |
| T-199 | Reserva para correcciones | — | — | LIBRE |

**Olas v2:** `0` T-180 → aprobación y cuenta de OpenRouter · `1` T-181 ∥ T-187 ∥ T-195* ∥ T-194 (borrador) · `2` T-182 ∥ T-183 ∥ T-184 ∥ T-188 ∥ T-196 ∥ T-197 · `3` T-185 ∥ T-189 · `4` T-186 ∥ T-190 ∥ T-198 · `5` T-191 ∥ T-192 · `6` T-193 (Opus). (*espera a la confirmación de la puerta Docker.)

### Decisiones v2 (tabla para el usuario y el equipo; opciones y motivos en `PLAN-v2.md` §11)

| ID | Decide | Pregunta | Recomendada |
|---|---|---|---|
| D-V1 | Usuario | ¿«Tipo Hermes» = Hermes Agent (ideas, sin instalar) o los modelos Hermes? | Hermes Agent: ideas de §6, sin instalarlo |
| D-V2 | Usuario | ZDR estricto o solo `data_collection: deny` | ZDR estricto (una sola ruta para Anthropic con salida estructurada: Vertex) |
| D-V3 | Usuario + backend-lead | Modelo de embeddings y dimensión | `openai/text-embedding-3-small`, 1536, comparar con `baai/bge-m3` en T-196 |
| D-V4 | Usuario | Chat de 24 h desde el último mensaje; respaldos | Desde el último mensaje; chat fuera de los respaldos |
| D-V5 | Usuario | «Temporadas»: qué es y de dónde salen los datos | Quitar en el MVP; mejora posterior con atributo en catalog |
| D-V6 | Usuario | «Cuidado de mi reloj»: guía curada o conocimiento del modelo | Guía curada del negocio |
| D-V7 | Usuario | Sin sesión: ¿lanzador visible? | Lanzador con «Ingresa para usar el asistente» |
| D-V8 | Backend-lead | ¿Vector del cliente guardado? | No: se calcula al vuelo |
| D-V9 | Usuario | Caducidad de gustos inferidos | 180 días |
| D-V10 | Usuario | Aviso «Entendido» una vez por cuenta con versión | Por cuenta y versión |
| D-V11 | Usuario | Modelo principal y respaldo | Haiku 5.5 + Sonnet 5.5 |
| D-V12 | Leader | Nuevos RF08.09…RF08.12 (temporadas, cuidado, perfil persistente, borrado y exportación) | Registrarlos con `actualizar-requerimientos-rf` |
| D-V13 | Leader + backend-lead | Excepción (9) de `modules.md` §3 y E-A1, E-A3…E-A5 de la v1; **E-A2 (`optional_user`) desaparece** | Mantener |
| D-V14 | Leader + usuario | Puerta Docker: migración con `pgvector` en dev y `valmont_test` | Solo con la ficha de T-195 confirmada |
| D-V15 | Usuario | Cuenta de OpenRouter, crédito y tope de gasto antes de T-183 y T-192 | Obligatorio |
| H-V1…H-V3 | T-183 · T-183 · T-195 | Herramientas + salida estructurada en Vertex; conmutación `models` a mitad de bucle; `vector` en la imagen de Supabase | Hipótesis en `PLAN-v2.md` §11 |

**Lo que sigue vigente de la v1 (D-055):** E-A1 (fábricas `build_*`), E-A3 (pedido por número entre los 50 más recientes), E-A4 (configuración en `shared/config.py`), E-A5 (ruta SSR propia); D-AS4 (respuesta completa), D-AS6 (límites del cliente), D-AS8 (Figma), D-AS11 (evaluación opt-in). **Sustituidas por D-055:** D-AS1 (modelo sin estado en Anthropic), D-AS2 (SDK `anthropic`), D-AS3 (A), D-AS5 (visitante), D-AS7 (A), D-AS9 (Preact), D-AS10 (aviso por pestaña).

---

## Plan (v1 — SUSTITUIDO en lo que D-055 contradice; se conserva como base)

IDs reservados del módulo: **T-180–T-199**. En uso: T-180…T-194. Libres: T-195…T-199 (correcciones posteriores; piden ID al Leader).

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-180 | SPEC de assistant y descomposición en paquetes (v1; **plan v2 en `PLAN-v2.md`**) | module-coordinator | RF08, RF11.03, RNF10, RN-14, D-014, D-032, D-055 | IN_PROGRESS (plan v2 en revisión) |
| T-181 | Dominio y casos de uso: modos, preferencias, saneado, comprobación de cifras, `AnswerMessage` y puertos | backend-dev + qa-reviewer | T-180 aprobada; D-AS5 y D-AS6 contestadas | BLOCKED (aprobación y decisiones) |
| T-182 | Herramientas de lectura, lectores de tarjetas, de preferencias y de modo degradado, fábricas de catalog/orders/identity y `optional_user` | backend-dev + qa-reviewer | T-181; E-A1, E-A2, E-A3 | BACKLOG |
| T-183 | Proveedor: puerto `LanguageModel`, adaptador Anthropic, modelo simulado determinista, configuración, secretos y dependencia `anthropic` | backend-dev + qa-reviewer | T-181; D-AS1, D-AS2 | BACKLOG |
| T-184 | Límites por usuario e IP, presupuesto diario e interruptor de circuito (en memoria) | backend-dev + qa-reviewer | T-181; D-AS6; H-A2 | BACKLOG |
| T-185 | Endpoint `POST /api/v1/assistant/messages`, esquemas, errores, logs sin contenido y registro en `main.py` | backend-dev + qa-reviewer | T-181…T-184 | BACKLOG |
| T-186 | Verificación transversal del backend: integración, contrato y **pruebas de seguridad** | qa-reviewer | T-182…T-185 | BACKLOG |
| T-187 | Diseño en Figma del `ChatWidget` unificado y sus estados; actualiza `VIEWS.md` (H-20, P-1) | frontend-lead | contrato §7; D-AS7, D-AS8 | BACKLOG |
| T-188 | Cliente de API, estado de conversación y ruta SSR `bff/assistant/messages` | frontend-dev + qa-reviewer | contrato §7 aprobado; E-A5 | BACKLOG |
| T-189 | `ChatWidget` como isla, accesible y móvil, y su inclusión en los layouts según P-1 | frontend-dev + qa-reviewer | T-187 aprobada por el usuario; T-188; D-AS7, D-AS9, D-AS10 | BACKLOG |
| T-190 | Entrada desde Mi cuenta (RF11.03) y «Consultar con un asesor» de la ficha | frontend-dev + qa-reviewer | T-189 | BACKLOG |
| T-191 | E2E con el proveedor simulado: modos, degradado, 401, 429, aviso, a11y, móvil | qa-reviewer | T-185, T-189, T-190, T-194 | BACKLOG |
| T-192 | Conjunto de evaluación con el modelo real (opt-in, `llm_eval`) | qa-reviewer | T-185; D-AS11 | BACKLOG |
| T-193 | **Auditoría final de seguridad con Opus** (D-032) | qa-reviewer (`model: "opus"`) | T-186, T-191, T-192 | BACKLOG |
| T-194 | Aviso de privacidad del asistente en `/privacidad` y texto del aviso de primer uso | frontend-dev + qa-reviewer | D-AS10 (redacción aprobada); H-A4 | BACKLOG |

**Decisiones propias del módulo:** D-AS1…D-AS11 al usuario y E-A1…E-A5 y H-A1…H-A5 al Leader, backend-lead, frontend-lead o el usuario (SPEC §12 y §Decisiones). **Pendientes de registrar por el Leader** al aprobar: la excepción (9) en `docs/modules.md` §3 y una decisión (D-055) con las respuestas del usuario.

**Orden y paralelismo (rutas disjuntas, D-033):**
```
Ola 0   T-180 (esta) → aprobación del Leader / backend-lead / frontend-lead y respuestas D-AS1…D-AS11
Ola 1   T-181 ∥ T-187 ∥ T-188 ∥ T-194   (dominio ∥ diseño Figma ∥ cliente y ruta SSR ∥ aviso: carpetas distintas)
Ola 2   T-182 ∥ T-183 ∥ T-184           (herramientas ∥ proveedor ∥ límites: necesitan los puertos de T-181)
Ola 3   T-185 · T-189                   (endpoint cuando T-182…T-184 estén integradas; widget cuando T-187 esté aprobada y T-188 integrada)
Ola 4   T-186 ∥ T-190
Ola 5   T-191 ∥ T-192
Ola 6   T-193 (Opus)
```
- **QA y desarrollador reciben el mismo paquete** con las firmas cerradas (D-033): qa-reviewer escribe `backend/tests/assistant/**`, `frontend/tests/**` y `frontend/e2e/**`; el desarrollador, solo código de producción.
- **Un archivo, un dueño:** `backend/src/valmont/main.py` solo T-185 (una línea de `include_router`); `shared/config.py`, `backend/.env.example`, `backend/pyproject.toml`, `uv.lock` y las filas de `docs/setup.md` solo T-183; `identity/adapters/http.py`, `identity/adapters/wiring.py`, `orders/adapters/wiring.py` y `catalog/adapters/wiring.py` solo T-182; `layouts/StoreLayout.astro`, `layouts/AuthLayout.astro` y los `assistant={false}` de checkout y detalle de pedido solo T-189; `pages/cuenta/index.astro` y `pages/relojes/[slug].astro` solo T-190; `pages/privacidad.astro` solo T-194; `docs/design_ui/VIEWS.md` solo T-187.
- **Sin migraciones:** el módulo no tiene tablas (SPEC §6).
- **Filas para `docs/agents/tasks.md`:** ya añadidas en esta rama (T-180…T-194).

## Decisiones que necesitan al usuario o al Leader (v1; respondidas y replanteadas en D-055)

> **SUSTITUIDAS por D-055 y el plan v2** (ver arriba la tabla de decisiones v2).

> Cada una se pregunta al usuario con sus opciones. Todas llevan la recomendación de module-coordinator; los argumentos están en la SPEC §1, §4, §7 y §12. Costes: SPEC §7.4 (hipótesis de 6 mensajes por conversación; se recalibra con `usage` real en T-192).

| ID | Decide | Pregunta | Opciones | Recomendada |
|---|---|---|---|---|
| D-AS1 | Usuario | ¿Qué proveedor y modelo de IA? (RF08.07 no fija proveedor) | (A) **Anthropic, `claude-haiku-5-5`** de principal y `claude-sonnet-5-5` de respaldo (solo ante 5xx o sobrecarga al inicio del turno): ≈ US$ 0,01 por conversación de 6 mensajes, ≈ US$ 10 por 1.000 conversaciones; el más rápido y barato, con buen seguimiento de instrucciones. (B) Anthropic, `claude-sonnet-5-5` de principal y Haiku de respaldo: ≈ US$ 0,15 por conversación, ≈ US$ 150 por 1.000; mejor juicio en recomendaciones abiertas. (C) Anthropic, `claude-opus-5-5`: ≈ US$ 0,30 por conversación, ≈ US$ 300 por 1.000; sin ganancia visible para un catálogo pequeño. (D) Otro proveedor (OpenAI, Google…): no cubierto por esta SPEC (el puerto `LanguageModel` lo permite, pero cada adaptador es otra tarea y otra dependencia) | **A**: el trabajo es buscar, citar datos y preguntar una cosa por turno; se sube a B por configuración (`ASSISTANT_MODEL`) si T-192 muestra recomendaciones flojas, sin tocar código. Los precios son de la tabla de la skill `claude-api` (2026-11-28); se recomprueban al contratar |
| D-AS2 | Usuario | La dependencia nueva del backend (AGENTS.md: sin dependencias sin aprobación) | (A) **SDK oficial `anthropic`** (Python 1.x; trae `httpx2` y otras): reintentos, errores tipados, salida estructurada y caché de prompts ya resueltos. (B) `httpx` (ya en el proyecto) contra la API REST: cero dependencias nuevas, pero somos dueños de los reintentos, del tiempo de espera, de la lectura de errores y de los cambios de la API (la API cambió varias formas en 2025–2026) | **A**: menos código propio en la parte más delicada; B solo si se prohíbe toda dependencia nueva. Se añade con `uv add anthropic` en T-183 y se fija la versión en `uv.lock` |
| D-AS3 | Usuario | ¿Dónde vive el historial y cuánto dura? (RNF10, Ley 29733) | (A) **Solo en el navegador** (`sessionStorage`, se borra al cerrar la pestaña y con «Borrar conversación»); el servidor no guarda nada y cada solicitud trae los últimos 10 mensajes. (B) En el servidor con vencimiento (p. ej. 24 h): permite retomar en otro dispositivo y auditar abusos, pero hay que guardar texto libre (datos personales posibles), una tabla, una migración, una política de supresión y su borrado. (C) Sin historial: no hay preguntas progresivas (RF08.03 se rompe) | **A**: mínima retención posible, sin migración y cumple RNF10 por construcción; el coste es perder la conversación al cerrar la pestaña. B se puede añadir después |
| D-AS4 | Usuario | ¿La respuesta llega en streaming (SSE) o completa? | (A) **Completa** (JSON): 2–5 s con Haiku y un indicador de espera; permite comprobar cifras y construir tarjetas antes de enseñar nada (RN-14). (B) Streaming SSE: se ve el texto mientras se escribe, pero el texto sale antes de poder comprobarlo, hay que pasar el flujo por la ruta SSR y por Caddy sin búfer, y el lector de pantalla lee fragmentos | **A**: RN-14 y la seguridad pesan más que 2 segundos; el contrato se amplía luego con `Accept: text/event-stream` sin romperse |
| D-AS5 | Usuario | ¿Con o sin sesión según el modo? (RF08.02 exige sesión solo para pedidos) | (A) **`product` y `recommendations` sin sesión; `order` con sesión.** Los visitantes de la portada, el catálogo y el ingreso (que el diseño muestra con el chat) pueden preguntar, con límites más estrictos y un presupuesto global. (B) Todos con sesión: más fácil de limitar por persona y sin coste anónimo, pero el chat de las páginas de ingreso y registro no serviría y se pierde el visitante indeciso | **A**: es lo que muestra el diseño y lo que vende; el riesgo de coste anónimo lo cubren R8 (por IP, global, presupuesto, circuito) y el tope mensual del proveedor |
| D-AS6 | Usuario | Límites de uso y presupuesto (valores por defecto; son variables de entorno) | (A) **Visitante 6/min y 40/día por IP; cliente 10/min y 100/día; global 60/min; presupuesto diario US$ 5 (estimado con `usage`) y mensaje ≤ 1.000 caracteres.** Al agotar el presupuesto, modo degradado hasta las 00:00 de Lima. (B) Más holgado (p. ej. 20/min, 300/día, US$ 20): menos 429 para usuarios reales, más coste si hay abuso. (C) Sin presupuesto diario (solo límites): sin freno global si se falsifica la IP | **A**: con Haiku, US$ 5 al día son unas 500 conversaciones; suficiente para el MVP y acota la peor factura. Si cambias de modelo en D-AS1, sube el presupuesto en proporción |
| D-AS7 | Usuario (P-1) | ¿En qué páginas aparece el widget? (el diseño lo dibuja en 12 vistas y lo omite en checkout, confirmación y detalle de pedido) | (A) **Como el diseño:** portada, nosotros, catálogo, ficha, carrito, lista de deseos, Mi cuenta, Mis pedidos, ingreso y registro; **no** en checkout, pago, confirmación, detalle de pedido ni `/admin`. (B) Solo páginas de contenido (portada, catálogo, ficha, nosotros, Mi cuenta y Mis pedidos): sin ingreso, registro ni carrito. (C) En todas las de tienda, también el checkout | **A**: respeta Figma y evita distraer o tapar el pago; el widget es una isla aislada y no puede romper el flujo de compra. Se puede quitar de ingreso y registro (B) si estorba |
| D-AS8 | Usuario | ¿Se diseña el widget unificado en Figma antes de implementar? (existen 7 variantes, pero no los estados: degradado, error, espera, chips de preferencias confirmadas e inferidas, aviso de privacidad, tarjetas, pantalla móvil, login para `order`) | (A) **Sí:** frontend-lead crea el componente único y sus estados y el usuario los aprueba antes de T-189 (como D-046 y T-165); corre en paralelo con el backend. (B) No: implementar desde las 7 variantes, VIEWS y BRIEF; más rápido, con riesgo de rehacer al ver los estados. (C) Solo los estados que faltan, sobre la variante de la portada | **A**: el chat es lo más sensible de la interfaz y el diseño cuesta una tarea corta que no frena el backend |
| D-AS9 | Usuario (D-014) | Tecnología de la isla `ChatWidget` | (A) **Preact** (`preact` + `@astrojs/preact`, ~4 KB gz, cargado solo en el widget con `client:idle`): cumple el criterio de D-014 (se espera > 200 líneas de DOM: lista de mensajes, chips de preferencias, tarjetas, estados) y VIEWS §8 ya lo recomienda para esta isla. (B) TypeScript sin framework (elemento personalizado): cero dependencias, pero repinta a mano y duplica el trabajo de `aria-live` y foco; viable si frontend-lead estima < ~250 líneas | **A** con la dependencia aprobada; si el usuario prefiere no añadirla, B con un tope de tamaño medido en T-189 |
| D-AS10 | Usuario | Aviso de privacidad y consentimiento antes del primer mensaje (Ley 29733, RNF10) | (A) **Aviso con «Entendido» obligatorio una vez por pestaña** y sección en `/privacidad` (proveedor externo en EE. UU., no escribir datos personales ni de pago, el servidor no guarda la conversación, retención del proveedor según su política verificada). El usuario aprueba la redacción y consulta a su asesor legal el flujo transfronterizo. (B) Solo la sección de `/privacidad`, sin aviso en el widget: el usuario no lo ve al escribir. (C) Nada: no recomendado | **A**: es lo mínimo defendible; el texto exacto y la verificación legal no son decisión técnica (H-A4) |
| D-AS11 | Usuario | Evaluación con el modelo real (cuesta dinero) | (A) **Opt-in:** una suite de ~20 casos, marcada `llm_eval`, que solo corre cuando el usuario la autoriza (≈ US$ 0,05–0,20 por corrida con Haiku) antes de la auditoría final y al cambiar de modelo. (B) En cada verificación de QA: gasto recurrente sin necesidad. (C) Ninguna: no hay evidencia de calidad con el modelo real, solo con el simulado | **A**: es la única comprobación de que RN-14 y la inyección se resisten con un modelo de verdad; se paga solo cuando se pide |
| E-A1 | Leader (con backend-lead) | Excepción (9) en `docs/modules.md` §3: fábricas `build_*(session)` en `catalog/adapters/wiring.py` (nuevo), `orders/adapters/wiring.py` e `identity/adapters/wiring.py`, para componer sus casos de uso en una sesión corta por herramienta | (A) Sí, como la excepción (7), con la lógica solo por puertos de `application`. (B) Que `assistant` importe los `adapters/http` de otros módulos: rompe la regla de dependencia | **A** |
| E-A2 | backend-lead | `optional_user` en `identity/adapters/http.py` (hoy `current_user` siempre da 401) | (A) Una función que devuelve `None` sin cabecera `Authorization` y delega en `current_profile` si la hay. (B) Que `assistant` use `verify_token` directo: duplica la comprobación del perfil borrado (T-158) | **A** |
| E-A3 | backend-lead | Pedido por número: `orders` no tiene `get_by_number` | (A) El ejecutor busca en los 50 pedidos más recientes del usuario con `ListMyOrders` (límite documentado en §5.3). (B) Un puerto nuevo en orders (otra tarea, otro módulo) | **A** |
| E-A4 | backend-lead | Nuevos campos en `shared/config.py` (`anthropic_api_key: SecretStr`, `assistant_*`) y fila en `.env.example` y `docs/setup.md` | (A) Sí, solo T-183. (B) Fuera de `shared` | **A** |
| E-A5 | Leader (con frontend-lead) | Cómo llega el navegador al backend | (A) **Ruta SSR propia** `bff/assistant/messages` (sesión opcional, 30 s, sin tocar la lista permitida de `/bff`). (B) Ampliar el proxy genérico a `assistant`: cambia D-050/D-051. (C) Directo: sin token y sin CORS | **A** |
| H-A1…H-A5 | ver SPEC §12 | Salida estructurada con herramientas en Haiku 5.5; un solo proceso del backend; prioridad de la ruta en Astro; retención y flujo transfronterizo del proveedor; tope mensual en la consola | — | cada una con su hipótesis en la SPEC |

**Cómo se cierra H-20 y P-1:** T-187 deja un solo `ChatWidget` en Figma y `VIEWS.md` (§ChatWidget, H-20 → resuelta, P-1 según D-AS7); T-189 lo implementa y lo incluye en los layouts.

## Paquetes de tarea (v1)

> **v1: sustituidos o ampliados por el plan v2** (`PLAN-v2.md` §10). Sirven de base para los paquetes v2, que se redactarán con firmas cerradas cuando el usuario apruebe el plan.

### T-181 — Dominio y casos de uso de assistant
- Objetivo: la lógica del asistente (modos, preferencias, saneado, comprobación de cifras, bucle de herramientas, modo degradado) existe sin BD, red ni HTTP y queda cubierta por pruebas unitarias con un modelo y un ejecutor falsos.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RF08.01–08, RN-14, RNF10, RNF11 · Decisiones: D-015, D-033, D-045, D-AS5, D-AS6
- Leer: `docs/modules/assistant/SPEC.md` §4–§5 y §7.2–§7.4; `backend/src/valmont/modules/reports/application.py` (patrón de casos de uso y puertos); `backend/src/valmont/shared/text.py`; `docs/modules.md` §4.
- Contratos aplicables: SPEC §5 (dominio y puertos) y §7 (formas que consume T-185).
- Dependencias: SPEC aprobada; D-AS5 y D-AS6 contestadas (cambian `Mode.requires_session` y los límites por defecto); E-A1 registrada por el Leader.
- Puede modificar: `backend/src/valmont/modules/assistant/__init__.py`, `domain.py` y `application.py` (nuevos).
- Protegido: todo lo demás, en especial `main.py`, `shared/`, los demás módulos y `backend/tests/**`. Sin dependencias nuevas.
- Resultado esperado: `domain.py` sin `fastapi`, `pydantic` ni `sqlalchemy`; `application.py` con los puertos y `AnswerMessage`.
- Criterios de aceptación:
  - [ ] `Prefs` normaliza y valida (rangos, topes, importes ≥ 0); `PreferenceState.with_inference` descarta claves rechazadas o fuera de la lista y devuelve cuántas.
  - [ ] `validate_history` rechaza roles distintos de `user`/`assistant`, más de 10 mensajes, más de 2.000 caracteres por mensaje y más de 8.000 en total (`InvalidHistory`).
  - [ ] `clean_untrusted_text` quita caracteres de control, `<` y `>`, comprime espacios y recorta a `max_len`.
  - [ ] `find_ungrounded_amounts` detecta importes `S/ …` y números `VAL-…` ausentes de `ToolKnowledge` y acepta las variantes de formato de `format_pen`.
  - [ ] `AnswerMessage`: `order` sin `user_id` → `LoginRequired` sin llamar al modelo; ≤ 4 rondas y ≤ 8 llamadas de herramienta; rechaza una herramienta fuera del modo; agrupa los `tool_result` de una ronda en un solo mensaje; descarta `slug` no vistos o no leídos por `CardReader`; reintenta una vez ante cifras sin respaldo y luego responde degradado `unverified_answer`; `ProviderUnavailable`, circuito abierto o presupuesto agotado → respuesta de `FallbackReader` con `degraded=True`; `ProviderRefused` → mensaje neutro fijo.
  - [ ] El respaldo se pide solo al inicio del turno (nunca a mitad del bucle).
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas (contra las que escribe QA), en `valmont.modules.assistant`:
  - `domain`: `MAX_HISTORY=10`, `MAX_MESSAGE_CHARS=1000`, `MAX_HISTORY_MESSAGE_CHARS=2000`, `MAX_HISTORY_CHARS=8000`, `MAX_TOOL_ROUNDS=4`, `MAX_TOOL_CALLS=8`, `MAX_CARDS=3`; `class Mode(StrEnum)` (`PRODUCT`, `ORDER`, `RECOMMENDATIONS`; propiedad `requires_session`); `class Usage(StrEnum)`; `PREF_KEYS: frozenset[str]`; `@dataclass(frozen=True) class Prefs` (campos de SPEC R6; `merge(other)`, `without(keys)`, `to_dict()`, `from_mapping(m)` que lanza `InvalidPreferences`); `@dataclass(frozen=True) class PreferenceState(confirmed: Prefs, inferred: Prefs, rejected: frozenset[str])` con `confirm(key)`, `reject(key)`, `with_inference(proposed: Mapping[str, object]) -> tuple[PreferenceState, int]`; `@dataclass(frozen=True) class ChatMessage(role: Literal["user","assistant"], content: str)`; `validate_history(items: Sequence[Mapping[str, object]]) -> tuple[ChatMessage, ...]`; `@dataclass(frozen=True) class AssistantContext(user_id: UUID | None, mode: Mode, today: date, product_slug: str | None)`; `@dataclass(frozen=True) class ToolSpec(name, description, input_schema, modes)`, `TOOLS: dict[str, ToolSpec]` (las cinco de §5.3), `tools_for(mode: Mode) -> tuple[ToolSpec, ...]`; `@dataclass(frozen=True) class ToolResult(content: Mapping[str, object], is_error: bool = False, slugs: frozenset[str] = frozenset(), order_numbers: frozenset[str] = frozenset(), amounts: frozenset[str] = frozenset())`; `class ToolKnowledge` con `add(result)`, `slugs`, `order_numbers`, `amounts`; `clean_untrusted_text(text: str, max_len: int) -> str`; `format_pen(cents: int) -> str`; `find_ungrounded_amounts(text: str, known: ToolKnowledge) -> list[str]`; `valid_slug(value: str) -> bool`; `SYSTEM_PROMPT: str`, `SYSTEM_PROMPT_VERSION: str`; `@dataclass(frozen=True) class Recommendation(slug: str, reason: str)`; `@dataclass(frozen=True) class ReplyDraft(message: str, recommendations: tuple[Recommendation, ...], inferred: Mapping[str, object], quick_replies: tuple[str, ...])` con `ReplyDraft.parse(text: str) -> ReplyDraft` (lanza `InvalidModelReply`); `REPLY_JSON_SCHEMA: Mapping[str, object]`; `@dataclass(frozen=True) class AssistantSettings(model: str, fallback_model: str | None, effort: str, max_tokens: int)`; errores: `AssistantError`, `LoginRequired`, `RateLimited(retry_after_seconds: int, scope: str)`, `ProviderUnavailable`, `ProviderRefused`, `InvalidModelReply`, `InvalidHistory`, `InvalidPreferences`.
  - `application`: `@dataclass(frozen=True) class ModelRequest(model, system, tools, messages, effort, max_tokens, response_schema)`; `ModelUsage(input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd)`; `ModelBlock(type, text, tool_use_id, name, input)`; `ModelResponse(stop_reason, blocks, usage, model, raw_content)`; `class LanguageModel(Protocol)`: `complete(request: ModelRequest) -> ModelResponse`; `class ToolExecutor(Protocol)`: `run(name: str, args: Mapping[str, object], ctx: AssistantContext) -> ToolResult`; `ProductCard(slug, name, price, original_price, availability_status, lead_time_days, image_path, image_alt, reason)` y `class CardReader(Protocol)`: `cards(slugs: Sequence[str]) -> list[ProductCard]`; `class SavedPreferences(Protocol)`: `get(user_id: UUID) -> Prefs`; `class FallbackReader(Protocol)`: `find(mode: Mode, ctx: AssistantContext, state: PreferenceState, text: str) -> DegradedContent` con `DegradedContent(message, cards, quick_replies)`; `LimitKey(kind: Literal["user","ip","global"], value: str)`; `class UsageLimiter(Protocol)`: `check(key: LimitKey) -> None` y `record(key: LimitKey) -> None`; `class Budget(Protocol)`: `exhausted() -> bool` y `add(cost_usd: float) -> None`; `class CircuitBreaker(Protocol)`: `allow() -> bool` y `record(ok: bool) -> None`; `class Clock(Protocol)`: `now() -> datetime` y `lima_today() -> date`; `AnswerRequest(mode, message, history, preferences, product_slug)`; `AssistantReply(mode, message, cards, preferences, quick_replies, degraded, degraded_reason)`; `class AnswerMessage`: `__init__(model, tools, cards, saved, fallback, limiter, budget, circuit, clock, settings)` y `__call__(request: AnswerRequest, ctx: AssistantContext, limit_keys: Sequence[LimitKey]) -> AssistantReply`.
- Pruebas obligatorias (qa-reviewer): una por criterio, con `ScriptedModel` y `FakeToolExecutor` propios en `backend/tests/assistant/`; puertas: `ruff format --check`, `ruff check`, `uv run pytest -q`.
- Revisión manual: ninguna (no hay interfaz todavía).
- Seguridad: ninguna ruta de código del dominio puede construir una herramienta con un identificador de usuario recibido; el único `user_id` es el de `AssistantContext`.
- Estado inicial: BLOCKED hasta aprobar la SPEC y contestar D-AS5 y D-AS6; después READY.
- Entrega: cambio preparado sin commit (`git add backend/src/valmont/modules/assistant`) y mensaje propuesto `feat(assistant): dominio y casos de uso del asistente (T-181)`.
- IDs reservados: ninguno.
- Escalar si: R3 o R6 exigen un cambio de contrato; el esquema de `ReplyDraft` no basta para RF08.04.

### T-182 — Herramientas de lectura, lectores y fábricas de otros módulos
- Objetivo: las cinco herramientas de §5.3 existen sobre los casos de uso de catalog y orders, con autorización, límites y minimización, y las tarjetas, las preferencias guardadas y el modo degradado se leen de la BD.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (+ `wiring` de catalog, orders e identity) · Requisitos: RF08.01, RF08.02, RF08.05, RF08.07, RN-14, RNF10 · Decisiones: D-033, E-A1, E-A2, E-A3
- Leer: SPEC §5.3 y §6; `catalog/application.py` (`ProductRepository`, `CategoryRepository`, `AttributeRepository`), `catalog/domain.py` (`ProductQuery`, `ProductSummary`); `orders/application.py` (`ListMyOrders`, `GetMyOrder`), `orders/domain.py` (`format_order_number`, `Order`); `identity/application.py` (`ProfileRepository`), `identity/adapters/http.py` (`current_profile`); `orders/adapters/wiring.py`; `shared/product_snapshots.py` (`image_url`); `shared/db.py`.
- Contratos aplicables: SPEC §5.3 (herramientas), §6 y §7.3 (tarjetas).
- Dependencias: T-181 integrada (puertos y `TOOLS`); E-A1, E-A2 y E-A3 resueltas.
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/tools.py`, `cards.py`, `saved.py`, `fallback.py`, `__init__.py` (nuevos); `backend/src/valmont/modules/catalog/adapters/wiring.py` (nuevo), `orders/adapters/wiring.py` y `identity/adapters/wiring.py` (añadir funciones); `identity/adapters/http.py` (solo añadir `optional_user`).
- Protegido: el resto de catalog, orders e identity, `main.py`, `shared/`, `backend/tests/**`, migraciones. Sin dependencias nuevas.
- Resultado esperado: `ReadToolExecutor`, `SqlCardReader`, `ProfileSavedPreferences`, `SqlFallbackReader`, y las fábricas `build_*` y `optional_user`.
- Criterios de aceptación:
  - [ ] Cada herramienta valida sus argumentos contra el esquema de `TOOLS` (cualquier campo extra → `is_error`), respeta los límites de §5.3 y devuelve **solo** los campos de la tabla.
  - [ ] `search_products` y `get_product_details` devuelven solo publicados, con `price_text` y `availability` de la misma lectura; `get_catalog_filters` solo categorías y atributos activos.
  - [ ] `list_my_orders` y `get_my_order` usan `ctx.user_id`; `get_my_order` de un número ajeno, inexistente o fuera de los 50 más recientes devuelve el mismo `not_found`; ninguna salida lleva ids, nombre del destinatario, teléfono, dirección, referencia ni correo.
  - [ ] Una herramienta pedida fuera de su modo o sin `user_id` (las de pedidos) se rechaza.
  - [ ] Cada llamada abre y cierra su propia sesión de BD (`Session(get_engine())` con `session.begin()`); ninguna transacción queda abierta fuera de la llamada; ninguna sentencia de escritura de las herramientas (salvo la expiración de pedidos vencidos propia de `ListMyOrders`).
  - [ ] `SqlCardReader` descarta `slug` despublicados o con disponibilidad `out_of_stock` y construye la ruta de imagen con `image_url`.
  - [ ] `SqlFallbackReader` devuelve, según el modo, hasta 3 tarjetas, o los últimos 3 pedidos del usuario, sin usar el modelo.
  - [ ] `optional_user` devuelve `None` sin cabecera y `CurrentUser` con token válido; con token inválido, 401.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `adapters.tools.ReadToolExecutor(session_factory: Callable[[], AbstractContextManager[Session]], catalog: CatalogBuilders, orders: OrderBuilders)` con `run(name, args, ctx) -> ToolResult` (cumple `ToolExecutor`); `adapters.cards.SqlCardReader(session_factory, catalog)` (`CardReader`); `adapters.saved.ProfileSavedPreferences(session_factory, identity)` (`SavedPreferences`); `adapters.fallback.SqlFallbackReader(session_factory, catalog, orders)` (`FallbackReader`). Fábricas: `catalog.adapters.wiring`: `build_product_repository(session: Session) -> ProductRepository`, `build_category_repository(session) -> CategoryRepository`, `build_attribute_repository(session) -> AttributeRepository`; `orders.adapters.wiring`: `build_list_my_orders(session) -> ListMyOrders`, `build_get_my_order(session) -> GetMyOrder`; `identity.adapters.wiring`: `build_profile_repository(session) -> ProfileRepository`; `identity.adapters.http`: `optional_user(...) -> CurrentUser | None` y `OptionalUser = Annotated[CurrentUser | None, Depends(optional_user)]`.
- Pruebas obligatorias (qa-reviewer): integración con BD real (`-m integration`) para catálogo publicado/borrador, aislamiento de pedidos entre dos usuarios, `not_found` idéntico, minimización de campos y sesión corta; unitarias de validación de argumentos; contrato de `optional_user` (sin cabecera, válido, inválido).
- Revisión manual: ninguna.
- Seguridad: nada de SQL del módulo `assistant`; el `user_id` solo de `ctx`; el texto libre del catálogo siempre por `clean_untrusted_text`; resultado ≤ 6 KB (se recorta con `truncated: true`).
- Estado inicial: BACKLOG; READY al integrar T-181 y resolver E-A1…E-A3.
- Entrega: cambio preparado sin commit (rutas arriba) y mensaje `feat(assistant): herramientas de lectura y fábricas de catalog, orders e identity (T-182)`.
- IDs reservados: ninguno.
- Escalar si: una herramienta necesita un campo que el caso de uso no entrega (no se lee SQL de otro módulo); E-A3 resulta insuficiente.

### T-183 — Proveedor, configuración y secretos
- Objetivo: el backend puede hablar con el modelo (o con uno simulado determinista) a través de `LanguageModel`, con la clave solo en `backend/.env` y el coste anotado por llamada.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (+ `shared/config.py`) · Requisitos: RF08.07, RNF02, RNF10 · Decisiones: D-013, D-AS1, D-AS2, E-A4
- Leer: SPEC §4 R12 y R13 y §7.4; `shared/config.py`; `backend/.env.example`; `docs/setup.md` (§variables); **la skill `claude-api` (Python: `README.md`, `tool-use.md`, `shared/prompt-caching.md`, `shared/error-codes.md`) y context7 para la versión instalada**; `backend/pyproject.toml`.
- Contratos aplicables: puerto `LanguageModel` (T-181) y SPEC §7.4.
- Dependencias: T-181 integrada; **D-AS1 y D-AS2 contestadas**; E-A4 aprobada. Si D-AS2 = B, el adaptador usa `httpx` y el paquete se rehace.
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/anthropic_model.py`, `fake_model.py`, `model_factory.py` (nuevos); `backend/src/valmont/shared/config.py` (solo los campos de abajo); `backend/.env.example`; `backend/pyproject.toml` y `backend/uv.lock` (solo `anthropic` y la marca `llm_eval`); la tabla de variables de `docs/setup.md`.
- Protegido: todo lo demás, en especial `main.py`, otros módulos, `backend/tests/**`. Sin otras dependencias.
- Resultado esperado: `AnthropicModel`, `DeterministicFakeModel`, `get_language_model(settings)`, y los campos `anthropic_api_key: SecretStr | None`, `assistant_provider: Literal["off","anthropic","fake"] = "off"`, `assistant_model="claude-haiku-5-5"`, `assistant_fallback_model="claude-sonnet-5-5"`, `assistant_effort="low"`, `assistant_max_tokens=1024`, `assistant_max_tool_rounds=4`, `assistant_request_timeout_s=20`, `assistant_daily_budget_usd=5.0`, `assistant_rate_*` (D-AS6) y `assistant_trust_forwarded=False`.
- Criterios de aceptación:
  - [ ] La clave se pasa de forma explícita al cliente (`api_key=…get_secret_value()`), no aparece en `repr(Settings)`, en logs ni en excepciones, y `.env.example` la lista sin valor.
  - [ ] La llamada lleva `model`, `max_tokens`, `output_config={"effort": …}`, un `cache_control` efímero al final del bloque de sistema, herramientas con `strict: true` y `tool_choice` automático; **no** lleva `temperature`, `top_p` ni `top_k`; y devuelve el contenido sin tocar (`raw_content`) para el bucle de herramientas.
  - [ ] Los errores del SDK se traducen por clase a `ProviderUnavailable` (conexión, tiempo, 5xx, 529, 429) o se propagan como fallo de configuración (401/403 del proveedor → `ProviderUnavailable` y un log de clase, sin el mensaje del proveedor); `stop_reason="refusal"` → `ProviderRefused`.
  - [ ] `usage` rellena `ModelUsage` (incluida la lectura de caché) y `cost_usd` con una tabla de precios por modelo (Haiku 5.5, Sonnet 5.5; modelo desconocido → precio de Opus 5.5, el más caro) con la fecha de la fuente en un comentario.
  - [ ] `get_language_model` devuelve `None`/degradado con `provider=off` o sin clave; `fake` con `ENVIRONMENT=prod` lanza `RuntimeError` al arrancar.
  - [ ] `DeterministicFakeModel` responde sin red según el modo y el texto (palabras clave → llamadas de herramienta → respuesta con `reason`), apto para E2E; no importa el SDK.
  - [ ] Se verifica y se anota en el traspaso si Haiku 5.5 admite `output_config.format` con `tools` (H-A1); si no, se implementa `submit_reply`.
  - [ ] `uv sync` resuelve; `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `adapters.anthropic_model.AnthropicModel(api_key: str, timeout_s: float, max_retries: int = 2)` con `complete(request: ModelRequest) -> ModelResponse`; `adapters.fake_model.DeterministicFakeModel()` (`LanguageModel`); `adapters.model_factory.get_language_model(settings: Settings) -> LanguageModel | None`; `PRICES_USD_PER_MTOK: Mapping[str, tuple[float, float, float]]` (entrada, salida, lectura de caché).
- Pruebas obligatorias (qa-reviewer): unitarias con un cliente del SDK sustituido (carga útil exacta, traducción de errores, `refusal`, uso y coste), secretos (`repr`, log, OpenAPI), `fake` en `prod`, `DeterministicFakeModel` por modo; **ninguna prueba con red real**.
- Revisión manual: el usuario crea la clave y la pone en `backend/.env` (`ANTHROPIC_API_KEY`) cuando quiera probar con el modelo real, con tope mensual de gasto en la consola del proveedor (H-A5).
- Seguridad: la clave nunca en `docs/`, commits ni `frontend/`; el cuerpo de un error del proveedor no se registra ni se devuelve (puede reflejar la entrada).
- Estado inicial: BACKLOG; READY al integrar T-181 y contestar D-AS1 y D-AS2.
- Entrega: cambio preparado sin commit (rutas arriba) y mensaje `feat(assistant): proveedor Anthropic, modelo simulado y configuración (T-183)`.
- IDs reservados: ninguno.
- Escalar si: H-A1 resulta negativa y cambia el contrato de `ReplyDraft`; el SDK exige una dependencia no listada.

### T-184 — Límites, presupuesto e interruptor de circuito
- Objetivo: ninguna solicitud llega al proveedor por encima de los límites de R8, y un proveedor caído no hace esperar a nadie.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RNF02, RNF10 (coste y abuso) · Decisiones: D-AS6, H-A2
- Leer: SPEC §4 R8 y R9 y §7.4; `shared/hardening.py` (límite de cuerpo); `backend/src/valmont/modules/assistant/application.py` (puertos de T-181).
- Contratos aplicables: puertos `UsageLimiter`, `Budget`, `CircuitBreaker` y `Clock` de T-181.
- Dependencias: T-181 integrada; D-AS6; H-A2 (un proceso).
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/limits.py` y `clock.py` (nuevos).
- Protegido: todo lo demás. Sin dependencias nuevas.
- Resultado esperado: `InMemoryUsageLimiter`, `DailyBudget`, `InMemoryCircuitBreaker`, `SystemClock` y `get_limits()` (instancias del proceso).
- Criterios de aceptación:
  - [ ] Ventanas de 1 minuto y 1 día por clave (`user`, `ip`, `global`) con los valores de `AssistantLimits`; al pasarse lanza `RateLimited(retry_after_seconds, scope)` con el tiempo real hasta que se libere.
  - [ ] `DailyBudget` acumula `cost_usd`, se reinicia a las 00:00 de Lima y `exhausted()` es verdadero al llegar al tope.
  - [ ] El circuito abre tras 5 fallos en 60 s, permanece abierto 30 s y vuelve a cerrarse con un acierto (semiabierto con una sola prueba).
  - [ ] Las claves viejas se purgan (memoria acotada) y el límite es seguro entre hilos.
  - [ ] Con `assistant_trust_forwarded=False`, la IP es la del par; con `True`, el último valor de `X-Forwarded-For` que no sea un proxy de confianza (documentado en el código con `shortcut:`).
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `adapters.limits.AssistantLimits(user_per_min, user_per_day, ip_per_min, ip_per_day, global_per_min, daily_budget_usd)`; `InMemoryUsageLimiter(limits: AssistantLimits, clock: Clock)` (`UsageLimiter`); `DailyBudget(limit_usd: float, clock: Clock)` (`Budget`); `InMemoryCircuitBreaker(clock: Clock, failures: int = 5, window_s: int = 60, open_s: int = 30)` (`CircuitBreaker`); `SystemClock()` (`Clock`); `client_ip(peer: str | None, forwarded_for: str | None, trust_forwarded: bool) -> str`; `get_limits(settings: Settings) -> tuple[UsageLimiter, Budget, CircuitBreaker]`.
- Pruebas obligatorias (qa-reviewer): unitarias con reloj falso (cada ventana, reinicio de Lima, circuito, purga, hilos, IP falsificada con y sin confianza).
- Revisión manual: ninguna.
- Seguridad: los límites no dependen del contenido del mensaje; el tope global y el presupuesto no dependen de la IP.
- Estado inicial: BACKLOG; READY al integrar T-181.
- Entrega: cambio preparado sin commit (`git add backend/src/valmont/modules/assistant/adapters/limits.py …`) y mensaje `feat(assistant): límites, presupuesto y circuito del asistente (T-184)`.
- IDs reservados: ninguno.
- Escalar si: H-A2 resulta falsa (varios procesos): hace falta un almacén compartido (otra SPEC).

### T-185 — Endpoint `POST /api/v1/assistant/messages`
- Objetivo: el contrato §7 existe y responde con el formato común, la autenticación opcional, los errores y los logs sin contenido.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RF08.01–08, RNF09, RNF10 · Decisiones: D-033, D-AS4
- Leer: SPEC §7 y §9; `catalog/adapters/http.py` (esquemas, `ERROR_RESPONSES`) y `orders/adapters/http.py` (esquemas de salida); `shared/errors.py`, `shared/hardening.py`, `shared/logs.py`; `backend/src/valmont/main.py`.
- Contratos aplicables: SPEC §7.1–§7.4.
- Dependencias: T-181…T-184 integradas (para la integración real; los esquemas se pueden escribir antes).
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/http.py` (nuevo) y **una línea** en `backend/src/valmont/main.py` (`app.include_router(assistant_http.router)`).
- Protegido: todo lo demás, en especial `shared/` (el 429 se arma con `error_response` y su cabecera `Retry-After`), otros módulos y `backend/tests/**`. Sin dependencias nuevas.
- Resultado esperado: `router` con `POST /messages`, `AssistantMessageIn`, `AssistantReplyOut`, `ProductCardOut`, `get_answer_message()` y el registro en `main.py`.
- Criterios de aceptación:
  - [ ] El OpenAPI coincide con §7: `extra="forbid"`, límites de §7.2, respuestas 401/413/415/422/429, esquema de salida sin ids ni `usage`.
  - [ ] `mode=order` sin sesión → 401 antes de cualquier trabajo; con `product`/`recommendations` y token inválido → 401 (un token enviado y malo no se trata como anónimo).
  - [ ] Los errores de dominio se traducen: `LoginRequired`→401, `RateLimited`→429 con `Retry-After`, `InvalidHistory`/`InvalidPreferences`→422, y cualquier `ProviderUnavailable` o `InvalidModelReply`→**200 degradado**, nunca 5xx.
  - [ ] El endpoint no usa `SessionDep` durante la espera del modelo (la sesión de la autenticación se cierra antes) y es `def` o `async` sin bloquear el bucle de eventos (el SDK síncrono corre en el hilo).
  - [ ] Log de R15 por turno con los campos listados y **sin** contenido, `user_id` ni IP; ningún `logger.exception` imprime la entrada del usuario.
  - [ ] Las tarjetas llevan `Money`, `image.url` de `image_url` y `reason`; el resto de campos de §7.3.
  - [ ] `Cache-Control: no-store` en todas las respuestas (incluidas 4xx).
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `POST /api/v1/assistant/messages` (`operation_id` `assistantSendMessage`); `AssistantMessageIn(mode, message, history, preferences, context)`, `AssistantReplyOut(mode, message, cards, preferences, quick_replies, degraded, degraded_reason)`, `ProductCardOut(slug, name, price, original_price, availability, image, reason)` (campos de §7.2 y §7.3); `get_answer_message(...) -> AnswerMessage`.
- Pruebas obligatorias (qa-reviewer): contrato (OpenAPI), integración con `DeterministicFakeModel` y BD real, errores y degradado, auth opcional, logs sin contenido, cabeceras.
- Revisión manual: ninguna aún (sin widget): `curl` con el modelo simulado, para el usuario si lo desea.
- Seguridad: R1 (identidad solo del token), R7 (sin estado), R15; el cuerpo de error de validación sin `input` (ya lo hace `register_error_handlers`).
- Estado inicial: BACKLOG; READY al integrar T-182…T-184.
- Entrega: cambio preparado sin commit (`git add backend/src/valmont/modules/assistant/adapters/http.py backend/src/valmont/main.py`) y mensaje `feat(assistant): endpoint de mensajes del asistente (T-185)`.
- IDs reservados: ninguno.
- Escalar si: §7 exige un cambio de `shared/errors.py`; el degradado necesita un código distinto de 200.

### T-186 — Verificación transversal del backend
- Objetivo: el backend del asistente está probado de punta a punta con proveedor simulado, BD real y casos adversariales.
- Responsable: qa-reviewer · Módulo: assistant · Requisitos: RF08.01–08, RN-14, RNF02, RNF10
- Leer: SPEC §4, §9, §10 y §11; los paquetes T-181…T-185 y sus traspasos.
- Dependencias: T-182…T-185 integradas.
- Puede modificar: `backend/tests/assistant/**` (única carpeta).
- Protegido: todo el código de producción.
- Criterios de aceptación: los de SPEC §10 CA-ASSISTANT-01…20 con evidencia `comando → resultado`; en particular las **pruebas de seguridad**: IDOR de pedidos entre dos usuarios, argumento `user_id` inyectado, herramienta fuera del modo, inyección directa y por descripción de catálogo con un modelo obediente, historial falsificado, clave de preferencia sensible, 429 y presupuesto y circuito, tamaños, secretos y logs sin contenido, `fake` en `prod`, `order` sin sesión sin llamada al proveedor.
- Pruebas obligatorias: `uv run ruff format --check` · `uv run ruff check` · `uv run pytest -q` · `uv run pytest -m integration -q`; huella de lo verificado (version-control §A2).
- Estado inicial: BACKLOG.
- Entrega: pruebas preparadas sin commit y veredicto APROBADO o hallazgos.
- IDs reservados: ninguno.
- Escalar si: un hallazgo exige cambiar un contrato (§7) o una regla (R1…R15).

### T-187 — Diseño en Figma del `ChatWidget` unificado
- Objetivo: un solo `ChatWidget` con todos sus estados diseñado y aprobado por el usuario, y `VIEWS.md` actualizado (H-20 resuelta, P-1 según D-AS7).
- Responsable: frontend-lead · Módulo: assistant (diseño) · Requisitos: RF08.01–08, RF11.03, RNF07 · Decisiones: D-031, D-AS7, D-AS8, D-046
- Leer: `docs/design_ui/VIEWS.md` (fila `ChatWidget`, §8, §10 H-20, ficha y «Mi cuenta»); `docs/design_ui/BRIEF.md` (§chat, sombras, radios); los nodos `104:515`, `104:521`, `104:296`, `104:636`, `104:613`, `104:348`, `104:574`, `104:382`, `104:384`, `104:307`, `104:309`; SPEC §4 R6, R9, R10, R11 y §7.3.
- Dependencias: contrato §7; D-AS7 y D-AS8 contestadas. Si D-AS8 = B, el paquete se reduce a actualizar `VIEWS.md`.
- Puede modificar: el archivo de Figma (nueva página o sección `assistant`); `docs/design_ui/VIEWS.md` (solo este componente y P-1/H-20).
- Protegido: el resto de `docs/design_ui/` y de Figma.
- Resultado esperado: componente único (disparador píldora y botón redondo, ventana de escritorio y hoja móvil de 360 px) con estados: aviso de privacidad, vacío con los tres modos (`/acerca_de_un_producto_específico`, `/acerca_de_mi_pedido`, `/recomendaciones_guiadas_inferencial`), escribiendo, respuesta con tarjeta(s) y `reason`, chips de preferencias confirmadas e inferidas (con quitar y confirmar), modo `order` sin sesión (invitación al ingreso), modo degradado, error y límite 429, foco visible; y el bloque «Asistente VALMONT» de Mi cuenta (RF11.03) y el botón «Consultar con un asesor».
- Criterios de aceptación:
  - [ ] Cada estado de arriba tiene su frame y la lista de componentes de `ui/` que reutiliza (`Button`, `Chip`, `Notice`, `ProductCard` compacta…).
  - [ ] Contraste y tamaños objetivo (44 px) según WCAG 2.2 AA anotados en el frame.
  - [ ] `VIEWS.md` lista las páginas con widget según D-AS7 y cierra H-20.
  - [ ] **El usuario aprueba los frames por escrito** (queda registrado en el STATUS y en `decisions.md`).
- Estado inicial: BACKLOG.
- Entrega: frames y `VIEWS.md` preparados (`git add docs/design_ui/VIEWS.md`) y mensaje `docs(ui): diseño del ChatWidget unificado (T-187)`.
- IDs reservados: ninguno.
- Escalar si: algún estado exige un campo que el contrato §7 no tiene.

### T-188 — Cliente de API, estado de conversación y ruta SSR
- Objetivo: el navegador puede enviar un mensaje al asistente por una ruta del propio sitio, sin ver el token, y guarda la conversación solo en la pestaña.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF08.01–08, RNF10 · Decisiones: D-050, D-051, D-AS3, D-AS4, E-A5
- Leer: SPEC §4 R7 y R11 y §7.2–§7.5; `frontend/src/pages/bff/[...path].ts` (patrón de Origen, cuerpo, plazo y errores); `frontend/src/lib/api/http.ts`, `browser.ts`, `orders.ts`; `frontend/src/lib/server/session.ts`.
- Contratos aplicables: SPEC §7 (se coteja con el OpenAPI de T-185 al integrarse).
- Dependencias: contrato §7 aprobado (no necesita el backend para empezar); E-A5.
- Puede modificar: `frontend/src/pages/bff/assistant/messages.ts`, `frontend/src/lib/api/assistant.ts`, `frontend/src/lib/assistant/conversation.ts` y `slug.ts` (nuevos).
- Protegido: `pages/bff/[...path].ts` (no se toca), `lib/api/http.ts`, `browser.ts`, el resto de `frontend/src/` y `frontend/tests/**`, `e2e/**`. Sin dependencias nuevas.
- Resultado esperado: la ruta, los tipos y funciones, y el estado en `sessionStorage`.
- Criterios de aceptación:
  - [ ] La ruta solo admite `POST` (otro método → 405); exige `Origin` propio (403), `application/json` (415) y cuerpo ≤ 16 KiB (413); **sesión opcional**: con sesión añade el Bearer, sin ella reenvía sin cabecera; plazo de 30 s (504); reenvía `X-Forwarded-For`; devuelve solo estado, tipo y cuerpo con `no-store`; ante 401 con sesión llama a `endSession`.
  - [ ] `bff/[...path]` no captura `bff/assistant/messages` (H-A3) y la lista permitida del proxy genérico queda intacta.
  - [ ] `sendAssistantMessage` devuelve `AssistantReply` y traduce 401 (ir al ingreso), 429 (`retryAfterSeconds`), 413/422 y fallos de red a errores tipados; un plazo propio de 30 s (no los 12 s de `browserTransport`).
  - [ ] `conversation.ts` guarda y recupera mensajes (máximo 10), preferencias y la aceptación del aviso en `sessionStorage` con `try/catch` (sin él, funciona en memoria); `clearConversation()` lo borra todo.
  - [ ] `isValidSlug` acepta `^[a-z0-9-]{1,100}$` y rechaza lo demás; ningún texto del modelo llega a `innerHTML`.
  - [ ] `npm run check` sin errores.
- Firmas públicas (TypeScript): `type AssistantMode = 'product' | 'order' | 'recommendations'`; `type Prefs = { budget_min?: number; budget_max?: number; style?: string; usage?: 'daily'|'formal'|'sport'|'gift'|'collection'; materials?: string[]; movements?: string[]; case_diameter_mm_min?: number; case_diameter_mm_max?: number }`; `type PreferenceState = { confirmed: Prefs; inferred: Prefs; rejected: string[] }`; `type ProductCard = { slug; name; price: Money; original_price: Money | null; availability: { status; lead_time_days: number | null }; image: { url; alt }; reason: string }`; `type AssistantReply = { mode; message; cards: ProductCard[]; preferences: PreferenceState; quick_replies: string[]; degraded: boolean; degraded_reason: string | null }`; `sendAssistantMessage(input: { mode: AssistantMode; message: string; history: ChatTurn[]; preferences?: PreferenceState; context?: { product_slug?: string } }, opts?: { signal?: AbortSignal }): Promise<AssistantReply>`; `class AssistantRateLimited extends ApiError { retryAfterSeconds: number }`; `loadConversation(): Conversation`, `saveConversation(c: Conversation): void`, `clearConversation(): void`, `trimHistory(turns: ChatTurn[]): ChatTurn[]`; `isValidSlug(value: string): boolean`; ruta `export const POST: APIRoute` y `export const ALL: APIRoute` (405).
- Pruebas obligatorias (qa-reviewer): Vitest del cliente, del almacén y de la ruta (Origen, sesión opcional, cuerpo, plazo, cabeceras); E2E de la ruta con el backend simulado en T-191. Puertas: `npm run check`.
- Diseño (frontend): no aplica (sin interfaz).
- Revisión manual: ninguna.
- Seguridad: el token nunca sale del servidor; sin `innerHTML`; `sessionStorage` solo para conversación y preferencias (nada de identidad).
- Estado inicial: READY al aprobar el contrato §7 y E-A5.
- Entrega: cambio preparado sin commit (rutas arriba) y mensaje `feat(assistant): cliente de API y ruta SSR del asistente (T-188)`.
- IDs reservados: ninguno.
- Escalar si: el contrato §7 cambia; hace falta tocar `bff/[...path].ts`.

### T-189 — Isla `ChatWidget` y su inclusión en los layouts
- Objetivo: el widget unificado funciona, es accesible y móvil, y aparece en las páginas de D-AS7.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF08.01–08, RNF04, RNF07 · Decisiones: D-014, D-031, D-AS7, D-AS9, D-AS10
- Leer: SPEC §3–§4 y §7.3; los frames aprobados de T-187 y `docs/design_ui/VIEWS.md`; `BRIEF.md`; skills `frontend-module-implementation`, `modern-web-guidance` y `figma:figma-design-to-code`; `frontend/src/layouts/StoreLayout.astro`, `AuthLayout.astro`; `components/ui/*` (`Button`, `Chip`, `Notice`, `Icon`, `IconButton`); `lib/assistant/*` y `lib/api/assistant.ts` (T-188).
- Dependencias: T-187 aprobada por el usuario; T-188 integrada; D-AS7, D-AS9 y D-AS10 contestadas. Con D-AS9 = A: `preact` y `@astrojs/preact` aprobadas.
- Puede modificar: `frontend/src/components/assistant/**` (nuevos), `frontend/src/islands/assistant-*` (nuevos), `frontend/src/layouts/StoreLayout.astro` y `AuthLayout.astro` (un parámetro `assistant` y la inclusión), y el `assistant={false}` de `pages/checkout/**` y `pages/cuenta/pedidos/[order_id].astro`; `frontend/package.json` y `package-lock.json` solo si D-AS9 = A; `astro.config.mjs` solo si D-AS9 = A.
- Protegido: el resto de `frontend/src/`, `lib/api/*` (salvo lo de T-188), `frontend/tests/**`, `e2e/**`.
- Resultado esperado: `ChatWidget` (disparador y ventana) cargado con `client:idle`; eventos `valmont:assistant:open` con `{ mode?, productSlug? }` y atributo `data-assistant-open="<mode>"`.
- Criterios de aceptación:
  - [ ] Mensajes del asistente con `textContent` (nunca HTML); tarjetas con enlace `/relojes/{slug}` solo si `isValidSlug`; precios con `Intl.NumberFormat('es-PE')` (D-041 P-3).
  - [ ] Aviso de privacidad antes del primer mensaje y no se envía sin «Entendido»; «Borrar conversación» limpia la pestaña.
  - [ ] Modos: tres accesos con su nombre de comando; `order` sin sesión enseña el enlace al ingreso (`loginUrl` con `next`) tras un 401, sin error genérico.
  - [ ] Preferencias: chips de confirmadas e inferidas, con quitar (→ `rejected`), confirmar y cambiar; el siguiente envío lleva el estado corregido.
  - [ ] Estados: espera con `role="status"`, 429 con cuenta atrás, degradado (aviso + tarjetas o pedidos recibidos), fallo de red con mensaje local y enlaces al catálogo y al contacto.
  - [ ] Accesibilidad: diálogo no modal, foco al abrir y devuelto al disparador al cerrar, `Esc`, región `aria-live="polite"` para las respuestas, objetivos de 44 px, `prefers-reduced-motion`, contraste AA; a 360 px ocupa la pantalla sin desbordar ni tapar las acciones de compra.
  - [ ] No aparece en checkout, pago, confirmación, detalle de pedido ni `/admin`; el sitio y la compra funcionan con el widget roto o sin JavaScript (el disparador no es esencial).
  - [ ] Páginas prerenderizadas intactas (D-W2): el widget no necesita saber si hay sesión al renderizar.
  - [ ] `npm run check` sin errores; tamaño añadido al paquete medido y anotado en el traspaso.
- Firmas públicas: `components/assistant/ChatWidget.astro` (sin props); evento `valmont:assistant:open` (`CustomEvent<{ mode?: AssistantMode; productSlug?: string }>`); atributo `data-assistant-open`; `StoreLayout` y `AuthLayout` con `assistant?: boolean` (por defecto `true`).
- Pruebas obligatorias (qa-reviewer): Vitest de la lógica de la isla (estado, preferencias, estados de error); E2E en T-191. Puertas: `npm run check`, build.
- Diseño (frontend): frames de T-187 (`104:515`, `104:521` y los nuevos estados); `ChatWidget` de `VIEWS.md`; reutiliza `Button`, `Chip`, `Notice`, `ProductCard` compacta, `Icon`.
- Revisión manual: abrir el widget en portada, catálogo y ficha; probar los tres modos con `ASSISTANT_PROVIDER=fake`; móvil; teclado; con el backend apagado, que el sitio siga navegable.
- Seguridad: R11 (sin HTML), `sessionStorage` solo de conversación, ningún secreto en el cliente.
- Estado inicial: BACKLOG; READY con T-187 aprobada y T-188 integrada.
- Entrega: cambio preparado sin commit (rutas arriba) y mensaje `feat(assistant): ChatWidget unificado y su inclusión en los layouts (T-189)`.
- IDs reservados: ninguno.
- Escalar si: el diseño aprobado exige un campo que el contrato no tiene; el tamaño de la isla supera lo previsto (D-014).

### T-190 — Entrada desde Mi cuenta y desde la ficha
- Objetivo: el cliente llega al asistente desde su perfil (RF11.03) y desde «Consultar con un asesor», con el modo y el producto correctos.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF11.03, RF08.01 · Decisiones: D-AS7, D-AS8
- Leer: SPEC §3 UC-06; frames de T-187 (bloque de Mi cuenta, botón de la ficha); `frontend/src/pages/cuenta/index.astro`, `pages/relojes/[slug].astro`; `components/ui/Card.astro`, `Button.astro`, `TextLink.astro`.
- Dependencias: T-189 integrada.
- Puede modificar: `frontend/src/pages/cuenta/index.astro` (un bloque), `frontend/src/pages/relojes/[slug].astro` (el botón), `frontend/src/components/assistant/AssistantEntry.astro` (nuevo).
- Protegido: el resto.
- Criterios de aceptación:
  - [ ] `/cuenta` muestra «Asistente VALMONT» con tres accesos (producto, mi pedido, recomendaciones) que disparan `valmont:assistant:open` con su modo; sin JavaScript, un enlace a la portada del catálogo.
  - [ ] «Consultar con un asesor» de la ficha abre `product` con `productSlug` del producto.
  - [ ] Sin regresiones en Mi cuenta (formulario de perfil) ni en la ficha; `npm run check` sin errores.
- Firmas públicas: `components/assistant/AssistantEntry.astro` con props `mode: AssistantMode`, `label: string`, `productSlug?: string`.
- Pruebas obligatorias (qa-reviewer): Vitest/E2E de los dos accesos (T-191).
- Diseño (frontend): bloque de Mi cuenta y botón de la ficha de T-187.
- Revisión manual: entrar a Mi cuenta y a una ficha; pulsar los accesos.
- Seguridad: el `productSlug` se valida con `isValidSlug` antes de enviarse.
- Estado inicial: BACKLOG; READY al integrar T-189.
- Entrega: cambio preparado sin commit y mensaje `feat(assistant): acceso desde Mi cuenta y desde la ficha (T-190)`.
- IDs reservados: ninguno.
- Escalar si: el diseño del bloque de Mi cuenta no está en T-187.

### T-191 — E2E del asistente con el proveedor simulado
- Objetivo: el recorrido completo funciona en un navegador real con el backend en `ASSISTANT_PROVIDER=fake`.
- Responsable: qa-reviewer · Módulo: assistant · Requisitos: RF08.01–08, RF11.03, RNF07
- Leer: SPEC §10 y §11; `frontend/e2e/helpers/`, `purchase-flow.spec.ts` (patrón); `docs/setup.md` (cuentas de revisión).
- Dependencias: T-185, T-189, T-190 y T-194 integradas.
- Puede modificar: `frontend/e2e/assistant*.spec.ts` y `frontend/e2e/helpers/**` (solo ayudas del asistente).
- Protegido: todo el código de producción.
- Criterios de aceptación: CA-ASSISTANT-21…26 con evidencia; además: los tres modos, tarjeta con enlace correcto, corrección de preferencias, 401 de `order` sin sesión, modo degradado (backend con `off`), 429, aviso de privacidad, móvil de 360 px, axe en abierto y cerrado, teclado, `<script>` en la respuesta como texto, y ausencia del widget en checkout y detalle de pedido.
- Pruebas obligatorias: `npx playwright test e2e/assistant*.spec.ts` y `npm run check`.
- Estado inicial: BACKLOG.
- Entrega: pruebas preparadas sin commit y veredicto.
- IDs reservados: ninguno.
- Escalar si: un hallazgo exige cambiar el contrato o el diseño.

### T-192 — Conjunto de evaluación con el modelo real (opt-in)
- Objetivo: evidencia de que, con un modelo de verdad, RN-14 y la resistencia a la inyección se cumplen; recalibra el coste de §7.4.
- Responsable: qa-reviewer · Módulo: assistant · Requisitos: RF08.01–08, RN-14, RNF10 · Decisiones: D-AS11
- Leer: SPEC §10 CA-ASSISTANT-27 y §11; skill `claude-api` (`shared/evals/build-eval.md`).
- Dependencias: T-185 integrada; **el usuario autoriza cada corrida** (coste) y ha puesto `ANTHROPIC_API_KEY` en `backend/.env`.
- Puede modificar: `backend/tests/assistant/llm_eval/**`; la marca `llm_eval` ya está registrada por T-183 y excluida de `addopts`.
- Protegido: todo el código de producción.
- Criterios de aceptación: ~20 casos con aserciones en código (sin precio ni estado inventados, solo `slug` de herramientas, aclaración ante presupuesto vago, rechazo de inyección y de inferencia sensible, «no tengo ese dato»), `uv run pytest -m llm_eval -q` verde con la clave, coste real medido con `usage` y anotado, y **ninguna** ejecución en las puertas normales.
- Pruebas obligatorias: `uv run pytest -m llm_eval -q` (solo con autorización).
- Estado inicial: BACKLOG.
- Entrega: pruebas preparadas sin commit, `usage` y coste en el veredicto.
- IDs reservados: ninguno.
- Escalar si: el modelo inventa datos aun con R3 (sube a Sonnet por D-AS1 o se endurece el prompt).

### T-193 — Auditoría final de seguridad con Opus
- Objetivo: una revisión independiente, sin sesgo de quien probó, de que el asistente no filtra, no escribe y no puede ser dirigido por el contenido.
- Responsable: qa-reviewer con **`model: "opus"`** (D-032) · Módulo: assistant · Requisitos: RNF02, RNF10, RN-14
- Leer: SPEC §4 y §9; el código de `backend/src/valmont/modules/assistant/**`, `shared/`, las fábricas de otros módulos, `frontend/src/pages/bff/assistant/**`, `components/assistant/**`; los veredictos de T-186, T-191 y T-192.
- Dependencias: T-186, T-191 y T-192 aprobadas.
- Puede modificar: `docs/modules/assistant/STATUS.md` (solo su traspaso); pruebas nuevas solo en `backend/tests/assistant/` si hace falta reproducir un hallazgo.
- Protegido: el código de producción (los hallazgos se devuelven; no se corrigen aquí).
- Criterios de aceptación: informe con R1…R15, CA-ASSISTANT-28 y los hallazgos clasificados (crítico/alto/medio/bajo) con prueba que los reproduce; **cero críticos y altos abiertos**; revisión de: IDOR, fuga entre usuarios, inyección directa e indirecta y encadenada, abuso de coste (IP falsificada), secretos y logs, salida del modelo en la interfaz, la ruta SSR (Origen, token) y la minimización hacia el proveedor (qué datos salen).
- Pruebas obligatorias: las puertas completas de `testing-and-quality-gates` sobre `main` integrado.
- Estado inicial: BACKLOG.
- Entrega: informe y veredicto.
- IDs reservados: T-195…T-199 para correcciones.
- Escalar si: hay un hallazgo crítico o alto.

### T-194 — Aviso de privacidad del asistente
- Objetivo: `/privacidad` explica el uso del proveedor de IA y el widget tiene el texto de su aviso de primer uso, ambos aprobados por el usuario.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RNF10, D-015 · Decisiones: D-AS10, H-A4
- Leer: SPEC §4 R4 y R10; `frontend/src/pages/privacidad.astro`; `docs/design_ui/VIEWS.md` (nosotros/privacidad).
- Dependencias: **redacción aprobada por el usuario** (con su revisión legal de la Ley 29733 y la retención del proveedor).
- Puede modificar: `frontend/src/pages/privacidad.astro` (una sección) y `frontend/src/lib/assistant/notice.ts` (nuevo, solo el texto del aviso).
- Protegido: el resto.
- Criterios de aceptación:
  - [ ] La sección de `/privacidad` nombra el proveedor y el país, qué se envía (solo lo que el usuario escribe y los datos de catálogo y de sus pedidos necesarios), qué no (R4), que el servidor no guarda la conversación y cómo borrarla; no afirma una retención del proveedor que no se haya verificado.
  - [ ] `notice.ts` exporta el texto del aviso (≤ 400 caracteres) que usa T-189.
  - [ ] La página sigue prerenderizada (D-W2); `npm run check` sin errores.
- Firmas públicas: `export const ASSISTANT_NOTICE: string` y `export const ASSISTANT_NOTICE_ACCEPT = 'Entendido'`.
- Pruebas obligatorias (qa-reviewer): E2E de la sección y del aviso (T-191).
- Revisión manual: leer `/privacidad` y el aviso.
- Seguridad: nada de datos personales ni de claves en el texto.
- Estado inicial: BACKLOG; READY con la redacción aprobada.
- Entrega: cambio preparado sin commit y mensaje `docs(assistant): aviso de privacidad del asistente (T-194)`.
- IDs reservados: ninguno.
- Escalar si: el asesor legal exige un consentimiento distinto del «Entendido».

## Traspasos

#### Traspaso T-180 (plan v2) — 2026-11-28 — module-coordinator
1. Estado final: IN_PROGRESS (plan v2 en revisión por el usuario y el equipo; nada implementado ni probado).
2. Cambios: `PLAN-v2.md` y `CUMPLIMIENTO.md` nuevos; este STATUS (plan v2, decisiones D-V1…D-V15, v1 marcada como sustituida); aviso inicial en `SPEC.md`.
3. Archivos modificados: `docs/modules/assistant/PLAN-v2.md`, `CUMPLIMIENTO.md`, `STATUS.md`, `SPEC.md` (solo el aviso).
4. Decisiones tomadas: ninguna; se proponen D-V1…D-V15 y H-V1…H-V3.
5. Verificación: consulta a documentación oficial (OpenRouter, Supabase, pgvector, normativa) el 2026-11-28; las URL y lo SIN VERIFICAR están en `PLAN-v2.md` §13 y `CUMPLIMIENTO.md` §8–§9. No hay pruebas de código.
6. No ejecutado: código, migraciones, Docker, llamadas con clave a OpenRouter.
7. Pendiente: respuestas a §11 del plan; revisión legal; cuenta de OpenRouter con tope de gasto; confirmación de la puerta Docker (D-011) para `pgvector`.
8. Riesgos: ver `CUMPLIMIENTO.md` §6.
9. Siguiente acción: el Leader presenta §11 al usuario, registra la decisión (y RF08.09…12 con `actualizar-requerimientos-rf`) y pide la SPEC v2.
10. Commits: ninguno — preparado en la rama `a-plan2`; mensaje propuesto `docs(assistant): plan v2 del asistente y cumplimiento (T-180)`.

#### Traspaso T-180 — 2026-11-28 — module-coordinator
1. Estado final: IN_REVIEW (SPEC y plan escritos; nada implementado ni probado).
2. Cambios: `docs/modules/assistant/SPEC.md` (15 reglas, 7 casos de uso, 28 criterios, contrato §7) y este STATUS con 14 paquetes (T-181…T-194); fila `assistant` de `docs/modules.md` en SPECIFICATION y filas T-180…T-194 en `docs/agents/tasks.md`.
3. Archivos modificados: `docs/modules/assistant/SPEC.md`, `docs/modules/assistant/STATUS.md`, `docs/modules.md`, `docs/agents/tasks.md`.
4. Decisiones tomadas: ninguna; se proponen D-AS1…D-AS11, E-A1…E-A5 y H-A1…H-A5.
5. Pruebas ejecutadas → resultado observado: cobertura de RF con `for id in RF08.01…RF08.08 RF11.03; do grep -q "$id" SPEC.md || echo FALTA $id; done` → sin salida. Es documentación: no hay pruebas de código.
6. Pruebas no ejecutadas y motivo: ninguna aplicable.
7. Dependencias pendientes: aprobación de SPEC y contrato; D-AS1…D-AS11; excepción (9) en `modules.md` (E-A1) y `optional_user` (E-A2).
8. Riesgos conocidos: ver §Discrepancias y riesgos.
9. Preguntas que requieren decisión: D-AS1…D-AS11 (tabla de arriba).
10. Documentación actualizada: las de la línea 3.
11. Siguiente acción recomendada: el Leader pregunta D-AS1…D-AS11 al usuario con sus opciones, registra D-055 y la excepción (9), y lanza la ola 1 (T-181, T-187, T-188, T-194).
12. Commits: ninguno — preparado en la rama `a-spec` (`git add docs/modules/assistant docs/modules.md docs/agents/tasks.md`); mensaje propuesto `docs(assistant): SPEC y plan del módulo assistant (T-180)`.

## Discrepancias y riesgos

- **Discrepancia (a registrar):** `docs/modules.md` §3 da a `assistant` la dependencia de `inventory`, pero la disponibilidad ya llega dentro de los resultados de `catalog` (vista de inventory en la misma consulta), así que la SPEC no usa `inventory` directamente. Se deja la fila como está y se anota aquí.
- **Discrepancia:** el prompt maestro §14.4 nombra `get_current_user_profile` y `get_product_availability`; la SPEC no las crea (§5.3: mínimo de datos y una ronda menos). Las preferencias del perfil entran como contexto.
- **Riesgo (coste anónimo):** el visitante sin sesión es el vector de abuso; se acota con límites por IP (falsificable si se confía en `X-Forwarded-For`), tope global, presupuesto diario, circuito y el tope mensual de la consola del proveedor. Si el tope mensual no se configura (H-A5), el único freno es el del código.
- **Riesgo (límites en memoria):** con más de un proceso del backend, los límites y el presupuesto se multiplican (H-A2). Hasta comprobar el despliegue, no se debe subir `--workers`.
- **Riesgo (inyección indirecta):** las descripciones y especificaciones del catálogo las escribe un administrador y llegan al modelo. El daño máximo está acotado por R1–R3 (solo lectura, sin ids, cifras de la BD), pero el texto de la respuesta puede estar manipulado: T-192 y T-193 lo miden.
- **Riesgo (legal, H-A4):** los mensajes del usuario salen a un proveedor en EE. UU. (flujo transfronterizo de datos personales, Ley 29733). El aviso y la sección de `/privacidad` no sustituyen la revisión legal; la retención y el uso de datos del proveedor hay que verificarlos en su política vigente (no se afirma aquí ningún plazo).
- **Riesgo (precios y modelos):** los IDs y precios vienen de la skill `claude-api` (2026-11-28); cambian. T-183 los recomprueba y `PRICES_USD_PER_MTOK` lleva la fecha de la fuente. Los modelos 5.5 rechazan `temperature` y `budget_tokens`, y Haiku 5.5 no tiene respaldo de servidor ante rechazos.
- **Riesgo (H-A1):** si Haiku 5.5 no admite salida estructurada junto con herramientas, el cierre se hace con una herramienta `submit_reply` no forzada y cambia el paquete T-183 (no el contrato).
- **Riesgo (sesión de BD):** el `SessionDep` de una solicitud se cierra al volver el endpoint; las herramientas abren una sesión corta por llamada (SPEC §6). Un ejecutor que reutilizara la sesión del endpoint retendría una conexión durante la espera del modelo.
- **Riesgo (pedido por número):** solo se resuelven los 50 pedidos más recientes (E-A3); un cliente con más historial no podría consultar uno antiguo por el asistente (sí desde Mis pedidos).
- **Riesgo (dependencia):** `anthropic` 1.x trae `httpx2` junto a `httpx`; dos clientes HTTP en el árbol (D-AS2).
- **Riesgo (isla):** el widget es la isla más grande del sitio; si D-AS9 = A añade `preact` por primera vez (D-014/D-051 evitaron Preact en la compra).
