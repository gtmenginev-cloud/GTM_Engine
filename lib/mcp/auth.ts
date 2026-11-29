import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ROLES, type Role } from '@/lib/auth/roles';

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newToken = () => `gtm_${randomBytes(24).toString('base64url')}`;

export type McpUser = { id: string; email: string; name: string; roles: Role[] };

/** Resolves a connector token to a user with roles. Revoked tokens and users without a role are rejected. */
export async function userForToken(db: SupabaseClient, token: string | null): Promise<McpUser | null> {
  if (!token || !token.startsWith('gtm_')) return null;
  const { data: t } = await db.from('mcp_tokens').select('id, user_id, revoked_at').eq('token_hash', hashToken(token)).maybeSingle();
  if (!t || t.revoked_at) return null;
  const [{ data: roles }, { data: prof }] = await Promise.all([
    db.from('user_roles').select('role').eq('user_id', t.user_id),
    db.from('profiles').select('email, full_name').eq('user_id', t.user_id).single(),
  ]);
  const rs = (roles ?? []).map((r) => r.role as Role).filter((r) => (ROLES as readonly string[]).includes(r));
  if (!rs.length || !prof) return null;
  await db.from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', t.id);
  return { id: t.user_id, email: prof.email, name: prof.full_name ?? prof.email, roles: rs };
}
