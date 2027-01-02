# Todo: Implementasi Fase 1–3 (smartphone-spec)

Task list untuk `tasks/plan.md` (jangan edit plan di sini — desain & risiko ada di sana).
Test command: `npx vitest run <file>` · Build: `npm run build`

## Konvensi status

- `[x]` = **kode** selesai DAN terbukti lulus test/typecheck.
- `[ ]` = belum dikerjakan.
- `⚠️ GATE DATA BELUM TERPENUHI` = kode lulus, tetapi **acceptance berbasis data
  produksi belum terpenuhi**. Task TIDAK boleh dianggap selesai sebelum gate ini
  hijau, walau checkbox-nya tercentang untuk bagian kode.

### Bukti verifikasi terakhir (2026-12-31 21:0x WIB)

| Cek | Perintah | Hasil |
|---|---|---|
| Unit test | `npx vitest run` | ✅ 416 test / 28 file hijau |
| Typecheck | `npx tsc --noEmit` | ✅ bersih (exit 0) |
| Build | `npm run build` | ✅ sukses (exit 0) |
| Data live | query Prisma/psql | ⚠️ lihat gate data Task 5/6/7/8 |

Kondisi data live saat snapshot: 60 device `published`, **0 `price_idr`**,
0 `market_price_idr`, 60/60 `ram` NULL, 60/60 `storage` NULL, 0 `variantOfId`,
`views` total = 1, 0 `Article`, 0 `Review`, 21 `FxRate`, 0 `PriceSnapshot`,
9 merek, `pg_trgm` aktif tetapi **0 index trgm**.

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
- [x] Task 5: Skala dataset 17 → 40+ published (batch per merek, guard §5.5)
      Verify: query DB, `npx tsx scripts/group_variants.ts --dry-run`, build
      ⚠️ GATE DATA BELUM TERPENUHI (2026-12-31) — jumlah lolos, kualitas belum:
          60 published (target 40+) ✅ · TAPI 0/60 punya price_idr · 60/60 ram NULL
          · 60/60 storage NULL · 0 varian (variantOfId=0) · 9 merek, 60/60 perangkat
          vintage 1998–2005 (PDA) · 0 index pg_trgm (extensi aktif)
          → checklist dicentang karena skala tercapai; acceptance kualitas masih terbuka
- [x] Task 6: Facet harga mengikuti empat ember PRICE_BUCKETS dari price.ts
      Implementasi ada; rute `/hp/harga-di-bawah-3-juta` tidak dibuat karena bukan ember PRICE_BUCKETS.
      Verify: `npx vitest run tests/facets.test.ts`, curl live dan sitemap
      ✅ kode lulus: tests/facets.test.ts 33 test hijau · 4 ember terdefinisi di price.ts
      ⚠️ GATE DATA BELUM TERPENUHI — 0 device punya price_idr ⇒ keempat ember
         PRICE_BUCKETS kosong di data live; facet harga belum menampilkan apa pun

### Checkpoint Fase 1
- [x] `npm test` hijau, `npm run build` sukses
      ✅ vitest 416 test / 28 file hijau (2026-12-31) · `tsc --noEmit` bersih · build sukses
- [ ] Review hasil dengan user sebelum lanjut Fase 2

## Fase 2 — Sisa Perbandingan & Facet

- [x] Task 7: Kriteria pasangan #3 — sinyal `views` di `pairRelevance` (plafon ≤ 400 pair)
      Verify: `npx vitest run tests/compare-pair.test.ts`, build
      ✅ kode lulus: `popularityFraction()` + `pairRelevance()` di src/lib/compare-pair.ts
         (MAX_STATIC_PAIRS = 400) · tests/compare-pair.test.ts 44 test hijau
      ⚠️ GATE DATA BELUM TERPENUHI — `views` hampir seluruhnya 0 (total 1 view,
         hanya 1 device non-zero) ⇒ kriteria #3 belum punya sinyal untuk diurutkan;
         plafon 400 pair belum terverifikasi terhadap data nyata
- [x] Task 8: Re-generate pair + verdict harga aktif (`priceVerdict()` punya data)
      Verify: `tests/compare-price.test.ts`, curl 3 pair sample, `scripts/qa/audit_compare.sh`
      ✅ kode lulus: `priceVerdict()` di src/app/(site)/banding/compare.ts dipakai di
         halaman pair + BandingClient · tests/compare-price.test.ts 12 test hijau
      ⚠️ GATE DATA BELUM TERPENUHI — 0 device punya price_idr ⇒ `priceVerdict()`
         mengembalikan null untuk semua pair; verdict harga tidak akan tampil di live

### Checkpoint Fase 2
- [x] Semua acceptance criteria §6 tercentang, build + test hijau
- [ ] Acceptance berbasis data (harga + views) belum terpenuhi — blokir Task 6/8

## Fase 3 — Editorial & Review (GO/NO-GO dari user dulu)

- [x] Task 9: Model `Article` + rute `/artikel` + `/sitemap-articles.xml`
      Verify: build (500 halaman), curl (14/14 PASS), sitemap hanya memuat slug terbit.
      Opsi 1 dipilih: kolom `status` + `publishedAt` ditambahkan ke model `Article`
      (bukan enum Prisma — `status String @default("draft")` supaya `prisma db push`
      tidak perlu langkah enum di DB). Aturan publikasi terpusat di `src/lib/article.ts`.
      Bukti: `tests/article.test.ts` (24 test) + `scripts/qa/check-article-visibility.ts`
      (query DB nyata) + `scripts/qa/http-article.ts` (draft → 404, terbit → 200).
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

## Blocker Data — prasyarat untuk mencabut `⚠️ GATE DATA`

Urutan yang disarankan (belum dikerjakan — menunggu keputusan arah dataset):

1. **Tentukan arah dataset.** 60/60 perangkat live adalah PDA vintage 1998–2005
   hasil scraping `phonedbId` 1–60. Katalog modern hanya ada di
   `backups/pre_reset_20261231053551.json`. Selama arah ini belum diputuskan,
   Task 5 tidak bisa dinilai "selesai" secara konten.
2. **Isi `ram` + `storage`** (60/60 NULL) — tanpa ini halaman detail kehilangan
   spec inti dan filter spec tidak berfungsi.
3. **Isi `price_idr`** minimal untuk perangkat yang memang dijual di Indonesia →
   membuka Task 6 (facet harga) dan Task 8 (verdict harga).
4. **Buat index trigram** (`pg_trgm` sudah aktif) untuk fuzzy search —
   **[x] SELESAI.** Migrasi `20270101000001_trgm_brand_name_and_device_slug`
   menambah `idx_device_slug_gin` dan `idx_brand_name_gin`, melengkapi
   `idx_device_model_gin` + `idx_device_canonical_name_gin` yang sudah ada.
   Query di `fuzzy-search-sql.ts` memakai bentuk indexable (`col % q`,
   `q <% col`, `col ILIKE`) dengan Device/Brand dipisah per cabang sehingga
   planner membentuk BitmapOr — dibuktikan `EXPLAIN` (9 Bitmap Index Scan).
   Ambang di-pin via `set_config(..., true)` di transaksi query; tanpa pin,
   `<%` memakai default 0.6 dan 'ipaq' hanya menemukan 17 dari 22 baris.
   Verifikasi: `check-trgm-index.py --explain` + `verify-fuzzy-live.ts` (11/11).
5. **Jalankan `scripts/group_variants.ts --dry-run`** lalu backfill bila ada
   varian (saat ini `variantOfId` = 0).
6. **Kumpulkan `views` nyata** (butuh trafik) → baru kriteria #3 Task 7 punya
   sinyal, dan plafon 400 pair bisa diverifikasi terhadap data nyata.

Catatan: langkah 2–5 adalah operasi tulis ke DB. Belum dijalankan karena
instruksi terakhir adalah *audit + update checklist*, bukan ubah data.

## Open Questions (jawab sebelum/di saat task terkait)

1. API kurs untuk `FxRate`: frankfurter (gratis, terbatas) vs exchangerate.host (lengkap, butuh key)? → Task 1
2. Target skala: berhenti 40+ dulu atau lanjut 150 dalam batch sama? → Task 5
3. GO/NO-GO Fase 3 berdasarkan traffic Search Console — kapan dicek? → sebelum Task 9
