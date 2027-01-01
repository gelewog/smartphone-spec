#!/usr/bin/env bash
# Start server produksi di port 3100 dengan environment yang benar.
#
# Kenapa ada: `DATABASE_URL` sqlite milik LiveChat diwarisi shell induk dan
# menimpa .env proyek ini (Prisma lalu menolak "URL must start with
# postgresql://"), dan `node` hanya ada di prefix nvm.
#
# Pemakaian: scripts/qa/serve.sh [stop]

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LOG="$ROOT/artifacts/qa/server.log"
PIDFILE="$ROOT/artifacts/qa/server.pid"

unset DATABASE_URL || true
export PATH="$HOME/.nvm/versions/node/v22.22.3/bin:/usr/local/bin:/usr/bin:/bin"
export PORT="${PORT:-3100}"

cd "$ROOT"
mkdir -p "$ROOT/artifacts/qa"

if [ "${1:-start}" = "stop" ]; then
  if [ -f "$PIDFILE" ]; then
    kill "$(cat "$PIDFILE")" 2>/dev/null || true
    rm -f "$PIDFILE"
    echo "server dihentikan"
  else
    echo "tidak ada pidfile"
  fi
  exit 0
fi

if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  echo "server sudah jalan (pid $(cat "$PIDFILE"))"
  exit 0
fi

nohup npx next start -p "$PORT" > "$LOG" 2>&1 &
echo $! > "$PIDFILE"

for _ in $(seq 1 40); do
  if curl -sf -o /dev/null "http://localhost:$PORT/"; then
    echo "server siap di http://localhost:$PORT (pid $(cat "$PIDFILE"))"
    exit 0
  fi
  sleep 0.5
done

echo "server gagal siap; 20 baris terakhir log:" >&2
tail -20 "$LOG" >&2
exit 1
