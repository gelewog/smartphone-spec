-- Pisahkan harga acuan rilis (PhoneDB) dari harga pasar (manual/admin).
-- Sebelumnya price_amount/price_currency/price_source/price_updated_at dipakai
-- untuk keduanya, sehingga harga RRP asing bisa terlihat seperti harga pasar
-- terverifikasi. Kolom release_* sekarang hanya untuk harga acuan sumber.

ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "release_price_amount" DECIMAL(14, 2);
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "release_price_currency" TEXT;
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "release_price_raw" TEXT;
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "release_price_source" TEXT;
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "release_price_at" TIMESTAMP(3);

-- Backfill baris lama: harga acuan lama pindah ke kolom release_*.
UPDATE "Device"
SET
  "release_price_amount"   = "price_amount",
  "release_price_currency" = "price_currency",
  "release_price_source"   = "price_source",
  "release_price_at"       = "price_updated_at"
WHERE "price_amount" IS NOT NULL;

-- price_source milik harga manual; sumber 'phonedb' bukan harga pasar.
UPDATE "Device" SET "price_source" = NULL WHERE "price_source" = 'phonedb';

ALTER TABLE "Device" DROP COLUMN IF EXISTS "price_amount";
ALTER TABLE "Device" DROP COLUMN IF EXISTS "price_currency";

-- Estimasi harga pasar (median listing marketplace, validasi di market-price.ts).
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "market_price_idr" DECIMAL(65, 30);
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "market_price_updated_at" TIMESTAMP(3);
ALTER TABLE "Device" ADD COLUMN IF NOT EXISTS "market_price_sample_count" INTEGER;

CREATE INDEX IF NOT EXISTS "Device_market_price_idr_idx" ON "Device"("market_price_idr");

-- Histori observasi harga pasar per device.
CREATE TABLE IF NOT EXISTS "PriceSnapshot" (
  "id"        TEXT NOT NULL,
  "deviceId"  TEXT NOT NULL,
  "source"    TEXT NOT NULL,
  "title"     TEXT NOT NULL,
  "price_idr" DECIMAL(65, 30) NOT NULL,
  "url"       TEXT,
  "seller"    TEXT,
  "taken_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PriceSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PriceSnapshot_deviceId_takenAt_idx"
  ON "PriceSnapshot"("deviceId", "taken_at");
CREATE INDEX IF NOT EXISTS "PriceSnapshot_source_idx"
  ON "PriceSnapshot"("source");
CREATE UNIQUE INDEX IF NOT EXISTS "PriceSnapshot_deviceId_source_url_takenAt_key"
  ON "PriceSnapshot"("deviceId", "source", "url", "taken_at");

ALTER TABLE "PriceSnapshot"
  ADD CONSTRAINT "PriceSnapshot_deviceId_fkey"
  FOREIGN KEY ("deviceId") REFERENCES "Device"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
