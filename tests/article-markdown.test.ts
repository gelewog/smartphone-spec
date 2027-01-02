import { describe, expect, it } from 'vitest';

import {
  MAX_ARTICLE_BODY_CHARS,
  countCharacters,
  countWords,
  escapeHtml,
  isSafeArticleHtml,
  looksLikeMarkdown,
  markdownToHtml,
  markdownToPlainText,
  normalizeMarkdown,
  safeUrl,
} from '@/lib/article-markdown';

/**
 * Tes ini mengunci dua hal sekaligus:
 * 1. XSS tidak mungkin masuk lewat isi artikel (allowlist tertutup).
 * 2. Struktur HTML yang dihasilkan tetap seperti yang diharapkan halaman
 *    publik (heading minimal h2, tautan eksternal ber-rel, gambar lazy).
 */
describe('normalizeMarkdown', () => {
  it('menyeragamkan line ending CRLF dan CR', () => {
    expect(normalizeMarkdown('a\r\nb\rc')).toBe('a\nb\nc');
  });

  it('membuang spasi di ujung baris', () => {
    expect(normalizeMarkdown('a   \nb\t\t')).toBe('a\nb');
  });

  it('merapatkan lebih dari satu baris kosong', () => {
    expect(normalizeMarkdown('a\n\n\n\n\nb')).toBe('a\n\nb');
  });

  it('memangkas spasi di awal dan akhir dokumen', () => {
    expect(normalizeMarkdown('\n\n  teks  \n\n')).toBe('teks');
  });

  it('menghasilkan string kosong untuk input kosong atau non-string', () => {
    expect(normalizeMarkdown('')).toBe('');
    expect(normalizeMarkdown(undefined as unknown as string)).toBe('');
  });

  it('tidak mengubah isi yang sudah normal', () => {
    const doc = '# Judul\n\nParagraf satu.\n\n- a\n- b';
    expect(normalizeMarkdown(doc)).toBe(doc);
  });
});

describe('markdownToHtml — struktur', () => {
  it('mengubah paragraf menjadi <p>', () => {
    expect(markdownToHtml('Halo dunia')).toBe('<p>Halo dunia</p>\n');
  });

  it('memisahkan paragraf pada baris kosong', () => {
    expect(markdownToHtml('satu\n\ndua')).toBe('<p>satu</p>\n<p>dua</p>\n');
  });

  it('menaikkan heading minimal ke h2 karena halaman sudah punya h1', () => {
    expect(markdownToHtml('# Judul')).toBe('<h2>Judul</h2>\n');
    expect(markdownToHtml('### Sub')).toBe('<h3>Sub</h3>\n');
  });

  it('membatasi heading pada h6', () => {
    expect(markdownToHtml('###### Level enam')).toBe('<h6>Level enam</h6>\n');
  });

  it('mendukung bold, italic, dan strikethrough', () => {
    expect(markdownToHtml('**tebal** _miring_ ~~coret~~')).toBe(
      '<p><strong>tebal</strong> <em>miring</em> <del>coret</del></p>\n',
    );
  });

  it('mendukung daftar berbutir dan bernomor', () => {
    expect(markdownToHtml('- a\n- b')).toBe('<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n');
    expect(markdownToHtml('1. a\n2. b')).toBe('<ol>\n<li>a</li>\n<li>b</li>\n</ol>\n');
  });

  it('mendukung kutipan dan garis pemisah', () => {
    expect(markdownToHtml('> kutip')).toContain('<blockquote>');
    expect(markdownToHtml('a\n\n---\n\nb')).toContain('<hr>');
  });

  it('menulis blok kode dengan kelas bahasa yang disanitasi', () => {
    const html = markdownToHtml('```js\nalert(1)\n```');
    expect(html).toContain('<pre><code class="language-js">');
    expect(html).toContain('alert(1)');
  });

  it('membuang karakter aneh dari nama bahasa', () => {
    const html = markdownToHtml('```js "><script\nx\n```');
    expect(html).not.toContain('<script');
    expect(html).toContain('class="language-js"');
  });

  it('menambahkan rel pada tautan eksternal dan melewatkannya pada tautan internal', () => {
    expect(markdownToHtml('[a](https://contoh.com)')).toContain('rel="noopener noreferrer nofollow"');
    expect(markdownToHtml('[a](/artikel/x)')).not.toContain('rel=');
  });

  it('memberi atribut lazy loading pada gambar', () => {
    const html = markdownToHtml('![alt](/gambar.png)');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toContain('alt="alt"');
  });

  it('mengembalikan string kosong untuk body kosong', () => {
    expect(markdownToHtml('')).toBe('');
    expect(markdownToHtml('   \n\n  ')).toBe('');
  });
});

describe('markdownToHtml — keamanan', () => {
  it('meng-escape tag HTML mentah', () => {
    const html = markdownToHtml('<script>alert(1)</script>');
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;');
  });

  it('meng-escape tag HTML di tengah paragraf', () => {
    const html = markdownToHtml('teks <img src=x onerror=alert(1)> akhir');
    // Tidak ada elemen <img> yang benar-benar dibuat — teksnya jadi entitas.
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('teks &lt;img src=x onerror=alert(1)&gt; akhir');
  });

  it('membuang tautan javascript: tetapi mempertahankan teksnya', () => {
    const html = markdownToHtml('[klik](javascript:alert(1))');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('klik');
  });

  it('membuang tautan data: pada href', () => {
    const html = markdownToHtml('[klik](data:text/html,<script>alert(1)</script>)');
    expect(html).not.toContain('data:text/html');
  });

  it('membuang gambar dengan skema berbahaya', () => {
    const html = markdownToHtml('![x](javascript:alert(1))');
    expect(html).not.toContain('<img');
    expect(html).toContain('x');
  });

  it('mengizinkan mailto hanya pada tautan, bukan gambar', () => {
    expect(markdownToHtml('[mail](mailto:a@b.c)')).toContain('href="mailto:a@b.c"');
    expect(markdownToHtml('![m](mailto:a@b.c)')).not.toContain('<img');
  });

  it('meng-escape tanda kutip pada alt dan title', () => {
    const html = markdownToHtml('![a"onmouseover="alert(1)](/x.png)');
    expect(html).not.toContain('onmouseover="alert(1)"');
  });

  it('meng-escape komentar HTML', () => {
    expect(markdownToHtml('<!-- rahasia -->')).not.toContain('<!--');
  });

  it('tidak membangkitkan iframe atau style', () => {
    const html = markdownToHtml('<iframe src="https://jahat"></iframe>\n\n<style>body{display:none}</style>');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('<style');
  });

  it('tidak pernah menghasilkan atribut on* yang hidup', () => {
    const attempts = [
      '<a href="#" onclick="alert(1)">x</a>',
      '![i](x.png "a" onerror="alert(1)")',
      '[t](https://a.example "b" onmouseover="alert(1)")',
    ];
    for (const attempt of attempts) {
      const html = markdownToHtml(attempt);
      // Setiap percobaan harus menghasilkan teks yang ter-escape, bukan tag
      // dengan atribut event. Nama atribut boleh muncul sebagai teks.
      expect(isSafeArticleHtml(html)).toBe(true);
      expect(html).not.toMatch(/<[a-z][^>]*\son[a-z]+\s*=/i);
    }
  });
});

describe('safeUrl', () => {
  it('mengizinkan http, https, path relatif, dan anchor', () => {
    expect(safeUrl('https://contoh.com')).toBe('https://contoh.com');
    expect(safeUrl('http://contoh.com')).toBe('http://contoh.com');
    expect(safeUrl('/artikel/x')).toBe('/artikel/x');
    expect(safeUrl('#bagian')).toBe('#bagian');
  });

  it('menolak skema yang bisa dieksekusi', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('JavaScript:alert(1)')).toBeNull();
    expect(safeUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeUrl('data:text/html,x')).toBeNull();
  });

  it('menolak URL tanpa skema yang dikenali', () => {
    expect(safeUrl('contoh.com')).toBeNull();
    expect(safeUrl('ftp://contoh.com')).toBeNull();
  });

  it('hanya mengizinkan mailto bila diminta', () => {
    expect(safeUrl('mailto:a@b.c')).toBeNull();
    expect(safeUrl('mailto:a@b.c', { mailto: true })).toBe('mailto:a@b.c');
  });

  it('mengembalikan null untuk nilai kosong', () => {
    expect(safeUrl('')).toBeNull();
    expect(safeUrl(null)).toBeNull();
    expect(safeUrl(undefined)).toBeNull();
    expect(safeUrl('   ')).toBeNull();
  });
});

describe('escapeHtml', () => {
  it('meng-escape lima karakter HTML', () => {
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
  });

  it('tidak menggandakan escape pada ampersand', () => {
    expect(escapeHtml('a & b')).toBe('a &amp; b');
    expect(escapeHtml('a &amp; b')).toBe('a &amp;amp; b');
  });
});

describe('markdownToPlainText', () => {
  it('membuang penanda heading dan penekanan', () => {
    expect(markdownToPlainText('## Judul\n\n**tebal** dan _miring_')).toBe('Judul tebal dan miring');
  });

  it('mengambil teks tautan tanpa URL', () => {
    expect(markdownToPlainText('Lihat [halaman ini](/artikel/x) sekarang')).toBe('Lihat halaman ini sekarang');
  });

  it('mengambil alt gambar tanpa URL', () => {
    expect(markdownToPlainText('![foto perangkat](/a.jpg)')).toBe('foto perangkat');
  });

  it('membuang penanda daftar', () => {
    expect(markdownToPlainText('- satu\n- dua')).toBe('satu dua');
    expect(markdownToPlainText('1. satu\n2. dua')).toBe('satu dua');
  });

  it('membuang blok kode dan penanda kutipan', () => {
    expect(markdownToPlainText('> kutip\n\n```js\nkode\n```')).toBe('kutip');
  });

  it('menghasilkan string kosong untuk input kosong', () => {
    expect(markdownToPlainText('')).toBe('');
    expect(markdownToPlainText('**')).toBe('');
  });
});

describe('countWords dan countCharacters', () => {
  it('menghitung kata dari teks polos', () => {
    expect(countWords('satu dua tiga')).toBe(3);
    expect(countWords('**satu** dua')).toBe(2);
  });

  it('mengembalikan nol untuk body kosong', () => {
    expect(countWords('')).toBe(0);
    expect(countCharacters('')).toBe(0);
  });

  it('menghitung karakter Markdown ternormalisasi, bukan hasil render', () => {
    expect(countCharacters('abc')).toBe(3);
    expect(countCharacters('abc   \n\n\n')).toBe(3);
    expect(countCharacters('**abc**')).toBe(7);
  });

  it('menyamakan batas body dengan modul admin', () => {
    expect(MAX_ARTICLE_BODY_CHARS).toBe(60_000);
  });
});

describe('isSafeArticleHtml', () => {
  it('menerima HTML yang dibangkitkan renderer sendiri', () => {
    const html = markdownToHtml('# Judul\n\n**tebal** [a](/x) ![i](/y.png)\n\n- satu\n\n```js\nq\n```');
    expect(isSafeArticleHtml(html)).toBe(true);
  });

  it('menolak script', () => {
    expect(isSafeArticleHtml('<p>a</p><script>alert(1)</script>')).toBe(false);
  });

  it('menolak atribut event', () => {
    expect(isSafeArticleHtml('<p onclick="alert(1)">a</p>')).toBe(false);
  });

  it('menolak iframe dan style', () => {
    expect(isSafeArticleHtml('<iframe src="/x"></iframe>')).toBe(false);
    expect(isSafeArticleHtml('<style>a{}</style>')).toBe(false);
  });

  it('menolak href javascript:', () => {
    expect(isSafeArticleHtml('<p><a href="javascript:alert(1)">x</a></p>')).toBe(false);
  });

  it('menolak href javascript: yang disandikan sebagai entitas', () => {
    expect(isSafeArticleHtml('<a href="java&#115;cript:alert(1)">x</a>')).toBe(false);
  });

  it('menolak atribut yang tidak ada di allowlist', () => {
    expect(isSafeArticleHtml('<p style="color:red">a</p>')).toBe(false);
    expect(isSafeArticleHtml('<a href="/x" target="_blank">a</a>')).toBe(false);
  });

  it('menolak komentar HTML', () => {
    expect(isSafeArticleHtml('<p>a</p><!-- x -->')).toBe(false);
  });

  it('menolak tag yang tidak tertutup rapi', () => {
    expect(isSafeArticleHtml('<p>a<div>b</div>')).toBe(false);
  });

  it('menolak string kosong', () => {
    expect(isSafeArticleHtml('')).toBe(false);
    expect(isSafeArticleHtml('   ')).toBe(false);
  });

  it('menerima tabel dengan atribut align', () => {
    const html = '<table><thead><tr><th align="left">a</th></tr></thead><tbody><tr><td align="right">1</td></tr></tbody></table>';
    expect(isSafeArticleHtml(html)).toBe(true);
  });
});

describe('looksLikeMarkdown', () => {
  it('mengenali heading, daftar, kutipan, dan blok kode', () => {
    expect(looksLikeMarkdown('## Judul')).toBe(true);
    expect(looksLikeMarkdown('- a')).toBe(true);
    expect(looksLikeMarkdown('1. a')).toBe(true);
    expect(looksLikeMarkdown('> a')).toBe(true);
    expect(looksLikeMarkdown('```\nx\n```')).toBe(true);
  });

  it('menganggap paragraf polos bukan Markdown', () => {
    expect(looksLikeMarkdown('Hanya paragraf biasa.')).toBe(false);
    expect(looksLikeMarkdown('')).toBe(false);
  });

  it('tidak tertipu tanda bintang di tengah baris', () => {
    expect(looksLikeMarkdown('harga * 2 = 4')).toBe(false);
  });
});
