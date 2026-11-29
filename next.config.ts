import type { NextConfig } from 'next';

// GitHub Codespaces serves the app at https://<codespace>-3000.app.github.dev. Server Actions reject requests whose
// Origin differs from the server's host, so the forwarding domain must be allowed (Next docs: serverActions.allowedOrigins,
// allowedDevOrigins). Only set inside a Codespace. The Codespaces proxy rewrites the browser's Origin header to
// localhost:<port> while sending the public host in x-forwarded-host, so localhost must be allowed too.
const forwarding = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
const tunnel = forwarding ? [`*.${forwarding}`] : [];
const actionOrigins = forwarding ? [...tunnel, 'localhost:3000', '127.0.0.1:3000'] : [];

const nextConfig: NextConfig = {
  // API keys never reach the browser: only NEXT_PUBLIC_* values are inlined (ARCHITECTURE.md "Security").
  poweredByHeader: false,
  allowedDevOrigins: tunnel,
  experimental: {
    serverActions: { allowedOrigins: actionOrigins },
  },
};

export default nextConfig;
