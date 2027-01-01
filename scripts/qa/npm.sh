#!/usr/bin/env bash
# Pembungkus npm untuk lingkungan proyek ini.
#
# Dua jebakan yang ditangani di sini:
#   1. `DATABASE_URL` sqlite milik LiveChat diwarisi shell induk dan MENIMPA
#      .env Next/Prisma -> Prisma gagal "URL must start with postgresql://".
#   2. `node`/`npx` hanya ada di prefix nvm, tidak di PATH default.
#
# Pemakaian: scripts/qa/npm.sh run build
#            scripts/qa/npm.sh test
#            scripts/qa/npm.sh exec tsc -- --noEmit

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

unset DATABASE_URL || true
export PATH="$HOME/.nvm/versions/node/v22.22.3/bin:/usr/local/bin:/usr/bin:/bin"

# Port 3000 dipakai next-server proyek JNET. Default proyek ini 3100 supaya
# `npm start` tidak menabraknya; bisa ditimpa lewat env PORT.
export PORT="${PORT:-3100}"

cd "$ROOT"
exec "$@"
