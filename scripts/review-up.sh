#!/usr/bin/env bash
# Revisión manual (D-034): levanta el stack de desarrollo desde la copia de `main` e imprime las URLs.
# Idempotente: Supabase y el frontend no se reinician si ya están en marcha; el backend sí (ver abajo).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

[ "$(git branch --show-current)" = main ] || { echo "Ejecútalo en la copia de main (D-034)." >&2; exit 1; }
[ -f backend/.env ] || { echo "Falta backend/.env (se crea desde backend/.env.example; setup.md §3)." >&2; exit 1; }

up() { curl -s -o /dev/null --max-time 2 "$1"; }
logs="${TMPDIR:-/tmp}"

npm install --no-audit --no-fund --silent   # CLI de Supabase fijada en el package.json raíz (D-011)
npx --no-install supabase status >/dev/null 2>&1 || npm run db:start

(cd backend && uv sync --quiet && uv run alembic upgrade head)
# El backend se reinicia siempre: tras un fast-forward, el reloader de `fastapi dev` puede seguir con el código anterior.
case "$(uname -s)" in
  # Sin redirigir, PowerShell recibe la tubería de quien llama y el backend la hereda: el script no terminaría.
  MINGW* | MSYS* | CYGWIN*) powershell -NoProfile -ExecutionPolicy Bypass -File scripts/restart-backend.ps1 >/dev/null 2>&1 </dev/null ;;
  *)
    pkill -f "$PWD/backend/.venv/bin/fastapi" || true
    (cd backend && nohup uv run fastapi dev src/valmont/main.py >"$logs/valmont-backend.log" 2>&1 </dev/null &)
    ;;
esac
sleep 2

# T-150 (D-050 D-AB3): administrador de revisión, solo local e idempotente. La service_role se lee en memoria,
# se pasa solo al proceso hijo y no se imprime ni se escribe en ningún archivo.
sr="$(npx --no-install supabase status -o env 2>/dev/null | tr -d '\r' | sed -n 's/^SERVICE_ROLE_KEY="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' | head -n1 || true)"
if [ -n "$sr" ]; then
  (cd backend && SUPABASE_SERVICE_ROLE_KEY="$sr" uv run python -m valmont.scripts.review_admin) || echo "Admin de revisión: no se pudo crear." >&2
else
  echo "Admin de revisión: supabase status sin SERVICE_ROLE_KEY." >&2
fi
unset sr

(cd frontend && npm install --no-audit --no-fund --silent)
# T-126: la sesión SSR exige SUPABASE_ANON_KEY. Se genera frontend/.env una sola vez (nunca se sobrescribe)
# y solo con la clave anónima: jamás la service_role. La salida de `supabase status` no se imprime.
env_created=0
if [ ! -f frontend/.env ]; then
  st="$(npx --no-install supabase status -o env 2>/dev/null | tr -d '\r' || true)"
  val() { printf '%s\n' "$st" | sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}\$/\1/p" | head -n1; }
  anon="$(val ANON_KEY)"; [ -n "$anon" ] || anon="$(val PUBLISHABLE_KEY)"
  url="$(val API_URL)"; [ -n "$url" ] || url="http://127.0.0.1:54321"
  if [ -n "$anon" ]; then
    printf 'SUPABASE_URL=%s\nSUPABASE_ANON_KEY=%s\nAPI_BASE_URL=http://127.0.0.1:8000\n' "$url" "$anon" >frontend/.env
    env_created=1
  else
    echo "No se pudo generar frontend/.env (supabase status sin ANON_KEY); créalo desde frontend/.env.example." >&2
  fi
  unset st anon
fi
# Astro lee .env al arrancar: si acabamos de crearlo, el servidor en marcha debe reiniciarse.
if [ "$env_created" = 1 ]; then (cd frontend && npx astro dev stop >/dev/null 2>&1 </dev/null || true); fi
# Sin stderr redirigido, el proceso de astro hereda la tubería y quien llama nunca ve el EOF.
up http://localhost:4321 || (cd frontend && npx astro dev --background >/dev/null 2>&1)

for i in $(seq 1 30); do up http://127.0.0.1:8000/health && up http://localhost:4321 && break; sleep 2; done

echo "main @ $(git log -1 --format='%h %s')"
up http://127.0.0.1:8000/health && echo "API      http://127.0.0.1:8000/docs" || echo "API      NO RESPONDE (log: valmont-backend.log en %TEMP% o $logs)"
up http://localhost:4321 && echo "Tienda   http://localhost:4321" || echo "Tienda   NO RESPONDE (cd frontend && npx astro dev logs)"
echo "Studio   http://127.0.0.1:54323 (Table Editor → esquema app) · Mailpit http://127.0.0.1:54324"
# T-159: credenciales locales para pruebas manuales. Solo estas dos claves de backend/.env, leídas con sed (sin `source`).
envval() { sed -n "s/^$1=\(.*\)$/\1/p" backend/.env | tr -d '\r' | head -n1; }
echo "Credenciales locales (backend/.env, no versionado) · http://localhost:4321/ingresar"
printf '  %-15s%-30s%s\n' Rol Correo Contraseña
for row in "Administrador|admin.demo@example.com|REVIEW_ADMIN_PASSWORD" "Comprador|comprador.demo@example.com|REVIEW_CUSTOMER_PASSWORD"; do
  IFS='|' read -r rol correo clave <<<"$row"
  pw="$(envval "$clave")"
  printf '  %-15s%-30s%s\n' "$rol" "$correo" "${pw:-(no generada: ver aviso de review_admin)}"
done
