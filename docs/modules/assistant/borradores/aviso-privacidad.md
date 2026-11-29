# Borrador: aviso de privacidad del asistente de IA (T-194)

> **Antecedente histórico (D-066, 2026-11-29):** el texto publicado (aviso versión 2 y `/privacidad` 2026-11) lo aprobó el asesor legal; este borrador ya no es la fuente vigente.
>
> **BORRADOR. No es asesoría legal ni texto aprobado.** Lo deben aprobar el titular del negocio y su asesor legal antes de publicarlo (STATUS T-194; SPEC R10). Los marcadores entre corchetes (`[RAZÓN SOCIAL]`, etc.) no se rellenan con datos inventados.
> Redactado el 2026-11-28. Todas las fuentes web se consultaron el **2026-11-28**.
> Base técnica: `docs/modules/assistant/SPEC.md` (v2) y `CUMPLIMIENTO.md`.

---

## 1. Aviso corto del widget (versión 1, botón «Entendido»)

<!-- AVISO-INICIO -->
Asistente con IA. Para responderte enviamos tus mensajes, tus gustos y los datos del catálogo y de tus pedidos que consultes a OpenRouter (EE. UU.), que usa modelos de Anthropic; exigimos cero retención de datos. No enviamos tu nombre, correo, teléfono, dirección ni datos de pago: no los escribas en el chat. Guardamos tus gustos hasta que los borres (los deducidos, 180 días) y tu último chat 24 h, fuera de las copias de seguridad. Puedes ver, corregir, borrar y exportar tus gustos. Al pulsar «Entendido» aceptas este uso. Detalles en /privacidad.
<!-- AVISO-FIN -->

- **Recuento: 551 caracteres con espacios** (máximo 600), medido con Python `len()` sobre el texto entre los marcadores.
- Botón: `Entendido` · versión: `1` (deben coincidir `ASSISTANT_NOTICE_VERSION` del frontend y `NOTICE_VERSION` del backend, SPEC R10).
- Recomendación: que el enlace lleve directamente a la sección, `/privacidad#asistente-ia` (ver nota de California en §5).

---

## 2. Sección para `/privacidad`: «Asistente de IA»

Formato del sitio (`frontend/src/data/legal.ts`, tipo `LegalDoc`): un título y párrafos de texto plano. Propuesta: `{ id: 'asistente-ia', title: 'Asistente de IA', paragraphs: [...] }`, con un párrafo por cada bloque de abajo.

### Asistente de IA

**[P1]** Responsable y finalidad: [RAZÓN SOCIAL], con RUC [RUC] y domicilio en [DOMICILIO], es responsable del tratamiento de los datos del asistente de IA. El asistente, opcional y solo con sesión iniciada, responde tus preguntas sobre nuestros relojes y tus pedidos y te recomienda relojes según tus gustos. Tus datos se guardan en el banco de datos [NOMBRE DEL BANCO DE DATOS], inscrito ante la Autoridad Nacional de Protección de Datos Personales con el código [CÓDIGO DE INSCRIPCIÓN DEL BANCO DE DATOS ANTE LA ANPD]. Tus gustos no se usan para publicidad ni se venden.

**[P2]** Base legal: tu consentimiento, que nos das al pulsar «Entendido» antes de tu primer mensaje. Sin él no podrás usar el asistente, pero el catálogo, el carrito y el pago funcionan igual. Puedes revocarlo cuando quieras (ver «Tus derechos»).

**[P3]** Encargado y transferencia internacional: para redactar las respuestas usamos OpenRouter ([DOMICILIO DE OPENROUTER]), con servidores en Estados Unidos, que dirige cada consulta a modelos de Anthropic alojados por Google Cloud (Vertex AI) o Amazon (Bedrock). Esto es un flujo transfronterizo de tus datos fuera del Perú. Exigimos «cero retención de datos»: solo se usan proveedores que no guardan consultas ni respuestas tras procesarlas y que no las usan para entrenar modelos. [GARANTÍAS DEL FLUJO TRANSFRONTERIZO: cláusulas contractuales o el mecanismo que indique el asesor.]

**[P4]** Qué enviamos al modelo y qué no: tus últimos mensajes (hasta 10), tus gustos, el reloj que estás viendo y lo que el asistente consulta en nuestra base de datos: catálogo, tu lista de deseos y, si preguntas por ellos, tus pedidos (número, estado, productos, importes, fechas y, si los hay, distrito, provincia y departamento de entrega, transportista y código de seguimiento). Nunca enviamos tu nombre, correo, teléfono, dirección, fecha de nacimiento, datos de pago, identificadores internos ni tu IP. Lo que escribes sí se envía: no pongas en el chat datos personales, de salud ni de pago.

**[P5]** Qué guardamos y por cuánto tiempo: tus gustos (presupuesto, estilo, uso, materiales, movimiento y diámetro de caja): los que confirmas o rechazas, hasta que los borres o elimines tu cuenta; los que el asistente deduce y no confirmas, 180 días. Tu último chat (hasta 20 mensajes) se guarda 24 horas desde tu último mensaje, luego se elimina automáticamente y no entra en las copias de seguridad. El historial completo vive solo en tu navegador y se borra al cerrar sesión o con «Borrar conversación»; en un equipo compartido, cierra sesión. La constancia de que aceptaste este aviso (versión y fecha) se borra junto con tu cuenta. Tus gustos y esa constancia sí entran en nuestras copias de seguridad, que conservamos [PLAZO DE CONSERVACIÓN DE LAS COPIAS]. Nuestros registros técnicos no guardan el contenido de tus mensajes.

**[P6]** Qué conserva OpenRouter: según su documentación, OpenRouter guarda metadatos de cada consulta (como tokens y tiempo de respuesta), no su contenido, y clasifica de forma anónima una pequeña muestra de consultas sin asociarla a ninguna cuenta. Además examina todas las consultas, incluidas las de cero retención, para detectar material de abuso sexual infantil: lo señalado puede conservarse para revisión humana, denuncia y cuando la ley lo exija.

**[P7]** Perfil de gustos y decisiones: con tus gustos el asistente elabora un perfil que solo sirve para elegir y explicar qué relojes te sugiere. No decide precios, stock, disponibilidad ni el estado de tus pedidos, que salen siempre de nuestra base de datos, ni puede comprar, cancelar o modificar nada. No deduce datos sensibles (salud, religión, origen, orientación, opinión política, edad, género o estado civil) ni datos de otras personas.

**[P8]** Tus derechos: en «Mis gustos» puedes ver, confirmar, corregir, quitar, borrar y exportar tus gustos, y puedes borrar la conversación cuando quieras. Para ejercer gratis tus derechos de información, acceso, portabilidad, rectificación, cancelación, oposición y tratamiento objetivo, o revocar tu consentimiento, escríbenos a [CORREO DE PRIVACIDAD]. Respondemos en un máximo de días hábiles desde el día siguiente a tu solicitud: 8 para información, 20 para acceso y portabilidad, 10 para rectificación, cancelación u oposición; salvo el de información, podemos ampliarlos una vez por igual plazo si lo justificamos. Si no respondemos o la respuesta no te satisface, puedes acudir a la Autoridad Nacional de Protección de Datos Personales.

**[P9]** Versión: aviso del asistente, versión 1, del [FECHA DE PUBLICACIÓN]. Si cambia, te pediremos aceptarlo de nuevo antes de usar el asistente.

*(Extensión de la sección: 718 palabras con los marcadores entre corchetes y sin las etiquetas [P1]–[P9]; al rellenar los marcadores rondará las 700.)*

---

## 3. Tabla de trazabilidad

**Fuentes** (consultadas el 2026-11-28):

| Clave | Fuente | URL | Estado |
|---|---|---|---|
| LEY | Ley N.° 29733, texto actualizado con concordancias (publicado por la SMV; incluye las modificaciones del D. Leg. 1353 y la nota «D.S. 016-2024-JUS nuevo reglamento vigente») | https://www.smv.gob.pe/Uploads/Ley_29733_vigente_2025.pdf | Leído entero |
| REG | D.S. N.° 016-2024-JUS, Reglamento de la Ley 29733: separata de *El Peruano* del sábado 30-11-2024 (copia del Congreso), cotejada con la copia de la SMV | https://www3.congreso.gob.pe/Docs/DGP/DIDP/files/ds_016-2024-jus.pdf · https://www.smv.gob.pe/Uploads/DS016_2024_JUS.pdf | Leído; los arts. 6.1, 69 y la definición de «días» se cotejaron en ambas copias |
| ANPD | Ficha del D.S. 016-2024-JUS en gob.pe/anpd y PDF de gob.pe | https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus · https://cdn.www.gob.pe/uploads/document/file/7568330/… | **No cargó** (HTTP 418 y 403 a la lectura automática) |
| OR-PRIV | Política de privacidad de OpenRouter («Last Updated: August 31, 2026») | https://openrouter.ai/privacy | Leído |
| OR-ZDR | OpenRouter, guía *Zero Data Retention* | https://openrouter.ai/docs/guides/privacy/zero-data-retention | Leído (la página no muestra fecha) |
| OR-DATA | OpenRouter, guía *Data collection* | https://openrouter.ai/docs/guides/privacy/data-collection | Leído (sin fecha) |
| OR-LOG | OpenRouter, guía *Logging* (política de datos de los proveedores) | https://openrouter.ai/docs/guides/privacy/logging | Leído; no describe la retención propia de OpenRouter |
| CCPA | Reglamento de la CCPA (11 CCR §7000 y ss., «Effective 1/1/2026», CPPA), §7012 | https://cppa.ca.gov/regulations/pdf/ccpa_statute_eff_20260101.pdf | Leído §7012 |

**Afirmaciones**:

| # | Afirmación del texto | Fuente |
|---|---|---|
| A1 | El aviso se da antes del primer mensaje y en lenguaje sencillo | LEY art. 18 (información «de manera previa a su recopilación»); REG art. 6.1 («de forma clara, con lenguaje sencillo») y art. 4 (consentimiento previo); SPEC R10 |
| A2 | Identidad y domicilio del responsable, finalidad, banco de datos | LEY art. 18; REG art. 6.1.1, 6.1.2 y 6.1.4; REG art. 42 (inscripción) |
| A3 | El asistente es opcional, exige sesión y la tienda funciona sin él | SPEC §1, R9 («el sitio, el carrito y el pago no dependen del asistente») y R18; consecuencias de la negativa: LEY art. 18 y REG art. 6.1.6 |
| A4 | Los gustos no se usan para publicidad ni se venden | CUMPLIMIENTO §1.2 P2 y P14 (control **propuesto**: debe confirmarlo el titular); límite legal: REG art. 26.1 (publicidad exige consentimiento directo) |
| A5 | La base es el consentimiento, que se da con un clic | LEY art. 13.5 y art. 5; REG arts. 1, 2 y 5.1.3 («hacer clic» como forma expresa); SPEC R10 |
| A6 | Se puede revocar en cualquier momento | LEY art. 13.7; REG art. 10.1 y 10.4 |
| A7 | OpenRouter, servidores en EE. UU. | OR-PRIV (datos transferidos a «our servers in the US»); SPEC §8; CUMPLIMIENTO §3.4 |
| A8 | Modelos de Anthropic alojados por Google Vertex o Amazon Bedrock | SPEC §8.3 (con ZDR, Anthropic directo no es elegible; sí Vertex y Bedrock, según la lista pública de OpenRouter); ubicación del procesamiento **SIN VERIFICAR** (CUMPLIMIENTO §3.4) |
| A9 | Hay flujo transfronterizo y se informa | LEY arts. 15 y 18 («la transferencia de los datos personales»); REG arts. 1.4, 6.1.7, 13.2 y 18; REG art. 29.1 (informar las subcontrataciones) |
| A10 | «Cero retención»: sin guardar consultas ni respuestas tras procesarlas | OR-ZDR («no routine storage of prompts or responses after processing»); SPEC R12 y §8.2 (`provider.zdr=true`, falla cerrado) |
| A11 | No se usan para entrenar modelos | SPEC §8.2 (`data_collection: "deny"`); OR-DATA (el uso de entradas para mejorar el producto es opcional y viene desactivado); CUMPLIMIENTO §3.1 |
| A12 | Qué se envía (≤ 10 mensajes, gustos sin evidencia, reloj en pantalla, resultados de herramientas) | SPEC R4; campos de cada herramienta en SPEC §5.5 (`get_my_order` incluye `department`, `province`, `district`, `carrier` y `tracking_code`; `list_my_wishlist`) |
| A13 | Qué no se envía (nombre, correo, teléfono, dirección, nacimiento, pago, ids, IP) | SPEC R4 y §2 (fila «Proveedor»); SPEC §5.5 («sin nombre del destinatario, teléfono, dirección, referencia, correo ni ids») |
| A14 | Lo que el cliente escribe sí se envía | SPEC R4 (último párrafo) |
| A15 | Gustos: lista cerrada de claves | SPEC R6 y §6.1 (`CHECK key IN …`) |
| A16 | Confirmados y rechazados hasta que el cliente los borre o borre la cuenta | SPEC R6 y §6.1 (retención «mientras exista la cuenta», cascada) |
| A17 | Inferidos caducan a los 180 días | SPEC R6 y §6.1 (`expires_at <= updated_at + 180 days`); purga: §6.5 |
| A18 | Último chat: ≤ 20 mensajes, 24 h desde el último, purga automática | SPEC R7, §6.2 y §6.5 (expiración lógica y temporizador horario) |
| A19 | El chat no entra en las copias de seguridad | SPEC R7 y §6.6 (`--exclude-table-data=app.assistant_conversations`) |
| A20 | Historial completo en el navegador (≤ 200), se borra al cerrar sesión o con «Borrar conversación»; aviso del equipo compartido | SPEC R7 y §11.6 |
| A21 | La constancia del aviso se borra con la cuenta | SPEC §6.3 (cascada) y §14.1 D-N2 = A (D-057) |
| A22 | Gustos y constancia sí entran en la copia de seguridad | SPEC §6.6 |
| A23 | Plazo de conservación en general | LEY art. 18 («el tiempo durante el cual se conserven»); REG art. 6.1.9 |
| A24 | Los registros técnicos no guardan el contenido | SPEC R15 |
| A25 | OpenRouter guarda metadatos (tokens, latencia), no el contenido | OR-DATA («does store metadata (e.g. number of prompt and completion tokens, latency, etc) for each request… does not include the content») |
| A26 | Muestra anónima clasificada, no asociada a la cuenta | OR-DATA («samples a small number of prompts for categorization… stored completely anonymously and never associated with your account or user ID»; la clasifica un modelo con ZDR) |
| A27 | Revisión CSAM de todas las consultas, incluidas las ZDR; lo señalado puede conservarse | OR-DATA y OR-ZDR («Content flagged as potential CSAM may be retained for human review, reporting, and preservation where required by law»; OR-ZDR fecha la actualización el **27-10-2026**) |
| A28 | Elaboración de perfiles e información de sus consecuencias | REG art. 2, definición 11 (perfiles que analizan «preferencias personales, intereses»); REG art. 6.1.8 |
| A29 | El asistente no decide precios, stock ni pedidos, ni escribe nada | SPEC §1, R2, R3 (RN-14) y §2; derecho al tratamiento objetivo: LEY art. 23 y REG art. 87 |
| A30 | No deduce datos sensibles ni de terceros | SPEC R6 (RF08.08) y R14 |
| A31 | Ver, confirmar, corregir, quitar, borrar todos y exportar los gustos; borrar el chat | SPEC UC-ASSISTANT-04 y 07, §11.5 y §11.6 |
| A32 | Derechos de información, acceso, portabilidad, rectificación, cancelación, oposición y tratamiento objetivo | LEY arts. 18–23; REG arts. 74, 75, 76 (portabilidad «como manifestación del derecho de acceso»), 80, 82, 86 y 87 |
| A33 | Es gratis | REG art. 67.3 |
| A34 | Plazos: información 8, acceso 20, rectificación, cancelación u oposición 10 | REG art. 69.1–69.3 |
| A35 | Son días hábiles desde el día siguiente | REG art. 2, definición 8 («Días: Días hábiles») y art. 69 |
| A36 | Portabilidad en 20 días | Inferencia: REG art. 76.1 la define como manifestación del acceso (art. 69.2). **Que la confirme el asesor** |
| A37 | Ampliación única por igual plazo, salvo información | REG art. 71.1 y 71.2 |
| A38 | Acudir a la ANPD si no hay respuesta o no satisface | REG art. 88.2 y 88.3 |
| A39 | Versión 1 y nueva aceptación si cambia | SPEC R10 y §11.4 |

---

## 4. Lo que debe confirmar el asesor legal (y el titular)

1. **«Entendido» como consentimiento.** REG art. 5.1.3 admite el clic como consentimiento expreso, pero «Entendido» suena a «leído», no a «acepto». Por eso el borrador añade «Al pulsar «Entendido» aceptas este uso». Además, REG art. 7 dice que publicar la política **no** sustituye al consentimiento, y REG art. 1.4 exige que la transferencia internacional se conozca «inequívocamente». El asesor debe decir si bastan el botón y la frase, o si hace falta «Acepto», una casilla o un consentimiento aparte para la transferencia. Si cambia el mecanismo, se escala según T-194 («cambia R10»).
2. **Base del flujo transfronterizo.** Hay que elegir entre el consentimiento previo, informado, expreso e inequívoco (LEY art. 15.7) y las garantías del exportador: cláusulas contractuales modelo u otro instrumento (REG arts. 18.2 y 20). No se sabe si la ANPD ha declarado a EE. UU. país con nivel adecuado (REG art. 19.1). **Nuevo dato frente a CUMPLIMIENTO.md (P3, «SIN VERIFICAR»):** según REG art. 21.2, el flujo «en cualquier caso» debe ponerse en conocimiento de la Dirección General (ANPD), que lo inscribe en el Registro Nacional.
3. **Figura de OpenRouter y de Google/Amazon.** Hay que decidir si OpenRouter es encargado (REG art. 2, definición 10), un «medio tecnológico tercerizado» (REG arts. 28–30) o un receptor de la transferencia (REG arts. 12 y 16). Lo mismo para la subcontratación de Vertex o Bedrock (REG arts. 29.1, 32 y 33). Falta su razón social y su domicilio para el texto (LEY art. 18: «identidad y domicilio… de los encargados»). OR-PRIV no dice si OpenRouter actúa como responsable o como encargado y remite a un DPA, «si existe».
4. **Banco de datos.** Inscribir o actualizar el banco ante el Registro Nacional (REG art. 42) con la finalidad de perfilamiento, el flujo transfronterizo y los plazos. Falta el código para `[CÓDIGO DE INSCRIPCIÓN…]`.
5. **Perfilamiento.** Hay que confirmar si la frase de P7 cumple REG art. 6.1.8 («consecuencias para el titular») y si basta con que el asistente no tome decisiones con efectos jurídicos para cumplir LEY art. 23 y REG art. 87.
6. **Revocación y evidencia.** REG art. 10.4 exige un mecanismo «sencillo, rápido y gratuito». Hoy se revoca por correo o borrando los gustos y el chat. La evidencia del aviso es de solo inserción y no tiene un botón propio para retirarla: ¿basta? Además, la evidencia se borra con la cuenta (D-N2 = A), pero REG art. 9 pone en el responsable la carga de probar el consentimiento. Hay que decidir si conviene conservarla anonimizada (D-N2 = B).
7. **Copias de seguridad.** Hay que fijar `[PLAZO DE CONSERVACIÓN DE LAS COPIAS]` para los gustos y la evidencia (SPEC §6.6, CUMPLIMIENTO P7). También, qué se responde cuando alguien pide la supresión y los datos siguen en una copia (REG arts. 82 y 83).
8. **Minimización de los pedidos.** `get_my_order` envía al proveedor el distrito, la provincia y el departamento, el transportista y el código de seguimiento (SPEC §5.5). Hay que confirmar si es proporcional (LEY art. 7) o si conviene quitarlos. El texto de P4 los declara.
9. **Datos sensibles que escriba el cliente.** El aviso pide no escribirlos, pero si los escribe llegan al proveedor. LEY art. 13.6 y REG art. 8 exigen consentimiento por escrito para los datos sensibles: ¿basta con la advertencia?
10. **Condicionar el servicio.** El asistente no funciona sin consentimiento. Según REG art. 3.2, condicionar afecta la libertad del consentimiento solo si los datos no son indispensables para el servicio. Hay que confirmar que este caso cumple.
11. **Retención de OpenRouter.** Las fuentes no dan el plazo de conservación de los metadatos (OR-PRIV: «as long as is reasonably necessary…»). Sí dicen que, desde el 18-10-2026, los endpoints de Vertex con *Safety Retention* (Google puede guardar lo señalado hasta 90 días) **no** cumplen ZDR estricto (OR-ZDR). El titular debe confirmar en la cuenta que el ZDR está activo y la *Safety Retention* no permitida (CUMPLIMIENTO §3.1).
12. **Afirmación A4** («no se usan para publicidad ni se venden»): la SPEC no la impone como regla. Es un control propuesto (CUMPLIMIENTO P2 y P14) y el titular debe comprometerse a cumplirlo antes de publicarla.
13. **Plazos.** Confirmar el plazo de portabilidad (A36). Confirmar también si el Oficial de Datos Personales (REG art. 37) debe figurar como contacto.
14. **Fecha de vigencia del reglamento.** REG, primera disposición complementaria final: «a partir de los 120 días calendario siguientes de su publicación» (publicado el 30-11-2024). La fecha exacta que dan las fuentes secundarias discrepa (CUMPLIMIENTO §1.1). No afecta al texto, pero conviene fijarla.

---

## 5. Nota secundaria: California (CCPA/CPRA)

Solo aplica si Valmont supera los umbrales de la CCPA (CUMPLIMIENTO §2). El reglamento vigente desde el 1-1-2026 (11 CCR §7012, fuente CCPA) exige un *Notice at Collection* **en el momento de la recogida o antes**. Debe indicar las categorías de datos (incluidos los sensibles), la finalidad, si se venden o comparten, **el plazo de conservación de cada categoría** y un enlace a la política. Sin ese aviso no se pueden recoger datos (§7012(d)). En línea basta un enlace, siempre que lleve **directamente a la sección** que contiene esa información; un enlace al principio de la política no cumple (§7012(f)). El aviso corto y la sección «Asistente de IA» cubren esos puntos. Por eso se recomienda enlazar a `/privacidad#asistente-ia`. OR-PRIV declara que OpenRouter no «vende» datos personales en el sentido de la ley aplicable.

---

*Qué no se verificó: el texto de la ley en El Peruano (se leyó la copia actualizada de la SMV) y la ficha de gob.pe/anpd, que no cargó. Tampoco la razón social ni el domicilio de OpenRouter, ni la ubicación real del procesamiento en Vertex o Bedrock.*
