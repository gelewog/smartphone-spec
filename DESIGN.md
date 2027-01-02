# SmartSpec — Design System & UI Contract

**Versi:** 3.0 · **Diperbarui:** 2 Januari 2027
Palet biru terinspirasi kimovil.com, dengan dukungan penuh tema **light** dan **dark**.

> **Kedudukan dokumen ini.** Ini adalah **kontrak**, bukan katalog inspirasi.
> Setiap perubahan UI wajib merujuk ke pasal yang relevan di sini. Bila sebuah
> kebutuhan belum diatur, **tambahkan pasalnya lebih dulu**, baru
> implementasikan — jangan menyimpang diam-diam.
>
> Versi 2.0 hanya mengatur **situs publik**. Versi 3.0 menambahkan **§8 Primitif
> UI** dan **§9 Kontrak CMS Admin**, karena area admin (7.924 baris, 37 berkas)
> belum punya aturan dan mulai menyimpang dari prinsip §1.

---

## 1. Prinsip

### 1.1 Publik

1. **Data-first** — spesifikasi adalah protagonis; warna dipakai untuk menandai aksi dan status, bukan dekorasi.
2. **Dua tema setara** — light dan dark dirancang bersama, bukan dark sebagai hasil inversi.
3. **Mobile-first** — target sentuh ≥ 34px, tidak ada scroll horizontal di 320px.
4. **Aksesibel** — seluruh teks lolos WCAG AA (≥ 4.5:1; ≥ 3:1 untuk teks besar).
5. **Satu sumber token** — semua warna berasal dari CSS custom properties di `globals.css`; tidak ada hex/rgba liar di module CSS.

### 1.2 Admin (tambahan 3.0)

6. **Answer-first** — setiap halaman admin dibuka dengan *keadaan dan tindakan yang perlu diambil*, bukan deretan angka. Ringkasan "perlu perhatian" mendahului grafik.
7. **Reversibel** — tidak ada operasi destruktif yang tidak bisa dibatalkan. Aksi massal wajib punya pratinjau (dry-run) **dan** undo lewat toast.
8. **Padat namun lapang** — admin adalah alat kerja jangka panjang: satu layar harus memuat cukup baris untuk kerja nyata (target ≥ 12 baris tabel pada 900px), tetapi tidak sampai mengorbankan target sentuh.

**Hierarki konflik** (mengikuti `RULES.md`): permintaan pemilik proyek → keamanan & integritas data → `PRD.md`/`DESIGN.md` → `RULES.md`.

---

## 2. Cara Kerja Tema

```html
<html data-theme="light">   <!-- atau "dark" -->
```

* Script inline di `<head>` (`layout.tsx`) menetapkan atribut **sebelum paint** → tidak ada kedipan (FOUC).
* Urutan penentuan: `localStorage['smartspec-theme']` → `prefers-color-scheme` → `light`.
* Tombol `ThemeToggle` mengganti atribut + menyimpan pilihan.
* Tanpa JavaScript, blok `@media (prefers-color-scheme: dark)` tetap memberi tema gelap.
* Ikon matahari/bulan dipilih lewat CSS (`:root[data-theme='dark'] .icon-sun`), sehingga markup tidak berubah antar-render.
* `color-scheme` di-set per tema agar scrollbar & kontrol native ikut menyesuaikan.

**Tiga lapisan definisi token** di `globals.css` — ketiganya harus konsisten:

| Lapis | Selektor | Peran |
|---|---|---|
| 1 | `:root, :root[data-theme='light']` | default terang |
| 2 | `@media (prefers-color-scheme: dark) :root:not([data-theme='light'])` | no-JS / pra-hidrasi |
| 3 | `:root[data-theme='dark']` | pilihan eksplisit |

**Aturan:** komponen **tidak boleh** punya blok `@media (prefers-color-scheme: dark)`
sendiri. Kalau sebuah komponen butuh warna berbeda di dark, berarti ia memakai
nilai literal — bukan token. Perbaiki tokennya, bukan komponennya.
*(Status: terpenuhi — 0 blok `prefers-color-scheme` di `src/components/ui/*.css`.)*

---

## 3. Palet

### 3.1 Ramp biru (dipakai kedua tema)

| Token | Hex | Catatan |
|-------|-----|---------|
| `--blue-400` | `#60A5FA` | aksen terang di dark |
| `--blue-500` | `#3B82F6` | aksen dark (bukan untuk latar tombol berteks putih) |
| `--blue-600` | `#1668E3` | **aksen light**, latar tombol (putih 5.09:1) |
| `--blue-700` | `#0E56C4` | hover tombol (putih 6.67:1) |
| `--blue-800` | `#0B4FB8` | teks aksen di light |
| `--cyan-500` | `#22B8CF` | ujung gradient identitas |

### 3.2 Light

| Token | Nilai | Penggunaan |
|-------|-------|-----------|
| `--bg` | `#F5F8FC` | latar halaman |
| `--bg-elevated` | `#EDF3FA` | relung (well), header tabel |
| `--surface` | `#FFFFFF` | kartu, panel, header |
| `--surface-raised` | `#F6F9FD` | hover halus, footer dialog |
| `--surface-hover` | `#EAF2FB` | hover kontrol |
| `--border` | `#DEE7F2` | garis, divider |
| `--border-strong` | `#C7D6E7` | batas kontrol input |
| `--text-primary` | `#0C1826` | teks utama (16.8:1) |
| `--text-secondary` | `#46586E` | label (6.8:1) |
| `--text-muted` | `#5C6D84` | metadata (5.0:1) |
| `--accent` | `#1668E3` | aksi, link |
| `--accent-strong` | `#0B4FB8` | teks aksen (6.98:1) |

### 3.3 Dark

| Token | Nilai | Penggunaan |
|-------|-------|-----------|
| `--bg` | `#090F17` | latar halaman |
| `--bg-elevated` | `#0D1622` | relung (well) |
| `--surface` | `#111A26` | kartu, panel |
| `--surface-raised` | `#16202E` | hover |
| `--surface-hover` | `#1C293A` | hover kontrol |
| `--border` | `#22303F` | garis |
| `--border-strong` | `#31445A` | batas kontrol |
| `--text-primary` | `#E7EEF8` | teks utama (16.5:1) |
| `--text-secondary` | `#A3B4C8` | label (9.1:1) |
| `--text-muted` | `#75879D` | metadata (4.8:1) |
| `--accent` | `#3B82F6` | aksi, link |
| `--accent-strong` | `#7DB4FF` | teks aksen (9.0:1) |

### 3.4 Semantik

| Status | Light | Dark | Token latar |
|--------|-------|------|-------------|
| Success | `#0B7A41` (5.09:1) | `#22C55E` | `--success-soft` |
| Warning | `#A86600` | `#F59E0B` | `--warning-soft` |
| Danger | `#D02F2F` | `#EF4444` | `--danger-soft` |
| Info | `#0C7490` | `#22D3EE` | — |

**Status tidak boleh dibedakan lewat warna saja** (§1.1 butir 4). Setiap status
wajib disertai salah satu: teks label, ikon, atau simbol (`+`/`−` untuk diff).
Alasan: buta warna merah-hijau mengenai ~8% pengguna pria.

### 3.5 Aturan tombol

Latar tombol berteks putih memakai `--btn-grad` (`#1A6EE8 → #0E56C4` di light,
`#2472E6 → #0E56C4` di dark). **Jangan** memakai `--accent` (`#3B82F6`) sebagai
latar tombol: rasio teks putih hanya 3.68:1 dan gagal AA.

---

## 4. Tipografi

### 4.1 Publik

| Peran | Ukuran | Berat |
|-------|--------|-------|
| Display (h1 hero) | 33 → 44 → 52px | 700, `-0.028em` |
| Judul bagian | 22px | 650 |
| Judul kartu | 15–16px | 650 |
| Body | 16px / 1.55 | 400 |
| Metadata | 11–13px | 500–650, uppercase berletter-spacing |

### 4.2 Admin

| Peran | Ukuran | Berat | Catatan |
|-------|--------|-------|---------|
| Judul halaman | 20–22px | 650 | satu per halaman |
| Judul panel/kartu | 14–15px | 650 | |
| Body / sel tabel | 14px | 400 | `.table` sudah 14px (§terverifikasi) |
| Label form | 13px | 600 | lewat primitif `Field` |
| Metadata / kunci spesifikasi | 11–12px | 500–650 | uppercase, `letter-spacing: .06em` |

**Angka** (harga, spesifikasi, statistik, ID) memakai `--font-mono` +
`font-variant-numeric: tabular-nums` agar kolom angka rata dan tidak "menari"
saat diperbarui.

**Maksimum dua keluarga font** di seluruh aplikasi: `--font-sans` dan
`--font-mono`. Menambah font ketiga wajib disertai alasan performa (CLS) yang
terukur.

---

## 5. Bentuk, Elevasi, dan Lapisan

### 5.1 Radius

`--radius-xs` 6 · `--radius-sm` 8 · `--radius-md` 10 · `--radius-lg` 14 ·
`--radius-xl` 20 · `--radius-pill` 999

Pemetaan per peran: kontrol form & tombol `sm` (8px) · tombol kecil `xs` (6px) ·
kartu/panel `lg` (14px) · dialog `xl` (20px) · chip/badge `pill`.

### 5.2 Spasi

`--sp-1` 4 · `--sp-2` 8 · `--sp-3` 12 · `--sp-4` 16 · `--sp-6` 24 ·
`--sp-8` 32 · `--sp-12` 48 · `--sp-16` 64

**Dilarang** memakai angka padding/margin di luar ramp ini kecuali untuk
penyesuaian optik < 4px (mis. `padding-top: 1px` pada baseline koreksi).

### 5.3 Elevasi

`--shadow-sm` (kartu diam) → `--shadow-md` (kartu terangkat, header saat scroll)
→ `--shadow-lg` (hover, dialog).

### 5.4 Skala lapisan (z-index)

> **Status sekarang:** belum ada token. Nilai literal yang beredar di `src`:
> `1, 3, 40, 50, 60, 80, 90, 100, 120` (12 kemunculan).

**Kontrak — token target** (tambahkan ke `globals.css`, lalu ganti literalnya):

| Token | Nilai | Dipakai oleh |
|---|---|---|
| `--z-base` | `0` | konten normal |
| `--z-sticky` | `40` | sidebar admin, topbar, header publik |
| `--z-dropdown` | `50` | menu, popover, combobox |
| `--z-scrim` | `60` | latar gelap di belakang dialog |
| `--z-modal` | `80` | `<dialog>` non-modal / panel geser |
| `--z-toast` | `100` | toast (harus di atas segalanya kecuali skip link) |
| `--z-skip` | `120` | skip link |

**Catatan penting:** `Dialog` memakai `<dialog>` + `showModal()`, yang otomatis
masuk **top layer** browser — jadi `z-index` hampir tidak berpengaruh pada dialog
modal. Aturan praktisnya: **jangan** memberi `z-index` pada `<dialog>`; biarkan
top layer yang mengurus. Yang perlu token hanyalah scrim manual dan toast.

---

## 6. Komponen Kunci (Publik)

| Komponen | Perilaku |
|----------|----------|
| Header | sticky, blur 16px, garis aksen 2px, elevasi naik saat digulir (`.is-scrolled`) |
| Nav | pil aktif dengan `--accent-soft` (bukan garis bawah) |
| Search | pil, fokus `--ring`, tombol gradient, pintasan `/` di ≥1120px |
| Kartu perangkat | hover: naik 3px + border aksen + zoom gambar 1.045 |
| Tabel banding | header sticky, sel pembeda diberi garis kiri aksen + teks aksen |
| Skip link | muncul saat fokus keyboard, biru-600 |

### 6.1 Header responsif

| Lebar | Tata letak |
|-------|-----------|
| ≥ 1120px | logo · nav · pencarian inline (+ petunjuk `/`) · tema · CTA Admin |
| 900–1119px | logo · nav · tombol cari (membuka baris kedua) · tema · CTA Admin |
| < 900px | logo · tombol cari · tema · hamburger → drawer |
| < 560px | CTA Admin pindah ke dalam drawer (hemat ruang) |

Detail perilaku:

* **Drawer seluler** — `role="dialog"` + `aria-modal`, scrim gelap, `inert` saat tertutup, scroll body dikunci, fokus masuk otomatis, `Escape` menutup dan mengembalikan fokus ke hamburger, Tab/Shift+Tab terperangkap di dalam.
* **Baris cari** — `inert` saat tertutup agar tidak masuk urutan Tab; fokus otomatis ke input saat dibuka.
* **Elevasi** — kelas `.is-scrolled` menukar `--header-shadow` ke `--shadow-md` setelah gulir > 6px (rAF-throttled, listener `passive`).
* **Target sentuh** — semua kontrol ≥ 34px (36px di desktop); link drawer 60px.
* **Kontras** — seluruh teks header ≥ 4.5:1 di kedua tema, diukur dari piksel nyata (`header_pixel_contrast.py`).

---

## 7. Breakpoint — himpunan kanonis

> **Status sekarang (terukur):** ada **23 nilai breakpoint unik** di `src/**/*.css`
> — jauh lebih banyak dari yang sehat. Sebaran lengkap:
>
> `359`(1) `379`(1) `519`(1) `520`(1) `560`(4) `639`(2) **`640`(13)** `700`(3)
> `719`(2) `720`(1) **`768`(13)** `800`(2) `899`(2) `900`(4) `960`(2) `979`(1)
> `980`(3) **`1024`(6)** `1100`(1) `1120`(1) `1180`(2) `1240`(1)
>
> Angka dalam kurung = jumlah pemakaian; tebal = paling dominan.
> Empat pasangan berselisih 1px dan berpotensi bertabrakan:
> `519/520`, `639/640`, `719/720`, `899/900`.

### 7.1 Tangga kanonis (untuk pekerjaan **baru**)

| Token konseptual | Nilai | Peran | Sudah dominan? |
|---|---|---|---|
| `sm` | **560px** | layout satu kolom penuh, header menyusut | ya (4×) |
| `md` | **640px** | tabel boleh melebar, form dua kolom | ya (13×) |
| `tall` | **768px** | grid kartu 2→3 kolom, galeri | ya (13×) |
| `lg` | **900px** | sidebar admin muncul, header publik inline-search | ya (4×) |
| `wide` | **1024px** | grid 4 kolom, form lebar | ya (6×) |
| `xl` | **1120px** | pencarian inline + semua kolom tabel terlihat | ya (1×) |
| `max` | **1240px** | batas `--container-max` | ya (1×) |

**Aturan:**

1. Media query **baru** hanya boleh memakai tujuh nilai di §7.1.
2. Gunakan `min-width` (mobile-first). `max-width` hanya untuk "berhenti sebelum
   naik", dan **wajib** memakai nilai `N-1` dari tangga yang sama
   (mis. `max-width: 899px` untuk berhenti sebelum `900px`).
3. **Dilarang** membuat pasangan baru yang berselisih 1px di luar pola `N-1`
   (contoh buruk: `520` di samping `560`, atau `519` di samping `520`).
4. Nilai di luar §7.1 (`359, 379, 519, 520, 639, 700, 719, 720, 800, 899, 960,
   979, 980, 1100, 1180`) adalah **utang teknis**. Migrasikan saat berkasnya
   disentuh; **jangan** menambah yang baru.
5. Kontainer utama: `--container-max: 1240px`, `--container-pad: 20px`.
   Admin memakai lebar penuh (sidebar + area kerja), bukan `--container-max`.

**Kenapa tidak memaksa 4 breakpoint saja?** Karena `768` dan `1024` masing-masing
dipakai 13× dan 6× di kode yang sudah teruji; menggusurnya berarti refactor
belasan berkas CSS dengan risiko regresi visual yang jauh melebihi manfaat
kerapian. Kontrak ini memilih **membekukan** yang dominan dan **menghentikan**
pertumbuhan, bukan mengejar keseragaman total.

---

## 8. Primitif UI — `src/components/ui`

**Kontrak:** semua UI admin yang **baru** dibangun dari primitif ini. Markup
buatan sendiri hanya boleh untuk pola yang belum ada primitifnya, dan wajib
diangkat menjadi primitif bila dipakai di ≥ 2 tempat.

| Berkas | Ekspor | Catatan kontrak |
|---|---|---|
| `Button.tsx` | `Button` | tinggi `38px` default, `30px` (`data-size=sm`), `46px` (`data-size=lg`); varian lewat `data-variant`, bukan kelas ganda |
| `Field.tsx` | `Field`, `useFieldControl` | **`Field` pemilik tunggal `id`** — id anak diturunkan dari konteks; jangan menulis `id` sendiri di dalam `Field` |
| `Input.tsx` | `Input`, `Select`, `Textarea` | wajib berada di dalam `Field` atau diberi `aria-label` |
| `Card.tsx` | `Card`, `CardHeader`, `CardBody`, `CardFooter` | memakai `surface.module.css` |
| `Badge.tsx` | `Badge` | status + teks; bukan warna saja (§3.4) |
| `Dialog.tsx` | `Dialog` | `<dialog>` + `showModal()`; fokus & Esc dari browser |
| `Toast.tsx` | `ToastProvider`, `useToast` | `ToastProvider` dipasang sekali di `src/app/admin/layout.tsx` |
| `index.ts` | barrel | impor selalu dari `@/components/ui` |

### 8.1 Aturan penulisan CSS primitif

1. Setiap `var(--token)` **wajib** punya fallback: `var(--surface, #ffffff)`.
   Alasannya: komponen harus tetap terbaca bila token berganti nama.
2. **Fallback harus persis sama dengan nilai token di §3.2 (light).** Fallback
   yang menyimpang menciptakan tema gelap palsu yang sulit dilacak. Ini
   penyimpangan yang tampak seperti pelanggaran §1.5 ("tidak ada hex liar")
   padahal bukan — hex di dalam `var(...)` adalah *cadangan*, bukan sumber.
3. Primitif **tidak** memuat `prefers-color-scheme`. Lihat §2.
4. Nama kelas mengikuti pola BEM-like: `.button`, `.button[data-size='sm']`,
   `.dialogHeader`. Hindari `!important`.

### 8.2 Yang harus ditambahkan ke primitif (belum ada §9)

`toast-store.ts` sudah punya antrean (maks 4 toast, dedupe via `key`, durasi min
1500ms) tetapi **belum** mendukung `action`. Tanpa `action`, tidak ada undo —
padahal §1.2 butir 7 mewajibkannya.

---

## 9. Kontrak CMS Admin

Cakupan terverifikasi: 10 rute (`/admin`, `/admin/new`, `/admin/merek`,
`/admin/artikel{,/new,/[id]}`, `/admin/berita`, `/admin/kategori`,
`/admin/scrape`, `/admin/pengaturan`), 7.924 baris, `admin.module.css` 1.897
baris dengan **410 `var()`, 0 hex**.

### 9.1 Kerangka

| Zona | Aturan |
|---|---|
| Sidebar | lebar tetap, `position: sticky`, muncul ≥ `lg` (900px); di bawah itu jadi drawer dengan `inert` + focus trap (pola sama seperti §6.1) |
| Topbar | memuat judul halaman + aksi utama halaman itu; **satu** aksi primer per halaman |
| Area kerja | lebar penuh, padding `--sp-6`, tanpa `--container-max` |
| Navigasi | item aktif ditandai `--accent-soft` + `aria-current="page"` |

### 9.2 Tabel data

| Aspek | Kontrak |
|---|---|
| Tinggi baris | `Comfortable` **52px** (default) / `Compact` **36px** (toggle, disimpan di `localStorage`) |
| Padding sel | `--sp-3 --sp-4` (12px 16px) — sudah dipakai `.table tbody td` |
| Header | sticky, latar `--bg-elevated`, teks `--text-muted` uppercase 11–12px |
| Min-width | `620px` (sudah ada) → scroll horizontal **di dalam** `.tableWrap`, bukan pada `body` |
| Kolom angka | rata kanan, `--font-mono`, `tabular-nums` |
| Seleksi | checkbox baris + header; header memilih **halaman ini** dan labelnya menyebut jumlah ("Pilih 50 di halaman ini") |
| Kosong | satu pesan + satu aksi ("Belum ada perangkat"), bukan tabel kosong |
| Pagination | **wajib** bila baris > 50. Server-side (`skip`/`take`), halaman 50. **Jangan** virtualisasi selama `DeviceList` mengelola seleksi — risiko regresi lebih besar dari manfaat |

> **Status sekarang:** `DeviceList.tsx` (623 baris) memuat semua baris, tanpa
> pagination (`pageSize`/`skip:`/virtualisasi tidak ditemukan). Endpoint daftar
> wajib ditambah pagination sebelum jumlah perangkat melewati ~200.

### 9.3 Form & editor

| Aspek | Kontrak |
|---|---|
| Lebar baca | panel form maks **760px**; textarea body editor bebas hingga area kerja |
| Kolom | satu kolom < `md` (640px); dua kolom ≥ `md` hanya untuk field pendek bersaudara (mis. Tahun + Berat) |
| Label | selalu di atas kontrol (bukan placeholder), `for` benar — dijamin oleh `Field` |
| Wajib | ditandai teks "(wajib)", bukan hanya asterisk merah |
| Error | di bawah field, `--danger`, disertai `aria-invalid` + `aria-describedby` |
| Simpan | aksi primer sticky di kaki panel bila form > 1 layar; disabled saat submit + label berubah ("Menyimpan…") |
| Dirty guard | form dengan isi belum tersimpan tidak boleh tertutup tanpa konfirmasi — lihat §9.6 |

**Editor artikel** memakai Tiptap (`RichTextEditor.tsx`, 474 baris) dan wajib
memenuhi:

* Toolbar mengikuti pola `role="toolbar"` + `aria-pressed` pada tombol toggle.
* Konten Tiptap di-submit lewat input tersembunyi; **tidak boleh** ada
  `<textarea name="body">` kedua (sudah terpenuhi — terverifikasi).
* Pipeline simpan → render: `article-markdown` → `bodyHtml` + `bodyHash` →
  `resolveArticleHtml()` di halaman publik. HTML disanitasi (§10.3).

### 9.4 Ringkasan "Perlu perhatian" (answer-first, §1.2 butir 6)

Dashboard dibuka dengan daftar **anomali yang bisa ditindak**, bukan grafik.
Setiap baris = angka + satu tombol menuju aksi. Contoh bentuk (bukan angka hidup):

| Temuan | Aksi |
|---|---|
| `N` perangkat tanpa RAM/storage | Lengkapi data |
| `N` perangkat tanpa harga | Set harga |
| `N` perangkat vintage masih `published` | Arsipkan |
| `N` artikel belum terbit | Tulis artikel |

Grafik (tren kunjungan, sebaran tahun) diletakkan **di bawah** daftar ini sebagai
bukti, bukan pembuka. Setiap temuan wajib punya ambang yang jelas dan dihitung
dari query nyata, bukan angka hardcoded.

### 9.5 Operasi massal, pratinjau, dan undo

Berlaku untuk: `bulkUpdatePricesAction`, impor/scrape phonedb, backfill varian,
arsip massal.

**Wajib tiga tahap:**

1. **Pratinjau** — tampilkan `before → after` untuk **setiap** field yang berubah,
   dengan penanda `+` / `−` (bukan hanya warna). Cantumkan jumlah baris terdampak
   dan jumlah yang **dilewati** beserta alasannya.
2. **Konfirmasi** — tombol destruktif memakai `data-variant="danger"`, label
   menyebut akibat ("Timpa harga 42 perangkat"), bukan "OK".
3. **Undo** — toast hasil memuat `action` "Batalkan" aktif **30 detik**;
   implementasinya menyimpan snapshot nilai sebelumnya. Toast tanpa undo =
   operasi tanpa jaring pengaman.

> **Status sekarang (terukur) — jangan diasumsikan lebih baik dari ini:**
>
> | Alur | Pratinjau | Konfirmasi | Undo |
> |---|---|---|---|
> | `bulkUpdatePricesAction` ← `DeviceList.tsx:140` | ❌ tidak ada | ❌ tidak ada | ❌ tidak ada |
> | Scrape batch ← `ScrapeClient.tsx:430` | ⚠️ **sebagian** — hanya rentang cakupan ("akan memindai ID X–Y, maks N ID dari M") | ❌ tidak ada | ❌ tidak ada |
> | Arsip artikel ← `ArticleList.tsx:81,296` | ❌ | ✅ `window.confirm()` | ❌ |
> | Hapus kategori ← `CategoryManager.tsx:224` | ❌ | ✅ `window.confirm()` | ❌ |

**Yang harus ditambahkan:**

* `bulkUpdatePrices` — diff before→after **wajib**, karena inilah operasi yang
  paling mudah merusak data harga dan saat ini benar-benar tanpa jaring pengaman.
* Scrape — pratinjau cakupan sudah ada dan bagus; yang kurang adalah ringkasan
  **apa yang akan berubah** (mis. "12 perangkat akan mendapat spesifikasi baru,
  3 tidak berubah") sebelum tombol "Mulai batch" ditekan.
* Semua — `undo` 30 detik (§9.7).

**`window.confirm()` bukan pola yang sah** untuk sistem ini. Ia tidak bisa
menampilkan diff, tidak bisa di-style mengikuti tema (sehingga tampil sebagai
dialog sistem di dark mode), dan memblokir thread. Bila dipakai untuk konfirmasi
sementara, **ganti** dengan `Dialog` + `data-variant="danger"` saat berkasnya
disentuh. Jangan menambah pemakaian baru.

**Idempotensi:** operasi impor harus aman dijalankan ulang (`RULES.md` pasal 5).
Pratinjau wajib menyatakan "N baris tidak berubah" agar pengguna tahu itu bukan
no-op yang gagal. `bulkUpdatePricesAction` sudah mengembalikan `skipped` — pakai
nilai itu di pratinjau.

### 9.6 Dialog dan kehilangan data

`Dialog.tsx` sudah benar pada dua hal: `showModal()` (top layer + latar inert) dan
`onCancel` yang `preventDefault()` lalu meneruskan `onClose()` sehingga state
React tetap sumber kebenaran.

**Yang belum ada — dan ini risiko nyata:**

| Jalur tutup | Perilaku sekarang | Risiko |
|---|---|---|
| `Escape` | `onCancel` → `preventDefault()` → `onClose()` | ketikan hilang tanpa peringatan |
| Klik backdrop | `handleClick` → `onClose()` bila `event.target === dialog` | **ketikan hilang tanpa peringatan** |
| Tombol batal | `onClose()` | wajar, tapi tetap tanpa peringatan |

**Kontrak:**

1. **Jangan** memakai atribut `closedby` untuk memperbaiki ini. Ia akan
   bertabrakan dengan pola `preventDefault()` di `onCancel` yang sudah ada, dan
   tidak menyelesaikan masalah (yang perlu dicegah adalah **kehilangan data**,
   bukan mekanisme tutupnya).
2. Tambahkan prop `confirmOnDirty?: boolean` (default `false`). Bila `true` dan
   form di dalamnya kotor, jalur tutup mana pun (Esc, backdrop, batal) memunculkan
   dialog kedua: **"Buang perubahan?"** dengan pilihan "Buang" (danger) dan
   "Lanjut mengedit" (default fokus).
3. Form admin yang panjang (`DeviceForm`, `ArticleForm`, `ScrapeConsole`) wajib
   memakai `confirmOnDirty`.
4. Kembalikan fokus ke elemen pemicu setelah dialog tertutup — sudah ditangani
   `<dialog>` native bila `showModal()` dipakai.

### 9.7 Toast

| Aturan | Nilai |
|---|---|
| Maks tampil bersamaan | 4 (`MAX_VISIBLE_TOASTS`) |
| Durasi default | 4000ms; aksi penting 6000ms; **undo 30000ms** |
| Dedupe | berdasarkan `key` — push berikutnya menggabungkan, bukan menumpuk |
| Prioritas baca | `role="status"` untuk info; `role="alert"` **hanya** untuk error yang menghentikan kerja |
| Posisi | kanan-bawah desktop, atas-tengah mobile; tidak menutupi aksi primer |
| Isi | kalimat hasil + `action` opsional; tanpa kalimat panjang |

### 9.8 Command menu (Cmd/Ctrl+K)

Diaktifkan karena jumlah aksi sudah melewati ambang praktis (10 rute + aksi
seperti scrape, impor, ekspor, logout, ganti tema).

* Dibuka `Cmd/Ctrl+K`, ditutup `Escape`; fokus masuk otomatis ke input.
* Pola ARIA: `role="combobox"` + `aria-expanded` + `aria-controls` +
  `aria-activedescendant`; item aktif ditandai visual **dan** `aria-selected`.
* Sumber item = satu array yang sama dengan navigasi sidebar (hindari dua daftar).
* Bila hasil kosong, tampilkan pesan + saran aksi, bukan area kosong.
* Tidak boleh menggantikan navigasi sidebar — ia pelengkap untuk pengguna keyboard.

---

## 10. Verifikasi

### 10.1 Skrip QA (butuh `next start` berjalan)

```bash
python3 scripts/qa/audit_all.py     # kontras semua halaman × 2 tema
python3 scripts/qa/layout_check.py  # overflow, overlap header, target sentuh
python3 scripts/qa/theme_test.py    # toggle, persistensi, no-flash
python3 scripts/qa/shots.py         # screenshot ke projects-proof/
python3 scripts/qa/pixel_check.py   # sampling warna PNG

# khusus header
python3 scripts/qa/header_check.py           # drawer, search toggle, Escape, scrim
python3 scripts/qa/header_a11y.py            # skip link, focus ring, focus trap
python3 scripts/qa/header_taborder.py        # urutan Tab, inert, drawer trap
python3 scripts/qa/header_geometry.py        # gap antar elemen, keselarasan vertikal
python3 scripts/qa/header_pixel_contrast.py  # kontras dari piksel nyata (AA)
python3 scripts/qa/header_console.py         # error konsol & hidrasi
python3 scripts/qa/header_shots.py           # screenshot header semua breakpoint
```

Status terakhir (publik): **0 masalah kontras** (11 halaman × 2 tema), **0
overflow**, **0 target sentuh < 30px**. Header: **16/16 kontras AA**,
**keselarasan 0.0px** di 9 lebar (320–1440px), **0 overflow**, **0 error konsol**.

### 10.2 Pemeriksaan wajib untuk perubahan admin

1. `npx tsc --noEmit` → 0 error.
2. `npm test` → seluruh suite hijau.
3. `npm run build` → sukses; **wajib**, karena hanya build yang menegakkan batas
   Server/Client Component (`'use client'` pada berkas ber-`createContext`).
4. Kedua tema: light **dan** dark, tidak ada nilai literal yang bocor.
5. Empat breakpoint §7 pada 320 / 560 / 640 / 900 / 1120 / 1440 px: tidak ada
   overflow horizontal (`scrollWidth === innerWidth`).
6. Keyboard: Tab mencapai semua kontrol, `:focus-visible` terlihat, `Escape`
   menutup lapisan teratas, fokus kembali ke pemicu.
7. Konsol browser bersih dari error/hidrasi.

#### 10.2.1 Node 22 wajib — jebakan verifikasi

`vitest` 4 memakai `zlib.zstdDecompress` (Node ≥ 22). Bila shell memakai Node 20,
**satu berkas tes gagal di-spawn** dan hasilnya menyesatkan:

```
Test Files  37 passed (37)     ← seharusnya 38
Tests      593 passed (593)    ← seharusnya 661
Errors       1 error
Error: [vitest-pool]: Failed to start forks worker for test files
       .../tests/ui-primitives.test.tsx
Caused by: TypeError: Cannot read properties of undefined (reading 'bind')
```

Gejalanya berbahaya karena **exit code vitest tetap 0** — laporan terlihat
"hijau" padahal satu berkas tidak pernah dijalankan.

**Aturan:** sebelum menjalankan tes, pastikan `node -v` ≥ `22`. Gunakan
`$HOME/.nvm/versions/node/v22.22.3/bin` di depan `PATH` (`RULES.md` §6).
Jumlah acuan suite penuh: **38 berkas / 661 tes**; `ui-primitives` sendiri
**68 tes**. Bila angkanya kurang, itu tanda Node salah — bukan tesnya yang
berkurang.

### 10.3 Keamanan render

* HTML artikel disanitasi sebelum disimpan (`article-markdown`); validator
  menolak tag hidup, atribut `on*`, `javascript:`, dan tag tidak berpasangan.
* Ukuran unggahan maks 10MB; hanya gambar (png/jpeg/gif/webp/svg), PDF, teks,
  markdown, CSV, dan berkas kode.

---

## 11. Pasal yang bisa diperiksa mesin

Aturan berikut dapat diverifikasi dengan `grep`. Kolom **Status** adalah hasil
ukur pada 2 Jan 2027 — bukan aspirasi. Saat review, **status harus tetap atau
membaik**, tidak boleh memburuk.

| # | Aturan | Perintah pemeriksaan | Status terukur |
|---|---|---|---|
| A1 | Tidak ada hex/rgba liar di module CSS (hex hanya boleh di dalam `var(--token, #hex)` sebagai fallback) | `grep -nE '#[0-9a-fA-F]{3,8}' src/**/*.module.css` | **patuh** — 0 hex liar; semua berada di dalam `var()` |
| A2 | Tidak ada `!important` baru | `grep -rn '!important' src --include=*.css` | **5 kemunculan** (utang): `admin.module.css:560`; `globals.css:1196, 1468, 1469, 1470` |
| A3 | Tidak ada `prefers-color-scheme` di komponen/admin | `grep -rn 'prefers-color-scheme' src/components src/app/admin` | **patuh** — 0 |
| A4 | Media query baru hanya dari tangga §7.1 | `grep -rhoE '@media (min\|max)-width: [0-9]+px' src --include=*.css \| sort -u` | **23 nilai unik** (utang); tangga §7.1 membekukan 7 nilai dominan |
| A5 | Setiap `var()` di primitif punya fallback | `grep -oE 'var\(--[a-z0-9-]+\)' src/components/ui/*.css \| wc -l` | **patuh** — 0 |
| A6 | Tidak ada `z-index` literal baru | `grep -rn 'z-index:' src --include=*.css` | **12 literal** (utang); target token §5.4 |
| A7 | Setiap kontrol form punya label ber-`for` | diuji oleh `tests/ui-primitives.test.tsx` | **patuh** — 68 tes hijau |
| A8 | Tidak ada `<textarea name="body">` di samping Tiptap | `grep -rn 'name="body"' src/app/admin` | **1 kemunculan** — milik `RichTextEditor` sendiri (`ArticleForm.tsx:234`), sah |

**Cara membaca A2/A4/A6:** ketiganya adalah **utang yang dicatat**, bukan
pelanggaran yang harus diperbaiki sekarang. Yang dilarang adalah **menambah**
nilai baru. Perbaiki saat berkasnya disentuh untuk keperluan lain.

---

## 12. Utang teknis yang dicatat (belum dikerjakan)

Diurutkan menurut **risiko data**, bukan kemudahan. Semua status di bawah sudah
diverifikasi lewat pembacaan kode, bukan asumsi.

| # | Utang | Bukti | Dampak | Rujukan |
|---|---|---|---|---|
| 1 | `bulkUpdatePrices` menimpa harga **tanpa** pratinjau, konfirmasi, maupun undo | `DeviceList.tsx:140` → `actions.ts:374` | data harga bisa rusak massal, tak bisa dibatalkan | §9.5 |
| 2 | Dialog tidak mencegah kehilangan ketikan (Esc & klik backdrop langsung menutup) | `Dialog.tsx:69-74` | kerja panjang hilang tanpa peringatan | §9.6 |
| 3 | Scrape hanya mempratinjau **cakupan ID**, bukan apa yang berubah | `ScrapeClient.tsx:430` | pengguna tak tahu dampak sebelum "Mulai batch" | §9.5 |
| 4 | `toast-store` tanpa `action`/undo | `src/lib/toast-store.ts` | tidak ada jaring pengaman untuk operasi apa pun | §9.5, §9.7 |
| 5 | `DeviceList` memuat semua baris, tanpa pagination | 0 kemunculan `pageSize`/`skip:`/`take:` | melambat pada ~200+ baris; "pilih semua" jadi ambigu | §9.2 |
| 6 | `window.confirm()` dipakai untuk konfirmasi | `ArticleList.tsx:81,296`; `CategoryManager.tsx:224` | tak bisa menampilkan diff, tak mengikuti tema, memblokir thread | §9.5 |
| 7 | Belum ada token `z-index` | 12 literal di `src/**/*.css` | risiko tumpang tindih saat lapisan bertambah | §5.4 |
| 8 | Breakpoint tidak seragam | 23 nilai unik, 4 pasangan selisih 1px | aturan bertabrakan di lebar tertentu | §7 |
| 9 | Dashboard belum answer-first | `/admin` = 64 baris, tanpa daftar anomali | pengguna harus menyimpulkan sendiri apa yang perlu dikerjakan | §9.4 |
| 10 | Belum ada command menu | — | navigasi keyboard terbatas pada sidebar | §9.8 |
| 11 | 5 `!important` | `admin.module.css:560`; `globals.css:1196,1468-1470` | menyulitkan override yang sah | §11 A2 |

**Urutan pengerjaan yang disarankan:** #1 → #2 → #4 (fondasi undo) → #3 → #5.
Butir #1–#3 adalah yang bisa merusak atau menghilangkan data; sisanya soal
kenyamanan dan konsistensi.
