#!/usr/bin/env bash
# Nightly (stuby-backup.timer): uploaded files + (when configured) a pg_dump of the Supabase database.
# Config in ~/stuby/backup.env (mode 600), all optional:
#   BACKUP_DATABASE_URL=postgresql://postgres.<ref>:<admin password>@<pooler host>:5432/postgres
#   PG_IMAGE=postgres:17-alpine        # must be the same major version as the Supabase server
#   OFFSITE_CMD='rclone copy "$FILE" remote:stuby-backups/'   # runs per file; this is the off-site copy
# The free Supabase plan has no point-in-time recovery, so these dumps are the only restore path.
set -euo pipefail
DEST="${BACKUP_DIR:-$HOME/backups}"; KEEP_DAYS=14
[ -f "$HOME/stuby/backup.env" ] && . "$HOME/stuby/backup.env"
mkdir -p "$DEST"; chmod 700 "$DEST"
stamp=$(date +%Y%m%d-%H%M%S)
log() { echo "$*" | systemd-cat -t stuby-backup -p "${2:-info}"; echo "$*"; }

files="$DEST/files-$stamp.tar.gz"
if docker volume inspect stuby_stuby-files >/dev/null 2>&1; then
  docker run --rm -v stuby_stuby-files:/data:ro -v "$DEST":/out alpine \
    tar czf "/out/files-$stamp.tar.gz" -C /data . && log "files backup ok: $files"
else
  log "no stuby_stuby-files volume yet; skipping files" warning; files=""
fi

dump=""
if [ -n "${BACKUP_DATABASE_URL:-}" ]; then
  dump="$DEST/db-$stamp.dump"
  docker run --rm -e PGCONNECT_TIMEOUT=30 "${PG_IMAGE:-postgres:17-alpine}" \
    pg_dump --format=custom --no-owner --dbname "$BACKUP_DATABASE_URL" > "$dump"
  [ -s "$dump" ] && log "database dump ok: $dump ($(du -h "$dump" | cut -f1))" || { log "database dump is empty" err; rm -f "$dump"; exit 1; }
else
  log "BACKUP_DATABASE_URL not set; skipping database dump" warning
fi

if [ -n "${OFFSITE_CMD:-}" ]; then
  for FILE in $files $dump; do [ -f "$FILE" ] && export FILE && bash -c "$OFFSITE_CMD" && log "off-site copy ok: $FILE"; done
else
  log "OFFSITE_CMD not set: backups exist only on this PS4" warning
fi
find "$DEST" -maxdepth 1 -type f \( -name 'files-*' -o -name 'db-*' \) -mtime +"$KEEP_DAYS" -delete
