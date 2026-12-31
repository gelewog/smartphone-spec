# Todo: Implementasi Fase 1–3 (smartphone-spec)

Task list untuk `tasks/plan.md` (jangan edit plan di sini — desain & risiko ada di sana).
Test command: `npx vitest run <file>` · Build: `npm run build`

## Fase 1 — Sisa Schema Harga & Popularitas

- [x] Task 1: Tabel `FxRate` + seed kurs awal + `convertRef()` baca kurs
      Verify: `npx vitest run tests/price.test.ts` · `tsc --noEmit`
      ✅ 54 test hijau · tsc bersih · 21 kurs di DB · 16/16 device terkonversi
- [x] Task 2: Kanonisasi nama + isi `priceIdr` terverifikasi — **RENCANA SALAH DIBATALKAN**
      "17/17" tidak bisa dicapai: 8 dari 17 adalah SKU region-spesifik (CN/EU/IN/LATAM/US)
      yang seharusnya jadi varian draft. Perbaikan `parseCanonical()` (+kanonisasi + grouping)
      menurunkan published 17 → 13. Harga resmi ID terverifikasi untuk 6 device; 7 lainnya
      sengaja tanpa harga (tidak dijual di Indonesia).
      Verify: `npx tsx scripts/qa/verify_task2_prices.ts` · 6/6 offers · 0 nilai 0/negatif · sort benar · vitest 369 test hijau
- [x] Task 3: Field `views` + `viewsUpdatedAt` + `POST /api/devices/[slug]/view`
      Verify: curl + query DB + `npm test`
      ✅ 21 test hijau · 390 total test hijau · tsc bersih · build sukses
      ✅ verify_task3_views.ts 9/9 PASS · updatedAt TIDAK berubah (sitemap lastmod aman)
      ✅ curl: browser +1 · googlebot/prefetch/curl/slug-ngawur 0 · GET 405
- [x] Task 4: Field `ratingAvg` + `ratingCount` (schema + UI kondisional)
      Verify: `tsc --noEmit`, build
- [ ] Task 5: Skala dataset 17 → 40+ published (batch per merek, guard §5.5)
      Verify: query DB, `npx tsx scripts/group_variants.ts --dry-run`, build
- [ ] Task 6: Facet harga mengikuti empat ember PRICE_BUCKETS dari price.ts
      Implementasi ada; rute `/hp/harga-di-bawah-3-juta` tidak dibuat karena bukan ember PRICE_BUCKETS.
      Verify: `npx vitest run tests/facets.test.ts`, curl live dan sitemap

### Checkpoint Fase 1
- [ ] `npm test` hijau, `npm run build` sukses
- [ ] Review hasil dengan user sebelum lanjut Fase 2

## Fase 2 — Sisa Perbandingan & Facet

- [ ] Task 7: Kriteria pasangan #3 — sinyal `views` di `pairRelevance` (plafon ≤ 400 pair)
      Verify: `npx vitest run tests/compare-pair.test.ts`, build
- [ ] Task 8: Re-generate pair + verdict harga aktif (`priceVerdict()` punya data)
      Verify: `tests/compare-price.test.ts`, curl 3 pair sample, `scripts/qa/audit_compare.sh`

### Checkpoint Fase 2
- [ ] Semua acceptance criteria §6 tercentang, build + test hijau

## Fase 3 — Editorial & Review (GO/NO-GO dari user dulu)

- [ ] Task 9: Model `Article` + rute `/artikel` + `/sitemap-articles.xml`
      Verify: build, curl, validator JSON-LD
- [ ] Task 10: Model `Review` + JSON-LD Review + sinkron `ratingAvg`/`ratingCount`
      Verify: build, test sinkronisasi, Rich Results validator
- [ ] Task 11: Isi ≥ 20 artikel + ≥ 15 review (konten nyata, verdict wajib)
      Verify: query DB, curl
- [ ] Task 12: Benchmark baterai `/benchmark/baterai` (data uji orisinal)
      Verify: build, curl
- [ ] Task 13: RSS feed `/feed.xml` + `<link alternate>` di head
      Verify: curl + XML validator

### Checkpoint Fase 3
- [ ] Semua acceptance criteria §7 tercentang, build + test hijau

## Open Questions (jawab sebelum/di saat task terkait)

1. API kurs untuk `FxRate`: frankfurter (gratis, terbatas) vs exchangerate.host (lengkap, butuh key)? → Task 1
2. Target skala: berhenti 40+ dulu atau lanjut 150 dalam batch sama? → Task 5
3. GO/NO-GO Fase 3 berdasarkan traffic Search Console — kapan dicek? → sebelum Task 9
