# Implementation Plan: Fase 1–3 (smartphone-spec)

**Sumber:** ROADMAP.md §5 (Fase 1), §6 (Fase 2), §7 (Fase 3).
**Tanggal dibuat:** 25 Desember 2026.
**Status awal terverifikasi:** 17 device published (angka ini menyesatkan —
lihat Task 2), `priceIdr` terisi 0/17 (bukan 1/17),
`views`/`ratingAvg` belum ada di schema, tabel `FxRate` belum ada,
Fase 3 (Article/Review/benchmark/RSS) belum mulai sama sekali.

## Overview

Melanjutkan roadmap dari titik berdiri sekarang: menuntaskan sisa Fase 1
(dimensi harga Rupiah + popularitas + skala dataset), menutup sisa Fase 2
(facet harga + kriteria pasangan berbasis views), lalu membangun Fase 3
(editorial: Article, Review, benchmark baterai, RSS).

## Architecture Decisions

1. **Harga Rupiah diisi manual via admin (jalur §12B), bukan konversi otomatis.**
   `convertRef()` tanpa kurs mengembalikan `null` — aturan yang tidak boleh
   dilanggar (§12B). Tabel `FxRate` dibuat agar konversi RRP negara pertama
   terbit BISA dipakai sebagai *acuan awal* yang ter-audit, tapi harga final
   tetap diverifikasi manual per device.
2. **`views` di-track lewat route handler, bukan di halaman ISR.**
   Halaman `/perangkat/[slug]` adalah SSG + `revalidate=3600`; increment
   `views` di server component akan terlewat atau memicu re-render. Solusi:
   `POST /api/devices/[slug]/view` (fire-and-forget dari client) atau
   server action non-blocking. Batch update `viewsUpdatedAt` harian.
3. **`ratingAvg`/`ratingCount` diisi dari `Review` editorial (Fase 3), bukan
   rating user.** ROADMAP §9 melarang fitur user sebelum ada traffic.
   `ratingAvg` = `scoreOverall` review; `ratingCount` = 1 (review tunggal,
   `deviceId @unique`).
4. **Fase 3 baru dimulai setelah Fase 1–2 selesai.** Prasyarat eksplisit
   roadmap: "jangan mulai Fase 3 di situs tanpa pengunjung" — di sini
   diinterpretasikan sebagai: prasyarat TEKNIS (views tracking + facet harga
   hidup) harus selesai; keputusan GO berdasarkan traffic tetap milik user.
5. **Urutan vertikal, bukan horizontal:** setiap task menyentuh schema →
   data → UI sampai ada sesuatu yang bisa diverifikasi, bukan "semua migration
   dulu lalu semua UI".

## Task List

### Fase 1 — Sisa Schema Harga & Popularitas

- [x] **Task 1: Tabel `FxRate` + seed kurs awal**
  - Schema: `model FxRate { code String @id, rateToIdr Float, fetchedAt DateTime }`.
  - Script `scripts/fetch_fx.ts`: tarik kurs dari API publik (mis. exchangerate
    host / frankfurter) untuk GBP, CAD, JPY, INR, EUR, CNY, USD.
  - Acceptance:
    - [x] `FxRate` ada di schema + `prisma db push` sukses
    - [x] `convertRef()` membaca kurs dari tabel dan mengembalikan angka (bukan null)
    - [x] Test unit konversi: 1949 GBP → nilai IDR masuk akal dengan kurs seed
  - Verification: `npx vitest run tests/price.test.ts`, `tsc --noEmit`
  - **Status 25 Des 2026 — SELESAI & TERVERIFIKASI:**
    - `tests/fx.test.ts` (22) + `tests/price.test.ts` (32) = **54 test hijau**.
    - `tsc --noEmit` bersih (exit 0).
    - Tabel live di Postgres 5433: `FxRate(code PK, rate_to_idr numeric(18,6),
      source, fetched_at, created_at, updated_at)` + index `FxRate_fetched_at_idx`.
    - **21 kurs segar** di DB (`asOf 2026-12-25`, 0 stale, `FX_STALE_DAYS=7`).
    - Bukti end-to-end (`scripts/qa/verify_task1_fx.ts`): **16/16 device
      published ber-RRP terkonversi, 0 null**; `1949 GBP → Rp 46.404.762`.
  - Dependencies: none. Size: M (3–4 file).

- [x] **Task 2: Isi `priceIdr` untuk device published yang punya harga resmi ID**
  - **RENCANA AWAL SALAH — dikoreksi 25 Des 2026.** Target "17/17" tidak bisa
    dicapai dan tidak seharusnya dicapai. Investigasi ke DB menemukan dua hal:

    **(a) "17 published" bukan 17 produk.** 8 di antaranya adalah SKU
    region-spesifik yang seharusnya sudah menjadi varian `draft`, tapi lolos
    jadi halaman publik karena `canonicalName` tidak dinormalkan. Contoh:
    `Mi 15 Ultra ... IN 512GB` (RRP India), `Poco C81 Pro ... EU 256GB`
    (€149), `Redmi A7 4G ... LATAM` (tanpa harga), 3 SKU Galaxy Z Fold7
    (CN/HK/TW, Global, US). Untuk baris-baris ini **tidak ada harga Rupiah
    resmi** karena produknya tidak dijual di Indonesia. Memaksakan konversi
    RRP asing = tepat yang dilarang §12B.

    **(b) `group_variants.ts` melaporkan "0 baris diubah"** padahal 8 baris
    seharusnya digabung. Akar masalah di `parseCanonical()`:
    | Cacat | Contoh | Akibat |
    |---|---|---|
    | Kata edisi tak dikenal | `Mi 15 5G Diamond Limited Edition` | canonical `Mi 15 5G Diamond` |
    | Kata edisi tak dikenal | `Mi Mix Flip 2 5G Customized Edition` | canonical `…5G Customized` |
    | Frasa `Dual Satellite` | `Mi 15 Ultra 5G Dual Satellite Edition` | canonical `…5G Dual Satellite` |
    | Kode pabrik di DEPAN | `SM-F966B/DS Galaxy Z Fold7 5G` | 3 canonical untuk 1 produk |
    | Penanda carrier | `Galaxy Z Fold7 5G UW` | canonical `…5G UW` |

  - **Yang dikerjakan:**
    1. `src/lib/canonical-name.ts`: `EDITION_INTENSIFIERS` + `diamond`,
       `customized`, `customised`, `satellite`, `dual`;
       `TRAILING_VARIANT_MARKERS` = `uw`;
       `stripLeadingFactoryCode()` untuk kode SKU Samsung di awal nama.
    2. `tests/canonical.test.ts`: +4 test regresi (36 total, dari 32).
    3. `scripts/backfill-canonical.ts`: **12 canonical dikoreksi** (backup CSV
       di `scripts/qa/backup_canonical_2026-12-25.csv`).
    4. `scripts/group_variants.ts`: **8 grup, 8 baris diubah** → published
       17 → **13**.
    5. `scripts/qa/fill_prices_task2.ts`: isi harga terverifikasi.

  - Acceptance:
    - [x] Semua device published yang **punya harga resmi ID** terisi
      `priceIdr > 0` + `priceUpdatedAt` + `priceSource='manual'` — **6/13**
    - [x] `/katalog?sort=termurah` urut benar (Rp 1.849.000 → Rp 28.499.000)
    - [x] `/katalog?sort=termahal` urut benar (Rp 34.999.000 → Rp 1.849.000)
    - [x] Halaman detail berharga mengeluarkan JSON-LD `offers` dengan
      `priceValidUntil` (+30 hari) — diverifikasi via curl
    - [x] Device tanpa harga **tidak** mengirim `offers` dan menulis
      "Harga belum tersedia" — diverifikasi via curl
    - [x] Tidak ada kartu "Rp 0" di mana pun
    - [x] `priceSource`/`priceUpdatedAt` lengkap untuk semua baris berharga
    - [ ] ~~17/17 published punya harga~~ **DIBATALKAN** — 7 device tidak
      dijual resmi di Indonesia, jadi angka yang benar adalah 6/13.

  - **Harga yang ditulis (sumber terverifikasi 25 Des 2026):**
    | Device | Harga | Sumber |
    |---|---|---|
    | Poco C81 Pro 4G | Rp 1.849.000 – 2.449.000 | mi.co.id via Kompas Tekno 4 Des 2026 |
    | Redmi A7 Pro 4G | Rp 2.299.000 – 2.599.000 | mi.co.id via Kompas Tekno 4 Des 2026 |
    | Redmi 17 5G | Rp 3.999.000 – 4.499.000 | mi.co.id via Kompas Tekno 4 Des 2026 |
    | Mi 15 5G | Rp 11.999.000 – 12.999.000 | peluncuran ID Mar 2025 |
    | Mi 15 Ultra 5G | Rp 16.999.000 – 19.999.000 | peluncuran ID Mar 2025 |
    | Galaxy Z Fold7 5G | Rp 28.499.000 – 34.999.000 | Samsung Newsroom ID |

  - **7 device sengaja TANPA harga** (tidak dijual resmi di ID):
    Civi 5 Pro 5G, Mi 15 Pro 5G, Mi 15S Pro 5G (ketiganya CN-only),
    Poco C81 4G, Poco C81x 4G, Redmi A7 4G, Mi Mix Flip 2 5G.
    **Keputusan terbuka:** tetap `published` sebagai referensi spesifikasi,
    atau turunkan ke `draft`? (lihat Open Questions #4)
  - Verification: `npx tsx scripts/qa/verify_task2_prices.ts`, `npm test`
    (369 hijau), `npx tsc --noEmit` (bersih), `npm run build` (sukses),
    curl 3 halaman detail + 2 sort katalog.
  - Dependencies: Task 1. Size: M → **L** (ternyata menyentuh kanonisasi).

- [x] **Task 3: Field `views` + `viewsUpdatedAt` + tracking**
  - Schema per §5.1 (`views Int @default(0)`, index). Route handler
    `POST /api/devices/[slug]/view` + panggilan client di halaman detail.
  - Acceptance:
    - [x] Migration jalan; `@@index([views])` ada
    - [x] Buka halaman detail → `views` bertambah (verifikasi via DB)
    - [x] Tracker tidak memblokir render / tidak error di console
  - Verification: `npx tsx scripts/qa/verify_task3_views.ts` (9/9 PASS),
    `npx vitest run tests/views.test.ts` (21 hijau), `npm test` (390 hijau),
    `tsc --noEmit` bersih, `npm run build` sukses, curl end-to-end.
  - **Status 25 Des 2026 — SELESAI & TERVERIFIKASI:**
    - Schema: `views Int @default(0)` + `views_updated_at timestamp(3)` +
      `Device_views_idx`, pushed ke Postgres 5433.
    - **Keputusan penting: increment lewat SQL mentah, bukan Prisma
      `update()`.** `Device.updatedAt` bertanda `@updatedAt` dan dipakai
      sebagai `lastmod` sitemap (`datasetLastModified`). Memakai `update()`
      berarti setiap kunjungan mengubah `lastmod` seluruh sitemap ke hari
      ini — dan `lastmod` yang selalu berubah akan diabaikan Google.
      Dibuktikan: `updatedAt` identik sebelum/sesudah increment, sitemap
      tetap `2026-12-24T19:57`, DB max `updatedAt` tetap `11:28:51`
      meski increment terjadi `12:02`.
    - Bukti HTTP end-to-end (server produksi :3217):
      | Permintaan | HTTP | `views` |
      |---|---|---|
      | UA browser asli | 204 | 0 → **1** |
      | Googlebot | 204 | tetap 1 |
      | `Next-Router-Prefetch: 1` | 204 | tetap 1 |
      | `curl/8.5.0` | 204 | tetap 1 |
      | slug tidak ada | 204 | tetap 1 |
      | `GET` (bukan POST) | **405** | — |
    - Filter prefetch adalah yang paling penting: Next mem-prefetch setiap
      `<Link>` yang terlihat, jadi tanpa filter ini beranda 12 kartu akan
      "membaca" 12 halaman sekaligus dan sinyal popularitas hanya
      mencerminkan tata letak halaman.
    - Dedupe sessionStorage + `navigator.webdriver` di klien; penanda
      ditulis SEBELUM `fetch` agar StrictMode tidak menghitung dua kali.
    - Tracker non-blocking: `void fetch(...).catch()`, `return null`,
      `keepalive: true`.
    - Data uji dikembalikan ke 0 setelah verifikasi (DB bersih).

- [x] **Task 4: Field `ratingAvg` + `ratingCount` (schema saja dulu)**
  - Kolom + index per §5.1. Tidak diisi sampai Review ada (Task 10); halaman
    detail siap menampilkan bila `ratingCount > 0`.
  - Acceptance:
    - [ ] Kolom ada di schema; UI detail menampilkan rating hanya bila terisi
  - Verification: `tsc --noEmit`, build. Dependencies: none. Size: S.

- [ ] **Task 5: Skala dataset 17 → 40+ published**
  - Re-scrape/import merek prioritas Indonesia (Xiaomi, Samsung, Oppo, Vivo,
    Realme, Apple, Infinix, Tecno, Asus, OnePlus, Google, Nothing), tahun 2022+.
  - Aturan kualitas §5.5: device baru WAJIB lengkap (battery, ram, storage,
    chipset, displaySize, priceIdr) sebelum `published`.
  - Acceptance:
    - [ ] ≥ 40 device published, 100% data lengkap + harga
    - [ ] Varian otomatis ter-group (jalur `importAndGroupDevice` §12A)
    - [ ] Sitemap devices ikut bertambah
  - Verification: query DB, `npx tsx scripts/group_variants.ts --dry-run`, build.
  - Dependencies: Task 1–2 (agar device baru langsung dapat harga). Size: L
    (data-heavy, bisa dipecah per batch merek).

- [ ] **Task 6: Facet harga `/hp/harga-di-bawah-3-juta`**
  - Sekarang `priceIdr` terisi, facet harga masuk daftar (§6.2 catatan).
  - Acceptance:
    - [ ] Facet terdaftar di `src/lib/facets.ts` dengan predikat ember harga
    - [ ] Halaman 200, konten asli, FAQPage JSON-LD, masuk `/sitemap-facets.xml`
    - [ ] Ember harga di facet = `PRICE_BUCKETS` yang sama dari `src/lib/price.ts`
  - Verification: `npx vitest run tests/facets.test.ts`, curl live.
  - Dependencies: Task 2. Size: M.

- [ ] **Checkpoint Fase 1**
  - [ ] Semua acceptance criteria §5 tercentang kecuali 150+ (dinaikkan bertahap)
  - [ ] `npm test` hijau, `npm run build` sukses
  - [ ] Review hasil dengan user sebelum Fase 2 lanjutan

### Fase 2 — Sisa Perbandingan & Facet

- [ ] **Task 7: Kriteria pasangan #3 — pasangan yang sering dibuka**
  - `compare-pair.ts`/`compare-data.ts`: tambah sinyal `views` (Task 3) ke
    `pairRelevance`; `/banding?slug=a&slug=b` mencatat pasangan yang dibuka.
  - Acceptance:
    - [ ] Pasangan populer (views tertinggi) naik prioritas di section
      "Bandingkan dengan" dan lolos ambang lebih awal
    - [ ] Jumlah halaman pair tetap ≤ 400 (plafon §6.1)
  - Verification: `npx vitest run tests/compare-pair.test.ts`, build.
  - Dependencies: Task 3. Size: M.

- [ ] **Task 8: Re-generate pair + verdict harga aktif**
  - Setelah harga terisi, `priceVerdict()` di `/banding/[pair]` akhirnya punya
    data. Re-run generator pasangan dengan kriteria "rentang harga sama"
    (kriteria #2 asli yang dulu dibatalkan).
  - Acceptance:
    - [ ] Kalimat verdict harga muncul di pair yang kedua device-nya berharga
    - [ ] Pair tanpa harga tetap verdict spesifikasi (tidak mengarang)
    - [ ] Sitemap compare diperbarui
  - Verification: `tests/compare-price.test.ts`, curl 3 pair sample.
  - Dependencies: Task 2, 7. Size: M.

- [ ] **Checkpoint Fase 2**
  - [ ] Semua acceptance criteria §6 tercentang
  - [ ] Build + test hijau; audit `scripts/qa/audit_compare.sh` lolos

### Fase 3 — Editorial & Review

- [ ] **Task 9: Model `Article` + rute `/artikel`**
  - Schema §7.1, rute index + `[slug]` + kategori, JSON-LD `Article`,
    `noindex` draft.
  - Acceptance:
    - [ ] Migration jalan; `/artikel` 200; artikel draft tidak terindeks
    - [ ] JSON-LD Article valid (datePublished/dateModified/author)
    - [ ] Sitemap bertingkat: tambah `/sitemap-articles.xml`
  - Verification: build, curl, validator JSON-LD. Dependencies: none (bisa
    paralel dengan Task 5–8). Size: L.

- [ ] **Task 10: Model `Review` + JSON-LD Review**
  - Schema §7.2 (`deviceId @unique`, skor 6 dimensi + overall, pros/cons/verdict).
  - Halaman review di `/perangkat/[slug]` (section) atau `/review/[slug]`;
    JSON-LD `Review` + `reviewRating` → bintang di SERP.
  - Sinkronisasi: `ratingAvg` = `scoreOverall`, `ratingCount` = 1 (Task 4).
  - Acceptance:
    - [ ] Migration jalan; review tampil di halaman device terkait
    - [ ] JSON-LD Review valid; `ratingAvg` tersinkron otomatis saat review dibuat
  - Verification: build, test unit sinkronisasi, Rich Results validator.
  - Dependencies: Task 4. Size: L.

- [ ] **Task 11: Isi 20 artikel + 15 review awal**
  - Konten editorial nyata (bukan filler): news/guide/review untuk device
    published teratas. Review butuh data pengujian — mulai dari device yang
    benar-benar bisa diuji/diteliti.
  - Acceptance:
    - [ ] ≥ 20 artikel published, ≥ 15 review dengan skor terstruktur
    - [ ] Tidak ada review tanpa verdict teks asli
  - Verification: query DB, curl. Dependencies: Task 9, 10. Size: L (konten).

- [ ] **Task 12: Benchmark baterai `/benchmark/baterai`**
  - Halaman data pengujian orisinal (screen-on time, charging time) — konten
    yang tidak bisa direplikasi agregator.
  - Acceptance:
    - [ ] Halaman 200, tabel data asli, masuk sitemap
  - Verification: build, curl. Dependencies: Task 11 (butuh data uji). Size: M.

- [ ] **Task 13: RSS feed `/feed.xml`**
  - Feed artikel (kategori news/guide/review), valid XML.
  - Acceptance:
    - [ ] `/feed.xml` 200, valid, terdaftar di `<head>` (`alternate`)
  - Verification: curl + XML validator. Dependencies: Task 9, 11. Size: S.

- [ ] **Checkpoint Fase 3**
  - [ ] Semua acceptance criteria §7 tercentang
  - [ ] Build + test hijau

## Risks and Mitigations

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Kurs RRP ≠ harga ritel Indonesia (RRP lama/beda pasar) | Harga menyesatkan | `convertRef()` hanya titik awal; verifikasi manual wajib; `priceSource` mencatat asal |
| Tracking views menambah beban DB per kunjungan | Performa | Fire-and-forget + batch update; halaman tetap ISR |
| Device baru tanpa data lengkap | Halaman tipis | Guard di importer: tolak publish bila field wajib kosong (§5.5) |
| Review mengarang skor tanpa pengujian | Kepercayaan + etika | Review hanya untuk device yang benar-benar diteliti; verdict teks wajib |
| Fase 3 dimulai tanpa traffic | Konten tak terbaca | Checkpoint keputusan user sebelum Task 9 |

## Open Questions

1. Sumber API kurs mana yang dipakai untuk `FxRate`? (frankfurter gratis tapi
   terbatas mata uang; exchangerate.host lebih lengkap, butuh key.)
2. Target skala Fase 1: berhenti di 40+ dulu, atau lanjut ke 150 dalam batch
   yang sama?
3. GO/NO-GO Fase 3 berdasarkan traffic nyata (Search Console) — kapan dicek?
4. **7 device published tanpa harga resmi Indonesia** (Civi 5 Pro, Mi 15 Pro,
   Mi 15S Pro, Poco C81, Poco C81x, Redmi A7, Mi Mix Flip 2). Pilihannya:
   (a) biarkan `published` sebagai referensi spesifikasi — halaman tetap jujur
   menulis "Harga belum tersedia", tapi tidak akan pernah dapat `offers` dan
   tidak masuk facet harga; atau (b) turunkan ke `draft` sampai harganya ada.
   Dampak: opsi (b) memangkas published 13 → 6, opsi (a) mempertahankan
   konten tapi menambah halaman "tanpa harga" yang lemah secara komersial.
