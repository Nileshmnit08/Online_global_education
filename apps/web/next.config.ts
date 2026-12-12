import path from 'node:path';
import type { NextConfig } from 'next';
import { resolveApiUrl } from './src/lib/apiUrl';

// The API is proxied through this origin so the httpOnly refresh cookie stays first-party
// and the browser never needs to know where the API lives.
const API_URL = resolveApiUrl(process.env);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Stops `next dev` from writing an AGENTS.md into this folder.
  agentRules: false,
  // Existing portal components live in sibling folders (apps/public-web, apps/admin-web).
  experimental: { externalDir: true },
  turbopack: {
    root: path.join(__dirname, '../..'),
    resolveAlias: {
      react: './node_modules/react',
      'react/jsx-runtime': './node_modules/react/jsx-runtime.js',
      'react/jsx-dev-runtime': './node_modules/react/jsx-dev-runtime.js',
    },
  },
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${API_URL}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
