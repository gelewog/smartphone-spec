/**
 * Serializer ProseMirror/Tiptap JSON → Markdown.
 *
 * MENGAPA MENULIS SENDIRI, BUKAN `tiptap-markdown`:
 * paket itu (0.9.0) dibangun untuk Tiptap v2 dan menarik `markdown-it`
 * sebagai parser kedua. Kita hanya butuh ARAH KELUAR (editor → Markdown);
 * arah masuk sudah ditangani `marked` di `article-markdown.ts`. Satu arah
 * keluar yang kita tulis sendiri berarti satu perilaku yang bisa diuji tanpa
 * DOM, dan format simpanan tidak bergantung pada versi paket pihak ketiga.
 *
 * BATASAN YANG DISENGAJA:
 * hanya node/mark yang juga didukung renderer HTML kita. Kalau kelak editor
 * menambah node baru (tabel, embed), serializer ini HARUS ikut diperbarui —
 * kalau tidak, node itu akan hilang saat disimpan. `collectUnsupportedNodes`
 * disediakan supaya kekeliruan itu bisa dideteksi lewat tes.
 */

export type ProseMirrorMark = {
  type: string;
  attrs?: Record<string, unknown> | null;
};

export type ProseMirrorNode = {
  type: string;
  attrs?: Record<string, unknown> | null;
  content?: ProseMirrorNode[];
  text?: string;
  marks?: ProseMirrorMark[];
};

/** Node yang boleh muncul di dokumen artikel. */
export const SUPPORTED_NODE_TYPES = [
  'doc',
  'paragraph',
  'text',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'hardBreak',
  'image',
] as const;

/** Mark yang boleh muncul pada teks. */
export const SUPPORTED_MARK_TYPES = ['bold', 'italic', 'strike', 'code', 'link'] as const;

const SUPPORTED_NODES = new Set<string>(SUPPORTED_NODE_TYPES);
const SUPPORTED_MARKS = new Set<string>(SUPPORTED_MARK_TYPES);

/** Kedalaman heading terkecil yang boleh dipakai (halaman sudah punya h1). */
const MIN_HEADING_LEVEL = 2;
const MAX_HEADING_LEVEL = 6;

const LIST_INDENT = '  ';

/**
 * Karakter yang harus di-escape agar teks biasa tidak berubah makna saat
 * diparse kembali sebagai Markdown.
 *
 * `&` dan `"` sengaja TIDAK di-escape: keduanya tidak bermakna di Markdown
 * dan escaping hanya membuat teks simpanan sulit dibaca.
 */
function escapeText(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, '\\$1');
}

function attrString(attrs: Record<string, unknown> | null | undefined, key: string): string {
  const value = attrs?.[key];
  return typeof value === 'string' ? value : '';
}

/** Teks kode ditulis apa adanya; hanya pagar backtick yang perlu dilebarkan. */
function codeSpan(text: string): string {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longestRun + 1);
  // CommonMark butuh satu spasi pemisah bila isi diawali/diakhiri backtick.
  const padded = text.startsWith('`') || text.endsWith('`') ? ` ${text} ` : text;
  return `${fence}${padded}${fence}`;
}

/** `[teks](href)` — teks dan href di-escape agar kurung siku tidak memutus tautan. */
function linkMark(inner: string, href: string, title: string): string {
  const target = href.replace(/\s/g, '%20');
  const titlePart = title === '' ? '' : ` "${title.replace(/"/g, '\\"')}"`;
  return `[${inner}](${target}${titlePart})`;
}

function unwrap(text: string, marker: string): string {
  // Penanda tidak boleh menempel di spasi: `** tebal **` tidak dikenali
  // sebagai tebal oleh CommonMark. Spasi dipindah ke luar penanda.
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  if (match === null) return text;
  const [, lead, core, trail] = match;
  if (core === '') return text;
  return `${lead}${marker}${core}${marker}${trail}`;
}

function serializeInline(nodes: ProseMirrorNode[] | undefined): string {
  if (!nodes || nodes.length === 0) return '';

  let out = '';
  for (const node of nodes) {
    if (node.type === 'hardBreak') {
      // Backslash di akhir baris = hard break di CommonMark. Dipilih karena
      // `normalizeMarkdown` membuang spasi di ujung baris, jadi varian
      // "dua spasi" akan hilang saat disimpan.
      out += '\\\n';
      continue;
    }

    if (node.type === 'image') {
      const src = attrString(node.attrs, 'src');
      if (src === '') continue;
      const alt = attrString(node.attrs, 'alt').replace(/[[\]]/g, '');
      const title = attrString(node.attrs, 'title');
      const titlePart = title === '' ? '' : ` "${title.replace(/"/g, '\\"')}"`;
      out += `![${alt}](${src.replace(/\s/g, '%20')}${titlePart})`;
      continue;
    }

    if (node.type !== 'text') continue;

    const raw = node.text ?? '';
    if (raw === '') continue;

    const marks = node.marks ?? [];
    const isCode = marks.some((mark) => mark.type === 'code');
    let piece = isCode ? codeSpan(raw) : escapeText(raw);

    // Urutan tetap: makin dalam makin di luar, supaya hasilnya stabil dan
    // `**` + `_` tidak saling memutus.
    const italic = marks.some((mark) => mark.type === 'italic');
    const bold = marks.some((mark) => mark.type === 'bold');
    const strike = marks.some((mark) => mark.type === 'strike');
    const link = marks.find((mark) => mark.type === 'link');

    if (isCode === false && strike) piece = unwrap(piece, '~~');
    if (isCode === false && italic) piece = unwrap(piece, '_');
    if (isCode === false && bold) piece = unwrap(piece, '**');
    if (link) {
      const href = attrString(link.attrs, 'href');
      if (href !== '') piece = linkMark(piece, href, attrString(link.attrs, 'title'));
    }

    out += piece;
  }

  return out;
}

function indentLines(lines: string[], depth: number): string[] {
  if (depth === 0) return lines;
  const pad = LIST_INDENT.repeat(depth);
  return lines.map((line) => (line === '' ? line : pad + line));
}

/** Satu blok → beberapa baris Markdown (belum diberi indentasi daftar). */
function blockToLines(node: ProseMirrorNode): string[] {
  switch (node.type) {
    case 'paragraph': {
      const text = serializeInline(node.content);
      // Teks kosong tetap butuh satu baris kosong sebagai pemisah blok,
      // kalau tidak paragraf berikutnya akan menempel ke paragraf sebelumnya.
      return text === '' ? [''] : text.split('\n');
    }

    case 'heading': {
      const rawLevel = Number(node.attrs?.level ?? MIN_HEADING_LEVEL);
      const level = Math.min(Math.max(Number.isFinite(rawLevel) ? rawLevel : MIN_HEADING_LEVEL, MIN_HEADING_LEVEL), MAX_HEADING_LEVEL);
      return [`${'#'.repeat(level)} ${serializeInline(node.content)}`.trimEnd()];
    }

    case 'codeBlock': {
      const code = (node.content ?? []).map((child) => child.text ?? '').join('');
      const language = attrString(node.attrs, 'language');
      return ['```' + language, ...code.replace(/\n+$/, '').split('\n'), '```'];
    }

    case 'blockquote': {
      const inner = blocksToLines(node.content ?? [], 0);
      // Baris kosong di dalam kutipan harus tetap jadi `>` agar blok tidak
      // terpecah dua saat diparse ulang.
      return inner.map((line) => (line === '' ? '>' : `> ${line}`));
    }

    case 'horizontalRule':
      return ['---'];

    case 'image': {
      const src = attrString(node.attrs, 'src');
      if (src === '') return [];
      const alt = attrString(node.attrs, 'alt').replace(/[[\]]/g, '');
      return [`![${alt}](${src.replace(/\s/g, '%20')})`];
    }

    case 'bulletList':
    case 'orderedList':
      return listToLines(node);

    case 'hardBreak':
      return ['\\'];

    default:
      // Node tak dikenal: turunkan saja isinya agar tidak hilang diam-diam.
      return node.content ? blocksToLines(node.content, 0) : [];
  }
}

function listToLines(node: ProseMirrorNode): string[] {
  const ordered = node.type === 'orderedList';
  const rawStart = Number(node.attrs?.start ?? 1);
  const start = Number.isFinite(rawStart) && rawStart > 0 ? Math.floor(rawStart) : 1;

  const lines: string[] = [];
  (node.content ?? []).forEach((item, index) => {
    const marker = ordered ? `${start + index}. ` : '- ';
    const itemBlocks = item.content ?? [];

    // listItem selalu diawali satu blok teks (paragraf/heading) lalu boleh
    // punya sub-daftar. Sub-daftar di-indentasi selebar marker agar tetap
    // terbaca sebagai anak dari butir ini.
    const [first, ...rest] = itemBlocks;
    const firstLines = first ? indentLines(blockToLines(first), 0) : [''];
    const restLines = rest.flatMap((child) => {
      const childLines = indentLines(blockToLines(child), 1);
      return childLines;
    });

    const pad = ' '.repeat(marker.length);
    lines.push(marker + (firstLines[0] ?? ''));
    for (const line of firstLines.slice(1)) lines.push(pad + line);
    for (const line of restLines) lines.push(pad + line);
  });

  return lines;
}

/** Kumpulan blok → baris, dengan satu baris kosong sebagai pemisah antar blok. */
function blocksToLines(nodes: ProseMirrorNode[], depth: number): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    const lines = indentLines(blockToLines(node), depth);
    if (lines.length === 0) continue;
    if (out.length > 0 && out[out.length - 1] !== '') out.push('');
    out.push(...lines);
  }
  return out;
}

/**
 * Dokumen Tiptap → Markdown siap simpan.
 *
 * Hasilnya sudah dinormalisasi (tanpa trailing space, maksimal satu baris
 * kosong berurutan) sehingga hash/konten stabil antar penyimpanan.
 */
export function docToMarkdown(doc: ProseMirrorNode | null | undefined): string {
  if (!doc || doc.type !== 'doc') return '';
  return blocksToLines(doc.content ?? [], 0)
    .join('\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Node/mark yang tidak dikenal serializer ini.
 *
 * Dipakai di tes: setiap kali konfigurasi editor bertambah, daftar ini harus
 * tetap kosong. Kalau tidak, ada node yang akan hilang tanpa peringatan saat
 * artikel disimpan.
 */
export function collectUnsupportedNodes(node: ProseMirrorNode): string[] {
  const found: string[] = [];

  const walk = (current: ProseMirrorNode): void => {
    if (SUPPORTED_NODES.has(current.type) === false) {
      found.push(current.type);
    }
    for (const mark of current.marks ?? []) {
      if (SUPPORTED_MARKS.has(mark.type) === false) found.push(`mark:${mark.type}`);
    }
    for (const child of current.content ?? []) walk(child);
  };

  walk(node);
  return found;
}
