import Link from 'next/link';
import { categoryLabel, formatArticleDate, type ArticleCard } from '@/lib/article';
import styles from './page.module.css';

/**
 * Daftar kartu artikel — dipakai `/artikel` dan `/artikel/kategori/[kategori]`.
 *
 * Dipisah supaya kedua halaman tidak punya peluang berbeda urutan/tampilan.
 * Ini server component: tidak ada state, tidak ada fetch di klien.
 */
export default function ArticleList({ articles }: { articles: ArticleCard[] }) {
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
                <span className={styles.category}>{categoryLabel(article.category)}</span>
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
