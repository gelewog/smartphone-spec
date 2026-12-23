# SmartSpec — Design System

**Versi:** 2.0 · **Diperbarui:** 20 Desember 2026
Palet biru terinspirasi kimovil.com, dengan dukungan penuh tema **light** dan **dark**.

---

## 1. Prinsip

1. **Data-first** — spesifikasi adalah protagonis; warna dipakai untuk menandai aksi dan status, bukan dekorasi.
2. **Dua tema setara** — light dan dark dirancang bersama, bukan dark sebagai hasil inversi.
3. **Mobile-first** — target sentuh ≥ 34px, tidak ada scroll horizontal di 320px.
4. **Aksesibel** — seluruh teks lolos WCAG AA (≥ 4.5:1; ≥ 3:1 untuk teks besar).
5. **Satu sumber token** — semua warna berasal dari CSS custom properties di `globals.css`; tidak ada hex/rgba liar di module CSS.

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
| `--surface` | `#FFFFFF` | kartu, panel, header |
| `--surface-raised` | `#F6F9FD` | hover halus |
| `--border` | `#DEE7F2` | garis, divider |
| `--text-primary` | `#0C1826` | teks utama (16.8:1) |
| `--text-secondary` | `#46586E` | label (6.8:1) |
| `--text-muted` | `#5C6D84` | metadata (5.0:1) |
| `--accent` | `#1668E3` | aksi, link |
| `--accent-strong` | `#0B4FB8` | teks aksen (6.98:1) |

### 3.3 Dark

| Token | Nilai | Penggunaan |
|-------|-------|-----------|
| `--bg` | `#090F17` | latar halaman |
| `--surface` | `#111A26` | kartu, panel |
| `--surface-raised` | `#16202E` | hover |
| `--border` | `#22303F` | garis |
| `--text-primary` | `#E7EEF8` | teks utama (16.5:1) |
| `--text-secondary` | `#A3B4C8` | label (9.1:1) |
| `--text-muted` | `#75879D` | metadata (4.8:1) |
| `--accent` | `#3B82F6` | aksi, link |
| `--accent-strong` | `#7DB4FF` | teks aksen (9.0:1) |

### 3.4 Semantik

| Status | Light | Dark |
|--------|-------|------|
| Success | `#0B7A41` (5.09:1) | `#22C55E` |
| Warning | `#A86600` | `#F59E0B` |
| Danger | `#D02F2F` | `#EF4444` |
| Info | `#0C7490` | `#22D3EE` |

### 3.5 Aturan tombol

Latar tombol berteks putih memakai `--btn-grad` (`#1A6EE8 → #0E56C4` di light,
`#2472E6 → #0E56C4` di dark). **Jangan** memakai `--accent` (`#3B82F6`) sebagai
latar tombol: rasio teks putih hanya 3.68:1 dan gagal AA.

---

## 4. Tipografi

| Peran | Ukuran | Berat |
|-------|--------|-------|
| Display (h1 hero) | 33 → 44 → 52px | 700, `-0.028em` |
| Judul bagian | 22px | 650 |
| Judul kartu | 15–16px | 650 |
| Body | 16px / 1.55 | 400 |
| Metadata | 11–13px | 500–650, uppercase berletter-spacing |

Angka (harga, spesifikasi, statistik) memakai `--font-mono` + `font-variant-numeric: tabular-nums`.

---

## 5. Bentuk & Elevasi

* Radius: `6 / 8 / 10 / 14 / 20 / pill`.
* Elevasi bertingkat: `--shadow-sm` (kartu diam) → `--shadow-md` (kartu terangkat) → `--shadow-lg` (hover).
* Garis aksen 2px di tepi atas header (`--header-accent`) sebagai penanda identitas.
* Chip filter berbentuk pil; kartu perangkat radius 14px dengan border 1px.

---

## 6. Komponen Kunci

| Komponen | Perilaku |
|----------|----------|
| Header | sticky, blur 16px, garis aksen 2px, elevasi naik saat digulir (`.is-scrolled`) |
| Nav | pil aktif dengan `--accent-soft` (bukan garis bawah) |
| Search | pil, fokus `--ring`, tombol gradient, pintasan `/` di ≥1120px |
| Kartu perangkat | hover: naik 3px + border aksen + zoom gambar 1.045 |
| Tabel banding | header sticky, sel pembeda diberi garis kiri aksen + teks aksen |
| Skip link | muncul saat fokus keyboard, biru-600 |

### 6.1 Header responsif

Tiga breakpoint, satu baris di semua lebar:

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

## 7. Verifikasi

Skrip QA ada di `scripts/qa/` (butuh server `next start` berjalan):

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

Status terakhir: **0 masalah kontras** (11 halaman × 2 tema), **0 overflow**,
**0 target sentuh < 30px**. Header: **16/16 kontras AA**, **keselarasan 0.0px**
di 9 lebar (320–1440px), **0 overflow**, **0 error konsol**.
