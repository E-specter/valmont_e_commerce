# Ficha de lanzamiento — Valmont_E_Commerce

> Pasos para poner el sistema en marcha en un equipo **Windows 11** o **Linux** (D-011).
> Leyenda: ✅ verificado en el equipo de desarrollo (A: 2026-10-26; C: 2026-10-27, T-104) · 🕒 se verifica al terminar la tarea indicada · 🧭 previsto, aún sin verificar.
> Comandos detallados: [setup.md](setup.md) §3. Nunca pegues claves ni secretos en chats, tickets ni en este documento.

## A. Desarrollo en Windows 11

| # | Paso | Comando / acción | Estado |
|---|---|---|---|
| 1 | Requisitos | Windows 11 con virtualización activa y WSL2; ≥ 8 GB de RAM (16 recomendados); ~15 GB libres; Git, Node ≥ 22.23 y uv ≥ 0.12 | ✅ |
| 2 | Instalar Docker Desktop | `winget install -e --id Docker.DockerDesktop --accept-package-agreements --accept-source-agreements` → abrir Docker Desktop → aceptar términos → esperar "Engine running" | ✅ |
| 3 | Comprobar Docker | Terminal **nueva**: `docker run --rm hello-world` → "Hello from Docker!" | ✅ |
| 4 | Clonar e instalar la CLI de Supabase | `git clone <repo>` → `cd valmont_e_commerce` → `git config core.hooksPath .githooks` (hooks de commits, D-026) → `npm install` (instala la CLI 2.120.0 fijada) | ✅ |
| 5 | Arrancar la BD local | `npm run db:start` (la 1.ª vez descarga ~3–5 GB) → `npm run db:status` | ✅ |
| 6 | Configurar el backend | `cd backend` → `Copy-Item .env.example .env` (los valores por defecto apuntan a Supabase local; los tokens se verifican con el JWKS público, D-018). Único secreto: `SUPABASE_SERVICE_ROLE_KEY` = `SERVICE_ROLE_KEY` de `npx supabase status -o env`, para subir imágenes (D-019); solo en tu `.env` | ✅ |
| 7 | Instalar y probar el backend | `uv sync` → `uv run pytest -q` | ✅ |
| 8 | Crear las tablas | `uv run alembic upgrade head` → `uv run alembic current` muestra `(head)` | ✅ |
| 9 | Levantar la API | `uv run fastapi dev src/valmont/main.py` → http://127.0.0.1:8000/docs | ✅ |
| 10 | Levantar el frontend | `cd frontend` → `npm install` → `npx astro dev` → http://localhost:4321 | ✅ build verificado (`astro dev` aún sin abrir) |
| 11 | Primer administrador | Registrar el usuario desde la app (o Studio → Authentication → Add user), llamar una vez a `GET /api/v1/identity/me` para crear su perfil, y en Studio → SQL: `update app.profiles set role = 'admin' where user_id = '<uuid>';` | ✅ perfil al vuelo (T-016) y promoción probada con rutas de administración reales (C-8, T-104) |
| 12 | Apagar | `npm run db:stop` (conserva los datos) | ✅ |

**Servicios locales:** API y Auth `:54321` · Postgres `:54322` · Studio `:54323` · Mailpit `:54324` (aquí llegan los correos de registro y recuperación).

## B. Desarrollo en Linux (Ubuntu 24.04 LTS u otra distribución)

| # | Paso | Comando / acción | Estado |
|---|---|---|---|
| 1 | Docker Engine | Instalar según https://docs.docker.com/engine/install/ (repositorio oficial de tu distribución) → `sudo usermod -aG docker $USER` → cerrar sesión y volver a entrar | 🕒 sin verificar aún |
| 2 | Node y uv | Node ≥ 22.23 (repositorio de NodeSource o `nvm`) · `curl -LsSf https://astral.sh/uv/install.sh \| sh` | 🕒 sin verificar aún |
| 3 | Resto | Los pasos 4–12 de la sección A son idénticos; en el paso 6 usa `cp .env.example .env` | 🕒 sin verificar aún |

## C. Lanzamiento en un equipo (Windows 11 o Linux)

Los mismos archivos de Docker Compose sirven en los dos sistemas (D-029). **Verificado de punta a punta en este Windows 11 el 2026-10-27 (T-104)**, con puertos poco comunes a petición del usuario: `127.0.0.1:18080/18443` y Mailpit en `18025`.

```
navegador ──HTTPS──► Caddy (D-029; el único que publica puertos)
                        ├── /api/v1/...     → backend (FastAPI, rol de BD valmont_app)
                        ├── /auth/v1/...    → Kong → Supabase Auth (tokens ES256, JWKS)
                        ├── /storage/v1/... → Kong → Supabase Storage (bucket products)
                        └── /               → frontend (Astro con @astrojs/node)
                       backend ──────────────► Postgres de Supabase autohospedado (esquema app)
```

| # | Paso | Detalle | Estado |
|---|---|---|---|
| 1 | Requisitos del equipo | Mínimo 4 GB de RAM, 2 núcleos y 40 GB SSD; recomendado 8 GB, 4 núcleos y 80 GB (documentación de Supabase autohospedado). Las imágenes ocupan unos 3–4 GB. | 🧭 |
| 2 | Docker | Windows 11: Docker Desktop (sección A, pasos 2–3). Linux: Docker Engine (sección B, paso 1). | ✅ Windows 11 |
| 3 | Código | `git clone <repo>` en la rama de la versión a lanzar → `git config core.hooksPath .githooks`. | 🧭 |
| 4 | Secretos | `sh deploy/scripts/generate-env.sh` (en Windows, desde Git Bash o WSL; necesita Node ≥ 16 o Docker), o `node deploy/scripts/generate-env.mjs deploy/.env.example deploy/.env`. Genera contraseñas aleatorias y la clave EC P-256 de Auth (ES256, D-018) sin imprimirlas.<br>- **No sobrescribe** un `deploy/.env` existente, y no se puede regenerar después del primer arranque: la BD ya creada dejaría de aceptar a Auth y a Storage.<br>- Antes de arrancar, revisa `SITE_ADDRESS`, `BIND_ADDRESS`, `HTTP_PORT`, `HTTPS_PORT`, `MAILPIT_PORT`, `PUBLIC_URL` y `SMTP_*`.<br>- `PUBLIC_URL` lleva el puerto cuando no es el 443 (por ejemplo `https://localhost:18443`). Debe ser `https` y **se graba en el frontend al compilar** (`security.allowedDomains` de Astro, T-018h): cambiar de dominio o de puerto exige `docker compose -f deploy/compose.yml build frontend` y volver a levantar; sin esto, todo POST de `/bff` y `/salir` da 403 por `Origin`.
- `HSTS_MAX_AGE`: vacío en local; con dominio real y certificado público, `31536000` (Caddy envía `Strict-Transport-Security: max-age=31536000`, sin `includeSubDomains` ni `preload`). Tras cambiarlo o editar el `Caddyfile`, recrea Caddy con `docker compose up -d --force-recreate --no-deps caddy` (un `up -d caddy` no recarga el archivo).<br>- **Nunca** reutilices los valores de desarrollo. | ✅ |
| 5 | Arrancar | `docker compose -f deploy/compose.yml --profile local up -d --build --wait`. Sin `--profile local` no hay Mailpit y hace falta un SMTP real para los correos de confirmación. Resultado esperado: 7 servicios en `healthy`, más Caddy en marcha (no tiene healthcheck). | ✅ |
| 6 | Migraciones | `sh deploy/scripts/migrate.sh`. Aplica las migraciones con el rol propietario, da `LOGIN` y contraseña a `valmont_app` y crea el bucket `products` (público, 5 MiB, jpeg/png/webp). **No** uses `run --rm backend alembic upgrade head`: correría como `valmont_app`, que no puede cambiar el esquema. | ✅ 0001 → 0006 · ✅ 0001 → 0017 el 2026-11-30 (T-232, stack `valmont-demo`; incluye la 0016 con la vista `app.auth_emails`) |
| 7 | Rol de BD de la app | El backend se conecta como `valmont_app` (T-101): sin poder de esquema, y solo `SELECT, INSERT` en `audit_log` y `stock_movements`. Para comprobarlo: `docker compose -f deploy/compose.yml exec -T db psql -U postgres -d postgres -c "select usename, count(*) from pg_stat_activity group by 1;"`. | ✅ |
| 8 | Primer administrador | El usuario se registra en la app y llama una vez a `GET /api/v1/identity/me`. Después, como no hay Studio: `docker compose -f deploy/compose.yml exec -T db psql -U postgres -d postgres -c "update app.profiles set role = 'admin' where user_id = '<uuid>';"` | ✅ |
| 9 | Comprobar | 1. `docker compose -f deploy/compose.yml ps` → todos en `healthy`.<br>2. `https://<sitio>/` → 200.<br>3. `/api/v1/catalog/products` → 200.<br>4. `/auth/v1/.well-known/jwks.json` → una clave EC.<br>5. Registro → correo (Mailpit en `http://127.0.0.1:<MAILPIT_PORT>`) → login → `/api/v1/identity/me` → 200.<br>Caddy no expone `/health`, a propósito. | ✅ |
| 10 | Copias de seguridad | Copia diaria cifrada con GPG en un disco distinto, más una copia semanal fuera del equipo (D-030), y restauración probada. Ver «Copias de seguridad y restauración», abajo. | ✅ 2026-10-28 |
| 11 | Actualizar | `git pull` → `docker compose -f deploy/compose.yml up -d --build --wait` → `sh deploy/scripts/migrate.sh`. | 🧭 |
| 12 | Proxy y subida de imágenes | Caddy conserva `Content-Length` (el backend rechaza con 413 los cuerpos sin ella, T-029). Verificado: HTTP/1.1 y HTTP/2 con la cabecera → 201; `chunked` → 413; exactamente 5 MiB → 201; 5 MiB + 1 → 413. | ✅ |
| 13 | Rotar o revocar claves de firma de Auth | Tras revocar una clave, reinicia el backend: cachea las claves públicas por `kid` sin caducidad (D-018). | 🧭 |
| 13b | Cabeceras de Caddy (T-018h) | Todas las respuestas llevan `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` y `Content-Security-Policy: frame-ancestors 'none'`, sin `Server`; las rutas de Kong, sin `X-Kong-*`. Con el backend caído, `/api/*` responde 502 con el formato de error común. | ✅ 2026-11-29 (T-018h, stack aparte) |
| 13c | Correos de Auth en español (T-222) | Auth usa las plantillas y los asuntos de `supabase/templates/` (los mismos que en desarrollo), que Caddy le sirve en `:8090` solo por la red interna. Tras editar una plantilla: `docker compose -f deploy/compose.yml up -d --force-recreate --no-deps caddy auth`. Auth no depende de Caddy (Caddy ya depende de Kong y Kong de Auth: sería un ciclo); si Caddy no hubiera arrancado al enviarse un correo, ese saldría con la plantilla por defecto. | ✅ 2026-11-29 (T-222, stack aparte: registro y recuperación en español a través de Caddy; `:8090` inalcanzable desde el equipo) |
| 14 | Apagar | `docker compose -f deploy/compose.yml --profile local down` conserva los datos. Cada contenedor se detiene en menos de 1 s (`init: true`). **`down -v` borra la BD y las imágenes subidas**: pasa la puerta D-011. | ✅ |
| 15 | Demostración pública (opcional, T-236) | `sh deploy/scripts/tunnel.sh up` arranca un túnel rápido de Cloudflare (servicio `tunnel`, perfil `tunnel`, `cloudflare/cloudflared:2026.10.7`), sin cuenta ni dominio. Pone su URL `https://….trycloudflare.com` en `PUBLIC_URL`, guarda el valor anterior en `deploy/.env.tunnel-previous`, reconstruye el frontend y recrea los servicios. `status` muestra la URL y `down` lo deshace.<br>- Cloudflare termina el TLS y entra por el puerto interno `:8081` de Caddy (sin publicar), que reenvía `X-Forwarded-Proto: https` al frontend. El sitio `SITE_ADDRESS` no cambia.<br>- La URL cambia en cada `up`; mientras dura, los formularios solo funcionan desde ella y las sesiones previas caducan. El registro nuevo necesita confirmar el correo: en la demo se usan cuentas preparadas.<br>- Sin SLA (Cloudflare limita los túneles rápidos): solo para demostraciones. | 🧭 |

**Notas de la prueba local:**
- El certificado de `localhost` lo emite la CA interna de Caddy. El navegador avisa: acepta el aviso o importa la raíz desde el volumen `valmont_caddy-data`.
- Con puertos no estándar, entra directamente por `https://localhost:<HTTPS_PORT>`. La redirección desde HTTP apunta al 443 sin el puerto; en producción, con 80/443, es correcta.
- Las filas de `app.audit_log` no se pueden borrar ni siquiera en pruebas (triggers de solo inserción). Un stack de prueba limpio exige recrear el volumen `valmont_db-data` (puerta D-011).

### Copias de seguridad y restauración (D-030, T-103)

**Probado el 2026-10-28** en este Windows 11:
- copia cifrada del stack principal;
- restauración en un stack nuevo y vacío, idéntica al origen: conteos, permisos, usuarios, imagen byte a byte y `audit_log`;
- negativa a repetir la restauración;
- fallo forzado, seguido de `--sobrescribir`.

**Vuelto a probar el 2026-11-29 (T-018g)** con stacks aparte (`valmont-t018h` → `valmont-t018g`): restauración idéntica en las 61 tablas de `app`, `auth` y `storage` (huella por tabla), imagen byte a byte, login de un cliente restaurado, `--sobrescribir` sin `NOTICE`, aviso de borrado interrumpido y guarda de `TMPDIR`. **Desde la migración 0013 los datos de `auth` se cargan antes que `app`**; las copias anteriores a T-018g no se podían restaurar con el `restore.sh` antiguo.
- **Git Bash:** desde T-224, `TMPDIR` admite barras invertidas (`C:\…`): `restore.sh` fallaba con ellas en `tar -x`; los dos scripts las convierten en normales.

**Una vez, en el servidor:**
1. Genera tu par de claves GPG **en tu equipo**, no en el servidor, y guarda la privada fuera del servidor.
2. Importa en el servidor **solo la clave pública**: `gpg --import publica.asc`.
3. Anota su **huella completa de 40 caracteres** con `gpg --fingerprint`. Es el valor de `BACKUP_GPG_RECIPIENT`; un nombre o un correo podría coincidir con otra clave.
4. Crea la carpeta de copias **en un disco distinto del sistema**. En Windows, restringe sus permisos, porque en NTFS los de Unix no protegen nada:
   ```
   icacls D:\copias-valmont /inheritance:r /grant:r "%USERNAME%:(OI)(CI)F"
   ```

**Copia diaria:**
```
BACKUP_GPG_RECIPIENT=<huella de 40 hex> BACKUP_DIR=/d/copias-valmont BACKUP_KEEP_DAYS=14 sh deploy/scripts/backup.sh
```
- Cada copia son dos archivos: `valmont-<fecha>.tar.gpg` (cifrado) y `valmont-<fecha>.tar.gpg.sha256`.
- Se comprueban **sin la clave** con `sha256sum -c valmont-<fecha>.tar.gpg.sha256`.
- Dentro van el esquema `app`, los datos de `auth`, los de `storage.buckets` y `storage.objects`, y los archivos de Storage.
- **`deploy/.env` no va en la copia:** guárdalo aparte y cifrado.

Para programarla:
- **Linux (`crontab -e`):**
  ```
  0 3 * * * cd /opt/valmont && BACKUP_GPG_RECIPIENT=<huella> BACKUP_DIR=/mnt/copias/valmont sh deploy/scripts/backup.sh >> /mnt/copias/valmont/backup.log 2>&1
  ```
- **Windows (Programador de tareas, con Git Bash):**
  ```
  schtasks /Create /TN "Valmont copia diaria" /SC DAILY /ST 03:00 /TR "\"C:\Program Files\Git\bin\bash.exe\" -lc \"cd /c/valmont && BACKUP_GPG_RECIPIENT=<huella> BACKUP_DIR=/d/copias-valmont sh deploy/scripts/backup.sh >> /d/copias-valmont/backup.log 2>&1\""
  ```
  Docker Desktop necesita la sesión iniciada (§D).

**Copia semanal fuera del equipo (D-030):** copia el último `.tar.gpg` **y** su `.sha256` a un disco que se guarda en otro sitio, o a tu carpeta sincronizada en la nube. Después comprueba la suma en el destino. Como el archivo va cifrado, puede salir del equipo.

**Restaurar:**
1. Levanta un stack **nuevo y vacío** con las **mismas imágenes** que la copia (el `MANIFEST` las registra) y **sin** `migrate.sh`. Exporta `HTTP_PORT`, `HTTPS_PORT`, `MAILPIT_PORT` y `PUBLIC_URL` iguales a los del `up`, en **todos** los comandos, también en `restore.sh`.
2. Con la clave **privada** en el llavero y el `.sha256` junto a la copia:
   ```
   sh deploy/scripts/restore.sh -p <proyecto> --confirmo-restaurar /ruta/valmont-<fecha>.tar.gpg
   ```
   - Sin `--confirmo-restaurar` no hace nada.
   - Se niega si el destino ya tiene datos.
   - Antes de escribir comprueba las sumas, la clave, los permisos, la versión de Postgres y que los archivos sean regulares.
3. Comprueba que:
   - se puede iniciar sesión con un usuario cuya contraseña conozcas (`v1.0.0` no tiene recuperación de contraseña);
   - un producto muestra su imagen `image/*`;
   - `app.audit_log` conserva sus filas;
   - el backend se conecta como `valmont_app`;
   - la búsqueda con tildes funciona.

**Si algo falla:**
- **"RESTAURACIÓN INCOMPLETA":** el destino quedó a medias. Recrea el stack vacío (puerta D-011) o repite con `--sobrescribir`. Ten en cuenta que `--sobrescribir` borra `app`, incluido `audit_log`, y los datos de `auth` y `storage`.
- **"FALLÓ EL BORRADO":** se revirtió y el destino no cambió. Corrige lo que indica el error, por ejemplo una tabla propia con una clave foránea a `auth.users`.
- **Aviso de imágenes:** el destino usa otras imágenes. No es un fallo si solo difieren las `valmont-*` (pasa siempre con otro nombre de proyecto). Si difieren las de Supabase, restaura sobre las mismas versiones.

**Advertencias:**
- La copia va cifrada pero **no firmada**.
- Contiene hashes de contraseñas, secretos MFA y refresh tokens vigentes, que siguen sirviendo después de restaurar.
- Si cambian las imágenes de Supabase, repite la prueba de restauración.

## D. Windows 11 frente a Linux para el lanzamiento

| Aspecto | Windows 11 + Docker Desktop | Linux + Docker Engine |
|---|---|---|
| Arranque sin intervención | Docker Desktop necesita una **sesión de usuario iniciada**; tras un reinicio de Windows Update el sitio queda caído hasta que alguien inicie sesión | Servicio `systemd`: arranca solo con el equipo |
| Licencia | Términos de Docker Desktop (gratis para uso personal y empresas de menos de 250 empleados y menos de 10 M USD) | Docker Engine es libre |
| Rendimiento | Capa extra (VM de WSL2) | Nativo |
| Uso recomendado | Demos y pruebas en la oficina | **Producción** |

## E. Operación del servidor Linux (runbook, T-017)

Para el equipo de producción con Docker Engine (§D). Lo marcado 🧭 sale de los archivos del repositorio, pero aún no se ha ejecutado en un Linux real. Los comandos se lanzan desde la raíz del repo desplegado (aquí `/opt/valmont`) y con el usuario `valmont`, salvo los que llevan `sudo`.

### E.1 Preparación, una vez

| # | Paso | Comando / acción | Estado |
|---|---|---|---|
| 1 | Docker Engine y Compose | Repositorio oficial de Docker (§B-1), con el paquete `docker-compose-plugin` instalado **a nivel de sistema**: los temporizadores no encuentran un plugin instalado solo en `~/.docker`. `sudo systemctl enable --now docker`. | 🧭 |
| 2 | Usuario de servicio | `sudo useradd --system --create-home --shell /usr/sbin/nologin valmont` → `sudo usermod -aG docker valmont`. Pertenecer a `docker` equivale a ser root en el host: nadie más entra en ese grupo. | 🧭 |
| 3 | Código | `sudo git clone <repo> /opt/valmont` → `sudo chown -R valmont:valmont /opt/valmont` → `git checkout v1.0.0`, o la etiqueta que se vaya a lanzar. | 🧭 |
| 4 | Secretos | `sudo -u valmont sh deploy/scripts/generate-env.sh` (§C-4). Así `deploy/.env` queda con permisos 0600 y es del usuario que lo necesita para `docker compose`. En producción: `SITE_ADDRESS` = el dominio, `BIND_ADDRESS=0.0.0.0`, `HTTP_PORT=80`, `HTTPS_PORT=443`, `PUBLIC_URL=https://<dominio>`, `HSTS_MAX_AGE=31536000` y el SMTP real. Opcionales:<br>- `PICKUP_STORE_*`, los tres o ninguno, activan el recojo en la boutique.<br>- `ASSISTANT_PROVIDER=openrouter` con `OPENROUTER_API_KEY` activa la IA del asistente: por defecto queda `off`, en modo degradado.<br>Tras cambiarlos: `docker compose -f deploy/compose.yml up -d --wait backend`. Guarda una copia cifrada de `deploy/.env` **fuera del servidor**: la copia de seguridad no la incluye. | 🧭 |
| 5 | Cortafuegos | Solo 80 y 443 abiertos, más SSH. Con `ufw`: `sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable`. El 80 hace falta para el certificado de Let's Encrypt, que Caddy pide y renueva solo; el DNS del dominio debe apuntar ya al servidor. Docker publica sus puertos por delante de `ufw`, pero en este stack solo Caddy publica puertos. | 🧭 |
| 6 | Registros de Docker acotados | El controlador `json-file` no rota los registros por defecto. En `/etc/docker/daemon.json`: `{"log-driver": "json-file", "log-opts": {"max-size": "20m", "max-file": "5"}}` → `sudo systemctl restart docker`. Solo afecta a los contenedores que se creen después: tras el cambio, `up -d --force-recreate`. | 🧭 |
| 7 | Arrancar y migrar | `docker compose -f deploy/compose.yml up -d --build --wait` (sin `--profile local`, porque en producción no hay Mailpit) → `sh deploy/scripts/migrate.sh` → primer administrador (§C-8) → comprobaciones (§C-9). | ✅ en Windows (T-104) · 🧭 Linux |
| 8 | Temporizadores | Limpieza de Storage y purga del asistente: instálalos con `docs/setup.md` («Limpieza automática de Storage» y «Purga del asistente»). Los dos se instalan con `sudo cp deploy/systemd/valmont-* /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now valmont-storage-cleanup.timer valmont-assistant-purge.timer`. **La purga es obligatoria**: borra los chats con más de 24 h (RF08.11) y los gustos inferidos con más de 180 días. | 🧭 |
| 9 | Copias | Copia diaria con `cron` y copia semanal fuera del equipo, como en «Copias de seguridad y restauración» (§C). Prueba una restauración en un stack aparte **antes** de abrir al público. | ✅ en Windows (T-103, T-018g) · 🧭 Linux |

**Arranque tras un reinicio:** el servicio `docker` arranca con el equipo, y todos los servicios del stack tienen `restart: unless-stopped`, así que vuelven solos. La excepción es un stack parado a mano con `docker compose stop` o `down`: ese no vuelve hasta un nuevo `up -d`. Los temporizadores usan `Persistent=true`, así que una ejecución que cayó con el equipo apagado se lanza al arrancar.

### E.2 Operación diaria

| Tarea | Comando | Qué esperar |
|---|---|---|
| Estado | `docker compose -f deploy/compose.yml ps` | Todos en `healthy`, salvo Caddy (`running`, sin healthcheck); en producción no hay Mailpit |
| Registros | `docker compose -f deploy/compose.yml logs --since 1h backend` (o `caddy`, `auth`, `db`…) | Errores con su traza; nunca los pegues en tickets si llevan datos de clientes |
| Temporizadores | `systemctl list-timers 'valmont-*'` · `journalctl -u valmont-assistant-purge -n 5` · `journalctl -u valmont-storage-cleanup -n 5` | La última línea de cada ejecución es un JSON con los conteos |
| Alertas | `journalctl -t valmont-alert -p err --since today` | Vacío. Una línea indica qué unidad falló. Para recibir un aviso de verdad, sustituye `ExecStart` de `valmont-alert@.service` por el correo o el chat del servidor |
| Disco | `df -h /var/lib/docker <carpeta de copias>` · `docker system df` | Copias y volúmenes con margen. `docker image prune` borra las imágenes sin usar tras una actualización. **Nunca** `docker volume prune` ni `down -v`: borran la BD y las imágenes de productos (puerta D-011) |
| Certificado | `curl -sI https://<dominio>/` → 200 y `strict-transport-security` | Caddy renueva el certificado solo; si falla, `logs caddy` (el puerto 80 cerrado o el DNS cambiado son las causas habituales) |

### E.3 Actualizar a una versión nueva

1. Haz una copia en ese momento con `backup.sh` y comprueba su `.sha256`.
2. `git fetch --tags && git checkout <nueva etiqueta>`.
3. `docker compose -f deploy/compose.yml up -d --build --wait` → `sh deploy/scripts/migrate.sh`. Las migraciones se aplican en orden y no se repiten.
4. Comprueba §C-9. Si un servicio de systemd cambió (`deploy/systemd/`), vuelve a copiarlo y lanza `sudo systemctl daemon-reload`.
5. **Volver atrás:** `git checkout <etiqueta anterior>` y `up -d --build --wait` solo sirve si la versión nueva no aplicó migraciones. Si las aplicó, restaura la copia del paso 1 en un stack nuevo («Restaurar», §C).

Estado: 🧭. El paso 3 se verificó en Windows (§C-11).

### E.4 Rotar claves y contraseñas

| Secreto | Cómo se rota | Estado |
|---|---|---|
| `SMTP_PASS` (u otro `SMTP_*`) | Cambia el valor en `deploy/.env` → `docker compose -f deploy/compose.yml up -d --wait auth`. Compose recrea el servicio cuando cambia su configuración. | 🧭 |
| `VALMONT_APP_DB_PASSWORD` | Genera un valor nuevo con `openssl rand -hex 32`, cámbialo en `deploy/.env` → `sh deploy/scripts/migrate.sh` (sin migraciones nuevas, solo vuelve a fijar la contraseña con `ALTER ROLE valmont_app`) → `docker compose -f deploy/compose.yml up -d --wait backend`. Entre los dos comandos el backend no conecta: hazlo en un momento tranquilo. | 🧭 |
| Clave GPG de las copias | Importa la clave pública nueva y cambia `BACKUP_GPG_RECIPIENT` en `cron`. **Conserva la clave privada antigua** mientras sigan guardadas copias cifradas con ella. | 🧭 |
| `OPENROUTER_API_KEY` | Crea la nueva en OpenRouter, con tope de gasto, y cámbiala en `deploy/.env` → `docker compose -f deploy/compose.yml up -d --wait backend` → revoca la antigua en OpenRouter. | 🧭 |
| `POSTGRES_PASSWORD`, `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY`, `JWT_KEYS` / `JWT_JWKS` | **No se cambian en el sitio**: los roles internos de Supabase y las sesiones dependen de ellos (§C-4). Si se filtran: (1) haz una copia; (2) genera un `deploy/.env` **nuevo** en otra carpeta; (3) levanta un stack nuevo y restaura en él; (4) cambia el tráfico a ese stack. Los access tokens firmados con la clave antigua dejan de valer, pero los refresh tokens restaurados siguen sirviendo (advertencias de §C). Para cerrar todas las sesiones, en el stack nuevo: `delete from auth.sessions;`, con lo que todos vuelven a ingresar. Las contraseñas de los clientes siguen valiendo. Tras revocar una clave de firma, reinicia el backend (§C-13). | 🧭 sin probar con secretos distintos |
| Acceso de un administrador | En `v1.0.0` no hay recuperación de contraseña (RF01.04, POSTERIOR): guarda las contraseñas de los administradores en un gestor. Para quitarle el rol: `update app.profiles set role = 'customer' where user_id = '<uuid>';` (§C-8). Se aplica en la siguiente solicitud. | ✅ (T-016) |

### E.5 Incidencias frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| El sitio no responde | Docker parado o el equipo reiniciado con el stack detenido a mano | `systemctl status docker` → `docker compose -f deploy/compose.yml up -d --wait` |
| `/api/*` devuelve 502 con `bad_gateway` | El backend caído o reiniciándose | `logs backend`. Un error de validación de configuración nombra la variable que falla |
| Todo POST da 403 (carrito, ingreso, `/salir`) | `PUBLIC_URL` no coincide con el dominio y el puerto reales, o se cambió sin recompilar | Corrige `PUBLIC_URL` → `build frontend` → `up -d --wait` (§C-4) |
| No llegan los correos de registro | SMTP mal configurado | `logs auth`. Revisa `SMTP_*` y rota como en E.4 |
| Productos sin imagen | Storage caído, o `PUBLIC_URL` distinto del dominio real | `ps` → `logs storage`. Las URL de las imágenes salen de `PUBLIC_URL` (Compose lo pasa como `STORAGE_PUBLIC_URL`) |
| Una alerta de `valmont-alert` | Falló la purga o la limpieza | `journalctl -u <unidad> -n 50`. La limpieza sale con 2 cuando supera su tope de borrados y **no borra nada**: revisa antes de forzar |
| Disco lleno | Registros o copias | E.1-6 (rotación de registros), `BACKUP_KEEP_DAYS`, `docker image prune` |
| Hay que volver a un estado anterior | Datos dañados o una actualización fallida | «Restaurar» (§C), en un stack nuevo. Nunca sobre el que está en uso sin `--sobrescribir` consciente |

### E.6 Límites conocidos de `v1.0.0`

- **Asistente apagado por defecto:** sin `ASSISTANT_PROVIDER=openrouter` y la clave, responde en modo degradado (E.1-4). Sus demás opciones (modelo, presupuesto diario, límites) quedan con los valores por defecto del backend (`docs/setup.md`); para cambiarlas, añade la variable al servicio `backend` de `deploy/compose.yml` (T-220).
- **Los límites del asistente viven en la memoria del proceso** (H-A2): sirven para una sola réplica del backend.
- **Sin aviso externo de fallos:** `valmont-alert@` solo escribe en journald (E.2).

## F. Estado actual

- **Funciona hoy:** sección A completa y sección C verificada de punta a punta en Windows 11 (T-104, 2026-10-27): stack con Caddy, frontend, backend con `valmont_app` y Supabase autohospedado; tokens ES256; subida de imágenes; disponibilidad y búsqueda.
- **Pendiente:**
  - sección B y la operación en Linux (§E) siguen 🧭 hasta probarlas en un servidor Linux real;
  - los límites de §E.6.
- **Endurecimiento (T-018) cerrado el 2026-11-29:** cabeceras y HSTS de Caddy, 502 con el formato común, dominio por variable (T-018h) y copias corregidas (T-018g).
- **Puertos de Supabase en desarrollo:** Docker los publica en todas las interfaces (`0.0.0.0`). En Windows 11 se bloquean desde la red con `New-NetFirewallRule -DisplayName 'Valmont Supabase dev' -Direction Inbound -Protocol TCP -LocalPort 54321-54324 -Action Block` (como administrador; aplicada en el equipo de desarrollo el 2026-10-27). En Linux, el equivalente con `ufw` o `nftables`.
