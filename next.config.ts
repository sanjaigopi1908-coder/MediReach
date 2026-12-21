import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Pin the workspace root so Turbopack ignores lockfiles outside the repo.
  turbopack: {
    root: path.resolve(process.cwd()),
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },

  cacheComponents: true,
  partialPrefetching: true,

  // Cloud Run runs the app from `.next/standalone/server.js`, so the build has
  // to emit that self-contained bundle rather than assume `next start` over an
  // installed node_modules tree. It also keeps the container image small.
  output: 'standalone',

  // Avatars and credential documents are served from Supabase Storage.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },

  // Baseline hardening headers. CSP is intentionally omitted here because the
  // Google Maps and video-provider scripts require a per-environment policy.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            // Camera/microphone stay enabled for same-origin video consultations.
            value: 'camera=(self), microphone=(self), geolocation=(self), payment=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
