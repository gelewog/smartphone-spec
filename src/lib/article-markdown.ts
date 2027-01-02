import { Marked, type Tokens } from 'marked';

/**
 * Markdown ⇄ HTML untuk isi artikel editorial.
 *
 * ATURAN MODUL: tidak boleh mengimpor `node:*` atau apa pun yang server-only,
 * karena dipakai juga oleh editor di browser. Yang butuh kripto adalah
 * `article-content.ts`.
 *
 * MENGAPA HTML DIBANGKITKAN DI SINI, BUKAN DIPERCAYA DARI SUMBER:
 * hasil `markdownToHtml` berasal dari allowlist TERTUTUP — setiap tag yang
 * tidak punya renderer khusus jatuh ke `renderer.html` yang meng-escape
 * teksnya. Akibatnya tidak ada jalur masuk bagi `<script>`, atribut `on*`,
 * atau URL `javascript:`, sehingga hasilnya aman untuk
 * `dangerouslySetInnerHTML` tanpa sanitizer runtime.
 */

/** Batas panjang body artikel (karakter Markdown). Sama dengan `MAX_BODY` di `article-admin.ts`. */
export const MAX_ARTICLE_BODY_CHARS = 60_000;

/** Judul artikel sudah memakai `<h1>` di halaman. Body mulai dari `<h2>`. */
const MIN_HEADING_DEPTH = 2;

const ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escape lima karakter yang bermakna di HTML. */
export function escapeHtml(value: string): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPE_MAP[char] ?? char);
}

/**
 * URL yang boleh masuk `href` / `src`.
 *
 * `javascript:`, `vbscript:`, dan `data:` adalah tiga vektor XSS klasik pada
 * atribut URL. Nilai yang tidak lolos mengembalikan `null`; pemanggil lalu
 * menampilkan teksnya saja, bukan tautan yang bisa diklik.
 */
export function safeUrl(raw: string | null | undefined, options: { mailto?: boolean } = {}): string | null {
  const value = String(raw ?? '').trim();
  if (value === '') return null;
  // Path relatif dan anchor internal aman: tidak ada skema yang bisa dieksekusi.
  if (value.startsWith('/') || value.startsWith('#')) return value;
  if (/^https?:\/\//i.test(value)) return value;
  if (options.mailto === true && /^mailto:/i.test(value)) return value;
  return null;
}

/** Hanya huruf/angka yang aman untuk kelas `language-*`. */
function safeLanguage(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .split(/\s+/)[0]
    .replace(/[^A-Za-z0-9+#._-]/g, '');
}

function createRenderer() {
  const instance = new Marked({ gfm: true, breaks: false });

  instance.use({
    renderer: {
      /** Semua HTML mentah dari sumber di-escape, tanpa pengecualian. */
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escapeHtml(text ?? '');
      },

      /**
       * Heading di-clamp ke minimal `h2`.
       *
       * Halaman artikel sudah punya satu `<h1>` (judul). Menulis `#` di body
       * akan menghasilkan dua `<h1>` — hierarki judul rusak dan pembaca
       * layar kehilangan struktur dokumen.
       */
      heading(this: { parser: { parseInline: (tokens: Tokens.Generic[]) => string } }, token: Tokens.Heading) {
        const depth = Math.min(Math.max(token.depth, MIN_HEADING_DEPTH), 6);
        return `<h${depth}>${this.parser.parseInline(token.tokens ?? [])}</h${depth}>\n`;
      },

      code({ text, lang }: Tokens.Code) {
        const language = safeLanguage(lang);
        const cls = language === '' ? '' : ` class="language-${language}"`;
        return `<pre><code${cls}>${escapeHtml(text ?? '')}</code></pre>\n`;
      },

      link(this: { parser: { parseInline: (tokens: Tokens.Generic[]) => string } }, token: Tokens.Link) {
        // `parseInline` supaya teks tautan tetap boleh berisi `**tebal**` dst.
        const label = this.parser.parseInline(token.tokens ?? []);
        const safe = safeUrl(token.href, { mailto: true });
        // URL ditolak → jangan buat tautan sama sekali; teksnya tetap tampil.
        if (safe === null) return label;
        const external = /^https?:\/\//i.test(safe);
        const rel = external ? ' rel="noopener noreferrer nofollow"' : '';
        const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
        return `<a href="${escapeHtml(safe)}"${title}${rel}>${label}</a>`;
      },

      image({ href, title, text }: Tokens.Image) {
        const safe = safeUrl(href);
        // Gambar dengan URL tak diizinkan menjadi teks alt saja: lebih baik
        // kehilangan gambar daripada menyimpan vektor XSS.
        if (safe === null) return escapeHtml(text ?? '');
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        return `<img src="${escapeHtml(safe)}" alt="${escapeHtml(text ?? '')}"${titleAttr} loading="lazy" decoding="async" />`;
      },
    },
  });

  return instance;
}

const renderer = createRenderer();

/**
 * Normalisasi Markdown sebelum disimpan atau dirender.
 *
 * Bukan pengubah isi: hanya menghapus spasi di ujung baris, menyeragamkan
 * line ending, dan merapatkan baris kosong berlebih. Editor bisa menghasilkan
 * trailing space yang secara tampilan identik tetapi membuat hash berbeda —
 * tanpa normalisasi, cache HTML akan selalu dianggap basi.
 */
export function normalizeMarkdown(input: string): string {
  return String(input ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Markdown → HTML dengan allowlist tertutup. */
export function markdownToHtml(markdown: string): string {
  const source = normalizeMarkdown(markdown);
  if (source === '') return '';
  return renderer.parse(source) as string;
}

/**
 * Markdown → teks polos (untuk jumlah kata dan cuplikan otomatis).
 *
 * Bukan parser penuh; cukup membuang penanda yang paling sering muncul agar
 * ringkasan tidak mengandung `**`, `##`, atau `](url)`.
 */
export function markdownToPlainText(markdown: string): string {
  return normalizeMarkdown(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^>\s?/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^\d+\.\s+/gm, '')
    .replace(/^\s*\|?[\s:-]{3,}\|?\s*$/gm, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_~]/g, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Jumlah kata dari teks polos. */
export function countWords(markdown: string): number {
  const text = markdownToPlainText(markdown);
  if (text === '') return 0;
  return text.split(' ').filter(Boolean).length;
}

/** Jumlah karakter Markdown (dasar hitungan batas body). */
export function countCharacters(markdown: string): number {
  return normalizeMarkdown(markdown).length;
}

/* ============================================================
   Validator HTML tersimpan
   ============================================================ */

/** Tag yang boleh muncul di dalam body artikel. */
const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr',
  'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'blockquote',
  'pre', 'code',
  'strong', 'em', 's', 'del',
  'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
]);

/** Tag tanpa isi (tidak punya pasangan penutup). */
const VOID_TAGS = new Set(['br', 'hr', 'img']);

/** Atribut yang boleh menempel pada tag tertentu. Di luar ini → ditolak. */
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'title', 'rel']),
  img: new Set(['src', 'alt', 'title', 'loading', 'decoding']),
  code: new Set(['class']),
  ol: new Set(['start']),
  th: new Set(['align']),
  td: new Set(['align']),
};

function decodeEntities(value: string): string {
  // Hanya entitas yang mungkin muncul di URL hasil escape renderer ini.
  return value
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[-A-Za-z0-9_:.]/;

type ScannedTag = {
  name: string;
  closing: boolean;
  end: number;
};

/**
 * Baca satu tag mulai dari `<` pada `start`.
 *
 * Ditulis sebagai pemindai karakter, bukan regex, karena atribut boleh berisi
 * spasi di dalam tanda kutip (`rel="noopener noreferrer nofollow"`). Regex
 * sederhana akan salah membaca `noopener` sebagai nama atribut — bug yang
 * membuat setiap tautan eksternal yang sah ditolak.
 *
 * Mengembalikan `null` bila bentuknya tidak valid.
 */
function scanTag(source: string, start: number): ScannedTag | null {
  let i = start + 1;
  if (source[i] === '/') i += 1;
  const closing = source[start + 1] === '/';

  if (i >= source.length || NAME_START.test(source[i]) === false) return null;

  const nameStart = i;
  while (i < source.length && NAME_CHAR.test(source[i])) i += 1;
  const name = source.slice(nameStart, i).toLowerCase();

  if (ALLOWED_TAGS.has(name) === false) return null;

  for (;;) {
    // Lewati spasi di antara atribut.
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (i >= source.length) return null; // tag tidak ditutup `>`

    if (source[i] === '>') return { name, closing, end: i + 1 };
    if (source[i] === '/' && source[i + 1] === '>') return { name, closing, end: i + 2 };

    // Nama atribut.
    if (NAME_START.test(source[i]) === false) return null;
    const attrStart = i;
    while (i < source.length && NAME_CHAR.test(source[i])) i += 1;
    const attrName = source.slice(attrStart, i).toLowerCase();

    // Nilai atribut, kalau ada.
    const save = i;
    while (i < source.length && /\s/.test(source[i])) i += 1;
    let value: string | null = null;

    if (source[i] === '=') {
      i += 1;
      while (i < source.length && /\s/.test(source[i])) i += 1;
      const quote = source[i];
      if (quote === '"' || quote === "'") {
        const close = source.indexOf(quote, i + 1);
        if (close === -1) return null;
        value = source.slice(i + 1, close);
        i = close + 1;
      } else {
        const valueStart = i;
        // Nilai tanpa kutip tidak boleh mengandung `>` atau spasi (HTML5).
        while (i < source.length && /[^\s>]/.test(source[i])) i += 1;
        value = source.slice(valueStart, i);
        if (value === '') return null;
      }
    } else {
      // Atribut tanpa nilai: kembalikan posisi agar spasi tidak termakan.
      i = save;
    }

    const allowed = ALLOWED_ATTRS[name];
    if (allowed === undefined || allowed.has(attrName) === false) return null;

    if ((attrName === 'href' || attrName === 'src') && value !== null) {
      if (safeUrl(decodeEntities(value), { mailto: true }) === null) return null;
    }
  }
}

/**
 * Periksa apakah sebuah string HTML hanya berisi konstruksi yang boleh.
 *
 * Dipakai sebagai gerbang terakhir sebelum `bodyHtml` dari database dipercaya
 * (lihat `resolveArticleHtml`). Nilai itu dibangkitkan proses kita sendiri,
 * jadi seharusnya selalu lolos; pemeriksaan ini melindungi dari baris database
 * yang diedit tangan atau proses import yang menulis HTML dari sumber lain.
 *
 * Pendekatannya allowlist, bukan denylist: tag atau atribut yang tidak dikenal
 * langsung menggugurkan. Selain itu setiap `<` harus membuka tag yang bentuknya
 * valid — tag rusak yang tidak bisa dipindai ikut ditolak.
 */
export function isSafeArticleHtml(html: string): boolean {
  if (typeof html !== 'string' || html.trim() === '') return false;
  // Komentar HTML tidak pernah dibangkitkan renderer; abaikan seluruhnya.
  if (html.includes('<!--')) return false;

  const stack: string[] = [];
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;

    // Setiap `<` yang tersisa harus berupa tag. Tidak ada teks mentah `<`.
    const tag = scanTag(html, lt);
    if (tag === null) return false;

    if (tag.closing) {
      // Tag penutup harus cocok dengan yang sedang terbuka.
      if (VOID_TAGS.has(tag.name)) return false;
      if (stack.pop() !== tag.name) return false;
    } else if (VOID_TAGS.has(tag.name) === false) {
      stack.push(tag.name);
    }

    i = tag.end;
  }

  // Semua tag harus tertutup rapi.
  return stack.length === 0;
}

/**
 * Cek cepat apakah sebuah string "kelihatan seperti Markdown".
 *
 * Dipakai untuk membedakan body lama (paragraf polos) dari penulisan baru.
 * Keduanya tetap dirender dengan jalur yang sama; fungsi ini hanya untuk
 * keperluan tampilan (mis. menandai artikel yang belum dimigrasikan).
 */
export function looksLikeMarkdown(value: string): boolean {
  return /^\s*(?:#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```)/m.test(value);
}
