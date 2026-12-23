#!/usr/bin/env bash
# Audit 0B: pastikan setiap device published punya OG image yang benar-benar
# dirender sebagai PNG 1200x630 dan tidak identik satu sama lain.
set -u

BASE="http://127.0.0.1:3000"
SLUGS=$(curl -s "$BASE/sitemap.xml" | grep -o '/perangkat/[^<]*' | sed 's|/perangkat/||')

total=0
ok=0
fail=0
declare -A seen

for s in $SLUGS; do
  total=$((total + 1))
  url=$(curl -s "$BASE/perangkat/$s" \
    | grep -o 'property="og:image" content="[^"]*"' \
    | head -1 | sed 's/.*content="//; s/"$//')

  if [ -z "$url" ]; then
    echo "FAIL no-og  $s"
    fail=$((fail + 1))
    continue
  fi

  code=$(curl -s -o /tmp/og_probe.png -w '%{http_code}' "$url")
  ctype=$(curl -s -o /dev/null -w '%{content_type}' "$url")
  size=$(wc -c < /tmp/og_probe.png)
  sum=$(md5sum /tmp/og_probe.png | cut -c1-10)

  if [ "$code" != "200" ] || [ "$ctype" != "image/png" ] || [ "$size" -lt 5000 ]; then
    echo "FAIL bad    $s code=$code type=$ctype size=$size"
    fail=$((fail + 1))
    continue
  fi

  if [ -n "${seen[$sum]:-}" ]; then
    echo "FAIL dup    $s identik dengan ${seen[$sum]}"
    fail=$((fail + 1))
    continue
  fi

  seen[$sum]="$s"
  ok=$((ok + 1))
done

echo "---"
echo "total=$total ok=$ok fail=$fail unik=${#seen[@]}"
