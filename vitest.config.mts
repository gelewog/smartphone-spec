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
  esbuild: {
    jsx: 'automatic',
    jsxDev: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
