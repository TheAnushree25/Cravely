#!/usr/bin/env bash
#
# One-shot deploy for Pista on an Ubuntu VPS (Nginx + PM2 + Let's Encrypt).
# Safe to re-run: clones or updates, preserves the database, and only creates
# the Nginx site / SSL cert if they don't exist yet.
#
# Usage:
#   chmod +x scripts/deploy.sh
#   DOMAIN=pista.maplestudios.co.in ./scripts/deploy.sh
#
set -euo pipefail

# ---------- config (override via env) ----------
REPO="${REPO:-https://github.com/maple-studios-co-in/pista.git}"   # GitHub repo (internal name)
APP_DIR="${APP_DIR:-/var/www/pista}"                              # server path (internal; keep to match the live box)
DOMAIN="${DOMAIN:-getshoku.com}"
PORT="${PORT:-3000}"
APP_NAME="${APP_NAME:-pista}"                                     # pm2 process name (internal)
LE_EMAIL="${LE_EMAIL:-admin@getshoku.com}"
# Behind Cloudflare? Use a Cloudflare Origin Cert + scripts/nginx-shoku.conf and run
# with MANAGE_NGINX=0 to skip the Let's Encrypt/Nginx steps below.
MANAGE_NGINX="${MANAGE_NGINX:-1}"
RUN_USER="$(whoami)"

echo "▶ Deploying '$APP_NAME' → $APP_DIR  (https://$DOMAIN, port $PORT)"

# ---------- 1. code ----------
if [ -d "$APP_DIR/.git" ]; then
  echo "↻ Updating existing checkout"
  git -C "$APP_DIR" pull --ff-only
else
  echo "⤓ Cloning repo"
  sudo mkdir -p "$APP_DIR"
  sudo chown -R "$RUN_USER:$RUN_USER" "$APP_DIR"
  git clone "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"

# ---------- 2. env ----------
if [ ! -f .env ]; then
  : "${DATABASE_URL:?Set DATABASE_URL to a PostgreSQL address for the first deploy}"
  echo "✎ Creating .env (generating secrets)"
  cat > .env <<EOF
DATABASE_URL="$DATABASE_URL"
NEXTAUTH_URL="https://$DOMAIN"
NEXTAUTH_SECRET="$(openssl rand -base64 32)"
# Multi-tenant: subdomain → tenant. COOKIE_DOMAIN shares login across *.$DOMAIN (needs HTTPS).
BASE_DOMAIN="$DOMAIN"
NEXT_PUBLIC_BASE_DOMAIN="$DOMAIN"
DEFAULT_TENANT_SLUG="${DEFAULT_TENANT_SLUG:-cbtl}"
COOKIE_DOMAIN=".$DOMAIN"
EOF
fi

grep -q '^CRON_SECRET=' .env || echo "CRON_SECRET=\"$(openssl rand -hex 32)\"" >> .env
grep -q '^KEY_ENCRYPTION_KEY=' .env || echo "KEY_ENCRYPTION_KEY=\"$(openssl rand -hex 32)\"" >> .env

# ---------- 3. deps + db + build ----------
npm ci
npx prisma migrate deploy
if [ "$(node --env-file=.env -e 'const{PrismaClient}=require("@prisma/client");const p=new PrismaClient();p.user.count().then(n=>{console.log(n);process.exit(0)})')" = "0" ]; then
  echo "⛁ Initialising + seeding database"
  SEED_PW="${SEED_ADMIN_PASSWORD:-$(openssl rand -base64 18)}"
  SEED_ADMIN_PASSWORD="$SEED_PW" SEED_PASSWORD="$SEED_PW" NODE_ENV=production npm run setup
  echo "🔑 Superadmin: super@shoku.app  ·  password: $SEED_PW"
  echo "   ⚠ Save this now — change it after first login."
fi
npm run build

# ---------- 4. process manager ----------
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  echo "↻ Restarting PM2 process"
  PORT="$PORT" pm2 restart "$APP_NAME" --update-env
else
  echo "▶ Starting PM2 process"
  PORT="$PORT" pm2 start npm --name "$APP_NAME" -- start
fi
sudo env PATH="$PATH" pm2 startup systemd -u "$RUN_USER" --hp "$HOME" >/dev/null 2>&1 || true

# The clock of the app: messages, unpaid orders, announcements, health checks.
if pm2 describe "$APP_NAME-jobs" >/dev/null 2>&1; then pm2 restart "$APP_NAME-jobs" --update-env; else pm2 start node --name "$APP_NAME-jobs" -- --env-file=.env scripts/run-jobs.mjs; fi
pm2 save

if [ "$MANAGE_NGINX" = "1" ]; then
# ---------- 5. nginx site ----------
NGINX_AVAIL="/etc/nginx/sites-available/$DOMAIN"
if [ ! -f "$NGINX_AVAIL" ]; then
  echo "✎ Creating Nginx site"
  sudo tee "$NGINX_AVAIL" >/dev/null <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN *.$DOMAIN;
    client_max_body_size 30m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_read_timeout 1h;      # order pages stay connected
        proxy_buffering off;        # and hear news at once
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  sudo ln -sf "$NGINX_AVAIL" "/etc/nginx/sites-enabled/$DOMAIN"
fi
sudo nginx -t && sudo systemctl reload nginx

# ---------- 6. SSL ----------
if [ ! -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  echo "🔒 Issuing Let's Encrypt certificate"
  sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$LE_EMAIL" --redirect \
    || echo "⚠ certbot failed — run manually:  sudo certbot --nginx -d $DOMAIN"
fi
else
  echo "↷ MANAGE_NGINX=0 — skipping Nginx/SSL (manage manually, e.g. Cloudflare Origin Cert + scripts/nginx-shoku.conf)"
fi

echo "✓ Done → https://$DOMAIN"
