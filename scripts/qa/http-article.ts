const BASE = process.env.BASE ?? 'http://127.0.0.1:3111';

async function get(path: string) {
  const res = await fetch(BASE + path, { redirect: 'manual' });
  const text = await res.text();
  return { status: res.status, text, headers: res.headers };
}

function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

async function main() {
  const index = await get('/artikel');
  check('/artikel 200', index.status === 200, `status ${index.status}`);
  check('/artikel memuat artikel terbit', index.text.includes('QA HTTP Artikel Terbit'));
  check('/artikel TIDAK memuat draft', !index.text.includes('QA HTTP Artikel Draft'));

  const pub = await get('/artikel/__qa_http_terbit');
  check('detail terbit 200', pub.status === 200, `status ${pub.status}`);
  check('detail terbit punya JSON-LD Article', pub.text.includes('"@type":"Article"'));
  check('detail terbit noindex=false (terindeks)', !pub.text.includes('noindex'));

  const draft = await get('/artikel/__qa_http_draft');
  check('detail draft 404', draft.status === 404, `status ${draft.status}`);
  check('body draft tidak bocor', !draft.text.includes('Isi draft'));

  const sitemap = await get('/sitemap-articles.xml');
  check('sitemap-articles 200', sitemap.status === 200);
  check('sitemap memuat slug terbit', sitemap.text.includes('__qa_http_terbit'));
  check('sitemap TIDAK memuat draft', !sitemap.text.includes('__qa_http_draft'));

  const kategori = await get('/artikel/kategori/news');
  check('kategori news 200', kategori.status === 200, `status ${kategori.status}`);
  check('kategori memuat terbit', kategori.text.includes('QA HTTP Artikel Terbit'));
  check('kategori TIDAK memuat draft', !kategori.text.includes('QA HTTP Artikel Draft'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
