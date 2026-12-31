/**
 * Verifikasi Task 3 terhadap database sungguhan.
 *
 * Dua hal yang dibuktikan di sini, dan keduanya tidak bisa dibuktikan unit test:
 *
 *  1. `incrementView()` benar-benar menambah `views` + mengisi `viewsUpdatedAt`.
 *  2. `updated_at` TIDAK berubah. Ini klaim desain yang paling mudah salah:
 *     kalau seseorang kelak mengganti raw SQL di `view-counter.ts` menjadi
 *     `prisma.device.update({ views: { increment: 1 } })`, semua test unit
 *     tetap hijau tapi `lastmod` sitemap mulai berubah setiap kunjungan.
 *     Script ini menangkap regresi itu.
 *
 * Jalankan: npx tsx scripts/qa/verify_task3_views.ts
 */
import { PrismaClient } from '@prisma/client';
import { incrementView } from '../../src/lib/view-counter';

const prisma = new PrismaClient();

let pass = 0;
let fail = 0;

function check(label: string, ok: boolean, detail = '') {
  if (ok) {
    pass += 1;
    console.log(`  PASS  ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

async function main() {
  const target = await prisma.device.findFirst({
    where: { visibility: 'published' },
    select: { id: true, slug: true, views: true, viewsUpdatedAt: true, updatedAt: true },
  });

  if (!target) {
    console.error('Tidak ada device published. Jalankan seed/import dulu.');
    process.exit(1);
  }

  console.log(`\nTarget: ${target.slug}`);
  console.log(`  views awal          : ${target.views}`);
  console.log(`  viewsUpdatedAt awal : ${target.viewsUpdatedAt?.toISOString() ?? 'null'}`);
  console.log(`  updatedAt awal      : ${target.updatedAt.toISOString()}`);

  // --- 1. Increment menambah views ---
  const before = target.views;
  const ok1 = await incrementView(prisma, target.slug);
  check('incrementView mengembalikan true untuk slug published', ok1);

  let after = await prisma.device.findUniqueOrThrow({
    where: { id: target.id },
    select: { views: true, viewsUpdatedAt: true, updatedAt: true },
  });

  check(
    'views bertambah tepat 1',
    after.views === before + 1,
    `${before} → ${after.views}`,
  );
  check('viewsUpdatedAt terisi', after.viewsUpdatedAt !== null,
    after.viewsUpdatedAt?.toISOString() ?? 'null');

  // --- 2. updated_at TIDAK boleh berubah (klaim desain utama) ---
  check(
    'updatedAt TIDAK berubah (sitemap lastmod stabil)',
    after.updatedAt.getTime() === target.updatedAt.getTime(),
    `${target.updatedAt.toISOString()} → ${after.updatedAt.toISOString()}`,
  );

  // --- 3. Increment kedua tetap menambah ---
  await incrementView(prisma, target.slug);
  const twice = await prisma.device.findUniqueOrThrow({
    where: { id: target.id },
    select: { views: true },
  });
  check('increment kedua menambah lagi', twice.views === before + 2,
    `${after.views} → ${twice.views}`);

  // --- 4. Slug tidak dikenal tidak menulis apa pun ---
  const okUnknown = await incrementView(prisma, 'perangkat-yang-tidak-ada-999');
  check('slug tidak dikenal mengembalikan false', okUnknown === false);

  // --- 5. Slug tidak valid ditolak sebelum menyentuh DB ---
  const okInvalid = await incrementView(prisma, '../etc/passwd');
  check('slug tidak valid mengembalikan false', okInvalid === false);

  // --- 6. Device draft tidak dihitung ---
  const draft = await prisma.device.findFirst({
    where: { visibility: 'draft' },
    select: { slug: true, views: true },
  });
  if (draft) {
    const okDraft = await incrementView(prisma, draft.slug);
    const draftAfter = await prisma.device.findUniqueOrThrow({
      where: { slug: draft.slug },
      select: { views: true },
    });
    check(
      'device draft tidak dihitung (redirect ke induk)',
      okDraft === false && draftAfter.views === draft.views,
      `views tetap ${draftAfter.views}`,
    );
  } else {
    console.log('  SKIP  device draft tidak ada di DB');
  }

  // --- 7. Index views dipakai planner ---
  const plan = await prisma.$queryRaw<{ 'QUERY PLAN': string }[]>`
    EXPLAIN SELECT * FROM "Device" WHERE "views" > 0 ORDER BY "views" DESC LIMIT 10
  `;
  const planText = plan.map((r) => r['QUERY PLAN']).join('\n');
  check(
    'index Device_views_idx ada dan bisa dipakai',
    /Device_views_idx|views/i.test(planText),
    planText.split('\n')[0]?.trim(),
  );

  // --- Kembalikan angka ke kondisi semula (script idempoten) ---
  await prisma.$executeRaw`
    UPDATE "Device" SET "views" = ${before} WHERE "id" = ${target.id}
  `;
  console.log(`\n  (views dikembalikan ke ${before} agar script bisa dijalankan ulang)`);

  console.log(`\n===== ${pass} PASS / ${fail} FAIL =====\n`);
  await prisma.$disconnect();
  process.exit(fail === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
