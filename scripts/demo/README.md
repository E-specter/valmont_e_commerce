# Carga de demostración (T-232b)

`seed.py` deja una instancia de Valmont recién desplegada con datos verosímiles de una boutique de Lima: catálogo, stock, promociones, clientes, pedidos con historia y listas de deseos. Usa la API real, así que se cumplen las reglas de negocio.

## Qué crea

- **Usuarios** (Auth admin): la administradora Lucía Paredes Valdivia y 10 clientes (`nombre.apellido@example.com`), con teléfono, fecha de nacimiento, política de privacidad vigente aceptada y marketing variado.
- **Catálogo** (`catalog.json`): 5 categorías y 18 productos publicados, con especificaciones y 3 imágenes cada uno (la 1 es la portada).
- **Inventario**: umbral de stock bajo 3, entradas iniciales de 3 a 12 unidades, una merma, un ajuste de inventario y una devolución; al final 3 productos con stock bajo y 1 agotado. Los `made_to_order` no llevan stock.
- **Promociones**: una vigente (15 % en Deportivos), una ya terminada (10 % en Buceo) y una programada (12 % en tres cronógrafos).
- **Pedidos**: 33 de la carga más los 2 que crean las capturas de `capture.mjs` (carrito → checkout → pago simulado → transiciones del administrador): entregados, enviados, en preparación, pagados, listos para recojo, cancelados, 1 expirado y 2 pendientes de pago recientes. Hay envíos a distritos de Lima y recojo en la boutique, y pagos aprobados al primer intento o tras un rechazo (tarjetas `0002`, `9995`, `0069`).
- **Listas de deseos** para 8 clientes.
- **Categorías con descripción** (`catalog.json` → `description`): se aplican con PATCH si faltan o difieren (T-237).
- **Cuentas invitado** (T-237): `invitado01@example.com` … `invitado05@example.com`, rol cliente con perfil completo (nombre, teléfono, nacimiento adulto, privacidad aceptada), sin pedidos, con 2-3 deseos y 1 producto en el carrito cada una. La contraseña es legible para dictarla (`Palabra-palabra-NNNN`, generada con `secrets`) y va a `--credentials-out` como `DEMO_GUEST_NN_EMAIL/PASSWORD`.
- **Carritos**: 3 clientes (no Camila, que queda con el carrito vacío) con 1-2 productos.
- **Conversaciones del asistente**: 4 clientes (no Camila) aceptan el aviso y mantienen 2-3 turnos reales (9 mensajes en total, llamadas de pago al proveedor). Si la respuesta llega degradada o con error, avisa y pasa al siguiente cliente sin reintentar; un cliente que ya tiene conversación se omite.

## Ejecutarlo

```bash
uv run --project backend python scripts/demo/seed.py \
    --base-url https://localhost:18443 --credentials-out <ruta>/demo.env
```

- Requiere el stack de lanzamiento en marcha, `deploy/.env` (solo lee `ANON_KEY` y `SERVICE_ROLE_KEY`), Docker y las imágenes en `scripts/demo/images/`; si falta alguna, falla antes de crear nada.
- Para `localhost` acepta el certificado interno de Caddy; con cualquier otro host exige `--ca-bundle`.
- `--compose-project` (por defecto `valmont-demo`) y `--deploy-dir` eligen el stack al que se accede por `psql`.
- `--credentials-out` (formato `.env`) recibe las contraseñas aleatorias: `DEMO_BASE_URL`, `DEMO_ADMIN_EMAIL/PASSWORD`, `DEMO_CUSTOMER_EMAIL/PASSWORD` (Camila Torres, con varios pedidos, carrito vacío y el aviso del asistente sin aceptar) y `DEMO_CUSTOMER_NN_EMAIL/PASSWORD` y `DEMO_GUEST_NN_EMAIL/PASSWORD`. El script avisa si la ruta está en el repositorio y no la ignora git. Nada de esto se imprime.
- Es idempotente: omite lo que ya existe (SKU, correo, promoción) e informa; si ya hay pedidos, no crea ni retrofecha ninguno. Si falta la contraseña guardada de un usuario existente, la regenera.

## Límites

- La base de datos se usa solo para dar el rol de administrador, forzar el vencimiento del pedido expirado y **retrofechar**: la carga dura minutos, así que un paso SQL explícito desplaza hacia atrás los pedidos cerrados (pedido, pago, historial de estados, intentos de pago, reservas y movimientos de stock) hasta 58 días, y los movimientos manuales, productos y perfiles. Existe solo para la instancia de demostración: **no lo uses en producción**.
- **La auditoría (`app.audit_log`) conserva la fecha real de la carga**: es de solo inserción y no se toca. Los dos pendientes recientes y las reservas activas tampoco se retrofechan.
- No hay recuperación si la carga se interrumpe a mitad de los pedidos: lo creado se queda y una segunda ejecución no los repite; para repetirlo limpio, se recrea la instancia.
- Las fechas de alta de Auth (`auth.users`) son las reales.
- **Las conversaciones del asistente caducan a las 24 h** del último mensaje (regla de privacidad, SPEC R7). Para una exposición posterior, vuelve a ejecutar la carga el mismo día: solo repite las conversaciones caducadas, unos 9 mensajes de pago al proveedor.
