import AdminGate from '../AdminGate';
import AdminArticleIndex from '../artikel/AdminArticleIndex';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Berita' };

export default async function BeritaAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  return (
    <AdminGate loginRedirect>
      <AdminArticleIndex
        returnTo="/admin/berita"
        title="Berita"
        category="news"
        status={sp}
        description="Artikel kategori berita (news) — juga tampil di /artikel/kategori/news. Angka ringkasan status mencakup semua kategori."
      />
    </AdminGate>
  );
}
