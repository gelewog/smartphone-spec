# SmartSpec — Platform Spesifikasi Smartphone

Platform spesifikasi smartphone sekelas GSMArena. Dibangun dengan **Next.js 15
(App Router) + React 19 + TypeScript**, **PostgreSQL 16 + Prisma**, **CSS Modules
+ CSS variables**, **PWA**, dan **Admin CMS**.

## Fitur

- **Katalog** — daftar perangkat dengan pencarian (merk/model), filter (merek,
  status), dan pengurutan (terbaru, harga, nama).
- **Detail perangkat** — spesifikasi lengkap per kategori: Display, Platform,
  Memory, Camera, Battery, Comms, Body.
- **Perbandingan** — hingga 3 perangkat berdampingan, perbedaan disorot otomatis,
  ekspor hasil ke **JSON** / **CSV**.
- **Admin CMS** — tambah/edit/hapus perangkat, upload gambar (maks 10MB),
  autentikasi kata sandi.
- **Seed data** — 14 perangkat nyata dengan spesifikasi akurat.
- **Responsif 320px+** dan **WCAG 2.1 AA** (kontras, keyboard, ARIA, skip link).
- **PWA** — service worker + manifest untuk katalog offline.

## Struktur

```
src/
  app/
    page.tsx                 # Home (hero + perangkat terbaru)
    katalog/                 # Katalog + pencarian + filter + sortir
    perangkat/[slug]/        # Detail perangkat
    banding/                 # Alat perbandingan + export
    tentang/                 # Halaman tentang
    admin/                   # CMS (login, daftar, form tambah/edit)
    layout.tsx               # Root layout + header/footer
    globals.css              # Design tokens (CSS variables dari DESIGN.md)
  lib/
    prisma.ts                # Prisma client singleton
    auth.ts                  # Autentikasi admin (cookie session)
    utils.ts                 # Helper (slugify, format harga, dll.)
    specs.ts                 # Pembangun tabel spesifikasi
prisma/
  schema.prisma              # Model Brand & Device
  seed.ts                    # Seed data 14 perangkat
public/
  manifest.webmanifest       # PWA manifest
  sw.js                      # Service worker
  icon.svg / icon-*.png      # Ikon PWA
```

## Menjalankan

### Prasyarat

- Node.js 20+ (direkomendasikan 22)
- PostgreSQL 16 berjalan

### 1. Konfigurasi

```bash
cp .env.example .env
# edit DATABASE_URL dan ADMIN_PASSWORD
```

### 2. Install & setup database

```bash
npm install
npm run db:setup    # prisma db push + seed
```

### 3. Jalankan

```bash
# Development
npm run dev

# Production
npm run build
npm run start
```

Aplikasi berjalan di `http://localhost:3000`.

### Admin

Buka `http://localhost:3000/admin` dan masuk dengan `ADMIN_PASSWORD` yang
dikonfigurasi di `.env` (default seed: `admin123`).

## Variabel Lingkungan

| Nama             | Keterangan                              |
|------------------|------------------------------------------|
| `DATABASE_URL`   | URL koneksi PostgreSQL                   |
| `ADMIN_PASSWORD` | Kata sandi untuk mengakses Admin CMS     |

## Spesifikasi Teknis

- Next.js 15 App Router (Server Components + Server Actions)
- React 19 + TypeScript 5 (strict)
- Prisma 6 (PostgreSQL)
- CSS Modules + token CSS variables (mengikuti `DESIGN.md`)
- PWA (service worker + manifest)
- Aksesibilitas WCAG 2.1 AA