#!/usr/bin/env bash
# Runner untuk skrip QA di folder ini.
#
# Kenapa ada file ini: dua jebakan environment proyek ini —
#   1. shell induk mengekspor DATABASE_URL milik LiveChat (sqlite) yang
#      MENIMPA .env Next/Prisma,
#   2. `node`/`npx` hanya ada di prefix nvm, tidak di PATH default.
# Keduanya diterapkan di sini supaya pemanggil tidak perlu mengingatnya.
#
# Pemakaian: scripts/qa/run.sh <nama-skrip> [argumen...]

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"

unset DATABASE_URL || true
export PATH="$HOME/.nvm/versions/node/v22.22.3/bin:/usr/local/bin:/usr/bin:/bin"
export SMARTSPEC_BASE="${SMARTSPEC_BASE:-http://localhost:3100}"

if [ "$#" -eq 0 ]; then
  echo "pemakaian: $0 <nama-skrip.py|ts|sh> [argumen...]" >&2
  exit 2
fi

SCRIPT="$HERE/$1"
shift

if [ ! -f "$SCRIPT" ]; then
  echo "skrip tidak ditemukan: $SCRIPT" >&2
  exit 2
fi

cd "$ROOT"

case "$SCRIPT" in
  *.py) exec python3 "$SCRIPT" "$@" ;;
  *.ts) exec node "$SCRIPT" "$@" ;;
  *.sh) exec bash "$SCRIPT" "$@" ;;
  *)    exec "$SCRIPT" "$@" ;;
esac
