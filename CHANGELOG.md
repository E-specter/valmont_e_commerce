# Registro de cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versiones con [SemVer](https://semver.org/lang/es/). Detalle por tarea en `docs/agents/tasks.md` y decisiones en `docs/decisions.md`.

## [1.1.1] — 2026-11-29

### Corregido
- Si la base de datos no responde, el backend falla a los 10 s, con el error de servicio no disponible, en lugar de quedarse colgado hasta el tiempo límite de TCP.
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

