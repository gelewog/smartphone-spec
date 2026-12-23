'use client';

import { useRouter } from 'next/navigation';
import styles from './page.module.css';

/**
 * Sort control living outside the filter form (kimovil-style result bar).
 * The <select form="..."> attribute ties it back to the filter form so all
 * active filters are submitted together; changing it submits immediately.
 */
export default function SortSelect({
  formId,
  value,
  options,
}: {
  formId: string;
  value: string;
  options: { value: string; label: string }[];
}) {
  const router = useRouter();
  // Pastikan nilai yang dikirim selalu salah satu opsi yang dikenal.
  const current = options.some((o) => o.value === value) ? value : options[0]?.value;

  return (
    <div className={styles.sortWrap}>
      <label htmlFor="sort" className={styles.sortLabel}>
        Urutkan
      </label>
      <select
        // `key` memaksa remount saat `value` berubah dari luar (navigasi
        // client-side), agar defaultValue tidak tertinggal dengan nilai lama.
        key={current}
        id="sort"
        name="sort"
        form={formId}
        defaultValue={current}
        className={styles.sortSelect}
        onChange={(e) => {
          const form = e.currentTarget.form;
          if (form) {
            form.requestSubmit();
          } else {
            router.push(`/katalog?sort=${e.currentTarget.value}`);
          }
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
