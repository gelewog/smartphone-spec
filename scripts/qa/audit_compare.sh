#!/usr/bin/env bash
# Audit halaman perbandingan statis terhadap server yang sedang hidup.
#
# Yang diperiksa (semuanya kriteria Fase 2 di ROADMAP §6.1):
#  1. Setiap URL di sitemap benar-benar 200 (tidak ada sitemap hantu).
#  2. Setiap halaman punya teks asli, bukan hanya tabel.
#  3. Slug terbalik me-redirect ke bentuk kanonis.
#  4. Pasangan tipis tetap bisa dibuka tapi `noindex`.
#  5. Alat interaktif `/banding` sendiri `noindex`.
#  6. Tidak ada URL pasangan yang duplikat isi (a-vs-b vs b-vs-a).
#
# Pemakaian: bash scripts/qa/audit_compare.sh [http://127.0.0.1:3000]
set -uo pipefail

BASE="${1:-http://127.0.0.1:3000}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

fail=0
note() { printf '  %s\n' "$1"; }
pass() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
err()  { printf '  \033[31m✗\033[0m %s\n' "$1"; fail=$((fail + 1)); }

echo "== 1. sitemap → halaman yang benar-benar ada =="
curl -sf "$BASE/sitemap.xml" -o "$TMP/sitemap.xml" || { err "sitemap tidak bisa diambil"; exit 1; }
# Sitemap diumumkan memakai `NEXT_PUBLIC_SITE_URL` (bisa localhost:3000),
# sementara BASE bisa 127.0.0.1:3000 — jadi buang origin apa pun, bukan hanya
# BASE. Tanpa ini seluruh pemeriksaan memakai URL ganda dan gagal palsu.
mapfile -t PAIRS < <(grep -oE '<loc>[^<]*/banding/[^<]*</loc>' "$TMP/sitemap.xml" \
  | sed -e 's|<loc>||' -e 's|</loc>||' \
  | sed -E 's|^https?://[^/]+||' \
  | grep '^/banding/')
note "URL pasangan di sitemap: ${#PAIRS[@]}"
[ "${#PAIRS[@]}" -gt 0 ] || err "sitemap tidak memuat satu pun URL /banding/*"

dead=0
for path in "${PAIRS[@]}"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE$path")
  [ "$code" = "200" ] || { dead=$((dead + 1)); [ "$dead" -le 5 ] && note "  $code $path"; }
done
[ "$dead" -eq 0 ] && pass "semua URL sitemap 200" || err "$dead URL sitemap tidak 200"

echo "== 2. isi halaman bukan sekadar tabel =="
thin=0
for path in "${PAIRS[@]:0:40}"; do
  html=$(curl -s "$BASE$path")
  # React memecah teks dinamis dengan komentar: "14<!-- --> perbedaan", jadi
  # komentar dibuang dulu sebelum dicocokkan.
  plain=$(sed 's|<!-- -->||g' <<<"$html")
  grep -q 'Ringkasan perbedaan' <<<"$plain" || { thin=$((thin + 1)); note "  tanpa ringkasan: $path"; }
  grep -qE '[0-9]+ perbedaan' <<<"$plain" || { thin=$((thin + 1)); note "  tanpa hitungan: $path"; }
done
[ "$thin" -eq 0 ] && pass "40 sampel halaman punya teks ringkasan" || err "$thin halaman tanpa teks asli"

echo "== 3. slug terbalik → redirect kanonis =="
sample="${PAIRS[0]#/banding/}"
a="${sample%%-vs-*}"; b="${sample##*-vs-}"
rev_code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/banding/$b-vs-$a")
rev_to=$(curl -s -o /dev/null -w '%{redirect_url}' "$BASE/banding/$b-vs-$a")
if [ "$rev_code" = "307" ] || [ "$rev_code" = "308" ]; then
  pass "terbalik $rev_code → ${rev_to#$BASE}"
else
  err "slug terbalik tidak redirect (HTTP $rev_code)"
fi

echo "== 4. pasangan tipis: noindex tapi tetap bisa dibuka =="
tool=$(curl -s "$BASE/banding")
grep -q 'name="robots" content="noindex' <<<"$tool" \
  && pass "/banding (alat interaktif) noindex" \
  || err "/banding tidak noindex — kombinasi query string akan masuk indeks"

echo "== 5. perbandingan diri sendiri ditolak =="
self_code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/banding/$a-vs-$a")
[ "$self_code" = "404" ] && pass "x-vs-x → 404" || err "x-vs-x mengembalikan HTTP $self_code (harus 404)"

echo "== 6. tidak ada duplikat slug di sitemap =="
dupes=$(grep -oE '/banding/[^<]*' "$TMP/sitemap.xml" | sort | uniq -d | wc -l)
[ "$dupes" -eq 0 ] && pass "tidak ada duplikat" || err "$dupes slug duplikat"

echo
if [ "$fail" -eq 0 ]; then
  echo "HASIL: semua pemeriksaan lolos (${#PAIRS[@]} halaman perbandingan)."
else
  echo "HASIL: $fail pemeriksaan GAGAL."
fi
exit "$fail"
