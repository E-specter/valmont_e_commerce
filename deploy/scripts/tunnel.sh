#!/bin/sh
# Túnel rápido de Cloudflare para una demostración (T-236): publica el stack en una URL
# https://….trycloudflare.com sin cuenta ni dominio. No es para producción (sin SLA; la URL cambia
# en cada arranque). Requiere el stack arrancado.
#   sh deploy/scripts/tunnel.sh up       arranca el túnel, pone su URL en PUBLIC_URL y reconstruye
#   sh deploy/scripts/tunnel.sh down     detiene el túnel y devuelve PUBLIC_URL al valor anterior
#   sh deploy/scripts/tunnel.sh status   URL pública actual y estado del túnel
# PUBLIC_URL se graba en el build del frontend (security.allowedDomains, T-018h) y es el emisor de
# los tokens de Auth: por eso cada cambio reconstruye el frontend y recrea backend, auth y storage.
# Las sesiones abiertas antes del cambio dejan de valer. Respeta COMPOSE_PROJECT_NAME y ENV_FILE
# (otro deploy/.env, p. ej. el del checkout principal al probar desde un worktree).
set -eu
cd "$(dirname "$0")/.."

ENV_FILE=${ENV_FILE:-.env}
[ -f "$ENV_FILE" ] || { echo "Falta $ENV_FILE: genéralo con scripts/generate-env.sh." >&2; exit 1; }
env_get() { grep "^$1=" "$ENV_FILE" | cut -d= -f2- | tr -d '\r'; }
compose() { docker compose -f compose.yml --env-file "$ENV_FILE" "$@"; }
PREVIOUS="$ENV_FILE.tunnel-previous" # junto al .env e ignorado por git (.env.*)

set_public_url() {
  # Solo cambia esa línea; el resto de deploy/.env no se lee ni se imprime.
  sed -i "s|^PUBLIC_URL=.*|PUBLIC_URL=$1|" "$ENV_FILE"
  echo "PUBLIC_URL=$1. Reconstruyendo el frontend y recreando los servicios (unos minutos)…"
  compose up -d --build --wait
}

case "${1:-}" in
up)
  # Recrea Caddy para que cargue el Caddyfile actual (un `up -d` no lo recarga) con el sitio :8081.
  compose up -d --force-recreate --no-deps caddy
  compose --profile tunnel up -d tunnel
  url=""
  for _ in $(seq 1 60); do
    url=$(compose logs tunnel 2>&1 | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -n 1 || true)
    [ -n "$url" ] && break
    sleep 1
  done
  [ -n "$url" ] || { echo "El túnel no dio una URL en 60 s: revisa 'docker compose logs tunnel'." >&2; exit 1; }
  current=$(env_get PUBLIC_URL)
  case "$current" in
    *.trycloudflare.com) ;; # ya había un túnel: se conserva el valor original guardado
    *) printf '%s\n' "$current" >"$PREVIOUS" ;;
  esac
  [ "$current" = "$url" ] || set_public_url "$url"
  printf 'Esperando a que %s responda' "$url"
  for _ in $(seq 1 60); do
    if curl -fsS -o /dev/null "$url/relojes"; then
      printf '\nListo: %s\n' "$url"
      exit 0
    fi
    printf '.'
    sleep 2
  done
  printf '\n%s no respondió en 2 min; el túnel sigue en marcha (revisa los logs).\n' "$url" >&2
  exit 1
  ;;
down)
  compose --profile tunnel rm -sf tunnel
  if [ -f "$PREVIOUS" ]; then
    set_public_url "$(cat "$PREVIOUS")"
    rm -f "$PREVIOUS"
  fi
  echo "Túnel detenido. PUBLIC_URL=$(env_get PUBLIC_URL)"
  ;;
status)
  echo "PUBLIC_URL=$(env_get PUBLIC_URL)"
  compose --profile tunnel ps tunnel
  ;;
*)
  echo "Uso: sh deploy/scripts/tunnel.sh up|down|status" >&2
  exit 2
  ;;
esac
