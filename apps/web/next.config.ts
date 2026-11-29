import type { NextConfig } from 'next';

const internalApiUrl = process.env.API_INTERNAL_URL?.replace(/\/+$/, '');

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@draftflow/shared', '@draftflow/api'],
  serverExternalPackages: ['postgres', 'mammoth', 'sanitize-html', 'linkedom'],
  async rewrites() {
    if (!internalApiUrl) {
      return [];
    }
    return [
      {
        source: '/api/:path*',
        destination: `${internalApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
