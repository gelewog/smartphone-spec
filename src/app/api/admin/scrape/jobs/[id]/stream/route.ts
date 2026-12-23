import { isAuthenticated } from '@/lib/auth';
import { getJob, subscribe } from '@/lib/scrape-jobs';
import type { JobEvent } from '@/lib/scrape-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 15_000;

/**
 * Server-Sent Events untuk progres job.
 *
 * SSE dipilih (bukan polling) karena progres datang beberapa kali per detik
 * saat mengunduh gallery — polling akan boros dan tetap terasa tersendat.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthenticated())) {
    return new Response('Tidak terautentikasi.', { status: 401 });
  }

  const { id } = await params;
  if (!getJob(id)) {
    return new Response('Job tidak ditemukan.', { status: 404 });
  }

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const send = (event: JobEvent) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (heartbeat) clearInterval(heartbeat);
        unsubscribe?.();
        try {
          controller.close();
        } catch {
          // Sudah ditutup oleh sisi klien.
        }
      };

      unsubscribe = subscribe(id, (event) => {
        send(event);
        // Job yang sudah final: tutup stream setelah snapshot terakhir
        // terkirim, supaya browser tidak menggantung koneksi.
        if (
          event.type === 'snapshot' &&
          event.snapshot.status !== 'running'
        ) {
          setTimeout(cleanup, 50);
        }
      });

      if (!unsubscribe) {
        send({ type: 'ping', at: Date.now() });
        cleanup();
        return;
      }

      // Komentar heartbeat menjaga koneksi tetap hidup melewati proxy yang
      // memutus koneksi idle.
      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          cleanup();
        }
      }, HEARTBEAT_MS);
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat);
      unsubscribe?.();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
