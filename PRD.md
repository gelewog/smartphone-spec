# PRD — Smartphone Specification Platform (GSMArena-style)

**Project:** smartphone-spec  
**Owner:** Kurniawan Aditya (gelewog)  
**Status:** Draft v1.0  
**Created:** 19 Desember 2026

---

## 1. Ringkasan Eksekutif

Platform spesifikasi smartphone sekelas GSMArena: katalog ponsel terstruktur, alat perbandingan sisi-by-sisi, dan halaman detail spesifikasi per perangkat. Target audiens: konsumen, peneliti teknologi, dan pembanding produk. Fokus pada kecepatan akses, data terstruktur, dan pengalaman mobile-first.

---

## 2. Masalah yang Dipecahkan

- Data spesifikasi smartphone tersebar di banyak sumber, sulit dibandingkan secara cepat.
- Banyak situs spesifikasi bermuatan iklan berlebihan dan loading lambat, terutama di mobile.
- Tidak ada alat perbandingan cepat yang ringan dan responsif untuk perangkat genggam.

---

## 3. Tujuan Produk

| Tujuan | Metrik Sukses |
|--------|---------------|
| Katalog spesifikasi smartphone terstruktur | 1000+ perangkat dalam 6 bulan |
| Perbandingan sisi-by-sisi ≤ 3 perangkat | < 2 detik render |
| Halaman detail spesifikasi per perangkat | Lighthouse ≥ 90 (performance, accessibility) |
| Mobile-first responsif | 100% layar < 768px usable |
| Pencarian & filter cepat | < 300ms response |

---

## 4. Pengguna Target

| Segment | Kebutuhan |
|---------|-----------|
| Konsumen umum | Bandingkan spesifikasi sebelum beli |
| Peneliti teknologi | Data teknis terstruktur, export-friendly |
| Pengembang / integrator | API spesifikasi untuk aplikasi pihak ketiga |

---

## 5. Fitur Utama

### 5.1 Katalog Perangkat
- Daftar semua smartphone dengan merk, model, tahun rilis.
- Halaman detail per perangkat: layar, prosesor, RAM, storage, kamera, baterai, konektivitas, dimensi, bobot.
- Gambar perangkat (placeholder atau upload admin).

### 5.2 Pencarian & Filter
- Cari berdasarkan merk, model, tahun, rentang harga.
- Filter: RAM, storage, ukuran layar, kapasitas baterai, 5G, NFC, dll.
- Sortir: terbaru, harga, nama, popularitas.

### 5.3 Alat Perbandingan
- Bandingkan maksimal 3 perangkat secara sisi-by-sisi.
- Tabel spesifikasi perbaris dengan highlight perbedaan.
- Export perbandingan ke JSON / CSV.

### 5.4 Halaman Detail Perangkat
- Ringkasan spesifikasi utama (hero spec).
- Tabel lengkap per kategori (Display, Platform, Memory, Camera, Battery, Comms, Body).
- Tanggal rilis, status (released / upcoming / discontinued).

### 5.5 Admin (CMS sederhana)
- Tambah / edit / hapus perangkat dan spesifikasi.
- Upload gambar perangkat (maks 10MB).
- Kelola merk dan kategori.

---

## 6. Fitur Tidak Prioritas (Post-MVP)

- Ulasan dan rating pengguna.
- Komentar dan diskusi per perangkat.
- Notifikasi push harga.
- Aplikasi mobile native (PWA saja untuk MVP).
- Integrasi e-commerce / beli langsung.

---

## 7. Spesifikasi Teknis

| Komponen | Pilihan |
|----------|---------|
| Frontend | Next.js 15 (App Router, React 19, TypeScript) |
| Backend | Next.js Route Handlers / Server Actions |
| Database | PostgreSQL 16 (+ pg_trgm / FTS untuk pencarian) |
| ORM | Prisma (schema-first, migrasi versi) |
| Penyimpanan berkas | File sistem lokal (public/uploads/) via Server Actions |
| API | REST JSON via Route Handlers |
| PWA | Service worker (next-pwa atau manual) untuk offline catalog |
| Styling | CSS Modules + CSS variables (token sistem DESIGN.md) |

---

## 8. Persyaratan Non-Fungsional

- **Kecepatan:** Halaman detail < 1 detik TTFB.
- **Aksesibilitas:** WCAG 2.1 AA (kontras, navigasi keyboard, ARIA).
- **Keamanan:** Sanitasi input, rate limiting pada endpoint publik, CSRF protection.
- **Skalabilitas:** Mendukung 10.000+ perangkat tanpa degradasi pencarian.

---

## 9. Roadmap (Fase)

| Fase | Waktu | Cakupan |
|------|-------|---------|
| MVP | 4 minggu | Katalog, detail, pencarian, filter, perbandingan dasar |
| v1.1 | 2 minggu | Admin CMS, upload gambar, export JSON/CSV |
| v1.2 | 3 minggu | PWA, favorit, history perbandingan |
| v2.0 | 6 minggu | API publik, integrasi harga, ulasan pengguna |

---

## 10. Kriteria Terima (MVP)

- [ ] Halaman katalog menampilkan daftar perangkat dengan filter dan pencarian.
- [ ] Halaman detail menampilkan semua spesifikasi per kategori.
- [ ] Alat perbandingan mendukung hingga 3 perangkat sekaligus.
- [ ] Responsif pada layar ≥ 320px lebar.
- [ ] Lighthouse accessibility ≥ 90.
- [ ] Admin dapat menambah dan mengedit perangkat.

---

## 11. Risiko & Mitigasi

| Risiko | Mitigasi |
|--------|----------|
| Data spesifikasi tidak akurat | Sumber data terverifikasi, admin review sebelum publish |
| Loading lambat pada katalog besar | Paginasi, indeks database, lazy-load gambar |
| Konflik nama perangkat (varian regional) | Unique constraint pada slug merk + model |

---

*Dokumen ini adalah PRD awal. Perubahan scope harus disetujui oleh pemilik produk sebelum implementasi.*