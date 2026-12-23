import { NextResponse } from 'next/server';
import { isAuthenticated } from '@/lib/auth';
import { getJob, requestCancel } from '@/lib/scrape-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Minta job berhenti setelah ID yang sedang diproses selesai. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
  }

  const { id } = await params;
  const ok = requestCancel(id);
  if (!ok) {
    return NextResponse.json(
      { error: 'Job tidak ditemukan atau sudah selesai.' },
      { status: 409 },
    );
  }
  return NextResponse.json({ snapshot: getJob(id) });
}
