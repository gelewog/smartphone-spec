import AdminGate from '../AdminGate';
import AdminArticleIndex from './AdminArticleIndex';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Artikel' };

export default async function ArtikelAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; err?: string }>;
}) {
  const sp = await searchParams;
  return (
    <AdminGate loginRedirect>
      <AdminArticleIndex
        returnTo="/admin/artikel"
        title="Artikel"
        status={sp}
      />
    </AdminGate>
  );
}
