'use server';

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/db/server';
import { serverEnv } from '@/lib/env';
import { isAllowedEmail } from '@/lib/auth/roles';

function safeNext(next: FormDataEntryValue | null) {
  const n = typeof next === 'string' ? next : '';
  return n.startsWith('/') && !n.startsWith('//') ? n : '/home';
}

export async function signInWithGoogle(formData: FormData) {
  const supabase = await createClient();
  const next = safeNext(formData.get('next'));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${serverEnv.appUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
      // Google shows only accounts on this Workspace domain. Not a security control; the callback and DB trigger are.
      queryParams: { hd: serverEnv.allowedEmailDomain(), prompt: 'select_account' },
    },
  });
  if (error || !data.url) redirect(`/login?error=${encodeURIComponent(error?.message ?? 'Could not start Google sign-in')}`);
  redirect(data.url);
}

/** LOCAL DEVELOPMENT ONLY (DECISIONS D21): password sign-in for the synthetic users in scripts/dev-users.sql. */
export async function signInWithDevPassword(formData: FormData) {
  if (!serverEnv.devLogin()) redirect('/login?error=Developer%20sign-in%20is%20disabled');
  const email = String(formData.get('email') ?? '');
  if (!isAllowedEmail(email, serverEnv.allowedEmailDomain())) redirect('/login?error=Sign-in%20is%20limited%20to%20your%20company%20domain');
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(formData.get('password') ?? '') });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect(safeNext(formData.get('next')));
}
