#!/usr/bin/env bash
# Despliega una versión de isamisa_fe, publica su sitio en el Caddy compartido del servidor
# y vuelve a la versión anterior si la web no arranca sana.
#   scripts/deploy.sh <sha>
set -euo pipefail
cd "$(dirname "$0")/.."

tag=${1:?Uso: deploy.sh <etiqueta>}
[ -f .env ] || { echo "Falta $(pwd)/.env (copia .env.example)" >&2; exit 1; }

env_get() { grep -E "^$1=" .env | cut -d= -f2- || true; }
site_address=$(env_get SITE_ADDRESS)
api_upstream=$(env_get API_UPSTREAM)
api_upstream=${api_upstream:-isamisa-api:8000}
caddy_container=$(env_get CADDY_CONTAINER)
sites_dir=$(env_get CADDY_SITES_DIR)
sites_dir=${sites_dir:-/opt/caddy/sites}
[ -n "$site_address" ] || { echo "Define SITE_ADDRESS en .env" >&2; exit 1; }
[ -n "$caddy_container" ] || { echo "Define CADDY_CONTAINER en .env" >&2; exit 1; }

set_tag() {
  if grep -qE '^WEB_TAG=' .env; then
    sed -i "s|^WEB_TAG=.*|WEB_TAG=$1|" .env
  else
    echo "WEB_TAG=$1" >> .env
  fi
}

reload_caddy() {
  docker exec "$caddy_container" caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
}

publish_site() {
  local target="$sites_dir/isamisa.caddy" rendered backup=""
  rendered=$(mktemp)
  sed \
    -e "s|__SITE_ADDRESS__|$site_address|g" \
    -e "s|__API_UPSTREAM__|$api_upstream|g" \
    caddy/site.caddy > "$rendered"
  if cmp -s "$rendered" "$target"; then
    rm -f "$rendered"
    return 0
  fi
  mkdir -p "$sites_dir"
  if [ -f "$target" ]; then
    backup=$(mktemp)
    cp "$target" "$backup"
  fi
  install -m 644 "$rendered" "$target"
  rm -f "$rendered"
  if reload_caddy; then
    rm -f "$backup"
    echo "→ sitio $site_address publicado en Caddy"
    return 0
  fi
  echo "✗ Caddy rechazó el sitio; restauro el anterior" >&2
  if [ -n "$backup" ]; then mv "$backup" "$target"; else rm -f "$target"; fi
  reload_caddy || true
  return 1
}

previous=$(env_get WEB_TAG)
echo "→ web: ${previous:-ninguna} → $tag"
set_tag "$tag"

rollback() {
  echo "✗ web no quedó sana; vuelvo a ${previous:-la anterior}" >&2
  docker compose logs --tail=80 web >&2 || true
  if [ -n "$previous" ]; then
    set_tag "$previous"
    docker compose up -d --wait --wait-timeout 120 web || true
  fi
  exit 1
}

docker compose pull web || { set_tag "$previous"; exit 1; }
docker compose up -d --wait --wait-timeout 120 web || rollback
publish_site
docker image prune -f >/dev/null

echo "✓ web en $tag"
docker compose ps
