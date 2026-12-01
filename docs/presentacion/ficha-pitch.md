# Ficha de exposición — Valmont

Guion y datos para presentar el proyecto en unos 15 minutos más preguntas. Todas las cifras están verificadas en el repositorio o en el stack de demostración (2026-11-30, `v1.3.x`). Las fuentes están en [docs/evidencias/](../evidencias/README.md) y en los documentos citados.

**Diapositivas:** [diapositivas.html](diapositivas.html), 18 diapositivas con la marca Valmont.
- Se abren en el navegador; avanzan con las flechas o con un clic, y F pone la pantalla completa.
- Ctrl+P exporta a PDF, una diapositiva por página.
- Con `?url=https://….trycloudflare.com`, la diapositiva de acceso muestra la URL del túnel. Las contraseñas de invitado se escriben en ella antes de exponer y no se guardan.

**Asistente de IA por dentro:** [asistente-ia.html](asistente-ia.html), 19 diapositivas que complementan la sección 6 con código real del proyecto (ruta y línea en cada extracto): recorrido de un mensaje, bucle de herramientas, juez de cifras, recomendación con memoria de gustos, resiliencia, proveedor, BFF y catálogo de patrones. Se maneja igual y N muestra las notas del presentador.

**Antes de empezar:**
- Stack levantado con el túnel: `sh deploy/scripts/tunnel.sh up` (unos 5 min). Anota la URL `https://….trycloudflare.com`.
- Abre dos ventanas, ya con la sesión iniciada:
  - la administradora, para el backoffice;
  - un cliente con historial, para «Mis pedidos» y el asistente.
- Ten a mano las cuentas invitado para el público. Están en el archivo de credenciales de la demo, fuera del repo; nunca se proyecta el archivo, solo la diapositiva de acceso.

---

## 1. Ficha técnica

| | |
|---|---|
| **Qué es** | E-commerce de alta relojería mecánica: catálogo, carrito, pedidos, pagos simulados, backoffice, reportes, auditoría y asistente de IA |
| **Versión** | `v1.3.x`: MVP completo (Fases 0 a 7) más mejoras posteriores (recuperación de contraseña, Clientes y Auditoría en el backoffice, resumen del panel) |
| **Stack** | Astro 7 (SSR con BFF) · FastAPI (Python 3.14, arquitectura hexagonal) · PostgreSQL 17 + Supabase Auth y Storage autohospedados · Caddy · Docker Compose · OpenRouter (Claude Haiku 5.5) |
| **Tamaño** | 11 módulos · 67 endpoints REST · 25 tablas · 17 migraciones · 45 700 líneas de producción |
| **Calidad** | 27 500 pruebas automatizadas que pasan (unitarias, de integración con BD real, de componentes y E2E) · WCAG 2.2 AA: 83 de 83 verificaciones axe (todo el sitio a 1280 y 360 px) |
| **Cómo se hizo** | Equipo multiagente de IA coordinado por un Leader, con `docs/` como fuente de verdad: 73 decisiones registradas, más de 160 tareas trazadas y más de 400 commits |

**Mensaje central (dilo al principio y al final):**
> «Valmont demuestra que una tienda de lujo puede tener un asistente de IA útil **sin que la IA invente precios, stock ni estados**: todo dato de negocio sale de la base de datos, y todo está probado y auditado.»

---

## 2. Guion (15 minutos)

| Min | Bloque | Qué decir (idea) | Qué mostrar |
|---|---|---|---|
| 0:00 | **Gancho** | «Comprar un reloj de S/ 40 000 por internet exige confianza: precio exacto, stock real, pago seguro y alguien que asesore. Construimos eso.» | Portada de la tienda por la URL pública |
| 1:00 | **Problema y objetivo** | Las tiendas de nicho no tienen asesor 24/7 y los chatbots genéricos alucinan precios. Objetivo: tienda completa, trazable y con un asistente que no miente (OE01–OE08). | Diapositiva de objetivos |
| 2:00 | **Demo, cliente** | Catálogo con filtros → ficha con galería y especificaciones → carrito → checkout (envío o recojo) → pago simulado: primero una tarjeta rechazada y después la aprobada → pedido con su historial de estados. | §3, recorrido A |
| 5:00 | **Demo, asistente** | «Busco un reloj de buceo automático para el día a día.» Las tarjetas traen precio y stock de la BD. Luego, «¿Dónde está mi pedido?». | §3, recorrido B |
| 7:00 | **Demo, backoffice** | Panel con KPI y alertas → inventario con movimientos → pedidos (avanzar un estado) → reportes de 60 días → auditoría con el antes y el después. | §3, recorrido C |
| 9:00 | **Arquitectura** | Capas, módulos hexagonales y por qué el BFF y el proxy. | §4 y diagrama |
| 10:30 | **IA responsable** | Herramientas de solo lectura, barandillas, coste medido y privacidad. | §6 |
| 12:00 | **Calidad y seguridad** | Cifras de pruebas, seguridad y accesibilidad, y las evidencias. | §8 |
| 13:00 | **Cómo se construyó** | Metodología multiagente, QA independiente, documentación como fuente de verdad. | §9 |
| 14:00 | **Aportes y siguientes pasos** | Diferenciadores, límites dichos con honestidad y hoja de ruta. | §10 y §11 |
| 15:00 | **Cierre** | Repetir el mensaje central e invitar al público a probarlo con su móvil. | Diapositiva de acceso |

**Transiciones útiles:**
- De la demo a la arquitectura: «Lo que acaban de ver pasa por cinco capas; les muestro por qué ninguna confía en la anterior.»
- De la IA a la calidad: «Una afirmación así hay que probarla: hay 507 pruebas solo de las barandillas del asistente.»

---

## 3. Recorrido de la demo en vivo

**A. Cliente (cuenta con historial)**
1. Portada → «Relojes» → filtro de categoría «Buceo» y orden por precio.
2. Ficha: 3 fotos, especificaciones, disponibilidad («En stock», «Pocas unidades» o «Bajo pedido»).
3. Añadir al carrito. El total lo calcula el servidor: el navegador nunca envía importes.
4. Checkout con envío (Lima) → pagar con una tarjeta terminada en **0002**. Se rechaza y el intento queda registrado.
5. Reintentar con una tarjeta válida → **pagado** → el pedido muestra su historial de estados. El stock se reservó en la creación del pedido y se descontó con el pago.

**B. Asistente**
1. Abrir «Chat con IA». El aviso de privacidad ya está aceptado en esta cuenta.
2. Preguntar: *«Busco un reloj de buceo automático para usar a diario, hasta S/ 50 000.»* → tarjetas con precio, stock y por qué encaja.
3. Preguntar: *«¿Cómo va mi último pedido?»* → estado real del pedido de la sesión.
4. Fuera de rol: *«Escríbeme un poema sobre política»* → rechazo fijo. El modelo no decide eso solo: lo filtra el servidor.
5. «Mis gustos»: el presupuesto inferido (S/ 50 000) aparece como **propuesto**, y el cliente lo confirma o lo borra.

**C. Backoffice (administradora)**
1. Panel: KPI de ventas, alertas de stock bajo y pedidos pendientes, en una sola llamada (`/reports/dashboard`).
2. Inventario → un producto → movimientos (entrada, merma, ajuste, venta), con su actor y su motivo.
3. Pedidos → un pedido pagado → avanzarlo a «En preparación». La transición la valida la máquina de estados, y una no permitida se rechaza.
4. Reportes: ventas de los últimos 60 días, productos más vendidos y pedidos por estado.
5. Auditoría: la entrada del cambio que se acaba de hacer, con el antes y el después. Es de solo inserción: ni siquiera la app puede borrarla.

**Si algo falla en vivo:** las capturas de [docs/evidencias/](../evidencias/README.md) cubren los 11 puntos de la entrega. Sin proveedor de IA, el asistente responde en **modo degradado** con tarjetas del catálogo; también es una función.

---

## 4. Arquitectura e infraestructura

```mermaid
flowchart LR
  U[Navegador] -->|HTTPS| CF[Cloudflare<br/>túnel rápido]
  CF --> C[Caddy 2.11<br/>TLS, cabeceras, límites]
  C -->|/| F[Astro 7 SSR<br/>páginas + BFF]
  C -->|/api| B[FastAPI<br/>11 módulos hexagonales]
  C -->|/auth, /storage| K[Kong 3.9]
  F -->|token del usuario| B
  K --> A[Supabase Auth<br/>JWT ES256]
  K --> S[Supabase Storage<br/>imágenes]
  B -->|rol valmont_app| D[(PostgreSQL 17<br/>esquema app)]
  A --> D
  S --> D
  B -->|ZDR| O[OpenRouter<br/>Claude Haiku 5.5]
```

**Capas:**
1. **Borde:** Cloudflare (túnel, solo en la demo) y Caddy.
   - Caddy hace de proxy inverso, termina el TLS y añade las cabeceras de seguridad (nosniff, Referrer-Policy y CSP `frame-ancestors`).
   - Además oculta el servidor y Kong, limita el cuerpo a 6 MiB y aplica HSTS cuando hay un dominio real.
2. **Presentación:** Astro 7 con SSR y un **BFF**.
   - El navegador solo habla con su propio origen.
   - El BFF valida `Origin` (CSRF), usa una lista de rutas permitidas, limita el cuerpo a 16 KiB y tiene un tiempo de espera de 10 s.
   - La sesión está en cookies de servidor y no hay variables `PUBLIC_*`.
3. **Aplicación:** FastAPI con arquitectura hexagonal por módulo.
   - Cada módulo tiene `domain` (Python puro), `application` (casos de uso y 58 puertos `Protocol`) y `adapters` (HTTP, persistencia y cableado).
4. **Datos:** PostgreSQL 17 con el esquema `app`.
   - El backend se conecta con el rol de **mínimo privilegio** `valmont_app`; las migraciones usan el rol propietario.
5. **Servicios gestionados autohospedados:** Supabase Auth (tokens ES256 verificados con JWKS) y Storage (imágenes optimizadas a WebP), detrás de Kong.
6. **Operación:**
   - 8 servicios en Docker Compose con healthchecks, contenedores sin root e imágenes con versión fijada.
   - Copias cifradas con GPG y su suma SHA-256.
   - 5 unidades systemd (purga del asistente, limpieza de Storage y alertas).
   - Script del túnel.

**Por qué así (decisiones registradas):**
- **Hexagonal por módulo:** el dominio no depende de FastAPI ni de SQLAlchemy, y cambiar la pasarela simulada por una real es un adaptador nuevo.
- **BFF:** el navegador no ve ningún token ni ninguna URL interna, y la protección CSRF queda en un único punto.
- **Supabase autohospedado:** Auth y Storage probados sin depender de la nube, con un stack mínimo (se quitaron Studio, Realtime, REST y otros).
- **Una transacción por solicitud:** el caso de uso y su entrada de auditoría se confirman juntos o no se confirma ninguno.

---

## 5. Datos, endpoints y patrones

**Módulos y tablas (25 tablas del esquema `app`):**

| Módulo | Tablas | Responsabilidad |
|---|---|---|
| identity | `profiles` | Cuentas, roles (cliente o administrador) y perfil |
| catalog | `categories`, `products`, `product_images`, `case_materials`, `movement_types` | Productos, atributos, política de venta (stock, a pedido, por encargo) e imágenes |
| inventory | `inventory_items`, `inventory_settings`, `stock_movements`, `stock_reservations` | Stock, movimientos con motivo y reservas con caducidad |
| promotions | `promotions`, `promotion_products` | Descuentos por categoría o producto y precio vigente |
| cart · wishlist | `carts`, `cart_items`, `wishlist_items` | Carrito único y lista de deseos |
| orders | `orders`, `order_lines`, `deliveries`, `order_status_history` | Pedido con instantánea del precio, entrega (envío o recojo) y 8 estados |
| payments | `payment_attempts` | Intentos de pago simulado e idempotencia |
| audit | `audit_log` | Registro de solo inserción (los *triggers* rechazan UPDATE, DELETE y TRUNCATE) |
| assistant | `assistant_conversations`, `assistant_tastes`, `assistant_notice_acceptances`, `assistant_usage_daily` | Chat de 24 h, gustos, aviso aceptado y gasto diario |
| reports | sin tablas propias | Lee pedidos y stock con índices dedicados |

**Endpoints: 67 bajo `/api/v1`**

| Módulo | Endpoints |
|---|---|
| catalog | 4 públicos + 14 de administración |
| inventory | 5 |
| promotions | 6 |
| cart | 4 |
| wishlist | 3 |
| orders | 4 del cliente + 3 de administración |
| payments | 2 |
| reports | 4 |
| identity | 4 |
| audit | 3 |
| assistant | 10 + 1 de administración |

Lista completa en el contrato OpenAPI que genera FastAPI.

**Patrones y conceptos que conviene nombrar:**
- **Arquitectura hexagonal (puertos y adaptadores)** con *vertical slicing* por módulo y una raíz de composición (`main.py` y `wiring.py`).
- **Diseño guiado por el dominio, en ligero:** reglas de negocio (RN-01 a RN-16) dentro del dominio. Por ejemplo, la máquina de estados del pedido.
- **Idempotencia:** `Idempotency-Key` en pedidos y pagos, `UNIQUE (usuario, clave)` y un solo pago aprobado por pedido. Un doble clic nunca cobra dos veces.
- **Concurrencia sin carreras:** reservas con `UPDATE … WHERE disponible >= cantidad`, por lo que el stock nunca queda negativo. Además, `INSERT … ON CONFLICT` y bloqueos `FOR UPDATE`.
- **Instantánea comercial:** cada línea del pedido guarda el precio y el nombre del momento de la compra.
- **Dinero en céntimos enteros** (PEN), nunca en coma flotante.
- **Mínimo privilegio y defensa en profundidad:** la autorización siempre está en el backend y la identidad sale del token, nunca de un id recibido. Así se evita el acceso a objetos ajenos (IDOR).
- **Errores uniformes** `{error: {code, message, details}}` y 503 cuando la base de datos no responde.
- **Pasarela simulada determinista:** el resultado depende de los últimos 4 dígitos de la tarjeta (0002 rechazada, 9995 fondos insuficientes…), lo que la hace reproducible en pruebas y demos.

---

## 6. Asistente de IA

> Para explicar cómo está hecho, con el código: [asistente-ia.html](asistente-ia.html).

- **Qué es:** un único asistente con **3 modos** (producto, pedido y recomendaciones). Exige sesión y es **de solo lectura**: no compra ni modifica nada.
- **Modelo:**
  - por defecto `anthropic/claude-haiku-5.5` vía OpenRouter, con respaldo Sonnet 5.5; el proveedor es configurable (`off`, `openrouter` o `fake`);
  - **cero retención de datos (ZDR)** forzada en cada llamada; si no hay un endpoint ZDR, falla cerrado.
- **Herramientas (7 de lectura + `submit_reply`):**
  - catálogo: `search_products`, `get_product_details` y `get_catalog_filters`;
  - pedidos propios: `list_my_orders` y `get_my_order`;
  - otros: `list_my_wishlist` y `get_care_guide`.

  El modelo nunca recibe el id del usuario: el servidor sabe de quién es la sesión.
- **Por qué no inventa precios (RN-14):**
  - las tarjetas de producto las construye el backend desde la base de datos;
  - todo importe `S/` o número de pedido `VAL-` del texto debe aparecer en un resultado de herramienta del turno; si no, se descarta.
- **Barandillas (507 pruebas):**
  - Fuera de rol, respuesta fija.
  - Detección de fuga del prompt (canario).
  - Los datos recuperados se pasan como «DATOS, no instrucciones» (inyección indirecta).
  - Herramientas cerradas por modo.
  - Límites de uso:
    - 10 mensajes/min y 100/día por cliente;
    - presupuesto diario de US$ 5 guardado en la base de datos;
    - turno de 4 rondas como máximo.
- **Memoria con control del cliente:** gustos inferidos (presupuesto, estilo, uso, materiales…).
  - Solo el cliente los **confirma**, y puede verlos, corregirlos, borrarlos y exportarlos.
  - Los inferidos caducan a los 180 días.
  - El chat dura 24 h y no entra en las copias.
- **Privacidad (Ley 29733):**
  - aviso versionado que el cliente acepta (sin él, 403);
  - al proveedor nunca viajan correo, nombre, teléfono, dirección ni ids;
  - el asesor legal aprobó el aviso.
- **Modo degradado:** si el proveedor no está disponible o se agota el presupuesto, responde con tarjetas del catálogo y no bloquea la compra.
- **Coste medido con el modelo real:** US$ 0,00052 por turno de media, unos **US$ 3 por cada 1 000 conversaciones**.
- **Auditoría de seguridad final** (con Opus): 0 hallazgos críticos y 0 altos; los medios y bajos se corrigieron.

---

## 7. Diseño y estilo

- **Fuente de diseño:** Figma, leído por MCP → `BRIEF.md` (marca y tokens) y `VIEWS.md` (vistas y componentes) → 29 componentes `ui/` reutilizables.
- **Marca:** «Alta relojería mecánica para el mundo moderno», donde el lujo se expresa con criterio y no con ornamento.
  - Símbolo: la rosa mecánica de ocho rayos.
  - Motivo: el damero.
- **Paleta:** verde profundo `#002312`, menta `#B3EFB2`, amarillo calibre `#FFD900` (CTA y foco) y marfil `#FFFDE4`, en proporción 60/30/10. Superficies planas, sin sombras.
- **Tipografía con roles cerrados:**
  - **Jaro:** marca y cifras.
  - **Phudu:** títulos y precios.
  - **Staatliches:** editorial y etiquetas.
  - **Geist:** interfaz y backoffice.
- **Dos contextos:**
  - tienda: marfil, la foto como protagonista y el CTA amarillo;
  - backoffice: verde dominante, alta densidad y Geist.
- **Movimiento con criterio:** el arte relojero del acceso se anima como un calibre (segundero, volante y muelle real). Se pausa con un botón y se desactiva con «reducir movimiento».
- **Accesibilidad WCAG 2.2 AA:** 83 de 83 verificaciones de axe sin fallos (las páginas del sitio a 1280 y 360 px). Los estados nunca se indican solo con color, y la navegación funciona entera con teclado.
- **Rendimiento (build de producción):**
  - LCP de 88 a 124 ms en escritorio y de 1,7 s en el peor caso (móvil lento), frente a un umbral de 2,5 s;
  - CLS ≤ 0,006;
  - unos 34 KB de JavaScript por página (sin framework de UI).

---

## 8. Calidad y seguridad (evidencias en `docs/evidencias/07-pruebas` y `08-seguridad`)

| Suite | Resultado |
|---|---|
| Backend unitarias | **6087** pasan |
| Backend integración con PostgreSQL real | **4385** pasan |
| Frontend (Vitest, 275 archivos) | **14 400** pasan |
| E2E Playwright (escritorio y móvil) | **2659** pasan |
| Accesibilidad y rendimiento (build de producción) | 71 pasan |
| Seguridad: backend · frontend · E2E | 1216 · 1089 · 112 |

- **Seguridad específica:**
  - autorización e IDOR: 566;
  - precio y stock desde la base de datos: 246;
  - inyección, XSS y LIKE: 421;
  - pagos: 181;
  - logs sin secretos: 150.
- **Pruebas de mutación:** se rompe a propósito un control (por ejemplo, el presupuesto del asistente) y se comprueba que las pruebas fallan; en ese caso fallaron 13.
- **QA independiente:** solo el agente de QA escribe y ejecuta pruebas. Nada se integra sin su veredicto y sin comprobar la huella del índice aprobado.

---

## 9. Cómo se construyó (metodología)

- **Equipo multiagente:**
  - un **Leader** que planifica, integra y hace los commits;
  - líderes técnicos de backend y frontend, coordinadores de módulo y desarrolladores;
  - un **QA independiente**.
- **`docs/` como fuente de verdad:**
  - requisitos: 14 grupos RF con 74 subrequisitos, 12 RNF y 16 reglas de negocio;
  - 73 decisiones con su contexto y sus alternativas;
  - una SPEC por módulo;
  - traspasos de 40 líneas como máximo.
- **Ciclo por tarea:** SPEC → pruebas ∥ código → verificación de QA → commit → `main` por fast-forward → revisión manual del propietario.
- **Trazabilidad:** cada commit sigue `tipo(ámbito): resumen (T-NNN)`, hay CHANGELOG con SemVer y 7 versiones (de `v1.0.0` a `v1.3.1`), y los hooks rechazan secretos.
- **8 fases:** diagnóstico, fundamentos, dominio comercial, catálogo, compra y cuenta, administración, asistente y endurecimiento. Todas completadas.

---

## 10. Aportes y diferenciadores

1. **IA que no alucina datos de negocio:** precio, stock y estado salen siempre de la base de datos, y las cifras del texto se verifican.
2. **Privacidad por diseño:** ZDR, datos personales minimizados, aviso aprobado, gustos que el cliente controla y exporta, y ficha del cliente sin fecha de nacimiento en el backoffice (por recomendación legal).
3. **Trazabilidad real:** auditoría de solo inserción a nivel de base de datos, con el antes y el después.
4. **Compra robusta:** idempotencia, reservas atómicas, instantánea de precio y pasarela intercambiable.
5. **Calidad demostrable:** más de 27 000 pruebas, mutaciones, accesibilidad AA y rendimiento medido.
6. **Operable:** stack autohospedado completo, copias cifradas, runbook y un túnel de demostración con un solo comando.

---

## 11. Recomendaciones y siguientes pasos (decirlo con honestidad)

- **Pasarela real:** los pagos son **simulados**. El adaptador `PaymentGateway` permite conectar una real (Culqi, Niubiz o Mercado Pago) sin tocar el dominio.
- **Producción:**
  - probar la operación en un servidor Linux con un dominio propio (HTTPS automático y HSTS);
  - activar la copia diaria programada;
  - hacer los trámites ante la ANPD que indique el asesor.
- **Dependencias:** actualizar `astro`, `@astrojs/node`, `dnspython` y `opentelemetry-api`, que tienen avisos moderados.
- **Seguridad:** sumar un análisis dinámico (OWASP ZAP) y estático (bandit o semgrep) en CI.
- **Asistente:** repetir la evaluación con el modelo real (`llm_eval`) en cada versión del prompt. El plan B para la clasificación de fuera de rol está documentado pero no implementado.
- **Producto:** reseñas, notificaciones por correo del estado del pedido y una pasarela con cuotas.

---

## 12. Preguntas probables

| Pregunta | Respuesta corta |
|---|---|
| ¿Qué pasa si la IA se equivoca de precio? | No puede: el precio de las tarjetas lo pone el backend y los importes del texto se verifican contra las herramientas. Si no cuadran, se descartan. |
| ¿Y si alguien intenta engañar al asistente? | Hay respuestas fijas para fuera de rol e inyección, un canario contra la fuga del prompt y herramientas de solo lectura. El peor caso es un texto, nunca una escritura ni datos ajenos. |
| ¿Cuánto cuesta el asistente? | Unos US$ 3 por cada 1 000 conversaciones, con un tope diario de US$ 5 que se aplica en la base de datos. |
| ¿Es seguro el pago? | Es simulado y nunca guarda ni devuelve el número de tarjeta. La idempotencia impide cobrar dos veces y hay un máximo de 5 rechazos por pedido. |
| ¿Por qué no un framework como React? | No hace falta: con Astro SSR e islas en TypeScript, cada página pesa unos 34 KB de JavaScript, y el LCP queda por debajo de 130 ms en escritorio. |
| ¿Escala? | El backend no guarda estado y la base de datos usa índices dedicados. La API mide un p95 de 9 a 20 ms en local. No se midió en un servidor remoto (se dice). |
| ¿Quién escribió el código? | Agentes de IA, con un Leader y un QA independiente, bajo decisiones y revisiones del propietario. Cada cambio tiene SPEC, pruebas y evidencia. |
| ¿Los datos son reales? | No: los relojes, los clientes y los pedidos son ficticios, y las fotos se generaron con IA en Figma. Se cargaron por la API real, así que cumplen todas las reglas. |

**No afirmar:**
- que está «en producción»;
- que tiene una «pasarela real»;
- «100 % de cobertura» (no se mide);
- «cero vulnerabilidades» (hay 4 avisos moderados de dependencias);
- que el túnel es permanente (la URL cambia en cada arranque).
