/**
 * Pengelompokan varian — modul MURNI (tanpa `server-only`, tanpa DB).
 *
 * Kenapa ada: satu nama kanonik seperti "Redmi A7 Pro 4G" menaungi beberapa
 * baris `Device` yang berbeda SKU (wilayah rilis × storage). Semua baris itu
 * `published` dan saling tidak terhubung — katalog jadi menampilkan 7 kartu
 * berjudul sama. Opsi yang dipilih: **satu halaman induk per nama kanonik**
 * dengan pemilih varian, sisanya `draft` + `variantOfId` menunjuk induk.
 *
 * Semua keputusan yang perlu diuji (siapa induk, siapa varian, slug apa) ada
 * di sini supaya bisa dipakai BOTH oleh importer (`phonedb-import.ts`,
 * server-only) dan script backfill (`scripts/group_variants.ts`, tsx CLI).
 */

/** Data minimum yang dibutuhkan untuk memilih induk & menyusun grup. */
export interface VariantMember {
  id: string;
  slug: string;
  model: string;
  canonicalName: string | null;
  year: number;
  phonedbId: number | null;
  createdAt: Date;
  visibility: string;
  variantOfId: string | null;
  imageUrl: string | null;
  images: string[];
  ram: number | null;
  storage: number | null;
  batteryCapacity: number | null;
  displaySize: number | null;
  chipset: string | null;
}

/**
 * Kunci grup: merek + nama kanonik + tahun rilis.
 *
 * Tahun ikut jadi kunci karena "Redmi A7 4G" 2026 dan "Redmi A7 4G" 2024
 * adalah dua produk berbeda — menggabungkannya akan menyembunyikan generasi
 * lama di balik satu halaman. Nama kanonik dinormalkan ke huruf kecil supaya
 * kapitalisasi berbeda tidak memecah grup.
 *
 * Mengembalikan `null` bila nama kanonik kosong: tanpa nama kanonik tidak ada
 * dasar untuk menyatakan dua baris adalah produk yang sama.
 */
export function variantGroupKey(input: {
  brandId: string;
  canonicalName: string | null | undefined;
  year: number;
}): string | null {
  const canonical = input.canonicalName?.trim().toLowerCase();
  if (!canonical) return null;
  return `${input.brandId}::${canonical}::${input.year}`;
}

/**
 * Skor kelengkapan — dipakai memilih INDUK dari sebuah grup varian.
 *
 * Induk adalah baris yang tampil sebagai halaman publik, jadi yang paling
 * banyak datanya yang dipilih (foto, baterai, RAM, layar, chipset). Sama
 * dengan `completenessScore()` di `scripts/classify_devices.ts` supaya dua
 * jalur tidak memilih induk berbeda untuk grup yang sama.
 */
export function completenessScore(d: {
  imageUrl: string | null;
  images: string[];
  batteryCapacity: number | null;
  ram: number | null;
  displaySize: number | null;
  chipset: string | null;
}): number {
  let score = 0;
  if (d.imageUrl) score += 4;
  score += Math.min(d.images.length, 5); // maksimal 5 poin
  if (d.batteryCapacity != null) score += 2;
  if (d.ram != null) score += 2;
  if (d.displaySize != null) score += 2;
  if (d.chipset != null) score += 2;
  return score;
}

/**
 * Urutan deterministik: skor kelengkapan tertinggi → phonedbId terkecil →
 * slug terkecil. Tanpa tie-breaker yang stabil, dua kali impor bisa memilih
 * induk berbeda dan slug halaman publik ikut berubah.
 */
function compareCandidates(a: VariantMember, b: VariantMember): number {
  const byScore = completenessScore(b) - completenessScore(a);
  if (byScore !== 0) return byScore;
  const aId = a.phonedbId ?? Number.MAX_SAFE_INTEGER;
  const bId = b.phonedbId ?? Number.MAX_SAFE_INTEGER;
  if (aId !== bId) return aId - bId;
  return a.slug.localeCompare(b.slug);
}

/**
 * Pilih induk dari sekumpulan varian.
 *
 * `existingParentId` dihormati: kalau salah satu baris SUDAH ditandai induk
 * (mis. `variantOfId` baris lain menunjuk ke sana) dan skornya tidak lebih
 * buruk, induk tidak diganti. Ini mencegah impor berikutnya memindahkan
 * halaman publik ke slug lain hanya karena skor kelengkapan berubah tipis.
 */
export function pickVariantParent<T extends VariantMember>(
  members: T[],
  existingParentId?: string | null,
): T | null {
  if (members.length === 0) return null;

  const based = existingParentId
    ? members.find((m) => m.id === existingParentId)
    : undefined;

  const sorted = [...members].sort(compareCandidates);
  const best = sorted[0];

  if (based) {
    const basedIsUnchanged = based.variantOfId === null || based.variantOfId === undefined;
    // Pertahankan induk lama bila skornya masih setara dengan kandidat terbaik
    // (selisih 0) — hanya ganti kalau benar-benar kekurangan data.
    if (basedIsUnchanged && completenessScore(based) >= completenessScore(best)) {
      return based;
    }
  }
  return best;
}

/** Slug kanonik yang layak diindeks: `<brand-slug>-<canonical>`. */
export function canonicalSlugFor(brandSlug: string, canonicalName: string): string {
  const slugified = `${brandSlug}-${canonicalName}`
    .toLowerCase()
    .trim()
    // "+" pada "Redmi Note 13 Pro+" harus jadi "-plus", bukan dibuang:
    // tanpa itu slug bertabrakan dengan model non-plus.
    .replace(/\+/g, '-plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slugified;
}

export interface PlannedUpdate {
  id: string;
  visibility: 'published' | 'draft';
  variantOfId: string | null;
}

export interface VariantGroupPlan<T extends VariantMember> {
  parent: T;
  /** Varian lain, terurut seperti di pemilih (storage kecil → besar). */
  variants: T[];
  /** Hanya baris yang statusnya benar-benar perlu diubah. */
  updates: PlannedUpdate[];
}

/**
 * Susun rencana grup: siapa induk, siapa varian, dan update apa yang perlu
 * ditulis. Rencana yang SUDAH benar menghasilkan `updates` kosong — itulah
 * alasan fungsi ini idempoten dan aman dipanggil setiap impor.
 *
 * `protectedIds` = id yang tidak boleh diturunkan jadi `draft` (mis. baris
 * yang sudah `archived` atau sudah punya anak varian sendiri).
 */
export function planVariantGroup<T extends VariantMember>(
  members: T[],
  opts: { existingParentId?: string | null; protectedIds?: Set<string> } = {},
): VariantGroupPlan<T> | null {
  if (members.length < 2) return null;

  const parent = pickVariantParent(members, opts.existingParentId);
  if (!parent) return null;

  const variants = members
    .filter((m) => m.id !== parent.id)
    .sort((a, b) => {
      const aSt = a.storage ?? Number.MAX_SAFE_INTEGER;
      const bSt = b.storage ?? Number.MAX_SAFE_INTEGER;
      if (aSt !== bSt) return aSt - bSt;
      return a.slug.localeCompare(b.slug);
    });

  const updates: PlannedUpdate[] = [];
  if (parent.visibility !== 'published' || parent.variantOfId !== null) {
    updates.push({ id: parent.id, visibility: 'published', variantOfId: null });
  }
  for (const v of variants) {
    if (opts.protectedIds?.has(v.id)) continue;
    if (v.visibility === 'draft' && v.variantOfId === parent.id) continue;
    updates.push({ id: v.id, visibility: 'draft', variantOfId: parent.id });
  }

  return { parent, variants, updates };
}
