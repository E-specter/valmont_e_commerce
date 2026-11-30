# Evidencias de la entrega del MVP

Capturas de la versión **v1.3.x** de Valmont.
- **Dónde se tomaron:** en el **stack de lanzamiento** (`deploy/compose.yml`, proyecto Docker `valmont-demo`, `https://localhost:18443`), con la construcción de producción detrás de Caddy, el 2026-11-30.
- **Datos:** el dataset de demostración de [`scripts/demo/`](../../scripts/demo/), cargado por la API real:
  - 18 relojes con 3 fotografías cada uno, generadas con la IA de Figma (diseños originales, no productos reales);
  - 11 usuarios ficticios con correos `@example.com`;
  - 33 pedidos repartidos en 60 días.
- **Cómo se hicieron:**
  - las capturas del navegador, con [`scripts/demo/capture.mjs`](../../scripts/demo/capture.mjs). El marco con la barra de direcciones muestra la URL real de cada página, y el script comprueba el contenido esperado antes de cada captura;
  - las capturas de terminal, a partir de la salida real de los comandos, guardada en `*/logs/*.txt` junto a cada imagen.
- **No hay contraseñas ni claves** en ninguna imagen ni en ningún log.

| # | Requisito de la entrega | Evidencias |
|---|---|---|
| 1 | Catálogo de productos | [Portada](01-catalogo/01-portada.png) · [Listado](01-catalogo/02-listado.png) · [Filtro por categoría](01-catalogo/03-filtro-categoria.png) · [Ficha con galería y especificaciones](01-catalogo/04-ficha.png) |
| 2 | Carrito con un producto agregado | [Carrito](02-carrito/01-carrito.png) |
| 3 | Pedido generado con estado visible | [Checkout con dirección](03-pedido/01-checkout-direccion.png) · [Pedido creado, pendiente de pago](03-pedido/02-pedido-creado.png) · [Mis pedidos con sus estados](03-pedido/03-lista-pedidos.png) · [Detalle con historial de estados](03-pedido/04-detalle-pedido.png) |
| 4 | Pago simulado y registro de intentos | [Intento rechazado registrado](04-pago/01-intento-rechazado.png) · [Pago aprobado](04-pago/02-pago-aprobado.png) · [Intentos del pedido](04-pago/03-intentos-pago.png) |
| 5 | Panel de administración: stock y movimientos | [Inventario con stock bajo y agotado](05-admin-inventario/01-inventario.png) · [Movimientos de un producto](05-admin-inventario/02-detalle-movimientos.png) · [Panel con KPI y alertas](05-admin-inventario/03-panel.png) |
| 6 | Asistente con una recomendación | [Pregunta y respuesta](06-asistente/01-recomendacion.png) · [Tarjetas con precio y stock de la BD](06-asistente/02-tarjetas.png) |
| 7 | Pruebas de software | [Resumen con comandos y resultados](07-pruebas/RESUMEN.md) · [pytest unitario: 6087](07-pruebas/03-pytest-unitario.png) · [pytest integración con BD: 4385](07-pruebas/04-pytest-integracion.png) · [Vitest: 14 400](07-pruebas/07-vitest.png) · [E2E Playwright completa](07-pruebas/08-e2e-playwright-completa.png) · [Accesibilidad WCAG 2.2 AA y rendimiento](07-pruebas/10-e2e-t208-a11y-rendimiento.png) · [Stock y reservas](07-pruebas/11-inventario-stock-reservas.png) · [Pago simulado e idempotencia](07-pruebas/13-pagos-simulado-idempotencia.png) · [Resumen del panel](07-pruebas/16-resumen-panel-t141-backend.png) · [Accesibilidad de /ingresar](07-pruebas/20-a11y-ingreso-fix.png) |
| 8 | Pruebas de seguridad | [Resumen con comandos y resultados](08-seguridad/RESUMEN.md) · [Suite de seguridad del backend](08-seguridad/01-pytest-seguridad-por-nombre.png) · [Autorización 401/403 e IDOR](08-seguridad/10-autorizacion-401-403-idor.png) · [Precio y stock desde la BD](08-seguridad/11-precio-y-stock-desde-la-bd.png) · [Inyección, XSS y LIKE](08-seguridad/12-inyeccion-xss-like.png) · [Cabeceras y límite 413](08-seguridad/14-cabeceras-limites-413.png) · [Barandillas del asistente](08-seguridad/17-asistente-barandillas.png) · [Logs sin secretos](08-seguridad/18-sin-secretos-en-logs.png) · [Privacidad y auditoría de solo inserción](08-seguridad/19-privacidad-ficha-y-auditoria-solo-insercion.png) · [Mutación: el código previo a T-233 falla](08-seguridad/20-t233-mutacion-codigo-previo.png) |
| 9 | Resumen de despliegue | [docker compose ps: 8 servicios](09-despliegue/01-docker-compose-ps.png) · [Construcción y arranque](09-despliegue/02-docker-compose-up.png) · [Comprobaciones HTTP y cabeceras](09-despliegue/03-comprobaciones-http.png) · la app en `https://localhost:18443` (barra de direcciones de las capturas 1 a 6) |
| 10 | Auditoría, logs y métricas | [Registro de auditoría](10-auditoria-metricas/01-auditoria.png) · [Detalle antes y después](10-auditoria-metricas/02-detalle-entrada.png) · [Reportes de ventas (60 días)](10-auditoria-metricas/03-reportes.png) · [Pedidos del admin](10-auditoria-metricas/04-pedidos.png) · [Clientes](10-auditoria-metricas/05-clientes.png) · [Ficha de cliente auditada](10-auditoria-metricas/06-ficha-cliente.png) |
| 11 | Mantenimiento: migración, copias y documentación | [Migraciones 0001 → 0017](11-mantenimiento/01-migraciones.png) · [Copia cifrada con GPG y su suma](11-mantenimiento/02-copia-cifrada.png) · [Versión del esquema](11-mantenimiento/03-version-esquema.png) · [Manual: cómo actualizar](11-mantenimiento/04-manual-actualizar.png) |

**Túnel de Cloudflare:** no se publicó, por decisión del propietario. La exposición pública queda documentada en el [README](../../README.md#despliegue) y la evidencia de despliegue es el stack en ejecución en local.

**Límite del dataset:** el registro de auditoría conserva la fecha real de la carga (2026-11-30), porque es de solo inserción. Los pedidos y los movimientos se fecharon en los 60 días anteriores solo en esta instancia de demostración.
