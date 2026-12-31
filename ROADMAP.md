# ROADMAP — SmartSpec → Platform Spesifikasi Smartphone Kelas GSMArena/Kimovil

> **Status dokumen:** draft untuk review, belum dieksekusi.
> **Tanggal audit:** 23 Desember 2026
> **Basis:** audit langsung ke codebase + query live ke database PostgreSQL.
> Semua angka di bawah adalah hasil verifikasi, bukan estimasi.

---

## 1. Ringkasan Eksekutif

SmartSpec saat ini adalah **aplikasi yang secara teknis sehat tapi secara SEO tidak terlihat**.
Stack benar (Next.js 15 App Router, Prisma, Postgres), UI sudah rapi, admin CMS sudah jalan.
Masalahnya bukan framework — masalahnya **eksekusi di tiga area**:

1. **Data** — dataset tidak bisa dipakai untuk bersaing. Setengahnya ponsel vintage 1998–2005,
   dan hampir separuh sisanya adalah duplikat varian dari model yang sama.
2. **Indexability** — tidak ada sitemap, tidak ada robots, tidak ada metadata per halaman,
   semua halaman `force-dynamic` sehingga Google tidak punya apa pun untuk dirayapi.
3. **Konten** — belum ada satu pun halaman yang menargetkan query nyata berbahasa Indonesia.

**Urutan perbaikan wajib: Data → Indexability → Konten → Fitur.**
Membangun halaman perbandingan di atas data yang setengah rusak = menghasilkan thin content
dalam jumlah besar, yang justru menurunkan peringkat domain.

**Wedge strategis:** pasar Indonesia. GSMArena berbahasa Inggris dan tidak punya harga Rupiah;
Kimovil punya harga tapi lemah di konten berbahasa Indonesia. Long-tail query
seperti *"hp 5g 3 juta terbaik"*, *"hp baterai 6000mah murah"* adalah celah yang bisa dimenangkan
tanpa harus melawan otoritas domain 25 tahun.

---

## 2. Kondisi Aktual (Terverifikasi)

### 2.1 Dataset

| Metrik | Nilai | Catatan |
|---|---|---|
| Total device | **122** | |
| Total brand | **20** | |
| Device tahun ≤ 2005 (vintage) | **61** | Toshiba, Compaq, NEC, Siemens, O2, I-Mate, dll. |
| Device tahun ≥ 2022 (modern) | **61** | |
| Device tahun 2006–2021 | **0** | **Tidak ada sama sekali** — gap besar |
| Device yang match pola varian (`Dual SIM`/`TD-LTE`/`Standard Edition`) | **47** | |
| Model dasar modern yang unik | **40** | Dari 61 device modern → **rasio duplikasi 1.52×** |

**Distribusi per tahun:**

```
2026 ██████████████████████████████ 30
2025 █████████████████ 17
2024 ██████████ 10
2023 ███ 3
2022 █ 1
2005 █ 1
2004 ████████ 8
2003 █████████████ 13
2002 ████████████ 12
2001 ██████ 6
2000 ██████████ 10
1999 █████████ 9
1998 ██ 2
```

**Distribusi brand:**

```
Xiaomi 49 · Hewlett-Packard 13 · Casio 12 · Compaq 9 · Toshiba 9
Asus 8 · Samsung 3 · NEC 3 · Siemens 3 · Apple 2 · Google 2
Nothing 1 · OnePlus 1 · Oppo 1 · Vivo 1 · Sony 1 · I-Mate 1 · O2 1 · Orange 1 · T-Mobile 1
```

**Contoh duplikasi nyata** — satu model dasar, banyak halaman:

```
Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE IN 64GB
Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE MEA 64GB
Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE LATAM 64GB
Xiaomi Redmi A5 4G Premium Edition Dual SIM TD-LTE EU 128GB
Xiaomi Redmi A5 4G Premium Edition Dual SIM TD-LTE IN 128GB
Xiaomi Redmi A5 4G Premium Edition Dual SIM TD-LTE MEA 128GB
Xiaomi Redmi A5 4G Premium Edition Global Dual SIM TD-LTE 128GB
Xiaomi Redmi A5 4G Standard Edition Dual SIM TD-LTE EU 64GB
Xiaomi Redmi A5 4G Standard Edition Global Dual SIM TD-LTE 64GB
→ 9 halaman untuk 1 model
```

Ini adalah pola **nama produk dari phonedb.net** yang membawa metadata regional.
Sebagai halaman publik, 9 halaman ini bersaing satu sama lain (keyword cannibalization)
dan semuanya tipis.

### 2.2 Kelengkapan Field

| Field | Kosong | % |
|---|---|---|
| `batteryCapacity` | **21** | 17% |
| `ram` | **41** | 34% |
| `imageUrl` | 0 | 0% |
| `chipset` | 0 | 0% |
| `displaySize` | 0 | 0% |

`imageUrl`, `chipset`, dan `displaySize` sudah 100% terisi — bagus, ini berarti scraper bekerja.
Yang bolong adalah `batteryCapacity` dan `ram`, kemungkinan besar karena device vintage
tidak punya field tersebut di sumbernya.

### 2.3 Schema Database

Field yang **ada**: display (5 field), platform (4), memory (4), camera (4), battery (2),
comms (7), body (3), `images[]`, `phonedbId`.

Field yang **tidak ada** dan dibutuhkan:

- `priceIdr` — tidak ada field harga sama sekali
- `priceUpdatedAt`, `priceSource` — tidak ada tracking sumber & kesegaran harga
- `views` — tidak ada tracking popularitas (dibutuhkan untuk ranking internal)
- `ratingAvg`, `ratingCount` — tidak ada rating
- `variantOfId` — tidak ada relasi untuk mengelompokkan varian ke model induk
- `searchVolume` / `popularity` — tidak ada sinyal prioritas

**Index yang ada:** `brandId`, `year`, `ram`, `storage`, `batteryCapacity`, `has5g`, `nfc`.
**Extension Postgres:** hanya `plpgsql`. **`pg_trgm` TIDAK aktif** → pencarian teks
saat ini tidak memakai fuzzy matching di level database.

### 2.4 Indexability — Kondisi Terburuk

| Item | Status |
|---|---|
| `src/app/sitemap.ts` | ❌ tidak ada |
| `src/app/robots.ts` | ❌ tidak ada |
| `metadataBase` di root layout | ❌ tidak ada |
| `generateMetadata` per halaman | ❌ tidak ada (hanya metadata statis di root) |
| JSON-LD (`Product`, `BreadcrumbList`, `ItemList`) | ❌ tidak ada |
| Canonical tag | ❌ tidak ada |
| `opengraph-image` dinamis | ❌ tidak ada |
| `generateStaticParams` | ❌ tidak ada |
| Halaman `force-dynamic` | **14 halaman** — semua halaman publik |

Root layout hanya punya `title`, `description`, `manifest`, `applicationInfo`.
Tidak ada `metadataBase`, tidak ada `alternates.canonical`, tidak ada `openGraph`.

**Kesimpulan: dari sudut pandang crawler, situs ini praktis tidak ada.**

### 2.5 Peta Rute Saat Ini

```
Publik:
  /                        Home (hero + device terbaru)
  /katalog                 Katalog + filter + sort + pagination
  /perangkat/[slug]        Detail device
  /banding                 Alat banding (?slug=a&slug=b&slug=c)
  /merek                   Daftar 20 merek → link ke /katalog?brand=slug
  /favorit                 Favorit (localStorage)
  /panduan                 Panduan
  /tentang                 Tentang
  /dokumentasi             Dokumentasi API

Admin:
  /admin                   Dashboard
  /admin/new               Tambah device
  /admin/[id]              Edit device
  /admin/merek             Kelola merek
  /admin/pengaturan        Pengaturan
  /admin/scrape            Scraper UI

API:
  /api/devices             List device
  /api/search/suggest      Autocomplete
  /api/admin/scrape/jobs   Job scraper
```

**Catatan penting:**
- `/merek` adalah halaman daftar, **bukan hub per merek**. Tidak ada `/merek/xiaomi`.
  Semua merek mengarah ke `/katalog?brand=x` — halaman yang sama dengan parameter berbeda,
  tidak punya title/description sendiri, dan tidak bisa di-ranking sebagai halaman merek.
- `/banding` memakai query string, **bukan path statis**. Tidak ada `/banding/iphone-16-vs-galaxy-s24`.
  Query-string comparison tidak bisa ditargetkan sebagai landing page.
- Sort yang tersedia hanya `newest`, `oldest`, `name_asc`. **Tidak ada sort by price**
  karena field harga tidak ada.

### 2.6 Bug Konten yang Ditemukan

`src/app/(site)/katalog/page.tsx:262` — copy halaman katalog menulis:

> "{total} perangkat — saring berdasarkan **harga**, RAM, storage, layar, baterai, dan konektivitas."

Padahal **tidak ada filter harga** di UI maupun di schema. Ini klaim palsu ke pengguna
dan ke crawler. Hal yang sama muncul di `layout.tsx:11`, `page.tsx:57`, `tentang/page.tsx:7`
dan `:64` ("Harga mengikuti rupiah pada saat data dimasukkan" — padahal tidak ada field harga).

---

## 3. Strategi: Kenapa Wedge Indonesia

### 3.1 Kenapa tidak menyerang head term

Query seperti `iPhone 16 specs` atau `Samsung Galaxy S24 Ultra spesifikasi` dikuasai
GSMArena, Kimovil, PhoneArena — domain dengan otoritas 15–25 tahun dan ribuan backlink.
Situs baru dengan 122 device tidak akan menang di sana, berapa pun optimasi on-page-nya.

### 3.2 Kenapa long-tail Indonesia bisa dimenangkan

| Faktor | GSMArena | Kimovil | SmartSpec (peluang) |
|---|---|---|---|
| Bahasa | Inggris | Inggris/Spanyol | **Indonesia** ✅ |
| Harga | USD/EUR | EUR, lemah IDR | **Rupiah** ✅ |
| Query "hp 5g 3 juta" | tidak menargetkan | tidak menargetkan | **bisa** ✅ |
| Konteks lokal (Shopee/Tokopedia) | tidak ada | tidak ada | **bisa** ✅ |
| Otoritas domain | sangat tinggi | tinggi | rendah ❌ |

Query target yang realistis:

```
"hp 5g 3 juta terbaik 2026"
"hp baterai 6000mah harga 2 juta"
"hp ram 8gb storage 256gb murah"
"rekomendasi hp kamera bagus 4 juta"
"hp gaming 3 juta terbaik"
"perbandingan redmi note 13 pro vs poco x6"
"hp nfc murah terbaik"
```

Query-query ini punya volume lebih kecil per item, tapi **konversi dan kompetisinya jauh lebih rendah**,
dan **tidak ada satu pun pemain besar yang menggarapnya dengan serius dalam Bahasa Indonesia**.

### 3.3 Prinsip kerja

1. **Kedalaman mengalahkan jumlah.** 40 model dengan data lengkap + harga + konten
   mengalahkan 500 model dengan data bolong.
2. **Data dulu, konten kemudian.** Halaman perbandingan tanpa harga = halaman tipis.
3. **Jangan bikin halaman yang tidak diminta siapa pun.** Setiap halaman harus menjawab
   query yang benar-benar dicari orang.
4. **Jangan rewrite stack.** Next.js 15 + Prisma + Postgres sudah tepat. Masalahnya eksekusi.

---

## 4. Fase 0 — Fondasi Data & Indexability

**Durasi:** 6–8 hari kerja
**Tujuan:** mengubah situs dari "tidak terindeks" menjadi "terindeks dengan data bersih"
**Prasyarat untuk semua fase berikutnya**

Fase ini punya dua bagian yang harus dikerjakan berurutan: **0A (bersihkan data)** lalu
**0B (buka akses crawler)**. Tidak ada gunanya membuat sitemap untuk 122 URL kalau
setengahnya duplikat dan setengahnya ponsel tahun 2003.

### 4A — Karantina & Bersihkan Dataset

**Status: ✅ SELESAI (23 Desember 2026).** Lihat §4A.1 untuk catatan eksekusi.

Ini pekerjaan yang paling tidak menyenangkan tapi paling berdampak.

**Langkah:**

1. **Tambah field `visibility`** di model `Device`:
   ```prisma
   visibility String @default("published") // published | draft | archived
   variantOfId String?
   variantOf   Device?  @relation("DeviceVariant", fields: [variantOfId], references: [id], onDelete: SetNull)
   variants    Device[] @relation("DeviceVariant")
   @@index([visibility])
   ```

2. **Tulis script klasifikasi** `scripts/classify_devices.ts`:
   - Tandai `archived` untuk semua device `year <= 2005` (61 device)
   - Deteksi varian via regex nama + kecocokan `brandId` + `year` + `chipset` + `displaySize`
   - Dari setiap grup varian, pilih **satu** sebagai `published` (yang nama modelnya paling bersih),
     sisanya jadi `draft` dengan `variantOfId` menunjuk ke yang terpilih
   - Output: laporan CSV sebelum/sesudah untuk direview manual

3. **Review manual output** — 122 device masih cukup untuk dicek satu per satu.
   Jangan auto-publish tanpa review; salah pilih model induk akan merusak URL.

4. **Update semua query publik** agar memfilter `visibility = 'published'`.
   Ini menyentuh: `(site)/page.tsx`, `(site)/katalog/page.tsx`, `(site)/merek/page.tsx`,
   `(site)/perangkat/[slug]/page.tsx`, `api/devices/route.ts`, `api/search/suggest/route.ts`.

5. **Lengkapi field kosong** — 21 `batteryCapacity` + 41 `ram`.
   Prioritas: hanya untuk device yang akan `published`. Device yang diarsipkan tidak perlu.
   Gunakan `scripts/audit_scraped_fields.py` yang sudah ada, atau input manual via admin
   untuk jumlah kecil ini.

**Target hasil:** dari 122 device mentah → **~35–45 device `published`** yang bersih,
lengkap, dan semuanya modern (2022+).

> **Catatan jujur:** ini berarti situs akan *tampak lebih kecil* setelah Fase 0.
> Itu memang tujuannya. 40 halaman berkualitas mengalahkan 122 halaman yang 60%-nya sampah.

**Acceptance criteria 0A:**
- [x] Field `visibility` + `variantOfId` ada di schema dan ter-migrate
- [x] Script klasifikasi jalan dan menghasilkan laporan
- [x] Semua query publik memfilter `visibility = 'published'`
- [x] Tidak ada device `published` dengan `batteryCapacity` atau `ram` null
- [x] Build sukses, test sukses

### 4A.1 — Catatan Eksekusi 0A

Dikerjakan 23 Desember 2026. Angka di bawah adalah hasil nyata, bukan estimasi.

**Hasil klasifikasi 122 device:**

| Visibility | Jumlah | Keterangan |
|---|---|---|
| `published` | **26** | Model modern dengan nama & slug bersih |
| `draft` | **35** | Varian storage/wilayah/edisi dari 26 model induk |
| `archived` | **61** | Seluruh device tahun ≤ 2005 (PDA/ponsel pra-smartphone) |

26 device published mencakup 10 merek: Apple, Asus, Google, Nothing, OnePlus,
Oppo, Samsung, Sony, Vivo, Xiaomi. Rentang 2022–2026.

**Temuan penting saat eksekusi (tidak ada di rencana awal):**

1. **Pemenang varian tetap punya slug sampah.** Rencana awal hanya memilih satu
   pemenang per grup, tapi pemenang itu masih bernama
   `xiaomi-redmi-a5-4g-premium-edition-dual-sim-td-lte-in-128gb-25028rn03i-xiaomi-serenity`.
   Mempublikasikan URL itu tidak menyelesaikan apa pun. Script diubah agar
   pemenang **di-rename** ke model + slug kanonik
   (`xiaomi-redmi-a5-4g`) dalam transaksi yang sama. Validasi tabrakan slug
   dijalankan sebelum menyentuh database: 26 slug kanonik, 0 tabrakan.

2. **Kolom `price` orphan berisi 57 nilai.** `prisma db push` memperingatkan
   penghapusan kolom `price` yang tidak ada di `schema.prisma`. Isinya campuran
   4 mata uang tanpa penanda (129 EUR / 11499 INR / 2299000 IDR / 2599 CNY),
   sehingga tidak bisa dipakai. Data di-backup ke
   `scripts/qa/backup_price_2026-12-23.csv` sebelum kolom di-drop. Fase 1
   (schema harga) harus mulai dari nol, bukan dari kolom ini.

3. **Transaksi Prisma timeout.** 122 update sekuensial melewati batas 5 detik
   transaksi interaktif dan rollback penuh. Diperbaiki dengan dua fase
   (rename pemenang dulu, baru `variantOf` connect — karena relasi menunjuk
   lewat slug) + batch paralel 25 per batch + timeout 120 detik.

4. **`Redmi Note 13 Pro+` kehilangan tanda `+`.** `slugify` membuang `+`
   sehingga slug menjadi `xiaomi-redmi-note-13-pro` — bertabrakan dengan model
   non-plus. Sekarang `+` dipetakan ke `-plus`.

**File yang dibuat:**
- `scripts/classify_devices.ts` — klasifikasi + rename, `--dry-run` default,
  `--apply` untuk menulis. Menulis laporan CSV ke `scripts/qa/`.

**File yang diubah:** `prisma/schema.prisma` (field + index),
`src/app/(site)/page.tsx`, `src/app/(site)/katalog/page.tsx`,
`src/app/(site)/merek/page.tsx`, `src/app/(site)/banding/page.tsx`,
`src/app/(site)/perangkat/[slug]/page.tsx`, `src/app/api/devices/route.ts`,
`src/app/api/search/suggest/route.ts`.

**Keputusan desain yang diambil:**

- **`draft` → 404, bukan halaman `noindex`.** Varian duplikat tidak punya
  halaman publik sama sekali. Baris tetap tersimpan di database untuk Fase 1
  (pemilih kapasitas storage di halaman induk). Ini lebih aman daripada
  merender 35 halaman duplikat yang harus dikelola `noindex`-nya satu per satu.
- **Merek tanpa device published disembunyikan** dari beranda dan `/merek`,
  agar tidak ada kartu "0 perangkat" yang mengarah ke katalog kosong.
- **Opsi filter RAM/storage di katalog** ikut dibatasi ke `published`, supaya
  dropdown tidak menawarkan nilai yang hanya dimiliki perangkat arsip.

**Efek yang harus diterima:** situs kini menampilkan 26 perangkat, bukan 122.
Ini konsekuensi yang sudah diperkirakan di rencana ("situs akan tampak lebih
kecil"). 26 halaman bersih lebih baik daripada 122 halaman yang 79%-nya
arsip atau duplikat.

### 4B — Buka Akses Crawler

**Status: ✅ SELESAI (23 Desember 2026).** Lihat §4B.1 untuk catatan eksekusi.

| File | Isi |
|---|---|
| `src/app/sitemap.ts` | Dynamic sitemap: home, katalog, banding, merek, semua `/perangkat/[slug]` published, semua `/merek/[slug]` (lihat Fase 1). Pakai `lastmod` dari `updatedAt`. |
| `src/app/robots.ts` | Allow `/`, disallow `/admin`, `/api`, `/favorit`. Deklarasi `sitemap`. |
| `src/app/opengraph-image.tsx` | OG image default situs (ImageResponse) — dipakai halaman tanpa OG sendiri. |
| `src/app/(site)/perangkat/[slug]/opengraph-image.tsx` | OG image dinamis per device — nama, merek, tahun, dan 3 spec utama. |

**File yang diubah:**

| File | Perubahan |
|---|---|
| `src/app/layout.tsx` | Tambah `metadataBase`, `alternates.canonical`, `openGraph`, `twitter`, `robots` |
| `src/app/(site)/perangkat/[slug]/page.tsx` | `generateMetadata` (title/desc dari spec nyata), JSON-LD `Product` + `BreadcrumbList`, ganti `force-dynamic` → `revalidate = 3600` + `generateStaticParams` |
| `src/app/(site)/page.tsx` | Metadata + JSON-LD `WebSite` + `SearchAction` |
| `src/app/(site)/katalog/page.tsx` | Metadata, canonical (tangani `?page=N`), JSON-LD `ItemList`, **hapus klaim "harga"** dari copy |
| `src/app/(site)/merek/page.tsx` | Metadata + JSON-LD `ItemList` |
| `src/app/(site)/favorit/page.tsx` | Metadata + `robots: noindex` (halaman personal, jangan diindeks) |

**Detail teknis penting:**

- **Canonical untuk pagination katalog.** `?page=2` harus punya canonical ke dirinya sendiri,
  bukan ke halaman 1. Filter lain (`?brand=`, `?ram=`) → canonical ke `/katalog` tanpa filter,
  dan tambahkan `noindex` untuk kombinasi filter yang menghasilkan < 5 hasil.
- **`generateStaticParams`** untuk `/perangkat/[slug]` — pre-render semua device published
  saat build, dengan `revalidate = 3600` sebagai safety net.
- **JSON-LD `Product`** harus memakai data nyata: `name`, `brand`, `image`, `description`
  dari spec. **Jangan** sertakan `offers` selama belum ada field harga — harga palsu
  adalah pelanggaran structured data dan bisa memicu manual action.
- **`robots: noindex`** untuk `/favorit`, `/admin/*`, dan halaman katalog dengan filter
  yang menghasilkan 0 hasil.

**Acceptance criteria 0B:**
- [x] `/sitemap.xml` mengembalikan 200 dengan jumlah URL = jumlah device published + halaman statis
- [x] `/robots.txt` mengembalikan 200 dan memblokir `/admin`, `/api`
- [x] Setiap halaman `/perangkat/[slug]` punya `<title>` unik dan `<meta name="description">` unik
- [x] JSON-LD valid menurut validator Rich Results Test (Product, BreadcrumbList, WebSite, dan ItemList)
- [x] `curl -I` pada halaman detail menunjukkan `Cache-Control` yang benar (bukan `no-store`)
- [ ] Lighthouse SEO score ≥ 95 (perlu dijalankan di environment browser produksi)
- [x] Tidak ada lagi teks "harga" di halaman yang tidak punya filter harga
- [x] `npm run build` sukses, `npm test` sukses

**Estimasi:** 0A = 3–4 hari, 0B = 3–4 hari.

### 4B.1 — Catatan Eksekusi 0B

Dikerjakan 23 Desember 2026. Semua angka di bawah hasil pengukuran terhadap
server produksi lokal (`npm run build && npm start`), bukan asumsi.

**Hasil audit artefak:**

| Artefak | Status | Bukti |
|---|---|---|
| `sitemap.xml` | ✅ | HTTP 200, **33 URL** = 26 device published + 7 rute statis |
| `robots.txt` | ✅ | HTTP 200, `Disallow: /admin`, `/api`, `/favorit`, plus deklarasi sitemap |
| `metadataBase` | ✅ | `src/app/layout.tsx:7` |
| JSON-LD `Product` | ✅ | 26/26 halaman device, `image` absolut, tanpa `offers` |
| JSON-LD `BreadcrumbList` | ✅ | 26/26 halaman device |
| JSON-LD `ItemList` | ✅ | `/katalog` dan `/merek` |
| JSON-LD `WebSite` + `SearchAction` | ✅ | beranda |
| `noindex` `/favorit` | ✅ | `<meta name="robots" content="noindex, follow"/>` |
| OG image per device | ✅ | 26/26 PNG 1200×630, **26 md5 unik** |
| Cache halaman detail | ✅ | `x-nextjs-cache: HIT`, `s-maxage=3600` |
| Build & test | ✅ | `tsc` bersih, 86 test lulus, build sukses |

**Empat bug yang ditemukan saat audit (dan diperbaiki):**

1. **`force-dynamic` di `/merek` tanpa alasan.** Halaman ini tidak memakai
   `searchParams` maupun API dinamis apa pun, jadi `force-dynamic` hanya
   mematikan cache dan memaksa satu query DB per kunjungan. Diganti
   `revalidate = 3600`; build sekarang menandainya `○ Static` dengan
   `x-nextjs-cache: HIT`.

2. **`image` di JSON-LD `Product` masih relatif** (`/uploads/x.webp`). Google
   tidak me-resolve path relatif di dalam JSON-LD, sehingga `image` dianggap
   tidak ada dan eligibility rich result turun. Sekarang dibungkus
   `absoluteUrl()`.

3. **OG image per device tidak pernah ada.** Rencana menyebut satu
   `src/app/opengraph-image.tsx` yang berisi "nama device + brand + 3 spec",
   tapi file itu hanya kartu generik untuk seluruh situs — semua device
   membagikan gambar yang sama. Ditambahkan
   `src/app/(site)/perangkat/[slug]/opengraph-image.tsx`, dan `openGraph.images`
   di `generateMetadata` **dihapus** karena nilai itu menimpa OG file-based
   (akibatnya device tanpa `imageUrl` tidak punya OG sama sekali).

4. **`SITE_URL` rapuh terhadap env kosong.** `process.env.X ?? fallback` tidak
   menangkap string kosong; `NEXT_PUBLIC_SITE_URL=""` akan membuat
   `new URL('/', '/')` melempar error saat build. Diganti guard eksplisit, dan
   variabelnya didokumentasikan di `.env.example`.

**Klaim roadmap yang dikoreksi:** §4A.1 menulis "26 device published mencakup
**13 merek**", padahal hasil query `count(distinct brand)` adalah **10 merek**
(Apple, Asus, Google, Nothing, OnePlus, Oppo, Samsung, Sony, Vivo, Xiaomi).

**Yang masih terbuka:**

- **Lighthouse SEO ≥ 95 belum dijalankan.** Butuh Chrome headless; tidak
  tersedia di environment ini. Semua kriteria lain yang bisa diukur lewat HTTP
  sudah terverifikasi.
- **`NEXT_PUBLIC_SITE_URL` belum diisi di `.env` produksi.** Selama kosong,
  sitemap/robots/canonical mengumumkan `http://localhost:3000`. Ini blocker
  deploy, bukan bug kode.
- **`/banding` masih `force-dynamic`.** ~~Halaman ini memang membaca
  `searchParams.slug`, tapi canonical-nya selalu `/banding` — kombinasi device
  tidak pernah jadi URL yang diindeks. Kandidat kuat untuk dijadikan statis
  dengan pembacaan `searchParams` di client, dikerjakan di Fase 2 bersama
  halaman perbandingan statis.~~
  **✅ Selesai di Fase 2 §6.1.** `/banding` tetap `force-dynamic` (itu memang
  sifatnya sebagai alat interaktif) tapi sekarang `noindex`. Kombinasi device
  yang layak diindeks mendapat URL statis sendiri di `/banding/[pair]`.

**Skrip audit yang dibuat** (bisa dijalankan ulang kapan saja terhadap server
yang hidup):

- `scripts/qa/audit_og.sh` — cek setiap device punya OG image PNG unik.
- `scripts/qa/audit_jsonld.sh` — cek Product/BreadcrumbList, `image` absolut,
  tidak ada `offers` ilegal.

---

## 5. Fase 1 — Schema Harga & Hub Merek

**Durasi:** 2–3 minggu
**Tujuan:** menambahkan dimensi harga (pembeda utama vs GSMArena) dan halaman merek yang bisa di-ranking

### 5.1 Schema Migration

```prisma
model Device {
  // ... field existing ...

  // Harga — inti wedge Indonesia
  priceIdr        Int?      // harga terendah dalam Rupiah
  priceMaxIdr     Int?      // harga tertinggi (opsional, untuk rentang varian)
  priceUpdatedAt  DateTime?
  priceSource     String?   // "manual" | "shopee" | "tokopedia" | "official"
  priceSourceUrl  String?

  // Popularitas internal
  views           Int       @default(0)
  viewsUpdatedAt  DateTime?

  // Rating
  ratingAvg       Float?
  ratingCount     Int       @default(0)

  @@index([priceIdr])
  @@index([views])
}
```

**Kenapa `priceIdr` masuk di Fase 1, bukan Fase 0:**
Fase 0 harus fokus pada membersihkan data dan membuka indexability — dua hal yang blocking.
Menambahkan harga di Fase 0 berarti harus mengisi harga untuk semua device sekaligus,
yang akan memperlambat fase kritis. Di Fase 1, harga diisi hanya untuk ~40 device published,
jumlah yang realistis untuk riset manual.

### 5.2 Sumber Harga

**Rekomendasi: mulai manual, jangan langsung scraping marketplace.**

| Pendekatan | Kelebihan | Kekurangan | Rekomendasi |
|---|---|---|---|
| Input manual via admin | Akurat, legal, cepat mulai | Tidak skalabel | ✅ **Mulai di sini** |
| Scraping Shopee/Tokopedia | Otomatis, update harian | ToS berisiko, anti-bot agresif, data kotor | ⏳ Fase 4 |
| API resmi marketplace | Legal, stabil | Butuh approval partner, mahal | ⏳ Fase 4 |
| Scraping situs harga HP ID | Data sudah terstruktur | Perlu cek ToS per situs | ⚠️ Evaluasi |

Untuk 40 device, input manual 15–30 menit per device sekali di awal, lalu refresh
mingguan. Ini cukup untuk validasi apakah wedge harga benar-benar menarik traffic
sebelum investasi ke scraping.

**Tampilkan `priceUpdatedAt` di UI** — "Harga diperbarui 3 hari lalu". Ini membangun
kepercayaan dan membedakan dari situs yang harganya basi bertahun-tahun.

### 5.2.1 — Catatan Eksekusi: Sumber Harga & Kanonisasi

**Status: ✅ SELESAI (kode), ⏳ data harga belum masuk (butuh re-scrape)**

Rencana di atas mengasumsikan harga diinput manual. Yang dikerjakan justru
memanfaatkan harga yang SUDAH ada di phonedb.net — tapi dengan dua koreksi
yang keduanya muncul dari data nyata, bukan dari asumsi.

**Temuan 1 — harga tersimpan tanpa mata uang (rugi ~300x).**

Di HTML phonedb.net, baris `Price` hanya berisi angka (`1949`), sedangkan kode
mata uangnya berada di `<tr>` **berikutnya** (`GBP`) dengan sel label kosong.
Karena `parse_specs()` / `parseSpecTable()` menyimpan pasangan label→nilai per
baris, baris mata uang itu selalu dibuang. Akibatnya 1949 GBP dan 1949 IDR
tersimpan identik — dan bila langsung dikonversi, muncul harga yang salah
tanpa terlihat salah (~25% device terdampak).

Perbaikan (`fd690a5`):
- `parse_price()` (Python) + `parsePrice()` (TS) memindai baris `Price` lalu
  mencari kode ISO-4217 di maksimal 2 baris setelahnya; bentuk inline
  (`200 USD`) juga dikenali.
- Schema: `priceAmount`, `priceCurrency`, `priceSource` + index mata uang.
- `priceIdr` **sengaja tetap null**. Sumbernya RRP negara pertama terbit
  (GBP/CAD/JPY/INR). Konversi dilakukan terpisah dengan kurs yang tercatat
  agar bisa diaudit — prinsip yang sama dengan keputusan "jangan auto-convert".
- Device tanpa harga → `null`, bukan `0`.

Diverifikasi pada 4 halaman live: iPhone 16 Pro Max `1949 GBP`,
Galaxy S24 Ultra `2279.99 CAD`, Pixel 9 Pro XL `192900 JPY`,
Poco C71 `7499 INR` — 4/4 mata uang benar.

**Temuan 2 — tiga bug kanonisasi yang merusak URL & pencarian.**

Audit 122 model di DB menemukan canonical yang tidak bisa dicari orang
(`91935ec`):

| Bug | Gejala | Perbaikan |
|---|---|---|
| F2a | `OnePlus 12` → `12` (URL `/hp/12`) | Buang prefix merek hanya bila sisa nama masih punya kata bermakna; jaring pengaman mengembalikan merek jika canonical cuma angka/kode |
| F2b | `Nothing Phone (2)` → `Phone` (tabrakan dengan Phone (1)/(2a)) | Nomor generasi (`2`, `2a`) dan tahun (`2024`) dipertahankan; hanya nama kode pabrik ≥2 kata (`Rosella`) yang dibuang |
| F2c | `Poco C71 4G Top Edition` → `Poco C71 4G Top` | `Top`/`Premium`/`Standard`/`Plus` ditarik ke varian saat potong di `Edition` |

Ditambah 13 regression test. Suite penuh: **210 test hijau**.

**Yang masih terbuka di Fase 1:** `priceAmount`/`priceCurrency` masih 0 dari
122 baris — kolomnya ada, tapi perlu re-scrape agar terisi. Acceptance
criteria `priceIdr` terisi belum terpenuhi dan **tidak boleh** dipaksa dengan
konversi langsung; butuh tabel `FxRate` + sumber harga lokal (F4b).

#### 5.2.2 — Catatan Eksekusi: Tabel `FxRate` (Task 1, 25 Des 2026)

**Status: ✅ SELESAI** — kurs ter-audit tersedia; harga final tetap manual.

Tabel `FxRate` (`code` PK, `rate_to_idr`, `source`, `fetched_at`) sekarang ada
dan terisi **21 mata uang**. Fetcher `scripts/fetch_fx.ts` memakai
`open.er-api.com` karena satu panggilan mengembalikan semua mata uang yang
dibutuhkan — `frankfurter` tidak punya TWD/PEN/SAR/RUB/CLP/VND, padahal TWD
dan PEN ada di data kita.

**Arah konversi adalah bagian paling berbahaya di sini.** API berbasis IDR
mengembalikan `rates.USD = 0.0000542`, artinya **1 IDR = 0.0000542 USD** —
kebalikan dari yang dibutuhkan. Membacanya apa adanya menghasilkan harga
Rp 0,00005, kesalahan yang persis sekelas dengan bug "harga tanpa mata uang"
yang jadi alasan seluruh modul harga ini ada. Karena itu
`parseErApiResponse()` **menolak** jawaban yang `base_code`-nya bukan `IDR`
dan membalik angkanya secara eksplisit; script tidak pernah membalik sendiri.

| Berkas | Isi |
|---|---|
| `src/lib/fx.ts` | murni: `FX_STALE_DAYS` (7 hari), `fxAgeDays`, `convertRefWithFx`, `fxAvailability`, `parseErApiResponse` |
| `src/lib/fx-db.ts` | `loadFxRates`, `saveFxRates` — menerima `client` Prisma, tanpa `server-only` agar bisa dipakai `tsx` |
| `scripts/fetch_fx.ts` | `npm run fx:fetch` / `fx:check` (`--dry-run`), `--from-file` untuk tanpa jaringan |
| `tests/fx.test.ts` | 22 test: arah konversi, basis salah, kurs basi, mata uang hilang |

**Kurs basi tidak dipakai.** `FX_STALE_DAYS = 7` membuat konversi memakai kurs
lebih tua dari seminggu menjadi `null`. Lebih baik tidak menampilkan angka
Rupiah sama sekali daripada menampilkan angka dari kurs yang sudah bergerak.

**Hint konversi di admin, bukan auto-isi.** Kolom harga di `/admin` menampilkan
`≈ Rp 42.833.333` sebagai tombol untuk mengisi input — diklik, bukan disimpan
otomatis. Tiga keadaan dibedakan supaya admin tahu harus berbuat apa:
`ok` (klik untuk isi), `stale` (kurs tua, tunggu fetcher), `missing` (mata
uang belum pernah diambil, isi manual). Angka konversi **tidak pernah** masuk
DB tanpa persetujuan manusia: RRP negara pertama terbit ≠ harga ritel
Indonesia, dan `priceSource` harus tetap mencatat `manual`.

### 5.3 Hub Merek

Buat rute baru `src/app/(site)/merek/[slug]/page.tsx`:

- Header merek + logo + jumlah device
- Grid device merek tersebut
- Metadata unik: `"HP Xiaomi Terbaru 2026 — Daftar Lengkap Spesifikasi & Harga"`
- JSON-LD `CollectionPage` + `BreadcrumbList`
- Internal link: merek → device → banding

**Kenapa ini penting:** `/katalog?brand=xiaomi` tidak bisa di-ranking sebagai halaman merek.
Query `"hp xiaomi terbaru"` adalah query bervolume tinggi yang saat ini tidak ditargetkan
sama sekali. Dengan 20 merek → 20 halaman baru yang masing-masing menargetkan query nyata.

Ubah `/merek` (daftar) agar mengarah ke `/merek/[slug]`, bukan `/katalog?brand=`.

### 5.4 Pencarian Fuzzy

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX device_model_trgm_idx ON "Device" USING GIN (model gin_trgm_ops);
```

Ganti pencarian `ILIKE %q%` di `/api/search/suggest` dan `/katalog` dengan
similarity search. Ini memperbaiki kasus typo yang sekarang gagal total
("ipone 16" tidak menemukan apa pun).

### 5.5 Skala Dataset

Target: **~40 published → 150–200 published** device modern (2022+).

Fokus merek yang benar-benar dicari di Indonesia:
`Xiaomi, Samsung, Oppo, Vivo, Realme, Apple, Infinix, Tecno, Asus, OnePlus, Google, Nothing`

**Aturan kualitas:** jangan tambah device baru sebelum `batteryCapacity`, `ram`, `storage`,
`chipset`, `displaySize`, dan `priceIdr` semuanya terisi. Satu device tidak lengkap = satu
halaman tipis.

**Acceptance criteria Fase 1:**
- [ ] Migration jalan, `priceIdr` + `views` + rating ada di schema
- [ ] Semua device published punya `priceIdr` dan `priceUpdatedAt`
- [ ] `/merek/[slug]` ada untuk 20 merek, masing-masing punya metadata unik
- [ ] Sort by harga berfungsi di katalog (dan copy "harga" akhirnya jujur)
- [ ] `pg_trgm` aktif, pencarian tahan typo
- [ ] 150+ device published dengan data lengkap
- [ ] Sitemap mencakup semua URL baru

---

## 6. Fase 2 — Halaman Perbandingan & Facet Landing

**Durasi:** 3 minggu
**Tujuan:** menangkap long-tail query komparatif dan query berbasis kebutuhan

### 6.1 Halaman Perbandingan Statis

**Status: ✅ SELESAI (6.1 saja — 6.2–6.4 belum)**

**Sekarang:** `/banding?slug=a&slug=b&slug=c` — satu halaman, query string, tidak bisa di-ranking.

**Target:** `/banding/[pair]/page.tsx` dengan slug seperti `xiaomi-redmi-note-13-pro-vs-poco-x6-pro`.

**Penting — jangan generate semua kombinasi.** 200 device = 19.900 pasangan.
Membuat semuanya = ribuan halaman thin content yang bisa memicu penalti.

**Batasi ke 200–500 pasangan** yang dipilih berdasarkan:
1. Pasangan dalam merek yang sama (paling banyak dicari: "redmi note 13 vs redmi note 14")
2. Pasangan lintas merek di rentang harga yang sama (paling relevan untuk pembeli)
3. Pasangan yang sudah sering dibuka via `/banding` (butuh tracking `views` dari Fase 1)

**Isi halaman perbandingan** (harus lebih dari sekadar tabel):
- Tabel spesifikasi berdampingan (sudah ada di `/banding`)
- **Ringkasan perbedaan dalam kalimat** — "Redmi Note 13 Pro unggul di kamera (200MP vs 64MP),
  Poco X6 Pro unggul di chipset (Dimensity 8300 vs Helio G99 Ultra)"
- **Verdict berbasis harga** — "Di harga Rp 3.2 juta, Poco X6 Pro memberi performa lebih baik"
- Link ke halaman detail masing-masing
- JSON-LD `BreadcrumbList` + `Product` untuk kedua device

**Halaman `/banding` yang sekarang** tetap dipertahankan sebagai tool interaktif,
tapi tambahkan `noindex` karena isinya dinamis per query.

#### Yang benar-benar dibangun (6.1)

| Artefak | Isi |
|---|---|
| `src/lib/compare-pair.ts` | Logika murni: 30 field, pengelompokan, hitungan selisih, kalimat verdict, ambang indexability |
| `src/lib/compare-data.ts` | Query Prisma + resolusi slug (termasuk `-vs-` di dalam slug perangkat) |
| `src/app/(site)/banding/[pair]/page.tsx` | Halaman statis: SSG, JSON-LD, internal link, redirect kanonis |
| `src/app/(site)/banding/page.tsx` | Tool interaktif, sekarang `noindex` |
| `src/app/sitemap.ts` | +313 URL pasangan, dari fungsi yang sama dengan `generateStaticParams` |
| `src/app/(site)/perangkat/[slug]/page.tsx` | Section "Bandingkan dengan" (4 pasangan paling relevan) |
| `scripts/qa/audit_compare.sh` | Audit 6 pemeriksaan terhadap server hidup |
| `tests/compare-pair.test.ts` | 35 test |

**Hasil terukur (dataset sekarang, 26 device published):**
- Pasangan lolos ambang: **313** (82 sesama merek, 231 lintas merek) — di bawah plafon 400
- Ditolak: **12** pasangan, semuanya nyaris identik (0–3 selisih) — varian regional Xiaomi
- Build: 313 halaman SSG, seluruhnya 200
- Audit: 6/6 lolos

**Ambang yang dipakai** (terverifikasi terhadap data, bukan tebakan):
- Sesama merek: minimal **4** field berbeda
- Lintas merek: minimal **6** field berbeda
- Plafon **400** halaman; pasangan sesama merek diprioritaskan saat memotong

**Koreksi terhadap rencana awal di atas:**
1. **"Verdict berbasis harga" tidak bisa dikerjakan.** Schema belum punya field harga
   (itu Fase 1). Verdict sekarang berbasis spesifikasi. Menambah kalimat harga
   tanpa data harga = mengarang, dan itu pelanggaran structured data.
2. **"Rentang harga yang sama" tidak bisa dipakai** sebagai kriteria pemilihan
   pasangan, alasan sama. Penggantinya: jarak tahun rilis + kedekatan jumlah
   perbedaan terhadap titik ideal (`pairRelevance`) — ini juga yang membuat
   internal link memilih kompetitor sekelas, bukan HP murah.
3. **Kriteria #3 (pasangan yang sering dibuka) belum aktif** karena tracking
   `views` baru ada di Fase 1. Sekarang daftar ditentukan murni dari isi.
4. **Sitemap bertingkat (§6.4) belum dikerjakan.** 345 URL masih di bawah ambang
   ~500, dan satu sitemap masih valid. Akan dipecah saat facet landing menambah URL.

**Catatan implementasi yang tidak terlihat dari daftar fitur:**
- Slug pasangan **kanonis** (slug perangkat diurutkan menaik), dan `b-vs-a`
  di-redirect 307 ke `a-vs-b`. Tanpa ini setiap pasangan punya dua URL.
- `x-vs-x` → 404, bukan halaman perbandingan diri sendiri.
- Slug perangkat boleh mengandung `-vs-`, jadi pemisah dicoba di setiap posisi
  lalu diverifikasi ke database (bukan diasumsikan satu posisi).
- Pasangan di bawah ambang **tetap bisa dibuka** (tautan pengguna tidak boleh
  mati) tapi `noindex` — bukan 404, karena taat link lebih penting daripada
  kesempurnaan indeks.

### 6.2 Facet Landing Pages

Halaman statis yang menjawab query kebutuhan, bukan query nama produk.

**Status: ✅ SELESAI** — 12 facet dibangun (8 Fase 2 + 4 ember harga dari Task 6), semuanya prerendered saat build.

| Rute | Judul | Perangkat |
|---|---|---|
| `/hp/5g` | HP 5G Terbaik 2026 — Daftar Lengkap & Spesifikasi | 14 |
| `/hp/nfc` | HP dengan NFC Terbaik — Daftar & Spesifikasi | 14 |
| `/hp/ram-8gb` | HP RAM 8GB Terbaik — Daftar & Spesifikasi | 15 |
| `/hp/storage-256gb` | HP Storage 256GB Terbaik — Daftar & Spesifikasi | 12 |
| `/hp/baterai-6000mah` | HP Baterai 6000mAh Terbaik — Daftar & Spesifikasi | 8 |
| `/hp/kamera-terbaik` | HP Kamera Terbaik 2026 — Daftar & Spesifikasi | — |
| `/hp/gaming` | HP Gaming Terbaik — Daftar & Spesifikasi | 15 |
| `/hp/layar-besar` | HP Layar Besar 6.7 Inci ke Atas — Daftar & Spesifikasi | 21 |

Angka di atas adalah hasil query nyata terhadap 26 device `published`, bukan estimasi.

#### Keputusan awal: facet harga tidak dibangun (sudah dibalik)

Rencana awal memuat `/hp/harga-di-bawah-3-juta`. Facet itu **sempat tidak
dibangun** karena `Device.priceIdr` masih **0 baris terisi** (Fase 1 belum
mengisi harga). Halaman "HP di bawah 3 juta" tanpa data harga hanya bisa diisi
tebakan — melanggar aturan yang sama yang membuat §6.1 membatalkan verdict
berbasis harga. Penggantinya waktu itu `/hp/layar-besar`, yang datanya lengkap.

**Dibalik di Task 6.** `priceIdr` sekarang terisi (6 dari 13 device published
punya harga Rupiah), jadi facet harga masuk registry — tapi **bukan** dengan
ambang 3 juta yang ditulis tangan. Ambangnya di-*generate* dari `PRICE_BUCKETS`
di `src/lib/price.ts`, sumber yang sama yang dipakai filter `/katalog?price=`:

| Rute | Ember | Perangkat |
|---|---|---|
| `/hp/harga-di-bawah-2-juta` | `lt2` (`< 2 jt`) | 1 |
| `/hp/harga-2-4-juta` | `2to4` (`2–4 jt`) | 2 |
| `/hp/harga-4-7-juta` | `4to7` (`4–7 jt`) | 0 |
| `/hp/harga-di-atas-7-juta` | `gt7` (`> 7 jt`) | 3 |

Predikatnya memanggil `priceBucketOf(d.priceIdr) === bucket.key` — tidak ada
ambang yang ditulis ulang di `facets.ts`. Konsekuensinya `priceBucketOf(null)`
= `null`, jadi perangkat tanpa harga tidak pernah lolos ke halaman harga mana
pun; itu diuji eksplisit (`facet harga tidak pernah meloloskan perangkat tanpa
harga`).

Ember `4to7` kosong untuk dataset sekarang (Rp 4–7 juta belum ada isinya) dan
tetap dikembalikan 200 dengan penjelasan jujur — aturan "facet kosong tidak
404" berlaku sama untuk facet harga.

#### Yang benar-benar dibangun (6.2)

| File | Isi |
|---|---|
| `src/lib/facets.ts` | Registry 12 facet (8 Fase 2 + 4 ember harga): title, heading, description, intro 2 paragraf, 3 kriteria, 3 FAQ, predikat `match`, `sort`, `related` |
| `src/lib/facet-data.ts` | Akses Prisma: `getFacetDevices`, `getFacetPageData`, `getFacetCounts`, `getFacetsForBrand`, `getLastUpdated` |
| `src/app/(site)/hp/page.tsx` | Indeks `/hp` — hub yang menautkan seluruh facet dengan jumlah nyata |
| `src/app/(site)/hp/[facet]/page.tsx` | Facet landing: intro, kriteria, grid, FAQ, facet terkait |
| `src/app/(site)/hp/page.module.css` | Style bersama indeks + facet |

**Satu definisi ambang.** Predikat `match` adalah satu-satunya sumber kebenaran.
Halaman tidak menulis `where` Prisma sendiri dan test menguji predikat yang sama
yang dijalankan halaman — jadi kalimat "RAM minimal 8 GB" dan filter `ram >= 8`
tidak mungkin menyimpang.

**JSON-LD per halaman facet:** `BreadcrumbList` + `FAQPage` + `ItemList`.
FAQPage membuat pertanyaan tampil sebagai rich result; ItemList menghubungkan
daftar ke halaman perangkat.

**Facet kosong tidak 404.** Facet yang sah tapi belum punya perangkat
mengembalikan 200 dengan penjelasan jujur, bukan 404 — 404 untuk halaman sah
merusak tautan internal dan membuang URL yang sudah diumumkan sitemap.

### 6.3 Internal Linking

**Status: ✅ SELESAI**

| Dari | Ke | Implementasi |
|---|---|---|
| Detail perangkat | 3–5 perbandingan sekelas | `getPairsForDevice` → section "Bandingkan dengan" (sudah ada di 6.1) |
| Facet | Facet terkait | `relatedFacets()` — hanya facet yang **berisi** yang ditautkan |
| Hub merek | Facet relevan | `getFacetsForBrand()` → section "berdasarkan kebutuhan" |
| Footer situs | `/hp`, `/hp/5g`, `/hp/nfc` | Menggantikan `/katalog?has5g=1` dan `?hasNfc=1` yang tidak bisa diindeks |
| Breadcrumb | Konsisten | Beranda / Panduan HP / {facet} di semua halaman facet |

**Tautan ke facet kosong dibuang di sumbernya, bukan di halaman.** `relatedFacets`
dan `getFacetsForBrand` memfilter facet tanpa isi. Tautan yang menjanjikan
"HP 5G Xiaomi" lalu memberi daftar kosong lebih buruk daripada tidak ada tautan.

**Perbaikan indexability:** footer sebelumnya menaut ke `/katalog?has5g=1` —
halaman hasil query string yang tidak punya URL kanonis dan tidak bisa
diperingkat. Sekarang menunjuk ke `/hp/5g`, halaman statis dengan konten asli.

### 6.4 Sitemap Bertingkat

**Status: ✅ SELESAI** — `src/app/sitemap.ts` dihapus, diganti index + 5 anak.

```
/sitemap.xml              → index (menunjuk 5 anak)
/sitemap-pages.xml        → 8 URL statis
/sitemap-devices.xml      → 26 URL perangkat published
/sitemap-brands.xml       → 10 URL merek (yang punya perangkat published)
/sitemap-compare.xml      → 313 URL perbandingan (hanya yang lolos ambang)
/sitemap-facets.xml       → 9 URL (indeks /hp + 8 facet)
```

| File | Isi |
|---|---|
| `src/lib/sitemap-xml.ts` | `buildUrlset`, `buildSitemapIndex`, `xmlResponse` — escape XML di satu tempat |
| `src/lib/sitemap-data.ts` | `lastDataUpdate`, `STATIC_PAGE_ROUTES` |
| `src/app/sitemap.xml/route.ts` | Index |
| `src/app/sitemap-{pages,devices,brands,compare,facets}.xml/route.ts` | Lima anak |

**`lastmod` akurat, bukan waktu build.** Keempat sitemap data memakai
`MAX(updatedAt)` dari tabel `Device`. Memakai `new Date()` akan membuat `lastmod`
selalu "hari ini", yang membuat Google berhenti mempercayainya.

**Escape XML terpusat.** `&` di URL query string merusak seluruh dokumen bila
tidak di-escape — kegagalan yang tidak terlihat di browser karena XML rusak tetap
tampil sebagai teks. Diuji di `tests/sitemap-xml.test.ts`.

**Sitemap hanya memuat URL yang boleh diindeks.** `/banding` (alat interaktif,
`noindex`) tidak masuk; halaman perbandingan tipis (`noindex`) tidak masuk
`sitemap-compare.xml`. Mengumumkan URL `noindex` adalah sinyal yang saling
bertentangan.

**Acceptance criteria Fase 2:**
- [x] 200–500 halaman perbandingan statis, masing-masing punya ringkasan teks asli — **313 halaman**
- [x] 8 facet landing page dengan konten asli + FAQ JSON-LD
- [x] `/banding` interaktif tetap jalan tapi `noindex`
- [x] Sitemap bertingkat, semua URL terdaftar — **index + 5 anak, 366 URL**
- [x] Tidak ada halaman perbandingan yang isinya hanya tabel tanpa teks

**Verifikasi Fase 2 (2026-12-24):**
- `npx vitest run` → **159 test pass** (9 file), termasuk `tests/facets.test.ts` (24 test) dan `tests/sitemap-xml.test.ts` (9 test)
- `npm run build` → sukses, 8 facet + 313 pair prerendered
- Runtime `next start`: `/hp` 200, `/hp/5g` 200, `/hp/harga-di-bawah-3-juta` 404, `/merek/xiaomi` 200
- `/hp/5g` memuat `FAQPage` + `BreadcrumbList` + `ItemList`, canonical benar, `robots: index, follow`
- `/banding` → `robots: noindex, follow`
- Sitemap: pages 8, devices 26, brands 10, compare 313, facets 9

---

## 7. Fase 3 — Konten Editorial & Review

**Durasi:** 4–6 minggu
**Tujuan:** membangun sinyal freshness dan kedalaman yang tidak dimiliki agregator

**Prasyarat:** Fase 2 sudah menghasilkan traffic. Jangan mulai Fase 3 di situs tanpa pengunjung.

### 7.1 Model `Article`

```prisma
model Article {
  id          String   @id @default(cuid())
  slug        String   @unique
  title       String
  excerpt     String
  body        String   @db.Text   // MDX atau markdown
  coverUrl    String?
  category    String   // news | rumor | guide | review
  publishedAt DateTime @default(now())
  updatedAt   DateTime @updatedAt
  author      String
  deviceId    String?  // relasi opsional ke device
  @@index([category, publishedAt])
}
```

Rute: `/artikel/[slug]`, `/artikel` (index), `/artikel/kategori/[cat]`.

JSON-LD: `Article` / `NewsArticle` dengan `datePublished`, `dateModified`, `author`.

### 7.2 Model `Review`

```prisma
model Review {
  id            String   @id @default(cuid())
  deviceId      String   @unique
  device        Device   @relation(fields: [deviceId], references: [id], onDelete: Cascade)
  scoreDesign   Float
  scoreDisplay  Float
  scorePerf     Float
  scoreCamera   Float
  scoreBattery  Float
  scoreSoftware Float
  scoreOverall  Float
  pros          String[]
  cons          String[]
  verdict       String   @db.Text
  reviewedAt    DateTime @default(now())
}
```

JSON-LD `Review` dengan `reviewRating` — ini yang memunculkan bintang di hasil pencarian
dan secara signifikan meningkatkan CTR.

### 7.3 Benchmark Baterai

Halaman `/benchmark/baterai` dengan data pengujian nyata (screen-on time, charging time).
Ini konten orisinal yang **tidak bisa** direplikasi agregator — dan justru itu nilainya.

### 7.4 Distribusi

- RSS feed `/feed.xml`
- Newsletter (opsional, butuh layanan pihak ketiga)
- Auto-post ke sosial saat artikel baru

**Acceptance criteria Fase 3:**
- [ ] Model `Article` + `Review` ada dan ter-migrate
- [ ] Minimal 20 artikel published
- [ ] Minimal 15 review dengan skor terstruktur + JSON-LD valid
- [ ] Halaman benchmark baterai dengan data asli
- [ ] RSS feed valid

---

## 8. Fase 4 — Monetisasi & Skala

**Durasi:** berkelanjutan
**Prasyarat:** traffic stabil dari Fase 2–3

### 8.1 Agregasi Harga Marketplace

Saat ini baru di tahap ini scraping marketplace dipertimbangkan, karena:
- Butuh traffic dulu untuk punya leverage negosiasi affiliate
- Anti-bot Shopee/Tokopedia butuh investasi teknis signifikan
- ToS harus direview sebelum implementasi

Pendekatan: mulai dari **API affiliate resmi** (Shopee Affiliate, Tokopedia Affiliate)
bukan scraping langsung.

### 8.2 Affiliate Links

Tombol "Beli di Shopee" / "Beli di Tokopedia" dengan tracking affiliate.
Wajib: disclosure yang jelas ("SmartSpec mendapat komisi dari pembelian via link ini").

### 8.3 Public API

API publik berbayar untuk data spesifikasi:
- Free tier: 100 request/hari
- Paid tier: rate limit lebih tinggi + bulk endpoint
- Butuh: API key management, rate limiting, usage tracking, dokumentasi

### 8.4 Skala Dataset

Target akhir: **1.000–2.000 device** modern, semua dengan data lengkap + harga.
Butuh pipeline scraping yang lebih matang + validasi otomatis.

**Acceptance criteria Fase 4:**
- [ ] Integrasi API affiliate resmi berjalan untuk minimal 1 marketplace
- [ ] Setiap halaman device published menampilkan harga + tombol beli
- [ ] Disclosure affiliate tampil jelas di dekat setiap link komisi
- [ ] Public API punya API key, rate limit, dan dokumentasi
- [ ] 1.000+ device published dengan data lengkap + harga
- [ ] `priceUpdatedAt` tidak lebih lama dari 7 hari untuk semua device published

---

## 9. Yang Secara Sadar TIDAK Dilakukan

Daftar ini sama pentingnya dengan daftar yang dikerjakan.

| ❌ Jangan | Alasan |
|---|---|
| Menyerang head term ("iPhone 16 specs") | Gap otoritas domain 25 tahun, tidak bisa dimenangkan |
| Generate 19.900 halaman perbandingan | Thin content massal → penalti |
| Bangun fitur user (komentar, rating user) sebelum ada traffic | Membangun untuk pengguna yang belum ada |
| Rewrite / ganti framework | Stack sudah benar; masalahnya eksekusi, bukan teknologi |
| Mulai Fase 3 sebelum Fase 2 | Konten editorial di situs tanpa pengunjung = nol |
| Scraping marketplace di Fase 1 | ToS berisiko, anti-bot, data kotor — belum waktunya |
| Tambah device tanpa data lengkap | Setiap device tidak lengkap = satu halaman tipis |
| Sertakan `offers` di JSON-LD sebelum ada harga nyata | Harga palsu = pelanggaran structured data |
| Biarkan 61 device vintage tetap published | Menarik situs ke arah "museum ponsel", bukan "panduan beli" |

---

## 10. Metrik Keberhasilan

### Fase 0 (setelah 2 minggu)
- Halaman terindeks Google: **0 → 40+**
- Sitemap terbaca di Search Console: **ya**
- Lighthouse SEO: **≥ 95**
- Device published dengan data lengkap: **100%**

### Fase 1 (setelah 6 minggu)
- Halaman terindeks: **40 → 200+**
- Impression harian di Search Console: **> 100**
- Query unik yang menghasilkan impression: **> 50**
- Device published: **150+**, semua dengan harga

### Fase 2 (setelah 12 minggu)
- Halaman terindeks: **200 → 600+**
- Klik harian organik: **> 50**
- Halaman perbandingan yang dapat impression: **> 30**
- Facet page yang ranking di 3 halaman pertama: **> 3**

### Fase 3 (setelah 24 minggu)
- Klik harian organik: **> 300**
- Review dengan bintang di SERP: **> 10**
- Backlink domain unik: **> 20**

---

## 11. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Dataset menyusut drastis setelah karantina | Situs tampak kosong | Transparan: fokus kualitas, tambah device baru cepat di Fase 1 |
| Data harga cepat basi | Kepercayaan turun | Tampilkan `priceUpdatedAt`, refresh mingguan, jangan klaim "real-time" |
| Google tidak mengindeks dalam 2 minggu | Frustrasi, godaan untuk spam | Submit sitemap manual, cek Coverage report, jangan panik — indexing butuh 2–8 minggu |
| Scraping phonedb.net diblokir | Pipeline data berhenti | Sudah ada CA pinning (`phonedb-ca.ts`), tapi siapkan sumber cadangan |
| Thin content dari halaman perbandingan | Penalti algoritmik | Wajib ada ringkasan teks asli per halaman, batasi 200–500 pasangan |
| Sumber harga manual tidak skalabel | Bottleneck di Fase 4 | Wajar — validasi dulu apakah wedge harga menghasilkan traffic |

---

## 12. Urutan Eksekusi Ringkas

```
Fase 0A  Karantina data + visibility field        3–4 hari   ← MULAI DI SINI
Fase 0B  Sitemap, robots, metadata, JSON-LD, ISR  3–4 hari
─────────────────────────────────────────────────────────
Fase 1   Schema harga + hub merek + pg_trgm       2–3 minggu
Fase 2   Halaman banding + facet landing          3 minggu
Fase 3   Artikel + review + benchmark             4–6 minggu
Fase 4   Affiliate + API + skala 1000+            berkelanjutan
```

**Total sampai traffic organik bermakna: ~3 bulan.**
**Total sampai monetisasi: ~6 bulan.**

---

### 12A — Penggabungan Varian (25 Desember 2026)

**Status: ✅ SELESAI.** Menjawab §13 poin 3 (keputusan yang dulu masih terbuka).

**Masalah:** satu nama kanonik seperti "Redmi A7 Pro 4G" menaungi 7 baris
`Device` (SKU wilayah × storage) yang semuanya `published` dan tidak saling
terhubung. Katalog menampilkan 7 kartu berjudul sama → terbaca seperti "data
belum di-merge". Kolom `variantOfId` sudah ada di schema tetapi 0 baris terisi.

**Keputusan:** merge jadi **satu halaman induk** dengan pemilih varian. Induk
`published` + slug kanonik (`/perangkat/xiaomi-redmi-a7-pro-4g`), 6 varian lain
`draft` + `variantOfId` menunjuk induk. Halaman varian tidak punya URL publik;
spesifikasinya dipilih lewat tab di halaman induk.

**Aturan yang diterapkan** (`src/lib/variant-group.ts`, murni + 18 test):

| Aspek | Aturan |
|---|---|
| Kunci grup | `brandId + canonicalName + year` (`variantGroupKey`) |
| Status varian | `archived` tidak pernah digabung |
| Pemilih induk | skor kelengkapan tertinggi → `phonedbId` terkecil → slug |
| Induk yang sudah ada | dihormati selama skornya setara (mencegah URL berpindah) |
| Slug induk | dinormalkan ke slug kanonik; slug lama masuk `slugHistory` |
| Urutan varian | storage kecil → besar |

**File baru:**
- `src/lib/variant-group.ts` — logika keputusan (murni, tanpa DB)
- `src/lib/variant-apply.ts` — `syncVariantGroup(client, deviceId)` idempoten;
  satu sumber untuk importer web, importer CLI, dan script backfill
- `scripts/group_variants.ts` — backfill seluruh dataset (`--dry-run` default
  aman; laporan CSV di `scripts/qa/`)
- `src/app/(site)/perangkat/[slug]/VariantTabs.tsx` + `.module.css` — pemilih
  varian (tab). Panel non-aktif hanya `hidden`, id section diberi prefix
  `v-<slug>-` supaya anchor sidebar tidak bentrok antar panel.
- `src/lib/katalog-filter.ts` — predikat filter katalog yang cocok ke varian

**File diubah:** `prisma/schema.prisma` (`slugHistory`), `phonedb-import.ts`
(`importAndGroupDevice`), `scripts/phonedb_import.ts`, `scrape-jobs.ts`,
`admin/actions.ts`, `katalog/page.tsx`, `perangkat/[slug]/page.tsx`.

**Efek yang perlu diketahui:**
- Device `draft` → **redirect 308** ke halaman induk (bukan 404) supaya URL yang
  dulu terbit tidak hilang dari indeks.
- Slug lama induk → redirect via `slugHistory`.
- `/katalog` kini 4 kartu (bukan 10). Kartu induk menampilkan badge
  `7 varian · 64 GB – 128 GB`.
- Filter katalog (`?storage=128`) mencocokkan varian juga, karena baris induk
  hanya menyimpan storage 64 GB.
- `/sitemap-devices.xml` ikut menyusut: 4 URL.

**Verifikasi:** `tsc --noEmit` bersih · `vitest run` 262 test / 16 file ·
`next build` sukses · live cek: `/katalog?storage=128` → 1 perangkat, halaman
induk punya 7 tab, varian → 308 ke induk, slug lama → 308.

---

### 12B — Alur Harga (Fase 1 lanjutan: langkah 1–4)

**Status: ✅ SELESAI.** Melanjutkan §5.1–5.2 yang baru menyimpan
`priceAmount`/`priceCurrency` (0 baris `priceIdr`).

**Masalah:** `priceIdr` kosong di semua baris, admin hanya bisa mengisi satu
angka tanpa rentang, tidak ada filter/tampilan harga di katalog, dan `offers`
JSON-LD belum ada (halaman detail menyatakan "belum punya field harga").

**Yang dibangun:**

| # | Bagian | Isi |
|---|---|---|
| 1 | Schema + admin | kolom `priceMaxIdr`; sel harga jadi input rentang + tombol klik-untuk-edit; filter `Belum ada harga` / `Harga perlu diperbarui`; tampil `Acuan 149 EUR` + kesegaran; `bulkUpdatePricesAction` menyetel `priceSource='manual'` + `priceUpdatedAt=now()` |
| 2 | `src/lib/price.ts` | modul murni: `formatIdr`, `formatIdrRange`, `priceFreshness`, `convertRef`, `formatRefPrice`, `PRICE_BUCKETS`/`priceBucketOf`/`priceBucketWhere`, `offerPrice` |
| 3 | UI | badge harga di kartu `/katalog` (hanya bila `priceIdr` ada); sort `termurah`/`termahal` (`nulls: 'last'`); filter ember `<2jt` `2–4jt` `4–7jt` `>7jt`; baris harga di `/banding` + `priceVerdict()`; blok harga di hero `/perangkat/[slug]` |
| 4 | Guardrail JSON-LD | `Product/Offer` hanya bila `priceIdr > 0` **dan** `priceUpdatedAt` < 30 hari; `priceValidUntil` = verifikasi + 30 hari; tanpa itu `offers` tidak dikirim dan halaman menulis "Harga belum tersedia" |

**Aturan yang tidak boleh dilanggar:**

- **`convertRef()` mengembalikan `null` tanpa kurs.** Belum ada tabel `FxRate`;
  menyalin "1949 GBP" ke kolom Rupiah salah ~300x dan tidak terlihat salah di UI.
  Harga acuan tetap ditampilkan apa adanya (`13.999 INR`).
- **Sort harga wajib `nulls: 'last'`.** SQL menaruh NULL paling awal pada `asc`;
  tanpa itu seluruh halaman pertama "termurah" berisi perangkat tanpa harga.
- **`offers` tidak pernah berisi 0 atau harga basi.** `offerPrice()` adalah satu-
  satunya gerbang; halaman detail dan `/banding/[pair]` memakai fungsi yang sama.
- **Perangkat tanpa harga tidak pernah tampil "Rp 0".** Di kartu: barisnya tidak
  muncul. Di perbandingan: "Harga belum tersedia", dan `comparedCount` dihitung
  dari nilai mentah supaya harga kosong tidak dianggap sudah dibandingkan.
- **Filter ember harga tidak lewat `withVariantMatch`.** Harga yang tampil di
  kartu adalah milik baris published; menyaring lewat harga varian `draft` akan
  menampilkan kartu di luar ember yang dipilih.
- Klik nominal tersimpan = mulai mengedit (harga yang sudah terisi tidak punya
  input sama sekali tanpanya).

**File baru:** `src/lib/price.ts` (256 baris) · `tests/price.test.ts` (32 test) ·
`tests/compare-price.test.ts` (12 test).

**File diubah:** `prisma/schema.prisma` (`priceMaxIdr` + `prisma db push`),
`admin/page.tsx`, `admin/DeviceList.tsx`, `admin/actions.ts`,
`admin/admin.module.css`, `katalog/page.tsx` + `.module.css`,
`perangkat/[slug]/page.tsx` + `.module.css`, `banding/compare.ts`,
`banding/BandingClient.tsx` + `page.module.css`, `banding/[pair]/page.tsx`,
`lib/compare-pair.ts` (`priceIdr` field + `comparedCount` dari raw),
`lib/compare-data.ts` (select harga + normalisasi `Decimal → number`).

**Catatan status data:** 7 device published, `priceIdr` **0 baris terisi**
(sesuai §5.2.1 — RRP negara pertama terbit, mata uang campur: CNY 4, EUR 3,
INR 2, IDR 1, tanpa harga 1). Semua permukaan harga karena itu berada di jalur
"belum tersedia" sampai harga Rupiah diisi lewat admin.

**Verifikasi:** `tsc --noEmit` bersih · `vitest run` **310 test / 19 file** ·
`next build` sukses · live cek: `/katalog?sort=termurah` (nulls di belakang) ·
`/katalog?price=lt2` → 1 perangkat · dengan harga seed sementara: detail
mengeluarkan `"offers":{...,"price":6999000,"priceValidUntil":"2027-01-23"}`
dan hero menampilkan rentang; setelah harga dikosongkan `offers` hilang dan
halaman menulis "Harga belum tersedia". Harga seed sudah di-rollback ke keadaan
semula.

---

### 12C — Kanonisasi Nama & Harga Rupiah (Fase 1 lanjutan: langkah 5–6)

**Status: ✅ SELESAI (kanonisasi) · ⚠ SEBAGIAN (harga: 6/13).**

**Masalah yang ditemukan:** target "17 device published, isi harga 17/17"
ternyata tidak bisa dicapai, dan penyebabnya bukan data harga.

1. **"17 published" bukan 17 produk.** 8 baris adalah SKU region-spesifik yang
   seharusnya sudah jadi varian `draft`, tapi lolos jadi halaman publik:
   `Mi 15 Ultra … IN 512GB` (RRP India), `Poco C81 Pro … EU 256GB` (€149),
   `Redmi A7 4G … LATAM` (tanpa harga), 3 SKU Galaxy Z Fold7 (CN/HK/TW,
   Global, US), `Mi 15 5G Diamond CN`, `Mi Mix Flip 2 5G Diamond CN`.
   Untuk semua ini **tidak ada harga Rupiah resmi** — produknya tidak dijual
   di Indonesia. Mengonversi RRP asing = tepat yang dilarang §12B.
2. **`group_variants.ts` melaporkan "Grup varian: 9, baris akan diubah: 0"**
   padahal 8 baris seharusnya digabung. Akar masalah ada di `parseCanonical()`.

**Cacat `parseCanonical()` yang diperbaiki:**

| Cacat | Contoh nyata | Canonical lama (salah) | Sekarang |
|---|---|---|---|
| Kata edisi tak dikenal | `Mi 15 5G Diamond Limited Edition …` | `Mi 15 5G Diamond` | `Mi 15 5G` |
| Kata edisi tak dikenal | `Mi Mix Flip 2 5G Customized Edition …` | `…5G Customized` | `Mi Mix Flip 2 5G` |
| Frasa `Dual Satellite` | `Mi 15 Ultra 5G Dual Satellite Edition …` | `…5G Dual Satellite` | `Mi 15 Ultra 5G` |
| Kode pabrik di **depan** | `SM-F966B/DS Galaxy Z Fold7 5G …` | utuh | `Galaxy Z Fold7 5G` |
| Penanda carrier | `Galaxy Z Fold7 5G UW` | `…5G UW` | `Galaxy Z Fold7 5G` |

Aturan pemangkasan lama hanya memindai **ekor** nama, jadi kode SKU Samsung
yang menempel di awal tidak pernah tersentuh — itulah sebabnya tiga SKU
Galaxy Z Fold7 menghasilkan tiga canonical berbeda, tiga grup varian, dan
tiga URL publik untuk satu produk.

**Yang dibangun:**

| # | Bagian | Isi |
|---|---|---|
| 1 | `src/lib/canonical-name.ts` | `EDITION_INTENSIFIERS` + `diamond`/`customized`/`customised`/`satellite`/`dual`; `TRAILING_VARIANT_MARKERS` = `uw`; `stripLeadingFactoryCode()` |
| 2 | `tests/canonical.test.ts` | +4 test regresi (32 → 36), termasuk pengaman over-strip: `Touch Diamond`, `Phone (2)`, `iPhone 16 Pro Max`, `Galaxy S24 Ultra` tetap utuh |
| 3 | `scripts/backfill-canonical.ts` | 12 canonical dikoreksi; backup `scripts/qa/backup_canonical_2026-12-25.csv` |
| 4 | `scripts/group_variants.ts` | 8 grup / 8 baris diubah → published **17 → 13** |
| 5 | `scripts/qa/fill_prices_task2.ts` | isi `priceIdr` hanya untuk harga resmi ID yang terverifikasi |

**Aturan yang tidak boleh dilanggar (turunan §12B):**

- **Harga hanya dari sumber resmi Indonesia.** Konversi kurs tidak pernah
  menjadi `priceIdr` final; `convertRef()` tetap hanya untuk *acuan awal*.
- **Device tanpa harga resmi ID dibiarkan kosong.** Halaman menulis "Harga
  belum tersedia" dan `offers` tidak dikirim. Angka karangan lebih buruk
  daripada tidak ada angka.
- **`priceSource='manual'`** menandai baris terverifikasi manusia, sehingga
  importer berikutnya tahu baris mana yang tidak boleh ditimpa scraping.
- **Kode pabrik di awal nama harus dibuang sebelum grouping.** Tanpa itu
  satu produk menghasilkan beberapa URL publik (kanibalisasi SEO).

**Harga yang terisi (6/13, terverifikasi 25 Des 2026):**

| Device | Rentang | Sumber |
|---|---|---|
| Poco C81 Pro 4G | Rp 1.849.000 – 2.449.000 | mi.co.id via Kompas Tekno 4 Des 2026 |
| Redmi A7 Pro 4G | Rp 2.299.000 – 2.599.000 | mi.co.id via Kompas Tekno 4 Des 2026 |
| Redmi 17 5G | Rp 3.999.000 – 4.499.000 | mi.co.id via Kompas Tekno 4 Des 2026 |
| Mi 15 5G | Rp 11.999.000 – 12.999.000 | peluncuran ID Mar 2025 |
| Mi 15 Ultra 5G | Rp 16.999.000 – 19.999.000 | peluncuran ID Mar 2025 |
| Galaxy Z Fold7 5G | Rp 28.499.000 – 34.999.000 | Samsung Newsroom ID |

**7 device sengaja tanpa harga** (tidak dijual resmi di ID): Civi 5 Pro 5G,
Mi 15 Pro 5G, Mi 15S Pro 5G (CN-only), Poco C81 4G, Poco C81x 4G,
Redmi A7 4G, Mi Mix Flip 2 5G.

**Verifikasi:** `vitest run` **369 test / 24 file** hijau · `tsc --noEmit`
bersih · `next build` sukses · `scripts/qa/verify_task2_prices.ts` (6/6 offers,
0 nilai 0/negatif, sort benar) · curl: detail berharga mengeluarkan
`"@type":"Offer"…"price":2299000,"priceValidUntil":"2027-01-24"`; detail tanpa
harga → 0 `Offer` + teks "Harga belum tersedia"; `/katalog?sort=termurah`
Rp 1.849.000 → Rp 28.499.000; `sort=termahal` kebalikannya.

---

## 13. Keputusan yang Masih Terbuka

1. **Nasib 61 device vintage** — arsipkan total, atau pertahankan sebagai "ensiklopedia ponsel lama"
   dengan section terpisah (`/arsip/`)? Arsip terpisah bisa jadi konten unik, tapi butuh
   effort dan tidak mendukung wedge "panduan beli".
2. **Sumber harga** — manual dulu (rekomendasi), atau langsung coba API affiliate?
3. ~~**Nasib 47 device varian** — merge jadi satu halaman dengan pemilih varian,
   atau arsipkan sisanya dan pertahankan satu per model?~~
   **✅ Diputuskan 25 Desember 2026:** merge jadi satu halaman induk dengan
   pemilih varian (keputusan diambil saat penggabungan SKU Xiaomi). Lihat
   §12A di bawah.
4. **Domain & branding** — apakah akan tetap `SmartSpec`? Wedge Indonesia mungkin lebih kuat
   dengan nama yang jelas berbahasa Indonesia.

---

*Dokumen ini berdasarkan audit kode dan database pada 23 Desember 2026.
Angka-angka diverifikasi via query langsung ke PostgreSQL dan pembacaan source code.*
