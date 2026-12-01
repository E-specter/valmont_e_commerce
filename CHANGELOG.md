# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones con [SemVer](https://semver.org/lang/es/). Detalle por tarea en `docs/agents/tasks.md` y decisiones en `docs/decisions.md`.

## [Sin publicar]

### Añadido
- **Ficha técnica del asistente de IA** (T-240): `docs/presentacion/asistente-ia.html`, 19 diapositivas con código real del proyecto que explican el recorrido de un mensaje, el bucle de herramientas, la verificación de cifras, la recomendación con memoria de gustos, la resiliencia y los patrones aplicados. Complementa el pitch.

## [1.4.0] — 2026-11-30

### Añadido
- **Túnel de demostración** (T-236, D-074): `sh deploy/scripts/tunnel.sh up|down|status` publica el stack en una URL `https://….trycloudflare.com` con un túnel rápido de Cloudflare, gratuito y sin cuenta. El túnel entra por un puerto interno de Caddy que no se publica, así que el sitio de producción no cambia.
- **Arte relojero animado** en ingreso, registro y recuperación (T-235): segundero, volante y muelle real. Tiene un botón «Pausar animación» y se detiene con «reducir movimiento».
- **Datos de demostración completos** (T-237): descripción de las categorías, 5 cuentas de invitado para el público, carritos con productos y conversaciones reales del asistente.
- **Pitch** (T-238): `docs/presentacion/ficha-pitch.md`, con el guion, los datos verificados y las preguntas probables, y `diapositivas.html`, con 18 diapositivas de la marca.

### Cambiado
- Las páginas de acceso caben en la ventana sin desplazarse, de 1280×720 a 1920×1080, también con errores (T-235). En registro, con ventanas de 920 px de alto o menos, se omiten el antetítulo y la descripción.

## [1.3.1] — 2026-11-30

### Añadido
- **Evidencias de la entrega del MVP** en `docs/evidencias/` (T-232), con un índice que cubre los 11 requisitos de la entrega:
  - 32 capturas de navegador y de terminal del stack de lanzamiento;
  - 18 capturas de las suites de pruebas y de seguridad, con sus logs.
- **Dataset de demostración** en `scripts/demo/` (T-232):
  - 18 relojes con 3 fotografías generadas con Figma;
  - `seed.py`, que lo carga por la API con 11 usuarios ficticios y 33 pedidos repartidos en 60 días;
  - `capture.mjs`, que genera las capturas.
- **`README.md` general del proyecto:** objetivos, arquitectura, puesta en marcha, despliegue (con un túnel de Cloudflare opcional), operación, pruebas, seguridad y evidencias.

### Corregido
- **Asistente:** el presupuesto que deduce de la conversación se guardaba 100 veces menor. Por ejemplo, «S/ 50 000» quedaba como S/ 500, porque el modelo da soles y el dominio esperaba céntimos (T-233).
- **Asistente:** la búsqueda de productos pasa la categoría, el movimiento, el material, el precio y el diámetro como filtros, no como texto. Así, «buceo automático» ya encuentra relojes (T-233).
- **Accesibilidad:** el enlace «¿Olvidaste tu contraseña?» de `/ingresar` tiene ahora el área táctil mínima de 24 px (WCAG 2.5.8).

## [1.3.0] — 2026-11-30

### Añadido
- **API:** `GET /api/v1/reports/dashboard`, solo para administradores y sin caché (T-141, D-073). Reúne en una llamada los KPI, las alertas y las tablas del panel, con las mismas cifras que los listados de pedidos, stock y ventas. Cada fila trae solo lo que muestra el panel.

### Cambiado
- El panel `/admin` hace una sola petición en lugar de cinco. Si el resumen falla, muestra «No disponible» con «Reintentar», en lugar de dejar sin datos solo la tarjeta afectada.

## [1.2.1] — 2026-11-30

### Cambiado
- La ficha del cliente del backoffice ya no muestra la fecha de nacimiento, y la API (`GET /api/v1/identity/admin/customers/{user_id}`) ya no la envía. Así lo recomendó el asesor legal (D-072). La fecha se sigue guardando solo para verificar la mayoría de edad, y el cliente la sigue viendo en su cuenta.

### Corregido
- Si la base de datos no responde o corta la conexión, la API responde 503 `db_unavailable` («Servicio no disponible temporalmente.») en lugar de 500 `internal_error`. Los demás errores inesperados siguen dando 500 (T-229).

## [1.2.0] — 2026-11-29

### Añadido
- **Clientes en el backoffice** (RF13.04, D-069): `/admin/clientes`, con búsqueda por nombre o correo, filtro de rol, paginación y número de pedidos. La ficha de solo lectura reúne el perfil completo y los pedidos del cliente, y enlaza con su actividad.
  - **Auditoría:** abrir una ficha queda registrado (`identity.customer_viewed`, sin copiar los datos vistos), y la propia ficha lo avisa.
- **Auditoría en el backoffice** (lectura de RF14, D-069): `/admin/auditoria`, con filtros por fecha (Lima), acción, entidad y actor (nombre o correo), y el detalle de cada entrada con los campos antes y después. El actor puede ser una persona o «Sistema». El registro sigue siendo de solo inserción.
- **Pedidos del administrador:** filtro por cliente (`user_id`) y enlace «Ver cliente» en el detalle.
- **API:** `GET /api/v1/identity/admin/customers` (y `/{user_id}`), `GET /api/v1/audit/log` (y `/{entry_id}`), `GET /api/v1/audit/filters` y el parámetro `user_id` en `GET /api/v1/orders/admin`. Solo para administradores.

### Seguridad y privacidad
- El backend lee los correos por una vista mínima (`app.auth_emails`, solo id y correo, migración 0016), sin acceso a las tablas de Auth.
- Las páginas nuevas son `no-store` y `noindex` y solo admiten GET. La búsqueda viaja solo en la URL de la lista (D-071) y nunca pasa a la ficha, y la ficha no se precarga.
- Verificación transversal con mutaciones (T-225f): la suite detecta que falte la autorización, el registro de auditoría o los escapes.

### Notas
- Migraciones nuevas: 0016 (vista de correos e índice de perfiles) y 0017 (índices de auditoría). Se aplican con `deploy/scripts/migrate.sh`.
- La ficha muestra la fecha de nacimiento exacta (D-069.2). Se retiró en la 1.2.1 (D-072).

## [1.1.1] — 2026-11-29

### Corregido
- Si la base de datos no responde, el backend devuelve un error a los 10 s (500, `internal_error`), en lugar de quedarse colgado hasta el tiempo límite de TCP.
- La limpieza diaria de Storage solo considera las imágenes de las carpetas de producto (`<uuid>/<archivo>`). Un archivo suelto en la raíz del bucket, u otra carpeta, ya no se trata como huérfano ni se borra.
- Los registros del backend ya no duplican cada petición (el registro de accesos de uvicorn) ni anotan el healthcheck que va bien cada 30 s. Sus fallos sí se registran.
- En Git Bash, `restore.sh` ya no falla con un `TMPDIR` escrito con barras invertidas (`C:\…`).

## [1.1.0] — 2026-11-29

### Añadido
- Recuperación de contraseña (RF01.04, D-068): enlace «¿Olvidaste tu contraseña?» en el ingreso, `/recuperar` y `/nueva-contrasena` (T-221).
  - La respuesta es la misma exista o no la cuenta, así que no revela qué correos están registrados.
  - La contraseña nueva solo se acepta desde una sesión creada por el enlace del correo hace 15 minutos o menos.
  - Al cambiarla se cierran las demás sesiones del cliente.

### Corregido
- En el stack de lanzamiento, los correos de Auth (confirmación, recuperación y los demás) salían con la plantilla por defecto de Supabase, en inglés. Ahora usan las plantillas y los asuntos de Valmont en español (T-222).
- La contraseña se limita a 72 bytes, el máximo real de Auth, también en el registro. Antes, una contraseña de entre 73 y 1024 caracteres daba un error genérico sin indicar el campo.

### Límites conocidos
- El enlace de recuperación solo funciona en el navegador donde se pidió (PKCE).

## [1.0.0] — 2026-11-29

Primera versión del MVP de Valmont, tienda de alta relojería mecánica (Fases 0 a 7 de `docs/planning.md`).

### Tienda
- Catálogo con filtros, búsqueda que entiende tildes, ficha de producto con galería y especificaciones, y promociones vigentes con su precio.
- Registro con confirmación por correo, inicio de sesión (Supabase Auth, tokens ES256) y perfil del cliente.
- Carrito con selección de líneas y avisos de stock y precio, y lista de deseos.
- Checkout con entrega a domicilio o recojo en la boutique, pago simulado y seguimiento del pedido.
- Páginas legales, con la política de privacidad `2026-11`.

### Backoffice (`/admin`)
- Productos: alta, edición, publicación e imágenes.
- Inventario: lista con umbral, movimientos, registro y confirmación de mermas.
- Promociones: lista, alta, edición, activar y desactivar.
- Pedidos: lista, detalle y cambios de estado.
- Reportes de ventas por día, semana o mes, con gráfico y una tabla equivalente.

### Asistente de IA
- Tres modos: producto, pedido y recomendaciones. Trabaja con una lista cerrada de herramientas autorizadas por el backend; precio, stock y estado salen siempre de la base de datos.
- OpenRouter con cero retención (ZDR), presupuesto diario, límites por cliente y modo degradado sin modelo.
- Aviso versión 2 y gustos que el cliente puede ver, borrar y exportar. Purga programada de los chats con más de 24 h y de los gustos inferidos caducados. El aviso y la política de privacidad tienen el visto bueno del asesor legal (D-066).

### Seguridad
- La autorización se decide siempre en el backend y cada cliente solo ve sus datos. El backend se conecta con el rol de base de datos `valmont_app`, de mínimos privilegios, y la auditoría es de solo inserción.
- Auditorías finales con Opus de orders, payments y assistant, sin hallazgos críticos ni altos abiertos.
- Proxy Caddy con HTTPS, HSTS configurable, cabeceras de seguridad y errores 502 con el formato común. Orígenes permitidos derivados de `PUBLIC_URL`.

### Despliegue y operación
- Stack de Docker Compose con Supabase autohospedado, backend, frontend y Caddy (`deploy/`).
- Copias diarias cifradas con GPG y restauración verificada, idéntica tabla a tabla.
- Temporizadores de systemd para la purga del asistente y la limpieza de Storage, con alerta en journald.
- Recojo en tienda y asistente configurables por `deploy/.env`.
- Manual de operación en `docs/deploy.md`: preparación, operación diaria, actualización, rotación de claves e incidencias.

### Calidad
- Regresión completa de T-207: 5848 pruebas unitarias, 4021 de integración, 13300 de Vitest y 2634 E2E con Playwright y axe, más pruebas de rendimiento y latencia.

### Límites conocidos
- La operación en Linux (`docs/deploy.md` §B y §E) está descrita, pero aún no se ha probado en un servidor Linux real.
- Los límites del asistente viven en la memoria del proceso, así que valen para una sola réplica del backend.
- Aún no hay recuperación de contraseña (RF01.04, POSTERIOR); llega en la 1.1.0.
- Clientes y Auditoría del backoffice aparecen como «Pronto», y los reportes no se exportan.

