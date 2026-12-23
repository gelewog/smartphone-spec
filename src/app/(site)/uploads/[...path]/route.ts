import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import { readFile, stat } from 'fs/promises';

export const dynamic = 'force-dynamic';

const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads');

// SVG sengaja tidak diizinkan: file SVG dapat memuat <script> dan akan
// dieksekusi sebagai same-origin, sehingga menjadi vektor stored XSS.
const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

function extContentType(ext: string): string | null {
  return CONTENT_TYPES[ext.toLowerCase()] ?? null;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await params;
  const rel = segments.join('/');

  // Tolak path traversal: normalisasi dan pastikan tetap di dalam public/uploads.
  const resolved = path.resolve(UPLOADS_DIR, rel);
  const rootWithSep = UPLOADS_DIR.endsWith(path.sep)
    ? UPLOADS_DIR
    : UPLOADS_DIR + path.sep;
  if (resolved !== UPLOADS_DIR && !resolved.startsWith(rootWithSep)) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentType = extContentType(ext);
  if (!contentType) {
    return new NextResponse('Not Found', { status: 404 });
  }

  try {
    const st = await stat(resolved);
    if (!st.isFile()) {
      return new NextResponse('Not Found', { status: 404 });
    }
    const data = await readFile(resolved);
    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Content-Length': String(st.size),
        // Cegah browser menebak tipe lain (mis. HTML) dari isi file.
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  } catch {
    return new NextResponse('Not Found', { status: 404 });
  }
}