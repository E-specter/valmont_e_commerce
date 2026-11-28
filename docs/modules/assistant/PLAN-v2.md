# Asistente de IA — Plan v2 (para discutir con el equipo)

> **SUPERADO en parte por [SPEC.md](SPEC.md) v2 (2026-11-28, D-056):** sin embeddings ni `pgvector` (se descartan las tablas de perfiles de producto, el índice HNSW y `find_similar_products`; §3.2, §4.3 y §4.5 quedan como referencia para añadirlos después, SPEC §6.7), sin «Temporadas», ZDR estricto y rol estricto, aviso por cuenta y versión. Los paquetes definitivos están en [STATUS.md](STATUS.md). Lo demás de este plan se conserva como investigación y fuentes.

> Estado: **PROPUESTO** · Tarea: T-180 (plan v2, `IN_PROGRESS`, en revisión) · Base: D-055 (respuestas del usuario a D-AS1…D-AS11) · Sustituye a la SPEC v1 donde D-055 la contradice (ver §5) · Redactado: 2026-11-28 por module-coordinator · Cumplimiento y riesgos legales: [CUMPLIMIENTO.md](CUMPLIMIENTO.md)
>
> **No es asesoría legal.** Lo normativo de este plan y de CUMPLIMIENTO.md es un mapa técnico para llegar a la revisión del asesor del negocio, no una opinión jurídica.
>
> Cada dato externo lleva su fuente y la fecha de consulta (**2026-11-28**) en §13. Lo que no se pudo comprobar está marcado **SIN VERIFICAR**. Aquí no hay código, migraciones ni cambios en Docker: es un plan.

## 1. Resumen ejecutivo

**Qué se propone.** Pasar de un chat «sin memoria» (v1) a un **agente interno pequeño** que vive dentro del backend de Valmont, conoce al cliente y al producto, y recomienda con datos reales. Sigue siendo un asistente que **solo lee** el catálogo y los pedidos del propio cliente: lo nuevo es que **recuerda** (gustos y último chat) y **recomienda por similitud** (vectores).

**Las siete decisiones de fondo (todas del usuario, D-055):**

1. **Agente propio, no un framework.** Se toman *ideas* del enfoque «tipo Hermes» (perfil del usuario que se afina, memoria que el agente propone y la persona confirma, recetas fijas por tipo de consulta). No se instala ni se ejecuta Hermes Agent (§6).
2. **OpenRouter** como pasarela de modelos (Anthropic incluido), llamado con `httpx` (ya está en el proyecto): **cero dependencias nuevas**.
3. **Memoria en nuestra base de datos:** perfil del cliente (gustos confirmados, inferidos o rechazados), perfil del producto y su vector; en Supabase con la extensión `pgvector`.
4. **Retención:** el historial completo vive en el navegador; el servidor guarda **el perfil** y **el último chat 24 h** (para retomarlo desde otro dispositivo), con borrado automático.
5. **Todo con sesión** (exclusividad): sin sesión, el widget solo invita a ingresar. Respuesta completa, sin streaming.
6. **Widget en casi todas las páginas** (checkout incluido; no en ingreso, registro ni `/admin`), diseñado antes en Figma, en TypeScript sin framework, con aviso «Entendido» y botones de inicio rápido.
7. **Cumplimiento:** mínimo Perú (Ley 29733 y su reglamento), después EE. UU. y la normativa ISO.

**Lo que cuesta (§8).** Con Haiku 5.5 en OpenRouter: **≈ US$ 0,006 por conversación de 6 mensajes** (≈ US$ 6 por 1.000 conversaciones, comisión de OpenRouter incluida). Con Sonnet 5.5 en las recomendaciones, ≈ US$ 30–60 por 1.000 conversaciones. Embeddings: **menos de US$ 0,01 por indexar todo el catálogo**. El tope duro de gasto lo pone el usuario en OpenRouter (§9).

**Lo que hay que saber antes de aprobar (los cuatro puntos que cambian el plan):**

- **«Cero retención» en Anthropic solo existe por Vertex (Google) y Bedrock (AWS), no por el endpoint de Anthropic directo** (§4.4). Con ZDR activado, Haiku 5.5 con salida estructurada solo tiene **una** ruta (Vertex): menos resiliencia, y la ubicación del procesamiento no se puede fijar (**SIN VERIFICAR**).
- **El perfil y el último chat son datos personales guardados en el servidor.** Esto convierte el módulo en un tratamiento con finalidad propia (perfilamiento): hay que **actualizar o registrar el banco de datos ante la ANPD** y revisar el aviso de privacidad. v1 evitaba todo esto al no guardar nada.
- **Tres botones del inicio rápido no están en los requisitos:** «Temporadas», «Cuidado de mi reloj» y «Mis gustos» (edición). Hacen falta datos o contenido que hoy no existen (§7.2). Requieren una decisión y, si se aprueban, requisitos nuevos (RF08.09…).
- **Con pgvector hay que tocar la puerta Docker (D-011) y la migración:** que la imagen local de Supabase tenga `vector` es **SIN VERIFICAR** (§4.5). No se ha ejecutado nada.

**Recomendación del coordinador:** aprobar el plan con las opciones marcadas «Recomendada» de §11; empezar por la ola 1 (dominio, migración y Figma), que no depende de ninguna cuenta externa; y **no arrancar T-183 ni T-192 hasta que el usuario cree la cuenta de OpenRouter con tope de gasto** (§9).

## 2. Arquitectura v2

### 2.1 Vista general

```mermaid
flowchart TD
    subgraph NAV["Navegador (TypeScript, sin framework)"]
        W["Widget: aviso, botones rápidos, chat, tarjetas, 'Mis gustos'"]
        H[("Historial completo<br/>IndexedDB / localStorage")]
        W <--> H
    end

    subgraph FE["Frontend SSR (Astro)"]
        B["Ruta propia bff/assistant/*<br/>exige sesión, añade el Bearer, Origin, 30 s"]
    end

    subgraph BE["Backend FastAPI — módulo assistant"]
        API["Endpoints /api/v1/assistant/*<br/>sesión obligatoria"]
        L["Límites · presupuesto diario · circuito"]
        A["Agente: bucle ≤ 4 rondas<br/>(recetas por modo)"]
        T["Herramientas de SOLO LECTURA<br/>catálogo · pedidos propios · similares · guía de cuidado"]
        V["Validador RN-14<br/>tarjetas y cifras desde la BD"]
        M["Memoria<br/>gustos · último chat 24 h"]
        D["Modo degradado<br/>SQL y texto fijo, sin modelo"]
        API --> L --> A
        A <--> T
        A --> V
        A <--> M
        L -. "falla / sin saldo / apagado" .-> D
        A -. "proveedor no responde" .-> D
    end

    subgraph DB["Supabase Postgres (esquema app)"]
        CAT[("catálogo · inventario · pedidos")]
        TAS[("assistant_tastes")]
        CON[("assistant_conversations<br/>caduca a las 24 h")]
        PRO[("assistant_product_profiles<br/>texto + vector pgvector")]
        USO[("assistant_usage_daily")]
    end

    OR["OpenRouter (EE. UU.)<br/>chat con herramientas + embeddings<br/>zdr, data_collection=deny"]
    LLM["Haiku 5.5 (principal) · Sonnet 5.5 (respaldo)<br/>vía Vertex con ZDR"]
    EMB["Modelo de embeddings"]

    W --> B --> API
    T --> CAT
    T --> PRO
    M --> TAS
    M --> CON
    L --> USO
    A -- "httpx" --> OR
    OR --> LLM
    OR --> EMB
    TIMER["Temporizador systemd<br/>(patrón T-018j)<br/>purga lo caducado"] --> CON
```

### 2.2 El bucle del agente (un turno)

1. **Entrada.** El navegador envía solo el mensaje nuevo (o el identificador de un botón rápido) y el contexto de pantalla (`product_slug`). **La identidad sale del token**; el cliente no manda `user_id` ni historial.
2. **Guardas.** Sesión válida, límites por usuario, presupuesto diario, circuito. Si algo falla: **429** o respuesta degradada, sin llamar al modelo.
3. **Contexto del turno** (lo arma el servidor, no el cliente): gustos del cliente (confirmados e inferidos no rechazados), **último chat** guardado (≤ 24 h, texto), fecha de Lima, producto en pantalla. Al modelo **no** viajan correo, nombre, teléfono, dirección, ids ni IP (se conserva R4 de la v1).
4. **Atajo determinista** (botones rápidos): «Mis pedidos» o «Información del producto» pueden resolverse con una lectura directa y plantilla, sin modelo cuando el usuario no escribe nada libre (ahorra coste y latencia).
5. **Bucle del modelo** (≤ 4 rondas, ≤ 8 llamadas de herramienta): el modelo pide herramientas de la **lista cerrada del modo**; el servidor valida argumentos y las ejecuta con una sesión de BD corta.
6. **Respuesta estructurada** (`ReplyDraft`): texto, `slug` recomendados con su `reason`, preferencias **inferidas** que el modelo propone, respuestas rápidas.
7. **Validación RN-14** (se mantiene R3 de la v1): las tarjetas las construye el backend desde la BD (precio y disponibilidad del momento); un importe o un número de pedido que no salió de una herramienta del turno se reintenta una vez y, si persiste, degrada.
8. **Memoria (código del backend, no del modelo):** las inferencias se guardan como `inferred` **solo si** están en la lista cerrada y no fueron rechazadas; el turno se añade al último chat (renueva las 24 h).
9. **Salida:** respuesta completa (sin streaming) con tarjetas, gustos actualizados y modo (normal o degradado).

> **Decisión de seguridad clave.** El modelo **no tiene ninguna herramienta que escriba**. Sigue siendo un lector. Quien escribe en el perfil es el backend, tras validar la respuesta (esquema cerrado, lista cerrada, sin claves sensibles). Así se conserva la garantía de la v1 («el peor caso es un texto incorrecto, no una escritura») aun con memoria persistente.

### 2.3 Herramientas (todas de solo lectura)

Se conservan las cinco de la v1 (`search_products`, `get_product_details`, `get_catalog_filters`, `list_my_orders`, `get_my_order`; SPEC §5.3) y se añaden dos:

| Herramienta nueva | Modos | Qué hace | Autorización y minimización |
|---|---|---|---|
| `find_similar_products` | product, recommendations | Recibe una **intención corta** (≤ 200 caracteres, saneada) o un `slug`; el backend obtiene su vector (consulta embebida o el del producto), busca los más cercanos entre productos **publicados** y devuelve `slug`, nombre, `price_text`, disponibilidad y la **razón estructurada** (atributos coincidentes). Los filtros duros (presupuesto, disponibilidad) se aplican **antes** en SQL | Pública dentro de la sesión; no devuelve vectores ni ids; el precio y el stock salen de la BD en la misma lectura (RN-14). El vector solo **ordena**: nunca se usa como fuente de precio ni de disponibilidad |
| `get_care_guide` | care | Devuelve un texto **curado** («cuidado de mi reloj»: golpes, magnetismo, servicio, resistencia al agua) escrito y revisado por el negocio; si el tema no está, lo dice | Contenido estático versionado en el repositorio o en BD, **no** conocimiento libre del modelo (decisión D-V6) |

Sin herramienta de perfil: el perfil se inyecta como contexto. Sin SQL libre, sin escritura, sin ids (R1, R2 de la v1).

### 2.4 Memoria y cómo se recupera la información

| Qué | Dónde | Cómo se usa | Cómo se recupera |
|---|---|---|---|
| **Perfil del cliente** (gustos) | `assistant_tastes` (servidor) | Se inyecta en cada turno como contexto cerrado (`confirmed`, `inferred`; lo `rejected` se envía como «no volver a inferir») | Lectura por `user_id` de la sesión; nada de búsqueda |
| **Último chat** | `assistant_conversations` (servidor, 24 h) y copia completa en el navegador | El servidor lo usa como contexto del modelo (más seguro que el historial enviado por el cliente: no se puede falsificar). Otro dispositivo lo recupera con `GET` | Lectura por `user_id` si `expires_at > now()` |
| **Historial completo** | Navegador (IndexedDB o `localStorage`, decisión de T-188) | Solo para mostrar al propio usuario | Lectura local |
| **Perfil del producto** | `assistant_product_profiles` (texto canónico + vector) | Búsqueda por similitud en `find_similar_products` | Filtro SQL (publicado, presupuesto) + orden por distancia coseno (`<=>`) |
| **Perfil del cliente como vector** | **No se guarda** (recomendado) | La «consulta de gustos» se **calcula al vuelo** desde los gustos confirmados y se embebe | Evita guardar un vector derivado de datos personales (OWASP LLM08, minimización). Opcional si se mide que hace falta (D-V8) |

**Perfil del producto.** Un texto canónico generado **de forma determinista** desde campos del catálogo publicado (nombre, categoría, movimiento, material, diámetro, resistencia, descripción recortada, especificaciones) —no escrito por el modelo— y su vector. Se recalcula cuando cambia el texto (huella `text_hash`). **No incluye precio ni stock** (cambian, y RN-14 los lee de la BD).

**Perfil del cliente.** Un registro por gusto (clave de la lista cerrada de la v1: `budget_min/max`, `style`, `usage`, `materials`, `movements`, `case_diameter_mm_min/max`), con estado `confirmed`, `inferred` o `rejected`, quién lo puso (`user`, `profile`, `model`) y la **evidencia visible** («lo dedujimos de: …»), para RF08.03 y RF08.06. **Nunca** se infieren salud, religión, origen, orientación, política, edad, género, estado civil ni terceros (RF08.08): el esquema cerrado lo impide, no el prompt.

### 2.5 OpenRouter y los modelos

- **Endpoint:** API de chat compatible con OpenAI (`tools`, `tool_choice`, `response_format`); mensajes de herramienta con `role: "tool"` y `tool_call_id`.
- **Modelos propuestos** (precios por millón de tokens; entrada/salida; consulta en vivo a la API de OpenRouter, §13):

| Rol | ID en OpenRouter | Entrada / salida | Notas |
|---|---|---|---|
| Principal | `anthropic/claude-haiku-5.5` | US$ 0,10 / 0,50 (caché leída 0,01) | herramientas y salida estructurada en Vertex, Azure y Anthropic; **no** en Bedrock |
| Respaldo y recomendaciones difíciles | `anthropic/claude-sonnet-5.5` | US$ 2 / 10 (caché 0,10) | idem |
| Escalada puntual (no por defecto) | `anthropic/claude-opus-5.5` | US$ 4 / 20 | solo auditoría o casos que Sonnet no resuelva |
| Alternativa barata (evaluar) | `openai/gpt-5-nano` o `openai/gpt-6-luna` | US$ 0,05 / 0,40 · US$ 0,10 / 0,50 | endpoint Azure con ZDR; calidad en español y obediencia a herramientas **SIN VERIFICAR** (T-192 la mide) |

- **Respaldo entre modelos:** `models: ["anthropic/claude-haiku-5.5", "anthropic/claude-sonnet-5.5"]` en la propia solicitud; OpenRouter pasa al siguiente si el primero falla. Combinado con `provider.allow_fallbacks`, `provider.order`, `provider.only` y `provider.ignore` se controla **qué proveedores** pueden ver los datos. v1 solo usaba el respaldo «al inicio del turno»; con OpenRouter la conmutación es del lado de la pasarela y **no** se puede garantizar que no ocurra a mitad de un bucle de herramientas: el bucle se rehace desde cero si cambia el modelo (decisión de T-183).
- **Privacidad por solicitud** (detalle en CUMPLIMIENTO.md §3): `provider: {"zdr": true, "data_collection": "deny", "require_parameters": true}`.
- **Coste real:** la respuesta incluye `usage` (tokens, tokens en caché y coste); el backend lo suma al presupuesto diario.
- **Caché de prompts:** `cache_control` (mínimo 512 tokens en Haiku 5.5 y Sonnet 5.5; lectura a 0,1× el precio de entrada en Haiku); `session_id` mantiene el mismo proveedor y por tanto el caché caliente.
- **Embeddings:** `POST /api/v1/embeddings` de OpenRouter (verificado), con el mismo `provider` de privacidad. Modelo propuesto: `openai/text-embedding-3-small` (1536 dimensiones, US$ 0,02/M, endpoint Azure con ZDR). Alternativas en §4.3.

### 2.6 Modo degradado (RF08.07)

Se conserva la R9 de la v1 y se amplía:

| Causa | Qué pasa | Sin modelo |
|---|---|---|
| OpenRouter caído, sin crédito (402), apagado, sin clave, circuito abierto, presupuesto del día agotado, respuesta no verificable | **200** con `degraded=true` y motivo | Tarjetas de `search_products` (texto + filtros), últimos 3 pedidos del usuario, gustos confirmados con enlace al catálogo filtrado |
| **Falla el embedding** o la tabla de vectores está vacía | La recomendación **sigue funcionando** sin vectores: filtros duros + búsqueda de texto de Postgres (`to_tsvector('spanish')`, que ya existe en catálogo) | Sin coste y sin proveedor |
| Falla la memoria (BD de perfiles) | El chat funciona sin contexto de gustos y avisa «no pude consultar tus gustos» | — |
| Sin sesión | El widget no llama a nada: muestra «Inicia sesión para usar el asistente» con el enlace a ingreso | — |

El sitio, el carrito y el pago **no dependen** del asistente.

## 3. Modelo de datos propuesto

> Es una **propuesta** para la SPEC v2 y la revisión de `database-migration-review`. Esquema `app`, como el resto (revocado a `anon` y `authenticated`; PostgREST no lo expone). Cada tabla nueva lleva su `GRANT` al rol `valmont_app` en su propia migración (`tests/test_app_role.py` lo exige). Nada se ejecuta aquí.

### 3.1 Tablas

**`app.assistant_tastes`** — perfil del cliente (un gusto por fila)

| Campo | Tipo | Regla |
|---|---|---|
| `user_id` | `uuid` | PK compuesta; FK → `app.profiles(user_id)` **ON DELETE CASCADE** (el borrado de la cuenta borra los gustos) |
| `key` | `text` | PK compuesta; `CHECK` contra la lista cerrada (8 claves de la v1) |
| `value` | `jsonb` | `NULL` si `status='rejected'`; forma validada por clave en la aplicación |
| `status` | `text` | `CHECK IN ('confirmed','inferred','rejected')` |
| `source` | `text` | `CHECK IN ('user','profile','model')` |
| `evidence` | `text` | ≤ 200 caracteres, visible al usuario; texto saneado |
| `created_at`, `updated_at` | `timestamptz` | |

Índice: la PK sirve (lectura por `user_id`). Retención: mientras exista la cuenta; los `inferred` **caducan a los 180 días sin confirmar** (propuesta, D-V9); botón «Borrar mis gustos».

**`app.assistant_conversations`** — último chat (una fila por usuario)

| Campo | Tipo | Regla |
|---|---|---|
| `user_id` | `uuid` | PK; FK → `app.profiles(user_id)` ON DELETE CASCADE |
| `mode` | `text` | `CHECK IN ('product','order','recommendations','care','general')` |
| `product_slug` | `text` | nulo; `^[a-z0-9-]{1,100}$` |
| `messages` | `jsonb` | arreglo de `{role, content, at, cards[]}`; solo `user` y `assistant`; ≤ 30 elementos y `CHECK (octet_length(messages::text) <= 24576)` |
| `created_at`, `updated_at` | `timestamptz` | |
| `expires_at` | `timestamptz` | `updated_at + 24 h` (se renueva con cada mensaje: «últimas 24 h de actividad», D-V4) |

Índice: `(expires_at)` para la purga. **No se guardan** resultados de herramientas, pedidos, direcciones ni nada del proveedor: solo lo que el usuario escribió y lo que el asistente le respondió, más los `slug` de las tarjetas.

**`app.assistant_product_profiles`** — perfil del producto y su vector

| Campo | Tipo | Regla |
|---|---|---|
| `product_id` | `uuid` | PK; FK → `app.products(id)` ON DELETE CASCADE |
| `profile_text` | `text` | ≤ 1.500 caracteres; determinista |
| `text_hash` | `char(64)` | para saber si hay que re-embeber |
| `embedding` | `extensions.vector(1536)` | dimensión fijada por el modelo (cambiar de modelo = nueva migración o columna paralela, D-V3) |
| `embedding_model` | `text` | p. ej. `openai/text-embedding-3-small` |
| `status` | `text` | `ok`, `stale`, `error` |
| `embedded_at` | `timestamptz` | |

**`app.assistant_usage_daily`** — control de coste que sobrevive al reinicio

| Campo | Tipo | Regla |
|---|---|---|
| `day` | `date` | PK (día de Lima) |
| `cost_usd_micros` | `bigint` | coste real reportado por OpenRouter, en millonésimas de dólar |
| `calls`, `degraded_calls` | `integer` | métricas |

Sin datos personales ni de usuario. Los contadores por minuto siguen **en memoria** (shortcut documentado, un solo proceso: lo que el usuario aceptó revisar).

### 3.2 Extensión e índices vectoriales

- **Extensión:** `CREATE EXTENSION IF NOT EXISTS vector SCHEMA extensions` dentro de la migración de Alembic, igual que ya se hace con `unaccent` en `0004_catalog.py` (esquema `extensions`, que PostgREST no expone). La sintaxis y el esquema `extensions` están verificados en la documentación de Supabase (§13). Como el tipo vive en `extensions`, la columna y las clases de operador se escriben **calificadas** (`extensions.vector(1536)`, `extensions.vector_cosine_ops`).
- **Dimensiones:** `vector` indexa hasta **2.000** dimensiones; con más (p. ej. 3.072) hay que usar `halfvec` (hasta 4.000) (README de pgvector, verificado). 1536 entra sin trucos.
- **Índice HNSW (preferido frente a IVFFlat):** `USING hnsw (embedding extensions.vector_cosine_ops)` con los valores por defecto de pgvector (`m=16`, `ef_construction=64`, `hnsw.ef_search=40`). IVFFlat obliga a construirlo con datos y a elegir `lists`; HNSW no.
- **Pero con un catálogo pequeño no hace falta índice.** Con cientos o pocos miles de relojes, la búsqueda **exacta** (recorrido secuencial) es más rápida y da recall perfecto. La migración incluirá el índice HNSW **definido pero desactivado por decisión** hasta superar ≈ 5.000 productos (umbral heurístico, **SIN VERIFICAR** para nuestro hardware; T-196 lo mide con `EXPLAIN`). Hay una trampa documentada: con un índice aproximado y un filtro (publicado, presupuesto), una consulta puede devolver **menos filas** de las pedidas; pgvector ≥ 0.8 ofrece `hnsw.iterative_scan` para corregirlo.
- **Versión:** la última versión de pgvector que leímos es la 0.8.7; qué versión trae **nuestra** imagen `supabase/postgres:17.6.1.136` es **SIN VERIFICAR**.

### 3.3 Retención de 24 h y borrado automático

Dos capas, para que la privacidad no dependa de que un temporizador funcione:

1. **Lógica (siempre):** toda lectura filtra `expires_at > now()`; un chat caducado **no existe** para la aplicación aunque la fila siga en disco. Cada escritura del asistente también borra **oportunamente** las filas caducadas del propio usuario.
2. **Física (temporizador, patrón T-018j):** un script `python -m valmont.scripts.purge_assistant_memory --apply --json` (misma forma que `cleanup_orphan_images`) borra `assistant_conversations` caducadas y los `inferred` vencidos. Se lanza con `deploy/systemd/valmont-assistant-purge.{service,timer}` (cada hora; `Persistent=true`, `OnFailure=valmont-alert@%n.service`, `NoNewPrivileges`, sin secretos, como `valmont-storage-cleanup`). Instalación y reversión se documentan en `docs/setup.md` con el mismo formato.
3. **Alternativa descartada:** `pg_cron` dentro de Supabase. No sabemos si nuestra imagen lo trae (**SIN VERIFICAR**) y el repositorio ya tiene un patrón operativo (systemd) con alertas.
4. **Desarrollo local:** no hay temporizador; rige la capa lógica y el script puede ejecutarse a mano (se añade a `scripts/review-up.sh` solo si el Leader lo aprueba).
5. **Copias de seguridad:** `deploy/scripts/backup.sh` guardará filas de chat hasta su expiración. Habrá que fijar cuánto se conservan los respaldos (CUMPLIMIENTO.md §1.6) o **excluir** `assistant_conversations` del respaldo (opción recomendada, D-V4).

## 4. Verificación de lo externo (OpenRouter y pgvector)

Todo con consulta del **2026-11-28**; las URL completas están en §13.

### 4.1 OpenRouter: API, herramientas y salida estructurada

| Punto | Estado | Detalle |
|---|---|---|
| API de chat compatible con OpenAI | **Verificado** | `tools`, `tool_choice` (`auto`/`none`/función), `parallel_tool_calls`; los argumentos llegan como **cadena JSON** y hay que validarlos; se debe limitar el número de iteraciones |
| Salida estructurada | **Verificado en parte** | `response_format` con `json_schema` y `strict`; el soporte es **por endpoint** y cambia con el tiempo; hay que enviar `require_parameters: true`. La API pública de endpoints indica que Haiku 5.5 y Sonnet 5.5 lo soportan en Vertex, Azure y Anthropic, **no** en Bedrock |
| Herramientas **y** salida estructurada a la vez | **SIN VERIFICAR** | La documentación de OpenRouter no trata la combinación. T-183 lo comprueba (hipótesis H-V1); si falla se usa una herramienta terminal `submit_reply` no forzada |
| `strict` en herramientas | **SIN VERIFICAR** | No aparece en la guía de herramientas de OpenRouter |
| Plugin «response healing» | Verificado (existe) | Solo no-streaming con `json_schema`; opcional |

### 4.2 OpenRouter: enrutamiento y respaldo

**Verificado** (página de provider routing): campos `order`, `allow_fallbacks` (por defecto `true`), `require_parameters` (por defecto `false`), `data_collection` (`allow` por defecto; `deny`), `zdr`, `only`, `ignore`, `quantizations`, `sort`, `preferred_*`, `max_price`; y el arreglo de primer nivel `models` para el respaldo entre modelos. El `max_price` **sí** puede impedir una solicitud: es un freno de coste por llamada.

### 4.3 OpenRouter: embeddings

**Sí ofrece API de embeddings** (verificado): `POST https://openrouter.ai/api/v1/embeddings`, `model` + `input` (cadena o arreglo para lotes), respuesta en formato OpenAI con `usage`; listado de modelos en `GET /api/v1/embeddings/models`; acepta el objeto `provider` (`data_collection`, `order`…). **No documenta** un parámetro `dimensions` (la dimensión depende del modelo; se comprueba con la longitud devuelta).

Opciones y su coste, dependencia y privacidad (precios por millón de tokens, de la API en vivo):

| Opción | Coste | Dependencia nueva | Privacidad | Comentario |
|---|---|---|---|---|
| **A. `openai/text-embedding-3-small` por OpenRouter** (recomendada) | US$ 0,02 · 1536 dims | Ninguna (`httpx`) | Endpoint **Azure con ZDR** | Solo viaja texto de catálogo (público) y la consulta de gustos. Calidad en español **SIN VERIFICAR** (T-196 la mide con ~20 pares) |
| B. `baai/bge-m3` | US$ 0,01 · multilingüe | Ninguna | Endpoints DeepInfra y Parasail con ZDR | Dimensiones **SIN VERIFICAR** (el listado de OpenRouter no las trae) |
| C. `qwen/qwen3-embedding-4b` | US$ 0,02 | Ninguna | DeepInfra (EE. UU.) con ZDR | idem |
| D. `google/gemini-embedding-2` | US$ 0,20 · 3072 dims en el ejemplo | Ninguna | Vertex (US) con ZDR | Más de 2.000 dimensiones: exige `halfvec` |
| E. Modelo local (`sentence-transformers`, `fastembed`) | US$ 0 por llamada | **Sí** (y CPU/RAM del servidor) | Nada sale del servidor | Prohibido por D-055 (sin dependencias nuevas) salvo nueva aprobación |
| F. Función de borde de Supabase con un modelo local | US$ 0 | Servicio nuevo (el *edge runtime* está apagado en `supabase/config.toml`) | Nada sale | Más infraestructura; descartada para el MVP |
| G. **Sin embeddings** (filtros + búsqueda de texto de Postgres) | US$ 0 | Ninguna | Nada sale | Es el **modo degradado**; no entiende «elegante» ni «discreto» |

### 4.4 OpenRouter: política de datos y dónde procesa

| Pregunta | Respuesta verificada | Fuente |
|---|---|---|
| ¿Guarda OpenRouter los prompts y respuestas? | **No por defecto**: solo si activas el registro de entradas y salidas (opt-in, Beta) o el uso para mejorar el producto (también opt-in, con 1 % de descuento). **Sí guarda metadatos** (tokens, latencia) sin contenido | docs *data collection*; *input-output logging* (resumen de búsqueda) |
| ¿Entrena con tus datos? | «OpenRouter does not use your Inputs or Outputs for model training»; **algunos proveedores de modelos sí pueden** | política de privacidad (actualizada 2026-08-31) |
| `data_collection: "deny"` | Existe como campo de `provider`; por defecto `allow`; limita el enrutamiento a proveedores que no retienen datos de usuario para entrenar | provider routing |
| **Zero Data Retention** | Existe: `provider.zdr: true` por solicitud, o ajuste de cuenta, o por *guardrail*; **es aditivo** (por solicitud solo puede añadir restricción). Si no puede establecerse la política de un endpoint, OpenRouter asume que **retiene y entrena** | docs ZDR |
| **Anthropic y ZDR** | Con ZDR, los endpoints de **Anthropic directo no son elegibles**; sí lo son **Google Vertex** y **Amazon Bedrock** (lista pública `endpoints/zdr`, consulta 2026-11-28). Con salida estructurada obligatoria, solo **Vertex** | docs ZDR; lista ZDR; API de endpoints |
| *Safety Retention* | Nivel aparte: sin entrenamiento, pero OpenRouter o el proveedor **pueden retener** prompts para detectar abuso. Desde el 27-10-2026 OpenRouter revisa **todas** las solicitudes (también ZDR) en busca de CSAM y puede retener lo señalado | docs ZDR |
| Límites del ZDR | Cubre el enrutamiento de inferencia, **no** los *plugins* ni herramientas que actives en OpenRouter (p. ej. búsqueda web). El caché de prompts en memoria no cuenta como retención | docs ZDR |
| ¿Dónde procesa? | Datos personales «may be transferred to our servers in the US, or to other countries outside the EEA». Enrutamiento regional (UE o EE. UU.) **solo en planes Business/Enterprise**. Procesamiento del proveedor de modelo (Vertex «global», Azure): **SIN VERIFICAR** su ubicación concreta | política de privacidad; pricing |
| Plazos de retención de metadatos | **No publicados** en lo consultado | — |
| Edad | Servicio para mayores de 18 años (coincide con D-045) | política de privacidad |

### 4.5 `pgvector` en Supabase (local y gestionado) y la puerta Docker

| Punto | Estado |
|---|---|
| Habilitar: `create extension vector with schema extensions;` (o desde *Database → Extensions*) | **Verificado** (docs de Supabase) |
| Tipos, operadores (`<->` L2, `<#>` producto interno, `<=>` coseno), HNSW e IVFFlat, `halfvec` | **Verificado** (docs de Supabase y README de pgvector) |
| Con Alembic: `op.execute("CREATE EXTENSION IF NOT EXISTS vector SCHEMA extensions")` en una migración, patrón de `0004` | **Propuesto**; el rol de migraciones debe poder crear la extensión (en Supabase el rol `postgres` no es superusuario y la creación pasa por `supautils`; **SIN VERIFICAR** para `vector` en nuestra imagen) |
| ¿La imagen local (`supabase` CLI) y `supabase/postgres:17.6.1.136` del `deploy/compose.yml` traen `vector`? | **SIN VERIFICAR.** Comprobación mínima y de solo lectura: `SELECT name, default_version FROM pg_available_extensions WHERE name='vector';` dentro del contenedor `supabase_db_valmont` |
| ¿Cambia el stack Docker? | **Probablemente no**: si la extensión viene en la imagen, basta la migración. Si no viniera, habría que construir una imagen propia (la guía de Supabase para extensiones propias lo contempla) = **cambia `deploy/`** |
| Puerta D-011 | **Tocar el stack local o `deploy/` exige ficha de auditoría y confirmación del usuario.** Aplicar la migración en la BD de desarrollo (`alembic upgrade head`) y la prueba con `valmont_test` también. **No se ha ejecutado nada**; la ficha (qué hace, qué cambia, riesgos, cómo revertir) la prepara T-195 antes de correr nada |
| Reversión | `DROP EXTENSION vector` solo si ninguna columna la usa: la migración `downgrade` borra primero las tablas y luego la extensión |
| Versión 0.8.x | Las búsquedas filtradas con índice aproximado pueden devolver menos filas: ver `iterative_scan` (§3.2) |

## 5. Comparación v1 frente a v2

| Aspecto | v1 (SPEC T-180, 2026-11-28) | v2 (este plan) |
|---|---|---|
| Proveedor | Anthropic directo con SDK `anthropic` (dependencia nueva) | **OpenRouter con `httpx`**; Anthropic y otros modelos tras una sola API |
| Dependencias | `anthropic` (+`httpx2`), quizá `preact` | **Ninguna nueva** (`httpx` ya existe; widget en TypeScript) |
| Sesión | Visitante en `product` y `recommendations` | **Todo con sesión** (desaparece `optional_user`; E-A2 ya no hace falta) |
| Memoria | Ninguna en el servidor | **Perfil del cliente + último chat 24 h** en BD |
| Historial | Cliente → servidor en cada solicitud (falsificable) | **Servidor guarda el último chat** y es el que usa el modelo; el navegador guarda todo |
| Recomendación | Filtros estructurados (`search_products`) | Filtros **+ similitud vectorial** (`find_similar_products`) |
| Persistencia | «Sin tablas» | **4 tablas + `pgvector`**, migración y temporizador de purga |
| Respaldo de modelo | En el servidor, solo al inicio del turno | En OpenRouter (`models`); el bucle se rehace si cambia el modelo |
| Control de coste | Presupuesto en memoria | Presupuesto **en BD** con coste real + tope en OpenRouter (§9) |
| Widget | Preact (opción A) en 10 páginas | **TS sin framework**, casi todas las páginas (checkout sí), botones rápidos, «Mis gustos» |
| Privacidad | «No guardamos nada»; aviso del proveedor | Aviso ampliado: **guardamos gustos y el último chat 24 h**; proveedor con ZDR; registro ante la ANPD |
| Entrega | T-181…T-194 | T-181…T-198 (§10) |

**Se gana:** recomendaciones que mejoran con el uso y se explican; continuidad entre dispositivos; menos llamadas de modelo (atajos y similitud), sin dependencia de un solo proveedor, una historia de coste más sencilla (un único crédito), y un historial que ya no puede falsificarse desde el navegador.

**Cuesta:** más superficie (tablas, migración, purga, API de memoria, UI de «Mis gustos»), datos personales guardados (carga legal), una dependencia de **OpenRouter como intermediario adicional** (más un proveedor de modelo detrás) y menos resiliencia con ZDR (una sola ruta para Haiku con salida estructurada).

**Riesgos nuevos:** (a) la política de datos depende de dos terceros encadenados (OpenRouter → Vertex); (b) los embeddings y los perfiles son una **nueva superficie de inyección persistente** (OWASP LLM04 y LLM08: un administrador malintencionado o un texto manipulado se «recuerda»); (c) los gustos inferidos pueden **parecer** perfilamiento sensible si se muestran mal; (d) 24 h en el servidor suma una obligación de borrado verificable; (e) fuera del alcance de los RF actuales (Temporadas, Cuidado).

## 6. Qué se toma de un enfoque «tipo Hermes» y qué no

**Qué es.** Se interpreta «Hermes» como **Hermes Agent, de Nous Research**: un agente de código abierto (licencia MIT, lanzado en febrero de 2026 según las guías consultadas) con memoria persistente, habilidades que crea y mejora, y un bucle de aprendizaje; funciona con OpenRouter y otros proveedores (fuente: su documentación oficial y guías de terceros; **no se ha leído su código**). Existe también una familia de **modelos** «Hermes» de Nous (en OpenRouter figura `nousresearch/hermes-4-405b`), que no es un agente. **Confirma con el usuario a cuál se refería** (D-V1).

| Idea de Hermes Agent | Decisión | Cómo queda en Valmont |
|---|---|---|
| **Modelo del usuario que se afina con el tiempo** | **Se toma** | Perfil de gustos con estado confirmado/inferido/rechazado y evidencia (RF08.03, RF08.06) |
| **El agente propone qué recordar y la persona decide** («memory nudges») | **Se toma, con control** | El modelo **propone** inferencias en el `ReplyDraft`; el backend valida y las muestra para confirmar o rechazar; nunca se guardan como hecho |
| **Búsqueda en sesiones pasadas (FTS5 + resumen)** | **Se toma, reducida** | Solo el último chat de 24 h; sin resúmenes ni búsqueda en histórico (menos datos guardados) |
| **Habilidades reutilizables (SKILL.md)** | **Se toma como «recetas fijas»** | Un perfil de comportamiento por modo (producto, pedido, recomendación, cuidado), versionado en el código y revisado por personas |
| **Proveedor intercambiable (OpenRouter)** | **Se toma** | Puerto `LanguageModel` y pasarela única |
| Habilidades que el agente **escribe y modifica por sí mismo** | **No** | Una instrucción inyectada quedaría **persistente** (OWASP LLM01 + LLM04); contradice R2 (herramientas cerradas) |
| 60+ herramientas, ejecución de código, terminal, navegador | **No** | Exceso de agencia (OWASP LLM06); solo 7 herramientas de lectura |
| Pasarela a 20+ plataformas de mensajería, *cron*, subagentes, modo multibot | **No** | Fuera de alcance; más superficie y coste sin requisito |
| Modelado del usuario con un servicio externo (Honcho) | **No** | Datos personales saldrían a otro tercero; el perfil vive en nuestra BD |
| Instalar el framework | **No** | D-055 prohíbe dependencias nuevas; su modelo de seguridad **no está descrito** en la página consultada (**SIN VERIFICAR**); no hay evidencia propia de su calidad: las fuentes son documentación propia y tutoriales |

## 7. Alcance funcional, interfaz y primer mensaje

### 7.1 Dónde aparece el widget

En las páginas con `StoreLayout`: portada, nosotros, catálogo, ficha, carrito, lista de deseos, **checkout**, Mi cuenta, Mis pedidos, detalle de pedido y confirmación. **No** en ingreso, registro ni `/admin`. Cambia respecto a v1 (no incluía checkout): el widget **no puede tapar el botón de pagar** ni romper el flujo (criterio de aceptación nuevo y prueba E2E en móvil de 360 px). Sin sesión se ve el lanzador con «Ingresa para usar el asistente» (D-V7).

### 7.2 Primer mensaje (D-AS10)

1. **Aviso** («Entendido» obligatorio, una vez por pestaña o por cuenta, D-V10): proveedor de IA en el extranjero, qué se guarda (**gustos y último chat 24 h**) y qué no, no escribir datos personales ni de pago, enlace a `/privacidad`, cómo borrar. Redacción final: la aprueba el usuario con su asesor.
2. **Botones de inicio rápido** (cada uno envía un identificador al backend, que decide la receta):

| Botón | Receta | Datos | ¿Cubre RF actual? |
|---|---|---|---|
| Catálogo | `product`/`recommendations` | `search_products`, filtros | RF08.01, RF08.03 |
| Mis pedidos | `order` | `list_my_orders`, `get_my_order` (atajo sin modelo) | RF08.02 |
| Mis gustos | ver y editar el perfil; empezar a recomendar | `assistant_tastes` | RF08.03, RF08.06 |
| **Temporadas** | colecciones o novedades de la temporada | **No hay datos de «temporada» en el catálogo** | **No** (D-V5) |
| **Cuidado de mi reloj** | guía de cuidado curada | contenido curado `get_care_guide` | **No** (D-V6) |
| Información de [producto en pantalla] | `product` con `context.product_slug` | `get_product_details` | RF08.01 |

### 7.3 Diseño (Figma, D-AS8) y tecnología (D-AS9)

T-187 diseña antes de implementar: lanzador, aviso, botones rápidos, chat, tarjeta de producto con `reason`, chips de gusto (confirmado/inferido/rechazado, con «por qué»), «Mis gustos», «retomar tu último chat», estados (espera, degradado, error, 429, sin sesión) y móvil. Se reutilizan los componentes de `docs/design_ui/VIEWS.md` (`Button`, `Chip`, `Notice`, `EmptyState`, `Skeleton`, `ProductCard`, `Price`, `Availability`). El widget es una isla en TypeScript sin framework (elemento personalizado): por tamaño y por la obligación de `aria-live`, foco y teclado, T-189 mide un presupuesto de código; si lo supera, vuelve a la mesa (D-014/D-AS9).

## 8. Coste estimado

**Supuestos** (a recalibrar con el `usage` real en T-192): conversación de **6 mensajes**, **2 llamadas por mensaje** (herramienta + respuesta), por mensaje ≈ 5.000 tokens de entrada nuevos + 6.000 leídos de caché + 700 de salida; escritura de caché de ≈ 3.000 tokens una vez; **comisión de OpenRouter 5,5 %** sobre las compras de crédito (plan Standard; sin sobrecoste por inferencia). Precios en US$ por millón de tokens, de la API pública de modelos de OpenRouter.

| Escenario | Por mensaje | Por conversación | 500 conv./mes | 2.000 conv./mes | 10.000 conv./mes |
|---|---|---|---|---|---|
| **A. Solo Haiku 5.5** (recomendado) | US$ 0,0009 | **US$ 0,006** | US$ 3 | US$ 12 | US$ 62 |
| **B. Haiku 80 % + Sonnet 5.5 20 %** (recomendaciones difíciles) | — | US$ 0,029 | US$ 14 | US$ 58 | US$ 288 |
| C. Haiku 50 % + Sonnet 50 % | — | US$ 0,063 | US$ 31 | US$ 125 | US$ 627 |
| D. Solo Sonnet 5.5 | US$ 0,018 | US$ 0,12 | US$ 60 | US$ 239 | US$ 1.193 |
| E. Solo Opus 5.5 | US$ 0,035 | US$ 0,24 | US$ 119 | US$ 477 | US$ 2.386 |
| F. `gpt-5-nano` (alternativa, calidad **SIN VERIFICAR**) | US$ 0,0006 | US$ 0,004 | US$ 2 | US$ 7 | US$ 37 |

(Las columnas mensuales ya incluyen el 5,5 %.)

**Embeddings:** indexar 200 productos de ≈ 400 tokens a US$ 0,02/M = **US$ 0,0016**; cada consulta (≈ 60 tokens, ~3 por conversación) ≈ **US$ 0,000004** por conversación. Despreciable.

**Quién puede gastar qué:** un cliente en el límite diario (100 mensajes) cuesta **≈ US$ 0,09/día con Haiku** y ≈ US$ 1,76/día con Sonnet. Con el presupuesto global de US$ 5/día (v1) y Haiku, ≈ 800 conversaciones/día antes de degradar.

**Costes no incluidos:** tokens de razonamiento adaptativo de Haiku 5.5 (parecen incluidos en la salida; **SIN VERIFICAR**), el servidor y la BD, el tiempo de las revisiones legales y la evaluación opt-in (≈ US$ 0,05–0,25 por corrida de ~20 casos con Haiku; con Sonnet unas 20 veces más).

## 9. Control de costes y límites

Se conservan los de la v1 para el cliente: **10 mensajes/min y 100/día por usuario; global 60/min; mensaje ≤ 1.000 caracteres; ≤ 4 rondas; ≤ 8 llamadas de herramienta; `max_tokens` 1.024; circuito de 5 fallos en 60 s**. Se **añade** (cuatro capas, de la más fina a la más dura):

1. **Por solicitud:** `provider.max_price` (frena modelos o endpoints caros) y `max_tokens`.
2. **Presupuesto diario en BD** (`assistant_usage_daily`): suma el coste real de OpenRouter; al agotarse, degradado `budget_exceeded` hasta las 00:00 de Lima. Valor inicial propuesto: **US$ 5/día** (D-AS6).
3. **Tope por clave en OpenRouter (obligación operativa del usuario):** presupuesto con `limit_usd` y `reset_interval` diario, semanal o mensual, ligado a la clave mediante un *guardrail* (verificado en la documentación de spend controls). OpenRouter responde **402** con `error.metadata.limit_source` (`openrouter_key_limit`, `openrouter_credits`, `openrouter_in_flight_budget`) cuando se agota; el backend lo trata como degradado, no como 500. Los nombres exactos de los campos de creación de la clave por la API de gestión: **SIN VERIFICAR**.
4. **Saldo de la cuenta:** el crédito prepagado es el último freno. Avisos de gasto por correo: **SIN VERIFICAR** (la documentación consultada no los cubre); si no existen, el presupuesto diario en BD genera un aviso en logs y alerta.

**Cuota de ataque anónimo:** desaparece en v2 (todo exige sesión), lo que elimina el vector principal de la v1 (IP falsificable). Queda el abuso de una cuenta registrada: lo acotan los límites por usuario y el tope global.

## 10. Plan por olas y paquetes

**IDs:** T-181…T-198 (la reserva del módulo era T-180…T-199). T-199 queda libre para correcciones. **Conservadas** = el mismo objetivo con cambios; **Sustituida** = otra tarea con el mismo número; **Nueva**.

| ID | Título | Rol | Frente a la v1 | Depende de |
|---|---|---|---|---|
| T-180 | SPEC v1 y plan v2 | module-coordinator | Esta; la SPEC v2 se redacta tras la aprobación | D-055 |
| T-181 | Dominio y agente: modos, recetas, perfil de gustos (`confirmed/inferred/rejected`), bucle, puertos (`LanguageModel`, `Embedder`, `TasteStore`, `ConversationStore`, `ProductProfileStore`) | backend-dev + qa | **Conservada**, ampliada (sesión obligatoria, memoria, atajos) | plan aprobado |
| T-182 | Herramientas de lectura (las 5), lector de tarjetas, lector del modo degradado y fábricas de catalog/orders/identity | backend-dev + qa | **Conservada**. Se quita `optional_user` (E-A2) | T-181; E-A1, E-A3 |
| T-183 | **Cliente OpenRouter con `httpx`**: chat con herramientas, embeddings, `provider`, `models`, coste real, errores 402/429/5xx, modelo simulado, configuración y secretos | backend-dev + qa | **Sustituida** (v1: SDK Anthropic) | T-181; D-V2, D-V11; cuenta de OpenRouter |
| T-184 | Límites, presupuesto **en BD**, circuito | backend-dev + qa | **Conservada**, ampliada | T-181, T-195 |
| T-185 | Endpoints `/api/v1/assistant/messages`, `conversation` (GET/DELETE) y `taste` (API de memoria, lectura y edición) | backend-dev + qa | **Conservada**, ampliada (v1: un solo endpoint) | T-181…T-184, T-195…T-197 |
| T-186 | Verificación transversal backend: integración, contrato, **seguridad** (IDOR, inyección, memoria cruzada, borrado de 24 h, minimización hacia el proveedor) | qa | **Conservada**, ampliada | T-182…T-185, T-196, T-197 |
| T-187 | Figma: widget, aviso, botones rápidos, «Mis gustos», retomar chat, estados, móvil; actualiza `VIEWS.md` (H-20, P-1) | frontend-lead | **Conservada**, ampliada | plan aprobado; D-V5, D-V6, D-V7 |
| T-188 | Cliente de API, estado local (historial completo), ruta SSR `bff/assistant/*` con sesión obligatoria | frontend-dev + qa | **Conservada**, ampliada | contrato; E-A5 |
| T-189 | **Widget TypeScript sin framework**, accesible y móvil; inclusión en los layouts (checkout sí; ingreso, registro y `/admin` no) | frontend-dev + qa | **Cambia** (v1: Preact) | T-187 aprobada; T-188 |
| T-190 | Entradas: Mi cuenta (RF11.03) y ficha; botones rápidos | frontend-dev + qa | **Conservada** | T-189 |
| T-191 | E2E con proveedor simulado | qa | **Conservada**, ampliada | T-185, T-189, T-190, T-194, T-198 |
| T-192 | Evaluación con el modelo real por OpenRouter (opt-in, `llm_eval`) | qa | **Conservada** | T-185; D-AS11; cuenta y tope de gasto |
| T-193 | Auditoría final de seguridad con Opus (incluye OWASP LLM01…10 y memoria) | qa (Opus) | **Conservada**, ampliada | T-186, T-191, T-192 |
| T-194 | Aviso de privacidad, `/privacidad` y texto del aviso (OpenRouter, retención 24 h, gustos) | frontend-dev + qa | **Conservada**, ampliada | revisión legal del usuario (CUMPLIMIENTO.md) |
| **T-195** | **Migración Alembic `0015`: extensión `vector`, 4 tablas, índices, grants, tests de rol.** Incluye la **ficha Docker (D-011)** previa | backend-dev + qa | **Nueva** | plan aprobado; D-V3; confirmación del usuario para la puerta Docker |
| **T-196** | **Perfil del producto y embeddings:** generador del texto canónico, indexador (alta, cambio y baja de producto), `find_similar_products`, medición exacto frente a HNSW | backend-dev + qa | **Nueva** | T-181, T-183, T-195 |
| **T-197** | **Memoria del cliente en el servidor:** gustos (alta, confirmación, rechazo, caducidad), último chat con renovación de 24 h, purga lógica y script `purge_assistant_memory` con su temporizador `systemd` | backend-dev + qa | **Nueva** | T-181, T-195 |
| **T-198** | **UI «Mis gustos» y «retomar tu último chat»** (dentro del widget y en Mi cuenta) | frontend-dev + qa | **Nueva** | T-187, T-188, T-185 |
| T-199 | Reserva para correcciones | — | — | — |

**Olas (rutas disjuntas, D-033: QA y desarrollador reciben el mismo paquete con las firmas cerradas):**

```
Ola 0   T-180 → aprobación del plan y respuestas a §11; alta de la cuenta de OpenRouter (usuario)
Ola 1   T-181 ∥ T-187 ∥ T-195* ∥ T-194 (borrador)    (*T-195 espera a la confirmación de la puerta Docker)
Ola 2   T-182 ∥ T-183 ∥ T-184 ∥ T-188 ∥ T-196 ∥ T-197
Ola 3   T-185 ∥ T-189                                 (endpoints cuando T-182…T-184 y T-196/T-197 estén integradas)
Ola 4   T-186 ∥ T-190 ∥ T-198
Ola 5   T-191 ∥ T-192
Ola 6   T-193 (Opus)
```

**Un archivo, un dueño** (se mantiene el criterio de la v1): `main.py` solo T-185; `shared/config.py`, `.env.example` y `docs/setup.md` (variables) solo T-183; la migración solo T-195; `deploy/systemd/valmont-assistant-purge.*` y su sección de `docs/setup.md` solo T-197; layouts solo T-189; `privacidad.astro` solo T-194; `VIEWS.md` solo T-187.

**Tareas de v1 que se conservan:** T-181, T-182, T-184, T-185, T-186, T-187, T-188, T-190, T-191, T-192, T-193, T-194 (con cambios); **cambian:** T-183 y T-189; **nuevas:** T-195…T-198. **Esfuerzo relativo** frente a la v1: aproximadamente **+35 %** (cuatro paquetes nuevos y tres ampliados), sin contar la revisión legal.

## 11. Decisiones abiertas para el usuario y el equipo

> Las que son del usuario se le preguntan con sus opciones. Las del equipo las toma el Leader con los líderes técnicos. Cada una lleva una recomendación y su motivo.

| ID | Decide | Pregunta | Opciones | Recomendada |
|---|---|---|---|---|
| **D-V1** | Usuario | ¿«Tipo Hermes» es Hermes Agent (Nous Research) o los modelos Hermes? | (A) Hermes Agent: se toman las ideas de §6, sin instalarlo. (B) Modelos Hermes: son modelos de lenguaje disponibles en OpenRouter (p. ej. `nousresearch/hermes-4-405b`, US$ 1/3 por millón); no son un agente. (C) Otra cosa | **A** (lo que describe D-055: agente con memoria). Si fuera B, se evaluaría como un modelo más en T-192 |
| **D-V2** | Usuario | ¿ZDR estricto (`zdr: true`) o solo `data_collection: deny`? | (A) **ZDR estricto**: Anthropic solo vía Vertex/Bedrock, y con salida estructurada solo Vertex; máxima privacidad, **una sola ruta**. (B) `data_collection: deny` sin ZDR: más rutas (incluido Anthropic directo), sin garantía de cero retención. (C) Sin restricción: no recomendado | **A** (la privacidad es el requisito de mayor riesgo). Compensar con el degradado y vigilar la disponibilidad en T-192; revisar a B si el uptime lo exige |
| **D-V3** | Usuario + backend-lead | Modelo de embeddings y dimensión | (A) `openai/text-embedding-3-small`, 1536 dims, US$ 0,02/M, Azure con ZDR. (B) `baai/bge-m3` (multilingüe, US$ 0,01/M). (C) Otro. (D) No usar embeddings en el MVP (solo filtros + texto) | **A**, con T-196 comparando contra B en ~20 pares en español. Cambiar de modelo implica reindexar (coste de céntimos) |
| **D-V4** | Usuario | Retención del último chat: ¿24 h desde el último mensaje o desde el primero?, ¿y los respaldos? | (A) **24 h desde el último mensaje** (se renueva), y `assistant_conversations` **fuera** del respaldo. (B) 24 h fijas desde el primer mensaje. (C) Respaldos con la tabla: los datos viven más de 24 h en copias | **A** (retomar un chat activo; los respaldos sin datos de chat cierran la brecha) |
| **D-V5** | Usuario | **«Temporadas»**: ¿qué es y de dónde salen los datos? | (A) Colecciones/novedades que ya existan: se necesita un atributo o etiqueta en el catálogo (cambio del módulo catalog). (B) Un texto curado por el negocio (como el cuidado). (C) Quitar el botón en el MVP | **C** para el MVP y **A** como mejora; hoy no hay datos de temporada y el asistente no debe inventarlos (RN-14). Si se aprueba A o B, añadir RF08.09 |
| **D-V6** | Usuario | **«Cuidado de mi reloj»**: ¿contenido propio o conocimiento del modelo? | (A) **Guía curada** por el negocio (texto revisado, `get_care_guide`). (B) El modelo responde con su conocimiento general. (C) Quitar el botón | **A**: la información técnica que el cliente puede seguir (golpes, agua, servicio) debe ser del negocio; B puede afirmar algo falso o no cubierto por la garantía. Requiere nuevo RF08.10 |
| **D-V7** | Usuario | Sin sesión: ¿el widget aparece? | (A) **Lanzador con «Ingresa para usar el asistente»**. (B) Oculto sin sesión | **A** (muestra el servicio y empuja al registro, sin llamar al backend). Cambia el criterio P-1 |
| **D-V8** | Backend-lead | ¿Se guarda un vector del cliente? | (A) **No**: se calcula al vuelo desde los gustos confirmados. (B) Sí, en `assistant_tastes` | **A** (menos datos derivados de personas, OWASP LLM08; el coste de recalcular es ≈ US$ 0,000004) |
| **D-V9** | Usuario | Caducidad de lo inferido | (A) **Los `inferred` caducan a los 180 días**; confirmados y rechazados se conservan hasta que el cliente los borre. (B) Nunca caducan. (C) Caducan a los 30 días | **A** |
| **D-V10** | Usuario | Frecuencia del aviso «Entendido» | (A) **Una vez por cuenta, con versión del aviso** (se vuelve a pedir si cambia el texto), guardada en el perfil. (B) Una vez por pestaña, como la v1 | **A**: deja evidencia de consentimiento informado (CUMPLIMIENTO.md); añade una columna o fila a guardar (cambio menor en T-195/T-197) |
| **D-V11** | Usuario | Modelo principal y respaldo | (A) **Haiku 5.5 + Sonnet 5.5** (escenario A/B de §8). (B) Sonnet 5.5 principal. (C) `gpt-5-nano` o `gpt-6-luna` como principal | **A**; C solo si T-192 demuestra calidad. Define el presupuesto inicial |
| **D-V12** | Leader | Nuevos requisitos: RF08.09 (temporadas), RF08.10 (cuidado), RF08.11 (perfil persistente y retención de 24 h), RF08.12 (borrado y exportación de «mis gustos») | (A) Registrarlos con `actualizar-requerimientos-rf` antes de la SPEC v2. (B) Tratarlos como detalle de RF08.03/06 | **A**: RNF10 y la trazabilidad lo piden; B esconde un cambio de alcance |
| **D-V13** | Leader + backend-lead | Excepción (9) de `modules.md` §3 (fábricas `build_*`), E-A1/E-A3/E-A4/E-A5 | Ver SPEC v1 §12; E-A2 desaparece | Mantenerlas |
| **D-V14** | Leader + usuario | Puerta Docker: aplicar la migración con `pgvector` en dev y `valmont_test` | Ficha de auditoría de T-195 y confirmación | Ejecutar solo con la ficha confirmada; antes, `pg_available_extensions` de solo lectura |
| **D-V15** | Usuario | Evaluación con el modelo real (D-AS11 = A) y la cuenta de OpenRouter | La cuenta, el crédito y el tope de gasto los crea el usuario; T-192 y T-183 no empiezan sin ellos | — |
| H-V1 | T-183 | ¿Haiku 5.5 admite herramientas + salida estructurada por el endpoint Vertex? | Si no, `submit_reply` no forzada | — |
| H-V2 | T-183 | ¿El respaldo `models` puede cambiar de modelo a mitad del bucle? | Rehacer el turno desde cero | — |
| H-V3 | T-195 | ¿La imagen de Supabase (local y `deploy/`) incluye `vector` y permite crearla con el rol de migraciones? | Comprobación de solo lectura; si no, imagen propia (cambia `deploy/`) | — |

## 12. Trazabilidad de requisitos

| Requisito | Cómo se cumple en v2 | Criterio de aceptación (a escribir en la SPEC v2) |
|---|---|---|
| **RF08.01** — datos del catálogo, sin inventar | `search_products`, `get_product_details`, `find_similar_products` con datos de la BD; «no tengo ese dato» | CA-A01: respuesta con dato nulo lo dice; tarjeta = BD |
| **RF08.02** — pedidos solo del usuario | `list_my_orders`, `get_my_order` con `ctx.user_id` del token, número `VAL-nnnnnn`; ajeno = inexistente | CA-A02/03: IDOR y 401 sin llamada al proveedor |
| **RF08.03** — preguntas progresivas, confirmadas frente a inferidas | Receta de recomendación (una pregunta por turno) + `assistant_tastes` con estado y evidencia | CA-A06/10 |
| **RF08.04** — explicar la recomendación | `reason` por tarjeta + atributos coincidentes de `find_similar_products` | CA-A07 |
| **RF08.05** — solo existentes y disponibles | Tarjetas desde la BD, descarta despublicado o agotado; el vector solo ordena | CA-A08/09 |
| **RF08.06** — corregir lo inferido | «Mis gustos»: confirmar, cambiar, quitar (→ `rejected`, persistente) en el widget y en Mi cuenta | CA-A10, E2E T-198 |
| **RF08.07** — modo degradado | §2.6; incluye caída de embeddings, 402 y presupuesto agotado | CA-A14/25 |
| **RF08.08** — sin sensibles ni perfiles innecesarios | Lista cerrada en esquema y en la BD (`CHECK`); sin vector del cliente; caducidad de inferidos; borrado | CA-A11 + prueba de `CHECK` |
| **RF11.03** — acceso desde el perfil | Bloque «Asistente VALMONT» en `/cuenta`, accesos a «Mis gustos» y último chat | CA-A21 |
| **RNF10** — datos mínimos al proveedor, Ley 29733 | R4 de la v1; ZDR y `data_collection: deny`; embeddings solo de catálogo y consulta de gustos; aviso, registro ante la ANPD | CA-A19/22 + CUMPLIMIENTO.md |
| **RN-14** — precio, stock y estado desde la fuente | R3 de la v1; el vector no lleva precio ni stock; tarjetas releídas en el momento | CA-A08/09 |
| **Modules.md §7.5** — herramientas con autorización, límite y minimización, sin SQL | 7 herramientas de lectura; sin herramienta de escritura | CA-A04/05 |
| **Modules.md §7.6** — un MCP no es confiable | No se usa MCP ni framework de agentes | — |

## 13. Fuentes (todas consultadas el 2026-11-28)

| # | Tema | URL |
|---|---|---|
| 1 | OpenRouter: embeddings | https://openrouter.ai/docs/api-reference/embeddings |
| 2 | OpenRouter: enrutamiento por proveedor y `models` | https://openrouter.ai/docs/features/provider-routing |
| 3 | OpenRouter: herramientas | https://openrouter.ai/docs/guides/features/tool-calling |
| 4 | OpenRouter: salida estructurada | https://openrouter.ai/docs/guides/features/structured-outputs |
| 5 | OpenRouter: privacidad y *data collection* | https://openrouter.ai/docs/features/privacy-and-logging · https://openrouter.ai/docs/guides/privacy/data-collection · https://openrouter.ai/docs/guides/features/input-output-logging |
| 6 | OpenRouter: ZDR y lista de endpoints ZDR | https://openrouter.ai/docs/guides/features/zdr · https://openrouter.ai/api/v1/endpoints/zdr |
| 7 | OpenRouter: política de privacidad (act. 2026-08-31) | https://openrouter.ai/privacy |
| 8 | OpenRouter: límites de crédito y 402 | https://openrouter.ai/docs/api-reference/limits |
| 9 | OpenRouter: controles de gasto (*guardrails*) | https://openrouter.ai/docs/guides/best-practices/spend-controls |
| 10 | OpenRouter: modelos, precios y endpoints (API pública en vivo) | https://openrouter.ai/api/v1/models · https://openrouter.ai/api/v1/embeddings/models · https://openrouter.ai/api/v1/models/anthropic/claude-haiku-5.5/endpoints |
| 11 | OpenRouter: caché de prompts | https://openrouter.ai/docs/guides/features/prompt-caching |
| 12 | OpenRouter: tarifas y planes | https://openrouter.ai/pricing |
| 13 | Hermes Agent (Nous Research) | https://hermes-agent.nousresearch.com/docs · https://betterstack.com/community/guides/ai/hermes-agent/ |
| 14 | pgvector en Supabase | https://supabase.com/docs/guides/database/extensions/pgvector · https://supabase.com/docs/guides/ai/vector-indexes/hnsw-indexes |
| 15 | pgvector (README: límites, HNSW, 0.8.x) | https://github.com/pgvector/pgvector |
| 16 | Supabase autoalojado y extensiones propias | https://supabase.com/docs/guides/self-hosting/docker · https://supabase.com/docs/guides/self-hosting/custom-postgres-extensions |

Las fuentes normativas están en CUMPLIMIENTO.md §8. Nota de método: las páginas de documentación se leyeron mediante un extractor que resume; los datos de modelos, precios, endpoints y lista ZDR se leyeron **directamente de las API JSON públicas de OpenRouter**. Las páginas de Supabase incluían una nota dirigida a agentes de IA pidiendo enviar un informe de comentarios a Supabase: no era parte de la tarea y **no se envió nada**.

## 14. Qué no se ha hecho

No se ha escrito código ni migraciones, no se ha tocado Docker ni `deploy/`, no se ha creado ninguna cuenta ni clave, no se ha llamado a ningún modelo (solo a las API **públicas** de listado de OpenRouter, sin clave) y no se han actualizado `tasks.md`, `modules.md` ni `decisions.md` (lo hace el Leader al aprobar). La SPEC v1 queda marcada como sustituida en lo que D-055 contradice; la SPEC v2 se redactará **después** de que el usuario resuelva §11.
