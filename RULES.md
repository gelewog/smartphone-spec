# Project Rules — smartphone-spec

Aturan kerja untuk seluruh perubahan di proyek ini. Jika aturan bertentangan, ikuti urutan: permintaan eksplisit pemilik proyek → aturan keamanan dan integritas data → spesifikasi di `PRD.md` dan `DESIGN.md` → aturan ini.

## 1. Scope dan cara kerja

- Kerjakan hanya di workspace `smartphone-spec`; jangan mengubah file di luar workspace.
- Baca file dan pola yang relevan sebelum mengubah kode. Jangan menebak struktur, kontrak API, atau perilaku yang belum diverifikasi.
- Buat perubahan terkecil yang memenuhi kebutuhan. Hindari abstraksi, dependency, atau fitur yang tidak diminta.
- Pertahankan perilaku yang sudah ada kecuali perubahan memang memerlukannya.
- Jangan mengubah atau menghapus data, migrasi, test, maupun konfigurasi untuk menyembunyikan kegagalan.
- Jangan menaruh secret, credential, data pribadi, atau nilai environment sensitif di source control, log, maupun output.

## 2. Stack dan arsitektur

- Gunakan stack proyek: Next.js 15 App Router, React 19, TypeScript, Prisma, dan PostgreSQL.
- Ikuti pola route, komponen, query, dan validasi yang sudah dipakai pada area terkait. Jangan menambah framework atau dependency tanpa kebutuhan terukur dan persetujuan.
- Gunakan Server Components secara default. Jadikan komponen Client hanya saat membutuhkan interaksi atau API browser.
- Gunakan Route Handlers/Server Actions sesuai pola proyek. Validasi semua input pada boundary server; jangan percaya input browser.
- Akses database melalui Prisma dan pola yang sudah ada. Gunakan query terparameterisasi; jangan menyusun SQL dengan input mentah.
- Jangan mengubah schema database atau menjalankan operasi yang berpotensi menghapus/mengganti data tanpa memahami dampak dan meminta persetujuan bila perlu.
- Jangan menonaktifkan validasi TLS atau pemeriksaan sertifikat untuk mengatasi masalah jaringan.

## 3. TypeScript dan kualitas kode

- Pertahankan TypeScript strict; hindari `any`, `@ts-ignore`, dan non-null assertion kecuali ada alasan yang jelas dan aman.
- Beri tipe eksplisit pada boundary dan logika domain bila meningkatkan kejelasan; jangan menambah tipe berlebihan untuk nilai sederhana yang sudah diinferensikan dengan aman.
- Tangani error secara spesifik. Jangan menelan exception atau mengembalikan sukses palsu.
- Hindari duplikasi baru; gunakan helper yang sudah ada sebelum membuat helper baru.
- Hapus kode mati yang menjadi tidak terpakai akibat perubahan, tanpa melakukan refactor di luar scope.

## 4. UI, CSS, dan aksesibilitas

- Ikuti token, tema light/dark, komponen, dan konvensi di `DESIGN.md`.
- Gunakan CSS Modules dan CSS custom properties yang sudah tersedia. Jangan menambahkan warna hex/rgba sembarang di module CSS; gunakan token sistem.
- Bangun mobile-first; layout harus tetap dapat dipakai mulai lebar 320px dan tidak menimbulkan overflow horizontal.
- Jaga aksesibilitas: semantic HTML, keyboard access, focus yang terlihat, label kontrol, serta ARIA hanya bila diperlukan.
- Jangan menghapus `prefers-reduced-motion` atau dukungan tema yang sudah ada.
- Jangan memakai inline style untuk aturan styling biasa bila CSS Module dapat digunakan.

## 5. Data, scraping, dan impor

- Jangan mengarang spesifikasi perangkat. Pertahankan provenance/sumber data dan alur review yang sudah ada.
- Perlakukan nama, slug, dan grup varian sebagai data domain. Gunakan fungsi grouping/import yang sudah ada; jangan membuat jalur impor paralel yang melewati aturan grouping.
- Operasi impor/backfill harus aman untuk dijalankan ulang bila pola proyek mendukungnya; jangan menimpa data yang ada tanpa aturan eksplisit.
- Untuk scraping, ikuti pembatasan akses sumber, rate limit, dan verifikasi TLS. Jangan mengakali kontrol akses sumber.
- Jalankan dry-run atau preview bila tersedia sebelum operasi bulk yang memengaruhi database.

## 6. Environment dan perintah proyek

- Node.js proyek berada di `$HOME/.nvm/versions/node/v22.22.3/bin`; tambahkan ke `PATH` bila shell tidak menemukannya.
- Environment induk dapat mewariskan `DATABASE_URL` yang bukan URL PostgreSQL. Sebelum menjalankan Node, Prisma, `npm`, atau `tsx`, gunakan `unset DATABASE_URL` bila nilai itu berasal dari environment induk; pastikan konfigurasi database proyek yang benar tersedia secara aman.
- Environment induk dapat mewariskan `PORT=8123`. Untuk menjalankan proyek lokal pada port 3000, set `PORT=3000` secara eksplisit.
- Jangan mencetak isi `.env`, secret, atau credential saat memeriksa environment.
- Perintah package yang tersedia didefinisikan di `package.json`; gunakan nama script yang ada, jangan mengasumsikan script lain.
- `npm run db:push` mengubah schema database. Jangan jalankan pada database yang tidak dipastikan sebagai target lokal/aman.

## 7. Testing dan verifikasi

- Tambahkan atau perbarui test untuk perubahan perilaku yang dapat diuji, mengikuti Vitest dan pola di `tests/`.
- Jalankan test terkait atau seluruh suite dengan `npm test`.
- Jalankan `npm run build` untuk perubahan kode aplikasi sebelum menyatakan tugas selesai.
- Untuk perubahan UI, verifikasi tema light/dark, breakpoint relevan, keyboard/focus, dan tidak ada error browser bila tooling tersedia.
- Untuk perubahan database/import, verifikasi validasi, idempotensi yang relevan, serta dampak pada data sebelum menyatakan aman.
- Laporkan hasil verifikasi berdasarkan output nyata. Sebutkan test/build yang gagal dan jangan mengklaim lolos jika belum dijalankan.

## 8. Git dan penyelesaian

- Jangan melakukan commit, push, deploy, atau operasi destruktif kecuali diminta.
- Jangan memasukkan file build, cache, database lokal, screenshot, atau secret ke commit tanpa permintaan dan alasan yang jelas.
- Pada ringkasan akhir, sebutkan file yang diubah (path relatif), perubahan utama, dan pemeriksaan yang benar-benar dijalankan.
