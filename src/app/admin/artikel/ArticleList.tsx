'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import styles from '../admin.module.css';
import {
  deleteArticleAction,
  setArticleStatusAction,
} from './actions';
import { ARTICLE_STATUS_OPTIONS } from '@/lib/article-admin';

export type ArticleRow = {
  id: string;
  slug: string;
  title: string;
  category: string;
  categoryLabel: string;
  status: string;
  /** ISO string atau null (draf belum pernah terbit). */
  publishedAt: string | null;
  updatedAt: string;
  author: string;
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draf',
  published: 'Terbit',
  archived: 'Arsip',
};

const STATUS_CLASS: Record<string, string> = {
  draft: 'badgeWarning',
  published: 'badgeSuccess',
  archived: 'badgeDanger',
};

/**
 * Tombol transisi status per baris.
 *
 * Yang ditampilkan hanya transisi yang MEMANG diizinkan `nextStatus()`:
 * artikel terarsip tidak punya tombol "Terbitkan" (harus lewat form edit agar
 * tanggal terbitnya ditentukan), dan artikel terbit tidak bisa diarsipkan
 * langsung. Menampilkan tombol yang akan ditolak hanya bikin admin bingung.
 */
function StatusActions({ row, returnTo }: { row: ArticleRow; returnTo: string }) {
  const canPublish = row.status === 'draft';
  const canUnpublish = row.status === 'published';
  const canArchive = row.status !== 'published' && row.status !== 'archived';

  return (
    <>
      {canPublish ? (
        <form action={setArticleStatusAction}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="action" value="publish" />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button type="submit" className={styles.btnPrimary}>
            Terbitkan
          </button>
        </form>
      ) : null}
      {canUnpublish ? (
        <form action={setArticleStatusAction}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="action" value="unpublish" />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button type="submit" className={styles.btnGhost}>
            Jadikan draf
          </button>
        </form>
      ) : null}
      {canArchive ? (
        <form action={setArticleStatusAction}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="action" value="archive" />
          <input type="hidden" name="returnTo" value={returnTo} />
          <button
            type="submit"
            className={styles.btnGhost}
            onClick={(e) => {
              if (!window.confirm(`Arsipkan "${row.title}"?`)) e.preventDefault();
            }}
          >
            Arsipkan
          </button>
        </form>
      ) : null}
    </>
  );
}

export default function ArticleList({
  rows,
  returnTo,
  newCategory,
}: {
  rows: ArticleRow[];
  returnTo: string;
  /** Kategori yang dipilih otomatis saat menekan "Tulis artikel". */
  newCategory?: string;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');

  // Form tulis/edit selalu di `/admin/artikel`; `dari` menentukan ke halaman
  // mana admin dikembalikan setelah simpan. Tanpa parameter ini, menyimpan
  // dari `/admin/berita` akan melempar admin ke `/admin/artikel`.
  const withDari = (extra?: string) =>
    `?dari=${encodeURIComponent(returnTo)}${extra ?? ''}`;
  const newHref = `/admin/artikel/new${withDari(
    newCategory ? `&kategori=${encodeURIComponent(newCategory)}` : '',
  )}`;

  const categories = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.category)))
        .sort()
        .map((slug) => ({
          slug,
          label: rows.find((r) => r.category === slug)?.categoryLabel ?? slug,
        })),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (status && r.status !== status) return false;
      if (category && r.category !== category) return false;
      if (!q) return true;
      return `${r.title} ${r.slug} ${r.author}`.toLowerCase().includes(q);
    });
  }, [rows, query, status, category]);

  const isFiltered = filtered.length !== rows.length;

  return (
    <>
      <div className={styles.filters} role="search">
        <div className={styles.searchWrap}>
          <span className={styles.searchIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
          </span>
          <label htmlFor="article-search" className="sr-only">
            Cari artikel
          </label>
          <input
            id="article-search"
            type="search"
            className={styles.searchInput}
            placeholder="Cari judul, slug, atau penulis…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <label htmlFor="article-status-filter" className="sr-only">
          Filter status
        </label>
        <select
          id="article-status-filter"
          className={styles.select}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Semua status</option>
          {ARTICLE_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <label htmlFor="article-category-filter" className="sr-only">
          Filter kategori
        </label>
        <select
          id="article-category-filter"
          className={styles.select}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Semua kategori</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className={styles.empty}>
          <h2 className={styles.emptyTitle}>
            {isFiltered ? 'Tidak ada artikel yang cocok' : 'Belum ada artikel'}
          </h2>
          <p className={styles.emptyText}>
            {isFiltered
              ? 'Coba ubah kata kunci atau hapus filter status/kategori.'
              : 'Tulis artikel pertama. Artikel tersimpan sebagai draf dan baru tampil di /artikel setelah diterbitkan.'}
          </p>
          {isFiltered ? (
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => {
                setQuery('');
                setStatus('');
                setCategory('');
              }}
            >
              Reset filter
            </button>
          ) : (
            <Link href={newHref} className={styles.btnPrimary}>
              Tulis artikel
            </Link>
          )}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className="sr-only">Daftar artikel</caption>
            <thead>
              <tr>
                <th scope="col">Judul</th>
                <th scope="col">Kategori</th>
                <th scope="col">Status</th>
                <th scope="col">Terbit</th>
                <th scope="col" className={styles.actionsCol}>
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.title}</strong>
                    <div className={styles.brandName}>
                      /artikel/{row.slug} · oleh {row.author}
                    </div>
                  </td>
                  <td>{row.categoryLabel}</td>
                  <td>
                    <span
                      className={`badge ${STATUS_CLASS[row.status] ?? 'badgeInfo'}`}
                    >
                      {STATUS_LABEL[row.status] ?? row.status}
                    </span>
                  </td>
                  <td className={styles.numeric}>
                    {row.publishedAt
                      ? new Date(row.publishedAt).toLocaleDateString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          timeZone: 'Asia/Jakarta',
                        })
                      : '—'}
                  </td>
                  <td>
                    <div className={styles.rowActions}>
                      {row.status === 'published' ? (
                        <Link
                          href={`/artikel/${row.slug}`}
                          className={styles.btnGhost}
                          target="_blank"
                        >
                          Lihat
                        </Link>
                      ) : null}
                      <Link
                        href={`/admin/artikel/${row.id}${withDari()}`}
                        className={styles.btnGhost}
                      >
                        Edit
                      </Link>
                      <StatusActions row={row} returnTo={returnTo} />
                      <form
                        action={deleteArticleAction}
                        onSubmit={(e) => {
                          if (
                            !window.confirm(
                              `Hapus artikel "${row.title}" permanen? Tindakan ini tidak dapat dibatalkan.`,
                            )
                          ) {
                            e.preventDefault();
                          }
                        }}
                      >
                        <input type="hidden" name="id" value={row.id} />
                        <input type="hidden" name="returnTo" value={returnTo} />
                        <button type="submit" className={styles.btnDanger}>
                          Hapus
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
