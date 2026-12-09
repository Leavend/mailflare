#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
NGINX_SITE_NAME="${NGINX_SITE_NAME:-bth-mail-subdomains.conf}"
NGINX_AVAILABLE="/etc/nginx/sites-available/${NGINX_SITE_NAME}"
NGINX_ENABLED="/etc/nginx/sites-enabled/${NGINX_SITE_NAME}"
WEBROOT="/var/www/certbot"
CERT_NAME="bth-mail-subdomains"
CERT_LIVE_DIR="/etc/letsencrypt/live/${CERT_NAME}"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-admin@bontangtechnohub.com}"
UPSTREAM_PORT="${PORT:-3000}"

SUBDOMAINS=(
  "drive.bontangtechnohub.com"
  "calendar.bontangtechnohub.com"
  "contact.bontangtechnohub.com"
)

echo "==> Working in ${APP_DIR}"
cd "${APP_DIR}"

if [[ -d .git ]]; then
  echo "==> Pulling latest commits from origin bth-whitelabel"
  git pull --ff-only origin bth-whitelabel
fi

echo "==> Updating .env.docker for multi-subdomain SSO"
python3 - <<'PY'
import pathlib

env_path = pathlib.Path(".env.docker")
if not env_path.exists():
    raise SystemExit(".env.docker not found in " + str(pathlib.Path.cwd()))

updates = {
    "APP_URL": "https://mail.bontangtechnohub.com",
    "DRIVE_URL": "https://drive.bontangtechnohub.com",
    "CALENDAR_URL": "https://calendar.bontangtechnohub.com",
    "CONTACTS_URL": "https://contact.bontangtechnohub.com",
    "COOKIE_DOMAIN": ".bontangtechnohub.com",
    "TRUST_PROXY": "1",
}

lines = env_path.read_text(encoding="utf-8").splitlines()
seen = set()
out = []
for line in lines:
    stripped = line.strip()
    if stripped and not stripped.startswith("#") and "=" in line:
        key = line.split("=", 1)[0].strip()
        if key in updates:
            if key not in seen:
                out.append(f"{key}={updates[key]}")
                seen.add(key)
            continue
    out.append(line)

for key, value in updates.items():
    if key not in seen:
        out.append(f"{key}={value}")
        seen.add(key)

env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
PY

echo "==> Rebuilding and starting Mailflare container"
docker compose up -d --build

echo "==> Waiting for Mailflare healthcheck on 127.0.0.1:${UPSTREAM_PORT}"
for i in $(seq 1 40); do
  if curl -fsS "http://127.0.0.1:${UPSTREAM_PORT}/api/setup/status" >/dev/null 2>&1; then
    echo "    Mailflare upstream ready!"
    break
  fi
  if [[ "$i" -eq 40 ]]; then
    echo "ERROR: Mailflare did not respond on 127.0.0.1:${UPSTREAM_PORT}" >&2
    exit 1
  fi
  sleep 2
done

echo "==> Preparing Certbot webroot and Nginx ACME bootstrap"
sudo mkdir -p "${WEBROOT}"

if [[ ! -f "${CERT_LIVE_DIR}/fullchain.pem" ]]; then
  sudo tee "${NGINX_AVAILABLE}" >/dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name drive.bontangtechnohub.com calendar.bontangtechnohub.com contact.bontangtechnohub.com;

    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
        default_type "text/plain";
        try_files $uri =404;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
    }
}
EOF
  sudo ln -sfn "${NGINX_AVAILABLE}" "${NGINX_ENABLED}"
  sudo nginx -t
  sudo systemctl reload nginx

  echo "==> Requesting Let's Encrypt SAN certificate (${CERT_NAME})"
  sudo certbot certonly --webroot \
    -w "${WEBROOT}" \
    --cert-name "${CERT_NAME}" \
    --email "${CERTBOT_EMAIL}" \
    --agree-tos \
    --no-eff-email \
    --expand \
    -d drive.bontangtechnohub.com \
    -d calendar.bontangtechnohub.com \
    -d contact.bontangtechnohub.com
fi

echo "==> Installing HTTPS Nginx config (${NGINX_SITE_NAME})"
sudo cp "${APP_DIR}/deploy/nginx-subdomains/bth-mail-subdomains.conf" "${NGINX_AVAILABLE}"
sudo ln -sfn "${NGINX_AVAILABLE}" "${NGINX_ENABLED}"
sudo nginx -t
sudo systemctl reload nginx

echo "==> Verifying live subdomain reroutes & TLS"
for path in drive calendar contacts; do
  echo "--- https://mail.bontangtechnohub.com/${path} ---"
  curl -sSI --max-time 10 "https://mail.bontangtechnohub.com/${path}" | grep -iE '^(HTTP/|location:)' || true
done

for host in "${SUBDOMAINS[@]}"; do
  echo "--- https://${host}/ ---"
  curl -sSI --max-time 10 "https://${host}/" | grep -iE '^(HTTP/|location:)' || true
done

echo "==> Multi-subdomain reroute deployment complete!"
