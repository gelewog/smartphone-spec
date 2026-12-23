import AdminGate from '../AdminGate';
import ScrapeClient from '../ScrapeClient';
import { scrapeInfoAction, type ScrapeInfo } from '../actions';
import { isAuthenticated } from '@/lib/auth';
import { latestJob } from '@/lib/scrape-jobs';
import type { JobSnapshot } from '@/lib/scrape-types';

export const metadata = { title: 'Import phonedb.net — Admin' };

export default async function ScrapePage() {
  // Penting: hanya panggil action bila sudah login. `requireAuth()` di dalam
  // action memakai `redirect()` yang akan "tertelan" oleh try/catch di sini.
  let info: ScrapeInfo | null = null;
  let job: JobSnapshot | null = null;
  if (await isAuthenticated()) {
    try {
      info = await scrapeInfoAction();
    } catch {
      info = null;
    }
    // Job terakhir dikirim dari server agar konsol langsung terisi setelah
    // reload (tidak perlu menunggu fetch pertama di klien).
    job = latestJob();
  }

  return (
    <AdminGate>
      <ScrapeClient info={info} initialJob={job} />
    </AdminGate>
  );
}
