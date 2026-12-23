#!/usr/bin/env bash
# Scheduled phonedb scrape wrapper.
# Runs scripts/phonedb_scrape.py, keeps a rotating backup of the previous
# output, and writes a machine-readable summary to scripts/qa/scrape_status.json
# so a failure is visible without digging through logs.
#
# Installed via system crontab (see `crontab -l`). Safe to run by hand:
#   ./scripts/run_phonedb_scrape.sh
set -uo pipefail

PROJECT_DIR="${PHONEDB_PROJECT_DIR:-/home/gelewog/workspace/livechat-ai-vanilla/projects/smartphone-spec}"
SCRIPTS="$PROJECT_DIR/scripts"
DATA="$SCRIPTS/phonedb_data.json"
PREV="$SCRIPTS/phonedb_data.prev.json"
LOG_DIR="$SCRIPTS/qa"
LOG="$LOG_DIR/phonedb_scrape.log"
STATUS="$LOG_DIR/scrape_status.json"
PY="${PHONEDB_PYTHON:-/usr/bin/python3}"
SCRAPER="${PHONEDB_SCRAPER:-$SCRIPTS/phonedb_scrape.py}"
IMPORTER="${PHONEDB_IMPORTER:-$SCRIPTS/phonedb_import.ts}"

mkdir -p "$LOG_DIR"

log() { printf '[%s] %s\n' "$(date -Is)" "$*" >>"$LOG"; }

log "=== run start ==="

# Keep the previous output for regression comparison.
if [[ -f "$DATA" ]]; then
  cp -f "$DATA" "$PREV"
  log "backed up previous output -> $(basename "$PREV")"
fi

cd "$PROJECT_DIR" || { log "FATAL: cannot cd to $PROJECT_DIR"; exit 1; }

# Jangan warisi DATABASE_URL/PORT dari proses induk: nilai itu milik aplikasi
# lain dan akan menimpa .env project ini (Prisma lalu gagal validasi URL).
unset DATABASE_URL PORT

# Scrape. stdout/stderr go to the log.
if "$PY" "$SCRAPER" >>"$LOG" 2>&1; then
  rc=0
else
  rc=$?
  log "scraper exited with code $rc"
fi

# Impor hasil scrape ke database. Scraper hanya menulis JSON + gambar ke
# public/uploads; tanpa langkah ini katalog tidak bertambah dan kolom `images`
# tetap kosong. Kegagalan impor tidak menutupi kegagalan scrape.
if [[ -f "$IMPORTER" ]]; then
  NODE_BIN="${PHONEDB_NODE:-}"
  if [[ -z "$NODE_BIN" ]]; then
    # cron tidak mewarisi PATH nvm, jadi cari node secara eksplisit.
    for candidate in "$(command -v node 2>/dev/null)" \
                     "$HOME"/.nvm/versions/node/*/bin/node \
                     /usr/local/bin/node /usr/bin/node; do
      if [[ -n "$candidate" && -x "$candidate" ]]; then
        NODE_BIN="$candidate"
        break
      fi
    done
  fi

  TSX="$PROJECT_DIR/node_modules/tsx/dist/cli.mjs"
  if [[ -z "$NODE_BIN" ]]; then
    log "WARN: node tidak ditemukan; impor ke database DILEWATI"
  elif [[ ! -f "$TSX" ]]; then
    log "WARN: $TSX tidak ada; impor ke database DILEWATI"
  else
    log "import: mulai"
    if "$NODE_BIN" "$TSX" "$IMPORTER" >>"$LOG" 2>&1; then
      log "import: selesai (ok)"
    else
      imp_rc=$?
      log "import: GAGAL (exit=$imp_rc)"
      [[ "$rc" -eq 0 ]] && rc=$imp_rc
    fi
  fi
else
  log "WARN: importer $IMPORTER tidak ada; impor DILEWATI"
fi

# Backfill gambar/gallery: perangkat lama bisa tersimpan dengan imageUrl
# hotlink (https://phonedb.net/...) dan gallery kosong. Langkah ini mengunduh
# ulang gambar ke public/uploads sehingga DB tidak bergantung server eksternal.
# Blok ini mandiri: tidak bergantung variabel dari blok importer di atas.
BACKFILL="$SCRIPTS/phonedb_backfill_images.ts"
if [[ -f "$BACKFILL" ]]; then
  BF_NODE="${PHONEDB_NODE:-}"
  if [[ -z "$BF_NODE" ]]; then
    for candidate in "$(command -v node 2>/dev/null)" \
                     "$HOME"/.nvm/versions/node/*/bin/node \
                     /usr/local/bin/node /usr/bin/node; do
      if [[ -n "$candidate" && -x "$candidate" ]]; then
        BF_NODE="$candidate"
        break
      fi
    done
  fi
  BF_TSX="$PROJECT_DIR/node_modules/tsx/dist/cli.mjs"

  if [[ -z "$BF_NODE" || ! -f "$BF_TSX" ]]; then
    log "WARN: node/tsx tidak ditemukan; backfill gambar DILEWATI"
  else
    log "backfill gambar: mulai"
    if "$BF_NODE" "$BF_TSX" "$BACKFILL" >>"$LOG" 2>&1; then
      log "backfill gambar: selesai (ok)"
    else
      bf_rc=$?
      log "backfill gambar: GAGAL (exit=$bf_rc)"
      # Backfill gagal tidak membatalkan run: spesifikasi sudah masuk.
    fi
  fi
fi

# Normalisasi gambar: hapus latar putih yang baked-in pada JPEG phonedb dan
# hasilkan .webp transparan. Tanpa langkah ini, scrape berikutnya akan
# mengembalikan JPEG berlatar putih dan katalog kembali menampilkan kotak
# putih terang di tema gelap.
# Mandiri seperti blok backfill: kegagalan di sini tidak membatalkan run.
NORMALIZER="$SCRIPTS/normalize_images.py"
APPLIER="$SCRIPTS/phonedb_apply_images.ts"
if [[ -f "$NORMALIZER" ]]; then
  NORM_PY="${PHONEDB_PYTHON:-$(command -v python3 2>/dev/null)}"
  # Node dicari sendiri: blok importer di atas mungkin dilewati, sehingga
  # NODE_BIN belum tentu terisi di titik ini.
  AP_NODE="${PHONEDB_NODE:-}"
  if [[ -z "$AP_NODE" ]]; then
    for candidate in "$(command -v node 2>/dev/null)" \
                     "$HOME"/.nvm/versions/node/*/bin/node \
                     /usr/local/bin/node /usr/bin/node; do
      if [[ -n "$candidate" && -x "$candidate" ]]; then
        AP_NODE="$candidate"
        break
      fi
    done
  fi
  if [[ -z "$NORM_PY" ]]; then
    log "WARN: python3 tidak ditemukan; normalisasi gambar DILEWATI"
  elif ! "$NORM_PY" -c "import numpy, PIL" >/dev/null 2>&1; then
    log "WARN: numpy/Pillow tidak tersedia; normalisasi gambar DILEWATI"
  else
    log "normalisasi gambar: mulai"
    if "$NORM_PY" "$NORMALIZER" --apply --quiet >>"$LOG" 2>&1; then
      log "normalisasi gambar: selesai (ok)"
      # Perbarui referensi DB agar menunjuk .webp yang baru dibuat.
      AP_TSX="$PROJECT_DIR/node_modules/tsx/dist/cli.mjs"
      if [[ -f "$APPLIER" && -n "$AP_NODE" && -f "$AP_TSX" ]]; then
        if "$AP_NODE" "$AP_TSX" "$APPLIER" >>"$LOG" 2>&1; then
          log "terapkan gambar ke DB: selesai (ok)"
        else
          log "WARN: gagal menerapkan gambar ke DB (exit=$?)"
        fi
      else
        log "WARN: node/tsx tidak tersedia; penerapan gambar ke DB DILEWATI"
      fi
    else
      log "WARN: normalisasi gambar GAGAL (exit=$?)"
    fi
  fi
fi

# Verify the output rather than trusting the exit code alone.
"$PY" - "$DATA" "$PREV" "$STATUS" "$rc" <<'PYEOF' >>"$LOG" 2>&1
import json, sys, os
from datetime import datetime, timezone

data_path, prev_path, status_path, rc = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
now = datetime.now(timezone.utc).isoformat()

def load(p):
    try:
        with open(p, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, list) else d.get("devices", [])
    except Exception:
        return None

cur = load(data_path)
prev = load(prev_path) if os.path.exists(prev_path) else None

if cur is None:
    status = {
        "timestamp": now, "ok": False, "exit_code": rc,
        "error": "output file missing or unreadable",
        "total": 0, "with_specs": 0, "failed_slugs": [],
    }
else:
    total = len(cur)
    with_specs = sum(1 for d in cur if d.get("specs"))
    failed = [d.get("slug") for d in cur if not d.get("specs")]

    # Regression check: flag devices whose spec-field count dropped >20%.
    regressions = []
    if prev:
        prev_map = {d.get("slug"): len(d.get("specs") or {}) for d in prev}
        for d in cur:
            slug = d.get("slug")
            before = prev_map.get(slug)
            after = len(d.get("specs") or {})
            if before and after < before * 0.8:
                regressions.append({"slug": slug, "before": before, "after": after})

    ok = rc == 0 and total > 0 and not failed and not regressions
    status = {
        "timestamp": now, "ok": ok, "exit_code": rc,
        "total": total, "with_specs": with_specs,
        "failed_slugs": failed, "regressions": regressions,
    }

with open(status_path, "w", encoding="utf-8") as f:
    json.dump(status, f, indent=2)

print(f"VERIFY: ok={status['ok']} total={status['total']} "
      f"with_specs={status['with_specs']} failed={len(status['failed_slugs'])} "
      f"regressions={len(status.get('regressions') or [])}")
PYEOF

# Trim the log so it cannot grow without bound (keep last 2000 lines).
if [[ -f "$LOG" ]] && [[ "$(wc -l <"$LOG")" -gt 2000 ]]; then
  tail -n 2000 "$LOG" >"$LOG.tmp" && mv -f "$LOG.tmp" "$LOG"
fi

log "=== run end (exit=$rc) ==="
exit "$rc"
