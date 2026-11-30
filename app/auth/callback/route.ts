import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/db/server';
import { serverEnv } from '@/lib/env';
import { isAllowedEmail, parseDomains } from '@/lib/auth/roles';

/** OAuth callback. Exchanges the code, then rejects any email outside the allowed domain (server-side). */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get('code');
  const nextParam = url.searchParams.get('next') ?? '/home';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/home';
  const fail = (msg: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(msg)}`, url.origin));

  // The DB trigger rejects new users outside the domain; Supabase reports that as an error here.
  const providerError = url.searchParams.get('error_description');
  if (providerError) return fail(/limited to/i.test(providerError) ? providerError : `Sign-in failed: ${providerError}`);
  if (!code) return fail('Sign-in failed: no code returned.');

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return fail(`Sign-in failed: ${error.message}`);

  const domain = serverEnv.allowedEmailDomain();
  if (!isAllowedEmail(data.user?.email, domain)) {
    await supabase.auth.signOut();
    return fail(`Sign-in is limited to ${parseDomains(domain).map((d) => '@' + d).join(', ')} accounts.`);
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
