import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '../db/server';
import { serverEnv } from '../env';
import { ROLES, isAllowedEmail, type Role } from './roles';

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  roles: Role[];
};

/** The signed-in user with roles, or null. Verified with getClaims() (never trusts an unverified cookie). */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const claims = data.claims;
  const email = String(claims.email ?? '');
  // Defence in depth: the DB trigger already rejects other domains at sign-up.
  if (!isAllowedEmail(email, serverEnv.allowedEmailDomain())) return null;

  const [{ data: roleRows }, { data: profile }] = await Promise.all([
    supabase.from('user_roles').select('role').eq('user_id', claims.sub),
    supabase.from('profiles').select('full_name').eq('user_id', claims.sub).maybeSingle(),
  ]);
  const roles = (roleRows ?? []).map((r) => r.role as Role).filter((r) => (ROLES as readonly string[]).includes(r));
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: claims.sub,
    email,
    fullName: profile?.full_name || String(meta.full_name ?? meta.name ?? email.split('@')[0]),
    roles,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}

/** Server-side role check for actions and route handlers (RLS is the second line). */
export async function requireRole(check: (roles: readonly Role[]) => boolean): Promise<CurrentUser> {
  const user = await requireUser();
  if (!check(user.roles)) throw new Error('You do not have permission to do this.');
  return user;
}
