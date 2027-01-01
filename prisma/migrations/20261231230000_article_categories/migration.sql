-- Tabel kategori artikel.
--
-- Sebelumnya kategori hanya konstanta di `src/lib/article.ts`, sehingga
-- redaksi tidak bisa menambah kategori tanpa deploy ulang.
--
-- Catatan desain: `Article.category` TIDAK diberi foreign key ke tabel ini.
-- Artikel adalah arsip — kalau kategori dihapus atau di-rename dengan
-- `onDelete: Cascade`, artikel yang sudah terbit bisa ikut hilang. Slug
-- kategori yang tidak (lagi) ada tetap ditampilkan apa adanya.
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Category_name_key" ON "Category"("name");

-- CreateIndex
CREATE INDEX "Category_order_idx" ON "Category"("order");

-- Seed kategori bawaan yang sebelumnya hardcode di ARTICLE_CATEGORIES
-- (news, rumor, guide, review). Idempoten: aman dijalankan ulang.
INSERT INTO "Category" ("id", "slug", "name", "description", "order", "createdAt", "updatedAt")
VALUES
  ('cat_news',  'news',  'Berita',  'Kabar terbaru dari industri smartphone.', 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cat_rumor', 'rumor', 'Rumor',   'Kabar bocor yang belum terkonfirmasi.',   20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cat_guide', 'guide', 'Panduan', 'Cara memilih dan merawat smartphone.',    30, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cat_review','review','Ulasan',  'Ulasan mendalam berdasarkan pengujian.',   40, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
