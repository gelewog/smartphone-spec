import { NextResponse } from 'next/server';
import { isAuthenticated } from '@/lib/auth';
import { latestJob, startJob } from '@/lib/scrape-jobs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Snapshot job terakhir — dipakai UI untuk memulihkan state setelah reload. */
export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
  }
  return NextResponse.json({ snapshot: latestJob() });
}

/** Mulai job scraping baru. */
export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: 'Tidak terautentikasi.' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Body JSON tidak valid.' }, { status: 400 });
  }

  const { from, to, limit } = (body ?? {}) as Record<string, unknown>;
  const fromNum = Number(from);
  const toNum = Number(to);
  const limitNum = Number(limit);

  const result = startJob({
    from: Number.isFinite(fromNum) ? fromNum : 0,
    to: Number.isFinite(toNum) ? toNum : 0,
    limit: Number.isFinite(limitNum) ? limitNum : 10,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, snapshot: result.snapshot ?? null },
      { status: result.status ?? 409 },
    );
  }

  return NextResponse.json({ snapshot: result.snapshot }, { status: 202 });
}
