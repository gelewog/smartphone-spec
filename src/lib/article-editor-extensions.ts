import { StarterKit } from '@tiptap/starter-kit';
import { Image } from '@tiptap/extension-image';
import type { Extensions } from '@tiptap/core';

import { SUPPORTED_MARK_TYPES, SUPPORTED_NODE_TYPES } from './article-serializer';

/**
 * Daftar extension editor artikel — SATU sumber untuk editor di browser dan
 * untuk tes yang memeriksa kesesuaiannya dengan serializer.
 *
 * MENGAPA DIPISAH DARI KOMPONEN REACT:
 * `tests/article-editor.test.ts` perlu membangun skema ProseMirror tanpa DOM.
 * Kalau daftar ini ditulis langsung di dalam komponen `'use client'`, tes harus
 * mengimpor React beserta Tiptap React (yang menyentuh `window`) hanya untuk
 * membaca konfigurasi. Modul ini bebas DOM, jadi bisa diuji di lingkungan node.
 *
 * ATURAN YANG DIJAGA:
 * setiap node/mark yang bisa dihasilkan editor WAJIB ada di
 * `SUPPORTED_NODE_TYPES`/`SUPPORTED_MARK_TYPES` (`article-serializer.ts`).
 * Kalau tidak, node itu akan hilang tanpa peringatan saat artikel disimpan.
 * Tes menegakkan aturan ini, jadi menambah extension berarti menambah
 * dukungan serializer lebih dulu.
 */

/** Kedalaman heading yang bisa dibuat dari toolbar (halaman sudah punya h1). */
export const HEADING_LEVELS = [2, 3, 4, 5, 6] as const;

/**
 * Extension untuk menulis artikel.
 *
 * Catatan per pilihan:
 * - `underline: false` — serializer tidak menulis `<u>`/`__`, jadi garis bawah
 *   akan hilang saat simpan. Lebih baik tombolnya tidak ada daripada
 *   menghilangkan format yang sudah diketik penulis.
 * - `link.openOnClick: false` — klik di dalam editor dipakai untuk menaruh
 *   kursor, bukan membuka tab baru.
 * - `link.autolink` + `linkOnPaste` aktif supaya URL yang ditempel langsung
 *   menjadi tautan tanpa langkah tambahan.
 * - `image.inline: false` — gambar tampil sebagai blok sendiri, sama seperti
 *   hasil render Markdown `![alt](src)` di halaman publik.
 * - `image.allowBase64: false` — renderer publik menolak skema `data:`, jadi
 *   gambar base64 hanya akan menjadi teks alt setelah disimpan.
 */
export function createArticleExtensions(): Extensions {
  return [
    StarterKit.configure({
      underline: false,
      heading: { levels: [...HEADING_LEVELS] },
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        markdownLinks: true,
        defaultProtocol: 'https',
      },
      codeBlock: {
        // Kelas `language-*` di halaman publik hanya menerima huruf/angka;
        // nama bahasa di editor dibatasi agar tidak ada kejutan saat render.
        languageClassPrefix: 'language-',
      },
    }),
    Image.configure({ inline: false, allowBase64: false }),
  ];
}

/** Node/mark yang diharapkan muncul dari konfigurasi di atas. Dipakai tes. */
export const EDITOR_SUPPORTED_NODES: readonly string[] = SUPPORTED_NODE_TYPES;
export const EDITOR_SUPPORTED_MARKS: readonly string[] = SUPPORTED_MARK_TYPES;
