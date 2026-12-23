/** @type {import('next').NextConfig} */
import { fileURLToPath } from 'node:url';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Root ditetapkan eksplisit: ada beberapa lockfile di repo induk, dan tanpa
  // ini Next memilih /livechat-ai-vanilla sebagai root lalu memuat .env induk
  // (DATABASE_URL sqlite) yang menimpa .env proyek ini.
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  images: {
    remotePatterns: [],
  },

  async headers() {
    return [
      {
        source: '/uploads/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        ],
      },
    ];
  },
};

export default nextConfig;