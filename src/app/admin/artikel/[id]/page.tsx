import { notFound } from 'next/navigation';
import AdminGate from '../../AdminGate';
import ArticleForm from '../ArticleForm';
import { prisma } from '@/lib/prisma';
import { listCategories } from '@/lib/category';
import { loadDeviceOptions } from '../data';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Edit artikel' };

export default async function EditArticlePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dari?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  const [article, categories, devices] = await Promise.all([
    prisma.article.findUnique({ where: { id } }),
    listCategories(),
    loadDeviceOptions(),
  ]);
  if (!article) notFound();

  const returnTo = sp.dari === '/admin/berita' ? '/admin/berita' : '/admin/artikel';

  return (
    <AdminGate loginRedirect>
      <ArticleForm
        article={{
          id: article.id,
          slug: article.slug,
          title: article.title,
          excerpt: article.excerpt,
          body: article.body,
          category: article.category,
          status: article.status,
          author: article.author,
          coverUrl: article.coverUrl,
          deviceId: article.deviceId,
          publishedAt: article.publishedAt,
        }}
        categories={categories.map((c) => ({ slug: c.slug, name: c.name }))}
        devices={devices}
        returnTo={returnTo}
      />
    </AdminGate>
  );
}
