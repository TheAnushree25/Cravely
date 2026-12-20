#!/usr/bin/env bash
# Saves the database to ~/cravely-backups and keeps the last 14. Run from the app folder.
set -euo pipefail
URL="$(node --env-file=.env -p 'process.env.DATABASE_URL.replace(/[?&]schema=[^&]*/, "")')"
DIR="${BACKUP_DIR:-$HOME/cravely-backups}"; mkdir -p "$DIR"; chmod 700 "$DIR"
FILE="$DIR/cravely-$(date +%Y%m%d%H%M%S).dump"
pg_dump --format=custom --no-owner --file="$FILE" "$URL"
echo "saved $FILE   (bring it back with: pg_restore --clean --if-exists --no-owner -d <database> $FILE)"
ls -1t "$DIR"/cravely-*.dump | tail -n +15 | xargs -r rm -f --
