import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@draftflow/shared', '@draftflow/api'],
  serverExternalPackages: ['postgres', 'mammoth', 'linkedom'],
};

export default nextConfig;
