'use client';

import { useActionState, useState } from 'react';
import formStyles from '../form.module.css';
import styles from '../admin.module.css';
import {
  saveCategoryAction,
  deleteCategoryAction,
  type CategoryFormState,
} from './actions';

export type CategoryView = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  order: number;
  /** Jumlah artikel (termasuk draf) yang memakai slug ini. */
  articleCount: number;
};

/**
 * Form tambah/edit kategori.
 *
 * Dipisah dari tabel karena `useActionState` harus satu form = satu state:
 * kalau tabel dan form berbagi satu komponen, klik "Edit" pada baris lain akan
 * me-reset pesan error yang belum sempat dibaca admin.
 *
 * `key` pada pemanggil (`editing?.id ?? 'new'`) yang mengatur reset nilai awal —
 * `defaultValue` hanya dibaca saat mount, jadi tanpa key form akan tetap
 * menampilkan isi kategori sebelumnya.
 */
function CategoryForm({
  row,
  onCancel,
}: {
  row: CategoryView | null;
  onCancel?: () => void;
}) {
  const [state, formAction, pending] = useActionState<
    CategoryFormState | undefined,
    FormData
  >(saveCategoryAction, undefined);

  // Saat validasi gagal, nilai yang diketik admin dikembalikan action supaya
  // tidak perlu mengulang dari nol; saat pertama kali, pakai nilai baris DB.
  const v = state?.values;
  const name = v?.name ?? row?.name ?? '';
  const slug = v?.slug ?? row?.slug ?? '';
  const description = v?.description ?? row?.description ?? '';
  const order = v?.order ?? String(row?.order ?? 0);

  return (
    <form action={formAction} className={formStyles.section}>
      {row && <input type="hidden" name="id" value={row.id} />}

      <h2 className={formStyles.sectionTitle}>
        {row ? `Edit kategori: ${row.name}` : 'Tambah kategori'}
      </h2>

      {state?.error && (
        <p className={formStyles.error} role="alert">
          {state.error}
        </p>
      )}

      <div className={formStyles.grid}>
        <div className={formStyles.field}>
          <label htmlFor="category-name">Nama *</label>
          <input
            id="category-name"
            name="name"
            type="text"
            required
            maxLength={60}
            defaultValue={name}
            className={formStyles.input}
            placeholder="mis. Berita"
          />
        </div>

        <div className={formStyles.field}>
          <label htmlFor="category-slug">
            Slug <span className={formStyles.opt}>(opsional)</span>
          </label>
          <input
            id="category-slug"
            name="slug"
            type="text"
            maxLength={40}
            defaultValue={slug}
            className={formStyles.input}
            placeholder="otomatis dari nama"
          />
          <p className={formStyles.hint}>
            Dipakai di URL <code>/artikel/kategori/&lt;slug&gt;</code>. Kosongkan
            agar diturunkan dari nama. Mengganti slug akan memindahkan artikel
            yang memakainya.
          </p>
        </div>

        <div className={formStyles.field}>
          <label htmlFor="category-order">
            Urutan <span className={formStyles.opt}>(opsional)</span>
          </label>
          <input
            id="category-order"
            name="order"
            type="number"
            defaultValue={order}
            className={formStyles.input}
          />
          <p className={formStyles.hint}>Kecil = tampil lebih dulu di filter.</p>
        </div>

        <div className={formStyles.field}>
          <label htmlFor="category-description">
            Deskripsi <span className={formStyles.opt}>(opsional)</span>
          </label>
          <input
            id="category-description"
            name="description"
            type="text"
            maxLength={240}
            defaultValue={description}
            className={formStyles.input}
            placeholder="Satu kalimat tentang kategori ini"
          />
        </div>
      </div>

      <div className={formStyles.actions} style={{ marginTop: 'var(--sp-4)' }}>
        <button type="submit" className={formStyles.primaryBtn} disabled={pending}>
          {pending ? 'Menyimpan…' : row ? 'Simpan perubahan' : 'Tambah kategori'}
        </button>
        {row && onCancel ? (
          <button type="button" className={formStyles.cancelBtn} onClick={onCancel}>
            Batal
          </button>
        ) : null}
      </div>
    </form>
  );
}

export default function CategoryManager({ rows }: { rows: CategoryView[] }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = rows.find((row) => row.id === editingId) ?? null;

  return (
    <>
      {/*
        Form selalu dirender — untuk tambah maupun edit. `key` memaksa React
        membuat ulang input saat target edit berganti, karena `defaultValue`
        hanya dipakai saat mount.
      */}
      <CategoryForm
        key={editing?.id ?? 'new'}
        row={editing}
        onCancel={editing ? () => setEditingId(null) : undefined}
      />

      <div className={styles.panel}>
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Daftar kategori</h2>
          <span className={styles.panelCount}>{rows.length} kategori</span>
        </div>

        {rows.length === 0 ? (
          <div className={styles.empty}>
            <h2 className={styles.emptyTitle}>Belum ada kategori</h2>
            <p className={styles.emptyText}>
              Tambahkan minimal satu kategori lewat form di atas supaya artikel
              bisa dikelompokkan di <code>/artikel</code>.
            </p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className="sr-only">Daftar kategori artikel</caption>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Slug</th>
                  <th scope="col">Urutan</th>
                  <th scope="col">Artikel</th>
                  <th scope="col" className={styles.actionsCol}>
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.name}</strong>
                      {row.description ? (
                        <div className={styles.brandName}>{row.description}</div>
                      ) : null}
                    </td>
                    <td>
                      <code>/artikel/kategori/{row.slug}</code>
                    </td>
                    <td className={styles.numeric}>{row.order}</td>
                    <td className={styles.numeric}>{row.articleCount}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          className={styles.btnGhost}
                          onClick={() => setEditingId(row.id)}
                        >
                          Edit
                        </button>
                        {/*
                          Kategori yang masih dipakai artikel tidak boleh dihapus:
                          `Article.category` hanya string, jadi DB tidak akan
                          menolak dan artikelnya akan menunjuk slug tanpa nama.
                          Penolakan terjadi di action (`err=inuse`).
                        */}
                        <form
                          action={deleteCategoryAction}
                          onSubmit={(e) => {
                            const ok = window.confirm(
                              row.articleCount > 0
                                ? `${row.name} masih dipakai ${row.articleCount} artikel. Hapus tetap?`
                                : `Hapus kategori ${row.name}?`,
                            );
                            if (!ok) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={row.id} />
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
      </div>
    </>
  );
}
