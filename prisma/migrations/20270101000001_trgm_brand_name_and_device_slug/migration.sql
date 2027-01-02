-- Index trigram untuk dua kolom yang dipakai predikat pencarian fuzzy.
--
-- Migrasi 20261224000001 sudah membuat index untuk `Device.model` dan
-- `Device.canonical_name`, tetapi query mencari di EMPAT kolom, bukan dua.
-- Tanpa index pada `Brand.name` dan `Device.slug`, kedua cabang itu jatuh ke
-- sequential scan, dan karena planner memilih BitmapOr hanya kalau SEMUA
-- cabangnya indexable, satu cabang tanpa index bisa membatalkan manfaat index
-- di cabang lain.
--
-- Kenapa `Device.slug` ikut dicari sama sekali: slug adalah bentuk yang paling
-- mungkin diketik pengguna dari URL (`/perangkat/samsung-galaxy-s24`), jadi
-- "galaxy-s24" harus menemukan perangkatnya.
--
-- Catatan operasional: index ini TIDAK terlihat oleh `prisma migrate status`
-- maupun `prisma db push` — keduanya hanya memahami schema Prisma, dan
-- `gin_trgm_ops` di luar itu. `prisma db push` akan MENGHAPUS index ini tanpa
-- peringatan. Karena itu ada `scripts/qa/check-trgm-index.py` yang memeriksa
-- langsung ke pg catalogs; jalankan setelah setiap `db push`.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_brand_name_gin
  ON "Brand" USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_device_slug_gin
  ON "Device" USING gin (slug gin_trgm_ops);
