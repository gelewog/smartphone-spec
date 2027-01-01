'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import formStyles from '../form.module.css';
import styles from '../admin.module.css';
import {
  saveArticleAction,
  type ArticleFormState,
  type ArticleFormValues,
} from './actions';
import { ARTICLE_STATUS_OPTIONS, toLocalDateTimeInput } from '@/lib/article-admin';

export type ArticleFormArticle = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: string;
  status: string;
  author: string;
  coverUrl: string | null;
  deviceId: string | null;
  publishedAt: Date | null;
};

export type CategoryOption = { slug: string; name: string };
export type DeviceOption = { id: string; label: string };

/**
 * Form artikel — dipakai `/admin/artikel/new`, `/admin/artikel/[id]`, dan
 * `/admin/berita/new`.
 *
 * Nilai awal diambil dari baris DB (atau default untuk artikel baru), lalu
 * `values` dari action MENIMPA-nya saat validasi gagal — supaya admin tidak
 * kehilangan isi tulisan panjang hanya karena satu kolom salah.
 */
export default function ArticleForm({
  article,
  categories,
  devices,
  returnTo,
  defaultCategory,
}: {
  article: ArticleFormArticle | null;
  categories: CategoryOption[];
  devices: DeviceOption[];
  returnTo: string;
  /** Kategori awal untuk artikel baru (mis. `/admin/berita` → `news`). */
  defaultCategory?: string;
}) {
  const [state, formAction, pending] = useActionState<
    ArticleFormState | undefined,
    FormData
  >(saveArticleAction, undefined);

  const v: Partial<ArticleFormValues> = state?.values ?? {};
  const errors = state?.errors ?? {};

  const isEdit = Boolean(article);

  const value = (key: keyof ArticleFormValues, fallback: string): string => {
    if (v[key] !== undefined && v[key] !== '') return v[key] as string;
    return fallback;
  };

  const knownCategory = categories.some((c) => c.slug === article?.category);
  // Artikel lama bisa menunjuk slug kategori yang barisnya sudah dihapus.
  // Baris itu tetap ditampilkan sebagai opsi supaya form tidak diam-diam
  // mengganti kategori artikel hanya karena admin membuka lalu menyimpan ulang.
  const legacyCategory =
    article && article.category && !knownCategory ? article.category : null;

  return (
    <form action={formAction} className={formStyles.form}>
      {article ? <input type="hidden" name="id" value={article.id} /> : null}
      <input type="hidden" name="returnTo" value={returnTo} />

      <div className={formStyles.formHead}>
        <div>
          <h1 className={formStyles.title}>
            {isEdit ? `Edit artikel: ${article!.title}` : 'Tulis artikel'}
          </h1>
          <p className={formStyles.sub}>
            Artikel baru tersimpan sebagai draf dan belum tampil di{' '}
            <code>/artikel</code> sampai diterbitkan.
          </p>
        </div>
        <Link href={returnTo} className={formStyles.back}>
          ← Kembali
        </Link>
      </div>

      {state?.error ? (
        <p className={formStyles.error} role="alert">
          {state.error}
        </p>
      ) : null}

      <section className={formStyles.section}>
        <h2 className={formStyles.sectionTitle}>Isi artikel</h2>

        <div className={formStyles.grid}>
          <div className={formStyles.field}>
            <label htmlFor="article-title">Judul *</label>
            <input
              id="article-title"
              name="title"
              type="text"
              required
              maxLength={140}
              defaultValue={value('title', article?.title ?? '')}
              className={formStyles.input}
              placeholder="mis. Snapdragon 8 Elite Gen 5 resmi diperkenalkan"
              aria-invalid={errors.title ? true : undefined}
            />
            {errors.title ? (
              <p className={formStyles.error} role="alert">
                {errors.title}
              </p>
            ) : null}
          </div>

          <div className={formStyles.field}>
            <label htmlFor="article-slug">
              Slug <span className={formStyles.opt}>(opsional)</span>
            </label>
            <input
              id="article-slug"
              name="slug"
              type="text"
              maxLength={120}
              defaultValue={value('slug', article?.slug ?? '')}
              className={formStyles.input}
              placeholder="otomatis dari judul"
              aria-invalid={errors.slug ? true : undefined}
            />
            <p className={formStyles.hint}>
              Dipakai di URL <code>/artikel/&lt;slug&gt;</code>. Kosongkan agar
              diturunkan dari judul. Slug yang sudah dipakai artikel lain diberi
              akhiran angka.
            </p>
            {errors.slug ? (
              <p className={formStyles.error} role="alert">
                {errors.slug}
              </p>
            ) : null}
          </div>

          <div className={formStyles.field}>
            <label htmlFor="article-category">Kategori *</label>
            <select
              id="article-category"
              name="category"
              required
              defaultValue={
                value('category', article?.category ?? defaultCategory ?? categories[0]?.slug ?? '')
              }
              className={formStyles.input}
              aria-invalid={errors.category ? true : undefined}
            >
              {legacyCategory ? (
                <option value={legacyCategory}>
                  {legacyCategory} (tidak terdaftar)
                </option>
              ) : null}
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className={formStyles.hint}>
              Daftar ini berasal dari tabel kategori.{' '}
              <Link href="/admin/kategori">Kelola kategori</Link>.
            </p>
            {errors.category ? (
              <p className={formStyles.error} role="alert">
                {errors.category}
              </p>
            ) : null}
          </div>

          <div className={formStyles.field}>
            <label htmlFor="article-author">Penulis *</label>
            <input
              id="article-author"
              name="author"
              type="text"
              required
              maxLength={80}
              defaultValue={value('author', article?.author ?? 'Redaksi SmartSpec')}
              className={formStyles.input}
              aria-invalid={errors.author ? true : undefined}
            />
            {errors.author ? (
              <p className={formStyles.error} role="alert">
                {errors.author}
              </p>
            ) : null}
          </div>
        </div>

        <div className={formStyles.field}>
          <label htmlFor="article-excerpt">
            Ringkasan <span className={formStyles.opt}>(opsional)</span>
          </label>
          <textarea
            id="article-excerpt"
            name="excerpt"
            rows={3}
            maxLength={320}
            defaultValue={value('excerpt', article?.excerpt ?? '')}
            className={formStyles.input}
            placeholder="Kosongkan agar diambil otomatis dari paragraf pertama"
            aria-invalid={errors.excerpt ? true : undefined}
          />
          <p className={formStyles.hint}>
            Tampil di kartu artikel dan meta description. Maksimal 320 karakter.
          </p>
          {errors.excerpt ? (
            <p className={formStyles.error} role="alert">
              {errors.excerpt}
            </p>
          ) : null}
        </div>

        <div className={formStyles.field}>
          <label htmlFor="article-body">Isi artikel *</label>
          <textarea
            id="article-body"
            name="body"
            rows={18}
            required
            defaultValue={value('body', article?.body ?? '')}
            className={formStyles.input}
            placeholder="Tulis isi artikel di sini. Pisahkan paragraf dengan satu baris kosong."
            aria-invalid={errors.body ? true : undefined}
          />
          <p className={formStyles.hint}>
            Paragraf dipisahkan baris kosong. Maksimal 60.000 karakter.
          </p>
          {errors.body ? (
            <p className={formStyles.error} role="alert">
              {errors.body}
            </p>
          ) : null}
        </div>
      </section>

      <section className={formStyles.section}>
        <h2 className={formStyles.sectionTitle}>Publikasi</h2>

        <div className={formStyles.grid}>
          <div className={formStyles.field}>
            <label htmlFor="article-status">Status *</label>
            <select
              id="article-status"
              name="status"
              defaultValue={value('status', article?.status ?? 'draft')}
              className={formStyles.input}
              aria-invalid={errors.status ? true : undefined}
            >
              {ARTICLE_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className={formStyles.hint}>
              Status <strong>Terbit</strong> mewajibkan tanggal terbit terisi —
              kalau dikosongkan, tanggal saat ini dipakai.
            </p>
            {errors.status ? (
              <p className={formStyles.error} role="alert">
                {errors.status}
              </p>
            ) : null}
          </div>

          <div className={formStyles.field}>
            <label htmlFor="article-publishedAt">
              Tanggal terbit <span className={formStyles.opt}>(opsional)</span>
            </label>
            <input
              id="article-publishedAt"
              name="publishedAt"
              type="datetime-local"
              defaultValue={value(
                'publishedAt',
                toLocalDateTimeInput(article?.publishedAt ?? null),
              )}
              className={formStyles.input}
            />
            <p className={formStyles.hint}>
              Waktu lokal. Isi tanggal lampau untuk artikel yang terbit
              sebelumnya.
            </p>
          </div>

          <div className={formStyles.field}>
            <label htmlFor="article-coverUrl">
              URL gambar sampul <span className={formStyles.opt}>(opsional)</span>
            </label>
            <input
              id="article-coverUrl"
              name="coverUrl"
              type="text"
              defaultValue={value('coverUrl', article?.coverUrl ?? '')}
              className={formStyles.input}
              placeholder="/uploads/artikel/contoh.jpg atau https://…"
              aria-invalid={errors.coverUrl ? true : undefined}
            />
            {errors.coverUrl ? (
              <p className={formStyles.error} role="alert">
                {errors.coverUrl}
              </p>
            ) : null}
          </div>

          <div className={formStyles.field}>
            <label htmlFor="article-deviceId">
              Perangkat terkait <span className={formStyles.opt}>(opsional)</span>
            </label>
            <select
              id="article-deviceId"
              name="deviceId"
              defaultValue={value('deviceId', article?.deviceId ?? '')}
              className={formStyles.input}
              aria-invalid={errors.deviceId ? true : undefined}
            >
              <option value="">— tidak ada —</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <p className={formStyles.hint}>
              Menautkan artikel ke halaman perangkat (dipakai untuk tautan
              internal dan data terstruktur).
            </p>
            {errors.deviceId ? (
              <p className={formStyles.error} role="alert">
                {errors.deviceId}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <div className={styles.rowActions}>
        <button type="submit" className={formStyles.primaryBtn} disabled={pending}>
          {pending ? 'Menyimpan…' : isEdit ? 'Simpan perubahan' : 'Simpan artikel'}
        </button>
        <Link href={returnTo} className={formStyles.cancelBtn}>
          Batal
        </Link>
      </div>
    </form>
  );
}
