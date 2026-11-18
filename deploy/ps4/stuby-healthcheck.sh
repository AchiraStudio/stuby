#!/usr/bin/env bash
# Every 5 minutes (stuby-healthcheck.timer). Logs to the journal: `journalctl -t stuby-health`.
# - Stuby /api/v1/health must answer; two failures in a row restart the container.
# - Warns when the root filesystem (a 30 GB loop image) or free memory runs low.
set -u
URL="${STUBY_HEALTH_URL:-http://127.0.0.1:8088/api/v1/health}"
CONTAINER="${STUBY_CONTAINER:-stuby-stuby-1}"
STATE=/run/stuby-health.fails
log() { echo "$*" | systemd-cat -t stuby-health -p "${2:-info}"; }

if docker ps -a --format '{{.Names}}' | grep -qx "$CONTAINER"; then
  if curl -fsS -m 10 -o /dev/null "$URL"; then
    rm -f "$STATE"
  else
    fails=$(( $(cat "$STATE" 2>/dev/null || echo 0) + 1 )); echo "$fails" > "$STATE"
    log "health check failed ($fails in a row)" warning
    if [ "$fails" -ge 2 ]; then log "restarting $CONTAINER" err; docker restart "$CONTAINER" >/dev/null; rm -f "$STATE"; fi
  fi
else
  log "container $CONTAINER does not exist; skipping health check"
fi

used=$(df --output=pcent / | tail -1 | tr -dc 0-9)
[ "$used" -ge 85 ] && log "root filesystem ${used}% full" warning
avail_mb=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
[ "$avail_mb" -lt 400 ] && log "only ${avail_mb} MB memory available" warning
exit 0
