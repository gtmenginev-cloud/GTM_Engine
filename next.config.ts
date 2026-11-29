import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // API keys never reach the browser: only NEXT_PUBLIC_* values are inlined (ARCHITECTURE.md "Security").
  poweredByHeader: false,
};

export default nextConfig;
