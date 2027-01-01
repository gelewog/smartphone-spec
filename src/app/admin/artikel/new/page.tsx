import AdminGate from '../../AdminGate';
import ArticleForm from '../ArticleForm';
import { listCategories } from '@/lib/category';
import { loadDeviceOptions } from '../data';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Tulis artikel' };

export default async function NewArticlePage({
  searchParams,
}: {
  searchParams: Promise<{ kategori?: string; dari?: string }>;
}) {
  const sp = await searchParams;
  const [categories, devices] = await Promise.all([
    listCategories(),
    loadDeviceOptions(),
  ]);

  // `/admin/berita/new` mengirim `dari=/admin/berita` supaya tombol simpan
  // kembali ke sana, bukan ke `/admin/artikel`.
  const returnTo = sp.dari === '/admin/berita' ? '/admin/berita' : '/admin/artikel';

  return (
    <AdminGate loginRedirect>
      <ArticleForm
        article={null}
        categories={categories.map((c) => ({ slug: c.slug, name: c.name }))}
        devices={devices}
        returnTo={returnTo}
        defaultCategory={sp.kategori}
      />
    </AdminGate>
  );
}
