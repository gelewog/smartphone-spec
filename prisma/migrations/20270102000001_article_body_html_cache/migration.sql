--
-- Cache HTML body artikel.
--
-- Kenapa perlu: halaman `/artikel/<slug>` memakai `dynamic = 'force-dynamic'`,
-- jadi SETIAP request membaca `Article.body` lalu memparse Markdown menjadi
-- HTML. Sekarang body ditulis dalam Markdown (editor kaya), sehingga parse itu
-- terjadi puluhan kali per menit untuk artikel yang sama dengan hasil identik.
--
-- `bodyHtml` = hasil render terakhir, `bodyHash` = SHA-256 dari `body`
-- ternormalisasi (terikat versi renderer). Cache dipakai hanya bila hash masih
-- cocok; kalau tidak, HTML dibangkitkan ulang dari `body`. Artinya kolom ini
-- murni turunan dan selalu boleh di-null-kan tanpa kehilangan data.
--
-- Keduanya NULLABLE dan dibiarkan NULL untuk baris lama: artikel existing
-- langsung benar karena jalur render ulang selalu tersedia, jadi tidak perlu
-- backfill saat migrasi. Baris terisi sendiri pada penyimpanan berikutnya.
ALTER TABLE "Article" ADD COLUMN "bodyHtml" TEXT,
ADD COLUMN "bodyHash" TEXT;
