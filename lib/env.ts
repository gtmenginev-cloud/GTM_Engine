import 'server-only';

/**
 * Server environment. Keys stay on the server (ARCHITECTURE.md "Security and privacy").
 * Supabase renamed its keys (publishable/secret); both the new and legacy names are accepted (DECISIONS D22).
 */
function req(name: string, ...fallbacks: string[]): string {
  for (const n of [name, ...fallbacks]) {
    const v = process.env[n];
    if (v) return v;
  }
  throw new Error(`Missing environment variable ${name}${fallbacks.length ? ` (or ${fallbacks.join(', ')})` : ''}. See .env.example.`);
}

export const serverEnv = {
  supabaseUrl: () => req('NEXT_PUBLIC_SUPABASE_URL'),
  supabasePublishableKey: () => req('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  supabaseSecretKey: () => req('SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY'),
  /** Comma-separated list, e.g. "indexnine.com,gmail.com". Must match system_state.allowed_email_domain (DB trigger). */
  allowedEmailDomain: () => (process.env.ALLOWED_EMAIL_DOMAIN || 'indexnine.com,gmail.com').toLowerCase(),
  appUrl: () => process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  devLogin: () => process.env.NEXT_PUBLIC_DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production',
  /** Email + password sign-in on any environment (shared demo accounts, DECISIONS D21). Temporary: open access for review. */
  passwordLogin: () => process.env.PASSWORD_LOGIN === 'true' || (process.env.NEXT_PUBLIC_DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production'),
  /**
   * Email chat (DECISIONS D43): off unless EMAIL_CHAT_ENABLED=true, and always off while the shared demo accounts
   * (PASSWORD_LOGIN=true) are on, because anyone with that shared password would read the test mailbox and spend Gemini quota.
   */
  emailChat: () => process.env.EMAIL_CHAT_ENABLED === 'true' && process.env.PASSWORD_LOGIN !== 'true',
};
