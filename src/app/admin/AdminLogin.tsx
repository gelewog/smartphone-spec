'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import styles from './admin.module.css';
import { loginAction } from './actions';

export default function AdminLogin() {
  const [state, dispatch, pending] = useActionState(loginAction, undefined);

  return (
    <div className={styles.authWrap}>
      <form action={dispatch} className={styles.authCard}>
        <div className={styles.authHead}>
          <span className={styles.authMark} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
              <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
            </svg>
          </span>
          <h1 className={styles.authTitle}>Masuk Admin</h1>
        </div>

        <p className={styles.authHint}>
          Masukkan kata sandi admin untuk menambah, mengubah, dan menghapus
          data perangkat.
        </p>

        <div className={styles.authField}>
          <label htmlFor="password">Kata sandi admin</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            autoFocus
            className={styles.authInput}
            placeholder="••••••••"
            aria-invalid={state?.error ? true : undefined}
            aria-describedby={state?.error ? 'login-error' : undefined}
          />
        </div>

        {state?.error && (
          <p id="login-error" className={styles.authError} role="alert">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4.5M12 16h.01" />
            </svg>
            {state.error}
          </p>
        )}

        <button type="submit" className={styles.btnPrimary} disabled={pending}>
          {pending ? 'Memeriksa…' : 'Masuk'}
        </button>

        <p className={styles.authHint}>
          <Link href="/">← Kembali ke situs</Link>
        </p>
      </form>
    </div>
  );
}
