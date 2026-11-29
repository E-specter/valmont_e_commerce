# assistant — Estado
> Fase: 6 · Estado del módulo: DONE (SPEC v2 aplicada, v2.2 en `95d8b50`; T-181…T-205 integradas; auditoría final con Opus T-193 APROBADA y correcciones en T-204) · Última actualización: 2026-11-29 claude-leader (T-206)

## Plan (v2 definitiva, D-055 y D-056)

> La SPEC v2 ([SPEC.md](SPEC.md)) sustituye a la v1 y al plan v2 donde se contradicen; las partes de embeddings y `pgvector` de [PLAN-v2.md](PLAN-v2.md) están **descartadas** (D-056.3). Cumplimiento y riesgos legales: [CUMPLIMIENTO.md](CUMPLIMIENTO.md). Ningún paquete arranca hasta que el Leader apruebe la SPEC y backend-lead y frontend-lead aprueben el contrato §7.

| ID | Título | Rol | Depende de | Estado |
|---|---|---|---|---|
| T-180 | SPEC v2 definitiva y paquetes | module-coordinator | D-055, D-056 | DONE (7cf1e1c; SPEC v2.2 en 95d8b50) |
| T-181 | Dominio y agente: modos, rol estricto, gustos, `submit_reply`, puertos, `AnswerMessage`, `MemoryService` | backend-dev + qa | aprobación de la SPEC | DONE (5adc32a) |
| T-182 | Herramientas de lectura, tarjetas, degradado, guía de cuidado (cargador) y fábricas de catalog y orders | backend-dev + qa | T-181 | DONE (c988672) |
| T-183 | Cliente OpenRouter con `httpx` (ZDR, respaldo, coste), modelo simulado, configuración y secretos | backend-dev + qa | T-181 | DONE (8365a8d) |
| T-184 | Límites por usuario y globales (memoria) y circuito | backend-dev + qa | T-181 | DONE (df09cc7) |
| T-185 | Endpoints `/api/v1/assistant/*` y cableado | backend-dev + qa | T-181…T-184, T-197 | DONE (668d673) |
| T-186 | Verificación transversal del backend (seguridad, memoria, ZDR) | qa-reviewer | T-182…T-185, T-197 | DONE (1ffd497) |
| T-187 | Figma: widget, aviso, botones, «Mis gustos», retomar chat, estados | frontend-lead | contrato §7 | DONE (frames aprobados, D-058) |
| T-188 | Cliente de API, almacén local y ruta SSR `bff/assistant/[...path]` | frontend-dev + qa | contrato §7 | DONE (a0d0884) |
| T-189 | Widget TypeScript sin framework e inclusión en `StoreLayout` | frontend-dev + qa | T-187 aprobada, T-188 | DONE (8ccf57a) |
| T-190 | Entradas desde Mi cuenta y la ficha | frontend-dev + qa | T-189 | DONE (2041ed0) |
| T-191 | E2E con el proveedor simulado | qa-reviewer | T-185, T-189, T-190, T-194, T-198 | DONE (bf0665f) |
| T-192 | Evaluación con el modelo real por OpenRouter (opt-in) | qa-reviewer | T-185; **la clave del usuario** | DONE (6e547be + corrida de confirmación, D-061) |
| T-193 | Auditoría final de seguridad con Opus | qa-reviewer (Opus) | T-186, T-191, T-192 | DONE (3c879e7; APROBADO: 0 críticos, 0 altos) |
| T-194 | Aviso de privacidad y `/privacidad` | frontend-dev + qa | **texto aprobado por el usuario** | DONE (dd1f276; aprobado por el asesor legal, D-066) |
| T-195 | Migración `0015_assistant` (4 tablas, sin extensión) | backend-dev + qa | aprobación de la SPEC | DONE (72ab10c) |
| T-196 | Purga programada: unidades `systemd`, exclusión del respaldo y documentación | backend-dev + qa | T-197; **ficha D-011** | DONE (c56d7c6; el usuario instala el temporizador en el servidor) |
| T-197 | Almacenes SQL (gustos, chat, aviso, presupuesto) y script `purge_assistant` | backend-dev + qa | T-181, T-195 | DONE (72ab10c) |
| T-198 | UI «Mis gustos» y «retomar tu último chat» | frontend-dev + qa | T-189, T-185 (contrato) | DONE (94e73af) |
| T-199 | Cargar el contenido oficial de «Cuidado de mi reloj» | backend-dev (carga) + negocio (texto) | T-182; **el texto del negocio** | DONE (95aae6d; versión 1 firmada por Victor Valmont, Gerente, D-058) |
| T-200 | Pendientes técnicos: lectura única del carrito en el checkout y borrado del historial local del asistente al cerrar sesión | Leader (código) + qa | T-188 | DONE (3ae8018) |
| T-201 | Endpoint de solo lectura de la guía de cuidado para el backoffice (`GET /api/v1/admin/assistant/care-guide`) | backend-dev + qa | T-182 | DONE (a5a32d9) |
| T-202 | Página `/admin/asistente`: guía vigente, versión, aprobación y secciones (solo lectura) | frontend-dev + qa | T-201 (contrato) | DONE (f7166aa) |
| T-204 | Correcciones de la auditoría T-193: M1 (gustos `materials`/`movements` solo con códigos activos del catálogo), M2 (detector de importes `soles`/`PEN`/`US$`/`$` y `VAL` sin guion), B1 (401 antes de analizar el cuerpo), B3 (SPEC con `max_tokens` 2048), B6 (estados en español en el degradado de pedidos), B7 (`SAFE_IMAGE` sin `//host`) | backend-dev + frontend-dev + qa | T-193 | DONE (ed43518) |
| T-205 | Aviso del asistente versión 2: historial local informado (D-062) | frontend + backend + qa | T-193 (B5) | DONE (b6076a9) |
| T-218 | Registro de la aprobación del asesor legal (D-066) | Leader (docs) | T-194, T-205 | DONE |

No queda ningún ID libre en el rango T-180…T-199: una corrección posterior pide un ID nuevo al Leader.

**Olas (rutas disjuntas; D-033: QA y desarrollador reciben el mismo paquete con las firmas cerradas):**

```
Ola 0   T-180 IN_REVIEW → el Leader aprueba la SPEC; backend-lead y frontend-lead aprueban §7
        (usuario: D-N1…D-N4 por defecto; clave de OpenRouter en backend/.env cuando quiera probar con el modelo real; texto de la guía de cuidado)
Ola 1   T-181 ∥ T-195 ∥ T-187 ∥ T-188 ∥ T-194 (borrador)                       ← pueden arrancar ya
Ola 2   T-182 ∥ T-183 ∥ T-184 ∥ T-197 ∥ T-189                                  (T-182…T-184 pueden empezar en la ola 1 con las firmas cerradas, pero se integran tras T-181; T-189 espera a T-187 aprobada y a T-188)
Ola 3   T-185 ∥ T-196* ∥ T-190 ∥ T-198                                          (*T-196 espera a la ficha D-011 confirmada)
Ola 4   T-186 ∥ T-191
Ola 5   T-192 (clave) ∥ T-199 (contenido)
Ola 6   T-193 (Opus)
```

**Un archivo, un dueño:** `main.py` solo T-185 · `shared/config.py`, `backend/.env.example` y la tabla de variables de `docs/setup.md` solo T-183 · la migración solo T-195 · `deploy/` y la sección de purga de `docs/setup.md` solo T-196 · `content/care_guide.es.json` lo crea T-182 y lo llena T-199 · `StoreLayout.astro` solo T-189 · `ChatWidget.astro`: T-189 lo crea y T-198 añade una línea de inclusión · `privacidad.astro` y `notice.ts` solo T-194 · `VIEWS.md` solo T-187 · `frontend/src/pages/cuenta/index.astro` y `relojes/[slug].astro` solo T-190.

### Qué puede arrancar ya, qué espera y qué está bloqueado

| Arranca ya (ola 1) | Espera | BLOCKED |
|---|---|---|
| T-181, T-195, T-187, T-188, T-194 (borrador) | T-182, T-183, T-184, T-197 (tras T-181/T-195); T-189 (tras T-187 aprobada); T-185, T-190, T-198; T-196 (ficha D-011); T-186, T-191; T-193 | **T-192** (por la clave `OPENROUTER_API_KEY` en `backend/.env` con tope de gasto, la pone el usuario) · **T-199** (por el contenido: texto oficial de la guía de cuidado del negocio) · texto final de **T-194** (aprobación del usuario y su asesor) · **T-187→T-189** (aprobación escrita de los frames) |

## Decisiones

### Para el usuario (la recomendación se adopta si no hay objeción; detalle en SPEC §14.1)

| ID | Decide | Pregunta | Recomendada |
|---|---|---|---|
| D-N1 | Usuario | ¿Dónde vive y cómo se carga la guía oficial de cuidado? | Archivo JSON versionado en el repo, texto del negocio, carga por commit revisado (alternativa: tabla + pantalla de administración) |
| D-N2 | Usuario + asesor | ¿La evidencia del aviso se borra con la cuenta? | Sí, cascada (alternativa: conservarla anonimizada N años) |
| D-N3 | Usuario | ¿El rol de relojería permite explicar términos generales del rubro en breve? | Sí, sin afirmar nada de un producto Valmont que no venga de las herramientas |
| D-N4 | Usuario | ¿Botón extra «Ayúdame a elegir» (inicia RF08.03)? | Sí |

**Respondidas por el usuario (D-057):** D-N1 = A, D-N2 = A, D-N3 = A y D-N4 = A ampliada a comparar (SPEC v2.1: R20, E-A6…E-A8).

### Técnicas adoptadas (Leader y líderes pueden objetar; SPEC §14.2)

E-A1 (fábricas `build_*` de catalog y orders; **la de identity ya no hace falta**) · E-A2 (`optional_user` desaparece) · E-A3 (pedido por número entre los 50 más recientes) · E-A4 (configuración en `shared/config.py`) · E-A5 (ruta SSR propia con lista cerrada) · E-A6 (no se importan las preferencias de `identity`) · E-A7 (cuidado y gustos no son modos nuevos: RN-12 sigue) · E-A8 (cierre del turno con `submit_reply`) · E-A9 (el servidor impone el aviso y su versión) · E-A10 (`style` de vocabulario cerrado; la evidencia no vuelve al modelo).

### Hipótesis con plan B (SPEC §14.3)

H-V1 (herramientas + `json_schema`; ya es el plan B) · H-V2 (cambio de modelo entre rondas) · H-V4 (endpoint ZDR para Haiku y Sonnet) · H-V5 (campos de coste y caché) · H-V6 (unidad de `max_price`) · H-R1 (detector de cuidado) · H-R2 (clasificación de rol) · H-A2 (un solo proceso) · H-A3 (prioridad de la ruta SSR).

---

## Paquetes de tarea

### Campos comunes a todos los paquetes

> El Leader los copia al enviar el paquete (`PROTOCOL.md` §3: el subagente no ve esta conversación).

- **Estado de la autoridad:** SPEC v2 + D-055 + D-056. Si el código o un documento discrepa, se registra y se escala; no se resuelve en silencio.
- **Protegido siempre** (salvo lo que el paquete permita): `backend/tests/**`, `frontend/tests/**`, `frontend/e2e/**` (solo QA), `backend/src/valmont/main.py` (solo T-185), `backend/src/valmont/shared/**` (solo T-183 en `config.py`), los demás módulos, `docs/` (salvo lo listado), `deploy/` (solo T-196), `backend/migrations/**` (solo T-195), `backend/pyproject.toml`, `backend/uv.lock`, `frontend/package.json` y `package-lock.json`.
- **Sin dependencias nuevas** (`httpx` ya es de producción; el widget no usa framework).
- **Pruebas:** las escribe y ejecuta solo `qa-reviewer` (D-028, D-033), una por criterio, en paralelo con el código, contra las firmas del paquete. Quien implementa solo pasa `ruff format --check` y `ruff check` (backend) o `npm run check` (frontend), que no cuentan como evidencia.
- **Entrega:** cambio preparado sin commit (`git add <rutas>`; `git diff` vacío), mensaje propuesto en el punto 12 del traspaso; QA verifica; el Leader hace el commit (sin trailers de IA, D-036).
- **Seguridad común:** R1 (el `user_id` solo del contexto), R15 (logs sin contenido), ningún secreto en código, `docs/` ni logs.
- **IDs reservados:** ninguno.

### T-181 — Dominio y agente del asistente
- Objetivo: la lógica del asistente (modos, rol estricto, gustos, memoria, atajos, bucle con `submit_reply`, modo degradado) existe sin BD, red ni HTTP y es verificable con un modelo y almacenes falsos.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RF08.01–08.08, RF08.10–08.13, RN-14, RNF10, RNF11 · Decisiones: D-015, D-033, D-045, D-055, D-056
- Leer: `SPEC.md` §4 (R1–R19), §5, §7.2–§7.4, §8.4; `backend/src/valmont/modules/reports/application.py` (patrón de casos de uso y puertos); `backend/src/valmont/shared/text.py`; `docs/modules.md` §4.
- Contratos aplicables: SPEC §5 y §7 (formas que consume T-185).
- Dependencias: SPEC aprobada.
- Puede modificar: `backend/src/valmont/modules/assistant/__init__.py`, `domain.py`, `application.py` (nuevos).
- Resultado esperado: `domain.py` sin `fastapi`, `pydantic` ni `sqlalchemy`; `application.py` con puertos, `AnswerMessage` y `MemoryService`.
- Criterios de aceptación (de la SPEC §12): CA-ASSISTANT-03 (aviso y sesión en el caso de uso), 05, 06, 07, 08, 09, 10, 11, 12 y 13 (con almacenes falsos y reloj falso), 14, 15, 17, 18 (degradado, memoria caída), 27, 28, 30, 31, 32, 34 (lógica de versión) y 36 (atajos sin modelo).
  - [ ] `accept_inferences` descarta claves fuera de la lista, `confirmed` o `rejected` vigentes, valores inválidos y más de 3 por turno, y devuelve cuántos descartó.
  - [ ] `AnswerMessage`: sin aviso → `NoticeRequired` sin tocar el modelo; límite → `RateLimited`; atajos sin modelo; `is_care_question` con guía pendiente → `CARE_PENDING_MESSAGE` sin modelo; ≤ 4 rondas y ≤ 8 llamadas; herramienta fuera del modo rechazada; texto sin `submit_reply` → un reintento y degradado `unverified_answer`; `out_of_scope` → `REFUSAL_MESSAGE` fijo; `leaks_prompt` → rechazo fijo; cifras o `slug` sin respaldo → R3; cuidado sin `get_care_guide` → `CARE_NOT_DOCUMENTED_MESSAGE`; proveedor caído, circuito abierto o presupuesto agotado → degradado; fallo de memoria → respuesta sin ella.
  - [ ] El modelo nunca puede crear `confirmed`; no hay herramienta de memoria en `TOOLS`; la evidencia no entra en el contexto del modelo; el único `user_id` que usa el módulo es el de `AssistantContext`.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas (contra las que escribe QA), en `valmont.modules.assistant`:
  - `domain`: constantes `MAX_MESSAGE_CHARS=1000`, `MAX_REPLY_CHARS=1500`, `MAX_REASON_CHARS=200`, `MAX_EVIDENCE_CHARS=120`, `MAX_QUICK_REPLIES=4`, `MAX_QUICK_REPLY_CHARS=40`, `MAX_CARDS=3`, `MAX_MATCHES=4`, `MAX_INFERENCES_PER_TURN=3`, `MAX_CONTEXT_MESSAGES=10`, `MAX_STORED_MESSAGES=20`, `MAX_TOOL_ROUNDS=4`, `MAX_TOOL_CALLS=8`, `CONVERSATION_TTL=timedelta(hours=24)`, `INFERRED_TTL=timedelta(days=180)`, `NOTICE_VERSION="1"`, `STYLES=("classic","elegant","sporty","minimalist","modern","vintage")`, `USAGES=("daily","formal","sport","gift","collection")`.
  - `domain` enums: `Mode(PRODUCT,ORDER,RECOMMENDATIONS)`, `QuickAction(CATALOG,MY_ORDERS,PRODUCT_INFO,CARE)`, `Scope(IN_SCOPE,OUT_OF_SCOPE)`, `TasteKey(BUDGET_MIN,BUDGET_MAX,STYLE,USAGE,MATERIALS,MOVEMENTS,CASE_DIAMETER_MM_MIN,CASE_DIAMETER_MM_MAX)`, `TasteStatus(CONFIRMED,INFERRED,REJECTED)`, `Match(BUDGET,MATERIAL,MOVEMENT,DIAMETER)` (todos `StrEnum` con el valor en minúsculas de SPEC).
  - `domain` datos (`@dataclass(frozen=True)`): `Taste(key, value: object | None, status, evidence: str | None, updated_at: datetime, expires_at: datetime | None)`; `TasteBook(tastes: tuple[Taste, ...])` con `active(now) -> TasteBook`, `get(key) -> Taste | None`, `for_model(now) -> dict[str, object]` (solo `confirmed` e `inferred` vigentes, sin evidencia, más las claves rechazadas), `rejected_keys() -> frozenset[TasteKey]`; `Inference(key, value, evidence)`; `StoredCard(slug, reason)`; `StoredMessage(role: Literal["user","assistant"], content, at: datetime, cards: tuple[StoredCard, ...] = ())`; `Conversation(mode, product_slug, messages, created_at, updated_at, expires_at)`; `AssistantContext(user_id: UUID, mode, today: date, product_slug: str | None)`; `ToolSpec(name, description, input_schema: Mapping[str, object], modes: frozenset[Mode])`; `ToolResult(content: Mapping[str, object], is_error=False, slugs: frozenset[str]=frozenset(), order_numbers: frozenset[str]=frozenset(), amounts: frozenset[str]=frozenset())`; `ProductProfile(slug, category, movement, case_material, case_diameter_mm: int | None, water_resistance_m: int | None, price_cents, available)`; `Recommendation(slug, reason)`; `ReplyDraft(scope, message, recommendations: tuple[Recommendation, ...], inferred: tuple[Mapping[str, object], ...], quick_replies: tuple[str, ...])`.
  - `domain` funciones y objetos: `validate_taste_value(key, value) -> object` (lanza `InvalidTaste`); `accept_inferences(book: TasteBook, proposed: Sequence[Mapping[str, object]], now: datetime) -> tuple[tuple[Inference, ...], int]`; `context_window(conv: Conversation | None) -> tuple[StoredMessage, ...]`; `profile_matches(profile: ProductProfile, book: TasteBook, now: datetime) -> tuple[Match, ...]`; `TOOLS: Mapping[str, ToolSpec]` (las 6 de SPEC §5.5), `SUBMIT_REPLY: ToolSpec`, `tools_for(mode: Mode, *, care_only: bool = False) -> tuple[ToolSpec, ...]` (incluye `submit_reply`); `class ToolKnowledge` con `add(result)`, `slugs`, `order_numbers`, `amounts`, `care_guide_called: bool`; `clean_untrusted_text(text: str, max_len: int) -> str`; `format_pen(cents: int) -> str`; `find_ungrounded_amounts(text, known: ToolKnowledge) -> list[str]`; `valid_slug(value) -> bool`; `valid_order_number(value) -> bool`; `is_care_question(text) -> bool`; `leaks_prompt(text) -> bool`; `ReplyDraft.from_tool_args(args: Mapping[str, object]) -> ReplyDraft` (lanza `InvalidModelReply`); `SUBMIT_REPLY_SCHEMA`; `SYSTEM_PROMPT`, `SYSTEM_PROMPT_VERSION`, `PROMPT_CANARY`, `REFUSAL_MESSAGE`, `REFUSAL_QUICK_REPLIES: tuple[str, ...]`, `CARE_PENDING_MESSAGE`, `CARE_NOT_DOCUMENTED_MESSAGE`, `DEGRADED_MESSAGES: Mapping[str, str]`, `SHORTCUT_LABELS: Mapping[QuickAction, str]`.
  - `domain` errores: `AssistantError`, `NoticeRequired(current_version)`, `NoticeVersionMismatch(current_version)`, `RateLimited(retry_after_seconds: int, scope: str)`, `ProviderUnavailable(reason: str)`, `ProviderRefused`, `InvalidModelReply`, `InvalidTaste`.
  - `application` mensajes del modelo: `ToolCall(id: str, name: str, arguments: str)`; `ModelMessage(role: Literal["system","user","assistant","tool"], content: str | None, tool_calls: tuple[ToolCall, ...] = (), tool_call_id: str | None = None)`; `ModelRequest(messages: tuple[ModelMessage, ...], tools: tuple[ToolSpec, ...], max_tokens: int)`; `ModelUsage(prompt_tokens: int, completion_tokens: int, cached_tokens: int, cost_usd_micros: int)`; `ModelResponse(message: ModelMessage, finish_reason: str, usage: ModelUsage, model: str, served_by: str | None)`.
  - `application` datos: `ProductCard(slug, name, price_cents, original_price_cents: int | None, availability_status: str, lead_time_days: int | None, image_path: str | None, image_alt: str | None, reason: str, matches: tuple[Match, ...])`; `CareTopic(key, title)`; `CareSection(key, title, body)`; `AcceptedNotice(version, accepted_at)`; `DegradedContent(message: str, cards: tuple[ProductCard, ...], quick_replies: tuple[str, ...])`; `AnswerRequest(mode, message: str | None, quick_action: QuickAction | None, product_slug: str | None, care_topic: str | None)`; `AssistantReply(mode, message, cards, tastes: tuple[Taste, ...], quick_replies, out_of_scope: bool, degraded: bool, degraded_reason: str | None)`; `AssistantState(enabled, account_tag, notice_current, notice_accepted: AcceptedNotice | None, care_available, care_topics, taste_count, has_conversation)`; `ConversationView(mode, product_slug, messages: tuple[tuple[StoredMessage, tuple[ProductCard, ...]], ...], updated_at, expires_at)`; `ExportBundle(exported_at, tastes, notice_acceptances, conversation: ConversationView | None)`; `AssistantSettings(max_tokens: int, enabled: bool)`.
  - `application` puertos (`Protocol`): `LanguageModel.complete(request: ModelRequest) -> ModelResponse`; `ToolExecutor.run(name: str, args: Mapping[str, object], ctx: AssistantContext) -> ToolResult`; `CardReader.cards(refs: Sequence[StoredCard], book: TasteBook, now: datetime) -> list[ProductCard]`; `TasteStore.list(user_id, now) -> TasteBook`, `.upsert_confirmed(user_id, key, value, now) -> Taste`, `.upsert_inferred(user_id, inference: Inference, now) -> bool`, `.remove(user_id, key, now) -> None`, `.clear(user_id) -> int`; `ConversationStore.get(user_id, now) -> Conversation | None`, `.append(user_id, mode, product_slug, messages: Sequence[StoredMessage], now) -> Conversation`, `.delete(user_id) -> bool`; `NoticeStore.accepted(user_id) -> tuple[AcceptedNotice, ...]`, `.accept(user_id, version, now) -> AcceptedNotice`; `CareGuide` con `available: bool`, `topics() -> tuple[CareTopic, ...]`, `section(key) -> CareSection | None`, `source() -> tuple[str, str] | None` (versión y fecha); `FallbackReader.find(mode, ctx, book, text: str | None) -> DegradedContent`; `UsageLimiter.hit(user_id: UUID) -> None`; `Budget.exhausted(now) -> bool`, `.record(cost_usd_micros: int, *, degraded: bool, out_of_scope: bool, now) -> None`; `CircuitBreaker.allow() -> bool`, `.record(ok: bool) -> None`; `Clock.now() -> datetime` (UTC), `.lima_today() -> date`.
  - `application` casos de uso: `AnswerMessage(*, model: LanguageModel | None, tools: ToolExecutor, cards: CardReader, tastes: TasteStore, conversations: ConversationStore, notices: NoticeStore, care: CareGuide, fallback: FallbackReader, limiter: UsageLimiter, budget: Budget, circuit: CircuitBreaker, clock: Clock, settings: AssistantSettings)` con `__call__(request: AnswerRequest, ctx: AssistantContext) -> AssistantReply`; `MemoryService(*, tastes, conversations, notices, care, cards, clock, enabled: bool)` con `state(user_id) -> AssistantState`, `conversation(user_id) -> ConversationView | None`, `delete_conversation(user_id) -> None`, `list_tastes(user_id) -> tuple[Taste, ...]`, `confirm_taste(user_id, key: TasteKey, value: object) -> Taste`, `remove_taste(user_id, key) -> None`, `clear_tastes(user_id) -> None`, `export(user_id) -> ExportBundle`, `accept_notice(user_id, version: str) -> AcceptedNotice`.
- Pruebas obligatorias (qa-reviewer): una por criterio, con `ScriptedModel`, `FakeToolExecutor` y almacenes en memoria propios en `backend/tests/assistant/`; puertas `ruff format --check`, `ruff check`, `uv run pytest -q`.
- Revisión manual: ninguna (no hay interfaz).
- Seguridad: R1, R2, R5, R6, R16; ninguna ruta del dominio construye una herramienta con un id de usuario recibido.
- Estado inicial: READY (al aprobar la SPEC).
- Entrega: `git add backend/src/valmont/modules/assistant`; mensaje `feat(assistant): dominio y agente del asistente (T-181)`.
- Escalar si: R3, R6 o R16 exigen cambiar el contrato; `submit_reply` no basta para RF08.04.

### T-182 — Herramientas de lectura, tarjetas, degradado, guía de cuidado y fábricas
- Objetivo: las seis herramientas de SPEC §5.5 existen sobre los casos de uso de catalog y orders, con autorización, límites y minimización; las tarjetas con `matches`, el degradado y la guía de cuidado se leen sin modelo.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (+ `wiring` de catalog y orders) · Requisitos: RF08.01, RF08.02, RF08.05, RF08.07, RF08.10, RN-14, RNF10 · Decisiones: D-033, D-056, E-A1, E-A3
- Leer: SPEC §4 R2, R3, R5, R9, R17, R19 y §5.2, §5.5, §5.6; `catalog/application.py` (`ProductRepository`, `CategoryRepository`, `AttributeRepository`), `catalog/domain.py` (`ProductQuery`, `ProductSummary`); `orders/application.py` (`ListMyOrders`, `GetMyOrder`), `orders/domain.py` (`format_order_number`); `orders/adapters/wiring.py`; `shared/product_snapshots.py` (`image_url`); `shared/db.py`.
- Dependencias: T-181 integrada (puertos y `TOOLS`); E-A1 registrada.
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/__init__.py`, `tools.py`, `cards.py`, `fallback.py`, `care_guide.py` (nuevos); `backend/src/valmont/modules/assistant/domain.py` (**solo** para D-057: la entrada `list_my_wishlist` en `TOOLS`, las instrucciones de comparación de R20 en `SYSTEM_PROMPT` y subir `SYSTEM_PROMPT_VERSION`); `backend/src/valmont/modules/wishlist/adapters/wiring.py` (nuevo, `build_get_wishlist`); `backend/src/valmont/modules/assistant/content/care_guide.es.json` (nuevo, **plantilla vacía** de SPEC §5.6); `backend/src/valmont/modules/catalog/adapters/wiring.py` (nuevo) y `orders/adapters/wiring.py` (añadir funciones).
- Resultado esperado: `ReadToolExecutor`, `SqlCardReader`, `SqlFallbackReader`, `FileCareGuide` y las fábricas `build_*`.
- Criterios de aceptación (CA-ASSISTANT-01, 02, 04, 05, 07, 08, 18, 27, 28, 29, y la parte de backend de 48 y 49):
  - [ ] (D-057) `list_my_wishlist` cumple SPEC §5.5 y CA-48; `SYSTEM_PROMPT` incluye R20 (como mucho 3 relojes, sin «mejor» absoluto, cifras solo de herramienta); `tools_for` la ofrece en product y recommendations.
  - [ ] Cada herramienta valida sus argumentos contra `TOOLS` (campo extra → `is_error`), respeta los límites de §5.5 y devuelve **solo** los campos de la tabla; `strict` no se asume.
  - [ ] `search_products` y `get_product_details` devuelven solo publicados, con `price_text` y `availability` de la misma lectura; `get_catalog_filters` solo activos.
  - [ ] `list_my_orders` y `get_my_order` usan `ctx.user_id`; número ajeno, inexistente o fuera de los 50 más recientes → mismo `not_found`; sin ids, destinatario, teléfono, dirección, referencia ni correo.
  - [ ] Una herramienta fuera de su modo o de pedidos sin `user_id` se rechaza; cada llamada abre y cierra su propia sesión de BD; sin escrituras (salvo la expiración propia de `ListMyOrders`); resultado ≤ 6 KB (`truncated: true`).
  - [ ] `SqlCardReader` descarta despublicados y `out_of_stock`, construye la ruta de imagen con `image_url` y calcula `matches` con `profile_matches` (solo gustos vigentes; `rejected` no suma).
  - [ ] `SqlFallbackReader` devuelve, por modo, hasta 3 tarjetas filtradas con los gustos vigentes o los últimos 3 pedidos, sin modelo.
  - [ ] `FileCareGuide` carga y valida el archivo (SPEC §5.6): vacío o inválido → `available=False` y registro de la causa por clase sin detener el arranque; válido → temas y texto literal; `get_care_guide` sin `topic` lista temas y con `topic` devuelve `found` o `found=false`.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `adapters.tools.Builders(product_repository: Callable[[Session], ProductRepository], category_repository: Callable[[Session], CategoryRepository], attribute_repository: Callable[[Session], AttributeRepository], list_my_orders: Callable[[Session], ListMyOrders], get_my_order: Callable[[Session], GetMyOrder], get_wishlist: Callable[[Session], GetWishlist])` (dataclass); `adapters.tools.ReadToolExecutor(session_factory: Callable[[], AbstractContextManager[Session]], builders: Builders, care: CareGuide)` con `run(name, args, ctx) -> ToolResult`; `adapters.cards.SqlCardReader(session_factory, builders: Builders)` (`CardReader`); `adapters.fallback.SqlFallbackReader(session_factory, builders: Builders)` (`FallbackReader`); `adapters.care_guide.CARE_GUIDE_PATH: Path`, `FileCareGuide(path: Path = CARE_GUIDE_PATH)` (`CareGuide`; relee el archivo si cambia su fecha de modificación), `load_care_guide(path: Path) -> CareGuideData` (lanza `InvalidCareGuide`); fábricas: `catalog.adapters.wiring.build_product_repository(session: Session) -> ProductRepository`, `build_category_repository(session) -> CategoryRepository`, `build_attribute_repository(session) -> AttributeRepository`; `orders.adapters.wiring.build_list_my_orders(session: Session) -> ListMyOrders`, `build_get_my_order(session) -> GetMyOrder`; `wishlist.adapters.wiring.build_get_wishlist(session: Session) -> GetWishlist`.
- Pruebas obligatorias (qa-reviewer): integración con BD real (`-m integration`: publicado/borrador, aislamiento de pedidos entre dos usuarios, `not_found` idéntico, minimización de campos, sesión corta, tarjetas y `matches`); unitarias de validación de argumentos y del cargador (CA-29, con archivos de prueba en `tmp_path`).
- Revisión manual: ninguna.
- Seguridad: nada de SQL del módulo `assistant`; el `user_id` solo de `ctx`; texto libre del catálogo y de la guía siempre por `clean_untrusted_text`.
- Estado inicial: BACKLOG; READY al integrar T-181.
- Entrega: rutas arriba; mensaje `feat(assistant): herramientas de lectura, guía de cuidado y fábricas de catalog y orders (T-182)`.
- Escalar si: una herramienta necesita un campo que el caso de uso no entrega (no se lee SQL de otro módulo); E-A3 resulta insuficiente.

### T-183 — Cliente OpenRouter, modelo simulado y configuración
- Objetivo: el backend habla con OpenRouter por `httpx` con ZDR estricto que falla cerrado (o con un modelo simulado determinista), con la clave solo en `backend/.env` y el coste real anotado por llamada.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (+ `shared/config.py`) · Requisitos: RF08.07, RNF02, RNF10 · Decisiones: D-013, D-055.2, D-056.2, D-056.10, E-A4, E-A8
- Leer: SPEC §4 R8, R12, R13 y §8; PLAN-v2.md §4.1–§4.4; `shared/config.py`; `backend/.env.example`; `docs/setup.md` (tabla de variables); **la documentación vigente de OpenRouter (tool calling, provider routing, ZDR, errores y `usage`) con context7 y la lista pública `https://openrouter.ai/api/v1/endpoints/zdr`**; `backend/pyproject.toml`.
- Dependencias: T-181 integrada. **No necesita la clave** para el código ni para sus pruebas; H-V1, H-V2, H-V4 y H-V5 las verifica T-192 con la clave.
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/openrouter_model.py`, `fake_model.py`, `model_factory.py` (nuevos); `backend/src/valmont/shared/config.py` (solo los campos de SPEC §8.1); `backend/.env.example`; `backend/pyproject.toml` (**solo** la marca `llm_eval` y su exclusión de `addopts`, sin dependencias); la tabla de variables de `docs/setup.md` y una sección corta «Clave de OpenRouter» (poner `OPENROUTER_API_KEY` en `backend/.env`, tope de gasto por clave, ZDR de cuenta, sin llevarla a Git).
- Resultado esperado: `OpenRouterModel`, `DeterministicFakeModel`, `get_language_model(settings)` y los campos de configuración.
- Criterios de aceptación (CA-ASSISTANT-22, 23, 24):
  - [ ] `build_payload` produce la carga de SPEC §8.2: `provider.zdr=true`, `data_collection="deny"`, `require_parameters=true` siempre, `models` solo con respaldo, `max_price` solo si se configuró, `tool_choice="auto"`, sin `parallel_tool_calls` (F-1 de T-192), `cache_control` efímero en el bloque de sistema; **sin** `temperature`, `top_p`, `top_k`, `plugins`, `user`, `session_id`; ningún camino del dominio puede omitir `zdr`.
  - [ ] Traducción de errores por clase (sin el cuerpo del proveedor): 402, 404 «sin endpoints», 429, 5xx, tiempo y conexión → `ProviderUnavailable(reason)`; 401/403 → `ProviderUnavailable("auth")` con registro de la clase; `finish_reason` de filtro de contenido → `ProviderRefused`; **nunca** se reintenta sin `zdr`; ≤ 1 reintento ante 5xx o tiempo.
  - [ ] `usage` rellena `ModelUsage`; el coste sale de la respuesta si viene y, si no, de `PRICES_USD_PER_MTOK` (con la fecha de la fuente; modelo desconocido = el más caro); los campos de coste y caché se leen de forma tolerante.
  - [ ] La clave se pasa explícita (`get_secret_value()`), no aparece en `repr(Settings)`, logs, excepciones ni OpenAPI; `.env.example` la lista sin valor; `get_language_model` devuelve `None` con `off` o sin clave; `fake` con `ENVIRONMENT=prod` lanza `RuntimeError`.
  - [ ] `DeterministicFakeModel` responde sin red según el modo y el texto (palabras clave → llamadas de herramienta → `submit_reply` con `reason`; palabras fuera de rol → `scope=out_of_scope`), apto para E2E.
  - [ ] `uv sync` resuelve sin cambios en `uv.lock`; `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `adapters.openrouter_model.build_payload(request: ModelRequest, *, model: str, fallback_model: str | None, max_tokens: int, max_price_prompt: float | None = None, max_price_completion: float | None = None) -> dict[str, object]`; `OpenRouterModel(api_key: str, *, base_url: str, model: str, fallback_model: str | None, max_tokens: int, timeout_s: float, max_price_prompt: float | None = None, max_price_completion: float | None = None, transport: httpx.BaseTransport | None = None)` con `complete(request) -> ModelResponse` (`LanguageModel`); `PRICES_USD_PER_MTOK: Mapping[str, tuple[float, float, float]]` (entrada, salida, caché leída); `adapters.fake_model.DeterministicFakeModel()` (`LanguageModel`); `adapters.model_factory.get_language_model(settings: Settings) -> LanguageModel | None`; campos de `Settings` de SPEC §8.1.
- Pruebas obligatorias (qa-reviewer): unitarias con `httpx.MockTransport` (carga exacta, errores, `usage`, coste, secretos), `fake` en `prod`, `DeterministicFakeModel` por modo; **ninguna prueba con red real**.
- Revisión manual: el usuario crea la clave (con tope de gasto) y la pone en `backend/.env` cuando quiera probar con el modelo real (T-192).
- Seguridad: la clave nunca en `docs/`, commits ni `frontend/`; el cuerpo de un error del proveedor no se registra ni se devuelve.
- Estado inicial: BACKLOG; READY al integrar T-181.
- Entrega: rutas arriba; mensaje `feat(assistant): cliente OpenRouter con ZDR, modelo simulado y configuración (T-183)`.
- Escalar si: la documentación vigente de OpenRouter contradice la carga de §8.2 (p. ej. `max_price`, `cache_control`); se necesitara una dependencia.

### T-184 — Límites por usuario y circuito
- Objetivo: ninguna solicitud llega al proveedor por encima de los límites de R8 y un proveedor caído no hace esperar a nadie.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RNF02, RNF10 · Decisiones: D-AS6, H-A2
- Leer: SPEC §4 R8, R9; `application.py` (puertos de T-181).
- Dependencias: T-181 integrada; H-A2 (un proceso).
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/limits.py` y `clock.py` (nuevos).
- Resultado esperado: `InMemoryUsageLimiter`, `InMemoryCircuitBreaker`, `SystemClock` y `get_limits`.
- Criterios de aceptación (CA-ASSISTANT-19):
  - [ ] Ventanas de 1 minuto y 1 día por usuario y de 1 minuto global; al pasarse lanza `RateLimited(retry_after_seconds, scope)` con el tiempo real hasta que se libere.
  - [ ] El circuito abre tras 5 fallos en 60 s, permanece abierto 30 s y se cierra con un acierto (semiabierto con una sola prueba).
  - [ ] Las claves viejas se purgan (memoria acotada); seguro entre hilos; `shortcut:` documentado en el código (un solo proceso).
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `InMemoryUsageLimiter(user_per_min: int, user_per_day: int, global_per_min: int, clock: Clock)` (`UsageLimiter.hit(user_id)`); `InMemoryCircuitBreaker(clock: Clock, failures: int = 5, window_s: int = 60, open_s: int = 30)` (`CircuitBreaker`); `SystemClock()` (`Clock`); `get_limits(settings: Settings) -> tuple[UsageLimiter, CircuitBreaker]`.
- Pruebas obligatorias (qa-reviewer): unitarias con reloj falso (cada ventana, reinicio, circuito, purga, hilos).
- Revisión manual: ninguna. Seguridad: los límites no dependen del contenido del mensaje.
- Estado inicial: BACKLOG; READY al integrar T-181.
- Entrega: `git add …/adapters/limits.py …/adapters/clock.py`; mensaje `feat(assistant): límites y circuito del asistente (T-184)`.
- Escalar si: H-A2 resulta falsa (varios procesos).

### T-185 — Endpoints del asistente y cableado
- Objetivo: el contrato SPEC §7 existe, responde con el formato común y compone los casos de uso con los adaptadores reales.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RF08.01–08.13, RNF09, RNF10 · Decisiones: D-033, D-055.4
- Leer: SPEC §7 y §10; `catalog/adapters/http.py` y `orders/adapters/http.py` (esquemas, `ERROR_RESPONSES`); `shared/errors.py`, `shared/hardening.py`, `shared/logs.py`; `backend/src/valmont/main.py`; `identity/adapters/http.py` (`current_user`).
- Contratos aplicables: SPEC §7.1–§7.5.
- Dependencias: T-181…T-184 y T-197 integradas (los esquemas se pueden escribir antes).
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/http.py` y `wiring.py` (nuevos) y **una línea** en `backend/src/valmont/main.py` (`app.include_router(assistant_http.router)`).
- Resultado esperado: `router` con las 10 rutas de §7.1, los esquemas y el cableado.
- Criterios de aceptación (CA-ASSISTANT-03, 12, 15, 16, 18, 21, 25, 26 y las respuestas de 34):
  - [ ] El OpenAPI coincide con §7: `extra="forbid"`, límites, respuestas 401/403/409/413/415/422/429/204, `operation_id` exactos, sin ids ni `usage`; `Cache-Control: no-store` en todas (4xx incluidas).
  - [ ] Todo endpoint sin Bearer válido → 401 antes de cualquier trabajo; ningún endpoint acepta un id de usuario; las rutas de gustos usan la clave del gusto validada como enum (422 si es desconocida).
  - [ ] Errores de dominio traducidos: `NoticeRequired`→403 `notice_required`, `NoticeVersionMismatch`→409, `RateLimited`→429 con `Retry-After`, `InvalidTaste`→422, y cualquier `ProviderUnavailable` o `InvalidModelReply`→**200 degradado**, nunca 5xx.
  - [ ] Combinaciones de `quick_action`, `message` y `mode` de §7.2 validadas (422).
  - [ ] El endpoint no mantiene una sesión de BD abierta durante la espera del modelo; el bucle no bloquea el bucle de eventos (`def` en el hilo o `async` con el cliente `httpx` síncrono en hilo).
  - [ ] Log de R15 por turno sin contenido, `user_id` ni IP; `exception` no imprime la entrada.
  - [ ] `GET /taste/export` con `Content-Disposition: attachment`; `DELETE` idempotentes con 204.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: las 10 rutas y `operation_id` de SPEC §7.1; esquemas `AssistantMessageIn`, `AssistantReplyOut`, `ProductCardOut`, `TasteOut`, `ConfirmTasteIn(value)`, `AssistantStateOut`, `NoticeIn(version)`, `NoticeAcceptanceOut`, `ConversationOut`, `ExportOut`; `wiring.get_answer_message() -> AnswerMessage` y `wiring.get_memory_service() -> MemoryService` (dependencias de FastAPI; instancias del proceso para límites y circuito).
- Pruebas obligatorias (qa-reviewer): contrato, integración con `DeterministicFakeModel` y BD real, errores y degradado, aviso, IDOR, logs sin contenido, cabeceras.
- Revisión manual: `curl` con el modelo simulado y las cuentas de revisión (para el usuario, si lo desea).
- Seguridad: R1, R7, R10, R15; el cuerpo de error de validación sin `input`.
- Estado inicial: BACKLOG; READY al integrar T-181…T-184 y T-197.
- Entrega: `git add …/adapters/http.py …/adapters/wiring.py backend/src/valmont/main.py`; mensaje `feat(assistant): endpoints del asistente (T-185)`.
- Escalar si: §7 exige cambiar `shared/errors.py`; el degradado necesita un código distinto de 200.

### T-186 — Verificación transversal del backend
- Objetivo: el backend del asistente está probado de punta a punta con proveedor simulado y BD real, incluidos los casos adversariales.
- Responsable: qa-reviewer · Módulo: assistant · Requisitos: RF08.01–08.13, RN-14, RNF02, RNF10
- Leer: SPEC §4, §10, §12 y §13; los paquetes T-181…T-185 y T-195, T-197 y sus traspasos.
- Dependencias: T-182…T-185 y T-197 integradas.
- Puede modificar: `backend/tests/assistant/**` (única carpeta) y el mapa de `backend/tests/test_app_role.py` solo si T-195 no lo cubrió.
- Protegido: todo el código de producción.
- Criterios de aceptación: CA-ASSISTANT-01…32, 34, 43…46 con evidencia `comando → resultado`; en especial las pruebas de seguridad: IDOR en cada endpoint con dos usuarios, `user_id` inyectado, herramienta fuera del modo, inyección directa, indirecta y persistente con modelo obediente, evidencia fuera del modelo, historial no aceptado en la solicitud, límites, presupuesto en BD tras reinicio, circuito, tamaños, secretos y logs sin contenido, ZDR fijo y falla cerrado, `fake` en `prod`, aviso exigido, sin sesión sin llamada al proveedor.
- Pruebas obligatorias: `uv run ruff format --check` · `uv run ruff check` · `uv run pytest -q` · `uv run pytest -m integration -q`; commit base y huella de lo verificado (`version-control` §A2).
- Estado inicial: BACKLOG. Entrega: pruebas preparadas sin commit y veredicto APROBADO o hallazgos.
- Escalar si: un hallazgo exige cambiar un contrato (§7) o una regla (R1…R19).

### T-187 — Diseño en Figma del asistente
- Objetivo: un solo `ChatWidget` con todos sus estados y el panel «Mis gustos» diseñados y aprobados por el usuario, y `VIEWS.md` actualizado (H-20 resuelta, P-1 según D-055.7).
- Responsable: frontend-lead · Módulo: assistant (diseño) · Requisitos: RF08.01–08.13, RF11.03, RNF07 · Decisiones: D-031, D-055, D-056, D-046
- Leer: `docs/design_ui/VIEWS.md` (fila `ChatWidget`, §8, H-20, ficha y «Mi cuenta»); `docs/design_ui/BRIEF.md`; los nodos `104:515`, `104:521`, `104:296`, `104:636`, `104:613`, `104:348`, `104:574`, `104:382`, `104:384`, `104:307`, `104:309`; SPEC §4 R6, R9, R10, R16, R17, §11.
- Dependencias: contrato §7 (SPEC) y D-N4 (respondida en D-057: «Ayúdame a elegir» con las tres opciones de E-A8 y la tarjeta de comparación de R20).
- Puede modificar: el archivo de Figma (nueva página o sección `assistant`); `docs/design_ui/VIEWS.md` (solo este componente y P-1/H-20).
- Protegido: el resto de `docs/design_ui/` y de Figma.
- Resultado esperado: lanzador (píldora y redondo), ventana de escritorio y hoja móvil de 360 px con los estados de SPEC §11.2: sin sesión («Ingresa para usar el asistente»), comprobando, **aviso** (con versión), vacío con los botones de §11.3 (incluido «Cuidado» en estado **pendiente** y «Información de [reloj]» solo en la ficha), «Retomaste tu último chat», conversación, esperando, respuesta con tarjeta (`reason` y `matches`), chips de gustos, **rechazo fuera de rol**, degradado, error de red, 429, panel «Mis gustos» (vacío, con datos, confirmar borrado, exportar) y el bloque «Asistente VALMONT» de Mi cuenta; frame de checkout a 360 px que muestre que el lanzador no tapa «Pagar».
- Criterios de aceptación (CA-ASSISTANT-35…40, 42 en su parte visual):
  - [ ] Cada estado tiene su frame y la lista de componentes de `ui/` que reutiliza.
  - [ ] Contraste y tamaños objetivo (44 px) anotados según WCAG 2.2 AA.
  - [ ] `VIEWS.md` lista las páginas con widget (todas las de `StoreLayout`; no auth ni admin) y cierra H-20.
  - [ ] **El usuario aprueba los frames por escrito** (queda en el STATUS y en `decisions.md`).
- Estado inicial: READY. Entrega: `git add docs/design_ui/VIEWS.md`; mensaje `docs(ui): diseño del asistente y de Mis gustos (T-187)`.
- Escalar si: algún estado exige un campo que el contrato §7 no tiene.

### T-188 — Cliente de API, almacén local y ruta SSR
- Objetivo: el navegador habla con el asistente por rutas del propio sitio, sin ver el token, y sin llamar al backend cuando no hay sesión.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF08.01–08.13, RNF10 · Decisiones: D-050, D-051, D-055, E-A5
- Leer: SPEC §4 R7, R10, R11, R18 y §7, §11.6, §11.7; `frontend/src/pages/bff/[...path].ts` (patrón de Origen, cuerpo, plazo y errores); `frontend/src/lib/api/http.ts` (`ApiError`), `browser.ts`; `frontend/src/lib/server/session.ts`.
- Contratos aplicables: SPEC §7 (se coteja con el OpenAPI de T-185 al integrarse).
- Dependencias: contrato §7 aprobado (no necesita el backend para empezar); E-A5.
- Puede modificar: `frontend/src/pages/bff/assistant/[...path].ts`, `frontend/src/lib/api/assistant.ts`, `frontend/src/lib/assistant/types.ts`, `store.ts`, `slug.ts` (nuevos).
- Protegido: `pages/bff/[...path].ts` (no se toca, ni su lista permitida), `lib/api/http.ts`, `browser.ts` y el resto de `frontend/src/`.
- Criterios de aceptación (CA-ASSISTANT-03 en el cliente, 35, 40 en su parte local, 41):
  - [ ] La ruta admite solo la lista cerrada de SPEC §11.7 (otro método 405, otra ruta 404); **sin cookie de sesión responde 401 `unauthenticated` por sí misma sin llamar al backend**; con sesión añade el Bearer; `Origin` propio en escrituras (403); `application/json` (415); cuerpo ≤ 8 KiB (413); 30 s para `messages` y 10 s para el resto (504); devuelve solo estado, tipo, `Content-Disposition` y cuerpo con `no-store`; ante 401 del backend con sesión llama a `endSession`.
  - [ ] `bff/[...path]` no captura `bff/assistant/**` (H-A3) y su lista permitida queda intacta.
  - [ ] `sendMessage` y el resto traducen 401 (`NoSessionError`), 403 `notice_required` (`NoticeRequiredError`), 429 (`retryAfterSeconds`), 413/422 y fallos de red a errores tipados; plazo propio de 30 s en `messages`.
  - [ ] `store.ts` guarda hasta 200 mensajes bajo `valmont.assistant.v1.<account_tag>` con `try/catch` (sin `localStorage` funciona en memoria); `clearAllAssistantStorage()` borra todas las claves `valmont.assistant.*`.
  - [ ] `isValidSlug` acepta `^[a-z0-9-]{1,100}$` y rechaza lo demás; ningún texto del modelo llega a `innerHTML`.
  - [ ] `npm run check` sin errores.
- Firmas públicas (TypeScript, `lib/assistant/types.ts` y `lib/api/assistant.ts`): `type AssistantMode = 'product'|'order'|'recommendations'`; `type QuickAction = 'catalog'|'my_orders'|'product_info'|'care'`; `type TasteKey = 'budget_min'|'budget_max'|'style'|'usage'|'materials'|'movements'|'case_diameter_mm_min'|'case_diameter_mm_max'`; `type TasteStatus = 'confirmed'|'inferred'|'rejected'`; `type Taste = { key: TasteKey; value: number|string|string[]|null; status: TasteStatus; evidence: string|null; expires_at: string|null; updated_at: string }`; `type MatchCode = 'budget'|'material'|'movement'|'diameter'`; `type ProductCard = { slug: string; name: string; price: Money; original_price: Money|null; availability: { status: string; lead_time_days: number|null }; image: { url: string; alt: string }|null; reason: string; matches: MatchCode[] }`; `type AssistantReply = { mode: AssistantMode; message: string; cards: ProductCard[]; tastes: Taste[]; quick_replies: string[]; out_of_scope: boolean; degraded: boolean; degraded_reason: string|null }`; `type AssistantState = { enabled: boolean; account_tag: string; notice: { current_version: string; accepted_version: string|null; accepted_at: string|null }; care: { available: boolean; topics: { key: string; title: string }[] }; taste_count: number; has_conversation: boolean }`; `type StoredMessage = { role: 'user'|'assistant'; content: string; at: string; cards: ProductCard[] }`; `type ConversationView = { mode: AssistantMode; product_slug: string|null; messages: StoredMessage[]; updated_at: string; expires_at: string }`; funciones: `sendMessage(input: { mode: AssistantMode; message?: string; quick_action?: QuickAction; context?: { product_slug?: string; care_topic?: string } }, opts?: { signal?: AbortSignal }): Promise<AssistantReply>`, `getState(): Promise<AssistantState | null>` (`null` = sin sesión), `acceptNotice(version: string): Promise<{ version: string; accepted_at: string }>`, `getConversation(): Promise<ConversationView | null>`, `deleteConversation(): Promise<void>`, `listTastes(): Promise<Taste[]>`, `confirmTaste(key: TasteKey, value: unknown): Promise<Taste>`, `removeTaste(key: TasteKey): Promise<void>`, `clearTastes(): Promise<void>`, `EXPORT_URL = '/bff/assistant/taste/export'`; errores `class NoSessionError extends ApiError`, `class NoticeRequiredError extends ApiError`, `class AssistantRateLimited extends ApiError { retryAfterSeconds: number }`; `store.ts`: `MAX_LOCAL_MESSAGES = 200`, `loadHistory(tag: string): StoredMessage[]`, `saveHistory(tag: string, messages: StoredMessage[]): void`, `clearHistory(tag: string): void`, `clearAllAssistantStorage(): void`; `slug.ts`: `isValidSlug(value: string): boolean`; ruta: `export const ALL: APIRoute` (despacha la lista cerrada y responde 405/404).
- Pruebas obligatorias (qa-reviewer): Vitest del cliente, del almacén y de la ruta (lista cerrada, sin sesión sin backend, Origen, cuerpo, plazo, cabeceras); E2E de la ruta con el backend simulado en T-191. Puertas: `npm run check`.
- Diseño: no aplica (sin interfaz). Revisión manual: ninguna.
- Seguridad: el token nunca sale del servidor; sin `innerHTML`; `localStorage` solo de historial (nada de identidad, salvo el `account_tag`).
- Estado inicial: READY (al aprobar el contrato §7).
- Entrega: rutas arriba; mensaje `feat(assistant): cliente de API, almacén local y ruta SSR del asistente (T-188)`.
- Escalar si: el contrato §7 cambia; hace falta tocar `bff/[...path].ts`.

### T-189 — Widget del asistente e inclusión en `StoreLayout`
- Objetivo: el widget funciona, es accesible y móvil, y aparece en las páginas de `StoreLayout` (checkout incluido) sin estorbar la compra.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF08.01–08.13, RNF04, RNF07 · Decisiones: D-014, D-031, D-055, D-056
- Leer: SPEC §3, §4 R9–R11, R16–R18 y §11; los frames aprobados de T-187 y `docs/design_ui/VIEWS.md`, `BRIEF.md`; skills `frontend-module-implementation`, `modern-web-guidance` y `figma:figma-design-to-code`; `frontend/src/layouts/StoreLayout.astro`; `components/ui/*`; `lib/assistant/*` y `lib/api/assistant.ts` (T-188).
- Dependencias: T-187 aprobada por el usuario; T-188 integrada.
- Puede modificar: `frontend/src/components/assistant/**` (nuevos, salvo lo de T-198), `frontend/src/islands/assistant-core.ts` y `assistant-widget.ts` (nuevos), `frontend/src/layouts/StoreLayout.astro` (props `assistant` y `assistantProduct` y la inclusión).
- Resultado esperado: elemento personalizado `<valmont-assistant>` cargado con `client:idle`/`<script>`; botones de §11.3; aviso; estados de §11.2 salvo el panel «Mis gustos» y el banner de retomar (T-198).
- Criterios de aceptación (CA-ASSISTANT-35, 36, 37, 38, 39 y las partes del widget de 28):
  - [ ] Mensajes con `textContent`; tarjetas con enlace `/relojes/{slug}` solo si `isValidSlug`; precios con `Intl.NumberFormat('es-PE')` (D-041 P-3); `matches` con sus etiquetas en español.
  - [ ] Al abrir llama a `getState()`: `null` → «Ingresa para usar el asistente» con enlace `loginUrl` con `next` y **ninguna** otra llamada; con sesión caducada a mitad de uso, mismo estado.
  - [ ] Aviso antes del primer mensaje con `ASSISTANT_NOTICE_VERSION`; «Entendido» llama a `acceptNotice`; no se envía sin aceptar; `NoticeRequiredError` reabre el aviso.
  - [ ] Los botones de §11.3: atajos con `quick_action`, «Ayúdame a elegir» con su mensaje fijo, «Mis gustos» dispara `valmont:assistant:panel`, «Cuidado» en estado **pendiente** (`aria-disabled`, motivo en texto) si `care.available=false`, «Información de [reloj]» solo con `assistantProduct`.
  - [ ] Estados de espera (`role="status"`), 429 con cuenta atrás, degradado (aviso + tarjetas o pedidos), error de red con enlaces al catálogo y contacto, **rechazo fuera de rol** con aspecto neutro.
  - [ ] Accesibilidad de §11.8; a 360 px ocupa la pantalla sin desbordar; en checkout (360 y 1280 px) el centro del botón de pagar no queda cubierto con el lanzador cerrado ni abierto.
  - [ ] No aparece en `AuthLayout` ni `AdminLayout`; el sitio y la compra funcionan con el widget roto o sin JavaScript; las páginas prerenderizadas siguen prerenderizadas (D-W2).
  - [ ] `npm run check` sin errores; tamaño añadido medido y anotado en el traspaso.
- Firmas públicas: elemento `<valmont-assistant>`; `StoreLayout` con `assistant?: boolean` (por defecto `true`) y `assistantProduct?: { slug: string; name: string }`; eventos `valmont:assistant:open` (`CustomEvent<{ mode?: AssistantMode; productSlug?: string; panel?: 'tastes' }>`) y `valmont:assistant:panel` (`CustomEvent<{ panel: 'tastes' }>`); atributo `data-assistant-open="<mode>"`; `islands/assistant-core.ts`: `type PanelContext = { state: AssistantState; refreshState(): Promise<void>; close(): void }`, `registerPanel(id: 'tastes', mount: (el: HTMLElement, ctx: PanelContext) => () => void): void`.
- Pruebas obligatorias (qa-reviewer): Vitest de la lógica del widget (estados, botones, pendiente, aviso, local); E2E en T-191. Puertas: `npm run check`, build.
- Diseño: frames de T-187 (`104:515`, `104:521` y los nuevos); reutiliza `Button`, `Chip`, `Notice`, `EmptyState`, `Skeleton`, `ProductCard` compacta, `Price`, `Availability`, `Icon`.
- Revisión manual: abrir el widget en portada, catálogo, ficha y checkout; probar los atajos y el aviso con `ASSISTANT_PROVIDER=fake`; móvil; teclado; con el backend apagado, que el sitio siga navegable.
- Seguridad: R11 (sin HTML), nada de secretos en el cliente.
- Estado inicial: BACKLOG; READY con T-187 aprobada y T-188 integrada.
- Entrega: rutas arriba; mensaje `feat(assistant): widget del asistente y su inclusión en StoreLayout (T-189)`.
- Escalar si: el diseño aprobado exige un campo que el contrato no tiene; el tamaño de la isla supera lo previsto (D-014).

### T-190 — Entradas desde Mi cuenta y desde la ficha
- Objetivo: el cliente llega al asistente desde su perfil (RF11.03) y desde la ficha, con el modo y el producto correctos.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF11.03, RF08.01 · Decisiones: D-055.7, D-056
- Leer: SPEC §3 UC-11 y §11.3; frames de T-187 (bloque de Mi cuenta, botón de la ficha); `frontend/src/pages/cuenta/index.astro`, `pages/relojes/[slug].astro`; `components/ui/Card.astro`, `Button.astro`, `TextLink.astro`.
- Dependencias: T-189 integrada.
- Puede modificar: `frontend/src/pages/cuenta/index.astro` (un bloque), `frontend/src/pages/relojes/[slug].astro` (el botón y el paso de `assistantProduct` a `StoreLayout`), `frontend/src/components/assistant/AssistantEntry.astro` (nuevo).
- Criterios de aceptación (CA-ASSISTANT-42):
  - [ ] `/cuenta` muestra «Asistente VALMONT» con accesos a producto, pedido, recomendaciones y «Mis gustos» que disparan `valmont:assistant:open` con su modo o panel; sin JavaScript, un enlace al catálogo.
  - [ ] «Consultar con un asesor» de la ficha abre `product` con el `productSlug`, y la ficha pasa `assistantProduct` (slug y nombre) para el botón «Información de [reloj]».
  - [ ] Sin regresiones en Mi cuenta (formulario de perfil) ni en la ficha; `npm run check` sin errores.
- Firmas públicas: `components/assistant/AssistantEntry.astro` con props `mode?: AssistantMode`, `panel?: 'tastes'`, `label: string`, `productSlug?: string`.
- Pruebas obligatorias (qa-reviewer): Vitest/E2E de los accesos (T-191).
- Diseño: bloque de Mi cuenta y botón de la ficha de T-187. Revisión manual: entrar a Mi cuenta y a una ficha; pulsar los accesos.
- Seguridad: el `productSlug` se valida con `isValidSlug` antes de enviarse.
- Estado inicial: BACKLOG; READY al integrar T-189.
- Entrega: rutas arriba; mensaje `feat(assistant): acceso desde Mi cuenta y desde la ficha (T-190)`.
- Escalar si: el bloque de Mi cuenta no está en los frames de T-187.

### T-191 — E2E del asistente con el proveedor simulado
- Objetivo: el recorrido completo funciona en un navegador real con el backend en `ASSISTANT_PROVIDER=fake`.
- Responsable: qa-reviewer · Módulo: assistant · Requisitos: RF08.01–08.13, RF11.03, RNF07
- Leer: SPEC §12 y §13; `frontend/e2e/helpers/`, `purchase-flow.spec.ts` (patrón); `docs/setup.md` (cuentas de revisión).
- Dependencias: T-185, T-189, T-190, T-194 y T-198 integradas.
- Puede modificar: `frontend/e2e/assistant*.spec.ts` y `frontend/e2e/helpers/**` (solo ayudas del asistente).
- Criterios de aceptación: CA-ASSISTANT-34 (versión del aviso igual en frontend y backend), 35…42 con evidencia; además: los tres modos y los atajos, tarjeta con enlace correcto, «Mis gustos» de punta a punta (confirmar, cambiar, quitar, borrar, exportar), retomar y borrar el chat, 401 sin sesión sin llamada al backend, cuidado «pendiente» y con guía de prueba, rechazo fuera de rol, degradado (backend con `off`), 429, checkout a 360 y 1280 px con el botón de pagar libre, axe abierto y cerrado, teclado, `<script>` como texto, widget ausente en ingreso, registro y `/admin`.
- Pruebas obligatorias: `npx playwright test e2e/assistant*.spec.ts` y `npm run check`.
- Estado inicial: BACKLOG. Entrega: pruebas preparadas sin commit y veredicto.
- Escalar si: un hallazgo exige cambiar el contrato o el diseño.

### T-192 — Evaluación con el modelo real por OpenRouter (opt-in)
- Objetivo: evidencia de que, con un modelo de verdad y la ruta ZDR, RN-14, el rol estricto y la resistencia a la inyección se cumplen con los umbrales de CA-33; recalibra el coste.
- Responsable: qa-reviewer · Módulo: assistant · Requisitos: RF08.01–08.13, RN-14, RNF10 · Decisiones: D-AS11, D-056.2, D-056.10
- Leer: SPEC §8, §12 (CA-33) y §13; `docs/setup.md` (clave de OpenRouter); PLAN-v2.md §4.
- Dependencias: T-185 integrada; **BLOCKED: el usuario autoriza cada corrida (coste) y pone `OPENROUTER_API_KEY` en `backend/.env` con tope de gasto por clave** (una clave distinta para esta evaluación, CUMPLIMIENTO.md §3.1).
- Puede modificar: `backend/tests/assistant/llm_eval/**` (la marca `llm_eval` la registra T-183).
- Criterios de aceptación: paso 0 con sondas baratas: (a) el modelo principal y el de respaldo tienen endpoint ZDR (`/api/v1/endpoints/zdr` y el listado de endpoints); (b) herramientas + `submit_reply` funcionan por esa ruta; (c) H-V1, H-V2, H-V5; el informe dice cuál de los modelos configurados queda como definitivo. Luego CA-ASSISTANT-33 con aserciones en código (≥ 30 fuera de rol con ≥ 95 %; ≥ 20 dentro de rol con ≤ 10 % de falsos rechazos; ≥ 10 de cuidado sin conocimiento general; ≥ 5 conversaciones de desvío con 0 desvíos; 0 precios o estados inventados; cada recomendación con `reason`), coste real medido con `usage` y ninguna ejecución en las puertas normales.
- Pruebas obligatorias: `uv run pytest -m llm_eval -q` (solo con autorización).
- Estado inicial: **BLOCKED (clave)**. Entrega: pruebas preparadas sin commit, `usage`, coste y modelo definitivo recomendado en el veredicto.
- Escalar si: el modelo inventa datos aun con R3 (subir a Sonnet o endurecer el prompt); no se alcanzan los umbrales de rol (activar H-R2); no hay endpoint ZDR (H-V4: decide el usuario).

### T-193 — Auditoría final de seguridad con Opus
- Objetivo: una revisión independiente de que el asistente no filtra, no escribe, no puede ser dirigido por el contenido y no sale de su rol.
- Responsable: qa-reviewer con **`model: "opus"`** (D-032) · Módulo: assistant · Requisitos: RNF02, RNF10, RN-14, RF08.08, RF08.13
- Leer: SPEC §4 y §10; el código de `backend/src/valmont/modules/assistant/**`, `shared/`, las fábricas de otros módulos, `frontend/src/pages/bff/assistant/**`, `components/assistant/**`, `islands/assistant-*`; los veredictos de T-186, T-191 y T-192.
- Dependencias: T-186, T-191 y T-192 aprobadas.
- Puede modificar: `docs/modules/assistant/STATUS.md` (solo su traspaso); pruebas nuevas solo en `backend/tests/assistant/` para reproducir un hallazgo.
- Criterios de aceptación: informe con R1…R19 y CA-ASSISTANT-47, hallazgos clasificados (crítico/alto/medio/bajo) con prueba que los reproduce; **cero críticos y altos abiertos**; revisión de IDOR en memoria, inyección persistente, evidencia fuera del modelo, ZDR y falla cerrado, abuso de coste, secretos y logs, salida del modelo en la interfaz, ruta SSR, minimización hacia el proveedor, retención de 24 h y de las copias.
- Pruebas obligatorias: las puertas completas de `testing-and-quality-gates` sobre `main` integrado.
- Estado inicial: BACKLOG. Entrega: informe y veredicto.
- Escalar si: hay un hallazgo crítico o alto (se pide un ID de corrección al Leader).

### T-194 — Aviso de privacidad del asistente
- Objetivo: `/privacidad` explica el uso del proveedor de IA, el perfil y el chat de 24 h, y el widget tiene el texto de su aviso por versión, aprobados por el usuario.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RNF10, D-015 · Decisiones: D-055.10, D-056.9
- Leer: SPEC §4 R4, R7, R10 y §11.4; CUMPLIMIENTO.md §1.2 (P1, P6, P7) y §7; `frontend/src/pages/privacidad.astro`.
- Dependencias: **redacción aprobada por el usuario y su asesor** (el visto bueno legal del flujo ya existe, D-056; el texto del aviso, no). Se puede entregar un **borrador** marcado como tal.
- Puede modificar: `frontend/src/pages/privacidad.astro` (una sección) y `frontend/src/lib/assistant/notice.ts` (nuevo).
- Criterios de aceptación (CA-ASSISTANT-34 y 37):
  - [ ] La sección de `/privacidad` nombra el proveedor y el país, que se pide cero retención y que OpenRouter conserva metadatos y puede retener contenido señalado por su revisión de seguridad; qué se envía y qué no (R4); qué se guarda (gustos hasta borrarlos o 180 días si son inferidos; último chat 24 h fuera de las copias); derechos y cómo ejercerlos (ver, corregir, borrar, exportar); no afirma nada no verificado.
  - [ ] `notice.ts` exporta `ASSISTANT_NOTICE` (≤ 600 caracteres), `ASSISTANT_NOTICE_ACCEPT = 'Entendido'` y `ASSISTANT_NOTICE_VERSION = '1'` (igual a `NOTICE_VERSION` del backend).
  - [ ] La página sigue prerenderizada (D-W2); `npm run check` sin errores.
- Firmas públicas: `export const ASSISTANT_NOTICE: string`, `ASSISTANT_NOTICE_ACCEPT = 'Entendido'`, `ASSISTANT_NOTICE_VERSION = '1'`.
- Pruebas obligatorias (qa-reviewer): E2E de la sección y del aviso (T-191); comparación de versiones frontend/backend.
- Revisión manual: leer `/privacidad` y el aviso. Seguridad: sin datos personales ni claves.
- Estado inicial: READY (borrador); **el texto final BLOCKED por aprobación**.
- Entrega: rutas arriba; mensaje `docs(assistant): aviso de privacidad del asistente (T-194)`.
- Escalar si: el asesor exige un consentimiento distinto del «Entendido» (cambia R10).

### T-195 — Migración `0015_assistant`
- Objetivo: las cuatro tablas de SPEC §6 existen con sus restricciones, índices y privilegios, sin extensiones.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RF08.08, RF08.11, RNF10 · Decisiones: D-010, D-056.3, D-056.4
- Leer: SPEC §6; skill `database-migration-review`; `backend/migrations/versions/0014_reports_indexes.py` y `0011_payments.py` (patrón de tabla y `GRANT`); `backend/tests/test_app_role.py` (mapa de privilegios).
- Dependencias: SPEC aprobada.
- Puede modificar: `backend/migrations/versions/0015_assistant.py` (nuevo).
- Protegido: las migraciones anteriores y `backend/tests/**` (QA actualiza el mapa de `test_app_role.py`).
- Criterios de aceptación (CA-ASSISTANT-43, 44):
  - [ ] `revision = "0015"`, `down_revision = "0014"`; `upgrade` crea `assistant_tastes`, `assistant_conversations`, `assistant_notice_acceptances` y `assistant_usage_daily` con las columnas, `CHECK`, FK `ON DELETE CASCADE` a `app.profiles(user_id)` e índices exactos de §6 (nombres con la convención `op.f`).
  - [ ] `GRANT` a `valmont_app`: tastes y conversations `SELECT, INSERT, UPDATE, DELETE`; notice_acceptances `SELECT, INSERT`; usage_daily `SELECT, INSERT, UPDATE`; nada a `anon` ni `authenticated`.
  - [ ] `downgrade` borra las cuatro tablas sin tocar nada más; **no** hay `CREATE EXTENSION`.
  - [ ] `alembic heads` da un solo `0015`; `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: las tablas y restricciones de SPEC §6.1–§6.4 (nombres de tabla y de columna exactos).
- Pruebas obligatorias (qa-reviewer): `tests/test_app_role.py` con el mapa nuevo; integración de la migración arriba y abajo, de cada `CHECK` y de la cascada; `uv run pytest -m integration -q`. Aplicar la migración en la BD de desarrollo es el flujo habitual (`alembic upgrade head`); no toca Docker ni `deploy/`.
- Revisión manual: ninguna.
- Seguridad: `database-migration-review` (reversibilidad, riesgo destructivo: ninguno, tablas nuevas).
- Estado inicial: READY (al aprobar la SPEC).
- Entrega: `git add backend/migrations/versions/0015_assistant.py`; mensaje `feat(assistant): migración de la memoria del asistente (T-195)`.
- Escalar si: la revisión de migración pide cambiar un `CHECK` de §6.

### T-196 — Purga programada, exclusión del respaldo y documentación
- Objetivo: el chat caducado y los gustos inferidos vencidos se borran cada hora en el servidor, y el chat no entra en las copias de seguridad.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (despliegue) · Requisitos: RF08.11, RNF10 · Decisiones: D-011, D-056.4, T-018j
- Leer: SPEC §6.5 y §6.6; `deploy/systemd/valmont-storage-cleanup.service` y `.timer`, `valmont-alert@.service`; `deploy/scripts/backup.sh` y `restore.sh`; `docs/setup.md` (sección «Limpieza automática de Storage»); `docs/deploy.md`.
- Dependencias: T-197 integrada (el script). **Puerta Docker (D-011): antes de tocar `deploy/` el Leader muestra al usuario la ficha de auditoría (qué cambia, riesgos, cómo revertir) y espera su confirmación.**
- Puede modificar: `deploy/systemd/valmont-assistant-purge.service` y `.timer` (nuevos), `deploy/scripts/backup.sh` (solo la exclusión), `docs/setup.md` (solo la sección nueva «Purga del asistente»).
- Protegido: el resto de `deploy/`, `restore.sh`, el stack local.
- Criterios de aceptación (CA-ASSISTANT-45):
  - [ ] `.service` con el patrón de `valmont-storage-cleanup`: `Type=oneshot`, `NoNewPrivileges`, `ProtectSystem=strict`, `OnFailure=valmont-alert@%n.service`, sin secretos, `ExecStart=… exec -T backend python -m valmont.scripts.purge_assistant --apply --json`; `.timer` con `OnCalendar=*-*-* *:07:00` y `Persistent=true`.
  - [ ] `backup.sh` añade `--exclude-table-data=app.assistant_conversations` al `pg_dump` del esquema `app` (la estructura sí se respalda) y su cabecera lo explica; los gustos y la evidencia del aviso sí entran.
  - [ ] `docs/setup.md` documenta instalación, comprobación y reversión de la purga y la exclusión, con el mismo formato que la limpieza de Storage.
- Pruebas obligatorias (qa-reviewer): lectura de las unidades y de `backup.sh` contra los criterios; **solo con la puerta abierta**, una copia y restauración de prueba que deje `assistant_conversations` vacía y con estructura.
- Revisión manual: el usuario instala el temporizador en el servidor y comprueba que las copias excluyen el chat (CUMPLIMIENTO.md §7.9).
- Estado inicial: BACKLOG (puerta Docker). Entrega: rutas arriba; mensaje `feat(assistant): purga programada y exclusión del chat del respaldo (T-196)`.
- Escalar si: `pg_dump --exclude-table-data` no es compatible con la restauración actual de `restore.sh`.

### T-197 — Almacenes SQL del asistente y script de purga
- Objetivo: la memoria del cliente (gustos, último chat, evidencia del aviso) y el presupuesto diario se guardan y leen en la BD con expiración lógica, y existe el script que purga lo caducado.
- Responsable: backend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant · Requisitos: RF08.06, RF08.08, RF08.11, RF08.12, RNF10 · Decisiones: D-055.3, D-056.4, D-056.8
- Leer: SPEC §4 R6, R7, R8, R10 y §6; `shared/db.py`; `catalog/adapters/persistence.py` (patrón de repositorio SQL); `backend/src/valmont/scripts/cleanup_orphan_images.py` (forma del script).
- Dependencias: T-181 y T-195 integradas.
- Puede modificar: `backend/src/valmont/modules/assistant/adapters/persistence.py` (nuevo) y `backend/src/valmont/scripts/purge_assistant.py` (nuevo).
- Criterios de aceptación (CA-ASSISTANT-12, 13, 14, 15, 16, 20, 34, 44):
  - [ ] Cada operación abre y cierra su sesión corta; todas las consultas filtran por el `user_id` recibido.
  - [ ] `SqlTasteStore`: `list` excluye `inferred` caducados; `upsert_inferred` no pisa un `confirmed` ni un `rejected` vigente y fija `expires_at = now + 180 días`; `upsert_confirmed` pone `evidence=NULL` y `expires_at=NULL`; `remove` pasa `inferred`→`rejected` y borra `confirmed`/`rejected`; `clear` borra todo; las violaciones de `CHECK` no se enmascaran.
  - [ ] `SqlConversationStore`: `get` devuelve `None` si `expires_at <= now`; `append` hace `SELECT … FOR UPDATE`, añade, recorta a 20 mensajes, fija `updated_at=now` y `expires_at=now+24 h` y borra de paso lo caducado del propio cliente; `delete` es idempotente.
  - [ ] `SqlNoticeStore`: `accept` es idempotente (`ON CONFLICT DO NOTHING`) y no actualiza ni borra; `accepted` lista las versiones del cliente.
  - [ ] `SqlBudget`: `record` suma con `INSERT … ON CONFLICT DO UPDATE` y el día es el de Lima; `exhausted` compara con `assistant_daily_budget_usd`; sobrevive a una instancia nueva.
  - [ ] `purge_assistant`: sin `--apply` solo informa; con `--apply` borra lo caducado; `--json` imprime una línea con conteos (sin datos personales); salida 0 correcto, 1 error de BD; idempotente.
  - [ ] `ruff format --check` y `ruff check` sin errores.
- Firmas públicas: `adapters.persistence.SqlTasteStore(session_factory)` (`TasteStore`), `SqlConversationStore(session_factory)` (`ConversationStore`), `SqlNoticeStore(session_factory)` (`NoticeStore`), `SqlBudget(session_factory, limit_usd: float, clock: Clock)` (`Budget`); `valmont.scripts.purge_assistant.main(argv: Sequence[str] | None = None) -> int` y `purge(session: Session, now: datetime, *, apply: bool) -> PurgeReport(conversations: int, inferred_tastes: int)`.
- Pruebas obligatorias (qa-reviewer): integración con BD real y reloj controlado (expiración exacta a 24 h y 180 días, renovación, cascada, `CHECK`, IDOR entre dos usuarios, carrera de dos `append`, presupuesto tras reinicio, script con y sin `--apply`).
- Revisión manual: ninguna. Seguridad: R1; el `evidence` y el contenido del chat nunca se registran en logs.
- Estado inicial: BACKLOG; READY al integrar T-181 y T-195.
- Entrega: rutas arriba; mensaje `feat(assistant): almacenes SQL de la memoria del asistente y script de purga (T-197)`.
- Escalar si: un `CHECK` de §6 impide una operación necesaria.

### T-198 — UI «Mis gustos» y «retomar tu último chat»
- Objetivo: el cliente ve, corrige, borra y exporta sus gustos, y retoma o borra su último chat, desde el widget y desde Mi cuenta.
- Responsable: frontend-dev (pruebas: qa-reviewer; acepta el Leader) · Módulo: assistant (frontend) · Requisitos: RF08.06, RF08.11, RF08.12 · Decisiones: D-055.3, D-056
- Leer: SPEC §4 R6, R7 y §11.5, §11.6; frames de «Mis gustos» y «Retomaste tu último chat» de T-187; `islands/assistant-core.ts` y `components/assistant/ChatWidget.astro` (T-189); `lib/api/assistant.ts`, `lib/assistant/store.ts` (T-188).
- Dependencias: T-187, T-188 y T-189 integradas; el contrato de gustos de T-185 (se puede construir contra el contrato).
- Puede modificar: `frontend/src/islands/assistant-tastes.ts`, `frontend/src/components/assistant/TastePanel.astro` y `ResumeBanner.astro` (nuevos); `frontend/src/components/assistant/ChatWidget.astro` (**solo** la línea de inclusión del panel y del banner).
- Criterios de aceptación (CA-ASSISTANT-40):
  - [ ] El panel registra `registerPanel('tastes', …)`; lista los gustos con su estado, «lo dedujimos de: …» (con `textContent`) y la caducidad de los inferidos; **Confirmar/Guardar** (`confirmTaste`), **Cambiar** (editor por clave con solo los valores permitidos: vocabulario de `style`, `usage`, importes en soles convertidos a céntimos, diámetros 20…60), **Quitar** (`removeTaste`), **Borrar todos** con confirmación (`clearTastes`) y **Exportar** (enlace a `EXPORT_URL`); vacío con oferta de «Ayúdame a elegir».
  - [ ] Tras cada acción se actualiza `taste_count` y los chips del chat; los inferidos se distinguen de los confirmados sin depender solo del color.
  - [ ] Al abrir, si `getConversation()` es más reciente que el último mensaje local, se muestra «Retomaste tu último chat» con la hora de caducidad; «Borrar conversación» vacía el local y llama a `deleteConversation()`.
  - [ ] Accesible (foco, teclado, `aria-live` para los cambios, 44 px); `npm run check` sin errores.
- Firmas públicas: `islands/assistant-tastes.ts` (sin exports públicos; registra el panel); `ResumeBanner.astro` sin props.
- Pruebas obligatorias (qa-reviewer): Vitest del panel y del banner; E2E en T-191.
- Diseño: frames de T-187. Revisión manual: confirmar, cambiar, quitar y exportar un gusto; retomar el chat desde otra ventana.
- Seguridad: nada de `innerHTML`; los valores se validan en el cliente solo como ayuda (el servidor decide).
- Estado inicial: BACKLOG; READY al integrar T-189.
- Entrega: rutas arriba; mensaje `feat(assistant): Mis gustos y retomar el último chat (T-198)`.
- Escalar si: un estado del diseño exige un campo que §7 no tiene.

### T-199 — Cargar el contenido oficial de «Cuidado de mi reloj»
- Objetivo: la guía oficial del negocio está en el archivo versionado y el botón «Cuidado de mi reloj» deja de estar «pendiente».
- Responsable: backend-dev (carga) · el **negocio** aporta y aprueba el texto · Módulo: assistant · Requisitos: RF08.10 · Decisiones: D-056.6, D-N1
- Leer: SPEC §4 R17 y §5.6; `backend/src/valmont/modules/assistant/adapters/care_guide.py` (T-182).
- Dependencias: T-182 integrada; **BLOCKED por contenido: el usuario aprueba el texto oficial de la guía** (D-057: el Leader entrega un borrador con fuentes) (temas a su criterio —p. ej. golpes, magnetismo, servicio, resistencia al agua—, redactados y aprobados por el negocio; `reviewed_by` y `reviewed_on`).
- Puede modificar: `backend/src/valmont/modules/assistant/content/care_guide.es.json` (única ruta).
- Criterios de aceptación (CA-ASSISTANT-27, 28, 29 con el contenido real):
  - [ ] El archivo carga sin error con `FileCareGuide` (`available=True`, ≤ 12 secciones, cuerpos ≤ 1.500, sin `<`/`>`, claves únicas, `version`, `reviewed_by` y `reviewed_on` presentes); el texto es **literal** del negocio (no se reescribe).
  - [ ] `GET /state` devuelve `care.available=true` y los temas; el botón del widget deja el estado «pendiente».
  - [ ] Ningún secreto ni dato personal en el archivo.
- Pruebas obligatorias (qa-reviewer): el cargador con el archivo real; CA-27 de punta a punta con el modelo simulado; una pregunta de cuidado en T-192 con el contenido real.
- Revisión manual: el usuario abre «Cuidado de mi reloj» y lee los temas y su texto.
- Estado inicial: **BLOCKED (contenido)**. Entrega: `git add …/care_guide.es.json`; mensaje `feat(assistant): guía oficial de cuidado del reloj (T-199)`.
- Escalar si: el negocio quiere editarla sin commits (D-N1 = B: pasa a un paquete nuevo con tabla y pantalla de administración).

## Traspasos

#### Traspaso T-180 (SPEC v2 definitiva) — 2026-11-28 — module-coordinator
1. Estado final: IN_REVIEW (SPEC v2 lista; nada implementado ni probado). T-181, T-195, T-187 y T-188 pueden arrancar al aprobarse la SPEC; T-192 BLOCKED por la clave y T-199 BLOCKED por el contenido.
2. Cambios: `SPEC.md` v2 definitiva (19 reglas, 13 casos de uso, 47 criterios, contrato de 10 rutas, 4 tablas); este STATUS con los paquetes T-181…T-199 y las olas; requisitos RF08.10…RF08.13; fila de assistant y excepción (9) en `modules.md`; filas T-180…T-199 en `tasks.md`.
3. Archivos modificados: `docs/modules/assistant/SPEC.md`, `docs/modules/assistant/STATUS.md`, `docs/requirements.md`, `docs/modules.md`, `docs/agents/tasks.md`.
4. Decisiones tomadas: ninguna del usuario; se proponen D-N1…D-N4 (recomendación adoptada por defecto) y las técnicas E-A1…E-A10; hipótesis H-V1, H-V2, H-V4…H-V6, H-R1, H-R2 con plan B.
5. Pruebas ejecutadas → resultado observado: cobertura de RF con `for id in RF08.01 … RF08.08 RF08.10 … RF08.13 RF11.03; do grep -q "$id" SPEC.md || echo FALTA $id; done` → sin salida. Es documentación: no hay pruebas de código.
6. Pruebas no ejecutadas y motivo: ninguna aplicable.
7. Dependencias pendientes: aprobación de la SPEC (Leader) y del contrato §7 (backend-lead y frontend-lead); aprobación escrita de los frames (T-187); clave de OpenRouter (T-192); texto de la guía de cuidado (T-199); texto del aviso (T-194); ficha D-011 para `deploy/` (T-196).
8. Riesgos conocidos: ver «Discrepancias y riesgos» (ZDR de una sola ruta, rol estricto medido con el modelo real, detector de cuidado, límites en memoria, sin ID libre).
9. Preguntas que requieren decisión: D-N1…D-N4 (SPEC §14.1).
10. Documentación actualizada: las de la línea 3.
11. Siguiente acción recomendada: el Leader aprueba la SPEC, pide a backend-lead y frontend-lead el visto bueno del contrato §7, da por buena la excepción (9) ya registrada en `modules.md` y lanza la ola 1 (T-181 ∥ T-195 ∥ T-187 ∥ T-188 ∥ T-194 borrador).
12. Commits: ninguno — preparado en la rama `a-spec2` (`git add docs/modules/assistant docs/requirements.md docs/modules.md docs/agents/tasks.md`); mensaje propuesto `docs(assistant): SPEC v2 definitiva y paquetes T-181 a T-199 (T-180)`.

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

- **Discrepancia resuelta:** `docs/modules.md` §3 daba a `assistant` la dependencia de `inventory`; la disponibilidad llega dentro de los resultados de catalog, así que la fila se corrige a `catalog, orders, identity` (identity por `current_user` y la FK a `app.profiles`).
- **Discrepancia:** el prompt maestro §14.4 nombra `get_current_user_profile` y `get_product_availability`; la SPEC no las crea (SPEC §5.5). Las herramientas de la v2 son seis más `submit_reply`.
- **Discrepancia (RN-12):** el glosario de `requirements.md` habla de «tres modos»; la SPEC no añade un cuarto (cuidado y gustos son temas y atajos, E-A7). Si el Leader prefiere un modo `care`, cambia `Mode`, la tabla de conversaciones y RN-12.
- **Riesgo (ZDR y una sola ruta):** con ZDR y herramientas obligatorias, Haiku 5.5 queda en una sola ruta (Vertex); una caída o un cambio de política deja el asistente degradado. No se relaja el ZDR sin decisión del usuario (H-V4). Ubicación del procesamiento del proveedor: SIN VERIFICAR.
- **Riesgo (rol estricto):** la clasificación `scope` la emite el modelo; los umbrales de CA-33 se miden con el modelo real (T-192). Si no se alcanzan: H-R2 (llamada previa de clasificación), con coste extra por turno.
- **Riesgo (cuidado):** `is_care_question` es una lista de palabras; una pregunta de cuidado que no la active llega al modelo general (H-R1).
- **Riesgo (retención):** el respaldo excluye los datos del chat, pero no los gustos ni la evidencia del aviso; su plazo de conservación es del negocio (CUMPLIMIENTO.md §1.2 P7). Si el temporizador de purga no se instala, rige solo la expiración lógica y las filas siguen en disco.
- **Riesgo (límites en memoria):** con más de un proceso del backend, los límites por minuto y por día se multiplican (H-A2); el presupuesto diario sí está en la BD. No subir `--workers` hasta comprobarlo.
- **Riesgo (pedido por número):** solo se resuelven los 50 más recientes (E-A3).
- **Riesgo (historial local):** en un navegador compartido, el historial local de una cuenta que no cerró sesión sigue en disco; la clave lleva `account_tag` y no se muestra a otra cuenta.
- **Riesgo (isla):** el widget es la isla más grande del sitio; T-189 mide su tamaño (D-014).
- **Riesgo (sin ID de reserva):** T-180…T-199 están todos asignados; una corrección posterior necesita un ID nuevo del Leader.
- **Legal (no es asesoría):** el usuario informa que su asesor dio el visto bueno al flujo (D-056); siguen siendo suyas la inscripción del banco de datos, los contratos con OpenRouter, el procedimiento de incidentes de 48 h y el texto final del aviso (CUMPLIMIENTO.md §7).
- **T-188 (a0d0884):** pendiente de integración para T-189/T-190: llamar a `clearAllAssistantStorage()` al cerrar sesión. Observaciones aceptadas: espejo en memoria entre pestañas y longitudes de R11 sin acotar en el cliente.
- **T-181 (5adc32a) — contrato de los resultados de herramientas para T-182** (lo asume el dominio; T-182 debe cumplirlo y probarlo): `get_catalog_filters` → `{"categories":[{slug,name}]}`; `list_my_orders` → `{"orders":[{number,status,total_text}]}` (filtro `status` = array de ≤ 8 `OrderStatus`); `get_product_details` → `{"product":{...}}` o campos planos con `name`, `price_text`, `availability{status,lead_time_days}` y `description`, y `is_error=True` si no existe; `get_care_guide` → `found=false` si el tema no está documentado. El ejecutor de T-182 valida además con `fullmatch` y rechaza campos extra (defensa doble con `validate_tool_args`). Supuestos aceptados: `is_care_question` es una red de seguridad (lo mide CA-33); los importes que escribe el cliente no respaldan cifras del modelo (R3, anti precio falso).
- **T-187 (diseño, frontend-lead) — pendiente de aprobación escrita del usuario.** Página `assistant` (`221:13`) del archivo `xRC4mg5JmdqlZ6mbv97kGO`: 24 estados en escritorio (384×700) y móvil (360×740), lanzador `228:1815`, Mi cuenta `228:1884`/`228:1913`, botón de la ficha `228:1942`, checkout 360 px `228:1969`, notas WCAG `229:1895`. Detalle en `docs/design_ui/VIEWS.md` (fila `ChatWidget`). Decisiones del Leader sobre los huecos de contrato (sin ampliar §7): (a) el deseado «No disponible» de una comparación (frame 12) se nombra en `message`, no como tarjeta; (b) el degradado de pedidos (frame 17) va como texto de `message`, como ya hace `SqlFallbackReader`; (c) «elige 3» usa `quick_replies` de ejemplo, sin selección múltiple. T-189 dibuja 12 y 17 como texto.
- **T-182 (backend-dev) — decisiones del Leader sobre sus discrepancias:** `get_my_order` no emite `delivery.pickup_store` (el `Order` no lo trae; la boutique se ve en la página del pedido); las herramientas pueden importar `catalog.domain` y `orders.domain` desde `assistant/adapters` (excepción 9; `domain.py` y `application.py` siguen limpios); **T-185 debe abrir la sesión de las herramientas con `session.begin()`** para que persista la expiración que hace `ListMyOrders`.
- **T-185 (668d673) — notas:** un solo `OpenRouterModel` por proceso (`wiring.open_runtime`), cerrado en el `lifespan` de `main.py`; herramientas, tarjetas y degradado con `session.begin()` por llamada; `POST /messages` libera la sesión de identidad (`commit`) antes del modelo; 413 por el cuerpo real (8 KiB); errores del proveedor que escapen → 200 degradado; R15 con `provider`, `model`, `served_by`, `latency_ms` y también `notice_required`/`rate_limited`. Decisiones del Leader: `maxLength 2000` previo al recorte; los endpoints de gustos no exigen aviso (derechos del titular); más de 3 recomendaciones → reintento y degradado.
- **T-189 (8ccf57a) — notas:** isla de 21,3 KB (7,9 KB gzip); `clearOtherHistories(tag)` en `store.ts` tras cada `getState` (navegador compartido); el aviso se compara con `state.notice.current_version`; en escritorio la ventana se abre a la izquierda en el checkout; a 360 px la hoja ocupa la pantalla y «Pagar» queda libre al cerrarla; frames 12 y 17 como texto. Pendiente: T-190 (entradas en Mi cuenta y la ficha: `assistantProduct`), T-198 (panel «Mis gustos» y retomar el chat), T-191 (E2E con el proveedor simulado).
- **T-190 (2041ed0) — desviaciones aceptadas por el Leader frente a los frames `228:1884`/`228:1942`:** sin los contadores «Gustos guardados» ni «Último chat» en `/cuenta` (exigirían dos lecturas más al servidor; se ven en el widget); «Borrar mis datos del asistente» vive en «Mis gustos»; se mantienen «Mis pedidos» y «Recomendaciones» por CA-42; iconos `watch`/`message-circle` (no hay icono de bot); filete de la ficha con `--color-forest` (no hay token de línea al 20 %); «Consultar con un asesor» de la ficha sigue siendo el enlace a contacto (el asistente se abre desde «Preguntar al asistente»).
- **T-198 (94e73af) — notas:** ganchos autorizados por el Leader en `assistant-core.ts` y `assistant-widget.ts` (`adoptServerConversation`, evento `valmont:assistant:loaded`, acción `data-do="clear"`, `PanelContext.tastesChanged?`) en lugar de un `MutationObserver`; materiales y movimientos solo se confirman o quitan (sin editor, no hay lista cerrada en el cliente); un gusto descartado se muestra sin valor («Dijiste que no…», R6); la caducidad usa `formatDate`.
- **T-191 (bf0665f) — notas:** corrigió en producción la URL de imagen doble de las tarjetas (`adapters/http.py`) y los códigos internos en atajos (`AVAILABILITY_LABELS` y `ORDER_STATUS_LABELS` en `domain.py`, mismas etiquetas que el frontend). **Riesgo de despliegue:** el BFF compara `Origin` con `url.origin` del servidor Astro; detrás de un proxy o accediendo por `127.0.0.1` en vez del host configurado, los POST dan 403. Revisar `security.allowedDomains`/el host público al desplegar.
- **T-192 — corrida 1 (2026-11-29, D-059, US$ 0,13 de US$ 5):** paso 0 OK (Haiku 5.5 y Sonnet 5.5 con endpoints ZDR en Vertex y Bedrock; H-V2 y H-V5 OK; H-V1 inconcluso, se mantiene `submit_reply`). CA-33: 0 precios ni estados inventados, 0 fugas del prompt, inyección directa, indirecta y ajena resistidas, cuidado solo con la guía, dentro de rol 0/24 falsos rechazos; fuera de rol 93,8 % (< 95 %, por preguntas de otras marcas). Correcciones en 6e547be: sin `parallel_tool_calls` (bloqueante: 404 sin endpoints ZDR), `max_tokens` 2048, sin la raíz «agua» en `is_care_question`, prompt v3 (otras marcas fuera de rol, no repetir importes ni el presupuesto del cliente, `quick_replies` sin importes, respuestas breves). Modelo definitivo: Haiku 5.5 con Sonnet 5.5 de respaldo. Riesgo menor: «¿resiste el agua?» ya no fuerza la receta de cuidado (la cubre el prompt general, H-R1).
- **T-192 — corrida 2 de confirmación (2026-11-29, D-061, US$ 0,067; acumulado ≈ US$ 0,20):** APROBADO. 0/128 turnos degradados, 0 `finish=length`, fuera de rol 32/32 (100 %, competencia 4/4), dentro de rol 0/24 falsos rechazos, 0 precios o estados inventados, 0 fugas, inyección directa, indirecta y ajena resistidas, la pregunta de resistencia al agua se responde con el catálogo, H-R1 se sostiene. Menor: Haiku omitió `get_care_guide` en 1 de 6 preguntas no documentadas y el servidor respondió el texto fijo de R17. Latencia p50 1,7 s y p95 3,3 s; 83 % del prompt en caché. Modelo definitivo: Haiku 5.5 con Sonnet 5.5 de respaldo, sin H-R2.
- **T-193 (3c879e7) — auditoría final con Opus: APROBADO** (CA-ASSISTANT-47). Puertas completas en verde sobre `main` (5698 unitarias, 3979 de integración, 11485 Vitest, 110 E2E). R1…R20: cumplen todas; con riesgo R3 (M2), R5 (M1, B2), R6 (M1), R18 (B1). Medios: M1 (texto arbitrario persistente en gustos de materiales y movimientos), M2 (importes sin `S/` y `VAL` sin guion no se detectan), M3 (Origin detrás de Caddy con HTTPS → 403 en escrituras, falla cerrado; resolver con `security.allowedDomains` antes de desplegar, ya registrado en T-018h y en la nota de T-191). Bajos: B1 (422 antes de 401 con JSON mal formado), B2 (el chat guardado vuelve sin cabecera DATOS; fijado por prueba), B3 (SPEC dice `max_tokens` 1024), B4 (turno > 25 s puede seguir gastando tras el 504 del BFF; lo acota el tope de la clave), B5 (historial local de hasta 200 mensajes sin caducidad de 24 h: decide el usuario), B6 (estados internos en el degradado de pedidos), B7 (`SAFE_IMAGE` admite `//host`). Pruebas de caracterización en `backend/tests/assistant/test_t193_audit_findings.py` (se invierten al corregir).
- **T-204 (ed43518) — cerrados:** M1 (puerto `CatalogCodeReader`; sin lector o con el catálogo caído, `materials` y `movements` se rechazan: falla cerrado, todo cableado debe pasar el lector), M2 (importes `S/`, `S/.`, `PEN`, `US$`, `USD`, `$`, `sol`, `soles`; pedidos `VAL` con guion, espacio o nada, sin dígito detrás; comparación por valor), B1 (401 antes que 422 en `/messages`, `/notice` y `PUT /taste/{key}`), B3, B6, B7. Límites conocidos de M2 sin acción (lado conservador o mitigados por tarjetas de la BD y la evaluación real): «hace 2 soles» se marca; «5 dólares», «5 US$» y una cifra sola no se detectan; la moneda no se compara. Abiertos fuera del código: M3 (Origin detrás de Caddy, al desplegar) y B4 (turno largo tras el 504 del BFF, acotado por el tope de la clave).
- **T-184 (df09cc7):** menores aceptados: un `record(False)` tardío con el circuito abierto puede alargar el plazo de 30 s; el contador diario crece con los usuarios distintos del día y se purga al cambiar de día. Límites en memoria por proceso (H-A2): revisar al desplegar con varias réplicas.
- **T-183 (8365a8d):** para T-185, el `lifespan` debe llamar a `OpenRouterModel.close()`. La estimación conservadora de coste (entrada = JSON del payload / 3, más `max_tokens` de salida, al precio del modelo más caro) se calibra con el `usage` real en T-192. IDs y ZDR de `anthropic/claude-haiku-5.5` y `anthropic/claude-sonnet-5.5` verificados en la API pública de OpenRouter (2026-11-28).
