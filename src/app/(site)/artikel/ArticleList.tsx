import Link from 'next/link';
import { formatArticleDate, type ArticleCard } from '@/lib/article';
import { resolveCategoryLabel } from '@/lib/category';
import styles from './page.module.css';

/**
 * Daftar kartu artikel — dipakai `/artikel` dan `/artikel/kategori/[kategori]`.
 *
 * Dipisah supaya kedua halaman tidak punya peluang berbeda urutan/tampilan.
 * Ini server component: tidak ada state, tidak ada fetch di klien.
 *
 * `labels` adalah peta `slug → nama` dari tabel kategori. Tanpa ini label
 * diambil dari konstanta bawaan `ARTICLE_CATEGORIES` yang tidak mengenal
 * kategori buatan admin, sehingga kartu menampilkan slug mentah
 * (`e2e-kategori-123`) alih-alih nama yang diketik di `/admin/kategori`.
 */
export default function ArticleList({
  articles,
  labels = {},
}: {
  articles: ArticleCard[];
  labels?: Record<string, string>;
}) {
  if (articles.length === 0) {
    return (
      <p className={styles.empty}>
        Belum ada artikel yang terbit. Artikel muncul di sini setelah ditandai
        terbit oleh redaksi.
      </p>
    );
  }

  return (
    <ul className={styles.list}>
      {articles.map((article) => (
        <li key={article.slug} className={styles.item}>
          <article className={styles.card}>
            {article.coverUrl ? (
              <Link
                href={`/artikel/${article.slug}`}
                className={styles.cover}
                tabIndex={-1}
                aria-hidden="true"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={article.coverUrl} alt="" loading="lazy" width="320" height="180" />
              </Link>
            ) : null}

            <div className={styles.body}>
              <p className={styles.meta}>
                <span className={styles.category}>
                  {resolveCategoryLabel(article.category, labels)}
                </span>
                <time dateTime={article.publishedAt?.toISOString()}>
                  {formatArticleDate(article.publishedAt)}
                </time>
              </p>

              <h2 className={styles.cardTitle}>
                <Link href={`/artikel/${article.slug}`}>{article.title}</Link>
              </h2>

              <p className={styles.excerpt}>{article.excerpt}</p>

              <p className={styles.author}>Oleh {article.author}</p>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
