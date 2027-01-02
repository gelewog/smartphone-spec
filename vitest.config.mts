import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      // Samakan dengan tsconfig `paths` agar modul `@/lib/*` bisa diuji.
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // `server-only` di-resolve internal oleh Next, tidak ada di node_modules.
      'server-only': fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url)),
    },
  },
  // Vite 8 memakai Oxc (bukan esbuild) untuk transform JS/JSX.
  // Tanpa ini, `jsx: "preserve"` dari tsconfig Next membuat JSX di file .tsx
  // tidak ditransform saat test mengimpornya.
  oxc: {
    jsx: {
      runtime: 'automatic',
      development: false,
    },
  },
  test: {
    environment: 'node',
    // `.tsx` ikut disertakan karena tes komponen UI memakai JSX. Berkas yang
    // butuh DOM menandai dirinya dengan docblock `// @vitest-environment jsdom`.
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
  },
});
