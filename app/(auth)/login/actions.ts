'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/db/server';
import { supabasePublishableKey, supabaseUrl } from '@/lib/db/public-env';
import { serverEnv } from '@/lib/env';
import { isAllowedEmail, parseDomains } from '@/lib/auth/roles';

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === 'string' ? next : '';
  return n.startsWith('/') && !n.startsWith('//') ? n : '/home';
}

/** The address the app is served from (Vercel, Codespaces), so OAuth returns here even if NEXT_PUBLIC_APP_URL is stale. */
async function origin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  if (!host) return serverEnv.appUrl();
  const proto = h.get('x-forwarded-proto') ?? (/^(localhost|127\.0\.0\.1)/.test(host) ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** Supabase answers a disabled provider with a raw 400 page; check first and explain instead. */
async function googleEnabled(): Promise<boolean | null> {
  try {
    const r = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabasePublishableKey }, cache: 'no-store' });
    if (!r.ok) return null;
    return Boolean(((await r.json()) as { external?: { google?: boolean } }).external?.google);
  } catch {
    return null;
  }
}

export async function signInWithGoogle(formData: FormData) {
  const next = safeNext(formData.get('next'));
  if ((await googleEnabled()) === false) {
    redirect(`/login?error=${encodeURIComponent('Google sign-in is not enabled in Supabase yet. In the Supabase dashboard: Authentication › Sign In / Providers › Google › enable it with the Google OAuth client ID and secret.')}`);
  }
  const domains = parseDomains(serverEnv.allowedEmailDomain());
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}`,
      // Google shows only accounts on this Workspace domain. Not a security control; the callback and DB trigger are.
      // Only sent when exactly one Workspace domain is allowed; skipped when gmail.com (or several domains) are allowed.
      queryParams: domains.length === 1 && !/^(gmail|googlemail)\.com$/.test(domains[0]) ? { hd: domains[0], prompt: 'select_account' } : { prompt: 'select_account' },
    },
  });
  if (error || !data.url) redirect(`/login?error=${encodeURIComponent(error?.message ?? 'Could not start Google sign-in')}`);
  redirect(data.url);
}

/** Email + password sign-in (DECISIONS D21): local dev users, or the shared demo accounts when PASSWORD_LOGIN=true. */
export async function signInWithPassword(formData: FormData) {
  if (!serverEnv.passwordLogin()) redirect('/login?error=Password%20sign-in%20is%20disabled');
  const email = String(formData.get('email') ?? '').trim();
  if (!isAllowedEmail(email, serverEnv.allowedEmailDomain())) redirect('/login?error=Sign-in%20is%20limited%20to%20your%20company%20domain');
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(formData.get('password') ?? '') });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect(safeNext(formData.get('next')));
}
