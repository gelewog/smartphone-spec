import { Marked, type Token, type Tokens } from 'marked';

import type { ProseMirrorMark, ProseMirrorNode } from './article-serializer';

/**
 * Markdown → dokumen ProseMirror (JSON) untuk editor Tiptap.
 *
 * PASANGAN dari `article-serializer.ts`: modul itu menulis dokumen keluar
 * sebagai Markdown, modul ini membacanya masuk. Keduanya harus tetap sinkron —
 * node yang bisa dihasilkan `markdownToDoc` wajib bisa ditulis kembali oleh
 * `docToMarkdown`, kalau tidak isi artikel akan berubah setiap kali dibuka.
 *
 * MENGAPA MEMAKAI `marked` (lexer), BUKAN parser milik Tiptap:
 * `marked` sudah dipakai untuk render HTML di halaman publik. Memakai satu
 * parser untuk dua tujuan menjamin dokumen di editor dan HTML yang tampil ke
 * pembaca berasal dari pembacaan yang sama. Satu parser, satu perilaku.
 *
 * Hasilnya JSON biasa (bukan instance `Node` ProseMirror), sehingga bisa
 * diuji tanpa DOM dan dikirim lewat props React.
 */

export type { ProseMirrorMark, ProseMirrorNode };

/** Kedalaman heading di body artikel: `<h1>` sudah dipakai judul halaman. */
const MIN_HEADING_LEVEL = 2;
const MAX_HEADING_LEVEL = 6;

const lexer = new Marked({ gfm: true, breaks: false });

function clampHeadingLevel(depth: number): number {
  if (!Number.isFinite(depth)) return MIN_HEADING_LEVEL;
  return Math.min(Math.max(Math.floor(depth), MIN_HEADING_LEVEL), MAX_HEADING_LEVEL);
}

function textNode(text: string, marks: ProseMirrorMark[] = []): ProseMirrorNode {
  const node: ProseMirrorNode = { type: 'text', text };
  if (marks.length > 0) node.marks = marks;
  return node;
}

/**
 * Token inline → node teks dengan mark.
 *
 * `marks` diwarisi dari induk: `**a _b_**` menghasilkan `b` dengan bold DAN
 * italic, dan urutan luar→dalam dipertahankan supaya serializer menulis
 * kembali penanda dengan susunan yang sama.
 */
function inlineToNodes(tokens: Token[] | undefined, inherited: ProseMirrorMark[] = []): ProseMirrorNode[] {
  if (!tokens || tokens.length === 0) return [];

  const out: ProseMirrorNode[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case 'text': {
        const value = token.text ?? '';
        const child = (token as Tokens.Text).tokens;
        // Teks bisa punya anak (mis. hasil `linkify`); turunkan agar tidak hilang.
        if (child && child.length > 0) out.push(...inlineToNodes(child, inherited));
        else if (value !== '') out.push(textNode(value, inherited));
        break;
      }

      case 'escape': {
        const value = token.text ?? '';
        if (value !== '') out.push(textNode(value, inherited));
        break;
      }

      case 'strong':
        out.push(...inlineToNodes((token as Tokens.Strong).tokens, [...inherited, { type: 'bold' }]));
        break;

      case 'em':
        out.push(...inlineToNodes((token as Tokens.Em).tokens, [...inherited, { type: 'italic' }]));
        break;

      case 'del':
        out.push(...inlineToNodes((token as Tokens.Del).tokens, [...inherited, { type: 'strike' }]));
        break;

      case 'codespan': {
        const value = token.text ?? '';
        if (value !== '') out.push(textNode(value, [...inherited, { type: 'code' }]));
        break;
      }

      case 'link': {
        const link = token as Tokens.Link;
        const href = link.href ?? '';
        if (href === '') {
          out.push(...inlineToNodes(link.tokens, inherited));
          break;
        }
        const mark: ProseMirrorMark = {
          type: 'link',
          attrs: link.title ? { href, title: link.title } : { href },
        };
        out.push(...inlineToNodes(link.tokens, [...inherited, mark]));
        break;
      }

      case 'image': {
        const image = token as Tokens.Image;
        const src = image.href ?? '';
        if (src === '') break;
        out.push({
          type: 'image',
          attrs: {
            src,
            alt: image.text ?? '',
            ...(image.title ? { title: image.title } : {}),
          },
        });
        break;
      }

      case 'br':
        out.push({ type: 'hardBreak' });
        break;

      case 'html': {
        // HTML mentah tidak punya representasi di dokumen. Ditampilkan sebagai
        // teks apa adanya supaya penulis melihat isinya dan bisa menghapusnya,
        // bukan hilang diam-diam saat disimpan.
        const value = token.text ?? '';
        if (value !== '') out.push(textNode(value, inherited));
        break;
      }

      default: {
        // Token tak dikenal: ambil teksnya bila ada, jangan turunkan anaknya.
        const value = typeof (token as { text?: unknown }).text === 'string' ? (token as { text: string }).text : '';
        if (value !== '') out.push(textNode(value, inherited));
        break;
      }
    }
  }

  return out;
}

/** Teks inline boleh kosong? Paragraf kosong tetap harus jadi node tersendiri. */
function paragraphFrom(tokens: Token[] | undefined): ProseMirrorNode {
  const content = inlineToNodes(tokens);
  return content.length === 0 ? { type: 'paragraph' } : { type: 'paragraph', content };
}

function blocksFrom(tokens: Token[], nested: boolean): ProseMirrorNode[] {
  const out: ProseMirrorNode[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case 'space':
        break;

      case 'heading': {
        const heading = token as Tokens.Heading;
        out.push({
          type: 'heading',
          attrs: { level: clampHeadingLevel(heading.depth) },
          content: inlineToNodes(heading.tokens),
        });
        break;
      }

      case 'paragraph':
        out.push(paragraphFrom((token as Tokens.Paragraph).tokens));
        break;

      case 'text':
        // Terjadi pada isi list item yang "longgar".
        out.push(paragraphFrom((token as Tokens.Text).tokens ?? [token]));
        break;

      case 'code': {
        const code = token as Tokens.Code;
        const language = (code.lang ?? '').trim().split(/\s+/)[0];
        out.push({
          type: 'codeBlock',
          ...(language === '' ? {} : { attrs: { language } }),
          content: code.text === '' ? [] : [textNode(code.text)],
        });
        break;
      }

      case 'blockquote': {
        const inner = blocksFrom((token as Tokens.Blockquote).tokens, true);
        // Kutipan harus punya minimal satu blok; daftar dan paragraf sama-sama sah.
        out.push(inner.length === 0 ? { type: 'blockquote', content: [{ type: 'paragraph' }] } : { type: 'blockquote', content: inner });
        break;
      }

      case 'list': {
        const list = token as Tokens.List;
        const items: ProseMirrorNode[] = list.items.map((item) => {
          const childBlocks = blocksFrom(item.tokens, true);
          const content = childBlocks.length === 0 ? [{ type: 'paragraph' }] : childBlocks;
          return { type: 'listItem', content };
        });

        if (items.length === 0) break;

        if (list.ordered) {
          const start = Number(list.start ?? 1);
          out.push({
            type: 'orderedList',
            ...(Number.isFinite(start) && start !== 1 ? { attrs: { start } } : {}),
            content: items,
          });
        } else {
          out.push({ type: 'bulletList', content: items });
        }
        break;
      }

      case 'hr':
        out.push({ type: 'horizontalRule' });
        break;

      case 'table':
        // Tabel sengaja BELUM didukung: serializer tidak menulis tabel, dan
        // menampilkannya di editor lalu menghapusnya saat simpan jauh lebih
        // buruk daripada menggabungkannya menjadi paragraf teks.
        out.push(paragraphFrom(flattenTable(token as Tokens.Table)));
        break;

      case 'html': {
        const value = token.text ?? '';
        if (value.trim() !== '') out.push(paragraphFrom([{ type: 'text', raw: value, text: value } as Token]));
        break;
      }

      case 'def':
        break;

      default: {
        const value = typeof (token as { text?: unknown }).text === 'string' ? (token as { text: string }).text : '';
        if (value.trim() !== '') out.push(paragraphFrom([{ type: 'text', raw: value, text: value } as Token]));
        break;
      }
    }
  }

  // Blok bertingkat (isi kutipan/list) tidak boleh kosong sama sekali.
  return nested ? out : out;
}

/** Tabel diratakan menjadi token inline supaya isinya tidak hilang. */
function flattenTable(table: Tokens.Table): Token[] {
  const out: Token[] = [];
  const rows: Token[][] = [
    ...table.header.map((cell) => cell.tokens),
    ...table.rows.map((row) => row.flatMap((cell) => cell.tokens)),
  ];

  rows.forEach((cells, index) => {
    if (index > 0) out.push({ type: 'text', raw: ' — ', text: ' — ' } as Token);
    out.push(...cells);
  });

  return out;
}

/**
 * Markdown → dokumen ProseMirror.
 *
 * Body kosong menghasilkan dokumen dengan satu paragraf kosong — itu bentuk
 * "dokumen kosong" yang valid untuk Tiptap, sehingga editor langsung bisa
 * diketik tanpa perlu penanganan khusus.
 */
export function markdownToDoc(markdown: string): ProseMirrorNode {
  const source = String(markdown ?? '').replace(/\r\n?/g, '\n');
  if (source.trim() === '') return { type: 'doc', content: [{ type: 'paragraph' }] };

  const tokens = lexer.lexer(source) as Token[];
  const content = blocksFrom(tokens, false);

  return { type: 'doc', content: content.length === 0 ? [{ type: 'paragraph' }] : content };
}
