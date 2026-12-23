#!/usr/bin/env bash
# Audit JSON-LD: setiap halaman device harus punya Product + BreadcrumbList
# dengan field wajib yang terisi dan URL absolut.
set -u

BASE="http://127.0.0.1:3000"
SLUGS=$(curl -s "$BASE/sitemap.xml" | grep -o '/perangkat/[^<]*' | sed 's|/perangkat/||')

total=0
ok=0
fail=0

for s in $SLUGS; do
  total=$((total + 1))
  html=$(curl -s "$BASE/perangkat/$s")
  json=$(printf '%s' "$html" | grep -o '<script type="application/ld+json">[^<]*' | sed 's|<script type="application/ld+json">||')

  problems=""

  if ! printf '%s' "$json" | grep -q '"@type":"Product"'; then
    problems="$problems no-product"
  fi
  if ! printf '%s' "$json" | grep -q '"@type":"BreadcrumbList"'; then
    problems="$problems no-breadcrumb"
  fi
  # `image` harus absolut — path relatif diabaikan Google.
  if printf '%s' "$json" | grep -q '"image":\["/'; then
    problems="$problems relative-image"
  fi
  # `offers` dilarang selama belum ada field harga.
  if printf '%s' "$json" | grep -q '"offers"'; then
    problems="$problems illegal-offers"
  fi
  # `name` kosong berarti data device tidak lengkap.
  if printf '%s' "$json" | grep -q '"name":""'; then
    problems="$problems empty-name"
  fi

  if [ -n "$problems" ]; then
    echo "FAIL $s:$problems"
    fail=$((fail + 1))
  else
    ok=$((ok + 1))
  fi
done

echo "---"
echo "total=$total ok=$ok fail=$fail"
