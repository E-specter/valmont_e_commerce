# Asistente de IA — Cumplimiento, privacidad y riesgos (plan v2)

> Estado: **PROPUESTO** · Tarea: T-180 (plan v2) · Acompaña a [PLAN-v2.md](PLAN-v2.md) · Redactado: 2026-11-28 por module-coordinator · Todas las fuentes se consultaron el **2026-11-28**.
>
> **Esto no es asesoría legal.** Es un mapa técnico: qué datos tratamos, qué nos exige cada marco y qué control proponemos. Lo normativo lo **debe validar el asesor legal del negocio** antes de publicar el asistente. Muchas fuentes son estudios jurídicos y prensa, no el texto oficial: donde no se leyó el texto oficial, se dice. «**SIN VERIFICAR**» = no se pudo comprobar en una fuente confiable en esta sesión; no es una negación.

## 0. Qué datos trata el asistente v2

| Dato | ¿Dónde vive? | ¿Es dato personal? | ¿Sale a terceros? |
|---|---|---|---|
| Mensajes del cliente (texto libre) | Navegador (todo el historial); servidor: **último chat 24 h** | **Sí** (puede contener nombres, direcciones, etc., aunque se le pide no escribirlos) | **Sí**, al proveedor de IA (vía OpenRouter) |
| Gustos (presupuesto, estilo, uso, materiales, movimientos, diámetro) con su estado | Servidor, `assistant_tastes` | **Sí** (asociados a una cuenta): es un perfil | Sí: los confirmados e inferidos viajan al modelo **sin identidad** |
| Pedidos del propio cliente (consultas) | Base de datos de pedidos | **Sí** | Parcial: solo campos mínimos de la SPEC §5.3 (sin nombre, teléfono, dirección, correo ni ids) |
| Perfil del producto y su vector | Servidor | **No** (catálogo) | Sí (texto de catálogo al proveedor de embeddings) |
| Metadatos de uso (tokens, coste, latencia) | OpenRouter y nuestro log/`assistant_usage_daily` | Sin contenido; sin `user_id` en los logs | OpenRouter guarda metadatos de cada solicitud |
| Identidad (correo, nombre, teléfono, fecha de nacimiento, ids, IP) | Identity | **Sí** | **No** se envía al proveedor (R4 de la v1) |

**Categorías sensibles:** el asistente **no** pide ni infiere salud, religión, origen, orientación, política, edad, género, estado civil ni terceros (RF08.08): lista cerrada en el esquema y en la BD. Los menores de edad están excluidos por D-045.

**Cambio frente a la v1:** la v1 no guardaba nada en el servidor; la v2 guarda un perfil y un chat. Esto **crea un tratamiento nuevo con finalidad propia** (personalizar recomendaciones), que es lo que activa casi todas las obligaciones de abajo.

## 1. Perú (mínimo exigido, D-015 y RNF10)

### 1.1 Marco vigente (verificado en fuentes secundarias)

- **Ley 29733**, Ley de Protección de Datos Personales (la base). **Autoridad:** ANPD (Autoridad Nacional de Protección de Datos Personales, Ministerio de Justicia).
- **Decreto Supremo 016-2024-JUS**: nuevo Reglamento, publicado en *El Peruano* el **30-11-2024**; **deroga el reglamento de 2013 (DS 003-2013-JUS)**. Entró en vigencia **120 días después**: las fuentes dan **29, 30 o 31 de marzo de 2025** (El Peruano: 31; Garrigues y KPMG: 30; IAPP: 29). **Confirmar la fecha en el texto oficial.** Es el reglamento vigente a 2026-11-28 en las fuentes consultadas.
- Plazos escalonados: designación del Oficial de Datos Personales entre 1 y 4 años desde la publicación según las ventas anuales (una fuente: obligatoria desde el 30-11-2025 para empresas con ventas altas); portabilidad (una fuente: desde el 30-09-2025); la directriz del Oficial se aprobó el **31-12-2025** y hay metodología de multas (LexLatin). **Todos estos plazos: SIN VERIFICAR en el texto oficial; las fuentes discrepan.**
- Multas: de 0,5 UIT a 100 UIT según gravedad (EY; 1 UIT = S/ 5.350 en el ejemplo de EY: **SIN VERIFICAR** el valor de la UIT de 2026).

Fuentes: §8 [P1]–[P7]. No se pudo abrir el PDF oficial (el servidor de gob.pe y el del Congreso rechazaron la lectura automática): los artículos citados abajo salen de resúmenes de estudios jurídicos y deben contrastarse con el texto.

### 1.2 Obligaciones, qué implican para el asistente y qué control proponemos

| # | Obligación (según fuentes secundarias) | Qué implica para el asistente | Control propuesto | Estado de la verificación | Responsable |
|---|---|---|---|---|---|
| P1 | **Consentimiento e información previa** (la ley exige consentimiento libre, previo, expreso, inequívoco e informado) | Hay que informar **antes del primer mensaje**: qué se trata, finalidad, quién lo recibe, que se guarda y cuánto, derechos | Aviso con «Entendido» y **versión**; no se envía nada hasta aceptar; la aceptación se guarda en el perfil con fecha y versión (D-V10); texto en `/privacidad` | Texto de la ley **SIN VERIFICAR** (de memoria del régimen general, no leído en esta sesión); el reglamento 2024 trata el consentimiento sobre todo en publicidad y prospección | Usuario + asesor (texto); T-194 |
| P2 | **Finalidad y proporcionalidad** | Los gustos solo se usan para recomendar; no se reutilizan para publicidad ni se venden | Esquema cerrado de claves; sin otros usos; declararlo en el aviso | SIN VERIFICAR (principio de la ley) | Usuario |
| P3 | **Flujo transfronterizo** | Los mensajes salen a **OpenRouter (EE. UU.)** y al proveedor del modelo (Google Vertex/Azure; ubicación **SIN VERIFICAR**) | Contrato con garantías (cláusulas) con el destinatario; minimización (R4); ZDR; informar en el aviso. La ANPD evalúa «nivel adecuado» con cuatro condiciones (marco legal, principios, derechos con vías, autoridad que supervise) (Garrigues). Si el país no es adecuado, el exportador garantiza la protección con **cláusulas contractuales** u otros instrumentos (IAPP) | Cláusulas y obligación de **comunicar el flujo a la ANPD**: SIN VERIFICAR (IAPP no menciona comunicación; la ley de 2011 la exigía: no confirmado para 2026) | Asesor legal |
| P4 | **Banco de datos personales y registro ante la ANPD** | `assistant_tastes` y `assistant_conversations` son un banco (o parte del de clientes) con finalidad de perfilamiento | **Inscribir o actualizar** el banco de datos «clientes»; describir finalidad, flujo transfronterizo, tiempo de conservación | **SIN VERIFICAR** si sigue siendo obligatorio y cómo (una tabla de laley.pe menciona un registro gratuito desde 30-03-2025) | Usuario + asesor; **antes de producción** |
| P5 | **Medidas de seguridad y documento de seguridad** | El perfil y el chat son datos nuevos con acceso restringido | Esquema `app` sin acceso de `anon`/`authenticated`; rol de mínimos privilegios; cifrado en tránsito; logs sin contenido; control de acceso por usuario; **documento de seguridad** formal con fecha cierta (Garrigues) | Documento de seguridad: según Garrigues; contenido exacto **SIN VERIFICAR** | Usuario + backend-lead |
| P6 | **Derechos del titular** (acceso, rectificación, cancelación/supresión, oposición; el reglamento añade portabilidad) | El cliente debe ver, corregir, borrar y llevarse sus gustos y su chat | «Mis gustos» (ver, confirmar, cambiar, quitar), «Borrar conversación», «Borrar mis gustos», **exportar** (JSON); atención por correo del negocio | Portabilidad y plazos: SIN VERIFICAR | T-197/T-198; usuario (atención) |
| P7 | **Retención / supresión** | El chat no puede vivir más de 24 h; lo inferido caduca | Expiración lógica + purga física por temporizador (PLAN §3.3); respaldos sin chat; cascada al borrar cuenta | Plazos propios (decisión del negocio) | T-197 |
| P8 | **Notificación de incidentes de seguridad:** a la ANPD en **48 h** desde que se conoce, y a los titulares en 48 h cuando los afecta; si es en el entorno digital, también al Centro Nacional de Seguridad Digital (EY, Garrigues) | Si se filtran gustos o chats, hay que avisar | Procedimiento de incidentes con responsables y plantillas; alertas del servidor; registro de incidentes | Verificado en dos estudios; confirmar en el texto | Usuario + asesor |
| P9 | **Oficial de Datos Personales** | Obligatorio para tratamientos de grandes volúmenes o datos sensibles y para quien lo exija el plazo según ventas; comunicar a la ANPD en 15 días | Evaluar si Valmont está obligado (volumen, ventas); si no, designar un responsable interno | Umbrales y plazos **SIN VERIFICAR** | Usuario + asesor |
| P10 | **Evaluación de impacto en privacidad** | Es un tratamiento nuevo con perfilamiento | **Hacerla** aunque sea voluntaria («recomendada», EY): usa los controles de este documento | Voluntaria según EY | Usuario |
| P11 | **Perfilamiento y decisiones automatizadas** | El asistente recomienda; **no decide** nada con efectos jurídicos (no concede ni niega pedidos, precios ni crédito) | Recomendaciones no vinculantes, explicadas, corregibles; sin sensibles. El reglamento 2024 regula la elaboración de perfiles para empresas no domiciliadas en Perú (Garrigues); decisiones automatizadas: no mencionadas en lo leído | SIN VERIFICAR | Asesor |
| P12 | **Menores** | No se vende a menores (D-045) | El asistente no pide ni usa fecha de nacimiento; la edad no se infiere | Coherente con D-045 | Backend |
| P13 | **Encargado del tratamiento / terceros** | OpenRouter y el proveedor de modelos procesan datos por cuenta de Valmont | Contrato con cada uno (en lo posible un acuerdo de tratamiento de datos); identificar la figura (encargado o tercero); lista de subencargados pública | Si OpenRouter ofrece un DPA firmable: **SIN VERIFICAR** (su política cita cláusulas contractuales tipo de la UE para transferencias) | Usuario + asesor |
| P14 | **Publicidad y llamadas comerciales** | No aplica: el asistente no envía comunicaciones | No usar los gustos para marketing sin un consentimiento aparte | Consentimiento en publicidad: el reglamento 2024 lo regula (Garrigues) | Usuario |

### 1.3 Lo que sí podemos afirmar del lado técnico

- El texto del aviso **no promete** ninguna retención del proveedor que no esté verificada (ver §3: ZDR).
- Con la configuración de §3, **ni OpenRouter ni el proveedor deberían conservar el contenido**; sigue habiendo retención residual posible (detección de abuso; revisión CSAM desde 27-10-2026), que debe constar en el aviso.
- Los datos personales de identidad no salen del servidor; solo texto que el cliente escribe y gustos codificados.

## 2. Estados Unidos (segundo nivel: ventas a residentes de EE. UU.)

> Valmont vende «alta relojería»: si envía a EE. UU., sus clientes allí quedan bajo leyes **estatales** de privacidad y la **FTC**, aunque el negocio esté en Perú. Esta sección es un **filtro de relevancia**: qué mirar y cuándo. El tamaño real del negocio decide cuáles aplican.

| Marco | Qué dice (fuentes secundarias) | Relevancia para el asistente | Control | Estado |
|---|---|---|---|---|
| **CCPA/CPRA** (California) | Aplica a empresas con ingresos > **US$ 26,625 M**, o que traten datos de ≥ **100.000** consumidores u hogares, o que obtengan ≥ 50 % de sus ingresos de vender o compartir datos. Reglamento actualizado vigente desde el **1-1-2026**, con evaluaciones de riesgo (nuevos tratamientos desde 2026; los previos, hasta 31-12-2027) y reglas de **ADMT** (tecnología de decisión automatizada) con cumplimiento hacia **1-1-2027** | Un negocio pequeño probablemente **no alcanza** los umbrales; si los alcanza, hay derechos de acceso, borrado y exclusión, y aviso en la recogida | Aviso de privacidad con categorías, finalidad y retención; botón de borrado; no «vender» ni «compartir» (OpenRouter declara que no vende datos personales) | Umbrales confirmados por varias fuentes; **fechas de ADMT y auditorías: las fuentes discrepan** |
| Otras leyes estatales de privacidad (Virginia, Colorado, Texas, etc.) | Existen y varían en umbrales y exenciones | Dependen del volumen de consumidores en cada estado | Mismo aviso y derechos; revisión por estado | **SIN VERIFICAR** (no se consultó ningún estado salvo CA) |
| **FTC Act §5** (práctica engañosa) | La FTC persigue afirmaciones de IA falsas o sin sustento (casos Air AI y DoNotPay) y en julio de 2026 propuso (consulta, no vinculante) una declaración sobre la **precisión de la IA**: dirigir un sistema de IA sin avisar puede ser engaño | **Aplica aunque el negocio sea pequeño**: el asistente no puede prometer más de lo que hace ni mostrar datos erróneos de precio o stock | RN-14 por construcción; no afirmar «experto» ni «garantizado»; etiquetar «Asistente con IA»; probar con T-192 | Verificado en prensa y comentarios legales; el documento oficial de la FTC **no se leyó** |
| **Divulgación de chatbots de IA** (California, Nueva Jersey, Maine y otros; 15 estados con leyes de chatbots, 10 firmadas en 2026) | Obligan a decir al usuario que habla con una IA | Se cumple de entrada | Rótulo permanente «Asistente con IA» y aviso inicial | Verificado en Bloomberg Law y Orrick; el contenido exacto de cada ley **SIN VERIFICAR** |
| Ley de IA de Colorado | Dirigida a sistemas de IA de **alto riesgo** en decisiones relevantes (empleo, crédito, vivienda…); fecha 30-6-2026 según Orrick | **No** parece aplicarse a recomendar relojes | Documentar por qué no es «decisión consecuente» | **SIN VERIFICAR** fecha vigente |
| **COPPA** / menores | Datos de menores de 13 años | **No aplica**: solo mayores de edad (D-045) | Sin recogida de edad | — |

## 3. Configuración completa de OpenRouter (la propuesta)

Todo lo verificado de la API y la política está en PLAN-v2 §4. Aquí, la **receta de configuración**.

### 3.1 En la cuenta (lo hace el usuario; nada de esto va a Git)

1. **Cuenta de OpenRouter** a nombre del negocio; plan **Standard** (comisión del 5,5 % al comprar crédito; sin sobrecoste por inferencia). **Business** (8 %) solo si se necesita enrutamiento regional UE/EE. UU.; el regional **no** resuelve el flujo desde Perú.
2. **Privacidad de la cuenta** (Settings → Privacy):
   - **Activar ZDR** para el grupo de modelos **Anthropic** (y para «otros modelos»). La solicitud también lo pide (§3.2), pero la cuenta lo exige aunque un desarrollador lo olvide (el ajuste de cuenta es «O» con el de la solicitud: nunca se relaja).
   - **Desactivar** el uso de tus datos para entrenamiento/mejora del producto (el descuento del 1 % por compartir datos): **no aceptarlo**.
   - **No activar** *Input & Output Logging* (guardaría el contenido de los prompts; es opt-in y está apagado por defecto).
   - *Safety Retention*: decidir si se permiten endpoints con ese nivel (para Anthropic con Vertex, la lista ZDR actual los marca «false»); recomendado **no permitir**.
3. **Claves de API:** una clave **de aplicación** para el backend (solo en `backend/.env`, `SecretStr`), con **presupuesto propio**; **una clave distinta** para `llm_eval` y para desarrollo, cada una con su tope. **La clave de gestión (Management API) no se pone en el servidor**: solo se usa a mano, desde la consola, para crear claves y presupuestos.
4. **Presupuestos (*guardrails*):** un presupuesto en USD con `reset_interval` **mensual** (p. ej., US$ 50 al mes al inicio) asignado a la clave de producción, además del diario en BD (US$ 5/día, D-AS6). OpenRouter responde **402** al agotarse. Los campos exactos de la API de gestión: **SIN VERIFICAR**.
5. **Crédito prepagado bajo:** cargar poco crédito (p. ej., US$ 20) y **no activar recarga automática** hasta medir el consumo real.
6. **Lista de modelos/proveedores permitidos:** solo `anthropic/claude-haiku-5.5` y `anthropic/claude-sonnet-5.5` (y, si D-V3 lo decide, el modelo de embeddings elegido) mediante la política de modelos o el `models` de la solicitud.
7. **Alertas de gasto:** no verificadas en la documentación consultada (**SIN VERIFICAR**); mientras tanto, el log del backend avisa al 80 % del presupuesto diario.

### 3.2 En cada solicitud del backend (T-183)

```json
{
  "model": "anthropic/claude-haiku-5.5",
  "models": ["anthropic/claude-haiku-5.5", "anthropic/claude-sonnet-5.5"],
  "messages": ["…"],
  "tools": ["…solo de lectura, esquemas cerrados…"],
  "tool_choice": "auto",
  "parallel_tool_calls": false,
  "max_tokens": 1024,
  "provider": {
    "zdr": true,
    "data_collection": "deny",
    "require_parameters": true,
    "allow_fallbacks": true,
    "max_price": {"prompt": 0.0000030, "completion": 0.000015}
  }
}
```

- `zdr` y `data_collection` **siempre presentes** (el cliente HTTP los fija; ningún código de dominio puede quitarlos); una prueba lo comprueba en la solicitud saliente.
- `require_parameters: true`: evita que se enrute a un endpoint que ignora `tools` o `response_format` (sin esto, OpenRouter puede ignorar parámetros desconocidos).
- `max_price`: valores de ejemplo, **a fijar en T-183** con los precios del día; es el único campo que puede impedir una solicitud por precio (verificado).
- Sin `temperature`, `top_p` ni `top_k` (los modelos 5.5 los rechazan con valores no predeterminados, SPEC v1 R12). Con `models` y un solo proveedor ZDR, la conmutación está limitada por la disponibilidad (PLAN §4.4).
- **Sin *plugins* ni herramientas de OpenRouter** (búsqueda web, etc.): el ZDR **no** los cubre (verificado).
- `session_id` estable por conversación (sin datos personales) para mantener el caché caliente.

### 3.3 Qué retiene cada actor con esta configuración (lo comprobado y lo no comprobado)

| Actor | Retención del contenido | Evidencia |
|---|---|---|
| Valmont (servidor) | Último chat 24 h; gustos hasta borrar o caducar | Diseño propio |
| OpenRouter | **No** guarda contenido por defecto (solo metadatos); con ZDR, «no routine storage»; **excepción**: contenido señalado como posible CSAM puede retenerse, y desde el **27-10-2026** OpenRouter anunció la revisión de **todas** las solicitudes | Docs *data collection* y ZDR (verificado) |
| Google Vertex / Amazon Bedrock | ZDR según la lista pública de OpenRouter (**no** hemos leído sus contratos con Anthropic ni sus políticas) | API de endpoints ZDR (verificado el listado; el contrato real **SIN VERIFICAR**) |
| Anthropic directo | **Excluido** por ZDR (no es elegible) | Docs ZDR |
| Embeddings (Azure) | ZDR según la lista; contenido: texto de catálogo y consultas cortas | API de endpoints ZDR |

### 3.4 Jurisdicción

OpenRouter: servidores en **EE. UU.** u otros países fuera del EEE (su política); enrutamiento regional solo en Business/Enterprise. El modelo corre donde corra el endpoint (Vertex «global», Azure): **ubicación SIN VERIFICAR**. Para la ley peruana, en cualquier caso **hay flujo transfronterizo** (P3).

## 4. ISO (tercer nivel: alineación, no certificación)

> Valmont no está certificado ni lo pretende en este plan: se mapea el diseño a los marcos para que el asesor y el equipo vean qué controles ya existen. **Las páginas de iso.org no se pudieron leer (403)**: las fechas y alcance de 27001:2022 y 42001:2023 son conocimiento general **SIN VERIFICAR** en esta sesión; el único dato leído es la publicación de **ISO/IEC 27701:2025** (14-10-2025, norma autónoma, sustituye a la de 2019; DNV, Kiwa, BSI).

| Norma | Qué aporta | Control en el plan |
|---|---|---|
| **ISO/IEC 27001** (seguridad de la información; versión de 2022, SIN VERIFICAR) | Gestión de proveedores y servicios en la nube (OpenRouter, Vertex, Azure, Supabase), control de acceso, registro, gestión de incidentes, copias de seguridad, desarrollo seguro | Contrato y revisión de proveedores; mínimos privilegios (`valmont_app`); logs sin contenido; procedimiento de incidentes de 48 h; respaldos sin chat; revisión de seguridad con Opus (T-193) |
| **ISO/IEC 27701:2025** (gestión de la privacidad; verificada su publicación) | Roles responsable/encargado, minimización, base legal, derechos del titular, retención, transferencias | Registro de tratamientos (esta matriz); derechos en «Mis gustos»; retención de 24 h; cláusulas con encargados; EIPD |
| **ISO/IEC 42001:2023** (sistema de gestión de IA; SIN VERIFICAR en iso.org) | Política de IA, evaluación de impacto de IA, controles del ciclo de vida, supervisión humana, transparencia, gestión de proveedores de modelos | Política de uso del asistente (alcance cerrado: solo lectura); evaluación opt-in (T-192) con resultados guardados; transparencia («Asistente con IA», evidencia de cada gusto); gestión de cambios al cambiar de modelo (reevaluar); registro de incidentes de IA |

## 5. OWASP Top 10 para aplicaciones LLM (edición 2025, verificada)

| ID | Riesgo | Cómo aplica a v2 | Mitigación |
|---|---|---|---|
| LLM01 | Inyección de prompts | Directa (mensaje), indirecta (descripciones del catálogo, texto de la guía de cuidado) y **persistente** (si algo inyectado se guardara en el perfil) | R1–R5 de la v1: herramientas cerradas y de lectura, sin ids, cifras desde la BD, datos con cabecera «no son instrucciones»; el modelo **no escribe** el perfil; esquema cerrado de gustos |
| LLM02 | Divulgación de información sensible | Datos de otros clientes; datos personales en el chat; secretos | `user_id` solo del token; minimización hacia el proveedor; ZDR; logs sin contenido; sin secretos en prompts |
| LLM03 | Cadena de suministro | OpenRouter y los proveedores; modelos que cambian | Sin dependencias nuevas; ZDR + lista de modelos permitidos; reevaluar al cambiar modelo; `uv.lock` |
| LLM04 | Envenenamiento de datos y modelos | El perfil del producto sale de texto escrito por administradores; un texto malicioso afecta al embedding y a las recomendaciones | Texto canónico **determinista** y recortado; sin HTML; revisión del administrador; huella `text_hash`; el vector solo ordena |
| LLM05 | Manejo inadecuado de la salida | HTML o enlaces en la respuesta | Texto plano con `textContent`; `slug` validado; tarjetas desde la BD |
| LLM06 | Agencia excesiva | Herramientas que escriben o ejecutan | **Solo lectura**; 7 herramientas; **sin** herramienta de memoria; sin autoevolución de habilidades (PLAN §6) |
| LLM07 | Fuga del prompt de sistema | Intentos de extraer el prompt | No hay secretos en el prompt; la defensa no es el prompt |
| LLM08 | Debilidades de vectores y embeddings | Inversión de embeddings, filtraciones entre usuarios, envenenamiento | Embeddings **solo de catálogo** (público); sin vector del cliente (D-V8); control de acceso por la capa de aplicación; esquema `app` sin exposición |
| LLM09 | Desinformación | Precios o disponibilidad inventados; cuidado del reloj erróneo | RN-14 por construcción; guía de cuidado **curada**; «no tengo ese dato» |
| LLM10 | Consumo sin límites | Coste de tokens, abuso de cuenta | 4 capas de control (PLAN §9), límites por usuario, circuito, tope en OpenRouter |

## 6. Matriz de riesgos

> Probabilidad e impacto: **B**ajo, **M**edio, **A**lto, antes de las mitigaciones. «Responsable»: quién debe actuar (el usuario es el dueño del negocio).

| # | Riesgo | Prob. | Impacto | Mitigación | Responsable |
|---|---|---|---|---|---|
| R1 | **Flujo transfronterizo** sin garantías contractuales ni aviso adecuado (P3) | A | A | Contrato y cláusulas; aviso; minimización; ZDR; revisión legal **antes** de producción | Usuario + asesor |
| R2 | **Banco de datos no inscrito o desactualizado** ante la ANPD (P4) | M | A | Inscribir/actualizar antes de salir; incluir finalidad de perfilamiento | Usuario + asesor |
| R3 | **Retención en OpenRouter o el proveedor mayor a la prometida** (Safety Retention, CSAM, logs) | M | A | ZDR cuenta + solicitud; logging apagado; aviso sin promesas absolutas; revisar la lista ZDR en cada cambio de modelo | Usuario; backend-lead |
| R4 | **Ruta única con ZDR** (Vertex): caída o cambio de política | M | M | Modo degradado; vigilar; alternativa a `data_collection: deny` (D-V2) | backend-lead |
| R5 | **Fuga de datos entre clientes** (IDOR en gustos o chat) | B | A | `user_id` del token; PK por usuario; pruebas IDOR (T-186); auditoría Opus | qa-reviewer |
| R6 | **Inyección persistente** (algo malicioso se guarda como gusto o en el texto del producto) | M | M | El modelo no escribe; esquema cerrado; texto canónico determinista; caducidad de inferidos | backend-dev; qa |
| R7 | **Perfilamiento percibido como invasivo o sensible** | M | M | Lista cerrada; evidencia visible; «Mis gustos» editable; borrado; sin vector del cliente | frontend-lead; usuario |
| R8 | **Chat de 24 h que no se borra** (temporizador caído, respaldos) | M | A | Expiración lógica independiente del temporizador; respaldo sin chat; alerta si el script falla | backend-dev; usuario (servidor) |
| R9 | **Coste descontrolado** (bucle, abuso, cambio de modelo) | M | M | 4 capas (PLAN §9); tope mensual en OpenRouter; circuito | Usuario (tope); backend-dev |
| R10 | **Datos personales que el cliente escribe en el chat** | A | M | Aviso; no se envía identidad; retención de 24 h; ZDR | Usuario; frontend |
| R11 | **Respuesta incorrecta de precio o stock** (FTC §5; RN-14) | B | A | Tarjetas y cifras desde la BD; reintento y degradado; T-192 | backend-dev; qa |
| R12 | **Notificación de incidentes tardía** (48 h) | B | A | Procedimiento y responsables; alertas | Usuario |
| R13 | **Incumplimiento de normas estatales de EE. UU. o de divulgación de chatbots** | B | M | Rótulo «con IA»; aviso; revisión por estado si se vende allí | Usuario + asesor |
| R14 | **Dependencia de OpenRouter** (cambio de precios, términos, caída) | M | M | Puerto `LanguageModel`; modo degradado; la política puede ir directo a un proveedor sin cambiar el dominio | Leader |
| R15 | **«Temporadas» y «Cuidado» sin fuente de datos** (inventar contenido) | M | M | D-V5 y D-V6: contenido curado o quitar el botón | Usuario |
| R16 | **Calidad de embeddings en español** insuficiente | M | B | Medir (T-196); caer a filtros y texto de Postgres | qa; backend-lead |
| R17 | **Cambios regulatorios** (reglamento, ADMT en California, FTC) | M | M | Revisión periódica; el diseño minimiza datos | Usuario + asesor |

## 7. Lista de lo que debe hacer el usuario **fuera del código**

Antes de producción (bloquea la salida del asistente con datos reales):

1. **Revisión por el asesor legal** de PLAN-v2 y de este documento, con foco en: flujo transfronterizo y cláusulas (P3), consentimiento y aviso (P1), banco de datos y registro (P4), Oficial de Datos Personales (P9), figura de OpenRouter y del proveedor (P13).
2. **Registro o actualización del banco de datos ante la ANPD** (P4) y, si procede, comunicación del flujo transfronterizo.
3. **Contratos:** términos y, si existe, **acuerdo de tratamiento de datos** con OpenRouter; contrato o términos con el proveedor de modelos si se usara una clave propia (BYOK); registro de subencargados. Guardarlos en el archivo del negocio, no en el repositorio.
4. **Aviso de privacidad** en `/privacidad` y texto del aviso del widget, aprobados por el asesor (T-194): proveedor y país, qué se guarda y cuánto (gustos; último chat 24 h), qué no se envía, derechos y cómo ejercerlos, retención del proveedor **sin promesas no verificadas**.
5. **Cuenta de OpenRouter** (§3.1): ZDR de cuenta, sin entrenamiento, sin logging de contenido, **tope de gasto (guardrail mensual)**, crédito bajo, claves separadas (producción, evaluación, desarrollo), **clave de gestión fuera del servidor**.
6. **La clave de producción:** crearla y guardarla en el gestor de secretos del servidor (`backend/.env` en dev); **nunca** en el repositorio ni en este chat; rotarla si se sospecha filtración.
7. **Procedimiento de incidentes** (48 h a la ANPD) y responsable; atención de derechos del titular (correo y plazos).
8. **Documento de seguridad** (P5), registro de tratamientos y **evaluación de impacto** (P10).
9. **Servidor:** instalar el temporizador de purga (`docs/setup.md`) y comprobar que las copias de seguridad **excluyen** el chat (D-V4).
10. **Contenido curado:** guía de cuidado del reloj (D-V6) y, si se aprueba, el dato de «temporadas» (D-V5), revisados por el negocio.
11. **Decidir la política de respaldos y de logs** de OpenRouter y del servidor frente a lo prometido en el aviso.
12. **Autorizar la puerta Docker** (D-011/D-V14) para la extensión `vector` cuando T-195 presente la ficha.

## 8. Fuentes (consultadas el 2026-11-28)

| # | Tema | URL |
|---|---|---|
| P1 | DS 016-2024-JUS (ANPD, texto oficial; no se pudo leer el contenido por restricción del sitio) | https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus |
| P2 | Resumen y vigencia del reglamento (Garrigues) | https://www.garrigues.com/es_ES/noticia/peru-publica-nuevo-reglamento-ley-proteccion-datos-personales |
| P3 | Puntos clave (EY Perú) | https://www.ey.com/es_pe/insights/law/proteccion-datos-personales-peru-nuevo-reglamento |
| P4 | Cambios y vigencia (El Peruano) | https://www.elperuano.pe/noticia/259141--peru-fortalece-la-proteccion-de-datos-estos-son-los-principales-cambios-del-nuevo-reglamento · https://www.elperuano.pe/noticia/266995-minjusdh-el-lunes-31-regira-nuevo-reglamento-de-ley |
| P5 | Flujo transfronterizo y representante (IAPP) | https://iapp.org/news/a/se-publica-el-nuevo-reglamento-de-protecci-n-de-datos-personales-en-per- |
| P6 | Oficial de Datos Personales y directiva de 31-12-2025 | https://elperuano.pe/noticia/288028-suplemento-legal-juridica-tratas-datos-sensibles-o-grandes-volumenes-evalua-si-debes-nombrar-un-odp · https://lexlatin.com/reportajes/proteccion-datos-personales-peru-empresas-oficial-cumplimiento-reforma |
| P7 | Registro de bancos de datos y calendario (laley.pe, sin contrastar) | https://laley.pe/todo-sobre-el-nuevo-marco-legal-de-proteccion-de-datos-personales-en-peru/ |
| U1 | CCPA/CPRA: umbrales y reglamento 2026 | https://www.jdsupra.com/legalnews/california-s-2026-ccpa-regulations-7815698/ · https://www.skadden.com/insights/publications/2025/10/california-finalizes-cppa-regulations · https://www.mayerbrown.com/en/pdf/insights/publications/2026/01/updates-to-the-ccpa-regulations-what-businesses-need-to-know-now-about-automated-decision-making-cybersecurity-audits-and-risk-assessments |
| U2 | FTC: IA y declaración de precisión (jul. 2026) | https://ftc.gov/news-events/news/press-releases/2026/07/ftc-seeks-public-comment-policy-statement-addressing-ai-accuracy · https://www.ftc.gov/industry/artificial-intelligence |
| U3 | Leyes estatales de chatbots | https://www.orrick.com/en/Insights/2026/04/2026-State-Chatbot-Laws-Key-Provisions-and-Regulatory-Trends |
| I1 | ISO/IEC 27701:2025 | https://www.dnv.com/news/2025/iso-iec-27701-standard-update-release/ · https://www.kiwa.com/en/nl/areas-of-expertise/cyber-security/news/isoiec-277012025-published-updated-privacy-standard-offers-organizations-more-guidance/ |
| I2 | ISO/IEC 27001 y 42001 (iso.org devolvió 403) | https://www.iso.org/standard/27001 · https://www.iso.org/standard/42001 |
| O1 | OWASP Top 10 para LLM, edición 2025 | https://genai.owasp.org/llm-top-10/ |
| OR | Datos de OpenRouter | PLAN-v2.md §13 |

## 9. Resumen: verificado y SIN VERIFICAR

**Verificado en esta sesión:** existencia de `provider.zdr` y `data_collection`; ZDR aditivo; Anthropic directo no es elegible con ZDR (sí Vertex y Bedrock); OpenRouter no guarda contenido por defecto; no entrena con las entradas; transferencia a servidores de EE. UU.; revisión CSAM desde 27-10-2026; regional solo en Business; crédito, guardrails y 402; API de embeddings; reglamento 2024 publicado el 30-11-2024 que deroga el de 2013; incidente en 48 h; obligación de documento de seguridad; umbrales de CCPA; OWASP 2025.

**SIN VERIFICAR:** fecha exacta de entrada en vigor y plazos escalonados del reglamento; obligatoriedad y forma del registro de bancos de datos y de la comunicación de flujos; texto de los artículos (consentimiento, finalidad); umbrales del Oficial de Datos; valor de la UIT 2026; otros estados de EE. UU.; contenido de las leyes de chatbots y de Colorado; iso.org (27001/42001); ubicación del procesamiento en Vertex/Azure; contratos de Vertex y Bedrock con Anthropic; si OpenRouter ofrece DPA; alertas de gasto; campos de la API de gestión para crear presupuestos; retención de metadatos.
