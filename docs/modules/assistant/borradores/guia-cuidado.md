# Borrador de la guía «Cuidado de mi reloj»: trazabilidad y notas para la aprobación

- **Archivo de la guía:** `care_guide.es.json` (en esta misma carpeta). Es la versión 1, con `reviewed_by` y `reviewed_on` vacíos, así que queda **pendiente** hasta que el negocio la firme.
- **Fecha de consulta de todas las fuentes:** 28/11/2026.
- **Estado:** borrador. No lo ha revisado un relojero ni el área legal de Valmont.

> **Aviso.** Esta guía da recomendaciones generales para relojes mecánicos. **No sustituye el manual del fabricante de cada reloj.** El manual de cada modelo y calibre prevalece en todo lo que trate: la resistencia al agua, la franja de cambio de fecha, el sentido y el número de vueltas de cuerda, los pulsadores bajo el agua, el rango de temperatura y el intervalo de servicio. La guía no promete nada sobre la garantía ni sobre servicios de Valmont. Todo lo que depende del negocio va como marcador.

## 1. Fuentes

| ID | Fuente | URL | Cómo se consultó |
|---|---|---|---|
| S1 | ISO 22810:2010, *Horology — Water-resistant watches* (ficha pública) | https://committee.iso.org/standard/45334.html | `www.iso.org` devolvió 403. Se leyó el espejo oficial `committee.iso.org`, que tiene la misma ficha. |
| S2 | ISO 6425:2018, *Horology — Divers' watches* (ficha pública) | https://committee.iso.org/standard/66517.html | Igual que S1 |
| S3 | ISO 764:2020, *Horology — Magnetic resistant watches* (ficha pública) | https://committee.iso.org/standard/70610.html | Igual que S1 |
| S4 | ISO 1413:2016, *Horology — Shock-resistant wrist watches* (ficha pública) | https://committee.iso.org/standard/62753.html | Igual que S1 |
| S5 | FH (Fédération de l'industrie horlogère suisse), «Water resistance» | https://www.fhs.swiss/eng/resistancy.html | Lectura directa |
| S6 | FH, «Deep dive into water resistance» | https://www.fhs.swiss/eng/knowledge/resistancy-expert | Lectura directa |
| S7 | Rolex, «Caring for your Rolex» | https://www.rolex.com/en-us/watch-care-and-service/caring-for-your-rolex | 403 para el lector automático. Se leyó con un navegador real (Playwright). |
| S8 | Rolex, preguntas frecuentes de cuidado y servicio | https://www.rolex.com/en-us/watch-care-and-service/faq | Igual que S7 |
| S9 | Omega, «Preserve your Omega» | https://www.omegawatches.com/en-us/customer-service/preserve-your-omega/watches | Lectura directa |
| S10 | Omega, preguntas frecuentes «Caring for your Omega» | https://omegawatches.com/customer-service/faq/caring-for-your-omega | Lectura directa |
| S11 | Patek Philippe, «Watch care recommendations» | https://www.patek.com/en/service/taking-care-of-your-watch/watch-care-recommendations | Lectura directa |
| S12 | Patek Philippe, preguntas frecuentes de cuidado y servicio | https://www.patek.com/en/service/frequently-asked-questions/watch-care-and-service | Lectura directa |
| S13 | IWC, «How-to tips for your IWC watch» (Journal) | https://www.iwc.com/us-en/journal/how-to-care-for-your-iwc-watch | Igual que S7. Solo se leyó el texto; los videos no se vieron. |
| S14 | TAG Heuer, «Taking care of your watch» | https://www.tagheuer.com/ch/en/service/maintenance.html | Igual que S7 |
| S15 | TAG Heuer Magazine, «How to take care of your watch: TAG Heuer's experts explain» (21/03/2024) | https://magazine.tagheuer.com/en/2024/03/21/how-to-take-care-of-your-watch-tag-heuers-experts-explain/ | Lectura directa |
| S16 | Seiko, preguntas frecuentes «What special care should I give my watch?» | https://www.seikowatches.com/uk-en/customerservice/faq/care-maintenance-2 | Lectura directa |
| S17 | Seiko, preguntas frecuentes «How does magnetism affect a watch?» | https://seikowatches.com/global-en/customerservice/faq/care-maintenance-5 | Lectura directa. La versión del Reino Unido no da la distancia. |
| S18 | Seiko, preguntas frecuentes «Where should I place / store my watch while not wearing?» | https://www.seikowatches.com/ca-en/customerservice/faq/care-maintenance-7 | Lectura directa |
| S19 | Longines, blog «How to set a watch: the connoisseur's guide» | https://www.longines.com/en-us/universe/blog/how-to-set-a-watch-the-connoisseurs-guide | Lectura directa. Es el blog oficial de la marca, sin autor firmado, así que se le dio peso secundario. |
| S20 | Longines, blog «How to clean a watch» | https://www.longines.com/en-hk/universe/blog/how-to-clean-a-watch | Igual que S19 |
| S21 | Tudor, «Tudor servicing procedures» | https://www.tudorwatch.com/en/tudor-care/tudor-servicing-procedures | Igual que S7 |

**Fuentes que no cargaron o no dieron contenido** (no se usaron ni se inventaron):
- `www.iso.org/standard/*.html` y la noticia ISO de 2010 (`/news/2010/11/Ref1367.html`) devolvieron 403. Las fichas se leyeron en `committee.iso.org`. La noticia no se leyó.
- Patek Philippe «importance of maintenance» (`/en/retail-service/services/importance-of-maintenance`) devolvió 404. Un fragmento del buscador le atribuía «cada cinco años», pero **no se verificó** y no se usó.
- En Longines, la página «Care instructions» y las preguntas frecuentes (`/faq`) solo muestran los enunciados, sin las respuestas, así que no se usaron. El dato de que Longines prueba la hermeticidad «al menos una vez al año» solo salió en un fragmento del buscador y **no se verificó**.
- IWC: las páginas «Care advice» son sobre todo videos, que no se vieron. Se usó solo el texto de S13.
- Tudor: no se encontró un intervalo de servicio en su sitio. El «unos 10 años» que circula viene de terceros y no se usó.
- La revista FH «Revue FH 2026/05, Montres étanches» (PDF) no se leyó.
- Enrolladores: no se encontró la guía de ningún fabricante, salvo una frase de Omega. Los resultados eran de vendedores de enrolladores y se descartaron.

**Alcance de las normas ISO** según su ficha pública, que es lo único que se cita de ellas:
- **ISO 22810:2010:** fija los requisitos y los métodos de prueba de la resistencia al agua de los relojes, y la marca que el fabricante puede poner.
- **ISO 6425:2018:** relojes de buceo, resistentes como mínimo a 100 m, con un sistema protegido para medir el tiempo de inmersión que se ve en la oscuridad.
- **ISO 764:2020:** requisitos mínimos y pruebas de los relojes resistentes al magnetismo, pensados para soportar los campos magnéticos de la vida diaria.
- **ISO 1413:2016:** requisitos mínimos de los relojes de pulsera resistentes a los golpes. Su prueba simula una caída desde 1 m sobre un piso horizontal de madera.

## 2. Tabla de trazabilidad (sección → recomendación → fuentes)

| Sección (`key`) | Recomendación | Fuentes |
|---|---|---|
| `resistencia_agua` | La resistencia figura en bar o en metros. Sin cifra, la referencia es 2 bar, unos 20 m. | S5, S6 |
| | Soporta el uso cotidiano con agua, como lavarse las manos. Antes de nadar, confirmar en el manual del modelo. | S5 (actividades cotidianas), S11 (consultar el manual) |
| | Los metros no son profundidad de buceo. Para bucear, relojes ISO 6425 de 100 m como mínimo. | S2, S5 |
| | La resistencia no es permanente: las juntas envejecen y un golpe puede afectarla. | S14, S16, S6 |
| | Revisión de hermeticidad [marcador]. | S9 y S10 (cada año), S14 (cada 2 años si se usa en el agua), S16 («con regularidad») |
| | Enjuagar con agua dulce tras el mar o la piscina, con la corona cerrada, en agua quieta, y secar con un paño suave. | S7, S8, S9, S11 (también tras la piscina con cloro), S14, S16 (agua quieta y paño) |
| | No ponerlo bajo el chorro del caño ni bajo agua a presión. | S16, S14 |
| | El manual prevalece. | S5, S11 |
| `corona_pulsadores` | La corona, cerrada antes de cualquier contacto con el agua. | S9, S14, S15 |
| | Corona enroscada: enroscar hasta el tope tras cada ajuste, sin forzarla. | S7, S8, S14, S16, S19 («firmemente, pero nunca forzada») |
| | No sacar ni girar la corona con el reloj mojado o bajo el agua. | S16, S11 |
| | No accionar los pulsadores bajo el agua, salvo que el manual lo permita. | S10 (salvo algunos Seamaster), S11, S14 |
| | Comprobar que la corona y los pulsadores vuelven a su posición. | S11 |
| | Corona floja o dura: no forzarla y consultar. | Redacción prudente, derivada de S14 (un golpe en la corona afecta la hermeticidad) |
| `cuerda_uso_diario` | El automático se da cuerda con la muñeca. Reserva de 1 a 3 días según el modelo. | S8 (hasta 70 h), S14 (40-70 h, o 1-2 días), S9 |
| | Si se detuvo: quitárselo y dar 20 a 40 vueltas suaves, en el sentido del manual. | S7 (25 como mínimo), S8 y S21 (unas 20), S14 (30-40), S13 (20-30; el calibre IWC 82000 se gira al revés) |
| | Cuerda manual: cada mañana, con suavidad, y parar en cuanto haya resistencia. | S11 (cada mañana), S19 (misma rutina; parar a la mínima tensión), S14 (no pasarse de cuerda) |
| | Dar cuerda con el reloj fuera de la muñeca. | S13, S14 |
| | Volver a cerrar la corona. | S7, S8, S21 |
| | Tras unos días guardado, darle cuerda y ponerlo en hora. | S7, S11 |
| `fecha_hora` | No usar el ajuste rápido de la fecha en la franja nocturna del cambio, porque puede dañar el mecanismo. | S13 (21:00-3:00), S15 (22:00-2:00), S19 (unas 20:00-4:00; depende del calibre) |
| | Llevar las agujas fuera de la franja, poner la fecha del día anterior y avanzar pasando la medianoche. | S13 (fecha del día anterior), S19 (pasar las 4:00 antes de tocar la fecha; avanzar pasando la medianoche) |
| | No retroceder las agujas dentro de la franja. | Manual de IWC citado en los resultados de búsqueda («no retroceder las agujas entre las 20:00 y las 2:00»). **No se abrió el manual.** Aplicación prudente. |
| | Las complicaciones tienen reglas propias: seguir el manual. | S7, S8, S19 |
| `magnetismo` | El magnetismo afecta el espiral y el reloj adelanta o atrasa; el efecto persiste. | S14, S17 |
| | Distancia de 10 cm como mínimo y lista de fuentes magnéticas. | S19 (10 cm; parlantes de celular, cierres, cargadores por inducción), S17 (5 cm; celular, parlantes, cierres de cartera, fundas de tablet, secadoras, máquinas de afeitar), S16 versión del Reino Unido y S10 (refrigeradoras), S14 (TV, parlantes, tablets) |
| | No dejar el reloj sobre el celular. | S18, S17 |
| | La desmagnetización la hace un taller. | S11, S17, S19 |
| | Alcance de ISO 764: campos magnéticos de la vida diaria. | S3 |
| `golpes_caidas` | Evitar golpes fuertes, caídas sobre superficies duras y vibraciones prolongadas. | S9, S11, S15, S16 |
| | ISO 1413: caída desde 1 m sobre madera. Cumplirla no protege de golpes mayores. | S4 (alcance). La segunda frase es una inferencia prudente. |
| | Quitárselo para impactos o vibraciones fuertes, como herramientas eléctricas o de percusión. | S11 (vibraciones prolongadas). El ejemplo es redacción propia. |
| | Tras un golpe, revisar; puede afectar la hermeticidad. | S14 |
| `temperatura` | Evitar más de 60 °C, menos de 0 °C y los cambios bruscos. El rango depende del calibre. | S9, S10, S11, S16 |
| | No usarlo en sauna, baño caliente ni aguas termales. | S16 |
| | No ducharse con el reloj, sobre todo con agua caliente. | S14. Hay discrepancia con S7 y S5 (ver §3). |
| | No dejarlo al sol directo prolongado. | S14, S15. El ejemplo del auto es redacción propia. |
| | Un empañamiento leve que dura minutos puede ser normal; si persiste, revisión. | S6. Hay discrepancia con S19 (ver §3). |
| `limpieza` | Pasar un paño de microfibra seco tras el uso. | S7, S8, S15, S16 |
| | Cepillo suave con agua tibia, con la corona cerrada, y secar. | S9, S7, S14, S20 |
| | Sin jabón ni detergente. | S14, S13. Hay discrepancia con S7, S8 y S9 (ver §3). |
| | Sin solventes, bencina, thinner, lejía ni abrasivos. | S16, S20 |
| | El cuero y la tela no se mojan: paño apenas húmedo. | S8, S20, S9 |
| | Esperar a que el perfume o la crema se sequen. | S14 |
| | El pulido y el ultrasonido son trabajos de taller. | S8 (pulido), S14 y S20 (ultrasonido) |
| `correas_brazaletes` | El cuero, lejos del agua y la humedad; no nadar con él. | S9, S14, S15 |
| | Quitárselo por la noche para que el cuero respire. | S11 |
| | Si se moja, dejar secar antes de volver a usarlo. | S20 |
| | El cuero envejece: cambiarlo cuando se deteriore. | S10 (el cambio de color o de material del cuero es desgaste normal). El criterio de cambio es redacción propia. |
| | Los químicos dañan la correa. | S14 |
| | El caucho y el metal toleran mejor el agua, pero se enjuagan. | S15, S7 |
| | Brazalete a la talla; revisar y limpiar el cierre. | S11, S15 |
| `guardado_enrolladores` | Guardarlo limpio y seco, en un lugar ventilado, sin polvo ni mucha humedad. | S18 |
| | Estuche original o uno similar. | S18 |
| | Lejos de imanes y del celular. | S18 |
| | Si se detiene guardado, es normal: darle cuerda y ponerlo en hora. | S7, S8, S11 |
| | El enrollador no es indispensable; si se usa, configurarlo según el fabricante. | S10 (Omega recomienda los enrolladores de su colección). Lo demás es redacción prudente sin fuente de fabricante. |
| `servicio_mantenimiento` | Qué incluye un servicio completo. | S8, S21 |
| | Intervalo [marcador]. Como referencia, de 3 a 10 años. | S8 (unos 10), S11 (8-10), S9 y S10 (5-8), S14 y S15 (5-6), S19 (3-5) |
| | Prueba de hermeticidad [marcador]. | S9, S14 |
| | Servicio en un centro autorizado o en [marcador]. | S12, S21, S8 |
| | Abrir el reloj sin las herramientas y los controles adecuados puede afectar la hermeticidad. | Inferencia de S21 (tras el servicio se cambian las juntas y se prueba la hermeticidad) |
| | Revisar la garantía del fabricante y [marcador]. | S8 (la garantía Rolex excluye las intervenciones de terceros). No se promete nada de Valmont. |
| | El manual prevalece. | S5, S7 |
| `senales_revision` | Adelanta o atrasa más de lo habitual. | S8, S17, S14 («ante cualquier señal de mal funcionamiento») |
| | Se detiene aunque se use o tenga cuerda. | S14 («mal funcionamiento»), redacción propia |
| | Empañamiento persistente o gotas: no usarlo en el agua y llevarlo a revisión. | S6, S19 |
| | Corona o pulsadores duros, flojos o que no vuelven. Cristal fisurado. | S14 (golpe en la corona, los pulsadores o el cristal), S11 |
| | Golpe fuerte o imán potente. | S14, S17 |
| | Plazo de servicio cumplido. | S9, S14 |
| | No abrirlo ni repararlo por su cuenta. | S12, S21 |

## 3. Dónde discrepan los fabricantes y qué opción prudente se eligió

| Tema | Qué dicen | Opción elegida |
|---|---|---|
| Intervalo de servicio | Rolex: unos 10 años (S8). Patek: de 8 a 10 (S11). Omega: de 5 a 8 (S9). TAG Heuer: de 5 a 6 (S14). Longines (blog): de 3 a 5 (S19). | Marcador del negocio, más el rango de referencia de 3 a 10 años y la indicación de seguir al fabricante del reloj. |
| Prueba de hermeticidad | Omega: cada año (S9, S10). TAG Heuer: cada 2 años si se usa en el agua (S14). Seiko: «con regularidad» (S16). | Marcador. Se sugiere al negocio poner «una vez al año si lo usa en el agua», el criterio más estricto. |
| Ducharse con el reloj | Rolex lo permite (S7). La FH dice que 2 bar bastan para ducharse (S5). TAG Heuer lo desaconseja por el choque térmico, el jabón, el vapor y la presión (S14). Seiko prohíbe el baño y el sauna (S16). | No ducharse con él, sobre todo con agua caliente. |
| Cómo enjuagarlo | Rolex: en la ducha (S7). Omega: con agua tibia del caño (S9). Patek: con agua limpia (S11). Seiko: en agua quieta, nunca bajo el chorro (S16). | Agua dulce quieta en un recipiente y nunca a presión, que cumple con todos. |
| Jabón al limpiar | Rolex y Omega: agua jabonosa (S7, S9). TAG Heuer e IWC: sin jabón, porque deja residuos (S14, S13). | Sin jabón. |
| Franja para no cambiar la fecha | IWC: de 21:00 a 3:00 (S13). TAG Heuer: de 22:00 a 2:00 (S15). Longines: unas 20:00 a 4:00, según el calibre (S19). | La franja más amplia, de 20:00 a 4:00, y la exacta según el manual. |
| Distancia de los imanes | Seiko: 5 cm (S17). Longines: 10 cm (S19). | 10 cm. |
| Deporte y golpes | Rolex: se puede hacer deporte con un Oyster (S8). Patek, Seiko, Omega y TAG Heuer: evitar los golpes (S11, S16, S9, S15). | Evitar los impactos y las vibraciones fuertes, sin prohibir el deporte en general. Siguen mandando el manual y el modelo. |
| Empañamiento | La FH: un empañamiento pasajero tras un cambio térmico no es una falla (S6). Longines: el empañamiento indica una falla de las juntas (S19). | Si dura minutos puede ser normal. Si persiste o hay gotas, deja de usarse en el agua y va a revisión. |
| Vueltas de cuerda | Rolex: 25 como mínimo o unas 20 (S7, S8). Tudor: unas 20 (S21). IWC: de 20 a 30 (S13). TAG Heuer: de 30 a 40 (S14). El calibre IWC 82000 se gira al revés (S13). | De 20 a 40 vueltas suaves, en el sentido del manual. |
| Enrolladores | Solo Omega dice algo: recomienda los de su colección (S10). | Opcional, configurado según el fabricante. No se recomienda ninguna marca. |
| Temperatura de uso | Omega: de 0 a 60 °C (S9, S10). Seiko: depende del calibre (S16). | De 0 a 60 °C como referencia, y el manual para el rango exacto. |

## 4. Marcadores que debe completar el negocio

| Marcador | Dónde aparece | Qué decidir |
|---|---|---|
| `[PLAZO DE SERVICIO RECOMENDADO POR VALMONT]` | `servicio_mantenimiento` | El intervalo de servicio que Valmont recomienda, o la frase «el que indique el fabricante de su reloj». |
| `[FRECUENCIA DE PRUEBA DE HERMETICIDAD RECOMENDADA POR VALMONT]` | `resistencia_agua`, `servicio_mantenimiento` | Cada cuánto probar la hermeticidad (se sugiere cada año si se usa en el agua). |
| `[CANAL DE SERVICIO TÉCNICO]` | `corona_pulsadores`, `magnetismo`, `golpes_caidas`, `limpieza`, `correas_brazaletes`, `guardado_enrolladores`, `servicio_mantenimiento`, `senales_revision` | El canal real, sea un correo, un teléfono, un formulario o un taller asociado. Si Valmont no tiene servicio propio, poner «el centro de servicio autorizado de la marca de su reloj». |
| `[POLÍTICA DE GARANTÍA DE VALMONT]` | `servicio_mantenimiento` | Un enlace o el nombre de la política de garantía vigente. Si no existe, quitar la mención. |

## 5. Dudas abiertas

1. **Servicios propios.** ¿Valmont ofrece revisión, desmagnetización, ajuste de brazalete o cambio de correa? La guía no afirma que los dé: todo lo deriva a `[CANAL DE SERVICIO TÉCNICO]`.
2. **Trato.** Se eligió «usted». Si la marca tutea, hay que cambiarlo en las 12 secciones.
3. **Redacción propia sin fuente directa**, señalada en la tabla:
   - el ejemplo del auto al sol;
   - las herramientas eléctricas o de percusión;
   - el criterio para cambiar el cuero;
   - «se detiene aunque tenga cuerda»;
   - la inferencia sobre abrir el reloj fuera de un taller;
   - la frase sobre los enrolladores.
   Conviene que un relojero la valide.
4. **Datos sin verificar**, que se dejaron fuera: el intervalo de Patek «cada 5 años», el de Tudor «10 años», el «una vez al año» de Longines y el manual de IWC sobre retroceder las agujas (este último se usó como aplicación prudente, sin abrir el manual).
5. **Fuentes de Longines.** S19 y S20 son del blog oficial, sin autor firmado. Si el negocio exige fuentes con autoría, se pueden quitar: solo aportan la distancia de 10 cm, la franja de 20:00 a 4:00, el rango de 3 años y los abrasivos, y hay otras fuentes que respaldan opciones parecidas.
6. **Normas ISO.** Solo se citó el alcance de las fichas públicas. No se leyó el texto completo de ninguna, porque es de pago.
